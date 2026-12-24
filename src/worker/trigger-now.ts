import { createWorkflowsQueue } from "./queue";

/**
 * Disparo manual de un job real para verificación end-to-end (no espera al
 * cron semanal) — `docker exec <contenedor-worker> npx tsx src/worker/trigger-now.ts`.
 * No es parte del flujo de producción, es la herramienta de verificación.
 */
async function main() {
  const queue = createWorkflowsQueue();
  const job = await queue.add("director-weekly", {});
  console.log(`job encolado: ${job.id}`);
  await queue.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
