import { AsyncLocalStorage } from "node:async_hooks";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";

import { createStepPresenter } from "@ide-code-walkthrough/shared/editor";
import { createCoreHost } from "@ide-code-walkthrough/shared/host";
import type { CoreHost as WalkthroughHost } from "@ide-code-walkthrough/shared/host";
import type * as HostModule from "@ide-code-walkthrough/shared/host";
import {
  acpConfigPath,
  addRegistryAgent,
  readAcpConfig,
  readPublicRegistry,
  registryCacheFile,
  removeAcpServer,
  signInToProvider
} from "@ide-code-walkthrough/shared/node";
import type { SendToHost } from "@ide-code-walkthrough/shared/page/step-session.svelte.ts";
import type { WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
import { decodeSwapState, isKeptRun } from "@ide-code-walkthrough/shared/session";
import { readDocument, readEditor, readProjectInfo, resolveReferences } from "intellij-svelte/ide";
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
import { projectLineReader } from "@/jetbrains/src/files/line-reader.ts";
import { diskProjectFiles } from "@/jetbrains/src/files/project-files.ts";
import { createLifetime } from "@/jetbrains/src/host/lifetime.ts";
import { type ChatPort, createChatPort, createStepPort } from "@/jetbrains/src/host/surface-ports.ts";
import { applyContext } from "@/jetbrains/src/ide/action-state.ts";
import { ideEditorCalls } from "@/jetbrains/src/ide/editor-calls.ts";
import type { StepEmbedProps } from "@/jetbrains/src/ide/editor-calls.ts";
import { ideEditorPort } from "@/jetbrains/src/ide/editor-port.ts";
import { HINTS } from "@/jetbrains/src/ide/hints.ts";
import { logoCacheFolder, speechModelFolder } from "@/jetbrains/src/ide/ide-folders.ts";
import { followIdeLanguage } from "@/jetbrains/src/ide/language.ts";
import { memento } from "@/jetbrains/src/ide/memento.ts";
import { balloonNotifier } from "@/jetbrains/src/ide/notifier.ts";
import { secretVault } from "@/jetbrains/src/ide/secret-vault.ts";
import { selectionPrefill } from "@/jetbrains/src/ide/selection-lines.ts";
import { watchFile } from "@/jetbrains/src/reliance/file-watch.ts";
import { ideFileChanges, ideReferences } from "@/jetbrains/src/reliance/ide-reliance.ts";
import { createSettingsForm, type SettingsForm } from "@/jetbrains/src/settings/settings-form.ts";
import { ICON_FOLDER } from "@/jetbrains/src/view/art/icon-art.ts";
import { createIcons, type Icons } from "@/jetbrains/src/view/art/icons.ts";
import { createModelFiles } from "@/jetbrains/src/view/art/model-art.ts";
import { leftRuns } from "@/jetbrains/src/view/memory/swap-memory.ts";
import { createUiMemory, type UiMemory } from "@/jetbrains/src/view/memory/ui-memory.ts";
import { createGuard } from "@/shared/src/guard.ts";
import { diskFileHasher } from "@/shared/src/node/files/disk-file-hasher.ts";

/** The chat tool window's title, which is its id. */
const CHAT_TOOL_WINDOW = "Code Walkthrough";

/** What the chat component takes: the line the host updates it by, and what it asks of the host. */
export interface ChatBinding {
  readonly port: ChatPort;
  readonly icons: Icons;
  readonly memory: UiMemory;
  readonly send: SendToHost;
}

/** The running plugin: the host, and the two surfaces bound to it. */
export interface Running {
  readonly host: WalkthroughHost;
  readonly chat: ChatBinding;
  readonly step: StepEmbedProps;
  /** The Settings page's data, made anew for each swapped-in host. */
  readonly settings: SettingsForm;
  /** Calls `listener` after the host's code was swapped, so an open page reads it again; returns the stop. */
  onSwap(listener: () => void): () => void;
  /** Stops it. `isSwapped`: new code takes its place in this process, and goes on with an answer still coming. */
  dispose(options?: { isSwapped: boolean }): void;
}

export interface WalkthroughSetup {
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
  const workspace = {
    resolveReferences,
    watchFile
  };
  const config = pluginConfig();
  const store = memento(projectStorage);
  const memory = createUiMemory(store);
  const logoFolder = await logoCacheFolder();
  const icons = createIcons({
    assetFolder: runtime.getURL(ICON_FOLDER),
    modelFolder: `${logoFolder}/icons`
  });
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
        warn(message) {
          balloonNotifier.warn(message);
        }
      }),
      absolutePath: file => (root === undefined ? file : `${root}/${file}`)
    })
  );
  if (!memory.read().isEditorShown) {
    await presenter.setEnabled(false);
  }

  const ports: Parameters<typeof createCoreHost>[0]["ports"] = {
    root,
    config,
    memento: store,
    vault: secretVault(credentials),
    environment: process.env,
    chat,
    step,
    presenter,
    reliance: {
      references: ideReferences(workspace),
      hasher: diskFileHasher,
      changes: ideFileChanges(workspace)
    },
    files: root === undefined ? undefined : diskProjectFiles(root),
    nativeFolder: fileURLToPath(runtime.getURL(RENDERER_FOLDER)),
    isAcpFromIde: true,
    // The agents are set up on the Settings page
    addAgent() {
      void runtime.openOptionsPage();
    },
    readLines: projectLineReader({
      root,
      readDocument
    }),
    notifier: balloonNotifier,
    hints: HINTS,
    openExternal: open,
    logoFolder,
    speechFolder: await speechModelFolder(),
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
  const agentIcons = createModelFiles(`${logoFolder}/icons`);
  function settingsForm() {
    return createSettingsForm({
      config,
      // Asked each time: a swapped-in host has objects of its own, running the new code
      apiKeys: () => bindings.host.apiKeys,
      onKeysChanged: () => bindings.host.refreshAgents(),
      voices: () => bindings.host.narrationVoices(),
      signInToVoices: provider => signInToProvider({ provider }),
      preview: text => bindings.host.previewVoice(text),
      offeredAgents: () => bindings.host.offeredAgents(),
      logosLoaded: () => bindings.host.loadLogos(),
      registryAgents: () => readPublicRegistry({ cacheFile: registryCacheFile(logoFolder) }),
      installAgent: ({ agent, signal }) =>
        addRegistryAgent({
          agent,
          signal
        }),
      addedAgents: {
        names: () => readAcpConfig(acpConfigPath(homedir())).servers.map(server => server.name),
        remove: name =>
          removeAcpServer({
            file: acpConfigPath(homedir()),
            name
          })
      },
      onLogosChange: listener => bindings.host.onLogosChange(listener),
      agentIcon(agent) {
        const logo = bindings.host.agentLogo(agent);
        return logo === undefined ? undefined : agentIcons({ logo: logo.dataUrl });
      }
    });
  }

  let settings = settingsForm();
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
    settings = settingsForm();
    for (const listener of swapListeners) {
      listener();
    }
  }

  hostSwaps.add(swapHost);
  const unsubscribe = pluginSettings().subscribe(() => bindings.host.settingsChanged());
  function onPageHide() {
    dispose();
  }

  function dispose({ isSwapped = false }: { isSwapped?: boolean } = {}) {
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
    chat: {
      icons,
      memory,
      port: chat,
      send
    },
    step: card,
    get settings() {
      return settings;
    },
    onSwap(listener: () => void) {
      swapListeners.add(listener);
      return () => {
        swapListeners.delete(listener);
      };
    }
  } satisfies Running;
}

/** The plugin, started on first use: by the project opening, a tool window or an action, whichever comes first. */
export function createWalkthrough(setup: WalkthroughSetup) {
  followIdeLanguage();
  const { ready, abandon, take } = createLifetime<Running>(signal =>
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
    async dispose(options?: { isSwapped: boolean }) {
      const spent = await take();
      spent?.dispose(options);
    },
    /** Brings the chat forward with its prompt focused, starting with a question about the selection when there is one. */
    async ask() {
      const { host } = await ready();
      const editor = await readEditor();
      const { basePath } = await readProjectInfo();
      host.focusPrompt(
        selectionPrefill({
          root: basePath?.replaceAll("\\", "/"),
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

export type Walkthrough = ReturnType<typeof createWalkthrough>;
