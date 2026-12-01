// Halime Beyza Eşgünoğlu, 2024502111
import { and, eq, lt } from "drizzle-orm";
import type { Db } from "./db.ts";
import { tasks } from "./schema.ts";

/** Delete tasks that are "done" and older than `days` days. Safe to run repeatedly. */
export async function purgeOldDone(db: Db, days: number): Promise<number> {
  const cutoffSeconds = Math.floor(Date.now() / 1000) - days * 24 * 60 * 60;
  const deleted = await db.db
    .delete(tasks)
    .where(and(eq(tasks.status, "done"), lt(tasks.createdAt, cutoffSeconds)))
    .returning({ id: tasks.id });
  return deleted.length;
}
