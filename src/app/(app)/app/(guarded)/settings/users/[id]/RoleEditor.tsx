"use client";

import { Eye, EyeOff, KeyRound, Save, UserRound } from "lucide-react";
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
import { assignRolesAction, resetPasswordAction, setUsernameAction } from "../actions";
import { ROLES, identityErrorMessage, roleDescription, roleLabel } from "../labels";
import styles from "../users.module.css";

export type EditableUser = {
  id: string;
  name: string;
  email: string;
  username: string | null;
  roles: { role: Role; approverTier: number | null }[];
};

type Notice = { tone: "success" | "error"; text: string };

export function RoleEditor({ user }: { user: EditableUser }) {
  return (
    <>
      <UsernameCard user={user} />
      <RolesCard user={user} />
      <ResetPasswordCard user={user} />
    </>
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
      <h2>ชื่อสำหรับเข้าสู่ระบบ</h2>
      <p>ผู้ใช้พิมพ์ชื่อนี้แทนอีเมล อีเมลของบัญชีนี้คือ {user.email} รหัสผ่านเดิมยังใช้ได้</p>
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
        <Button icon={UserRound} onClick={requestSave}>
          บันทึกชื่อผู้ใช้
        </Button>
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
      <h2>บทบาท</h2>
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
      <Button icon={Save} onClick={requestSave}>
        บันทึกบทบาท
      </Button>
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
      <h2>รหัสผ่าน</h2>
      <p>ใช้เมื่อผู้ใช้ลืมรหัสผ่าน ระบบไม่ส่งอีเมล กรุณาแจ้งรหัสผ่านใหม่ให้ผู้ใช้ด้วยตนเอง</p>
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
        <Button variant="secondary" icon={show ? EyeOff : Eye} onClick={() => setShow((shown) => !shown)}>
          {show ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
        </Button>
        {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}
        <Button icon={KeyRound} onClick={requestReset}>
          ตั้งรหัสผ่านใหม่
        </Button>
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
