"use client";

import { AttachmentGrid } from "@/ui/AttachmentGrid";

type File = { id: string; fileName: string; kind: string; size: number; removed: boolean };

/** ไฟล์แนบของรายจ่ายที่ส่งตรวจแล้ว: ดูได้อย่างเดียว ไม่มีปุ่มถอดออก */
export function ExpenseFiles({ expenseId, files }: { expenseId: string; files: File[] }) {
  return <AttachmentGrid files={files} viewHref={(documentId) => `/app/expenses/${expenseId}/files/${documentId}`} />;
}
