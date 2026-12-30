import { z } from "zod";

// The speech service's messages. The field numbers are read from the code of Gemini's page and the names are ours: see
// research/gemini.md in avi/reverse-engineer-edge-tts
import type { ServerVoiceId } from "@/shared/src/node/narration/voice-lists/server-voice.ts";

import { decodeMessage, encodeMessage } from "./protobuf.ts";
import type { Bytes } from "./protobuf.ts";

/** The one that times its words; Gemini's page asks for "beyond-a2a-narrator", which does not. */
const SERVICE = "synthesizer";
const AUDIO_ENCODING_MP3 = 8;
const TIMING_WORDS = 1;

const Extension = {
  CLIENT_INFO: 294_000,
  TTS_REQUEST: 27_801_516,
  TTS_RESPONSE: 28_599_812
} as const;
const RequestField = {
  SERVICE: 1,
  IS_END_OF_DATA: 3
} as const;
const ClientInfoField = {
  APP_ID: 2,
  CLIENT_NAME: 16
} as const;
const TtsRequestField = {
  TEXT: 1,
  VOICE: 4,
  AUDIO_ENCODING: 10,
  TIMING: 31
} as const;
const ResponseField = { STATUS: 1 } as const;
const TtsResponseField = {
  AUDIO: 1,
  IS_END_OF_DATA: 2,
  TIMING: 5
} as const;
const TimingField = {
  POSITION: 2,
  KIND: 3,
  SECONDS: 4
} as const;
const POSITION_CHARACTER_FIELD = 3;

/** One request: who speaks what, then that there is no more to come. */
export function speechRequest({ text, voice }: { text: string; voice: ServerVoiceId }) {
  const ttsRequest = encodeMessage([
    [TtsRequestField.TEXT, text],
    [TtsRequestField.VOICE, voice],
    [TtsRequestField.AUDIO_ENCODING, AUDIO_ENCODING_MP3],
    [TtsRequestField.TIMING, TIMING_WORDS]
  ]);
  // The page's own name for itself: without it the server wants to be told the language, and with it finds it out
  const clientInfo = encodeMessage([
    [ClientInfoField.APP_ID, "bard"],
    [ClientInfoField.CLIENT_NAME, "bard-web"]
  ]);
  return [
    encodeMessage([
      [RequestField.SERVICE, SERVICE],
      [Extension.CLIENT_INFO, clientInfo]
    ]),
    encodeMessage([[Extension.TTS_REQUEST, ttsRequest]]),
    encodeMessage([[RequestField.IS_END_OF_DATA, true]])
  ];
}

export const ResponseStatus = {
  DONE: 1,
  ERROR: 2
} as const;

/** A word comes as two marks, where it starts and where it ends. */
export const MarkKind = {
  WORD_START: 1,
  WORD_END: 2
} as const;

const wordMarkSchema = z.object({
  kind: z.enum(MarkKind),
  /** Counts whole characters, so an emoji is one where a string's own index counts two. */
  character: z.int().nonnegative(),
  seconds: z.number().nonnegative()
});
export type WordMark = Readonly<z.infer<typeof wordMarkSchema>>;

const speechResponseSchema = z.object({
  /** Undefined while there is more to come, whatever else the service calls that. */
  status: z.enum(ResponseStatus).optional().catch(undefined),
  audio: z.instanceof(Uint8Array).optional(),
  isEndOfData: z.boolean(),
  /** Undefined for a mark that is neither end of a word. */
  mark: wordMarkSchema.optional().catch(undefined)
});

/** The wire leaves out a field that is zero. */
function readMark(bytes: Bytes) {
  const timing = decodeMessage(bytes);
  return {
    kind: timing.number(TimingField.KIND),
    character: decodeMessage(timing.bytes(TimingField.POSITION)).number(POSITION_CHARACTER_FIELD) ?? 0,
    seconds: timing.number(TimingField.SECONDS) ?? 0
  };
}

export function parseSpeechResponse(bytes: Bytes) {
  const response = decodeMessage(bytes);
  const speech = decodeMessage(response.bytes(Extension.TTS_RESPONSE));
  const timing = speech.bytes(TtsResponseField.TIMING);
  return speechResponseSchema.parse({
    status: response.number(ResponseField.STATUS),
    audio: speech.bytes(TtsResponseField.AUDIO),
    isEndOfData: Boolean(speech.number(TtsResponseField.IS_END_OF_DATA)),
    mark: timing === undefined ? undefined : readMark(timing)
  });
}
