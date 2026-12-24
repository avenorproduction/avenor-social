import Redis from "ioredis";

/**
 * Conexión real a Redis (Fase 3 ítem 5) — EasyPanel, servicio `redis`
 * (creado como "redis" managed service, no un compose a mano). El worker
 * corre como contenedor en el mismo proyecto de EasyPanel que ese servicio,
 * así que lo resuelve por su nombre de servicio interno (`redis`) sin
 * exponer el puerto a internet — decisión explícita del usuario
 * (2026-12-24) frente a exponerlo públicamente como se hizo con Kong.
 */
export function createRedisConnection() {
  return new Redis(process.env.REDIS_URL!, {
    maxRetriesPerRequest: null, // requerido por BullMQ — si no, los jobs bloqueantes (blocking commands) fallan
  });
}
