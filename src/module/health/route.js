import { Router } from "express";
import { sendSuccess } from "../../utils/sendSuccess.js";

const router = Router();

router.get("/", (_req, res) => {
  sendSuccess(res, { data: { status: "ok" } });
});

export default router;