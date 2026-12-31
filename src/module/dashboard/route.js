import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { overview } from "./controller.js";

const router = Router();

router.get("/", requireAuth, requireRole("CUSTOMER", "MANAGER", "ADMIN"), overview);

export default router;