-- ทะเบียนบุคคลภายนอกจุดเดียวสำหรับรายรับ
-- คัดลอกผู้ประมูลและผู้บริจาคโดยคง UUID ไม่จับคู่ด้วยชื่อ
-- รหัส BID เดิมคงไว้ ผู้บริจาคเดิมได้รหัส PTY ผ่าน doc_counters

CREATE TABLE "parties" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "address" TEXT,
    "note" TEXT,
    "anonymized_at" TIMESTAMPTZ(6),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "parties_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "parties_code_key" ON "parties"("code");

ALTER TABLE "parties" ADD CONSTRAINT "parties_values_check"
  CHECK (
    "kind" IN ('person', 'company')
    AND length(btrim("code")) > 0
    AND length(btrim("name")) > 0
  );

CREATE OR REPLACE FUNCTION protect_parties()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'parties cannot be deleted';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF NEW.id <> OLD.id OR NEW.created_by <> OLD.created_by OR NEW.code <> OLD.code THEN
    RAISE EXCEPTION 'parties identity cannot change';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER parties_protect
BEFORE UPDATE OR DELETE ON "parties"
FOR EACH ROW EXECUTE FUNCTION protect_parties();

CREATE TRIGGER parties_no_truncate
BEFORE TRUNCATE ON "parties"
FOR EACH STATEMENT EXECUTE FUNCTION protect_parties();

DO $$
DECLARE
  y integer;
  n integer;
  new_last integer;
  start_seq integer;
BEGIN
  IF EXISTS (SELECT 1 FROM "bidders" b INNER JOIN "donors" d ON d.id = b.id) THEN
    RAISE EXCEPTION 'bidder and donor ids collide';
  END IF;

  INSERT INTO "parties" ("id", "code", "kind", "name", "phone", "address", "note", "anonymized_at", "created_by", "created_at")
  SELECT "id", "code", "kind", "name", "phone", NULL, NULL, "anonymized_at", "created_by", "created_at"
  FROM "bidders";

  SELECT COUNT(*) INTO n FROM "donors";
  IF n > 0 THEN
    y := EXTRACT(YEAR FROM (timezone('Asia/Bangkok', now())))::int;
    INSERT INTO "doc_counters" ("doc_type", "year", "last_seq")
    VALUES ('PTY', y, 0)
    ON CONFLICT ("doc_type", "year") DO NOTHING;

    UPDATE "doc_counters"
    SET "last_seq" = "last_seq" + n
    WHERE "doc_type" = 'PTY' AND "year" = y
    RETURNING "last_seq" INTO new_last;
    start_seq := new_last - n;

    INSERT INTO "parties" ("id", "code", "kind", "name", "phone", "address", "note", "anonymized_at", "created_by", "created_at")
    SELECT d."id",
      'PTY-' || y::text || '-' || lpad((start_seq + row_number() OVER (ORDER BY d."created_at", d."id"))::text, 4, '0'),
      'person',
      d."name",
      d."phone",
      d."address",
      d."note",
      NULL,
      d."created_by",
      d."created_at"
    FROM "donors" d;
  END IF;
END $$;

ALTER TABLE "auction_sales" ADD COLUMN "party_id" UUID;
ALTER TABLE "auction_sales" ADD COLUMN "party_name" TEXT;
UPDATE "auction_sales" SET "party_id" = "bidder_id";
ALTER TABLE "auction_sales" ALTER COLUMN "party_id" SET NOT NULL;
ALTER TABLE "auction_sales" DROP COLUMN "bidder_id";
ALTER TABLE "auction_sales" ADD CONSTRAINT "auction_sales_party_id_fkey"
  FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "auction_sales_party_id_idx" ON "auction_sales"("party_id");

ALTER TABLE "donations" ADD COLUMN "party_id" UUID;
ALTER TABLE "donations" ADD COLUMN "party_name" TEXT;
UPDATE "donations" SET "party_id" = "donor_id";
ALTER TABLE "donations" DROP COLUMN "donor_id";
ALTER TABLE "donations" ADD CONSTRAINT "donations_party_id_fkey"
  FOREIGN KEY ("party_id") REFERENCES "parties"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "donations_party_id_idx" ON "donations"("party_id");

DROP TRIGGER IF EXISTS bidders_protect ON "bidders";
DROP TRIGGER IF EXISTS bidders_no_truncate ON "bidders";
DROP TABLE "bidders";
DROP TABLE "donors";
