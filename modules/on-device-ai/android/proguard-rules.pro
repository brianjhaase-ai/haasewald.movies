# Keep Google's on-device AI client and its AICore connection intact in release builds.
-keep class com.google.mlkit.genai.** { *; }
-keep class com.google.android.apps.aicore.** { *; }
-keep class com.google.ai.edge.aicore.** { *; }

# ML Kit finds its parts through class names written in the app's manifest (meta-data
# "com.google.firebase.components:..."). Without these rules the release build renames
# CommonComponentRegistrar, ML Kit's shared settings are never set up, and every AI call
# fails with a NullPointerException (seen on a Pixel 11 Pro XL in 0.1.26 and 0.1.27).
-keep class com.google.mlkit.common.internal.CommonComponentRegistrar { *; }
-keep class com.google.mlkit.common.internal.MlKitComponentDiscoveryService { *; }
-keep class * implements com.google.firebase.components.ComponentRegistrar { <init>(); *; }
-keep class com.google.mlkit.common.sdkinternal.** { *; }

-dontwarn com.google.mlkit.genai.**
-dontwarn kotlin.**
-dontwarn kotlinx.**
-dontwarn org.reactivestreams.**
