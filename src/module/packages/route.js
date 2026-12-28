import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { create, getPublic, listOwn, listPublic, remove, update } from "./controller.js";

const router = Router();
const manager = [requireAuth, requireRole("MANAGER")];

router.get("/", listPublic);
router.get("/manage", manager, listOwn);
router.get("/:id", getPublic);
router.post("/", manager, create);
router.patch("/:id", manager, update);
router.delete("/:id", manager, remove);

export default router;