// Contraste real WCAG entre texto y fondo — docs/DESIGN_ENGINE.md § 1
// "Validaciones automáticas". Hoy el fondo siempre es un gradiente de dos
// colores sólidos (no hay fotos todavía), así que alcanza con calcular la
// luminancia relativa de esos dos colores — cuando exista fondo tipo "image"
// esto necesita samplear la región real en vez de un color conocido.
function hexToRgb(hex: string): [number, number, number] {
  const m = hex.replace("#", "");
  return [parseInt(m.slice(0, 2), 16), parseInt(m.slice(2, 4), 16), parseInt(m.slice(4, 6), 16)];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const lA = relativeLuminance(hexToRgb(hexA));
  const lB = relativeLuminance(hexToRgb(hexB));
  const [lighter, darker] = lA > lB ? [lA, lB] : [lB, lA];
  return (lighter + 0.05) / (darker + 0.05);
}

const WCAG_AA_LARGE_TEXT = 3; // headlines de diseño son siempre texto grande (>=24px bold o >=18.66px) — WCAG AA large text

/** Elige blanco o casi-negro, el que de verdad pasa AA contra el fondo dado — nunca asume que blanco siempre funciona. */
export function pickReadableTextColor(backgroundHexes: string[]): "#ffffff" | "#0a0a0b" {
  const avgContrastWhite = backgroundHexes.reduce((sum, bg) => sum + contrastRatio("#ffffff", bg), 0) / backgroundHexes.length;
  const avgContrastDark = backgroundHexes.reduce((sum, bg) => sum + contrastRatio("#0a0a0b", bg), 0) / backgroundHexes.length;
  if (avgContrastWhite >= WCAG_AA_LARGE_TEXT && avgContrastWhite >= avgContrastDark) return "#ffffff";
  if (avgContrastDark >= WCAG_AA_LARGE_TEXT) return "#0a0a0b";
  // Ninguno llega a AA (gradiente de marca muy claro/medio) — el más alto de los dos es lo mejor disponible.
  return avgContrastWhite >= avgContrastDark ? "#ffffff" : "#0a0a0b";
}
