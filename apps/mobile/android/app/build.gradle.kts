import java.util.Properties

plugins {
  id("com.android.application")
  // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
  id("dev.flutter.flutter-gradle-plugin")
}

// Without key.properties (CI, fresh clone), release builds use the debug key
// and must not be distributed.
val keyProperties = Properties()
val keyPropertiesFile = rootProject.file("key.properties")
val hasReleaseKey = keyPropertiesFile.exists()
if (hasReleaseKey) {
  keyPropertiesFile.inputStream().use { keyProperties.load(it) }
}

android {
  namespace = "com.darcode.irodori"
  compileSdk = flutter.compileSdkVersion
  ndkVersion = flutter.ndkVersion

  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }

  defaultConfig {
    applicationId = "com.darcode.irodori"
    minSdk = flutter.minSdkVersion
    targetSdk = flutter.targetSdkVersion
    versionCode = flutter.versionCode
    versionName = flutter.versionName
  }

  signingConfigs {
    if (hasReleaseKey) {
      create("release") {
        keyAlias = keyProperties.getProperty("keyAlias")
        keyPassword = keyProperties.getProperty("keyPassword")
        storeFile = file(keyProperties.getProperty("storeFile"))
        storePassword = keyProperties.getProperty("storePassword")
      }
    }
  }

  buildTypes {
    release {
      signingConfig = signingConfigs.getByName(if (hasReleaseKey) "release" else "debug")
    }
  }
}

kotlin {
  compilerOptions {
    jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
  }
}

flutter {
  source = "../.."
}
