// Deterministic two-player rules. Only moves travel over the peer connection.
(function (root) {
  "use strict";
  const boardGames = root ? root.ImpulseBoardGames : require("./board-games.js");
  const partyGames = root ? root.ImpulsePartyGames : require("./party-games.js");
  const games = Object.freeze({
    ttt: Object.freeze({ name: "Tic-tac-toe", rows: 3, cols: 3, line: 3, gravity: false }),
    c4: Object.freeze({ name: "Connect Four", rows: 6, cols: 7, line: 4, gravity: true }),
    chess: Object.freeze({ name: "Chess" }),
    checkers: Object.freeze({ name: "Checkers" }),
    questions: Object.freeze({ name: "20 Questions" }),
    truth: Object.freeze({ name: "Truth or Dare" }),
    bottle: Object.freeze({ name: "Spin the Bottle" })
  });

  function newGame(game, first) {
    if (typeof game !== "string" || !Object.hasOwn(games, game) || (first !== 1 && first !== 2)) throw new Error("Invalid game.");
    if (game === "chess") return boardGames.newChess(first);
    if (game === "checkers") return boardGames.newCheckers(first);
    if (["questions", "truth", "bottle"].includes(game)) return partyGames.newParty(game, first);
    const rules = games[game];
    return { game, first, turn: first, moves: 0, result: null,
      board: Array(rules.rows * rules.cols).fill(0) };
  }

  function landingCell(state, move) {
    const rules = games[state.game];
    if (!rules || !Number.isInteger(move) || move < 0) return -1;
    if (!rules.gravity) return move < state.board.length && !state.board[move] ? move : -1;
    if (move >= rules.cols) return -1;
    for (let row = rules.rows - 1; row >= 0; row--) {
      const index = row * rules.cols + move;
      if (!state.board[index]) return index;
    }
    return -1;
  }

  function winnerAt(board, rules, index, player) {
    const row = Math.floor(index / rules.cols), col = index % rules.cols;
    for (const [dr, dc] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      let count = 1;
      for (const direction of [-1, 1]) {
        let r = row + dr * direction, c = col + dc * direction;
        while (r >= 0 && r < rules.rows && c >= 0 && c < rules.cols &&
               board[r * rules.cols + c] === player) {
          count++;
          r += dr * direction;
          c += dc * direction;
        }
      }
      if (count >= rules.line) return true;
    }
    return false;
  }

  function play(state, player, move, ply) {
    if (state && state.game === "chess") return boardGames.playChess(state, player, move, ply);
    if (state && state.game === "checkers") return boardGames.playCheckers(state, player, move, ply);
    if (state && ["questions", "truth", "bottle"].includes(state.game))
      return partyGames.playParty(state, player, move, ply);
    if (!state || state.result !== null || (player !== 1 && player !== 2) ||
        state.turn !== player || ply !== state.moves) throw new Error("It is not that player's turn.");
    const index = landingCell(state, move);
    if (index < 0) throw new Error("That move is unavailable.");
    const board = state.board.slice();
    board[index] = player;
    const moves = state.moves + 1;
    const result = winnerAt(board, games[state.game], index, player) ? player :
      (moves === board.length ? 0 : null);
    return { ...state, board, moves, result, turn: result === null ? 3 - player : 0 };
  }

  const api = { games, newGame, landingCell, play, boardGames, partyGames };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.ImpulseGames = api;
})(typeof window === "undefined" ? null : window);
