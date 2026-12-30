import { randomBytes } from "node:crypto";
import { z } from "zod";
import { AppError } from "../../utils/AppError.js";
import { sendSuccess } from "../../utils/sendSuccess.js";
import { validate } from "../../utils/validate.js";
import { publicFilter } from "../packages/controller.js";
import { Package } from "../packages/model.js";
import { User } from "../users/model.js";
import { Booking, EVENT_TYPES } from "./model.js";
import mongoose from "mongoose";

const MAX_TOTAL = 999999; // keeps totals within payment limits
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });

const schema = z.object({
  packageId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid package"),
  eventType: z.enum(EVENT_TYPES),
  eventDate: z.iso.date("Choose a valid date").refine((v) => v > today(), "Event date must be in the future"),
  location: z.string().trim().min(5, "Enter the full location").max(200),
  guestCount: z.number().int().min(1).max(5000),
  specialRequirements: z.string().trim().max(1000).default(""),
  phone: z.string().trim().regex(/^\+?\d{10,15}$/, "Enter 10–15 digits").optional(),
});

export async function create(req, res) {
  const { packageId, phone, ...details } = validate(schema, req.body);

  const pkg = await Package.findOne({ ...(await publicFilter()), _id: packageId })
    .populate("categoryId", "name")
    .lean();
  if (!pkg) throw new AppError(404, "This package is not available");
  if (details.guestCount < pkg.minGuests) {
    throw new AppError(400, `This package needs at least ${pkg.minGuests} guests`);
  }

  const totalAmount = pkg.pricePerPerson * details.guestCount;
  if (totalAmount > MAX_TOTAL) throw new AppError(400, `The total can’t exceed ৳${MAX_TOTAL}`);

  if (!req.user.phone) {
    if (!phone) throw new AppError(400, "Add a phone number to book");
    await User.updateOne({ _id: req.user._id }, { phone });
  }

  const booking = await Booking.create({
    ...details,
    bookingNumber: `CP-${randomBytes(4).toString("hex").toUpperCase()}`,
    customerId: req.user._id,
    managerId: pkg.managerId,
    packageId: pkg._id,
    packageSnapshot: {
      name: pkg.name,
      image: pkg.images[0],
      categoryName: pkg.categoryId?.name,
      pricePerPerson: pkg.pricePerPerson,
      menuItems: pkg.menuItems.map(({ name, description, foodCategory, image }) => ({ name, description, foodCategory, image })),
    },
    totalAmount,
    statusHistory: [{ status: "PENDING", by: req.user._id, at: new Date() }],
  });

  sendSuccess(res, { status: 201, data: booking });
}
const VIEWS = {
  all: null,
  pending: ["PENDING"],
  upcoming: ["CONFIRMED"],
  ongoing: ["PREPARATION", "IN_PROGRESS"],
  completed: ["COMPLETED"],
  events: ["CONFIRMED", "PREPARATION", "IN_PROGRESS", "COMPLETED"],
};
const LIMIT = 10;

const scope = (user) => (user.role === "MANAGER" ? { managerId: user._id } : { customerId: user._id });

function ownFilter(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new AppError(404, "Booking not found");
  return { ...scope(req.user), _id: req.params.id };
}

export async function list(req, res) {
  const { view, page } = validate(
    z.object({ view: z.enum(Object.keys(VIEWS)).default("all"), page: z.coerce.number().int().min(1).default(1) }),
    req.query,
  );
  const filter = { ...scope(req.user), ...(VIEWS[view] && { status: { $in: VIEWS[view] } }) };

  const [data, total] = await Promise.all([
    Booking.find(filter)
      .select("-packageSnapshot.menuItems")
      .populate("customerId", "name email phone")
      .sort({ createdAt: -1, _id: 1 })
      .skip((page - 1) * LIMIT)
      .limit(LIMIT)
      .lean(),
    Booking.countDocuments(filter),
  ]);

  sendSuccess(res, { data, meta: { page, total, totalPages: Math.ceil(total / LIMIT) || 1 } });
}

export async function detail(req, res) {
  const booking = await Booking.findOne(ownFilter(req))
    .populate("customerId", "name email phone")
    .populate("managerId", "name phone business.name")
    .lean();
  if (!booking) throw new AppError(404, "Booking not found");
  sendSuccess(res, { data: booking });
}

// Conditional update: succeeds only from the expected current status.
async function transition(req, res, { from, to, set = {}, where = {} }) {
  const filter = ownFilter(req);
  const booking = await Booking.findOneAndUpdate(
    { ...filter, ...where, status: from },
    { $set: { ...set, status: to }, $push: { statusHistory: { status: to, by: req.user._id, at: new Date() } } },
    { returnDocument: "after" },
  );
  if (!booking) {
    if (!(await Booking.exists(filter))) throw new AppError(404, "Booking not found");
    throw new AppError(409, "This action isn’t allowed for this booking now");
  }
  sendSuccess(res, { data: booking });
}

export const cancel = (req, res) => transition(req, res, { from: "PENDING", to: "CANCELLED" });

export const accept = (req, res) =>
  transition(req, res, { from: "PENDING", to: "CONFIRMED", where: { eventDate: { $gte: new Date(today()) } } });

export function reject(req, res) {
  const { reason } = validate(
    z.object({ reason: z.string().trim().min(5, "Give a reason (5+ characters)").max(300) }),
    req.body,
  );
  return transition(req, res, { from: "PENDING", to: "REJECTED", set: { rejectionReason: reason } });
}

const PREVIOUS = { PREPARATION: "CONFIRMED", IN_PROGRESS: "PREPARATION", COMPLETED: "IN_PROGRESS" };

export function progress(req, res) {
  const { status } = validate(z.object({ status: z.enum(Object.keys(PREVIOUS)) }), req.body);
  const set = status === "COMPLETED" ? { completedAt: new Date() } : {};
  return transition(req, res, { from: PREVIOUS[status], to: status, set });
}

export async function reportIssue(req, res) {
  const { message } = validate(
    z.object({ message: z.string().trim().min(10, "Describe the issue (10+ characters)").max(500) }),
    req.body,
  );
  const booking = await Booking.findOneAndUpdate(
    { ...ownFilter(req), "issue.isResolved": { $ne: false } },
    { $set: { issue: { message, isResolved: false } } },
    { returnDocument: "after" },
  );
  if (!booking) throw new AppError(409, "An open issue already exists or the booking wasn’t found");
  sendSuccess(res, { data: booking });
}