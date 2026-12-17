CREATE UNIQUE INDEX clients_tg_chat_id_key ON clients(tg_chat_id);
ALTER TABLE bundles ADD COLUMN packed_at TIMESTAMPTZ(3);
UPDATE bundles b SET packed_at = (
  SELECT max(k.updated_at) FROM kiz_pool k
  WHERE k.tenant_id=b.tenant_id AND k.bundle_id=b.id AND k.status='VERIFIED'
) WHERE b.status='PACKED';

CREATE TABLE client_notices (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL,
  client_id UUID NOT NULL,
  event TEXT NOT NULL,
  source_id UUID NOT NULL,
  binding TEXT NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  processed_at TIMESTAMPTZ(3),
  FOREIGN KEY (tenant_id,client_id) REFERENCES clients(tenant_id,id) ON DELETE CASCADE ON UPDATE RESTRICT
);
CREATE UNIQUE INDEX client_notices_tenant_id_source_id_event_key ON client_notices(tenant_id,source_id,event);
CREATE INDEX client_notices_tenant_id_processed_at_created_at_idx ON client_notices(tenant_id,processed_at,created_at);
