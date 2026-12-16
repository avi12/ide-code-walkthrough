import {
  currentEffortLevel,
  modelButtonLabel,
  REPLY_COPY,
  REPLY_MODE,
  stepPosition
} from "@ide-code-walkthrough/shared/chat";
import type { StepSurface } from "@ide-code-walkthrough/shared/host/webview";
// The step's card as a comment thread of the editor, below the step's lines, with the narration it follows.
import { translate } from "@ide-code-walkthrough/shared/i18n";
import type {
  ClipStateView,
  NarrationFailedView,
  NarrationView,
  StepView
} from "@ide-code-walkthrough/shared/protocol";
import { ChoiceScope, Role, WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
import * as vscode from "vscode";
import { createThreadView, showStatus, type ThreadView } from "vscode-svelte/native";

import { SkipDirection } from "@/shared/src/narration/text/sentences.ts";
import { Command, PLAYBACK_STATUS_ID, STEP_THREAD_ID, ThreadCommand, threadReplyCommand } from "@/vscode/utils/ids.ts";
import { askNoHost, pickEffort, pickModel } from "@/vscode/utils/native/pickers.ts";
import type { Send } from "@/vscode/utils/native/pickers.ts";
import { createStepPlayback, type StepPlayback } from "@/vscode/utils/native/step-playback.ts";

const STATUS_PRIORITY = 90;

/** The status bar's icons: what pressing it does now. */
const StatusIcon = {
  PAUSE: "debug-pause",
  PLAY: "play"
} as const;

/** The flags of the thread's `contextValue`, which the `when` clauses of its menus read. */
const FLAG = {
  PAUSED: "paused",
  PLAYING: "playing",
  LOADED: "loaded",
  DIAGRAM: "diagram",
  STALE: "stale",
  CAN_CHANGE: "canChange",
  MODEL: "model",
  EFFORT: "effort"
} as const;

/** The file and lines a step is about. */
export interface StepPlace {
  readonly uri: vscode.Uri;
  readonly range: vscode.Range;
}

/** The step's card as a comment thread of the editor, with the narration's controls. */
export class StepThread implements StepSurface, vscode.Disposable {
  readonly #view: ThreadView;
  readonly #playback: StepPlayback;
  #send: Send = askNoHost;
  readonly #status = vscode.window.createStatusBarItem(
    PLAYBACK_STATUS_ID,
    vscode.StatusBarAlignment.Left,
    STATUS_PRIORITY
  );
  #step: StepView | undefined;
  #place: StepPlace | undefined;
  #note: string | undefined;
  #isRequested = false;

  constructor() {
    const send: Send = message => {
      this.#send(message);
    };
    this.#playback = createStepPlayback({
      send,
      onChange: () => this.#render()
    });
    this.#view = createThreadView({
      id: STEP_THREAD_ID,
      title: translate("manifest_container_title"),
      input: {
        placeHolder: translate(REPLY_COPY[REPLY_MODE.ASK].placeholder)
      },
      replies: Object.fromEntries(
        Object.values(REPLY_MODE).map(mode => [
          threadReplyCommand(mode),
          (text: string) =>
            send({
              type: mode,
              text
            })
        ])
      ),
      actions: {
        [ThreadCommand.PLAY]: () => this.#toggle(),
        [ThreadCommand.PAUSE]: () => this.#toggle(),
        [Command.TOGGLE_PLAYBACK]: () => this.#toggle(),
        [ThreadCommand.FROM_START]: () => this.#playback.fromStart(),
        [ThreadCommand.BACK_SENTENCE]: () => this.#playback.skip(SkipDirection.BACK),
        [ThreadCommand.FORWARD_SENTENCE]: () => this.#playback.skip(SkipDirection.FORWARD),
        [ThreadCommand.MODEL]: () =>
          pickModel({
            model: this.#step?.model ?? null,
            send,
            scope: ChoiceScope.STEP
          }),
        [ThreadCommand.EFFORT]: () =>
          pickEffort({
            effort: this.#step?.effort ?? null,
            send,
            scope: ChoiceScope.STEP
          }),
        [ThreadCommand.DIAGRAM]: () => {
          const source = this.#step?.mermaid;
          if (source) {
            send({
              type: WalkthroughMessage.OPEN_DIAGRAM,
              source
            });
          }
        },
        [ThreadCommand.RELOAD]: () => {
          const stale = this.#step?.staleFrom;
          if (stale !== undefined) {
            send({
              type: WalkthroughMessage.RELOAD_FROM,
              turn: stale.turn,
              step: stale.step
            });
          }
        }
      }
    });
  }

  showStep(view: StepView) {
    this.#show(view);
  }

  showNarration(view: NarrationView) {
    if (view.key !== this.#step?.key) {
      return;
    }

    this.#note = undefined;
    this.#isRequested = false;
    this.#playback.start(view);
  }

  showNarrationFailed(view: NarrationFailedView) {
    if (view.key !== this.#step?.key) {
      return;
    }

    this.#note = view.message;
    this.#isRequested = false;
    this.#render();
  }

  showClip(view: ClipStateView) {
    this.#playback.receive(view);
  }

  /** VS Code gives no way to put the cursor in a comment thread's reply box. */
  focusReply() {}

  /** Where the card sends what the user does, once the host that takes it is built. */
  connect(send: Send) {
    this.#send = send;
  }

  /** Where the current step's lines are; `undefined` while they are being opened. */
  place(place: StepPlace | undefined) {
    this.#place = place;
    this.#render();
  }

  close() {
    this.#playback.stop();
    this.#place = undefined;
    this.#view.hide();
    this.#status.hide();
  }

  dispose() {
    this.close();
    this.#view.dispose();
    this.#status.dispose();
  }

  #show(step: StepView) {
    const isNewStep = step.key !== this.#step?.key;
    if (isNewStep) {
      this.#playback.stop();
      this.#note = undefined;
      this.#isRequested = false;
    }

    this.#step = step;
    this.#render();

    if (isNewStep && step.isAutoPlay && step.isNarrationEnabled) {
      this.#request();
    }
  }

  #toggle() {
    if (this.#playback.isLoaded) {
      this.#playback.toggle();
    } else if (this.#step?.isNarrationEnabled) {
      this.#request();
    }
  }

  #request() {
    if (this.#isRequested) {
      return;
    }

    this.#isRequested = true;
    this.#note = translate("voice_preparing");
    this.#render();
    this.#send({ type: WalkthroughMessage.NARRATE });
  }

  #render() {
    const step = this.#step;
    const place = this.#place;
    this.#renderStatus();

    if (step === undefined || place === undefined) {
      return;
    }

    const { isPlaying, isLoaded, subtitles } = this.#playback;
    const agent = translate("manifest_container_title");
    const narration = subtitles ?? this.#note;
    const flags = [
      step.isNarrationEnabled && (isPlaying ? FLAG.PLAYING : FLAG.PAUSED),
      isLoaded && FLAG.LOADED,
      step.mermaid !== null && FLAG.DIAGRAM,
      step.staleFrom !== undefined && FLAG.STALE,
      step.canRequestChange && FLAG.CAN_CHANGE,
      step.model !== null && FLAG.MODEL,
      step.effort !== null && FLAG.EFFORT
    ].filter(Boolean);
    const choices = [
      step.model && modelButtonLabel(step.model.current),
      step.effort && currentEffortLevel(step.effort).label
    ].filter(Boolean);
    const body = [
      ...(narration === undefined
        ? []
        : [
            {
              author: translate("subtitles_label"),
              markdown: narration
            }
          ]),
      {
        author: agent,
        markdown: step.explanation,
        ...(step.area === null ? {} : { label: step.area.label })
      },
      ...step.thread.map(message => ({
        author: message.role === Role.USER ? translate("comment_you") : agent,
        markdown: message.text
      })),
      ...(step.progress === null
        ? []
        : [
            {
              author: agent,
              markdown: `$(loading~spin) ${step.progress}`
            }
          ])
    ];
    this.#view.show({
      ...place,
      label: [
        stepPosition({
          index: step.index,
          count: step.count,
          title: step.title
        }),
        ...choices
      ].join(" · "),
      contextValue: flags.join(" "),
      comments: body
    });
  }

  #renderStatus() {
    const step = this.#step;
    if (step === undefined || !this.#playback.isLoaded) {
      this.#status.hide();
      return;
    }

    showStatus({
      item: this.#status,
      view: {
        iconId: this.#playback.isPlaying ? StatusIcon.PAUSE : StatusIcon.PLAY,
        text: stepPosition({
          index: step.index,
          count: step.count,
          title: null
        }),
        tooltip: translate(this.#playback.isPlaying ? "tooltip_pause" : "tooltip_play"),
        command: Command.TOGGLE_PLAYBACK
      }
    });
    this.#status.show();
  }
}
