import {
  FeaturedProjects,
  Hero,
  HomeBooks,
  NewsAndFacebook,
  NoticeBar,
  Sponsors,
  Stats,
  Testimonials,
  Ways,
} from "./_components/HomeSections";
import { readEmbedConsent } from "./consent.server";
import sections from "./sections.module.css";
import { shuffle } from "./shuffle";
import { getConfig, getHome } from "./site-data";

const HOME_SPONSOR_SHOW = 50;

export default async function HomePage() {
  const [config, home, consent] = await Promise.all([getConfig(), getHome(), readEmbedConsent()]);
  const sponsors = { ...home.sponsors, items: shuffle(home.sponsors.items).slice(0, HOME_SPONSOR_SHOW) };
  const facebookAllowed = consent.status === "set" && consent.facebook;
  const mapsAllowed = consent.status === "set" && consent.maps;
  return (
    <main id="main" className={sections.page} data-page="home">
      <NoticeBar notice={config.notice} />
      <Hero hero={config.hero} />
      <Stats stats={config.stats} />
      {home.projects.items.length > 0 || home.news.items.length > 0 || config.facebook || home.books.items.length > 0 ? (
        <div className={sections.storyBand} data-band="home">
          {config.homeBand.imageSrc ? (
            <div
              className={sections.storyPhoto}
              data-photo="home"
              style={{ backgroundImage: `linear-gradient(rgb(255 255 255 / 0.2), rgb(255 255 255 / 0.2)), url("${config.homeBand.imageSrc}")` }}
              aria-hidden="true"
            />
          ) : null}
          <div className={sections.storyContent}>
            {config.homeBand.imageAlt ? <span className={sections.srOnly}>{config.homeBand.imageAlt}</span> : null}
            <FeaturedProjects projects={home.projects} />
            <NewsAndFacebook
              facebook={config.facebook}
              facebookAllowed={facebookAllowed}
              mapsAllowed={mapsAllowed}
              news={home.news}
            />
            <HomeBooks books={home.books} />
          </div>
        </div>
      ) : null}
      <Ways />
      <Testimonials testimonials={home.testimonials} />
      <Sponsors sponsors={sponsors} />
    </main>
  );
}
