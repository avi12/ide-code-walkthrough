import { type CaptionLine, CaptionSpeaker } from "./bridge-vocab.ts";

/*
 * Live's captions as lines the plugin can act on. The page writes each caption line as
 * "You: ..." or "Gemini: ..." and grows it while the words come in; a line is final once a
 * newer line follows it or it has stayed the same for a moment. Pure: the DOM side is in
 * captions-dom.ts.
 */

const LABEL = /^\s*(You|Gemini)\s*:\s*/;
const SPEAKER_BY_LABEL: Record<string, CaptionSpeaker> = {
  You: CaptionSpeaker.USER,
  Gemini: CaptionSpeaker.GEMINI
};

export const CAPTION_LABEL = LABEL;

/** The speaker and the words of one caption line's text, or null when it has no label. */
export function parseCaption(raw: string) {
  const match = LABEL.exec(raw);
  const speaker = match?.[1] ? SPEAKER_BY_LABEL[match[1]] : undefined;
  if (!match || !speaker) {
    return null;
  }

  return {
    speaker,
    text: raw.slice(match[0].length).replace(/\s+/g, " ").trim()
  };
}

interface Tracked {
  line: string;
  text: string;
  changedAt: number;
  isFinal: boolean;
}

/** Follows the caption lines over time and says which changed, keyed by the element (or any object) per line. */
export class CaptionTracker<Key extends object> {
  private readonly lines = new Map<Key, Tracked>();
  private nextLine = 0;

  constructor(
    private readonly options: {
      page: string;
      quietMs: number;
    }
  ) {}

  /** The lines to report now, given every caption line on the page in order and the time. */
  update({
    seen,
    now
  }: {
    seen: {
      key: Key;
      raw: string;
    }[];
    now: number;
  }) {
    const reports: CaptionLine[] = [];
    const present = new Set<Key>();
    for (const [index, { key, raw }] of seen.entries()) {
      present.add(key);
      const caption = parseCaption(raw);
      if (!caption?.text) {
        continue;
      }

      const isFollowed = index < seen.length - 1;
      const report = this.observe({
        key,
        speaker: caption.speaker,
        text: caption.text,
        isFollowed,
        now
      });
      if (report) {
        reports.push(report);
      }
    }
    for (const key of this.lines.keys()) {
      if (!present.has(key)) {
        this.lines.delete(key);
      }
    }
    return reports;
  }

  private observe({
    key,
    speaker,
    text,
    isFollowed,
    now
  }: {
    key: Key;
    speaker: CaptionSpeaker;
    text: string;
    isFollowed: boolean;
    now: number;
  }) {
    const known = this.lines.get(key);
    if (known?.isFinal) {
      return null;
    }

    const tracked = known ?? {
      line: `${this.options.page}-${this.nextLine++}`,
      text: "",
      changedAt: now,
      isFinal: false
    };
    const hasChanged = tracked.text !== text;
    if (hasChanged) {
      tracked.text = text;
      tracked.changedAt = now;
    }

    const isQuiet = now - tracked.changedAt >= this.options.quietMs;
    tracked.isFinal = isFollowed || isQuiet;
    this.lines.set(key, tracked);

    if (!hasChanged && !tracked.isFinal) {
      return null;
    }

    return {
      line: tracked.line,
      speaker,
      text,
      isFinal: tracked.isFinal
    } satisfies CaptionLine | null;
  }
}
