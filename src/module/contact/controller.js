import { z } from "zod";
import { sendSuccess } from "../../utils/sendSuccess.js";
import { validate } from "../../utils/validate.js";
import { ContactMessage } from "./model.js";

const schema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(60),
  email: z.email("Enter a valid email"),
  subject: z.string().trim().min(3, "Subject is too short").max(100),
  message: z.string().trim().min(10, "Message is too short").max(1000),
});

export async function create(req, res) {
  await ContactMessage.create(validate(schema, req.body));
  sendSuccess(res, { status: 201 });
}