ALTER TABLE "tenants"
    ADD COLUMN "terminal_code" VARCHAR(10) NOT NULL DEFAULT upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
    ADD COLUMN "hide_contract_price" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "tenants_terminal_code_key" ON "tenants"("terminal_code");

ALTER TABLE "users"
    ADD COLUMN "employee_number" VARCHAR(24),
    ADD COLUMN "session_version" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "pin_lookup" TEXT;
WITH numbered AS (
    SELECT id, row_number() OVER (PARTITION BY tenant_id ORDER BY id) AS num
    FROM users WHERE role <> 'OWNER'
)
UPDATE users SET employee_number = numbered.num::text,
    badge_token = coalesce(badge_token, gen_random_uuid()::text)
FROM numbered WHERE users.id = numbered.id;
CREATE UNIQUE INDEX "users_tenant_id_employee_number_key" ON "users"("tenant_id", "employee_number");
CREATE UNIQUE INDEX "users_tenant_id_pin_lookup_key" ON "users"("tenant_id", "pin_lookup");
