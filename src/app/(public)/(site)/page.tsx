import {
  FeaturedProjects,
  Hero,
  NewsAndBoard,
  NoticeBar,
  Sponsors,
  Stats,
  Testimonials,
  Ways,
} from "./_components/HomeSections";
import sections from "./sections.module.css";
import { getConfig, getHome } from "./site-data";

export default async function HomePage() {
  const [config, home] = await Promise.all([getConfig(), getHome()]);
  return (
    <main id="main" className={sections.page}>
      <NoticeBar notice={config.notice} />
      <Hero hero={config.hero} />
      <Stats stats={config.stats} />
      <FeaturedProjects projects={home.projects} />
      <NewsAndBoard news={home.news} announcements={home.announcements} />
      <Ways />
      <Testimonials testimonials={home.testimonials} />
      <Sponsors sponsors={home.sponsors} />
    </main>
  );
}
