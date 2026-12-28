import { AppError } from "./AppError.js";

export function validate(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const errors = result.error.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
    throw new AppError(400, errors[0].message, errors);
  }
  return result.data;
}