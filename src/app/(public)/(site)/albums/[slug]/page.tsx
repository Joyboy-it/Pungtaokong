import { Calendar, Film, Images, MapPin, Tag } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { thaiDate } from "../../_components/Cards";
import { InnerPage } from "../../_components/InnerPage";
import { readEmbedConsent } from "../../consent.server";
import { getAlbum } from "../../site-data";
import { AlbumBentoGallery } from "../_components/AlbumBentoGallery";
import styles from "../albums.module.css";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const album = await getAlbum((await params).slug);
  if (!album) return {};
  return {
    title: album.title,
    description: album.summary || `อัลบั้มภาพและวิดีโอกิจกรรม ${album.title}`,
  };
}

export default async function AlbumDetailPage({ params }: Props) {
  const { slug } = await params;
  const [album, consent] = await Promise.all([getAlbum(slug), readEmbedConsent()]);
  if (!album) notFound();
  const youtubeAllowed = consent.status === "set" && consent.youtube;

  return (
    <InnerPage animated title={album.title} lead={album.summary || undefined} backHref="/albums">
      <section className={styles.storyHero} aria-label="รายละเอียดกิจกรรม">
        {album.coverMediaId ? (
          <div className={styles.storyHeroCover}>
            {/* eslint-disable-next-line @next/next/no-img-element -- ภาพพื้นหลังเบลอโทนเดียวกับภาพปก */}
            <img
              src={`/media/${album.coverMediaId}`}
              alt=""
              aria-hidden="true"
              className={styles.storyHeroCoverBackdrop}
            />
            {/* eslint-disable-next-line @next/next/no-img-element -- ภาพปกเต็มรูปจากเส้นทาง /media ที่ตรวจสิทธิ์เอง */}
            <img
              src={`/media/${album.coverMediaId}`}
              alt={`ภาพปกอัลบั้ม ${album.title}`}
              className={styles.storyHeroCoverImg}
            />
          </div>
        ) : null}

        <div className={styles.storyHeroBody}>
          <div className={styles.metaPills}>
            <span className={styles.metaChip}>
              <Calendar size={16} strokeWidth={2} aria-hidden="true" />
              <time dateTime={album.date}>{thaiDate(album.date)}</time>
            </span>
            {album.category ? (
              <span className={`${styles.metaChip} ${styles.metaChipNeutral}`}>
                <Tag size={15} strokeWidth={2} aria-hidden="true" />
                {album.category}
              </span>
            ) : null}
            {album.location ? (
              <span className={`${styles.metaChip} ${styles.metaChipNeutral}`}>
                <MapPin size={15} strokeWidth={2} aria-hidden="true" />
                {album.location}
              </span>
            ) : null}
            {album.photoCount > 0 ? (
              <span className={`${styles.metaChip} ${styles.metaChipNeutral}`}>
                <Images size={15} strokeWidth={2} aria-hidden="true" />
                {album.photoCount} ภาพ
              </span>
            ) : null}
            {album.videoCount > 0 ? (
              <span className={`${styles.metaChip} ${styles.metaChipNeutral}`}>
                <Film size={15} strokeWidth={2} aria-hidden="true" />
                {album.videoCount} วิดีโอ
              </span>
            ) : null}
          </div>

          {album.body.length > 0 ? (
            <div className={styles.storyParagraphs}>
              {album.body.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>
          ) : null}
        </div>
      </section>

      <AlbumBentoGallery title={album.title} items={album.items} youtubeAllowed={youtubeAllowed} />
    </InnerPage>
  );
}
