(function (global) {
  'use strict';

  const ACCENTED_CHAR_RE = /[áéíóúñüÁÉÍÓÚÑÜ]/;

  /**
   * Core karaoke typing state machine for Musicly.
   *
   * Responsibilities:
   * - Strict character-by-character comparison (preserving case, apostrophes, accents, punctuation)
   * - Live WPM, exact accuracy, combo, and osu!mania-style score counters
   * - Karaoke timing window: auto-pauses when currentTime reaches end of current phrase,
   *   and auto-resumes as soon as the user finishes typing the phrase
   * - Intro and long instrumental gap detection + manual or automatic skip computation
   */
  class TypingEngine {
    constructor(options = {}) {
      this.karaokePauseEnabled = options.karaokePauseEnabled ?? true;
      this.autoSkipEnabled = options.autoSkipEnabled ?? false;
      this.gapThresholdSec = options.gapThresholdSec ?? 5.5;
      this.skipLeadInSec = options.skipLeadInSec ?? 1.4;

      this.cues = [];
      this.resetState();
    }

    resetLineTrackers() {
      this.currentLineHadPause = false;
      this.currentLinePauseCount = 0;
      this.currentLineErrors = 0;
      this.currentLineStarted = false;
      this.currentLineStartedAtMs = null;
      this.currentLineStartedOnBeat = false;
      this.currentWordHadError = false;
      this.firstTryCleanPositions = new Set();
      this.mistakenPositions = new Set();
    }

    resetState() {
      this.currentIndex = 0;
      this.typedText = '';
      this.completedIndices = new Set();
      this.isKaraokePaused = false;
      this.isFinished = false;

      this.totalKeystrokes = 0;
      this.correctKeystrokes = 0;
      this.errorCount = 0;
      this.completedChars = 0;
      this.activeTypingMs = 0;
      this.lastKeystrokeAt = null;
      this.currentSongTime = 0;

      this.combo = 0;
      this.maxCombo = 0;
      this.comboUnitsSum = 0;

      this.karaokePauseCount = 0;
      this.cleanLinesCount = 0;
      this.noPauseLinesCount = 0;
      this.consecutiveNoPauseLines = 0;
      this.maxConsecutiveNoPauseLines = 0;
      this.cleanAccentedChars = 0;

      // Extended telemetry for achievements
      this.backspaceCount = 0;
      this.usedCtrlBackspace = false;
      this.resilienceTriggered = false;
      this.lastLetterChoke = false;

      this.wordsCompletedCount = 0;
      this.consecutiveCleanWords = 0;
      this.maxConsecutiveCleanWords = 0;
      this.sessionWordEvents = []; // track clean/dirty word completions for global streak

      this.recentCorrectTimestamps = [];
      this.peakWpm = 0;
      this.peakWpm2s = 0;
      this.lineWpms = [];
      this.wpmBeforeLast10s = null;

      this.lastErrorAtMs = null;
      this.lastErrorIndex = -1;
      this.lastErrorSongTime = -1;
      this.perfectParryTriggered = false;

      this.firstCharTimeOnSong = null;
      this.firstCharDelaySec = null;
      this.punctualStartTriggered = false;
      this.consecutiveFramePerfectLines = 0;
      this.maxConsecutiveFramePerfectLines = 0;

      this.evoMoment37Triggered = false;
      this.clutchSaveBeforePause = false;
      this.earlyFinishedLines = 0;
      this.idleFirst10sTriggered = false;

      this.usedManualNavigation = false;
      this.replayedAnyLine = false;
      this.lastReplayedIndex = -1;
      this.consecutiveSameLineReplays = 0;
      this.maxSameLineReplays = 0;

      this.autoSkippedTargets = new Set();
      this.resetLineTrackers();
    }

    loadCues(cues) {
      this.cues = Array.isArray(cues) ? cues.slice() : [];
      this.resetState();
    }

    restart() {
      this.resetState();
    }

    setOptions(opts = {}) {
      if (typeof opts.karaokePauseEnabled === 'boolean') {
        this.karaokePauseEnabled = opts.karaokePauseEnabled;
      }
      if (typeof opts.autoSkipEnabled === 'boolean') {
        this.autoSkipEnabled = opts.autoSkipEnabled;
      }
      if (Number.isFinite(opts.gapThresholdSec)) {
        this.gapThresholdSec = Math.max(3, Math.min(20, opts.gapThresholdSec));
      }
    }

    getCurrentCue() {
      return this.cues[this.currentIndex] || null;
    }

    getNextCue() {
      return this.cues[this.currentIndex + 1] || null;
    }

    isCurrentLineCompleted() {
      return this.completedIndices.has(this.currentIndex);
    }

    getTotalTargetChars() {
      let sum = 0;
      for (const cue of this.cues) {
        sum += (cue?.text || '').length;
      }
      return sum;
    }

    getSongDurationEstimate() {
      if (!this.cues.length) return 0;
      return this.cues[this.cues.length - 1].endTime || 0;
    }

    recordCtrlBackspace() {
      if (this.typedText.length >= 2) {
        this.usedCtrlBackspace = true;
      }
    }

    recordExternalPause() {
      if (!this.isCurrentLineCompleted() && this.getCurrentCue()) {
        this.currentLinePauseCount += 1;
      }
    }

    computeInstantWpm(nowMs) {
      const windowMs = 2000;
      const cutoff = nowMs - windowMs;
      while (this.recentCorrectTimestamps.length > 0 && this.recentCorrectTimestamps[0] < cutoff) {
        this.recentCorrectTimestamps.shift();
      }
      const count = this.recentCorrectTimestamps.length;
      if (count < 8) return 0;
      const spanMs = Math.max(800, nowMs - this.recentCorrectTimestamps[0]);
      const wpm = Math.round((count / 5) / (spanMs / 60000));
      return Math.min(260, wpm);
    }

    /**
     * Evaluates character-by-character typing input against the current lyric phrase.
     * Respects uppercase/lowercase, apostrophes, accents, commas, periods, and punctuation.
     */
    handleInput(newValue, nowMs = Date.now(), songTimeSec = null) {
      const cue = this.getCurrentCue();
      if (!cue || this.isFinished) {
        return {
          accepted: false,
          completedLine: false,
          completedCleanVerse: false,
          shouldResume: false,
          hadError: false,
          finishedSong: this.isFinished,
          wordDelta: 0,
          wordReset: false,
        };
      }

      if (this.isCurrentLineCompleted()) {
        return {
          accepted: false,
          completedLine: true,
          completedCleanVerse: false,
          shouldResume: false,
          hadError: false,
          finishedSong: false,
          wordDelta: 0,
          wordReset: false,
        };
      }

      const activeSongTime =
        Number.isFinite(songTimeSec) ? songTimeSec : this.currentSongTime;

      const target = cue.text;
      const bounded = String(newValue).slice(0, target.length);
      const prev = this.typedText;

      let hadError = false;
      let wordDelta = 0;
      let wordReset = false;

      // Track deletions / backspaces
      if (bounded.length < prev.length) {
        const removed = prev.length - bounded.length;
        this.backspaceCount += 1;
        if (removed >= 3) {
          this.usedCtrlBackspace = true;
        }
      }

      // Track newly typed characters
      if (bounded.length > prev.length) {
        if (!this.currentLineStarted) {
          this.currentLineStarted = true;
          this.currentLineStartedAtMs = nowMs;

          if (this.firstCharTimeOnSong === null) {
            this.firstCharTimeOnSong = activeSongTime;
            this.firstCharDelaySec = Number((activeSongTime - cue.startTime).toFixed(2));
          }

          const offsetFromBeat = Math.abs(activeSongTime - cue.startTime);
          if (offsetFromBeat <= 0.18) {
            this.punctualStartTriggered = true;
          }
          if (offsetFromBeat <= 0.6) {
            this.currentLineStartedOnBeat = true;
            this.consecutiveFramePerfectLines += 1;
            if (this.consecutiveFramePerfectLines > this.maxConsecutiveFramePerfectLines) {
              this.maxConsecutiveFramePerfectLines = this.consecutiveFramePerfectLines;
            }
          } else {
            this.currentLineStartedOnBeat = false;
            this.consecutiveFramePerfectLines = 0;
          }
        }

        if (this.lastKeystrokeAt !== null) {
          const delta = Math.max(0, Math.min(3000, nowMs - this.lastKeystrokeAt));
          this.activeTypingMs += delta;
        }
        this.lastKeystrokeAt = nowMs;

        // Find last alphanumeric letter index for "Casi, Casi..." choke detection
        let lastLetterIdx = target.length - 1;
        for (let k = target.length - 1; k >= 0; k--) {
          if (/[a-zA-Z0-9áéíóúñüÁÉÍÓÚÑÜ]/.test(target[k])) {
            lastLetterIdx = k;
            break;
          }
        }

        for (let i = prev.length; i < bounded.length; i++) {
          this.totalKeystrokes++;
          if (bounded[i] === target[i]) {
            this.correctKeystrokes++;
            this.recentCorrectTimestamps.push(nowMs);

            // Perfect Parry: erased and corrected an error in < 220ms
            if (
              this.lastErrorAtMs !== null &&
              this.lastErrorIndex === i &&
              nowMs - this.lastErrorAtMs <= 220
            ) {
              this.perfectParryTriggered = true;
              this.lastErrorAtMs = null;
              this.lastErrorIndex = -1;
            }

            if (!this.firstTryCleanPositions.has(i)) {
              this.firstTryCleanPositions.add(i);
              this.combo++;
              if (this.combo > this.maxCombo) {
                this.maxCombo = this.combo;
              }
              this.comboUnitsSum += this.combo;
              if (!this.mistakenPositions.has(i) && ACCENTED_CHAR_RE.test(target[i])) {
                this.cleanAccentedChars++;
              }

              // Word boundary reached on space
              if (target[i] === ' ' && i > 0 && target[i - 1] !== ' ') {
                this.wordsCompletedCount += 1;
                if (!this.currentWordHadError) {
                  this.consecutiveCleanWords += 1;
                  if (this.consecutiveCleanWords > this.maxConsecutiveCleanWords) {
                    this.maxConsecutiveCleanWords = this.consecutiveCleanWords;
                  }
                  wordDelta += 1;
                } else {
                  this.consecutiveCleanWords = 0;
                  wordReset = true;
                }
                this.currentWordHadError = false;
              }
            }
          } else {
            hadError = true;

            // Casi, Casi...: clean line ruined right on the last letter of the last word
            if (
              this.currentLineErrors === 0 &&
              target.length >= 10 &&
              (i === lastLetterIdx || i === target.length - 1)
            ) {
              this.lastLetterChoke = true;
            }

            this.errorCount++;
            this.currentLineErrors++;
            this.currentWordHadError = true;
            this.consecutiveCleanWords = 0;
            wordReset = true;
            this.combo = 0;
            this.mistakenPositions.add(i);
            this.lastErrorAtMs = nowMs;
            this.lastErrorIndex = i;
            this.lastErrorSongTime = activeSongTime;
          }
        }

        const instWpm = this.computeInstantWpm(nowMs);
        if (instWpm > this.peakWpm) this.peakWpm = instWpm;
        if (
          this.recentCorrectTimestamps.length >= 16 &&
          nowMs - this.recentCorrectTimestamps[0] >= 1800
        ) {
          const wpm2s = Math.round(
            (this.recentCorrectTimestamps.length / 5) /
              ((nowMs - this.recentCorrectTimestamps[0]) / 60000)
          );
          if (wpm2s > this.peakWpm2s) this.peakWpm2s = Math.min(260, wpm2s);
        }
      }

      this.typedText = bounded;

      // Check for exact match completion
      if (this.typedText === target) {
        this.completedIndices.add(this.currentIndex);
        this.completedChars += target.length;

        // Final word of the line
        if (target.trim().length > 0) {
          this.wordsCompletedCount += 1;
          if (!this.currentWordHadError) {
            this.consecutiveCleanWords += 1;
            if (this.consecutiveCleanWords > this.maxConsecutiveCleanWords) {
              this.maxConsecutiveCleanWords = this.consecutiveCleanWords;
            }
            wordDelta += 1;
          } else {
            this.consecutiveCleanWords = 0;
            wordReset = true;
          }
        }

        // Line WPM tracking for consistency ("Metrónomo Humano" & "Miku Miku!")
        const lineElapsedMs =
          this.currentLineStartedAtMs !== null
            ? Math.max(400, nowMs - this.currentLineStartedAtMs)
            : 1500;
        const lineWpm = Math.min(260, Math.round((target.length / 5) / (lineElapsedMs / 60000)));
        if (target.length >= 8) {
          this.lineWpms.push(lineWpm);
        }
        const instantWpmNow = Math.max(this.computeInstantWpm(nowMs), lineWpm);
        if (instantWpmNow > this.peakWpm) this.peakWpm = instantWpmNow;

        // Resilience: paused >= 3 times with errors on this line, then finished it
        if (this.currentLinePauseCount >= 3 && this.currentLineErrors > 0) {
          this.resilienceTriggered = true;
        }

        // Evo Moment #37 & Milagrosa: clutch finish right before karaoke pause
        const timeBeforePause = cue.endTime - activeSongTime;
        if (!this.currentLineHadPause && timeBeforePause > 0 && timeBeforePause <= 1.0) {
          if (instantWpmNow >= 80) {
            this.evoMoment37Triggered = true;
          }
          if (timeBeforePause <= 0.65) {
            this.clutchSaveBeforePause = true;
          }
        }

        // Lectura de Mente (Read): finished full line before singer gets past ~2nd word
        const lineDuration = Math.max(0.5, cue.endTime - cue.startTime);
        const earlyWindowEnd = cue.startTime + Math.min(1.4, lineDuration * 0.35);
        if (target.split(/\s+/).length >= 3 && activeSongTime <= earlyWindowEnd) {
          this.earlyFinishedLines += 1;
        }

        const completedCleanVerse = this.currentLineErrors === 0 && target.length >= 12;
        if (this.currentLineErrors === 0) {
          this.cleanLinesCount++;
        }

        if (!this.currentLineHadPause) {
          this.noPauseLinesCount++;
          this.consecutiveNoPauseLines++;
          if (this.consecutiveNoPauseLines > this.maxConsecutiveNoPauseLines) {
            this.maxConsecutiveNoPauseLines = this.consecutiveNoPauseLines;
          }
        } else {
          this.consecutiveNoPauseLines = 0;
        }

        const wasKaraokePaused = this.isKaraokePaused;
        this.isKaraokePaused = false;

        const isLastLine = this.currentIndex >= this.cues.length - 1;
        if (isLastLine) {
          this.isFinished = true;
          return {
            accepted: true,
            completedLine: true,
            completedCleanVerse,
            shouldResume: wasKaraokePaused,
            advanceNow: false,
            hadError: false,
            finishedSong: true,
            wordDelta,
            wordReset,
          };
        }

        if (wasKaraokePaused) {
          this.currentIndex += 1;
          this.typedText = '';
          this.lastKeystrokeAt = null;
          this.resetLineTrackers();
          return {
            accepted: true,
            completedLine: true,
            completedCleanVerse,
            shouldResume: true,
            advanceNow: true,
            hadError: false,
            finishedSong: false,
            wordDelta,
            wordReset,
          };
        }

        return {
          accepted: true,
          completedLine: true,
          completedCleanVerse,
          shouldResume: false,
          advanceNow: false,
          hadError: false,
          finishedSong: false,
          wordDelta,
          wordReset,
        };
      }

      return {
        accepted: true,
        completedLine: false,
        completedCleanVerse: false,
        shouldResume: false,
        advanceNow: false,
        hadError,
        finishedSong: false,
        wordDelta,
        wordReset,
      };
    }

    getRenderedChars() {
      const cue = this.getCurrentCue();
      if (!cue) return [];

      const target = cue.text;
      const typed = this.typedText;
      const chars = [];

      for (let i = 0; i < target.length; i++) {
        let state = 'pending';
        if (i < typed.length) {
          state = typed[i] === target[i] ? 'correct' : 'error';
        }
        chars.push({
          char: target[i],
          state,
          isCursor: !this.isCurrentLineCompleted() && i === typed.length,
        });
      }

      return chars;
    }

    getSkipOpportunity(currentTime) {
      if (!this.cues.length || this.isFinished) return null;

      const cue = this.getCurrentCue();
      const next = this.getNextCue();

      if (
        this.currentIndex === 0 &&
        !this.isCurrentLineCompleted() &&
        this.typedText.length === 0 &&
        cue.startTime >= this.gapThresholdSec &&
        currentTime < cue.startTime - (this.skipLeadInSec + 1.0)
      ) {
        const targetTime = Math.max(0, Number((cue.startTime - this.skipLeadInSec).toFixed(2)));
        return {
          type: 'intro',
          key: 'intro:0',
          remainingSec: Math.max(1, Math.ceil(cue.startTime - currentTime)),
          targetTime,
          targetIndex: 0,
        };
      }

      if (
        this.currentIndex > 0 &&
        !this.isCurrentLineCompleted() &&
        this.typedText.length === 0 &&
        currentTime < cue.startTime - this.gapThresholdSec
      ) {
        const targetTime = Math.max(
          currentTime,
          Number((cue.startTime - this.skipLeadInSec).toFixed(2))
        );
        return {
          type: 'gap',
          key: `gap:${this.currentIndex}`,
          remainingSec: Math.max(1, Math.ceil(cue.startTime - currentTime)),
          targetTime,
          targetIndex: this.currentIndex,
        };
      }

      if (
        this.isCurrentLineCompleted() &&
        next &&
        next.startTime - currentTime >= this.gapThresholdSec
      ) {
        const targetTime = Math.max(
          currentTime,
          Number((next.startTime - this.skipLeadInSec).toFixed(2))
        );
        return {
          type: 'gap',
          key: `gap:${this.currentIndex + 1}`,
          remainingSec: Math.max(1, Math.ceil(next.startTime - currentTime)),
          targetTime,
          targetIndex: this.currentIndex + 1,
        };
      }

      return null;
    }

    executeSkip(currentTime) {
      const opp = this.getSkipOpportunity(currentTime);
      if (!opp) return null;

      this.autoSkippedTargets.add(opp.key);
      if (opp.targetIndex !== this.currentIndex) {
        this.currentIndex = opp.targetIndex;
        this.typedText = '';
        this.isKaraokePaused = false;
        this.lastKeystrokeAt = null;
        this.resetLineTrackers();
      }

      return {
        targetTime: opp.targetTime,
        targetIndex: opp.targetIndex,
        type: opp.type,
      };
    }

    onTimeUpdate(currentTime, isPlaying) {
      this.currentSongTime = currentTime;
      if (!this.cues.length || this.isFinished) {
        return { action: 'none', skipOpportunity: null };
      }

      const cue = this.getCurrentCue();
      const next = this.getNextCue();
      const completed = this.isCurrentLineCompleted();
      const skipOpportunity = this.getSkipOpportunity(currentTime);

      // "¿Había letras?": First 10 seconds of the song elapsed without a single keystroke
      if (isPlaying && this.totalKeystrokes === 0 && currentTime >= 10) {
        this.idleFirst10sTriggered = true;
      }

      // Snapshot WPM ~10 seconds before the final line ends (for "K.O. Técnico")
      const songEnd = this.getSongDurationEstimate();
      if (songEnd > 25 && currentTime >= songEnd - 10 && this.wpmBeforeLast10s === null) {
        const minutes = this.activeTypingMs / 60000;
        this.wpmBeforeLast10s =
          minutes >= 0.03 ? Math.round(this.completedChars / 5 / minutes) : 0;
      }

      if (
        isPlaying &&
        this.autoSkipEnabled &&
        skipOpportunity &&
        !this.autoSkippedTargets.has(skipOpportunity.key)
      ) {
        const skipped = this.executeSkip(currentTime);
        if (skipped) {
          return {
            action: 'auto-skip',
            targetTime: skipped.targetTime,
            targetIndex: skipped.targetIndex,
            reason: skipped.type,
            skipOpportunity: null,
          };
        }
      }

      if (completed && next && currentTime >= next.startTime - 0.15) {
        this.currentIndex += 1;
        this.typedText = '';
        this.isKaraokePaused = false;
        this.lastKeystrokeAt = null;
        this.resetLineTrackers();
        return {
          action: 'advance-line',
          nextIndex: this.currentIndex,
          skipOpportunity: this.getSkipOpportunity(currentTime),
        };
      }

      if (
        isPlaying &&
        this.karaokePauseEnabled &&
        !completed &&
        !this.isKaraokePaused &&
        currentTime >= cue.endTime
      ) {
        this.isKaraokePaused = true;
        this.karaokePauseCount += 1;
        this.currentLinePauseCount += 1;
        this.currentLineHadPause = true;
        this.consecutiveNoPauseLines = 0;
        return {
          action: 'karaoke-pause',
          cue,
          skipOpportunity: null,
        };
      }

      if (!this.karaokePauseEnabled && !completed && next && currentTime >= next.startTime) {
        this.currentIndex += 1;
        this.typedText = '';
        this.lastKeystrokeAt = null;
        this.consecutiveNoPauseLines = 0;
        this.resetLineTrackers();
        return {
          action: 'advance-line',
          nextIndex: this.currentIndex,
          skipOpportunity: this.getSkipOpportunity(currentTime),
        };
      }

      return {
        action: 'none',
        skipOpportunity,
      };
    }

    goToLine(index) {
      if (!this.cues.length) return null;
      const clamped = Math.max(0, Math.min(this.cues.length - 1, index));

      if (clamped === this.currentIndex) {
        this.replayedAnyLine = true;
        if (this.lastReplayedIndex === clamped) {
          this.consecutiveSameLineReplays += 1;
        } else {
          this.lastReplayedIndex = clamped;
          this.consecutiveSameLineReplays = 1;
        }
        if (this.consecutiveSameLineReplays > this.maxSameLineReplays) {
          this.maxSameLineReplays = this.consecutiveSameLineReplays;
        }
      } else {
        this.usedManualNavigation = true;
        this.consecutiveSameLineReplays = 0;
      }

      this.currentIndex = clamped;
      this.typedText = '';
      this.isKaraokePaused = false;
      this.isFinished = false;
      this.lastKeystrokeAt = null;
      this.completedIndices.delete(clamped);
      this.resetLineTrackers();

      const cue = this.cues[clamped];
      return {
        index: clamped,
        seekTime: Math.max(0, Number((cue.startTime - 0.3).toFixed(2))),
        cue,
      };
    }

    markManualSeek() {
      this.usedManualNavigation = true;
      this.resetLineTrackers();
    }

    getWpmStability() {
      if (this.lineWpms.length < 6) {
        return { firstHalfWpm: 0, secondHalfWpm: 0, wpmVariance: Infinity, isConstantWpm: false };
      }
      const mid = Math.floor(this.lineWpms.length / 2);
      const firstHalf = this.lineWpms.slice(0, mid);
      const secondHalf = this.lineWpms.slice(mid);
      const avg = (arr) => arr.reduce((s, v) => s + v, 0) / Math.max(1, arr.length);
      const firstHalfWpm = Math.round(avg(firstHalf));
      const secondHalfWpm = Math.round(avg(secondHalf));
      const wpmVariance = Math.abs(firstHalfWpm - secondHalfWpm);
      return {
        firstHalfWpm,
        secondHalfWpm,
        wpmVariance,
        isConstantWpm: wpmVariance <= 5 && firstHalfWpm >= 30 && secondHalfWpm >= 30,
      };
    }

    getStats() {
      const totalLines = this.cues.length;
      const lineNumber = totalLines > 0 ? Math.min(this.currentIndex + 1, totalLines) : 0;

      const cue = this.getCurrentCue();
      let currentLineCorrect = 0;
      if (cue && !this.isCurrentLineCompleted()) {
        for (let i = 0; i < this.typedText.length; i++) {
          if (this.typedText[i] === cue.text[i]) currentLineCorrect++;
        }
      }

      const totalCorrectChars = this.completedChars + currentLineCorrect;
      const minutes = this.activeTypingMs / 60000;
      const wpm = minutes >= 0.03 ? Math.round(totalCorrectChars / 5 / minutes) : 0;

      const rawAccuracy =
        this.totalKeystrokes > 0
          ? (this.correctKeystrokes / this.totalKeystrokes) * 100
          : 100;

      // Ensure 100% strictly requires 0 errors
      const accuracyExact =
        this.errorCount > 0 && rawAccuracy > 99.9
          ? 99.9
          : Number(Math.min(100, Math.max(0, rawAccuracy)).toFixed(1));

      const accuracy =
        this.errorCount > 0
          ? Math.min(99, Math.max(0, Math.round(rawAccuracy)))
          : Math.min(100, Math.max(0, Math.round(rawAccuracy)));

      const stability = this.getWpmStability();

      return {
        lineNumber,
        totalLines,
        wpm: Math.min(260, Math.max(0, wpm)),
        accuracy,
        accuracyExact,
        combo: this.combo,
        maxCombo: this.maxCombo,
        comboUnitsSum: this.comboUnitsSum,
        totalTargetChars: this.getTotalTargetChars(),
        totalKeystrokes: this.totalKeystrokes,
        correctKeystrokes: this.correctKeystrokes,
        errorCount: this.errorCount,
        activeTypingMs: this.activeTypingMs,
        karaokePauseCount: this.karaokePauseCount,
        noPauseLinesCount: this.noPauseLinesCount,
        maxConsecutiveNoPauseLines: this.maxConsecutiveNoPauseLines,
        cleanLinesCount: this.cleanLinesCount,
        cleanAccentedChars: this.cleanAccentedChars,
        completedCount: this.completedIndices.size,
        backspaceCount: this.backspaceCount,
        usedCtrlBackspace: this.usedCtrlBackspace,
        resilienceTriggered: this.resilienceTriggered,
        lastLetterChoke: this.lastLetterChoke,
        wordsCompletedCount: this.wordsCompletedCount,
        consecutiveCleanWords: this.consecutiveCleanWords,
        maxConsecutiveCleanWords: this.maxConsecutiveCleanWords,
        peakWpm: this.peakWpm,
        peakWpm2s: this.peakWpm2s,
        perfectParryTriggered: this.perfectParryTriggered,
        firstCharDelaySec: this.firstCharDelaySec,
        punctualStartTriggered: this.punctualStartTriggered,
        maxConsecutiveFramePerfectLines: this.maxConsecutiveFramePerfectLines,
        evoMoment37Triggered: this.evoMoment37Triggered,
        clutchSaveBeforePause: this.clutchSaveBeforePause,
        earlyFinishedLines: this.earlyFinishedLines,
        idleFirst10sTriggered: this.idleFirst10sTriggered,
        lastErrorSongTime: this.lastErrorSongTime,
        wpmBeforeLast10s: this.wpmBeforeLast10s,
        isConstantWpm: stability.isConstantWpm,
        wpmVariance: stability.wpmVariance,
        usedManualNavigation: this.usedManualNavigation,
        replayedAnyLine: this.replayedAnyLine,
        maxSameLineReplays: this.maxSameLineReplays,
        karaokePauseEnabled: this.karaokePauseEnabled,
        isKaraokePaused: this.isKaraokePaused,
        isFinished: this.isFinished,
      };
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { TypingEngine };
  } else {
    global.MusiclyTypingEngine = { TypingEngine };
  }
})(typeof window !== 'undefined' ? window : globalThis);
