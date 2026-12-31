import mongoose from "mongoose";

const field = { type: String, required: true, trim: true };
const contactSchema = new mongoose.Schema(
  { name: field, email: field, subject: field, message: field },
  { timestamps: true },
);

export const ContactMessage = mongoose.model("ContactMessage", contactSchema);