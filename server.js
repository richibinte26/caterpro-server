import app from "./src/app.js";
import { connectDB } from "./src/config/db.js";

const port = process.env.PORT || 5000;

if (!process.env.VERCEL) {
  try {
    await connectDB();
    console.log("MongoDB connected");
    app.listen(port, () => {
      console.log(`CaterPro server running on port ${port}`);
    });
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);
    process.exit(1);
  }
}

export default app;