package com.amiraligrr.arion.sample

import android.app.Application
import com.amiraligrr.arion.ARION
import com.amiraligrr.arion.ARIONConfig

class SampleApp : Application() {
    override fun onCreate() {
        super.onCreate()
        // Public client key only — never place owner/admin credentials in an Android app.
        ARION.initialize(
            context = this,
            apiKey = BuildConfig.ARION_API_KEY,
            config = ARIONConfig(
                baseUrl = BuildConfig.ARION_BASE_URL,
                debugLogging = BuildConfig.DEBUG,
            ),
        )
    }
}
