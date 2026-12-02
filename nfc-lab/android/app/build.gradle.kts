plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }
android {
    namespace = "pe.sire.nfclab"
    compileSdk = 35
    defaultConfig {
        applicationId = "pe.sire.nfclab"
        minSdk = 23
        targetSdk = 35
        versionCode = 6
        versionName = "0.6-navigation-fix"
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
}
dependencies { testImplementation("junit:junit:4.13.2") }
tasks.withType<Test>().configureEach {
    minHeapSize = "16m"
    maxHeapSize = "64m"
    maxParallelForks = 1
    jvmArgs("-XX:+UseSerialGC", "-XX:ActiveProcessorCount=1")
}
