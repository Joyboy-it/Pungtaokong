-- ชื่อสั้นสำหรับเข้าสู่ระบบ บัญชีเดิมได้ชื่อจากส่วนหน้าเครื่องหมาย @
ALTER TABLE "users" ADD COLUMN "username" TEXT;

WITH parts AS (
  SELECT
    id,
    lower(regexp_replace(split_part(email, '@', 1), '[^a-z0-9_]', '', 'g')) AS raw
  FROM "users"
),
shaped AS (
  SELECT
    id,
    CASE
      WHEN length(raw) >= 3 THEN left(raw, 30)
      WHEN length(raw) = 0 THEN 'user'
      ELSE rpad(raw, 3, '0')
    END AS base
  FROM parts
),
ranked AS (
  SELECT
    id,
    base,
    row_number() OVER (PARTITION BY base ORDER BY id) AS n
  FROM shaped
)
UPDATE "users" AS u
SET "username" = CASE
  WHEN r.n = 1 THEN r.base
  ELSE left(r.base, 30 - char_length('_' || r.n::text)) || '_' || r.n::text
END
FROM ranked AS r
WHERE u.id = r.id;

CREATE UNIQUE INDEX "users_username_key" ON "users" ("username");
