/**
 * MasterENG — Portal Cinemático Interactivo: English Bubble Translator
 * Experiencia modal sobria en 3 escenas animadas (CSS/SVG) con soporte
 * de History API (botón Atrás), gestos táctiles, teclado y cumplimiento Play Store/TWA.
 */
(function (global) {
  'use strict';

  const MODAL_ID = 'bubbleTranslatorModal';
  const STYLE_ID = 'bubbleTranslatorPortalStyles';
  const SCENE_DURATION_MS = 4600;

  let currentSceneIdx = 0;
  let lastDirection = 'next';
  let autoTimer = null;
  let isPaused = false;
  let touchStartX = null;
  let touchStartY = null;

  function getAppMeta() {
    const ext = global.EXTERNAL_APPS && global.EXTERNAL_APPS.bubbleTranslator;
    return ext || {
      id: 'bubble_translator',
      name: 'English Bubble Translator',
      version: 'Versión Beta',
      badge: 'BETA',
      url: 'https://www.mediafire.com/file/jwas5jtmuyhdkuj/english-bubble-translator-latest.apk/file',
      officialUrl: 'https://english-app-frontend-3j9w.onrender.com/#bubble-translator',
      playStoreUrl: 'https://play.google.com/store/apps/developer?id=MasterENG',
      platform: 'Android (APK)'
    };
  }

  function isPlayStoreRestricted() {
    if (typeof global.isPlayStoreRestrictedContext === 'function') {
      return Boolean(global.isPlayStoreRestrictedContext());
    }
    return false;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function isModalVisible() {
    const el = document.getElementById(MODAL_ID);
    if (!el) return false;
    try {
      const cs = global.getComputedStyle ? global.getComputedStyle(el) : null;
      if (cs) return cs.display !== 'none' && cs.visibility !== 'hidden' && !el.classList.contains('hidden');
    } catch (_) {}
    return !el.classList.contains('hidden') && el.style.display !== 'none';
  }

  const SCENES = [
    {
      id: 'scene-edge',
      eyebrow: 'Escena 1 de 3 • Presencia Discreta',
      title: 'Tu traductor vive en cualquier pantalla',
      subtitle: 'Mientras chateas, juegas o navegas en inglés, la burbuja flotante permanece discreta en el borde sin interrumpir tu actividad.',
      accent: '#38bdf8',
      accentSoft: 'rgba(56, 189, 248, 0.16)',
      renderStage: function () {
        return `
          <div class="btp-stage-box btp-stage-scene1">
            <svg viewBox="0 0 380 218" class="btp-svg-stage" aria-hidden="true">
              <defs>
                <linearGradient id="btpBg1" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#0b1324" />
                  <stop offset="100%" stop-color="#070c16" />
                </linearGradient>
                <radialGradient id="btpOrbGrad1" cx="32%" cy="28%" r="72%">
                  <stop offset="0%" stop-color="#bae6fd" />
                  <stop offset="50%" stop-color="#0ea5e9" />
                  <stop offset="100%" stop-color="#2563eb" />
                </radialGradient>
              </defs>
              <rect width="380" height="218" fill="url(#btpBg1)" />
              <circle cx="290" cy="86" r="78" fill="#38bdf8" opacity="0.07" />
              <circle cx="96" cy="176" r="64" fill="#6366f1" opacity="0.07" />

              <!-- Teléfono simulado con app externa (Chat / Gaming en inglés) -->
              <g transform="translate(96, 14)">
                <rect x="0" y="0" width="188" height="190" rx="22" fill="#0d1424" stroke="rgba(148,163,184,0.28)" stroke-width="1.5" />
                <!-- Notch + barra de estado -->
                <rect x="68" y="8" width="52" height="5" rx="2.5" fill="#1e293b" />
                <text x="16" y="15" fill="#64748b" font-size="7" font-weight="700" font-family="system-ui,sans-serif">9:41</text>
                <rect x="156" y="10" width="14" height="6" rx="2" fill="none" stroke="#64748b" stroke-width="1" />
                <rect x="158" y="12" width="9" height="2" rx="1" fill="#38bdf8" />

                <!-- Encabezado de app externa -->
                <rect x="10" y="22" width="168" height="24" rx="8" fill="rgba(255,255,255,0.04)" />
                <circle cx="23" cy="34" r="6.5" fill="#6366f1" />
                <text x="23" y="36.5" text-anchor="middle" fill="#fff" font-size="6.5" font-weight="800" font-family="system-ui,sans-serif">M</text>
                <text x="35" y="32.5" fill="#e2e8f0" font-size="7.5" font-weight="700" font-family="system-ui,sans-serif">Maya • Squad Chat</text>
                <text x="35" y="41.5" fill="#10b981" font-size="6" font-weight="600" font-family="system-ui,sans-serif">● En línea</text>

                <!-- Burbuja de mensaje 1 (inglés natural) -->
                <g class="btp-msg-in" style="animation-delay:0.15s">
                  <rect x="12" y="54" width="136" height="40" rx="11" fill="#172033" stroke="rgba(148,163,184,0.16)" stroke-width="1" />
                  <text x="20" y="69" fill="#f1f5f9" font-size="7.5" font-weight="600" font-family="system-ui,sans-serif">Wait—did you really</text>
                  <text x="20" y="82" fill="#f1f5f9" font-size="7.5" font-weight="600" font-family="system-ui,sans-serif">pull off that comeback?</text>
                </g>

                <!-- Burbuja de mensaje 2 -->
                <g class="btp-msg-in" style="animation-delay:0.45s">
                  <rect x="12" y="101" width="122" height="32" rx="11" fill="#172033" stroke="rgba(148,163,184,0.16)" stroke-width="1" />
                  <text x="20" y="115" fill="#cbd5e1" font-size="7.2" font-weight="500" font-family="system-ui,sans-serif">Let me catch my breath</text>
                  <text x="20" y="126" fill="#cbd5e1" font-size="7.2" font-weight="500" font-family="system-ui,sans-serif">for a second! 🔥</text>
                </g>

                <!-- Campo de escritura simulado -->
                <rect x="12" y="156" width="164" height="22" rx="11" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.08)" stroke-width="1" />
                <text x="22" y="170" fill="#64748b" font-size="7" font-family="system-ui,sans-serif">Escribe un mensaje...</text>

                <!-- Burbuja flotante entrando discretamente en el borde derecho -->
                <g class="btp-orb-dock-in" transform="translate(174, 86)">
                  <circle cx="0" cy="0" r="24" fill="#38bdf8" opacity="0.18" class="btp-orb-halo" />
                  <circle cx="0" cy="0" r="16" fill="url(#btpOrbGrad1)" stroke="#e0f2fe" stroke-width="1.4" />
                  <ellipse cx="-4.5" cy="-5.5" rx="5" ry="2.8" fill="#ffffff" opacity="0.38" transform="rotate(-24 -4.5 -5.5)" />
                  <text x="0" y="3" text-anchor="middle" fill="#ffffff" font-size="8.2" font-weight="900" font-family="system-ui,sans-serif">A⇄文</text>
                </g>
              </g>

              <!-- Etiqueta lateral discreta -->
              <g transform="translate(292, 86)">
                <g class="btp-pill-fade">
                  <rect x="0" y="0" width="76" height="24" rx="12" fill="rgba(15,23,42,0.92)" stroke="rgba(56,189,248,0.42)" stroke-width="1" />
                  <circle cx="11" cy="12" r="3" fill="#38bdf8" class="btp-pulse-soft" />
                  <text x="20" y="15" fill="#bae6fd" font-size="7.5" font-weight="700" font-family="system-ui,sans-serif">Lista al toque</text>
                </g>
              </g>
            </svg>
          </div>
        `;
      }
    },
    {
      id: 'scene-translate',
      eyebrow: 'Escena 2 de 3 • Captura Inteligente',
      title: 'Traducción contextual EN ⇄ ES al instante',
      subtitle: 'Toca la burbuja para capturar el texto en pantalla sin cambiar de app, obteniendo traducción natural y desglose de expresiones.',
      accent: '#22d3ee',
      accentSoft: 'rgba(34, 211, 238, 0.16)',
      renderStage: function () {
        return `
          <div class="btp-stage-box btp-stage-scene2">
            <svg viewBox="0 0 380 218" class="btp-svg-stage" aria-hidden="true">
              <defs>
                <linearGradient id="btpBg2" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stop-color="#091524" />
                  <stop offset="100%" stop-color="#060d18" />
                </linearGradient>
                <radialGradient id="btpOrbGrad2" cx="32%" cy="28%" r="72%">
                  <stop offset="0%" stop-color="#a5f3fc" />
                  <stop offset="55%" stop-color="#06b6d4" />
                  <stop offset="100%" stop-color="#2563eb" />
                </radialGradient>
                <linearGradient id="btpBeam2" x1="100%" y1="50%" x2="0%" y2="50%">
                  <stop offset="0%" stop-color="#22d3ee" stop-opacity="0.5" />
                  <stop offset="100%" stop-color="#22d3ee" stop-opacity="0.04" />
                </linearGradient>
              </defs>
              <rect width="380" height="218" fill="url(#btpBg2)" />

              <!-- Teléfono con escaneo en vivo y popover contextual -->
              <g transform="translate(80, 12)">
                <rect x="0" y="0" width="220" height="194" rx="22" fill="#0d1526" stroke="rgba(56,189,248,0.34)" stroke-width="1.5" />
                <rect x="84" y="8" width="52" height="4.5" rx="2.2" fill="#1e293b" />

                <!-- Mensaje original capturado con highlight en "pull off" -->
                <rect x="14" y="22" width="160" height="44" rx="11" fill="#141e33" stroke="rgba(34,211,238,0.45)" stroke-width="1.2" />
                <rect x="14" y="22" width="160" height="44" rx="11" fill="none" stroke="#22d3ee" stroke-width="1.4" class="btp-scan-outline" />
                <text x="22" y="38" fill="#cbd5e1" font-size="7.6" font-weight="600" font-family="system-ui,sans-serif">Wait—did you really</text>
                <!-- Highlight sobre phrasal verb -->
                <rect x="20" y="43" width="38" height="14" rx="4" fill="rgba(34,211,238,0.22)" stroke="rgba(34,211,238,0.55)" stroke-width="0.9" />
                <text x="23" y="53" fill="#67e8f9" font-size="7.6" font-weight="800" font-family="system-ui,sans-serif">pull off</text>
                <text x="62" y="53" fill="#f1f5f9" font-size="7.6" font-weight="600" font-family="system-ui,sans-serif">that comeback?</text>

                <!-- Línea de escaneo animada -->
                <line x1="18" y1="24" x2="170" y2="24" stroke="#67e8f9" stroke-width="1.8" stroke-linecap="round" class="btp-scan-line" />

                <!-- Haz desde la burbuja hacia el mensaje -->
                <polygon points="174,30 202,42 202,52 174,60" fill="url(#btpBeam2)" class="btp-beam-pulse" />

                <!-- Burbuja activa en borde derecho -->
                <g transform="translate(204, 46)">
                  <circle cx="0" cy="0" r="19" fill="#22d3ee" opacity="0.2" class="btp-orb-halo" />
                  <circle cx="0" cy="0" r="13.5" fill="url(#btpOrbGrad2)" stroke="#cffafe" stroke-width="1.3" />
                  <text x="0" y="3" text-anchor="middle" fill="#ffffff" font-size="7.2" font-weight="900" font-family="system-ui,sans-serif">IA</text>
                </g>

                <!-- Tarjeta flotante de traducción contextual + desglose inteligente -->
                <g class="btp-card-pop" transform="translate(14, 76)">
                  <rect x="0" y="0" width="192" height="104" rx="14" fill="#091322" stroke="#22d3ee" stroke-width="1.35" />
                  <!-- Cabecera EN ⇄ ES -->
                  <rect x="10" y="10" width="54" height="15" rx="7.5" fill="rgba(34,211,238,0.16)" />
                  <text x="19" y="20" fill="#67e8f9" font-size="7.2" font-weight="800" font-family="system-ui,sans-serif">EN ⇄ ES</text>
                  <text x="182" y="20" text-anchor="end" fill="#64748b" font-size="6.8" font-weight="700" font-family="system-ui,sans-serif">Contexto IA</text>

                  <!-- Traducción natural -->
                  <text x="10" y="42" fill="#f8fafc" font-size="8.7" font-weight="800" font-family="system-ui,sans-serif">¿De verdad lograste esa</text>
                  <text x="10" y="54" fill="#f8fafc" font-size="8.7" font-weight="800" font-family="system-ui,sans-serif">remontada?</text>

                  <!-- Separador -->
                  <line x1="10" y1="63" x2="182" y2="63" stroke="rgba(255,255,255,0.08)" stroke-width="1" />

                  <!-- Desglose inteligente -->
                  <rect x="10" y="70" width="172" height="25" rx="8" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.07)" stroke-width="0.9" />
                  <rect x="16" y="76" width="44" height="13" rx="4.5" fill="rgba(245,158,11,0.18)" />
                  <text x="38" y="85" text-anchor="middle" fill="#fcd34d" font-size="6.8" font-weight="800" font-family="system-ui,sans-serif">pull off</text>
                  <text x="66" y="85" fill="#cbd5e1" font-size="7" font-weight="600" font-family="system-ui,sans-serif">Lograr algo difícil (Phrasal)</text>
                </g>
              </g>
            </svg>
          </div>
        `;
      }
    },
    {
      id: 'scene-download',
      eyebrow: 'Escena 3 de 3 • Ecosistema MasterENG',
      title: 'English Bubble Translator para Android',
      subtitle: 'Lleva la traducción contextual inteligente a todas tus apps diarias con una experiencia ligera, segura y siempre actualizada.',
      accent: '#f59e0b',
      accentSoft: 'rgba(245, 158, 11, 0.16)',
      renderStage: function () {
        const app = getAppMeta();
        const restricted = isPlayStoreRestricted();
        const versionLabel = restricted
          ? `Google Play • ${app.version || 'Versión Beta'}`
          : `${app.platform || 'Android (APK)'} • ${app.version || 'Versión Beta'}`;

        const ctaHtml = restricted
          ? `
            <a id="bubblePortalDownloadBtn"
               href="${escapeHtml(app.playStoreUrl || app.officialUrl)}"
               target="_blank"
               rel="noopener noreferrer"
               onclick="event.stopPropagation(); if(typeof window.showFloatingToast==='function') window.showFloatingToast('Abriendo ficha oficial de English Bubble Translator...', '🫧');"
               class="btp-cta-download btp-cta-playstore">
              <svg class="btp-cta-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
              <span>Ver ficha oficial</span>
            </a>
          `
          : `
            <a id="bubblePortalDownloadBtn"
               href="${escapeHtml(app.url)}"
               target="_blank"
               rel="noopener noreferrer"
               data-external-app="bubbleTranslator"
               onclick="event.stopPropagation(); if(typeof window.downloadExternalApp==='function') window.downloadExternalApp('bubbleTranslator', event);"
               class="btp-cta-download">
              <svg class="btp-cta-ico" viewBox="0 0 24 24" fill="currentColor">
                <path d="M17.523 15.3414c-.5511 0-.9993-.4486-.9993-1.0003 0-.5516.4482-1.0002.9993-1.0002.5516 0 .9998.4486.9998 1.0002 0 .5517-.4482 1.0003-.9998 1.0003m-11.046 0c-.5511 0-.9993-.4486-.9993-1.0003 0-.5516.4482-1.0002.9993-1.0002.5516 0 .9998.4486.9998 1.0002 0 .5517-.4482 1.0003-.9998 1.0003m11.4045-6.02l1.9973-3.4592a.416.416 0 00-.1521-.5676.416.416 0 00-.5676.1521l-2.0223 3.503C15.5902 8.411 13.8559 8.125 12 8.125c-1.856 0-3.5903.286-5.1368.8247L4.841 5.4467a.4161.4161 0 00-.5677-.1521.4157.4157 0 00-.1521.5676l1.9974 3.4592C2.689 11.233.375 14.887.375 19.125h23.25c0-4.238-2.314-7.892-5.7435-9.8036"/>
              </svg>
              <span>Descargar APK</span>
            </a>
          `;

        return `
          <div class="btp-final-panel">
            <div class="btp-final-hero">
              <div class="btp-final-orb" aria-hidden="true">
                <span>A⇄文</span>
              </div>
              <div class="btp-final-meta">
                <div class="btp-final-badges">
                  <span class="btp-badge-pill">MasterENG Companion</span>
                  <span class="btp-badge-beta" data-external-badge="bubbleTranslator">${escapeHtml(app.badge || 'BETA')}</span>
                </div>
                <div class="btp-final-version" data-external-version="bubbleTranslator">${escapeHtml(versionLabel)}</div>
              </div>
            </div>

            <div class="btp-benefits-list">
              <div class="btp-benefit-card">
                <div class="btp-benefit-ico" aria-hidden="true">🫧</div>
                <div>
                  <div class="btp-benefit-title">Traducción sobre cualquier app</div>
                  <div class="btp-benefit-desc">Úsala encima de chats, videojuegos, redes sociales o lecturas sin cambiar de pantalla.</div>
                </div>
              </div>
              <div class="btp-benefit-card">
                <div class="btp-benefit-ico" aria-hidden="true">⚡</div>
                <div>
                  <div class="btp-benefit-title">Sin configurar claves API</div>
                  <div class="btp-benefit-desc">Lista para usar al instante tras instalarla, sin cuentas externas ni ajustes técnicos.</div>
                </div>
              </div>
              <div class="btp-benefit-card">
                <div class="btp-benefit-ico" aria-hidden="true">🔄</div>
                <div>
                  <div class="btp-benefit-title">Actualizaciones automáticas</div>
                  <div class="btp-benefit-desc">Recibe mejoras de precisión, desglose contextual y compatibilidad automáticamente.</div>
                </div>
              </div>
            </div>

            <div class="btp-cta-wrap">
              ${ctaHtml}
              <button type="button" class="btp-replay-inline" onclick="window.replayBubbleTranslatorCinema()">
                ↻ Repetir demostración
              </button>
            </div>
          </div>
        `;
      }
    }
  ];

  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #${MODAL_ID} {
        position: fixed;
        inset: 0;
        z-index: 10050;
        display: none;
        align-items: center;
        justify-content: center;
        padding: max(14px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
        background: rgba(5, 8, 15, 0.84);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        opacity: 0;
        transition: opacity 0.26s ease;
      }
      #${MODAL_ID}.active {
        opacity: 1;
      }
      .btp-dialog {
        position: relative;
        width: 100%;
        max-width: 470px;
        max-height: min(92vh, 710px);
        display: flex;
        flex-direction: column;
        border-radius: 24px;
        background: linear-gradient(168deg, rgba(19, 24, 36, 0.98) 0%, rgba(10, 14, 23, 0.99) 100%);
        border: 1px solid rgba(255, 255, 255, 0.11);
        box-shadow: 0 28px 80px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(56, 189, 248, 0.08) inset;
        overflow: hidden;
        color: #f8fafc;
        transform: translateY(10px) scale(0.985);
        transition: transform 0.34s cubic-bezier(0.22, 1, 0.36, 1);
      }
      #${MODAL_ID}.active .btp-dialog {
        transform: translateY(0) scale(1);
      }
      .btp-story-bars {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 6px;
        padding: 12px 16px 0;
      }
      .btp-story-bar {
        height: 4px !important;
        min-height: 0 !important;
        min-width: 0 !important;
        padding: 0 !important;
        border: none;
        border-radius: 999px !important;
        background: rgba(255, 255, 255, 0.12);
        overflow: hidden;
        cursor: pointer;
        position: relative;
      }
      .btp-story-fill {
        display: block;
        height: 100%;
        width: 0%;
        border-radius: 999px;
        background: linear-gradient(90deg, #38bdf8, #f59e0b);
      }
      .btp-story-bar.is-done .btp-story-fill {
        width: 100%;
      }
      .btp-story-bar.is-current .btp-story-fill {
        width: 100%;
        transform-origin: left center;
        animation: btpBarProgress ${SCENE_DURATION_MS}ms linear forwards;
      }
      .btp-story-bar.is-current.is-static .btp-story-fill,
      .btp-story-bar.is-current.is-paused .btp-story-fill {
        animation: none;
        width: 100%;
      }
      @keyframes btpBarProgress {
        from { transform: scaleX(0); }
        to { transform: scaleX(1); }
      }
      .btp-topbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 11px 16px 9px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.06);
      }
      .btp-eyebrow {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 4px 10px;
        border-radius: 999px;
        font-size: 10.5px;
        font-weight: 700;
        letter-spacing: 0.02em;
        color: var(--btp-accent, #38bdf8);
        background: var(--btp-soft, rgba(56, 189, 248, 0.15));
        border: 1px solid rgba(255, 255, 255, 0.09);
      }
      .btp-top-actions {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .btp-skip-btn {
        background: rgba(255, 255, 255, 0.05);
        border: 1px solid rgba(255, 255, 255, 0.1);
        color: #cbd5e1;
        font-size: 11px;
        font-weight: 700;
        padding: 5px 10px !important;
        min-height: 28px !important;
        min-width: 0 !important;
        border-radius: 9px;
        cursor: pointer;
        transition: background 0.16s ease, color 0.16s ease;
      }
      .btp-skip-btn:hover { background: rgba(255, 255, 255, 0.11); color: #fff; }
      .btp-close-btn {
        width: 28px !important;
        height: 28px !important;
        min-width: 0 !important;
        min-height: 0 !important;
        padding: 0 !important;
        border-radius: 9px;
        border: 1px solid rgba(255, 255, 255, 0.1);
        background: rgba(255, 255, 255, 0.05);
        color: #94a3b8;
        font-size: 13px;
        font-weight: 700;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: background 0.16s ease, color 0.16s ease;
      }
      .btp-close-btn:hover { background: rgba(255, 255, 255, 0.12); color: #fff; }

      .btp-body {
        padding: 14px 16px 12px;
        overflow-y: auto;
        flex: 1;
        -webkit-overflow-scrolling: touch;
      }
      .btp-anim-next { animation: btpSlideNext 0.34s cubic-bezier(0.22, 1, 0.36, 1); }
      .btp-anim-prev { animation: btpSlidePrev 0.34s cubic-bezier(0.22, 1, 0.36, 1); }
      @keyframes btpSlideNext {
        from { opacity: 0; transform: translateX(18px); }
        to { opacity: 1; transform: translateX(0); }
      }
      @keyframes btpSlidePrev {
        from { opacity: 0; transform: translateX(-18px); }
        to { opacity: 1; transform: translateX(0); }
      }

      .btp-stage-box {
        width: 100%;
        border-radius: 16px;
        overflow: hidden;
        border: 1px solid rgba(255, 255, 255, 0.08);
        background: #080e1a;
        margin-bottom: 13px;
        box-shadow: 0 14px 32px rgba(0, 0, 0, 0.35);
      }
      .btp-svg-stage {
        display: block;
        width: 100%;
        height: auto;
      }
      .btp-title {
        font-size: 1.12rem;
        font-weight: 800;
        color: #f8fafc;
        letter-spacing: -0.02em;
        line-height: 1.25;
        margin: 0 0 6px;
      }
      .btp-subtitle {
        font-size: 0.82rem;
        color: #cbd5e1;
        line-height: 1.5;
        margin: 0;
      }

      /* Escena 3: Cierre limpio con beneficios y CTA */
      .btp-final-panel {
        display: flex;
        flex-direction: column;
        gap: 11px;
        margin-bottom: 10px;
      }
      .btp-final-hero {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px 13px;
        border-radius: 16px;
        background: radial-gradient(circle at 12% 20%, rgba(56, 189, 248, 0.16), rgba(15, 23, 42, 0.85) 70%);
        border: 1px solid rgba(56, 189, 248, 0.22);
      }
      .btp-final-orb {
        width: 48px;
        height: 48px;
        border-radius: 16px;
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        background: radial-gradient(circle at 30% 25%, #7dd3fc, #0ea5e9 55%, #2563eb 100%);
        border: 1.5px solid rgba(224, 242, 254, 0.55);
        box-shadow: 0 10px 24px rgba(14, 165, 233, 0.35);
        font-size: 13px;
        font-weight: 900;
        color: #ffffff;
      }
      .btp-final-meta { min-width: 0; }
      .btp-final-badges {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 3px;
      }
      .btp-badge-pill {
        font-size: 10px;
        font-weight: 700;
        color: #bae6fd;
        text-transform: uppercase;
        letter-spacing: 0.05em;
      }
      .btp-badge-beta {
        padding: 2px 6px;
        border-radius: 5px;
        background: rgba(245, 158, 11, 0.18);
        border: 1px solid rgba(245, 158, 11, 0.35);
        color: #fcd34d;
        font-size: 9px;
        font-weight: 800;
        text-transform: uppercase;
      }
      .btp-final-version {
        font-size: 11px;
        color: #94a3b8;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      }
      .btp-benefits-list {
        display: flex;
        flex-direction: column;
        gap: 7px;
      }
      .btp-benefit-card {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        padding: 9px 11px;
        border-radius: 13px;
        background: rgba(255, 255, 255, 0.035);
        border: 1px solid rgba(255, 255, 255, 0.07);
      }
      .btp-benefit-ico {
        width: 28px;
        height: 28px;
        border-radius: 9px;
        background: rgba(56, 189, 248, 0.12);
        border: 1px solid rgba(56, 189, 248, 0.22);
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 13px;
        flex-shrink: 0;
      }
      .btp-benefit-title {
        font-size: 0.8rem;
        font-weight: 700;
        color: #f8fafc;
        line-height: 1.25;
      }
      .btp-benefit-desc {
        font-size: 0.72rem;
        color: #94a3b8;
        line-height: 1.35;
        margin-top: 2px;
      }
      .btp-cta-wrap {
        display: flex;
        flex-direction: column;
        gap: 8px;
        margin-top: 2px;
      }
      .btp-cta-download {
        width: 100%;
        padding: 12px 16px;
        border-radius: 13px;
        background: linear-gradient(135deg, #f59e0b 0%, #fbbf24 100%);
        color: #090d16;
        font-size: 0.85rem;
        font-weight: 800;
        text-decoration: none;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        box-shadow: 0 12px 26px rgba(245, 158, 11, 0.28);
        transition: filter 0.16s ease, transform 0.14s ease;
        cursor: pointer;
      }
      .btp-cta-download:hover { filter: brightness(1.06); }
      .btp-cta-download:active { transform: scale(0.98); }
      .btp-cta-download.btp-cta-playstore {
        background: linear-gradient(135deg, #0ea5e9 0%, #38bdf8 100%);
        box-shadow: 0 12px 26px rgba(14, 165, 233, 0.28);
      }
      .btp-cta-ico { width: 17px; height: 17px; flex-shrink: 0; }
      .btp-replay-inline {
        background: transparent;
        border: none;
        color: #94a3b8;
        font-size: 11.5px;
        font-weight: 600;
        padding: 5px 10px !important;
        min-width: 0 !important;
        min-height: 28px !important;
        cursor: pointer;
        border-radius: 8px;
        transition: color 0.16s ease;
      }
      .btp-replay-inline:hover { color: #e2e8f0; }

      .btp-footer {
        padding: 11px 16px 13px;
        background: rgba(8, 11, 18, 0.94);
        border-top: 1px solid rgba(255, 255, 255, 0.07);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      .btp-dots {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .btp-dot {
        width: 7px !important;
        height: 7px !important;
        min-width: 0 !important;
        min-height: 0 !important;
        padding: 0 !important;
        border: none;
        border-radius: 999px !important;
        background: rgba(148, 163, 184, 0.35);
        cursor: pointer;
        transition: width 0.26s cubic-bezier(0.22, 1, 0.36, 1), background 0.2s ease;
      }
      .btp-dot.is-active {
        width: 22px !important;
        background: var(--btp-accent, #38bdf8);
      }
      .btp-btn-ghost {
        padding: 8px 12px !important;
        min-width: 0 !important;
        min-height: 34px !important;
        border-radius: 10px;
        background: rgba(255, 255, 255, 0.05);
        border: 1px solid rgba(255, 255, 255, 0.1);
        color: #e2e8f0;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
        transition: background 0.16s ease;
      }
      .btp-btn-ghost:hover { background: rgba(255, 255, 255, 0.1); }
      .btp-btn-next {
        padding: 8px 15px !important;
        min-width: 0 !important;
        min-height: 34px !important;
        border-radius: 10px;
        border: none;
        background: var(--btp-accent, #38bdf8);
        color: #090d16;
        font-size: 12px;
        font-weight: 800;
        cursor: pointer;
        transition: filter 0.16s ease;
      }
      .btp-btn-next:hover { filter: brightness(1.08); }

      /* Coreografía SVG Cinemática */
      @keyframes btpOrbEnter {
        0% { opacity: 0; transform: translate(206px, 86px) scale(0.65); }
        60% { opacity: 1; transform: translate(170px, 86px) scale(1.06); }
        100% { opacity: 1; transform: translate(174px, 86px) scale(1); }
      }
      @keyframes btpHaloBreath {
        0%, 100% { opacity: 0.14; transform: scale(0.92); }
        50% { opacity: 0.34; transform: scale(1.16); }
      }
      @keyframes btpMsgFade {
        from { opacity: 0; transform: translateY(6px); }
        to { opacity: 1; transform: translateY(0); }
      }
      @keyframes btpScanSweep {
        0% { transform: translateY(0); opacity: 0.2; }
        25% { opacity: 0.95; }
        75% { opacity: 0.95; }
        100% { transform: translateY(40px); opacity: 0.15; }
      }
      @keyframes btpCardReveal {
        0% { opacity: 0; transform: translate(14px, 88px) scale(0.96); }
        100% { opacity: 1; transform: translate(14px, 76px) scale(1); }
      }
      @keyframes btpBeamGlow {
        0%, 100% { opacity: 0.55; }
        50% { opacity: 1; }
      }
      .btp-orb-dock-in { animation: btpOrbEnter 0.85s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
      .btp-orb-halo { transform-box: fill-box; transform-origin: center; animation: btpHaloBreath 2.1s ease-in-out infinite; }
      .btp-msg-in { animation: btpMsgFade 0.55s ease-out both; }
      .btp-pill-fade { animation: btpMsgFade 0.7s 0.45s ease-out both; }
      .btp-pulse-soft { transform-box: fill-box; transform-origin: center; animation: btpHaloBreath 1.8s ease-in-out infinite; }
      .btp-scan-line { animation: btpScanSweep 1.7s ease-in-out infinite; }
      .btp-beam-pulse { animation: btpBeamGlow 1.6s ease-in-out infinite; }
      .btp-card-pop { animation: btpCardReveal 0.6s 0.25s cubic-bezier(0.22, 1, 0.36, 1) both; }

      @media (max-width: 440px) {
        .btp-dialog { border-radius: 20px; }
        .btp-body { padding: 12px 14px 10px; }
        .btp-title { font-size: 1.04rem; }
        .btp-subtitle { font-size: 0.79rem; }
      }
      @media (prefers-reduced-motion: reduce) {
        .btp-orb-dock-in, .btp-orb-halo, .btp-scan-line, .btp-beam-pulse, .btp-pulse-soft {
          animation: none !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function clearAutoAdvance() {
    if (autoTimer) {
      clearTimeout(autoTimer);
      autoTimer = null;
    }
  }

  function scheduleAutoAdvance() {
    clearAutoAdvance();
    if (isPaused || currentSceneIdx >= SCENES.length - 1 || !isModalVisible()) return;
    autoTimer = setTimeout(function () {
      if (!isModalVisible() || isPaused) return;
      if (currentSceneIdx < SCENES.length - 1) {
        lastDirection = 'next';
        currentSceneIdx++;
        renderModal();
      }
    }, SCENE_DURATION_MS);
  }

  function ensureModalElement() {
    if (typeof document === 'undefined') return null;
    injectStyles();
    let modal = document.getElementById(MODAL_ID);
    if (!modal) {
      modal = document.createElement('div');
      modal.id = MODAL_ID;
      modal.className = 'hidden';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-label', 'English Bubble Translator — Demostración Interactiva');
      modal.addEventListener('click', function (e) {
        if (e.target === modal) closeBubbleTranslatorPortal();
      });
      modal.addEventListener('touchstart', function (e) {
        if (!e.touches || e.touches.length !== 1) return;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      }, { passive: true });
      modal.addEventListener('touchend', function (e) {
        if (touchStartX === null || !e.changedTouches || !e.changedTouches.length) return;
        const dx = e.changedTouches[0].clientX - touchStartX;
        const dy = e.changedTouches[0].clientY - touchStartY;
        touchStartX = null;
        touchStartY = null;
        if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          if (dx < 0 && currentSceneIdx < SCENES.length - 1) nextBubbleScene();
          else if (dx > 0 && currentSceneIdx > 0) prevBubbleScene();
        }
      }, { passive: true });
      document.body.appendChild(modal);
    }
    return modal;
  }

  function handleKeyDown(e) {
    if (!isModalVisible()) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeBubbleTranslatorPortal();
    } else if (e.key === 'ArrowRight') {
      if (currentSceneIdx < SCENES.length - 1) {
        e.preventDefault();
        nextBubbleScene();
      }
    } else if (e.key === 'ArrowLeft') {
      if (currentSceneIdx > 0) {
        e.preventDefault();
        prevBubbleScene();
      }
    }
  }

  function renderModal() {
    const modal = ensureModalElement();
    if (!modal) return;
    const scene = SCENES[currentSceneIdx] || SCENES[0];
    const isLast = currentSceneIdx === SCENES.length - 1;
    const animClass = lastDirection === 'prev' ? 'btp-anim-prev' : 'btp-anim-next';

    const barsHtml = SCENES.map(function (_, idx) {
      let cls = 'btp-story-bar';
      if (idx < currentSceneIdx) cls += ' is-done';
      else if (idx === currentSceneIdx) {
        cls += ' is-current';
        if (isLast) cls += ' is-static';
        if (isPaused) cls += ' is-paused';
      }
      return `<button type="button" class="${cls}" aria-label="Ir a escena ${idx + 1}" onclick="window.goToBubbleScene(${idx})"><span class="btp-story-fill"></span></button>`;
    }).join('');

    const dotsHtml = SCENES.map(function (_, idx) {
      return `<button type="button" class="btp-dot ${idx === currentSceneIdx ? 'is-active' : ''}" aria-label="Escena ${idx + 1}" onclick="window.goToBubbleScene(${idx})"></button>`;
    }).join('');

    const topActionHtml = isLast
      ? `<button type="button" class="btp-skip-btn" onclick="window.replayBubbleTranslatorCinema()">↻ Repetir</button>`
      : `<button type="button" class="btp-skip-btn" onclick="window.goToBubbleScene(2)">Saltar →</button>`;

    const footerRightHtml = isLast
      ? `<button type="button" class="btp-btn-ghost" onclick="window.closeBubbleTranslatorPortal()">Cerrar</button>`
      : `<button type="button" class="btp-btn-next" onclick="window.nextBubbleScene()">Siguiente →</button>`;

    const footerLeftHtml = currentSceneIdx > 0
      ? `<button type="button" class="btp-btn-ghost" onclick="window.prevBubbleScene()">← Anterior</button>`
      : `<span style="font-size:11px;color:#64748b;font-weight:600;min-width:72px;">${currentSceneIdx + 1} / ${SCENES.length}</span>`;

    modal.innerHTML = `
      <div class="btp-dialog" style="--btp-accent:${scene.accent};--btp-soft:${scene.accentSoft};">
        <div class="btp-story-bars">${barsHtml}</div>
        <div class="btp-topbar">
          <span class="btp-eyebrow">${escapeHtml(scene.eyebrow)}</span>
          <div class="btp-top-actions">
            ${topActionHtml}
            <button type="button" class="btp-close-btn" aria-label="Cerrar demostración" onclick="window.closeBubbleTranslatorPortal()">✕</button>
          </div>
        </div>

        <div class="btp-body">
          <div class="${animClass}">
            ${isLast
              ? `<h2 class="btp-title" style="margin-bottom:4px;">${escapeHtml(scene.title)}</h2>
                 <p class="btp-subtitle" style="margin-bottom:12px;">${escapeHtml(scene.subtitle)}</p>
                 ${scene.renderStage()}`
              : `${scene.renderStage()}
                 <h2 class="btp-title">${escapeHtml(scene.title)}</h2>
                 <p class="btp-subtitle">${escapeHtml(scene.subtitle)}</p>`}
          </div>
        </div>

        <div class="btp-footer">
          ${footerLeftHtml}
          <div class="btp-dots">${dotsHtml}</div>
          ${footerRightHtml}
        </div>
      </div>
    `;

    scheduleAutoAdvance();
  }

  function openBubbleTranslatorPortal(opts) {
    const options = opts || {};
    if (typeof global.closeAllModals === 'function') {
      try { global.closeAllModals(); } catch (_) {}
    }
    const modal = ensureModalElement();
    if (!modal) return false;

    clearAutoAdvance();
    isPaused = false;
    lastDirection = 'next';
    currentSceneIdx = Math.max(0, Math.min(SCENES.length - 1, Number(options.scene) || 0));

    modal.classList.remove('hidden');
    modal.classList.add('active');
    modal.style.setProperty('display', 'flex', 'important');
    modal.setAttribute('aria-hidden', 'false');

    renderModal();
    document.removeEventListener('keydown', handleKeyDown);
    document.addEventListener('keydown', handleKeyDown);

    if (global.MasterHistory && typeof global.MasterHistory.pushModal === 'function') {
      global.MasterHistory.pushModal(MODAL_ID);
    }
    return true;
  }

  function closeBubbleTranslatorPortal(opts) {
    const options = opts || {};
    clearAutoAdvance();
    document.removeEventListener('keydown', handleKeyDown);

    const modal = document.getElementById(MODAL_ID);
    const wasVisible = isModalVisible();
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('active');
      modal.style.setProperty('display', 'none', 'important');
      modal.setAttribute('aria-hidden', 'true');
    }

    if (wasVisible && !options.fromPopstate && global.MasterHistory && typeof global.MasterHistory.syncBackFromUI === 'function') {
      global.MasterHistory.syncBackFromUI('modal', MODAL_ID);
    }
  }

  function nextBubbleScene() {
    if (currentSceneIdx < SCENES.length - 1) {
      lastDirection = 'next';
      currentSceneIdx++;
      renderModal();
    }
  }

  function prevBubbleScene() {
    if (currentSceneIdx > 0) {
      lastDirection = 'prev';
      currentSceneIdx--;
      renderModal();
    }
  }

  function goToBubbleScene(idx) {
    const target = Math.max(0, Math.min(SCENES.length - 1, Number(idx) || 0));
    lastDirection = target < currentSceneIdx ? 'prev' : 'next';
    currentSceneIdx = target;
    renderModal();
  }

  function replayBubbleTranslatorCinema() {
    isPaused = false;
    lastDirection = 'prev';
    currentSceneIdx = 0;
    renderModal();
  }

  function handleBubbleTranslatorBackNavigation() {
    if (!isModalVisible()) return 'not_open';
    closeBubbleTranslatorPortal({ fromPopstate: true });
    return 'closed';
  }

  function refreshBubbleTranslatorPortalCTA() {
    if (isModalVisible() && currentSceneIdx === SCENES.length - 1) {
      renderModal();
    }
  }

  global.openBubbleTranslatorPortal = openBubbleTranslatorPortal;
  global.closeBubbleTranslatorPortal = closeBubbleTranslatorPortal;
  global.nextBubbleScene = nextBubbleScene;
  global.prevBubbleScene = prevBubbleScene;
  global.goToBubbleScene = goToBubbleScene;
  global.replayBubbleTranslatorCinema = replayBubbleTranslatorCinema;
  global.handleBubbleTranslatorBackNavigation = handleBubbleTranslatorBackNavigation;
  global.refreshBubbleTranslatorPortalCTA = refreshBubbleTranslatorPortalCTA;
  global.BubbleTranslatorPortal = {
    MODAL_ID,
    SCENES_COUNT: SCENES.length,
    open: openBubbleTranslatorPortal,
    close: closeBubbleTranslatorPortal,
    next: nextBubbleScene,
    prev: prevBubbleScene,
    goTo: goToBubbleScene,
    replay: replayBubbleTranslatorCinema,
    handleBack: handleBubbleTranslatorBackNavigation
  };
})(typeof window !== 'undefined' ? window : globalThis);
