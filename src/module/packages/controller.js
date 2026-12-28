import mongoose from "mongoose";
import { z } from "zod";
import { AppError } from "../../utils/AppError.js";
import { sendSuccess } from "../../utils/sendSuccess.js";
import { validate } from "../../utils/validate.js";
import { Category } from "../categories/model.js";
import { FOOD_CATEGORIES, Package } from "./model.js";

const LIMIT = 9;
const text = (label, min, max) =>
  z.string().trim().min(min, `${label} is too short`).max(max, `${label} is too long`);
const url = z.string().trim().regex(/^https?:\/\/\S+$/, "Enter a valid image URL");

const schema = z.object({
  name: text("Name", 2, 100),
  description: text("Description", 20, 1000),
  categoryId: z.string().regex(/^[a-f\d]{24}$/i, "Choose a category"),
  images: z.array(url).min(1, "Add an image").max(5, "Use at most 5 images"),
  pricePerPerson: z.number().int().min(1, "Price must be at least 1").max(100000),
  minGuests: z.number().int().min(1, "Minimum guests must be at least 1").max(5000),
  additionalInfo: z.string().trim().max(1000).optional(),
  isAvailable: z.boolean().optional(),
  menuItems: z
    .array(
      z.object({
        name: text("Item name", 2, 80),
        description: text("Item description", 5, 300),
        foodCategory: z.enum(FOOD_CATEGORIES),
        image: z.union([url, z.literal("")]).optional(),
      }),
    )
    .min(1, "Add at least one menu item")
    .max(50),
});

async function assertActiveCategory(id) {
  if (!(await Category.exists({ _id: id, isActive: true }))) {
    throw new AppError(400, "Choose an active category");
  }
}

async function findOwn(req) {
  const { id } = req.params;
  const pkg = mongoose.isValidObjectId(id)
    ? await Package.findOne({ _id: id, managerId: req.user._id, isDeleted: false })
    : null;
  if (!pkg) throw new AppError(404, "Package not found");
  return pkg;
}

export async function listOwn(req, res) {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const q = String(req.query.q || "").trim().slice(0, 60);
  const filter = { managerId: req.user._id, isDeleted: false };
  if (q) filter.name = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");

  const [data, total] = await Promise.all([
    Package.find(filter)
      .populate("categoryId", "name")
      .sort({ createdAt: -1 })
      .skip((page - 1) * LIMIT)
      .limit(LIMIT)
      .lean(),
    Package.countDocuments(filter),
  ]);

  sendSuccess(res, { data, meta: { page, total, totalPages: Math.ceil(total / LIMIT) || 1 } });
}

export async function create(req, res) {
  const data = validate(schema, req.body);
  await assertActiveCategory(data.categoryId);
  const pkg = await Package.create({ ...data, managerId: req.user._id });
  sendSuccess(res, { status: 201, data: pkg });
}

export async function update(req, res) {
  const pkg = await findOwn(req);
  const data = validate(schema.partial(), req.body);
  if (data.categoryId && data.categoryId !== String(pkg.categoryId)) {
    await assertActiveCategory(data.categoryId);
  }
  pkg.set(data);
  await pkg.save();
  sendSuccess(res, { data: pkg });
}

export async function remove(req, res) {
  const pkg = await findOwn(req);
  const booked = await mongoose.connection
    .collection("bookings")
    .countDocuments({ packageId: pkg._id }, { limit: 1 });

  if (booked) {
    pkg.isDeleted = true;
    await pkg.save();
  } else {
    await pkg.deleteOne();
  }
  sendSuccess(res);
}