import * as content from "./internal/content";
import * as media from "./internal/media";
import * as publicReads from "./internal/public";
import * as settings from "./internal/settings";

/** เนื้อหาเว็บสาธารณะ (ADR 0009): ฟังก์ชันเขียนรับ tx และ actor เสมอ ฟังก์ชันอ่านสาธารณะไม่ต้องมี actor */
export const siteContent = {
  createItem: content.createItem,
  updateItem: content.updateItem,
  publishItem: content.publishItem,
  archiveItem: content.archiveItem,
  rejectAnnouncement: content.rejectAnnouncement,
  listItems: content.listItems,
  getItem: content.getItem,
  pendingCounts: content.pendingCounts,
  getSettingCard: settings.getSettingCard,
  listSettingCards: settings.listSettingCards,
  saveSettingDraft: settings.saveSettingDraft,
  publishSetting: settings.publishSetting,
  uploadMedia: media.uploadMedia,
  readMediaForStaff: media.readMediaForStaff,
  readPublishedMedia: media.readPublishedMedia,
  getPublicSettings: settings.getPublicSettings,
  listProjects: publicReads.listProjects,
  getProjectBySlug: publicReads.getProjectBySlug,
  listNews: publicReads.listNews,
  getNewsBySlug: publicReads.getNewsBySlug,
  listTestimonials: publicReads.listTestimonials,
  listSponsors: publicReads.listSponsors,
  listAnnouncements: publicReads.listAnnouncements,
  listPublishedSlugs: publicReads.listPublishedSlugs,
};

export { SiteContentError } from "./internal/errors";
export type { SiteContentErrorCode } from "./internal/errors";
export { MAX_MEDIA_BYTES } from "./internal/media";
export { sniffImage } from "./internal/sniff";
export { PAGE_SIZE as ADMIN_PAGE_SIZE } from "./internal/content";
export type { AdminDetail, AdminList, AdminListItem } from "./internal/content";
export type { SettingCard } from "./internal/settings";
export type { FormValues, SettingValues } from "./internal/parse";
export { PUBLIC_PAGE_SIZE, RAIL_LIMIT } from "./internal/public";
export type {
  PublicAnnouncement,
  PublicNews,
  PublicPage,
  PublicProject,
  PublicSponsor,
  PublicTestimonial,
} from "./internal/public";
export {
  CONTENT_KINDS,
  KIND_SPECS,
  SETTING_KEYS,
  SETTING_SPECS,
  STATUS_LABELS,
  isContentKind,
  isSettingKey,
  statusLabel,
} from "./kinds";
export type { ContentKind, ContentStatus, FieldSpec, FieldType, KindSpec, SettingCardSpec, SettingKey } from "./kinds";
