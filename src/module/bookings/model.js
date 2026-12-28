import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

export const EVENT_TYPES = ["Wedding", "Corporate", "Birthday", "Outdoor", "Family Gathering", "Other"];
export const STATUSES = ["PENDING", "CONFIRMED", "PREPARATION", "IN_PROGRESS", "COMPLETED", "REJECTED", "CANCELLED"];
export const PAYMENT_STATUSES = ["UNPAID", "PENDING", "PAID", "FAILED", "REFUNDED"];

const bookingSchema = new mongoose.Schema(
  {
    bookingNumber: { type: String, required: true, unique: true },
    customerId: { type: ObjectId, ref: "User", required: true, index: true },
    managerId: { type: ObjectId, ref: "User", required: true, index: true },
    packageId: { type: ObjectId, ref: "Package", required: true, index: true },
    packageSnapshot: {
      name: String,
      image: String,
      categoryName: String,
      pricePerPerson: Number,
      menuItems: [{ _id: false, name: String, description: String, foodCategory: String, image: String }],
    },
    eventType: { type: String, enum: EVENT_TYPES, required: true },
    eventDate: { type: Date, required: true },
    location: { type: String, required: true },
    guestCount: { type: Number, required: true, min: 1 },
    specialRequirements: { type: String, default: "" },
    totalAmount: { type: Number, required: true, min: 1 },
    status: { type: String, enum: STATUSES, default: "PENDING", index: true },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: "UNPAID" },
    rejectionReason: String,
    issue: { message: String, isResolved: Boolean, adminNote: String },
    statusHistory: [{ _id: false, status: String, by: { type: ObjectId, ref: "User" }, at: Date }],
    completedAt: Date,
  },
  { timestamps: true },
);

export const Booking = mongoose.model("Booking", bookingSchema);