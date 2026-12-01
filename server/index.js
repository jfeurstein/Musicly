'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const { spawn } = require('child_process');
const {
  extractVideoId,
  fetchYouTubeVideoAndCaptions,
  downloadCaptionTrack,
  findEmbeddableAlternatives,
} = require('./youtubeService');
const {
  cleanYouTubeTitleForSearch,
  searchLrclib,
  fetchLrclibById,
} = require('./lrclibService');

const STATIC_DIR = path.join(__dirname, '..', 'docs');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

// Short-lived cache for YouTube track baseUrls by videoId so track switching stays fast and safe
const trackUrlCache = new Map();

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function serveStaticFile(res, reqPath) {
  const safePath = reqPath === '/' ? '/index.html' : reqPath;
  const resolved = path.resolve(STATIC_DIR, `.${safePath}`);

  // Prevent directory traversal outside docs/
  if (!resolved.startsWith(STATIC_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.stat(resolved, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    });
    fs.createReadStream(resolved).pipe(res);
  });
}

async function handleApiRequest(req, res, parsedUrl) {
  const pathname = parsedUrl.pathname;

  if (pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, app: 'Musicly', version: '1.0.0' });
  }

  // Main endpoint: load YouTube video metadata + YouTube subtitles + pre-fetched LRCLIB synced lyrics
  if (pathname === '/api/song') {
    const rawUrl = parsedUrl.searchParams.get('url') || '';
    const lang = parsedUrl.searchParams.get('lang') || '';
    const videoId = extractVideoId(rawUrl);

    if (!videoId) {
      return sendJson(res, 400, {
        error: 'INVALID_YOUTUBE_URL',
        message: 'Could not extract a valid YouTube video ID from the link.',
      });
    }

    try {
      const ytResult = await fetchYouTubeVideoAndCaptions(videoId, lang);

      // Cache caption track URLs for quick track-switching
      const trackMap = new Map();
      for (const track of ytResult.youtube.tracks) {
        trackMap.set(track.id, track);
      }
      trackUrlCache.set(videoId, {
        duration: ytResult.video.duration,
        tracks: trackMap,
      });

      // Automatically search LRCLIB (and embeddable YouTube alternatives if this video restricts embeds)
      const cleanedQuery = cleanYouTubeTitleForSearch(
        ytResult.video.title,
        ytResult.video.author
      ).cleanedTitle || ytResult.video.title;

      const [lrclibResult, alternatives] = await Promise.all([
        searchLrclib({
          title: ytResult.video.title,
          author: ytResult.video.author,
          duration: ytResult.video.duration,
        }),
        ytResult.video.playableInEmbed === false
          ? findEmbeddableAlternatives(cleanedQuery, ytResult.video.duration, videoId)
          : Promise.resolve([]),
      ]);

      const activeSource = ytResult.youtube.available
        ? 'youtube'
        : lrclibResult.cues.length > 0
          ? 'lrclib'
          : 'none';

      const playbackVideoId =
        ytResult.video.playableInEmbed === false && alternatives.length > 0
          ? alternatives[0].videoId
          : videoId;

      return sendJson(res, 200, {
        video: {
          ...ytResult.video,
          playbackVideoId,
          usingAlternative: playbackVideoId !== videoId,
        },
        alternatives,
        activeSource,
        youtube: {
          available: ytResult.youtube.available,
          selectedTrackId: ytResult.youtube.selectedTrackId,
          tracks: ytResult.youtube.tracks.map(({ id, languageCode, name, isAuto }) => ({
            id,
            languageCode,
            name,
            isAuto,
          })),
          cues: ytResult.youtube.cues,
        },
        lrclib: {
          available: lrclibResult.cues.length > 0,
          queryUsed: lrclibResult.queryUsed,
          bestMatch: lrclibResult.bestMatch,
          results: lrclibResult.results,
          cues: lrclibResult.cues,
        },
      });
    } catch (error) {
      return sendJson(res, 500, {
        error: 'SONG_LOAD_FAILED',
        message: error?.message || 'Failed to load song metadata and lyrics.',
      });
    }
  }

  // Find embeddable alternative YouTube uploads for songs whose official upload disables embedding
  if (pathname === '/api/youtube/alternatives') {
    const q = parsedUrl.searchParams.get('q') || '';
    const duration = parseFloat(parsedUrl.searchParams.get('duration') || '0') || 0;
    const exclude = parsedUrl.searchParams.get('exclude') || '';

    if (!q.trim()) {
      return sendJson(res, 400, { error: 'EMPTY_QUERY', message: 'Query is required.' });
    }

    try {
      const cleaned = cleanYouTubeTitleForSearch(q).cleanedTitle || q.trim();
      const alternatives = await findEmbeddableAlternatives(cleaned, duration, exclude);
      return sendJson(res, 200, { query: cleaned, alternatives });
    } catch (error) {
      return sendJson(res, 500, {
        error: 'ALTERNATIVES_FAILED',
        message: error?.message || 'Could not search embeddable alternatives.',
      });
    }
  }

  // Switch YouTube caption track language
  if (pathname === '/api/youtube/track') {
    const videoId = parsedUrl.searchParams.get('videoId') || '';
    const trackId = parsedUrl.searchParams.get('trackId') || '';
    const cached = trackUrlCache.get(videoId);
    const track = cached?.tracks?.get(trackId);

    if (!track) {
      return sendJson(res, 404, {
        error: 'TRACK_NOT_FOUND',
        message: 'Subtitle track not found in cache. Please reload the video.',
      });
    }

    try {
      const cues = await downloadCaptionTrack(track.baseUrl, cached.duration || 0);
      return sendJson(res, 200, {
        trackId: track.id,
        languageCode: track.languageCode,
        name: track.name,
        cues,
      });
    } catch (error) {
      return sendJson(res, 500, {
        error: 'TRACK_FETCH_FAILED',
        message: error?.message || 'Could not download YouTube subtitle track.',
      });
    }
  }

  // Search LRCLIB with a custom user query
  if (pathname === '/api/lrclib/search') {
    const q = parsedUrl.searchParams.get('q') || '';
    const duration = parseFloat(parsedUrl.searchParams.get('duration') || '0') || 0;

    if (!q.trim()) {
      return sendJson(res, 400, { error: 'EMPTY_QUERY', message: 'Query is required.' });
    }

    try {
      const lrclibResult = await searchLrclib({ customQuery: q, duration });
      return sendJson(res, 200, {
        available: lrclibResult.cues.length > 0,
        queryUsed: lrclibResult.queryUsed,
        bestMatch: lrclibResult.bestMatch,
        results: lrclibResult.results,
        cues: lrclibResult.cues,
      });
    } catch (error) {
      return sendJson(res, 500, {
        error: 'LRCLIB_SEARCH_FAILED',
        message: error?.message || 'LRCLIB search failed.',
      });
    }
  }

  // Fetch a specific LRCLIB synced lyrics item by ID
  if (pathname.startsWith('/api/lrclib/track/')) {
    const id = pathname.replace('/api/lrclib/track/', '').trim();
    const duration = parseFloat(parsedUrl.searchParams.get('duration') || '0') || 0;

    try {
      const data = await fetchLrclibById(id, duration);
      return sendJson(res, 200, data);
    } catch (error) {
      return sendJson(res, 500, {
        error: 'LRCLIB_TRACK_FAILED',
        message: error?.message || 'Failed to fetch LRCLIB track.',
      });
    }
  }

  return sendJson(res, 404, { error: 'NOT_FOUND', message: 'API route not found.' });
}

function createServer() {
  return http.createServer((req, res) => {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

    if (parsedUrl.pathname.startsWith('/api/')) {
      handleApiRequest(req, res, parsedUrl).catch((err) => {
        sendJson(res, 500, { error: 'INTERNAL_ERROR', message: err?.message || 'Unexpected error' });
      });
      return;
    }

    serveStaticFile(res, decodeURIComponent(parsedUrl.pathname));
  });
}

function startServer(port = 0) {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        server,
        port: address.port,
        url: `http://localhost:${address.port}`,
      });
    });
  });
}

function openInBrowser(targetUrl) {
  const cmd =
    process.platform === 'darwin'
      ? 'open'
      : process.platform === 'win32'
        ? 'cmd'
        : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', targetUrl] : [targetUrl];
  try {
    const child = spawn(cmd, args, { detached: true, stdio: 'ignore' });
    child.unref();
  } catch {
    // Ignore if no desktop opener is installed
  }
}

if (require.main === module) {
  const preferredPort = parseInt(process.env.PORT || '4173', 10);
  const shouldOpen = process.argv.includes('--open');

  startServer(preferredPort)
    .catch((err) => {
      if (err && err.code === 'EADDRINUSE') {
        return startServer(0);
      }
      throw err;
    })
    .then(({ url }) => {
      console.log(`Musicly web app running at ${url}`);
      if (shouldOpen) {
        openInBrowser(url);
      }
    });
}

module.exports = { createServer, startServer };
