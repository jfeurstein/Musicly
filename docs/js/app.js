(function () {
  'use strict';

  const { createI18n } = window.MusiclyI18n;
  const { TypingEngine } = window.MusiclyTypingEngine;
  const lyricsClient = window.MusiclyLyricsClient;
  const { YouTubePlayerAdapter } = window.MusiclyPlayerAdapter;

  const STORAGE_KEY = 'musicly_preferences_v1';
  const RECENT_KEY = 'musicly_recent_songs_v1';

  const FONT_PRESETS = [
    { id: 'jetbrains', label: 'JetBrains Mono', css: "'JetBrains Mono', monospace", sample: 'Abc 123 · ¡Hola!' },
    { id: 'fira', label: 'Fira Code', css: "'Fira Code', monospace", sample: 'Abc 123 · ¡Hola!' },
    { id: 'roboto-mono', label: 'Roboto Mono', css: "'Roboto Mono', monospace", sample: 'Abc 123 · ¡Hola!' },
    { id: 'inter', label: 'Inter Sans', css: "'Inter', sans-serif", sample: 'Abc 123 · ¡Hola!' },
    { id: 'ubuntu', label: 'Ubuntu / System', css: "'Ubuntu', system-ui, sans-serif", sample: 'Abc 123 · ¡Hola!' },
    { id: 'serif', label: 'Georgia Serif', css: "Georgia, 'Times New Roman', serif", sample: 'Abc 123 · ¡Hola!' },
  ];

  const SUGGESTED_SONGS = [
    {
      title: 'The Kid LAROI, Justin Bieber - STAY',
      artist: 'Pop · English',
      url: 'https://www.youtube.com/watch?v=kTJczUoc26U',
    },
    {
      title: 'Coldplay - Viva La Vida',
      artist: 'Rock · English',
      url: 'https://www.youtube.com/watch?v=dvgZkm1xWPE',
    },
    {
      title: 'Julieta Venegas - Limón y Sal',
      artist: 'Pop · Español',
      url: 'https://www.youtube.com/watch?v=tIpzfs5tBJU',
    },
  ];

  function loadPrefs() {
    const defaults = {
      theme: 'dark',
      lang: 'es',
      fontId: 'jetbrains',
      fontSize: 30,
      playbackRate: 1,
      karaokePause: true,
      autoSkip: false,
      gapThreshold: 6,
      showNextPreview: true,
      videoHidden: false,
    };
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return { ...defaults, ...saved };
    } catch {
      return defaults;
    }
  }

  function savePrefs(prefs) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage quota errors
    }
  }

  function loadRecentSongs() {
    try {
      const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
    } catch {
      return [];
    }
  }

  function saveRecentSong(entry) {
    const list = loadRecentSongs().filter((item) => item.videoId !== entry.videoId);
    list.unshift(entry);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 6)));
    } catch {
      // Ignore storage quota errors
    }
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
    const total = Math.floor(seconds);
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function escapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Application State
  const prefs = loadPrefs();
  const i18n = createI18n(prefs.lang);
  const engine = new TypingEngine({
    karaokePauseEnabled: prefs.karaokePause,
    autoSkipEnabled: prefs.autoSkip,
    gapThresholdSec: prefs.gapThreshold,
  });

  const state = {
    song: null,
    runtimeMode: 'backend', // 'backend' | 'static'
    needsPlayerMetadataFallback: false,
    triedAlternativeIds: new Set(),
    activePlaybackVideoId: null,
    activeSource: 'none', // 'youtube' | 'lrclib' | 'none'
    selectedYtTrackId: null,
    selectedLrclibId: null,
    currentTime: 0,
    duration: 0,
    isPlaying: false,
    skipOpportunity: null,
    isComposing: false,
    activeSourceTab: 'youtube',
    lastRenderedLineIdx: -1,
    toastTimer: null,
  };

  // DOM References
  const dom = {
    mainStage: document.getElementById('mainStage'),
    headerSongTitle: document.getElementById('headerSongTitle'),
    headerSourcePill: document.getElementById('headerSourcePill'),
    headerSourceText: document.getElementById('headerSourceText'),

    emptyMascot: document.getElementById('emptyMascot'),
    emptySelectBtn: document.getElementById('emptySelectBtn'),
    playerWrapper: document.getElementById('playerWrapper'),
    visualizerStage: document.getElementById('visualizerStage'),
    visualizerBg: document.getElementById('visualizerBg'),
    visualizerCover: document.getElementById('visualizerCover'),
    visualizerEq: document.getElementById('visualizerEq'),
    visualizerBadge: document.getElementById('visualizerBadge'),
    visualizerTitle: document.getElementById('visualizerTitle'),
    visualizerArtist: document.getElementById('visualizerArtist'),
    visualizerOpenYtBtn: document.getElementById('visualizerOpenYtBtn'),
    visualizerLocalBtn: document.getElementById('visualizerLocalBtn'),
    skipFloatingBtn: document.getElementById('skipFloatingBtn'),
    skipFloatingLabel: document.getElementById('skipFloatingLabel'),
    loadingOverlay: document.getElementById('loadingOverlay'),
    embedErrorOverlay: document.getElementById('embedErrorOverlay'),
    embedErrorBody: document.getElementById('embedErrorBody'),
    embedFindAltBtn: document.getElementById('embedFindAltBtn'),
    embedLocalMediaBtn: document.getElementById('embedLocalMediaBtn'),
    embedTimerBtn: document.getElementById('embedTimerBtn'),
    embedChangeBtn: document.getElementById('embedChangeBtn'),
    localMediaFileInput: document.getElementById('localMediaFileInput'),

    statLine: document.getElementById('statLine'),
    statWpm: document.getElementById('statWpm'),
    statAccuracy: document.getElementById('statAccuracy'),
    btnPrevLine: document.getElementById('btnPrevLine'),
    btnPlayPause: document.getElementById('btnPlayPause'),
    iconPlay: document.getElementById('iconPlay'),
    iconPause: document.getElementById('iconPause'),
    btnReplayLine: document.getElementById('btnReplayLine'),
    btnNextLine: document.getElementById('btnNextLine'),
    btnQuickSource: document.getElementById('btnQuickSource'),
    btnToggleVideo: document.getElementById('btnToggleVideo'),
    progressTrack: document.getElementById('progressTrack'),
    progressFill: document.getElementById('progressFill'),
    timeDisplay: document.getElementById('timeDisplay'),

    statusBanner: document.getElementById('statusBanner'),
    lyricDisplay: document.getElementById('lyricDisplay'),
    nextLinePreview: document.getElementById('nextLinePreview'),
    typingInput: document.getElementById('typingInput'),

    dockSelectVideo: document.getElementById('dockSelectVideo'),
    dockRestart: document.getElementById('dockRestart'),
    dockSource: document.getElementById('dockSource'),
    dockSourceDot: document.getElementById('dockSourceDot'),
    dockSkip: document.getElementById('dockSkip'),
    dockTypography: document.getElementById('dockTypography'),
    dockLanguage: document.getElementById('dockLanguage'),
    dockLangBadge: document.getElementById('dockLangBadge'),
    dockTheme: document.getElementById('dockTheme'),
    iconMoon: document.getElementById('iconMoon'),
    iconSun: document.getElementById('iconSun'),
    dockSettings: document.getElementById('dockSettings'),

    toast: document.getElementById('toast'),

    urlModal: document.getElementById('urlModal'),
    urlForm: document.getElementById('urlForm'),
    youtubeUrlInput: document.getElementById('youtubeUrlInput'),
    btnPasteUrl: document.getElementById('btnPasteUrl'),
    urlErrorMsg: document.getElementById('urlErrorMsg'),
    recentSongsBlock: document.getElementById('recentSongsBlock'),
    recentSongsList: document.getElementById('recentSongsList'),
    suggestedSongsList: document.getElementById('suggestedSongsList'),

    sourceModal: document.getElementById('sourceModal'),
    tabYoutube: document.getElementById('tabYoutube'),
    tabLrclib: document.getElementById('tabLrclib'),
    tabYoutubeCount: document.getElementById('tabYoutubeCount'),
    tabLrclibCount: document.getElementById('tabLrclibCount'),
    paneYoutube: document.getElementById('paneYoutube'),
    paneLrclib: document.getElementById('paneLrclib'),
    lrclibSearchForm: document.getElementById('lrclibSearchForm'),
    lrclibSearchInput: document.getElementById('lrclibSearchInput'),
    lrclibResultsList: document.getElementById('lrclibResultsList'),
    subtitleFileInput: document.getElementById('subtitleFileInput'),
    btnImportSubFile: document.getElementById('btnImportSubFile'),

    typographyModal: document.getElementById('typographyModal'),
    fontOptionsGrid: document.getElementById('fontOptionsGrid'),
    fontSizeSlider: document.getElementById('fontSizeSlider'),
    fontSizeValue: document.getElementById('fontSizeValue'),
    btnFontSmaller: document.getElementById('btnFontSmaller'),
    btnFontLarger: document.getElementById('btnFontLarger'),
    fontPreviewBox: document.getElementById('fontPreviewBox'),

    settingsModal: document.getElementById('settingsModal'),
    speedPills: document.getElementById('speedPills'),
    toggleKaraokePause: document.getElementById('toggleKaraokePause'),
    toggleAutoSkip: document.getElementById('toggleAutoSkip'),
    gapThresholdSlider: document.getElementById('gapThresholdSlider'),
    gapThresholdVal: document.getElementById('gapThresholdVal'),
    toggleNextPreview: document.getElementById('toggleNextPreview'),

    completeModal: document.getElementById('completeModal'),
    completeSongName: document.getElementById('completeSongName'),
    summaryWpm: document.getElementById('summaryWpm'),
    summaryAccuracy: document.getElementById('summaryAccuracy'),
    summaryLines: document.getElementById('summaryLines'),
    btnCompleteAgain: document.getElementById('btnCompleteAgain'),
    btnCompleteChoose: document.getElementById('btnCompleteChoose'),
  };

  function populateVisualizerInfo(badgeText) {
    if (!state.song) return;
    const thumb =
      state.song.video.thumbnail ||
      `https://i.ytimg.com/vi/${state.song.video.videoId}/hqdefault.jpg`;
    dom.visualizerBg.src = thumb;
    dom.visualizerCover.src = thumb;
    dom.visualizerTitle.textContent = state.song.video.title || 'Musicly';
    dom.visualizerArtist.textContent = state.song.video.author || 'YouTube';
    dom.visualizerOpenYtBtn.href = `https://www.youtube.com/watch?v=${encodeURIComponent(
      state.song.video.videoId
    )}`;
    if (badgeText) {
      dom.visualizerBadge.textContent = badgeText;
    }
  }

  function activateVisualizerMode(badgeText) {
    dom.embedErrorOverlay.classList.add('hidden');
    populateVisualizerInfo(badgeText || i18n.t('timerModeActive'));
    dom.visualizerStage.classList.remove('hidden');

    const lastEnd = engine.cues.length
      ? engine.cues[engine.cues.length - 1].endTime + 4
      : state.duration || 240;
    const targetDur = Math.max(state.duration || 0, lastEnd);
    state.duration = targetDur;
    player.enableTimerOnlyMode(targetDur);
    dom.visualizerEq.classList.add('is-playing');
    dom.typingInput.focus();
  }

  /**
   * Automatically aligns the active LRCLIB track when the playing video reports a different
   * duration (e.g., 6:07 Shelter Short Film vs 3:39 Shelter Lyric/Audio upload).
   */
  function syncLyricsToVideoDuration(realDuration) {
    if (
      !state.song ||
      !(realDuration > 30) ||
      state.activeSource !== 'lrclib' ||
      engine.totalKeystrokes > 0
    ) {
      return;
    }

    const results = state.song.lrclib?.results || [];
    const currentMatch = results.find((r) => r.id === state.selectedLrclibId);
    const currentDur = currentMatch?.duration || state.song.lrclib?.bestMatch?.duration || 0;

    if (currentDur > 0 && Math.abs(currentDur - realDuration) <= 18) {
      return;
    }

    const better = lyricsClient.pickBestLrclibForDuration(results, realDuration);
    if (better && better.match.id !== state.selectedLrclibId && better.cues.length > 0) {
      state.selectedLrclibId = better.match.id;
      state.song.lrclib.bestMatch = better.match;
      state.song.lrclib.cues = better.cues;
      activateCues('lrclib', better.cues);
      renderSourceModalContent();
    }
  }

  async function tryPlayerMetadataFallback() {
    const dur = player.getDuration();
    if (dur > 0) {
      state.duration = dur;
      syncLyricsToVideoDuration(dur);
    }

    if (!state.needsPlayerMetadataFallback || !state.song) return;
    const vd = player.getVideoData();
    if (!vd || !vd.title) return;

    state.needsPlayerMetadataFallback = false;
    state.song.video.title = vd.title;
    if (vd.author) state.song.video.author = vd.author;
    if (dur > 0) state.song.video.duration = dur;
    dom.headerSongTitle.textContent = vd.title;

    saveRecentSong({
      videoId: state.song.video.videoId,
      title: vd.title,
      author: state.song.video.author,
      url: `https://www.youtube.com/watch?v=${state.song.video.videoId}`,
    });

    const lrc = await lyricsClient.searchLrclibDirect({
      title: vd.title,
      author: state.song.video.author,
      duration: dur,
    });
    state.song.lrclib = lrc;
    state.selectedLrclibId = lrc.bestMatch?.id || null;
    dom.lrclibSearchInput.value = lrc.queryUsed || vd.title;

    if (lrc.available && lrc.cues.length > 0 && state.activeSource === 'none') {
      activateCues('lrclib', lrc.cues);
      showToast(i18n.t('autoFallbackLrclib'), 3800);
    }
    renderSourceModalContent();
    updateHeaderSourcePill();
  }

  async function tryFindAndPlayEmbeddableAlternative(manualTrigger = false) {
    if (!state.song) return false;

    const currentId = state.activePlaybackVideoId || state.song.video.videoId;
    if (currentId) state.triedAlternativeIds.add(currentId);

    // Try up to 3 alternative YouTube uploads before falling back to Cover-Art Visualizer
    if (state.triedAlternativeIds.size <= 4) {
      let nextAlt = (state.song.alternatives || []).find(
        (a) => a.videoId && !state.triedAlternativeIds.has(a.videoId)
      );

      if (!nextAlt && !state.searchedAlternativesOnce) {
        state.searchedAlternativesOnce = true;
        try {
          const q = state.song.video.title || state.song.lrclib?.queryUsed || '';
          const alts = await lyricsClient.findAlternativesHybrid(
            q,
            state.duration || 0,
            Array.from(state.triedAlternativeIds)
          );
          if (Array.isArray(alts) && alts.length > 0) {
            state.song.alternatives = alts;
            nextAlt = alts.find(
              (a) => a.videoId && !state.triedAlternativeIds.has(a.videoId)
            );
          }
        } catch {
          // Ignore network errors and fall through
        }
      }

      if (nextAlt) {
        state.triedAlternativeIds.add(nextAlt.videoId);
        state.activePlaybackVideoId = nextAlt.videoId;
        dom.embedErrorOverlay.classList.add('hidden');
        dom.visualizerStage.classList.add('hidden');
        if (nextAlt.duration > 0) {
          state.duration = nextAlt.duration;
          syncLyricsToVideoDuration(nextAlt.duration);
        }
        await player.loadVideo(nextAlt.videoId, { autoplay: true });
        showToast(i18n.t('autoSwitchedAlt'), 4200);
        return true;
      }
    }

    if (manualTrigger) {
      dom.embedErrorBody.textContent = i18n.t('noAltFound');
      dom.embedErrorOverlay.classList.remove('hidden');
      return false;
    }

    // Smooth automatic fallback to Cover-Art Visualizer + Synced Karaoke Timer
    activateVisualizerMode(i18n.t('timerModeActive'));
    showToast(i18n.t('timerModeActive'), 4200);
    return false;
  }

  // YouTube Player Controller
  const player = new YouTubePlayerAdapter({
    containerId: 'ytPlayerContainer',
    onReady: () => {
      player.setPlaybackRate(prefs.playbackRate);
      tryPlayerMetadataFallback();
    },
    onStateChange: (ytState) => {
      const playing = ytState === 1 || (window.YT && ytState === window.YT.PlayerState.PLAYING);
      state.isPlaying = Boolean(playing);
      dom.visualizerEq.classList.toggle('is-playing', state.isPlaying);
      updatePlayPauseIcon();
      tryPlayerMetadataFallback();
    },
    onError: (code) => {
      // YouTube error 100 / 101 / 150 / 153 = unavailable or embedding restricted
      if (code === 100 || code === 101 || code === 150 || code === 153) {
        tryFindAndPlayEmbeddableAlternative(false);
      }
    },
    onTick: ({ currentTime, duration, isPlaying }) => {
      state.currentTime = currentTime;
      if (duration > 0 && duration !== state.duration) {
        state.duration = duration;
        syncLyricsToVideoDuration(duration);
      }
      state.isPlaying = isPlaying;

      updateProgressBar();

      const tickResult = engine.onTimeUpdate(currentTime, isPlaying);
      state.skipOpportunity = tickResult.skipOpportunity || null;

      if (tickResult.action === 'karaoke-pause') {
        player.pause();
        renderStatusBanner();
        dom.typingInput.focus();
      } else if (tickResult.action === 'advance-line') {
        dom.typingInput.value = '';
        renderTypingArea(true);
        renderStats();
      } else if (tickResult.action === 'auto-skip') {
        player.seekTo(tickResult.targetTime);
        dom.typingInput.value = '';
        renderTypingArea(true);
        renderStats();
        showToast(
          tickResult.reason === 'intro' ? i18n.t('skipIntroBtn') : i18n.t('skipGapBtn')
        );
      }

      updateSkipButton();
      renderStatusBanner();
    },
  });

  // =========================================================================
  // UI Helpers & Modals
  // =========================================================================

  function showToast(message, durationMs = 3200) {
    dom.toast.textContent = message;
    dom.toast.classList.remove('hidden');
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => {
      dom.toast.classList.add('hidden');
    }, durationMs);
  }

  function isAnyModalOpen() {
    return [
      dom.urlModal,
      dom.sourceModal,
      dom.typographyModal,
      dom.settingsModal,
      dom.completeModal,
    ].some((m) => !m.classList.contains('hidden'));
  }

  function openModal(modalEl) {
    closeAllModals();
    modalEl.classList.remove('hidden');
  }

  function closeAllModals() {
    [
      dom.urlModal,
      dom.sourceModal,
      dom.typographyModal,
      dom.settingsModal,
      dom.completeModal,
    ].forEach((m) => m.classList.add('hidden'));
  }

  // =========================================================================
  // Theme, Typography & Localization
  // =========================================================================

  function applyTheme(theme) {
    const resolved = theme === 'light' ? 'light' : 'dark';
    prefs.theme = resolved;
    document.documentElement.setAttribute('data-theme', resolved);

    if (resolved === 'dark') {
      dom.iconMoon.classList.remove('hidden');
      dom.iconSun.classList.add('hidden');
      dom.dockTheme.setAttribute('data-tooltip', i18n.t('themeLight'));
    } else {
      dom.iconMoon.classList.add('hidden');
      dom.iconSun.classList.remove('hidden');
      dom.dockTheme.setAttribute('data-tooltip', i18n.t('themeDark'));
    }
    savePrefs(prefs);
  }

  function applyTypography() {
    const preset = FONT_PRESETS.find((f) => f.id === prefs.fontId) || FONT_PRESETS[0];
    document.documentElement.style.setProperty('--font-typing', preset.css);
    document.documentElement.style.setProperty('--typing-size', `${prefs.fontSize}px`);

    dom.fontSizeSlider.value = String(prefs.fontSize);
    dom.fontSizeValue.textContent = `${prefs.fontSize}px`;
    dom.fontPreviewBox.style.fontFamily = preset.css;
    dom.fontPreviewBox.style.fontSize = `${Math.min(prefs.fontSize, 32)}px`;

    renderFontOptions();
    savePrefs(prefs);
  }

  function renderFontOptions() {
    dom.fontOptionsGrid.innerHTML = FONT_PRESETS.map((preset) => {
      const active = preset.id === prefs.fontId ? 'is-active' : '';
      return `
        <button type="button" class="font-option btn-anim ${active}" data-font-id="${preset.id}">
          <span class="font-option-name" style="font-family: ${preset.css};">${escapeHtml(preset.label)}</span>
          <span class="font-option-sample" style="font-family: ${preset.css};">${escapeHtml(preset.sample)}</span>
        </button>
      `;
    }).join('');
  }

  function applyLanguage() {
    document.documentElement.setAttribute('lang', i18n.getLang());
    dom.dockLangBadge.textContent = i18n.getLang().toUpperCase();

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      el.textContent = i18n.t(key);
    });

    // Placeholders
    dom.typingInput.placeholder = i18n.t('typeHere');
    dom.youtubeUrlInput.placeholder = i18n.t('urlPlaceholder');
    dom.lrclibSearchInput.placeholder = i18n.t('lrclibSearchPlaceholder');

    // Dock tooltips
    dom.dockSelectVideo.setAttribute('data-tooltip', i18n.t('selectVideo'));
    dom.dockRestart.setAttribute('data-tooltip', i18n.t('restartSong'));
    dom.dockSource.setAttribute('data-tooltip', i18n.t('lyricsSource'));
    dom.dockSkip.setAttribute('data-tooltip', i18n.t('skipControl'));
    dom.dockTypography.setAttribute('data-tooltip', i18n.t('typography'));
    dom.dockLanguage.setAttribute('data-tooltip', i18n.t('language'));
    dom.dockTheme.setAttribute(
      'data-tooltip',
      prefs.theme === 'dark' ? i18n.t('themeLight') : i18n.t('themeDark')
    );
    dom.dockSettings.setAttribute('data-tooltip', i18n.t('settings'));

    // Mini control titles
    dom.btnPrevLine.title = i18n.t('prevLine');
    dom.btnPlayPause.title = i18n.t('playPause');
    dom.btnReplayLine.title = i18n.t('replayLine');
    dom.btnNextLine.title = i18n.t('nextLine');
    dom.btnQuickSource.title = i18n.t('lyricsSource');
    dom.btnToggleVideo.title = i18n.t('hideVideo');

    updateHeaderSourcePill();
    renderStatusBanner();
    updateSkipButton();
    renderTypingArea(false);
    if (state.song) {
      renderSourceModalContent();
    }
  }

  function applySettingsUI() {
    engine.setOptions({
      karaokePauseEnabled: prefs.karaokePause,
      autoSkipEnabled: prefs.autoSkip,
      gapThresholdSec: prefs.gapThreshold,
    });
    player.setPlaybackRate(prefs.playbackRate);

    dom.toggleKaraokePause.checked = prefs.karaokePause;
    dom.toggleAutoSkip.checked = prefs.autoSkip;
    dom.gapThresholdSlider.value = String(prefs.gapThreshold);
    dom.gapThresholdVal.textContent = `${prefs.gapThreshold}${i18n.t('secondsUnit')}`;
    dom.toggleNextPreview.checked = prefs.showNextPreview;
    dom.dockSkip.classList.toggle('is-active', prefs.autoSkip);
    dom.mainStage.classList.toggle('video-hidden', prefs.videoHidden);
    dom.btnToggleVideo.classList.toggle('is-active', prefs.videoHidden);

    dom.speedPills.querySelectorAll('.speed-pill').forEach((btn) => {
      const rate = parseFloat(btn.getAttribute('data-speed'));
      btn.classList.toggle('is-active', rate === prefs.playbackRate);
    });

    renderNextLinePreview();
    savePrefs(prefs);
  }

  // =========================================================================
  // Rendering: Typing Stage, Progress, Stats, Skip Button
  // =========================================================================

  function updatePlayPauseIcon() {
    dom.iconPlay.classList.toggle('hidden', state.isPlaying);
    dom.iconPause.classList.toggle('hidden', !state.isPlaying);
  }

  function updateProgressBar() {
    const dur = state.duration || state.song?.video?.duration || 0;
    const pct = dur > 0 ? Math.min(100, Math.max(0, (state.currentTime / dur) * 100)) : 0;
    dom.progressFill.style.width = `${pct.toFixed(2)}%`;
    dom.progressTrack.setAttribute('aria-valuenow', String(Math.round(pct)));
    dom.timeDisplay.textContent = `${formatTime(state.currentTime)} / ${formatTime(dur)}`;
  }

  function renderStats() {
    const stats = engine.getStats();
    dom.statLine.textContent = `${stats.lineNumber}/${stats.totalLines}`;
    dom.statWpm.textContent = String(stats.wpm);
    dom.statAccuracy.textContent = `${stats.accuracy}%`;
  }

  function renderStatusBanner() {
    if (!state.song || engine.cues.length === 0) {
      dom.statusBanner.innerHTML = '';
      return;
    }

    if (engine.isKaraokePaused) {
      dom.statusBanner.innerHTML = `
        <span class="status-chip paused">
          <span class="pulse-dot"></span>
          ${escapeHtml(i18n.t('karaokePaused'))}
        </span>
      `;
      return;
    }

    if (engine.isCurrentLineCompleted() && !engine.isFinished) {
      dom.statusBanner.innerHTML = `
        <span class="status-chip completed">✓ ${escapeHtml(i18n.t('lineCompleted'))}</span>
      `;
      return;
    }

    if (state.skipOpportunity) {
      const label =
        state.skipOpportunity.type === 'intro' ? i18n.t('waitingIntro') : i18n.t('waitingGap');
      dom.statusBanner.innerHTML = `
        <span class="status-chip info">${escapeHtml(label)} · ${state.skipOpportunity.remainingSec}s</span>
      `;
      return;
    }

    dom.statusBanner.innerHTML = '';
  }

  function updateSkipButton() {
    if (!state.song || !state.skipOpportunity) {
      dom.skipFloatingBtn.classList.add('hidden');
      return;
    }
    const baseLabel =
      state.skipOpportunity.type === 'intro' ? i18n.t('skipIntroBtn') : i18n.t('skipGapBtn');
    dom.skipFloatingLabel.textContent = `${baseLabel} (${state.skipOpportunity.remainingSec}s)`;
    dom.skipFloatingBtn.classList.remove('hidden');
  }

  function renderNextLinePreview() {
    if (!prefs.showNextPreview || !state.song || engine.cues.length === 0) {
      dom.nextLinePreview.textContent = '';
      return;
    }
    const next = engine.getNextCue();
    dom.nextLinePreview.textContent = next ? `${i18n.t('nextPrefix')} ${next.text}` : '';
  }

  function renderTypingArea(animateLineChange = false) {
    if (!state.song) {
      dom.lyricDisplay.classList.remove('is-completed');
      dom.lyricDisplay.innerHTML = `<span class="lyric-placeholder">${escapeHtml(i18n.t('emptyTitle'))}</span>`;
      dom.typingInput.disabled = true;
      dom.typingInput.value = '';
      dom.nextLinePreview.textContent = i18n.t('emptySubtitle');
      return;
    }

    const cue = engine.getCurrentCue();
    if (!cue) {
      dom.lyricDisplay.classList.remove('is-completed');
      dom.lyricDisplay.innerHTML = `<span class="lyric-placeholder">${escapeHtml(i18n.t('noLyricsFound'))}</span>`;
      dom.typingInput.disabled = true;
      dom.nextLinePreview.textContent = '';
      return;
    }

    const completed = engine.isCurrentLineCompleted();
    dom.lyricDisplay.classList.toggle('is-completed', completed);
    dom.typingInput.disabled = false;
    dom.typingInput.classList.toggle('is-completed', completed);

    if (animateLineChange || state.lastRenderedLineIdx !== engine.currentIndex) {
      state.lastRenderedLineIdx = engine.currentIndex;
      dom.lyricDisplay.classList.remove('line-enter');
      void dom.lyricDisplay.offsetWidth;
      dom.lyricDisplay.classList.add('line-enter');
    }

    const chars = engine.getRenderedChars();
    const html = chars
      .map((item) => {
        const cls = ['ch', `ch-${item.state}`];
        if (item.isCursor) cls.push('ch-cursor');
        return `<span class="${cls.join(' ')}">${escapeHtml(item.char)}</span>`;
      })
      .join('');

    dom.lyricDisplay.innerHTML = `<span class="lyric-line-inner">${html}</span>`;
    renderNextLinePreview();
  }

  function updateHeaderSourcePill() {
    if (!state.song) {
      dom.headerSongTitle.textContent = '';
      dom.headerSourcePill.classList.add('hidden');
      dom.dockSourceDot.classList.add('hidden');
      return;
    }

    dom.headerSongTitle.textContent = state.song.video.title;
    dom.headerSourcePill.classList.remove('hidden');

    const ytReady = Boolean(state.song.youtube?.available);
    const lrcReady = Boolean(state.song.lrclib?.available);
    const ready = ytReady || lrcReady;

    dom.headerSourcePill.classList.toggle('is-ready', ready);
    dom.dockSourceDot.classList.toggle('hidden', !(ytReady && lrcReady));

    if (state.activeSource === 'youtube') {
      dom.headerSourceText.textContent = lrcReady
        ? `${i18n.t('sourceYoutube')} · ${i18n.t('sourceLrclib')} ✓`
        : i18n.t('sourceYoutube');
    } else if (state.activeSource === 'lrclib') {
      dom.headerSourceText.textContent = ytReady
        ? `${i18n.t('sourceLrclib')} · ${i18n.t('sourceYoutube')} ✓`
        : i18n.t('sourceLrclib');
    } else {
      dom.headerSourceText.textContent = i18n.t('sourceNone');
    }
  }

  function setSongControlsEnabled(enabled) {
    dom.btnPrevLine.disabled = !enabled;
    dom.btnPlayPause.disabled = !enabled;
    dom.btnReplayLine.disabled = !enabled;
    dom.btnNextLine.disabled = !enabled;
    dom.btnQuickSource.disabled = !enabled;
    dom.dockRestart.disabled = !enabled;
    dom.dockSource.disabled = !enabled;
  }

  // =========================================================================
  // Loading Songs & Switching Subtitle / LRCLIB Sources
  // =========================================================================

  function activateCues(source, cues) {
    state.activeSource = source;
    engine.loadCues(cues);
    state.lastRenderedLineIdx = -1;
    dom.typingInput.value = '';
    dom.typingInput.classList.remove('is-error', 'is-completed');
    updateHeaderSourcePill();
    renderTypingArea(true);
    renderStats();
    renderStatusBanner();
    updateSkipButton();
    if (cues.length > 0) {
      dom.typingInput.focus();
    }
  }

  async function loadSongByUrl(rawUrl) {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) {
      dom.urlErrorMsg.textContent = i18n.t('invalidUrl');
      dom.urlErrorMsg.classList.remove('hidden');
      return;
    }

    dom.urlErrorMsg.classList.add('hidden');
    closeAllModals();

    dom.emptyMascot.classList.add('hidden');
    dom.embedErrorOverlay.classList.add('hidden');
    dom.loadingOverlay.classList.remove('hidden');

    try {
      const loaded = await lyricsClient.loadSongHybrid(trimmed, i18n.getLang());

      if (!loaded.ok) {
        dom.loadingOverlay.classList.add('hidden');
        if (!state.song) {
          dom.emptyMascot.classList.remove('hidden');
        }
        openModal(dom.urlModal);
        dom.urlErrorMsg.textContent =
          loaded.error === 'INVALID_YOUTUBE_URL'
            ? i18n.t('invalidUrl')
            : loaded.message || i18n.t('loadError');
        dom.urlErrorMsg.classList.remove('hidden');
        return;
      }

      const data = loaded.data;
      state.runtimeMode = loaded.mode || 'backend';
      state.needsPlayerMetadataFallback = Boolean(loaded.needsPlayerMetadataFallback);
      state.triedAlternativeIds = new Set();
      state.searchedAlternativesOnce = false;
      state.song = data;
      state.selectedYtTrackId = data.youtube?.selectedTrackId || null;
      state.selectedLrclibId = data.lrclib?.bestMatch?.id || null;
      state.duration = data.video.duration || 0;
      state.currentTime = 0;
      state.skipOpportunity = null;

      saveRecentSong({
        videoId: data.video.videoId,
        title: data.video.title,
        author: data.video.author,
        url: `https://www.youtube.com/watch?v=${data.video.videoId}`,
      });

      dom.visualizerStage.classList.add('hidden');
      dom.playerWrapper.classList.remove('hidden');
      setSongControlsEnabled(true);

      // Load embedded YouTube player (using embeddable alternative automatically if official upload blocks embeds)
      const playbackId = data.video.playbackVideoId || data.video.videoId;
      state.activePlaybackVideoId = playbackId;
      state.triedAlternativeIds.add(data.video.videoId);
      state.triedAlternativeIds.add(playbackId);
      await player.loadVideo(playbackId, { autoplay: true });

      // Activate best available source (YouTube CC if present, otherwise LRCLIB automatic fallback)
      if (data.activeSource === 'youtube' && data.youtube.cues.length > 0) {
        activateCues('youtube', data.youtube.cues);
        if (data.video.usingAlternative) {
          showToast(i18n.t('autoSwitchedAlt'), 4200);
        } else if (data.lrclib.available) {
          showToast(i18n.t('youtubeLoadedLrclibReady'), 3800);
        }
      } else if (data.lrclib.available && data.lrclib.cues.length > 0) {
        activateCues('lrclib', data.lrclib.cues);
        showToast(
          data.video.usingAlternative ? i18n.t('autoSwitchedAlt') : i18n.t('autoFallbackLrclib'),
          4200
        );
      } else {
        activateCues('none', []);
        if (!state.needsPlayerMetadataFallback) {
          showToast(i18n.t('noLyricsFound'), 4500);
        }
      }

      dom.lrclibSearchInput.value = data.lrclib?.queryUsed || data.video.title;
      updateProgressBar();
      renderSourceModalContent();
    } catch {
      if (!state.song) {
        dom.emptyMascot.classList.remove('hidden');
      }
      openModal(dom.urlModal);
      dom.urlErrorMsg.textContent = i18n.t('loadError');
      dom.urlErrorMsg.classList.remove('hidden');
    } finally {
      dom.loadingOverlay.classList.add('hidden');
    }
  }

  function renderSourceModalContent() {
    if (!state.song) return;

    const ytTracks = state.song.youtube?.tracks || [];
    const lrcResults = state.song.lrclib?.results || [];

    dom.tabYoutubeCount.textContent = String(ytTracks.length);
    dom.tabLrclibCount.textContent = String(lrcResults.length);

    // YouTube pane
    if (ytTracks.length === 0) {
      const msg = state.runtimeMode === 'static' ? i18n.t('ytStaticHint') : i18n.t('ytNoTracks');
      dom.paneYoutube.innerHTML = `<p class="modal-desc">${escapeHtml(msg)}</p>`;
    } else {
      dom.paneYoutube.innerHTML = ytTracks
        .map((track) => {
          const isSelected =
            state.activeSource === 'youtube' && state.selectedYtTrackId === track.id;
          const kindLabel = track.isAuto ? i18n.t('ytAutoTag') : i18n.t('ytManualTag');
          return `
            <button type="button" class="song-item btn-anim ${isSelected ? 'is-selected' : ''}" data-yt-track="${escapeHtml(track.id)}">
              <div class="song-item-info">
                <span class="song-item-title">${escapeHtml(track.name)}</span>
                <span class="song-item-meta">${escapeHtml(track.languageCode.toUpperCase())} · ${escapeHtml(kindLabel)}</span>
              </div>
              <span class="pill-tag ${isSelected ? 'accent' : ''}">
                ${escapeHtml(isSelected ? i18n.t('activeBadge') : i18n.t('readyBadge'))}
              </span>
            </button>
          `;
        })
        .join('');
    }

    // LRCLIB pane
    if (lrcResults.length === 0) {
      dom.lrclibResultsList.innerHTML = `<p class="modal-desc">${escapeHtml(i18n.t('lrclibNoResults'))}</p>`;
    } else {
      dom.lrclibResultsList.innerHTML = lrcResults
        .map((item) => {
          const isSelected =
            state.activeSource === 'lrclib' && state.selectedLrclibId === item.id;
          const meta = [item.artistName, item.albumName, item.duration ? formatTime(item.duration) : '']
            .filter(Boolean)
            .join(' · ');
          return `
            <button type="button" class="song-item btn-anim ${isSelected ? 'is-selected' : ''}" data-lrc-id="${item.id}">
              <div class="song-item-info">
                <span class="song-item-title">${escapeHtml(item.trackName)}</span>
                <span class="song-item-meta">${escapeHtml(meta)}</span>
              </div>
              <span class="pill-tag ${isSelected ? 'accent' : ''}">
                ${escapeHtml(isSelected ? i18n.t('activeBadge') : 'LRC')}
              </span>
            </button>
          `;
        })
        .join('');
    }
  }

  function setSourceTab(tab) {
    state.activeSourceTab = tab;
    dom.tabYoutube.classList.toggle('is-active', tab === 'youtube');
    dom.tabLrclib.classList.toggle('is-active', tab === 'lrclib');
    dom.paneYoutube.classList.toggle('hidden', tab !== 'youtube');
    dom.paneLrclib.classList.toggle('hidden', tab !== 'lrclib');
  }

  async function selectYouTubeTrack(trackId) {
    if (!state.song) return;
    try {
      const res = await fetch(
        `api/youtube/track?videoId=${encodeURIComponent(state.song.video.videoId)}&trackId=${encodeURIComponent(trackId)}`
      );
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.cues) || data.cues.length === 0) {
        showToast(i18n.t('ytNoTracks'));
        return;
      }
      state.selectedYtTrackId = trackId;
      state.song.youtube.cues = data.cues;
      state.song.youtube.available = true;
      activateCues('youtube', data.cues);
      player.seekTo(0);
      renderSourceModalContent();
      closeAllModals();
      showToast(`${i18n.t('sourceYoutube')}: ${data.name}`);
    } catch {
      showToast(i18n.t('loadError'));
    }
  }

  async function selectLrclibTrack(id) {
    if (!state.song) return;
    try {
      const data = await lyricsClient.fetchLrclibTrackHybrid(id, state.duration || 0);
      if (!data || !Array.isArray(data.cues) || data.cues.length === 0) {
        showToast(i18n.t('lrclibNoResults'));
        return;
      }
      state.selectedLrclibId = Number(id);
      state.song.lrclib.cues = data.cues;
      state.song.lrclib.available = true;
      activateCues('lrclib', data.cues);
      player.seekTo(0);
      renderSourceModalContent();
      closeAllModals();
      showToast(`${i18n.t('sourceLrclib')}: ${data.match.trackName}`);
    } catch {
      showToast(i18n.t('loadError'));
    }
  }

  async function searchLrclibManual(query) {
    if (!query.trim()) return;
    dom.lrclibResultsList.innerHTML = `<p class="modal-desc">${escapeHtml(i18n.t('loadingSong'))}</p>`;
    try {
      const data = await lyricsClient.searchLrclibHybrid(query.trim(), state.duration || 0);
      if (state.song) {
        state.song.lrclib = {
          ...state.song.lrclib,
          available: data.available,
          queryUsed: data.queryUsed,
          bestMatch: data.bestMatch,
          results: data.results || [],
          cues: data.cues || [],
        };
      }
      renderSourceModalContent();
    } catch {
      dom.lrclibResultsList.innerHTML = `<p class="modal-desc">${escapeHtml(i18n.t('lrclibNoResults'))}</p>`;
    }
  }

  function renderUrlModalLists() {
    const recents = loadRecentSongs();
    if (recents.length > 0) {
      dom.recentSongsBlock.classList.remove('hidden');
      dom.recentSongsList.innerHTML = recents
        .map(
          (item) => `
          <button type="button" class="song-item btn-anim" data-song-url="${escapeHtml(item.url)}">
            <div class="song-item-info">
              <span class="song-item-title">${escapeHtml(item.title)}</span>
              <span class="song-item-meta">${escapeHtml(item.author || 'YouTube')}</span>
            </div>
            <span class="pill-tag">▶</span>
          </button>
        `
        )
        .join('');
    } else {
      dom.recentSongsBlock.classList.add('hidden');
    }

    dom.suggestedSongsList.innerHTML = SUGGESTED_SONGS.map(
      (item) => `
      <button type="button" class="song-item btn-anim" data-song-url="${escapeHtml(item.url)}">
        <div class="song-item-info">
          <span class="song-item-title">${escapeHtml(item.title)}</span>
          <span class="song-item-meta">${escapeHtml(item.artist)}</span>
        </div>
        <span class="pill-tag">▶</span>
      </button>
    `
    ).join('');
  }

  // =========================================================================
  // Core Actions (Restart, Skip, Navigate Lines, Typing Input)
  // =========================================================================

  function restartSong() {
    if (!state.song) return;
    engine.restart();
    state.lastRenderedLineIdx = -1;
    state.skipOpportunity = null;
    dom.typingInput.value = '';
    dom.typingInput.classList.remove('is-error', 'is-completed');
    player.seekTo(0);
    player.play();
    renderTypingArea(true);
    renderStats();
    renderStatusBanner();
    updateSkipButton();
    dom.typingInput.focus();
  }

  function triggerManualSkip() {
    if (!state.song) return;
    const skipped = engine.executeSkip(state.currentTime);
    if (!skipped) return;
    state.skipOpportunity = null;
    dom.typingInput.value = '';
    player.seekTo(skipped.targetTime);
    player.play();
    renderTypingArea(true);
    renderStats();
    renderStatusBanner();
    updateSkipButton();
    dom.typingInput.focus();
  }

  function jumpToLine(index) {
    if (!state.song) return;
    const nav = engine.goToLine(index);
    if (!nav) return;
    dom.typingInput.value = '';
    dom.typingInput.classList.remove('is-error', 'is-completed');
    player.seekTo(nav.seekTime);
    player.play();
    renderTypingArea(true);
    renderStats();
    renderStatusBanner();
    dom.typingInput.focus();
  }

  function processTypingValue(rawValue) {
    if (!state.song || state.isComposing) return;

    const result = engine.handleInput(rawValue, Date.now());
    if (result.hadError) {
      dom.typingInput.classList.remove('is-error');
      void dom.typingInput.offsetWidth;
      dom.typingInput.classList.add('is-error');
    } else {
      dom.typingInput.classList.remove('is-error');
    }

    // Keep input synced to engine bounded text
    if (result.advanceNow) {
      dom.typingInput.value = '';
    } else if (dom.typingInput.value !== engine.typedText) {
      dom.typingInput.value = engine.typedText;
    }

    if (result.shouldResume) {
      player.play();
    }

    renderTypingArea(result.advanceNow);
    renderStats();
    renderStatusBanner();
    updateSkipButton();

    if (result.finishedSong) {
      const stats = engine.getStats();
      dom.completeSongName.textContent = state.song.video.title;
      dom.summaryWpm.textContent = String(stats.wpm);
      dom.summaryAccuracy.textContent = `${stats.accuracy}%`;
      dom.summaryLines.textContent = `${stats.completedCount}/${stats.totalLines}`;
      openModal(dom.completeModal);
    }
  }

  // =========================================================================
  // Event Bindings
  // =========================================================================

  function openUrlModal() {
    renderUrlModalLists();
    dom.urlErrorMsg.classList.add('hidden');
    openModal(dom.urlModal);
    window.setTimeout(() => {
      dom.youtubeUrlInput.focus();
      dom.youtubeUrlInput.select();
    }, 40);
  }

  function openSourceModal() {
    if (!state.song) return;
    renderSourceModalContent();
    setSourceTab(state.activeSource === 'lrclib' ? 'lrclib' : 'youtube');
    openModal(dom.sourceModal);
  }

  // Empty state mascot click
  dom.emptyMascot.addEventListener('click', openUrlModal);
  dom.emptyMascot.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openUrlModal();
    }
  });
  dom.emptySelectBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openUrlModal();
  });
  dom.embedChangeBtn.addEventListener('click', openUrlModal);
  dom.embedFindAltBtn.addEventListener('click', () => {
    tryFindAndPlayEmbeddableAlternative(true);
  });
  dom.embedLocalMediaBtn.addEventListener('click', () => {
    dom.localMediaFileInput.click();
  });
  dom.visualizerLocalBtn.addEventListener('click', () => {
    dom.localMediaFileInput.click();
  });
  dom.localMediaFileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    dom.embedErrorOverlay.classList.add('hidden');
    if (file.type.startsWith('audio/')) {
      populateVisualizerInfo(`${i18n.t('localMediaActive')}: ${file.name}`);
      dom.visualizerStage.classList.remove('hidden');
    } else {
      dom.visualizerStage.classList.add('hidden');
    }
    player.loadLocalMedia(file, dom.playerWrapper);
    showToast(`${i18n.t('localMediaActive')}: ${file.name}`);
    dom.typingInput.focus();
    e.target.value = '';
  });
  dom.embedTimerBtn.addEventListener('click', () => {
    activateVisualizerMode(i18n.t('timerModeActive'));
    showToast(i18n.t('timerModeActive'), 3800);
  });
  dom.headerSourcePill.addEventListener('click', openSourceModal);

  // Skip floating button
  dom.skipFloatingBtn.addEventListener('click', triggerManualSkip);

  // Mini playback controls
  dom.btnPrevLine.addEventListener('click', () => jumpToLine(engine.currentIndex - 1));
  dom.btnNextLine.addEventListener('click', () => jumpToLine(engine.currentIndex + 1));
  dom.btnReplayLine.addEventListener('click', () => jumpToLine(engine.currentIndex));
  dom.btnPlayPause.addEventListener('click', () => {
    player.togglePlay();
    dom.typingInput.focus();
  });
  dom.btnQuickSource.addEventListener('click', openSourceModal);
  dom.btnToggleVideo.addEventListener('click', () => {
    prefs.videoHidden = !prefs.videoHidden;
    applySettingsUI();
  });

  // Clickable progress bar seek
  dom.progressTrack.addEventListener('click', (e) => {
    const dur = state.duration || state.song?.video?.duration || 0;
    if (!state.song || dur <= 0) return;
    const rect = dom.progressTrack.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const targetSec = ratio * dur;
    player.seekTo(targetSec);

    // Sync active line to closest cue at seek time
    if (engine.cues.length > 0) {
      let idx = 0;
      for (let i = 0; i < engine.cues.length; i++) {
        if (engine.cues[i].startTime <= targetSec + 0.5) idx = i;
        else break;
      }
      engine.currentIndex = idx;
      engine.typedText = '';
      engine.isKaraokePaused = false;
      engine.completedIndices.delete(idx);
      dom.typingInput.value = '';
      renderTypingArea(true);
      renderStats();
    }
  });

  // Typing input & IME composition handling (supports Spanish dead keys á, é, í, ó, ú, ñ, ü!)
  dom.lyricDisplay.addEventListener('click', () => {
    if (!dom.typingInput.disabled) dom.typingInput.focus();
  });
  dom.typingInput.addEventListener('compositionstart', () => {
    state.isComposing = true;
  });
  dom.typingInput.addEventListener('compositionend', (e) => {
    state.isComposing = false;
    processTypingValue(e.target.value);
  });
  dom.typingInput.addEventListener('input', (e) => {
    if (!state.isComposing) {
      processTypingValue(e.target.value);
    }
  });

  // Bottom Horizontal Dock Buttons
  dom.dockSelectVideo.addEventListener('click', openUrlModal);
  dom.dockRestart.addEventListener('click', restartSong);
  dom.dockSource.addEventListener('click', openSourceModal);
  dom.dockSkip.addEventListener('click', () => {
    if (state.skipOpportunity) {
      triggerManualSkip();
    } else {
      prefs.autoSkip = !prefs.autoSkip;
      applySettingsUI();
      showToast(
        `${i18n.t('autoSkipLabel')}: ${prefs.autoSkip ? 'ON' : 'OFF'}`
      );
    }
  });
  dom.dockTypography.addEventListener('click', () => {
    applyTypography();
    openModal(dom.typographyModal);
  });
  dom.dockLanguage.addEventListener('click', () => {
    const nextLang = i18n.getLang() === 'es' ? 'en' : 'es';
    i18n.setLang(nextLang);
    prefs.lang = nextLang;
    savePrefs(prefs);
    applyLanguage();
  });
  dom.dockTheme.addEventListener('click', () => {
    applyTheme(prefs.theme === 'dark' ? 'light' : 'dark');
  });
  dom.dockSettings.addEventListener('click', () => {
    applySettingsUI();
    openModal(dom.settingsModal);
  });

  // URL Modal Events
  dom.urlForm.addEventListener('submit', (e) => {
    e.preventDefault();
    loadSongByUrl(dom.youtubeUrlInput.value);
  });

  dom.btnPasteUrl.addEventListener('click', async () => {
    try {
      let text = '';
      if (window.musiclyDesktop && typeof window.musiclyDesktop.readClipboardText === 'function') {
        text = await window.musiclyDesktop.readClipboardText();
      } else if (navigator.clipboard && navigator.clipboard.readText) {
        text = await navigator.clipboard.readText();
      }
      if (text) {
        dom.youtubeUrlInput.value = text.trim();
        dom.youtubeUrlInput.focus();
      }
    } catch {
      dom.youtubeUrlInput.focus();
    }
  });

  dom.urlModal.addEventListener('click', (e) => {
    const songBtn = e.target.closest('[data-song-url]');
    if (songBtn) {
      const url = songBtn.getAttribute('data-song-url');
      dom.youtubeUrlInput.value = url;
      loadSongByUrl(url);
    }
  });

  // Source Modal Events
  dom.tabYoutube.addEventListener('click', () => setSourceTab('youtube'));
  dom.tabLrclib.addEventListener('click', () => setSourceTab('lrclib'));

  dom.paneYoutube.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-yt-track]');
    if (btn) selectYouTubeTrack(btn.getAttribute('data-yt-track'));
  });

  dom.lrclibResultsList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-lrc-id]');
    if (btn) selectLrclibTrack(btn.getAttribute('data-lrc-id'));
  });

  dom.lrclibSearchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    searchLrclibManual(dom.lrclibSearchInput.value);
  });

  dom.btnImportSubFile.addEventListener('click', () => {
    dom.subtitleFileInput.click();
  });

  dom.subtitleFileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const cues = lyricsClient.parseSrtOrVtt(text, state.duration || 0);
      if (cues.length === 0) {
        showToast(i18n.t('importSubError'));
      } else {
        activateCues('lrclib', cues);
        player.seekTo(0);
        closeAllModals();
        showToast(`${i18n.t('importSubSuccess')} (${cues.length})`);
      }
    } catch {
      showToast(i18n.t('importSubError'));
    } finally {
      e.target.value = '';
    }
  });

  // Typography Modal Events
  dom.fontOptionsGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-font-id]');
    if (!btn) return;
    prefs.fontId = btn.getAttribute('data-font-id');
    applyTypography();
  });

  dom.fontSizeSlider.addEventListener('input', (e) => {
    prefs.fontSize = parseInt(e.target.value, 10) || 30;
    applyTypography();
  });

  dom.btnFontSmaller.addEventListener('click', () => {
    prefs.fontSize = Math.max(20, prefs.fontSize - 2);
    applyTypography();
  });

  dom.btnFontLarger.addEventListener('click', () => {
    prefs.fontSize = Math.min(46, prefs.fontSize + 2);
    applyTypography();
  });

  // Settings Modal Events
  dom.speedPills.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-speed]');
    if (!btn) return;
    prefs.playbackRate = parseFloat(btn.getAttribute('data-speed')) || 1;
    applySettingsUI();
  });

  dom.toggleKaraokePause.addEventListener('change', (e) => {
    prefs.karaokePause = e.target.checked;
    applySettingsUI();
  });

  dom.toggleAutoSkip.addEventListener('change', (e) => {
    prefs.autoSkip = e.target.checked;
    applySettingsUI();
  });

  dom.gapThresholdSlider.addEventListener('input', (e) => {
    prefs.gapThreshold = parseInt(e.target.value, 10) || 6;
    applySettingsUI();
  });

  dom.toggleNextPreview.addEventListener('change', (e) => {
    prefs.showNextPreview = e.target.checked;
    applySettingsUI();
  });

  // Completion Modal Events
  dom.btnCompleteAgain.addEventListener('click', () => {
    closeAllModals();
    restartSong();
  });
  dom.btnCompleteChoose.addEventListener('click', openUrlModal);

  // Close Modals via X button or backdrop click
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', closeAllModals);
  });
  [dom.urlModal, dom.sourceModal, dom.typographyModal, dom.settingsModal, dom.completeModal].forEach(
    (backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeAllModals();
      });
    }
  );

  // Global Keyboard Shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isAnyModalOpen()) {
      e.preventDefault();
      closeAllModals();
      return;
    }

    if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      openUrlModal();
      return;
    }

    if (isAnyModalOpen()) return;

    if (e.key === 'Tab' && state.skipOpportunity) {
      e.preventDefault();
      triggerManualSkip();
      return;
    }

    if (e.ctrlKey && e.key.toLowerCase() === 'r' && state.song) {
      e.preventDefault();
      jumpToLine(engine.currentIndex);
      return;
    }

    if (e.ctrlKey && e.code === 'Space' && state.song) {
      e.preventDefault();
      player.togglePlay();
      return;
    }

    // Auto-focus typing input when user begins typing any printable character
    if (
      state.song &&
      !dom.typingInput.disabled &&
      document.activeElement !== dom.typingInput &&
      !e.ctrlKey &&
      !e.altKey &&
      !e.metaKey &&
      e.key.length === 1
    ) {
      dom.typingInput.focus();
    }
  });

  // Initial Boot
  const bootTheme = new URLSearchParams(window.location.search).get('theme');
  applyTheme(bootTheme === 'light' || bootTheme === 'dark' ? bootTheme : prefs.theme);
  applyTypography();
  applySettingsUI();
  applyLanguage();
  renderStats();
})();
