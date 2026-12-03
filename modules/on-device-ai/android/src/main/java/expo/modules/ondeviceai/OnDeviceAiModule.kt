package expo.modules.ondeviceai

import com.google.mlkit.genai.common.DownloadStatus
import com.google.mlkit.genai.common.FeatureStatus
import com.google.mlkit.genai.prompt.Generation
import com.google.mlkit.genai.prompt.GenerativeModel
import com.google.mlkit.genai.prompt.TextPart
import com.google.mlkit.genai.prompt.generateContentRequest
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The phone's built-in AI (Gemini Nano), used free and offline for the "Ask" screen and the
 * taste-profile review. Phones without it report "unavailable" and the app uses its own reader.
 */
class OnDeviceAiModule : Module() {
  private var model: GenerativeModel? = null

  private fun client(): GenerativeModel = model ?: Generation.getClient().also { model = it }

  /** Why the last status check said "unavailable" (for the AI Assistant card). */
  private var lastError: String? = null

  private fun aicoreVersion(): String = try {
    val pm = appContext.reactContext?.packageManager
    pm?.getPackageInfo("com.google.android.aicore", 0)?.versionName ?: "unknown"
  } catch (e: Throwable) {
    "not installed"
  }

  /** Error text with where it happened (the first app/library frames), for the AI Assistant card. */
  private fun describe(e: Throwable): String {
    var text = "${e.javaClass.simpleName}: ${e.message ?: "no message"}"
    val at = e.stackTrace.take(3).joinToString(" < ") { "${it.className.substringAfterLast('.')}.${it.methodName}:${it.lineNumber}" }
    if (at.isNotEmpty()) text += " at $at"
    var cause = e.cause
    var depth = 0
    while (cause != null && depth < 3) {
      text += " / caused by ${cause.javaClass.simpleName}: ${cause.message ?: "no message"}"
      cause = cause.cause
      depth++
    }
    return text
  }

  private fun statusName(s: Int): String = when (s) {
    FeatureStatus.AVAILABLE -> "available"
    FeatureStatus.DOWNLOADABLE -> "downloadable"
    FeatureStatus.DOWNLOADING -> "downloading"
    else -> "unavailable"
  }

  override fun definition() = ModuleDefinition {
    Name("OnDeviceAi")

    // "available", "downloadable", "downloading" or "unavailable".
    AsyncFunction("status") Coroutine { ->
      try {
        val code = client().checkStatus()
        lastError = if (code == FeatureStatus.UNAVAILABLE) "the phone reported the feature as unavailable (code 0)" else null
        statusName(code)
      } catch (e: Throwable) {
        lastError = describe(e)
        "unavailable"
      }
    }

    // Details for the AI Assistant card: the raw answer from the phone, the error and AICore's version.
    AsyncFunction("details") Coroutine { ->
      var code = -1
      var error: String? = null
      try {
        code = client().checkStatus()
      } catch (e: Throwable) {
        error = describe(e)
      }
      if (error != null) lastError = error
      mapOf(
        "status" to if (code >= 0) statusName(code) else "unavailable",
        "code" to code,
        "error" to (error ?: lastError?.takeIf { code == FeatureStatus.UNAVAILABLE }),
        "aicore" to aicoreVersion(),
        "device" to "${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL}, Android ${android.os.Build.VERSION.RELEASE} (SDK ${android.os.Build.VERSION.SDK_INT})",
      )
    }

    // Downloads the model if Android doesn't have it yet; returns the status afterwards.
    AsyncFunction("download") Coroutine { ->
      var failure: String? = null
      try {
        client().download().collect { s ->
          if (s is DownloadStatus.DownloadFailed) failure = s.e.message ?: "download failed"
        }
      } catch (e: Throwable) {
        failure = describe(e)
      }
      if (failure != null) "failed: $failure" else statusName(client().checkStatus())
    }

    AsyncFunction("generate") Coroutine { prompt: String, temp: Double, maxTokens: Int ->
      val request = generateContentRequest(TextPart(prompt)) {
        temperature = temp.toFloat()
        maxOutputTokens = maxTokens
      }
      client().generateContent(request).candidates.firstOrNull()?.text ?: ""
    }

    OnDestroy {
      try {
        model?.close()
      } catch (e: Throwable) {
        // Already closed.
      }
      model = null
    }
  }
}
