"use client";

import { useTransition } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { updateBrandItemStatus } from "./actions";
import { OPERATION_LABELS } from "./constants";
import { MediaGallery } from "./media-gallery";

type BrandItem = {
  id: string;
  item_type: "product" | "property";
  title: string;
  attributes: {
    description?: string;
    price?: string;
    location?: string;
    operationType?: "venta" | "alquiler" | "alquiler_temporario" | "reservado" | "bajo_precio";
    surface?: string;
    rooms?: string;
    bathrooms?: string;
    differentiator?: string;
  };
  status: "active" | "sold" | "unavailable";
  media: { id: string; kind: string; storageKey: string; label: string | null; url: string | null }[];
};

const STATUS_VARIANT: Record<string, "secondary" | "outline" | "destructive"> = {
  active: "secondary",
  sold: "outline",
  unavailable: "destructive",
};

export function CatalogList({ items }: { items: BrandItem[] }) {
  const [pending, startTransition] = useTransition();

  function handleStatus(id: string, status: "active" | "sold" | "unavailable") {
    startTransition(() => {
      void updateBrandItemStatus(id, status);
    });
  }

  return (
    <div className="space-y-3">
      {items.map((item) => (
        <Card key={item.id}>
          <CardContent className="space-y-2 py-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge variant="outline">{item.item_type === "property" ? "Propiedad" : "Producto"}</Badge>
                <p className="font-medium">{item.title}</p>
              </div>
              <Badge variant={STATUS_VARIANT[item.status]}>{item.status}</Badge>
            </div>
            {item.attributes.description ? <p className="text-sm text-muted-foreground">{item.attributes.description}</p> : null}
            <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
              {item.attributes.operationType ? <span>{OPERATION_LABELS[item.attributes.operationType]}</span> : null}
              {item.attributes.price ? <span>Precio: {item.attributes.price}</span> : null}
              {item.attributes.location ? <span>Ubicación: {item.attributes.location}</span> : null}
              {item.attributes.surface ? <span>{item.attributes.surface}</span> : null}
              {item.attributes.rooms ? <span>{item.attributes.rooms}</span> : null}
              {item.attributes.bathrooms ? <span>{item.attributes.bathrooms}</span> : null}
              {item.attributes.differentiator ? <span>{item.attributes.differentiator}</span> : null}
            </div>
            <MediaGallery brandItemId={item.id} media={item.media} />
            {item.status === "active" ? (
              <div className="flex gap-2 pt-1">
                <Button size="sm" variant="outline" disabled={pending} onClick={() => handleStatus(item.id, "sold")}>
                  Marcar como vendido/agotado
                </Button>
                <Button size="sm" variant="outline" disabled={pending} onClick={() => handleStatus(item.id, "unavailable")}>
                  Marcar como no disponible
                </Button>
              </div>
            ) : (
              <Button size="sm" variant="outline" disabled={pending} onClick={() => handleStatus(item.id, "active")}>
                Reactivar
              </Button>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
