package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.SessionId
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

internal class ConversationMemoryTest {
  private val id = SessionId("c")

  @Test
  fun `a new conversation is just the prompt`() {
    assertEquals("prompt", ConversationMemory().withHistory(id = null, prompt = "prompt"))
    assertEquals("prompt", ConversationMemory().withHistory(id = id, prompt = "prompt"))
  }

  @Test
  fun `a follow-up replays earlier turns, oldest first`() {
    val memory = ConversationMemory()
    memory.remember(id, request = "first question", answer = "first answer")
    memory.remember(id, request = "second question", answer = "second answer")
    val prompt = memory.withHistory(id = id, prompt = "follow-up")
    assertTrue(prompt.startsWith("# Earlier in this conversation"))
    assertTrue(prompt.indexOf("first answer") < prompt.indexOf("second answer"))
    assertTrue(prompt.endsWith("# Now\n\nfollow-up"))
  }

  @Test
  fun `only the newest turns that fit are replayed`() {
    val memory = ConversationMemory(maxHistoryLength = 120)
    memory.remember(id, request = "old", answer = "a".repeat(100))
    memory.remember(id, request = "new", answer = "b")
    val prompt = memory.withHistory(id = id, prompt = "p")
    assertTrue("You answered\nb" in prompt)
    assertFalse("aaaa" in prompt)
  }

  @Test
  fun `the least recently used conversation is forgotten`() {
    val memory = ConversationMemory(maxConversations = 1)
    memory.remember(SessionId("a"), request = "q", answer = "a")
    memory.remember(SessionId("b"), request = "q", answer = "b")
    assertEquals("p", memory.withHistory(id = SessionId("a"), prompt = "p"))
  }
}
