package dev.avi.walkthrough.schema

import com.fasterxml.jackson.core.JsonProcessingException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.google.gson.JsonElement
import com.networknt.schema.InputFormat
import com.networknt.schema.Schema
import com.networknt.schema.SchemaRegistry
import com.networknt.schema.SchemaRegistryConfig
import com.networknt.schema.SpecificationVersion
import com.networknt.schema.path.PathType
import java.util.logging.Logger

/** Every JSON Schema file under `resources/schemas/`; the files are the one place a wire shape is written down. */
internal enum class SchemaName(
  val file: String
) {
  WALKTHROUGH("walkthrough"),
  TOOL_CALLS("tool-calls"),
  PAGE_MESSAGE("page-message"),
  BRIDGE_PAIR_REQUEST("bridge-pair-request"),
  BRIDGE_REPORT_REQUEST("bridge-report-request"),
  BRIDGE_PAIR_RESPONSE("bridge-pair-response"),
  BRIDGE_SESSION_RESPONSE("bridge-session-response"),
  BRIDGE_VIEW_RESPONSE("bridge-view-response"),
  RECENT_CHAT("recent-chat"),
  LIVE_SERVER_MESSAGE("live-server-message"),
  ANTHROPIC_MESSAGE_REQUEST("anthropic-message-request"),
  ANTHROPIC_MESSAGE_RESPONSE("anthropic-message-response"),
  OPENAI_CHAT_REQUEST("openai-chat-request"),
  OPENAI_CHAT_RESPONSE("openai-chat-response"),
  OPENAI_MODELS_RESPONSE("openai-models-response"),
  OLLAMA_TAGS_RESPONSE("ollama-tags-response");

  val resource get() = "/schemas/$file.schema.json"
}

/** One violation: [pointer] is the JSON Pointer to the offending value (empty for the root). */
internal data class SchemaError(
  val pointer: String,
  val message: String
) {
  /** `/steps/2/file: required property 'file' not found`. */
  fun line() = "${pointer.ifEmpty { "(root)" }}: $message"

  /** The array index right under [prefix] (`/steps` gives 2 for `/steps/2/file`); null when outside the array. */
  fun indexUnder(prefix: String): Int? {
    if (!pointer.startsWith("$prefix/")) {
      return null
    }
    return pointer.removePrefix("$prefix/").substringBefore('/').toIntOrNull()
  }
}

internal sealed interface SchemaResult {
  data object Valid : SchemaResult

  data class Invalid(
    val errors: List<SchemaError>
  ) : SchemaResult {
    /** All violations as one log line. */
    fun summary(limit: Int = SUMMARY_LIMIT): String {
      val shown = errors.take(limit).joinToString("; ") { it.line() }
      val more = errors.size - limit
      return if (more > 0) {
        "$shown; and $more more"
      } else {
        shown
      }
    }

    /** The reasons for the violations under item [index] of the array at [prefix]. */
    fun reasonsFor(
      prefix: String,
      index: Int
    ): List<String> = errors.filter { it.indexUnder(prefix) == index }.map { it.line() }

    private companion object {
      const val SUMMARY_LIMIT = 5
    }
  }

  val isValid get() = this is Valid
}

/** Validates JSON against the schema files (draft 2020-12). Plain code with no platform imports. */
internal object JsonSchemas {
  private val LOG = Logger.getLogger(JsonSchemas::class.java.name)
  private val mapper by lazy { ObjectMapper() }
  private val registry by lazy {
    SchemaRegistry.withDefaultDialect(SpecificationVersion.DRAFT_2020_12) { builder ->
      builder.schemaRegistryConfig(SchemaRegistryConfig.builder().pathType(PathType.JSON_POINTER).build())
    }
  }
  private val schemas = SchemaName.entries.associateWith { name -> lazy { load(name) } }

  fun validate(
    name: SchemaName,
    json: String
  ): SchemaResult {
    val node =
      try {
        mapper.readTree(json)
      } catch (error: JsonProcessingException) {
        return SchemaResult.Invalid(listOf(SchemaError("", "not JSON: ${error.originalMessage}")))
      } ?: return SchemaResult.Invalid(listOf(SchemaError("", "empty document")))
    return validate(name, node)
  }

  fun validate(
    name: SchemaName,
    json: JsonElement
  ): SchemaResult = validate(name, json.toString())

  private fun validate(
    name: SchemaName,
    node: JsonNode
  ): SchemaResult {
    val errors = schema(name).validate(node).map { SchemaError(it.instanceLocation.toString(), it.message) }
    if (errors.isEmpty()) {
      return SchemaResult.Valid
    }
    return SchemaResult.Invalid(errors.distinct())
  }

  /** Logs a violation in one line, tagged with what was being read. */
  fun log(
    what: String,
    invalid: SchemaResult.Invalid
  ) = LOG.warning("$what does not match its schema: ${invalid.summary()}")

  fun log(
    what: String,
    reason: String
  ) = LOG.warning("$what: $reason")

  private fun schema(name: SchemaName): Schema = checkNotNull(schemas[name]).value

  private fun load(name: SchemaName): Schema {
    val stream = checkNotNull(JsonSchemas::class.java.getResourceAsStream(name.resource)) { "Missing ${name.resource}" }
    return stream.use { registry.getSchema(it, InputFormat.JSON) }
  }
}
