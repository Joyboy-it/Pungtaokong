"use client";

import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Search,
  SlidersHorizontal,
  UserX,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { Role } from "@/modules/identity";
import { ROLES, roleLabel } from "./labels";
import styles from "./users.module.css";

export type DirectoryUser = {
  id: string;
  name: string;
  email: string;
  username: string | null;
  lineLinked: boolean;
  lineDisplayName: string | null;
  roles: { role: Role; approverTier: number | null }[];
};

type LineFilter = "all" | "linked" | "unlinked";
type RoleFilter = "all" | "none" | Role;

const PAGE_SIZE = 10;

function initial(name: string): string {
  const trimmed = name.trim();
  return trimmed ? [...trimmed][0] : "?";
}

function formatRole(r: { role: Role; approverTier: number | null }): string {
  return `${roleLabel(r.role)}${r.approverTier !== null ? ` ระดับ ${r.approverTier}` : ""}`;
}

export function UsersDirectory({ users }: { users: DirectoryUser[] }) {
  const [query, setQuery] = useState("");
  const [lineFilter, setLineFilter] = useState<LineFilter>("all");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [page, setPage] = useState(1);

  const lineLinkedCount = useMemo(() => users.filter((u) => u.lineLinked).length, [users]);
  const lineUnlinkedCount = users.length - lineLinkedCount;
  const withoutRoleCount = useMemo(() => users.filter((u) => u.roles.length === 0).length, [users]);

  const roleOptions = useMemo(() => {
    const seen = new Set<Role>(ROLES);
    for (const user of users) {
      for (const r of user.roles) seen.add(r.role);
    }
    return [...seen];
  }, [users]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((user) => {
      if (lineFilter === "linked" && !user.lineLinked) return false;
      if (lineFilter === "unlinked" && user.lineLinked) return false;
      if (roleFilter === "none" && user.roles.length > 0) return false;
      if (roleFilter !== "all" && roleFilter !== "none" && !user.roles.some((r) => r.role === roleFilter)) {
        return false;
      }
      if (!q) return true;
      const haystack = `${user.name} ${user.username ?? ""} ${user.email}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [users, query, lineFilter, roleFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const visible = filtered.slice(startIndex, startIndex + PAGE_SIZE);
  const isAllActive = query.trim() === "" && lineFilter === "all" && roleFilter === "all";

  function resetAll() {
    setQuery("");
    setLineFilter("all");
    setRoleFilter("all");
    setPage(1);
  }

  function applyLineFilter(next: LineFilter) {
    setLineFilter(next);
    setPage(1);
  }

  function applyRoleFilter(next: RoleFilter) {
    setRoleFilter(next);
    setPage(1);
  }

  if (users.length === 0) {
    return (
      <div className={styles.empty}>
        <Users size={36} strokeWidth={1.8} className={styles.emptyIcon} aria-hidden="true" />
        <p>ยังไม่มีผู้ใช้ กดเพิ่มผู้ใช้เพื่อเริ่มต้น</p>
      </div>
    );
  }

  const rangeStart = filtered.length === 0 ? 0 : startIndex + 1;
  const rangeEnd = Math.min(startIndex + PAGE_SIZE, filtered.length);

  return (
    <div className={styles.directoryWrap}>
      {/* การ์ดสรุป 3 ช่อง คลิกกรองตามสถานะ LINE ได้ทันที */}
      <div className={styles.kpiGrid} role="group" aria-label="สรุปจำนวนผู้ใช้">
        <button
          type="button"
          className={lineFilter === "all" ? styles.kpiCardActive : styles.kpiCard}
          onClick={() => applyLineFilter("all")}
          aria-pressed={lineFilter === "all"}
        >
          <span className={styles.kpiIconBlue} aria-hidden="true">
            <Users size={26} strokeWidth={2} />
          </span>
          <span className={styles.kpiBody}>
            <strong className={styles.kpiNumber}>{users.length}</strong>
            <span className={styles.kpiLabel}>ผู้ใช้ทั้งหมด</span>
          </span>
        </button>

        <button
          type="button"
          className={lineFilter === "linked" ? styles.kpiCardLineActive : styles.kpiCard}
          onClick={() => applyLineFilter(lineFilter === "linked" ? "all" : "linked")}
          aria-pressed={lineFilter === "linked"}
        >
          <span className={styles.kpiIconLine} aria-hidden="true">
            <MessageCircle size={26} strokeWidth={2.2} />
          </span>
          <span className={styles.kpiBody}>
            <strong className={styles.kpiNumber}>{lineLinkedCount}</strong>
            <span className={styles.kpiLabel}>ผูก LINE แล้ว</span>
          </span>
        </button>

        <button
          type="button"
          className={lineFilter === "unlinked" ? styles.kpiCardSlateActive : styles.kpiCard}
          onClick={() => applyLineFilter(lineFilter === "unlinked" ? "all" : "unlinked")}
          aria-pressed={lineFilter === "unlinked"}
        >
          <span className={styles.kpiIconSlate} aria-hidden="true">
            <UserX size={26} strokeWidth={2} />
          </span>
          <span className={styles.kpiBody}>
            <strong className={styles.kpiNumber}>{lineUnlinkedCount}</strong>
            <span className={styles.kpiLabel}>
              ยังไม่ได้ผูก LINE{withoutRoleCount > 0 ? ` · ยังไม่มีบทบาท ${withoutRoleCount}` : ""}
            </span>
          </span>
        </button>
      </div>

      {/* แถบค้นหาและตัวกรอง */}
      <div className={styles.toolbar}>
        <div className={styles.searchWrap}>
          <Search size={18} strokeWidth={2} className={styles.searchIcon} aria-hidden="true" />
          <input
            type="search"
            className={styles.searchInput}
            aria-label="ค้นหาชื่อผู้ใช้ หรืออีเมล"
            placeholder="ค้นหาชื่อผู้ใช้ หรืออีเมล..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </div>

        <div className={styles.filterGroup}>
          <button
            type="button"
            className={isAllActive ? styles.filterPillActive : styles.filterPill}
            onClick={resetAll}
            aria-pressed={isAllActive}
          >
            ทั้งหมด
          </button>

          <label className={styles.selectPill}>
            <span className={styles.lineDotSmall} aria-hidden="true">
              <MessageCircle size={13} strokeWidth={2.4} />
            </span>
            <span className={styles.srOnly}>กรองตามสถานะ LINE</span>
            <select
              className={styles.selectControl}
              value={lineFilter}
              onChange={(e) => applyLineFilter(e.target.value as LineFilter)}
            >
              <option value="all">สถานะ LINE: ทั้งหมด</option>
              <option value="linked">ผูก LINE แล้ว</option>
              <option value="unlinked">ยังไม่ได้ผูก LINE</option>
            </select>
          </label>

          <label className={styles.selectPill}>
            <SlidersHorizontal size={16} strokeWidth={2} className={styles.filterIcon} aria-hidden="true" />
            <span className={styles.srOnly}>กรองตามบทบาท</span>
            <select
              className={styles.selectControl}
              value={roleFilter}
              onChange={(e) => applyRoleFilter(e.target.value as RoleFilter)}
            >
              <option value="all">บทบาท: ทั้งหมด</option>
              <option value="none">ยังไม่มีบทบาท</option>
              {roleOptions.map((role) => (
                <option key={role} value={role}>
                  {roleLabel(role)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* ตารางรายชื่อผู้ใช้ในการ์ดเดียว */}
      <div className={styles.tableCard}>
        <div className={styles.tableHead} aria-hidden="true">
          <span>ผู้ใช้</span>
          <span>สถานะ LINE</span>
          <span>บทบาท</span>
          <span>อีเมล / ชื่อผู้ใช้</span>
          <span className={styles.tableHeadEnd}>จัดการ</span>
        </div>

        {visible.length === 0 ? (
          <div className={styles.emptyFiltered}>
            <p>ไม่พบผู้ใช้ที่ตรงกับเงื่อนไขที่ค้นหา</p>
            <button type="button" className={styles.resetButton} onClick={resetAll}>
              แสดงผู้ใช้ทั้งหมด
            </button>
          </div>
        ) : (
          <ul className={styles.tableList}>
            {visible.map((user) => {
              const shownRoles = user.roles.slice(0, 2);
              const extraRoles = user.roles.slice(2);
              const extraTooltip = extraRoles.map(formatRole).join(", ");
              return (
                <li key={user.id} className={styles.tableItem}>
                  <Link href={`/app/settings/users/${user.id}`} className={styles.tableRow}>
                    <span className={styles.userCol}>
                      <span className={styles.avatar} aria-hidden="true">
                        {initial(user.name)}
                      </span>
                      <span className={styles.userText}>
                        <strong className={styles.name}>{user.name}</strong>
                        <span className={styles.userSub}>
                          {user.username ?? "ยังไม่ได้ตั้งชื่อผู้ใช้"} · {user.email}
                        </span>
                      </span>
                    </span>

                    <span className={styles.lineCol}>
                      <span className={user.lineLinked ? styles.lineOn : styles.lineOff}>
                        <span className={user.lineLinked ? styles.lineBadgeIconOn : styles.lineBadgeIconOff} aria-hidden="true">
                          <MessageCircle size={13} strokeWidth={2.4} />
                        </span>
                        <span>{user.lineLinked ? "ผูก LINE แล้ว" : "ยังไม่ได้ผูก LINE"}</span>
                      </span>
                      {user.lineLinked && user.lineDisplayName ? (
                        <span className={styles.lineName}>{user.lineDisplayName}</span>
                      ) : null}
                    </span>

                    <span className={styles.rolesCol}>
                      {user.roles.length === 0 ? (
                        <span className={styles.badgeWarn}>
                          <AlertCircle size={15} strokeWidth={2.2} aria-hidden="true" />
                          <span>ยังไม่มีบทบาท</span>
                        </span>
                      ) : (
                        <>
                          {shownRoles.map((r) => (
                            <span
                              key={r.role}
                              className={r.role === "system_admin" ? styles.badgeAdmin : styles.badge}
                            >
                              {formatRole(r)}
                            </span>
                          ))}
                          {extraRoles.length > 0 ? (
                            <span className={styles.badgeMore} title={extraTooltip}>
                              +{extraRoles.length}
                              <span className={styles.srOnly}> ({extraTooltip})</span>
                            </span>
                          ) : null}
                        </>
                      )}
                    </span>

                    <span className={styles.emailCol}>
                      <span className={styles.emailText}>{user.email}</span>
                      {user.username ? <span className={styles.usernameSub}>@{user.username}</span> : null}
                    </span>

                    <span className={styles.actionCol} aria-hidden="true">
                      <ChevronRight className={styles.chevron} size={22} />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        <div className={styles.tableFoot}>
          <p className={styles.footRange}>
            แสดง <strong>{rangeStart}–{rangeEnd}</strong> จาก <strong>{filtered.length}</strong> รายการ
          </p>
          <div className={styles.pager}>
            <button
              type="button"
              className={styles.pageBtn}
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft size={18} aria-hidden="true" />
              <span>ก่อนหน้า</span>
            </button>
            <span className={styles.pageCurrent} aria-current="page">
              {currentPage}
            </span>
            <button
              type="button"
              className={styles.pageBtn}
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              <span>ถัดไป</span>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
