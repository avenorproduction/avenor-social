import { pickReadableTextColor } from "../contrast";
import type { AvenorDesignDocument } from "../types";

// Familia "cta-banner" — docs/DESIGN_ENGINE.md § 1. Título arriba + una
// barra de CTA fuerte abajo, para posts que empujan una acción concreta
// (el CTA real del copy, nunca un texto genérico inventado por el template).
const AVENOR_DEFAULT_GRADIENT: [string, string] = ["#ec4899", "#7c3aed"];
const HEADLINE_MAX_CHARS = 90;
const CTA_MAX_CHARS = 40;

export function buildCtaBannerDocument(input: {
  id: string;
  headline: string;
  cta: string;
  primaryColor: string | null;
  secondaryColor: string | null;
  backgroundPhoto?: { dataUri: string };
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

  const cta = input.cta.trim().slice(0, CTA_MAX_CHARS) || "Más información";
  if (input.cta.trim().length > CTA_MAX_CHARS) truncated = true;

  const textColor = input.backgroundPhoto ? "#ffffff" : pickReadableTextColor([colorA, colorB]);
  // La barra de CTA es siempre el color de texto invertido con fondo sólido
  // del color de marca más oscuro de los dos — nunca transparente, tiene que
  // leerse como un botón incluso si el fondo detrás varía.
  const barFill = textColor === "#ffffff" ? "rgba(255,255,255,0.95)" : "rgba(10,10,11,0.88)";
  const barTextColor = textColor === "#ffffff" ? colorB : "#ffffff";

  const layers: AvenorDesignDocument["layers"] = [
    ...(input.backgroundPhoto
      ? [{ kind: "shape" as const, shape: "rect" as const, position: { x: 0, y: 0, w: 1080, h: 1080 }, fill: "rgba(0,0,0,0.45)" }]
      : []),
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
    },
    {
      kind: "text",
      content: cta.toUpperCase(),
      typography: { fontFamily: "Inter", fontSize: 36, fontWeight: 700, color: barTextColor, lineHeight: 1.1 },
      position: { x: 72, y: 876, w: 936, h: 132 },
      align: "center",
    },
  ];

  return {
    id: input.id,
    version: 1,
    format: "1080x1080",
    background: input.backgroundPhoto
      ? { kind: "image", src: input.backgroundPhoto.dataUri }
      : { kind: "gradient", angleDeg: 135, stops: [{ color: colorA, offset: 0 }, { color: colorB, offset: 1 }] },
    layers,
    safeZones: [],
    meta: { usesDefaultPalette, truncated },
  };
}
