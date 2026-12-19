"use client";

import {
  BookUser,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  FileBadge,
  FileEdit,
  Globe,
  History,
  LayoutTemplate,
  Plus,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Target,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { ABOUT_DIRECTORY_ICONS, ABOUT_LIMITS } from "@/modules/site-content/about";
import type { AboutDirectoryIcon, AboutSetting } from "@/modules/site-content/about";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { LinkButton } from "@/ui/LinkButton";
import { discardAboutDraftAction, publishAboutAction, saveAboutAction } from "../../actions";
import siteStyles from "../../site.module.css";
import { AboutMediaUploader } from "./AboutMediaUploader";
import { PersonListEditor } from "./PersonListEditor";
import styles from "./about-admin.module.css";

const ICON_OPTIONS: { value: AboutDirectoryIcon; label: string; icon: LucideIcon }[] = [
  { value: "users", label: "กลุ่มคณะบุคคล", icon: Users },
  { value: "shield", label: "ตรวจสอบ / กำกับดูแล", icon: ShieldCheck },
  { value: "userCheck", label: "ที่ปรึกษา / บุคคลสำคัญ", icon: UserCheck },
  { value: "building", label: "องค์กร / ตำแหน่งอื่น ๆ", icon: Building2 },
];

const SECTION_LINKS: { id: string; label: string; icon: LucideIcon }[] = [
  { id: "sec-hero", label: "ส่วนหัวหน้า", icon: LayoutTemplate },
  { id: "sec-history", label: "01 ประวัติความเป็นมา", icon: History },
  { id: "sec-vision", label: "02 วิสัยทัศน์และพันธกิจ", icon: Target },
  { id: "sec-board", label: "03 คณะกรรมการ", icon: Users },
  { id: "sec-directory", label: "04 ทำเนียบ", icon: BookUser },
  { id: "sec-docs", label: "05 ใบอนุญาตและการจดทะเบียน", icon: FileBadge },
];

function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  const current = next[index]!;
  next[index] = next[target]!;
  next[target] = current;
  return next;
}

function StudioInput({
  label,
  value,
  placeholder,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  placeholder?: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className={styles.fieldGroup}>
      <label htmlFor={id} className={styles.fieldLabel}>
        {label}
      </label>
      <input
        id={id}
        type="text"
        className={styles.personInput}
        placeholder={placeholder}
        value={value}
        disabled={disabled}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function StudioTextarea({
  label,
  value,
  rows,
  placeholder,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  rows: number;
  placeholder?: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className={styles.fieldGroup}>
      <label htmlFor={id} className={styles.fieldLabel}>
        {label}
      </label>
      <textarea
        id={id}
        rows={rows}
        className={styles.studioTextarea}
        placeholder={placeholder}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function OrderControls({
  index,
  length,
  disabled,
  deleteLabel,
  onMoveUp,
  onMoveDown,
  onDelete,
}: {
  index: number;
  length: number;
  disabled: boolean;
  deleteLabel: string;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
}) {
  return (
    <div className={styles.cardControls}>
      <div className={styles.moveGroup}>
        <button
          type="button"
          className={styles.iconBtn}
          aria-label="เลื่อนขึ้น"
          title="เลื่อนขึ้น"
          disabled={disabled || index === 0}
          onClick={onMoveUp}
        >
          <ChevronUp size={16} strokeWidth={2.2} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={styles.iconBtn}
          aria-label="เลื่อนลง"
          title="เลื่อนลง"
          disabled={disabled || index === length - 1}
          onClick={onMoveDown}
        >
          <ChevronDown size={16} strokeWidth={2.2} aria-hidden="true" />
        </button>
      </div>
      <button
        type="button"
        className={`${styles.iconBtn} ${styles.iconBtnDanger}`}
        aria-label={deleteLabel}
        title={deleteLabel}
        disabled={disabled}
        onClick={onDelete}
      >
        <Trash2 size={15} strokeWidth={2.1} aria-hidden="true" />
      </button>
    </div>
  );
}

/** ฟอร์มจัดการหน้า /about ครบ 5 ส่วน บันทึกเป็นฉบับร่างก่อน แล้วผู้เผยแพร่อีกคนตรวจและเผยแพร่ */
export function AboutEditor({
  initial,
  hasDraft,
  hasPublished,
  canManage,
  canPublish,
  isLastEditor,
  lastEditorText,
}: {
  initial: AboutSetting;
  hasDraft: boolean;
  hasPublished: boolean;
  canManage: boolean;
  canPublish: boolean;
  isLastEditor: boolean;
  lastEditorText: string | null;
}) {
  const router = useRouter();
  const timelineIdBase = useId();
  const [data, setData] = useState<AboutSetting>(initial);
  const [missionText, setMissionText] = useState(() => initial.mission.join("\n"));
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<string>(SECTION_LINKS[0]!.id);
  const busy = useRef(false);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const elements = SECTION_LINKS.map((link) => document.getElementById(link.id)).filter(
      (el): el is HTMLElement => el !== null,
    );
    if (elements.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) setActiveSection(visible[0].target.id);
      },
      { rootMargin: "-140px 0px -55% 0px", threshold: 0 },
    );
    for (const el of elements) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const disabled = !canManage;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy.current || disabled) return;
    busy.current = true;
    setSaving(true);
    setNotice(null);
    const payload: AboutSetting = {
      ...data,
      heroBannerMediaId: null,
      mission: missionText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0),
    };
    try {
      const result = await saveAboutAction(payload);
      if (result.ok) {
        setData(payload);
        setNotice({
          tone: "success",
          text: hasPublished
            ? "บันทึกฉบับร่างแล้ว เว็บยังแสดงฉบับเดิมจนกว่าผู้เผยแพร่อีกคนจะเผยแพร่"
            : "บันทึกฉบับร่างแล้ว ยังไม่แสดงบนเว็บจนกว่าผู้เผยแพร่อีกคนจะเผยแพร่",
        });
        router.refresh();
      } else {
        setNotice({ tone: "error", text: result.message });
      }
    } catch {
      setNotice({ tone: "error", text: "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง" });
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  async function publish() {
    if (busy.current) return;
    busy.current = true;
    setPublishing(true);
    setNotice(null);
    try {
      const result = await publishAboutAction();
      if (result.ok) {
        setNotice({ tone: "success", text: "เผยแพร่หน้าเกี่ยวกับเราเรียบร้อยแล้ว หน้าเว็บสาธารณะอัปเดตทันที" });
        router.refresh();
      } else {
        setNotice({ tone: "error", text: result.message });
      }
    } catch {
      setNotice({ tone: "error", text: "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง" });
    } finally {
      busy.current = false;
      setPublishing(false);
    }
  }

  async function discardDraft() {
    if (busy.current) return;
    busy.current = true;
    setDiscarding(true);
    setNotice(null);
    try {
      const result = await discardAboutDraftAction();
      if (result.ok) {
        setDiscardOpen(false);
        setNotice({ tone: "success", text: "ทิ้งฉบับร่างแล้ว กำลังกลับไปใช้ฉบับที่แสดงอยู่บนเว็บ" });
        router.refresh();
      } else {
        setDiscardOpen(false);
        setNotice({ tone: "error", text: result.message });
      }
    } catch {
      setDiscardOpen(false);
      setNotice({ tone: "error", text: "เชื่อมต่อไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง" });
    } finally {
      busy.current = false;
      setDiscarding(false);
    }
  }

  const StateIcon = hasDraft ? FileEdit : CheckCircle2;
  const stateLabel = hasDraft ? "ฉบับร่างรอเผยแพร่" : hasPublished ? "แสดงอยู่" : "ยังไม่เคยตั้งค่า (เว็บใช้ข้อความตัวอย่าง)";
  const badgeStatus = hasDraft ? "draft" : hasPublished ? "published" : undefined;
  const sectionCounts: Record<string, number | undefined> = {
    "sec-history": data.timeline.length,
    "sec-board": data.committees.length,
    "sec-directory": data.directories.length,
    "sec-docs": data.documents.length,
  };

  return (
    <div className={styles.stack}>
      <section className={styles.statusBar} aria-label="สถานะการเผยแพร่หน้าเกี่ยวกับเรา">
        <div className={styles.statusTop}>
          <span className={siteStyles.badge} data-status={badgeStatus}>
            <StateIcon size={16} strokeWidth={2.2} aria-hidden="true" />
            {stateLabel}
          </span>
          {lastEditorText ? <p className={siteStyles.note}>{lastEditorText}</p> : null}
        </div>
        <div className={styles.statusActions}>
          <LinkButton href="/app/site/about/preview" variant="secondary" icon={Eye}>
            ดูตัวอย่างฉบับร่าง
          </LinkButton>
          <LinkButton href="/about" variant="secondary" icon={Globe} newTab>
            เปิดหน้าจริง
          </LinkButton>
          {hasDraft && canPublish ? (
            <Button icon={Send} pending={publishing} disabled={isLastEditor} onClick={publish}>
              เผยแพร่ฉบับร่างนี้
            </Button>
          ) : null}
          {hasDraft && hasPublished && canManage ? (
            <Button variant="secondary" icon={RotateCcw} disabled={saving || publishing || discarding} onClick={() => setDiscardOpen(true)}>
              ทิ้งฉบับร่าง
            </Button>
          ) : null}
        </div>
      </section>

      {hasDraft && canPublish && isLastEditor ? (
        <Banner tone="warning">คุณเป็นผู้แก้ไขล่าสุดของหน้านี้ จึงเผยแพร่เองไม่ได้ กรุณาให้ผู้เผยแพร่อีกคนตรวจและเผยแพร่</Banner>
      ) : null}

      {notice ? <Banner tone={notice.tone}>{notice.text}</Banner> : null}

      <div className={styles.layout}>
        <nav className={styles.toc} aria-label="ไปยังส่วนของฟอร์ม">
          <p className={styles.tocTitle}>ส่วนของหน้า</p>
          <ul className={styles.tocList}>
            {SECTION_LINKS.map((link) => {
              const Icon = link.icon;
              const count = sectionCounts[link.id];
              return (
                <li key={link.id}>
                  <a
                    href={`#${link.id}`}
                    className={styles.tocLink}
                    data-active={activeSection === link.id ? "true" : undefined}
                    onClick={() => setActiveSection(link.id)}
                  >
                    <Icon size={16} strokeWidth={2} aria-hidden="true" />
                    <span className={styles.tocText}>{link.label}</span>
                    {count !== undefined ? <span className={styles.tocCount}>{count}</span> : null}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>

        <form onSubmit={save} className={`${styles.stack} ${styles.formCol}`} noValidate>
          {/* การ์ดส่วนหัวหน้าเกี่ยวกับเรา */}
          <section id="sec-hero" className={styles.sectionCard} aria-labelledby="sec-hero-title">
            <div className={styles.sectionHead}>
              <h2 id="sec-hero-title" className={styles.sectionTitle}>
                <LayoutTemplate size={20} strokeWidth={2} aria-hidden="true" />
                ส่วนหัวหน้าเกี่ยวกับเรา
              </h2>
            </div>
            <div className={styles.twoCol}>
              <StudioInput
                label="ข้อความรองใต้หัวข้อ (ไม่บังคับ)"
                placeholder="เช่น มูลนิธิเพื่อสาธารณกุศลและสืบสานประเพณี"
                value={data.heroSubtitle}
                disabled={disabled}
                onChange={(val) => setData((prev) => ({ ...prev, heroSubtitle: val }))}
              />
              <StudioInput
                label="คำโปรยใต้หัวข้อ (ไม่บังคับ)"
                placeholder="เช่น ร่วมสืบสานคุณธรรม สืบทอดประเพณีอันดีงาม"
                value={data.heroTagline}
                disabled={disabled}
                onChange={(val) => setData((prev) => ({ ...prev, heroTagline: val }))}
              />
            </div>
          </section>

          {/* 01 ประวัติความเป็นมา */}
          <section id="sec-history" className={styles.sectionCard} aria-labelledby="sec-history-title">
            <div className={styles.sectionHead}>
              <h2 id="sec-history-title" className={styles.sectionTitle}>
                <History size={20} strokeWidth={2} aria-hidden="true" />
                01 ประวัติความเป็นมา
              </h2>
            </div>

            <div className={styles.splitCol}>
              <div className={styles.fieldStack}>
                <AboutMediaUploader
                  label="ภาพประกอบประวัติความเป็นมา"
                  value={data.historyImageMediaId}
                  disabled={disabled}
                  onChange={(mediaId) =>
                    setData((prev) => ({
                      ...prev,
                      historyImageMediaId: mediaId,
                      historyImageAlt: mediaId ? prev.historyImageAlt : "",
                    }))
                  }
                />

                {data.historyImageMediaId ? (
                  <StudioInput
                    label="คำอธิบายภาพประวัติความเป็นมา (ต้องกรอกเมื่อมีภาพ)"
                    placeholder="อธิบายภาพสั้น ๆ สำหรับโปรแกรมอ่านหน้าจอ"
                    value={data.historyImageAlt}
                    disabled={disabled}
                    onChange={(val) => setData((prev) => ({ ...prev, historyImageAlt: val }))}
                  />
                ) : null}
              </div>

              <StudioTextarea
                label="เนื้อหาประวัติความเป็นมา"
                rows={12}
                placeholder="เล่าประวัติการก่อตั้งและความเป็นมาของมูลนิธิ..."
                value={data.history}
                disabled={disabled}
                onChange={(val) => setData((prev) => ({ ...prev, history: val }))}
              />
            </div>

            <div className={styles.subSection}>
              <div className={styles.subSectionHead}>
                <p className={styles.fieldLegend}>
                  ไทม์ไลน์เหตุการณ์สำคัญ
                  <span className={styles.countPill}>
                    {data.timeline.length} / {ABOUT_LIMITS.timeline} รายการ
                  </span>
                </p>
                <div className={styles.rowActions}>
                  <Button
                    variant="secondary"
                    icon={Plus}
                    disabled={disabled || data.timeline.length >= ABOUT_LIMITS.timeline}
                    onClick={() => setData((prev) => ({ ...prev, timeline: [...prev.timeline, { year: "", description: "" }] }))}
                  >
                    เพิ่มรายการไทม์ไลน์
                  </Button>
                </div>
              </div>

              {data.timeline.length > 0 ? (
                <div className={styles.personTable}>
                  <div className={styles.timelineTableHead} aria-hidden="true">
                    <span className={styles.personColCenter}>#</span>
                    <span>ปี พ.ศ.</span>
                    <span>รายละเอียดเหตุการณ์</span>
                    <span className={styles.personColRight}>จัดการ</span>
                  </div>
                  <ul className={styles.personList}>
                    {data.timeline.map((item, index) => {
                      const yearId = `${timelineIdBase}-year-${index}`;
                      const descId = `${timelineIdBase}-desc-${index}`;
                      return (
                        <li key={index} className={styles.timelineRow}>
                          <span className={styles.personIndex} aria-hidden="true">
                            {index + 1}
                          </span>
                          <div className={styles.personField}>
                            <label htmlFor={yearId} className={styles.personMobileLabel}>
                              ปี พ.ศ. เหตุการณ์ที่ {index + 1}
                            </label>
                            <input
                              id={yearId}
                              type="text"
                              className={styles.personInput}
                              placeholder="เช่น พ.ศ. 2495"
                              value={item.year}
                              disabled={disabled}
                              autoComplete="off"
                              onChange={(e) =>
                                setData((prev) => ({
                                  ...prev,
                                  timeline: prev.timeline.map((row, i) => (i === index ? { ...row, year: e.target.value } : row)),
                                }))
                              }
                            />
                          </div>
                          <div className={styles.personField}>
                            <label htmlFor={descId} className={styles.personMobileLabel}>
                              รายละเอียดเหตุการณ์ที่ {index + 1}
                            </label>
                            <input
                              id={descId}
                              type="text"
                              className={styles.personInput}
                              placeholder="รายละเอียดเหตุการณ์สำคัญ"
                              value={item.description}
                              disabled={disabled}
                              autoComplete="off"
                              onChange={(e) =>
                                setData((prev) => ({
                                  ...prev,
                                  timeline: prev.timeline.map((row, i) => (i === index ? { ...row, description: e.target.value } : row)),
                                }))
                              }
                            />
                          </div>
                          <div className={styles.personControls}>
                            <OrderControls
                              index={index}
                              length={data.timeline.length}
                              disabled={disabled}
                              deleteLabel="ลบ"
                              onMoveUp={() => setData((prev) => ({ ...prev, timeline: moveItem(prev.timeline, index, -1) }))}
                              onMoveDown={() => setData((prev) => ({ ...prev, timeline: moveItem(prev.timeline, index, 1) }))}
                              onDelete={() => setData((prev) => ({ ...prev, timeline: prev.timeline.filter((_, i) => i !== index) }))}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : (
                <p className={siteStyles.note}>ยังไม่มีรายการไทม์ไลน์</p>
              )}
            </div>
          </section>

          {/* 02 วิสัยทัศน์และพันธกิจ */}
          <section id="sec-vision" className={styles.sectionCard} aria-labelledby="sec-vision-title">
            <div className={styles.sectionHead}>
              <h2 id="sec-vision-title" className={styles.sectionTitle}>
                <Target size={20} strokeWidth={2} aria-hidden="true" />
                02 วิสัยทัศน์และพันธกิจ
              </h2>
            </div>
            <div className={styles.twoCol}>
              <StudioTextarea
                label="วิสัยทัศน์"
                rows={6}
                placeholder="ระบุวิสัยทัศน์ของมูลนิธิ..."
                value={data.vision}
                disabled={disabled}
                onChange={(val) => setData((prev) => ({ ...prev, vision: val }))}
              />
              <StudioTextarea
                label="พันธกิจ (บรรทัดละ 1 ข้อ)"
                rows={6}
                placeholder={"ข้อที่ 1...\nข้อที่ 2...\nข้อที่ 3..."}
                value={missionText}
                disabled={disabled}
                onChange={setMissionText}
              />
            </div>
          </section>

          {/* 03 คณะกรรมการ */}
          <section id="sec-board" className={styles.sectionCard} aria-labelledby="sec-board-title">
            <div className={styles.sectionHead}>
              <h2 id="sec-board-title" className={styles.sectionTitle}>
                <Users size={20} strokeWidth={2} aria-hidden="true" />
                03 คณะกรรมการ
              </h2>
            </div>

            <div className={styles.highlightBox}>
              <div className={styles.twoCol}>
                <StudioInput
                  label="ชื่อบนแถบคณะกรรมการ"
                  placeholder="เช่น คุณสมชาย ใจดี"
                  value={data.chairpersonName}
                  disabled={disabled}
                  onChange={(val) => setData((prev) => ({ ...prev, chairpersonName: val }))}
                />
                <StudioInput
                  label="ตำแหน่งบนแถบคณะกรรมการ (ไม่บังคับ)"
                  placeholder="เช่น ประธานกรรมการ"
                  value={data.chairpersonRole}
                  disabled={disabled}
                  onChange={(val) => setData((prev) => ({ ...prev, chairpersonRole: val }))}
                />
              </div>
            </div>

            <div className={styles.subSection}>
              <div className={styles.subSectionHead}>
                <p className={styles.fieldLegend}>
                  คณะกรรมการชุดต่าง ๆ
                  <span className={styles.countPill}>
                    {data.committees.length} / {ABOUT_LIMITS.committees} ชุด
                  </span>
                </p>
                <div className={styles.rowActions}>
                  <Button
                    variant="secondary"
                    icon={Plus}
                    disabled={disabled || data.committees.length >= ABOUT_LIMITS.committees}
                    onClick={() => setData((prev) => ({ ...prev, committees: [...prev.committees, { title: "", members: [] }] }))}
                  >
                    เพิ่มชุดคณะกรรมการ
                  </Button>
                </div>
              </div>

              {data.committees.length > 0 ? (
                <ul className={styles.itemList}>
                  {data.committees.map((group, index) => (
                    <li key={index} className={styles.itemBox}>
                      <div className={styles.itemHead}>
                        <div className={styles.itemTitleWrap}>
                          <span className={styles.itemLabel}>ชุดที่ {index + 1}</span>
                          {group.title ? <span className={styles.itemTitlePreview}>{group.title}</span> : null}
                        </div>
                        <OrderControls
                          index={index}
                          length={data.committees.length}
                          disabled={disabled}
                          deleteLabel="ลบชุดนี้"
                          onMoveUp={() => setData((prev) => ({ ...prev, committees: moveItem(prev.committees, index, -1) }))}
                          onMoveDown={() => setData((prev) => ({ ...prev, committees: moveItem(prev.committees, index, 1) }))}
                          onDelete={() => setData((prev) => ({ ...prev, committees: prev.committees.filter((_, i) => i !== index) }))}
                        />
                      </div>
                      <StudioInput
                        label={`ชื่อชุดคณะกรรมการ ชุดที่ ${index + 1}`}
                        placeholder="เช่น คณะกรรมการบริหาร"
                        value={group.title}
                        disabled={disabled}
                        onChange={(val) =>
                          setData((prev) => ({
                            ...prev,
                            committees: prev.committees.map((item, i) => (i === index ? { ...item, title: val } : item)),
                          }))
                        }
                      />
                      <PersonListEditor
                        groupLabel={`ชุดที่ ${index + 1}`}
                        members={group.members}
                        disabled={disabled}
                        onChange={(members) =>
                          setData((prev) => ({
                            ...prev,
                            committees: prev.committees.map((item, i) => (i === index ? { ...item, members } : item)),
                          }))
                        }
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={siteStyles.note}>ยังไม่มีชุดคณะกรรมการ</p>
              )}
            </div>
          </section>

          {/* 04 ทำเนียบ */}
          <section id="sec-directory" className={styles.sectionCard} aria-labelledby="sec-directory-title">
            <div className={styles.sectionHead}>
              <h2 id="sec-directory-title" className={styles.sectionTitle}>
                <BookUser size={20} strokeWidth={2} aria-hidden="true" />
                04 ทำเนียบ
              </h2>
            </div>

            <div className={styles.subSection}>
              <div className={styles.subSectionHead}>
                <p className={styles.fieldLegend}>
                  กลุ่มทำเนียบ
                  <span className={styles.countPill}>
                    {data.directories.length} / {ABOUT_LIMITS.directories} กลุ่ม
                  </span>
                </p>
                <div className={styles.rowActions}>
                  <Button
                    variant="secondary"
                    icon={Plus}
                    disabled={disabled || data.directories.length >= ABOUT_LIMITS.directories}
                    onClick={() =>
                      setData((prev) => ({
                        ...prev,
                        directories: [
                          ...prev.directories,
                          {
                            title: "",
                            summary: "",
                            icon: ABOUT_DIRECTORY_ICONS[prev.directories.length % ABOUT_DIRECTORY_ICONS.length] ?? "users",
                            members: [],
                          },
                        ],
                      }))
                    }
                  >
                    เพิ่มกลุ่มทำเนียบ
                  </Button>
                </div>
              </div>

              {data.directories.length > 0 ? (
                <ul className={styles.itemList}>
                  {data.directories.map((group, index) => (
                    <li key={index} className={styles.itemBox}>
                      <div className={styles.itemHead}>
                        <div className={styles.itemTitleWrap}>
                          <span className={styles.itemLabel}>กลุ่มทำเนียบที่ {index + 1}</span>
                          {group.title ? <span className={styles.itemTitlePreview}>{group.title}</span> : null}
                        </div>
                        <OrderControls
                          index={index}
                          length={data.directories.length}
                          disabled={disabled}
                          deleteLabel="ลบกลุ่มนี้"
                          onMoveUp={() => setData((prev) => ({ ...prev, directories: moveItem(prev.directories, index, -1) }))}
                          onMoveDown={() => setData((prev) => ({ ...prev, directories: moveItem(prev.directories, index, 1) }))}
                          onDelete={() => setData((prev) => ({ ...prev, directories: prev.directories.filter((_, i) => i !== index) }))}
                        />
                      </div>

                      <div className={styles.twoCol}>
                        <StudioInput
                          label={`ชื่อกลุ่มทำเนียบ กลุ่มที่ ${index + 1}`}
                          placeholder="เช่น คณะที่ปรึกษากิตติมศักดิ์"
                          value={group.title}
                          disabled={disabled}
                          onChange={(val) =>
                            setData((prev) => ({
                              ...prev,
                              directories: prev.directories.map((item, i) => (i === index ? { ...item, title: val } : item)),
                            }))
                          }
                        />
                        <StudioInput
                          label={`คำอธิบายสั้น กลุ่มที่ ${index + 1} (ไม่บังคับ)`}
                          placeholder="คำอธิบายสั้น ๆ ของกลุ่มนี้"
                          value={group.summary}
                          disabled={disabled}
                          onChange={(val) =>
                            setData((prev) => ({
                              ...prev,
                              directories: prev.directories.map((item, i) => (i === index ? { ...item, summary: val } : item)),
                            }))
                          }
                        />
                      </div>

                      <div className={styles.fieldGroup}>
                        <p className={styles.fieldLabel}>ไอคอนของการ์ดกลุ่มที่ {index + 1}</p>
                        <div className={styles.iconChoices} role="group" aria-label={`เลือกไอคอนของกลุ่มที่ ${index + 1}`}>
                          {ICON_OPTIONS.map((option) => {
                            const Icon = option.icon;
                            const selected = group.icon === option.value;
                            return (
                              <button
                                key={option.value}
                                type="button"
                                className={styles.iconChoice}
                                aria-pressed={selected}
                                disabled={disabled}
                                onClick={() =>
                                  setData((prev) => ({
                                    ...prev,
                                    directories: prev.directories.map((item, i) => (i === index ? { ...item, icon: option.value } : item)),
                                  }))
                                }
                              >
                                <Icon size={18} strokeWidth={2} aria-hidden="true" />
                                <span>{option.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <PersonListEditor
                        groupLabel={`กลุ่มทำเนียบที่ ${index + 1}`}
                        members={group.members}
                        disabled={disabled}
                        onChange={(members) =>
                          setData((prev) => ({
                            ...prev,
                            directories: prev.directories.map((item, i) => (i === index ? { ...item, members } : item)),
                          }))
                        }
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={siteStyles.note}>ยังไม่มีกลุ่มทำเนียบ</p>
              )}
            </div>
          </section>

          {/* 05 ใบอนุญาตและการจดทะเบียน */}
          <section id="sec-docs" className={styles.sectionCard} aria-labelledby="sec-docs-title">
            <div className={styles.sectionHead}>
              <h2 id="sec-docs-title" className={styles.sectionTitle}>
                <FileBadge size={20} strokeWidth={2} aria-hidden="true" />
                05 ใบอนุญาตและการจดทะเบียน
              </h2>
            </div>

            <div className={styles.subSection}>
              <div className={styles.subSectionHead}>
                <p className={styles.fieldLegend}>
                  รายการเอกสาร
                  <span className={styles.countPill}>
                    {data.documents.length} / {ABOUT_LIMITS.documents} ใบ
                  </span>
                </p>
                <div className={styles.rowActions}>
                  <Button
                    variant="secondary"
                    icon={Plus}
                    disabled={disabled || data.documents.length >= ABOUT_LIMITS.documents}
                    onClick={() => setData((prev) => ({ ...prev, documents: [...prev.documents, { title: "", mediaId: "" }] }))}
                  >
                    เพิ่มเอกสาร
                  </Button>
                </div>
              </div>

              {data.documents.length > 0 ? (
                <ul className={`${styles.itemList} ${styles.itemGrid}`}>
                  {data.documents.map((doc, index) => (
                    <li key={index} className={styles.itemBox}>
                      <div className={styles.itemHead}>
                        <div className={styles.itemTitleWrap}>
                          <span className={styles.itemLabel}>เอกสารที่ {index + 1}</span>
                          {doc.title ? <span className={styles.itemTitlePreview}>{doc.title}</span> : null}
                        </div>
                        <OrderControls
                          index={index}
                          length={data.documents.length}
                          disabled={disabled}
                          deleteLabel="ลบเอกสารนี้"
                          onMoveUp={() => setData((prev) => ({ ...prev, documents: moveItem(prev.documents, index, -1) }))}
                          onMoveDown={() => setData((prev) => ({ ...prev, documents: moveItem(prev.documents, index, 1) }))}
                          onDelete={() => setData((prev) => ({ ...prev, documents: prev.documents.filter((_, i) => i !== index) }))}
                        />
                      </div>
                      <StudioInput
                        label={`ชื่อเอกสาร ลำดับที่ ${index + 1}`}
                        placeholder="เช่น ใบอนุญาตจัดตั้งมูลนิธิ"
                        value={doc.title}
                        disabled={disabled}
                        onChange={(val) =>
                          setData((prev) => ({
                            ...prev,
                            documents: prev.documents.map((item, i) => (i === index ? { ...item, title: val } : item)),
                          }))
                        }
                      />
                      <AboutMediaUploader
                        label={`ภาพเอกสาร ลำดับที่ ${index + 1}`}
                        value={doc.mediaId || null}
                        disabled={disabled}
                        onChange={(mediaId) =>
                          setData((prev) => ({
                            ...prev,
                            documents: prev.documents.map((item, i) => (i === index ? { ...item, mediaId: mediaId ?? "" } : item)),
                          }))
                        }
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={siteStyles.note}>ยังไม่มีเอกสารใบอนุญาต</p>
              )}
            </div>
          </section>

          <div className={styles.footerBar}>
            <Button type="submit" icon={Save} pending={saving} disabled={disabled}>
              บันทึกฉบับร่าง
            </Button>
            {hasDraft && canPublish ? (
              <Button icon={Send} pending={publishing} disabled={isLastEditor} onClick={publish}>
                เผยแพร่ฉบับร่างนี้
              </Button>
            ) : null}
          </div>
        </form>
      </div>

      <ConfirmDialog
        open={discardOpen}
        title="ทิ้งฉบับร่างของหน้าเกี่ยวกับเรา แล้วกลับไปใช้ฉบับที่แสดงอยู่บนเว็บ?"
        confirmLabel="ยืนยันการทิ้งฉบับร่าง"
        pending={discarding}
        onCancel={() => setDiscardOpen(false)}
        onConfirm={discardDraft}
      >
        <p>การแก้ไขในฉบับร่างจะถูกยกเลิก ส่วนข้อมูลที่แสดงอยู่บนหน้าเว็บสาธารณะจะไม่เปลี่ยนแปลง</p>
      </ConfirmDialog>
    </div>
  );
}
