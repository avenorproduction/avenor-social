import fs from "node:fs";
import path from "node:path";
import type { FontFamily } from "./types";

// Satori necesita el buffer crudo de la fuente (no una referencia CSS) para
// medir y dibujar texto — docs/DESIGN_ENGINE.md § 1. Las 4 fuentes nuevas
// (banco de estilos, docs/PROGRESS.md 2026-12-30) son variable fonts de
// Google Fonts (licencia OFL, .ttf bajados de github.com/google/fonts) — un
// solo archivo por familia, Satori sí interpola el eje de peso real (probado
// a mano antes de asumirlo: Regular y Bold salen visualmente distintos).
const FONT_FILES: { name: FontFamily; file: string }[] = [
  { name: "Inter", file: "Inter-Regular.ttf" },
  { name: "Inter", file: "Inter-Bold.ttf" },
  { name: "Playfair Display", file: "PlayfairDisplay-Variable.ttf" },
  { name: "Plus Jakarta Sans", file: "PlusJakartaSans-Variable.ttf" },
  { name: "Space Grotesk", file: "SpaceGrotesk-Variable.ttf" },
  { name: "Syne", file: "Syne-Variable.ttf" },
];

type LoadedFont = { name: FontFamily; data: Buffer; weight: 400 | 700; style: "normal" };

let cached: LoadedFont[] | null = null;

export function loadFonts(): LoadedFont[] {
  if (cached) return cached;
  const dir = path.join(process.cwd(), "src/lib/design/fonts");
  const result: LoadedFont[] = [];
  for (const { name, file } of FONT_FILES) {
    const data = fs.readFileSync(path.join(dir, file));
    if (file.includes("Regular")) {
      result.push({ name, data, weight: 400, style: "normal" });
    } else if (file.includes("Bold")) {
      result.push({ name, data, weight: 700, style: "normal" });
    } else {
      // Variable: el mismo buffer se registra dos veces, Satori interpola el eje "wght" real.
      result.push({ name, data, weight: 400, style: "normal" });
      result.push({ name, data, weight: 700, style: "normal" });
    }
  }
  cached = result;
  return cached;
}
