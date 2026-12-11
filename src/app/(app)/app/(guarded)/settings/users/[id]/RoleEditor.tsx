"use client";

import {
  CheckCircle2,
  CircleDashed,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Link2Off,
  MessageCircle,
  QrCode,
  Save,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-policy";
import type { Role } from "@/modules/identity";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { focusFirstInvalidSoon } from "@/ui/focus";
import { TextField } from "@/ui/TextField";
import { normalizeUsername } from "@/modules/identity/internal/username";
import { assignRolesAction, issueLineLinkInviteAction, resetPasswordAction, setUsernameAction, unlinkLineAction } from "../actions";
import { ROLES, identityErrorMessage, roleDescription, roleLabel } from "../labels";
import styles from "../users.module.css";

export type EditableUser = {
  id: string;
  name: string;
  email: string;
  username: string | null;
  roles: { role: Role; approverTier: number | null }[];
  lineLinked: boolean;
  lineDisplayName: string | null;
};

type Notice = { tone: "success" | "error"; text: string };

export function RoleEditor({ user }: { user: EditableUser }) {
  return (
    <div className={styles.editorGrid}>
      <div className={styles.editorCol}>
        <UsernameCard user={user} />
        <UnlinkLineCard user={user} />
        <ResetPasswordCard user={user} />
      </div>
      <div className={styles.editorCol}>
        <RolesCard user={user} />
      </div>
    </div>
  );
}

function UsernameCard({ user }: { user: EditableUser }) {
  const router = useRouter();
  const [username, setUsername] = useState(user.username ?? "");
  const [error, setError] = useState<string | undefined>();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const busy = useRef(false);
  const formRef = useRef<HTMLDivElement>(null);
  const next = normalizeUsername(username);

  function requestSave() {
    setNotice(null);
    if (!next) {
      setError(identityErrorMessage("INVALID_USERNAME"));
      focusFirstInvalidSoon(formRef.current);
      return;
    }
    setError(undefined);
    if (next === user.username) {
      setNotice({ tone: "success", text: "ชื่อผู้ใช้นี้ใช้อยู่แล้ว ไม่ได้เปลี่ยนแปลง" });
      return;
    }
    setConfirming(true);
  }

  async function save(reason?: string) {
    if (busy.current || !next) return;
    busy.current = true;
    setPending(true);
    try {
      const result = await setUsernameAction({ userId: user.id, username: next, reason: reason ?? "" });
      setConfirming(false);
      if (result.ok) {
        setNotice({ tone: "success", text: `บันทึกชื่อผู้ใช้ ${next} แล้ว ครั้งต่อไปใช้ชื่อนี้เข้าสู่ระบบ` });
        router.refresh();
      } else {
        setNotice({ tone: "error", text: result.message });
      }
    } catch {
      setConfirming(false);
      setNotice({ tone: "error", text: "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง" });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <Card>
      <div className={styles.cardHead}>
        <span className={styles.iconTileViolet} aria-hidden="true">
          <UserRound size={24} strokeWidth={2} />
        </span>
        <div className={styles.headText}>
          <h2>ชื่อสำหรับเข้าสู่ระบบ</h2>
          <p className={styles.cardSubtitle}>อีเมลบัญชี: {user.email} · รหัสผ่านเดิมยังใช้ได้</p>
        </div>
      </div>

      <div ref={formRef} className={styles.form}>
        <TextField
          label="ชื่อผู้ใช้"
          helper="ตัวอักษรภาษาอังกฤษ ตัวเลข หรือขีดล่าง ความยาว 3 ถึง 30 ตัว เช่น somchai"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          error={error}
        />
        {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
        <div className={styles.cardActionsEnd}>
          <Button icon={UserRound} onClick={requestSave}>
            บันทึกชื่อผู้ใช้
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={confirming}
        title={`เปลี่ยนชื่อผู้ใช้ของ ${user.name}`}
        confirmLabel="ยืนยันชื่อผู้ใช้"
        requireReason
        pending={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={save}
      >
        <p>
          ครั้งต่อไป {user.name} เข้าสู่ระบบด้วยชื่อ <strong>{next}</strong> รหัสผ่านเดิมยังใช้ได้ และไม่ถูกออกจากระบบ
        </p>
      </ConfirmDialog>
    </Card>
  );
}

function RolesCard({ user }: { user: EditableUser }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<Role>>(new Set(user.roles.map((r) => r.role)));
  const [tier, setTier] = useState(String(user.roles.find((r) => r.role === "approver")?.approverTier ?? ""));
  const [tierError, setTierError] = useState<string | undefined>();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const busy = useRef(false);
  const cardRef = useRef<HTMLDivElement>(null);

  function toggle(role: Role) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(role)) next.delete(role);
      else next.add(role);
      return next;
    });
  }

  const chosen = ROLES.filter((role) => selected.has(role));
  const tierNumber = Number(tier);
  const tierValid = tier.trim() !== "" && Number.isInteger(tierNumber) && tierNumber >= 1;

  function requestSave() {
    setNotice(null);
    if (selected.has("approver") && !tierValid) {
      setTierError("ผู้อนุมัติต้องเลือกระดับเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป");
      focusFirstInvalidSoon(cardRef.current);
      return;
    }
    setTierError(undefined);
    setConfirming(true);
  }

  async function save(reason?: string) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      const result = await assignRolesAction({
        userId: user.id,
        roles: chosen.map((role) => (role === "approver" ? { role, approverTier: tierNumber } : { role })),
        reason: reason ?? "",
      });
      setConfirming(false);
      if (result.ok) {
        setNotice({ tone: "success", text: "บันทึกบทบาทแล้ว" });
        router.refresh();
      } else {
        setNotice({ tone: "error", text: result.message });
      }
    } catch {
      setConfirming(false);
      setNotice({ tone: "error", text: "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง" });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <Card>
      <div className={styles.cardHead}>
        <span className={styles.iconTileAmber} aria-hidden="true">
          <ShieldCheck size={24} strokeWidth={2} />
        </span>
        <div className={styles.headText}>
          <h2>บทบาท</h2>
          <p className={styles.cardSubtitle}>เลือกได้หลายบทบาทตามหน้าที่รับผิดชอบของเจ้าหน้าที่</p>
        </div>
      </div>

      <div ref={cardRef}>
        <fieldset className={styles.roleCards}>
          <legend>เลือกได้หลายบทบาท</legend>
          {ROLES.map((role) => (
            <div key={role}>
              <label className={styles.roleCard}>
                <input type="checkbox" checked={selected.has(role)} onChange={() => toggle(role)} />
                <span className={styles.roleText}>
                  <strong>{roleLabel(role)}</strong>
                  <span className={styles.roleDescription}>{roleDescription(role)}</span>
                </span>
              </label>
              {role === "approver" && selected.has("approver") ? (
                <div className={styles.tier}>
                  <TextField
                    label="ระดับผู้อนุมัติ"
                    helper="ระดับ 1 คือต่ำสุด ใช้กำหนดว่าอนุมัติรายการวงเงินใดได้"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    value={tier}
                    onChange={(e) => setTier(e.target.value)}
                    error={tierError}
                  />
                </div>
              ) : null}
            </div>
          ))}
        </fieldset>
      </div>
      {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
      <div className={styles.cardActionsEnd}>
        <Button icon={Save} onClick={requestSave}>
          บันทึกบทบาท
        </Button>
      </div>
      <ConfirmDialog
        open={confirming}
        title={`บันทึกบทบาทของ ${user.name}`}
        confirmLabel="ยืนยันการบันทึก"
        requireReason
        pending={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={save}
      >
        <p>บทบาทใหม่ทั้งหมดของ {user.name} จะเป็น:</p>
        {chosen.length === 0 ? (
          <p>
            <strong>ไม่มีบทบาท</strong> (ผู้ใช้จะเข้าระบบได้แต่ทำงานไม่ได้)
          </p>
        ) : (
          <ul className={styles.summary}>
            {chosen.map((role) => (
              <li key={role}>
                {roleLabel(role)}
                {role === "approver" ? ` ระดับ ${tierNumber}` : ""}
              </li>
            ))}
          </ul>
        )}
      </ConfirmDialog>
    </Card>
  );
}

function ResetPasswordCard({ user }: { user: EditableUser }) {
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const busy = useRef(false);
  const formRef = useRef<HTMLDivElement>(null);

  function requestReset() {
    setNotice(null);
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`รหัสผ่านใหม่ต้องยาวอย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร`);
      focusFirstInvalidSoon(formRef.current);
      return;
    }
    setError(undefined);
    setConfirming(true);
  }

  async function reset(reason?: string) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      const result = await resetPasswordAction({ userId: user.id, newPassword: password, reason: reason ?? "" });
      setConfirming(false);
      if (result.ok) {
        setPassword("");
        setNotice({ tone: "success", text: `ตั้งรหัสผ่านใหม่ให้ ${user.name} แล้ว และออกจากระบบทุกเครื่องของผู้ใช้แล้ว` });
      } else {
        setNotice({ tone: "error", text: result.message });
      }
    } catch {
      setConfirming(false);
      setNotice({ tone: "error", text: "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง" });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <Card>
      <div className={styles.cardHead}>
        <span className={styles.iconTileBlue} aria-hidden="true">
          <KeyRound size={24} strokeWidth={2} />
        </span>
        <div className={styles.headText}>
          <h2>รหัสผ่าน</h2>
          <p className={styles.cardSubtitle}>ใช้เมื่อผู้ใช้ลืมรหัสผ่าน ระบบไม่ส่งอีเมล กรุณาแจ้งรหัสผ่านใหม่ให้ผู้ใช้ด้วยตนเอง</p>
        </div>
      </div>

      <div ref={formRef} className={styles.form}>
        <TextField
          label="รหัสผ่านใหม่"
          helper={`อย่างน้อย ${MIN_PASSWORD_LENGTH} ตัวอักษร`}
          type={show ? "text" : "password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          error={error}
        />
        {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
        <div className={styles.cardActions}>
          <Button variant="secondary" icon={show ? EyeOff : Eye} onClick={() => setShow((shown) => !shown)}>
            {show ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
          </Button>
          <Button icon={KeyRound} onClick={requestReset}>
            ตั้งรหัสผ่านใหม่
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={confirming}
        title={`ตั้งรหัสผ่านใหม่ให้ ${user.name}`}
        confirmLabel="ยืนยันการตั้งรหัสผ่าน"
        requireReason
        pending={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={reset}
      >
        <p>ผู้ใช้จะถูกออกจากระบบทุกเครื่อง และต้องใช้รหัสผ่านใหม่ในการเข้าสู่ระบบครั้งต่อไป</p>
      </ConfirmDialog>
    </Card>
  );
}

function UnlinkLineCard({ user }: { user: EditableUser }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const busy = useRef(false);

  async function invite(reason?: string) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setNotice(null);
    try {
      const result = await issueLineLinkInviteAction({ userId: user.id, reason: reason ?? "" });
      setInviting(false);
      if (result.ok) {
        setInviteUrl(result.url);
        setCopied(false);
      } else {
        setNotice({ tone: "error", text: result.message });
      }
    } catch {
      setInviting(false);
      setNotice({ tone: "error", text: "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง" });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  async function copyInvite() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
    } catch {
      setCopied(false);
      setNotice({ tone: "error", text: "คัดลอกไม่สำเร็จ ให้เลือกลิงก์แล้วคัดลอกเอง" });
    }
  }

  async function unlink(reason?: string) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      const result = await unlinkLineAction({ userId: user.id, reason: reason ?? "" });
      setConfirming(false);
      if (result.ok) {
        setNotice({ tone: "success", text: `ปลด LINE ของ ${user.name} แล้ว และออกจากระบบทุกเครื่องของผู้ใช้แล้ว` });
        router.refresh();
      } else {
        setNotice({ tone: "error", text: result.message });
      }
    } catch {
      setConfirming(false);
      setNotice({ tone: "error", text: "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง" });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <Card>
      <div className={styles.cardHead}>
        <span className={styles.iconTileLine} aria-hidden="true">
          <MessageCircle size={24} strokeWidth={2} />
        </span>
        <div className={styles.headText}>
          <h2>LINE</h2>
          <p className={styles.cardSubtitle}>สถานะการเชื่อมต่อบัญชี LINE สำหรับเข้าสู่ระบบ</p>
        </div>
        <span className={user.lineLinked ? styles.lineOn : styles.lineOff}>
          {user.lineLinked ? (
            <CheckCircle2 size={18} strokeWidth={2.2} aria-hidden="true" />
          ) : (
            <CircleDashed size={18} strokeWidth={2} aria-hidden="true" />
          )}
          <span>{user.lineLinked ? "ผูก LINE แล้ว" : "ยังไม่ได้ผูก LINE"}</span>
        </span>
      </div>

      <div className={styles.form}>
        {user.lineLinked ? (
          <>
            <div className={styles.lineLinkedBox}>
              <ShieldCheck size={22} strokeWidth={2} className={styles.lineLinkedIcon} aria-hidden="true" />
              <div className={styles.lineLinkedCopy}>
                <p className={styles.lineLinkedTitle}>ผูก LINE แล้ว เข้าสู่ระบบด้วย LINE ได้</p>
                {user.lineDisplayName ? <p className={styles.lineLinkedDesc}>ชื่อใน LINE: {user.lineDisplayName}</p> : null}
                <p className={styles.lineLinkedDesc}>
                  หากต้องการเปลี่ยนบัญชี LINE ให้กดปลด LINE ด้านล่าง แล้วให้เจ้าของบัญชีไปผูกใหม่ที่หน้าความปลอดภัย
                </p>
              </div>
            </div>
            {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
            <div className={styles.cardActionsEnd}>
              <Button variant="destructive" icon={Link2Off} onClick={() => setConfirming(true)}>
                ปลด LINE
              </Button>
            </div>
            <ConfirmDialog
              open={confirming}
              title={`ปลด LINE ของ ${user.name}`}
              confirmLabel="ยืนยันการปลด"
              requireReason
              pending={pending}
              onCancel={() => setConfirming(false)}
              onConfirm={unlink}
            >
              <p>ผู้ใช้จะถูกออกจากระบบทุกเครื่อง และเข้าด้วย LINE นี้ไม่ได้อีก จนกว่าจะผูกใหม่</p>
            </ConfirmDialog>
          </>
        ) : (
          <>
            <ol className={styles.inviteSteps}>
              <li>สร้างลิงก์ผูก LINE</li>
              <li>ให้เจ้าหน้าที่สแกนคิวอาร์ด้วยโทรศัพท์ตัวเอง</li>
              <li>ให้เขากดยืนยันใน LINE</li>
            </ol>
            {inviteUrl ? (
              <div className={styles.qrPanel}>
                <QRCodeSVG
                  value={inviteUrl}
                  size={220}
                  bgColor="#ffffff"
                  fgColor="#0f172a"
                  title={`คิวอาร์ผูก LINE ของ ${user.name}`}
                  data-qr-value={inviteUrl}
                />
                <p className={styles.qrCaption}>ให้เจ้าหน้าที่สแกนด้วยโทรศัพท์ตัวเอง ใช้ได้ 10 นาที ครั้งเดียว</p>
                <p className={styles.inviteUrl}>{inviteUrl}</p>
                <div className={styles.cardActionsEnd}>
                  <Button variant="secondary" icon={Copy} onClick={() => void copyInvite()}>
                    {copied ? "คัดลอกลิงก์แล้ว" : "คัดลอกลิงก์"}
                  </Button>
                </div>
              </div>
            ) : (
              <div className={styles.cardActionsEnd}>
                <Button icon={QrCode} onClick={() => setInviting(true)}>
                  สร้างลิงก์ผูก LINE
                </Button>
              </div>
            )}
            {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
            <ConfirmDialog
              open={inviting}
              title={`สร้างลิงก์ผูก LINE ของ ${user.name}`}
              confirmLabel="ยืนยันการสร้างลิงก์"
              requireReason
              pending={pending}
              onCancel={() => setInviting(false)}
              onConfirm={invite}
            >
              <p>เจ้าหน้าที่จะสแกนคิวอาร์บนโทรศัพท์ตัวเอง ลิงก์ใช้ได้ 10 นาทีครั้งเดียว และไม่เปิดหลังบ้านให้เขา</p>
            </ConfirmDialog>
          </>
        )}
      </div>
    </Card>
  );
}
