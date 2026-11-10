import type { ClipEvent } from "./protocol.ts";
import type { LiveLanguage } from "./vocabulary.ts";
import { VOICE_CUES } from "./voice-cues.ts";
import type { VoiceCue } from "./voice-cues.ts";

/*
 * The subscription engine's words: the brief typed into Gemini once (it teaches the spoken cues of VOICE_CUES) and the
 * spoken nudges played into the microphone when something new is on screen, because Live only answers what it hears.
 */

const CUES_INTRO =
  "How the IDE hears you: you cannot call tools. The IDE listens to what you say and acts only on these exact " +
  "English phrases. Say each one word for word and in English, even while you speak another language, and " +
  "never say one unless you mean it:";
const THEN_EXPLAIN = "then explain that step from the page content.";

/** When Gemini says [cue], and what follows it. */
const usage = (cue: VoiceCue): string => {
  switch (cue.id) {
    case "walkThrough":
      return (
        "then a colon and the user's question, complete and self-contained, in English. Say it when the user asks " +
        "how something in the project works, or anything else that needs code you have not been given; never " +
        "guess about that code. Then say in one short sentence that it takes a minute or two."
      );
    case "nextStep":
      return `when the user asks for the next step, ${THEN_EXPLAIN}`;
    case "previousStep":
      return `when the user asks to go back a step, ${THEN_EXPLAIN}`;
    case "goToStep":
      return `and the step's number, as in "${cue.phrase} 3", when the user names a step, ${THEN_EXPLAIN}`;
    case "askAgent":
      return (
        "then a colon and a self-contained follow-up, only when the page content cannot answer a question about " +
        "the code."
      );
    case "sendToPade":
      return "then a colon and the follow-up, only when the user asks to send it to PADE.";
    case "stop":
      return "when the user asks to stop or cancel the coding agent.";
    case "endVoiceSession":
      return "after a short goodbye, when the user says goodbye or asks to end.";
  }
};

const CUES = [CUES_INTRO, ...VOICE_CUES.map((cue) => `- "${cue.phrase}" ${usage(cue)}`)].join("\n");

const SEEING = [
  "What you see: the shared tab is the user's IDE. Its page content is an exact text copy of the walkthrough on screen: the step the user is looking at, with its code and line numbers, and what every step explains. The pictures show the editor around that step. Trust the page content for every file name, line and fact about the code, and read the newest page content again before every answer about it; it changes as the user moves through the steps.",
  "When the user's message says a walkthrough or an answer is on screen, read the newest page content first, then do what the message asks."
].join("\n");

export const ACKNOWLEDGE = "Reply to this message with only the word Ready.";

/** The parts of the brief both engines share; the host owns them (`voice-brief.ts`), so they are not written twice. */
export interface BriefBase {
  readonly role: string;
  readonly style: string;
}

export const briefFor = (language: LiveLanguage, base: BriefBase): string =>
  [base.role, CUES, SEEING, base.style, language.rule, ACKNOWLEDGE].join("\n");

const NUDGES: Readonly<Record<LiveLanguage["id"], Readonly<Record<ClipEvent, string>>>> = {
  en: {
    walkthrough:
      "The walkthrough is on screen now. Tell me in one sentence what it covers, then explain the first step.",
    answer: "The coding agent's answer is on screen now. Tell me the gist."
  },
  he: {
    walkthrough: "ההסבר המודרך מוצג עכשיו. תגיד לי במשפט אחד במה הוא עוסק, ואז תסביר את השלב הראשון.",
    answer: "התשובה של סוכן הקוד מוצגת עכשיו. תגיד לי את עיקר הדברים."
  }
};

/** What the user's side "says" to make Gemini speak about [event]. */
export const nudgeText = (event: ClipEvent, language: LiveLanguage): string => NUDGES[language.id][event];
