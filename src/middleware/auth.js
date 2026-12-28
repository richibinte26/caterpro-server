import { createRemoteJWKSet, jwtVerify } from "jose";
import mongoose from "mongoose";
import { User } from "../module/users/model.js";
import { AppError } from "../utils/AppError.js";

const TOKEN_ERRORS = /^ERR_(JWT|JWS|JWKS_NO_MATCHING|JOSE_ALG)/;
let jwks;

export async function requireAuth(req, _res, next) {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) throw new AppError(401, "Authentication required");

  const baseUrl = process.env.BETTER_AUTH_URL;
  if (!baseUrl) throw new Error("BETTER_AUTH_URL is required");
  jwks ??= createRemoteJWKSet(new URL("/api/auth/jwks", baseUrl));

  let payload;
  try {
    ({ payload } = await jwtVerify(token, jwks, {
      issuer: baseUrl,
      audience: baseUrl,
      algorithms: ["EdDSA"],
    }));
  } catch (error) {
    if (TOKEN_ERRORS.test(error.code)) throw new AppError(401, "Invalid or expired token");
    throw error;
  }

  const user = mongoose.isValidObjectId(payload.sub) ? await User.findById(payload.sub).lean() : null;
  if (!user) throw new AppError(401, "Account not found");
  if (user.isActive === false) throw new AppError(403, "Your account is deactivated");

  req.user = user;
  next();
}

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!roles.includes(req.user?.role)) throw new AppError(403, "You don’t have permission");
    next();
  };
}