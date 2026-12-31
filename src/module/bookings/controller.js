import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { AppError } from "../../utils/AppError.js";
import { sendSuccess } from "../../utils/sendSuccess.js";
import { validate } from "../../utils/validate.js";
import { notify } from "../notifications/model.js";
import { publicFilter } from "../packages/controller.js";
import { Package } from "../packages/model.js";
import { User } from "../users/model.js";
import { Booking, EVENT_TYPES, PAYMENT_STATUSES, STATUSES } from "./model.js";

const MAX_TOTAL = 999999;
const LIMIT = 10;
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
const link = (role, id) => `/dashboard/${role}/bookings/${id}`;
const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid ID");
const page = z.coerce.number().int().min(1).default(1);
const reasonText = z.string().trim().min(5, "Give at least 5 characters").max(300);

const schema = z.object({
  packageId: objectId,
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

  const number = booking.bookingNumber;
  await Promise.all([
    notify(req.user._id, `Request ${number} submitted. Total ৳${totalAmount}.`, link("customer", booking._id)),
    notify(pkg.managerId, `New booking request ${number}.`, link("manager", booking._id)),
  ]);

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

function scope(user) {
  if (user.role === "ADMIN") return {};
  return user.role === "MANAGER" ? { managerId: user._id } : { customerId: user._id };
}

function ownFilter(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new AppError(404, "Booking not found");
  return { ...scope(req.user), _id: req.params.id };
}

async function sendPage(res, filter, current) {
  const [data, total] = await Promise.all([
    Booking.find(filter)
      .select("-packageSnapshot.menuItems")
      .populate("customerId", "name email phone")
      .populate("managerId", "name business.name")
      .sort({ createdAt: -1, _id: 1 })
      .skip((current - 1) * LIMIT)
      .limit(LIMIT)
      .lean(),
    Booking.countDocuments(filter),
  ]);
  sendSuccess(res, { data, meta: { page: current, total, totalPages: Math.ceil(total / LIMIT) || 1 } });
}

export async function list(req, res) {
  const query = validate(z.object({ view: z.enum(Object.keys(VIEWS)).default("all"), page }), req.query);
  const filter = { ...scope(req.user), ...(VIEWS[query.view] && { status: { $in: VIEWS[query.view] } }) };
  await sendPage(res, filter, query.page);
}

export async function listAll(req, res) {
  const query = validate(
    z.object({
      q: z.string().trim().max(60).optional(),
      managerId: objectId.optional(),
      date: z.iso.date().optional(),
      status: z.enum(STATUSES).optional(),
      paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
      issue: z.literal("open").optional(),
      page,
    }),
    req.query,
  );

  const filter = {};
  if (query.q) {
    const name = new RegExp(query.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.customerId = { $in: await User.find({ name }).distinct("_id") };
  }
  if (query.managerId) filter.managerId = query.managerId;
  if (query.date) filter.eventDate = new Date(query.date);
  if (query.status) filter.status = query.status;
  if (query.paymentStatus) filter.paymentStatus = query.paymentStatus;
  if (query.issue) filter["issue.isResolved"] = false;
  await sendPage(res, filter, query.page);
}

export async function managerOptions(_req, res) {
  const data = await User.find({ role: "MANAGER" }).select("name business.name").sort({ name: 1 }).lean();
  sendSuccess(res, { data });
}

export async function detail(req, res) {
  const booking = await Booking.findOne(ownFilter(req))
    .populate("customerId", "name email phone")
    .populate("managerId", "name phone business.name")
    .lean();
  if (!booking) throw new AppError(404, "Booking not found");
  sendSuccess(res, { data: booking });
}

const MESSAGES = {
  CONFIRMED: "was accepted and is confirmed",
  REJECTED: "was rejected",
  PREPARATION: "is being prepared",
  IN_PROGRESS: "is in progress",
  COMPLETED: "is completed. You can now pay",
};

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

  const { bookingNumber: number, customerId, managerId, _id } = booking;
  if (to === "CANCELLED") {
    await notify(managerId, `Booking ${number} was cancelled.`, link("manager", _id));
    if (req.user.role === "ADMIN") {
      await notify(customerId, `Booking ${number} was cancelled by an admin.`, link("customer", _id));
    }
  } else {
    await notify(customerId, `Booking ${number} ${MESSAGES[to]}.`, link("customer", _id));
  }
  sendSuccess(res, { data: booking });
}

export const cancel = (req, res) => transition(req, res, { from: "PENDING", to: "CANCELLED" });

export const accept = (req, res) =>
  transition(req, res, { from: "PENDING", to: "CONFIRMED", where: { eventDate: { $gte: new Date(today()) } } });

export function reject(req, res) {
  const { reason } = validate(z.object({ reason: reasonText }), req.body);
  return transition(req, res, { from: "PENDING", to: "REJECTED", set: { rejectionReason: reason } });
}

const PREVIOUS = { PREPARATION: "CONFIRMED", IN_PROGRESS: "PREPARATION", COMPLETED: "IN_PROGRESS" };

export function progress(req, res) {
  const { status } = validate(z.object({ status: z.enum(Object.keys(PREVIOUS)) }), req.body);
  const set = status === "COMPLETED" ? { completedAt: new Date() } : {};
  return transition(req, res, { from: PREVIOUS[status], to: status, set });
}

export function adminCancel(req, res) {
  const { reason } = validate(z.object({ reason: reasonText }), req.body);
  const from = { $in: ["PENDING", "CONFIRMED", "PREPARATION", "IN_PROGRESS"] };
  return transition(req, res, { from, to: "CANCELLED", set: { rejectionReason: reason } });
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

export async function resolveIssue(req, res) {
  const { note } = validate(z.object({ note: reasonText }), req.body);
  const booking = await Booking.findOneAndUpdate(
    { ...ownFilter(req), "issue.isResolved": false },
    { $set: { "issue.isResolved": true, "issue.adminNote": note } },
    { returnDocument: "after" },
  );
  if (!booking) throw new AppError(409, "There is no open issue");
  await notify(booking.customerId, `Issue on ${booking.bookingNumber} resolved: ${note}`, link("customer", booking._id));
  sendSuccess(res, { data: booking });
}