/** คุกกี้ความยินยอมการฝังของบุคคลที่สาม ไฟล์นี้ไม่แตะคุกกี้จริง เพื่อให้เทสต์ได้โดยไม่ต้องมีเซิร์ฟเวอร์ */

export const CONSENT_COOKIE = "pungtaokong-consent";

/** อายุ 180 วัน หน่วยวินาที */
export const CONSENT_MAX_AGE = 60 * 60 * 24 * 180;

export type EmbedConsent = { status: "unknown" } | { status: "set"; facebook: boolean; maps: boolean };

const STORED: Record<string, { facebook: boolean; maps: boolean }> = {
  "1.f0.m0": { facebook: false, maps: false },
  "1.f1.m0": { facebook: true, maps: false },
  "1.f0.m1": { facebook: false, maps: true },
  "1.f1.m1": { facebook: true, maps: true },
};

/** ค่าว่าง ค่าปลอม หรือรุ่นที่ไม่รู้จัก ถือว่ายังไม่เลือก จึงไม่ฝัง */
export function parseEmbedConsent(raw: string | undefined): EmbedConsent {
  const choice = raw === undefined ? undefined : STORED[raw];
  if (!choice) return { status: "unknown" };
  return { status: "set", facebook: choice.facebook, maps: choice.maps };
}

export function serializeEmbedConsent(choice: { facebook: boolean; maps: boolean }): string {
  return `1.f${choice.facebook ? 1 : 0}.m${choice.maps ? 1 : 0}`;
}
