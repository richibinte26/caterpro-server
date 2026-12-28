import mongoose from "mongoose";
import { z } from "zod";
import { findOr404 } from "../../utils/findOr404.js";
import { sendSuccess } from "../../utils/sendSuccess.js";
import { validate } from "../../utils/validate.js";
import { Category } from "./model.js";

const text = (label, min, max) => {
  const message = `${label} must be ${min}–${max} characters`;
  return z.string({ error: message }).trim().min(min, message).max(max, message);
};

const schema = z.object({
  name: text("Name", 2, 60),
  description: text("Description", 10, 300),
  image: z.string().trim().regex(/^https?:\/\/\S+$/, "Enter a valid image URL"),
  isActive: z.boolean().optional(),
});

export async function listActive(_req, res) {
  sendSuccess(res, { data: await Category.find({ isActive: true }).sort({ name: 1 }).lean() });
}

export async function listAll(_req, res) {
  sendSuccess(res, { data: await Category.find().sort({ name: 1 }).lean() });
}

export async function create(req, res) {
  const category = await Category.create(validate(schema, req.body));
  sendSuccess(res, { status: 201, data: category });
}

export async function update(req, res) {
  const category = await findOr404(Category, req.params.id, "Category");
  category.set(validate(schema.partial(), req.body));
  await category.save();
  sendSuccess(res, { data: category });
}

export async function remove(req, res) {
  const category = await findOr404(Category, req.params.id, "Category");
  const inUse = await mongoose.connection
    .collection("packages")
    .countDocuments({ categoryId: category._id }, { limit: 1 });

  if (inUse) {
    category.isActive = false;
    await category.save();
  } else {
    await category.deleteOne();
  }
  sendSuccess(res, { data: { deactivated: Boolean(inUse) } });
}