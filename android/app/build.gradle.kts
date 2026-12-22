import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
}

// The release key is not in the repo: android/keystore.properties (git-ignored) says where it is.
// Without that file the release APK stays unsigned, which is what F-Droid needs.
val keystore = Properties().apply {
    val file = rootProject.file("keystore.properties")
    if (file.exists()) file.inputStream().use(::load)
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
        versionName = "1.0.0"
    }

    signingConfigs {
        if (!keystore.isEmpty) {
            create("release") {
                storeFile = file(keystore.getProperty("storeFile"))
                storePassword = keystore.getProperty("storePassword")
                keyAlias = keystore.getProperty("keyAlias")
                keyPassword = keystore.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.findByName("release")
        }
    }

    // A list of dependencies encrypted for Google Play; F-Droid rejects such unreadable data
    dependenciesInfo {
        includeInApk = false
        includeInBundle = false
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
