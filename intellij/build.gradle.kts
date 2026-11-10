import org.jetbrains.intellij.platform.gradle.TestFrameworkType

plugins {
  kotlin("jvm") version "2.4.21"
  id("org.jetbrains.intellij.platform") version "2.20.0"
  id("org.jlleitschuh.gradle.ktlint") version "14.2.0"
  id("io.gitlab.arturbosch.detekt") version "1.23.8"
}

group = "dev.avi.walkthrough"
version = providers.gradleProperty("pluginVersion").get()

val defaultIdeHome = providers.environmentVariable("LOCALAPPDATA").map { "$it/Programs/WebStorm" }
val ideHome =
  providers
    .gradleProperty("ideHome")
    .orElse(providers.environmentVariable("IDE_HOME"))
    .orElse(defaultIdeHome)

repositories {
  mavenCentral()
  intellijPlatform {
    defaultRepositories()
  }
}

dependencies {
  intellijPlatform {
    local(ideHome.get())
    bundledPlugin("com.intellij.modules.jcef")
    testFramework(TestFrameworkType.Platform)
  }
  // Packaged with its own Jackson 2 and slf4j: the IDE's copies are platform modules a plugin cannot compile against.
  implementation("com.networknt:json-schema-validator:2.0.1")
  testImplementation(platform("org.junit:junit-bom:5.13.4"))
  testImplementation("org.junit.jupiter:junit-jupiter")
  testImplementation("junit:junit:4.13.2")
  testRuntimeOnly("org.junit.vintage:junit-vintage-engine")
  testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

// The JSON schemas are shared with the VS Code side, so they live in ../shared
sourceSets.main {
  resources.srcDir("../shared/resources")
}

kotlin {
  jvmToolchain(24)
  compilerOptions {
    jvmDefault.set(org.jetbrains.kotlin.gradle.dsl.JvmDefaultMode.NO_COMPATIBILITY)
  }
}

intellijPlatform {
  pluginConfiguration {
    name = "Code Walkthrough"
    ideaVersion {
      sinceBuild = "262"
      untilBuild = provider { null }
    }
  }
  buildSearchableOptions = false
  pluginVerification {
    ides {
      local(ideHome.get())
    }
  }
}

tasks.test {
  useJUnitPlatform()
}

ktlint {
  version.set("1.8.0")
  ignoreFailures.set(false)
  reporters {
    reporter(org.jlleitschuh.gradle.ktlint.reporter.ReporterType.PLAIN)
  }
}

detekt {
  buildUponDefaultConfig = true
  config.setFrom(files("$projectDir/config/detekt/detekt.yml"))
  autoCorrect = false
}

tasks.withType<io.gitlab.arturbosch.detekt.Detekt>().configureEach {
  jvmTarget = "21"
}

tasks.register("ktLint") {
  group = "verification"
  description = "Run ktlint + detekt (Kotlin lint)."
  dependsOn("ktlintCheck", "detekt")
}

tasks.register("ktLintFix") {
  group = "verification"
  description = "Auto-fix ktlint formatting, then run detekt."
  dependsOn("ktlintFormat", "detekt")
}
