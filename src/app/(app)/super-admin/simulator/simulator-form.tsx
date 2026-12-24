"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

// Valores por defecto: el escenario de ejemplo exacto de docs/COST_MODEL.md
// § "Escenario de simulación" — 100% editable, no son una proyección real.
const DEFAULTS = {
  clients: 5000,
  pricePerClientUsd: 79,
  directCostPerClientUsd: 29,
  fixedCostsMonthlyUsd: 3000,
  marketingPct: 5,
  reinvestmentPct: 15,
  partners: 2,
};

function NumberField({ label, value, onChange, suffix }: { label: string; value: number; onChange: (v: number) => void; suffix?: string }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex items-center gap-2">
        <input
          type="number"
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
          value={value}
          onChange={(e) => onChange(Number(e.target.value) || 0)}
        />
        {suffix ? <span className="text-sm text-muted-foreground">{suffix}</span> : null}
      </div>
    </label>
  );
}

function ResultRow({ label, value, emphasis }: { label: string; value: number; emphasis?: boolean }) {
  return (
    <div className={`flex items-center justify-between py-1.5 ${emphasis ? "border-t border-border pt-2 text-base font-semibold" : "text-sm"}`}>
      <span className={emphasis ? "" : "text-muted-foreground"}>{label}</span>
      <span className="tabular-nums">${value.toLocaleString("en-US", { maximumFractionDigits: 0 })}</span>
    </div>
  );
}

export function SimulatorForm() {
  const [inputs, setInputs] = useState(DEFAULTS);

  function set<K extends keyof typeof DEFAULTS>(key: K, value: number) {
    setInputs((prev) => ({ ...prev, [key]: value }));
  }

  const grossRevenue = inputs.clients * inputs.pricePerClientUsd;
  const directCostTotal = inputs.clients * inputs.directCostPerClientUsd;
  const contributionMargin = grossRevenue - directCostTotal;
  const afterFixedCosts = contributionMargin - inputs.fixedCostsMonthlyUsd;
  const marketingSpend = grossRevenue * (inputs.marketingPct / 100);
  const reinvestment = afterFixedCosts * (inputs.reinvestmentPct / 100);
  const netProfit = afterFixedCosts - marketingSpend - reinvestment;
  const perPartner = inputs.partners > 0 ? netProfit / inputs.partners : 0;

  return (
    <div className="space-y-6">
      <Badge variant="destructive" className="w-fit">
        HIPOTÉTICO — no proviene de datos reales
      </Badge>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Supuestos</CardTitle>
            <CardDescription>Editá cualquier valor — todo se recalcula al instante.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <NumberField label="Clientes" value={inputs.clients} onChange={(v) => set("clients", v)} />
            <NumberField label="Precio por cliente" value={inputs.pricePerClientUsd} onChange={(v) => set("pricePerClientUsd", v)} suffix="USD/mes" />
            <NumberField label="Costo directo por cliente" value={inputs.directCostPerClientUsd} onChange={(v) => set("directCostPerClientUsd", v)} suffix="USD/mes" />
            <NumberField label="Costos fijos" value={inputs.fixedCostsMonthlyUsd} onChange={(v) => set("fixedCostsMonthlyUsd", v)} suffix="USD/mes" />
            <NumberField label="Marketing" value={inputs.marketingPct} onChange={(v) => set("marketingPct", v)} suffix="% del ingreso bruto" />
            <NumberField label="Reinversión" value={inputs.reinvestmentPct} onChange={(v) => set("reinvestmentPct", v)} suffix="% de la ganancia tras costos fijos" />
            <NumberField label="Socios" value={inputs.partners} onChange={(v) => set("partners", v)} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Resultado del escenario</CardTitle>
            <CardDescription>Mensual, en base a los supuestos de la izquierda.</CardDescription>
          </CardHeader>
          <CardContent>
            <ResultRow label="Ingreso bruto" value={grossRevenue} />
            <ResultRow label="− Costo directo total" value={-directCostTotal} />
            <ResultRow label="= Margen de contribución" value={contributionMargin} emphasis />
            <ResultRow label="− Costos fijos" value={-inputs.fixedCostsMonthlyUsd} />
            <ResultRow label="− Marketing" value={-marketingSpend} />
            <ResultRow label="− Reinversión" value={-reinvestment} />
            <ResultRow label="= Ganancia neta" value={netProfit} emphasis />
            <ResultRow label={`Por socio (${inputs.partners})`} value={perPartner} emphasis />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
