import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// CI sets GITHUB_RUN_NUMBER so every build installs over the previous one.
val buildNumber = System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull() ?: 1

// In-app updates (see Updater.kt). Bump nativeApi when the web pages start needing
// something new from the Android side (a new bridge method etc.), so older app builds
// keep their content until they install the new APK.
val nativeApi = 1
// Fingerprint of the Android sources: an APK update is offered only when this changes.
val nativeHash = System.getenv("JOS_NATIVE_HASH") ?: "dev"
val updateRepo = System.getenv("GITHUB_REPOSITORY") ?: "Kewnric/ML"

android {
    namespace = "com.jungleros.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.jungleros.app"
        minSdk = 26
        targetSdk = 35
        versionCode = buildNumber
        versionName = "1.0.$buildNumber"

        buildConfigField("int", "NATIVE_API", "$nativeApi")
        buildConfigField("String", "NATIVE_HASH", "\"$nativeHash\"")
        buildConfigField(
            "String", "UPDATE_BASE",
            "\"https://github.com/$updateRepo/releases/download/android-latest/\"",
        )
    }

    buildFeatures {
        buildConfig = true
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
}
