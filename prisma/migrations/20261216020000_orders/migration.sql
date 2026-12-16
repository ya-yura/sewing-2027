ALTER TYPE "BundleStatus" ADD VALUE 'SPLIT';
ALTER TABLE "orders" ADD COLUMN "bundle_sequence" INTEGER NOT NULL DEFAULT 0;
UPDATE "orders" o SET "bundle_sequence" = b.last_seq
FROM (
  SELECT tenant_id, order_id, GREATEST(count(*), max(substring(bundle_code from '-([0-9]{1,9})$')::integer)) AS last_seq
  FROM bundles GROUP BY tenant_id, order_id
) b WHERE o.tenant_id = b.tenant_id AND o.id = b.order_id;
CREATE UNIQUE INDEX "bundles_tenant_id_order_id_bundle_code_key" ON "bundles"("tenant_id","order_id","bundle_code");

CREATE FUNCTION protect_order_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Снимок техкарты заказа нельзя изменять';
END;
$$;

CREATE TRIGGER orders_snapshot_immutable BEFORE UPDATE OF tech_snapshot_json ON orders
FOR EACH ROW WHEN (OLD.tech_snapshot_json IS DISTINCT FROM NEW.tech_snapshot_json)
EXECUTE FUNCTION protect_order_snapshot();

ALTER TABLE work_logs ADD CONSTRAINT work_logs_inherited_unpaid CHECK (NOT is_inherited_from_split OR total_rub = 0);

-- Сканирование и закрытие родительской пачки сериализуются на одной строке.
CREATE FUNCTION check_open_bundle() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM bundles WHERE tenant_id = NEW.tenant_id AND id = NEW.bundle_id
    AND qty_current > 0 AND status IN ('CREATED', 'IN_PROGRESS') FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Пачка закрыта или недоступна';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER work_logs_open_bundle BEFORE INSERT ON work_logs
FOR EACH ROW EXECUTE FUNCTION check_open_bundle();
