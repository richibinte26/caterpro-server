import { Router } from "express";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { checkout, list, listAwaiting, verify } from "./controller.js";

const router = Router();
const customer = requireRole("CUSTOMER");
const any = requireRole("CUSTOMER", "MANAGER", "ADMIN");

router.use(requireAuth);
router.get("/", any, list);
router.get("/awaiting", any, listAwaiting);
router.post("/checkout", customer, checkout);
router.post("/verify", customer, verify);

export default router;