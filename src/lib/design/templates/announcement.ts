import { pickReadableTextColor } from "../contrast";
import type { AvenorDesignDocument } from "../types";

// Familia "announcement" — docs/DESIGN_ENGINE.md § 1 "Familias de
// composición": fondo en gradiente de marca, título corto centrado, pill de
// highlight opcional arriba. Primera de las 10-15 familias del MVP; no usa
// fotos todavía porque no existe pipeline de subida de assets de marca (ver
// PROGRESS.md) — eso llega cuando `brand_assets` tenga UI de carga real.
const AVENOR_DEFAULT_GRADIENT: [string, string] = ["#ec4899", "#7c3aed"];
const HEADLINE_MAX_CHARS = 90;
const HIGHLIGHT_MAX_CHARS = 28;

export function buildAnnouncementDocument(input: {
  id: string;
  headline: string;
  highlight: string | null;
  primaryColor: string | null;
  secondaryColor: string | null;
}): AvenorDesignDocument {
  const usesDefaultPalette = !input.primaryColor || !input.secondaryColor;
  const [colorA, colorB] = usesDefaultPalette
    ? AVENOR_DEFAULT_GRADIENT
    : [input.primaryColor as string, input.secondaryColor as string];

  let headline = input.headline.trim();
  let truncated = false;
  if (headline.length > HEADLINE_MAX_CHARS) {
    // Salvaguarda determinista: el prompt del Creative Director ya pide
    // headlines cortos, esto es solo la red de contención si el modelo se
    // pasa — corta en el último espacio antes del límite, no a mitad de
    // palabra (docs/DESIGN_ENGINE.md § 1 "nunca se trunca... sin avisar").
    const cut = headline.slice(0, HEADLINE_MAX_CHARS);
    const lastSpace = cut.lastIndexOf(" ");
    headline = `${cut.slice(0, lastSpace > 0 ? lastSpace : HEADLINE_MAX_CHARS)}…`;
    truncated = true;
  }

  const highlight = input.highlight?.trim().slice(0, HIGHLIGHT_MAX_CHARS) || null;
  const textColor = pickReadableTextColor([colorA, colorB]);

  const layers: AvenorDesignDocument["layers"] = [];

  if (highlight) {
    layers.push({
      kind: "shape",
      shape: "rect",
      position: { x: 72, y: 96, w: highlight.length * 20 + 64, h: 72 },
      fill: textColor === "#ffffff" ? "rgba(255,255,255,0.18)" : "rgba(10,10,11,0.12)",
      borderRadius: 36,
    });
    layers.push({
      kind: "text",
      content: highlight.toUpperCase(),
      typography: { fontFamily: "Inter", fontSize: 28, fontWeight: 700, color: textColor, lineHeight: 1.1 },
      position: { x: 72, y: 96, w: highlight.length * 20 + 64, h: 72 },
      align: "center",
    });
  }

  layers.push({
    kind: "text",
    content: headline,
    typography: { fontFamily: "Inter", fontSize: 72, fontWeight: 700, color: textColor, lineHeight: 1.15 },
    position: { x: 72, y: 280, w: 936, h: 560 },
    align: "left",
    maxLines: 5,
  });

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
