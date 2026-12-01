(function (global) {
  'use strict';

  /**
   * Core karaoke typing state machine for Musicly.
   *
   * Responsibilities:
   * - Strict character-by-character comparison (preserving case, apostrophes, accents, punctuation)
   * - Live WPM and accuracy tracking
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

    resetState() {
      this.currentIndex = 0;
      this.typedText = '';
      this.completedIndices = new Set();
      this.isKaraokePaused = false;
      this.isFinished = false;
      this.totalKeystrokes = 0;
      this.correctKeystrokes = 0;
      this.completedChars = 0;
      this.activeTypingMs = 0;
      this.lastKeystrokeAt = null;
      this.autoSkippedTargets = new Set();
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
          shouldResume: false,
          hadError: false,
          finishedSong: this.isFinished,
        };
      }

      // If this line was already completed, ignore further edits on it
      if (this.isCurrentLineCompleted()) {
        return {
          accepted: false,
          completedLine: true,
          shouldResume: false,
          hadError: false,
          finishedSong: false,
        };
      }

      const target = cue.text;
      // Allow at most target.length characters so stray trailing keys don't overflow
      const bounded = String(newValue).slice(0, target.length);
      const prev = this.typedText;

      let hadError = false;

      if (bounded.length > prev.length) {
        // Track typing time (capped at 3s per keystroke pause so idle time doesn't crush WPM)
        if (this.lastKeystrokeAt !== null) {
          const delta = Math.max(0, Math.min(3000, nowMs - this.lastKeystrokeAt));
          this.activeTypingMs += delta;
        }
        this.lastKeystrokeAt = nowMs;

        // Score newly added characters
        for (let i = prev.length; i < bounded.length; i++) {
          this.totalKeystrokes++;
          if (bounded[i] === target[i]) {
            this.correctKeystrokes++;
          } else {
            hadError = true;
          }
        }
      }

      this.typedText = bounded;

      // Check for exact match completion
      if (this.typedText === target) {
        this.completedIndices.add(this.currentIndex);
        this.completedChars += target.length;

        const wasKaraokePaused = this.isKaraokePaused;
        this.isKaraokePaused = false;

        const isLastLine = this.currentIndex >= this.cues.length - 1;
        if (isLastLine) {
          this.isFinished = true;
          return {
            accepted: true,
            completedLine: true,
            shouldResume: wasKaraokePaused,
            advanceNow: false,
            hadError: false,
            finishedSong: true,
          };
        }

        // If the video was paused waiting at the end of this phrase,
        // immediately advance to the next line and resume playback!
        if (wasKaraokePaused) {
          this.currentIndex += 1;
          this.typedText = '';
          this.lastKeystrokeAt = null;
          return {
            accepted: true,
            completedLine: true,
            shouldResume: true,
            advanceNow: true,
            hadError: false,
            finishedSong: false,
          };
        }

        return {
          accepted: true,
          completedLine: true,
          shouldResume: false,
          advanceNow: false,
          hadError: false,
          finishedSong: false,
        };
      }

      return {
        accepted: true,
        completedLine: false,
        shouldResume: false,
        advanceNow: false,
        hadError,
        finishedSong: false,
      };
    }

    /**
     * Evaluates character states for rendering the karaoke prompt.
     */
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

    /**
     * Computes whether an intro or long inter-line silence can currently be skipped.
     */
    getSkipOpportunity(currentTime) {
      if (!this.cues.length || this.isFinished) return null;

      const cue = this.getCurrentCue();
      const next = this.getNextCue();

      // Case 1: Intro before the first line begins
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
          key: `intro:0`,
          remainingSec: Math.max(1, Math.ceil(cue.startTime - currentTime)),
          targetTime,
          targetIndex: 0,
        };
      }

      // Case 2: Long instrumental break before the current unstarted line (after advancing)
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

      // Case 3: Current line already completed and there is a long wait before the next line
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

    /**
     * Executes a manual or automatic skip over an intro or long instrumental gap.
     */
    executeSkip(currentTime) {
      const opp = this.getSkipOpportunity(currentTime);
      if (!opp) return null;

      this.autoSkippedTargets.add(opp.key);
      if (opp.targetIndex !== this.currentIndex) {
        this.currentIndex = opp.targetIndex;
        this.typedText = '';
        this.isKaraokePaused = false;
        this.lastKeystrokeAt = null;
      }

      return {
        targetTime: opp.targetTime,
        targetIndex: opp.targetIndex,
        type: opp.type,
      };
    }

    /**
     * Called on every playback time tick (~50ms).
     * Drives karaoke pause-at-phrase-end, automatic line advancement, and intro/gap skip detection.
     */
    onTimeUpdate(currentTime, isPlaying) {
      if (!this.cues.length || this.isFinished) {
        return { action: 'none', skipOpportunity: null };
      }

      const cue = this.getCurrentCue();
      const next = this.getNextCue();
      const completed = this.isCurrentLineCompleted();
      const skipOpportunity = this.getSkipOpportunity(currentTime);

      // 1. Auto-skip intro or long gap if user enabled auto-skip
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

      // 2. If user finished the current line early, advance cleanly when the next phrase approaches
      if (completed && next && currentTime >= next.startTime - 0.15) {
        this.currentIndex += 1;
        this.typedText = '';
        this.isKaraokePaused = false;
        this.lastKeystrokeAt = null;
        return {
          action: 'advance-line',
          nextIndex: this.currentIndex,
          skipOpportunity: this.getSkipOpportunity(currentTime),
        };
      }

      // 3. Karaoke pause: song reached the end of the current phrase before user finished typing it
      if (
        isPlaying &&
        this.karaokePauseEnabled &&
        !completed &&
        !this.isKaraokePaused &&
        currentTime >= cue.endTime
      ) {
        this.isKaraokePaused = true;
        return {
          action: 'karaoke-pause',
          cue,
          skipOpportunity: null,
        };
      }

      // 4. If karaoke pause is disabled, advance automatically when next line begins
      if (!this.karaokePauseEnabled && !completed && next && currentTime >= next.startTime) {
        this.currentIndex += 1;
        this.typedText = '';
        this.lastKeystrokeAt = null;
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

    /**
     * Jumps directly to a specific lyric line index (for prev/next/replay/lyrics drawer).
     */
    goToLine(index) {
      if (!this.cues.length) return null;
      const clamped = Math.max(0, Math.min(this.cues.length - 1, index));
      this.currentIndex = clamped;
      this.typedText = '';
      this.isKaraokePaused = false;
      this.isFinished = false;
      this.lastKeystrokeAt = null;
      this.completedIndices.delete(clamped);

      const cue = this.cues[clamped];
      return {
        index: clamped,
        seekTime: Math.max(0, Number((cue.startTime - 0.3).toFixed(2))),
        cue,
      };
    }

    getStats() {
      const totalLines = this.cues.length;
      const lineNumber = totalLines > 0 ? Math.min(this.currentIndex + 1, totalLines) : 0;

      // Count correctly typed characters in current line + all completed lines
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

      const accuracy =
        this.totalKeystrokes > 0
          ? Math.round((this.correctKeystrokes / this.totalKeystrokes) * 100)
          : 100;

      return {
        lineNumber,
        totalLines,
        wpm: Math.min(260, Math.max(0, wpm)),
        accuracy: Math.min(100, Math.max(0, accuracy)),
        completedCount: this.completedIndices.size,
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
