(function (global) {
  'use strict';

  const STORAGE_KEY_DONE = 'mastereng_onboarding_completed_v1';
  const MODAL_ID = 'onboardingTourModal';

  const TOUR_STEPS = [
    {
      badge: 'Paso 1 de 3 • Portales Activos',
      icon: '🧭',
      accent: 'emerald',
      title: 'Bienvenido a MasterENG',
      subtitle: 'Tu ecosistema interactivo para dominar inglés real desde el primer minuto.',
      description:
        'Explora los portales activos deslizando el carrusel principal: comienza paso a paso en Ruta de Aprendizaje, practica oído y letra en vivo en Estudio Musical o explora vocabulario real en los Mundos 3D.',
      highlights: [
        { icon: '📚', label: 'Ruta de Aprendizaje', detail: 'Módulos estructurados + misiones' },
        { icon: '🎵', label: 'Estudio Musical', detail: 'Letras sincronizadas en tiempo real' },
        { icon: '🌍', label: 'Mundos 3D', detail: 'Casa, Supermercado, Hotel y más' }
      ],
      tip: 'Desliza el carrusel en la pantalla principal o usa las flechas laterales para elegir cualquier portal activo.'
    },
    {
      badge: 'Paso 2 de 3 • Voz y Vocabulario',
      icon: '🎙️',
      accent: 'sky',
      title: 'Pronunciación con IA y Glosarios',
      subtitle: 'Escucha audio nativo, habla por micrófono y corrige tu gramática al instante.',
      description:
        'Practica conversaciones guiadas con el Tutor IA o abre cualquier Glosario Interactivo (en Módulos y Mundos 3D) para escuchar pronunciación clara, ver fonética IPA y estudiar ejemplos cotidianos.',
      highlights: [
        { icon: '🤖', label: 'Tutor Conversacional IA', detail: 'Texto o voz con corrección inmediata' },
        { icon: '🔊', label: 'Audio Nativo en Glosarios', detail: 'IPA, traducción y oraciones reales' },
        { icon: '📄', label: 'Guía PDF Offline', detail: 'Descarga vocabulario para repasar' }
      ],
      tip: 'Consejo: Si navegas como Invitado puedes explorar portales; inicia sesión gratis para chatear con el Tutor IA y guardar tu progreso.'
    },
    {
      badge: 'Paso 3 de 3 • EXP, Rangos y Perfil',
      icon: '🏆',
      accent: 'amber',
      title: 'Gana EXP y Sube de Rango',
      subtitle: 'Cada misión completada y reto superado impulsa tu nivel global.',
      description:
        'Acumula EXP completando misiones y juegos como Jest IA para escalar desde Bronce hasta Maestro. Gestiona tu cuenta, ID único de jugador (MENG-XXXX) y reabre esta guía cuando quieras desde tu Perfil o Menú.',
      highlights: [
        { icon: '⚡', label: 'Sistema de EXP y Rangos', detail: 'Bronce → Plata → Oro → Platino → Maestro' },
        { icon: '💬', label: 'Chat y Rachas Reales', detail: 'Conecta por ID único con amigos' },
        { icon: '👤', label: 'Perfil y Ajustes', detail: 'Revisa tu nivel, volumen o este tutorial' }
      ],
      tip: '¡Todo listo! Presiona "Empezar" para elegir tu primer portal y ganar tus primeros +20 EXP.'
    }
  ];

  let currentStepIdx = 0;
  let autoPromptScheduled = false;
  let keydownBound = false;

  function safeReadUser() {
    try {
      const raw = localStorage.getItem('mastereng_user');
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function hasCompletedOnboarding() {
    try {
      if (localStorage.getItem(STORAGE_KEY_DONE) === '1') return true;
      const u = safeReadUser();
      if (u && u.onboardingCompleted === true) return true;
    } catch (_) {}
    return false;
  }

  function markOnboardingCompleted() {
    try {
      localStorage.setItem(STORAGE_KEY_DONE, '1');
      const u = safeReadUser();
      if (u && typeof u === 'object') {
        u.onboardingCompleted = true;
        localStorage.setItem('mastereng_user', JSON.stringify(u));
      }
    } catch (_) {}
  }

  function isElementActuallyVisible(el) {
    if (!el) return false;
    if (el.classList && el.classList.contains('hidden')) return false;
    if (el.style && el.style.display === 'none') return false;
    try {
      const cs = global.getComputedStyle ? global.getComputedStyle(el) : null;
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
    } catch (_) {}
    return true;
  }

  function isHomeReadyForAutoTour() {
    const authEl = document.getElementById('view-auth');
    if (isElementActuallyVisible(authEl)) return false;
    const homeEl = document.getElementById('view-home');
    return isElementActuallyVisible(homeEl);
  }

  function ensureStylesInjected() {
    if (typeof document === 'undefined' || document.getElementById('onboardingTourStyles')) return;
    const style = document.createElement('style');
    style.id = 'onboardingTourStyles';
    style.textContent = `
      #${MODAL_ID} {
        position: fixed;
        inset: 0;
        z-index: 100020 !important;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 12px;
        background: rgba(5, 8, 16, 0.84);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        opacity: 1;
        transition: opacity 0.2s ease;
      }
      #${MODAL_ID}.hidden {
        display: none !important;
        opacity: 0;
        pointer-events: none !important;
      }
      .onb-dialog {
        width: 100%;
        max-width: 500px;
        max-height: calc(100dvh - 24px);
        display: flex;
        flex-direction: column;
        background: linear-gradient(165deg, #131826 0%, #0b0e17 100%);
        border: 1px solid rgba(255, 255, 255, 0.12);
        border-radius: 22px;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(245, 158, 11, 0.08);
        overflow: hidden;
        color: #f8fafc;
        animation: onbPopIn 0.22s cubic-bezier(0.16, 1, 0.3, 1);
      }
      @keyframes onbPopIn {
        from { opacity: 0; transform: translateY(12px) scale(0.97); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }
      .onb-progress-track {
        height: 4px;
        width: 100%;
        background: rgba(255, 255, 255, 0.08);
        overflow: hidden;
      }
      .onb-progress-fill {
        height: 100%;
        background: linear-gradient(90deg, #10b981, #38bdf8, #f59e0b);
        transition: width 0.28s ease;
      }
      .onb-body {
        padding: 16px 18px;
        overflow-y: auto;
        -webkit-overflow-scrolling: touch;
        flex: 1 1 auto;
      }
      @media (max-width: 420px) {
        .onb-dialog {
          border-radius: 18px;
          max-height: calc(100dvh - 16px);
        }
        .onb-body {
          padding: 14px 14px;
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

  function renderTourModalContent() {
    const modal = document.getElementById(MODAL_ID);
    if (!modal) return;

    const total = TOUR_STEPS.length;
    const step = TOUR_STEPS[currentStepIdx] || TOUR_STEPS[0];
    const progressPct = Math.round(((currentStepIdx + 1) / total) * 100);
    const isFirst = currentStepIdx === 0;
    const isLast = currentStepIdx === total - 1;

    const accentPalette = {
      emerald: {
        badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
        iconBg: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300',
        tipBg: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-200'
      },
      sky: {
        badge: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
        iconBg: 'bg-sky-500/15 border-sky-400/40 text-sky-300',
        tipBg: 'bg-sky-500/10 border-sky-500/25 text-sky-200'
      },
      amber: {
        badge: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
        iconBg: 'bg-amber-500/15 border-amber-400/40 text-amber-300',
        tipBg: 'bg-amber-500/10 border-amber-500/25 text-amber-200'
      }
    }[step.accent || 'amber'];

    modal.innerHTML = `
      <div class="onb-dialog" role="document" onclick="event.stopPropagation()">
        <div class="onb-progress-track">
          <div class="onb-progress-fill" style="width: ${progressPct}%"></div>
        </div>

        <div class="flex items-center justify-between gap-2 px-4 sm:px-5 pt-3.5 pb-2 border-b border-white/[0.07]">
          <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${accentPalette.badge}">
            ${escapeHtml(step.badge)}
          </span>
          <div class="flex items-center gap-2">
            <span class="text-[11px] font-mono text-slate-400 tabular-nums">${currentStepIdx + 1} / ${total}</span>
            <button type="button" id="onboardingCloseXBtn" aria-label="Cerrar tutorial"
              onclick="window.dismissOnboardingTour()"
              class="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-300 hover:text-white flex items-center justify-center text-sm font-bold transition cursor-pointer">
              &times;
            </button>
          </div>
        </div>

        <div class="onb-body space-y-3.5">
          <div class="flex items-start gap-3">
            <div class="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl border ${accentPalette.iconBg} flex items-center justify-center text-2xl shrink-0 shadow-inner">
              ${step.icon}
            </div>
            <div class="min-w-0">
              <h2 id="onboardingTourTitle" class="text-lg sm:text-xl font-extrabold text-white tracking-tight leading-snug">
                ${escapeHtml(step.title)}
              </h2>
              <p class="text-xs sm:text-[13px] text-slate-300 font-medium mt-0.5 leading-snug">
                ${escapeHtml(step.subtitle)}
              </p>
            </div>
          </div>

          <p class="text-xs sm:text-sm text-slate-300/95 leading-relaxed">
            ${escapeHtml(step.description)}
          </p>

          <div class="space-y-2">
            ${step.highlights.map(item => `
              <div class="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07]">
                <span class="w-8 h-8 rounded-lg bg-slate-900 border border-white/10 flex items-center justify-center text-base shrink-0">${item.icon}</span>
                <div class="min-w-0 flex-1">
                  <div class="text-xs font-bold text-white leading-tight">${escapeHtml(item.label)}</div>
                  <div class="text-[11px] text-slate-400 leading-tight mt-0.5">${escapeHtml(item.detail)}</div>
                </div>
              </div>
            `).join('')}
          </div>

          <div class="p-2.5 sm:p-3 rounded-xl border text-[11px] sm:text-xs leading-relaxed flex items-start gap-2 ${accentPalette.tipBg}">
            <span class="shrink-0">💡</span>
            <span>${escapeHtml(step.tip)}</span>
          </div>
        </div>

        <div class="px-4 sm:px-5 py-3 bg-[#090c14]/90 border-t border-white/[0.08] flex flex-col gap-2.5">
          <div class="flex items-center justify-center gap-1.5" role="tablist" aria-label="Pasos de bienvenida">
            ${TOUR_STEPS.map((_, idx) => `
              <button type="button"
                aria-label="Ir al paso ${idx + 1}"
                onclick="window.goToOnboardingStep(${idx})"
                class="h-2 rounded-full transition-all cursor-pointer ${idx === currentStepIdx ? 'w-6 bg-amber-400' : 'w-2 bg-slate-600 hover:bg-slate-400'}">
              </button>
            `).join('')}
          </div>

          <div class="flex items-center justify-between gap-2">
            <button type="button" id="onboardingSkipBtn"
              onclick="window.dismissOnboardingTour()"
              class="px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-slate-300 hover:text-white text-xs font-semibold transition cursor-pointer">
              Saltar
            </button>

            <div class="flex items-center gap-2">
              ${!isFirst ? `
                <button type="button" id="onboardingPrevBtn"
                  onclick="window.prevOnboardingStep()"
                  class="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold transition cursor-pointer">
                  ← Anterior
                </button>
              ` : ''}

              ${!isLast ? `
                <button type="button" id="onboardingNextBtn"
                  onclick="window.nextOnboardingStep()"
                  class="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-extrabold transition shadow-lg shadow-amber-500/20 cursor-pointer active:scale-95">
                  Siguiente →
                </button>
              ` : `
                <button type="button" id="onboardingFinishBtn"
                  onclick="window.finishOnboardingTour()"
                  class="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 text-xs sm:text-sm font-extrabold transition shadow-lg shadow-emerald-500/25 cursor-pointer active:scale-95">
                  Empezar 🚀
                </button>
              `}
            </div>
          </div>
        </div>
      </div>
    `;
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
          dismissOnboardingTour();
        }
      });
      document.body.appendChild(modal);
    }
    if (!keydownBound) {
      keydownBound = true;
      document.addEventListener('keydown', function (e) {
        const m = document.getElementById(MODAL_ID);
        if (!isElementActuallyVisible(m)) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          dismissOnboardingTour();
        } else if (e.key === 'ArrowRight') {
          if (currentStepIdx < TOUR_STEPS.length - 1) nextOnboardingStep();
        } else if (e.key === 'ArrowLeft') {
          if (currentStepIdx > 0) prevOnboardingStep();
        }
      });
    }
    return modal;
  }

  function openOnboardingTour(opts) {
    const options = opts || {};
    if (!options.force && hasCompletedOnboarding()) return false;
    if (!options.force && !isHomeReadyForAutoTour()) return false;

    const modal = ensureModalElement();
    if (!modal) return false;

    currentStepIdx = Math.max(0, Math.min(TOUR_STEPS.length - 1, Number(options.step) || 0));
    renderTourModalContent();

    modal.classList.remove('hidden');
    modal.classList.add('active');
    modal.style.setProperty('display', 'flex', 'important');
    modal.setAttribute('aria-hidden', 'false');

    if (global.MasterHistory && typeof global.MasterHistory.pushModal === 'function') {
      global.MasterHistory.pushModal(MODAL_ID);
    }
    return true;
  }

  function dismissOnboardingTour(opts) {
    const options = opts || {};
    markOnboardingCompleted();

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

  function finishOnboardingTour() {
    dismissOnboardingTour();
    if (typeof global.showFloatingToast === 'function') {
      global.showFloatingToast('¡Bienvenido! Elige un portal activo para comenzar.', '🚀');
    }
  }

  function nextOnboardingStep() {
    if (currentStepIdx < TOUR_STEPS.length - 1) {
      currentStepIdx++;
      renderTourModalContent();
    } else {
      finishOnboardingTour();
    }
  }

  function prevOnboardingStep() {
    if (currentStepIdx > 0) {
      currentStepIdx--;
      renderTourModalContent();
    }
  }

  function goToOnboardingStep(idx) {
    const target = Number(idx);
    if (!Number.isFinite(target)) return;
    currentStepIdx = Math.max(0, Math.min(TOUR_STEPS.length - 1, target));
    renderTourModalContent();
  }

  function maybeAutoShowOnboarding(delayMs) {
    if (hasCompletedOnboarding()) return;
    if (autoPromptScheduled) return;
    autoPromptScheduled = true;
    const wait = typeof delayMs === 'number' ? delayMs : 420;
    setTimeout(function () {
      autoPromptScheduled = false;
      if (!hasCompletedOnboarding() && isHomeReadyForAutoTour()) {
        openOnboardingTour();
      }
    }, wait);
  }

  function resetOnboardingForTesting() {
    try {
      localStorage.removeItem(STORAGE_KEY_DONE);
      const u = safeReadUser();
      if (u && typeof u === 'object') {
        delete u.onboardingCompleted;
        localStorage.setItem('mastereng_user', JSON.stringify(u));
      }
    } catch (_) {}
  }

  global.openOnboardingTour = openOnboardingTour;
  global.dismissOnboardingTour = dismissOnboardingTour;
  global.finishOnboardingTour = finishOnboardingTour;
  global.nextOnboardingStep = nextOnboardingStep;
  global.prevOnboardingStep = prevOnboardingStep;
  global.goToOnboardingStep = goToOnboardingStep;
  global.maybeAutoShowOnboarding = maybeAutoShowOnboarding;
  global.resetOnboardingForTesting = resetOnboardingForTesting;
  global.MasterOnboarding = {
    MODAL_ID,
    open: openOnboardingTour,
    dismiss: dismissOnboardingTour,
    finish: finishOnboardingTour,
    next: nextOnboardingStep,
    prev: prevOnboardingStep,
    goTo: goToOnboardingStep,
    maybeAutoShow: maybeAutoShowOnboarding,
    hasCompleted: hasCompletedOnboarding,
    reset: resetOnboardingForTesting
  };
})(typeof window !== 'undefined' ? window : globalThis);
