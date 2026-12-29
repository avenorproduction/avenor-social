/**
 * Vocabulario de movimiento de cámara — docs/DESIGN_ENGINE.md § 2, traído
 * 1:1 de `avenor-ai/supabase/functions/animate-room/index.ts` (diciembre
 * 2026). El Video Producer (`src/lib/agents/video-producer.ts`) le pide al
 * LLM que elija una CLAVE de esta lista, nunca que redacte la frase en
 * inglés él mismo — así el texto que efectivamente llega a Kling es
 * siempre exacto, no una paráfrasis que varíe de corrida en corrida.
 */
export const CAMERA_MOVES: Record<string, string> = {
  "push-in": "a slow, steady push-in — the camera moves forward on a straight axis, as if walking toward the subject at an even, unhurried pace",
  "slide-left": "a smooth lateral slide to the left, the camera moving sideways on a level plane while keeping the same distance from the subject",
  "slide-right": "a smooth lateral slide to the right, the camera moving sideways on a level plane while keeping the same distance from the subject",
  "parallax-left": "a parallax dolly move to the left — the camera translates sideways while foreground elements pass through frame faster than the background, creating a strong, layered sense of depth",
  "parallax-right": "a parallax dolly move to the right — the camera translates sideways while foreground elements pass through frame faster than the background, creating a strong, layered sense of depth",
  "steadicam-walkthrough": "a steadicam-style walkthrough — the camera advances forward at an even, unhurried pace exactly as a professional steadicam rig would capture it: perfectly smooth and level, completely free of handheld shake, bounce or wobble",
  "gimbal-lateral-glide": "a gimbal-smoothed lateral glide — the camera tracks sideways at a constant height with zero vertical bounce",
  "reveal-around-doorway": "a reveal move around an obstruction — the camera starts partially blocked by a frame or edge and arcs smoothly past it, widening the view as it clears the obstruction",
  "window-approach-reveal": "an approach reveal — the camera pushes steadily toward a focal point, which grows larger and sharper in frame as the camera closes the distance",
  "vertical-tilt-ceiling-to-floor": "a slow vertical tilt — the camera pans smoothly from top to bottom, revealing the full vertical scale of the subject in one continuous tilt",
  "slow-orbit": "a slow orbital move — the camera arcs in a shallow curve around a central point, keeping that point framed while the background rotates past it",
  "pullback-reveal": "a pullback reveal — the camera retreats steadily away from a close starting point, widening the framing to reveal the full scene as it pulls back",
  "crane-jib-rise": "a crane/jib rise — the camera lifts smoothly upward while also moving forward, gaining height and forward distance simultaneously",
  "low-angle-glide": "a low-angle glide — the camera moves forward at a lowered height, emphasizing foreground materials and surface texture as it advances",
};

export type CameraMoveKey = keyof typeof CAMERA_MOVES;
