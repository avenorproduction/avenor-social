"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AvenorLogo } from "@/components/avenor-logo";
import { Card, CardContent } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "cn";
import { saveBrandDna } from "@/app/(app)/brand-dna/actions";

/**
 * Onboarding conversacional y progresivo — docs/PRODUCT_SPEC.md § 6 /
 * docs/ROADMAP.md Fase 1 punto 5. Todavía sin análisis automático del sitio
 * web (eso es Fase 2, necesita el AI Gateway real) — acá solo se recolecta
 * lo que el usuario escribe directamente, paso a paso, y al terminar guarda
 * de verdad en `brand_profiles` — misma Server Action que usa Brand DNA, no
 * un flujo paralelo (ver docs/PROGRESS.md 2026-12-23).
 */
const STEPS = [
  { key: "name", label: "¿Cómo se llama tu empresa?", placeholder: "Capisto Bienes Raíces" },
  { key: "website", label: "¿Tenés sitio web?", placeholder: "https://... (opcional)" },
  { key: "location", label: "¿Dónde opera tu empresa?", placeholder: "Buenos Aires, Argentina" },
  { key: "productsAndServices", label: "¿Qué productos o servicios ofrecés?", placeholder: "Venta y alquiler de propiedades residenciales" },
  { key: "targetAudience", label: "¿Quién es tu público objetivo?", placeholder: "Familias buscando su primera vivienda" },
] as const;

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const current = STEPS[step];
  const isLast = step === STEPS.length - 1;

  function next() {
    if (isLast) {
      submit();
      return;
    }
    setStep((s) => s + 1);
  }

  function submit() {
    setError(null);
    // El sitio web es el único campo con forma estricta (BrandDNA pide una
    // URL válida) — el resto de los campos de onboarding son texto libre,
    // así que se completan con un https:// por delante si hace falta en vez
    // de rechazar lo que el usuario escribió tal cual.
    const website = answers.website?.trim();
    const normalized = {
      ...answers,
      website: website ? (website.startsWith("http") ? website : `https://${website}`) : null,
    };
    startTransition(async () => {
      const result = await saveBrandDna(normalized);
      if (result.ok) {
        setDone(true);
      } else {
        setError(result.error);
      }
    });
  }

  if (done) {
    return (
      <Shell>
        <Card>
          <CardContent className="space-y-4 py-10 text-center">
            <p className="text-lg font-medium">¡Listo! Guardamos un perfil de marca con lo que nos contaste.</p>
            <p className="text-sm text-muted-foreground">
              Podés revisarlo y completarlo en Brand DNA cuando quieras.
            </p>
            <a
              href="/brand-dna"
              className={cn(buttonVariants(), "avenor-gradient text-white hover:opacity-90")}
              onClick={() => router.refresh()}
            >
              Ir a Brand DNA
            </a>
          </CardContent>
        </Card>
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="mb-6 flex gap-1.5">
        {STEPS.map((s, i) => (
          <div
            key={s.key}
            className={cn("h-1 flex-1 rounded-full", i <= step ? "avenor-gradient" : "bg-muted")}
          />
        ))}
      </div>
      <Card>
        <CardContent className="space-y-4 py-8">
          <p className="text-lg font-medium">{current.label}</p>
          <input
            autoFocus
            className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm"
            placeholder={current.placeholder}
            value={answers[current.key] ?? ""}
            onChange={(e) => setAnswers((a) => ({ ...a, [current.key]: e.target.value }))}
            onKeyDown={(e) => e.key === "Enter" && next()}
          />
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2">
            {step > 0 && (
              <Button variant="ghost" onClick={() => setStep((s) => s - 1)}>
                Atrás
              </Button>
            )}
            <Button onClick={next} disabled={pending} className="avenor-gradient text-white hover:opacity-90">
              {pending ? "Guardando..." : isLast ? "Terminar" : "Siguiente"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-8 px-4">
      <AvenorLogo showSocial={false} className="text-2xl" />
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}
