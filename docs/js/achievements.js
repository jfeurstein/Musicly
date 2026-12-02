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

    return {
      artistHaystack,
      trackHaystack,
      fullHaystack: `${artistHaystack} ${trackHaystack}`,
    };
  }

  function isValidFullRun(session, minLines = 8, requireNormalSpeed = true) {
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
      icon: '🔥',
      rarity: 'common',
      titleEs: 'Entrando en Calor',
      titleEn: 'Warming Up',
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
      id: 'songs_5',
      category: 'progression',
      icon: '🎧',
      rarity: 'common',
      titleEs: 'Calentando Motores',
      titleEn: 'Getting Into Rhythm',
      descEs: 'Completa 5 canciones distintas.',
      descEn: 'Complete 5 different songs.',
      check: ({ profile }) => profile.uniqueSongsCompleted >= 5,
    },
    {
      id: 'songs_15',
      category: 'progression',
      icon: '💿',
      rarity: 'rare',
      titleEs: 'Coleccionista de Ritmos',
      titleEn: 'Rhythm Collector',
      descEs: 'Completa 15 canciones distintas.',
      descEn: 'Complete 15 different songs.',
      check: ({ profile }) => profile.uniqueSongsCompleted >= 15,
    },
    {
      id: 'lines_100',
      category: 'progression',
      icon: '📝',
      rarity: 'common',
      titleEs: 'Cien Versos',
      titleEn: 'One Hundred Verses',
      descEs: 'Completa un total acumulado de 100 líneas escritas.',
      descEn: 'Complete a cumulative total of 100 lyric lines.',
      check: ({ profile }) => profile.totals.linesCompleted >= 100,
    },
    {
      id: 'lines_500',
      category: 'progression',
      icon: '🎹',
      rarity: 'rare',
      titleEs: 'Dedos con Memoria',
      titleEn: 'Muscle Memory',
      descEs: 'Completa un total acumulado de 500 líneas escritas.',
      descEn: 'Complete a cumulative total of 500 lyric lines.',
      check: ({ profile }) => profile.totals.linesCompleted >= 500,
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
      icon: '🎯',
      rarity: 'rare',
      titleEs: 'Domador de Tildes',
      titleEn: 'Accent Tamer',
      descEs: 'Escribe correctamente 30 letras acentuadas o ñ sin equivocarte.',
      descEn: 'Correctly type 30 accented letters or ñ on the first try.',
      check: ({ profile }) => profile.totals.cleanAccentedChars >= 30,
    },
    {
      id: 'streak_3',
      category: 'progression',
      icon: '📅',
      rarity: 'rare',
      titleEs: 'Constancia Musical',
      titleEn: 'Musical Streak',
      descEs: 'Completa canciones durante 3 días seguidos.',
      descEn: 'Complete songs on 3 consecutive days.',
      check: ({ profile }) => profile.streak.best >= 3,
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
      id: 'speed_90',
      category: 'tryhard',
      icon: '🚀',
      rarity: 'epic',
      titleEs: 'Turbo Dedos',
      titleEn: 'Turbo Fingers',
      descEs: 'Termina una canción completa con 90+ WPM y Rango A (93%+) o superior.',
      descEn: 'Finish a full song with 90+ WPM and Rank A (93%+) or higher.',
      check: ({ session }) =>
        isValidFullRun(session, 8, true) && session.wpm >= 90 && hasMinRank(session, 'A'),
    },
    {
      id: 'speed_120',
      category: 'tryhard',
      icon: '⚡',
      rarity: 'legendary',
      titleEs: 'Rompiendo la Barrera',
      titleEn: 'Breaking the Sound Barrier',
      descEs: 'Termina una canción completa con 120+ WPM y Rango A (93%+) o superior.',
      descEn: 'Finish a full song with 120+ WPM and Rank A (93%+) or higher.',
      check: ({ session }) =>
        isValidFullRun(session, 8, true) && session.wpm >= 120 && hasMinRank(session, 'A'),
    },
    {
      id: 'combo_250',
      category: 'tryhard',
      icon: '🔱',
      rarity: 'epic',
      titleEs: 'Trance Absoluto',
      titleEn: 'Absolute Flow',
      descEs: 'Alcanza un combo ininterrumpido de 250 caracteres sin fallos.',
      descEn: 'Reach an unbroken 250-character combo.',
      check: ({ session }) => Boolean(session && session.maxCombo >= 250),
    },
    {
      id: 'iron_marathon',
      category: 'tryhard',
      icon: '🛡️',
      rarity: 'legendary',
      titleEs: 'Maratón de Acero',
      titleEn: 'Iron Marathon',
      descEs: 'Completa una canción de 45+ líneas sin repetir versos, sin pausas y con Rango A+.',
      descEn: 'Complete a 45+ line song with no line replays, zero pauses, and Rank A+.',
      check: ({ session }) =>
        isValidFullRun(session, 45, true) &&
        !session.replayedAnyLine &&
        session.zeroPauses &&
        hasMinRank(session, 'A'),
    },

    // =========================================================================
    // 4. Artistas Específicos (Featured Artists)
    // =========================================================================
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
      id: 'vocaloid_speed',
      category: 'artists',
      icon: '🩵',
      rarity: 'epic',
      titleEs: 'Pulso Vocaloid / J-Pop',
      titleEn: 'Vocaloid / J-Pop Pulse',
      descEs: 'Completa una canción de Hatsune Miku, YOASOBI o Ado con Rango A o superior.',
      descEn: 'Complete a song by Hatsune Miku, YOASOBI, or Ado with Rank A or higher.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 10, true) || !hasMinRank(session, 'A')) return false;
        const { artistHaystack } = extractSongHaystacks(songMeta);
        return hasAnyPhrase(artistHaystack, ['hatsune miku', 'miku', 'yoasobi', 'ado']);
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
    {
      id: 'latam_rap',
      category: 'artists',
      icon: '✒️',
      rarity: 'epic',
      titleEs: 'Pluma Hispana',
      titleEn: 'Hispanic Lyricist',
      descEs: 'Completa una canción de Canserbero, Residente, Calle 13 o WOS con Rango A+.',
      descEn: 'Complete a song by Canserbero, Residente, Calle 13, or WOS with Rank A+.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 10, true) || !hasMinRank(session, 'A')) return false;
        const { artistHaystack } = extractSongHaystacks(songMeta);
        return hasAnyPhrase(artistHaystack, ['canserbero', 'residente', 'calle 13', 'wos']);
      },
    },
    {
      id: 'classic_legends',
      category: 'artists',
      icon: '🎸',
      rarity: 'epic',
      titleEs: 'Clásico Inmortal',
      titleEn: 'Immortal Classic',
      descEs: 'Consigue Rango S+ en una canción de Michael Jackson, The Beatles o Soda Stereo.',
      descEn: 'Get Rank S+ on a song by Michael Jackson, The Beatles, or Soda Stereo.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 10, true) || !hasMinRank(session, 'S_GOLD')) return false;
        const { artistHaystack } = extractSongHaystacks(songMeta);
        return hasAnyPhrase(artistHaystack, [
          'michael jackson',
          'the beatles',
          'beatles',
          'soda stereo',
          'gustavo cerati',
        ]);
      },
    },
    {
      id: 'linkin_park_energy',
      category: 'artists',
      icon: '🔊',
      rarity: 'rare',
      titleEs: 'En el Fin (Linkin Park)',
      titleEn: 'In the End (Linkin Park)',
      descEs: 'Completa una canción de Linkin Park sin que el karaoke se pause ni una vez.',
      descEn: 'Complete a Linkin Park song without a single karaoke pause.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 10, true) || !session.zeroPauses) return false;
        const { artistHaystack, fullHaystack } = extractSongHaystacks(songMeta);
        return hasPhrase(artistHaystack, 'linkin park') || hasPhrase(fullHaystack, 'linkin park');
      },
    },
    {
      id: 'chill_vibes',
      category: 'artists',
      icon: '🌙',
      rarity: 'rare',
      titleEs: 'Melancolía Nocturna',
      titleEn: 'Midnight Melancholy',
      descEs: 'Completa una canción de Joji, Billie Eilish o Radiohead con Rango A o superior.',
      descEn: 'Complete a song by Joji, Billie Eilish, or Radiohead with Rank A or higher.',
      check: ({ session, songMeta }) => {
        if (!isValidFullRun(session, 8, true) || !hasMinRank(session, 'A')) return false;
        const { artistHaystack } = extractSongHaystacks(songMeta);
        return hasAnyPhrase(artistHaystack, ['joji', 'billie eilish', 'radiohead']);
      },
    },

    // =========================================================================
    // 5. Easter Eggs (Completely Hidden Until Unlocked!)
    // =========================================================================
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
    normalizeText,
    hasPhrase,
    extractSongHaystacks,
    evaluateAchievements,
    getMenuView,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    global.MusiclyAchievements = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
