-- CreateTable
CREATE TABLE "documents" (
    "id" UUID NOT NULL,
    "owner_type" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "uploaded_by" UUID NOT NULL,
    "uploaded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_at" TIMESTAMPTZ(6),
    "removed_by" UUID,
    "remove_reason" TEXT,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "documents_storage_key_key" ON "documents"("storage_key");

-- CreateIndex
CREATE INDEX "documents_owner_type_owner_id_idx" ON "documents"("owner_type", "owner_id");

-- ค่าที่อนุญาต
ALTER TABLE "documents" ADD CONSTRAINT "documents_values_check"
  CHECK (
    "kind" IN ('quote', 'invoice', 'receipt', 'payment_proof', 'other')
    AND "mime" IN ('image/jpeg', 'image/png', 'application/pdf')
    AND "size" > 0
    AND ("removed_at" IS NULL OR ("removed_by" IS NOT NULL AND length(btrim(coalesce("remove_reason", ''))) > 0))
  );

-- ห้ามลบ/ล้าง และแก้ได้อย่างเดียวคือถอดออก (ตั้ง removed_*) ครั้งเดียว ห้ามแตะฟิลด์อื่น
CREATE OR REPLACE FUNCTION protect_documents()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
    RAISE EXCEPTION 'documents cannot be deleted';
  END IF;
  IF OLD.removed_at IS NOT NULL
     OR NEW.removed_at IS NULL
     OR NEW.id <> OLD.id
     OR NEW.owner_type <> OLD.owner_type
     OR NEW.owner_id <> OLD.owner_id
     OR NEW.kind <> OLD.kind
     OR NEW.file_name <> OLD.file_name
     OR NEW.mime <> OLD.mime
     OR NEW.size <> OLD.size
     OR NEW.sha256 <> OLD.sha256
     OR NEW.storage_key <> OLD.storage_key
     OR NEW.uploaded_by <> OLD.uploaded_by
     OR NEW.uploaded_at <> OLD.uploaded_at THEN
    RAISE EXCEPTION 'document % can only be marked removed once', OLD.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER documents_protect
BEFORE UPDATE OR DELETE ON "documents"
FOR EACH ROW EXECUTE FUNCTION protect_documents();

CREATE TRIGGER documents_no_truncate
BEFORE TRUNCATE ON "documents"
FOR EACH STATEMENT EXECUTE FUNCTION protect_documents();
