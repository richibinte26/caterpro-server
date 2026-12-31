import mongoose from "mongoose";
import { z } from "zod";
import { AppError } from "../../utils/AppError.js";
import { sendSuccess } from "../../utils/sendSuccess.js";
import { validate } from "../../utils/validate.js";
import { Category } from "../categories/model.js";
import { User } from "../users/model.js";
import { FOOD_CATEGORIES, Package } from "./model.js";

const LIMIT = 9;
const text = (label, min, max) =>
  z.string().trim().min(min, `${label} is too short`).max(max, `${label} is too long`);
const url = z.string().trim().regex(/^https?:\/\/\S+$/, "Enter a valid image URL");
const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Choose a category");
const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const meta = (page, total) => ({ page, total, totalPages: Math.ceil(total / LIMIT) || 1 });

const schema = z.object({
  name: text("Name", 2, 100),
  description: text("Description", 20, 1000),
  categoryId: objectId,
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

const adminSchema = schema.partial().extend({
  isVisible: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
});

async function assertActiveCategory(id) {
  if (!(await Category.exists({ _id: id, isActive: true }))) {
    throw new AppError(400, "Choose an active category");
  }
}

// Managers reach only their own packages; Admins reach all.
async function findEditable(req) {
  const { id } = req.params;
  const pkg = mongoose.isValidObjectId(id)
    ? await Package.findOne({
        _id: id,
        isDeleted: false,
        ...(req.user.role !== "ADMIN" && { managerId: req.user._id }),
      })
    : null;
  if (!pkg) throw new AppError(404, "Package not found");
  return pkg;
}

export async function listOwn(req, res) {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const q = String(req.query.q || "").trim().slice(0, 60);
  const filter = { managerId: req.user._id, isDeleted: false };
  if (q) filter.name = new RegExp(escape(q), "i");

  const [data, total] = await Promise.all([
    Package.find(filter).populate("categoryId", "name").sort({ createdAt: -1 }).skip((page - 1) * LIMIT).limit(LIMIT).lean(),
    Package.countDocuments(filter),
  ]);
  sendSuccess(res, { data, meta: meta(page, total) });
}

export async function create(req, res) {
  const data = validate(schema, req.body);
  await assertActiveCategory(data.categoryId);
  const pkg = await Package.create({ ...data, managerId: req.user._id });
  sendSuccess(res, { status: 201, data: pkg });
}

export async function update(req, res) {
  const pkg = await findEditable(req);
  const data = validate(req.user.role === "ADMIN" ? adminSchema : schema.partial(), req.body);
  if (data.categoryId && data.categoryId !== String(pkg.categoryId)) {
    await assertActiveCategory(data.categoryId);
  }
  pkg.set(data);
  await pkg.save();
  sendSuccess(res, { data: pkg });
}

export async function remove(req, res) {
  const pkg = await findEditable(req);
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

const optionalPrice = z.coerce.number().min(0, "Price can’t be negative").optional();

const querySchema = z.object({
  q: z.string().trim().max(60).optional(),
  category: objectId.optional(),
  minPrice: optionalPrice,
  maxPrice: optionalPrice,
  sort: z.enum(["newest", "featured", "price_asc", "price_desc"]).default("newest"),
  page: z.coerce.number().int().min(1).default(1),
});

const SORTS = {
  newest: { createdAt: -1, _id: 1 },
  featured: { isFeatured: -1, createdAt: -1, _id: 1 },
  price_asc: { pricePerPerson: 1, _id: 1 },
  price_desc: { pricePerPerson: -1, _id: 1 },
};

export async function publicFilter() {
  const managerIds = await User.find({ role: "MANAGER", isActive: true }).distinct("_id");
  return { managerId: { $in: managerIds }, isDeleted: false, isVisible: true, isAvailable: true };
}

export async function listPublic(req, res) {
  const { q, category, minPrice, maxPrice, sort, page } = validate(querySchema, req.query);
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    throw new AppError(400, "Minimum price is higher than maximum price");
  }

  const filter = await publicFilter();
  if (q) filter.name = new RegExp(escape(q), "i");
  if (category) filter.categoryId = category;
  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.pricePerPerson = {
      ...(minPrice !== undefined && { $gte: minPrice }),
      ...(maxPrice !== undefined && { $lte: maxPrice }),
    };
  }

  const [data, total] = await Promise.all([
    Package.find(filter)
      .select("name description images pricePerPerson minGuests categoryId")
      .populate("categoryId", "name")
      .sort(SORTS[sort])
      .skip((page - 1) * LIMIT)
      .limit(LIMIT)
      .lean(),
    Package.countDocuments(filter),
  ]);
  sendSuccess(res, { data, meta: meta(page, total) });
}

export async function listAll(req, res) {
  const { q, category, page } = validate(querySchema.pick({ q: true, category: true, page: true }), req.query);
  const filter = { isDeleted: false };
  if (q) filter.name = new RegExp(escape(q), "i");
  if (category) filter.categoryId = category;

  const [data, total] = await Promise.all([
    Package.find(filter)
      .populate("categoryId", "name")
      .populate("managerId", "name business.name")
      .sort({ createdAt: -1, _id: 1 })
      .skip((page - 1) * LIMIT)
      .limit(LIMIT)
      .lean(),
    Package.countDocuments(filter),
  ]);
  sendSuccess(res, { data, meta: meta(page, total) });
}

export async function getPublic(req, res) {
  const { id } = req.params;
  const pkg = mongoose.isValidObjectId(id)
    ? await Package.findOne({ ...(await publicFilter()), _id: id })
        .populate("categoryId", "name")
        .populate("managerId", "name business")
        .lean()
    : null;
  if (!pkg) throw new AppError(404, "Package not found");
  sendSuccess(res, { data: pkg });
}