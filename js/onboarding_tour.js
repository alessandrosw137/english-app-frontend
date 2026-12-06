/**
 * MasterENG — Sistema de Tutorial Interactivo / Onboarding Animado (v2)
 * Estética editorial moderna (estilo Duolingo / Apple Arcade / Linear):
 *  - 5 pasos breves (<4s de lectura) con micro-escenas SVG animadas y efecto Spotlight real.
 *  - Persistencia clara: `completed`, `never_show_again` (localStorage + perfil backend) y omisión de sesión.
 *  - Soporte nativo de botón Atrás (History API paso a paso), swipe táctil y teclado.
 *  - Cero fugas de memoria y compatibilidad total con áreas seguras móviles y reglas Play Store.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY_STATE = 'mastereng_onboarding_state_v2';
  const STORAGE_KEY_LEGACY = 'mastereng_onboarding_completed_v1';
  const SESSION_SKIP_KEY = 'mastereng_onboarding_skipped_session';
  const MODAL_ID = 'onboardingTourModal';
  const SPOTLIGHT_ID = 'onbSpotlightRing';

  const TOUR_STEPS = [
    {
      id: 'welcome-nav',
      eyebrow: 'Paso 1 de 5 • Navegación y EXP',
      title: 'Explora los Portales y Sube de Rango',
      summary: 'Desliza el carrusel en móvil o usa flechas y teclado en PC. Cada actividad suma EXP para ascender desde Bronce hasta Maestro.',
      accent: '#f59e0b',
      accentSoft: 'rgba(245, 158, 11, 0.16)',
      accentBorder: 'rgba(245, 158, 11, 0.38)',
      spotlightSelector: '#coverFlowViewport',
      mobileSpotlightSelector: '#headerUserProgressPill',
      previewPortalIdx: 0,
      bullets: [
        { icon: '👆', text: 'Desliza o usa ← / → para elegir tu portal' },
        { icon: '⚡', text: 'Gana EXP en cada lección, canción o reto' }
      ],
      sceneSvg: `
        <svg viewBox="0 0 360 156" class="onb-svg-scene" aria-hidden="true">
          <defs>
            <linearGradient id="onbG1" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.32"/>
              <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.12"/>
            </linearGradient>
            <linearGradient id="onbBar1" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="#f59e0b"/>
              <stop offset="100%" stop-color="#34d399"/>
            </linearGradient>
          </defs>
          <!-- Top EXP pill -->
          <rect x="92" y="10" width="176" height="24" rx="12" fill="#0f172a" stroke="rgba(245,158,11,0.45)" stroke-width="1"/>
          <circle cx="107" cy="22" r="5" fill="#f59e0b" class="onb-pulse-dot"/>
          <rect x="119" y="18" width="96" height="8" rx="4" fill="#1e293b"/>
          <rect x="119" y="18" width="68" height="8" rx="4" fill="url(#onbBar1)" class="onb-exp-fill"/>
          <text x="223" y="25" fill="#fde68a" font-size="9" font-weight="800" font-family="system-ui,sans-serif">+20 EXP</text>
          <!-- Side portal cards -->
          <rect x="26" y="54" width="76" height="68" rx="12" fill="#131926" stroke="rgba(148,163,184,0.22)" stroke-width="1" opacity="0.65" class="onb-card-left"/>
          <rect x="258" y="54" width="76" height="68" rx="12" fill="#131926" stroke="rgba(148,163,184,0.22)" stroke-width="1" opacity="0.65" class="onb-card-right"/>
          <!-- Active center portal card -->
          <g class="onb-float-card">
            <rect x="112" y="42" width="136" height="86" rx="15" fill="url(#onbG1)" stroke="#f59e0b" stroke-width="1.6"/>
            <rect x="124" y="54" width="54" height="10" rx="5" fill="rgba(245,158,11,0.25)"/>
            <rect x="124" y="72" width="112" height="7" rx="3.5" fill="#f8fafc" opacity="0.9"/>
            <rect x="124" y="85" width="84" height="5" rx="2.5" fill="#94a3b8" opacity="0.7"/>
            <rect x="124" y="102" width="112" height="16" rx="8" fill="#f59e0b"/>
            <text x="155" y="113" fill="#0b0d12" font-size="8.5" font-weight="800" font-family="system-ui,sans-serif">Explorar →</text>
          </g>
          <!-- Swipe gesture track -->
          <path d="M138 142 H222" stroke="rgba(248,250,252,0.2)" stroke-width="2.5" stroke-linecap="round"/>
          <circle cx="150" cy="142" r="5" fill="#38bdf8" class="onb-swipe-dot"/>
        </svg>
      `
    },
    {
      id: 'learning-path-pdf',
      eyebrow: 'Paso 2 de 5 • Ruta de Aprendizaje & PDF',
      title: 'Vocabulario por Niveles y Guía PRO',
      summary: 'Avanza por módulos estructurados de gramática y phrasal verbs, y exporta tu Guía PRO en PDF para estudiar sin conexión.',
      accent: '#10b981',
      accentSoft: 'rgba(16, 185, 129, 0.16)',
      accentBorder: 'rgba(16, 185, 129, 0.38)',
      spotlightSelector: '#coverFlowViewport',
      mobileSpotlightSelector: '#coverFlowViewport',
      previewPortalIdx: 0,
      bullets: [
        { icon: '📚', text: '10 módulos progresivos desde A1 hasta C1' },
        { icon: '📄', text: 'Descarga la Guía PRO en PDF para repasar offline' }
      ],
      sceneSvg: `
        <svg viewBox="0 0 360 156" class="onb-svg-scene" aria-hidden="true">
          <defs>
            <linearGradient id="onbPathGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="#10b981"/>
              <stop offset="100%" stop-color="#38bdf8"/>
            </linearGradient>
          </defs>
          <!-- Curving learning path -->
          <path d="M36 116 C 84 116, 86 48, 134 48 C 180 48, 182 104, 224 104" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="4" stroke-linecap="round"/>
          <path d="M36 116 C 84 116, 86 48, 134 48 C 180 48, 182 104, 224 104" fill="none" stroke="url(#onbPathGrad)" stroke-width="4" stroke-linecap="round" stroke-dasharray="260" class="onb-draw-path"/>
          <!-- Level nodes -->
          <g class="onb-node-pop" style="animation-delay:0.05s">
            <circle cx="36" cy="116" r="14" fill="#064e3b" stroke="#10b981" stroke-width="2"/>
            <text x="29" y="120" fill="#a7f3d0" font-size="9.5" font-weight="800" font-family="system-ui,sans-serif">A1</text>
          </g>
          <g class="onb-node-pop" style="animation-delay:0.2s">
            <circle cx="134" cy="48" r="16" fill="#065f46" stroke="#34d399" stroke-width="2.2"/>
            <text x="127" y="52" fill="#ecfdf5" font-size="10" font-weight="800" font-family="system-ui,sans-serif">B1</text>
          </g>
          <g class="onb-node-pop" style="animation-delay:0.35s">
            <circle cx="224" cy="104" r="14" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
            <text x="217" y="108" fill="#bae6fd" font-size="9.5" font-weight="800" font-family="system-ui,sans-serif">C1</text>
          </g>
          <!-- PDF PRO floating card -->
          <g class="onb-float-card">
            <rect x="254" y="28" width="84" height="100" rx="14" fill="#0f172a" stroke="#10b981" stroke-width="1.6"/>
            <rect x="264" y="40" width="44" height="14" rx="5" fill="rgba(16,185,129,0.22)"/>
            <text x="270" y="50" fill="#6ee7b7" font-size="8" font-weight="900" font-family="system-ui,sans-serif">PDF PRO</text>
            <rect x="264" y="62" width="64" height="5" rx="2.5" fill="#cbd5e1" opacity="0.8"/>
            <rect x="264" y="73" width="52" height="5" rx="2.5" fill="#94a3b8" opacity="0.55"/>
            <rect x="264" y="84" width="58" height="5" rx="2.5" fill="#94a3b8" opacity="0.55"/>
            <circle cx="318" cy="109" r="11" fill="#10b981"/>
            <path d="M318 104 v9 m-3.5 -3.5 l3.5 3.5 l3.5 -3.5" fill="none" stroke="#0b0d12" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="onb-arrow-bob"/>
          </g>
        </svg>
      `
    },
    {
      id: 'music-studio',
      eyebrow: 'Paso 3 de 5 • Estudio Musical',
      title: 'Canta con Letras en Tiempo Real',
      summary: 'Disfruta letras limpias sincronizadas con el video. Toca cualquier estrofa para repetirla al instante o calibra el ritmo.',
      accent: '#38bdf8',
      accentSoft: 'rgba(56, 189, 248, 0.16)',
      accentBorder: 'rgba(56, 189, 248, 0.38)',
      spotlightSelector: '#coverFlowViewport',
      mobileSpotlightSelector: '#coverFlowViewport',
      previewPortalIdx: 2,
      bullets: [
        { icon: '👆', text: 'Toca una estrofa para saltar y repetirla al instante' },
        { icon: '⏱️', text: 'Ajusta el offset (-0.5s / +0.5s) y activa Traducción ES' }
      ],
      sceneSvg: `
        <svg viewBox="0 0 360 156" class="onb-svg-scene" aria-hidden="true">
          <!-- Equalizer bars left -->
          <g transform="translate(26, 48)">
            <rect x="0" y="24" width="6" height="32" rx="3" fill="#38bdf8" class="onb-eq onb-eq-1"/>
            <rect x="11" y="10" width="6" height="46" rx="3" fill="#818cf8" class="onb-eq onb-eq-2"/>
            <rect x="22" y="18" width="6" height="38" rx="3" fill="#38bdf8" class="onb-eq onb-eq-3"/>
            <rect x="33" y="6" width="6" height="50" rx="3" fill="#22d3ee" class="onb-eq onb-eq-4"/>
            <rect x="44" y="22" width="6" height="34" rx="3" fill="#38bdf8" class="onb-eq onb-eq-5"/>
          </g>
          <!-- Clean Spotify-style lyrics preview -->
          <rect x="98" y="18" width="236" height="120" rx="16" fill="#0b1220" stroke="rgba(56,189,248,0.35)" stroke-width="1.3"/>
          <text x="116" y="46" fill="rgba(148,163,184,0.48)" font-size="11" font-weight="700" font-family="system-ui,sans-serif">Oh no, I've said too much</text>
          <!-- Active illuminated line -->
          <rect x="110" y="58" width="212" height="38" rx="10" fill="rgba(56,189,248,0.10)" stroke="rgba(56,189,248,0.28)" stroke-width="1"/>
          <text x="118" y="75" fill="#ffffff" font-size="12.5" font-weight="800" font-family="system-ui,sans-serif" class="onb-lyric-glow">I thought that I <tspan fill="#38bdf8">heard you sing</tspan></text>
          <text x="118" y="89" fill="#93c5fd" font-size="9" font-style="italic" font-family="system-ui,sans-serif">Creí haberte escuchado cantar</text>
          <!-- Tap ripple -->
          <circle cx="298" cy="76" r="10" fill="none" stroke="#38bdf8" stroke-width="1.6" class="onb-ripple"/>
          <!-- Sync pill bottom -->
          <rect x="116" y="108" width="128" height="18" rx="9" fill="#131c31" stroke="rgba(148,163,184,0.2)"/>
          <text x="126" y="120" fill="#cbd5e1" font-size="8.5" font-family="monospace">-0.5s  0.0s  +0.5s</text>
          <rect x="252" y="108" width="66" height="18" rx="9" fill="rgba(56,189,248,0.2)" stroke="#38bdf8" stroke-width="0.9"/>
          <text x="262" y="120" fill="#e0f2fe" font-size="8.5" font-weight="700" font-family="system-ui,sans-serif">60 FPS Sync</text>
        </svg>
      `
    },
    {
      id: 'worlds-3d-glossary',
      eyebrow: 'Paso 4 de 5 • Mundos 3D y Glosarios',
      title: 'Toca Objetos 3D y Escucha Inglés Real',
      summary: 'Recorre escenarios interactivos en 3D, pulsa objetos para escuchar su pronunciación y abre el Glosario de frases reales del lugar.',
      accent: '#a855f7',
      accentSoft: 'rgba(168, 85, 247, 0.16)',
      accentBorder: 'rgba(168, 85, 247, 0.38)',
      spotlightSelector: '#coverFlowViewport',
      mobileSpotlightSelector: '#coverFlowViewport',
      previewPortalIdx: 1,
      bullets: [
        { icon: '🌍', text: 'Toca objetos 3D para oír pronunciación IPA al vuelo' },
        { icon: '✨', text: 'Abre el Glosario de cada escenario (nuevos mundos pronto)' }
      ],
      sceneSvg: `
        <svg viewBox="0 0 360 156" class="onb-svg-scene" aria-hidden="true">
          <defs>
            <linearGradient id="onbCubeTop" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#c084fc"/>
              <stop offset="100%" stop-color="#6366f1"/>
            </linearGradient>
          </defs>
          <!-- Floating Isometric 3D Diorama -->
          <g class="onb-float-card" transform="translate(36, 18)">
            <polygon points="72,18 134,48 72,78 10,48" fill="url(#onbCubeTop)" opacity="0.88"/>
            <polygon points="10,48 72,78 72,118 10,88" fill="#312e81" stroke="rgba(192,132,252,0.5)" stroke-width="1"/>
            <polygon points="134,48 72,78 72,118 134,88" fill="#1e1b4b" stroke="rgba(192,132,252,0.4)" stroke-width="1"/>
            <!-- Pulsing 3D interactive hotspot -->
            <circle cx="72" cy="48" r="14" fill="none" stroke="#f0abfc" stroke-width="1.6" class="onb-ripple"/>
            <circle cx="72" cy="48" r="5" fill="#ffffff"/>
          </g>
          <!-- Glossary Phrase Card -->
          <rect x="192" y="24" width="144" height="84" rx="14" fill="#131628" stroke="rgba(168,85,247,0.45)" stroke-width="1.4"/>
          <text x="206" y="45" fill="#e9d5ff" font-size="9" font-weight="800" font-family="system-ui,sans-serif">🔊 GLOSARIO DEL LUGAR</text>
          <text x="206" y="65" fill="#ffffff" font-size="11.5" font-weight="800" font-family="system-ui,sans-serif">"Could I get a table?"</text>
          <text x="206" y="80" fill="#c084fc" font-size="8.5" font-family="monospace">/kʊd aɪ ɡet ə ˈteɪ.bəl/</text>
          <text x="206" y="96" fill="#94a3b8" font-size="8.5" font-family="system-ui,sans-serif">¿Me daría una mesa?</text>
          <!-- Coming soon subtle chip -->
          <rect x="192" y="118" width="144" height="22" rx="11" fill="rgba(168,85,247,0.12)" stroke="rgba(168,85,247,0.3)"/>
          <text x="204" y="132" fill="#d8b4fe" font-size="8.5" font-weight="700" font-family="system-ui,sans-serif">🔒 Más mundos muy pronto</text>
        </svg>
      `
    },
    {
      id: 'ai-tutor-profile',
      eyebrow: 'Paso 5 de 5 • Tutor IA y Perfil',
      title: 'Conversa con IA y Gestiona tu Perfil',
      summary: 'Practica diálogos por voz o texto con corrección gramatical instantánea y controla tu racha, rango y ajustes desde tu Perfil.',
      accent: '#ec4899',
      accentSoft: 'rgba(236, 72, 153, 0.16)',
      accentBorder: 'rgba(236, 72, 153, 0.38)',
      spotlightSelector: '#headerProfileBtn',
      mobileSpotlightSelector: '#headerProfileBtn',
      previewPortalIdx: 3,
      bullets: [
        { icon: '🎙️', text: 'Tutor IA por voz o texto con feedback en vivo' },
        { icon: '👤', text: 'Revisa tu racha, rango y repite esta guía en Ajustes' }
      ],
      sceneSvg: `
        <svg viewBox="0 0 360 156" class="onb-svg-scene" aria-hidden="true">
          <defs>
            <radialGradient id="onbOrb" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#38bdf8"/>
              <stop offset="65%" stop-color="#8b5cf6"/>
              <stop offset="100%" stop-color="#ec4899"/>
            </radialGradient>
          </defs>
          <!-- AI Voice Orb -->
          <g transform="translate(76, 78)">
            <circle cx="0" cy="0" r="38" fill="none" stroke="rgba(236,72,153,0.35)" stroke-width="1.5" class="onb-ripple"/>
            <circle cx="0" cy="0" r="28" fill="none" stroke="rgba(56,189,248,0.45)" stroke-width="1.5" class="onb-pulse-dot"/>
            <circle cx="0" cy="0" r="20" fill="url(#onbOrb)"/>
            <path d="M-7 2 v-4 M-3 6 v-12 M1 4 v-8 M5 7 v-14 M9 2 v-4" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/>
          </g>
          <!-- Live correction bubble -->
          <g class="onb-float-card">
            <rect x="142" y="20" width="194" height="58" rx="14" fill="#131929" stroke="rgba(56,189,248,0.42)" stroke-width="1.3"/>
            <text x="156" y="39" fill="#7dd3fc" font-size="8.5" font-weight="800" font-family="system-ui,sans-serif">TUTOR IA • FEEDBACK EN VIVO</text>
            <text x="156" y="56" fill="#f8fafc" font-size="10.5" font-weight="700" font-family="system-ui,sans-serif">"I worked up the courage!"</text>
            <rect x="278" y="60" width="48" height="13" rx="6.5" fill="rgba(16,185,129,0.22)"/>
            <text x="285" y="69" fill="#6ee7b7" font-size="8" font-weight="800" font-family="system-ui,sans-serif">✓ 98%</text>
          </g>
          <!-- Profile & Streak pill -->
          <rect x="142" y="90" width="194" height="44" rx="14" fill="#141824" stroke="rgba(236,72,153,0.35)" stroke-width="1.2"/>
          <circle cx="166" cy="112" r="13" fill="rgba(245,158,11,0.2)" stroke="#f59e0b" stroke-width="1.2"/>
          <text x="160" y="116" fill="#fde68a" font-size="11">🏆</text>
          <text x="188" y="109" fill="#f8fafc" font-size="10.5" font-weight="800" font-family="system-ui,sans-serif">Tu Perfil &amp; Ajustes</text>
          <text x="188" y="123" fill="#94a3b8" font-size="8.5" font-family="system-ui,sans-serif">Rango • Racha • Repetir guía</text>
        </svg>
      `
    }
  ];

  let currentStepIdx = 0;
  let lastDirection = 'next';
  let autoPromptScheduled = false;
  let keydownBound = false;
  let resizeHandlerBound = null;
  let touchStartX = null;
  let touchStartY = null;

  function safeReadUser() {
    try {
      if (global.currentUser && typeof global.currentUser === 'object') {
        return global.currentUser;
      }
      const raw = localStorage.getItem('mastereng_user') || localStorage.getItem('english_app_user_session');
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function getOnboardingState() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY_STATE);
      if (stored === 'completed' || stored === 'never_show_again') return stored;
      const u = safeReadUser();
      if (u) {
        const uState = u.onboarding_status || u.onboardingStatus;
        if (uState === 'completed' || uState === 'never_show_again') return uState;
        if (u.onboardingCompleted === true) return 'completed';
      }
      if (localStorage.getItem(STORAGE_KEY_LEGACY) === '1') return 'completed';
    } catch (_) {}
    return 'pending';
  }

  function hasCompletedOnboarding() {
    const st = getOnboardingState();
    return st === 'completed' || st === 'never_show_again';
  }

  function isSkippedThisSession() {
    try {
      return sessionStorage.getItem(SESSION_SKIP_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  function syncOnboardingStateToCloud(stateVal) {
    try {
      const u = safeReadUser();
      if (!u || u.role === 'guest' || !u.token || u.token === 'MasterENG-Admin-OfflineMasterToken-2026') return;
      const url = (global.BackendSync && typeof global.BackendSync.resolveUrl === 'function')
        ? global.BackendSync.resolveUrl('/profile/update')
        : 'https://english-app-frontend-3j9w.onrender.com/api/profile/update';
      const headers = (global.BackendSync && typeof global.BackendSync.getAuthHeaders === 'function')
        ? global.BackendSync.getAuthHeaders()
        : { 'Content-Type': 'application/json', 'Authorization': `Bearer ${u.token}` };
      fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({ onboardingStatus: stateVal })
      }).catch(() => {});
    } catch (_) {}
  }

  function persistOnboardingState(stateVal) {
    if (stateVal !== 'completed' && stateVal !== 'never_show_again') return;
    try {
      localStorage.setItem(STORAGE_KEY_STATE, stateVal);
      localStorage.setItem(STORAGE_KEY_LEGACY, '1');
      const u = safeReadUser();
      if (u && typeof u === 'object') {
        u.onboardingCompleted = true;
        u.onboardingStatus = stateVal;
        u.onboarding_status = stateVal;
        if (global.currentUser && typeof global.currentUser === 'object') {
          global.currentUser.onboardingCompleted = true;
          global.currentUser.onboardingStatus = stateVal;
          global.currentUser.onboarding_status = stateVal;
        }
        try { localStorage.setItem('mastereng_user', JSON.stringify(u)); } catch (_) {}
        try {
          if (localStorage.getItem('english_app_user_session')) {
            localStorage.setItem('english_app_user_session', JSON.stringify(u));
          }
        } catch (_) {}
      }
    } catch (_) {}
    syncOnboardingStateToCloud(stateVal);
  }

  function isElementActuallyVisible(el) {
    if (!el) return false;
    if (el.classList && el.classList.contains('hidden')) return false;
    if (el.style && el.style.display === 'none') return false;
    try {
      const cs = global.getComputedStyle ? global.getComputedStyle(el) : null;
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0')) return false;
    } catch (_) {}
    return true;
  }

  function isHomeReadyForAutoTour() {
    const authEl = document.getElementById('view-auth');
    if (isElementActuallyVisible(authEl)) return false;
    const homeEl = document.getElementById('view-home');
    if (!isElementActuallyVisible(homeEl)) return false;
    // No abrir encima de modales críticos (ajustes, perfil, privacidad, eliminación)
    const blockingIds = ['settingsModal', 'profileModal', 'privacyPolicyModal', 'termsOfUseModal', 'deleteAccountModal'];
    if (blockingIds.some(id => isElementActuallyVisible(document.getElementById(id)))) return false;
    return true;
  }

  function ensureStylesInjected() {
    if (typeof document === 'undefined' || document.getElementById('onboardingTourStyles')) return;
    const style = document.createElement('style');
    style.id = 'onboardingTourStyles';
    style.textContent = `
      #${SPOTLIGHT_ID} {
        position: fixed;
        z-index: 100023 !important;
        pointer-events: none !important;
        border-radius: 18px;
        opacity: 0;
        transition: top 0.42s cubic-bezier(0.22, 1, 0.36, 1),
                    left 0.42s cubic-bezier(0.22, 1, 0.36, 1),
                    width 0.42s cubic-bezier(0.22, 1, 0.36, 1),
                    height 0.42s cubic-bezier(0.22, 1, 0.36, 1),
                    opacity 0.25s ease,
                    box-shadow 0.3s ease;
      }
      #${SPOTLIGHT_ID}.is-active {
        opacity: 1;
      }
      #${MODAL_ID} {
        position: fixed;
        inset: 0;
        z-index: 100025 !important;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: calc(12px + env(safe-area-inset-top, 0px)) max(12px, env(safe-area-inset-right, 0px)) calc(12px + env(safe-area-inset-bottom, 0px)) max(12px, env(safe-area-inset-left, 0px));
        background: radial-gradient(circle at 50% 25%, rgba(15, 23, 42, 0.72), rgba(5, 7, 14, 0.88));
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        opacity: 1;
        transition: opacity 0.22s ease;
      }
      #${MODAL_ID}.hidden {
        display: none !important;
        opacity: 0;
        pointer-events: none !important;
      }
      .onb-dialog {
        width: 100%;
        max-width: 470px;
        max-height: calc(100dvh - 24px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
        display: flex;
        flex-direction: column;
        background: linear-gradient(170deg, rgba(21, 26, 40, 0.98) 0%, rgba(11, 14, 23, 0.99) 100%);
        border: 1px solid rgba(255, 255, 255, 0.11);
        border-radius: 24px;
        box-shadow: 0 32px 80px rgba(0, 0, 0, 0.78), 0 0 0 1px rgba(255, 255, 255, 0.04) inset;
        overflow: hidden;
        color: #f8fafc;
        animation: onbDialogEnter 0.32s cubic-bezier(0.22, 1, 0.36, 1);
      }
      @keyframes onbDialogEnter {
        from { opacity: 0; transform: translateY(18px) scale(0.96); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }
      .onb-progress-track {
        height: 3.5px;
        width: 100%;
        background: rgba(255, 255, 255, 0.07);
        overflow: hidden;
        flex-shrink: 0;
      }
      .onb-progress-fill {
        height: 100%;
        border-radius: 0 999px 999px 0;
        transition: width 0.38s cubic-bezier(0.22, 1, 0.36, 1), background 0.3s ease;
      }
      .onb-topbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 13px 18px 10px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.06);
        flex-shrink: 0;
      }
      .onb-eyebrow {
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.02em;
        padding: 4px 10px;
        border-radius: 999px;
        border: 1px solid var(--onb-border, rgba(255, 255, 255, 0.15));
        background: var(--onb-soft, rgba(255, 255, 255, 0.06));
        color: var(--onb-accent, #f59e0b);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .onb-skip-top {
        font-size: 11.5px;
        font-weight: 600;
        color: #94a3b8;
        background: transparent;
        border: none;
        padding: 4px 8px;
        border-radius: 8px;
        cursor: pointer;
        transition: color 0.16s ease, background 0.16s ease;
        flex-shrink: 0;
      }
      .onb-skip-top:hover {
        color: #f8fafc;
        background: rgba(255, 255, 255, 0.06);
      }
      .onb-body {
        padding: 16px 18px 14px;
        overflow-y: auto;
        -webkit-overflow-scrolling: touch;
        flex: 1 1 auto;
      }
      .onb-stage-anim-next {
        animation: onbSlideNext 0.34s cubic-bezier(0.22, 1, 0.36, 1);
      }
      .onb-stage-anim-prev {
        animation: onbSlidePrev 0.34s cubic-bezier(0.22, 1, 0.36, 1);
      }
      @keyframes onbSlideNext {
        from { opacity: 0; transform: translateX(20px); }
        to { opacity: 1; transform: translateX(0); }
      }
      @keyframes onbSlidePrev {
        from { opacity: 0; transform: translateX(-20px); }
        to { opacity: 1; transform: translateX(0); }
      }
      .onb-scene-stage {
        position: relative;
        width: 100%;
        border-radius: 16px;
        background: radial-gradient(ellipse at 50% 0%, var(--onb-soft, rgba(56, 189, 248, 0.15)), rgba(9, 12, 20, 0.96) 76%);
        border: 1px solid rgba(255, 255, 255, 0.08);
        overflow: hidden;
        margin-bottom: 14px;
      }
      .onb-svg-scene {
        display: block;
        width: 100%;
        height: auto;
      }
      .onb-title {
        font-size: 1.18rem;
        font-weight: 800;
        color: #f8fafc;
        letter-spacing: -0.02em;
        line-height: 1.25;
        margin: 0 0 6px;
      }
      .onb-summary {
        font-size: 0.84rem;
        color: #cbd5e1;
        line-height: 1.5;
        margin: 0 0 12px;
      }
      .onb-bullets {
        display: flex;
        flex-direction: column;
        gap: 7px;
      }
      .onb-bullet-item {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 11px;
        border-radius: 12px;
        background: rgba(255, 255, 255, 0.03);
        border: 1px solid rgba(255, 255, 255, 0.06);
        font-size: 0.79rem;
        color: #e2e8f0;
        font-weight: 500;
      }
      .onb-bullet-ico {
        font-size: 0.95rem;
        width: 24px;
        text-align: center;
        flex-shrink: 0;
      }
      .onb-footer {
        padding: 12px 18px 14px;
        background: rgba(8, 11, 18, 0.94);
        border-top: 1px solid rgba(255, 255, 255, 0.07);
        display: flex;
        flex-direction: column;
        gap: 11px;
        flex-shrink: 0;
      }
      .onb-dots {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
      }
      .onb-dot {
        height: 7px !important;
        width: 7px !important;
        min-width: 0 !important;
        min-height: 0 !important;
        border-radius: 999px !important;
        border: none;
        padding: 0 !important;
        background: rgba(148, 163, 184, 0.35);
        cursor: pointer;
        transition: width 0.28s cubic-bezier(0.22, 1, 0.36, 1), background 0.22s ease;
      }
      .onb-dot.is-active {
        width: 24px !important;
        background: var(--onb-accent, #f59e0b);
      }
      .onb-nav-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .onb-btn-ghost {
        padding: 9px 13px;
        border-radius: 11px;
        background: rgba(255, 255, 255, 0.05);
        border: 1px solid rgba(255, 255, 255, 0.1);
        color: #e2e8f0;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
        transition: background 0.16s ease, transform 0.14s ease;
      }
      .onb-btn-ghost:hover { background: rgba(255, 255, 255, 0.1); }
      .onb-btn-ghost:active { transform: scale(0.97); }
      .onb-btn-primary {
        padding: 9px 18px;
        border-radius: 11px;
        border: none;
        background: var(--onb-accent, #f59e0b);
        color: #090d16;
        font-size: 12.5px;
        font-weight: 800;
        cursor: pointer;
        box-shadow: 0 8px 22px var(--onb-soft, rgba(245, 158, 11, 0.28));
        transition: filter 0.16s ease, transform 0.14s ease;
      }
      .onb-btn-primary:hover { filter: brightness(1.08); }
      .onb-btn-primary:active { transform: scale(0.97); }
      .onb-never-row {
        display: flex;
        align-items: center;
        justify-content: center;
        padding-top: 2px;
      }
      .onb-never-btn {
        background: transparent;
        border: none;
        color: #64748b;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        padding: 4px 10px !important;
        min-width: 0 !important;
        min-height: 26px !important;
        border-radius: 6px;
        transition: color 0.16s ease;
      }
      .onb-never-btn:hover { color: #cbd5e1; text-decoration: underline; }

      /* Micro-animaciones SVG vectoriales */
      @keyframes onbFloat { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
      @keyframes onbSwipe { 0%, 100% { transform: translateX(0); opacity: 0.7; } 50% { transform: translateX(60px); opacity: 1; } }
      @keyframes onbPulse { 0%, 100% { opacity: 0.7; transform: scale(0.95); } 50% { opacity: 1; transform: scale(1.08); } }
      @keyframes onbRipple { 0% { opacity: 0.9; transform: scale(0.8); } 100% { opacity: 0; transform: scale(1.45); } }
      @keyframes onbEq { 0%, 100% { transform: scaleY(0.45); } 50% { transform: scaleY(1.05); } }
      @keyframes onbDraw { from { stroke-dashoffset: 260; } to { stroke-dashoffset: 0; } }
      @keyframes onbBob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(2.5px); } }
      .onb-float-card { animation: onbFloat 3.2s ease-in-out infinite; }
      .onb-swipe-dot { animation: onbSwipe 2.4s cubic-bezier(0.4, 0, 0.2, 1) infinite; }
      .onb-pulse-dot { transform-box: fill-box; transform-origin: center; animation: onbPulse 2s ease-in-out infinite; }
      .onb-ripple { transform-box: fill-box; transform-origin: center; animation: onbRipple 2.1s ease-out infinite; }
      .onb-eq { transform-box: fill-box; transform-origin: bottom; animation: onbEq 1.1s ease-in-out infinite; }
      .onb-eq-1 { animation-delay: 0s; }
      .onb-eq-2 { animation-delay: 0.18s; }
      .onb-eq-3 { animation-delay: 0.34s; }
      .onb-eq-4 { animation-delay: 0.12s; }
      .onb-eq-5 { animation-delay: 0.28s; }
      .onb-draw-path { animation: onbDraw 1.2s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
      .onb-arrow-bob { animation: onbBob 1.6s ease-in-out infinite; }

      @media (max-width: 440px) {
        .onb-dialog { border-radius: 20px; }
        .onb-topbar { padding: 11px 14px 9px; }
        .onb-body { padding: 12px 14px 10px; }
        .onb-title { font-size: 1.06rem; }
        .onb-summary { font-size: 0.8rem; }
        .onb-footer { padding: 10px 14px 12px; gap: 9px; }
      }
      @media (prefers-reduced-motion: reduce) {
        .onb-float-card, .onb-swipe-dot, .onb-pulse-dot, .onb-ripple, .onb-eq, .onb-arrow-bob {
          animation: none !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function ensureSpotlightElement() {
    if (typeof document === 'undefined') return null;
    let ring = document.getElementById(SPOTLIGHT_ID);
    if (!ring) {
      ring = document.createElement('div');
      ring.id = SPOTLIGHT_ID;
      ring.setAttribute('aria-hidden', 'true');
      document.body.appendChild(ring);
    }
    return ring;
  }

  function hideSpotlight() {
    const ring = document.getElementById(SPOTLIGHT_ID);
    if (ring) {
      ring.classList.remove('is-active');
      ring.style.opacity = '0';
    }
  }

  function updateSpotlightForStep(step) {
    const ring = ensureSpotlightElement();
    if (!ring || !step) return;
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const selector = (isMobile && step.mobileSpotlightSelector) ? step.mobileSpotlightSelector : step.spotlightSelector;
    const homeVisible = isElementActuallyVisible(document.getElementById('view-home'));

    if (!selector || (!homeVisible && !selector.startsWith('#header'))) {
      hideSpotlight();
      return;
    }

    if (homeVisible && typeof step.previewPortalIdx === 'number' && typeof global.showPortal === 'function') {
      try { global.showPortal(step.previewPortalIdx); } catch (_) {}
    }

    const target = document.querySelector(selector);
    if (!target || !isElementActuallyVisible(target)) {
      hideSpotlight();
      return;
    }

    const r = target.getBoundingClientRect();
    if (r.width < 12 || r.height < 12) {
      hideSpotlight();
      return;
    }

    const pad = 6;
    ring.style.top = Math.max(2, r.top - pad) + 'px';
    ring.style.left = Math.max(2, r.left - pad) + 'px';
    ring.style.width = Math.min(window.innerWidth - 4, r.width + pad * 2) + 'px';
    ring.style.height = Math.min(window.innerHeight - 4, r.height + pad * 2) + 'px';
    ring.style.boxShadow = `0 0 0 2px ${step.accent}, 0 0 28px ${step.accentBorder}`;
    ring.classList.add('is-active');
    ring.style.opacity = '1';
  }

  function renderTourModalContent() {
    const modal = document.getElementById(MODAL_ID);
    if (!modal) return;

    const total = TOUR_STEPS.length;
    const step = TOUR_STEPS[currentStepIdx] || TOUR_STEPS[0];
    const progressPct = Math.round(((currentStepIdx + 1) / total) * 100);
    const isFirst = currentStepIdx === 0;
    const isLast = currentStepIdx === total - 1;
    const animClass = lastDirection === 'prev' ? 'onb-stage-anim-prev' : 'onb-stage-anim-next';

    modal.innerHTML = `
      <div class="onb-dialog" role="document" style="--onb-accent:${step.accent}; --onb-soft:${step.accentSoft}; --onb-border:${step.accentBorder};" onclick="event.stopPropagation()">
        <div class="onb-progress-track">
          <div class="onb-progress-fill" style="width:${progressPct}%; background:${step.accent};"></div>
        </div>

        <div class="onb-topbar">
          <span class="onb-eyebrow">${escapeHtml(step.eyebrow)}</span>
          <button type="button" id="onboardingSkipBtn" class="onb-skip-top" onclick="window.skipOnboardingForSession()">
            Omitir intro
          </button>
        </div>

        <div class="onb-body ${animClass}">
          <div class="onb-scene-stage">
            ${step.sceneSvg}
          </div>

          <h2 id="onboardingTourTitle" class="onb-title">${escapeHtml(step.title)}</h2>
          <p class="onb-summary">${escapeHtml(step.summary)}</p>

          <div class="onb-bullets">
            ${step.bullets.map(b => `
              <div class="onb-bullet-item">
                <span class="onb-bullet-ico">${b.icon}</span>
                <span>${escapeHtml(b.text)}</span>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="onb-footer">
          <div class="onb-dots" role="tablist" aria-label="Pasos del tutorial">
            ${TOUR_STEPS.map((s, idx) => `
              <button type="button"
                role="tab"
                aria-selected="${idx === currentStepIdx ? 'true' : 'false'}"
                aria-label="Ir al paso ${idx + 1}: ${escapeHtml(s.title)}"
                onclick="window.goToOnboardingStep(${idx})"
                class="onb-dot ${idx === currentStepIdx ? 'is-active' : ''}">
              </button>
            `).join('')}
          </div>

          <div class="onb-nav-row">
            ${!isFirst ? `
              <button type="button" id="onboardingPrevBtn" class="onb-btn-ghost" onclick="window.prevOnboardingStep()">
                ← Anterior
              </button>
            ` : `
              <span class="text-[11px] font-mono text-slate-500 pl-1">${currentStepIdx + 1} / ${total}</span>
            `}

            ${!isLast ? `
              <button type="button" id="onboardingNextBtn" class="onb-btn-primary" onclick="window.nextOnboardingStep()">
                Siguiente →
              </button>
            ` : `
              <button type="button" id="onboardingFinishBtn" class="onb-btn-primary" onclick="window.finishOnboardingTour()">
                ¡Comenzar! 🚀
              </button>
            `}
          </div>

          <div class="onb-never-row">
            <button type="button" id="onboardingNeverShowBtn" class="onb-never-btn" onclick="window.disableOnboardingPermanently()">
              No volver a mostrar este tutorial
            </button>
          </div>
        </div>
      </div>
    `;

    updateSpotlightForStep(step);
  }

  function ensureModalElement() {
    if (typeof document === 'undefined') return null;
    ensureStylesInjected();
    let modal = document.getElementById(MODAL_ID);
    if (!modal) {
      modal = document.createElement('div');
      modal.id = MODAL_ID;
      modal.className = 'hidden';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-labelledby', 'onboardingTourTitle');
      modal.style.display = 'none';
      modal.addEventListener('click', function (e) {
        if (e.target === modal) {
          skipOnboardingForSession();
        }
      });
      modal.addEventListener('touchstart', function (e) {
        if (!e.touches || !e.touches[0]) return;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      }, { passive: true });
      modal.addEventListener('touchend', function (e) {
        if (touchStartX === null || !e.changedTouches || !e.changedTouches[0]) return;
        const dx = e.changedTouches[0].clientX - touchStartX;
        const dy = e.changedTouches[0].clientY - touchStartY;
        touchStartX = null;
        touchStartY = null;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          if (dx < 0 && currentStepIdx < TOUR_STEPS.length - 1) nextOnboardingStep();
          else if (dx > 0 && currentStepIdx > 0) prevOnboardingStep();
        }
      }, { passive: true });
      document.body.appendChild(modal);
    }
    if (!keydownBound) {
      keydownBound = true;
      document.addEventListener('keydown', function (e) {
        const m = document.getElementById(MODAL_ID);
        if (!isElementActuallyVisible(m)) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          skipOnboardingForSession();
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          if (currentStepIdx < TOUR_STEPS.length - 1) nextOnboardingStep();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          if (currentStepIdx > 0) prevOnboardingStep();
        }
      });
    }
    return modal;
  }

  function attachResizeSpotlightListener() {
    if (resizeHandlerBound || typeof window === 'undefined') return;
    resizeHandlerBound = function () {
      const m = document.getElementById(MODAL_ID);
      if (isElementActuallyVisible(m)) {
        updateSpotlightForStep(TOUR_STEPS[currentStepIdx]);
      }
    };
    window.addEventListener('resize', resizeHandlerBound, { passive: true });
  }

  function detachResizeSpotlightListener() {
    if (!resizeHandlerBound || typeof window === 'undefined') return;
    window.removeEventListener('resize', resizeHandlerBound);
    resizeHandlerBound = null;
  }

  function openOnboardingTour(opts) {
    const options = opts || {};
    if (!options.force && (hasCompletedOnboarding() || isSkippedThisSession())) return false;
    if (!options.force && !isHomeReadyForAutoTour()) return false;

    const modal = ensureModalElement();
    if (!modal) return false;

    lastDirection = 'next';
    currentStepIdx = Math.max(0, Math.min(TOUR_STEPS.length - 1, Number(options.step) || 0));
    renderTourModalContent();
    attachResizeSpotlightListener();

    modal.classList.remove('hidden');
    modal.classList.add('active');
    modal.style.setProperty('display', 'flex', 'important');
    modal.setAttribute('aria-hidden', 'false');

    if (global.MasterHistory && typeof global.MasterHistory.pushModal === 'function') {
      global.MasterHistory.pushModal(MODAL_ID);
    }
    return true;
  }

  function closeOnboardingOverlayOnly(opts) {
    const options = opts || {};
    detachResizeSpotlightListener();
    hideSpotlight();

    const modal = document.getElementById(MODAL_ID);
    const wasVisible = isElementActuallyVisible(modal);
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

  function skipOnboardingForSession(opts) {
    try { sessionStorage.setItem(SESSION_SKIP_KEY, '1'); } catch (_) {}
    closeOnboardingOverlayOnly(opts);
  }

  function disableOnboardingPermanently(opts) {
    persistOnboardingState('never_show_again');
    closeOnboardingOverlayOnly(opts);
    if (typeof global.showFloatingToast === 'function') {
      global.showFloatingToast('Tutorial desactivado. Puedes verlo cuando quieras desde Ajustes o Perfil.', '🎬');
    }
  }

  function dismissOnboardingTour(opts) {
    // Mantiene retrocompatibilidad: cierra el tutorial limpiamente en la sesión actual
    const options = opts || {};
    if (options.permanent) {
      disableOnboardingPermanently(options);
    } else if (options.completed) {
      persistOnboardingState('completed');
      closeOnboardingOverlayOnly(options);
    } else {
      skipOnboardingForSession(options);
    }
  }

  function finishOnboardingTour() {
    persistOnboardingState('completed');
    closeOnboardingOverlayOnly();
    if (typeof global.showFloatingToast === 'function') {
      global.showFloatingToast('¡Todo listo! Elige tu primer portal para comenzar.', '🚀');
    }
  }

  function nextOnboardingStep() {
    if (currentStepIdx < TOUR_STEPS.length - 1) {
      lastDirection = 'next';
      currentStepIdx++;
      renderTourModalContent();
    } else {
      finishOnboardingTour();
    }
  }

  function prevOnboardingStep() {
    if (currentStepIdx > 0) {
      lastDirection = 'prev';
      currentStepIdx--;
      renderTourModalContent();
    }
  }

  function goToOnboardingStep(idx) {
    const target = Number(idx);
    if (!Number.isFinite(target)) return;
    const clamped = Math.max(0, Math.min(TOUR_STEPS.length - 1, target));
    lastDirection = clamped < currentStepIdx ? 'prev' : 'next';
    currentStepIdx = clamped;
    renderTourModalContent();
  }

  /**
   * Integración con History API / botón Atrás de Android:
   * - Si está en paso > 0: retrocede un paso dentro del tutorial y mantiene el historial protegido.
   * - Si está en paso 0: cierra el tutorial limpiamente sin salir de la aplicación.
   */
  function handleOnboardingBackNavigation() {
    const m = document.getElementById(MODAL_ID);
    if (!isElementActuallyVisible(m)) return 'not_open';
    if (currentStepIdx > 0) {
      prevOnboardingStep();
      if (global.MasterHistory && typeof global.MasterHistory.pushModal === 'function') {
        try { global.MasterHistory.pushModal(MODAL_ID); } catch (_) {}
      }
      return 'step_back';
    }
    skipOnboardingForSession({ fromPopstate: true });
    return 'closed';
  }

  function maybeAutoShowOnboarding(delayMs) {
    if (hasCompletedOnboarding() || isSkippedThisSession()) return;
    if (autoPromptScheduled) return;
    autoPromptScheduled = true;
    const wait = typeof delayMs === 'number' ? delayMs : 450;
    setTimeout(function () {
      autoPromptScheduled = false;
      if (!hasCompletedOnboarding() && !isSkippedThisSession() && isHomeReadyForAutoTour()) {
        openOnboardingTour();
      }
    }, wait);
  }

  function resetOnboardingForTesting() {
    try {
      localStorage.removeItem(STORAGE_KEY_STATE);
      localStorage.removeItem(STORAGE_KEY_LEGACY);
      sessionStorage.removeItem(SESSION_SKIP_KEY);
      const u = safeReadUser();
      if (u && typeof u === 'object') {
        delete u.onboardingCompleted;
        delete u.onboardingStatus;
        delete u.onboarding_status;
        localStorage.setItem('mastereng_user', JSON.stringify(u));
      }
    } catch (_) {}
  }

  global.openOnboardingTour = openOnboardingTour;
  global.dismissOnboardingTour = dismissOnboardingTour;
  global.skipOnboardingForSession = skipOnboardingForSession;
  global.disableOnboardingPermanently = disableOnboardingPermanently;
  global.finishOnboardingTour = finishOnboardingTour;
  global.nextOnboardingStep = nextOnboardingStep;
  global.prevOnboardingStep = prevOnboardingStep;
  global.goToOnboardingStep = goToOnboardingStep;
  global.handleOnboardingBackNavigation = handleOnboardingBackNavigation;
  global.maybeAutoShowOnboarding = maybeAutoShowOnboarding;
  global.resetOnboardingForTesting = resetOnboardingForTesting;
  global.MasterOnboarding = {
    MODAL_ID,
    STEPS_COUNT: TOUR_STEPS.length,
    open: openOnboardingTour,
    dismiss: dismissOnboardingTour,
    skipSession: skipOnboardingForSession,
    disablePermanently: disableOnboardingPermanently,
    finish: finishOnboardingTour,
    next: nextOnboardingStep,
    prev: prevOnboardingStep,
    goTo: goToOnboardingStep,
    handleBack: handleOnboardingBackNavigation,
    maybeAutoShow: maybeAutoShowOnboarding,
    getState: getOnboardingState,
    hasCompleted: hasCompletedOnboarding,
    reset: resetOnboardingForTesting
  };
})(typeof window !== 'undefined' ? window : globalThis);
