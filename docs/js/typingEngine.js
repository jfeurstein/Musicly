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
      this.currentLineErrors = 0;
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

      this.combo = 0;
      this.maxCombo = 0;
      this.comboUnitsSum = 0;

      this.karaokePauseCount = 0;
      this.cleanLinesCount = 0;
      this.noPauseLinesCount = 0;
      this.consecutiveNoPauseLines = 0;
      this.maxConsecutiveNoPauseLines = 0;
      this.cleanAccentedChars = 0;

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

    /**
     * Evaluates character-by-character typing input against the current lyric phrase.
     * Respects uppercase/lowercase, apostrophes, accents, commas, periods, and punctuation.
     */
    handleInput(newValue, nowMs = Date.now()) {
      const cue = this.getCurrentCue();
      if (!cue || this.isFinished) {
        return {
          accepted: false,
          completedLine: false,
          completedCleanVerse: false,
          shouldResume: false,
          hadError: false,
          finishedSong: this.isFinished,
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
        };
      }

      const target = cue.text;
      const bounded = String(newValue).slice(0, target.length);
      const prev = this.typedText;

      let hadError = false;

      if (bounded.length > prev.length) {
        if (this.lastKeystrokeAt !== null) {
          const delta = Math.max(0, Math.min(3000, nowMs - this.lastKeystrokeAt));
          this.activeTypingMs += delta;
        }
        this.lastKeystrokeAt = nowMs;

        for (let i = prev.length; i < bounded.length; i++) {
          this.totalKeystrokes++;
          if (bounded[i] === target[i]) {
            this.correctKeystrokes++;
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
            }
          } else {
            hadError = true;
            this.errorCount++;
            this.currentLineErrors++;
            this.combo = 0;
            this.mistakenPositions.add(i);
          }
        }
      }

      this.typedText = bounded;

      // Check for exact match completion
      if (this.typedText === target) {
        this.completedIndices.add(this.currentIndex);
        this.completedChars += target.length;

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
      if (!this.cues.length || this.isFinished) {
        return { action: 'none', skipOpportunity: null };
      }

      const cue = this.getCurrentCue();
      const next = this.getNextCue();
      const completed = this.isCurrentLineCompleted();
      const skipOpportunity = this.getSkipOpportunity(currentTime);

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
        karaokePauseCount: this.karaokePauseCount,
        noPauseLinesCount: this.noPauseLinesCount,
        maxConsecutiveNoPauseLines: this.maxConsecutiveNoPauseLines,
        cleanLinesCount: this.cleanLinesCount,
        cleanAccentedChars: this.cleanAccentedChars,
        completedCount: this.completedIndices.size,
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
