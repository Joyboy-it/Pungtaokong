import type { Tx } from "@/lib/db";
import { documents } from "@/modules/documents";
import type { DocumentKind } from "@/modules/documents";
import { can } from "@/modules/identity";
import type { Actor } from "@/modules/identity";
import { ExpenseError } from "./errors";
import { access } from "./read";
import { MAX_FILES, RECORD_TYPE } from "./types";

/**
 * แนบไฟล์: เจ้าของแนบได้ตอนเป็นร่าง ส่วนสลิป/หลักฐานการจ่าย (payment_proof) แนบได้ตอนอนุมัติแล้วโดยผู้มีสิทธิ์ Post
 * (ผู้ที่มองไม่เห็นรายการได้ NOT_FOUND)
 */
export async function attachFile(
  tx: Tx,
  by: Actor,
  id: string,
  i: { kind: DocumentKind; file: { name: string; bytes: Uint8Array } },
): Promise<{ documentId: string }> {
  const { row, state } = await access(tx, by, id);
  const proofAtPayStep = i.kind === "payment_proof" && state.status === "approved";
  if (proofAtPayStep) {
    if (!can(by, "record.post")) throw new ExpenseError("FORBIDDEN", "Only someone who can post may attach payment proof");
  } else {
    if (row.makerId !== by.id) throw new ExpenseError("FORBIDDEN", "Only the owner may attach files");
    if (state.status !== "draft") throw new ExpenseError("NOT_DRAFT", "Files can only be attached while the expense is a draft");
  }

  if ((await documents.list(tx, RECORD_TYPE, id)).length >= MAX_FILES) {
    throw new ExpenseError("FILE_LIMIT", `An expense can have at most ${MAX_FILES} files`);
  }
  const { id: documentId } = await documents.attach(tx, by, { ownerType: RECORD_TYPE, ownerId: id, ...i });
  return { documentId };
}

export async function removeFile(tx: Tx, by: Actor, id: string, documentId: string, reason: string): Promise<void> {
  const { row, state } = await access(tx, by, id);
  if (row.makerId !== by.id) throw new ExpenseError("FORBIDDEN", "Only the owner may remove files");
  if (state.status !== "draft") throw new ExpenseError("NOT_DRAFT", "Files can only be removed while the expense is a draft");
  const owned = (await documents.list(tx, RECORD_TYPE, id)).some((d) => d.id === documentId);
  if (!owned) throw new ExpenseError("NOT_FOUND", "File not found on this expense");
  await documents.remove(tx, by, documentId, reason);
}

export async function openFile(
  tx: Tx,
  by: Actor,
  id: string,
  documentId: string,
): Promise<{ fileName: string; mime: string; bytes: Uint8Array }> {
  await access(tx, by, id);
  const owned = (await documents.list(tx, RECORD_TYPE, id, { includeRemoved: true })).some((d) => d.id === documentId);
  if (!owned) throw new ExpenseError("NOT_FOUND", "File not found on this expense");
  return documents.open(tx, by, documentId);
}
