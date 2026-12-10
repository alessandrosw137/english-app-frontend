/**
 * MasterENG — Configuración Global de Distribución, Cumplimiento y Ecosistema Móvil
 * Permite alternar fácilmente entre versión Google Play Store (sin enlaces a APKs externos)
 * y distribución web directa, además de actualizar metadatos de apps complementarias.
 */

// Bandera global de compilación para Google Play Store:
// true  -> Oculta banners y bloquea enlaces directos a APKs externos (MediaFire / sideloading).
// false -> Muestra el módulo promocional y descargas APK para la versión web.
const IS_PLAY_STORE_BUILD = true;
const REMOTE_VOCAB_AUDIO_BASE = 'https://english-app-frontend-3j9w.onrender.com/audio/vocab/';

const EXTERNAL_APPS = {
  bubbleTranslator: {
    id: "bubble_translator",
    name: "English Bubble Translator",
    version: "Versión Beta",
    badge: "BETA",
    url: "https://www.mediafire.com/file/jwas5jtmuyhdkuj/english-bubble-translator-latest.apk/file",
    officialUrl: "https://english-app-frontend-3j9w.onrender.com/#bubble-translator",
    playStoreUrl: "https://play.google.com/store/apps/developer?id=MasterENG",
    title: "¡Mejora tu inglés en cualquier app!",
    subtitle: "App Complementaria del Ecosistema",
    description: "Traduce al instante sobre cualquier aplicación con nuestra burbuja flotante impulsada por IA.",
    icon: "🫧",
    platform: "Android (APK)",
    features: [
      "Traducción sobre cualquier app (chats, juegos, redes y lecturas)",
      "Sin configurar claves API: lista para usar desde el primer segundo",
      "Actualizaciones automáticas y desglose contextual inteligente (EN ⇄ ES)"
    ]
  }
};

// Detección de entorno TWA / Android Play Store vs Web/PWA estándar
function isRunningInsidePlayStoreTwa() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search || '');
    if (params.get('source') === 'twa' || params.get('playstore') === '1') return true;
    const ref = (typeof document !== 'undefined' && document.referrer) ? String(document.referrer) : '';
    if (ref.startsWith('android-app://')) return true;
    const ua = String(navigator.userAgent || '');
    if (/\bwv\b/i.test(ua) && /Android/i.test(ua)) return true;
    if (window.ReactNativeWebView || window.AndroidInterface || window.Capacitor) return true;
  } catch (_) {}
  return false;
}

// Exposición global en window
if (typeof window !== 'undefined') {
  window.IS_PLAY_STORE_BUILD = IS_PLAY_STORE_BUILD;
  window.REMOTE_VOCAB_AUDIO_BASE = REMOTE_VOCAB_AUDIO_BASE;
  window.EXTERNAL_APPS = EXTERNAL_APPS;

  /**
   * Resuelve URLs local y remota de producción para un término/clave .wav de vocabulario.
   */
  window.resolveVocabAudioCandidates = function(cleanKeyOrPath) {
    const raw = String(cleanKeyOrPath || '').trim();
    if (!raw) return [];
    const filename = raw.endsWith('.wav')
      ? raw.split('/').pop()
      : raw.toLowerCase().replace(/[^a-z0-9_-]/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '') + '.wav';
    if (!filename || filename === '.wav') return [];
    const localUrl = 'audio/vocab/' + filename;
    const remoteUrl = REMOTE_VOCAB_AUDIO_BASE + filename;
    if (window.location && window.location.origin === 'https://english-app-frontend-3j9w.onrender.com') {
      return [localUrl];
    }
    return [localUrl, remoteUrl];
  };

  /**
   * Reproduce un audio .wav intentando primero el bundle local y luego la URL remota de producción,
   * cayendo al fallback (SpeechSynthesis) solo si ambas fuentes fallan.
   */
  window.playVocabAudioWithFallback = function(cleanKeyOrPath, options) {
    const opts = options || {};
    const candidates = window.resolveVocabAudioCandidates(cleanKeyOrPath);
    const onFallback = typeof opts.onFallback === 'function' ? opts.onFallback : function() {};
    const onAudioChange = typeof opts.onAudioChange === 'function' ? opts.onAudioChange : function() {};
    const isStale = typeof opts.isStale === 'function' ? opts.isStale : function() { return false; };

    if (!candidates.length || typeof Audio === 'undefined') {
      onFallback();
      return null;
    }

    function tryIndex(idx) {
      if (isStale()) return;
      if (idx >= candidates.length) {
        onAudioChange(null);
        onFallback();
        return;
      }
      try {
        const audio = new Audio(candidates[idx]);
        if (typeof opts.volume === 'number') audio.volume = opts.volume;
        onAudioChange(audio);
        let settled = false;
        const advance = function() {
          if (settled) return;
          settled = true;
          tryIndex(idx + 1);
        };
        audio.onerror = advance;
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(advance);
        }
      } catch (_) {
        tryIndex(idx + 1);
      }
    }

    tryIndex(0);
    return true;
  };
  window.isRunningInsidePlayStoreTwa = isRunningInsidePlayStoreTwa;

  /**
   * Indica si se debe aplicar el modo estricto de Google Play Store (sin enlaces directos a .apk).
   * Activo cuando IS_PLAY_STORE_BUILD === true y la app corre dentro de TWA/Android Play Store
   * (o si se activa explícitamente FORCE_PLAY_STORE_STRICT).
   */
  window.isPlayStoreRestrictedContext = function() {
    if (!window.IS_PLAY_STORE_BUILD) return false;
    if (window.FORCE_PLAY_STORE_STRICT === true) return true;
    return isRunningInsidePlayStoreTwa();
  };

  /**
   * Disparador global para descarga directa de la APK (abre una sola pestaña).
   * En contexto estricto de Play Store/TWA evita descargas directas .apk y redirige a ficha oficial.
   * @param {string} appKey - Clave de la aplicación (por defecto 'bubbleTranslator')
   */
  window.downloadExternalApp = function(appKey, event) {
    if (event && typeof event.stopPropagation === 'function') {
      event.stopPropagation();
    }
    const key = appKey || 'bubbleTranslator';
    const app = window.EXTERNAL_APPS && window.EXTERNAL_APPS[key];
    if (!app) return false;

    const isAnchorTarget = Boolean(event && event.target && event.target.closest && event.target.closest('a[href][target="_blank"]'));

    if (window.isPlayStoreRestrictedContext()) {
      if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
      }
      if (typeof window.showFloatingToast === 'function') {
        window.showFloatingToast('Consulta la ficha oficial de English Bubble Translator en Google Play.', '🫧');
      }
      const safeUrl = app.playStoreUrl || app.officialUrl;
      if (safeUrl) {
        window.open(safeUrl, '_blank', 'noopener,noreferrer');
      }
      return false;
    }

    if (app.url) {
      if (typeof window.showFloatingToast === 'function') {
        window.showFloatingToast(`Abriendo descarga de ${app.name}... 📲`, '🫧');
      }
      // Evitar pestañas duplicadas si el clic ya proviene de un <a href="..." target="_blank">
      if (!isAnchorTarget) {
        const win = window.open(app.url, '_blank', 'noopener,noreferrer');
        if (!win) {
          window.location.href = app.url;
        }
      }
    }
    return true;
  };

  /**
   * Actualiza dinámicamente atributos de distribución externa según IS_PLAY_STORE_BUILD y entorno TWA.
   */
  window.syncExternalAppsUI = function() {
    const isRestricted = typeof window.isPlayStoreRestrictedContext === 'function'
      ? window.isPlayStoreRestrictedContext()
      : Boolean(window.IS_PLAY_STORE_BUILD);
    const app = window.EXTERNAL_APPS && window.EXTERNAL_APPS.bubbleTranslator;

    // Mantener oculto cualquier banner heredado si existiera
    const legacyPromo = document.getElementById('promoBubbleTranslatorCard');
    if (legacyPromo) {
      legacyPromo.classList.add('hidden');
      legacyPromo.style.setProperty('display', 'none', 'important');
    }

    // Enlace del menú móvil: siempre abre el portal cinemático discreto (sin enlazar .apk directo)
    const dropdownLink = document.getElementById('headerDropdownBubbleLink');
    if (dropdownLink) {
      dropdownLink.classList.remove('hidden');
      dropdownLink.removeAttribute('aria-hidden');
      dropdownLink.style.removeProperty('display');
      dropdownLink.style.removeProperty('visibility');
      dropdownLink.style.removeProperty('pointer-events');
    }

    const downloadLinks = document.querySelectorAll('[data-external-app="bubbleTranslator"], #btnDownloadBubbleApk');
    downloadLinks.forEach(el => {
      if (!app) return;
      if (isRestricted) {
        if (el.tagName === 'A') {
          el.setAttribute('href', app.playStoreUrl || app.officialUrl);
          el.removeAttribute('data-apk-direct');
        }
      } else {
        if (el.tagName === 'A') {
          el.setAttribute('href', app.url);
          el.setAttribute('data-apk-direct', 'true');
        }
      }
    });

    if (app) {
      const badgeEls = document.querySelectorAll('[data-external-badge="bubbleTranslator"]');
      badgeEls.forEach(el => {
        el.textContent = app.badge || 'BETA';
      });

      const versionEls = document.querySelectorAll('[data-external-version="bubbleTranslator"]');
      versionEls.forEach(el => {
        el.textContent = isRestricted
          ? `Google Play • ${app.version}`
          : `${app.platform} • ${app.version}`;
      });
    }

    if (typeof window.refreshBubbleTranslatorPortalCTA === 'function') {
      try { window.refreshBubbleTranslatorPortalCTA(); } catch (_) {}
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', window.syncExternalAppsUI);
  } else {
    setTimeout(window.syncExternalAppsUI, 0);
  }
}

// Compatibilidad con módulos de Node.js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { IS_PLAY_STORE_BUILD, EXTERNAL_APPS };
}
