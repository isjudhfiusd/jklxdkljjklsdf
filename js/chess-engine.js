/* Complete Chess Rules Engine, SAN Parser/Formatter, FEN & PGN Study Parser */
(function (root) {
  'use strict';

  const FILES = 'abcdefgh';
  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  const NAG_MAP = {
    1: '!',
    2: '?',
    3: '!!',
    4: '??',
    5: '!?',
    6: '?!',
    10: '=',
    14: '⩲',
    15: '⩱',
    16: '±',
    17: '∓',
    18: '+-',
    19: '-+'
  };

  function sqToIndex(sq) {
    if (!sq || sq.length !== 2) return -1;
    const f = FILES.indexOf(sq[0]);
    const r = 8 - parseInt(sq[1], 10);
    if (f < 0 || f > 7 || isNaN(r) || r < 0 || r > 7) return -1;
    return r * 8 + f;
  }

  function indexToSq(idx) {
    if (idx < 0 || idx > 63) return '';
    return FILES[idx % 8] + (8 - Math.floor(idx / 8));
  }

  function pieceColor(p) {
    if (!p) return null;
    return p === p.toUpperCase() ? 'w' : 'b';
  }

  function pieceType(p) {
    if (!p) return null;
    return p.toLowerCase();
  }

  function oppColor(c) {
    return c === 'w' ? 'b' : 'w';
  }

  function cloneState(s) {
    return {
      board: s.board.slice(),
      turn: s.turn,
      castling: s.castling,
      ep: s.ep,
      halfmove: s.halfmove,
      fullmove: s.fullmove
    };
  }

  function loadFEN(fen) {
    const parts = (fen || START_FEN).trim().split(/\s+/);
    const rows = parts[0].split('/');
    if (rows.length !== 8) throw new Error('Некорректный FEN: ожидается 8 горизонталей');
    const board = new Array(64).fill(null);
    for (let r = 0; r < 8; r++) {
      let f = 0;
      for (let i = 0; i < rows[r].length; i++) {
        const ch = rows[r][i];
        if (ch >= '1' && ch <= '8') {
          f += parseInt(ch, 10);
        } else if ('pnbrqkPNBRQK'.includes(ch)) {
          if (f > 7) throw new Error('Некорректный FEN: выход за пределы доски');
          board[r * 8 + f] = ch;
          f++;
        } else {
          throw new Error('Некорректный символ в FEN: ' + ch);
        }
      }
      if (f !== 8) throw new Error('Некорректный FEN: неверная длина горизонтали');
    }
    const turn = parts[1] === 'b' ? 'b' : 'w';
    const castling = parts[2] && parts[2] !== '-' ? parts[2] : '';
    const ep = parts[3] && parts[3] !== '-' ? sqToIndex(parts[3]) : null;
    const halfmove = parseInt(parts[4] || '0', 10) || 0;
    const fullmove = parseInt(parts[5] || '1', 10) || 1;
    return { board, turn, castling, ep: ep === -1 ? null : ep, halfmove, fullmove };
  }

  function toFEN(s) {
    const rows = [];
    for (let r = 0; r < 8; r++) {
      let empty = 0;
      let row = '';
      for (let f = 0; f < 8; f++) {
        const p = s.board[r * 8 + f];
        if (!p) {
          empty++;
        } else {
          if (empty) { row += empty; empty = 0; }
          row += p;
        }
      }
      if (empty) row += empty;
      rows.push(row);
    }
    return [
      rows.join('/'),
      s.turn,
      s.castling || '-',
      s.ep !== null && s.ep !== undefined ? indexToSq(s.ep) : '-',
      s.halfmove,
      s.fullmove
    ].join(' ');
  }

  function findKing(s, color) {
    const k = color === 'w' ? 'K' : 'k';
    return s.board.indexOf(k);
  }

  function isSquareAttacked(s, sq, byColor) {
    const b = s.board;
    const r = Math.floor(sq / 8);
    const f = sq % 8;

    // Pawns
    if (byColor === 'w') {
      if (r < 7) {
        if (f > 0 && b[(r + 1) * 8 + (f - 1)] === 'P') return true;
        if (f < 7 && b[(r + 1) * 8 + (f + 1)] === 'P') return true;
      }
    } else {
      if (r > 0) {
        if (f > 0 && b[(r - 1) * 8 + (f - 1)] === 'p') return true;
        if (f < 7 && b[(r - 1) * 8 + (f + 1)] === 'p') return true;
      }
    }

    // Knights
    const knight = byColor === 'w' ? 'N' : 'n';
    const kMoves = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
    for (const [dr, df] of kMoves) {
      const nr = r + dr, nf = f + df;
      if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8 && b[nr * 8 + nf] === knight) return true;
    }

    // King
    const king = byColor === 'w' ? 'K' : 'k';
    for (let dr = -1; dr <= 1; dr++) {
      for (let df = -1; df <= 1; df++) {
        if (!dr && !df) continue;
        const nr = r + dr, nf = f + df;
        if (nr >= 0 && nr < 8 && nf >= 0 && nf < 8 && b[nr * 8 + nf] === king) return true;
      }
    }

    // Bishops / Queens
    const bishop = byColor === 'w' ? 'B' : 'b';
    const queen = byColor === 'w' ? 'Q' : 'q';
    const diagDirs = [[-1,-1],[-1,1],[1,-1],[1,1]];
    for (const [dr, df] of diagDirs) {
      let nr = r + dr, nf = f + df;
      while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
        const p = b[nr * 8 + nf];
        if (p) {
          if (p === bishop || p === queen) return true;
          break;
        }
        nr += dr; nf += df;
      }
    }

    // Rooks / Queens
    const rook = byColor === 'w' ? 'R' : 'r';
    const orthoDirs = [[-1,0],[1,0],[0,-1],[0,1]];
    for (const [dr, df] of orthoDirs) {
      let nr = r + dr, nf = f + df;
      while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
        const p = b[nr * 8 + nf];
        if (p) {
          if (p === rook || p === queen) return true;
          break;
        }
        nr += dr; nf += df;
      }
    }

    return false;
  }

  function isInCheck(s, color) {
    const kSq = findKing(s, color || s.turn);
    if (kSq === -1) return false;
    return isSquareAttacked(s, kSq, oppColor(color || s.turn));
  }

  function applyMoveUnchecked(s, m) {
    const ns = cloneState(s);
    const b = ns.board;
    const p = b[m.from];
    const type = pieceType(p);
    const color = pieceColor(p);
    const captured = m.ep ? b[m.to + (color === 'w' ? 8 : -8)] : b[m.to];

    b[m.from] = null;
    if (m.ep) {
      b[m.to + (color === 'w' ? 8 : -8)] = null;
    }
    b[m.to] = m.promotion ? (color === 'w' ? m.promotion.toUpperCase() : m.promotion.toLowerCase()) : p;

    // Castling rook move
    if (m.castle === 'K') {
      b[63] = null; b[61] = 'R';
    } else if (m.castle === 'Q') {
      b[56] = null; b[59] = 'R';
    } else if (m.castle === 'k') {
      b[7] = null; b[5] = 'r';
    } else if (m.castle === 'q') {
      b[0] = null; b[3] = 'r';
    }

    // Update castling rights
    let c = ns.castling;
    if (c) {
      if (p === 'K') c = c.replace(/[KQ]/g, '');
      if (p === 'k') c = c.replace(/[kq]/g, '');
      if (m.from === 63 || m.to === 63) c = c.replace('K', '');
      if (m.from === 56 || m.to === 56) c = c.replace('Q', '');
      if (m.from === 7 || m.to === 7) c = c.replace('k', '');
      if (m.from === 0 || m.to === 0) c = c.replace('q', '');
      ns.castling = c;
    }

    // En passant target
    ns.ep = null;
    if (type === 'p' && Math.abs(m.to - m.from) === 16) {
      ns.ep = (m.from + m.to) / 2;
    }

    ns.halfmove = (type === 'p' || captured) ? 0 : s.halfmove + 1;
    if (color === 'b') ns.fullmove = s.fullmove + 1;
    ns.turn = oppColor(color);
    return ns;
  }

  function generatePseudoMoves(s, onlyFrom) {
    const moves = [];
    const b = s.board;
    const color = s.turn;
    const start = onlyFrom !== undefined && onlyFrom !== null ? onlyFrom : 0;
    const end = onlyFrom !== undefined && onlyFrom !== null ? onlyFrom + 1 : 64;

    const addPawnMove = (from, to, isCapture, isEp) => {
      const tr = Math.floor(to / 8);
      if (tr === 0 || tr === 7) {
        for (const promo of ['q', 'r', 'b', 'n']) {
          moves.push({ from, to, promotion: promo, capture: isCapture, ep: false });
        }
      } else {
        moves.push({ from, to, capture: isCapture, ep: !!isEp });
      }
    };

    for (let i = start; i < end; i++) {
      const p = b[i];
      if (!p || pieceColor(p) !== color) continue;
      const t = pieceType(p);
      const r = Math.floor(i / 8);
      const f = i % 8;

      if (t === 'p') {
        const dir = color === 'w' ? -1 : 1;
        const startRank = color === 'w' ? 6 : 1;
        const oneR = r + dir;
        if (oneR >= 0 && oneR < 8) {
          const one = oneR * 8 + f;
          if (!b[one]) {
            addPawnMove(i, one, false, false);
            if (r === startRank) {
              const two = (r + 2 * dir) * 8 + f;
              if (!b[two]) moves.push({ from: i, to: two, capture: false, ep: false });
            }
          }
          for (const df of [-1, 1]) {
            const nf = f + df;
            if (nf < 0 || nf > 7) continue;
            const capSq = oneR * 8 + nf;
            const target = b[capSq];
            if (target && pieceColor(target) !== color) {
              addPawnMove(i, capSq, true, false);
            } else if (s.ep === capSq) {
              addPawnMove(i, capSq, true, true);
            }
          }
        }
      } else if (t === 'n') {
        const dirs = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
        for (const [dr, df] of dirs) {
          const nr = r + dr, nf = f + df;
          if (nr < 0 || nr > 7 || nf < 0 || nf > 7) continue;
          const to = nr * 8 + nf;
          if (!b[to] || pieceColor(b[to]) !== color) {
            moves.push({ from: i, to, capture: !!b[to] });
          }
        }
      } else if (t === 'b' || t === 'r' || t === 'q') {
        const dirs = [];
        if (t === 'b' || t === 'q') dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
        if (t === 'r' || t === 'q') dirs.push([-1,0],[1,0],[0,-1],[0,1]);
        for (const [dr, df] of dirs) {
          let nr = r + dr, nf = f + df;
          while (nr >= 0 && nr < 8 && nf >= 0 && nf < 8) {
            const to = nr * 8 + nf;
            if (!b[to]) {
              moves.push({ from: i, to, capture: false });
            } else {
              if (pieceColor(b[to]) !== color) moves.push({ from: i, to, capture: true });
              break;
            }
            nr += dr; nf += df;
          }
        }
      } else if (t === 'k') {
        for (let dr = -1; dr <= 1; dr++) {
          for (let df = -1; df <= 1; df++) {
            if (!dr && !df) continue;
            const nr = r + dr, nf = f + df;
            if (nr < 0 || nr > 7 || nf < 0 || nf > 7) continue;
            const to = nr * 8 + nf;
            if (!b[to] || pieceColor(b[to]) !== color) {
              moves.push({ from: i, to, capture: !!b[to] });
            }
          }
        }
        // Castling
        const opp = oppColor(color);
        if (color === 'w' && i === 60 && !isSquareAttacked(s, 60, opp)) {
          if (s.castling.includes('K') && b[63] === 'R' && !b[61] && !b[62] &&
              !isSquareAttacked(s, 61, opp) && !isSquareAttacked(s, 62, opp)) {
            moves.push({ from: 60, to: 62, castle: 'K', capture: false });
          }
          if (s.castling.includes('Q') && b[56] === 'R' && !b[59] && !b[58] && !b[57] &&
              !isSquareAttacked(s, 59, opp) && !isSquareAttacked(s, 58, opp)) {
            moves.push({ from: 60, to: 58, castle: 'Q', capture: false });
          }
        } else if (color === 'b' && i === 4 && !isSquareAttacked(s, 4, opp)) {
          if (s.castling.includes('k') && b[7] === 'r' && !b[5] && !b[6] &&
              !isSquareAttacked(s, 5, opp) && !isSquareAttacked(s, 6, opp)) {
            moves.push({ from: 4, to: 6, castle: 'k', capture: false });
          }
          if (s.castling.includes('q') && b[0] === 'r' && !b[3] && !b[2] && !b[1] &&
              !isSquareAttacked(s, 3, opp) && !isSquareAttacked(s, 2, opp)) {
            moves.push({ from: 4, to: 2, castle: 'q', capture: false });
          }
        }
      }
    }
    return moves;
  }

  function generateLegalMoves(s, onlyFrom) {
    const pseudo = generatePseudoMoves(s, onlyFrom);
    const color = s.turn;
    const legal = [];
    for (const m of pseudo) {
      const ns = applyMoveUnchecked(s, m);
      if (!isInCheck(ns, color)) {
        legal.push(m);
      }
    }
    return legal;
  }

  function moveToUCI(m) {
    return indexToSq(m.from) + indexToSq(m.to) + (m.promotion || '');
  }

  function moveToSAN(s, m, cachedLegal) {
    const legal = cachedLegal || generateLegalMoves(s);
    const piece = s.board[m.from];
    const type = pieceType(piece);
    let san = '';

    if (m.castle === 'K' || m.castle === 'k') {
      san = 'O-O';
    } else if (m.castle === 'Q' || m.castle === 'q') {
      san = 'O-O-O';
    } else if (type === 'p') {
      if (m.capture) san += FILES[m.from % 8] + 'x';
      san += indexToSq(m.to);
      if (m.promotion) san += '=' + m.promotion.toUpperCase();
    } else {
      san += type.toUpperCase();
      // Disambiguation
      const others = legal.filter(o =>
        o.from !== m.from && o.to === m.to && pieceType(s.board[o.from]) === type
      );
      if (others.length > 0) {
        const sameFile = others.some(o => (o.from % 8) === (m.from % 8));
        const sameRank = others.some(o => Math.floor(o.from / 8) === Math.floor(m.from / 8));
        if (!sameFile) {
          san += FILES[m.from % 8];
        } else if (!sameRank) {
          san += (8 - Math.floor(m.from / 8));
        } else {
          san += indexToSq(m.from);
        }
      }
      if (m.capture) san += 'x';
      san += indexToSq(m.to);
    }

    const ns = applyMoveUnchecked(s, m);
    if (isInCheck(ns, ns.turn)) {
      const nextLegal = generateLegalMoves(ns);
      san += nextLegal.length === 0 ? '#' : '+';
    }
    return san;
  }

  function parseSAN(s, rawSan) {
    if (!rawSan) return null;
    const clean = rawSan
      .trim()
      .replace(/[+#!?]+$/g, '')
      .replace(/0/g, 'O')
      .replace(/e\.p\./i, '');
    const legal = generateLegalMoves(s);

    // Exact castling
    if (clean === 'O-O') {
      return legal.find(m => m.castle === 'K' || m.castle === 'k') || null;
    }
    if (clean === 'O-O-O') {
      return legal.find(m => m.castle === 'Q' || m.castle === 'q') || null;
    }

    // Regex parse standard SAN (case-sensitive so "bxc6" is pawn capture, "Bxc6" is bishop capture!)
    const match = clean.match(/^([NBRQK])?([a-h])?([1-8])?x?([a-h][1-8])(?:=?([NBRQnbrq]))?$/);
    if (!match) {
      // Fallback: match against generated SAN
      return legal.find(m => moveToSAN(s, m, legal).replace(/[+#]+$/, '') === clean) || null;
    }
    const pieceLetter = (match[1] || 'P').toLowerCase();
    const disFile = match[2] ? FILES.indexOf(match[2].toLowerCase()) : -1;
    const disRank = match[3] ? 8 - parseInt(match[3], 10) : -1;
    const toIdx = sqToIndex(match[4].toLowerCase());
    const promo = match[5] ? match[5].toLowerCase() : undefined;

    const candidates = legal.filter(m => {
      if (m.to !== toIdx) return false;
      if (pieceType(s.board[m.from]) !== pieceLetter) return false;
      if (disFile !== -1 && (m.from % 8) !== disFile) return false;
      if (disRank !== -1 && Math.floor(m.from / 8) !== disRank) return false;
      if (promo && m.promotion !== promo) return false;
      if (!promo && m.promotion) return false;
      return true;
    });
    return candidates.length === 1 ? candidates[0] : (candidates[0] || null);
  }

  function applyMove(s, m) {
    const legal = generateLegalMoves(s);
    const san = moveToSAN(s, m, legal);
    const ns = applyMoveUnchecked(s, m);
    const inCheck = isInCheck(ns, ns.turn);
    const nextLegal = generateLegalMoves(ns);
    return {
      state: ns,
      san,
      uci: moveToUCI(m),
      from: indexToSq(m.from),
      to: indexToSq(m.to),
      promotion: m.promotion || null,
      capture: !!m.capture,
      castle: m.castle || null,
      check: inCheck,
      checkmate: inCheck && nextLegal.length === 0,
      stalemate: !inCheck && nextLegal.length === 0
    };
  }

  /* ---- Visual Annotations Parser ([%cal ...] / [%csl ...]) ---- */
  function extractAnnotations(comment) {
    const arrows = [];
    const circles = [];
    if (!comment) return { text: '', arrows, circles };

    const calRe = /\[%cal\s+([^\]]+)\]/gi;
    let m;
    while ((m = calRe.exec(comment)) !== null) {
      m[1].split(',').forEach(item => {
        const t = item.trim();
        if (t.length === 5) {
          arrows.push({ color: t[0].toUpperCase(), from: t.slice(1, 3).toLowerCase(), to: t.slice(3, 5).toLowerCase() });
        }
      });
    }

    const cslRe = /\[%csl\s+([^\]]+)\]/gi;
    while ((m = cslRe.exec(comment)) !== null) {
      m[1].split(',').forEach(item => {
        const t = item.trim();
        if (t.length === 3) {
          circles.push({ color: t[0].toUpperCase(), sq: t.slice(1, 3).toLowerCase() });
        }
      });
    }

    const text = comment
      .replace(/\[%[^\]]+\]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return { text, arrows, circles };
  }

  /* ---- PGN Tokenizer & Tree Parser (Multi-Chapter / Lichess Study ready) ---- */
  function tokenizePGN(movetext) {
    const tokens = [];
    let i = 0;
    const len = movetext.length;
    while (i < len) {
      const ch = movetext[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (ch === '{') {
        let j = i + 1;
        while (j < len && movetext[j] !== '}') j++;
        tokens.push({ type: 'comment', value: movetext.slice(i + 1, j) });
        i = j + 1;
      } else if (ch === ';') {
        let j = i + 1;
        while (j < len && movetext[j] !== '\n') j++;
        tokens.push({ type: 'comment', value: movetext.slice(i + 1, j) });
        i = j + 1;
      } else if (ch === '(') {
        tokens.push({ type: 'lpar' });
        i++;
      } else if (ch === ')') {
        tokens.push({ type: 'rpar' });
        i++;
      } else if (ch === '$') {
        let j = i + 1;
        while (j < len && /\d/.test(movetext[j])) j++;
        tokens.push({ type: 'nag', value: parseInt(movetext.slice(i + 1, j), 10) });
        i = j;
      } else {
        let j = i;
        while (j < len && !/[\s(){};]/.test(movetext[j])) j++;
        const word = movetext.slice(i, j);
        i = j;
        if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(word)) {
          tokens.push({ type: 'result', value: word });
        } else if (/^\d+\.+$/.test(word)) {
          // Move number like 1. or 1...
          continue;
        } else {
          // Handle glued move number like 1.e4 or 1...e5
          const stripped = word.replace(/^\d+\.+/, '');
          if (stripped) tokens.push({ type: 'san', value: stripped });
        }
      }
    }
    return tokens;
  }

  function parsePGNSingle(rawGame, idx) {
    const tags = {};
    const tagRe = /^\[([A-Za-z0-9_]+)\s+"((?:\\.|[^"\\])*)"\]\s*$/gm;
    let lastTagEnd = 0;
    let m;
    while ((m = tagRe.exec(rawGame)) !== null) {
      tags[m[1]] = m[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      lastTagEnd = tagRe.lastIndex;
    }
    const movetext = rawGame.slice(lastTagEnd).trim();
    const startFen = tags.FEN || START_FEN;
    const rootState = loadFEN(startFen);
    const rootNode = {
      id: 'root',
      san: null,
      uci: null,
      fen: toFEN(rootState),
      comment: '',
      arrows: [],
      circles: [],
      nag: '',
      children: []
    };

    const tokens = tokenizePGN(movetext);
    let pos = 0;

    function parseSequence(parentNode, parentState) {
      let currentNode = parentNode;
      let currentState = parentState;
      let prevNode = parentNode;
      let prevState = parentState;

      while (pos < tokens.length) {
        const tok = tokens[pos];
        if (tok.type === 'rpar') {
          pos++;
          return;
        }
        if (tok.type === 'result') {
          pos++;
          continue;
        }
        if (tok.type === 'lpar') {
          pos++;
          // Variation branches from prevNode (the position BEFORE currentNode)
          parseSequence(prevNode, prevState);
          continue;
        }
        if (tok.type === 'comment') {
          pos++;
          const ann = extractAnnotations(tok.value);
          if (ann.text) {
            currentNode.comment = currentNode.comment ? (currentNode.comment + ' ' + ann.text) : ann.text;
          }
          if (ann.arrows.length) currentNode.arrows.push(...ann.arrows);
          if (ann.circles.length) currentNode.circles.push(...ann.circles);
          continue;
        }
        if (tok.type === 'nag') {
          pos++;
          if (NAG_MAP[tok.value]) {
            currentNode.nag = NAG_MAP[tok.value];
          }
          continue;
        }
        if (tok.type === 'san') {
          pos++;
          const rawSan = tok.value;
          let inlineNag = '';
          const nagMatch = rawSan.match(/([!?]+)$/);
          if (nagMatch) inlineNag = nagMatch[1];

          const move = parseSAN(currentState, rawSan);
          if (!move) {
            throw new Error(`Невозможный ход "${rawSan}" в позиции ${toFEN(currentState)}`);
          }
          const applied = applyMove(currentState, move);
          const child = {
            id: `${currentNode.id}-${currentNode.children.length}`,
            san: applied.san,
            uci: applied.uci,
            from: applied.from,
            to: applied.to,
            promotion: applied.promotion,
            capture: applied.capture,
            castle: applied.castle,
            check: applied.check,
            checkmate: applied.checkmate,
            fen: toFEN(applied.state),
            ply: (currentNode.ply || 0) + 1,
            turn: currentState.turn,
            comment: '',
            arrows: [],
            circles: [],
            nag: inlineNag,
            children: []
          };
          currentNode.children.push(child);
          prevNode = currentNode;
          prevState = currentState;
          currentNode = child;
          currentState = applied.state;
        }
      }
    }

    rootNode.ply = 0;
    parseSequence(rootNode, rootState);

    let side = 'w';
    if (tags.Orientation && tags.Orientation.toLowerCase().startsWith('b')) side = 'b';
    else if (tags.Side && tags.Side.toLowerCase().startsWith('b')) side = 'b';
    else if (tags.FEN && rootState.turn === 'b') side = 'b';

    const title = tags.Chapter || tags.Event || `Глава ${idx + 1}`;
    return {
      id: `custom-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      title: title === '?' ? `Глава ${idx + 1}` : title,
      subtitle: tags.StudyName || (tags.White && tags.Black && tags.White !== '?' ? `${tags.White} — ${tags.Black}` : 'Импортировано из PGN'),
      side,
      fen: startFen,
      summary: rootNode.comment || 'Пользовательская глава из PGN. Изучите теорию и закрепите ходы на тренажёре.',
      plans: [],
      traps: [],
      root: rootNode,
      tags,
      isCustom: true
    };
  }

  function parsePGN(pgnText) {
    const cleaned = (pgnText || '').replace(/\r\n/g, '\n').trim();
    if (!cleaned) throw new Error('Пустой PGN текст');

    // Split multiple games cleanly at lines starting with [Event "
    const parts = [];
    const lines = cleaned.split('\n');
    let buf = [];
    let seenMoves = false;

    for (const line of lines) {
      const trimmed = line.trim();
      const isEvent = /^\[Event\s+"/i.test(trimmed);
      const isTag = /^\[[A-Za-z0-9_]+\s+"/.test(trimmed);
      if (isEvent && (seenMoves || buf.some(l => /^\[Event\s+"/i.test(l.trim())))) {
        const block = buf.join('\n').trim();
        if (block) parts.push(block);
        buf = [line];
        seenMoves = false;
      } else {
        buf.push(line);
        if (trimmed && !isTag) seenMoves = true;
      }
    }
    const last = buf.join('\n').trim();
    if (last) parts.push(last);

    const chapters = [];
    const errors = [];
    parts.forEach((raw, idx) => {
      try {
        const ch = parsePGNSingle(raw, idx);
        if (ch.root.children.length > 0 || ch.fen !== START_FEN) {
          chapters.push(ch);
        }
      } catch (e) {
        errors.push(`Глава ${idx + 1}: ${e.message}`);
      }
    });
    if (chapters.length === 0) {
      throw new Error(errors[0] || 'Не удалось найти ни одной партии с ходами');
    }
    return { chapters, errors };
  }

  /* ---- Build a Tree from Simple Spec Lines ---- */
  function buildTreeFromSpec(fen, lineSpecs) {
    const rootState = loadFEN(fen || START_FEN);
    const root = {
      id: 'root',
      san: null,
      uci: null,
      fen: toFEN(rootState),
      ply: 0,
      comment: '',
      arrows: [],
      circles: [],
      nag: '',
      children: []
    };

    function addMoves(startNode, startState, steps) {
      let cur = startNode;
      let st = startState;
      for (const step of steps) {
        const sanStr = typeof step === 'string' ? step : step.san;
        const move = parseSAN(st, sanStr);
        if (!move) {
          throw new Error(`Ошибка в линии: невозможный ход "${sanStr}" при FEN ${toFEN(st)}`);
        }
        const applied = applyMove(st, move);
        let child = cur.children.find(c => c.uci === applied.uci);
        if (!child) {
          child = {
            id: `${cur.id}-${cur.children.length}`,
            san: applied.san,
            uci: applied.uci,
            from: applied.from,
            to: applied.to,
            promotion: applied.promotion,
            capture: applied.capture,
            castle: applied.castle,
            check: applied.check,
            checkmate: applied.checkmate,
            fen: toFEN(applied.state),
            ply: cur.ply + 1,
            turn: st.turn,
            comment: '',
            arrows: [],
            circles: [],
            nag: '',
            children: []
          };
          cur.children.push(child);
        }
        if (typeof step === 'object') {
          if (step.comment) child.comment = step.comment;
          if (step.arrows) child.arrows = step.arrows.slice();
          if (step.circles) child.circles = step.circles.slice();
          if (step.nag) child.nag = step.nag;
          if (step.alts) {
            for (const alt of step.alts) {
              addMoves(cur, st, alt);
            }
          }
        }
        cur = child;
        st = applied.state;
      }
    }

    for (const line of lineSpecs) {
      addMoves(root, rootState, line);
    }
    return root;
  }

  function exportChapterToPGN(chapter) {
    const lines = [
      `[Event "${chapter.title.replace(/"/g, '\\"')}"]`,
      `[Site "OpenChess Trainer"]`,
      `[Orientation "${chapter.side === 'b' ? 'black' : 'white'}"]`,
      chapter.fen && chapter.fen !== START_FEN ? `[FEN "${chapter.fen}"]\n[SetUp "1"]` : null,
      `[Result "*"]`,
      ''
    ].filter(x => x !== null);

    function formatComment(node) {
      const parts = [];
      if (node.comment) parts.push(node.comment);
      if (node.arrows && node.arrows.length) {
        parts.push('[%cal ' + node.arrows.map(a => `${a.color || 'G'}${a.from}${a.to}`).join(',') + ']');
      }
      if (node.circles && node.circles.length) {
        parts.push('[%csl ' + node.circles.map(c => `${c.color || 'Y'}${c.sq}`).join(',') + ']');
      }
      return parts.length ? `{${parts.join(' ')}}` : '';
    }

    function walk(node, isStart, forceNum) {
      if (!node.children || node.children.length === 0) return '';
      const main = node.children[0];
      const out = [];
      const moveNum = Math.ceil(main.ply / 2);
      if (main.turn === 'w') {
        out.push(`${moveNum}. ${main.san}`);
      } else if (isStart || forceNum) {
        out.push(`${moveNum}... ${main.san}`);
      } else {
        out.push(main.san);
      }
      const cm = formatComment(main);
      if (cm) out.push(cm);

      if (node.children.length > 1) {
        for (let i = 1; i < node.children.length; i++) {
          const alt = node.children[i];
          const altNum = Math.ceil(alt.ply / 2);
          const prefix = alt.turn === 'w' ? `${altNum}. ` : `${altNum}... `;
          const altParts = [prefix + alt.san];
          const acm = formatComment(alt);
          if (acm) altParts.push(acm);
          const tail = walk(alt, false, alt.turn === 'b');
          if (tail) altParts.push(tail);
          out.push(`(${altParts.join(' ')})`);
        }
      }

      const rest = walk(main, false, node.children.length > 1 && main.turn === 'w');
      if (rest) out.push(rest);
      return out.join(' ');
    }

    const rootCm = formatComment(chapter.root);
    const body = (rootCm ? rootCm + ' ' : '') + walk(chapter.root, true, true) + ' *';
    lines.push(body.trim());
    return lines.join('\n');
  }

  function countLines(node) {
    if (!node.children || node.children.length === 0) return 1;
    let sum = 0;
    for (const c of node.children) sum += countLines(c);
    return sum;
  }

  function countUserMoves(node, side) {
    let sum = 0;
    for (const c of (node.children || [])) {
      if (c.turn === side) sum += 1;
      sum += countUserMoves(c, side);
    }
    return sum;
  }

  root.OT = root.OT || {};
  root.OT.Engine = {
    START_FEN,
    FILES,
    sqToIndex,
    indexToSq,
    pieceColor,
    pieceType,
    oppColor,
    loadFEN,
    toFEN,
    isInCheck,
    generateLegalMoves,
    applyMove,
    moveToSAN,
    moveToUCI,
    parseSAN,
    parsePGN,
    buildTreeFromSpec,
    exportChapterToPGN,
    countLines,
    countUserMoves
  };
})(window);
