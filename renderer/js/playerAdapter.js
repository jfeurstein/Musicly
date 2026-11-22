(function (global) {
  'use strict';

  /**
   * Wrapper around the YouTube IFrame Player API with high-frequency playback ticking
   * for responsive karaoke pause/resume timing.
   */
  class YouTubePlayerAdapter {
    constructor({ containerId, onTick, onStateChange, onError, onReady }) {
      this.containerId = containerId;
      this.onTick = onTick || (() => {});
      this.onStateChange = onStateChange || (() => {});
      this.onError = onError || (() => {});
      this.onReady = onReady || (() => {});

      this.player = null;
      this.isApiReady = false;
      this.isPlayerReady = false;
      this.pendingVideoId = null;
      this.tickTimer = null;
      this.playbackRate = 1;
      this.currentState = -1; // YT.PlayerState.UNSTARTED
      this.apiPromise = null;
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

    async loadVideo(videoId) {
      await this.ensureApiLoaded();

      if (!this.player) {
        this.pendingVideoId = videoId;
        this.player = new global.YT.Player(this.containerId, {
          videoId,
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 0,
            controls: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            iv_load_policy: 3,
            cc_load_policy: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              this.isPlayerReady = true;
              this.setPlaybackRate(this.playbackRate);
              this.startTickLoop();
              this.onReady();
            },
            onStateChange: (event) => {
              this.currentState = event.data;
              this.onStateChange(event.data);
            },
            onError: (event) => {
              this.onError(event.data);
            },
          },
        });
        return;
      }

      if (this.isPlayerReady) {
        this.player.cueVideoById({ videoId, startSeconds: 0 });
        this.setPlaybackRate(this.playbackRate);
      } else {
        this.pendingVideoId = videoId;
      }
    }

    startTickLoop() {
      this.stopTickLoop();
      this.tickTimer = window.setInterval(() => {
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
      if (this.player && this.isPlayerReady) {
        this.player.playVideo();
      }
    }

    pause() {
      if (this.player && this.isPlayerReady) {
        this.player.pauseVideo();
      }
    }

    togglePlay() {
      if (!this.player || !this.isPlayerReady) return;
      if (this.isPlaying()) {
        this.pause();
      } else {
        this.play();
      }
    }

    seekTo(seconds) {
      if (this.player && this.isPlayerReady) {
        this.player.seekTo(Math.max(0, seconds), true);
      }
    }

    setPlaybackRate(rate) {
      this.playbackRate = rate;
      if (this.player && this.isPlayerReady && typeof this.player.setPlaybackRate === 'function') {
        try {
          this.player.setPlaybackRate(rate);
        } catch {
          // Ignore unsupported rate error
        }
      }
    }

    getCurrentTime() {
      if (!this.player || !this.isPlayerReady || typeof this.player.getCurrentTime !== 'function') {
        return 0;
      }
      const t = this.player.getCurrentTime();
      return Number.isFinite(t) ? t : 0;
    }

    getDuration() {
      if (!this.player || !this.isPlayerReady || typeof this.player.getDuration !== 'function') {
        return 0;
      }
      const d = this.player.getDuration();
      return Number.isFinite(d) ? d : 0;
    }

    isPlaying() {
      return global.YT && this.currentState === global.YT.PlayerState.PLAYING;
    }

    destroy() {
      this.stopTickLoop();
      if (this.player && typeof this.player.destroy === 'function') {
        this.player.destroy();
      }
      this.player = null;
      this.isPlayerReady = false;
    }
  }

  global.MusiclyPlayerAdapter = { YouTubePlayerAdapter };
})(window);
