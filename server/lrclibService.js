'use strict';

const { cleanLyricLine, normalizeCues } = require('./lyricsCleaner');

const LRCLIB_BASE = 'https://lrclib.net/api';
const USER_AGENT = 'Musicly/1.0.0 (https://github.com/jfeurstein/Musicly)';

/**
 * Strips YouTube-specific noise from video titles to maximize LRCLIB match accuracy.
 * Examples:
 *  "The Kid LAROI, Justin Bieber - STAY (Official Video)" -> "The Kid LAROI, Justin Bieber - STAY"
 *  "Coldplay - Viva La Vida (Official Music Video) [4K]" -> "Coldplay - Viva La Vida"
 */
function cleanYouTubeTitleForSearch(rawTitle = '', authorName = '') {
  let title = String(rawTitle || '').trim();

  // 1. Remove common YouTube video tags in parentheses/brackets
  const noiseTagPattern =
    /[\(\[\{][^)\]\}]*(?:official|video|audio|lyric|lyrics|visualizer|hd|4k|uhd|remaster|remastered|mv|m\/v|live|vevo|sub|español|espanol|traducida|letra|explicit|clean|hq|full|version|ver\.|clip|prod\.|music\s*video|short\s*film|animation|animated|crunchyroll|pictures|ost|soundtrack|theme|opening|ending)[^)\]\}]*[\)\]\}]/gi;

  title = title.replace(noiseTagPattern, ' ');

  // Remove standalone hashtags or trailing channel separators like "| VEVO"
  title = title.replace(/#\S+/g, ' ');
  title = title.replace(/\s*\|\s*.*$/, ' ');
  title = title.replace(/["'“”]/g, ' ');
  title = title.replace(/\s+/g, ' ').trim();

  // Also build a completely bracket-free variant (preserving feat. content first if any)
  const strippedBrackets = title
    .replace(/\((?:feat\.?|ft\.?|featuring)\s+([^)]+)\)/gi, ' $1 ')
    .replace(/\[(?:feat\.?|ft\.?|featuring)\s+([^\]]+)\]/gi, ' $1 ')
    .replace(/\([^()]*\)/g, ' ')
    .replace(/\[[^\[\]]*\]/g, ' ')
    .replace(/\{[^{}]*\}/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[-–—\s]+$/, '')
    .trim();

  // Clean author channel suffix (" - Topic", "VEVO", "Official")
  const cleanAuthor = String(authorName || '')
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\s*Official$/i, '')
    .trim();

  const baseTitle = strippedBrackets || title;

  // Build progressive search queries from most specific to broader
  const queries = [];
  const pushQuery = (q) => {
    const norm = String(q || '').replace(/\s+/g, ' ').trim();
    if (norm && !queries.some((existing) => existing.toLowerCase() === norm.toLowerCase())) {
      queries.push(norm);
    }
  };

  if (baseTitle) {
    pushQuery(baseTitle);
    if (title && title.toLowerCase() !== baseTitle.toLowerCase()) {
      pushQuery(title);
    }

    // Without feat. / punctuation dashes
    const withoutFeat = baseTitle
      .replace(/\b(?:feat\.?|ft\.?|featuring)\b.*/i, '')
      .replace(/[-–—]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    pushQuery(withoutFeat);

    // If title doesn't already mention the artist/author, add "Author Title"
    if (
      cleanAuthor &&
      !baseTitle.toLowerCase().includes(cleanAuthor.toLowerCase()) &&
      !baseTitle.includes(' - ')
    ) {
      queries.unshift(`${cleanAuthor} ${baseTitle}`);
    }

    // Also try "PrimaryArtist TrackOnly" when title has "Artist1 & Artist2 - Track"
    const dashParts = baseTitle.split(/\s+[-–—]\s+/);
    if (dashParts.length >= 2) {
      const trackOnly = dashParts.slice(1).join(' ').trim();
      const artistOnly = dashParts[0].split(/[,&]/)[0].trim();
      if (artistOnly && trackOnly) {
        pushQuery(`${artistOnly} ${trackOnly}`);
      }
    }
  }

  return {
    cleanedTitle: baseTitle,
    cleanAuthor,
    isExtendedOrShortFilm: /\b(?:short\s*film|extended)\b/i.test(rawTitle),
    queries,
  };
}

/**
 * Parses synced LRC text into karaoke cues with accurate start & end times.
 * Preserves empty timestamped lines as phrase end boundaries so long instrumental
 * gaps are accurately detected for the skip-gap feature.
 */
function parseLrc(lrcText, durationSeconds = 0) {
  if (!lrcText || typeof lrcText !== 'string') return [];

  const rawEvents = [];
  const timeTagRegex = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
  const lines = lrcText.split(/\r?\n/);

  for (const line of lines) {
    const timestamps = [];
    let match;
    timeTagRegex.lastIndex = 0;

    while ((match = timeTagRegex.exec(line)) !== null) {
      const minutes = parseInt(match[1], 10);
      const seconds = parseInt(match[2], 10);
      let frac = 0;
      if (match[3]) {
        const rawFrac = match[3];
        frac = parseInt(rawFrac, 10) / Math.pow(10, rawFrac.length);
      }
      timestamps.push(minutes * 60 + seconds + frac);
    }

    if (timestamps.length === 0) continue;

    // Strip all [mm:ss.xx] tags AND enhanced inline word timestamps <mm:ss.xx>
    const rawContent = line
      .replace(timeTagRegex, '')
      .replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g, '')
      .trim();

    const cleaned = cleanLyricLine(rawContent);

    for (const startTime of timestamps) {
      rawEvents.push({
        startTime,
        text: cleaned, // may be '' if this line was an instrumental break marker
      });
    }
  }

  rawEvents.sort((a, b) => a.startTime - b.startTime);

  // Assign endTime using the NEXT event timestamp (including empty break markers!)
  const timedLyricCues = [];
  for (let i = 0; i < rawEvents.length; i++) {
    const current = rawEvents[i];
    if (!current.text) continue; // break marker already served to cap previous cue

    const next = rawEvents[i + 1];
    const estimatedPhraseLen = Math.max(2.6, Math.min(9.5, current.text.length * 0.145 + 1.4));
    let endTime;

    if (next) {
      const delta = next.startTime - current.startTime;
      if (!next.text) {
        // Explicit instrumental break marker: trust its timestamp (capped cleanly)
        endTime = Math.min(next.startTime, current.startTime + Math.max(estimatedPhraseLen, 12));
      } else if (delta > estimatedPhraseLen + 3.5) {
        // Long gap before next lyric line: end karaoke phrase naturally so gap-skip triggers cleanly
        endTime = current.startTime + estimatedPhraseLen;
      } else {
        endTime = Math.max(current.startTime + 0.6, next.startTime - 0.08);
      }
    } else {
      endTime = current.startTime + estimatedPhraseLen;
      if (durationSeconds > 0 && endTime > durationSeconds) {
        endTime = Math.max(current.startTime + 0.8, durationSeconds - 0.2);
      }
    }

    timedLyricCues.push({
      startTime: current.startTime,
      endTime,
      text: current.text,
    });
  }

  return normalizeCues(timedLyricCues, durationSeconds);
}

function tokenize(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1);
}

function scoreLrclibCandidate(item, queryTokens, targetDuration, isExtendedOrShortFilm = false) {
  let score = 0;

  if (item.syncedLyrics && item.syncedLyrics.trim().length > 0) {
    score += 100;
  } else if (item.plainLyrics && item.plainLyrics.trim().length > 0) {
    score += 10;
  }

  if (item.instrumental) {
    score -= 80;
  }

  const candidateTokens = new Set(
    tokenize(`${item.artistName || ''} ${item.trackName || ''}`)
  );
  if (queryTokens.length > 0) {
    let overlap = 0;
    for (const tok of queryTokens) {
      if (candidateTokens.has(tok)) overlap++;
    }
    score += (overlap / queryTokens.length) * 50;
  }

  if (targetDuration > 0 && Number.isFinite(item.duration)) {
    const diff = Math.abs(item.duration - targetDuration);
    if (diff <= 3) score += 38;
    else if (diff <= 8) score += 24;
    else if (diff <= 15) score += 10;
    else if (diff > 35) score -= 18;
  } else if (isExtendedOrShortFilm && Number.isFinite(item.duration) && item.duration >= 300) {
    score += 26;
  }

  return score;
}

async function fetchLrclibQuery(query) {
  const url = `${LRCLIB_BASE}/search?q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(9000),
  });

  if (!res.ok) {
    throw new Error(`LRCLIB HTTP ${res.status}`);
  }

  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

async function searchLrclib({ title = '', author = '', duration = 0, customQuery = '' }) {
  const { cleanedTitle, isExtendedOrShortFilm, queries } = cleanYouTubeTitleForSearch(title, author);
  const searchQueries = customQuery ? [customQuery.trim()] : queries;

  if (searchQueries.length === 0) {
    return {
      queryUsed: '',
      bestMatch: null,
      cues: [],
      results: [],
    };
  }

  let rawResults = [];
  let queryUsed = searchQueries[0];

  for (const q of searchQueries) {
    try {
      const items = await fetchLrclibQuery(q);
      const hasSynced = items.some((i) => i.syncedLyrics && i.syncedLyrics.trim().length > 0);
      if (items.length > 0) {
        rawResults = items;
        queryUsed = q;
        if (hasSynced) break;
      }
    } catch {
      // Try next simplified query
    }
  }

  const queryTokens = tokenize(customQuery || cleanedTitle || queryUsed);
  const ranked = rawResults
    .map((item) => ({
      item,
      score: scoreLrclibCandidate(item, queryTokens, duration, isExtendedOrShortFilm),
    }))
    .sort((a, b) => b.score - a.score)
    .map(({ item }) => ({
      id: item.id,
      trackName: item.trackName || '',
      artistName: item.artistName || '',
      albumName: item.albumName || '',
      duration: item.duration || 0,
      instrumental: Boolean(item.instrumental),
      hasSynced: Boolean(item.syncedLyrics && item.syncedLyrics.trim().length > 0),
      syncedLyrics: item.syncedLyrics || '',
    }));

  const syncedCandidates = ranked.filter((r) => r.hasSynced);
  const best = syncedCandidates[0] || null;
  const bestCues = best ? parseLrc(best.syncedLyrics, duration || best.duration) : [];

  return {
    queryUsed,
    bestMatch: best
      ? {
          id: best.id,
          trackName: best.trackName,
          artistName: best.artistName,
          albumName: best.albumName,
          duration: best.duration,
        }
      : null,
    cues: bestCues,
    results: syncedCandidates.slice(0, 12).map((r) => ({
      id: r.id,
      trackName: r.trackName,
      artistName: r.artistName,
      albumName: r.albumName,
      duration: r.duration,
      hasSynced: r.hasSynced,
      syncedLyrics: r.syncedLyrics,
    })),
  };
}

async function fetchLrclibById(id, duration = 0) {
  const numericId = parseInt(String(id), 10);
  if (!Number.isFinite(numericId)) {
    throw new Error('Invalid LRCLIB track ID');
  }

  const res = await fetch(`${LRCLIB_BASE}/get/${numericId}`, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(9000),
  });

  if (!res.ok) {
    throw new Error(`LRCLIB track HTTP ${res.status}`);
  }

  const item = await res.json();
  const cues = item.syncedLyrics ? parseLrc(item.syncedLyrics, duration || item.duration) : [];

  return {
    match: {
      id: item.id,
      trackName: item.trackName || '',
      artistName: item.artistName || '',
      albumName: item.albumName || '',
      duration: item.duration || 0,
    },
    cues,
  };
}

module.exports = {
  cleanYouTubeTitleForSearch,
  parseLrc,
  searchLrclib,
  fetchLrclibById,
};
