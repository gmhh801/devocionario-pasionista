# Reglas R8 / ProGuard para Devocionario Pasionista (Capacitor 7)

# Conservar núcleo de Capacitor, plugins oficiales y nuestro puente nativo
-keep class com.getcapacitor.** { *; }
-keep class com.capacitorjs.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.pasionistasreg.devocionario.** { *; }
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-dontwarn org.apache.cordova.**
