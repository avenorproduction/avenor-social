import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";
import { loadFonts } from "./fonts";
import { FORMAT_DIMENSIONS, type AvenorDesignDocument, type Layer } from "./types";

// Satori → SVG → resvg-js (rasteriza) → sharp (reencode final) — decisión
// 2026-12-21 en docs/DECISIONS.md: nada de Playwright/canvas manual para el
// camino principal de renderizado por plantillas.

function layerToElement(layer: Layer) {
  const base = { left: layer.position.x, top: layer.position.y, width: layer.position.w, height: layer.position.h, position: "absolute" as const };

  if (layer.kind === "text") {
    return (
      <div
        style={{
          ...base,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: layer.align === "center" ? "center" : layer.align === "right" ? "flex-end" : "flex-start",
          textAlign: layer.align,
          fontFamily: layer.typography.fontFamily,
          fontSize: layer.typography.fontSize,
          fontWeight: layer.typography.fontWeight,
          lineHeight: layer.typography.lineHeight,
          color: layer.typography.color,
        }}
      >
        {layer.content}
      </div>
    );
  }

  if (layer.kind === "shape") {
    return (
      <div
        style={{
          ...base,
          display: "flex",
          backgroundColor: layer.fill,
          borderRadius: layer.shape === "ellipse" ? 9999 : (layer.borderRadius ?? 0),
          border: layer.stroke ? `2px solid ${layer.stroke}` : undefined,
          boxShadow: layer.shadow ? `${layer.shadow.offsetX}px ${layer.shadow.offsetY}px ${layer.shadow.blur}px ${layer.shadow.color}` : undefined,
        }}
      />
    );
  }

  if (layer.kind === "image") {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- Satori no es un DOM real, no corresponde next/image acá.
      <img src={layer.src} alt="" width={layer.position.w} height={layer.position.h} style={{ ...base, objectFit: "contain", borderRadius: layer.borderRadius ?? 0 }} />
    );
  }

  // gradient-overlay
  const stopsCss = layer.stops.map((s) => `${s.color} ${Math.round(s.offset * 100)}%`).join(", ");
  return <div style={{ ...base, display: "flex", backgroundImage: `linear-gradient(${layer.angleDeg}deg, ${stopsCss})` }} />;
}

export async function renderDesignDocument(doc: AvenorDesignDocument): Promise<{ jpeg: Buffer; width: number; height: number }> {
  const { width, height } = FORMAT_DIMENSIONS[doc.format];
  const backgroundStyle =
    doc.background.kind === "gradient"
      ? { backgroundImage: `linear-gradient(${doc.background.angleDeg}deg, ${doc.background.stops.map((s) => `${s.color} ${Math.round(s.offset * 100)}%`).join(", ")})` }
      : {};

  const tree = (
    <div
      style={{
        width,
        height,
        display: "flex",
        position: "relative",
        ...backgroundStyle,
      }}
    >
      {doc.background.kind === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element -- Satori no es un DOM real, no corresponde next/image acá.
        <img src={doc.background.src} alt="" width={width} height={height} style={{ position: "absolute", inset: 0, objectFit: "cover" }} />
      ) : null}
      {doc.layers.map((layer, i) => (
        <div key={i} style={{ position: "absolute", inset: 0, display: "flex" }}>
          {layerToElement(layer)}
        </div>
      ))}
    </div>
  );

  const svg = await satori(tree, { width, height, fonts: loadFonts() });
  const resvg = new Resvg(svg, { fitTo: { mode: "width", value: width } });
  const png = resvg.render().asPng();
  const jpeg = await sharp(png).jpeg({ quality: 90 }).toBuffer();

  return { jpeg, width, height };
}
