import cors from "cors";
import express from "express";
import { connectDB } from "./config/db.js";
import healthRoute from "./module/health/route.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import usersRoute from "./module/users/route.js";
import categoriesRoute from "./module/categories/route.js";
import managersRoute from "./module/managers/route.js";
import packagesRoute from "./module/packages/route.js";
import bookingsRoute from "./module/bookings/route.js";
import paymentsRoute from "./module/payments/route.js";
import aiRoute from "./module/ai/route.js";
import contactRoute from "./module/contact/route.js";
import notificationsRoute from "./module/notifications/route.js";
import dashboardRoute from "./module/dashboard/route.js";
import reviewsRoute from "./module/reviews/route.js";
import uploadsRoute from "./module/uploads/route.js";
const app = express();

app.disable("x-powered-by");
app.use(cors({ origin: process.env.CLIENT_URL || false }));
app.use(express.json({ limit: "1mb" }));

app.use("/api", async (_req, _res, next) => {
  await connectDB();
  next();
});

app.use("/api/health", healthRoute);
app.use("/api/users", usersRoute);
app.use("/api/categories", categoriesRoute);
app.use("/api/managers", managersRoute);
app.use("/api/packages", packagesRoute);
app.use("/api/bookings", bookingsRoute);
app.use("/api/payments", paymentsRoute);
app.use("/api/ai", aiRoute);
app.use("/api/contact", contactRoute);
app.use("/api/notifications", notificationsRoute);
app.use("/api/dashboard", dashboardRoute);
app.use("/api/reviews", reviewsRoute);
app.use("/api/uploads", uploadsRoute);
app.use(notFound);
app.use(errorHandler);

export default app;