-- คำอธิบายเลขรหัสสมาชิกที่ผู้ดูแลการเงินเขียนเอง ทับคำอัตโนมัติได้ และลบแล้วกลับไปใช้คำอัตโนมัติ
CREATE TABLE "member_number_meanings" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "short_text" TEXT NOT NULL,
    "long_text" TEXT NOT NULL,
    "updated_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "member_number_meanings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "member_number_meanings_code_key" ON "member_number_meanings"("code");

ALTER TABLE "member_number_meanings" ADD CONSTRAINT "member_number_meanings_code_check"
  CHECK ("code" ~ '^[1-9][0-9]{0,7}$');

ALTER TABLE "member_number_meanings" ADD CONSTRAINT "member_number_meanings_text_check"
  CHECK (
    char_length(btrim("short_text")) BETWEEN 1 AND 80
    AND char_length("short_text") <= 80
    AND char_length(btrim("long_text")) BETWEEN 1 AND 1000
    AND char_length("long_text") <= 1000
  );
