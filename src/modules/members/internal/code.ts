import { MemberError } from "./errors";

/** รหัสสมาชิกเป็นเลข 0-9 ล้วน 1-8 หลัก เก็บเป็นข้อความเพื่อให้เลข 0 นำหน้าไม่หาย */
export function parseMemberCode(value: string): string {
  const code = value.trim();
  if (!/^[0-9]{1,8}$/.test(code)) {
    throw new MemberError("CODE_INVALID", "A member code is 1-8 digits (0-9)", ["code"]);
  }
  return code;
}
