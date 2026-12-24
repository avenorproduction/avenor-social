import { notFound } from "next/navigation";
import Link from "next/link";
import { isSuperAdmin } from "@/lib/super-admin";
import { SimulatorForm } from "./simulator-form";

export const instant = false;

/**
 * Simulador financiero hipotético (docs/COST_MODEL.md § "Escenario de
 * simulación") — a propósito en una pantalla separada de `/super-admin`:
 * el doc es explícito en que esto "nunca" se mezcla con las métricas
 * reales (MRR/ARR/churn de verdad). Cálculo puramente aritmético, sin
 * ninguna lectura de la base — cada número lo escribe quien lo usa.
 */
export default async function SimulatorPage() {
  if (!(await isSuperAdmin())) notFound();

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link href="/super-admin" className="text-xs text-muted-foreground hover:underline">
          ← Volver a Super Admin
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Simulador financiero — HIPOTÉTICO</h1>
        <p className="text-sm text-muted-foreground">
          Ningún número de esta pantalla sale de la base de datos — es una calculadora de escenarios para ajustar supuestos, no una proyección basada en clientes reales.
        </p>
      </div>
      <SimulatorForm />
    </div>
  );
}
