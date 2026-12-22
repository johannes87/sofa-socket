buildscript {
    dependencies {
        // Kotlin support is built into the Android Gradle plugin; this only picks the version
        classpath(libs.kotlin.gradle.plugin)
    }
}

plugins {
    alias(libs.plugins.android.application) apply false
}
