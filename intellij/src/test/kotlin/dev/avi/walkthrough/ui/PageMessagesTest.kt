package dev.avi.walkthrough.ui

import dev.avi.walkthrough.ReplyTarget
import dev.avi.walkthrough.model.StepCursor
import dev.avi.walkthrough.model.TurnId
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

internal class PageMessagesTest {
  @Test
  fun `reads messages with payloads`() {
    assertEquals(PageMessage.Ask("how?"), PageMessages.parse("""{"type":"ask","text":"how?"}"""))
    assertEquals(PageMessage.StepReply("why"), PageMessages.parse("""{"type":"stepReply","text":"why"}"""))
    assertEquals(PageMessage.Height(412), PageMessages.parse("""{"type":"height","px":412}"""))
    assertEquals(
      PageMessage.GoTo(StepCursor(TurnId(3), 2)),
      PageMessages.parse("""{"type":"goTo","turn":3,"stepIndex":2}""")
    )
    assertEquals(
      PageMessage.SetTarget(ReplyTarget.PADE),
      PageMessages.parse("""{"type":"setTarget","target":"PADE"}""")
    )
  }

  @Test
  fun `reads bare commands`() {
    assertEquals(PageMessage.Next, PageMessages.parse("""{"type":"next"}"""))
    assertEquals(PageMessage.Narrate, PageMessages.parse("""{"type":"narrate"}"""))
    assertEquals(PageMessage.Reset, PageMessages.parse("""{"type":"reset"}"""))
  }

  @Test
  fun `drops malformed and unknown messages`() {
    assertNull(PageMessages.parse("not json {"))
    assertNull(PageMessages.parse("""["ask"]"""))
    assertNull(PageMessages.parse("""{"type":"explode"}"""))
    assertNull(PageMessages.parse("""{"type":"ask"}"""))
    assertNull(PageMessages.parse("""{"type":"ask","text":5}"""))
    assertNull(PageMessages.parse("""{"type":"height","px":1.5}"""))
    assertNull(PageMessages.parse("""{"type":"goTo","turn":1,"stepIndex":-1}"""))
    assertNull(PageMessages.parse("""{"type":"setTarget","target":"pade"}"""))
  }
}
