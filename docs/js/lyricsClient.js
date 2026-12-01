(function (global) {
  'use strict';

  const LRCLIB_BASE = 'https://lrclib.net/api';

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
      .replace(
        /&(?:amp|lt|gt|quot|apos|#39|nbsp|ndash|mdash|hellip|lsquo|rsquo|ldquo|rdquo);/gi,
        (match) => NAMED_ENTITIES[match.toLowerCase()] ?? match
      )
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

    while (result !== prev && guard < 8) {
      prev = result;
      result = result
        .replace(/\([^()]*\)/g, ' ')
        .replace(/\[[^\[\]]*\]/g, ' ')
        .replace(/\{[^{}]*\}/g, ' ');
      guard++;
    }

    return result.replace(/[()\[\]{}]/g, ' ');
  }

  /**
   * Cleans a subtitle/lyric line:
   * - Removes musical notes, audio emojis, HTML tags, and parenthetical/bracketed noises or echoes
   * - Preserves uppercase/lowercase, apostrophes, accents, commas, periods, and punctuation
   */
  function cleanLyricLine(rawText) {
    if (!rawText || typeof rawText !== 'string') return '';

    let text = decodeHtmlEntities(rawText);
    text = text.replace(/<[^>]*>/g, ' ');
    text = text.replace(/[\r\n\t]+/g, ' ');
    text = text.replace(/(?:^|\s)>>+\s*/g, ' ');
    text = text.replace(
      /[\u2669-\u266F\u{1D100}-\u{1D1FF}\u{1F3B5}\u{1F3B6}\u{1F3A4}\u{1F3A7}\u{1F3BC}\u{1F50A}\u{1F509}]/gu,
      ' '
    );
    text = stripDelimitedSegments(text);
    text = text
      .replace(/[\u2018\u2019\u201A\u201B\u2032\u00B4]/g, "'")
      .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
      .replace(/\u2026/g, '...')
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/\u00A0/g, ' ');

    text = text.replace(/\s+/g, ' ').trim();
    text = text.replace(/\s+([,.;:!?])/g, '$1');
    text = text.replace(/([¿¡])\s+/g, '$1');
    text = text.replace(/^[-–—,:;•*·]+\s*/g, '');
    text = text.replace(/\s+/g, ' ').trim();

    if (!/[\p{L}\p{N}]/u.test(text)) {
      return '';
    }
    return text;
  }

  function normalizeCues(rawCues, durationSeconds = 0) {
    if (!Array.isArray(rawCues) || rawCues.length === 0) return [];

    const sorted = rawCues
      .filter((cue) => cue && Number.isFinite(cue.startTime) && cue.startTime >= 0)
      .map((cue) => ({
        startTime: Number(cue.startTime),
        endTime: Number.isFinite(cue.endTime) ? Number(cue.endTime) : null,
        text: cleanLyricLine(cue.text),
      }))
      .filter((cue) => cue.text.length > 0)
      .sort((a, b) => a.startTime - b.startTime);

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

    return deduped.map((cue, idx) => {
      const next = deduped[idx + 1];
      const estimatedDuration = Math.max(2.2, Math.min(10, cue.text.length * 0.14 + 1.2));
      let endTime =
        cue.endTime && cue.endTime > cue.startTime + 0.3
          ? cue.endTime
          : cue.startTime + estimatedDuration;

      if (next) {
        const maxEnd = Math.max(cue.startTime + 0.5, next.startTime - 0.08);
        if (endTime > maxEnd) endTime = maxEnd;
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
  }

  function extractVideoId(input) {
    if (!input || typeof input !== 'string') return null;
    const trimmed = input.trim();

    if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
      return trimmed;
    }

    try {
      const normalizedUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      const parsed = new URL(normalizedUrl);
      const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

      if (host === 'youtu.be') {
        const seg = parsed.pathname.split('/').filter(Boolean)[0];
        return seg && /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : null;
      }

      if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
        const v = parsed.searchParams.get('v');
        if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;

        const pathMatch = parsed.pathname.match(/^\/(?:embed|shorts|live|v)\/([a-zA-Z0-9_-]{11})/);
        if (pathMatch) return pathMatch[1];
      }
    } catch {
      // Fallback regex
    }

    const regexMatch = trimmed.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([a-zA-Z0-9_-]{11})/);
    return regexMatch ? regexMatch[1] : null;
  }

  function cleanYouTubeTitleForSearch(rawTitle = '', authorName = '') {
    let title = String(rawTitle || '').trim();

    const noiseTagPattern =
      /[\(\[\{][^)\]\}]*(?:official|video|audio|lyric|lyrics|visualizer|hd|4k|uhd|remaster|remastered|mv|m\/v|live|vevo|sub|español|espanol|traducida|letra|explicit|clean|hq|full|version|ver\.|clip|prod\.|music\s*video|short\s*film|animation|animated|crunchyroll|pictures|ost|soundtrack|theme|opening|ending)[^)\]\}]*[\)\]\}]/gi;

    title = title.replace(noiseTagPattern, ' ');
    title = title.replace(/#\S+/g, ' ');
    title = title.replace(/\s*\|\s*.*$/, ' ');
    title = title.replace(/["'“”]/g, ' ');
    title = title.replace(/\s+/g, ' ').trim();

    const strippedBrackets = title
      .replace(/\((?:feat\.?|ft\.?|featuring)\s+([^)]+)\)/gi, ' $1 ')
      .replace(/\[(?:feat\.?|ft\.?|featuring)\s+([^\]]+)\]/gi, ' $1 ')
      .replace(/\([^()]*\)/g, ' ')
      .replace(/\[[^\[\]]*\]/g, ' ')
      .replace(/\{[^{}]*\}/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/[-–—\s]+$/, '')
      .trim();

    const cleanAuthor = String(authorName || '')
      .replace(/\s*-\s*Topic$/i, '')
      .replace(/VEVO$/i, '')
      .replace(/\s*Official$/i, '')
      .trim();

    const baseTitle = strippedBrackets || title;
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

      const withoutFeat = baseTitle
        .replace(/\b(?:feat\.?|ft\.?|featuring)\b.*/i, '')
        .replace(/[-–—]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      pushQuery(withoutFeat);

      if (
        cleanAuthor &&
        !baseTitle.toLowerCase().includes(cleanAuthor.toLowerCase()) &&
        !baseTitle.includes(' - ')
      ) {
        queries.unshift(`${cleanAuthor} ${baseTitle}`);
      }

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
          frac = parseInt(match[3], 10) / Math.pow(10, match[3].length);
        }
        timestamps.push(minutes * 60 + seconds + frac);
      }

      if (timestamps.length === 0) continue;

      const rawContent = line
        .replace(timeTagRegex, '')
        .replace(/<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g, '')
        .trim();

      const cleaned = cleanLyricLine(rawContent);
      for (const startTime of timestamps) {
        rawEvents.push({ startTime, text: cleaned });
      }
    }

    rawEvents.sort((a, b) => a.startTime - b.startTime);

    const timedLyricCues = [];
    for (let i = 0; i < rawEvents.length; i++) {
      const current = rawEvents[i];
      if (!current.text) continue;

      const next = rawEvents[i + 1];
      const estimatedPhraseLen = Math.max(2.6, Math.min(9.5, current.text.length * 0.145 + 1.4));
      let endTime;

      if (next) {
        const delta = next.startTime - current.startTime;
        if (!next.text) {
          endTime = Math.min(next.startTime, current.startTime + Math.max(estimatedPhraseLen, 12));
        } else if (delta > estimatedPhraseLen + 3.5) {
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

  function parseTimestampSec(ts) {
    const parts = ts.replace(',', '.').trim().split(':').map(Number);
    if (parts.some((n) => !Number.isFinite(n))) return NaN;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return NaN;
  }

  /**
   * Parses .srt or .vtt subtitle text into normalized karaoke cues.
   */
  function parseSrtOrVtt(subText, durationSeconds = 0) {
    if (!subText || typeof subText !== 'string') return [];

    // If it looks like LRC, use parseLrc
    if (/^\s*\[\d{1,3}:\d{2}/m.test(subText)) {
      return parseLrc(subText, durationSeconds);
    }

    const blocks = subText
      .replace(/^\uFEFF/, '')
      .replace(/^WEBVTT[^\n]*\n*/i, '')
      .split(/\r?\n\r?\n+/);

    const rawCues = [];
    const arrowRe = /(\d{1,2}:)?\d{2}:\d{2}[.,]\d{2,3}\s*-->\s*(\d{1,2}:)?\d{2}:\d{2}[.,]\d{2,3}/;

    for (const block of blocks) {
      const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const timeIdx = lines.findIndex((l) => arrowRe.test(l));
      if (timeIdx === -1) continue;

      const [startRaw, endRaw] = lines[timeIdx].split('-->').map((s) => s.trim().split(/\s+/)[0]);
      const startTime = parseTimestampSec(startRaw);
      const endTime = parseTimestampSec(endRaw);
      const text = lines.slice(timeIdx + 1).join(' ');

      if (Number.isFinite(startTime) && text) {
        rawCues.push({
          startTime,
          endTime: Number.isFinite(endTime) ? endTime : undefined,
          text,
        });
      }
    }

    return normalizeCues(rawCues, durationSeconds);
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
    if (item.syncedLyrics && item.syncedLyrics.trim().length > 0) score += 100;
    else if (item.plainLyrics && item.plainLyrics.trim().length > 0) score += 10;
    if (item.instrumental) score -= 80;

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

  function pickBestLrclibForDuration(results, targetDuration) {
    if (!Array.isArray(results) || results.length === 0 || !(targetDuration > 0)) return null;
    const withLyrics = results.filter((r) => r && r.syncedLyrics);
    if (withLyrics.length === 0) return null;

    let best = null;
    let bestDiff = Infinity;
    for (const candidate of withLyrics) {
      if (!Number.isFinite(candidate.duration) || candidate.duration <= 0) continue;
      const diff = Math.abs(candidate.duration - targetDuration);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = candidate;
      }
    }
    if (!best || bestDiff > 18) return null;
    return {
      match: best,
      cues: parseLrc(best.syncedLyrics, targetDuration),
    };
  }

  async function searchLrclibDirect({ title = '', author = '', duration = 0, customQuery = '' }) {
    const { cleanedTitle, isExtendedOrShortFilm, queries } = cleanYouTubeTitleForSearch(title, author);
    const searchQueries = customQuery ? [customQuery.trim()] : queries;

    if (searchQueries.length === 0) {
      return { available: false, queryUsed: '', bestMatch: null, cues: [], results: [] };
    }

    let rawResults = [];
    let queryUsed = searchQueries[0];

    for (const q of searchQueries) {
      try {
        const res = await fetch(`${LRCLIB_BASE}/search?q=${encodeURIComponent(q)}`, {
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) continue;
        const items = await res.json();
        if (Array.isArray(items) && items.length > 0) {
          rawResults = items;
          queryUsed = q;
          if (items.some((i) => i.syncedLyrics && i.syncedLyrics.trim().length > 0)) {
            break;
          }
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
        hasSynced: Boolean(item.syncedLyrics && item.syncedLyrics.trim().length > 0),
        syncedLyrics: item.syncedLyrics || '',
      }));

    const syncedCandidates = ranked.filter((r) => r.hasSynced);
    const best = syncedCandidates[0] || null;
    const bestCues = best ? parseLrc(best.syncedLyrics, duration || best.duration) : [];

    return {
      available: bestCues.length > 0,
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

  async function fetchLrclibByIdDirect(id, duration = 0) {
    const res = await fetch(`${LRCLIB_BASE}/get/${encodeURIComponent(id)}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`LRCLIB HTTP ${res.status}`);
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

  async function fetchPipedSearchClient(query) {
    if (!query || !query.trim()) return [];
    try {
      const res = await fetch(
        `https://api.piped.private.coffee/search?q=${encodeURIComponent(query.trim())}&filter=videos`
      );
      if (!res.ok) return [];
      const data = await res.json();
      const items = Array.isArray(data?.items) ? data.items : [];
      return items
        .map((it) => {
          const vid = String(it.url || '').split('v=')[1]?.split('&')[0] || '';
          return {
            videoId: vid,
            title: it.title || '',
            author: it.uploaderName || 'YouTube',
            duration: Number(it.duration) || 0,
            thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
          };
        })
        .filter((it) => it.videoId && it.title && it.duration >= 45 && it.duration <= 900);
    } catch {
      return [];
    }
  }

  async function findEmbeddableAlternativesClient(rawQuery, targetDuration = 0, excludeIds = []) {
    const cleaned = cleanYouTubeTitleForSearch(rawQuery).cleanedTitle || String(rawQuery || '').trim();
    if (!cleaned) return [];

    const [lyricsList, generalList] = await Promise.all([
      fetchPipedSearchClient(`${cleaned} lyrics`),
      fetchPipedSearchClient(cleaned),
    ]);

    const seen = new Set(Array.isArray(excludeIds) ? excludeIds : [excludeIds]);
    const combined = [];
    for (const item of [...lyricsList, ...generalList]) {
      if (!item.videoId || seen.has(item.videoId)) continue;
      seen.add(item.videoId);
      combined.push(item);
    }

    return combined
      .map((item) => {
        let score = 0;
        const lower = item.title.toLowerCase();
        const authorLower = String(item.author || '').toLowerCase();

        if (/\b(?:lyrics?|letra)\b/.test(lower)) score += 38;
        if (/\baudio\b/.test(lower)) score += 18;
        if (authorLower.endsWith('vevo')) score -= 35;
        if (/\b(?:official\s*video|music\s*video|short\s*film)\b/.test(lower)) score -= 22;
        if (
          /\b(?:remix|cover|karaoke|instrumental|slowed|reverb|nightcore|sped up|live|concert|piano|acoustic|1 hour|loop|extended|movie|fan\s*made|remake)\b/.test(
            lower
          )
        ) {
          score -= 55;
        }
        if (targetDuration > 0 && item.duration > 0 && targetDuration < 330) {
          const diff = Math.abs(item.duration - targetDuration);
          if (diff <= 4) score += 32;
          else if (diff <= 10) score += 20;
          else if (diff <= 20) score += 8;
          else score -= Math.min(35, diff / 2);
        } else if (item.duration >= 120 && item.duration <= 310) {
          score += 16;
        }
        return { item, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map(({ item }) => item);
  }

  async function fetchNoEmbedMetadata(videoId) {
    try {
      const res = await fetch(
        `https://noembed.com/embed?url=${encodeURIComponent(
          `https://www.youtube.com/watch?v=${videoId}`
        )}`
      );
      if (!res.ok) return null;
      const data = await res.json();
      if (data && data.title && !data.error) {
        return {
          title: data.title,
          author: data.author_name || 'YouTube',
          thumbnail: data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        };
      }
    } catch {
      // Ignore network / CORS error
    }
    return null;
  }

  // Track whether local/cloud /api backend is reachable so static hosting (GitHub Pages) skips failing calls quickly
  let backendAvailable = null;

  async function tryApiJson(path) {
    if (backendAvailable === false) return null;
    try {
      const res = await fetch(path, { headers: { Accept: 'application/json' } });
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        backendAvailable = false;
        return null;
      }
      const data = await res.json();
      backendAvailable = true;
      return { ok: res.ok, status: res.status, data };
    } catch {
      backendAvailable = false;
      return null;
    }
  }

  async function loadSongHybrid(rawUrl, lang = 'es') {
    const videoId = extractVideoId(rawUrl);
    if (!videoId) {
      return { ok: false, error: 'INVALID_YOUTUBE_URL' };
    }

    // 1. Try local / cloud API server first (provides YouTube direct captions + LRCLIB)
    const apiRes = await tryApiJson(
      `api/song?url=${encodeURIComponent(rawUrl)}&lang=${encodeURIComponent(lang)}`
    );
    if (apiRes) {
      if (!apiRes.ok) {
        return { ok: false, error: apiRes.data?.error || 'SONG_LOAD_FAILED', message: apiRes.data?.message };
      }
      return { ok: true, mode: 'backend', data: apiRes.data };
    }

    // 2. Pure static web mode (e.g. GitHub Pages): fetch metadata via noembed + synced lyrics directly from LRCLIB
    const meta = await fetchNoEmbedMetadata(videoId);
    const title = meta?.title || '';
    const author = meta?.author || 'YouTube';
    const lrclib = title
      ? await searchLrclibDirect({ title, author, duration: 0 })
      : { available: false, queryUsed: '', bestMatch: null, results: [], cues: [] };

    return {
      ok: true,
      mode: 'static',
      needsPlayerMetadataFallback: !title,
      data: {
        video: {
          videoId,
          title: title || `YouTube (${videoId})`,
          author,
          duration: lrclib.bestMatch?.duration || 0,
          thumbnail: meta?.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        },
        alternatives: [],
        activeSource: lrclib.available ? 'lrclib' : 'none',
        youtube: {
          available: false,
          selectedTrackId: null,
          tracks: [],
          cues: [],
        },
        lrclib,
      },
    };
  }

  async function findAlternativesHybrid(query, duration = 0, excludeIds = []) {
    const excludeStr = Array.isArray(excludeIds) ? excludeIds.join(',') : String(excludeIds || '');
    const apiRes = await tryApiJson(
      `api/youtube/alternatives?q=${encodeURIComponent(query)}&duration=${encodeURIComponent(duration)}&exclude=${encodeURIComponent(excludeStr)}`
    );
    if (apiRes && apiRes.ok && Array.isArray(apiRes.data?.alternatives) && apiRes.data.alternatives.length > 0) {
      return apiRes.data.alternatives;
    }
    return findEmbeddableAlternativesClient(query, duration, excludeIds);
  }

  async function searchLrclibHybrid(query, duration = 0) {
    const apiRes = await tryApiJson(
      `api/lrclib/search?q=${encodeURIComponent(query)}&duration=${encodeURIComponent(duration)}`
    );
    if (apiRes && apiRes.ok) return apiRes.data;
    return searchLrclibDirect({ customQuery: query, duration });
  }

  async function fetchLrclibTrackHybrid(id, duration = 0) {
    const apiRes = await tryApiJson(
      `api/lrclib/track/${encodeURIComponent(id)}?duration=${encodeURIComponent(duration)}`
    );
    if (apiRes && apiRes.ok) return apiRes.data;
    return fetchLrclibByIdDirect(id, duration);
  }

  const exported = {
    extractVideoId,
    cleanLyricLine,
    normalizeCues,
    cleanYouTubeTitleForSearch,
    parseLrc,
    parseSrtOrVtt,
    pickBestLrclibForDuration,
    searchLrclibDirect,
    findEmbeddableAlternativesClient,
    findAlternativesHybrid,
    loadSongHybrid,
    searchLrclibHybrid,
    fetchLrclibTrackHybrid,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    global.MusiclyLyricsClient = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
