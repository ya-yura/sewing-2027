-- Метка всего подтверждения. Ранее закрытые и унаследованные операции не относятся к сканам терминала.
ALTER TABLE "work_logs" ADD COLUMN "scan_id" UUID;
CREATE INDEX "work_logs_tenant_id_scan_id_idx" ON "work_logs" ("tenant_id", "scan_id");
