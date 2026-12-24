import cookieParser from "cookie-parser";
import cors from "cors";
import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import envConfig from "./config/env.config.js";

/**
 * import user defined components
 */
import { authenticate } from "./config/database.config.js";

import "./models/blogs/associations.js";
import "./models/career/associations.js";
import "./models/college/associations.js";
import "./models/events/associations.js";
import "./models/faculty/associations.js";
import "./models/news/associations.js";
import "./models/program/associations.js";
import "./models/scholarship/associations.js";
import "./models/vacancy/associations.js";
import "./models/search/SearchTerm.model.js";
import "./models/materials/MaterialHeart.model.js";

const app = express();

/**
 * Behind nginx / load balancer / Cloudflare, the socket IP is the proxy (e.g. 127.0.0.1).
 * Trust one hop by default in production, or set TRUST_PROXY to a hop count (e.g. 1, 2).
 * Set TRUST_PROXY=0 to disable (local dev without a proxy).
 */
const rawTrust = process.env.TRUST_PROXY;
let trustProxy = false;
if (rawTrust === "true") {
  trustProxy = true;
} else if (rawTrust !== undefined && rawTrust !== "") {
  const n = parseInt(rawTrust, 10);
  if (!Number.isNaN(n) && n > 0) trustProxy = n;
} else if (process.env.NODE_ENV === "production") {
  trustProxy = 1;
}
if (trustProxy !== false) {
  app.set("trust proxy", trustProxy);
}

const PORT = envConfig.PORT || 8888;
const version = envConfig.VERSION;

/**
 * Uploads are served from this same backend origin, e.g.
 * https://api.abhushangallery.com/uploads/<file>.
 * Override the directory with UPLOAD_DIR if cPanel deploys into a new build folder.
 */
const uploadDir = path.resolve(
  envConfig.UPLOAD_DIR || path.join(process.cwd(), "public", "uploads"),
);
fs.mkdirSync(uploadDir, { recursive: true });
app.use(
  "/uploads",
  express.static(uploadDir, {
    fallthrough: true,
    maxAge: "7d",
    setHeaders(res) {
      res.setHeader("X-Content-Type-Options", "nosniff");
    },
  }),
);

// use of middleware
app.use(express.json());
app.use(cookieParser());

const defaultAllowedOrigins = [
  "http://localhost:3000",
  "http://localhost:3001",
  "http://localhost:5000",
  "http://localhost:8888",
  "https://kuncollege.com",
  "https://www.kuncollege.com",
  "https://education-discoveryfrontend.vercel.app",
];

const envAllowedOrigins = (process.env.CORS_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const allowedOrigins = [
  ...new Set([...defaultAllowedOrigins, ...envAllowedOrigins]),
];

const isAllowedVercelOrigin = (origin) =>
  /^https:\/\/([a-z0-9-]+\.)*vercel\.app$/i.test(origin);

const corsOptions = {
  credentials: true,
  origin(origin, callback) {
    // Allow non-browser/server-to-server requests with no Origin header.
    if (!origin) return callback(null, true);

    const normalizedOrigin = origin.replace(/\/+$/, "");
    if (allowedOrigins.includes(normalizedOrigin) || isAllowedVercelOrigin(normalizedOrigin)) {
      return callback(null, true);
    }
    return callback(new Error(`CORS origin not allowed: ${origin}`));
  },
  allowedHeaders: ["Content-Type", "Authorization", "x-refresh-token"],
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
};

app.use(cors(corsOptions));
app.use(express.urlencoded({ extended: true }));

// Swagger setup
import swaggerUi from "swagger-ui-express";
import swaggerSpec from "./config/swagger.config.js";
import initCrons from "./Cron.loader.js";

app.use(
  "/api-docs",
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec, {
    customCss: ".swagger-ui .topbar { display: none }",
    customSiteTitle: "CollegePaila API Documentation",
  }),
);

/**
 * @swagger
 * /health:
 *   get:
 *     summary: Health check endpoint
 *     tags: [Health]
 *     responses:
 *       200:
 *         description: Server is working
 *         content:
 *           text/plain:
 *             schema:
 *               type: string
 *               example: Server is Working
 */
// check health status of the server
app.get("/health", (req, res) => {
  res.send("Server is Working");
});

import apiRouter from "./routes/index.js";
app.use(version || "/api/v1", apiRouter);

const startServer = async () => {
  await authenticate();
  await initCrons();
  app.listen(PORT, () => {
    console.log(`Server is Running at: ${PORT}`);
  });
};

startServer().catch((error) => {
  console.error("Unable to start server:", error);
  process.exitCode = 1;
});

process.on("SIGINT", async () => {
  console.log("Shutting down gracefully...");
  process.exit(0);
});
