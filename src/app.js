import cors from "cors";
import express from "express";
import { connectDB } from "./config/db.js";
import healthRoute from "./module/health/route.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";

const app = express();

app.disable("x-powered-by");
app.use(cors({ origin: process.env.CLIENT_URL || false }));
app.use(express.json({ limit: "1mb" }));

app.use("/api", async (_req, _res, next) => {
  await connectDB();
  next();
});

app.use("/api/health", healthRoute);

app.use(notFound);
app.use(errorHandler);

export default app;