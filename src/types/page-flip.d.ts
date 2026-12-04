// page-flip (StPageFlip) ไม่มีไฟล์ประกาศชนิดในแพ็กเกจ ประกาศเฉพาะส่วนที่โค้ดของเราใช้
declare module "page-flip" {
  export type FlipOrientation = "portrait" | "landscape";

  export interface FlipSettings {
    width: number;
    height: number;
    size: "fixed" | "stretch";
    minWidth: number;
    maxWidth: number;
    minHeight: number;
    maxHeight: number;
    drawShadow: boolean;
    flippingTime: number;
    usePortrait: boolean;
    maxShadowOpacity: number;
    showCover: boolean;
    mobileScrollSupport: boolean;
    startPage: number;
    autoSize: boolean;
    clickEventForward: boolean;
    useMouseEvents: boolean;
    showPageCorners: boolean;
  }

  export interface FlipEvent<T = unknown> {
    data: T;
    object: PageFlip;
  }

  export class PageFlip {
    constructor(block: HTMLElement, settings: Partial<FlipSettings>);
    loadFromHTML(items: HTMLElement[]): void;
    destroy(): void;
    update(): void;
    flipNext(): void;
    flipPrev(): void;
    turnToPage(page: number): void;
    getCurrentPageIndex(): number;
    getPageCount(): number;
    getOrientation(): FlipOrientation;
    on(event: string, callback: (event: FlipEvent) => void): this;
  }
}
