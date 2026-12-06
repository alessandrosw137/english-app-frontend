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

function md5(p) {
  return crypto.createHash('md5').update(fs.readFileSync(p)).digest('hex');
}

async function run() {
  console.log('=== AUDITORIA PLAY STORE RELEASE CANDIDATE (A-F) ===\n');

  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
  const configJs = fs.readFileSync(path.join(root, 'js', 'config.js'), 'utf8');
  const socialChatJs = fs.readFileSync(path.join(root, 'js', 'social_chat.js'), 'utf8');
  const profileJs = fs.readFileSync(path.join(root, 'js', 'profile_social.js'), 'utf8');
  const onboardingJs = fs.readFileSync(path.join(root, 'js', 'onboarding_tour.js'), 'utf8');
  const karaokeJs = fs.readFileSync(path.join(root, 'js', 'karaoke.js'), 'utf8');
  const world3dJs = fs.readFileSync(path.join(root, 'js', 'world3d.js'), 'utf8');
  const worldDictJs = fs.readFileSync(path.join(root, 'js', 'world3d_dictionaries.js'), 'utf8');
  const styleCss = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
  const swJs = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

  // (a) Eliminar cuenta y datos + Privacidad / Terminos
  console.log('[a] Eliminacion de cuenta, Privacidad y Terminos:');
  assert(indexHtml.includes('id="settingsDeleteAccountBtn"') && indexHtml.includes('openDeleteAccountModal()'), 'Boton eliminar cuenta presente en Ajustes');
  assert(profileJs.includes('id="profileDeleteAccountBtn"') && profileJs.includes('openDeleteAccountModal'), 'Boton eliminar cuenta y privacidad presentes en Perfil');
  assert(indexHtml.includes('href="delete-account.html"'), 'Enlace a delete-account.html presente en Auth y modales');
  assert(indexHtml.includes('id="privacyPolicyModal"') && indexHtml.includes('id="termsOfUseModal"') && indexHtml.includes('id="deleteAccountModal"'), 'Modales de Privacidad, Terminos y Eliminacion presentes en index.html');
  assert(appJs.includes('window.executeSelfDeleteAccount') && appJs.includes('purgeLocalAccountData'), 'Handlers executeSelfDeleteAccount y purgeLocalAccountData definidos en js/app.js');
  assert(fs.existsSync(path.join(root, 'privacy.html')) && fs.existsSync(path.join(root, 'terms.html')) && fs.existsSync(path.join(root, 'delete-account.html')), 'Paginas web estaticas privacy.html, terms.html y delete-account.html existen');

  // (b) IS_PLAY_STORE_BUILD = true oculta MediaFire / APK externo
  console.log('\n[b] Flag IS_PLAY_STORE_BUILD = true & ocultacion APK externo:');
  const cfgSandbox = { window: {}, module: { exports: {} }, document: { readyState: 'loading', addEventListener() {}, querySelectorAll() { return []; } } };
  cfgSandbox.window = cfgSandbox;
  vm.runInNewContext(configJs, cfgSandbox);
  assert(cfgSandbox.IS_PLAY_STORE_BUILD === true, 'IS_PLAY_STORE_BUILD es true');
  assert(cfgSandbox.downloadExternalApp('bubbleTranslator', { stopPropagation() {}, preventDefault() {} }) === false, 'downloadExternalApp bloquea APK externo cuando IS_PLAY_STORE_BUILD=true');
  assert(indexHtml.includes('id="promoBubbleTranslatorCard" class="hidden'), '#promoBubbleTranslatorCard inicia oculto en index.html');
  assert(styleCss.includes('[data-play-store-blocked="true"]'), 'style.css bloquea visualmente nodos marcados [data-play-store-blocked="true"]');

  // (c) Social Hub: Reportar y Bloquear
  console.log('\n[c] Moderacion UGC Social Hub (Reportar y Bloquear):');
  assert(socialChatJs.includes('openReportModal') && socialChatJs.includes('submitUserReport'), 'Funciones Reportar presentes en social_chat.js');
  assert(socialChatJs.includes('confirmBlockContact') && socialChatJs.includes('unblockUser'), 'Funciones Bloquear / Desbloquear presentes en social_chat.js');
  assert(socialChatJs.includes('🚩 Reportar') && socialChatJs.includes('🚫 Bloquear'), 'Botones visibles de Reportar y Bloquear en social_chat.js');

  // (d) Modo Offline y /.well-known/assetlinks.json
  console.log('\n[d] Modo Offline propio & TWA assetlinks.json:');
  assert(fs.existsSync(path.join(root, 'offline.html')), 'offline.html existe en raiz');
  assert(swJs.includes("OFFLINE_FALLBACK_URL = './offline.html'"), 'sw.js usa offline.html como fallback');
  assert(appJs.includes('window.showOfflineScreenOverlay') && appJs.includes('mastereng-offline-overlay'), 'Overlay offline de MasterENG presente en app.js');
  const assetLinksPath = path.join(root, '.well-known', 'assetlinks.json');
  assert(fs.existsSync(assetLinksPath), '.well-known/assetlinks.json existe');
  const assetLinksJson = JSON.parse(fs.readFileSync(assetLinksPath, 'utf8'));
  assert(Array.isArray(assetLinksJson) && assetLinksJson[0]?.target?.package_name === 'com.aistudio.phrasalverbs.toefl', 'assetlinks.json valido con package_name');

  // (e) Onboarding movil y navegacion atras
  console.log('\n[e] Onboarding de primer uso en movil y navegacion atras:');
  const onbSandbox = {
    localStorage: { _d: {}, getItem(k) { return this._d[k] || null; }, setItem(k, v) { this._d[k] = String(v); }, removeItem(k) { delete this._d[k]; } },
    setTimeout,
    clearTimeout,
    document: {
      head: { appendChild() {} },
      body: { appendChild() {} },
      _els: {},
      getElementById(id) {
        if (id === 'view-home') return { classList: { contains: () => false }, style: { display: 'flex' } };
        if (id === 'view-auth') return { classList: { contains: () => true }, style: { display: 'none' } };
        return this._els[id] || null;
      },
      createElement() {
        const el = {
          id: '', className: '', style: { setProperty(k, v) { this[k] = v; } },
          innerHTML: '', textContent: '', attrs: {},
          classList: { _s: new Set(), add(...a) { a.forEach(x => this._s.add(x)); }, remove(...a) { a.forEach(x => this._s.delete(x)); }, contains(x) { return this._s.has(x); } },
          setAttribute(k, v) { this.attrs[k] = v; },
          addEventListener() {}
        };
        setTimeout(() => { if (el.id) this._els[el.id] = el; }, 0);
        return el;
      },
      addEventListener() {}
    },
    MasterHistory: {
      pushed: [],
      synced: [],
      pushModal(id) { this.pushed.push(id); },
      syncBackFromUI(t, id) { this.synced.push({ t, id }); }
    }
  };
  onbSandbox.window = onbSandbox;
  onbSandbox.document.createElement = function() {
    const el = {
      id: '', className: '', style: { setProperty(k, v) { this[k] = v; } },
      innerHTML: '', textContent: '', attrs: {},
      classList: { _s: new Set(['hidden']), add(...a) { a.forEach(x => this._s.add(x)); }, remove(...a) { a.forEach(x => this._s.delete(x)); }, contains(x) { return this._s.has(x); } },
      setAttribute(k, v) { this.attrs[k] = v; },
      addEventListener() {}
    };
    return {
      __el: el,
      set id(v) { el.id = v; onbSandbox.document._els[v] = el; },
      get id() { return el.id; },
      set className(v) { el.className = v; },
      set textContent(v) { el.textContent = v; },
      set innerHTML(v) { el.innerHTML = v; },
      style: el.style,
      classList: el.classList,
      setAttribute: (...a) => el.setAttribute(...a),
      addEventListener: () => {}
    };
  };
  vm.runInNewContext(onboardingJs, onbSandbox);
  const opened = onbSandbox.openOnboardingTour({ force: true });
  assert(opened === true && onbSandbox.MasterHistory.pushed.includes('onboardingTourModal'), 'openOnboardingTour abre modal y registra estado en MasterHistory');
  onbSandbox.dismissOnboardingTour({ fromPopstate: true });
  assert(onbSandbox.MasterHistory.synced.length === 0, 'dismissOnboardingTour({ fromPopstate: true }) respeta popstate sin loop atras');
  assert(appJs.includes("openModals.includes('onboardingTourModal')"), 'MasterHistory cierra onboardingTourModal en boton Atras');
  assert(onboardingJs.includes('100dvh') && onboardingJs.includes('@media (max-width: 420px)'), 'Onboarding incluye reglas responsivas para movil (100dvh / <=420px)');

  // (f) Modulos previos intactos
  console.log('\n[f] Modulos previos intactos (Musica YouTube, Back Multinivel, Mundos 3D, Portales Bloqueados):');
  assert(karaokeJs.includes('KaraokeSyncEngine') || (karaokeJs.includes('youtube') || karaokeJs.includes('YT.Player')), 'Estudio Musical con YouTube presente');
  assert(appJs.includes('MasterHistory') && appJs.includes('TRACKED_MODAL_IDS'), 'Navegacion atras multinivel MasterHistory activa');
  assert(worldDictJs.includes('WORD') || world3dJs.includes('initOrResumeWorld3D'), 'Mundos 3D y diccionarios bilingues intactos');
  const hasLocked7 = indexHtml.includes('id="coverCard-7"') && indexHtml.includes('coverCard-7" onclick') && indexHtml.includes('portal-locked');
  const hasLocked8 = indexHtml.includes('id="coverCard-8"') && indexHtml.includes('portal-locked');
  const hasLocked9 = indexHtml.includes('id="coverCard-9"') && indexHtml.includes('portal-locked');
  assert(hasLocked7 && hasLocked8 && hasLocked9, 'Portales Mascota (7), Futbol (8) y Cocina (9) permanecen bloqueados con candado');

  // HTTP check against server.js
  console.log('\n[HTTP] Verificando rutas legales y assetlinks en server.js:');
  process.env.ALLOW_MEMORY_FALLBACK = 'true';
  process.env.NO_AUTO_START = '1';
  const { app: expressApp, pool } = require(path.join(root, 'server', 'server.js'));
  const srv = await new Promise((resolve) => {
    const s = expressApp.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const port = srv.address().port;
    const base = `http://127.0.0.1:${port}`;
    const rAsset = await fetch(`${base}/.well-known/assetlinks.json`);
    assert(rAsset.status === 200, 'GET /.well-known/assetlinks.json responde 200');
    const rPriv = await fetch(`${base}/privacy`);
    assert(rPriv.status === 200, 'GET /privacy responde 200');
    const rTerms = await fetch(`${base}/terms`);
    assert(rTerms.status === 200, 'GET /terms responde 200');
    const rDel = await fetch(`${base}/delete-account`);
    assert(rDel.status === 200, 'GET /delete-account responde 200');
    const rOff = await fetch(`${base}/offline.html`);
    assert(rOff.status === 200, 'GET /offline.html responde 200');
  } finally {
    await new Promise(r => srv.close(r));
    if (pool && typeof pool.end === 'function') {
      await pool.end().catch(() => {});
    }
  }

  // Tri-directory parity for Play Store compliance files
  console.log('\n[SYNC] Verificando paridad en public/, app/src/main/assets/ y ENGLISH-/:');
  const criticalFiles = [
    'index.html', 'offline.html', 'privacy.html', 'terms.html', 'delete-account.html',
    '.well-known/assetlinks.json', 'sw.js', 'css/style.css', 'css/styles.css',
    'js/config.js', 'js/app.js', 'js/onboarding_tour.js', 'js/profile_social.js', 'js/social_chat.js'
  ];
  for (const dir of ['public', path.join('app', 'src', 'main', 'assets'), 'ENGLISH-']) {
    for (const rel of criticalFiles) {
      const src = path.join(root, rel);
      const dst = path.join(root, dir, rel);
      assert(fs.existsSync(dst) && md5(src) === md5(dst), `${dir}/${rel} identico a raiz`);
    }
  }

  console.log(`\nRESUMEN PLAY STORE QA: ${passed} pasadas, ${failed} fallidas.`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
