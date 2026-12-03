# Keep Google's on-device AI client and its AICore connection intact in release builds.
-keep class com.google.mlkit.genai.** { *; }
-keep class com.google.android.apps.aicore.** { *; }
-keep class com.google.ai.edge.aicore.** { *; }
-dontwarn com.google.mlkit.genai.**
-keep class com.google.mlkit.genai.** { *; }
-dontwarn kotlin.**
-dontwarn kotlinx.**
-dontwarn org.reactivestreams.**
