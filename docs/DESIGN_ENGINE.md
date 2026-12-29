# Motor de diseño gráfico y de video — Avenor Social

Este documento cubre el motor híbrido de imagen (§ 1) y, en detalle, el pipeline de video (§ 2) — que incorpora directamente el trabajo de prompt-engineering hecho esta semana en `avenor-ai` para la generación de imagen/video inmobiliario, generalizado a cualquier marca/producto.

## 1. Motor de diseño gráfico

### Formato `AvenorDesignDocument`

```ts
type AvenorDesignDocument = {
  id: string;
  version: number;
  format: "1080x1080" | "1080x1350" | "1080x1920" | "1920x1080";
  background: { kind: "color" | "gradient" | "image"; value: string | ImageRef };
  layers: Layer[];
  safeZones: Rect[]; // áreas donde no puede caer texto/logo (ej: zona de UI de Instagram en historias)
};

type Layer =
  | { kind: "text"; content: string; typography: TypographyToken; position: Rect; align: "left" | "center" | "right"; maxLines?: number }
  | { kind: "image"; src: ImageRef; position: Rect; fit: "cover" | "contain"; borderRadius?: number }
  | { kind: "shape"; shape: "rect" | "ellipse" | "line"; position: Rect; fill?: string; stroke?: string }
  | { kind: "logo"; src: ImageRef; position: Rect; minSize: { w: number; h: number } } // nunca se deforma: width/height siempre mantienen el aspect ratio original
  | { kind: "gradient-overlay"; position: Rect; stops: GradientStop[] };
```

`TypographyToken` referencia la tipografía real de la marca (la que se sube en onboarding), nunca un placeholder — si la marca no subió tipografía, se usa la tipografía de sistema de Avenor (Inter) y el documento queda marcado `usesDefaultTypography: true` para que el Quality Controller lo señale como "pendiente de marca completa", no como error.

### Render: Satori → SVG → Sharp → PNG/JPEG

Ver `docs/DECISIONS.md` por qué Satori y no Playwright/Canvas. El renderer es una función pura `render(doc: AvenorDesignDocument, brand: BrandDNA.visual): Promise<Buffer>` — determinista dado el mismo input, lo que permite cachear agresivamente (si nada cambió, no se vuelve a renderizar).

### Validaciones automáticas (antes de considerar el render "listo", no después)

- **Overflow de texto:** Satori reporta el bounding box real renderizado; si excede `maxLines`/el `Rect` asignado, se reduce tamaño de fuente en pasos controlados (nunca se trunca el texto a mitad de palabra sin avisar) o se marca para revisión si ni al tamaño mínimo entra.
- **Contraste:** se calcula el contraste real texto/fondo en el punto donde cae el texto (si el fondo es una foto, se samplea la región) contra WCAG AA; si no pasa, se agrega automáticamente un `gradient-overlay` detrás del texto en vez de fallar en seco.
- **Zonas seguras y logo:** el logo siempre respeta su `minSize` y su aspect ratio original — la capa `logo` no tiene un campo de `width`/`height` independientes, solo una escala uniforme, precisamente para que no se pueda deformar por accidente.
- **Familias de composición:** 10-15 familias versionadas (`templates/<family>/v1.tsx`) con variantes dinámicas (el mismo layout acepta 1 a 4 fotos, título corto o largo, con/sin logo) — no son 10-15 imágenes fijas, son componentes React que generan el `DesignDocument` según el contenido real que les llega.

## 2. Pipeline de video — Video Producer

Esta sección traslada directamente el trabajo hecho en `avenor-ai/supabase/functions/animate-room` (reescritura de prompts para Nano Banana Pro y Kling v3 Pro, diciembre 2026) al caso general de marca/producto. La lección central de ese trabajo aplica igual acá: **un modelo de edición/generación genérico alucina geometría si no se le da una restricción explícita y repetida** — en avenor-ai eso significaba paredes/ventanas que no se podían mover; acá significa que el logo, el producto, el empaque o la cara de una persona real no se pueden deformar ni reinterpretar.

### Modelos usados (vía fal.ai, mismo adaptador que avenor-ai)

- **Edición de imagen (stills, retoque de foto de producto):** `fal-ai/nano-banana-pro/edit`.
- **Imagen a video (reels, clips de producto):** `fal-ai/kling-video/v3/pro/image-to-video`.
- Mismo patrón operativo que avenor-ai: reintentos con backoff ante 429 (límite de requests concurrentes de la cuenta de fal.ai), `cfg_scale` alto (0.7) para priorizar fidelidad sobre creatividad libre, y **nunca** se le pasa a Kling una imagen final (`end_image_url`) — se probó en avenor-ai que eso traba el movimiento de cámara porque el modelo prioriza llegar exacto a ese frame final antes que seguir moviéndose.

### Virtual staging (amoblado virtual) — inmobiliarias

Mismo mecanismo que avenor-ai `stage-room`: `fal-ai/nano-banana-pro/edit` sobre la foto real de un ambiente, con un prompt que exige explícitamente mantener la geometría real (ventanas, paredes, ángulo de cámara) pixel-identical y solo agregar muebles/decoración — nunca "reinventa" el ambiente.

**Decisión 2026-12-29 (revisada a partir del primer video real, feedback del usuario: "se nota que es IA... sobre todo las transiciones")**: la v1 animaba la *transición* de la foto vacía a la amoblada (Kling viendo cómo "aparecen" los muebles en cámara) — un efecto vistoso pero que no existe en ningún video inmobiliario real, y era el tell de IA más obvio. Ahora el Video Producer anima directamente la imagen YA amueblada (el resultado de Nano Banana Pro) con un simple recorrido de cámara — el mismo tipo de shot que filmaría un videomaker real, sin ningún "antes". Esto también simplificó el pipeline: ya no hace falta que Claude describa el amoblado para guiar la animación (Kling ve los muebles reales en la imagen de partida), así que se sacó ese paso. Los clips de todos los ambientes se concatenan (FFmpeg) en un solo video final por propiedad — hoy con un corte seco entre ambientes, consistente con el ritmo rápido de la investigación de tendencias (abajo); si sigue sintiéndose brusco, el siguiente paso es un crossfade corto, no implementado todavía.

### Tendencias reales de video inmobiliario (investigación 2026-12-25, con fuentes — no inventado)

Como este es un producto de community management, el Video Producer tiene que guiarse por cómo se consume video inmobiliario HOY, no por una estética genérica. Resumen accionable de la investigación (fuentes abajo; la mayoría son blogs de proveedores de herramientas de video, así que las estadísticas puntuales se tratan como opinión de industria, no dato verificado — lo que sí es consistente entre fuentes independientes se toma como señal real):

- **Vertical 9:16 es el formato estándar**, no una opción — Reels/TikTok premian contenido filmado vertical. El Video Producer recorta/rellena la foto real a 9:16 antes de amoblar/animar (nunca deforma el contenido real, solo encuadra).
- **Ritmo rápido, no cinematográfico lento**: las fuentes coinciden en "acelerar el metraje para un recorrido fluido y ágil" por sobre tomas largas y contemplativas — los clips por ambiente usan duraciones cortas (Kling soporta desde 3s) en vez de los 5-10s que tendría sentido para una sola pieza de imagen estática.
- **Autenticidad por sobre producción pulida**: varias fuentes de agentes reales (no proveedores de herramientas) insisten en que un video no necesita estar sobreproducido para funcionar — lo que importa es mostrar el espacio real con claridad. Refuerza la restricción anti-alucinación ya vigente: la foto real nunca se reinterpreta, solo se le agrega movimiento y (en propiedades) amoblado real.
- **El recorrido narrado ambiente por ambiente** es el formato más directo para reemplazar una visita presencial — de ahí que el video final sea una secuencia de ambientes, no un solo plano.
- Sin voiceover ni música todavía (ElevenLabs no está configurado, mismo estado que en avenor-ai) — queda como mejora futura explícita, no simulado.

Fuentes: [LuxuryPresence — 2026 Guide to Real Estate Video Marketing](https://www.luxurypresence.com/blogs/real-estate-video-marketing), [LuxuryPresence — Where/When/How to Use Video 2026](https://www.luxurypresence.com/blogs/where-when-and-how-to-use-video-in-your-real-estate-business), [AutoReel — Vertical Video Now Default](https://www.autoreelapp.com/blog/why-vertical-video-is-now-the-default-for-real-estate-marketing-and-how-to-win-it), [HomeJab — Is Vertical Video the Future](https://homejab.com/vertical-video-is-it-the-future-of-real-estate-marketing/), [Imagen AI — Real Estate Video Editing](https://imagen-ai.com/valuable-tips/real-estate-video-editing/), [RealtyONEGroup — Video Isn't Optional Anymore](https://realtyonegroup.com/blog/video-isnt-optional-anymore-what-top-realtors-already-know).

### Estructura de prompt (la fórmula que funcionó en avenor-ai, generalizada)

1. **Movimiento de cámara primero, como oración corta e independiente.** Ponerlo después de las restricciones de contenido hace que Kling tienda a una cámara casi estática — se descubrió probando en avenor-ai.
2. **Restricción de fidelidad explícita y repetida al final** ("no alterar la geometría/el producto/el logo real, todo pixel-identical salvo lo que se pide cambiar").
3. **`negative_prompt` que refuerza las dos cosas de (1) y (2) desde el lado negativo** — cámara estática Y distorsión/alucinación, nunca solo una de las dos.

### Librería de movimientos de cámara (reutilizada 1:1 de avenor-ai, 14 movimientos con nombre)

```ts
const CAMERA_MOVES: Record<string, string> = {
  "push-in": "a slow, steady push-in — the camera moves forward on a straight axis, as if walking toward the subject at an even, unhurried pace",
  "slide-left": "a smooth lateral slide to the left, the camera moving sideways on a level plane while keeping the same distance from the subject",
  "slide-right": "a smooth lateral slide to the right, the camera moving sideways on a level plane while keeping the same distance from the subject",
  "parallax-left": "a parallax dolly move to the left — the camera translates sideways while foreground elements pass through frame faster than the background, creating a strong, layered sense of depth",
  "parallax-right": "a parallax dolly move to the right — the camera translates sideways while foreground elements pass through frame faster than the background, creating a strong, layered sense of depth",
  "steadicam-walkthrough": "a steadicam-style walkthrough — the camera advances with the subtle, organic float and micro-sway of a handheld stabilizer",
  "gimbal-lateral-glide": "a gimbal-smoothed lateral glide — the camera tracks sideways at a constant height with zero vertical bounce",
  "reveal-around-doorway": "a reveal move around an obstruction — the camera starts partially blocked by a frame or edge and arcs smoothly past it, widening the view as it clears the obstruction",
  "window-approach-reveal": "an approach reveal — the camera pushes steadily toward a focal point, which grows larger and sharper in frame as the camera closes the distance",
  "vertical-tilt-ceiling-to-floor": "a slow vertical tilt — the camera pans smoothly from top to bottom, revealing the full vertical scale of the subject in one continuous tilt",
  "slow-orbit": "a slow orbital move — the camera arcs in a shallow curve around a central point, keeping that point framed while the background rotates past it",
  "pullback-reveal": "a pullback reveal — the camera retreats steadily away from a close starting point, widening the framing to reveal the full scene as it pulls back",
  "crane-jib-rise": "a crane/jib rise — the camera lifts smoothly upward while also moving forward, gaining height and forward distance simultaneously",
  "low-angle-glide": "a low-angle glide — the camera moves forward at a lowered height, emphasizing foreground materials and surface texture as it advances",
};
```

(Fuente: `supabase/functions/animate-room/index.ts` en `avenor-ai`, diciembre 2026 — ahí estos nombres describen movimiento de cámara dentro de un ambiente; acá describen movimiento alrededor de un producto/escena de marca. El texto de cada uno es independiente del dominio, por eso se traslada sin cambios.)

### Vocabulario de luz y material (de dónde sale y cómo se usa)

Además del trabajo propio en avenor-ai, se revisó el skill de Claude Code `seedance-real-estate` (instalado esta semana, documentación de Higgsfield/Seedance) como referencia de vocabulario de cinematografía — **no se usa su prosa de marketing ("vende sueños", "$50M penthouse") ni se integra Higgsfield como proveedor** (ver `avenor-ai`, decisión ya tomada de no sumar un proveedor de video redundante con fal.ai). Lo que sí se rescata, como conocimiento de oficio aplicable a cualquier modelo de video:

- **Movimientos con nombre propio** en vez de "muévase la cámara": steadicam walkthrough, gimbal glide, reveal, pullback, orbit, crane — ya incorporados arriba.
- **Luz por hora del día como variable deliberada, no accidental:** golden hour (cálida, favorece producto/alimentos/piel), blue hour/twilight (sofisticado, para marca premium o nocturna), luz de mediodía (clínica, limpia — buena para mostrar funcionalidad/detalle técnico de un producto).
- **Textura de material como protagonista en los close-ups** (veta de madera, grano de tela, superficie metálica) — se traduce directo al prompt de Nano Banana Pro para fotos de producto: "render material con textura real — no una superficie plástica genérica".

### Restricción anti-alucinación — la regla que no se negocia

Cada prompt de Video Producer, sea cual sea el pack/industria, debe incluir una variante de:

> "Treat the input photo as a locked background plate for everything that is not the explicitly requested change: the product's real shape, proportions, logo, label text and color must remain pixel-identical — zero redraw, zero reinterpretation."

Esto es el mismo mecanismo que protege la geometría de una propiedad en avenor-ai, aplicado ahora a lo que una marca necesita proteger: la forma real de su producto, el texto real de su logo, la cara real de la persona en una foto de testimonio. El QC determinista (`docs/AI_AGENTS.md` § 5) no puede verificar esto automáticamente todavía (requeriría comparación de geometría imagen a imagen, fuera de alcance del MVP) — por ahora es una restricción de prompt reforzada, con revisión humana obligatoria en Nivel 1 y 2 de autonomía, y ver `docs/ROADMAP.md` para cuándo se evalúa automatizar la verificación.
