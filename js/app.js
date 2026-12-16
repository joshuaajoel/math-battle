/* Math Battle — game engine. Plain script (no modules) so index.html works when opened directly. */
(function () {
  "use strict";

  var BANK = window.MATHBATTLE_BANK || {};
  var fmt = window.MathFmt.format;
  var Record = window.MathRecord;
  var Honours = window.MathHonours;
  var Hero = window.MathHero;
  var Combat = window.MathCombat;
  var UI = window.MathUI, Store = UI.Store, Sound = UI.Sound, calm = UI.calm;

  var TIERS = {
    easy: { label: "Easy", points: 100, brief: "Fundamental concepts and direct application." },
    medium: { label: "Medium", points: 150, brief: "Conceptual understanding and multi-step problem-solving." },
    hard: { label: "Hard", points: 250, brief: "Advanced application, analytical reasoning and challenging problems." },
    extreme: { label: "Extreme", points: 400, brief: "The toughest problems for this grade. Expect non-obvious strategies." },
    "super": { label: "Super Challenger", points: 1000, brief: "Advanced problems. Independent of grade." }
  };
  var TIER_ORDER = ["easy", "medium", "hard", "extreme"];

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function clock(ms) { var s = Math.floor(ms / 1000); return pad(Math.floor(s / 60)) + ":" + pad(s % 60); }
  function shuffle(list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* ───────── Canonical form of a typed answer ─────────
   * The built question files hold only fingerprints of the correct answers, so a typed answer
   * is first reduced to one canonical string: numbers become an exact fraction in lowest terms
   * ("0.75", "3/4" and "6/8" all give "n:3/4"), anything else becomes squeezed lower-case text.
   * tools/build.py does the same to the answers in the bank. */

  // Number words up to the thousands, so a young child may type "seven" or "twenty one".
  var UNITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
    "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
  var TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
  function wordsToNumber(s) {
    var words = s.replace(/-/g, " ").split(/\s+/).filter(function (w) { return w && w !== "and"; });
    if (!words.length) return NaN;
    var total = 0, current = 0;
    for (var i = 0; i < words.length; i++) {
      var w = words[i], u = UNITS.indexOf(w), t = TENS.indexOf(w);
      if (u >= 0) current += u;
      else if (t >= 2) current += t * 10;
      else if (w === "hundred") current = (current || 1) * 100;
      else if (w === "thousand") { total += (current || 1) * 1000; current = 0; }
      else return NaN;
    }
    return total + current;
  }

  var ZERO = BigInt(0), ONE = BigInt(1);
  function reduce(num, den) {
    if (den === ZERO) return null;
    if (den < ZERO) { num = -num; den = -den; }
    var a = num < ZERO ? -num : num, b = den, r;
    while (b !== ZERO) { r = a % b; a = b; b = r; }
    return a === ZERO ? [ZERO, ONE] : [num / a, den / a];
  }
  // "-2.375" -> [-2375n, 1000n]
  function decimalParts(str) {
    var m = /^([-+]?)(\d*)\.?(\d*)$/.exec(str);
    var num = BigInt((m[2] || "0") + m[3]), den = BigInt("1" + "0".repeat(m[3].length));
    return [m[1] === "-" ? -num : num, den];
  }
  // Reads 12, -3.5, 7/4, "1 1/2", 1,20,000, 40%, "seven" as an exact fraction; null otherwise.
  function toFraction(s) {
    if (/^[a-z][a-z\s-]*$/.test(s)) {
      var n = wordsToNumber(s);
      return isNaN(n) ? null : [BigInt(n), ONE];
    }
    var m = /^(-?)(\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(s);           // mixed number
    if (m) {
      var den = BigInt(m[4]), num = BigInt(m[2]) * den + BigInt(m[3]);
      return reduce(m[1] ? -num : num, den);
    }
    var t = s.replace(/\s+/g, "");
    if (/^[-+]?\d[\d,]*(\.\d+)?%?$/.test(t)) t = t.replace(/,/g, "");
    t = t.replace(/%$/, "");
    m = /^([-+]?\d*\.?\d+)\/([-+]?\d*\.?\d+)$/.exec(t);
    if (m) {
      var top = decimalParts(m[1]), bottom = decimalParts(m[2]);
      return reduce(top[0] * bottom[1], top[1] * bottom[0]);
    }
    if (/^[-+]?(\d+\.?\d*|\.\d+)$/.test(t)) { var d = decimalParts(t); return reduce(d[0], d[1]); }
    return null;
  }

  function stripUnits(s) { return s.replace(/\s*[a-z°₹][a-z0-9°²³^ .\/]*$/i, ""); }

  function canonAnswer(raw) {
    var s = String(raw).trim().toLowerCase().replace(/[−–—]/g, "-")
      .replace(/^[a-z]\s*=\s*/, "")               // "x = 8" counts as "8"
      .replace(/^[₹$]\s*/, "");
    var f = toFraction(s) || toFraction(stripUnits(s));
    if (f) return "n:" + f[0] + "/" + f[1];
    return "t:" + s.replace(/\s+/g, "").replace(/[×·]/g, "*").replace(/÷/g, "/");
  }

  /* ───────── Screens ───────── */

  var screens = ["setup", "battle", "debrief", "record", "profile", "login"];
  function show(name) {
    $("open-record").hidden = name === "battle" || name === "record" || name === "login";   // no leaving a battle by accident
    $("open-profile").hidden = name === "battle" || name === "profile" || name === "login";
    screens.forEach(function (s) { $("screen-" + s).classList.toggle("is-active", s === name); });
    window.scrollTo(0, 0);
  }

  /* ───────── Setup screen ───────── */

  var gradeSel = $("grade");
  for (var g = 1; g <= 12; g++) {
    var opt = document.createElement("option");
    opt.value = String(g);
    opt.textContent = "Grade " + g;
    gradeSel.appendChild(opt);
  }
  gradeSel.value = String(Store.get("grade", 6));

  function selectedTier() {
    var r = document.querySelector("input[name='tier']:checked");
    return r ? r.value : "easy";
  }
  var savedTier = document.querySelector("input[name='tier'][value='" + Store.get("tier", "easy") + "']");
  if (savedTier) savedTier.checked = true;

  function recordText(key) {
    var best = Record.best(key);
    return best ? Record.current().name + " · best " + best.hits + "/" + best.total : "";
  }

  function sizeOf(key) {
    var k = key.split("."), b = key === "super" ? BANK["super"] : (BANK[k[0]] || {})[k[1]];
    return b && b.items ? b.items.length : 10;
  }

  // What is still to be won on a mission, so the pull of the next star shows before the battle.
  function paintOffer(id, key, career) {
    var n = career.stars[key] || 0, box = $(id);
    var total = sizeOf(key), o = Honours.offer(career, key, total);
    box.innerHTML = "<span class='mini-stars'>" + Honours.starRow(n) + Honours.bolt(career.speed[key]) + "</span>";
    box.appendChild(document.createTextNode(career.closed[key] ? "Answers unlocked, so no more stars here."
      : !o ? "Everything on this mission is earned."
      : o.text + " +" + o.points + " points." + (o.kind === "star" && !career.speed[key]
        ? " Win inside " + Honours.minutes(Honours.limitMs(key, total)) + " for +" + Honours.starValue(key) + " more." : "")));
  }

  function paintCareer(career) {
    $("career").hidden = !Record.current();
    $("career-badge").innerHTML = Honours.insignia(career.rank);
    $("career-rank").textContent = career.rank.name;
    $("career-merit").textContent = Honours.num(career.merit) + " points · " + career.awards + (career.awards === 1 ? " medal" : " medals");
    $("career-fill").style.width = 100 * Honours.progress(career) + "%";
    $("career-next").textContent = Honours.toNext(career);
  }

  function refreshSetup() {
    var grade = gradeSel.value, tier = selectedTier();
    document.body.dataset.tier = tier;
    var bucket = (BANK[grade] || {})[tier];
    if (bucket && !bucket.items) bucket = null;
    var brief = $("brief");
    brief.classList.toggle("is-error", !bucket);
    $("brief-title").textContent = "Grade " + grade + " · " + TIERS[tier].label;
    $("brief-text").textContent = bucket
      ? TIERS[tier].brief
      : "Intel for this mission could not be loaded.";
    var unit = Combat.UNITS[tier];
    $("brief-unit").innerHTML = Combat.icon(tier);
    $("brief-foe").textContent = bucket ? bucket.items.length + " " + unit.many.toLowerCase() + ". " + unit.brief : "";
    $("brief-record").textContent = recordText(grade + "." + tier);
    $("start").disabled = !bucket;
    $("start").querySelector(".btn-sub").textContent = "Deploy · " + (bucket ? bucket.items.length : 0) + " targets";
    $("super").disabled = !(BANK["super"] && BANK["super"].items);
    $("super-record").textContent = recordText("super");
    var career = Record.career();
    paintCareer(career);
    window.MathSquad.paint();
    paintOffer("brief-merit", grade + "." + tier, career);
    paintOffer("super-merit", "super", career);
  }

  gradeSel.addEventListener("change", function () { Store.set("grade", +gradeSel.value); Sound.select(); refreshSetup(); });
  Array.prototype.forEach.call(document.querySelectorAll("input[name='tier']"), function (r) {
    r.addEventListener("change", function () { Store.set("tier", r.value); Sound.select(); refreshSetup(); });
  });

  $("command-form").addEventListener("submit", function (e) {
    e.preventDefault();
    startMission({ mode: "grade", grade: gradeSel.value, tier: selectedTier() });
  });
  $("super").addEventListener("click", function () { startMission({ mode: "super", tier: "super" }); });

  var soundBtn = $("sound-toggle");
  soundBtn.addEventListener("click", function () { Sound.toggle(); Sound.select(); });
  Sound.onToggle(function (on) {
    soundBtn.innerHTML = "<span class='wide-only'>Comms: </span><span class='slim-only'>Sound </span>" + (on ? "on" : "off");
    soundBtn.setAttribute("aria-pressed", String(on));
  });
  Array.prototype.forEach.call(document.querySelectorAll(".tier-unit"), function (n) { n.innerHTML = Combat.icon(n.dataset.unit); });

  /* ───────── Mission state ───────── */

  var S = null;        // current mission
  var ticker = null;

  // A bucket from the built files: {salt, items: [{q, t?, o? | fill, u?, h}], sealed, mac}.
  // Items carry no answers, only fingerprints (h); see js/unlock.js.
  function prepare(item, index) {
    var q = { index: index, q: item.q, t: item.t || null, u: item.u || "", kind: item.o ? "mcq" : "fill" };
    if (item.o) {
      q.options = shuffle(item.o.map(function (text, i) { return { text: text, id: i }; }));
    }
    return q;
  }

  function startMission(cfg) {
    var bucket = cfg.mode === "super" ? BANK["super"] : (BANK[cfg.grade] || {})[cfg.tier];
    if (!bucket || !bucket.items || !bucket.items.length) { refreshSetup(); return; }
    stopRewards();
    if (!Record.current()) { newPlayer(function () { startMission(cfg); }); return; }
    S = {
      cfg: cfg,
      bucket: bucket,
      key: cfg.mode === "super" ? "super" : cfg.grade + "." + cfg.tier,
      name: cfg.mode === "super" ? "Super Challenger" : "Grade " + cfg.grade + " · " + TIERS[cfg.tier].label,
      qs: shuffle(bucket.items.map(prepare)),          // a mission plays the whole bucket, in random order
      idx: 0, results: [], score: 0, streak: 0, bestStreak: 0, late: false, kit: Hero.kit(),
      t0: Date.now(), selected: null, intel: null, denials: 0
    };
    document.body.dataset.tier = cfg.tier;
    $("hud-mission").textContent = S.name;
    buildRange($("range"), S.qs.length);
    live.setup(stageSetup(true));
    $("range").setAttribute("aria-valuemax", String(S.qs.length));
    startClock();
    Sound.deploy();
    show("battle");
    renderQuestion();
    live.banner("Your turn", "mine");
    openFire();
  }

  /* ───────── The battle above the question (js/combat.js) ─────────
   * While the mission runs it plays the same for a right and a wrong answer. Only a skipped target
   * or an enemy gun that fired first costs shield here, because the player knows about those. */

  var live = Combat.create($("stage")), rerun = Combat.create($("stage-replay"));

  function stageSetup(guess) {
    var total = S.qs.length;
    return { guess: guess, tier: S.cfg.tier, total: total, kit: S.kit, pass: Honours.hitsFor(1, total), win: Honours.hitsFor(2, total) };
  }
  function known() {                           // what the player knows so far, as shield steps
    return S.results.map(function (r) { return { hit: r.skipped ? false : null, late: r.late }; });
  }
  function liveShield() {
    var sums = Combat.tally(known().concat([{ hit: null, late: S.late }]), S.kit, S.qs.length);
    return sums[sums.length - 1];
  }
  function openFire() {                        // the enemy's guns start loading for this target
    var mission = S;
    live.load(Honours.limitMs(S.key, 1) * S.kit.guns, function () {
      if (S !== mission) return;
      S.late = true;
      live.banner("Enemy fires first", "foe");
      live.strike(Combat.tally([], S.kit, S.qs.length).late, liveShield());
    });
  }
  // Plays the shot just taken, then brings in the next unit. The next question is already open.
  function playShot(skipped) {
    var done = S.results.length, total = S.qs.length, fired = S.results.filter(function (r) { return !r.skipped; }).length, ms;
    live.clear();
    live.enter(true);
    if (skipped) {
      live.banner("Enemy turn", "foe");
      Sound.turn(false);
      ms = live.strike(Combat.tally([], S.kit, total).loss, liveShield());
    } else {
      ms = live.shoot({ sent: true, force: 1 - fired / total });
    }
    if (done >= total) return;
    live.at(ms, function () { live.enter(); });
    live.at(ms + 260, function () { live.banner("Your turn", "mine"); Sound.turn(true); });
  }

  /* ───────── Mission clock ─────────
   * A dial that counts up in the middle while its ring runs down towards the speed bonus. When the
   * time is up the ring rests and the mission simply goes on: stars never depend on time. */

  function paintClock(text) {
    var box = $("hud-clock");
    while (box.children.length > text.length) box.removeChild(box.lastChild);
    while (box.children.length < text.length) box.appendChild(document.createElement("span"));
    for (var i = 0; i < text.length; i++) {
      var d = box.children[i];
      if (d.textContent === text[i]) continue;
      d.textContent = text[i];
      d.classList.remove("is-tick"); void d.offsetWidth; d.classList.add("is-tick");
    }
  }

  function startClock() {
    var career = Record.career(), limit = Honours.limitMs(S.key, S.qs.length), value = Honours.starValue(S.key);
    var dial = $("timer"), fill = $("timer-fill"), shown = -1, state = "";
    var idle = career.speed[S.key] ? ["Speed bonus earned", "No hurry this time."]
      : career.closed[S.key] ? ["No time limit", "Answers were unlocked earlier."] : null;
    function tick(first) {
      var ms = Date.now() - S.t0, sec = Math.floor(ms / 1000);
      if (sec === shown) return;
      shown = sec;
      paintClock(clock(ms));
      if (idle && !first) return;
      var left = Math.max(0, limit - sec * 1000), share = left / limit;
      var now = idle ? "idle" : !left ? "over" : share > 0.5 ? "good" : share > 0.2 ? "half" : "low";
      fill.style.strokeDashoffset = String(idle ? 0 : 100 - 100 * share);
      if (now !== state) { dial.className = "timer is-" + now; state = now; }
      $("timer-main").textContent = idle ? idle[0] : left ? clock(left) + " left" : "Bonus time is up";
      $("timer-note").textContent = idle ? idle[1] : left ? "Win in time for +" + value + " points" : "Stars still count. Take your time.";
    }
    clearInterval(ticker);
    fill.style.transition = "none";
    tick(true);
    void dial.offsetWidth;
    fill.style.transition = "";
    ticker = setInterval(tick, 200);
  }

  /* ───────── Target range ─────────
   * A strip with one enemy unit per question and a reticle that travels along it. During a mission
   * it only shows which targets have been engaged; the after-action replay reuses it to reveal
   * hits and misses one by one. */

  var RETICLE_SVG = "<svg viewBox='0 0 40 40' aria-hidden='true'><circle cx='20' cy='20' r='13'/>" +
    "<path d='M20 2v10M20 28v10M2 20h10M28 20h10'/></svg>";

  function buildRange(range, n) {
    range.innerHTML = "";
    range.classList.toggle("is-dense", n > 12);
    range.classList.remove("is-done", "is-firing");
    for (var i = 0; i < n; i++) {
      var tgt = el("div", "tgt", Combat.targetIcon(S.cfg.tier));
      tgt.appendChild(el("span", "tgt-num", pad(i + 1)));
      range.appendChild(tgt);
    }
    range.appendChild(el("div", "reticle", RETICLE_SVG));
    range._aim = 0;
  }
  function setTarget(range, i, cls) {
    var tgt = range.children[i];
    if (tgt && tgt.className !== "tgt " + cls) tgt.className = "tgt " + cls;
  }
  // Slides the reticle over target i.
  function aimRange(range, i) {
    var tgt = range.children[i], reticle = range.querySelector(".reticle");
    if (!tgt || !reticle) return;
    range._aim = i;
    reticle.style.transform = "translateX(" + (tgt.offsetLeft + tgt.offsetWidth / 2) + "px)";
  }
  window.addEventListener("resize", function () {
    ["range", "replay-range"].forEach(function (id) { var r = $(id); if (r && r.children.length) aimRange(r, r._aim || 0); });
  });

  // Nothing on the battle screen says whether an answer was right: the HUD only counts shots.
  function paintHud() {
    var total = S.qs.length, done = S.results.length;
    $("hud-target").textContent = pad(Math.min(S.idx + 1, total)) + "/" + pad(total);
    $("hud-locked").textContent = String(done);
    var range = $("range");
    for (var i = 0; i < total; i++) {
      setTarget(range, i, i < done ? "is-engaged" : (i === S.idx ? "is-current" : ""));
    }
    aimRange(range, Math.min(S.idx, total - 1));
    range.setAttribute("aria-valuenow", String(done));
  }

  function renderQuestion() {
    var q = S.qs[S.idx];
    S.selected = null;
    // In Extreme and Super Challenger the topic would give the key idea away, so it is sealed
    // with the answers and shows as classified here.
    $("q-sector").textContent = "Sector · " + (q.t || "Classified");
    $("q-type").textContent = q.kind === "mcq" ? "Multiple choice" : "Fill in the blank";
    $("q-text").innerHTML = fmt(q.q);
    $("hint").textContent = "";
    $("fire").textContent = S.idx === S.qs.length - 1 ? "Fire · end mission" : "Fire";
    var card = $("target-card");                      // the next target slides into the sights
    card.classList.remove("is-incoming"); void card.offsetWidth; card.classList.add("is-incoming");

    var zone = $("answer-zone");
    zone.innerHTML = "";
    if (q.kind === "mcq") {
      var grid = el("div", "options");
      grid.setAttribute("role", "radiogroup");
      grid.setAttribute("aria-label", "Answer options");
      q.options.forEach(function (opt, i) {
        var b = el("button", "opt");
        b.type = "button";
        b.setAttribute("role", "radio");
        b.setAttribute("aria-checked", "false");
        b.appendChild(el("span", "opt-key", "ABCD"[i]));
        b.appendChild(el("span", "opt-val", fmt(opt.text)));
        b.addEventListener("click", function () { selectOption(i); });
        grid.appendChild(b);
      });
      zone.appendChild(grid);
    } else {
      var wrap = el("div", "fill");
      var label = el("label", "fill-label", "Enter your answer");
      label.htmlFor = "fill-input";
      var input = el("input");
      input.id = "fill-input"; input.type = "text"; input.autocomplete = "off";
      input.setAttribute("autocapitalize", "off"); input.spellcheck = false;
      input.placeholder = "Type answer";
      input.addEventListener("input", function () { $("hint").textContent = ""; });
      wrap.appendChild(label); wrap.appendChild(input);
      if (q.u) wrap.appendChild(el("span", "fill-unit", fmt(q.u)));
      zone.appendChild(wrap);
      input.focus();
    }
    paintHud();
  }

  function selectOption(i) {
    S.selected = i;
    $("hint").textContent = "";
    var btns = $("answer-zone").querySelectorAll(".opt");
    Array.prototype.forEach.call(btns, function (b, n) {
      b.classList.toggle("is-selected", n === i);
      b.setAttribute("aria-checked", String(n === i));
    });
    Sound.select();
  }

  // Locks in the answer (or a skip) and moves straight on. The result is recorded but not shown.
  function fire(skip) {
    if (!S || S.ended || !$("screen-battle").classList.contains("is-active")) return;
    var q = S.qs[S.idx], correct = false, given = null;

    if (!skip) {
      if (q.kind === "mcq") {
        if (S.selected == null) { $("hint").textContent = "Select a target first"; return; }
        given = q.options[S.selected].text;
        correct = window.MathUnlock.matches(S.bucket, q.index, "o:" + q.options[S.selected].id);
      } else {
        var input = $("fill-input");
        if (!input.value.trim()) { $("hint").textContent = "Enter an answer first"; input.focus(); return; }
        given = input.value.trim();
        correct = window.MathUnlock.matches(S.bucket, q.index, canonAnswer(given));
      }
    }

    if (correct) {
      S.streak++;
      S.bestStreak = Math.max(S.bestStreak, S.streak);
      S.score += Math.round(TIERS[S.cfg.tier].points * (1 + 0.1 * Math.min(S.streak - 1, 5)));
    } else {
      S.streak = 0;
    }
    S.results.push({ correct: correct, given: given, skipped: !!skip, late: S.late });
    S.late = false;
    playShot(!!skip);
    var range = $("range");
    range.classList.remove("is-firing"); void range.offsetWidth; range.classList.add("is-firing");

    if (S.idx < S.qs.length - 1) {
      S.idx++;
      renderQuestion();
      // After scrolling down to a long question, come back to where the shot lands.
      if (window.scrollY > 0) $("arena").scrollIntoView({ block: "start" });
      openFire();
    } else {
      endBattle();
    }
  }

  // The last shot lands before the debrief opens. The clock has already stopped.
  function endBattle() {
    var mission = S;
    S.ended = Date.now();
    clearInterval(ticker);
    live.stopGuns();
    paintHud();
    $("answer-zone").inert = true; $("fire").disabled = $("skip").disabled = $("abort").disabled = true;
    setTimeout(function () {
      $("answer-zone").inert = false; $("fire").disabled = $("skip").disabled = $("abort").disabled = false;
      if (S === mission) debrief();
    }, calm() ? 0 : 1100);
  }

  $("fire").addEventListener("click", function () { fire(false); });
  $("skip").addEventListener("click", function () { fire(true); });

  /* ───────── Abort ───────── */

  var modal = $("abort-modal");
  function closeModal() { modal.hidden = true; }
  $("abort").addEventListener("click", function () { modal.hidden = false; $("abort-no").focus(); });
  $("abort-no").addEventListener("click", closeModal);
  $("abort-yes").addEventListener("click", function () { closeModal(); toBase(); });
  modal.addEventListener("click", function (e) { if (e.target === modal) closeModal(); });

  function toBase() {
    clearInterval(ticker);
    clearTimeout(replayTimer); replayTimer = null;
    live.stop(); rerun.stop();
    S = null;
    refreshSetup();
    show("setup");
    rushRewards();
  }

  /* ───────── Keyboard ───────── */

  document.addEventListener("keydown", function (e) {
    if (!modal.hidden) { if (e.key === "Escape") closeModal(); return; }
    if (!S || S.ended || !$("screen-battle").classList.contains("is-active")) return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    var active = document.activeElement;
    var typing = active && active.tagName === "INPUT";
    if (e.key === "Enter") {
      var otherButton = active && active.tagName === "BUTTON" && !active.classList.contains("opt") && active.id !== "fire";
      if (otherButton) return;                 // let Abort / Skip handle their own Enter
      e.preventDefault();
      fire(false);
      return;
    }
    if (typing) return;
    var q = S.qs[S.idx];
    if (q.kind !== "mcq") return;
    var i = "abcd".indexOf(e.key.toLowerCase());
    if (i < 0) i = "1234".indexOf(e.key);
    if (i >= 0) { e.preventDefault(); selectOption(i); }
  });

  /* ───────── Debrief ───────── */

  function debrief() {
    clearInterval(ticker);
    live.stop();
    var total = S.qs.length;
    var hits = S.results.filter(function (r) { return r.correct; }).length;
    var pct = Math.round(100 * hits / total);
    var result = Honours.resultFor(pct);
    var elapsed = S.ended - S.t0;

    $("db-mission").textContent = S.name;
    $("db-rank").textContent = result.name;
    $("db-rank").classList.toggle("is-starred", result.stars > 0);
    $("db-verdict").textContent = result.verdict +
      (result.stars ? "" : " You need " + Honours.hitsFor(1, total) + " of " + total + " to pass.");
    $("db-rank").classList.toggle("is-failed", !result.stars);
    $("db-retry").textContent = result.stars ? "Redeploy" : "Try again";
    $("db-stars").innerHTML = Honours.starRow(result.stars);
    $("db-stars").setAttribute("aria-label", result.stars + " of 3 stars");
    $("db-hits").textContent = hits + "/" + total;
    $("db-acc").textContent = pct + "%";
    $("db-streak").textContent = "×" + S.bestStreak;
    $("db-time").textContent = clock(elapsed);
    $("db-limit").textContent = clock(Honours.limitMs(S.key, total));
    S.shields = Combat.tally(S.results.map(function (r) { return { hit: r.correct, late: r.late }; }), S.kit, total);
    $("db-armor").textContent = Math.round(100 * S.shields[total - 1] / S.kit.shield) + "%";

    var topics = {};
    S.qs.forEach(function (q, i) {
      if (!q.t) return;                        // Extreme and Super Challenger topics are sealed
      var sum = topics[q.t] = topics[q.t] || [0, 0];
      sum[1]++; if (S.results[i].correct) sum[0]++;
    });
    S.battleId = Record.add({
      key: S.key, hits: hits, total: total, score: S.score, streak: S.bestStreak, ms: elapsed, topics: topics,
      skipped: S.results.filter(function (r) { return r.skipped; }).length
    });
    $("db-unsaved").hidden = !!S.battleId;
    S.starsWon = result.stars;
    S.after = Record.career();
    S.before = Record.career(S.battleId);
    S.gain = S.battleId ? S.after.gains[S.battleId] : null;
    S.rewarded = false;
    waiting = S.gain ? { before: S.before, after: S.after } : null;
    paintRewards();
    $("db-squad").hidden = !(S.battleId && window.MathSquad.on() && Record.current().code);
    $("db-squad").textContent = "Saving online…";
    window.MathSquad.send();

    var next = S.cfg.mode === "grade" ? TIER_ORDER[TIER_ORDER.indexOf(S.cfg.tier) + 1] : null;
    var esc = $("db-escalate");
    esc.hidden = !next;
    if (next) esc.textContent = "Escalate to " + TIERS[next].label;

    S.intel = null; S.denials = 0;
    paintVault("");
    renderReview();
    $("db-results").hidden = true;
    show("debrief");
    startReplay();
  }

  /* ───────── After-action replay ─────────
   * The whole battle again, now with the real results. A hit destroys its unit, drains the enemy
   * bar and pushes the "targets neutralized" meter up. After a miss or a skip the enemy takes its
   * turn and the shield pays for it. The result and the rest of the debrief appear when the
   * replay ends (or is skipped). */

  var replayTimer = null;

  function setMeter(hits, total, bump) {
    var pctEl = $("meter-pct");
    pctEl.textContent = Math.round(100 * hits / total) + "%";
    $("meter-fill").style.width = (100 * hits / total) + "%";
    if (bump) { pctEl.classList.remove("is-bump"); void pctEl.offsetWidth; pctEl.classList.add("is-bump"); }
  }
  function setStatus(text, cls) {
    var st = $("replay-status");
    st.textContent = text;
    st.className = "replay-status" + (cls ? " " + cls : "");
  }

  function finishReplay(silent) {
    clearTimeout(replayTimer); replayTimer = null;
    var range = $("replay-range"), total = S.qs.length, hits = 0;
    S.results.forEach(function (r, i) { setTarget(range, i, r.correct ? "is-hit" : "is-miss"); if (r.correct) hits++; });
    range.classList.add("is-done");
    setMeter(hits, total, false);
    rerun.clear();
    rerun.setForce(1 - hits / total, true);
    rerun.setShield(S.shields[total - 1], true);
    rerun.finish(S.starsWon >= 2, hits === total ? "Flawless victory" : S.starsWon >= 2 ? "Victory" : S.starsWon ? "Mission passed" : "The enemy holds");
    setStatus((S.starsWon ? "Mission complete · " : "Mission failed · ") + hits + " of " + total + " targets neutralized" +
      (hits === total ? " · flawless" : S.starsWon ? " · redeploy to take out the rest" : " · try again"),
      hits === total ? "is-hit" : S.starsWon ? "" : "is-miss");
    $("replay-skip").textContent = "Watch replay";
    var results = $("db-results");
    if (results.hidden) { results.hidden = false; if (!silent && S.starsWon) Sound.done(); playRewards(); }
  }

  /* ───────── Rewards ─────────
   * Once the results are on screen the stars land one by one, then the merit bar fills, and a
   * promotion or new medals take over the screen. It plays once per battle. */

  var rewardTimers = [], waiting = null;       // waiting: {before, after} not celebrated yet

  function stopRewards() {
    rewardTimers.forEach(clearTimeout); rewardTimers = []; waiting = null;
    Honours.cancel();
  }
  // Leaving the debrief early must not swallow a promotion, so it shows straight away.
  function rushRewards(then) {
    rewardTimers.forEach(clearTimeout); rewardTimers = [];
    honour(then);
  }
  function honour(done) {
    if (!waiting) { if (done) done(false); return; }
    var w = waiting;
    waiting = null;
    Honours.celebrate(w.before, w.after, Sound, done);
  }

  function meritLine(text, value, cls) {
    var li = el("li", cls || "");
    var a = document.createElement("span"), b = document.createElement("strong");
    a.textContent = text; b.textContent = value;
    li.appendChild(a); li.appendChild(b);
    $("merit-lines").appendChild(li);
  }
  function setMerit(career, width) {
    $("merit-badge").innerHTML = Honours.insignia(career.rank);
    $("merit-rank").textContent = career.rank.name;
    $("merit-next").textContent = Honours.num(career.merit) + " points · " + Honours.toNext(career);
    $("merit-fill").style.width = 100 * width + "%";
  }

  function paintRewards() {
    var g = S.gain;
    $("db-merit").hidden = !g;
    $("merit-lines").innerHTML = "";
    if (!g) return;
    $("merit-gain").textContent = "+0";
    setMerit(S.before, Honours.progress(S.before));
    var total = S.qs.length, limit = Honours.limitMs(S.key, total);
    if (!S.starsWon) meritLine("Mission failed, so it counts for nothing", "+0", "is-quiet");
    if (g.newStars) meritLine(g.newStars === 1 ? "1 new star" : g.newStars + " new stars", "+" + g.stars, "is-star");
    if (g.speed) meritLine("Won in time", "+" + g.speed, "is-star");
    if (g.closed && S.starsWon) meritLine("Answers were unlocked earlier, so stars do not count", "+0", "is-quiet");
    else if (S.starsWon && !g.newStars) meritLine("These stars were already on your record", "+0", "is-quiet");
    if (!g.closed && S.starsWon >= 2 && !S.after.speed[S.key])
      meritLine("Over the " + Honours.minutes(limit) + " limit, so no speed bonus yet", "+0", "is-quiet");

    var o = Honours.offer(S.after, S.key, total), m = Honours.nearest(S.after);
    goal("merit-offer", o ? "Next here: " + o.text + " +" + o.points + " points."
      : S.after.closed[S.key] ? "" : "Everything on this mission is earned. Pick a new one on your service record.");
    var gear = Hero.newGear(S.before, S.after);
    goal("merit-gear", gear.length ? "New gear unlocked: " + gear.join(", ") + ". Try it on in your profile." : "");
    goal("merit-medal", m ? "Closest medal: " + m.medal.name + ", " + Honours.METALS[m.level + 1].toLowerCase() + ". " +
      m.medal.task(m.goal) + " (" + m.value + " of " + m.goal + ")." : "");
  }
  function goal(id, text) { $(id).textContent = text; $(id).hidden = !text; }

  function playRewards() {
    if (!S.gain || S.rewarded) return;
    S.rewarded = true;
    var mission = S, up = S.after.rankNo > S.before.rankNo, total = S.gain.total, i;
    function at(ms, f) { rewardTimers.push(setTimeout(function () { if (S === mission) f(); }, ms)); }
    function settle() {
      $("merit-gain").textContent = "+" + total;
      setMerit(S.after, Honours.progress(S.after));
    }
    function celebrateNow() { honour(function (shown) { if (shown) $("db-retry").focus({ preventScroll: true }); }); }
    if (calm()) { settle(); celebrateNow(); return; }

    for (i = 0; i < S.starsWon; i++) at(350 + i * 260, Sound.star.bind(null, i));
    var start = 500 + S.starsWon * 260;
    for (i = 1; i <= 20; i++) (function (n) {
      at(start + n * 45, function () { $("merit-gain").textContent = "+" + Math.round(total * n / 20); });
    })(i);
    at(start, function () {
      $("merit-gain").classList.remove("is-bump"); void $("merit-gain").offsetWidth; $("merit-gain").classList.add("is-bump");
      $("merit-fill").style.width = (up ? 100 : 100 * Honours.progress(S.after)) + "%";
    });
    at(start + 1150, function () { settle(); celebrateNow(); });
  }

  function startReplay() {
    clearTimeout(replayTimer);
    var range = $("replay-range"), total = S.qs.length, mission = S, hits = 0, streak = 0, i = 0;
    var dense = total > 12, loss = S.shields.loss, late = S.shields.late;
    buildRange(range, total);
    setMeter(0, total, false);
    rerun.setup(stageSetup());
    setStatus("Assessing battle damage…");
    $("replay-skip").textContent = "Skip replay";
    if (calm()) { finishReplay(false); return; }
    function wait(ms, f) { replayTimer = setTimeout(function () { if (S === mission) f(); }, ms); }
    function shieldBefore() { return i ? S.shields[i - 1] : S.kit.shield; }
    aimRange(range, 0);

    function aim() {
      if (i >= total) { finishReplay(false); return; }
      rerun.clear();
      rerun.enter(!i);
      aimRange(range, i);
      setTarget(range, i, "is-current");
      setStatus("Target " + pad(i + 1) + " · assessing…");
      if (S.results[i].late) {                 // this unit got its shot off before the player answered
        rerun.banner("Enemy fired first", "foe");
        wait(260 + rerun.strike(late, Math.max(0, shieldBefore() - late)), act);
      } else wait(dense ? 200 : 320, act);
    }
    function act() {
      var r = S.results[i], name = "Target " + pad(i + 1), ms;
      if (r.correct) {
        streak++; hits++;
        ms = rerun.shoot({ hit: true, streak: streak, force: 1 - hits / total });
        wait(280, function () {
          setTarget(range, i, "is-hit");
          setMeter(hits, total, true);
          setStatus(name + " · neutralized · " + Math.round(100 * hits / total) + "%", "is-hit");
          Sound.streak(streak);
          rerun.mend(S.shields[i] - Math.max(0, shieldBefore() - (r.late ? late : 0)), S.shields[i]);
          wait(Math.max(260, ms - 280 - (dense ? 160 : 0)), function () { i++; aim(); });
        });
        return;
      }
      streak = 0;
      ms = r.skipped ? 0 : rerun.shoot({ hit: false });
      wait(Math.min(ms, 260), function () {
        setTarget(range, i, "is-miss");
        setStatus(name + (r.skipped ? " · skipped" : " · missed") + " · still standing", "is-miss");
        wait(r.skipped ? 0 : dense ? 180 : 320, function () {
          rerun.banner("Enemy turn", "foe");
          Sound.turn(false);
          wait(dense ? 220 : 360, function () {
            wait(rerun.strike(loss, S.shields[i]) + (dense ? 0 : 120), function () {
              i++;
              if (i < total) { rerun.banner("Your turn", "mine"); Sound.turn(true); }
              wait(i < total ? (dense ? 280 : 420) : 0, aim);
            });
          });
        });
      });
    }
    wait(650, function () { rerun.banner("Your turn", "mine"); Sound.turn(true); wait(dense ? 420 : 650, aim); });
  }

  $("replay-skip").addEventListener("click", function () {
    if (!S) return;
    if (replayTimer) finishReplay(false); else startReplay();
  });

  /* ───────── Answer vault: correct answers need this mission's access code ───────── */

  var vaultCooldown = null;

  // Every character typed plays the next note up, as on the opening lock screen.
  $("vault-code").addEventListener("input", function (e) {
    var n = this.value.replace(/[^a-z0-9]/gi, "").length;
    if (n && !/^delete/.test(e.inputType || "")) Sound.chime((n - 1) % 8);
  });

  // Unlocking now would put this mission's win out of reach for good.
  function unwon() { return !!S.battleId && !S.after.closed[S.key] && !(S.after.stars[S.key] >= 2); }

  function paintVault(message) {
    var vault = $("vault");
    vault.classList.toggle("is-open", !!S.intel);
    $("vault-form").hidden = !!S.intel;
    $("vault-msg").textContent = message || "";
    if (S.intel) {
      $("vault-title").textContent = "Access granted";
      $("vault-text").textContent = "Correct answers and worked solutions for " + S.name +
        " are shown in the review below.";
    } else {
      $("vault-title").textContent = "Answers classified";
      $("vault-text").textContent = "The review below shows which targets you hit and missed. Correct answers " +
        "and worked solutions are locked. To see them, enter the access code for " + S.name +
        ". Ask your commanding officer for it." +
        (!unwon() && Honours.offer(S.after, S.key, S.qs.length) ? " After that, this mission earns no more stars or speed bonus, so try for them first." : "");
      $("vault-code").value = "";
    }
    S.sure = false;
    $("vault-submit").textContent = "Unlock answers";
    $("vault-warn").hidden = !!S.intel || !unwon();
    $("vault-warn").textContent = "Stop and think: you have not won this mission yet. If you unlock the answers now, you can never win it." +
      (S.cfg.mode === "grade" ? " Grade " + S.cfg.grade + " could then never count as complete, which Major and higher ranks need." : "") +
      (Honours.spoiled(S.after).length ? "" : " This soldier could never become Field Marshal.") + " Win it first with 80% or more.";
  }

  $("vault-form").addEventListener("submit", function (e) {
    e.preventDefault();
    if (!S || S.intel || vaultCooldown) return;
    var code = $("vault-code").value, btn = $("vault-submit"), mission = S;
    if (!code.trim()) { $("vault-msg").textContent = "Enter the access code"; return; }
    btn.disabled = true;
    $("vault-msg").textContent = "Verifying…";
    // Deriving the key is deliberately slow, so let the message paint first.
    setTimeout(function () {
      if (S !== mission) { btn.disabled = false; return; }
      var intel = window.MathUnlock.open(S.key, S.bucket, code);
      if (intel && unwon() && !S.sure) {       // the code is right, but the step cannot be undone
        S.sure = true;
        btn.disabled = false;
        btn.textContent = "Unlock anyway";
        $("vault-msg").textContent = "Code accepted. This cannot be undone. Press again to unlock.";
        return;
      }
      if (intel) {
        S.intel = intel;
        if (S.battleId) Record.markSeen(S.battleId);
        btn.disabled = false;
        paintVault("");
        renderReview();
        Sound.unlock();
        return;
      }
      // Wrong code: short, growing lock-out so codes cannot simply be guessed one after another.
      S.denials++;
      var wait = Math.min(30, 2 * S.denials), vault = $("vault");
      Sound.denied();
      vault.classList.remove("is-shake"); void vault.offsetWidth; vault.classList.add("is-shake");
      $("vault-code").select();
      (function tick() {
        if (S !== mission || S.intel) { vaultCooldown = null; btn.disabled = false; return; }
        $("vault-msg").textContent = "Access denied · try again in " + wait + " s";
        if (wait-- <= 0) {
          vaultCooldown = null; btn.disabled = false;
          $("vault-msg").textContent = "Access denied";
          return;
        }
        vaultCooldown = setTimeout(tick, 1000);
      })();
    }, 30);
  });

  // Review list. Sealed: hit or miss, the question and the player's own answer only.
  // Once the access code has opened the intel: also the correct answer and worked solution.
  function renderReview() {
    var list = $("db-review");
    list.innerHTML = "";
    S.qs.forEach(function (q, i) {
      var r = S.results[i], intel = S.intel ? S.intel[q.index] : null;
      var li = document.createElement("li");
      var d = el("details", r.correct ? "" : "is-miss");
      var sum = document.createElement("summary");
      sum.appendChild(el("span", "rv-num", pad(i + 1)));
      sum.appendChild(el("span", "rv-mark", r.correct ? "HIT" : "MISS"));
      var topic = el("span", "rv-topic");
      topic.textContent = q.t || (intel ? intel.t : "Classified");
      sum.appendChild(topic);
      sum.appendChild(el("span", "rv-toggle", intel ? "Intel" : "Review"));
      d.appendChild(sum);

      var body = el("div", "rv-body");
      body.appendChild(el("p", "rv-q", fmt(q.q)));
      body.appendChild(el("span", "hud-label", "Your answer"));
      var yours = document.createElement("p");
      if (r.skipped) yours.textContent = "Skipped";
      else if (q.kind === "mcq") yours.innerHTML = fmt(r.given);
      else yours.textContent = r.given;
      body.appendChild(yours);
      if (intel) {
        body.appendChild(el("span", "hud-label", "Correct answer"));
        body.appendChild(el("p", "", fmt(intel.a)));
        body.appendChild(el("span", "hud-label", "Intel debrief"));
        body.appendChild(el("p", "", fmt(intel.e)));
      } else {
        body.appendChild(el("p", "rv-locked", r.correct ? "Target neutralized" : "Correct answer classified · access code required"));
      }
      d.appendChild(body);
      li.appendChild(d);
      list.appendChild(li);
    });
  }

  $("db-retry").addEventListener("click", function () { var cfg = S.cfg; rushRewards(function () { startMission(cfg); }); });
  $("db-base").addEventListener("click", toBase);
  $("db-escalate").addEventListener("click", function () {
    var next = TIER_ORDER[TIER_ORDER.indexOf(S.cfg.tier) + 1];
    if (!next) return;
    var radio = document.querySelector("input[name='tier'][value='" + next + "']");
    if (radio) radio.checked = true;
    Store.set("tier", next);
    var cfg = { mode: "grade", grade: S.cfg.grade, tier: next };
    rushRewards(function () { startMission(cfg); });
  });

  /* ───────── Service record ───────── */

  function openRecord() {
    leaveDebrief();
    Record.show();
    show("record");
    rushRewards();
  }
  function leaveDebrief() {
    clearTimeout(replayTimer); replayTimer = null;
    live.stop(); rerun.stop();
    S = null;
    document.body.dataset.tier = "easy";
  }
  // With accounts on this is the login screen, otherwise a simple question for a name.
  function newPlayer(then) {
    if (!window.MathSquad.on()) { Record.askName({ then: then }); return; }
    openLogin();
  }
  function openLogin(form, name) {
    leaveDebrief();
    show("login");                               // first, so the form can take the cursor
    window.MathSquad.showLogin(form, name);
  }
  function openProfile() {
    if (!Record.current()) { newPlayer(openProfile); return; }
    leaveDebrief();
    Hero.show();
    show("profile");
    rushRewards();
  }
  $("open-profile").addEventListener("click", openProfile);
  $("db-profile").addEventListener("click", openProfile);
  $("pro-record").addEventListener("click", openRecord);
  $("pro-base").addEventListener("click", toBase);
  $("open-record").addEventListener("click", openRecord);
  $("db-record").addEventListener("click", openRecord);
  $("career").addEventListener("click", openRecord);
  $("rec-base").addEventListener("click", toBase);

  function pick(key) {
    if (Record.viewing()) Record.choose(Record.viewing());
    if (key === "super") return;
    var k = key.split(".");
    gradeSel.value = k[0];
    document.querySelector("input[name='tier'][value='" + k[1] + "']").checked = true;
    Store.set("grade", +k[0]); Store.set("tier", k[1]);
  }

  Honours.init();
  Hero.init();
  Record.init({
    // "Start mission" on the record goes straight into the battle.
    play: function (key) {
      pick(key);
      startMission(key === "super" ? { mode: "super", tier: "super" } : { mode: "grade", grade: key.split(".")[0], tier: key.split(".")[1] });
    },
    changed: refreshSetup,
    newPlayer: function () { newPlayer(); },
    size: sizeOf,
    grade: function () { return +gradeSel.value; },
    // A mission picked on the record goes back to the command panel with it selected.
    deploy: function (key) {
      pick(key);
      toBase();
      if (key === "super") { $("super").scrollIntoView({ block: "center" }); $("super").focus(); } else $("start").focus();
    }
  });

  window.MathSquad.init(Record, function () {   // progress arrived, or a soldier changed
    Record.refresh();
    refreshSetup();
  }, function (what, name) {                     // someone logged in or out (js/squad.js)
    if (what === "home" || what === "login") { openLogin(what === "login" ? "login" : null, name); return; }
    toBase();
    if (what) { Hero.show("look"); show("profile"); }          // a new player makes their character first
    else window.MathSquad.offer();
  });
  window.MathSquad.listen(function (state) {
    var p = Record.current();
    if (!p || !window.MathSquad.saves(p)) return;
    var text = state === "taken" ? "Someone else has that name, so yours stays " + p.name + "." : state === "saving" ? "Saving online…" : state === "saved" ? "Saved online." : "No connection. It is saved here and will go online later.";
    $("db-squad").textContent = text;
    $("online-state").textContent = text;
  });
  window.MathSquad.send();                     // anything still waiting, and news from other devices

  // Exposed for tests in the browser console.
  window.MathBattle = { canonAnswer: canonAnswer };

  refreshSetup();
  if (window.MathSquad.on()) openLogin();       // waiting behind the doors
  var soldier = Record.current();
  window.MathLock.init(soldier ? soldier.name : "", function () {
    $(window.MathSquad.on() ? "who-title" : "title").focus({ preventScroll: true });
  });
})();
