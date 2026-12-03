(function (global) {
  'use strict';

  /**
   * Unified playback adapter for Musicly supporting:
   *  1. Compliant YouTube IFrame Player API (explicit <iframe referrerpolicy="strict-origin-when-cross-origin">
   *     constructed BEFORE setting src, fresh instance per video load)
   *  2. Local HTML5 audio/video files (.mp3, .mp4, .webm, .ogg, .wav)
   *  3. Cover-Art Visualizer + Timed Karaoke mode (when network/label blocks all YouTube embeds)
   */
  class YouTubePlayerAdapter {
    constructor({ containerId, onTick, onStateChange, onError, onReady, onVolumeChange }) {
      this.containerId = containerId;
      this.onTick = onTick || (() => {});
      this.onStateChange = onStateChange || (() => {});
      this.onError = onError || (() => {});
      this.onReady = onReady || (() => {});
      this.onVolumeChange = onVolumeChange || (() => {});

      this.mode = 'youtube'; // 'youtube' | 'local' | 'timer'
      this.player = null;
      this.frameSeq = 0;
      this.isApiReady = false;
      this.isPlayerReady = false;
      this.tickTimer = null;
      this.playbackRate = 1;
      this.volume = 100;
      this.lastObservedYtVolume = null;
      this.currentState = -1;
      this.apiPromise = null;

      // Local HTML5 media state
      this.localMediaEl = null;
      this.localObjectUrl = null;

      // Built-in virtual karaoke timer state
      this.timerPlaying = false;
      this.timerTime = 0;
      this.timerDuration = 240;
      this.timerLastPerf = 0;
    }

    ensureApiLoaded() {
      if (this.isApiReady && global.YT && global.YT.Player) {
        return Promise.resolve();
      }
      if (this.apiPromise) return this.apiPromise;

      this.apiPromise = new Promise((resolve, reject) => {
        if (global.YT && global.YT.Player) {
          this.isApiReady = true;
          resolve();
          return;
        }

        const prevCallback = global.onYouTubeIframeAPIReady;
        global.onYouTubeIframeAPIReady = () => {
          this.isApiReady = true;
          if (typeof prevCallback === 'function') prevCallback();
          resolve();
        };

        const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
        if (!existing) {
          const script = document.createElement('script');
          script.src = 'https://www.youtube.com/iframe_api';
          script.async = true;
          script.onerror = () => {
            this.apiPromise = null;
            reject(new Error('Failed to load YouTube IFrame API'));
          };
          document.head.appendChild(script);
        }
      });

      return this.apiPromise;
    }

    destroyYouTubeInstance() {
      this.isPlayerReady = false;
      this.currentState = -1;
      if (this.player) {
        try {
          if (typeof this.player.destroy === 'function') {
            this.player.destroy();
          }
        } catch {
          // Ignore teardown errors
        }
        this.player = null;
      }
    }

    cleanupLocalMedia() {
      if (this.localMediaEl) {
        this.localMediaEl.pause();
        this.localMediaEl.remove();
        this.localMediaEl = null;
      }
      if (this.localObjectUrl) {
        URL.revokeObjectURL(this.localObjectUrl);
        this.localObjectUrl = null;
      }
    }

    async loadVideo(videoId, options = {}) {
      const autoplay = options.autoplay !== undefined ? Boolean(options.autoplay) : true;
      const seq = ++this.frameSeq;

      this.cleanupLocalMedia();
      this.destroyYouTubeInstance();
      this.timerPlaying = false;
      this.mode = 'youtube';

      const container = document.getElementById(this.containerId);
      if (!container) return;
      container.style.display = '';
      container.innerHTML = '';

      // Construct explicit <iframe> with referrerpolicy & permissions BEFORE assigning src
      const iframe = document.createElement('iframe');
      iframe.id = `yt-embed-frame-${seq}`;
      iframe.title = 'YouTube video player';
      iframe.width = '100%';
      iframe.height = '100%';
      iframe.setAttribute('frameborder', '0');
      iframe.setAttribute('allowfullscreen', '');
      iframe.setAttribute(
        'allow',
        'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'
      );
      iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');

      const params = new URLSearchParams({
        enablejsapi: '1',
        playsinline: '1',
        rel: '0',
        iv_load_policy: '3',
        cc_load_policy: '0',
        autoplay: autoplay ? '1' : '0',
      });
      if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
        params.set('origin', window.location.origin);
      }
      iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;

      container.appendChild(iframe);

      try {
        await this.ensureApiLoaded();
      } catch {
        if (seq === this.frameSeq) {
          this.onError(150);
        }
        return;
      }

      if (seq !== this.frameSeq) return;

      this.player = new global.YT.Player(iframe, {
        events: {
          onReady: (event) => {
            if (seq !== this.frameSeq) return;
            this.isPlayerReady = true;
            this.setPlaybackRate(this.playbackRate);
            if (this.volume !== 100) {
              this.setVolume(this.volume, true);
            }
            this.lastObservedYtVolume = this.getVolume();
            this.startTickLoop();
            this.onReady();
            if (autoplay) {
              try {
                event.target.playVideo();
              } catch {
                // User can click play directly on iframe or controls
              }
            }
          },
          onStateChange: (event) => {
            if (seq !== this.frameSeq || this.mode !== 'youtube') return;
            this.currentState = event.data;
            this.onStateChange(event.data);
          },
          onError: (event) => {
            if (seq !== this.frameSeq || this.mode !== 'youtube') return;
            this.onError(event.data);
          },
        },
      });
    }

    /**
     * Switches playback to a local audio/video file (.mp3, .mp4, .webm, .ogg, .wav)
     * mounted cleanly inside the player card.
     */
    loadLocalMedia(file, wrapperEl) {
      this.frameSeq++;
      this.destroyYouTubeInstance();
      this.cleanupLocalMedia();
      this.timerPlaying = false;
      this.mode = 'local';

      const container = document.getElementById(this.containerId);
      if (container) {
        container.innerHTML = '';
        container.style.display = 'none';
      }

      const isAudioOnly = file.type.startsWith('audio/');
      const el = document.createElement(isAudioOnly ? 'audio' : 'video');
      this.localObjectUrl = URL.createObjectURL(file);
      el.src = this.localObjectUrl;
      el.controls = true;
      el.playbackRate = this.playbackRate;
      el.volume = Math.max(0, Math.min(1, this.volume / 100));
      el.style.width = '100%';
      el.style.height = isAudioOnly ? '54px' : '100%';
      el.style.objectFit = 'contain';
      if (isAudioOnly) {
        el.style.position = 'absolute';
        el.style.bottom = '16px';
        el.style.left = '20px';
        el.style.width = 'calc(100% - 40px)';
        el.style.zIndex = '5';
      }

      el.addEventListener('play', () => this.onStateChange(1));
      el.addEventListener('pause', () => this.onStateChange(2));
      el.addEventListener('ended', () => this.onStateChange(0));
      el.addEventListener('volumechange', () => {
        const nextVol = el.muted ? 0 : Math.round(el.volume * 100);
        if (nextVol !== this.volume) {
          this.volume = nextVol;
          this.onVolumeChange(nextVol);
        }
      });

      wrapperEl.appendChild(el);
      this.localMediaEl = el;
      this.startTickLoop();
      el.play().catch(() => {});
    }

    /**
     * Enables Cover-Art Visualizer + Timed Karaoke mode without requiring an embedded video.
     */
    enableTimerOnlyMode(durationSeconds = 240) {
      this.frameSeq++;
      this.destroyYouTubeInstance();
      this.cleanupLocalMedia();

      const container = document.getElementById(this.containerId);
      if (container) {
        container.innerHTML = '';
        container.style.display = 'none';
      }

      this.mode = 'timer';
      this.timerDuration = durationSeconds > 0 ? durationSeconds : 240;
      this.timerTime = 0;
      this.timerPlaying = true;
      this.timerLastPerf = performance.now();
      this.startTickLoop();
      this.onStateChange(1);
    }

    startTickLoop() {
      this.stopTickLoop();
      this.tickTimer = window.setInterval(() => {
        if (this.mode === 'timer') {
          const now = performance.now();
          if (this.timerPlaying) {
            const deltaSec = ((now - this.timerLastPerf) / 1000) * this.playbackRate;
            this.timerTime = Math.min(this.timerDuration, this.timerTime + Math.max(0, deltaSec));
          }
          this.timerLastPerf = now;
          this.onTick({
            currentTime: this.timerTime,
            duration: this.timerDuration,
            isPlaying: this.timerPlaying,
          });
          return;
        }

        if (this.mode === 'local' && this.localMediaEl) {
          this.onTick({
            currentTime: this.localMediaEl.currentTime || 0,
            duration: Number.isFinite(this.localMediaEl.duration) ? this.localMediaEl.duration : 0,
            isPlaying: !this.localMediaEl.paused && !this.localMediaEl.ended,
          });
          return;
        }

        if (!this.player || !this.isPlayerReady) return;
        const currentTime = this.getCurrentTime();
        const duration = this.getDuration();
        const playing = this.isPlaying();

        // Detect volume changes made inside the embedded YouTube controls
        const ytVol = this.getVolume();
        if (this.lastObservedYtVolume !== null && ytVol !== this.lastObservedYtVolume) {
          this.lastObservedYtVolume = ytVol;
          this.volume = ytVol;
          this.onVolumeChange(ytVol);
        }

        this.onTick({ currentTime, duration, isPlaying: playing });
      }, 50);
    }

    stopTickLoop() {
      if (this.tickTimer !== null) {
        window.clearInterval(this.tickTimer);
        this.tickTimer = null;
      }
    }

    play() {
      if (this.mode === 'timer') {
        this.timerPlaying = true;
        this.timerLastPerf = performance.now();
        this.onStateChange(1);
        return;
      }
      if (this.mode === 'local' && this.localMediaEl) {
        this.localMediaEl.play().catch(() => {});
        return;
      }
      if (this.player && this.isPlayerReady) {
        this.player.playVideo();
      }
    }

    pause() {
      if (this.mode === 'timer') {
        this.timerPlaying = false;
        this.onStateChange(2);
        return;
      }
      if (this.mode === 'local' && this.localMediaEl) {
        this.localMediaEl.pause();
        return;
      }
      if (this.player && this.isPlayerReady) {
        this.player.pauseVideo();
      }
    }

    togglePlay() {
      if (this.isPlaying()) {
        this.pause();
      } else {
        this.play();
      }
    }

    seekTo(seconds) {
      const target = Math.max(0, seconds);
      if (this.mode === 'timer') {
        this.timerTime = Math.min(this.timerDuration, target);
        this.timerLastPerf = performance.now();
        return;
      }
      if (this.mode === 'local' && this.localMediaEl) {
        this.localMediaEl.currentTime = target;
        return;
      }
      if (this.player && this.isPlayerReady) {
        this.player.seekTo(target, true);
      }
    }

    setPlaybackRate(rate) {
      this.playbackRate = rate;
      if (this.mode === 'local' && this.localMediaEl) {
        this.localMediaEl.playbackRate = rate;
        return;
      }
      if (this.mode === 'youtube' && this.player && this.isPlayerReady && typeof this.player.setPlaybackRate === 'function') {
        try {
          this.player.setPlaybackRate(rate);
        } catch {
          // Ignore unsupported rate
        }
      }
    }

    setVolume(vol, silent = false) {
      const clamped = Math.max(0, Math.min(100, Math.round(Number(vol) || 0)));
      const changed = clamped !== this.volume;
      this.volume = clamped;
      this.lastObservedYtVolume = clamped;

      if (this.mode === 'local' && this.localMediaEl) {
        this.localMediaEl.muted = clamped === 0;
        this.localMediaEl.volume = clamped / 100;
      } else if (this.mode === 'youtube' && this.player && this.isPlayerReady) {
        try {
          if (clamped === 0 && typeof this.player.mute === 'function') {
            this.player.mute();
          } else {
            if (typeof this.player.unMute === 'function') this.player.unMute();
            if (typeof this.player.setVolume === 'function') this.player.setVolume(clamped);
          }
        } catch {
          // Ignore YouTube API errors
        }
      }

      if (changed && !silent) {
        this.onVolumeChange(clamped);
      }
    }

    getVolume() {
      if (this.mode === 'local' && this.localMediaEl) {
        return this.localMediaEl.muted ? 0 : Math.round(this.localMediaEl.volume * 100);
      }
      if (this.mode === 'youtube' && this.player && this.isPlayerReady) {
        try {
          if (typeof this.player.isMuted === 'function' && this.player.isMuted()) return 0;
          if (typeof this.player.getVolume === 'function') {
            const v = this.player.getVolume();
            if (Number.isFinite(v)) return Math.round(v);
          }
        } catch {
          // Ignore
        }
      }
      return this.volume;
    }

    getCurrentTime() {
      if (this.mode === 'timer') return this.timerTime;
      if (this.mode === 'local' && this.localMediaEl) return this.localMediaEl.currentTime || 0;
      if (!this.player || !this.isPlayerReady || typeof this.player.getCurrentTime !== 'function') {
        return 0;
      }
      const t = this.player.getCurrentTime();
      return Number.isFinite(t) ? t : 0;
    }

    getDuration() {
      if (this.mode === 'timer') return this.timerDuration;
      if (this.mode === 'local' && this.localMediaEl) {
        return Number.isFinite(this.localMediaEl.duration) ? this.localMediaEl.duration : 0;
      }
      if (!this.player || !this.isPlayerReady || typeof this.player.getDuration !== 'function') {
        return 0;
      }
      const d = this.player.getDuration();
      return Number.isFinite(d) ? d : 0;
    }

    getVideoData() {
      if (this.mode !== 'youtube' || !this.player || !this.isPlayerReady || typeof this.player.getVideoData !== 'function') {
        return null;
      }
      try {
        return this.player.getVideoData() || null;
      } catch {
        return null;
      }
    }

    isPlaying() {
      if (this.mode === 'timer') return this.timerPlaying;
      if (this.mode === 'local' && this.localMediaEl) {
        return !this.localMediaEl.paused && !this.localMediaEl.ended;
      }
      return Boolean(global.YT && this.currentState === global.YT.PlayerState.PLAYING);
    }

    destroy() {
      this.stopTickLoop();
      this.cleanupLocalMedia();
      this.destroyYouTubeInstance();
    }
  }

  global.MusiclyPlayerAdapter = { YouTubePlayerAdapter };
})(window);
