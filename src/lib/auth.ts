import { timingSafeEqual } from "node:crypto";

export function passwordOk(given: unknown): boolean {
  const expected = process.env.APP_PASSWORD ?? "";
  if (!expected || typeof given !== "string" || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
