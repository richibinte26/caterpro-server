import { randomBytes } from "node:crypto";
import { z } from "zod";
import { AppError } from "../../utils/AppError.js";
import { sendSuccess } from "../../utils/sendSuccess.js";
import { validate } from "../../utils/validate.js";
import { publicFilter } from "../packages/controller.js";
import { Package } from "../packages/model.js";
import { User } from "../users/model.js";
import { Booking, EVENT_TYPES } from "./model.js";

const MAX_TOTAL = 999999; // keeps totals within payment limits
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });

const schema = z.object({
  packageId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid package"),
  eventType: z.enum(EVENT_TYPES),
  eventDate: z.iso.date("Choose a valid date").refine((v) => v > today(), "Event date must be in the future"),
  location: z.string().trim().min(5, "Enter the full location").max(200),
  guestCount: z.number().int().min(1).max(5000),
  specialRequirements: z.string().trim().max(1000).default(""),
  phone: z.string().trim().regex(/^\+?\d{10,15}$/, "Enter 10–15 digits").optional(),
});

export async function create(req, res) {
  const { packageId, phone, ...details } = validate(schema, req.body);

  const pkg = await Package.findOne({ ...(await publicFilter()), _id: packageId })
    .populate("categoryId", "name")
    .lean();
  if (!pkg) throw new AppError(404, "This package is not available");
  if (details.guestCount < pkg.minGuests) {
    throw new AppError(400, `This package needs at least ${pkg.minGuests} guests`);
  }

  const totalAmount = pkg.pricePerPerson * details.guestCount;
  if (totalAmount > MAX_TOTAL) throw new AppError(400, `The total can’t exceed ৳${MAX_TOTAL}`);

  if (!req.user.phone) {
    if (!phone) throw new AppError(400, "Add a phone number to book");
    await User.updateOne({ _id: req.user._id }, { phone });
  }

  const booking = await Booking.create({
    ...details,
    bookingNumber: `CP-${randomBytes(4).toString("hex").toUpperCase()}`,
    customerId: req.user._id,
    managerId: pkg.managerId,
    packageId: pkg._id,
    packageSnapshot: {
      name: pkg.name,
      image: pkg.images[0],
      categoryName: pkg.categoryId?.name,
      pricePerPerson: pkg.pricePerPerson,
      menuItems: pkg.menuItems.map(({ name, description, foodCategory, image }) => ({ name, description, foodCategory, image })),
    },
    totalAmount,
    statusHistory: [{ status: "PENDING", by: req.user._id, at: new Date() }],
  });

  sendSuccess(res, { status: 201, data: booking });
}