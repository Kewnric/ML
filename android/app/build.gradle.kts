import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// CI sets GITHUB_RUN_NUMBER so every build installs over the previous one.
val buildNumber = System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull() ?: 1

android {
    namespace = "com.jungleros.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.jungleros.app"
        minSdk = 26
        targetSdk = 35
        versionCode = buildNumber
        versionName = "1.0.$buildNumber"
        ndk {
            // Phones only: keeps the ML Kit native libraries small.
            abiFilters += listOf("arm64-v8a", "armeabi-v7a")
        }
    }

    // A fixed key so new builds install as updates and keep your matchup data.
    // (Uninstalling the app wipes its data, so export a backup first if you ever must.)
    signingConfigs {
        create("jungleros") {
            storeFile = file("jungleros.keystore")
            storePassword = "jungleros"
            keyAlias = "jungleros"
            keyPassword = "jungleros"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("jungleros")
        }
        debug {
            signingConfig = signingConfigs.getByName("jungleros")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
    // On-device text recognition with the model bundled in the APK (no Play Services download, works offline).
    implementation("com.google.mlkit:text-recognition:16.0.1")
}
