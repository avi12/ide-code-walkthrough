package dev.avi.walkthrough.model

/** The common parts of a system, which a step's area is inferred from when the agent names none. */
internal enum class Area(
  val id: String,
  val label: String
) {
  FRONTEND("frontend", "Frontend"),
  BACKEND("backend", "Backend"),
  SHARED("shared", "Shared"),
  DATA("data", "Data"),
  INFRA("infra", "Infra"),
  TOOLING("tooling", "Tooling");

  companion object {
    fun byId(id: String?) = entries.firstOrNull { it.id == id?.trim()?.lowercase() }

    private val FRONTEND_SEGMENTS = setOf("frontend", "front", "client", "web", "ui", "views", "components", "pages")
    private val BACKEND_SEGMENTS = setOf("backend", "back", "server", "api", "services", "controllers", "routes")
    private val SHARED_SEGMENTS = setOf("shared", "common", "core", "lib", "libs", "packages", "model", "models")
    private val DATA_SEGMENTS = setOf("db", "database", "migrations", "schema", "prisma", "sql")
    private val INFRA_SEGMENTS = setOf("infra", "deploy", "docker", "k8s", "terraform", ".github", "ci")
    private val TOOLING_SEGMENTS = setOf("scripts", "tools", "build", "gradle", "config")
    private val FRONTEND_EXTENSIONS = setOf("svelte", "vue", "tsx", "jsx", "css", "scss", "html", "astro")

    /** The area the path's folders and extension suggest; null when nothing does. */
    fun infer(file: ProjectPath): Area? {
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
          null
        }
      return byFolder ?: fallback
    }
  }
}

/**
 * Where a step sits, in a few words: "Frontend" and "Backend", or a project's own parts such as "Content script" or
 * "Main world". The agent names it; the common ones colour themselves, the rest get a colour from their text.
 */
@JvmInline
internal value class AreaName(
  val value: String
) {
  init {
    require(value.isNotBlank()) { "An area name cannot be blank" }
  }

  /** The common area this names, for its colour; null for a project's own part. */
  val known get() = Area.entries.firstOrNull { it.label.equals(value, ignoreCase = true) }

  companion object {
    private const val MAX_LENGTH = 24

    fun ofOrNull(text: String?) =
      text
        ?.trim()
        ?.take(MAX_LENGTH)
        ?.takeIf { it.isNotEmpty() }
        ?.let(::AreaName)

    private val ROOT_FOLDERS = setOf("src", "source", "main", "kotlin", "java", "app", "lib", "libs")

    /** A common area by the path, else the folder the file lives under (past `src` and the like), else nothing. */
    fun inferred(file: ProjectPath): AreaName? {
      val common = Area.infer(file)?.let { AreaName(it.label) }
      return common ?: folderOf(file)
    }

    private fun folderOf(file: ProjectPath): AreaName? {
      val folders = file.value.split('/').dropLast(1)
      val folder = folders.firstOrNull { it.lowercase() !in ROOT_FOLDERS } ?: folders.lastOrNull()
      val words = folder?.substringBefore('.')?.replace('-', ' ')?.replace('_', ' ')
      return ofOrNull(words?.replaceFirstChar { it.uppercase() })
    }
  }
}
