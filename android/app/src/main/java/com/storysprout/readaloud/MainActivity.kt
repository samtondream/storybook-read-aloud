package com.storysprout.readaloud

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.ProgressBar
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.util.Locale

class MainActivity : AppCompatActivity(), TextToSpeech.OnInitListener {

    private lateinit var webView: WebView
    private lateinit var loadingBar: ProgressBar
    private lateinit var assetLoader: WebViewAssetLoader

    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var speechRecognizer: SpeechRecognizer? = null
    private var pendingSpeechLang: String? = null
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private var lastInterimText: String = ""
    private var hasShownOfflineNotice = false

    private val prefs by lazy { getSharedPreferences("storysprout_prefs", MODE_PRIVATE) }

    private val micPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val lang = pendingSpeechLang
        pendingSpeechLang = null
        if (granted && lang != null) {
            startSpeechRecognizerOnMain(lang)
        } else if (!granted) {
            emitSpeechError("未授予麦克风权限，请在系统设置中允许录音，或使用“无麦克风练习”。")
            emitSpeechEnd()
        }
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = fileUploadCallback
        fileUploadCallback = null
        if (callback == null) return@registerForActivityResult

        val results: Array<Uri>? = if (result.resultCode == RESULT_OK) {
            val data = result.data
            when {
                data?.data != null -> arrayOf(data.data!!)
                data?.clipData != null -> {
                    val clip = data.clipData!!
                    Array(clip.itemCount) { i -> clip.getItemAt(i).uri }
                }
                else -> null
            }
        } else {
            null
        }
        callback.onReceiveValue(results)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        webView = findViewById(R.id.webView)
        loadingBar = findViewById(R.id.loadingBar)

        assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        tts = TextToSpeech(this, this)

        setupWebView()
        setupHeaderActions()
        setupBackNavigation()

        loadConfiguredEntry()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebView() {
        val settings: WebSettings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.allowFileAccess = true
        settings.allowContentAccess = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE

        webView.addJavascriptInterface(AndroidSpeechBridge(), "AndroidSpeech")
        webView.addJavascriptInterface(AndroidTTSBridge(), "AndroidTTS")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                loadingBar.visibility = View.GONE
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    val currentUrl = request.url?.toString() ?: ""
                    if (!currentUrl.startsWith(OFFLINE_ENTRY_URL) && !hasShownOfflineNotice) {
                        hasShownOfflineNotice = true
                        Toast.makeText(
                            this@MainActivity,
                            "云端服务器暂时无法连接，已自动切换到内置离线绘本模式。",
                            Toast.LENGTH_LONG
                        ).show()
                        webView.loadUrl(OFFLINE_ENTRY_URL)
                    }
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                if (newProgress in 1..99) {
                    loadingBar.visibility = View.VISIBLE
                    loadingBar.progress = newProgress
                } else {
                    loadingBar.visibility = View.GONE
                }
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                request ?: return
                runOnUiThread {
                    request.grant(request.resources)
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                fileUploadCallback?.onReceiveValue(null)
                fileUploadCallback = filePathCallback

                val intent = try {
                    fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                        type = "*/*"
                        addCategory(Intent.CATEGORY_OPENABLE)
                    }
                } catch (_: Exception) {
                    Intent(Intent.ACTION_GET_CONTENT).apply {
                        type = "*/*"
                        addCategory(Intent.CATEGORY_OPENABLE)
                    }
                }

                return try {
                    fileChooserLauncher.launch(intent)
                    true
                } catch (_: Exception) {
                    fileUploadCallback = null
                    Toast.makeText(this@MainActivity, "无法打开文件/相册选择器", Toast.LENGTH_SHORT).show()
                    false
                }
            }
        }
    }

    private fun setupHeaderActions() {
        findViewById<Button>(R.id.serverBtn).setOnClickListener {
            showServerConfigDialog()
        }
        findViewById<Button>(R.id.refreshBtn).setOnClickListener {
            hasShownOfflineNotice = false
            webView.reload()
        }
    }

    private fun setupBackNavigation() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
    }

    private fun currentServerUrl(): String {
        val saved = prefs.getString("server_url", null)?.trim().orEmpty()
        if (saved.isNotEmpty()) return saved
        return BuildConfig.DEFAULT_SERVER_URL.trim()
    }

    private fun loadConfiguredEntry() {
        hasShownOfflineNotice = false
        val server = currentServerUrl()
        if (server.startsWith("http://") || server.startsWith("https://")) {
            webView.loadUrl(server)
        } else {
            webView.loadUrl(OFFLINE_ENTRY_URL)
        }
    }

    private fun showServerConfigDialog() {
        val input = EditText(this).apply {
            hint = "留空则使用内置离线版；或填 https://xxx.onrender.com"
            setText(currentServerUrl())
            setPadding(48, 32, 48, 32)
        }

        AlertDialog.Builder(this)
            .setTitle("🌐 连接云端 AI / 神经网络发音服务")
            .setMessage("填入你的 Render 公网地址或局域网地址（例如 http://192.168.1.8:3456）即可使用 ElevenLabs V4 发音、世界大模型与照片画师。留空则使用 APK 内置离线版。")
            .setView(input)
            .setPositiveButton("保存并加载") { _, _ ->
                val url = input.text.toString().trim().trimEnd('/')
                prefs.edit().putString("server_url", url).apply()
                loadConfiguredEntry()
            }
            .setNeutralButton("切换离线版") { _, _ ->
                prefs.edit().putString("server_url", "").apply()
                loadConfiguredEntry()
            }
            .setNegativeButton("取消", null)
            .show()
    }

    override fun onInit(status: Int) {
        ttsReady = (status == TextToSpeech.SUCCESS)
    }

    private fun startSpeechRecognizerOnMain(lang: String) {
        runOnUiThread {
            if (!SpeechRecognizer.isRecognitionAvailable(this)) {
                emitSpeechError("当前安卓设备未提供系统语音识别服务，请使用“无麦克风练习”。")
                emitSpeechEnd()
                return@runOnUiThread
            }

            try {
                speechRecognizer?.destroy()
                lastInterimText = ""
                val recognizer = SpeechRecognizer.createSpeechRecognizer(this)
                speechRecognizer = recognizer

                recognizer.setRecognitionListener(object : RecognitionListener {
                    override fun onReadyForSpeech(params: Bundle?) {}
                    override fun onBeginningOfSpeech() {}
                    override fun onRmsChanged(rmsdB: Float) {}
                    override fun onBufferReceived(buffer: ByteArray?) {}
                    override fun onEndOfSpeech() {}

                    override fun onPartialResults(partialResults: Bundle?) {
                        val list = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        val partial = list?.firstOrNull()?.trim().orEmpty()
                        if (partial.isNotEmpty()) {
                            lastInterimText = partial
                            emitJsCallback("onInterim", partial)
                        }
                    }

                    override fun onResults(results: Bundle?) {
                        val list = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        val spoken = list?.firstOrNull()?.trim().orEmpty().ifEmpty { lastInterimText }
                        if (spoken.isNotEmpty()) {
                            emitJsCallback("onFinal", spoken)
                        } else {
                            emitSpeechError("没有检测到清晰英文语音，请重试。")
                        }
                        emitSpeechEnd()
                    }

                    override fun onError(error: Int) {
                        val msg = when (error) {
                            SpeechRecognizer.ERROR_AUDIO -> "录音设备异常，请重试。"
                            SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "缺少麦克风权限，请在设置中允许录音。"
                            SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "语音识别网络超时，请检查网络或使用无麦克风练习。"
                            SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "没有听清你的英文朗读，请靠近麦克风再试一次。"
                            else -> "语音识别遇到提示（错误码 $error），请重试。"
                        }
                        if (lastInterimText.isNotEmpty()) {
                            emitJsCallback("onFinal", lastInterimText)
                        } else {
                            emitSpeechError(msg)
                        }
                        emitSpeechEnd()
                    }

                    override fun onEvent(eventType: Int, params: Bundle?) {}
                })

                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
                    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                }
                recognizer.startListening(intent)
            } catch (e: Exception) {
                emitSpeechError("无法启动语音识别：${e.localizedMessage}")
                emitSpeechEnd()
            }
        }
    }

    private fun emitJsCallback(fnName: String, arg: String) {
        val quoted = JSONObject.quote(arg)
        runOnUiThread {
            webView.evaluateJavascript(
                "window.__androidSpeechCallbacks && window.__androidSpeechCallbacks.$fnName && window.__androidSpeechCallbacks.$fnName($quoted);",
                null
            )
        }
    }

    private fun emitSpeechError(msg: String) = emitJsCallback("onError", msg)

    private fun emitSpeechEnd() {
        runOnUiThread {
            webView.evaluateJavascript(
                "window.__androidSpeechCallbacks && window.__androidSpeechCallbacks.onEnd && window.__androidSpeechCallbacks.onEnd();",
                null
            )
        }
    }

    inner class AndroidSpeechBridge {
        @JavascriptInterface
        fun startListening(lang: String) {
            val safeLang = if (lang == "en-GB") "en-GB" else "en-US"
            val granted = ContextCompat.checkSelfPermission(
                this@MainActivity,
                Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED

            if (granted) {
                startSpeechRecognizerOnMain(safeLang)
            } else {
                pendingSpeechLang = safeLang
                runOnUiThread {
                    micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                }
            }
        }

        @JavascriptInterface
        fun stopListening() {
            runOnUiThread {
                try {
                    speechRecognizer?.stopListening()
                } catch (_: Exception) {
                }
            }
        }
    }

    inner class AndroidTTSBridge {
        @JavascriptInterface
        fun speak(text: String, lang: String, rate: Double) {
            if (!ttsReady) return
            runOnUiThread {
                val locale = when {
                    lang.startsWith("zh", ignoreCase = true) -> Locale.SIMPLIFIED_CHINESE
                    lang.equals("en-GB", ignoreCase = true) -> Locale.UK
                    else -> Locale.US
                }
                tts?.language = locale
                tts?.setSpeechRate(rate.coerceIn(0.65, 1.25).toFloat())
                tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "ss_${System.currentTimeMillis()}")
            }
        }

        @JavascriptInterface
        fun stop() {
            runOnUiThread {
                tts?.stop()
            }
        }
    }

    override fun onDestroy() {
        speechRecognizer?.destroy()
        tts?.stop()
        tts?.shutdown()
        webView.destroy()
        super.onDestroy()
    }

    companion object {
        private const val OFFLINE_ENTRY_URL = "https://appassets.androidplatform.net/assets/www/index.html"
    }
}
