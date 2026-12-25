import pg from "pg";
import { migrate } from "./migrate";

/** Prepares a hosted database: creates the app's limited role if needed, then applies new migrations. */
async function deploy() {
  const { MIGRATION_DATABASE_URL: ownerUrl, DATABASE_URL: appUrl } = process.env;
  if (!ownerUrl || !appUrl) throw new Error("Set DATABASE_URL and MIGRATION_DATABASE_URL first. See README, 'Put it online'.");
  const app = new URL(appUrl);
  if (app.username !== "njire_app") throw new Error("DATABASE_URL must sign in as njire_app, never as the database owner.");
  const password = decodeURIComponent(app.password);
  if (password.length < 24) throw new Error("Give njire_app a random password of at least 24 characters in DATABASE_URL.");

  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    const { rowCount } = await client.query("SELECT 1 FROM pg_roles WHERE rolname = 'njire_app'");
    const { rows } = await client.query<{ sql: string }>(`SELECT format('${rowCount ? "ALTER" : "CREATE"} ROLE njire_app LOGIN PASSWORD %L', $1::text) AS sql`, [password]);
    await client.query(rows[0].sql);
  } finally {
    await client.end();
  }
  await migrate(ownerUrl);
}

deploy().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
