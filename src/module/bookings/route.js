import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import * as c from "./controller.js";

const router = Router();
const customer = requireRole("CUSTOMER");
const manager = requireRole("MANAGER");
const admin = requireRole("ADMIN");

router.use(requireAuth);
router.get("/", requireRole("CUSTOMER", "MANAGER"), c.list);
router.post("/", customer, c.create);
router.get("/admin", admin, c.listAll);
router.get("/managers", admin, c.managerOptions);
router.get("/:id", requireRole("CUSTOMER", "MANAGER", "ADMIN"), c.detail);
router.patch("/:id/cancel", customer, c.cancel);
router.patch("/:id/accept", manager, c.accept);
router.patch("/:id/reject", manager, c.reject);
router.patch("/:id/progress", manager, c.progress);
router.patch("/:id/admin-cancel", admin, c.adminCancel);
router.post("/:id/issue", customer, c.reportIssue);
router.patch("/:id/issue", admin, c.resolveIssue);

export default router;