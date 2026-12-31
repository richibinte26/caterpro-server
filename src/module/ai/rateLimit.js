import mongoose from "mongoose";
import { AppError } from "../../utils/AppError.js";

const hitSchema = new mongoose.Schema({
  _id: String,
  count: Number,
  expiresAt: { type: Date, index: { expires: 0 } },
});
const Hit = mongoose.model("RateHit", hitSchema);

export async function chatLimit(req, _res, next) {
  const minute = Math.floor(Date.now() / 60000);
  const hit = await Hit.findOneAndUpdate(
    { _id: `ai:${req.user._id}:${minute}` },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(Date.now() + 120000) } },
    { upsert: true, returnDocument: "after" },
  );
  if (hit.count > 8) throw new AppError(429, "Too many messages. Wait a minute and try again.");
  next();
}