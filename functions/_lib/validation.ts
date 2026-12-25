import { ApiError } from "./http";

export function normalizeEmail(value: unknown): string {
  if (typeof value !== "string") {
    throw new ApiError(400, "Enter a valid email address.");
  }
  const email = value.trim().toLowerCase();
  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw new ApiError(400, "Enter a valid email address.");
  }
  return email;
}

export function validateDisplayName(value: unknown): string {
  if (typeof value !== "string") {
    throw new ApiError(400, "Enter a display name.");
  }
  const name = value.trim();
  if (name.length < 2 || name.length > 24) {
    throw new ApiError(400, "Display names must be 2–24 characters long.");
  }
  if (!/^[\p{L}\p{N} _'-]+$/u.test(name)) {
    throw new ApiError(400, "Use letters, numbers, spaces, apostrophes, or hyphens in the display name.");
  }
  return name;
}

export function validateNewPassword(value: unknown): string {
  if (typeof value !== "string" || value.length < 12 || value.length > 128) {
    throw new ApiError(400, "Passwords must be 12–128 characters long.");
  }
  return value;
}

export function validateLoginPassword(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 128) {
    throw new ApiError(400, "Enter your password.");
  }
  return value;
}
