import { HeartHandshake } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InnerPage } from "../../_components/InnerPage";
import { PhotoAlbum } from "../../_components/PhotoAlbum";
import { getProject } from "../../site-data";
import { DONATE_HREF } from "../../site-nav";
import sections from "../../sections.module.css";
import shell from "../../site.module.css";

type Props = { params: Promise<{ slug: string }> };

const STATE_LABEL = { ongoing: "กำลังดำเนินการ", done: "เสร็จสิ้นแล้ว" } as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const project = await getProject((await params).slug);
  return project ? { title: project.title, description: project.summary } : {};
}

export default async function ProjectPage({ params }: Props) {
  const project = await getProject((await params).slug);
  if (!project) notFound();
  return (
    <InnerPage title={project.title} lead={project.summary} backHref="/projects">
      <PhotoAlbum title={project.title} ids={(project.galleryMediaIds ?? []).length > 0 ? project.galleryMediaIds : project.coverMediaId ? [project.coverMediaId] : []} />
      <div className={sections.prose}>
        <div className={sections.progressTrack} aria-hidden="true">
          <div className={sections.progressFill} style={{ width: `${project.progress}%` }} />
        </div>
        <p className={sections.progressText}>
          ความคืบหน้า {project.progress}% · {STATE_LABEL[project.state]}
        </p>
        {project.body.map((paragraph, index) => (
          <p key={index}>{paragraph}</p>
        ))}
      </div>
      <div>
        <Link href={DONATE_HREF} className={shell.donate}>
          <HeartHandshake size={28} strokeWidth={2} aria-hidden="true" />
          <span>บริจาคเลย</span>
        </Link>
      </div>
    </InnerPage>
  );
}