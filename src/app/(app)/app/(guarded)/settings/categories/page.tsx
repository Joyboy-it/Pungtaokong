import { withTransaction } from "@/lib/db";
import { can } from "@/modules/identity";
import { ledger } from "@/modules/ledger";
import { settings } from "@/modules/settings";
import type { Category } from "@/modules/settings";
import { Banner } from "@/ui/Banner";
import { requirePageActor } from "../../../guard";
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

export default async function CategoriesPage() {
  const actor = await requirePageActor();
  if (!can(actor, "settings.manage")) {
    return (
      <>
        <h1>หมวดหมู่</h1>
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

  return (
    <>
      <h1>หมวดหมู่</h1>
      <CategoryForm
        roots={activeRoots.map((c) => ({ id: c.id, kind: c.kind, name: c.name }))}
        accounts={accounts
          .filter((a) => a.active)
          .map((a) => ({ key: a.key, code: a.code, name: a.name, type: a.type }))}
        canManageChart={can(actor, "chart.manage")}
      />
      {KINDS.map((kind) => {
        const rows = inTreeOrder(byKind[kind.value]);
        return (
          <section key={kind.value} className={styles.group}>
            <h2>{kind.label}</h2>
            {rows.length === 0 ? (
              <p className={styles.empty}>ยังไม่มีหมวดหมู่{kind.label}</p>
            ) : (
              <ul className={styles.list}>
                {rows.map(({ category, isChild }) => (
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
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </>
  );
}
