import fs from "node:fs";
import path from "node:path";
import envConfig from "./env.config.js";

const localUploadDir = path.resolve(process.cwd(), "public", "uploads");

/**
 * Use UPLOAD_DIR (e.g. the cPanel path in production) when it is writable,
 * otherwise fall back to <app root>/public/uploads so local dev works even
 * when .env contains a server-only path.
 */
const resolveUploadDir = () => {
  if (!envConfig.UPLOAD_DIR) {
    fs.mkdirSync(localUploadDir, { recursive: true });
    return localUploadDir;
  }

  const configuredDir = path.resolve(envConfig.UPLOAD_DIR);
  try {
    fs.mkdirSync(configuredDir, { recursive: true });
    return configuredDir;
  } catch (error) {
    console.warn(
      `UPLOAD_DIR "${configuredDir}" is unavailable (${
        error.code || error.message
      }); falling back to "${localUploadDir}".`,
    );
    fs.mkdirSync(localUploadDir, { recursive: true });
    return localUploadDir;
  }
};

export const uploadDir = resolveUploadDir();
