import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { env } from "@/lib/env";
import * as schema from "./schema";

type Database = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

// Kept on globalThis so hot reload in development does not open new pools.
const store = globalThis as unknown as { njirePool?: pg.Pool };

function pool() {
  if (!store.njirePool) {
    store.njirePool = new pg.Pool({ connectionString: env().DATABASE_URL, max: 10, connectionTimeoutMillis: 5000 });
    store.njirePool.on("error", (error) => console.error("Idle database connection failed:", error.message));
  }
  return store.njirePool;
}

function run<T>(context: { workspaceId?: string; userId?: string }, work: (tx: Tx) => Promise<T>) {
  return drizzle(pool(), { schema }).transaction(async (tx) => {
    // "true" limits the setting to this transaction, so pooled connections never carry it over.
    await tx.execute(sql`SELECT set_config('app.workspace_id', ${context.workspaceId ?? ""}, true),
                                set_config('app.user_id', ${context.userId ?? ""}, true)`);
    return work(tx);
  });
}

/** For trusted server work (webhooks, jobs) where the business is already known. */
export const withWorkspace = <T>(workspaceId: string, work: (tx: Tx) => Promise<T>) => run({ workspaceId }, work);

/** For a signed-in user who has not chosen a business: they see only their own records. */
export const withUser = <T>(userId: string, work: (tx: Tx) => Promise<T>) => run({ userId }, work);

export class NotAMemberError extends Error {
  constructor() {
    super("You do not have access to this business");
  }
}

/** For dashboard requests: checks membership before opening the business's data. */
export function withMember<T>(
  ids: { userId: string; workspaceId: string },
  work: (tx: Tx, role: "owner" | "staff") => Promise<T>,
) {
  return run(ids, async (tx) => {
    const member = await tx.query.memberships.findFirst({
      where: (m, { and, eq }) => and(eq(m.userId, ids.userId), eq(m.workspaceId, ids.workspaceId)),
    });
    if (!member) throw new NotAMemberError();
    return work(tx, member.role);
  });
}

/** Finds which business an incoming webhook belongs to. */
export async function resolveChannel(type: (typeof schema.channelType.enumValues)[number], externalId: string) {
  const { rows } = await pool().query<{ workspace_id: string; channel_id: string }>(
    "SELECT workspace_id, channel_id FROM resolve_channel($1, $2)",
    [type, externalId],
  );
  return rows[0] ? { workspaceId: rows[0].workspace_id, channelId: rows[0].channel_id } : null;
}

/** False if the database is reachable but the app's role could bypass data separation. */
export async function databaseIsSafe() {
  const { rows } = await pool().query<{ safe: boolean }>(
    `SELECT NOT (r.rolsuper OR r.rolbypassrls) AND NOT EXISTS (
       SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r' AND (pg_has_role(r.oid, c.relowner, 'MEMBER') OR NOT c.relrowsecurity)
     ) AND to_regclass('public.workspaces') IS NOT NULL AS safe
     FROM pg_roles r WHERE r.rolname = current_user`,
  );
  return rows[0]?.safe === true;
}

export async function closePool() {
  await store.njirePool?.end();
  store.njirePool = undefined;
}
