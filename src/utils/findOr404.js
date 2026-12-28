import mongoose from "mongoose";
import { AppError } from "./AppError.js";

export async function findOr404(Model, id, label) {
  const doc = mongoose.isValidObjectId(id) ? await Model.findById(id) : null;
  if (!doc) throw new AppError(404, `${label} not found`);
  return doc;
}