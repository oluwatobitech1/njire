import { sql } from "drizzle-orm";
import { fromDrizzle, PgBoss } from "pg-boss";
import type { Tx } from "@/db";
import { env } from "@/lib/env";

/** Job data holds IDs only. Handlers read the current state, so an old job can never act on stale facts. */
export type Jobs = {
  "approval.remind": { workspaceId: string; approvalId: string };
  "approval.tell_customer": { workspaceId: string; approvalId: string };
  "approval.expire": { workspaceId: string; approvalId: string };
  "reservation.expire": { workspaceId: string; orderId: string };
};
export type JobName = keyof Jobs;

export const jobNames: JobName[] = ["approval.remind", "approval.tell_customer", "approval.expire", "reservation.expire"];
export const queueOptions = { retryLimit: 5, retryDelay: 10, retryBackoff: true, expireInSeconds: 60 };

/** Kept on globalThis so hot reload in development does not open new connections. */
const store = globalThis as unknown as { njireQueue?: Promise<PgBoss> };

/** The web app only adds jobs. The worker (src/worker.ts) runs them. */
export function openQueue(role: "sender" | "worker" = "sender") {
  store.njireQueue ??= (async () => {
    const boss = new PgBoss({
      connectionString: env().DATABASE_URL,
      max: role === "worker" ? 5 : 2,
      migrate: false,
      createSchema: false,
      schedule: false,
      reindex: false,
      supervise: role === "worker",
    });
    boss.on("error", (error) => console.error("Job queue error:", error.message));
    await boss.start();
    return boss;
  })().catch((error) => {
    store.njireQueue = undefined; // Let the next call try again.
    throw error;
  });
  return store.njireQueue;
}

/** Saves a job in the caller's transaction: if the work is undone, so is the job. */
export async function enqueue<N extends JobName>(tx: Tx, name: N, data: Jobs[N], options: { startAfter?: Date } = {}) {
  const boss = await openQueue();
  const id = await boss.send(name, data, { ...options, db: fromDrizzle(tx, sql) });
  if (!id) throw new Error(`Job ${name} was not saved`);
}

export async function closeQueue() {
  const queue = store.njireQueue;
  store.njireQueue = undefined;
  await (await queue)?.stop({ graceful: true, timeout: 10_000 });
}
