
import { AppError } from "../utils/AppError.js";

export function notFound(_req, _res, next) {
  next(new AppError(404, "Route not found"));
}

export function errorHandler(err, _req, res, next) {
  if (res.headersSent) return next(err);

  let status = 500;
  let message = "Something went wrong";
  let errors;

  if (err instanceof AppError) {
    ({ status, message, errors } = err);
  } else if (err.code === 11000) {
    status = 409;
    message = "That value already exists";
  } else if (err.type === "entity.parse.failed") {
    status = 400;
    message = "Invalid JSON body";
  } else if (err.type === "entity.too.large") {
    status = 413;
    message = "Request body is too large";
  }

  if (status >= 500) console.error(err);

  res.status(status).json({
    success: false,
    message,
    ...(errors && { errors }),
  });
}
