import type { Metadata } from "next";
import { NoticeBar } from "../_components/HomeSections";
import { readEmbedConsent } from "../consent.server";
import { shuffle } from "../shuffle";
import { getConfig, getHome } from "../site-data";
import { MotionController } from "./_components/MotionController";
import {
  TestBooks,
  TestHero,
  TestNews,
  TestProjects,
  TestSponsors,
  TestStats,
  TestTestimonials,
  TestWays,
} from "./_components/HomeTestSections";
import styles from "./home-test.module.css";

export const metadata: Metadata = {
  title: "ทดสอบหน้าแรก",
  robots: { index: false, follow: false },
};

const SPONSOR_POOL = 50;

/** หน้าทดสอบ animation สไตล์เลื่อนถึงแล้วเล่น เนื้อหาชุดเดียวกับหน้าแรก ?motion=css ใช้เอฟเฟกต์แบบ CSS ล้วนเพื่อเทียบ */
export default async function HomeTestPage({ searchParams }: { searchParams: Promise<{ motion?: string }> }) {
  const [{ motion }, config, home, consent] = await Promise.all([
    searchParams,
    getConfig(),
    getHome(),
    readEmbedConsent(),
  ]);
  const cssOnly = motion === "css";
  const sponsors = { ...home.sponsors, items: shuffle(home.sponsors.items).slice(0, SPONSOR_POOL) };
  const facebookAllowed = consent.status === "set" && consent.facebook;
  const mapsAllowed = consent.status === "set" && consent.maps;
  return (
    <main id="main" className={styles.page} data-page="home-test" data-motion={cssOnly ? "css" : "js"}>
      {cssOnly ? null : <MotionController />}
      <NoticeBar notice={config.notice} />
      <TestHero hero={config.hero} />
      <TestStats stats={config.stats} />
      {home.projects.items.length > 0 || home.news.items.length > 0 || config.facebook || home.books.items.length > 0 ? (
        <div className={styles.story}>
          {config.homeBand.imageSrc ? (
            <div
              className={styles.storyPhoto}
              style={{ backgroundImage: `linear-gradient(rgb(255 255 255 / 0.2), rgb(255 255 255 / 0.2)), url("${config.homeBand.imageSrc}")` }}
              aria-hidden="true"
            />
          ) : null}
          <div className={styles.storyContent}>
            {config.homeBand.imageAlt ? <span className={styles.srOnly}>{config.homeBand.imageAlt}</span> : null}
            <TestProjects projects={home.projects} />
            <TestNews facebook={config.facebook} facebookAllowed={facebookAllowed} mapsAllowed={mapsAllowed} news={home.news} />
            <TestBooks books={home.books} />
          </div>
        </div>
      ) : null}
      <TestWays />
      <TestTestimonials testimonials={home.testimonials} />
      <TestSponsors sponsors={sponsors} />
    </main>
  );
}
