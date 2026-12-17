import express from "express";

import {
  deleteMedia,
  getMediaGallery,
  uploadMedia,
} from "../controllers/media/Media.controller.js";
import { uploadSingleFile } from "../middlewares/Upload.middleware.js";

const router = express.Router();

router.post("/upload", uploadSingleFile, uploadMedia);
router.get("/gallery", getMediaGallery);
router.delete("/delete/:id", deleteMedia);

export default router;
