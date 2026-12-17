import DatabaseService from "../../services/database/Database.service.js";
import { getClientIp } from "../../utils/clientIp.js";

const databaseService = new DatabaseService();

class DatabaseController {
    static async exportMongo(req, res) {
        try {
            const dump = databaseService.exportMongo();

            const fileName = `backup-${new Date()
                .toISOString()
                .slice(0, 10)}.archive.gz`;

            res.setHeader("Content-Type", "application/gzip");
            res.setHeader(
                "Content-Disposition",
                `attachment; filename=${fileName}`
            );

            try {
                await databaseService.trackDownload({
                    fileName: fileName,
                    downloadType: "mongo_backup",
                    userId: req.user?.id || null,
                    ipAddress: getClientIp(req),
                    userAgent: req.headers["user-agent"],
                });
            } catch (trackError) {
                console.error("Error tracking MongoDB export:", trackError);
            }

            dump.on("error", (err) => {
                console.error("mongodump spawn error:", err);
                if (!res.headersSent) {
                    res.status(500).json({ message: "Failed to start export" });
                }
            });

            dump.stderr.on("data", (data) => console.error(`mongodump: ${data}`));
            dump.stdout.pipe(res);
            dump.on("close", (code) => {
                if (code !== 0) {
                    console.error(`mongodump exited with code ${code}`);
                    if (!res.headersSent) {
                        res.status(500).json({ message: "Export failed" });
                    }
                }
            });

        } catch (error) {
            console.error("Error exporting MongoDB database:", error);

            if (!res.headersSent) {
                res.status(500).json({
                    message: "Server error",
                    error: error.message,
                });
            }
        }
    }


    /**
     * List all downloads (admin only)
     */
    static async listDownloads(req, res) {
        try {
            const { downloads, pagination } = await databaseService.listDownloads(req.query);

            return res.status(200).json({
                message: "Downloads retrieved successfully",
                data:downloads,
                pagination,
            });
        } catch (error) {
            console.error("Error listing downloads:", error);
            return res.status(500).json({
                message: "Server error",
                error: error.message,
            });
        }
    }


    /**
     * Get DB status
     */
    static async getDbStatus(req, res) {
        try {
            const dbStatus = await databaseService.getDbStatus();

            return res.status(200).json({
                message: "Database status retrieved successfully",
                data: dbStatus,
            });
        } catch (error) {
            console.error("Error getting database status:", error);
            return res.status(500).json({
                message: "Server error",
                error: error.message,
            });
        }
    }
}

export default DatabaseController;
