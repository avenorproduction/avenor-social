# Integraciones externas — Avenor Social

## Matriz de capacidades por plataforma (se completa a medida que se implementa cada adaptador)

| Plataforma | Publicar post | Publicar historia | Publicar reel/video | Programar | Métricas | Estado MVP |
|---|---|---|---|---|---|---|
| Instagram (Meta Graph API) | Sí | Sí | Sí | Sí | Sí | Prioridad 1 |
| Facebook (Meta Graph API) | Sí | Sí | Sí | Sí | Sí | Prioridad 1 |
| LinkedIn | Sí | No (no tiene historias) | Sí | Sí | Limitado | Fase 2 |
| TikTok | Sí (video) | — | Sí | Sí | Sí | Fase 2 |
| YouTube (Shorts) | — | — | Sí | Sí | Sí | Fase 2 |

No se asume soporte parejo entre plataformas — cada adaptador declara explícitamente qué `content_item.kind` puede publicar, y la UI oculta/deshabilita lo que esa cuenta conectada no soporta en vez de fallar en el intento.

## Adaptador simulado

Hasta tener la app de Meta aprobada para los permisos de publicación en producción (revisión de Meta puede tardar semanas), el adaptador de Instagram/Facebook corre en modo `sandbox`: genera el mismo `publication_attempts` y respeta el mismo contrato, pero contra el entorno de test de Meta (o, si no hay ni eso disponible, queda marcado `status: "pending_integration"` en la UI con un badge explícito "Integración en proceso de aprobación — esto no se publicó de verdad"). Nunca se le muestra al usuario un post como "publicado" sin una confirmación real de la API.

## OAuth y tokens

- Flujo OAuth estándar de Meta (Facebook Login for Business) para conectar `social_accounts`.
- Tokens de larga duración (`long-lived token`) renovados proactivamente antes de expirar (Meta: ~60 días), un job del worker revisa expiración próxima y notifica/renueva.
- Revocación: si Meta devuelve un error de token inválido, `social_accounts.status` pasa a `expired` inmediatamente y se notifica al usuario — nunca se reintenta publicar contra un token muerto en loop.

## Webhooks

- Webhook de Meta para comentarios/mensajes (insumo del futuro agente de atención, fuera del MVP) y para cambios de estado de cuenta.
- Verificación de firma obligatoria (comparación en tiempo constante) antes de procesar cualquier payload.

## Proveedores de IA (vía AI Gateway, ver `ARCHITECTURE.md`)

- Anthropic (Claude) — modelo por defecto para razonamiento/copy/Director.
- OpenAI, Gemini — adaptadores disponibles desde el día uno aunque no sean el default, para que cambiar de proveedor sea configuración y no desarrollo.
- fal.ai — Nano Banana Pro (edición de imagen) y Kling v3 Pro (imagen a video), mismo proveedor y modelos que ya están en producción en `avenor-ai`.
- ElevenLabs — locución para reels (mismo patrón que `generate-voice` de avenor-ai: duración real calculada de la locución, no un valor fijo).

## Proveedor de pagos

No se integra cobro real antes de evaluar, con el usuario, qué proveedor es compatible con su jurisdicción (ver `docs/COST_MODEL.md` y la conversación ya tenida sobre Mercado Pago/cuenta de negocio para avenor-ai — el mismo tipo de decisión aplica acá y puede o no ser el mismo proveedor). **No se activan cobros en producción durante el desarrollo**, por instrucción explícita del spec.
