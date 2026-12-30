import type { AgentBackend } from "@ide-code-walkthrough/shared";
import { createStepPresenter } from "@ide-code-walkthrough/shared/editor";
import type { ContextState, HostPorts } from "@ide-code-walkthrough/shared/host";
import { webviewChatSurface, webviewStepSurface } from "@ide-code-walkthrough/shared/host/webview";
import type { ChatHostMessage, StepHostMessage } from "@ide-code-walkthrough/shared/protocol";
import { fakeNarration, registryFor, STEP_FILE } from "@ide-code-walkthrough/shared/testing";

import { ideEditorPort } from "@/jetbrains/src/ide/editor-port.ts";
import type { EditorCalls } from "@/jetbrains/src/ide/editor-port.ts";
import { HINTS } from "@/jetbrains/src/ide/hints.ts";
import { memento } from "@/jetbrains/src/ide/memento.ts";
import type { createSettingsForm } from "@/jetbrains/src/settings/settings-form.ts";

export { fakeBackend, stepAt, WALKTHROUGH_ANSWER } from "@ide-code-walkthrough/shared/testing";

const PROJECT_ROOT = "/work";
export const APP_TEXT = Array.from({ length: 20 }, (_, index) => `line ${index + 1} of the app`).join("\n");

/** Editor calls that record what the presenter asked of the IDE. */
export function recordingEditor() {
  const log: string[] = [];
  /** The first line each place of the card keeps in view. */
  const keptFrom: number[] = [];
  const calls = {
    openFile({ path, line, isFocused }) {
      log.push(`open ${path}:${line}${isFocused ? "" : " unfocused"}`);
      return Promise.resolve();
    },
    readDocument: path => Promise.resolve(path.endsWith(STEP_FILE) ? { text: APP_TEXT } : null),
    addHighlighters({ ranges, style }) {
      const [range] = ranges;
      log.push(`mark ${range?.startLine}-${range?.endLine} ${style.layer}`);
      return Promise.resolve({
        remove() {
          log.push(`unmark ${range?.startLine}-${range?.endLine}`);
          return Promise.resolve();
        }
      });
    },
    scrollTo({ line }) {
      log.push(`scroll ${line}`);
      return Promise.resolve();
    },
    mountCard({ afterLine, keepInViewFromLine }) {
      log.push(`card after ${afterLine}`);
      keptFrom.push(keepInViewFromLine);
      return Promise.resolve({
        moveTo({ afterLine: toLine, keepInViewFromLine: fromLine }) {
          log.push(`card moves after ${toLine}`);
          keptFrom.push(fromLine);
          return Promise.resolve();
        },
        dispose() {
          log.push("card gone");
          return Promise.resolve();
        }
      });
    },
    warn(message) {
      log.push(`warn ${message}`);
    }
  } satisfies EditorCalls;
  return {
    log,
    keptFrom,
    presenter: createStepPresenter(
      ideEditorPort({
        calls,
        absolutePath: file => `${PROJECT_ROOT}/${file}`
      })
    )
  };
}

/** The settings ports over plain values, by key. */
export function valuesConfig(values: Record<string, unknown>) {
  return {
    reader: {
      get: key => values[key]
    },
    writer: {
      update(key, value) {
        values[key] = value;
        return Promise.resolve();
      }
    }
  } satisfies HostPorts["config"];
}

/** What a Settings page asks of the world outside it, when the test is about none of it. */
export const IDLE_FORM_PORTS = {
  signInToVoices: () => Promise.resolve({ kind: "signedIn" }),
  signOutOfVoices: () => Promise.resolve({ kind: "signedOut" }),
  offeredAgents: () => Promise.resolve([]),
  agentIcon: () => undefined,
  providerIcon: () => undefined,
  logosLoaded: () => Promise.resolve(),
  onLogosChange: () => () => {},
  registryAgents: () => Promise.resolve([]),
  installAgent: () => Promise.resolve(),
  addedAgents: {
    names: () => [],
    remove: () => Promise.resolve()
  }
} satisfies Partial<Parameters<typeof createSettingsForm>[0]>;

/** The ports of a host whose IDE is a set of recordings. */
export function fakePorts({ backend, values }: { backend: AgentBackend; values: Record<string, unknown> }) {
  const chatMessages: ChatHostMessage[] = [];
  const stepMessages: StepHostMessage[] = [];
  // What the views are told, as the messages a webview would get
  const chat = webviewChatSurface(message => chatMessages.push(message));
  const step = webviewStepSurface(message => stepMessages.push(message));
  const editor = recordingEditor();
  const contexts: ContextState[] = [];
  const informed: string[] = [];
  const stored = new Map<string, string>();
  const narration = fakeNarration();
  const ports = {
    root: PROJECT_ROOT,
    config: valuesConfig(values),
    memento: memento({
      getItem: key => stored.get(key) ?? null,
      setItem: (key, value) => stored.set(key, value)
    }),
    vault: {
      get: () => Promise.resolve(undefined),
      store: () => Promise.resolve(),
      delete: () => Promise.resolve()
    },
    environment: {},
    chat,
    step,
    hints: HINTS,
    presenter: editor.presenter,
    reliance: {
      references: {
        referencedFiles: () => Promise.resolve([])
      },
      hasher: {
        hash: () => Promise.resolve(undefined),
        modifiedAt: () => Promise.resolve(undefined)
      },
      changes: {
        watch: () => ({ dispose() {} })
      }
    },
    files: undefined,
    notifier: {
      info: message => informed.push(message),
      warn: message => informed.push(message),
      offer: ({ message }) => informed.push(message)
    },
    openExternal: () => Promise.resolve(),
    onContext: state => contexts.push(state),
    options: {
      registry: registryFor(backend),
      narration
    }
  } satisfies HostPorts;
  return {
    ports,
    chatMessages,
    stepMessages,
    editorLog: editor.log,
    contexts,
    informed,
    narration
  };
}
