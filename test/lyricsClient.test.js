'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  extractVideoId,
  cleanLyricLine,
  parseLrc,
  parseSrtOrVtt,
} = require('../docs/js/lyricsClient');

test('client extractVideoId handles YouTube links cleanly', () => {
  assert.equal(extractVideoId('https://www.youtube.com/watch?v=kTJczUoc26U'), 'kTJczUoc26U');
  assert.equal(extractVideoId('https://youtu.be/kTJczUoc26U'), 'kTJczUoc26U');
  assert.equal(extractVideoId('invalid-link'), null);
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
