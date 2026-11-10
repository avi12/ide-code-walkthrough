package dev.avi.walkthrough.voice

import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service
import com.intellij.openapi.diagnostic.logger
import com.intellij.openapi.project.Project
import com.intellij.util.concurrency.AppExecutorUtil
import dev.avi.walkthrough.SessionListener
import dev.avi.walkthrough.Settings
import dev.avi.walkthrough.WalkthroughSession
import dev.avi.walkthrough.ui.Notifier

/**
 * The project's hands-free voice conversation: mic in, Gemini Live in the middle, speakers out. Gemini's function
 * calls drive [WalkthroughSession] (see [VoiceCommandRunner]); the walkthrough's changes are briefed back to Gemini
 * (see [BriefingTracker]). While it is active the step narration does not start by itself, so only one voice speaks
 * (see `StepPresenter`).
 */
@Service(Service.Level.PROJECT)
internal class VoiceSession(
  private val project: Project
) : Disposable {
  private val lock = Any()
  private var status = VoiceStatus.IDLE
  private var running: Running? = null

  /** Bumped by every start and stop, so a start that finishes opening after a stop closes what it opened. */
  private var generation = 0

  private class Running(
    val devices: AudioDevices,
    val client: LiveClient,
    val tracker: BriefingTracker,
    val commands: VoiceCommandRunner
  ) {
    @Volatile
    var isBriefed = false

    @Volatile
    var isEnding = false

    fun close() {
      devices.mic.close()
      client.close()
      devices.speaker.close()
    }
  }

  init {
    // On the EDT: tells Gemini what changed in the walkthrough
    project.messageBus.connect(this).subscribe(
      SessionListener.TOPIC,
      SessionListener { snapshot ->
        val active = synchronized(lock) { running } ?: return@SessionListener
        val briefing = active.tracker.observe(snapshot) ?: return@SessionListener
        active.client.send(LiveMessages.text(text = briefing.text, isTurnComplete = briefing is Briefing.Spoken))
      }
    )
  }

  val current: VoiceStatus
    get() = synchronized(lock) { status }

  fun toggle() {
    if (current.state.isActive) {
      stop()
    } else {
      start()
    }
  }

  fun start() {
    val startGeneration =
      synchronized(lock) {
        if (status.state.isActive) {
          return
        }
        status = VoiceStatus(state = VoiceState.CONNECTING, captions = emptyList(), error = null)
        ++generation
      }
    publish()
    ApplicationManager.getApplication().executeOnPooledThread { open(startGeneration) }
  }

  fun stop() {
    val stopped =
      synchronized(lock) {
        generation++
        status = status.copy(state = VoiceState.IDLE, error = null)
        running.also { running = null }
      }
    stopped?.close()
    publish()
  }

  /** Blocking (password safe, audio devices); runs on a pooled thread. */
  private fun open(startGeneration: Int) {
    val key =
      when (val lookup = GeminiKeyStore.lookup()) {
        is KeyLookup.Found -> lookup.key
        KeyLookup.Missing -> return fail(startGeneration = startGeneration, reason = MISSING_KEY)
      }
    val devices =
      when (val opening = AudioDevices.open()) {
        is DeviceOpening.Opened -> opening.device
        is DeviceOpening.Unavailable -> return fail(startGeneration = startGeneration, reason = opening.reason)
      }
    val settings = Settings.get()
    val instructions = VoiceBrief.instructions(settings.liveLanguage)
    val events = Events(startGeneration)
    val client =
      LiveClient(
        apiKey = key,
        setup = { handle ->
          LiveMessages.setup(
            SetupOptions(
              model = settings.liveModel,
              voice = settings.liveVoice,
              systemInstruction = instructions,
              tools = VoiceTool.declarations,
              resumeHandle = handle
            )
          )
        },
        events = events,
        executor = AppExecutorUtil.getAppExecutorService()
      )
    val tracker = BriefingTracker(WalkthroughSession.get(project).current)
    lateinit var started: Running
    val commands =
      VoiceCommandRunner(project = project, tracker = tracker, onEndRequested = { started.isEnding = true })
    started = Running(devices = devices, client = client, tracker = tracker, commands = commands)
    val isWanted =
      synchronized(lock) {
        val isCurrent = generation == startGeneration
        if (isCurrent) {
          running = started
        }
        isCurrent
      }
    if (!isWanted) {
      started.close()
      return
    }
    devices.speaker.start(events::onSpeaking)
    devices.mic.start { chunk ->
      client.send(LiveMessages.audio(EchoGate.pass(chunk = chunk, isSpeaking = devices.speaker.isSpeaking)))
    }
    client.start()
  }

  private fun fail(
    startGeneration: Int,
    reason: String
  ) {
    val failed =
      synchronized(lock) {
        if (generation != startGeneration) {
          return
        }
        generation++
        status = status.copy(state = VoiceState.ERROR, error = reason)
        running.also { running = null }
      }
    failed?.close()
    publish()
    Notifier.warn(project, "Voice session: $reason")
  }

  private fun publish() =
    ApplicationManager.getApplication().invokeLater({
      project.messageBus.syncPublisher(VoiceListener.TOPIC).changed(current)
    }, project.disposed)

  /** One session's events, ignored once that session was stopped. Called on the socket's and the speaker's threads. */
  private inner class Events(
    private val startGeneration: Int
  ) : LiveEvents {
    private val running
      get() = synchronized(lock) { this@VoiceSession.running.takeIf { generation == startGeneration } }

    override fun onConnection(connection: LiveConnection) {
      if (connection != LiveConnection.READY) {
        return
      }
      changeStatus { it.copy(state = VoiceState.LISTENING) }
      onEdt(::briefOnce)
    }

    /** Tells Gemini, quietly, which step is on screen when it first connects (a resumed one already knows). */
    private fun briefOnce() {
      val active = running ?: return
      if (active.isBriefed) {
        return
      }
      active.isBriefed = true
      VoiceBrief.stepShown(WalkthroughSession.get(project).current)?.let {
        active.client.send(LiveMessages.text(text = it, isTurnComplete = false))
      }
    }

    override fun onEvent(event: ServerEvent) {
      val active = running ?: return
      when (event) {
        is ServerEvent.Audio -> active.devices.speaker.play(event.bytes)
        ServerEvent.Interrupted -> active.devices.speaker.flush()
        is ServerEvent.UserText -> caption(speaker = Speaker.USER, text = event.text)
        is ServerEvent.ModelText -> caption(speaker = Speaker.GEMINI, text = event.text)
        ServerEvent.TurnComplete -> turnComplete(active)
        is ServerEvent.ToolCall -> onEdt { active.client.send(active.commands.respond(event.calls)) }
        is ServerEvent.ToolCallCancellation -> LOG.info("Gemini cancelled tool calls ${event.ids.map { it.value }}")
        else -> Unit
      }
    }

    fun onSpeaking(isSpeaking: Boolean) {
      val state =
        if (isSpeaking) {
          VoiceState.SPEAKING
        } else {
          VoiceState.LISTENING
        }
      changeStatus { it.copy(state = state) }
      val isGoodbyeDone = !isSpeaking && running?.isEnding == true
      if (isGoodbyeDone) {
        onEdt(::stop)
      }
    }

    private fun caption(
      speaker: Speaker,
      text: String
    ) = changeStatus { it.copy(captions = Captions.append(captions = it.captions, speaker = speaker, text = text)) }

    private fun turnComplete(active: Running) {
      changeStatus { it.copy(captions = Captions.close(it.captions)) }
      val isGoodbyeDone = active.isEnding && !active.devices.speaker.isSpeaking
      if (isGoodbyeDone) {
        onEdt(::stop)
      }
    }

    override fun onClosed(closure: LiveClosure) {
      val hint =
        if (closure.isSetupRejected) {
          " (check the API key, and the model name in Settings | Tools | Code Walkthrough)"
        } else {
          ""
        }
      fail(startGeneration = startGeneration, reason = "${closure.reason}$hint")
    }

    private fun changeStatus(change: (VoiceStatus) -> VoiceStatus) {
      synchronized(lock) {
        if (generation != startGeneration) {
          return
        }
        status = change(status)
      }
      publish()
    }

    private fun onEdt(action: () -> Unit) = ApplicationManager.getApplication().invokeLater(action, project.disposed)
  }

  override fun dispose() {
    synchronized(lock) {
      generation++
      running.also { running = null }
    }?.close()
  }

  companion object {
    private val LOG = logger<VoiceSession>()
    private const val MISSING_KEY =
      "No Gemini API key. Add one in Settings | Tools | Code Walkthrough, or set ${GeminiKeyStore.ENVIRONMENT_VARIABLE}"

    fun get(project: Project) = project.service<VoiceSession>()
  }
}
