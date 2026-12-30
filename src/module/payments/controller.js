import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import Stripe from "stripe";
import { z } from "zod";
import { AppError } from "../../utils/AppError.js";
import { sendSuccess } from "../../utils/sendSuccess.js";
import { validate } from "../../utils/validate.js";
import { Booking } from "../bookings/model.js";
import { Payment } from "./model.js";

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
  await Booking.updateOne(
    { _id: payment.bookingId, status: "COMPLETED", paymentStatus: { $ne: "PAID" } },
    { paymentStatus: "PAID" },
  );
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