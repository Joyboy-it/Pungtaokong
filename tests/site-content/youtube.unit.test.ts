import { describe, expect, it } from "vitest";
import { isYouTubeVideoId, parseYouTubeUrl, youtubeEmbedSrc, youtubeWatchUrl } from "@/modules/site-content/youtube";

describe("youtube url parser", () => {
  it("parses standard watch, short youtu.be, shorts, live, and embed https URLs", () => {
    expect(parseYouTubeUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toEqual({
      id: "dQw4w9WgXcQ",
      watchUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    });
    expect(parseYouTubeUrl("https://youtu.be/dQw4w9WgXcQ?t=42")).toEqual({
      id: "dQw4w9WgXcQ",
      watchUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    });
    expect(parseYouTubeUrl("https://youtube.com/shorts/AbCdEf123_-")).toEqual({
      id: "AbCdEf123_-",
      watchUrl: "https://www.youtube.com/watch?v=AbCdEf123_-",
    });
    expect(parseYouTubeUrl("https://m.youtube.com/live/dQw4w9WgXcQ")).toEqual({
      id: "dQw4w9WgXcQ",
      watchUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    });
    expect(parseYouTubeUrl("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ")).toEqual({
      id: "dQw4w9WgXcQ",
      watchUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    });
  });

  it("rejects non-https, non-youtube domains, javascript urls, and malformed ids", () => {
    expect(parseYouTubeUrl("http://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(parseYouTubeUrl("https://evil.example/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(parseYouTubeUrl("javascript:alert(1)")).toBeNull();
    expect(parseYouTubeUrl("https://www.youtube.com/watch?v=short")).toBeNull();
    expect(parseYouTubeUrl("https://www.youtube.com/@channel")).toBeNull();
    expect(parseYouTubeUrl("")).toBeNull();
  });

  it("builds privacy-enhanced nocookie embed URL and canonical watch URL", () => {
    expect(isYouTubeVideoId("dQw4w9WgXcQ")).toBe(true);
    expect(isYouTubeVideoId("too-short")).toBe(false);
    expect(youtubeEmbedSrc("dQw4w9WgXcQ")).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1");
    expect(youtubeWatchUrl("dQw4w9WgXcQ")).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  });
});
