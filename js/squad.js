/* Math Battle — accounts: logging in, and saving progress in the owner's Google Sheet.
 *
 * Setup: scoreboard/SETUP.md. While SCOREBOARD_URL is empty this is off: nothing leaves the
 * device, there is no login screen, and players simply enlist by name.
 *
 * When it is on, the game opens on "Who is playing?". A player is a name and a six-digit PIN they
 * choose. Those two bring the same soldier up on any device. Soldiers already on this device
 * continue without a PIN until they log out. Only they are listed, never everyone on the sheet,
 * because the website is public.
 *
 * Sent per soldier: name, PIN, rank, points, medals, the character's gear and look, and for each
 * battle the mission, result, time and topic scores. No answers, no e-mail, no location.
 *
 * Progress is always kept on the device first, so a battle never waits for a connection. Battles
 * carry `sent: 1` once the sheet has them (-1 if it refused one for good).
 */
(function (root) {
  "use strict";

  var SCOREBOARD_URL = "https://script.google.com/macros/s/AKfycbyHr_gj2Gmdw5G4aH_9Qct-HvBdxHGDV2rIbDJZPvPBJj_TxkN8FYW_qtsyROFM5y8P/exec";

  var BATCH = 50, RETRY_MS = 60000, SETTLE_MS = 4000;
  var NO_LINE = "No connection. Try again when you are online.";
  var Record = null, listeners = [], busy = false, again = false, timer = null, changed = null, enter = null, clash = false;

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function on() { return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(SCOREBOARD_URL); }
  function tell(state) { listeners.forEach(function (f) { f(state); }); }
  function saves(p) { return !!p && !!p.code && !p.refused; }

  function plain(pin) { return pin.toUpperCase().replace(/[^A-Z0-9]/g, ""); }
  // What is wrong with a new PIN, or "".
  function pinTrouble(pin) {
    if (!/^\d{6}$/.test(pin)) return "A PIN is 6 numbers";
    if (/^(\d)\1+$/.test(pin) || "01234567890".indexOf(pin) >= 0 || "09876543210".indexOf(pin) >= 0) return "That PIN is too easy to guess. Mix the numbers up.";
    return "";
  }

  function ask(body) {
    // text/plain keeps this a simple request, which a Google script can answer directly.
    return fetch(SCOREBOARD_URL, {
      method: "POST", credentials: "omit", referrerPolicy: "no-referrer",
      headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body)
    }).then(function (r) { if (!r.ok) throw new Error("offline"); return r.json(); });
  }

  /* ───────── Saving ───────── */

  // Sends what is new for every soldier with a PIN, one after another.
  function send() {
    if (!on()) return;
    if (busy) { again = true; return; }
    clearTimeout(timer); timer = null;
    busy = true;
    var queue = Record.players().filter(saves).map(function (p) { return p.id; }), failed = false;
    clash = false;
    if (queue.length) tell("saving");
    (function next() {
      var id = queue.shift();
      if (!id) {
        busy = false;
        if (failed) { tell("waiting"); timer = setTimeout(send, RETRY_MS); }
        else if (again) { again = false; send(); }
        else tell(clash ? "taken" : "saved");
        return;
      }
      save(id, 0).catch(function () { failed = true; }).then(next);
    })();
  }

  // Resolves to "" when saved, or to what the sheet objects to: "name" (taken) or "code" (wrong PIN).
  function save(id, round) {
    var batch = Record.outbox(id, BATCH);
    if (!batch) return Promise.resolve("");              // the soldier is gone
    return ask({ act: "sync", player: batch.player, battles: batch.battles, have: batch.have, seen: batch.seen }).then(function (r) {
      if (!Record.byId(id)) return "";
      if (r && (r.error === "code" || r.error === "name")) {
        Record.setPlayer(id, { refused: r.error });
        changed();
        return r.error;
      }
      if (!r || !r.ok || !Array.isArray(r.saved)) throw new Error("refused");
      Record.setPlayer(id, { was: "" });
      Record.delivered(id, batch.battles, r.saved, r.rejected || []);
      if (r.player) Record.setPlayer(id, { name: r.player.name, at: r.player.at }, r.player.hero);
      var more = Array.isArray(r.battles) && Record.merge(id, r.battles);
      if (r.player || r.battles) changed();
      if (r.taken) clash = true;
      // `more`: the sheet has lost battles this device still has, so they go again.
      if (round < 60 && (more || Record.outbox(id, 1).battles.length) && (r.saved.length || more && !round)) return save(id, round + 1);
      return "";
    });
  }
  // After a change of name or gear: wait a moment, so trying on five hats is one save.
  function soon() { if (on()) { clearTimeout(timer); timer = setTimeout(send, SETTLE_MS); } }

  /* ───────── Log in, new player, log out ───────── */

  // Each resolves to {id} or {error: text}.
  function login(name, pin) {
    pin = plain(pin);
    if (!name) return Promise.resolve({ error: "Type your name" });
    if (pin.length !== 6) return Promise.resolve({ error: "A PIN is 6 numbers" });
    return ask({ act: "load", name: name, code: pin }).then(function (r) {
      if (r && r.ok) return Record.install(r.player, r.battles);
      return { error: r && r.error === "wait" ? "Too many wrong tries. Wait 10 minutes and try again."
        : r && r.error === "nomatch" ? "No player has that name and PIN. Check both. If you forgot your PIN, ask the person who shared the game." : "That did not work. Try again in a minute." };
    }, function () { return { error: NO_LINE }; });
  }

  function join(name, pin) {
    var trouble = !name ? "Type a name" : pinTrouble(pin);
    if (trouble) return Promise.resolve({ error: trouble });
    var made = Record.create(name, { code: pin });
    if (made.error) return Promise.resolve(made);
    return save(made.id, 0).then(function (trouble) {
      if (!trouble) return made;
      Record.forget(made.id);
      return { error: "Someone already has that name. Add a letter or number, or log in if it is yours." };
    }, function () { return made; });                    // no connection: play now, it is saved later
  }

  // Takes a soldier off this device, but only once the sheet has everything.
  function logout(id) {
    return save(id, 0).then(function (trouble) {
      if (trouble || Record.outbox(id, 1).battles.length) return { error: "Some battles are not saved online yet, so logging out would lose them." };
      Record.forget(id);
      return { id: id };
    }, function () { return { error: "No connection. Log out when you are online, so nothing is lost." }; });
  }

  /* ───────── "Who is playing?" screen ───────── */

  var form = null;                                       // "login" or "join" while a form is open

  function showLogin(mode, name) {
    var list = Record.players(), box = $("who-list");
    form = mode || null;
    $("who-home").hidden = !!form;
    $("who-form").hidden = !form;
    $("who-title").textContent = form === "login" ? "Log in" : form === "join" ? "New player" : "Who is playing?";
    if (form) {
      $("who-text").textContent = form === "login" ? "Type the name and PIN you chose before."
        : "Choose a name and a PIN. With them you can play on any phone or computer. Your name, results and character are saved in the Google Sheet of the person who shared this game, so a nickname is best.";
      $("who-pin-label").textContent = form === "login" ? "PIN" : "Choose a PIN (6 numbers)";
      $("who-hint").hidden = form === "login";
      $("who-ok").textContent = form === "login" ? "Log in" : "Create player";
      $("who-name").value = name || ""; $("who-pin").value = "";
      message("");
      wait(false);
      $(name ? "who-pin" : "who-name").focus();
      return;
    }
    $("who-text").textContent = list.length ? "Pick yourself, or log in with your name and PIN." : "Log in if you have played before, or make a new player.";
    box.innerHTML = "";
    box.hidden = !list.length;
    list.forEach(function (p) {
      var c = root.MathHonours.career(Record.log(p.id)), b = el("button", "who-card"), pic = el("span", "who-pic"), words = el("span", "who-words");
      b.type = "button";
      pic.innerHTML = root.MathHero.figure(root.MathHero.choices(p.id, c), c);   // built from constants, no player text
      words.appendChild(el("strong", "", p.name));
      words.appendChild(el("span", "", c.rank.name + " · " + root.MathHonours.num(c.merit) + " points"));
      words.appendChild(el("em", "", "Continue"));
      b.setAttribute("aria-label", "Continue as " + p.name + ", " + c.rank.name);
      b.appendChild(pic); b.appendChild(words);
      b.addEventListener("click", function () { Record.choose(p.id); enter(false); });
      box.appendChild(b);
    });
  }
  function message(text) { $("who-msg").textContent = text; }
  function wait(yes) { $("who-ok").disabled = yes; $("who-back").disabled = yes; }

  function submitLogin(e) {
    e.preventDefault();
    if ($("who-ok").disabled) return;
    var mode = form, name = $("who-name").value.replace(/\s+/g, " ").trim(), pin = $("who-pin").value.trim();
    wait(true);
    message(mode === "login" ? "Looking for your soldier…" : "Creating your player…");
    (mode === "login" ? login : join)(name, pin).then(function (r) {
      if (form !== mode) return;
      wait(false);
      message(r.error || "");
      if (r.error) return;
      form = null;
      changed();
      enter(mode === "join");
      send();
    });
  }

  /* ───────── PIN dialog: see it, change it, or set one for a soldier from before ───────── */

  var dialog = null;                                     // {mode: "pin" | "offer", id}

  function open(mode, id) {
    var p = Record.byId(id);
    dialog = { mode: mode, id: id };
    $("code-title").textContent = mode === "pin" ? "Your PIN" : "Save your progress online?";
    $("code-text").textContent = mode === "pin" ? "With your name, " + p.name + ", and this PIN you can log in on any phone or computer."
      : p.name + "'s progress is only in this browser now. Choose a PIN to open it on any phone or computer, and to keep it safe if this browser is cleared. The name, results and character are saved in the Google Sheet of the person who shared this game.";
    $("code-big").hidden = mode !== "pin";
    $("code-big").textContent = mode === "pin" ? p.code : "";
    $("code-label").textContent = mode === "pin" ? "New PIN, if you want to change it" : "Choose a PIN (6 numbers)";
    $("code-pin").value = "";
    $("code-msg").textContent = "";
    $("code-msg").classList.remove("is-good");
    $("code-ok").textContent = mode === "pin" ? "Change PIN" : "Yes, save it";
    $("code-other").textContent = mode === "pin" ? "Close" : "Not now";
    $("code-modal").hidden = false;
    $(mode === "pin" ? "code-other" : "code-pin").focus();
  }
  function close() { $("code-modal").hidden = true; dialog = null; }

  function submitPin(e) {
    e.preventDefault();
    var pin = $("code-pin").value.trim(), trouble = pinTrouble(pin), d = dialog, p = Record.byId(d.id);
    if (trouble) { $("code-msg").textContent = trouble; $("code-msg").classList.remove("is-good"); return; }
    if (d.mode === "pin") {
      // Until the sheet has confirmed an earlier change it still holds the older PIN.
      if (pin !== p.code) Record.setPlayer(d.id, { code: pin, was: p.was || p.code });
      open("pin", d.id);
      $("code-msg").textContent = "Your new PIN is " + pin;
      $("code-msg").classList.add("is-good");
    } else {
      Record.setPlayer(d.id, { code: pin, offline: false, refused: "" });
      close();
    }
    changed();
    send();
  }
  function other() {
    if (dialog.mode === "offer") Record.setPlayer(dialog.id, { offline: true });
    close();
    changed();
  }

  /* ───────── The line under the soldier picker ───────── */

  function paint() {
    var p = on() ? Record.current() : null;
    $("online").hidden = !p;
    $("soldier-new").textContent = on() ? "Switch player" : "New soldier";
    if (!p) return;
    $("online-pin").textContent = saves(p) ? "My PIN" : p.refused === "name" ? "Choose another name" : p.refused ? "Log in again" : "Save my progress online";
    $("online-out").hidden = !saves(p);
    if (p.refused) $("online-state").textContent = p.refused === "name" ? "Someone else has this name, so it is not saved online." : "Your PIN was changed, so it is not saved online.";
    else if (!p.code) $("online-state").textContent = "";
  }

  function pressPin() {
    var p = Record.current();
    if (saves(p)) open("pin", p.id);
    else if (p.refused === "name") Record.askName({ rename: p.id, then: function () { Record.setPlayer(p.id, { refused: "" }); changed(); send(); } });
    else if (p.refused) enter("login", p.name);
    else open("offer", p.id);
  }
  function pressOut() {
    var p = Record.current(), btn = $("online-out");
    btn.disabled = true;
    $("online-state").textContent = "Saving, then logging out…";
    logout(p.id).then(function (r) {
      btn.disabled = false;
      if (r.error) { $("online-state").textContent = r.error; return; }
      changed();
      enter("home");
    });
  }

  // after(what, name): false = carry on to the game, true = a new player, "home" / "login" = show this screen.
  function init(record, onChange, after) {
    Record = record; changed = onChange; enter = after;
    $("who-login").addEventListener("click", function () { showLogin("login"); });
    $("who-join").addEventListener("click", function () { showLogin("join"); });
    $("who-back").addEventListener("click", function () { showLogin(); });
    $("who-form").addEventListener("submit", submitLogin);
    $("code-form").addEventListener("submit", submitPin);
    $("code-other").addEventListener("click", other);
    $("code-modal").addEventListener("keydown", function (e) { if (e.key === "Escape" && dialog) other(); });
    $("online-pin").addEventListener("click", pressPin);
    $("online-out").addEventListener("click", pressOut);
    window.addEventListener("online", send);
    paint();
  }

  root.MathSquad = {
    on: on, init: init, send: send, soon: soon, paint: paint, showLogin: showLogin, saves: saves,
    listen: function (f) { listeners.push(f); },
    // Once per soldier from before this was on.
    offer: function () { var p = on() && Record.current(); if (p && !p.code && !p.offline) open("offer", p.id); }
  };
})(window);
