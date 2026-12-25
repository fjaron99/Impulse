/* Peer-to-peer games panel. The channel carries invitations and validated actions. */
(function () {
  "use strict";
  const el = id => document.getElementById(id);
  const rules = window.ImpulseGames;
  const validId = id => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);
  const square = i => "abcdefgh"[i & 7] + (8 - (i >> 3));
  const chessNames = ["", "pawn", "knight", "bishop", "rook", "queen", "king"];
  const chessGlyphs = { "1": ["", "♙", "♘", "♗", "♖", "♕", "♔"],
    "-1": ["", "♟", "♞", "♝", "♜", "♛", "♚"] };
  function randomId() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return [...bytes].map(x => x.toString(16).padStart(2, "0")).join("");
  }
  function button(label, action) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "control-button"; b.textContent = label;
    b.addEventListener("click", action);
    return b;
  }

  function create() {
    let channel = null, role = 0, state = null, roundId = null, last = null;
    let outgoing = null, incoming = null, selected = -1, notice = "Connect to a guest to play.";
    let received = 0, windowStart = 0;
    const send = packet => {
      if (!channel || channel.readyState !== "open" || channel.bufferedAmount > 65536) return false;
      try {
        const data = JSON.stringify({ v: 1, ...packet });
        if (data.length > 2048) return false;
        channel.send(data); return true;
      } catch (_) { return false; }
    };
    function start(invite, inviter) {
      const first = last && last.game === invite.game ? 3 - last.first : inviter;
      state = rules.newGame(invite.game, first);
      roundId = invite.id; outgoing = null; incoming = null; selected = -1;
      notice = ""; render();
    }
    function applyLocal(action) {
      if (!state || state.turn !== role) return;
      let next;
      try { next = rules.play(state, role, action, state.moves); }
      catch (_) {
        el("gameNotice").textContent = state.game === "questions" && ["ask", "guess"].includes(action.type)
          ? "Enter a question or guess of up to 160 characters." : "That move is unavailable.";
        return;
      }
      if (!send({ t: "move", id: roundId, ply: state.moves, action })) {
        el("gameNotice").textContent = "Could not send the move. Please try again."; return;
      }
      state = next; selected = -1; notice = "";
      if (state.result !== null) last = { game: state.game, first: state.first };
      render();
    }
    function receive(event) {
      if (typeof event.data !== "string" || event.data.length > 2048) return;
      const now = Date.now();
      if (now - windowStart > 10000) { windowStart = now; received = 0; }
      if (++received > 100) return;
      let p;
      try { p = JSON.parse(event.data); } catch (_) { return; }
      if (!p || p.v !== 1 || !validId(p.id) || typeof p.t !== "string") return;
      if (p.t === "invite") {
        if (typeof p.game !== "string" || !Object.hasOwn(rules.games, p.game)) return;
        if ((state && state.result === null) || incoming) { send({ t: "decline", id: p.id }); return; }
        if (outgoing) {
          if (role === 1) { send({ t: "decline", id: p.id }); return; }
          send({ t: "cancel", id: outgoing.id }); outgoing = null;
        }
        incoming = { id: p.id, game: p.game }; notice = ""; render();
      } else if (p.t === "accept" && outgoing && p.id === outgoing.id) {
        start(outgoing, role);
      } else if (p.t === "decline" && outgoing && p.id === outgoing.id) {
        outgoing = null; notice = "Guest declined the invitation."; render();
      } else if (p.t === "cancel" && incoming && p.id === incoming.id) {
        incoming = null; notice = "Guest cancelled the invitation."; render();
      } else if (p.t === "quit" && p.id === roundId) {
        state = null; roundId = null; selected = -1; notice = "Guest ended the game."; render();
      } else if (p.t === "move" && state && p.id === roundId) {
        try {
          state = rules.play(state, 3 - role, p.action, p.ply);
          if (state.result !== null) last = { game: state.game, first: state.first };
          selected = -1; notice = ""; render();
        } catch (_) {
          send({ t: "quit", id: roundId });
          state = null; roundId = null; selected = -1;
          notice = "The game went out of sync. Invite your guest to start again."; render();
        }
      }
    }
    function renderGrid() {
      const board = el("gameBoard"), game = state.game, ruleset = rules.games[game];
      const local = state.turn === role && state.result === null;
      board.className = "game-board " + (game === "ttt" ? "game-ttt" : "game-c4");
      if (game === "c4") {
        for (let col = 0; col < 7; col++) {
          const b = button("↓", () => applyLocal(col));
          b.className = "drop-button"; b.setAttribute("aria-label", "Drop in column " + (col + 1));
          b.disabled = !local || rules.landingCell(state, col) < 0;
          board.appendChild(b);
        }
      }
      state.board.forEach((value, i) => {
        const cell = document.createElement(game === "ttt" ? "button" : "span");
        const mark = value ? (game === "ttt" ? (value === state.first ? "X" : "O") : "●") : "";
        cell.className = "game-cell player-" + value +
          (value ? (value === state.first ? " first-color" : " second-color") : "");
        cell.textContent = mark;
        const description = "Row " + (Math.floor(i / ruleset.cols) + 1) + ", column " +
          (i % ruleset.cols + 1) + ", " + (value ? "player " + value : "empty");
        cell.setAttribute("aria-label", description);
        if (game === "ttt") {
          cell.type = "button"; cell.disabled = !local || Boolean(value);
          cell.addEventListener("click", () => applyLocal(i));
        } else cell.setAttribute("role", "img");
        board.appendChild(cell);
      });
    }
    function renderBoardGame() {
      const board = el("gameBoard"), chess = state.game === "chess";
      const local = state.turn === role && state.result === null;
      const moves = local ? (chess ? rules.boardGames.chessLegalMoves(state) :
        rules.boardGames.checkersMoves(state)) : [];
      board.className = "game-board game-board-eight";
      if (chess && selected >= 0 && !moves.some(m => m.from === selected)) selected = -1;
      state.board.forEach((piece, i) => {
        const b = document.createElement("button");
        const r = i >> 3, c = i & 7, source = moves.some(m => m.from === i);
        const target = selected >= 0 && moves.some(m => m.from === selected && m.to === i);
        b.type = "button";
        b.className = "board-square " + ((r + c) % 2 ? "dark-square" : "light-square") +
          (selected === i ? " selected-square" : "") + (target ? " legal-square" : "");
        b.disabled = !local || (!source && !target);
        const color = Math.sign(piece);
        const name = chess ? chessNames[Math.abs(piece)] : (Math.abs(piece) === 2 ? "king" : "man");
        b.textContent = !piece ? "" : chess ? chessGlyphs[String(color)][Math.abs(piece)] :
          (Math.abs(piece) === 2 ? "♛" : "●");
        if (piece) b.classList.add(color === 1 ? "light-piece" : "dark-piece");
        b.setAttribute("aria-label", square(i) + (piece ? ", " + (color === 1 ? "light " : "dark ") + name : ", empty") +
          (target ? ", legal destination" : ""));
        b.setAttribute("aria-pressed", String(selected === i));
        b.addEventListener("click", () => {
          if (target) {
            const possible = moves.filter(m => m.from === selected && m.to === i);
            const promotion = Number(el("promotionSelect").value);
            const move = possible.find(m => !m.promotion || m.promotion === promotion) || possible[0];
            const action = { from: move.from, to: move.to };
            if (move.promotion) action.promotion = move.promotion;
            applyLocal(action);
          } else { selected = selected === i ? -1 : i; render(); }
        });
        board.appendChild(b);
      });
      if (chess) el("promotionChoice").hidden = false;
    }
    function renderParty() {
      const area = el("gameActions"), history = el("gameHistory");
      if (state.game === "questions") {
        const p = document.createElement("p");
        p.textContent = "Questions used: " + state.count + " / 20. The thinker keeps the answer in mind.";
        area.appendChild(p);
      } else {
        const p = document.createElement("p");
        p.textContent = "Round " + state.round + (state.pending ? " · " + state.pending : "");
        area.appendChild(p);
        if (state.game === "bottle") {
          const bottle = document.createElement("span");
          bottle.className = "bottle-visual" + (state.phase !== "spin" ? " is-spun" : "");
          bottle.textContent = "🍾";
          bottle.setAttribute("aria-hidden", "true"); area.appendChild(bottle);
          if (state.phase !== "spin") {
            const picked = document.createElement("p");
            picked.textContent = state.target === role ? "The bottle picked you." : "The bottle picked your guest.";
            area.appendChild(picked);
          }
        }
      }
      if (state.turn === role && state.result === null) {
        if (state.game === "questions" && state.phase === "ask") {
          const input = document.createElement("input");
          input.type = "text"; input.maxLength = 160; input.placeholder = "Ask a yes/no question or make a guess";
          input.setAttribute("aria-label", "Question or guess");
          area.append(input, button("Ask", () => applyLocal({ type: "ask", text: input.value })),
            button("Guess", () => applyLocal({ type: "guess", text: input.value })));
        } else if (state.game === "questions") {
          const p = document.createElement("p");
          p.textContent = (state.pending.type === "guess" ? "Guess: " : "Question: ") + state.pending.text;
          area.appendChild(p);
          for (const value of state.pending.type === "guess" ? ["correct", "wrong"] : ["yes", "no", "unsure"])
            area.appendChild(button(value, () => applyLocal({ type: "answer", value })));
        } else if (state.phase === "spin") {
          area.appendChild(button("Spin bottle", () => {
            const bit = crypto.getRandomValues(new Uint8Array(1))[0] & 1;
            applyLocal({ type: "spin", target: bit + 1 });
          }));
        } else if (state.phase === "choose") {
          for (const kind of ["truth", "dare", "pass"])
            area.appendChild(button(kind, () => applyLocal({ type: "choose", kind })));
        } else if (state.phase === "prompt") {
          const select = document.createElement("select");
          select.setAttribute("aria-label", "Choose a safe prompt");
          rules.partyGames.prompts[state.kind].forEach((text, i) => {
            const option = document.createElement("option"); option.value = String(i); option.textContent = text;
            select.appendChild(option);
          });
          area.append(select, button("Send prompt", () => applyLocal({ type: "prompt", index: Number(select.value) })));
        } else if (state.phase === "respond") {
          for (const value of ["done", "pass"])
            area.appendChild(button(value, () => applyLocal({ type: "respond", value })));
        }
      }
      const entries = state.history.slice(-20);
      for (const item of entries) {
        const p = document.createElement("p");
        p.textContent = item.text ? item.type + ": " + item.text + " · " + item.answer :
          item.kind + (item.prompt ? ": " + item.prompt : "") + (item.answer ? " · " + item.answer : "");
        history.appendChild(p);
      }
    }
    function render() {
      const open = channel && channel.readyState === "open";
      const active = state && state.result === null;
      el("gameSelect").disabled = !open || Boolean(active || incoming || outgoing);
      el("gameInvite").disabled = !open || Boolean(active || incoming || outgoing);
      el("gameInvite").textContent = state && state.result !== null ? "Invite to another round" : "Invite to game";
      el("gameAccept").hidden = !incoming;
      el("gameDecline").hidden = !incoming;
      el("gameCancel").hidden = !outgoing;
      el("gameQuit").hidden = !state || Boolean(incoming || outgoing);
      el("gameNotice").textContent = "";
      el("promotionChoice").hidden = true;
      const board = el("gameBoard"), actions = el("gameActions"), history = el("gameHistory");
      const boardHadFocus = board.contains(document.activeElement);
      board.replaceChildren(); actions.replaceChildren(); history.replaceChildren();
      board.hidden = true; actions.hidden = true; history.hidden = true;
      let text = notice;
      if (incoming) text = "Guest invited you to " + rules.games[incoming.game].name + ".";
      else if (outgoing) text = "Waiting for guest to accept " + rules.games[outgoing.game].name + ".";
      else if (state) {
        const name = rules.games[state.game].name;
        text = state.result === 0 ? name + " · Draw." : state.result !== null ?
          name + (state.result === role ? " · You won." : " · Guest won.") :
          name + (state.turn === role ? " · Your turn." : " · Guest’s turn.");
      }
      el("gameStatus").textContent = text || "Ready to invite a guest.";
      if (!state) return;
      if (["ttt", "c4", "chess", "checkers"].includes(state.game)) {
        board.hidden = false;
        if (state.game === "ttt" || state.game === "c4") renderGrid(); else renderBoardGame();
        const side = state.first === role;
        const labels = { ttt: side ? "X" : "O", c4: side ? "red" : "yellow",
          chess: side ? "White" : "Black", checkers: side ? "light" : "dark" };
        el("gameStatus").textContent += " You play " + labels[state.game] + ".";
        if (state.result === null && state.game === "chess" &&
            rules.boardGames.inCheck(state.board, rules.boardGames.playerColor(state, state.turn)))
          el("gameStatus").textContent += " Check.";
        if (state.game === "checkers" && state.chain >= 0)
          el("gameStatus").textContent += " Continue the jump.";
        if (boardHadFocus) {
          const target = board.querySelector(".selected-square:not(:disabled)") ||
            board.querySelector("button:not(:disabled)");
          (target || board).focus();
        }
      } else {
        if (state.game === "questions")
          el("gameStatus").textContent += role === state.first ? " You are the thinker." : " You are the guesser.";
        actions.hidden = false; history.hidden = false; renderParty();
      }
    }
    el("gameInvite").addEventListener("click", () => {
      const game = el("gameSelect").value;
      if (outgoing || incoming || (state && state.result === null) || !Object.hasOwn(rules.games, game)) return;
      const invite = { id: randomId(), game };
      if (send({ t: "invite", ...invite })) { outgoing = invite; notice = ""; render(); }
    });
    el("gameAccept").addEventListener("click", () => {
      if (incoming && send({ t: "accept", id: incoming.id })) start(incoming, 3 - role);
    });
    el("gameDecline").addEventListener("click", () => {
      if (incoming) send({ t: "decline", id: incoming.id });
      incoming = null; notice = "Invitation declined."; render();
    });
    el("gameCancel").addEventListener("click", () => {
      if (outgoing) send({ t: "cancel", id: outgoing.id });
      outgoing = null; notice = "Invitation cancelled."; render();
    });
    el("gameQuit").addEventListener("click", () => {
      if (incoming || outgoing) return;
      if (roundId) send({ t: "quit", id: roundId });
      state = null; roundId = null; selected = -1; notice = "Game ended."; render();
    });
    function detach() {
      if (channel) {
        channel.onopen = channel.onclose = channel.onmessage = null;
        channel.close();
      }
      channel = null; role = 0; state = null; roundId = null; last = null;
      incoming = outgoing = null; selected = -1; received = 0;
      notice = "Connect to a guest to play."; render();
    }
    function bind(c, player) {
      if (channel || ![1, 2].includes(player) || c.label !== "impulse-games" || !c.ordered) {
        c.close(); return;
      }
      channel = c; role = player;
      c.onopen = () => { notice = "Ready to invite a guest."; render(); };
      c.onclose = detach;
      c.onmessage = receive;
      if (c.readyState === "open") { notice = "Ready to invite a guest."; render(); }
    }
    render();
    return { bind, detach };
  }
  window.ImpulseGameUI = { create };
})();
