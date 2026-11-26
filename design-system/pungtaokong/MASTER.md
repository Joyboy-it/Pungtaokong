# Design System Master File

> **LOGIC:** When building a specific page, first check `design-system/pungtaokong/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file. Otherwise follow the rules below.

**Project:** Pungtaokong (Foundation Financial Management System)
**Category:** Internal finance / accounting admin (Thai, THB only)
**Users:** All roles, including elderly users. **Touch-first**: tablet (primary), touch laptop, phone. Mouse and keyboard must still work.
**Design Dials:** Variance 1/10 (Plain) | Motion 1/10 (Almost none) | Density 2/10 (Spacious)

> Revised for touchscreen and elderly use. Changes from the first version: larger text and controls, higher contrast (AAA for body text), step-by-step forms, list rows instead of dense tables, no gesture-only actions, persistent (non-vanishing) feedback, and passkey sign-in.

---

## Principles

1. **One thing per screen.** One main question or one main decision at a time. One primary button per screen.
2. **Say it in plain Thai.** No English or accounting jargon in the interface (see Vocabulary).
3. **Tap only.** Every action works with a single tap. No swipe-only, drag, long-press, double-tap, or hover-only actions.
4. **Never lose work.** Drafts autosave. Mistakes can be undone or corrected before the final confirm.
5. **Show, don't hide.** Visible labels on every control. No icon-only buttons. No hidden menus on tablet and desktop.
6. **Confirm what matters.** Money and approval actions repeat what will happen before they run.

## Color Palette (Light theme)

Body text meets WCAG AAA (7:1). Control borders meet 3:1 non-text contrast. Ratios were computed, not estimated.

| Role | Hex | CSS Variable | Contrast |
|------|-----|--------------|----------|
| Primary | `#1E293B` | `--color-primary` | 14.6:1 with white |
| On Primary | `#FFFFFF` | `--color-on-primary` | |
| Accent/CTA | `#166534` | `--color-accent` | 7.1:1 with white |
| On Accent/CTA | `#FFFFFF` | `--color-on-accent` | |
| Background | `#F8FAFC` | `--color-background` | |
| Foreground | `#0F172A` | `--color-foreground` | 17.1:1 on background |
| Card | `#FFFFFF` | `--color-card` | |
| Muted | `#F1F5F9` | `--color-muted` | |
| Muted Foreground | `#334155` | `--color-muted-foreground` | 9.5:1 on muted |
| Border (controls) | `#64748B` | `--color-border-control` | 4.8:1 on white |
| Divider (decorative only) | `#CBD5E1` | `--color-divider` | never used as a control boundary |
| Destructive | `#991B1B` | `--color-destructive` | 8.3:1 with white |
| Warning | `#92400E` | `--color-warning` | 7.1:1 on white |
| Ring | `#1E293B` | `--color-ring` | |

Status = icon + Thai word + color, never color alone. Draft = slate, Pending = amber (`--color-warning`), Approved/Paid = green (`--color-accent`), Rejected/Reversed = red (`--color-destructive`).

## Typography

- **Font (all text):** Noto Sans Thai. Fallback: `system-ui, sans-serif`. Minimum weight 400; labels and buttons 600.
- **Sizes (rem, base 20px):** body 1rem (20px), label 1rem (600), helper/secondary 0.9rem (18px, never smaller), heading-3 1.25rem, heading-2 1.5rem, heading-1 1.75rem, key money figures 2rem. Use `rem`, never fixed `px` heights on text containers.
- **Line height:** body >= 1.7 (Thai diacritics). Never clip text in fixed-height boxes; layouts must survive 200% browser zoom.
- **Text size setting:** user can choose ปกติ (20px) / ใหญ่ (24px) / ใหญ่มาก (28px); stored per user. Layout must not break at any size.
- **Numbers (money, document numbers):** `font-variant-numeric: tabular-nums`, right-aligned.
- **Money format:** `1,234.50` (2 decimals) with the word `บาท`; negative or reversal shown with explicit label ("ยกเลิกรายการ"), not color alone.
- **Dates:** show Buddhist year (e.g. 26 พ.ย. 2569); store ISO in the database.

```css
@import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Thai:wght@400;500;600;700&display=swap');
```

## Touch Targets and Spacing (Density 2/10)

- **Primary controls** (buttons, inputs, selects, list rows): min height **56px**.
- **Any other tappable element:** min **48 x 48px**; extend the hit area if the icon is smaller.
- **Gap between adjacent tappable elements:** min **16px** (never less than 12px).
- **Space between the two buttons of a confirm pair:** min **24px**; place destructive/cancel away from the primary action.
- Spacing scale: `xs 8px` | `sm 12px` | `md 20px` | `lg 32px` | `xl 48px` | `2xl 64px`
- Keep primary actions in the lower half of the screen on tablet and phone (thumb reach), in a sticky action bar that respects safe areas.

## Components

- **Buttons:** primary = accent bg + white text; secondary = outline in primary (2px); destructive = destructive bg. Radius 12px, text 1rem/600, min height 56px, full width on phone. Every button has a **verb label** (e.g. "บันทึกร่าง", "ส่งตรวจสอบ", "อนุมัติ") plus an icon beside it. No "ตกลง"/"OK". Pressed state visible within 100ms (color change, no layout shift). Disable and show spinner while submitting (prevents double-submit).
- **Inputs:** 56px height, 1.5px `--color-border-control`, radius 12px, 1rem text, **visible label above** (no placeholder-only), helper text under the label when the format is not obvious (e.g. "ตัวเลขเท่านั้น เช่น 1,500.00"). Focus: 3px ring. Money fields: `inputmode="decimal"`, thousands separator added automatically. Phone fields: `inputmode="tel"`. Never block paste.
- **Date input:** large calendar cells (>= 48px), Buddhist year, quick buttons "วันนี้" and "เมื่อวาน".
- **Select / choice:** prefer large option buttons (radio cards) over dropdowns when there are 6 or fewer options.
- **Cards:** white, 1px `--color-divider` border, radius 16px, padding 24px. Clickable cards have a visible chevron and the same 56px minimum height.
- **List rows (replaces dense tables):** each record is a row of at least 64px: title (document number + name), amount (large, right-aligned), status badge, chevron. Sorting and filtering sit in a full-screen sheet opened by a labelled button "กรองและเรียงลำดับ". Pagination uses large "ก่อนหน้า" / "ถัดไป" buttons, 10 rows per page.
- **Tables:** only for reports on screens >= 1024px, with the same text size and 56px rows; on smaller screens the same report shows as summary cards with "ดูรายละเอียด". Export Excel/PDF buttons are labelled and large.
- **Status badge:** icon + Thai word, text 0.9rem/600, padding 6px 12px. Words: ร่าง, รอตรวจสอบ, รออนุมัติ, อนุมัติแล้ว, จ่ายแล้ว, ไม่อนุมัติ, ส่งกลับแก้ไข, ยกเลิกแล้ว.
- **Confirm dialog (required for approve, reject, send back, reverse, pay):** centered, large. First line states the action in a full sentence with the amount and the other party (e.g. "อนุมัติจ่ายเงิน 12,500.00 บาท ให้ ร้านสมชาย"). Two equal-size buttons: the action button uses the verb ("อนุมัติ"), the other is "กลับไปแก้ไข". Reason textarea is required for reject, send back, and reverse. Closing by tapping outside is disabled for money actions.
- **Feedback:** success and error messages are persistent banners (stay until dismissed, never auto-disappear under 10 seconds, no toasts for important results). After a completed action show a clear result screen with the next step ("ส่งตรวจสอบเรียบร้อยแล้ว  ไปที่รายการถัดไป"). Errors say what is wrong and how to fix it in plain Thai, next to the field, and keep what the user typed.
- **Attachments:** big "ถ่ายรูปใบเสร็จ" (opens camera on touch devices) and "เลือกไฟล์" buttons; thumbnail grid with file name, type, size; PDF/JPG/PNG; each thumbnail has a labelled "ดู" and "เปลี่ยนไฟล์" button, no delete on posted records.
- **Icons:** one set (Lucide), 28px, 2px stroke, always next to a text label. Decorative icons `aria-hidden`.

## Forms: step by step

- Data entry (income, expense, transfer, reversal request) is a **wizard**: one or two questions per step, large "ถัดไป" and "ย้อนกลับ" in the sticky action bar, progress text "ขั้นที่ 2 จาก 5" (text, not only a bar).
- The last step is **"ตรวจสอบก่อนยืนยัน"**: all answers in plain Thai, each with an "แก้ไข" button that jumps back to its step and returns to the summary.
- **Autosave** the draft after every step; show "บันทึกร่างแล้ว" in plain text. Leaving the page never loses data.
- Validate each step on "ถัดไป" (not while typing); show the error under the field and move focus to it.
- Long forms (settings, user admin) may be a single page but with the same input sizes and one section per card.

## Layout and Navigation

- **Tablet landscape / desktop (>= 1024px):** left sidebar 280px, always visible, items 64px high with icon + text (1rem/600). Content max-width 1280px; forms 720px, centered, single column.
- **Tablet portrait / phone (< 1024px):** bottom navigation bar, 5 items maximum, each at least 72px high with icon + label (>= 16px): ภาพรวม, รายรับ, รายจ่าย, เงิน, เพิ่มเติม (รายงาน/ตรวจสอบ/ตั้งค่า). No hamburger-only menus.
- **Back:** every screen below the top level has a big labelled "ย้อนกลับ" button at the top-left; do not rely on breadcrumbs or the browser back button.
- **Home (ภาพรวม):** task-first. Top: "งานที่ต้องทำ" as large cards, each with a count and one button ("ตรวจสอบ 8 รายการ"). Below: 3–4 key figures (2rem), then links to reports. No dense charts on the home screen.
- **Session:** warn 2 minutes before idle logout with a large "ใช้งานต่อ" button; drafts are saved before logout.
- Breakpoints to verify: 375, 768 (portrait and landscape), 1024 (portrait and landscape), 1440; also 200% zoom and text size "ใหญ่มาก".

## Front Page (public) and Login

Phase 1 front page is deliberately minimal and shows **no financial data**.

- **`/` (public):** foundation name and logo, one or two short sentences about the foundation, and one large primary button "เข้าสู่ระบบ" (56px high, centered). Same type sizes, contrast, and touch rules as the rest of the system. No carousel, no sliders, no pop-ups, no animation. A short line with contact information may be added.
- **`/login`:** one centered card (max-width 480px) containing the sign-in options below. Has a labelled "กลับหน้าแรก" button. Not indexed by search engines.
- **After sign-in:** go to `/app` (ภาพรวม). Every page under `/app` requires a session; without one the user is sent to `/login`.
- **Login errors** are generic and plain ("อีเมลหรือรหัสผ่านไม่ถูกต้อง กรุณาลองอีกครั้ง") and never reveal whether an email exists. Repeated failures show a clear message with how long to wait.

## Sign-in

- **Primary:** passkey button "เข้าสู่ระบบด้วยลายนิ้วมือหรือใบหน้า".
- **Fallback:** email + password (labels visible, "แสดงรหัสผ่าน" button, `autocomplete` set, paste allowed) and, for approver and admin roles, a TOTP code in one large field (`autocomplete="one-time-code"`, `inputmode="numeric"`, paste allowed).
- Never require transcribing a code with no alternative.

## Vocabulary (interface wording, proposal)

The interface uses everyday Thai; domain terms in `GLOSSARY.md` stay in code and documents. A mapping is kept per screen when a term is needed.

| Glossary / code | Interface wording |
|---|---|
| Post | ยืนยันรายการ |
| กลับรายการ (Reversal) | ยกเลิกรายการนี้ (แล้วสร้างรายการแก้ไข) |
| ส่งกลับ (Send Back) | ส่งกลับให้แก้ไข |
| ลูกหนี้ประมูล | ยอดค้างชำระจากการประมูล |
| วัตถุประสงค์ | โครงการ / วัตถุประสงค์ของเงิน |

## Motion

Almost none. 150-250ms color/opacity only. No carousels, auto-advancing content, parallax, or GSAP. Respect `prefers-reduced-motion`. Nothing may time out while the user is reading or typing (except the idle logout above).

## Anti-Patterns (Do NOT Use)

- Emojis or icon-only buttons
- Targets below 48px, gaps below 12px, text below 18px
- Swipe-only, drag, long-press, double-tap, hover-only, or pull-to-refresh actions
- Toasts or banners that disappear on their own for important results
- Placeholder-only labels; "ตกลง"/"OK" as button labels
- Dense tables and tiny filter chips on touch screens
- Light-gray text or control borders below the contrast values above
- Time limits, auto-advancing steps, or auto-submit
- Delete buttons on posted financial records (use cancel/reverse flow)
- Status conveyed by color alone
- Showing full bank account numbers to roles without permission
- Blocking paste in any field
- Fonts without Thai glyphs (Fira, Inter-only, etc.)

## Pre-Delivery Checklist

- [ ] Every primary control is >= 56px high; all other tap targets >= 48px; gaps >= 12px (16px preferred)
- [ ] Body text 20px; nothing smaller than 18px; works at text sizes ปกติ / ใหญ่ / ใหญ่มาก and 200% zoom
- [ ] Body text contrast >= 7:1; control borders >= 3:1; status never by color alone
- [ ] One primary action per screen; all buttons have verb labels and an icon beside the text
- [ ] No gesture-only, hover-only, long-press, or drag actions
- [ ] Forms are step by step with a "ตรวจสอบก่อนยืนยัน" summary; drafts autosave
- [ ] Confirm dialog restates the action, amount, and party; reason required where specified
- [ ] Success and error messages persist and say what to do next in plain Thai
- [ ] Lists use rows (>= 64px), not dense tables, below 1024px
- [ ] Navigation is always visible (sidebar or bottom bar) with labelled items and a labelled back button
- [ ] Passkey and password sign-in work; paste is allowed; OTP has a non-transcription alternative
- [ ] `prefers-reduced-motion` respected; no animation required to understand state
- [ ] Thai text renders correctly (no tofu boxes), no clipped text
- [ ] Money right-aligned with tabular numerals; no horizontal scroll at 375px
- [ ] Tested by touch on a real tablet and a phone, plus mouse and keyboard
