// Halime Beyza Eşgünoğlu, 2024502111
import bcrypt from "bcryptjs";
import type { Db } from "./db.ts";
import type { MiddlewareHandler } from "hono";

export const hashPassword = (plain: string) => bcrypt.hash(plain, 10);
export const checkPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);

const SESSION_SECONDS = 60 * 60; // a session lives for one hour

/** Log a user in: store a random token for them and return it. */
export async function createSession(db: Db, userId: number): Promise<string> {
  const token = crypto.randomUUID();
  await db.client.execute({
    sql:
      "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, strftime('%s','now') + ?)",
    args: [token, userId, SESSION_SECONDS],
  });
  return token;
}

/** Return the user id that owns a valid, unexpired token, or null. */
export async function userIdFromToken(db: Db, token: string): Promise<number | null> {
  const res = await db.client.execute({
    sql:
      "SELECT user_id FROM sessions WHERE token = ? AND expires_at > strftime('%s','now')",
    args: [token],
  });
  const id = res.rows[0]?.user_id;
  return id === undefined ? null : Number(id);
}

// TODO R3: write a Hono middleware factory `requireAuth(db)` that reads "Authorization: Bearer <token>",
// answers 401 when it is missing or unknown (use userIdFromToken), and otherwise stores the
// user id with c.set("userId", id) so that the routes can use it.

export type Role = "user" | "admin";

export type Env = { Variables: { userId: number; role: Role; requestId: string } };

export const requireAuth = (db: Db): MiddlewareHandler<Env> => async (c, next) => {
  const header = c.req.header("authorization") ?? "";
  if (!header.startsWith("Bearer ")) {
    return c.json({ error: "unauthorized" }, 401);
  }
  const token = header.slice("Bearer ".length).trim();
  const id = await userIdFromToken(db, token);
  if (id === null) {
    return c.json({ error: "unauthorized" }, 401);
  }
  const res = await db.client.execute({
    sql: "SELECT role FROM users WHERE id = ?",
    args: [id],
  });
  const role = (res.rows[0]?.role as Role | undefined) ?? null;
  if (!role) {
    return c.json({ error: "unauthorized" }, 401);
  }
  c.set("userId", id);
  c.set("role", role);
  await next();
};

export const requireRole =
  (...roles: Role[]): MiddlewareHandler<Env> => async (c, next) => {
    const role = c.get("role");
    if (!role) return c.json({ error: "unauthenticated" }, 401);
    if (!roles.includes(role)) return c.json({ error: "forbidden" }, 403);
    await next();
  };
