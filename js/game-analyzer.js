/* Chess.com & Lichess Public API Game Analyzer against Trainer Repertoire */
(function (root) {
  'use strict';

  const { Engine } = root.OT;

  function cleanUsername(raw) {
    return String(raw || '').trim().replace(/^@/, '').toLowerCase();
  }

  function extractResultForUser(pgnTags, userColor, chessComGame) {
    if (chessComGame) {
      const side = userColor === 'w' ? chessComGame.white : chessComGame.black;
      const r = side?.result || '';
      if (r === 'win') return 'win';
      if (['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'].includes(r)) return 'draw';
      return 'loss';
    }
    const res = pgnTags?.Result || '*';
    if (res === '1/2-1/2') return 'draw';
    if (res === '1-0') return userColor === 'w' ? 'win' : 'loss';
    if (res === '0-1') return userColor === 'b' ? 'win' : 'loss';
    return 'unknown';
  }

  async function fetchChessComGames(rawUsername, maxGames = 25) {
    const user = cleanUsername(rawUsername);
    if (!user || !/^[a-z0-9_-]{2,40}$/i.test(user)) {
      throw new Error('Введите корректный никнейм Chess.com');
    }

    const archRes = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/archives`);
    if (archRes.status === 404) throw new Error(`Игрок «${user}» не найден на Chess.com`);
    if (archRes.status === 429) throw new Error('Лимит запросов Chess.com — подождите несколько секунд и повторите');
    if (!archRes.ok) throw new Error(`Ошибка Chess.com API (${archRes.status})`);

    const archData = await archRes.json();
    const archives = (archData.archives || []).slice().reverse();
    if (archives.length === 0) throw new Error('У этого игрока пока нет сыгранных партий');

    const collected = [];
    for (const url of archives) {
      if (collected.length >= maxGames) break;
      const gRes = await fetch(url);
      if (!gRes.ok) continue;
      const gData = await gRes.json();
      const monthGames = (gData.games || []).slice().reverse();
      for (const g of monthGames) {
        if (collected.length >= maxGames) break;
        if (g.rules !== 'chess' || !g.pgn) continue;
        const whiteUser = (g.white?.username || '').toLowerCase();
        const userColor = whiteUser === user ? 'w' : 'b';
        const opp = userColor === 'w' ? g.black : g.white;
        collected.push({
          id: g.uuid || g.url || `${g.end_time}-${collected.length}`,
          platform: 'chess.com',
          url: g.url || '',
          date: g.end_time ? new Date(g.end_time * 1000) : null,
          timeClass: g.time_class || '',
          userColor,
          result: extractResultForUser(null, userColor, g),
          opponent: opp?.username || 'Соперник',
          opponentRating: opp?.rating || null,
          pgn: g.pgn
        });
      }
    }

    if (collected.length === 0) {
      throw new Error('Не найдено классических шахматных партий (standard chess)');
    }
    return collected;
  }

  async function fetchLichessGames(rawUsername, maxGames = 25) {
    const user = cleanUsername(rawUsername);
    if (!user || !/^[a-z0-9_-]{2,40}$/i.test(user)) {
      throw new Error('Введите корректный никнейм Lichess');
    }

    const url = `https://lichess.org/api/games/user/${encodeURIComponent(user)}?max=${maxGames}&perfType=bullet,blitz,rapid,classical&clocks=false&evals=false&opening=true`;
    const res = await fetch(url, { headers: { Accept: 'application/x-chess-pgn' } });
    if (res.status === 404) throw new Error(`Игрок «${user}» не найден на Lichess`);
    if (res.status === 429) throw new Error('Лимит запросов Lichess — подождите минуту');
    if (!res.ok) throw new Error(`Ошибка Lichess API (${res.status})`);

    const pgnText = await res.text();
    if (!pgnText.trim()) throw new Error('У этого игрока пока нет партий');

    const { chapters } = Engine.parsePGN(pgnText);
    return chapters.map((ch, idx) => {
      const tags = ch.tags || {};
      const wName = (tags.White || '').toLowerCase();
      const userColor = wName === user ? 'w' : 'b';
      const oppName = userColor === 'w' ? (tags.Black || 'Соперник') : (tags.White || 'Соперник');
      const oppRating = userColor === 'w' ? tags.BlackElo : tags.WhiteElo;
      return {
        id: tags.Site || `lichess-${idx}`,
        platform: 'lichess',
        url: tags.Site && tags.Site.startsWith('http') ? tags.Site : '',
        date: tags.UTCDate ? new Date(tags.UTCDate.replace(/\./g, '-')) : null,
        timeClass: tags.Event || '',
        userColor,
        result: extractResultForUser(tags, userColor, null),
        opponent: oppName,
        opponentRating: oppRating ? parseInt(oppRating, 10) : null,
        openingName: tags.Opening || '',
        pgn: Engine.exportChapterToPGN(ch),
        _parsedRoot: ch.root,
        _tags: tags
      };
    });
  }

  function extractMainline(node) {
    const out = [];
    let cur = node;
    while (cur && cur.children && cur.children.length > 0) {
      cur = cur.children[0];
      out.push(cur);
    }
    return out;
  }

  function parseGameMoves(game) {
    try {
      if (game._parsedRoot) {
        return { moves: extractMainline(game._parsedRoot), tags: game._tags || {} };
      }
      const { chapters } = Engine.parsePGN(game.pgn);
      if (!chapters.length) return null;
      return { moves: extractMainline(chapters[0].root), tags: chapters[0].tags || {} };
    } catch {
      return null;
    }
  }

  function matchChapterMoves(chRoot, gameMoves) {
    let node = chRoot;
    let depth = 0;
    while (depth < gameMoves.length) {
      const gm = gameMoves[depth];
      const next = (node.children || []).find(c => c.uci === gm.uci);
      if (!next) break;
      node = next;
      depth++;
    }
    return { node, depth };
  }

  function analyzeGamesAgainstCourses(games, courses) {
    const deviations = [];
    const followed = [];
    const unmatched = [];
    const skipped = [];

    // Flatten candidate chapters (skip pure non-standard FEN puzzles)
    const candidates = [];
    for (const course of courses) {
      if (course.isMistakesAuto) continue;
      for (const ch of course.chapters) {
        if (ch.fen && ch.fen !== Engine.START_FEN) continue;
        candidates.push({ course, ch });
      }
    }

    for (const game of games) {
      const parsed = parseGameMoves(game);
      if (!parsed || parsed.moves.length < 2) {
        skipped.push(game);
        continue;
      }

      const { moves, tags } = parsed;
      const openingName = game.openingName || tags.Opening || tags.ECOUrl?.split('/').pop()?.replace(/-/g, ' ') || tags.ECO || '';

      let best = null;
      for (const item of candidates) {
        if (item.ch.side !== game.userColor) continue;
        const m = matchChapterMoves(item.ch.root, moves);
        if (m.depth >= 2 && (!best || m.depth > best.depth)) {
          best = { ...item, ...m };
        }
      }

      if (!best) {
        unmatched.push({ game, openingName, firstMoves: moves.slice(0, 6).map(x => x.san).join(' ') });
        continue;
      }

      const nextExpected = best.node.children || [];
      if (nextExpected.length === 0) {
        // Reached end of chapter theory cleanly!
        followed.push({ game, course: best.course, chapter: best.ch, depth: best.depth });
        continue;
      }

      const gmAfter = moves[best.depth];
      if (!gmAfter) {
        followed.push({ game, course: best.course, chapter: best.ch, depth: best.depth });
        continue;
      }

      if (gmAfter.turn === game.userColor) {
        // User deviated from theory on their own move!
        deviations.push({
          id: `dev-${game.id}-${best.ch.id}`,
          game,
          course: best.course,
          chapter: best.ch,
          matchedNode: best.node,
          depth: best.depth,
          moveNumber: Math.ceil(gmAfter.ply / 2),
          prefixMoves: moves.slice(0, best.depth).map(x => ({ san: x.san, ply: x.ply, turn: x.turn })),
          userMove: gmAfter,
          expectedMoves: nextExpected,
          openingName
        });
      } else {
        // Opponent left theory first
        followed.push({
          game,
          course: best.course,
          chapter: best.ch,
          depth: best.depth,
          opponentDeviatedAt: Math.ceil(gmAfter.ply / 2),
          opponentMove: gmAfter.san
        });
      }
    }

    // Group deviations by chapter for summary
    const byChapterMap = new Map();
    for (const d of deviations) {
      const k = d.chapter.id;
      if (!byChapterMap.has(k)) {
        byChapterMap.set(k, { chapter: d.chapter, course: d.course, items: [] });
      }
      byChapterMap.get(k).items.push(d);
    }
    const grouped = Array.from(byChapterMap.values()).sort((a, b) => b.items.length - a.items.length);

    return {
      total: games.length,
      analyzed: games.length - skipped.length,
      deviations,
      followed,
      unmatched,
      grouped,
      openingStats: analyzeOpeningStats(games)
    };
  }

  function formatOpeningName(raw, moves) {
    if (raw) {
      return raw
        .replace(/-\d.*$/, '')
        .replace(/-/g, ' ')
        .replace(/\b\w/g, ch => ch.toUpperCase())
        .trim();
    }
    if (moves && moves.length >= 2) {
      return moves.slice(0, 4).map((m, i) => `${i % 2 === 0 ? `${Math.floor(i / 2) + 1}.` : ''}${m.san}`).join(' ');
    }
    return 'Прочие дебюты';
  }

  function analyzeOpeningStats(games) {
    const map = new Map();
    for (const game of games) {
      const parsed = parseGameMoves(game);
      if (!parsed || parsed.moves.length < 2) continue;
      const { moves, tags } = parsed;
      const rawName = game.openingName || tags.Opening || tags.ECOUrl?.split('/').pop() || '';
      const name = formatOpeningName(rawName, moves);
      const shortName = name.split(':')[0].trim() || name;
      const key = `${game.userColor}:${shortName.toLowerCase()}`;

      if (!map.has(key)) {
        map.set(key, {
          key,
          name: shortName,
          side: game.userColor,
          games: 0,
          wins: 0,
          draws: 0,
          losses: 0,
          lines: [],
          sampleUrl: game.url || ''
        });
      }
      const entry = map.get(key);
      entry.games += 1;
      if (game.result === 'win') entry.wins += 1;
      else if (game.result === 'loss') entry.losses += 1;
      else entry.draws += 1;
      // Keep first 10 plies for personal course building
      entry.lines.push(moves.slice(0, 10).map(m => m.san));
    }

    return Array.from(map.values())
      .map(e => ({
        ...e,
        winRate: e.games ? Math.round(((e.wins + e.draws * 0.5) / e.games) * 100) : 0
      }))
      .sort((a, b) => b.games - a.games || b.winRate - a.winRate);
  }

  root.OT = root.OT || {};
  root.OT.GameAnalyzer = {
    fetchChessComGames,
    fetchLichessGames,
    analyzeGamesAgainstCourses,
    analyzeOpeningStats,
    cleanUsername
  };
})(window);
