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
        statusName(client().checkStatus())
      } catch (e: Throwable) {
        "unavailable"
      }
    }

    // Downloads the model if Android doesn't have it yet; returns the status afterwards.
    AsyncFunction("download") Coroutine { ->
      var failure: String? = null
      try {
        client().download().collect { s ->
          if (s is DownloadStatus.DownloadFailed) failure = s.e.message ?: "download failed"
        }
      } catch (e: Throwable) {
        failure = e.message ?: "download failed"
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
