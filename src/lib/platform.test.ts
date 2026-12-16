import { describe, expect, it } from "vitest";

import { isMacUserAgent } from "./platform";

describe("isMacUserAgent", () => {
  it("is told from the web view's user agent", () => {
    const safari =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)";
    const webView2 =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0";
    const webKitGtk =
      "Mozilla/5.0 (X11; Ubuntu; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
    expect(isMacUserAgent(safari)).toBe(true);
    expect(isMacUserAgent(webView2)).toBe(false);
    expect(isMacUserAgent(webKitGtk)).toBe(false);
  });
});
