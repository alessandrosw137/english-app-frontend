package com.example

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.AlertDialog
import android.app.DownloadManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Typeface
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintManager
import android.provider.MediaStore
import android.speech.tts.TextToSpeech
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ServiceWorkerClient
import android.webkit.ServiceWorkerController
import android.webkit.SslErrorHandler
import android.webkit.URLUtil
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.ByteArrayInputStream
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import androidx.lifecycle.lifecycleScope
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.Calendar
import java.util.Locale

class MainActivity : ComponentActivity(), TextToSpeech.OnInitListener {

    private lateinit var webView: WebView
    private var tts: TextToSpeech? = null
    private var ttsReady = false

    // Hardware acceleration explicitly enabled for WebGL and smooth rendering
    private val hardwareAccelerated: Boolean = true

    // Pending permission request for WebChromeClient (Speaking Coach / Microphone capture)
    private var pendingPermissionRequest: PermissionRequest? = null

    // Track offline fallback state, first paint commit, and render process recoveries
    private var isOfflineFallbackLoaded: Boolean = false
    private var renderProcessRecoveryCount: Int = 0
    private var hasPageCommittedVisible: Boolean = false
    private var hasPageFinished: Boolean = false
    private var startupFallbackAttempted: Boolean = false

    // Native splash/loading overlay views and startup recovery watchdog
    private var loadingOverlay: View? = null
    private var loadingStatusText: TextView? = null
    private var retryLoadButton: Button? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private var startupWatchdogRunnable: Runnable? = null
    private var startupTimeoutRunnable: Runnable? = null

    // State flag for mandatory in-app force update
    private var isForceUpdateActive: Boolean = false

    // Broadcast receiver to notify user when background DownloadManager finishes downloading
    private val downloadCompleteReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == DownloadManager.ACTION_DOWNLOAD_COMPLETE) {
                runOnUiThread {
                    Toast.makeText(this@MainActivity, "Descarga completada en la carpeta Descargas", Toast.LENGTH_LONG).show()
                }
            }
        }
    }

    companion object {
        private const val PREFS_NAME = "phrasal_verbs_offline_prefs"
        const val PRODUCTION_HOST = "english-app-frontend-3j9w.onrender.com"
        const val PRODUCTION_URL = "https://english-app-frontend-3j9w.onrender.com"
        const val LOCAL_ASSET_URL = "file:///android_asset/index.html"
        const val CURRENT_APP_VERSION = 1

        // Application-level HTTPS domain firewall allowlist for WebView subresources
        private val ALLOWED_HTTPS_SUFFIXES = listOf(
            "english-app-frontend-3j9w.onrender.com",
            "accounts.google.com",
            "apis.google.com",
            "oauth2.googleapis.com",
            "www.googleapis.com",
            "fonts.googleapis.com",
            "fonts.gstatic.com",
            "gstatic.com",
            "googleusercontent.com",
            "google.com",
            "youtube.com",
            "youtube-nocookie.com",
            "ytimg.com",
            "googlevideo.com",
            "cdn.tailwindcss.com",
            "cdn.jsdelivr.net",
            "cdnjs.cloudflare.com",
            "ui-avatars.com",
            "play.google.com"
        )
    }

    internal fun isRunningOnEmulator(): Boolean {
        val fingerprint = (Build.FINGERPRINT ?: "").lowercase(Locale.ROOT)
        val model = (Build.MODEL ?: "").lowercase(Locale.ROOT)
        val manufacturer = (Build.MANUFACTURER ?: "").lowercase(Locale.ROOT)
        val brand = (Build.BRAND ?: "").lowercase(Locale.ROOT)
        val device = (Build.DEVICE ?: "").lowercase(Locale.ROOT)
        val product = (Build.PRODUCT ?: "").lowercase(Locale.ROOT)
        val hardware = (Build.HARDWARE ?: "").lowercase(Locale.ROOT)
        val board = (Build.BOARD ?: "").lowercase(Locale.ROOT)
        return fingerprint.startsWith("generic") ||
            fingerprint.startsWith("unknown") ||
            fingerprint.contains("emulator") ||
            fingerprint.contains("sdk_gphone") ||
            fingerprint.contains("cuttlefish") ||
            fingerprint.contains("aosp_cf_") ||
            model.contains("google_sdk") ||
            model.contains("emulator") ||
            model.contains("android sdk built for") ||
            model.contains("sdk_gphone") ||
            model.contains("cuttlefish") ||
            manufacturer.contains("genymotion") ||
            hardware.contains("goldfish") ||
            hardware.contains("ranchu") ||
            hardware.contains("cutf_cvm") ||
            hardware.contains("vbox") ||
            product.contains("sdk_gphone") ||
            product.contains("sdk_phone") ||
            product.contains("sdk_x86") ||
            product.contains("emulator") ||
            product.contains("simulator") ||
            product.contains("cuttlefish") ||
            product.startsWith("cf_") ||
            product.contains("vbox") ||
            device.startsWith("emu") ||
            device.startsWith("vsoc_") ||
            board.contains("goldfish") ||
            board.contains("ranchu") ||
            board.contains("cutf") ||
            (brand.startsWith("generic") && device.startsWith("generic"))
    }

    private fun isAllowedHttpsHost(host: String?): Boolean {
        if (host.isNullOrBlank()) return false
        val normalized = host.lowercase(Locale.ROOT).trim()
        return ALLOWED_HTTPS_SUFFIXES.any { suffix ->
            normalized == suffix || normalized.endsWith(".$suffix")
        }
    }

    private fun guessAssetMimeType(assetPath: String): String {
        return when (assetPath.substringAfterLast('.', "").lowercase(Locale.ROOT)) {
            "html", "htm" -> "text/html"
            "js", "mjs" -> "application/javascript"
            "css" -> "text/css"
            "json" -> "application/json"
            "svg" -> "image/svg+xml"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "webp" -> "image/webp"
            "ico" -> "image/x-icon"
            "glb" -> "model/gltf-binary"
            "gltf" -> "model/gltf+json"
            "bin" -> "application/octet-stream"
            "wasm" -> "application/wasm"
            "woff2" -> "font/woff2"
            "woff" -> "font/woff"
            "ttf" -> "font/ttf"
            "mp3" -> "audio/mpeg"
            "wav" -> "audio/wav"
            else -> "application/octet-stream"
        }
    }

    private fun serveBundledAssetIfPresent(uri: Uri): WebResourceResponse? {
        val rawPath = uri.path ?: "/"
        // Never intercept live API routes or remote streamed audio
        if (rawPath.startsWith("/api/") || rawPath == "/api" || rawPath.startsWith("/audio/")) {
            return null
        }

        val normalizedPath = when {
            rawPath == "/" || rawPath.isBlank() -> "index.html"
            rawPath == "/privacy" || rawPath == "/privacy-policy" -> "privacy.html"
            rawPath == "/terms" || rawPath == "/terms-of-use" -> "terms.html"
            rawPath == "/delete-account" -> "delete-account.html"
            else -> rawPath.trimStart('/')
        }

        // Reject any path traversal or null-byte attempts
        if (normalizedPath.contains("..") || normalizedPath.contains("\\") || normalizedPath.contains('\u0000')) {
            return WebResourceResponse(
                "text/plain",
                "UTF-8",
                403,
                "Forbidden",
                mapOf("X-Content-Type-Options" to "nosniff"),
                ByteArrayInputStream("Forbidden".toByteArray(Charsets.UTF_8))
            )
        }

        // Inside native Android WebView, bundled assets are already served instantaneously via shouldInterceptRequest.
        // Return a self-unregistering worker for /sw.js so stale cached Service Workers never stall or blank navigation.
        if (normalizedPath == "sw.js") {
            val unregisterSw = (
                "self.addEventListener('install',function(){self.skipWaiting();});" +
                "self.addEventListener('activate',function(e){e.waitUntil(" +
                "caches.keys().then(function(ks){return Promise.all(ks.map(function(k){return caches.delete(k);}));})" +
                ".then(function(){return self.registration.unregister();}));});"
            ).toByteArray(Charsets.UTF_8)
            val swHeaders = mapOf(
                "Cache-Control" to "no-store, no-cache, must-revalidate",
                "X-Content-Type-Options" to "nosniff"
            )
            return WebResourceResponse("application/javascript", "UTF-8", 200, "OK", swHeaders, ByteArrayInputStream(unregisterSw))
        }

        return try {
            val stream = applicationContext.assets.open(normalizedPath)
            val mimeType = guessAssetMimeType(normalizedPath)
            val encoding = if (mimeType.startsWith("text/") || mimeType.contains("javascript") || mimeType.contains("json") || mimeType.contains("svg")) "UTF-8" else null
            val headers = mapOf(
                "Access-Control-Allow-Origin" to PRODUCTION_URL,
                "X-Content-Type-Options" to "nosniff",
                "Referrer-Policy" to "strict-origin-when-cross-origin",
                "Cache-Control" to "public, max-age=86400"
            )
            WebResourceResponse(mimeType, encoding, 200, "OK", headers, stream)
        } catch (_: Throwable) {
            null
        }
    }

    private fun interceptHttpsWebRequest(request: WebResourceRequest?): WebResourceResponse? {
        val uri = request?.url ?: return null
        val scheme = uri.scheme?.lowercase(Locale.ROOT) ?: return null

        // Allow data/blob URIs handled internally by Chromium
        if (scheme == "data" || scheme == "blob") {
            return null
        }

        // Block any cleartext HTTP or untrusted schemes at the WebView firewall layer
        if (scheme != "https") {
            android.util.Log.w("AppFirewall", "Blocked non-HTTPS request: $uri")
            return WebResourceResponse(
                "text/plain",
                "UTF-8",
                403,
                "Blocked by Security Firewall",
                mapOf("X-Content-Type-Options" to "nosniff"),
                ByteArrayInputStream(ByteArray(0))
            )
        }

        val host = uri.host?.lowercase(Locale.ROOT) ?: ""

        // Serve bundled app assets directly over the official HTTPS origin (instant load + full API/WebGL compatibility)
        if (host == PRODUCTION_HOST && request.method?.equals("GET", ignoreCase = true) == true) {
            val localAssetResponse = serveBundledAssetIfPresent(uri)
            if (localAssetResponse != null) {
                return localAssetResponse
            }
        }

        // Firewall allowlist check for external third-party hosts
        if (!isAllowedHttpsHost(host)) {
            android.util.Log.w("AppFirewall", "Blocked untrusted host request: $host")
            return WebResourceResponse(
                "text/plain",
                "UTF-8",
                403,
                "Blocked by Domain Firewall",
                mapOf("X-Content-Type-Options" to "nosniff"),
                ByteArrayInputStream(ByteArray(0))
            )
        }

        return null
    }

    private fun configureServiceWorkerInterception() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            try {
                val controller = ServiceWorkerController.getInstance()
                controller.serviceWorkerWebSettings.apply {
                    allowFileAccess = false
                    allowContentAccess = false
                    cacheMode = WebSettings.LOAD_DEFAULT
                }
                controller.setServiceWorkerClient(object : ServiceWorkerClient() {
                    override fun shouldInterceptRequest(request: WebResourceRequest?): WebResourceResponse? {
                        return interceptHttpsWebRequest(request)
                    }
                })
            } catch (_: Throwable) {}
        }
    }

    private fun cancelStartupWatchdogs() {
        startupWatchdogRunnable?.let { mainHandler.removeCallbacks(it) }
        startupWatchdogRunnable = null
        startupTimeoutRunnable?.let { mainHandler.removeCallbacks(it) }
        startupTimeoutRunnable = null
    }

    private fun hideLoadingOverlay() {
        cancelStartupWatchdogs()
        runOnUiThread {
            val overlay = loadingOverlay ?: return@runOnUiThread
            if (overlay.visibility == View.VISIBLE) {
                overlay.animate().cancel()
                overlay.visibility = View.GONE
            }
        }
    }

    private fun showLoadingOverlay(status: String, showRetry: Boolean = false) {
        runOnUiThread {
            loadingStatusText?.text = status
            retryLoadButton?.visibility = if (showRetry) View.VISIBLE else View.GONE
            loadingOverlay?.apply {
                alpha = 1f
                visibility = View.VISIBLE
            }
        }
    }

    private fun startInitialWebLoad(forceBundledFallback: Boolean = false) {
        cancelStartupWatchdogs()
        hasPageCommittedVisible = false
        hasPageFinished = false
        isOfflineFallbackLoaded = false
        startupFallbackAttempted = forceBundledFallback
        showLoadingOverlay(
            if (forceBundledFallback) "Cargando modo directo..." else "Cargando EnglishMexa-TutorIA...",
            showRetry = false
        )

        if (forceBundledFallback) {
            loadBundledHtmlFallback(webView)
        } else {
            webView.loadUrl("$PRODUCTION_URL/")
        }

        // Stage 1 watchdog: if main HTTPS navigation hasn't committed visually within 2.8s, inject bundled HTML directly
        val watchdog = Runnable {
            if (!isFinishing && !isDestroyed && !hasPageCommittedVisible && !hasPageFinished && !startupFallbackAttempted) {
                startupFallbackAttempted = true
                android.util.Log.w("WebViewStartup", "Initial load did not commit within 2.8s, switching to bundled HTML loadDataWithBaseURL")
                showLoadingOverlay("Preparando interfaz...", showRetry = false)
                loadBundledHtmlFallback(webView)
            }
        }
        startupWatchdogRunnable = watchdog
        mainHandler.postDelayed(watchdog, 2800L)

        // Stage 2 timeout: never leave the user stuck without feedback or a retry control
        val timeout = Runnable {
            if (!isFinishing && !isDestroyed && !hasPageCommittedVisible && !hasPageFinished) {
                android.util.Log.w("WebViewStartup", "WebView still pending after 8s, showing retry button")
                showLoadingOverlay("La carga está tardando más de lo normal.", showRetry = true)
            }
        }
        startupTimeoutRunnable = timeout
        mainHandler.postDelayed(timeout, 8000L)
    }

    private fun loadBundledHtmlFallback(targetWebView: WebView?) {
        val view = targetWebView ?: return
        try {
            val html = applicationContext.assets.open("index.html").bufferedReader(Charsets.UTF_8).use { it.readText() }
            val baseOrigin = "$PRODUCTION_URL/"
            view.loadDataWithBaseURL(baseOrigin, html, "text/html", "UTF-8", baseOrigin)
        } catch (e: Throwable) {
            android.util.Log.e("WebViewFallback", "Failed to load bundled index.html fallback: ${e.message}", e)
            showLoadingOverlay("No se pudo iniciar la interfaz. Toca Reintentar.", showRetry = true)
        }
    }

    // Permission launcher for Android 13+ (POST_NOTIFICATIONS)
    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { isGranted: Boolean ->
        if (isGranted) {
            scheduleDailyStudyReminder(21, 0)
        }
    }

    // Permission launcher for Microphone (RECORD_AUDIO for Speaking Coach in Cuentos)
    private val audioPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { isGranted: Boolean ->
        pendingPermissionRequest?.let { req ->
            if (isGranted) {
                req.grant(req.resources)
            } else {
                if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    req.grant(req.resources)
                } else {
                    req.deny()
                }
            }
            pendingPermissionRequest = null
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Enable hardware acceleration at Window level on physical devices for high-performance WebGL;
        // on Android Emulators (SwiftShader/Goldfish/Ranchu/Cuttlefish), WebView uses software rasterization
        // to avoid blank/black GPU-composited frames while DOM & touch input remain active.
        if (hardwareAccelerated && !isRunningOnEmulator()) {
            window.setFlags(
                WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
                WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED
            )
        }

        setContentView(R.layout.activity_main)

        webView = findViewById(R.id.webView)
        loadingOverlay = findViewById(R.id.loadingOverlay)
        loadingStatusText = findViewById(R.id.loadingStatusText)
        retryLoadButton = findViewById(R.id.retryLoadButton)
        retryLoadButton?.setOnClickListener {
            startInitialWebLoad(forceBundledFallback = true)
        }

        // Handle window insets gracefully for system status bar & navigation bar
        ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.rootLayout)) { view, insets ->
            val systemBars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            view.setPadding(systemBars.left, systemBars.top, systemBars.right, systemBars.bottom)
            insets
        }

        configureWebView(webView)
        configureServiceWorkerInterception()

        // Register download complete broadcast receiver
        val filter = IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(downloadCompleteReceiver, filter, Context.RECEIVER_EXPORTED)
        } else {
            registerReceiver(downloadCompleteReceiver, filter)
        }

        // Intercept Android Back Button so user can navigate back in WebView history if canGoBack() is true
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (isForceUpdateActive) {
                    // Prevent leaving the force update screen
                    return
                }
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        // Always start menus & login strictly in Portrait (vertical) orientation
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT

        // Resilient loading: bundled assets are served directly via HTTPS interceptor with automatic fallback watchdog
        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
            hideLoadingOverlay()
        } else {
            startInitialWebLoad(forceBundledFallback = false)
        }

        // Defer non-critical startup work (TTS engine, update check, notification permission) so WebView renders first
        webView.postDelayed({
            if (!isFinishing && !isDestroyed) {
                try {
                    if (tts == null) {
                        tts = TextToSpeech(applicationContext, this)
                    }
                } catch (_: Throwable) {}
                checkForAppUpdate()
                checkAndRequestAppPermissions()
            }
        }, 1200L)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView(targetWebView: WebView) {
        // On physical devices use LAYER_TYPE_NONE (full GPU hardware acceleration & WebGL).
        // On Android Emulators (Goldfish/Ranchu/Cuttlefish SwiftShader), Chromium's hardware DrawGLFunctor
        // can output a solid blank frame even though DOM & touch events work; LAYER_TYPE_SOFTWARE forces
        // Chromium's CPU Skia rasterizer to paint directly to Canvas so the entire UI renders visibly.
        val emulatorMode = isRunningOnEmulator()
        targetWebView.setLayerType(
            if (emulatorMode) View.LAYER_TYPE_SOFTWARE else View.LAYER_TYPE_NONE,
            null
        )
        android.util.Log.i("WebViewRender", "Configured WebView layerType=${if (emulatorMode) "SOFTWARE (emulator)" else "NONE (hardware)"}")
        targetWebView.setBackgroundColor(Color.parseColor("#0E1015"))
        targetWebView.visibility = View.VISIBLE
        targetWebView.isFocusable = true
        targetWebView.isFocusableInTouchMode = true
        targetWebView.requestFocus()

        try {
            CookieManager.getInstance().setAcceptCookie(true)
            CookieManager.getInstance().setAcceptThirdPartyCookies(targetWebView, true)
        } catch (_: Throwable) {}

        // Configure hardened WebView settings (HTTPS-only, no unsafe file URI universal access)
        @Suppress("DEPRECATION")
        targetWebView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            cacheMode = WebSettings.LOAD_DEFAULT
            mediaPlaybackRequiresUserGesture = false

            // WebGL & Rendering configurations
            loadsImagesAutomatically = true
            javaScriptCanOpenWindowsAutomatically = false
            loadWithOverviewMode = true
            useWideViewPort = true
            displayZoomControls = false
            builtInZoomControls = false
            setSupportZoom(false)

            // Security hardening: HTTPS-only domain allowlist firewall handles transport & host validation;
            // disable GMS SafeBrowsing IPC to avoid navigation stalls on emulators without synced GMS DBs.
            allowFileAccess = false
            allowContentAccess = false
            allowFileAccessFromFileURLs = false
            allowUniversalAccessFromFileURLs = false
            saveFormData = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                safeBrowsingEnabled = false
            }
        }

        // Only clear WebView cache when app asset revision changes (preserves V8 JS bytecode & HTTP cache for instant startup)
        val cachePrefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val currentAssetRev = 59
        if (cachePrefs.getInt("webview_asset_rev", 0) != currentAssetRev) {
            targetWebView.clearCache(true)
            cachePrefs.edit().putInt("webview_asset_rev", currentAssetRev).apply()
        }

        val isAppDebuggable = (applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0
        android.webkit.WebView.setWebContentsDebuggingEnabled(isAppDebuggable)

        // Native Android Download listener for Blobs, Base64 data URIs, and HTTP/HTTPS PDFs
        targetWebView.setDownloadListener { url, userAgent, contentDisposition, mimetype, _ ->
            try {
                if (url.startsWith("blob:") || url.startsWith("data:")) {
                    handleBlobOrDataDownload(url, mimetype, contentDisposition)
                } else if (url.startsWith("http://") || url.startsWith("https://")) {
                    handleHttpDownload(url, userAgent, contentDisposition, mimetype)
                }
            } catch (e: Throwable) {
                android.util.Log.e("DownloadListener", "Error in download listener: ${e.message}", e)
                Toast.makeText(applicationContext, "Error al iniciar descarga", Toast.LENGTH_SHORT).show()
            }
        }

        // WebChromeClient with automatic microphone permissions for Cuentos Speaking Coach
        targetWebView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                runOnUiThread {
                    val resources = request.resources
                    val needsAudio = resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                    if (needsAudio) {
                        if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                            request.grant(resources)
                        } else {
                            pendingPermissionRequest = request
                            audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                        }
                    } else {
                        // Grant any other requested web resource (e.g. protected media, video capture)
                        request.grant(resources)
                    }
                }
            }

            override fun onPermissionRequestCanceled(request: PermissionRequest?) {
                super.onPermissionRequestCanceled(request)
                if (pendingPermissionRequest == request) {
                    pendingPermissionRequest = null
                }
            }

            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                super.onProgressChanged(view, newProgress)
                if (newProgress >= 90 && (hasPageCommittedVisible || hasPageFinished)) {
                    hideLoadingOverlay()
                }
            }

            override fun onConsoleMessage(consoleMessage: android.webkit.ConsoleMessage?): Boolean {
                val raw = consoleMessage?.message() ?: return true
                // Filter noisy third-party library dev notices while preserving real errors
                if (raw.contains("cdn.tailwindcss.com should not be used in production") ||
                    raw.contains("meshopt_decoder is using experimental SIMD")) {
                    return true
                }
                val msg = "$raw [line ${consoleMessage.lineNumber()} of ${consoleMessage.sourceId()}]"
                when (consoleMessage.messageLevel()) {
                    android.webkit.ConsoleMessage.MessageLevel.ERROR -> android.util.Log.e("WebConsole", msg)
                    android.webkit.ConsoleMessage.MessageLevel.WARNING -> android.util.Log.w("WebConsole", msg)
                    android.webkit.ConsoleMessage.MessageLevel.DEBUG -> android.util.Log.d("WebConsole", msg)
                    else -> android.util.Log.i("WebConsole", msg)
                }
                return true
            }
        }

        // WebViewClient with HTTPS local asset serving, domain firewall, render recovery, and secure external navigation
        targetWebView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                return interceptHttpsWebRequest(request) ?: super.shouldInterceptRequest(view, request)
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                if (!hasPageCommittedVisible) {
                    loadingStatusText?.text = "Cargando EnglishMexa-TutorIA..."
                }
            }

            override fun onPageCommitVisible(view: WebView?, url: String?) {
                super.onPageCommitVisible(view, url)
                hasPageCommittedVisible = true
                hideLoadingOverlay()
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                hasPageFinished = true
                hideLoadingOverlay()
                val apiKey = BuildConfig.GEMINI_API_KEY
                if (apiKey.isNotBlank() && apiKey != "your_api_key_here") {
                    val quotedKey = JSONObject.quote(apiKey)
                    view?.evaluateJavascript("window.GEMINI_API_KEY = $quotedKey;", null)
                }
                val googleClientId = resolveGoogleWebClientId()
                if (googleClientId.isNotBlank()) {
                    val quotedClientId = JSONObject.quote(googleClientId)
                    view?.evaluateJavascript(
                        "window.GOOGLE_CLIENT_ID = $quotedClientId; if (typeof window.initGoogleIdentityServices === 'function') { window.initGoogleIdentityServices(); }",
                        null
                    )
                }
                // Verify DOM actually mounted; auto-fallback if an empty error document loaded
                view?.evaluateJavascript(
                    "(function(){return Boolean(document.getElementById('view-auth')||document.getElementById('view-home'));})()"
                ) { result ->
                    if (result == "false" && !startupFallbackAttempted) {
                        startupFallbackAttempted = true
                        showLoadingOverlay("Preparando interfaz...", showRetry = false)
                        loadBundledHtmlFallback(view)
                    }
                }
            }

            override fun onReceivedHttpError(
                view: WebView?,
                request: WebResourceRequest?,
                errorResponse: WebResourceResponse?
            ) {
                super.onReceivedHttpError(view, request, errorResponse)
                if (request?.isForMainFrame == true && !startupFallbackAttempted) {
                    android.util.Log.w("WebViewHttp", "Main frame HTTP ${errorResponse?.statusCode} for ${request.url}, falling back to bundled HTML")
                    startupFallbackAttempted = true
                    view?.post { loadBundledHtmlFallback(view) }
                }
            }

            override fun onReceivedSslError(
                view: WebView?,
                handler: SslErrorHandler?,
                error: SslError?
            ) {
                handler?.cancel()
                android.util.Log.w("WebViewSsl", "SSL error on ${error?.url}: ${error?.primaryError}")
                if (!hasPageCommittedVisible && !startupFallbackAttempted) {
                    startupFallbackAttempted = true
                    view?.post { loadBundledHtmlFallback(view) }
                }
            }

            private fun handleShouldOverrideUrl(url: String): Boolean {
                if (url.isBlank()) return false

                val parsed = try { Uri.parse(url) } catch (_: Throwable) { return true }
                val scheme = parsed.scheme?.lowercase(Locale.ROOT) ?: ""

                // Block dangerous schemes (javascript:, file:, content:, intent:, http:)
                if (scheme != "https") {
                    android.util.Log.w("AppFirewall", "Blocked unsafe navigation scheme: $scheme")
                    return true
                }

                val host = parsed.host?.lowercase(Locale.ROOT) ?: ""
                if (host == PRODUCTION_HOST) {
                    return false
                }

                // Open trusted external HTTPS links (Google OAuth, Play Store, etc.) in external browser
                try {
                    val intent = Intent(Intent.ACTION_VIEW, parsed)
                    startActivity(intent)
                } catch (e: Throwable) {
                    android.util.Log.w("AppFirewall", "Could not open external URL: ${e.message}")
                }
                return true
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url?.toString() ?: ""
                return handleShouldOverrideUrl(url)
            }

            @Suppress("DEPRECATION")
            override fun shouldOverrideUrlLoading(view: WebView?, url: String?): Boolean {
                return handleShouldOverrideUrl(url ?: "")
            }

            override fun onRenderProcessGone(
                view: WebView?,
                detail: RenderProcessGoneDetail?
            ): Boolean {
                val didCrash = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    detail?.didCrash() == true
                } else {
                    true
                }
                android.util.Log.e("WebViewRender", "Render process gone (didCrash=$didCrash), recovering...")
                if (renderProcessRecoveryCount >= 2 || isFinishing || isDestroyed) {
                    return false
                }
                renderProcessRecoveryCount++
                runOnUiThread {
                    try {
                        val rootLayout = findViewById<FrameLayout>(R.id.rootLayout) ?: return@runOnUiThread
                        val crashedView = view ?: webView
                        rootLayout.removeView(crashedView)
                        crashedView.destroy()

                        val freshWebView = WebView(this@MainActivity).apply {
                            id = R.id.webView
                            layoutParams = FrameLayout.LayoutParams(
                                FrameLayout.LayoutParams.MATCH_PARENT,
                                FrameLayout.LayoutParams.MATCH_PARENT
                            )
                        }
                        rootLayout.addView(freshWebView, 0)
                        webView = freshWebView
                        configureWebView(freshWebView)
                        startInitialWebLoad(forceBundledFallback = true)
                    } catch (e: Throwable) {
                        android.util.Log.e("WebViewRender", "Failed to recover WebView: ${e.message}", e)
                    }
                }
                return true
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true && !isOfflineFallbackLoaded) {
                    isOfflineFallbackLoaded = true
                    val failingUrl = request.url?.toString() ?: ""
                    view?.post {
                        if (!failingUrl.startsWith(PRODUCTION_URL)) {
                            view.loadUrl(PRODUCTION_URL)
                        } else {
                            loadBundledHtmlFallback(view)
                        }
                    }
                }
            }

            @Suppress("DEPRECATION")
            override fun onReceivedError(
                view: WebView?,
                errorCode: Int,
                description: String?,
                failingUrl: String?
            ) {
                super.onReceivedError(view, errorCode, description, failingUrl)
                if (failingUrl != null && !isOfflineFallbackLoaded) {
                    isOfflineFallbackLoaded = true
                    view?.post {
                        if (!failingUrl.startsWith(PRODUCTION_URL)) {
                            view.loadUrl(PRODUCTION_URL)
                        } else {
                            loadBundledHtmlFallback(view)
                        }
                    }
                }
            }
        }

        // Expose native TextToSpeech, SharedPreferences, File Downloads, and Notification bridge to JavaScript
        targetWebView.addJavascriptInterface(AndroidNativeBridge(), "AndroidBridge")
        targetWebView.addJavascriptInterface(AndroidNativeBridge(), "AndroidInterface")
    }

    private fun handleBlobOrDataDownload(url: String, mimetype: String, contentDisposition: String) {
        val cleanFileName = if (contentDisposition.isNotBlank()) {
            URLUtil.guessFileName(url, contentDisposition, mimetype)
        } else {
            "Document_${System.currentTimeMillis()}.${if (mimetype.contains("pdf", ignoreCase = true)) "pdf" else "bin"}"
        }

        if (url.startsWith("data:")) {
            saveBase64ToDownloads(url, mimetype, cleanFileName)
        } else {
            // Blob URL: fetch blob content via JavaScript and stream to AndroidBridge
            val safeMime = if (mimetype.isBlank()) "application/pdf" else mimetype
            val js = """
                (function() {
                    try {
                        var xhr = new XMLHttpRequest();
                        xhr.open('GET', '$url', true);
                        xhr.responseType = 'blob';
                        xhr.onload = function() {
                            if (this.status === 200 || this.status === 0) {
                                var reader = new FileReader();
                                reader.onloadend = function() {
                                    if (window.AndroidBridge && window.AndroidBridge.saveBlob) {
                                        window.AndroidBridge.saveBlob(reader.result, '$safeMime', '$cleanFileName');
                                    }
                                };
                                reader.readAsDataURL(this.response);
                            }
                        };
                        xhr.onerror = function() {
                            fetch('$url')
                                .then(function(res) { return res.blob(); })
                                .then(function(blob) {
                                    var reader = new FileReader();
                                    reader.onloadend = function() {
                                        if (window.AndroidBridge && window.AndroidBridge.saveBlob) {
                                            window.AndroidBridge.saveBlob(reader.result, '$safeMime', '$cleanFileName');
                                        }
                                    };
                                    reader.readAsDataURL(blob);
                                })
                                .catch(function(err) {
                                    console.error('Blob download error:', err);
                                });
                        };
                        xhr.send();
                    } catch (e) {
                        console.error('Blob fetch exception:', e);
                    }
                })();
            """.trimIndent()
            webView.evaluateJavascript(js, null)
        }
    }

    private fun handleHttpDownload(url: String, userAgent: String, contentDisposition: String, mimetype: String) {
        val fileName = "EnglishMexa_TutorIA_Glosario.pdf"
        val request = DownloadManager.Request(Uri.parse(url)).apply {
            setMimeType(if (mimetype.isNotBlank()) mimetype else "application/pdf")
            addRequestHeader("User-Agent", userAgent)
            val cookie = CookieManager.getInstance().getCookie(url)
            if (!cookie.isNullOrBlank()) {
                addRequestHeader("Cookie", cookie)
            }
            setDescription("Descargando archivo...")
            setTitle(fileName)
            setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
        }
        val dm = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
        dm.enqueue(request)
        Toast.makeText(this@MainActivity, "Descarga completada en la carpeta Descargas", Toast.LENGTH_LONG).show()
    }

    fun saveBase64ToDownloads(base64Data: String, mimeType: String?, fileName: String?) {
        try {
            val pureBase64 = if (base64Data.contains(",")) {
                base64Data.substringAfter(",")
            } else {
                base64Data
            }
            val bytes = android.util.Base64.decode(pureBase64, android.util.Base64.DEFAULT)
            val resolvedMime = if (mimeType.isNullOrBlank()) "application/pdf" else mimeType
            val resolvedName = if (!fileName.isNullOrBlank()) {
                fileName
            } else {
                val ext = if (resolvedMime.contains("pdf", ignoreCase = true)) "pdf" else "bin"
                "Document_${System.currentTimeMillis()}.$ext"
            }
            saveBytesToDownloads(bytes, resolvedName, resolvedMime)
        } catch (e: Throwable) {
            android.util.Log.e("DownloadListener", "Error decoding base64 blob: ${e.message}", e)
            runOnUiThread {
                Toast.makeText(this@MainActivity, "Error al procesar archivo", Toast.LENGTH_SHORT).show()
            }
        }
    }

    fun saveBytesToDownloads(bytes: ByteArray, fileName: String, mimeType: String) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val contentValues = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, fileName)
                    put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
                    put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                }
                val resolver = applicationContext.contentResolver
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, contentValues)
                if (uri != null) {
                    resolver.openOutputStream(uri)?.use { os ->
                        os.write(bytes)
                        os.flush()
                    }
                } else {
                    throw Exception("MediaStore insert returned null URI")
                }
            } else {
                val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                if (!dir.exists()) dir.mkdirs()
                val file = File(dir, fileName)
                file.outputStream().use { os ->
                    os.write(bytes)
                    os.flush()
                }
            }
            runOnUiThread {
                Toast.makeText(this@MainActivity, "Descarga completada en la carpeta Descargas", Toast.LENGTH_LONG).show()
            }
        } catch (e: Throwable) {
            android.util.Log.e("DownloadListener", "Error writing to downloads: ${e.message}", e)
            runOnUiThread {
                Toast.makeText(this@MainActivity, "Error al guardar descarga", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun checkForAppUpdate() {
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val url = URL("$PRODUCTION_URL/api/app/version")
                val connection = (url.openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 5000
                    readTimeout = 5000
                    setRequestProperty("Accept", "application/json")
                }
                val responseCode = connection.responseCode
                if (responseCode == HttpURLConnection.HTTP_OK) {
                    val responseBody = connection.inputStream.bufferedReader().use { it.readText() }
                    val json = JSONObject(responseBody)
                    val forceUpdate = json.optBoolean("forceUpdate", false)
                    val minRequiredVersion = json.optInt("minRequiredVersion", 0)
                    val remoteVersion = when {
                        json.has("remoteVersion") -> json.getInt("remoteVersion")
                        json.has("version") -> json.getInt("version")
                        json.has("versionCode") -> json.getInt("versionCode")
                        else -> CURRENT_APP_VERSION
                    }
                    val updateUrl = when {
                        json.has("updateUrl") -> json.getString("updateUrl")
                        json.has("update_url") -> json.getString("update_url")
                        json.has("download_url") -> json.getString("download_url")
                        json.has("apk_url") -> json.getString("apk_url")
                        json.has("url") -> json.getString("url")
                        else -> PRODUCTION_URL
                    }
                    if (forceUpdate || minRequiredVersion > CURRENT_APP_VERSION || remoteVersion > CURRENT_APP_VERSION) {
                        withContext(Dispatchers.Main) {
                            showForceUpdateModal(updateUrl)
                        }
                    }
                }
            } catch (e: Throwable) {
                android.util.Log.d("AppVersionCheck", "Version check skipped or offline: ${e.message}")
            }
        }
    }

    private fun showForceUpdateModal(updateUrl: String) {
        isForceUpdateActive = true

        // 1. Add full-screen native overlay view to completely block interaction with WebView underneath
        val rootLayout = findViewById<FrameLayout>(R.id.rootLayout)
        val overlayView = LinearLayout(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#0F172A"))
            setPadding(64, 64, 64, 64)
            isClickable = true
            isFocusable = true

            val titleView = TextView(this@MainActivity).apply {
                text = "Actualización Requerida"
                setTextColor(Color.WHITE)
                textSize = 22f
                typeface = Typeface.DEFAULT_BOLD
                gravity = Gravity.CENTER
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply {
                    bottomMargin = 24
                }
            }
            addView(titleView)

            val msgView = TextView(this@MainActivity).apply {
                text = "Hay una versión más reciente de EnglishMexa-TutorIA disponible para tu teléfono."
                setTextColor(Color.parseColor("#E2E8F0"))
                textSize = 16f
                gravity = Gravity.CENTER
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply {
                    bottomMargin = 48
                }
            }
            addView(msgView)

            val btnUpdate = Button(this@MainActivity).apply {
                text = "Actualizar"
                setBackgroundColor(Color.parseColor("#3B82F6"))
                setTextColor(Color.WHITE)
                textSize = 16f
                typeface = Typeface.DEFAULT_BOLD
                setPadding(48, 24, 48, 24)
                setOnClickListener {
                    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(updateUrl)).apply {
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK
                    }
                    startActivity(intent)
                }
            }
            addView(btnUpdate)
        }
        rootLayout.addView(overlayView)

        // 2. Present a non-dismissible modal AlertDialog
        val dialog = AlertDialog.Builder(this)
            .setTitle("Actualización Requerida")
            .setMessage("Hay una versión más reciente de EnglishMexa-TutorIA disponible para tu teléfono.")
            .setCancelable(false)
            .setPositiveButton("Actualizar") { _, _ ->
                val intent = Intent(Intent.ACTION_VIEW, Uri.parse(updateUrl)).apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK
                }
                startActivity(intent)
            }
            .create()
        dialog.setCanceledOnTouchOutside(false)
        dialog.show()
    }

    private fun isNetworkAvailable(): Boolean {
        return try {
            val connectivityManager = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            val network = connectivityManager?.activeNetwork ?: return false
            val capabilities = connectivityManager.getNetworkCapabilities(network) ?: return false
            capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        } catch (_: Throwable) {
            false
        }
    }

    private fun checkAndRequestAppPermissions() {
        // Notification permission for Android 13+ (TIRAMISU); microphone is requested on-demand when Speaking Coach opens
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            } else {
                scheduleDailyStudyReminder(21, 0)
            }
        } else {
            scheduleDailyStudyReminder(21, 0)
        }
    }

    fun scheduleDailyStudyReminder(hour: Int = 21, minute: Int = 0) {
        DailyReminderReceiver().createNotificationChannel(this)

        val alarmManager = getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val intent = Intent(this, DailyReminderReceiver::class.java)
        val pendingIntent = PendingIntent.getBroadcast(
            this,
            100,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val calendar = Calendar.getInstance().apply {
            timeInMillis = System.currentTimeMillis()
            set(Calendar.HOUR_OF_DAY, hour)
            set(Calendar.MINUTE, minute)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
            if (timeInMillis <= System.currentTimeMillis()) {
                add(Calendar.DAY_OF_YEAR, 1)
            }
        }

        alarmManager.setInexactRepeating(
            AlarmManager.RTC_WAKEUP,
            calendar.timeInMillis,
            AlarmManager.INTERVAL_DAY,
            pendingIntent
        )
    }

    fun triggerTestNotification() {
        DailyReminderReceiver().onReceive(this, null)
    }

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            val result = tts?.setLanguage(Locale.US)
            ttsReady = (result != TextToSpeech.LANG_MISSING_DATA && result != TextToSpeech.LANG_NOT_SUPPORTED)
            if (ttsReady) {
                // Speech rate optimized to 0.95 for clear comprehension
                tts?.setSpeechRate(0.95f)
            }
        }
    }

    private fun resolveGoogleWebClientId(preferred: String = ""): String {
        val candidates = listOf(
            preferred.trim(),
            BuildConfig.GOOGLE_CLIENT_ID.trim(),
            runCatching { getString(R.string.default_web_client_id).trim() }.getOrDefault("")
        )
        return candidates.firstOrNull {
            it.isNotBlank() &&
                it.contains(".apps.googleusercontent.com") &&
                !it.contains("your_google_client_id", ignoreCase = true)
        } ?: ""
    }

    private fun dispatchNativeGoogleSignInResult(idToken: String?, errorCode: String?) {
        runOnUiThread {
            if (isFinishing || isDestroyed) return@runOnUiThread
            val tokenArg = if (idToken != null) JSONObject.quote(idToken) else "null"
            val errorArg = if (errorCode != null) JSONObject.quote(errorCode) else "null"
            webView.evaluateJavascript(
                "window.onNativeGoogleSignInResult && window.onNativeGoogleSignInResult($tokenArg, $errorArg);",
                null
            )
        }
    }

    private fun launchNativeGoogleAccountPicker(rawClientId: String) {
        val resolvedClientId = resolveGoogleWebClientId(rawClientId)
        if (resolvedClientId.isBlank()) {
            dispatchNativeGoogleSignInResult(null, "FALLBACK_WEB_OAUTH")
            return
        }

        lifecycleScope.launch {
            try {
                val credentialManager = CredentialManager.create(this@MainActivity)
                val signInWithGoogleOption = GetSignInWithGoogleOption.Builder(resolvedClientId)
                    .build()
                val request = GetCredentialRequest.Builder()
                    .addCredentialOption(signInWithGoogleOption)
                    .build()

                val result = credentialManager.getCredential(
                    context = this@MainActivity,
                    request = request
                )
                val credential = result.credential
                if (credential is CustomCredential &&
                    credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
                ) {
                    val googleCredential = GoogleIdTokenCredential.createFrom(credential.data)
                    val idToken = googleCredential.idToken.trim()
                    if (idToken.isNotBlank()) {
                        dispatchNativeGoogleSignInResult(idToken, null)
                    } else {
                        dispatchNativeGoogleSignInResult(null, "FALLBACK_WEB_OAUTH")
                    }
                } else {
                    android.util.Log.w("GoogleAuth", "Unexpected credential type: ${credential.type}")
                    dispatchNativeGoogleSignInResult(null, "FALLBACK_WEB_OAUTH")
                }
            } catch (_: GetCredentialCancellationException) {
                dispatchNativeGoogleSignInResult(null, "CANCELLED")
            } catch (e: NoCredentialException) {
                android.util.Log.w("GoogleAuth", "No native Google credentials available on device: ${e.message}")
                dispatchNativeGoogleSignInResult(null, "NO_GOOGLE_ACCOUNT")
            } catch (e: GetCredentialException) {
                android.util.Log.w("GoogleAuth", "CredentialManager sign-in error (${e.type}): ${e.message}")
                dispatchNativeGoogleSignInResult(null, "FALLBACK_WEB_OAUTH")
            } catch (e: Throwable) {
                android.util.Log.e("GoogleAuth", "Unexpected Google Sign-In failure: ${e.message}", e)
                dispatchNativeGoogleSignInResult(null, "FALLBACK_WEB_OAUTH")
            }
        }
    }

    inner class AndroidNativeBridge {
        @JavascriptInterface
        fun getApiKey(): String = BuildConfig.GEMINI_API_KEY

        @JavascriptInterface
        fun getGoogleClientId(): String = resolveGoogleWebClientId()

        @JavascriptInterface
        fun signInWithGoogle(serverClientId: String?) {
            runOnUiThread {
                launchNativeGoogleAccountPicker(serverClientId ?: "")
            }
        }

        @JavascriptInterface
        fun isTTSReady(): Boolean = ttsReady

        @JavascriptInterface
        fun speak(text: String): Boolean {
            if (ttsReady && text.isNotBlank()) {
                val res = tts?.speak(text.trim(), TextToSpeech.QUEUE_FLUSH, null, "PV_TTS")
                return res == TextToSpeech.SUCCESS
            }
            return false
        }

        @JavascriptInterface
        fun stop() {
            if (ttsReady) {
                tts?.stop()
            }
        }

        // Microphone status and request helpers for Speaking Coach
        @JavascriptInterface
        fun hasAudioPermission(): Boolean {
            return ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        }

        @JavascriptInterface
        fun requestAudioPermission() {
            runOnUiThread {
                if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                }
            }
        }

        // Screen orientation controller: mandatory Landscape for 3D worlds, automatic Portrait for menus
        @JavascriptInterface
        fun setScreenOrientation(mode: String) {
            runOnUiThread {
                try {
                    when (mode.lowercase().trim()) {
                        "landscape" -> requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                        "portrait" -> requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                        "reverse_landscape" -> requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_REVERSE_LANDSCAPE
                        "reverse_portrait" -> requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_REVERSE_PORTRAIT
                        "sensor" -> requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                        "unspecified" -> requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                        "toggle" -> toggleScreenOrientation()
                        else -> requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                    }
                } catch (e: Throwable) {
                    android.util.Log.e("Orientation", "Error setting orientation: ${e.message}")
                }
            }
        }

        @JavascriptInterface
        fun lockPortrait() {
            setScreenOrientation("portrait")
        }

        @JavascriptInterface
        fun lockLandscape() {
            setScreenOrientation("landscape")
        }

        @JavascriptInterface
        fun toggleScreenOrientation(): String {
            val isLandscape = resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
            val newMode = if (isLandscape) "portrait" else "landscape"
            runOnUiThread {
                try {
                    requestedOrientation = if (isLandscape) {
                        ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                    } else {
                        ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                    }
                } catch (e: Throwable) {
                    android.util.Log.e("Orientation", "Error toggling orientation: ${e.message}")
                }
            }
            return newMode
        }

        @JavascriptInterface
        fun getScreenOrientation(): String {
            return if (resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE) "landscape" else "portrait"
        }

        // SharedPreferences permanent offline storage backup
        @JavascriptInterface
        fun saveData(key: String, value: String) {
            getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(key, value)
                .apply()
        }

        @JavascriptInterface
        fun getData(key: String, defaultValue: String): String {
            return getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .getString(key, defaultValue) ?: defaultValue
        }

        // Notification scheduling bridge
        @JavascriptInterface
        fun scheduleReminder(hour: Int, minute: Int) {
            runOnUiThread {
                scheduleDailyStudyReminder(hour, minute)
            }
        }

        @JavascriptInterface
        fun testNotification() {
            runOnUiThread {
                triggerTestNotification()
            }
        }

        // Direct Blob and Base64 download handler for PDF files and exported study guides
        @JavascriptInterface
        fun downloadBase64Pdf(base64Data: String, filename: String) {
            val cleanName = if (filename.isNotBlank()) {
                if (filename.endsWith(".pdf", ignoreCase = true)) filename else "$filename.pdf"
            } else {
                "EnglishMexa_TutorIA_Glosario.pdf"
            }
            saveBase64ToDownloads(base64Data, "application/pdf", cleanName)
        }

        @JavascriptInterface
        fun saveBlob(base64Data: String, mimeType: String?, fileName: String?) {
            saveBase64ToDownloads(base64Data, mimeType, fileName)
        }

        @JavascriptInterface
        fun getBase64FromBlobData(base64Data: String, mimeType: String?, fileName: String?) {
            saveBase64ToDownloads(base64Data, mimeType, fileName)
        }

        // Native Android Print Framework bridge for PDF generation & saving
        @JavascriptInterface
        fun printDocument(jobName: String) {
            runOnUiThread {
                try {
                    val printManager = getSystemService(Context.PRINT_SERVICE) as? PrintManager
                    val cleanJobName = if (jobName.isNotBlank()) jobName.trim() else "Glossary_Study_Guide"
                    val printAdapter: PrintDocumentAdapter = webView.createPrintDocumentAdapter(cleanJobName)
                    val printAttributes = PrintAttributes.Builder()
                        .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                        .setResolution(PrintAttributes.Resolution("pdf", "PDF", 300, 300))
                        .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                        .build()
                    printManager?.print(cleanJobName, printAdapter, printAttributes)
                } catch (e: Throwable) {
                    e.printStackTrace()
                }
            }
        }
    }

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        // La actividad no se destruye ni reinicia ante cambios de orientación (Portrait / Landscape).
        // Se preserva la instancia activa del WebView sin recargas ni pérdida de contexto WebGL o sesiones.
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onRestoreInstanceState(savedInstanceState: Bundle) {
        super.onRestoreInstanceState(savedInstanceState)
        webView.restoreState(savedInstanceState)
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
    }

    override fun onPause() {
        super.onPause()
        webView.onPause()
        tts?.stop()
    }

    override fun onDestroy() {
        cancelStartupWatchdogs()
        try {
            unregisterReceiver(downloadCompleteReceiver)
        } catch (_: Throwable) {}
        webView.destroy()
        tts?.stop()
        tts?.shutdown()
        super.onDestroy()
    }
}
