# Java Examples

The ARION SDK is written in Kotlin with `@JvmStatic` entry points and Java-friendly callbacks (`ArionCallback<T>`). Add the dependency exactly as for Kotlin (`com.amiraligrr.arion:arion-sdk:1.0.0`). The SDK's own manifest merges `INTERNET` and `ACCESS_NETWORK_STATE`.

## Initialization (`Application`)

```java
import android.app.Application;
import com.amiraligrr.arion.ARION;
import com.amiraligrr.arion.ARIONConfig;

public class MyApp extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        ARION.initialize(
            this,
            "arion_pk_…", // public client key only
            new ARIONConfig("https://<arion-host>/api/v1", BuildConfig.DEBUG)
        );
    }
}
```

Register `android:name=".MyApp"` in `AndroidManifest.xml`.

## Events & identity

```java
import java.util.HashMap;
import java.util.Map;

Map<String, Object> props = new HashMap<>();
props.put("screen", "home");
ARION.track("screen_view", props);
ARION.track("feature_used", Collections.singletonMap("feature", "wheel"));
ARION.identify("user-12345");
ARION.flush();

boolean maintenance = ARION.getConfig().getBool("maintenance_mode", false);
int interval = ARION.getConfig().getInt("refresh_interval_seconds", 900);
String message = ARION.getConfig().getString("maintenance_message", "We'll be back shortly.");
```

## Dynamic records

```java
Map<String, Object> data = new HashMap<>();
data.put("user_id", "user-12345");
data.put("wheel_id", 7);
data.put("reward", "gem");
data.put("reward_value", 12.5);

ARION.record("wheel_spin", data, new ArionCallback<Long>() {
    @Override public void onSuccess(Long id) { Log.d("ARION", "record id=" + id); }
    @Override public void onError(ArionException error) { Log.w("ARION", error.getMessage()); }
});
```

(Kotlin-compatible Java users can also call the 2-argument `ARION.record("wheel_spin", data)`.)

## Remote Config

```java
ARION.getConfig().refresh(new ArionCallback<Unit>() {
    @Override public void onSuccess(Unit value) { updateUiFromConfig(); }
    @Override public void onError(ArionException error) { /* cached config still valid */ }
});

@SuppressWarnings("unchecked")
Map<String, Object> placements = ARION.getConfig().getMap("ad_placements");
boolean useArion = placements != null && "arion".equals(placements.get("home_native"));
```

## Our Apps catalog

```java
ARION.getApps().getAll(new ArionCallback<List<ArionApp>>() {
    @Override public void onSuccess(List<ArionApp> apps) {
        for (ArionApp app : apps) {
            Log.d("ARION", app.getName() + " v" + app.getCurrentVersion() + " -> " + app.primaryUrl());
        }
    }
    @Override public void onError(ArionException error) {
        List<ArionApp> cached = ARION.getApps().cached(); // offline fallback
    }
});
```

## Internal ads (independent from Tapsell)

```java
ARION.getAds().load("home_native", new ArionCallback<List<ArionAd>>() {
    @Override public void onSuccess(List<ArionAd> ads) {
        if (ads.isEmpty()) return; // continue normally
        ArionAd ad = ads.get(0);
        titleView.setText(ad.getTitle());
        ad.recordImpression(new ArionCallback<Integer>() {
            @Override public void onSuccess(Integer id) {}
            @Override public void onError(ArionException error) {}
        });
        clickButton.setOnClickListener(v -> {
            ad.recordClick();
            String url = ad.openUrl();
            if (url != null) startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        });
    }
    @Override public void onError(ArionException error) {
        // ARION ads unavailable: never block the app or any reward logic
    }
});
```

Never simulate Tapsell rewarded videos or reward confirmations. Placements routed to `tapsell` stay in the Tapsell SDK.

## Error reports

```java
try {
    riskyOperation();
} catch (Throwable t) {
    Map<String, Object> ctx = new HashMap<>();
    ctx.put("screen", "checkout");
    ARION.reportError(t, ctx);
}
```

## Branding view

XML:

```xml
<com.amiraligrr.arion.branding.ARIONBrandingView
    android:layout_width="match_parent"
    android:layout_height="wrap_content"
    app:arionBrandingVariant="full"
    app:arionBrandingTheme="auto" />
```

Programmatic:

```java
ARIONBrandingView branding = new ARIONBrandingView(this);
branding.setVariant(ARIONBrandingView.Variant.FULL);
branding.setBrandingTheme(ARIONBrandingView.Theme.AUTO);
branding.applyRemoteConfig();
aboutContainer.addView(branding);
```

## Notes

- Callbacks are delivered on the Android main thread, so updating views directly is safe.
- `ARION.getConfig()` returns `ArionConfigStore`; `ARION.getApps()` returns `ArionApps`; `ARION.getAds()` returns `ArionAds`.
- All methods are safe when ARION is offline or not initialized (no exceptions thrown into host code).
