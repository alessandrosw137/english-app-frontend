const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const root = path.resolve(__dirname, '..');
let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (cond) {
    console.log(`  PASS: ${msg}`);
    passed++;
  } else {
    console.error(`  FAIL: ${msg}`);
    failed++;
  }
}

function md5(filePath) {
  return crypto.createHash('md5').update(fs.readFileSync(filePath)).digest('hex');
}

console.log('=== 1. VERIFICANDO PERFIL (CERO MUNDOS BLOQUEADOS) & RENDER VM ===');

const profileCode = fs.readFileSync(path.join(root, 'js', 'profile_social.js'), 'utf8');

function runProfileRender(isGuest) {
  const renderedTarget = { innerHTML: '', className: '', style: {} };
  const elements = {
    'profile-content': renderedTarget,
    'profileModal': { style: { display: 'none' }, classList: { add() {}, remove() {} } },
    'profile-modal': { style: { display: 'none' }, classList: { add() {}, remove() {} } }
  };

  const sandbox = {
    console,
    Math,
    Date,
    JSON,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    Promise,
    encodeURIComponent,
    decodeURIComponent,
    setTimeout: () => 0,
    clearTimeout: () => {},
    localStorage: {
      _map: {},
      getItem(k) { return this._map[k] || null; },
      setItem(k, v) { this._map[k] = String(v); },
      removeItem(k) { delete this._map[k]; }
    },
    document: {
      getElementById(id) { return elements[id] || null; },
      querySelector(sel) {
        if (sel === '#profileModal .profile-body' || sel === '.profile-body') return renderedTarget;
        return null;
      },
      querySelectorAll() { return []; },
      createElement() {
        return {
          id: '', className: '', style: {}, innerHTML: '', value: '',
          appendChild() {}, remove() {}, addEventListener() {}, click() {}
        };
      },
      body: { appendChild() {}, classList: { add() {}, remove() {} } },
      head: { appendChild() {} },
      addEventListener() {}
    },
    window: null,
    fetch: async () => ({ ok: true, json: async () => ({}) })
  };
  sandbox.window = sandbox;

  if (!isGuest) {
    const authUserObj = {
      id: 42,
      game_id: 'ME-9042',
      username: 'AlexRivera',
      email: 'alex@example.com',
      exp: 1250,
      rank: 'Oro',
      streak: 12,
      completedModules: [1, 2, 3],
      profile_meta: { bio: 'Practicando para TOEFL C1', location: 'CDMX' }
    };
    sandbox.currentUser = authUserObj;
    sandbox.localStorage.setItem('mastereng_user', JSON.stringify(authUserObj));
    sandbox.localStorage.setItem('mastereng_token', 'jwt-test-token');
  }

  vm.runInNewContext(profileCode, sandbox);
  assert(typeof sandbox.renderUserProfile === 'function', `renderUserProfile expuesto (${isGuest ? 'Guest' : 'Auth'})`);
  sandbox.renderUserProfile();
  return renderedTarget.innerHTML;
}

const guestHtml = runProfileRender(true);
assert(guestHtml.length > 200, 'Perfil invitado renderiza HTML estructurado');
assert(!/profile-soccer-rank-card|craft-sanctuary-card|Santuario de Mascotas|MasterGoal|Crianza Compartida|MasterChef Culinary/i.test(guestHtml), 'Perfil invitado no expone ningún módulo bloqueado');

const authHtml = runProfileRender(false);
assert(authHtml.length > 500, 'Perfil autenticado renderiza HTML estructurado');
assert(authHtml.includes('AlexRivera'), 'Perfil autenticado muestra nombre del usuario');
assert(authHtml.includes('ME-9042'), 'Perfil autenticado muestra game_id del usuario');

// Verify forbidden locked-world strings are absent
const forbiddenLocked = [
  'profile-soccer-rank-card',
  'craft-sanctuary-card',
  'Santuario de Mascotas',
  'MasterGoal',
  'Crianza Compartida',
  'MasterChef',
  'División 10',
  'Mascota Co-Op'
];
for (const term of forbiddenLocked) {
  assert(!authHtml.includes(term), `Ausencia de mundo bloqueado "${term}" en perfil renderizado`);
}

// Verify active worlds ARE present
const activeWorlds = [
  'Ruta de Aprendizaje',
  'Entorno 3D Interactivo',
  'Estudio Musical',
  'Comunidad &amp; Headbanz'
];
for (const w of activeWorlds) {
  assert(authHtml.includes(w) || authHtml.includes(w.replace('&amp;', '&')), `Presencia de mundo activo "${w}" en perfil`);
}

console.log('\n=== 2. VERIFICANDO INDEX.HTML Y CSS EDITORIAL ===');
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const styleCss = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const stylesCss = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
const petProfileCss = fs.readFileSync(path.join(root, 'css', 'pet_profile.css'), 'utf8');

assert(indexHtml.includes('id="profile-content"'), 'index.html conserva #profile-content');
assert(indexHtml.includes('class="profile-body'), 'index.html conserva .profile-body');
assert(indexHtml.includes('id="headerProfileBtn"'), 'index.html conserva #headerProfileBtn');
assert(indexHtml.includes('id="promoBubbleTranslatorCard"'), 'index.html conserva #promoBubbleTranslatorCard');
assert(indexHtml.includes('https://www.mediafire.com/file/jwas5jtmuyhdkuj/english-bubble-translator-latest.apk/file'), 'index.html conserva URL de MediaFire en Bubble Translator');
assert(!indexHtml.includes('animate-bounce'), 'index.html eliminó clases genéricas animate-bounce');
assert(!indexHtml.includes('animate-ping'), 'index.html eliminó clases genéricas animate-ping');
assert(styleCss.includes('@media (max-width: 900px)') && styleCss.includes('body.in-immersive-portal'), 'style.css conserva responsividad móvil e inmersiva');
assert(md5(path.join(root, 'css', 'style.css')) === md5(path.join(root, 'css', 'styles.css')), 'css/style.css y css/styles.css son idénticos');

console.log('\n=== 3. VERIFICANDO SINCRONIZACIÓN TRI-DIRECTORIO ===');
const syncFiles = [
  'index.html',
  'sw.js',
  'css/style.css',
  'css/styles.css',
  'css/pet_profile.css',
  'js/profile_social.js',
  'js/config.js',
  'data/dictionary.json'
];
const mirrorDirs = ['public', path.join('app', 'src', 'main', 'assets'), 'ENGLISH-'];
for (const dir of mirrorDirs) {
  for (const rel of syncFiles) {
    const srcHash = md5(path.join(root, rel));
    const dstPath = path.join(root, dir, rel);
    assert(fs.existsSync(dstPath) && md5(dstPath) === srcHash, `${dir}/${rel} sincronizado con raíz`);
  }
}

console.log(`\nRESULTADO FINAL: ${passed} pasadas, ${failed} fallidas.`);
process.exit(failed > 0 ? 1 : 0);
