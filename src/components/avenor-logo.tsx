import { cn } from "cn";

/**
 * Wordmark de Avenor — degradé rosa→violeta, heredado 1:1 de la identidad
 * visual ya en producción en avenor-ai (ver docs/PRODUCT_SPEC.md). El script
 * cursivo del logo real va como imagen de marca; acá usamos el lockup
 * secundario en texto ("Avenor" script-like vía peso/tracking + "Social" en
 * sans-serif) hasta que el asset de fuente real del logo esté disponible.
 */
export function AvenorLogo({ className, showSocial = true }: { className?: string; showSocial?: boolean }) {
  return (
    <span className={cn("inline-flex items-baseline gap-1.5 select-none", className)}>
      <span className="avenor-gradient-text text-xl font-semibold italic tracking-tight">Avenor</span>
      {showSocial ? (
        <span className="text-xs font-medium tracking-[0.2em] text-muted-foreground uppercase">Social</span>
      ) : null}
    </span>
  );
}
