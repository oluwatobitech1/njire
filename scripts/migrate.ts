import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";
import { PgBoss } from "pg-boss";
import { jobNames, queueOptions } from "../src/jobs/queue";

/** Applies new files in db/migrations, in name order, each in its own transaction. */
export async function migrate(connectionString: string, log: (line: string) => void = console.log) {
  const dir = path.resolve(import.meta.dirname, "../db/migrations");
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query("SELECT pg_advisory_lock(7264531)"); // one migration run at a time
    const role = await client.query("SELECT 1 FROM pg_roles WHERE rolname = 'njire_app'");
    if (!role.rowCount) throw new Error("Database role 'njire_app' is missing. See README, step 2.");
    await client.query("CREATE SCHEMA IF NOT EXISTS migrations");
    await client.query(
      "CREATE TABLE IF NOT EXISTS migrations.applied (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    for (const name of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
      const sql = await readFile(path.join(dir, name), "utf8");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const done = await client.query("SELECT checksum FROM migrations.applied WHERE name = $1", [name]);
      if (done.rowCount) {
        if (done.rows[0].checksum !== checksum)
          throw new Error(`${name} was edited after it was applied. Add a new migration instead.`);
        continue;
      }
      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query("INSERT INTO migrations.applied (name, checksum) VALUES ($1, $2)", [name, checksum]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
      log(`Applied ${name}`);
    }
    await prepareQueue(connectionString);
    await client.query(`
      GRANT USAGE ON SCHEMA pgboss TO njire_app;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA pgboss TO njire_app;
      GRANT USAGE ON ALL SEQUENCES IN SCHEMA pgboss TO njire_app;
      GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pgboss TO njire_app;`);
    log("Database is up to date.");
  } finally {
    await client.end();
  }
}

/** Creates the job queue's own tables. Only the owner account may do this. */
async function prepareQueue(connectionString: string) {
  const boss = new PgBoss({ connectionString, max: 1, supervise: false, schedule: false });
  boss.on("error", (error) => console.error("Job queue error:", error.message));
  await boss.start();
  try {
    const existing = new Set((await boss.getQueues()).map((queue) => queue.name));
    for (const name of jobNames) {
      if (existing.has(name)) await boss.updateQueue(name, queueOptions);
      else await boss.createQueue(name, queueOptions);
    }
  } finally {
    await boss.stop({ graceful: false });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) {
    console.error("MIGRATION_DATABASE_URL is not set. Copy .env.example to .env first.");
    process.exit(1);
  }
  migrate(url).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
