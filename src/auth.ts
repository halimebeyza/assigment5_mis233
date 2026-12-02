// Halime Beyza Eşgünoğlu, 2024502111
import bcrypt from "bcryptjs";
import type { MiddlewareHandler } from "hono";
import { jwtVerify, SignJWT } from "jose";

export const hashPassword = (plain: string) => bcrypt.hash(plain, 10);
export const checkPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);

export type Role = "user" | "admin";

export type Env = { Variables: { userId: number; role: Role; requestId: string } };

const getJwtKey = (customSecret?: string) =>
  new TextEncoder().encode(
    customSecret ?? Deno.env.get("JWT_SECRET") ?? "dev-secret",
  );

export function signToken(
  userId: number,
  role: Role = "user",
  expiresIn = "1h",
  customSecret?: string,
): Promise<string> {
  return new SignJWT({ role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(userId))
    .setExpirationTime(expiresIn)
    .sign(getJwtKey(customSecret));
}

export async function verifyToken(
  token: string,
): Promise<{ userId: number; role: Role } | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtKey());
    const userId = Number(payload.sub);
    const role = (payload.role as Role | undefined) ?? "user";
    if (!Number.isInteger(userId) || userId <= 0) return null;
    return { userId, role };
  } catch {
    return null;
  }
}

export const requireAuth = (): MiddlewareHandler<Env> => async (c, next) => {
  const header = c.req.header("authorization") ?? "";
  if (!header.startsWith("Bearer ")) {
    return c.json({ error: "unauthorized" }, 401);
  }
  const token = header.slice("Bearer ".length).trim();
  const verified = await verifyToken(token);
  if (!verified) {
    return c.json({ error: "unauthorized" }, 401);
  }
  c.set("userId", verified.userId);
  c.set("role", verified.role);
  await next();
};

export const requireRole =
  (...roles: Role[]): MiddlewareHandler<Env> => async (c, next) => {
    const role = c.get("role");
    if (!role) return c.json({ error: "unauthenticated" }, 401);
    if (!roles.includes(role)) return c.json({ error: "forbidden" }, 403);
    await next();
  };
