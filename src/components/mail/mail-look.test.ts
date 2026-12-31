import { describe, expect, it } from "vitest";

import { mailLook, withoutDarkRules } from "./mail-look";

describe("mailLook", () => {
  const dark = { dark: true, darkMail: true, switched: false };

  it("shows every mail dark in dark mode, and light once switched", () => {
    expect(mailLook({ ...dark, styled: true })).toBe("inverted");
    expect(mailLook({ ...dark, styled: false })).toBe("adapted");
    expect(mailLook({ ...dark, styled: true, switched: true })).toBe("paper");
    expect(mailLook({ ...dark, styled: false, switched: true })).toBe("paper");
  });

  it("keeps designed mail on its light page where the settings say so", () => {
    const light = { ...dark, darkMail: false };
    expect(mailLook({ ...light, styled: true })).toBe("paper");
    expect(mailLook({ ...light, styled: true, switched: true })).toBe("inverted");
    expect(mailLook({ ...light, styled: false })).toBe("adapted");
  });

  it("never inverts in light mode", () => {
    for (const switched of [false, true]) {
      expect(mailLook({ dark: false, darkMail: true, switched, styled: true })).toBe("paper");
      expect(mailLook({ dark: false, darkMail: true, switched, styled: false })).toBe("adapted");
    }
  });
});

describe("withoutDarkRules", () => {
  it("switches off a mail's own dark colours, not its text about them", () => {
    const html =
      "<style>@media (prefers-color-scheme:dark) { p { color: #fff } }</style><p>prefers-color-scheme: dark</p>";
    expect(withoutDarkRules(html)).toBe(
      "<style>@media (prefers-color-scheme: none) { p { color: #fff } }</style><p>prefers-color-scheme: dark</p>",
    );
  });
});
