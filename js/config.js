/**
 * MasterENG — Configuración Global de Aplicaciones Externas y Ecosistema Móvil
 * Permite actualizar fácilmente links, versiones y metadatos de apps complementarias.
 */
const EXTERNAL_APPS = {
  bubbleTranslator: {
    id: "bubble_translator",
    name: "English Bubble Translator",
    version: "Versión Beta",
    badge: "BETA",
    url: "https://www.mediafire.com/file/lsq6i05aycicsxz/english-bubble-translator-latest.apk/file",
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
  window.EXTERNAL_APPS = EXTERNAL_APPS;

  /**
   * Disparador global para descarga directa de la APK
   * @param {string} appKey - Clave de la aplicación (por defecto 'bubbleTranslator')
   */
  window.downloadExternalApp = function(appKey, event) {
    if (event) {
      if (typeof event.stopPropagation === 'function') event.stopPropagation();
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
  };

  /**
   * Actualiza dinámicamente cualquier elemento UI enlazado a la configuración
   */
  window.syncExternalAppsUI = function() {
    const app = window.EXTERNAL_APPS && window.EXTERNAL_APPS.bubbleTranslator;
    if (!app) return;

    const downloadLinks = document.querySelectorAll('[data-external-app="bubbleTranslator"], #btnDownloadBubbleApk, #headerDropdownBubbleLink');
    downloadLinks.forEach(el => {
      if (el.tagName === 'A') {
        el.href = app.url;
      }
    });

    const badgeEls = document.querySelectorAll('[data-external-badge="bubbleTranslator"]');
    badgeEls.forEach(el => {
      el.textContent = app.badge || 'BETA';
    });

    const versionEls = document.querySelectorAll('[data-external-version="bubbleTranslator"]');
    versionEls.forEach(el => {
      el.textContent = `${app.platform} • ${app.version}`;
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', window.syncExternalAppsUI);
  } else {
    setTimeout(window.syncExternalAppsUI, 50);
  }
}

// Compatibilidad con módulos de Node.js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { EXTERNAL_APPS };
}
