import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { sendSuccess } from "../../utils/sendSuccess.js";

const router = Router();

router.get("/me", requireAuth, (req, res) => {
  const { _id, name, email, phone, image, role } = req.user;
  sendSuccess(res, { data: { id: _id, name, email, phone, image, role } });
});

export default router;