import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { list, setStatus } from "./controller.js";

const router = Router();

router.use(requireAuth, requireRole("ADMIN"));
router.get("/", list);
router.patch("/:id/status", setStatus);

export default router;