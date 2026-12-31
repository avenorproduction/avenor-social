// Separado de actions.ts a propósito: un archivo "use server" solo puede
// exportar funciones async, nunca constantes (bug real de build encontrado
// al agregar esto, 2026-12-30 — Next.js lo rechaza en tiempo de build).
export const OPERATION_TYPES = ["venta", "alquiler", "alquiler_temporario", "reservado", "bajo_precio"] as const;
export type OperationType = (typeof OPERATION_TYPES)[number];
export const OPERATION_LABELS: Record<OperationType, string> = {
  venta: "Venta",
  alquiler: "Alquiler",
  alquiler_temporario: "Alquiler temporario",
  reservado: "Reservado",
  bajo_precio: "Bajó de precio",
};
