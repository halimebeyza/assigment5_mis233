// Halime Beyza Eşgünoğlu, 2024502111
import { Hono } from "hono";
import { and, count, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./db.ts";
import type { SqlitePool } from "./pool.ts";
import { tasks, users } from "./schema.ts";
import {
  checkPassword,
  type Env,
  hashPassword,
  requireAuth,
  requireRole,
  signToken,
  verifyToken,
} from "./auth.ts";

const Credentials = z.object({
  email: z.email(),
  password: z.string().min(8),
});

const TaskBody = z.object({
  title: z.string().trim().min(1).max(100),
  status: z.enum(["todo", "in-progress", "done"]).default("todo"),
  priority: z.enum(["low", "medium", "high"]).default("medium"),
  description: z.string().max(500).nullable().optional(),
});

const ListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(["todo", "in-progress", "done"]).optional(),
});

/** Build the whole application around a database, so tests can give it their own. */
export type AppOptions = {
  kv?: Deno.Kv;
  pool?: SqlitePool;
  adminEmail?: string;
  uploadDir?: string;
  onTaskDbRead?: () => void;
};
export function createApp(db: Db, options: AppOptions = {}) {
  const loginFails = new Map<string, { count: number; resetAt: number }>();
  const sockets = new Map<number, Set<WebSocket>>();

  const notifyUser = (userId: number, event: { type: string; task: unknown }) => {
    const set = sockets.get(userId);
    if (!set) return;
    const payload = JSON.stringify(event);
    for (const ws of set) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
      }
    }
  };
  const app = new Hono<Env>();
  app.use("*", async (c, next) => {
    const requestId = crypto.randomUUID();
    c.set("requestId", requestId);
    c.header("x-request-id", requestId);
    const start = performance.now();
    await next();
    console.log(JSON.stringify({
      requestId,
      method: c.req.method,
      path: c.req.path,
      status: c.res.status,
      ms: Math.round(performance.now() - start),
    }));
  });

  // Worked example: a health check.
  app.get("/health", (c) => c.json({ ok: true }));
  app.get("/healthz", (c) => c.json({ ok: true }));
  app.get("/readyz", async (c) => {
    try {
      await db.db.run(sql`SELECT 1`);
      return c.json({ ready: true });
    } catch {
      return c.json({ ready: false }, 503);
    }
  });
  app.get("/ws", async (c) => {
    const verified = await verifyToken(c.req.query("token") ?? "");
    if (!verified) return c.json({ error: "unauthorized" }, 401);

    const { socket, response } = Deno.upgradeWebSocket(c.req.raw);
    socket.onopen = () => {
      let set = sockets.get(verified.userId);
      if (!set) {
        set = new Set();
        sockets.set(verified.userId, set);
      }
      set.add(socket);
    };
    socket.onclose = () => {
      const set = sockets.get(verified.userId);
      if (!set) return;
      set.delete(socket);
      if (set.size === 0) sockets.delete(verified.userId);
    };
    return response;
  });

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
    const adminEmail = (options.adminEmail ?? Deno.env.get("ADMIN_EMAIL") ?? "")
      .trim()
      .toLowerCase();
    const role = adminEmail && email === adminEmail ? "admin" : "user";
    const created = await db.db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({ email, passwordHash, role })
        .returning({ id: users.id, email: users.email });
      await tx.insert(tasks).values({
        userId: user.id,
        title: "Welcome!",
        description: "First task created automatically on registration",
      });
      return user;
    });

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
    const now = Date.now();
    const failEntry = loginFails.get(email);
    if (failEntry && failEntry.resetAt > now && failEntry.count >= 5) {
      const retryAfter = Math.max(1, Math.ceil((failEntry.resetAt - now) / 1000));
      c.header("retry-after", String(retryAfter));
      return c.json({ error: "too many failed login attempts" }, 429);
    }

    const [user] = await db.db
      .select()
      .from(users)
      .where(eq(users.email, email));

    if (!user || !(await checkPassword(parsed.data.password, user.passwordHash))) {
      if (!failEntry || failEntry.resetAt <= now) {
        loginFails.set(email, { count: 1, resetAt: now + 60_000 });
      } else {
        failEntry.count += 1;
      }
      return c.json({ error: "invalid email or password" }, 401);
    }

    loginFails.delete(email);
    const token = await signToken(user.id, user.role);
    return c.json({ token });
  });

  app.use("/api/*", requireAuth());

  app.get("/api/me", (c) => c.json({ userId: c.get("userId") }));
  app.get("/api/me/summary", async (c) => {
    const userId = c.get("userId");
    const rows = await db.db
      .select({ status: tasks.status, n: count() })
      .from(tasks)
      .where(and(eq(tasks.userId, userId), isNull(tasks.deletedAt)))
      .groupBy(tasks.status);

    const summary = { todo: 0, "in-progress": 0, done: 0 };
    for (const row of rows) {
      summary[row.status] = row.n;
    }
    return c.json(summary);
  });
  app.get("/api/admin/users", requireRole("admin"), async (c) => {
    const list = await db.db
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
        createdAt: users.createdAt,
      })
      .from(users);
    return c.json({ users: list });
  });

  // TODO R4: GET/POST /api/tasks and GET/PUT/DELETE /api/tasks/:id, only for the owner.
  const own = (id: number, userId: number) =>
    and(eq(tasks.id, id), eq(tasks.userId, userId), isNull(tasks.deletedAt));

  const parseId = (raw: string): number | null => {
    const n = Number(raw);
    return Number.isInteger(n) && n > 0 ? n : null;
  };
  const kv = options.kv;
  const uploadDir = options.uploadDir ?? "./uploads";
  const withTaskDb = <R>(fn: (orm: Db["db"]) => Promise<R>): Promise<R> =>
    options.pool ? options.pool.useDb(fn) : fn(db.db);
  const taskCacheKey = (userId: number, id: number) => ["task", userId, id] as const;

  app.get("/api/tasks", async (c) => {
    const parsed = ListQuery.safeParse(c.req.query());
    if (!parsed.success) {
      return c.json({ error: "validation failed", issues: parsed.error.issues }, 400);
    }

    const { page, limit, status } = parsed.data;
    const filter = status
      ? and(
        eq(tasks.userId, c.get("userId")),
        eq(tasks.status, status),
        isNull(tasks.deletedAt),
      )
      : and(eq(tasks.userId, c.get("userId")), isNull(tasks.deletedAt));

    const { items, total } = await withTaskDb(async (orm) => {
      const rows = await orm
        .select()
        .from(tasks)
        .where(filter)
        .limit(limit)
        .offset((page - 1) * limit);

      const [{ total }] = await orm
        .select({ total: count() })
        .from(tasks)
        .where(filter);

      return { items: rows, total };
    });

    return c.json({ items, page, limit, total });
  });

  app.post("/api/tasks", async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const parsed = TaskBody.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "validation failed", issues: parsed.error.issues }, 400);
    }

    const [created] = await withTaskDb((orm) =>
      orm
        .insert(tasks)
        .values({ ...parsed.data, userId: c.get("userId") })
        .returning()
    );
    notifyUser(c.get("userId"), { type: "created", task: created });
    return c.json(created, 201);
  });

  app.get("/api/tasks/:id", async (c) => {
    const id = parseId(c.req.param("id"));
    if (id === null) return c.json({ error: "not found" }, 404);

    const userId = c.get("userId");
    const key = taskCacheKey(userId, id);
    if (kv) {
      const hit = await kv.get(key);
      if (hit.value) return c.json(hit.value);
    }

    options.onTaskDbRead?.();
    const [task] = await withTaskDb((orm) =>
      orm
        .select()
        .from(tasks)
        .where(own(id, userId))
    );
    if (!task) return c.json({ error: "not found" }, 404);

    if (kv) await kv.set(key, task, { expireIn: 60_000 });
    return c.json(task);
  });

  app.put("/api/tasks/:id", async (c) => {
    const id = parseId(c.req.param("id"));
    if (id === null) return c.json({ error: "not found" }, 404);

    const body = await c.req.json().catch(() => ({}));
    const parsed = TaskBody.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "validation failed", issues: parsed.error.issues }, 400);
    }

    const userId = c.get("userId");
    const [updated] = await withTaskDb((orm) =>
      orm
        .update(tasks)
        .set(parsed.data)
        .where(own(id, userId))
        .returning()
    );
    if (!updated) return c.json({ error: "not found" }, 404);

    if (kv) await kv.delete(taskCacheKey(userId, id));
    notifyUser(userId, { type: "updated", task: updated });
    return c.json(updated);
  });

  app.delete("/api/tasks/:id", async (c) => {
    const id = parseId(c.req.param("id"));
    if (id === null) return c.json({ error: "not found" }, 404);

    const userId = c.get("userId");
    const [deleted] = await withTaskDb((orm) =>
      orm
        .update(tasks)
        .set({ deletedAt: Math.floor(Date.now() / 1000) })
        .where(own(id, userId))
        .returning()
    );
    if (!deleted) return c.json({ error: "not found" }, 404);

    if (kv) await kv.delete(taskCacheKey(userId, id));
    notifyUser(userId, { type: "deleted", task: deleted });
    return c.json({ ok: true });
  });

  app.post("/api/tasks/:id/restore", async (c) => {
    const id = parseId(c.req.param("id"));
    if (id === null) return c.json({ error: "not found" }, 404);

    const userId = c.get("userId");
    const [restored] = await withTaskDb((orm) =>
      orm
        .update(tasks)
        .set({ deletedAt: null })
        .where(
          and(
            eq(tasks.id, id),
            eq(tasks.userId, userId),
            isNotNull(tasks.deletedAt),
          ),
        )
        .returning()
    );
    if (!restored) return c.json({ error: "not found" }, 404);

    if (kv) await kv.delete(taskCacheKey(userId, id));
    notifyUser(userId, { type: "restored", task: restored });
    return c.json(restored);
  });

  app.post("/api/tasks/:id/attachment", async (c) => {
    const id = parseId(c.req.param("id"));
    if (id === null) return c.json({ error: "not found" }, 404);

    const userId = c.get("userId");
    const [task] = await withTaskDb((orm) =>
      orm.select().from(tasks).where(own(id, userId))
    );
    if (!task) return c.json({ error: "not found" }, 404);

    const form = await c.req.parseBody();
    const f = form["file"];
    if (!(f instanceof File)) return c.json({ error: "file required" }, 400);
    if (f.size > 1_000_000) return c.json({ error: "too large" }, 413);
    if (!["image/png", "image/jpeg"].includes(f.type)) {
      return c.json({ error: "type not allowed" }, 415);
    }

    const ext = f.type === "image/png" ? "png" : "jpg";
    const filename = `${crypto.randomUUID()}.${ext}`;
    await Deno.mkdir(uploadDir, { recursive: true });
    const bytes = new Uint8Array(await f.arrayBuffer());
    await Deno.writeFile(`${uploadDir}/${filename}`, bytes);

    await withTaskDb((orm) =>
      orm.update(tasks).set({ attachment: filename }).where(own(id, userId))
    );
    if (kv) await kv.delete(taskCacheKey(userId, id));

    return c.json({ attachment: filename, size: f.size, type: f.type });
  });

  app.get("/api/tasks/:id/attachment", async (c) => {
    const id = parseId(c.req.param("id"));
    if (id === null) return c.json({ error: "not found" }, 404);

    const userId = c.get("userId");
    const [task] = await withTaskDb((orm) =>
      orm.select().from(tasks).where(own(id, userId))
    );
    if (!task || !task.attachment) return c.json({ error: "not found" }, 404);

    const bytes = await Deno.readFile(`${uploadDir}/${task.attachment}`);
    const contentType = task.attachment.endsWith(".png") ? "image/png" : "image/jpeg";
    return new Response(bytes, { headers: { "content-type": contentType } });
  });

  // TODO R5: one error shape for every failure: { "error": "message", "issues": [...] }.

  app.notFound((c) => c.json({ error: "not found", requestId: c.get("requestId") }, 404));

  app.onError((err, c) => {
    console.error(err);
    const requestId = c.get("requestId");
    if (requestId) c.header("x-request-id", requestId);
    return c.json({ error: "internal error", requestId }, 500);
  });
  return app;
}
