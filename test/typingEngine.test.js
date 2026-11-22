'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { TypingEngine } = require('../renderer/js/typingEngine');

const SAMPLE_CUES = [
  { index: 0, startTime: 14.0, endTime: 18.0, text: "I'd say, ¡Hola!" },
  { index: 1, startTime: 34.0, endTime: 38.0, text: 'Second line.' },
];

test('strictly validates uppercase, apostrophes, accents, and punctuation', () => {
  const engine = new TypingEngine();
  engine.loadCues(SAMPLE_CUES);

  // Wrong case ('i' instead of 'I')
  const wrong = engine.handleInput('i', 1000);
  assert.equal(wrong.hadError, true);
  assert.equal(wrong.completedLine, false);

  // Backspace and type exact match
  engine.handleInput('', 1100);
  const res = engine.handleInput("I'd say, ¡Hola!", 2500);
  assert.equal(res.completedLine, true);
  assert.equal(engine.isCurrentLineCompleted(), true);
});

test('karaoke auto-pauses at phrase end and auto-resumes when user finishes typing', () => {
  const engine = new TypingEngine({ karaokePauseEnabled: true });
  engine.loadCues(SAMPLE_CUES);

  // Song reaches end of line 0 while user has only typed part of it
  engine.handleInput("I'd say", 1000);
  const pauseTick = engine.onTimeUpdate(18.05, true);
  assert.equal(pauseTick.action, 'karaoke-pause');
  assert.equal(engine.isKaraokePaused, true);

  // User completes the exact line -> auto-resumes and advances to line 1
  const finishRes = engine.handleInput("I'd say, ¡Hola!", 2400);
  assert.equal(finishRes.completedLine, true);
  assert.equal(finishRes.shouldResume, true);
  assert.equal(finishRes.advanceNow, true);
  assert.equal(engine.currentIndex, 1);
  assert.equal(engine.isKaraokePaused, false);
});

test('detects long intro and inter-line instrumental gaps and computes skip targets', () => {
  const engine = new TypingEngine({ gapThresholdSec: 5.5, skipLeadInSec: 1.4 });
  engine.loadCues(SAMPLE_CUES);

  // At t=1.0s before 14.0s intro -> skip intro available
  const introTick = engine.onTimeUpdate(1.0, true);
  assert.ok(introTick.skipOpportunity);
  assert.equal(introTick.skipOpportunity.type, 'intro');
  assert.equal(introTick.skipOpportunity.targetTime, 12.6);

  // Execute manual skip
  const skipped = engine.executeSkip(1.0);
  assert.equal(skipped.targetTime, 12.6);

  // Complete line 0 at t=17.5s -> 16.5s gap before line 1 (34.0s)
  engine.handleInput("I'd say, ¡Hola!", 3000);
  const gapTick = engine.onTimeUpdate(18.0, true);
  assert.ok(gapTick.skipOpportunity);
  assert.equal(gapTick.skipOpportunity.type, 'gap');
  assert.equal(gapTick.skipOpportunity.targetIndex, 1);
  assert.equal(gapTick.skipOpportunity.targetTime, 32.6);
});

test('auto-skip mode automatically jumps long intros when enabled', () => {
  const engine = new TypingEngine({ autoSkipEnabled: true, gapThresholdSec: 5.5, skipLeadInSec: 1.4 });
  engine.loadCues(SAMPLE_CUES);

  const tick = engine.onTimeUpdate(0.5, true);
  assert.equal(tick.action, 'auto-skip');
  assert.equal(tick.reason, 'intro');
  assert.equal(tick.targetTime, 12.6);
});
