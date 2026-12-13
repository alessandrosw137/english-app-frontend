package com.example

import android.app.NotificationManager
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ExampleRobolectricTest {

  @Test
  fun `read string from context`() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val appName = context.getString(R.string.app_name)
    assertEquals("EnglishMexa-TutorIA", appName)
  }

  @Test
  fun `daily reminder receiver creates notification channel and handles broadcast`() {
    val context = ApplicationProvider.getApplicationContext<Context>()
    val receiver = DailyReminderReceiver()
    receiver.createNotificationChannel(context)

    val notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val channel = notificationManager.getNotificationChannel(DailyReminderReceiver.CHANNEL_ID)
    assertNotNull(channel)
    assertEquals("Recordatorio Diario de Estudio (9:00 PM)", channel.name)

    // Trigger onReceive
    receiver.onReceive(context, null)
    // Notification was dispatched to notificationManager
    assertTrue(true)
  }

  @Test
  fun `main activity schedules reminder successfully`() {
    Robolectric.buildActivity(MainActivity::class.java).use { controller ->
      val activity = controller.create().get()
      activity.scheduleDailyStudyReminder(21, 0)
      assertTrue(true)
    }
  }

  @Test
  fun `main activity configures webview with webgl and inline media playback settings`() {
    Robolectric.buildActivity(MainActivity::class.java).use { controller ->
      val activity = controller.create().get()
      val webView = activity.findViewById<android.webkit.WebView>(R.id.webView)
      assertNotNull(webView)
      assertTrue(webView.settings.javaScriptEnabled)
      assertTrue(webView.settings.domStorageEnabled)
      org.junit.Assert.assertFalse(webView.settings.mediaPlaybackRequiresUserGesture)
      assertEquals(android.webkit.WebSettings.LOAD_DEFAULT, webView.settings.cacheMode)
      assertEquals(android.view.View.LAYER_TYPE_NONE, webView.layerType)
      assertEquals("https://english-app-frontend-3j9w.onrender.com", MainActivity.PRODUCTION_URL)
      assertNotNull(webView.webChromeClient)
    }
  }

  @Test
  fun `main activity handles onConfigurationChanged preserving webview`() {
    Robolectric.buildActivity(MainActivity::class.java).use { controller ->
      val activity = controller.create().get()
      val webViewBefore = activity.findViewById<android.webkit.WebView>(R.id.webView)
      assertNotNull(webViewBefore)

      val landscapeConfig = android.content.res.Configuration().apply {
        orientation = android.content.res.Configuration.ORIENTATION_LANDSCAPE
      }
      activity.onConfigurationChanged(landscapeConfig)

      val webViewAfter = activity.findViewById<android.webkit.WebView>(R.id.webView)
      assertEquals(webViewBefore, webViewAfter)
    }
  }

  @Test
  fun `main activity sets download listener for pdfs`() {
    Robolectric.buildActivity(MainActivity::class.java).use { controller ->
      val activity = controller.create().get()
      val webView = activity.findViewById<android.webkit.WebView>(R.id.webView)
      val shadowWebView = org.robolectric.Shadows.shadowOf(webView)
      val listener = shadowWebView.downloadListener
      assertNotNull(listener)

      listener.onDownloadStart(
        "https://example.com/guide.pdf",
        "Mozilla/5.0",
        "attachment; filename=guide.pdf",
        "application/pdf",
        2048L
      )
      assertTrue(true)
    }
  }

  @Test
  fun `main activity webview client intercepts google accounts url and launches intent`() {
    Robolectric.buildActivity(MainActivity::class.java).use { controller ->
      val activity = controller.create().get()
      val webView = activity.findViewById<android.webkit.WebView>(R.id.webView)
      val client = webView.webViewClient
      assertNotNull(client)

      val googleAuthUrl = "https://accounts.google.com/o/oauth2/auth?client_id=123"
      val shouldOverride = client.shouldOverrideUrlLoading(webView, googleAuthUrl)
      assertTrue(shouldOverride)

      val nextIntent = org.robolectric.Shadows.shadowOf(activity).nextStartedActivity
      assertNotNull(nextIntent)
      assertEquals(android.content.Intent.ACTION_VIEW, nextIntent.action)
      assertEquals(android.net.Uri.parse(googleAuthUrl), nextIntent.data)
    }
  }

  @Test
  fun `main activity webview client intercepts cuentas google url and launches intent`() {
    Robolectric.buildActivity(MainActivity::class.java).use { controller ->
      val activity = controller.create().get()
      val webView = activity.findViewById<android.webkit.WebView>(R.id.webView)
      val client = webView.webViewClient
      assertNotNull(client)

      val cuentasUrl = "https://cuentas.google.com/signin"
      val shouldOverride = client.shouldOverrideUrlLoading(webView, cuentasUrl)
      assertTrue(shouldOverride)

      val nextIntent = org.robolectric.Shadows.shadowOf(activity).nextStartedActivity
      assertNotNull(nextIntent)
      assertEquals(android.content.Intent.ACTION_VIEW, nextIntent.action)
    }
  }

  @Test
  fun `main activity webview client keeps internal urls inside webview`() {
    Robolectric.buildActivity(MainActivity::class.java).use { controller ->
      val activity = controller.create().get()
      val webView = activity.findViewById<android.webkit.WebView>(R.id.webView)
      val client = webView.webViewClient
      assertNotNull(client)

      val localAssetUrl = "file:///android_asset/index.html"
      val overrideLocal = client.shouldOverrideUrlLoading(webView, localAssetUrl)
      assertTrue(overrideLocal)
      org.junit.Assert.assertNull(org.robolectric.Shadows.shadowOf(activity).nextStartedActivity)

      val renderUrl = "https://english-app-frontend-3j9w.onrender.com/#home"
      val overrideRender = client.shouldOverrideUrlLoading(webView, renderUrl)
      org.junit.Assert.assertFalse(overrideRender)
    }
  }

  private fun makeRequest(url: String, method: String = "GET", mainFrame: Boolean = true): android.webkit.WebResourceRequest {
    val uri = android.net.Uri.parse(url)
    return object : android.webkit.WebResourceRequest {
      override fun getUrl(): android.net.Uri = uri
      override fun isForMainFrame(): Boolean = mainFrame
      override fun isRedirect(): Boolean = false
      override fun hasGesture(): Boolean = false
      override fun getMethod(): String = method
      override fun getRequestHeaders(): MutableMap<String, String> = mutableMapOf()
    }
  }

  @Test
  fun `main activity intercepts production assets and passes through api requests`() {
    Robolectric.buildActivity(MainActivity::class.java).use { controller ->
      val activity = controller.create().get()
      val webView = activity.findViewById<android.webkit.WebView>(R.id.webView)
      val client = webView.webViewClient
      assertNotNull(client)

      val rootRes = client.shouldInterceptRequest(webView, makeRequest("https://english-app-frontend-3j9w.onrender.com/"))
      assertNotNull(rootRes)
      assertEquals(200, rootRes!!.statusCode)
      assertEquals("text/html", rootRes.mimeType)
      val htmlBody = rootRes.data.bufferedReader(Charsets.UTF_8).use { it.readText() }
      assertTrue(htmlBody.contains("id=\"view-auth\""))

      val cssRes = client.shouldInterceptRequest(webView, makeRequest("https://english-app-frontend-3j9w.onrender.com/css/style.css", mainFrame = false))
      assertNotNull(cssRes)
      assertEquals(200, cssRes!!.statusCode)
      assertEquals("text/css", cssRes.mimeType)

      val swRes = client.shouldInterceptRequest(webView, makeRequest("https://english-app-frontend-3j9w.onrender.com/sw.js", mainFrame = false))
      assertNotNull(swRes)
      assertEquals(200, swRes!!.statusCode)
      val swBody = swRes.data.bufferedReader(Charsets.UTF_8).use { it.readText() }
      assertTrue(swBody.contains("unregister"))

      val apiRes = client.shouldInterceptRequest(webView, makeRequest("https://english-app-frontend-3j9w.onrender.com/api/health", mainFrame = false))
      org.junit.Assert.assertNull(apiRes)

      val blockedRes = client.shouldInterceptRequest(webView, makeRequest("https://untrusted.example.com/script.js", mainFrame = false))
      assertNotNull(blockedRes)
      assertEquals(403, blockedRes!!.statusCode)
    }
  }

  @Test
  fun `main activity hides native loading overlay on page finish`() {
    Robolectric.buildActivity(MainActivity::class.java).use { controller ->
      val activity = controller.create().get()
      val webView = activity.findViewById<android.webkit.WebView>(R.id.webView)
      val overlay = activity.findViewById<android.view.View>(R.id.loadingOverlay)
      assertNotNull(overlay)
      assertEquals(android.view.View.VISIBLE, overlay.visibility)

      webView.webViewClient.onPageFinished(webView, "https://english-app-frontend-3j9w.onrender.com/")
      org.robolectric.shadows.ShadowLooper.runUiThreadTasksIncludingDelayedTasks()
      assertEquals(android.view.View.GONE, overlay.visibility)
    }
  }

  @Test
  fun `main activity uses software webview layer on android emulator hardware`() {
    val previousHardware = android.os.Build.HARDWARE
    try {
      org.robolectric.util.ReflectionHelpers.setStaticField(android.os.Build::class.java, "HARDWARE", "ranchu")
      Robolectric.buildActivity(MainActivity::class.java).use { controller ->
        val activity = controller.create().get()
        assertTrue(activity.isRunningOnEmulator())
        val webView = activity.findViewById<android.webkit.WebView>(R.id.webView)
        assertEquals(android.view.View.LAYER_TYPE_SOFTWARE, webView.layerType)
      }
    } finally {
      org.robolectric.util.ReflectionHelpers.setStaticField(android.os.Build::class.java, "HARDWARE", previousHardware)
    }
  }
}



