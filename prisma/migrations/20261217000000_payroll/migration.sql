ALTER TABLE tenants ADD COLUMN payroll_revision INTEGER NOT NULL DEFAULT 0;
CREATE INDEX work_logs_tenant_id_scanned_at_idx ON work_logs(tenant_id, scanned_at);
CREATE INDEX payroll_adjustments_tenant_id_period_date_idx ON payroll_adjustments(tenant_id, period_date);
ALTER TABLE payroll_periods ADD CONSTRAINT payroll_dates_ordered CHECK (start_date <= end_date);

-- Начисления одного цеха совместимы между собой. Закрытие ждёт всех начатых
-- записей и меняет версию строки, чтобы устаревший снимок не обошёл запрет.
CREATE FUNCTION protect_payroll_period() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.status = 'CLOSED' THEN
    RAISE EXCEPTION 'Расчётный период закрыт';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF NEW.status = 'CLOSED' THEN
    UPDATE tenants SET payroll_revision = payroll_revision + 1 WHERE id = NEW.tenant_id;
    IF EXISTS (SELECT 1 FROM payroll_periods
      WHERE tenant_id = NEW.tenant_id AND status = 'CLOSED'
        AND start_date <= NEW.end_date AND end_date >= NEW.start_date) THEN
      RAISE EXCEPTION 'Расчётный период закрыт';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION guard_payroll_entries() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  shop UUID;
  before_day DATE;
  after_day DATE;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.tenant_id <> OLD.tenant_id THEN
    RAISE EXCEPTION 'Изменять цех запрещено';
  END IF;
  shop := CASE WHEN TG_OP = 'DELETE' THEN OLD.tenant_id ELSE NEW.tenant_id END;
  PERFORM 1 FROM tenants WHERE id = shop FOR SHARE;
  IF TG_TABLE_NAME = 'work_logs' THEN
    IF TG_OP <> 'INSERT' THEN before_day := (OLD.scanned_at AT TIME ZONE 'Europe/Moscow')::date; END IF;
    IF TG_OP <> 'DELETE' THEN after_day := (NEW.scanned_at AT TIME ZONE 'Europe/Moscow')::date; END IF;
  ELSE
    IF TG_OP <> 'INSERT' THEN before_day := OLD.period_date; END IF;
    IF TG_OP <> 'DELETE' THEN after_day := NEW.period_date; END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM payroll_periods WHERE tenant_id = shop AND status = 'CLOSED'
    AND (before_day BETWEEN start_date AND end_date OR after_day BETWEEN start_date AND end_date)) THEN
    RAISE EXCEPTION 'Расчётный период закрыт';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER payroll_period_guard BEFORE INSERT OR UPDATE OR DELETE ON payroll_periods
FOR EACH ROW EXECUTE FUNCTION protect_payroll_period();
CREATE TRIGGER payroll_adjustment_guard BEFORE INSERT OR UPDATE OR DELETE ON payroll_adjustments
FOR EACH ROW EXECUTE FUNCTION guard_payroll_entries();
CREATE TRIGGER payroll_work_guard BEFORE INSERT OR UPDATE OR DELETE ON work_logs
FOR EACH ROW EXECUTE FUNCTION guard_payroll_entries();
