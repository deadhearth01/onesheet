import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Bindings } from "./env";

const COOKIE = "onesheet_session";
const THIRTY_DAYS = 30 * 24 * 60 * 60;
const encoder = new TextEncoder();

type AppContext = Context<{ Bindings: Bindings }>;

export async function unlock(c: AppContext, passcode: string): Promise<boolean> {
  const expected = c.env.STUDIO_PASSCODE;
  if (!expected || !(await sameText(passcode, expected))) return false;
  const expires = Math.floor(Date.now() / 1000) + THIRTY_DAYS;
  setCookie(c, COOKIE, `${expires}.${await sign(String(expires), expected)}`, {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Strict",
    path: "/",
    maxAge: THIRTY_DAYS,
  });
  return true;
}

export function lock(c: AppContext): void {
  deleteCookie(c, COOKIE, { path: "/" });
}

/** The cookie is signed with the passcode, so changing the passcode signs everyone out. */
export async function isUnlocked(c: AppContext): Promise<boolean> {
  const passcode = c.env.STUDIO_PASSCODE;
  const [expires = "", signature = ""] = (getCookie(c, COOKIE) ?? "").split(".");
  if (!passcode || !signature || !(Number(expires) > Date.now() / 1000)) return false;
  return sameText(signature, await sign(expires, passcode));
}

async function sign(text: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(text));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Compares in constant time. Hashing first makes both sides the same length. */
async function sameText(a: string, b: string): Promise<boolean> {
  const [left, right] = await Promise.all([a, b].map((text) => crypto.subtle.digest("SHA-256", encoder.encode(text))));
  return left !== undefined && right !== undefined && crypto.subtle.timingSafeEqual(left, right);
}
