/**
 * EnglishMexa-TutorIA - Social Chat & Realtime Relationship Gamification Hub (WhatsApp Web / Mobile Style)
 * Rol: Lead Realtime Social & Database Architect
 *
 * Características:
 * - CERO bots falsos por defecto: Purga automática de bots de prueba (Sophia Valentine, Liam Carter,
 *   Emma Rodriguez, Noah Sterling, English Legends Club) y estado vacío limpio para personas reales.
 * - Sistema de ID Único de Jugador (MENG-XXXX) con window.ensureUserUniqueGameId() sincronizado
 *   en sesión, localStorage ('mastereng_registered_users') y backend (/api/users/register-code y /api/users).
 * - Buscador de Amigos en vivo estilo videojuego (por ID Único MENG-XXXX, Nombre de usuario o Correo)
 *   consultando GET /api/users, /api/admin/users y localStorage.
 * - Elección de Rol de Relación en Conjunto con descripción de cada vínculo y Solicitud de Vínculo
 *   interactiva en el chat con botón "Aceptar Rol en Conjunto".
 * - Modal de "Guía de Rangos y Rachas" en la cabecera detallando niveles, días de racha (🔥) y
 *   citas 3D / partidas de Jest requeridas para ascender.
 */

(function (global) {
  'use strict';

  const STORAGE_KEYS = {
    BONDS: 'mastereng_social_bonds',
    CONTACTS: 'mastereng_social_contacts',
    MESSAGES: 'mastereng_social_messages',
    ACTIVE_DATE_PARTNER: 'mastereng_active_date_partner',
    MY_FRIEND_CODE: 'mastereng_my_friend_code',
    INBOX_INVITES: 'mastereng_inbox_invites',
    CHAT_MESSAGES: 'mastereng_chat_messages',
    BLOCKED_USERS: 'mastereng_social_blocked_users',
    LOCAL_REPORTS: 'mastereng_social_reports',
    GUIDELINES_ACCEPTED: 'mastereng_social_guidelines_accepted'
  };

  // Lista negra estricta de bots y contactos demo que jamás deben aparecer (Sofia, Alex, Emma, etc.)
  const BANNED_BOT_IDS = new Set([
    'contact_sophia',
    'contact_sofia',
    'contact_alex',
    'contact_emma',
    'contact_liam',
    'contact_noah',
    'group_legends'
  ]);

  const BANNED_BOT_NAMES = [
    'sophia',
    'sofia',
    'alex',
    'emma',
    'liam',
    'noah',
    'english legends club',
    'estudiante demo',
    'demo user',
    'bot'
  ];

  function isBannedFakeBot(contactOrUser) {
    if (!contactOrUser || typeof contactOrUser !== 'object') return true;
    const id = String(contactOrUser.id || '').trim().toLowerCase();
    const name = String(contactOrUser.name || contactOrUser.username || contactOrUser.displayName || '').trim().toLowerCase();
    const email = String(contactOrUser.email || '').trim().toLowerCase();
    const friendCode = String(contactOrUser.friendCode || contactOrUser.gameId || contactOrUser.code || '').trim().toLowerCase();

    if (BANNED_BOT_IDS.has(id) || BANNED_BOT_IDS.has(friendCode)) return true;

    // Prefijos o nombres en ID
    if (
      id.includes('sophia') || id.includes('sofia') ||
      id.includes('alex') || id.includes('emma') ||
      id.includes('liam') || id.includes('noah')
    ) {
      return true;
    }

    // Comprobación de palabras clave de nombres de bots/contactos demo
    for (const botName of BANNED_BOT_NAMES) {
      if (name.includes(botName)) return true;
    }

    // Comprobación de correos electrónicos de prueba/demo
    if (
      email.includes('sophia@') || email.includes('sofia@') || email.includes('sofia.') ||
      email.includes('alex@') || email.includes('alex.') ||
      email.includes('emma@') || email.includes('emma.') ||
      email.includes('liam@') || email.includes('noah@') ||
      email.includes('estudiante@') ||
      email.endsWith('@mastereng.academy')
    ) {
      return true;
    }

    return false;
  }

  // ============================================================================
  // 1. CATÁLOGO DE ROLES CON DESCRIPCIÓN OFICIAL, TEMAS Y GUÍA DE RANGOS
  // ============================================================================
  const RELATIONSHIP_ROLES = {
    partner: {
      id: 'partner',
      title: 'Pareja (Couple)',
      label: '❤️ Pareja',
      shortLabel: '❤️ Pareja',
      tabKey: 'partner',
      defaultTheme: 'love',
      description: 'Vínculo romántico para practicar citas en el Bistro 3D y misiones semanales en pareja.',
      ranks: [
        { level: 1, name: '💌 Crush', minDays: 0, req: 'Inicio del vínculo romántico', desc: 'Primeros mensajes e interés mutuo practicando inglés.' },
        { level: 2, name: '🌹 Salientes', minDays: 3, req: '3+ días de racha 🔥', desc: 'Citas casuales en el Bistro 3D y conversaciones diarias.' },
        { level: 3, name: '👩‍❤️‍👨 Novios', minDays: 10, req: '10+ días de racha 🔥 + Citas 3D', desc: 'Relación formal en EnglishMexa-TutorIA con bonificación de EXP en citas.' },
        { level: 4, name: '💍 Prometidos', minDays: 25, req: '25+ días de racha 🔥 + Misiones semanales', desc: 'Compromiso bilingüe de alto nivel y rachas inquebrantables.' },
        { level: 5, name: '👑 Esposos', minDays: 50, req: '50+ días de racha 🔥 + Citas y Jest', desc: 'Matrimonio oficial dentro de la comunidad con insignia real.' },
        { level: 6, name: '✨ Almas Gemelas', minDays: 100, req: '100+ días de racha 🔥', desc: 'Nivel legendario máximo de conexión y dominio conjunto del inglés.' }
      ]
    },
    friends: {
      id: 'friends',
      title: 'Compañeros / Amigos (Besties)',
      label: '⚡ Mejor Amigo / Compañero',
      shortLabel: '⚡ Amigos',
      tabKey: 'friends',
      defaultTheme: 'space',
      description: 'Duelos competitivos en Jest 3D, slang callejero y rachas de estudio diario.',
      ranks: [
        { level: 1, name: '👋 Conocidos', minDays: 0, req: 'Inicio de amistad', desc: 'Primeros saludos y práctica casual en el chat.' },
        { level: 2, name: '🤝 Compas (Buddies)', minDays: 3, req: '3+ días de racha 🔥', desc: 'Compañeros frecuentes de práctica y vocabulario.' },
        { level: 3, name: '⚡ Mejores Amigos (Besties)', minDays: 10, req: '10+ días de racha 🔥 + Duelos Jest 3D', desc: 'Rivales y aliados inseparables en partidas 1vs1 de Jest.' },
        { level: 4, name: '🔥 Inseparables (Partners in Crime)', minDays: 25, req: '25+ días de racha 🔥 + Misiones', desc: 'Dúo legendario de fluidez y competencia en inglés.' }
      ]
    },
    family: {
      id: 'family',
      title: 'Familia (Family)',
      label: '🏠 Familia',
      shortLabel: '🏠 Familia',
      tabKey: 'family',
      defaultTheme: 'nature',
      description: 'Práctica de vocabulario cotidiano, hogar, supermercado y apoyo mutuo.',
      ranks: [
        { level: 1, name: '🏠 Roomies', minDays: 0, req: 'Inicio del vínculo familiar', desc: 'Convivencia diaria practicando expresiones cotidianas del hogar.' },
        { level: 2, name: '🧬 Primos', minDays: 3, req: '3+ días de racha 🔥', desc: 'Apoyo constante en módulos de supervivencia y viajes.' },
        { level: 3, name: '🛡️ Hermanos (Siblings)', minDays: 10, req: '10+ días de racha 🔥 + Juegos', desc: 'Confianza total y estudio colaborativo todas las semanas.' },
        { level: 4, name: '👑 Dinastía Familiar', minDays: 25, req: '25+ días de racha 🔥', desc: 'Familia bilingüe de élite con racha histórica.' }
      ]
    },
    colleague: {
      id: 'colleague',
      title: 'Colegas (Coworkers)',
      label: '💼 Colega',
      shortLabel: '💼 Colega',
      tabKey: 'friends',
      defaultTheme: 'work',
      description: 'Inglés profesional, entrevistas, hotel y negocios.',
      ranks: [
        { level: 1, name: '💼 Colegas (Coworkers)', minDays: 0, req: 'Inicio profesional', desc: 'Networking y práctica de vocabulario de oficina y tecnología.' },
        { level: 2, name: '🚀 Aliados de Proyecto', minDays: 7, req: '7+ días de racha 🔥', desc: 'Colaboración activa en inglés de negocios y entrevistas.' },
        { level: 3, name: '🏆 Socios Ejecutivos', minDays: 20, req: '20+ días de racha 🔥 + Misiones', desc: 'Dominio corporativo y preparación certificada TOEFL.' }
      ]
    },
    group: {
      id: 'group',
      title: 'Grupo de Estudio',
      label: '👥 Grupo de Estudio',
      shortLabel: '👥 Grupo',
      tabKey: 'groups',
      defaultTheme: 'space',
      description: 'Sala grupal para practicar conversación en equipo y lanzar retos.',
      ranks: [
        { level: 1, name: '👥 Grupo de Estudio', minDays: 0, req: 'Creación del grupo', desc: 'Equipo de práctica colaborativa.' },
        { level: 2, name: '🔥 Comunidad Activa', minDays: 5, req: '5+ días de racha 🔥', desc: 'Grupo constante con participación diaria.' },
        { level: 3, name: '👑 Escuadrón Bilingüe Élite', minDays: 15, req: '15+ días de racha 🔥', desc: 'Comunidad de alto rendimiento en inglés.' }
      ]
    }
  };

  const CHAT_THEMES = {
    love: {
      id: 'love',
      cssClass: 'theme-love',
      label: '❤️ Amor (Love & Romance)',
      badgeBg: 'rgba(244, 63, 94, 0.22)',
      accent: '#fb7185'
    },
    nature: {
      id: 'nature',
      cssClass: 'theme-nature',
      label: '🌿 Naturaleza (Nature & Forest)',
      badgeBg: 'rgba(16, 185, 129, 0.22)',
      accent: '#34d399'
    },
    work: {
      id: 'work',
      cssClass: 'theme-work',
      label: '💼 Trabajo (Executive & Work)',
      badgeBg: 'rgba(56, 189, 248, 0.22)',
      accent: '#38bdf8'
    },
    space: {
      id: 'space',
      cssClass: 'theme-space',
      label: '🌌 Espacio (Cosmic Neon)',
      badgeBg: 'rgba(168, 85, 247, 0.22)',
      accent: '#c084fc'
    },
    classic: {
      id: 'classic',
      cssClass: 'theme-classic',
      label: '🌙 Clásico (WhatsApp Dark)',
      badgeBg: 'rgba(20, 184, 166, 0.22)',
      accent: '#2dd4bf'
    }
  };

  // ============================================================================
  // 2. ESTADO INTERNO DEL MÓDULO SOCIAL (VACÍO POR DEFECTO, SIN BOTS)
  // ============================================================================
  let state = {
    contacts: [],
    bonds: {},
    messages: {},
    activeContactId: null,
    activeTab: 'all',
    searchQuery: '',
    showMissionsDrawer: false,
    showTranslationsGlobal: false,
    translatedMsgIds: {},
    isRecordingVoice: false,
    mobileShowChatPane: false,
    typingByContact: {},
    cachedDiscoveredUsers: [],
    blockedUsers: []
  };

  function getGuidelinesStorageKey() {
    const u = getCurrentSessionUser();
    const uid = (u && (u.email || u.username || u.gameId)) ? String(u.email || u.username || u.gameId).toLowerCase() : 'default';
    return `${STORAGE_KEYS.GUIDELINES_ACCEPTED}_${uid}`;
  }

  function hasAcceptedGuidelines() {
    try {
      return localStorage.getItem(getGuidelinesStorageKey()) === '1';
    } catch (_) {
      return false;
    }
  }

  function loadBlockedUsersLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.BLOCKED_USERS);
      const parsed = raw ? JSON.parse(raw) : [];
      state.blockedUsers = Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      state.blockedUsers = [];
    }
  }

  function saveBlockedUsersLocal() {
    try {
      localStorage.setItem(STORAGE_KEYS.BLOCKED_USERS, JSON.stringify(state.blockedUsers || []));
    } catch (_) {}
  }

  function isUserBlocked(contactOrUser) {
    if (!contactOrUser || !Array.isArray(state.blockedUsers) || state.blockedUsers.length === 0) return false;
    const uname = String(contactOrUser.username || contactOrUser.name || contactOrUser.blocked_username || '').trim().toLowerCase();
    const gcode = String(contactOrUser.friendCode || contactOrUser.gameId || contactOrUser.blocked_game_id || '').trim().toLowerCase();
    return state.blockedUsers.some(b => {
      const bName = String(b.username || b.blocked_username || '').trim().toLowerCase();
      const bCode = String(b.gameId || b.friendCode || b.blocked_game_id || '').trim().toLowerCase();
      return (uname && bName && uname === bName) || (gcode && bCode && gcode === bCode);
    });
  }

  async function syncBlockedUsersFromServer() {
    loadBlockedUsersLocal();
    const user = getCurrentSessionUser();
    if (typeof fetch !== 'function' || !user || user.role === 'guest' || !user.token) return;
    try {
      const url = (global.BackendSync && typeof global.BackendSync.resolveUrl === 'function')
        ? global.BackendSync.resolveUrl('/social/blocked')
        : '/api/social/blocked';
      const headers = (global.BackendSync && typeof global.BackendSync.getAuthHeaders === 'function')
        ? global.BackendSync.getAuthHeaders()
        : { Authorization: `Bearer ${user.token}` };
      const res = await fetch(url, { headers });
      if (res && res.ok) {
        const data = await res.json();
        if (Array.isArray(data.blocked)) {
          state.blockedUsers = data.blocked.map(b => ({
            username: b.blocked_username,
            gameId: b.blocked_game_id || '',
            createdAt: b.created_at || new Date().toISOString()
          }));
          saveBlockedUsersLocal();
        }
      }
    } catch (_) {}
  }

  function getTodayIso() {
    try {
      return new Date().toISOString().slice(0, 10);
    } catch (e) {
      return '2026-10-25';
    }
  }

  function getCurrentTimeStr() {
    try {
      const now = new Date();
      return now.toTimeString().slice(0, 5);
    } catch (e) {
      return '20:00';
    }
  }

  function hashCode(str) {
    let h = 0;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h = ((h << 5) - h) + s.charCodeAt(i);
      h |= 0;
    }
    return Math.abs(h);
  }

  function deriveDeterministicCode(seedStr) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let h = hashCode(seedStr || ('user_' + Date.now()));
    let suffix = '';
    for (let i = 0; i < 4; i++) {
      suffix += chars[h % chars.length];
      h = Math.floor(h / chars.length) + (i * 17);
    }
    return 'MENG-' + suffix;
  }

  // ============================================================================
  // 3. ID ÚNICO DE JUGADOR (MENG-XXXX) SINCRONIZADO EN BASE DE DATOS
  // ============================================================================
  function getCurrentSessionUser() {
    const sessionKeys = ['mastereng_user', 'english_app_user_session'];
    for (const k of sessionKeys) {
      try {
        const raw = localStorage.getItem(k);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') return parsed;
        }
      } catch (e) {}
    }
    if (typeof global.getStoredUser === 'function') {
      try {
        const u = global.getStoredUser();
        if (u && typeof u === 'object') return u;
      } catch (e) {}
    }
    return null;
  }

  function saveCurrentSessionUser(userObj) {
    if (!userObj || typeof userObj !== 'object') return;
    try {
      localStorage.setItem('mastereng_user', JSON.stringify(userObj));
      localStorage.setItem('english_app_user_session', JSON.stringify(userObj));
    } catch (e) {}
  }

  function ensureUserUniqueGameId() {
    let user = getCurrentSessionUser();
    let existingCode = '';

    if (user && (user.gameId || user.friendCode)) {
      const candidate = String(user.gameId || user.friendCode).trim().toUpperCase();
      if (/^MENG-[A-Z0-9]{4}$/.test(candidate)) {
        existingCode = candidate;
      }
    }

    if (!existingCode) {
      try {
        const savedCode = String(localStorage.getItem(STORAGE_KEYS.MY_FRIEND_CODE) || '').trim().toUpperCase();
        if (/^MENG-[A-Z0-9]{4}$/.test(savedCode)) {
          existingCode = savedCode;
        }
      } catch (e) {}
    }

    if (!existingCode) {
      const seed = user && (user.email || user.username || user.id)
        ? `${user.email || ''}_${user.username || ''}_${user.id || ''}`
        : `guest_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      existingCode = deriveDeterministicCode(seed);
    }

    try {
      localStorage.setItem(STORAGE_KEYS.MY_FRIEND_CODE, existingCode);
    } catch (e) {}

    if (user) {
      user.gameId = existingCode;
      user.friendCode = existingCode;
      saveCurrentSessionUser(user);
    }

    // Sincronizar en mastereng_registered_users y english_app_registered_users
    ['mastereng_registered_users', 'english_app_registered_users'].forEach(listKey => {
      try {
        const raw = localStorage.getItem(listKey);
        const list = raw ? JSON.parse(raw) : [];
        if (Array.isArray(list)) {
          let found = false;
          list.forEach(item => {
            if (!item || typeof item !== 'object') return;
            if (
              user &&
              ((user.email && item.email && String(item.email).toLowerCase() === String(user.email).toLowerCase()) ||
               (user.username && item.username && String(item.username).toLowerCase() === String(user.username).toLowerCase()))
            ) {
              item.gameId = existingCode;
              item.friendCode = existingCode;
              found = true;
            }
          });
          if (!found && user && (user.username || user.email)) {
            list.push({
              id: user.id || Date.now(),
              username: user.username || user.email.split('@')[0],
              email: user.email || `${String(user.username).toLowerCase().replace(/\s+/g, '')}@mastereng.com`,
              rank: user.rank || 'Bronce',
              exp: Number(user.exp) || 0,
              gameId: existingCode,
              friendCode: existingCode
            });
          }
          localStorage.setItem(listKey, JSON.stringify(list));
        }
      } catch (e) {}
    });

    // Sincronizar en segundo plano con el backend usando JWT (/api/users/register-code)
    if (typeof fetch === 'function' && user && user.role !== 'guest' && user.token && (user.username || user.email)) {
      const regCodeUrl = (global.BackendSync && typeof global.BackendSync.resolveUrl === 'function')
        ? global.BackendSync.resolveUrl('/users/register-code')
        : '/api/users/register-code';
      const headers = (global.BackendSync && typeof global.BackendSync.getAuthHeaders === 'function')
        ? global.BackendSync.getAuthHeaders()
        : { 'Content-Type': 'application/json', Authorization: 'Bearer ' + user.token };
      const syncPayload = {
        userId: user.id || null,
        username: user.username || '',
        gameId: existingCode,
        friendCode: existingCode
      };
      try {
        fetch(regCodeUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(syncPayload)
        }).catch(() => {});
      } catch (e) {}
    }

    return existingCode;
  }

  function copyMyUniqueId() {
    const code = ensureUserUniqueGameId();
    try {
      if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(code);
      }
    } catch (e) {}
    showSocialToast(`📋 Tu ID Único (${code}) ha sido copiado al portapapeles`);
    return code;
  }

  // ============================================================================
  // 4. EVOLUCIÓN AUTOMÁTICA DE RANGO SEGÚN ROL Y DÍAS DE RACHA
  // ============================================================================
  function calculateBondRank(bond) {
    if (!bond) return '👋 Conocidos';
    const role = bond.role || 'friends';
    const days = Number(bond.streakDays) || 0;

    if (role === 'partner') {
      if (days >= 100) return '✨ Almas Gemelas';
      if (days >= 50) return '👑 Esposos';
      if (days >= 25) return '💍 Prometidos';
      if (days >= 10) return '👩‍❤️‍👨 Novios';
      if (days >= 3) return '🌹 Salientes';
      return '💌 Crush';
    }

    if (role === 'friends') {
      if (days >= 25) return '🔥 Inseparables (Partners in Crime)';
      if (days >= 10) return '⚡ Mejores Amigos (Besties)';
      if (days >= 3) return '🤝 Compas (Buddies)';
      return '👋 Conocidos';
    }

    if (role === 'family') {
      if (days >= 25) return '👑 Dinastía Familiar';
      if (days >= 10) return '🛡️ Hermanos (Siblings)';
      if (days >= 3) return '🧬 Primos';
      return '🏠 Roomies';
    }

    if (role === 'colleague') {
      if (days >= 20) return '🏆 Socios Ejecutivos';
      if (days >= 7) return '🚀 Aliados de Proyecto';
      return '💼 Colegas (Coworkers)';
    }

    if (role === 'group') {
      if (days >= 15) return '👑 Escuadrón Bilingüe Élite';
      if (days >= 5) return '🔥 Comunidad Activa';
      return '👥 Grupo de Estudio';
    }

    return '👋 Conocidos';
  }

  // ============================================================================
  // 5. PERSISTENCIA EN LOCALSTORAGE Y PURGA AUTOMÁTICA DE BOTS FALSOS
  // ============================================================================
  function purgeFakeBotsFromState() {
    if (!Array.isArray(state.contacts)) {
      state.contacts = [];
    }

    const removedIds = [];
    state.contacts = state.contacts.filter(c => {
      if (isBannedFakeBot(c)) {
        if (c && c.id) removedIds.push(c.id);
        if (c && c.friendCode) removedIds.push(c.friendCode);
        return false;
      }
      if (!c || (!c.name && !c.username)) return false;
      return true;
    });

    // Purgar cualquier llave de bot en bonds y messages
    const allBanIds = Array.from(BANNED_BOT_IDS).concat(removedIds);
    allBanIds.forEach(botId => {
      const lower = String(botId).toLowerCase();
      if (state.bonds) {
        delete state.bonds[botId];
        delete state.bonds[lower];
      }
      if (state.messages) {
        delete state.messages[botId];
        delete state.messages[lower];
      }
    });

    // Purgar también de localStorage['mastereng_inbox_invites'] si contenía bots
    try {
      const rawInvites = localStorage.getItem(STORAGE_KEYS.INBOX_INVITES);
      if (rawInvites) {
        const parsed = JSON.parse(rawInvites);
        if (Array.isArray(parsed)) {
          const cleanInvites = parsed.filter(inv => {
            if (!inv) return false;
            const fromName = String(inv.fromName || '').toLowerCase();
            const fromId = String(inv.fromId || '').toLowerCase();
            const fCode = String(inv.friendCode || '').toLowerCase();
            return !isBannedFakeBot({ id: fromId, name: fromName, friendCode: fCode });
          });
          localStorage.setItem(STORAGE_KEYS.INBOX_INVITES, JSON.stringify(cleanInvites));
        }
      }
    } catch (_) {}

    // Sincronizar inmediatamente en localStorage para mantenerlo limpio (0 amigos)
    try {
      localStorage.setItem(STORAGE_KEYS.CONTACTS, JSON.stringify(state.contacts));
      localStorage.setItem(STORAGE_KEYS.BONDS, JSON.stringify(state.bonds));
      localStorage.setItem(STORAGE_KEYS.MESSAGES, JSON.stringify(state.messages));
      localStorage.setItem(STORAGE_KEYS.CHAT_MESSAGES, JSON.stringify(state.messages));
    } catch (_) {}
  }

  function loadSocialState() {
    ensureUserUniqueGameId();
    loadBlockedUsersLocal();

    try {
      const rawContacts = localStorage.getItem(STORAGE_KEYS.CONTACTS);
      state.contacts = rawContacts ? JSON.parse(rawContacts) : [];
      if (!Array.isArray(state.contacts)) state.contacts = [];
    } catch (e) {
      state.contacts = [];
    }

    try {
      const rawBonds = localStorage.getItem(STORAGE_KEYS.BONDS);
      state.bonds = rawBonds ? JSON.parse(rawBonds) : {};
      if (!state.bonds || typeof state.bonds !== 'object') state.bonds = {};
    } catch (e) {
      state.bonds = {};
    }

    try {
      const rawMsgs = localStorage.getItem(STORAGE_KEYS.MESSAGES) || localStorage.getItem(STORAGE_KEYS.CHAT_MESSAGES);
      state.messages = rawMsgs ? JSON.parse(rawMsgs) : {};
      if (!state.messages || typeof state.messages !== 'object') state.messages = {};
    } catch (e) {
      state.messages = {};
    }

    // Purga estricta de los bots falsos (Sophia Valentine, Liam Carter, Emma Rodriguez, Noah Sterling, English Legends Club)
    purgeFakeBotsFromState();

    // Garantizar integridad de bonds para los amigos reales agregados por el usuario
    state.contacts.forEach(c => {
      if (!c.friendCode && !c.gameId) {
        c.friendCode = deriveDeterministicCode(c.email || c.username || c.name);
        c.gameId = c.friendCode;
      } else {
        c.friendCode = c.friendCode || c.gameId;
        c.gameId = c.gameId || c.friendCode;
      }

      if (!state.bonds[c.id]) {
        const defRole = c.isGroup ? 'group' : 'friends';
        state.bonds[c.id] = {
          role: defRole,
          roleConfirmed: true,
          pendingRole: null,
          theme: RELATIONSHIP_ROLES[defRole] ? RELATIONSHIP_ROLES[defRole].defaultTheme : 'classic',
          streakDays: 1,
          lastInteractionDate: getTodayIso(),
          coupleExp: 20,
          weeklyDatesCount: 0,
          weeklyGamesCount: 0,
          messagesToday: 0
        };
      } else {
        const b = state.bonds[c.id];
        if (!b.role) b.role = c.isGroup ? 'group' : 'friends';
        if (typeof b.roleConfirmed !== 'boolean') b.roleConfirmed = true;
        if (!b.theme) b.theme = (RELATIONSHIP_ROLES[b.role] && RELATIONSHIP_ROLES[b.role].defaultTheme) || 'classic';
        if (typeof b.streakDays !== 'number') b.streakDays = Number(b.streakDays) || 1;
        if (!b.lastInteractionDate) b.lastInteractionDate = getTodayIso();
        if (typeof b.coupleExp !== 'number') b.coupleExp = Number(b.coupleExp) || 0;
        if (typeof b.weeklyDatesCount !== 'number') b.weeklyDatesCount = Number(b.weeklyDatesCount) || 0;
        if (typeof b.weeklyGamesCount !== 'number') b.weeklyGamesCount = Number(b.weeklyGamesCount) || 0;
        if (typeof b.messagesToday !== 'number') b.messagesToday = Number(b.messagesToday) || 0;
      }
    });

    if (state.contacts.length === 0) {
      state.activeContactId = null;
    } else if (!state.activeContactId || !state.contacts.some(c => c.id === state.activeContactId)) {
      state.activeContactId = state.contacts[0].id;
    }

    saveSocialState();
  }

  function saveSocialState() {
    try {
      localStorage.setItem(STORAGE_KEYS.CONTACTS, JSON.stringify(state.contacts));
      localStorage.setItem(STORAGE_KEYS.BONDS, JSON.stringify(state.bonds));
      localStorage.setItem(STORAGE_KEYS.MESSAGES, JSON.stringify(state.messages));
      localStorage.setItem(STORAGE_KEYS.CHAT_MESSAGES, JSON.stringify(state.messages));
    } catch (e) {
      console.warn('[SocialChat] No se pudo guardar en localStorage:', e);
    }
  }

  // ============================================================================
  // 6. DESCUBRIMIENTO DE USUARIOS REALES (GET /api/users, /api/admin/users y LocalStorage)
  // ============================================================================
  async function discoverRegisteredUsers() {
    const discovered = [];
    const seen = new Set();
    const myUser = getCurrentSessionUser();
    const myEmail = myUser && myUser.email ? String(myUser.email).toLowerCase().trim() : '';
    const myUsername = myUser && myUser.username ? String(myUser.username).toLowerCase().trim() : '';
    const myCode = ensureUserUniqueGameId();

    function addCandidate(u) {
      if (!u || typeof u !== 'object') return;
      if (isBannedFakeBot(u) || isUserBlocked(u)) return;

      const username = String(u.username || u.name || u.displayName || '').trim();
      const email = String(u.email || '').trim();
      if (!username && !email) return;

      // Omitir al propio usuario actual
      if (myEmail && email.toLowerCase() === myEmail) return;
      if (myUsername && username.toLowerCase() === myUsername) return;

      const rawCode = String(u.gameId || u.friendCode || u.code || '').trim().toUpperCase();
      const friendCode = /^MENG-[A-Z0-9]{4}$/.test(rawCode)
        ? rawCode
        : deriveDeterministicCode(email || username);

      if (friendCode === myCode) return;

      const dedupKey = (email || username).toLowerCase();
      if (seen.has(dedupKey)) return;
      seen.add(dedupKey);

      const exp = Number(u.exp || u.xp || 0);
      let personalRank = u.personalRank || u.rank || '🥉 Bronce';
      if (!personalRank.includes('🥉') && !personalRank.includes('🥈') && !personalRank.includes('🥇') && !personalRank.includes('💎')) {
        if (exp >= 1000 || String(personalRank).toLowerCase().includes('diamante')) personalRank = '💎 Diamante';
        else if (exp >= 500 || String(personalRank).toLowerCase().includes('oro')) personalRank = '🥇 Oro';
        else if (exp >= 200 || String(personalRank).toLowerCase().includes('plata')) personalRank = '🥈 Plata';
        else personalRank = '🥉 Bronce';
      }

      discovered.push({
        id: u.id || ('user_' + hashCode(dedupKey)),
        username: username || email.split('@')[0],
        email: email || `${username.toLowerCase().replace(/\s+/g, '')}@mastereng.com`,
        friendCode,
        gameId: friendCode,
        personalRank,
        exp,
        avatar: u.avatar || '🧑‍🎓'
      });
    }

    // 1. Revisar usuarios registrados en localStorage
    const localKeys = [
      'mastereng_registered_users',
      'english_app_registered_users',
      'mastereng_users',
      'registered_users',
      'english_app_users',
      'users_db'
    ];
    localKeys.forEach(k => {
      try {
        const raw = localStorage.getItem(k);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) parsed.forEach(addCandidate);
        else if (parsed && typeof parsed === 'object') Object.values(parsed).forEach(addCandidate);
      } catch (e) {}
    });

    // 2. Revisar lista global en memoria si existe (ej. allAdminUsersList)
    if (Array.isArray(global.allAdminUsersList)) {
      global.allAdminUsersList.forEach(addCandidate);
    }

    // 3. Consultar directorio público autenticado sin PII: GET /api/users/directory
    if (typeof fetch === 'function' && myUser && myUser.role !== 'guest' && myUser.token) {
      const dirUrl = (global.BackendSync && typeof global.BackendSync.resolveUrl === 'function')
        ? global.BackendSync.resolveUrl('/users/directory')
        : '/api/users/directory';
      const headers = (global.BackendSync && typeof global.BackendSync.getAuthHeaders === 'function')
        ? global.BackendSync.getAuthHeaders()
        : { 'Content-Type': 'application/json', Authorization: 'Bearer ' + myUser.token };
      try {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), 3000) : null;
        const fetchOpts = { headers };
        if (controller) fetchOpts.signal = controller.signal;
        const res = await fetch(dirUrl, fetchOpts);
        if (timer) clearTimeout(timer);
        if (res && res.ok) {
          const data = await res.json();
          const arr = Array.isArray(data)
            ? data
            : (Array.isArray(data.users) ? data.users : (Array.isArray(data.data) ? data.data : []));
          arr.forEach(addCandidate);
        }
      } catch (e) {}
    }

    state.cachedDiscoveredUsers = discovered;
    return discovered;
  }

  // ============================================================================
  // 7. MOTOR DE RESPUESTA CONTEXTUAL EN INGLÉS PARA PRÁCTICA CON CONTACTOS REALES
  // ============================================================================
  const SMART_REPLIES_BY_ROLE = {
    partner: [
      {
        en: "I love practicing English with you! ❤️ Shall we visit the 3D Bistro for a date and complete our couple mission?",
        es: "¡Me encanta practicar inglés contigo! ❤️ ¿Vamos al Bistro 3D a una cita y completamos nuestra misión en pareja?"
      },
      {
        en: "You're doing amazing with your English! 🌹 Let's keep our daily streak 🔥 alive!",
        es: "¡Lo estás haciendo increíble con tu inglés! 🌹 ¡Mantengamos viva nuestra racha diaria 🔥!"
      }
    ],
    friends: [
      {
        en: "Awesome sentence, bestie! ⚡ Ready for a 1v1 Jest 3D duel to test our vocabulary?",
        es: "¡Excelente oración, mejor amigo! ⚡ ¿Listo para un duelo 1vs1 en Jest 3D para probar nuestro vocabulario?"
      },
      {
        en: "High key proud of our daily study streak! 🔥 Let's keep leveling up together!",
        es: "¡Súper orgulloso de nuestra racha de estudio diario! 🔥 ¡Sigamos subiendo de nivel juntos!"
      }
    ],
    family: [
      {
        en: "Great job practicing everyday English! 🏠 Let's review household and supermarket vocabulary together.",
        es: "¡Gran trabajo practicando inglés cotidiano! 🏠 Repasemos juntos vocabulario del hogar y supermercado."
      }
    ],
    colleague: [
      {
        en: "Well articulated, colleague! 💼 Consistent practice is key for business interviews and professional fluency.",
        es: "¡Muy bien articulado, colega! 💼 La práctica constante es clave para entrevistas de negocios y fluidez profesional."
      }
    ],
    group: [
      {
        en: "Great team energy! 👥 Let's keep the English conversation going!",
        es: "¡Gran energía de equipo! 👥 ¡Mantengamos activa la conversación en inglés!"
      }
    ]
  };

  function generateContextualSmartReply(userText, role) {
    const clean = (userText || '').toLowerCase();
    if (clean.includes('date') || clean.includes('cita') || clean.includes('bistro') || clean.includes('restaurant')) {
      return {
        en: "Sounds wonderful! 🕯️ Tap '🕯️ Invitar a Cita 3D' and let's practice at the 3D Bistro!",
        es: "¡Suena maravilloso! 🕯️ ¡Toca '🕯️ Invitar a Cita 3D' y practiquemos en el Bistro 3D!"
      };
    }
    if (clean.includes('jest') || clean.includes('jarz') || clean.includes('game') || clean.includes('duel')) {
      return {
        en: "Challenge accepted! 🃏 Send the Jest 3D invite and let's play 1v1!",
        es: "¡Reto aceptado! 🃏 ¡Envía la invitación de Jest 3D y juguemos 1vs1!"
      };
    }
    const pool = SMART_REPLIES_BY_ROLE[role] || SMART_REPLIES_BY_ROLE.friends;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // ============================================================================
  // 8. MONTAJE DEL CONTENEDOR #view-community Y NAVEGACIÓN
  // ============================================================================
  function ensureCommunityViewContainer() {
    let viewEl = document.getElementById('view-community');
    if (!viewEl) {
      viewEl = document.createElement('div');
      viewEl.id = 'view-community';
      viewEl.className = 'w-full flex-1 hidden';
      viewEl.style.setProperty('display', 'none', 'important');
      const parent = document.getElementById('app-main') ||
                     document.getElementById('main-content') ||
                     (document.getElementById('view-home') && document.getElementById('view-home').parentNode) ||
                     document.body;
      parent.appendChild(viewEl);
    }
    return viewEl;
  }

  function isVerifiedSocialAccount() {
    if (typeof global.isUserVerified === 'function') {
      return Boolean(global.isUserVerified());
    }
    try {
      const raw = localStorage.getItem('mastereng_user') || localStorage.getItem('english_app_user_session');
      if (!raw) return false;
      const u = JSON.parse(raw);
      if (!u) return false;
      const uname = String(u.username || u.name || '').trim().toLowerCase();
      if (u.role === 'guest' || uname === 'invitado' || uname === 'guest') return false;
      return Boolean(u.email || u.id || u.token || uname);
    } catch (_) {
      return false;
    }
  }

  function getSocialGateAccountSnapshot() {
    try {
      const raw = localStorage.getItem('mastereng_user') || localStorage.getItem('english_app_user_session');
      if (!raw) return null;
      const u = JSON.parse(raw);
      if (!u || u.role === 'guest') return null;
      return u;
    } catch (_) {
      return null;
    }
  }

  function openCommunityHubView(options = {}) {
    loadSocialState();
    const viewEl = ensureCommunityViewContainer();

    if (document.body && document.body.classList) {
      document.body.classList.add('view-community-active', 'in-immersive-portal');
      document.body.classList.remove('view-worldtour-active', 'hedbanz-3d-active', 'culinary-studio-active', 'soccer-active');
    }

    ['view-auth', 'view-home', 'view-path', 'view-stories', 'view-music', 'view-worldtour', 'view-jest', 'view-jest-game'].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.classList.add('hidden');
        el.style.setProperty('display', 'none', 'important');
      }
    });

    if (typeof global.pauseWorld3D === 'function') {
      try { global.pauseWorld3D(); } catch (e) {}
    }
    if (typeof global.pauseYouTubePlayer === 'function') {
      try { global.pauseYouTubePlayer(); } catch (e) {}
    }

    viewEl.classList.remove('hidden');
    viewEl.style.setProperty('display', 'block', 'important');
    viewEl.style.setProperty('visibility', 'visible', 'important');
    viewEl.style.setProperty('opacity', '1', 'important');
    viewEl.style.setProperty('pointer-events', 'auto', 'important');

    if (!isVerifiedSocialAccount()) {
      renderCommunityHub();
      return;
    }

    if (options && options.contactId && state.bonds[options.contactId]) {
      state.activeContactId = options.contactId;
    }

    renderCommunityHub();
    scrollToBottomMessages();

    syncBlockedUsersFromServer().then(() => {
      if (document.body && document.body.classList.contains('view-community-active')) {
        renderCommunityHub();
      }
    }).catch(() => {});

    if (!hasAcceptedGuidelines()) {
      setTimeout(() => openCommunityGuidelinesModal(), 120);
    }
  }

  // ============================================================================
  // 9. RENDERIZADO PRINCIPAL SPLIT-VIEW (CON ESTADO VACÍO PARA CERO BOTS)
  // ============================================================================
  function getActiveContact() {
    if (!Array.isArray(state.contacts) || state.contacts.length === 0) {
      state.activeContactId = null;
      return null;
    }
    const visibleContacts = state.contacts.filter(x => !isBannedFakeBot(x) && !isUserBlocked(x));
    if (visibleContacts.length === 0) {
      state.activeContactId = null;
      return null;
    }
    let c = visibleContacts.find(x => x.id === state.activeContactId);
    if (!c) {
      c = visibleContacts[0];
      state.activeContactId = c.id;
    }
    return c;
  }

  function getFilteredContacts() {
    const q = (state.searchQuery || '').toLowerCase().trim();
    return state.contacts.filter(c => {
      if (isBannedFakeBot(c) || isUserBlocked(c)) return false;
      const bond = state.bonds[c.id] || {};
      const role = bond.role || (c.isGroup ? 'group' : 'friends');

      if (state.activeTab === 'partner' && role !== 'partner') return false;
      if (state.activeTab === 'friends' && !['friends', 'colleague'].includes(role)) return false;
      if (state.activeTab === 'family' && role !== 'family') return false;
      if (state.activeTab === 'groups' && !c.isGroup && role !== 'group') return false;

      if (q) {
        const hay = `${c.name} ${c.username || ''} ${c.email || ''} ${c.friendCode || ''} ${c.gameId || ''} ${calculateBondRank(bond)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderCommunityHub() {
    if (typeof document === 'undefined' || !document.body) return;
    const viewEl = ensureCommunityViewContainer();
    if (!viewEl) return;
    // Guard estricto: Si la vista no está activa en body o está marcada como hidden, no montarla en el DOM de inicio
    if (!document.body.classList.contains('view-community-active') && (viewEl.classList.contains('hidden') || viewEl.style.display === 'none')) {
      return;
    }
    // Bloqueo exclusivo para modo invitado: cualquier usuario con sesión iniciada accede directo al Chat Global
    if (!isVerifiedSocialAccount()) {
      viewEl.innerHTML = `
        <div class="wa-chat-wrapper min-h-screen flex flex-col">
          <div class="wa-top-SystemBar">
            <button type="button" onclick="window.SocialChat.returnToHub()"
              class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition">
              <span>&larr; Volver</span>
            </button>
            <span class="text-xs font-bold text-slate-400 uppercase tracking-wider">Comunidad</span>
          </div>
          <div class="flex-1 flex items-center justify-center p-5">
            <div class="w-full max-w-md rounded-3xl bg-[#0F1422] border border-white/10 p-6 sm:p-7 text-center shadow-2xl space-y-5">
              <div class="mx-auto w-14 h-14 rounded-2xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-300">
                <svg class="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                </svg>
              </div>
              <div class="space-y-1.5">
                <h2 class="text-lg font-extrabold text-white tracking-tight">Chat global exclusivo para usuarios registrados</h2>
                <p class="text-xs text-slate-400 leading-relaxed">
                  Estás navegando como invitado. Inicia sesión o crea tu cuenta en EnglishMexa-TutorIA para desbloquear el chat global y la comunidad al instante.
                </p>
              </div>
              <div class="space-y-2.5">
                <button type="button" onclick="window.SocialChat.returnToHub(); if(typeof window.openAuthModal==='function') window.openAuthModal('login');"
                  class="w-full py-3 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-bold text-xs cursor-pointer transition shadow-lg">
                  Iniciar sesión o crear cuenta
                </button>
              </div>
              <button type="button" onclick="window.SocialChat.returnToHub()"
                class="w-full py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-slate-300 font-semibold text-xs cursor-pointer transition">
                Volver a portales
              </button>
            </div>
          </div>
        </div>
      `;
      return;
    }

    const activeContact = getActiveContact();
    const activeBond = activeContact ? (state.bonds[activeContact.id] || {
      role: 'friends',
      roleConfirmed: true,
      theme: 'classic',
      streakDays: 1,
      coupleExp: 20,
      weeklyDatesCount: 0,
      weeklyGamesCount: 0,
      messagesToday: 0
    }) : null;
    const activeThemeObj = activeBond ? (CHAT_THEMES[activeBond.theme] || CHAT_THEMES.classic) : CHAT_THEMES.classic;
    const bondRankLabel = activeBond ? calculateBondRank(activeBond) : '';
    const filteredContacts = getFilteredContacts();
    const myCode = ensureUserUniqueGameId();

    let inboxPendingCount = 0;
    try {
      const rawInb = localStorage.getItem(STORAGE_KEYS.INBOX_INVITES);
      if (rawInb) {
        const arr = JSON.parse(rawInb);
        if (Array.isArray(arr)) inboxPendingCount = arr.filter(i => i && i.status === 'pending').length;
      }
    } catch (_) { inboxPendingCount = 0; }

    const m1Progress = activeBond ? Math.min(5, Number(activeBond.messagesToday) || 0) : 0;
    const m2Progress = activeBond ? Math.min(3, Number(activeBond.weeklyDatesCount) || 0) : 0;
    const m3Progress = activeBond ? Math.min(2, Number(activeBond.weeklyGamesCount) || 0) : 0;

    viewEl.innerHTML = `
      <div class="wa-chat-wrapper">
        <div class="wa-top-SystemBar">
          <div class="flex items-center gap-2.5 flex-wrap">
            <button type="button" onclick="window.SocialChat.returnToHub()"
              class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition">
              <span>&larr; Portales</span>
            </button>
            <div>
              <div class="flex items-center gap-2">
                <h2 class="text-sm font-extrabold text-white leading-tight">Comunidad</h2>
                <span class="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-[10px] font-bold text-emerald-300">Verificada</span>
              </div>
              <div class="flex items-center gap-1.5 flex-wrap mt-0.5">
                <span class="text-[11px] text-slate-400 font-medium">
                  ID:
                  <span id="waHeaderMyUniqueId" class="font-mono bg-slate-800 px-1.5 py-0.5 rounded text-cyan-300 border border-cyan-500/30">${escapeHtml(myCode)}</span>
                </span>
                <button type="button" onclick="window.SocialChat.copyMyUniqueId()"
                  class="px-2 py-0.5 rounded-md bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-400/30 text-cyan-200 text-[10px] font-bold cursor-pointer transition">
                  Copiar ID
                </button>
              </div>
            </div>
          </div>

          <div class="flex items-center gap-2 flex-wrap">
            <button type="button" onclick="window.openInboxInvitesModal ? window.openInboxInvitesModal() : window.SocialChat.openInboxInvitesModal()"
              class="px-3 py-1.5 rounded-xl bg-purple-600/25 hover:bg-purple-600/40 border border-purple-400/35 text-purple-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition relative" title="Invitaciones">
              <span>Bandeja</span>
              <span id="waInboxBadge" class="inbox-badge inline-flex items-center justify-center px-1.5 py-0.2 min-w-[18px] text-[10px] font-black rounded-full bg-rose-500 text-white ${inboxPendingCount > 0 ? '' : 'hidden'}">${inboxPendingCount}</span>
            </button>
            <button type="button" onclick="window.SocialChat.openRanksGuideModal()"
              class="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/30 border border-amber-400/35 text-amber-300 text-xs font-bold flex items-center gap-1 cursor-pointer transition">
              <span>Rangos</span>
            </button>
            <button type="button" onclick="window.SocialChat.openAddFriendModal()"
              class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer transition">
              <span>Agregar</span>
            </button>
            <button type="button" onclick="window.SocialChat.openShareFriendLinkModal()"
              class="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer transition shadow-sm shadow-cyan-500/30"
              title="Compartir tu enlace de amistad en redes sociales">
              <span>🔗 Compartir</span>
            </button>
            <button type="button" onclick="window.SocialChat.openCreateGroupModal()"
              class="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer transition">
              <span>Grupo</span>
            </button>
            <button type="button" onclick="window.SocialChat.openChatSettingsModal()"
              class="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 text-xs font-bold flex items-center gap-1 cursor-pointer transition" title="Ajustes">
              <span>Ajustes</span>
            </button>
          </div>
        </div>

        <div class="wa-chat-layout ${state.mobileShowChatPane ? 'wa-mobile-chat-active' : ''}">
          <aside class="wa-sidebar">
            <div class="wa-sidebar-header">
              <div class="wa-search-box">
                <input
                  id="waSidebarSearchInput"
                  type="text"
                  value="${escapeHtml(state.searchQuery)}"
                  placeholder="Buscar por nombre o ID..."
                  oninput="window.SocialChat.handleSearch(this.value)"
                />
              </div>
              <div class="flex items-center gap-1.5 mt-2">
                <button type="button" onclick="window.SocialChat.openAddFriendModal()"
                  class="flex-1 py-1.5 px-2.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold cursor-pointer transition">
                  Buscar amigo
                </button>
                <button type="button" onclick="window.SocialChat.openShareFriendLinkModal()"
                  class="py-1.5 px-2.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/40 text-cyan-200 text-[11px] font-bold cursor-pointer transition"
                  title="Compartir enlace de amistad">
                  🔗 Compartir
                </button>
                <button type="button" onclick="window.SocialChat.openChatSettingsModal()"
                  class="py-1.5 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-[11px] font-bold cursor-pointer transition">
                  Ajustes
                </button>
              </div>
            </div>

            <div class="wa-tabs-bar" role="tablist">
              ${renderTabButton('all', 'Todos')}
              ${renderTabButton('partner', 'Pareja')}
              ${renderTabButton('friends', 'Amigos')}
              ${renderTabButton('family', 'Familia')}
              ${renderTabButton('groups', 'Grupos')}
            </div>

            <div class="wa-contacts-list" id="waContactsList">
              ${filteredContacts.length === 0 ? `
                <div class="p-6 text-center text-slate-300 text-xs space-y-3">
                  <p class="font-semibold text-slate-200 leading-relaxed">
                    Sin conversaciones activas.
                  </p>
                  <div class="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 text-[11px]">
                    <div class="text-slate-400">Tu ID único</div>
                    <div class="font-mono font-bold text-cyan-300 text-sm mt-0.5">${escapeHtml(myCode)}</div>
                  </div>
                  <button type="button" onclick="window.SocialChat.openAddFriendModal()"
                    class="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md cursor-pointer transition">
                    Agregar amigo
                  </button>
                  <button type="button" onclick="window.SocialChat.openShareFriendLinkModal()"
                    class="w-full py-2 px-3 rounded-xl bg-cyan-600/25 hover:bg-cyan-600/40 border border-cyan-400/40 text-cyan-200 text-xs font-bold cursor-pointer transition">
                    🔗 Compartir enlace de amistad
                  </button>
                </div>
              ` : filteredContacts.map(c => renderSidebarContactItem(c)).join('')}
            </div>
          </aside>

          <section class="wa-chat-window ${activeThemeObj.cssClass}" id="waActiveChatWindow">
            ${!activeContact ? `
              <div class="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <div class="max-w-md p-6 rounded-2xl bg-slate-900/85 border border-slate-800 shadow-2xl space-y-4">
                  <h3 class="text-base font-extrabold text-white">Chat verificado</h3>
                  <p class="text-xs text-slate-400 leading-relaxed">
                    Comparte tu enlace de amistad en redes sociales o agrega amigos verificados para comenzar.
                  </p>
                  <div class="p-3 rounded-xl bg-slate-950 border border-cyan-500/30 flex items-center justify-between gap-2">
                    <div class="text-left">
                      <div class="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Tu ID Único de Jugador</div>
                      <div class="text-sm font-mono font-black text-cyan-300">${escapeHtml(myCode)}</div>
                    </div>
                    <button type="button" onclick="window.SocialChat.copyMyUniqueId()"
                      class="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/40 text-cyan-200 text-xs font-bold cursor-pointer transition">
                      📋 Copiar mi ID
                    </button>
                  </div>
                  <div class="flex items-center justify-center gap-2.5 flex-wrap pt-1">
                    <button type="button" onclick="window.SocialChat.openShareFriendLinkModal()"
                      class="px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black shadow-lg cursor-pointer transition">
                      🔗 Compartir Enlace de Amistad
                    </button>
                    <button type="button" onclick="window.SocialChat.openAddFriendModal()"
                      class="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-lg cursor-pointer transition">
                      🔍 Buscar / Agregar Amigo
                    </button>
                    <button type="button" onclick="window.SocialChat.openRanksGuideModal()"
                      class="px-4 py-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-amber-300 text-xs font-black cursor-pointer transition">
                      📖 Guía de Rangos y Rachas
                    </button>
                  </div>
                </div>
              </div>
            ` : `
              <!-- Header del Chat Activo -->
              <div role="banner" class="wa-chat-header">
                <div class="flex items-center gap-2.5 min-w-0">
                  <button type="button" class="wa-mobile-back-btn" onclick="window.SocialChat.backToSidebarMobile()" title="Volver a lista de chats">
                    ←
                  </button>
                  <div class="wa-avatar-circle cursor-pointer" onclick="window.SocialChat.openContactProfileModal('${escapeJsStr(activeContact.id)}')" title="Ver perfil y opciones de seguridad">
                    <span>${activeContact.avatar || '🧑‍🎓'}</span>
                    <span class="wa-online-dot"></span>
                  </div>
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5 flex-wrap">
                      <h3 class="text-sm font-black text-white truncate cursor-pointer hover:text-cyan-300 transition" onclick="window.SocialChat.openContactProfileModal('${escapeJsStr(activeContact.id)}')" title="Ver perfil del contacto">${escapeHtml(activeContact.name)}</h3>
                      <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 border border-slate-700" title="ID Único del Amigo">
                        ${escapeHtml(activeContact.friendCode || activeContact.gameId || '')}
                      </span>
                      <span class="wa-rank-pill" title="Insignia de Rango de Inglés">
                        ${escapeHtml(activeContact.personalRank || '🥉 Bronce')}
                      </span>
                      <span class="wa-streak-pill" title="Racha activa de días seguidos practicando inglés">
                        🔥 ${Number(activeBond.streakDays) || 0} días
                      </span>
                    </div>
                    <div class="flex items-center gap-2 flex-wrap mt-0.5">
                      <span class="wa-bond-rank-badge" id="waHeaderBondRankBadge">
                        ${escapeHtml(bondRankLabel)}
                        ${activeBond.roleConfirmed === false ? ' (⏳ Pendiente de confirmación)' : ''}
                      </span>
                      <span class="text-[11px] text-slate-300/90 truncate">
                        ${state.typingByContact[activeContact.id]
                          ? '✍️ typing in English...'
                          : escapeHtml((RELATIONSHIP_ROLES[activeBond.role] && RELATIONSHIP_ROLES[activeBond.role].description) || activeContact.statusText || '')}
                      </span>
                    </div>
                  </div>
                </div>

                <!-- Controles de Cabecera: Selector de Rol en Conjunto, Tema, Guía y Misiones -->
                <div class="wa-header-controls">
                  <label class="wa-select-wrapper" title="Proponer o cambiar Rol de Relación en Conjunto">
                    <span class="wa-select-label">Vínculo:</span>
                    <select id="waRoleSelector" onchange="window.SocialChat.openRoleProposalModal('${activeContact.id}', this.value)">
                      <option value="partner" ${activeBond.role === 'partner' ? 'selected' : ''}>❤️ Pareja (Couple)</option>
                      <option value="friends" ${activeBond.role === 'friends' ? 'selected' : ''}>⚡ Mejor Amigo / Compañero</option>
                      <option value="family" ${activeBond.role === 'family' ? 'selected' : ''}>🏠 Familia (Family)</option>
                      <option value="colleague" ${activeBond.role === 'colleague' ? 'selected' : ''}>💼 Colega (Coworkers)</option>
                      ${activeContact.isGroup ? `<option value="group" ${activeBond.role === 'group' ? 'selected' : ''}>👥 Grupo</option>` : ''}
                    </select>
                  </label>

                  <label class="wa-select-wrapper" title="Cambiar Tema Visual del Chat">
                    <span class="wa-select-label">Tema:</span>
                    <select id="waThemeSelector" onchange="window.SocialChat.changeChatTheme('${activeContact.id}', this.value)">
                      <option value="love" ${activeBond.theme === 'love' ? 'selected' : ''}>❤️ Amor (Love & Romance)</option>
                      <option value="nature" ${activeBond.theme === 'nature' ? 'selected' : ''}>🌿 Naturaleza (Nature & Forest)</option>
                      <option value="work" ${activeBond.theme === 'work' ? 'selected' : ''}>💼 Trabajo (Executive & Work)</option>
                      <option value="space" ${activeBond.theme === 'space' ? 'selected' : ''}>🌌 Espacio (Cosmic Neon)</option>
                      <option value="classic" ${activeBond.theme === 'classic' ? 'selected' : ''}>🌙 Clásico (WhatsApp Dark)</option>
                    </select>
                  </label>

                  <button type="button" onclick="window.SocialChat.openRanksGuideModal()"
                    class="wa-missions-toggle-btn" title="Abrir Guía de Rangos y Rachas">
                    <span>📖 Guía de Rangos</span>
                  </button>

                  <button type="button" onclick="window.SocialChat.toggleMissionsDrawer()"
                    class="wa-missions-toggle-btn ${state.showMissionsDrawer ? 'active' : ''}">
                    <span>🎯 Misiones (${(m1Progress >= 5 ? 1 : 0) + (m2Progress >= 3 ? 1 : 0) + (m3Progress >= 2 ? 1 : 0)}/3)</span>
                  </button>

                  <button type="button" onclick="window.SocialChat.openReportModal('${escapeJsStr(activeContact.id)}')"
                    class="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-amber-200 text-[11px] font-extrabold cursor-pointer transition"
                    title="Reportar usuario o conversación">
                    🚩 Reportar
                  </button>

                  <button type="button" onclick="window.SocialChat.confirmBlockContact('${escapeJsStr(activeContact.id)}')"
                    class="px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-200 text-[11px] font-extrabold cursor-pointer transition"
                    title="Bloquear usuario">
                    🚫 Bloquear
                  </button>
                </div>
              </div>

              <!-- Panel Desplegable de "Misiones de Vínculo / Pareja" -->
              <div id="waMissionsDrawer" class="wa-missions-drawer ${state.showMissionsDrawer ? 'open' : ''}">
                <div class="wa-missions-header">
                  <div>
                    <h4 class="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                      <span>🔥 Misiones Semanales de Vínculo & Racha</span>
                      <span class="px-2 py-0.5 rounded-full bg-white/15 text-[10px] font-extrabold">${escapeHtml(bondRankLabel)}</span>
                    </h4>
                    <p class="text-[11px] text-slate-200/90 mt-0.5">
                      ${escapeHtml((RELATIONSHIP_ROLES[activeBond.role] && RELATIONSHIP_ROLES[activeBond.role].description) || '')}
                    </p>
                  </div>
                  <div class="flex items-center gap-2">
                    <span class="text-xs font-extrabold text-amber-300">✨ ${Number(activeBond.coupleExp) || 0} EXP de Vínculo</span>
                    <button type="button" onclick="window.SocialChat.toggleMissionsDrawer()" class="text-slate-300 hover:text-white text-sm font-bold px-2 py-0.5 rounded bg-black/20 cursor-pointer">✕</button>
                  </div>
                </div>

                <div class="wa-evolution-track">
                  ${renderRoleEvolutionSteps(activeBond)}
                </div>

                <div class="wa-missions-grid">
                  <div class="wa-mission-card ${m1Progress >= 5 ? 'completed' : ''}">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs font-extrabold text-white">💬 Chatear en inglés hoy (5 mensajes)</span>
                      <span class="wa-mission-badge">${m1Progress}/5</span>
                    </div>
                    <p class="text-[11px] text-slate-300 mt-1">Recompensa: <b>+1 día de racha 🔥</b> y <b>+15 EXP</b></p>
                    <div class="wa-progress-bar mt-2">
                      <div class="wa-progress-fill" style="width: ${(m1Progress / 5) * 100}%"></div>
                    </div>
                  </div>

                  <div class="wa-mission-card ${m2Progress >= 3 ? 'completed' : ''}">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs font-extrabold text-white">🕯️ Ir a 3 Citas en el Bistro 3D (${m2Progress}/3)</span>
                    </div>
                    <div class="wa-progress-bar mt-1.5 mb-2">
                      <div class="wa-progress-fill" style="width: ${(m2Progress / 3) * 100}%"></div>
                    </div>
                    <button type="button" onclick="window.SocialChat.goTo3DDateNow('${activeContact.id}')"
                      class="w-full py-1.5 px-3 rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-400 hover:to-pink-500 text-white text-[11px] font-black shadow-md cursor-pointer transition">
                      🕯️ Ir a Cita 3D Ahora
                    </button>
                  </div>

                  <div class="wa-mission-card ${m3Progress >= 2 ? 'completed' : ''}">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs font-extrabold text-white">🃏 Jugar 2 partidas de Jest 3D (${m3Progress}/2)</span>
                    </div>
                    <div class="wa-progress-bar mt-1.5 mb-2">
                      <div class="wa-progress-fill" style="width: ${(m3Progress / 2) * 100}%"></div>
                    </div>
                    <button type="button" onclick="window.SocialChat.sendJestInvite('${activeContact.id}', true)"
                      class="w-full py-1.5 px-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-slate-950 text-[11px] font-black shadow-md cursor-pointer transition">
                      🃏 Invitar a Duelo Jest 3D
                    </button>
                  </div>
                </div>
              </div>

              <!-- Área de Mensajes del Chat -->
              <div class="wa-messages-container" id="waMessagesContainer">
                <div class="wa-encryption-banner">
                  🔒 Chat con <b>${escapeHtml(activeContact.name)}</b> (${escapeHtml(activeContact.friendCode || '')}) • Vínculo: <b>${escapeHtml((RELATIONSHIP_ROLES[activeBond.role] && RELATIONSHIP_ROLES[activeBond.role].label) || '⚡ Amigos')}</b> • Rango: <b>${escapeHtml(bondRankLabel)}</b> (🔥 ${Number(activeBond.streakDays) || 0} días)
                </div>
                ${renderMessagesForContact(activeContact.id)}
              </div>

              <!-- Barra Rápida de Acciones -->
              <div class="wa-quick-actions-strip">
                <button type="button" onclick="window.SocialChat.toggleVoiceDictation()"
                  id="waVoiceDictateBtn"
                  class="wa-action-chip ${state.isRecordingVoice ? 'recording' : ''}">
                  <span>🎤 Nota de Voz / Dictado</span>
                </button>

                <button type="button" onclick="window.SocialChat.toggleTranslateReceived()"
                  class="wa-action-chip ${state.showTranslationsGlobal ? 'active' : ''}">
                  <span>🌐 Traducir mensajes</span>
                </button>

                <button type="button" onclick="window.SocialChat.openRoleProposalModal('${activeContact.id}', '${activeBond.role}')"
                  class="wa-action-chip">
                  <span>🤝 Elegir Rol en Conjunto</span>
                </button>

                <button type="button" onclick="window.SocialChat.sendJestInvite('${activeContact.id}', false)"
                  class="wa-action-chip chip-jest">
                  <span>🃏 Invitar a Jest 3D</span>
                </button>

                <button type="button" onclick="window.SocialChat.send3DDateInvite('${activeContact.id}')"
                  class="wa-action-chip chip-date3d">
                  <span>🕯️ Invitar a Cita 3D</span>
                </button>
              </div>

              <!-- Barra Inferior de Entrada de Mensaje -->
              <div class="wa-input-bar">
                <button type="button" onclick="window.SocialChat.toggleVoiceDictation()"
                  class="wa-icon-btn ${state.isRecordingVoice ? 'recording' : ''}"
                  title="Dictar mensaje en inglés">
                  🎤
                </button>
                <input
                  id="socialChatMessageInput"
                  type="text"
                  placeholder="Write a message in English to ${escapeHtml(activeContact.name)}..."
                  onkeydown="if(event.key==='Enter'){ event.preventDefault(); window.SocialChat.sendMessageFromInput(); }"
                />
                <button type="button" onclick="window.SocialChat.sendMessageFromInput()"
                  class="wa-send-btn">
                  <span>Enviar ➤</span>
                </button>
              </div>
            `}
          </section>
        </div>

        <!-- Modal para 🔍 Buscar / Agregar Amigo (Por ID Único MENG-XXXX o Nombre) -->
        <div id="waAddFriendModal" class="wa-modal-backdrop hidden"></div>

        <!-- Modal para 🤝 Propuesta de Rol de Relación en Conjunto -->
        <div id="waRoleProposalModal" class="wa-modal-backdrop hidden"></div>

        <!-- Modal para 📖 Guía de Rangos y Rachas -->
        <div id="waRanksGuideModal" class="wa-modal-backdrop hidden"></div>

        <!-- Modal para 👥 Crear Grupo -->
        <div id="waCreateGroupModal" class="wa-modal-backdrop hidden"></div>

        <!-- Modal para 📥 Bandeja de Entrada e Invitaciones Globales -->
        <div id="waInboxInvitesModal" class="wa-modal-backdrop hidden"></div>

        <!-- Modal para 🚩 Reportar Usuario / Mensaje -->
        <div id="waReportModal" class="wa-modal-backdrop hidden"></div>

        <!-- Modal para ⚙️ Ajustes de Chat y Usuarios Bloqueados -->
        <div id="waChatSettingsModal" class="wa-modal-backdrop hidden"></div>

        <!-- Modal para 👤 Perfil del Contacto y Seguridad -->
        <div id="waContactProfileModal" class="wa-modal-backdrop hidden"></div>

        <!-- Modal para 🛡️ Normas de Convivencia (Primera Entrada) -->
        <div id="waGuidelinesModal" class="wa-modal-backdrop hidden"></div>

        <!-- Modal para 🔗 Compartir Enlace de Amistad (con control Habilitar/Deshabilitar) -->
        <div id="waShareFriendLinkModal" class="wa-modal-backdrop hidden"></div>
      </div>
    `;
  }

  function renderTabButton(tabKey, label) {
    const isActive = state.activeTab === tabKey;
    return `
      <button type="button"
        onclick="window.SocialChat.selectTab('${tabKey}')"
        class="wa-tab-btn ${isActive ? 'active' : ''}">
        ${label}
      </button>
    `;
  }

  function renderSidebarContactItem(contact) {
    const bond = state.bonds[contact.id] || {};
    const isSelected = contact.id === state.activeContactId;
    const bondRank = calculateBondRank(bond);
    const roleMeta = RELATIONSHIP_ROLES[bond.role] || RELATIONSHIP_ROLES.friends;
    const msgs = state.messages[contact.id] || [];
    const lastMsg = msgs.length > 0 ? msgs[msgs.length - 1] : null;
    const lastText = lastMsg ? lastMsg.text : '¡Inicia la conversación en inglés!';
    const lastTime = lastMsg ? lastMsg.timestamp : 'Ahora';

    return `
      <div class="wa-contact-item ${isSelected ? 'active' : ''}"
           onclick="window.SocialChat.selectContact('${contact.id}')">
        <div class="wa-avatar-circle">
          <span>${contact.avatar || '🧑‍🎓'}</span>
          ${contact.isOnline ? '<span class="wa-online-dot"></span>' : ''}
        </div>
        <div class="wa-contact-info">
          <div class="flex items-center justify-between gap-1">
            <span class="wa-contact-name truncate">${escapeHtml(contact.name)}</span>
            <span class="wa-contact-time">${escapeHtml(lastTime)}</span>
          </div>
          <div class="flex items-center gap-1 flex-wrap my-0.5">
            <span class="wa-mini-badge rank">${escapeHtml(contact.personalRank || '🥉 Bronce')}</span>
            <span class="wa-mini-badge role">${escapeHtml(roleMeta.shortLabel)}</span>
            <span class="wa-mini-badge bond">${escapeHtml(bondRank)}</span>
            <span class="wa-mini-badge streak">🔥 ${Number(bond.streakDays) || 0}d</span>
          </div>
          <p class="wa-contact-preview truncate">${escapeHtml(lastText)}</p>
        </div>
      </div>
    `;
  }

  function renderRoleEvolutionSteps(bond) {
    const role = (bond && bond.role) || 'friends';
    const days = Number(bond && bond.streakDays) || 0;
    const roleObj = RELATIONSHIP_ROLES[role] || RELATIONSHIP_ROLES.friends;
    const steps = roleObj.ranks || [];

    return steps.map(s => {
      const unlocked = days >= s.minDays;
      return `
        <div class="wa-evo-step ${unlocked ? 'unlocked' : ''}" title="${escapeHtml(s.desc)}">
          <span>${escapeHtml(s.name)}</span>
          <span class="text-[9px] opacity-75">(${s.minDays}d 🔥)</span>
        </div>
      `;
    }).join('<span class="text-slate-400 text-xs">➔</span>');
  }

  function renderMessagesForContact(contactId) {
    const list = state.messages[contactId] || [];
    const contact = state.contacts.find(c => c.id === contactId);
    const friendName = contact ? contact.name : 'Amigo';

    if (list.length === 0) {
      return `
        <div class="p-6 text-center text-slate-300 text-xs">
          Envía tu primer mensaje en inglés o propón un Rol de Relación en Conjunto con <b>${escapeHtml(friendName)}</b>.
        </div>
      `;
    }

    return list.map(m => {
      const isMe = m.sender === 'me';
      const showTrans = state.showTranslationsGlobal || !!state.translatedMsgIds[m.id];

      // Tarjeta interactiva de Solicitud de Vínculo en Conjunto
      if (m.type === 'role_proposal') {
        const roleObj = RELATIONSHIP_ROLES[m.proposedRole] || RELATIONSHIP_ROLES.friends;
        const isConfirmed = !!m.accepted;
        return `
          <div class="wa-bubble-row ${isMe ? 'sent' : 'received'}">
            <div class="wa-invite-card" style="border: 1.5px solid rgba(244, 114, 182, 0.55); background: linear-gradient(135deg, rgba(15,23,42,0.95), rgba(49,16,47,0.88)); border-radius: 14px; padding: 12px 14px; max-width: 380px;">
              <div class="flex items-center gap-2 mb-1.5">
                <span class="text-2xl">🤝</span>
                <div>
                  <div class="text-[11px] font-black uppercase tracking-wider text-pink-300">Solicitud de Vínculo en Conjunto</div>
                  <div class="text-sm font-extrabold text-white">${escapeHtml(roleObj.title)}</div>
                </div>
              </div>
              <p class="text-xs text-slate-100 font-semibold mb-1.5">${escapeHtml(m.text)}</p>
              <p class="text-[11px] text-slate-300 italic mb-2.5">"${escapeHtml(roleObj.description)}"</p>
              ${isConfirmed ? `
                <div class="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-extrabold text-center">
                  ✅ Rol Confirmado en Conjunto: ${escapeHtml(roleObj.label)}
                </div>
              ` : `
                <button type="button"
                  onclick="window.SocialChat.acceptJointRoleProposal('${escapeHtml(contactId)}', '${escapeHtml(m.id)}', '${escapeHtml(m.proposedRole)}')"
                  class="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white text-xs font-black shadow-md cursor-pointer transition">
                  ✅ Aceptar Rol en Conjunto
                </button>
              `}
              <span class="wa-bubble-time block text-right mt-1 text-[10px] text-slate-400">${escapeHtml(m.timestamp || '')}</span>
            </div>
          </div>
        `;
      }

      if (m.type === 'jest_invite') {
        return `
          <div class="wa-bubble-row ${isMe ? 'sent' : 'received'}">
            <div class="wa-invite-card wa-invite-card-jest jest-invite-card">
              <div class="flex items-center gap-2 mb-1.5">
                <span class="text-2xl">🃏</span>
                <div>
                  <div class="text-xs font-black uppercase tracking-wider text-amber-300">Reto Oficial • Jest / Jarz 3D</div>
                  <div class="text-sm font-extrabold text-white">Duelo de Adivinanza en Mesa 3D (1vs1)</div>
                </div>
              </div>
              <p class="text-xs text-slate-200 mb-2.5">${escapeHtml(m.text)}</p>
              <button type="button"
                onclick="window.SocialChat.acceptJestDuel('${escapeHtml(contactId)}', '${escapeHtml(friendName)}', '${escapeHtml(m.roomCode || '')}')"
                class="wa-invite-cta-btn jest-cta">
                ✅ Aceptar Invitación e Ir Ahora
              </button>
              <span class="wa-bubble-time">${escapeHtml(m.timestamp || '')}</span>
            </div>
          </div>
        `;
      }

      if (m.type === 'date3d_invite') {
        return `
          <div class="wa-bubble-row ${isMe ? 'sent' : 'received'}">
            <div class="wa-invite-card wa-invite-card-date3d date3d-invite-card">
              <div class="flex items-center gap-2 mb-1.5">
                <span class="text-2xl">🕯️</span>
                <div>
                  <div class="text-xs font-black uppercase tracking-wider text-rose-300">Invitación Especial • Bistro 3D</div>
                  <div class="text-sm font-extrabold text-white">Cita Interactiva en el Restaurante 3D</div>
                </div>
              </div>
              <p class="text-xs text-slate-200 mb-2.5">${escapeHtml(m.text)}</p>
              <button type="button"
                onclick="window.SocialChat.goTo3DDateNow('${escapeHtml(contactId)}', '${escapeHtml(m.roomCode || '')}')"
                class="wa-invite-cta-btn date3d-cta">
                ✅ Aceptar Invitación e Ir Ahora
              </button>
              <span class="wa-bubble-time">${escapeHtml(m.timestamp || '')}</span>
            </div>
          </div>
        `;
      }

      return `
        <div class="wa-bubble-row ${isMe ? 'sent' : 'received'}">
          <div class="wa-bubble ${isMe ? 'wa-bubble-sent' : 'wa-bubble-received'}">
            ${!isMe && m.senderName ? `<div class="wa-bubble-sender">${escapeHtml(m.senderName)}</div>` : ''}
            <div class="wa-bubble-text">
              ${m.isVoiceNote ? '<span class="inline-block mr-1 text-amber-300">🎤 [Voice Note]</span>' : ''}
              ${escapeHtml(m.text)}
            </div>
            ${showTrans && m.translation ? `
              <div class="wa-bubble-translation">
                🌐 ES: ${escapeHtml(m.translation)}
              </div>
            ` : ''}
            <div class="wa-bubble-footer">
              <button type="button" onclick="window.SocialChat.speakMessage('${escapeJsStr(m.text)}')" class="wa-mini-icon-btn" title="Escuchar pronunciación">🔊</button>
              ${m.translation ? `<button type="button" onclick="window.SocialChat.toggleSingleTranslation('${m.id}')" class="wa-mini-icon-btn" title="Traducir mensaje">🌐</button>` : ''}
              ${!isMe ? `<button type="button" onclick="window.SocialChat.openReportModal('${escapeJsStr(contactId)}', '${escapeJsStr(m.id)}', '${escapeJsStr(String(m.text || '').slice(0, 220))}')" class="wa-mini-icon-btn" title="Reportar mensaje">🚩</button>` : ''}
              <span class="wa-bubble-time">${escapeHtml(m.timestamp || '')} ${isMe ? '✓✓' : ''}</span>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  // ============================================================================
  // 10. ELECCIÓN DE ROL DE RELACIÓN EN CONJUNTO + SOLICITUD EN EL CHAT
  // ============================================================================
  function openRoleProposalModal(contactId, preselectedRole = 'friends') {
    const contact = state.contacts.find(c => c.id === contactId) || getActiveContact();
    if (!contact) return;

    const modal = document.getElementById('waRoleProposalModal');
    if (!modal) {
      sendJointRoleProposal(contact.id, preselectedRole);
      return;
    }

    modal.classList.remove('hidden');
    const currentBond = state.bonds[contact.id] || {};
    const selectedRole = RELATIONSHIP_ROLES[preselectedRole] ? preselectedRole : (currentBond.role || 'friends');

    const selectableRoles = ['partner', 'friends', 'family', 'colleague'];

    modal.innerHTML = `
      <div class="wa-modal-card" style="max-width: 520px;">
        <div class="flex items-center justify-between mb-2">
          <h3 class="text-base font-black text-white flex items-center gap-2">
            <span>🤝 Elegir Rol de Relación en Conjunto</span>
          </h3>
          <button type="button" onclick="window.SocialChat.closeModals()" class="text-slate-400 hover:text-white text-lg font-bold cursor-pointer">✕</button>
        </div>
        <p class="text-xs text-slate-300 mb-3">
          Selecciona el vínculo que deseas establecer con <b>${escapeHtml(contact.name)}</b>. Se enviará una <b>Propuesta de Vínculo</b> al chat para confirmarlo en conjunto:
        </p>

        <div class="space-y-2 mb-4" id="waRoleCardsContainer">
          ${selectableRoles.map(rKey => {
            const r = RELATIONSHIP_ROLES[rKey];
            const isChosen = rKey === selectedRole;
            return `
              <label class="block p-3 rounded-xl border cursor-pointer transition ${isChosen ? 'bg-slate-800/95 border-cyan-400' : 'bg-slate-950/90 border-slate-800 hover:border-slate-700'}">
                <div class="flex items-center justify-between">
                  <div class="flex items-center gap-2">
                    <input type="radio" name="waJointRoleChoice" value="${r.id}" ${isChosen ? 'checked' : ''} />
                    <span class="text-xs font-black text-white">${escapeHtml(r.title)}</span>
                  </div>
                  <span class="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-cyan-300 font-bold">${escapeHtml(r.shortLabel)}</span>
                </div>
                <p class="text-[11px] text-slate-300 mt-1 pl-5">${escapeHtml(r.description)}</p>
              </label>
            `;
          }).join('')}
        </div>

        <div class="flex items-center justify-end gap-2">
          <button type="button" onclick="window.SocialChat.closeModals()"
            class="px-3 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer">
            Cancelar
          </button>
          <button type="button" onclick="window.SocialChat.confirmSendRoleProposal('${escapeHtml(contact.id)}')"
            class="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white text-xs font-black shadow-lg cursor-pointer transition">
            📨 Enviar Solicitud de Vínculo al Chat
          </button>
        </div>
      </div>
    `;
  }

  function confirmSendRoleProposal(contactId) {
    const checked = document.querySelector('input[name="waJointRoleChoice"]:checked');
    const chosenRole = checked ? checked.value : 'friends';
    closeModals();
    sendJointRoleProposal(contactId, chosenRole);
  }

  function sendJointRoleProposal(contactId, newRole) {
    const contact = state.contacts.find(c => c.id === contactId) || getActiveContact();
    if (!contact) return;

    const roleObj = RELATIONSHIP_ROLES[newRole] || RELATIONSHIP_ROLES.friends;
    if (!state.bonds[contact.id]) {
      state.bonds[contact.id] = {
        role: newRole,
        roleConfirmed: false,
        pendingRole: newRole,
        theme: roleObj.defaultTheme,
        streakDays: 1,
        lastInteractionDate: getTodayIso(),
        coupleExp: 20,
        weeklyDatesCount: 0,
        weeklyGamesCount: 0,
        messagesToday: 0
      };
    } else {
      state.bonds[contact.id].pendingRole = newRole;
      state.bonds[contact.id].roleConfirmed = false;
    }

    if (!Array.isArray(state.messages[contact.id])) {
      state.messages[contact.id] = [];
    }

    const proposalMsgId = 'role_prop_' + Date.now();
    const proposalText = `Propuesta de Vínculo: ¿Aceptas establecer nuestro rol como ${roleObj.label.replace(/^[^\s]+\s/, '')}?`;

    state.messages[contact.id].push({
      id: proposalMsgId,
      sender: 'me',
      senderName: 'Tú',
      text: proposalText,
      proposedRole: newRole,
      accepted: false,
      timestamp: getCurrentTimeStr(),
      type: 'role_proposal'
    });

    saveSocialState();
    renderCommunityHub();
    scrollToBottomMessages();
    showSocialToast(`📨 Solicitud enviada: ${proposalText}`);
  }

  function acceptJointRoleProposal(contactId, messageId, proposedRole) {
    const roleObj = RELATIONSHIP_ROLES[proposedRole] || RELATIONSHIP_ROLES.friends;
    if (!state.bonds[contactId]) {
      state.bonds[contactId] = {
        role: proposedRole,
        roleConfirmed: true,
        pendingRole: null,
        theme: roleObj.defaultTheme,
        streakDays: 1,
        lastInteractionDate: getTodayIso(),
        coupleExp: 30,
        weeklyDatesCount: 0,
        weeklyGamesCount: 0,
        messagesToday: 1
      };
    } else {
      state.bonds[contactId].role = proposedRole;
      state.bonds[contactId].roleConfirmed = true;
      state.bonds[contactId].pendingRole = null;
      state.bonds[contactId].theme = roleObj.defaultTheme || state.bonds[contactId].theme;
      state.bonds[contactId].coupleExp = (Number(state.bonds[contactId].coupleExp) || 0) + 15;
    }

    const msgs = state.messages[contactId] || [];
    msgs.forEach(m => {
      if (m.id === messageId || m.type === 'role_proposal') {
        m.accepted = true;
      }
    });

    const contact = state.contacts.find(c => c.id === contactId);
    msgs.push({
      id: 'role_ack_' + Date.now(),
      sender: 'them',
      senderName: contact ? contact.name : 'Amigo',
      text: `✅ Joint Role Confirmed! We are now officially "${roleObj.title}" (${calculateBondRank(state.bonds[contactId])})!`,
      translation: `✅ ¡Rol en Conjunto Confirmado! ¡Ahora somos oficialmente "${roleObj.title}" (${calculateBondRank(state.bonds[contactId])})!`,
      timestamp: getCurrentTimeStr(),
      type: 'text'
    });

    saveSocialState();
    renderCommunityHub();
    scrollToBottomMessages();
    showSocialToast(`✅ Rol confirmado en conjunto: ${roleObj.title}`);
  }

  function changeRelationshipRole(contactId, newRole) {
    openRoleProposalModal(contactId, newRole);
  }

  // ============================================================================
  // 11. MODAL DE GUÍA DE RANGOS Y RACHAS
  // ============================================================================
  function openRanksGuideModal() {
    const modal = document.getElementById('waRanksGuideModal');
    if (!modal) return;
    modal.classList.remove('hidden');

    const guideRoles = ['partner', 'friends', 'family', 'colleague'];

    modal.innerHTML = `
      <div class="wa-modal-card" style="max-width: 640px; max-height: 85vh; overflow-y: auto;">
        <div class="flex items-center justify-between mb-3">
          <h3 class="text-base font-black text-white flex items-center gap-2">
            <span>📖 Guía Oficial de Rangos, Vínculos y Rachas (🔥)</span>
          </h3>
          <button type="button" onclick="window.SocialChat.closeModals()" class="text-slate-400 hover:text-white text-lg font-bold cursor-pointer">✕</button>
        </div>

        <div class="p-3 rounded-xl bg-slate-900/95 border border-amber-500/30 text-xs text-slate-200 mb-4 space-y-1.5">
          <div class="font-black text-amber-300">⚡ ¿Cómo suben los días de racha (🔥) y los rangos con tus amigos reales?</div>
          <p>• <b>💬 Misión Diaria de Chat:</b> Envía 5 mensajes en inglés en el día para ganar <b>+1 día de racha 🔥</b> y <b>+15 EXP</b>.</p>
          <p>• <b>🕯️ Citas en el Bistro 3D:</b> Completa 3 citas interactivas en la semana para sumar racha extra y desbloquear rangos románticos o sociales.</p>
          <p>• <b>🃏 Duelos en Jest / Jarz 3D:</b> Juega 2 partidas 1vs1 en la mesa 3D con tu amigo para ganar <b>+40 EXP</b> y puntos de afinidad.</p>
        </div>

        <div class="space-y-4">
          ${guideRoles.map(rKey => {
            const role = RELATIONSHIP_ROLES[rKey];
            return `
              <div class="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800">
                <div class="flex items-center justify-between flex-wrap gap-1 mb-1">
                  <h4 class="text-sm font-black text-cyan-300">${escapeHtml(role.title)}</h4>
                  <span class="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-bold">${escapeHtml(role.label)}</span>
                </div>
                <p class="text-xs text-slate-300 italic mb-2.5">"${escapeHtml(role.description)}"</p>
                <div class="space-y-1.5">
                  ${role.ranks.map(rk => `
                    <div class="flex items-start justify-between gap-2 p-2 rounded-lg bg-slate-900/80 border border-slate-800/80 text-xs">
                      <div>
                        <div class="font-extrabold text-white">${escapeHtml(rk.name)}</div>
                        <div class="text-[11px] text-slate-400">${escapeHtml(rk.desc)}</div>
                      </div>
                      <span class="shrink-0 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[10px] font-bold">
                        ${escapeHtml(rk.req)}
                      </span>
                    </div>
                  `).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <div class="mt-4 flex justify-end">
          <button type="button" onclick="window.SocialChat.closeModals()"
            class="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black cursor-pointer">
            ¡Entendido!
          </button>
        </div>
      </div>
    `;
  }

  // ============================================================================
  // 12. BUSCADOR DE AMIGOS ESTILO VIDEOJUEGO (POR ID ÚNICO MENG-XXXX O NOMBRE)
  // ============================================================================
  async function openAddFriendModal() {
    const modal = document.getElementById('waAddFriendModal');
    if (!modal) return;
    modal.classList.remove('hidden');

    const myCode = ensureUserUniqueGameId();
    const registeredUsers = await discoverRegisteredUsers();

    modal.innerHTML = `
      <div class="wa-modal-card" style="max-width: 560px;">
        <div class="flex items-center justify-between mb-2">
          <h3 class="text-base font-black text-white flex items-center gap-2">
            <span>🔍 Buscar / Agregar Amigo (ID Único o Nombre)</span>
          </h3>
          <button type="button" onclick="window.SocialChat.closeModals()" class="text-slate-400 hover:text-white text-lg font-bold cursor-pointer">✕</button>
        </div>

        <div class="p-2.5 rounded-xl bg-slate-900/90 border border-cyan-500/30 flex items-center justify-between gap-2 mb-3">
          <div class="text-xs text-slate-300">
            Tu ID Único de Jugador: <span class="font-mono font-black text-cyan-300">${escapeHtml(myCode)}</span>
          </div>
          <button type="button" onclick="window.SocialChat.copyMyUniqueId()"
            class="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/40 text-cyan-200 text-[11px] font-bold cursor-pointer">
            📋 Copiar mi ID
          </button>
        </div>

        <div class="space-y-2.5">
          <div>
            <label class="block text-[11px] font-bold text-slate-300 mb-1">
              Buscar jugador en vivo por ID Único (<code class="text-cyan-300">MENG-XXXX</code>), Nombre de usuario o Correo:
            </label>
            <input
              id="waNewFriendIdentifier"
              type="text"
              placeholder="Ej: MENG-7492, Elena Rostova, carlos@mastereng.com..."
              oninput="window.SocialChat.filterFriendSearchResults(this.value)"
              class="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label class="block text-[11px] font-bold text-slate-400 mb-1">Proponer Rol de Relación:</label>
              <select id="waNewFriendRole" onchange="window.SocialChat.updateRolePreviewDesc(this.value)"
                class="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white">
                <option value="partner">❤️ Pareja (Couple)</option>
                <option value="friends" selected>⚡ Mejor Amigo / Compañero (Besties)</option>
                <option value="family">🏠 Familia (Family)</option>
                <option value="colleague">💼 Colega (Coworkers)</option>
              </select>
            </div>
            <div>
              <label class="block text-[11px] font-bold text-slate-400 mb-1">Tema Visual del Chat:</label>
              <select id="waNewFriendTheme" class="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white">
                <option value="love">❤️ Amor (Love & Romance)</option>
                <option value="space" selected>🌌 Espacio (Cosmic Neon)</option>
                <option value="nature">🌿 Naturaleza (Nature & Forest)</option>
                <option value="work">💼 Trabajo (Executive & Work)</option>
                <option value="classic">🌙 Clásico (WhatsApp Dark)</option>
              </select>
            </div>
          </div>

          <div id="waRolePreviewDescBox" class="p-2 rounded-lg bg-slate-900/80 border border-slate-800 text-[11px] text-amber-300 italic">
            ${escapeHtml(RELATIONSHIP_ROLES.friends.description)}
          </div>

          <button type="button" onclick="window.SocialChat.confirmAddFriend()"
            class="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-lg cursor-pointer transition">
            ➕ Agregar por ID / Nombre y Enviar Solicitud de Vínculo
          </button>
        </div>

        <div class="mt-4 pt-3 border-t border-slate-800">
          <div class="text-[11px] font-bold text-slate-400 mb-2">
            Jugadores reales encontrados en la base de datos:
          </div>
          <div id="waDiscoveredUsersContainer" class="max-h-48 overflow-y-auto space-y-2">
            ${renderDiscoveredUserCards(registeredUsers, '')}
          </div>
        </div>
      </div>
    `;
  }

  function updateRolePreviewDesc(roleKey) {
    const box = document.getElementById('waRolePreviewDescBox');
    const roleObj = RELATIONSHIP_ROLES[roleKey] || RELATIONSHIP_ROLES.friends;
    if (box) {
      box.textContent = roleObj.description;
    }
  }

  function renderDiscoveredUserCards(usersList, queryText) {
    const q = String(queryText || '').toLowerCase().trim();
    const filtered = (usersList || []).filter(u => {
      if (isUserBlocked(u)) return false;
      if (!q) return true;
      const hay = `${u.username || ''} ${u.email || ''} ${u.friendCode || ''} ${u.gameId || ''} ${u.personalRank || ''}`.toLowerCase();
      return hay.includes(q);
    });

    if (filtered.length === 0) {
      return `
        <div class="p-3 rounded-xl bg-slate-900/70 border border-slate-800 text-center text-xs text-slate-400">
          No se encontraron coincidencias exactas en la lista local. Escribe el ID Único (<b>MENG-XXXX</b>) o el nombre arriba y pulsa <b>"Agregar por ID / Nombre"</b> para conectar directamente.
        </div>
      `;
    }

    return filtered.map(u => `
      <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-900/95 border border-slate-800 hover:border-cyan-500/40 transition">
        <div class="flex items-center gap-2.5 min-w-0">
          <span class="text-lg">${u.avatar || '🧑‍🎓'}</span>
          <div class="min-w-0">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="text-xs font-extrabold text-white truncate">${escapeHtml(u.username)}</span>
              <span class="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 font-bold">${escapeHtml(u.personalRank || '🥉 Bronce')}</span>
              <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 font-bold">${escapeHtml(u.friendCode)}</span>
            </div>
            <div class="text-[10px] text-slate-400 truncate">${escapeHtml(u.email)}</div>
          </div>
        </div>
        <button type="button"
          onclick="window.SocialChat.addRealUserAndChat('${escapeJsStr(u.username)}', '${escapeJsStr(u.email)}', '${escapeJsStr(u.friendCode)}', '${escapeJsStr(u.personalRank)}')"
          class="shrink-0 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black shadow cursor-pointer transition">
          Agregar y Chatear
        </button>
      </div>
    `).join('');
  }

  function filterFriendSearchResults(queryText) {
    const container = document.getElementById('waDiscoveredUsersContainer');
    if (!container) return;
    container.innerHTML = renderDiscoveredUserCards(state.cachedDiscoveredUsers, queryText);
  }

  function addRealUserAndChat(username, email, friendCode, personalRank) {
    const roleSel = document.getElementById('waNewFriendRole');
    const themeSel = document.getElementById('waNewFriendTheme');
    const chosenRole = roleSel ? roleSel.value : 'friends';
    const roleObj = RELATIONSHIP_ROLES[chosenRole] || RELATIONSHIP_ROLES.friends;
    const chosenTheme = themeSel ? themeSel.value : roleObj.defaultTheme;

    const cleanName = String(username || '').trim();
    const cleanCode = String(friendCode || '').trim().toUpperCase() || deriveDeterministicCode(cleanName);

    if (isUserBlocked({ username: cleanName, name: cleanName, friendCode: cleanCode, gameId: cleanCode })) {
      showSocialToast('🚫 Este usuario está bloqueado. Desbloquéalo en ⚙️ Ajustes para volver a chatear.');
      return;
    }

    // Verificar si ya existe este contacto real
    let existing = state.contacts.find(c =>
      (c.friendCode && c.friendCode.toUpperCase() === cleanCode) ||
      (c.name && c.name.toLowerCase() === cleanName.toLowerCase())
    );

    if (!existing) {
      const newId = 'contact_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5);
      existing = {
        id: newId,
        name: cleanName,
        username: cleanName.toLowerCase().replace(/\s+/g, '_'),
        email: email || `${cleanName.toLowerCase().replace(/\s+/g, '')}@mastereng.com`,
        friendCode: cleanCode,
        gameId: cleanCode,
        avatar: chosenRole === 'partner' ? '💖' : '🧑‍🎓',
        personalRank: personalRank || '🥉 Bronce',
        cefr: 'B1-B2',
        statusText: `ID: ${cleanCode} • Jugador Real en EnglishMexa-TutorIA`,
        isOnline: true,
        isGroup: false
      };
      state.contacts.unshift(existing);
    }

    state.bonds[existing.id] = {
      role: chosenRole,
      roleConfirmed: false,
      pendingRole: chosenRole,
      theme: chosenTheme,
      streakDays: 1,
      lastInteractionDate: getTodayIso(),
      coupleExp: 25,
      weeklyDatesCount: 0,
      weeklyGamesCount: 0,
      messagesToday: 1
    };

    if (!Array.isArray(state.messages[existing.id])) {
      state.messages[existing.id] = [];
    }

    // Enviar automáticamente la Solicitud de Vínculo en Conjunto al iniciar el chat
    state.messages[existing.id].push({
      id: 'role_prop_init_' + Date.now(),
      sender: 'me',
      senderName: 'Tú',
      text: `Propuesta de Vínculo: ¿Aceptas establecer nuestro rol como ${roleObj.label.replace(/^[^\s]+\s/, '')}?`,
      proposedRole: chosenRole,
      accepted: false,
      timestamp: getCurrentTimeStr(),
      type: 'role_proposal'
    });

    state.activeContactId = existing.id;
    state.mobileShowChatPane = true;
    saveSocialState();
    closeModals();
    renderCommunityHub();
    scrollToBottomMessages();
    showSocialToast(`✅ Conectado con ${cleanName} (${cleanCode}). Solicitud de vínculo enviada.`);
  }

  async function confirmAddFriend() {
    const inp = document.getElementById('waNewFriendIdentifier');
    const raw = (inp ? inp.value : '').trim();
    if (!raw) {
      showSocialToast('⚠️ Escribe un ID Único (MENG-XXXX), nombre de usuario o correo.');
      return;
    }

    const discovered = state.cachedDiscoveredUsers.length > 0
      ? state.cachedDiscoveredUsers
      : await discoverRegisteredUsers();

    const match = discovered.find(u =>
      String(u.friendCode || '').toLowerCase() === raw.toLowerCase() ||
      String(u.username || '').toLowerCase() === raw.toLowerCase() ||
      String(u.email || '').toLowerCase() === raw.toLowerCase()
    );

    if (match) {
      addRealUserAndChat(match.username, match.email, match.friendCode, match.personalRank);
      return;
    }

    // Si el usuario ingresó un código MENG-XXXX o nombre de un amigo externo
    const isCode = /^MENG-[A-Z0-9]{4}$/i.test(raw);
    const displayName = isCode ? `Jugador ${raw.toUpperCase()}` : raw.split('@')[0];
    const code = isCode ? raw.toUpperCase() : deriveDeterministicCode(raw);
    const email = raw.includes('@') ? raw : `${displayName.toLowerCase().replace(/\s+/g, '')}@mastereng.com`;

    addRealUserAndChat(displayName, email, code, '🥇 Oro');
  }

  // ============================================================================
  // 13. ACCIONES DE MENSAJERÍA, VOZ, JEST 3D, CITAS 3D Y GRUPOS
  // ============================================================================
  function selectContact(contactId) {
    state.activeContactId = contactId;
    state.mobileShowChatPane = true;
    renderCommunityHub();
    scrollToBottomMessages();
  }

  function backToSidebarMobile() {
    state.mobileShowChatPane = false;
    renderCommunityHub();
  }

  function selectTab(tabKey) {
    state.activeTab = tabKey;
    renderCommunityHub();
  }

  function handleSearch(val) {
    state.searchQuery = val || '';
    const listEl = document.getElementById('waContactsList');
    if (listEl) {
      const filtered = getFilteredContacts();
      listEl.innerHTML = filtered.length === 0
        ? `<div class="p-6 text-center text-slate-300 text-xs space-y-2.5">
             <div class="text-2xl">🔍</div>
             <p class="font-bold text-slate-200">No se encontraron chats con "${escapeHtml(state.searchQuery)}".</p>
             <button type="button" onclick="const si=document.getElementById('waSidebarSearchInput'); if(si) si.value=''; window.SocialChat.handleSearch('');"
               class="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold cursor-pointer transition">
               Limpiar búsqueda
             </button>
           </div>`
        : filtered.map(c => renderSidebarContactItem(c)).join('');
    }
  }

  function changeChatTheme(contactId, newTheme) {
    if (!state.bonds[contactId] || !CHAT_THEMES[newTheme]) return;
    state.bonds[contactId].theme = newTheme;
    saveSocialState();

    const chatWin = document.getElementById('waActiveChatWindow');
    if (chatWin) {
      Object.values(CHAT_THEMES).forEach(t => chatWin.classList.remove(t.cssClass));
      chatWin.classList.add(CHAT_THEMES[newTheme].cssClass);
    }
    showSocialToast(`🎨 Tema aplicado: ${CHAT_THEMES[newTheme].label}`);
  }

  function toggleMissionsDrawer() {
    state.showMissionsDrawer = !state.showMissionsDrawer;
    renderCommunityHub();
  }

  function recordMessageAndCheckMissions(contactId) {
    const bond = state.bonds[contactId];
    if (!bond) return;

    const prevCount = Number(bond.messagesToday) || 0;
    bond.messagesToday = prevCount + 1;
    bond.lastInteractionDate = getTodayIso();
    bond.coupleExp = (Number(bond.coupleExp) || 0) + 5;

    if (prevCount < 5 && bond.messagesToday >= 5) {
      bond.streakDays = (Number(bond.streakDays) || 0) + 1;
      bond.coupleExp += 15;
      if (typeof global.addExp === 'function') {
        try { global.addExp(15, 'Misión Diaria de Chat Social en Inglés'); } catch (e) {}
      }
      const newRank = calculateBondRank(bond);
      showSocialToast(`🔥 ¡Misión de 5 mensajes completada! +1 día de racha (${bond.streakDays} días) y +15 EXP • Rango: ${newRank}`);
    }

    saveSocialState();
  }

  function sendMessageFromInput(customText, isVoiceNote = false) {
    const input = document.getElementById('socialChatMessageInput');
    const text = (typeof customText === 'string' ? customText : (input ? input.value : '')).trim();
    if (!text) return;
    if (input && typeof customText !== 'string') input.value = '';

    const contact = getActiveContact();
    if (!contact || isUserBlocked(contact)) return;

    if (!Array.isArray(state.messages[contact.id])) {
      state.messages[contact.id] = [];
    }

    const msgObj = {
      id: 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      sender: 'me',
      senderName: 'Tú',
      text,
      translation: translateCommonEnglishToSpanish(text),
      timestamp: getCurrentTimeStr(),
      type: 'text',
      isVoiceNote: !!isVoiceNote
    };

    state.messages[contact.id].push(msgObj);
    recordMessageAndCheckMissions(contact.id);

    state.typingByContact[contact.id] = true;
    renderCommunityHub();
    scrollToBottomMessages();

    const targetId = contact.id;
    const bond = state.bonds[targetId] || {};
    const role = bond.role || 'friends';

    setTimeout(() => {
      state.typingByContact[targetId] = false;
      const reply = generateContextualSmartReply(text, role);
      if (!Array.isArray(state.messages[targetId])) state.messages[targetId] = [];
      state.messages[targetId].push({
        id: 'msg_reply_' + Date.now(),
        sender: 'them',
        senderName: contact.name,
        text: reply.en,
        translation: reply.es,
        timestamp: getCurrentTimeStr(),
        type: 'text'
      });
      saveSocialState();
      renderCommunityHub();
      scrollToBottomMessages();
    }, 900);
  }

  function translateCommonEnglishToSpanish(text) {
    const lower = text.toLowerCase();
    if (lower.includes('hello') || lower.includes('hi')) return '¡Hola! Practiquemos nuestro inglés hoy.';
    if (lower.includes('love')) return '¡Me encanta practicar inglés contigo!';
    if (lower.includes('date')) return '¿Vamos a nuestra cita en el Bistro 3D?';
    if (lower.includes('game') || lower.includes('jest')) return '¡Juguemos una partida de Jest 3D 1vs1!';
    return `Traducción: "${text}"`;
  }

  function toggleTranslateReceived() {
    state.showTranslationsGlobal = !state.showTranslationsGlobal;
    renderCommunityHub();
    showSocialToast(state.showTranslationsGlobal
      ? '🌐 Traducción bilingüe activada en todos los mensajes'
      : '🌐 Mostrando únicamente inglés original');
  }

  function toggleSingleTranslation(msgId) {
    state.translatedMsgIds[msgId] = !state.translatedMsgIds[msgId];
    renderCommunityHub();
  }

  function toggleVoiceDictation() {
    const SpeechRec = global.SpeechRecognition || global.webkitSpeechRecognition;
    if (SpeechRec) {
      if (state.isRecordingVoice) {
        state.isRecordingVoice = false;
        renderCommunityHub();
        return;
      }
      try {
        const rec = new SpeechRec();
        rec.lang = 'en-US';
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        state.isRecordingVoice = true;
        renderCommunityHub();
        showSocialToast('🎤 Escuchando en inglés (en-US)... Habla ahora');

        rec.onresult = function (event) {
          state.isRecordingVoice = false;
          const transcript = event.results && event.results[0] && event.results[0][0]
            ? event.results[0][0].transcript
            : '';
          if (transcript) {
            sendMessageFromInput(transcript, true);
          } else {
            renderCommunityHub();
          }
        };
        rec.onerror = function (event) {
          const errCode = (event && event.error) || 'unknown';
          state.isRecordingVoice = false;
          renderCommunityHub();
          if ((errCode === 'not-allowed' || errCode === 'service-not-allowed' || errCode === 'audio-capture') && typeof global.showMicrophonePermissionGuide === 'function') {
            global.showMicrophonePermissionGuide(errCode, 'Chat Social', () => toggleVoiceDictation());
          } else {
            showSocialToast('No se detectó voz claramente. Puedes escribir tu mensaje.', '⌨️');
          }
        };
        rec.onend = function () {
          if (state.isRecordingVoice) {
            state.isRecordingVoice = false;
            renderCommunityHub();
          }
        };
        rec.start();
        return;
      } catch (e) {
        state.isRecordingVoice = false;
        renderCommunityHub();
        if (typeof global.showMicrophonePermissionGuide === 'function') {
          global.showMicrophonePermissionGuide('not-allowed', 'Chat Social', () => toggleVoiceDictation());
        }
        return;
      }
    }
    if (typeof global.showMicrophonePermissionGuide === 'function') {
      global.showMicrophonePermissionGuide('unsupported', 'Chat Social');
    } else {
      showSocialToast('El dictado de voz no está disponible aquí; escribe tu mensaje.', '⌨️');
    }
  }

  function speakMessage(text) {
    if (!text || typeof global.speechSynthesis === 'undefined') return;
    try {
      global.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US';
      u.rate = 0.95;
      global.speechSynthesis.speak(u);
    } catch (e) {}
  }

  function sendJestInvite(contactId, autoLaunch = false) {
    const contact = state.contacts.find(c => c.id === contactId) || getActiveContact();
    if (!contact) return;

    if (!Array.isArray(state.messages[contact.id])) {
      state.messages[contact.id] = [];
    }

    state.messages[contact.id].push({
      id: 'jest_inv_' + Date.now(),
      sender: 'me',
      senderName: 'Tú',
      text: `¡Te desafío a una partida 1vs1 de Jest / Jarz 3D en inglés, ${contact.name}! ¿Podrás adivinar la carta en tu frente?`,
      timestamp: getCurrentTimeStr(),
      type: 'jest_invite'
    });

    registerRelationshipGamePlayed(contact.id, 'jest');
    saveSocialState();
    renderCommunityHub();
    scrollToBottomMessages();

    if (autoLaunch) {
      acceptJestDuel(contact.id, contact.name);
    }
  }

  function registerRelationshipGamePlayed(friendId, gameType = 'jest') {
    if (!friendId || !state.bonds[friendId]) return;
    const bond = state.bonds[friendId];
    if (gameType === 'jest') {
      bond.weeklyGamesCount = (Number(bond.weeklyGamesCount) || 0) + 1;
      bond.coupleExp = (Number(bond.coupleExp) || 0) + 20;
      if (bond.weeklyGamesCount === 2) {
        bond.streakDays = (Number(bond.streakDays) || 0) + 1;
        showSocialToast('🃏 ¡Misión de 2 partidas de Jest 3D completada! +1 día de racha 🔥');
      }
    } else if (gameType === 'date3d') {
      bond.weeklyDatesCount = (Number(bond.weeklyDatesCount) || 0) + 1;
      bond.coupleExp = (Number(bond.coupleExp) || 0) + 25;
      if (bond.weeklyDatesCount === 3) {
        bond.streakDays = (Number(bond.streakDays) || 0) + 1;
      }
    }
    saveSocialState();
  }

  function acceptJestDuel(friendId, friendName, roomCode = null) {
    const contact = state.contacts.find(c => c.id === friendId);
    const code = roomCode || ((contact && contact.friendCode) ? `JEST-${contact.friendCode}` : 'JEST-101');

    if (typeof global.openJestGameView === 'function') {
      global.openJestGameView({
        friendId,
        friendName: friendName || (contact ? contact.name : 'Amigo'),
        roomCode: code,
        topic: ( state.bonds[friendId] && state.bonds[friendId].role === 'partner' )
          ? 'Romantic & Couple Items'
          : 'Animals & Creatures'
      });
      return;
    }

    showSocialToast(`🃏 Iniciando Duelo 1vs1 de Jest 3D con ${friendName}...`);
  }

  function send3DDateInvite(contactId) {
    const contact = state.contacts.find(c => c.id === contactId) || getActiveContact();
    if (!contact) return;

    if (!Array.isArray(state.messages[contact.id])) {
      state.messages[contact.id] = [];
    }

    state.messages[contact.id].push({
      id: 'date3d_inv_' + Date.now(),
      sender: 'me',
      senderName: 'Tú',
      text: `🕯️ He reservado una mesa para los dos en el Bistro 3D de EnglishMexa-TutorIA, ${contact.name}. ¡Vamos a nuestra Cita 3D en inglés!`,
      timestamp: getCurrentTimeStr(),
      type: 'date3d_invite'
    });

    saveSocialState();
    renderCommunityHub();
    scrollToBottomMessages();
    goTo3DDateNow(contact.id);
  }

  function goTo3DDateNow(contactId, roomCode = null) {
    const contact = state.contacts.find(c => c.id === contactId) || getActiveContact();
    if (!contact) return;

    registerRelationshipGamePlayed(contact.id, 'date3d');
    const bond = state.bonds[contact.id] || {};

    const partnerPayload = {
      id: contact.id,
      name: contact.name,
      friendCode: contact.friendCode || contact.gameId,
      avatar: contact.avatar,
      personalRank: contact.personalRank,
      role: bond.role || 'partner',
      bondRank: calculateBondRank(bond),
      streakDays: bond.streakDays || 1,
      roomCode: roomCode || 'DATE-BISTRO-3D',
      startedAt: new Date().toISOString()
    };

    try {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_DATE_PARTNER, contact.name);
      localStorage.setItem('mastereng_couple_partner_name', contact.name);
      localStorage.setItem('mastereng_active_date_partner_payload', JSON.stringify(partnerPayload));
    } catch (e) {}

    saveSocialState();
    showSocialToast(`🕯️ Iniciando Cita 3D con ${contact.name} (${partnerPayload.bondRank})...`);

    const viewEl = document.getElementById('view-community');
    if (viewEl) {
      viewEl.classList.add('hidden');
      viewEl.style.setProperty('display', 'none', 'important');
    }

    if (typeof global.navigateTo === 'function') {
      global.navigateTo('world3d');
    } else if (typeof global.showView === 'function') {
      global.showView('view-worldtour');
    }

    if (typeof global.initOrResumeWorld3D === 'function') {
      try { global.initOrResumeWorld3D(); } catch (e) {}
    }
    if (typeof global.switch3DScenario === 'function') {
      try { global.switch3DScenario('dating'); } catch (e) {}
    }
    if (typeof global.setDatePartnerMode === 'function') {
      try { global.setDatePartnerMode('partner'); } catch (e) {}
    }
    if (typeof global.sitAvatarsAtDatingTable === 'function') {
      try { global.sitAvatarsAtDatingTable(partnerPayload); } catch (e) {}
    }
    if (typeof global.openDatingTableChat === 'function') {
      try { global.openDatingTableChat(partnerPayload); } catch (e) {}
    }
  }

  function openCreateGroupModal() {
    const modal = document.getElementById('waCreateGroupModal');
    if (!modal) return;
    modal.classList.remove('hidden');

    const indivContacts = state.contacts.filter(c => !c.isGroup && !isBannedFakeBot(c));

    modal.innerHTML = `
      <div class="wa-modal-card">
        <div class="flex items-center justify-between mb-3">
          <h3 class="text-base font-black text-white flex items-center gap-2">
            <span>👥 Crear Nuevo Grupo de Práctica</span>
          </h3>
          <button type="button" onclick="window.SocialChat.closeModals()" class="text-slate-400 hover:text-white text-lg font-bold cursor-pointer">✕</button>
        </div>
        <div class="space-y-2.5">
          <input id="waNewGroupName" type="text" placeholder="Nombre del grupo (ej. TOEFL Speaking Squad 🔥)..."
            class="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white" />

          <div class="text-[11px] font-bold text-slate-400">Selecciona amigos reales para el grupo:</div>
          <div class="max-h-36 overflow-y-auto space-y-1.5 p-2 rounded-xl bg-slate-950 border border-slate-800">
            ${indivContacts.length === 0 ? `
              <div class="text-xs text-slate-400 p-2">Agrega amigos reales primero con su ID Único (MENG-XXXX) para incluirlos en grupos.</div>
            ` : indivContacts.map(c => `
              <label class="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input type="checkbox" class="wa-group-member-check" value="${escapeHtml(c.name)}" checked />
                <span>${c.avatar} ${escapeHtml(c.name)} (${escapeHtml(c.friendCode || '')})</span>
              </label>
            `).join('')}
          </div>

          <button type="button" onclick="window.SocialChat.confirmCreateGroup()"
            class="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black shadow-lg cursor-pointer transition">
            👥 Crear Grupo Ahora
          </button>
        </div>
      </div>
    `;
  }

  function confirmCreateGroup() {
    const inp = document.getElementById('waNewGroupName');
    const name = (inp ? inp.value : '').trim() || 'English Study Squad 👥';
    const checks = document.querySelectorAll('.wa-group-member-check:checked');
    const members = Array.from(checks).map(c => c.value);
    members.push('Tú');

    const newId = 'group_' + Date.now();
    const grpCode = 'MENG-' + Math.floor(1000 + Math.random() * 9000);
    const newGrp = {
      id: newId,
      name,
      username: name.toLowerCase().replace(/\s+/g, '_'),
      email: '',
      friendCode: grpCode,
      gameId: grpCode,
      avatar: '👥',
      personalRank: '💎 Diamante',
      cefr: 'Multi-Level',
      statusText: `${members.join(', ')} • ${members.length} miembros`,
      isOnline: true,
      isGroup: true,
      members
    };

    state.contacts.unshift(newGrp);
    state.bonds[newId] = {
      role: 'group',
      roleConfirmed: true,
      theme: 'space',
      streakDays: 1,
      lastInteractionDate: getTodayIso(),
      coupleExp: 30,
      weeklyDatesCount: 0,
      weeklyGamesCount: 0,
      messagesToday: 1
    };
    state.messages[newId] = [
      {
        id: 'm_grp_init_' + Date.now(),
        sender: 'me',
        senderName: 'Tú',
        text: `Welcome everyone to "${name}"! Let's practice English together! 🏆`,
        translation: `¡Bienvenidos todos a "${name}"! ¡Practiquemos inglés juntos! 🏆`,
        timestamp: getCurrentTimeStr(),
        type: 'text'
      }
    ];

    state.activeContactId = newId;
    saveSocialState();
    closeModals();
    renderCommunityHub();
    showSocialToast(`👥 Grupo "${name}" creado con éxito`);
  }

  // ============================================================================
  // 13.5 SISTEMA DE INVITACIONES GLOBALES Y BANDEJA DE ENTRADA (INBOX)
  // ============================================================================
  function setupGlobalInvitesChannel() {
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        if (!state._invitesChannel) {
          state._invitesChannel = new BroadcastChannel('mastereng_global_invites');
          state._invitesChannel.onmessage = function () {
            updateInboxBadgeCount();
            const modal = document.getElementById('waInboxInvitesModal');
            if (modal && !modal.classList.contains('hidden') && modal.style.display !== 'none') {
              openInboxInvitesModal();
            }
          };
        }
      } catch (_) {}
    }
  }

  function updateInboxBadgeCount() {
    let count = 0;
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.INBOX_INVITES);
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          count = list.filter(i => i && i.status === 'pending').length;
        }
      }
    } catch (_) { count = 0; }

    if (typeof document !== 'undefined') {
      const badges = document.querySelectorAll('#inboxBadgeCount, #waInboxBadge, .inbox-badge, .wa-inbox-badge');
      badges.forEach(b => {
        b.textContent = count;
        if (count > 0) {
          b.classList.remove('hidden');
          b.style.display = 'inline-flex';
        } else {
          b.classList.add('hidden');
          b.style.display = 'none';
        }
      });
    }
    return count;
  }

  function sendGlobalAppInvite(payload) {
    if (!payload || typeof payload !== 'object') return null;
    const toIdOrName = String(payload.toIdOrName || '').trim();
    if (!toIdOrName) return null;

    // Bloquear si el destinatario es un bot demo prohibido (ej: Sofia, Alex, Emma)
    if (isBannedFakeBot({ name: toIdOrName, id: toIdOrName })) {
      console.warn('[SocialChat] Intento de invitar bot falso bloqueado:', toIdOrName);
      return null;
    }

    const inviteType = payload.type === 'dating_3d' ? 'dating_3d' : 'jest_duel';
    const partnerGender = payload.partnerGender || 'unspecified';
    const cleanTo = toIdOrName.toLowerCase();

    // 1. Verificar si existe la conversación en mastereng_social_contacts
    let contact = state.contacts.find(c => {
      if (isBannedFakeBot(c)) return false;
      const cId = String(c.id || '').toLowerCase();
      const cName = String(c.name || '').toLowerCase();
      const cUsername = String(c.username || '').toLowerCase();
      const cCode = String(c.friendCode || c.gameId || '').toLowerCase();
      return cId === cleanTo || cName === cleanTo || cUsername === cleanTo || cCode === cleanTo;
    });

    // 2. Si es la primera vez que se interactúa con ese amigo, crearlo automáticamente (sin bots falsos)
    if (!contact) {
      const isCode = toIdOrName.toUpperCase().startsWith('MENG-');
      const friendCode = isCode ? toIdOrName.toUpperCase() : ('MENG-' + Math.floor(1000 + Math.random() * 9000));
      const displayName = isCode ? `Compañero (${friendCode})` : toIdOrName;
      const contactId = 'friend_' + Date.now() + '_' + Math.floor(Math.random() * 1000);

      let avatar = '🧑‍🎓';
      if (partnerGender === 'female') avatar = '👩';
      else if (partnerGender === 'male') avatar = '👨';

      contact = {
        id: contactId,
        name: displayName,
        username: displayName.toLowerCase().replace(/\s+/g, '_'),
        email: '',
        friendCode: friendCode,
        gameId: friendCode,
        avatar: avatar,
        gender: partnerGender,
        personalRank: '🥈 Plata',
        cefr: 'B1 Intermediate',
        statusText: inviteType === 'dating_3d' ? 'Listo para practicar en el Bistro 3D' : 'Listo para duelo 1vs1 de Jest 3D',
        isOnline: true,
        lastSeen: 'En línea'
      };

      state.contacts.unshift(contact);

      const initialRole = inviteType === 'dating_3d' ? 'partner' : 'friends';
      state.bonds[contact.id] = {
        role: initialRole,
        roleConfirmed: true,
        pendingRole: null,
        theme: RELATIONSHIP_ROLES[initialRole] ? RELATIONSHIP_ROLES[initialRole].defaultTheme : 'classic',
        streakDays: 1,
        lastInteractionDate: getTodayIso(),
        coupleExp: 20,
        weeklyDatesCount: 0,
        weeklyGamesCount: 0,
        messagesToday: 0
      };
    }

    // 3. Crear la sala y el mensaje estructurado con botón interactivo ("✅ Aceptar Invitación e Ir Ahora")
    if (!Array.isArray(state.messages[contact.id])) {
      state.messages[contact.id] = [];
    }

    const roomCode = payload.roomCode || (inviteType === 'dating_3d' ? 'DATE-BISTRO-3D' : `JEST-${contact.friendCode || '101'}`);
    const inviteId = 'inv_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);

    let inviteTitle = '';
    let inviteText = '';

    if (inviteType === 'dating_3d') {
      inviteTitle = '🕯️ Cita Especial en el Bistro 3D';
      inviteText = `¡He reservado una mesa íntima para nosotros dos en el Bistro 3D de EnglishMexa-TutorIA! Practiquemos inglés juntos frente a frente. (Mesa: ${roomCode})`;
    } else {
      inviteTitle = '🃏 Duelo Oficial 1vs1 • Jest / Jarz 3D';
      inviteText = `¡Te desafío a una partida 1vs1 en la mesa 3D de Jest / Jarz! Adivina la palabra en tu frente haciendo preguntas en inglés. (Sala: ${roomCode})`;
    }

    const newMsg = {
      id: inviteId,
      sender: 'friend', // Como mensaje recibido para que el usuario pueda presionar el botón interactivo
      senderName: contact.name,
      text: inviteText,
      type: inviteType === 'dating_3d' ? 'date3d_invite' : 'jest_invite',
      roomCode: roomCode,
      inviteType: inviteType,
      contactId: contact.id,
      partnerGender: partnerGender,
      title: inviteTitle,
      timestamp: getCurrentTimeStr()
    };

    state.messages[contact.id].push(newMsg);
    saveSocialState(); // Guarda en STORAGE_KEYS.CONTACTS, STORAGE_KEYS.BONDS, STORAGE_KEYS.MESSAGES y mastereng_chat_messages

    // 4. Guardar la invitación en mastereng_inbox_invites
    const inboxItem = {
      id: inviteId,
      fromId: contact.id,
      fromName: contact.name,
      avatar: contact.avatar || '🧑‍🎓',
      friendCode: contact.friendCode || contact.gameId || '',
      type: inviteType,
      roomCode: roomCode,
      partnerGender: partnerGender,
      title: inviteTitle,
      description: inviteText,
      status: 'pending',
      createdAt: new Date().toISOString(),
      timeStr: getCurrentTimeStr()
    };

    let inboxList = [];
    try {
      const rawInbox = localStorage.getItem(STORAGE_KEYS.INBOX_INVITES);
      inboxList = rawInbox ? JSON.parse(rawInbox) : [];
      if (!Array.isArray(inboxList)) inboxList = [];
    } catch (_) { inboxList = []; }

    inboxList.unshift(inboxItem);
    try {
      localStorage.setItem(STORAGE_KEYS.INBOX_INVITES, JSON.stringify(inboxList));
    } catch (_) {}

    // 5. Emitir evento BroadcastChannel('mastereng_global_invites')
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel('mastereng_global_invites');
        bc.postMessage({ type: 'NEW_INVITE', invite: inboxItem });
        bc.close();
      }
    } catch (_) {}

    // 6. Actualizar contador de badge de bandeja de entrada
    updateInboxBadgeCount();

    if (state.activeContactId === contact.id) {
      renderCommunityHub();
      scrollToBottomMessages();
    }

    return inboxItem;
  }

  function openInboxInvitesModal() {
    let modal = document.getElementById('waInboxInvitesModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'waInboxInvitesModal';
      modal.className = 'wa-modal-backdrop';
      document.body.appendChild(modal);
    }
    modal.classList.remove('hidden');
    modal.style.display = 'flex';

    let invites = [];
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.INBOX_INVITES);
      invites = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(invites)) invites = [];
    } catch (_) { invites = []; }

    // Recopilar también propuestas de roles pendientes
    const pendingRoles = [];
    Object.keys(state.bonds).forEach(cId => {
      const b = state.bonds[cId];
      if (b && b.pendingRole) {
        const contact = state.contacts.find(c => c.id === cId);
        if (contact) {
          pendingRoles.push({
            id: 'role_' + cId,
            fromId: cId,
            fromName: contact.name,
            avatar: contact.avatar || '🧑‍🎓',
            friendCode: contact.friendCode || '',
            type: 'role_proposal',
            role: b.pendingRole,
            title: '🤝 Propuesta de Vínculo Conjunto',
            description: `Te ha propuesto elegir el rol: ${escapeHtml((RELATIONSHIP_ROLES[b.pendingRole] && RELATIONSHIP_ROLES[b.pendingRole].title) || b.pendingRole)}`,
            status: 'pending',
            timeStr: 'Pendiente'
          });
        }
      }
    });

    const allInvites = [...pendingRoles, ...invites];
    const pendingCount = allInvites.filter(i => i.status === 'pending').length;

    modal.innerHTML = `
      <div class="wa-modal-card" style="max-width: 600px; max-height: 85vh; overflow-y: auto;">
        <div class="flex items-center justify-between mb-3 border-b border-slate-800 pb-3">
          <div class="flex items-center gap-2">
            <span class="text-2xl">📥</span>
            <div>
              <h3 class="text-base font-black text-white leading-tight">Bandeja de Entrada e Invitaciones</h3>
              <p class="text-[11px] text-slate-400">Citas 3D, Duelos de Jest 1vs1 y Vínculos de Amigos</p>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <span class="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-400/30 text-[11px] font-black">
              ${pendingCount} pendientes
            </span>
            <button type="button" onclick="window.SocialChat.closeModals()" class="text-slate-400 hover:text-white text-lg font-bold cursor-pointer">✕</button>
          </div>
        </div>

        ${allInvites.length === 0 ? `
          <div class="p-8 text-center bg-slate-950/60 rounded-2xl border border-slate-800/80 my-2">
            <span class="text-4xl block mb-2">📭</span>
            <div class="text-sm font-black text-white mb-1">Tu bandeja está limpia</div>
            <p class="text-xs text-slate-400 max-w-sm mx-auto">
              Cuando tus amigos reales te inviten a una Cita 3D en el Bistro, a un Duelo de Jest 1vs1 o propongan un rol, aparecerán aquí.
            </p>
          </div>
        ` : `
          <div class="space-y-2.5 my-2">
            ${allInvites.map(inv => {
              const isPending = inv.status === 'pending';
              const isDate = inv.type === 'dating_3d';
              const isJest = inv.type === 'jest_duel';
              const isSoccer = inv.type === 'soccer_duel';
              const isRole = inv.type === 'role_proposal';

              let badgeBg = 'bg-slate-800 text-slate-300 border-slate-700';
              let badgeLabel = 'Invitación';
              if (isDate) {
                badgeBg = 'bg-rose-500/20 text-rose-300 border-rose-500/30';
                badgeLabel = '🕯️ Cita 3D Bistro';
              } else if (isJest) {
                badgeBg = 'bg-amber-500/20 text-amber-300 border-amber-500/30';
                badgeLabel = '🃏 Duelo Jest 3D';
              } else if (isSoccer) {
                badgeBg = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
                badgeLabel = '⚽ MasterGoal 3D';
              } else if (isRole) {
                badgeBg = 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
                badgeLabel = '🤝 Vínculo Conjunto';
              }

              return `
                <div class="p-3.5 rounded-2xl bg-slate-950/90 border ${isPending ? 'border-purple-500/40 shadow-lg shadow-purple-950/20' : 'border-slate-800 opacity-75'} transition">
                  <div class="flex items-center justify-between gap-2 mb-2">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <span class="text-2xl">${escapeHtml(inv.avatar || '🧑‍🎓')}</span>
                      <div class="min-w-0">
                        <div class="flex items-center gap-1.5 flex-wrap">
                          <span class="text-xs font-black text-white truncate">${escapeHtml(inv.fromName)}</span>
                          ${inv.friendCode ? `<span class="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-800 text-cyan-300 border border-slate-700">${escapeHtml(inv.friendCode)}</span>` : ''}
                        </div>
                        <span class="text-[10px] text-slate-400 block">${escapeHtml(inv.timeStr || '')}</span>
                      </div>
                    </div>
                    <span class="text-[10px] font-bold px-2 py-0.5 rounded-full border ${badgeBg}">
                      ${badgeLabel}
                    </span>
                  </div>

                  <div class="text-xs text-slate-200 mb-3 px-1 leading-relaxed">
                    ${escapeHtml(inv.description || inv.title || '')}
                  </div>

                  <div class="flex items-center gap-2 pt-2 border-t border-slate-800/80">
                    ${isPending ? `
                      ${isDate ? `
                        <button type="button"
                          onclick="window.SocialChat.accept3DDateFromInbox('${escapeHtml(inv.id)}', '${escapeHtml(inv.fromId)}', '${escapeHtml(inv.roomCode || '')}')"
                          class="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white text-xs font-black shadow-md cursor-pointer transition flex items-center justify-center gap-1.5 active:scale-95">
                          <span>✅ Aceptar Cita 3D</span>
                        </button>
                      ` : ''}
                      ${isJest ? `
                        <button type="button"
                          onclick="window.SocialChat.acceptJestDuelFromInbox('${escapeHtml(inv.id)}', '${escapeHtml(inv.fromId)}', '${escapeHtml(inv.fromName)}', '${escapeHtml(inv.roomCode || '')}')"
                          class="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-amber-600 to-yellow-600 hover:from-amber-500 hover:to-yellow-500 text-white text-xs font-black shadow-md cursor-pointer transition flex items-center justify-center gap-1.5 active:scale-95">
                          <span>⚔️ Aceptar Duelo 1vs1</span>
                        </button>
                      ` : ''}
                      ${isSoccer ? `
                        <button type="button"
                          onclick="window.SocialChat.acceptSoccerDuelFromInbox('${escapeHtml(inv.id)}', '${escapeHtml(inv.fromId)}', '${escapeHtml(inv.fromName)}', '${escapeHtml(inv.roomCode || '')}')"
                          class="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-black shadow-md cursor-pointer transition flex items-center justify-center gap-1.5 active:scale-95">
                          <span>⚽ Aceptar Partido 1v1</span>
                        </button>
                      ` : ''}
                      ${isRole ? `
                        <button type="button"
                          onclick="window.SocialChat.acceptJointRoleProposal('${escapeHtml(inv.fromId)}', '${escapeHtml(inv.id)}', '${escapeHtml(inv.role)}')"
                          class="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-black shadow-md cursor-pointer transition flex items-center justify-center gap-1.5 active:scale-95">
                          <span>🤝 Aceptar Rol en Conjunto</span>
                        </button>
                      ` : ''}
                    ` : `
                      <span class="text-xs text-emerald-400 font-extrabold flex items-center gap-1">
                        <span>✅ Invitación Aceptada</span>
                      </span>
                    `}

                    <button type="button"
                      onclick="window.SocialChat.dismissInboxInvite('${escapeHtml(inv.id)}')"
                      class="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white text-xs font-bold cursor-pointer transition"
                      title="Eliminar de la bandeja">
                      🗑️
                    </button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `}

        <div class="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between gap-2">
          ${invites.length > 0 ? `
            <button type="button" onclick="window.SocialChat.clearAllInboxInvites()"
              class="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-300 text-xs font-bold cursor-pointer transition">
              Vaciar Bandeja
            </button>
          ` : '<div></div>'}
          <button type="button" onclick="window.SocialChat.closeModals()"
            class="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-extrabold cursor-pointer transition">
            Cerrar
          </button>
        </div>
      </div>
    `;
  }

  function accept3DDateFromInbox(inviteId, contactId, roomCode = null) {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.INBOX_INVITES);
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          const inv = list.find(i => i.id === inviteId);
          if (inv) inv.status = 'accepted';
          localStorage.setItem(STORAGE_KEYS.INBOX_INVITES, JSON.stringify(list));
        }
      }
    } catch (_) {}

    updateInboxBadgeCount();
    closeModals();
    goTo3DDateNow(contactId, roomCode);
  }

  function acceptJestDuelFromInbox(inviteId, contactId, friendName, roomCode = null) {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.INBOX_INVITES);
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          const inv = list.find(i => i.id === inviteId);
          if (inv) inv.status = 'accepted';
          localStorage.setItem(STORAGE_KEYS.INBOX_INVITES, JSON.stringify(list));
        }
      }
    } catch (_) {}

    updateInboxBadgeCount();
    closeModals();
    acceptJestDuel(contactId, friendName, roomCode);
  }

  function acceptSoccerDuelFromInbox(inviteId, contactId, friendName, roomCode = null) {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.INBOX_INVITES);
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          const inv = list.find(i => i.id === inviteId);
          if (inv) inv.status = 'accepted';
          localStorage.setItem(STORAGE_KEYS.INBOX_INVITES, JSON.stringify(list));
        }
      }
    } catch (_) {}

    updateInboxBadgeCount();
    closeModals();
    if (typeof window.navigateTo === 'function') {
      window.navigateTo('soccer');
    }
    if (window.SoccerTactics3D && typeof window.SoccerTactics3D.startMatch === 'function') {
      window.SoccerTactics3D.ensureDOM();
      window.SoccerTactics3D.startMatch('friend_duel', {
        rivalName: friendName || 'Amigo',
        rivalCode: contactId || 'MENG-1024',
        roomCode: roomCode || 'GOAL-1024'
      });
    }
  }

  function dismissInboxInvite(inviteId) {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.INBOX_INVITES);
      if (raw) {
        let list = JSON.parse(raw);
        if (Array.isArray(list)) {
          list = list.filter(i => i.id !== inviteId);
          localStorage.setItem(STORAGE_KEYS.INBOX_INVITES, JSON.stringify(list));
        }
      }
    } catch (_) {}
    updateInboxBadgeCount();
    openInboxInvitesModal();
  }

  function clearAllInboxInvites() {
    try {
      localStorage.setItem(STORAGE_KEYS.INBOX_INVITES, JSON.stringify([]));
    } catch (_) {}
    updateInboxBadgeCount();
    openInboxInvitesModal();
  }

  function closeModals() {
    if (typeof document === 'undefined') return;
    [
      'waAddFriendModal',
      'waCreateGroupModal',
      'waRoleProposalModal',
      'waRanksGuideModal',
      'waInboxInvitesModal',
      'waReportModal',
      'waChatSettingsModal',
      'waContactProfileModal',
      'waGuidelinesModal',
      'waShareFriendLinkModal'
    ].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.classList.add('hidden');
        el.style.display = 'none';
      }
    });
  }

  // ============================================================================
  // 13.1 MODERACIÓN UGC GOOGLE PLAY (REPORTAR, BLOQUEAR, AJUSTES Y NORMAS)
  // ============================================================================
  function openContactProfileModal(contactId) {
    const contact = state.contacts.find(c => c.id === contactId);
    const modal = document.getElementById('waContactProfileModal');
    if (!contact || !modal) return;
    closeModals();
    const bond = state.bonds[contact.id] || {};
    const roleMeta = RELATIONSHIP_ROLES[bond.role] || RELATIONSHIP_ROLES.friends;
    modal.innerHTML = `
      <div class="wa-modal-card" style="max-width: 440px;">
        <div class="flex items-center justify-between mb-3">
          <h3 class="text-base font-black text-white flex items-center gap-2"><span>👤</span><span>Perfil de Contacto</span></h3>
          <button type="button" onclick="window.SocialChat.closeModals()" class="text-slate-400 hover:text-white text-lg font-bold cursor-pointer">✕</button>
        </div>
        <div class="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 flex items-center gap-3 mb-4">
          <div class="wa-avatar-circle" style="width:52px;height:52px;font-size:24px;"><span>${contact.avatar || '🧑‍🎓'}</span></div>
          <div class="min-w-0 flex-1">
            <div class="text-base font-black text-white truncate">${escapeHtml(contact.name)}</div>
            <div class="text-xs font-mono text-cyan-300 mt-0.5">${escapeHtml(contact.friendCode || contact.gameId || '')}</div>
            <div class="text-[11px] text-slate-300 mt-1">${escapeHtml(roleMeta.label)} • ${escapeHtml(contact.personalRank || '🥉 Bronce')} • 🔥 ${Number(bond.streakDays) || 0} días</div>
          </div>
        </div>
        <div class="space-y-2.5">
          <button type="button" onclick="window.SocialChat.openReportModal('${escapeJsStr(contact.id)}')"
            class="w-full py-2.5 px-4 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-amber-200 text-xs font-black cursor-pointer transition flex items-center justify-center gap-2">
            <span>🚩</span><span>Reportar usuario o mensajes</span>
          </button>
          <button type="button" onclick="window.SocialChat.confirmBlockContact('${escapeJsStr(contact.id)}')"
            class="w-full py-2.5 px-4 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-500/50 text-rose-200 text-xs font-black cursor-pointer transition flex items-center justify-center gap-2">
            <span>🚫</span><span>Bloquear usuario (Ocultar mensajes y búsquedas)</span>
          </button>
        </div>
      </div>
    `;
    modal.classList.remove('hidden');
    modal.style.display = 'flex';
  }

  function openReportModal(contactId, messageId = '', messageExcerpt = '') {
    const contact = state.contacts.find(c => c.id === contactId);
    const modal = document.getElementById('waReportModal');
    if (!contact || !modal) return;
    closeModals();
    modal.innerHTML = `
      <div class="wa-modal-card" style="max-width: 470px;">
        <div class="flex items-center justify-between mb-3">
          <h3 class="text-base font-black text-white flex items-center gap-2"><span>🚩</span><span>Reportar ${messageId ? 'Mensaje' : 'Usuario'}</span></h3>
          <button type="button" onclick="window.SocialChat.closeModals()" class="text-slate-400 hover:text-white text-lg font-bold cursor-pointer">✕</button>
        </div>
        <p class="text-xs text-slate-300 mb-3">
          Reportando a <b class="text-white">${escapeHtml(contact.name)}</b> (${escapeHtml(contact.friendCode || contact.gameId || '')}). Todos los reportes se registran con marca de tiempo para revisión de seguridad.
        </p>
        ${messageExcerpt ? `
          <div class="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 italic mb-3">
            "${escapeHtml(messageExcerpt)}"
          </div>
        ` : ''}
        <label class="block text-[11px] font-bold text-slate-300 mb-1">Motivo del reporte</label>
        <select id="waReportReasonSelect" class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-semibold mb-3">
          <option value="spam">Spam o publicidad no deseada</option>
          <option value="harassment">Acoso, intimidación o insultos</option>
          <option value="inappropriate">Contenido inapropiado o sexual</option>
          <option value="other">Otro motivo</option>
        </select>
        <label class="block text-[11px] font-bold text-slate-300 mb-1">Detalles adicionales (opcional)</label>
        <textarea id="waReportDetailsInput" rows="3" placeholder="Describe brevemente lo ocurrido..."
          class="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs mb-3"></textarea>
        <label class="flex items-center gap-2 text-xs text-slate-200 mb-4 cursor-pointer">
          <input type="checkbox" id="waReportAndBlockCheck" checked class="rounded border-slate-600" />
          <span>Bloquear también a este usuario inmediatamente</span>
        </label>
        <div class="flex items-center justify-end gap-2">
          <button type="button" onclick="window.SocialChat.closeModals()" class="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer">Cancelar</button>
          <button type="button" onclick="window.SocialChat.submitUserReport('${escapeJsStr(contact.id)}', '${escapeJsStr(messageId)}', '${escapeJsStr(messageExcerpt)}')"
            class="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black cursor-pointer transition">
            Enviar Reporte
          </button>
        </div>
      </div>
    `;
    modal.classList.remove('hidden');
    modal.style.display = 'flex';
  }

  async function submitUserReport(contactId, messageId = '', messageExcerpt = '') {
    const contact = state.contacts.find(c => c.id === contactId);
    if (!contact) return;
    const reasonEl = document.getElementById('waReportReasonSelect');
    const detailsEl = document.getElementById('waReportDetailsInput');
    const alsoBlockEl = document.getElementById('waReportAndBlockCheck');
    const reason = reasonEl ? reasonEl.value : 'other';
    const details = detailsEl ? detailsEl.value.trim() : '';
    const alsoBlock = alsoBlockEl ? alsoBlockEl.checked : false;
    const user = getCurrentSessionUser();

    const localEntry = {
      id: 'srep_local_' + Date.now(),
      reporterUsername: (user && user.username) || 'Usuario',
      reportedUsername: contact.username || contact.name,
      reportedGameId: contact.friendCode || contact.gameId || '',
      messageId: messageId || '',
      messageExcerpt: messageExcerpt || '',
      reason,
      details,
      createdAt: new Date().toISOString()
    };
    try {
      const existing = JSON.parse(localStorage.getItem(STORAGE_KEYS.LOCAL_REPORTS) || '[]');
      existing.unshift(localEntry);
      localStorage.setItem(STORAGE_KEYS.LOCAL_REPORTS, JSON.stringify(existing.slice(0, 50)));
    } catch (_) {}

    if (typeof fetch === 'function' && user && user.role !== 'guest' && user.token) {
      try {
        const url = (global.BackendSync && typeof global.BackendSync.resolveUrl === 'function')
          ? global.BackendSync.resolveUrl('/social/report')
          : '/api/social/report';
        const headers = (global.BackendSync && typeof global.BackendSync.getAuthHeaders === 'function')
          ? global.BackendSync.getAuthHeaders()
          : { 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` };
        await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({
            reportedUsername: contact.username || contact.name,
            reportedGameId: contact.friendCode || contact.gameId || '',
            messageId,
            messageExcerpt,
            reason,
            details
          })
        });
      } catch (_) {}
    }

    if (alsoBlock) {
      await blockContact(contact.id, true);
    } else {
      closeModals();
    }
    showSocialToast('✅ Reporte enviado al equipo de seguridad de EnglishMexa-TutorIA.');
  }

  function confirmBlockContact(contactId) {
    const contact = state.contacts.find(c => c.id === contactId);
    if (!contact) return;
    const modal = document.getElementById('waContactProfileModal');
    if (!modal) {
      blockContact(contactId);
      return;
    }
    closeModals();
    modal.innerHTML = `
      <div class="wa-modal-card" style="max-width: 420px;">
        <div class="flex items-center justify-between mb-3">
          <h3 class="text-base font-black text-white flex items-center gap-2"><span>🚫</span><span>Bloquear a ${escapeHtml(contact.name)}</span></h3>
          <button type="button" onclick="window.SocialChat.closeModals()" class="text-slate-400 hover:text-white text-lg font-bold cursor-pointer">✕</button>
        </div>
        <p class="text-xs text-slate-300 leading-relaxed mb-4">
          Sus mensajes se ocultarán inmediatamente, no podrá volver a escribirte ni aparecerá en tus búsquedas. Podrás desbloquearlo en cualquier momento desde <b>⚙️ Ajustes</b>.
        </p>
        <div class="flex items-center justify-end gap-2">
          <button type="button" onclick="window.SocialChat.closeModals()" class="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer">Cancelar</button>
          <button type="button" onclick="window.SocialChat.blockContact('${escapeJsStr(contact.id)}')"
            class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer transition">
            Confirmar Bloqueo
          </button>
        </div>
      </div>
    `;
    modal.classList.remove('hidden');
    modal.style.display = 'flex';
  }

  async function blockContact(contactId, silentToast = false) {
    const contact = state.contacts.find(c => c.id === contactId);
    if (!contact) return;

    const uname = contact.username || contact.name;
    const gcode = contact.friendCode || contact.gameId || '';
    if (!isUserBlocked(contact)) {
      state.blockedUsers.unshift({
        username: uname,
        displayName: contact.name,
        gameId: gcode,
        createdAt: new Date().toISOString()
      });
      saveBlockedUsersLocal();
    }

    if (state.activeContactId === contact.id) {
      state.activeContactId = null;
      state.mobileShowChatPane = false;
    }

    const user = getCurrentSessionUser();
    if (typeof fetch === 'function' && user && user.role !== 'guest' && user.token) {
      try {
        const url = (global.BackendSync && typeof global.BackendSync.resolveUrl === 'function')
          ? global.BackendSync.resolveUrl('/social/block')
          : '/api/social/block';
        const headers = (global.BackendSync && typeof global.BackendSync.getAuthHeaders === 'function')
          ? global.BackendSync.getAuthHeaders()
          : { 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` };
        await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({ targetUsername: uname, targetGameId: gcode })
        });
      } catch (_) {}
    }

    closeModals();
    renderCommunityHub();
    if (!silentToast) {
      showSocialToast(`🚫 ${contact.name} ha sido bloqueado y sus mensajes fueron ocultados.`);
    }
  }

  async function unblockUser(targetIdentifier) {
    const clean = String(targetIdentifier || '').trim().toLowerCase();
    if (!clean) return;

    state.blockedUsers = (state.blockedUsers || []).filter(b => {
      const bn = String(b.username || b.blocked_username || '').trim().toLowerCase();
      const bc = String(b.gameId || b.blocked_game_id || '').trim().toLowerCase();
      return bn !== clean && bc !== clean;
    });
    saveBlockedUsersLocal();

    const user = getCurrentSessionUser();
    if (typeof fetch === 'function' && user && user.role !== 'guest' && user.token) {
      try {
        const url = (global.BackendSync && typeof global.BackendSync.resolveUrl === 'function')
          ? global.BackendSync.resolveUrl(`/social/block/${encodeURIComponent(targetIdentifier)}`)
          : `/api/social/block/${encodeURIComponent(targetIdentifier)}`;
        const headers = (global.BackendSync && typeof global.BackendSync.getAuthHeaders === 'function')
          ? global.BackendSync.getAuthHeaders()
          : { Authorization: `Bearer ${user.token}` };
        await fetch(url, { method: 'DELETE', headers });
      } catch (_) {}
    }

    openChatSettingsModal();
    renderCommunityHub();
    showSocialToast(`🔓 Usuario ${targetIdentifier} desbloqueado.`);
  }

  function openChatSettingsModal() {
    loadBlockedUsersLocal();
    if (typeof document === 'undefined') return;
    const modal = document.getElementById('waChatSettingsModal');
    if (!modal) return;
    closeModals();
    const blockedList = state.blockedUsers || [];
    modal.innerHTML = `
      <div class="wa-modal-card" style="max-width: 480px;">
        <div class="flex items-center justify-between mb-3">
          <h3 class="text-base font-black text-white flex items-center gap-2"><span>⚙️</span><span>Ajustes de Seguridad y Chat</span></h3>
          <button type="button" onclick="window.SocialChat.closeModals()" class="text-slate-400 hover:text-white text-lg font-bold cursor-pointer">✕</button>
        </div>

        <div class="mb-4">
          <div class="text-xs font-extrabold text-slate-200 mb-2">🚫 Usuarios Bloqueados (${blockedList.length})</div>
          ${blockedList.length === 0 ? `
            <div class="p-3 rounded-xl bg-slate-900/80 border border-slate-800 text-xs text-slate-400 text-center">
              No tienes usuarios bloqueados en este momento.
            </div>
          ` : `
            <div class="space-y-2 max-h-56 overflow-y-auto pr-1">
              ${blockedList.map(b => {
                const uname = b.username || b.blocked_username || b.displayName || 'Usuario';
                const gcode = b.gameId || b.blocked_game_id || '';
                return `
                  <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                    <div class="min-w-0">
                      <div class="text-xs font-extrabold text-white truncate">${escapeHtml(b.displayName || uname)}</div>
                      ${gcode ? `<div class="text-[10px] font-mono text-slate-400">${escapeHtml(gcode)}</div>` : ''}
                    </div>
                    <button type="button" onclick="window.SocialChat.unblockUser('${escapeJsStr(uname)}')"
                      class="px-3 py-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/45 border border-emerald-500/40 text-emerald-300 text-[11px] font-black cursor-pointer transition">
                      🔓 Desbloquear
                    </button>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </div>

        <div class="pt-3 border-t border-slate-800 flex items-center justify-between gap-2">
          <button type="button" onclick="window.SocialChat.openCommunityGuidelinesModal()"
            class="px-3 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/40 text-cyan-200 text-xs font-bold cursor-pointer transition">
            🛡️ Ver Normas de Convivencia
          </button>
          <button type="button" onclick="window.SocialChat.closeModals()"
            class="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-extrabold cursor-pointer">
            Cerrar
          </button>
        </div>
      </div>
    `;
    modal.classList.remove('hidden');
    modal.style.display = 'flex';
  }

  function openCommunityGuidelinesModal() {
    const modal = document.getElementById('waGuidelinesModal');
    if (!modal) return;
    closeModals();
    modal.innerHTML = `
      <div class="wa-modal-card" style="max-width: 460px;">
        <div class="flex items-center gap-2.5 mb-3">
          <span class="text-2xl">🛡️</span>
          <div>
            <h3 class="text-base font-black text-white">Normas de Convivencia del Hub Social</h3>
            <p class="text-[11px] text-cyan-300 font-semibold">Comunidad segura para practicar inglés en EnglishMexa-TutorIA</p>
          </div>
        </div>
        <ul class="space-y-2 text-xs text-slate-200 bg-slate-900/90 border border-slate-800 rounded-xl p-3.5 mb-4">
          <li>🤝 <b>Respeto siempre:</b> Trata con amabilidad a tus compañeros, amigos y pareja de estudio.</li>
          <li>🚫 <b>Cero spam ni acoso:</b> No envíes publicidad, enlaces sospechosos ni lenguaje ofensivo o inapropiado.</li>
          <li>🚩 <b>Reporta y bloquea:</b> Usa el botón <b>🚩 Reportar</b> o <b>🚫 Bloquear</b> en cualquier chat si alguien incumple estas normas.</li>
        </ul>
        <button type="button" onclick="window.SocialChat.acceptCommunityGuidelines()"
          class="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white text-xs font-black shadow-lg cursor-pointer transition">
          ✅ Aceptar Normas y Continuar
        </button>
      </div>
    `;
    modal.classList.remove('hidden');
    modal.style.display = 'flex';
  }

  function acceptCommunityGuidelines() {
    try {
      localStorage.setItem(getGuidelinesStorageKey(), '1');
    } catch (_) {}
    closeModals();
    showSocialToast('🛡️ ¡Bienvenido al Hub Social de EnglishMexa-TutorIA!');
  }

  // ============================================================================
  // 13.2 ENLACE DE AMISTAD COMPARTIBLE EN REDES SOCIALES (CON CONTROL PRIVADO)
  // ============================================================================
  const SHARE_LINK_BASE_URL = 'https://english-app-frontend-3j9w.onrender.com';
  const PENDING_INVITE_STORAGE_KEY = 'em_pending_friend_invite_token';
  const shareInviteState = {
    enabled: true,
    token: '',
    inviteUrl: '',
    loading: false,
    loadedOnce: false
  };

  function getShareInviteStorageKey() {
    const user = getCurrentSessionUser();
    const idPart = (user && (user.email || user.username || user.gameId)) ? String(user.email || user.username || user.gameId).toLowerCase() : 'default';
    return 'em_friend_invite_cfg_' + idPart;
  }

  function loadShareInviteLocalFallback() {
    try {
      const raw = localStorage.getItem(getShareInviteStorageKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.token === 'string' && parsed.token.length >= 8) {
          shareInviteState.enabled = parsed.enabled !== false;
          shareInviteState.token = parsed.token;
          shareInviteState.inviteUrl = parsed.inviteUrl || `${SHARE_LINK_BASE_URL}/?addFriend=${encodeURIComponent(parsed.token)}`;
          return;
        }
      }
    } catch (_) {}
    const code = ensureUserUniqueGameId() || 'MENG1000';
    const cleanSeed = code.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    const randomPart = Math.random().toString(36).slice(2, 10);
    const localToken = (cleanSeed + randomPart).slice(0, 20);
    shareInviteState.enabled = true;
    shareInviteState.token = localToken;
    shareInviteState.inviteUrl = `${SHARE_LINK_BASE_URL}/?addFriend=${encodeURIComponent(localToken)}`;
    saveShareInviteLocalFallback();
  }

  function saveShareInviteLocalFallback() {
    try {
      localStorage.setItem(getShareInviteStorageKey(), JSON.stringify({
        enabled: Boolean(shareInviteState.enabled),
        token: shareInviteState.token,
        inviteUrl: shareInviteState.inviteUrl
      }));
    } catch (_) {}
  }

  function resolveSocialApiUrl(pathSuffix) {
    if (global.BackendSync && typeof global.BackendSync.resolveUrl === 'function') {
      return global.BackendSync.resolveUrl(pathSuffix);
    }
    const clean = pathSuffix.startsWith('/') ? pathSuffix : `/${pathSuffix}`;
    return `/api${clean}`;
  }

  function buildSocialAuthHeaders(includeJson = true) {
    const user = getCurrentSessionUser();
    const base = (global.BackendSync && typeof global.BackendSync.getAuthHeaders === 'function')
      ? global.BackendSync.getAuthHeaders()
      : ((user && user.token) ? { Authorization: `Bearer ${user.token}` } : {});
    return includeJson ? { 'Content-Type': 'application/json', ...base } : { ...base };
  }

  async function fetchShareInviteFromServer() {
    const user = getCurrentSessionUser();
    if (typeof fetch !== 'function' || !user || user.role === 'guest') {
      loadShareInviteLocalFallback();
      return;
    }
    try {
      const res = await fetch(resolveSocialApiUrl('/social/invite-link'), {
        method: 'GET',
        headers: buildSocialAuthHeaders(false)
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.success && data.token) {
          shareInviteState.enabled = Boolean(data.enabled);
          shareInviteState.token = String(data.token);
          shareInviteState.inviteUrl = String(data.inviteUrl || `${SHARE_LINK_BASE_URL}/?addFriend=${encodeURIComponent(data.token)}`);
          shareInviteState.loadedOnce = true;
          saveShareInviteLocalFallback();
          return;
        }
      }
    } catch (_) {}
    if (!shareInviteState.token) {
      loadShareInviteLocalFallback();
    }
  }

  function renderShareFriendLinkModalBody() {
    const modal = document.getElementById('waShareFriendLinkModal');
    if (!modal) return;
    const enabled = Boolean(shareInviteState.enabled);
    const inviteUrl = shareInviteState.inviteUrl || `${SHARE_LINK_BASE_URL}/?addFriend=${encodeURIComponent(shareInviteState.token || '')}`;
    const loading = Boolean(shareInviteState.loading);
    const disabledBtnCls = enabled ? 'cursor-pointer opacity-100 hover:brightness-110' : 'opacity-40 cursor-not-allowed pointer-events-none';

    modal.innerHTML = `
      <div class="wa-modal-card" style="max-width: 490px;">
        <div class="flex items-center justify-between gap-2 mb-3">
          <div class="flex items-center gap-2.5">
            <span class="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center text-lg">🔗</span>
            <div>
              <h3 class="text-base font-black text-white leading-tight">Compartir enlace de amistad</h3>
              <p class="text-[11px] text-slate-400">Quien abra este enlace podrá agregarte directamente como amigo.</p>
            </div>
          </div>
          <button type="button" onclick="window.SocialChat.closeModals()" class="text-slate-400 hover:text-white text-lg font-bold cursor-pointer px-1">✕</button>
        </div>

        <!-- Interruptor Habilitar / Deshabilitar enlace -->
        <div class="p-3.5 rounded-2xl border ${enabled ? 'bg-emerald-500/10 border-emerald-400/35' : 'bg-rose-500/10 border-rose-400/35'} mb-3.5 transition">
          <div class="flex items-center justify-between gap-3">
            <div>
              <div class="flex items-center gap-2">
                <span class="inline-block w-2.5 h-2.5 rounded-full ${enabled ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-rose-400'}"></span>
                <span class="text-xs font-black ${enabled ? 'text-emerald-200' : 'text-rose-200'}">
                  ${enabled ? 'Enlace habilitado (activo)' : 'Enlace deshabilitado (bloqueado)'}
                </span>
              </div>
              <p class="text-[11px] text-slate-300 mt-1 leading-relaxed">
                ${enabled
                  ? 'Cualquier persona con tu enlace puede enviarte y aceptarte como amigo al instante. Desactívalo cuando ya no quieras recibir nuevos amigos.'
                  : 'Tu enlace está apagado. Aunque alguien lo comparta o reenvíe, nadie podrá agregarte hasta que lo vuelvas a habilitar.'}
              </p>
            </div>
            <button type="button"
              ${loading ? 'disabled' : ''}
              onclick="window.SocialChat.toggleShareFriendLink(${enabled ? 'false' : 'true'})"
              aria-pressed="${enabled ? 'true' : 'false'}"
              aria-label="${enabled ? 'Deshabilitar enlace de amistad' : 'Habilitar enlace de amistad'}"
              class="shrink-0 relative inline-flex items-center w-14 h-8 rounded-full transition-colors cursor-pointer border ${enabled ? 'bg-emerald-500 border-emerald-300/60' : 'bg-slate-700 border-slate-500'}">
              <span class="inline-block w-6 h-6 rounded-full bg-white shadow-md transform transition-transform ${enabled ? 'translate-x-7' : 'translate-x-1'}"></span>
            </button>
          </div>
        </div>

        <!-- Campo de enlace + Copiar / Renovar -->
        <div class="mb-3.5">
          <label class="block text-[11px] font-bold text-slate-300 mb-1.5">Tu enlace personal de invitación</label>
          <div class="flex items-center gap-2">
            <input id="waShareFriendLinkInput" type="text" readonly
              value="${escapeHtml(inviteUrl)}"
              class="flex-1 px-3 py-2 rounded-xl bg-slate-950 border ${enabled ? 'border-cyan-500/40 text-cyan-200' : 'border-slate-700 text-slate-500 line-through'} text-xs font-mono outline-none select-all" />
            <button type="button"
              onclick="window.SocialChat.copyShareFriendLink()"
              class="shrink-0 px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black transition ${disabledBtnCls}">
              📋 Copiar
            </button>
          </div>
          <div class="flex items-center justify-between gap-2 mt-2">
            <span class="text-[10px] text-slate-400">¿Alguien reenvió tu link? Puedes generar uno nuevo para anular el anterior.</span>
            <button type="button"
              ${loading ? 'disabled' : ''}
              onclick="window.SocialChat.regenerateShareFriendLink()"
              class="shrink-0 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-amber-300 text-[11px] font-bold cursor-pointer transition">
              🔄 Nuevo enlace
            </button>
          </div>
        </div>

        <!-- Botones de Redes Sociales -->
        <div class="mb-4">
          <div class="text-[11px] font-bold text-slate-300 mb-2">Compartir directamente en tus redes sociales</div>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <button type="button" onclick="window.SocialChat.shareFriendLinkToNetwork('whatsapp')"
              class="py-2.5 px-3 rounded-xl bg-emerald-600 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow transition ${disabledBtnCls}">
              <span>💬</span><span>WhatsApp</span>
            </button>
            <button type="button" onclick="window.SocialChat.shareFriendLinkToNetwork('facebook')"
              class="py-2.5 px-3 rounded-xl bg-blue-600 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow transition ${disabledBtnCls}">
              <span>📘</span><span>Facebook</span>
            </button>
            <button type="button" onclick="window.SocialChat.shareFriendLinkToNetwork('twitter')"
              class="py-2.5 px-3 rounded-xl bg-slate-800 border border-slate-600 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow transition ${disabledBtnCls}">
              <span>𝕏</span><span>X / Twitter</span>
            </button>
            <button type="button" onclick="window.SocialChat.shareFriendLinkToNetwork('telegram')"
              class="py-2.5 px-3 rounded-xl bg-sky-600 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow transition ${disabledBtnCls}">
              <span>✈️</span><span>Telegram</span>
            </button>
            <button type="button" onclick="window.SocialChat.shareFriendLinkToNetwork('native')"
              class="col-span-2 py-2.5 px-3 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow transition ${disabledBtnCls}">
              <span>📲</span><span>Compartir en otra app / Instagram / Messenger</span>
            </button>
          </div>
        </div>

        <div class="pt-3 border-t border-slate-800 flex items-center justify-end">
          <button type="button" onclick="window.SocialChat.closeModals()"
            class="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-extrabold cursor-pointer">
            Cerrar
          </button>
        </div>
      </div>
    `;
  }

  async function openShareFriendLinkModal() {
    if (typeof document === 'undefined') return;
    const modal = document.getElementById('waShareFriendLinkModal');
    if (!modal) return;
    closeModals();
    loadShareInviteLocalFallback();
    shareInviteState.loading = true;
    renderShareFriendLinkModalBody();
    modal.classList.remove('hidden');
    modal.style.display = 'flex';

    await fetchShareInviteFromServer();
    shareInviteState.loading = false;
    renderShareFriendLinkModalBody();
  }

  async function toggleShareFriendLink(nextEnabled) {
    const targetEnabled = Boolean(nextEnabled);
    shareInviteState.loading = true;
    shareInviteState.enabled = targetEnabled;
    saveShareInviteLocalFallback();
    renderShareFriendLinkModalBody();

    const user = getCurrentSessionUser();
    if (typeof fetch === 'function' && user && user.role !== 'guest') {
      try {
        const res = await fetch(resolveSocialApiUrl('/social/invite-link/toggle'), {
          method: 'POST',
          headers: buildSocialAuthHeaders(true),
          body: JSON.stringify({ enabled: targetEnabled })
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.success) {
            shareInviteState.enabled = Boolean(data.enabled);
            if (data.token) shareInviteState.token = String(data.token);
            if (data.inviteUrl) shareInviteState.inviteUrl = String(data.inviteUrl);
            saveShareInviteLocalFallback();
          }
        }
      } catch (_) {}
    }

    shareInviteState.loading = false;
    renderShareFriendLinkModalBody();
    showSocialToast(shareInviteState.enabled
      ? '🔓 Enlace de amistad habilitado. Ya puedes compartirlo.'
      : '🔒 Enlace de amistad deshabilitado. Nadie podrá agregarte con él.');
  }

  async function regenerateShareFriendLink() {
    shareInviteState.loading = true;
    renderShareFriendLinkModalBody();

    let updatedFromServer = false;
    const user = getCurrentSessionUser();
    if (typeof fetch === 'function' && user && user.role !== 'guest') {
      try {
        const res = await fetch(resolveSocialApiUrl('/social/invite-link/toggle'), {
          method: 'POST',
          headers: buildSocialAuthHeaders(true),
          body: JSON.stringify({ regenerate: true, enabled: shareInviteState.enabled })
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.success && data.token) {
            shareInviteState.enabled = Boolean(data.enabled);
            shareInviteState.token = String(data.token);
            shareInviteState.inviteUrl = String(data.inviteUrl || `${SHARE_LINK_BASE_URL}/?addFriend=${encodeURIComponent(data.token)}`);
            updatedFromServer = true;
          }
        }
      } catch (_) {}
    }

    if (!updatedFromServer) {
      const freshToken = 'mx' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
      shareInviteState.token = freshToken;
      shareInviteState.inviteUrl = `${SHARE_LINK_BASE_URL}/?addFriend=${encodeURIComponent(freshToken)}`;
    }
    saveShareInviteLocalFallback();
    shareInviteState.loading = false;
    renderShareFriendLinkModalBody();
    showSocialToast('🔄 Nuevo enlace creado. El enlace anterior quedó desactivado.');
  }

  function copyShareFriendLink() {
    if (!shareInviteState.enabled) {
      showSocialToast('🔒 Primero habilita tu enlace de amistad para poder compartirlo.');
      return;
    }
    const url = shareInviteState.inviteUrl;
    if (!url) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(() => {
        showSocialToast('📋 ¡Enlace de amistad copiado! Compártelo con quien quieras.');
      }).catch(() => {
        const inp = document.getElementById('waShareFriendLinkInput');
        if (inp) { inp.select(); document.execCommand('copy'); }
        showSocialToast('📋 ¡Enlace de amistad copiado!');
      });
    } else {
      const inp = document.getElementById('waShareFriendLinkInput');
      if (inp) { inp.select(); try { document.execCommand('copy'); } catch (_) {} }
      showSocialToast('📋 ¡Enlace de amistad copiado!');
    }
  }

  async function shareFriendLinkToNetwork(network) {
    if (!shareInviteState.enabled) {
      showSocialToast('🔒 Habilita primero tu enlace de amistad para compartirlo.');
      return;
    }
    const url = shareInviteState.inviteUrl;
    if (!url) return;
    const user = getCurrentSessionUser();
    const myName = (user && user.username) ? user.username : 'un amigo';
    const shareText = `¡Agrégame como amigo en EnglishMexa-TutorIA! Practiquemos inglés juntos (${myName}):`;
    const fullText = `${shareText} ${url}`;

    if (network === 'native') {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({
            title: 'Agrégame en EnglishMexa-TutorIA',
            text: shareText,
            url: url
          });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      copyShareFriendLink();
      return;
    }

    let targetUrl = '';
    if (network === 'whatsapp') {
      targetUrl = `https://wa.me/?text=${encodeURIComponent(fullText)}`;
    } else if (network === 'facebook') {
      targetUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}&quote=${encodeURIComponent(shareText)}`;
    } else if (network === 'twitter') {
      targetUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(url)}`;
    } else if (network === 'telegram') {
      targetUrl = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(shareText)}`;
    }

    if (targetUrl && typeof window !== 'undefined') {
      const win = window.open(targetUrl, '_blank', 'noopener,noreferrer');
      if (!win) {
        copyShareFriendLink();
      }
    }
  }

  function captureFriendInviteFromUrl() {
    if (typeof window === 'undefined' || !window.location) return null;
    try {
      const params = new URLSearchParams(window.location.search || '');
      let token = String(params.get('addFriend') || '').trim();
      if (!token && window.location.hash && window.location.hash.includes('addFriend=')) {
        const hashParams = new URLSearchParams(window.location.hash.split('?')[1] || '');
        token = String(hashParams.get('addFriend') || '').trim();
      }
      if (/^[a-zA-Z0-9_-]{8,64}$/.test(token)) {
        try { sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, token); } catch (_) {}
        params.delete('addFriend');
        const nextSearch = params.toString();
        const cleanUrl = window.location.pathname + (nextSearch ? `?${nextSearch}` : '') + (window.location.hash || '');
        if (window.history && typeof window.history.replaceState === 'function') {
          window.history.replaceState({}, document.title, cleanUrl);
        }
        return token;
      }
    } catch (_) {}
    return null;
  }

  function dismissPendingFriendInviteOverlay() {
    if (typeof document === 'undefined') return;
    const el = document.getElementById('waAcceptFriendInviteOverlay');
    if (el) el.remove();
    try { sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY); } catch (_) {}
  }

  function showIncomingFriendInviteOverlay(token, hostUser) {
    if (typeof document === 'undefined' || !document.body) return;
    const existing = document.getElementById('waAcceptFriendInviteOverlay');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'waAcceptFriendInviteOverlay';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:100050;background:rgba(2,6,23,0.82);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:16px;';
    overlay.innerHTML = `
      <div style="width:100%;max-width:420px;background:#0f172a;border:1px solid rgba(56,189,248,0.45);border-radius:22px;padding:22px;box-shadow:0 24px 60px rgba(0,0,0,0.75);color:#f8fafc;text-align:center;">
        <div style="width:60px;height:60px;margin:0 auto 12px;border-radius:18px;background:linear-gradient(135deg,#06b6d4,#2563eb);display:flex;align-items:center;justify-content:center;font-size:28px;">🤝</div>
        <h3 style="font-size:18px;font-weight:900;margin:0 0 6px;">Invitación de Amistad</h3>
        <p style="font-size:12px;color:#94a3b8;margin:0 0 14px;line-height:1.5;">
          <b style="color:#ffffff;">${escapeHtml(hostUser.username)}</b> compartió su enlace para agregarte directamente en EnglishMexa-TutorIA.
        </p>
        <div style="padding:12px;border-radius:14px;background:rgba(15,23,42,0.9);border:1px solid rgba(148,163,184,0.22);margin-bottom:16px;display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;">
          <span style="font-family:monospace;font-size:12px;font-weight:800;color:#67e8f9;background:rgba(6,182,212,0.16);padding:4px 10px;border-radius:8px;">${escapeHtml(hostUser.gameId || 'MENG')}</span>
          <span style="font-size:12px;font-weight:800;color:#fcd34d;background:rgba(245,158,11,0.16);padding:4px 10px;border-radius:8px;">🏅 ${escapeHtml(hostUser.rank || 'Bronce')}</span>
        </div>
        <div style="display:flex;gap:10px;justify-content:center;">
          <button type="button" id="waDeclineIncomingInviteBtn"
            style="flex:1;padding:11px 14px;border-radius:12px;border:1px solid rgba(148,163,184,0.3);background:#1e293b;color:#cbd5e1;font-size:12px;font-weight:800;cursor:pointer;">
            Ahora no
          </button>
          <button type="button" id="waAcceptIncomingInviteBtn"
            style="flex:1.4;padding:11px 14px;border-radius:12px;border:none;background:linear-gradient(135deg,#10b981,#06b6d4);color:#ffffff;font-size:12px;font-weight:900;cursor:pointer;box-shadow:0 8px 20px rgba(16,185,129,0.35);">
            ✅ Agregar como amigo
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    const declineBtn = document.getElementById('waDeclineIncomingInviteBtn');
    const acceptBtn = document.getElementById('waAcceptIncomingInviteBtn');
    if (declineBtn) declineBtn.onclick = dismissPendingFriendInviteOverlay;
    if (acceptBtn) acceptBtn.onclick = () => acceptPendingFriendInvite(token);
  }

  async function acceptPendingFriendInvite(token) {
    const cleanToken = String(token || '').trim();
    if (!/^[a-zA-Z0-9_-]{8,64}$/.test(cleanToken)) {
      dismissPendingFriendInviteOverlay();
      return;
    }
    const acceptBtn = document.getElementById('waAcceptIncomingInviteBtn');
    if (acceptBtn) {
      acceptBtn.disabled = true;
      acceptBtn.textContent = 'Conectando...';
    }
    try {
      const res = await fetch(resolveSocialApiUrl('/social/invite-link/accept'), {
        method: 'POST',
        headers: buildSocialAuthHeaders(true),
        body: JSON.stringify({ token: cleanToken })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.friend) {
        dismissPendingFriendInviteOverlay();
        showSocialToast(data.error || '🔒 No se pudo aceptar este enlace de amistad.');
        return;
      }
      dismissPendingFriendInviteOverlay();
      if (typeof openCommunityHubView === 'function') {
        openCommunityHubView();
      }
      addRealUserAndChat(
        data.friend.username,
        '',
        data.friend.gameId || '',
        data.friend.rank || 'Bronce'
      );
      showSocialToast(`🎉 ¡${data.friend.username} ahora es tu amigo!`);
    } catch (_) {
      dismissPendingFriendInviteOverlay();
      showSocialToast('⚠️ No se pudo conectar con el servidor para agregar a tu amigo.');
    }
  }

  let _checkingInvitePromise = false;
  async function checkPendingFriendInviteLink() {
    captureFriendInviteFromUrl();
    if (_checkingInvitePromise) return;
    let token = '';
    try { token = String(sessionStorage.getItem(PENDING_INVITE_STORAGE_KEY) || '').trim(); } catch (_) {}
    if (!/^[a-zA-Z0-9_-]{8,64}$/.test(token)) return;

    const user = getCurrentSessionUser();
    if (!user || user.role === 'guest') {
      showSocialToast('🔐 Inicia sesión con tu cuenta para aceptar la invitación de amistad.');
      return;
    }

    _checkingInvitePromise = true;
    try {
      const res = await fetch(resolveSocialApiUrl(`/social/invite-link/resolve/${encodeURIComponent(token)}`), {
        method: 'GET',
        headers: buildSocialAuthHeaders(false)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.user) {
        try { sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY); } catch (_) {}
        showSocialToast(data.error || '🔒 Este enlace de amistad está deshabilitado o ya no existe.');
        return;
      }
      if (user.username && data.user.username && user.username.toLowerCase() === data.user.username.toLowerCase()) {
        try { sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY); } catch (_) {}
        showSocialToast('ℹ️ Abriste tu propio enlace de amistad.');
        return;
      }
      showIncomingFriendInviteOverlay(token, data.user);
    } catch (_) {
      // Conservar token pendiente si hubo fallo temporal de red
    } finally {
      _checkingInvitePromise = false;
    }
  }

  function returnToHub() {
    if (document.body && document.body.classList) {
      document.body.classList.remove('view-community-active', 'in-immersive-portal');
    }
    const viewEl = document.getElementById('view-community');
    if (viewEl) {
      viewEl.classList.add('hidden');
      viewEl.style.setProperty('display', 'none', 'important');
      viewEl.style.setProperty('visibility', 'hidden', 'important');
      viewEl.style.setProperty('pointer-events', 'none', 'important');
    }
    if (typeof global.goToHomePortals === 'function') {
      global.goToHomePortals();
    } else if (typeof global.showMainMenu === 'function') {
      global.showMainMenu();
    } else if (typeof global.navigateTo === 'function') {
      global.navigateTo('view-home');
    } else if (typeof global.showView === 'function') {
      global.showView('view-home');
    }
  }

  function scrollToBottomMessages() {
    if (typeof document === 'undefined' || !document.body) return;
    setTimeout(() => {
      const container = document.getElementById('waMessagesContainer');
      if (container) {
        container.scrollTop = container.scrollHeight;
      }
    }, 30);
  }

  function showSocialToast(message) {
    if (typeof global.showToast === 'function') {
      try { global.showToast(message); return; } catch (e) {}
    }
    if (typeof document === 'undefined' || !document.body) return;
    let toast = document.getElementById('waSocialFloatingToast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'waSocialFloatingToast';
      toast.style.cssText = 'position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%); z-index: 100020; background: rgba(15, 23, 42, 0.96); color: #fff; border: 1px solid rgba(56, 189, 248, 0.5); padding: 10px 18px; border-radius: 9999px; font-size: 12px; font-weight: 800; box-shadow: 0 10px 30px rgba(0,0,0,0.6); pointer-events: none; transition: opacity 0.25s ease;';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.style.opacity = '1';
    clearTimeout(toast._hideTimer);
    toast._hideTimer = setTimeout(() => {
      toast.style.opacity = '0';
    }, 3200);
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeJsStr(str) {
    if (!str) return '';
    return String(str)
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'")
      .replace(/"/g, '\\"')
      .replace(/\n/g, ' ');
  }

  // ============================================================================
  // 14. AUTO-INICIALIZACIÓN Y EXPORTACIÓN GLOBAL
  // ============================================================================
  function initSocialChat() {
    loadSocialState();
    updateInboxBadgeCount();
    setupGlobalInvitesChannel();
    captureFriendInviteFromUrl();
    if (typeof document !== 'undefined') {
      const existingView = document.getElementById('view-community');
      if (existingView) {
        existingView.classList.add('hidden');
        existingView.style.setProperty('display', 'none', 'important');
        existingView.style.setProperty('visibility', 'hidden', 'important');
        existingView.style.setProperty('pointer-events', 'none', 'important');
      }
      if (document.body && document.body.classList) {
        document.body.classList.remove('view-community-active');
      }
    }
    setTimeout(() => {
      checkPendingFriendInviteLink();
    }, 900);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initSocialChat);
    } else {
      setTimeout(initSocialChat, 0);
    }
  }

  const SocialChatAPI = {
    initSocialChat,
    purgeDemoBots: purgeFakeBotsFromState,
    openCommunityHubView,
    renderCommunityHub,
    ensureUserUniqueGameId,
    copyMyUniqueId,
    selectContact,
    backToSidebarMobile,
    selectTab,
    handleSearch,
    openRoleProposalModal,
    confirmSendRoleProposal,
    sendJointRoleProposal,
    acceptJointRoleProposal,
    changeRelationshipRole,
    changeChatTheme,
    openRanksGuideModal,
    toggleMissionsDrawer,
    sendMessageFromInput,
    toggleTranslateReceived,
    toggleSingleTranslation,
    toggleVoiceDictation,
    speakMessage,
    sendJestInvite,
    acceptJestDuel,
    send3DDateInvite,
    goTo3DDateNow,
    openAddFriendModal,
    filterFriendSearchResults,
    updateRolePreviewDesc,
    addRealUserAndChat,
    confirmAddFriend,
    openCreateGroupModal,
    confirmCreateGroup,
    closeModals,
    returnToHub,
    calculateBondRank,
    registerRelationshipGamePlayed,
    discoverRegisteredUsers,
    sendGlobalAppInvite,
    openInboxInvitesModal,
    updateInboxBadgeCount,
    accept3DDateFromInbox,
    acceptJestDuelFromInbox,
    acceptSoccerDuelFromInbox,
    dismissInboxInvite,
    clearAllInboxInvites,
    openContactProfileModal,
    openReportModal,
    submitUserReport,
    confirmBlockContact,
    blockContact,
    unblockUser,
    openChatSettingsModal,
    openCommunityGuidelinesModal,
    acceptCommunityGuidelines,
    openShareFriendLinkModal,
    toggleShareFriendLink,
    regenerateShareFriendLink,
    copyShareFriendLink,
    shareFriendLinkToNetwork,
    checkPendingFriendInviteLink,
    acceptPendingFriendInvite,
    isUserBlocked,
    getBlockedUsers: () => state.blockedUsers,
    getSocialBonds: () => state.bonds,
    getSocialContacts: () => state.contacts,
    RELATIONSHIP_ROLES
  };

  global.SocialChat = SocialChatAPI;
  global.ensureUserUniqueGameId = ensureUserUniqueGameId;
  global.registerRelationshipGamePlayed = registerRelationshipGamePlayed;
  global.openCommunityHubView = openCommunityHubView;
  global.initSocialChat = initSocialChat;
  global.renderCommunityHub = renderCommunityHub;
  global.calculateBondRank = calculateBondRank;
  global.sendGlobalAppInvite = sendGlobalAppInvite;
  global.openInboxInvitesModal = openInboxInvitesModal;
  global.updateInboxBadgeCount = updateInboxBadgeCount;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SocialChatAPI;
  }
})(typeof window !== 'undefined' ? window : globalThis);
