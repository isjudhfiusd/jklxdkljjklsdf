/* Live Opening Explorer client (Lichess public API, zero keys, in-memory cache) */
(function (root) {
  'use strict';

  const cache = new Map();

  async function fetchPosition(fen, db = 'lichess') {
    if (!fen) return null;
    const key = `${db}:${fen}`;
    if (cache.has(key)) return cache.get(key);

    const enc = encodeURIComponent(fen);
    const url = db === 'masters'
      ? `https://explorer.lichess.ovh/masters?fen=${enc}&moves=6&topGames=0`
      : `https://explorer.lichess.ovh/lichess?fen=${enc}&variant=standard&speeds=blitz,rapid,classical&ratings=1000,1200,1400,1600,1800,2000&moves=6&topGames=0`;

    const res = await fetch(url);
    if (res.status === 429) {
      throw new Error('Лимит запросов Explorer — подождите пару секунд');
    }
    if (!res.ok) {
      throw new Error(`Explorer недоступен (${res.status})`);
    }
    const data = await res.json();
    const white = data.white || 0;
    const draws = data.draws || 0;
    const black = data.black || 0;
    const total = white + draws + black;

    const moves = (data.moves || []).slice(0, 6).map(m => {
      const mTotal = (m.white || 0) + (m.draws || 0) + (m.black || 0);
      return {
        san: m.san,
        uci: m.uci,
        white: m.white || 0,
        draws: m.draws || 0,
        black: m.black || 0,
        total: mTotal,
        wPct: mTotal ? Math.round(((m.white || 0) / mTotal) * 100) : 0,
        dPct: mTotal ? Math.round(((m.draws || 0) / mTotal) * 100) : 0,
        bPct: mTotal ? Math.round(((m.black || 0) / mTotal) * 100) : 0
      };
    });

    const result = {
      db,
      fen,
      openingName: data.opening?.name || '',
      eco: data.opening?.eco || '',
      total,
      white,
      draws,
      black,
      moves
    };
    cache.set(key, result);
    return result;
  }

  function formatCount(n) {
    if (n >= 1000000) return `${(n / 1000000).toFixed(1)}М`;
    if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}К`;
    return String(n);
  }

  root.OT = root.OT || {};
  root.OT.Explorer = {
    fetchPosition,
    formatCount
  };
})(window);
