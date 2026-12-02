// Halime Beyza Eşgünoğlu, 2024502111
import { type Client, createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import type { Db } from "./db.ts";
import * as schema from "./schema.ts";

export class Pool<T> {
  #idle: T[];
  #waiting: ((item: T) => void)[] = [];

  constructor(items: T[]) {
    this.#idle = [...items];
  }

  acquire(): Promise<T> {
    const item = this.#idle.pop();
    if (item !== undefined) return Promise.resolve(item);
    return new Promise((resolve) => this.#waiting.push(resolve));
  }

  release(item: T) {
    const next = this.#waiting.shift();
    if (next) next(item);
    else this.#idle.push(item);
  }

  async use<R>(fn: (item: T) => Promise<R>): Promise<R> {
    const item = await this.acquire();
    try {
      return await fn(item);
    } finally {
      this.release(item);
    }
  }
}

export type SqlitePool = Awaited<ReturnType<typeof createSqlitePool>>;

export async function createSqlitePool(url: string, size = 4) {
  const clients: Client[] = [];
  for (let i = 0; i < size; i++) {
    const client = createClient({ url });
    await client.execute("PRAGMA journal_mode=WAL");
    await client.execute("PRAGMA busy_timeout=5000");
    clients.push(client);
  }

  const pool = new Pool(clients);

  return {
    size,
    useDb<R>(fn: (orm: Db["db"]) => Promise<R>): Promise<R> {
      return pool.use((client) => fn(drizzle(client, { schema })));
    },
    close() {
      for (const client of clients) client.close();
    },
  };
}
