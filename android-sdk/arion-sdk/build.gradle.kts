plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
    id("maven-publish")
}

val sdkVersionName = "1.0.0"
val defaultBaseUrl = (project.findProperty("arion.defaultBaseUrl") as String?)
    ?: "https://arion.amiraligrr.ir/api/v1"

android {
    namespace = "com.amiraligrr.arion"
    compileSdk = 36

    defaultConfig {
        minSdk = 24
        consumerProguardFiles("consumer-rules.pro")
        buildConfigField("String", "ARION_DEFAULT_BASE_URL", "\"$defaultBaseUrl\"")
        buildConfigField("String", "ARION_SDK_VERSION", "\"$sdkVersionName\"")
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

    testOptions {
        unitTests.isReturnDefaultValues = true
    }
}

dependencies {
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}

afterEvaluate {
    publishing {
        publications {
            create<MavenPublication>("release") {
                groupId = "com.amiraligrr.arion"
                artifactId = "arion-sdk"
                version = sdkVersionName
                from(components["release"])
            }
        }
    }
}
