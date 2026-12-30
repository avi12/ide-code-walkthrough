import { AsyncLocalStorage } from "node:async_hooks";
import { fileURLToPath } from "node:url";

import { createStepPresenter } from "@ide-code-walkthrough/shared/editor";
import { createCoreHost } from "@ide-code-walkthrough/shared/host";
import type { HostPorts } from "@ide-code-walkthrough/shared/host";
import type * as HostModule from "@ide-code-walkthrough/shared/host";
import type { WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
import { decodeSwapState, isKeptRun } from "@ide-code-walkthrough/shared/session";
import { readEditor, readProjectInfo, resolveReferences } from "intellij-svelte/ide";
import {
  addEventListener,
  credentials,
  open,
  projectStorage,
  removeEventListener,
  runtime,
  sidePanel
} from "intellij-svelte/web-apis";
import type { Component } from "svelte";
import { z } from "zod";

import { pluginConfig, pluginSettings } from "@/jetbrains/src/config/plugin-settings.ts";
import { createDiagramDrawer } from "@/jetbrains/src/diagram/diagram-drawer.ts";
import { RENDERER_FOLDER, rendererPublicPath } from "@/jetbrains/src/diagram/renderer-location.ts";
import { createLifetime } from "@/jetbrains/src/host/lifetime.ts";
import { createChatPort, createStepPort } from "@/jetbrains/src/host/surface-ports.ts";
import { applyContext } from "@/jetbrains/src/ide/action-state.ts";
import { ideEditorCalls } from "@/jetbrains/src/ide/editor-calls.ts";
import type { StepEmbedProps } from "@/jetbrains/src/ide/editor-calls.ts";
import { ideEditorPort } from "@/jetbrains/src/ide/editor-port.ts";
import { HINTS } from "@/jetbrains/src/ide/hints.ts";
import { pluginFolders } from "@/jetbrains/src/ide/ide-folders.ts";
import { followIdeLanguage } from "@/jetbrains/src/ide/language.ts";
import { memento } from "@/jetbrains/src/ide/memento.ts";
import { balloonNotifier } from "@/jetbrains/src/ide/notifier.ts";
import { secretVault } from "@/jetbrains/src/ide/secret-vault.ts";
import { selectionPrefill } from "@/jetbrains/src/ide/selection-lines.ts";
import { watchFile } from "@/jetbrains/src/reliance/file-watch.ts";
import { ideFileChanges, ideReferences } from "@/jetbrains/src/reliance/ide-reliance.ts";
import { createSettingsForm } from "@/jetbrains/src/settings/settings-form.ts";
import { createIcons } from "@/jetbrains/src/view/art/icons.ts";
import { createModelFiles } from "@/jetbrains/src/view/art/model-art.ts";
import { leftRuns } from "@/jetbrains/src/view/memory/swap-memory.ts";
import { createUiMemory } from "@/jetbrains/src/view/memory/ui-memory.ts";
import { createGuard } from "@/shared/src/guard.ts";
import { diskFileHasher } from "@/shared/src/node/files/disk-file-hasher.ts";
import { diskProjectFiles } from "@/shared/src/node/files/disk-project-files.ts";

/** The chat tool window's title, which is its id. */
const CHAT_TOOL_WINDOW = "Code Walkthrough";

interface WalkthroughSetup {
  /** The Svelte component shown under the step's lines: the step card. */
  readonly stepEmbed: Component<StepEmbedProps>;
}

/**
 * The plugin is shared by every entrypoint, so it is started outside whichever one asked first: started inside
 * `background`, an edit of `background.ts` under `dev` would stop its file watchers and listeners for good.
 * TODO: intellij-svelte's `runForPluginLifetime` does this, once the linked build has it.
 */
const outsideEntrypoints = AsyncLocalStorage.snapshot();

/** The running hosts' ways of taking a new version of the host's class. */
const hostSwaps = new Set<(next: typeof HostModule) => void>();

import.meta.hot?.accept(["@ide-code-walkthrough/shared/host"], ([next]) => {
  if (isHostModule(next)) {
    for (const swap of hostSwaps) {
      swap(next);
    }
  }
});

const hostModuleShape = z.looseObject({ createCoreHost: z.custom(value => typeof value === "function") });
const isHostModule = createGuard(z.custom<typeof HostModule>(createGuard(hostModuleShape)));

/** Starts a host; answers undefined, leaving nothing behind, when `signal` says the plugin stopped meanwhile. */
async function start({ stepEmbed, signal }: WalkthroughSetup & { signal: AbortSignal }) {
  const { basePath } = await readProjectInfo();
  const root = basePath?.replaceAll("\\", "/");
  const chat = createChatPort();
  const step = createStepPort();
  function send(message: WebviewMessage) {
    bindings.host.receive(message);
  }
  const config = pluginConfig();
  const store = memento(projectStorage);
  const memory = createUiMemory(store);
  const { logos: logoFolder, speech: speechFolder } = await pluginFolders();
  const modelFile = createModelFiles(`${logoFolder}/icons`);
  const icons = createIcons(modelFile);
  const card = {
    drawDiagram: createDiagramDrawer({ binary: fileURLToPath(runtime.getURL(rendererPublicPath())) }),
    icons,
    memory,
    port: step,
    send
  } satisfies StepEmbedProps;
  const presenter = createStepPresenter(
    ideEditorPort({
      calls: ideEditorCalls({
        stepEmbed,
        card,
        warn: balloonNotifier.warn
      }),
      absolutePath: file => (root === undefined ? file : `${root}/${file}`)
    })
  );
  if (!memory.read().isEditorShown) {
    await presenter.setEnabled(false);
  }

  const ports: HostPorts = {
    root,
    config,
    memento: store,
    vault: secretVault(credentials),
    environment: process.env,
    chat,
    step,
    presenter,
    reliance: {
      references: ideReferences(resolveReferences),
      hasher: diskFileHasher,
      changes: ideFileChanges(watchFile)
    },
    files: root === undefined ? undefined : diskProjectFiles(root),
    nativeFolder: fileURLToPath(runtime.getURL(RENDERER_FOLDER)),
    isAcpFromIde: true,
    // The agents are set up on the Settings page
    addAgent() {
      void runtime.openOptionsPage();
    },
    notifier: balloonNotifier,
    hints: HINTS,
    openExternal: open,
    logoFolder,
    speechFolder,
    onContext(context) {
      memory.keep({ isEditorShown: context.isEditorShown });
      applyContext(context);
    }
  };
  // From here to the end nothing waits, so a stop comes either before the host is there or after it listens for one
  if (signal.aborted) {
    return undefined;
  }

  const bindings = { host: createCoreHost({ ports }) };
  const swapListeners = new Set<() => void>();
  const settings = createSettingsForm({
    config,
    host: () => bindings.host,
    logoFolder,
    modelFile
  });
  // What was on screen when the plugin last stopped, and the answer an earlier version of its code was getting
  bindings.host.restoreOpenChat();
  const leftRun = leftRuns.take();
  if (isKeptRun(leftRun)) {
    bindings.host.session.resumeRun(leftRun);
  }

  // An edit to the host's own code changes it under the open panel: the next host takes the chat and a running answer
  // over, so nothing on screen starts again
  function swapHost(next: typeof HostModule) {
    const previous = bindings.host;
    const chatKept = decodeSwapState(previous.session.keptForSwap());
    const run = previous.session.handOverRun();

    // The old host runs the new code on what the old code built, so it may not manage to stop; the new one starts anyway
    try {
      previous.dispose({ isHandedOver: true });
    } catch (error) {
      console.warn("The previous host did not stop cleanly", error);
    }
    bindings.host = next.createCoreHost({ ports });

    if (chatKept) {
      bindings.host.restore(chatKept);
    }

    if (isKeptRun(run)) {
      bindings.host.session.resumeRun(run);
    }

    bindings.host.ready();
    for (const listener of swapListeners) {
      listener();
    }
  }

  hostSwaps.add(swapHost);
  const unsubscribe = pluginSettings().subscribe(() => bindings.host.settingsChanged());
  function onPageHide() {
    dispose({ isSwapped: false });
  }

  /** Stops it. `isSwapped`: new code takes its place in this process, and goes on with an answer still coming. */
  function dispose({ isSwapped }: { isSwapped: boolean }) {
    removeEventListener("pagehide", onPageHide);
    hostSwaps.delete(swapHost);
    unsubscribe();
    memory.flush();

    if (isSwapped) {
      leftRuns.keep(bindings.host.session.handOverRun());
    }

    // The card goes even when the host fails to stop, or a swapped-out instance would leave it in the editor
    try {
      bindings.host.dispose();
    } finally {
      void presenter.clear();
    }
  }

  addEventListener("pagehide", onPageHide);
  return {
    dispose,
    get host() {
      return bindings.host;
    },
    /** What the chat component takes: the line the host updates it by, and what it asks of the host. */
    chat: {
      icons,
      memory,
      port: chat,
      send
    },
    /** The Settings page's data. */
    settings,
    /** Calls `listener` after the host's code was swapped, so an open page reads it again; returns the stop. */
    onSwap(listener: () => void) {
      swapListeners.add(listener);
      return () => {
        swapListeners.delete(listener);
      };
    }
  };
}

/** The running plugin: the host, and what the chat and the Settings page are bound to. */
export type Running = NonNullable<Awaited<ReturnType<typeof start>>>;

/** The plugin, started on first use: by the project opening, a tool window or an action, whichever comes first. */
export function createWalkthrough(setup: WalkthroughSetup) {
  followIdeLanguage();
  const { ready, abandon, take } = createLifetime(signal =>
    outsideEntrypoints(() =>
      start({
        ...setup,
        signal
      })
    )
  );
  addEventListener("pagehide", abandon);

  return {
    ready,
    /** Stops it for new code to take its place. */
    async swapOut() {
      const spent = await take();
      spent?.dispose({ isSwapped: true });
    },
    /** Brings the chat forward with its prompt focused, starting with a question about the selection when there is one. */
    async ask() {
      const { host } = await ready();
      const editor = await readEditor();
      const { basePath } = await readProjectInfo();
      host.focusPrompt(
        selectionPrefill({
          root: basePath ?? undefined,
          editor
        })
      );
      await sidePanel.open({ id: CHAT_TOOL_WINDOW });
    },
    async next() {
      (await ready()).host.next();
    },
    async previous() {
      (await ready()).host.previous();
    },
    async toggleEditor() {
      await (await ready()).host.toggleEditor();
    }
  };
}
