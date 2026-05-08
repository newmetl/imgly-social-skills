import { describe, expect, it } from "vitest";
import { buildPollinationsUrl } from "../../src/server/pollinations-client";

describe("buildPollinationsUrl", () => {
  it("builds the URL with width, height, and url-encoded prompt", () => {
    const url = buildPollinationsUrl({ prompt: "team & coffee", width: 800, height: 600 });
    expect(url).toBe(
      "https://image.pollinations.ai/prompt/team%20%26%20coffee?width=800&height=600&nologo=true&model=flux",
    );
  });

  it("encodes special characters that would otherwise break the path", () => {
    const url = buildPollinationsUrl({
      prompt: "café/ñ — 100% sun?",
      width: 100,
      height: 100,
    });
    // Path segment must be safe; URL parsing must round-trip the prompt.
    const parsed = new URL(url);
    expect(parsed.host).toBe("image.pollinations.ai");
    expect(parsed.pathname.startsWith("/prompt/")).toBe(true);
    expect(decodeURIComponent(parsed.pathname.slice("/prompt/".length))).toBe("café/ñ — 100% sun?");
  });
});
