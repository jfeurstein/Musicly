'use strict';

const { execFile } = require('child_process');
const { normalizeCues } = require('./lyricsCleaner');

const BROWSER_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36';
const ANDROID_UA = 'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip';

/**
 * Extracts a valid 11-character YouTube video ID from any standard YouTube URL or raw ID.
 */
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
    // Fallback regex match
  }

  const regexMatch = trimmed.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([a-zA-Z0-9_-]{11})/);
  return regexMatch ? regexMatch[1] : null;
}

function extractBalancedJson(source, marker) {
  const markerIdx = source.indexOf(marker);
  if (markerIdx === -1) return null;
  const start = source.indexOf('{', markerIdx);
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(source.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

async function fetchOEmbed(videoId) {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${videoId}`
      )}&format=json`,
      { signal: AbortSignal.timeout(7000) }
    );
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function fetchWatchPageData(videoId) {
  try {
    const res = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=en`, {
      headers: {
        'User-Agent': BROWSER_UA,
        'Accept-Language': 'en-US,en;q=0.9,es;q=0.8',
      },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return {};
    const html = await res.text();
    const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1] || null;
    const playerResponse = extractBalancedJson(html, 'ytInitialPlayerResponse = ');
    return { apiKey, playerResponse };
  } catch {
    return {};
  }
}

async function fetchInnerTubeAndroidPlayer(videoId, apiKey) {
  if (!apiKey) return null;
  try {
    const res = await fetch(`https://www.youtube.com/youtubei/v1/player?key=${apiKey}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': ANDROID_UA,
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'ANDROID',
            clientVersion: '20.10.38',
            androidSdkVersion: 34,
            hl: 'en',
            gl: 'US',
          },
        },
        videoId,
      }),
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function normalizeTrackList(playerResponse) {
  const rawTracks =
    playerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];

  return rawTracks
    .filter((t) => t && t.baseUrl)
    .map((t, index) => {
      const name =
        t.name?.simpleText ||
        (Array.isArray(t.name?.runs) ? t.name.runs.map((r) => r.text).join('') : '') ||
        t.languageCode ||
        `Track ${index + 1}`;
      return {
        id: `${t.languageCode || 'unk'}:${t.kind || 'manual'}:${index}`,
        languageCode: t.languageCode || 'und',
        name,
        isAuto: t.kind === 'asr',
        baseUrl: t.baseUrl,
      };
    });
}

function parseJson3TimedText(json3Text, durationSeconds) {
  const data = JSON.parse(json3Text);
  const events = Array.isArray(data?.events) ? data.events : [];
  const rawCues = [];

  for (const ev of events) {
    if (!Array.isArray(ev.segs) || !Number.isFinite(ev.tStartMs)) continue;
    const joined = ev.segs.map((s) => s.utf8 || '').join('');
    if (!joined.trim()) continue;
    const startTime = ev.tStartMs / 1000;
    const endTime = Number.isFinite(ev.dDurationMs)
      ? (ev.tStartMs + ev.dDurationMs) / 1000
      : undefined;
    rawCues.push({ startTime, endTime, text: joined });
  }

  return normalizeCues(rawCues, durationSeconds);
}

function parseXmlTimedText(xmlText, durationSeconds) {
  const rawCues = [];
  const regex = /<text\b([^>]*)>([\s\S]*?)<\/text>/gi;
  let match;

  while ((match = regex.exec(xmlText)) !== null) {
    const attrs = match[1];
    const body = match[2];
    const startMatch = attrs.match(/\bstart="([^"]+)"/);
    const durMatch = attrs.match(/\bdur="([^"]+)"/);
    if (!startMatch) continue;

    const startTime = parseFloat(startMatch[1]);
    const dur = durMatch ? parseFloat(durMatch[1]) : NaN;
    if (!Number.isFinite(startTime)) continue;

    rawCues.push({
      startTime,
      endTime: Number.isFinite(dur) ? startTime + dur : undefined,
      text: body,
    });
  }

  return normalizeCues(rawCues, durationSeconds);
}

async function downloadCaptionTrack(baseUrl, durationSeconds = 0) {
  // Try json3 first (highest fidelity), then default XML
  const sep = baseUrl.includes('?') ? '&' : '?';
  const json3Url = baseUrl.includes('fmt=') ? baseUrl : `${baseUrl}${sep}fmt=json3`;

  try {
    const res = await fetch(json3Url, {
      headers: { 'User-Agent': BROWSER_UA },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const text = await res.text();
      if (text.trim().startsWith('{')) {
        const cues = parseJson3TimedText(text, durationSeconds);
        if (cues.length > 0) return cues;
      } else if (text.includes('<text')) {
        const cues = parseXmlTimedText(text, durationSeconds);
        if (cues.length > 0) return cues;
      }
    }
  } catch {
    // Fall through to plain baseUrl
  }

  try {
    const res = await fetch(baseUrl, {
      headers: { 'User-Agent': BROWSER_UA },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const text = await res.text();
      if (text.includes('<text')) {
        return parseXmlTimedText(text, durationSeconds);
      }
    }
  } catch {
    // Give up on this URL
  }

  return [];
}

/**
 * Optional local yt-dlp fallback on Linux systems where yt-dlp is installed.
 */
function fetchViaYtDlp(videoId) {
  return new Promise((resolve) => {
    execFile(
      'yt-dlp',
      ['--dump-single-json', '--skip-download', '--no-warnings', `https://www.youtube.com/watch?v=${videoId}`],
      { timeout: 12000, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) => {
        if (err || !stdout) return resolve(null);
        try {
          const info = JSON.parse(stdout);
          const tracks = [];

          const pushDict = (dict, isAuto) => {
            if (!dict || typeof dict !== 'object') return;
            for (const [lang, formats] of Object.entries(dict)) {
              if (!Array.isArray(formats)) continue;
              const preferred =
                formats.find((f) => f.ext === 'json3') ||
                formats.find((f) => f.ext === 'srv1') ||
                formats[0];
              if (preferred?.url) {
                tracks.push({
                  id: `${lang}:${isAuto ? 'asr' : 'manual'}:ytdlp`,
                  languageCode: lang,
                  name: preferred.name || lang,
                  isAuto,
                  baseUrl: preferred.url,
                });
              }
            }
          };

          pushDict(info.subtitles, false);
          pushDict(info.automatic_captions, true);

          resolve({
            title: info.title || '',
            author: info.uploader || info.channel || '',
            duration: Number(info.duration) || 0,
            tracks,
          });
        } catch {
          resolve(null);
        }
      }
    );
  });
}

function chooseBestTrack(tracks, preferredLang = '') {
  if (!tracks || tracks.length === 0) return null;

  // Prefer manual subtitles over auto-generated ones
  const manual = tracks.filter((t) => !t.isAuto);
  const pool = manual.length > 0 ? manual : tracks;

  if (preferredLang) {
    const exact = pool.find((t) => t.languageCode.toLowerCase() === preferredLang.toLowerCase());
    if (exact) return exact;
    const prefix = pool.find((t) =>
      t.languageCode.toLowerCase().startsWith(preferredLang.toLowerCase().split('-')[0])
    );
    if (prefix) return prefix;
  }

  return pool[0];
}

function parseDurationText(text) {
  if (!text || typeof text !== 'string') return 0;
  const parts = text.trim().split(':').map((p) => parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 0;
}

function collectVideoRenderers(node, out = []) {
  if (!node || typeof node !== 'object' || out.length >= 20) return out;
  if (node.videoRenderer && node.videoRenderer.videoId) {
    const vr = node.videoRenderer;
    const title =
      vr.title?.runs?.map((r) => r.text).join('') || vr.title?.simpleText || '';
    const author =
      vr.ownerText?.runs?.map((r) => r.text).join('') ||
      vr.longBylineText?.runs?.map((r) => r.text).join('') ||
      'YouTube';
    const durText = vr.lengthText?.simpleText || '';
    const duration = parseDurationText(durText);
    if (title && duration >= 45 && duration <= 900) {
      out.push({
        videoId: vr.videoId,
        title,
        author,
        duration,
        thumbnail: `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`,
      });
    }
    return out;
  }

  if (Array.isArray(node)) {
    for (const item of node) {
      collectVideoRenderers(item, out);
      if (out.length >= 20) break;
    }
  } else {
    for (const val of Object.values(node)) {
      if (val && typeof val === 'object') {
        collectVideoRenderers(val, out);
        if (out.length >= 20) break;
      }
    }
  }
  return out;
}

async function searchYouTubeVideos(query) {
  if (!query || !query.trim()) return [];
  try {
    const res = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query.trim())}&hl=en`,
      {
        headers: {
          'User-Agent': BROWSER_UA,
          'Accept-Language': 'en-US,en;q=0.9,es;q=0.8',
        },
        signal: AbortSignal.timeout(9000),
      }
    );
    if (!res.ok) return [];
    const html = await res.text();
    const initialData =
      extractBalancedJson(html, 'var ytInitialData = ') ||
      extractBalancedJson(html, 'ytInitialData = ');
    if (!initialData) return [];
    return collectVideoRenderers(initialData, []);
  } catch {
    return [];
  }
}

async function searchPipedVideos(query) {
  if (!query || !query.trim()) return [];
  try {
    const res = await fetch(
      `https://api.piped.private.coffee/search?q=${encodeURIComponent(query.trim())}&filter=videos`,
      { signal: AbortSignal.timeout(7000) }
    );
    if (!res.ok) return [];
    const data = await res.json();
    const items = Array.isArray(data?.items) ? data.items : [];
    return items
      .map((it) => {
        const vid = String(it.url || '').split('v=')[1]?.split('&')[0] || '';
        const duration = Number(it.duration) || 0;
        return {
          videoId: vid,
          title: it.title || '',
          author: it.uploaderName || 'YouTube',
          duration,
          thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        };
      })
      .filter((it) => it.videoId && it.title && it.duration >= 45 && it.duration <= 900);
  } catch {
    return [];
  }
}

async function checkVideoEmbeddable(videoId) {
  const [oembed, watchData] = await Promise.all([
    fetchOEmbed(videoId),
    fetchWatchPageData(videoId),
  ]);
  if (!oembed) return { videoId, embeddable: false, duration: 0 };

  const ps = watchData.playerResponse?.playabilityStatus;
  if (ps && ps.playableInEmbed === false) {
    return { videoId, embeddable: false, duration: 0 };
  }
  const duration = parseInt(watchData.playerResponse?.videoDetails?.lengthSeconds || '0', 10) || 0;
  return { videoId, embeddable: true, duration };
}

/**
 * Searches YouTube for alternative uploads of the same song (prioritizing non-VEVO Lyric / Audio videos)
 * whose owners allow external embedding.
 */
async function findEmbeddableAlternatives(query, targetDuration = 0, excludeVideoId = '') {
  const baseQuery = String(query || '').trim();
  if (!baseQuery) return [];

  const [pipedLyrics, pipedGeneral, ytLyrics] = await Promise.all([
    searchPipedVideos(`${baseQuery} lyrics`),
    searchPipedVideos(baseQuery),
    searchYouTubeVideos(`${baseQuery} lyrics`),
  ]);

  const seen = new Set(String(excludeVideoId || '').split(',').map((s) => s.trim()).filter(Boolean));
  const combined = [];
  for (const item of [...pipedLyrics, ...ytLyrics, ...pipedGeneral]) {
    if (!item.videoId || seen.has(item.videoId)) continue;
    seen.add(item.videoId);
    combined.push(item);
  }

  // Rank candidates: strongly prefer non-VEVO Lyric uploads so record-label VEVO domain restrictions don't block playback
  const scored = combined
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
    .slice(0, 7);

  const checks = await Promise.all(scored.map(({ item }) => checkVideoEmbeddable(item.videoId)));

  const embeddable = [];
  for (let i = 0; i < scored.length; i++) {
    if (checks[i]?.embeddable) {
      const candidate = scored[i].item;
      embeddable.push({
        ...candidate,
        duration: checks[i].duration || candidate.duration,
      });
    }
  }

  return embeddable.slice(0, 5);
}

async function fetchYouTubeVideoAndCaptions(videoId, preferredLang = '') {
  const [oembed, watchData] = await Promise.all([
    fetchOEmbed(videoId),
    fetchWatchPageData(videoId),
  ]);

  const watchPr = watchData.playerResponse;
  const androidPr = await fetchInnerTubeAndroidPlayer(videoId, watchData.apiKey);

  const videoDetails = androidPr?.videoDetails || watchPr?.videoDetails || {};
  let title = videoDetails.title || oembed?.title || '';
  let author = videoDetails.author || oembed?.author_name || '';
  let duration = parseInt(videoDetails.lengthSeconds || '0', 10) || 0;
  const thumbnail =
    oembed?.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  const watchStatus = watchPr?.playabilityStatus;
  const playableInEmbed = watchStatus ? watchStatus.playableInEmbed !== false : true;

  // Priority: InnerTube ANDROID tracks -> Watch Page tracks -> yt-dlp fallback
  let tracks = normalizeTrackList(androidPr);
  if (tracks.length === 0) {
    tracks = normalizeTrackList(watchPr);
  }
  if (tracks.length === 0) {
    const ytdlp = await fetchViaYtDlp(videoId);
    if (ytdlp) {
      if (!title && ytdlp.title) title = ytdlp.title;
      if (!author && ytdlp.author) author = ytdlp.author;
      if (!duration && ytdlp.duration) duration = ytdlp.duration;
      tracks = ytdlp.tracks || [];
    }
  }

  let selectedTrack = chooseBestTrack(tracks, preferredLang);
  let cues = [];

  if (selectedTrack) {
    cues = await downloadCaptionTrack(selectedTrack.baseUrl, duration);
    // If chosen track failed to download, try another track
    if (cues.length === 0 && tracks.length > 1) {
      for (const alt of tracks) {
        if (alt.id === selectedTrack.id) continue;
        const altCues = await downloadCaptionTrack(alt.baseUrl, duration);
        if (altCues.length > 0) {
          selectedTrack = alt;
          cues = altCues;
          break;
        }
      }
    }
  }

  return {
    video: {
      videoId,
      title: title || `YouTube (${videoId})`,
      author: author || 'YouTube',
      duration,
      thumbnail,
      playableInEmbed,
    },
    youtube: {
      available: cues.length > 0,
      selectedTrackId: selectedTrack ? selectedTrack.id : null,
      tracks: tracks.map((t) => ({
        id: t.id,
        languageCode: t.languageCode,
        name: t.name,
        isAuto: t.isAuto,
        baseUrl: t.baseUrl,
      })),
      cues,
    },
  };
}

module.exports = {
  extractVideoId,
  fetchYouTubeVideoAndCaptions,
  downloadCaptionTrack,
  parseJson3TimedText,
  parseXmlTimedText,
  findEmbeddableAlternatives,
};
