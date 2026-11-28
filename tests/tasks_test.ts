// Halime Beyza Eşgünoğlu, 2024502111
// TODO R7: no token is 401, create and list work, a user cannot read or change
// another user's task, an invalid status is 400, pagination returns the right page.
// STUDENT NAME, STUDENT NUMBER
import { assertEquals } from "@std/assert";
import { eq } from "drizzle-orm";
import { createDb, migrate } from "../src/db.ts";
import { tasks, users } from "../src/schema.ts";

Deno.test("tasks table inserts and reads a task row through Drizzle", async () => {
  const file = await Deno.makeTempFile({ suffix: ".db" });
  const db = createDb(`file:${file}`);
  await migrate(db);

  const [user] = await db.db.insert(users).values({
    email: "test@example.com",
    passwordHash: "fake-hash",
  }).returning();

  const [created] = await db.db.insert(tasks).values({
    userId: user.id,
    title: "Learn Drizzle",
  }).returning();

  const [found] = await db.db.select().from(tasks).where(eq(tasks.id, created.id));
  assertEquals(found.title, "Learn Drizzle");
  assertEquals(found.status, "todo");
  assertEquals(found.priority, "medium");
});
