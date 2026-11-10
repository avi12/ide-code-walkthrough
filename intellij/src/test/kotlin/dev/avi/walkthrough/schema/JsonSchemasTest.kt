package dev.avi.walkthrough.schema

import com.google.gson.JsonParser
import dev.avi.walkthrough.ui.PageMessages
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class JsonSchemasTest {
  @Test
  fun `every schema file loads and rejects a number at the root`() {
    SchemaName.entries.forEach { name ->
      val result = JsonSchemas.validate(name, "42")
      assertTrue(result is SchemaResult.Invalid, "${name.file} accepted 42")
    }
  }

  @Test
  fun `errors point at the offending value`() {
    val json = """{"steps": [{"file": "a.kt", "startLine": 1, "title": "t"}]}"""
    val result = JsonSchemas.validate(SchemaName.WALKTHROUGH, json) as SchemaResult.Invalid
    assertEquals(listOf(0), result.errors.mapNotNull { it.indexUnder("/steps") })
    assertTrue(result.summary().startsWith("/steps/0"), result.summary())
  }

  @Test
  fun `the page-message schema lists exactly the types the reader handles`() {
    val schema = JsonParser.parseString(resource(SchemaName.PAGE_MESSAGE)).asJsonObject
    val listed =
      schema
        .getAsJsonObject("properties")
        .getAsJsonObject("type")
        .getAsJsonArray("enum")
        .map { it.asString }
    assertEquals(PageMessages.knownTypes, listed.toSet())
  }

  @Test
  fun `every page message type the reader handles has a message that validates`() {
    val bare = PageMessages.knownTypes - setOf("ask", "stepReply", "goTo", "setTarget", "setModel", "setEffort")
    bare.forEach { type ->
      val json = """{"type":"$type","text":"t","id":"i","cursor":"c","url":"u","sentence":1,"px":1}"""
      assertEquals(SchemaResult.Valid, JsonSchemas.validate(SchemaName.PAGE_MESSAGE, json), type)
    }
  }

  @Test
  fun `a tool call needs the fields its tool needs`() {
    fun result(json: String) = JsonSchemas.validate(SchemaName.TOOL_CALLS, json)
    assertEquals(
      SchemaResult.Valid,
      result("""[{"tool":"list"},{"tool":"read","path":"a"},{"tool":"grep","pattern":"x"}]""")
    )
    assertTrue(result("""[{"tool":"read"}]""") is SchemaResult.Invalid)
    assertTrue(result("""[{"tool":"grep","pattern":""}]""") is SchemaResult.Invalid)
    assertTrue(result("""[{"tool":"delete"}]""") is SchemaResult.Invalid)
  }

  @Test
  fun `a server message may carry fields the plugin does not know, and nulls`() {
    val json =
      """{"setupComplete":{},"usageMetadata":{"totalTokenCount":5},"serverContent":{"turnComplete":null,"x":1}}"""
    assertEquals(SchemaResult.Valid, JsonSchemas.validate(SchemaName.LIVE_SERVER_MESSAGE, json))
    assertTrue(
      JsonSchemas.validate(
        SchemaName.LIVE_SERVER_MESSAGE,
        """{"serverContent":{"turnComplete":"yes"}}"""
      ) is SchemaResult.Invalid
    )
  }

  @Test
  fun `text that is not JSON is invalid`() {
    val result = JsonSchemas.validate(SchemaName.PAGE_MESSAGE, "{nope") as SchemaResult.Invalid
    assertTrue(result.summary().contains("not JSON"))
  }

  private fun resource(name: SchemaName) =
    checkNotNull(JsonSchemasTest::class.java.getResource(name.resource)).readText()
}
