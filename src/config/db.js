import mongoose from "mongoose";

let connectionPromise = null;

export function connectDB() {
  if (!connectionPromise) {
    const { MONGODB_URI, DB_NAME } = process.env;

    if (!MONGODB_URI || !DB_NAME) {
      return Promise.reject(new Error("MONGODB_URI and DB_NAME are required"));
    }

    connectionPromise = mongoose
      .connect(MONGODB_URI, { dbName: DB_NAME, serverSelectionTimeoutMS: 5000 })
      .catch((error) => {
        connectionPromise = null; // allow a retry on the next request
        throw error;
      });
  }

  return connectionPromise;
}