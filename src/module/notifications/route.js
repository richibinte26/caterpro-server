import { Router } from "express";
import { requireAuth } from "../../middleware/auth.js";
import { sendSuccess } from "../../utils/sendSuccess.js";
import { Notification } from "./model.js";

const router = Router();
router.use(requireAuth);

router.get("/", async (req, res) => {
  const userId = req.user._id;
  const [data, unread] = await Promise.all([
    Notification.find({ userId }).sort({ createdAt: -1 }).limit(10).lean(),
    Notification.countDocuments({ userId, isRead: false }),
  ]);
  sendSuccess(res, { data, meta: { unread } });
});

router.patch("/read", async (req, res) => {
  await Notification.updateMany({ userId: req.user._id, isRead: false }, { isRead: true });
  sendSuccess(res);
});

export default router;