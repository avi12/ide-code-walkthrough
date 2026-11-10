package dev.avi.walkthrough.recents

import dev.avi.walkthrough.model.ChatId
import dev.avi.walkthrough.model.ChatTurn
import dev.avi.walkthrough.model.LineRange
import dev.avi.walkthrough.model.ProjectPath
import dev.avi.walkthrough.model.Role
import dev.avi.walkthrough.model.TurnId
import dev.avi.walkthrough.model.Walkthrough
import dev.avi.walkthrough.model.WalkthroughStep
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

internal class RecentsTest {
  private val step =
    WalkthroughStep(
      ProjectPath("src/a.kt"),
      LineRange(1, 5),
      "Start",
      "It starts",
      "flowchart LR\n A --> B",
      "Starts",
      focus = listOf(LineRange(1, 2), LineRange(3, 5))
    )
  private val turns =
    listOf(
      ChatTurn(TurnId(0), Role.USER, "How does \"startup\" work?\nPlease be brief", null),
      ChatTurn(TurnId(1), Role.AGENT, "Here", Walkthrough("Startup", "Sum", listOf(step, step.copy(mermaid = null))))
    )

  @Test
  fun `turns survive being written and read back`() {
    assertEquals(turns, RecentCodec.decode(RecentCodec.encode(turns)))
  }

  @Test
  fun `text that is not a saved chat reads as nothing`() {
    assertNull(RecentCodec.decode("not json"))
    assertNull(RecentCodec.decode("""[{"id":"x"}]"""))
  }

  @Test
  fun `a chat's title is its first question's first line, cut when long`() {
    assertEquals("How does \"startup\" work?", RecentList.titleOf(turns))
    val long = listOf(ChatTurn(TurnId(0), Role.USER, "x".repeat(200), null))
    assertEquals(81, RecentList.titleOf(long).length)
    assertEquals("Chat", RecentList.titleOf(emptyList()))
  }

  @Test
  fun `a chat moves to the front when it is kept again, and the oldest are dropped`() {
    val ids = (1..RecentList.MAX_CHATS).map { ChatId("c$it") }
    val full = ids.fold(emptyList<ChatId>()) { list, id -> RecentList.upsert(list, id) { it } }
    assertEquals(ids.reversed(), full)
    val again = RecentList.upsert(full, ChatId("c5")) { it }
    assertEquals(ChatId("c5"), again.first())
    assertEquals(RecentList.MAX_CHATS, again.size)
    val extra = RecentList.upsert(full, ChatId("new")) { it }
    assertEquals(RecentList.MAX_CHATS, extra.size)
    assertEquals(ChatId("new"), extra.first())
    assertEquals(false, ChatId("c1") in extra)
  }

  @Test
  fun `a chat saved before areas existed gets its areas from the path when opened`() {
    val old =
      """[{"id":1,"role":"AGENT","text":"t","walkthrough":{"title":"T","summary":"s","steps":[""" +
        """{"file":"backend/api/Router.kt","start":1,"end":5,"title":"S","explanation":"E","narration":"N"}]}}]"""
    val step =
      RecentCodec
        .decode(old)
        ?.single()
        ?.walkthrough
        ?.steps
        ?.single()
    assertEquals("Backend", step?.area?.value)
    assertEquals(emptyList<LineRange>(), step?.focus)
  }
}
