/**
 * MasterENG - Social & Learning Profile Engine
 * Handcrafted editorial profile UI focused exclusively on active learning worlds,
 * CEFR progression, 3D exploration, community stats, and active achievements.
 *
 * Exposes:
 *  - window.MasterENGSocialProfile
 *  - window.renderUserProfile
 *  - window.renderProfileModalContent
 *  - window.openEditProfileModal
 *  - window.openAddHobbyModal
 *  - window.openEditSocialLinksModal
 *  - window.openEditCoverModal
 *  - window.triggerAvatarUpload
 *  - window.triggerCoverUpload
 *  - window.closeProfileModal
 *  - window.closeSocialProfile
 *  - window.confirmProfileLogout
 */
(function (global) {
  'use strict';

  // ============================================================================
  // 1. AUTO-INJECT CSS STYLESHEET IF MISSING
  // ============================================================================
  function ensurePetProfileStylesheet() {
    if (typeof document === 'undefined') return;
    if (!document.querySelector('link[href*="pet_profile.css"]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'css/pet_profile.css';
      document.head.appendChild(link);
    }
  }
  ensurePetProfileStylesheet();

  // ============================================================================
  // 2. CONSTANTS & CURATED EDITORIAL PRESETS
  // ============================================================================
  const STORAGE_KEY_SOCIAL = 'mastereng_profile_social_data';
  const MIGRATION_FLAG_V4 = 'mastereng_profile_clean_v4';

  const DEFAULT_AVATARS = [
    { id: 'scholar', emoji: '🎓', label: 'Académico' },
    { id: 'fox', emoji: '🦊', label: 'Zorro' },
    { id: 'owl', emoji: '🦉', label: 'Búho' },
    { id: 'compass', emoji: '🧭', label: 'Explorador' },
    { id: 'music', emoji: '🎧', label: 'Melómano' },
    { id: 'book', emoji: '📖', label: 'Lector' },
    { id: 'globe', emoji: '🌍', label: 'Políglota' },
    { id: 'spark', emoji: '✦', label: 'Clásico' }
  ];

  const DEFAULT_COVERS = [
    { id: 'obsidian', name: 'Obsidiana', bg: 'linear-gradient(135deg, #0B0D12 0%, #151B28 55%, #1E293B 100%)' },
    { id: 'midnight', name: 'Índigo Nocturno', bg: 'linear-gradient(135deg, #0B0F1E 0%, #161B33 55%, #232B4D 100%)' },
    { id: 'emerald', name: 'Bosque Profundo', bg: 'linear-gradient(135deg, #091512 0%, #0F2620 55%, #163A31 100%)' },
    { id: 'espresso', name: 'Espresso Cálido', bg: 'linear-gradient(135deg, #16110E 0%, #261B14 55%, #3B281B 100%)' },
    { id: 'amber', name: 'Ámbar Editorial', bg: 'linear-gradient(135deg, #14110E 0%, #2B1F11 55%, #463014 100%)' },
    { id: 'graphite', name: 'Grafito', bg: 'linear-gradient(135deg, #0E1117 0%, #1C212E 55%, #2A3244 100%)' }
  ];

  const COMMON_HOBBIES = [
    'Conversación en inglés',
    'Música y letras',
    'Lectura clásica',
    'Viajes y cultura',
    'Tecnología y código',
    'Cine en idioma original',
    'Diseño y arte',
    'Juegos de palabras',
    'Podcasts',
    'Café y charla'
  ];

  const SVG_ICONS = {
    camera: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>',
    edit: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>',
    shield: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    logout: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>',
    mapPin: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
    target: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>',
    calendar: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
    copy: '<svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    award: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/></svg>',
    compass: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>',
    book: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
    users: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    music: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
    flame: '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>',
    check: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    globe: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
    instagram: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/></svg>',
    github: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22"/></svg>',
    linkedin: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"/><rect x="2" y="9" width="4" height="12"/><circle cx="4" cy="4" r="2"/></svg>',
    link: '<svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>'
  };

  // ============================================================================
  // 3. DATA CLEANUP MIGRATION (REMOVE LEGACY / LOCKED PLACEHOLDERS)
  // ============================================================================
  function runProfileCleanupMigration() {
    try {
      if (localStorage.getItem(MIGRATION_FLAG_V4) === 'true') return;

      const raw = localStorage.getItem(STORAGE_KEY_SOCIAL);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (parsed.location && parsed.location.includes('Ciudad de México')) {
            parsed.location = 'Sin especificar';
          }
          if (parsed.relationship && (
            parsed.relationship.includes('Criador Solitario') ||
            parsed.relationship.includes('Sin compañero de crianza') ||
            parsed.relationship.includes('Compañero de Crianza')
          )) {
            parsed.relationship = 'Aprendizaje activo';
          }
          if (parsed.bio && (
            parsed.bio.includes('Explorando MasterENG en modo invitado') ||
            parsed.bio.includes('Dominando el inglés con IA y cuidando de mis mascotas')
          )) {
            parsed.bio = '';
          }
          if (parsed.socialLinks && (
            parsed.socialLinks.instagram === 'mastereng_learner' ||
            parsed.socialLinks.twitter === 'mastereng_ai' ||
            parsed.socialLinks.tiktok === 'english.fluent' ||
            (parsed.socialLinks.facebook && parsed.socialLinks.facebook.includes('mastereng'))
          )) {
            parsed.socialLinks = {};
          }
          if (Array.isArray(parsed.hobbies) && parsed.hobbies.includes('🐾 Pet Lover')) {
            parsed.hobbies = parsed.hobbies.filter(h => !String(h).includes('Pet Lover'));
          }
          delete parsed.pet;
          delete parsed.sharedPets;
          localStorage.setItem(STORAGE_KEY_SOCIAL, JSON.stringify(parsed));
        }
      }
      localStorage.setItem(MIGRATION_FLAG_V4, 'true');
    } catch (err) {
      console.warn('[ProfileSocial] Cleanup migration warning:', err);
    }
  }
  runProfileCleanupMigration();

  // ============================================================================
  // 4. DATA PERSISTENCE & CLOUD SYNC
  // ============================================================================
  function getStoredUser() {
    try {
      const raw = localStorage.getItem('mastereng_user') || localStorage.getItem('english_app_user_session');
      if (raw) {
        const u = JSON.parse(raw);
        if (u && typeof u === 'object') {
          u.username = u.username || u.name || (u.email ? u.email.split('@')[0] : 'Estudiante');
          return u;
        }
      }
      return { role: 'guest', username: 'Invitado' };
    } catch (_) {
      return { role: 'guest', username: 'Invitado' };
    }
  }

  function getSocialProfileData(user) {
    runProfileCleanupMigration();
    let data = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY_SOCIAL);
      if (raw) data = JSON.parse(raw);
    } catch (_) {}

    const defaultState = {
      coverPhoto: DEFAULT_COVERS[0].bg,
      coverId: 'obsidian',
      avatarType: 'emoji',
      avatarEmoji: '🎓',
      avatarCustomUrl: (user && user.avatar && user.avatar.startsWith('data:')) ? user.avatar : '',
      bio: '',
      location: 'Sin especificar',
      relationship: 'Aprendizaje activo',
      hobbies: [],
      socialLinks: {}
    };

    if (!data || (data._ownerKey && user && user.username && data._ownerKey !== String(user.username).toLowerCase())) {
      data = Object.assign({}, defaultState, { _ownerKey: user && user.username ? String(user.username).toLowerCase() : '' });
      saveSocialProfileData(data);
    } else {
      data = Object.assign({}, defaultState, data);
      if (user && user.username) data._ownerKey = String(user.username).toLowerCase();
      if (!Array.isArray(data.hobbies)) data.hobbies = [];
      if (!data.socialLinks || typeof data.socialLinks !== 'object') data.socialLinks = {};
      if (data.bio && data.bio.includes("Haz clic en 'Editar Perfil'")) data.bio = '';
      if (data.relationship && data.relationship.includes('compañero de crianza')) {
        data.relationship = 'Aprendizaje activo';
      }
    }

    return data;
  }

  function saveSocialProfileData(data) {
    try {
      localStorage.setItem(STORAGE_KEY_SOCIAL, JSON.stringify(data));
    } catch (err) {
      console.warn('[ProfileSocial] Error saving profile:', err);
    }
  }

  function pushProfilePayloadToCloud(user, social, extra = {}) {
    if (!user || user.role === 'guest' || !user.username) return;
    const payload = Object.assign({
      username: user.username,
      bio: social.bio || '',
      location: social.location || 'Sin especificar',
      relationship: social.relationship || 'Aprendizaje activo',
      coverPhoto: social.coverPhoto,
      avatarType: social.avatarType,
      avatarEmoji: social.avatarEmoji,
      avatarCustomUrl: social.avatarCustomUrl,
      hobbies: social.hobbies,
      socialLinks: social.socialLinks
    }, extra);

    if (typeof window !== 'undefined' && typeof window.saveToDatabase === 'function') {
      window.saveToDatabase('/api/profile/update', payload);
    } else if (typeof fetch === 'function') {
      const upUrl = (window.BackendSync && typeof window.BackendSync.resolveUrl === 'function')
        ? window.BackendSync.resolveUrl('/profile/update')
        : '/api/profile/update';
      const upHeaders = (window.BackendSync && typeof window.BackendSync.getAuthHeaders === 'function')
        ? window.BackendSync.getAuthHeaders()
        : { 'Content-Type': 'application/json' };
      fetch(upUrl, {
        method: 'POST',
        headers: upHeaders,
        body: JSON.stringify(payload)
      }).catch(() => {});
    }
  }

  let _lastProfileCloudSyncUser = '';
  function syncSocialProfileFromCloud(user) {
    if (!user || user.role === 'guest' || !user.username || typeof fetch !== 'function') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const uname = String(user.username).trim();
    if (!uname || _lastProfileCloudSyncUser === uname.toLowerCase()) return;
    _lastProfileCloudSyncUser = uname.toLowerCase();

    const url = (window.BackendSync && typeof window.BackendSync.resolveUrl === 'function')
      ? window.BackendSync.resolveUrl(`/profile/${encodeURIComponent(uname)}`)
      : `/api/profile/${encodeURIComponent(uname)}`;
    const headers = (window.BackendSync && typeof window.BackendSync.getAuthHeaders === 'function')
      ? window.BackendSync.getAuthHeaders()
      : { 'Content-Type': 'application/json' };

    fetch(url, { headers, cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(resData => {
        if (!resData || !resData.success || !resData.profile) return;
        const p = resData.profile;
        const current = getSocialProfileData(user);
        const merged = {
          ...current,
          _ownerKey: uname.toLowerCase(),
          bio: p.bio !== undefined ? p.bio : current.bio,
          location: p.location || current.location,
          relationship: p.relationship || current.relationship,
          coverPhoto: p.coverPhoto || current.coverPhoto,
          avatarType: p.avatarType || current.avatarType,
          avatarEmoji: p.avatarEmoji || current.avatarEmoji,
          avatarCustomUrl: p.avatarCustomUrl || current.avatarCustomUrl,
          hobbies: (Array.isArray(p.hobbies) && p.hobbies.length > 0) ? p.hobbies : current.hobbies,
          socialLinks: (p.socialLinks && Object.keys(p.socialLinks).length > 0) ? p.socialLinks : current.socialLinks
        };
        saveSocialProfileData(merged);
        const pm = document.getElementById('profileModal');
        if (pm && !pm.classList.contains('hidden')) {
          renderSocialProfileView();
        }
      })
      .catch(() => {});
  }

  // ============================================================================
  // 5. ACTIVE WORLDS METRICS & CEFR RANK (ZERO LOCKED WORLDS)
  // ============================================================================
  function calculateEnglishRank(user) {
    let exp = parseInt(user.exp, 10);
    if (isNaN(exp)) {
      try {
        exp = parseInt(localStorage.getItem('mastereng_user_exp'), 10) || 0;
      } catch (_) {
        exp = 0;
      }
    }
    exp = Math.max(0, exp);

    let tierCode = 'A1';
    let title = 'Inicial (A1)';
    let tierClass = 'tier-a1';
    let minExp = 0;
    let maxExp = 300;
    let nextTitle = 'Explorador (A2)';

    if (exp >= 5000) {
      tierCode = 'C2';
      title = 'Maestría Nativa (C2)';
      tierClass = 'tier-c2';
      minExp = 5000;
      maxExp = 10000;
      nextTitle = 'Nivel Máximo';
    } else if (exp >= 2500) {
      tierCode = 'C1';
      title = 'Dominio Avanzado (C1)';
      tierClass = 'tier-c1';
      minExp = 2500;
      maxExp = 5000;
      nextTitle = 'Maestría Nativa (C2)';
    } else if (exp >= 1300) {
      tierCode = 'B2';
      title = 'Fluidez Sólida (B2)';
      tierClass = 'tier-b2';
      minExp = 1300;
      maxExp = 2500;
      nextTitle = 'Dominio Avanzado (C1)';
    } else if (exp >= 700) {
      tierCode = 'B1';
      title = 'Intermedio (B1)';
      tierClass = 'tier-b1';
      minExp = 700;
      maxExp = 1300;
      nextTitle = 'Fluidez Sólida (B2)';
    } else if (exp >= 300) {
      tierCode = 'A2';
      title = 'Explorador (A2)';
      tierClass = 'tier-a2';
      minExp = 300;
      maxExp = 700;
      nextTitle = 'Intermedio (B1)';
    }

    const progressInRange = Math.max(0, exp - minExp);
    const rangeSpan = Math.max(1, maxExp - minExp);
    const percent = exp >= 5000 ? 100 : Math.min(100, Math.round((progressInRange / rangeSpan) * 100));

    let streak = parseInt(user.streak_days || user.streak, 10);
    if (isNaN(streak)) {
      try {
        streak = parseInt(localStorage.getItem('mastereng_streak_days'), 10) || 0;
      } catch (_) {
        streak = 0;
      }
    }

    return {
      tierCode,
      title,
      tierClass,
      currentExp: exp,
      level: Math.floor(exp / 100) + 1,
      minExp,
      maxExp,
      neededForNext: exp >= 5000 ? 0 : Math.max(0, maxExp - exp),
      percent,
      nextTitle,
      streak: Math.max(0, streak)
    };
  }

  function calculateActiveWorldsStats(user, social) {
    // 1. Entorno 3D (7 mundos activos)
    let discoveredIds = [];
    let learnedIds = [];
    try {
      const rawDisc = localStorage.getItem('mastereng_world3d_discovered_v2');
      if (rawDisc) {
        const parsed = JSON.parse(rawDisc);
        if (Array.isArray(parsed)) discoveredIds = parsed;
      }
    } catch (_) {}
    try {
      const rawLearn = localStorage.getItem('mastereng_world3d_learned_v2') || localStorage.getItem('mastereng_learned_words');
      if (rawLearn) {
        const parsed = JSON.parse(rawLearn);
        learnedIds = Array.isArray(parsed) ? parsed : Object.keys(parsed || {});
      }
    } catch (_) {}

    const activeScenarioPrefixes = ['house', 'supermarket', 'rest', 'hotel', 'dating', 'garden', 'space'];
    const visitedWorlds = new Set();
    discoveredIds.concat(learnedIds).forEach(id => {
      const s = String(id || '').toLowerCase();
      activeScenarioPrefixes.forEach(p => {
        if (s.startsWith(p + '_') || s.includes(p)) visitedWorlds.add(p);
      });
    });

    let total3DObjects = 350;
    if (typeof window !== 'undefined' && window.WORLD_TOUR_SCENARIOS) {
      let sum = 0;
      Object.keys(window.WORLD_TOUR_SCENARIOS).forEach(k => {
        const objs = window.WORLD_TOUR_SCENARIOS[k] && window.WORLD_TOUR_SCENARIOS[k].objects;
        if (Array.isArray(objs)) sum += objs.length;
      });
      if (sum > 0) total3DObjects = sum;
    }

    // 2. Ruta de Aprendizaje (10 módulos activos)
    let completedNodesCount = 0;
    let activeModulesCount = 0;
    try {
      if (Array.isArray(user.modules)) {
        activeModulesCount = user.modules.length;
        user.modules.forEach(m => {
          if (Array.isArray(m.completed_nodes)) completedNodesCount += m.completed_nodes.length;
        });
      }
      const rawMod = localStorage.getItem('mastereng_completed_nodes') || localStorage.getItem('mastereng_module_progress');
      if (rawMod && completedNodesCount === 0) {
        const parsed = JSON.parse(rawMod);
        if (Array.isArray(parsed)) completedNodesCount = parsed.length;
        else if (parsed && typeof parsed === 'object') {
          Object.values(parsed).forEach(v => {
            if (Array.isArray(v)) completedNodesCount += v.length;
            else if (v && Array.isArray(v.completed_nodes)) completedNodesCount += v.completed_nodes.length;
          });
        }
      }
    } catch (_) {}

    // 3. Comunidad (Contactos reales)
    let friendsCount = 0;
    try {
      const rawContacts = localStorage.getItem('mastereng_social_contacts_v1');
      if (rawContacts) {
        const parsed = JSON.parse(rawContacts);
        if (Array.isArray(parsed)) friendsCount = parsed.length;
      }
    } catch (_) {}

    // 4. Estudio Musical (canciones practicadas / calibradas)
    let songsPracticed = 0;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i) || '';
        if (k.startsWith('k_offset_') || k.startsWith('karaoke_offset_')) {
          songsPracticed++;
        }
      }
    } catch (_) {}

    const exp = Math.max(0, parseInt(user.exp, 10) || parseInt(localStorage.getItem('mastereng_user_exp'), 10) || 0);
    const streak = Math.max(0, parseInt(user.streak_days || user.streak, 10) || parseInt(localStorage.getItem('mastereng_streak_days'), 10) || 0);
    const hasSocialCustomization = Boolean(
      (social && social.bio && social.bio.trim().length > 0) ||
      (social && Array.isArray(social.hobbies) && social.hobbies.length > 0) ||
      (social && social.socialLinks && Object.keys(social.socialLinks).length > 0)
    );

    const achievements = [
      {
        id: 'first_steps',
        title: 'Primeros Pasos',
        desc: 'Alcanza 20 EXP en cualquier módulo activo',
        world: 'Ruta de Aprendizaje',
        unlocked: exp >= 20,
        progress: `${Math.min(exp, 20)}/20 EXP`
      },
      {
        id: 'world3d_explorer',
        title: 'Explorador 3D',
        desc: 'Descubre 10 objetos en los 7 mundos 3D',
        world: 'Entorno 3D',
        unlocked: discoveredIds.length >= 10,
        progress: `${Math.min(discoveredIds.length, 10)}/10 objetos`
      },
      {
        id: 'vocab_builder',
        title: 'Léxico Activo',
        desc: 'Domina 25 términos bilingües',
        world: 'Entorno 3D & Academia',
        unlocked: learnedIds.length >= 25,
        progress: `${Math.min(learnedIds.length, 25)}/25 términos`
      },
      {
        id: 'streak_keeper',
        title: 'Constancia Diaria',
        desc: 'Mantén una racha de 3 días de estudio',
        world: 'Progreso Global',
        unlocked: streak >= 3,
        progress: `${Math.min(streak, 3)}/3 días`
      },
      {
        id: 'cefr_b1',
        title: 'Nivel Intermedio B1',
        desc: 'Supera los 700 EXP en tu ruta CEFR',
        world: 'Ruta de Aprendizaje',
        unlocked: exp >= 700,
        progress: `${Math.min(exp, 700)}/700 EXP`
      },
      {
        id: 'community_member',
        title: 'Identidad Activa',
        desc: 'Personaliza tu perfil o conecta con un amigo',
        world: 'Comunidad',
        unlocked: friendsCount >= 1 || hasSocialCustomization,
        progress: (friendsCount >= 1 || hasSocialCustomization) ? 'Completado' : 'Pendiente'
      }
    ];

    return {
      discoveredCount: discoveredIds.length,
      learnedCount: learnedIds.length,
      worldsExploredCount: visitedWorlds.size,
      totalWorlds: 7,
      total3DObjects,
      completedNodesCount,
      activeModulesCount,
      friendsCount,
      songsPracticed,
      achievements,
      unlockedCount: achievements.filter(a => a.unlocked).length
    };
  }

  function formatMemberSince(user) {
    const rawDate = user && (user.created_at || user.createdAt);
    if (rawDate) {
      try {
        const d = new Date(rawDate);
        if (!isNaN(d.getTime())) {
          return d.toLocaleDateString('es-ES', { month: 'short', year: 'numeric' });
        }
      } catch (_) {}
    }
    return 'Miembro activo';
  }

  // ============================================================================
  // 6. UPLOAD DE AVATAR (CANVAS 256x256)
  // ============================================================================
  function triggerAvatarUpload(e) {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    let fileInput = document.getElementById('profileAvatarFileInput');
    if (!fileInput) {
      fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.id = 'profileAvatarFileInput';
      fileInput.accept = 'image/*';
      fileInput.style.display = 'none';
      document.body.appendChild(fileInput);
    }

    fileInput.onchange = function (ev) {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = function (event) {
        const img = new Image();
        img.onload = function () {
          const canvas = document.createElement('canvas');
          canvas.width = 256;
          canvas.height = 256;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;

          const size = Math.min(img.width, img.height);
          const sx = (img.width - size) / 2;
          const sy = (img.height - size) / 2;
          ctx.drawImage(img, sx, sy, size, size, 0, 0, 256, 256);

          const compressedBase64 = canvas.toDataURL('image/jpeg', 0.82);

          const user = getStoredUser();
          const social = getSocialProfileData(user);
          social.avatarType = 'custom';
          social.avatarCustomUrl = compressedBase64;
          saveSocialProfileData(social);

          user.avatar = compressedBase64;
          try {
            localStorage.setItem('mastereng_user', JSON.stringify(user));
          } catch (_) {}

          pushProfilePayloadToCloud(user, social, {
            avatarType: 'custom',
            avatarCustomUrl: compressedBase64,
            avatar: compressedBase64
          });

          renderSocialProfileView();
          notifyToast('Foto de perfil actualizada.');
        };
        img.src = event.target.result;
      };
      reader.readAsDataURL(file);
      fileInput.value = '';
    };

    fileInput.click();
  }
  global.triggerAvatarUpload = triggerAvatarUpload;

  function notifyToast(msg, icon = '') {
    if (typeof window !== 'undefined' && typeof window.showFloatingToast === 'function') {
      window.showFloatingToast(msg, icon);
    } else if (typeof showFloatingToast === 'function') {
      showFloatingToast(msg, icon);
    } else {
      console.log(msg);
    }
  }

  // ============================================================================
  // 7. RENDERER PRINCIPAL DEL PERFIL (ESTÉTICA EDITORIAL LIMPIA, SOLO MUNDOS ACTIVOS)
  // ============================================================================
  function renderSocialProfileView() {
    ensurePetProfileStylesheet();

    const container = document.getElementById('profile-content') || document.getElementById('profileModalBody');
    if (!container) return;

    const user = getStoredUser();
    const isGuest = !user || user.role === 'guest' || user.username === 'Invitado';

    if (isGuest) {
      container.innerHTML = `
        <div class="profile-social-container profile-guest-shell">
          <div class="profile-guest-card">
            <div class="profile-guest-header">
              <div class="profile-guest-avatar">
                <span>👤</span>
              </div>
              <div class="profile-guest-identity">
                <div class="flex items-center gap-2 flex-wrap">
                  <h3>Invitado</h3>
                  <span class="profile-guest-pill">Sesión temporal</span>
                </div>
                <p>Modo de exploración rápida sin sincronización en la nube</p>
              </div>
            </div>

            <div class="profile-guest-notice">
              <p>Estás explorando en modo de prueba. Tu progreso no se guardará de forma permanente ni aparecerá en tus logros activos.</p>
            </div>

            <div class="profile-guest-actions">
              <button type="button" onclick="window.openLoginFromProfile('login')" class="btn-profile-primary flex-1 justify-center">
                <span>Iniciar Sesión</span>
              </button>
              <button type="button" onclick="window.openLoginFromProfile('register')" class="btn-profile-secondary flex-1 justify-center">
                <span>Crear Cuenta / Registrarse</span>
              </button>
              <button type="button" id="profileReplayTutorialBtn" onclick="event.stopPropagation(); window.closeAllModals(); if(typeof window.openOnboardingTour==='function') window.openOnboardingTour({ force: true });" class="btn-profile-secondary flex-1 justify-center" title="Ver tutorial de la app">
                <span>🎬 Ver tutorial de la app</span>
              </button>
            </div>
          </div>
        </div>
      `;
      return;
    }

    const social = getSocialProfileData(user);
    syncSocialProfileFromCloud(user);

    const engRank = calculateEnglishRank(user);
    const activeStats = calculateActiveWorldsStats(user, social);

    const isAdmin = Boolean(
      user && (
        user.role === 'admin' ||
        ['admin'].includes(String(user.username || '').toLowerCase()) ||
        String(user.email || '').toLowerCase().includes('admin')
      )
    );

    const gameId = user.gameId || user.game_id || (window.generateOrGetGameId ? window.generateOrGetGameId(user) : 'MENG-0001');
    const memberSince = formatMemberSince(user);

    let avatarHtml = `<span class="select-none">${escapeHtml(social.avatarEmoji || '🎓')}</span>`;
    if (social.avatarType === 'custom' && social.avatarCustomUrl) {
      avatarHtml = `<img src="${social.avatarCustomUrl}" alt="Avatar" class="w-full h-full object-cover rounded-[14px]" />`;
    } else if (user.avatar && !social.avatarEmoji) {
      avatarHtml = `<img src="${user.avatar}" alt="Avatar" class="w-full h-full object-cover rounded-[14px]" />`;
    }

    const coverStyle = social.coverPhoto.startsWith('data:') || social.coverPhoto.startsWith('http')
      ? `background-image: url('${social.coverPhoto}');`
      : `background: ${social.coverPhoto};`;

    const socialLinks = social.socialLinks || {};
    const validSocialKeys = Object.keys(socialLinks).filter(k => Boolean(socialLinks[k] && String(socialLinks[k]).trim()));
    const hasAnySocial = validSocialKeys.length > 0;
    const hobbies = Array.isArray(social.hobbies) ? social.hobbies : [];

    container.innerHTML = `
      <div class="profile-social-container">

        <!-- 1. PORTADA SOBRIA -->
        <div class="profile-cover-wrapper" style="${coverStyle}">
          <div class="profile-cover-overlay"></div>
          <button type="button" onclick="event.stopPropagation(); window.openEditCoverModal(event)" class="cover-edit-btn" title="Personalizar portada">
            ${SVG_ICONS.camera}
            <span>Portada</span>
          </button>
        </div>

        <!-- 2. IDENTIDAD, ACCIONES Y METADATOS -->
        <div class="profile-header-main">
          <div class="profile-avatar-row">
            <div class="profile-avatar-wrapper ${engRank.tierClass}">
              <div class="profile-avatar-img">
                ${avatarHtml}
              </div>
              <button type="button" class="profile-avatar-badge" onclick="event.stopPropagation(); window.triggerAvatarUpload(event)" title="Cambiar foto de perfil" aria-label="Cambiar foto de perfil">
                ${SVG_ICONS.camera}
              </button>
            </div>

            <div class="profile-action-buttons">
              <button type="button" onclick="event.stopPropagation(); window.openEditProfileModal('general', event)" class="btn-profile-primary">
                ${SVG_ICONS.edit}
                <span>Editar perfil</span>
              </button>

              ${isAdmin ? `
                <button type="button" onclick="event.stopPropagation(); window.closeAllModals(); if(typeof window.openAdminDashboardModal==='function') window.openAdminDashboardModal(event);" class="btn-profile-secondary">
                  ${SVG_ICONS.shield}
                  <span>Panel Admin</span>
                </button>
              ` : ''}

              <button type="button" id="profileReplayTutorialBtn" onclick="event.stopPropagation(); window.closeAllModals(); if(typeof window.openOnboardingTour==='function') window.openOnboardingTour({ force: true });" class="btn-profile-secondary" title="Ver tutorial de la app">
                <span>🎬 Ver tutorial de la app</span>
              </button>

              <button type="button" onclick="event.stopPropagation(); window.closeProfileModal(event)" class="btn-profile-secondary" title="Cerrar perfil">
                <span>Salir</span>
              </button>

              <button type="button" onclick="event.stopPropagation(); window.confirmProfileLogout(event)" class="btn-profile-danger" title="Cerrar sesión">
                ${SVG_ICONS.logout}
                <span>Cerrar Sesión</span>
              </button>
            </div>
          </div>

          <div class="profile-names-group">
            <div class="profile-title-line">
              <h3>${escapeHtml(user.username || 'Estudiante')}</h3>
              <button type="button" onclick="event.stopPropagation(); window.copyProfileGameId('${escapeHtml(gameId)}')" class="profile-tag-badge" title="Copiar ID de jugador">
                <span>${escapeHtml(gameId)}</span>
                ${SVG_ICONS.copy}
              </button>
              ${isAdmin ? '<span class="profile-role-badge">Administrador</span>' : ''}
            </div>
            ${user.email ? `<p class="profile-email-sub">${escapeHtml(user.email)}</p>` : ''}
            ${social.bio
              ? `<p class="profile-bio-text">${escapeHtml(social.bio)}</p>`
              : `<p class="profile-bio-text profile-bio-empty">Agrega una breve presentación desde Editar perfil.</p>`
            }
          </div>

          <div class="profile-details-grid">
            <div class="profile-detail-item">
              <span class="profile-detail-icon">${SVG_ICONS.mapPin}</span>
              <span>Ubicación: <strong>${escapeHtml(social.location)}</strong></span>
            </div>
            <div class="profile-detail-item">
              <span class="profile-detail-icon">${SVG_ICONS.target}</span>
              <span>Enfoque: <strong>${escapeHtml(social.relationship)}</strong></span>
            </div>
            <div class="profile-detail-item">
              <span class="profile-detail-icon">${SVG_ICONS.calendar}</span>
              <span>Registro: <strong>${escapeHtml(memberSince)}</strong></span>
            </div>
          </div>

          <!-- Intereses -->
          <div class="profile-hobbies-section">
            <span class="profile-section-micro-label">Intereses</span>
            ${hobbies.length > 0 ? hobbies.map(h => `
              <span class="hobby-pill">
                <span>${escapeHtml(h)}</span>
                <button type="button" onclick="event.stopPropagation(); window.removeSocialHobby('${escapeHtml(h).replace(/'/g, "\\'")}')" class="hobby-remove-btn" title="Eliminar interés">&times;</button>
              </span>
            `).join('') : `
              <span class="profile-muted-note">Sin intereses añadidos</span>
            `}
            <button type="button" onclick="event.stopPropagation(); window.openAddHobbyModal(event)" class="hobby-pill hobby-add-pill">
              <span>+ Añadir</span>
            </button>
          </div>
        </div>

        <!-- 3. ENLACES SOCIALES -->
        <div class="profile-social-links-bar">
          <span class="profile-section-micro-label flex items-center gap-1.5">
            ${SVG_ICONS.globe}
            <span>Enlaces</span>
          </span>

          <div class="profile-social-links-list">
            ${hasAnySocial ? `
              ${socialLinks.instagram ? `<a href="${getSocialUrl(socialLinks.instagram, 'instagram')}" target="_blank" rel="noopener noreferrer" class="social-pill-link">${SVG_ICONS.instagram}<span>${escapeHtml(getSocialDisplay(socialLinks.instagram, 'instagram'))}</span></a>` : ''}
              ${socialLinks.tiktok ? `<a href="${getSocialUrl(socialLinks.tiktok, 'tiktok')}" target="_blank" rel="noopener noreferrer" class="social-pill-link">${SVG_ICONS.music}<span>${escapeHtml(getSocialDisplay(socialLinks.tiktok, 'tiktok'))}</span></a>` : ''}
              ${socialLinks.facebook ? `<a href="${getSocialUrl(socialLinks.facebook, 'facebook')}" target="_blank" rel="noopener noreferrer" class="social-pill-link">${SVG_ICONS.link}<span>${escapeHtml(getSocialDisplay(socialLinks.facebook, 'facebook'))}</span></a>` : ''}
              ${socialLinks.twitter ? `<a href="${getSocialUrl(socialLinks.twitter, 'twitter')}" target="_blank" rel="noopener noreferrer" class="social-pill-link">${SVG_ICONS.link}<span>${escapeHtml(getSocialDisplay(socialLinks.twitter, 'twitter'))}</span></a>` : ''}
              ${socialLinks.github ? `<a href="${getSocialUrl(socialLinks.github, 'github')}" target="_blank" rel="noopener noreferrer" class="social-pill-link">${SVG_ICONS.github}<span>${escapeHtml(getSocialDisplay(socialLinks.github, 'github'))}</span></a>` : ''}
              ${socialLinks.linkedin ? `<a href="${getSocialUrl(socialLinks.linkedin, 'linkedin')}" target="_blank" rel="noopener noreferrer" class="social-pill-link">${SVG_ICONS.linkedin}<span>${escapeHtml(getSocialDisplay(socialLinks.linkedin, 'linkedin'))}</span></a>` : ''}
            ` : `<span class="profile-muted-note">Sin redes vinculadas</span>`}
          </div>

          <button type="button" onclick="event.stopPropagation(); window.openEditSocialLinksModal(event)" class="profile-inline-action">
            Configurar enlaces
          </button>
        </div>

        <!-- 4. RESUMEN DE MUNDOS ACTIVOS (SIN MUNDOS BLOQUEADOS) -->
        <div class="profile-badges-container">

          <!-- TARJETA A: DOMINIO CEFR & ACADEMIA -->
          <div class="profile-panel-card ${engRank.tierClass}">
            <div class="profile-panel-header">
              <span class="profile-panel-eyebrow">Progreso CEFR</span>
              <span class="profile-exp-chip">${engRank.currentExp} EXP</span>
            </div>

            <div class="rank-shield-display">
              <div class="rank-shield-icon">
                ${engRank.tierCode}
              </div>
              <div class="rank-info-text">
                <h4>${engRank.title}</h4>
                <p>Nivel ${engRank.level} &bull; ${engRank.neededForNext > 0 ? `Faltan ${engRank.neededForNext} EXP para ${engRank.nextTitle}` : 'Nivel máximo alcanzado'}</p>
              </div>
            </div>

            <div class="rank-progress-wrapper">
              <div class="rank-progress-labels">
                <span>${engRank.nextTitle}</span>
                <span class="profile-pct-text">${engRank.percent}%</span>
              </div>
              <div class="rank-progress-bar-bg">
                <div class="rank-progress-bar-fill" style="width: ${engRank.percent}%;"></div>
              </div>
            </div>

            <div class="rank-stats-pills">
              <div class="stat-metric-pill">
                <span class="num">${activeStats.learnedCount}</span>
                <span class="lbl">Términos</span>
              </div>
              <div class="stat-metric-pill">
                <span class="num">${engRank.streak} d</span>
                <span class="lbl">Racha</span>
              </div>
              <div class="stat-metric-pill">
                <span class="num">${activeStats.unlockedCount}/${activeStats.achievements.length}</span>
                <span class="lbl">Logros</span>
              </div>
            </div>
          </div>

          <!-- TARJETA B: ACTIVIDAD EN MUNDOS DISPONIBLES -->
          <div class="profile-panel-card">
            <div class="profile-panel-header">
              <span class="profile-panel-eyebrow">Mundos Activos</span>
              <span class="profile-subtle-chip">7 disponibles</span>
            </div>

            <div class="profile-worlds-list">
              <div class="profile-world-row">
                <div class="profile-world-icon">${SVG_ICONS.compass}</div>
                <div class="profile-world-meta">
                  <span class="name">Entorno 3D Interactivo</span>
                  <span class="detail">${activeStats.discoveredCount} objetos descubiertos &bull; ${activeStats.worldsExploredCount}/${activeStats.totalWorlds} escenarios</span>
                </div>
                <button type="button" onclick="event.stopPropagation(); window.closeProfileModal(event); if(typeof window.openWorld3DLobby==='function') window.openWorld3DLobby();" class="profile-world-cta">Explorar</button>
              </div>

              <div class="profile-world-row">
                <div class="profile-world-icon">${SVG_ICONS.book}</div>
                <div class="profile-world-meta">
                  <span class="name">Ruta de Aprendizaje</span>
                  <span class="detail">${activeStats.completedNodesCount > 0 ? `${activeStats.completedNodesCount} lecciones completadas` : '10 módulos A1–C2 listos'}</span>
                </div>
                <button type="button" onclick="event.stopPropagation(); window.closeProfileModal(event); if(typeof window.openPortalModules==='function') window.openPortalModules('path');" class="profile-world-cta">Practicar</button>
              </div>

              <div class="profile-world-row">
                <div class="profile-world-icon">${SVG_ICONS.music}</div>
                <div class="profile-world-meta">
                  <span class="name">Estudio Musical &amp; Cuentos</span>
                  <span class="detail">${activeStats.songsPracticed > 0 ? `${activeStats.songsPracticed} canciones calibradas` : 'Sincronización de letras y lectura'}</span>
                </div>
                <button type="button" onclick="event.stopPropagation(); window.closeProfileModal(event); if(typeof window.openKaraokePortal==='function') window.openKaraokePortal();" class="profile-world-cta">Abrir</button>
              </div>

              <div class="profile-world-row">
                <div class="profile-world-icon">${SVG_ICONS.users}</div>
                <div class="profile-world-meta">
                  <span class="name">Comunidad &amp; Headbanz</span>
                  <span class="detail">${activeStats.friendsCount} ${activeStats.friendsCount === 1 ? 'contacto agregado' : 'contactos agregados'}</span>
                </div>
                <button type="button" onclick="event.stopPropagation(); window.closeProfileModal(event); if(typeof window.navigateTo==='function') window.navigateTo('social');" class="profile-world-cta">Chat</button>
              </div>
            </div>
          </div>

          <!-- SECCIÓN C: LOGROS DE MUNDOS ACTIVOS -->
          <div class="profile-panel-card profile-achievements-panel">
            <div class="profile-panel-header">
              <span class="profile-panel-eyebrow flex items-center gap-1.5">
                ${SVG_ICONS.award}
                <span>Logros Activos</span>
              </span>
              <span class="profile-subtle-chip">${activeStats.unlockedCount} de ${activeStats.achievements.length} desbloqueados</span>
            </div>

            <div class="profile-achievements-grid">
              ${activeStats.achievements.map(ach => `
                <div class="profile-achievement-item ${ach.unlocked ? 'is-unlocked' : 'is-locked'}">
                  <div class="ach-status-dot">${ach.unlocked ? SVG_ICONS.check : ''}</div>
                  <div class="ach-body">
                    <div class="ach-top">
                      <h5>${escapeHtml(ach.title)}</h5>
                      <span class="ach-progress">${escapeHtml(ach.progress)}</span>
                    </div>
                    <p>${escapeHtml(ach.desc)}</p>
                    <span class="ach-world">${escapeHtml(ach.world)}</span>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- SECCIÓN D: CUMPLIMIENTO LEGAL Y ELIMINACIÓN DE CUENTA -->
          <div class="profile-panel-card" style="margin-top: 12px; border: 1px solid rgba(244, 63, 94, 0.25);">
            <div class="profile-panel-header">
              <span class="profile-panel-eyebrow">Privacidad, Términos y Cuenta</span>
            </div>
            <div style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px;">
              <button type="button" onclick="event.stopPropagation(); if(typeof window.openPrivacyPolicyModal==='function') window.openPrivacyPolicyModal();" class="btn-profile-secondary" style="font-size: 12px;">
                Política de Privacidad
              </button>
              <button type="button" onclick="event.stopPropagation(); if(typeof window.openTermsModal==='function') window.openTermsModal();" class="btn-profile-secondary" style="font-size: 12px;">
                Términos y Condiciones
              </button>
              <button type="button" id="profileDeleteAccountBtn" onclick="event.stopPropagation(); if(typeof window.openDeleteAccountModal==='function') window.openDeleteAccountModal();" class="btn-profile-danger" style="font-size: 12px; background: rgba(225, 29, 72, 0.2); border-color: rgba(244, 63, 94, 0.45); color: #fda4af;">
                Eliminar mi cuenta y todos mis datos
              </button>
            </div>
          </div>

        </div>

      </div>
    `;
  }

  window.copyProfileGameId = function (gameId) {
    if (!gameId) return;
    copyToClipboard(gameId, `ID copiado: ${gameId}`);
  };

  // ============================================================================
  // 8. NAVEGACIÓN Y CIERRE DE MODAL LIMPIO
  // ============================================================================
  function closeProfileModal(e) {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    if (typeof window.closeAllModals === 'function') {
      window.closeAllModals();
    }
    const modal = document.getElementById('profileModal') || document.getElementById('profile-modal');
    if (modal) {
      modal.style.display = 'none';
      modal.classList.add('hidden');
      modal.classList.remove('active');
    }
  }
  global.closeProfileModal = closeProfileModal;

  function confirmProfileLogout(e) {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    const ok = window.confirm('¿Seguro que deseas cerrar sesión de tu cuenta en este dispositivo?');
    if (ok && typeof window.handleProfileLogout === 'function') {
      window.handleProfileLogout();
    }
  }
  global.confirmProfileLogout = confirmProfileLogout;

  function closeSocialProfile(e) {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    try {
      if (typeof window.closeProfileModal === 'function') window.closeProfileModal();
    } catch (_) {}
    try {
      if (typeof window.closeAllModals === 'function') window.closeAllModals();
    } catch (_) {}
    const targets = ['profileModal', 'profile-modal', 'user-profile-modal', 'social-profile-modal'];
    targets.forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.style.display = 'none';
        el.classList.add('hidden');
        el.classList.remove('active');
      }
    });
  }
  global.closeSocialProfile = closeSocialProfile;
  window.closeSocialProfile = closeSocialProfile;

  // ============================================================================
  // 9. GESTIÓN DE INTERESES & HOBBIES
  // ============================================================================
  function openAddHobbyModal(e) {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    const oldModal = document.getElementById('addHobbyModalOverlay');
    if (oldModal) oldModal.remove();

    const user = getStoredUser();
    const social = getSocialProfileData(user);
    syncSocialProfileFromCloud(user);
    const currentHobbies = Array.isArray(social.hobbies) ? social.hobbies : [];

    const overlay = document.createElement('div');
    overlay.id = 'addHobbyModalOverlay';
    overlay.className = 'profile-edit-modal-overlay';

    overlay.innerHTML = `
      <div class="profile-edit-card" onclick="event.stopPropagation();" style="max-width: 480px; position: relative !important; z-index: 25001 !important;">
        <div class="profile-edit-header">
          <h3>Intereses de Aprendizaje</h3>
          <button type="button" onclick="document.getElementById('addHobbyModalOverlay').remove()" class="profile-modal-close-x">&times;</button>
        </div>

        <div class="space-y-4 py-2">
          <div>
            <label class="edit-label">Añadir interés personalizado</label>
            <div class="flex items-center gap-2">
              <input type="text" id="customHobbyInput" class="edit-input-field flex-1" placeholder="Ej: Fotografía, Ajedrez, Literatura..." maxlength="30" />
              <button type="button" onclick="window.submitCustomHobby()" class="btn-profile-primary px-4 py-2 text-xs">
                <span>Añadir</span>
              </button>
            </div>
          </div>

          <div>
            <label class="edit-label">Sugerencias</label>
            <div class="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto pr-1">
              ${COMMON_HOBBIES.map(ch => `
                <button type="button" onclick="window.addSocialHobby('${escapeHtml(ch)}')" class="hobby-pill cursor-pointer">
                  <span>${escapeHtml(ch)}</span>
                </button>
              `).join('')}
            </div>
          </div>

          <div class="pt-3 border-t border-white/10">
            <label class="edit-label">Seleccionados (${currentHobbies.length})</label>
            <div id="modalCurrentHobbiesList" class="flex flex-wrap gap-1.5 min-h-[38px] p-2.5 bg-[#0D1017] rounded-xl border border-white/10">
              ${currentHobbies.length > 0 ? currentHobbies.map(h => `
                <span class="hobby-pill">
                  <span>${escapeHtml(h)}</span>
                  <button type="button" onclick="window.removeSocialHobby('${escapeHtml(h).replace(/'/g, "\\'")}', true)" class="hobby-remove-btn">&times;</button>
                </span>
              `).join('') : '<span class="profile-muted-note">Sin intereses agregados aún.</span>'}
            </div>
          </div>
        </div>

        <div class="pt-3 border-t border-white/10 flex justify-end">
          <button type="button" onclick="document.getElementById('addHobbyModalOverlay').remove()" class="btn-profile-primary px-5 py-2 text-xs">
            <span>Listo</span>
          </button>
        </div>
      </div>
    `;

    overlay.onclick = function (ev) {
      if (ev.target === overlay) overlay.remove();
    };

    document.body.appendChild(overlay);
    setTimeout(() => {
      const inp = document.getElementById('customHobbyInput');
      if (inp) {
        inp.focus();
        inp.onkeydown = function (ev) {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            submitCustomHobby();
          }
        };
      }
    }, 50);
  }
  global.openAddHobbyModal = openAddHobbyModal;

  function addSocialHobby(hobbyText, e) {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    const clean = String(hobbyText || '').trim();
    if (!clean) return;

    const user = getStoredUser();
    const social = getSocialProfileData(user);
    if (!Array.isArray(social.hobbies)) social.hobbies = [];

    if (social.hobbies.includes(clean)) {
      notifyToast('Ese interés ya está en tu lista.');
      return;
    }

    social.hobbies.push(clean);
    saveSocialProfileData(social);
    pushProfilePayloadToCloud(user, social);
    renderSocialProfileView();

    const listEl = document.getElementById('modalCurrentHobbiesList');
    if (listEl) {
      listEl.innerHTML = social.hobbies.map(h => `
        <span class="hobby-pill">
          <span>${escapeHtml(h)}</span>
          <button type="button" onclick="window.removeSocialHobby('${escapeHtml(h).replace(/'/g, "\\'")}', true)" class="hobby-remove-btn">&times;</button>
        </span>
      `).join('');
    }
    notifyToast(`Interés agregado: ${clean}`);
  }
  global.addSocialHobby = addSocialHobby;

  function submitCustomHobby(e) {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    const inp = document.getElementById('customHobbyInput');
    if (!inp) return;
    const val = inp.value.trim();
    if (!val) return;
    addSocialHobby(val);
    inp.value = '';
    inp.focus();
  }
  global.submitCustomHobby = submitCustomHobby;

  function removeSocialHobby(hobbyText, keepModalOpen, e) {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    const clean = String(hobbyText || '').trim();
    if (!clean) return;

    const user = getStoredUser();
    const social = getSocialProfileData(user);
    if (!Array.isArray(social.hobbies)) social.hobbies = [];

    social.hobbies = social.hobbies.filter(h => h !== clean);
    saveSocialProfileData(social);
    pushProfilePayloadToCloud(user, social);
    renderSocialProfileView();

    if (keepModalOpen) {
      const listEl = document.getElementById('modalCurrentHobbiesList');
      if (listEl) {
        listEl.innerHTML = social.hobbies.length > 0 ? social.hobbies.map(h => `
          <span class="hobby-pill">
            <span>${escapeHtml(h)}</span>
            <button type="button" onclick="window.removeSocialHobby('${escapeHtml(h).replace(/'/g, "\\'")}', true)" class="hobby-remove-btn">&times;</button>
          </span>
        `).join('') : '<span class="profile-muted-note">Sin intereses agregados aún.</span>';
      }
    }

    notifyToast(`Interés eliminado: ${clean}`);
  }
  global.removeSocialHobby = removeSocialHobby;

  // ============================================================================
  // 10. GESTIÓN DE REDES SOCIALES
  // ============================================================================
  function cleanSocialInput(raw) {
    if (!raw) return '';
    let str = String(raw).trim();
    if (!str) return '';
    if (str.startsWith('http://') || str.startsWith('https://')) return str;
    str = str.replace(/^@+/, '').trim();
    str = str.replace(/\/+$/, '').trim();
    return str;
  }

  function getSocialUrl(val, platform) {
    if (!val) return '#';
    if (val.startsWith('http://') || val.startsWith('https://')) return val;
    const clean = val.replace(/^@/, '');
    if (platform === 'instagram') return `https://instagram.com/${clean}`;
    if (platform === 'tiktok') return `https://tiktok.com/@${clean}`;
    if (platform === 'facebook') return `https://facebook.com/${clean}`;
    if (platform === 'twitter') return `https://x.com/${clean}`;
    if (platform === 'github') return `https://github.com/${clean}`;
    if (platform === 'linkedin') return clean.startsWith('in/') ? `https://linkedin.com/${clean}` : `https://linkedin.com/in/${clean}`;
    return `https://${val}`;
  }

  function getSocialDisplay(val, platform) {
    if (!val) return '';
    if (val.startsWith('http://') || val.startsWith('https://')) {
      try {
        const u = new URL(val);
        const path = u.pathname.replace(/^\/+|\/+$/g, '');
        return path ? `@${path.split('/').pop()}` : u.hostname;
      } catch (_) {
        return platform;
      }
    }
    const clean = val.replace(/^@/, '');
    if (platform === 'facebook' || platform === 'github' || platform === 'linkedin') {
      return clean;
    }
    return `@${clean}`;
  }

  function openEditSocialLinksModal(e) {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    const oldModal = document.getElementById('editSocialLinksModalOverlay');
    if (oldModal) oldModal.remove();

    const user = getStoredUser();
    const social = getSocialProfileData(user);
    syncSocialProfileFromCloud(user);
    const links = social.socialLinks || {};

    const overlay = document.createElement('div');
    overlay.id = 'editSocialLinksModalOverlay';
    overlay.className = 'profile-edit-modal-overlay';

    overlay.innerHTML = `
      <div class="profile-edit-card" onclick="event.stopPropagation();" style="max-width: 500px; position: relative !important; z-index: 25001 !important;">
        <div class="profile-edit-header">
          <h3>Redes Sociales</h3>
          <button type="button" onclick="document.getElementById('editSocialLinksModalOverlay').remove()" class="profile-modal-close-x">&times;</button>
        </div>

        <p class="text-xs text-slate-400 leading-relaxed m-0">
          Ingresa tu usuario o enlace completo. Deja el campo vacío para ocultar una red.
        </p>

        <div class="space-y-3 py-1 text-xs">
          <div>
            <label class="edit-label">Instagram</label>
            <input type="text" id="linkInputInsta" class="edit-input-field py-2" value="${escapeHtml(links.instagram || '')}" placeholder="@usuario o https://instagram.com/..." />
          </div>
          <div>
            <label class="edit-label">TikTok</label>
            <input type="text" id="linkInputTikTok" class="edit-input-field py-2" value="${escapeHtml(links.tiktok || '')}" placeholder="@usuario o https://tiktok.com/@..." />
          </div>
          <div>
            <label class="edit-label">Facebook</label>
            <input type="text" id="linkInputFacebook" class="edit-input-field py-2" value="${escapeHtml(links.facebook || '')}" placeholder="usuario o https://facebook.com/..." />
          </div>
          <div>
            <label class="edit-label">X / Twitter</label>
            <input type="text" id="linkInputTwitter" class="edit-input-field py-2" value="${escapeHtml(links.twitter || '')}" placeholder="@usuario o https://x.com/..." />
          </div>
          <div>
            <label class="edit-label">GitHub</label>
            <input type="text" id="linkInputGithub" class="edit-input-field py-2" value="${escapeHtml(links.github || '')}" placeholder="usuario o https://github.com/..." />
          </div>
          <div>
            <label class="edit-label">LinkedIn</label>
            <input type="text" id="linkInputLinkedin" class="edit-input-field py-2" value="${escapeHtml(links.linkedin || '')}" placeholder="in/usuario o https://linkedin.com/in/..." />
          </div>
        </div>

        <div class="pt-3 border-t border-white/10 flex justify-end gap-2.5">
          <button type="button" onclick="document.getElementById('editSocialLinksModalOverlay').remove()" class="btn-profile-secondary px-4 py-2 text-xs">
            Cancelar
          </button>
          <button type="button" onclick="window.saveSocialLinksEdits()" class="btn-profile-primary px-5 py-2 text-xs">
            <span>Guardar enlaces</span>
          </button>
        </div>
      </div>
    `;

    overlay.onclick = function (ev) {
      if (ev.target === overlay) overlay.remove();
    };

    document.body.appendChild(overlay);
  }
  global.openEditSocialLinksModal = openEditSocialLinksModal;

  function saveSocialLinksEdits(e) {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    const user = getStoredUser();
    const social = getSocialProfileData(user);
    const newLinks = {};

    const insta = cleanSocialInput(document.getElementById('linkInputInsta')?.value);
    const tiktok = cleanSocialInput(document.getElementById('linkInputTikTok')?.value);
    const fb = cleanSocialInput(document.getElementById('linkInputFacebook')?.value);
    const twitter = cleanSocialInput(document.getElementById('linkInputTwitter')?.value);
    const gh = cleanSocialInput(document.getElementById('linkInputGithub')?.value);
    const linkedin = cleanSocialInput(document.getElementById('linkInputLinkedin')?.value);

    if (insta) newLinks.instagram = insta;
    if (tiktok) newLinks.tiktok = tiktok;
    if (fb) newLinks.facebook = fb;
    if (twitter) newLinks.twitter = twitter;
    if (gh) newLinks.github = gh;
    if (linkedin) newLinks.linkedin = linkedin;

    social.socialLinks = newLinks;
    saveSocialProfileData(social);
    pushProfilePayloadToCloud(user, social);

    const modal = document.getElementById('editSocialLinksModalOverlay');
    if (modal) modal.remove();

    renderSocialProfileView();
    notifyToast('Redes sociales guardadas.');
  }
  global.saveSocialLinksEdits = saveSocialLinksEdits;

  // ============================================================================
  // 11. EDICIÓN DE PORTADA Y PERFIL GENERAL
  // ============================================================================
  function openEditCoverModal(e) {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    const oldModal = document.getElementById('editSocialCoverModalOverlay');
    if (oldModal) oldModal.remove();

    const user = getStoredUser();
    const social = getSocialProfileData(user);
    syncSocialProfileFromCloud(user);

    const overlay = document.createElement('div');
    overlay.id = 'editSocialCoverModalOverlay';
    overlay.className = 'profile-edit-modal-overlay profile-submodal-overlay';
    overlay.style.cssText = 'position: fixed !important; inset: 0 !important; z-index: 25000 !important; display: flex !important; align-items: center !important; justify-content: center !important; padding: 16px !important; background: rgba(6, 8, 13, 0.86) !important; backdrop-filter: blur(12px) !important; -webkit-backdrop-filter: blur(12px) !important;';

    overlay.innerHTML = `
      <div class="profile-edit-card" onclick="event.stopPropagation();" style="max-width: 500px; position: relative !important; z-index: 25001 !important;">
        <div class="profile-edit-header">
          <h3>Portada del Perfil</h3>
          <button type="button" onclick="document.getElementById('editSocialCoverModalOverlay').remove()" class="profile-modal-close-x">&times;</button>
        </div>

        <div class="space-y-4 py-2 text-xs">
          <div>
            <label class="edit-label">Paletas sobrias</label>
            <div class="cover-presets-grid">
              ${DEFAULT_COVERS.map(c => `
                <button type="button" onclick="window.selectSocialCoverPreset('${c.bg}', '${c.id}')" class="cover-preset-thumb ${social.coverId === c.id ? 'active' : ''}" style="background: ${c.bg};" title="${c.name}" data-cover-id="${c.id}">
                  <span class="cover-preset-name">${c.name}</span>
                </button>
              `).join('')}
            </div>
          </div>

          <div class="pt-3 border-t border-white/10">
            <label class="edit-label">Imagen personalizada</label>
            <button type="button" onclick="window.triggerCoverUpload(event)" class="btn-profile-secondary w-full justify-center py-2.5">
              ${SVG_ICONS.camera}
              <span>Subir imagen desde el dispositivo</span>
            </button>
          </div>
        </div>

        <div class="pt-3 border-t border-white/10 flex justify-end">
          <button type="button" onclick="document.getElementById('editSocialCoverModalOverlay').remove()" class="btn-profile-primary px-5 py-2 text-xs">
            <span>Listo</span>
          </button>
        </div>
      </div>
    `;

    overlay.onclick = function (ev) {
      if (ev.target === overlay) overlay.remove();
    };

    document.body.appendChild(overlay);
  }
  global.openEditCoverModal = openEditCoverModal;
  window.openEditCoverModal = openEditCoverModal;

  function triggerCoverUpload(e) {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    let fileInput = document.getElementById('profileCoverFileInput');
    if (!fileInput) {
      fileInput = document.createElement('input');
      fileInput.type = 'file';
      fileInput.id = 'profileCoverFileInput';
      fileInput.accept = 'image/*';
      fileInput.style.display = 'none';
      document.body.appendChild(fileInput);
    }

    fileInput.onchange = function (ev) {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = function (event) {
        const img = new Image();
        img.onload = function () {
          const canvas = document.createElement('canvas');
          canvas.width = 1024;
          canvas.height = 340;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;

          const targetAspect = 1024 / 340;
          const imgAspect = img.width / img.height;
          let sWidth = img.width;
          let sHeight = img.height;
          let sx = 0;
          let sy = 0;

          if (imgAspect > targetAspect) {
            sWidth = img.height * targetAspect;
            sx = (img.width - sWidth) / 2;
          } else {
            sHeight = img.width / targetAspect;
            sy = (img.height - sHeight) / 2;
          }

          ctx.drawImage(img, sx, sy, sWidth, sHeight, 0, 0, 1024, 340);
          const compressedBase64 = canvas.toDataURL('image/jpeg', 0.82);

          const user = getStoredUser();
          const social = getSocialProfileData(user);
          social.coverPhoto = compressedBase64;
          social.coverId = 'custom';
          saveSocialProfileData(social);
          pushProfilePayloadToCloud(user, social);

          renderSocialProfileView();

          const coverModal = document.getElementById('editSocialCoverModalOverlay');
          if (coverModal) coverModal.remove();

          notifyToast('Portada personalizada actualizada.');
        };
        img.src = event.target.result;
      };
      reader.readAsDataURL(file);
      fileInput.value = '';
    };

    fileInput.click();
  }
  global.triggerCoverUpload = triggerCoverUpload;
  window.triggerCoverUpload = triggerCoverUpload;

  function openEditProfileModal(initialTab) {
    if (initialTab === 'social') {
      openEditSocialLinksModal();
      return;
    }
    if (initialTab === 'hobbies') {
      openAddHobbyModal();
      return;
    }
    if (initialTab === 'avatar') {
      triggerAvatarUpload();
      return;
    }

    const user = getStoredUser();
    const social = getSocialProfileData(user);
    syncSocialProfileFromCloud(user);

    const oldModal = document.getElementById('editSocialProfileModalOverlay');
    if (oldModal) oldModal.remove();

    const overlay = document.createElement('div');
    overlay.id = 'editSocialProfileModalOverlay';
    overlay.className = 'profile-edit-modal-overlay';

    overlay.innerHTML = `
      <div class="profile-edit-card" onclick="event.stopPropagation();" style="position: relative !important; z-index: 25001 !important;">
        <div class="profile-edit-header">
          <h3>Editar Perfil</h3>
          <button type="button" onclick="document.getElementById('editSocialProfileModalOverlay').remove()" class="profile-modal-close-x">&times;</button>
        </div>

        <div class="space-y-3.5 py-2 text-xs">
          <div class="edit-input-group">
            <label class="edit-label">Nombre de usuario</label>
            <input type="text" id="editSocialUsername" class="edit-input-field" value="${escapeHtml(user.username || '')}" placeholder="Tu nombre o alias" maxlength="30" />
          </div>

          <div class="edit-input-group">
            <label class="edit-label">Presentación / Bio</label>
            <input type="text" id="editSocialBio" class="edit-input-field" value="${escapeHtml(social.bio || '')}" placeholder="Cuéntale a la comunidad qué metas tienes en inglés..." maxlength="120" />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="edit-input-group">
              <label class="edit-label">Ubicación</label>
              <input type="text" id="editSocialLocation" class="edit-input-field" value="${escapeHtml(social.location === 'Sin especificar' ? '' : social.location)}" placeholder="Ej: Monterrey, MX" maxlength="50" />
            </div>
            <div class="edit-input-group">
              <label class="edit-label">Enfoque o meta de estudio</label>
              <input type="text" id="editSocialRelationship" class="edit-input-field" value="${escapeHtml(social.relationship === 'Aprendizaje activo' ? '' : social.relationship)}" placeholder="Ej: Preparación TOEFL B2" maxlength="60" />
            </div>
          </div>

          <div class="edit-input-group pt-1">
            <div class="flex items-center justify-between mb-1">
              <label class="edit-label m-0">Avatar</label>
              <button type="button" onclick="window.triggerAvatarUpload()" class="profile-inline-action">
                Subir fotografía
              </button>
            </div>
            <div class="avatar-presets-grid">
              ${DEFAULT_AVATARS.map(a => `
                <button type="button" onclick="window.selectSocialAvatarPreset('${a.emoji}')" class="avatar-preset-btn ${social.avatarEmoji === a.emoji && social.avatarType !== 'custom' ? 'active' : ''}" title="${a.label}">
                  <span>${a.emoji}</span>
                </button>
              `).join('')}
            </div>
          </div>

          <div class="edit-input-group">
            <label class="edit-label">Fondo de portada</label>
            <div class="cover-presets-grid">
              ${DEFAULT_COVERS.map(c => `
                <button type="button" onclick="window.selectSocialCoverPreset('${c.bg}', '${c.id}')" class="cover-preset-thumb ${social.coverId === c.id ? 'active' : ''}" style="background: ${c.bg};" title="${c.name}" data-cover-id="${c.id}">
                  <span class="cover-preset-name">${c.name}</span>
                </button>
              `).join('')}
            </div>
          </div>
        </div>

        <div class="pt-3 border-t border-white/10 flex justify-end gap-2.5">
          <button type="button" onclick="document.getElementById('editSocialProfileModalOverlay').remove()" class="btn-profile-secondary px-4 py-2 text-xs">
            Cancelar
          </button>
          <button type="button" onclick="window.saveSocialProfileEdits()" class="btn-profile-primary px-5 py-2 text-xs">
            <span>Guardar cambios</span>
          </button>
        </div>
      </div>
    `;

    overlay.onclick = function (ev) {
      if (ev.target === overlay) overlay.remove();
    };

    document.body.appendChild(overlay);
  }
  global.openEditProfileModal = openEditProfileModal;

  function selectSocialAvatarPreset(emoji) {
    const user = getStoredUser();
    const social = getSocialProfileData(user);
    social.avatarType = 'emoji';
    social.avatarEmoji = emoji;
    social.avatarCustomUrl = '';
    saveSocialProfileData(social);

    document.querySelectorAll('.avatar-preset-btn').forEach(b => {
      b.classList.toggle('active', b.innerText.includes(emoji));
    });
  }
  global.selectSocialAvatarPreset = selectSocialAvatarPreset;

  function selectSocialCoverPreset(bg, id) {
    const user = getStoredUser();
    const social = getSocialProfileData(user);
    social.coverPhoto = bg;
    social.coverId = id;
    saveSocialProfileData(social);

    document.querySelectorAll('.cover-preset-thumb').forEach(t => {
      t.classList.toggle('active', t.getAttribute('data-cover-id') === id);
    });
    renderSocialProfileView();
  }
  global.selectSocialCoverPreset = selectSocialCoverPreset;

  function saveSocialProfileEdits(e) {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    const user = getStoredUser();
    const social = getSocialProfileData(user);

    const nameInput = document.getElementById('editSocialUsername');
    if (nameInput && nameInput.value.trim()) {
      user.username = nameInput.value.trim();
      try {
        localStorage.setItem('mastereng_user', JSON.stringify(user));
      } catch (_) {}
    }

    const bioInput = document.getElementById('editSocialBio');
    if (bioInput) {
      social.bio = bioInput.value.trim();
    }

    const locInput = document.getElementById('editSocialLocation');
    if (locInput) {
      social.location = locInput.value.trim() || 'Sin especificar';
    }

    const relInput = document.getElementById('editSocialRelationship');
    if (relInput) {
      social.relationship = relInput.value.trim() || 'Aprendizaje activo';
    }

    saveSocialProfileData(social);
    pushProfilePayloadToCloud(user, social);

    const modal = document.getElementById('editSocialProfileModalOverlay');
    if (modal) modal.remove();

    renderSocialProfileView();
    notifyToast('Perfil actualizado.');
  }
  global.saveSocialProfileEdits = saveSocialProfileEdits;

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function copyToClipboard(text, successMessage) {
    if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(() => {
        notifyToast(successMessage || 'Copiado al portapapeles.');
      }).catch(() => fallbackCopy(text, successMessage));
    } else {
      fallbackCopy(text, successMessage);
    }
  }

  function fallbackCopy(val, msg) {
    try {
      const ta = document.createElement('textarea');
      ta.value = val;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      notifyToast(msg || 'Copiado al portapapeles.');
    } catch (_) {
      notifyToast(val);
    }
  }

  // ============================================================================
  // 12. HOOK RENDERER
  // ============================================================================
  function hookProfileRenderer() {
    if (!window.handleProfileLogout) {
      window.handleProfileLogout = function () {
        localStorage.removeItem('mastereng_user');
        localStorage.removeItem('english_app_user_session');
        if (typeof window.closeAllModals === 'function') window.closeAllModals();
        notifyToast('Sesión cerrada.');
        if (typeof window.navigateTo === 'function') {
          window.navigateTo('login');
        } else {
          location.reload();
        }
      };
    }

    window.renderUserProfile = renderSocialProfileView;
    window.renderProfileModalContent = renderSocialProfileView;
    global.renderSocialProfileView = renderSocialProfileView;

    window.MasterENGSocialProfile = {
      render: renderSocialProfileView,
      openEditModal: openEditProfileModal,
      openHobbyModal: openAddHobbyModal,
      openSocialModal: openEditSocialLinksModal,
      openCoverModal: openEditCoverModal,
      triggerAvatarUpload: triggerAvatarUpload,
      close: closeProfileModal,
      getProfile: getSocialProfileData
    };
  }

  hookProfileRenderer();
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', hookProfileRenderer);
    } else {
      setTimeout(hookProfileRenderer, 20);
    }
  }

  console.log('[MasterENG] Editorial Social & Learning Profile loaded (Active Worlds Only).');

})(typeof window !== 'undefined' ? window : globalThis);
