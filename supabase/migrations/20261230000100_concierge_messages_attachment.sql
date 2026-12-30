-- Bug real encontrado en uso (2026-12-30): la referencia a una foto
-- adjuntada solo vivía en el turno exacto en que se subía — al persistirse
-- el mensaje sin esa referencia, un pedido de generar el post en un turno
-- POSTERIOR ("subí la foto" → "dale, generalo") perdía la foto por completo.
-- Se guarda estructurado (no en el texto visible) para poder reconstruir la
-- nota al modelo en cualquier turno futuro, sin ensuciar lo que ve el usuario.
alter table concierge_messages add column attachment_id uuid references chat_attachments(id);
