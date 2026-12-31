import { Selection, type Transaction } from "@tiptap/pm/state";
import { type Editor, mergeAttributes, Node } from "@tiptap/react";

import { t } from "@/lib/i18n";

/**
 * The signature as a block of its own in the composer (`<div data-signature>`), so switching the
 * sending account can find and swap it. Written like any other text.
 */
export const Signature = Node.create({
  name: "signature",
  group: "block",
  content: "block+",
  defining: true,
  parseHTML: () => [{ tag: "div[data-signature]:not([data-signature-html])" }],
  renderHTML: ({ HTMLAttributes }) => [
    "div",
    mergeAttributes(HTMLAttributes, { "data-signature": "", class: "signature" }),
    0,
  ],
});

/** The signatures in the mail, first to last; usually one. */
export function signatureRanges(editor: Editor): { from: number; to: number }[] {
  const ranges: { from: number; to: number }[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (!isSignature(node.type.name)) return true;
    ranges.push({ from: pos, to: pos + node.nodeSize });
    return false;
  });
  return ranges;
}

export function isSignature(nodeName: string): boolean {
  return nodeName === "signature" || nodeName === "htmlSignature";
}

/**
 * Out of a signature that was just put in, back to the text above it: a pasted one would stay
 * selected as a whole, and the next letter typed would replace it. For `chain().command()`.
 */
export function leaveSignature({ tr }: { tr: Transaction }): boolean {
  tr.doc.descendants((node, pos) => {
    if (!isSignature(node.type.name)) return true;
    const { from } = tr.selection;
    if (from >= pos && from < pos + node.nodeSize) {
      const above = Selection.findFrom(tr.doc.resolve(pos), -1, true);
      if (above) tr.setSelection(above);
    }
    return false;
  });
  return true;
}

/** Plain text of pasted HTML, for the mail's text version: lines at blocks, cells apart. */
function htmlText(html: string): string {
  const document = new DOMParser().parseFromString(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|tr|h\d|li)>/gi, "$&\n")
      .replace(/<\/td>/gi, " $&"),
    "text/html",
  );
  return (document.body.textContent ?? "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * A signature pasted as HTML (logo, table, colours): kept whole as one block the editor does not
 * open, since it would drop what it does not know. The backend cleaned it when it was saved.
 * Its text can be changed for this mail all the same: the block is an editable area of its own,
 * whose HTML goes back into the document with every change.
 */
export const HtmlSignature = Node.create({
  name: "htmlSignature",
  group: "block",
  atom: true,
  selectable: true,
  addAttributes: () => ({
    html: { default: "" },
    text: { default: "" },
  }),
  parseHTML: () => [
    {
      tag: "div[data-signature-html]",
      getAttrs: (element) => ({ html: element.innerHTML, text: htmlText(element.innerHTML) }),
    },
  ],
  renderHTML: ({ node }) => {
    const block = document.createElement("div");
    block.setAttribute("data-signature", "");
    block.setAttribute("data-signature-html", "");
    block.className = "signature";
    block.innerHTML = node.attrs.html as string;
    return block;
  },
  addNodeView:
    () =>
    ({ node, editor, getPos }) => {
      const type = node.type;
      // Not editable for the outer editor, which then leaves focus and selection inside alone.
      const dom = document.createElement("div");
      dom.contentEditable = "false";
      dom.className = "signature";
      dom.setAttribute("data-signature", "");
      dom.setAttribute("data-signature-html", "");
      const area = document.createElement("div");
      area.contentEditable = "true";
      area.title = t("compose.signature.editHere");
      area.setAttribute("role", "textbox");
      area.setAttribute("aria-multiline", "true");
      area.setAttribute("aria-label", t("compose.signature"));
      area.innerHTML = node.attrs.html as string;
      dom.append(area);

      let html = node.attrs.html as string;
      area.addEventListener("input", () => {
        const pos = getPos();
        if (pos === undefined) return;
        html = area.innerHTML;
        // Undo inside the area is the browser's; the outer one would only know whole signatures.
        editor.view.dispatch(
          editor.state.tr
            .setNodeMarkup(pos, undefined, { html, text: htmlText(html) })
            .setMeta("addToHistory", false),
        );
      });
      // Text only: what is pasted here did not go through the backend's cleaning.
      area.addEventListener("paste", (event) => {
        event.preventDefault();
        document.execCommand("insertText", false, event.clipboardData?.getData("text/plain") ?? "");
      });
      area.addEventListener("drop", (event) => event.preventDefault());
      // Everything deleted: no empty block stays behind.
      area.addEventListener("blur", () => {
        const pos = getPos();
        if (pos === undefined || area.textContent?.trim() || area.querySelector("img")) return;
        editor.view.dispatch(editor.state.tr.delete(pos, pos + 1));
      });

      return {
        dom,
        update: (next) => {
          if (next.type !== type) return false;
          if (next.attrs.html !== html) {
            html = next.attrs.html as string;
            area.innerHTML = html;
          }
          return true;
        },
        stopEvent: () => true,
        ignoreMutation: () => true,
      };
    },
});
