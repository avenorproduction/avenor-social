"use client";

import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { uploadBrandItemMedia, deleteBrandItemMedia } from "./actions";

type Media = { id: string; kind: string; storageKey: string; label: string | null; url: string | null };

export function MediaGallery({ brandItemId, media }: { brandItemId: string; media: Media[] }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const formData = new FormData();
    formData.append("file", file);
    if (label.trim()) formData.append("label", label.trim());
    startTransition(async () => {
      const res = await uploadBrandItemMedia(brandItemId, formData);
      if (!res.ok) setError(res.error);
      setLabel("");
      if (inputRef.current) inputRef.current.value = "";
    });
  }

  function handleDelete(mediaId: string, storageKey: string) {
    startTransition(() => {
      void deleteBrandItemMedia(mediaId, storageKey);
    });
  }

  return (
    <div className="space-y-2 pt-1">
      <div className="flex flex-wrap gap-2">
        {media.map((m) =>
          m.url ? (
            <div key={m.id} className="group relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada de Storage, no un asset estático de Next. */}
              <img src={m.url} alt="" className="size-16 rounded-md border border-border object-cover" />
              {m.label ? (
                <span className="absolute inset-x-0 bottom-0 truncate rounded-b-md bg-black/60 px-1 text-[10px] leading-4 text-white">{m.label}</span>
              ) : null}
              <button
                type="button"
                disabled={pending}
                onClick={() => handleDelete(m.id, m.storageKey)}
                className="absolute -right-1.5 -top-1.5 hidden size-5 items-center justify-center rounded-full bg-destructive text-xs text-white group-hover:flex"
                title="Eliminar foto"
              >
                ×
              </button>
            </div>
          ) : null,
        )}
      </div>
      <div className="flex items-center gap-2">
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Ambiente (ej: Living, Cocina) — opcional"
          className="h-8 w-56 rounded-lg border border-border bg-background px-2 text-xs"
          disabled={pending}
        />
        <label className="inline-block">
          <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} disabled={pending} />
          <Button size="sm" variant="outline" disabled={pending} type="button" onClick={() => inputRef.current?.click()}>
            {pending ? "Subiendo..." : "Agregar foto real"}
          </Button>
        </label>
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
