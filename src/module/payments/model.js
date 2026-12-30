import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

const paymentSchema = new mongoose.Schema(
  {
    bookingId: { type: ObjectId, ref: "Booking", required: true },
    customerId: { type: ObjectId, ref: "User", required: true, index: true },
    managerId: { type: ObjectId, ref: "User", required: true, index: true },
    transactionId: { type: String, required: true, unique: true },
    stripeSessionId: { type: String, unique: true, sparse: true },
    amount: { type: Number, required: true },
    currency: { type: String, default: "bdt" },
    method: { type: String, default: "card" },
    status: { type: String, enum: ["PENDING", "PAID", "FAILED", "REFUNDED"], default: "PENDING" },
    paidAt: Date,
  },
  { timestamps: true },
);

// At most one open or successful payment per booking.
paymentSchema.index(
  { bookingId: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ["PENDING", "PAID"] } } },
);

export const Payment = mongoose.model("Payment", paymentSchema);