/* Private two-person WebRTC calls. Signaling codes are exchanged out of band. */
(function () {
  "use strict";

  const MAX_CODE = 131072;
  const MAX_SDP = 95000;
  const BLOCK_KEY = "impulse.blockedConnectionKeys.v1";

  function peerFingerprints(sdp) {
    const keys = new Set();
    const pattern = /^a=fingerprint:sha-256 ((?:[0-9a-f]{2}:){31}[0-9a-f]{2})\r?$/gim;
    for (const match of String(sdp).matchAll(pattern)) keys.add(match[1].toUpperCase());
    return [...keys];
  }

  function validFingerprint(value) {
    return typeof value === "string" && /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(value);
  }

  function safetyNote(category, note, timestamp) {
    return ["Impulse private safety note", "Time: " + timestamp,
      "Category: " + String(category).slice(0, 80), "",
      String(note || "").trim().slice(0, 1000)].join("\n");
  }

  function makeConfig(allowStun) {
    return { iceServers: allowStun ? [{ urls: "stun:stun.l.google.com:19302" }] : [] };
  }

  function encodeSignal(description) {
    const json = JSON.stringify({ version: 1, type: description.type, sdp: description.sdp });
    const bytes = new TextEncoder().encode(json);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    const code = btoa(binary);
    if (code.length > MAX_CODE) throw new Error("Connection code is too large.");
    return code;
  }

  function parseSignal(input, expectedType) {
    const code = String(input || "").trim();
    if (!code || code.length > MAX_CODE || !/^[A-Za-z0-9+/]+={0,2}$/.test(code)) {
      throw new Error("Paste a valid connection code.");
    }
    let data;
    try {
      const bytes = Uint8Array.from(atob(code), c => c.charCodeAt(0));
      data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch (_) {
      throw new Error("The connection code could not be read.");
    }
    if (!data || data.version !== 1 || data.type !== expectedType ||
        typeof data.sdp !== "string" || data.sdp.length > MAX_SDP ||
        !data.sdp.startsWith("v=0")) {
      throw new Error("This is not a valid " + expectedType + " code.");
    }
    return { type: data.type, sdp: data.sdp };
  }

  function waitForIce(peer, signal, timeoutMs = 20000) {
    return new Promise((resolve, reject) => {
      let timer;
      const cleanup = () => {
        clearTimeout(timer);
        peer.removeEventListener("icegatheringstatechange", check);
        signal.removeEventListener("abort", abort);
      };
      const check = () => {
        if (peer.iceGatheringState === "complete") { cleanup(); resolve(); }
      };
      const abort = () => { cleanup(); reject(new Error("Connection cancelled.")); };
      peer.addEventListener("icegatheringstatechange", check);
      signal.addEventListener("abort", abort, { once: true });
      timer = setTimeout(() => {
        cleanup();
        reject(new Error("Connection setup timed out. Try again."));
      }, timeoutMs);
      if (signal.aborted) abort(); else check();
    });
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { makeConfig, encodeSignal, parseSignal, waitForIce, peerFingerprints,
      validFingerprint, safetyNote, MAX_CODE };
  }
  if (typeof document === "undefined") return;

  const el = id => document.getElementById(id);
  let session = null;
  let matchClient = null;
  let gameUi = null;
  const blockedKeys = new Set();
  try {
    const stored = JSON.parse(sessionStorage.getItem(BLOCK_KEY) || "[]");
    if (Array.isArray(stored)) stored.filter(validFingerprint).slice(-64).forEach(key => blockedKeys.add(key));
  } catch (_) { /* Blocking still works in memory if storage is unavailable. */ }
  function rememberBlocks() {
    try { sessionStorage.setItem(BLOCK_KEY, JSON.stringify([...blockedKeys])); } catch (_) {}
  }
  function checkPeer(description) {
    const keys = peerFingerprints(description.sdp);
    if (!keys.length) throw new Error("The connection code has no supported peer key.");
    if (keys.some(key => blockedKeys.has(key))) throw new Error("This connection is blocked in this tab.");
    return keys;
  }
  const help = message => { el("connectionHelp").textContent = message; };
  const status = message => { el("callStatus").textContent = message; };

  function updateControls() {
    const hasMedia = Boolean(session && session.stream && !session.ending);
    const connected = Boolean(session && session.channel && session.channel.readyState === "open");
    const busy = Boolean(session || (matchClient && matchClient.active()));
    el("createButton").disabled = busy;
    el("joinButton").disabled = busy;
    el("joinCode").disabled = busy;
    el("useStun").disabled = busy;
    el("endButton").disabled = !session;
    el("micButton").disabled = !hasMedia;
    el("cameraButton").disabled = !hasMedia || Boolean(session && (session.screenTrack || session.screenBusy));
    el("shareButton").disabled = !session || !session.peer ||
      session.peer.connectionState !== "connected" || Boolean(session.screenBusy);
    el("shareButton").textContent = session && session.screenTrack ? "Stop sharing" : "Share screen";
    el("shareButton").setAttribute("aria-pressed", String(Boolean(session && session.screenTrack)));
    el("blockButton").disabled = !session || !session.remoteKeys || !session.remoteKeys.length ||
      Boolean(matchClient && matchClient.hasMatch() && session.peer?.connectionState !== "connected");
    el("clearBlocksButton").disabled = !blockedKeys.size;
    el("messageInput").disabled = !connected;
    el("sendButton").disabled = !connected;
    if (matchClient) matchClient.refresh();
  }

  function endSession(message = "Call ended. Camera and microphone are off.") {
    const old = session;
    session = null;
    if (gameUi) gameUi.detach();
    if (matchClient) matchClient.stop(message);
    if (old) {
      old.abort.abort();
      if (old.channel) old.channel.close();
      if (old.peer) old.peer.close();
      if (old.screenTrack) old.screenTrack.stop();
      if (old.stream) old.stream.getTracks().forEach(track => track.stop());
    }
    for (const id of ["localVideo", "remoteVideo"]) {
      el(id).srcObject = null;
      el(id).hidden = true;
    }
    el("localPlaceholder").hidden = false;
    el("remotePlaceholder").hidden = false;
    el("audioButton").hidden = true;
    el("outgoingPanel").hidden = true;
    el("answerPanel").hidden = true;
    for (const id of ["outgoingCode", "answerCode", "joinCode", "messageInput"]) el(id).value = "";
    el("messages").replaceChildren();
    el("micButton").textContent = "Mute microphone";
    el("cameraButton").textContent = "Turn camera off";
    el("micButton").setAttribute("aria-pressed", "false");
    el("cameraButton").setAttribute("aria-pressed", "false");
    status("Ready");
    help(message);
    updateControls();
  }

  function addMessage(author, text) {
    const line = document.createElement("p");
    line.className = "call-message";
    line.textContent = author + ": " + text;
    const messages = el("messages");
    messages.appendChild(line);
    while (messages.children.length > 100) messages.firstElementChild.remove();
    messages.scrollTop = messages.scrollHeight;
  }

  function attachChannel(s, channel) {
    if (channel.label !== "impulse-chat" || s.channel) { channel.close(); return; }
    s.channel = channel;
    channel.onopen = () => { if (session === s) updateControls(); };
    channel.onclose = () => { if (session === s) updateControls(); };
    channel.onmessage = event => {
      if (session === s && typeof event.data === "string" && event.data.length <= 1000) {
        addMessage("Guest", event.data);
      }
    };
  }

  async function startSession(relay = null) {
    if (session) return null;
    if (!window.isSecureContext || !navigator.mediaDevices || typeof RTCPeerConnection === "undefined") {
      help("Video chat requires a supported browser on HTTPS or localhost.");
      return null;
    }
    const s = { abort: new AbortController(), peer: null, stream: null, channel: null,
      remoteKeys: [], screenTrack: null, screenBusy: false, cameraWasEnabled: true };
    session = s;
    updateControls();
    status("Starting");
    help("Waiting for camera and microphone permission.");
    const allowStun = el("useStun").checked;
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    if (session !== s) { stream.getTracks().forEach(track => track.stop()); return null; }
    s.stream = stream;
    el("localVideo").srcObject = stream;
    el("localVideo").hidden = false;
    el("localPlaceholder").hidden = true;
    const config = makeConfig(allowStun);
    if (relay) config.iceServers.push(relay);
    const peer = new RTCPeerConnection(config);
    s.peer = peer;
    stream.getTracks().forEach(track => peer.addTrack(track, stream));
    peer.ondatachannel = event => {
      if (session !== s) { event.channel.close(); return; }
      if (event.channel.label === "impulse-games") {
        if (gameUi && s.gameRole === 2) gameUi.bind(event.channel, 2);
        else event.channel.close();
      } else attachChannel(s, event.channel);
    };
    peer.ontrack = event => {
      if (session !== s) return;
      const remote = el("remoteVideo");
      if (event.streams[0]) remote.srcObject = event.streams[0];
      else {
        const media = remote.srcObject || new MediaStream();
        media.addTrack(event.track);
        remote.srcObject = media;
      }
      remote.hidden = false;
      el("remotePlaceholder").hidden = true;
      remote.play().catch(() => { if (session === s) el("audioButton").hidden = false; });
    };
    peer.onconnectionstatechange = () => {
      if (session !== s) return;
      updateControls();
      const state = peer.connectionState;
      if (state === "connected") { status("Connected"); help("Private call connected."); }
      else if (state === "failed") {
        status("Connection failed");
        help("The networks could not connect. End the call and try again with STUN enabled.");
      } else if (state === "disconnected") {
        status("Disconnected");
        help("Connection interrupted. Wait briefly or end the call.");
      } else if (state === "connecting") status("Connecting");
    };
    updateControls();
    return s;
  }

  function showCode(s, label, description) {
    if (session !== s) return;
    el("outgoingLabel").textContent = label;
    el("outgoingCode").value = encodeSignal(description);
    el("outgoingPanel").hidden = false;
  }

  function fail(error) {
    const message = error && error.name === "NotAllowedError"
      ? "Camera or microphone permission was denied."
      : (error && error.message) || "Connection setup failed.";
    endSession(message);
  }

  async function prepareOffer(s) {
    s.gameRole = 1;
    attachChannel(s, s.peer.createDataChannel("impulse-chat"));
    if (gameUi) gameUi.bind(s.peer.createDataChannel("impulse-games"), 1);
    await s.peer.setLocalDescription(await s.peer.createOffer());
    await waitForIce(s.peer, s.abort.signal);
    return { type: s.peer.localDescription.type, sdp: s.peer.localDescription.sdp };
  }

  async function prepareAnswer(s, offer) {
    if (!offer || offer.type !== "offer" || typeof offer.sdp !== "string") throw new Error("Invalid offer.");
    const keys = checkPeer(offer);
    s.gameRole = 2;
    await s.peer.setRemoteDescription(offer);
    s.remoteKeys = keys;
    updateControls();
    await s.peer.setLocalDescription(await s.peer.createAnswer());
    await waitForIce(s.peer, s.abort.signal);
    return { type: s.peer.localDescription.type, sdp: s.peer.localDescription.sdp };
  }

  async function acceptAnswer(s, answer) {
    if (!answer || answer.type !== "answer" || typeof answer.sdp !== "string") throw new Error("Invalid reply.");
    const keys = checkPeer(answer);
    await s.peer.setRemoteDescription(answer);
    if (session !== s) return;
    s.remoteKeys = keys;
    updateControls();
  }

  el("createButton").addEventListener("click", async () => {
    if (session || (matchClient && matchClient.active())) return;
    const starting = startSession();
    const attempt = session;
    try {
      const s = await starting;
      if (!s) return;
      const offer = await prepareOffer(s);
      if (session !== s) return;
      showCode(s, "Invitation code to share privately", offer);
      el("answerPanel").hidden = false;
      status("Waiting for guest");
      help("Send the invitation code to your guest, then paste their reply below.");
    } catch (error) { if (session === attempt && attempt) fail(error); }
  });

  el("joinButton").addEventListener("click", async () => {
    if (session || (matchClient && matchClient.active())) return;
    let offer;
    try {
      offer = parseSignal(el("joinCode").value, "offer");
      checkPeer(offer);
    }
    catch (error) { help(error.message); return; }
    const starting = startSession();
    const attempt = session;
    try {
      const s = await starting;
      if (!s) return;
      const answer = await prepareAnswer(s, offer);
      if (session !== s) return;
      showCode(s, "Reply code to send to the host", answer);
      status("Waiting for host");
      help("Send this reply code to the person who created the invitation.");
    } catch (error) { if (session === attempt && attempt) fail(error); }
  });

  el("answerButton").addEventListener("click", async () => {
    const s = session;
    if (!s || !s.peer || s.peer.signalingState !== "have-local-offer") return;
    let answer;
    try {
      answer = parseSignal(el("answerCode").value, "answer");
      checkPeer(answer);
    }
    catch (error) { help(error.message); return; }
    el("answerButton").disabled = true;
    try {
      await acceptAnswer(s, answer);
      if (session !== s) return;
      el("answerPanel").hidden = true;
      el("outgoingPanel").hidden = true;
      el("answerCode").value = "";
      el("outgoingCode").value = "";
      status("Connecting");
      help("Connecting to your guest.");
    } catch (error) {
      if (session === s) { help("The reply could not be accepted. Check the code and try again."); }
    } finally { el("answerButton").disabled = false; }
  });

  el("copyButton").addEventListener("click", async () => {
    const field = el("outgoingCode");
    try {
      if (!navigator.clipboard) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(field.value);
      help("Code copied. Share it privately.");
    } catch (_) {
      field.focus();
      field.select();
      help("Code selected. Copy it using your keyboard or device menu.");
    }
  });

  function toggleTrack(kind, button, onText, offText) {
    if (!session || !session.stream) return;
    const tracks = session.stream.getTracks().filter(track => track.kind === kind);
    if (!tracks.length) return;
    const enabled = !tracks[0].enabled;
    tracks.forEach(track => { track.enabled = enabled; });
    button.textContent = enabled ? onText : offText;
    button.setAttribute("aria-pressed", String(!enabled));
  }
  el("micButton").addEventListener("click", () =>
    toggleTrack("audio", el("micButton"), "Mute microphone", "Unmute microphone"));
  el("cameraButton").addEventListener("click", () =>
    toggleTrack("video", el("cameraButton"), "Turn camera off", "Turn camera on"));

  async function stopScreenShare(s) {
    if (session !== s || !s.screenTrack || s.screenBusy) return;
    s.screenBusy = true;
    updateControls();
    const track = s.screenTrack;
    track.onended = null;
    track.stop();
    try {
      const camera = s.stream.getVideoTracks()[0];
      camera.enabled = s.cameraWasEnabled;
      await s.videoSender.replaceTrack(camera);
      if (session !== s) return;
      s.screenTrack = null;
      el("localVideo").srcObject = s.stream;
      help("Screen sharing stopped. Your camera is restored.");
    } catch (_) {
      if (session === s) endSession("Could not restore the camera. The call was ended.");
    } finally {
      if (session === s) { s.screenBusy = false; updateControls(); }
    }
  }

  async function startScreenShare(s) {
    if (session !== s || s.screenBusy || s.screenTrack) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      help("Screen sharing is unavailable in this browser.");
      return;
    }
    const sender = s.peer.getSenders().find(item => item.track && item.track.kind === "video");
    if (!sender) { help("No video track is available to replace."); return; }
    s.screenBusy = true;
    updateControls();
    let display, track, cameraPaused = false;
    try {
      display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      track = display.getVideoTracks()[0];
      if (session !== s) { display.getTracks().forEach(item => item.stop()); return; }
      if (!track) throw new Error("No screen track.");
      s.screenTrack = track;
      s.videoSender = sender;
      await sender.replaceTrack(track);
      if (session !== s) { display.getTracks().forEach(item => item.stop()); return; }
      if (track.readyState === "ended") throw new Error("Screen sharing ended.");
      const camera = s.stream.getVideoTracks()[0];
      s.cameraWasEnabled = camera.enabled;
      camera.enabled = false;
      cameraPaused = true;
      el("localVideo").srcObject = new MediaStream([track]);
      track.onended = () => { stopScreenShare(s); };
      help("Screen sharing is active. Camera video sending is paused.");
    } catch (error) {
      if (display) display.getTracks().forEach(item => item.stop());
      if (session !== s) return;
      s.screenTrack = null;
      if (cameraPaused) s.stream.getVideoTracks()[0].enabled = s.cameraWasEnabled;
      if (track && sender.track === track) {
        try { await sender.replaceTrack(s.stream.getVideoTracks()[0]); }
        catch (_) { if (session === s) endSession("Could not restore the camera. The call was ended."); return; }
      }
      if (session === s) {
        el("localVideo").srcObject = s.stream;
        help(error.name === "NotAllowedError" ? "Screen sharing was cancelled or denied." : "Screen sharing could not start.");
      }
    } finally {
      if (session === s) { s.screenBusy = false; updateControls(); }
    }
  }

  el("shareButton").addEventListener("click", () => {
    const s = session;
    if (!s || !s.peer || s.peer.connectionState !== "connected") return;
    if (s.screenTrack) stopScreenShare(s); else startScreenShare(s);
  });
  function blockLocal(message) {
    if (!session) { endSession(message); return; }
    for (const key of session.remoteKeys) blockedKeys.add(key);
    while (blockedKeys.size > 64) blockedKeys.delete(blockedKeys.values().next().value);
    rememberBlocks();
    endSession(message || "Connection blocked in this tab. A new key can bypass this block.");
  }
  function pauseForSafetyAction() {
    const s = session;
    if (!s) return;
    s.ending = true;
    if (gameUi) gameUi.detach();
    if (s.channel) s.channel.close();
    if (s.peer) s.peer.close();
    if (s.screenTrack) s.screenTrack.stop();
    if (s.stream) s.stream.getTracks().forEach(track => track.stop());
    el("remoteVideo").srcObject = null;
    el("remoteVideo").hidden = true;
    el("remotePlaceholder").hidden = false;
    el("localVideo").srcObject = null;
    el("localVideo").hidden = true;
    el("localPlaceholder").hidden = false;
    status("Call paused");
    updateControls();
  }
  el("blockButton").addEventListener("click", () => {
    if (matchClient && matchClient.hasMatch()) matchClient.block();
    else blockLocal();
  });
  el("clearBlocksButton").addEventListener("click", () => {
    blockedKeys.clear();
    rememberBlocks();
    updateControls();
    help("Blocked connection keys were cleared in this tab.");
  });
  el("safetyForm").addEventListener("submit", event => {
    event.preventDefault();
    const note = safetyNote(el("safetyCategory").value, el("safetyNote").value, new Date().toISOString());
    const url = URL.createObjectURL(new Blob([note], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "impulse-safety-note.txt";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    el("safetyNote").value = "";
    help("Private note prepared for download. Nothing was sent.");
  });
  el("audioButton").addEventListener("click", async () => {
    try { await el("remoteVideo").play(); el("audioButton").hidden = true; }
    catch (_) { help("Your browser could not play guest audio."); }
  });
  el("endButton").addEventListener("click", () => endSession());
  el("messageForm").addEventListener("submit", event => {
    event.preventDefault();
    const input = el("messageInput");
    const message = input.value.trim();
    if (!message || !session || !session.channel || session.channel.readyState !== "open") return;
    try {
      session.channel.send(message);
      addMessage("You", message);
      input.value = "";
    } catch (_) { help("Message could not be sent."); }
  });
  if (window.ImpulseGameUI) gameUi = window.ImpulseGameUI.create();
  if (window.ImpulseMatch) {
    matchClient = window.ImpulseMatch.create({
      current: () => session, start: startSession, end: endSession,
      prepareOffer, prepareAnswer, acceptAnswer, blockLocal,
      pause: pauseForSafetyAction, controls: updateControls
    });
  }
  window.addEventListener("pagehide", () => {
    if (session || (matchClient && matchClient.active())) endSession();
  });
  updateControls();
})();
