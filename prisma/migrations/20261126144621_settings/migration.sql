-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "parent_id" UUID,
    "account_id" UUID NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approval_limit_versions" (
    "id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL,
    "created_by" UUID NOT NULL,
    "reason" TEXT NOT NULL,

    CONSTRAINT "approval_limit_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approval_limits" (
    "id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "min_amount" DECIMAL(18,2) NOT NULL,
    "max_amount" DECIMAL(18,2),
    "min_tier" INTEGER NOT NULL,
    "required_approvals" INTEGER NOT NULL,

    CONSTRAINT "approval_limits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "categories_kind_idx" ON "categories"("kind");

-- CreateIndex
CREATE INDEX "categories_parent_id_idx" ON "categories"("parent_id");

-- CreateIndex
CREATE UNIQUE INDEX "approval_limit_versions_version_key" ON "approval_limit_versions"("version");

-- CreateIndex
CREATE INDEX "approval_limits_version_id_idx" ON "approval_limits"("version_id");

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "approval_limits" ADD CONSTRAINT "approval_limits_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "approval_limit_versions"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ชนิดหมวด
ALTER TABLE "categories" ADD CONSTRAINT "categories_kind_check"
  CHECK ("kind" IN ('income', 'expense'));

-- ช่วงวงเงินและเงื่อนไขอนุมัติต้องอยู่ในค่าที่ถูกต้อง
ALTER TABLE "approval_limits" ADD CONSTRAINT "approval_limits_range_check"
  CHECK ("min_amount" >= 0 AND ("max_amount" IS NULL OR "max_amount" >= "min_amount"));

ALTER TABLE "approval_limits" ADD CONSTRAINT "approval_limits_tier_check"
  CHECK ("min_tier" >= 0 AND "required_approvals" >= 1);

-- ห้ามแก้หรือลบวงเงินอนุมัติที่เคยบันทึก การเปลี่ยนวงเงินทำโดยสร้างเวอร์ชันใหม่
CREATE OR REPLACE FUNCTION forbid_row_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION '% is immutable: create a new version instead', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER approval_limit_versions_immutable
BEFORE UPDATE OR DELETE ON "approval_limit_versions"
FOR EACH ROW EXECUTE FUNCTION forbid_row_mutation();

CREATE TRIGGER approval_limit_versions_no_truncate
BEFORE TRUNCATE ON "approval_limit_versions"
FOR EACH STATEMENT EXECUTE FUNCTION forbid_row_mutation();

CREATE TRIGGER approval_limits_immutable
BEFORE UPDATE OR DELETE ON "approval_limits"
FOR EACH ROW EXECUTE FUNCTION forbid_row_mutation();

CREATE TRIGGER approval_limits_no_truncate
BEFORE TRUNCATE ON "approval_limits"
FOR EACH STATEMENT EXECUTE FUNCTION forbid_row_mutation();
