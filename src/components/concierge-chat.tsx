"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Settings, LogOut, SlidersHorizontal, Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

export type ConciergeRichResultDisplay = { type: "image" | "video"; contentItemId: string; url: string };

export type ConciergeDisplayMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  richResults: ConciergeRichResultDisplay[];
  /** Solo para el preview local del mensaje recién mandado — nunca viene del historial persistido. */
  attachmentPreviewUrl?: string;
};

async function sendConciergeMessage(
  text: string | null,
  attachmentId?: string,
): Promise<{ ok: true; assistantText: string; richResults: ConciergeRichResultDisplay[] } | { ok: false; error: string }> {
  const res = await fetch("/api/concierge/message", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, attachmentId }),
  });
  return res.json();
}

async function uploadConciergeAttachment(file: File): Promise<{ ok: true; attachmentId: string } | { ok: false; error: string }> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch("/api/concierge/upload", { method: "POST", body: formData });
  return res.json();
}

export function ConciergeChat({
  brandName,
  initialMessages,
  shouldTriggerProactive,
}: {
  brandName: string;
  initialMessages: ConciergeDisplayMessage[];
  shouldTriggerProactive: boolean;
}) {
  const [messages, setMessages] = useState(initialMessages);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [attachment, setAttachment] = useState<{ id: string; previewUrl: string } | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const router = useRouter();
  const bottomRef = useRef<HTMLDivElement>(null);
  const triggeredRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // El input nunca se deshabilita (ver abajo) — igual lo reenfocamos después de
  // mandar y de recibir la respuesta, por si el navegador le sacó el foco solo.
  useEffect(() => {
    if (!pending) inputRef.current?.focus();
  }, [pending]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, pending]);

  useEffect(() => {
    if (!shouldTriggerProactive || triggeredRef.current) return;
    triggeredRef.current = true;
    setPending(true);
    sendConciergeMessage(null)
      .then((res) => {
        if (res.ok) {
          setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: "assistant", content: res.assistantText, richResults: res.richResults }]);
        }
      })
      .finally(() => setPending(false));
  }, [shouldTriggerProactive]);

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // permite elegir el mismo archivo de nuevo más adelante
    if (!file) return;
    setAttachmentError(null);
    setAttachment({ id: "", previewUrl: URL.createObjectURL(file) }); // preview optimista mientras sube
    setUploadingAttachment(true);
    uploadConciergeAttachment(file)
      .then((res) => {
        if (res.ok) {
          setAttachment((prev) => (prev ? { ...prev, id: res.attachmentId } : prev));
        } else {
          setAttachmentError(res.error);
          setAttachment(null);
        }
      })
      .finally(() => setUploadingAttachment(false));
  }

  function handleSend() {
    const text = input.trim();
    if ((!text && !attachment) || pending || uploadingAttachment) return;
    setMessages((prev) => [
      ...prev,
      { id: crypto.randomUUID(), role: "user", content: text || "(foto adjunta)", richResults: [], attachmentPreviewUrl: attachment?.previewUrl },
    ]);
    const attachmentId = attachment?.id || undefined;
    setInput("");
    setAttachment(null);
    inputRef.current?.focus();
    setPending(true);
    // "null" está reservado para el disparo interno del saludo proactivo
    // (ver useEffect de shouldTriggerProactive) — un envío real del usuario
    // siempre manda texto, aunque sea el placeholder de "sin mensaje".
    sendConciergeMessage(text || "(sin mensaje, ver foto adjunta)", attachmentId)
      .then((res) => {
        if (res.ok) {
          setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: "assistant", content: res.assistantText, richResults: res.richResults }]);
        } else {
          setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: "assistant", content: `No pude hacer eso: ${res.error}`, richResults: [] }]);
        }
      })
      .finally(() => setPending(false));
  }

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="flex h-screen w-full flex-col bg-background">
      <header className="flex items-center justify-between border-b border-border px-4 py-3">
        <p className="text-sm font-medium text-muted-foreground">{brandName}</p>
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label="Configuración"
          >
            <Settings className="size-4" />
          </button>
          {menuOpen ? (
            <div className="absolute right-0 top-10 z-10 w-48 rounded-lg border border-border bg-card p-1 shadow-lg">
              <Link href="/settings" className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-foreground hover:bg-muted" onClick={() => setMenuOpen(false)}>
                <Settings className="size-4" /> Configuración
              </Link>
              <Link href="/brand-dna" className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-foreground hover:bg-muted" onClick={() => setMenuOpen(false)}>
                <SlidersHorizontal className="size-4" /> Autonomía
              </Link>
              <button type="button" onClick={handleLogout} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-foreground hover:bg-muted">
                <LogOut className="size-4" /> Salir
              </button>
            </div>
          ) : null}
        </div>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-6">
        {messages.map((m) => (
          <div key={m.id} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
            <div className={`max-w-lg space-y-2 rounded-2xl px-4 py-2.5 text-sm ${m.role === "user" ? "avenor-gradient text-white" : "bg-muted text-foreground"}`}>
              <p className="whitespace-pre-wrap">{m.content}</p>
              {m.richResults.map((r, ri) =>
                r.type === "image" ? (
                  // eslint-disable-next-line @next/next/no-img-element -- URL firmada de Storage, no un asset estático de Next.
                  <img key={ri} src={r.url} alt="" className="max-w-xs rounded-lg" />
                ) : (
                  <video key={ri} src={r.url} controls className="max-w-xs rounded-lg" />
                ),
              )}
            </div>
            {m.attachmentPreviewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- preview local (object URL), no un asset estático de Next.
              <img src={m.attachmentPreviewUrl} alt="" className="mt-1 max-w-[140px] rounded-lg border border-border" />
            ) : null}
            {m.role === "user" ? (
              <span className="mt-1 flex items-center gap-1 pr-1 text-[11px] text-muted-foreground">
                Visto
                <svg viewBox="0 0 16 11" className="size-3 fill-current">
                  <path d="M11.3 0.3 4.6 7 2.7 5.1a1 1 0 0 0-1.4 1.4l2.6 2.6a1 1 0 0 0 1.4 0l7.4-7.4a1 1 0 0 0-1.4-1.4Z" />
                  <path d="M15.3 0.3 8.6 7l-.6-.6 1-1 6-6a1 1 0 0 1 1.3 1Z" />
                </svg>
              </span>
            ) : null}
          </div>
        ))}
        {pending ? (
          <div className="flex justify-start">
            <div className="flex items-center gap-1 rounded-2xl bg-muted px-4 py-3">
              <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:-0.3s]" />
              <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:-0.15s]" />
              <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground/60" />
            </div>
          </div>
        ) : null}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-border p-4">
        {attachment || attachmentError ? (
          <div className="mb-2 flex items-center gap-2">
            {attachment ? (
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element -- preview local (object URL) */}
                <img src={attachment.previewUrl} alt="" className={`size-14 rounded-lg border border-border object-cover ${uploadingAttachment ? "opacity-50" : ""}`} />
                <button
                  type="button"
                  onClick={() => setAttachment(null)}
                  className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-foreground text-background"
                  aria-label="Quitar foto"
                >
                  <X className="size-3" />
                </button>
              </div>
            ) : null}
            {attachmentError ? <p className="text-xs text-destructive">{attachmentError}</p> : null}
          </div>
        ) : null}
        <div className="flex items-center gap-2">
          <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleFileSelect} />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label="Adjuntar foto"
          >
            <Paperclip className="size-4" />
          </button>
          <input
            ref={inputRef}
            autoFocus
            className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm"
            placeholder="Pedile lo que quieras..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
          />
          <Button onClick={handleSend} disabled={pending || uploadingAttachment || (!input.trim() && !attachment)} className="avenor-gradient text-white hover:opacity-90">
            Enviar
          </Button>
        </div>
      </div>
    </div>
  );
}
