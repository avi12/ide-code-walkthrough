package dev.avi.walkthrough.model

/** Which part of the system a walkthrough step is in, so a walkthrough reads front to back. */
internal enum class Area(
  val id: String,
  val label: String
) {
  FRONTEND("frontend", "Frontend"),
  BACKEND("backend", "Backend"),
  SHARED("shared", "Shared"),
  DATA("data", "Data"),
  INFRA("infra", "Infra"),
  TOOLING("tooling", "Tooling"),
  OTHER("other", "Other");

  companion object {
    fun byId(id: String?) = entries.firstOrNull { it.id == id?.trim()?.lowercase() }

    private val FRONTEND_SEGMENTS = setOf("frontend", "front", "client", "web", "ui", "views", "components", "pages")
    private val BACKEND_SEGMENTS = setOf("backend", "back", "server", "api", "services", "controllers", "routes")
    private val SHARED_SEGMENTS = setOf("shared", "common", "core", "lib", "libs", "packages", "model", "models")
    private val DATA_SEGMENTS = setOf("db", "database", "migrations", "schema", "prisma", "sql")
    private val INFRA_SEGMENTS = setOf("infra", "deploy", "docker", "k8s", "terraform", ".github", "ci")
    private val TOOLING_SEGMENTS = setOf("scripts", "tools", "build", "gradle", "config")
    private val FRONTEND_EXTENSIONS = setOf("svelte", "vue", "tsx", "jsx", "css", "scss", "html", "astro")

    /** The area the path's folders and extension suggest; [OTHER] when nothing does. Used when the agent names none. */
    fun infer(file: ProjectPath): Area {
      val segments = file.value.lowercase().split('/')
      val folders = segments.dropLast(1).toSet()
      val extension = segments.last().substringAfterLast('.', "")
      val ordered =
        listOf(
          INFRA to INFRA_SEGMENTS,
          DATA to DATA_SEGMENTS,
          FRONTEND to FRONTEND_SEGMENTS,
          BACKEND to BACKEND_SEGMENTS,
          TOOLING to TOOLING_SEGMENTS,
          SHARED to SHARED_SEGMENTS
        )
      val byFolder = ordered.firstOrNull { (_, names) -> folders.any { it in names } }?.first
      val isMarkup = extension in FRONTEND_EXTENSIONS
      val fallback =
        if (isMarkup) {
          FRONTEND
        } else {
          OTHER
        }
      return byFolder ?: fallback
    }
  }
}
