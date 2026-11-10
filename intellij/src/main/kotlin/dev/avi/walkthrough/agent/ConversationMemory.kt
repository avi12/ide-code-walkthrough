package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.SessionId

/**
 * The earlier turns of conversations held by the plugin, for a chat service whose messages are self-contained: a
 * follow-up replays them in front of its own prompt. Bounded: the least recently used conversations and the
 * oldest turns go first.
 */
internal class ConversationMemory(
  private val maxConversations: Int = 20,
  private val maxHistoryLength: Int = 16_000
) {
  private data class Exchange(
    val request: String,
    val answer: String
  )

  private val conversations =
    object : LinkedHashMap<SessionId, List<Exchange>>(maxConversations, LOAD_FACTOR, true) {
      override fun removeEldestEntry(eldest: MutableMap.MutableEntry<SessionId, List<Exchange>>) =
        size > maxConversations
    }

  /** [request] is the whole prompt; its end, where the question sits, is what is kept. */
  @Synchronized
  fun remember(
    id: SessionId,
    request: String,
    answer: String
  ) {
    val exchange = Exchange(request = request.takeLast(REQUEST_TAIL), answer = answer.take(ANSWER_HEAD))
    conversations[id] = conversations[id].orEmpty() + exchange
  }

  /** [prompt] with the conversation's earlier turns in front, newest last; just [prompt] for a new conversation. */
  @Synchronized
  fun withHistory(
    id: SessionId?,
    prompt: String
  ): String {
    val exchanges = id?.let { conversations[it] }.orEmpty()
    val turns = exchanges.map { "### You were asked\n${it.request}\n\n### You answered\n${it.answer}" }
    val kept = turns.reversed().runningReduce { joined, turn -> "$turn\n\n$joined" }
    val history = kept.lastOrNull { it.length <= maxHistoryLength } ?: return prompt
    return "# Earlier in this conversation\n\n$history\n\n# Now\n\n$prompt"
  }

  private companion object {
    const val LOAD_FACTOR = 0.75f
    const val REQUEST_TAIL = 2_000
    const val ANSWER_HEAD = 8_000
  }
}
