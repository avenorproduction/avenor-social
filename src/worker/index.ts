import { Worker } from "bullmq";
import { createRedisConnection } from "./redis";
import { WORKFLOWS_QUEUE, createWorkflowsQueue } from "./queue";
import { runDirectorWeeklyJob } from "./jobs/director-weekly";
import { runPublishScheduledPostsJob } from "./jobs/publish-scheduled-posts";

/**
 * Worker service real (Fase 3 ítem 5, ARCHITECTURE.md § "Worker service
 * (Node, siempre corriendo, Docker)") — hoy solo corre el workflow semanal
 * del Director (lo único de Fase 3 que no depende de credenciales de
 * Meta/fal.ai todavía). El orquestador de agentes, el render de diseño y el
 * gate de autonomía YA corren acá también cuando este job los dispara —
 * reusan el mismo código de `src/lib/pipelines/*` que usan los Server
 * Actions, nunca una copia aparte.
 */
async function main() {
  const worker = new Worker(
    WORKFLOWS_QUEUE,
    async (job) => {
      console.log(`[worker] procesando job "${job.name}" (id ${job.id})`);
      if (job.name === "director-weekly") {
        return runDirectorWeeklyJob();
      }
      if (job.name === "publish-scheduled-posts") {
        return runPublishScheduledPostsJob();
      }
      throw new Error(`job desconocido: ${job.name}`);
    },
    { connection: createRedisConnection(), concurrency: 1 },
  );

  worker.on("completed", (job, result) => console.log(`[worker] job ${job.id} ("${job.name}") completado:`, JSON.stringify(result)));
  worker.on("failed", (job, err) => console.error(`[worker] job ${job?.id} ("${job?.name}") falló:`, err.message));

  // Workflow semanal real: todos los lunes 9am UTC. upsertJobScheduler es
  // idempotente — si el worker se reinicia (deploy, crash), no duplica el
  // scheduler, solo lo deja en el mismo estado.
  const queue = createWorkflowsQueue();
  await queue.upsertJobScheduler("director-weekly-scheduler", { pattern: "0 9 * * 1" }, { name: "director-weekly", data: {} });
  console.log("[worker] scheduler semanal del Director registrado (lunes 9am UTC)");

  await queue.upsertJobScheduler("publish-scheduled-posts-scheduler", { pattern: "*/5 * * * *" }, { name: "publish-scheduled-posts", data: {} });
  console.log("[worker] scheduler de publicación real registrado (cada 5 minutos)");

  process.on("SIGTERM", async () => {
    console.log("[worker] SIGTERM recibido, cerrando...");
    await worker.close();
    await queue.close();
    process.exit(0);
  });
}

main().catch((err) => {
  console.error("[worker] error fatal al arrancar:", err);
  process.exit(1);
});
