import { createWorkflowsQueue } from "./queue";

/**
 * Disparo manual de un job real para verificación end-to-end (no espera al
 * cron) — `docker exec <contenedor-worker> npx tsx src/worker/trigger-now.ts [nombre-del-job]`.
 * Default "director-weekly" si no se pasa nombre. No es parte del flujo de
 * producción, es la herramienta de verificación.
 */
async function main() {
  const jobName = process.argv[2] ?? "director-weekly";
  const queue = createWorkflowsQueue();
  const job = await queue.add(jobName, {});
  console.log(`job "${jobName}" encolado: ${job.id}`);
  await queue.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
