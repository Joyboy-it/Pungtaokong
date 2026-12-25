/** คุกกี้ความยินยอมการฝังของบุคคลที่สาม (ADR 0016 / ADR 0019) ไฟล์นี้ไม่แตะคุกกี้จริง เพื่อให้เทสต์ได้โดยไม่ต้องมีเซิร์ฟเวอร์ */

export const CONSENT_COOKIE = "pungtaokong-consent";

/** อายุ 180 วัน หน่วยวินาที */
export const CONSENT_MAX_AGE = 60 * 60 * 24 * 180;

export type EmbedConsent =
  | { status: "unknown" }
  | { status: "set"; facebook: boolean; maps: boolean; youtube: boolean };

const STORED: Record<string, { facebook: boolean; maps: boolean; youtube: boolean }> = {
  // รุ่น 1 (เดิม): อ่านต่อได้ โดยยังไม่อนุญาต YouTube จนกว่าผู้เยี่ยมชมจะเลือกเปิด
  "1.f0.m0": { facebook: false, maps: false, youtube: false },
  "1.f1.m0": { facebook: true, maps: false, youtube: false },
  "1.f0.m1": { facebook: false, maps: true, youtube: false },
  "1.f1.m1": { facebook: true, maps: true, youtube: false },
  // รุ่น 2: เพิ่ม YouTube สำหรับวิดีโอในอัลบั้มกิจกรรม
  "2.f0.m0.y0": { facebook: false, maps: false, youtube: false },
  "2.f1.m0.y0": { facebook: true, maps: false, youtube: false },
  "2.f0.m1.y0": { facebook: false, maps: true, youtube: false },
  "2.f1.m1.y0": { facebook: true, maps: true, youtube: false },
  "2.f0.m0.y1": { facebook: false, maps: false, youtube: true },
  "2.f1.m0.y1": { facebook: true, maps: false, youtube: true },
  "2.f0.m1.y1": { facebook: false, maps: true, youtube: true },
  "2.f1.m1.y1": { facebook: true, maps: true, youtube: true },
};

/** ค่าว่าง ค่าปลอม หรือรุ่นที่ไม่รู้จัก ถือว่ายังไม่เลือก จึงไม่ฝัง */
export function parseEmbedConsent(raw: string | undefined): EmbedConsent {
  const choice = raw === undefined ? undefined : STORED[raw];
  if (!choice) return { status: "unknown" };
  return { status: "set", facebook: choice.facebook, maps: choice.maps, youtube: choice.youtube };
}

export function serializeEmbedConsent(choice: { facebook: boolean; maps: boolean; youtube?: boolean }): string {
  return `2.f${choice.facebook ? 1 : 0}.m${choice.maps ? 1 : 0}.y${choice.youtube ? 1 : 0}`;
}
