'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  extractVideoId,
  cleanLyricLine,
  cleanYouTubeTitleForSearch,
  pickBestLrclibForDuration,
  parseLrc,
  parseSrtOrVtt,
} = require('../docs/js/lyricsClient');

test('client extractVideoId handles YouTube links cleanly including youtu.be with ?si=', () => {
  assert.equal(
    extractVideoId('https://youtu.be/fzQ6gRAEoy0?si=WIS7xnh0-9wJkRzL'),
    'fzQ6gRAEoy0'
  );
  assert.equal(extractVideoId('https://www.youtube.com/watch?v=kTJczUoc26U'), 'kTJczUoc26U');
  assert.equal(extractVideoId('invalid-link'), null);
});

test('client cleanYouTubeTitleForSearch strips multi-bracket Short Film & Official Video metadata', () => {
  const cleaned = cleanYouTubeTitleForSearch(
    'Porter Robinson & Madeon - Shelter (Official Video) (Short Film with A-1 Pictures & Crunchyroll)',
    'Porter Robinson'
  );
  assert.equal(cleaned.cleanedTitle, 'Porter Robinson & Madeon - Shelter');
  assert.equal(cleaned.isExtendedOrShortFilm, true);
  assert.ok(cleaned.queries.includes('Porter Robinson & Madeon - Shelter'));
  assert.ok(cleaned.queries.includes('Porter Robinson Shelter'));
});

test('pickBestLrclibForDuration selects matching duration track (366s Short Film vs 219s Audio)', () => {
  const results = [
    { id: 1, trackName: 'Shelter', duration: 366, syncedLyrics: '[01:28.00] I could never find' },
    { id: 2, trackName: 'Shelter', duration: 219, syncedLyrics: '[00:15.00] I could never find' },
  ];
  const shortFilmPick = pickBestLrclibForDuration(results, 367);
  assert.equal(shortFilmPick.match.id, 1);
  assert.equal(shortFilmPick.cues[0].startTime, 88);

  const audioPick = pickBestLrclibForDuration(results, 220);
  assert.equal(audioPick.match.id, 2);
  assert.equal(audioPick.cues[0].startTime, 15);
});

test('client cleanLyricLine strips notes & parentheticals while keeping accents and punctuation', () => {
  assert.equal(
    cleanLyricLine('♪ ¡Hola, mundo! (eco) I’d stay. ♪'),
    "¡Hola, mundo! I'd stay."
  );
});

test('client parseSrtOrVtt parses SRT, VTT, and LRC subtitle formats', () => {
  const srt = [
    '1',
    '00:00:13,120 --> 00:00:17,500',
    '♪ I do the same thing, I told you (oh) ♪',
    '',
    '2',
    '00:00:18,000 --> 00:00:22,000',
    '¡Qué canción tan increíble!',
  ].join('\n');

  const cues = parseSrtOrVtt(srt);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].startTime, 13.12);
  assert.equal(cues[0].text, 'I do the same thing, I told you');
  assert.equal(cues[1].text, '¡Qué canción tan increíble!');

  const lrcCues = parseLrc('[00:10.00] First line\n[00:15.00] \n[00:25.00] Second line');
  assert.equal(lrcCues.length, 2);
  assert.equal(lrcCues[0].endTime, 15);
});
