import { unlink } from "node:fs/promises";
import path from "node:path";

import Media from "../../models/media/Media.model.js";
import {
  publicUploadUrl,
  uploadDir,
} from "../../middlewares/Upload.middleware.js";

const serialize = (record) => {
  if (!record) return null;
  return {
    id: record.id,
    title: record.title,
    fileName: record.fileName,
    url: record.url,
    mimeType: record.mimeType,
    size: record.size,
    altText: record.altText,
    description: record.description,
    authorId: record.authorId,
    mediaType: record.mediaType,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
};

export const uploadMedia = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "A file is required in the 'file' field",
      });
    }

    const authorId = Number(req.body.authorId);
    const record = await Media.create({
      title: req.body.title || req.body.altText || req.file.originalname,
      altText: req.body.altText || req.file.originalname,
      description: req.body.description || "",
      fileName: req.file.filename,
      url: publicUploadUrl(req, req.file.filename),
      mimeType: req.file.mimetype,
      size: req.file.size,
      authorId: Number.isFinite(authorId) ? authorId : null,
      mediaType: req.body.mediaType || "GENERAL",
    });

    return res.status(201).json({
      success: true,
      media: serialize(record),
    });
  } catch (error) {
    console.error("Media upload error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to upload file",
    });
  }
};

export const getMediaGallery = async (req, res) => {
  try {
    const where = {};

    if (req.query.authorId !== undefined && req.query.authorId !== "") {
      const authorId = Number(req.query.authorId);
      where.authorId = Number.isFinite(authorId) ? authorId : req.query.authorId;
    }
    if (req.query.mediaType) where.mediaType = req.query.mediaType;

    const limit = Math.min(Number(req.query.limit) || 500, 500);
    const offset = Math.max(Number(req.query.offset) || 0, 0);

    const records = await Media.findAll({
      where,
      order: [["createdAt", "DESC"]],
      limit,
      offset,
    });

    return res.json({
      success: true,
      items: records.map(serialize),
    });
  } catch (error) {
    console.error("Media gallery error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load media gallery",
    });
  }
};

export const deleteMedia = async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      return res.status(400).json({ success: false, message: "Invalid media id" });
    }

    const record = await Media.findByPk(id);
    if (!record) {
      return res.status(404).json({ success: false, message: "Media not found" });
    }

    await Media.destroy({ where: { id } });

    if (record.fileName) {
      const filePath = path.join(uploadDir, path.basename(record.fileName));
      await unlink(filePath).catch(() => {});
    }

    return res.json({ success: true, message: "Media deleted" });
  } catch (error) {
    console.error("Media delete error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to delete media",
    });
  }
};
