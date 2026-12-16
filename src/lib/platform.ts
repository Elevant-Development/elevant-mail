/**
 * The system the app runs on, where the interface differs: macOS has its own window buttons,
 * a menu bar instead of a tray and ⌘ instead of Ctrl. The web view's user agent tells: WebKit
 * on macOS names "Macintosh", WebKitGTK and WebView2 name Linux and Windows.
 */
export function isMacUserAgent(userAgent: string): boolean {
  return /Macintosh|Mac OS X/.test(userAgent);
}

export const isMac = typeof navigator !== "undefined" && isMacUserAgent(navigator.userAgent);
