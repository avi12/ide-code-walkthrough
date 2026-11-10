package dev.avi.walkthrough.agent

import com.google.gson.JsonArray
import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.google.gson.JsonParseException
import com.google.gson.JsonParser
import dev.avi.walkthrough.model.SessionId
import kotlin.math.floor

/** Gson access that never throws: a missing or differently typed member reads as null. */
internal object JsonLines {
  fun objectOrNull(line: String): JsonObject? {
    val trimmed = line.trim()
    if (!trimmed.startsWith("{")) {
      return null
    }
    return try {
      JsonParser.parseString(trimmed) as? JsonObject
    } catch (ignored: JsonParseException) {
      null
    }
  }
}

internal fun JsonObject.string(name: String): String? {
  val element: JsonElement = get(name) ?: return null
  val isString = element.isJsonPrimitive && element.asJsonPrimitive.isString
  return if (isString) {
    element.asString
  } else {
    null
  }
}

internal fun JsonObject.boolean(name: String): Boolean? {
  val element: JsonElement = get(name) ?: return null
  val isBoolean = element.isJsonPrimitive && element.asJsonPrimitive.isBoolean
  return if (isBoolean) {
    element.asBoolean
  } else {
    null
  }
}

/** The session signal when the member [name] holds an id. */
internal fun JsonObject.session(name: String): StreamSignal.Session? =
  string(name)?.let { StreamSignal.Session(SessionId(it)) }

internal fun JsonObject.child(name: String): JsonObject? = get(name) as? JsonObject

internal fun JsonObject.list(name: String): List<JsonObject> =
  (get(name) as? JsonArray)?.mapNotNull { it as? JsonObject }.orEmpty()

/** A whole number given as a JSON number (`12`, `12.0`) or a numeric string (`"12"`). */
internal fun JsonObject.wholeNumber(name: String): Int? {
  val element: JsonElement = get(name)?.takeIf { it.isJsonPrimitive } ?: return null
  val value = element.asString.trim().toDoubleOrNull() ?: return null
  val isWhole = value == floor(value) && value in Int.MIN_VALUE.toDouble()..Int.MAX_VALUE.toDouble()
  return if (isWhole) {
    value.toInt()
  } else {
    null
  }
}
