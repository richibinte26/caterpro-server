import express from "express";
import healthRoute from "./module/health/route.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";

const app = express();

app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));

app.use("/api/health", healthRoute);

app.use(notFound);
app.use(errorHandler);

export default app;