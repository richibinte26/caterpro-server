import mongoose from "mongoose";

export const FOOD_CATEGORIES = ["Appetizer", "Main Course", "Dessert", "Beverage", "Other"];

const menuItemSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  description: { type: String, required: true, trim: true },
  foodCategory: { type: String, enum: FOOD_CATEGORIES, required: true },
  image: String,
});

const packageSchema = new mongoose.Schema(
  {
    managerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    categoryId: { type: mongoose.Schema.Types.ObjectId, ref: "Category", required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    images: { type: [String], required: true },
    pricePerPerson: { type: Number, required: true, min: 1 },
    minGuests: { type: Number, required: true, min: 1 },
    additionalInfo: { type: String, default: "" },
    menuItems: { type: [menuItemSchema], required: true },
    isAvailable: { type: Boolean, default: true },
    isVisible: { type: Boolean, default: true },
    isFeatured: { type: Boolean, default: false },
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export const Package = mongoose.model("Package", packageSchema);