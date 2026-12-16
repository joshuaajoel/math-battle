/* Math Battle — saves progress online, in the Google Sheet of whoever shares the game.
 *
 * Setup: scoreboard/SETUP.md. While SCOREBOARD_URL is empty this is off, nothing ever leaves the
 * device, and none of it shows in the game.
 *
 * When it is on, each soldier has a player code. The name and code together bring the same soldier
 * up on another device, or back after a browser was cleared. New soldiers get a code when they
 * enlist. Soldiers from before are asked first, and can say no.
 *
 * Sent per soldier: name, code, rank, points, medals, the character's gear and look, and for each
 * battle the mission, result, time and topic scores. No answers, no e-mail, no location.
 *
 * Progress is always kept on the device first, so the game never waits for a connection. Battles
 * carry `sent: 1` once the sheet has them (-1 if it refused one for good).
 */
(function (root) {
  "use strict";

  var SCOREBOARD_URL = "https://script.google.com/macros/s/AKfycbyHr_gj2Gmdw5G4aH_9Qct-HvBdxHGDV2rIbDJZPvPBJj_TxkN8FYW_qtsyROFM5y8P/exec";

  var BATCH = 50, RETRY_MS = 60000, SETTLE_MS = 4000;
  var LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";      // no 0, O, 1, I or L, which look alike
  var Record = null, listeners = [], busy = false, again = false, timer = null, changed = null;

  function $(id) { return document.getElementById(id); }
  function on() { return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(SCOREBOARD_URL); }
  function tell(state) { listeners.forEach(function (f) { f(state); }); }

  function newCode() {
    var out = "", pick = new Uint32Array(6);
    crypto.getRandomValues(pick);
    for (var i = 0; i < 6; i++) out += LETTERS[pick[i] % LETTERS.length];
    return out;
  }
  function showCode(code) { return code.slice(0, 3) + "-" + code.slice(3); }

  function ask(body) {
    // text/plain keeps this a simple request, which a Google script can answer directly.
    return fetch(SCOREBOARD_URL, {
      method: "POST", credentials: "omit", referrerPolicy: "no-referrer",
      headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body)
    }).then(function (r) { if (!r.ok) throw new Error("offline"); return r.json(); });
  }

  /* ───────── Saving ───────── */

  // Sends what is new for every soldier with a code, one after another.
  function send() {
    if (!on()) return;
    if (busy) { again = true; return; }
    clearTimeout(timer); timer = null;
    busy = true;
    var queue = Record.players().filter(function (p) { return p.code && !p.refused; }).map(function (p) { return p.id; });
    var failed = false;
    if (queue.length) tell("saving");
    (function next() {
      var id = queue.shift();
      if (!id) {
        busy = false;
        if (failed) { tell("waiting"); timer = setTimeout(send, RETRY_MS); }
        else if (again) { again = false; send(); }
        else tell("saved");
        return;
      }
      save(id, 0).catch(function () { failed = true; }).then(next);
    })();
  }

  function save(id, round) {
    var batch = Record.outbox(id, BATCH);
    if (!batch) return Promise.resolve();                // the soldier is gone
    return ask({ act: "sync", player: batch.player, battles: batch.battles, have: batch.have, seen: batch.seen }).then(function (r) {
      if (r && r.error === "code") { Record.setPlayer(id, { refused: true }); return; }
      if (!r || !r.ok || !Array.isArray(r.saved)) throw new Error("refused");
      Record.delivered(id, batch.battles, r.saved, r.rejected || []);
      if (r.player) Record.setPlayer(id, { name: r.player.name, at: r.player.at }, r.player.hero);
      var more = Array.isArray(r.battles) && Record.merge(id, r.battles);
      if (r.player || r.battles) changed();
      // `more`: the sheet has lost battles this device still has, so they go again.
      if (round < 60 && (more || Record.outbox(id, 1).battles.length) && (r.saved.length || more && !round)) return save(id, round + 1);
    });
  }
  // After a change of name or gear: wait a moment, so trying on five hats is one save.
  function soon() { if (on()) { clearTimeout(timer); timer = setTimeout(send, SETTLE_MS); } }

  /* ───────── Loading on another device ───────── */

  // Resolves to {id} or {error: text}.
  function load(name, code) {
    code = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!name) return Promise.resolve({ error: "Enter your name" });
    if (code.length !== 6) return Promise.resolve({ error: "A player code has 6 letters and numbers" });
    return ask({ act: "load", name: name, code: code }).then(function (r) {
      if (r && r.ok) return Record.install(r.player, r.battles);
      return { error: r && r.error === "wait" ? "Too many wrong tries. Wait 10 minutes and try again."
        : r && r.error === "nomatch" ? "No player has that name and code. Check both." : "That did not work. Try again in a minute." };
    }, function () { return { error: "No connection. Try again when you are online." }; });
  }

  /* ───────── Dialogs ───────── */

  var dialog = null;                                     // {mode, id, then}

  function open(mode, id, then) {
    var p = id && Record.byId(id);
    dialog = { mode: mode, id: id, then: then };
    $("code-title").textContent = { show: "Your player code", offer: "Save your progress online?", load: "Load my progress" }[mode];
    $("code-text").textContent = mode === "show" ? "Write it down. With your name and this code, " + p.name + "'s progress opens on any phone or computer."
      : mode === "offer" ? p.name + "'s progress is only in this browser now. Online, it can be opened on any phone or computer, and it is safe if this browser is cleared. The name, battle results and character are saved in the Google Sheet of the person who shared this game."
      : "Type the name and player code you used before.";
    $("code-big").hidden = mode !== "show";
    $("code-big").textContent = mode === "show" ? showCode(p.code) : "";
    $("code-fields").hidden = mode !== "load";
    $("code-name").value = ""; $("code-code").value = "";
    $("code-msg").textContent = "";
    $("code-ok").textContent = { show: "I wrote it down", offer: "Yes, save it", load: "Load" }[mode];
    $("code-ok").disabled = false;
    $("code-other").textContent = { show: "Copy", offer: "Not now", load: "Cancel" }[mode];
    $("code-modal").hidden = false;
    $(mode === "load" ? "code-name" : "code-ok").focus();
  }
  function close() {
    var then = dialog && dialog.then;
    $("code-modal").hidden = true;
    dialog = null;
    if (then) then();
  }

  function submit(e) {
    e.preventDefault();
    var d = dialog;
    if (!d || $("code-ok").disabled) return;
    if (d.mode === "show") { close(); return; }
    if (d.mode === "offer") { enrol(d.id); open("show", d.id, d.then); send(); return; }
    $("code-ok").disabled = true;
    $("code-msg").textContent = "Looking…";
    load($("code-name").value.replace(/\s+/g, " ").trim(), $("code-code").value).then(function (r) {
      if (dialog !== d) return;
      $("code-ok").disabled = false;
      if (r.error) { $("code-msg").textContent = r.error; return; }
      close();
      changed();
      send();
    });
  }
  function other() {
    var d = dialog;
    if (d.mode === "show") {
      var text = showCode(Record.byId(d.id).code);
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(
        function () { $("code-msg").textContent = "Copied"; }, function () { $("code-msg").textContent = "Copying is not possible here. Write it down instead."; });
      return;
    }
    if (d.mode === "offer") Record.setPlayer(d.id, { offline: true });
    close();
    changed();
  }

  function enrol(id) { Record.setPlayer(id, { code: newCode(), offline: false, refused: false }); changed(); }

  function init(record, onChange) {
    Record = record;
    changed = onChange;
    $("code-form").addEventListener("submit", submit);
    $("code-other").addEventListener("click", other);
    $("code-modal").addEventListener("keydown", function (e) { if (e.key === "Escape" && dialog) { if (dialog.mode === "show") close(); else other(); } });
    $("online-load").addEventListener("click", function () { open("load"); });
    $("online-code").addEventListener("click", function () {
      var p = Record.current();
      if (p.code && !p.refused) open("show", p.id); else open("offer", p.id);
    });
    window.addEventListener("online", send);
    paint();
  }
  // The line under the soldier picker.
  function paint() {
    var p = on() ? Record.current() : null, saved = p && p.code && !p.refused;
    $("online").hidden = !on();
    $("online-code").hidden = !p;
    $("online-code").textContent = saved ? "Show my player code" : "Save my progress online";
  }

  root.MathSquad = {
    on: on, init: init, send: send, soon: soon, paint: paint,
    listen: function (f) { listeners.push(f); },
    // Called when a soldier enlists: gives them a code and shows it, then carries on.
    welcome: function (id, then) { enrol(id); send(); open("show", id, then); },
    // Once per soldier from before this was on.
    offer: function () { var p = on() && Record.current(); if (p && !p.code && !p.offline) open("offer", p.id); }
  };
})(window);
