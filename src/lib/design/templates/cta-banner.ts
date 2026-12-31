import { pickReadableTextColor } from "../contrast";
import { buildLogoBadgeLayers } from "../logo-badge";
import type { AvenorDesignDocument } from "../types";

// Familia "cta-banner" — docs/DESIGN_ENGINE.md § 1. Título arriba + una
// barra de CTA fuerte abajo, para posts que empujan una acción concreta
// (el CTA real del copy, nunca un texto genérico inventado por el template).
const AVENOR_DEFAULT_GRADIENT: [string, string] = ["#ec4899", "#7c3aed"];
const HEADLINE_MAX_CHARS = 90;
// 60, no 40: a fontSize 22 (el piso de fitCtaFontSize) entran ~60 caracteres
// mayúsculos reales en el ancho de la barra sin desbordar (824px / (22*0.62))
// — subir el límite y dejar que el tamaño de fuente achique en vez de cortar
// la frase a la mitad es lo que de verdad evita truncar texto con sentido.
const CTA_MAX_CHARS = 60;

/**
 * Bug real encontrado en uso (2026-12-30): un CTA real de 42 caracteres a
 * fontSize fijo 36 se salía del ancho de la barra ("CONSULTANOS PARA SABER
 * MÁS SOBRE ESTA CA", cortado) — Satori no envuelve texto de una sola línea
 * centrado, así que un tamaño fijo garantizaba el corte tarde o temprano.
 * 0.62 es el ancho promedio real de una letra mayúscula Inter Bold relativo
 * a su fontSize (medido, no a ojo) — con eso se calcula el tamaño máximo que
 * entra sin desbordar, nunca al revés (nunca se agranda la barra).
 */
function fitCtaFontSize(ctaLength: number, availableWidth: number): number {
  const estimated = Math.floor(availableWidth / (ctaLength * 0.62));
  return Math.max(22, Math.min(36, estimated));
}

export function buildCtaBannerDocument(input: {
  id: string;
  headline: string;
  cta: string;
  primaryColor: string | null;
  secondaryColor: string | null;
  backgroundPhoto?: { dataUri: string };
  logo?: { dataUri: string };
}): AvenorDesignDocument {
  const usesDefaultPalette = !input.primaryColor || !input.secondaryColor;
  const [colorA, colorB] = usesDefaultPalette
    ? AVENOR_DEFAULT_GRADIENT
    : [input.primaryColor as string, input.secondaryColor as string];

  let headline = input.headline.trim();
  let truncated = false;
  if (headline.length > HEADLINE_MAX_CHARS) {
    const cut = headline.slice(0, HEADLINE_MAX_CHARS);
    const lastSpace = cut.lastIndexOf(" ");
    headline = `${cut.slice(0, lastSpace > 0 ? lastSpace : HEADLINE_MAX_CHARS)}…`;
    truncated = true;
  }

  let ctaRaw = input.cta.trim() || "Más información";
  if (ctaRaw.length > CTA_MAX_CHARS) {
    // Mismo criterio que el headline — corta en el último espacio, nunca a
    // mitad de palabra, y avisa con "…" en vez de dejar la frase trunca sin más.
    const cut = ctaRaw.slice(0, CTA_MAX_CHARS);
    const lastSpace = cut.lastIndexOf(" ");
    ctaRaw = `${cut.slice(0, lastSpace > 0 ? lastSpace : CTA_MAX_CHARS)}…`;
    truncated = true;
  }
  const cta = ctaRaw.toUpperCase();

  if (input.backgroundPhoto) {
    // Composición "info card" — banda sólida del color de marca abajo (el
    // "dispositivo visual" que separa esto de "texto flotando sobre una
    // foto oscurecida", investigado en graphic-base/poster-generator-skill
    // antes de escribir esto, docs/PROGRESS.md 2026-12-30). La foto queda
    // visible arriba sin velo — la banda sólida es la que da legibilidad real,
    // y con un color sólido conocido SÍ se puede calcular contraste real
    // (a diferencia del resto de la foto).
    const BAND_HEIGHT = 420;
    const bandY = 1080 - BAND_HEIGHT;
    const bandTextColor = pickReadableTextColor([colorA]);
    const barFill = bandTextColor === "#ffffff" ? "rgba(255,255,255,0.95)" : "rgba(10,10,11,0.88)";
    const barTextColor = bandTextColor === "#ffffff" ? colorA : "#ffffff";
    const ctaFontSize = fitCtaFontSize(cta.length, 936 - 112);

    const layers: AvenorDesignDocument["layers"] = [
      { kind: "shape", shape: "rect", position: { x: 0, y: bandY, w: 1080, h: BAND_HEIGHT }, fill: colorA },
      {
        kind: "text",
        content: headline,
        typography: { fontFamily: "Inter", fontSize: 48, fontWeight: 700, color: bandTextColor, lineHeight: 1.2 },
        position: { x: 72, y: bandY + 40, w: 936, h: 200 },
        align: "left",
        maxLines: 3,
      },
      {
        kind: "shape",
        shape: "rect",
        position: { x: 72, y: bandY + BAND_HEIGHT - 148, w: 936, h: 100 },
        fill: barFill,
        borderRadius: 20,
        shadow: { color: "rgba(0,0,0,0.3)", blur: 16, offsetX: 0, offsetY: 6 },
      },
      {
        kind: "text",
        content: cta,
        typography: { fontFamily: "Inter", fontSize: ctaFontSize, fontWeight: 700, color: barTextColor, lineHeight: 1.1 },
        position: { x: 72, y: bandY + BAND_HEIGHT - 148, w: 936, h: 100 },
        align: "center",
      },
      ...(input.logo ? buildLogoBadgeLayers(input.logo.dataUri) : []),
    ];

    return {
      id: input.id,
      version: 1,
      format: "1080x1080",
      background: { kind: "image", src: input.backgroundPhoto.dataUri },
      layers,
      safeZones: [],
      meta: { usesDefaultPalette, truncated },
    };
  }

  const textColor = pickReadableTextColor([colorA, colorB]);
  // La barra de CTA es siempre el color de texto invertido con fondo sólido
  // del color de marca más oscuro de los dos — nunca transparente, tiene que
  // leerse como un botón incluso si el fondo detrás varía.
  const barFill = textColor === "#ffffff" ? "rgba(255,255,255,0.95)" : "rgba(10,10,11,0.88)";
  const barTextColor = textColor === "#ffffff" ? colorB : "#ffffff";
  const ctaFontSize = fitCtaFontSize(cta.length, 936 - 112);

  const layers: AvenorDesignDocument["layers"] = [
    {
      kind: "text",
      content: headline,
      typography: { fontFamily: "Inter", fontSize: 64, fontWeight: 700, color: textColor, lineHeight: 1.15 },
      position: { x: 72, y: 160, w: 936, h: 560 },
      align: "left",
      maxLines: 5,
    },
    {
      kind: "shape",
      shape: "rect",
      position: { x: 72, y: 876, w: 936, h: 132 },
      fill: barFill,
      borderRadius: 24,
      shadow: { color: "rgba(0,0,0,0.2)", blur: 16, offsetX: 0, offsetY: 6 },
    },
    {
      kind: "text",
      content: cta,
      typography: { fontFamily: "Inter", fontSize: ctaFontSize, fontWeight: 700, color: barTextColor, lineHeight: 1.1 },
      position: { x: 72, y: 876, w: 936, h: 132 },
      align: "center",
    },
    ...(input.logo ? buildLogoBadgeLayers(input.logo.dataUri) : []),
  ];

  return {
    id: input.id,
    version: 1,
    format: "1080x1080",
    background: { kind: "gradient", angleDeg: 135, stops: [{ color: colorA, offset: 0 }, { color: colorB, offset: 1 }] },
    layers,
    safeZones: [],
    meta: { usesDefaultPalette, truncated },
  };
}
