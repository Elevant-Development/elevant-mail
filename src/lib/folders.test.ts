import { describe, expect, it } from "vitest";

import {
  buildFolderTree,
  type FolderNode,
  mailboxTitle,
  shownUnread,
  unifiedFolders,
  unreadBelow,
} from "./folders";
import {
  type Account,
  type Folder,
  type FolderRole,
  UNIFIED_DRAFTS,
  UNIFIED_INBOX,
  UNIFIED_SENT,
} from "./tauri";

function folder(path: string, role: FolderRole | null = null, unreadCount = 0): Folder {
  const pathNames = path.split("/");
  return {
    id: path,
    accountId: "acc",
    name: pathNames[pathNames.length - 1] ?? path,
    path,
    pathNames,
    role,
    unreadCount,
    totalCount: 0,
  };
}

const shape = (nodes: FolderNode[]): unknown[] =>
  nodes.map((node) => (node.children.length > 0 ? [node.label, shape(node.children)] : node.label));

describe("buildFolderTree", () => {
  it("lifts Gmail's special folders out of [Gmail] and groups the rest", () => {
    const tree = buildFolderTree([
      folder("INBOX", "inbox"),
      folder("[Gmail]/Gesendet", "sent"),
      folder("[Gmail]/Alle Nachrichten", "all"),
      folder("[Gmail]/Wichtig"),
      folder("[Gmail]/Markiert"),
      folder("Notes"),
    ]);
    expect(shape(tree)).toEqual([
      "Posteingang",
      "Gesendet",
      "Alle Nachrichten",
      ["Gmail", ["Markiert", "Wichtig"]],
      "Notes",
    ]);
    expect(tree[3]?.folder).toBeNull();
  });

  it("keeps subfolders under their parent, also under the inbox", () => {
    const tree = buildFolderTree([
      folder("INBOX", "inbox"),
      folder("INBOX/Projekte"),
      folder("INBOX/Projekte/2026", null, 3),
      folder("Kunden/Berger", null, 1),
      folder("Kunden"),
    ]);
    expect(shape(tree)).toEqual([
      ["Posteingang", [["Projekte", ["2026"]]]],
      ["Kunden", ["Berger"]],
    ]);
    expect(unreadBelow(tree[0]!)).toBe(3);
    // A listed parent is a real folder, not a group.
    expect(tree[1]?.folder?.path).toBe("Kunden");
  });

  it("names the server folder where a special folder and another share a label", () => {
    const tree = buildFolderTree([
      folder("INBOX", "inbox"),
      folder("Sent", "sent"),
      folder("Gesendet"),
      folder("Papierkorb", "trash"),
      folder("Trash"),
    ]);
    const byLabel = tree.map((node) => [node.label, node.detail]);
    expect(byLabel).toEqual([
      ["Posteingang", undefined],
      ["Gesendet", "Sent"],
      ["Papierkorb", undefined],
      ["Gesendet", undefined],
      ["Trash", undefined],
    ]);
  });

  it("keeps quiet about unread spam, trash and Gmail's All Mail", () => {
    expect(shownUnread(folder("Spam", "junk", 416))).toBe(0);
    expect(shownUnread(folder("[Gmail]/Alle Nachrichten", "all", 11144))).toBe(0);
    expect(shownUnread(folder("INBOX", "inbox", 12))).toBe(12);
    expect(shownUnread(folder("Kunden", null, 3))).toBe(3);
  });
});

describe("unified mailboxes", () => {
  const account = (id: string, inUnifiedInbox = true): Account => ({
    id,
    displayName: id,
    emailAddress: `${id}@example.org`,
    color: "#2da89a",
    inUnifiedInbox,
  });
  const folders = ["one", "two"].flatMap((accountId) =>
    (["inbox", "drafts", "sent", "trash"] as const).map((role) => ({
      ...folder(role, role),
      id: `${accountId}:${role}`,
      accountId,
    })),
  );
  const ids = (mailboxId: string, accounts: Account[]) =>
    unifiedFolders(mailboxId, folders, accounts).map((f) => f.id);

  it("bring together the folders of the accounts in the unified inbox", () => {
    const all = [account("one"), account("two")];
    expect(ids(UNIFIED_INBOX, all)).toEqual(["one:inbox", "two:inbox"]);
    expect(ids(UNIFIED_DRAFTS, all)).toEqual(["one:drafts", "two:drafts"]);
    expect(ids(UNIFIED_SENT, [account("one"), account("two", false)])).toEqual(["one:sent"]);
    expect(ids("one:sent", all)).toEqual([]);
  });

  it("say in the title whether all accounts are in", () => {
    const all = [account("one"), account("two")];
    expect(mailboxTitle(UNIFIED_SENT, folders, all)).toBe("Gesendet · Alle Konten");
    expect(mailboxTitle(UNIFIED_DRAFTS, folders, [account("one"), account("two", false)])).toBe(
      "Entwürfe",
    );
  });
});
