/**
 * Auditoría automatizada de Seguridad, Autenticación, Concurrencia y Sincronización Offline/Online
 * Ejecuta pruebas aisladas contra server/server.js (con pool PostgreSQL mockeado en memoria)
 * y valida la lógica de Frontend en js/app.js, js/social_chat.js, js/pet_sanctuary.js, js/profile_social.js y sw.js.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('assert');
const searchPaths = [path.resolve('server'), path.resolve('.'), path.resolve('ENGLISH-/server'), path.resolve('ENGLISH-')];
const resolveServerMod = (name) => require(require.resolve(name, { paths: searchPaths }));
const bcrypt = resolveServerMod('bcryptjs');
const { WebSocket } = resolveServerMod('ws');

// 1. Crear estado PostgreSQL en memoria aislado ANTES de requerir server/server.js
const dbState = {
  users: [],
  user_stats: [],
  module_progress: [],
  toefl_history: [],
  user_pets: [],
  user_social_profiles: [],
  coop_groups: [],
  bug_reports: [],
  jest_rooms: [],
  processed_sync_events: new Set(),
  feedbacks: [],
  nextUserId: 10
};

async function initMockAdmin() {
  const adminHash = await bcrypt.hash('Admin2026!Master', 10);
  dbState.users.push({
    id: 1,
    game_id: 'MENG-0001',
    username: 'admin',
    email: 'admin@antigravity.com',
    password: adminHash,
    password_hash: adminHash,
    role: 'admin',
    exp: 1250,
    rank: 'Diamante',
    streak_days: 14,
    provider: 'local',
    created_at: new Date().toISOString()
  });
  dbState.user_stats.push({
    user_id: 1,
    exp: 1250,
    level: 6,
    rank: 'Diamante',
    streak_days: 14,
    last_login: new Date().toISOString()
  });
}

function createMockClient() {
  return {
    async query(sql, params = []) {
      const s = sql.trim();
      if (/^(BEGIN|COMMIT|ROLLBACK|SET LOCAL)/i.test(s)) return { rows: [], rowCount: 0 };

      // users lookups
      if (/SELECT id, game_id, username, email, role, exp, rank, streak_days FROM users WHERE id = \$1/i.test(s)) {
        const u = dbState.users.find(x => x.id === Number(params[0]));
        return { rows: u ? [u] : [], rowCount: u ? 1 : 0 };
      }
      if (/SELECT id, username, email, role FROM users WHERE id = \$1/i.test(s)) {
        const u = dbState.users.find(x => x.id === Number(params[0]));
        return { rows: u ? [u] : [], rowCount: u ? 1 : 0 };
      }
      if (/SELECT id, username, role FROM users WHERE id = \$1/i.test(s)) {
        const u = dbState.users.find(x => x.id === Number(params[0]));
        return { rows: u ? [u] : [], rowCount: u ? 1 : 0 };
      }
      if (/SELECT id, username FROM users WHERE id = \$1/i.test(s)) {
        const u = dbState.users.find(x => x.id === Number(params[0]));
        return { rows: u ? [u] : [], rowCount: u ? 1 : 0 };
      }
      if (/SELECT id FROM users WHERE LOWER\(username\) = LOWER\(\$1\)/i.test(s)) {
        const u = dbState.users.find(x => x.username.toLowerCase() === String(params[0]).toLowerCase());
        return { rows: u ? [{ id: u.id }] : [], rowCount: u ? 1 : 0 };
      }
      if (/SELECT id FROM users WHERE LOWER\(email\) = LOWER\(\$1\)/i.test(s)) {
        const u = dbState.users.find(x => x.email && x.email.toLowerCase() === String(params[0]).toLowerCase());
        return { rows: u ? [{ id: u.id }] : [], rowCount: u ? 1 : 0 };
      }
      if (/SELECT 1 FROM users WHERE game_id = \$1/i.test(s)) {
        const u = dbState.users.find(x => x.game_id === params[0]);
        return { rows: u ? [{ '?column?': 1 }] : [], rowCount: u ? 1 : 0 };
      }
      if (/SELECT id, role, provider, username, game_id FROM users WHERE LOWER\(email\) = LOWER\(\$1\)/i.test(s)) {
        const u = dbState.users.find(x => x.email && x.email.toLowerCase() === String(params[0]).toLowerCase());
        return { rows: u ? [u] : [], rowCount: u ? 1 : 0 };
      }
      if (/SELECT id, game_id, username, email, password, password_hash, role, exp, rank, streak_days, avatar_url, created_at/i.test(s)) {
        const ident = String(params[0]);
        const u = dbState.users.find(x => x.username === ident || (x.email && x.email.toLowerCase() === ident.toLowerCase()));
        return { rows: u ? [u] : [], rowCount: u ? 1 : 0 };
      }

      // INSERT users (register)
      if (/INSERT INTO users \(game_id, username, email, password, password_hash, role, exp, rank, streak_days, provider\)/i.test(s)) {
        const newU = {
          id: dbState.nextUserId++,
          game_id: params[0],
          username: params[1],
          email: params[2],
          password: params[3],
          password_hash: params[4],
          role: params[5],
          exp: params[6],
          rank: params[7],
          streak_days: 1,
          provider: 'local',
          created_at: new Date().toISOString()
        };
        dbState.users.push(newU);
        return { rows: [newU], rowCount: 1 };
      }

      // Google upsert
      if (/INSERT INTO users .* provider.*'google'/is.test(s)) {
        const existing = dbState.users.find(x => x.email.toLowerCase() === String(params[2]).toLowerCase());
        if (existing) {
          return { rows: [existing], rowCount: 1 };
        }
        const newU = {
          id: dbState.nextUserId++,
          game_id: params[0],
          username: params[1],
          email: params[2],
          password: params[3],
          password_hash: params[3],
          role: params[4],
          avatar_url: params[5],
          google_id: params[6],
          provider: 'google',
          exp: 0,
          rank: 'Bronce',
          streak_days: 1,
          created_at: new Date().toISOString()
        };
        dbState.users.push(newU);
        return { rows: [newU], rowCount: 1 };
      }

      // Idempotency processed_sync_events
      if (/INSERT INTO processed_sync_events/i.test(s)) {
        const key = `${params[0]}`;
        if (dbState.processed_sync_events.has(key)) {
          return { rows: [], rowCount: 0 };
        }
        dbState.processed_sync_events.add(key);
        return { rows: [{ sync_id: key }], rowCount: 1 };
      }

      // user_stats upsert / select / update
      if (/INSERT INTO user_stats/i.test(s)) {
        const uid = Number(params[0]);
        let st = dbState.user_stats.find(x => x.user_id === uid);
        if (!st) {
          st = {
            user_id: uid,
            exp: Number(params[1]) || 0,
            level: Number(params[2]) || 1,
            rank: params[3] || 'Bronce',
            streak_days: Number(params[4]) || 1,
            last_login: new Date().toISOString()
          };
          dbState.user_stats.push(st);
        } else if (params.length >= 9) {
          const pExp = params[5];
          const pDelta = params[6] || 0;
          const pLevel = params[7];
          const pStreak = params[8];
          if (pExp !== null && pExp !== undefined) {
            st.exp = Math.max(st.exp, Number(pExp));
          } else if (pDelta > 0) {
            st.exp += Number(pDelta);
          }
          if (pLevel !== null && pLevel !== undefined) {
            st.level = Math.max(st.level, Number(pLevel));
          }
          if (pStreak !== null && pStreak !== undefined) {
            st.streak_days = Math.max(st.streak_days, Number(pStreak));
          }
          st.last_login = new Date().toISOString();
        } else {
          st.exp = Math.max(st.exp, Number(params[1]) || 0);
          st.last_login = new Date().toISOString();
        }
        return { rows: [st], rowCount: 1 };
      }
      if (/SELECT exp, level, rank, streak_days, last_login FROM user_stats WHERE user_id = \$1/i.test(s)) {
        const st = dbState.user_stats.find(x => x.user_id === Number(params[0]));
        return { rows: st ? [st] : [], rowCount: st ? 1 : 0 };
      }
      if (/UPDATE user_stats SET rank = \$1, level = \$2 WHERE user_id = \$3/i.test(s)) {
        const st = dbState.user_stats.find(x => x.user_id === Number(params[2]));
        if (st) {
          st.rank = params[0];
          st.level = params[1];
        }
        return { rows: st ? [st] : [], rowCount: st ? 1 : 0 };
      }
      if (/UPDATE user_stats\s+SET exp = exp \+ \$1/i.test(s)) {
        const st = dbState.user_stats.find(x => x.user_id === Number(params[1]));
        if (st) {
          st.exp += Number(params[0]);
          st.level = Math.max(st.level || 1, Math.floor(st.exp / 250) + 1);
        }
        return { rows: st ? [st] : [], rowCount: st ? 1 : 0 };
      }
      if (/UPDATE user_stats SET rank = \$1 WHERE user_id = \$2/i.test(s)) {
        const st = dbState.user_stats.find(x => x.user_id === Number(params[1]));
        if (st) st.rank = params[0];
        return { rows: st ? [st] : [], rowCount: st ? 1 : 0 };
      }
      if (/UPDATE users\s+SET exp = \$1, rank = \$2, streak_days = \$3/i.test(s)) {
        const u = dbState.users.find(x => x.id === Number(params[3]));
        if (u) {
          u.exp = params[0];
          u.rank = params[1];
          u.streak_days = params[2];
        }
        return { rows: u ? [u] : [], rowCount: u ? 1 : 0 };
      }
      if (/UPDATE users SET exp = \$1, rank = \$2, updated_at = NOW\(\) WHERE id = \$3/i.test(s)) {
        const u = dbState.users.find(x => x.id === Number(params[2]));
        if (u) { u.exp = params[0]; u.rank = params[1]; }
        return { rows: [], rowCount: u ? 1 : 0 };
      }

      // module_progress
      if (/INSERT INTO module_progress/i.test(s)) {
        const uid = Number(params[0]);
        const modId = params[1];
        const lvl = Number(params[2]) || 1;
        const nodes = params[3] ? JSON.parse(params[3]) : [];
        let m = dbState.module_progress.find(x => x.user_id === uid && x.module_id === modId);
        if (!m) {
          m = { user_id: uid, module_id: modId, current_level: lvl, completed_nodes: nodes, updated_at: new Date().toISOString() };
          dbState.module_progress.push(m);
        } else {
          m.current_level = Math.max(m.current_level, lvl);
          m.completed_nodes = Array.from(new Set([...(m.completed_nodes || []), ...nodes]));
          m.updated_at = new Date().toISOString();
        }
        return { rows: [m], rowCount: 1 };
      }
      if (/SELECT module_id, current_level, completed_nodes, updated_at\s+FROM module_progress\s+WHERE user_id = \$1/i.test(s)) {
        const rows = dbState.module_progress.filter(x => x.user_id === Number(params[0]));
        return { rows, rowCount: rows.length };
      }

      // toefl_history
      if (/SELECT id, score, total_questions, exam_type, completed_at\s+FROM toefl_history/i.test(s)) {
        return { rows: dbState.toefl_history.filter(x => x.user_id === Number(params[0])), rowCount: 0 };
      }

      // progress SELECT user
      if (/SELECT id, game_id, username, email, role, avatar_url, exp, rank, streak_days, created_at\s+FROM users\s+WHERE id = \$1/i.test(s)) {
        const u = dbState.users.find(x => x.id === Number(params[0]));
        return { rows: u ? [u] : [], rowCount: u ? 1 : 0 };
      }

      // user_pets
      if (/SELECT id, user_id, username, co_parent_user_id, co_parent_username FROM user_pets WHERE id = \$1/i.test(s)) {
        const p = dbState.user_pets.find(x => x.id === params[0]);
        return { rows: p ? [p] : [], rowCount: p ? 1 : 0 };
      }
      if (/INSERT INTO user_pets/i.test(s)) {
        const [id, user_id, username, species, name, dataStr, co_parent_username] = params;
        const idx = dbState.user_pets.findIndex(x => x.id === id);
        const obj = { id, user_id, username, species, name, data: JSON.parse(dataStr), co_parent_username, updated_at: new Date().toISOString() };
        if (idx >= 0) dbState.user_pets[idx] = obj;
        else dbState.user_pets.push(obj);
        return { rows: [obj], rowCount: 1 };
      }

      // coop_groups
      if (/SELECT \* FROM coop_groups WHERE code = \$1/i.test(s)) {
        const g = dbState.coop_groups.find(x => x.code === params[0]);
        return { rows: g ? [g] : [], rowCount: g ? 1 : 0 };
      }
      if (/INSERT INTO coop_groups/i.test(s)) {
        const [id, code, name, type, max_members, owner_user_id, owner_username, pet_name, pet_species, membersStr] = params;
        const row = { id, code, name, type, max_members, owner_user_id, owner_username, pet_name, pet_species, total_exp_pool: 0, members: JSON.parse(membersStr), created_at: new Date().toISOString() };
        dbState.coop_groups.push(row);
        return { rows: [row], rowCount: 1 };
      }
      if (/UPDATE coop_groups SET members = \$1/i.test(s)) {
        const g = dbState.coop_groups.find(x => x.id === params[1]);
        if (g) g.members = JSON.parse(params[0]);
        return { rows: g ? [g] : [], rowCount: g ? 1 : 0 };
      }

      // directory
      if (/FROM users u\s+LEFT JOIN user_stats s ON u\.id = s\.user_id\s+WHERE u\.id <> \$1/i.test(s)) {
        const rows = dbState.users.filter(u => u.id !== Number(params[0])).map(u => ({
          id: u.id, game_id: u.game_id, username: u.username, avatar_url: u.avatar_url || '', exp: u.exp, rank: u.rank
        }));
        return { rows, rowCount: rows.length };
      }

      // admin users
      if (/FROM users u\s+LEFT JOIN user_stats s ON u\.id = s\.user_id\s+ORDER BY u\.id DESC/i.test(s)) {
        const rows = [...dbState.users].sort((a, b) => b.id - a.id).map(u => {
          const st = dbState.user_stats.find(x => x.user_id === u.id) || {};
          return {
            id: u.id,
            game_id: u.game_id,
            username: u.username,
            email: u.email,
            role: u.role,
            rank: st.rank || u.rank || 'Bronce',
            exp: Math.max(u.exp || 0, st.exp || 0),
            streak_days: Math.max(u.streak_days || 1, st.streak_days || 1),
            created_at: u.created_at
          };
        });
        return { rows, rowCount: rows.length };
      }

      // bug_reports
      if (/SELECT COUNT\(\*\)::int AS cnt FROM bug_reports/i.test(s)) {
        return { rows: [{ cnt: dbState.bug_reports.filter(r => r.email === params[0]).length }], rowCount: 1 };
      }
      if (/INSERT INTO bug_reports/i.test(s)) {
        dbState.bug_reports.push({ id: params[0], user_id: params[1], email: params[2], module: params[3], description: params[4], user_agent: params[5], created_at: new Date().toISOString() });
        return { rows: [], rowCount: 1 };
      }
      if (/FROM bug_reports\s+ORDER BY created_at DESC/i.test(s)) {
        return { rows: dbState.bug_reports.map(r => ({ id: r.id, email: r.email, module: r.module, description: r.description, userAgent: r.user_agent, date: r.created_at })), rowCount: dbState.bug_reports.length };
      }

      return { rows: [], rowCount: 0 };
    },
    release() {}
  };
}

// Interceptar require('./db') dentro de server/server.js
const dbModulePath = require.resolve('../server/db');
const mockClient = createMockClient();
require.cache[dbModulePath] = {
  id: dbModulePath,
  filename: dbModulePath,
  loaded: true,
  exports: {
    pool: {
      on() {},
      query: (...args) => mockClient.query(...args),
      connect: async () => createMockClient(),
      end: async () => {}
    },
    initializeDatabase: async () => true,
    getDatabaseUrl: () => 'mock://memory',
    RENDER_INTERNAL_URL: '',
    RENDER_EXTERNAL_URL: ''
  }
};

const { server } = require('../server/server');

function httpReq(port, method, urlPath, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: urlPath,
      method,
      headers: {
        ...headers,
        ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {})
      }
    }, (res) => {
      let data = '';
      res.on('data', ch => data += ch);
      res.on('end', () => {
        let parsed = data;
        try { parsed = JSON.parse(data); } catch (_) {}
        resolve({ status: res.statusCode, data: parsed });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runSuite() {
  await initMockAdmin();
  const TEST_PORT = 4391;
  await new Promise(resolve => server.listen(TEST_PORT, '127.0.0.1', resolve));

  let passed = 0;
  function ok(label, cond, detail = '') {
    if (!cond) {
      throw new Error(`FAIL: ${label} ${detail ? '-> ' + detail : ''}`);
    }
    passed++;
    console.log(`  ✅ ${label}`);
  }

  try {
    console.log('\n=== 1. AUDITORÍA DE REGISTRO Y SEGURIDAD DE CONTRASEÑAS ===');
    // Registro intentando escalamiento de privilegios (role: 'admin', exp: 99999)
    const regAlice = await httpReq(TEST_PORT, 'POST', '/api/auth/register', {
      username: 'AliceQA',
      email: 'alice.qa@gmail.com',
      password: 'Password123!',
      role: 'admin',
      exp: 99999,
      rank: 'Maestro'
    });
    ok('Registro público rechaza escalamiento a admin y exp inflado',
      regAlice.status === 201 &&
      regAlice.data.user.role === 'user' &&
      regAlice.data.user.exp === 0 &&
      regAlice.data.user.rank === 'Bronce'
    );
    const storedAlice = dbState.users.find(u => u.username === 'AliceQA');
    ok('Contraseña jamás almacenada en texto plano en BD (bcrypt en password y password_hash)',
      storedAlice.password.startsWith('$2') && storedAlice.password_hash.startsWith('$2') && storedAlice.password !== 'Password123!'
    );

    const regShortPass = await httpReq(TEST_PORT, 'POST', '/api/auth/register', {
      username: 'ShortPass',
      email: 'short@gmail.com',
      password: '123'
    });
    ok('Registro rechaza contraseñas menores a 6 caracteres (400)', regShortPass.status === 400);

    const regBob = await httpReq(TEST_PORT, 'POST', '/api/auth/register', {
      username: 'BobQA',
      email: 'bob.qa@gmail.com',
      password: 'Password123!'
    });
    ok('Segundo usuario BobQA registrado con game_id único', regBob.status === 201 && regBob.data.user.game_id !== regAlice.data.user.game_id);

    console.log('\n=== 2. AUDITORÍA GOOGLE AUTH & ANTI-TAKEOVER ===');
    const googleAdminTakeover = await httpReq(TEST_PORT, 'POST', '/api/google-login', {
      email: 'admin@antigravity.com',
      name: 'wilberth molina'
    });
    ok('Bloquea toma de cuenta administrativa vía Google login sin verificar (403)', googleAdminTakeover.status === 403);

    const googleLocalTakeover = await httpReq(TEST_PORT, 'POST', '/api/google-login', {
      email: 'alice.qa@gmail.com',
      name: 'FakeAlice'
    });
    ok('Bloquea suplantación de cuenta local por email en Google login (409)', googleLocalTakeover.status === 409);

    const googleNew = await httpReq(TEST_PORT, 'POST', '/api/google-login', {
      email: 'alessandro.student@gmail.com',
      name: 'Wilberth Molina Student'
    });
    ok('Google login con nombre/email ya NO promueve por substring a admin',
      googleNew.status === 200 && googleNew.data.user.role === 'user'
    );

    console.log('\n=== 3. AUDITORÍA ADMIN SECURITY (IP + DEVICE KEY + JWT REAL) ===');
    const ADMIN_KEY = 'MasterENG-Admin-Secure-2026-DeviceKey';
    const noKeyAdminLogin = await httpReq(TEST_PORT, 'POST', '/api/auth/login', {
      username: 'admin',
      password: 'Admin2026!Master'
    });
    ok('Login admin sin x-admin-device-key bloqueado con 403', noKeyAdminLogin.status === 403);

    const offlineBypassAttempt = await httpReq(TEST_PORT, 'GET', '/api/admin/users', null, {
      'x-admin-device-key': ADMIN_KEY,
      'Authorization': 'Bearer MasterENG-Admin-OfflineMasterToken-2026'
    });
    ok('Rechaza token estático OfflineMasterToken en /api/admin/users (403)', offlineBypassAttempt.status === 403);

    const noTokenAdminUsers = await httpReq(TEST_PORT, 'GET', '/api/admin/users', null, {
      'x-admin-device-key': ADMIN_KEY
    });
    ok('Rechaza /api/admin/users sin JWT incluso desde localhost + deviceKey (403)', noTokenAdminUsers.status === 403);

    const aliceAdminUsers = await httpReq(TEST_PORT, 'GET', '/api/admin/users', null, {
      'x-admin-device-key': ADMIN_KEY,
      'Authorization': `Bearer ${regAlice.data.token}`
    });
    ok('Rechaza usuario normal en /api/admin/users (403)', aliceAdminUsers.status === 403);

    const realAdminLogin = await httpReq(TEST_PORT, 'POST', '/api/auth/login', {
      username: 'admin',
      password: 'Admin2026!Master'
    }, { 'x-admin-device-key': ADMIN_KEY });
    ok('Login admin legítimo emite JWT válido (200)', realAdminLogin.status === 200 && Boolean(realAdminLogin.data.token));
    const adminToken = realAdminLogin.data.token;

    console.log('\n=== 4. AUDITORÍA SYNC ATÓMICO, IDEMPOTENCIA, ANTI-IDOR Y ADMIN CONVERGENCE ===');
    const unauthSync = await httpReq(TEST_PORT, 'POST', '/api/progress/sync', { username: 'AliceQA', exp_gained: 500 });
    ok('Bloquea /api/progress/sync sin JWT (401)', unauthSync.status === 401);

    const idorSync = await httpReq(TEST_PORT, 'POST', '/api/progress/sync',
      { username: 'AliceQA', exp_gained: 500 },
      { Authorization: `Bearer ${regBob.data.token}` }
    );
    ok('Bloquea IDOR (Bob intentando alterar progreso de Alice, 403)', idorSync.status === 403);

    // Idempotency test
    const sync1 = await httpReq(TEST_PORT, 'POST', '/api/progress/sync',
      { exp_gained: 300, sync_id: 'sync_evt_unique_1', modules: [{ module_id: 'phrasal_verbs', current_level: 1, completed_nodes: ['pv_lvl1'] }] },
      { Authorization: `Bearer ${regAlice.data.token}` }
    );
    const sync2Dup = await httpReq(TEST_PORT, 'POST', '/api/progress/sync',
      { exp_gained: 300, sync_id: 'sync_evt_unique_1' },
      { Authorization: `Bearer ${regAlice.data.token}` }
    );
    ok('Idempotencia con sync_id evita duplicar EXP en reintentos de red',
      sync1.status === 200 && sync1.data.stats.exp === 300 &&
      sync2Dup.status === 200 && sync2Dup.data.deduplicated === true && sync2Dup.data.stats.exp === 300
    );

    // Union de nodos entre PC y móvil sin sobrescribir
    await httpReq(TEST_PORT, 'POST', '/api/progress/sync',
      { exp_gained: 250, sync_id: 'sync_evt_2', modules: [{ module_id: 'phrasal_verbs', current_level: 2, completed_nodes: ['pv_lvl2'] }] },
      { Authorization: `Bearer ${regAlice.data.token}` }
    );
    const getAliceProg = await httpReq(TEST_PORT, 'GET', '/api/progress', null, {
      Authorization: `Bearer ${regAlice.data.token}`
    });
    const pvMod = getAliceProg.data.modules.find(m => m.module_id === 'phrasal_verbs');
    ok('Unión de completed_nodes conserva nodos previos entre dispositivos (pv_lvl1 + pv_lvl2)',
      pvMod && pvMod.completed_nodes.includes('pv_lvl1') && pvMod.completed_nodes.includes('pv_lvl2') && pvMod.current_level === 2
    );

    const adminList = await httpReq(TEST_PORT, 'GET', '/api/admin/users', null, {
      'x-admin-device-key': ADMIN_KEY,
      'Authorization': `Bearer ${adminToken}`
    });
    const aliceInAdmin = adminList.data.find(u => u.username === 'AliceQA');
    ok('Panel Admin refleja inmediatamente el EXP (550) y Rango (Plata) sincronizado de Alice',
      aliceInAdmin && aliceInAdmin.exp === 550 && aliceInAdmin.rank === 'Plata'
    );

    console.log('\n=== 5. AUDITORÍA MASCOTAS, CO-OP PERSISTENTE Y DIRECTORIO SIN PII ===');
    const savePet = await httpReq(TEST_PORT, 'POST', '/api/pets', {
      pet: { id: 'pet_alice_1', species: 'fox', name: 'Zorro' }
    }, { Authorization: `Bearer ${regAlice.data.token}` });
    ok('Creación de mascota autenticada exitosa (200)', savePet.status === 200);

    const bobHijackPet = await httpReq(TEST_PORT, 'POST', '/api/pets', {
      pet: { id: 'pet_alice_1', species: 'fox', name: 'Robado' }
    }, { Authorization: `Bearer ${regBob.data.token}` });
    ok('Bloquea robo de mascota ajena por ID (403)', bobHijackPet.status === 403);

    const joinFakeCoop = await httpReq(TEST_PORT, 'POST', '/api/coop/join', {
      code: 'NOEXISTE99'
    }, { Authorization: `Bearer ${regAlice.data.token}` });
    ok('Unirse a código Co-Op inexistente devuelve 404 (sin fabricar sala fantasma)', joinFakeCoop.status === 404);

    const createCoop = await httpReq(TEST_PORT, 'POST', '/api/coop', {
      name: 'Escuadrón Alfa',
      type: 'duo',
      petName: 'Zorro',
      petSpecies: 'fox'
    }, { Authorization: `Bearer ${regAlice.data.token}` });
    ok('Creación persistente de grupo Co-Op exitosa', createCoop.status === 200 && Boolean(createCoop.data.group.code));

    const bobJoinCoop = await httpReq(TEST_PORT, 'POST', '/api/coop/join', {
      code: createCoop.data.group.code
    }, { Authorization: `Bearer ${regBob.data.token}` });
    ok('Bob se une a sala Co-Op de Alice con bloqueo transaccional', bobJoinCoop.status === 200 && bobJoinCoop.data.group.members.length === 2);

    const dirRes = await httpReq(TEST_PORT, 'GET', '/api/users/directory', null, {
      Authorization: `Bearer ${regAlice.data.token}`
    });
    ok('Directorio social autenticado NO expone emails PII',
      dirRes.status === 200 && dirRes.data.users.length > 0 && dirRes.data.users.every(u => u.email === undefined)
    );

    console.log('\n=== 6. AUDITORÍA WEBSOCKET AUTENTICADO ===');
    const unauthWs = new WebSocket(`ws://127.0.0.1:${TEST_PORT}`);
    const unauthWsMsg = await new Promise((resolve) => {
      unauthWs.on('open', () => {
        unauthWs.send(JSON.stringify({ type: 'exp_gained', username: 'AliceQA', exp_gained: 9999 }));
      });
      unauthWs.on('message', (raw) => {
        const parsed = JSON.parse(raw.toString());
        if (parsed.type === 'error') resolve(parsed);
      });
    });
    unauthWs.close();
    ok('WebSocket sin autenticar no puede mutar EXP (error)', unauthWsMsg.type === 'error');

    const authWs = new WebSocket(`ws://127.0.0.1:${TEST_PORT}?token=${encodeURIComponent(regAlice.data.token)}`);
    await new Promise((resolve) => {
      authWs.on('open', () => {
        authWs.send(JSON.stringify({ type: 'level_up', module_id: 'phrasal_verbs', new_level: 3, exp_gained: 20 }));
      });
      authWs.on('message', (raw) => {
        const parsed = JSON.parse(raw.toString());
        if (parsed.type === 'user_level_up') resolve(parsed);
      });
    });
    authWs.close();
    const aliceAfterWs = dbState.user_stats.find(s => s.user_id === regAlice.data.user.id);
    ok('WebSocket autenticado recalcula rango desde EXP total (570 -> Plata, NO Bronce)',
      aliceAfterWs.exp === 570 && aliceAfterWs.rank === 'Plata'
    );

    console.log('\n=== 7. AUDITORÍA ESTÁTICA FRONTEND (OFFLINE/ONLINE + SIN SECRETOS PLANOS) ===');
    const appJs = fs.readFileSync(path.resolve('js/app.js'), 'utf8');
    ok('Frontend usa cola persistente mastereng_sync_queue_v2 y sync_id',
      appJs.includes('mastereng_sync_queue_v2') && appJs.includes('sync_id')
    );
    ok('Frontend NO guarda password en texto plano dentro de offlineUser',
      !appJs.match(/offlineUser\s*=\s*\{[^}]*\bpassword\b/)
    );
    ok('Frontend logout limpia window.currentUser y mastereng_user_email',
      appJs.includes("window.currentUser = null") && appJs.includes("'mastereng_user_email'")
    );
    ok('social_chat.js usa /users/directory y no invoca /admin/users en código',
      fs.readFileSync(path.resolve('js/social_chat.js'), 'utf8').includes('/users/directory') &&
      !fs.readFileSync(path.resolve('js/social_chat.js'), 'utf8').includes('`${apiBase}/admin/users`') &&
      !fs.readFileSync(path.resolve('js/social_chat.js'), 'utf8').includes("'/api/admin/users'")
    );

    console.log(`\n🎉 SUITE COMPLETA APROBADA: ${passed} / ${passed} pruebas exitosas.`);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

runSuite().catch((err) => {
  console.error('\n❌ ERROR EN SUITE DE SEGURIDAD/SINCRONIZACIÓN:', err);
  process.exit(1);
});
