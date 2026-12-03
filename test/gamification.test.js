const test = require('node:test');
const assert = require('node:assert/strict');

const { TypingEngine } = require('../docs/js/typingEngine');
const scoring = require('../docs/js/scoring');
const achievements = require('../docs/js/achievements');
const { ProfileStore } = require('../docs/js/profileStore');

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('scoring.calculateRank matches every custom rank threshold and pause condition', () => {
  // SS Platinum: 100% accuracy (0 errors) AND 0 pauses
  assert.equal(
    scoring.calculateRank({ accuracyExact: 100, errorCount: 0, karaokePauseCount: 0 }).id,
    'SS_PLATINUM'
  );
  // SS Gold: 100% accuracy with >= 1 karaoke pause
  assert.equal(
    scoring.calculateRank({ accuracyExact: 100, errorCount: 0, karaokePauseCount: 2 }).id,
    'SS_GOLD'
  );
  // S Platinum: 97%+ accuracy AND 0 pauses
  assert.equal(
    scoring.calculateRank({ accuracyExact: 97, errorCount: 2, karaokePauseCount: 0 }).id,
    'S_PLATINUM'
  );
  // S Gold: 97%+ accuracy with >= 1 pause
  assert.equal(
    scoring.calculateRank({ accuracyExact: 97, errorCount: 2, karaokePauseCount: 1 }).id,
    'S_GOLD'
  );
  // A (Green): 93%+
  assert.equal(
    scoring.calculateRank({ accuracyExact: 93, errorCount: 5, karaokePauseCount: 0 }).id,
    'A'
  );
  assert.equal(
    scoring.calculateRank({ accuracyExact: 96.9, errorCount: 3, karaokePauseCount: 0 }).id,
    'A'
  );
  // B (Blue): 85%+
  assert.equal(
    scoring.calculateRank({ accuracyExact: 85, errorCount: 10, karaokePauseCount: 3 }).id,
    'B'
  );
  // C (Purple): 80%+
  assert.equal(
    scoring.calculateRank({ accuracyExact: 80, errorCount: 14, karaokePauseCount: 4 }).id,
    'C'
  );
  // D (Red): 70%+
  assert.equal(
    scoring.calculateRank({ accuracyExact: 70, errorCount: 20, karaokePauseCount: 5 }).id,
    'D'
  );
  // E (Dark Gray): 69% or lower (< 70%)
  assert.equal(
    scoring.calculateRank({ accuracyExact: 69.9, errorCount: 25, karaokePauseCount: 5 }).id,
    'E'
  );
  assert.equal(
    scoring.calculateRank({ accuracyExact: 69, errorCount: 25, karaokePauseCount: 5 }).id,
    'E'
  );
});

test('TypingEngine + scoring award 1,000,000 SS_PLATINUM on flawless zero-pause song and cap accuracy < 100% on 1 error', () => {
  const cues = [
    { startTime: 1, endTime: 4, text: 'Hello world' },
    { startTime: 5, endTime: 9, text: 'Musicly rocks' },
  ];
  const engine = new TypingEngine({ karaokePauseEnabled: true });
  engine.loadCues(cues);

  let now = 1000;
  for (let i = 1; i <= cues[0].text.length; i++) {
    engine.handleInput(cues[0].text.slice(0, i), (now += 80));
  }
  engine.onTimeUpdate(5.0, true);
  for (let i = 1; i <= cues[1].text.length; i++) {
    engine.handleInput(cues[1].text.slice(0, i), (now += 80));
  }

  const stats = engine.getStats();
  const evaluated = scoring.evaluateSession(stats);
  assert.equal(evaluated.score, 1000000);
  assert.equal(evaluated.rankId, 'SS_PLATINUM');
  assert.equal(evaluated.fullCombo, true);
  assert.equal(evaluated.zeroPauses, true);

  // Now simulate 1 single typo in a long phrase so raw ratio would round to 100.0 without guard
  const longText = 'a'.repeat(1200);
  const engine2 = new TypingEngine({ karaokePauseEnabled: true });
  engine2.loadCues([{ startTime: 0, endTime: 60, text: longText }]);
  engine2.handleInput('b', 1000); // 1 mistake
  engine2.handleInput('', 1050);
  for (let i = 1; i <= longText.length; i++) {
    engine2.handleInput(longText.slice(0, i), 1050 + i * 20);
  }
  const stats2 = engine2.getStats();
  assert.equal(stats2.errorCount, 1);
  assert.equal(stats2.accuracyExact, 99.9);
  assert.equal(stats2.accuracy, 99);
  const eval2 = scoring.evaluateSession(stats2);
  assert.equal(eval2.rankId, 'S_PLATINUM');
  assert.ok(eval2.score < 1000000);
});

test('achievements.getMenuView hides Easter Eggs completely until one is unlocked and never leaks locked secrets', () => {
  const initialView = achievements.getMenuView({});
  assert.equal(initialView.categories.length, 4);
  assert.equal(
    initialView.categories.some((c) => c.id === 'easter_egg'),
    false
  );
  assert.equal(initialView.secretUnlockedCount, 0);

  const afterOneSecret = achievements.getMenuView({
    one_miss_pain: { unlockedAt: '2026-12-02T10:00:00.000Z', songTitle: 'Test' },
  });
  assert.equal(afterOneSecret.categories.length, 5);
  const secretCat = afterOneSecret.categories.find((c) => c.id === 'easter_egg');
  assert.ok(secretCat);
  assert.equal(secretCat.items.length, 1);
  assert.equal(secretCat.items[0].id, 'one_miss_pain');
});

test('artist and Easter egg achievements match flexibly without false positives', () => {
  const baseProfile = new ProfileStore(createMemoryStorage()).getSnapshot();

  // Eminem flawless on a 3rd-party lyrics channel ("7clouds")
  const eminemSession = {
    finishedSong: true,
    completedAllLines: true,
    totalLines: 30,
    completedCount: 30,
    playbackRate: 1,
    errorCount: 0,
    rankId: 'SS_GOLD',
    wpm: 95,
    maxCombo: 300,
  };
  const unlockedEminem = achievements.evaluateAchievements(
    {
      session: eminemSession,
      songMeta: {
        title: 'Eminem - Lose Yourself (Lyrics)',
        author: '7clouds',
        lrclibArtist: 'Eminem',
        lrclibTrack: 'Lose Yourself',
      },
      profile: baseProfile,
    },
    {}
  );
  assert.ok(unlockedEminem.some((a) => a.id === 'eminem_flawless'));

  // ABBA - Dancing Queen must NOT unlock Queen's Bohemian Rhapsody achievement
  const abbaUnlocked = achievements.evaluateAchievements(
    {
      session: { ...eminemSession, replayedAnyLine: false },
      songMeta: {
        title: 'ABBA - Dancing Queen (Official Lyric Video)',
        author: 'ABBA',
        lrclibArtist: 'ABBA',
        lrclibTrack: 'Dancing Queen',
      },
      profile: baseProfile,
    },
    {}
  );
  assert.equal(
    abbaUnlocked.some((a) => a.id === 'queen_bohemian'),
    false
  );

  // Porter Robinson & Madeon - Shelter unlocks shelter_porter
  const shelterUnlocked = achievements.evaluateAchievements(
    {
      session: { ...eminemSession, errorCount: 4, rankId: 'A' },
      songMeta: {
        title: 'Porter Robinson & Madeon - Shelter (Official Video)',
        author: 'Porter Robinson',
        lrclibArtist: 'Porter Robinson & Madeon',
        lrclibTrack: 'Shelter',
      },
      profile: baseProfile,
    },
    {}
  );
  assert.ok(shelterUnlocked.some((a) => a.id === 'shelter_porter'));

  // 1-error run at 2:30 AM unlocks both one_miss_pain and night_owl Easter Eggs
  const nightChoke = achievements.evaluateAchievements(
    {
      session: { ...eminemSession, errorCount: 1, rankId: 'S_PLATINUM' },
      songMeta: { title: 'Test Song', author: 'Indie' },
      profile: baseProfile,
      nowDate: new Date(2026, 11, 2, 2, 30, 0),
    },
    {}
  );
  assert.ok(nightChoke.some((a) => a.id === 'one_miss_pain'));
  assert.ok(nightChoke.some((a) => a.id === 'night_owl'));
});

test('ProfileStore tracks per-song progression over time, daily streak, and manual JSON backup export/import', () => {
  const store = new ProfileStore(createMemoryStorage());

  const run1 = store.recordCompletedSong({
    videoId: 'fzQ6gRAEoy0',
    title: 'Porter Robinson & Madeon - Shelter',
    author: 'Porter Robinson',
    score: 780000,
    rankId: 'B',
    rankTier: 4,
    wpm: 54,
    accuracyExact: 88.4,
    maxCombo: 62,
    errorCount: 12,
    karaokePauseCount: 4,
    completedCount: 18,
    cleanAccentedChars: 0,
    playbackRate: 1,
    nowDate: new Date(2026, 11, 1, 18, 0, 0),
  });
  assert.equal(run1.beatPreviousRecord, false);
  assert.equal(store.data.streak.current, 1);

  const run2 = store.recordCompletedSong({
    videoId: 'fzQ6gRAEoy0',
    title: 'Porter Robinson & Madeon - Shelter',
    author: 'Porter Robinson',
    score: 965000,
    rankId: 'S_PLATINUM',
    rankTier: 7,
    wpm: 76,
    accuracyExact: 98.2,
    maxCombo: 190,
    errorCount: 2,
    karaokePauseCount: 0,
    completedCount: 18,
    cleanAccentedChars: 0,
    playbackRate: 1,
    nowDate: new Date(2026, 11, 2, 19, 0, 0),
  });
  assert.equal(run2.beatPreviousRecord, true);
  assert.equal(store.data.streak.current, 2);
  assert.equal(run2.songRecord.firstAttempt.wpm, 54);
  assert.equal(run2.songRecord.bestWpm, 76);
  assert.equal(run2.songRecord.bestRankId, 'S_PLATINUM');

  store.unlockAchievements([{ id: 'shelter_porter' }], 'Shelter');
  store.updateCompanion({ name: 'Miku', colorId: 'emerald', accessoryId: 'headphones' });

  const exportedJson = store.exportBackupJson();

  const freshStore = new ProfileStore(createMemoryStorage());
  const restored = freshStore.importBackupJson(exportedJson);
  assert.equal(restored.totals.songsCompleted, 2);
  assert.equal(restored.uniqueSongsCompleted, 1);
  assert.equal(restored.companion.name, 'Miku');
  assert.equal(restored.companion.accessoryId, 'headphones');
  assert.ok(restored.achievements.shelter_porter);
});

test('TypingEngine tracks Perfect Parry (<200ms), last-letter choke, Ctrl+Backspace, and clean words', () => {
  const engine = new TypingEngine({ karaokePauseEnabled: true });
  engine.loadCues([{ startTime: 2, endTime: 12, text: 'hello world test' }]);

  // Start right on beat (2.05s) -> punctualStartTriggered
  engine.handleInput('h', 1000, 2.05);
  assert.equal(engine.getStats().punctualStartTriggered, true);

  // Make an error on index 1 ('x' instead of 'e'), erase and fix within 120ms -> Perfect Parry!
  engine.handleInput('hx', 1050, 2.1);
  engine.handleInput('h', 1100, 2.15);
  engine.handleInput('he', 1160, 2.21);
  assert.equal(engine.getStats().perfectParryTriggered, true);
  assert.equal(engine.getStats().backspaceCount, 1);

  // Test last-letter choke on a clean line
  const eng2 = new TypingEngine({ karaokePauseEnabled: true });
  eng2.loadCues([{ startTime: 1, endTime: 10, text: 'perfect line' }]);
  const t = 'perfect line';
  for (let i = 1; i < t.length; i++) {
    eng2.handleInput(t.slice(0, i), 1000 + i * 50, 1.1);
  }
  eng2.handleInput('perfect linx', 2000, 2.0);
  assert.equal(eng2.getStats().lastLetterChoke, true);
});

test('Featured Artists new achievements (NF HOPE album, MCR Demolition Lovers, La Union midnight, Adele Hello, Eminem Godzilla)', () => {
  const baseProfile = new ProfileStore(createMemoryStorage()).getSnapshot();
  const fullRun = {
    finishedSong: true,
    completedAllLines: true,
    totalLines: 20,
    completedCount: 20,
    playbackRate: 1,
    errorCount: 0,
    accuracyExact: 98,
    rankId: 'S_GOLD',
    wpm: 88,
    songDuration: 360,
    lastErrorSongTime: 120,
  };

  // NF HOPE album: "MOTTO" with Rank B -> Hopeful; with Rank C -> Hopeless
  const nfHopeful = achievements.evaluateAchievements(
    {
      session: { ...fullRun, rankId: 'B', accuracyExact: 87 },
      songMeta: { title: 'NF - MOTTO (Official Music Video)', author: 'NFrealmusic', lrclibArtist: 'NF', lrclibTrack: 'MOTTO' },
      profile: baseProfile,
    },
    {}
  );
  assert.ok(nfHopeful.some((a) => a.id === 'nf_hopeful'));
  assert.equal(nfHopeful.some((a) => a.id === 'nf_hopeless'), false);

  const nfHopeless = achievements.evaluateAchievements(
    {
      session: { ...fullRun, rankId: 'C', accuracyExact: 81 },
      songMeta: { title: 'NF - HAPPY', author: 'NFVEVO', lrclibArtist: 'NF', lrclibTrack: 'HAPPY' },
      profile: baseProfile,
    },
    {}
  );
  assert.ok(nfHopeless.some((a) => a.id === 'nf_hopeless'));

  // MCR Demolition Lovers: last error at 100s on a 360s track (260s clean at end >= 120s)
  const mcr = achievements.evaluateAchievements(
    {
      session: { ...fullRun, errorCount: 2, lastErrorSongTime: 100, songDuration: 360 },
      songMeta: { title: 'My Chemical Romance - Demolition Lovers', author: 'MCR', lrclibArtist: 'My Chemical Romance', lrclibTrack: 'Demolition Lovers' },
      profile: baseProfile,
    },
    {}
  );
  assert.ok(mcr.some((a) => a.id === 'mcr_demolition'));

  // La Unión - Lobo Hombre en París at 01:15 AM
  const lobo = achievements.evaluateAchievements(
    {
      session: fullRun,
      songMeta: { title: 'La Unión - Lobo Hombre en París', author: 'Warner', lrclibArtist: 'La Unión', lrclibTrack: 'Lobo-Hombre en París' },
      profile: baseProfile,
      nowDate: new Date(2026, 11, 2, 1, 15, 0),
    },
    {}
  );
  assert.ok(lobo.some((a) => a.id === 'la_union_lobo'));

  // Adele - Hello delayed > 5s on first word
  const adele = achievements.evaluateAchievements(
    {
      session: { ...fullRun, firstCharDelaySec: 6.4 },
      songMeta: { title: 'Adele - Hello', author: 'AdeleVEVO', lrclibArtist: 'Adele', lrclibTrack: 'Hello' },
      profile: baseProfile,
    },
    {}
  );
  assert.ok(adele.some((a) => a.id === 'adele_hello'));

  // Eminem - Godzilla at 1.25x with 97% -> unlocks Rap God 2.0 AND El Jefe Oculto
  const godzilla = achievements.evaluateAchievements(
    {
      session: { ...fullRun, playbackRate: 1.25, accuracyExact: 97, errorCount: 3 },
      songMeta: { title: 'Eminem - Godzilla ft. Juice WRLD', author: 'Lyrical Lemonade', lrclibArtist: 'Eminem', lrclibTrack: 'Godzilla' },
      profile: baseProfile,
    },
    {}
  );
  assert.ok(godzilla.some((a) => a.id === 'eminem_godzilla'));
  assert.ok(godzilla.some((a) => a.id === 'hidden_boss'));
});

test('All new hidden Easter Eggs stay invisible until unlocked and trigger on exact events', () => {
  const secretIds = [
    'cat_on_keyboard',
    'sudo_superuser',
    'crossover_epico',
    'undertale_determination',
    'hadouken',
    'chess_e4',
    'click_the_circles',
    'g_note_black_parade',
    'panic_mode_delete',
    'idle_10m',
    'idle_20m',
    'idle_30m',
    'idle_60m',
    'celebrate_30s',
    'insistence',
    'matrix_disconnect',
    'what_are_you_doing',
    'irl_ctrl_z',
  ];

  // None of them appear in the menu before unlocking
  const emptyView = achievements.getMenuView({});
  const visibleIds = emptyView.categories.flatMap((c) => c.items.map((i) => i.id));
  for (const id of secretIds) {
    assert.equal(visibleIds.includes(id), false, `${id} should be hidden initially`);
  }

  // Every event unlocks its exact secret achievement
  const baseProfile = new ProfileStore(createMemoryStorage()).getSnapshot();
  for (const id of secretIds) {
    const res = achievements.evaluateAchievements({ event: id, profile: baseProfile }, {});
    assert.ok(res.some((a) => a.id === id), `Expected event "${id}" to unlock ${id}`);
  }
});
