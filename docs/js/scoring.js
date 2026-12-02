(function (global) {
  'use strict';

  /**
   * Musicly Scoring & Rank System (osu!mania ScoreV1-inspired, 0 to 1,000,000, no multipliers).
   *
   * Rank Table:
   * - SS_PLATINUM : 100% accuracy (0 errors) AND 0 karaoke pauses (karaoke pause enabled)
   * - SS_GOLD     : 100% accuracy (0 errors)
   * - S_PLATINUM  : >= 97% accuracy AND 0 karaoke pauses (karaoke pause enabled)
   * - S_GOLD      : >= 97% accuracy
   * - A           : >= 93% accuracy (Green)
   * - B           : >= 85% accuracy (Blue)
   * - C           : >= 80% accuracy (Purple)
   * - D           : >= 70% accuracy (Red)
   * - E           : < 70% accuracy  (Dark Gray)
   */

  const RANK_META = {
    SS_PLATINUM: {
      id: 'SS_PLATINUM',
      letter: 'SS',
      tier: 9,
      variant: 'platinum',
      labelEs: 'SS de Platino',
      labelEn: 'Platinum SS',
      descEs: '100% de precisión · Sin una sola pausa',
      descEn: '100% accuracy · Zero pauses',
    },
    SS_GOLD: {
      id: 'SS_GOLD',
      letter: 'SS',
      tier: 8,
      variant: 'gold',
      labelEs: 'SS Dorada',
      labelEn: 'Gold SS',
      descEs: '100% de precisión',
      descEn: '100% accuracy',
    },
    S_PLATINUM: {
      id: 'S_PLATINUM',
      letter: 'S',
      tier: 7,
      variant: 'platinum',
      labelEs: 'S de Platino',
      labelEn: 'Platinum S',
      descEs: '97%+ de precisión · Sin una sola pausa',
      descEn: '97%+ accuracy · Zero pauses',
    },
    S_GOLD: {
      id: 'S_GOLD',
      letter: 'S',
      tier: 6,
      variant: 'gold',
      labelEs: 'S Dorada',
      labelEn: 'Gold S',
      descEs: '97%+ de precisión',
      descEn: '97%+ accuracy',
    },
    A: {
      id: 'A',
      letter: 'A',
      tier: 5,
      variant: 'green',
      labelEs: 'A',
      labelEn: 'A',
      descEs: '93%+ de precisión',
      descEn: '93%+ accuracy',
    },
    B: {
      id: 'B',
      letter: 'B',
      tier: 4,
      variant: 'blue',
      labelEs: 'B',
      labelEn: 'B',
      descEs: '85%+ de precisión',
      descEn: '85%+ accuracy',
    },
    C: {
      id: 'C',
      letter: 'C',
      tier: 3,
      variant: 'purple',
      labelEs: 'C',
      labelEn: 'C',
      descEs: '80%+ de precisión',
      descEn: '80%+ accuracy',
    },
    D: {
      id: 'D',
      letter: 'D',
      tier: 2,
      variant: 'red',
      labelEs: 'D',
      labelEn: 'D',
      descEs: '70%+ de precisión',
      descEn: '70%+ accuracy',
    },
    E: {
      id: 'E',
      letter: 'E',
      tier: 1,
      variant: 'darkgray',
      labelEs: 'E',
      labelEn: 'E',
      descEs: '69% o menos de precisión',
      descEn: '69% or lower accuracy',
    },
  };

  const RANK_ORDER = [
    'SS_PLATINUM',
    'SS_GOLD',
    'S_PLATINUM',
    'S_GOLD',
    'A',
    'B',
    'C',
    'D',
    'E',
  ];

  function calculateRank({
    accuracyExact = 0,
    errorCount = 0,
    karaokePauseCount = 0,
    karaokePauseEnabled = true,
    completedAllLines = true,
  }) {
    const zeroPauses = Boolean(
      karaokePauseEnabled && karaokePauseCount === 0 && completedAllLines
    );
    const isPerfect = errorCount === 0 && accuracyExact >= 100;

    if (isPerfect) {
      return zeroPauses ? RANK_META.SS_PLATINUM : RANK_META.SS_GOLD;
    }
    if (accuracyExact >= 97) {
      return zeroPauses ? RANK_META.S_PLATINUM : RANK_META.S_GOLD;
    }
    if (accuracyExact >= 93) {
      return RANK_META.A;
    }
    if (accuracyExact >= 85) {
      return RANK_META.B;
    }
    if (accuracyExact >= 80) {
      return RANK_META.C;
    }
    if (accuracyExact >= 70) {
      return RANK_META.D;
    }
    return RANK_META.E;
  }

  /**
   * Computes a 0..1,000,000 score inspired by osu!mania ScoreV1 (without multipliers):
   *  - 500,000 from accuracy (450k) + non-paused rhythm flow (50k)
   *  - 500,000 from sustained combo consistency
   */
  function calculateScore(stats) {
    const totalKeystrokes = Number(stats.totalKeystrokes) || 0;
    const correctKeystrokes = Number(stats.correctKeystrokes) || 0;
    const errorCount = Number(stats.errorCount) || 0;
    const totalLines = Number(stats.totalLines) || 0;
    const completedCount = Number(stats.completedCount) || 0;
    const noPauseLinesCount = Number(stats.noPauseLinesCount) || 0;
    const karaokePauseCount = Number(stats.karaokePauseCount) || 0;
    const totalTargetChars = Number(stats.totalTargetChars) || 0;
    const comboUnitsSum = Number(stats.comboUnitsSum) || 0;

    if (totalKeystrokes === 0 || totalTargetChars === 0) {
      return 0;
    }

    const completionRatio =
      totalLines > 0 ? Math.min(1, completedCount / totalLines) : 1;
    const accuracyRatio = Math.min(1, Math.max(0, correctKeystrokes / totalKeystrokes));
    const rhythmRatio =
      totalLines > 0 ? Math.min(1, Math.max(0, noPauseLinesCount / totalLines)) : 1;

    const basePortion =
      (450000 * Math.pow(accuracyRatio, 2) + 50000 * rhythmRatio) * completionRatio;

    const maxComboUnits = (totalTargetChars * (totalTargetChars + 1)) / 2;
    const comboRatio =
      maxComboUnits > 0 ? Math.min(1, Math.max(0, comboUnitsSum / maxComboUnits)) : 0;
    const comboPortion = 500000 * comboRatio;

    if (
      errorCount === 0 &&
      karaokePauseCount === 0 &&
      stats.karaokePauseEnabled !== false &&
      completedCount === totalLines &&
      totalLines > 0
    ) {
      return 1000000;
    }

    const raw = Math.round(basePortion + comboPortion);
    const maxCap = errorCount === 0 && karaokePauseCount === 0 ? 1000000 : 999999;
    return Math.min(maxCap, Math.max(0, raw));
  }

  function evaluateSession(stats) {
    const completedAllLines =
      stats.totalLines > 0 && stats.completedCount >= stats.totalLines && !stats.usedManualNavigation;
    const rank = calculateRank({
      accuracyExact: stats.accuracyExact,
      errorCount: stats.errorCount,
      karaokePauseCount: stats.karaokePauseCount,
      karaokePauseEnabled: stats.karaokePauseEnabled !== false,
      completedAllLines,
    });
    const score = calculateScore(stats);
    const fullCombo = stats.errorCount === 0 && completedAllLines;

    return {
      score,
      rankId: rank.id,
      rank,
      fullCombo,
      zeroPauses: stats.karaokePauseCount === 0 && stats.karaokePauseEnabled !== false,
      completedAllLines,
    };
  }

  function formatScore(score) {
    const n = Math.max(0, Math.round(Number(score) || 0));
    return String(n).padStart(7, '0').replace(/(\d)(?=(\d{3})+$)/g, '$1,');
  }

  const exported = {
    RANK_META,
    RANK_ORDER,
    calculateRank,
    calculateScore,
    evaluateSession,
    formatScore,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    global.MusiclyScoring = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
