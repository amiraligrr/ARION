plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val sampleApiKey = (project.findProperty("arion.sampleApiKey") as String?)
    ?: "arion_pk_REPLACE_WITH_YOUR_PUBLIC_KEY"
val rootBaseUrl = (rootProject.findProperty("arion.defaultBaseUrl") as String?)
    ?: "https://arion.amiraligrr.ir/api/v1"
val sampleBaseUrl = (project.findProperty("arion.sampleBaseUrl") as String?) ?: rootBaseUrl

android {
    namespace = "com.amiraligrr.arion.sample"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.amiraligrr.arion.sample"
        minSdk = 24
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "ARION_API_KEY", "\"$sampleApiKey\"")
        buildConfigField("String", "ARION_BASE_URL", "\"$sampleBaseUrl\"")
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation(project(":arion-sdk"))
}
