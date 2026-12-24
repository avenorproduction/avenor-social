import { Package } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { CatalogForm } from "./catalog-form";
import { CatalogList } from "./catalog-list";
import { listBrandItems } from "./actions";

export const instant = false;

export default async function CatalogPage() {
  const items = await listBrandItems();

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Catálogo</h1>
        <p className="text-sm text-muted-foreground">
          Productos o propiedades reales de la marca — el Copywriter solo puede usar los datos que cargues acá, nunca inventa precio ni disponibilidad.
        </p>
      </div>

      <CatalogForm />

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Ítems cargados</h2>
        {items.length === 0 ? (
          <EmptyState icon={Package} title="Catálogo vacío" description="Cargá tu primer producto o propiedad para poder generar posts a partir de datos reales." />
        ) : (
          <CatalogList items={items} />
        )}
      </section>
    </div>
  );
}
