import mongoose from "mongoose";
import envConfig from "./env.config.js";
import { modelRegistry } from "../utils/mongoose-orm.js";

const uri = envConfig.MONGODB_URI;

export const authenticate = async () => {
  if (!uri) {
    throw new Error(
      "MONGODB_URI is not set. Configure it in your environment (MongoDB Atlas URI recommended).",
    );
  }
  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(uri, {
      dbName: envConfig.MONGODB_DB || undefined,
    });
  }
  console.log("MongoDB connected");
  return mongoose.connection;
};

export const mongooseDatabase = Object.freeze({
  authenticate,
  model: (name) => modelRegistry.model(name),
  async transaction(work) {
    const session = await mongoose.startSession();
    const transaction = {
      session,
      async commit() {
        try {
          await session.commitTransaction();
        } finally {
          await session.endSession();
        }
      },
      async rollback() {
        try {
          await session.abortTransaction();
        } finally {
          await session.endSession();
        }
      },
    };
    if (typeof work === "function") {
      try {
        return await session.withTransaction(() => work(transaction));
      } finally {
        await session.endSession();
      }
    }
    session.startTransaction();
    return transaction;
  },
  async disconnect() {
    await mongoose.disconnect();
  },
  async close() {
    await mongoose.disconnect();
  },
});

export default mongoose;
