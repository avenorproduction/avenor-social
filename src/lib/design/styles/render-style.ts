import { pickReadableTextColor } from "../contrast";
import { buildLogoBadgeLayers } from "../logo-badge";
import { FLYER_ICONS } from "../icons";
import { FORMAT_DIMENSIONS, type AvenorDesignDocument } from "../types";
import type { FlyerContent, StyleConfig } from "./types";

const MARGIN = 56;
const PANEL_HEIGHT_RATIO = 0.34; // zona central-inferior real, docs/PROGRESS.md 2026-12-30 "banco de estilos"

/**
 * Arma el documento final de CUALQUIER estilo del banco a partir de su
 * config (paleta/fuentes) + el contenido real (nunca inventado) — un solo
 * renderer, no un archivo por estilo (docs/PROGRESS.md 2026-12-30). El
 * `panelColor` es un color sólido EXACTO (el mismo que se le pide a la IA
 * para esa zona), así el contraste se calcula de verdad, no se infiere.
 */
export function renderStyleDocument(
  style: StyleConfig,
  content: FlyerContent,
  format: AvenorDesignDocument["format"],
  backgroundSrc: string, // data URI ya compuesto por la IA (foto real + tratamiento del estilo)
): AvenorDesignDocument {
  const { width, height } = FORMAT_DIMENSIONS[format];
  const panelHeight = Math.round(height * PANEL_HEIGHT_RATIO);
  const panelY = height - panelHeight;
  const panelTextColor = pickReadableTextColor([style.panelColor]);
  const contentWidth = width - MARGIN * 2;

  const layers: AvenorDesignDocument["layers"] = [
    { kind: "shape", shape: "rect", position: { x: 0, y: panelY, w: width, h: panelHeight }, fill: style.panelColor },
  ];

  if (content.logo) layers.push(...buildLogoBadgeLayers(content.logo.dataUri));

  if (content.operationBadge) {
    const badgeW = content.operationBadge.label.length * 18 + 56;
    layers.push({
      kind: "shape",
      shape: "rect",
      position: { x: width - badgeW - MARGIN, y: MARGIN, w: badgeW, h: 56 },
      fill: content.operationBadge.color,
      borderRadius: 28,
      shadow: { color: "rgba(0,0,0,0.3)", blur: 12, offsetX: 0, offsetY: 4 },
    });
    layers.push({
      kind: "text",
      content: content.operationBadge.label.toUpperCase(),
      typography: { fontFamily: style.fontBody, fontSize: 22, fontWeight: 700, color: pickReadableTextColor([content.operationBadge.color]), lineHeight: 1.1 },
      position: { x: width - badgeW - MARGIN, y: MARGIN, w: badgeW, h: 56 },
      align: "center",
    });
  }

  let cursorY = panelY + 36;

  layers.push({
    kind: "text",
    content: content.propertyLine,
    typography: { fontFamily: style.fontHeading, fontSize: 34, fontWeight: 700, color: panelTextColor, lineHeight: 1.2 },
    position: { x: MARGIN, y: cursorY, w: contentWidth, h: 90 },
    align: "left",
    maxLines: 2,
  });
  cursorY += 96;

  if (content.price) {
    layers.push({
      kind: "text",
      content: content.price,
      typography: { fontFamily: style.fontHeading, fontSize: 52, fontWeight: 700, color: style.accentColor, lineHeight: 1.1 },
      position: { x: MARGIN, y: cursorY, w: contentWidth, h: 68 },
      align: "left",
      maxLines: 1,
    });
    cursorY += 80;
  }

  if (content.specs.length > 0) {
    const slotW = contentWidth / Math.min(content.specs.length, 4);
    content.specs.slice(0, 4).forEach((spec, i) => {
      const iconTone = panelTextColor === "#ffffff" ? "light" : "dark";
      layers.push({
        kind: "image",
        position: { x: MARGIN + slotW * i, y: cursorY, w: 30, h: 30 },
        src: FLYER_ICONS[spec.icon][iconTone],
      });
      layers.push({
        kind: "text",
        content: spec.label,
        typography: { fontFamily: style.fontBody, fontSize: 22, fontWeight: 400, color: panelTextColor, lineHeight: 1.1 },
        position: { x: MARGIN + slotW * i + 38, y: cursorY, w: slotW - 42, h: 30 },
        align: "left",
      });
    });
    cursorY += 56;
  }

  layers.push({
    kind: "text",
    content: content.cta,
    typography: { fontFamily: style.fontBody, fontSize: 24, fontWeight: 700, color: style.accentColor, lineHeight: 1.2 },
    position: { x: MARGIN, y: cursorY, w: contentWidth, h: 34 },
    align: "left",
  });
  cursorY += 38;

  if (content.contact) {
    layers.push({
      kind: "text",
      content: content.contact,
      typography: { fontFamily: style.fontBody, fontSize: 20, fontWeight: 400, color: panelTextColor, lineHeight: 1.1 },
      position: { x: MARGIN, y: cursorY, w: contentWidth, h: 28 },
      align: "left",
    });
    cursorY += 30;
  }

  if (content.legalLine) {
    layers.push({
      kind: "text",
      content: content.legalLine,
      typography: { fontFamily: style.fontBody, fontSize: 14, fontWeight: 400, color: panelTextColor, lineHeight: 1.1 },
      position: { x: MARGIN, y: height - 36, w: contentWidth, h: 24 },
      align: "left",
    });
  }

  return {
    id: `${style.id}-${Date.now()}`,
    version: 1,
    format,
    background: { kind: "image", src: backgroundSrc },
    layers,
    safeZones: [],
    meta: { usesDefaultPalette: false, truncated: false },
  };
}
