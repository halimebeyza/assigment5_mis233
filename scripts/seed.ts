// Halime Beyza Eşgünoğlu, 2024502111
import { count, eq } from "drizzle-orm";
import { hashPassword } from "../src/auth.ts";
import { loadConfig } from "../src/config.ts";
import { createDb, type Db, migrate } from "../src/db.ts";
import { tasks, users } from "../src/schema.ts";

const DEMO_USERS = [
  { email: "alice@example.com", password: "password123" },
  { email: "bob@example.com", password: "password123" },
];

const DEMO_TASKS: Array<{
  title: string;
  status: "todo" | "in-progress" | "done";
  priority: "low" | "medium" | "high";
  description: string;
}> = [
  {
    title: "Review lecture slides",
    status: "done",
    priority: "high",
    description: "Week 7 Deno notes",
  },
  {
    title: "Design database schema",
    status: "done",
    priority: "high",
    description: "Users and tasks tables",
  },
  {
    title: "Implement auth routes",
    status: "done",
    priority: "high",
    description: "Register and login",
  },
  {
    title: "Add Zod validation",
    status: "in-progress",
    priority: "medium",
    description: "Validate bodies and queries",
  },
  {
    title: "Write pagination tests",
    status: "in-progress",
    priority: "medium",
    description: "Page 2 with limit 2",
  },
  {
    title: "Configure GitHub Actions",
    status: "done",
    priority: "medium",
    description: "Automated fmt, lint, test",
  },
  {
    title: "Add request ID logging",
    status: "done",
    priority: "low",
    description: "JSON logs with x-request-id",
  },
  {
    title: "Test rate limiting",
    status: "todo",
    priority: "medium",
    description: "429 after 5 failed logins",
  },
  {
    title: "Prepare curl examples",
    status: "todo",
    priority: "low",
    description: "Real outputs for README",
  },
  {
    title: "Update My own log",
    status: "todo",
    priority: "low",
    description: "Document real errors",
  },
];

export async function seedDatabase(
  db: Db,
  appEnv = Deno.env.get("APP_ENV") ?? "development",
) {
  if (appEnv === "production") {
    throw new Error("Refusing to run seed script in production");
  }

  await migrate(db);

  let tasksAdded = 0;

  for (const demo of DEMO_USERS) {
    const passwordHash = await hashPassword(demo.password);
    await db.db
      .insert(users)
      .values({ email: demo.email, passwordHash })
      .onConflictDoNothing();

    const [user] = await db.db
      .select()
      .from(users)
      .where(eq(users.email, demo.email));

    const [{ existing }] = await db.db
      .select({ existing: count() })
      .from(tasks)
      .where(eq(tasks.userId, user.id));

    if (existing === 0) {
      await db.db.insert(tasks).values(
        DEMO_TASKS.map((t) => ({ ...t, userId: user.id })),
      );
      tasksAdded += DEMO_TASKS.length;
    }
  }

  return { users: DEMO_USERS.length, tasksAdded };
}

if (import.meta.main) {
  const config = loadConfig();
  const db = createDb(config.DATABASE_URL);
  const result = await seedDatabase(db, config.APP_ENV);
  console.log("Seed complete:", result);
}
