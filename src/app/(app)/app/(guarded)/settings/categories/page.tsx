import { FolderTree, Receipt } from "lucide-react";
import { withTransaction } from "@/lib/db";
import { can } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import { settings } from "@/modules/settings";
import type { Category, CategoryKind } from "@/modules/settings";
import { Banner } from "@/ui/Banner";
import { StatusTabs } from "@/ui/StatusTabs";
import { requirePageActor } from "../../../guard";
import { PageHead } from "../../PageHead";
import { CategoryForm } from "./CategoryForm";
import { CategoryRow } from "./CategoryRow";
import { KINDS } from "./labels";
import styles from "./categories.module.css";

/** หมวดหลักตามด้วยหมวดย่อยของมัน (ลำดับตามชื่อ) */
function inTreeOrder(categories: Category[]): { category: Category; isChild: boolean }[] {
  const byName = (a: Category, b: Category) => a.name.localeCompare(b.name, "th");
  const roots = categories.filter((c) => c.parentId === null).sort(byName);
  return roots.flatMap((root) => [
    { category: root, isChild: false },
    ...categories
      .filter((c) => c.parentId === root.id)
      .sort(byName)
      .map((category) => ({ category, isChild: true })),
  ]);
}

type Query = { tab?: string | string[] };
const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

export default async function CategoriesPage({ searchParams }: { searchParams?: Promise<Query> } = {}) {
  const actor = await requirePageActor();
  if (!can(actor, "settings.manage")) {
    return (
      <>
        <PageHead backHref="/app" title="หมวดหมู่" description="หมวดรายรับและรายจ่ายที่ใช้จัดกลุ่มรายการ" />
        <Banner tone="error">คุณไม่มีสิทธิ์จัดการหมวดหมู่ หากต้องการใช้งานส่วนนี้ กรุณาติดต่อผู้ดูแลระบบ</Banner>
      </>
    );
  }

  const { accounts, byKind } = await withTransaction(async (tx) => ({
    accounts: await ledger.listAccounts(tx),
    byKind: {
      income: await settings.listCategories(tx, { kind: "income" }),
      expense: await settings.listCategories(tx, { kind: "expense" }),
    },
  }));
  const accountLabel = new Map(accounts.map((a) => [a.id, `${a.code} ${a.name}`]));
  const activeRoots = [...byKind.income, ...byKind.expense].filter((c) => c.parentId === null && c.active);
  const tab: CategoryKind = first((await searchParams)?.tab) === "income" ? "income" : "expense";
  const kind = KINDS.find((item) => item.value === tab) ?? KINDS[1];
  const ordered = inTreeOrder(byKind[tab]);
  const live = ordered.filter(({ category }) => category.active);
  const closed = ordered.filter(({ category }) => !category.active);
  const rowOf = ({ category, isChild }: { category: Category; isChild: boolean }) => (
    <CategoryRow
      key={category.id}
      category={{
        id: category.id,
        name: category.name,
        active: category.active,
        accountLabel: accountLabel.get(category.accountId) ?? "ไม่พบบัญชี",
        isChild,
      }}
    />
  );

  return (
    <>
      <PageHead backHref="/app" title="หมวดหมู่" description="หมวดรายรับและรายจ่ายที่ใช้จัดกลุ่มรายการ" />
      <StatusTabs
        label="เลือกชนิดหมวดหมู่"
        tabs={KINDS.map((item) => ({
          label: item.label,
          icon: item.value === "income" ? Receipt : FolderTree,
          href: item.value === "expense" ? "/app/settings/categories" : "/app/settings/categories?tab=income",
          count: byKind[item.value].filter((category) => category.active).length,
          active: tab === item.value,
        }))}
        toolbar={
          <CategoryForm
            key={tab}
            initialKind={tab}
            roots={activeRoots.map((c) => ({ id: c.id, kind: c.kind, name: c.name }))}
            accounts={accounts
              .filter((a) => a.active)
              .map((a) => ({ key: a.key, code: a.code, name: a.name, type: a.type }))}
            canManageChart={can(actor, "chart.manage")}
          />
        }
      />
      <section className={styles.group} aria-label={kind.label}>
        {live.length === 0 ? <p className={styles.empty}>ยังไม่มีหมวดหมู่{kind.label}ที่ใช้งาน</p> : null}
        {live.length === 0 ? null : <ul className={styles.list}>{live.map(rowOf)}</ul>}
        {closed.length === 0 ? null : (
          <details className={styles.closed}>
            <summary>หมวดที่ปิดใช้งาน {closed.length} รายการ</summary>
            <ul className={styles.list}>{closed.map(rowOf)}</ul>
          </details>
        )}
      </section>
    </>
  );
}
