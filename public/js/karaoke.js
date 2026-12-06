/**
 * MasterENG - Módulo de Música y Karaoke Studio PRO (v6)
 * Motor Unificado de Sincronización a 60 FPS (PLL + PlaybackRate + Seek Lock + Binary Search)
 * Catálogo Recalibrado A-Z & Interfaz Studio Responsiva (Escritorio y Móvil)
 */
(function() {
  'use strict';

  // ==========================================================================
  // 1. DICCIONARIO DE OFFSETS PRE-CALIBRADOS POR CANCIÓN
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
    "radioactive": 0.0,
    "count_on_me": 0.0,
    "someone_like_you": 0.0
  };
  window.songOffsets = songOffsets;

  const STORAGE_OFFSET_PREFIX = 'karaoke_sync_v6_';
  const LEGACY_OFFSET_PREFIXES = ['karaoke_offset_', 'k_offset_', 'karaoke_sync_v3_', 'karaoke_offset_v4_', 'karaoke_sync_v5_'];

  let lastActiveStanzaIndex = -1;
  let lastActiveWordIndex = -1;
  window._lastActiveStanzaIndex = -1;
  window._lastActiveWordIndex = -1;
  window._isUserScrollingLyrics = false;
  let _userScrollLyricsTimer = null;
  let activeCatalogFilter = 'all';

  function nowPerfMs() {
    return (typeof performance !== 'undefined' && typeof performance.now === 'function')
      ? performance.now()
      : Date.now();
  }

  function parseDurationToSeconds(durStr, fallbackSec = 210) {
    if (typeof durStr === 'number' && !isNaN(durStr) && durStr > 0) return durStr;
    if (typeof durStr === 'string' && durStr.includes(':')) {
      const parts = durStr.split(':').map(Number);
      if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
        return parts[0] * 60 + parts[1];
      }
      if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
        return parts[0] * 3600 + parts[1] * 60 + parts[2];
      }
    }
    return fallbackSec;
  }

  function formatTimeMMSS(seconds) {
    const safe = Math.max(0, Math.floor(Number(seconds) || 0));
    const mins = Math.floor(safe / 60);
    const secs = String(safe % 60).padStart(2, '0');
    return `${mins}:${secs}`;
  }

  // ==========================================================================
  // 2. MOTOR UNIFICADO DE SINCRONIZACIÓN A 60 FPS (SINGLE SOURCE OF TRUTH)
  // ==========================================================================
  const KaraokeSyncEngine = {
    rafId: null,
    syncRafId: null,
    syncTimer: null,
    sessionToken: 0,
    player: null,
    playerState: -1, // -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
    isRunning: false,
    isPlaying: false,
    isUserSeeking: false,
    isUserTouchingLyrics: false,
    userScrollingTimeout: null,
    userScrollingUntil: 0,

    // Reloj Maestro Único basado exclusivamente en YT.Player API (Single Source of Truth)
    __isProV7Engine: true,
    isAudioFallback: false,
    anchorMediaTime: 0,
    anchorPerfTime: 0,
    lastYtTime: 0,
    lastPerfTime: 0,
    playbackRate: 1.0,
    durationSec: 210,
    watchTimer: null,
    _lastRenderedDurationInt: -1,
    _customTrackMeta: null,
    _refinedLrcForVideo: false,

    // Transitorio breve mientras YouTube ejecuta seekTo (máx 650ms, sin reloj simulado)
    _ytReady: false,
    _pendingSeekSec: null,
    _pendingAutoPlay: null,
    _lastRafTickPerf: 0,
    _seekLockUntilPerf: 0,
    _seekTargetTime: 0,
    _preSeekMediaTime: 0,
    _lastRenderedTimeInt: -1,
    _lastBadgeState: null,
    _lastSyncedMediaTime: -1,
    _lastSyncedState: -1,
    _forceNextScroll: false,

    // Estado de letras y nodos cacheados
    currentIndex: -1,
    currentLyricIndex: -1,
    lastStanzaIdx: -1,
    lastWordIdx: -1,
    lyricNodes: [],
    lyricsData: [],
    stanzas: [],
    lyrics: [],
    _wordWeightsCache: [],
    _offsetSec: 0.0,
    currentSongId: null,
    currentTrack: null,

    get offsetSec() {
      return this._offsetSec;
    },
    set offsetSec(v) {
      const n = Number(v);
      this._offsetSec = !isNaN(n) ? Math.round(n * 10) / 10 : 0.0;
      window.lyricsOffset = this._offsetSec;
    },
    get offset() {
      return this._offsetSec;
    },
    set offset(v) {
      this.offsetSec = v;
    },

    resetClock(songId, durationSec) {
      const now = nowPerfMs();
      this.sessionToken = Date.now();
      this.playerState = -1;
      this.isPlaying = false;
      this.isAudioFallback = false;
      this.isUserSeeking = false;
      this.anchorMediaTime = 0;
      this.anchorPerfTime = now;
      this.lastYtTime = 0;
      this.lastPerfTime = now;
      this.playbackRate = 1.0;
      this._ytReady = false;
      this._pendingSeekSec = null;
      this._pendingAutoPlay = null;
      this._lastRafTickPerf = 0;
      this._seekLockUntilPerf = 0;
      this._seekTargetTime = 0;
      this._preSeekMediaTime = 0;
      this._lastRenderedTimeInt = -1;
      this._lastRenderedDurationInt = -1;
      this._lastBadgeState = null;
      this._lastSyncedMediaTime = -1;
      this._lastSyncedState = -1;
      this._forceNextScroll = false;
      this._refinedLrcForVideo = false;
      this.currentIndex = -1;
      this.currentLyricIndex = -1;
      this.lastStanzaIdx = -1;
      this.lastWordIdx = -1;
      window._lastActiveStanzaIndex = -1;
      window._lastActiveWordIndex = -1;
      window.lastKnownPlaybackTime = 0;
      window._currentTrackCurrentTime = 0;

      if (typeof durationSec === 'number' && durationSec > 10) {
        this.durationSec = durationSec;
        window.currentTrackDurationSec = durationSec;
        window._currentTrackTotalDuration = durationSec;
      }

      if (songId) {
        this.currentSongId = String(songId);
      }

      if (window.YouTubeBridge) {
        window.YouTubeBridge.currentTime = 0;
        window.YouTubeBridge.isPlaying = false;
        window.YouTubeBridge.duration = 0;
        window.YouTubeBridge.playerState = -1;
        window.YouTubeBridge._lastMsgPerf = 0;
      }
      if (window.ytMasterState) {
        window.ytMasterState.playerState = -1;
        window.ytMasterState.currentTime = 0;
        window.ytMasterState.lastReportedTime = 0;
        window.ytMasterState.lastReportedTimestamp = now;
        window.ytMasterState.isPlaying = false;
        window.ytMasterState.duration = 0;
      }
    },

    loadSavedOffsetForSong(sId, defaultOff = 0.0) {
      let savedOffset = typeof defaultOff === 'number' && !isNaN(defaultOff) ? defaultOff : 0.0;
      try {
        LEGACY_OFFSET_PREFIXES.forEach(p => localStorage.removeItem(p + sId));
        localStorage.removeItem('mastereng_lyrics_offset');
        const raw = localStorage.getItem(STORAGE_OFFSET_PREFIX + sId);
        if (raw !== null && !isNaN(parseFloat(raw))) {
          const val = parseFloat(raw);
          if (val >= -15 && val <= 15) {
            savedOffset = Math.round(val * 10) / 10;
          }
        }
      } catch (_) {}
      this.offsetSec = savedOffset;
      this.updateOffsetBadgeUI();
      return savedOffset;
    },

    normalizeLyricsArray(rawLyrics) {
      const list = Array.isArray(rawLyrics) ? rawLyrics : [];
      const normalized = list.map((st, idx) => {
        const sTime = (typeof st.startTime === 'number' && !isNaN(st.startTime))
          ? st.startTime
          : ((typeof st.time === 'number' && !isNaN(st.time)) ? st.time : idx * 5);
        const textStr = st.text || (Array.isArray(st.lines) ? st.lines.join(' ') : '');
        const wordsArr = (Array.isArray(st.words) && st.words.length > 0)
          ? st.words
          : textStr.split(/\s+/).filter(Boolean);
        return Object.assign({}, st, {
          time: sTime,
          startTime: sTime,
          originalTime: typeof st.originalTime === 'number' ? st.originalTime : sTime,
          text: textStr,
          words: wordsArr
        });
      });

      normalized.sort((a, b) => a.time - b.time);

      for (let i = 0; i < normalized.length; i++) {
        const curr = normalized[i];
        const next = normalized[i + 1];
        const nextStart = next ? next.time : (curr.time + 6.5);
        const gap = Math.max(0.8, nextStart - curr.time);
        const wordCount = Math.max(1, curr.words.length);
        // Duración natural de canto (evita que líneas antes de solos instrumentales de 30s estiren las palabras absurdamente)
        const naturalVocalDur = Math.min(gap, Math.max(1.8, Math.min(9.5, wordCount * 0.48 + 1.4)));
        curr.endTime = next ? nextStart : (curr.time + naturalVocalDur);
        curr.vocalEndTime = curr.time + naturalVocalDur;
      }

      return normalized;
    },

    buildWordWeightsCache(lyrics) {
      this._wordWeightsCache = (lyrics || []).map(st => {
        const words = st.words || [];
        if (words.length === 0) return { cum: [], total: 1 };
        const cum = [];
        let total = 0;
        for (let i = 0; i < words.length; i++) {
          const cleanLen = words[i].replace(/[^a-zA-Z0-9']/g, '').length;
          // Ponderación por longitud silábica aproximada
          const weight = Math.max(2, cleanLen + 0.8);
          total += weight;
          cum.push(total);
        }
        return { cum, total: total || 1 };
      });
    },

    bindPlayer(player, lyrics, songId) {
      this.player = player || window.activeYtPlayer;
      window.activeYtPlayer = this.player;
      window.ytMusicPlayer = this.player;
      window.player = this.player;
      if (lyrics && Array.isArray(lyrics) && lyrics.length > 0) {
        const norm = this.normalizeLyricsArray(lyrics);
        this.lyricsData = norm;
        this.stanzas = norm;
        this.lyrics = norm;
        this.buildWordWeightsCache(norm);
      }
      this.start(this.player, this.lyricsData, songId || this.currentSongId);
    },

    ingestClockSample(sampleTime, isPlayingSample, durationSample, rateSample, liveState = null) {
      if (typeof sampleTime !== 'number' || isNaN(sampleTime) || sampleTime < 0) return;
      const now = nowPerfMs();
      const effectiveState = (typeof liveState === 'number') ? liveState : this.playerState;

      if (typeof durationSample === 'number' && durationSample > 1 && Math.abs(durationSample - this.durationSec) > 0.4) {
        this.durationSec = durationSample;
        window.currentTrackDurationSec = durationSample;
        window._currentTrackTotalDuration = durationSample;
        this._lastRenderedTimeInt = -1;
        this._lastRenderedDurationInt = -1;
        this.updateSeekBarUI(this.anchorMediaTime);
        if (typeof this.onDynamicDurationResolved === 'function') {
          try { this.onDynamicDurationResolved(durationSample); } catch (_) {}
        }
      }
      if (typeof rateSample === 'number' && rateSample >= 0.25 && rateSample <= 2.5) {
        this.playbackRate = rateSample;
      }

      // Si YT está unstarted (-1) o cued (5) antes del arranque y reporta 0, preservar seekTarget si existe
      if (sampleTime === 0 && this.anchorMediaTime > 1.5 && (effectiveState === -1 || effectiveState === 5)) {
        return;
      }

      // Gracia ultra breve tras seek manual hacia YT (máx 650ms) hasta que getCurrentTime alcance target
      if (now < this._seekLockUntilPerf) {
        const reachedTarget = Math.abs(sampleTime - this._seekTargetTime) <= 1.2;
        const movedFromOldSpot = Math.abs(sampleTime - this._preSeekMediaTime) > 1.2 && !(sampleTime === 0 && this._seekTargetTime >= 1.5);
        if (reachedTarget || movedFromOldSpot) {
          this._seekLockUntilPerf = 0;
        } else {
          return;
        }
      }

      const prevAnchor = this.anchorMediaTime;
      this.anchorMediaTime = sampleTime;
      this.anchorPerfTime = now;
      this.lastYtTime = sampleTime;
      this.lastPerfTime = now;

      if (Math.abs(sampleTime - prevAnchor) > 0.85) {
        this._forceNextScroll = true;
      }

      window.lastKnownPlaybackTime = sampleTime;
      window._currentTrackCurrentTime = sampleTime;

      if (window.ytMasterState) {
        window.ytMasterState.lastReportedTime = sampleTime;
        window.ytMasterState.currentTime = sampleTime;
        window.ytMasterState.lastReportedTimestamp = now;
        if (typeof durationSample === 'number' && durationSample > 1) {
          window.ytMasterState.duration = durationSample;
        }
      }
    },

    getActiveYtPlayer() {
      return window.ytPlayer || window.activeYtPlayer || this.player || window.ytMusicPlayer || ytMusicPlayer || window._holoYtPlayer || window.player || null;
    },

    readMasterSnapshot() {
      const now = nowPerfMs();

      // Si el usuario arrastra nuestro slider personalizado, mantener vista previa del slider sin pelear
      if (this.isUserSeeking) {
        return { state: this.playerState, time: this.anchorMediaTime, duration: this.durationSec, rate: this.playbackRate, hasLive: true };
      }

      // Respaldo HTML5 Audio únicamente si fue activado tras onError de YouTube
      const audioEl = document.getElementById('mastereng-audio');
      if (this.isAudioFallback && audioEl && audioEl.src) {
        const st = audioEl.ended ? 0 : (audioEl.paused ? 2 : 1);
        const dur = (audioEl.duration && isFinite(audioEl.duration) && audioEl.duration > 1) ? audioEl.duration : this.durationSec;
        const cur = !isNaN(audioEl.currentTime) ? audioEl.currentTime : this.anchorMediaTime;
        return { state: st, time: Math.max(0, cur), duration: dur, rate: audioEl.playbackRate || 1.0, hasLive: true };
      }

      // Reloj Maestro Único: lectura directa de YouTube IFrame API (YT.Player.getCurrentTime / getDuration)
      const p = this.getActiveYtPlayer();
      if (p && typeof p.getCurrentTime === 'function') {
        try {
          const st = (typeof p.getPlayerState === 'function') ? p.getPlayerState() : this.playerState;
          const r = (typeof p.getPlaybackRate === 'function') ? p.getPlaybackRate() : this.playbackRate;
          const d = (typeof p.getDuration === 'function') ? p.getDuration() : 0;
          const t = p.getCurrentTime();
          const resolvedDur = (typeof d === 'number' && !isNaN(d) && d > 1) ? d : this.durationSec;
          if (typeof t === 'number' && !isNaN(t) && t >= 0) {
            return {
              state: typeof st === 'number' ? st : this.playerState,
              time: t,
              duration: resolvedDur,
              rate: (typeof r === 'number' && r > 0) ? r : 1.0,
              hasLive: true
            };
          }
        } catch (_) {}
      }

      // Respaldo de telemetría postMessage únicamente cuando YT.Player directo no responde aún
      if (window.YouTubeBridge && window.YouTubeBridge._lastLivePerf > 0 && typeof window.YouTubeBridge._rawCurrentTime === 'number') {
        return {
          state: typeof window.YouTubeBridge._rawState === 'number' ? window.YouTubeBridge._rawState : this.playerState,
          time: Math.max(0, window.YouTubeBridge._rawCurrentTime),
          duration: (window.YouTubeBridge._rawDuration > 1 ? window.YouTubeBridge._rawDuration : this.durationSec),
          rate: this.playbackRate,
          hasLive: true
        };
      }

      if (now < this._seekLockUntilPerf) {
        return { state: this.playerState, time: Math.max(0, this._seekTargetTime), duration: this.durationSec, rate: this.playbackRate, hasLive: false };
      }

      return { state: this.playerState, time: Math.max(0, this.anchorMediaTime), duration: this.durationSec, rate: this.playbackRate, hasLive: false };
    },

    getInterpolatedMediaTime() {
      const snap = this.readMasterSnapshot();
      if (this.isUserSeeking) {
        return this.anchorMediaTime;
      }
      if (nowPerfMs() < this._seekLockUntilPerf) {
        if (snap.hasLive && Math.abs(snap.time - this._seekTargetTime) <= 1.2) {
          this._seekLockUntilPerf = 0;
          this.ingestClockSample(snap.time, snap.state === 1, snap.duration, snap.rate, snap.state);
          return this.anchorMediaTime;
        }
        return this._seekTargetTime;
      }
      if (snap.hasLive) {
        this.ingestClockSample(snap.time, snap.state === 1, snap.duration, snap.rate, snap.state);
      }
      return Math.max(0, this.anchorMediaTime);
    },

    applyMasterStateTransition(state, liveTime) {
      if (typeof state !== 'number') return;
      this.playerState = state;
      this.isPlaying = (state === 1);
      this._lastSyncedState = state;
      isKaraokeSyncRunning = (state === 1);
      window._isHoloStagePlaying = (state === 1);

      if (window.ytMasterState) {
        window.ytMasterState.playerState = state;
        window.ytMasterState.isPlaying = (state === 1);
      }
      if (window.YouTubeBridge) {
        window.YouTubeBridge.isPlaying = (state === 1);
        window.YouTubeBridge.playerState = state;
      }

      this.updateTransportPlayPauseUI(state === 1);
      if (typeof liveTime === 'number' && !isNaN(liveTime) && liveTime >= 0) {
        this.updateLiveSyncBadge(liveTime, state === 1, state);
      }
    },

    syncFromSnapshot(force = false) {
      if (this.isUserSeeking) return;
      const snap = this.readMasterSnapshot();
      let stateChanged = false;

      if (snap.hasLive) {
        if (typeof snap.state === 'number' && snap.state !== -1 && snap.state !== this._lastSyncedState) {
          stateChanged = true;
          this.applyMasterStateTransition(snap.state, snap.time);
          if (snap.state === 1) {
            this._startRafLoop();
          } else {
            this._stopRafLoop();
          }
        }
        this.ingestClockSample(snap.time, snap.state === 1, snap.duration, snap.rate, snap.state);
      }

      const mediaTime = Math.max(0, this.anchorMediaTime);
      const delta = Math.abs(mediaTime - this._lastSyncedMediaTime);
      const didJump = force || this._forceNextScroll || (this._lastSyncedMediaTime >= 0 && delta >= 0.75);

      if (didJump || delta >= 0.015 || stateChanged || this._lastSyncedMediaTime < 0) {
        this._forceNextScroll = false;
        if (didJump) {
          this.lastWordIdx = -1;
          window._lastActiveWordIndex = -1;
        }
        this.updateActiveLine(mediaTime + this.offsetSec, didJump);
        this.updateSeekBarUI(mediaTime);
        this.updateLiveSyncBadge(mediaTime, this.playerState === 1, this.playerState);
        this._lastSyncedMediaTime = mediaTime;
      }
    },

    _stopRafLoop() {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.syncRafId) {
        cancelAnimationFrame(this.syncRafId);
        this.syncRafId = null;
      }
    },

    _startRafLoop() {
      this._stopRafLoop();
      if (!this.isRunning) return;
      const myToken = this.sessionToken;
      const tick = () => {
        if (!this.isRunning || this.sessionToken !== myToken) {
          this._stopRafLoop();
          return;
        }
        this._lastRafTickPerf = nowPerfMs();
        this.syncFromSnapshot(false);
        // Mantener requestAnimationFrame activo únicamente mientras YT.PlayerState === PLAYING (1)
        if (this.playerState === 1) {
          this.rafId = requestAnimationFrame(tick);
          this.syncRafId = this.rafId;
        } else {
          this._stopRafLoop();
        }
      };
      this.rafId = requestAnimationFrame(tick);
      this.syncRafId = this.rafId;
    },

    onPlayerStateChange(state) {
      if (typeof state !== 'number') return;
      const snap = this.readMasterSnapshot();
      if (snap.hasLive) {
        this.ingestClockSample(snap.time, state === 1, snap.duration, snap.rate, state);
      }
      const curTime = Math.max(0, this.anchorMediaTime);
      this.applyMasterStateTransition(state, curTime);

      if (!this.isRunning) {
        this.start(this.getActiveYtPlayer(), this.lyricsData, this.currentSongId);
      }

      if (state === 1) {
        this._startRafLoop();
      } else {
        this._stopRafLoop();
      }

      if (state === 1 || state === 2 || state === 3 || state === 0) {
        const jumped = Math.abs(curTime - this._lastSyncedMediaTime) > 0.75;
        this.updateActiveLine(curTime + this.offsetSec, jumped || state === 2);
        this.updateSeekBarUI(curTime);
        this.updateLiveSyncBadge(curTime, state === 1, state);
        this._lastSyncedMediaTime = curTime;
      }

      if (typeof handlePlayerStateChange === 'function') {
        try { handlePlayerStateChange(state); } catch (_) {}
      }
    },

    onTimeUpdate(rawTime, forceScroll = false) {
      if (typeof rawTime !== 'number' || isNaN(rawTime) || rawTime < 0) return;
      const isPlayingNow = (this.playerState === 1);
      this.ingestClockSample(rawTime, isPlayingNow);
      const displayTime = Math.max(0, this.anchorMediaTime);
      const jumped = forceScroll || this._forceNextScroll || Math.abs(displayTime - this._lastSyncedMediaTime) > 0.75;
      this._forceNextScroll = false;
      this.updateActiveLine(displayTime + this.offsetSec, jumped);
      this.updateLiveSyncBadge(displayTime, isPlayingNow, this.playerState);
      this.updateSeekBarUI(displayTime);
      this._lastSyncedMediaTime = displayTime;
    },

    ensureClockObserverRunning() {
      const playerSub = typeof document !== 'undefined' ? document.getElementById('music-player-subview') : null;
      const viewMusic = typeof document !== 'undefined' ? document.getElementById('view-music') : null;
      const isVisible = playerSub && !playerSub.classList.contains('hidden') && viewMusic && !viewMusic.classList.contains('hidden');
      if (isVisible && !this.isRunning) {
        this.start(this.getActiveYtPlayer(), this.lyricsData, this.currentSongId);
      }
    },

    start(player, lyrics, songId) {
      this.stop();
      this.player = player || window.ytPlayer || window.activeYtPlayer || ytMusicPlayer || window._holoYtPlayer;

      if (lyrics && Array.isArray(lyrics) && lyrics.length > 0) {
        const norm = this.normalizeLyricsArray(lyrics);
        this.lyricsData = norm;
        this.stanzas = norm;
        this.lyrics = norm;
        this.buildWordWeightsCache(norm);
      } else if (activeLyricsList && activeLyricsList.length > 0) {
        const norm = this.normalizeLyricsArray(activeLyricsList);
        this.lyricsData = norm;
        this.stanzas = norm;
        this.lyrics = norm;
        this.buildWordWeightsCache(norm);
      }

      let sId = 'custom_song';
      let defaultOff = 0.0;
      if (typeof songId === 'string') {
        sId = songId;
        const found = MUSIC_SESSION_TRACKS.find(t => t.id === sId);
        if (found && typeof found.defaultOffset === 'number') defaultOff = found.defaultOffset;
      } else if (songId && songId.id) {
        sId = songId.id;
        if (typeof songId.defaultOffset === 'number') defaultOff = songId.defaultOffset;
      } else if (typeof currentMusicIndex === 'number' && MUSIC_SESSION_TRACKS[currentMusicIndex]) {
        sId = MUSIC_SESSION_TRACKS[currentMusicIndex].id;
        defaultOff = MUSIC_SESSION_TRACKS[currentMusicIndex].defaultOffset || 0.0;
      }
      this.currentSongId = sId;
      this.loadSavedOffsetForSong(sId, defaultOff);

      const container = document.getElementById('karaoke-lyrics-container') || document.getElementById('karaoke-lyrics-viewport') || document.getElementById('musicLyricsContainer');
      this.lyricNodes = (container && typeof container.querySelectorAll === 'function')
        ? Array.from(container.querySelectorAll('.karaoke-lyric-row'))
        : [];

      ensureKaraokeOffsetControls();
      this.updateOffsetBadgeUI();
      this.isRunning = true;
      const myToken = ++this.sessionToken;

      // Sincronización inicial con el reproductor real
      this.syncFromSnapshot(false);
      if (this.playerState === 1) {
        this._startRafLoop();
      }

      // Vigilante ligero (no incrementa reloj): detecta scrubs/play/pause hechos directamente dentro de YouTube y respalda si rAF es ralentizado
      this.watchTimer = setInterval(() => {
        if (!this.isRunning || this.sessionToken !== myToken) {
          if (this.watchTimer) { clearInterval(this.watchTimer); this.watchTimer = null; }
          return;
        }
        if (this.playerState !== 1 || (nowPerfMs() - (this._lastRafTickPerf || 0)) > 200) {
          this.syncFromSnapshot(false);
        }
      }, 150);
      if (this.watchTimer && typeof this.watchTimer.unref === 'function') {
        this.watchTimer.unref();
      }
    },

    stop() {
      this.isRunning = false;
      this._stopRafLoop();
      if (this.watchTimer) {
        clearInterval(this.watchTimer);
        this.watchTimer = null;
      }
      if (this.syncTimer) {
        clearInterval(this.syncTimer);
        this.syncTimer = null;
      }
    },

    initSong(lyrics, songId) {
      this.stop();
      const sId = (typeof songId === 'string' && songId)
        ? songId
        : (songId && songId.id ? songId.id : (this.currentSongId || 'custom_song'));
      const foundTrack = MUSIC_SESSION_TRACKS.find(t => t.id === sId);
      const durSec = foundTrack ? parseDurationToSeconds(foundTrack.duration, 210) : (window.currentTrackDurationSec || 210);
      this.resetClock(sId, durSec);

      const norm = this.normalizeLyricsArray(lyrics);
      this.lyricsData = norm;
      this.stanzas = norm;
      this.lyrics = norm;
      this.buildWordWeightsCache(norm);
      window.activeLyricsList = norm;

      if (typeof renderLyricsFromList === 'function') {
        renderLyricsFromList(norm);
      }
      const container = document.getElementById('karaoke-lyrics-container') || document.getElementById('karaoke-lyrics-viewport') || document.getElementById('musicLyricsContainer');
      if (container) {
        this.lyricNodes = Array.from(container.querySelectorAll('.karaoke-lyric-row'));
      }
      this.updateSeekBarUI(0);
      this.start(this.player || window.activeYtPlayer, norm, sId);
    },

    renderStaticLyricsDOM() {
      if (typeof renderLyricsFromList === 'function') {
        renderLyricsFromList(this.lyricsData || activeLyricsList || []);
      }
    },

    renderOffsetBadges() {
      this.updateOffsetBadgeUI();
    },

    // Búsqueda binaria O(log N) para encontrar el último verso con time <= smoothTime
    findActiveLineIndex(data, smoothTime) {
      const len = data.length;
      if (len === 0) return -1;
      const firstTime = data[0].time;
      if (smoothTime < firstTime) return -1;

      let lo = 0;
      let hi = len - 1;
      let ans = 0;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (data[mid].time <= smoothTime) {
          ans = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      return ans;
    },

    updateActiveLine(currentTime, forceScroll = false) {
      const data = (this.lyricsData && this.lyricsData.length > 0) ? this.lyricsData : (this.stanzas || []);
      const len = data.length;
      if (len === 0) return;

      if (!this.lyricNodes || this.lyricNodes.length !== len) {
        const container = document.getElementById('karaoke-lyrics-container') || document.getElementById('karaoke-lyrics-viewport') || document.getElementById('musicLyricsContainer');
        if (container) {
          this.lyricNodes = Array.from(container.querySelectorAll('.karaoke-lyric-row'));
        }
      }

      const firstTime = data[0].time || 0;
      const badge = document.getElementById('karaokeTimeBadge');
      let banner = document.getElementById('karaokeIntroBanner');

      // 1. Fase de Intro Instrumental
      if (currentTime < firstTime) {
        const remaining = Math.max(1, Math.ceil(firstTime - currentTime));
        const pct = firstTime > 0 ? Math.min(100, Math.max(0, (currentTime / firstTime) * 100)) : 0;

        if (!banner) {
          const vp = document.getElementById('karaoke-lyrics-viewport');
          if (vp) {
            banner = document.createElement('div');
            banner.id = 'karaokeIntroBanner';
            banner.className = 'kpro-status-banner';
            vp.prepend(banner);
          }
        }
        if (banner) {
          banner.style.display = 'flex';
          banner.innerHTML = `
            <div class="kpro-banner-row">
              <span class="kpro-banner-dot"></span>
              <span class="kpro-banner-text">Intro instrumental &bull; La voz entra en <strong>${remaining}s</strong></span>
            </div>
            <div class="kpro-banner-bar"><div class="kpro-banner-fill" style="width:${pct.toFixed(1)}%"></div></div>
          `;
        }
        if (badge) {
          badge.textContent = `Intro (${remaining}s)`;
        }

        if (this.currentIndex !== -1) {
          this.lyricNodes.forEach(node => {
            node.classList.remove('active', 'lyric-active', 'passed', 'past');
            node.classList.add('lyric-inactive');
            node.querySelectorAll('.k-word').forEach(w => {
              w.classList.remove('lit', 'word-active', 'word-sung');
              w.classList.add('word-inactive');
            });
          });
          this.currentIndex = -1;
          this.currentLyricIndex = -1;
          this.lastStanzaIdx = -1;
          this.lastWordIdx = -1;
        }
        if (forceScroll) {
          const vp = document.getElementById('karaoke-lyrics-viewport');
          if (vp) vp.scrollTop = 0;
        }
        return;
      }

      // 2. Búsqueda binaria del verso activo
      const idx = this.findActiveLineIndex(data, currentTime);
      const currLine = data[idx];
      const nextLine = data[idx + 1];
      const vocalEnd = currLine.vocalEndTime || (currLine.time + 6.0);
      const nextStart = nextLine ? nextLine.time : (vocalEnd + 4.0);
      const isInstrumentalBreak = Boolean(nextLine && (nextStart - currLine.time) > 11.0 && currentTime > (vocalEnd + 1.2) && (nextStart - currentTime) > 1.8);

      if (isInstrumentalBreak) {
        const remBreak = Math.max(1, Math.ceil(nextStart - currentTime));
        if (!banner) {
          const vp = document.getElementById('karaoke-lyrics-viewport');
          if (vp) {
            banner = document.createElement('div');
            banner.id = 'karaokeIntroBanner';
            banner.className = 'kpro-status-banner';
            vp.prepend(banner);
          }
        }
        if (banner) {
          banner.style.display = 'flex';
          banner.innerHTML = `
            <div class="kpro-banner-row">
              <span class="kpro-banner-dot kpro-banner-dot-violet"></span>
              <span class="kpro-banner-text">Interludio instrumental &bull; Siguiente verso en <strong>${remBreak}s</strong></span>
            </div>
          `;
        }
      } else if (banner && banner.style.display !== 'none') {
        banner.style.display = 'none';
      }

      const stanzaChanged = (idx !== this.currentIndex);
      if (stanzaChanged || forceScroll) {
        const prevIdx = this.currentIndex;
        const isSequentialStep = (!forceScroll && prevIdx >= 0 && idx === prevIdx + 1 && this.lyricNodes[prevIdx] && this.lyricNodes[idx]);

        if (isSequentialStep) {
          // O(1) actualización sin recorrer todo el DOM
          const prevNode = this.lyricNodes[prevIdx];
          prevNode.classList.remove('active', 'lyric-active');
          prevNode.classList.add('lyric-inactive', 'passed', 'past');
          prevNode.querySelectorAll('.k-word').forEach(w => {
            w.classList.add('lit', 'word-active', 'word-sung');
            w.classList.remove('word-inactive');
          });

          const currNode = this.lyricNodes[idx];
          currNode.classList.remove('lyric-inactive', 'passed', 'past');
          currNode.classList.add('active', 'lyric-active');
        } else {
          // Salto / Seek / Inicio: sincronizar todos los estados limpiamente
          for (let i = 0; i < this.lyricNodes.length; i++) {
            const node = this.lyricNodes[i];
            if (i === idx) {
              node.classList.remove('lyric-inactive', 'passed', 'past');
              node.classList.add('active', 'lyric-active');
            } else if (i < idx) {
              node.classList.remove('active', 'lyric-active');
              node.classList.add('lyric-inactive', 'passed', 'past');
              node.querySelectorAll('.k-word').forEach(w => {
                w.classList.add('lit', 'word-active', 'word-sung');
                w.classList.remove('word-inactive');
              });
            } else {
              node.classList.remove('active', 'lyric-active', 'passed', 'past');
              node.classList.add('lyric-inactive');
              node.querySelectorAll('.k-word').forEach(w => {
                w.classList.remove('lit', 'word-active', 'word-sung');
                w.classList.add('word-inactive');
              });
            }
          }
        }

        this.currentIndex = idx;
        this.currentLyricIndex = idx;
        this.lastStanzaIdx = idx;
        this.lastWordIdx = -1;
        window._lastActiveStanzaIndex = idx;
        window._lastActiveWordIndex = -1;

        if (idx >= 0 && this.lyricNodes[idx]) {
          this.scrollActiveLineIntoView(idx, forceScroll);
          if (badge) {
            badge.textContent = `Verso ${idx + 1}/${len}`;
          }
        }
      }

      // 3. Iluminación progresiva palabra por palabra (ponderada por sílabas/longitud)
      if (idx >= 0 && this.lyricNodes[idx] && currLine) {
        const activeNode = this.lyricNodes[idx];
        const wordEls = activeNode.querySelectorAll('.k-word');
        const totalWords = wordEls.length;
        if (totalWords > 0) {
          const tStart = currLine.time;
          const spanDur = Math.max(1.0, (currLine.vocalEndTime || (tStart + 5.0)) - tStart);
          const progress = Math.min(1, Math.max(0, (currentTime - tStart) / spanDur));

          let activeWordIdx = 0;
          const wCache = this._wordWeightsCache[idx];
          if (wCache && wCache.cum && wCache.cum.length === totalWords) {
            const targetWeight = progress * wCache.total;
            activeWordIdx = totalWords - 1;
            for (let w = 0; w < totalWords; w++) {
              if (targetWeight <= wCache.cum[w]) {
                activeWordIdx = w;
                break;
              }
            }
          } else {
            activeWordIdx = Math.min(totalWords - 1, Math.floor(progress * totalWords));
          }

          if (activeWordIdx !== this.lastWordIdx) {
            this.lastWordIdx = activeWordIdx;
            window._lastActiveWordIndex = activeWordIdx;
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

    scrollActiveLineIntoView(idx, forceScroll = false) {
      const node = this.lyricNodes[idx];
      if (!node) return;
      const viewport = document.getElementById('karaoke-lyrics-viewport');
      const isManualScroll = window._isUserScrollingLyrics || this.isUserTouchingLyrics;

      if (viewport && (!isManualScroll || forceScroll)) {
        const vpRect = viewport.getBoundingClientRect();
        const nodeRect = node.getBoundingClientRect();
        let scrollTarget = 0;
        if (vpRect.height > 20 && nodeRect.height > 0) {
          scrollTarget = viewport.scrollTop + (nodeRect.top - vpRect.top) - (viewport.clientHeight * 0.35) + (nodeRect.height / 2);
        } else {
          scrollTarget = node.offsetTop - (viewport.clientHeight * 0.35) + (node.clientHeight / 2);
        }
        if (typeof viewport.scrollTo === 'function') {
          viewport.scrollTo({ top: Math.max(0, scrollTarget), behavior: forceScroll ? 'auto' : 'smooth' });
        } else {
          viewport.scrollTop = Math.max(0, scrollTarget);
        }
        const recenterBtn = document.getElementById('kproRecenterBtn');
        if (recenterBtn) recenterBtn.classList.remove('visible');
      }
    },

    highlightIndex(idx) {
      if (idx < 0 || !this.lyricNodes || !this.lyricNodes[idx]) return;
      this.currentIndex = -999;
      const data = this.lyricsData || [];
      const targetTime = data[idx] ? data[idx].time : 0;
      this.updateActiveLine(targetTime + 0.05, true);
    },

    adjustOffset(delta, songId) {
      const sId = songId || this.currentSongId || 'custom_song';
      const d = Number(delta);
      const next = !isNaN(d) ? Math.max(-30, Math.min(30, Math.round((this.offsetSec + d) * 10) / 10)) : this.offsetSec;
      this.offsetSec = next;
      try {
        localStorage.setItem(STORAGE_OFFSET_PREFIX + sId, String(this.offsetSec));
        localStorage.setItem('mastereng_lyrics_offset', String(this.offsetSec));
      } catch (_) {}
      this.updateOffsetBadgeUI();
      const cur = this.getInterpolatedMediaTime();
      this.currentIndex = -999;
      this.lastStanzaIdx = -999;
      this.lastWordIdx = -999;
      window._lastActiveStanzaIndex = -1;
      window._lastActiveWordIndex = -1;
      this.updateActiveLine(cur + this.offsetSec, true);
      if (typeof showFloatingToast === 'function') {
        const sign = this.offsetSec > 0 ? '+' : '';
        showFloatingToast(`Sincronía ajustada: ${sign}${this.offsetSec.toFixed(1)}s`, '⏱️');
      }
    },

    setOffset(val, songId) {
      const sId = songId || this.currentSongId || 'custom_song';
      const targetVal = Number(val) || 0;
      this.offsetSec = Math.max(-30, Math.min(30, Math.round(targetVal * 10) / 10));
      try {
        localStorage.setItem(STORAGE_OFFSET_PREFIX + sId, String(this.offsetSec));
        localStorage.setItem('mastereng_lyrics_offset', String(this.offsetSec));
      } catch (_) {}
      this.updateOffsetBadgeUI();
      const cur = this.getInterpolatedMediaTime();
      this.currentIndex = -999;
      this.lastStanzaIdx = -999;
      this.lastWordIdx = -999;
      window._lastActiveStanzaIndex = -1;
      window._lastActiveWordIndex = -1;
      this.updateActiveLine(cur + this.offsetSec, true);
      if (typeof showFloatingToast === 'function') {
        const sign = this.offsetSec > 0 ? '+' : '';
        showFloatingToast(`Sincronía restablecida: ${sign}${this.offsetSec.toFixed(1)}s`, '⏱️');
      }
    },

    setExactOffset(val, songId) {
      const sId = songId || this.currentSongId || 'custom_song';
      this.offsetSec = Math.max(-30, Math.min(30, Math.round((Number(val) || 0) * 10) / 10));
      try {
        localStorage.setItem(STORAGE_OFFSET_PREFIX + sId, String(this.offsetSec));
        localStorage.setItem('mastereng_lyrics_offset', String(this.offsetSec));
      } catch (_) {}
      this.updateOffsetBadgeUI();
      const cur = this.getInterpolatedMediaTime();
      this.currentIndex = -999;
      this.lastStanzaIdx = -999;
      this.lastWordIdx = -999;
      window._lastActiveStanzaIndex = -1;
      window._lastActiveWordIndex = -1;
      this.updateActiveLine(cur + this.offsetSec, true);
      if (typeof showFloatingToast === 'function') {
        const sign = this.offsetSec > 0 ? '+' : '';
        showFloatingToast(`Sincronía calibrada al verso: ${sign}${this.offsetSec.toFixed(1)}s`, '🎯');
      }
    },

    updateOffsetBadgeUI() {
      const val = typeof this.offsetSec === 'number' ? this.offsetSec : 0.0;
      const sign = val > 0 ? '+' : '';
      const text = `${sign}${val.toFixed(1)}s`;
      const b1 = document.getElementById('karaokeOffsetBadge');
      if (b1) b1.textContent = text;
      const b2 = document.getElementById('lyricsOffsetBadge');
      if (b2) b2.textContent = text;
    },

    // Envío unificado hacia YT.Player oficial y respaldo postMessage sobre el iframe
    _dispatchYtCommand(func, args = []) {
      const ytCandidates = [window.ytPlayer, window.activeYtPlayer, this.player, ytMusicPlayer, window.ytMusicPlayer, window._holoYtPlayer];
      const visited = new Set();
      let calledDirect = false;
      ytCandidates.forEach(yt => {
        if (!yt || visited.has(yt)) return;
        visited.add(yt);
        if (typeof yt[func] === 'function') {
          try {
            yt[func](...args);
            calledDirect = true;
          } catch (_) {}
        }
      });

      const wrapperIfr = typeof document !== 'undefined'
        ? (document.querySelector('#musicOriginalVideoWrapper iframe') || document.getElementById('yt-karaoke-mount'))
        : null;
      if (wrapperIfr && wrapperIfr.tagName === 'IFRAME' && wrapperIfr.contentWindow) {
        try {
          wrapperIfr.contentWindow.postMessage(JSON.stringify({
            event: 'command',
            func: func,
            args: args
          }), '*');
        } catch (_) {}
      }
      return calledDirect;
    },

    // Seek directo al reproductor oficial YT.Player (con cola por si YT aún carga)
    seekToTime(targetSeconds, options = {}) {
      const autoPlay = Boolean(options && options.autoPlay);
      const p = this.getActiveYtPlayer();
      const ytDur = (p && typeof p.getDuration === 'function') ? Number(p.getDuration()) : 0;
      const maxDur = Math.max(1, (ytDur > 1 ? ytDur : 0) || this.durationSec || window.currentTrackDurationSec || window._currentTrackTotalDuration || 210);
      const sec = Math.min(Math.max(0, Number(targetSeconds) || 0), maxDur);
      const now = nowPerfMs();

      this._preSeekMediaTime = Math.max(0, this.anchorMediaTime || 0);
      this._seekTargetTime = sec;
      this._seekLockUntilPerf = now + 700;
      this._forceNextScroll = false;
      this._lastSyncedMediaTime = sec;
      this.anchorMediaTime = sec;
      this.anchorPerfTime = now;
      this.lastYtTime = sec;
      this.lastPerfTime = now;
      window.lastKnownPlaybackTime = sec;
      window._currentTrackCurrentTime = sec;

      if (!this.isAudioFallback) {
        if (!this._ytReady || this.playerState === -1 || this.playerState === 5) {
          this._pendingSeekSec = sec;
          if (autoPlay) this._pendingAutoPlay = true;
        } else {
          this._pendingSeekSec = null;
          this._pendingAutoPlay = null;
        }
        this._dispatchYtCommand('seekTo', [sec, true]);
        if (autoPlay) {
          this._dispatchYtCommand('unMute', []);
          this._dispatchYtCommand('setVolume', [100]);
          this._dispatchYtCommand('playVideo', []);
        }
      }

      const audioEl = document.getElementById('mastereng-audio');
      if (audioEl && this.isAudioFallback) {
        try {
          const safeAudioDur = (audioEl.duration && isFinite(audioEl.duration) && audioEl.duration > 0) ? audioEl.duration : maxDur;
          audioEl.currentTime = Math.min(sec, Math.max(0, safeAudioDur - 0.1));
          if (autoPlay) {
            audioEl.muted = false;
            audioEl.volume = 1.0;
            audioEl.play().catch(() => {});
          }
        } catch (_) {}
      }

      this._lastRenderedTimeInt = -1;
      this._lastBadgeState = null;
      this.currentIndex = -999;
      this.lastStanzaIdx = -999;
      this.lastWordIdx = -1;
      window._lastActiveStanzaIndex = -1;
      window._lastActiveWordIndex = -1;
      this.updateActiveLine(sec + this.offsetSec, true);
      this.updateSeekBarUI(sec);
      this.updateLiveSyncBadge(sec, this.playerState === 1 || autoPlay, (autoPlay && this.playerState !== 1) ? 3 : this.playerState);
      this.ensureClockObserverRunning();
    },

    isPlayerPlaying() {
      if (this.isUserSeeking) return false;
      const audioEl = document.getElementById('mastereng-audio');
      if (this.isAudioFallback && audioEl) {
        return !audioEl.paused && !audioEl.ended;
      }
      const yt = this.getActiveYtPlayer();
      if (yt && typeof yt.getPlayerState === 'function') {
        try {
          const st = yt.getPlayerState();
          if (st === 1) return true;
          if (st === 2 || st === 0) return false;
        } catch (_) {}
      }
      return Boolean(this.isPlaying || this.playerState === 1);
    },

    syncFrame(time, force) {
      const t = (typeof time === 'number' && !isNaN(time)) ? time : this.getInterpolatedMediaTime();
      this.updateActiveLine(t + this.offsetSec, Boolean(force));
    },

    updateLiveSyncBadge(curTime, isPlaying, state) {
      const safeSec = Math.max(0, Math.floor(Number(curTime) || 0));
      const stateKey = `${safeSec}_${isPlaying ? 1 : 0}_${state}`;
      if (this._lastBadgeState === stateKey) return;
      this._lastBadgeState = stateKey;

      const formatted = formatTimeMMSS(safeSec);
      const badge = document.getElementById('karaokeLiveStatusBadge');
      if (badge) {
        badge.textContent = formatted;
        if (isPlaying && state === 1) {
          badge.className = 'kpro-live-pill kpro-live-playing';
        } else if (state === 3) {
          badge.className = 'kpro-live-pill kpro-live-buffering';
        } else {
          badge.className = 'kpro-live-pill kpro-live-paused';
        }
      }

      const statusPill = document.getElementById('kproTransportStatus');
      if (statusPill) {
        if (isPlaying && state === 1) {
          statusPill.innerHTML = '<span class="kpro-dot-live"></span> EN VIVO';
          statusPill.className = 'kpro-status-chip is-playing';
        } else if (state === 3) {
          statusPill.innerHTML = '<span class="kpro-dot-buf"></span> CARGANDO';
          statusPill.className = 'kpro-status-chip is-buffering';
        } else if (state === 0) {
          statusPill.innerHTML = 'FINALIZADA';
          statusPill.className = 'kpro-status-chip is-paused';
        } else {
          statusPill.innerHTML = 'PAUSADO';
          statusPill.className = 'kpro-status-chip is-paused';
        }
      }
    },

    updateTransportPlayPauseUI(playing) {
      const icon = document.getElementById('karaokeSyncToggleIcon');
      const text = document.getElementById('karaokeSyncToggleText');
      if (icon) icon.textContent = playing ? '⏸' : '▶';
      if (text) text.textContent = playing ? 'Pausar' : 'Reproducir';

      const deckBtn = document.getElementById('kproPlayPauseBtn');
      if (deckBtn) {
        deckBtn.innerHTML = playing
          ? '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1.5"/><rect x="14" y="4" width="4" height="16" rx="1.5"/></svg>'
          : '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M8 5.14v14l11-7-11-7z"/></svg>';
        deckBtn.setAttribute('aria-label', playing ? 'Pausar canción' : 'Reproducir canción');
      }
    },

    updateSeekBarUI(time) {
      const p = this.getActiveYtPlayer();
      const liveDur = (!this.isAudioFallback && p && typeof p.getDuration === 'function') ? Number(p.getDuration()) : 0;
      const duration = Math.max(1, (liveDur > 1 ? liveDur : 0) || this.durationSec || window.currentTrackDurationSec || window._currentTrackTotalDuration || 210);
      if (liveDur > 1 && Math.abs(liveDur - this.durationSec) > 0.4) {
        this.durationSec = liveDur;
        window.currentTrackDurationSec = liveDur;
        window._currentTrackTotalDuration = liveDur;
      }
      const clamped = Math.min(duration, Math.max(0, Number(time) || 0));
      const pct = Math.min(100, Math.max(0, (clamped / duration) * 100));

      const deckSlider = document.getElementById('kproSeekSlider');
      if (deckSlider && !this.isUserSeeking) {
        deckSlider.max = duration;
        deckSlider.value = clamped;
        deckSlider.style.setProperty('--kpro-pct', pct.toFixed(2) + '%');
      }

      const legacySlider = document.getElementById('karaoke-seek-slider');
      if (legacySlider && !this.isUserSeeking) {
        legacySlider.max = duration;
        legacySlider.value = clamped;
      }

      const secInt = Math.floor(clamped);
      const durInt = Math.floor(duration);
      if (secInt !== this._lastRenderedTimeInt || durInt !== this._lastRenderedDurationInt || this.isUserSeeking) {
        this._lastRenderedTimeInt = secInt;
        this._lastRenderedDurationInt = durInt;
        const curStr = formatTimeMMSS(clamped);
        const durStr = formatTimeMMSS(duration);
        const elCur = document.getElementById('kproTimeCurrent');
        const elDur = document.getElementById('kproTimeTotal');
        if (elCur) elCur.textContent = curStr;
        if (elDur) elDur.textContent = durStr;

        const timeLabel = document.getElementById('karaoke-time-label');
        if (timeLabel) timeLabel.textContent = `${curStr} / ${durStr}`;
      }
    },

    getCurrentPlaybackTime() {
      return this.getInterpolatedMediaTime();
    }
  };

  function installAuthoritativeSyncEngine() {
    window.KaraokeSyncEngine = KaraokeSyncEngine;
  }
  installAuthoritativeSyncEngine();

  // ==========================================================================
  // 3. ADAPTADOR + LISTENER POSTMESSAGE PARA BARRA NATIVA Y FALLBACK IFRAME
  // ==========================================================================
  const YouTubeBridge = {
    get currentTime() { return KaraokeSyncEngine.getInterpolatedMediaTime(); },
    set currentTime(_) {},
    get duration() { return KaraokeSyncEngine.durationSec || 0; },
    set duration(d) {
      if (typeof d === 'number' && d > 1) KaraokeSyncEngine.durationSec = d;
    },
    get playerState() { return KaraokeSyncEngine.playerState; },
    set playerState(_) {},
    get isPlaying() { return KaraokeSyncEngine.playerState === 1; },
    set isPlaying(_) {},
    iframe: null,
    _rawCurrentTime: null,
    _rawDuration: 0,
    _rawState: null,
    _lastLivePerf: 0,
    _listeningBound: false,

    attach(iframeElement) {
      this.iframe = iframeElement || document.querySelector('#musicOriginalVideoWrapper iframe') || document.getElementById('yt-karaoke-mount');
      this._rawCurrentTime = null;
      this._rawDuration = 0;
      this._rawState = null;
      this._lastLivePerf = 0;

      if (!this._listeningBound && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        this._listeningBound = true;
        window.addEventListener('message', (event) => {
          if (!event || !event.origin || !String(event.origin).includes('youtube')) return;
          try {
            const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
            if (!data) return;
            if (data.event === 'infoDelivery' && data.info) {
              this._lastLivePerf = nowPerfMs();
              if (typeof data.info.duration === 'number' && data.info.duration > 1) {
                this._rawDuration = data.info.duration;
              }
              if (typeof data.info.playerState === 'number') {
                this._rawState = data.info.playerState;
                if (data.info.playerState !== KaraokeSyncEngine.playerState) {
                  KaraokeSyncEngine.onPlayerStateChange(data.info.playerState);
                }
              }
              if (typeof data.info.currentTime === 'number' && !isNaN(data.info.currentTime)) {
                this._rawCurrentTime = data.info.currentTime;
                if (Math.abs(data.info.currentTime - KaraokeSyncEngine.anchorMediaTime) > 0.6) {
                  KaraokeSyncEngine.syncFromSnapshot(false);
                }
              }
            } else if (data.event === 'onStateChange') {
              const st = typeof data.info === 'number' ? data.info : (data.info && data.info.playerState);
              if (typeof st === 'number') {
                this._lastLivePerf = nowPerfMs();
                this._rawState = st;
                if (st !== KaraokeSyncEngine.playerState) {
                  KaraokeSyncEngine.onPlayerStateChange(st);
                }
              }
            }
          } catch (_) {}
        });
      }

      if (this.iframe && this.iframe.contentWindow) {
        try {
          this.iframe.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*');
          this.iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }), '*');
        } catch (_) {}
      }
    },

    detach() {
      this._rawCurrentTime = null;
      this._rawDuration = 0;
      this._rawState = null;
      this._lastLivePerf = 0;
      this.iframe = null;
    },

    seekTo(seconds, fromEngine = false, autoPlay = false) {
      const targetSec = Math.max(0, Number(seconds) || 0);
      if (!fromEngine) {
        KaraokeSyncEngine.seekToTime(targetSec, { autoPlay });
      }
    }
  };
  window.YouTubeBridge = YouTubeBridge;

  // ==========================================================================
  // 4. CONTROLES DE OFFSET Y CALIBRACIÓN
  // ==========================================================================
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
    const curTime = KaraokeSyncEngine.getInterpolatedMediaTime();
    const lyrics = KaraokeSyncEngine.lyricsData || activeLyricsList || [];
    if (!lyrics || lyrics.length === 0) return;
    const currentIdx = KaraokeSyncEngine.currentIndex >= 0 ? KaraokeSyncEngine.currentIndex : 0;
    const lineTime = lyrics[currentIdx].time || 0;
    window.syncKaraokeAtStanza(currentIdx, lineTime, curTime);
  };

  window.toggleCalibrateOnTap = function() {
    window._calibrateOffsetOnTap = !window._calibrateOffsetOnTap;
    const btn = document.getElementById('toggleCalibrateOnTapBtn');
    if (btn) {
      if (window._calibrateOffsetOnTap) {
        btn.className = 'px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-bold text-[10px] border border-amber-400 active:scale-95 cursor-pointer';
        btn.textContent = '🎯 Calibrar al Tocar: ON';
      } else {
        btn.className = 'px-2 py-0.5 rounded bg-slate-800 text-cyan-300 font-bold text-[10px] border border-cyan-500/30 hover:border-cyan-400 active:scale-95 cursor-pointer';
        btn.textContent = '🎵 Saltar al Tocar: ON';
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

  // ==========================================================================
  // 5. CATÁLOGO MUSICAL RECALIBRADO (12 PISTAS CON TIEMPOS VERIFICADOS)
  // ==========================================================================
  const MUSIC_SESSION_TRACKS = [
      {
          "id": "losing_my_religion",
          "title": "Losing My Religion",
          "artist": "R.E.M.",
          "genre": "Alternative Rock",
          "category": "rock",
          "level": "B1",
          "levelBadgeClass": "kpro-badge-b1",
          "youtubeId": "japBNRP47-8",
          "duration": "4:29",
          "defaultOffset": 0,
          "lyrics": [
              {
                  "time": 14.68,
                  "text": "Oh, life, it's bigger",
                  "es": "Oh, la vida, es más grande"
              },
              {
                  "time": 20.64,
                  "text": "It's bigger than you",
                  "es": "Es más grande que tú"
              },
              {
                  "time": 22.88,
                  "text": "And you are not me",
                  "es": "Y tú no eres yo"
              },
              {
                  "time": 25.94,
                  "text": "The lengths that I will go to",
                  "es": "Los extremos a los que llegaré"
              },
              {
                  "time": 29.84,
                  "text": "The distance in your eyes",
                  "es": "La distancia en tus ojos"
              },
              {
                  "time": 35.89,
                  "text": "Oh, no, I've said too much",
                  "es": "Oh no, ya dije demasiado"
              },
              {
                  "time": 42.19,
                  "text": "I set it up",
                  "es": "Yo mismo lo provoqué"
              },
              {
                  "time": 45.75,
                  "text": "That's me in the corner",
                  "es": "Ese soy yo en la esquina"
              },
              {
                  "time": 49.74,
                  "text": "That's me in the spotlight",
                  "es": "Ese soy yo bajo el reflector"
              },
              {
                  "time": 52.91,
                  "text": "Losing my religion",
                  "es": "Perdiendo el control y mi paciencia"
              },
              {
                  "time": 57.23,
                  "text": "Trying to keep up with you",
                  "es": "Tratando de seguirte el paso"
              },
              {
                  "time": 61.66,
                  "text": "And I don't know if I can do it",
                  "es": "Y no sé si pueda lograrlo"
              },
              {
                  "time": 66.46,
                  "text": "Oh, no, I've said too much",
                  "es": "Oh no, ya dije demasiado"
              },
              {
                  "time": 71.95,
                  "text": "I haven't said enough",
                  "es": "No he dicho suficiente"
              },
              {
                  "time": 75.6,
                  "text": "I thought that I heard you laughing",
                  "es": "Creí haberte escuchado reír"
              },
              {
                  "time": 79.46,
                  "text": "I thought that I heard you sing",
                  "es": "Creí haberte escuchado cantar"
              },
              {
                  "time": 84.6,
                  "text": "I think I thought I saw you try",
                  "es": "Creo que creí verte intentarlo"
              },
              {
                  "time": 92.09,
                  "text": "Every whisper",
                  "es": "Cada susurro"
              },
              {
                  "time": 94.56,
                  "text": "Of every waking hour",
                  "es": "De cada hora despierto"
              },
              {
                  "time": 97.88,
                  "text": "I'm choosing my confessions",
                  "es": "Voy eligiendo mis confesiones"
              },
              {
                  "time": 103.07,
                  "text": "Trying to keep an eye on you",
                  "es": "Tratando de no perderte de vista"
              },
              {
                  "time": 107.42,
                  "text": "Like a hurt, lost and blinded fool, fool",
                  "es": "Como un tonto herido, perdido y cegado"
              },
              {
                  "time": 112.62,
                  "text": "Oh, no, I've said too much",
                  "es": "Oh no, ya dije demasiado"
              },
              {
                  "time": 118.47,
                  "text": "I set it up",
                  "es": "Yo mismo lo provoqué"
              },
              {
                  "time": 122.26,
                  "text": "Consider this",
                  "es": "Considera esto"
              },
              {
                  "time": 125.44,
                  "text": "Consider this, the hint of the century",
                  "es": "Considera esto la indirecta del siglo"
              },
              {
                  "time": 130.06,
                  "text": "Consider this, the slip",
                  "es": "Considera esto el tropiezo"
              },
              {
                  "time": 134.61,
                  "text": "That brought me to my knees, failed",
                  "es": "Que me puso de rodillas, fallé"
              },
              {
                  "time": 138.86,
                  "text": "What if all these fantasies come",
                  "es": "Qué tal si todas estas fantasías vienen"
              },
              {
                  "time": 143.28,
                  "text": "Flailing around",
                  "es": "Agitándose sin control"
              },
              {
                  "time": 145.56,
                  "text": "Now I've said too much",
                  "es": "Ahora he dicho demasiado"
              },
              {
                  "time": 152.16,
                  "text": "I thought that I heard you laughing",
                  "es": "Creí haberte escuchado reír"
              },
              {
                  "time": 155.94,
                  "text": "I thought that I heard you sing",
                  "es": "Creí haberte escuchado cantar"
              },
              {
                  "time": 161.14,
                  "text": "I think I thought I saw you try",
                  "es": "Creo que creí verte intentarlo"
              },
              {
                  "time": 176.7,
                  "text": "But that was just a dream",
                  "es": "Pero eso fue solo un sueño"
              },
              {
                  "time": 180.78,
                  "text": "That was just a dream",
                  "es": "Eso fue solo un sueño"
              },
              {
                  "time": 183.34,
                  "text": "That's me in the corner",
                  "es": "Ese soy yo en la esquina"
              },
              {
                  "time": 187.09,
                  "text": "That's me in the spotlight",
                  "es": "Ese soy yo bajo el reflector"
              },
              {
                  "time": 190.43,
                  "text": "Losing my religion",
                  "es": "Perdiendo el control y mi paciencia"
              },
              {
                  "time": 194.58,
                  "text": "Trying to keep up with you",
                  "es": "Tratando de seguirte el paso"
              },
              {
                  "time": 199.21,
                  "text": "And I don't know if I can do it",
                  "es": "Y no sé si pueda lograrlo"
              },
              {
                  "time": 204.46,
                  "text": "Oh, no, I've said too much",
                  "es": "Oh no, ya dije demasiado"
              },
              {
                  "time": 209.45,
                  "text": "I haven't said enough",
                  "es": "No he dicho suficiente"
              },
              {
                  "time": 213.26,
                  "text": "I thought that I heard you laughing",
                  "es": "Creí haberte escuchado reír"
              },
              {
                  "time": 216.92,
                  "text": "I thought that I heard you sing",
                  "es": "Creí haberte escuchado cantar"
              },
              {
                  "time": 222.15,
                  "text": "I think I thought I saw you try",
                  "es": "Creo que creí verte intentarlo"
              },
              {
                  "time": 230.23,
                  "text": "But that was just a dream",
                  "es": "Pero eso fue solo un sueño"
              },
              {
                  "time": 234.02,
                  "text": "Try, cry, why try?",
                  "es": "Intenta, llora, ¿para qué intentar?"
              },
              {
                  "time": 238.04,
                  "text": "That was just a dream",
                  "es": "Eso fue solo un sueño"
              },
              {
                  "time": 241,
                  "text": "Just a dream",
                  "es": "Solo un sueño"
              },
              {
                  "time": 243.1,
                  "text": "Just a dream, dream",
                  "es": "Solo un sueño, un sueño"
              }
          ]
      },
      {
          "id": "rolling_in_the_deep",
          "title": "Rolling in the Deep",
          "artist": "Adele",
          "genre": "Pop Soul",
          "category": "soul",
          "level": "B2",
          "levelBadgeClass": "kpro-badge-b2",
          "youtubeId": "rYEDA3JcQqw",
          "duration": "3:54",
          "defaultOffset": 0,
          "lyrics": [
              {
                  "time": 5.19,
                  "text": "There's a fire starting in my heart",
                  "es": "Hay un fuego encendiéndose en mi corazón"
              },
              {
                  "time": 9.76,
                  "text": "Reaching a fever pitch, it's bringing me out the dark",
                  "es": "Alcanzando su punto álgido, me saca de la oscuridad"
              },
              {
                  "time": 14.26,
                  "text": "Finally I can see you crystal clear",
                  "es": "Por fin puedo verte con total claridad"
              },
              {
                  "time": 19.04,
                  "text": "Go ahead and sell me out and I'll lay your ship bare",
                  "es": "Adelante, traicióname y dejaré tu barco al descubierto"
              },
              {
                  "time": 23.44,
                  "text": "See how I'll leave with every piece of you",
                  "es": "Mira cómo me iré con cada pedazo de ti"
              },
              {
                  "time": 27.84,
                  "text": "Don't underestimate the things that I will do",
                  "es": "No subestimes las cosas que soy capaz de hacer"
              },
              {
                  "time": 32.53,
                  "text": "There's a fire starting in my heart",
                  "es": "Hay un fuego encendiéndose en mi corazón"
              },
              {
                  "time": 37.27,
                  "text": "Reaching a fever pitch and it's bringing me out the dark",
                  "es": "Alcanzando su punto álgido y sacándome de la oscuridad"
              },
              {
                  "time": 42.78,
                  "text": "The scars of your love remind me of us",
                  "es": "Las cicatrices de tu amor me recuerdan a nosotros"
              },
              {
                  "time": 47.2,
                  "text": "They keep me thinking that we almost had it all",
                  "es": "Me hacen seguir pensando que casi lo tuvimos todo"
              },
              {
                  "time": 51.84,
                  "text": "The scars of your love they leave me breathless",
                  "es": "Las cicatrices de tu amor me dejan sin aliento"
              },
              {
                  "time": 56.3,
                  "text": "I can't help feeling",
                  "es": "No puedo evitar sentirlo"
              },
              {
                  "time": 58.77,
                  "text": "We could've had it all (you're gonna wish you)",
                  "es": "Pudimos haberlo tenido todo (vas a desear)"
              },
              {
                  "time": 62.26,
                  "text": "(Never had met me)",
                  "es": "(Nunca haberme conocido)"
              },
              {
                  "time": 63.57,
                  "text": "Rolling in the deep (tears are gonna fall)",
                  "es": "Cayendo en lo profundo (las lágrimas van a caer)"
              },
              {
                  "time": 66.98,
                  "text": "(Rolling in the deep)",
                  "es": "(Cayendo en lo profundo)"
              },
              {
                  "time": 67.93,
                  "text": "You had my heart inside (you're gonna wish you)",
                  "es": "Tenías mi corazón dentro (vas a desear)"
              },
              {
                  "time": 70.7,
                  "text": "Of your hands (never had met me)",
                  "es": "De tus manos (nunca haberme conocido)"
              },
              {
                  "time": 72.83,
                  "text": "And you played it (tears are gonna fall)",
                  "es": "Y jugaste con él (las lágrimas van a caer)"
              },
              {
                  "time": 75.2,
                  "text": "To the beat (rolling in the deep)",
                  "es": "Al ritmo (cayendo en lo profundo)"
              },
              {
                  "time": 78.32,
                  "text": "Baby, I have no story to be told",
                  "es": "Cariño, no tengo ninguna historia que contar"
              },
              {
                  "time": 82.73,
                  "text": "But I've heard one on you, now I'm gonna make your head burn",
                  "es": "Pero me enteré de algo tuyo, ahora haré que te arda la cabeza"
              },
              {
                  "time": 87.54,
                  "text": "Think of me in the depths of your despair",
                  "es": "Piensa en mí en lo profundo de tu desesperación"
              },
              {
                  "time": 92.04,
                  "text": "Make a home down there, as mine sure won't be shared",
                  "es": "Constrúyete un hogar allí abajo, pues el mío no será compartido"
              },
              {
                  "time": 96.51,
                  "text": "(You're gonna wish you)",
                  "es": "(Vas a desear)"
              },
              {
                  "time": 97.66,
                  "text": "The scars of your love (never had met me)",
                  "es": "Las cicatrices de tu amor (nunca haberme conocido)"
              },
              {
                  "time": 99.98,
                  "text": "Remind me of us (tears are gonna fall)",
                  "es": "Me recuerdan a nosotros (las lágrimas van a caer)"
              },
              {
                  "time": 102.16,
                  "text": "They keep me thinking (rolling in the deep)",
                  "es": "Me mantienen pensando (cayendo en lo profundo)"
              },
              {
                  "time": 104.29,
                  "text": "That we almost had it all (you're gonna wish you)",
                  "es": "Que casi lo tuvimos todo (vas a desear)"
              },
              {
                  "time": 106.97,
                  "text": "The scars of your love (never had met me)",
                  "es": "Las cicatrices de tu amor (nunca haberme conocido)"
              },
              {
                  "time": 109.05,
                  "text": "They leave me breathless (tears are gonna fall)",
                  "es": "Me dejan sin aliento (las lágrimas van a caer)"
              },
              {
                  "time": 111.38,
                  "text": "I can't help feeling (rolling in the deep)",
                  "es": "No puedo evitar sentirlo (cayendo en lo profundo)"
              },
              {
                  "time": 113.44,
                  "text": "We could've had it all (you're gonna wish you)",
                  "es": "Pudimos haberlo tenido todo (vas a desear)"
              },
              {
                  "time": 117.22,
                  "text": "(Never had met me)",
                  "es": "(Nunca haberme conocido)"
              },
              {
                  "time": 118.62,
                  "text": "Rolling in the deep (tears are gonna fall)",
                  "es": "Cayendo en lo profundo (las lágrimas van a caer)"
              },
              {
                  "time": 122.08,
                  "text": "(Rolling in the deep)",
                  "es": "(Cayendo en lo profundo)"
              },
              {
                  "time": 122.87,
                  "text": "You had my heart inside (you're gonna wish you)",
                  "es": "Tenías mi corazón dentro (vas a desear)"
              },
              {
                  "time": 125.64,
                  "text": "Of your hands (never had met me)",
                  "es": "De tus manos (nunca haberme conocido)"
              },
              {
                  "time": 127.76,
                  "text": "And you played it (tears are gonna fall)",
                  "es": "Y jugaste con él (las lágrimas van a caer)"
              },
              {
                  "time": 130.05,
                  "text": "To the beat (rolling in the deep)",
                  "es": "Al ritmo (cayendo en lo profundo)"
              },
              {
                  "time": 132.04,
                  "text": "We could've had it all",
                  "es": "Pudimos haberlo tenido todo"
              },
              {
                  "time": 136.4,
                  "text": "Rolling in the deep",
                  "es": "(Cayendo en lo profundo)"
              },
              {
                  "time": 141.16,
                  "text": "You had my heart inside of your hand",
                  "es": "Tenías mi corazón dentro de tu mano"
              },
              {
                  "time": 146.11,
                  "text": "But you played it with a beating",
                  "es": "Pero jugaste con él a latidos"
              },
              {
                  "time": 151.77,
                  "text": "Throw your soul through every open door (whoa)",
                  "es": "Lanza tu alma por cada puerta abierta (whoa)"
              },
              {
                  "time": 156.23,
                  "text": "Count your blessings to find what you look for (whoa)",
                  "es": "Cuenta tus bendiciones para hallar lo que buscas (whoa)"
              },
              {
                  "time": 160.68,
                  "text": "Turn my sorrow into treasured gold (whoa)",
                  "es": "Convierte mi pena en oro valioso (whoa)"
              },
              {
                  "time": 165.01,
                  "text": "You pay me back in kind and reap just what you've sown",
                  "es": "Me pagas igual y cosechas justo lo que sembraste"
              },
              {
                  "time": 169.94,
                  "text": "(You're gonna wish you never had met me)",
                  "es": "(Vas a desear nunca haberme conocido)"
              },
              {
                  "time": 173.22,
                  "text": "We could've had it all (tears are gonna fall, rolling in the deep)",
                  "es": "Pudimos haberlo tenido todo (lágrimas caerán, cayendo en lo profundo)"
              },
              {
                  "time": 177.61,
                  "text": "We could've had it all (you're gonna wish you never had met me)",
                  "es": "Pudimos haberlo tenido todo (desearás nunca haberme conocido)"
              },
              {
                  "time": 183.26,
                  "text": "It all, it all, it all (tears are gonna fall, rolling in the deep)",
                  "es": "Todo, todo, todo (lágrimas caerán, cayendo en lo profundo)"
              },
              {
                  "time": 186.96,
                  "text": "We could've had it all (you're gonna wish you)",
                  "es": "Pudimos haberlo tenido todo (vas a desear)"
              },
              {
                  "time": 190.45,
                  "text": "(Never had met me)",
                  "es": "(Nunca haberme conocido)"
              },
              {
                  "time": 191.51,
                  "text": "Rolling in the deep (tears are gonna fall)",
                  "es": "Cayendo en lo profundo (las lágrimas van a caer)"
              },
              {
                  "time": 194.87,
                  "text": "(Rolling in the deep)",
                  "es": "(Cayendo en lo profundo)"
              },
              {
                  "time": 195.92,
                  "text": "You had my heart inside (you're gonna wish you)",
                  "es": "Tenías mi corazón dentro (vas a desear)"
              },
              {
                  "time": 198.89,
                  "text": "Of your hands (never had met me)",
                  "es": "De tus manos (nunca haberme conocido)"
              },
              {
                  "time": 201.13,
                  "text": "And you played it (tears are gonna fall)",
                  "es": "Y jugaste con él (las lágrimas van a caer)"
              },
              {
                  "time": 203.12,
                  "text": "To the beat (rolling in the deep)",
                  "es": "Al ritmo (cayendo en lo profundo)"
              },
              {
                  "time": 205.27,
                  "text": "Could've had it all (you're gonna wish you)",
                  "es": "Pudimos tenerlo todo (vas a desear)"
              },
              {
                  "time": 208.69,
                  "text": "(Never had met me)",
                  "es": "(Nunca haberme conocido)"
              },
              {
                  "time": 209.9,
                  "text": "Rolling in the deep (tears are gonna fall)",
                  "es": "Cayendo en lo profundo (las lágrimas van a caer)"
              },
              {
                  "time": 213.31,
                  "text": "(Rolling in the deep)",
                  "es": "(Cayendo en lo profundo)"
              },
              {
                  "time": 214.12,
                  "text": "You had my heart inside (you're gonna wish you)",
                  "es": "Tenías mi corazón dentro (vas a desear)"
              },
              {
                  "time": 216.92,
                  "text": "Of your hands (never had met me)",
                  "es": "De tus manos (nunca haberme conocido)"
              },
              {
                  "time": 219.5,
                  "text": "But you played it, you played it, you played it",
                  "es": "Pero jugaste, jugaste, jugaste con él"
              },
              {
                  "time": 222.99,
                  "text": "You played it to the beat",
                  "es": "Jugaste con él al compás"
              }
          ]
      },
      {
          "id": "viva_la_vida",
          "title": "Viva La Vida",
          "artist": "Coldplay",
          "genre": "Alt Rock",
          "category": "rock",
          "level": "B1",
          "levelBadgeClass": "kpro-badge-b1",
          "youtubeId": "dvgZkm1xWPE",
          "duration": "4:02",
          "defaultOffset": 0,
          "lyrics": [
              {
                  "time": 13.04,
                  "text": "I used to rule the world",
                  "es": "Solía gobernar el mundo"
              },
              {
                  "time": 17.05,
                  "text": "Seas would rise when I gave the word",
                  "es": "Los mares se elevaban cuando daba la orden"
              },
              {
                  "time": 19.67,
                  "text": "Now in the morning, I sleep alone",
                  "es": "Ahora por la mañana duermo en soledad"
              },
              {
                  "time": 23.97,
                  "text": "Sweep the streets I used to own",
                  "es": "Barro las calles que solían ser mías"
              },
              {
                  "time": 40.84,
                  "text": "I used to roll the dice",
                  "es": "Solía tirar los dados"
              },
              {
                  "time": 44.77,
                  "text": "Feel the fear in my enemy's eyes",
                  "es": "Sentir el temor en los ojos de mis enemigos"
              },
              {
                  "time": 47.87,
                  "text": "Listened as the crowd would sing",
                  "es": "Escuchaba cómo cantaba la multitud"
              },
              {
                  "time": 51.98,
                  "text": "\"Now the old king is dead, long live the king\"",
                  "es": "Ahora el viejo rey ha muerto, ¡larga vida al rey!"
              },
              {
                  "time": 54.73,
                  "text": "One minute I held the key",
                  "es": "Un minuto tenía la llave"
              },
              {
                  "time": 58.63,
                  "text": "Next, the walls were closed on me",
                  "es": "Al siguiente las paredes se cerraron sobre mí"
              },
              {
                  "time": 61.28,
                  "text": "And I discovered that my castles stand",
                  "es": "Y descubrí que mis castillos se sostienen"
              },
              {
                  "time": 66.26,
                  "text": "Upon pillars of salt and pillars of sand",
                  "es": "Sobre pilares de sal y pilares de arena"
              },
              {
                  "time": 69.22,
                  "text": "I hear Jerusalem bells a-ringing",
                  "es": "Escucho las campanas de Jerusalén repicar"
              },
              {
                  "time": 72.97,
                  "text": "Roman cavalry choirs are singing",
                  "es": "Los coros de caballería romana están cantando"
              },
              {
                  "time": 76.82,
                  "text": "Be my mirror, my sword and shield",
                  "es": "Sé mi espejo, mi espada y mi escudo"
              },
              {
                  "time": 79.87,
                  "text": "My missionaries in a foreign field",
                  "es": "Mis misioneros en un campo extranjero"
              },
              {
                  "time": 83.8,
                  "text": "For some reason, I can't explain",
                  "es": "Por alguna razón que no puedo explicar"
              },
              {
                  "time": 87.27,
                  "text": "Once you'd gone, there was never",
                  "es": "Una vez que te fuiste nunca hubo"
              },
              {
                  "time": 89.83,
                  "text": "Never an honest word",
                  "es": "Nunca una palabra honesta"
              },
              {
                  "time": 93.26,
                  "text": "And that was when I ruled the world",
                  "es": "Y fue entonces cuando yo gobernaba el mundo"
              },
              {
                  "time": 109.96,
                  "text": "It was a wicked and wild wind",
                  "es": "Fue un viento feroz y salvaje"
              },
              {
                  "time": 114.31,
                  "text": "Blew down the doors to let me in",
                  "es": "Derribó las puertas para dejarme entrar"
              },
              {
                  "time": 116.99,
                  "text": "Shattered windows and the sound of drums",
                  "es": "Ventanas rotas y el sonido de los tambores"
              },
              {
                  "time": 121.23,
                  "text": "People couldn't believe what I'd become",
                  "es": "La gente no podía creer en lo que me había convertido"
              },
              {
                  "time": 124.32,
                  "text": "Revolutionaries wait",
                  "es": "Los revolucionarios esperan"
              },
              {
                  "time": 128.07,
                  "text": "For my head on a silver plate",
                  "es": "Mi cabeza en una bandeja de plata"
              },
              {
                  "time": 131.12,
                  "text": "Just a puppet on a lonely string",
                  "es": "Solo una marioneta en una cuerda solitaria"
              },
              {
                  "time": 135.33,
                  "text": "Oh, who would ever want to be king?",
                  "es": "Oh, ¿quién querría alguna vez ser rey?"
              },
              {
                  "time": 139.14,
                  "text": "I hear Jerusalem bells a-ringing",
                  "es": "Escucho las campanas de Jerusalén repicar"
              },
              {
                  "time": 143.13,
                  "text": "Roman cavalry choirs are singing",
                  "es": "Los coros de caballería romana están cantando"
              },
              {
                  "time": 146.29,
                  "text": "Be my mirror, my sword and shield",
                  "es": "Sé mi espejo, mi espada y mi escudo"
              },
              {
                  "time": 150.09,
                  "text": "My missionaries in a foreign field",
                  "es": "Mis misioneros en un campo extranjero"
              },
              {
                  "time": 153.59,
                  "text": "For some reason, I can't explain",
                  "es": "Por alguna razón que no puedo explicar"
              },
              {
                  "time": 157.06,
                  "text": "I know Saint Peter won't call my name",
                  "es": "Sé que San Pedro no llamará mi nombre"
              },
              {
                  "time": 159.76,
                  "text": "Never an honest word",
                  "es": "Nunca una palabra honesta"
              },
              {
                  "time": 163.53,
                  "text": "But that was when I ruled the world",
                  "es": "Pero eso era cuando yo gobernaba el mundo"
              },
              {
                  "time": 180.14,
                  "text": "Hear Jerusalem bells a-ringing",
                  "es": "Escucha las campanas de Jerusalén repicar"
              },
              {
                  "time": 187.04,
                  "text": "Roman cavalry choirs are singing",
                  "es": "Los coros de caballería romana están cantando"
              },
              {
                  "time": 190.12,
                  "text": "Be my mirror, my sword and shield",
                  "es": "Sé mi espejo, mi espada y mi escudo"
              },
              {
                  "time": 194.07,
                  "text": "My missionaries in a foreign field",
                  "es": "Mis misioneros en un campo extranjero"
              },
              {
                  "time": 195.78,
                  "text": "For some reason, I can't explain",
                  "es": "Por alguna razón que no puedo explicar"
              },
              {
                  "time": 198.7,
                  "text": "I know Saint Peter won't call my name",
                  "es": "Sé que San Pedro no llamará mi nombre"
              },
              {
                  "time": 202.34,
                  "text": "Never an honest word",
                  "es": "Nunca una palabra honesta"
              },
              {
                  "time": 205.3,
                  "text": "But that was when I ruled the world",
                  "es": "Pero eso era cuando yo gobernaba el mundo"
              }
          ]
      },
      {
          "id": "dont_stop_me_now",
          "title": "Don't Stop Me Now",
          "artist": "Queen",
          "genre": "Classic Rock",
          "category": "rock",
          "level": "B1",
          "levelBadgeClass": "kpro-badge-b1",
          "youtubeId": "HgzGwKwLmgM",
          "duration": "3:35",
          "defaultOffset": 0,
          "lyrics": [
              {
                  "time": 1.04,
                  "text": "Tonight I'm gonna have myself a real good time",
                  "es": "Esta noche me la voy a pasar realmente bien"
              },
              {
                  "time": 7.59,
                  "text": "I feel alive",
                  "es": "Me siento vivo"
              },
              {
                  "time": 12.65,
                  "text": "And the world I'll turn it inside out, yeah",
                  "es": "Y al mundo le daré la vuelta, sí"
              },
              {
                  "time": 20.19,
                  "text": "I'm floating around in ecstasy",
                  "es": "Estoy flotando en éxtasis"
              },
              {
                  "time": 24.94,
                  "text": "So, (don't stop me now)",
                  "es": "Así que (no me detengas ahora)"
              },
              {
                  "time": 29.34,
                  "text": "(Don't stop me)",
                  "es": "(No me detengas)"
              },
              {
                  "time": 32.1,
                  "text": "'Cause I'm having a good time, having a good time",
                  "es": "Porque me la estoy pasando increíble, divirtiéndome"
              },
              {
                  "time": 35.2,
                  "text": "I'm a shooting star leaping through the sky like a tiger",
                  "es": "Soy una estrella fugaz saltando por el cielo como un tigre"
              },
              {
                  "time": 39.16,
                  "text": "Defying the laws of gravity",
                  "es": "Desafiando las leyes de la gravedad"
              },
              {
                  "time": 42.94,
                  "text": "I'm a racing car passing by like Lady Godiva",
                  "es": "Soy un auto de carreras pasando como Lady Godiva"
              },
              {
                  "time": 47.11,
                  "text": "I'm gonna go, go, go, there's no stopping me",
                  "es": "¡Voy a avanzar y avanzar, no hay quien me detenga!"
              },
              {
                  "time": 52.04,
                  "text": "I'm burnin' through the sky, yeah",
                  "es": "Estoy ardiendo por el cielo, sí"
              },
              {
                  "time": 55.47,
                  "text": "200 degrees, that's why they call me Mister Fahrenheit",
                  "es": "A 200 grados, por eso me llaman Señor Fahrenheit"
              },
              {
                  "time": 59.96,
                  "text": "I'm travelling at the speed of light",
                  "es": "Viajo a la velocidad de la luz"
              },
              {
                  "time": 62.66,
                  "text": "I wanna make a supersonic man out of you",
                  "es": "Quiero hacer de ti un hombre supersónico"
              },
              {
                  "time": 66.51,
                  "text": "(Don't stop me now)",
                  "es": "(No me detengas ahora)"
              },
              {
                  "time": 68.47,
                  "text": "I'm having such a good time",
                  "es": "Me la estoy pasando tan bien"
              },
              {
                  "time": 70.81,
                  "text": "I'm having a ball",
                  "es": "Me estoy divirtiendo como nunca"
              },
              {
                  "time": 72.49,
                  "text": "(Don't stop me now)",
                  "es": "(No me detengas ahora)"
              },
              {
                  "time": 74.66,
                  "text": "If you wanna have a good time",
                  "es": "Si quieres pasártela bien"
              },
              {
                  "time": 76.88,
                  "text": "Just give me a call",
                  "es": "Solo llámame"
              },
              {
                  "time": 78.58,
                  "text": "(Don't stop me now)",
                  "es": "(No me detengas ahora)"
              },
              {
                  "time": 79.82,
                  "text": "'Cause I'm having a good time",
                  "es": "Porque me la estoy pasando muy bien"
              },
              {
                  "time": 81.42,
                  "text": "(Don't stop me now)",
                  "es": "(No me detengas ahora)"
              },
              {
                  "time": 82.87,
                  "text": "Yes, I'm havin' a good time",
                  "es": "Sí, me la estoy pasando increíble"
              },
              {
                  "time": 84.56,
                  "text": "I don't want to stop at all, yeah",
                  "es": "No me quiero detener para nada, sí"
              },
              {
                  "time": 88.84,
                  "text": "I'm a rocket ship on my way to Mars on a collision course",
                  "es": "Soy un cohete rumbo a Marte en curso de colisión"
              },
              {
                  "time": 93.06,
                  "text": "I am a satellite I'm out of control",
                  "es": "Soy un satélite, estoy fuera de control"
              },
              {
                  "time": 96.41,
                  "text": "I am a sex machine ready to reload like an atom bomb",
                  "es": "Soy pura energía listo para recargarme como bomba atómica"
              },
              {
                  "time": 101.07,
                  "text": "About to oh, oh, oh, oh, oh, explode",
                  "es": "A punto de oh, oh, oh, oh, oh, estallar"
              },
              {
                  "time": 105.38,
                  "text": "I'm burnin' through the sky, yeah",
                  "es": "Estoy ardiendo por el cielo, sí"
              },
              {
                  "time": 109.17,
                  "text": "200 degrees, that's why they call me Mister Fahrenheit",
                  "es": "A 200 grados, por eso me llaman Señor Fahrenheit"
              },
              {
                  "time": 113.36,
                  "text": "I'm travelling at the speed of light",
                  "es": "Viajo a la velocidad de la luz"
              },
              {
                  "time": 116.14,
                  "text": "I wanna make a supersonic woman of you",
                  "es": "Quiero hacer de ti una mujer supersónica"
              },
              {
                  "time": 121.35,
                  "text": "(Don't stop me, don't stop me, don't stop me) Hey, hey, hey",
                  "es": "¡No me detengas, no me detengas, hey, hey, hey!"
              },
              {
                  "time": 124.41,
                  "text": "(Don't stop me, don't stop me, ooh, ooh, ooh) I like it",
                  "es": "No me detengas, no me detengas, ooh, me encanta"
              },
              {
                  "time": 127.48,
                  "text": "(Don't stop me, don't stop me) Have a good time, good time",
                  "es": "(No me detengas, no me detengas) Pásala genial, genial"
              },
              {
                  "time": 130.55,
                  "text": "(Don't stop me, don't stop me) Woah",
                  "es": "(No me detengas, no me detengas) Woah"
              },
              {
                  "time": 134.5,
                  "text": "Let loose, honey, all right",
                  "es": "Suéltate, cariño, todo bien"
              },
              {
                  "time": 149.64,
                  "text": "Oh, I'm burnin' through the sky, yeah",
                  "es": "Oh, estoy ardiendo por el cielo, sí"
              },
              {
                  "time": 153.38,
                  "text": "200 degrees, that's why they call me Mister Fahrenheit (hey)",
                  "es": "A 200 grados, por eso me llaman Señor Fahrenheit (ey)"
              },
              {
                  "time": 157.72,
                  "text": "I'm travelling at the speed of light",
                  "es": "Viajo a la velocidad de la luz"
              },
              {
                  "time": 160.37,
                  "text": "I wanna make a supersonic man out of you (hey, hey)",
                  "es": "Quiero hacer de ti un hombre supersónico (ey, ey)"
              },
              {
                  "time": 164.05,
                  "text": "(Don't stop me now)",
                  "es": "(No me detengas ahora)"
              },
              {
                  "time": 166.06,
                  "text": "I'm having such a good time",
                  "es": "Me la estoy pasando tan bien"
              },
              {
                  "time": 168.72,
                  "text": "I'm having a ball",
                  "es": "Me estoy divirtiendo como nunca"
              },
              {
                  "time": 170.35,
                  "text": "(Don't stop me now)",
                  "es": "(No me detengas ahora)"
              },
              {
                  "time": 171.94,
                  "text": "If you wanna have a good time (ooh, alright)",
                  "es": "Si quieres pasártela bien (ooh, está bien)"
              },
              {
                  "time": 174.52,
                  "text": "Just give me a call",
                  "es": "Solo llámame"
              },
              {
                  "time": 176.55,
                  "text": "(Don't stop me now)",
                  "es": "(No me detengas ahora)"
              },
              {
                  "time": 177.81,
                  "text": "'Cause I'm having a good time (hey, hey)",
                  "es": "Porque me la estoy pasando muy bien (ey, ey)"
              },
              {
                  "time": 179.4,
                  "text": "(Don't stop me now)",
                  "es": "(No me detengas ahora)"
              },
              {
                  "time": 180.42,
                  "text": "Yes, I'm havin' a good time",
                  "es": "Sí, me la estoy pasando increíble"
              },
              {
                  "time": 182.32,
                  "text": "I don't want to stop at all",
                  "es": "No me quiero detener para nada"
              },
              {
                  "time": 188.74,
                  "text": "Ah, da, da, da, da",
                  "es": "Ah, da, da, da, da"
              },
              {
                  "time": 191.6,
                  "text": "Da, da, ah, ah",
                  "es": "Da, da, ah, ah"
              },
              {
                  "time": 193.99,
                  "text": "Ah, da, da, ah, ah, ah",
                  "es": "Ah, da, da, ah, ah, ah"
              },
              {
                  "time": 198.98,
                  "text": "Ah, da, da",
                  "es": "Ah, da, da"
              },
              {
                  "time": 201.96,
                  "text": "Ah, da, da, ah, ah",
                  "es": "Ah, da, da, ah, ah"
              },
              {
                  "time": 206.11,
                  "text": "Ooh, ooh-ooh, ooh-ooh",
                  "es": "Ooh, ooh-ooh, ooh-ooh"
              }
          ]
      },
      {
          "id": "believer",
          "title": "Believer",
          "artist": "Imagine Dragons",
          "genre": "Indie Rock",
          "category": "rock",
          "level": "B1",
          "levelBadgeClass": "kpro-badge-b1",
          "youtubeId": "W0DM5lcj6mw",
          "duration": "3:24",
          "defaultOffset": 0,
          "lyrics": [
              {
                  "time": 7.82,
                  "text": "First things first, I'ma say all the words inside my head",
                  "es": "Lo primero es lo primero: diré todo lo que llevo en mi cabeza"
              },
              {
                  "time": 12.15,
                  "text": "I'm fired up and tired of the way that things have been, oh, ooh",
                  "es": "Estoy encendido y cansado de cómo han sido las cosas, oh-ooh"
              },
              {
                  "time": 18.16,
                  "text": "The way that things have been, oh, ooh",
                  "es": "La forma en que han sido las cosas, oh-ooh"
              },
              {
                  "time": 23.11,
                  "text": "Second things second, don't you tell me what you think that I could be",
                  "es": "Segundo lo segundo: no me digas lo que crees que podría ser"
              },
              {
                  "time": 27.55,
                  "text": "I'm the one at the sail, I'm the master of my sea, oh, ooh",
                  "es": "Soy quien lleva las velas, soy el dueño de mi destino, oh-ooh"
              },
              {
                  "time": 33.66,
                  "text": "The master of my sea, oh, ooh",
                  "es": "El dueño de mi propio mar, oh-ooh"
              },
              {
                  "time": 38.33,
                  "text": "I was broken from a young age",
                  "es": "Estaba roto desde muy joven"
              },
              {
                  "time": 40.08,
                  "text": "Taken my sulking to the masses",
                  "es": "Llevando mi enojo a las multitudes"
              },
              {
                  "time": 41.94,
                  "text": "Writing my poems for the few",
                  "es": "Escribiendo mis poemas para unos pocos"
              },
              {
                  "time": 43.79,
                  "text": "That look at me, took to me, shook to me, feelin' me",
                  "es": "Que me miran, me entendieron, me sacudieron, sintiéndome"
              },
              {
                  "time": 45.72,
                  "text": "Singing from heartache from the pain",
                  "es": "Cantando desde la angustia y desde el dolor"
              },
              {
                  "time": 47.64,
                  "text": "Taking my message from the veins",
                  "es": "Sacando mi mensaje de las venas"
              },
              {
                  "time": 49.58,
                  "text": "Speaking my lesson from the brain",
                  "es": "Diciendo mi lección desde la mente"
              },
              {
                  "time": 51.45,
                  "text": "Seeing the beauty through the",
                  "es": "Viendo la belleza a través del..."
              },
              {
                  "time": 54.73,
                  "text": "Pain, you made me a, you made me a believer, believer",
                  "es": "¡Dolor! Me convertiste en un creyente, ¡un creyente!"
              },
              {
                  "time": 62.63,
                  "text": "Pain, you break me down and build me up, believer, believer",
                  "es": "¡Dolor! Me derribas y me reconstruyes, creyente, ¡creyente!"
              },
              {
                  "time": 69.28,
                  "text": "Pain, oh, let the bullets fly, oh, let them rain",
                  "es": "¡Dolor! Oh, deja que las balas vuelen, deja que lluevan"
              },
              {
                  "time": 74.85,
                  "text": "My life, my love, my drive, it came from",
                  "es": "Mi vida, mi amor, mi impulso vinieron del..."
              },
              {
                  "time": 77.75,
                  "text": "Pain, you made me a, you made me a believer, believer",
                  "es": "¡Dolor! Me convertiste en un creyente, ¡un creyente!"
              },
              {
                  "time": 84.67,
                  "text": "Third things third, send a prayer to the ones up above",
                  "es": "Lo tercero: envía una oración a los que están allá arriba"
              },
              {
                  "time": 88.92,
                  "text": "All the hate that you've heard has turned your spirit to a dove, oh, ooh",
                  "es": "Todo el odio que has oído convirtió tu espíritu en una paloma"
              },
              {
                  "time": 94.91,
                  "text": "Your spirit up above, oh, ooh",
                  "es": "Tu espíritu en lo alto, oh-ooh"
              },
              {
                  "time": 99.71,
                  "text": "I was choking in the crowd",
                  "es": "Me estaba ahogando entre la multitud"
              },
              {
                  "time": 101.44,
                  "text": "Building my rain up in the cloud",
                  "es": "Acumulando mi lluvia en la nube"
              },
              {
                  "time": 103.36,
                  "text": "Falling like ashes to the ground",
                  "es": "Cayendo como cenizas al suelo"
              },
              {
                  "time": 105.32,
                  "text": "Hoping my feelings, they would drown",
                  "es": "Esperando que mis sentimientos se ahogaran"
              },
              {
                  "time": 107.42,
                  "text": "But they never did, ever lived, ebbin' and flowin'",
                  "es": "Pero nunca lo hicieron, vivieron yendo y viniendo"
              },
              {
                  "time": 109.53,
                  "text": "Inhibited, limited, 'til it broke open and rained down",
                  "es": "Reprimidos, limitados, hasta que estallaron y llovieron"
              },
              {
                  "time": 112.81,
                  "text": "It rained down like",
                  "es": "Llovió como..."
              },
              {
                  "time": 116.37,
                  "text": "Pain, you made me a, you made me a believer, believer",
                  "es": "¡Dolor! Me convertiste en un creyente, ¡un creyente!"
              },
              {
                  "time": 123.92,
                  "text": "Pain, you break me down and build me up, believer, believer",
                  "es": "¡Dolor! Me derribas y me reconstruyes, creyente, ¡creyente!"
              },
              {
                  "time": 130.73,
                  "text": "Pain, oh, let the bullets fly, oh, let them rain",
                  "es": "¡Dolor! Oh, deja que las balas vuelen, deja que lluevan"
              },
              {
                  "time": 136.33,
                  "text": "My life, my love, my drive, it came from",
                  "es": "Mi vida, mi amor, mi impulso vinieron del..."
              },
              {
                  "time": 139.38,
                  "text": "Pain, you made me a, you made me a believer, believer",
                  "es": "¡Dolor! Me convertiste en un creyente, ¡un creyente!"
              },
              {
                  "time": 146.15,
                  "text": "Last things last, by the grace of the fire and the flames",
                  "es": "Por último lo último, por la gracia del fuego y las llamas"
              },
              {
                  "time": 150.5,
                  "text": "You're the face of the future, the blood in my veins, oh, ooh",
                  "es": "Eres el rostro del futuro, la sangre en mis venas, oh-ooh"
              },
              {
                  "time": 156.54,
                  "text": "The blood in my veins, oh, ooh",
                  "es": "La sangre en mis venas, oh-ooh"
              },
              {
                  "time": 161.19,
                  "text": "But they never did, ever lived, ebbin' and flowin'",
                  "es": "Pero nunca lo hicieron, vivieron yendo y viniendo"
              },
              {
                  "time": 163.17,
                  "text": "Inhibited, limited, 'til it broke open and rained down",
                  "es": "Reprimidos, limitados, hasta que estallaron y llovieron"
              },
              {
                  "time": 166.58,
                  "text": "It rained down like",
                  "es": "Llovió como..."
              },
              {
                  "time": 169.98,
                  "text": "Pain, you made me a, you made me a believer, believer",
                  "es": "¡Dolor! Me convertiste en un creyente, ¡un creyente!"
              },
              {
                  "time": 177.7,
                  "text": "Pain, you break me down and build me up, believer, believer",
                  "es": "¡Dolor! Me derribas y me reconstruyes, creyente, ¡creyente!"
              },
              {
                  "time": 184.43,
                  "text": "Pain, oh, let the bullets fly, oh, let them rain",
                  "es": "¡Dolor! Oh, deja que las balas vuelen, deja que lluevan"
              },
              {
                  "time": 190.07,
                  "text": "My life, my love, my drive, it came from",
                  "es": "Mi vida, mi amor, mi impulso vinieron del..."
              },
              {
                  "time": 193.36,
                  "text": "Pain, you made me a, you made me a believer, believer",
                  "es": "¡Dolor! Me convertiste en un creyente, ¡un creyente!"
              }
          ]
      },
      {
          "id": "shape_of_you",
          "title": "Shape of You",
          "artist": "Ed Sheeran",
          "genre": "Pop Hit",
          "category": "pop",
          "level": "A2",
          "levelBadgeClass": "kpro-badge-a2",
          "youtubeId": "_dK2tDK9grQ",
          "duration": "3:55",
          "defaultOffset": 0,
          "lyrics": [
              {
                  "time": 15.82,
                  "text": "The club isn't the best place to find a lover",
                  "es": "El antro no es el mejor lugar para encontrar un amor"
              },
              {
                  "time": 18.43,
                  "text": "So the bar is where I go (mm-mm)",
                  "es": "Así que a la barra es adonde voy (mm-mm)"
              },
              {
                  "time": 21.04,
                  "text": "Me and my friends at the table doing shots",
                  "es": "Mis amigos y yo en la mesa tomando caballitos"
              },
              {
                  "time": 23.33,
                  "text": "Drinking fast, and then we talk slow (mm-mm)",
                  "es": "Bebiendo rápido y luego hablamos lento (mm-mm)"
              },
              {
                  "time": 25.99,
                  "text": "You come over and start up a conversation with just me",
                  "es": "Te acercas e inicias una plática solo conmigo"
              },
              {
                  "time": 28.59,
                  "text": "And trust me, I'll give it a chance now (mm-mm)",
                  "es": "Y créeme, le daré una oportunidad ahora (mm-mm)"
              },
              {
                  "time": 30.99,
                  "text": "Take my hand, stop, put \"Van the Man\" on the jukebox",
                  "es": "Toma mi mano, espera, pon a Van the Man en la rockola"
              },
              {
                  "time": 33.56,
                  "text": "And then we start to dance",
                  "es": "Y entonces empezamos a bailar"
              },
              {
                  "time": 35.16,
                  "text": "And now I'm singing like",
                  "es": "Y ahora estoy cantando así"
              },
              {
                  "time": 36.44,
                  "text": "Girl, you know I want your love",
                  "es": "Chica, sabes que quiero tu amor"
              },
              {
                  "time": 38.24,
                  "text": "Your love was handmade for somebody like me",
                  "es": "Tu amor fue hecho a la medida para alguien como yo"
              },
              {
                  "time": 41.34,
                  "text": "Come on now, follow my lead",
                  "es": "Ven ahora, sigue mi ritmo"
              },
              {
                  "time": 43.42,
                  "text": "I may be crazy, don't mind me",
                  "es": "Puede que esté loco, no me hagas caso"
              },
              {
                  "time": 45.87,
                  "text": "Say, \"Boy, let's not talk too much",
                  "es": "Di: 'Chico, no hablemos tanto'"
              },
              {
                  "time": 48.48,
                  "text": "Grab on my waist and put that body on me\"",
                  "es": "Tómame de la cintura y pega ese cuerpo a mí"
              },
              {
                  "time": 51.4,
                  "text": "Come on now, follow my lead",
                  "es": "Ven ahora, sigue mi ritmo"
              },
              {
                  "time": 53.54,
                  "text": "Come, come on now, follow my lead",
                  "es": "Ven, ven ahora, sigue mi ritmo"
              },
              {
                  "time": 55.4,
                  "text": "(Mm-mm)",
                  "es": "(Mm-mm)"
              },
              {
                  "time": 56.97,
                  "text": "I'm in love with the shape of you",
                  "es": "Estoy enamorado de tu silueta"
              },
              {
                  "time": 59.26,
                  "text": "We push and pull like a magnet do",
                  "es": "Nos atraemos y alejamos como un imán"
              },
              {
                  "time": 61.87,
                  "text": "Although my heart is falling too",
                  "es": "Aunque mi corazón también se está enamorando"
              },
              {
                  "time": 64.37,
                  "text": "I'm in love with your body",
                  "es": "Estoy enamorado de tu cuerpo"
              },
              {
                  "time": 66.73,
                  "text": "Last night you were in my room",
                  "es": "Anoche estuviste en mi cuarto"
              },
              {
                  "time": 69.31,
                  "text": "And now my bed sheets smell like you",
                  "es": "Y ahora mis sábanas huelen a ti"
              },
              {
                  "time": 71.43,
                  "text": "Every day discovering something brand new",
                  "es": "Cada día descubriendo algo totalmente nuevo"
              },
              {
                  "time": 74.2,
                  "text": "Oh, I'm in love with your body",
                  "es": "Oh, estoy enamorado de tu cuerpo"
              },
              {
                  "time": 76.33,
                  "text": "Oh I, oh I, oh I, oh I",
                  "es": "Oh I, oh I, oh I, oh I"
              },
              {
                  "time": 79.24,
                  "text": "Oh, I'm in love with your body",
                  "es": "Oh, estoy enamorado de tu cuerpo"
              },
              {
                  "time": 81.24,
                  "text": "Oh I, oh I, oh I, oh I",
                  "es": "Oh I, oh I, oh I, oh I"
              },
              {
                  "time": 84.04,
                  "text": "Oh, I'm in love with your body",
                  "es": "Oh, estoy enamorado de tu cuerpo"
              },
              {
                  "time": 86.21,
                  "text": "Oh I, oh I, oh I, oh I",
                  "es": "Oh I, oh I, oh I, oh I"
              },
              {
                  "time": 89.26,
                  "text": "Oh, I'm in love with your body",
                  "es": "Oh, estoy enamorado de tu cuerpo"
              },
              {
                  "time": 91.38,
                  "text": "Every day discovering something brand new",
                  "es": "Cada día descubriendo algo totalmente nuevo"
              },
              {
                  "time": 94.46,
                  "text": "I'm in love with the shape of you",
                  "es": "Estoy enamorado de tu silueta"
              },
              {
                  "time": 96.49,
                  "text": "One week in we let the story begin",
                  "es": "A la semana dejamos que la historia comenzara"
              },
              {
                  "time": 98.37,
                  "text": "We're going out on our first date (mm-mm)",
                  "es": "Salimos en nuestra primera cita (mm-mm)"
              },
              {
                  "time": 100.85,
                  "text": "But you and me are thrifty, so go all-you-can-eat",
                  "es": "Pero tú y yo somos ahorradores, así que vamos al buffet libre"
              },
              {
                  "time": 103.38,
                  "text": "Fill up your bag, and I fill up a plate (mm-mm)",
                  "es": "Llena tu bolsa y yo lleno un plato (mm-mm)"
              },
              {
                  "time": 105.74,
                  "text": "We talk for hours and hours about the sweet and the sour",
                  "es": "Platicamos por horas y horas de lo dulce y lo amargo"
              },
              {
                  "time": 108.42,
                  "text": "And how your family is doing okay (mm-mm)",
                  "es": "Y de cómo tu familia está bien (mm-mm)"
              },
              {
                  "time": 110.72,
                  "text": "And leave and get in a taxi, then kiss in the back seat",
                  "es": "Salimos, tomamos un taxi y nos besamos atrás"
              },
              {
                  "time": 113.48,
                  "text": "Tell the driver make the radio play",
                  "es": "Le decimos al chofer que suba la radio"
              },
              {
                  "time": 115.37,
                  "text": "And I'm singing like",
                  "es": "Y voy cantando así"
              },
              {
                  "time": 116.54,
                  "text": "Girl, you know I want your love",
                  "es": "Chica, sabes que quiero tu amor"
              },
              {
                  "time": 118.46,
                  "text": "Your love was handmade for somebody like me",
                  "es": "Tu amor fue hecho a la medida para alguien como yo"
              },
              {
                  "time": 121.45,
                  "text": "Come on now, follow my lead",
                  "es": "Ven ahora, sigue mi ritmo"
              },
              {
                  "time": 123.44,
                  "text": "I may be crazy, don't mind me",
                  "es": "Puede que esté loco, no me hagas caso"
              },
              {
                  "time": 125.7,
                  "text": "Say, \"Boy, let's not talk too much",
                  "es": "Di: 'Chico, no hablemos tanto'"
              },
              {
                  "time": 128.47,
                  "text": "Grab on my waist and put that body on me\"",
                  "es": "Tómame de la cintura y pega ese cuerpo a mí"
              },
              {
                  "time": 131.51,
                  "text": "Come on now, follow my lead",
                  "es": "Ven ahora, sigue mi ritmo"
              },
              {
                  "time": 133.47,
                  "text": "Come, come on now, follow my lead",
                  "es": "Ven, ven ahora, sigue mi ritmo"
              },
              {
                  "time": 135.33,
                  "text": "(Mm-mm)",
                  "es": "(Mm-mm)"
              },
              {
                  "time": 136.98,
                  "text": "I'm in love with the shape of you",
                  "es": "Estoy enamorado de tu silueta"
              },
              {
                  "time": 139.31,
                  "text": "We push and pull like a magnet do",
                  "es": "Nos atraemos y alejamos como un imán"
              },
              {
                  "time": 141.84,
                  "text": "Although my heart is falling too",
                  "es": "Aunque mi corazón también se está enamorando"
              },
              {
                  "time": 144.42,
                  "text": "I'm in love with your body",
                  "es": "Estoy enamorado de tu cuerpo"
              },
              {
                  "time": 146.81,
                  "text": "Last night you were in my room",
                  "es": "Anoche estuviste en mi cuarto"
              },
              {
                  "time": 149.36,
                  "text": "And now my bed sheets smell like you",
                  "es": "Y ahora mis sábanas huelen a ti"
              },
              {
                  "time": 151.56,
                  "text": "Every day discovering something brand new",
                  "es": "Cada día descubriendo algo totalmente nuevo"
              },
              {
                  "time": 154.35,
                  "text": "Oh, I'm in love with your body",
                  "es": "Oh, estoy enamorado de tu cuerpo"
              },
              {
                  "time": 156.21,
                  "text": "Oh I, oh I, oh I, oh I",
                  "es": "Oh I, oh I, oh I, oh I"
              },
              {
                  "time": 159.18,
                  "text": "Oh, I'm in love with your body",
                  "es": "Oh, estoy enamorado de tu cuerpo"
              },
              {
                  "time": 161.32,
                  "text": "Oh I, oh I, oh I, oh I",
                  "es": "Oh I, oh I, oh I, oh I"
              },
              {
                  "time": 164.29,
                  "text": "Oh, I'm in love with your body",
                  "es": "Oh, estoy enamorado de tu cuerpo"
              },
              {
                  "time": 166.23,
                  "text": "Oh I, oh I, oh I, oh I",
                  "es": "Oh I, oh I, oh I, oh I"
              },
              {
                  "time": 169.12,
                  "text": "Oh, I'm in love with your body",
                  "es": "Oh, estoy enamorado de tu cuerpo"
              },
              {
                  "time": 171.27,
                  "text": "Every day discovering something brand new",
                  "es": "Cada día descubriendo algo totalmente nuevo"
              },
              {
                  "time": 174.39,
                  "text": "I'm in love with the shape of you",
                  "es": "Estoy enamorado de tu silueta"
              },
              {
                  "time": 176.4,
                  "text": "Come on, be my baby, come on",
                  "es": "Vamos, sé mi amor, vamos"
              },
              {
                  "time": 178.91,
                  "text": "Come on, be my baby, come on",
                  "es": "Vamos, sé mi amor, vamos"
              },
              {
                  "time": 181.22,
                  "text": "Come on, be my baby, come on",
                  "es": "Vamos, sé mi amor, vamos"
              },
              {
                  "time": 183.72,
                  "text": "Come on, be my baby, come on",
                  "es": "Vamos, sé mi amor, vamos"
              },
              {
                  "time": 186.1,
                  "text": "Come on, be my baby, come on",
                  "es": "Vamos, sé mi amor, vamos"
              },
              {
                  "time": 188.69,
                  "text": "Come on, be my baby, come on",
                  "es": "Vamos, sé mi amor, vamos"
              },
              {
                  "time": 191.26,
                  "text": "Come on, be my baby, come on",
                  "es": "Vamos, sé mi amor, vamos"
              },
              {
                  "time": 193.76,
                  "text": "Come on, be my baby, come on",
                  "es": "Vamos, sé mi amor, vamos"
              },
              {
                  "time": 197.94,
                  "text": "I'm in love with the shape of you",
                  "es": "Estoy enamorado de tu silueta"
              },
              {
                  "time": 200.51,
                  "text": "We push and pull like a magnet do",
                  "es": "Nos atraemos y alejamos como un imán"
              },
              {
                  "time": 203.07,
                  "text": "Although my heart is falling too",
                  "es": "Aunque mi corazón también se está enamorando"
              },
              {
                  "time": 205.51,
                  "text": "I'm in love with your body",
                  "es": "Estoy enamorado de tu cuerpo"
              },
              {
                  "time": 207.92,
                  "text": "Last night you were in my room",
                  "es": "Anoche estuviste en mi cuarto"
              },
              {
                  "time": 210.54,
                  "text": "And now my bed sheets smell like you",
                  "es": "Y ahora mis sábanas huelen a ti"
              },
              {
                  "time": 212.64,
                  "text": "Every day discovering something brand new",
                  "es": "Cada día descubriendo algo totalmente nuevo"
              },
              {
                  "time": 215.51,
                  "text": "Oh, I'm in love with your body",
                  "es": "Oh, estoy enamorado de tu cuerpo"
              },
              {
                  "time": 217.55,
                  "text": "Come on, be my baby, come on",
                  "es": "Vamos, sé mi amor, vamos"
              },
              {
                  "time": 220.08,
                  "text": "Come on, be my baby, come on (I'm in love with your body)",
                  "es": "Vamos, sé mi amor, vamos (estoy enamorado de tu cuerpo)"
              },
              {
                  "time": 222.63,
                  "text": "Come on, be my baby, come on",
                  "es": "Vamos, sé mi amor, vamos"
              },
              {
                  "time": 224.96,
                  "text": "Come on, be my baby, come on (oh, I'm in love with your body)",
                  "es": "Vamos, sé mi amor, vamos (oh, estoy enamorado de tu cuerpo)"
              },
              {
                  "time": 227.55,
                  "text": "Come on, be my baby, come on",
                  "es": "Vamos, sé mi amor, vamos"
              },
              {
                  "time": 229.99,
                  "text": "Come on, be my baby, come on (I'm in love with your body)",
                  "es": "Vamos, sé mi amor, vamos (estoy enamorado de tu cuerpo)"
              },
              {
                  "time": 232.52,
                  "text": "Every day discovering something brand new",
                  "es": "Cada día descubriendo algo totalmente nuevo"
              },
              {
                  "time": 235.56,
                  "text": "I'm in love with the shape of you",
                  "es": "Estoy enamorado de tu silueta"
              }
          ]
      },
      {
          "id": "in_the_end",
          "title": "In the End",
          "artist": "Linkin Park",
          "genre": "Alternative Rock",
          "category": "rock",
          "level": "B1",
          "levelBadgeClass": "kpro-badge-b1",
          "youtubeId": "eVTXPUF4Oz4",
          "duration": "3:38",
          "defaultOffset": 0,
          "lyrics": [
              {
                  "time": 17.78,
                  "text": "It starts with one",
                  "es": "Empieza con una"
              },
              {
                  "time": 19.18,
                  "text": "One thing, I don't know why",
                  "es": "Una cosa, no sé por qué"
              },
              {
                  "time": 21.25,
                  "text": "It doesn't even matter how hard you try",
                  "es": "Ni siquiera importa qué tan duro lo intentes"
              },
              {
                  "time": 23.54,
                  "text": "Keep that in mind, I designed this rhyme to explain in due time",
                  "es": "Ten eso en mente, diseñé esta rima para explicarlo a su debido tiempo"
              },
              {
                  "time": 27.19,
                  "text": "All I know time is a valuable thing",
                  "es": "Todo lo que sé: el tiempo es algo muy valioso"
              },
              {
                  "time": 30.24,
                  "text": "Watch it fly by as the pendulum swings",
                  "es": "Míralo pasar volando mientras oscila el péndulo"
              },
              {
                  "time": 32.61,
                  "text": "Watch it count down to the end of the day, the clock ticks life away",
                  "es": "Míralo contar hasta el final del día, el reloj consume la vida"
              },
              {
                  "time": 35.99,
                  "text": "It's so unreal, didn't look out below",
                  "es": "Es tan irreal, no miré hacia abajo"
              },
              {
                  "time": 39.55,
                  "text": "Watch the time go right out the window",
                  "es": "Observa cómo el tiempo se escapa por la ventana"
              },
              {
                  "time": 41.82,
                  "text": "Tryna hold on, d-didn't even know",
                  "es": "Tratando de resistir, ni siquiera lo sabía"
              },
              {
                  "time": 44.12,
                  "text": "I wasted it all just to watch you go",
                  "es": "Lo desperdicié todo solo para verte partir"
              },
              {
                  "time": 46.94,
                  "text": "I kept everything inside",
                  "es": "Guardé todo por dentro"
              },
              {
                  "time": 48.48,
                  "text": "And even though I tried, it all fell apart",
                  "es": "Y aunque lo intenté, todo se desmoronó"
              },
              {
                  "time": 51.04,
                  "text": "What it meant to me will eventually be a memory of a time when",
                  "es": "Lo que significó para mí será el recuerdo de cuando"
              },
              {
                  "time": 54.18,
                  "text": "I tried so hard and got so far",
                  "es": "Me esforcé tanto y llegué tan lejos"
              },
              {
                  "time": 59.24,
                  "text": "But in the end, it doesn't even matter",
                  "es": "Pero al final, ni siquiera importa"
              },
              {
                  "time": 63.24,
                  "text": "I had to fall to lose it all",
                  "es": "Tuve que caer para perderlo todo"
              },
              {
                  "time": 68.19,
                  "text": "But in the end, it doesn't even matter",
                  "es": "Pero al final, ni siquiera importa"
              },
              {
                  "time": 73.99,
                  "text": "One thing, I don't know why",
                  "es": "Una cosa, no sé por qué"
              },
              {
                  "time": 75.95,
                  "text": "It doesn't even matter how hard you try",
                  "es": "Ni siquiera importa qué tan duro lo intentes"
              },
              {
                  "time": 78.25,
                  "text": "Keep that in mind, I designed this rhyme to remind myself how I tried so hard",
                  "es": "Tenlo presente, diseñé esta rima para recordarme cuánto me esforcé"
              },
              {
                  "time": 83.41,
                  "text": "In spite of the way you were mockin' me",
                  "es": "A pesar de la forma en que te burlabas de mí"
              },
              {
                  "time": 85.33,
                  "text": "Actin' like I was part of your property",
                  "es": "Actuando como si fuera parte de tu propiedad"
              },
              {
                  "time": 87.56,
                  "text": "Rememberin' all the times you fought with me",
                  "es": "Recordando todas las veces que peleaste conmigo"
              },
              {
                  "time": 90.15,
                  "text": "I'm surprised it got so far",
                  "es": "Me sorprende que haya llegado tan lejos"
              },
              {
                  "time": 92.25,
                  "text": "Things aren't the way they were before",
                  "es": "Las cosas ya no son como eran antes"
              },
              {
                  "time": 94.7,
                  "text": "You wouldn't even recognize me anymore",
                  "es": "Ya ni siquiera me reconocerías"
              },
              {
                  "time": 96.96,
                  "text": "Not that you knew me back then, but it all comes back to me in the end",
                  "es": "No es que me conocieras entonces, pero todo vuelve a mí al final"
              },
              {
                  "time": 101.5,
                  "text": "You kept everything inside",
                  "es": "Guardaste todo por dentro"
              },
              {
                  "time": 102.99,
                  "text": "And even though I tried, it all fell apart",
                  "es": "Y aunque lo intenté, todo se desmoronó"
              },
              {
                  "time": 105.66,
                  "text": "What it meant to me will eventually be a memory of a time when",
                  "es": "Lo que significó para mí será el recuerdo de cuando"
              },
              {
                  "time": 108.98,
                  "text": "I tried so hard and got so far",
                  "es": "Me esforcé tanto y llegué tan lejos"
              },
              {
                  "time": 114.07,
                  "text": "But in the end, it doesn't even matter",
                  "es": "Pero al final, ni siquiera importa"
              },
              {
                  "time": 118.02,
                  "text": "I had to fall to lose it all",
                  "es": "Tuve que caer para perderlo todo"
              },
              {
                  "time": 123.12,
                  "text": "But in the end, it doesn't even matter",
                  "es": "Pero al final, ni siquiera importa"
              },
              {
                  "time": 129.37,
                  "text": "I've put my trust in you",
                  "es": "Puse mi confianza en ti"
              },
              {
                  "time": 134.17,
                  "text": "Pushed as far as I can go",
                  "es": "Empujé tan lejos como pude llegar"
              },
              {
                  "time": 138.94,
                  "text": "For all this, there's only one thing you should know",
                  "es": "Por todo esto, solo hay una cosa que debes saber"
              },
              {
                  "time": 147.76,
                  "text": "I've put my trust in you",
                  "es": "Puse mi confianza en ti"
              },
              {
                  "time": 152.32,
                  "text": "Pushed as far as I can go",
                  "es": "Empujé tan lejos como pude llegar"
              },
              {
                  "time": 157.26,
                  "text": "For all this, there's only one thing you should know",
                  "es": "Por todo esto, solo hay una cosa que debes saber"
              },
              {
                  "time": 166.08,
                  "text": "I tried so hard and got so far",
                  "es": "Me esforcé tanto y llegué tan lejos"
              },
              {
                  "time": 171.16,
                  "text": "But in the end, it doesn't even matter",
                  "es": "Pero al final, ni siquiera importa"
              },
              {
                  "time": 175.15,
                  "text": "I had to fall to lose it all",
                  "es": "Tuve que caer para perderlo todo"
              },
              {
                  "time": 180.13,
                  "text": "But in the end, it doesn't even matter",
                  "es": "Pero al final, ni siquiera importa"
              }
          ]
      },
      {
          "id": "yellow",
          "title": "Yellow",
          "artist": "Coldplay",
          "genre": "Alternative Rock",
          "category": "rock",
          "level": "A2",
          "levelBadgeClass": "kpro-badge-a2",
          "youtubeId": "yKNxeF4KMsY",
          "duration": "4:32",
          "defaultOffset": 0,
          "lyrics": [
              {
                  "time": 33.43,
                  "text": "Look at the stars",
                  "es": "Mira las estrellas"
              },
              {
                  "time": 36.1,
                  "text": "Look how they shine for you",
                  "es": "Mira cómo brillan para ti"
              },
              {
                  "time": 41.82,
                  "text": "And everything you do",
                  "es": "Y todo lo que haces"
              },
              {
                  "time": 47.03,
                  "text": "Yeah, they were all yellow",
                  "es": "Sí, todas eran amarillas"
              },
              {
                  "time": 50.18,
                  "text": "I came along",
                  "es": "Yo llegué"
              },
              {
                  "time": 52.97,
                  "text": "I wrote a song for you",
                  "es": "Escribí una canción para ti"
              },
              {
                  "time": 58.15,
                  "text": "And all the things you do",
                  "es": "Y todas las cosas que haces"
              },
              {
                  "time": 63.69,
                  "text": "And it was called Yellow",
                  "es": "Y se llamaba 'Amarillo'"
              },
              {
                  "time": 69.13,
                  "text": "So then I took my turn",
                  "es": "Así que tomé mi turno"
              },
              {
                  "time": 75.07,
                  "text": "Oh, what a thing to have done",
                  "es": "Oh, qué locura haber hecho eso"
              },
              {
                  "time": 80.46,
                  "text": "And it was all yellow",
                  "es": "Y todo se volvió amarillo"
              },
              {
                  "time": 88.35,
                  "text": "Your skin, oh yeah, your skin and bones",
                  "es": "Tu piel, oh sí, tu piel y tus huesos"
              },
              {
                  "time": 93.13,
                  "text": "Turn into something beautiful",
                  "es": "Conviértete en algo hermoso"
              },
              {
                  "time": 99.45,
                  "text": "And you know, you know I love you so",
                  "es": "Y sabes, sabes que te amo tanto"
              },
              {
                  "time": 107.94,
                  "text": "You know I love you so",
                  "es": "Sabes que te quiero tanto"
              },
              {
                  "time": 132.7,
                  "text": "I swam across",
                  "es": "Nadé hasta cruzar"
              },
              {
                  "time": 135.76,
                  "text": "I jumped across for you",
                  "es": "Salté hasta el otro lado por ti"
              },
              {
                  "time": 141.17,
                  "text": "Oh, what a thing to do",
                  "es": "Oh, qué cosa tan loca por hacer"
              },
              {
                  "time": 146.62,
                  "text": "'Cause you were all yellow",
                  "es": "Porque eras toda amarilla"
              },
              {
                  "time": 149.78,
                  "text": "I drew a line",
                  "es": "Tracé una línea"
              },
              {
                  "time": 152.25,
                  "text": "I drew a line for you",
                  "es": "Tracé una línea por ti"
              },
              {
                  "time": 157.61,
                  "text": "Oh, what a thing to do",
                  "es": "Oh, qué cosa tan loca por hacer"
              },
              {
                  "time": 163.43,
                  "text": "And it was all yellow",
                  "es": "Y todo se volvió amarillo"
              },
              {
                  "time": 171.21,
                  "text": "And your skin, oh yeah, your skin and bones",
                  "es": "Y tu piel, oh sí, tu piel y huesos"
              },
              {
                  "time": 176.97,
                  "text": "Turn into something beautiful",
                  "es": "Conviértete en algo hermoso"
              },
              {
                  "time": 182.49,
                  "text": "And you know, for you, I'd bleed myself dry",
                  "es": "Y sabes, por ti me desangraría hasta secarme"
              },
              {
                  "time": 190.99,
                  "text": "For you, I'd bleed myself dry",
                  "es": "Por ti me desangraría hasta secarme"
              },
              {
                  "time": 215.09,
                  "text": "It's true",
                  "es": "Es verdad"
              },
              {
                  "time": 218.22,
                  "text": "Look how they shine for you",
                  "es": "Mira cómo brillan para ti"
              },
              {
                  "time": 223.73,
                  "text": "Look how they shine for you",
                  "es": "Mira cómo brillan para ti"
              },
              {
                  "time": 229.58,
                  "text": "Look how they shine for",
                  "es": "Mira cómo brillan para..."
              },
              {
                  "time": 235.25,
                  "text": "Look how they shine for you",
                  "es": "Mira cómo brillan para ti"
              },
              {
                  "time": 240.54,
                  "text": "Look how they shine for you",
                  "es": "Mira cómo brillan para ti"
              },
              {
                  "time": 246.3,
                  "text": "Look how they shine",
                  "es": "Mira cómo brillan"
              },
              {
                  "time": 249.09,
                  "text": "Look at the stars",
                  "es": "Mira las estrellas"
              },
              {
                  "time": 251.62,
                  "text": "Look how they shine for you",
                  "es": "Mira cómo brillan para ti"
              },
              {
                  "time": 257.18,
                  "text": "And all the things that you do",
                  "es": "Y por todas las cosas que tú haces"
              }
          ]
      },
      {
          "id": "radioactive",
          "title": "Radioactive",
          "artist": "Imagine Dragons",
          "genre": "Alternative Rock",
          "category": "rock",
          "level": "B1",
          "levelBadgeClass": "kpro-badge-b1",
          "youtubeId": "w3viBe2Q0P8",
          "duration": "3:06",
          "defaultOffset": 0,
          "lyrics": [
              {
                  "time": 29.36,
                  "text": "I'm wakin' up to ash and dust",
                  "es": "Me despierto entre cenizas y polvo"
              },
              {
                  "time": 33,
                  "text": "I wipe my brow, and I sweat my rust",
                  "es": "Me limpio la frente y sudo todo mi óxido"
              },
              {
                  "time": 36.27,
                  "text": "I'm breathin' in the chemicals",
                  "es": "Estoy respirando los químicos"
              },
              {
                  "time": 42.69,
                  "text": "I'm breakin' in, shapin' up",
                  "es": "Entrando en ritmo, poniéndome en forma"
              },
              {
                  "time": 46.84,
                  "text": "Then checkin' out on the prison bus",
                  "es": "Y partiendo en el autobús de la prisión"
              },
              {
                  "time": 49.8,
                  "text": "This is it, the apocalypse, whoa",
                  "es": "Esto es todo, el apocalipsis, whoa"
              },
              {
                  "time": 54.91,
                  "text": "I'm wakin' up, I feel it in my bones",
                  "es": "Me estoy despertando, lo siento en mis huesos"
              },
              {
                  "time": 59.89,
                  "text": "Enough to make my system blow",
                  "es": "Lo suficiente para hacer estallar mi sistema"
              },
              {
                  "time": 63.11,
                  "text": "Welcome to the new age, to the new age",
                  "es": "Bienvenido a la nueva era, a la nueva era"
              },
              {
                  "time": 66.82,
                  "text": "Welcome to the new age, to the new age",
                  "es": "Bienvenido a la nueva era, a la nueva era"
              },
              {
                  "time": 70.5,
                  "text": "Whoa, oh, whoa, I'm",
                  "es": "Whoa, oh, whoa, soy"
              },
              {
                  "time": 74.84,
                  "text": "Radioactive, radioactive",
                  "es": "Radiactivo, radiactivo"
              },
              {
                  "time": 77.55,
                  "text": "Whoa, oh, whoa, I'm",
                  "es": "Whoa, oh, whoa, soy"
              },
              {
                  "time": 81.01,
                  "text": "Radioactive, radioactive",
                  "es": "Radiactivo, radiactivo"
              },
              {
                  "time": 84.82,
                  "text": "I raise my flag, dye my clothes",
                  "es": "Alzo mi bandera, tiño mi ropa"
              },
              {
                  "time": 88.52,
                  "text": "It's a revolution, I suppose",
                  "es": "Es una revolución, supongo"
              },
              {
                  "time": 91.85,
                  "text": "We're painted red to fit right in, whoa",
                  "es": "Estamos pintados de rojo para encajar, whoa"
              },
              {
                  "time": 98.72,
                  "text": "I'm breakin' in and shapin' up",
                  "es": "Entrando en ritmo y poniéndome en forma"
              },
              {
                  "time": 102.36,
                  "text": "Then checkin' out on the prison bus",
                  "es": "Y partiendo en el autobús de la prisión"
              },
              {
                  "time": 106.1,
                  "text": "This is it, the apocalypse, whoa",
                  "es": "Esto es todo, el apocalipsis, whoa"
              },
              {
                  "time": 112.09,
                  "text": "I'm wakin' up, I feel it in my bones",
                  "es": "Me estoy despertando, lo siento en mis huesos"
              },
              {
                  "time": 115.95,
                  "text": "Enough to make my system blow",
                  "es": "Lo suficiente para hacer estallar mi sistema"
              },
              {
                  "time": 119.28,
                  "text": "Welcome to the new age, to the new age",
                  "es": "Bienvenido a la nueva era, a la nueva era"
              },
              {
                  "time": 122.99,
                  "text": "Welcome to the new age, to the new age",
                  "es": "Bienvenido a la nueva era, a la nueva era"
              },
              {
                  "time": 126.75,
                  "text": "Whoa, oh, whoa, I'm",
                  "es": "Whoa, oh, whoa, soy"
              },
              {
                  "time": 130.44,
                  "text": "Radioactive, radioactive",
                  "es": "Radiactivo, radiactivo"
              },
              {
                  "time": 133.34,
                  "text": "Whoa, oh, whoa, I'm",
                  "es": "Whoa, oh, whoa, soy"
              },
              {
                  "time": 137.15,
                  "text": "Radioactive, radioactive",
                  "es": "Radiactivo, radiactivo"
              },
              {
                  "time": 140.54,
                  "text": "All systems go",
                  "es": "Todos los sistemas listos"
              },
              {
                  "time": 143.88,
                  "text": "The sun hasn't died",
                  "es": "El sol no ha muerto"
              },
              {
                  "time": 147.85,
                  "text": "Deep in my bones",
                  "es": "Muy dentro de mis huesos"
              },
              {
                  "time": 150.61,
                  "text": "Straight from inside",
                  "es": "Directo desde adentro"
              },
              {
                  "time": 153.17,
                  "text": "I'm wakin' up, I feel it in my bones",
                  "es": "Me estoy despertando, lo siento en mis huesos"
              },
              {
                  "time": 157.92,
                  "text": "Enough to make my system blow",
                  "es": "Lo suficiente para hacer estallar mi sistema"
              },
              {
                  "time": 161.62,
                  "text": "Welcome to the new age, to the new age",
                  "es": "Bienvenido a la nueva era, a la nueva era"
              },
              {
                  "time": 165.34,
                  "text": "Welcome to the new age, to the new age",
                  "es": "Bienvenido a la nueva era, a la nueva era"
              },
              {
                  "time": 168.96,
                  "text": "Whoa, oh, whoa, I'm",
                  "es": "Whoa, oh, whoa, soy"
              },
              {
                  "time": 173.07,
                  "text": "Radioactive, radioactive",
                  "es": "Radiactivo, radiactivo"
              },
              {
                  "time": 176.09,
                  "text": "Whoa, oh, whoa, I'm",
                  "es": "Whoa, oh, whoa, soy"
              },
              {
                  "time": 179.28,
                  "text": "Radioactive, radioactive",
                  "es": "Radiactivo, radiactivo"
              }
          ]
      },
      {
          "id": "bohemian_rhapsody",
          "title": "Bohemian Rhapsody",
          "artist": "Queen",
          "genre": "Classic Rock",
          "category": "rock",
          "level": "B2",
          "levelBadgeClass": "kpro-badge-b2",
          "youtubeId": "fJ9rUzIMcZQ",
          "duration": "5:59",
          "defaultOffset": 0,
          "lyrics": [
              {
                  "time": 0.15,
                  "text": "Is this the real life? Is this just fantasy?",
                  "es": "¿Es esta la vida real? ¿Es solo fantasía?"
              },
              {
                  "time": 7.13,
                  "text": "Caught in a landslide, no escape from reality",
                  "es": "Atrapado en un derrumbe, sin escape de la realidad"
              },
              {
                  "time": 14.77,
                  "text": "Open your eyes, look up to the skies and see",
                  "es": "Abre tus ojos, mira hacia los cielos y observa"
              },
              {
                  "time": 25.37,
                  "text": "I'm just a poor boy, I need no sympathy",
                  "es": "Solo soy un muchacho pobre, no necesito compasión"
              },
              {
                  "time": 30.75,
                  "text": "Because I'm easy come, easy go, little high, little low",
                  "es": "Porque lo que fácil viene, fácil se va, un poco arriba, un poco abajo"
              },
              {
                  "time": 38.77,
                  "text": "Any way the wind blows doesn't really matter to me, to me",
                  "es": "Hacia donde sople el viento realmente no me importa, a mí"
              },
              {
                  "time": 55.36,
                  "text": "Mama, just killed a man",
                  "es": "Mamá, acabo de matar a un hombre"
              },
              {
                  "time": 61.95,
                  "text": "Put a gun against his head, pulled my trigger, now he's dead",
                  "es": "Puse un arma en su cabeza, apreté el gatillo, ahora está muerto"
              },
              {
                  "time": 68.56,
                  "text": "Mama, life had just begun",
                  "es": "Mamá, la vida apenas comenzaba"
              },
              {
                  "time": 75.42,
                  "text": "But now I've gone and thrown it all away",
                  "es": "Pero ahora fui y lo tiré todo a la basura"
              },
              {
                  "time": 82.49,
                  "text": "Mama, ooh, didn't mean to make you cry",
                  "es": "Mamá, ooh, no quise hacerte llorar"
              },
              {
                  "time": 92.53,
                  "text": "If I'm not back again this time tomorrow",
                  "es": "Si no regreso mañana a esta misma hora"
              },
              {
                  "time": 96.95,
                  "text": "Carry on, carry on as if nothing really matters",
                  "es": "Sigue adelante, sigue como si nada realmente importara"
              },
              {
                  "time": 114.94,
                  "text": "Too late, my time has come",
                  "es": "Demasiado tarde, mi hora ha llegado"
              },
              {
                  "time": 121.18,
                  "text": "Sends shivers down my spine, body's aching all the time",
                  "es": "Envía escalofríos por mi espalda, el cuerpo me duele todo el tiempo"
              },
              {
                  "time": 128.33,
                  "text": "Goodbye, everybody, I've got to go",
                  "es": "Adiós a todos, tengo que marcharme"
              },
              {
                  "time": 134.73,
                  "text": "Gotta leave you all behind and face the truth",
                  "es": "Tengo que dejarlos atrás y enfrentar la verdad"
              },
              {
                  "time": 141.95,
                  "text": "Mama, ooh (any way the wind blows)",
                  "es": "Mamá, ooh (hacia donde sople el viento)"
              },
              {
                  "time": 148.8,
                  "text": "I don't wanna die",
                  "es": "No quiero morir"
              },
              {
                  "time": 151.98,
                  "text": "I sometimes wish I'd never been born at all",
                  "es": "A veces desearía nunca haber nacido"
              },
              {
                  "time": 185.97,
                  "text": "I see a little silhouetto of a man",
                  "es": "Veo la pequeña silueta de un hombre"
              },
              {
                  "time": 188.63,
                  "text": "Scaramouche, Scaramouche, will you do the Fandango?",
                  "es": "Scaramouche, Scaramouche, ¿bailarás el fandango?"
              },
              {
                  "time": 192.43,
                  "text": "Thunderbolt and lightning, very, very frightening me",
                  "es": "¡Truenos y relámpagos, me asustan muchísimo!"
              },
              {
                  "time": 196.02,
                  "text": "(Galileo) Galileo, (Galileo) Galileo, Galileo Figaro, magnifico",
                  "es": "(Galileo) Galileo, (Galileo) Galileo, Galileo Figaro, ¡magnífico!"
              },
              {
                  "time": 202.21,
                  "text": "But I'm just a poor boy, nobody loves me",
                  "es": "Pero solo soy un muchacho pobre, nadie me quiere"
              },
              {
                  "time": 205.69,
                  "text": "He's just a poor boy from a poor family",
                  "es": "Solo es un muchacho pobre de una familia pobre"
              },
              {
                  "time": 208.62,
                  "text": "Spare him his life from this monstrosity",
                  "es": "Perdónale la vida de esta monstruosidad"
              },
              {
                  "time": 213.93,
                  "text": "Easy come, easy go, will you let me go?",
                  "es": "Lo que fácil viene, fácil se va, ¿me dejarás ir?"
              },
              {
                  "time": 216.78,
                  "text": "Bismillah!",
                  "es": "¡Bismillah!"
              },
              {
                  "time": 217.85,
                  "text": "No, we will not let you go (let him go)",
                  "es": "¡No, no te dejaremos ir! (¡Déjalo ir!)"
              },
              {
                  "time": 220.52,
                  "text": "Bismillah!",
                  "es": "¡Bismillah!"
              },
              {
                  "time": 221.63,
                  "text": "We will not let you go (let him go)",
                  "es": "¡No te dejaremos ir! (¡Déjalo ir!)"
              },
              {
                  "time": 223.58,
                  "text": "Bismillah!",
                  "es": "¡Bismillah!"
              },
              {
                  "time": 224.9,
                  "text": "We will not let you go (let me go)",
                  "es": "¡No te dejaremos ir! (¡Déjame ir!)"
              },
              {
                  "time": 226.91,
                  "text": "Will not let you go (let me go)",
                  "es": "¡No te dejaré ir! (¡Déjame ir!)"
              },
              {
                  "time": 227.83,
                  "text": "Never, never, never, never let me go",
                  "es": "Nunca, nunca, nunca, nunca me dejes ir"
              },
              {
                  "time": 231.47,
                  "text": "No, no, no, no, no, no, no",
                  "es": "No, no, no, no, no, no, no"
              },
              {
                  "time": 233.97,
                  "text": "Oh, mamma mia, mamma mia",
                  "es": "Oh, mamma mia, mamma mia"
              },
              {
                  "time": 235.89,
                  "text": "Mamma mia, let me go",
                  "es": "Mamma mia, déjame ir"
              },
              {
                  "time": 237.42,
                  "text": "Beelzebub has a devil put aside for me, for me, for me",
                  "es": "¡Belcebú tiene un demonio reservado para mí, para mí!"
              },
              {
                  "time": 254.98,
                  "text": "So you think you can stone me and spit in my eye?",
                  "es": "¿Así que crees que puedes apedrearme y escupirme en el ojo?"
              },
              {
                  "time": 260.98,
                  "text": "So you think you can love me and leave me to die?",
                  "es": "¿Así que crees que puedes amarme y dejarme morir?"
              },
              {
                  "time": 265.86,
                  "text": "Oh, baby, can't do this to me, baby",
                  "es": "¡Oh, cariño, no puedes hacerme esto, cariño!"
              },
              {
                  "time": 272.84,
                  "text": "Just gotta get out, just gotta get right outta here",
                  "es": "¡Solo tengo que salir, tengo que salir de aquí ahora mismo!"
              },
              {
                  "time": 295.03,
                  "text": "Ooh",
                  "es": "Ooh"
              },
              {
                  "time": 300.05,
                  "text": "Ooh, yeah, ooh, yeah",
                  "es": "Ooh, sí, ooh, sí"
              },
              {
                  "time": 311.78,
                  "text": "Nothing really matters, anyone can see",
                  "es": "Nada importa realmente, cualquiera puede verlo"
              },
              {
                  "time": 318.66,
                  "text": "Nothing really matters",
                  "es": "Nada realmente importa"
              },
              {
                  "time": 322.39,
                  "text": "Nothing really matters to me",
                  "es": "Nada realmente me importa a mí"
              },
              {
                  "time": 342.78,
                  "text": "(Any way the wind blows)",
                  "es": "Hacia donde sople el viento..."
              }
          ]
      },
      {
          "id": "count_on_me",
          "title": "Count on Me",
          "artist": "Bruno Mars",
          "genre": "Pop / Acoustic",
          "category": "pop",
          "level": "A2",
          "levelBadgeClass": "kpro-badge-a2",
          "youtubeId": "6k8cpUkKK4c",
          "duration": "3:13",
          "defaultOffset": 0,
          "lyrics": [
              {
                  "time": 2.58,
                  "text": "Oh-oh",
                  "es": "Oh-oh"
              },
              {
                  "time": 5.55,
                  "text": "If you ever find yourself stuck in the middle of the sea",
                  "es": "Si alguna vez te encuentras atrapado en medio del mar"
              },
              {
                  "time": 10.63,
                  "text": "I'll sail the world to find you",
                  "es": "Navegaré por el mundo para encontrarte"
              },
              {
                  "time": 16.23,
                  "text": "If you ever find yourself lost in the dark and you can't see",
                  "es": "Si alguna vez te encuentras perdido en la oscuridad y no puedes ver"
              },
              {
                  "time": 21.48,
                  "text": "I'll be the light to guide you",
                  "es": "Seré la luz que te guíe"
              },
              {
                  "time": 28.65,
                  "text": "We'll find out what we're made of",
                  "es": "Descubriremos de qué estamos hechos"
              },
              {
                  "time": 32.35,
                  "text": "When we are called to help our friends in need",
                  "es": "Cuando nos llaman para ayudar a nuestros amigos que lo necesitan"
              },
              {
                  "time": 37.28,
                  "text": "You can count on me like one, two, three",
                  "es": "Puedes contar conmigo como uno, dos, tres"
              },
              {
                  "time": 42.92,
                  "text": "I'll be there",
                  "es": "Ahí estaré"
              },
              {
                  "time": 45.91,
                  "text": "And I know when I need it, I can count on you like four, three, two",
                  "es": "Y sé que cuando lo necesite podré contar contigo como cuatro, tres, dos"
              },
              {
                  "time": 53.51,
                  "text": "And you'll be there",
                  "es": "Y allí estarás"
              },
              {
                  "time": 56.64,
                  "text": "'Cause that's what friends are supposed to do, oh, yeah",
                  "es": "Porque eso es lo que se supone que hacen los amigos, oh sí"
              },
              {
                  "time": 60.76,
                  "text": "Ooh-ooh-ooh-ooh",
                  "es": "Ooh-ooh-ooh-ooh"
              },
              {
                  "time": 63.72,
                  "text": "Ooh-ooh-ooh-ooh, ooh, yeah, yeah",
                  "es": "Ooh-ooh-ooh-ooh, ooh, sí, sí"
              },
              {
                  "time": 70.22,
                  "text": "If you tossin' and you're turnin' and you just can't fall asleep",
                  "es": "Si das vueltas en la cama y simplemente no puedes dormir"
              },
              {
                  "time": 75.43,
                  "text": "I'll sing a song beside you",
                  "es": "Cantaré una canción a tu lado"
              },
              {
                  "time": 80.71,
                  "text": "And if you ever forget how much you really mean to me",
                  "es": "Y si alguna vez olvidas cuánto significas realmente para mí"
              },
              {
                  "time": 86.37,
                  "text": "Every day I will remind you, oh",
                  "es": "Cada día te lo recordaré, oh"
              },
              {
                  "time": 93.32,
                  "text": "We'll find out what we're made of",
                  "es": "Descubriremos de qué estamos hechos"
              },
              {
                  "time": 97.03,
                  "text": "When we are called to help our friends in need",
                  "es": "Cuando nos llaman para ayudar a nuestros amigos que lo necesitan"
              },
              {
                  "time": 102.13,
                  "text": "You can count on me like one, two, three",
                  "es": "Puedes contar conmigo como uno, dos, tres"
              },
              {
                  "time": 107.58,
                  "text": "I'll be there",
                  "es": "Ahí estaré"
              },
              {
                  "time": 110.65,
                  "text": "And I know when I need it, I can count on you like four, three, two",
                  "es": "Y sé que cuando lo necesite podré contar contigo como cuatro, tres, dos"
              },
              {
                  "time": 118.49,
                  "text": "And you'll be there",
                  "es": "Y allí estarás"
              },
              {
                  "time": 121.34,
                  "text": "'Cause that's what friends are supposed to do, oh, yeah",
                  "es": "Porque eso es lo que se supone que hacen los amigos, oh sí"
              },
              {
                  "time": 125.69,
                  "text": "Ooh-ooh-ooh-ooh",
                  "es": "Ooh-ooh-ooh-ooh"
              },
              {
                  "time": 128.37,
                  "text": "Ooh-ooh-ooh-ooh, ooh, yeah, yeah",
                  "es": "Ooh-ooh-ooh-ooh, ooh, sí, sí"
              },
              {
                  "time": 134.88,
                  "text": "You'll always have my shoulder when you cry",
                  "es": "Siempre tendrás mi hombro cuando llores"
              },
              {
                  "time": 145.68,
                  "text": "I'll never let go, never say goodbye",
                  "es": "Nunca te soltaré, jamás diré adiós"
              },
              {
                  "time": 154,
                  "text": "You know",
                  "es": "Tú sabes"
              },
              {
                  "time": 155.53,
                  "text": "You can count on me like one, two, three",
                  "es": "Puedes contar conmigo como uno, dos, tres"
              },
              {
                  "time": 161.48,
                  "text": "I'll be there",
                  "es": "Ahí estaré"
              },
              {
                  "time": 164.46,
                  "text": "And I know when I need it I can count on you like four, three, two",
                  "es": "Y sé que cuando lo necesite podré contar contigo como cuatro, tres, dos"
              },
              {
                  "time": 172.26,
                  "text": "And you'll be there",
                  "es": "Y allí estarás"
              },
              {
                  "time": 175.11,
                  "text": "'Cause that's what friends are supposed to do, oh, yeah",
                  "es": "Porque eso es lo que se supone que hacen los amigos, oh sí"
              },
              {
                  "time": 179.44,
                  "text": "Ooh-ooh-ooh-ooh",
                  "es": "Ooh-ooh-ooh-ooh"
              },
              {
                  "time": 182.22,
                  "text": "Ooh-ooh-ooh-ooh, ooh",
                  "es": "Ooh, ooh-ooh, ooh-ooh"
              },
              {
                  "time": 186.17,
                  "text": "You can count on me 'cause I can count on you",
                  "es": "Puedes contar conmigo porque yo puedo contar contigo"
              }
          ]
      },
      {
          "id": "someone_like_you",
          "title": "Someone Like You",
          "artist": "Adele",
          "genre": "Soul Ballad",
          "category": "soul",
          "level": "B1",
          "levelBadgeClass": "kpro-badge-b1",
          "youtubeId": "hLQl3WQQoQ0",
          "duration": "4:45",
          "defaultOffset": 0,
          "lyrics": [
              {
                  "time": 14.16,
                  "text": "I heard that you're settled down",
                  "es": "Escuché que ya sentaste cabeza"
              },
              {
                  "time": 21.01,
                  "text": "That you found a girl and you're married now",
                  "es": "Que encontraste a una chica y ahora estás casado"
              },
              {
                  "time": 29.36,
                  "text": "I heard that your dreams came true",
                  "es": "Escuché que tus sueños se hicieron realidad"
              },
              {
                  "time": 35.58,
                  "text": "Guess she gave you things I didn't give to you",
                  "es": "Supongo que ella te dio cosas que yo no pude darte"
              },
              {
                  "time": 42.86,
                  "text": "Old friend, why are you so shy?",
                  "es": "Viejo amigo, ¿por qué eres tan tímido?"
              },
              {
                  "time": 49.55,
                  "text": "Ain't like you to hold back or hide from the light",
                  "es": "No es propio de ti reprimirte o esconderte de la luz"
              },
              {
                  "time": 57.03,
                  "text": "I hate to turn up out of the blue, uninvited",
                  "es": "Odio aparecer de improviso, sin invitación"
              },
              {
                  "time": 60.64,
                  "text": "But I couldn't stay away, I couldn't fight it",
                  "es": "Pero no pude mantenerme alejada, no pude evitarlo"
              },
              {
                  "time": 64.4,
                  "text": "I had hoped you'd see my face",
                  "es": "Tenía la esperanza de que vieras mi rostro"
              },
              {
                  "time": 66.58,
                  "text": "And that you'd be reminded that for me, it isn't over",
                  "es": "Y que recordaras que para mí esto no ha terminado"
              },
              {
                  "time": 73.74,
                  "text": "Never mind, I'll find someone like you",
                  "es": "No importa, encontraré a alguien como tú"
              },
              {
                  "time": 79.89,
                  "text": "I wish nothing but the best for you, too",
                  "es": "No te deseo nada más que lo mejor a ti también"
              },
              {
                  "time": 86.83,
                  "text": "Don't forget me, I beg",
                  "es": "No me olvides, te lo ruego"
              },
              {
                  "time": 90.48,
                  "text": "I'll remember, you said",
                  "es": "Recordaré que dijiste"
              },
              {
                  "time": 94.01,
                  "text": "Sometimes it lasts in love, but sometimes it hurts instead",
                  "es": "A veces el amor perdura, pero a veces duele en su lugar"
              },
              {
                  "time": 100.86,
                  "text": "Sometimes it lasts in love, but sometimes it hurts instead",
                  "es": "A veces el amor perdura, pero a veces duele en su lugar"
              },
              {
                  "time": 111.25,
                  "text": "You know how the time flies",
                  "es": "Sabes bien cómo vuela el tiempo"
              },
              {
                  "time": 117.16,
                  "text": "Only yesterday was the time of our lives",
                  "es": "Apenas ayer vivíamos el mejor momento de nuestras vidas"
              },
              {
                  "time": 124.22,
                  "text": "We were born and raised in a summer haze",
                  "es": "Nacimos y crecimos en una bruma de verano"
              },
              {
                  "time": 131.35,
                  "text": "Bound by the surprise of our glory days",
                  "es": "Unidos por la sorpresa de nuestros días de gloria"
              },
              {
                  "time": 139.03,
                  "text": "I hate to turn up out of the blue, uninvited",
                  "es": "Odio aparecer de improviso, sin invitación"
              },
              {
                  "time": 142.43,
                  "text": "But I couldn't stay away, I couldn't fight it",
                  "es": "Pero no pude mantenerme alejada, no pude evitarlo"
              },
              {
                  "time": 146.15,
                  "text": "I had hoped you'd see my face",
                  "es": "Tenía la esperanza de que vieras mi rostro"
              },
              {
                  "time": 148.5,
                  "text": "And that you'd be reminded that for me, it isn't over",
                  "es": "Y que recordaras que para mí esto no ha terminado"
              },
              {
                  "time": 156.8,
                  "text": "Never mind, I'll find someone like you",
                  "es": "No importa, encontraré a alguien como tú"
              },
              {
                  "time": 163.12,
                  "text": "I wish nothing but the best for you, too",
                  "es": "No te deseo nada más que lo mejor a ti también"
              },
              {
                  "time": 170.52,
                  "text": "Don't forget me, I beg",
                  "es": "No me olvides, te lo ruego"
              },
              {
                  "time": 174.03,
                  "text": "I'll remember, you said",
                  "es": "Recordaré que dijiste"
              },
              {
                  "time": 177.19,
                  "text": "Sometimes it lasts in love, but sometimes it hurts instead",
                  "es": "A veces el amor perdura, pero a veces duele en su lugar"
              },
              {
                  "time": 185.08,
                  "text": "Nothing compares, no worries or cares",
                  "es": "Nada se compara, sin preocupaciones ni temores"
              },
              {
                  "time": 188.97,
                  "text": "Regrets and mistakes, they're memories made",
                  "es": "Arrepentimientos y errores, son recuerdos construidos"
              },
              {
                  "time": 192.65,
                  "text": "Who would have known how bittersweet this would taste?",
                  "es": "¿Quién habría sabido qué tan agridulce sabría esto?"
              },
              {
                  "time": 204,
                  "text": "Never mind, I'll find someone like you",
                  "es": "No importa, encontraré a alguien como tú"
              },
              {
                  "time": 210.33,
                  "text": "I wish nothing but the best for you",
                  "es": "No te deseo nada más que lo mejor para ti"
              },
              {
                  "time": 217.04,
                  "text": "Don't forget me, I beg",
                  "es": "No me olvides, te lo ruego"
              },
              {
                  "time": 220.66,
                  "text": "I'll remember, you said",
                  "es": "Recordaré que dijiste"
              },
              {
                  "time": 224.39,
                  "text": "Sometimes it lasts in love, but sometimes it hurts instead",
                  "es": "A veces el amor perdura, pero a veces duele en su lugar"
              },
              {
                  "time": 232.28,
                  "text": "Never mind, I'll find someone like you",
                  "es": "No importa, encontraré a alguien como tú"
              },
              {
                  "time": 238.8,
                  "text": "I wish nothing but the best for you, too",
                  "es": "No te deseo nada más que lo mejor a ti también"
              },
              {
                  "time": 245.89,
                  "text": "Don't forget me, I beg",
                  "es": "No me olvides, te lo ruego"
              },
              {
                  "time": 249.16,
                  "text": "I'll remember, you said",
                  "es": "Recordaré que dijiste"
              },
              {
                  "time": 252.54,
                  "text": "Sometimes it lasts in love, but sometimes it hurts instead",
                  "es": "A veces el amor perdura, pero a veces duele en su lugar"
              },
              {
                  "time": 259.89,
                  "text": "Sometimes it lasts in love, but sometimes it hurts instead...",
                  "es": "A veces el amor perdura, pero a veces duele en su lugar"
              }
          ]
      }
  ];
  window.MUSIC_SESSION_TRACKS = MUSIC_SESSION_TRACKS;

  // ==========================================================================
  // 6. ESTADO INTERNO Y DICCIONARIO DE VOCABULARIO MUSICAL
  // ==========================================================================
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
    "fire": { ipa: "/faɪr/", trans: "Fuego / pasión ardiente", type: "Sustantivo", note: "Fire up", phrasalEs: "Motivar o encender entusiasmo", ex: "The coach fired up the team before the match." },
    "heart": { ipa: "/hɑːrt/", trans: "Corazón / centro emocional", type: "Sustantivo", note: "Learn by heart", phrasalEs: "Aprenderse algo de memoria", ex: "I learned all the lyrics by heart." },
    "dark": { ipa: "/dɑːrk/", trans: "Oscuridad / tinieblas", type: "Sustantivo / Adjetivo", note: "In the dark", phrasalEs: "Desinformado o a ciegas", ex: "They left me in the dark about the new rules." },
    "rolling": { ipa: "/ˈroʊ.lɪŋ/", trans: "Rodando / avanzando con fuerza", type: "Verbo (Gerundio)", note: "Roll in", phrasalEs: "Llegar en gran abundancia", ex: "Donations started rolling in after the speech." },
    "scars": { ipa: "/skɑːrz/", trans: "Cicatrices / marcas", type: "Sustantivo", note: "Scar over", phrasalEs: "Cerrar o sanar una herida", ex: "Emotional wounds take time to scar over." },
    "fever": { ipa: "/ˈfiː.vɚ/", trans: "Fiebre / intensidad máxima", type: "Sustantivo", note: "Fever pitch", phrasalEs: "Punto culminante de emoción", ex: "Excitement reached a fever pitch at the concert." },
    "bare": { ipa: "/ber/", trans: "Al descubierto / expuesto", type: "Adjetivo", note: "Lay bare", phrasalEs: "Revelar o desnudar la verdad", ex: "The investigation laid bare the company secrets." },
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
    "fantasy": { ipa: "/ˈfæn.tə.si/", trans: "Fantasía / ilusión", type: "Sustantivo", note: "Live in fantasy", phrasalEs: "Vivir en un mundo de ensueño", ex: "He lives in a fantasy world instead of facing reality." },
    "landslide": { ipa: "/ˈlænd.slaɪd/", trans: "Derrumbe / victoria aplastante", type: "Sustantivo", note: "Win by a landslide", phrasalEs: "Ganar de manera contundente", ex: "The candidate won the election by a landslide." },
    "reality": { ipa: "/riˈæl.ə.t̬i/", trans: "Realidad / verdad", type: "Sustantivo", note: "Face up to reality", phrasalEs: "Afrontar la dura realidad", ex: "It was time to face up to reality and move on." },
    "sympathy": { ipa: "/ˈsɪm.pə.θi/", trans: "Compasión / empatía", type: "Sustantivo", note: "Feel sympathy for", phrasalEs: "Sentir compasión o apoyo por", ex: "We felt deep sympathy for the flood victims." },
    "easy": { ipa: "/ˈiː.zi/", trans: "Fácil / tranquilo", type: "Adjetivo", note: "Easy come, easy go", phrasalEs: "Lo que fácil viene, fácil se va", ex: "Money won by luck is often easy come, easy go." },
    "tonight": { ipa: "/təˈnaɪt/", trans: "Esta noche", type: "Adverbio / Sustantivo", note: "Hit the town tonight", phrasalEs: "Salir a festejar por la ciudad", ex: "Let's hit the town tonight to celebrate your grade." },
    "alive": { ipa: "/əˈlaɪv/", trans: "Vivo / lleno de vitalidad", type: "Adjetivo", note: "Come alive", phrasalEs: "Cobrar vida y entusiasmo", ex: "The city comes alive as soon as the sun sets." },
    "ecstasy": { ipa: "/ˈek.stə.si/", trans: "Éxtasis / felicidad extrema", type: "Sustantivo", note: "In pure ecstasy", phrasalEs: "En estado de euforia absoluta", ex: "He listened to his favorite melody in pure ecstasy." },
    "gravity": { ipa: "/ˈɡræv.ə.t̬i/", trans: "Gravedad / seriedad", type: "Sustantivo", note: "Grasp the gravity", phrasalEs: "Comprender la seriedad de una situación", ex: "Officials failed to grasp the gravity of the crisis." },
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
    "matter": { ipa: "/ˈmæt̬.ɚ/", trans: "Importar / materia", type: "Verbo / Sustantivo", note: "Matter to", phrasalEs: "Ser de gran importancia para alguien", ex: "Passing the TOEFL really mattered to his career." },
    "valuable": { ipa: "/ˈvæl.jə.bəl/", trans: "Valioso / preciado", type: "Adjetivo", note: "Hold valuable", phrasalEs: "Considerar algo digno de aprecio", ex: "He holds honest friendship as his most valuable gift." },
    "pendulum": { ipa: "/ˈpen.dʒə.ləm/", trans: "Péndulo / oscilación", type: "Sustantivo", note: "Swing back and forth", phrasalEs: "Oscilar indeciso entre opciones", ex: "Public opinion swung back and forth on the matter." },
    "swings": { ipa: "/swɪŋz/", trans: "Oscilaciones / balanceos", type: "Verbo / Sustantivo", note: "Swing by", phrasalEs: "Pasar a visitar rápidamente", ex: "Swing by my office if you have any doubts." },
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

    const candidates = [];
    if (clean.endsWith('ing') && clean.length > 4) {
      candidates.push(clean.slice(0, -3));
      candidates.push(clean.slice(0, -3) + 'e');
    }
    if (clean.endsWith('ed') && clean.length > 3) {
      candidates.push(clean.slice(0, -2));
      candidates.push(clean.slice(0, -1));
    }
    if (clean.endsWith('s') && clean.length > 2) candidates.push(clean.slice(0, -1));
    if (clean.endsWith('es') && clean.length > 3) candidates.push(clean.slice(0, -2));

    for (let cand of candidates) {
      if (MUSIC_VOCAB_DICTIONARY[cand]) return MUSIC_VOCAB_DICTIONARY[cand];
    }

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

  function escapeMusicHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // ==========================================================================
  // 7. DISEÑO VISUAL STUDIO PRO (ESTILOS AISLADOS EN #view-music — PC Y MÓVIL)
  // ==========================================================================
  function ensureKaraokeStudioProStyles() {
    if (typeof document === 'undefined') return;
    const oldMobile = document.getElementById('karaoke-mobile-responsive-styles');
    if (oldMobile && oldMobile.parentNode) oldMobile.parentNode.removeChild(oldMobile);
    if (document.getElementById('karaoke-studio-pro-styles')) return;

    const styleEl = document.createElement('style');
    styleEl.id = 'karaoke-studio-pro-styles';
    styleEl.textContent = `
      /* ================= STUDIO PRO — GLOBAL SCOPED TO #view-music ================= */
      #view-music {
        --kpro-bg: #070b14;
        --kpro-surface: rgba(15, 23, 42, 0.78);
        --kpro-surface-solid: #0f172a;
        --kpro-border: rgba(148, 163, 184, 0.16);
        --kpro-accent: #38bdf8;
        --kpro-accent-2: #818cf8;
        --kpro-emerald: #34d399;
      }

      /* Catálogo: Barra de filtros por nivel y género */
      .kpro-filter-bar {
        display: flex;
        align-items: center;
        gap: 8px;
        overflow-x: auto;
        padding: 4px 2px 12px;
        margin-bottom: 6px;
        scrollbar-width: none;
      }
      .kpro-filter-bar::-webkit-scrollbar { display: none; }
      .kpro-filter-pill {
        flex: 0 0 auto;
        padding: 6px 14px;
        border-radius: 9999px;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.02em;
        background: rgba(15, 23, 42, 0.85);
        color: #94a3b8;
        border: 1px solid rgba(148, 163, 184, 0.2);
        cursor: pointer;
        transition: all 0.2s cubic-bezier(0.22, 1, 0.36, 1);
      }
      .kpro-filter-pill:hover {
        color: #f8fafc;
        border-color: rgba(56, 189, 248, 0.45);
        background: rgba(30, 41, 59, 0.9);
      }
      .kpro-filter-pill.is-active {
        background: linear-gradient(135deg, #06b6d4 0%, #3b82f6 100%);
        color: #020617;
        border-color: transparent;
        box-shadow: 0 4px 16px rgba(6, 182, 212, 0.35);
      }

      /* Catálogo: Tarjetas de Canciones Estilo Streaming Pro */
      #recommendedSongsGrid .karaoke-song-card {
        position: relative;
        background: linear-gradient(160deg, rgba(18, 28, 48, 0.92) 0%, rgba(9, 14, 26, 0.96) 100%) !important;
        border: 1px solid rgba(148, 163, 184, 0.14) !important;
        border-radius: 20px !important;
        padding: 12px !important;
        transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.28s ease, box-shadow 0.28s ease !important;
        overflow: hidden;
      }
      #recommendedSongsGrid .karaoke-song-card:hover {
        transform: translateY(-4px) !important;
        border-color: rgba(56, 189, 248, 0.48) !important;
        box-shadow: 0 18px 36px -12px rgba(2, 6, 23, 0.85), 0 0 24px -6px rgba(56, 189, 248, 0.22) !important;
      }
      .kpro-thumb-wrap {
        position: relative;
        width: 100%;
        aspect-ratio: 16 / 9;
        border-radius: 14px;
        overflow: hidden;
        background: #020617;
        margin-bottom: 12px;
        cursor: pointer;
      }
      .kpro-thumb-wrap img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        transition: transform 0.45s cubic-bezier(0.22, 1, 0.36, 1);
      }
      .karaoke-song-card:hover .kpro-thumb-wrap img {
        transform: scale(1.06);
      }
      .kpro-thumb-scrim {
        position: absolute;
        inset: 0;
        background: linear-gradient(180deg, rgba(2, 6, 23, 0.15) 0%, rgba(2, 6, 23, 0.05) 45%, rgba(2, 6, 23, 0.82) 100%);
        pointer-events: none;
      }
      .kpro-play-fab {
        position: absolute;
        right: 10px;
        bottom: 10px;
        width: 38px;
        height: 38px;
        border-radius: 9999px;
        background: linear-gradient(135deg, #38bdf8 0%, #2563eb 100%);
        color: #020617;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 8px 20px rgba(37, 99, 235, 0.55);
        transition: transform 0.25s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.25s ease;
      }
      .karaoke-song-card:hover .kpro-play-fab {
        transform: scale(1.1);
        box-shadow: 0 10px 26px rgba(56, 189, 248, 0.65);
      }
      .kpro-badge {
        position: absolute;
        top: 8px;
        left: 8px;
        padding: 3px 9px;
        border-radius: 9999px;
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 0.05em;
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
      }
      .kpro-badge-a2 { background: rgba(16, 185, 129, 0.25); color: #6ee7b7; border: 1px solid rgba(52, 211, 153, 0.45); }
      .kpro-badge-b1 { background: rgba(245, 158, 11, 0.25); color: #fcd34d; border: 1px solid rgba(251, 191, 36, 0.45); }
      .kpro-badge-b2 { background: rgba(139, 92, 246, 0.28); color: #ddd6fe; border: 1px solid rgba(167, 139, 250, 0.5); }
      .kpro-dur-pill {
        position: absolute;
        top: 8px;
        right: 8px;
        padding: 2px 7px;
        border-radius: 7px;
        background: rgba(2, 6, 23, 0.78);
        color: #e2e8f0;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 10px;
        font-weight: 700;
        border: 1px solid rgba(148, 163, 184, 0.25);
        backdrop-filter: blur(8px);
      }
      .kpro-card-meta-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        margin-top: 6px;
        font-size: 10.5px;
        color: #94a3b8;
      }
      .kpro-sync-verified {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        color: #34d399;
        font-weight: 700;
        font-size: 10px;
      }
      .kpro-sync-verified::before {
        content: '';
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: #34d399;
        box-shadow: 0 0 8px #34d399;
      }

      /* ================= REPRODUCTOR STUDIO PRO (ESCRITORIO) ================= */
      #music-player-subview {
        position: relative;
      }
      #musicStageColumnsGrid {
        display: grid !important;
        grid-template-columns: minmax(0, 1fr) !important;
        gap: 16px !important;
        align-items: stretch !important;
      }
      @media (min-width: 1024px) {
        #musicStageColumnsGrid {
          grid-template-columns: minmax(0, 1.02fr) minmax(0, 1.18fr) !important;
          gap: 20px !important;
        }
      }

      #musicPlayerLeftCol {
        background: linear-gradient(165deg, rgba(15, 23, 42, 0.94) 0%, rgba(7, 11, 20, 0.98) 100%) !important;
        border: 1px solid rgba(148, 163, 184, 0.16) !important;
        border-radius: 24px !important;
        padding: 16px !important;
        box-shadow: 0 24px 48px -18px rgba(0, 0, 0, 0.7) !important;
        display: flex !important;
        flex-direction: column !important;
        justify-content: flex-start !important;
        gap: 14px !important;
      }
      #musicOriginalVideoWrapper {
        border-radius: 16px !important;
        overflow: hidden !important;
        box-shadow: 0 14px 32px rgba(0, 0, 0, 0.55) !important;
        border: 1px solid rgba(56, 189, 248, 0.18) !important;
      }

      /* Deck de Transporte y Progreso (Siempre visible) */
      #kproTransportDeck {
        background: rgba(2, 6, 23, 0.58);
        border: 1px solid rgba(148, 163, 184, 0.14);
        border-radius: 18px;
        padding: 12px 14px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .kpro-seek-row {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .kpro-time-mono {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 11px;
        font-weight: 700;
        color: #94a3b8;
        min-width: 34px;
        text-align: center;
      }
      #kproSeekSlider {
        -webkit-appearance: none;
        appearance: none;
        flex: 1;
        height: 6px;
        border-radius: 9999px;
        background: linear-gradient(90deg, #38bdf8 var(--kpro-pct, 0%), rgba(148, 163, 184, 0.22) var(--kpro-pct, 0%));
        outline: none;
        cursor: pointer;
        transition: height 0.15s ease;
      }
      #kproSeekSlider:hover { height: 8px; }
      #kproSeekSlider::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 14px;
        height: 14px;
        border-radius: 50%;
        background: #ffffff;
        border: 2px solid #38bdf8;
        box-shadow: 0 0 10px rgba(56, 189, 248, 0.8);
        cursor: pointer;
      }
      #kproSeekSlider::-moz-range-thumb {
        width: 14px;
        height: 14px;
        border-radius: 50%;
        background: #ffffff;
        border: 2px solid #38bdf8;
        box-shadow: 0 0 10px rgba(56, 189, 248, 0.8);
        cursor: pointer;
      }
      .kpro-controls-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .kpro-btn-group {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .kpro-ctrl-btn {
        height: 36px;
        min-width: 36px;
        padding: 0 10px;
        border-radius: 12px;
        background: rgba(30, 41, 59, 0.8);
        border: 1px solid rgba(148, 163, 184, 0.18);
        color: #cbd5e1;
        font-size: 11px;
        font-weight: 800;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
        cursor: pointer;
        transition: all 0.18s ease;
      }
      .kpro-ctrl-btn:hover {
        background: rgba(51, 65, 85, 0.95);
        color: #ffffff;
        border-color: rgba(56, 189, 248, 0.4);
      }
      .kpro-ctrl-btn:active { transform: scale(0.94); }
      .kpro-play-main {
        width: 44px;
        height: 44px;
        border-radius: 9999px;
        background: linear-gradient(135deg, #38bdf8 0%, #2563eb 100%);
        color: #020617;
        border: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 8px 22px rgba(56, 189, 248, 0.4);
        cursor: pointer;
        transition: transform 0.18s ease, box-shadow 0.18s ease;
      }
      .kpro-play-main:hover { transform: scale(1.06); box-shadow: 0 10px 26px rgba(56, 189, 248, 0.6); }
      .kpro-play-main:active { transform: scale(0.95); }

      .kpro-status-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 4px 10px;
        border-radius: 9999px;
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 0.06em;
        background: rgba(15, 23, 42, 0.9);
        border: 1px solid rgba(148, 163, 184, 0.2);
        color: #94a3b8;
      }
      .kpro-status-chip.is-playing {
        background: rgba(16, 185, 129, 0.14);
        border-color: rgba(52, 211, 153, 0.4);
        color: #6ee7b7;
      }
      .kpro-status-chip.is-buffering {
        background: rgba(245, 158, 11, 0.14);
        border-color: rgba(251, 191, 36, 0.4);
        color: #fcd34d;
      }
      .kpro-dot-live {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #34d399;
        box-shadow: 0 0 8px #34d399;
        animation: kproPulse 1.5s infinite;
      }
      .kpro-dot-buf {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #fbbf24;
        animation: kproPulse 0.8s infinite;
      }
      @keyframes kproPulse {
        0%, 100% { opacity: 1; transform: scale(1); }
        50% { opacity: 0.45; transform: scale(0.8); }
      }

      /* ================= ESCENARIO DE LETRAS ESTILO APPLE MUSIC / SPOTIFY ================= */
      #musicLyricsRightCol {
        position: relative !important;
        background: linear-gradient(175deg, rgba(15, 23, 42, 0.94) 0%, rgba(7, 11, 20, 0.98) 100%) !important;
        border: 1px solid rgba(148, 163, 184, 0.16) !important;
        border-radius: 24px !important;
        padding: 16px !important;
        height: min(72vh, 620px) !important;
        min-height: 460px !important;
        box-shadow: 0 24px 48px -18px rgba(0, 0, 0, 0.7) !important;
        overflow: hidden !important;
      }
      .kpro-live-pill {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 11px;
        font-weight: 800;
        padding: 4px 10px;
        border-radius: 10px;
        border: 1px solid rgba(56, 189, 248, 0.35);
        background: rgba(2, 6, 23, 0.85);
        color: #38bdf8;
      }
      .kpro-live-pill.kpro-live-playing {
        border-color: rgba(52, 211, 153, 0.45);
        background: rgba(6, 78, 59, 0.38);
        color: #6ee7b7;
      }
      .kpro-live-pill.kpro-live-buffering {
        border-color: rgba(251, 191, 36, 0.45);
        color: #fcd34d;
      }

      #karaoke-lyrics-viewport {
        position: relative !important;
        flex: 1 1 auto !important;
        overflow-y: auto !important;
        overflow-x: hidden !important;
        padding: 18px 6px 80px !important;
        scroll-behavior: smooth !important;
        -webkit-overflow-scrolling: touch !important;
        mask-image: linear-gradient(to bottom, transparent 0%, black 6%, black 90%, transparent 100%);
        -webkit-mask-image: linear-gradient(to bottom, transparent 0%, black 6%, black 90%, transparent 100%);
      }
      #karaoke-lyrics-viewport::-webkit-scrollbar { width: 5px; }
      #karaoke-lyrics-viewport::-webkit-scrollbar-track { background: transparent; }
      #karaoke-lyrics-viewport::-webkit-scrollbar-thumb { background: rgba(148, 163, 184, 0.25); border-radius: 9999px; }

      .kpro-status-banner {
        display: none;
        flex-direction: column;
        gap: 6px;
        padding: 10px 14px;
        margin: 0 4px 14px;
        border-radius: 14px;
        background: linear-gradient(90deg, rgba(56, 189, 248, 0.14) 0%, rgba(129, 140, 248, 0.12) 100%);
        border: 1px solid rgba(56, 189, 248, 0.3);
      }
      .kpro-banner-row {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 12px;
        font-weight: 700;
        color: #bae6fd;
      }
      .kpro-banner-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #38bdf8;
        box-shadow: 0 0 10px #38bdf8;
        animation: kproPulse 1.2s infinite;
      }
      .kpro-banner-dot-violet {
        background: #a78bfa;
        box-shadow: 0 0 10px #a78bfa;
      }
      .kpro-banner-bar {
        width: 100%;
        height: 4px;
        border-radius: 9999px;
        background: rgba(15, 23, 42, 0.8);
        overflow: hidden;
      }
      .kpro-banner-fill {
        height: 100%;
        background: linear-gradient(90deg, #38bdf8, #818cf8);
        border-radius: 9999px;
        transition: width 0.2s linear;
      }

      /* Filas de letras limpias y legibles */
      #karaoke-lyrics-container .karaoke-lyric-row {
        position: relative !important;
        padding: 12px 16px !important;
        margin: 0 2px 8px !important;
        border-radius: 16px !important;
        background: transparent !important;
        border: 1px solid transparent !important;
        opacity: 0.45 !important;
        transform: scale(0.985) !important;
        transform-origin: left center !important;
        transition: opacity 0.26s ease, transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), background 0.26s ease, border-color 0.26s ease !important;
        cursor: pointer !important;
      }
      #karaoke-lyrics-container .karaoke-lyric-row.passed {
        opacity: 0.56 !important;
      }
      #karaoke-lyrics-container .karaoke-lyric-row:hover {
        opacity: 0.9 !important;
        background: rgba(30, 41, 59, 0.45) !important;
        border-color: rgba(148, 163, 184, 0.16) !important;
      }
      #karaoke-lyrics-container .karaoke-lyric-row.active,
      #karaoke-lyrics-container .karaoke-lyric-row.lyric-active {
        opacity: 1 !important;
        transform: scale(1.015) !important;
        background: linear-gradient(135deg, rgba(14, 116, 144, 0.26) 0%, rgba(30, 41, 59, 0.72) 100%) !important;
        border-color: rgba(56, 189, 248, 0.45) !important;
        box-shadow: 0 10px 28px -10px rgba(56, 189, 248, 0.35) !important;
      }

      .kpro-row-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 4px;
        min-height: 20px;
      }
      .kpro-row-time {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 10px;
        font-weight: 700;
        color: #64748b;
        transition: color 0.2s ease;
      }
      .karaoke-lyric-row.active .kpro-row-time {
        color: #38bdf8;
      }
      .kpro-row-sync-btn {
        opacity: 0;
        padding: 2px 8px;
        border-radius: 9999px;
        font-size: 10px;
        font-weight: 800;
        background: rgba(15, 23, 42, 0.9);
        border: 1px solid rgba(56, 189, 248, 0.35);
        color: #7dd3fc;
        cursor: pointer;
        transition: opacity 0.2s ease, background 0.2s ease, transform 0.15s ease;
      }
      .karaoke-lyric-row:hover .kpro-row-sync-btn,
      .karaoke-lyric-row.active .kpro-row-sync-btn {
        opacity: 1;
      }
      .kpro-row-sync-btn:hover {
        background: rgba(56, 189, 248, 0.2);
        color: #ffffff;
      }

      #karaoke-lyrics-container .lyric-en {
        font-size: 1.12rem !important;
        line-height: 1.55 !important;
        font-weight: 700 !important;
        letter-spacing: -0.01em !important;
        color: rgba(226, 232, 240, 0.85) !important;
      }
      #karaoke-lyrics-container .karaoke-lyric-row.active .lyric-en {
        font-size: 1.24rem !important;
        color: #ffffff !important;
      }
      #karaoke-lyrics-container .k-word {
        display: inline !important;
        padding: 0 !important;
        margin: 0 !important;
        border: none !important;
        background: transparent !important;
        background-image: none !important;
        color: inherit !important;
        transition: color 0.14s ease, text-shadow 0.14s ease !important;
        cursor: pointer !important;
      }
      #karaoke-lyrics-container .k-word:hover {
        background: transparent !important;
        color: #7dd3fc !important;
        text-decoration: underline rgba(125, 211, 252, 0.45) 1.5px !important;
        text-underline-offset: 4px !important;
      }
      #karaoke-lyrics-container .karaoke-lyric-row.active .k-word {
        color: rgba(241, 245, 249, 0.72) !important;
      }
      #karaoke-lyrics-container .karaoke-lyric-row.active .k-word.lit,
      #karaoke-lyrics-container .karaoke-lyric-row.active .k-word.word-active,
      #karaoke-lyrics-container .karaoke-lyric-row.active .k-word.word-sung {
        background: transparent !important;
        background-image: none !important;
        color: #ffffff !important;
        text-shadow: 0 0 18px rgba(56, 189, 248, 0.55) !important;
      }
      #karaoke-lyrics-container .karaoke-lyric-row.active .k-word.word-active {
        color: #38bdf8 !important;
        text-shadow: 0 0 22px rgba(56, 189, 248, 0.78) !important;
      }
      #karaoke-lyrics-container .karaoke-lyric-row.passed .k-word {
        background: transparent !important;
        background-image: none !important;
        color: rgba(203, 213, 225, 0.78) !important;
      }
      #karaoke-lyrics-container .lyric-es {
        margin-top: 5px !important;
        font-size: 0.84rem !important;
        line-height: 1.4 !important;
        color: #94a3b8 !important;
        font-weight: 500 !important;
      }
      #karaoke-lyrics-container .karaoke-lyric-row.active .lyric-es {
        color: #bae6fd !important;
      }

      /* Botón flotante para volver al verso activo si el usuario hizo scroll */
      #kproRecenterBtn {
        position: absolute;
        bottom: 14px;
        left: 50%;
        transform: translateX(-50%) translateY(16px);
        opacity: 0;
        pointer-events: none;
        z-index: 30;
        padding: 7px 14px;
        border-radius: 9999px;
        background: linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%);
        color: #ffffff;
        font-size: 11px;
        font-weight: 800;
        border: 1px solid rgba(255, 255, 255, 0.25);
        box-shadow: 0 10px 25px rgba(2, 6, 23, 0.7);
        cursor: pointer;
        transition: all 0.22s ease;
      }
      #kproRecenterBtn.visible {
        opacity: 1;
        pointer-events: auto;
        transform: translateX(-50%) translateY(0);
      }

      /* ================= RESPONSIVE DESKTOP & MÓVIL ================= */
      @media (min-width: 768px) {
        #view-music.kpro-player-open {
          max-width: 74rem !important;
          margin: 0 auto !important;
          padding: 1rem !important;
        }
        #view-music.kpro-player-open #music-player-subview {
          display: block !important;
        }
        #view-music.kpro-player-open #musicStageColumnsGrid {
          display: grid !important;
        }
      }
      @media (max-width: 767px) {
        #view-music.kpro-player-open {
          padding: 0 !important;
          margin: 0 !important;
          max-width: 100vw !important;
          width: 100vw !important;
          height: calc(100dvh - 58px) !important;
          max-height: calc(100dvh - 58px) !important;
          overflow: hidden !important;
          background: #070b14 !important;
        }
        #view-music.kpro-player-open:not(.hidden) #music-player-subview:not(.hidden) {
          display: flex !important;
          flex-direction: column !important;
          height: 100% !important;
          max-height: 100% !important;
          width: 100vw !important;
          overflow: hidden !important;
          padding: 0 !important;
        }
        #view-music.kpro-player-open #music-player-subview > .flex.items-center.justify-between {
          margin: 0 !important;
          padding: 5px 10px !important;
          gap: 6px !important;
          background: rgba(7, 11, 20, 0.96) !important;
          border-bottom: 1px solid rgba(148, 163, 184, 0.14) !important;
          flex-shrink: 0 !important;
        }
        #view-music.kpro-player-open #music-player-subview > .flex.items-center.justify-between > button {
          padding: 5px 12px !important;
          font-size: 11px !important;
          white-space: nowrap !important;
        }
        #view-music.kpro-player-open #music-player-subview > .flex.items-center.justify-between > span {
          display: none !important;
        }
        #view-music.kpro-player-open #musicStageColumnsGrid {
          display: flex !important;
          flex-direction: column !important;
          flex: 1 1 0 !important;
          min-height: 0 !important;
          gap: 0 !important;
        }
        #view-music.kpro-player-open #musicPlayerLeftCol {
          flex: 0 0 auto !important;
          padding: 0 !important;
          gap: 0 !important;
          border-radius: 0 !important;
          border: none !important;
          background: #000000 !important;
          box-shadow: none !important;
        }
        #view-music.kpro-player-open #musicOriginalVideoWrapper {
          height: 22dvh !important;
          min-height: 145px !important;
          max-height: 175px !important;
          aspect-ratio: auto !important;
          border-radius: 0 !important;
          border: none !important;
        }
        #view-music.kpro-player-open #musicOriginalMetaWrapper {
          display: none !important;
        }
        #view-music.kpro-player-open #kproTransportDeck {
          border-radius: 0 !important;
          border-left: none !important;
          border-right: none !important;
          border-top: 1px solid rgba(56, 189, 248, 0.2) !important;
          border-bottom: 1px solid rgba(148, 163, 184, 0.14) !important;
          padding: 6px 10px !important;
          gap: 4px !important;
          background: #0b1120 !important;
        }
        #view-music.kpro-player-open .kpro-play-main {
          width: 34px;
          height: 34px;
        }
        #view-music.kpro-player-open .kpro-ctrl-btn {
          height: 30px;
          min-width: 30px;
          padding: 0 7px;
          font-size: 10px;
        }
        #view-music.kpro-player-open #musicLyricsRightCol {
          display: flex !important;
          flex-direction: column !important;
          flex: 1 1 0 !important;
          min-height: 0 !important;
          height: auto !important;
          overflow: hidden !important;
          border-radius: 0 !important;
          border: none !important;
          padding: 6px 10px 0 !important;
          background: #070b14 !important;
        }
        #view-music.kpro-player-open #musicLyricsRightCol > div:first-child {
          flex-wrap: wrap !important;
          overflow-x: visible !important;
          justify-content: space-between !important;
          gap: 6px !important;
          padding-bottom: 6px !important;
          margin-bottom: 4px !important;
          flex-shrink: 0 !important;
        }
        #view-music.kpro-player-open #musicLyricsRightCol > div:first-child > * {
          flex-shrink: 1 !important;
          max-width: 100% !important;
        }
        #view-music.kpro-player-open #musicLyricsRightCol > div:nth-child(2) {
          display: none !important;
        }
        #view-music.kpro-player-open #karaoke-lyrics-viewport {
          display: block !important;
          flex: 1 1 0 !important;
          min-height: 0 !important;
          height: 100% !important;
          max-height: none !important;
          overflow-y: auto !important;
          padding: 4px 2px 32px !important;
        }
        #view-music.kpro-player-open #karaoke-lyrics-container .lyric-en {
          font-size: 1.05rem !important;
        }
        #view-music.kpro-player-open #karaoke-lyrics-container .karaoke-lyric-row {
          padding: 10px 12px !important;
        }
        #view-music.kpro-player-open #karaoke-lyrics-container .karaoke-lyric-row.active .lyric-en {
          font-size: 1.05rem !important;
        }
        #view-music.kpro-player-open .kpro-row-sync-btn {
          opacity: 0.78;
        }
      }
    `;
    (document.head || document.documentElement).appendChild(styleEl);
  }

  function ensureProTransportDeck() {
    if (typeof document === 'undefined') return;
    const leftCol = document.getElementById('musicPlayerLeftCol');
    if (!leftCol || document.getElementById('kproTransportDeck')) return;

    const deck = document.createElement('div');
    deck.id = 'kproTransportDeck';
    deck.innerHTML = `
      <div class="kpro-seek-row">
        <span id="kproTimeCurrent" class="kpro-time-mono">0:00</span>
        <input id="kproSeekSlider" type="range" min="0" max="210" value="0" step="0.1" aria-label="Barra de progreso de la canción" />
        <span id="kproTimeTotal" class="kpro-time-mono">3:30</span>
      </div>
      <div class="kpro-controls-row">
        <span id="kproTransportStatus" class="kpro-status-chip is-paused">LISTO</span>
        <div class="kpro-btn-group">
          <button type="button" class="kpro-ctrl-btn" onclick="window.karaokePrevTrack()" title="Canción anterior">⏮</button>
          <button type="button" class="kpro-ctrl-btn" onclick="window.karaokeSkipSeconds(-5)" title="Retroceder 5 segundos">-5s</button>
          <button id="kproPlayPauseBtn" type="button" class="kpro-play-main" onclick="window.toggleMusicKaraokeSync()" aria-label="Reproducir o pausar">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M8 5.14v14l11-7-11-7z"/></svg>
          </button>
          <button type="button" class="kpro-ctrl-btn" onclick="window.karaokeSkipSeconds(5)" title="Adelantar 5 segundos">+5s</button>
          <button type="button" class="kpro-ctrl-btn" onclick="window.karaokeNextTrack()" title="Siguiente canción">⏭</button>
        </div>
      </div>
    `;

    const metaWrapper = document.getElementById('musicOriginalMetaWrapper');
    if (metaWrapper && metaWrapper.parentNode === leftCol) {
      leftCol.insertBefore(deck, metaWrapper.nextSibling);
    } else {
      leftCol.appendChild(deck);
    }

    const bindSeekSliderControl = (el) => {
      if (!el || el._kproBound) return;
      el._kproBound = true;
      const beginScrub = () => {
        KaraokeSyncEngine.isUserSeeking = true;
      };
      const commitScrub = (rawVal) => {
        const val = parseFloat(rawVal);
        KaraokeSyncEngine.isUserSeeking = false;
        if (!Number.isFinite(val)) return;
        KaraokeSyncEngine.seekToTime(val, { autoPlay: KaraokeSyncEngine.isPlaying || KaraokeSyncEngine.isPlayerPlaying() });
      };
      el.addEventListener('pointerdown', beginScrub, { passive: true });
      el.addEventListener('touchstart', beginScrub, { passive: true });
      el.addEventListener('input', (e) => {
        KaraokeSyncEngine.isUserSeeking = true;
        const val = parseFloat(e.target.value) || 0;
        const max = parseFloat(el.max) || KaraokeSyncEngine.trackDurationSec || 210;
        const pctStr = Math.min(100, Math.max(0, (val / Math.max(1, max)) * 100)).toFixed(2) + '%';
        ['kproSeekSlider', 'karaoke-seek-slider'].forEach((sid) => {
          const s = document.getElementById(sid);
          if (s) {
            if (s !== el) s.value = String(val);
            s.style.setProperty('--kpro-pct', pctStr);
          }
        });
        const curEl = document.getElementById('kproTimeCurrent');
        if (curEl) curEl.textContent = formatTimeMMSS(val);
        KaraokeSyncEngine.anchorMediaTime = val;
        KaraokeSyncEngine.anchorPerfTime = nowPerfMs();
        KaraokeSyncEngine.updateActiveLine(val + KaraokeSyncEngine.offsetSec, true);
      });
      el.addEventListener('change', (e) => commitScrub(e.target.value));
      el.addEventListener('pointerup', () => {
        if (KaraokeSyncEngine.isUserSeeking) commitScrub(el.value);
      });
      el.addEventListener('touchend', () => {
        if (KaraokeSyncEngine.isUserSeeking) commitScrub(el.value);
      });
    };

    bindSeekSliderControl(document.getElementById('kproSeekSlider'));
    bindSeekSliderControl(document.getElementById('karaoke-seek-slider'));

    // Botón flotante para recentrar letras
    const rightCol = document.getElementById('musicLyricsRightCol');
    if (rightCol && !document.getElementById('kproRecenterBtn')) {
      const btn = document.createElement('button');
      btn.id = 'kproRecenterBtn';
      btn.type = 'button';
      btn.textContent = '🎯 Volver al verso actual';
      btn.onclick = () => window.karaokeRecenterLyrics();
      rightCol.appendChild(btn);
    }
  }

  window.karaokeRecenterLyrics = function() {
    window._isUserScrollingLyrics = false;
    KaraokeSyncEngine.isUserTouchingLyrics = false;
    const btn = document.getElementById('kproRecenterBtn');
    if (btn) btn.classList.remove('visible');
    if (KaraokeSyncEngine.currentIndex >= 0) {
      KaraokeSyncEngine.scrollActiveLineIntoView(KaraokeSyncEngine.currentIndex, true);
    }
  };

  window.karaokeSkipSeconds = function(delta) {
    const cur = KaraokeSyncEngine.getInterpolatedMediaTime();
    KaraokeSyncEngine.seekToTime(cur + (Number(delta) || 0));
  };

  window.karaokePrevTrack = function() {
    const len = MUSIC_SESSION_TRACKS.length;
    if (len === 0) return;
    const nextIdx = (currentMusicIndex - 1 + len) % len;
    selectMusicTrack(nextIdx);
  };

  window.karaokeNextTrack = function() {
    const len = MUSIC_SESSION_TRACKS.length;
    if (len === 0) return;
    const nextIdx = (currentMusicIndex + 1) % len;
    selectMusicTrack(nextIdx);
  };

  window.karaokeFilterCatalog = function(filterKey) {
    activeCatalogFilter = filterKey || 'all';
    const inp = document.getElementById('musicSearchInput');
    renderRecommendedSongsGrid(inp ? inp.value : '');
  };

  // ==========================================================================
  // 8. RENDERIZADO DE LISTA Y CATÁLOGO PRO
  // ==========================================================================
  function renderMusicTracksList(filter = '') {
    const container = document.getElementById('musicTrackButtonsContainer');
    if (!container) return;

    const lower = (filter || '').toLowerCase().trim();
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
        <button type="button" onclick="selectMusicTrack(${originalIdx})" class="shrink-0 flex-shrink-0 px-3.5 py-1.5 rounded-xl whitespace-nowrap text-xs font-bold transition flex items-center gap-1.5 cursor-pointer active:scale-95 ${isActive ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/30' : 'bg-slate-800/90 hover:bg-slate-700 text-slate-300 border border-slate-700/60'}">
          <span>${escapeMusicHtml(track.artist)} &bull; ${escapeMusicHtml(track.title)}</span>
        </button>
      `;
    }).join('');
  }

  function ensureCatalogFilterBar() {
    if (typeof document === 'undefined') return;
    const grid = document.getElementById('recommendedSongsGrid');
    if (!grid || !grid.parentNode) return;

    let bar = document.getElementById('kproCatalogFilterBar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'kproCatalogFilterBar';
      bar.className = 'kpro-filter-bar';
      grid.parentNode.insertBefore(bar, grid);
    }

    const pills = [
      { key: 'all', label: `Todas (${MUSIC_SESSION_TRACKS.length})` },
      { key: 'A2', label: 'A2 Básico' },
      { key: 'B1', label: 'B1 Intermedio' },
      { key: 'B2', label: 'B2 Avanzado' },
      { key: 'rock', label: '🎸 Rock' },
      { key: 'pop', label: '✨ Pop' },
      { key: 'soul', label: '🎹 Soul / Ballad' }
    ];

    bar.innerHTML = pills.map(p => `
      <button type="button"
        class="kpro-filter-pill ${activeCatalogFilter === p.key ? 'is-active' : ''}"
        onclick="window.karaokeFilterCatalog('${p.key}')">
        ${p.label}
      </button>
    `).join('');
  }

  function renderRecommendedSongsGrid(filter = '') {
    ensureKaraokeStudioProStyles();
    let target = document.getElementById('recommendedSongsGrid');
    let containerSec = document.getElementById('karaoke-recommendations');

    if (!target) {
      const parent = document.getElementById('musicTrendingSection') || document.getElementById('music-search-subview');
      if (parent) {
        parent.innerHTML = `
          <section id="karaoke-recommendations" class="w-full mt-4">
            <div class="flex items-center justify-between mb-3 px-1">
              <div class="flex items-center gap-2.5">
                <span class="text-xl">🎧</span>
                <div>
                  <h3 class="text-sm sm:text-base font-black text-white tracking-wide">
                    Catálogo Studio (Sincronización Verificada)
                  </h3>
                  <p class="text-[11px] text-slate-400">Letras iluminadas palabra por palabra a 60 FPS y audio oficial calibrado.</p>
                </div>
              </div>
              <span class="text-[10px] font-mono font-bold text-cyan-300 bg-cyan-950/80 border border-cyan-500/40 px-2.5 py-1 rounded-full">
                ${MUSIC_SESSION_TRACKS.length} Pistas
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
    ensureCatalogFilterBar();

    target.style.setProperty('display', 'grid', 'important');
    target.classList.remove('hidden');
    if (containerSec) {
      containerSec.style.setProperty('display', 'block', 'important');
      containerSec.classList.remove('hidden');
    }

    const lower = (filter || '').toLowerCase().trim();
    const tracksToRender = MUSIC_SESSION_TRACKS.filter(t => {
      const matchesText = !lower ||
        t.title.toLowerCase().includes(lower) ||
        t.artist.toLowerCase().includes(lower) ||
        (t.genre && t.genre.toLowerCase().includes(lower));
      if (!matchesText) return false;
      if (activeCatalogFilter === 'all') return true;
      if (['A2', 'B1', 'B2'].includes(activeCatalogFilter)) return t.level === activeCatalogFilter;
      return t.category === activeCatalogFilter;
    });

    if (tracksToRender.length === 0) {
      target.innerHTML = `
        <div class="col-span-full py-10 px-4 text-center space-y-2.5 text-slate-300 text-xs bg-slate-900/70 border border-slate-800 rounded-2xl">
          <div class="text-3xl">🎧</div>
          <p class="text-sm font-bold text-white">No hay canciones con este filtro</p>
          <p class="text-xs text-slate-400">Prueba con otro nivel o vuelve a mostrar todo el catálogo verificado.</p>
          <button type="button" onclick="if(typeof window.karaokeFilterCatalog==='function') window.karaokeFilterCatalog('all'); if(typeof window.clearMusicSearchInput==='function') window.clearMusicSearchInput();"
            class="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs transition cursor-pointer">
            Ver todas las pistas
          </button>
        </div>
      `;
      return;
    }

    target.innerHTML = tracksToRender.map((track) => {
      const origIdx = MUSIC_SESSION_TRACKS.findIndex(t => t.id === track.id);
      const badgeClass = track.levelBadgeClass || 'kpro-badge-b1';
      const levelLabel = track.level || 'B1';

      return `
        <div class="karaoke-song-card group flex flex-col justify-between" onclick="selectMusicTrack(${origIdx})">
          <div>
            <div class="kpro-thumb-wrap">
              <img src="https://img.youtube.com/vi/${track.youtubeId}/mqdefault.jpg"
                   alt="${escapeMusicHtml(track.title)}"
                   loading="lazy"
                   onerror="this.onerror=null; this.src='https://img.youtube.com/vi/${track.youtubeId}/default.jpg';" />
              <div class="kpro-thumb-scrim"></div>
              <span class="kpro-badge ${badgeClass}">${levelLabel}</span>
              <span class="kpro-dur-pill">${track.duration}</span>
              <div class="kpro-play-fab" aria-label="Reproducir ${escapeMusicHtml(track.title)}">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M8 5.14v14l11-7-11-7z"/></svg>
              </div>
            </div>
            <h4 class="text-sm font-extrabold text-white truncate" title="${escapeMusicHtml(track.title)}">${escapeMusicHtml(track.title)}</h4>
            <p class="text-xs text-cyan-400 font-bold truncate mt-0.5">${escapeMusicHtml(track.artist)}</p>
          </div>
          <div class="kpro-card-meta-row pt-2 mt-2 border-t border-slate-800/70">
            <span class="truncate">${escapeMusicHtml(track.genre || 'Hit')}</span>
            <span class="kpro-sync-verified shrink-0">Sync 60fps</span>
          </div>
        </div>
      `;
    }).join('');
  }
  window.renderRecommendedSongsGrid = renderRecommendedSongsGrid;

  // ==========================================================================
  // 9. YOUTUBE IFRAME PLAYER API OFICIAL
  // ==========================================================================
  const _ytApiCallbacks = [];
  let _ytApiPollTimer = null;

  function _flushYtApiCallbacks() {
    isYtApiReady = true;
    if (_ytApiPollTimer) {
      clearInterval(_ytApiPollTimer);
      _ytApiPollTimer = null;
    }
    while (_ytApiCallbacks.length > 0) {
      const cb = _ytApiCallbacks.shift();
      try { if (typeof cb === 'function') cb(); } catch (_) {}
    }
  }

  function ensureYouTubeApiReady(callback) {
    if (typeof window !== 'undefined' && window.YT && typeof window.YT.Player === 'function') {
      isYtApiReady = true;
      return callback();
    }
    if (typeof callback === 'function') {
      _ytApiCallbacks.push(callback);
    }
    if (typeof document !== 'undefined' && !document.querySelector('script[src*="youtube.com/iframe_api"]')) {
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(s);
    }
    const prevReady = window.onYouTubeIframeAPIReady;
    if (!window._masterengYtApiHooked) {
      window._masterengYtApiHooked = true;
      window.onYouTubeIframeAPIReady = function() {
        if (typeof prevReady === 'function' && prevReady !== window.onYouTubeIframeAPIReady) {
          try { prevReady(); } catch (_) {}
        }
        _flushYtApiCallbacks();
      };
    }
    if (!_ytApiPollTimer) {
      let ticks = 0;
      _ytApiPollTimer = setInterval(() => {
        ticks++;
        if (typeof window !== 'undefined' && window.YT && typeof window.YT.Player === 'function') {
          _flushYtApiCallbacks();
        } else if (ticks >= 150) {
          clearInterval(_ytApiPollTimer);
          _ytApiPollTimer = null;
        }
      }, 80);
    }
  }
  window.ensureYouTubeApiReady = ensureYouTubeApiReady;

  window.loadYouTubeSong = function(videoId, lyrics, songId) {
    if (!videoId) return;
    installAuthoritativeSyncEngine();
    ensureKaraokeStudioProStyles();
    ensureProTransportDeck();

    const musicViewEl = typeof document !== 'undefined' ? document.getElementById('view-music') : null;
    const isMusicVisible = musicViewEl && !musicViewEl.classList.contains('hidden') && musicViewEl.style.display !== 'none';
    if (!isMusicVisible && !window._userInitiatedMusicPlayback) return;

    const currentLyricsArray = lyrics || activeLyricsList || [];
    const currentSongId = songId || (MUSIC_SESSION_TRACKS[currentMusicIndex] ? MUSIC_SESSION_TRACKS[currentMusicIndex].id : 'custom_song');
    const foundTrack = MUSIC_SESSION_TRACKS.find(t => t.id === currentSongId || t.youtubeId === videoId);
    const trackDurSec = foundTrack ? parseDurationToSeconds(foundTrack.duration, 210) : (window.currentTrackDurationSec || 210);

    KaraokeSyncEngine.resetClock(currentSongId, trackDurSec);
    KaraokeSyncEngine.isAudioFallback = false;
    KaraokeSyncEngine.currentTrack = foundTrack || { id: currentSongId, youtubeId: videoId };

    const searchSub = document.getElementById('music-search-subview');
    const playerSub = document.getElementById('music-player-subview');
    if (searchSub) {
      searchSub.style.setProperty('display', 'none', 'important');
      searchSub.classList.add('hidden');
    }
    if (playerSub) {
      playerSub.style.removeProperty('display');
      playerSub.classList.remove('hidden');
    }
    if (musicViewEl) musicViewEl.classList.add('kpro-player-open');

    const origVideoWrapper = document.getElementById('musicOriginalVideoWrapper');
    if (origVideoWrapper) {
      origVideoWrapper.style.setProperty('display', 'block', 'important');
      origVideoWrapper.classList.remove('hidden');
    }
    const origMetaWrapper = document.getElementById('musicOriginalMetaWrapper');
    if (origMetaWrapper) {
      origMetaWrapper.style.removeProperty('display');
      origMetaWrapper.classList.remove('hidden');
    }
    const holoStage = document.getElementById('musicHolographicStage');
    if (holoStage) {
      holoStage.style.setProperty('display', 'none', 'important');
      holoStage.classList.add('hidden');
    }

    const audioEl = document.getElementById('mastereng-audio');
    if (audioEl) {
      try {
        audioEl.pause();
        audioEl.currentTime = 0;
        audioEl.muted = true;
      } catch (_) {}
    }

    const mountEl = document.getElementById('yt-karaoke-mount');
    const applyResolvedYtDuration = (playerInstance) => {
      try {
        const realDur = (playerInstance && typeof playerInstance.getDuration === 'function') ? Number(playerInstance.getDuration()) : 0;
        if (realDur > 1) {
          KaraokeSyncEngine.durationSec = realDur;
          window.currentTrackDurationSec = realDur;
          window._currentTrackTotalDuration = realDur;
          KaraokeSyncEngine.updateSeekBarUI(KaraokeSyncEngine.getInterpolatedMediaTime());
        }
      } catch (_) {}
    };

    const flushPendingSeekIfNeeded = (playerInstance) => {
      if (!playerInstance || KaraokeSyncEngine._pendingSeekSec === null || KaraokeSyncEngine._pendingSeekSec === undefined) return;
      const target = KaraokeSyncEngine._pendingSeekSec;
      const shouldPlay = KaraokeSyncEngine._pendingAutoPlay;
      const cur = (typeof playerInstance.getCurrentTime === 'function') ? Number(playerInstance.getCurrentTime()) : 0;
      if (Math.abs(cur - target) > 2.2) {
        KaraokeSyncEngine._pendingSeekSec = null;
        KaraokeSyncEngine._pendingAutoPlay = null;
        try {
          if (typeof playerInstance.seekTo === 'function') playerInstance.seekTo(target, true);
          const ifr = (typeof playerInstance.getIframe === 'function') ? playerInstance.getIframe() : document.querySelector('#musicOriginalVideoWrapper iframe');
          if (ifr && ifr.contentWindow) {
            ifr.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'seekTo', args: [target, true] }), '*');
          }
          if (shouldPlay && typeof playerInstance.playVideo === 'function') {
            if (typeof playerInstance.unMute === 'function') playerInstance.unMute();
            if (typeof playerInstance.setVolume === 'function') playerInstance.setVolume(100);
            playerInstance.playVideo();
          }
        } catch (_) {}
      } else {
        KaraokeSyncEngine._pendingSeekSec = null;
        KaraokeSyncEngine._pendingAutoPlay = null;
      }
    };

    let existingConnectedIfr = null;
    if (window.activeYtPlayer && typeof window.activeYtPlayer.getIframe === 'function') {
      try { existingConnectedIfr = window.activeYtPlayer.getIframe(); } catch (_) {}
    }
    const canReusePlayer = Boolean(
      window.activeYtPlayer &&
      typeof window.activeYtPlayer.loadVideoById === 'function' &&
      existingConnectedIfr &&
      existingConnectedIfr.isConnected &&
      origVideoWrapper &&
      origVideoWrapper.contains(existingConnectedIfr)
    );

    if (canReusePlayer) {
      try {
        KaraokeSyncEngine._ytReady = true;
        window.ytPlayer = window.activeYtPlayer;
        window.activeYtPlayer.loadVideoById({ videoId: videoId, startSeconds: 0 });
        window.activeYtPlayer.unMute();
        window.activeYtPlayer.setVolume(100);
        window.activeYtPlayer.playVideo();
        YouTubeBridge.attach(existingConnectedIfr);
        applyResolvedYtDuration(window.activeYtPlayer);
        KaraokeSyncEngine.bindPlayer(window.activeYtPlayer, currentLyricsArray, currentSongId);
        return;
      } catch (_) {
        try { window.activeYtPlayer.destroy(); } catch (__) {}
        window.activeYtPlayer = null;
        window.ytPlayer = null;
      }
    } else if (window.activeYtPlayer && typeof window.activeYtPlayer.destroy === 'function') {
      try { window.activeYtPlayer.destroy(); } catch (_) {}
      window.activeYtPlayer = null;
      window.ytPlayer = null;
    }

    KaraokeSyncEngine.start(null, currentLyricsArray, currentSongId);

    ensureYouTubeApiReady(() => {
      if (origVideoWrapper) {
        origVideoWrapper.innerHTML = '<div id="yt-karaoke-mount" class="w-full h-full"></div><audio id="mastereng-audio" preload="none" class="hidden" style="display:none;"></audio>';
      }

      try {
        const originStr = (typeof window !== 'undefined' && window.location && /^https?:/i.test(window.location.origin || '')) ? window.location.origin : '';
        const playerVars = {
          autoplay: 1,
          playsinline: 1,
          controls: 1,
          rel: 0,
          modestbranding: 1,
          enablejsapi: 1
        };
        if (originStr) playerVars.origin = originStr;

        const createdPlayer = new YT.Player('yt-karaoke-mount', {
          videoId: videoId,
          width: '100%',
          height: '100%',
          playerVars: playerVars,
          events: {
            onReady: (e) => {
              KaraokeSyncEngine._ytReady = true;
              window.ytPlayer = e.target;
              window.activeYtPlayer = e.target;
              window.ytMusicPlayer = e.target;
              ytMusicPlayer = e.target;
              window._holoYtPlayer = e.target;
              window.player = e.target;
              try {
                e.target.unMute();
                e.target.setVolume(100);
                applyResolvedYtDuration(e.target);
                const ifr = (typeof e.target.getIframe === 'function') ? e.target.getIframe() : document.querySelector('#musicOriginalVideoWrapper iframe');
                YouTubeBridge.attach(ifr);
                if (KaraokeSyncEngine._pendingSeekSec !== null) {
                  flushPendingSeekIfNeeded(e.target);
                } else {
                  e.target.playVideo();
                }
              } catch (_) {}
              KaraokeSyncEngine.bindPlayer(e.target, currentLyricsArray, currentSongId);
            },
            onStateChange: (e) => {
              const p = (e && e.target) ? e.target : window.ytPlayer;
              applyResolvedYtDuration(p);
              if (e && (e.data === 1 || e.data === 5) && KaraokeSyncEngine._pendingSeekSec !== null) {
                flushPendingSeekIfNeeded(p);
              }
              KaraokeSyncEngine.onPlayerStateChange(e.data);
            },
            onError: (e) => {
              activateMusicAudioFallback(currentLyricsArray, currentSongId, trackDurSec, e && e.data);
              if (typeof window.handleHoloPlayerError === 'function') {
                window.handleHoloPlayerError(e.data);
              }
            }
          }
        });
        window.ytPlayer = createdPlayer;
        window.activeYtPlayer = createdPlayer;
        window.ytMusicPlayer = createdPlayer;
        ytMusicPlayer = createdPlayer;
        window._holoYtPlayer = createdPlayer;
        window.player = createdPlayer;
      } catch (_) {
        if (origVideoWrapper) {
          const safeOrigin = (window.location && /^https?:/i.test(window.location.origin || '')) ? `&origin=${encodeURIComponent(window.location.origin)}` : '';
          origVideoWrapper.innerHTML = `<iframe id="yt-karaoke-mount" class="w-full h-full border-0" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen src="https://www.youtube.com/embed/${videoId}?enablejsapi=1&playsinline=1&autoplay=1&rel=0${safeOrigin}"></iframe><audio id="mastereng-audio" preload="none" class="hidden" style="display:none;"></audio>`;
          const fallbackIfr = document.getElementById('yt-karaoke-mount');
          if (fallbackIfr) {
            fallbackIfr.addEventListener('load', () => YouTubeBridge.attach(fallbackIfr));
            YouTubeBridge.attach(fallbackIfr);
          }
          KaraokeSyncEngine.start(null, currentLyricsArray, currentSongId);
        }
      }
    });
  };

  function activateMusicAudioFallback(lyricsList, songId, durationSec, errorCode) {
    const audioEl = document.getElementById('mastereng-audio');
    const previewUrl = window._currentPlayingPreviewUrl || (KaraokeSyncEngine.currentTrack && KaraokeSyncEngine.currentTrack.previewUrl) || '';
    KaraokeSyncEngine.isAudioFallback = Boolean(audioEl && previewUrl);
    if (audioEl && previewUrl) {
      try {
        if (audioEl.src !== previewUrl) audioEl.src = previewUrl;
        audioEl.muted = false;
        audioEl.volume = 1;
        const p = audioEl.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
        KaraokeSyncEngine.start(audioEl, lyricsList || activeLyricsList, songId);
        if (typeof showFloatingToast === 'function') {
          showFloatingToast('Video bloqueado en este origen; usando audio de respaldo sincronizado', '🎧');
        }
        return;
      } catch (_) {}
    }
    if (typeof showFloatingToast === 'function' && errorCode) {
      showFloatingToast('Sincronizando letras en modo estudio local', '🎼');
    }
    KaraokeSyncEngine.start(null, lyricsList || activeLyricsList, songId);
  }

  window.onYouTubeIframeAPIReady = function() {
    _flushYtApiCallbacks();
  };

  function onYouTubePlayerReady(event) {
    try {
      if (event && event.target) {
        event.target.unMute();
        event.target.setVolume(100);
        if (window._isHoloStagePlaying || window._userInitiatedMusicPlayback) {
          event.target.playVideo();
        } else if (typeof event.target.pauseVideo === 'function') {
          event.target.pauseVideo();
        }
      }
    } catch (_) {}
    if (typeof window.logAudioDiagnosticStatus === 'function') {
      window.logAudioDiagnosticStatus('YouTube', 'Ready', 100);
    }
  }

  // ==========================================================================
  // 10. RELOJ MAESTRO DE COMPATIBILIDAD (ytMasterState)
  // ==========================================================================
  const ytMasterState = {
    playerState: -1,
    currentTime: 0,
    duration: 0,
    lastReportedTime: 0,
    lastReportedTimestamp: nowPerfMs(),
    isPlaying: false
  };
  window.ytMasterState = ytMasterState;

  function pingYouTubeIframeListening() {
    const ifr = document.querySelector('#musicOriginalVideoWrapper iframe') || document.getElementById('musicYouTubeIframe') || document.getElementById('yt-karaoke-mount');
    if (ifr && ifr.contentWindow) {
      try {
        ifr.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*');
      } catch (_) {}
    }
  }
  window.pingYouTubeIframeListening = pingYouTubeIframeListening;

  function handlePlayerStateChange(state) {
    const isPlaying = state === 1;
    ytMasterState.playerState = state;
    ytMasterState.isPlaying = isPlaying;

    if (isPlaying) {
      ytMasterState.lastReportedTimestamp = nowPerfMs();
      const audioEl = document.getElementById('mastereng-audio') || document.getElementById('karaokeAudioSync');
      if (audioEl) {
        try {
          audioEl.pause();
          audioEl.currentTime = 0;
          audioEl.muted = true;
        } catch (_) {}
      }
      isKaraokeSyncRunning = true;
    } else if (state === 2 || state === 0) {
      ytMasterState.isPlaying = false;
      isKaraokeSyncRunning = false;
    }
  }

  function getMasterPlaybackTime() {
    return KaraokeSyncEngine.getInterpolatedMediaTime();
  }
  window.getMasterPlaybackTime = getMasterPlaybackTime;

  // ==========================================================================
  // 11. BUSCADOR INTELIGENTE CON DEBOUNCE 300MS Y API REAL
  // ==========================================================================
  function clearMusicSearchInput() {
    const input = document.getElementById('musicSearchInput');
    const clearBtn = document.getElementById('musicSearchClearBtn');
    const suggestionsEl = document.getElementById('musicSearchSuggestions');
    const resultsGrid = document.getElementById('musicResultsGrid');
    const trendingSection = document.getElementById('musicTrendingSection');
    const trendingCarousel = document.getElementById('trending-tracks-carousel');

    if (input) {
      input.value = '';
      try { input.focus(); } catch (_) {}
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
    renderRecommendedSongsGrid('');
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
      renderRecommendedSongsGrid('');
      if (musicSearchDebounceTimer) {
        clearTimeout(musicSearchDebounceTimer);
        musicSearchDebounceTimer = null;
      }
      return;
    }

    renderMusicTracksList(raw.toLowerCase());
    renderRecommendedSongsGrid(raw.toLowerCase());

    const detectedYtId = extractYouTubeId(raw);
    if (detectedYtId) {
      if (musicSearchDebounceTimer) {
        clearTimeout(musicSearchDebounceTimer);
        musicSearchDebounceTimer = null;
      }
      renderDirectYouTubePreview(detectedYtId);
      return;
    }

    if (musicSearchDebounceTimer) clearTimeout(musicSearchDebounceTimer);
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
        console.warn('[MUSIC] Error en consulta remota:', err);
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

    suggestionsEl.innerHTML = results.slice(0, 10).map(item => {
      const safeTitle = escapeMusicHtml(item.title);
      const safeArtist = escapeMusicHtml(item.artist);
      const thumb = item.thumbnail || `https://img.youtube.com/vi/${item.id}/mqdefault.jpg`;
      const duration = item.duration || '3:30';
      const escapedId = (item.id || '').replace(/'/g, "\\'");
      const escTitle = (item.title || '').replace(/'/g, "\\'");
      const escArtist = (item.artist || '').replace(/'/g, "\\'");
      const sourceBadge = item.isRemote
        ? '<span class="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[9px] font-bold border border-cyan-500/30">🌐 YouTube</span>'
        : '<span class="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-bold border border-emerald-500/30">✓ Sync PRO</span>';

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
              <span>▶</span>
              <span class="hidden sm:inline">Reproducir</span>
            </button>
            <button onclick="practiceVocabularyFromMusic('${escapedId}', '${escTitle}', '${escArtist}', '${duration}')"
              class="px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 text-[10px] font-bold border border-indigo-400/30 transition active:scale-95 cursor-pointer flex items-center gap-1">
              <span>📖</span>
              <span class="hidden sm:inline">Vocabulario</span>
            </button>
          </div>
        </div>
      `;
    }).join('');
    suggestionsEl.classList.remove('hidden');
  }

  async function practiceVocabularyFromMusic(ytId, title, artist, duration) {
    await selectMusicSearchResultItem(ytId, title, artist, duration);
    const lyricsEl = document.getElementById('karaoke-lyrics-viewport') || document.getElementById('musicLyricsContainer');
    if (lyricsEl) lyricsEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (typeof showFloatingToast === 'function') showFloatingToast(`Practicando vocabulario interactivo de "${title}"`, '📖');
  }

  async function selectMusicSearchResultItem(ytId, title, artist, duration) {
    const suggestionsEl = document.getElementById('musicSearchSuggestions');
    if (suggestionsEl) suggestionsEl.classList.add('hidden');

    const localMatch = MUSIC_SESSION_TRACKS.find(t => t.youtubeId === ytId || t.title.toLowerCase() === (title || '').toLowerCase());
    if (localMatch) {
      const idx = MUSIC_SESSION_TRACKS.indexOf(localMatch);
      selectMusicTrack(idx);
      if (typeof showFloatingToast === 'function') showFloatingToast(`Reproduciendo "${localMatch.title}"`, '🎵');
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
      if (typeof showFloatingToast === 'function') showFloatingToast(`Reproduciendo "${matchedTrack.title}"`, '🎵');
      return;
    }

    await loadCustomYouTubeTrack(ytId, 'Canción de YouTube Personalizada', 'Artista en Vivo');
    if (typeof showFloatingToast === 'function') showFloatingToast('Video de YouTube enlazado correctamente', '▶️');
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
      if (typeof showFloatingToast === 'function') showFloatingToast(`Reproduciendo "${MUSIC_SESSION_TRACKS[matchIdx].title}"`, '🎵');
    } else {
      executeMusicSearch(val);
    }
  }

  async function loadCustomYouTubeTrack(ytId, title = 'Video', artist = 'Artista', duration = '3:30') {
    installAuthoritativeSyncEngine();
    window._userInitiatedMusicPlayback = true;
    if (typeof window.openMusicPlayerStage === 'function') window.openMusicPlayerStage();
    stopMusicKaraokeSync();

    const durSec = parseDurationToSeconds(duration, 210);
    KaraokeSyncEngine.resetClock('yt_' + ytId, durSec);

    const titleEl = document.getElementById('activeMusicTitle');
    const artistEl = document.getElementById('activeMusicArtist');
    if (titleEl) titleEl.textContent = title;
    if (artistEl) artistEl.textContent = artist;

    let lyrics = null;
    try {
      const lyricsUrl = `http://localhost:3000/api/music/lyrics?id=${encodeURIComponent(ytId)}&title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`;
      const res = await fetch(lyricsUrl);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) lyrics = data;
      }
    } catch (_) {}

    if ((!lyrics || lyrics.length === 0) && typeof window.fetchLrclibSyncedLyrics === 'function') {
      try {
        const lrcRes = await window.fetchLrclibSyncedLyrics(artist, title, durSec);
        if (lrcRes && Array.isArray(lrcRes.lyrics) && lrcRes.lyrics.length > 0) {
          lyrics = lrcRes.lyrics;
        }
      } catch (_) {}
    }

    if (!lyrics || lyrics.length === 0) {
      lyrics = [
        { time: 5, text: `Listen carefully to the melody of ${title}`, es: `Escucha atentamente la melodía de ${title}` },
        { time: 18, text: `Feel the rhythm and musical emotion by ${artist}`, es: `Siente el ritmo y la emoción musical de ${artist}` },
        { time: 32, text: "Touch any word in the lyrics to inspect its phonetic pronunciation", es: "Toca cualquier palabra de la letra para ver su pronunciación fonética" },
        { time: 50, text: "Sing along with the music to master spoken English fluency", es: "Canta con la música para dominar la fluidez en inglés hablado" },
        { time: 75, text: "Every stanza boosts your listening comprehension and TOEFL vocabulary", es: "Cada estrofa potencia tu comprensión auditiva y vocabulario TOEFL" },
        { time: 105, text: "Keep practicing daily with your favorite English songs and melodies", es: "Sigue practicando a diario con tus canciones y melodías favoritas en inglés" }
      ];
    }

    const norm = KaraokeSyncEngine.normalizeLyricsArray(lyrics);
    activeLyricsList = norm;
    window.activeLyricsList = norm;
    renderLyricsFromList(norm);
    window.loadYouTubeSong(ytId, norm, 'yt_' + ytId);
    if (typeof showFloatingToast === 'function') showFloatingToast(`Cargado: "${title}"`, '🎵');
  }

  window.loadSongToKaraoke = async function(trackName, artistName, previewUrl, artworkUrl, durationSec) {
    installAuthoritativeSyncEngine();
    window._userInitiatedMusicPlayback = true;
    if (typeof window.openMusicPlayerStage === 'function') window.openMusicPlayerStage();

    const titleEl = document.getElementById('activeMusicTitle');
    const artistEl = document.getElementById('activeMusicArtist');
    if (titleEl) titleEl.textContent = trackName;
    if (artistEl) artistEl.textContent = artistName;

    window._currentPlayingPreviewUrl = previewUrl || '';

    const matchIdx = MUSIC_SESSION_TRACKS.findIndex(t =>
      t.title.toLowerCase() === (trackName || '').toLowerCase() ||
      ((trackName || '').toLowerCase().includes(t.title.toLowerCase()) && (artistName || '').toLowerCase().includes(t.artist.toLowerCase()))
    );
    if (matchIdx !== -1) {
      selectMusicTrack(matchIdx);
      return;
    }

    let youtubeVideoId = null;
    if (typeof window.resolveYouTubeVideoId === 'function') {
      try {
        youtubeVideoId = await window.resolveYouTubeVideoId(artistName, trackName);
      } catch (_) {}
    }
    const videoId = youtubeVideoId || 'xwtdhWltSIg';
    const durSec = durationSec || 210;
    const songId = (artistName + '_' + trackName).toLowerCase().replace(/[^a-z0-9_]/g, '_');

    KaraokeSyncEngine._customTrackMeta = { songId, artistName, trackName, initialDurSec: durSec };
    KaraokeSyncEngine.onDynamicDurationResolved = async (resolvedDur) => {
      const meta = KaraokeSyncEngine._customTrackMeta;
      if (!meta || meta.songId !== KaraokeSyncEngine.currentSongId || KaraokeSyncEngine._refinedLrcForVideo) return;
      if (Math.abs(resolvedDur - meta.initialDurSec) <= 8) return;
      KaraokeSyncEngine._refinedLrcForVideo = true;
      try {
        const refined = await fetchLrclibSyncedLyrics(meta.artistName, meta.trackName, resolvedDur, resolvedDur);
        if (refined && refined.isLrc && Array.isArray(refined.lyrics) && refined.lyrics.length > 0 && meta.songId === KaraokeSyncEngine.currentSongId) {
          let nextLyrics = refined.lyrics;
          if (typeof window.translateEnglishVerseToSpanishStudy === 'function') {
            nextLyrics = nextLyrics.map(item => (item && !(item.es || item.textEs))
              ? Object.assign({}, item, { es: window.translateEnglishVerseToSpanishStudy(item.text || '') })
              : item);
          }
          const normRefined = KaraokeSyncEngine.normalizeLyricsArray(nextLyrics);
          activeLyricsList = normRefined;
          window.activeLyricsList = normRefined;
          renderLyricsFromList(normRefined);
          KaraokeSyncEngine.lyricsData = normRefined;
          KaraokeSyncEngine.stanzas = normRefined;
          KaraokeSyncEngine.lyrics = normRefined;
          KaraokeSyncEngine.buildWordWeightsCache(normRefined);
          KaraokeSyncEngine.lyricNodes = Array.from((document.getElementById('karaoke-lyrics-container') || document.body).querySelectorAll('.karaoke-lyric-row'));
          KaraokeSyncEngine.syncFromSnapshot(true);
        }
      } catch (_) {}
    };

    let lyrics = null;
    if (typeof window.fetchLrclibSyncedLyrics === 'function') {
      try {
        const lrcRes = await window.fetchLrclibSyncedLyrics(artistName, trackName, durSec);
        if (lrcRes && Array.isArray(lrcRes.lyrics) && lrcRes.lyrics.length > 0) {
          lyrics = lrcRes.lyrics;
        }
      } catch (_) {}
    }

    if (!lyrics || lyrics.length === 0) {
      lyrics = [
        { time: 5, text: `Listen carefully to the melody of ${trackName}`, es: `Escucha atentamente la melodía de ${trackName}` },
        { time: 18, text: `Feel the rhythm and musical emotion by ${artistName}`, es: `Siente el ritmo y la emoción musical de ${artistName}` },
        { time: 32, text: "Touch any word in the lyrics to inspect its phonetic pronunciation", es: "Toca cualquier palabra de la letra para ver su pronunciación fonética" },
        { time: 50, text: "Sing along with the music to master spoken English fluency", es: "Canta con la música para dominar la fluidez en inglés hablado" }
      ];
    }

    if (typeof window.translateEnglishVerseToSpanishStudy === 'function') {
      lyrics = lyrics.map((item) => {
        if (item && !(item.es || item.textEs)) {
          return Object.assign({}, item, { es: window.translateEnglishVerseToSpanishStudy(item.text || '') });
        }
        return item;
      });
    }

    const norm = KaraokeSyncEngine.normalizeLyricsArray(lyrics);
    activeLyricsList = norm;
    window.activeLyricsList = norm;
    renderLyricsFromList(norm);

    window.loadYouTubeSong(videoId, norm, songId);
    if (typeof showFloatingToast === 'function') showFloatingToast(`Reproduciendo "${trackName}"`, '🎵');
  };

  // ==========================================================================
  // 12. NAVEGACIÓN ENTRE CATÁLOGO Y REPRODUCTOR
  // ==========================================================================
  function returnToMusicSearch(stopMedia = true, opts = {}) {
    window._userInitiatedMusicPlayback = false;
    KaraokeSyncEngine._pendingSeekSec = null;
    KaraokeSyncEngine._pendingAutoPlay = null;
    if (window.YouTubeBridge && typeof window.YouTubeBridge.detach === 'function') {
      try { window.YouTubeBridge.detach(); } catch (_) {}
    }
    if (typeof KaraokeSyncEngine._dispatchYtCommand === 'function') {
      KaraokeSyncEngine._dispatchYtCommand('pauseVideo', []);
    }
    if (window.activeYtPlayer && typeof window.activeYtPlayer.pauseVideo === 'function') {
      try { window.activeYtPlayer.pauseVideo(); } catch (_) {}
    }
    if (window.activeYtPlayer && typeof window.activeYtPlayer.stopVideo === 'function') {
      try { window.activeYtPlayer.stopVideo(); } catch (_) {}
    }
    KaraokeSyncEngine.stop();
    if (stopMedia && typeof window.stopAllAudioAndTimers === 'function') {
      try { window.stopAllAudioAndTimers(); } catch (_) {}
    }
    const audioEl = document.getElementById('mastereng-audio');
    if (audioEl) { try { audioEl.pause(); } catch (_) {} }

    const viewMusic = document.getElementById('view-music');
    const searchSub = document.getElementById('music-search-subview');
    const playerSub = document.getElementById('music-player-subview');
    const holoStage = document.getElementById('musicHolographicStage');
    const origVideoWrapper = document.getElementById('musicOriginalVideoWrapper');
    const origMetaWrapper = document.getElementById('musicOriginalMetaWrapper');

    if (viewMusic) {
      viewMusic.classList.remove('hidden', 'offline-locked', 'kpro-player-open');
      viewMusic.style.cssText = 'display: block !important; visibility: visible !important; opacity: 1 !important; pointer-events: auto !important;';
    }
    if (playerSub) {
      playerSub.classList.add('hidden');
      playerSub.style.setProperty('display', 'none', 'important');
    }
    if (holoStage) {
      holoStage.classList.add('hidden');
      holoStage.style.setProperty('display', 'none', 'important');
    }
    if (origVideoWrapper) origVideoWrapper.style.display = 'block';
    if (origMetaWrapper) origMetaWrapper.style.display = 'flex';
    if (searchSub) {
      searchSub.classList.remove('hidden', 'offline-locked');
      searchSub.style.setProperty('display', 'block', 'important');
      searchSub.style.setProperty('visibility', 'visible', 'important');
      searchSub.style.setProperty('opacity', '1', 'important');
      searchSub.style.setProperty('pointer-events', 'auto', 'important');
    }
    if ((!opts || !opts.fromPopstate) && window.MasterHistory && typeof window.MasterHistory.syncBackFromUI === 'function') {
      window.MasterHistory.syncBackFromUI('subview', 'music-player');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openMusicPortal(opts = {}) {
    installAuthoritativeSyncEngine();
    ensureKaraokeStudioProStyles();
    if (typeof window.hideAllModules === 'function') window.hideAllModules();
    if ((!opts || !opts.fromPopstate) && window.MasterHistory && typeof window.MasterHistory.pushPortal === 'function') {
      window.MasterHistory.pushPortal('view-music');
    }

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
      viewMusic.classList.remove('hidden', 'offline-locked', 'kpro-player-open');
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
    if (typeof window.scrollTo === 'function') {
      try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch (_) {}
    }
  }
  window.openMusicPortal = openMusicPortal;

  window.openMusicPlayerStage = function() {
    installAuthoritativeSyncEngine();
    ensureKaraokeStudioProStyles();
    ensureProTransportDeck();
    if (window.MasterHistory && typeof window.MasterHistory.pushSubview === 'function') {
      const sId = KaraokeSyncEngine.currentSongId || (MUSIC_SESSION_TRACKS[currentMusicIndex] ? MUSIC_SESSION_TRACKS[currentMusicIndex].id : 'song');
      window.MasterHistory.pushSubview('view-music', 'music-player', { songId: sId });
    }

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
      viewMusic.classList.add('kpro-player-open');
      viewMusic.style.cssText = 'display: block !important; visibility: visible !important; opacity: 1 !important; pointer-events: auto !important; position: relative !important; z-index: 35 !important; width: 100% !important;';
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
      playerSub.style.cssText = 'visibility: visible !important; opacity: 1 !important; pointer-events: auto !important; width: 100% !important;';
    }

    const grid = document.getElementById('musicStageColumnsGrid');
    if (grid) {
      grid.classList.remove('hidden');
      grid.style.removeProperty('display');
    }
    const leftCol = document.getElementById('musicPlayerLeftCol');
    if (leftCol) {
      leftCol.classList.remove('hidden');
      leftCol.style.removeProperty('display');
    }
    const rightCol = document.getElementById('musicLyricsRightCol');
    if (rightCol) {
      rightCol.classList.remove('hidden');
      rightCol.style.removeProperty('display');
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  function selectMusicTrack(idx) {
    installAuthoritativeSyncEngine();
    const track = MUSIC_SESSION_TRACKS[idx];
    if (!track) return;

    KaraokeSyncEngine._customTrackMeta = null;
    KaraokeSyncEngine.onDynamicDurationResolved = null;

    if (typeof window.openMusicPlayerStage === 'function') window.openMusicPlayerStage();
    window._userInitiatedMusicPlayback = true;
    window.currentSongSessionId = Date.now();

    currentMusicIndex = idx;
    currentKaraokeStanzaIndex = 0;

    stopMusicKaraokeSync();
    const durSec = parseDurationToSeconds(track.duration, 210);
    KaraokeSyncEngine.resetClock(track.id, durSec);
    KaraokeSyncEngine.loadSavedOffsetForSong(track.id, track.defaultOffset || 0.0);

    if (!window._currentPlayingPreviewUrl && Array.isArray(window.TRENDING_LEARNING_TRACKS)) {
      const trendingMatch = window.TRENDING_LEARNING_TRACKS.find(item =>
        (item.title || '').toLowerCase() === (track.title || '').toLowerCase()
      );
      if (trendingMatch && trendingMatch.previewUrl) {
        window._currentPlayingPreviewUrl = trendingMatch.previewUrl;
      }
    }

    const titleEl = document.getElementById('activeMusicTitle');
    const artistEl = document.getElementById('activeMusicArtist');
    if (titleEl) titleEl.textContent = track.title;
    if (artistEl) artistEl.textContent = `${track.artist}${track.genre ? ' • ' + track.genre : ''}`;

    const rawLyrics = (track.lyrics || []).map((item) => {
      if (item && !(item.es || item.textEs) && typeof window.translateEnglishVerseToSpanishStudy === 'function') {
        return Object.assign({}, item, { es: window.translateEnglishVerseToSpanishStudy(item.text || '') });
      }
      return item;
    });
    const normLyrics = KaraokeSyncEngine.normalizeLyricsArray(rawLyrics);
    activeLyricsList = normLyrics;
    window.activeLyricsList = normLyrics;
    renderLyricsFromList(normLyrics);
    renderMusicTracksList();
    KaraokeSyncEngine.updateSeekBarUI(0);

    if (track.youtubeId) {
      window.loadYouTubeSong(track.youtubeId, normLyrics, track.id);
    }

    if (typeof window.logAudioDiagnosticStatus === 'function') {
      window.logAudioDiagnosticStatus('YouTube', 'Playing', 100);
    }
    if (typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }
  window.selectMusicTrack = selectMusicTrack;

  // ==========================================================================
  // 13. RENDERIZADO DE LETRAS Y SCROLL INTELIGENTE
  // ==========================================================================
  function toggleGlobalLyricsTranslation() {
    isGlobalSpanishTranslationActive = !isGlobalSpanishTranslationActive;
    window.isSpanishTranslationActive = isGlobalSpanishTranslationActive;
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
        el.style.setProperty('display', 'block', 'important');
      } else {
        el.classList.add('hidden');
        el.style.setProperty('display', 'none', 'important');
      }
    });
  }

  function initLyricsScrollDetection() {
    if (typeof document === 'undefined') return;
    const vp = document.getElementById('karaoke-lyrics-viewport');
    if (!vp || vp._hasLyricsScrollListener) return;
    vp._hasLyricsScrollListener = true;

    const onUserScroll = () => {
      window._isUserScrollingLyrics = true;
      KaraokeSyncEngine.isUserTouchingLyrics = true;
      const recenterBtn = document.getElementById('kproRecenterBtn');
      if (recenterBtn && KaraokeSyncEngine.currentIndex >= 0) {
        recenterBtn.classList.add('visible');
      }
      if (_userScrollLyricsTimer) clearTimeout(_userScrollLyricsTimer);
      _userScrollLyricsTimer = setTimeout(() => {
        window._isUserScrollingLyrics = false;
        KaraokeSyncEngine.isUserTouchingLyrics = false;
        if (recenterBtn) recenterBtn.classList.remove('visible');
      }, 4000);
    };

    vp.addEventListener('wheel', onUserScroll, { passive: true });
    vp.addEventListener('touchstart', onUserScroll, { passive: true });
    vp.addEventListener('touchmove', onUserScroll, { passive: true });
  }

  function renderLyricsFromList(lyrics) {
    ensureKaraokeStudioProStyles();
    ensureProTransportDeck();
    const norm = KaraokeSyncEngine.normalizeLyricsArray(lyrics);
    activeLyricsList = norm;
    window.activeLyricsList = norm;

    if (typeof window.translateAllStanzasToSpanish === 'function') {
      try { window.translateAllStanzasToSpanish(norm); } catch (_) {}
    }

    lastActiveStanzaIndex = -1;
    lastActiveWordIndex = -1;
    window._lastActiveStanzaIndex = -1;
    window._lastActiveWordIndex = -1;
    initLyricsScrollDetection();

    const container = document.getElementById('karaoke-lyrics-container') || document.getElementById('karaoke-lyrics-viewport') || document.getElementById('musicLyricsContainer');
    if (!container || !norm) return;

    const vp = document.getElementById('karaoke-lyrics-viewport');
    if (vp) vp.scrollTop = 0;

    ensureKaraokeOffsetControls();
    const showEs = Boolean(typeof window !== 'undefined' && typeof window.isGlobalSpanishTranslationActive !== 'undefined'
      ? window.isGlobalSpanishTranslationActive
      : isGlobalSpanishTranslationActive);

    container.innerHTML = norm.map((stanza, lIdx) => {
      const lineTime = stanza.time || 0;
      const verses = Array.isArray(stanza.lines) && stanza.lines.length > 0
        ? stanza.lines
        : (stanza.text || '').split(/\r?\n/).map(v => v.trim()).filter(Boolean);

      let wordStanzaCounter = 0;
      const renderedVerses = (verses.length > 0 ? verses : [stanza.text || '']).map((verseStr) => {
        const rawWords = verseStr.split(/\s+/).filter(Boolean);
        const renderedWords = rawWords.map((w, wPos) => {
          const cleanWord = w.toLowerCase().replace(/[^a-z']/g, '');
          const safeEscaped = escapeMusicHtml(w);
          const currentWordIdx = wordStanzaCounter++;
          const trailingSpace = wPos < rawWords.length - 1 ? ' ' : '';
          const safeWordAttr = escapeMusicHtml(cleanWord);
          return `<span class="k-word lyric-word word-inactive" data-widx="${currentWordIdx}" data-word="${safeWordAttr}" onclick="window.handleLyricWordClick(this.dataset.word, ${lIdx}, ${lineTime}, event)" title="Toca para saltar o inspeccionar fonética">${safeEscaped}</span>${trailingSpace}`;
        }).join('');
        return `<span class="lyric-verse-line block">${renderedWords}</span>`;
      }).join('');

      const esText = stanza.textEs || stanza.es || '';
      const lineTimeStr = formatTimeMMSS(lineTime);

      return `
        <div id="karaokeStanza-${lIdx}"
          class="karaoke-lyric-row karaoke-lyric-line lyric-line stanza-card lyric-inactive"
          data-sidx="${lIdx}"
          data-start="${lineTime}"
          data-end="${stanza.endTime}"
          onclick="window.handleStanzaClick(${lIdx}, ${lineTime}, event)">
          <div class="kpro-row-header">
            <span class="kpro-row-time">${lineTimeStr}</span>
            <button type="button"
                    onclick="event.stopPropagation(); window.syncKaraokeAtStanza(${lIdx}, ${lineTime})"
                    class="kpro-row-sync-btn"
                    title="Calibrar reloj exactamente en este verso">
              🎯 Sincronizar aquí
            </button>
          </div>
          <div class="lyric-en">${renderedVerses}</div>
          ${esText ? `<div class="lyric-es music-stanza-translation stanza-translation ${showEs ? '' : 'hidden'}" id="stanza-es-${lIdx}" style="display: ${showEs ? 'block' : 'none'};">${escapeMusicHtml(esText)}</div>` : ''}
        </div>
      `;
    }).join('');

    const altContainer = document.getElementById('musicLyricsContainer');
    if (altContainer && altContainer !== container) {
      altContainer.innerHTML = container.innerHTML;
    }

    KaraokeSyncEngine.lyricNodes = Array.from(container.querySelectorAll('.karaoke-lyric-row'));
    KaraokeSyncEngine.lyricsData = norm;
    KaraokeSyncEngine.stanzas = norm;
    KaraokeSyncEngine.lyrics = norm;
    KaraokeSyncEngine.buildWordWeightsCache(norm);
    KaraokeSyncEngine.currentIndex = -1;
    KaraokeSyncEngine.currentLyricIndex = -1;
    KaraokeSyncEngine.lastWordIdx = -1;
    KaraokeSyncEngine.updateOffsetBadgeUI();
  }

  window.applyAutoIntroOffset = function() {
    KaraokeSyncEngine.setOffset(0.0, KaraokeSyncEngine.currentSongId);
  };

  window.syncKaraokeAtStanza = function(stanzaIdx, lineTime, explicitCurTime) {
    const curTime = (typeof explicitCurTime === 'number' && !isNaN(explicitCurTime))
      ? explicitCurTime
      : KaraokeSyncEngine.getInterpolatedMediaTime();
    const sId = KaraokeSyncEngine.currentSongId || 'custom_song';
    const newOffset = Math.round((lineTime - curTime) * 10) / 10;
    KaraokeSyncEngine.setExactOffset(newOffset, sId);
  };

  window.handleLyricWordClick = function(cleanWord, stanzaIdx, lineTime, event) {
    if (window._calibrateOffsetOnTap) return; // Deja propagar hacia handleStanzaClick
    if (stanzaIdx === KaraokeSyncEngine.currentIndex && cleanWord) {
      if (event) event.stopPropagation();
      inspectLyricsWord(cleanWord, event);
    }
    // En estrofas inactivas o pasadas no detenemos la propagación: handleStanzaClick salta y reproduce al instante.
  };

  window.handleStanzaClick = function(stanzaIdx, lineTime, event) {
    if (event && event.target && event.target.closest('button')) return;
    if (window._calibrateOffsetOnTap) {
      window.syncKaraokeAtStanza(stanzaIdx, lineTime);
      return;
    }
    const targetTime = Math.max(0, Number(lineTime) - (KaraokeSyncEngine.offsetSec || 0));
    window._isUserScrollingLyrics = false;
    KaraokeSyncEngine.isUserTouchingLyrics = false;
    KaraokeSyncEngine.seekToTime(targetTime, { autoPlay: true });
    if (typeof stanzaIdx === 'number' && stanzaIdx >= 0) {
      KaraokeSyncEngine.updateActiveLine(Number(lineTime), true);
    }
  };

  window.syncStanzaHere = function(lineTime, stanzaIdx, event) {
    if (event) {
      if (typeof event.stopPropagation === 'function') event.stopPropagation();
      if (typeof event.preventDefault === 'function') event.preventDefault();
    }
    window.syncKaraokeAtStanza(stanzaIdx, lineTime);
  };

  function renderMusicLyrics(lyrics) {
    return renderLyricsFromList(lyrics);
  }

  function handleKaraokeTimeUpdate(currentTime) {
    const t = (typeof currentTime === 'number' && !isNaN(currentTime))
      ? currentTime
      : KaraokeSyncEngine.getInterpolatedMediaTime();
    KaraokeSyncEngine.syncFrame(t, false);
    KaraokeSyncEngine.updateSeekBarUI(t);
  }

  // ==========================================================================
  // 14. PAUSA / REANUDACIÓN UNIFICADA Y CONTROL ANTI-DOBLE AUDIO
  // ==========================================================================
  function syncPauseAllMusicPlayers() {
    const audioEl = document.getElementById('mastereng-audio');
    if (audioEl) {
      try { audioEl.pause(); audioEl.currentTime = 0; audioEl.muted = true; } catch (_) {}
    }
    const syncAudio = document.getElementById('karaokeAudioSync') || document.getElementById('karaokeAudioTracker');
    if (syncAudio) {
      try { syncAudio.pause(); syncAudio.currentTime = 0; syncAudio.muted = true; } catch (_) {}
    }
    if (window._holoAudioNativePlayer) {
      try { window._holoAudioNativePlayer.pause(); window._holoAudioNativePlayer.currentTime = 0; window._holoAudioNativePlayer.muted = true; } catch (_) {}
    }

    const iframes = [
      document.querySelector('#musicOriginalVideoWrapper iframe'),
      document.getElementById('musicYouTubeIframe'),
      document.getElementById('musicHoloYoutubeIframe')
    ].filter(Boolean);
    iframes.forEach(iframe => {
      if (iframe && iframe.contentWindow) {
        try { iframe.contentWindow.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*'); } catch (_) {}
      }
    });

    if (typeof KaraokeSyncEngine._dispatchYtCommand === 'function') {
      KaraokeSyncEngine._dispatchYtCommand('pauseVideo', []);
    } else {
      [window.activeYtPlayer, ytMusicPlayer, window.ytMusicPlayer, window._holoYtPlayer, window.ytPlayer].forEach(p => {
        if (p && typeof p.pauseVideo === 'function') {
          try { p.pauseVideo(); } catch (_) {}
        }
      });
    }

    ytMasterState.isPlaying = false;
    ytMasterState.playerState = 2;
    KaraokeSyncEngine.isPlaying = false;
    KaraokeSyncEngine.playerState = 2;
    KaraokeSyncEngine._lastSyncedState = 2;
    KaraokeSyncEngine.updateTransportPlayPauseUI(false);
    KaraokeSyncEngine.updateLiveSyncBadge(KaraokeSyncEngine.anchorMediaTime, false, 2);
    stopMusicKaraokeSync(false);
  }
  window.syncPauseAllMusicPlayers = syncPauseAllMusicPlayers;

  function seekToStanza(seconds, stanzaIdx = null) {
    const lineTime = parseFloat(seconds) || 0;
    let sIdx = (stanzaIdx !== null && stanzaIdx !== undefined && stanzaIdx >= 0) ? stanzaIdx : -1;
    if (sIdx < 0 && Array.isArray(KaraokeSyncEngine.lyricsData)) {
      sIdx = KaraokeSyncEngine.lyricsData.findIndex(st => Math.abs((st.time || 0) - lineTime) < 0.25);
    }
    window.handleStanzaClick(sIdx >= 0 ? sIdx : 0, lineTime);
  }
  window.seekToStanza = seekToStanza;

  function seekYouTubePlayer(seconds, stanzaIdx = null) {
    seekToStanza(seconds, stanzaIdx);
  }
  window.seekYouTubePlayer = seekYouTubePlayer;

  // ==========================================================================
  // 15. LRCLIB + PARSER LRC MULTI-TIMESTAMP ([mm:ss.xx][mm:ss.xx] & [offset:])
  // ==========================================================================
  function parseLrcFallback(lrcString) {
    if (!lrcString) return [];
    const lines = lrcString.split(/\r?\n/);
    const result = [];
    let headerOffsetSec = 0;

    const offsetMatch = lrcString.match(/\[offset:\s*([+-]?\d+)\]/i);
    if (offsetMatch) {
      headerOffsetSec = parseInt(offsetMatch[1], 10) / 1000;
    }

    const timeTagRegex = /\[(\d{1,2}):(\d{2}(?:\.\d+)?)\]/g;

    for (const rawLine of lines) {
      const timestamps = [];
      let m;
      timeTagRegex.lastIndex = 0;
      while ((m = timeTagRegex.exec(rawLine)) !== null) {
        const mins = parseInt(m[1], 10);
        const secs = parseFloat(m[2]);
        const exactTime = Math.max(0, Math.round((mins * 60 + secs - headerOffsetSec) * 100) / 100);
        timestamps.push(exactTime);
      }
      if (timestamps.length === 0) continue;

      const text = rawLine.replace(timeTagRegex, '').trim();
      if (!text) continue;

      for (const exactTime of timestamps) {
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

    return KaraokeSyncEngine.normalizeLyricsArray(result);
  }
  window.parseLrcToSyncedLyrics = parseLrcFallback;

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
    return KaraokeSyncEngine.normalizeLyricsArray(lines.map((line, idx) => {
      const t = Math.round((startSec + idx * step) * 10) / 10;
      return {
        time: t,
        startTime: t,
        text: line,
        lines: [line],
        words: line.split(/\s+/).filter(Boolean),
        isApproximated: !!approximate
      };
    }));
  }

  async function fetchLrclibSyncedLyrics(artist, title, totalDurationSec, ytDurationSec) {
    const rawTitle = title || '';
    const rawArtist = artist || '';
    const cleanTitle = rawTitle.replace(/\s*\([^)]*\)/g, '').replace(/\s*-\s*.*$/, '').trim() || rawTitle;
    const cleanArtist = rawArtist.replace(/\s*&.*$/, '').trim() || rawArtist;

    const isAcousticRequested = /\b(acoustic|acustico|acústica|unplugged)\b/i.test(rawTitle);
    const isLiveRequested = /\b(live|en vivo|in concert|directo)\b/i.test(rawTitle);
    const isRemixRequested = /\b(remix|mix|edit|version)\b/i.test(rawTitle);
    const isInstrumentalRequested = /\b(instrumental|karaoke|backing track)\b/i.test(rawTitle);

    let targetDuration = ytDurationSec || (ytMasterState && ytMasterState.duration > 0 ? ytMasterState.duration : 0) || totalDurationSec || 220;

    const isUnwantedVersion = (item) => {
      const text = `${item.trackName || ''} ${item.albumName || ''} ${item.artistName || ''}`;
      if (!isAcousticRequested && /\b(acoustic|acustico|acústica|unplugged)\b/i.test(text)) return true;
      if (!isLiveRequested && /\b(live|en vivo|in concert|directo)\b/i.test(text)) return true;
      if (!isRemixRequested && /\b(remix|club mix|extended mix|dub)\b/i.test(text)) return true;
      if (!isInstrumentalRequested && /\b(instrumental|karaoke|backing track|tribute)\b/i.test(text)) return true;
      return false;
    };

    try {
      const getUrl = `https://lrclib.net/api/get?artist_name=${encodeURIComponent(cleanArtist)}&track_name=${encodeURIComponent(cleanTitle)}`;
      const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      const tid = ctrl ? setTimeout(() => ctrl.abort(), 3800) : null;
      const res = await fetch(getUrl, ctrl ? { signal: ctrl.signal } : {});
      if (tid) clearTimeout(tid);

      if (res && res.ok) {
        const data = await res.json();
        const candidateDuration = data.duration || targetDuration;
        if (!isUnwantedVersion(data) && Math.abs(candidateDuration - targetDuration) <= 45) {
          if (data.syncedLyrics) {
            const parsed = parseLrcFallback(data.syncedLyrics);
            if (parsed.length > 0) return { lyrics: parsed, isLrc: true, duration: candidateDuration, videoDuration: targetDuration, autoIntroOffset: 0 };
          }
          if (data.plainLyrics) {
            const fallback = parseRawFallback(data.plainLyrics, targetDuration, true);
            if (fallback.length > 0) return { lyrics: fallback, isLrc: false, isApproximated: true, duration: candidateDuration, videoDuration: targetDuration, autoIntroOffset: 0 };
          }
        }
      }
    } catch (_) {}

    try {
      const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(cleanArtist + ' ' + cleanTitle)}`;
      const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      const tid = ctrl ? setTimeout(() => ctrl.abort(), 3800) : null;
      const res = await fetch(searchUrl, ctrl ? { signal: ctrl.signal } : {});
      if (tid) clearTimeout(tid);

      if (res && res.ok) {
        const list = await res.json();
        if (Array.isArray(list) && list.length > 0) {
          let candidates = list.filter(item => !isUnwantedVersion(item));
          if (candidates.length === 0) candidates = list;
          const syncedCandidates = candidates.filter(i => i.syncedLyrics && typeof i.syncedLyrics === 'string');
          const pool = syncedCandidates.length > 0 ? syncedCandidates : candidates;

          const bestMatch = pool.reduce((prev, curr) => {
            const artistLow = cleanArtist.toLowerCase();
            const prevArtistOk = (prev.artistName || '').toLowerCase().includes(artistLow) || artistLow.includes((prev.artistName || '').toLowerCase());
            const currArtistOk = (curr.artistName || '').toLowerCase().includes(artistLow) || artistLow.includes((curr.artistName || '').toLowerCase());
            const prevPenalty = prevArtistOk ? 0 : 40;
            const currPenalty = currArtistOk ? 0 : 40;
            const prevDiff = Math.abs((prev.duration || 0) - targetDuration) + prevPenalty;
            const currDiff = Math.abs((curr.duration || 0) - targetDuration) + currPenalty;
            return currDiff < prevDiff ? curr : prev;
          }, pool[0]);

          if (bestMatch && bestMatch.syncedLyrics) {
            const parsed = parseLrcFallback(bestMatch.syncedLyrics);
            if (parsed.length > 0) return { lyrics: parsed, isLrc: true, duration: bestMatch.duration || targetDuration, videoDuration: targetDuration, autoIntroOffset: 0 };
          }
          if (bestMatch && bestMatch.plainLyrics) {
            const fallback = parseRawFallback(bestMatch.plainLyrics, targetDuration, true);
            if (fallback.length > 0) return { lyrics: fallback, isLrc: false, isApproximated: true, duration: bestMatch.duration || targetDuration, videoDuration: targetDuration, autoIntroOffset: 0 };
          }
        }
      }
    } catch (_) {}

    try {
      const ovhUrl = `https://api.lyrics.ovh/v1/${encodeURIComponent(cleanArtist)}/${encodeURIComponent(cleanTitle)}`;
      const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      const tid = ctrl ? setTimeout(() => ctrl.abort(), 3000) : null;
      const res = await fetch(ovhUrl, ctrl ? { signal: ctrl.signal } : {});
      if (tid) clearTimeout(tid);
      if (res && res.ok) {
        const data = await res.json();
        if (data && data.lyrics) {
          const fallback = parseRawFallback(data.lyrics, targetDuration, true);
          if (fallback.length > 0) return { lyrics: fallback, isLrc: false, isApproximated: true };
        }
      }
    } catch (_) {}

    return null;
  }
  window.fetchLrclibSyncedLyrics = fetchLrclibSyncedLyrics;

  // ==========================================================================
  // 16. CONTROLES PLAY / PAUSE / VOCABULARIO
  // ==========================================================================
  function toggleMusicKaraokeSync() {
    const currentlyPlaying = (typeof KaraokeSyncEngine.isPlayerPlaying === 'function')
      ? KaraokeSyncEngine.isPlayerPlaying()
      : (KaraokeSyncEngine.isPlaying || isKaraokeSyncRunning);
    if (currentlyPlaying) {
      pauseYouTubePlayer();
      if (typeof showFloatingToast === 'function') showFloatingToast('Reproducción en pausa', '⏸️');
    } else {
      resumeYouTubePlayer();
      if (typeof showFloatingToast === 'function') showFloatingToast('Reproduciendo sincronizado', '▶️');
    }
  }

  function startMusicKaraokeSync() {
    if (musicKaraokeInterval) {
      clearInterval(musicKaraokeInterval);
      musicKaraokeInterval = null;
    }
    const yt = KaraokeSyncEngine.getActiveYtPlayer();
    const realState = (!KaraokeSyncEngine.isAudioFallback && yt && typeof yt.getPlayerState === 'function')
      ? yt.getPlayerState()
      : (KaraokeSyncEngine.isAudioFallback ? 1 : KaraokeSyncEngine.playerState);
    const isActuallyPlaying = realState === 1;

    isKaraokeSyncRunning = isActuallyPlaying;
    ytMasterState.isPlaying = isActuallyPlaying;
    ytMasterState.playerState = typeof realState === 'number' ? realState : 3;

    KaraokeSyncEngine.ensureClockObserverRunning();
    if (isActuallyPlaying) {
      KaraokeSyncEngine.playerState = 1;
      KaraokeSyncEngine.isPlaying = true;
      KaraokeSyncEngine._lastSyncedState = 1;
      KaraokeSyncEngine.updateTransportPlayPauseUI(true);
      KaraokeSyncEngine._startRafLoop();
    } else {
      KaraokeSyncEngine.updateTransportPlayPauseUI(false);
    }
  }

  function stopMusicKaraokeSync(stopClockObserver = true) {
    isKaraokeSyncRunning = false;
    ytMasterState.isPlaying = false;
    if (ytMasterState.playerState === 1) ytMasterState.playerState = 2;
    if (stopClockObserver) {
      KaraokeSyncEngine.stop();
    } else {
      KaraokeSyncEngine.ensureClockObserverRunning();
    }
    if (musicKaraokeInterval) {
      clearInterval(musicKaraokeInterval);
      musicKaraokeInterval = null;
    }
    KaraokeSyncEngine.updateTransportPlayPauseUI(false);
  }

  function pauseYouTubePlayer() {
    syncPauseAllMusicPlayers();
  }

  function resumeYouTubePlayer() {
    closeMusicWordModal({ fromPopstate: true });
    const audioEl = document.getElementById('mastereng-audio') || document.getElementById('karaokeAudioSync');
    if (KaraokeSyncEngine.isAudioFallback && audioEl && audioEl.src) {
      try {
        audioEl.muted = false;
        audioEl.volume = 1;
        const p = audioEl.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (_) {}
      window._isHoloStagePlaying = true;
      startMusicKaraokeSync();
      return;
    }
    if (KaraokeSyncEngine._pendingSeekSec !== null) {
      KaraokeSyncEngine._pendingAutoPlay = true;
      KaraokeSyncEngine._dispatchYtCommand('seekTo', [KaraokeSyncEngine._pendingSeekSec, true]);
    }
    KaraokeSyncEngine._dispatchYtCommand('unMute', []);
    KaraokeSyncEngine._dispatchYtCommand('setVolume', [100]);
    KaraokeSyncEngine._dispatchYtCommand('playVideo', []);
    if (audioEl) {
      try { audioEl.pause(); audioEl.muted = true; } catch (_) {}
    }
    window._isHoloStagePlaying = true;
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

    if (modal) {
      modal.classList.remove('hidden');
      modal.classList.add('active');
      modal.style.setProperty('display', 'flex', 'important');
      modal.style.setProperty('visibility', 'visible', 'important');
      modal.style.setProperty('pointer-events', 'auto', 'important');
      if (window.MasterHistory && typeof window.MasterHistory.pushModal === 'function') {
        window.MasterHistory.pushModal('musicWordModal', { word: clean });
      }
    }
  }

  function speakMusicWord() {
    const termEl = document.getElementById('musicWordTerm');
    if (termEl && termEl.textContent && typeof speakText === 'function') {
      speakText(termEl.textContent, 0.9);
    }
  }

  function closeMusicWordModal(opts = {}) {
    const modal = document.getElementById('musicWordModal');
    const wasOpen = modal && !modal.classList.contains('hidden') && modal.style.display !== 'none';
    if (modal) {
      modal.classList.add('hidden');
      modal.classList.remove('active');
      modal.style.setProperty('display', 'none', 'important');
    }
    if (wasOpen && (!opts || !opts.fromPopstate) && window.MasterHistory && typeof window.MasterHistory.syncBackFromUI === 'function') {
      window.MasterHistory.syncBackFromUI('modal', 'musicWordModal');
    }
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
    if (typeof addExp === 'function') addExp(30, 'Reto superado en Music Session');
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('click', (e) => {
      const searchBox = document.getElementById('musicSearchBoxWrapper');
      const suggestionsEl = document.getElementById('musicSearchSuggestions');
      if (suggestionsEl && searchBox && !searchBox.contains(e.target)) {
        suggestionsEl.classList.add('hidden');
      }
    });
  }

  // ==========================================================================
  // 17. EXPORTACIÓN GLOBAL Y RE-ASERTIVIDAD POST-APP.JS
  // ==========================================================================
  const playMusicTrack = selectMusicTrack;
  function quickSearchMusic(term) {
    const inp = document.getElementById('musicSearchInput');
    if (inp) inp.value = term;
    if (typeof window.searchGlobalMusic === 'function') window.searchGlobalMusic(term);
  }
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
  window.__proToggleMusicKaraokeSync = toggleMusicKaraokeSync;
  window.__proSeekToStanza = seekToStanza;
  window.__proReturnToMusicSearch = returnToMusicSearch;
  window.__proLoadSongToKaraoke = window.loadSongToKaraoke;
  window.__proToggleGlobalLyricsTranslation = toggleGlobalLyricsTranslation;
  window.__proOpenMusicPlayerStage = window.openMusicPlayerStage;
  window.__proOpenMusicPortal = openMusicPortal;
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
  window.selectMusicTrackFromSuggestion = selectMusicTrackFromSuggestion;
  window.loadDirectYouTubeById = loadDirectYouTubeById;
  window.practiceVocabularyFromMusic = practiceVocabularyFromMusic;
  window.completeMusicChallenge = completeMusicChallenge;
  window.onYouTubePlayerReady = onYouTubePlayerReady;
  window.handleKaraokeTimeUpdate = handleKaraokeTimeUpdate;
  window.updateKaraokeSync = handleKaraokeTimeUpdate;
  window.lyricsOffset = 0.0;
  window.KaraokeModule = {
    open: function() { if (typeof window.navigateTo === 'function') window.navigateTo('music'); },
    close: function() { if (typeof window.stopAllAudioAndTimers === 'function') window.stopAllAudioAndTimers(); }
  };

  // Re-instalar motor autoritativo después de que app.js termine de cargarse
  // para impedir sobrescrituras heredadas o recursión infinita en seekToTime
  if (typeof document !== 'undefined') {
    const onReadyBootstrap = () => {
      installAuthoritativeSyncEngine();
      ensureKaraokeStudioProStyles();
      ensureProTransportDeck();

      const musicView = document.getElementById('view-music');
      if (musicView && typeof MutationObserver !== 'undefined' && !musicView._hasKaraokeObserver) {
        musicView._hasKaraokeObserver = true;
        const observer = new MutationObserver(() => {
          const isHidden = musicView.classList.contains('hidden') ||
            musicView.style.display === 'none' ||
            musicView.style.visibility === 'hidden';
          if (isHidden) {
            KaraokeSyncEngine.stop();
            stopMusicKaraokeSync();
          }
        });
        observer.observe(musicView, { attributes: true, attributeFilter: ['class', 'style'] });
      }
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', onReadyBootstrap);
    } else {
      setTimeout(onReadyBootstrap, 0);
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('load', installAuthoritativeSyncEngine);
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
    try { window.syncPauseAllMusicPlayers(); } catch (_) {}
  }
  if (window.ytMusicPlayer && typeof window.ytMusicPlayer.pauseVideo === 'function') {
    try { window.ytMusicPlayer.pauseVideo(); } catch (_) {}
  }
  if (typeof window.stopMusicKaraokeSync === 'function') {
    try { window.stopMusicKaraokeSync(); } catch (_) {}
  }
  if (window.karaokeInterval) { clearInterval(window.karaokeInterval); window.karaokeInterval = null; }
  if (window.karaokeRaf) { cancelAnimationFrame(window.karaokeRaf); window.karaokeRaf = null; }
  if (window._karaokePlaybackTimer) { clearInterval(window._karaokePlaybackTimer); window._karaokePlaybackTimer = null; }
  document.querySelectorAll('audio, video').forEach(media => {
    try { media.pause(); } catch (_) {}
  });
  if (window.ytPlayer && typeof window.ytPlayer.pauseVideo === 'function') {
    try { window.ytPlayer.pauseVideo(); } catch (_) {}
  }
  if (window._holoYtPlayer && typeof window._holoYtPlayer.pauseVideo === 'function') {
    try { window._holoYtPlayer.pauseVideo(); } catch (_) {}
  }
  document.querySelectorAll('iframe').forEach(ifr => {
    try {
      if (ifr.contentWindow) {
        ifr.contentWindow.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*');
      }
    } catch (_) {}
  });
};
