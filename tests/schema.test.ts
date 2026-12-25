import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import pg from "pg";
import { expect, it } from "vitest";
import * as schema from "@/db/schema";

it("the typed schema matches the real database", async () => {
  const typed = Object.values(schema as Record<string, unknown>)
    .filter((value): value is PgTable => value instanceof PgTable)
    .flatMap((table) => {
      const { name, columns } = getTableConfig(table);
      return columns.map((c) => `${name}.${c.name} ${c.getSQLType().replace(/\(.*\)/, "")} ${c.notNull ? "required" : "optional"}`);
    });

  const db = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await db.connect();
  const { rows } = await db.query<{ line: string }>(
    `SELECT c.relname || '.' || a.attname || ' ' || format_type(a.atttypid, NULL) || ' ' ||
            CASE WHEN a.attnotnull THEN 'required' ELSE 'optional' END AS line
     FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped`,
  );
  await db.end();
  expect(typed.sort()).toEqual(rows.map((r) => r.line).sort());
});
