import type { Layer } from "./types";

const LOGO_BADGE_SIZE = 128;
const LOGO_SIZE = 96;
const MARGIN = 40;

/** Logo de marca arriba a la izquierda, con un respaldo blanco + sombra real para que se lea sobre cualquier fondo (foto o color). Mismo tratamiento en todas las familias que lo usan. */
export function buildLogoBadgeLayers(logoDataUri: string): Layer[] {
  return [
    {
      kind: "shape",
      shape: "rect",
      position: { x: MARGIN, y: MARGIN, w: LOGO_BADGE_SIZE, h: LOGO_BADGE_SIZE },
      fill: "rgba(255,255,255,0.92)",
      borderRadius: 24,
      shadow: { color: "rgba(0,0,0,0.25)", blur: 20, offsetX: 0, offsetY: 8 },
    },
    {
      kind: "image",
      position: { x: MARGIN + (LOGO_BADGE_SIZE - LOGO_SIZE) / 2, y: MARGIN + (LOGO_BADGE_SIZE - LOGO_SIZE) / 2, w: LOGO_SIZE, h: LOGO_SIZE },
      src: logoDataUri,
    },
  ];
}
