import fs from "node:fs";
import path from "node:path";

// Satori necesita el buffer crudo de la fuente (no una referencia CSS) para
// medir y dibujar texto — docs/DESIGN_ENGINE.md § 1.
let cached: { name: "Inter"; data: Buffer; weight: 400 | 700; style: "normal" }[] | null = null;

export function loadFonts() {
  if (cached) return cached;
  const dir = path.join(process.cwd(), "src/lib/design/fonts");
  cached = [
    { name: "Inter" as const, data: fs.readFileSync(path.join(dir, "Inter-Regular.ttf")), weight: 400 as const, style: "normal" as const },
    { name: "Inter" as const, data: fs.readFileSync(path.join(dir, "Inter-Bold.ttf")), weight: 700 as const, style: "normal" as const },
  ];
  return cached;
}
