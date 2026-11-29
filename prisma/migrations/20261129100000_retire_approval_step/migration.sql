-- เคสที่ค้างขั้นอนุมัติให้ไปรอลงบัญชี ผู้ตรวจผ่านไปแล้ว ไม่เปลี่ยน path เพราะตัวตนของเคสถูกล็อก
WITH moved AS (
  UPDATE "approval_cases"
  SET "status" = 'approved', "updated_at" = clock_timestamp()
  WHERE "path" = 'B' AND "status" = 'pending_approval'
  RETURNING "id"
)
INSERT INTO "audit_logs" ("id", "entity_type", "entity_id", "action", "before", "after")
SELECT
  gen_random_uuid(),
  'approval_case',
  moved."id"::text,
  'retire_approval_step',
  '{"status":"pending_approval"}'::jsonb,
  '{"status":"approved"}'::jsonb
FROM moved;
