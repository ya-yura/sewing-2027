-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "PlanTier" AS ENUM ('START', 'PRO', 'FACTORY');

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('OWNER', 'TECHNOLOGIST', 'CUTTER', 'SEAMSTRESS', 'PACKER_QC');

-- CreateEnum
CREATE TYPE "FabricUnit" AS ENUM ('M', 'KG');

-- CreateEnum
CREATE TYPE "FabricRollStatus" AS ENUM ('IN_STOCK', 'PARTIAL', 'DEPLETED', 'RETURNED');

-- CreateEnum
CREATE TYPE "FabricMovementType" AS ENUM ('RECEIPT', 'CUT', 'RETURN_REST', 'WASTE_NORM', 'WASTE_OVER', 'DEFECT', 'RETURN_CLIENT');

-- CreateEnum
CREATE TYPE "OperationStage" AS ENUM ('SEWING', 'FINISHING', 'QC', 'PACKING');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('DRAFT', 'IN_CUTTING', 'IN_SEWING', 'IN_PACKING', 'COMPLETED', 'SHIPPED');

-- CreateEnum
CREATE TYPE "BundleStatus" AS ENUM ('CREATED', 'IN_PROGRESS', 'QC_PASSED', 'PACKED', 'WRITTEN_OFF');

-- CreateEnum
CREATE TYPE "PayrollAdjustmentType" AS ENUM ('DEFECT', 'BONUS', 'HOURLY', 'ADVANCE');

-- CreateEnum
CREATE TYPE "PayrollPeriodStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "KizStatus" AS ENUM ('FREE', 'PRINTED', 'VERIFIED', 'DAMAGED');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('UNPAID', 'PAID', 'CANCELLED');

-- CreateTable
CREATE TABLE "tenants" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "inn" VARCHAR(10) NOT NULL,
    "kpp" VARCHAR(9),
    "legal_address" TEXT,
    "plan_tier" "PlanTier" NOT NULL DEFAULT 'START',
    "subscription_until" TIMESTAMPTZ(3),
    "settings_json" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "email" TEXT,
    "password_hash" TEXT,
    "pin_hash" TEXT,
    "badge_token" TEXT,
    "hourly_or_base_rate" DECIMAL(12,2),
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clients" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "inn" VARCHAR(10),
    "contact_name" TEXT,
    "contact_phone" TEXT,
    "tg_chat_id" BIGINT,
    "portal_token" TEXT NOT NULL,

    CONSTRAINT "clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "m15_receipts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "doc_number" TEXT NOT NULL,
    "doc_date" DATE NOT NULL,
    "contract_ref" TEXT,
    "notes" TEXT,

    CONSTRAINT "m15_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fabric_rolls" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "m15_receipt_id" UUID NOT NULL,
    "material_name" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "lot_number" TEXT,
    "unit" "FabricUnit" NOT NULL,
    "qty_doc" DECIMAL(12,3) NOT NULL,
    "qty_fact" DECIMAL(12,3) NOT NULL,
    "qty_remaining" DECIMAL(12,3) NOT NULL,
    "width_cm" DECIMAL(12,2),
    "status" "FabricRollStatus" NOT NULL DEFAULT 'IN_STOCK',

    CONSTRAINT "fabric_rolls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fabric_movements" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "fabric_roll_id" UUID NOT NULL,
    "order_id" UUID,
    "cut_batch_id" UUID,
    "movement_type" "FabricMovementType" NOT NULL,
    "qty" DECIMAL(12,3) NOT NULL,
    "photo_url" TEXT,
    "notes" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fabric_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "models" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "sku_internal" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sizes_json" JSONB NOT NULL,
    "colors_json" JSONB NOT NULL,
    "photo_url" TEXT,
    "consumption_norms_json" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "models_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tech_operations" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "model_id" UUID NOT NULL,
    "seq_order" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "equipment" TEXT,
    "rate_rub" DECIMAL(12,2) NOT NULL,
    "norm_seconds" INTEGER,
    "is_required" BOOLEAN NOT NULL DEFAULT true,
    "stage" "OperationStage" NOT NULL,

    CONSTRAINT "tech_operations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "model_id" UUID NOT NULL,
    "order_number" TEXT NOT NULL,
    "deadline_at" TIMESTAMPTZ(3) NOT NULL,
    "contract_price_unit" DECIMAL(12,2) NOT NULL,
    "matrix_json" JSONB NOT NULL,
    "tech_snapshot_json" JSONB NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'DRAFT',

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cut_batches" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "cutter_id" UUID NOT NULL,
    "cut_date" DATE NOT NULL,
    "total_units_cut" INTEGER NOT NULL,
    "matrix_fact_json" JSONB NOT NULL,

    CONSTRAINT "cut_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bundles" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "cut_batch_id" UUID NOT NULL,
    "parent_bundle_id" UUID,
    "bundle_code" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "size" TEXT NOT NULL,
    "qty_initial" INTEGER NOT NULL,
    "qty_current" INTEGER NOT NULL,
    "qr_token" TEXT NOT NULL,
    "status" "BundleStatus" NOT NULL DEFAULT 'CREATED',

    CONSTRAINT "bundles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_logs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "bundle_id" UUID NOT NULL,
    "operation_key" TEXT NOT NULL,
    "operation_name" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "qty_units" INTEGER NOT NULL,
    "rate_rub" DECIMAL(12,2) NOT NULL,
    "total_rub" DECIMAL(12,2) NOT NULL,
    "is_inherited_from_split" BOOLEAN NOT NULL DEFAULT false,
    "scanned_at" TIMESTAMPTZ(3) NOT NULL,
    "synced_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "client_event_id" TEXT NOT NULL,

    CONSTRAINT "work_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_adjustments" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "bundle_id" UUID,
    "type" "PayrollAdjustmentType" NOT NULL,
    "amount_rub" DECIMAL(12,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "period_date" DATE NOT NULL,
    "created_by_id" UUID NOT NULL,

    CONSTRAINT "payroll_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_periods" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "status" "PayrollPeriodStatus" NOT NULL DEFAULT 'OPEN',
    "closed_at" TIMESTAMPTZ(3),
    "closed_by_id" UUID,

    CONSTRAINT "payroll_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_gtin_maps" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "color" TEXT NOT NULL,
    "size" TEXT NOT NULL,
    "gtin14" VARCHAR(14) NOT NULL,
    "mp_barcode" TEXT,

    CONSTRAINT "order_gtin_maps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kiz_pool" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "gtin14" VARCHAR(14) NOT NULL,
    "kiz_ci" TEXT NOT NULL,
    "kiz_full_raw" TEXT NOT NULL,
    "bundle_id" UUID,
    "box_code" TEXT,
    "status" "KizStatus" NOT NULL DEFAULT 'FREE',
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "kiz_pool_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices_saas" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "invoice_number" TEXT NOT NULL,
    "plan_tier" "PlanTier" NOT NULL,
    "period_months" INTEGER NOT NULL,
    "amount_rub" DECIMAL(12,2) NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'UNPAID',
    "bank_doc_id" TEXT,
    "paid_at" TIMESTAMPTZ(3),
    "pdf_url" TEXT,

    CONSTRAINT "invoices_saas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "actor_user_id" UUID,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT,
    "diff_json" JSONB,
    "ip_addr" INET,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tenants_inn_idx" ON "tenants"("inn");

-- CreateIndex
CREATE INDEX "users_tenant_id_role_is_active_idx" ON "users"("tenant_id", "role", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "users_tenant_id_id_key" ON "users"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "users_tenant_id_badge_token_key" ON "users"("tenant_id", "badge_token");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "clients_tenant_id_name_idx" ON "clients"("tenant_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "clients_tenant_id_id_key" ON "clients"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "clients_portal_token_key" ON "clients"("portal_token");

-- CreateIndex
CREATE INDEX "m15_receipts_tenant_id_client_id_doc_date_idx" ON "m15_receipts"("tenant_id", "client_id", "doc_date");

-- CreateIndex
CREATE UNIQUE INDEX "m15_receipts_tenant_id_client_id_id_key" ON "m15_receipts"("tenant_id", "client_id", "id");

-- CreateIndex
CREATE INDEX "fabric_rolls_tenant_id_client_id_status_idx" ON "fabric_rolls"("tenant_id", "client_id", "status");

-- CreateIndex
CREATE INDEX "fabric_rolls_tenant_id_client_id_m15_receipt_id_idx" ON "fabric_rolls"("tenant_id", "client_id", "m15_receipt_id");

-- CreateIndex
CREATE UNIQUE INDEX "fabric_rolls_tenant_id_id_key" ON "fabric_rolls"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "fabric_movements_tenant_id_fabric_roll_id_created_at_idx" ON "fabric_movements"("tenant_id", "fabric_roll_id", "created_at");

-- CreateIndex
CREATE INDEX "fabric_movements_tenant_id_order_id_cut_batch_id_idx" ON "fabric_movements"("tenant_id", "order_id", "cut_batch_id");

-- CreateIndex
CREATE UNIQUE INDEX "models_tenant_id_id_key" ON "models"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "models_tenant_id_sku_internal_key" ON "models"("tenant_id", "sku_internal");

-- CreateIndex
CREATE UNIQUE INDEX "models_tenant_id_client_id_id_key" ON "models"("tenant_id", "client_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "tech_operations_tenant_id_model_id_seq_order_key" ON "tech_operations"("tenant_id", "model_id", "seq_order");

-- CreateIndex
CREATE INDEX "orders_tenant_id_status_deadline_at_idx" ON "orders"("tenant_id", "status", "deadline_at");

-- CreateIndex
CREATE INDEX "orders_tenant_id_client_id_model_id_idx" ON "orders"("tenant_id", "client_id", "model_id");

-- CreateIndex
CREATE UNIQUE INDEX "orders_tenant_id_id_key" ON "orders"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "orders_tenant_id_order_number_key" ON "orders"("tenant_id", "order_number");

-- CreateIndex
CREATE INDEX "cut_batches_tenant_id_order_id_cut_date_idx" ON "cut_batches"("tenant_id", "order_id", "cut_date");

-- CreateIndex
CREATE UNIQUE INDEX "cut_batches_tenant_id_order_id_id_key" ON "cut_batches"("tenant_id", "order_id", "id");

-- CreateIndex
CREATE INDEX "bundles_tenant_id_order_id_cut_batch_id_idx" ON "bundles"("tenant_id", "order_id", "cut_batch_id");

-- CreateIndex
CREATE INDEX "bundles_tenant_id_order_id_parent_bundle_id_idx" ON "bundles"("tenant_id", "order_id", "parent_bundle_id");

-- CreateIndex
CREATE UNIQUE INDEX "bundles_tenant_id_id_key" ON "bundles"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "bundles_qr_token_key" ON "bundles"("qr_token");

-- CreateIndex
CREATE UNIQUE INDEX "bundles_tenant_id_order_id_id_key" ON "bundles"("tenant_id", "order_id", "id");

-- CreateIndex
CREATE INDEX "work_logs_tenant_id_user_id_scanned_at_idx" ON "work_logs"("tenant_id", "user_id", "scanned_at");

-- CreateIndex
CREATE UNIQUE INDEX "work_logs_tenant_id_bundle_id_operation_key_key" ON "work_logs"("tenant_id", "bundle_id", "operation_key");

-- CreateIndex
CREATE UNIQUE INDEX "work_logs_client_event_id_key" ON "work_logs"("client_event_id");

-- CreateIndex
CREATE INDEX "payroll_adjustments_tenant_id_user_id_period_date_idx" ON "payroll_adjustments"("tenant_id", "user_id", "period_date");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_periods_tenant_id_start_date_end_date_key" ON "payroll_periods"("tenant_id", "start_date", "end_date");

-- CreateIndex
CREATE UNIQUE INDEX "order_gtin_maps_tenant_id_order_id_gtin14_key" ON "order_gtin_maps"("tenant_id", "order_id", "gtin14");

-- CreateIndex
CREATE INDEX "kiz_pool_tenant_id_order_id_gtin14_status_idx" ON "kiz_pool"("tenant_id", "order_id", "gtin14", "status");

-- CreateIndex
CREATE INDEX "kiz_pool_tenant_id_order_id_bundle_id_idx" ON "kiz_pool"("tenant_id", "order_id", "bundle_id");

-- CreateIndex
CREATE UNIQUE INDEX "kiz_pool_tenant_id_kiz_ci_key" ON "kiz_pool"("tenant_id", "kiz_ci");

-- CreateIndex
CREATE INDEX "invoices_saas_tenant_id_status_idx" ON "invoices_saas"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_saas_invoice_number_key" ON "invoices_saas"("invoice_number");

-- CreateIndex
CREATE INDEX "audit_logs_tenant_id_entity_type_entity_id_created_at_idx" ON "audit_logs"("tenant_id", "entity_type", "entity_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_tenant_id_created_at_idx" ON "audit_logs"("tenant_id", "created_at");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "clients" ADD CONSTRAINT "clients_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "m15_receipts" ADD CONSTRAINT "m15_receipts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "m15_receipts" ADD CONSTRAINT "m15_receipts_tenant_id_client_id_fkey" FOREIGN KEY ("tenant_id", "client_id") REFERENCES "clients"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "fabric_rolls" ADD CONSTRAINT "fabric_rolls_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "fabric_rolls" ADD CONSTRAINT "fabric_rolls_tenant_id_client_id_fkey" FOREIGN KEY ("tenant_id", "client_id") REFERENCES "clients"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "fabric_rolls" ADD CONSTRAINT "fabric_rolls_tenant_id_client_id_m15_receipt_id_fkey" FOREIGN KEY ("tenant_id", "client_id", "m15_receipt_id") REFERENCES "m15_receipts"("tenant_id", "client_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "fabric_movements" ADD CONSTRAINT "fabric_movements_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "fabric_movements" ADD CONSTRAINT "fabric_movements_tenant_id_fabric_roll_id_fkey" FOREIGN KEY ("tenant_id", "fabric_roll_id") REFERENCES "fabric_rolls"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "fabric_movements" ADD CONSTRAINT "fabric_movements_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "fabric_movements" ADD CONSTRAINT "fabric_movements_tenant_id_order_id_cut_batch_id_fkey" FOREIGN KEY ("tenant_id", "order_id", "cut_batch_id") REFERENCES "cut_batches"("tenant_id", "order_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "fabric_movements" ADD CONSTRAINT "fabric_movements_tenant_id_created_by_id_fkey" FOREIGN KEY ("tenant_id", "created_by_id") REFERENCES "users"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "models" ADD CONSTRAINT "models_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "models" ADD CONSTRAINT "models_tenant_id_client_id_fkey" FOREIGN KEY ("tenant_id", "client_id") REFERENCES "clients"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "tech_operations" ADD CONSTRAINT "tech_operations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "tech_operations" ADD CONSTRAINT "tech_operations_tenant_id_model_id_fkey" FOREIGN KEY ("tenant_id", "model_id") REFERENCES "models"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_id_client_id_fkey" FOREIGN KEY ("tenant_id", "client_id") REFERENCES "clients"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_tenant_id_client_id_model_id_fkey" FOREIGN KEY ("tenant_id", "client_id", "model_id") REFERENCES "models"("tenant_id", "client_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cut_batches" ADD CONSTRAINT "cut_batches_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cut_batches" ADD CONSTRAINT "cut_batches_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "cut_batches" ADD CONSTRAINT "cut_batches_tenant_id_cutter_id_fkey" FOREIGN KEY ("tenant_id", "cutter_id") REFERENCES "users"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "bundles" ADD CONSTRAINT "bundles_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "bundles" ADD CONSTRAINT "bundles_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "bundles" ADD CONSTRAINT "bundles_tenant_id_order_id_cut_batch_id_fkey" FOREIGN KEY ("tenant_id", "order_id", "cut_batch_id") REFERENCES "cut_batches"("tenant_id", "order_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "bundles" ADD CONSTRAINT "bundles_tenant_id_order_id_parent_bundle_id_fkey" FOREIGN KEY ("tenant_id", "order_id", "parent_bundle_id") REFERENCES "bundles"("tenant_id", "order_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_tenant_id_bundle_id_fkey" FOREIGN KEY ("tenant_id", "bundle_id") REFERENCES "bundles"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_tenant_id_user_id_fkey" FOREIGN KEY ("tenant_id", "user_id") REFERENCES "users"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "payroll_adjustments" ADD CONSTRAINT "payroll_adjustments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "payroll_adjustments" ADD CONSTRAINT "payroll_adjustments_tenant_id_user_id_fkey" FOREIGN KEY ("tenant_id", "user_id") REFERENCES "users"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "payroll_adjustments" ADD CONSTRAINT "payroll_adjustments_tenant_id_created_by_id_fkey" FOREIGN KEY ("tenant_id", "created_by_id") REFERENCES "users"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "payroll_adjustments" ADD CONSTRAINT "payroll_adjustments_tenant_id_bundle_id_fkey" FOREIGN KEY ("tenant_id", "bundle_id") REFERENCES "bundles"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "payroll_periods" ADD CONSTRAINT "payroll_periods_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "payroll_periods" ADD CONSTRAINT "payroll_periods_tenant_id_closed_by_id_fkey" FOREIGN KEY ("tenant_id", "closed_by_id") REFERENCES "users"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "order_gtin_maps" ADD CONSTRAINT "order_gtin_maps_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "order_gtin_maps" ADD CONSTRAINT "order_gtin_maps_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "kiz_pool" ADD CONSTRAINT "kiz_pool_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "kiz_pool" ADD CONSTRAINT "kiz_pool_tenant_id_order_id_fkey" FOREIGN KEY ("tenant_id", "order_id") REFERENCES "orders"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "kiz_pool" ADD CONSTRAINT "kiz_pool_tenant_id_order_id_gtin14_fkey" FOREIGN KEY ("tenant_id", "order_id", "gtin14") REFERENCES "order_gtin_maps"("tenant_id", "order_id", "gtin14") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "kiz_pool" ADD CONSTRAINT "kiz_pool_tenant_id_order_id_bundle_id_fkey" FOREIGN KEY ("tenant_id", "order_id", "bundle_id") REFERENCES "bundles"("tenant_id", "order_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "invoices_saas" ADD CONSTRAINT "invoices_saas_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_tenant_id_actor_user_id_fkey" FOREIGN KEY ("tenant_id", "actor_user_id") REFERENCES "users"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Ограничения предметной области, не представимые в схеме Prisma.
ALTER TABLE "fabric_rolls" ADD CONSTRAINT "fabric_rolls_remaining_nonnegative" CHECK (qty_remaining >= 0);
ALTER TABLE "tech_operations" ADD CONSTRAINT "tech_operations_rate_nonnegative" CHECK (rate_rub >= 0);
ALTER TABLE "bundles" ADD CONSTRAINT "bundles_current_nonnegative" CHECK (qty_current >= 0);

-- Без заказа составной внешний ключ партии с NULL пропустил бы проверку.
ALTER TABLE "fabric_movements" ADD CONSTRAINT "fabric_movements_batch_requires_order"
    CHECK (cut_batch_id IS NULL OR order_id IS NOT NULL);

CREATE FUNCTION reject_fabric_movement_changes() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Журнал движений ткани допускает только добавление записей';
END;
$$;

CREATE TRIGGER fabric_movements_append_only
    BEFORE UPDATE OR DELETE OR TRUNCATE ON "fabric_movements"
    FOR EACH STATEMENT EXECUTE FUNCTION reject_fabric_movement_changes();
