import { describe, expect, it, vi } from "vitest";

import { VsCodeCommand } from "@/vscode/utils/ids.ts";
import {
  CHAT_VIEW_ID,
  ChatPlace,
  hideLegacyViews,
  LEGACY_VIEW_IDS,
  NATIVE_CONTAINER_ID,
  type PlacementPorts,
  restoreChat
} from "@/vscode/utils/native/chat-placement.ts";

const MOVE_VIEWS_COMMAND = VsCodeCommand.MOVE_VIEWS;

interface FakeOptions {
  commands?: string[];
  kept?: ChatPlace | undefined;
}

function fakePorts({ commands = [MOVE_VIEWS_COMMAND], kept }: FakeOptions = {}) {
  let remembered = kept;
  const execute = vi.fn(async () => undefined);
  const ports: PlacementPorts = {
    commands: async () => commands,
    execute,
    remembered: () => remembered,
    async remember(place) {
      remembered = place;
    }
  };
  return {
    ports,
    execute,
    kept: () => remembered
  };
}

describe("giving the Chat view back", () => {
  it("moves it to VS Code's own container when an earlier version took it, once", async () => {
    const fake = fakePorts({ kept: ChatPlace.OURS });
    await restoreChat(fake.ports);
    expect(fake.execute).toHaveBeenCalledWith(MOVE_VIEWS_COMMAND, {
      viewIds: [CHAT_VIEW_ID],
      destinationId: NATIVE_CONTAINER_ID
    });
    expect(fake.kept()).toBe(ChatPlace.NATIVE);
    await restoreChat(fake.ports);
    expect(fake.execute).toHaveBeenCalledOnce();
  });

  it.each([ChatPlace.NATIVE, undefined])("leaves a Chat view it never took (%s)", async kept => {
    const fake = fakePorts({ kept });
    await restoreChat(fake.ports);
    expect(fake.execute).not.toHaveBeenCalled();
  });

  it("tries again later when VS Code has no command to move views", async () => {
    const fake = fakePorts({
      commands: [],
      kept: ChatPlace.OURS
    });
    await restoreChat(fake.ports);
    expect(fake.execute).not.toHaveBeenCalled();
    expect(fake.kept()).toBe(ChatPlace.OURS);
  });
});

describe("hiding the earlier tree views", () => {
  const removeCommands = LEGACY_VIEW_IDS.map(view => `${view}.removeView`);

  it("runs VS Code's remove-view command for each view an earlier manifest lists", async () => {
    const fake = fakePorts({ commands: removeCommands });
    await hideLegacyViews(fake.ports);
    for (const command of removeCommands) {
      expect(fake.execute).toHaveBeenCalledWith(command);
    }
  });

  it("does nothing once the manifest no longer lists them", async () => {
    const fake = fakePorts({ commands: [MOVE_VIEWS_COMMAND] });
    await hideLegacyViews(fake.ports);
    expect(fake.execute).not.toHaveBeenCalled();
  });
});
