(function (global) {
  'use strict';

  const PROFILE_STORAGE_KEY = 'musicly_user_profile_v1';
  const SCHEMA_VERSION = 1;

  function toLocalDateKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function daysBetweenDateKeys(keyA, keyB) {
    if (!keyA || !keyB) return NaN;
    const [y1, m1, d1] = keyA.split('-').map(Number);
    const [y2, m2, d2] = keyB.split('-').map(Number);
    const utc1 = Date.UTC(y1, m1 - 1, d1);
    const utc2 = Date.UTC(y2, m2 - 1, d2);
    return Math.round((utc2 - utc1) / 86400000);
  }

  function createDefaultProfile() {
    return {
      schemaVersion: SCHEMA_VERSION,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      totals: {
        songsCompleted: 0,
        linesCompleted: 0,
        charsTyped: 0,
        cleanAccentedChars: 0,
        bestScore: 0,
        bestWpm: 0,
        bestCombo: 0,
        totalScoreSum: 0,
        totalWpmSum: 0,
        totalAccuracySum: 0,
      },
      counters: {
        skipsUsed: 0,
        tipsViewed: 0,
        themeSwitches: 0,
        accentedSongsCompleted: 0,
        nonAccentedSongsCompleted: 0,
      },
      streak: {
        current: 0,
        best: 0,
        lastDate: null,
        activeDays: [],
      },
      ranksCount: {
        SS_PLATINUM: 0,
        SS_GOLD: 0,
        S_PLATINUM: 0,
        S_GOLD: 0,
        A: 0,
        B: 0,
        C: 0,
        D: 0,
        E: 0,
      },
      songs: {},
      achievements: {},
      companion: {
        visible: true,
        name: 'Aria',
        colorId: 'azure',
        accessoryId: 'clef',
      },
    };
  }

  function sanitizeProfile(raw) {
    const base = createDefaultProfile();
    if (!raw || typeof raw !== 'object') return base;

    return {
      schemaVersion: SCHEMA_VERSION,
      createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : base.createdAt,
      updatedAt: new Date().toISOString(),
      totals: { ...base.totals, ...(raw.totals || {}) },
      counters: { ...base.counters, ...(raw.counters || {}) },
      streak: {
        current: Number(raw.streak?.current) || 0,
        best: Number(raw.streak?.best) || 0,
        lastDate: raw.streak?.lastDate || null,
        activeDays: Array.isArray(raw.streak?.activeDays)
          ? raw.streak.activeDays.slice(-90)
          : [],
      },
      ranksCount: { ...base.ranksCount, ...(raw.ranksCount || {}) },
      songs: raw.songs && typeof raw.songs === 'object' ? raw.songs : {},
      achievements:
        raw.achievements && typeof raw.achievements === 'object' ? raw.achievements : {},
      companion: { ...base.companion, ...(raw.companion || {}) },
    };
  }

  class ProfileStore {
    constructor(storage) {
      this.storage =
        storage !== undefined
          ? storage
          : typeof localStorage !== 'undefined'
            ? localStorage
            : null;
      this.data = this.load();
    }

    load() {
      if (!this.storage) return createDefaultProfile();
      try {
        const raw = this.storage.getItem(PROFILE_STORAGE_KEY);
        if (!raw) return createDefaultProfile();
        return sanitizeProfile(JSON.parse(raw));
      } catch {
        return createDefaultProfile();
      }
    }

    save() {
      this.data.updatedAt = new Date().toISOString();
      if (!this.storage) return;
      try {
        this.storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(this.data));
      } catch {
        // Ignore storage quota errors
      }
    }

    getSnapshot() {
      return {
        ...this.data,
        uniqueSongsCompleted: Object.values(this.data.songs).filter(
          (s) => Array.isArray(s.attempts) && s.attempts.length > 0
        ).length,
      };
    }

    incrementCounter(counterName) {
      if (typeof this.data.counters[counterName] === 'number') {
        this.data.counters[counterName] += 1;
        this.save();
      }
    }

    updateCompanion(patch = {}) {
      this.data.companion = {
        ...this.data.companion,
        ...patch,
      };
      this.save();
      return this.data.companion;
    }

    updateStreak(nowDate = new Date()) {
      const today = toLocalDateKey(nowDate);
      const last = this.data.streak.lastDate;

      if (last === today) {
        return;
      }

      if (!last) {
        this.data.streak.current = 1;
      } else {
        const diff = daysBetweenDateKeys(last, today);
        if (diff === 1) {
          this.data.streak.current += 1;
        } else if (diff > 1) {
          this.data.streak.current = 1;
        }
      }

      if (this.data.streak.current > this.data.streak.best) {
        this.data.streak.best = this.data.streak.current;
      }
      this.data.streak.lastDate = today;
      if (!this.data.streak.activeDays.includes(today)) {
        this.data.streak.activeDays.push(today);
        if (this.data.streak.activeDays.length > 90) {
          this.data.streak.activeDays = this.data.streak.activeDays.slice(-90);
        }
      }
    }

    /**
     * Records a completed song session, computes whether personal best was beaten,
     * and persists history & progression over time.
     */
    recordCompletedSong({
      videoId,
      title,
      author,
      lrclibArtist,
      lrclibTrack,
      thumbnail,
      score,
      rankId,
      rankTier,
      wpm,
      accuracyExact,
      maxCombo,
      errorCount,
      karaokePauseCount,
      completedCount,
      cleanAccentedChars,
      playbackRate,
      nowDate = new Date(),
    }) {
      const key = videoId || `${title}::${author}`;
      const existing = this.data.songs[key];
      const hadPreviousAttempts = Boolean(existing && existing.attempts?.length > 0);
      const prevBestScore = existing?.bestScore || 0;
      const prevBestWpm = existing?.bestWpm || 0;

      const beatPreviousRecord =
        hadPreviousAttempts && (score > prevBestScore || wpm > prevBestWpm);

      const attempt = {
        at: nowDate.toISOString(),
        score,
        rankId,
        wpm,
        accuracy: accuracyExact,
        maxCombo,
        errors: errorCount,
        pauses: karaokePauseCount,
        speed: playbackRate || 1,
      };

      if (!existing) {
        this.data.songs[key] = {
          videoId,
          title: title || 'YouTube',
          author: author || 'YouTube',
          lrclibArtist: lrclibArtist || '',
          lrclibTrack: lrclibTrack || '',
          thumbnail: thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          url: videoId ? `https://www.youtube.com/watch?v=${videoId}` : '',
          playCount: 1,
          firstPlayedAt: attempt.at,
          lastPlayedAt: attempt.at,
          firstAttempt: attempt,
          bestScore: score,
          bestRankId: rankId,
          bestRankTier: rankTier || 1,
          bestWpm: wpm,
          bestAccuracy: accuracyExact,
          bestCombo: maxCombo,
          attempts: [attempt],
        };
      } else {
        existing.title = title || existing.title;
        existing.author = author || existing.author;
        existing.lrclibArtist = lrclibArtist || existing.lrclibArtist;
        existing.lrclibTrack = lrclibTrack || existing.lrclibTrack;
        existing.playCount = (existing.playCount || 0) + 1;
        existing.lastPlayedAt = attempt.at;
        existing.attempts = [...(existing.attempts || []), attempt].slice(-25);

        if (score >= (existing.bestScore || 0)) {
          existing.bestScore = score;
        }
        if ((rankTier || 0) >= (existing.bestRankTier || 0)) {
          existing.bestRankTier = rankTier || existing.bestRankTier;
          existing.bestRankId = rankId;
        }
        if (wpm > (existing.bestWpm || 0)) {
          existing.bestWpm = wpm;
        }
        if (accuracyExact > (existing.bestAccuracy || 0)) {
          existing.bestAccuracy = accuracyExact;
        }
        if (maxCombo > (existing.bestCombo || 0)) {
          existing.bestCombo = maxCombo;
        }
      }

      // Global totals
      this.data.totals.songsCompleted += 1;
      this.data.totals.linesCompleted += Number(completedCount) || 0;
      this.data.totals.cleanAccentedChars += Number(cleanAccentedChars) || 0;
      this.data.totals.totalScoreSum += Number(score) || 0;
      this.data.totals.totalWpmSum += Number(wpm) || 0;
      this.data.totals.totalAccuracySum += Number(accuracyExact) || 0;

      if (score > this.data.totals.bestScore) this.data.totals.bestScore = score;
      if (wpm > this.data.totals.bestWpm) this.data.totals.bestWpm = wpm;
      if (maxCombo > this.data.totals.bestCombo) this.data.totals.bestCombo = maxCombo;

      if ((cleanAccentedChars || 0) >= 3) {
        this.data.counters.accentedSongsCompleted += 1;
      } else {
        this.data.counters.nonAccentedSongsCompleted += 1;
      }

      if (this.data.ranksCount[rankId] !== undefined) {
        this.data.ranksCount[rankId] += 1;
      }

      this.updateStreak(nowDate);
      this.save();

      return {
        beatPreviousRecord,
        hadPreviousAttempts,
        prevBestScore,
        prevBestWpm,
        songRecord: this.data.songs[key],
      };
    }

    unlockAchievements(achievementsList, songTitle = '') {
      if (!Array.isArray(achievementsList) || achievementsList.length === 0) return [];
      const newlySaved = [];
      const nowIso = new Date().toISOString();

      for (const ach of achievementsList) {
        if (!ach || !ach.id || this.data.achievements[ach.id]) continue;
        this.data.achievements[ach.id] = {
          unlockedAt: nowIso,
          songTitle: songTitle || '',
        };
        newlySaved.push(ach);
      }

      if (newlySaved.length > 0) {
        this.save();
      }
      return newlySaved;
    }

    getSongHistorySorted() {
      return Object.values(this.data.songs)
        .filter((s) => Array.isArray(s.attempts) && s.attempts.length > 0)
        .sort((a, b) => String(b.lastPlayedAt || '').localeCompare(String(a.lastPlayedAt || '')));
    }

    exportBackupJson() {
      const payload = {
        app: 'Musicly',
        backupFormat: 1,
        exportedAt: new Date().toISOString(),
        profile: this.data,
      };
      return JSON.stringify(payload, null, 2);
    }

    importBackupJson(jsonString) {
      let parsed;
      try {
        parsed = JSON.parse(jsonString);
      } catch {
        throw new Error('INVALID_JSON');
      }

      const rawProfile =
        parsed && parsed.app === 'Musicly' && parsed.profile
          ? parsed.profile
          : parsed && parsed.schemaVersion
            ? parsed
            : null;

      if (!rawProfile || typeof rawProfile !== 'object') {
        throw new Error('INVALID_BACKUP_FORMAT');
      }

      this.data = sanitizeProfile(rawProfile);
      this.save();
      return this.getSnapshot();
    }
  }

  const exported = {
    PROFILE_STORAGE_KEY,
    createDefaultProfile,
    ProfileStore,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    global.MusiclyProfileStore = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
