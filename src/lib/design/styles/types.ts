import type { FontFamily } from "../types";
import type { FlyerIconName } from "../icons";

/**
 * Contenido real del flyer — banco de estilos, docs/PROGRESS.md 2026-12-30.
 * Armado SOLO con datos reales (catálogo, BrandDNA, copy real) — cada campo
 * es opcional a propósito: si el dato no existe, esa zona del layout
 * simplemente no se dibuja, nunca se inventa (docs/PRODUCT_SPEC.md).
 */
export type FlyerContent = {
  operationBadge: { label: string; color: string } | null;
  logo: { dataUri: string } | null;
  heroPhoto: { dataUri: string } | null;
  propertyLine: string; // "Departamento 3 Ambientes — Saavedra" — armado de title + location reales, nunca inventado
  price: string | null;
  specs: { icon: FlyerIconName; label: string }[]; // solo los que existen de verdad
  cta: string;
  contact: string | null;
  legalLine: string | null;
};

/**
 * Configuración de un estilo del banco — dato, no código repetido. El mismo
 * `renderStyleDocument` arma el documento final a partir de esto + el
 * contenido real.
 */
export type StyleConfig = {
  id: string;
  label: string;
  segment: "lujo" | "moderno" | "urbano" | "calido" | "corporativo" | "objetivo";
  fontHeading: FontFamily;
  fontBody: FontFamily;
  /** Color sólido EXACTO que se le pide a la IA para la zona de texto — nunca se infiere después, así pickReadableTextColor calcula contraste real. */
  panelColor: string;
  accentColor: string;
  /** Prompt de dirección de arte — la foto real nunca se redibuja (candado de geometría), solo se compone el tratamiento alrededor. */
  buildArtDirectionPrompt: (panelColor: string, accentColor: string) => string;
};
