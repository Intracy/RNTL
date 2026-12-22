import { randomBytes, createHash } from "node:crypto";
import { CODE_ALPHABET } from "./domain";

export function randomCode(n = 5): string {
  let s = "";
  while (s.length < n) for (const b of randomBytes(n * 2)) if (b < 248 && s.length < n) s += CODE_ALPHABET[b % 31];
  return s;
}
export const secret = (n = 24) => randomBytes(n).toString("base64url");
export const sha256 = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
