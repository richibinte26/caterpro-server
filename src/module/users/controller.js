import mongoose from "mongoose";
import { z } from "zod";
import { AppError } from "../../utils/AppError.js";
import { sendSuccess } from "../../utils/sendSuccess.js";
import { validate } from "../../utils/validate.js";
import { User } from "./model.js";

const LIMIT = 10;
const phone = z.string().trim().regex(/^\+?\d{10,15}$/, "Phone must be 10–15 digits");
const image = z.union([z.literal(""), z.string().trim().regex(/^https?:\/\/\S+$/, "Enter a valid image URL")]);
const businessName = z.string().trim().min(2, "Business name is too short").max(80);

const profileSchema = z.object({
  name: z.string().trim().min(2, "Name is too short").max(60),
  phone,
  image: image.optional(),
  business: z
    .object({
      name: businessName,
      description: z.string().trim().max(500),
      phone: z.union([z.literal(""), phone]),
      address: z.string().trim().max(200),
      image,
    })
    .optional(),
});

const publicUser = ({ _id, name, email, phone, image, role, business }) => ({
  id: _id, name, email, phone, image, role, business,
});

export function me(req, res) {
  sendSuccess(res, { data: publicUser(req.user) });
}

export async function updateMe(req, res) {
  const { business, ...personal } = validate(profileSchema, req.body);
  const set = { ...personal };
  if (business && req.user.role === "MANAGER") set.business = business;

  const user = await User.findByIdAndUpdate(req.user._id, { $set: set }, { returnDocument: "after" }).lean();
  sendSuccess(res, { data: publicUser(user) });
}

export async function listCustomers(req, res) {
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const q = String(req.query.q || "").trim().slice(0, 60);
  const filter = { role: "CUSTOMER" };
  if (q) {
    const pattern = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [{ name: pattern }, { email: pattern }];
  }

  const [data, total] = await Promise.all([
    User.find(filter).select("name email phone image isActive createdAt").sort({ createdAt: -1, _id: 1 }).skip((page - 1) * LIMIT).limit(LIMIT).lean(),
    User.countDocuments(filter),
  ]);
  sendSuccess(res, { data, meta: { page, total, totalPages: Math.ceil(total / LIMIT) || 1 } });
}

export async function changeRole(req, res) {
  const data = validate(
    z.object({ role: z.enum(["ADMIN", "MANAGER"]), businessName: z.string().optional() }),
    req.body,
  );
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) throw new AppError(404, "Customer not found");

  const set = { role: data.role };
  if (data.role === "MANAGER") set.business = { name: validate(businessName, data.businessName ?? "") };

  const open = await mongoose.connection.collection("bookings").countDocuments(
    {
      customerId: new mongoose.Types.ObjectId(id),
      $or: [
        { status: { $in: ["PENDING", "CONFIRMED", "PREPARATION", "IN_PROGRESS"] } },
        { status: "COMPLETED", paymentStatus: { $ne: "PAID" } },
      ],
    },
    { limit: 1 },
  );
  if (open) throw new AppError(409, "This customer has an active or unpaid booking");

  const user = await User.findOneAndUpdate({ _id: id, role: "CUSTOMER" }, { $set: set }, { returnDocument: "after" });
  if (!user) throw new AppError(404, "Customer not found");
  await mongoose.connection.collection("session").deleteMany({ userId: user._id });
  sendSuccess(res);
}