import { NoticeBar } from "./_components/HomeSections";
import { readEmbedConsent } from "./consent.server";
import { shuffle } from "./shuffle";
import { getConfig, getHome } from "./site-data";
import { MotionController } from "./home-test/_components/MotionController";
import {
  TestAlbums,
  TestBooks,
  TestHero,
  TestNewProducts,
  TestNews,
  TestProjects,
  TestSponsors,
  TestStats,
  TestTestimonials,
  TestWays,
} from "./home-test/_components/HomeTestSections";
import styles from "./home-test/home-test.module.css";

/** หน้าแรก ?motion=css ใช้เอฟเฟกต์แบบ CSS ล้วนเพื่อเทียบ */
export default async function HomePage({ searchParams }: { searchParams?: Promise<{ motion?: string }> } = {}) {
  const [params, config, home, consent] = await Promise.all([
    searchParams ?? Promise.resolve({ motion: undefined }),
    getConfig(),
    getHome(),
    readEmbedConsent(),
  ]);
  const cssOnly = params.motion === "css";
  const sponsors = { ...home.sponsors, items: shuffle(home.sponsors.items) };
  const facebookAllowed = consent.status === "set" && consent.facebook;
  const mapsAllowed = consent.status === "set" && consent.maps;
  return (
    <main id="main" className={styles.page} data-page="home" data-motion={cssOnly ? "css" : "js"}>
      {cssOnly ? null : <MotionController />}
      <NoticeBar notice={config.notice} />
      <TestHero hero={config.hero} />
      <TestStats stats={config.stats} />
      {home.projects.items.length > 0 || home.news.items.length > 0 || config.facebook || home.albums.items.length > 0 || home.books.items.length > 0 ? (
        <div className={styles.story}>
          {config.homeBand.imageSrc ? (
            <div
              className={styles.storyPhoto}
              data-photo="home"
              style={{ backgroundImage: `linear-gradient(rgb(255 255 255 / 0.2), rgb(255 255 255 / 0.2)), url("${config.homeBand.imageSrc}")` }}
              aria-hidden="true"
            />
          ) : null}
          <div className={styles.storyContent}>
            {config.homeBand.imageAlt ? <span className={styles.srOnly}>{config.homeBand.imageAlt}</span> : null}
            <TestProjects projects={home.projects} />
            <TestNews facebook={config.facebook} facebookAllowed={facebookAllowed} mapsAllowed={mapsAllowed} news={home.news} />
            <TestAlbums albums={home.albums} />
            <TestBooks books={home.books} />
          </div>
        </div>
      ) : null}
      <TestWays />
      <TestNewProducts products={home.newProducts} />
      <TestTestimonials testimonials={home.testimonials} />
      <TestSponsors sponsors={sponsors} />
    </main>
  );
}
