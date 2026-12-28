import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { create } from "./controller.js";

const router = Router();

router.post("/", requireAuth, requireRole("CUSTOMER"), create);

export default router;