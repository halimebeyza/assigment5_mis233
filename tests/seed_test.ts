// Halime Beyza Eşgünoğlu, 2024502111
import { assertEquals, assertRejects } from "@std/assert";
import { count } from "drizzle-orm";
import { seedDatabase } from "../scripts/seed.ts";
import { createDb } from "../src/db.ts";
import { tasks, users } from "../src/schema.ts";

Deno.test("seedDatabase inserts 2 users and 20 tasks and is safe to run twice", async () => {
  const file = await Deno.makeTempFile({ suffix: ".db" });
  const db = createDb(`file:${file}`);

  const first = await seedDatabase(db, "development");
  assertEquals(first, { users: 2, tasksAdded: 20 });

  // Running a second time must not duplicate users or tasks
  const second = await seedDatabase(db, "development");
  assertEquals(second, { users: 2, tasksAdded: 0 });

  const [{ userCount }] = await db.db.select({ userCount: count() }).from(users);
  const [{ taskCount }] = await db.db.select({ taskCount: count() }).from(tasks);
  assertEquals(userCount, 2);
  assertEquals(taskCount, 20);
});

Deno.test("seedDatabase refuses to run in production", async () => {
  const file = await Deno.makeTempFile({ suffix: ".db" });
  const db = createDb(`file:${file}`);

  await assertRejects(
    () => seedDatabase(db, "production"),
    Error,
    "production",
  );
});
