import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import Stripe from "stripe";
import { z } from "zod";
import { AppError } from "../../utils/AppError.js";
import { sendSuccess } from "../../utils/sendSuccess.js";
import { validate } from "../../utils/validate.js";
import { Booking } from "../bookings/model.js";
import { Payment } from "./model.js";
import { notify } from "../notifications/model.js";

let stripeClient;
function stripe() {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error("STRIPE_SECRET_KEY is required");
  return (stripeClient ??= new Stripe(process.env.STRIPE_SECRET_KEY));
}

async function settle(payment, session) {
  const valid =
    session.status === "complete" &&
    session.payment_status === "paid" &&
    session.amount_total === payment.amount * 100 &&
    session.currency === payment.currency &&
    session.metadata?.bookingId === String(payment.bookingId);
  if (!valid) return false;

  await Payment.updateOne(
    { _id: payment._id, status: { $ne: "PAID" } },
    { status: "PAID", paidAt: new Date() },
  );
   const updated = await Booking.updateOne(
    { _id: payment.bookingId, status: "COMPLETED", paymentStatus: { $ne: "PAID" } },
    { paymentStatus: "PAID" },
  );
  if (updated.modifiedCount) {
    await notify(payment.customerId, `Payment of ৳${payment.amount} was successful.`, `/dashboard/customer/bookings/${payment.bookingId}`);
    await notify(payment.managerId, `Payment of ৳${payment.amount} received.`, `/dashboard/manager/bookings/${payment.bookingId}`);
  }
  return true;
}

async function markFailed(payment) {
  await Payment.updateOne({ _id: payment._id, status: "PENDING" }, { status: "FAILED" });
  await Booking.updateOne({ _id: payment.bookingId, paymentStatus: "PENDING" }, { paymentStatus: "FAILED" });
}

export async function checkout(req, res) {
  const { bookingId } = validate(z.object({ bookingId: z.string() }), req.body);
  const booking = mongoose.isValidObjectId(bookingId)
    ? await Booking.findOne({ _id: bookingId, customerId: req.user._id })
    : null;
  if (!booking) throw new AppError(404, "Booking not found");
  if (booking.status !== "COMPLETED") throw new AppError(409, "You can pay after the event is completed");
  if (booking.paymentStatus === "PAID") throw new AppError(409, "This booking is already paid");

  let payment = await Payment.findOne({ bookingId: booking._id, status: { $in: ["PENDING", "PAID"] } });

  if (payment?.stripeSessionId) {
    const session = await stripe().checkout.sessions.retrieve(payment.stripeSessionId);
    if (await settle(payment, session)) return sendSuccess(res, { data: { paid: true } });
    if (session.status === "open") return sendSuccess(res, { data: { url: session.url } });
    if (session.status !== "expired") throw new AppError(409, "Your payment is still processing");
    await markFailed(payment);
    payment = null;
  }

  // A duplicate request hits the unique index and gets a 409.
  payment ??= await Payment.create({
    bookingId: booking._id,
    customerId: booking.customerId,
    managerId: booking.managerId,
    transactionId: `TXN-${randomBytes(8).toString("hex").toUpperCase()}`,
    amount: booking.totalAmount,
  });

  let session;
  try {
    session = await stripe().checkout.sessions.create(
      {
        mode: "payment",
        payment_method_types: ["card"],
        client_reference_id: payment.transactionId,
        metadata: { bookingId: String(booking._id), transactionId: payment.transactionId },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: payment.currency,
              unit_amount: payment.amount * 100,
              product_data: { name: `${booking.packageSnapshot.name} (${booking.bookingNumber})` },
            },
          },
        ],
        success_url: `${process.env.CLIENT_URL}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${process.env.CLIENT_URL}/payment/cancel`,
      },
      { idempotencyKey: payment.transactionId },
    );
  } catch (error) {
    if (error.type === "StripeInvalidRequestError") await markFailed(payment);
    throw error;
  }

  await Payment.updateOne({ _id: payment._id }, { stripeSessionId: session.id });
  await Booking.updateOne({ _id: booking._id, paymentStatus: { $ne: "PAID" } }, { paymentStatus: "PENDING" });
  sendSuccess(res, { data: { url: session.url } });
}

export async function verify(req, res) {
  const { sessionId } = validate(z.object({ sessionId: z.string().min(1).max(200) }), req.body);
  const payment = await Payment.findOne({ stripeSessionId: sessionId, customerId: req.user._id });
  if (!payment) throw new AppError(404, "Payment not found");

  const session = await stripe().checkout.sessions.retrieve(sessionId);
  let status = "PENDING";
  if (await settle(payment, session)) status = "PAID";
  else if (session.status === "expired") {
    await markFailed(payment);
    status = "FAILED";
  }

  sendSuccess(res, {
    data: { status, bookingId: payment.bookingId, amount: payment.amount, transactionId: payment.transactionId },
  });
}
const scope = (user) => {
  if (user.role === "ADMIN") return {};
  return user.role === "MANAGER" ? { managerId: user._id } : { customerId: user._id };
};
const LIMIT = 10;
const page = z.coerce.number().int().min(1).default(1);
const pages = (total) => Math.ceil(total / LIMIT) || 1;

// A temporary Stripe error leaves the payment pending.
async function reconcile(payment) {
  if (!payment.stripeSessionId) return;
  try {
    const session = await stripe().checkout.sessions.retrieve(payment.stripeSessionId);
    if (!(await settle(payment, session)) && session.status === "expired") await markFailed(payment);
  } catch (error) {
    console.error("Payment re-check failed:", error.message);
  }
}

export async function list(req, res) {
  const query = validate(
    z.object({
      status: z.enum(["PENDING", "PAID", "FAILED", "REFUNDED"]).optional(),
      bookingId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid booking").optional(),
      page,
    }),
    req.query,
  );
  const base = scope(req.user);

  const pending = await Payment.find({ ...base, status: "PENDING" }).sort({ updatedAt: 1 }).limit(10).lean();
  await Promise.all(pending.map(reconcile));

  const filter = {
    ...base,
    ...(query.status && { status: query.status }),
    ...(query.bookingId && { bookingId: query.bookingId }),
  };

  const [data, total, [paid], [awaiting]] = await Promise.all([
    Payment.find(filter)
      .populate("bookingId", "bookingNumber")
      .populate("customerId", "name email")
      .populate("managerId", "name business.name")
      .sort({ createdAt: -1, _id: 1 })
      .skip((query.page - 1) * LIMIT)
      .limit(LIMIT)
      .lean(),
    Payment.countDocuments(filter),
    Payment.aggregate([
      { $match: { ...base, status: "PAID" } },
      { $group: { _id: null, amount: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]),
    Booking.aggregate([
      { $match: { ...base, status: "COMPLETED", paymentStatus: { $ne: "PAID" } } },
      { $group: { _id: null, amount: { $sum: "$totalAmount" }, count: { $sum: 1 } } },
    ]),
  ]);

  sendSuccess(res, {
    data,
    meta: {
      page: query.page,
      total,
      totalPages: pages(total),
      paid: { amount: paid?.amount ?? 0, count: paid?.count ?? 0 },
      awaiting: { amount: awaiting?.amount ?? 0, count: awaiting?.count ?? 0 },
    },
  });
}

export async function listAwaiting(req, res) {
  const query = validate(z.object({ page }), req.query);
  const filter = { ...scope(req.user), status: "COMPLETED", paymentStatus: { $ne: "PAID" } };

  const [data, total] = await Promise.all([
    Booking.find(filter)
      .select("bookingNumber totalAmount completedAt customerId managerId")
      .populate("customerId", "name email")
      .populate("managerId", "name business.name")
      .sort({ completedAt: 1, _id: 1 })
      .skip((query.page - 1) * LIMIT)
      .limit(LIMIT)
      .lean(),
    Booking.countDocuments(filter),
  ]);

  sendSuccess(res, { data, meta: { page: query.page, total, totalPages: pages(total) } });
}