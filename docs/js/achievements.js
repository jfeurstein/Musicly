(function (global) {
  'use strict';

  /**
   * Musicly Achievements Catalog & Evaluation Engine.
   *
   * 4 visible categories in the menu + 1 secret Easter Egg category:
   *  1. first_session : Logros para la primera sesión
   *  2. progression   : Logros con el tiempo y la práctica
   *  3. tryhard       : Logros para jugadores tryhards
   *  4. artists       : Logros de artistas específicos
   *  5. easter_egg    : Secretos (ocultos en el menú hasta desbloquearse)
   */

  const CATEGORIES = [
    {
      id: 'first_session',
      hiddenUntilAnyUnlocked: false,
      titleEs: 'Primera Sesión',
      titleEn: 'First Session',
      subtitleEs: 'Logros que cualquiera puede conseguir en su primer día',
      subtitleEn: 'Achievements anyone can unlock on day one',
    },
    {
      id: 'progression',
      hiddenUntilAnyUnlocked: false,
      titleEs: 'Tiempo y Práctica',
      titleEn: 'Time & Practice',
      subtitleEs: 'Constancia, mejora personal y dominio progresivo',
      subtitleEn: 'Consistency, personal growth, and steady mastery',
    },
    {
      id: 'tryhard',
      hiddenUntilAnyUnlocked: false,
      titleEs: 'Modo Tryhard',
      titleEn: 'Tryhard',
      subtitleEs: 'Precisión quirúrgica, velocidad alta y nervios de acero',
      subtitleEn: 'Surgical precision, high speed, and nerves of steel',
    },
    {
      id: 'artists',
      hiddenUntilAnyUnlocked: false,
      titleEs: 'Artistas Especiales',
      titleEn: 'Featured Artists',
      subtitleEs: 'Desafíos dedicados a artistas y canciones icónicas',
      subtitleEn: 'Challenges dedicated to iconic artists and songs',
    },
    {
      id: 'easter_egg',
      hiddenUntilAnyUnlocked: true,
      titleEs: 'Easter Eggs',
      titleEn: 'Easter Eggs',
      subtitleEs: 'Secretos ocultos descubiertos por casualidad',
      subtitleEn: 'Hidden secrets discovered along the way',
    },
  ];

  const NF_HOPE_TRACKS = [
    'hope',
    'motto',
    'careful',
    'mama',
    'happy',
    'pandemonium',
    'suffice',
    'gone',
    'bullet',
    'turn my back',
    'mistake',
    'let em pray',
    'running',
  ];

  function normalizeText(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function hasPhrase(haystack, phrase) {
    const h = ` ${normalizeText(haystack)} `;
    const p = normalizeText(phrase);
    if (!p) return false;
    return h.includes(` ${p} `);
  }

  function hasAnyPhrase(haystack, phrases) {
    return phrases.some((p) => hasPhrase(haystack, p));
  }

  function extractSongHaystacks(songMeta = {}) {
    const rawTitle = String(songMeta.title || '');
    const dashParts = rawTitle.split(/\s+[-–—]\s+/);
    const titleArtistGuess = dashParts.length >= 2 ? dashParts[0] : '';
    const titleTrackGuess = dashParts.length >= 2 ? dashParts.slice(1).join(' ') : rawTitle;

    const artistHaystack = [
      songMeta.lrclibArtist || '',
      titleArtistGuess,
      songMeta.author || '',
    ].join(' ');

    const trackHaystack = [
      songMeta.lrclibTrack || '',
      titleTrackGuess,
      rawTitle,
    ].join(' ');

    const albumHaystack = [songMeta.lrclibAlbum || '', rawTitle].join(' ');

    return {
      artistHaystack,
      trackHaystack,
      albumHaystack,
      fullHaystack: `${artistHaystack} ${trackHaystack} ${albumHaystack}`,
    };
  }

  function isNfHopeAlbumSong(songMeta = {}) {
    const { artistHaystack, trackHaystack, albumHaystack } = extractSongHaystacks(songMeta);
    const isNf = hasAnyPhrase(artistHaystack, ['nf', 'nfrealmusic']);
    if (!isNf) return false;
    return hasPhrase(albumHaystack, 'hope') || hasAnyPhrase(trackHaystack, NF_HOPE_TRACKS);
  }

  function isBossSong(songMeta = {}) {
    const { fullHaystack, trackHaystack } = extractSongHaystacks(songMeta);
    return (
      (hasPhrase(fullHaystack, 'eminem') && hasAnyPhrase(trackHaystack, ['godzilla', 'rap god'])) ||
      (hasPhrase(fullHaystack, 'dragonforce') &&
        hasPhrase(trackHaystack, 'through the fire and flames'))
    );
  }

  function isValidFullRun(session, minLines = 6, requireNormalSpeed = true) {
    if (!session || !session.finishedSong || !session.completedAllLines) return false;
    if ((session.totalLines || 0) < minLines) return false;
    if (requireNormalSpeed && (session.playbackRate || 1) < 1) return false;
    return true;
  }

  const RANK_TIERS = {
    E: 1,
    D: 2,
    C: 3,
    B: 4,
    A: 5,
    S_GOLD: 6,
    S_PLATINUM: 7,
    SS_GOLD: 8,
    SS_PLATINUM: 9,
  };

  function hasMinRank(session, minRankId) {
    const got = RANK_TIERS[session?.rankId] || 0;
    const req = RANK_TIERS[minRankId] || 99;
    return got >= req;
  }

  function hasMaxRank(session, maxRankId) {
    const got = RANK_TIERS[session?.rankId] || 99;
    const cap = RANK_TIERS[maxRankId] || 0;
    return got > 0 && got <= cap;
  }

  const ACHIEVEMENTS = [
    // =========================================================================
    // 1. Primera Sesión (First Session)
    // =========================================================================
    {
      id: 'first_note',
      category: 'first_session',
      icon: '🎵',
      rarity: 'common',
      titleEs: 'Primera Nota',
      titleEn: 'First Note',
      descEs: 'Completa tu primera canción en Musicly.',
      descEn: 'Complete your very first song in Musicly.',
      check: ({ session, profile }) =>
        Boolean((session && session.finishedSong && session.completedCount >= 1) || profile.totals.songsCompleted >= 1),
    },
    {
      id: 'wait_a_sec',
      category: 'first_session',
      icon: '⏸️',
      rarity: 'common',
      titleEs: '¡Espérame tantito!',
      titleEn: 'Hold On a Second!',
      descEs: 'Deja que la canción se pause por primera vez porque te quedaste atrás con la letra.',
      descEn: 'Let the song auto-pause for the first time when you fall behind the lyrics.',
      check: ({ event, session }) =>
        Boolean(event === 'karaoke_pause' || (session && session.karaokePauseCount >= 1)),
    },
    {
      id: 'butter_fingers',
      category: 'first_session',
      icon: '🧈',
      rarity: 'common',
      titleEs: 'Dedos de Mantequilla',
      titleEn: 'Butterfingers',
      descEs: 'Termina una canción con una precisión por debajo del 60% (todos empezamos por algo).',
      descEn: 'Finish a song with accuracy below 60% (everyone starts somewhere).',
      check: ({ session }) =>
        Boolean(session && session.finishedSong && session.completedCount >= 3 && session.accuracyExact < 60),
    },
    {
      id: 'warming_up_3_today',
      category: 'first_session',
      icon: '🔥',
      rarity: 'common',
      titleEs: 'Calentando Motores',
      titleEn: 'Warming Up',
      descEs: 'Juega y completa 3 canciones diferentes el mismo día.',
      descEn: 'Play and complete 3 different songs on the same day.',
      check: ({ profile }) => (profile.daily?.uniqueSongIds?.length || 0) >= 3,
    },
    {
      id: 'my_style',
      category: 'first_session',
      icon: '🎨',
      rarity: 'common',
      titleEs: 'A Mi Estilo',
      titleEn: 'My Own Style',
      descEs: 'Modifica la fuente, el tamaño del texto o alguna configuración de la interfaz por primera vez.',
      descEn: 'Change the font, text size, or an interface setting for the first time.',
      check: ({ event, profile }) =>
        Boolean(event === 'ui_customized' || (profile.counters?.uiCustomized || 0) >= 1),
    },
    {
      id: 'personal_dj',
      category: 'first_session',
      icon: '🎛️',
      rarity: 'common',
      titleEs: 'DJ Personal',
      titleEn: 'Personal DJ',
      descEs: 'Usa el buscador para cargar un video o canción que no estaba en las sugerencias principales.',
      descEn: 'Load a custom YouTube song that was not listed in the quick suggestions.',
      check: ({ event, profile }) =>
        Boolean(event === 'custom_url_loaded' || (profile.counters?.customUrlLoaded || 0) >= 1),
    },
    {
      id: 'fresh_slate',
      category: 'first_session',
      icon: '⌫',
      rarity: 'common',
      titleEs: 'Borrón y Cuenta Nueva',
      titleEn: 'Clean Slate',
      descEs: 'Presiona la tecla de retroceso (Backspace) más de 30 veces en una sola canción.',
      descEn: 'Press Backspace more than 30 times in a single song.',
      check: ({ session }) => Boolean(session && (session.backspaceCount || 0) > 30),
    },
    {
      id: 'tactical_retreat',
      category: 'first_session',
      icon: '🏳️',
      rarity: 'common',
      titleEs: 'Retirada Táctica',
      titleEn: 'Tactical Retreat',
      descEs: 'Sal de una canción a la mitad antes de terminarla.',
      descEn: 'Leave a song halfway through before finishing it.',
      check: ({ event, profile }) =>
        Boolean(event === 'abandoned_song' || (profile.counters?.abandonedMidSong || 0) >= 1),
    },
    {
      id: 'in_the_zone',
      category: 'first_session',
      icon: '🎯',
      rarity: 'common',
      titleEs: 'En la Zona',
      titleEn: 'In the Zone',
      descEs: 'Escribe 20 palabras consecutivas sin cometer un solo error.',
      descEn: 'Type 20 consecutive words without a single mistake.',
      check: ({ session }) => Boolean(session && (session.maxConsecutiveCleanWords || 0) >= 20),
    },
    {
      id: 'resilience',
      category: 'first_session',
      icon: '💪',
      rarity: 'common',
      titleEs: 'Resiliencia',
      titleEn: 'Resilience',
      descEs: 'Falla y deja que se pause el video 3 veces en la misma línea, pero termínala sin rendirte.',
      descEn: 'Miss and pause 3 times on the same line, yet finish it without giving up.',
      check: ({ session }) => Boolean(session && session.resilienceTriggered),
    },
    {
      id: 'so_close',
      category: 'first_session',
      icon: '😬',
      rarity: 'common',
      titleEs: 'Casi, Casi...',
      titleEn: 'So Close...',
      descEs: 'Arruina una línea perfecta cometiendo un error justo en la última letra de la última palabra.',
      descEn: 'Ruin a spotless line by making a typo on the very last letter of the last word.',
      check: ({ session }) => Boolean(session && session.lastLetterChoke),
    },
    {
      id: 'pro_hacker',
      category: 'first_session',
      icon: '💻',
      rarity: 'common',
      titleEs: 'Pro Hacker',
      titleEn: 'Pro Hacker',
      descEs: 'Borra una palabra entera de un solo golpe usando el atajo Ctrl + Backspace.',
      descEn: 'Delete a whole word at once using the Ctrl + Backspace shortcut.',
      check: ({ event, session }) =>
        Boolean(event === 'ctrl_backspace' || (session && session.usedCtrlBackspace)),
    },
    {
      id: 'warm_keyboard',
      category: 'first_session',
      icon: '⌨️',
      rarity: 'common',
      titleEs: 'Teclado Caliente',
      titleEn: 'Warm Keyboard',
      descEs: 'Alcanza un pico de velocidad temporal de 60 palabras por minuto.',
      descEn: 'Hit a burst typing speed of 60 WPM.',
      check: ({ session }) => Boolean(session && Math.max(session.peakWpm || 0, session.wpm || 0) >= 60),
    },
    {
      id: 'audiophile',
      category: 'first_session',
      icon: '🔊',
      rarity: 'common',
      titleEs: 'Audiófilo',
      titleEn: 'Audiophile',
      descEs: 'Modifica el volumen del reproductor de YouTube desde dentro de la aplicación.',
      descEn: 'Adjust the YouTube player volume from inside the app.',
      check: ({ event, profile }) =>
        Boolean(event === 'volume_changed' || (profile.counters?.volumeChanged || 0) >= 1),
    },
    {
      id: 'there_were_lyrics',
      category: 'first_session',
      icon: '😶',
      rarity: 'common',
      titleEs: '¿Había letras?',
      titleEn: 'Wait, There Were Lyrics?',
      descEs: 'Pasa los primeros 10 segundos de la canción sin escribir absolutamente nada.',
      descEn: 'Let the first 10 seconds of a song pass without typing anything.',
      check: ({ event, session }) =>
        Boolean(event === 'idle_first_10s' || (session && session.idleFirst10sTriggered)),
    },
    {
      id: 'perfect_timing',
      category: 'first_session',
      icon: '⏱️',
      rarity: 'rare',
      titleEs: 'Puntualidad Perfecta',
      titleEn: 'Perfect Timing',
      descEs: 'Empieza a escribir justo en el instante exacto en el que comienza la línea cantada.',
      descEn: 'Start typing right on the exact beat when a sung line starts.',
      check: ({ session }) => Boolean(session && session.punctualStartTriggered),
    },
    {
      id: 'clean_verse',
      category: 'first_session',
      icon: '✨',
      rarity: 'common',
      titleEs: 'Estrofa Impecable',
      titleEn: 'Spotless Verse',
      descEs: 'Escribe una línea completa sin cometer ni un solo error.',
      descEn: 'Type a full lyric line without making a single mistake.',
      check: ({ event, session }) =>
        Boolean(event === 'clean_verse' || (session && session.cleanLinesCount >= 1)),
    },
    {
      id: 'no_brakes_5',
      category: 'first_session',
      icon: '⚡',
      rarity: 'common',
      titleEs: 'Sin Frenos',
      titleEn: 'No Brakes',
      descEs: 'Completa 5 líneas seguidas sin que el modo karaoke pause la canción.',
      descEn: 'Complete 5 lines in a row without triggering a karaoke pause.',
      check: ({ session }) =>
        Boolean(session && session.karaokePauseEnabled !== false && session.maxConsecutiveNoPauseLines >= 5),
    },
    {
      id: 'skip_filler',
      category: 'first_session',
      icon: '⏭️',
      rarity: 'common',
      titleEs: 'Directo al Grano',
      titleEn: 'Straight to the Verse',
      descEs: 'Usa el botón para saltar una intro o pausa instrumental larga.',
      descEn: 'Skip a long instrumental intro or break for the first time.',
      check: ({ event, profile }) =>
        Boolean(event === 'skip_used' || profile.counters.skipsUsed >= 1),
    },
    {
      id: 'curious_mind',
      category: 'first_session',
      icon: '💬',
      rarity: 'common',
      titleEs: 'Mente Curiosa',
      titleEn: 'Curious Mind',
      descEs: 'Haz clic en tu compañero musical para pedirle un consejo.',
      descEn: 'Click your musical companion to ask for a typing tip.',
      check: ({ event, profile }) =>
        Boolean(event === 'companion_tip' || profile.counters.tipsViewed >= 1),
    },
    {
      id: 'vibe_switch',
      category: 'first_session',
      icon: '🌓',
      rarity: 'common',
      titleEs: 'Cambio de Vibra',
      titleEn: 'Vibe Shift',
      descEs: 'Alterna entre el tema oscuro y el tema blanco.',
      descEn: 'Switch between the dark theme and the light theme.',
      check: ({ event, profile }) =>
        Boolean(event === 'theme_switched' || profile.counters.themeSwitches >= 1),
    },
    {
      id: 'combo_50',
      category: 'first_session',
      icon: '💥',
      rarity: 'common',
      titleEs: 'Entrando en Calor',
      titleEn: 'Heating Up',
      descEs: 'Alcanza un combo de 50 caracteres seguidos sin fallar.',
      descEn: 'Reach a 50-character combo without making an error.',
      check: ({ session }) => Boolean(session && session.maxCombo >= 50),
    },

    // =========================================================================
    // 2. Tiempo y Práctica (Progression)
    // =========================================================================
    {
      id: 'better_than_yesterday',
      category: 'progression',
      icon: '📈',
      rarity: 'rare',
      titleEs: 'Mejor que Ayer',
      titleEn: 'Better Than Yesterday',
      descEs: 'Supera tu propio récord de puntaje o WPM en una canción jugada antes.',
      descEn: 'Beat your own personal best score or WPM on a previously played song.',
      check: ({ session }) => Boolean(session && session.finishedSong && session.beatPreviousRecord),
    },
    {
      id: 'fire_fingers',
      category: 'progression',
      icon: '🔥',
      rarity: 'epic',
      titleEs: 'Dedos de Fuego',
      titleEn: 'Fingers on Fire',
      descEs: 'Supera la barrera de las 100 palabras por minuto (WPM) en cualquier canción.',
      descEn: 'Break the 100 WPM barrier on any completed song.',
      check: ({ session, profile }) =>
        Boolean((isValidFullRun(session, 6, true) && session.wpm > 100) || profile.totals.bestWpm > 100),
    },
    {
      id: 'full_combo_3m',
      category: 'progression',
      icon: '🏅',
      rarity: 'epic',
      titleEs: 'Full Combo',
      titleEn: 'Full Combo',
      descEs: 'Completa una canción de más de 3 minutos con 100% de precisión (ni una tecla equivocada).',
      descEn: 'Complete a song longer than 3 minutes with 100% accuracy (zero mistakes).',
      check: ({ session }) =>
        isValidFullRun(session, 8, true) &&
        session.errorCount === 0 &&
        session.accuracyExact >= 100 &&
        (session.songDuration || 0) >= 180,
    },
    {
      id: 'walking_jukebox',
      category: 'progression',
      icon: '💿',
      rarity: 'legendary',
      titleEs: 'Discoteca Andante',
      titleEn: 'Walking Jukebox',
      descEs: 'Completa 100 canciones distintas.',
      descEn: 'Complete 100 different songs.',
      check: ({ profile }) => (profile.uniqueSongsCompleted || 0) >= 100,
    },
    {
      id: 'broken_record',
      category: 'progression',
      icon: '🔁',
      rarity: 'rare',
      titleEs: 'Disco Rayado',
      titleEn: 'Broken Record',
      descEs: 'Juega y completa la misma canción 10 veces.',
      descEn: 'Play and complete the exact same song 10 times.',
      check: ({ profile }) => (profile.maxPlayCountSingleSong || 0) >= 10,
    },
    {
      id: 'typewriter',
      category: 'progression',
      icon: '🖨️',
      rarity: 'epic',
      titleEs: 'Máquina de Escribir',
      titleEn: 'Typewriter',
      descEs: 'Completa 5 canciones seguidas con una precisión mayor al 95%.',
      descEn: 'Complete 5 songs in a row with accuracy above 95%.',
      check: ({ profile }) => (profile.counters?.bestConsecutiveHighAcc95Songs || 0) >= 5,
    },
    {
      id: 'phoenix',
      category: 'progression',
      icon: '🦅',
      rarity: 'epic',
      titleEs: 'Ave Fénix',
      titleEn: 'Rising Phoenix',
      descEs: 'Vuelve a jugar una canción donde habías sacado menos de 70% de precisión y supérala con más del 95%.',
      descEn: 'Replay a song where you once scored under 70% accuracy and clear it with over 95%.',
      check: ({ session }) => Boolean(session && session.finishedSong && session.aveFenixTriggered),
    },
    {
      id: 'iron_endurance',
      category: 'progression',
      icon: '🛡️',
      rarity: 'epic',
      titleEs: 'Resistencia de Hierro',
      titleEn: 'Iron Endurance',
      descEs: 'Completa una canción que dure más de 6 minutos de principio a fin.',
      descEn: 'Complete a song longer than 6 minutes from start to finish.',
      check: ({ session }) => isValidFullRun(session, 10, true) && (session.songDuration || 0) >= 360,
    },
    {
      id: 'almost_engineer',
      category: 'progression',
      icon: '🎓',
      rarity: 'epic',
      titleEs: 'Casi Ingeniero',
      titleEn: 'Almost an Engineer',
      descEs: 'Acumula un total de 10,000 palabras escritas en tu historial.',
      descEn: 'Accumulate a lifetime total of 10,000 typed words.',
      check: ({ profile }) => (profile.totals?.totalWordsTyped || 0) >= 10000,
    },
    {
      id: 'music_marathon',
      category: 'progression',
      icon: '⏳',
      rarity: 'legendary',
      titleEs: 'Maratón Musical',
      titleEn: 'Musical Marathon',
      descEs: 'Acumula 10 horas totales de tiempo escribiendo canciones.',
      descEn: 'Accumulate 10 total hours of active typing time.',
      check: ({ profile }) => (profile.totals?.totalActiveTypingMs || 0) >= 10 * 3600 * 1000,
    },
    {
      id: 'true_dedication',
      category: 'progression',
      icon: '📅',
      rarity: 'legendary',
      titleEs: 'Verdadera Dedicación',
      titleEn: 'True Dedication',
      descEs: 'Mantén una racha de 30 días seguidos abriendo la app y completando al menos una canción.',
      descEn: 'Maintain a 30-day streak completing at least one song each day.',
      check: ({ profile }) => (profile.streak?.best || 0) >= 30,
    },
    {
      id: 'from_less_to_more',
      category: 'progression',
      icon: '📊',
      rarity: 'rare',
      titleEs: 'De Menos a Más',
      titleEn: 'Leveling Up',
      descEs: 'Logra superar tu propio récord de WPM 5 veces distintas en una misma canción.',
      descEn: 'Break your own WPM record 5 separate times on the same song.',
      check: ({ profile }) => (profile.maxWpmBreaksSingleSong || 0) >= 5,
    },
    {
      id: 'consistent_sprinter',
      category: 'progression',
      icon: '🏃',
      rarity: 'epic',
      titleEs: 'Velocista Consistente',
      titleEn: 'Consistent Sprinter',
      descEs: 'Mantén un promedio de más de 80 WPM en 10 canciones diferentes.',
      descEn: 'Maintain an average speed over 80 WPM across 10 different songs.',
      check: ({ profile }) => (profile.uniqueAvgOver80WpmSongs || 0) >= 10,
    },
    {
      id: 'inseparable',
      category: 'progression',
      icon: '🤝',
      rarity: 'rare',
      titleEs: 'Inseparables',
      titleEn: 'Inseparable',
      descEs: 'Recibe consejos de tu personaje compañero 50 veces en total.',
      descEn: 'Receive typing tips from your companion character 50 times.',
      check: ({ profile }) => (profile.counters?.tipsViewed || 0) >= 50,
    },
    {
      id: 'all_terrain_keyboard',
      category: 'progression',
      icon: '🛞',
      rarity: 'rare',
      titleEs: 'Teclado Todo Terreno',
      titleEn: 'All-Terrain Keyboard',
      descEs: 'Completa una canción muy lenta (< 40 WPM) y una muy rápida (> 90 WPM) en el mismo día.',
      descEn: 'Finish a very slow song (< 40 WPM) and a very fast song (> 90 WPM) on the same day.',
      check: ({ profile }) => Boolean(profile.daily?.hadSlowSong && profile.daily?.hadFastSong),
    },
    {
      id: 'muscle_memory_500',
      category: 'progression',
      icon: '🧠',
      rarity: 'legendary',
      titleEs: 'Memoria Muscular',
      titleEn: 'Muscle Memory',
      descEs: 'Escribe 500 palabras seguidas sin cometer un solo error (acumulable entre canciones).',
      descEn: 'Type 500 consecutive words without a single mistake across songs.',
      check: ({ profile }) => (profile.counters?.bestGlobalCleanWordsStreak || 0) >= 500,
    },
    {
      id: 'bilingual',
      category: 'progression',
      icon: '🌎',
      rarity: 'rare',
      titleEs: 'Políglota Musical',
      titleEn: 'Musical Polyglot',
      descEs: 'Completa al menos una canción con tildes/ñ en español y otra en inglés.',
      descEn: 'Complete at least one accented Spanish song and one non-accented English song.',
      check: ({ profile }) =>
        Boolean(profile.counters.accentedSongsCompleted >= 1 && profile.counters.nonAccentedSongsCompleted >= 1),
    },
    {
      id: 'accent_master',
      category: 'progression',
      icon: '✒️',
      rarity: 'rare',
      titleEs: 'Domador de Tildes',
      titleEn: 'Accent Tamer',
      descEs: 'Escribe correctamente 30 letras acentuadas o ñ sin equivocarte.',
      descEn: 'Correctly type 30 accented letters or ñ on the first try.',
      check: ({ profile }) => profile.totals.cleanAccentedChars >= 30,
    },

    // =========================================================================
    // 3. Jugadores Tryhards (Tryhard)
    // =========================================================================
    {
      id: 'rank_s_first',
      category: 'tryhard',
      icon: '🌟',
      rarity: 'rare',
      titleEs: 'Brillo Dorado',
      titleEn: 'Golden Shine',
      descEs: 'Consigue Rango S (97%+ de precisión) o superior en una canción completa.',
      descEn: 'Achieve Rank S (97%+ accuracy) or higher on a full song.',
      check: ({ session }) => isValidFullRun(session, 8, true) && hasMinRank(session, 'S_GOLD'),
    },
    {
      id: 'rank_s_plat',
      category: 'tryhard',
      icon: '💠',
      rarity: 'epic',
      titleEs: 'Pulso de Platino',
      titleEn: 'Platinum Pulse',
      descEs: 'Consigue Rango S de Platino (97%+ de precisión sin una sola pausa).',
      descEn: 'Achieve Platinum S (97%+ accuracy with zero karaoke pauses).',
      check: ({ session }) =>
        isValidFullRun(session, 8, true) &&
        (session.rankId === 'S_PLATINUM' || session.rankId === 'SS_PLATINUM'),
    },
    {
      id: 'surgeon_ss',
      category: 'tryhard',
      icon: '👑',
      rarity: 'epic',
      titleEs: 'Cirujano (SS)',
      titleEn: 'Surgeon (SS)',
      descEs: 'Termina una canción completa con 100% de precisión (cero errores).',
      descEn: 'Finish a complete song with 100% accuracy (zero mistakes).',
      check: ({ session }) => isValidFullRun(session, 8, true) && hasMinRank(session, 'SS_GOLD'),
    },
    {
      id: 'untouchable_ss_plat',
      category: 'tryhard',
      icon: '💎',
      rarity: 'legendary',
      titleEs: 'Intocable (SS de Platino)',
      titleEn: 'Untouchable (Platinum SS)',
      descEs: '1,000,000 pts: 100% de precisión y cero pausas en una canción completa.',
      descEn: '1,000,000 pts: 100% accuracy and zero pauses across a full song.',
      check: ({ session }) =>
        isValidFullRun(session, 8, true) && session.rankId === 'SS_PLATINUM',
    },
    {
      id: 'ss_user_10',
      category: 'tryhard',
      icon: '🏆',
      rarity: 'legendary',
      titleEs: 'Usuario SS',
      titleEn: 'SS Player',
      descEs: 'Completa 10 canciones distintas con 100% de precisión y sin una sola pausa (SS de Platino).',
      descEn: 'Complete 10 different songs with 100% accuracy and zero karaoke pauses (Platinum SS).',
      check: ({ profile }) => (profile.uniquePlatinumSSSongs || 0) >= 10,
    },
    {
      id: 'frame_perfect',
      category: 'tryhard',
      icon: '🎯',
      rarity: 'epic',
      titleEs: 'Frame Perfect',
      titleEn: 'Frame Perfect',
      descEs: 'Empieza a escribir en el segundo exacto en que cambia la línea durante 15 líneas consecutivas.',
      descEn: 'Start typing right on the lyric beat across 15 consecutive lines.',
      check: ({ session }) => Boolean(session && (session.maxConsecutiveFramePerfectLines || 0) >= 15),
    },
    {
      id: 'tap_jump_off',
      category: 'tryhard',
      icon: '🚫',
      rarity: 'epic',
      titleEs: 'Tap-Jump Desactivado',
      titleEn: 'Tap-Jump Off',
      descEs: 'Completa una canción exigente (35+ líneas o 70+ WPM) sin tocar ni una sola vez la tecla Backspace.',
      descEn: 'Complete a demanding song (35+ lines or 70+ WPM) without pressing Backspace once.',
      check: ({ session }) =>
        isValidFullRun(session, 10, true) &&
        (session.backspaceCount || 0) === 0 &&
        (session.totalLines >= 35 || session.wpm >= 70 || (session.playbackRate || 1) > 1),
    },
    {
      id: 'sudden_death',
      category: 'tryhard',
      icon: '💀',
      rarity: 'epic',
      titleEs: 'Modo Sudden Death',
      titleEn: 'Sudden Death Mode',
      descEs: 'Reinicia manualmente una canción al cometer tu primerísimo error y complétala perfecta (100%) en el siguiente intento.',
      descEn: 'Manually restart right after your very first error and clear the next try at 100%.',
      check: ({ session }) =>
        isValidFullRun(session, 8, true) &&
        Boolean(session.suddenDeathArmed) &&
        session.errorCount === 0 &&
        session.accuracyExact >= 100,
    },
    {
      id: 'evo_moment_37',
      category: 'tryhard',
      icon: '🥊',
      rarity: 'legendary',
      titleEs: 'Evo Moment #37',
      titleEn: 'Evo Moment #37',
      descEs: 'Sálvate de que la canción se pause escribiendo una ráfaga a más de 80 WPM en el último segundo posible.',
      descEn: 'Save yourself from a karaoke pause with an 80+ WPM burst in the final second.',
      check: ({ session }) => Boolean(session && session.evoMoment37Triggered),
    },
    {
      id: 'korean_apm',
      category: 'tryhard',
      icon: '⚡',
      rarity: 'epic',
      titleEs: 'APM de Coreano',
      titleEn: 'Korean APM',
      descEs: 'Alcanza un pico de velocidad temporal de 100 WPM o más durante al menos dos segundos.',
      descEn: 'Sustain a temporary typing burst of 100+ WPM for at least two seconds.',
      check: ({ session }) => Boolean(session && (session.peakWpm2s || 0) >= 100),
    },
    {
      id: 'hidden_mod_clear',
      category: 'tryhard',
      icon: '👻',
      rarity: 'epic',
      titleEs: 'Hidden Mod',
      titleEn: 'Hidden Mod',
      descEs: 'Completa una canción usando el Modo Oculto (Ajustes) o con el tamaño de fuente al mínimo (20px).',
      descEn: 'Clear a song using Hidden Mod (Settings) or minimum font size (20px).',
      check: ({ session }) =>
        isValidFullRun(session, 8, true) &&
        (Boolean(session.hiddenModActive) || Number(session.fontSize) <= 20),
    },
    {
      id: 'first_try_sightread',
      category: 'tryhard',
      icon: '👁️',
      rarity: 'legendary',
      titleEs: 'First Try (Sightread)',
      titleEn: 'First Try (Sightread)',
      descEs: 'Logra 100% de precisión y rango SS en una canción de más de 4 minutos en tu primerísimo intento.',
      descEn: 'Achieve 100% accuracy (Rank SS) on a 4+ minute song on your very first attempt.',
      check: ({ session }) =>
        isValidFullRun(session, 10, true) &&
        Boolean(session.isFirstAttempt) &&
        (session.songDuration || 0) >= 240 &&
        hasMinRank(session, 'SS_GOLD'),
    },
    {
      id: 'perfect_parry',
      category: 'tryhard',
      icon: '⚔️',
      rarity: 'epic',
      titleEs: 'Perfect Parry',
      titleEn: 'Perfect Parry',
      descEs: 'Borra y corrige un error tipográfico en menos de 0.2 segundos.',
      descEn: 'Delete and fix a typo in under 0.2 seconds.',
      check: ({ session }) => Boolean(session && session.perfectParryTriggered),
    },
    {
      id: 'human_metronome',
      category: 'tryhard',
      icon: '🎼',
      rarity: 'epic',
      titleEs: 'Metrónomo Humano',
      titleEn: 'Human Metronome',
      descEs: 'Mantén una velocidad constante durante toda la canción con una variación máxima de ±5 WPM.',
      descEn: 'Keep a rock-steady speed across the song with at most ±5 WPM variance.',
      check: ({ session }) =>
        isValidFullRun(session, 10, true) && Boolean(session.isConstantWpm),
    },
    {
      id: 'merciless_massacre',
      category: 'tryhard',
      icon: '💥',
      rarity: 'epic',
      titleEs: 'Masacre Sin Piedad',
      titleEn: 'Merciless Massacre',
      descEs: 'Destroza tu propio récord anterior en una canción superándolo por al menos 30 WPM.',
      descEn: 'Crush your previous WPM record on a song by at least 30 WPM.',
      check: ({ session }) =>
        isValidFullRun(session, 6, true) && (session.wpmGainOverPrevBest || 0) >= 30,
    },
    {
      id: 'hidden_boss',
      category: 'tryhard',
      icon: '👹',
      rarity: 'legendary',
      titleEs: 'El Jefe Oculto',
      titleEn: 'The Hidden Boss',
      descEs: 'Completa una canción Jefe (Godzilla, Rap God o Through the Fire and Flames) a 1.25x con 96%+ de precisión.',
      descEn: 'Clear a Boss Track (Godzilla, Rap God, or Through the Fire and Flames) at 1.25x with 96%+ accuracy.',
      check: ({ session, songMeta }) =>
        isValidFullRun(session, 10, true) &&
        Number(session.playbackRate) >= 1.25 &&
        session.accuracyExact >= 96 &&
        isBossSong(songMeta),
    },
    {
      id: 'no_hit_run',
      category: 'tryhard',
      icon: '🔱',
      rarity: 'legendary',
      titleEs: 'No-Hit Run',
      titleEn: 'No-Hit Run',
      descEs: 'Supera 3 canciones seguidas de más de 4 minutos cada una con 100% de precisión.',
      descEn: 'Clear 3 consecutive songs over 4 minutes each with 100% accuracy.',
      check: ({ profile }) => (profile.counters?.bestConsecutiveNoHit4MinSongs || 0) >= 3,
    },
    {
      id: 'mind_reader',
      category: 'tryhard',
      icon: '🔮',
      rarity: 'epic',
      titleEs: 'Lectura de Mente (Read)',
      titleEn: 'Mind Reader',
      descEs: 'Termina de escribir 20 líneas completas antes de que el cantante pronuncie la segunda palabra de cada frase.',
      descEn: 'Finish typing 20 full lines before the singer finishes the second word of each phrase.',
      check: ({ session }) => Boolean(session && (session.earlyFinishedLines || 0) >= 20),
    },
    {
      id: 'muscle_memory_tryhard',
      category: 'tryhard',
      icon: '🦾',
      rarity: 'legendary',
      titleEs: 'Memoria Muscular (Pro)',
      titleEn: 'Muscle Memory (Pro)',
      descEs: 'Logra 100% de precisión en una canción rapidísima (90+ WPM) tras haberla jugado o reiniciado más de 15 veces.',
      descEn: 'Achieve 100% accuracy at 90+ WPM on a song you have played or restarted over 15 times.',
      check: ({ session }) =>
        isValidFullRun(session, 8, true) &&
        session.errorCount === 0 &&
        session.accuracyExact >= 100 &&
        session.wpm >= 90 &&
        (session.songTotalTries || 0) > 15,
    },
    {
      id: 'one_joycon',
      category: 'tryhard',
      icon: '🎮',
      rarity: 'epic',
      titleEs: 'Desafío de un Joy-Con',
      titleEn: 'Single Joy-Con Challenge',
      descEs: '(Honor) Activa el Modo Una Mano en Ajustes y supera una canción a más de 60 WPM.',
      descEn: '(Honor) Enable One-Hand Mode in Settings and clear a song above 60 WPM.',
      check: ({ session }) =>
        isValidFullRun(session, 8, true) &&
        Boolean(session.oneHandHonorActive) &&
        session.wpm > 60,
    },
    {
      id: 'late_night_tryhard',
      category: 'tryhard',
      icon: '🌙',
      rarity: 'epic',
      titleEs: 'Tryhard de Madrugada',
      titleEn: '3 AM Tryhard',
      descEs: 'Rompe 3 de tus propios récords históricos de WPM en una misma sesión entre las 2:00 AM y las 4:00 AM.',
      descEn: 'Break 3 personal WPM records in one session between 2:00 AM and 4:00 AM.',
      check: ({ profile }) => (profile.counters?.lateNightWpmRecordsCount || 0) >= 3,
    },
    {
      id: 'technical_ko',
      category: 'tryhard',
      icon: '🥊',
      rarity: 'epic',
      titleEs: 'K.O. Técnico',
      titleEn: 'Technical K.O.',
      descEs: 'Remonta tu promedio de WPM y logra superar tu récord personal justo en los últimos 10 segundos de la canción.',
      descEn: 'Come back in the final 10 seconds to beat your personal WPM record on a song.',
      check: ({ session }) =>
        isValidFullRun(session, 8, true) &&
        Boolean(session.beatPreviousWpm) &&
        typeof session.wpmBeforeLast10s === 'number' &&
        session.wpmBeforeLast10s < (session.prevBestWpm || 0),
    },
    {
      id: 'mental_stack',
      category: 'tryhard',
      icon: '🤯',
      rarity: 'legendary',
      titleEs: 'Saturando el Mental Stack',
      titleEn: 'Mental Stack Overload',
      descEs: 'Completa un maratón de 10 canciones rápidas (70+ WPM) seguidas sin bajar del 95% de precisión.',
      descEn: 'Clear 10 consecutive fast songs (70+ WPM) without ever dropping below 95% accuracy.',
      check: ({ profile }) => (profile.counters?.bestConsecutiveFast95Songs || 0) >= 10,
    },
    {
      id: 'matchup_mastered',
      category: 'tryhard',
      icon: '🏅',
      rarity: 'legendary',
      titleEs: 'Matchup Dominado',
      titleEn: 'Matchup Mastered',
      descEs: 'Vuelve a jugar una canción donde en tu primer intento sacaste menos del 80% y destrózala con un 100% absoluto.',
      descEn: 'Return to a song where your first attempt was under 80% and crush it with 100% accuracy.',
      check: ({ session }) =>
        isValidFullRun(session, 8, true) && Boolean(session.matchupDominadoTriggered),
    },

    // =========================================================================
    // 4. Artistas Específicos (Featured Artists)
    // =========================================================================
    {
      id: 'mcr_demolition',
      category: 'artists',
      icon: '🥀',
      rarity: 'legendary',
      titleEs: 'Amantes de la Demolición',
      titleEn: 'Demolition Lovers',
      descEs: 'Termina "Demolition Lovers" de My Chemical Romance sin cometer errores en los últimos 2 minutos.',
      descEn: 'Finish "Demolition Lovers" by My Chemical Romance with zero mistakes in the final 2 minutes.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 10, true)) return false;
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        const matchesSong =
          hasAnyPhrase(artistHaystack, ['my chemical romance', 'mcr']) &&
          hasPhrase(trackHaystack, 'demolition lovers');
        if (!matchesSong) return false;
        const dur = session.songDuration || 360;
        return session.errorCount === 0 || (session.lastErrorSongTime >= 0 && dur - session.lastErrorSongTime >= 120);
      },
    },
    {
      id: 'greenday_basket',
      category: 'artists',
      icon: '🎸',
      rarity: 'rare',
      titleEs: '¿Caso Perdido?',
      titleEn: 'Basket Case?',
      descEs: 'Completa "Basket Case" de Green Day.',
      descEn: 'Complete "Basket Case" by Green Day.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 8, true)) return false;
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return hasPhrase(artistHaystack, 'green day') && hasPhrase(trackHaystack, 'basket case');
      },
    },
    {
      id: 'cuarteto_damian',
      category: 'artists',
      icon: '🚪',
      rarity: 'rare',
      titleEs: 'Llegando a la casa de Damián',
      titleEn: 'Arriving at Damian’s House',
      descEs: 'Completa "Yendo a la casa de Damián" del Cuarteto de Nos.',
      descEn: 'Complete "Yendo a la casa de Damián" by El Cuarteto de Nos.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 8, true)) return false;
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return (
          hasAnyPhrase(artistHaystack, ['cuarteto de nos', 'el cuarteto de nos']) &&
          hasPhrase(trackHaystack, 'yendo a la casa de damian')
        );
      },
    },
    {
      id: 'la_union_lobo',
      category: 'artists',
      icon: '🐺',
      rarity: 'epic',
      titleEs: 'Aullido en París',
      titleEn: 'Howl in Paris',
      descEs: 'Completa "Lobo Hombre en París" de La Unión jugando entre la medianoche y las 3:00 a.m.',
      descEn: 'Complete "Lobo Hombre en París" by La Unión between midnight and 3:00 AM.',
      check: ({ session, songMeta, nowDate }) => {
        if (!isValidFullRun(session, 8, true)) return false;
        const d = nowDate instanceof Date ? nowDate : new Date();
        const hr = d.getHours();
        if (!(hr >= 0 && hr < 3)) return false;
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return (
          hasPhrase(artistHaystack, 'la union') &&
          hasAnyPhrase(trackHaystack, ['lobo hombre en paris', 'lobo-hombre en paris'])
        );
      },
    },
    {
      id: 'allison_fragil',
      category: 'artists',
      icon: '💎',
      rarity: 'epic',
      titleEs: 'Nada Frágil',
      titleEn: 'Not Fragile at All',
      descEs: 'Termina "Frágil" de Allison sin que la canción te alcance y se pause ni una sola vez.',
      descEn: 'Finish "Frágil" by Allison without triggering a single karaoke pause.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 8, true) || !session.zeroPauses) return false;
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return hasPhrase(artistHaystack, 'allison') && hasPhrase(trackHaystack, 'fragil');
      },
    },
    {
      id: 'ciclope_adios',
      category: 'artists',
      icon: '👁️',
      rarity: 'epic',
      titleEs: 'Sin Mirar Atrás',
      titleEn: 'No Looking Back',
      descEs: 'Completa "Desde Tu Adiós" de Cíclope sin usar la tecla Backspace en toda la canción.',
      descEn: 'Complete "Desde Tu Adiós" by Cíclope without pressing Backspace once.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 8, true) || (session.backspaceCount || 0) !== 0) return false;
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return hasPhrase(artistHaystack, 'ciclope') && hasPhrase(trackHaystack, 'desde tu adios');
      },
    },
    {
      id: 'fob_eye',
      category: 'artists',
      icon: '🎯',
      rarity: 'rare',
      titleEs: 'Cuidado con el ojo',
      titleEn: 'Watch Your Eye',
      descEs: 'Completa "You’ll Shoot Your Eye Out" de Fall Out Boy.',
      descEn: 'Complete "You’ll Shoot Your Eye Out" by Fall Out Boy.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 8, true)) return false;
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return (
          hasPhrase(artistHaystack, 'fall out boy') &&
          hasAnyPhrase(trackHaystack, ['you ll shoot your eye out', 'youll shoot your eye out', 'shoot your eye out'])
        );
      },
    },
    {
      id: 'lord_huron_emerald',
      category: 'artists',
      icon: '💚',
      rarity: 'rare',
      titleEs: 'Estrella Esmeralda',
      titleEn: 'Emerald Star',
      descEs: 'Termina "Emerald Star" de Lord Huron con más del 90% de precisión.',
      descEn: 'Finish "Emerald Star" by Lord Huron with over 90% accuracy.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 8, true) || session.accuracyExact <= 90) return false;
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return hasPhrase(artistHaystack, 'lord huron') && hasPhrase(trackHaystack, 'emerald star');
      },
    },
    {
      id: 'miku_miku',
      category: 'artists',
      icon: '🩵',
      rarity: 'epic',
      titleEs: 'Miku Miku!',
      titleEn: 'Miku Miku!',
      descEs: 'Completa la canción "Miku" de Anamanaguchi y Hatsune Miku con un WPM constante.',
      descEn: 'Complete "Miku" by Anamanaguchi & Hatsune Miku with a steady WPM.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 8, true) || !session.isConstantWpm) return false;
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return (
          hasAnyPhrase(artistHaystack, ['anamanaguchi', 'hatsune miku']) &&
          hasPhrase(trackHaystack, 'miku')
        );
      },
    },
    {
      id: 'feid_100',
      category: 'artists',
      icon: '💚',
      rarity: 'epic',
      titleEs: 'Ferxxo 100',
      titleEn: 'Ferxxo 100',
      descEs: 'Consigue un 100% de precisión en cualquier canción de Feid.',
      descEn: 'Achieve 100% accuracy on any song by Feid.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 8, true) || session.errorCount !== 0) return false;
        const { artistHaystack, fullHaystack } = extractSongHaystacks(songMeta);
        return hasAnyPhrase(artistHaystack, ['feid', 'ferxxo']) || hasPhrase(fullHaystack, 'feid');
      },
    },
    {
      id: 'milo_j_milagrosa',
      category: 'artists',
      icon: '⚡',
      rarity: 'epic',
      titleEs: 'Milagrosa',
      titleEn: 'Miraculous Save',
      descEs: 'Salva una canción de Milo J escribiendo la última palabra justo una fracción de segundo antes de que se pause.',
      descEn: 'Save a Milo J song by finishing a line a split-second before karaoke auto-pause.',
      check: ({ session, songMeta }) => {
        if (!session || !session.clutchSaveBeforePause) return false;
        const { artistHaystack, fullHaystack } = extractSongHaystacks(songMeta);
        return hasPhrase(artistHaystack, 'milo j') || hasPhrase(fullHaystack, 'milo j');
      },
    },
    {
      id: 'chainsmokers_dltmd',
      category: 'artists',
      icon: '🎧',
      rarity: 'rare',
      titleEs: 'No Me Dejes Caer',
      titleEn: 'Don’t Let Me Down',
      descEs: 'Termina "Don’t Let Me Down" de The Chainsmokers.',
      descEn: 'Complete "Don’t Let Me Down" by The Chainsmokers.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 8, true)) return false;
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return (
          hasAnyPhrase(artistHaystack, ['the chainsmokers', 'chainsmokers']) &&
          hasAnyPhrase(trackHaystack, ['don t let me down', 'dont let me down'])
        );
      },
    },
    {
      id: 'laufey_bossa',
      category: 'artists',
      icon: '🎻',
      rarity: 'rare',
      titleEs: 'Bossa Nova Typist',
      titleEn: 'Bossa Nova Typist',
      descEs: 'Termina "From The Start" de Laufey.',
      descEn: 'Complete "From The Start" by Laufey.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 8, true)) return false;
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return hasPhrase(artistHaystack, 'laufey') && hasPhrase(trackHaystack, 'from the start');
      },
    },
    {
      id: 'top_blurryface',
      category: 'artists',
      icon: '🔴',
      rarity: 'rare',
      titleEs: 'Blurryface',
      titleEn: 'Blurryface',
      descEs: 'Completa "Stressed Out" de Twenty One Pilots.',
      descEn: 'Complete "Stressed Out" by Twenty One Pilots.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 8, true)) return false;
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return (
          hasAnyPhrase(artistHaystack, ['twenty one pilots', '21 pilots']) &&
          hasPhrase(trackHaystack, 'stressed out')
        );
      },
    },
    {
      id: 'radiohead_karma',
      category: 'artists',
      icon: '🚔',
      rarity: 'epic',
      titleEs: 'Karma Police',
      titleEn: 'Karma Police',
      descEs: 'Escribe "Karma Police" de Radiohead borrando letras menos de 3 veces en total.',
      descEn: 'Type "Karma Police" by Radiohead with fewer than 3 backspaces in total.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 8, true) || (session.backspaceCount || 0) >= 3) return false;
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return hasPhrase(artistHaystack, 'radiohead') && hasPhrase(trackHaystack, 'karma police');
      },
    },
    {
      id: 'avicii_wakeup',
      category: 'artists',
      icon: '🌅',
      rarity: 'rare',
      titleEs: 'Wake Up!',
      titleEn: 'Wake Up!',
      descEs: 'Completa "Wake Me Up" de Avicii.',
      descEn: 'Complete "Wake Me Up" by Avicii.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 8, true)) return false;
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return hasPhrase(artistHaystack, 'avicii') && hasPhrase(trackHaystack, 'wake me up');
      },
    },
    {
      id: 'lp_doesnt_matter',
      category: 'artists',
      icon: '💔',
      rarity: 'rare',
      titleEs: 'It Doesn’t Even Matter',
      titleEn: 'It Doesn’t Even Matter',
      descEs: 'Termina "In the End" de Linkin Park con una precisión menor al 60%.',
      descEn: 'Finish "In the End" by Linkin Park with accuracy below 60%.',
      check: ({ session, songMeta }) => {
        if (!session || !session.finishedSong || session.completedCount < 6 || session.accuracyExact >= 60) {
          return false;
        }
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return hasPhrase(artistHaystack, 'linkin park') && hasPhrase(trackHaystack, 'in the end');
      },
    },
    {
      id: 'mj_smooth',
      category: 'artists',
      icon: '🎩',
      rarity: 'epic',
      titleEs: 'Smooth Typist',
      titleEn: 'Smooth Typist',
      descEs: 'Completa "Smooth Criminal" de Michael Jackson con más del 96% de precisión.',
      descEn: 'Complete "Smooth Criminal" by Michael Jackson with over 96% accuracy.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 8, true) || session.accuracyExact <= 96) return false;
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return (
          hasPhrase(artistHaystack, 'michael jackson') &&
          hasPhrase(trackHaystack, 'smooth criminal')
        );
      },
    },
    {
      id: 'adele_hello',
      category: 'artists',
      icon: '📞',
      rarity: 'rare',
      titleEs: 'Hello... from the other side',
      titleEn: 'Hello... from the other side',
      descEs: 'Tarda más de 5 segundos en reaccionar y escribir la primera palabra de "Hello" de Adele.',
      descEn: 'Wait more than 5 seconds before typing the first letter of "Hello" by Adele.',
      check: ({ session, songMeta }) => {
        if (!session || typeof session.firstCharDelaySec !== 'number' || session.firstCharDelaySec <= 5) {
          return false;
        }
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return hasPhrase(artistHaystack, 'adele') && hasPhrase(trackHaystack, 'hello');
      },
    },
    {
      id: 'eminem_godzilla',
      category: 'artists',
      icon: '🦖',
      rarity: 'legendary',
      titleEs: 'Rap God 2.0',
      titleEn: 'Rap God 2.0',
      descEs: 'Termina "Godzilla" de Eminem con una precisión mayor al 95%.',
      descEn: 'Finish "Godzilla" by Eminem with over 95% accuracy.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 10, true) || session.accuracyExact <= 95) return false;
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return hasPhrase(artistHaystack, 'eminem') && hasPhrase(trackHaystack, 'godzilla');
      },
    },
    {
      id: 'nf_hopeless',
      category: 'artists',
      icon: '🌧️',
      rarity: 'rare',
      titleEs: 'Hopeless',
      titleEn: 'Hopeless',
      descEs: 'Termina cualquier canción del álbum HOPE de NF con rango C o inferior.',
      descEn: 'Finish any song from NF’s HOPE album with Rank C or lower.',
      check: ({ session, songMeta }) =>
        Boolean(session && session.finishedSong && session.completedCount >= 6 && hasMaxRank(session, 'C') && isNfHopeAlbumSong(songMeta)),
    },
    {
      id: 'nf_hopeful',
      category: 'artists',
      icon: '🌤️',
      rarity: 'rare',
      titleEs: 'Hopeful',
      titleEn: 'Hopeful',
      descEs: 'Termina cualquier canción del álbum HOPE de NF con rango B o superior.',
      descEn: 'Finish any song from NF’s HOPE album with Rank B or higher.',
      check: ({ session, songMeta }) =>
        isValidFullRun(session, 6, true) && hasMinRank(session, 'B') && isNfHopeAlbumSong(songMeta),
    },
    {
      id: 'lasso_marrones',
      category: 'artists',
      icon: '🤎',
      rarity: 'rare',
      titleEs: 'Teclas Marrones',
      titleEn: 'Brown Keys',
      descEs: 'Completa "Ojos Marrones" de Lasso.',
      descEn: 'Complete "Ojos Marrones" by Lasso.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 8, true)) return false;
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return hasPhrase(artistHaystack, 'lasso') && hasPhrase(trackHaystack, 'ojos marrones');
      },
    },
    {
      id: 'eminem_flawless',
      category: 'artists',
      icon: '🎤',
      rarity: 'legendary',
      titleEs: 'Rap God (Eminem)',
      titleEn: 'Rap God (Eminem)',
      descEs: 'Completa una canción de Eminem sin cometer un solo fallo (100% SS).',
      descEn: 'Complete an Eminem song without a single mistake (100% SS).',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 10, true) || session.errorCount !== 0) return false;
        const { artistHaystack, fullHaystack } = extractSongHaystacks(songMeta);
        return hasPhrase(artistHaystack, 'eminem') || hasPhrase(fullHaystack, 'eminem');
      },
    },
    {
      id: 'shelter_porter',
      category: 'artists',
      icon: '🌸',
      rarity: 'rare',
      titleEs: 'Refugio Digital (Porter Robinson & Madeon)',
      titleEn: 'Digital Shelter (Porter Robinson & Madeon)',
      descEs: 'Completa "Shelter" de Porter Robinson & Madeon.',
      descEn: 'Complete "Shelter" by Porter Robinson & Madeon.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 10, true)) return false;
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return (
          hasAnyPhrase(artistHaystack, ['porter robinson', 'madeon']) &&
          hasPhrase(trackHaystack, 'shelter')
        );
      },
    },
    {
      id: 'queen_bohemian',
      category: 'artists',
      icon: '👑',
      rarity: 'epic',
      titleEs: 'Rapsodia Real (Queen)',
      titleEn: 'Royal Rhapsody (Queen)',
      descEs: 'Completa "Bohemian Rhapsody" de Queen de un tirón sin repetir líneas.',
      descEn: 'Complete "Bohemian Rhapsody" by Queen in one go without replaying lines.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 15, true) || session.replayedAnyLine) return false;
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return hasPhrase(artistHaystack, 'queen') && hasPhrase(trackHaystack, 'bohemian rhapsody');
      },
    },
    {
      id: 'daft_punk_perfect',
      category: 'artists',
      icon: '🤖',
      rarity: 'epic',
      titleEs: 'Precisión Robótica (Daft Punk)',
      titleEn: 'Robotic Precision (Daft Punk)',
      descEs: 'Completa una canción de Daft Punk con 100% de precisión (SS).',
      descEn: 'Complete a Daft Punk song with 100% accuracy (SS).',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 8, true) || session.errorCount !== 0) return false;
        const { artistHaystack, fullHaystack } = extractSongHaystacks(songMeta);
        return hasPhrase(artistHaystack, 'daft punk') || hasPhrase(fullHaystack, 'daft punk');
      },
    },
    {
      id: 'dragonforce_fire',
      category: 'artists',
      icon: '🐉',
      rarity: 'legendary',
      titleEs: 'A Través del Fuego (DragonForce)',
      titleEn: 'Through the Fire (DragonForce)',
      descEs: 'Sobrevive y completa una canción de DragonForce con Rango B o superior.',
      descEn: 'Survive and complete a DragonForce song with Rank B or higher.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 10, true) || !hasMinRank(session, 'B')) return false;
        const { artistHaystack, fullHaystack } = extractSongHaystacks(songMeta);
        return hasPhrase(artistHaystack, 'dragonforce') || hasPhrase(fullHaystack, 'dragonforce');
      },
    },

    // =========================================================================
    // 5. Easter Eggs (Completely Hidden Until Unlocked!)
    // =========================================================================
    {
      id: 'cat_on_keyboard',
      category: 'easter_egg',
      secret: true,
      icon: '🐱',
      rarity: 'epic',
      titleEs: '¿Gato en el teclado?',
      titleEn: 'Cat on the Keyboard?',
      descEs: 'Presionaste más de 8 teclas al mismo tiempo en medio de una canción.',
      descEn: 'Pressed more than 8 keys at once in the middle of a song.',
      check: ({ event }) => event === 'cat_on_keyboard',
    },
    {
      id: 'sudo_superuser',
      category: 'easter_egg',
      secret: true,
      icon: '🐧',
      rarity: 'rare',
      titleEs: 'Permisos de superusuario',
      titleEn: 'Superuser Privileges',
      descEs: 'Escribiste "sudo" o "sudo su" en la barra de búsqueda de canciones.',
      descEn: 'Typed "sudo" or "sudo su" in the song search bar.',
      check: ({ event }) => event === 'sudo_superuser',
    },
    {
      id: 'crossover_epico',
      category: 'easter_egg',
      secret: true,
      icon: '🐉',
      rarity: 'epic',
      titleEs: 'Crossover Épico',
      titleEn: 'Epic Crossover',
      descEs: 'Escribiste "Kashux" o "Kali" en la barra de búsqueda.',
      descEn: 'Typed "Kashux" or "Kali" in the search bar.',
      check: ({ event }) => event === 'crossover_epico',
    },
    {
      id: 'undertale_determination',
      category: 'easter_egg',
      secret: true,
      icon: '❤️',
      rarity: 'epic',
      titleEs: 'Determinación',
      titleEn: 'Determination',
      descEs: 'Intentaste buscar "Undertale" o "Megalovania" en la app.',
      descEn: 'Searched for "Undertale" or "Megalovania" in the app.',
      check: ({ event }) => event === 'undertale_determination',
    },
    {
      id: 'hadouken',
      category: 'easter_egg',
      secret: true,
      icon: '🔥',
      rarity: 'epic',
      titleEs: 'Hadouken!',
      titleEn: 'Hadouken!',
      descEs: 'Ingresaste la secuencia Abajo, Derecha, P rápidamente en el menú principal.',
      descEn: 'Performed Down, Right, P quickly on the main menu.',
      check: ({ event }) => event === 'hadouken',
    },
    {
      id: 'chess_e4',
      category: 'easter_egg',
      secret: true,
      icon: '♟️',
      rarity: 'rare',
      titleEs: 'Apertura Clásica',
      titleEn: 'King’s Pawn Opening',
      descEs: 'Escribiste la jugada de ajedrez "e4" de la nada en la pantalla de inicio.',
      descEn: 'Typed the chess opening "e4" out of nowhere on the home screen.',
      check: ({ event }) => event === 'chess_e4',
    },
    {
      id: 'click_the_circles',
      category: 'easter_egg',
      secret: true,
      icon: '⭕',
      rarity: 'epic',
      titleEs: 'Click the circles!',
      titleEn: 'Click the circles!',
      descEs: 'Hiciste clic repetidamente sobre tu personaje compañero más de 30 veces a toda velocidad.',
      descEn: 'Clicked your musical companion over 30 times as fast as possible.',
      check: ({ event }) => event === 'click_the_circles',
    },
    {
      id: 'g_note_black_parade',
      category: 'easter_egg',
      secret: true,
      icon: '🎹',
      rarity: 'epic',
      titleEs: 'La nota "Sol"',
      titleEn: 'The G Note',
      descEs: 'Escribiste la letra "G" cinco veces seguidas en el buscador y presionaste Enter.',
      descEn: 'Typed "G" five times in a row in the search bar and pressed Enter.',
      check: ({ event }) => event === 'g_note_black_parade',
    },
    {
      id: 'panic_mode_delete',
      category: 'easter_egg',
      secret: true,
      icon: '😱',
      rarity: 'rare',
      titleEs: 'Modo Pánico',
      titleEn: 'Panic Mode',
      descEs: 'Borraste todo el texto del buscador golpeando Backspace a lo loco en lugar de seleccionarlo.',
      descEn: 'Erased the entire search bar by furiously tapping Backspace instead of selecting all.',
      check: ({ event }) => event === 'panic_mode_delete',
    },
    {
      id: 'idle_10m',
      category: 'easter_egg',
      secret: true,
      icon: '👀',
      rarity: 'rare',
      titleEs: '¿Estás ahí?',
      titleEn: 'Are You Still There?',
      descEs: 'Te quedaste inactivo durante 10 minutos en el menú principal.',
      descEn: 'Stayed idle for 10 minutes on the main menu.',
      check: ({ event }) => event === 'idle_10m',
    },
    {
      id: 'idle_20m',
      category: 'easter_egg',
      secret: true,
      icon: '👋',
      rarity: 'rare',
      titleEs: '¿Hola amigo?',
      titleEn: 'Hello Friend?',
      descEs: 'Te quedaste inactivo durante 20 minutos en el menú principal.',
      descEn: 'Stayed idle for 20 minutes on the main menu.',
      check: ({ event }) => event === 'idle_20m',
    },
    {
      id: 'idle_30m',
      category: 'easter_egg',
      secret: true,
      icon: '🤔',
      rarity: 'epic',
      titleEs: '¿Todo bien?',
      titleEn: 'Everything Okay?',
      descEs: 'Te quedaste inactivo durante 30 minutos en el menú principal.',
      descEn: 'Stayed idle for 30 minutes on the main menu.',
      check: ({ event }) => event === 'idle_30m',
    },
    {
      id: 'idle_60m',
      category: 'easter_egg',
      secret: true,
      icon: '🍽️',
      rarity: 'legendary',
      titleEs: 'Provecho',
      titleEn: 'Bon Appétit',
      descEs: 'Te quedaste inactivo durante 60 minutos en el menú principal.',
      descEn: 'Stayed idle for 60 minutes on the main menu.',
      check: ({ event }) => event === 'idle_60m',
    },
    {
      id: 'celebrate_30s',
      category: 'easter_egg',
      secret: true,
      icon: '🎉',
      rarity: 'rare',
      titleEs: 'Siempre hay tiempo para celebrar',
      titleEn: 'Always Time to Celebrate',
      descEs: 'Te quedaste inactivo durante 30 segundos admirando tus resultados tras completar una canción.',
      descEn: 'Stayed idle for 30 seconds on the results screen after completing a song.',
      check: ({ event }) => event === 'celebrate_30s',
    },
    {
      id: 'insistence',
      category: 'easter_egg',
      secret: true,
      icon: '🖱️',
      rarity: 'rare',
      titleEs: 'Insistencia',
      titleEn: 'Impatient Clicker',
      descEs: 'Le diste clic 10 veces seguidas a la pantalla mientras la app estaba cargando.',
      descEn: 'Clicked 10 times in a row while the app was busy loading.',
      check: ({ event }) => event === 'insistence',
    },
    {
      id: 'matrix_disconnect',
      category: 'easter_egg',
      secret: true,
      icon: '🔌',
      rarity: 'epic',
      titleEs: 'Desconexión de la Matrix',
      titleEn: 'Unplugged from the Matrix',
      descEs: 'Perdiste la conexión a internet a mitad de una canción.',
      descEn: 'Went offline right in the middle of a song.',
      check: ({ event }) => event === 'matrix_disconnect',
    },
    {
      id: 'what_are_you_doing',
      category: 'easter_egg',
      secret: true,
      icon: '🤨',
      rarity: 'rare',
      titleEs: '¿Qué estás haciendo?',
      titleEn: 'What Are You Doing?',
      descEs: 'Seleccionaste el mismo texto con el ratón más de 5 veces seguidas sin hacer nada con él.',
      descEn: 'Highlighted the exact same text with your mouse more than 5 times in a row.',
      check: ({ event }) => event === 'what_are_you_doing',
    },
    {
      id: 'irl_ctrl_z',
      category: 'easter_egg',
      secret: true,
      icon: '↩️',
      rarity: 'epic',
      titleEs: 'Ctrl+Z en la vida real',
      titleEn: 'Ctrl+Z in Real Life',
      descEs: 'En el buscador, escribiste una palabra larga, la borraste letra por letra, la volviste a escribir igual y la borraste otra vez.',
      descEn: 'Typed a long word in search, backspaced it letter by letter, retyped it identically, and erased it again.',
      check: ({ event }) => event === 'irl_ctrl_z',
    },
    {
      id: 'rickroll',
      category: 'easter_egg',
      secret: true,
      icon: '🕺',
      rarity: 'legendary',
      titleEs: '¿Me Acaban de Rickrollear?',
      titleEn: 'Never Gonna Type You Up',
      descEs: 'Completaste "Never Gonna Give You Up" de Rick Astley de principio a fin.',
      descEn: 'Completed "Never Gonna Give You Up" by Rick Astley from start to finish.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 8, false)) return false;
        const { artistHaystack, trackHaystack } = extractSongHaystacks(songMeta);
        return (
          hasPhrase(artistHaystack, 'rick astley') &&
          hasPhrase(trackHaystack, 'never gonna give you up')
        );
      },
    },
    {
      id: 'one_miss_pain',
      category: 'easter_egg',
      secret: true,
      icon: '💔',
      rarity: 'epic',
      titleEs: '¡Por UNA Sola Tecla!',
      titleEn: 'Choked on One Key!',
      descEs: 'Terminaste una canción completa habiendo cometido exactamente 1 solo error.',
      descEn: 'Finished a complete song having made literally just 1 single mistake.',
      check: ({ session }) => isValidFullRun(session, 10, true) && session.errorCount === 1,
    },
    {
      id: 'night_owl',
      category: 'easter_egg',
      secret: true,
      icon: '🦉',
      rarity: 'rare',
      titleEs: '¿No Deberías Estar Durmiendo?',
      titleEn: 'Shouldn’t You Be Sleeping?',
      descEs: 'Completaste una canción de madrugada (entre la 1:00 AM y las 4:59 AM).',
      descEn: 'Completed a song in the middle of the night (between 1:00 AM and 4:59 AM).',
      check: ({ session, nowDate }) => {
        if (!session || !session.finishedSong || session.completedCount < 5) return false;
        const d = nowDate instanceof Date ? nowDate : new Date();
        const hr = d.getHours();
        return hr >= 1 && hr <= 4;
      },
    },
    {
      id: 'rage_restart',
      category: 'easter_egg',
      secret: true,
      icon: '🔄',
      rarity: 'rare',
      titleEs: 'Aquí No Pasó Nada',
      titleEn: 'Pretend That Didn’t Happen',
      descEs: 'Reiniciaste la canción 3 veces seguidas en menos de un minuto.',
      descEn: 'Restarted the song 3 times in a row within a single minute.',
      check: ({ event, quickRestartCount }) =>
        Boolean(event === 'quick_restart' && (quickRestartCount || 0) >= 3),
    },
    {
      id: 'ice_fingers',
      category: 'easter_egg',
      secret: true,
      icon: '🧊',
      rarity: 'rare',
      titleEs: 'Cámara Lenta',
      titleEn: 'Slow Motion',
      descEs: 'Completaste una canción entera con la velocidad a 0.5x.',
      descEn: 'Completed a full song with playback speed set to 0.5x.',
      check: ({ session }) =>
        isValidFullRun(session, 8, false) && Number(session.playbackRate) === 0.5,
    },
    {
      id: 'stubborn_line',
      category: 'easter_egg',
      secret: true,
      icon: '🔁',
      rarity: 'rare',
      titleEs: 'Perfeccionista Obsesivo',
      titleEn: 'Obsessive Perfectionist',
      descEs: 'Repetiste manualmente la misma línea 5 veces seguidas.',
      descEn: 'Manually replayed the exact same lyric line 5 times in a row.',
      check: ({ event, session }) =>
        Boolean((event === 'line_replayed' || session) && (session?.maxSameLineReplays || 0) >= 5),
    },
  ];

  function evaluateAchievements(context, alreadyUnlockedMap = {}) {
    const newlyUnlocked = [];
    for (const ach of ACHIEVEMENTS) {
      if (alreadyUnlockedMap[ach.id]) continue;
      try {
        if (ach.check(context)) {
          newlyUnlocked.push(ach);
        }
      } catch {
        // Ignore individual check error
      }
    }
    return newlyUnlocked;
  }

  /**
   * Returns categories and achievements formatted for the UI menu:
   * - The 4 standard categories are always visible.
   * - Easter Eggs category is ONLY visible once >= 1 Easter Egg is unlocked,
   *   and ONLY unlocked Easter Eggs are listed inside it (undiscovered ones remain completely invisible).
   */
  function getMenuView(unlockedMap = {}) {
    const visibleCategories = [];
    let visibleTotal = 0;
    let visibleUnlocked = 0;

    for (const cat of CATEGORIES) {
      const allInCat = ACHIEVEMENTS.filter((a) => a.category === cat.id);
      if (cat.hiddenUntilAnyUnlocked) {
        const unlockedSecrets = allInCat.filter((a) => Boolean(unlockedMap[a.id]));
        if (unlockedSecrets.length > 0) {
          visibleCategories.push({
            ...cat,
            items: unlockedSecrets.map((a) => ({
              ...a,
              unlocked: true,
              unlockedInfo: unlockedMap[a.id],
            })),
            unlockedCount: unlockedSecrets.length,
            totalCount: unlockedSecrets.length,
          });
        }
      } else {
        const mapped = allInCat.map((a) => ({
          ...a,
          unlocked: Boolean(unlockedMap[a.id]),
          unlockedInfo: unlockedMap[a.id] || null,
        }));
        const uCount = mapped.filter((m) => m.unlocked).length;
        visibleTotal += mapped.length;
        visibleUnlocked += uCount;
        visibleCategories.push({
          ...cat,
          items: mapped,
          unlockedCount: uCount,
          totalCount: mapped.length,
        });
      }
    }

    const secretUnlockedCount = ACHIEVEMENTS.filter(
      (a) => a.secret && Boolean(unlockedMap[a.id])
    ).length;

    return {
      categories: visibleCategories,
      visibleUnlocked,
      visibleTotal,
      secretUnlockedCount,
    };
  }

  const exported = {
    CATEGORIES,
    ACHIEVEMENTS,
    NF_HOPE_TRACKS,
    normalizeText,
    hasPhrase,
    extractSongHaystacks,
    isNfHopeAlbumSong,
    isBossSong,
    evaluateAchievements,
    getMenuView,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    global.MusiclyAchievements = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
