/**
 * CORS configuration for browser clients calling the API with cookies/tokens.
 *
 * By default any http(s) origin is reflected with `Access-Control-Allow-Credentials: true`.
 * This is required for cookie-based auth across Vercel preview URLs, Vercel custom
 * domains (e.g. kuncollege.com / merouni.com), and local development.
 * Set CORS_STRICT=true to only allow CORS_ORIGINS plus the built-in defaults.
 */

const defaultAllowedOrigins = [
  "http://localhost:3000",
  "http://localhost:3001",
  "http://localhost:5000",
  "http://localhost:8888",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:3001",
  "https://kuncollege.com",
  "https://www.kuncollege.com",
  "https://merouni.com",
  "https://www.merouni.com",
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

const isStrict = process.env.CORS_STRICT === "true";

export const corsOptions = {
  credentials: true,
  origin(origin, callback) {
    // Allow non-browser / server-to-server requests with no Origin header.
    if (!origin) return callback(null, true);

    const normalizedOrigin = origin.replace(/\/+$/, "");

    if (isStrict) {
      if (
        allowedOrigins.includes(normalizedOrigin) ||
        isAllowedVercelOrigin(normalizedOrigin)
      ) {
        return callback(null, normalizedOrigin);
      }
      // Return false rather than an Error: the browser gets a normal CORS
      // rejection instead of a 500 with no CORS headers.
      return callback(null, false);
    }

    // Reflect any http(s) origin. A literal "*" cannot be used together with
    // credentials: true, so the request origin must be echoed back explicitly.
    if (!/^https?:\/\//i.test(normalizedOrigin)) {
      return callback(null, false);
    }
    return callback(null, normalizedOrigin);
  },
  // Leave allowedHeaders unset so `cors` reflects Access-Control-Request-Headers.
  // A "*" value here is invalid for credentialed requests.
  methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  exposedHeaders: ["x-refresh-token"],
  maxAge: 600,
};
