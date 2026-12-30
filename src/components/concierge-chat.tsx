"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Settings, LogOut, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

export type ConciergeRichResultDisplay = { type: "image" | "video"; contentItemId: string; url: string };

export type ConciergeDisplayMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  richResults: ConciergeRichResultDisplay[];
};

async function sendConciergeMessage(text: string | null): Promise<{ ok: true; assistantText: string; richResults: ConciergeRichResultDisplay[] } | { ok: false; error: string }> {
  const res = await fetch("/api/concierge/message", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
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
  const router = useRouter();
  const bottomRef = useRef<HTMLDivElement>(null);
  const triggeredRef = useRef(false);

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

  function handleSend() {
    const text = input.trim();
    if (!text || pending) return;
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role: "user", content: text, richResults: [] }]);
    setInput("");
    setPending(true);
    sendConciergeMessage(text)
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
          <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-lg space-y-2 rounded-2xl px-4 py-2.5 text-sm ${m.role === "user" ? "avenor-gradient text-white" : "bg-muted text-foreground"}`}>
              <p className="whitespace-pre-wrap">{m.content}</p>
              {m.richResults.map((r, i) =>
                r.type === "image" ? (
                  // eslint-disable-next-line @next/next/no-img-element -- URL firmada de Storage, no un asset estático de Next.
                  <img key={i} src={r.url} alt="" className="max-w-xs rounded-lg" />
                ) : (
                  <video key={i} src={r.url} controls className="max-w-xs rounded-lg" />
                ),
              )}
            </div>
          </div>
        ))}
        {pending ? <p className="text-xs text-muted-foreground">pensando...</p> : null}
        <div ref={bottomRef} />
      </div>

      <div className="flex items-center gap-2 border-t border-border p-4">
        <input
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
          disabled={pending}
        />
        <Button onClick={handleSend} disabled={pending || !input.trim()} className="avenor-gradient text-white hover:opacity-90">
          Enviar
        </Button>
      </div>
    </div>
  );
}
