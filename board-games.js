// Chess and American/English checkers. Board squares run from a8 to h1.
(function (root) {
  "use strict";
  const inside = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const playerColor = (s, p) => p === s.first ? 1 : -1;
  const kingSteps = [[1,1],[1,-1],[-1,1],[-1,-1],[1,0],[-1,0],[0,1],[0,-1]];
  const knightSteps = [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];
  const diagonals = kingSteps.slice(0, 4), straight = kingSteps.slice(4);
  const chessBack = [4,2,3,5,6,3,2,4]; // rook, knight, bishop, queen, king

  function attacked(board, square, by) {
    const r = square >> 3, c = square & 7;
    for (const dc of [-1, 1]) {
      const pr = r + by, pc = c + dc;
      if (inside(pr, pc) && board[pr * 8 + pc] === by) return true;
    }
    for (const [dr, dc] of knightSteps) {
      if (inside(r + dr, c + dc) && board[(r + dr) * 8 + c + dc] === by * 2) return true;
    }
    for (const [dr, dc] of kingSteps) {
      let nr = r + dr, nc = c + dc, distance = 1;
      while (inside(nr, nc)) {
        const piece = board[nr * 8 + nc];
        if (piece) {
          const diagonal = dr !== 0 && dc !== 0;
          if (piece === by * 5 || piece === by * (diagonal ? 3 : 4) ||
              (distance === 1 && piece === by * 6)) return true;
          break;
        }
        nr += dr; nc += dc; distance++;
      }
    }
    return false;
  }

  function inCheck(board, color) {
    const king = board.indexOf(color * 6);
    return king < 0 || attacked(board, king, -color);
  }

  function chessPseudo(s, color) {
    const moves = [], b = s.board;
    function add(from, to) {
      if (Math.abs(b[from]) === 1 && ((to >> 3) === 0 || (to >> 3) === 7)) {
        for (const promotion of [5, 4, 3, 2]) moves.push({ from, to, promotion });
      } else moves.push({ from, to });
    }
    for (let from = 0; from < 64; from++) {
      const piece = b[from];
      if (Math.sign(piece) !== color) continue;
      const r = from >> 3, c = from & 7, kind = Math.abs(piece);
      if (kind === 1) {
        const nr = r - color;
        if (inside(nr, c) && !b[nr * 8 + c]) {
          add(from, nr * 8 + c);
          const two = r - 2 * color;
          if (r === (color === 1 ? 6 : 1) && !b[two * 8 + c]) add(from, two * 8 + c);
        }
        for (const dc of [-1, 1]) {
          if (!inside(nr, c + dc)) continue;
          const to = nr * 8 + c + dc;
          if ((Math.sign(b[to]) === -color && Math.abs(b[to]) !== 6) ||
              (to === s.ep && !b[to] && b[r * 8 + c + dc] === -color)) add(from, to);
        }
        continue;
      }
      const steps = kind === 2 ? knightSteps : kind === 3 ? diagonals :
        kind === 4 ? straight : kingSteps;
      for (const [dr, dc] of steps) {
        let nr = r + dr, nc = c + dc;
        while (inside(nr, nc)) {
          const to = nr * 8 + nc, target = b[to];
          if (Math.sign(target) === color || Math.abs(target) === 6) break;
          add(from, to);
          if (target || kind === 2 || kind === 6) break;
          nr += dr; nc += dc;
        }
      }
      if (kind === 6) {
        const home = color === 1 ? 60 : 4;
        const shift = color === 1 ? 0 : 2;
        if (from !== home || inCheck(b, color)) continue;
        for (const [bit, rook, pass, dest, empty] of [
          [1 << shift, home + 3, home + 1, home + 2, [home + 1, home + 2]],
          [2 << shift, home - 4, home - 1, home - 2, [home - 1, home - 2, home - 3]]
        ]) {
          if ((s.castle & bit) && b[rook] === color * 4 && empty.every(i => !b[i]) &&
              !attacked(b, pass, -color) && !attacked(b, dest, -color)) add(from, dest);
        }
      }
    }
    return moves;
  }

  function chessRaw(s, move, color) {
    const { from, to, promotion } = move, board = s.board.slice();
    const piece = board[from], capture = board[to] !== 0;
    if (Math.abs(piece) === 1 && to === s.ep && !capture && (from & 7) !== (to & 7))
      board[to + color * 8] = 0;
    board[from] = 0;
    board[to] = promotion ? color * promotion : piece;
    if (Math.abs(piece) === 6 && Math.abs(to - from) === 2) {
      const rook = to > from ? from + 3 : from - 4;
      const dest = to > from ? from + 1 : from - 1;
      board[dest] = board[rook]; board[rook] = 0;
    }
    let castle = s.castle;
    if (piece === 6) castle &= ~3;
    if (piece === -6) castle &= ~12;
    for (const [square, bit] of [[63,1],[56,2],[7,4],[0,8]])
      if (from === square || to === square) castle &= ~bit;
    const ep = Math.abs(piece) === 1 && Math.abs(to - from) === 16 ? (from + to) / 2 : -1;
    const half = Math.abs(piece) === 1 || capture || (Math.abs(piece) === 1 && to === s.ep) ? 0 : s.half + 1;
    return { ...s, board, castle, ep, half };
  }

  function chessLegalMoves(s, player = s.turn) {
    const color = playerColor(s, player);
    return chessPseudo(s, color).filter(move => !inCheck(chessRaw(s, move, color).board, color));
  }

  function chessKey(s) {
    const ep = s.ep >= 0 && chessLegalMoves(s).some(m => m.to === s.ep &&
      Math.abs(s.board[m.from]) === 1 && (m.from & 7) !== (m.to & 7)) ? s.ep : -1;
    return [s.board.join(","), s.turn, s.castle, ep].join("|");
  }

  function insufficient(board) {
    const pieces = board.map((piece, index) => ({ piece: Math.abs(piece), index }))
      .filter(p => p.piece && p.piece !== 6);
    if (!pieces.length) return true;
    if (pieces.length === 1 && (pieces[0].piece === 2 || pieces[0].piece === 3)) return true;
    return pieces.every(p => p.piece === 3) &&
      new Set(pieces.map(p => ((p.index >> 3) + (p.index & 7)) & 1)).size === 1;
  }

  function newChess(first) {
    const board = Array(64).fill(0);
    for (let c = 0; c < 8; c++) {
      board[c] = -chessBack[c]; board[8 + c] = -1;
      board[48 + c] = 1; board[56 + c] = chessBack[c];
    }
    const s = { game: "chess", first, turn: first, moves: 0, result: null,
      board, castle: 15, ep: -1, half: 0, history: {} };
    s.history[chessKey(s)] = 1;
    return s;
  }

  function playChess(s, player, action, ply) {
    if (s.result !== null || s.turn !== player || ply !== s.moves || !action) throw new Error("Invalid turn.");
    const move = chessLegalMoves(s).find(m => m.from === action.from && m.to === action.to &&
      (m.promotion || 0) === (action.promotion || 0));
    if (!move) throw new Error("Illegal chess move.");
    const next = chessRaw(s, move, playerColor(s, player));
    next.turn = 3 - player; next.moves = s.moves + 1; next.history = { ...s.history };
    const key = chessKey(next);
    next.history[key] = (next.history[key] || 0) + 1;
    if (!chessLegalMoves(next).length) next.result = inCheck(next.board, playerColor(next, next.turn)) ? player : 0;
    else if (next.half >= 100 || next.history[key] >= 3 || insufficient(next.board)) next.result = 0;
    if (next.result !== null) next.turn = 0;
    return next;
  }

  function checkersMoves(s, player = s.turn) {
    const color = playerColor(s, player), captures = [], steps = [], b = s.board;
    for (let from = 0; from < 64; from++) {
      const piece = b[from];
      if (Math.sign(piece) !== color || (s.chain >= 0 && from !== s.chain)) continue;
      const r = from >> 3, c = from & 7;
      for (const dr of (Math.abs(piece) === 2 ? [-1, 1] : [-color])) {
        for (const dc of [-1, 1]) {
          const nr = r + dr, nc = c + dc;
          if (!inside(nr, nc)) continue;
          const near = nr * 8 + nc;
          if (!b[near] && s.chain < 0) steps.push({ from, to: near });
          if (Math.sign(b[near]) === -color && inside(r + dr * 2, c + dc * 2)) {
            const to = (r + dr * 2) * 8 + c + dc * 2;
            if (!b[to]) captures.push({ from, to, captured: near });
          }
        }
      }
    }
    return captures.length ? captures : (s.chain < 0 ? steps : []);
  }

  const checkersKey = s => s.board.join(",") + "|" + s.turn;
  function newCheckers(first) {
    const board = Array(64).fill(0);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      if ((r + c) % 2 === 1) {
        if (r < 3) board[r * 8 + c] = -1;
        if (r > 4) board[r * 8 + c] = 1;
      }
    }
    const s = { game: "checkers", first, turn: first, moves: 0, result: null,
      board, chain: -1, quiet: 0, history: {} };
    s.history[checkersKey(s)] = 1;
    return s;
  }

  function playCheckers(s, player, action, ply) {
    if (s.result !== null || s.turn !== player || ply !== s.moves || !action) throw new Error("Invalid turn.");
    const move = checkersMoves(s).find(m => m.from === action.from && m.to === action.to);
    if (!move) throw new Error("Illegal checkers move.");
    const color = playerColor(s, player), board = s.board.slice(), piece = board[move.from];
    board[move.from] = 0; board[move.to] = piece;
    if (move.captured !== undefined) board[move.captured] = 0;
    const crowned = Math.abs(piece) === 1 && (move.to >> 3) === (color === 1 ? 0 : 7);
    if (crowned) board[move.to] = color * 2;
    const next = { ...s, board, moves: s.moves + 1, history: { ...s.history },
      quiet: move.captured !== undefined || Math.abs(piece) === 1 ? 0 : s.quiet + 1, chain: -1 };
    if (move.captured !== undefined && !crowned) {
      next.chain = move.to;
      if (checkersMoves(next, player).length) return next;
      next.chain = -1;
    }
    next.turn = 3 - player;
    if (!checkersMoves(next).length) { next.result = player; next.turn = 0; return next; }
    const key = checkersKey(next);
    next.history[key] = (next.history[key] || 0) + 1;
    if (next.quiet >= 80 || next.history[key] >= 3) { next.result = 0; next.turn = 0; }
    return next;
  }

  const api = { newChess, chessLegalMoves, playChess, newCheckers, checkersMoves, playCheckers,
    attacked, inCheck, playerColor };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.ImpulseBoardGames = api;
})(typeof window === "undefined" ? null : window);
