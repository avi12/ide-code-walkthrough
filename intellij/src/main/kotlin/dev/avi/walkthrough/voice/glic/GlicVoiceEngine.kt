package dev.avi.walkthrough.voice.glic

import com.intellij.ide.BrowserUtil
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.diagnostic.logger
import com.intellij.openapi.project.Project
import com.intellij.util.concurrency.AppExecutorUtil
import dev.avi.walkthrough.SessionListener
import dev.avi.walkthrough.SessionSnapshot
import dev.avi.walkthrough.Settings
import dev.avi.walkthrough.WalkthroughSession
import dev.avi.walkthrough.model.RatePercent
import dev.avi.walkthrough.tts.NarrationOutcome
import dev.avi.walkthrough.tts.NarrationRequest
import dev.avi.walkthrough.tts.NarrationService
import dev.avi.walkthrough.ui.Notifier
import dev.avi.walkthrough.voice.Speaker
import dev.avi.walkthrough.voice.VoiceCommand
import dev.avi.walkthrough.voice.VoiceCommandRunner
import dev.avi.walkthrough.voice.VoiceEngine
import dev.avi.walkthrough.voice.VoiceListener
import dev.avi.walkthrough.voice.VoiceState
import dev.avi.walkthrough.voice.VoiceStatus
import dev.avi.walkthrough.voice.newAgentTurn
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

/**
 * The subscription engine: Gemini Live runs in the user's own Chrome, in Gemini's web client (glic), hosted by the
 * Code Walkthrough extension. Start opens the pairing page in the default browser; the extension pairs through
 * [GlicBridge], opens the Gemini window, briefs Gemini and then polls this engine for the view, pictures and spoken
 * nudges, and reports Live's state and captions. Gemini acts by saying the cues of [VoiceCue], read from its captions.
 */
internal class GlicVoiceEngine(
  private val project: Project
) : VoiceEngine {
  private val lock = Any()
  private var status = VoiceStatus.IDLE
  private var run: RunId? = null
  private var isPaired = false
  private var lines: List<LineCaption> = emptyList()
  private val handledLines = mutableSetOf<CaptionLineId>()
  private var announcement: Announcement? = null
  private var previous: SessionSnapshot = SessionSnapshot.EMPTY
  private val client = Client()
  private val captions = CaptionReader()

  private val walkthrough
    get() = WalkthroughSession.get(project)

  init {
    // On the EDT: an agent answer that arrives is announced, so the extension makes Gemini speak about it
    project.messageBus.connect(this).subscribe(SessionListener.TOPIC, SessionListener(::onSnapshot))
  }

  override val current: VoiceStatus
    get() = synchronized(lock) { status }

  override fun start() {
    val startRun =
      synchronized(lock) {
        if (status.state.isActive) {
          return
        }
        val fresh = Secrets.run()
        run = fresh
        isPaired = false
        lines = emptyList()
        handledLines.clear()
        announcement = null
        previous = walkthrough.current
        status = VoiceStatus(state = VoiceState.CONNECTING, captions = emptyList(), error = null)
        fresh
      }
    publish()
    ApplicationManager.getApplication().executeOnPooledThread { open(startRun) }
  }

  /** Blocking (binds the bridge's socket); runs on a pooled thread. */
  private fun open(startRun: RunId) {
    when (val started = GlicBridge.get().attach(client = client, run = startRun)) {
      is BridgeStart.Ready -> {
        BrowserUtil.browse(started.url)
        AppExecutorUtil
          .getAppScheduledExecutorService()
          .schedule({ hintIfUnpaired(startRun) }, PAIRING_HINT_SECONDS, TimeUnit.SECONDS)
      }

      is BridgeStart.Failed -> {
        fail(startRun = startRun, reason = started.reason)
      }
    }
  }

  override fun stop() {
    synchronized(lock) {
      run = null
      status = status.copy(state = VoiceState.IDLE, error = null)
    }
    GlicBridge.get().detach(client)
    publish()
  }

  private fun hintIfUnpaired(startRun: RunId) =
    changeStatus(startRun) {
      if (isPaired) {
        it
      } else {
        it.copy(error = WAITING_FOR_EXTENSION)
      }
    }

  private fun fail(
    startRun: RunId,
    reason: String
  ) {
    val isCurrent =
      changeStatus(startRun) {
        run = null
        it.copy(state = VoiceState.ERROR, error = reason)
      }
    if (isCurrent) {
      GlicBridge.get().detach(client)
      Notifier.warn(project, "Voice session: $reason")
    }
  }

  /** On the EDT: a new agent answer becomes the next announcement while a session runs. */
  private fun onSnapshot(snapshot: SessionSnapshot) {
    synchronized(lock) {
      val before = previous
      previous = snapshot
      if (run == null) {
        return
      }
      val arrived = newAgentTurn(before = before, after = snapshot) ?: return
      val event =
        if (arrived.walkthrough != null) {
          ClipEvent.WALKTHROUGH
        } else {
          ClipEvent.ANSWER
        }
      announcement = Announcement(id = (announcement?.id ?: 0) + 1, event = event)
    }
  }

  /** Changes the status (under the lock) when [run] is still the current one, and says whether it was. */
  private fun changeStatus(
    run: RunId,
    change: (VoiceStatus) -> VoiceStatus
  ): Boolean {
    val isCurrent =
      synchronized(lock) {
        val isCurrentRun = this.run == run
        if (isCurrentRun) {
          status = change(status)
        }
        isCurrentRun
      }
    if (isCurrent) {
      publish()
    }
    return isCurrent
  }

  private fun publish() =
    ApplicationManager.getApplication().invokeLater({
      project.messageBus.syncPublisher(VoiceListener.TOPIC).changed(current)
    }, project.disposed)

  override fun dispose() {
    synchronized(lock) { run = null }
    GlicBridge.get().detach(client)
  }

  /** The bridge's calls, on its threads. */
  private inner class Client : GlicClient {
    override fun pairingFor(run: RunId): PairingDetails? {
      val isCurrent =
        changeStatus(run) {
          isPaired = true
          it.copy(error = null)
        }
      if (!isCurrent) {
        return null
      }
      return PairingDetails(
        title = GlicViews.title(walkthrough.current),
        brief = GlicBrief.brief(Settings.get().liveLanguage)
      )
    }

    override fun session(): SessionState {
      val view = view()
      return SessionState(
        isWanted = true,
        viewId = view.id,
        title = view.title,
        announcement = synchronized(lock) { announcement }
      )
    }

    override fun view(): GlicView {
      val snapshot = walkthrough.current
      return GlicViews.of(snapshot = snapshot, code = StepPictures.code(project = project, step = snapshot.currentStep))
    }

    override fun picture(): Picture? {
      val step = walkthrough.current.currentStep
      return StepPictures.picture(
        project = project,
        step = step,
        code = StepPictures.code(project = project, step = step)
      )
    }

    override fun nudge(event: ClipEvent): ByteArray? {
      val language = Settings.get().liveLanguage
      val text = GlicBrief.nudge(event = event, language = language)
      val request = NarrationRequest(text = text, voice = language.nudgeVoice, rate = RatePercent.NORMAL)
      val outcome =
        try {
          NarrationService.get().speak(request).get(NUDGE_TIMEOUT_SECONDS, TimeUnit.SECONDS)
        } catch (error: TimeoutException) {
          NarrationOutcome.Failed(error.message ?: "timed out")
        } catch (error: ExecutionException) {
          NarrationOutcome.Failed(error.cause?.message ?: "failed")
        }
      return when (outcome) {
        is NarrationOutcome.Ready -> outcome.clip.audio
        is NarrationOutcome.Failed -> null.also { LOG.warn("Spoken nudge for Gemini: ${outcome.message}") }
        NarrationOutcome.Disabled -> null
      }
    }

    override fun report(
      run: RunId,
      report: BridgeReport
    ) {
      when (report) {
        is BridgeReport.State -> onState(run = run, report = report)
        is BridgeReport.Caption -> captions.read(run = run, report = report)
        BridgeReport.Closed -> onClosed(run)
      }
    }

    override fun detached() {
      synchronized(lock) {
        run = null
        status = status.copy(state = VoiceState.IDLE, error = TAKEN_OVER)
      }
      publish()
    }

    private fun onState(
      run: RunId,
      report: BridgeReport.State
    ) = changeStatus(run) {
      when (report.state) {
        LiveState.LIVE -> {
          it.copy(state = listening(it.state), error = null)
        }

        LiveState.FAILED -> {
          it.copy(state = VoiceState.ERROR, error = report.detail.ifEmpty { LIVE_FAILED })
        }

        LiveState.OPENING, LiveState.BRIEFING, LiveState.PAUSED, LiveState.RECONNECTING -> {
          it.copy(state = VoiceState.CONNECTING, error = null)
        }
      }
    }

    private fun onClosed(run: RunId) {
      val isCurrent =
        changeStatus(run) {
          this@GlicVoiceEngine.run = null
          it.copy(state = VoiceState.IDLE)
        }
      if (isCurrent) {
        GlicBridge.get().detach(client)
      }
    }
  }

  /** Gemini's and the user's caption lines: shown in the chat, and Gemini's final lines read for cues. */
  private inner class CaptionReader {
    private val runner by lazy {
      VoiceCommandRunner(
        project = project,
        onStepReported = { },
        onEndRequested = { ApplicationManager.getApplication().invokeLater(::stop, project.disposed) }
      )
    }

    fun read(
      run: RunId,
      report: BridgeReport.Caption
    ) {
      val isGemini = report.speaker == Speaker.GEMINI
      val isCurrent =
        changeStatus(run) {
          lines = ScrapedCaptions.apply(lines = lines, report = report)
          it.copy(
            state = speakingState(state = it.state, report = report),
            captions =
              lines.map { line ->
                line.caption
              }
          )
        }
      val isNewFinalLine =
        isCurrent && isGemini && report.isFinal && synchronized(lock) { handledLines.add(report.line) }
      if (!isNewFinalLine) {
        return
      }
      val commands = CueParser.parse(report.text)
      if (commands.isNotEmpty()) {
        ApplicationManager.getApplication().invokeLater({ runAll(run = run, commands = commands) }, project.disposed)
      }
    }

    /** On the EDT, where the walkthrough's own UI drives it too. */
    private fun runAll(
      run: RunId,
      commands: List<VoiceCommand>
    ) {
      commands.forEach { command ->
        val isCurrent = synchronized(lock) { this@GlicVoiceEngine.run == run }
        if (isCurrent) {
          LOG.info("Gemini's cue: ${runner.run(command)}")
        }
      }
    }
  }

  private companion object {
    val LOG = logger<GlicVoiceEngine>()
    const val PAIRING_HINT_SECONDS = 15L
    const val NUDGE_TIMEOUT_SECONDS = 15L
    const val WAITING_FOR_EXTENSION =
      "Waiting for the Chrome extension. The page that opened in your browser shows how to install it."
    const val TAKEN_OVER = "Another project started a voice session"
    const val LIVE_FAILED = "Gemini Live failed"

    /** Live is up: stays [VoiceState.SPEAKING] while Gemini's caption grows. */
    fun listening(state: VoiceState) =
      if (state == VoiceState.SPEAKING) {
        state
      } else {
        VoiceState.LISTENING
      }

    /** While Live is up, a growing Gemini line means Gemini is speaking; anything else means it listens. */
    fun speakingState(
      state: VoiceState,
      report: BridgeReport.Caption
    ): VoiceState {
      val isLive = state == VoiceState.LISTENING || state == VoiceState.SPEAKING
      val isSpeaking = report.speaker == Speaker.GEMINI && !report.isFinal
      return when {
        !isLive -> state
        isSpeaking -> VoiceState.SPEAKING
        else -> VoiceState.LISTENING
      }
    }
  }
}
