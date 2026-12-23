/* Built-in Alpha-Beta Chess Engine + Lichess Stockfish Cloud Eval client */
(function (root) {
  'use strict';

  const { Engine } = root.OT;

  const PIECE_VALUES = {
    p: 100,
    n: 320,
    b: 330,
    r: 500,
    q: 900,
    k: 20000
  };

  // Classic PeSTO / Simplified Evaluation Piece-Square Tables (from White's perspective, index 0 = a8)
  const PST_P = [
     0,  0,  0,  0,  0,  0,  0,  0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
     5,  5, 10, 27, 27, 10,  5,  5,
     0,  0,  0, 24, 24,  0,  0,  0,
     5, -5,-10,  0,  0,-10, -5,  5,
     5, 10, 10,-22,-22, 10, 10,  5,
     0,  0,  0,  0,  0,  0,  0,  0
  ];
  const PST_N = [
   -50,-40,-30,-30,-30,-30,-40,-50,
   -40,-20,  0,  0,  0,  0,-20,-40,
   -30,  0, 12, 16, 16, 12,  0,-30,
   -30,  5, 16, 22, 22, 16,  5,-30,
   -30,  0, 16, 22, 22, 16,  0,-30,
   -30,  5, 12, 16, 16, 12,  5,-30,
   -40,-20,  0,  5,  5,  0,-20,-40,
   -50,-40,-30,-30,-30,-30,-40,-50
  ];
  const PST_B = [
   -20,-10,-10,-10,-10,-10,-10,-20,
   -10,  0,  0,  0,  0,  0,  0,-10,
   -10,  0,  6, 12, 12,  6,  0,-10,
   -10,  6,  6, 12, 12,  6,  6,-10,
   -10,  0, 12, 12, 12, 12,  0,-10,
   -10, 10, 10, 10, 10, 10, 10,-10,
   -10,  6,  0,  0,  0,  0,  6,-10,
   -20,-10,-10,-10,-10,-10,-10,-20
  ];
  const PST_R = [
     0,  0,  0,  0,  0,  0,  0,  0,
     5, 10, 10, 10, 10, 10, 10,  5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
     0,  0,  2,  6,  6,  2,  0,  0
  ];
  const PST_Q = [
   -20,-10,-10, -5, -5,-10,-10,-20,
   -10,  0,  0,  0,  0,  0,  0,-10,
   -10,  0,  5,  5,  5,  5,  0,-10,
    -5,  0,  5,  5,  5,  5,  0, -5,
     0,  0,  5,  5,  5,  5,  0, -5,
   -10,  5,  5,  5,  5,  5,  0,-10,
   -10,  0,  5,  0,  0,  0,  0,-10,
   -20,-10,-10, -5, -5,-10,-10,-20
  ];
  const PST_K_MG = [
   -30,-40,-40,-50,-50,-40,-40,-30,
   -30,-40,-40,-50,-50,-40,-40,-30,
   -30,-40,-40,-50,-50,-40,-40,-30,
   -30,-40,-40,-50,-50,-40,-40,-30,
   -20,-30,-30,-40,-40,-30,-30,-20,
   -10,-20,-20,-20,-20,-20,-20,-10,
    20, 20,  0,  0,  0,  0, 20, 20,
    20, 32, 10,  0,  0, 10, 32, 20
  ];
  const PST_K_EG = [
   -50,-40,-30,-20,-20,-30,-40,-50,
   -30,-20,-10,  0,  0,-10,-20,-30,
   -30,-10, 20, 30, 30, 20,-10,-30,
   -30,-10, 30, 40, 40, 30,-10,-30,
   -30,-10, 30, 40, 40, 30,-10,-30,
   -30,-10, 20, 30, 30, 20,-10,-30,
   -30,-30,  0,  0,  0,  0,-30,-30,
   -50,-30,-30,-30,-30,-30,-30,-50
  ];

  const PSTS = { p: PST_P, n: PST_N, b: PST_B, r: PST_R, q: PST_Q };
  const cloudCache = new Map();

  function evaluate(s) {
    const b = s.board;
    let score = 0;
    let nonPawnMat = 0;
    let wBishops = 0, bBishops = 0;

    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (!p) continue;
      const t = p.toLowerCase();
      if (t !== 'p' && t !== 'k') nonPawnMat += PIECE_VALUES[t];
      if (p === 'B') wBishops++;
      if (p === 'b') bBishops++;
    }
    const isEndgame = nonPawnMat <= 2600;

    for (let i = 0; i < 64; i++) {
      const p = b[i];
      if (!p) continue;
      const isWhite = p === p.toUpperCase();
      const t = p.toLowerCase();
      const idx = isWhite ? i : ((7 - Math.floor(i / 8)) * 8 + (i % 8));
      let val = PIECE_VALUES[t];
      if (t === 'k') {
        val += (isEndgame ? PST_K_EG : PST_K_MG)[idx];
      } else {
        val += PSTS[t][idx];
      }
      score += isWhite ? val : -val;
    }
    if (wBishops >= 2) score += 30;
    if (bBishops >= 2) score -= 30;
    return score;
  }

  function mvvLvaScore(s, m) {
    let sc = 0;
    if (m.capture) {
      const victim = s.board[m.to] || 'p';
      const attacker = s.board[m.from] || 'p';
      sc += 10000 + (PIECE_VALUES[victim.toLowerCase()] || 100) * 10 - (PIECE_VALUES[attacker.toLowerCase()] || 100);
    }
    if (m.promotion) sc += 9000 + (PIECE_VALUES[m.promotion] || 0);
    if (m.castle) sc += 400;
    return sc;
  }

  function orderMoves(s, moves, hashBestUci) {
    return moves.sort((a, b) => {
      if (hashBestUci) {
        const aBest = Engine.moveToUCI(a) === hashBestUci ? 1 : 0;
        const bBest = Engine.moveToUCI(b) === hashBestUci ? 1 : 0;
        if (aBest !== bBest) return bBest - aBest;
      }
      return mvvLvaScore(s, b) - mvvLvaScore(s, a);
    });
  }

  function quickApply(s, m) {
    const b = s.board.slice();
    const p = b[m.from];
    const isWhite = p === p.toUpperCase();
    b[m.from] = null;
    if (m.ep) b[m.to + (isWhite ? 8 : -8)] = null;
    b[m.to] = m.promotion ? (isWhite ? m.promotion.toUpperCase() : m.promotion) : p;
    if (m.castle === 'K') { b[63] = null; b[61] = 'R'; }
    else if (m.castle === 'Q') { b[56] = null; b[59] = 'R'; }
    else if (m.castle === 'k') { b[7] = null; b[5] = 'r'; }
    else if (m.castle === 'q') { b[0] = null; b[3] = 'r'; }

    let c = s.castling;
    if (c) {
      if (p === 'K') c = c.replace(/[KQ]/g, '');
      if (p === 'k') c = c.replace(/[kq]/g, '');
      if (m.from === 63 || m.to === 63) c = c.replace('K', '');
      if (m.from === 56 || m.to === 56) c = c.replace('Q', '');
      if (m.from === 7 || m.to === 7) c = c.replace('k', '');
      if (m.from === 0 || m.to === 0) c = c.replace('q', '');
    }
    const ep = (p.toLowerCase() === 'p' && Math.abs(m.to - m.from) === 16) ? (m.from + m.to) / 2 : null;
    return {
      board: b,
      turn: isWhite ? 'b' : 'w',
      castling: c,
      ep,
      halfmove: (p.toLowerCase() === 'p' || m.capture) ? 0 : s.halfmove + 1,
      fullmove: isWhite ? s.fullmove : s.fullmove + 1
    };
  }

  function quiescence(s, alpha, beta, qDepth, deadline) {
    const stand = s.turn === 'w' ? evaluate(s) : -evaluate(s);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    if (qDepth <= 0 || Date.now() > deadline) return stand;

    const caps = Engine.generateLegalMoves(s).filter(m => m.capture || m.promotion);
    orderMoves(s, caps, null);
    for (const m of caps) {
      const ns = quickApply(s, m);
      const score = -quiescence(ns, -beta, -alpha, qDepth - 1, deadline);
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  function searchLocal(state, opts = {}) {
    const level = opts.level || 1600;
    const maxDepth = opts.depth || (level <= 800 ? 1 : level <= 1200 ? 2 : 3);
    const maxMs = opts.maxMs || (level <= 1200 ? 350 : 650);
    const deadline = Date.now() + maxMs;
    const legal = Engine.generateLegalMoves(state);
    if (legal.length === 0) {
      const inCheck = Engine.isInCheck(state, state.turn);
      return { bestMove: null, san: null, scoreCp: inCheck ? (state.turn === 'w' ? -30000 : 30000) : 0, mate: inCheck ? 0 : null, depth: 0, source: 'local' };
    }
    if (legal.length === 1 && !opts.wantEval) {
      const m = legal[0];
      return { bestMove: m, san: Engine.moveToSAN(state, m, legal), scoreCp: 0, mate: null, depth: 1, source: 'local' };
    }

    const negamax = (s, depth, alpha, beta, ply) => {
      if (Date.now() > deadline) return s.turn === 'w' ? evaluate(s) : -evaluate(s);
      const moves = Engine.generateLegalMoves(s);
      if (moves.length === 0) {
        return Engine.isInCheck(s, s.turn) ? (-29000 + ply) : 0;
      }
      if (depth === 0) {
        return level <= 800 ? (s.turn === 'w' ? evaluate(s) : -evaluate(s)) : quiescence(s, alpha, beta, 2, deadline);
      }
      orderMoves(s, moves, null);
      let best = -Infinity;
      for (const m of moves) {
        const ns = quickApply(s, m);
        const val = -negamax(ns, depth - 1, -beta, -alpha, ply + 1);
        if (val > best) best = val;
        if (val > alpha) alpha = val;
        if (alpha >= beta) break;
      }
      return best;
    };

    const scored = [];
    let bestMoveSoFar = null;

    // Iterative deepening up to maxDepth
    for (let d = 1; d <= maxDepth; d++) {
      if (d > 1 && Date.now() > deadline) break;
      const ordered = orderMoves(state, legal.slice(), bestMoveSoFar ? Engine.moveToUCI(bestMoveSoFar) : null);
      const round = [];
      let alpha = -Infinity;
      const beta = Infinity;
      let aborted = false;

      for (const m of ordered) {
        if (d > 1 && Date.now() > deadline) { aborted = true; break; }
        const ns = quickApply(state, m);
        const val = -negamax(ns, d - 1, -beta, -alpha, 1);
        round.push({ move: m, score: val });
        if (val > alpha) alpha = val;
      }
      if (!aborted && round.length === ordered.length) {
        round.sort((a, b) => b.score - a.score);
        scored.length = 0;
        scored.push(...round);
        bestMoveSoFar = round[0].move;
      }
    }

    if (scored.length === 0) {
      const m = legal[0];
      return { bestMove: m, san: Engine.moveToSAN(state, m, legal), scoreCp: 0, mate: null, depth: 0, source: 'local' };
    }

    // Apply human-like randomness for lower bot levels (NOT when evaluating for Eval Bar!)
    let picked = scored[0];
    if (!opts.wantEval && level <= 1200 && scored.length > 1) {
      const topScore = scored[0].score;
      const maxDrop = level <= 800 ? 220 : 85;
      const pool = scored.slice(0, level <= 800 ? 6 : 3).filter(x => topScore - x.score <= maxDrop);
      if (pool.length > 1) {
        picked = pool[Math.floor(Math.random() * pool.length)];
      }
    }

    // Convert score to White's perspective (+ = White better, - = Black better)
    const whiteScore = state.turn === 'w' ? picked.score : -picked.score;
    let mate = null;
    if (Math.abs(whiteScore) > 25000) {
      const plies = 29000 - Math.abs(whiteScore);
      const movesToMate = Math.max(1, Math.ceil(plies / 2));
      mate = whiteScore > 0 ? movesToMate : -movesToMate;
    }

    return {
      bestMove: picked.move,
      uci: Engine.moveToUCI(picked.move),
      from: Engine.indexToSq(picked.move.from),
      to: Engine.indexToSq(picked.move.to),
      san: Engine.moveToSAN(state, picked.move, legal),
      scoreCp: whiteScore,
      mate,
      depth: maxDepth,
      source: 'local'
    };
  }

  async function fetchCloudEval(fen) {
    if (cloudCache.has(fen)) return cloudCache.get(fen);
    try {
      const res = await fetch(`https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=1`);
      if (!res.ok) return null;
      const data = await res.json();
      const pv = data.pvs && data.pvs[0];
      if (!pv || !pv.moves) return null;
      const firstUci = pv.moves.split(' ')[0];
      const state = Engine.loadFEN(fen);
      const legal = Engine.generateLegalMoves(state);
      const mv = legal.find(m => Engine.moveToUCI(m) === firstUci);
      if (!mv) return null;
      const out = {
        bestMove: mv,
        uci: firstUci,
        from: Engine.indexToSq(mv.from),
        to: Engine.indexToSq(mv.to),
        san: Engine.moveToSAN(state, mv, legal),
        scoreCp: typeof pv.cp === 'number' ? pv.cp : (pv.mate > 0 ? 29000 : -29000),
        mate: typeof pv.mate === 'number' ? pv.mate : null,
        depth: data.depth || 20,
        source: 'cloud'
      };
      cloudCache.set(fen, out);
      return out;
    } catch {
      return null;
    }
  }

  function formatEval(scoreCp, mate) {
    if (mate !== null && mate !== undefined) {
      if (mate === 0) return '#';
      return `${mate > 0 ? '+' : '-'}M${Math.abs(mate)}`;
    }
    const pawns = (scoreCp || 0) / 100;
    const abs = Math.abs(pawns).toFixed(1);
    if (Math.abs(pawns) < 0.05) return '0.0';
    return `${pawns > 0 ? '+' : '−'}${abs}`;
  }

  function evalToWhitePct(scoreCp, mate) {
    if (mate !== null && mate !== undefined) {
      return mate > 0 ? 98 : 2;
    }
    // Smooth logistic mapping similar to Lichess
    const cp = Math.max(-1500, Math.min(1500, scoreCp || 0));
    const pct = 50 + 50 * (2 / (1 + Math.exp(-0.0038 * cp)) - 1);
    return Math.max(4, Math.min(96, Math.round(pct)));
  }

  root.OT = root.OT || {};
  root.OT.Bot = {
    searchLocal,
    fetchCloudEval,
    formatEval,
    evalToWhitePct
  };
})(window);
