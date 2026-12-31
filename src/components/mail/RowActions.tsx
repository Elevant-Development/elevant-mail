import { Icon, type IconName } from "@/components/common/Icon";
import { t } from "@/lib/i18n";
import type { Conversation } from "@/lib/tauri";
import { cn } from "@/lib/utils";

interface RowActionsProps {
  message: Conversation;
  /** Off for mail that is in the archive already. */
  archivable: boolean;
  /** Deleting does not go into the trash. */
  forGood: boolean;
  onSetRead: (read: boolean) => void;
  onSetFlagged: (flagged: boolean) => void;
  onArchive: () => void;
  onTrash: () => void;
}

function RowAction({
  label,
  icon,
  filled,
  className,
  onClick,
}: {
  label: string;
  icon: IconName;
  filled?: boolean;
  className?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      // The list is one tab stop; the keyboard has u, s, e and Delete for these.
      tabIndex={-1}
      // The focus stays where it was: the row may be gone after the click.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        "flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [&_svg]:size-4",
        className,
      )}
    >
      <Icon name={icon} filled={filled} />
    </button>
  );
}

/**
 * Shown over a row's date while the mouse is on the row (the `group/row` around both): what is
 * done most, without opening the mail. Beside the row's button, not in it, so a click does not
 * open the mail. The right-click menu has the rest.
 */
export function RowActions({
  message,
  archivable,
  forGood,
  onSetRead,
  onSetFlagged,
  onArchive,
  onTrash,
}: RowActionsProps) {
  return (
    <div className="absolute top-1.5 right-1.5 hidden items-center rounded-lg border bg-popover p-0.5 shadow-sm group-hover/row:flex [[data-mail-drag]_&]:hidden">
      <RowAction
        label={message.isRead ? t("reader.markUnread") : t("reader.markRead")}
        icon={message.isRead ? "mail" : "mailOpen"}
        onClick={() => onSetRead(!message.isRead)}
      />
      <RowAction
        label={message.isFlagged ? t("reader.unflag") : t("reader.flag")}
        icon="star"
        filled={message.isFlagged}
        className={cn(message.isFlagged && "text-amber-400 hover:text-amber-400")}
        onClick={() => onSetFlagged(!message.isFlagged)}
      />
      {archivable && <RowAction label={t("reader.archive")} icon="archive" onClick={onArchive} />}
      <RowAction
        label={forGood ? t("reader.deleteForever") : t("reader.delete")}
        icon="trash"
        className="hover:bg-destructive/10 hover:text-destructive"
        onClick={onTrash}
      />
    </div>
  );
}
