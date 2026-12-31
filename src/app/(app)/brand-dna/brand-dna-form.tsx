"use client";

import { useRef, useState, useTransition } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { brandDnaSchema, type BrandDNA } from "@/lib/schemas/brand-dna";
import { saveBrandDna, updateAutonomyLevel, uploadBrandLogo } from "./actions";

const CONTENT_KINDS = ["post", "story", "carousel", "reel"] as const;
const INDUSTRY_SUGGESTIONS = [
  { key: "real_estate", label: "Inmobiliaria" },
  { key: "gastronomy", label: "Gastronomía" },
  { key: "ecommerce", label: "E-commerce" },
];

export function BrandDnaForm({
  initial,
  brandName,
  autonomyLevel: initialAutonomyLevel,
  logoUrl: initialLogoUrl,
}: {
  initial: Partial<BrandDNA>;
  brandName: string;
  brandId: string;
  autonomyLevel: number;
  logoUrl: string | null;
}) {
  const [form, setForm] = useState<Partial<BrandDNA>>({ name: brandName, industry: "real_estate", ...initial });
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [autonomyLevel, setAutonomyLevel] = useState(initialAutonomyLevel);
  const [autonomyStatus, setAutonomyStatus] = useState<"idle" | "saved" | "error">("idle");
  const [autonomyPending, startAutonomyTransition] = useTransition();
  const [logoUrl, setLogoUrl] = useState(initialLogoUrl);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [logoPending, startLogoTransition] = useTransition();
  const logoInputRef = useRef<HTMLInputElement>(null);

  function handleLogoFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoError(null);
    const previewUrl = URL.createObjectURL(file); // preview optimista mientras sube — igual que el chat
    setLogoUrl(previewUrl);
    const formData = new FormData();
    formData.append("file", file);
    startLogoTransition(async () => {
      const res = await uploadBrandLogo(formData);
      if (!res.ok) {
        setLogoError(res.error);
        setLogoUrl(initialLogoUrl);
      }
      if (logoInputRef.current) logoInputRef.current.value = "";
    });
  }

  const rules = form.autonomyRules ?? { monthlyBudgetUsd: null, allowedContentKinds: null, autoScheduleHours: null, maxScheduledPostsPerWeek: null };
  function setRules(next: Partial<typeof rules>) {
    setForm((f) => ({ ...f, autonomyRules: { ...rules, ...next } }));
  }

  function handleAutonomyLevelChange(level: 1 | 2 | 3) {
    setAutonomyStatus("idle");
    startAutonomyTransition(async () => {
      const res = await updateAutonomyLevel(level);
      if (res.ok) {
        setAutonomyLevel(level);
        setAutonomyStatus("saved");
      } else {
        setAutonomyStatus("error");
      }
    });
  }

  const parsed = brandDnaSchema.safeParse(form);

  function handleSave() {
    setStatus("idle");
    startTransition(async () => {
      const result = await saveBrandDna(form);
      if (result.ok) {
        setStatus("saved");
      } else {
        setStatus("error");
        setErrorMsg(result.error);
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Brand DNA</h1>
          <p className="text-sm text-muted-foreground">
            Identidad y conocimiento de tu marca — el Director la consulta antes de proponer cualquier estrategia.
          </p>
        </div>
        {status === "saved" ? (
          <Badge className="bg-primary/10 text-primary">Guardado ✓</Badge>
        ) : (
          <Badge variant="outline">Sin guardar</Badge>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Lo esencial</CardTitle>
          <CardDescription>
            Lo único obligatorio es el nombre — el resto lo podés completar cuando quieras.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field label="Nombre de la empresa" required>
            <input
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              value={form.name ?? ""}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Capisto Bienes Raíces"
            />
          </Field>
          <Field label="Rubro">
            <input
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              value={form.industry ?? ""}
              onChange={(e) => setForm((f) => ({ ...f, industry: e.target.value }))}
              placeholder="Cualquier rubro — inmobiliaria, gastronomía, e-commerce, lo que sea"
            />
            <div className="flex flex-wrap gap-1.5 pt-1.5">
              {INDUSTRY_SUGGESTIONS.map((s) => (
                <Button key={s.key} type="button" size="xs" variant="outline" onClick={() => setForm((f) => ({ ...f, industry: s.key }))}>
                  {s.label}
                </Button>
              ))}
            </div>
          </Field>
          <Field label="Sitio web">
            <input
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              value={form.website ?? ""}
              onChange={(e) => setForm((f) => ({ ...f, website: e.target.value || null }))}
              placeholder="https://..."
            />
          </Field>
          <Field label="Propuesta de valor">
            <textarea
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              rows={3}
              value={form.valueProposition ?? ""}
              onChange={(e) => setForm((f) => ({ ...f, valueProposition: e.target.value || null }))}
            />
          </Field>
          <Field label="Tono de comunicación">
            <input
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              value={form.tone ?? ""}
              onChange={(e) => setForm((f) => ({ ...f, tone: e.target.value || null }))}
              placeholder="Profesional y cercano, sin tecnicismos"
            />
          </Field>
          <Field label="Contacto para el flyer (opcional)">
            <input
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              value={form.contactChannel ?? ""}
              onChange={(e) => setForm((f) => ({ ...f, contactChannel: e.target.value || null }))}
              placeholder="WhatsApp +54 9 11 1234-5678 o @tuinmobiliaria"
            />
          </Field>
          <Field label="Matrícula del corredor (opcional)">
            <input
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              value={form.brokerLicense ?? ""}
              onChange={(e) => setForm((f) => ({ ...f, brokerLicense: e.target.value || null }))}
              placeholder="CUCICBA 1234 / CMCPSI 5678"
            />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Identidad visual</CardTitle>
          <CardDescription>Tu logo real aparece en los posts que se generan con una foto adjunta — nunca se inventa uno genérico.</CardDescription>
        </CardHeader>
        <CardContent className="flex items-center gap-4">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- preview/URL firmada de Storage, no un asset estático de Next.
            <img src={logoUrl} alt="" className={`size-16 rounded-lg border border-border object-contain p-1 ${logoPending ? "opacity-50" : ""}`} />
          ) : (
            <div className="flex size-16 items-center justify-center rounded-lg border border-dashed border-border text-xs text-muted-foreground">Sin logo</div>
          )}
          <label className="inline-block">
            <input ref={logoInputRef} type="file" accept="image/*" className="hidden" onChange={handleLogoFileChange} disabled={logoPending} />
            <Button size="sm" variant="outline" disabled={logoPending} type="button" onClick={() => logoInputRef.current?.click()}>
              {logoPending ? "Subiendo..." : logoUrl ? "Cambiar logo" : "Subir logo"}
            </Button>
          </label>
          {logoError ? <p className="text-xs text-destructive">{logoError}</p> : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Autonomía</CardTitle>
          <CardDescription>Qué tan solo puede operar el sistema antes de necesitar tu aprobación — docs/AI_AGENTS.md § niveles.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-2">
            {([1, 2, 3] as const).map((level) => (
              <Button
                key={level}
                type="button"
                size="sm"
                variant={autonomyLevel === level ? "default" : "outline"}
                disabled={autonomyPending}
                onClick={() => handleAutonomyLevelChange(level)}
              >
                Nivel {level}
              </Button>
            ))}
            {autonomyStatus === "saved" ? <Badge className="bg-primary/10 text-primary">Guardado ✓</Badge> : null}
          </div>
          <p className="text-xs text-muted-foreground">
            {autonomyLevel === 1
              ? "Copilot: cada post generado espera tu aprobación individual antes de poder programarse."
              : autonomyLevel === 2
                ? "Semi-autónomo: el Director genera y produce el plan completo solo, pero el lote entero necesita una aprobación agregada antes de programarse."
                : "Autónomo: un post se programa solo si pasa QC y las reglas de abajo (verificadas en código) — precio/oferta sin respaldo real, presupuesto, frecuencia, horario o categoría no permitida siempre fuerzan aprobación humana, sin importar el nivel."}
          </p>

          {autonomyLevel === 3 ? (
            <div className="space-y-3 border-t border-border pt-4">
              <p className="text-sm font-medium">Reglas del Nivel 3 (todo opcional — lo que no configures, no se chequea)</p>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Presupuesto mensual de IA (USD)">
                  <input
                    type="number"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                    value={rules.monthlyBudgetUsd ?? ""}
                    onChange={(e) => setRules({ monthlyBudgetUsd: e.target.value ? Number(e.target.value) : null })}
                    placeholder="Sin límite"
                  />
                </Field>
                <Field label="Máximo de posts programados por semana">
                  <input
                    type="number"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                    value={rules.maxScheduledPostsPerWeek ?? ""}
                    onChange={(e) => setRules({ maxScheduledPostsPerWeek: e.target.value ? Number(e.target.value) : null })}
                    placeholder="Sin límite"
                  />
                </Field>
                <Field label="Horario permitido — desde (0-23hs)">
                  <input
                    type="number"
                    min={0}
                    max={23}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                    value={rules.autoScheduleHours?.startHour ?? ""}
                    onChange={(e) =>
                      setRules({
                        autoScheduleHours: e.target.value ? { startHour: Number(e.target.value), endHour: rules.autoScheduleHours?.endHour ?? 20 } : null,
                      })
                    }
                    placeholder="Sin restricción"
                  />
                </Field>
                <Field label="Horario permitido — hasta (0-23hs)">
                  <input
                    type="number"
                    min={0}
                    max={23}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                    value={rules.autoScheduleHours?.endHour ?? ""}
                    onChange={(e) =>
                      setRules({
                        autoScheduleHours: e.target.value ? { startHour: rules.autoScheduleHours?.startHour ?? 9, endHour: Number(e.target.value) } : null,
                      })
                    }
                    placeholder="Sin restricción"
                  />
                </Field>
              </div>
              <Field label="Categorías permitidas para auto-programar">
                <div className="flex flex-wrap gap-3 pt-1">
                  {CONTENT_KINDS.map((kind) => {
                    const checked = rules.allowedContentKinds == null || rules.allowedContentKinds.includes(kind);
                    return (
                      <label key={kind} className="flex items-center gap-1.5 text-sm">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const current = rules.allowedContentKinds ?? [...CONTENT_KINDS];
                            const next = e.target.checked ? [...current, kind] : current.filter((k) => k !== kind);
                            setRules({ allowedContentKinds: next.length === CONTENT_KINDS.length ? null : next });
                          }}
                        />
                        {kind}
                      </label>
                    );
                  })}
                </div>
              </Field>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <div className="flex items-center gap-3">
        <Button
          onClick={handleSave}
          disabled={!parsed.success || pending}
          className="avenor-gradient text-white hover:opacity-90"
        >
          {pending ? "Guardando..." : "Guardar"}
        </Button>
        {status === "error" ? <p className="text-xs text-destructive">{errorMsg}</p> : null}
        {!parsed.success && status !== "error" ? (
          <p className="text-xs text-muted-foreground">{parsed.error.issues[0]?.message ?? "Revisá los campos del formulario"}</p>
        ) : null}
      </div>
    </div>
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-foreground">
        {label} {required ? <span className="text-destructive">*</span> : null}
      </span>
      {children}
    </label>
  );
}
