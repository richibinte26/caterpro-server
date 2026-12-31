import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { create, forBooking, latest } from "./controller.js";

const router = Router();
const customer = [requireAuth, requireRole("CUSTOMER")];

router.get("/latest", latest);
router.get("/booking/:id", customer, forBooking);
router.post("/", customer, create);

export default router;