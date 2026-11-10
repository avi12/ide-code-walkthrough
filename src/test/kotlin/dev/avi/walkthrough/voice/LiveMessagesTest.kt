package dev.avi.walkthrough.voice

import com.google.gson.JsonObject
import com.google.gson.JsonParser
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.util.Base64

/** Mirrors the reference client's `messages.test.ts`, plus the function calling it does not use. */
internal class LiveMessagesTest {
  private val options =
    SetupOptions(
      model = LiveModel("gemini-test"),
      voice = LiveVoice("Kore"),
      systemInstruction = "Be kind.",
      tools = emptyList(),
      resumeHandle = null
    )

  private fun json(text: String): JsonObject = JsonParser.parseString(text).asJsonObject

  private fun json(message: ClientMessage): JsonObject = json(message.json)

  @Test
  fun `setup asks for spoken audio in the chosen voice with transcripts both ways`() {
    val setup = json(LiveMessages.setup(options))["setup"].asJsonObject
    assertEquals("models/gemini-test", setup["model"].asString)
    val generation = setup["generationConfig"].asJsonObject
    assertEquals(listOf("AUDIO"), generation["responseModalities"].asJsonArray.map { it.asString })
    val voice =
      generation["speechConfig"]
        .asJsonObject["voiceConfig"]
        .asJsonObject["prebuiltVoiceConfig"]
        .asJsonObject["voiceName"]
        .asString
    assertEquals("Kore", voice)
    assertEquals(
      "Be kind.",
      setup["systemInstruction"]
        .asJsonObject["parts"]
        .asJsonArray[0]
        .asJsonObject["text"]
        .asString
    )
    assertEquals(JsonObject(), setup["inputAudioTranscription"])
    assertEquals(JsonObject(), setup["outputAudioTranscription"])
    assertEquals(json("""{"slidingWindow":{}}"""), setup["contextWindowCompression"])
  }

  @Test
  fun `setup resumes the earlier conversation when it has a handle`() {
    assertEquals(JsonObject(), json(LiveMessages.setup(options))["setup"].asJsonObject["sessionResumption"])
    val resumed = LiveMessages.setup(options.copy(resumeHandle = ResumeHandle("abc")))
    assertEquals(json("""{"handle":"abc"}"""), json(resumed)["setup"].asJsonObject["sessionResumption"])
  }

  @Test
  fun `setup declares the voice tools as functions with typed parameters`() {
    val setup = json(LiveMessages.setup(options.copy(tools = VoiceTool.declarations)))["setup"].asJsonObject
    val declarations = setup["tools"].asJsonArray[0].asJsonObject["functionDeclarations"].asJsonArray
    val byName = declarations.associate { it.asJsonObject["name"].asString to it.asJsonObject }
    assertEquals(VoiceTool.entries.map { it.id }.toSet(), byName.keys)
    val walkThrough = byName.getValue("walk_through")["parameters"].asJsonObject
    assertEquals("OBJECT", walkThrough["type"].asString)
    assertEquals("STRING", walkThrough["properties"].asJsonObject["question"].asJsonObject["type"].asString)
    assertEquals(listOf("question"), walkThrough["required"].asJsonArray.map { it.asString })
    val reply = byName.getValue("reply")["parameters"].asJsonObject
    assertEquals(listOf("text"), reply["required"].asJsonArray.map { it.asString })
    assertEquals("BOOLEAN", reply["properties"].asJsonObject["to_pade"].asJsonObject["type"].asString)
    assertFalse(byName.getValue("next_step").has("parameters"))
  }

  @Test
  fun `a voice and a model cannot be blank`() {
    assertThrows(IllegalArgumentException::class.java) { LiveVoice("") }
    assertThrows(IllegalArgumentException::class.java) { LiveModel(" ") }
  }

  @Test
  fun `the API key never shows in text`() {
    val key = GeminiApiKey("secret-key")
    assertFalse("secret-key" in key.toString())
    assertFalse("secret-key" in "$key")
  }

  @Test
  fun `labels mic audio as 16 kHz PCM`() {
    val audio = json(LiveMessages.audio(byteArrayOf(0, 0)))["realtimeInput"].asJsonObject["audio"].asJsonObject
    assertEquals("audio/pcm;rate=16000", audio["mimeType"].asString)
    assertEquals("AAA=", audio["data"].asString)
  }

  @Test
  fun `ends the audio stream`() {
    assertEquals(json("""{"realtimeInput":{"audioStreamEnd":true}}"""), json(LiveMessages.audioEnd()))
  }

  @Test
  fun `sends context as a turn that does not ask for an answer, and a briefing as one that does`() {
    assertEquals(
      json("""{"clientContent":{"turns":[{"role":"user","parts":[{"text":"hello"}]}],"turnComplete":false}}"""),
      json(LiveMessages.text(text = "hello", isTurnComplete = false))
    )
    val spoken = json(LiveMessages.text(text = "hello", isTurnComplete = true))
    assertTrue(spoken["clientContent"].asJsonObject["turnComplete"].asBoolean)
  }

  @Test
  fun `answers function calls with their id, name and result`() {
    val response =
      LiveMessages.toolResponse(
        listOf(FunctionResponse(id = ToolCallId("call-1"), name = "next_step", result = "Now on step 2"))
      )
    assertEquals(
      json(
        """{"toolResponse":{"functionResponses":[{"id":"call-1","name":"next_step","response":{"result":"Now on step 2"}}]}}"""
      ),
      json(response)
    )
  }

  @Test
  fun `reports setup completion`() {
    assertEquals(listOf(ServerEvent.SetupComplete), ServerMessages.parse("""{"setupComplete":{}}"""))
  }

  @Test
  fun `decodes audio, transcripts, interruption and turn end in order`() {
    val audio = byteArrayOf(1, 2, 3, 4)
    val encoded = Base64.getEncoder().encodeToString(audio)
    val events =
      ServerMessages.parse(
        """
        {"serverContent":{"interrupted":true,
          "modelTurn":{"parts":[{"inlineData":{"mimeType":"audio/pcm;rate=24000","data":"$encoded"}}]},
          "inputTranscription":{"text":"hi"},"outputTranscription":{"text":"hello"},"turnComplete":true}}
        """.trimIndent()
      )
    assertEquals(5, events.size)
    assertEquals(ServerEvent.Interrupted, events[0])
    val decoded = events[1]
    check(decoded is ServerEvent.Audio) { "Expected audio, got $decoded" }
    assertArrayEquals(audio, decoded.bytes)
    assertEquals(ServerEvent.UserText("hi"), events[2])
    assertEquals(ServerEvent.ModelText("hello"), events[3])
    assertEquals(ServerEvent.TurnComplete, events[4])
  }

  @Test
  fun `keeps only resumable handles and reports goAway`() {
    assertEquals(
      listOf(ServerEvent.Resumable(ResumeHandle("h1")), ServerEvent.GoAway),
      ServerMessages.parse(
        """{"sessionResumptionUpdate":{"newHandle":"h1","resumable":true},"goAway":{"timeLeft":"10s"}}"""
      )
    )
    assertEquals(
      emptyList<ServerEvent>(),
      ServerMessages.parse("""{"sessionResumptionUpdate":{"newHandle":"h2","resumable":false}}""")
    )
  }

  @Test
  fun `reads function calls and their cancellation`() {
    val events =
      ServerMessages.parse(
        """{"toolCall":{"functionCalls":[{"id":"c1","name":"go_to_step","args":{"step_number":3}},{"id":"c2","name":"next_step"}]}}"""
      )
    val call = events.single()
    check(call is ServerEvent.ToolCall) { "Expected a tool call, got $call" }
    assertEquals(listOf("c1", "c2"), call.calls.map { it.id.value })
    assertEquals(3, call.calls[0].args["step_number"].asInt)
    assertEquals(JsonObject(), call.calls[1].args)
    assertEquals(
      listOf(ServerEvent.ToolCallCancellation(listOf(ToolCallId("c1")))),
      ServerMessages.parse("""{"toolCallCancellation":{"ids":["c1"]}}""")
    )
  }

  @Test
  fun `ignores text that is not a server message`() {
    assertEquals(emptyList<ServerEvent>(), ServerMessages.parse("not json"))
    assertEquals(emptyList<ServerEvent>(), ServerMessages.parse("""{"serverContent":{"interrupted":"yes"}}"""))
    assertEquals(emptyList<ServerEvent>(), ServerMessages.parse("""{"serverContent":{"modelTurn":{"parts":{}}}}"""))
    assertEquals(emptyList<ServerEvent>(), ServerMessages.parse("""[1, 2]"""))
  }
}
