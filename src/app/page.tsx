import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { AvenorLogo } from "@/components/avenor-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const instant = false;

const PLANS = [
  { name: "Essential", priceUsd: 39, limits: ["1 marca", "2 cuentas sociales", "12 posts/mes", "12 historias/mes"] },
  { name: "Professional", priceUsd: 79, limits: ["1 marca", "3 cuentas sociales", "24 posts/mes", "30 historias/mes", "8 reels/mes"], featured: true },
  { name: "Business", priceUsd: 149, limits: ["3 marcas", "5 cuentas sociales", "40 posts/mes", "60 historias/mes", "16 reels/mes"] },
];

const STEPS = [
  { k: "01", title: "Conocé tu marca", body: "Brand DNA real: tu rubro, tono, productos y reglas — nunca un formulario que se archiva, es lo que guía cada pieza que se genera después." },
  { k: "02", title: "El Director arma el plan", body: "Estrategia real de contenido para las próximas semanas, variando ejes temáticos — no el mismo post reformulado una y otra vez." },
  { k: "03", title: "Copywriter + diseño real", body: "Copy, diseño gráfico profesional o video con amoblado virtual (para inmobiliarias) — generado a partir de los datos reales de tu catálogo, nunca inventados." },
  { k: "04", title: "Control de calidad real", body: "Un agente de QC revisa cada pieza antes de que llegue a vos — rechaza lo que no está a la altura, no se simula una aprobación." },
  { k: "05", title: "Vos aprobás (o no)", body: "Nada se publica sin tu decisión, salvo que vos mismo subas el nivel de autonomía del sistema para que actúe solo dentro de reglas que configurás." },
  { k: "06", title: "Publicación real", body: "Directo a Instagram — conectás tu cuenta una sola vez, con tu propio login de Facebook, nada de tokens a mano." },
];

export default async function LandingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <AvenorLogo />
        <div className="flex items-center gap-3">
          {user ? (
            <Link href="/chat">
              <Button className="avenor-gradient text-white hover:opacity-90">Ir al chat</Button>
            </Link>
          ) : (
            <>
              <Link href="/login" className="text-sm font-medium text-muted-foreground hover:text-foreground">
                Entrar
              </Link>
              <Link href="/signup">
                <Button className="avenor-gradient text-white hover:opacity-90">Crear cuenta gratis</Button>
              </Link>
            </>
          )}
        </div>
      </header>

      <section className="mx-auto max-w-4xl px-6 pb-20 pt-16 text-center">
        <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
          Tu empresa necesita marketing.
          <br />
          <span className="avenor-gradient-text">No más trabajo.</span>
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground">
          Avenor Social es un Community Manager autónomo impulsado por IA: conoce tu marca, investiga tu mercado, define estrategia, produce
          piezas gráficas y de video de calidad profesional, publica, mide resultados y aprende. Vos no pedís contenido — el sistema detecta qué
          necesita tu marca y actúa dentro de los permisos que vos le des.
        </p>
        <div className="mt-8 flex items-center justify-center gap-3">
          <Link href={user ? "/chat" : "/signup"}>
            <Button size="lg" className="avenor-gradient text-white hover:opacity-90">
              {user ? "Ir al chat" : "Empezar gratis"}
            </Button>
          </Link>
          <a href="#como-funciona">
            <Button size="lg" variant="outline">
              Ver cómo funciona
            </Button>
          </a>
        </div>
      </section>

      <section id="como-funciona" className="border-t border-border bg-card/40 py-20">
        <div className="mx-auto max-w-5xl px-6">
          <h2 className="text-center text-3xl font-semibold tracking-tight">Cómo funciona, de verdad</h2>
          <p className="mx-auto mt-3 max-w-xl text-center text-muted-foreground">Nada simulado — cada paso corre un agente de IA real, con costo real y resultado real.</p>
          <div className="mt-14 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {STEPS.map((step) => (
              <div key={step.k}>
                <span className="avenor-gradient-text text-sm font-semibold tabular-nums">{step.k}</span>
                <h3 className="mt-2 text-lg font-medium">{step.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-20">
        <div className="mx-auto max-w-5xl px-6">
          <h2 className="text-center text-3xl font-semibold tracking-tight">Para cualquier rubro</h2>
          <p className="mx-auto mt-3 max-w-xl text-center text-muted-foreground">
            No es una herramienta sola para inmobiliarias — funciona para cualquier negocio con un catálogo real (propiedades, productos, menú,
            servicios). Las inmobiliarias, además, tienen algo propio: video de la propiedad completo con amoblado virtual real a partir de una
            foto por ambiente.
          </p>
        </div>
      </section>

      <section className="border-t border-border py-20">
        <div className="mx-auto max-w-5xl px-6">
          <h2 className="text-center text-3xl font-semibold tracking-tight">Planes</h2>
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {PLANS.map((plan) => (
              <Card key={plan.name} className={plan.featured ? "border-primary/40 shadow-lg" : undefined}>
                <CardContent className="space-y-4 pt-6">
                  <h3 className="text-sm font-medium text-muted-foreground">{plan.name}</h3>
                  <p className="text-4xl font-semibold tabular-nums">
                    ${plan.priceUsd}
                    <span className="text-sm font-normal text-muted-foreground"> /mes</span>
                  </p>
                  <ul className="space-y-1.5 text-sm text-muted-foreground">
                    {plan.limits.map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                  <Link href="/signup" className="block pt-2">
                    <Button className={plan.featured ? "avenor-gradient w-full text-white hover:opacity-90" : "w-full"} variant={plan.featured ? "default" : "outline"}>
                      Elegir {plan.name}
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-border py-20 text-center">
        <div className="mx-auto max-w-2xl px-6">
          <h2 className="text-3xl font-semibold tracking-tight">Dejá de pedirle contenido a alguien.</h2>
          <p className="mt-4 text-muted-foreground">Empezá hoy — Avenor Social arranca a trabajar apenas le contás quién sos.</p>
          <Link href="/signup" className="mt-8 inline-block">
            <Button size="lg" className="avenor-gradient text-white hover:opacity-90">
              Crear cuenta gratis
            </Button>
          </Link>
        </div>
      </section>

      <footer className="border-t border-border py-10">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 text-sm text-muted-foreground">
          <AvenorLogo />
          <p>© {new Date().getFullYear()} Avenor</p>
        </div>
      </footer>
    </div>
  );
}
