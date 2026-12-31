import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { create, getPublic, listAll, listOwn, listPublic, remove, update } from "./controller.js";

const router = Router();
const manager = [requireAuth, requireRole("MANAGER")];
const editor = [requireAuth, requireRole("MANAGER", "ADMIN")];

router.get("/", listPublic);
router.get("/manage", manager, listOwn);
router.get("/admin", requireAuth, requireRole("ADMIN"), listAll);
router.get("/:id", getPublic);
router.post("/", manager, create);
router.patch("/:id", editor, update);
router.delete("/:id", editor, remove);

export default router;