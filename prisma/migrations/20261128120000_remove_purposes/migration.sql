-- เลิกแยกเงินตามวัตถุประสงค์ (ADR 0004) เงินเป็นก้อนเดียวต่อบัญชีเงิน
-- ถ้ายังมีข้อมูลที่ผูกวัตถุประสงค์อยู่ ให้ล้มก่อนเปลี่ยนอะไร เพื่อให้คนตรวจข้อมูลเอง

DO $$
DECLARE
  tagged bigint;
  split_openings bigint;
BEGIN
  SELECT
    (SELECT count(*) FROM "purposes")
    + (SELECT count(*) FROM "purpose_commitments")
    + (SELECT count(*) FROM "journal_lines" WHERE "purpose_id" IS NOT NULL)
    + (SELECT count(*) FROM "donations" WHERE "purpose_id" IS NOT NULL)
    + (SELECT count(*) FROM "expenses" WHERE "purpose_id" IS NOT NULL)
    + (SELECT count(*) FROM "opening_balance_lines" WHERE "purpose_id" IS NOT NULL)
  INTO tagged;
  IF tagged > 0 THEN
    RAISE EXCEPTION 'found % rows still tied to a purpose; review them before removing purposes', tagged;
  END IF;

  SELECT count(*) INTO split_openings FROM (
    SELECT "opening_balance_id"
    FROM "opening_balance_lines"
    GROUP BY "opening_balance_id"
    HAVING count(*) > 1
  ) AS extra;
  IF split_openings > 0 THEN
    RAISE EXCEPTION '% opening balances have more than one line; each account keeps a single amount', split_openings;
  END IF;
END;
$$;

DROP TRIGGER purpose_commitments_protect ON "purpose_commitments";
DROP TRIGGER purpose_commitments_no_truncate ON "purpose_commitments";
DROP TABLE "purpose_commitments";
DROP FUNCTION protect_purpose_commitments();

DROP INDEX "opening_balance_lines_one_per_purpose";

ALTER TABLE "journal_lines" DROP COLUMN "purpose_id";
ALTER TABLE "opening_balance_lines" DROP COLUMN "purpose_id";
ALTER TABLE "expenses" DROP COLUMN "purpose_id";
ALTER TABLE "donations" DROP COLUMN "purpose_id";

DROP TABLE "purposes";

-- ยอดยกมาหนึ่งบัญชีมีได้บรรทัดเดียว
CREATE UNIQUE INDEX "opening_balance_lines_one_per_document"
  ON "opening_balance_lines" ("opening_balance_id");
