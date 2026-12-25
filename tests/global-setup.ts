import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import pg from "pg";
import { migrate } from "../scripts/migrate";

/** Creates a throwaway database for the run, so tests never touch your real data. */
export default async function setup() {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const owner = process.env.MIGRATION_DATABASE_URL;
  const app = process.env.DATABASE_URL;
  if (!owner || !app) throw new Error("Set DATABASE_URL and MIGRATION_DATABASE_URL to run the tests.");

  const name = `njire_test_${randomBytes(4).toString("hex")}`;
  const at = (url: string) => Object.assign(new URL(url), { pathname: `/${name}` }).toString();
  const admin = new pg.Client({ connectionString: owner });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  await migrate(at(owner), () => {});

  process.env.DATABASE_URL = at(app);
  process.env.MIGRATION_DATABASE_URL = at(owner);
  process.env.ENCRYPTION_KEYS = `k1:${randomBytes(32).toString("base64")}`;

  process.env.APP_URL = "http://localhost:3000";
  process.env.AUTH_SECRET = randomBytes(32).toString("base64");

  return async () => {
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.end();
  };
}
