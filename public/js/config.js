/**
 * MasterENG — Configuración Global de Distribución, Cumplimiento y Ecosistema Móvil
 * Permite alternar fácilmente entre versión Google Play Store (sin enlaces a APKs externos)
 * y distribución web directa, además de actualizar metadatos de apps complementarias.
 */

// Bandera global de compilación para Google Play Store:
// true  -> Oculta banners y bloquea enlaces directos a APKs externos (MediaFire / sideloading).
// false -> Muestra el módulo promocional y descargas APK para la versión web.
const IS_PLAY_STORE_BUILD = true;

const EXTERNAL_APPS = {
  bubbleTranslator: {
    id: "bubble_translator",
    name: "English Bubble Translator",
    version: "Versión Beta",
    badge: "BETA",
    url: "https://www.mediafire.com/file/jwas5jtmuyhdkuj/english-bubble-translator-latest.apk/file",
    title: "¡Mejora tu inglés en cualquier app!",
    subtitle: "Descarga nuestra App Complementaria",
    description: "Traduce al instante sobre cualquier aplicación con nuestra burbuja flotante impulsada por IA.",
    icon: "🫧",
    platform: "Android (APK)",
    features: [
      "Burbuja flotante siempre accesible en pantalla sobre cualquier app",
      "Traducción contextual instantánea impulsada por IA",
      "Pronunciación natural y captura de texto en vivo"
    ]
  }
};

// Exposición global en window
if (typeof window !== 'undefined') {
  window.IS_PLAY_STORE_BUILD = IS_PLAY_STORE_BUILD;
  window.EXTERNAL_APPS = EXTERNAL_APPS;

  /**
   * Disparador global para descarga directa de la APK (bloqueado en Play Store Build)
   * @param {string} appKey - Clave de la aplicación (por defecto 'bubbleTranslator')
   */
  window.downloadExternalApp = function(appKey, event) {
    if (event && typeof event.stopPropagation === 'function') {
      event.stopPropagation();
    }
    if (window.IS_PLAY_STORE_BUILD) {
      if (event && typeof event.preventDefault === 'function') {
        event.preventDefault();
      }
      return false;
    }
    const key = appKey || 'bubbleTranslator';
    const app = window.EXTERNAL_APPS && window.EXTERNAL_APPS[key];
    if (app && app.url) {
      if (typeof window.showFloatingToast === 'function') {
        window.showFloatingToast(`Iniciando descarga de ${app.name}... 📲`, '🫧');
      }
      // Evitar pestañas duplicadas si ya es manejado por el atributo href/target del <a>
      const isAnchorTarget = event && event.target && event.target.closest && event.target.closest('a[href][target="_blank"]');
      if (!isAnchorTarget && (!event || !event.target)) {
        const win = window.open(app.url, '_blank', 'noopener,noreferrer');
        if (!win) {
          window.location.href = app.url;
        }
      }
    }
    return true;
  };

  /**
   * Actualiza dinámicamente la visibilidad y atributos de distribución externa
   * según la bandera IS_PLAY_STORE_BUILD.
   */
  window.syncExternalAppsUI = function() {
    const isPlayStore = Boolean(window.IS_PLAY_STORE_BUILD);
    const app = window.EXTERNAL_APPS && window.EXTERNAL_APPS.bubbleTranslator;

    const promoContainers = document.querySelectorAll('#promoBubbleTranslatorCard, #headerDropdownBubbleLink');
    promoContainers.forEach(el => {
      if (isPlayStore) {
        el.classList.add('hidden');
        el.setAttribute('aria-hidden', 'true');
        el.setAttribute('data-play-store-blocked', 'true');
        el.style.setProperty('display', 'none', 'important');
        el.style.setProperty('visibility', 'hidden', 'important');
        el.style.setProperty('pointer-events', 'none', 'important');
      } else {
        el.classList.remove('hidden');
        el.removeAttribute('aria-hidden');
        el.removeAttribute('data-play-store-blocked');
        el.style.removeProperty('display');
        el.style.removeProperty('visibility');
        el.style.removeProperty('pointer-events');
      }
    });

    const downloadLinks = document.querySelectorAll('[data-external-app="bubbleTranslator"], #btnDownloadBubbleApk, #headerDropdownBubbleLink, a[href*="mediafire.com"], a[href*=".apk"]');
    downloadLinks.forEach(el => {
      if (isPlayStore) {
        if (el.tagName === 'A') {
          const curHref = el.getAttribute('href');
          if (curHref && curHref !== '#') {
            el.setAttribute('data-original-href', curHref);
          }
          el.removeAttribute('href');
        }
        el.classList.add('hidden');
        el.setAttribute('aria-hidden', 'true');
        el.style.setProperty('display', 'none', 'important');
      } else if (app) {
        if (el.tagName === 'A') {
          el.href = el.getAttribute('data-original-href') || app.url;
        }
        el.classList.remove('hidden');
        el.removeAttribute('aria-hidden');
        el.style.removeProperty('display');
      }
    });

    if (!isPlayStore && app) {
      const badgeEls = document.querySelectorAll('[data-external-badge="bubbleTranslator"]');
      badgeEls.forEach(el => {
        el.textContent = app.badge || 'BETA';
      });

      const versionEls = document.querySelectorAll('[data-external-version="bubbleTranslator"]');
      versionEls.forEach(el => {
        el.textContent = `${app.platform} • ${app.version}`;
      });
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
