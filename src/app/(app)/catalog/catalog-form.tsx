"use client";

import { useState, useTransition } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { createBrandItem } from "./actions";
import { OPERATION_TYPES, OPERATION_LABELS, type OperationType } from "./constants";

export function CatalogForm() {
  const [itemType, setItemType] = useState<"product" | "property">("property");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [location, setLocation] = useState("");
  const [operationType, setOperationType] = useState<OperationType | "">("");
  const [surface, setSurface] = useState("");
  const [rooms, setRooms] = useState("");
  const [bathrooms, setBathrooms] = useState("");
  const [differentiator, setDifferentiator] = useState("");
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
          operationType: operationType || undefined,
          surface: surface || undefined,
          rooms: rooms || undefined,
          bathrooms: bathrooms || undefined,
          differentiator: differentiator || undefined,
        },
      });
      if (res.ok) {
        setTitle("");
        setDescription("");
        setPrice("");
        setLocation("");
        setOperationType("");
        setSurface("");
        setRooms("");
        setBathrooms("");
        setDifferentiator("");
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
            placeholder="Precio (opcional, ej: USD 145.000)"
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
        {itemType === "property" ? (
          <>
            <select
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              value={operationType}
              onChange={(e) => setOperationType(e.target.value as OperationType | "")}
            >
              <option value="">Tipo de operación (opcional)</option>
              {OPERATION_TYPES.map((op) => (
                <option key={op} value={op}>
                  {OPERATION_LABELS[op]}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-3 gap-3">
              <input
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                placeholder="Superficie (85 m²)"
                value={surface}
                onChange={(e) => setSurface(e.target.value)}
              />
              <input
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                placeholder="Ambientes (2 Dorm.)"
                value={rooms}
                onChange={(e) => setRooms(e.target.value)}
              />
              <input
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                placeholder="Baños (2 Baños)"
                value={bathrooms}
                onChange={(e) => setBathrooms(e.target.value)}
              />
            </div>
            <input
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              placeholder="Diferencial clave (Cochera, Balcón terraza, Apto crédito...)"
              value={differentiator}
              onChange={(e) => setDifferentiator(e.target.value)}
            />
          </>
        ) : null}
        <Button onClick={handleCreate} disabled={pending || !title.trim()} className="avenor-gradient text-white hover:opacity-90">
          {pending ? "Guardando..." : "Agregar al catálogo"}
        </Button>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
      </CardContent>
    </Card>
  );
}
