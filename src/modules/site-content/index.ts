import * as bookCleanup from "./internal/book-cleanup";
import * as bookUploads from "./internal/book-uploads";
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
  discardItemDraft: content.discardItemDraft,
  listItems: content.listItems,
  getItem: content.getItem,
  contentCounts: content.contentCounts,
  getSettingCard: settings.getSettingCard,
  listSettingCards: settings.listSettingCards,
  getAboutSettingState: settings.getAboutSettingState,
  saveAboutDraft: settings.saveAboutDraft,
  saveSettingDraft: settings.saveSettingDraft,
  discardSettingDraft: settings.discardSettingDraft,
  publishSetting: settings.publishSetting,
  getDraftSettings: settings.getDraftSettings,
  uploadMedia: media.uploadMedia,
  readMediaForStaff: media.readMediaForStaff,
  readPublishedMedia: media.readPublishedMedia,
  getPublicSettings: settings.getPublicSettings,
  getFoundationIdentity: settings.getFoundationIdentity,
  listProjects: publicReads.listProjects,
  getProjectBySlug: publicReads.getProjectBySlug,
  listNews: publicReads.listNews,
  getNewsBySlug: publicReads.getNewsBySlug,
  listAlbums: publicReads.listAlbums,
  listAlbumFilters: publicReads.listAlbumFilters,
  getAlbumBySlug: publicReads.getAlbumBySlug,
  listTestimonials: publicReads.listTestimonials,
  listSponsors: publicReads.listSponsors,
  listBooks: publicReads.listBooks,
  getBookBySlug: publicReads.getBookBySlug,
  listProducts: publicReads.listProducts,
  listProductCategories: publicReads.listProductCategories,
  getProductBySlug: publicReads.getProductBySlug,
  listPublishedSlugs: publicReads.listPublishedSlugs,
  createOrResumeBookUpload: bookUploads.createOrResumeUpload,
  getBookUploadState: bookUploads.getUploadState,
  uploadBookPage: bookUploads.uploadPage,
  appendBookSource: bookUploads.appendSource,
  finishBookUpload: bookUploads.finishUpload,
  cancelBookUpload: bookUploads.cancelUpload,
  deleteBookFiles: bookUploads.deleteStoredFiles,
  openBookSource: bookUploads.openSource,
  cleanupBookUploads: bookCleanup.cleanupBookUploads,
};

export { SiteContentError } from "./internal/errors";
export type { SiteContentErrorCode } from "./internal/errors";
export { MAX_MEDIA_BYTES } from "./internal/media";
export { sniffImage } from "./internal/sniff";
export { PAGE_SIZE as ADMIN_PAGE_SIZE } from "./internal/content";
export type { AdminDetail, AdminList, AdminListItem } from "./internal/content";
export type { AboutSettingState, SettingCard } from "./internal/settings";
export type { FormValues, SettingValues } from "./internal/parse";
export {
  ABOUT_DIRECTORY_ICONS,
  ABOUT_LIMITS,
  coerceLegacyAbout,
  emptyAboutSetting,
  extractAboutMediaIds,
  parseAboutSetting,
  parsePersonLines,
} from "./about";
export type {
  AboutCommitteeGroup,
  AboutDirectoryGroup,
  AboutDirectoryIcon,
  AboutDocumentItem,
  AboutPerson,
  AboutSetting,
  AboutTimelineItem,
} from "./about";
export { PUBLIC_PAGE_SIZE, RAIL_LIMIT } from "./internal/public";
export type { StoredFiles, UploadState } from "./internal/book-uploads";
export type { CleanupResult } from "./internal/book-cleanup";
export * from "./book-rules";
export type {
  AlbumFilters,
  PublicAlbum,
  PublicAlbumCard,
  PublicBook,
  PublicBookCard,
  PublicNews,
  PublicPage,
  PublicProduct,
  PublicProject,
  PublicSponsor,
  PublicTestimonial,
} from "./internal/public";
export {
  ALBUM_ALT_MAX,
  ALBUM_CAPTION_MAX,
  ALBUM_DURATION_MAX,
  ALBUM_ITEM_LIMIT,
  albumSelectableMediaIds,
  countAlbumMedia,
  extractAlbumMediaIds,
  parseAlbumItemsJson,
  readStoredAlbumItems,
  resolveAlbumCoverMediaId,
} from "./albums";
export type { AlbumImageItem, AlbumItem, AlbumVideoItem } from "./albums";
export { isYouTubeVideoId, parseYouTubeUrl, youtubeEmbedSrc, youtubeWatchUrl } from "./youtube";
export type { ParsedYouTube } from "./youtube";
export { buildLineOrderLink, buildLineOrderMessage, formatThbPrice } from "./line-order";
export type { LineOrderLink, LineOrderProduct } from "./line-order";
export { FACEBOOK_DEFAULTS, facebookPluginSrc, parseFacebookPageUrl } from "./facebook";
export { MAP_EMBED_DEFAULT, mapOpenUrl, parseMapEmbedUrl } from "./map";
export {
  CONTENT_KINDS,
  HERO_BUTTON_DEFAULTS,
  KIND_SPECS,
  LINK_DESTINATIONS,
  NOTICE_LINK_DEFAULT,
  SETTING_KEYS,
  SETTING_SPECS,
  STATUS_LABELS,
  bangkokDayOf,
  isContentKind,
  isSettingKey,
  itemStateLabel,
  statusLabel,
  windowState,
} from "./kinds";
export type {
  ContentKind,
  ContentStatus,
  FieldSpec,
  FieldType,
  KindSpec,
  LinkHref,
  SettingCardSpec,
  SettingKey,
  WindowState,
} from "./kinds";
