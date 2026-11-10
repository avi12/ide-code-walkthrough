package dev.avi.walkthrough.pade

/** Which processes are PADE's, read from their executable names. */
internal object PadeProcesses {
  private const val MAXIMUM_ANCESTORS = 16

  fun isPadeRunning(): Boolean = ProcessHandle.allProcesses().anyMatch { isPade(it, whenHidden = false) }

  /**
   * Whether the PADE that wrote a discovery file still runs. A live process whose image is hidden from us (another
   * integrity level) cannot be ruled out, so it counts; a reused pid running anything else does not.
   */
  fun isPadeAlive(processId: Long): Boolean =
    ProcessHandle.of(processId).map { it.isAlive && isPade(it, whenHidden = true) }.orElse(false)

  /** Whether a PADE executable is among this process's live ancestors (JetBrains launchers usually break the chain). */
  fun hasPadeAncestor(): Boolean =
    generateSequence(ProcessHandle.current().parent().orElse(null)) { it.parent().orElse(null) }
      .take(MAXIMUM_ANCESTORS)
      .any { isPade(it, whenHidden = false) }

  private fun isPade(
    process: ProcessHandle,
    whenHidden: Boolean
  ): Boolean =
    process
      .info()
      .command()
      .map { PadePaths.isPadeExecutable(it.substringAfterLast('\\').substringAfterLast('/')) }
      .orElse(whenHidden)
}
