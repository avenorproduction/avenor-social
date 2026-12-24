"use client";

import { useState, useTransition } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { createBrandItem } from "./actions";

export function CatalogForm() {
  const [itemType, setItemType] = useState<"product" | "property">("property");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [location, setLocation] = useState("");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleCreate() {
    setError(null);
    startTransition(async () => {
      const res = await createBrandItem({
        itemType,
        title,
        attributes: {
          description: description || undefined,
          price: price || undefined,
          location: location || undefined,
        },
      });
      if (res.ok) {
        setTitle("");
        setDescription("");
        setPrice("");
        setLocation("");
      } else {
        setError(res.error);
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Cargar un ítem del catálogo</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex gap-2">
          <Button type="button" size="sm" variant={itemType === "property" ? "default" : "outline"} onClick={() => setItemType("property")}>
            Propiedad
          </Button>
          <Button type="button" size="sm" variant={itemType === "product" ? "default" : "outline"} onClick={() => setItemType("product")}>
            Producto
          </Button>
        </div>
        <input
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
          placeholder="Título (ej: Depto 2 ambientes en Palermo)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <textarea
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
          rows={2}
          placeholder="Descripción (datos reales — esto es lo único que el Copywriter puede usar, nunca inventa de más)"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <div className="grid grid-cols-2 gap-3">
          <input
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
            placeholder="Precio (opcional)"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
          <input
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
            placeholder="Ubicación (opcional)"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
        </div>
        <Button onClick={handleCreate} disabled={pending || !title.trim()} className="avenor-gradient text-white hover:opacity-90">
          {pending ? "Guardando..." : "Agregar al catálogo"}
        </Button>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
      </CardContent>
    </Card>
  );
}
