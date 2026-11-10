package dev.avi.walkthrough.voice.glic

import dev.avi.walkthrough.voice.LiveLanguage
import dev.avi.walkthrough.voice.VoiceBrief

/**
 * The subscription engine's words: the brief typed into Gemini once (it teaches the spoken cues of [VoiceCue]) and the
 * spoken nudges played into the microphone when something new is on screen, because Live only answers what it hears.
 * Pure.
 */
internal object GlicBrief {
  private const val CUES_INTRO =
    "How the IDE hears you: you cannot call tools. The IDE listens to what you say and acts only on these exact " +
      "English phrases. Say each one word for word and in English, even while you speak another language, and " +
      "never say one unless you mean it:"
  private const val THEN_EXPLAIN = "then explain that step from the page content."

  /** When Gemini says [cue], and what follows it. */
  private fun usage(cue: VoiceCue): String =
    when (cue) {
      VoiceCue.WALK_THROUGH -> {
        "then a colon and the user's question, complete and self-contained, in English. Say it when the user asks " +
          "how something in the project works, or anything else that needs code you have not been given; never " +
          "guess about that code. Then say in one short sentence that it takes a minute or two."
      }

      VoiceCue.NEXT_STEP -> {
        "when the user asks for the next step, $THEN_EXPLAIN"
      }

      VoiceCue.PREVIOUS_STEP -> {
        "when the user asks to go back a step, $THEN_EXPLAIN"
      }

      VoiceCue.GO_TO_STEP -> {
        "and the step's number, as in \"${cue.phrase} 3\", when the user names a step, $THEN_EXPLAIN"
      }

      VoiceCue.ASK_AGENT -> {
        "then a colon and a self-contained follow-up, only when the page content cannot answer a question about " +
          "the code."
      }

      VoiceCue.SEND_TO_PADE -> {
        "then a colon and the follow-up, only when the user asks to send it to PADE."
      }

      VoiceCue.STOP -> {
        "when the user asks to stop or cancel the coding agent."
      }

      VoiceCue.END_VOICE_SESSION -> {
        "after a short goodbye, when the user says goodbye or asks to end."
      }
    }

  private val CUES =
    buildList {
      add(CUES_INTRO)
      VoiceCue.entries.forEach { add("- \"${it.phrase}\" ${usage(it)}") }
    }.joinToString("\n")

  private val SEEING =
    """
    What you see: the shared tab is the user's IDE. Its page content is an exact text copy of the walkthrough on screen: the step the user is looking at, with its code and line numbers, and what every step explains. The pictures show the editor around that step. Trust the page content for every file name, line and fact about the code, and read the newest page content again before every answer about it; it changes as the user moves through the steps.
    When the user's message says a walkthrough or an answer is on screen, read the newest page content first, then do what the message asks.
    """.trimIndent()

  private const val ACKNOWLEDGE = "Reply to this message with only the word Ready."

  fun brief(language: LiveLanguage) =
    listOf(VoiceBrief.ROLE, CUES, SEEING, VoiceBrief.STYLE, language.rule, ACKNOWLEDGE).joinToString("\n")

  private val NUDGES =
    mapOf(
      LiveLanguage.ENGLISH to
        mapOf(
          ClipEvent.WALKTHROUGH to
            "The walkthrough is on screen now. Tell me in one sentence what it covers, then explain the first step.",
          ClipEvent.ANSWER to "The coding agent's answer is on screen now. Tell me the gist."
        ),
      LiveLanguage.HEBREW to
        mapOf(
          ClipEvent.WALKTHROUGH to "ההסבר המודרך מוצג עכשיו. תגיד לי במשפט אחד במה הוא עוסק, ואז תסביר את השלב הראשון.",
          ClipEvent.ANSWER to "התשובה של סוכן הקוד מוצגת עכשיו. תגיד לי את עיקר הדברים."
        )
    )

  /** What the user's side "says" to make Gemini speak about [event]. */
  fun nudge(
    event: ClipEvent,
    language: LiveLanguage
  ): String = NUDGES.getValue(language).getValue(event)
}
