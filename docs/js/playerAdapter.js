(function (global) {
  'use strict';

  /**
   * Unified playback adapter for Musicly supporting:
   *  1. YouTube IFrame Player API (with proper Referrer-Policy to avoid Error 153)
   *  2. Local HTML5 audio/video files (.mp3, .mp4, .webm, .ogg, .wav)
   *  3. Built-in timed karaoke fallback mode (when no embeddable video is available)
   */
  class YouTubePlayerAdapter {
    constructor({ containerId, onTick, onStateChange, onError, onReady }) {
      this.containerId = containerId;
      this.onTick = onTick || (() => {});
      this.onStateChange = onStateChange || (() => {});
      this.onError = onError || (() => {});
      this.onReady = onReady || (() => {});

      this.mode = 'youtube'; // 'youtube' | 'local' | 'timer'
      this.player = null;
      this.isApiReady = false;
      this.isPlayerReady = false;
      this.tickTimer = null;
      this.playbackRate = 1;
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

      this.apiPromise = new Promise((resolve) => {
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
          document.head.appendChild(script);
        }
      });

      return this.apiPromise;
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

    applyIframeReferrerPolicy() {
      try {
        const iframe = this.player?.getIframe?.();
        if (iframe) {
          iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
          iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture');
        }
      } catch {
        // Ignore if iframe not ready yet
      }
    }

    async loadVideo(videoId) {
      this.cleanupLocalMedia();
      this.timerPlaying = false;
      this.mode = 'youtube';

      const container = document.getElementById(this.containerId);
      if (container) container.style.display = '';

      await this.ensureApiLoaded();

      if (!this.player) {
        const playerVars = {
          autoplay: 0,
          controls: 1,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          iv_load_policy: 3,
          cc_load_policy: 0,
        };
        if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
          playerVars.origin = window.location.origin;
        }

        this.player = new global.YT.Player(this.containerId, {
          videoId,
          width: '100%',
          height: '100%',
          playerVars,
          events: {
            onReady: () => {
              this.isPlayerReady = true;
              this.applyIframeReferrerPolicy();
              this.setPlaybackRate(this.playbackRate);
              this.startTickLoop();
              this.onReady();
            },
            onStateChange: (event) => {
              if (this.mode !== 'youtube') return;
              this.currentState = event.data;
              this.onStateChange(event.data);
            },
            onError: (event) => {
              if (this.mode !== 'youtube') return;
              this.onError(event.data);
            },
          },
        });
        this.applyIframeReferrerPolicy();
        return;
      }

      if (this.isPlayerReady) {
        this.player.cueVideoById({ videoId, startSeconds: 0 });
        this.setPlaybackRate(this.playbackRate);
        this.applyIframeReferrerPolicy();
      }
    }

    /**
     * Switches playback to a local audio/video file (.mp3, .mp4, .webm, .ogg, .wav)
     * mounted cleanly inside the player card.
     */
    loadLocalMedia(file, wrapperEl) {
      if (this.player && this.isPlayerReady) {
        try {
          this.player.pauseVideo();
        } catch {
          // Ignore
        }
      }
      this.cleanupLocalMedia();
      this.timerPlaying = false;
      this.mode = 'local';

      const ytEl = this.player?.getIframe?.() || document.getElementById(this.containerId);
      if (ytEl) ytEl.style.display = 'none';

      const isAudioOnly = file.type.startsWith('audio/');
      const el = document.createElement(isAudioOnly ? 'audio' : 'video');
      this.localObjectUrl = URL.createObjectURL(file);
      el.src = this.localObjectUrl;
      el.controls = true;
      el.playbackRate = this.playbackRate;
      el.style.width = '100%';
      el.style.height = isAudioOnly ? '56px' : '100%';
      el.style.objectFit = 'contain';
      if (isAudioOnly) {
        el.style.position = 'absolute';
        el.style.bottom = '18px';
        el.style.left = '24px';
        el.style.width = 'calc(100% - 48px)';
      }

      el.addEventListener('play', () => this.onStateChange(1));
      el.addEventListener('pause', () => this.onStateChange(2));
      el.addEventListener('ended', () => this.onStateChange(0));

      wrapperEl.appendChild(el);
      this.localMediaEl = el;
      this.startTickLoop();
      el.play().catch(() => {});
    }

    /**
     * Enables built-in timed karaoke practice mode without requiring an embedded video.
     */
    enableTimerOnlyMode(durationSeconds = 240) {
      if (this.player && this.isPlayerReady) {
        try {
          this.player.pauseVideo();
        } catch {
          // Ignore
        }
      }
      this.cleanupLocalMedia();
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
      if (this.player && typeof this.player.destroy === 'function') {
        this.player.destroy();
      }
      this.player = null;
      this.isPlayerReady = false;
    }
  }

  global.MusiclyPlayerAdapter = { YouTubePlayerAdapter };
})(window);
