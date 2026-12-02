// Halime Beyza Eşgünoğlu, 2024502111
import { OpenAPIHono } from "@hono/zod-openapi";
import { and, count, eq, isNotNull, isNull, sql } from "drizzle-orm";
import {
  checkPassword,
  type Env,
  hashPassword,
  requireAuth,
  requireRole,
  signToken,
  verifyToken,
} from "./auth.ts";
import type { Db } from "./db.ts";
import { routes, SWAGGER_HTML, type TaskRecord } from "./openapi.ts";
import type { SqlitePool } from "./pool.ts";
import { tasks, users } from "./schema.ts";

export type AppOptions = {
  kv?: Deno.Kv;
  pool?: SqlitePool;
  adminEmail?: string;
  uploadDir?: string;
  onTaskDbRead?: () => void;
};

/** Build the whole application around a database, so tests can give it their own. */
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

  const app = new OpenAPIHono<Env>({
    defaultHook: (result, c) => {
      if (!result.success) {
        return c.json(
          { error: "validation failed", issues: result.error.issues },
          400,
        );
      }
    },
  });

  app.openAPIRegistry.registerComponent("securitySchemes", "Bearer", {
    type: "http",
    scheme: "bearer",
    bearerFormat: "JWT",
  });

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

  app.doc("/openapi.json", {
    openapi: "3.0.0",
    info: { title: "Tasks API", version: "1.0.0" },
  });
  app.get("/docs", (c) => c.html(SWAGGER_HTML));

  app.openapi(routes.health, (c) => c.json({ ok: true }, 200));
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

  app.openapi(routes.register, async (c) => {
    const data = c.req.valid("json");
    const email = data.email.toLowerCase();
    const [existing] = await db.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email));
    if (existing) {
      return c.json({ error: "email already registered" }, 409);
    }

    const passwordHash = await hashPassword(data.password);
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

  app.openapi(routes.login, async (c) => {
    const data = c.req.valid("json");
    const email = data.email.toLowerCase();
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

    if (!user || !(await checkPassword(data.password, user.passwordHash))) {
      if (!failEntry || failEntry.resetAt <= now) {
        loginFails.set(email, { count: 1, resetAt: now + 60_000 });
      } else {
        failEntry.count += 1;
      }
      return c.json({ error: "invalid email or password" }, 401);
    }

    loginFails.delete(email);
    const token = await signToken(user.id, user.role);
    return c.json({ token }, 200);
  });

  app.use("/api/*", requireAuth());

  app.openapi(routes.me, (c) => c.json({ userId: c.get("userId") }, 200));

  app.openapi(routes.summary, async (c) => {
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
    return c.json(summary, 200);
  });

  app.use("/api/admin/*", requireRole("admin"));
  app.openapi(routes.adminUsers, async (c) => {
    const list = await db.db
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
        createdAt: users.createdAt,
      })
      .from(users);
    return c.json({ users: list }, 200);
  });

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

  app.openapi(routes.listTasks, async (c) => {
    const { page, limit, status } = c.req.valid("query");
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

    return c.json({ items, page, limit, total }, 200);
  });

  app.openapi(routes.createTask, async (c) => {
    const data = c.req.valid("json");
    const [created] = await withTaskDb((orm) =>
      orm
        .insert(tasks)
        .values({ ...data, userId: c.get("userId") })
        .returning()
    );
    notifyUser(c.get("userId"), { type: "created", task: created });
    return c.json(created, 201);
  });

  app.openapi(routes.getTask, async (c) => {
    const id = parseId(c.req.param("id"));
    if (id === null) return c.json({ error: "not found" }, 404);

    const userId = c.get("userId");
    const key = taskCacheKey(userId, id);
    if (kv) {
      const hit = await kv.get<TaskRecord>(key);
      if (hit.value) return c.json(hit.value, 200);
    }

    options.onTaskDbRead?.();
    const [task] = await withTaskDb((orm) =>
      orm.select().from(tasks).where(own(id, userId))
    );
    if (!task) return c.json({ error: "not found" }, 404);

    if (kv) await kv.set(key, task, { expireIn: 60_000 });
    return c.json(task, 200);
  });

  app.openapi(routes.updateTask, async (c) => {
    const id = parseId(c.req.param("id"));
    if (id === null) return c.json({ error: "not found" }, 404);

    const data = c.req.valid("json");
    const userId = c.get("userId");
    const [updated] = await withTaskDb((orm) =>
      orm.update(tasks).set(data).where(own(id, userId)).returning()
    );
    if (!updated) return c.json({ error: "not found" }, 404);

    if (kv) await kv.delete(taskCacheKey(userId, id));
    notifyUser(userId, { type: "updated", task: updated });
    return c.json(updated, 200);
  });

  app.openapi(routes.deleteTask, async (c) => {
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
    return c.json({ ok: true }, 200);
  });

  app.openapi(routes.restoreTask, async (c) => {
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
    return c.json(restored, 200);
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

  app.notFound((c) => c.json({ error: "not found", requestId: c.get("requestId") }, 404));

  app.onError((err, c) => {
    console.error(err);
    const requestId = c.get("requestId");
    if (requestId) c.header("x-request-id", requestId);
    return c.json({ error: "internal error", requestId }, 500);
  });

  return app;
}
