import type { ProjectPath } from "@/shared/src/index.ts";

import type { LineSpan } from "./highlight/line-math.ts";

/** What a run of lit lines is for: the step on screen, or the sentence being spoken on top of it. */
export const LineMark = {
  STEP: "step",
  FOCUS: "focus"
} as const;
export type LineMark = (typeof LineMark)[keyof typeof LineMark];

/** A step's file, as the IDE opened it. */
export interface EditorFile {
  readonly lineCount: number;
}

export interface LineMarks {
  remove(): Promise<void>;
}

/** The code the step card is about: it goes right under the last of `lines`, and keeps them in view above it. */
export interface CardPlace<File extends EditorFile> {
  readonly file: File;
  readonly lines: LineSpan;
}

export interface EditorCard<File extends EditorFile> {
  /** Rejects when the card is gone, with its editor, and a new one has to be mounted. */
  moveTo(place: CardPlace<File>): Promise<void>;
  /** Drops a card that was mounted for a step already left behind. */
  dispose(): Promise<void>;
}

/** The IDE's side of the step presenter. Lines count from zero. */
export interface EditorPort<File extends EditorFile> {
  /** Whether a step's file is still brought on screen while the lit lines and the card are turned off. */
  readonly isShowingStepsWhileOff: boolean;
  /** Null, or a rejection, when the file is gone. */
  openFile(file: ProjectPath): Promise<File | null>;
  /** Brings the step's lines on screen. Unlit ones get no scroll to the top after this, so they are revealed here. */
  /** `isFocusKept`: the step is shown again after a swap or a restart, so the keyboard stays where it is. */
  showFile(view: { file: File; lines: LineSpan; isLit: boolean; isFocusKept: boolean }): Promise<void>;
  highlight(paint: { file: File; lines: LineSpan; mark: LineMark }): Promise<LineMarks>;
  mountCard(place: CardPlace<File>): Promise<EditorCard<File>>;
  /** Takes the card off screen; `card` is the mounted one, when there is one. */
  closeCard(card: EditorCard<File> | undefined): Promise<void>;
  scrollToTop(target: { file: File; line: number }): Promise<void>;
  warn(message: string): void;
  dispose(): void;
}
