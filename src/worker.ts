import { closePool, databaseIsSafe } from "@/db";
import { handlers } from "@/jobs/handlers";
import { closeQueue, jobNames, openQueue, type JobName, type Jobs } from "@/jobs/queue";

/** Runs scheduled work. Keep one copy running at all times, separately from the website. */
export async function startWorker() {
  if (!(await databaseIsSafe())) throw new Error("The database role is unsafe or migrations have not run");
  const boss = await openQueue("worker");
  const listen = <N extends JobName>(name: N) =>
    boss.work<Jobs[N]>(name, { batchSize: 1, pollingIntervalSeconds: 1 }, async ([job]) => {
      try {
        await handlers[name](job.data);
      } catch (error) {
        console.error(`Job ${name} ${job.id} failed:`, error instanceof Error ? error.message : "unknown error");
        throw error; // The queue tries again, with longer gaps each time.
      }
    });
  for (const name of jobNames) await listen(name);
}

if (process.argv[1]?.endsWith("worker.ts")) {
  const stop = async () => {
    await closeQueue();
    await closePool();
    process.exit(0);
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  startWorker()
    .then(() => console.log("Worker is running"))
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    });
}
