-- Seed de planes — docs/PRODUCT_SPEC.md § 14 (en el spec original, ahora
-- docs/PRODUCT_SPEC.md hereda esos mismos 3 planes). Precios/límites
-- iniciales, editables desde Super Admin sin tocar código (plans.limits).

insert into plans (key, name, price_usd, limits) values
  ('essential', 'Essential', 39.00, '{
    "brands": 1, "social_accounts": 2, "posts_per_month": 12, "stories_per_month": 12, "reels_per_month": 0
  }'::jsonb),
  ('professional', 'Professional', 79.00, '{
    "brands": 1, "social_accounts": 3, "posts_per_month": 24, "stories_per_month": 30, "reels_per_month": 8
  }'::jsonb),
  ('business', 'Business', 149.00, '{
    "brands": 3, "social_accounts": 5, "posts_per_month": 40, "stories_per_month": 60, "reels_per_month": 16
  }'::jsonb);
