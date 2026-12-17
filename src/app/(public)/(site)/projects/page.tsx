import type { Metadata } from "next";
import { InnerPage } from "../_components/InnerPage";
import { Pager, pageNumber } from "../_components/Pager";
import { ProjectCard } from "../_components/Cards";
import { reveal } from "../home-test/reveal";
import { getProjectsPage } from "../site-data";
import styles from "../sections.module.css";

export const metadata: Metadata = {
  title: "โครงการและกิจกรรม",
  description: "โครงการที่มูลนิธิดำเนินอยู่และผลงานที่ผ่านมา",
};

export default async function ProjectsPage({ searchParams }: { searchParams?: Promise<{ page?: string | string[] }> } = {}) {
  const projects = await getProjectsPage(pageNumber((await searchParams)?.page));
  return (
    <InnerPage animated title="โครงการและกิจกรรม" lead="โครงการที่มูลนิธิดำเนินอยู่ พร้อมความคืบหน้า">
      {projects.items.length === 0 ? (
        <p className={styles.helper}>ยังไม่มีโครงการที่เผยแพร่ในขณะนี้</p>
      ) : (
        <ul className={styles.cards}>
          {projects.items.map((p, index) => (
            <li key={p.slug} {...reveal("up", index % 3)} data-lift="child">
              <ProjectCard project={p} />
            </li>
          ))}
        </ul>
      )}
      <Pager basePath="/projects" page={projects.page} total={projects.total} pageSize={projects.pageSize} />
    </InnerPage>
  );
}