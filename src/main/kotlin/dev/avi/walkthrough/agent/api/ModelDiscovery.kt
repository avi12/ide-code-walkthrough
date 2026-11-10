package dev.avi.walkthrough.agent.api

import dev.avi.walkthrough.model.ModelId
import dev.avi.walkthrough.net.HttpHeader
import dev.avi.walkthrough.net.HttpStatus
import dev.avi.walkthrough.net.HttpTimeouts
import dev.avi.walkthrough.net.MediaType
import java.io.IOException
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.util.concurrent.TimeUnit

/** What asking a server for its models came to. */
internal sealed interface DiscoveryResult {
  data class Found(
    val models: List<ModelId>
  ) : DiscoveryResult

  data class Unreachable(
    val reason: String
  ) : DiscoveryResult
}

/**
 * Lists the models a server offers: OpenAI-style `GET {baseUrl}/models`, and for Ollama also its own
 * `GET {origin}/api/tags`. Results are cached per provider and address for a short while. Blocking: call off the EDT.
 */
internal class ModelDiscovery(
  private val now: () -> Long = System::nanoTime
) {
  private data class CacheKey(
    val provider: ApiProvider,
    val baseUrl: BaseUrl
  )

  private data class Entry(
    val result: DiscoveryResult,
    val at: Long
  )

  private val lock = Any()
  private val entries = HashMap<CacheKey, Entry>()
  private val refreshing = HashSet<CacheKey>()
  private val client by lazy { HttpClient.newBuilder().connectTimeout(HttpTimeouts.DISCOVERY).build() }

  /** The last result for [provider] at [baseUrl], however old; null when never asked. Never blocks. */
  fun cached(
    provider: ApiProvider,
    baseUrl: BaseUrl
  ): DiscoveryResult? = synchronized(lock) { entries[CacheKey(provider, baseUrl)]?.result }

  /** The cached result when fresh, otherwise a new lookup (which is then cached). */
  fun models(
    provider: ApiProvider,
    baseUrl: BaseUrl,
    key: ApiKey?
  ): DiscoveryResult {
    val fresh = synchronized(lock) { entries[CacheKey(provider, baseUrl)]?.takeUnless(::isStale) }
    return fresh?.result ?: refresh(provider, baseUrl, key)
  }

  /** Looks up again whatever the cache holds, and caches the answer. */
  fun refresh(
    provider: ApiProvider,
    baseUrl: BaseUrl,
    key: ApiKey?
  ): DiscoveryResult {
    val result = discover(provider, baseUrl, key)
    synchronized(lock) { entries[CacheKey(provider, baseUrl)] = Entry(result, now()) }
    return result
  }

  /**
   * True once for a caller that should refresh: the entry is missing or stale and nobody else is refreshing it.
   * Pair with [finishRefresh].
   */
  fun beginRefreshIfStale(
    provider: ApiProvider,
    baseUrl: BaseUrl
  ): Boolean {
    val cacheKey = CacheKey(provider, baseUrl)
    synchronized(lock) {
      val entry = entries[cacheKey]
      val isDue = entry == null || isStale(entry)
      return isDue && refreshing.add(cacheKey)
    }
  }

  fun finishRefresh(
    provider: ApiProvider,
    baseUrl: BaseUrl
  ) {
    synchronized(lock) { refreshing.remove(CacheKey(provider, baseUrl)) }
  }

  private fun isStale(entry: Entry) = now() - entry.at >= CACHE_LIFETIME_NANOS

  /** One uncached lookup. */
  fun discover(
    provider: ApiProvider,
    baseUrl: BaseUrl,
    key: ApiKey?
  ): DiscoveryResult {
    val openAiStyle = fetch(baseUrl.resolve("models"), key, OpenAiWire::parseModels)
    val isOllamaFallback = provider == ApiProvider.OLLAMA && openAiStyle !is DiscoveryResult.Found
    if (!isOllamaFallback) {
      return openAiStyle
    }
    val tags = fetch(origin(baseUrl).resolve("/api/tags"), key, OpenAiWire::parseOllamaTags)
    if (tags is DiscoveryResult.Found) {
      return tags
    }
    return openAiStyle
  }

  private fun fetch(
    uri: URI,
    key: ApiKey?,
    parse: (String) -> WireResult<List<ModelId>>
  ): DiscoveryResult {
    val builder =
      HttpRequest
        .newBuilder(uri)
        .timeout(HttpTimeouts.DISCOVERY)
        .header(HttpHeader.ACCEPT, MediaType.JSON)
        .GET()
    key?.let { builder.header(HttpHeader.AUTHORIZATION, "Bearer ${it.value}") }
    val response =
      try {
        client.send(builder.build(), HttpResponse.BodyHandlers.ofString())
      } catch (error: IOException) {
        return DiscoveryResult.Unreachable(error.javaClass.simpleName)
      } catch (error: InterruptedException) {
        Thread.currentThread().interrupt()
        return DiscoveryResult.Unreachable("interrupted")
      }
    if (response.statusCode() != HttpStatus.OK) {
      return DiscoveryResult.Unreachable("HTTP ${response.statusCode()}")
    }
    return when (val parsed = parse(response.body())) {
      is WireResult.Parsed -> DiscoveryResult.Found(parsed.value)
      is WireResult.Malformed -> DiscoveryResult.Unreachable("unexpected reply: ${parsed.reason}")
    }
  }

  private fun origin(baseUrl: BaseUrl): URI {
    val uri = URI.create(baseUrl.value)
    return URI.create("${uri.scheme}://${uri.authority}")
  }

  companion object {
    private val CACHE_LIFETIME_NANOS = TimeUnit.SECONDS.toNanos(30)

    val shared = ModelDiscovery()
  }
}
