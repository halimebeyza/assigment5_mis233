// Halime Beyza Eşgünoğlu, 2024502111
import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./db.ts";
import { users } from "./schema.ts";
import {
  checkPassword,
  createSession,
  type Env,
  hashPassword,
  requireAuth,
} from "./auth.ts";

const Credentials = z.object({
  email: z.email(),
  password: z.string().min(8),
});

/** Build the whole application around a database, so tests can give it their own. */
export function createApp(db: Db) {
  const app = new Hono<Env>();

  // Worked example: a health check.
  app.get("/health", (c) => c.json({ ok: true }));

  app.post("/auth/register", async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const parsed = Credentials.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "validation failed", issues: parsed.error.issues }, 400);
    }

    const email = parsed.data.email.toLowerCase();
    const [existing] = await db.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email));
    if (existing) {
      return c.json({ error: "email already registered" }, 409);
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const [created] = await db.db
      .insert(users)
      .values({ email, passwordHash })
      .returning({ id: users.id, email: users.email });

    return c.json(created, 201);
  });

  // TODO R3: POST /auth/login
  app.post("/auth/login", async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const parsed = Credentials.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "validation failed", issues: parsed.error.issues }, 400);
    }

    const email = parsed.data.email.toLowerCase();
    const [user] = await db.db
      .select()
      .from(users)
      .where(eq(users.email, email));

    if (!user || !(await checkPassword(parsed.data.password, user.passwordHash))) {
      return c.json({ error: "invalid email or password" }, 401);
    }

    const token = await createSession(db, user.id);
    return c.json({ token });
  });

  app.use("/api/*", requireAuth(db));

  app.get("/api/me", (c) => c.json({ userId: c.get("userId") }));
  // TODO R4: GET/POST /api/tasks and GET/PUT/DELETE /api/tasks/:id, only for the owner.
  // TODO R5: one error shape for every failure: { "error": "message", "issues": [...] }.

  app.notFound((c) => c.json({ error: "not found" }, 404));
  return app;
}
