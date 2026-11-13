import type { CaptionLineId } from "./ids.ts";
import type { CaptionReport } from "./protocol.ts";
import { MAX_CAPTIONS } from "./vocabulary.ts";
import type { CaptionView, Speaker } from "./vocabulary.ts";

const SPEAKERS_BY_WIRE: Readonly<Record<CaptionReport["speaker"], Speaker>> = {
  user: "USER",
  gemini: "GEMINI"
};

/** A caption shown in the chat, with the line of Gemini's page it was read from. */
export interface LineCaption {
  readonly line: CaptionLineId;
  readonly caption: CaptionView;
}

/**
 * The chat's captions from the lines the extension reads off Gemini's page: a line that grows replaces itself, a new
 * line is added, and only the latest MAX_CAPTIONS stay. Pure.
 */
export const applyCaptionReport = (lines: readonly LineCaption[], report: CaptionReport): readonly LineCaption[] => {
  const caption: CaptionView = {
    speaker: SPEAKERS_BY_WIRE[report.speaker],
    text: report.text,
    isOpen: !report.isFinal
  };
  const isKnown = lines.some(line => line.line === report.line);
  if (isKnown) {
    return lines.map(line =>
      line.line === report.line
        ? {
            line: line.line,
            caption
          }
        : line
    );
  }

  return [
    ...lines,
    {
      line: report.line,
      caption
    }
  ].slice(-MAX_CAPTIONS);
};
