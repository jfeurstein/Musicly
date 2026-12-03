(function () {
  'use strict';

  const { createI18n } = window.MusiclyI18n;
  const { TypingEngine } = window.MusiclyTypingEngine;
  const scoring = window.MusiclyScoring;
  const achievementsEngine = window.MusiclyAchievements;
  const { ProfileStore } = window.MusiclyProfileStore;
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

  const COMPANION_COLORS = [
    { id: 'azure', hex: '#38BDF8', dark: '#0284C7', labelEs: 'Azul Celeste', labelEn: 'Sky Blue' },
    { id: 'emerald', hex: '#10B981', dark: '#059669', labelEs: 'Esmeralda', labelEn: 'Emerald' },
    { id: 'amber', hex: '#F59E0B', dark: '#D97706', labelEs: 'Dorado', labelEn: 'Amber Gold' },
    { id: 'rose', hex: '#FB7185', dark: '#E11D48', labelEs: 'Coral', labelEn: 'Coral Rose' },
    { id: 'violet', hex: '#A78BFA', dark: '#7C3AED', labelEs: 'Lavanda', labelEn: 'Lavender' },
    { id: 'ice', hex: '#CBD5E1', dark: '#64748B', labelEs: 'Platino', labelEn: 'Platinum' },
  ];

  const COMPANION_ACCESSORIES = [
    { id: 'clef', icon: '🎼', labelEs: 'Clave Musical', labelEn: 'Music Note' },
    { id: 'headphones', icon: '🎧', labelEs: 'Audífonos', labelEn: 'Headphones' },
    { id: 'crown', icon: '👑', labelEs: 'Corona', labelEn: 'Crown' },
    { id: 'glasses', icon: '👓', labelEs: 'Lentes Pro', labelEn: 'Glasses' },
    { id: 'star', icon: '⭐', labelEs: 'Estrella', labelEn: 'Star Pin' },
  ];

  const SUGGESTED_SONGS = [
    {
      title: 'Porter Robinson & Madeon - Shelter',
      artist: 'Electronic · English',
      url: 'https://www.youtube.com/watch?v=fzQ6gRAEoy0',
    },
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
    {
      title: 'Eminem - Godzilla (feat. Juice WRLD)',
      artist: '🔥 Jefe Oculto · Rap Extremo',
      url: 'https://www.youtube.com/watch?v=r_0JjYUe5jo',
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
      hiddenMod: false,
      oneHandHonor: false,
      volume: 100,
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
  const profileStore = new ProfileStore();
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
    isLoadingSong: false,
    skipOpportunity: null,
    isComposing: false,
    activeSourceTab: 'youtube',
    activePerfTab: 'overview',
    activeAchCategory: 'first_session',
    restartTimestamps: [],
    suddenDeathArmedForVideoId: null,
    unlockedDuringCurrentRun: [],
    companionTipIdx: -1,
    companionBubbleTimer: null,
    companionRapidClicks: [],
    lastVolumeBeforeMute: 100,
    loadingClickCount: 0,
    idleFirst10sChecked: false,
    // Easter Egg trackers
    pressedKeys: new Set(),
    recentKeyHits: [],
    hadoukenBuffer: [],
    homeCharBuffer: [],
    lastActivityAt: Date.now(),
    resultsIdleStartAt: null,
    lastSelectionText: '',
    sameSelectionStreak: 0,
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
    statScore: document.getElementById('statScore'),
    statCombo: document.getElementById('statCombo'),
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
    btnMuteToggle: document.getElementById('btnMuteToggle'),
    iconVolumeOn: document.getElementById('iconVolumeOn'),
    iconVolumeMuted: document.getElementById('iconVolumeMuted'),
    volumeSlider: document.getElementById('volumeSlider'),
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
    dockPerformance: document.getElementById('dockPerformance'),
    dockAchievements: document.getElementById('dockAchievements'),
    dockAchBadge: document.getElementById('dockAchBadge'),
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
    btnLoadSong: document.getElementById('btnLoadSong'),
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
    toggleShowCompanion: document.getElementById('toggleShowCompanion'),
    toggleHiddenMod: document.getElementById('toggleHiddenMod'),
    toggleOneHandMode: document.getElementById('toggleOneHandMode'),

    completeModal: document.getElementById('completeModal'),
    completeSongName: document.getElementById('completeSongName'),
    summaryRankBadge: document.getElementById('summaryRankBadge'),
    summaryRankTitle: document.getElementById('summaryRankTitle'),
    summaryScore: document.getElementById('summaryScore'),
    summaryBadgesRow: document.getElementById('summaryBadgesRow'),
    summaryWpm: document.getElementById('summaryWpm'),
    summaryAccuracy: document.getElementById('summaryAccuracy'),
    summaryCombo: document.getElementById('summaryCombo'),
    summaryPauses: document.getElementById('summaryPauses'),
    summaryErrors: document.getElementById('summaryErrors'),
    summaryUnlockedBlock: document.getElementById('summaryUnlockedBlock'),
    summaryUnlockedList: document.getElementById('summaryUnlockedList'),
    btnCompleteAgain: document.getElementById('btnCompleteAgain'),
    btnCompleteChoose: document.getElementById('btnCompleteChoose'),

    performanceModal: document.getElementById('performanceModal'),
    perfTabOverviewBtn: document.getElementById('perfTabOverviewBtn'),
    perfTabHistoryBtn: document.getElementById('perfTabHistoryBtn'),
    perfTabBackupBtn: document.getElementById('perfTabBackupBtn'),
    perfPaneOverview: document.getElementById('perfPaneOverview'),
    perfPaneHistory: document.getElementById('perfPaneHistory'),
    perfPaneBackup: document.getElementById('perfPaneBackup'),
    btnExportBackup: document.getElementById('btnExportBackup'),
    btnImportBackup: document.getElementById('btnImportBackup'),
    backupFileInput: document.getElementById('backupFileInput'),

    achievementsModal: document.getElementById('achievementsModal'),
    achHeaderSubtitle: document.getElementById('achHeaderSubtitle'),
    achProgressFill: document.getElementById('achProgressFill'),
    achCategoryTabs: document.getElementById('achCategoryTabs'),
    achCardsContainer: document.getElementById('achCardsContainer'),

    companionModal: document.getElementById('companionModal'),
    companionNameInput: document.getElementById('companionNameInput'),
    companionColorGrid: document.getElementById('companionColorGrid'),
    companionAccessoryGrid: document.getElementById('companionAccessoryGrid'),
    companionWidget: document.getElementById('companionWidget'),
    companionBubble: document.getElementById('companionBubble'),
    companionBubbleName: document.getElementById('companionBubbleName'),
    companionBubbleText: document.getElementById('companionBubbleText'),
    btnCustomizeCompanion: document.getElementById('btnCustomizeCompanion'),
    btnCompanionTip: document.getElementById('btnCompanionTip'),
    companionAvatarSvg: document.getElementById('companionAvatarSvg'),

    achievementToastStack: document.getElementById('achievementToastStack'),
  };

  const ALL_MODALS = [
    dom.urlModal,
    dom.sourceModal,
    dom.typographyModal,
    dom.settingsModal,
    dom.completeModal,
    dom.performanceModal,
    dom.achievementsModal,
    dom.companionModal,
  ];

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
      player.setVolume(prefs.volume, true);
      tryPlayerMetadataFallback();
    },
    onStateChange: (ytState) => {
      const playing = ytState === 1 || (window.YT && ytState === window.YT.PlayerState.PLAYING);
      const paused = ytState === 2 || (window.YT && ytState === window.YT.PlayerState.PAUSED);
      if (paused && state.isPlaying && !engine.isKaraokePaused) {
        engine.recordExternalPause();
      }
      state.isPlaying = Boolean(playing);
      dom.visualizerEq.classList.toggle('is-playing', state.isPlaying);
      updatePlayPauseIcon();
      tryPlayerMetadataFallback();
    },
    onVolumeChange: (vol) => {
      prefs.volume = vol;
      updateVolumeUI(vol);
      savePrefs(prefs);
      profileStore.incrementCounter('volumeChanged');
      checkAndUnlockAchievements({ event: 'volume_changed' });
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

      if (engine.idleFirst10sTriggered && !state.idleFirst10sChecked) {
        state.idleFirst10sChecked = true;
        checkAndUnlockAchievements({ event: 'idle_first_10s' });
      }

      if (tickResult.action === 'karaoke-pause') {
        player.pause();
        renderStatusBanner();
        checkAndUnlockAchievements({ event: 'karaoke_pause' });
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
        profileStore.incrementCounter('skipsUsed');
        checkAndUnlockAchievements({ event: 'skip_used' });
        showToast(
          tickResult.reason === 'intro' ? i18n.t('skipIntroBtn') : i18n.t('skipGapBtn')
        );
      }

      updateSkipButton();
      renderStatusBanner();
    },
  });

  function updateVolumeUI(vol) {
    const v = Math.max(0, Math.min(100, Math.round(Number(vol) || 0)));
    if (dom.volumeSlider) dom.volumeSlider.value = String(v);
    if (dom.iconVolumeOn) dom.iconVolumeOn.classList.toggle('hidden', v === 0);
    if (dom.iconVolumeMuted) dom.iconVolumeMuted.classList.toggle('hidden', v > 0);
  }

  function markUiCustomized() {
    profileStore.incrementCounter('uiCustomized');
    checkAndUnlockAchievements({ event: 'ui_customized' });
  }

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
    return ALL_MODALS.some((m) => m && !m.classList.contains('hidden'));
  }

  function openModal(modalEl) {
    closeAllModals();
    dom.toast.classList.add('hidden');
    modalEl.classList.remove('hidden');
    if (modalEl === dom.completeModal) {
      state.resultsIdleStartAt = Date.now();
    } else {
      state.resultsIdleStartAt = null;
    }
  }

  function closeAllModals() {
    ALL_MODALS.forEach((m) => {
      if (m) m.classList.add('hidden');
    });
    state.resultsIdleStartAt = null;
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
    dom.dockPerformance.setAttribute('data-tooltip', i18n.t('performanceHistory'));
    dom.dockAchievements.setAttribute('data-tooltip', i18n.t('achievements'));
    dom.dockTypography.setAttribute('data-tooltip', i18n.t('typography'));
    dom.dockLanguage.setAttribute('data-tooltip', i18n.t('language'));
    dom.dockTheme.setAttribute(
      'data-tooltip',
      prefs.theme === 'dark' ? i18n.t('themeLight') : i18n.t('themeDark')
    );
    dom.dockSettings.setAttribute('data-tooltip', i18n.t('settings'));

    // Mini control & companion titles
    dom.btnPrevLine.title = i18n.t('prevLine');
    dom.btnPlayPause.title = i18n.t('playPause');
    dom.btnReplayLine.title = i18n.t('replayLine');
    dom.btnNextLine.title = i18n.t('nextLine');
    dom.btnQuickSource.title = i18n.t('lyricsSource');
    dom.btnToggleVideo.title = i18n.t('hideVideo');
    if (dom.btnMuteToggle) dom.btnMuteToggle.title = i18n.t('volumeLabel');
    dom.btnCompanionTip.title = i18n.t('companionTipHint');
    dom.btnCustomizeCompanion.title = i18n.t('companionCustomizeTitle');

    updateHeaderSourcePill();
    renderStatusBanner();
    updateSkipButton();
    renderTypingArea(false);
    renderCompanionWidget();
    if (state.song) {
      renderSourceModalContent();
    }
    if (!dom.performanceModal.classList.contains('hidden')) {
      renderPerformanceModal();
    }
    if (!dom.achievementsModal.classList.contains('hidden')) {
      renderAchievementsModal();
    }
    if (!dom.companionModal.classList.contains('hidden')) {
      renderCompanionCustomizer();
    }
  }

  function applySettingsUI() {
    engine.setOptions({
      karaokePauseEnabled: prefs.karaokePause,
      autoSkipEnabled: prefs.autoSkip,
      gapThresholdSec: prefs.gapThreshold,
    });
    player.setPlaybackRate(prefs.playbackRate);
    updateVolumeUI(prefs.volume);

    dom.toggleKaraokePause.checked = prefs.karaokePause;
    dom.toggleAutoSkip.checked = prefs.autoSkip;
    dom.gapThresholdSlider.value = String(prefs.gapThreshold);
    dom.gapThresholdVal.textContent = `${prefs.gapThreshold}${i18n.t('secondsUnit')}`;
    dom.toggleNextPreview.checked = prefs.showNextPreview;
    dom.toggleShowCompanion.checked = profileStore.data.companion.visible !== false;
    if (dom.toggleHiddenMod) dom.toggleHiddenMod.checked = Boolean(prefs.hiddenMod);
    if (dom.toggleOneHandMode) dom.toggleOneHandMode.checked = Boolean(prefs.oneHandHonor);
    dom.lyricDisplay.classList.toggle('is-hidden-mod', Boolean(prefs.hiddenMod));
    dom.dockSkip.classList.toggle('is-active', prefs.autoSkip);
    dom.mainStage.classList.toggle('video-hidden', prefs.videoHidden);
    dom.btnToggleVideo.classList.toggle('is-active', prefs.videoHidden);

    dom.speedPills.querySelectorAll('.speed-pill').forEach((btn) => {
      const rate = parseFloat(btn.getAttribute('data-speed'));
      btn.classList.toggle('is-active', rate === prefs.playbackRate);
    });

    renderCompanionWidget();
    renderNextLinePreview();
    renderTypingArea(false);
    savePrefs(prefs);
  }

  // =========================================================================
  // Gamification: Achievements, Performance, Song History & Companion
  // =========================================================================

  function getCurrentSongMeta() {
    if (!state.song) return {};
    const lrcResults = state.song.lrclib?.results || [];
    const activeLrc =
      lrcResults.find((r) => r.id === state.selectedLrclibId) ||
      state.song.lrclib?.bestMatch ||
      null;
    return {
      videoId: state.song.video?.videoId || '',
      title: state.song.video?.title || '',
      author: state.song.video?.author || '',
      thumbnail: state.song.video?.thumbnail || '',
      lrclibArtist: activeLrc?.artistName || '',
      lrclibTrack: activeLrc?.trackName || '',
      lrclibAlbum: activeLrc?.albumName || '',
    };
  }

  function getAchTitle(ach) {
    return i18n.getLang() === 'en' ? ach.titleEn : ach.titleEs;
  }

  function getAchDesc(ach) {
    return i18n.getLang() === 'en' ? ach.descEn : ach.descEs;
  }

  function getRankLabel(rankMeta) {
    if (!rankMeta) return 'E';
    return i18n.getLang() === 'en' ? rankMeta.labelEn : rankMeta.labelEs;
  }

  function getRankRule(rankMeta) {
    if (!rankMeta) return '';
    return i18n.getLang() === 'en' ? rankMeta.descEn : rankMeta.descEs;
  }

  function updateAchievementsDockBadge() {
    const view = achievementsEngine.getMenuView(profileStore.data.achievements);
    const totalShown = view.visibleUnlocked + view.secretUnlockedCount;
    dom.dockAchBadge.textContent = String(totalShown);
  }

  function pushAchievementToast(ach) {
    while (dom.achievementToastStack.children.length >= 3) {
      dom.achievementToastStack.firstElementChild.remove();
    }
    const card = document.createElement('div');
    card.className = `ach-toast${ach.secret ? ' is-secret' : ''}`;
    const kicker = ach.secret
      ? `🥚 Easter Egg · ${i18n.t('achUnlockedBanner')}`
      : i18n.t('achUnlockedBanner');
    card.innerHTML = `
      <div class="ach-toast-icon">${escapeHtml(ach.icon || '🏆')}</div>
      <div class="ach-toast-body">
        <span class="ach-toast-kicker">${escapeHtml(kicker)}</span>
        <span class="ach-toast-title">${escapeHtml(getAchTitle(ach))}</span>
        <span class="ach-toast-desc">${escapeHtml(getAchDesc(ach))}</span>
      </div>
    `;
    dom.achievementToastStack.appendChild(card);
    window.setTimeout(() => {
      card.remove();
    }, 5200);
  }

  function checkAndUnlockAchievements(partialContext = {}) {
    const stats = engine.getStats();
    const sessionBase = partialContext.session || {
      ...stats,
      playbackRate: prefs.playbackRate,
      finishedSong: false,
      completedAllLines: false,
    };
    const songMeta = partialContext.songMeta || getCurrentSongMeta();
    const profileSnapshot = profileStore.getSnapshot();

    const newlyEvaluated = achievementsEngine.evaluateAchievements(
      {
        ...partialContext,
        session: sessionBase,
        songMeta,
        profile: profileSnapshot,
        nowDate: partialContext.nowDate || new Date(),
      },
      profileStore.data.achievements
    );

    if (newlyEvaluated.length === 0) return [];

    const saved = profileStore.unlockAchievements(newlyEvaluated, songMeta.title || '');
    for (const ach of saved) {
      if (!state.unlockedDuringCurrentRun.some((x) => x.id === ach.id)) {
        state.unlockedDuringCurrentRun.push(ach);
      }
      pushAchievementToast(ach);
    }
    updateAchievementsDockBadge();
    return saved;
  }

  function formatShortDate(isoStr) {
    if (!isoStr) return '';
    try {
      const d = new Date(isoStr);
      return d.toLocaleDateString(i18n.getLang() === 'en' ? 'en-US' : 'es-MX', {
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return '';
    }
  }

  function setPerfTab(tab) {
    state.activePerfTab = tab;
    dom.perfTabOverviewBtn.classList.toggle('is-active', tab === 'overview');
    dom.perfTabHistoryBtn.classList.toggle('is-active', tab === 'history');
    dom.perfTabBackupBtn.classList.toggle('is-active', tab === 'backup');

    dom.perfPaneOverview.classList.toggle('hidden', tab !== 'overview');
    dom.perfPaneHistory.classList.toggle('hidden', tab !== 'history');
    dom.perfPaneBackup.classList.toggle('hidden', tab !== 'backup');
  }

  function renderPerformanceModal() {
    const snap = profileStore.getSnapshot();
    const t = snap.totals;
    const avgAcc =
      t.songsCompleted > 0 ? `${(t.totalAccuracySum / t.songsCompleted).toFixed(1)}%` : '—';

    // 1. Overview Pane: 6 KPIs + Rank Distribution & Threshold Scale
    const maxRankCount = Math.max(
      1,
      ...scoring.RANK_ORDER.map((rId) => snap.ranksCount[rId] || 0)
    );

    const rankRowsHtml = scoring.RANK_ORDER.map((rId) => {
      const meta = scoring.RANK_META[rId];
      const count = snap.ranksCount[rId] || 0;
      const pct = t.songsCompleted > 0 ? Math.round((count / maxRankCount) * 100) : 0;
      return `
        <div class="rank-dist-row rank-${meta.variant}">
          <span class="rank-emblem-sm rank-${meta.variant}">${escapeHtml(meta.letter)}</span>
          <div class="rank-dist-info">
            <span class="rank-dist-title">${escapeHtml(getRankLabel(meta))}</span>
            <span class="rank-dist-rule">${escapeHtml(getRankRule(meta))}</span>
          </div>
          <div class="rank-dist-track">
            <div class="rank-dist-fill" style="width: ${pct}%;"></div>
          </div>
          <span class="rank-dist-count">${count}</span>
        </div>
      `;
    }).join('');

    dom.perfPaneOverview.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card">
          <span class="stat-label">${escapeHtml(i18n.t('statSongsDone'))}</span>
          <span class="kpi-value">${t.songsCompleted}</span>
          <span class="kpi-sub">${snap.uniqueSongsCompleted} ${i18n.getLang() === 'en' ? 'unique' : 'distintas'}</span>
        </div>
        <div class="kpi-card">
          <span class="stat-label">${escapeHtml(i18n.t('statBestScore'))}</span>
          <span class="kpi-value">${escapeHtml(scoring.formatScore(t.bestScore))}</span>
          <span class="kpi-sub">Máx 1,000,000</span>
        </div>
        <div class="kpi-card">
          <span class="stat-label">${escapeHtml(i18n.t('statBestWpm'))}</span>
          <span class="kpi-value">${t.bestWpm}</span>
          <span class="kpi-sub">WPM</span>
        </div>
        <div class="kpi-card">
          <span class="stat-label">${escapeHtml(i18n.t('statAvgAcc'))}</span>
          <span class="kpi-value">${escapeHtml(avgAcc)}</span>
          <span class="kpi-sub">${t.linesCompleted} ${i18n.getLang() === 'en' ? 'lines' : 'líneas'}</span>
        </div>
        <div class="kpi-card">
          <span class="stat-label">${escapeHtml(i18n.t('statStreak'))}</span>
          <span class="kpi-value">${snap.streak.current} ${escapeHtml(i18n.t('daysUnit'))}</span>
          <span class="kpi-sub">${escapeHtml(i18n.t('bestTryLabel'))}: ${snap.streak.best} ${escapeHtml(i18n.t('daysUnit'))}</span>
        </div>
        <div class="kpi-card">
          <span class="stat-label">${escapeHtml(i18n.t('statBestCombo'))}</span>
          <span class="kpi-value">${t.bestCombo}x</span>
          <span class="kpi-sub">Combo</span>
        </div>
      </div>

      <div>
        <p class="section-label" style="margin-bottom: 8px;">${escapeHtml(i18n.t('ranksDistribution'))}</p>
        <div class="rank-dist-list">${rankRowsHtml}</div>
      </div>
    `;

    // 2. Song History Pane: Evolution from 1st Attempt -> Personal Best + Attempt Bars
    const history = profileStore.getSongHistorySorted();
    if (history.length === 0) {
      dom.perfPaneHistory.innerHTML = `<p class="modal-desc">${escapeHtml(i18n.t('historyEmpty'))}</p>`;
    } else {
      dom.perfPaneHistory.innerHTML = `
        <div class="history-list">
          ${history
            .map((song) => {
              const bestRank = scoring.RANK_META[song.bestRankId] || scoring.RANK_META.E;
              const first = song.firstAttempt || song.attempts[0];
              const playCountLabel =
                song.playCount === 1
                  ? `1 ${i18n.t('attemptSingle')}`
                  : `${song.playCount} ${i18n.t('attemptsLabel')}`;

              const wpmGain = (song.bestWpm || 0) - (first?.wpm || 0);
              const accGain = Number(((song.bestAccuracy || 0) - (first?.accuracy || 0)).toFixed(1));
              const deltaChips = [];
              if (song.playCount > 1 && wpmGain > 0) deltaChips.push(`+${wpmGain} WPM`);
              if (song.playCount > 1 && accGain > 0) deltaChips.push(`+${accGain}%`);

              const recentAttempts = (song.attempts || []).slice(-10);
              const barsHtml = recentAttempts
                .map((att, idx) => {
                  const rMeta = scoring.RANK_META[att.rankId] || scoring.RANK_META.E;
                  const hPct = Math.max(20, Math.round(((att.score || 0) / 1000000) * 100));
                  const tip = `#${idx + 1} · ${getRankLabel(rMeta)} · ${scoring.formatScore(att.score)} · ${att.wpm} WPM (${att.accuracy}%)`;
                  return `<span class="attempt-bar rank-${rMeta.variant}" style="height: ${hPct}%;" title="${escapeHtml(tip)}"></span>`;
                })
                .join('');

              return `
                <div class="history-card">
                  <div class="history-top">
                    <div class="history-song-main">
                      <img class="history-thumb" src="${escapeHtml(song.thumbnail || '')}" alt="" loading="lazy" />
                      <div class="history-meta">
                        <span class="history-title">${escapeHtml(song.title)}</span>
                        <span class="history-sub">${escapeHtml(song.author)} · ${escapeHtml(playCountLabel)} · ${escapeHtml(formatShortDate(song.lastPlayedAt))}</span>
                      </div>
                    </div>
                    <div class="history-best-right">
                      <div class="history-score-col">
                        <span class="history-best-score">${escapeHtml(scoring.formatScore(song.bestScore))}</span>
                        <span class="history-best-sub">${song.bestWpm} WPM · ${song.bestAccuracy}%</span>
                      </div>
                      <span class="rank-emblem-sm rank-${bestRank.variant}" title="${escapeHtml(getRankLabel(bestRank))}">${escapeHtml(bestRank.letter)}</span>
                    </div>
                  </div>
                  <div class="history-evolution">
                    <div class="history-compare">
                      <span>${escapeHtml(i18n.t('firstTryLabel'))}: <strong>${first?.wpm ?? 0} WPM · ${first?.accuracy ?? 0}%</strong></span>
                      <span>→</span>
                      <span>${escapeHtml(i18n.t('bestTryLabel'))}: <strong>${song.bestWpm} WPM · ${song.bestAccuracy}%</strong></span>
                      ${deltaChips.map((d) => `<span class="delta-pill">${escapeHtml(d)}</span>`).join('')}
                    </div>
                    <div class="history-bars-actions">
                      <div class="attempt-bars" aria-label="Attempts progression">${barsHtml}</div>
                      ${
                        song.url
                          ? `<button type="button" class="btn-secondary btn-anim" data-history-url="${escapeHtml(song.url)}" style="padding: 5px 11px; font-size: 0.76rem;">▶ ${escapeHtml(i18n.t('playSongBtn'))}</button>`
                          : ''
                      }
                    </div>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    }

    // 3. Backup summary indicator inside #perfPaneBackup
    let summaryBox = document.getElementById('backupSummaryBox');
    if (!summaryBox) {
      summaryBox = document.createElement('div');
      summaryBox.id = 'backupSummaryBox';
      summaryBox.className = 'backup-summary-card';
      dom.perfPaneBackup.insertBefore(summaryBox, dom.perfPaneBackup.firstChild);
    }
    const unlockedTotal = Object.keys(snap.achievements || {}).length;
    summaryBox.innerHTML = `
      <span>🎵 ${escapeHtml(i18n.t('statSongsDone'))}: <strong>${t.songsCompleted}</strong></span>
      <span>🏆 ${escapeHtml(i18n.t('achievements'))}: <strong>${unlockedTotal}</strong></span>
      <span>🔥 ${escapeHtml(i18n.t('statStreak'))}: <strong>${snap.streak.current} ${escapeHtml(i18n.t('daysUnit'))}</strong></span>
    `;

    setPerfTab(state.activePerfTab);
  }

  function renderAchievementsModal() {
    const view = achievementsEngine.getMenuView(profileStore.data.achievements);
    const isEn = i18n.getLang() === 'en';

    const pct =
      view.visibleTotal > 0 ? Math.round((view.visibleUnlocked / view.visibleTotal) * 100) : 0;
    dom.achProgressFill.style.width = `${pct}%`;

    // Strictly hide any mention of Easter Eggs until at least 1 secret is unlocked!
    let subtitle = `${i18n.t('achProgressLabel')}: ${view.visibleUnlocked} / ${view.visibleTotal} (${pct}%)`;
    if (view.secretUnlockedCount > 0) {
      subtitle += ` · 🥚 ${i18n.t('achSecretsFound')}: ${view.secretUnlockedCount}`;
    }
    dom.achHeaderSubtitle.textContent = subtitle;

    if (!view.categories.some((c) => c.id === state.activeAchCategory)) {
      state.activeAchCategory = view.categories[0]?.id || 'first_session';
    }

    dom.achCategoryTabs.innerHTML = view.categories
      .map((cat) => {
        const active = cat.id === state.activeAchCategory ? 'is-active' : '';
        const secretCls = cat.id === 'easter_egg' ? 'is-secret' : '';
        const title = isEn ? cat.titleEn : cat.titleEs;
        const countText =
          cat.id === 'easter_egg'
            ? `🥚 ${cat.unlockedCount}`
            : `${cat.unlockedCount}/${cat.totalCount}`;
        return `
          <button type="button" class="ach-cat-btn btn-anim ${active} ${secretCls}" data-ach-cat="${escapeHtml(cat.id)}">
            <span>${escapeHtml(title)}</span>
            <span class="ach-cat-count">${escapeHtml(countText)}</span>
          </button>
        `;
      })
      .join('');

    const activeCat =
      view.categories.find((c) => c.id === state.activeAchCategory) || view.categories[0];

    if (!activeCat) {
      dom.achCardsContainer.innerHTML = '';
      return;
    }

    dom.achCardsContainer.innerHTML = activeCat.items
      .map((ach) => {
        const stateCls = ach.unlocked ? 'is-unlocked' : 'is-locked';
        const rarityCls = `rarity-${ach.rarity || 'common'}`;
        const dateNote =
          ach.unlocked && ach.unlockedInfo?.unlockedAt
            ? `${i18n.t('achUnlockedTag')} · ${formatShortDate(ach.unlockedInfo.unlockedAt)}`
            : i18n.t('achLockedTag');
        return `
          <div class="ach-card ${stateCls} ${rarityCls}">
            <div class="ach-icon-box">${escapeHtml(ach.icon || '🏆')}</div>
            <div class="ach-body">
              <div class="ach-title-row">
                <span class="ach-title">${escapeHtml(getAchTitle(ach))}</span>
              </div>
              <p class="ach-desc">${escapeHtml(getAchDesc(ach))}</p>
              <span class="ach-meta">${escapeHtml(dateNote)}</span>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderCompanionSvg(colorId, accessoryId) {
    const col = COMPANION_COLORS.find((c) => c.id === colorId) || COMPANION_COLORS[0];
    let accSvg = '';

    if (accessoryId === 'headphones') {
      accSvg = `
        <path d="M12 31C12 17 52 17 52 31" stroke="#1E293B" stroke-width="4.2" stroke-linecap="round" fill="none"/>
        <rect x="7" y="27" width="8" height="15" rx="4" fill="${col.dark}" stroke="#0F172A" stroke-width="1.5"/>
        <rect x="49" y="27" width="8" height="15" rx="4" fill="${col.dark}" stroke="#0F172A" stroke-width="1.5"/>
      `;
    } else if (accessoryId === 'crown') {
      accSvg = `
        <polygon points="20,14 24,5 32,11 40,5 44,14" fill="#FBBF24" stroke="#B45309" stroke-width="1.6" stroke-linejoin="round"/>
      `;
    } else if (accessoryId === 'glasses') {
      accSvg = `
        <rect x="17" y="30" width="12" height="8" rx="2.5" fill="rgba(15,23,42,0.22)" stroke="#0F172A" stroke-width="2"/>
        <rect x="35" y="30" width="12" height="8" rx="2.5" fill="rgba(15,23,42,0.22)" stroke="#0F172A" stroke-width="2"/>
        <line x1="29" y1="34" x2="35" y2="34" stroke="#0F172A" stroke-width="2"/>
      `;
    } else if (accessoryId === 'star') {
      accSvg = `
        <polygon points="47,12 49,17 54,17.5 50,21 51.2,26 47,23.2 42.8,26 44,21 40,17.5 45,17" fill="#FDE047" stroke="#CA8A04" stroke-width="1.4"/>
      `;
    } else {
      // Musical eighth-note pin ('clef')
      accSvg = `
        <g transform="translate(42, 7)">
          <circle cx="5" cy="14" r="3.6" fill="#FBBF24"/>
          <path d="M8 14V3L15 5.5V9L8 6.8" fill="#FBBF24" stroke="#B45309" stroke-width="1" stroke-linejoin="round"/>
        </g>
      `;
    }

    return `
      <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
        <!-- Back Hair -->
        <path d="M13 33C13 17 51 17 51 33L53 50C53 53 48 55 44 53L20 53C16 55 11 53 11 50Z" fill="${col.dark}"/>
        <!-- White Hoodie / Outfit -->
        <path d="M18 48C20 44 44 44 46 48L49 58H15L18 48Z" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.6"/>
        <!-- Face -->
        <rect x="17" y="21" width="30" height="26" rx="12" fill="#FFE4D6"/>
        <!-- Front Bangs -->
        <path d="M15 29C15 15 49 15 49 29C45 23 39 24 35 28C32 22 25 23 22 28C19 25 16 26 15 29Z" fill="${col.hex}"/>
        <!-- Eyes -->
        <ellipse cx="24.5" cy="34.5" rx="2.7" ry="3.3" fill="#0F172A"/>
        <circle cx="25.4" cy="33.3" r="1" fill="#FFFFFF"/>
        <ellipse cx="39.5" cy="34.5" rx="2.7" ry="3.3" fill="#0F172A"/>
        <circle cx="40.4" cy="33.3" r="1" fill="#FFFFFF"/>
        <!-- Blush -->
        <ellipse cx="20.5" cy="38.5" rx="2.6" ry="1.4" fill="#FDA4AF" opacity="0.75"/>
        <ellipse cx="43.5" cy="38.5" rx="2.6" ry="1.4" fill="#FDA4AF" opacity="0.75"/>
        <!-- Smile -->
        <path d="M29 39.5Q32 42.5 35 39.5" stroke="#9A3412" stroke-width="1.9" stroke-linecap="round" fill="none"/>
        ${accSvg}
      </svg>
    `;
  }

  function renderCompanionWidget() {
    const comp = profileStore.data.companion;
    dom.companionWidget.classList.toggle('hidden', comp.visible === false);
    dom.companionBubbleName.textContent = comp.name || 'Aria';
    dom.companionAvatarSvg.innerHTML = renderCompanionSvg(comp.colorId, comp.accessoryId);
  }

  function showCompanionTip() {
    const tips = i18n.getTips();
    if (!tips.length) return;
    state.companionTipIdx = (state.companionTipIdx + 1) % tips.length;
    dom.companionBubbleName.textContent = profileStore.data.companion.name || 'Aria';
    dom.companionBubbleText.textContent = tips[state.companionTipIdx];
    dom.companionBubble.classList.remove('hidden');

    profileStore.incrementCounter('tipsViewed');
    checkAndUnlockAchievements({ event: 'companion_tip' });

    window.clearTimeout(state.companionBubbleTimer);
    state.companionBubbleTimer = window.setTimeout(() => {
      dom.companionBubble.classList.add('hidden');
    }, 7500);
  }

  function renderCompanionCustomizer() {
    const comp = profileStore.data.companion;
    const isEn = i18n.getLang() === 'en';
    dom.companionNameInput.value = comp.name || 'Aria';

    dom.companionColorGrid.innerHTML = COMPANION_COLORS.map((c) => {
      const active = c.id === comp.colorId ? 'is-active' : '';
      const label = isEn ? c.labelEn : c.labelEs;
      return `
        <button
          type="button"
          class="color-swatch btn-anim ${active}"
          style="background: linear-gradient(135deg, ${c.hex}, ${c.dark});"
          data-comp-color="${escapeHtml(c.id)}"
          title="${escapeHtml(label)}"
          aria-label="${escapeHtml(label)}"
        ></button>
      `;
    }).join('');

    dom.companionAccessoryGrid.innerHTML = COMPANION_ACCESSORIES.map((acc) => {
      const active = acc.id === comp.accessoryId ? 'is-active' : '';
      const label = isEn ? acc.labelEn : acc.labelEs;
      return `
        <button type="button" class="font-option btn-anim ${active}" data-comp-acc="${escapeHtml(acc.id)}">
          <span class="font-option-name">${escapeHtml(acc.icon)} ${escapeHtml(label)}</span>
        </button>
      `;
    }).join('');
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
    const liveScore = scoring.calculateScore(stats);
    dom.statLine.textContent = `${stats.lineNumber}/${stats.totalLines}`;
    dom.statScore.textContent = scoring.formatScore(liveScore);
    dom.statCombo.textContent = `${stats.combo}x`;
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
    const fadeStartIdx = Math.ceil(chars.length * 0.5);
    const applyHiddenFade = Boolean(prefs.hiddenMod) && !completed && engine.typedText.length > 0;
    const html = chars
      .map((item, idx) => {
        const cls = ['ch', `ch-${item.state}`];
        if (item.isCursor) cls.push('ch-cursor');
        if (applyHiddenFade && item.state === 'pending' && idx >= fadeStartIdx) {
          cls.push('ch-hidden-fade');
        }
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

  function inspectSearchEasterEggs(rawText, isSubmit = false) {
    const clean = String(rawText || '').trim().toLowerCase();
    if (!clean) return false;

    if (clean === 'sudo' || clean === 'sudo su' || /\bsudo(\s+su)?\b/.test(clean)) {
      checkAndUnlockAchievements({ event: 'sudo_superuser' });
    }
    if (/\b(kashux|kali)\b/.test(clean)) {
      checkAndUnlockAchievements({ event: 'crossover_epico' });
    }
    if (/\b(undertale|megalovania)\b/.test(clean)) {
      checkAndUnlockAchievements({ event: 'undertale_determination' });
    }
    if (isSubmit && /^g{5,}$/i.test(clean)) {
      checkAndUnlockAchievements({ event: 'g_note_black_parade' });
      return true;
    }
    return false;
  }

  function activateCues(source, cues) {
    state.activeSource = source;
    engine.loadCues(cues);
    state.unlockedDuringCurrentRun = [];
    state.restartTimestamps = [];
    state.idleFirst10sChecked = false;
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

  async function loadSongByUrl(rawUrl, options = {}) {
    const trimmed = String(rawUrl || '').trim();
    const gNoteHit = inspectSearchEasterEggs(trimmed, true);

    if (!trimmed) {
      dom.urlErrorMsg.textContent = i18n.t('invalidUrl');
      dom.urlErrorMsg.classList.remove('hidden');
      return;
    }

    if (gNoteHit) {
      dom.urlErrorMsg.textContent = '🎹 When I was a young boy...';
      dom.urlErrorMsg.classList.remove('hidden');
      return;
    }

    // "Retirada Táctica": leaving a song halfway through before finishing it
    if (
      state.song &&
      !engine.isFinished &&
      engine.cues.length > 0 &&
      (engine.completedIndices.size >= 1 || engine.totalKeystrokes >= 15)
    ) {
      profileStore.incrementCounter('abandonedMidSong');
      checkAndUnlockAchievements({ event: 'abandoned_song' });
    }

    dom.urlErrorMsg.classList.add('hidden');
    closeAllModals();

    state.isLoadingSong = true;
    state.loadingClickCount = 0;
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
      state.suddenDeathArmedForVideoId = null;
      state.selectedYtTrackId = data.youtube?.selectedTrackId || null;
      state.selectedLrclibId = data.lrclib?.bestMatch?.id || null;
      state.duration = data.video.duration || 0;
      state.currentTime = 0;
      state.skipOpportunity = null;

      // "DJ Personal": loaded a song not present in main suggested list
      const isSuggested =
        Boolean(options.fromSuggestion) ||
        SUGGESTED_SONGS.some((s) => s.url.includes(data.video.videoId));
      if (!isSuggested) {
        profileStore.incrementCounter('customUrlLoaded');
        checkAndUnlockAchievements({ event: 'custom_url_loaded' });
      }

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
      state.isLoadingSong = false;
      state.loadingClickCount = 0;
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
      state.song.lrclib.bestMatch = data.match;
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
    const trimmed = String(query || '').trim();
    const gNoteHit = inspectSearchEasterEggs(trimmed, true);
    if (!trimmed) return;
    if (gNoteHit) {
      dom.lrclibResultsList.innerHTML = `<p class="modal-desc">🎹 When I was a young boy...</p>`;
      return;
    }
    dom.lrclibResultsList.innerHTML = `<p class="modal-desc">${escapeHtml(i18n.t('loadingSong'))}</p>`;
    try {
      const data = await lyricsClient.searchLrclibHybrid(trimmed, state.duration || 0);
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
      <button type="button" class="song-item btn-anim" data-song-url="${escapeHtml(item.url)}" data-from-suggestion="1">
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
    const now = Date.now();
    state.restartTimestamps = state.restartTimestamps.filter((t) => now - t < 60000);
    state.restartTimestamps.push(now);

    const songMeta = getCurrentSongMeta();
    // "Modo Sudden Death": restarted right after the very first mistake
    if (!engine.isFinished && engine.errorCount === 1) {
      state.suddenDeathArmedForVideoId = songMeta.videoId || songMeta.title;
    } else if (engine.isFinished || engine.errorCount !== 1) {
      state.suddenDeathArmedForVideoId = null;
    }

    profileStore.recordSongRestart(songMeta.videoId, songMeta.title, songMeta.author);

    engine.restart();
    state.unlockedDuringCurrentRun = [];
    state.idleFirst10sChecked = false;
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
    checkAndUnlockAchievements({
      event: 'quick_restart',
      quickRestartCount: state.restartTimestamps.length,
    });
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
    profileStore.incrementCounter('skipsUsed');
    checkAndUnlockAchievements({ event: 'skip_used' });
    dom.typingInput.focus();
  }

  function jumpToLine(index) {
    if (!state.song) return;
    const wasSameLine = index === engine.currentIndex;
    const nav = engine.goToLine(index);
    if (!nav) return;
    dom.typingInput.value = '';
    dom.typingInput.classList.remove('is-error', 'is-completed');
    player.seekTo(nav.seekTime);
    player.play();
    renderTypingArea(true);
    renderStats();
    renderStatusBanner();
    if (wasSameLine) {
      checkAndUnlockAchievements({ event: 'line_replayed' });
    }
    dom.typingInput.focus();
  }

  function processTypingValue(rawValue) {
    if (!state.song || state.isComposing) return;

    const prevStats = engine.getStats();
    const result = engine.handleInput(rawValue, Date.now(), state.currentTime);
    if (result.hadError) {
      dom.typingInput.classList.remove('is-error');
      void dom.typingInput.offsetWidth;
      dom.typingInput.classList.add('is-error');
    } else {
      dom.typingInput.classList.remove('is-error');
    }

    // Track cross-song clean word streak ("Memoria Muscular")
    if (result.wordDelta > 0 || result.wordReset) {
      profileStore.recordWordProgress(result.wordDelta, result.wordReset);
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

    const stats = engine.getStats();
    const shouldCheckLive =
      !result.finishedSong &&
      (result.completedLine ||
        result.hadError ||
        result.wordDelta > 0 ||
        (prevStats.combo < 50 && stats.combo >= 50) ||
        (prevStats.combo < 250 && stats.combo >= 250) ||
        (prevStats.backspaceCount <= 30 && stats.backspaceCount > 30) ||
        (!prevStats.usedCtrlBackspace && stats.usedCtrlBackspace) ||
        (!prevStats.perfectParryTriggered && stats.perfectParryTriggered) ||
        (!prevStats.lastLetterChoke && stats.lastLetterChoke) ||
        (!prevStats.punctualStartTriggered && stats.punctualStartTriggered) ||
        (prevStats.firstCharDelaySec === null && stats.firstCharDelaySec !== null) ||
        (prevStats.peakWpm < 60 && stats.peakWpm >= 60) ||
        (prevStats.peakWpm2s < 100 && stats.peakWpm2s >= 100) ||
        (prevStats.maxConsecutiveFramePerfectLines < 15 &&
          stats.maxConsecutiveFramePerfectLines >= 15));

    if (shouldCheckLive) {
      checkAndUnlockAchievements({
        event: result.completedCleanVerse ? 'clean_verse' : 'typing_progress',
      });
    }

    if (result.finishedSong) {
      const evalRes = scoring.evaluateSession(stats);
      const songMeta = getCurrentSongMeta();
      const nowDate = new Date();
      const songDuration = Math.max(
        state.duration || 0,
        state.song.video?.duration || 0,
        engine.getSongDurationEstimate()
      );

      const recordRes = profileStore.recordCompletedSong({
        videoId: songMeta.videoId,
        title: songMeta.title,
        author: songMeta.author,
        lrclibArtist: songMeta.lrclibArtist,
        lrclibTrack: songMeta.lrclibTrack,
        thumbnail: songMeta.thumbnail,
        duration: songDuration,
        score: evalRes.score,
        rankId: evalRes.rankId,
        rankTier: evalRes.rank.tier,
        wpm: stats.wpm,
        accuracyExact: stats.accuracyExact,
        maxCombo: stats.maxCombo,
        errorCount: stats.errorCount,
        karaokePauseCount: stats.karaokePauseCount,
        completedCount: stats.completedCount,
        wordsCompletedCount: stats.wordsCompletedCount,
        activeTypingMs: stats.activeTypingMs,
        cleanAccentedChars: stats.cleanAccentedChars,
        playbackRate: prefs.playbackRate,
        nowDate,
      });

      const songKey = songMeta.videoId || songMeta.title;
      const suddenDeathArmed =
        Boolean(state.suddenDeathArmedForVideoId) &&
        state.suddenDeathArmedForVideoId === songKey;
      state.suddenDeathArmedForVideoId = null;

      const songTotalTries =
        (Number(recordRes.songRecord?.playCount) || 0) +
        (Number(recordRes.songRecord?.restartsCount) || 0);

      const fullSession = {
        ...stats,
        ...evalRes,
        finishedSong: true,
        songDuration,
        playbackRate: prefs.playbackRate,
        fontSize: prefs.fontSize,
        hiddenModActive: Boolean(prefs.hiddenMod),
        oneHandHonorActive: Boolean(prefs.oneHandHonor),
        suddenDeathArmed,
        songTotalTries,
        isFirstAttempt: recordRes.isFirstAttempt,
        beatPreviousRecord: recordRes.beatPreviousRecord,
        beatPreviousWpm: recordRes.beatPreviousWpm,
        prevBestWpm: recordRes.prevBestWpm,
        wpmGainOverPrevBest: recordRes.wpmGainOverPrevBest,
        aveFenixTriggered: recordRes.aveFenixTriggered,
        matchupDominadoTriggered: recordRes.matchupDominadoTriggered,
      };

      checkAndUnlockAchievements({
        event: 'song_finished',
        session: fullSession,
        songMeta,
        nowDate,
      });

      dom.completeSongName.textContent = songMeta.title || state.song.video.title;
      dom.summaryRankBadge.className = `rank-emblem rank-${evalRes.rank.variant}`;
      dom.summaryRankBadge.textContent = evalRes.rank.letter;
      dom.summaryRankTitle.textContent = getRankLabel(evalRes.rank);
      dom.summaryScore.textContent = scoring.formatScore(evalRes.score);

      const badges = [];
      if (recordRes.beatPreviousRecord) {
        badges.push(`<span class="result-pill gold">★ ${escapeHtml(i18n.t('newRecordBadge'))}</span>`);
      }
      if (evalRes.fullCombo) {
        badges.push(`<span class="result-pill">${escapeHtml(i18n.t('fullComboBadge'))}</span>`);
      }
      if (evalRes.zeroPauses && evalRes.completedAllLines) {
        badges.push(`<span class="result-pill">${escapeHtml(i18n.t('zeroPausesBadge'))}</span>`);
      }
      dom.summaryBadgesRow.innerHTML = badges.join('');

      dom.summaryWpm.textContent = String(stats.wpm);
      dom.summaryAccuracy.textContent = `${stats.accuracyExact}%`;
      dom.summaryCombo.textContent = `${stats.maxCombo}x`;
      dom.summaryPauses.textContent = String(stats.karaokePauseCount);
      dom.summaryErrors.textContent = String(stats.errorCount);

      if (state.unlockedDuringCurrentRun.length > 0) {
        dom.summaryUnlockedBlock.classList.remove('hidden');
        dom.summaryUnlockedList.innerHTML = state.unlockedDuringCurrentRun
          .map(
            (ach) => `
            <div class="ach-mini-item">
              <span class="ach-mini-icon">${escapeHtml(ach.icon || '🏆')}</span>
              <div class="ach-mini-text">
                <span class="ach-mini-title">${escapeHtml(getAchTitle(ach))}</span>
                <span class="ach-mini-desc">${escapeHtml(getAchDesc(ach))}</span>
              </div>
            </div>
          `
          )
          .join('');
      } else {
        dom.summaryUnlockedBlock.classList.add('hidden');
        dom.summaryUnlockedList.innerHTML = '';
      }

      openModal(dom.completeModal);
    }
  }

  // =========================================================================
  // Hidden Easter Egg Detectors (Search, Idle, Offline, Selection, Combos)
  // =========================================================================

  function attachSearchEasterEggs(inputEl) {
    if (!inputEl) return;
    let prevValue = '';
    let singleBackspaceStreak = 0;
    let peakTextBeforeDelete = '';
    let ctrlZDeletedWord = '';
    let lastKeyWasPlainBackspace = false;

    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        lastKeyWasPlainBackspace = true;
      } else {
        lastKeyWasPlainBackspace = false;
      }
    });

    inputEl.addEventListener('input', () => {
      const val = inputEl.value;
      inspectSearchEasterEggs(val, false);

      if (val.length > prevValue.length) {
        singleBackspaceStreak = 0;
        if (val.length >= peakTextBeforeDelete.length) {
          peakTextBeforeDelete = val;
        }
      } else if (val.length < prevValue.length) {
        const diff = prevValue.length - val.length;
        if (diff === 1 && lastKeyWasPlainBackspace) {
          singleBackspaceStreak += 1;
          if (val.length === 0) {
            // "Modo Pánico": erased >= 12 chars one-by-one with Backspace
            if (singleBackspaceStreak >= 12) {
              checkAndUnlockAchievements({ event: 'panic_mode_delete' });
            }
            // "Ctrl+Z en la vida real": typed a long word (>=8 chars), deleted char-by-char, retyped identical word, deleted char-by-char again
            const deletedTrimmed = peakTextBeforeDelete.trim().toLowerCase();
            if (deletedTrimmed.length >= 8 && singleBackspaceStreak >= deletedTrimmed.length) {
              if (ctrlZDeletedWord && ctrlZDeletedWord === deletedTrimmed) {
                checkAndUnlockAchievements({ event: 'irl_ctrl_z' });
                ctrlZDeletedWord = '';
              } else {
                ctrlZDeletedWord = deletedTrimmed;
              }
            }
            singleBackspaceStreak = 0;
            peakTextBeforeDelete = '';
          }
        } else {
          // Used Ctrl+Backspace or Select-All + Delete
          singleBackspaceStreak = 0;
          if (val.length === 0) {
            peakTextBeforeDelete = '';
            ctrlZDeletedWord = '';
          }
        }
      }

      prevValue = val;
    });
  }

  function recordUserActivity() {
    state.lastActivityAt = Date.now();
    if (!dom.completeModal.classList.contains('hidden')) {
      state.resultsIdleStartAt = Date.now();
    }
  }

  ['mousemove', 'mousedown', 'keydown', 'touchstart', 'wheel'].forEach((evtName) => {
    window.addEventListener(evtName, recordUserActivity, { passive: true });
  });

  // Periodic Idle Watcher (Home screen 10m/20m/30m/60m & Results screen 30s)
  window.setInterval(() => {
    const now = Date.now();

    if (!dom.completeModal.classList.contains('hidden') && state.resultsIdleStartAt) {
      if (now - state.resultsIdleStartAt >= 30000) {
        checkAndUnlockAchievements({ event: 'celebrate_30s' });
      }
      return;
    }

    const onMainMenu = !state.song && !isAnyModalOpen();
    if (onMainMenu) {
      const idleMs = now - state.lastActivityAt;
      if (idleMs >= 10 * 60 * 1000) checkAndUnlockAchievements({ event: 'idle_10m' });
      if (idleMs >= 20 * 60 * 1000) checkAndUnlockAchievements({ event: 'idle_20m' });
      if (idleMs >= 30 * 60 * 1000) checkAndUnlockAchievements({ event: 'idle_30m' });
      if (idleMs >= 60 * 60 * 1000) checkAndUnlockAchievements({ event: 'idle_60m' });
    }
  }, 5000);

  // "Desconexión de la Matrix": going offline mid-song
  window.addEventListener('offline', () => {
    if (state.song && !engine.isFinished && engine.cues.length > 0) {
      checkAndUnlockAchievements({ event: 'matrix_disconnect' });
    }
  });

  // "¿Qué estás haciendo?": selecting the exact same text with mouse > 5 times in a row
  document.addEventListener('mouseup', () => {
    const sel = String(window.getSelection ? window.getSelection().toString() : '').trim();
    if (sel.length < 2) return;
    if (sel === state.lastSelectionText) {
      state.sameSelectionStreak += 1;
      if (state.sameSelectionStreak > 5) {
        checkAndUnlockAchievements({ event: 'what_are_you_doing' });
      }
    } else {
      state.lastSelectionText = sel;
      state.sameSelectionStreak = 1;
    }
  });

  // "Insistencia": clicking 10 times in a row while the app is loading
  function registerLoadingClick() {
    if (!state.isLoadingSong && dom.loadingOverlay.classList.contains('hidden')) return;
    state.loadingClickCount += 1;
    if (state.loadingClickCount >= 10) {
      checkAndUnlockAchievements({ event: 'insistence' });
    }
  }
  dom.loadingOverlay.addEventListener('click', registerLoadingClick);
  if (dom.btnLoadSong) dom.btnLoadSong.addEventListener('click', registerLoadingClick);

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

  function openPerformanceModal(initialTab) {
    if (initialTab) state.activePerfTab = initialTab;
    renderPerformanceModal();
    openModal(dom.performanceModal);
  }

  function openAchievementsModal() {
    renderAchievementsModal();
    openModal(dom.achievementsModal);
  }

  function openCompanionModal() {
    renderCompanionCustomizer();
    openModal(dom.companionModal);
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

  // Mini playback controls & Volume ("Audiófilo")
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
    markUiCustomized();
  });

  if (dom.volumeSlider) {
    dom.volumeSlider.addEventListener('input', (e) => {
      const vol = parseInt(e.target.value, 10);
      if (vol > 0) state.lastVolumeBeforeMute = vol;
      player.setVolume(vol);
    });
  }
  if (dom.btnMuteToggle) {
    dom.btnMuteToggle.addEventListener('click', () => {
      const current = player.getVolume();
      if (current > 0) {
        state.lastVolumeBeforeMute = current;
        player.setVolume(0);
      } else {
        player.setVolume(state.lastVolumeBeforeMute || 100);
      }
    });
  }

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
      if (idx > 0 || engine.completedIndices.size > 0) {
        engine.markManualSeek();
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
  dom.typingInput.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace' && (e.ctrlKey || e.metaKey)) {
      engine.recordCtrlBackspace();
      checkAndUnlockAchievements({ event: 'ctrl_backspace' });
    }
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
      markUiCustomized();
      showToast(`${i18n.t('autoSkipLabel')}: ${prefs.autoSkip ? 'ON' : 'OFF'}`);
    }
  });
  dom.dockPerformance.addEventListener('click', () => openPerformanceModal());
  dom.dockAchievements.addEventListener('click', openAchievementsModal);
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
    markUiCustomized();
  });
  dom.dockTheme.addEventListener('click', () => {
    applyTheme(prefs.theme === 'dark' ? 'light' : 'dark');
    profileStore.incrementCounter('themeSwitches');
    checkAndUnlockAchievements({ event: 'theme_switched' });
    markUiCustomized();
  });
  dom.dockSettings.addEventListener('click', () => {
    applySettingsUI();
    openModal(dom.settingsModal);
  });

  // Performance, History & Manual Backup Modal Events
  dom.perfTabOverviewBtn.addEventListener('click', () => setPerfTab('overview'));
  dom.perfTabHistoryBtn.addEventListener('click', () => setPerfTab('history'));
  dom.perfTabBackupBtn.addEventListener('click', () => setPerfTab('backup'));

  dom.perfPaneHistory.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-history-url]');
    if (btn) {
      const url = btn.getAttribute('data-history-url');
      if (url) loadSongByUrl(url);
    }
  });

  dom.btnExportBackup.addEventListener('click', () => {
    const json = profileStore.exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dayStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `musicly-respaldo-${dayStr}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(i18n.t('backupExportedMsg'));
  });

  dom.btnImportBackup.addEventListener('click', () => {
    dom.backupFileInput.click();
  });

  dom.backupFileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      profileStore.importBackupJson(text);
      updateAchievementsDockBadge();
      renderCompanionWidget();
      renderPerformanceModal();
      showToast(i18n.t('backupImportedMsg'));
    } catch {
      showToast(i18n.t('backupImportError'), 4200);
    } finally {
      e.target.value = '';
    }
  });

  // Achievements Modal Events
  dom.achCategoryTabs.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ach-cat]');
    if (!btn) return;
    state.activeAchCategory = btn.getAttribute('data-ach-cat');
    renderAchievementsModal();
  });

  // Companion Widget & Customizer Events (+ "Click the circles!" rapid click Easter Egg)
  dom.btnCompanionTip.addEventListener('click', () => {
    const now = Date.now();
    state.companionRapidClicks = state.companionRapidClicks.filter((t) => now - t < 10000);
    state.companionRapidClicks.push(now);
    if (state.companionRapidClicks.length > 30) {
      checkAndUnlockAchievements({ event: 'click_the_circles' });
    }
    showCompanionTip();
  });
  dom.companionBubble.addEventListener('click', () => {
    dom.companionBubble.classList.add('hidden');
  });
  dom.btnCustomizeCompanion.addEventListener('click', openCompanionModal);

  dom.companionNameInput.addEventListener('input', (e) => {
    const trimmed = e.target.value.trim().slice(0, 18);
    profileStore.updateCompanion({ name: trimmed || 'Aria' });
    renderCompanionWidget();
    markUiCustomized();
  });

  dom.companionColorGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-comp-color]');
    if (!btn) return;
    profileStore.updateCompanion({ colorId: btn.getAttribute('data-comp-color') });
    renderCompanionCustomizer();
    renderCompanionWidget();
    markUiCustomized();
  });

  dom.companionAccessoryGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-comp-acc]');
    if (!btn) return;
    profileStore.updateCompanion({ accessoryId: btn.getAttribute('data-comp-acc') });
    renderCompanionCustomizer();
    renderCompanionWidget();
    markUiCustomized();
  });

  // URL Modal Events + Search Easter Eggs
  attachSearchEasterEggs(dom.youtubeUrlInput);
  attachSearchEasterEggs(dom.lrclibSearchInput);

  dom.urlForm.addEventListener('submit', (e) => {
    e.preventDefault();
    loadSongByUrl(dom.youtubeUrlInput.value, { fromSuggestion: false });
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
      const fromSuggestion = songBtn.getAttribute('data-from-suggestion') === '1';
      dom.youtubeUrlInput.value = url;
      loadSongByUrl(url, { fromSuggestion });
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

  // Typography Modal Events ("A Mi Estilo")
  dom.fontOptionsGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-font-id]');
    if (!btn) return;
    prefs.fontId = btn.getAttribute('data-font-id');
    applyTypography();
    markUiCustomized();
  });

  dom.fontSizeSlider.addEventListener('input', (e) => {
    prefs.fontSize = parseInt(e.target.value, 10) || 30;
    applyTypography();
    markUiCustomized();
  });

  dom.btnFontSmaller.addEventListener('click', () => {
    prefs.fontSize = Math.max(20, prefs.fontSize - 2);
    applyTypography();
    markUiCustomized();
  });

  dom.btnFontLarger.addEventListener('click', () => {
    prefs.fontSize = Math.min(46, prefs.fontSize + 2);
    applyTypography();
    markUiCustomized();
  });

  // Settings Modal Events
  dom.speedPills.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-speed]');
    if (!btn) return;
    prefs.playbackRate = parseFloat(btn.getAttribute('data-speed')) || 1;
    applySettingsUI();
    markUiCustomized();
  });

  dom.toggleKaraokePause.addEventListener('change', (e) => {
    prefs.karaokePause = e.target.checked;
    applySettingsUI();
    markUiCustomized();
  });

  dom.toggleAutoSkip.addEventListener('change', (e) => {
    prefs.autoSkip = e.target.checked;
    applySettingsUI();
    markUiCustomized();
  });

  dom.gapThresholdSlider.addEventListener('input', (e) => {
    prefs.gapThreshold = parseInt(e.target.value, 10) || 6;
    applySettingsUI();
    markUiCustomized();
  });

  dom.toggleNextPreview.addEventListener('change', (e) => {
    prefs.showNextPreview = e.target.checked;
    applySettingsUI();
    markUiCustomized();
  });

  dom.toggleShowCompanion.addEventListener('change', (e) => {
    profileStore.updateCompanion({ visible: e.target.checked });
    renderCompanionWidget();
    markUiCustomized();
  });

  if (dom.toggleHiddenMod) {
    dom.toggleHiddenMod.addEventListener('change', (e) => {
      prefs.hiddenMod = e.target.checked;
      applySettingsUI();
      markUiCustomized();
    });
  }

  if (dom.toggleOneHandMode) {
    dom.toggleOneHandMode.addEventListener('change', (e) => {
      prefs.oneHandHonor = e.target.checked;
      applySettingsUI();
      markUiCustomized();
    });
  }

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
  ALL_MODALS.forEach((backdrop) => {
    if (!backdrop) return;
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeAllModals();
    });
  });

  // Global Keyboard Shortcuts + Key-Mash / Home-Screen Easter Eggs
  document.addEventListener('keyup', (e) => {
    state.pressedKeys.delete(e.code || e.key);
  });
  window.addEventListener('blur', () => {
    state.pressedKeys.clear();
  });

  document.addEventListener('keydown', (e) => {
    const now = Date.now();

    // "¿Gato en el teclado?": >8 simultaneous keys (or >=8 distinct keys mashed in <180ms) mid-song
    if (state.song && !engine.isFinished && !isAnyModalOpen()) {
      const code = e.code || e.key;
      state.pressedKeys.add(code);
      state.recentKeyHits = state.recentKeyHits.filter((h) => now - h.t < 180);
      state.recentKeyHits.push({ code, t: now });
      const distinctBurst = new Set(state.recentKeyHits.map((h) => h.code)).size;
      if (state.pressedKeys.size > 8 || distinctBurst > 8) {
        checkAndUnlockAchievements({ event: 'cat_on_keyboard' });
      }
    }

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

    // Home-screen Easter Eggs: "Hadouken!" (Down, Right, P) & "Apertura Clásica" (e4)
    const activeTag = document.activeElement?.tagName;
    const typingInField = activeTag === 'INPUT' || activeTag === 'TEXTAREA';
    if (!state.song && !typingInField && !e.ctrlKey && !e.altKey && !e.metaKey) {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      state.hadoukenBuffer = state.hadoukenBuffer.filter((item) => now - item.t < 1600);
      state.hadoukenBuffer.push({ k, t: now });
      const seq = state.hadoukenBuffer.slice(-3).map((x) => x.k);
      if (seq.length === 3 && seq[0] === 'ArrowDown' && seq[1] === 'ArrowRight' && seq[2] === 'p') {
        checkAndUnlockAchievements({ event: 'hadouken' });
        state.hadoukenBuffer = [];
      }

      if (e.key.length === 1) {
        state.homeCharBuffer = state.homeCharBuffer.filter((item) => now - item.t < 1600);
        state.homeCharBuffer.push({ k, t: now });
        const typedStr = state.homeCharBuffer.map((x) => x.k).join('');
        if (typedStr.endsWith('e4')) {
          checkAndUnlockAchievements({ event: 'chess_e4' });
          state.homeCharBuffer = [];
        }
      }
    }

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
  updateAchievementsDockBadge();
  renderCompanionWidget();
  renderStats();
})();
