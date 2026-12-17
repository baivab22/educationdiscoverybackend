import "dotenv/config";

class EnvConfig {
  constructor() {
    this.PORT = process.env.PORT;
    this.NODE_ENV = process.env.NODE_ENV;
    this.VERSION = process.env.VERSION;
    this.JWT_SECRET = process.env.JWT_SECRET;
    this.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN;

    // auth config
    this.ACCESS_TOKEN = process.env.ACCESS_TOKEN;
    this.REFRESH_TOKEN = process.env.REFRESH_TOKEN;
    this.REFRESH_TOKEN_EXPIRY = process.env.REFRESH_TOKEN_EXPIRY;
    this.ACCESS_TOKEN_EXPIRY = process.env.ACCESS_TOKEN_EXPIRY;

    // MongoDB connection settings
    this.MONGODB_URI = process.env.MONGODB_URI;
    this.MONGODB_DB = process.env.MONGODB_DB;

    // ftp config
    this.FTP_HOST = process.env.FTP_HOST;
    this.FTP_USER = process.env.FTP_USER;
    this.FTP_PASS = process.env.FTP_PASS;
    this.FTP_PORT = process.env.FTP_PORT;

    // production url
    this.PRODUCTION_URL = process.env.PRODUCTION_URL;
    // Comma-separated allowed CORS origins (e.g. https://your-frontend.vercel.app,https://kuncollege.com)
    this.CORS_ORIGINS = process.env.CORS_ORIGINS;
    // Optional cookie domain for cross-subdomain auth (e.g. .kuncollege.com). Leave unset for separate domains.
    this.COOKIE_DOMAIN = process.env.COOKIE_DOMAIN;
    // Public API base URL (used by Swagger/docs and generated upload URLs)
    this.API_BASE_URL = process.env.API_BASE_URL;
    // Local upload storage. Defaults to <app root>/public/uploads.
    this.UPLOAD_DIR = process.env.UPLOAD_DIR;
    this.MAX_UPLOAD_SIZE_BYTES = process.env.MAX_UPLOAD_SIZE_BYTES;

    /** Hops of trusted reverse proxies for req.ip / client IP (e.g. 1). See index.js */
    this.TRUST_PROXY = process.env.TRUST_PROXY;

    // mail config
    this.MAIL_HOST = process.env.MAIL_HOST;
    this.MAIL_PORT = parseInt(process.env.MAIL_PORT, 10) || 465;
    this.MAIL_USER = process.env.MAIL_USER;
    this.MAIL_PASS = process.env.MAIL_PASS;
  }
}

const envConfig = new EnvConfig();

export default envConfig;
