import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { create, listActive, listAll, remove, update } from "./controller.js";

const router = Router();
const admin = [requireAuth, requireRole("ADMIN")];

router.get("/", listActive);
router.get("/manage", admin, listAll);
router.post("/", admin, create);
router.patch("/:id", admin, update);
router.delete("/:id", admin, remove);

export default router;