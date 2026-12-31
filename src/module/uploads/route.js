import { createHash } from "node:crypto";
import { Router } from "express";
import { requireAuth } from "../../middleware/auth.js";
import { AppError } from "../../utils/AppError.js";
import { sendSuccess } from "../../utils/sendSuccess.js";

const router = Router();

router.post("/signature", requireAuth, (req, res) => {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
    throw new AppError(503, "Image upload isn’t configured");
  }

  // Keys must stay in alphabetical order for the signature.
  const params = {
    allowed_formats: "jpg,jpeg,png,webp",
    folder: `caterpro/${req.user._id}`,
    timestamp: Math.floor(Date.now() / 1000),
  };
  const toSign = Object.entries(params).map(([key, value]) => `${key}=${value}`).join("&");
  const signature = createHash("sha1").update(toSign + CLOUDINARY_API_SECRET).digest("hex");

  sendSuccess(res, {
    data: {
      url: `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
      fields: { ...params, api_key: CLOUDINARY_API_KEY, signature },
    },
  });
});

export default router;