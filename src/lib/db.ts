import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;
export type Query = (text: string, params?: unknown[]) => Promise<Row[]>;
export type Database = {
  query: Query;
  tx: <T>(run: (query: Query) => Promise<T>) => Promise<T>;
  exec: (sql: string) => Promise<void>;
};

export const schema = () =>
  readFileSync(path.join(process.cwd(), "db", "schema.sql"), "utf8");

export async function openPostgres(url: string): Promise<Database> {
  const { Pool } = (await import("pg")).default;
  // Always encrypted, except to a database on this machine. Set ORDERS_DATABASE_CA to
  // the provider's certificate to also verify the server's identity.
  const local = ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
  const ca = process.env.ORDERS_DATABASE_CA;
  const pool = new Pool({
    connectionString: url,
    max: 5,
    ssl: local ? false : ca ? { ca } : { rejectUnauthorized: false },
  });
  // The provider closes idle connections; the pool opens a new one when it is needed.
  pool.on("error", (error) => console.warn("Idle database connection closed:", error.message));
  return {
    query: async (text, params) => (await pool.query(text, params)).rows,
    exec: async (sql) => void (await pool.query(sql)),
    tx: async (run) => {
      const client = await pool.connect();
      let broken: Error | undefined;
      const onError = (error: Error) => (broken = error);
      client.on("error", onError);
      try {
        await client.query("begin");
        const result = await run(
          async (text, params) => (await client.query(text, params)).rows,
        );
        await client.query("commit");
        return result;
      } catch (error) {
        await client.query("rollback").catch((e: Error) => (broken = e));
        throw error;
      } finally {
        client.off("error", onError);
        client.release(broken);
      }
    },
  };
}

/** A Postgres that runs inside Node: for development and tests only. */
export async function openLocal(dir?: string): Promise<Database> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dir) mkdirSync(dir, { recursive: true });
  const lite = new PGlite(dir);
  await lite.exec(schema());
  return {
    query: async (text, params) => (await lite.query<Row>(text, params)).rows,
    exec: async (sql) => void (await lite.exec(sql)),
    tx: <T>(run: (query: Query) => Promise<T>) =>
      lite.transaction((t) =>
        run(async (text, params) => (await t.query<Row>(text, params)).rows),
      ) as Promise<T>,
  };
}

/** Test mode, for use on one computer only. The staff layout blocks it on Vercel. */
async function openTest() {
  const { addTestStaff } = await import("./test-mode.ts");
  const database = await openLocal(
    process.env.VERCEL ? undefined : path.join(process.cwd(), ".data", "orders"),
  );
  await addTestStaff(database);
  return database;
}

const store = globalThis as unknown as { __orders_db?: Promise<Database> };

export async function db(): Promise<Database> {
  if (!store.__orders_db) {
    const url = process.env.ORDERS_DATABASE_URL;
    store.__orders_db = url ? openPostgres(url) : openTest();
  }
  return store.__orders_db;
}
