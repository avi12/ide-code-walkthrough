package dev.avi.walkthrough.tts

import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path
import java.time.Duration
import java.util.Base64
import java.util.concurrent.TimeUnit

/** A Microsoft account access token. Never printed: [toString] hides it. */
@JvmInline
internal value class AccessToken(
  val value: String
) {
  override fun toString() = "AccessToken(****)"
}

/** How a handshake proves itself to the Read Aloud gateway. */
internal sealed interface TtsCredential {
  /** Edge's trusted client key and the Sec-MS-GEC token: no account involved, what Edge itself sends. */
  data object Anonymous : TtsCredential

  /** The anonymous credentials plus `Authorization: Bearer`, tried only when the anonymous handshake is refused. */
  data class SignedIn(
    val token: AccessToken
  ) : TtsCredential
}

internal sealed interface TokenResult {
  data class Acquired(
    val token: AccessToken
  ) : TokenResult

  data class Unavailable(
    val reason: String
  ) : TokenResult
}

internal fun interface AccessTokenSource {
  fun acquire(): TokenResult
}

/**
 * A token from Microsoft's `msalruntime.dll` (Git for Windows ships it), acquired silently for the account Windows
 * is signed in to, through a PowerShell helper - the JVM has no MSAL broker binding of its own. The same route PADE
 * takes for Copilot.
 */
internal class MsalRuntimeTokenSource(
  private val clientId: String = EDGE_CLIENT_ID,
  private val scope: String = READ_ALOUD_SCOPE,
  private val timeout: Duration = Duration.ofSeconds(TIMEOUT_SECONDS)
) : AccessTokenSource {
  override fun acquire(): TokenResult {
    val isWindows = System.getProperty("os.name").orEmpty().startsWith("Windows")
    if (!isWindows) {
      return TokenResult.Unavailable("Signing in with MSAL needs Windows")
    }
    val runtime =
      msalRuntime() ?: return TokenResult.Unavailable("msalruntime.dll was not found (install Git for Windows)")
    val script =
      javaClass.getResource(SCRIPT_RESOURCE)?.readText()
        ?: return TokenResult.Unavailable("The MSAL helper script is missing from the plugin")
    return try {
      runHelper(script = script, runtime = runtime)
    } catch (exception: IOException) {
      TokenResult.Unavailable("PowerShell could not run the MSAL helper: ${exception.message}")
    }
  }

  private fun runHelper(
    script: String,
    runtime: Path
  ): TokenResult {
    val encoded = Base64.getEncoder().encodeToString(script.toByteArray(Charsets.UTF_16LE))
    // Files rather than pipes: a token can outgrow a pipe's buffer and stall the helper before the timeout
    val outputFile = Files.createTempFile("walkthrough-msal", ".out")
    val errorFile = Files.createTempFile("walkthrough-msal", ".err")
    try {
      val process =
        ProcessBuilder(listOf(POWERSHELL) + POWERSHELL_FLAGS + encoded)
          .redirectOutput(outputFile.toFile())
          .redirectError(errorFile.toFile())
          .apply {
            environment()["WALKTHROUGH_MSALRUNTIME"] = runtime.toString()
            environment()["WALKTHROUGH_MSAL_CLIENT_ID"] = clientId
            environment()["WALKTHROUGH_MSAL_AUTHORITY"] = AUTHORITY
            environment()["WALKTHROUGH_MSAL_SCOPE"] = scope
          }.start()
      process.outputStream.close()
      val isFinished = process.waitFor(timeout.toMillis(), TimeUnit.MILLISECONDS)
      if (!isFinished) {
        process.destroyForcibly()
        return TokenResult.Unavailable("The MSAL helper took longer than ${timeout.seconds} s")
      }
      return readToken(
        isSuccess = process.exitValue() == 0,
        output = Files.readString(outputFile).trim(),
        error = Files.readString(errorFile).trim()
      )
    } finally {
      Files.deleteIfExists(outputFile)
      Files.deleteIfExists(errorFile)
    }
  }

  private fun readToken(
    isSuccess: Boolean,
    output: String,
    error: String
  ): TokenResult {
    val isTokenPrinted = isSuccess && output.isNotEmpty()
    if (!isTokenPrinted) {
      return TokenResult.Unavailable(error.ifEmpty { "The MSAL helper printed no token" })
    }
    return TokenResult.Acquired(AccessToken(output))
  }

  /** The dll [MSAL_RUNTIME_VARIABLE] names, else the copy in Git for Windows. */
  private fun msalRuntime(): Path? {
    System.getenv(MSAL_RUNTIME_VARIABLE)?.let { return Path.of(it) }
    val programRoots =
      listOf("ProgramFiles", "ProgramFiles(x86)").mapNotNull { System.getenv(it)?.let(Path::of) } +
        listOfNotNull(System.getenv("LOCALAPPDATA")?.let { Path.of(it, "Programs") })
    return programRoots
      .map {
        it
          .resolve("Git")
          .resolve("mingw64")
          .resolve("bin")
          .resolve("msalruntime.dll")
      }.firstOrNull { Files.isRegularFile(it) }
  }

  private companion object {
    const val SCRIPT_RESOURCE = "/dev/avi/walkthrough/tts/msal-token.ps1"

    /** Shared with PADE, so one setting points both at a dll. */
    const val MSAL_RUNTIME_VARIABLE = "PADE_MSALRUNTIME"
    const val POWERSHELL = "powershell.exe"
    val POWERSHELL_FLAGS = listOf("-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand")
    const val AUTHORITY = "https://login.microsoftonline.com/consumers"
    const val TIMEOUT_SECONDS = 30L

    /**
     * Microsoft Edge's own app id and the gateway's host as the resource. Unverified: no Read Aloud scope is known
     * to mint a token for a personal account, and the gateway is not known to honour one (see the tts report).
     */
    const val EDGE_CLIENT_ID = "ecd6b820-32c2-49b6-98a6-444530e5a77a"
    const val READ_ALOUD_SCOPE = "https://api.msedgeservices.com/.default"
  }
}
