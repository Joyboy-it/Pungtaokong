import { MemberError } from "./errors";

/** รหัสสมาชิกเป็นเลข 1-8 หลัก ไม่มี 0 นำหน้า พิมพ์ 0099 จะเก็บเป็น 99 */
export function parseMemberCode(value: string): string {
  const trimmed = value.trim();
  const code = /^[0-9]{1,8}$/.test(trimmed) ? trimmed.replace(/^0+/, "") : "";
  if (!/^[1-9][0-9]{0,7}$/.test(code)) {
    throw new MemberError("CODE_INVALID", "A member code is 1-8 digits with no leading zero", ["code"]);
  }
  return code;
}
