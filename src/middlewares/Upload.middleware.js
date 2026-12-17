import crypto from "node:crypto";
import path from "node:path";

import multer from "multer";

import envConfig from "../config/env.config.js";

export const uploadDir = path.resolve(
  process.env.UPLOAD_DIR || path.join(process.cwd(), "public", "uploads"),
);

const allowedMimeTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/svg+xml",
  "image/avif",
  "application/pdf",
]);

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, uploadDir),
  filename: (_req, file, callback) => {
    const extension = path.extname(file.originalname || "").toLowerCase();
    const safeExtension = /^\.[a-z0-9]{1,10}$/.test(extension) ? extension : "";
    const uniqueName = `${Date.now()}-${crypto.randomBytes(8).toString("hex")}${safeExtension}`;
    callback(null, uniqueName);
  },
});

const fileFilter = (_req, file, callback) => {
  if (!allowedMimeTypes.has(file.mimetype)) {
    const error = new Error(
      "Unsupported file type. Use JPG, PNG, WEBP, GIF, SVG, AVIF, or PDF.",
    );
    error.status = 400;
    return callback(error);
  }
  callback(null, true);
};

export const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: Number(process.env.MAX_UPLOAD_SIZE_BYTES) || 10 * 1024 * 1024,
    files: 1,
  },
});

/** Wrap multer so errors return JSON instead of HTML from the default Express handler. */
export const uploadSingleFile = (req, res, next) => {
  upload.single("file")(req, res, (error) => {
    if (!error) return next();
    return res.status(error.status || 400).json({
      success: false,
      message: error.message || "Upload failed",
    });
  });
};

export const publicUploadUrl = (req, fileName) => {
  const configuredBase = (envConfig.API_BASE_URL || `${req.protocol}://${req.get("host")}`)
    .replace(/\/+$/, "");
  return `${configuredBase}/uploads/${fileName}`;
};
