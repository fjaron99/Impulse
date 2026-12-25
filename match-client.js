/* Optional invitation-only matching. All network calls stay on this origin. */
(function () {
  "use strict";
  const el = id => document.getElementById(id);
  const endpoint = path => new URL("./api/" + path, window.location.href).href;

  function create(hooks) {
    let active = null;
    let available = false;
    const message = text => { el("matchStatus").textContent = text; };

    async function request(path, body, token, signal) {
      const controller = new AbortController();
      const abort = () => controller.abort();
      if (signal) {
        if (signal.aborted) abort();
        else signal.addEventListener("abort", abort, { once: true });
      }
      const timeout = setTimeout(abort, 10000);
      try {
        const headers = { "Content-Type": "application/json" };
        if (token) headers.Authorization = "Bearer " + token;
        const response = await fetch(endpoint(path), {
          method: "POST", headers, body: JSON.stringify(body), signal: controller.signal,
          mode: "same-origin", credentials: "omit", cache: "no-store", redirect: "error"
        });
        const data = await response.json();
        if (!response.ok) {
          const error = new Error(data.error || "Matching request failed.");
          error.status = response.status;
          throw error;
        }
        return data;
      } finally {
        clearTimeout(timeout);
        if (signal) signal.removeEventListener("abort", abort);
      }
    }

    function closeToken(token) {
      if (!token) return;
      fetch(endpoint("session/close"), {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: "{}", mode: "same-origin", credentials: "omit", redirect: "error", keepalive: true
      }).catch(() => {});
    }

    function refresh() {
      el("matchJoin").disabled = Boolean(active || hooks.current());
      el("matchCancel").hidden = !active;
      el("betaInvite").disabled = Boolean(active);
      el("matchConsent").disabled = Boolean(active);
      el("useRelay").disabled = Boolean(active);
      el("matchReportForm").hidden = !active || !active.matchId ||
        !hooks.current() || (!active.paused && hooks.current().peer?.connectionState !== "connected");
    }

    function stop(reason) {
      const old = active;
      if (!old) { refresh(); return; }
      active = null;
      if (old) { old.abort.abort(); closeToken(old.token); }
      el("betaInvite").value = "";
      el("matchConsent").checked = false;
      el("matchReportNote").value = "";
      message(reason || "Matching is off until you join.");
      refresh();
      hooks.controls();
    }

    async function negotiate(m, state) {
      const s = hooks.current();
      if (!s || active !== m) return;
      if (m.matchId && m.matchId !== state.match_id) throw new Error("Match changed unexpectedly.");
      m.matchId = state.match_id;
      refresh();
      if (state.role === "offer" && !m.sent) {
        const signal = await hooks.prepareOffer(s);
        if (active !== m || hooks.current() !== s) return;
        await sendSignal(m, signal);
        m.sent = true;
      } else if (state.role === "answer" && state.signal && !m.sent) {
        const signal = await hooks.prepareAnswer(s, state.signal);
        if (active !== m || hooks.current() !== s) return;
        await sendSignal(m, signal);
        m.sent = true;
      } else if (state.role === "offer" && state.signal && !m.remoteSet) {
        await hooks.acceptAnswer(s, state.signal);
        m.remoteSet = true;
      }
    }

    async function sendSignal(m, signal) {
      for (let attempt = 0; ; attempt++) {
        try {
          return await request("match/signal", { match_id: m.matchId, signal }, m.token, m.abort.signal);
        } catch (error) {
          if (error.status || attempt >= 2 || active !== m) throw error;
          await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
        }
      }
    }

    async function poll(m) {
      let failures = 0;
      while (active === m) {
        let state;
        try {
          state = await request("match/status", {}, m.token, m.abort.signal);
          if (active !== m) return;
          failures = 0;
        } catch (error) {
          if (active !== m) return;
          failures++;
          if (error.status || failures >= 3) { hooks.end(error.message || "Matching connection failed."); return; }
          message("Connection interrupted. Retrying.");
          await new Promise(resolve => setTimeout(resolve, 1500));
          continue;
        }
        try {
          if (state.state === "ended") { hooks.end(state.reason || "Match ended."); return; }
          if (state.state === "matched") {
            if (!m.paused) {
              message(hooks.current()?.peer?.connectionState === "connected"
                ? "Connected to your beta partner." : "Match found. Connecting privately.");
              await negotiate(m, state);
            }
          } else if (state.state === "waiting") message("Waiting for another opted-in participant.");
        } catch (error) {
          if (active !== m) return;
          hooks.end(error.message || "Could not connect the match.");
          return;
        }
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
    }

    async function join() {
      if (!available || active || hooks.current()) return;
      const invite = el("betaInvite").value.trim();
      if (!invite || !el("matchConsent").checked) {
        message("Enter your beta invitation and confirm consent first.");
        return;
      }
      const m = { abort: new AbortController(), token: null, matchId: null, sent: false, remoteSet: false };
      active = m;
      refresh();
      hooks.controls();
      message("Checking invitation.");
      try {
        const login = await request("session", { invite, use_relay: el("useRelay").checked }, null, m.abort.signal);
        if (active !== m) { closeToken(login.token); return; }
        m.token = login.token;
        el("betaInvite").value = "";
        const s = await hooks.start(login.ice_server);
        if (active !== m) return;
        if (!s) { hooks.end("Camera setup was cancelled."); return; }
        await request("match/join", {}, m.token, m.abort.signal);
        if (active === m) { message("Waiting for another opted-in participant."); poll(m); }
      } catch (error) {
        if (active === m) hooks.end(error.message || "Could not join matching.");
      }
    }

    async function block() {
      const m = active;
      if (!m || !m.matchId || m.action) return;
      m.action = true;
      m.paused = true;
      hooks.pause();
      try {
        await request("match/block", { match_id: m.matchId }, m.token, m.abort.signal);
        if (active === m) hooks.blockLocal("Connection blocked for future beta matches.");
      } catch (_) {
        if (active === m) hooks.blockLocal("Connection blocked in this tab. The server could not save the block.");
      } finally { m.action = false; }
    }

    async function report(event) {
      event.preventDefault();
      const m = active;
      if (!m || !m.matchId || m.action) return;
      m.action = true;
      m.paused = true;
      hooks.pause();
      try {
        const result = await request("match/report", {
          match_id: m.matchId, category: el("matchReportCategory").value,
          note: el("matchReportNote").value
        }, m.token, m.abort.signal);
        if (active === m) hooks.blockLocal("Report submitted and connection blocked. Reference " + result.report_id + ".");
      } catch (error) {
        if (active === m) message("Report could not be submitted. " + error.message);
      } finally { m.action = false; }
    }

    el("matchJoin").addEventListener("click", join);
    el("matchCancel").addEventListener("click", () => hooks.end("Matching ended. Camera and microphone are off."));
    el("matchReportForm").addEventListener("submit", report);
    refresh();
    if (!/\.github\.io$/i.test(window.location.hostname) && /^https?:$/.test(window.location.protocol)) {
      fetch(endpoint("config"), { mode: "same-origin", credentials: "omit", redirect: "error", cache: "no-store" })
        .then(response => response.ok ? response.json() : null)
        .then(config => {
          if (!config || !config.matching_enabled) return;
          available = true;
          el("matchPanel").hidden = false;
          el("relayChoice").hidden = !config.relay_available;
        }).catch(() => {});
    }
    return { active: () => Boolean(active), hasMatch: () => Boolean(active && active.matchId), stop, refresh, block };
  }
  window.ImpulseMatch = { create };
})();
