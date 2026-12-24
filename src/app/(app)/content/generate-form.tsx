"use client";

import { useState, useTransition } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { generatePost } from "./actions";
import type { CopywriterOutput } from "@/lib/agents/types";

type Qc = { approved: true } | { approved: false; reason: string };
type Design = { imageUrl: string } | { videoUrl: string } | { error: string } | null;
type Autonomy = { level: number; autoScheduled: boolean; gateReason?: string } | undefined;
type Kind = "post" | "story" | "carousel" | "reel";

type CatalogItem = { id: string; title: string; item_type: "product" | "property" };

const KIND_LABELS: Record<Kind, string> = { post: "Post", story: "Historia", carousel: "Carrusel", reel: "Reel (video)" };

export function GenerateForm({ catalogItems }: { catalogItems: CatalogItem[] }) {
  const [objective, setObjective] = useState("");
  const [brief, setBrief] = useState("");
  const [brandItemId, setBrandItemId] = useState("");
  const [kind, setKind] = useState<Kind>("post");
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<CopywriterOutput | null>(null);
  const [cost, setCost] = useState<number | null>(null);
  const [qc, setQc] = useState<Qc | null>(null);
  const [design, setDesign] = useState<Design>(null);
  const [autonomy, setAutonomy] = useState<Autonomy>(undefined);
  const [error, setError] = useState<string | null>(null);

  function handleGenerate() {
    setError(null);
    setResult(null);
    setQc(null);
    setDesign(null);
    setAutonomy(undefined);
    startTransition(async () => {
      const res = await generatePost({ objective, brief, brandItemId: brandItemId || undefined, kind });
      if (res.ok) {
        setResult(res.copy);
        setCost(res.costUsd);
        setQc(res.qc);
        setDesign(res.design);
        setAutonomy(res.autonomy);
      } else {
        setError(res.error);
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Generar un post (Copywriter)</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {catalogItems.length > 0 ? (
          <select
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
            value={brandItemId}
            onChange={(e) => setBrandItemId(e.target.value)}
          >
            <option value="">Sin ítem del catálogo (datos libres)</option>
            {catalogItems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.item_type === "property" ? "Propiedad" : "Producto"}: {item.title}
              </option>
            ))}
          </select>
        ) : null}
        <select className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
          {(Object.keys(KIND_LABELS) as Kind[]).map((k) => (
            <option key={k} value={k}>
              {KIND_LABELS[k]}
            </option>
          ))}
        </select>
        {kind === "reel" ? (
          <p className="text-xs text-muted-foreground">
            Un reel necesita un ítem del catálogo con al menos una foto real cargada (Catálogo → Agregar foto real) — el Video Producer anima esa foto, nunca inventa una.
          </p>
        ) : null}
        <input
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
          placeholder="Objetivo (ej: anunciar una propiedad nueva)"
          value={objective}
          onChange={(e) => setObjective(e.target.value)}
        />
        <textarea
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
          rows={3}
          placeholder="Brief (contale al Copywriter qué querés comunicar)"
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
        />
        <Button
          onClick={handleGenerate}
          disabled={pending || !objective || !brief}
          className="avenor-gradient text-white hover:opacity-90"
        >
          {pending ? "Generando..." : "Generar"}
        </Button>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {result ? (
          <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-4">
            <div className="flex items-center justify-between">
              <p className="font-medium">{result.title}</p>
              {qc ? (
                qc.approved ? (
                  <Badge className="bg-primary/10 text-primary">QC: esperando aprobación</Badge>
                ) : (
                  <Badge variant="destructive">QC: rechazado</Badge>
                )
              ) : null}
            </div>
            <p className="whitespace-pre-wrap text-sm">{result.caption}</p>
            <p className="text-sm text-muted-foreground">{result.hashtags.join(" ")}</p>
            <p className="text-sm font-medium">{result.cta}</p>
            {qc && !qc.approved ? <p className="text-xs text-destructive">Motivo: {qc.reason}</p> : null}
            {cost != null ? <p className="text-xs text-muted-foreground">Costo real: ${cost.toFixed(4)}</p> : null}
            {autonomy?.autoScheduled ? (
              <p className="text-xs text-primary">Autonomía Nivel 3: programado automáticamente, sin aprobación humana (todas las reglas pasaron).</p>
            ) : autonomy?.gateReason ? (
              <p className="text-xs text-muted-foreground">Autonomía Nivel 3 no auto-programó este post: {autonomy.gateReason}</p>
            ) : null}
            {design && "imageUrl" in design ? (
              // eslint-disable-next-line @next/next/no-img-element -- URL firmada de Storage, no un asset estático de Next.
              <img src={design.imageUrl} alt="Diseño generado" className="w-full max-w-xs rounded-lg border border-border" />
            ) : design && "videoUrl" in design ? (
              <video src={design.videoUrl} controls className="w-full max-w-xs rounded-lg border border-border" />
            ) : design && "error" in design ? (
              <p className="text-xs text-destructive">No se pudo generar el diseño: {design.error}</p>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
