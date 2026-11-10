package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.WalkthroughStep

/** The instructions sent to the agent CLI; the answer format here is what [WalkthroughParser] reads. */
internal object WalkthroughPrompt {
  const val BLOCK_TAG = "walkthrough"

  private val FORMAT =
    """
    |## Answer format
    |Write a short prose answer first (a few sentences: the big picture, in plain words).
    |Then end your answer with exactly one fenced code block tagged `$BLOCK_TAG` that holds only JSON:
    |
    |```$BLOCK_TAG
    |{
    |  "title": "How <the feature> works",
    |  "summary": "One or two sentences on the whole flow.",
    |  "steps": [
    |    {
    |      "file": "src/app/Main.kt",
    |      "area": "Backend",
    |      "startLine": 12,
    |      "endLine": 30,
    |      "title": "Entry point: the command is registered",
    |      "explanation": "Markdown. Why this code matters and how it works, then what it hands to the next step.",
    |      "mermaid": "sequenceDiagram\n  User->>App: click\n  App->>Api: fetch",
    |      "narration": "Two to four plain spoken sentences about this step.",
    |      "focus": [{"startLine": 14, "endLine": 18}, {"startLine": 20, "endLine": 30}]
    |    }
    |  ]
    |}
    |```
    |
    |Rules for the block:
    |- `file` is relative to the project root, with forward slashes, and must exist.
    |- Every step has an `area`: a short label (one to three words) for the part of the system the step is in: Frontend,
    |  Backend, Data and so on, or this project's own parts (for a browser extension: Content script, Main world,
    |  Background). Walk the flow in the order it runs, so it reads from one part into the next.
    |- `startLine` and `endLine` are 1-based and inclusive. Keep each range small and focused on the code
    |  that matters (usually under 40 lines). Re-read the file to verify the numbers before you answer.
    |- Order the steps the way the code runs, from the entry point forwards; usually 3 to 10 steps.
    |- `explanation` is markdown: why the code is there, how it works, and how it leads to the next step.
    |  Name functions and types in backticks; do not paste the whole range back.
    |- `mermaid` is optional: add Mermaid source (a sequenceDiagram or a flowchart) only when a diagram
    |  makes the step clearer; otherwise omit the field.
    |- `narration` is read aloud: 2 to 4 plain spoken sentences, no code, symbols, file paths or markdown.
    |- `focus` is optional: one line range per sentence of `narration`, in the same order and each inside the
    |  step's own range, so the code the voice is talking about lights up while it speaks.
    |- The block must be valid JSON: escape quotes and newlines inside strings. Nothing comes after the block.
    """.trimMargin()

  private val RULES =
    """
    |You are explaining how code in this project works, as a guided walkthrough shown beside the code in the IDE.
    |Work strictly read-only: read, list and search files only. Never create, edit, move or delete anything,
    |and never run commands that change state.
    """.trimMargin()

  private val EXPLORE =
    """
    |## How to explore
    |- Find the true entry point of what is asked: a main function, an HTTP route, a CLI command, a UI event
    |  handler, a scheduled job, a test that exercises it.
    |- Trace forward from there through the real call chain, reading each function you mention.
    |  Prefer what the code does over what names suggest; follow interfaces to their implementations.
    |- Stop at the boundary that answers the question (a library call, the network, storage).
    """.trimMargin()

  private val FOLLOW_UP =
    """
    |This is a follow-up in the same conversation. Answer the reply directly. Only when your answer walks
    |through code again (a new or corrected flow), end it with a new `$BLOCK_TAG` block in the format below;
    |otherwise answer in prose with no block.
    """.trimMargin()

  fun question(text: String): String = sections(RULES, EXPLORE, FORMAT, "## The question\n$text")

  fun followUp(
    text: String,
    step: WalkthroughStep?
  ): String {
    val about =
      step?.let {
        "The user is replying about the walkthrough step \"${it.title}\" " +
          "(`${it.file.value}`, lines ${it.lines.start}-${it.lines.end})."
      }
    return sections(RULES, FOLLOW_UP, about, FORMAT, "## The reply\n$text")
  }

  /** Joined without trimMargin, so user text that starts lines with `|` (tables) stays intact. */
  private fun sections(vararg parts: String?) = parts.filterNotNull().joinToString("\n\n")
}
