import type { ChatId } from "@ide-code-walkthrough/shared";
import { createStepPresenter, type StepPresenter } from "@ide-code-walkthrough/shared/editor";
import type { verifyProvider } from "@ide-code-walkthrough/shared/host";
import { createCoreHost } from "@ide-code-walkthrough/shared/host";
import type { HostAudio, HostPorts } from "@ide-code-walkthrough/shared/host";
import { createOsAudio } from "@ide-code-walkthrough/shared/host/os-audio";
import { clipStateTo } from "@ide-code-walkthrough/shared/host/webview";
import { translate } from "@ide-code-walkthrough/shared/i18n";
import type { AgentRegistry, NarrationService } from "@ide-code-walkthrough/shared/node";
import {
  currentStep,
  decodeSwapState,
  isKeptRun,
  RUN_SWAP_NAME,
  SWAP_NAME
} from "@ide-code-walkthrough/shared/session";
import { CONFIG_SECTION } from "@ide-code-walkthrough/shared/settings";
import * as vscode from "vscode";
import { swapMemory } from "vscode-svelte/entrypoints";

import { StepCard } from "@/vscode/utils/card/step-card.ts";
import { ChatPane } from "@/vscode/utils/chat/chat-pane.ts";
import { createDiagramOpener } from "@/vscode/utils/diagram/vscode-diagram-surface.ts";
import { vscodeEditorPort } from "@/vscode/utils/editor/editor-port.ts";
import type { VsCodeFile } from "@/vscode/utils/editor/editor-port.ts";
import {
  workspaceConfigReader,
  workspaceConfigWriter,
  workspaceLineReader,
  workspaceProjectFiles
} from "@/vscode/utils/host/vscode-adapters.ts";
import { BUNDLED_NATIVE_PATH, Command, ContextKey, FILE_SCHEME, VsCodeCommand } from "@/vscode/utils/ids.ts";
import { vscodeLanguageModels } from "@/vscode/utils/language-models/vscode-language-models.ts";
import {
  languageServerReferences,
  workspaceFileChanges,
  workspaceFileHasher
} from "@/vscode/utils/reliance/vscode-reliance.ts";

/** What a test (or another composition root) can swap: the agent registry, the narration service and the audio. */
export interface HostOptions {
  readonly registry?: AgentRegistry;
  readonly narration?: NarrationService;
  readonly audio?: HostAudio;
  /** Checks a typed API key before it is kept; a test answers without the network. */
  readonly verify?: typeof verifyProvider;
}

function hints() {
  return {
    narrationOff: translate("hint_narration_off")
  } satisfies HostPorts["hints"];
}

function vscodePorts({
  context,
  options,
  root,
  chat,
  step,
  presenter
}: {
  context: vscode.ExtensionContext;
  options: HostOptions;
  root: vscode.Uri | undefined;
  chat: ChatPane;
  step: StepCard;
  presenter: StepPresenter<VsCodeFile> | undefined;
}) {
  return {
    root: root?.scheme === FILE_SCHEME ? root.fsPath : undefined,
    config: {
      reader: workspaceConfigReader(),
      writer: {
        update: (key, value) => workspaceConfigWriter().update(key, value)
      }
    },
    memento: context.workspaceState,
    vault: context.secrets,
    environment: process.env,
    chat,
    step,
    audio:
      options.audio ??
      createOsAudio({
        post: clipStateTo({
          chat,
          step
        }),
        warn(message) {
          void vscode.window.showWarningMessage(message);
        }
      }),
    presenter,
    reliance: {
      references: languageServerReferences(),
      hasher: workspaceFileHasher(),
      changes: workspaceFileChanges()
    },
    files: root === undefined ? undefined : workspaceProjectFiles(root),
    editorModels: vscodeLanguageModels(context.globalStorageUri),
    logoFolder: vscode.Uri.joinPath(context.globalStorageUri, "logos").fsPath,
    nativeFolder: vscode.Uri.joinPath(context.extensionUri, ...BUNDLED_NATIVE_PATH).fsPath,
    speechFolder: vscode.Uri.joinPath(context.globalStorageUri, "speech").fsPath,
    readLines: workspaceLineReader(root),
    notifier: {
      info(message) {
        void vscode.window.showInformationMessage(message);
      },
      warn(message) {
        void vscode.window.showWarningMessage(message);
      }
    },
    hints: hints(),
    openExternal: url => vscode.env.openExternal(vscode.Uri.parse(url)),
    openDiagram: createDiagramOpener(context),
    addAgent() {
      void vscode.commands.executeCommand(Command.ADD_AGENT);
    },
    // The editor Chat's own model picker opens: what is added there, `vscode.lm` lists here
    manageModels() {
      void vscode.commands.executeCommand(VsCodeCommand.MANAGE_CHAT_MODELS);
    },
    onContext({ canNext, canPrevious, isEditorShown }) {
      void vscode.commands.executeCommand(VsCodeCommand.SET_CONTEXT, ContextKey.CAN_NEXT, canNext);
      void vscode.commands.executeCommand(VsCodeCommand.SET_CONTEXT, ContextKey.CAN_PREVIOUS, canPrevious);
      void vscode.commands.executeCommand(VsCodeCommand.SET_CONTEXT, ContextKey.EDITOR_SHOWN, isEditorShown);
    },
    options
  } satisfies HostPorts;
}

/** The walkthrough host inside VS Code: its chat, its editor and its settings. */
export function createWalkthroughHost({
  context,
  options = {}
}: {
  context: vscode.ExtensionContext;
  options?: HostOptions;
}) {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  // The surfaces are built before the host they report to, which they are connected to once it is
  const chat = new ChatPane(context.extensionUri);
  const card = new StepCard(context.extensionUri);
  const presenter =
    root === undefined
      ? undefined
      : createStepPresenter(
          vscodeEditorPort({
            root,
            card
          })
        );
  const disposables: vscode.Disposable[] = [];

  /** Opens the current step's lines with its card below them again. */
  function showStep() {
    const step = currentStep(core.session.current);
    if (step !== undefined) {
      void presenter?.show(step);
    }
  }

  async function showChat(id: ChatId) {
    if (core.session.current.chatId !== id) {
      await core.session.openChat(id);
    }

    core.focusPrompt(null);
  }

  const core = createCoreHost({
    ports: vscodePorts({
      context,
      options,
      root,
      chat,
      step: card,
      presenter
    }),
    overrides: {
      /** A step picked in the chat opens in the editor, also when it is the current one whose card was closed. */
      goTo(target) {
        core.session.goTo(target);
        showStep();
      },
      /** An earlier chat picked from the list opens with its conversation. */
      openRecent(id) {
        void showChat(id);
      }
    }
  });
  card.connect(core.receive);
  const earlier = decodeSwapState(swapMemory(SWAP_NAME).take());
  if (earlier !== undefined) {
    core.session.takeOver(earlier);
    // Goes on with the answer the last version of the code was getting, when there was one
    const kept = swapMemory(RUN_SWAP_NAME).take();
    if (isKeptRun(kept)) {
      core.session.resumeRun(kept);
    }
  }

  chat.connect(core.receive);
  // The comment card has no page to say it has loaded: it gets the state, and PADE is looked for, at once
  core.ready();
  void vscode.commands.executeCommand(VsCodeCommand.SET_CONTEXT, ContextKey.EDITOR_SHOWN, true);
  disposables.push(
    vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration(CONFIG_SECTION)) {
        core.publish();
      }
    })
  );

  return {
    ...core,
    chat,
    showChat,
    showStep,
    /** Opens the current step with the cursor in its card's reply box, which a comment card cannot be given. */
    replyToStep() {
      showStep();
      card.focusReply();
    },
    dispose() {
      // Before anything is torn down: a hot swap disposes this version, then starts the next
      swapMemory(SWAP_NAME).keep(core.session.keptForSwap());
      swapMemory(RUN_SWAP_NAME).keep(core.session.handOverRun());
      core.dispose();
      presenter?.dispose();
      card.dispose();
      chat.dispose();
      for (const disposable of disposables) {
        disposable.dispose();
      }
    }
  };
}

/** The walkthrough host inside VS Code: what `createWalkthroughHost` returns. */
export type WalkthroughHost = ReturnType<typeof createWalkthroughHost>;
