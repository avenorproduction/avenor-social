import { pickReadableTextColor } from "../contrast";
import type { AvenorDesignDocument } from "../types";

// Familia "quote-minimal" — docs/DESIGN_ENGINE.md § 1. Todo centrado, sin
// pill ni shapes, mucho espacio en blanco: para posts reflexivos/testimonios
// donde el Creative Director decide que no hay highlight real que mostrar.
const AVENOR_DEFAULT_GRADIENT: [string, string] = ["#ec4899", "#7c3aed"];
const HEADLINE_MAX_CHARS = 90;

export function buildQuoteMinimalDocument(input: {
  id: string;
  headline: string;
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

  const textColor = input.backgroundPhoto ? "#ffffff" : pickReadableTextColor([colorA, colorB]);

  const layers: AvenorDesignDocument["layers"] = [
    ...(input.backgroundPhoto
      ? [{ kind: "shape" as const, shape: "rect" as const, position: { x: 0, y: 0, w: 1080, h: 1080 }, fill: "rgba(0,0,0,0.45)" }]
      : []),
    {
      kind: "shape",
      shape: "rect",
      position: { x: 480, y: 340, w: 120, h: 8 },
      fill: textColor === "#ffffff" ? "rgba(255,255,255,0.5)" : "rgba(10,10,11,0.3)",
      borderRadius: 4,
    },
    {
      kind: "text",
      content: headline,
      typography: { fontFamily: "Inter", fontSize: 56, fontWeight: 700, color: textColor, lineHeight: 1.25 },
      position: { x: 120, y: 400, w: 840, h: 480 },
      align: "center",
      maxLines: 6,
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
