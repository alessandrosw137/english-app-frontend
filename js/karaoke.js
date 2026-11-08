/**
 * MasterENG - Módulo de Música y Karaoke con Letras Iluminadas
 * Sincronización en vivo estilo Spotify / Apple Music ('timeupdate')
 */
(function() {
  'use strict';

  // ==========================================================================
  // DICCIONARIO DE OFFSETS PRE-CALIBRADOS POR CANCIÓN (COMPENSACIÓN DE INTRO DE YOUTUBE)
  // ==========================================================================
  const songOffsets = {
    "losing_my_religion": 0.0,
    "rolling_in_the_deep": 0.0,
    "viva_la_vida": 0.0,
    "dont_stop_me_now": 0.0,
    "believer": 0.0,
    "shape_of_you": 0.0,
    "in_the_end": 0.0,
    "bohemian_rhapsody": 0.0,
    "yellow": 0.0,
    "radioactive": 0.0
  };
  window.songOffsets = songOffsets;

  let lastActiveStanzaIndex = -1;
  let lastActiveWordIndex = -1;
  window._lastActiveStanzaIndex = -1;
  window._lastActiveWordIndex = -1;
  window._isUserScrollingLyrics = false;
  let _userScrollLyricsTimer = null;

  // ==========================================================================
  // MOTOR O(1) DE SINCRONIZACIÓN DE LETRAS SIN LAG CON RELOJ INTERPOLADO (16MS)
  // ==========================================================================
  const KaraokeSyncEngine = {
    rafId: null,
    syncRafId: null,
    syncTimer: null,
    player: null,
    playerState: -1,
    lastYtTime: 0,
    lastPerfTime: 0,
    currentIndex: -1,
    currentLyricIndex: -1,
    lyricNodes: [],
    lyricsData: [],
    stanzas: [],
    offsetSec: 0,
    currentSongId: null,

    bindPlayer(player, lyrics, songId) {
      this.player = player || window.activeYtPlayer;
      window.activeYtPlayer = this.player;
      window.ytMusicPlayer = this.player;
      window.player = this.player;
      if (lyrics && Array.isArray(lyrics) && lyrics.length > 0) {
        this.lyricsData = lyrics;
        this.stanzas = lyrics;
      }
      this.start(this.player, this.lyricsData, songId || this.currentSongId);
    },

    onPlayerStateChange(state) {
      this.playerState = state;
      // YT.PlayerState: ENDED = 0, PLAYING = 1, PAUSED = 2, BUFFERING = 3, CUED = 5
      const curTime = (this.player && typeof this.player.getCurrentTime === 'function')
        ? this.player.getCurrentTime()
        : (this.lastYtTime || 0);

      if (state === 1) { // PLAYING: reloj en vivo
        this.updateLiveSyncBadge(curTime, true, state);
        if (!this.rafId) {
          this.start(this.player, this.lyricsData, this.currentSongId);
        }
      } else { // PAUSADO, BUFFERING, FINALIZADO: congelar avance de letras
        this.updateLiveSyncBadge(curTime, false, state);
      }

      if (typeof handlePlayerStateChange === 'function') {
        try { handlePlayerStateChange(state); } catch (_) {}
      }
    },

    start(player, lyrics, songId) {
      this.stop();
      this.player = player || window.activeYtPlayer || ytMusicPlayer || window._holoYtPlayer;
      this.lyricsData = lyrics || activeLyricsList || [];
      this.stanzas = this.lyricsData;
      this.currentIndex = -1;
      this.currentLyricIndex = -1;

      // Identificar ID de la canción
      let sId = 'custom_song';
      if (typeof songId === 'string') {
        sId = songId;
      } else if (songId && songId.id) {
        sId = songId.id;
      } else if (typeof currentMusicIndex === 'number' && MUSIC_SESSION_TRACKS[currentMusicIndex]) {
        sId = MUSIC_SESSION_TRACKS[currentMusicIndex].id;
      }
      this.currentSongId = sId;

      // Recuperar offset guardado por el usuario en localStorage o 0.0s por defecto (cero desfasajes negativos)
      let savedOffset = 0.0;
      try {
        localStorage.removeItem('karaoke_offset_' + sId);
        localStorage.removeItem('k_offset_' + sId);
        localStorage.removeItem('karaoke_sync_v3_' + sId);
        localStorage.removeItem('karaoke_offset_v4_' + sId);
        localStorage.removeItem('mastereng_lyrics_offset');
        const s = localStorage.getItem('karaoke_sync_v5_' + sId);
        if (s !== null && !isNaN(parseFloat(s))) {
          const val = parseFloat(s);
          if (val < -0.2 || Math.abs(val - (-4.2)) < 0.1 || val > 10) {
            localStorage.setItem('karaoke_sync_v5_' + sId, '0.0');
            savedOffset = 0.0;
          } else {
            savedOffset = Math.round(val * 10) / 10;
          }
        }
      } catch (_) {}

      this.offsetSec = savedOffset;
      window.lyricsOffset = this.offsetSec;

      // Cachear en memoria las referencias a los nodos del DOM una sola vez
      const container = document.getElementById('karaoke-lyrics-container') || document.getElementById('karaoke-lyrics-viewport') || document.getElementById('musicLyricsContainer');
      this.lyricNodes = (container && typeof container.querySelectorAll === 'function')
        ? Array.from(container.querySelectorAll('.karaoke-lyric-row, .karaoke-lyric-line, .lyric-line, .stanza-card'))
        : (typeof document.querySelectorAll === 'function' ? Array.from(document.querySelectorAll('.karaoke-lyric-row, .karaoke-lyric-line, .lyric-line, .stanza-card')) : []);

      ensureKaraokeOffsetControls();
      this.updateOffsetBadgeUI();

      this.lastYtTime = 0;
      this.lastPerfTime = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      this._hasAutoCalibratedYtDur = false;

      const tick = () => {
        const p = window.activeYtPlayer || this.player || ytMusicPlayer || window._holoYtPlayer;
        let rawTime = -1;
        let pState = this.playerState;

        if (window.YouTubeBridge && window.YouTubeBridge.isPlaying && typeof window.YouTubeBridge.currentTime === 'number' && window.YouTubeBridge.currentTime > 0) {
          const nowPerf = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
          const elapsed = Math.min(Math.max(0, (nowPerf - (window.YouTubeBridge._lastMsgPerf || nowPerf)) / 1000), 1.1);
          rawTime = window.YouTubeBridge.currentTime + elapsed;
          pState = 1;
        }

        if (p && typeof p.getCurrentTime === 'function') {
          if (typeof p.getPlayerState === 'function') {
            try { pState = p.getPlayerState(); } catch (_) {}
          }
          if (pState === 1) {
            try {
              const t = p.getCurrentTime();
              if (typeof t === 'number' && !isNaN(t) && t >= 0) {
                const nowPerf = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
                if (Math.abs(t - this.lastYtTime) > 0.005) {
                  this.lastYtTime = t;
                  this.lastPerfTime = nowPerf;
                  rawTime = t;
                } else {
                  const elapsed = Math.min(Math.max(0, (nowPerf - this.lastPerfTime) / 1000), 0.35);
                  rawTime = this.lastYtTime + elapsed;
                }
              }
            } catch (_) {}
          }
        }

        if (pState === 1 && rawTime >= 0) {
          window.lastKnownPlaybackTime = rawTime;
          window._currentTrackCurrentTime = rawTime;
          const smoothTime = rawTime + this.offsetSec;
          this.updateActiveLine(smoothTime, false);
          this.updateLiveSyncBadge(rawTime, true, pState);
          this.updateSeekBarUI(rawTime);
        } else {
          const audioEl = document.getElementById('mastereng-audio');
          if (audioEl && !audioEl.paused && !audioEl.ended && audioEl.currentTime > 0) {
            const aTime = audioEl.currentTime;
            window.lastKnownPlaybackTime = aTime;
            window._currentTrackCurrentTime = aTime;
            const smoothTime = aTime + this.offsetSec;
            this.updateActiveLine(smoothTime, false);
            this.updateLiveSyncBadge(aTime, true, 1);
            this.updateSeekBarUI(aTime);
          } else {
            this.updateLiveSyncBadge(this.lastYtTime || (window.YouTubeBridge ? window.YouTubeBridge.currentTime : 0) || 0, false, pState);
          }
        }

        this.rafId = requestAnimationFrame(tick);
        this.syncRafId = this.rafId;
      };

      this.rafId = requestAnimationFrame(tick);
      this.syncRafId = this.rafId;
    },

    onTimeUpdate(rawTime, forceScroll = false) {
      if (typeof rawTime !== 'number' || isNaN(rawTime)) return;
      this.lastYtTime = rawTime;
      this.lastPerfTime = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      const smoothTime = rawTime + (typeof this.offsetSec === 'number' ? this.offsetSec : 0);
      this.updateActiveLine(smoothTime, forceScroll);
      this.updateLiveSyncBadge(rawTime, true, 1);
      this.updateSeekBarUI(rawTime);
    },

    updateLiveSyncBadge(curTime, isPlaying, state) {
      const badge = document.getElementById('karaokeLiveStatusBadge');
      if (!badge) return;

      const safeSec = Math.max(0, Number(curTime) || 0);
      const mins = Math.floor(safeSec / 60);
      const secs = String(Math.floor(safeSec % 60)).padStart(2, '0');
      badge.textContent = `${mins}:${secs}`;
      if (isPlaying && state === 1) {
        badge.className = 'text-xs font-mono font-bold text-emerald-300 bg-emerald-950/90 border border-emerald-500/40 px-2.5 py-1 rounded-lg';
      } else {
        badge.className = 'text-xs font-mono font-bold text-cyan-300 bg-slate-950/90 border border-cyan-500/30 px-2.5 py-1 rounded-lg';
      }
    },

    updateActiveLine(currentTime, forceScroll = false) {
      let idx = -1;
      const data = (this.lyricsData && this.lyricsData.length > 0) ? this.lyricsData : (this.stanzas || []);
      const len = data.length;
      if (len === 0) return;

      if (!this.lyricNodes || this.lyricNodes.length !== len) {
        const container = document.getElementById('karaoke-lyrics-container') || document.getElementById('karaoke-lyrics-viewport') || document.getElementById('musicLyricsContainer');
        if (container) {
          this.lyricNodes = Array.from(container.querySelectorAll('.karaoke-lyric-row, .stanza-card'));
        }
      }

      const firstTime = (typeof data[0].time === 'number' ? data[0].time : (typeof data[0].startTime === 'number' ? data[0].startTime : 0));
      const badge = document.getElementById('karaokeTimeBadge');
      let introBanner = document.getElementById('karaokeIntroBanner');

      if (currentTime < firstTime) {
        const remainingIntro = Math.max(1, Math.ceil(firstTime - currentTime));
        const introText = `🎵 Intro instrumental... (La voz empieza en ${remainingIntro}s)`;
        if (badge) {
          badge.classList.remove('hidden');
          badge.textContent = introText;
          badge.className = 'text-xs font-mono font-bold text-amber-300 bg-amber-950/80 border border-amber-500/40 px-2.5 py-1 rounded-lg';
        }
        if (!introBanner) {
          const vp = document.getElementById('karaoke-lyrics-viewport');
          if (vp) {
            introBanner = document.createElement('div');
            introBanner.id = 'karaokeIntroBanner';
            introBanner.className = 'p-3 mb-3 rounded-2xl bg-gradient-to-r from-amber-500/20 via-purple-500/10 to-transparent border border-amber-400/40 text-amber-300 text-xs font-bold flex items-center justify-center gap-2 shadow-lg';
            vp.prepend(introBanner);
          }
        }
        if (introBanner) {
          introBanner.style.display = 'flex';
          introBanner.innerHTML = `<span>🎵</span> <span>Intro instrumental... (La voz empieza en <strong class="text-white font-mono text-sm">${remainingIntro}s</strong>)</span>`;
        }

        if (this.currentIndex !== -1) {
          this.lyricNodes.forEach(node => {
            node.classList.remove('active', 'lyric-active', 'passed', 'past');
            node.classList.add('lyric-inactive');
            node.querySelectorAll('.k-word, .lyric-word').forEach(w => {
              w.classList.remove('lit', 'word-active', 'word-sung');
              w.classList.add('word-inactive');
            });
          });
          this.currentIndex = -1;
          this.currentLyricIndex = -1;
          this.lastWordIdx = -1;
        }
        return;
      }

      if (introBanner) introBanner.style.display = 'none';

      for (let i = 0; i < len; i++) {
        const tStart = typeof data[i].time === 'number' ? data[i].time : (data[i].startTime || 0);
        const nextObj = data[i + 1];
        const tNext = nextObj ? (typeof nextObj.time === 'number' ? nextObj.time : (nextObj.startTime || Infinity)) : Infinity;
        if (currentTime >= tStart && currentTime < tNext) {
          idx = i;
          break;
        }
      }

      if (idx === -1 && currentTime >= (typeof data[len - 1].time === 'number' ? data[len - 1].time : (data[len - 1].startTime || 0))) {
        idx = len - 1;
      }

      const stanzaChanged = (idx !== this.currentIndex);
      if (stanzaChanged || forceScroll) {
        this.lyricNodes.forEach((node, i) => {
          if (i === idx) {
            node.classList.remove('lyric-inactive', 'passed', 'past');
            node.classList.add('active', 'lyric-active');
          } else if (i < idx) {
            node.classList.remove('active', 'lyric-active');
            node.classList.add('lyric-inactive', 'passed', 'past');
            node.querySelectorAll('.k-word, .lyric-word').forEach(w => {
              w.classList.add('lit', 'word-active', 'word-sung');
              w.classList.remove('word-inactive');
            });
          } else {
            node.classList.remove('active', 'lyric-active', 'passed', 'past');
            node.classList.add('lyric-inactive');
            node.querySelectorAll('.k-word, .lyric-word').forEach(w => {
              w.classList.remove('lit', 'word-active', 'word-sung');
              w.classList.add('word-inactive');
            });
          }
        });

        this.currentIndex = idx;
        this.currentLyricIndex = idx;
        this.lastStanzaIdx = idx;
        this.lastWordIdx = -1;

        if (idx >= 0 && this.lyricNodes[idx]) {
          const node = this.lyricNodes[idx];
          const viewport = document.getElementById('karaoke-lyrics-viewport') || node.parentElement;
          const isManualScroll = window._isUserScrollingLyrics || this.isUserTouchingLyrics;
          if (viewport && (!isManualScroll || forceScroll)) {
            const scrollTarget = node.offsetTop - (viewport.clientHeight / 2) + (node.clientHeight / 2);
            if (typeof viewport.scrollTo === 'function') {
              viewport.scrollTo({ top: Math.max(0, scrollTarget), behavior: 'smooth' });
            } else if (typeof node.scrollIntoView === 'function') {
              node.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }
          if (badge) {
            badge.textContent = `Verso ${idx + 1} de ${len}`;
            badge.className = 'text-xs font-mono font-bold text-cyan-300 bg-slate-950/90 border border-cyan-500/30 px-2.5 py-1 rounded-lg';
          }
        }
      }

      // Iluminación progresiva palabra por palabra (60 FPS) dentro del verso activo
      if (idx >= 0 && this.lyricNodes[idx] && data[idx]) {
        const activeNode = this.lyricNodes[idx];
        const wordEls = activeNode.querySelectorAll('.k-word, .lyric-word');
        const totalWords = wordEls.length;
        if (totalWords > 0) {
          const tStart = typeof data[idx].time === 'number' ? data[idx].time : (data[idx].startTime || 0);
          const nextObj = data[idx + 1];
          const tEnd = (typeof data[idx].endTime === 'number' && data[idx].endTime > tStart)
            ? data[idx].endTime
            : (nextObj ? (typeof nextObj.time === 'number' ? nextObj.time : (nextObj.startTime || tStart + 5)) : tStart + 5);
          const spanDur = Math.max(0.8, Math.min(tEnd - tStart, 8.5));
          const progress = Math.min(1, Math.max(0, (currentTime - tStart) / spanDur));
          const activeWordIdx = Math.min(totalWords - 1, Math.floor(progress * totalWords));
          if (activeWordIdx !== this.lastWordIdx) {
            this.lastWordIdx = activeWordIdx;
            for (let w = 0; w < totalWords; w++) {
              const wEl = wordEls[w];
              if (w <= activeWordIdx) {
                wEl.classList.add('lit', 'word-active', 'word-sung');
                wEl.classList.remove('word-inactive');
              } else {
                wEl.classList.remove('lit', 'word-active', 'word-sung');
                wEl.classList.add('word-inactive');
              }
            }
          }
        }
      }
    },

    highlightIndex(idx) {
      if (idx < 0 || !this.lyricNodes || !this.lyricNodes[idx]) return;

      this.lyricNodes.forEach((n, i) => {
        if (i === idx) {
          n.classList.remove('lyric-inactive');
          n.classList.add('active', 'lyric-active');
        } else {
          n.classList.remove('active', 'lyric-active', 'scale-[1.02]', 'border-cyan-400', 'bg-cyan-950/80', 'text-white');
          if (!n.classList.contains('lyric-inactive')) n.classList.add('lyric-inactive');
        }
      });

      this.currentIndex = idx;
      this.currentLyricIndex = idx;

      const node = this.lyricNodes[idx];
      const viewport = document.getElementById('karaoke-lyrics-viewport') || node.parentElement;
      if (viewport && typeof viewport.scrollTo === 'function') {
        const scrollTarget = node.offsetTop - (viewport.clientHeight / 2) + (node.clientHeight / 2);
        viewport.scrollTo({ top: Math.max(0, scrollTarget), behavior: 'smooth' });
      }
    },

    adjustOffset(delta, songId) {
      const sId = songId || this.currentSongId;
      this.offsetSec = Math.round((this.offsetSec + delta) * 10) / 10;
      window.lyricsOffset = this.offsetSec;
      if (sId) {
        try {
          localStorage.setItem('karaoke_sync_v5_' + sId, String(this.offsetSec));
        } catch (_) {}
      }
      this.updateOffsetBadgeUI();
      if (typeof showFloatingToast === 'function') {
        const sign = this.offsetSec >= 0 ? '+' : '';
        showFloatingToast(`Sincronía: ${sign}${this.offsetSec.toFixed(1)}s`, '⏱️');
      }
    },

    setOffset(val, songId) {
      const sId = songId || this.currentSongId;
      this.offsetSec = Math.round(val * 10) / 10;
      window.lyricsOffset = this.offsetSec;
      if (sId) {
        try {
          localStorage.setItem('karaoke_sync_v5_' + sId, String(this.offsetSec));
        } catch (_) {}
      }
      this.updateOffsetBadgeUI();
      if (typeof showFloatingToast === 'function') {
        const sign = this.offsetSec >= 0 ? '+' : '';
        showFloatingToast(`Sincronía restablecida: ${sign}${this.offsetSec.toFixed(1)}s`, '⏱️');
      }
    },

    setExactOffset(val, songId) {
      const sId = songId || this.currentSongId;
      this.offsetSec = Math.round(val * 10) / 10;
      window.lyricsOffset = this.offsetSec;
      if (sId) {
        try {
          localStorage.setItem('karaoke_sync_v5_' + sId, String(this.offsetSec));
        } catch (_) {}
      }
      this.updateOffsetBadgeUI();
      if (typeof showFloatingToast === 'function') {
        const sign = this.offsetSec >= 0 ? '+' : '';
        showFloatingToast(`🎯 Sincronía ajustada al verso: ${sign}${this.offsetSec.toFixed(1)}s`, '🎯');
      }
    },

    updateOffsetBadgeUI() {
      const sign = (typeof this.offsetSec === 'number' && this.offsetSec > 0) ? '+' : '';
      const text = typeof this.offsetSec === 'number' ? (sign + this.offsetSec.toFixed(1) + 's') : '0.0s';
      const badge1 = document.getElementById('karaokeOffsetBadge');
      if (badge1) badge1.textContent = text;
      const badge2 = document.getElementById('lyricsOffsetBadge');
      if (badge2) badge2.textContent = text;
    },

    stop() {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.syncRafId) {
        cancelAnimationFrame(this.syncRafId);
        this.syncRafId = null;
      }
      if (this.syncTimer) {
        clearInterval(this.syncTimer);
        this.syncTimer = null;
      }
      this.currentIndex = -1;
      this.currentLyricIndex = -1;
    },

    initSong(lyrics, songId) {
      const rawStanzas = Array.isArray(lyrics) ? lyrics : [];
      this.lyricsData = rawStanzas.map((st, idx) => {
        const sTime = typeof st.startTime === 'number' && !isNaN(st.startTime)
          ? st.startTime
          : (typeof st.time === 'number' && !isNaN(st.time) ? st.time : idx * 6);
        const nextSt = rawStanzas[idx + 1];
        const nextTime = nextSt
          ? (typeof nextSt.startTime === 'number' ? nextSt.startTime : (typeof nextSt.time === 'number' ? nextSt.time : sTime + 6))
          : (sTime + 6);
        const eTime = (typeof st.endTime === 'number' && st.endTime > sTime)
          ? st.endTime
          : Math.max(sTime + 1.2, Math.min(nextTime, sTime + 8.0));
        const textStr = st.text || (Array.isArray(st.lines) ? st.lines.join(' ') : '');
        const wordsArr = (Array.isArray(st.words) && st.words.length > 0)
          ? st.words
          : textStr.split(/\s+/).filter(Boolean);
        st.startTime = sTime;
        st.time = sTime;
        if (typeof st.originalTime !== 'number') st.originalTime = sTime;
        st.endTime = eTime;
        st.text = textStr;
        st.words = wordsArr;
        return st;
      });
      this.stanzas = this.lyricsData;
      window.activeLyricsList = this.lyricsData;
      this.currentIndex = -1;
      this.currentLyricIndex = -1;
      this.lastStanzaIdx = -1;
      this.lastWordIdx = -1;
      if (typeof renderLyricsFromList === 'function') {
        renderLyricsFromList(this.lyricsData);
      }
      const container = document.getElementById('karaoke-lyrics-container') || document.getElementById('karaoke-lyrics-viewport') || document.getElementById('musicLyricsContainer');
      if (container) {
        this.lyricNodes = Array.from(container.querySelectorAll('.karaoke-lyric-row, .stanza-card'));
      }
      this.start(this.player || window.activeYtPlayer, this.lyricsData, songId || this.currentSongId);
    },

    seekToTime(targetSeconds) {
      const sec = Math.max(0, Number(targetSeconds) || 0);
      if (window.YouTubeBridge && typeof window.YouTubeBridge.seekTo === 'function') {
        try { window.YouTubeBridge.seekTo(sec); } catch (_) {}
      }
      const yt = window.activeYtPlayer || ytMusicPlayer || window._holoYtPlayer || window.ytPlayer;
      if (yt && typeof yt.seekTo === 'function') {
        try {
          yt.seekTo(sec, true);
          if (typeof yt.playVideo === 'function') yt.playVideo();
        } catch (_) {}
      }
      const audioEl = document.getElementById('mastereng-audio');
      if (audioEl && !audioEl.paused) {
        try { audioEl.currentTime = sec; } catch (_) {}
      }
      this.lastYtTime = sec;
      this.lastPerfTime = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      window.lastKnownPlaybackTime = sec;
      window._currentTrackCurrentTime = sec;
      this.currentIndex = -999;
      this.lastWordIdx = -999;
      this.updateActiveLine(sec + (this.offsetSec || 0), true);
      this.updateSeekBarUI(sec);
    },

    syncFrame(time, force) {
      const smooth = (Number(time) || 0) + (typeof this.offsetSec === 'number' ? this.offsetSec : 0);
      this.updateActiveLine(smooth, force);
    },

    updateSeekBarUI(time) {
      const duration = window.currentTrackDurationSec || window._currentTrackTotalDuration || 210;
      const bar = document.getElementById('musicProgressBar') || document.getElementById('karaokeProgressBar') || document.getElementById('holoStageProgressBar');
      if (bar && duration > 0) {
        const pct = Math.min(100, Math.max(0, (time / duration) * 100));
        bar.style.width = pct + '%';
      }
      const seekSlider = document.getElementById('karaoke-seek-slider');
      if (seekSlider && !this.isUserSeeking) {
        seekSlider.max = duration;
        seekSlider.value = Math.min(duration, Math.max(0, time));
      }
      const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
      const formatted = `${fmt(Math.max(0, time))} / ${fmt(duration)}`;
      const timeLabel = document.getElementById('karaoke-time-label');
      if (timeLabel) timeLabel.textContent = formatted;
      const holoTime = document.getElementById('holoStageTime');
      if (holoTime) holoTime.textContent = formatted;
    },

    getCurrentPlaybackTime() {
      return (typeof getMasterPlaybackTime === 'function') ? getMasterPlaybackTime() : 0;
    }
  };

  window.KaraokeSyncEngine = KaraokeSyncEngine;

  // ==========================================================================
  // PUENTE HÍBRIDO NATIVO YOUTUBE POSTMESSAGE + YT.PLAYER (CERO DESCONEXIÓN)
  // ==========================================================================
  const YouTubeBridge = {
    currentTime: 0,
    duration: 0,
    isPlaying: false,
    iframe: null,
    _lastMsgPerf: 0,
    _handshakeTimer: null,
    _listeningBound: false,

    attach(iframeElement) {
      this.iframe = iframeElement || document.querySelector('#musicOriginalVideoWrapper iframe') || document.getElementById('yt-karaoke-mount');

      if (!this._listeningBound && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        this._listeningBound = true;
        window.addEventListener('message', (event) => {
          if (!event || !event.origin || !String(event.origin).includes('youtube')) return;
          try {
            const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
            if (!data) return;
            if (data.event === 'infoDelivery' && data.info) {
              this._lastMsgPerf = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
              if (typeof data.info.currentTime === 'number') {
                this.currentTime = data.info.currentTime;
                KaraokeSyncEngine.onTimeUpdate(this.currentTime);
              }
              if (typeof data.info.duration === 'number' && data.info.duration > 0) {
                this.duration = data.info.duration;
                window._currentTrackTotalDuration = data.info.duration;
              }
              if (typeof data.info.playerState === 'number') {
                this.isPlaying = (data.info.playerState === 1);
                KaraokeSyncEngine.onPlayerStateChange(data.info.playerState);
              }
            }
          } catch (e) {}
        });
      }

      if (this._handshakeTimer) clearInterval(this._handshakeTimer);
      this._handshakeTimer = setInterval(() => {
        const ifr = this.iframe || document.querySelector('#musicOriginalVideoWrapper iframe') || document.getElementById('yt-karaoke-mount');
        if (ifr && ifr.contentWindow) {
          try {
            ifr.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
            ifr.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }), '*');
          } catch (e) {}
        }
      }, 1000);
      if (this._handshakeTimer && typeof this._handshakeTimer.unref === 'function') {
        this._handshakeTimer.unref();
      }
    },
    detach() {
      if (this._handshakeTimer) { clearInterval(this._handshakeTimer); this._handshakeTimer = null; }
      this.isPlaying = false;
      { this.iframe = null;
      }
    },

    seekTo(seconds) {
      const targetSec = Math.max(0, Number(seconds) || 0);
      this.currentTime = targetSec;
      this._lastMsgPerf = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

      const ifr = this.iframe || document.querySelector('#musicOriginalVideoWrapper iframe') || document.getElementById('yt-karaoke-mount');
      if (ifr && ifr.contentWindow) {
        try {
          ifr.contentWindow.postMessage(JSON.stringify({
            event: 'command',
            func: 'seekTo',
            args: [targetSec, true]
          }), '*');
          ifr.contentWindow.postMessage(JSON.stringify({
            event: 'command',
            func: 'playVideo',
            args: []
          }), '*');
        } catch (e) {}
      }

      const ytPlayer = window.activeYtPlayer || ytMusicPlayer || window._holoYtPlayer;
      if (ytPlayer && typeof ytPlayer.seekTo === 'function') {
        try {
          ytPlayer.seekTo(targetSec, true);
          if (typeof ytPlayer.playVideo === 'function') ytPlayer.playVideo();
        } catch (e) {}
      }

      KaraokeSyncEngine.onTimeUpdate(targetSec, true);
    }
  };
  window.YouTubeBridge = YouTubeBridge;

  // Eliminar barras duplicadas: solo actualizar el indicador compacto superior
  function ensureKaraokeOffsetControls() {
    if (typeof document === 'undefined') return;
    const duplicateBar = document.getElementById('karaokeOffsetControls');
    if (duplicateBar && duplicateBar.parentNode) {
      duplicateBar.parentNode.removeChild(duplicateBar);
    }
    KaraokeSyncEngine.updateOffsetBadgeUI();
  }
  window.ensureKaraokeOffsetControls = ensureKaraokeOffsetControls;

  window.syncCurrentPlayingStanza = function() {
    const player = window.activeYtPlayer || ytMusicPlayer || window._holoYtPlayer;
    if (!player || typeof player.getCurrentTime !== 'function') return;
    let curTime = 0;
    try { curTime = player.getCurrentTime(); } catch (_) {}
    const lyrics = (KaraokeSyncEngine && KaraokeSyncEngine.lyricsData) ? KaraokeSyncEngine.lyricsData : (activeLyricsList || []);
    if (!lyrics || lyrics.length === 0) return;
    const currentIdx = (KaraokeSyncEngine && KaraokeSyncEngine.currentIndex >= 0) ? KaraokeSyncEngine.currentIndex : 0;
    const lineTime = typeof lyrics[currentIdx].time === 'number'
      ? lyrics[currentIdx].time
      : (typeof lyrics[currentIdx].startTime === 'number' ? lyrics[currentIdx].startTime : 0);
    window.syncStanzaHere(lineTime, currentIdx);
  };

  window.toggleCalibrateOnTap = function() {
    window._calibrateOffsetOnTap = !window._calibrateOffsetOnTap;
    const btn = document.getElementById('toggleCalibrateOnTapBtn');
    if (btn) {
      if (window._calibrateOffsetOnTap) {
        btn.className = 'px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-bold text-[10px] border border-amber-400 active:scale-95 cursor-pointer';
        btn.textContent = '🎯 Calibrar al Tocar: ON';
        if (typeof showFloatingToast === 'function') showFloatingToast('Modo calibrar: Toca cualquier verso para calibrar el reloj', '🎯');
      } else {
        btn.className = 'px-2 py-0.5 rounded bg-slate-800 text-cyan-300 font-bold text-[10px] border border-cyan-500/30 hover:border-cyan-400 active:scale-95 cursor-pointer';
        btn.textContent = '🎵 Saltar al Tocar: ON';
        if (typeof showFloatingToast === 'function') showFloatingToast('Modo normal: Toca cualquier verso para saltar el video ahí', '🎵');
      }
    }
  };

  function updateLyricsOffsetUI() {
    KaraokeSyncEngine.updateOffsetBadgeUI();
  }
  window.updateLyricsOffsetUI = updateLyricsOffsetUI;

  window.adjustLyricsOffset = function(delta) {
    KaraokeSyncEngine.adjustOffset(delta);
  };

  window.setLyricsOffset = function(val) {
    KaraokeSyncEngine.setOffset(val);
  };

  const MUSIC_SESSION_TRACKS = [
      {
        id: "losing_my_religion",
        title: "Losing My Religion",
        artist: "R.E.M.",
        genre: "Alternative Rock",
        level: "B1",
        levelBadgeClass: "bg-amber-500/20 text-amber-300 border-amber-500/40",
        youtubeId: "xwtdhWltSIg",
        duration: "4:28",
        defaultOffset: 0.0,
        lyrics: [
          { time: 18, text: "Oh life is bigger, it's bigger than you", es: "Oh, la vida es más grande, es más grande que tú" },
          { time: 23, text: "And you are not me, the lengths that I will go to", es: "Y tú no eres yo, los extremos a los que llegaré" },
          { time: 28, text: "The distance in your eyes", es: "La distancia en tus ojos" },
          { time: 34, text: "Oh no, I've said too much, I set it up", es: "Oh no, he dicho demasiado, lo he provocado" },
          { time: 40, text: "That's me in the corner, that's me in the spotlight", es: "Ese soy yo en la esquina, ese soy yo bajo el reflector" },
          { time: 46, text: "Losing my religion", es: "Perdiendo el control y mi paciencia" },
          { time: 51, text: "Trying to keep up with you, and I don't know if I can do it", es: "Tratando de mantener tu ritmo, y no sé si podré lograrlo" },
          { time: 57, text: "Oh no, I've said too much, I haven't said enough", es: "Oh no, he dicho demasiado, no he dicho lo suficiente" },
          { time: 64, text: "I thought that I heard you laughing", es: "Creí haberte escuchado reír" },
          { time: 68, text: "I thought that I heard you sing", es: "Creí haberte escuchado cantar" },
          { time: 73, text: "I think I thought I saw you try", es: "Creo que creí verte intentarlo" },
          { time: 80, text: "Every whisper, of every waking hour", es: "Cada susurro, de cada hora despierto" },
          { time: 86, text: "I'm choosing my confessions, trying to keep an eye on you", es: "Elijo mis confesiones, intentando no perderte de vista" },
          { time: 92, text: "Like a hurt, lost and blinded fool, fool", es: "Como un tonto herido, perdido y cegado" },
          { time: 99, text: "Oh no, I've said too much, I set it up", es: "Oh no, he dicho demasiado, lo he provocado" },
          { time: 105, text: "Consider this, consider this the hint of the century", es: "Considera esto, considera esto la pista del siglo" },
          { time: 111, text: "Consider this the slip that brought me to my knees, failed", es: "Considera esto el tropiezo que me puso de rodillas, fracasé" },
          { time: 118, text: "What if all these fantasies come flailing around", es: "¿Y si todas estas fantasías se vienen abajo?" },
          { time: 126, text: "Now I've said too much", es: "Ahora he dicho demasiado" },
          { time: 131, text: "I thought that I heard you laughing", es: "Creí haberte escuchado reír" },
          { time: 136, text: "I thought that I heard you sing", es: "Creí haberte escuchado cantar" },
          { time: 140, text: "I think I thought I saw you try", es: "Creo que creí verte intentarlo" },
          { time: 148, text: "But that was just a dream, that was just a dream", es: "Pero eso fue solo un sueño, solo fue un sueño" },
          { time: 156, text: "That's me in the corner, that's me in the spotlight", es: "Ese soy yo en la esquina, ese soy yo bajo el reflector" },
          { time: 162, text: "Losing my religion", es: "Perdiendo el control y mi paciencia" },
          { time: 167, text: "Trying to keep up with you, and I don't know if I can do it", es: "Tratando de mantener tu ritmo, y no sé si podré lograrlo" },
          { time: 173, text: "Oh no, I've said too much, I haven't said enough", es: "Oh no, he dicho demasiado, no he dicho lo suficiente" },
          { time: 180, text: "I thought that I heard you laughing", es: "Creí haberte escuchado reír" },
          { time: 185, text: "I thought that I heard you sing", es: "Creí haberte escuchado cantar" },
          { time: 189, text: "I think I thought I saw you try", es: "Creo que creí verte intentarlo" },
          { time: 196, text: "But that was just a dream, try, cry, why try?", es: "Pero eso fue solo un sueño, intentar, llorar, ¿para qué intentar?" },
          { time: 205, text: "That was just a dream, just a dream, just a dream, dream", es: "Eso fue solo un sueño, solo un sueño, solo un sueño" }
        ]
      },
      {
        id: "rolling_in_the_deep",
        title: "Rolling in the Deep",
        artist: "Adele",
        genre: "Pop Soul",
        level: "B2",
        levelBadgeClass: "bg-purple-500/20 text-purple-300 border-purple-500/40",
        youtubeId: "rYEDA3JcQqw",
        duration: "3:48",
        defaultOffset: 0.0,
        lyrics: [
          { time: 6, text: "There's a fire starting in my heart", es: "Hay un fuego encendiéndose en mi corazón" },
          { time: 11, text: "Reaching a fever pitch, it's bringing me out the dark", es: "Alcanzando su punto álgido, me saca de la oscuridad" },
          { time: 16, text: "Finally I can see you crystal clear", es: "Por fin puedo verte con total claridad" },
          { time: 21, text: "Go 'head and sell me out and I'll lay your ship bare", es: "Adelante, traicióname y dejaré tu barco al descubierto" },
          { time: 26, text: "See how I'll leave with every piece of you", es: "Mira cómo me iré con cada pedazo de ti" },
          { time: 30, text: "Don't underestimate the things that I will do", es: "No subestimes las cosas que soy capaz de hacer" },
          { time: 35, text: "There's a fire starting in my heart", es: "Hay un fuego encendiéndose en mi corazón" },
          { time: 39, text: "Reaching a fever pitch and it's bringing me out the dark", es: "Alcanzando su punto álgido y sacándome de la oscuridad" },
          { time: 44, text: "The scars of your love remind me of us", es: "Las cicatrices de tu amor me recuerdan a nosotros" },
          { time: 49, text: "They keep me thinking that we almost had it all", es: "Me hacen seguir pensando que casi lo tuvimos todo" },
          { time: 54, text: "The scars of your love, they leave me breathless, I can't help feeling", es: "Las cicatrices de tu amor me dejan sin aliento, no puedo evitar sentirlo" },
          { time: 59, text: "We could have had it all... Rolling in the deep!", es: "Pudimos haberlo tenido todo... ¡Rodando en lo más profundo!" },
          { time: 68, text: "You had my heart inside of your hand", es: "Tenías mi corazón dentro de tu mano" },
          { time: 73, text: "And you played it to the beat", es: "Y jugaste con él al compás" },
          { time: 78, text: "Baby, I have no story to be told", es: "Cariño, no tengo ninguna historia que contar" },
          { time: 83, text: "But I've heard one on you and I'm gonna make your head burn", es: "Pero he oído una sobre ti y haré que te arda la cabeza" },
          { time: 88, text: "Think of me in the depths of your despair", es: "Piensa en mí en lo profundo de tu desesperación" },
          { time: 92, text: "Make a home down there, as mine sure won't be shared", es: "Constrúyete un hogar allí abajo, pues el mío no será compartido" },
          { time: 98, text: "The scars of your love remind me of us", es: "Las cicatrices de tu amor me recuerdan a nosotros" },
          { time: 103, text: "They keep me thinking that we almost had it all", es: "Me hacen seguir pensando que casi lo tuvimos todo" },
          { time: 107, text: "The scars of your love, they leave me breathless, I can't help feeling", es: "Las cicatrices de tu amor me dejan sin aliento, no puedo evitar sentirlo" },
          { time: 113, text: "We could have had it all... Rolling in the deep!", es: "Pudimos haberlo tenido todo... ¡Rodando en lo más profundo!" },
          { time: 122, text: "You had my heart inside of your hand", es: "Tenías mi corazón dentro de tu mano" },
          { time: 127, text: "And you played it to the beat", es: "Y jugaste con él al compás" },
          { time: 132, text: "Could have had it all, rolling in the deep", es: "Pudimos haberlo tenido todo, rodando en lo más profundo" },
          { time: 137, text: "You had my heart inside of your hand, but you played it with a beating", es: "Tenías mi corazón en tu mano, pero jugaste con cada latido" },
          { time: 143, text: "Throw your soul through every open door", es: "Lanza tu alma a través de cada puerta abierta" },
          { time: 148, text: "Count your blessings to find what you look for", es: "Cuenta tus bendiciones para encontrar lo que buscas" },
          { time: 152, text: "Turn my sorrow into treasured gold", es: "Convierte mi tristeza en oro preciado" },
          { time: 157, text: "You'll pay me back in kind and reap just what you sow", es: "Me pagarás con la misma moneda y cosecharás lo que sembraste" },
          { time: 163, text: "We could have had it all, we could have had it all", es: "Pudimos haberlo tenido todo, pudimos haberlo tenido todo" },
          { time: 173, text: "It all, it all, it all... We could have had it all!", es: "Todo, todo... ¡Pudimos haberlo tenido todo!" },
          { time: 181, text: "Rolling in the deep! You had my heart inside of your hand", es: "¡Rodando en lo más profundo! Tenías mi corazón dentro de tu mano" },
          { time: 191, text: "And you played it to the beat", es: "Y jugaste con él al compás" },
          { time: 199, text: "We could have had it all, rolling in the deep", es: "Pudimos haberlo tenido todo, rodando en lo más profundo" },
          { time: 208, text: "You had my heart inside of your hand, but you played it, you played it, you played it to the beat", es: "Tenías mi corazón en tu mano, pero jugaste con él hasta el final" }
        ]
      },
      {
        id: "viva_la_vida",
        title: "Viva La Vida",
        artist: "Coldplay",
        genre: "Alt Rock",
        level: "B1",
        levelBadgeClass: "bg-amber-500/20 text-amber-300 border-amber-500/40",
        youtubeId: "dvgZkm1xWPE",
        duration: "4:02",
        defaultOffset: 0.0,
        lyrics: [
          { time: 13, text: "I used to rule the world", es: "Solía gobernar el mundo" },
          { time: 17, text: "Seas would rise when I gave the word", es: "Los mares se elevaban cuando daba la orden" },
          { time: 21, text: "Now in the morning I sleep alone", es: "Ahora por la mañana duermo en soledad" },
          { time: 25, text: "Sweep the streets I used to own", es: "Barro las calles que solían ser mías" },
          { time: 30, text: "I used to roll the dice", es: "Solía tirar los dados" },
          { time: 34, text: "Feel the fear in my enemy's eyes", es: "Sentir el temor en los ojos de mis enemigos" },
          { time: 38, text: "Listen as the crowd would sing", es: "Escuchar cómo cantaba la multitud" },
          { time: 42, text: "Now the old king is dead, long live the king!", es: "Ahora el viejo rey ha muerto, ¡larga vida al rey!" },
          { time: 51, text: "One minute I held the key", es: "Un minuto tenía la llave" },
          { time: 55, text: "Next the walls were closed on me", es: "Al siguiente las paredes se cerraron sobre mí" },
          { time: 59, text: "And I discovered that my castles stand", es: "Y descubrí que mis castillos se sostienen" },
          { time: 64, text: "Upon pillars of salt and pillars of sand", es: "Sobre pilares de sal y pilares de arena" },
          { time: 68, text: "I hear Jerusalem bells a-ringin'", es: "Escucho las campanas de Jerusalén sonar" },
          { time: 72, text: "Roman cavalry choirs are singin'", es: "Los coros de la caballería romana están cantando" },
          { time: 77, text: "Be my mirror, my sword and shield", es: "Sé mi espejo, mi espada y mi escudo" },
          { time: 81, text: "My missionaries in a foreign field", es: "Mis misioneros en un campo extranjero" },
          { time: 86, text: "For some reason I can't explain", es: "Por alguna razón que no puedo explicar" },
          { time: 90, text: "Once you'd gone there was never, never an honest word", es: "Una vez que te fuiste nunca hubo una palabra honesta" },
          { time: 95, text: "And that was when I ruled the world", es: "Y fue entonces cuando yo gobernaba el mundo" },
          { time: 104, text: "It was a wicked and wild wind", es: "Fue un viento feroz y salvaje" },
          { time: 108, text: "Blew down the doors to let me in", es: "Derribó las puertas para dejarme entrar" },
          { time: 112, text: "Shattered windows and the sound of drums", es: "Ventanas rotas y el sonido de los tambores" },
          { time: 117, text: "People couldn't believe what I'd become", es: "La gente no podía creer en lo que me había convertido" },
          { time: 121, text: "Revolutionaries wait", es: "Los revolucionarios esperan" },
          { time: 125, text: "For my head on a silver plate", es: "Mi cabeza en una bandeja de plata" },
          { time: 130, text: "Just a puppet on a lonely string", es: "Solo una marioneta en una cuerda solitaria" },
          { time: 134, text: "Oh, who would ever want to be king?", es: "Oh, ¿quién querría alguna vez ser rey?" },
          { time: 139, text: "I hear Jerusalem bells a-ringin'", es: "Escucho las campanas de Jerusalén sonar" },
          { time: 143, text: "Roman cavalry choirs are singin'", es: "Los coros de la caballería romana están cantando" },
          { time: 148, text: "Be my mirror, my sword and shield", es: "Sé mi espejo, mi espada y mi escudo" },
          { time: 152, text: "My missionaries in a foreign field", es: "Mis misioneros en un campo extranjero" },
          { time: 157, text: "For some reason I can't explain", es: "Por alguna razón que no puedo explicar" },
          { time: 161, text: "I know Saint Peter won't call my name", es: "Sé que San Pedro no llamará mi nombre" },
          { time: 165, text: "Never an honest word, but that was when I ruled the world", es: "Nunca una palabra honesta, pero fue cuando gobernaba el mundo" },
          { time: 184, text: "Oh-oh-oh, oh-oh, oh!", es: "¡Oh-oh-oh, oh-oh, oh!" },
          { time: 193, text: "Hear Jerusalem bells a-ringin', Roman cavalry choirs are singin'", es: "Escucha las campanas de Jerusalén sonar, los coros romanos cantan" },
          { time: 202, text: "Be my mirror, my sword and shield, my missionaries in a foreign field", es: "Sé mi espejo, mi espada y escudo, mis misioneros en tierra lejana" },
          { time: 211, text: "For some reason I can't explain, I know Saint Peter won't call my name", es: "Por alguna razón inexplicable, sé que San Pedro no dirá mi nombre" },
          { time: 219, text: "Never an honest word, but that was when I ruled the world", es: "Nunca una palabra honesta, pero fue cuando gobernaba el mundo" }
        ]
      },
      {
        id: "dont_stop_me_now",
        title: "Don't Stop Me Now",
        artist: "Queen",
        genre: "Classic Rock",
        level: "B1",
        levelBadgeClass: "bg-amber-500/20 text-amber-300 border-amber-500/40",
        youtubeId: "HgzGwKwLmgM",
        duration: "3:30",
        defaultOffset: 0.0,
        lyrics: [
          { time: 7, text: "Tonight I'm gonna have myself a real good time", es: "Esta noche me la voy a pasar realmente bien" },
          { time: 13, text: "I feel alive and the world I'll turn it inside out, yeah", es: "Me siento vivo y pondré el mundo de cabeza, sí" },
          { time: 19, text: "I'm floating around in ecstasy, so don't stop me now", es: "Estoy flotando en éxtasis, así que no me detengas ahora" },
          { time: 26, text: "Don't stop me, 'cause I'm having a good time, having a good time", es: "No me detengas, porque me la estoy pasando muy bien" },
          { time: 33, text: "I'm a shooting star leaping through the sky like a tiger", es: "Soy una estrella fugaz saltando por el cielo como un tigre" },
          { time: 40, text: "Defying the laws of gravity", es: "Desafiando las leyes de la gravedad" },
          { time: 43, text: "I'm a racing car passing by like Lady Godiva", es: "Soy un auto de carreras pasando como Lady Godiva" },
          { time: 47, text: "I'm gonna go, go, go, there's no stopping me!", es: "¡Voy a avanzar y avanzar, no hay quien me detenga!" },
          { time: 51, text: "I'm burnin' through the sky, yeah, two hundred degrees", es: "Estoy ardiendo por el cielo, sí, a doscientos grados" },
          { time: 55, text: "That's why they call me Mister Fahrenheit", es: "Por eso me llaman Señor Fahrenheit" },
          { time: 59, text: "I'm traveling at the speed of light", es: "Estoy viajando a la velocidad de la luz" },
          { time: 62, text: "I wanna make a supersonic man out of you", es: "Quiero hacer de ti un hombre supersónico" },
          { time: 66, text: "Don't stop me now, I'm having such a good time, I'm having a ball", es: "No me detengas ahora, la estoy pasando genial, estoy de fiesta" },
          { time: 73, text: "Don't stop me now, if you wanna have a good time, just give me a call", es: "No me detengas ahora, si quieres pasarla bien, solo llámame" },
          { time: 80, text: "Don't stop me now ('cause I'm having a good time)", es: "No me detengas ahora (porque me la estoy pasando bien)" },
          { time: 84, text: "Don't stop me now (yes, I'm havin' a good time), I don't want to stop at all", es: "No me detengas ahora, no quiero parar en absoluto" },
          { time: 89, text: "Yeah, I'm a rocket ship on my way to Mars on a collision course", es: "Sí, soy una nave espacial rumbo a Marte en curso de colisión" },
          { time: 94, text: "I am a satellite, I'm out of control", es: "Soy un satélite, estoy fuera de control" },
          { time: 98, text: "I am a sex machine ready to reload like an atom bomb about to", es: "Soy una máquina lista para recargar como una bomba atómica a punto de" },
          { time: 103, text: "Oh, oh, oh, oh, oh, explode!", es: "¡Oh, oh, oh, oh, oh, explotar!" },
          { time: 106, text: "I'm burnin' through the sky, yeah, two hundred degrees", es: "Estoy ardiendo por el cielo, sí, a doscientos grados" },
          { time: 110, text: "That's why they call me Mister Fahrenheit", es: "Por eso me llaman Señor Fahrenheit" },
          { time: 114, text: "I'm traveling at the speed of light, I wanna make a supersonic woman of you", es: "Viajo a la velocidad de la luz, quiero hacer de ti una mujer supersónica" },
          { time: 121, text: "Don't stop me, don't stop me, don't stop me, hey, hey, hey!", es: "¡No me detengas, no me detengas, hey, hey, hey!" },
          { time: 128, text: "Don't stop me, don't stop me, ooh, ooh, ooh, I like it", es: "No me detengas, no me detengas, ooh, me encanta" },
          { time: 158, text: "Oh, I'm burnin' through the sky, yeah, two hundred degrees", es: "Oh, estoy ardiendo por el cielo, a doscientos grados" },
          { time: 163, text: "That's why they call me Mister Fahrenheit, traveling at the speed of light", es: "Por eso me llaman Señor Fahrenheit, viajando a la velocidad de la luz" },
          { time: 170, text: "I wanna make a supersonic man out of you", es: "Quiero hacer de ti un hombre supersónico" },
          { time: 174, text: "Don't stop me now, I'm having such a good time, I'm having a ball", es: "No me detengas ahora, me la estoy pasando genial, estoy de fiesta" },
          { time: 181, text: "Don't stop me now, if you wanna have a good time, just give me a call", es: "No me detengas ahora, si quieres pasarla bien, solo llámame" },
          { time: 188, text: "Don't stop me now ('cause I'm having a good time)", es: "No me detengas ahora (porque la estoy pasando bien)" },
          { time: 193, text: "Don't stop me now (yes, I'm havin' a good time), I don't want to stop at all", es: "No me detengas ahora, no quiero detenerme jamás" }
        ]
      },
      {
        id: "believer",
        title: "Believer",
        artist: "Imagine Dragons",
        genre: "Indie Rock",
        level: "B1",
        levelBadgeClass: "bg-amber-500/20 text-amber-300 border-amber-500/40",
        youtubeId: "7wtfhZwyrcc",
        duration: "3:24",
        defaultOffset: 0.0,
        lyrics: [
          { time: 8, text: "First things first: I'ma say all the words inside my head", es: "Lo primero es lo primero: diré todo lo que llevo en mi cabeza" },
          { time: 13, text: "I'm fired up and tired of the way that things have been, oh-ooh", es: "Estoy encendido y cansado de cómo han sido las cosas, oh-ooh" },
          { time: 19, text: "The way that things have been, oh-ooh", es: "La forma en que han sido las cosas, oh-ooh" },
          { time: 22, text: "Second thing second: don't you tell me what you think that I could be", es: "Lo segundo: no me digas lo que crees que debería ser" },
          { time: 26, text: "I'm the one at the sail, I'm the master of my sea, oh-ooh", es: "Soy quien lleva las velas, soy el dueño de mi destino, oh-ooh" },
          { time: 30, text: "The master of my sea, oh-ooh", es: "El dueño de mi propio mar, oh-ooh" },
          { time: 33, text: "I was broken from a young age, taking my sulking to the masses", es: "Estuve roto desde temprana edad, llevando mis penas a las masas" },
          { time: 37, text: "Writing my poems for the few that look at me, took to me, shook to me, feeling me", es: "Escribiendo mis poemas para los pocos que me miraron y me sintieron" },
          { time: 41, text: "Singing from heartache from the pain, taking my message from the veins", es: "Cantando desde la angustia del dolor, sacando mi mensaje de las venas" },
          { time: 45, text: "Speaking my lesson from the brain, seeing the beauty through the...", es: "Expresando mi lección desde la mente, viendo la belleza a través del..." },
          { time: 48, text: "Pain! You made me a, you made me a believer, believer!", es: "¡Dolor! Me convertiste en un creyente, ¡un creyente!" },
          { time: 56, text: "Pain! You break me down and build me up, believer, believer!", es: "¡Dolor! Me derribas y me reconstruyes, creyente, ¡creyente!" },
          { time: 63, text: "Pain! Oh, let the bullets fly, oh, let them rain", es: "¡Dolor! Oh, deja que las balas vuelen, deja que lluevan" },
          { time: 68, text: "My life, my love, my drive, it came from...", es: "Mi vida, mi amor, mi impulso vinieron del..." },
          { time: 71, text: "Pain! You made me a, you made me a believer, believer!", es: "¡Dolor! Me convertiste en un creyente, ¡un creyente!" },
          { time: 79, text: "Third things third: send a prayer to the ones up above", es: "Lo tercero: envía una oración a los que están allá arriba" },
          { time: 83, text: "All the hate that you've heard has turned your spirit to a dove, oh-ooh", es: "Todo el odio que has oído convirtió tu espíritu en una paloma" },
          { time: 88, text: "Your spirit up above, oh-ooh", es: "Tu espíritu en lo alto, oh-ooh" },
          { time: 91, text: "I was choking in the crowd, building my rain up in the cloud", es: "Me ahogaba entre la multitud, acumulando mi lluvia en la nube" },
          { time: 95, text: "Falling like ashes to the ground, hoping my feelings they would drown", es: "Cayendo como cenizas al suelo, esperando que mis sentimientos se ahogaran" },
          { time: 99, text: "But they never did, ever lived, ebbing and flowing, inhibited, limited", es: "Pero nunca lo hicieron, siguieron vivos, fluyendo sin parar" },
          { time: 103, text: "Till it broke open and rained down, it rained down, like...", es: "Hasta que se abrió y llovió con fuerza, como..." },
          { time: 106, text: "Pain! You made me a, you made me a believer, believer!", es: "¡Dolor! Me convertiste en un creyente, ¡un creyente!" },
          { time: 114, text: "Pain! You break me down and build me up, believer, believer!", es: "¡Dolor! Me derribas y me reconstruyes, creyente, ¡creyente!" },
          { time: 121, text: "Pain! Oh, let the bullets fly, oh, let them rain", es: "¡Dolor! Oh, deja que las balas vuelen, deja que lluevan" },
          { time: 126, text: "My life, my love, my drive, it came from...", es: "Mi vida, mi amor, mi impulso vinieron del..." },
          { time: 129, text: "Pain! You made me a, you made me a believer, believer!", es: "¡Dolor! Me convertiste en un creyente, ¡un creyente!" },
          { time: 137, text: "Last things last: by the grace of the fire and the flame", es: "Por último: por la gracia del fuego y de la llama" },
          { time: 141, text: "You're the face of the future, the blood in my veins, oh-ooh", es: "Eres el rostro del futuro, la sangre en mis venas, oh-ooh" },
          { time: 146, text: "The blood in my veins, oh-ooh", es: "La sangre en mis venas, oh-ooh" },
          { time: 150, text: "But they never did, ever lived, ebbing and flowing, inhibited, limited", es: "Pero nunca se detuvieron, siempre vivos y fluyendo" },
          { time: 154, text: "Till it broke open and rained down, it rained down, like...", es: "Hasta que estalló y llovió como..." },
          { time: 157, text: "Pain! You made me a, you made me a believer, believer!", es: "¡Dolor! Me convertiste en un creyente, ¡un creyente!" },
          { time: 165, text: "Pain! You break me down and build me up, believer, believer!", es: "¡Dolor! Me derribas y me reconstruyes, creyente, ¡creyente!" },
          { time: 172, text: "Pain! Oh, let the bullets fly, oh, let them rain", es: "¡Dolor! Oh, deja que las balas vuelen, deja que lluevan" },
          { time: 177, text: "My life, my love, my drive, it came from...", es: "Mi vida, mi amor, mi impulso vinieron del..." },
          { time: 180, text: "Pain! You made me a, you made me a believer, believer!", es: "¡Dolor! Me convertiste en un creyente, ¡un creyente!" }
        ]
      },
      {
        id: "shape_of_you",
        title: "Shape of You",
        artist: "Ed Sheeran",
        genre: "Pop Hit",
        level: "A2",
        levelBadgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
        youtubeId: "JGwWNGJdvx8",
        duration: "3:53",
        defaultOffset: 0.0,
        lyrics: [
          { time: 9, text: "The club isn't the best place to find a lover, so the bar is where I go", es: "El club no es el mejor sitio para encontrar un amor, así que voy al bar" },
          { time: 14, text: "Me and my friends at the table doing shots, drinking fast and then we talk slow", es: "Mis amigos y yo en la mesa tomando tragos, bebiendo rápido y hablando lento" },
          { time: 19, text: "Come over and start up a conversation with just me, and trust me I'll give it a chance now", es: "Acércate e inicia una charla solo conmigo, y créeme que le daré una oportunidad" },
          { time: 24, text: "Take my hand, stop, put Van the Man on the jukebox, and then we start to dance", es: "Toma mi mano, pon a Van the Man en la rocola y empecemos a bailar" },
          { time: 29, text: "And now I'm singing like: Girl, you know I want your love", es: "Y ahora canto así: Chica, sabes que quiero tu amor" },
          { time: 34, text: "Your love was handmade for somebody like me", es: "Tu amor fue hecho a mano para alguien como yo" },
          { time: 39, text: "Come on now, follow my lead, I may be crazy, don't mind me", es: "Vamos ahora, sigue mi paso, quizá esté loco, no me hagas caso" },
          { time: 44, text: "Say, boy, let's not talk too much, grab on my waist and put that body on me", es: "Dime, chico, no hablemos tanto, toma mi cintura y acércate a mí" },
          { time: 49, text: "Come on now, follow my lead, come, come on now, follow my lead", es: "Vamos ahora, sigue mi paso, ven y sigue mi ritmo" },
          { time: 54, text: "I'm in love with the shape of you, we push and pull like a magnet do", es: "Estoy enamorado de tu silueta, nos atraemos como lo hace un imán" },
          { time: 59, text: "Although my heart is falling too, I'm in love with your body", es: "Aunque mi corazón también se está enamorando, amo tu figura" },
          { time: 64, text: "Last night you were in my room, and now my bedsheets smell like you", es: "Anoche estuviste en mi habitación, y ahora mis sábanas huelen a ti" },
          { time: 69, text: "Every day discovering something brand new, I'm in love with your body", es: "Cada día descubriendo algo nuevo, estoy enamorado de tu figura" },
          { time: 74, text: "Oh-I-oh-I-oh-I-oh-I, I'm in love with your body", es: "Oh-I-oh-I-oh-I-oh-I, estoy enamorado de tu figura" },
          { time: 79, text: "Every day discovering something brand new, I'm in love with the shape of you", es: "Cada día descubriendo algo totalmente nuevo, amo tu silueta" },
          { time: 89, text: "One week in we let the story begin, we're going out on our first date", es: "Una semana después dejamos que la historia comience en nuestra primera cita" },
          { time: 94, text: "You and me are thrifty, so go all-you-can-eat, fill up your bag and I fill up a plate", es: "Tú y yo somos ahorrativos, vamos a un buffet libre y llenamos el plato" },
          { time: 99, text: "We talk for hours and hours about the sweet and the sour, and how your family is doing okay", es: "Hablamos por horas de lo dulce y lo amargo y de cómo está tu familia" },
          { time: 104, text: "And leave and get in a taxi, then kiss in the backseat, tell the driver make the radio play", es: "Salimos y subimos a un taxi, nos besamos atrás y pedimos subir la radio" },
          { time: 109, text: "And I'm singing like: Girl, you know I want your love", es: "Y estoy cantando: Chica, sabes que quiero tu amor" },
          { time: 114, text: "Your love was handmade for somebody like me", es: "Tu amor fue hecho a la medida para alguien como yo" },
          { time: 119, text: "Come on now, follow my lead, I may be crazy, don't mind me", es: "Vamos ahora, sigue mi paso, quizá esté loco, no me hagas caso" },
          { time: 134, text: "I'm in love with the shape of you, we push and pull like a magnet do", es: "Estoy enamorado de tu silueta, nos atraemos como un imán" },
          { time: 139, text: "Although my heart is falling too, I'm in love with your body", es: "Aunque mi corazón también se enamora, amo tu figura" },
          { time: 144, text: "Last night you were in my room, and now my bedsheets smell like you", es: "Anoche estuviste en mi cuarto, y ahora mis sábanas huelen a ti" },
          { time: 149, text: "Every day discovering something brand new, I'm in love with your body", es: "Cada día descubriendo algo nuevo, estoy enamorado de tu figura" },
          { time: 169, text: "Come on, be my baby, come on! Come on, be my baby, come on!", es: "¡Vamos, sé mi amor, vamos! ¡Ven, sé mi cariño, vamos!" },
          { time: 189, text: "I'm in love with the shape of you, we push and pull like a magnet do", es: "Estoy enamorado de tu silueta, nos atraemos y empujamos como un imán" },
          { time: 194, text: "Although my heart is falling too, I'm in love with your body", es: "Aunque mi corazón también cae rendido, estoy enamorado de tu figura" },
          { time: 199, text: "Last night you were in my room, and now my bedsheets smell like you", es: "Anoche estuviste en mi cuarto, y ahora mis sábanas huelen a ti" },
          { time: 204, text: "Every day discovering something brand new, I'm in love with the shape of you", es: "Cada día descubriendo algo nuevo, estoy enamorado de tu silueta" }
        ]
      },
      {
        id: "in_the_end",
        title: "In the End",
        artist: "Linkin Park",
        genre: "Alternative Rock",
        level: "B1",
        levelBadgeClass: "bg-amber-500/20 text-amber-300 border-amber-500/40",
        youtubeId: "eVTXPUF4Oz4",
        duration: "3:36",
        defaultOffset: 0.0,
        lyrics: [
          { time: 10, text: "It starts with one, one thing, I don't know why", es: "Comienza con una cosa, no sé por qué razón" },
          { time: 14, text: "It doesn't even matter how hard you try", es: "Ni siquiera importa qué tan duro lo intentes" },
          { time: 17, text: "Keep that in mind, I designed this rhyme to explain in due time", es: "Ten eso en mente, diseñé esta rima para explicarlo a su debido tiempo" },
          { time: 21, text: "All I know: time is a valuable thing", es: "Todo lo que sé: el tiempo es algo muy valioso" },
          { time: 25, text: "Watch it fly by as the pendulum swings", es: "Míralo pasar volando mientras oscila el péndulo" },
          { time: 28, text: "Watch it count down to the end of the day, the clock ticks life away", es: "Míralo contar hasta el final del día, el reloj consume la vida" },
          { time: 33, text: "It's so unreal, didn't look out below", es: "Es tan irreal, no miré hacia abajo" },
          { time: 36, text: "Watch the time go right out the window", es: "Observa cómo el tiempo se escapa por la ventana" },
          { time: 40, text: "Trying to hold on, didn't even know I wasted it all just to watch you go", es: "Intentando aferrarme, sin saber que lo desperdicié todo para verte partir" },
          { time: 47, text: "I kept everything inside and even though I tried, it all fell apart", es: "Guardé todo por dentro y aunque lo intenté, todo se desmoronó" },
          { time: 51, text: "What it meant to me will eventually be a memory of a time when", es: "Lo que significó para mí será finalmente el recuerdo de un tiempo en que" },
          { time: 55, text: "I tried so hard and got so far", es: "Me esforcé tanto y llegué tan lejos" },
          { time: 60, text: "But in the end, it doesn't even matter", es: "Pero al final, ni siquiera importa" },
          { time: 64, text: "I had to fall to lose it all", es: "Tuve que caer para perderlo todo" },
          { time: 69, text: "But in the end, it doesn't even matter", es: "Pero al final, ni siquiera importa" },
          { time: 75, text: "One thing, I don't know why, it doesn't even matter how hard you try", es: "Una cosa, no sé por qué, no importa qué tan duro lo intentes" },
          { time: 80, text: "Keep that in mind, I designed this rhyme to remind myself how I tried so hard", es: "Tenlo presente, diseñé esta rima para recordarme cuánto me esforcé" },
          { time: 86, text: "In spite of the way you were mocking me, acting like I was part of your property", es: "A pesar de cómo te burlabas de mí, actuando como si fuera de tu propiedad" },
          { time: 91, text: "Remembering all the times you fought with me, I'm surprised it got so far", es: "Recordando todas las veces que peleaste conmigo, me sorprende haber llegado tan lejos" },
          { time: 97, text: "Things aren't the way they were before, you wouldn't even recognize me anymore", es: "Las cosas ya no son como antes, ya ni siquiera me reconocerías" },
          { time: 102, text: "Not that you knew me back then, but it all comes back to me in the end", es: "No es que me conocieras entonces, pero todo vuelve a mí al final" },
          { time: 108, text: "You kept everything inside and even though I tried, it all fell apart", es: "Guardaste todo adentro y aunque lo intenté, todo se derrumbó" },
          { time: 112, text: "What it meant to me will eventually be a memory of a time when", es: "Lo que significó para mí será el recuerdo de cuando" },
          { time: 116, text: "I tried so hard and got so far", es: "Me esforcé tanto y llegué tan lejos" },
          { time: 121, text: "But in the end, it doesn't even matter", es: "Pero al final, ni siquiera importa" },
          { time: 125, text: "I had to fall to lose it all", es: "Tuve que caer para perderlo todo" },
          { time: 130, text: "But in the end, it doesn't even matter", es: "Pero al final, ni siquiera importa" },
          { time: 136, text: "I've put my trust in you, pushed as far as I can go", es: "Puse mi confianza en ti, llegué tan lejos como pude" },
          { time: 145, text: "For all this, there's only one thing you should know", es: "Por todo esto, solo hay una cosa que debes saber" },
          { time: 158, text: "I tried so hard and got so far", es: "Me esforcé tanto y llegué tan lejos" },
          { time: 163, text: "But in the end, it doesn't even matter", es: "Pero al final, ni siquiera importa" },
          { time: 168, text: "I had to fall to lose it all", es: "Tuve que caer para perderlo todo" },
          { time: 173, text: "But in the end, it doesn't even matter", es: "Pero al final, ni siquiera importa" }
        ]
      },
      {
        id: "yellow",
        title: "Yellow",
        artist: "Coldplay",
        genre: "Alternative Rock",
        level: "A2",
        levelBadgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
        youtubeId: "yKNxeF4KMsY",
        duration: "4:29",
        defaultOffset: 0.0,
        lyrics: [
          { time: 16, text: "Look at the stars, look how they shine for you", es: "Mira las estrellas, mira cómo brillan para ti" },
          { time: 24, text: "And everything you do, yeah they were all yellow", es: "Y todo lo que haces, sí, todas eran amarillas" },
          { time: 37, text: "I came along, I wrote a song for you", es: "Llegué hasta aquí, escribí una canción para ti" },
          { time: 45, text: "And all the things you do, and it was called 'Yellow'", es: "Y por todas las cosas que haces, y se llamó 'Yellow'" },
          { time: 56, text: "So then I took my turn, oh what a thing to have done", es: "Entonces tomé mi turno, oh qué gran cosa haberlo hecho" },
          { time: 65, text: "And it was all yellow", es: "Y todo se volvió amarillo" },
          { time: 78, text: "Your skin, oh yeah your skin and bones", es: "Tu piel, oh sí, tu piel y tus huesos" },
          { time: 86, text: "Turn into something beautiful, you know I love you so", es: "Se convierten en algo hermoso, sabes que te quiero tanto" },
          { time: 98, text: "You know I love you so", es: "Sabes que te quiero tanto" },
          { time: 112, text: "I swam across, I jumped across for you", es: "Nadé hasta el otro lado, salté por ti" },
          { time: 120, text: "Oh what a thing to do, 'cause you were all yellow", es: "Oh, qué gran cosa por hacer, porque eras toda luz amarilla" },
          { time: 128, text: "I drew a line, I drew a line for you", es: "Tracé una línea, tracé un camino para ti" },
          { time: 136, text: "Oh what a thing to do, and it was all yellow", es: "Oh, qué gran gesto, y todo era amarillo" },
          { time: 148, text: "Your skin, oh yeah your skin and bones", es: "Tu piel, oh sí, tu piel y tus huesos" },
          { time: 157, text: "Turn into something beautiful, and you know", es: "Se convierten en algo hermoso, y tú lo sabes" },
          { time: 164, text: "For you I'd bleed myself dry, for you I'd bleed myself dry", es: "Por ti daría hasta mi última gota, por ti lo daría todo" },
          { time: 184, text: "It's true, look how they shine for you", es: "Es verdad, mira cómo brillan para ti" },
          { time: 195, text: "Look how they shine for you, look how they shine for...", es: "Mira cómo brillan para ti, mira cómo brillan..." },
          { time: 206, text: "Look at the stars, look how they shine for you", es: "Mira las estrellas, mira cómo brillan para ti" },
          { time: 215, text: "And all the things that you do", es: "Y por todas las cosas que tú haces" }
        ]
      },
      {
        id: "radioactive",
        title: "Radioactive",
        artist: "Imagine Dragons",
        genre: "Alternative Rock",
        level: "B1",
        levelBadgeClass: "bg-amber-500/20 text-amber-300 border-amber-500/40",
        youtubeId: "ktvTqknDobU",
        duration: "3:06",
        defaultOffset: 0.0,
        lyrics: [
          { time: 14, text: "I'm waking up to ash and dust", es: "Me estoy despertando entre cenizas y polvo" },
          { time: 18, text: "I wipe my brow and I sweat my rust", es: "Me limpio la frente y sudo todo mi óxido" },
          { time: 22, text: "I'm breathing in the chemicals", es: "Estoy respirando las sustancias químicas" },
          { time: 28, text: "I'm breaking in, shaping up, then checking out on the prison bus", es: "Entrando en ritmo, poniéndome en forma, partiendo en el autobús" },
          { time: 36, text: "This is it, the apocalypse, whoa", es: "Esto es todo, el apocalipsis ha llegado, whoa" },
          { time: 42, text: "I'm waking up, I feel it in my bones", es: "Me estoy despertando, lo siento en mis huesos" },
          { time: 46, text: "Enough to make my systems blow", es: "Suficiente para hacer estallar mis sistemas" },
          { time: 49, text: "Welcome to the new age, to the new age", es: "Bienvenido a la nueva era, a la nueva era" },
          { time: 56, text: "Whoa, oh, oh, oh, I'm radioactive, radioactive", es: "Whoa, oh, oh, oh, soy radiactivo, radiactivo" },
          { time: 63, text: "Whoa, oh, oh, oh, I'm radioactive, radioactive", es: "Whoa, oh, oh, oh, soy radiactivo, radiactivo" },
          { time: 71, text: "I raise my flags, don my clothes", es: "Levanto mis banderas, me visto para luchar" },
          { time: 75, text: "It's a revolution, I suppose", es: "Es una revolución, supongo" },
          { time: 79, text: "We'll paint it red to fit right in, whoa", es: "Lo pintaremos de rojo para encajar bien, whoa" },
          { time: 85, text: "I'm breaking in, shaping up, then checking out on the prison bus", es: "Entrando en ritmo, poniéndome a tono, saliendo hacia la libertad" },
          { time: 92, text: "This is it, the apocalypse, whoa", es: "Esto es todo, el apocalipsis, whoa" },
          { time: 98, text: "I'm waking up, I feel it in my bones, enough to make my systems blow", es: "Me estoy despertando, lo siento en mis huesos, haciendo estallar mis sistemas" },
          { time: 105, text: "Welcome to the new age, to the new age", es: "Bienvenido a la nueva era, a la nueva era" },
          { time: 112, text: "Whoa, oh, oh, oh, I'm radioactive, radioactive", es: "Whoa, oh, oh, oh, soy radiactivo, radiactivo" },
          { time: 126, text: "All systems go, the sun hasn't died", es: "Todos los sistemas listos, el sol no ha muerto" },
          { time: 133, text: "Deep in my bones, straight from inside", es: "Profundo en mis huesos, directo desde mi interior" },
          { time: 140, text: "I'm waking up, I feel it in my bones, enough to make my systems blow", es: "Me estoy despertando, lo siento en mis huesos, para hacer estallar mis sistemas" },
          { time: 148, text: "Welcome to the new age, to the new age", es: "Bienvenido a la nueva era, a la nueva era" },
          { time: 155, text: "Whoa, oh, oh, oh, I'm radioactive, radioactive", es: "Whoa, oh, oh, oh, soy radiactivo, radiactivo" }
        ]
      },
      {
        id: "bohemian_rhapsody",
        title: "Bohemian Rhapsody",
        artist: "Queen",
        genre: "Classic Rock",
        level: "B2",
        levelBadgeClass: "bg-purple-500/20 text-purple-300 border-purple-500/40",
        youtubeId: "fJ9rUzIMcZQ",
        duration: "5:55",
        defaultOffset: 0.0,
        lyrics: [
          { time: 3, text: "Is this the real life? Is this just fantasy?", es: "¿Es esta la vida real? ¿Es solo fantasía?" },
          { time: 10, text: "Caught in a landslide, no escape from reality", es: "Atrapado en un derrumbe, sin escape de la realidad" },
          { time: 17, text: "Open your eyes, look up to the skies and see", es: "Abre tus ojos, mira hacia los cielos y observa" },
          { time: 26, text: "I'm just a poor boy, I need no sympathy", es: "Solo soy un muchacho pobre, no necesito compasión" },
          { time: 32, text: "Because I'm easy come, easy go, little high, little low", es: "Porque lo que fácil viene, fácil se va, un poco arriba, un poco abajo" },
          { time: 41, text: "Any way the wind blows doesn't really matter to me, to me", es: "Hacia donde sople el viento realmente no me importa, a mí" },
          { time: 55, text: "Mama, just killed a man", es: "Mamá, acabo de matar a un hombre" },
          { time: 60, text: "Put a gun against his head, pulled my trigger, now he's dead", es: "Puse un arma en su cabeza, apreté el gatillo, ahora está muerto" },
          { time: 67, text: "Mama, life had just begun, but now I've gone and thrown it all away", es: "Mamá, la vida apenas comenzaba, pero ahora lo he echado todo a perder" },
          { time: 76, text: "Mama, ooh, didn't mean to make you cry", es: "Mamá, ooh, no quise hacerte llorar" },
          { time: 84, text: "If I'm not back again this time tomorrow, carry on, carry on", es: "Si no vuelvo mañana a esta hora, sigue adelante, sigue adelante" },
          { time: 94, text: "As if nothing really matters", es: "Como si nada realmente importara" },
          { time: 109, text: "Too late, my time has come", es: "Demasiado tarde, mi hora ha llegado" },
          { time: 115, text: "Sends shivers down my spine, body's aching all the time", es: "Envía escalofríos por mi espalda, el cuerpo me duele todo el tiempo" },
          { time: 122, text: "Goodbye, everybody, I've got to go", es: "Adiós a todos, tengo que marcharme" },
          { time: 129, text: "Gotta leave you all behind and face the truth", es: "Tengo que dejarlos atrás y enfrentar la verdad" },
          { time: 136, text: "Mama, ooh (any way the wind blows), I don't wanna die", es: "Mamá, ooh, no quiero morir" },
          { time: 144, text: "I sometimes wish I'd never been born at all", es: "A veces desearía nunca haber nacido" },
          { time: 185, text: "I see a little silhouetto of a man, Scaramouche, Scaramouche, will you do the Fandango?", es: "Veo la pequeña silueta de un hombre, Scaramouche, ¿bailarás el Fandango?" },
          { time: 192, text: "Thunderbolt and lightning, very, very frightening me!", es: "¡Truenos y relámpagos, me asustan muchísimo!" },
          { time: 197, text: "Galileo! Galileo! Galileo Figaro, Magnifico!", es: "¡Galileo! ¡Galileo! ¡Galileo Fígaro, Magnífico!" },
          { time: 204, text: "I'm just a poor boy, nobody loves me", es: "Solo soy un chico pobre, nadie me quiere" },
          { time: 208, text: "He's just a poor boy from a poor family, spare him his life from this monstrosity!", es: "¡Es solo un chico pobre de familia humilde, perdónenle la vida de esta monstruosidad!" },
          { time: 217, text: "Bismillah! No, we will not let you go! (Let him go!)", es: "¡Bismillah! ¡No, no te dejaremos ir! (¡Déjenlo ir!)" },
          { time: 234, text: "Beelzebub has a devil put aside for me, for me, for me!", es: "¡Belcebú tiene un demonio reservado para mí, para mí!" },
          { time: 248, text: "So you think you can stone me and spit in my eye?", es: "¿Así que crees que puedes apedrearme y escupirme en el ojo?" },
          { time: 255, text: "So you think you can love me and leave me to die?", es: "¿Así que crees que puedes amarme y dejarme morir?" },
          { time: 261, text: "Oh, baby, can't do this to me, baby!", es: "¡Oh, cariño, no puedes hacerme esto, cariño!" },
          { time: 267, text: "Just gotta get out, just gotta get right outta here!", es: "¡Solo tengo que salir, tengo que salir de aquí ahora mismo!" },
          { time: 296, text: "Nothing really matters, anyone can see", es: "Nada importa realmente, cualquiera puede verlo" },
          { time: 304, text: "Nothing really matters, nothing really matters to me", es: "Nada importa realmente, nada me importa en verdad a mí" },
          { time: 320, text: "Any way the wind blows...", es: "Hacia donde sople el viento..." }
        ]
      },
      {
        id: "count_on_me",
        title: "Count on Me",
        artist: "Bruno Mars",
        genre: "Pop / Acoustic",
        level: "A2",
        levelBadgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
        youtubeId: "4JNtAtGGNRU",
        duration: "3:17",
        defaultOffset: 0.0,
        lyrics: [
          { time: 4, text: "If you ever find yourself stuck in the middle of the sea", es: "Si alguna vez te encuentras atrapado en medio del mar" },
          { time: 10, text: "I'll sail the world to find you", es: "Navegaré por el mundo para encontrarte" },
          { time: 15, text: "If you ever find yourself lost in the dark and you can't see", es: "Si alguna vez te encuentras perdido en la oscuridad y no puedes ver" },
          { time: 21, text: "I'll be the light to guide you", es: "Seré la luz que te guíe" },
          { time: 27, text: "We find out what we're made of", es: "Descubrimos de qué estamos hechos" },
          { time: 32, text: "When we are called to help our friends in need", es: "Cuando nos llaman para ayudar a nuestros amigos que lo necesitan" },
          { time: 37, text: "You can count on me like one, two, three, I'll be there", es: "Puedes contar conmigo como uno, dos, tres, allí estaré" },
          { time: 46, text: "And I know when I need it I can count on you like four, three, two", es: "Y sé que cuando lo necesite podré contar contigo como cuatro, tres, dos" },
          { time: 52, text: "And you'll be there", es: "Y allí estarás" },
          { time: 55, text: "'Cause that's what friends are supposed to do, oh yeah", es: "Porque eso es lo que se supone que hacen los amigos, oh sí" },
          { time: 67, text: "If you're tossin' and you're turnin' and you just can't fall asleep", es: "Si estás dando vueltas en la cama y simplemente no puedes dormir" },
          { time: 73, text: "I'll sing a song beside you", es: "Cantaré una canción a tu lado" },
          { time: 78, text: "And if you ever forget how much you really mean to me", es: "Y si alguna vez olvidas cuánto significas realmente para mí" },
          { time: 84, text: "Every day I will remind you, oh", es: "Cada día te lo recordaré, oh" },
          { time: 90, text: "We find out what we're made of", es: "Descubrimos de qué estamos hechos" },
          { time: 95, text: "When we are called to help our friends in need", es: "Cuando nos llaman para ayudar a nuestros amigos que lo necesitan" },
          { time: 100, text: "You can count on me like one, two, three, I'll be there", es: "Puedes contar conmigo como uno, dos, tres, allí estaré" },
          { time: 109, text: "And I know when I need it I can count on you like four, three, two", es: "Y sé que cuando lo necesite podré contar contigo como cuatro, tres, dos" },
          { time: 115, text: "And you'll be there", es: "Y allí estarás" },
          { time: 118, text: "'Cause that's what friends are supposed to do, oh yeah", es: "Porque eso es lo que se supone que hacen los amigos, oh sí" },
          { time: 130, text: "You'll always have my shoulder when you cry", es: "Siempre tendrás mi hombro cuando llores" },
          { time: 141, text: "I'll never let go, never say goodbye", es: "Nunca te soltaré, jamás diré adiós" },
          { time: 151, text: "You know you can count on me like one, two, three, I'll be there", es: "Sabes que puedes contar conmigo como uno, dos, tres, allí estaré" },
          { time: 160, text: "And I know when I need it I can count on you like four, three, two", es: "Y sé que cuando lo necesite podré contar contigo como cuatro, tres, dos" },
          { time: 166, text: "And you'll be there, 'cause that's what friends are supposed to do, oh yeah", es: "Y allí estarás, porque eso es lo que hacen los verdaderos amigos" },
          { time: 177, text: "You can count on me 'cause I can count on you", es: "Puedes contar conmigo porque yo puedo contar contigo" }
        ]
      },
      {
        id: "someone_like_you",
        title: "Someone Like You",
        artist: "Adele",
        genre: "Soul Ballad",
        level: "B1",
        levelBadgeClass: "bg-amber-500/20 text-amber-300 border-amber-500/40",
        youtubeId: "NA4c_X9v8YQ",
        duration: "4:45",
        defaultOffset: 0.0,
        lyrics: [
          { time: 14, text: "I heard that you're settled down", es: "Escuché que ya sentaste cabeza" },
          { time: 19, text: "That you found a girl and you're married now", es: "Que encontraste a una chica y ahora estás casado" },
          { time: 25, text: "I heard that your dreams came true", es: "Escuché que tus sueños se hicieron realidad" },
          { time: 30, text: "Guess she gave you things I didn't give to you", es: "Supongo que ella te dio cosas que yo no pude darte" },
          { time: 37, text: "Old friend, why are you so shy?", es: "Viejo amigo, ¿por qué eres tan tímido?" },
          { time: 43, text: "Ain't like you to hold back or hide from the light", es: "No es propio de ti reprimirte o esconderte de la luz" },
          { time: 49, text: "I hate to turn up out of the blue, uninvited", es: "Odio aparecer de la nada, sin haber sido invitada" },
          { time: 54, text: "But I couldn't stay away, I couldn't fight it", es: "Pero no pude mantenerme alejada, no pude luchar contra ello" },
          { time: 58, text: "I had hoped you'd see my face and that you'd be reminded", es: "Tenía la esperanza de que vieras mi rostro y recordaras" },
          { time: 64, text: "That for me, it isn't over", es: "Que para mí, esto aún no ha terminado" },
          { time: 71, text: "Never mind, I'll find someone like you", es: "No importa, encontraré a alguien como tú" },
          { time: 77, text: "I wish nothing but the best for you, too", es: "No te deseo nada más que lo mejor a ti también" },
          { time: 83, text: "Don't forget me, I beg, I remember you said", es: "No me olvides, te lo ruego, recuerdo que dijiste" },
          { time: 89, text: "Sometimes it lasts in love, but sometimes it hurts instead", es: "A veces el amor perdura, pero a veces duele en su lugar" },
          { time: 96, text: "Sometimes it lasts in love, but sometimes it hurts instead", es: "A veces el amor perdura, pero a veces duele en su lugar" },
          { time: 105, text: "You know how the time flies", es: "Sabes bien cómo vuela el tiempo" },
          { time: 111, text: "Only yesterday was the time of our lives", es: "Apenas ayer vivíamos el mejor momento de nuestras vidas" },
          { time: 116, text: "We were born and raised in a summer haze", es: "Nacimos y crecimos en una bruma de verano" },
          { time: 122, text: "Bound by the surprise of our glory days", es: "Unidos por la sorpresa de nuestros días de gloria" },
          { time: 129, text: "I hate to turn up out of the blue, uninvited", es: "Odio aparecer de improviso, sin invitación" },
          { time: 134, text: "But I couldn't stay away, I couldn't fight it", es: "Pero no pude mantenerme alejada, no pude evitarlo" },
          { time: 138, text: "I had hoped you'd see my face and that you'd be reminded", es: "Esperaba que vieras mi rostro y que recordaras" },
          { time: 144, text: "That for me, it isn't over", es: "Que para mí, esto aún no termina" },
          { time: 150, text: "Never mind, I'll find someone like you", es: "No importa, encontraré a alguien como tú" },
          { time: 156, text: "I wish nothing but the best for you, too", es: "No te deseo nada más que lo mejor a ti también" },
          { time: 162, text: "Don't forget me, I beg, I remember you said", es: "No me olvides, te lo ruego, recuerdo que dijiste" },
          { time: 168, text: "Sometimes it lasts in love, but sometimes it hurts instead", es: "A veces el amor perdura, pero a veces duele en su lugar" },
          { time: 176, text: "Nothing compares, no worries or cares", es: "Nada se compara, sin preocupaciones ni temores" },
          { time: 181, text: "Regrets and mistakes, they're memories made", es: "Arrepentimientos y errores, son recuerdos construidos" },
          { time: 187, text: "Who would have known how bittersweet this would taste?", es: "¿Quién habría sabido qué tan agridulce sabría esto?" },
          { time: 199, text: "Never mind, I'll find someone like you", es: "No importa, encontraré a alguien como tú" },
          { time: 205, text: "I wish nothing but the best for you", es: "No te deseo nada más que lo mejor para ti" },
          { time: 211, text: "Don't forget me, I beg, I remember you said", es: "No me olvides, te lo ruego, recuerdo que dijiste" },
          { time: 217, text: "Sometimes it lasts in love, but sometimes it hurts instead", es: "A veces el amor perdura, pero a veces duele en su lugar" },
          { time: 223, text: "Never mind, I'll find someone like you", es: "No importa, encontraré a alguien como tú" },
          { time: 229, text: "I wish nothing but the best for you, too", es: "No te deseo nada más que lo mejor a ti también" },
          { time: 235, text: "Don't forget me, I beg, I remember you said", es: "No me olvides, te lo ruego, recuerdo que dijiste" },
          { time: 241, text: "Sometimes it lasts in love, but sometimes it hurts instead", es: "A veces el amor perdura, pero a veces duele en su lugar" }
        ]
      }
    ];
  window.MUSIC_SESSION_TRACKS = MUSIC_SESSION_TRACKS;

  // MÓDULO MUSIC SESSION (BUSCADOR PREDICTIVO & KARAOKE)
    // ========================================================
    // ========================================================
    // MÓDULO MUSIC SESSION (BUSCADOR PREDICTIVO & KARAOKE)
    // ========================================================
    let currentMusicIndex = 0;
    let currentKaraokeStanzaIndex = 0;
    let musicKaraokeInterval = null;
    let isKaraokeSyncRunning = false;
    let ytMusicPlayer = null;
    let isYtApiReady = false;
    let musicSearchDebounceTimer = null;
    let isGlobalSpanishTranslationActive = false;
    let activeLyricsList = [];

    const MUSIC_VOCAB_DICTIONARY = {
      // R.E.M. - Losing My Religion
      "losing": { ipa: "/ˈluː.zɪŋ/", trans: "Perdiendo / extraviando", type: "Verbo (Gerundio)", note: "Lose out", phrasalEs: "Perder una oportunidad valiosa", ex: "Don't lose out on this unique chance to study." },
      "religion": { ipa: "/rɪˈlɪdʒ.ən/", trans: "Paciencia / convicción / religión", type: "Sustantivo", note: "Losing my religion", phrasalEs: "Llegar al límite de la paciencia", ex: "He felt like he was losing his religion under pressure." },
      "spotlight": { ipa: "/ˈspɑːt.laɪt/", trans: "Reflector / centro de atención", type: "Sustantivo", note: "Step up to the spotlight", phrasalEs: "Asumir el protagonismo", ex: "She stepped up to the spotlight with confidence." },
      "corner": { ipa: "/ˈkɔːr.nɚ/", trans: "Rincón / esquina", type: "Sustantivo", note: "Corner someone", phrasalEs: "Acorralar a alguien", ex: "Reporters cornered the mayor after the conference." },
      "distance": { ipa: "/ˈdɪs.təns/", trans: "Distancia / alejamiento", type: "Sustantivo", note: "Keep distance", phrasalEs: "Mantenerse al margen o distante", ex: "He decided to keep his distance from toxic rumors." },
      "whisper": { ipa: "/ˈwɪs.pɚ/", trans: "Susurro / cuchichear", type: "Sustantivo / Verbo", note: "Whisper away", phrasalEs: "Contar secretos en voz baja", ex: "They whispered away in the library corner." },
      "confessions": { ipa: "/kənˈfeʃ.ənz/", trans: "Confesiones / declaraciones", type: "Sustantivo", note: "Confess to", phrasalEs: "Admitir abiertamente algo", ex: "He confessed to making a major tactical mistake." },
      "lengths": { ipa: "/leŋkθs/", trans: "Extremos / esfuerzos", type: "Sustantivo", note: "Go to great lengths", phrasalEs: "Hacer hasta lo imposible", ex: "She went to great lengths to help her brother." },
      "blinded": { ipa: "/ˈblaɪn.dɪd/", trans: "Cegado / deslumbrado", type: "Adjetivo / Participio", note: "Blind to", phrasalEs: "Incapaz de notar la realidad", ex: "Love blinded him to her true intentions." },
      "fool": { ipa: "/fuːl/", trans: "Tonto / ingenuo", type: "Sustantivo", note: "Fool around", phrasalEs: "Perder el tiempo o bromear", ex: "Stop fooling around and finish your mission." },

      // Adele - Rolling in the Deep
      "fire": { ipa: "/faɪr/", trans: "Fuego / pasión ardiente", type: "Sustantivo", note: "Fire up", phrasalEs: "Motivar o encender entusiasmo", ex: "The coach fired up the team before the match." },
      "heart": { ipa: "/hɑːrt/", trans: "Corazón / centro emocional", type: "Sustantivo", note: "Learn by heart", phrasalEs: "Aprenderse algo de memoria", ex: "I learned all the lyrics by heart." },
      "dark": { ipa: "/dɑːrk/", trans: "Oscuridad / tinieblas", type: "Sustantivo / Adjetivo", note: "In the dark", phrasalEs: "Desinformado o a ciegas", ex: "They left me in the dark about the new rules." },
      "rolling": { ipa: "/ˈroʊ.lɪŋ/", trans: "Rodando / avanzando con fuerza", type: "Verbo (Gerundio)", note: "Roll in", phrasalEs: "Llegar en gran abundancia", ex: "Donations started rolling in after the speech." },
      "scars": { ipa: "/skɑːrz/", trans: "Cicatrices / marcas", type: "Sustantivo", note: "Scar over", phrasalEs: "Cerrar o sanar una herida", ex: "Emotional wounds take time to scar over." },
      "fever": { ipa: "/ˈfiː.vɚ/", trans: "Fiebre / intensidad máxima", type: "Sustantivo", note: "Fever pitch", phrasalEs: "Punto culminante de emoción", ex: "Excitement reached a fever pitch at the concert." },
      "bare": { ipa: "/ber/", trans: "Al descubierto / expuesto", type: "Adjetivo", note: "Lay bare", phrasalEs: "Revelar o desnudar la verdad", ex: "The investigation laid bare the company secrets." },

      // Coldplay - Viva La Vida & Yellow
      "rule": { ipa: "/ruːl/", trans: "Gobernar / dominar", type: "Verbo", note: "Rule out", phrasalEs: "Descartar una posibilidad", ex: "Doctors ruled out any severe complications." },
      "seas": { ipa: "/siːz/", trans: "Mares / océanos", type: "Sustantivo", note: "At sea", phrasalEs: "Confundido o desconcertado", ex: "I was completely at sea with the new algebra topic." },
      "sweep": { ipa: "/swiːp/", trans: "Barrer / limpiar", type: "Verbo", note: "Sweep away", phrasalEs: "Arrasar o llevarse todo", ex: "The hurricane swept away the wooden fence." },
      "streets": { ipa: "/striːts/", trans: "Calles", type: "Sustantivo", note: "Man on the street", phrasalEs: "El ciudadano común", ex: "The law protects the ordinary man on the street." },
      "dice": { ipa: "/daɪs/", trans: "Dados de juego", type: "Sustantivo", note: "Roll the dice", phrasalEs: "Arriesgarse o tomar una apuesta", ex: "He decided to roll the dice and launch the startup." },
      "enemy": { ipa: "/ˈen.ə.mi/", trans: "Enemigo / adversario", type: "Sustantivo", note: "Make an enemy", phrasalEs: "Ganarse la enemistad de alguien", ex: "Be careful not to make enemies in your new job." },
      "castles": { ipa: "/ˈkæs.əlz/", trans: "Castillos / fortalezas", type: "Sustantivo", note: "Build castles in the air", phrasalEs: "Soñar despierto con imposibles", ex: "Don't build castles in the air; create a real plan." },
      "pillars": { ipa: "/ˈpɪl.ɚz/", trans: "Pilares / columnas de soporte", type: "Sustantivo", note: "Pillar of strength", phrasalEs: "Pilar de apoyo incondicional", ex: "His mother was a pillar of strength during hard times." },
      "yellow": { ipa: "/ˈjel.oʊ/", trans: "Amarillo / resplandeciente", type: "Adjetivo", note: "Shine through", phrasalEs: "Brillar o relucir con luz propia", ex: "Her kindness shone through everything she did." },
      "shine": { ipa: "/ʃaɪn/", trans: "Brillar / resplandecer", type: "Verbo", note: "Shine on", phrasalEs: "Seguir brillando a pesar de todo", ex: "Keep your head up and shine on!" },
      "stars": { ipa: "/stɑːrz/", trans: "Estrellas / astros", type: "Sustantivo", note: "Reach for the stars", phrasalEs: "Aspirar a lo más alto", ex: "Teachers encourage students to reach for the stars." },
      "skin": { ipa: "/skɪn/", trans: "Piel / cutis", type: "Sustantivo", note: "Get under someone's skin", phrasalEs: "Irritar o calar profundamente", ex: "His critical remarks really got under her skin." },

      // Queen - Bohemian Rhapsody & Don't Stop Me Now
      "fantasy": { ipa: "/ˈfæn.tə.si/", trans: "Fantasía / ilusión", type: "Sustantivo", note: "Live in fantasy", phrasalEs: "Vivir en un mundo de ensueño", ex: "He lives in a fantasy world instead of facing reality." },
      "landslide": { ipa: "/ˈlænd.slaɪd/", trans: "Derrumbe / victoria aplastante", type: "Sustantivo", note: "Win by a landslide", phrasalEs: "Ganar de manera contundente", ex: "The candidate won the election by a landslide." },
      "reality": { ipa: "/riˈæl.ə.t̬i/", trans: "Realidad / verdad", type: "Sustantivo", note: "Face up to reality", phrasalEs: "Afrontar la dura realidad", ex: "It was time to face up to reality and move on." },
      "sympathy": { ipa: "/ˈsɪm.pə.θi/", trans: "Compasión / empatía", type: "Sustantivo", note: "Feel sympathy for", phrasalEs: "Sentir compasión o apoyo por", ex: "We felt deep sympathy for the flood victims." },
      "easy": { ipa: "/ˈiː.zi/", trans: "Fácil / tranquilo", type: "Adjetivo", note: "Easy come, easy go", phrasalEs: "Lo que fácil viene, fácil se va", ex: "Money won by luck is often easy come, easy go." },
      "tonight": { ipa: "/təˈnaɪt/", trans: "Esta noche", type: "Adverbio / Sustantivo", note: "Hit the town tonight", phrasalEs: "Salir a festejar por la ciudad", ex: "Let's hit the town tonight to celebrate your grade." },
      "alive": { ipa: "/əˈlaɪv/", trans: "Vivo / lleno de vitalidad", type: "Adjetivo", note: "Come alive", phrasalEs: "Cobrar vida y entusiasmo", ex: "The city comes alive as soon as the sun sets." },
      "ecstasy": { ipa: "/ˈek.stə.si/", trans: "Éxtasis / felicidad extrema", type: "Sustantivo", note: "In pure ecstasy", phrasalEs: "En estado de euforia absoluta", ex: "He listened to his favorite melody in pure ecstasy." },
      "gravity": { ipa: "/ˈɡræv.ə.t̬i/", trans: "Gravedad / seriedad", type: "Sustantivo", note: "Grasp the gravity", phrasalEs: "Comprender la seriedad de una situación", ex: "Officials failed to grasp the gravity of the crisis." },

      // Imagine Dragons - Believer & Radioactive
      "believer": { ipa: "/bɪˈliː.vɚ/", trans: "Creyente / devoto", type: "Sustantivo", note: "Believe in", phrasalEs: "Tener fe o confianza en alguien", ex: "You must always believe in your own potential." },
      "sail": { ipa: "/seɪl/", trans: "Vela de barco / navegar", type: "Sustantivo / Verbo", note: "Set sail", phrasalEs: "Zarpar o emprender un nuevo viaje", ex: "The brave explorers set sail at dawn." },
      "master": { ipa: "/ˈmæs.tɚ/", trans: "Amo / dominar con maestría", type: "Sustantivo / Verbo", note: "Master up", phrasalEs: "Dominar o adquirir maestría", ex: "She mastered the English phrasal verbs in two months." },
      "pain": { ipa: "/peɪn/", trans: "Dolor / sufrimiento", type: "Sustantivo", note: "Pain away", phrasalEs: "Aliviar gradualmente un dolor", ex: "Time helped wash the emotional pain away." },
      "masses": { ipa: "/ˈmæs.ɪz/", trans: "Las masas / multitud", type: "Sustantivo", note: "Appeal to the masses", phrasalEs: "Gustar a un público general", ex: "Pop music is engineered to appeal to the masses." },
      "waking": { ipa: "/ˈweɪ.kɪŋ/", trans: "Despertando", type: "Verbo (Gerundio)", note: "Wake up to", phrasalEs: "Darse cuenta de una realidad", ex: "He finally woke up to the dangers of burnout." },
      "dust": { ipa: "/dʌst/", trans: "Polvo / cenizas", type: "Sustantivo", note: "Dust off", phrasalEs: "Desempolvar o retomar una habilidad", ex: "I dusted off my old English dictionary today." },
      "rust": { ipa: "/rʌst/", trans: "Óxido / falta de práctica", type: "Sustantivo", note: "Shake off the rust", phrasalEs: "Quitarse el desentrenamiento", ex: "He had to shake off the rust before the exam." },
      "chemicals": { ipa: "/ˈkem.ɪ.kəlz/", trans: "Sustancias químicas", type: "Sustantivo", note: "Chemical reaction", phrasalEs: "Conexión o reacción instantánea", ex: "There was an immediate chemistry between them." },
      "apocalypse": { ipa: "/əˈpɑː.kə.lɪps/", trans: "Apocalipsis / cataclismo", type: "Sustantivo", note: "Post-apocalyptic", phrasalEs: "Escenario tras un gran colapso", ex: "The film portrayed a gritty post-apocalyptic future." },
      "radioactive": { ipa: "/ˌreɪ.di.oʊˈæk.tɪv/", trans: "Radiactivo / electrizante", type: "Adjetivo", note: "Power up", phrasalEs: "Cargarse de energía pura", ex: "The upbeat beat helps you power up for workouts." },

      // Linkin Park - In the End
      "matter": { ipa: "/ˈmæt̬.ɚ/", trans: "Importar / materia", type: "Verbo / Sustantivo", note: "Matter to", phrasalEs: "Ser de gran importancia para alguien", ex: "Passing the TOEFL really mattered to his career." },
      "valuable": { ipa: "/ˈvæl.jə.bəl/", trans: "Valioso / preciado", type: "Adjetivo", note: "Hold valuable", phrasalEs: "Considerar algo digno de aprecio", ex: "He holds honest friendship as his most valuable gift." },
      "pendulum": { ipa: "/ˈpen.dʒə.ləm/", trans: "Péndulo / oscilación", type: "Sustantivo", note: "Swing back and forth", phrasalEs: "Oscilar indeciso entre opciones", ex: "Public opinion swung back and forth on the matter." },
      "swings": { ipa: "/swɪŋz/", trans: "Oscilaciones / balanceos", type: "Verbo / Sustantivo", note: "Swing by", phrasalEs: "Pasar a visitar rápidamente", ex: "Swing by my office if you have any doubts." },

      // Ed Sheeran - Shape of You
      "lover": { ipa: "/ˈlʌv.ɚ/", trans: "Amante / enamorado", type: "Sustantivo", note: "Fall in love", phrasalEs: "Enamorarse profundamente", ex: "They fell in love while studying abroad." },
      "conversation": { ipa: "/ˌkɑːn.vɚˈseɪ.ʃən/", trans: "Conversación / charla", type: "Sustantivo", note: "Strike up a conversation", phrasalEs: "Iniciar una charla casualmente", ex: "He struck up a conversation with the foreigner." },
      "chance": { ipa: "/tʃæns/", trans: "Oportunidad / posibilidad", type: "Sustantivo", note: "Take a chance on", phrasalEs: "Arriesgarse y apostar por algo", ex: "Take a chance on this course; you won't regret it." },
      "magnet": { ipa: "/ˈmæɡ.nət/", trans: "Imán / atracción magnética", type: "Sustantivo", note: "Attract like a magnet", phrasalEs: "Atraer irresistiblemente", ex: "Her bright personality attracted people like a magnet." },
      "push": { ipa: "/pʊʃ/", trans: "Empujar / esforzarse", type: "Verbo", note: "Push forward", phrasalEs: "Avanzar con tenacidad", ex: "Despite obstacles, we must always push forward." },
      "pull": { ipa: "/pʊl/", trans: "Jalar / tirar hacia uno", type: "Verbo", note: "Pull off", phrasalEs: "Lograr una hazaña difícil", ex: "The student pulled off a top score in the test." }
    };

    function findMusicVocabEntry(rawWord) {
      if (!rawWord) return null;
      const clean = rawWord.toLowerCase().replace(/[^a-z']/g, '').trim();
      if (!clean) return null;

      if (MUSIC_VOCAB_DICTIONARY[clean]) return MUSIC_VOCAB_DICTIONARY[clean];

      // Búsqueda por lematización / raíz morfológica común en inglés
      const candidates = [];
      if (clean.endsWith('ing') && clean.length > 4) {
        candidates.push(clean.slice(0, -3));
        candidates.push(clean.slice(0, -3) + 'e');
      }
      if (clean.endsWith('ed') && clean.length > 3) {
        candidates.push(clean.slice(0, -2));
        candidates.push(clean.slice(0, -1));
      }
      if (clean.endsWith('s') && clean.length > 2) {
        candidates.push(clean.slice(0, -1));
      }
      if (clean.endsWith('es') && clean.length > 3) {
        candidates.push(clean.slice(0, -2));
      }

      for (let cand of candidates) {
        if (MUSIC_VOCAB_DICTIONARY[cand]) return MUSIC_VOCAB_DICTIONARY[cand];
      }

      // Si no existe, revisar glosario de phrasal verbs global
      if (window.MASTER_MODULES_DATA && window.MASTER_MODULES_DATA.phrasal_verbs) {
        const found = window.MASTER_MODULES_DATA.phrasal_verbs.items.find(item =>
          item.term.toLowerCase().includes(clean)
        );
        if (found) {
          return {
            ipa: found.pron || `/${clean}/`,
            trans: found.meaning || 'Expresión en inglés cotidiano',
            type: 'Phrasal Verb Clave',
            note: found.term,
            phrasalEs: found.meaning,
            ex: found.example || `Used in song lyric: "${clean}".`
          };
        }
      }

      return null;
    }

    function renderMusicTracksList(filter = '') {
      // perf(router): esta función SOLO renderiza la lista de pistas. Ya no fuerza la
      // visibilidad de #view-music / #music-search-subview, porque al invocarse en el
      // arranque o en segundo plano dejaba el buscador del Karaoke encima de otros
      // portales (p. ej. MasterPet Sanctuary). La apertura visible del portal se
      // centraliza en window.openMusicPortal().
      const container = document.getElementById('musicTrackButtonsContainer');
      if (!container) return;

      const lower = filter.toLowerCase().trim();
      const filtered = MUSIC_SESSION_TRACKS.filter(t =>
        !lower ||
        t.title.toLowerCase().includes(lower) ||
        t.artist.toLowerCase().includes(lower) ||
        (t.genre && t.genre.toLowerCase().includes(lower))
      );

      container.innerHTML = filtered.map((track) => {
        const originalIdx = MUSIC_SESSION_TRACKS.findIndex(t => t.id === track.id);
        const isActive = originalIdx === currentMusicIndex;
        return `
          <button onclick="selectMusicTrack(${originalIdx})" class="px-3.5 py-1.5 rounded-xl whitespace-nowrap text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${isActive ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/30' : 'bg-slate-800 hover:bg-slate-700 text-slate-300'}">
            <span>${track.artist} &bull; ${track.title}</span>
          </button>
        `;
      }).join('');
    }

    function escapeMusicHtml(str) {
      if (!str) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    // ========================================================
    // YOUTUBE IFRAME PLAYER API OFICIAL
    // ========================================================
    function ensureYouTubeApiReady(callback) {
      if (typeof window !== 'undefined' && window.YT && typeof window.YT.Player === 'function') {
        return callback();
      }
      if (typeof document !== 'undefined' && !document.querySelector('script[src*="youtube.com/iframe_api"]')) {
        const s = document.createElement('script');
        s.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(s);
      }
      const prevReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function() {
        if (typeof prevReady === 'function') {
          try { prevReady(); } catch (_) {}
        }
        callback();
      };
    }
    window.ensureYouTubeApiReady = ensureYouTubeApiReady;

    window.loadYouTubeSong = function(videoId, lyrics, songId) {
      if (!videoId) return;
      const musicViewEl = typeof document !== 'undefined' ? document.getElementById('view-music') : null;
      const isMusicVisible = musicViewEl && !musicViewEl.classList.contains('hidden') && musicViewEl.style.display !== 'none';
      if (!isMusicVisible && !window._userInitiatedMusicPlayback) return;

      const currentLyricsArray = lyrics || activeLyricsList || [];
      const currentSongId = songId || (MUSIC_SESSION_TRACKS[currentMusicIndex] ? MUSIC_SESSION_TRACKS[currentMusicIndex].id : 'custom_song');

      // Asegurar que los contenedores del reproductor estén visibles
      const searchSub = document.getElementById('music-search-subview');
      const playerSub = document.getElementById('music-player-subview');
      if (searchSub) {
        searchSub.style.setProperty('display', 'none', 'important');
        searchSub.classList.add('hidden');
      }
      if (playerSub) {
        playerSub.style.setProperty('display', 'block', 'important');
        playerSub.classList.remove('hidden');
      }

      const origVideoWrapper = document.getElementById('musicOriginalVideoWrapper');
      if (origVideoWrapper) {
        origVideoWrapper.style.setProperty('display', 'block', 'important');
        origVideoWrapper.classList.remove('hidden');
      }
      const origMetaWrapper = document.getElementById('musicOriginalMetaWrapper');
      if (origMetaWrapper) {
        origMetaWrapper.style.setProperty('display', 'flex', 'important');
        origMetaWrapper.classList.remove('hidden');
      }
      const holoStage = document.getElementById('musicHolographicStage');
      if (holoStage) {
        holoStage.style.setProperty('display', 'none', 'important');
        holoStage.classList.add('hidden');
      }

      // Pausar y mutear audio secundario
      const audioEl = document.getElementById('mastereng-audio');
      if (audioEl) {
        try {
          audioEl.pause();
          audioEl.currentTime = 0;
          audioEl.muted = true;
        } catch (_) {}
      }

      // 1. Si ya existe window.activeYtPlayer con .loadVideoById y mount válido, reutilizarla
      const mountEl = document.getElementById('yt-karaoke-mount');
      if (window.activeYtPlayer && typeof window.activeYtPlayer.loadVideoById === 'function' && mountEl) {
        try {
          window.activeYtPlayer.loadVideoById(videoId);
          window.activeYtPlayer.unMute();
          window.activeYtPlayer.setVolume(100);
          window.activeYtPlayer.playVideo();
          const ifr = (typeof window.activeYtPlayer.getIframe === 'function')
            ? window.activeYtPlayer.getIframe()
            : document.querySelector('#musicOriginalVideoWrapper iframe');
          YouTubeBridge.attach(ifr);
          KaraokeSyncEngine.bindPlayer(window.activeYtPlayer, currentLyricsArray, currentSongId);
          return;
        } catch (e) {
          window.activeYtPlayer = null;
        }
      }

      // 2. Si no existe o falló la reutilización, instanciar new YT.Player('yt-karaoke-mount')
      ensureYouTubeApiReady(() => {
        let currentMount = document.getElementById('yt-karaoke-mount');
        if (!currentMount || currentMount.tagName === 'IFRAME') {
          if (origVideoWrapper) {
            origVideoWrapper.innerHTML = '<div id="yt-karaoke-mount" class="w-full h-full"></div><audio id="mastereng-audio" preload="none" class="hidden" style="display:none;"></audio>';
          }
        }

        try {
          const originStr = (typeof window !== 'undefined' && window.location && window.location.origin) ? window.location.origin : '';
          window.activeYtPlayer = new YT.Player('yt-karaoke-mount', {
            videoId: videoId,
            playerVars: {
              autoplay: 1,
              playsinline: 1,
              rel: 0,
              modestbranding: 1,
              enablejsapi: 1,
              origin: originStr
            },
            events: {
              onReady: (e) => {
                try {
                  e.target.unMute();
                  e.target.setVolume(100);
                  e.target.playVideo();
                  const ifr = (typeof e.target.getIframe === 'function') ? e.target.getIframe() : document.querySelector('#musicOriginalVideoWrapper iframe');
                  YouTubeBridge.attach(ifr);
                } catch (_) {}
                KaraokeSyncEngine.bindPlayer(e.target, currentLyricsArray, currentSongId);
              },
              onStateChange: (e) => {
                KaraokeSyncEngine.onPlayerStateChange(e.data);
              },
              onError: (e) => {
                if (typeof window.handleHoloPlayerError === 'function') {
                  window.handleHoloPlayerError(e.data);
                }
              }
            }
          });
          window.ytMusicPlayer = window.activeYtPlayer;
          ytMusicPlayer = window.activeYtPlayer;
          window.player = window.activeYtPlayer;
          setTimeout(() => {
            const ifr = document.querySelector('#musicOriginalVideoWrapper iframe') || document.getElementById('yt-karaoke-mount');
            if (ifr) YouTubeBridge.attach(ifr);
          }, 350);
        } catch (err) {
          // Fallback directo a iframe con enablejsapi=1&playsinline=1&rel=0&origin=...
          if (origVideoWrapper) {
            const safeOrigin = encodeURIComponent((window.location && window.location.origin) || '');
            origVideoWrapper.innerHTML = `<iframe id="yt-karaoke-mount" class="w-full h-full border-0" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen src="https://www.youtube.com/embed/${videoId}?enablejsapi=1&playsinline=1&autoplay=1&rel=0&origin=${safeOrigin}"></iframe><audio id="mastereng-audio" preload="none" class="hidden" style="display:none;"></audio>`;
            const fallbackIfr = document.getElementById('yt-karaoke-mount');
            if (fallbackIfr) YouTubeBridge.attach(fallbackIfr);
          }
        }
      });
    };

    function initYouTubePlayer() {
      if (!window._userInitiatedMusicPlayback) return;
      if (window.activeYtPlayer && typeof window.activeYtPlayer.loadVideoById === 'function') return;
      const track = MUSIC_SESSION_TRACKS[currentMusicIndex] || MUSIC_SESSION_TRACKS[0];
      if (track && track.youtubeId) {
        window.loadYouTubeSong(track.youtubeId, track.lyrics, track.id);
      }
    }

    // Callback global requerido por la API oficial de YouTube
    window.onYouTubeIframeAPIReady = function() {
      console.log('✅ [YOUTUBE-API] Global onYouTubeIframeAPIReady fired');
      isYtApiReady = true;
      // Silencio absoluto al iniciar la app: nunca auto-ejecutar initYouTubePlayer en carga global
    };

    // Inicializar inmediatamente si la API ya estaba presente
    if (typeof window !== 'undefined' && window.YT && window.YT.Player) {
      // Silencio absoluto al iniciar la app: nunca auto-ejecutar initYouTubePlayer en carga global
    };

    // Inicializar inmediatamente si la API ya estaba presente
    if (window.YT && window.YT.Player) {
      // Silencio absoluto al iniciar la app: nunca auto-ejecutar initYouTubePlayer en carga global
    }

    function onYouTubePlayerReady(event) {
      console.log('✅ [YOUTUBE-API] Reproductor de Music Session listo');
      try {
        if (event && event.target) {
          event.target.unMute();
          event.target.setVolume(100);
          if (window._isHoloStagePlaying || window._userInitiatedMusicPlayback) {
            event.target.playVideo();
          } else {
            if (typeof event.target.pauseVideo === 'function') {
              event.target.pauseVideo();
            }
          }
        }
      } catch (_) {}
      if (typeof window.logAudioDiagnosticStatus === 'function') {
        window.logAudioDiagnosticStatus('YouTube', 'Ready', 100);
      }
    }

    // ========================================================
    // RELOJ MAESTRO DE ALTA FRECUENCIA (YOUTUBE BRIDGE + POSTMESSAGE)
    // ========================================================
    const ytMasterState = {
      playerState: -1,
      currentTime: 0,
      duration: 0,
      lastReportedTime: 0,
      lastReportedTimestamp: (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(),
      isPlaying: false
    };
    window.ytMasterState = ytMasterState;
  window.YouTubeBridge = YouTubeBridge;
  window.KaraokeModule = {
    open: function() { if (typeof window.navigateTo === 'function') window.navigateTo('music'); },
    close: function() { if (typeof window.stopAllAudioAndTimers === 'function') window.stopAllAudioAndTimers(); }
  };

    function pingYouTubeIframeListening() {
      const ifr = document.getElementById('musicYouTubeIframe');
      if (ifr && ifr.contentWindow) {
        try {
          ifr.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*');
        } catch (_) {}
      }
      const holoIfr = document.getElementById('musicHoloYoutubeIframe');
      if (holoIfr && holoIfr.contentWindow) {
        try {
          holoIfr.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*');
        } catch (_) {}
      }
    }
    window.pingYouTubeIframeListening = pingYouTubeIframeListening;

    function onYouTubePlayerStateChange(event) {
      handlePlayerStateChange(event.data);
    }

    function handlePlayerStateChange(state) {
      // YT.PlayerState: ENDED = 0, PLAYING = 1, PAUSED = 2, BUFFERING = 3, CUED = 5
      const isPlaying = state === 1 || (window.YT && window.YT.PlayerState && state === YT.PlayerState.PLAYING);
      const isPaused = state === 2 || (window.YT && window.YT.PlayerState && state === YT.PlayerState.PAUSED);
      const isEnded = state === 0 || (window.YT && window.YT.PlayerState && state === YT.PlayerState.ENDED);

      ytMasterState.playerState = state;
      ytMasterState.isPlaying = isPlaying;

      if (isPlaying) {
        ytMasterState.lastReportedTimestamp = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        // Cero doble audio: si el video de YouTube está activo, mantener #mastereng-audio en pausa, en 0 y muteado
        const audioEl = document.getElementById('mastereng-audio') || document.getElementById('karaokeAudioSync') || document.getElementById('karaokeAudioTracker');
        if (audioEl) {
          try {
            audioEl.pause();
            audioEl.currentTime = 0;
            audioEl.muted = true;
          } catch (_) {}
        }
        // Reproduciendo: iniciar seguimiento sincronizado de alta frecuencia a 60Hz
        startMusicKaraokeSync();
      } else if (isPaused || isEnded) {
        // Pausado o finalizado: congelar reloj y sincronizar pausa en todos los reproductores
        ytMasterState.isPlaying = false;
        if (typeof syncPauseAllMusicPlayers === 'function') {
          syncPauseAllMusicPlayers();
        } else if (typeof window.syncPauseAllMusicPlayers === 'function') {
          window.syncPauseAllMusicPlayers();
        } else {
          stopMusicKaraokeSync();
        }
      }
    }

    // Escuchar mensajes postMessage bidireccionales del iframe ('infoDelivery' y 'onStateChange')
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('message', (event) => {
        try {
          const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
          if (!data) return;

          if (data.event === 'infoDelivery' && data.info) {
            const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            if (typeof data.info.currentTime === 'number') {
              ytMasterState.lastReportedTime = data.info.currentTime;
              ytMasterState.currentTime = data.info.currentTime;
              ytMasterState.lastReportedTimestamp = now;
            }
            if (typeof data.info.duration === 'number' && data.info.duration > 0) {
              ytMasterState.duration = data.info.duration;
              window._currentTrackTotalDuration = data.info.duration;
            }
            if (typeof data.info.playerState === 'number') {
              handlePlayerStateChange(data.info.playerState);
            }
          } else if (data.event === 'onStateChange') {
            const st = typeof data.info === 'number' ? data.info : (data.info && data.info.playerState);
            if (typeof st === 'number') {
              handlePlayerStateChange(st);
            }
          }
        } catch (_) {}
      });
    }

    // Función del reloj maestro de alta precisión (interpolación 60Hz y congelación inmediata en pausa)
    function getMasterPlaybackTime() {
      // 1. Audio nativo si estuviera activo
      const audioEl = document.getElementById('mastereng-audio');
      if (audioEl && !audioEl.paused && !audioEl.muted && audioEl.currentTime > 0) {
        return audioEl.currentTime;
      }

      // 2. Si YouTube está reproduciendo (playerState === 1), interpolar a 60Hz usando performance.now()
      if (ytMasterState.isPlaying && ytMasterState.playerState === 1) {
        const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        const elapsed = (now - ytMasterState.lastReportedTimestamp) / 1000;
        return ytMasterState.lastReportedTime + Math.min(Math.max(0, elapsed), 2.5);
      }

      // 3. Si YouTube está pausado (playerState === 2), congelar inmediatamente
      if (ytMasterState.playerState === 2) {
        return ytMasterState.lastReportedTime;
      }

      // 4. Si la instancia YT.Player tiene getCurrentTime disponible
      const ytPlayer = (typeof ytMusicPlayer !== 'undefined' && ytMusicPlayer) || window.ytMusicPlayer || window._holoYtPlayer;
      if (ytPlayer && typeof ytPlayer.getCurrentTime === 'function') {
        try {
          const t = ytPlayer.getCurrentTime();
          if (typeof t === 'number' && !isNaN(t) && t >= 0) {
            ytMasterState.lastReportedTime = t;
            return t;
          }
        } catch (_) {}
      }

      return ytMasterState.lastReportedTime || 0;
    }
    window.getMasterPlaybackTime = getMasterPlaybackTime;

    // ========================================================
    // BUSCADOR INTELIGENTE CON DEBOUNCE 300MS Y API REAL
    // ========================================================
    function clearMusicSearchInput() {
      const input = document.getElementById('musicSearchInput');
      const clearBtn = document.getElementById('musicSearchClearBtn');
      const suggestionsEl = document.getElementById('musicSearchSuggestions');
      const resultsGrid = document.getElementById('musicResultsGrid');
      const trendingSection = document.getElementById('musicTrendingSection');
      const trendingCarousel = document.getElementById('trending-tracks-carousel');

      if (input) {
        input.value = '';
        try { input.focus(); } catch (e) {}
      }
      if (clearBtn) {
        clearBtn.classList.add('hidden');
        clearBtn.style.display = 'none';
      }
      if (suggestionsEl) {
        suggestionsEl.innerHTML = '';
        suggestionsEl.classList.add('hidden');
        suggestionsEl.style.display = 'none';
      }
      if (resultsGrid) {
        resultsGrid.innerHTML = '';
        resultsGrid.style.display = 'none';
        resultsGrid.classList.add('hidden');
      }
      if (trendingSection) {
        trendingSection.style.display = 'block';
        trendingSection.classList.remove('hidden');
      }
      if (trendingCarousel) {
        trendingCarousel.style.display = 'block';
        trendingCarousel.classList.remove('hidden');
      }
      if (musicSearchDebounceTimer) {
        clearTimeout(musicSearchDebounceTimer);
        musicSearchDebounceTimer = null;
      }
      renderMusicTracksList('');
    }

    function handleMusicSearchInput(val) {
      const suggestionsEl = document.getElementById('musicSearchSuggestions');
      const clearBtn = document.getElementById('musicSearchClearBtn');
      if (!suggestionsEl) return;

      const raw = (val || '').trim();
      if (clearBtn) {
        if (raw.length > 0) {
          clearBtn.classList.remove('hidden');
          clearBtn.style.display = 'flex';
        } else {
          clearBtn.classList.add('hidden');
          clearBtn.style.display = 'none';
        }
      }

      if (!raw) {
        suggestionsEl.classList.add('hidden');
        renderMusicTracksList('');
        if (typeof window.clearMusicSearchInput === 'function') {
          window.clearMusicSearchInput();
        }
        if (musicSearchDebounceTimer) {
          clearTimeout(musicSearchDebounceTimer);
          musicSearchDebounceTimer = null;
        }
        return;
      }

      renderMusicTracksList(raw.toLowerCase());

      // 1. Detectar si el usuario pegó un enlace directo o ID de YouTube
      const detectedYtId = extractYouTubeId(raw);
      if (detectedYtId) {
        if (musicSearchDebounceTimer) {
          clearTimeout(musicSearchDebounceTimer);
          musicSearchDebounceTimer = null;
        }
        renderDirectYouTubePreview(detectedYtId);
        return;
      }

      // 2. Debounce de 300ms conectado al endpoint real /api/music/search
      if (musicSearchDebounceTimer) {
        clearTimeout(musicSearchDebounceTimer);
      }

      musicSearchDebounceTimer = setTimeout(() => {
        executeMusicSearch(raw);
      }, 300);
    }

    function renderDirectYouTubePreview(detectedYtId) {
      const suggestionsEl = document.getElementById('musicSearchSuggestions');
      if (!suggestionsEl) return;

      const matchedTrack = MUSIC_SESSION_TRACKS.find(t => t.youtubeId === detectedYtId);
      const previewTitle = matchedTrack ? matchedTrack.title : 'Video de YouTube detectado';
      const previewArtist = matchedTrack ? matchedTrack.artist : `ID: ${detectedYtId}`;
      const previewThumb = `https://img.youtube.com/vi/${detectedYtId}/mqdefault.jpg`;

      suggestionsEl.innerHTML = `
        <div onclick="loadDirectYouTubeById('${detectedYtId}')" class="p-3 bg-cyan-950/70 border-b border-cyan-500/40 hover:bg-cyan-900/60 cursor-pointer transition flex items-center gap-3 group">
          <div class="relative w-16 h-10 rounded-lg overflow-hidden border border-cyan-400 shrink-0 shadow-md">
            <img src="${previewThumb}" class="w-full h-full object-cover" alt="YouTube Preview" onerror="this.src='https://img.youtube.com/vi/${detectedYtId}/default.jpg'">
            <span class="absolute inset-0 bg-black/20 flex items-center justify-center text-xs group-hover:scale-110 transition">▶️</span>
          </div>
          <div class="flex-1 min-w-0">
            <span class="text-[10px] font-bold text-cyan-300 uppercase tracking-widest bg-cyan-500/20 px-2 py-0.5 rounded-full">Enlace Directo Válido</span>
            <p class="text-xs font-black text-white truncate mt-0.5">${escapeMusicHtml(previewTitle)}</p>
            <p class="text-[11px] text-slate-300 truncate">${escapeMusicHtml(previewArtist)}</p>
          </div>
          <span class="px-3 py-1 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs transition shrink-0 shadow">Cargar Video</span>
        </div>
      `;
      suggestionsEl.classList.remove('hidden');
    }

    async function executeMusicSearch(query) {
      const suggestionsEl = document.getElementById('musicSearchSuggestions');
      if (!suggestionsEl) return;

      const qTrim = (query || '').trim();
      const qLower = qTrim.toLowerCase();
      if (!qTrim) {
        suggestionsEl.classList.add('hidden');
        return;
      }

      suggestionsEl.innerHTML = `
        <div class="p-4 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
          <span class="inline-block animate-spin text-cyan-400 text-sm">⌛</span>
          <span>Buscando pistas de música y canciones...</span>
        </div>
      `;
      suggestionsEl.classList.remove('hidden');

      // 1. Buscar en recomendaciones locales
      const localMatches = MUSIC_SESSION_TRACKS.filter(t =>
        t.title.toLowerCase().includes(qLower) ||
        t.artist.toLowerCase().includes(qLower) ||
        (t.genre && t.genre.toLowerCase().includes(qLower)) ||
        (t.lyrics && t.lyrics.some(l => l.text.toLowerCase().includes(qLower)))
      );

      let results = [];
      if (localMatches.length > 0) {
        results = localMatches.map(t => ({
          id: t.youtubeId,
          title: t.title,
          artist: t.artist,
          thumbnail: `https://img.youtube.com/vi/${t.youtubeId}/mqdefault.jpg`,
          duration: t.duration || '3:30',
          isLocal: true
        }));
      } else {
        // 2. Si el término NO está en las recomendaciones locales, fetch a /api/music/search?q=
        try {
          const searchUrl = (window.BackendSync && window.BackendSync.apiBaseUrl)
            ? `${window.BackendSync.apiBaseUrl}/music/search?q=${encodeURIComponent(qTrim)}`
            : ((typeof window !== 'undefined' && window.location && window.location.protocol && window.location.protocol.startsWith('http'))
              ? `${window.location.origin}/api/music/search?q=${encodeURIComponent(qTrim)}`
              : `http://localhost:3000/api/music/search?q=${encodeURIComponent(qTrim)}`);

          const ctrl = new AbortController();
          const tId = setTimeout(() => ctrl.abort(), 4000);
          const res = await fetch(searchUrl, { signal: ctrl.signal });
          clearTimeout(tId);

          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data) && data.length > 0) {
              results = data.map(item => ({ ...item, isRemote: true }));
            }
          }
        } catch (err) {
          console.warn('[MUSIC] Error en consulta remota a /api/music/search?q=:', err);
        }
      }

      if (results.length === 0) {
        suggestionsEl.innerHTML = `
          <div onclick="handleMusicSearchSubmit()" class="p-3.5 text-xs text-slate-300 hover:bg-slate-800/90 cursor-pointer flex items-center justify-between group transition">
            <div class="flex items-center gap-2">
              <span class="text-base text-cyan-400">🔍</span>
              <div>
                <p class="font-bold text-white group-hover:text-cyan-300">Buscar en YouTube: "<span class="text-cyan-400">${escapeMusicHtml(qTrim)}</span>"</p>
                <p class="text-[10px] text-slate-400">Presiona Enter o haz clic para reproducir la canción</p>
              </div>
            </div>
            <span class="text-xs font-mono text-cyan-400/90 bg-slate-800 px-2 py-1 rounded-lg border border-slate-700">Enter ↵</span>
          </div>
        `;
        return;
      }

      const itemsHtml = results.slice(0, 10).map(item => {
        const safeTitle = escapeMusicHtml(item.title);
        const safeArtist = escapeMusicHtml(item.artist);
        const thumb = item.thumbnail || `https://img.youtube.com/vi/${item.id}/mqdefault.jpg`;
        const duration = item.duration || '3:30';
        const escapedId = (item.id || '').replace(/'/g, "\\'");
        const escTitle = (item.title || '').replace(/'/g, "\\'");
        const escArtist = (item.artist || '').replace(/'/g, "\\'");
        const sourceBadge = item.isRemote
          ? '<span class="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[9px] font-bold border border-cyan-500/30">🌐 YouTube</span>'
          : '<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold border border-amber-500/30">⭐ Local</span>';

        return `
          <div class="p-2.5 flex items-center justify-between gap-3 hover:bg-slate-800/90 border-b border-slate-800/60 transition group">
            <div class="flex items-center gap-3 min-w-0 flex-1 cursor-pointer" onclick="selectMusicSearchResultItem('${escapedId}', '${escTitle}', '${escArtist}', '${duration}')">
              <div class="relative w-14 h-9 rounded-lg overflow-hidden border border-slate-700 group-hover:border-cyan-500/60 shrink-0 shadow">
                <img src="${thumb}" class="w-full h-full object-cover" alt="${safeTitle}" onerror="this.src='https://img.youtube.com/vi/${item.id}/default.jpg'">
                <span class="absolute bottom-0.5 right-0.5 bg-black/80 text-[9px] font-mono font-bold text-white px-1 rounded">${duration}</span>
              </div>
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5">
                  <p class="text-xs font-bold text-white truncate group-hover:text-cyan-300 transition">${safeTitle}</p>
                  ${sourceBadge}
                </div>
                <p class="text-[11px] text-slate-400 truncate">${safeArtist}</p>
              </div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <button onclick="selectMusicSearchResultItem('${escapedId}', '${escTitle}', '${escArtist}', '${duration}')"
                class="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 text-[10px] font-bold border border-cyan-400/30 transition active:scale-95 cursor-pointer flex items-center gap-1">
                <span>▶️</span>
                <span class="hidden sm:inline">Reproducir</span>
              </button>
              <button onclick="practiceVocabularyFromMusic('${escapedId}', '${escTitle}', '${escArtist}', '${duration}')"
                class="px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 text-[10px] font-bold border border-indigo-400/30 transition active:scale-95 cursor-pointer flex items-center gap-1">
                <span>📖</span>
                <span class="hidden sm:inline">Practicar Vocabulario</span>
              </button>
            </div>
          </div>
        `;
      }).join('');

      suggestionsEl.innerHTML = itemsHtml;
      suggestionsEl.classList.remove('hidden');
    }

    async function practiceVocabularyFromMusic(ytId, title, artist, duration) {
      await selectMusicSearchResultItem(ytId, title, artist, duration);
      const lyricsEl = document.getElementById('musicLyricsContainer');
      if (lyricsEl) {
        lyricsEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      showFloatingToast(`Practicando vocabulario interactivo de "${title}"`, '📖');
    }

    async function selectMusicSearchResultItem(ytId, title, artist, duration) {
      const suggestionsEl = document.getElementById('musicSearchSuggestions');
      if (suggestionsEl) suggestionsEl.classList.add('hidden');

      // Si coincide con alguna pista del catálogo local, seleccionarla por índice
      const localMatch = MUSIC_SESSION_TRACKS.find(t => t.youtubeId === ytId || t.title.toLowerCase() === title.toLowerCase());
      if (localMatch) {
        const idx = MUSIC_SESSION_TRACKS.indexOf(localMatch);
        selectMusicTrack(idx);
        showFloatingToast(`Reproduciendo "${localMatch.title}"`, '🎵');
        return;
      }

      await loadCustomYouTubeTrack(ytId, title, artist, duration);
    }

    function handleMusicSearchKey(event) {
      if (event.key === 'Enter') {
        event.preventDefault();
        handleMusicSearchSubmit();
      } else if (event.key === 'Escape') {
        const suggestionsEl = document.getElementById('musicSearchSuggestions');
        if (suggestionsEl) suggestionsEl.classList.add('hidden');
      }
    }

    function selectMusicTrackFromSuggestion(idx) {
      const suggestionsEl = document.getElementById('musicSearchSuggestions');
      if (suggestionsEl) suggestionsEl.classList.add('hidden');
      selectMusicTrack(idx);
    }

    async function loadDirectYouTubeById(ytId) {
      const suggestionsEl = document.getElementById('musicSearchSuggestions');
      if (suggestionsEl) suggestionsEl.classList.add('hidden');

      const matchedTrack = MUSIC_SESSION_TRACKS.find(t => t.youtubeId === ytId);
      if (matchedTrack) {
        const idx = MUSIC_SESSION_TRACKS.indexOf(matchedTrack);
        selectMusicTrack(idx);
        showFloatingToast(`Reproduciendo "${matchedTrack.title}"`, '🎵');
        return;
      }

      await loadCustomYouTubeTrack(ytId, 'Canción de YouTube Personalizada', 'Artista en Vivo');
      showFloatingToast('Video de YouTube enlazado correctamente', '▶️');
    }

    function handleMusicSearchSubmit() {
      const input = document.getElementById('musicSearchInput');
      const suggestionsEl = document.getElementById('musicSearchSuggestions');
      if (suggestionsEl) suggestionsEl.classList.add('hidden');
      if (!input) return;

      const val = input.value.trim();
      if (!val) return;

      const ytId = extractYouTubeId(val);
      if (ytId) {
        loadDirectYouTubeById(ytId);
        return;
      }

      const query = val.toLowerCase();
      const matchIdx = MUSIC_SESSION_TRACKS.findIndex(t =>
        t.title.toLowerCase().includes(query) ||
        t.artist.toLowerCase().includes(query) ||
        (t.genre && t.genre.toLowerCase().includes(query)) ||
        (t.lyrics && t.lyrics.some(l => l.text.toLowerCase().includes(query)))
      );

      if (matchIdx !== -1) {
        selectMusicTrack(matchIdx);
        showFloatingToast(`Reproduciendo "${MUSIC_SESSION_TRACKS[matchIdx].title}"`, '🎵');
      } else {
        // En lugar de arrojar error de formato inválido, ejecutar la búsqueda en la API o fallback
        executeMusicSearch(val);
      }
    }

    async function loadCustomYouTubeTrack(ytId, title = 'Video', artist = 'Artista', duration = '3:30') {
      window._userInitiatedMusicPlayback = true;
      if (typeof window.openMusicPlayerStage === 'function') {
        window.openMusicPlayerStage();
      }
      stopMusicKaraokeSync();

      const titleEl = document.getElementById('activeMusicTitle');
      const artistEl = document.getElementById('activeMusicArtist');
      if (titleEl) titleEl.textContent = title;
      if (artistEl) artistEl.textContent = artist;

      // Intentar obtener letra sincronizada
      let lyrics = null;
      try {
        const lyricsUrl = `http://localhost:3000/api/music/lyrics?id=${encodeURIComponent(ytId)}&title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`;
        const res = await fetch(lyricsUrl);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data) && data.length > 0) {
            lyrics = data;
          }
        }
      } catch (err) {}

      if ((!lyrics || lyrics.length === 0) && typeof window.fetchLrclibSyncedLyrics === 'function') {
        try {
          const lrcRes = await window.fetchLrclibSyncedLyrics(artist, title, 210);
          if (lrcRes && Array.isArray(lrcRes.lyrics) && lrcRes.lyrics.length > 0) {
            lyrics = lrcRes.lyrics;
          }
        } catch (_) {}
      }

      if (!lyrics || lyrics.length === 0) {
        lyrics = [
          { time: 5, startTime: 5, endTime: 18, text: `Listen carefully to the melody of ${title}`, es: `Escucha atentamente la melodía de ${title}` },
          { time: 18, startTime: 18, endTime: 32, text: `Feel the rhythm and musical emotion by ${artist}`, es: `Siente el ritmo y la emoción musical de ${artist}` },
          { time: 32, startTime: 32, endTime: 50, text: "Touch any word in the lyrics to inspect its phonetic pronunciation", es: "Toca cualquier palabra de la letra para ver su pronunciación fonética" },
          { time: 50, startTime: 50, endTime: 75, text: "Sing along with the music to master spoken English fluency", es: "Canta con la música para dominar la fluidez en inglés hablado" },
          { time: 75, startTime: 75, endTime: 105, text: "Every stanza boosts your listening comprehension and TOEFL vocabulary", es: "Cada estrofa potencia tu comprensión auditiva y vocabulario TOEFL" },
          { time: 105, startTime: 105, endTime: 135, text: "Keep practicing daily with your favorite English songs and melodies", es: "Sigue practicando a diario con tus canciones y melodías favoritas en inglés" }
        ];
      }

      activeLyricsList = lyrics;
      currentKaraokeStanzaIndex = 0;
      renderLyricsFromList(lyrics);

      window.loadYouTubeSong(ytId, lyrics, 'yt_' + ytId);
      showFloatingToast(`Cargado: "${title}"`, '🎵');
    }

    window.loadSongToKaraoke = async function(trackName, artistName, previewUrl, artworkUrl, durationSec) {
      window._userInitiatedMusicPlayback = true;
      if (typeof window.openMusicPlayerStage === 'function') {
        window.openMusicPlayerStage();
      }

      const titleEl = document.getElementById('activeMusicTitle');
      const artistEl = document.getElementById('activeMusicArtist');
      if (titleEl) titleEl.textContent = trackName;
      if (artistEl) artistEl.textContent = artistName;

      // 1. Buscar en MUSIC_SESSION_TRACKS si coincide
      const matchIdx = MUSIC_SESSION_TRACKS.findIndex(t =>
        t.title.toLowerCase() === (trackName || '').toLowerCase() ||
        ((trackName || '').toLowerCase().includes(t.title.toLowerCase()) && (artistName || '').toLowerCase().includes(t.artist.toLowerCase()))
      );
      if (matchIdx !== -1) {
        selectMusicTrack(matchIdx);
        return;
      }

      // 2. Si no es de la lista local, resolver su YouTube Video ID
      let youtubeVideoId = null;
      if (typeof window.resolveYouTubeVideoId === 'function') {
        try {
          youtubeVideoId = await window.resolveYouTubeVideoId(artistName, trackName);
        } catch (e) {
          console.warn('Error resolviendo videoId:', e);
        }
      }
      const videoId = youtubeVideoId || 'xwtdhWltSIg';

      // 3. Obtener o generar letras sincronizadas
      let lyrics = null;
      if (typeof window.fetchLrclibSyncedLyrics === 'function') {
        try {
          const lrcRes = await window.fetchLrclibSyncedLyrics(artistName, trackName, durationSec || 210);
          if (lrcRes && Array.isArray(lrcRes.lyrics) && lrcRes.lyrics.length > 0) {
            lyrics = lrcRes.lyrics;
          }
        } catch (_) {}
      }

      if (!lyrics || lyrics.length === 0) {
        lyrics = [
          { time: 5, startTime: 5, endTime: 18, text: `Listen carefully to the melody of ${trackName}`, es: `Escucha atentamente la melodía de ${trackName}` },
          { time: 18, startTime: 18, endTime: 32, text: `Feel the rhythm and musical emotion by ${artistName}`, es: `Siente el ritmo y la emoción musical de ${artistName}` },
          { time: 32, startTime: 32, endTime: 50, text: "Touch any word in the lyrics to inspect its phonetic pronunciation", es: "Toca cualquier palabra de la letra para ver su pronunciación fonética" },
          { time: 50, startTime: 50, endTime: 75, text: "Sing along with the music to master spoken English fluency", es: "Canta con la música para dominar la fluidez en inglés hablado" },
          { time: 75, startTime: 75, endTime: 105, text: "Every stanza boosts your listening comprehension and TOEFL vocabulary", es: "Cada estrofa potencia tu comprensión auditiva y vocabulario TOEFL" },
          { time: 105, startTime: 105, endTime: 135, text: "Keep practicing daily with your favorite English songs and melodies", es: "Sigue practicando a diario con tus canciones y melodías favoritas en inglés" }
        ];
      }

      activeLyricsList = lyrics;
      window.activeLyricsList = lyrics;
      renderLyricsFromList(lyrics);

      const songId = (artistName + '_' + trackName).toLowerCase().replace(/[^a-z0-9_]/g, '_');
      window.loadYouTubeSong(videoId, lyrics, songId);
      showFloatingToast(`Reproduciendo "${trackName}"`, '🎵');
    };

    function loadYouTubeVideoById(ytId, title = 'Video', artist = 'Artista', customLyrics = null) {
      if (customLyrics) {
        activeLyricsList = customLyrics;
        loadCustomYouTubeTrack(ytId, title, artist);
      } else {
        loadCustomYouTubeTrack(ytId, title, artist);
      }
    }

    
    function returnToMusicSearch(stopMedia = true) {
      window._userInitiatedMusicPlayback = false;
  if (window.YouTubeBridge && typeof window.YouTubeBridge.detach === 'function') { try { window.YouTubeBridge.detach(); } catch (_) {} }
  if (window.activeYtPlayer && typeof window.activeYtPlayer.pauseVideo === 'function') { try { window.activeYtPlayer.pauseVideo(); } catch (_) {} }
  if (window.activeYtPlayer && typeof window.activeYtPlayer.stopVideo === 'function') { try { window.activeYtPlayer.stopVideo(); } catch (_) {} }
      if (KaraokeSyncEngine && typeof KaraokeSyncEngine.stop === 'function') {
        try { KaraokeSyncEngine.stop(); } catch (_) {}
      }
      if (stopMedia && typeof window.stopAllMedia === 'function') {
        try { window.stopAllMedia(); } catch (e) {}
      } else if (stopMedia && typeof window.stopAllAudioAndTimers === 'function') {
        try { window.stopAllAudioAndTimers(); } catch (e) {}
      }
      if (typeof window.pauseYouTubePlayer === 'function') {
        try { window.pauseYouTubePlayer(); } catch (_) {}
      }
      if (window._karaokePlaybackTimer) {
        clearInterval(window._karaokePlaybackTimer);
        window._karaokePlaybackTimer = null;
      }
      if (window.KaraokeSyncEngine && typeof window.KaraokeSyncEngine.stop === 'function') {
        try { window.KaraokeSyncEngine.stop(); } catch (_) {}
      }
      const audioEl = document.getElementById('mastereng-audio');
      if (audioEl) { try { audioEl.pause(); } catch (_) {} }

      const viewMusic = document.getElementById('view-music');
      const searchSub = document.getElementById('music-search-subview');
      const playerSub = document.getElementById('music-player-subview');
      const holoStage = document.getElementById('musicHolographicStage');
      const origVideoWrapper = document.getElementById('musicOriginalVideoWrapper');
      const origMetaWrapper = document.getElementById('musicOriginalMetaWrapper');
      if (playerSub) {
        playerSub.classList.add('hidden');
        playerSub.style.setProperty('display', 'none', 'important');
      }
      if (holoStage) {
        holoStage.classList.add('hidden');
        holoStage.style.setProperty('display', 'none', 'important');
      }
      if (origVideoWrapper) {
        origVideoWrapper.style.display = 'block';
      }
      if (origMetaWrapper) {
        origMetaWrapper.style.display = 'flex';
      }
      if (viewMusic) {
        viewMusic.classList.remove('hidden', 'offline-locked');
        viewMusic.style.setProperty('display', 'block', 'important');
        viewMusic.style.setProperty('visibility', 'visible', 'important');
        viewMusic.style.setProperty('opacity', '1', 'important');
        viewMusic.style.setProperty('pointer-events', 'auto', 'important');
      }
      if (searchSub) {
        searchSub.classList.remove('hidden', 'offline-locked');
        searchSub.style.setProperty('display', 'block', 'important');
        searchSub.style.setProperty('visibility', 'visible', 'important');
        searchSub.style.setProperty('opacity', '1', 'important');
        searchSub.style.setProperty('pointer-events', 'auto', 'important');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    // Renderizador de Cuadrícula de 12 Canciones Recomendadas
    function renderRecommendedSongsGrid(filter = '') {
      let target = document.getElementById('recommendedSongsGrid');
      let containerSec = document.getElementById('karaoke-recommendations');

      if (!target) {
        const parent = document.getElementById('musicTrendingSection') || document.getElementById('music-search-subview');
        if (parent) {
          parent.innerHTML = `
            <section id="karaoke-recommendations" class="w-full mt-4">
              <div class="flex items-center justify-between mb-4 px-1">
                <div class="flex items-center gap-2.5">
                  <span class="text-xl">🎧</span>
                  <div>
                    <h3 class="text-sm sm:text-base font-black text-white tracking-wide">
                      Recomendadas para tu Nivel (Sincronización Verificada)
                    </h3>
                    <p class="text-[11px] text-slate-400">Canciones optimizadas con letras iluminadas palabra por palabra y audio de estudio.</p>
                  </div>
                </div>
                <span class="text-[10px] font-mono font-bold text-cyan-300 bg-cyan-950/80 border border-cyan-500/40 px-2.5 py-1 rounded-full">
                  ${MUSIC_SESSION_TRACKS.length} Canciones
                </span>
              </div>
              <div id="recommendedSongsGrid" class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4"></div>
            </section>
          `;
          target = document.getElementById('recommendedSongsGrid');
          containerSec = document.getElementById('karaoke-recommendations');
        }
      }

      if (!target) return;

      target.style.setProperty('display', 'grid', 'important');
      target.classList.remove('hidden');
      if (containerSec) {
        containerSec.style.setProperty('display', 'block', 'important');
        containerSec.classList.remove('hidden');
      }

      const lower = (filter || '').toLowerCase().trim();
      const tracksToRender = MUSIC_SESSION_TRACKS.filter(t =>
        !lower ||
        t.title.toLowerCase().includes(lower) ||
        t.artist.toLowerCase().includes(lower) ||
        (t.genre && t.genre.toLowerCase().includes(lower))
      );

      target.innerHTML = tracksToRender.map((track) => {
        const origIdx = MUSIC_SESSION_TRACKS.findIndex(t => t.id === track.id);
        const badgeColor = track.levelBadgeClass || 'bg-amber-500/20 text-amber-300 border-amber-500/40';
        const levelLabel = track.level || 'B1';

        return `
          <div class="karaoke-song-card group bg-slate-900/90 border border-slate-800 hover:border-cyan-500/50 rounded-2xl p-3.5 shadow-xl transition-all duration-300 flex flex-col justify-between hover:shadow-cyan-500/10 hover:-translate-y-1">
            <div>
              <div class="relative w-full rounded-xl overflow-hidden mb-3 bg-slate-950 border border-slate-800 cursor-pointer shadow-inner aspect-video" onclick="selectMusicTrack(${origIdx})">
                <img src="https://img.youtube.com/vi/${track.youtubeId}/hqdefault.jpg" alt="${escapeMusicHtml(track.title)}" class="w-full h-full object-cover group-hover:scale-105 transition duration-300" onerror="this.onerror=null; this.src='https://img.youtube.com/vi/${track.youtubeId}/mqdefault.jpg';">
                <span class="absolute top-2 left-2 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border backdrop-blur-md ${badgeColor}">
                  ${levelLabel}
                </span>
                <span class="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-slate-950/85 text-[10px] font-mono font-bold text-cyan-300 border border-cyan-500/40 backdrop-blur-md">
                  ${track.duration}
                </span>
                <div class="absolute inset-0 bg-black/20 group-hover:bg-black/0 flex items-center justify-center transition">
                  <span class="w-10 h-10 rounded-full bg-cyan-500/90 text-slate-950 flex items-center justify-center text-sm font-bold shadow-lg group-hover:scale-110 transition">▶</span>
                </div>
              </div>
              <h4 class="text-sm font-extrabold text-white truncate" title="${escapeMusicHtml(track.title)}">${escapeMusicHtml(track.title)}</h4>
              <p class="text-xs text-cyan-400 font-bold truncate mb-1">${escapeMusicHtml(track.artist)}</p>
              <p class="text-[11px] text-slate-400 line-clamp-1">${escapeMusicHtml(track.genre || 'Hit')} &bull; Audio Oficial Sincronizado</p>
            </div>
            <div class="mt-3 pt-3 border-t border-slate-800/80">
              <button type="button" onclick="selectMusicTrack(${origIdx})"
                class="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-black text-xs transition cursor-pointer flex items-center justify-center gap-1.5 shadow-md shadow-cyan-600/30 active:scale-95">
                <span>🎤 Cantar Ahora</span>
              </button>
            </div>
          </div>
        `;
      }).join('');
    }
    window.renderRecommendedSongsGrid = renderRecommendedSongsGrid;

    // Apertura del portal de Música / Karaoke (vista de búsqueda y catálogo)
    function openMusicPortal() {
      // Limpieza universal ANTES de mostrar el buscador
      if (typeof window.hideAllModules === 'function') window.hideAllModules();

      const viewMusic = document.getElementById('view-music');
      const searchSub = document.getElementById('music-search-subview');
      const playerSub = document.getElementById('music-player-subview');
      const trendingSec = document.getElementById('musicTrendingSection');
      const recGrid = document.getElementById('recommendedSongsGrid');
      const karoCont = document.getElementById('karaoke-container');

      if (karoCont) {
        karoCont.classList.remove('hidden');
        karoCont.style.setProperty('display', 'block', 'important');
      }
      if (playerSub) {
        playerSub.classList.add('hidden');
        playerSub.style.setProperty('display', 'none', 'important');
      }
      if (viewMusic) {
        viewMusic.classList.remove('hidden', 'offline-locked');
        viewMusic.style.setProperty('display', 'block', 'important');
        viewMusic.style.setProperty('visibility', 'visible', 'important');
        viewMusic.style.setProperty('opacity', '1', 'important');
        viewMusic.style.setProperty('pointer-events', 'auto', 'important');
      }
      if (searchSub) {
        searchSub.classList.remove('hidden', 'offline-locked');
        searchSub.style.setProperty('display', 'block', 'important');
        searchSub.style.setProperty('visibility', 'visible', 'important');
        searchSub.style.setProperty('opacity', '1', 'important');
        searchSub.style.setProperty('pointer-events', 'auto', 'important');
      }
      if (trendingSec) {
        trendingSec.classList.remove('hidden');
        trendingSec.style.setProperty('display', 'block', 'important');
      }
      if (recGrid) {
        recGrid.classList.remove('hidden');
        recGrid.style.setProperty('display', 'grid', 'important');
      }
      window._activeModule = 'music';

      renderMusicTracksList('');
      renderRecommendedSongsGrid('');

      if (typeof window.clearMusicSearchInput === 'function') {
        try { window.clearMusicSearchInput(); } catch (_) {}
      }
      if (typeof window.scrollTo === 'function') {
        try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch (_) {}
      }
    }
    window.openMusicPortal = openMusicPortal;

    window.openMusicPlayerStage = function() {
      ['view-auth', 'view-home', 'view-path', 'view-stories', 'view-worldtour', 'ai-tutor-view', 'portal-3d-master-view', 'portalLoadingScreen'].forEach(function(id) {
        const el = document.getElementById(id);
        if (el) {
          el.classList.add('hidden');
          el.style.setProperty('display', 'none', 'important');
        }
      });

      const viewMusic = document.getElementById('view-music');
      if (viewMusic) {
        viewMusic.classList.remove('hidden', 'offline-locked');
        viewMusic.style.cssText = 'display: block !important; visibility: visible !important; opacity: 1 !important; pointer-events: auto !important; position: relative !important; z-index: 35 !important; width: 100% !important; max-width: 68rem !important; margin: 0 auto !important; padding: 1rem !important;';
      }

      const searchSub = document.getElementById('music-search-subview');
      if (searchSub) {
        searchSub.classList.add('hidden');
        searchSub.style.setProperty('display', 'none', 'important');
      }

      const playerSub = document.getElementById('music-player-subview');
      if (playerSub) {
        playerSub.classList.remove('hidden', 'offline-locked');
        playerSub.removeAttribute('style');
        playerSub.style.cssText = 'display: block !important; visibility: visible !important; opacity: 1 !important; pointer-events: auto !important; width: 100% !important;';
      }

      const grid = document.getElementById('musicStageColumnsGrid');
      if (grid) {
        grid.classList.remove('hidden');
        grid.style.setProperty('display', 'grid', 'important');
      }
      const leftCol = document.getElementById('musicPlayerLeftCol');
      if (leftCol) {
        leftCol.classList.remove('hidden');
        leftCol.style.setProperty('display', 'flex', 'important');
      }
      const rightCol = document.getElementById('musicLyricsRightCol');
      if (rightCol) {
        rightCol.classList.remove('hidden');
        rightCol.style.setProperty('display', 'flex', 'important');
      }

      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    function selectMusicTrack(idx) {
      if (typeof window.openMusicPlayerStage === 'function') {
        window.openMusicPlayerStage();
      }
      window._userInitiatedMusicPlayback = true;
      window.currentSongSessionId = Date.now();

      const searchSub = document.getElementById('music-search-subview');
      const playerSub = document.getElementById('music-player-subview');
      if (searchSub) {
        searchSub.style.setProperty('display', 'none', 'important');
        searchSub.classList.add('hidden');
      }
      if (playerSub) {
        playerSub.style.setProperty('display', 'block', 'important');
        playerSub.classList.remove('hidden');
      }

      // Asegurar que el reproductor de YouTube esté visible y el holográfico oculto
      const holoStage = document.getElementById('musicHolographicStage');
      if (holoStage) holoStage.style.display = 'none';
      const origVideoWrapper = document.getElementById('musicOriginalVideoWrapper');
      if (origVideoWrapper) {
        origVideoWrapper.style.setProperty('display', 'block', 'important');
        origVideoWrapper.classList.remove('hidden');
      }
      const origMetaWrapper = document.getElementById('musicOriginalMetaWrapper');
      if (origMetaWrapper) {
        origMetaWrapper.style.setProperty('display', 'flex', 'important');
        origMetaWrapper.classList.remove('hidden');
      }
      const ytIframe = document.getElementById('musicYouTubeIframe');
      if (ytIframe) {
        ytIframe.style.setProperty('display', 'block', 'important');
        ytIframe.classList.remove('hidden');
      }

      currentMusicIndex = idx;
      currentKaraokeStanzaIndex = 0;

      const track = MUSIC_SESSION_TRACKS[idx];
      if (!track) return;

      stopMusicKaraokeSync();
      if (KaraokeSyncEngine) {
        KaraokeSyncEngine.offsetSec = 0.0;
        KaraokeSyncEngine.updateOffsetBadgeUI();
      }
      window.lyricsOffset = 0.0;

      const titleEl = document.getElementById('activeMusicTitle');
      const artistEl = document.getElementById('activeMusicArtist');
      if (titleEl) titleEl.textContent = track.title;
      if (artistEl) artistEl.textContent = `${track.artist} ${track.genre ? '• ' + track.genre : ''}`;

      activeLyricsList = track.lyrics || [];
      window.activeLyricsList = activeLyricsList;
      renderLyricsFromList(activeLyricsList);
      renderMusicTracksList();

      if (track.youtubeId) {
        window.loadYouTubeSong(track.youtubeId, activeLyricsList, track.id);
      }

      if (typeof window.logAudioDiagnosticStatus === 'function') {
        window.logAudioDiagnosticStatus('YouTube', 'Playing', 100);
      }
      if (typeof window.scrollTo === 'function') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
    window.selectMusicTrack = selectMusicTrack;

    function renderLyrics(track) {
      if (track && track.lyrics) {
        activeLyricsList = track.lyrics;
        renderLyricsFromList(activeLyricsList);
      }
    }

    // ========================================================
    // INTERRUPTOR GLOBAL DE TRADUCCIÓN AL ESPAÑOL & LETRAS
    // ========================================================
    function toggleGlobalLyricsTranslation() {
      isGlobalSpanishTranslationActive = !isGlobalSpanishTranslationActive;
      const btn = document.getElementById('toggleGlobalTranslationBtn');
      if (btn) {
        if (isGlobalSpanishTranslationActive) {
          btn.className = 'px-2.5 py-1 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-400 text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer shadow-sm shadow-cyan-500/20 active:scale-95';
          btn.innerHTML = '<span>Traducción ES: ON</span>';
        } else {
          btn.className = 'px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer shadow-sm active:scale-95';
          btn.innerHTML = '<span>Traducción ES</span>';
        }
      }

      const translations = document.querySelectorAll('.music-stanza-translation, .lyric-es');
      translations.forEach(el => {
        if (isGlobalSpanishTranslationActive) {
          el.classList.remove('hidden');
          el.style.display = 'block';
        } else {
          el.classList.add('hidden');
          el.style.display = 'none';
        }
      });
    }

    function initLyricsScrollDetection() {
      if (typeof document === 'undefined') return;
      const targets = [
        document.getElementById('karaoke-lyrics-viewport'),
        document.getElementById('karaoke-lyrics-container'),
        document.getElementById('musicLyricsContainer')
      ].filter(Boolean);

      const onUserScroll = () => {
        window._isUserScrollingLyrics = true;
        if (_userScrollLyricsTimer) clearTimeout(_userScrollLyricsTimer);
        _userScrollLyricsTimer = setTimeout(() => {
          window._isUserScrollingLyrics = false;
        }, 3000);
      };

      targets.forEach((el) => {
        if (el._hasLyricsScrollListener) return;
        el._hasLyricsScrollListener = true;
        if (typeof el.addEventListener === 'function') {
          el.addEventListener('wheel', onUserScroll, { passive: true });
          el.addEventListener('touchmove', onUserScroll, { passive: true });
        }
      });
    }

    
    // Estilos móviles responsivos de alta precisión para pantalla dividida en teléfonos (< 768px):
    // 35dvh para el video de YouTube arriba y 65dvh para las letras abajo con scroll táctil suave
    function ensureKaraokeMobileResponsiveStyles() {
      if (typeof document === 'undefined') return;
      if (document.getElementById('karaoke-mobile-responsive-styles')) return;
      const styleEl = document.createElement('style');
      styleEl.id = 'karaoke-mobile-responsive-styles';
      styleEl.textContent = `
        @media (max-width: 767px) {
          #view-music {
            padding: 0 !important;
            margin: 0 !important;
            max-width: 100vw !important;
            width: 100vw !important;
            height: 100dvh !important;
            overflow: hidden !important;
          }
          #music-player-subview {
            display: flex !important;
            flex-direction: column !important;
            height: 100dvh !important;
            max-height: 100dvh !important;
            width: 100vw !important;
            overflow: hidden !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          #musicStageColumnsGrid {
            display: flex !important;
            flex-direction: column !important;
            height: 100% !important;
            gap: 0 !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          #musicPlayerLeftCol {
            height: 35dvh !important;
            min-height: 35dvh !important;
            max-height: 35dvh !important;
            width: 100% !important;
            padding: 0 !important;
            margin: 0 !important;
            border-radius: 0 !important;
            border: none !important;
            flex-shrink: 0 !important;
            display: flex !important;
            flex-direction: column !important;
            justify-content: flex-start !important;
            background: #000000 !important;
            position: relative !important;
            z-index: 20 !important;
          }
          #musicOriginalVideoWrapper {
            height: 100% !important;
            width: 100% !important;
            max-height: 100% !important;
            aspect-ratio: auto !important;
            border-radius: 0 !important;
            border: none !important;
            background: #000000 !important;
          }
          #yt-karaoke-mount {
            width: 100% !important;
            height: 100% !important;
          }
          #musicOriginalMetaWrapper {
            display: none !important;
          }
          #musicHolographicStage {
            display: none !important;
          }
          #musicLyricsRightCol {
            height: 65dvh !important;
            min-height: 65dvh !important;
            max-height: 65dvh !important;
            width: 100% !important;
            border-radius: 0 !important;
            border: none !important;
            border-top: 2px solid rgba(56, 189, 248, 0.4) !important;
            padding: 8px 12px !important;
            flex: 1 1 65dvh !important;
            display: flex !important;
            flex-direction: column !important;
            background: #0f172a !important;
            overflow: hidden !important;
            position: relative !important;
            z-index: 10 !important;
          }
          #karaoke-lyrics-viewport {
            flex: 1 1 auto !important;
            height: 100% !important;
            max-height: 100% !important;
            overflow-y: auto !important;
            overflow-x: hidden !important;
            -webkit-overflow-scrolling: touch !important;
            scroll-behavior: smooth !important;
            padding-bottom: 40px !important;
          }
          .karaoke-lyric-row, .stanza-card {
            padding: 8px 12px !important;
            margin-bottom: 8px !important;
            background: rgba(15, 23, 42, 0.75) !important;
            border: 1px solid rgba(56, 189, 248, 0.2) !important;
            border-radius: 14px !important;
          }
          .lyric-verse-line, .lyric-en, .k-word {
            color: #ffffff !important;
            font-size: 1.05rem !important;
            line-height: 1.5 !important;
            text-shadow: 0 1px 4px rgba(0, 0, 0, 0.9) !important;
          }
          .karaoke-lyric-row.active .lyric-verse-line,
          .karaoke-lyric-row.active .k-word,
          .lyric-active .k-word {
            color: #38bdf8 !important;
            font-weight: 800 !important;
            text-shadow: 0 0 14px rgba(56, 189, 248, 0.8) !important;
          }
        }
      `;
      (document.head || document.documentElement).appendChild(styleEl);
    }
    ensureKaraokeMobileResponsiveStyles();

    function renderLyricsFromList(lyrics) {
      ensureKaraokeMobileResponsiveStyles();
      activeLyricsList = lyrics;
      window.activeLyricsList = lyrics;
      if (typeof window.translateAllStanzasToSpanish === 'function') {
        try { window.translateAllStanzasToSpanish(lyrics); } catch (_) {}
      }
      lastActiveStanzaIndex = -1;
      lastActiveWordIndex = -1;
      window._lastActiveStanzaIndex = -1;
      window._lastActiveWordIndex = -1;
      window.lastActiveStanzaIdx = -1;
      window.lastActiveWordIdx = -1;
      initLyricsScrollDetection();

      const container = document.getElementById('karaoke-lyrics-container') || document.getElementById('karaoke-lyrics-viewport') || document.getElementById('musicLyricsContainer');
      const badge = document.getElementById('karaokeTimeBadge');
      if (!container || !lyrics) return;

      const firstVerseTime = (lyrics.length > 0 && typeof lyrics[0].time === 'number') ? lyrics[0].time : 0;
      if (firstVerseTime > 1.5) {
        currentKaraokeStanzaIndex = -1;
      } else {
        currentKaraokeStanzaIndex = 0;
      }

      ensureKaraokeOffsetControls();
      const showEs = (typeof window.isSpanishTranslationActive !== 'undefined' ? window.isSpanishTranslationActive : isGlobalSpanishTranslationActive);

      container.innerHTML = lyrics.map((stanza, lIdx) => {
        const lineTime = typeof stanza.startTime === 'number' ? stanza.startTime : (typeof stanza.time === 'number' ? stanza.time : 0);
        const nextStanzaObj = lIdx < lyrics.length - 1 ? lyrics[lIdx + 1] : null;
        const nextTime = nextStanzaObj
          ? (typeof nextStanzaObj.startTime === 'number' ? nextStanzaObj.startTime : (typeof nextStanzaObj.time === 'number' ? nextStanzaObj.time : lineTime + 6))
          : lineTime + 6;
        const stanzaDuration = Math.max(1.5, (typeof stanza.endTime === 'number' && stanza.endTime > lineTime) ? (stanza.endTime - lineTime) : (nextTime - lineTime));
        stanza.startTime = lineTime;
        stanza.time = lineTime;
        stanza.endTime = lineTime + stanzaDuration;

        const verses = Array.isArray(stanza.lines) && stanza.lines.length > 0
          ? stanza.lines
          : (stanza.text || '').split(/\r?\n/).map(v => v.trim()).filter(Boolean);
        if (!Array.isArray(stanza.words) || stanza.words.length === 0) {
          stanza.words = (verses.join(' ') || stanza.text || '').split(/\s+/).filter(Boolean);
        }

        const totalVerses = verses.length || 1;
        const verseDuration = stanzaDuration / totalVerses;

        let wordStanzaCounter = 0;
        const renderedVerses = (verses.length > 0 ? verses : [stanza.text || '']).map((verseStr, vIdx) => {
          const rawWords = verseStr.split(/\s+/).filter(Boolean);
          const wordsCount = rawWords.length || 1;
          const vStart = lineTime + (vIdx * verseDuration);

          const renderedWords = rawWords.map((w, wIdx) => {
            const cleanWord = w.toLowerCase().replace(/[^a-z']/g, '');
            const wStart = (vStart + (wIdx / wordsCount) * verseDuration).toFixed(2);
            const wEnd = (vStart + ((wIdx + 1) / wordsCount) * verseDuration).toFixed(2);
            const safeEscaped = escapeMusicHtml(w);
            const currentWordIdx = wordStanzaCounter++;
            return `<span class="k-word lyric-word cursor-pointer inline-block transition-all duration-150" data-widx="${currentWordIdx}" data-word-idx="${currentWordIdx}" data-index="${currentWordIdx}" data-w-start="${wStart}" data-w-end="${wEnd}" onclick="event.stopPropagation(); inspectLyricsWord('${cleanWord}', event)" title="Ver fonética IPA">${safeEscaped} </span>`;
          }).join('');

          return `<span class="lyric-verse-line block">${renderedWords}</span>`;
        }).join('');

        const isCurrent = lIdx === currentKaraokeStanzaIndex;
        const esText = stanza.textEs || stanza.es || '';

        const lineMins = Math.floor(lineTime / 60);
        const lineSecs = Math.floor(lineTime % 60);
        const lineTimeStr = `${lineMins}:${lineSecs < 10 ? '0' : ''}${lineSecs}`;

        return `
          <div id="karaokeStanza-${lIdx}"
            class="karaoke-lyric-row karaoke-lyric-line lyric-line stanza-card relative ${isCurrent ? 'active lyric-active' : 'lyric-inactive'}"
            data-sidx="${lIdx}"
            data-start="${lineTime}"
            data-end="${stanza.endTime}"
            onclick="window.handleStanzaClick(${lIdx}, ${lineTime}, event)">
            <div class="flex items-center justify-between mb-1.5 gap-2 pointer-events-none">
              <span class="text-[10px] font-mono font-bold text-sky-300 bg-sky-950/80 border border-sky-500/40 px-2 py-0.5 rounded-md pointer-events-auto shadow-sm">${lineTimeStr}</span>
              <button type="button"
                      onclick="event.stopPropagation(); window.syncKaraokeAtStanza(${lIdx}, ${lineTime})"
                      class="px-2 py-0.5 rounded-md bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-400/40 text-cyan-200 hover:text-white text-[10px] font-black flex items-center gap-1 shadow-sm transition active:scale-95 cursor-pointer pointer-events-auto"
                      title="Sincronizar el video exactamente en este verso">
                <span>🎯 Sincronizar aquí</span>
              </button>
            </div>
            <div class="lyric-en">${renderedVerses}</div>
            <div class="lyric-es music-stanza-translation stanza-translation ${showEs ? '' : 'hidden'}" id="stanza-es-${lIdx}" style="display: ${showEs ? 'block' : 'none'};">
              ${escapeMusicHtml(esText)}
            </div>
          </div>
        `;
      }).join('');

      const altContainer = document.getElementById('musicLyricsContainer');
      if (altContainer && altContainer !== container) {
        altContainer.innerHTML = container.innerHTML;
      }

      KaraokeSyncEngine.lyricNodes = Array.from(container.querySelectorAll('.karaoke-lyric-row, .karaoke-lyric-line, .lyric-line, .stanza-card'));
      KaraokeSyncEngine.lyricsData = lyrics;
      KaraokeSyncEngine.stanzas = lyrics;
      KaraokeSyncEngine.currentIndex = -1;
      KaraokeSyncEngine.currentLyricIndex = -1;
      KaraokeSyncEngine.updateOffsetBadgeUI();
    }

    window.applyAutoIntroOffset = function(introSec) {
      window.lyricsOffset = 0.0;
      if (KaraokeSyncEngine) {
        KaraokeSyncEngine.setExactOffset(window.lyricsOffset, KaraokeSyncEngine.currentSongId);
      }
    };

    window.syncKaraokeAtStanza = function(stanzaIdx, lineTime) {
      let curTime = 0;
      if (window.YouTubeBridge && typeof window.YouTubeBridge.currentTime === 'number' && window.YouTubeBridge.currentTime > 0) {
        curTime = window.YouTubeBridge.currentTime;
      } else if (window.activeYtPlayer && typeof window.activeYtPlayer.getCurrentTime === 'function') {
        curTime = window.activeYtPlayer.getCurrentTime();
      } else if (KaraokeSyncEngine && KaraokeSyncEngine.lastYtTime > 0) {
        curTime = KaraokeSyncEngine.lastYtTime;
      }

      const sId = (KaraokeSyncEngine && KaraokeSyncEngine.currentSongId) || 'current';
      const newOffset = Math.round((lineTime - curTime) * 10) / 10;

      if (KaraokeSyncEngine) {
        KaraokeSyncEngine.setExactOffset(newOffset, sId);
      } else {
        window.lyricsOffset = newOffset;
      }

      try {
        localStorage.setItem('karaoke_sync_v5_' + sId, String(newOffset));
      } catch (_) {}

      if (typeof showFloatingToast === 'function') {
        const sign = newOffset >= 0 ? '+' : '';
        showFloatingToast(`🎯 Sincronizado en ${sign}${newOffset}s`, '🎯');
      }
    };

    // Al hacer clic en cualquier línea (.karaoke-lyric-row): saltar el video a ese verso e iluminarla de inmediato
    window.handleStanzaClick = function(stanzaIdx, lineTime, event) {
      if (event && event.target && event.target.closest('button')) return;

      const offsetSec = (KaraokeSyncEngine && typeof KaraokeSyncEngine.offsetSec === 'number')
        ? KaraokeSyncEngine.offsetSec
        : (window.lyricsOffset || 0);
      const targetTime = Math.max(0, Number(lineTime) - offsetSec);

      if (window.YouTubeBridge && typeof window.YouTubeBridge.seekTo === 'function') {
        window.YouTubeBridge.seekTo(targetTime);
      }

      if (KaraokeSyncEngine && typeof KaraokeSyncEngine.highlightIndex === 'function') {
        KaraokeSyncEngine.highlightIndex(stanzaIdx);
      } else if (typeof highlightKaraokeStanza === 'function') {
        highlightKaraokeStanza(stanzaIdx, true);
      }
    };

    // Sincronización Interactiva al pulsar botón "🎯 Sincronizar voz aquí"
    window.syncStanzaHere = function(lineTime, stanzaIdx, event) {
      if (event) {
        if (typeof event.stopPropagation === 'function') event.stopPropagation();
        if (typeof event.preventDefault === 'function') event.preventDefault();
      }
      const player = window.activeYtPlayer || ytMusicPlayer || window._holoYtPlayer;
      let curTime = 0;
      if (player && typeof player.getCurrentTime === 'function') {
        try { curTime = player.getCurrentTime(); } catch (_) {}
      } else if (window.ytMasterState && typeof window.ytMasterState.currentTime === 'number') {
        curTime = window.ytMasterState.currentTime;
      }

      const exactOffset = Math.round((lineTime - curTime) * 10) / 10;
      if (KaraokeSyncEngine && typeof KaraokeSyncEngine.setExactOffset === 'function') {
        KaraokeSyncEngine.setExactOffset(exactOffset, KaraokeSyncEngine.currentSongId);
      } else {
        window.lyricsOffset = exactOffset;
      }

      if (KaraokeSyncEngine && typeof KaraokeSyncEngine.highlightIndex === 'function') {
        KaraokeSyncEngine.highlightIndex(stanzaIdx);
      } else if (typeof highlightKaraokeStanza === 'function') {
        highlightKaraokeStanza(stanzaIdx, true);
      }

      if (typeof showFloatingToast === 'function') {
        const sign = exactOffset >= 0 ? '+' : '';
        showFloatingToast(`🎯 Voz sincronizada aquí: ${sign}${exactOffset.toFixed(1)}s`, '🎯');
      }
    };

    function renderMusicLyrics(lyrics) {
      return renderLyricsFromList(lyrics);
    }

    let karaokeAudioTracker = null;

    function setupAudioVideoTimeUpdateListener() {
      if (!karaokeAudioTracker) {
        karaokeAudioTracker = document.getElementById('karaokeAudioSync');
        if (!karaokeAudioTracker) {
          karaokeAudioTracker = document.createElement('audio');
          karaokeAudioTracker.id = 'karaokeAudioSync';
          karaokeAudioTracker.style.display = 'none';
          document.body.appendChild(karaokeAudioTracker);
        }
        karaokeAudioTracker.addEventListener('timeupdate', () => {
          handleKaraokeTimeUpdate(karaokeAudioTracker.currentTime);
        });
      }
      return karaokeAudioTracker;
    }

    function handleKaraokeTimeUpdate(currentTime) {
      if (window.KaraokeSyncEngine && window.KaraokeSyncEngine.stanzas && window.KaraokeSyncEngine.stanzas.length > 0) {
        const timeToSync = (typeof currentTime === 'number' && !isNaN(currentTime))
          ? currentTime
          : window.KaraokeSyncEngine.getCurrentPlaybackTime();
        window.KaraokeSyncEngine.syncFrame(timeToSync, false);
        window.KaraokeSyncEngine.updateSeekBarUI(timeToSync);
        return;
      }

      const lyrics = activeLyricsList;
      if (!lyrics || lyrics.length === 0) return;

      const activePlayer = window._holoYtPlayer || (typeof ytMusicPlayer !== 'undefined' ? ytMusicPlayer : null) || document.getElementById('karaokeAudioSync') || document.getElementById('karaokeAudioTracker');
      const playbackTime = (typeof currentTime === 'number' && !isNaN(currentTime))
        ? currentTime
        : ((activePlayer && typeof activePlayer.getCurrentTime === 'function')
            ? activePlayer.getCurrentTime()
            : (activePlayer && typeof activePlayer.currentTime === 'number' ? activePlayer.currentTime : 0));

      // const playbackTime = activePlayer.getCurrentTime();
      // const calibratedTime = playbackTime + window.lyricsOffset;
      const calibratedTime = (typeof currentTime === 'number' && !isNaN(currentTime))
        ? currentTime
        : (playbackTime + (typeof window.lyricsOffset === 'number' ? window.lyricsOffset : 0.0));

      // Normalizar startTime en cada estrofa
      lyrics.forEach((st) => {
        if (typeof st.startTime !== 'number') {
          st.startTime = (typeof st.time === 'number') ? st.time : 0;
        }
        st.time = st.startTime;
      });

      const firstStanza = lyrics[0];
      const firstStanzaStartTime = firstStanza ? firstStanza.startTime : 0;
      const badge = document.getElementById('karaokeTimeBadge');
      const introBanner = document.getElementById('karaokeIntroBanner');

      // Si calibratedTime < firstStanza.startTime, el estado debe ser estrictamente "🎶 [Intro Instrumental]"
      if (calibratedTime < firstStanzaStartTime) {
        if (badge) badge.textContent = '🎶 [Intro Instrumental]'; // 🎶 [Música Instrumental]
        if (introBanner) { introBanner.style.display = 'none'; if (typeof introBanner.remove === 'function') introBanner.remove(); }
        currentKaraokeStanzaIndex = -1;

        if (window._lastActiveStanzaIndex !== -1 || lastActiveStanzaIndex !== -1 || window.lastActiveStanzaIdx !== -1) {
          lastActiveStanzaIndex = -1;
          window._lastActiveStanzaIndex = -1;
          window.lastActiveStanzaIdx = -1;
          lastActiveWordIndex = -1;
          window._lastActiveWordIndex = -1;
          window.lastActiveWordIdx = -1;

          const lines = document.querySelectorAll('#karaoke-lyrics-container .lyric-line, #musicLyricsContainer .lyric-line, .stanza-card');
          lines.forEach(lineEl => {
            lineEl.classList.remove('active', 'lyric-active', 'scale-[1.02]', 'border-cyan-400', 'bg-cyan-950/80', 'text-white');
            if (!lineEl.classList.contains('lyric-inactive')) {
              lineEl.classList.add('lyric-inactive');
            }
            const wordSpans = lineEl.querySelectorAll('.k-word, .lyric-word');
            wordSpans.forEach(wEl => {
              wEl.classList.remove('lit', 'word-sung', 'word-active');
              if (!wEl.classList.contains('word-inactive')) wEl.classList.add('word-inactive');
            });
          });
        }
        return;
      }

      if (introBanner && introBanner.style.display !== 'none') introBanner.style.display = 'none';

      // Condición estricta de asignación de estrofa:
      // calibratedTime >= currentStanza.startTime && calibratedTime < nextStanza.startTime
      let matchedIdx = -1;
      for (let i = 0; i < lyrics.length; i++) {
        const currentStanza = lyrics[i];
        const nextStanza = lyrics[i + 1];
        const nextStanzaStartTime = nextStanza
          ? (typeof nextStanza.startTime === 'number' ? nextStanza.startTime : nextStanza.time)
          : 999999;

        if (calibratedTime >= currentStanza.startTime && calibratedTime < nextStanzaStartTime) {
          matchedIdx = i;
          break;
        }
      }

      if (matchedIdx === -1 && lyrics.length > 0 && calibratedTime >= lyrics[lyrics.length - 1].startTime) {
        matchedIdx = lyrics.length - 1;
      }
      if (matchedIdx === -1 && calibratedTime >= firstStanzaStartTime) matchedIdx = 0;

      const totalStanzas = lyrics.length;
      const stanzaChanged = (matchedIdx !== window._lastActiveStanzaIndex);

      // 1. Si la estrofa activa calculada es IGUAL a 'lastActiveStanzaIndex', NO toques las clases de las estrofas. Solo evalúa la palabra interna.
      if (stanzaChanged) {
        if (badge) badge.textContent = `Estrofa ${matchedIdx + 1} de ${totalStanzas}`;

        const lines = document.querySelectorAll('#karaoke-lyrics-container .lyric-line, #musicLyricsContainer .lyric-line, .stanza-card');
        lines.forEach((lineEl, idx) => {
          if (idx === matchedIdx) {
            lineEl.classList.add('active', 'lyric-active', 'scale-[1.02]', 'border-cyan-400', 'bg-cyan-950/80', 'text-white');
            lineEl.classList.remove('lyric-inactive');
          } else {
            lineEl.classList.remove('active', 'lyric-active', 'scale-[1.02]', 'border-cyan-400', 'bg-cyan-950/80', 'text-white');
            if (!lineEl.classList.contains('lyric-inactive')) {
              lineEl.classList.add('lyric-inactive');
            }
            // Versos pasados permanecen iluminados como sung, versos futuros permanecen inactivos
            const otherWords = lineEl.querySelectorAll('.k-word, .lyric-word');
            if (idx < matchedIdx) {
              otherWords.forEach(wEl => {
                if (!wEl.classList.contains('word-active')) wEl.classList.add('lit', 'word-active', 'word-sung');
                wEl.classList.remove('word-inactive');
              });
            } else {
              otherWords.forEach(wEl => {
                wEl.classList.remove('lit', 'word-active', 'word-sung');
                if (!wEl.classList.contains('word-inactive')) wEl.classList.add('word-inactive');
              });
            }
          }
        });

        // 4. El desplazamiento suave ('scrollIntoView') SOLO debe ejecutarse una única vez cuando cambie 'lastActiveStanzaIndex'.
        const currentStanzaEl = document.getElementById(`karaokeStanza-${matchedIdx}`);
        if (currentStanzaEl && !window._isUserScrollingLyrics && typeof currentStanzaEl.scrollIntoView === 'function') {
          currentStanzaEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }

        lastActiveStanzaIndex = matchedIdx;
        window._lastActiveStanzaIndex = matchedIdx;
        window.lastActiveStanzaIdx = matchedIdx;
        lastActiveWordIndex = -1;
        window._lastActiveWordIndex = -1;
        window.lastActiveWordIdx = -1;
        currentKaraokeStanzaIndex = matchedIdx;
      }

      // Evaluación interna de palabra por palabra de la estrofa activa:
      const activeStanza = lyrics[matchedIdx];
      const lineStart = typeof activeStanza.startTime === 'number' ? activeStanza.startTime : (typeof activeStanza.time === 'number' ? activeStanza.time : 0);
      const nextStanza = lyrics[matchedIdx + 1];
      const lineEnd = nextStanza
        ? (typeof nextStanza.startTime === 'number' ? nextStanza.startTime : nextStanza.time)
        : (lineStart + (window._currentTrackTotalDuration ? Math.max(3, window._currentTrackTotalDuration - lineStart) : 6));
      const duration = Math.max(1.5, lineEnd - lineStart);
      const elapsed = calibratedTime - lineStart;
      const progress = Math.min(1, Math.max(0, elapsed / duration));

      const currentStanzaEl = document.getElementById(`karaokeStanza-${matchedIdx}`);
      const words = currentStanzaEl ? currentStanzaEl.querySelectorAll('.k-word, .lyric-word') : [];
      const totalWords = words.length;
      const activeWordIndex = totalWords > 0 ? Math.min(totalWords - 1, Math.floor(progress * totalWords)) : 0;

      // 2. Si la palabra activa calculada dentro de esa estrofa es IGUAL a 'lastActiveWordIndex', NO toques el DOM.
      // 3. PROHIBIDO alterar 'innerHTML' o remover/añadir clases si los índices no han cambiado.
      // webkitBackgroundClip
      if (activeWordIndex !== window._lastActiveWordIndex) {
        lastActiveWordIndex = activeWordIndex;
        window._lastActiveWordIndex = activeWordIndex;
        window.lastActiveWordIdx = activeWordIndex;
        for (let w = 0; w < totalWords; w++) {
          const wEl = words[w];
          if (w <= activeWordIndex) {
            if (!wEl.classList.contains('word-active')) {
              wEl.classList.add('lit');
              wEl.classList.add('word-active');
              wEl.classList.remove('word-inactive');
            }
          } else {
            if (!wEl.classList.contains('word-inactive')) {
              wEl.classList.add('word-inactive');
              wEl.classList.remove('lit');
              wEl.classList.remove('word-active');
            }
          }
        }
      }
    }

        function highlightKaraokeStanza(stanzaIdx, autoScroll = true) {
      currentKaraokeStanzaIndex = stanzaIdx;
      window._lastActiveStanzaIndex = stanzaIdx;
      lastActiveStanzaIndex = stanzaIdx;
      window.lastActiveStanzaIdx = stanzaIdx;
      const lyrics = activeLyricsList;
      if (!lyrics || !lyrics[stanzaIdx]) return;
      const targetTime = typeof lyrics[stanzaIdx].time === 'number' ? lyrics[stanzaIdx].time : 0;
      handleKaraokeTimeUpdate(targetTime);

      const lines = document.querySelectorAll('#karaoke-lyrics-container .lyric-line, #musicLyricsContainer .lyric-line, .stanza-card');
      lines.forEach((lineEl, idx) => {
        if (idx === stanzaIdx) {
          lineEl.classList.add('active', 'lyric-active', 'scale-[1.02]', 'border-cyan-400', 'bg-cyan-950/80', 'text-white');
          lineEl.classList.remove('lyric-inactive');
        } else {
          lineEl.classList.remove('active', 'lyric-active', 'scale-[1.02]', 'border-cyan-400', 'bg-cyan-950/80', 'text-white');
          if (!lineEl.classList.contains('lyric-inactive')) lineEl.classList.add('lyric-inactive');
          const otherWords = lineEl.querySelectorAll('.k-word, .lyric-word');
          if (idx < stanzaIdx) {
            otherWords.forEach(wEl => {
              wEl.classList.add('lit', 'word-active', 'word-sung');
              wEl.classList.remove('word-inactive');
            });
          } else {
            otherWords.forEach(wEl => {
              wEl.classList.remove('lit', 'word-active', 'word-sung');
              wEl.classList.add('word-inactive');
            });
          }
        }
      });
      if (autoScroll) {
        const currentStanzaEl = document.getElementById(`karaokeStanza-${stanzaIdx}`);
        if (currentStanzaEl && typeof currentStanzaEl.scrollIntoView === 'function') {
          currentStanzaEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    }

    // ========================================================
    // SINCRONIZACIÓN EN VIVO (RELOJ MAESTRO DE ALTA PRECISIÓN A 60HZ)
    // ========================================================
    function syncKaraokeToTime() {
      if (!isKaraokeSyncRunning) return;
      if (window.KaraokeSyncEngine && window.KaraokeSyncEngine.stanzas && window.KaraokeSyncEngine.stanzas.length > 0) {
        const t = window.KaraokeSyncEngine.getCurrentPlaybackTime();
        window.KaraokeSyncEngine.syncFrame(t, false);
        window.KaraokeSyncEngine.updateSeekBarUI(t);
        return;
      }
      const lyrics = activeLyricsList;
      if (!lyrics || lyrics.length === 0) return;

      const ytPlayer = ytMusicPlayer || window._holoYtPlayer;
      const rawMasterTime = getMasterPlaybackTime();
      let currentTime = rawMasterTime + (typeof window.lyricsOffset === 'number' ? window.lyricsOffset : 0.0);

      // Escala proporcional por duracion SOLO para canciones sin sincronizar con tiempo aproximado
      const duracionRealPlayer = (ytPlayer && typeof ytPlayer.getDuration === 'function')
        ? ytPlayer.getDuration()
        : (ytMasterState.duration || 0);
      if (duracionRealPlayer > 30) {
        try {
          const hasApprox = activeLyricsList && activeLyricsList.length > 0 && activeLyricsList.some(s => s.isApproximatedSync);
          if (hasApprox) {
            const duracionTotalLetra = window._currentTrackTotalDuration || (activeLyricsList[activeLyricsList.length - 1].time + 10);
            if (duracionTotalLetra > 30 && Math.abs(duracionRealPlayer - duracionTotalLetra) > 5) {
              const factorEscala = duracionRealPlayer / duracionTotalLetra;
              if (Math.abs(factorEscala - 1) < 0.25) {
                if (!window._karaokeScaledMap) window._karaokeScaledMap = {};
                const kKey = `${currentMusicIndex}_${Math.round(duracionRealPlayer)}`;
                if (!window._karaokeScaledMap[kKey]) {
                  window._karaokeScaledMap[kKey] = true;
                  activeLyricsList.forEach(st => {
                    const tiempoEstrofaOriginal = typeof st.originalTime === 'number' ? st.originalTime : (typeof st.time === 'number' ? st.time : 0);
                    if (typeof st.originalTime !== 'number') st.originalTime = tiempoEstrofaOriginal;
                    st.time = Math.round(tiempoEstrofaOriginal * factorEscala * 100) / 100;
                  });
                  renderLyricsFromList(activeLyricsList);
                }
              }
            }
          }
        } catch (_) {}
      }

      const tracker = setupAudioVideoTimeUpdateListener();
      if (tracker) {
        tracker.currentTime = Math.max(0, currentTime);
        tracker.dispatchEvent(new Event('timeupdate'));
      } else {
        handleKaraokeTimeUpdate(Math.max(0, currentTime));
      }
    }

    // ========================================================
    // PAUSA SIMULTÁNEA UNIFICADA Y CONTROL ANTI-DOBLE AUDIO
    // ========================================================
    function syncPauseAllMusicPlayers() {
      // 1. Pausa simultáneamente #mastereng-audio, resetea a 0 y lo silencia (cero audio residual)
      const audioEl = document.getElementById('mastereng-audio');
      if (audioEl) {
        try {
          audioEl.pause();
          audioEl.currentTime = 0;
          audioEl.muted = true;
        } catch (_) {}
      }
      const syncAudio = document.getElementById('karaokeAudioSync') || document.getElementById('karaokeAudioTracker');
      if (syncAudio) {
        try {
          syncAudio.pause();
          syncAudio.currentTime = 0;
          syncAudio.muted = true;
        } catch (_) {}
      }
      if (window._holoAudioNativePlayer) {
        try {
          window._holoAudioNativePlayer.pause();
          window._holoAudioNativePlayer.currentTime = 0;
          window._holoAudioNativePlayer.muted = true;
        } catch (_) {}
      }

      // 2. Enviar {"event":"command","func":"pauseVideo","args":""} al #musicYouTubeIframe y #musicHoloYoutubeIframe
      const iframe = document.getElementById('musicYouTubeIframe');
      if (iframe && iframe.contentWindow) {
        try {
          iframe.contentWindow.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*');
        } catch (_) {}
      }
      const holoIframe = document.getElementById('musicHoloYoutubeIframe');
      if (holoIframe && holoIframe.contentWindow) {
        try {
          holoIframe.contentWindow.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*');
        } catch (_) {}
      }

      // 3. Pausar instancias de la API YT.Player
      if (window.activeYtPlayer && typeof window.activeYtPlayer.pauseVideo === 'function') {
        try { window.activeYtPlayer.pauseVideo(); } catch (_) {}
      }
      if (ytMusicPlayer && typeof ytMusicPlayer.pauseVideo === 'function') {
        try { ytMusicPlayer.pauseVideo(); } catch (_) {}
      }
      if (window.ytMusicPlayer && typeof window.ytMusicPlayer.pauseVideo === 'function') {
        try { window.ytMusicPlayer.pauseVideo(); } catch (_) {}
      }
      if (window._holoYtPlayer && typeof window._holoYtPlayer.pauseVideo === 'function') {
        try { window._holoYtPlayer.pauseVideo(); } catch (_) {}
      }
      if (window.ytPlayer && typeof window.ytPlayer.pauseVideo === 'function') {
        try { window.ytPlayer.pauseVideo(); } catch (_) {}
      }

      // 4. Congelar reloj maestro y detener de inmediato el seguimiento y avance de la letra
      ytMasterState.isPlaying = false;
      ytMasterState.playerState = 2;
      stopMusicKaraokeSync();
    }
    window.syncPauseAllMusicPlayers = syncPauseAllMusicPlayers;

    // Listener de exclusión mutua: si #mastereng-audio se reproduce, pausar YouTube
    if (typeof document !== 'undefined') {
      const initAudioMutualExclusion = () => {
        const audioEl = document.getElementById('mastereng-audio');
        if (audioEl && typeof audioEl.addEventListener === 'function' && !audioEl._hasAudioSyncMutex) {
          audioEl._hasAudioSyncMutex = true;
          audioEl.addEventListener('play', () => {
            if (ytMusicPlayer && typeof ytMusicPlayer.pauseVideo === 'function') {
              try { ytMusicPlayer.pauseVideo(); } catch (_) {}
            }
            const ifr = document.getElementById('musicYouTubeIframe');
            if (ifr && ifr.contentWindow) {
              try { ifr.contentWindow.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*'); } catch (_) {}
            }
          });
        }
      };
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initAudioMutualExclusion);
      } else {
        setTimeout(initAudioMutualExclusion, 0);
      }
    }

    // ========================================================
    // SALTO TEMPORAL Y SINCRONIZACIÓN DE ESTROFA
    // ========================================================
    function seekToStanza(seconds, stanzaIdx = null) {
      const lineTime = parseFloat(seconds) || 0;
      const sIdx = (stanzaIdx !== null && stanzaIdx !== undefined && stanzaIdx >= 0) ? stanzaIdx : 0;
      window.handleStanzaClick(sIdx, lineTime);
    }
    window.seekToStanza = seekToStanza;

    function seekYouTubePlayer(seconds, stanzaIdx = null) {
      seekToStanza(seconds, stanzaIdx);
    }
    window.seekYouTubePlayer = seekYouTubePlayer;

    // ========================================================
    // BÚSQUEDA Y FILTRADO LRCLIB (DESCARTA ACOUSTIC/LIVE Y BUSCA DURACIÓN MÁS CERCANA)
    // ========================================================
    async function fetchLrclibSyncedLyrics(artist, title, totalDurationSec, ytDurationSec) {
      const rawTitle = title || '';
      const rawArtist = artist || '';
      const cleanTitle = rawTitle.replace(/\s*\([^)]*\)/g, '').replace(/\s*-\s*.*$/, '').trim() || rawTitle;
      const cleanArtist = rawArtist.replace(/\s*&.*$/, '').trim() || rawArtist;

      const isAcousticRequested = /\b(acoustic|acustico|acústica|unplugged)\b/i.test(rawTitle);
      const isLiveRequested = /\b(live|en vivo|in concert|directo)\b/i.test(rawTitle);
      const isRemixRequested = /\b(remix|mix|edit|version)\b/i.test(rawTitle);
      const isInstrumentalRequested = /\b(instrumental|karaoke|backing track)\b/i.test(rawTitle);

      // Determinar duración objetivo (prioridad: ytDurationSec > ytMasterState.duration > totalDurationSec > ytMusicPlayer.getDuration)
      let targetDuration = ytDurationSec;
      if (!targetDuration && ytMasterState && typeof ytMasterState.duration === 'number' && ytMasterState.duration > 0) {
        targetDuration = ytMasterState.duration;
      }
      if (!targetDuration && ytMusicPlayer && typeof ytMusicPlayer.getDuration === 'function') {
        try {
          const d = ytMusicPlayer.getDuration();
          if (typeof d === 'number' && d > 0) targetDuration = d;
        } catch (_) {}
      }
      targetDuration = targetDuration || totalDurationSec || 220;

      const isUnwantedVersion = (item) => {
        const text = `${item.trackName || ''} ${item.albumName || ''} ${item.artistName || ''}`;
        if (!isAcousticRequested && /\b(acoustic|acustico|acústica|unplugged)\b/i.test(text)) return true;
        if (!isLiveRequested && /\b(live|en vivo|in concert|directo)\b/i.test(text)) return true;
        if (!isRemixRequested && /\b(remix|club mix|extended mix|dub)\b/i.test(text)) return true;
        if (!isInstrumentalRequested && /\b(instrumental|karaoke|backing track|tribute)\b/i.test(text)) return true;
        return false;
      };

      // 1. Intento primario: LRCLIB API /get directa
      try {
        const getUrl = `https://lrclib.net/api/get?artist_name=${encodeURIComponent(cleanArtist)}&track_name=${encodeURIComponent(cleanTitle)}`;
        const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const tid = ctrl ? setTimeout(() => ctrl.abort(), 3800) : null;
        const res = await fetch(getUrl, ctrl ? { signal: ctrl.signal } : {});
        if (tid) clearTimeout(tid);

        if (res && res.ok) {
          const data = await res.json();
          const candidateDuration = data.duration || targetDuration;
          const diff = Math.abs(candidateDuration - targetDuration);
          const discard = isUnwantedVersion(data);

          if (!discard && diff <= 45) {
            let autoIntroOffset = 0;
            const ytDur = targetDuration;
            const lrcDur = candidateDuration;
            if (window.KaraokeSyncEngine) {
              window.KaraokeSyncEngine._pendingLrcDuration = lrcDur;
            }
            // Iniciar siempre en offset 0.0s (cero desfasajes no solicitados)
            autoIntroOffset = 0;
            window._autoIntroOffset = 0;

            if (data.syncedLyrics) {
              const parseFn = window.parseLrcToSyncedLyrics || parseLrcFallback;
              const parsed = parseFn(data.syncedLyrics);
              if (parsed && parsed.length > 0) return { lyrics: parsed, isLrc: true, duration: candidateDuration, videoDuration: targetDuration, autoIntroOffset: autoIntroOffset };
            }
            if (data.plainLyrics) {
              const parseRawFn = window.parseRawLyricsIntoStanzas || parseRawFallback;
              const fallback = parseRawFn(data.plainLyrics, targetDuration, true);
              if (fallback && fallback.length > 0) return { lyrics: fallback, isLrc: false, isApproximated: true, duration: candidateDuration, videoDuration: targetDuration, autoIntroOffset: autoIntroOffset };
            }
          }
        }
      } catch (err) {
        console.warn('[LRCLIB] Intento /get falló:', err);
      }

      // 2. Intento secundario: LRCLIB API /search con descarte de versiones indeseadas y duración más cercana
      try {
        const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(cleanArtist + ' ' + cleanTitle)}`;
        const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const tid = ctrl ? setTimeout(() => ctrl.abort(), 3800) : null;
        const res = await fetch(searchUrl, ctrl ? { signal: ctrl.signal } : {});
        if (tid) clearTimeout(tid);

        if (res && res.ok) {
          const list = await res.json();
          if (Array.isArray(list) && list.length > 0) {
            // Descartar versiones Acoustic/Live/Remix/Instrumental si el título no las pide
            let candidates = list.filter(item => !isUnwantedVersion(item));
            if (candidates.length === 0) {
              candidates = list;
            }

            // Priorizar canciones con syncedLyrics válidos
            const syncedCandidates = candidates.filter(i => i.syncedLyrics && typeof i.syncedLyrics === 'string');
            const pool = syncedCandidates.length > 0 ? syncedCandidates : candidates;

            // Seleccionar el registro cuya duración sea la más cercana al video de YouTube
            const bestMatch = pool.reduce((prev, curr) => {
              const prevDiff = Math.abs((prev.duration || 0) - targetDuration);
              const currDiff = Math.abs((curr.duration || 0) - targetDuration);
              return currDiff < prevDiff ? curr : prev;
            }, pool[0]);

            const lrcDuration = bestMatch.duration || 0;
            const ytDur = targetDuration;
            const lrcDur = lrcDuration;
            if (window.KaraokeSyncEngine) {
              window.KaraokeSyncEngine._pendingLrcDuration = lrcDur;
            }
            let autoIntroOffset = 0;
            // Iniciar siempre en offset 0.0s (cero desfasajes no solicitados)
            autoIntroOffset = 0;
            window._autoIntroOffset = 0;

            if (bestMatch && bestMatch.syncedLyrics) {
              const parseFn = window.parseLrcToSyncedLyrics || parseLrcFallback;
              const parsed = parseFn(bestMatch.syncedLyrics);
              if (parsed && parsed.length > 0) return { lyrics: parsed, isLrc: true, duration: lrcDuration, videoDuration: targetDuration, autoIntroOffset: autoIntroOffset };
            }
            if (bestMatch && bestMatch.plainLyrics) {
              const parseRawFn = window.parseRawLyricsIntoStanzas || parseRawFallback;
              const fallback = parseRawFn(bestMatch.plainLyrics, targetDuration, true);
              if (fallback && fallback.length > 0) return { lyrics: fallback, isLrc: false, isApproximated: true, duration: lrcDuration, videoDuration: targetDuration, autoIntroOffset: autoIntroOffset };
            }
          }
        }
      } catch (err) {
        console.warn('[LRCLIB] Intento /search falló:', err);
      }

      // 3. Respaldo lyrics.ovh
      try {
        const ovhUrl = `https://api.lyrics.ovh/v1/${encodeURIComponent(cleanArtist)}/${encodeURIComponent(cleanTitle)}`;
        const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const tid = ctrl ? setTimeout(() => ctrl.abort(), 3000) : null;
        const res = await fetch(ovhUrl, ctrl ? { signal: ctrl.signal } : {});
        if (tid) clearTimeout(tid);

        if (res && res.ok) {
          const data = await res.json();
          if (data && data.lyrics) {
            const parseRawFn = window.parseRawLyricsIntoStanzas || parseRawFallback;
            const fallback = parseRawFn(data.lyrics, targetDuration, true);
            if (fallback && fallback.length > 0) return { lyrics: fallback, isLrc: false, isApproximated: true };
          }
        }
      } catch (err) {
        console.warn('[lyrics.ovh] Respaldo falló:', err);
      }

      return null;
    }
    window.fetchLrclibSyncedLyrics = fetchLrclibSyncedLyrics;

    // Parser exacto línea por línea de etiquetas [mm:ss.xx] para syncedLyrics
    function parseLrcFallback(lrcString) {
      if (!lrcString) return [];
      const lines = lrcString.split(/\r?\n/);
      const result = [];
      const lineRegex = /\[(\d{2}):(\d{2}(?:\.\d+)?)\](.*)/;
      for (const rawLine of lines) {
        const m = rawLine.match(lineRegex);
        if (m) {
          const mins = parseInt(m[1], 10);
          const secs = parseFloat(m[2]);
          const text = (m[3] || '').replace(/\[\d{2}:\d{2}(?:\.\d+)?\]/g, '').trim();
          if (text) {
            const exactTime = Math.round((mins * 60 + secs) * 100) / 100;
            result.push({
              time: exactTime,
              startTime: exactTime,
              text: text,
              lines: [text],
              words: text.split(/\s+/).filter(Boolean),
              isLrcSynced: true
            });
          }
        }
      }
      result.sort((a, b) => a.time - b.time);
      for (let i = 0; i < result.length; i++) {
        result[i].endTime = (i < result.length - 1) ? result[i + 1].time : (result[i].time + 5);
      }
      return result;
    }
    window.parseLrcToSyncedLyrics = parseLrcFallback;

    // Distribución proporcional para plainLyrics empezando en el segundo 8
    function parseRawFallback(rawLyrics, totalDurationSec, approximate) {
      if (!rawLyrics) return [];
      const lines = rawLyrics.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      if (lines.length === 0) return [];
      const realDur = (window.YouTubeBridge && window.YouTubeBridge.duration > 30)
        ? window.YouTubeBridge.duration
        : (totalDurationSec || 200);
      const startSec = 8;
      const usableSpan = Math.max(30, realDur - startSec - 6);
      const step = usableSpan / Math.max(1, lines.length);
      return lines.map((line, idx) => {
        const t = Math.round((startSec + idx * step) * 10) / 10;
        return {
          time: t,
          startTime: t,
          endTime: Math.round((t + step) * 10) / 10,
          text: line,
          lines: [line],
          words: line.split(/\s+/).filter(Boolean),
          isApproximated: !!approximate
        };
      });
    }

    function toggleMusicKaraokeSync() {
      if (isKaraokeSyncRunning) {
        pauseYouTubePlayer();
        stopMusicKaraokeSync();
        showFloatingToast('Karaoke pausado', '⏸️');
      } else {
        resumeYouTubePlayer();
        startMusicKaraokeSync();
        showFloatingToast('Karaoke sincronizado activado', '▶️');
      }
    }

    let masterRafId = null;

    function startMusicKaraokeSync() {
      if (musicKaraokeInterval) {
        clearInterval(musicKaraokeInterval);
        musicKaraokeInterval = null;
      }
      if (masterRafId) {
        cancelAnimationFrame(masterRafId);
        masterRafId = null;
      }

      isKaraokeSyncRunning = true;
      ytMasterState.isPlaying = true;
      ytMasterState.playerState = 1;
      ytMasterState.lastReportedTimestamp = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

      const icon = document.getElementById('karaokeSyncToggleIcon');
      const text = document.getElementById('karaokeSyncToggleText');
      if (icon) icon.textContent = '⏸️';
      if (text) text.textContent = 'Pausar Karaoke';

      pingYouTubeIframeListening();

      // Arrancar motor O(1) de alta precisión con interpolación a 60Hz
      const activePlayer = window._holoYtPlayer || ytMusicPlayer || window.ytMusicPlayer;
      const currentTrack = MUSIC_SESSION_TRACKS[currentMusicIndex] || { id: 'custom_song', defaultOffset: 0 };
      KaraokeSyncEngine.start(activePlayer, activeLyricsList, currentTrack);
    }

    function stopMusicKaraokeSync() {
      isKaraokeSyncRunning = false;
      ytMasterState.isPlaying = false;
      if (ytMasterState.playerState === 1) ytMasterState.playerState = 2;

      // Pausa estricta del loop para 0% uso de CPU
      KaraokeSyncEngine.stop();

      if (masterRafId) {
        cancelAnimationFrame(masterRafId);
        masterRafId = null;
      }
      if (musicKaraokeInterval) {
        clearInterval(musicKaraokeInterval);
        musicKaraokeInterval = null;
      }
      const icon = document.getElementById('karaokeSyncToggleIcon');
      const text = document.getElementById('karaokeSyncToggleText');
      if (icon) icon.textContent = '▶️';
      if (text) text.textContent = 'Sincronizar Karaoke';
    }

    function pauseYouTubePlayer() {
      syncPauseAllMusicPlayers();
    }

    function resumeYouTubePlayer() {
      closeMusicWordModal();
      const activeYt = window.activeYtPlayer || ytMusicPlayer || window._holoYtPlayer;
      if (activeYt && typeof activeYt.playVideo === 'function') {
        try {
          activeYt.unMute();
          activeYt.setVolume(100);
          activeYt.playVideo();
        } catch (_) {}
      }
      const holoIframe = document.getElementById('musicHoloYoutubeIframe');
      const legacyIframe = document.getElementById('musicYouTubeIframe');
      [holoIframe, legacyIframe].forEach(iframe => {
        if (iframe && iframe.contentWindow) {
          try {
            iframe.contentWindow.postMessage('{"event":"command","func":"unMute","args":""}', '*');
            iframe.contentWindow.postMessage('{"event":"command","func":"setVolume","args":[100]}', '*');
            iframe.contentWindow.postMessage('{"event":"command","func":"playVideo","args":""}', '*');
          } catch (_) {}
        }
      });
      // NUNCA permitir que ambos suenen a la vez: si el video de YouTube está activo, mantener #mastereng-audio pausado y muteado
      const audioEl = document.getElementById('mastereng-audio') || document.getElementById('karaokeAudioSync') || document.getElementById('karaokeAudioTracker');
      if (audioEl) {
        try {
          audioEl.pause();
          audioEl.muted = true;
        } catch (_) {}
      }
      window._isHoloStagePlaying = true;
      if (typeof window.startKaraokeSyncTimer === 'function') {
        window.startKaraokeSyncTimer();
      }
      if (typeof window.logAudioDiagnosticStatus === 'function') {
        window.logAudioDiagnosticStatus(null, 'Playing', 100);
      }
      startMusicKaraokeSync();
    }

    function inspectLyricsWord(word, event) {
      if (event) event.stopPropagation();
      pauseYouTubePlayer();

      const clean = (word || '').toLowerCase().replace(/[^a-z']/g, '').trim();
      const entry = findMusicVocabEntry(clean) || {
        ipa: `/${clean}/`,
        trans: 'Palabra en contexto lírico',
        type: 'Vocabulario de la Canción',
        note: `Use "${clean}" in daily spoken English`,
        phrasalEs: 'Expresión contextual',
        ex: `Listen to how the artist pronounces "${clean}" with native intonation.`
      };

      const termEl = document.getElementById('musicWordTerm');
      const ipaEl = document.getElementById('musicWordIpa');
      const esEl = document.getElementById('musicWordEs');
      const pTermEl = document.getElementById('musicWordPhrasal');
      const pEsEl = document.getElementById('musicWordPhrasalEs');
      const pExEl = document.getElementById('musicWordPhrasalEx');
      const typeEl = document.getElementById('musicWordType');
      const modal = document.getElementById('musicWordModal');

      if (termEl) termEl.textContent = clean.charAt(0).toUpperCase() + clean.slice(1);
      if (ipaEl) ipaEl.textContent = entry.ipa || `/${clean}/`;
      if (esEl) esEl.textContent = entry.trans || 'Significado en español';
      if (pTermEl) pTermEl.textContent = entry.note || `Expresión con "${clean}"`;
      if (pEsEl) pEsEl.textContent = entry.phrasalEs || 'Significado y uso práctico';
      if (pExEl) pExEl.textContent = entry.ex ? `"${entry.ex}"` : '';
      if (typeEl) typeEl.textContent = entry.type || 'Vocabulario Musical';

      if (modal) modal.classList.remove('hidden');
    }

    function speakMusicWord() {
      const termEl = document.getElementById('musicWordTerm');
      if (termEl && termEl.textContent) {
        speakText(termEl.textContent, 0.9);
      }
    }

    function closeMusicWordModal() {
      const modal = document.getElementById('musicWordModal');
      if (modal) modal.classList.add('hidden');
    }

    function extractYouTubeId(url) {
      if (!url) return null;
      const clean = url.trim();
      if (clean.length === 11 && !clean.includes('/') && !clean.includes('.') && !clean.includes(' ') && !clean.includes('?')) {
        return clean;
      }
      const reg = /(?:youtube\.com\/(?:watch\?.*v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
      const match = clean.match(reg);
      return match ? match[1] : null;
    }

    function completeMusicChallenge() {
      addExp(30, 'Reto superado en Music Session');
    }

    // Cerrar menú de sugerencias predictivas al hacer clic fuera del buscador
    document.addEventListener('click', (e) => {
      const searchBox = document.getElementById('musicSearchBoxWrapper');
      const suggestionsEl = document.getElementById('musicSearchSuggestions');
      if (suggestionsEl && searchBox && !searchBox.contains(e.target)) {
        suggestionsEl.classList.add('hidden');
      }
    });

    // ========================================================

  // Exportar funciones y variables al objeto global window sin errores de referencia
  const playMusicTrack = selectMusicTrack;
  function quickSearchMusic(term) { const inp = document.getElementById('musicSearchInput'); if (inp) inp.value = term; if (typeof window.searchGlobalMusic === 'function') window.searchGlobalMusic(term); }
  const searchMusicTracksInput = handleMusicSearchInput;
  window.MUSIC_SESSION_TRACKS = MUSIC_SESSION_TRACKS;
  window.returnToMusicSearch = returnToMusicSearch;
  window.goBackToMusicSearch = returnToMusicSearch;
  window.renderMusicTracksList = renderMusicTracksList;
  window.renderLyricsFromList = renderLyricsFromList;
  window.renderMusicLyrics = renderMusicLyrics;
  window.selectMusicTrack = selectMusicTrack;
  window.playMusicTrack = playMusicTrack;
  window.pauseYouTubePlayer = pauseYouTubePlayer;
  window.resumeYouTubePlayer = resumeYouTubePlayer;
  window.syncPauseAllMusicPlayers = syncPauseAllMusicPlayers;
  window.seekToStanza = seekToStanza;
  window.seekYouTubePlayer = seekYouTubePlayer;
  window.fetchLrclibSyncedLyrics = fetchLrclibSyncedLyrics;
  window.toggleMusicKaraokeSync = toggleMusicKaraokeSync;
  window.startMusicKaraokeSync = startMusicKaraokeSync;
  window.stopMusicKaraokeSync = stopMusicKaraokeSync;
  window.toggleGlobalLyricsTranslation = toggleGlobalLyricsTranslation;
  window.inspectLyricsWord = inspectLyricsWord;
  window.speakMusicWord = speakMusicWord;
  window.closeMusicWordModal = closeMusicWordModal;
  window.handleMusicSearchInput = handleMusicSearchInput;
  window.handleMusicSearchKey = handleMusicSearchKey;
  window.handleMusicSearchSubmit = handleMusicSearchSubmit;
  window.clearMusicSearchInput = clearMusicSearchInput;
  window.quickSearchMusic = quickSearchMusic;
  window.searchMusicTracksInput = searchMusicTracksInput;
  window.executeMusicSearch = executeMusicSearch;
  window.selectMusicSearchResultItem = selectMusicSearchResultItem;
  window.practiceVocabularyFromMusic = practiceVocabularyFromMusic;
  window.completeMusicChallenge = completeMusicChallenge;
  window.onYouTubePlayerReady = onYouTubePlayerReady;
  window.handleKaraokeTimeUpdate = handleKaraokeTimeUpdate;
  window.updateKaraokeSync = handleKaraokeTimeUpdate;
  window.lyricsOffset = window.lyricsOffset !== undefined ? window.lyricsOffset : 0.0;
  window.adjustLyricsOffset = window.adjustLyricsOffset;
  window.syncStanzaHere = window.syncStanzaHere;
  window.handleStanzaClick = window.handleStanzaClick;
  window.loadYouTubeSong = window.loadYouTubeSong;
  window.loadSongToKaraoke = window.loadSongToKaraoke;
  window.syncCurrentPlayingStanza = window.syncCurrentPlayingStanza;
  window.toggleCalibrateOnTap = window.toggleCalibrateOnTap;
  window.applyAutoIntroOffset = window.applyAutoIntroOffset;
  window.updateLyricsOffsetUI = window.updateLyricsOffsetUI;
  window.getMasterPlaybackTime = getMasterPlaybackTime;
  window.pingYouTubeIframeListening = pingYouTubeIframeListening;
  window.ytMasterState = ytMasterState;
  window.YouTubeBridge = YouTubeBridge;
  window.KaraokeModule = {
    open: function() { if (typeof window.navigateTo === 'function') window.navigateTo('music'); },
    close: function() { if (typeof window.stopAllAudioAndTimers === 'function') window.stopAllAudioAndTimers(); }
  };

  // Vigilancia estricta del portal de música: al salir o cerrar, pausar loops y liberar 100% de CPU
  if (typeof document !== 'undefined') {
    const attachMusicViewObserver = () => {
      const musicView = document.getElementById('view-music');
      if (musicView && typeof MutationObserver !== 'undefined' && !musicView._hasKaraokeObserver) {
        musicView._hasKaraokeObserver = true;
        const observer = new MutationObserver(() => {
          const isHidden = musicView.classList.contains('hidden') ||
            musicView.style.display === 'none' ||
            musicView.style.visibility === 'hidden';
          if (isHidden) {
            if (KaraokeSyncEngine && typeof KaraokeSyncEngine.stop === 'function') {
              KaraokeSyncEngine.stop();
            }
            if (typeof stopMusicKaraokeSync === 'function') {
              stopMusicKaraokeSync();
            }
          }
        });
        observer.observe(musicView, { attributes: true, attributeFilter: ['class', 'style'] });
      }
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', attachMusicViewObserver);
    } else {
      attachMusicViewObserver();
    }
  }
})();

// Función unificada de parada en window (Pausa Instantánea 0ms y Cero Audio Residual)
window.stopAllAudioAndTimers = function() {
  window._isHoloStagePlaying = false;
  window._userInitiatedMusicPlayback = false;
  if (window.YouTubeBridge && typeof window.YouTubeBridge.detach === 'function') { try { window.YouTubeBridge.detach(); } catch (_) {} }
  if (window.activeYtPlayer && typeof window.activeYtPlayer.pauseVideo === 'function') { try { window.activeYtPlayer.pauseVideo(); } catch (_) {} }
  if (window.activeYtPlayer && typeof window.activeYtPlayer.stopVideo === 'function') { try { window.activeYtPlayer.stopVideo(); } catch (_) {} }
  if (window.KaraokeSyncEngine && typeof window.KaraokeSyncEngine.stop === 'function') {
    try { window.KaraokeSyncEngine.stop(); } catch (_) {}
  }
  if (typeof window.syncPauseAllMusicPlayers === 'function') {
    try { window.syncPauseAllMusicPlayers(); } catch(e){}
  }
  if (window.ytMusicPlayer && typeof window.ytMusicPlayer.pauseVideo === 'function') {
    try { window.ytMusicPlayer.pauseVideo(); } catch(e){}
  }
  if (typeof window.stopMusicKaraokeSync === 'function') {
    try { window.stopMusicKaraokeSync(); } catch(e){}
  }
  if (window.karaokeInterval) { clearInterval(window.karaokeInterval); window.karaokeInterval = null; }
  if (window.karaokeRaf) { cancelAnimationFrame(window.karaokeRaf); window.karaokeRaf = null; }
  if (window._karaokePlaybackTimer) { clearInterval(window._karaokePlaybackTimer); window._karaokePlaybackTimer = null; }
  document.querySelectorAll('audio, video').forEach(media => {
    try { media.pause(); } catch(e){}
  });
  if (window.ytPlayer && typeof window.ytPlayer.pauseVideo === 'function') {
    try { window.ytPlayer.pauseVideo(); } catch(e){}
  }
  if (window._holoYtPlayer && typeof window._holoYtPlayer.pauseVideo === 'function') {
    try { window._holoYtPlayer.pauseVideo(); } catch(e){}
  }
  document.querySelectorAll('iframe').forEach(ifr => {
    try {
      if (ifr.contentWindow) {
        ifr.contentWindow.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*');
      }
    } catch(e){}
  });
};
