import { z } from "zod";
import { AppError } from "../../utils/AppError.js";
import { sendSuccess } from "../../utils/sendSuccess.js";
import { validate } from "../../utils/validate.js";
import { Booking } from "../bookings/model.js";
import { Review } from "./model.js";

const bookingId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid booking");
const schema = z.object({
  bookingId,
  rating: z.number().int().min(1, "Choose 1–5").max(5, "Choose 1–5"),
  comment: z.string().trim().min(10, "Write at least 10 characters").max(500),
});

export async function create(req, res) {
  const data = validate(schema, req.body);
  const booking = await Booking.findOne({
    _id: data.bookingId,
    customerId: req.user._id,
    status: "COMPLETED",
    paymentStatus: "PAID",
  });
  if (!booking) throw new AppError(409, "You can review only your completed and paid bookings");
  if (await Review.exists({ bookingId: booking._id })) throw new AppError(409, "You already reviewed this booking");

  const review = await Review.create({ ...data, customerId: req.user._id, packageId: booking.packageId });
  sendSuccess(res, { status: 201, data: review });
}

export async function forBooking(req, res) {
  const id = validate(bookingId, req.params.id);
  sendSuccess(res, { data: await Review.findOne({ bookingId: id, customerId: req.user._id }).lean() });
}

export async function latest(_req, res) {
  const data = await Review.find()
    .select("rating comment customerId")
    .populate("customerId", "name")
    .sort({ createdAt: -1 })
    .limit(6)
    .lean();
  sendSuccess(res, { data });
}