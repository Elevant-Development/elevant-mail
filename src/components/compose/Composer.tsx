import { type Editor, EditorContent, useEditor } from "@tiptap/react";
import { Placeholder } from "@tiptap/extensions";
import StarterKit from "@tiptap/starter-kit";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";

import { Icon } from "@/components/common/Icon";
import { IconButton } from "@/components/common/IconButton";
import { Notice } from "@/components/common/Notice";
import { Button } from "@/components/ui/button";
import { type BlockInfo, documentText, signatureBlock, signatureIndex } from "@/lib/compose";
import { formatSize } from "@/lib/formatting";
import { describeError, type UserError } from "@/lib/errors";
import { locale, t } from "@/lib/i18n";
import { api } from "@/lib/tauri";
import { cn } from "@/lib/utils";
import { useAccounts } from "@/queries/accounts";
import { type Draft, useUiStore } from "@/stores/ui";
import { useUndoStore } from "@/stores/undo";

import { AddressField } from "./AddressField";
import { EditorToolbar } from "./EditorToolbar";
import {
  HtmlSignature,
  isSignature,
  leaveSignature,
  Signature,
  signatureRanges,
} from "./signature";
import { SignatureMenu } from "./SignatureMenu";

interface ComposerProps {
  className?: string;
  /** Narrow windows: back to the list; the draft stays. */
  onBack?: () => void;
}

/** A signature at a position or in place of a range; the cursor stays in the text. */
function placeSignature(editor: Editor, at: number | { from: number; to: number }, block: string) {
  editor
    .chain()
    .insertContentAt(at, block, { updateSelection: false })
    .command(leaveSignature)
    .run();
}

/** The draft the reader column shows; nothing while none is open. */
export function Composer({ className, onBack }: ComposerProps) {
  const draft = useUiStore((s) => (s.composeKey ? s.drafts[s.composeKey] : undefined));
  if (!draft) return null;
  // Keyed: another draft gets its own editor.
  return <DraftEditor key={draft.key} draft={draft} className={className} onBack={onBack} />;
}

function DraftEditor({ draft, className, onBack }: ComposerProps & { draft: Draft }) {
  const { data: accounts = [] } = useAccounts();
  const updateDraft = useUiStore((s) => s.updateDraft);
  const closeCompose = useUiStore((s) => s.closeCompose);
  const discardDraft = useUiStore((s) => s.discardDraft);
  const [showCopies, setShowCopies] = useState(draft.cc.length > 0 || draft.bcc.length > 0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<UserError | null>(null);
  const queryClient = useQueryClient();
  const attachmentsKey = ["draftAttachments", draft.key];
  const { data: attachments = [] } = useQuery({
    queryKey: attachmentsKey,
    queryFn: () => api.listAttachments(draft.key),
  });
  const [attaching, setAttaching] = useState(false);
  const [dragging, setDragging] = useState(false);
  // The user put the cursor somewhere (click or key), not just the autofocus at the start.
  const placed = useRef(false);

  /** Saves the draft first: files hang on it in the backend. */
  const attach = async (how: (key: string) => Promise<unknown>) => {
    setAttaching(true);
    setError(null);
    try {
      await api.saveDraft(useUiStore.getState().drafts[draft.key] ?? draft);
      await how(draft.key);
    } catch (cause) {
      setError(describeError(cause));
    } finally {
      setAttaching(false);
      void queryClient.invalidateQueries({ queryKey: attachmentsKey });
    }
  };

  // Files dragged onto the window go to this draft while it is open.
  useEffect(() => {
    const stop = api.onFileDrag((state) => {
      setDragging(state === "over");
      if (state === "drop") void attach(api.attachDropped);
    });
    return () => void stop.then((unlisten) => unlisten());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.key]);
  const update = (changes: Partial<Draft>) => updateDraft(draft.key, changes);
  // Kept on this device a moment after each change; leaving it uploads it (useDraftLeaving).
  const current = useUiStore((s) => s.drafts[draft.key]);
  useEffect(() => {
    if (!current) return;
    const timer = window.setTimeout(() => void api.saveDraft(current), 1500);
    return () => window.clearTimeout(timer);
  }, [current]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        link: { openOnClick: false, autolink: true, protocols: ["mailto"] },
      }),
      Placeholder.configure({ placeholder: t("compose.placeholder") }),
      Signature,
      HtmlSignature,
    ],
    content: draft.html,
    // With recipients (a reply) the text starts above the quote; otherwise "To" comes first.
    autofocus: draft.to.length > 0 ? "start" : false,
    editorProps: {
      attributes: {
        class: "compose-editor min-h-full outline-none",
        "aria-label": t("compose.body"),
        "aria-multiline": "true",
      },
      handleDOMEvents: {
        mousedown: () => {
          placed.current = true;
          return false;
        },
        keydown: () => {
          placed.current = true;
          return false;
        },
      },
    },
    onCreate: ({ editor }) => update({ text: documentText(editor.getJSON()) }),
    onUpdate: ({ editor }) =>
      update({ html: editor.getHTML(), text: documentText(editor.getJSON()) }),
  });

  const send = async () => {
    if (!editor || sending) return;
    // What the store holds now: an address typed but not turned into a chip has just been.
    const latest = useUiStore.getState().drafts[draft.key] ?? draft;
    setSending(true);
    setError(null);
    try {
      await api.sendMessage(
        {
          accountId: latest.accountId,
          to: latest.to,
          cc: latest.cc,
          bcc: latest.bcc,
          subject: latest.subject,
          html: editor.getHTML(),
          text: documentText(editor.getJSON()),
          inReplyTo: latest.mode === "forward" ? null : latest.sourceId,
        },
        draft.key,
      );
      discardDraft(draft.key);
      useUndoStore.getState().show(t("compose.sent"), null);
    } catch (cause) {
      setError(describeError(cause));
    } finally {
      setSending(false);
    }
  };

  const accountSettings = (accountId: string) =>
    queryClient.fetchQuery({
      queryKey: ["account-settings", accountId],
      queryFn: () => api.getAccountSettings(accountId),
    });

  /** Another sending account brings its signature in place of the one there. */
  const switchAccount = async (accountId: string) => {
    update({ accountId });
    if (!editor) return;
    const { signature, signatureHtml } = await accountSettings(accountId);
    const [range] = signatureRanges(editor);
    // Removed from this mail: it stays out.
    if (!range) return;
    const block = signatureBlock(signature, signatureHtml);
    if (block) placeSignature(editor, range, block);
    else editor.chain().deleteRange(range).run();
  };

  /**
   * Where a signature goes, as a position in the document: below the line with the cursor, or
   * where the user did not place one, below the text written above the quote.
   */
  const signaturePosition = (editor: Editor, belowQuote: boolean) => {
    const { doc, selection } = editor.state;
    const blocks: BlockInfo[] = [];
    const starts: number[] = [];
    doc.forEach((node, offset, index) => {
      const next = index + 1 < doc.childCount ? doc.child(index + 1) : null;
      const text = node.textContent.trim();
      const signature = isSignature(node.type.name);
      starts.push(offset);
      blocks.push({
        signature,
        empty: !signature && text === "",
        quote:
          node.type.name === "blockquote" ||
          (next?.type.name === "blockquote" && text.endsWith(":")) ||
          text.startsWith(t("compose.forwarded")),
      });
    });
    const index = placed.current
      ? selection.$from.index(0) + 1
      : signatureIndex(blocks, belowQuote);
    return starts[index] ?? doc.content.size;
  };

  /**
   * An account's signature into this mail, also where the settings leave it out: in place of the
   * one there, or at `signaturePosition`.
   */
  const insertSignature = async (accountId: string) => {
    if (!editor) return;
    const { signature, signatureHtml, signatureUse } = await accountSettings(accountId);
    const block = signatureBlock(signature, signatureHtml);
    if (!block) return;
    const [existing] = signatureRanges(editor);
    const at = existing ?? signaturePosition(editor, signatureUse.belowQuote);
    placeSignature(editor, at, block);
  };

  /** The signature as it is in this mail, changes included, to below the cursor's line. */
  const moveSignature = async () => {
    if (!editor) return;
    const { signatureUse } = await accountSettings(
      useUiStore.getState().drafts[draft.key]?.accountId ?? draft.accountId,
    );
    const [range] = signatureRanges(editor);
    const node = range && editor.state.doc.nodeAt(range.from);
    if (!range || !node) return;
    const target = signaturePosition(editor, signatureUse.belowQuote);
    // Right there already.
    if (target >= range.from && target <= range.to) return;
    editor
      .chain()
      .command(({ tr }) => {
        tr.delete(range.from, range.to);
        tr.insert(tr.mapping.map(target), node);
        return true;
      })
      .command(leaveSignature)
      .run();
  };

  const removeSignature = () => {
    if (!editor) return;
    // From the last one up, so the positions of the others stay right.
    const chain = editor.chain();
    for (const range of signatureRanges(editor).reverse()) chain.deleteRange(range);
    chain.run();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      // After the address field took what was typed (it handles the key first).
      queueMicrotask(() => void send());
    } else if (event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      document.querySelector<HTMLElement>("[data-link-button]")?.click();
    }
  };

  const account = accounts.find((a) => a.id === draft.accountId);

  return (
    <section
      aria-label={t(`compose.title.${draft.mode}`)}
      onKeyDown={onKeyDown}
      className={cn("relative flex min-h-0 min-w-0 flex-col", className)}
    >
      <header className="flex h-12 shrink-0 items-center gap-1 border-b pr-3 pl-4">
        {onBack && (
          <IconButton label={t("reader.back")} icon={<Icon name="back" />} onClick={onBack} />
        )}
        <h2 className="truncate font-heading font-semibold tracking-tight">
          {t(`compose.title.${draft.mode}`)}
        </h2>
        <div className="ml-auto flex items-center gap-1">
          <IconButton
            label={t("compose.discard")}
            icon={<Icon name="trash" />}
            onClick={() => {
              discardDraft(draft.key);
              void api.discardDraft(draft.key);
            }}
          />
          <IconButton
            label={t("compose.close")}
            icon={<Icon name="close" />}
            onClick={closeCompose}
          />
        </div>
      </header>

      <div className="shrink-0 divide-y border-b">
        {accounts.length > 1 && (
          <div className="flex min-h-10 items-center gap-2 px-4 py-1.5">
            <label htmlFor="compose-from" className="w-14 shrink-0 text-sm text-muted-foreground">
              {t("compose.field.from")}
            </label>
            <select
              id="compose-from"
              value={draft.accountId}
              onChange={(event) => void switchAccount(event.target.value)}
              className="h-7 min-w-0 flex-1 truncate rounded-md bg-transparent text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.displayName} · {a.emailAddress}
                </option>
              ))}
            </select>
          </div>
        )}
        <AddressField
          label={t("compose.field.to")}
          addresses={draft.to}
          onChange={(to) => update({ to })}
          autoFocus={draft.to.length === 0}
          extra={
            !showCopies && (
              <button
                type="button"
                onClick={() => setShowCopies(true)}
                className="mt-1 shrink-0 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                {t("compose.showCopies")}
              </button>
            )
          }
        />
        {showCopies && (
          <>
            <AddressField
              label={t("compose.field.cc")}
              addresses={draft.cc}
              onChange={(cc) => update({ cc })}
            />
            <AddressField
              label={t("compose.field.bcc")}
              addresses={draft.bcc}
              onChange={(bcc) => update({ bcc })}
            />
          </>
        )}
        <div className="flex min-h-10 items-center gap-2 px-4 py-1.5">
          <label htmlFor="compose-subject" className="w-14 shrink-0 text-sm text-muted-foreground">
            {t("compose.field.subject")}
          </label>
          <input
            id="compose-subject"
            value={draft.subject}
            onChange={(event) => update({ subject: event.target.value })}
            className="h-7 min-w-0 flex-1 bg-transparent text-sm font-medium outline-none"
          />
        </div>
      </div>

      {editor && (
        <EditorToolbar editor={editor}>
          <SignatureMenu
            editor={editor}
            accounts={accounts}
            accountId={draft.accountId}
            onInsert={(accountId) => void insertSignature(accountId)}
            onMove={() => void moveSignature()}
            onRemove={removeSignature}
          />
        </EditorToolbar>
      )}
      <div
        className="min-h-0 flex-1 cursor-text overflow-y-auto px-5 py-4"
        onMouseDown={(event) => {
          // A click below the text still writes.
          if (event.target === event.currentTarget) {
            event.preventDefault();
            editor?.commands.focus("end");
          }
        }}
      >
        <EditorContent editor={editor} className="h-full" />
      </div>
      {dragging && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-2 z-20 flex items-center justify-center rounded-2xl border-2 border-dashed border-primary/60 bg-background/80 text-sm font-medium"
        >
          <Icon name="paperclip" className="mr-2 size-4 text-primary" />
          {t("compose.dropToAttach")}
        </div>
      )}

      {attachments.length > 0 && (
        <ul
          aria-label={t("compose.attachments")}
          className="flex shrink-0 flex-wrap gap-2 border-t px-4 py-2.5"
        >
          {attachments.map((file) => (
            <li
              key={file.id}
              className="flex h-8 max-w-64 min-w-0 items-center gap-2 rounded-lg border bg-muted/40 pr-1 pl-2.5 text-sm"
            >
              <Icon name="paperclip" className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 truncate">{file.fileName}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {formatSize(file.size, locale)}
              </span>
              <button
                type="button"
                aria-label={t("compose.removeAttachment", { name: file.fileName })}
                onClick={() =>
                  void api
                    .detachAttachment(file.id)
                    .then(() => queryClient.invalidateQueries({ queryKey: attachmentsKey }))
                }
                className="flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground [&_svg]:size-3"
              >
                <Icon name="close" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <footer className="grid shrink-0 gap-2 border-t px-4 py-3">
        {error && (
          <Notice tone="error" text={[error.message, error.action].filter(Boolean).join(" ")} />
        )}
        <div className="flex items-center gap-3">
          <Button onClick={() => void send()} disabled={sending || !editor}>
            {sending ? <Icon name="spinner" className="animate-spin" /> : <Icon name="sent" />}
            {sending ? t("compose.sending") : t("compose.send")}
          </Button>
          <IconButton
            label={t("compose.attach")}
            icon={
              attaching ? (
                <Icon name="spinner" className="animate-spin" />
              ) : (
                <Icon name="paperclip" />
              )
            }
            disabled={attaching}
            onClick={() => void attach(api.pickAttachments)}
          />
          <span className="text-xs text-muted-foreground">{t("compose.sendHint")}</span>
          {account && (
            <span className="ml-auto truncate text-xs text-muted-foreground">
              {account.emailAddress}
            </span>
          )}
        </div>
      </footer>
    </section>
  );
}
