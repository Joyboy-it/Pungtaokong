export const GENERAL = "general";
export const MAX_FILES = 10;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const BACKDATE_LIMIT_DAYS = 7;

export type Line = { key: string; categoryId: string; description: string; amount: string };
export type WizardFile = { id: string; fileName: string; kind: string; size: number };

export type Form = {
  payee: string;
  vendorRef: string;
  expenseDate: string;
  backdatedReason: string;
  lines: Line[];
  /** null = ยังไม่เลือก, GENERAL = เงินทั่วไป, นอกนั้นเป็น id ของวัตถุประสงค์ */
  purpose: string | null;
  noEvidence: boolean;
  noEvidenceReason: string;
  ackReason: string;
};

export type Errors = {
  payee?: string;
  expenseDate?: string;
  backdatedReason?: string;
  lines?: string;
  lineErrors?: Record<string, { categoryId?: string; amount?: string }>;
  purpose?: string;
  noEvidence?: string;
  noEvidenceReason?: string;
  ackReason?: string;
};

export type Option = { id: string; name: string };
export type CategoryOption = { id: string; label: string };

export type StepProps = {
  form: Form;
  errors: Errors;
  update: (patch: Partial<Form>) => void;
};

/** จำนวนวันจาก date ถึง today (วันที่ YYYY-MM-DD) */
export function daysBack(today: string, date: string): number {
  return Math.round((Date.parse(`${today}T00:00:00.000Z`) - Date.parse(`${date}T00:00:00.000Z`)) / 86_400_000);
}
