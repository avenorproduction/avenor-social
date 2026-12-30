import type { ReactNode } from "react";

/**
 * Sin sidebar — el chat (`/chat`) es la única UI visible (docs/PROGRESS.md
 * 2026-12-29 § Concierge). Las demás páginas de `(app)` siguen existiendo
 * y alcanzables por URL directa, solo que ya no están linkeadas desde
 * ningún lado — este layout ya no les agrega el viejo contenedor
 * `max-w-6xl` con padding, que era pensado para convivir con el sidebar.
 */
export default function AppShellLayout({ children }: { children: ReactNode }) {
  return <div className="h-screen w-full">{children}</div>;
}
