/**
 * - `adapted`: the app's colours and font, for mail without its own design.
 * - `paper`: a light page with the mail's own colours, how designed mail is meant to look.
 * - `inverted`: the light page with colours inverted (images kept), a dark view of designed mail.
 */
export type MailLook = "adapted" | "paper" | "inverted";

/**
 * How a mail shows. In dark mode everything is dark: simple mail in the app's colours, designed
 * mail (`styled`) inverted, unless the settings keep that on its light page (`darkMail` off).
 * `switched` is the user's choice for this one mail: the other of light and dark. In light mode
 * there is nothing to switch.
 */
export function mailLook({
  styled,
  dark,
  darkMail,
  switched,
}: {
  styled: boolean;
  dark: boolean;
  darkMail: boolean;
  switched: boolean;
}): MailLook {
  if (!dark) return styled ? "paper" : "adapted";
  if (!styled) return switched ? "paper" : "adapted";
  return darkMail !== switched ? "inverted" : "paper";
}

/** Style sheets in a mail that ask for dark mode; the page they are on is always light. */
const STYLE_BLOCK = /<style[\s\S]*?<\/style>/gi;

/**
 * Switches off the rules a mail brings for dark mode (`prefers-color-scheme: dark`). A designed
 * mail sits on a light page, which `inverted` then turns dark: its own dark colours would be
 * turned back to light.
 */
export function withoutDarkRules(html: string): string {
  return html.replace(STYLE_BLOCK, (block) =>
    block.replace(/prefers-color-scheme\s*:\s*dark/gi, "prefers-color-scheme: none"),
  );
}
