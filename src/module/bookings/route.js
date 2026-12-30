import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { accept, cancel, create, detail, list, progress, reject, reportIssue } from "./controller.js";

const router = Router();
const customer = requireRole("CUSTOMER");
const manager = requireRole("MANAGER");
const either = requireRole("CUSTOMER", "MANAGER");

router.use(requireAuth);
router.get("/", either, list);
router.post("/", customer, create);
router.get("/:id", either, detail);
router.patch("/:id/cancel", customer, cancel);
router.patch("/:id/accept", manager, accept);
router.patch("/:id/reject", manager, reject);
router.patch("/:id/progress", manager, progress);
router.post("/:id/issue", customer, reportIssue);

export default router;