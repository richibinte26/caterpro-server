import { sendSuccess } from "../../utils/sendSuccess.js";
import { Booking } from "../bookings/model.js";
import { Package } from "../packages/model.js";
import { Payment } from "../payments/model.js";
import { User } from "../users/model.js";

const card = (label, value, money = false) => ({ label, value, money });

export async function overview(req, res) {
  const { role, _id } = req.user;
  const match = role === "ADMIN" ? {} : role === "MANAGER" ? { managerId: _id } : { customerId: _id };

  const facets = {
    statuses: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
    popular: [
      { $match: { status: { $nin: ["CANCELLED", "REJECTED"] } } },
      { $group: { _id: "$packageId", name: { $last: "$packageSnapshot.name" }, count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: 5 },
    ],
    awaiting: [
      { $match: { status: "COMPLETED", paymentStatus: { $ne: "PAID" } } },
      { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: "$totalAmount" } } },
    ],
  };
  if (role === "ADMIN") {
    facets.perManager = [
      { $group: { _id: "$managerId", count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: 10 },
      { $lookup: { from: "user", localField: "_id", foreignField: "_id", as: "m" } },
      { $project: { count: 1, name: { $ifNull: [{ $first: "$m.business.name" }, { $first: "$m.name" }] } } },
    ];
  }

  const paid = { $match: { ...match, status: "PAID" } };
  const [[stats], [revenue], monthly, recent] = await Promise.all([
    Booking.aggregate([{ $match: match }, { $facet: facets }]),
    Payment.aggregate([paid, { $group: { _id: null, amount: { $sum: "$amount" }, count: { $sum: 1 } } }]),
    Payment.aggregate([
      paid,
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$paidAt", timezone: "Asia/Dhaka" } }, amount: { $sum: "$amount" } } },
      { $sort: { _id: -1 } },
      { $limit: 12 },
      { $sort: { _id: 1 } },
    ]),
    Booking.find(match).select("bookingNumber packageSnapshot.name status paymentStatus totalAmount").sort({ createdAt: -1 }).limit(5).lean(),
  ]);

  const byStatus = Object.fromEntries(stats.statuses.map((s) => [s._id, s.count]));
  const total = stats.statuses.reduce((sum, s) => sum + s.count, 0);
  const confirmed = (byStatus.CONFIRMED ?? 0) + (byStatus.PREPARATION ?? 0) + (byStatus.IN_PROGRESS ?? 0);
  const completed = byStatus.COMPLETED ?? 0;
  const amount = revenue?.amount ?? 0;
  let cards;

  if (role === "CUSTOMER") {
    cards = [
      card("Total bookings", total),
      card("Pending requests", byStatus.PENDING ?? 0),
      card("Confirmed bookings", confirmed),
      card("Completed events", completed),
      card("Total amount paid", amount, true),
    ];
  } else if (role === "MANAGER") {
    cards = [
      card("Catering packages", await Package.countDocuments({ managerId: _id, isDeleted: false })),
      card("Booking requests", total),
      card("Confirmed bookings", confirmed),
      card("Completed events", completed),
      card("Revenue received", amount, true),
      card("Successful transactions", revenue?.count ?? 0),
      card("Events awaiting payment", stats.awaiting[0]?.count ?? 0),
      card("Pending payments", stats.awaiting[0]?.amount ?? 0, true),
    ];
  } else {
    const [customers, managers, packages] = await Promise.all([
      User.countDocuments({ role: "CUSTOMER" }),
      User.countDocuments({ role: "MANAGER" }),
      Package.countDocuments({ isDeleted: false }),
    ]);
    cards = [
      card("Registered customers", customers),
      card("Catering managers", managers),
      card("Catering packages", packages),
      card("Total bookings", total),
      card("Completed events", completed),
      card("Revenue received", amount, true),
      card("Awaiting payment", stats.awaiting[0]?.count ?? 0),
    ];
  }

  sendSuccess(res, {
    data: {
      cards,
      recent,
      statuses: stats.statuses.map((s) => ({ name: s._id.replace("_", " "), count: s.count })),
      monthly: monthly.map((m) => ({ name: m._id, amount: m.amount })),
      popular: stats.popular.map(({ name, count }) => ({ name, count })),
      perManager: stats.perManager?.map(({ name, count }) => ({ name, count })) ?? null,
    },
  });
}