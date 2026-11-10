package dev.avi.walkthrough.tts

import dev.avi.walkthrough.model.VoiceName
import dev.avi.walkthrough.net.HttpHeader
import dev.avi.walkthrough.net.HttpStatus
import java.io.IOException
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration

/** Why a narration could not be made, as a value rather than an exception. */
internal sealed interface SynthesisOutcome {
  data class Spoken(
    val clip: NarrationClip,
    val voice: VoiceName,
    val credential: CredentialKind
  ) : SynthesisOutcome

  data class Refused(
    val statusCode: Int,
    val reason: String
  ) : SynthesisOutcome

  data class Failed(
    val reason: String
  ) : SynthesisOutcome
}

/** Which credential the narration went through, without carrying the token itself. */
internal enum class CredentialKind { ANONYMOUS, SIGNED_IN }

/** Thrown only through the blocking [NarrationEngine] contract; [EdgeTtsEngine.speak] returns it as a value. */
internal class NarrationFailedException(
  message: String
) : IOException(message)

/**
 * The Microsoft Edge Read Aloud client: anonymous first (Edge's trusted client key and Sec-MS-GEC), and only when
 * the gateway refuses that handshake and [isSignInAllowed] says so, again with a Microsoft account token.
 */
internal class EdgeTtsEngine(
  private val isSignInAllowed: () -> Boolean = { false },
  private val tokenSource: AccessTokenSource = MsalRuntimeTokenSource(),
  private val timeout: Duration = Duration.ofSeconds(DEFAULT_TIMEOUT_SECONDS)
) : NarrationEngine {
  private val client by lazy {
    HttpClient
      .newBuilder()
      .connectTimeout(timeout)
      .followRedirects(HttpClient.Redirect.NORMAL)
      .build()
  }
  private val socket by lazy { EdgeTtsSocket(client = client, timeout = timeout) }

  /** The one copy of the voice list: kept once fetched, fetched again after a failure. */
  @Volatile
  private var cachedVoices: VoiceListResult.Voices? = null

  override fun synthesize(request: NarrationRequest): NarrationClip =
    when (val outcome = speak(request)) {
      is SynthesisOutcome.Spoken -> outcome.clip
      is SynthesisOutcome.Refused -> throw NarrationFailedException(outcome.reason)
      is SynthesisOutcome.Failed -> throw NarrationFailedException(outcome.reason)
    }

  override fun voices(): List<VoiceName> =
    when (val result = voiceList()) {
      is VoiceListResult.Voices -> result.voices.map { it.shortName }
      is VoiceListResult.Failed -> throw NarrationFailedException(result.reason)
    }

  /** The voice list, fetched once per engine from the old host that still answers a bare GET. */
  fun voiceList(): VoiceListResult =
    cachedVoices ?: fetchVoiceList().also { result ->
      if (result is VoiceListResult.Voices) {
        cachedVoices = result
      }
    }

  private fun fetchVoiceList(): VoiceListResult {
    val query = "trustedclienttoken=${URLEncoder.encode(EdgeTtsConstants.TRUSTED_CLIENT_TOKEN, Charsets.UTF_8)}"
    val request =
      HttpRequest
        .newBuilder(URI.create("${EdgeTtsConstants.VOICES_URL}?$query"))
        .timeout(timeout)
        .header(HttpHeader.USER_AGENT, EdgeTtsConstants.EDGE_USER_AGENT)
        .GET()
        .build()
    val response =
      try {
        client.send(request, HttpResponse.BodyHandlers.ofString())
      } catch (exception: IOException) {
        return VoiceListResult.Failed("Couldn't get the voice list: ${exception.message}")
      }
    val isOk = response.statusCode() == HttpStatus.OK
    if (!isOk) {
      return VoiceListResult.Failed("Couldn't get the voice list (${response.statusCode()})")
    }
    return VoiceLanguage.parseVoiceList(response.body())
  }

  /**
   * Narrates [request], switching to a voice of the text's language when it is written in a non-Latin script the
   * requested voice does not speak.
   */
  fun speak(request: NarrationRequest): SynthesisOutcome {
    val chunks = TextChunks.split(request.text)
    if (chunks.isEmpty()) {
      return SynthesisOutcome.Failed("There is no text to read aloud")
    }
    val voice =
      VoiceLanguage.voiceFor(text = request.text, requested = request.voice) {
        (voiceList() as? VoiceListResult.Voices)?.voices
      }
    var credential: TtsCredential = TtsCredential.Anonymous
    val spoken = mutableListOf<SpokenChunk>()
    for (chunk in chunks) {
      val ssml = Ssml.build(text = chunk.text, voice = voice, rate = request.rate)
      val attempt = speakChunk(ssml = ssml, credential = credential)
      when (val outcome = attempt.outcome) {
        is ChunkOutcome.Spoken -> {
          spoken += SpokenChunk(chunk = chunk, audio = outcome.audio, words = outcome.words)
        }

        is ChunkOutcome.Refused -> {
          return SynthesisOutcome.Refused(
            statusCode = outcome.statusCode,
            reason = attempt.refusalReason ?: refusalReason(outcome.statusCode)
          )
        }

        is ChunkOutcome.Failed -> {
          return SynthesisOutcome.Failed(outcome.reason)
        }
      }
      credential = attempt.credential
    }
    val clip = ClipAssembler.assemble(text = request.text, chunks = spoken)
    val isSilent = clip.audio.isEmpty()
    if (isSilent) {
      return SynthesisOutcome.Failed("The Read Aloud service sent no audio for voice ${voice.value}")
    }
    val kind =
      when (credential) {
        is TtsCredential.SignedIn -> CredentialKind.SIGNED_IN
        TtsCredential.Anonymous -> CredentialKind.ANONYMOUS
      }
    return SynthesisOutcome.Spoken(clip = clip, voice = voice, credential = kind)
  }

  private class ChunkAttempt(
    val outcome: ChunkOutcome,
    val credential: TtsCredential,
    val refusalReason: String? = null
  )

  /**
   * Anonymous first; a handshake refused as unauthorized retries once signed in, when the user allowed it and a
   * token comes.
   */
  private fun speakChunk(
    ssml: String,
    credential: TtsCredential
  ): ChunkAttempt {
    val outcome = speakPatiently(ssml = ssml, credential = credential)
    val refusedStatus = (outcome as? ChunkOutcome.Refused)?.statusCode
    val isAnonymousAuthRefusal = refusedStatus in AUTH_REFUSAL_STATUSES && credential is TtsCredential.Anonymous
    if (!isAnonymousAuthRefusal) {
      return ChunkAttempt(
        outcome = outcome,
        credential = credential,
        refusalReason = refusedStatus?.let(::refusalReason)
      )
    }
    if (!isSignInAllowed()) {
      return ChunkAttempt(
        outcome = outcome,
        credential = credential,
        refusalReason = "The Read Aloud service refused the anonymous connection ($refusedStatus)"
      )
    }
    return when (val token = tokenSource.acquire()) {
      is TokenResult.Acquired -> {
        val signedIn = TtsCredential.SignedIn(token.token)
        val retried = speakPatiently(ssml = ssml, credential = signedIn)
        val retriedStatus = (retried as? ChunkOutcome.Refused)?.statusCode
        ChunkAttempt(
          outcome = retried,
          credential = signedIn,
          refusalReason =
            "The Read Aloud service refused the anonymous and then the signed-in connection ($retriedStatus)"
        )
      }

      is TokenResult.Unavailable -> {
        ChunkAttempt(
          outcome = outcome,
          credential = credential,
          refusalReason =
            "The Read Aloud service refused the anonymous connection ($refusedStatus), " +
              "and signing in failed: ${token.reason}"
        )
      }
    }
  }

  /** 429 is the gateway's burst limit, not a verdict on the credential: back off and try again. */
  private fun speakPatiently(
    ssml: String,
    credential: TtsCredential
  ): ChunkOutcome {
    var outcome = socket.speak(ssml = ssml, credential = credential)
    for (delay in RATE_LIMIT_BACKOFF) {
      val isRateLimited = (outcome as? ChunkOutcome.Refused)?.statusCode == HttpStatus.TOO_MANY_REQUESTS
      if (!isRateLimited) {
        return outcome
      }
      Thread.sleep(delay.toMillis())
      outcome = socket.speak(ssml = ssml, credential = credential)
    }
    return outcome
  }

  private fun refusalReason(statusCode: Int) =
    if (statusCode == HttpStatus.TOO_MANY_REQUESTS) {
      "The Read Aloud service is turning away requests for now (429); try again in a moment"
    } else {
      "The Read Aloud service refused the connection ($statusCode)"
    }

  private companion object {
    const val DEFAULT_TIMEOUT_SECONDS = 30L

    /** Unauthorized and forbidden: the only refusals a different credential could turn around. */
    val AUTH_REFUSAL_STATUSES = setOf(HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN)
    val RATE_LIMIT_BACKOFF = listOf(250L, 500L, 1000L, 2000L, 4000L).map(Duration::ofMillis)
  }
}
