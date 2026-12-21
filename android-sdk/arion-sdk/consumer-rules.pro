# ARION SDK consumer rules — no reflection is used; keep public API entry points.
-keep class com.amiraligrr.arion.ARION { public *; }
-keep class com.amiraligrr.arion.branding.ARIONBrandingView { public <init>(...); }
-keep class com.amiraligrr.arion.ArionApp { *; }
-keep class com.amiraligrr.arion.ArionAd { *; }
