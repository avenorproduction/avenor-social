import { Construction } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

/**
 * "Las funciones todavía no desarrolladas deben aparecer claramente
 * identificadas, sin simular resultados reales." — docs/PRODUCT_SPEC.md § 21.
 * Nunca reemplazar esto por una UI que aparente funcionar.
 */
export function ComingSoon({ title, phase }: { title: string; phase: string }) {
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">Ver docs/ROADMAP.md para el detalle de fases.</p>
      </div>
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
          <div className="flex size-10 items-center justify-center rounded-full bg-muted">
            <Construction className="size-5 text-muted-foreground" />
          </div>
          <p className="text-sm font-medium text-foreground">Todavía no implementado</p>
          <p className="max-w-sm text-sm text-muted-foreground">Previsto para {phase}.</p>
        </CardContent>
      </Card>
    </div>
  );
}
