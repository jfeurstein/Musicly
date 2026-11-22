'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanLyricLine, normalizeCues } = require('../server/lyricsCleaner');

test('strips musical notes and music emojis while keeping text and punctuation', () => {
  assert.equal(
    cleanLyricLine('♪ I do the same thing, I told you that I never would. ♪'),
    'I do the same thing, I told you that I never would.'
  );
  assert.equal(cleanLyricLine('♫ ♬ 🎵 🎶'), '');
});

test('strips parenthetical and bracketed background noises and echoes', () => {
  assert.equal(
    cleanLyricLine('I need you to stay, need you to stay, hey (oh)'),
    'I need you to stay, need you to stay, hey'
  );
  assert.equal(
    cleanLyricLine('[Chorus] Hello (echo (yeah)), world! (applause)'),
    'Hello, world!'
  );
  assert.equal(cleanLyricLine('(Music)'), '');
  assert.equal(cleanLyricLine('[Instrumental]'), '');
});

test('preserves uppercase, apostrophes, Spanish accents, commas, and periods', () => {
  assert.equal(
    cleanLyricLine("¡Qué difícil es decir que no, cuando aún te extraño! I’d never lie."),
    "¡Qué difícil es decir que no, cuando aún te extraño! I'd never lie."
  );
  assert.equal(
    cleanLyricLine('<i>&quot;Canción&quot; &amp; Café, señor.</i>'),
    '"Canción" & Café, señor.'
  );
});

test('normalizes overlapping cue timestamps and discards empty noise cues', () => {
  const cues = normalizeCues([
    { startTime: 10, endTime: 12, text: '♪ ♪' },
    { startTime: 13.1, endTime: 18.0, text: '♪ First line, yes. ♪' },
    { startTime: 16.0, endTime: 20.0, text: 'Second line (ooh)' },
  ]);

  assert.equal(cues.length, 2);
  assert.equal(cues[0].text, 'First line, yes.');
  assert.equal(cues[1].text, 'Second line');
  assert.ok(cues[0].endTime < cues[1].startTime, 'endTime should be clamped before next cue');
});
