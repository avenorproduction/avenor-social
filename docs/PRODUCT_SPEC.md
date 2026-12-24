# Avenor Social — Product Spec

## Qué es

Avenor Social es un Community Manager autónomo impulsado por IA: un departamento de marketing digital que trabaja de forma continua para pequeñas y medianas empresas. No es un generador de posts ni un programador de contenidos — conoce la marca, investiga su mercado, define estrategia, produce piezas gráficas y de video de calidad profesional, publica, mide resultados y aprende.

**Tagline:** Your brand. Your AI marketing team. / Tu empresa necesita marketing. No más trabajo.

**Diferencial:** iniciativa propia. El usuario no pide contenido — el sistema detecta qué necesita la marca y actúa dentro de los permisos configurados (niveles de autonomía, § 6).

## Identidad de marca de Avenor (aplicada a toda la familia de productos)

Avenor ya tiene una identidad visual definida y en producción (ver `avenor-ai`, la app de video inmobiliario). Avenor Social hereda la misma identidad — es la misma marca, un producto hermano, no un re-skin genérico de IA.

**Wordmark:** "Avenor" en script/cursiva, con degradé rosa → violeta (ver logo de avenor-mobile). Avenor Social puede usar un lockup secundario "Avenor Social" (script "Avenor" + "Social" en sans-serif, peso medio, tracking amplio, todo minúscula o versalitas) al lado del wordmark principal, nunca reemplazándolo.

**Paleta — tokens de diseño:**

| Token | Valor | Uso |
|---|---|---|
| `--avenor-gradient` | `linear-gradient(135deg, #ec4899 0%, #8b5cf6 55%, #6366f1 100%)` | Wordmark, CTA primario, estados activos, acentos de marca. Uso **selectivo** — nunca como fondo de pantalla completo. |
| `--avenor-pink` | `#ec4899` | Extremo cálido del degradé, hover states puntuales |
| `--avenor-violet` | `#7c3aed` | Extremo frío del degradé, focus rings |
| `--ink-950` | `#0a0a0b` | Fondo modo oscuro |
| `--ink-900` | `#18181b` | Superficie de tarjeta, modo oscuro |
| `--ink-50` | `#fafafa` | Fondo modo claro |
| `--ink-100` | `#f4f4f5` | Superficie de tarjeta, modo claro |
| `--graphite-600` | `#52525b` | Texto secundario, bordes |
| `--graphite-900` | `#18181b` | Texto principal |

Regla de uso (del spec original, mantenida): el degradé es la firma de marca, no el lenguaje visual completo. El resto de la interfaz es blanco/negro/grafito — tarjetas limpias, tipografía clara, espaciado generoso. El degradé aparece en: el wordmark, el botón primario de cada pantalla, el indicador de "el agente está trabajando", y los estados de éxito/aprobación. No se usa en tablas, en gráficos de Analytics (esos usan la paleta categórica de `dataviz`, no el degradé de marca) ni como fondo.

**Tipografía:** sans-serif geométrica para UI (Inter o Geist — misma familia que Vercel/Linear, coherente con las referencias conceptuales del spec), el script del wordmark queda reservado exclusivamente al logo, nunca para texto de interfaz.

**Dark mode primero:** el producto se diseña dark-first (como Linear/Raycast) con light mode como alternativa igualmente pulida, no un afterthought con colores invertidos automáticamente.

**Tono de voz:** profesional, directo, sin jerga de "demo de IA" ("¡Mira lo que generé!"). El agente habla como un colega de marketing senior: "Preparé 3 piezas para la campaña de Reyes, están esperando tu aprobación en Content Studio", no "¡He creado contenido asombroso para ti! ✨".

## Alcance del MVP

Ver `docs/ROADMAP.md` para el detalle fase por fase. En una línea: un usuario puede crear cuenta, cargar su marca (o una propiedad/producto), el Director de Marketing arma una estrategia semanal, el sistema genera un post real (copy + diseño) usando la marca real del cliente, el usuario lo edita/aprueba, se programa, y el usuario ve el costo real de haberlo generado. Reel/video queda incluido en el MVP (no diferido) porque Avenor ya tiene el pipeline de video (Remotion + Kling + Nano Banana Pro) construido y probado en producción — es la pieza más diferenciada del producto y no tiene sentido lanzarlo sin ella.

## Industry Pack inicial: Real Estate

Negocio de prueba: **Capisto Bienes Raíces** (ficticio, inmobiliaria argentina — blanco/negro, acentos rojos, tipografías Montserrat/Lato). Datos de prueba claramente marcados como ficticios en el seed de desarrollo, nunca mezclados con datos reales de producción.
