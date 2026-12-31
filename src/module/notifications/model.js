import mongoose from "mongoose";

const notificationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    message: { type: String, required: true },
    link: String,
    isRead: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const Notification = mongoose.model("Notification", notificationSchema);

// A failed notification must not fail the action that triggered it.
export async function notify(userId, message, link) {
  try {
    await Notification.create({ userId, message, link });
  } catch (error) {
    console.error("Notification failed:", error.message);
  }
}