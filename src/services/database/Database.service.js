import { spawn } from "child_process";
import envConfig from "../../config/env.config.js";
import mongoose from "../../config/database.config.js";
import Download from "../../models/downloads/Download.model.js";
import UserModel from "../../models/users/User.model.js";

class DatabaseService {
  getDumpArgs(outputPath) {
    const uri = envConfig.MONGODB_URI;
    if (!uri) {
      throw new Error(
        "MONGODB_URI is not set. Configure a MongoDB Atlas connection string to use backups.",
      );
    }
    const archive = outputPath ? `--archive=${outputPath}` : "--archive";
    return [
      `--uri=${uri}`,
      ...(envConfig.MONGODB_DB ? [`--db=${envConfig.MONGODB_DB}`] : []),
      archive,
      "--gzip",
    ];
  }

  exportMongo() {
    return spawn("mongodump", this.getDumpArgs(), {
      stdio: ["ignore", "pipe", "pipe"],
    });
  }

  async trackDownload(data) {
    return Download.create({
      fileName: data.fileName,
      downloadType: data.downloadType,
      referenceId: data.referenceId || null,
      userId: data.userId || null,
      ipAddress: data.ipAddress,
      userAgent: data.userAgent,
    });
  }

  async listDownloads(query = {}) {
    const { page = 1, limit = 10, type } = query;
    const offset = (page - 1) * limit;
    const where = {};
    if (type) where.downloadType = type;

    const { count, rows: downloads } = await Download.findAndCountAll({
      where,
      limit: parseInt(limit, 10),
      offset: parseInt(offset, 10),
      order: [["createdAt", "DESC"]],
      include: [
        {
          model: UserModel,
          as: "user",
          attributes: ["id", "firstName", "lastName", "email"],
          required: false,
        },
      ],
    });

    return {
      downloads,
      pagination: {
        total: count,
        totalPages: Math.ceil(count / limit),
        currentPage: parseInt(page, 10),
        limit: parseInt(limit, 10),
      },
    };
  }

  async getDbStatus() {
    try {
      const uri = envConfig.MONGODB_URI;
      if (!uri) {
        throw new Error("MONGODB_URI is not configured");
      }
      await mongoose.connect(uri, {
        dbName: envConfig.MONGODB_DB || undefined,
      });
      const database = mongoose.connection.db;
      const stats = await database.stats();
      const uptimeSeconds = Math.floor(process.uptime());
      const days = Math.floor(uptimeSeconds / (24 * 3600));
      const hours = Math.floor((uptimeSeconds % (24 * 3600)) / 3600);
      const minutes = Math.floor((uptimeSeconds % 3600) / 60);
      const uptimeParts = [];
      if (days > 0) uptimeParts.push(`${days}d`);
      if (hours > 0 || days > 0) uptimeParts.push(`${hours}h`);
      uptimeParts.push(`${minutes}m`);

      return {
        name: database.databaseName,
        status: "connected",
        size: `${(
          (Number(stats.dataSize || 0) + Number(stats.indexSize || 0)) /
          1024 /
          1024
        ).toFixed(2)} MB`,
        uptime: uptimeParts.join(" "),
      };
    } catch (error) {
      return {
        name: envConfig.MONGODB_DB || "kuncollege",
        status: "disconnected",
        size: "unknown",
        error: error.message,
      };
    }
  }

  async generateBackupFile(outputPath) {
    const process = spawn("mongodump", this.getDumpArgs(outputPath), {
      stdio: ["ignore", "ignore", "pipe"],
    });
    await new Promise((resolve, reject) => {
      process.once("error", reject);
      process.stderr.on("data", (data) => {
        console.error(`mongodump: ${data}`);
      });
      process.once("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`mongodump exited with code ${code}`));
      });
    });
  }
}

export default DatabaseService;
