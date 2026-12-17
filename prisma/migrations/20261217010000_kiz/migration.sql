-- GTIN появляется в пуле до выбора варианта из матрицы заказа.
ALTER TABLE order_gtin_maps
  ALTER COLUMN color DROP NOT NULL,
  ALTER COLUMN size DROP NOT NULL,
  ADD CONSTRAINT order_gtin_pair CHECK ((color IS NULL) = (size IS NULL));
