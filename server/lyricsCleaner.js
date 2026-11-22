'use strict';

/**
 * Subtitle & lyric sanitization utilities for Musicly.
 *
 * Rules:
 * - Removes musical notes (♪, ♫, ♬, ♩, 🎵, 🎶, etc.)
 * - Removes parenthetical / bracketed background noises, echoes, and tags: (...), [...], {...}
 * - Removes HTML tags and decodes HTML entities
 * - Normalizes typographic quotes/apostrophes/dashes to standard keyboard characters
 * - Preserves uppercase/lowercase, apostrophes, accents/diacritics, commas, periods, and standard punctuation
 */

const NAMED_ENTITIES = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
  '&#39;': "'",
  '&nbsp;': ' ',
  '&ndash;': '-',
  '&mdash;': '-',
  '&hellip;': '...',
  '&lsquo;': "'",
  '&rsquo;': "'",
  '&ldquo;': '"',
  '&rdquo;': '"',
};

function decodeHtmlEntities(text) {
  if (!text) return '';
  return String(text)
    .replace(/&(?:amp|lt|gt|quot|apos|#39|nbsp|ndash|mdash|hellip|lsquo|rsquo|ldquo|rdquo);/gi, (match) => {
      return NAMED_ENTITIES[match.toLowerCase()] ?? match;
    })
    .replace(/&#(\d+);/g, (_, num) => {
      const code = parseInt(num, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function stripDelimitedSegments(text) {
  let result = text;
  let prev = '';
  let guard = 0;

  // Iteratively strip (...), [...], {...} to handle nested background cues/echoes
  while (result !== prev && guard < 8) {
    prev = result;
    result = result
      .replace(/\([^()]*\)/g, ' ')
      .replace(/\[[^\[\]]*\]/g, ' ')
      .replace(/\{[^{}]*\}/g, ' ');
    guard++;
  }

  // Strip any stray unclosed trailing/leading brackets left from malformed captions
  result = result.replace(/[()\[\]{}]/g, ' ');
  return result;
}

function cleanLyricLine(rawText) {
  if (!rawText || typeof rawText !== 'string') return '';

  let text = decodeHtmlEntities(rawText);

  // Remove HTML / styling tags (e.g. <i>, <font color="...">)
  text = text.replace(/<[^>]*>/g, ' ');

  // Flatten line breaks and tabs inside a single cue
  text = text.replace(/[\r\n\t]+/g, ' ');

  // Remove caption speaker chevron markers like ">> "
  text = text.replace(/(?:^|\s)>>+\s*/g, ' ');

  // Remove musical notes, music symbols, and audio emojis
  text = text.replace(/[\u2669-\u266F\u{1D100}-\u{1D1FF}\u{1F3B5}\u{1F3B6}\u{1F3A4}\u{1F3A7}\u{1F3BC}\u{1F50A}\u{1F509}]/gu, ' ');

  // Remove parenthetical & bracketed noises/echoes/stage directions
  text = stripDelimitedSegments(text);

  // Normalize typographic punctuation to keyboard-typeable equivalents
  // while strictly preserving apostrophes, accents, case, commas, periods, etc.
  text = text
    .replace(/[\u2018\u2019\u201A\u201B\u2032\u00B4]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00A0/g, ' ');

  // Collapse extra spaces
  text = text.replace(/\s+/g, ' ').trim();

  // Fix spaces before punctuation left behind after stripping parentheticals (e.g., "Hey , wait" -> "Hey, wait")
  text = text.replace(/\s+([,.;:!?])/g, '$1');

  // Fix spaces right after inverted Spanish punctuation (¿ ¡)
  text = text.replace(/([¿¡])\s+/g, '$1');

  // Remove stray leading punctuation artifacts (like "- " from dialogue markers or leading comma)
  text = text.replace(/^[-–—,:;•*·]+\s*/g, '');

  // Collapse spaces again and trim
  text = text.replace(/\s+/g, ' ').trim();

  // Discard lines that contain no actual letters or numbers (e.g. pure symbols/dashes/dots)
  if (!/[\p{L}\p{N}]/u.test(text)) {
    return '';
  }

  return text;
}

/**
 * Cleans and normalizes an array of timed cues into karaoke-ready phrases.
 * @param {Array<{startTime: number, endTime?: number, text: string}>} rawCues
 * @param {number} [durationSeconds]
 * @returns {Array<{index: number, startTime: number, endTime: number, text: string}>}
 */
function normalizeCues(rawCues, durationSeconds = 0) {
  if (!Array.isArray(rawCues) || rawCues.length === 0) return [];

  // Sort chronologically first
  const sorted = rawCues
    .filter((cue) => cue && Number.isFinite(cue.startTime) && cue.startTime >= 0)
    .map((cue) => ({
      startTime: Number(cue.startTime),
      endTime: Number.isFinite(cue.endTime) ? Number(cue.endTime) : null,
      text: cleanLyricLine(cue.text),
    }))
    .filter((cue) => cue.text.length > 0)
    .sort((a, b) => a.startTime - b.startTime);

  // Deduplicate immediate identical lines within 0.4s
  const deduped = [];
  for (const cue of sorted) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.text === cue.text && Math.abs(cue.startTime - prev.startTime) < 0.4) {
      if (cue.endTime && (!prev.endTime || cue.endTime > prev.endTime)) {
        prev.endTime = cue.endTime;
      }
      continue;
    }
    deduped.push({ ...cue });
  }

  // Compute safe non-overlapping karaoke end times
  const result = deduped.map((cue, idx) => {
    const next = deduped[idx + 1];
    const estimatedDuration = Math.max(2.2, Math.min(10, cue.text.length * 0.14 + 1.2));
    let endTime = cue.endTime && cue.endTime > cue.startTime + 0.3
      ? cue.endTime
      : cue.startTime + estimatedDuration;

    if (next) {
      // Never overlap into the next phrase
      const maxEnd = Math.max(cue.startTime + 0.5, next.startTime - 0.08);
      if (endTime > maxEnd) {
        endTime = maxEnd;
      }
    } else if (durationSeconds > 0 && endTime > durationSeconds) {
      endTime = Math.max(cue.startTime + 0.8, durationSeconds - 0.2);
    }

    return {
      index: idx,
      startTime: Number(cue.startTime.toFixed(2)),
      endTime: Number(Math.max(cue.startTime + 0.5, endTime).toFixed(2)),
      text: cue.text,
    };
  });

  return result;
}

module.exports = {
  decodeHtmlEntities,
  cleanLyricLine,
  normalizeCues,
};
