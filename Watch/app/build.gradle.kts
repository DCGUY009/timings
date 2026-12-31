import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

/** KEY=value files; missing files are simply empty. */
fun settingsIn(path: String): Properties = Properties().apply {
    val text = providers.fileContents(rootProject.layout.projectDirectory.file(path)).asText.orNull ?: return@apply
    load(text.replace("\"", "").reader())
}

val local = settingsIn("local.properties")
val website = settingsIn("../Frontend/.env.local")
/** The Play Store upload key; not in git. See README. */
val upload = settingsIn("keystore.properties")

/** An environment variable, then Watch/local.properties, then the website's own settings. */
fun setting(name: String, vararg websiteNames: String, default: String = ""): String =
    providers.environmentVariable(name).orNull
        ?: local.getProperty(name)
        ?: websiteNames.firstNotNullOfOrNull { website.getProperty(it) }
        ?: default

fun quoted(value: String) = "\"" + value.trim().trimEnd('/') + "\""

android {
    namespace = "online.timings.watch"
    compileSdk = 37

    defaultConfig {
        applicationId = "online.timings.watch"
        minSdk = 30 // Wear OS 3, the first version on Galaxy watches (Watch4)
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"

        // Both Supabase values are the public ones the website already ships.
        buildConfigField("String", "SUPABASE_URL", quoted(setting("SUPABASE_URL", "VITE_SUPABASE_URL")))
        buildConfigField("String", "SUPABASE_KEY", quoted(setting("SUPABASE_ANON_KEY", "VITE_SUPABASE_ANON_KEY", "VITE_SUPABASE_PUBLISHABLE_KEY")))
        // Not taken from the website's settings: there it usually points at localhost.
        buildConfigField("String", "API_URL", quoted(setting("TIMINGS_API_URL", default = "https://api.timings.online")))
    }

    signingConfigs {
        upload.getProperty("storeFile")?.let { path ->
            create("upload") {
                storeFile = file(path)
                storePassword = upload.getProperty("password")
                keyAlias = "upload"
                keyPassword = upload.getProperty("password")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            // Without the upload key, the debug key: enough to install on your own watch.
            signingConfig = signingConfigs.findByName("upload") ?: signingConfigs.getByName("debug")
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    val wearCompose = "1.7.2"
    implementation("androidx.wear.compose:compose-material3:$wearCompose")
    implementation("androidx.wear.compose:compose-foundation:$wearCompose")
    implementation("androidx.wear.compose:compose-navigation:$wearCompose")
    implementation("androidx.activity:activity-compose:1.13.1")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.11.1")
    implementation("androidx.core:core-ktx:1.19.1")
    implementation("androidx.core:core-splashscreen:1.2.0")
    implementation("androidx.wear:wear:1.4.0") // ambient mode
    implementation("androidx.wear:wear-ongoing:1.1.1")
    implementation("androidx.work:work-runtime:2.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.13.0")

    testImplementation("junit:junit:4.13.2")
}
