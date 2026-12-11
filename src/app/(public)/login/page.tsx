import type { Metadata } from "next";
import { cookies } from "next/headers";
import { LANGUAGE_COOKIE, resolveDisplayLanguage } from "@/i18n/resolve";
import { LotusMark } from "../(site)/_components/Ornament";
import { getConfig } from "../(site)/site-data";
import { LoginForm } from "./LoginForm";
import { lineErrorFrom } from "./messages";
import styles from "./LoginForm.module.css";

export const metadata: Metadata = {
  title: "เข้าสู่ระบบ",
  robots: { index: false, follow: false },
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const jar = await cookies();
  const language = resolveDisplayLanguage({ cookie: jar.get(LANGUAGE_COOKIE)?.value });
  const params = await searchParams;
  const channelId = process.env.LINE_LOGIN_CHANNEL_ID?.trim() ?? "";
  const channelSecret = process.env.LINE_LOGIN_CHANNEL_SECRET?.trim() ?? "";
  const { identity } = await getConfig();
  const mark = [...identity.name.trim()][0] || "ม";
  return (
    <main className={styles.stage}>
      <div className={styles.shell}>
        <section className={styles.brand}>
          {identity.logoSrc ? (
            // eslint-disable-next-line @next/next/no-img-element -- โลโก้จาก /media ไม่ทราบขนาดล่วงหน้า
            <img className={styles.logo} src={identity.logoSrc} alt="" />
          ) : (
            <span className={styles.mark} aria-hidden="true">
              {mark}
            </span>
          )}
          <p className={styles.brandName}>
            {identity.name
              .trim()
              .split(/\s+/)
              .map((part, i) => (
                <span key={`${part}-${i}`} className={styles.brandPart}>
                  {i > 0 ? " " : ""}
                  {part}
                </span>
              ))}
          </p>
          <div className={styles.brandRule} aria-hidden="true">
            <span className={styles.ruleLine} />
            <LotusMark className={styles.ruleLotus} />
            <span className={styles.ruleLine} />
          </div>
          <p className={styles.tagline}>“ร่วมสืบสานคุณธรรม สืบทอดประเพณีอันดีงาม”</p>
        </section>
        <section className={styles.panel}>
          <div className={styles.glass}>
            <LoginForm
              language={language}
              lineLoginConfigured={channelId !== "" && channelSecret !== ""}
              lineError={lineErrorFrom(params.error)}
            />
          </div>
        </section>
      </div>
    </main>
  );
}
