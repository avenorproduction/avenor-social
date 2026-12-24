"use client";

import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { uploadBrandItemMedia, deleteBrandItemMedia } from "./actions";

type Media = { id: string; kind: string; storageKey: string; url: string | null };

export function MediaGallery({ brandItemId, media }: { brandItemId: string; media: Media[] }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const formData = new FormData();
    formData.append("file", file);
    startTransition(async () => {
      const res = await uploadBrandItemMedia(brandItemId, formData);
      if (!res.ok) setError(res.error);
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
      <label className="inline-block">
        <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} disabled={pending} />
        <Button size="sm" variant="outline" disabled={pending} type="button" onClick={() => inputRef.current?.click()}>
          {pending ? "Subiendo..." : "Agregar foto real"}
        </Button>
      </label>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
