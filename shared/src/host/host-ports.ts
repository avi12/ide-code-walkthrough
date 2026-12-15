import type { EditorModelSource } from "@/shared/src/agent/editor-models/editor-models.ts";
import type { ClipPlayback } from "@/shared/src/host/audio/host-clip-playback.ts";
import type { KeyValueStore } from "@/shared/src/host/recents/recents-store.ts";
import type { EnvironmentVariables, SecretVault } from "@/shared/src/host/secrets/api-keys.ts";
import type { ProjectFiles } from "@/shared/src/host/tools/project-tools.ts";
import type { ChatSurface, StepSurface } from "@/shared/src/host/webview/surfaces.ts";
import type { ProjectPath, WalkthroughStep } from "@/shared/src/index.ts";
import type { AgentRegistry, NarrationService } from "@/shared/src/node/index.ts";
import type { ReliancePorts } from "@/shared/src/reliance/index.ts";
import type { ConfigReader, ConfigWriter } from "@/shared/src/settings/index.ts";

/** What the actions' enabled and checked states follow. */
export interface ContextState {
  readonly canNext: boolean;
  readonly canPrevious: boolean;
  readonly isEditorShown: boolean;
}

/** The editor's side of a walkthrough: the lit lines of the step on screen. */
export interface HostPresenter {
  readonly isEnabled: boolean;
  show(step: WalkthroughStep): void | Promise<unknown>;
  clear(): void | Promise<unknown>;
  setEnabled(isEnabled: boolean): void | Promise<unknown>;
  focusSentence(sentence: number): void | Promise<unknown>;
}

/** What plays the walkthrough's audio, wherever it runs. */
export interface HostAudio {
  readonly clips: ClipPlayback;
}

/** Everything the host needs from the IDE, so the same logic runs under a test with fakes. */
export interface HostPorts {
  /** The project folder, absolute with forward slashes. */
  readonly root: string | undefined;
  readonly config: {
    readonly reader: ConfigReader;
    readonly writer: ConfigWriter;
  };
  readonly memento: KeyValueStore;
  readonly vault: SecretVault;
  readonly environment: EnvironmentVariables;
  /** The chat page, and where step cards go. */
  readonly chat: ChatSurface;
  readonly step: StepSurface;
  /** The host's own narration playback. Absent where a page still plays it (the pages are given the narration's audio). */
  readonly audio?: HostAudio;
  /** Absent when there is no project whose code could be lit. */
  readonly presenter: HostPresenter | undefined;
  readonly reliance: ReliancePorts;
  readonly files: ProjectFiles | undefined;
  /** The editor's own language models; absent where it offers none. */
  readonly editorModels?: EditorModelSource;
  /** Where the downloaded model and agent logos (and the narration voices found) are kept; absent under a test. */
  readonly logoFolder?: string;
  /** The folder of the shipped native binaries; absent under a test. */
  readonly nativeFolder?: string;
  /**
   * Where voice typing keeps the speech model it downloads on first use: a folder of the host's own that outlasts an
   * update. Absent where the host ships no speech engine.
   */
  readonly speechFolder?: string;
  readonly readLines: (file: ProjectPath) => Promise<readonly string[] | undefined>;
  readonly notifier: {
    info(message: string): void;
    warn(message: string): void;
  };
  /** How this IDE words what it tells the user. */
  readonly hints: {
    readonly narrationOff: string;
  };
  openExternal(url: string): PromiseLike<unknown>;
  /** Lets the user add or remove ACP agents; absent where the IDE does that itself. */
  addAgent?(): void;
  /** Opens the IDE's own editor of language models; absent where it has none. */
  manageModels?(): void;
  /** Draws a step's diagram and shows it in the IDE's own editor, or its source as text when it cannot be drawn. */
  /** Where a host draws a diagram outside the step card; one that draws it in the card has none. */
  openDiagram?(source: string): PromiseLike<unknown>;
  /** The state the Next, Previous and Show-in-editor actions are drawn from. */
  onContext(state: ContextState): void;
  /**
   * True where the IDE keeps its own ACP agents (a JetBrains IDE: `acp.json` and AI Assistant's registry installs):
   * those are the ACP agents offered, and the command line tools this extension knows to speak ACP are not looked for.
   */
  readonly isAcpFromIde?: boolean;
  /** What a test swaps: the agent registry and the narration service. */
  readonly options?: {
    readonly registry?: AgentRegistry;
    readonly narration?: NarrationService;
  };
}
