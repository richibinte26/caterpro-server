import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { changeRole, listCustomers, me, updateMe } from "./controller.js";

const router = Router();
const admin = requireRole("ADMIN");

router.use(requireAuth);
router.get("/me", me);
router.patch("/me", updateMe);
router.get("/customers", admin, listCustomers);
router.patch("/:id/role", admin, changeRole);

export default router;