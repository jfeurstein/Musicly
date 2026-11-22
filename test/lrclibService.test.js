'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanYouTubeTitleForSearch, parseLrc } = require('../server/lrclibService');
const { extractVideoId } = require('../server/youtubeService');

test('extracts YouTube video IDs from standard, short, shorts, music, and raw ID formats', () => {
  assert.equal(extractVideoId('https://www.youtube.com/watch?v=kTJczUoc26U'), 'kTJczUoc26U');
  assert.equal(extractVideoId('https://youtu.be/kTJczUoc26U?si=abc'), 'kTJczUoc26U');
  assert.equal(extractVideoId('https://music.youtube.com/watch?v=kTJczUoc26U'), 'kTJczUoc26U');
  assert.equal(extractVideoId('https://www.youtube.com/shorts/kTJczUoc26U'), 'kTJczUoc26U');
  assert.equal(extractVideoId('kTJczUoc26U'), 'kTJczUoc26U');
  assert.equal(extractVideoId('https://example.com/not-youtube'), null);
});

test('cleans YouTube noise tags from titles for LRCLIB search', () => {
  const res = cleanYouTubeTitleForSearch(
    'The Kid LAROI, Justin Bieber - STAY (Official Video) [4K]',
    'TheKidLAROIVEVO'
  );
  assert.equal(res.cleanedTitle, 'The Kid LAROI, Justin Bieber - STAY');
  assert.ok(res.queries.length >= 1);
});

test('parses synced LRC lyrics preserving instrumental breaks as clean endTime boundaries', () => {
  const sampleLrc = [
    '[00:13.12] I do the same thing, I told you that I never would',
    '[00:18.50] ',
    '[00:33.77] I told you I’d change (yeah), even when I knew I never could.',
    '[00:36.40] ♪ Can’t find nobody else! ♪',
  ].join('\n');

  const cues = parseLrc(sampleLrc, 158);
  assert.equal(cues.length, 3);
  assert.equal(cues[0].startTime, 13.12);
  assert.equal(cues[0].endTime, 18.5);
  assert.equal(cues[1].startTime, 33.77);
  assert.equal(cues[1].text, "I told you I'd change, even when I knew I never could.");
  assert.equal(cues[2].text, "Can't find nobody else!");
});
