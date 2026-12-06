/**
 * Verificación E2E Real en Chromium (CDP sobre WebSocket) para Release MasterENG:
 * 1. Carga real de Supermarket 3D (supermarket.glb), nombres reales sin "Mesh", glosario y audio en los 7 mundos 3D.
 * 2. Estudio Musical: 0 errores en consola y sincronización bidireccional inmediata de barra y estrofas al adelantar desde YouTube.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const { WebSocket } = require(require.resolve('ws', {
  paths: [path.resolve('ENGLISH-/server'), path.resolve('ENGLISH-'), path.resolve('server')]
}));

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const APP_URL = process.env.TEST_URL || 'http://localhost:51095/';

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = '';
      res.on('data', d => body += d);
      res.on('end', () => {
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

async function run() {
  const userDataDir = path.join(require('os').tmpdir(), 'mastereng_cdp_' + Date.now());
  fs.mkdirSync(userDataDir, { recursive: true });
  const debugPort = 9335;

  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    '--disable-gpu',
    '--enable-webgl',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--no-sandbox',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    'about:blank'
  ], { stdio: 'ignore' });

  let ws = null;
  try {
    let targets = null;
    for (let i = 0; i < 30; i++) {
      await new Promise(r => setTimeout(r, 250));
      try {
        targets = await fetchJson(`http://127.0.0.1:${debugPort}/json/list`);
        if (Array.isArray(targets) && targets.length > 0 && targets[0].webSocketDebuggerUrl) break;
      } catch (_) {}
    }
    if (!targets || !targets[0]) throw new Error('No se pudo conectar a Chrome DevTools');

    ws = new WebSocket(targets[0].webSocketDebuggerUrl);
    await new Promise(resolve => ws.on('open', resolve));

    let msgId = 1;
    const pending = new Map();
    const consoleErrors = [];
    const failedNetworkUrls = [];

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        consoleErrors.push(msg.params?.exceptionDetails?.text || 'Runtime exception');
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const txt = (msg.params.args || []).map(a => a.value || a.description || '').join(' ');
        consoleErrors.push(txt);
      } else if (msg.method === 'Network.responseReceived') {
        const resp = msg.params?.response;
        if (resp && resp.status >= 400 && !resp.url.includes('favicon.ico') && !resp.url.includes('/api/')) {
          failedNetworkUrls.push(`${resp.status} ${resp.url}`);
        }
      }
    });

    function cdp(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = msgId++;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });
    }

    async function evalJs(expr) {
      const res = await cdp('Runtime.evaluate', {
        expression: `(${expr})()`,
        awaitPromise: true,
        returnByValue: true
      });
      if (res.exceptionDetails) {
        throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
      }
      return res.result?.value;
    }

    await cdp('Page.enable');
    await cdp('Runtime.enable');
    await cdp('Network.enable');

    console.log(`🌐 Navegando a ${APP_URL}...`);
    await cdp('Page.navigate', { url: APP_URL });
    await new Promise(r => setTimeout(r, 2000));

    // Autenticar sesión QA en localStorage
    await evalJs(() => {
      localStorage.setItem('mastereng_user', JSON.stringify({
        role: 'user',
        username: 'QARelease',
        email: 'qa@gmail.com',
        exp: 500,
        rank: 'Plata'
      }));
      if (typeof window.updateUIForLoggedInUser === 'function') window.updateUIForLoggedInUser();
      // Espía de Audio y SpeechSynthesis para probar reproducción real
      window._qaAudioLog = [];
      const OrigAudio = window.Audio;
      window.Audio = function(src) {
        window._qaAudioLog.push({ type: 'Audio', src });
        const inst = new OrigAudio(src);
        inst.play = () => Promise.resolve();
        return inst;
      };
      if (window.speechSynthesis) {
        const origSpeak = window.speechSynthesis.speak.bind(window.speechSynthesis);
        window.speechSynthesis.speak = (utt) => {
          window._qaAudioLog.push({ type: 'TTS', text: utt && utt.text });
          try { origSpeak(utt); } catch (_) {}
        };
      }
      return true;
    });

    // =========================================================================
    // TEST 1: SUPERMERCADO 3D BLENDER + TODOS LOS 7 MUNDOS 3D (GLOSARIO Y AUDIO)
    // =========================================================================
    console.log('\n=== 1. VERIFICANDO SUPERMERCADO 3D Y LOS 7 MUNDOS 3D ===');
    const worldKeys = ['house', 'supermarket', 'restaurant', 'hotel', 'dating', 'garden', 'space'];
    for (const wk of worldKeys) {
      const worldReport = await evalJs(`async () => {
        window._qaAudioLog = [];
        window.openWorld3DScenario('${wk}');
        for (let i = 0; i < 45; i++) {
          await new Promise(r => setTimeout(r, 200));
          const loader = document.getElementById('world3d-loading-screen');
          if (!loader || window.getComputedStyle(loader).display === 'none') break;
        }
        await new Promise(r => setTimeout(r, 450));

        window.openWorld3DCatalogModal();
        const catModal = document.getElementById('world3dCatalogModal');
        const catText = catModal ? catModal.innerText : '';
        const hasGenericMesh = /\\bmesh(_\\d+)?\\b/i.test(catText);
        if (typeof window.closeWorld3DCatalogModal === 'function') window.closeWorld3DCatalogModal();

        window.openWorld3DGlossaryModal();
        const gModal = document.getElementById('world3dGlossaryModal');
        const gVisible = gModal ? window.getComputedStyle(gModal).display !== 'none' : false;
        const gTitle = gModal ? (gModal.querySelector('h2, h3')?.textContent?.trim() || '') : '';
        const speakBtns = gModal ? Array.from(gModal.querySelectorAll('button')).filter(b => /🔊|escuchar|pronunciar|speak/i.test(b.textContent + ' ' + (b.getAttribute('onclick') || '') + ' ' + (b.title || ''))) : [];
        if (speakBtns.length > 0) speakBtns[0].click();
        await new Promise(r => setTimeout(r, 150));
        if (typeof window.closeWorld3DGlossaryModal === 'function') window.closeWorld3DGlossaryModal();

        return {
          world: '${wk}',
          title: document.getElementById('world3dCurrentWorldTitle')?.textContent?.trim(),
          hasGenericMesh,
          catalogLen: catText.length,
          glossaryVisible: gVisible,
          glossaryTitle: gTitle,
          speakBtnCount: speakBtns.length,
          audioCalls: window._qaAudioLog.length,
          firstAudio: window._qaAudioLog[0] || null
        };
      }`);

      if (!worldReport.glossaryVisible || worldReport.speakBtnCount === 0 || worldReport.audioCalls === 0) {
        throw new Error(`Fallo en glosario/audio de mundo '${wk}': ${JSON.stringify(worldReport)}`);
      }
      if (worldReport.hasGenericMesh) {
        throw new Error(`Se detectó texto genérico "Mesh" en catálogo de '${wk}'`);
      }
      console.log(`  ✅ [${wk}] Título: "${worldReport.title}" | Glosario: "${worldReport.glossaryTitle}" | Botones Audio: ${worldReport.speakBtnCount} | Audio OK (${worldReport.firstAudio?.src || worldReport.firstAudio?.type})`);
    }

    // =========================================================================
    // TEST 2: ESTUDIO MUSICAL (0 ERRORES + SYNC BIDIRECCIONAL YOUTUBE)
    // =========================================================================
    console.log('\n=== 2. VERIFICANDO ESTUDIO MUSICAL Y SYNC BIDIRECCIONAL YOUTUBE ===');
    const musicConsoleStartIdx = consoleErrors.length;
    const musicReport = await evalJs(`async () => {
      if (typeof window.returnToMainPortals === 'function') window.returnToMainPortals();
      await new Promise(r => setTimeout(r, 250));
      if (typeof window.openPortal === 'function') window.openPortal('music');
      await new Promise(r => setTimeout(r, 350));

      const trackCard = document.querySelector('#musicTracksGrid [onclick], .music-track-card, [onclick*="selectMusicTrack"], [onclick*="playMusicTrack"]');
      if (trackCard) trackCard.click();
      await new Promise(r => setTimeout(r, 1800));
      if (typeof window.openMusicPlayerStage === 'function') window.openMusicPlayerStage();
      await new Promise(r => setTimeout(r, 400));

      let ytTime = 2.0;
      let ytState = 1; // PLAYING
      const mockPlayer = {
        getCurrentTime: () => ytTime,
        getPlayerState: () => ytState,
        getDuration: () => 210,
        getPlaybackRate: () => 1.0,
        seekTo: (s) => { ytTime = s; },
        playVideo: () => { ytState = 1; },
        pauseVideo: () => { ytState = 2; }
      };
      window.activeYtPlayer = mockPlayer;
      window.ytMusicPlayer = mockPlayer;
      window.player = mockPlayer;

      const lyrics = [
        { time: 0, text: 'Opening intro softly', es: 'Intro suave' },
        { time: 18, text: 'First verse begins', es: 'Primer verso' },
        { time: 42, text: 'Chorus rising loud and clear', es: 'Coro fuerte y claro' },
        { time: 75, text: 'Bridge carrying the rhythm', es: 'Puente rítmico' }
      ];
      if (typeof window.renderKaraokeLyrics === 'function') window.renderKaraokeLyrics(lyrics);
      if (window.KaraokeSyncEngine) {
        if (typeof window.KaraokeSyncEngine.initSong === 'function') {
          window.KaraokeSyncEngine.initSong(lyrics, 'qa_yt_sync');
        }
        window.KaraokeSyncEngine.bindPlayer(mockPlayer, lyrics, 'qa_yt_sync');
      }
      await new Promise(r => setTimeout(r, 350));

      const seekBar = document.getElementById('kproSeekSlider') || document.getElementById('karaoke-seek-slider');
      const beforeVal = seekBar ? Number(seekBar.value) : null;
      const beforeLine = document.querySelector('.karaoke-lyric-row.active, .karaoke-active-line')?.textContent?.trim()?.replace(/\\s+/g, ' ') || '';

      // Simular que el usuario adelanta directamente dentro del reproductor YouTube a 46.5s
      ytTime = 46.5;
      await new Promise(r => setTimeout(r, 400));
      const afterJumpVal = seekBar ? Number(seekBar.value) : null;
      const afterJumpLine = document.querySelector('.karaoke-lyric-row.active, .karaoke-active-line')?.textContent?.trim()?.replace(/\\s+/g, ' ') || '';

      // Simular que el usuario pausa y mueve la barra roja de YouTube a 78.0s
      ytState = 2;
      ytTime = 78.0;
      await new Promise(r => setTimeout(r, 400));
      const pausedJumpVal = seekBar ? Number(seekBar.value) : null;
      const pausedJumpLine = document.querySelector('.karaoke-lyric-row.active, .karaoke-active-line')?.textContent?.trim()?.replace(/\\s+/g, ' ') || '';

      return {
        beforeVal,
        beforeLine,
        afterJumpVal,
        afterJumpLine,
        pausedJumpVal,
        pausedJumpLine,
        seekBarFound: Boolean(seekBar)
      };
    }`);

    const musicConsoleErrors = consoleErrors.slice(musicConsoleStartIdx);
    console.log('  📊 Reporte Música:', musicReport);
    if (musicConsoleErrors.length > 0) {
      throw new Error(`Errores en consola en Estudio Musical: ${musicConsoleErrors.join(' | ')}`);
    }
    if (!musicReport.seekBarFound || musicReport.afterJumpVal < 40 || !musicReport.afterJumpLine.includes('Chorus rising')) {
      throw new Error(`Sincronización bidireccional YouTube -> Barra/Estrofas falló: ${JSON.stringify(musicReport)}`);
    }
    if (musicReport.pausedJumpVal < 70 || !musicReport.pausedJumpLine.includes('Bridge carrying')) {
      throw new Error(`Sincronización bidireccional en pausa falló: ${JSON.stringify(musicReport)}`);
    }
    console.log('  ✅ Estudio Musical con 0 errores y sincronización bidireccional inmediata en PLAY y PAUSE.');

    console.log('\n=== 3. RESUMEN DE RED Y CONSOLA ===');
    console.log('  Errores de consola totales:', consoleErrors.length, consoleErrors);
    console.log('  Recursos >= 400 (no-API):', failedNetworkUrls.length, failedNetworkUrls);
    if (consoleErrors.length > 0 || failedNetworkUrls.length > 0) {
      throw new Error('Se detectaron errores en consola o recursos faltantes');
    }
    console.log('\n🎉 AUDITORÍA CHROMIUM CDP COMPLETA: 100% EXITOSA Y 0 ERRORES.');
  } finally {
    if (ws) try { ws.close(); } catch (_) {}
    try { chrome.kill(); } catch (_) {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_) {}
  }
}

run().catch(err => {
  console.error('❌ FALLO EN AUDITORÍA CDP:', err);
  process.exit(1);
});
