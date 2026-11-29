"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import type { FieldSpec } from "@/modules/site-content/kinds";
import { saveItemAction } from "../actions";
import { FieldsForm } from "./FieldsForm";
import type { FormValues } from "./FieldsForm";

/** ฟอร์มสร้างหรือแก้เนื้อหา (ส่ง id เมื่อแก้) บันทึกทุกครั้งเป็นฉบับร่าง */
export function ItemEditor({
  kind,
  id,
  fields,
  initial,
  disabled,
}: {
  kind: string;
  id?: string;
  fields: FieldSpec[];
  initial: FormValues;
  disabled: boolean;
}) {
  const router = useRouter();
  const createdId = useRef<string | undefined>(undefined);

  return (
    <FieldsForm
      idPrefix={`item-${kind}`}
      fields={fields}
      initial={initial}
      disabled={disabled}
      submitLabel="บันทึกฉบับร่าง"
      onSubmit={async (values) => {
        const result = await saveItemAction({ kind, id, values });
        if (result.ok) createdId.current = result.id;
        return result.ok ? { ok: true } : result;
      }}
      onSaved={() => {
        if (!id && createdId.current) router.replace(`/app/site/${kind}/${createdId.current}`);
      }}
    />
  );
}
