import type { StyleConfig } from "./types";

const GEOMETRY_LOCK =
  "Keep the room itself completely faithful — same walls, same windows, same door, same floor, same camera framing, zero redraw of the actual architecture, zero added or removed objects. Extend the composition to fill the full frame. Absolutely no text, no letters, no numbers, no logos, no watermarks anywhere in the image — that gets added separately.";

/**
 * Banco de estilos — docs/PROGRESS.md 2026-12-30. Cada uno es dato (paleta,
 * tipografía, prompt de dirección de arte), nunca un archivo de código
 * repetido — `render-style.ts` los compone a todos por igual.
 *
 * `panelColor` se le pide a la IA como color EXACTO para la zona inferior —
 * nunca se infiere después, así el contraste real (pickReadableTextColor) es
 * posible. Fase 2 (docs/PROGRESS.md): arranca con 3 — uno por familia
 * (premium, limpio, audaz) — antes de sumar el resto del banco.
 */
export const STYLE_CATALOG: StyleConfig[] = [
  {
    id: "lujo-editorial-oscuro",
    label: "Lujo / Editorial Oscuro",
    segment: "lujo",
    fontHeading: "Playfair Display",
    fontBody: "Plus Jakarta Sans",
    panelColor: "#0B132B",
    accentColor: "#C9A35A",
    buildArtDirectionPrompt: (panelColor, accentColor) =>
      `Compose this real estate interior photograph into a premium, editorial real-estate poster. ${GEOMETRY_LOCK} Surround the photo with a sophisticated dark navy (${panelColor}) and near-black background treatment — add a subtle fine-grain texture and a soft vignette, with one tasteful thin line accent in warm gold (${accentColor}). Elegant, restrained, boutique-hotel mood — never gaudy. Leave the bottom third of the frame as a flat, perfectly solid ${panelColor} panel with zero texture or gradient inside it, for text to be overlaid afterward.`,
  },
  {
    id: "moderno-clean-white",
    label: "Moderno / Minimalista",
    segment: "moderno",
    fontHeading: "Plus Jakarta Sans",
    fontBody: "Plus Jakarta Sans",
    panelColor: "#FFFFFF",
    accentColor: "#2E6F5E",
    buildArtDirectionPrompt: (panelColor, accentColor) =>
      `Compose this real estate interior photograph into a clean, minimalist Scandinavian-style poster. ${GEOMETRY_LOCK} Surround the photo with generous off-white negative space, a subtle visible paper grain, and one thin hairline rule in ${accentColor} as the only decorative element — restrained, lots of breathing room, rounded-corner photo treatment. Leave the bottom third of the frame as a flat, perfectly solid ${panelColor} panel with zero texture inside it, for text to be overlaid afterward.`,
  },
  {
    id: "urbano-brutalista-soft",
    label: "Urbano / Brutalista Soft",
    segment: "urbano",
    fontHeading: "Space Grotesk",
    fontBody: "Space Grotesk",
    panelColor: "#1A1A1A",
    accentColor: "#F2C14E",
    buildArtDirectionPrompt: (panelColor, accentColor) =>
      `Compose this real estate interior photograph into a bold, high-contrast urban poster. ${GEOMETRY_LOCK} Surround and partially overlap the photo's corner with one large flat geometric shape in ${accentColor}, on a stark black background, slightly off-grid asymmetric composition — loft/studio energy, confident and graphic. Leave the bottom third of the frame as a flat, perfectly solid ${panelColor} panel with zero texture inside it, for text to be overlaid afterward.`,
  },
];
