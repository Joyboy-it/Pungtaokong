-- CreateTable
CREATE TABLE "approval_cases" (
    "id" UUID NOT NULL,
    "record_type" TEXT NOT NULL,
    "record_id" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "round" INTEGER NOT NULL DEFAULT 1,
    "maker_id" UUID NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "requirement" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "approval_cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approval_steps" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "round" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "actor_id" UUID NOT NULL,
    "reason" TEXT,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "approval_steps_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "approval_cases_status_idx" ON "approval_cases"("status");

-- CreateIndex
CREATE UNIQUE INDEX "approval_cases_record_type_record_id_key" ON "approval_cases"("record_type", "record_id");

-- CreateIndex
CREATE INDEX "approval_steps_case_id_round_idx" ON "approval_steps"("case_id", "round");

-- AddForeignKey
ALTER TABLE "approval_steps" ADD CONSTRAINT "approval_steps_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "approval_cases"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ค่าที่อนุญาต
ALTER TABLE "approval_cases" ADD CONSTRAINT "approval_cases_values_check"
  CHECK (
    "path" IN ('A', 'B')
    AND "status" IN ('draft', 'pending_review', 'pending_approval', 'approved', 'posted', 'rejected', 'cancelled')
    AND "round" >= 1
    AND "amount" >= 0
  );

ALTER TABLE "approval_steps" ADD CONSTRAINT "approval_steps_values_check"
  CHECK (
    "action" IN ('submit', 'review', 'approve', 'sendBack', 'reject', 'cancel', 'post')
    AND "round" >= 1
  );

-- ขั้นตอนเพิ่มได้อย่างเดียว ห้ามแก้ ลบ หรือล้าง
CREATE OR REPLACE FUNCTION forbid_approval_steps_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'approval_steps is append-only';
END;
$$;

CREATE TRIGGER approval_steps_append_only
BEFORE UPDATE OR DELETE ON "approval_steps"
FOR EACH ROW EXECUTE FUNCTION forbid_approval_steps_mutation();

CREATE TRIGGER approval_steps_no_truncate
BEFORE TRUNCATE ON "approval_steps"
FOR EACH STATEMENT EXECUTE FUNCTION forbid_approval_steps_mutation();

-- เคสที่สิ้นสุดแล้ว (posted, rejected, cancelled) แก้ไม่ได้ และเคสทุกสถานะลบไม่ได้
CREATE OR REPLACE FUNCTION protect_approval_cases()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'approval_cases cannot be truncated';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'approval case % cannot be deleted', OLD.id;
  END IF;
  IF OLD.status IN ('posted', 'rejected', 'cancelled') THEN
    RAISE EXCEPTION 'approval case % is final (%)', OLD.id, OLD.status;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER approval_cases_protect
BEFORE UPDATE OR DELETE ON "approval_cases"
FOR EACH ROW EXECUTE FUNCTION protect_approval_cases();

CREATE TRIGGER approval_cases_no_truncate
BEFORE TRUNCATE ON "approval_cases"
FOR EACH STATEMENT EXECUTE FUNCTION protect_approval_cases();
