import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { checkout, verify } from "./controller.js";

const router = Router();

router.use(requireAuth, requireRole("CUSTOMER"));
router.post("/checkout", checkout);
router.post("/verify", verify);

export default router;