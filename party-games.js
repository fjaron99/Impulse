// Conversation games. Private answers and secrets never enter game state.
(function (root) {
  "use strict";
  const prompts = Object.freeze({
    truth: Object.freeze([
      "What hobby would you like to learn?", "What is a small thing that made you happy recently?",
      "What fictional world would you visit?", "What skill are you proud of learning?",
      "What is your favorite way to spend a free afternoon?", "What is a surprising food combination you enjoy?"
    ]),
    dare: Object.freeze([
      "Describe a made-up planet in three sentences.", "Tell a short joke.",
      "Name five animals in ten seconds.", "Invent a title for a movie about today.",
      "Describe an imaginary invention.", "Say a tongue twister once."
    ])
  });
  function newParty(game, first) {
    const base = { game, first, turn: first, moves: 0, result: null, history: [] };
    if (game === "questions") return { ...base, turn: 3 - first, phase: "ask", count: 0, pending: null };
    if (game === "truth" || game === "bottle")
      return { ...base, phase: game === "bottle" ? "spin" : "choose", spinner: first,
        target: game === "truth" ? first : 0, kind: null, pending: null, round: 1 };
    throw new Error("Unknown game.");
  }
  function cleanQuestion(text) {
    if (typeof text !== "string") throw new Error("Enter a question.");
    const value = text.trim();
    if (!value || value.length > 160 || /[\u0000-\u001f\u007f]/.test(value)) throw new Error("Invalid question.");
    return value;
  }
  function playParty(s, player, a, ply) {
    if (!a || typeof a !== "object" || s.result !== null || s.turn !== player || s.moves !== ply)
      throw new Error("Invalid turn.");
    const n = { ...s, moves: s.moves + 1, history: s.history.slice() };
    if (s.game === "questions") {
      if (s.phase === "ask" && (a.type === "ask" || a.type === "guess")) {
        n.pending = { type: a.type, text: cleanQuestion(a.text) };
        n.count = s.count + 1; n.phase = "answer"; n.turn = s.first;
      } else if (s.phase === "answer" && a.type === "answer" &&
        (s.pending.type === "guess" ? ["correct", "wrong"] : ["yes", "no", "unsure"]).includes(a.value)) {
        n.history.push({ ...s.pending, answer: a.value }); n.pending = null;
        if (s.pending.type === "guess" && a.value === "correct") n.result = 3 - s.first;
        else if (s.count >= 20) n.result = s.first;
        n.phase = "ask"; n.turn = n.result === null ? 3 - s.first : 0;
      } else throw new Error("Invalid question action.");
      return n;
    }
    function nextRound() {
      n.spinner = 3 - s.spinner; n.target = s.game === "truth" ? n.spinner : 0;
      n.phase = s.game === "bottle" ? "spin" : "choose";
      n.turn = n.spinner; n.kind = null; n.pending = null; n.round = s.round + 1;
    }
    if (s.phase === "spin" && a.type === "spin" && (a.target === 1 || a.target === 2)) {
      n.target = a.target; n.turn = a.target; n.phase = "choose";
    } else if (s.phase === "choose" && a.type === "choose" && ["truth", "dare", "pass"].includes(a.kind)) {
      if (a.kind === "pass") { n.history.push({ kind: "pass", target: s.target }); nextRound(); }
      else { n.kind = a.kind; n.phase = "prompt"; n.turn = 3 - s.target; }
    } else if (s.phase === "prompt" && a.type === "prompt" &&
      Number.isInteger(a.index) && a.index >= 0 && a.index < prompts[s.kind].length) {
      n.pending = prompts[s.kind][a.index]; n.phase = "respond"; n.turn = s.target;
    } else if (s.phase === "respond" && a.type === "respond" && ["done", "pass"].includes(a.value)) {
      n.history.push({ kind: s.kind, target: s.target, prompt: s.pending, answer: a.value });
      nextRound();
    } else throw new Error("Invalid party action.");
    n.history = n.history.slice(-12);
    return n;
  }
  const api = { prompts, newParty, playParty };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.ImpulsePartyGames = api;
})(typeof window === "undefined" ? null : window);
