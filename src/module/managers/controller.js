import mongoose from "mongoose";
import { z } from "zod";
import { AppError } from "../../utils/AppError.js";
import { sendSuccess } from "../../utils/sendSuccess.js";
import { validate } from "../../utils/validate.js";
import { User } from "../users/model.js";

const FIELDS = "name email phone image isActive business createdAt";
const LIMIT = 10;

export async function list(req, res) {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const q = String(req.query.q || "").trim().slice(0, 60);
  const filter = { role: "MANAGER" };

  if (q) {
    const pattern = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ name: pattern }, { email: pattern }];
  }

  const [data, total] = await Promise.all([
    User.find(filter).select(FIELDS).sort({ createdAt: -1 }).skip((page - 1) * LIMIT).limit(LIMIT).lean(),
    User.countDocuments(filter),
  ]);

  sendSuccess(res, { data, meta: { page, total, totalPages: Math.ceil(total / LIMIT) || 1 } });
}

export async function setStatus(req, res) {
  const { isActive } = validate(z.object({ isActive: z.boolean() }), req.body);
  const manager = mongoose.isValidObjectId(req.params.id)
    ? await User.findOneAndUpdate(
        { _id: req.params.id, role: "MANAGER" },
        { isActive },
        { returnDocument: "after" },
      ).select(FIELDS)
    : null;

  if (!manager) throw new AppError(404, "Manager not found");
  if (!isActive) await mongoose.connection.collection("session").deleteMany({ userId: manager._id });

  sendSuccess(res, { data: manager });
}