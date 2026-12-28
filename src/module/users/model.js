import mongoose from "mongoose";

export const ROLES = ["ADMIN", "MANAGER", "CUSTOMER"];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    image: String,
    role: { type: String, enum: ROLES, default: "CUSTOMER" },
    isActive: { type: Boolean, default: true },
    business: {
      name: String,
      description: String,
      phone: String,
      address: String,
      image: String,
    },
  },
  { timestamps: true, collection: "user" }, // Better Auth's collection
);

export const User = mongoose.model("User", userSchema);