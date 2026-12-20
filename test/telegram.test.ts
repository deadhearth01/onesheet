import { describe, expect, it } from "vitest";
import { buildCaption, groupsIn } from "../src/worker/telegram";

describe("buildCaption", () => {
  const release = { kind: "song" as const, title: "Rain & <Fire>", description: "One.\n\nTwo.", hashtags: ["#a", "#b"] };

  it("escapes text and uses only the first paragraph", () => {
    expect(buildCaption(release)).toBe("New song out now\n\n<b>Rain &amp; &lt;Fire&gt;</b>\n\nOne.\n\n#a #b");
  });

  it("stays under Telegram's caption limit", () => {
    expect(buildCaption({ ...release, description: "&".repeat(900) }).length).toBeLessThanOrEqual(1024);
  });
});

describe("groupsIn", () => {
  const group = { id: -1, type: "group", title: "Studio" };
  const upgraded = { id: -1001, type: "supergroup", title: "Studio" };

  it("lists a group once after Telegram upgrades it, and ignores private chats", () => {
    const groups = groupsIn([
      { update_id: 1, message: { chat: { id: 5, type: "private" } } },
      { update_id: 2, my_chat_member: { chat: group, new_chat_member: { status: "member" } } },
      { update_id: 3, message: { chat: upgraded } },
      { update_id: 4, message: { chat: group, migrate_to_chat_id: -1001 } },
    ]);
    expect(groups).toEqual([{ id: -1001, title: "Studio" }]);
  });

  it("forgets groups the bot was removed from", () => {
    expect(
      groupsIn([
        { update_id: 1, message: { chat: group } },
        { update_id: 2, my_chat_member: { chat: group, new_chat_member: { status: "kicked" } } },
      ]),
    ).toEqual([]);
  });
});
