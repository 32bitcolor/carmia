/** Runs once when the server starts: background jobs (scheduled recaptures and reminders, the bulk import queue). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startScheduler } = await import("./lib/scheduler");
  startScheduler();
  // Bulk imports: resume or fail jobs a previous run of the server left unfinished, then work the queue.
  const { startImportQueue } = await import("./lib/import-queue");
  startImportQueue();
}
