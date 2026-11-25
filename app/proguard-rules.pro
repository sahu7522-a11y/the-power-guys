# Add project specific ProGuard rules here.
-keepclassmembers class com.thepowerguys.app.MainActivity$AndroidBridge {
    @android.webkit.JavascriptInterface <methods>;
}
