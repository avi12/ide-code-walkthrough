package dev.avi.walkthrough.model

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

internal class AreaTest {
  private fun infer(path: String) = Area.infer(ProjectPath(path))

  @Test
  fun `the folders a file sits in say which part of the system it is`() {
    assertEquals(Area.FRONTEND, infer("apps/web/src/App.svelte"))
    assertEquals(Area.BACKEND, infer("backend/src/server.ts"))
    assertEquals(Area.BACKEND, infer("src/main/kotlin/api/Router.kt"))
    assertEquals(Area.DATA, infer("db/migrations/001.sql"))
    assertEquals(Area.INFRA, infer("deploy/Dockerfile"))
    assertEquals(Area.SHARED, infer("packages/shared/types.ts"))
    assertEquals(Area.OTHER, infer("README.md"))
  }

  @Test
  fun `a markup file with no telling folder is frontend, and the agent's own area wins when it names one`() {
    assertEquals(Area.FRONTEND, infer("src/Button.tsx"))
    assertEquals(Area.BACKEND, Area.byId(" Backend "))
    assertEquals(null, Area.byId("middle"))
  }
}
