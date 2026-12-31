import { useQueries } from "@tanstack/react-query";
import { type Editor, useEditorState } from "@tiptap/react";
import { useState } from "react";

import { Icon } from "@/components/common/Icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { t } from "@/lib/i18n";
import { type Account, api } from "@/lib/tauri";
import { useUiStore } from "@/stores/ui";

import { signatureRanges } from "./signature";

interface SignatureMenuProps {
  editor: Editor;
  accounts: Account[];
  /** The account the mail goes out from: its signature comes first. */
  accountId: string;
  /** Puts an account's signature in, in place of one there. */
  onInsert: (accountId: string) => void;
  onMove: () => void;
  onRemove: () => void;
}

/**
 * The mail's signature: insert it or swap it for that of another account, move it to the cursor,
 * take it out of this mail, or change the account's own in the settings.
 */
export function SignatureMenu({
  editor,
  accounts,
  accountId,
  onInsert,
  onMove,
  onRemove,
}: SignatureMenuProps) {
  const [open, setOpen] = useState(false);
  const openSettings = useUiStore((s) => s.openSettings);
  const present = useEditorState({
    editor,
    selector: ({ editor }) => signatureRanges(editor).length > 0,
  });
  const ordered = [...accounts].sort(
    (a, b) => Number(b.id === accountId) - Number(a.id === accountId),
  );
  const settings = useQueries({
    queries: ordered.map((account) => ({
      queryKey: ["account-settings", account.id],
      queryFn: () => api.getAccountSettings(account.id),
      enabled: open,
    })),
  });
  const signed = ordered.filter((_, index) => settings[index]?.data?.signature.trim());
  const ownSigned = signed.some((account) => account.id === accountId);

  return (
    // Not modal: a click into the text right after choosing counts.
    <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
      <DropdownMenuTrigger
        aria-label={t("compose.signature")}
        className="flex h-7 items-center gap-1.5 rounded-md px-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground [&_svg]:size-4"
      >
        <Icon name="signature" />
        {t("compose.signature")}
        <Icon name="chevron" className="size-3! rotate-90" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        onCloseAutoFocus={(event) => {
          // Back to writing, unless the settings opened.
          event.preventDefault();
          if (useUiStore.getState().settingsPage === null) editor.commands.focus();
        }}
      >
        {signed.length > 0 && (
          <>
            <p className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
              {present ? t("compose.signature.replace") : t("compose.signature.insert")}
            </p>
            {signed.map((account) => (
              <DropdownMenuItem key={account.id} onSelect={() => onInsert(account.id)}>
                <span
                  aria-hidden
                  className="mx-1 size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: account.color }}
                />
                {account.displayName}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
          </>
        )}
        {present && (
          <>
            <DropdownMenuItem onSelect={onMove}>
              <Icon name="move" />
              {t("compose.signature.move")}
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={onRemove}>
              <Icon name="trash" />
              {t("compose.signature.remove")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem onSelect={() => openSettings({ section: "accounts", accountId })}>
          <Icon name="settings" />
          {ownSigned ? t("compose.signature.edit") : t("compose.signature.create")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
