import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { chat } from "./controller.js";
import { chatLimit } from "./rateLimit.js";

const router = Router();

router.post("/chat", requireAuth, requireRole("CUSTOMER"), chatLimit, chat);

export default router;