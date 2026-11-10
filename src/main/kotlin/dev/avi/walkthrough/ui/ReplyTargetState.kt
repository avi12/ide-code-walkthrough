package dev.avi.walkthrough.ui

import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service
import com.intellij.openapi.project.Project
import com.intellij.util.messages.Topic
import dev.avi.walkthrough.ReplyTarget
import dev.avi.walkthrough.SessionListener
import dev.avi.walkthrough.SessionSnapshot
import dev.avi.walkthrough.Settings
import dev.avi.walkthrough.voice.VoiceListener

internal fun interface ReplyTargetListener {
  fun changed(target: ReplyTarget)

  companion object {
    @Topic.ProjectLevel
    val TOPIC = Topic.create("Code walkthrough reply target", ReplyTargetListener::class.java)
  }
}

/** Published after the settings are applied, so open pages pick up mic, narration and PADE options. */
internal fun interface SettingsChangeListener {
  fun changed()

  companion object {
    @Topic.AppLevel
    val TOPIC = Topic.create("Code walkthrough settings", SettingsChangeListener::class.java)

    fun publish() =
      ApplicationManager
        .getApplication()
        .messageBus
        .syncPublisher(TOPIC)
        .changed()
  }
}

/** Everything a page's view is computed from: the session, the reply target, the voice conversation and the settings. */
internal object ViewChanges {
  fun subscribe(
    project: Project,
    parent: Disposable,
    onChange: () -> Unit
  ) {
    val connection = project.messageBus.connect(parent)
    connection.subscribe(SessionListener.TOPIC, SessionListener { onChange() })
    connection.subscribe(ReplyTargetListener.TOPIC, ReplyTargetListener { onChange() })
    connection.subscribe(VoiceListener.TOPIC, VoiceListener { onChange() })
    ApplicationManager
      .getApplication()
      .messageBus
      .connect(parent)
      .subscribe(SettingsChangeListener.TOPIC, SettingsChangeListener { onChange() })
  }
}

/** The one place the Chat / PADE choice lives, shared by the chat page and the step explanation. */
@Service(Service.Level.PROJECT)
internal class ReplyTargetState(
  private val project: Project
) {
  @Volatile
  var chosen: ReplyTarget = ReplyTarget.CHAT
    set(value) {
      field = value
      project.messageBus.syncPublisher(ReplyTargetListener.TOPIC).changed(value)
    }

  fun routing(snapshot: SessionSnapshot) =
    ReplyRouting.of(snapshot = snapshot, chosen = chosen, isPadeReplyEnabled = Settings.get().isPadeReplyEnabled)

  companion object {
    fun get(project: Project) = project.service<ReplyTargetState>()
  }
}
