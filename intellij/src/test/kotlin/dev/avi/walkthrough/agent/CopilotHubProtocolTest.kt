package dev.avi.walkthrough.agent

import com.google.gson.JsonObject
import com.google.gson.JsonParser
import dev.avi.walkthrough.model.SessionId
import dev.avi.walkthrough.tts.AccessToken
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

internal class CopilotHubProtocolTest {
  private val ids = CopilotHubProtocol.CallIds(session = "abc", conversation = "conv")

  private fun result(item: String) = """{"type":2,"invocationId":"0","item":$item}${CopilotHubProtocol.RECORD_END}"""

  private fun outcome(item: String): HubOutcome {
    val frame = CopilotHubProtocol.frames(result(item)).single()
    check(frame is HubFrame.Result) { "Expected a result, got $frame" }
    return frame.outcome
  }

  @Test
  fun `the hub url carries the ids, the token and the fixed parameters`() {
    val uri = CopilotHubProtocol.chatUri(ids = ids, token = AccessToken("t+k"))
    assertEquals("wss", uri.scheme)
    assertEquals("substrate.office.com", uri.host)
    assertEquals("/m365Copilot/Chathub/", uri.path)
    val query = uri.rawQuery
    assertTrue("chatsessionid=abc&clientrequestid=abc&" in query, query)
    assertTrue("ConversationId=conv&access_token=t%2Bk&source=%22officeweb%22" in query, query)
    assertTrue(query.endsWith("scenario=OfficeWebFreeConsumerCopilot"), query)
  }

  @Test
  fun `the chat call is one invocation with no plugins`() {
    val record = CopilotHubProtocol.chatCall(ids = ids, prompt = "Hello \"you\"")
    assertTrue(record.endsWith(CopilotHubProtocol.RECORD_END))
    val call = JsonParser.parseString(record.dropLast(1)).asJsonObject
    assertEquals("chat", call.get("target").asString)
    assertEquals(4, call.get("type").asInt)
    val argument = call.getAsJsonArray("arguments")[0].asJsonObject
    assertEquals("Hello \"you\"", argument.getAsJsonObject("message").get("text").asString)
    assertEquals(0, argument.getAsJsonArray("plugins").size())
    assertTrue(argument.get("isStartOfSession").asBoolean)
  }

  @Test
  fun `handshake and ping are records`() {
    assertEquals("{\"protocol\":\"json\",\"version\":1}\u001E", CopilotHubProtocol.handshake)
    assertEquals("{\"type\":6}\u001E", CopilotHubProtocol.ping)
  }

  @Test
  fun `one message may hold the handshake answer and updates`() {
    val frames = CopilotHubProtocol.frames("{}\u001E{\"type\":1,\"target\":\"update\"}\u001E{\"type\":6}\u001E")
    assertEquals(listOf(HubFrame.HandshakeAccepted, HubFrame.Other, HubFrame.Other), frames)
  }

  @Test
  fun `the answer is the last untyped bot text`() {
    val item =
      """{"conversationId":"c-1","messages":[{"author":"user","text":"q"},""" +
        """{"author":"bot","messageType":"Progress","text":"Just a sec"},{"author":"bot","text":" The answer \n"}],""" +
        """"result":{"value":"Success","meteringInformation":[{"hasAccess":true,"remainingAllowance":41}]}}"""
    assertEquals(HubOutcome.Answered("The answer", SessionId("c-1"), 41), outcome(item))
  }

  @Test
  fun `a spent allowance names its reset`() {
    val item =
      """{"messages":[{"author":"bot","text":"You have reached your daily limit."}],""" +
        """"result":{"value":"OutOfCredits","meteringInformation":[{"meterError":"Limit","hasAccess":false,""" +
        """"remainingAllowance":0,"resetAt":"2026-11-11T00:00:00+00:00"}]}}"""
    assertEquals(HubOutcome.AllowanceSpent(Instant.parse("2026-11-11T00:00:00Z")), outcome(item))
  }

  @Test
  fun `a refused message keeps the hub's reason`() {
    val item = """{"result":{"value":"InvalidRequest","errorCode":"MultipleRequestsNotSupported"}}"""
    assertEquals(
      HubOutcome.Failed("Microsoft Copilot refused the message (InvalidRequest: MultipleRequestsNotSupported)"),
      outcome(item)
    )
  }

  @Test
  fun `a close without a result ends the call`() {
    val ended = CopilotHubProtocol.frames("{\"type\":7,\"error\":\"Server timeout\"}\u001E").single()
    assertEquals(HubFrame.Ended("Server timeout"), ended)
    assertEquals(HubOutcome.Failed("The hub's result had no item"), CopilotHubProtocol.outcome(JsonObject()))
  }
}
