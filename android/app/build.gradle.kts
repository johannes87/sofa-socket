plugins {
    alias(libs.plugins.android.application)
}

android {
    namespace = "io.github.johannes87.websocketremoteforkodi"
    compileSdk = libs.versions.compileSdk.get().toInt()
    buildToolsVersion = libs.versions.buildTools.get()

    defaultConfig {
        applicationId = "io.github.johannes87.websocketremoteforkodi"
        minSdk = libs.versions.minSdk.get().toInt()
        targetSdk = libs.versions.targetSdk.get().toInt()
        versionCode = 1
        versionName = "1.0"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        buildConfig = true
    }

    lint {
        // New library versions are chosen by hand in gradle/libs.versions.toml
        disable += setOf("GradleDependency", "AndroidGradlePluginVersion", "NewerVersionAvailable")
        warningsAsErrors = true
    }
}

dependencies {
    implementation(libs.androidx.activity)
    implementation(libs.androidx.webkit)
}

// The page: "npm run build" writes it to dist/, the app shows it from its assets
val copyWebPage by tasks.registering(Sync::class) {
    description = "Copies the built page from dist/ into the app's assets."
    val dist = rootDir.resolve("../dist")
    val page = listOf(
        "remote.html",
        "remote.js",
        "remote.css",
        "LICENSE",
        "THIRD_PARTY_NOTICES.txt",
    ).map(dist::resolve)
    from(page)
    into(layout.projectDirectory.dir("src/main/assets/web"))
    doFirst {
        val missing = page.filterNot { it.exists() }
        check(missing.isEmpty()) { "Run \"npm run build\" first, missing: $missing" }
    }
}
tasks.named("preBuild") { dependsOn(copyWebPage) }
