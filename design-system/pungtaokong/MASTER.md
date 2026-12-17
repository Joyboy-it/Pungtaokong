# Design System Master File

> **LOGIC:** When building a specific page, first check `design-system/pungtaokong/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file. Otherwise follow the rules below.

**Project:** Pungtaokong (Foundation Financial Management System)
**Category:** Internal finance / accounting admin (Thai, THB only)
**Users:** Office staff. Computer is the main workplace; the phone is a separate layout, not a shrunk desktop. Mouse and keyboard must work on the computer. Touch targets stay large on the phone.
**Design Dials:** Variance 6/10 (Glass cards on pastel gradient) | Motion 3/10 (Hover color and 2px lift only) | Density 7/10 on computer, spacious controls on phone

> Computer and phone do not share one density. Recording an expense is one screen. Approval is still a separate step: the maker sends for review, and does not post from that screen. Colors, Noto Sans Thai, and the money rules below stay.

---

## Principles

1. **One working surface for a new expense.** Payee, lines, and evidence stay on one screen. The running total and the send action stay visible. Review, approve, and pay stay on their own screens because they are different jobs. Other long settings forms stay one page with one section per card.
2. **Say it in plain Thai.** No English or accounting jargon in the interface (see Vocabulary).
3. **Tap only.** Every action works with a single tap. No swipe-only, drag, long-press, double-tap, or hover-only actions.
4. **Never lose work.** Drafts autosave. Mistakes can be undone or corrected before the final confirm.
5. **Show, don't hide.** Visible labels on every control. No icon-only buttons, except the − / + quantity stepper (see Components). No hidden menus on tablet and desktop.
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

### Glass and tile tokens (app shell and home only)

Computed, not estimated. Text on glass was measured against `#E9D5FF` under `--glass-bg`. The app shell uses the pastel gradient again. The public site follows `pages/public-site.md`.

| Token | Value | Measured |
|---|---|---|
| `--bg-gradient` | `#DBEAFE` → `#E9D5FF` → `#FBCFE8` (135deg) plus a 40% white grid every 48px | app shell only |
| `--glass-bg` | `rgb(255 255 255 / 0.85)` over `#E9D5FF` = `#FCF9FF` | `#0F172A` text 17.12:1, `#334155` text 9.93:1, `#166534` text 6.84:1 |
| `--glass-border` / `--glass-blur` / `--glass-shadow` / `--radius-glass` | `rgb(255 255 255 / 0.7)` / 16px / `0 8px 32px rgb(76 29 149 / 0.12)` / 24px | |
| `--tile-blue-*` | `#3B82F6` / `#1D4ED8` | white icon 3.68:1 / 6.70:1 |
| `--tile-green-*` | `#16A34A` / `#166534` | white icon 3.30:1 / 7.13:1 |
| `--tile-amber-*` | `#D97706` / `#92400E` | white icon 3.19:1 / 7.09:1 |
| `--tile-violet-*` | `#8B5CF6` / `#6D28D9` | white icon 4.23:1 / 7.10:1 |
| `--tile-rose-*` | `#E11D48` / `#9F1239` | white icon 4.70:1 / 8.02:1 |

Without `backdrop-filter` support, glass becomes solid white. In `forced-colors: active` every glass surface has a visible border.

## Typography

- **Font:** Noto Sans Thai for Thai and English. Noto Sans TC when the display language is Traditional Chinese, because Noto Sans Thai has no Chinese glyphs. Fallback: `system-ui, sans-serif`. Minimum weight 400; labels and buttons 600. Set `lang` to `th`, `en`, or `zh-Hant`.
- **Sizes:** phone body 18px (`1.125rem`), computer body 16px (`1rem`). Helper text is never below 16px. Headings step up from the body size. Key money figures stay larger than body (`--fs-money`). Use `rem`, never fixed `px` heights on text containers.
- **Line height:** body >= 1.7 (Thai diacritics). Never clip text in fixed-height boxes; layouts must survive 200% browser zoom.
- **Text size setting:** user can choose ปกติ / ใหญ่ (1.2×) / ใหญ่มาก (1.4×); stored per user. ปกติ means 18px on a phone and 16px on a computer. Layout must not break at any size.
- **Numbers (money, document numbers):** `font-variant-numeric: tabular-nums`, right-aligned.
- **Money format:** `1,234.50` (2 decimals). The unit word follows the display language (`บาท` / `baht` / `泰銖`). The digits do not change. Negative or reversal shown with an explicit label, not color alone.
- **Dates:** Thai shows the Buddhist year (e.g. 26 พ.ย. 2569). English and Traditional Chinese show the Gregorian year (e.g. 26 Nov 2026, 2026年11月26日). Time is 24-hour Asia/Bangkok in every language. Store ISO in the database.

```css
@import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Thai:wght@400;500;600;700&display=swap');
```

## Touch Targets and Spacing

Phone (under 1024px):

- **Primary buttons:** min height **56px**.
- **Inputs, selects, and other tappable elements:** min **48 x 48px**.
- **List rows:** min height **64px**.
- **Gap between adjacent tappable elements:** min **12px** (16px preferred).
- Keep the expense total and its two actions in a bar fixed to the bottom thumb zone. Respect safe areas.

Computer (1024px and up):

- **Inputs, table rows, sidebar items, and buttons:** about **40px** high. Keyboard focus ring stays 3px.
- **Gap:** 8–16px. Do not stretch the form into a single narrow column in the middle of a wide screen.
- Body text contrast stays at least 4.5:1. The measured color tokens above do not change.

Shared:

- **Space between the two buttons of a confirm pair:** min **24px**; place destructive/cancel away from the primary action.
- Spacing scale: `xs 8px` | `sm 12px` | `md 16px` on computer, `20px` on phone | `lg 24px` on computer, `32px` on phone | `xl 48px` | `2xl 64px`

## Components

- **Buttons:** primary = accent bg + white text; secondary = outline in primary (2px); destructive = destructive bg. Radius 12px on phone, 8px on computer. Text weight 600. Min height 56px on phone and 40px on computer. Full width only for a lone primary button on a phone. Every button has a **verb label** (e.g. "บันทึกร่าง", "ส่งตรวจสอบ", "อนุมัติ") plus an icon beside it. No "ตกลง"/"OK". Pressed state visible within 100ms (color change, no layout shift). Hover on computer is a color change within 150–200ms. Disable and show spinner while submitting (prevents double-submit). **Exception:** the quantity stepper on the sale counter (`BillLine`) uses icon-only − and + buttons, square at the control height (48px phone, 40px computer), 2px stroke icons, each with a Thai `aria-label` that names the action and the line (e.g. "ลดจำนวนบรรทัดที่ 1"). **Panel band:** a card on the sale counter may start with a solid blue band (`--tile-blue-*` gradient, white text, icon + title, optional count chip with a white border); the payment card uses a green band (`--tile-green-*`). Text on the band is white and at least 1rem.
- **Inputs:** 48px high on phone, 40px on computer, 1.5px `--color-border-control`, radius follows the button, body-size text, **visible label above** (no placeholder-only). On a computer line-item grid the label may be visually clipped if the column heading says the same thing; the label stays in the accessibility tree. Do not add helper text, captions, or sentences that explain how the screen works or restate the label (for example "ไม่บังคับ", "รหัสออกให้อัตโนมัติ", "ใส่ทีหลังที่ปุ่มแก้ไข"). That copy clutters the page. A helper stays only when the typed format would otherwise be wrong, such as "ตัวเลขเท่านั้น เช่น 1,500.00". Focus: 3px ring. Money fields: `inputmode="decimal"`, thousands separator added automatically. Phone fields: `inputmode="tel"`. Never block paste.
- **Date input:** large calendar cells (>= 48px), Buddhist year, quick buttons "วันนี้" and "เมื่อวาน".
- **Select / choice:** prefer large option buttons (radio cards) over dropdowns when there are 6 or fewer options.
- **Cards:** white, 1px `--color-divider` border, radius 16px, padding 24px. Clickable cards have a visible chevron and the same 56px minimum height. The app shell and the home page use glass cards (`--glass-*`, radius 24px) on the pastel gradient; inner pages keep white cards. The public site cards follow `pages/public-site.md`.
- **Lists:** under 1024px each record is a row of at least 64px: title, amount (right-aligned), status badge, chevron. Filtering opens a full-screen sheet from a labelled button. From 1024px the same records are a grid with column headings (date, payee, amount, status, flags), rows about 40px, and the filter sits in the toolbar. Pagination uses "ก่อนหน้า" / "ถัดไป", 10 rows per page.
- **Tables:** reports from 1024px use the same text size and about 40px rows; on a phone the same report is summary cards with "ดูรายละเอียด". Export Excel/PDF buttons are labelled.
- **Status badge:** icon + Thai word, text 0.9rem/600, padding 6px 12px. Words: ร่าง, รอตรวจสอบ, รออนุมัติ, อนุมัติแล้ว, จ่ายแล้ว, ไม่อนุมัติ, ส่งกลับแก้ไข, ยกเลิกแล้ว.
- **Confirm dialog (required for approve, reject, send back, reverse, pay):** centered, large. First line states the action in a full sentence with the amount and the other party (e.g. "อนุมัติจ่ายเงิน 12,500.00 บาท ให้ ร้านสมชาย"). Two equal-size buttons: the action button uses the verb ("อนุมัติ"), the other is "กลับไปแก้ไข". Reason textarea is required for reject, send back, and reverse. Closing by tapping outside is disabled for money actions.
- **Feedback:** success and error messages are persistent banners (stay until dismissed, never auto-disappear under 10 seconds, no toasts for important results). After a completed action show a clear result screen with the next step ("ส่งตรวจสอบเรียบร้อยแล้ว  ไปที่รายการถัดไป"). Errors say what is wrong and how to fix it in plain Thai, next to the field, and keep what the user typed.
- **Attachments:** big "ถ่ายรูปใบเสร็จ" (opens camera on touch devices) and "เลือกไฟล์" buttons; thumbnail grid with file name, type, size; PDF/JPG/PNG; each thumbnail has a labelled "ดู" and "เปลี่ยนไฟล์" button, no delete on posted records.
- **Icons:** one set (Lucide), 28px, 2px stroke, always next to a text label. Decorative icons `aria-hidden`.

## Forms

- **Expense recording is one screen**, not a wizard. Computer: two columns, fields on the left and a sticky ticket on the right (payee, date, line count, total, flags, บันทึกร่าง, ส่งตรวจสอบ). Phone: the same fields in one scroll, with the total and those two buttons fixed to the bottom. Hide the bottom navigation on that screen so the bar owns the thumb zone.
- Line items are cards on a phone and a grid on a computer. Enter in the amount field adds a line. Tab order follows the visual order.
- The ticket is the check before sending. Autosave the draft and keep the text "บันทึกร่างแล้ว" until the next edit. A failed submit shows one error summary at the top of the form, focuses it, and links each item to its field. The message under the field stays. The confirm dialog still states who is paid and the total before the expense is sent for review.
- **Pay and opening balance** stay wizards until they get the same counter. Do not skip review or approval.
- Validate when the user saves or sends, not on each keystroke.
- Long forms (settings, user admin) stay one page with one section per card.

## Layout and Navigation

- **Top bar (all sizes):** full width, edge to edge, sticky. Left: the foundation name. Right: one user menu button (initial circle + name + chevron). It opens a panel with the full name, the language choice (ไทย / English / 繁體中文) as one segmented row of buttons with `aria-pressed`, the text size choice (ปกติ / ใหญ่ / ใหญ่มาก) as the same kind of row, ตั้งค่า (only if the user may), บัญชีของฉัน, and ออกจากระบบ in red at the bottom. Language names stay in their own language and are never truncated. The login page has the same language row. Names people typed (payee, category, account) stay as stored. The panel closes with Esc (focus returns to the button), a click outside, moving focus out, or choosing a link; each item is at least 48px tall on a phone. These three are never in the side menu or bottom bar.
- **Computer (>= 1024px):** no left sidebar. The home page is the menu. The foundation name in the top bar returns home. Inner pages use the labelled back button. Inner pages are centered, up to about 1080px. The home page widens to about 1320px so the card grid can hold more columns. Expense entry is not locked to 720px.
- **Phone (< 1024px):** a floating glass bar 12px from the bottom and sides with a 28px radius, 4 items at most, each at least 72px with icon + label: ภาพรวม, เงิน, รายจ่าย, and คิวงาน (only if the user can review or approve). The expense entry screen hides this bar.
- **Back:** every screen below the top level has a labelled "ย้อนกลับ" button at the top-left; do not rely on breadcrumbs or the browser back button.
- **Page head:** inner screens use one glass bar, `PageHead`. Left: ย้อนกลับ. Center: the page name on the first line and one short sentence on the second, both centered. Right: at most one action (for example บันทึกบริจาค). Do not stack the back button, the title, and the sentence as separate rows.
- **Status tabs:** every list that has statuses uses `StatusTabs` (`src/ui/StatusTabs.tsx`), placed under the page head and above the table. File-folder tabs sit on a 3px blue line (`--tile-blue-to`): the chosen tab is solid blue with white text, the others are light glass with dark text. Each tab shows icon + Thai word + count (never color alone). The first tab is "ทั้งหมด" and is the default. Pass `attached` when a table follows, so the blue line is the table's top edge with no gap. On the right is a white "ค้นหา" button with an icon. It opens a dialog of the list's own filters (for donations: start date, end date, donor, payment method) and submits them as a plain GET form that keeps the chosen tab. The table ends with one summary row of the filtered total, across every page. Tabs scroll sideways on a phone. Do not draw your own tabs per page.
- **Home (ภาพรวม):** menu cards only (icon, name, one line of help, a chevron, and "งานค้าง N รายการ" on the queue card only when N > 0 and the user may act). No greeting and no clock. One column on a phone. From 640px the grid fills with cards at least 220px wide, so a wide screen shows four or more in a row and extra cards wrap. No charts, no weather, no side menu.
- **Session:** warn 2 minutes before idle logout with a large "ใช้งานต่อ" button; drafts are saved before logout.
- Breakpoints to verify: 375, 768 (portrait and landscape), 1024 (portrait and landscape), 1440; also 200% zoom and text size "ใหญ่มาก".

## Front Page (public) and Login

The public foundation website (`/`, `/about`, `/projects`, `/news`, `/donate`, `/contact`, `/privacy`) has its own rules in `pages/public-site.md`, which override this file for those pages. Phase 1 of the public site shows **no financial data** and has no carousel, slider, pop-up, or auto-advancing content. `/login` and everything under `/app` stay as written here.

- **`/` (public):** see `pages/public-site.md`. The earlier minimal cover (shrine photograph with one card) is replaced by the site home page. The sign-in link moves to the site header and footer.
- **`/login`:** one centered card (max-width 480px) containing the sign-in options below. Has a labelled "กลับหน้าแรก" button. Not indexed by search engines.
- **After sign-in:** go to `/app` (ภาพรวม). Every page under `/app` requires a session; without one the user is sent to `/login`.
- **Login errors** are generic and plain ("ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง กรุณาลองอีกครั้ง") and never reveal whether an account exists. Repeated failures show a clear message with how long to wait.

## Sign-in

- The card shows a primary "เข้าด้วย LINE" button above the password form. The button has a verb label and an icon, and is at least 56px tall on a phone.
- Short username or full email, plus password (labels visible, "แสดงรหัสผ่าน" button, `autocomplete` set, paste allowed). A value containing `@` is the email. Anything else is the username.
- A wrong password still uses the generic message ("ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง กรุณาลองอีกครั้ง") and does not reveal whether an account exists. The one exception is a LINE account that is not linked: tell the person to sign in with username and password, then link LINE from the account page.

## Vocabulary (interface wording, proposal)

The interface uses everyday Thai; domain terms in `GLOSSARY.md` stay in code and documents. A mapping is kept per screen when a term is needed.

| Glossary / code | Interface wording |
|---|---|
| Post | ยืนยันรายการ |
| กลับรายการ (Reversal) | ยกเลิกรายการนี้ (แล้วสร้างรายการแก้ไข) |
| ส่งกลับ (Send Back) | ส่งกลับให้แก้ไข |
| ลูกหนี้ประมูล | ยอดค้างชำระจากการประมูล |

## Motion

Small. 150-250ms color/opacity, and a card may lift at most 2px on hover or focus, only under `@media (prefers-reduced-motion: no-preference)`. No carousels, auto-advancing content, parallax, or GSAP. Nothing may time out while the user is reading or typing (except the idle logout above). This limit applies to `/app` and `/login`; the public site home page `/` follows its own motion level in `pages/public-site.md` ("Motion หน้าสาธารณะ").

## Anti-Patterns (Do NOT Use)

- Emojis or icon-only buttons (the quantity stepper − / + with Thai aria-labels is the one allowed exception)
- On a phone: targets below 48px, primary buttons below 56px, text below 16px
- On a computer: controls below about 40px, or body text below 16px
- Swipe-only, drag, long-press, double-tap, hover-only, or pull-to-refresh actions
- Toasts or banners that disappear on their own for important results
- Placeholder-only labels; "ตกลง"/"OK" as button labels
- A wide data grid on a phone, or a full-screen filter sheet on a computer
- Light-gray text or control borders below the contrast values above
- Time limits, auto-advancing steps, or auto-submit
- Delete buttons on posted financial records (use cancel/reverse flow)
- Status conveyed by color alone
- Showing full bank account numbers to roles without permission
- Blocking paste in any field
- Fonts without Thai glyphs (Fira, Inter-only, etc.)

## Pre-Delivery Checklist

- [ ] Phone: primary buttons >= 56px, other targets >= 48px. Computer: controls about 40px with a visible focus ring
- [ ] Body text 18px on a phone and 16px on a computer; nothing smaller than 16px; works at ปกติ / ใหญ่ / ใหญ่มาก and 200% zoom
- [ ] Body text contrast >= 7:1 where the tokens above apply; control borders >= 3:1; status never by color alone
- [ ] Expense entry has two actions (บันทึกร่าง and ส่งตรวจสอบ); both have verb labels and an icon. Other screens keep one primary action
- [ ] No gesture-only, hover-only, long-press, or drag actions
- [ ] An expense is one screen with a live ticket; drafts autosave. Pay and opening balance may still be wizards
- [ ] Confirm dialog restates the action, amount, and party; reason required where specified
- [ ] Success and error messages persist and say what to do next in plain Thai. A failed expense form focuses an error summary whose items link to the fields
- [ ] Under 1024px, lists are rows (>= 64px). From 1024px, the same list is a headed grid and filters sit in the toolbar
- [ ] Computer: sidebar plus top bar. Phone: at most 5 bottom-nav items, hidden on the expense entry screen. Labelled back button on inner screens
- [ ] Password sign-in works and paste is allowed
- [ ] `prefers-reduced-motion` respected; no animation required to understand state
- [ ] Thai text renders correctly (no tofu boxes), no clipped text
- [ ] Money right-aligned with tabular numerals; no horizontal scroll at 375px
- [ ] Tested by touch on a real tablet and a phone, plus mouse and keyboard
