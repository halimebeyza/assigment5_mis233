// Halime Beyza Eşgünoğlu, 2024502111
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate as runMigrations } from "drizzle-orm/libsql/migrator";
import * as schema from "./schema.ts";

export type Db = ReturnType<typeof createDb>;

/** Open a database. Tests pass a temporary file. */
export function createDb(url: string) {
  const client = createClient({ url });
  const db = drizzle(client, { schema });
  return { db, client };
}

/** Apply all generated Drizzle Kit SQL migrations in ./drizzle. */
export async function migrate({ db }: Db) {
  await runMigrations(db, { migrationsFolder: "./drizzle" });
}
