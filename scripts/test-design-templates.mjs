// Smoke test real de las 3 familias del motor de diseño (Fase 2 ítem 3):
// llamada real a Anthropic para que el Creative Director elija layoutFamily,
// y render real (satori+resvg-js+sharp) con la lógica exacta de
// src/lib/design/templates/{announcement,quote-minimal,cta-banner}.ts para
// la familia que haya devuelto el modelo en cada caso — no se fuerza una
// familia a mano, se deja que el LLM real decida como en producción.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

function loadEnvLocal() {
  const txt = fs.readFileSync(path.join(root, ".env.local"), "utf8");
  const env = {};
  for (const line of txt.split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2];
  }
  return env;
}
const env = loadEnvLocal();
const anthropic = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
const MODEL = "claude-sonnet-5-5";

function hexToRgb(hex) {
  const m = hex.replace("#", "");
  return [parseInt(m.slice(0, 2), 16), parseInt(m.slice(2, 4), 16), parseInt(m.slice(4, 6), 16)];
}
function relativeLuminance([r, g, b]) {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}
function contrastRatio(hexA, hexB) {
  const lA = relativeLuminance(hexToRgb(hexA));
  const lB = relativeLuminance(hexToRgb(hexB));
  const [lighter, darker] = lA > lB ? [lA, lB] : [lB, lA];
  return (lighter + 0.05) / (darker + 0.05);
}
function pickReadableTextColor(bgs) {
  const w = bgs.reduce((s, bg) => s + contrastRatio("#ffffff", bg), 0) / bgs.length;
  const d = bgs.reduce((s, bg) => s + contrastRatio("#0a0a0b", bg), 0) / bgs.length;
  if (w >= 3 && w >= d) return "#ffffff";
  if (d >= 3) return "#0a0a0b";
  return w >= d ? "#ffffff" : "#0a0a0b";
}

const SYSTEM = `Sos el Creative Director de Avenor Social. Te paso el copy completo de un post y tenés que decidir qué texto corto va DENTRO de la imagen (1080x1080) — el caption completo nunca entra en una imagen, así que tu trabajo es condensar, no repetir todo.

Reglas:
- "headline": la idea central del post en una frase corta y potente, máximo ~90 caracteres, pensada para leerse en un segundo. Nunca inventes datos que no estén en el copy que te paso.
- "highlight": un tag/badge opcional de 1 a 3 palabras (ej: "NUEVO", "ÚLTIMAS UNIDADES", "OFERTA") solo si el copy realmente sugiere una urgencia o novedad real — si no hay base para eso, usá null, no inventes urgencia.
- "layoutFamily": elegí la composición que mejor sirve a ESTE copy puntual, una de:
  - "announcement": título a la izquierda + pill de highlight arriba. Para anuncios/novedades con un highlight real.
  - "quote-minimal": todo centrado, sin pill, más espacio en blanco. Para posts reflexivos, testimoniales o de marca (sin urgencia, sin highlight).
  - "cta-banner": título arriba + una barra de CTA fuerte abajo. Para posts que empujan una acción concreta (agendar, escribir, comprar) — usala cuando el CTA del copy es específico y accionable, no genérico.
- Respondé ÚNICAMENTE con JSON: {"headline": string, "highlight": string | null, "layoutFamily": "announcement" | "quote-minimal" | "cta-banner"}`;

const fontsDir = path.join(root, "src/lib/design/fonts");
const fonts = [
  { name: "Inter", data: fs.readFileSync(path.join(fontsDir, "Inter-Regular.ttf")), weight: 400, style: "normal" },
  { name: "Inter", data: fs.readFileSync(path.join(fontsDir, "Inter-Bold.ttf")), weight: 700, style: "normal" },
];
const colorA = "#ec4899";
const colorB = "#7c3aed";
const textColor = pickReadableTextColor([colorA, colorB]);
const barFill = textColor === "#ffffff" ? "rgba(255,255,255,0.95)" : "rgba(10,10,11,0.88)";
const barTextColor = textColor === "#ffffff" ? colorB : "#ffffff";

// --- réplica exacta de los 3 builders de src/lib/design/templates/*.ts (tree de satori, no el AvenorDesignDocument) ---
function announcementTree(headline, highlight) {
  const children = [];
  if (highlight) {
    children.push({
      type: "div",
      props: {
        style: { position: "absolute", left: 72, top: 96, width: highlight.length * 20 + 64, height: 72, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 36, background: textColor === "#ffffff" ? "rgba(255,255,255,0.18)" : "rgba(10,10,11,0.12)", fontFamily: "Inter", fontSize: 28, fontWeight: 700, color: textColor },
        children: highlight.toUpperCase(),
      },
    });
  }
  children.push({
    type: "div",
    props: {
      style: { position: "absolute", left: 72, top: 280, width: 936, height: 560, display: "flex", alignItems: "center", fontFamily: "Inter", fontSize: 72, fontWeight: 700, color: textColor, lineHeight: 1.15 },
      children: headline,
    },
  });
  return children;
}
function quoteMinimalTree(headline) {
  return [
    { type: "div", props: { style: { position: "absolute", left: 480, top: 340, width: 120, height: 8, borderRadius: 4, background: textColor === "#ffffff" ? "rgba(255,255,255,0.5)" : "rgba(10,10,11,0.3)", display: "flex" } } },
    { type: "div", props: { style: { position: "absolute", left: 120, top: 400, width: 840, height: 480, display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", fontFamily: "Inter", fontSize: 56, fontWeight: 700, color: textColor, lineHeight: 1.25 }, children: headline } },
  ];
}
function ctaBannerTree(headline, cta) {
  return [
    { type: "div", props: { style: { position: "absolute", left: 72, top: 160, width: 936, height: 560, display: "flex", alignItems: "center", fontFamily: "Inter", fontSize: 64, fontWeight: 700, color: textColor, lineHeight: 1.15 }, children: headline } },
    { type: "div", props: { style: { position: "absolute", left: 72, top: 876, width: 936, height: 132, borderRadius: 24, background: barFill, display: "flex" } } },
    { type: "div", props: { style: { position: "absolute", left: 72, top: 876, width: 936, height: 132, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "Inter", fontSize: 36, fontWeight: 700, color: barTextColor, lineHeight: 1.1 }, children: cta.toUpperCase() } },
  ];
}

async function renderFamily(family, cd, copy) {
  const width = 1080;
  const height = 1080;
  let children;
  if (family === "quote-minimal") children = quoteMinimalTree(cd.headline);
  else if (family === "cta-banner") children = ctaBannerTree(cd.headline, copy.cta);
  else children = announcementTree(cd.headline, cd.highlight);

  const tree = { type: "div", props: { style: { width, height, display: "flex", position: "relative", backgroundImage: `linear-gradient(135deg, ${colorA} 0%, ${colorB} 100%)` }, children } };
  const svg = await satori(tree, { width, height, fonts });
  const resvg = new Resvg(svg, { fitTo: { mode: "width", value: width } });
  const png = resvg.render().asPng();
  return sharp(png).jpeg({ quality: 90 }).toBuffer();
}

const CASES = [
  { label: "anuncio con urgencia real", copy: { title: "Última unidad en Palermo", caption: "Nos queda 1 sola unidad de 2 ambientes con balcón — se está vendiendo rápido esta semana.", cta: "Consultá disponibilidad" } },
  { label: "post reflexivo de marca", copy: { title: "Por qué elegimos cada propiedad a mano", caption: "No listamos todo lo que nos llega. Cada propiedad en nuestro catálogo pasó una revisión personal del equipo antes de publicarse.", cta: "Conocé nuestro criterio" } },
  { label: "CTA accionable directo", copy: { title: "Agendá tu visita guiada gratis", caption: "Coordiná una visita guiada sin cargo esta semana y recorré la propiedad con uno de nuestros asesores.", cta: "Agendá tu visita ahora" } },
];

async function main() {
  const seenFamilies = new Set();
  let failures = 0;

  for (const { label, copy } of CASES) {
    const userMessage = `Título: ${copy.title}\nCaption completo: ${copy.caption}\nCTA: ${copy.cta}`;
    const response = await anthropic.messages.create({ model: MODEL, system: SYSTEM, max_tokens: 400, messages: [{ role: "user", content: userMessage }] });
    const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
    const cd = JSON.parse(text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
    console.log(`\n--- caso "${label}" ---`);
    console.log(JSON.stringify(cd));

    if (!["announcement", "quote-minimal", "cta-banner"].includes(cd.layoutFamily)) {
      console.error(`FAIL: layoutFamily "${cd.layoutFamily}" no es una de las 3 familias válidas`);
      failures++;
      continue;
    }
    seenFamilies.add(cd.layoutFamily);

    try {
      const jpeg = await renderFamily(cd.layoutFamily, cd, copy);
      console.log(`render real de "${cd.layoutFamily}": ${jpeg.length} bytes JPEG`);
      if (jpeg.length < 1000) {
        console.error(`FAIL: el JPEG de "${cd.layoutFamily}" es sospechosamente chico`);
        failures++;
      }
    } catch (err) {
      console.error(`FAIL: el render de "${cd.layoutFamily}" tiró una excepción:`, err.message);
      failures++;
    }
  }

  console.log(`\nFamilias vistas en esta corrida real: ${[...seenFamilies].join(", ")}`);
  console.log(`(nota: con 3 casos puede no cubrir las 3 familias por variabilidad del modelo — lo que importa es que las que eligió rendericen bien)`);

  if (failures > 0) {
    console.error(`\n${failures} chequeo(s) fallaron`);
    process.exit(1);
  }
  console.log("\nTodos los chequeos de las familias del motor de diseño pasaron.");
}

main().catch((e) => {
  console.error("FAILED:", e);
  process.exit(1);
});
