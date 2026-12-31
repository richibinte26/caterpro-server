import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

const reviewSchema = new mongoose.Schema(
  {
    bookingId: { type: ObjectId, ref: "Booking", required: true, unique: true },
    customerId: { type: ObjectId, ref: "User", required: true },
    packageId: { type: ObjectId, ref: "Package", required: true, index: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);

export const Review = mongoose.model("Review", reviewSchema);