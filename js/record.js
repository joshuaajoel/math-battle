/* Math Battle — soldiers (player profiles) and their service records.
 *
 * Every finished battle is added to the current soldier's log in the browser's local storage:
 *   mathbattle.players      [{id, name, since, at?, code?, was?, offline?, refused?}]
 *   mathbattle.player       id of the soldier who is playing
 *   mathbattle.log.<id>     [{id, at, key, hits, total, skipped, score, streak, ms, topics, seen?}]
 * `key` is the bucket ("6.hard", "super"). `topics` is {topic: [hits, total]}; Extreme and Super
 * Challenger topics are sealed, so those battles have none. `seen` is set when the answers were
 * unlocked after that battle, so later battles in the same bucket can be marked.
 *
 * Aborted battles are not recorded.
 *
 * With accounts on (js/squad.js), `code` is the soldier's PIN, `was` the old one until the sheet has
 * confirmed a change, `at` when the name or character last changed, `offline` that they said no to
 * saving online, `refused` why the sheet did not accept them ("name" taken or "code" wrong). A battle carries `sent: 1` once the sheet has it.
 */
(function (root) {
  "use strict";

  var TIERS = [["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"], ["extreme", "Extreme"]];
  var BUCKETS = 49;          // 12 grades x 4 difficulties + Super Challenger
  var WON_AT = 80;           // a mission counts as won at this accuracy (two stars)
  var TREND = 20, LOG_PAGE = 15;

  var Honours = root.MathHonours;
  var hooks = null;          // {deploy(key), play(key), changed(), size(key), grade()} from app.js
  var viewing = null;        // soldier whose record is on screen
  var logLimit = LOG_PAGE;

  function $(id) { return document.getElementById(id); }
  // Text only: soldier names are typed by players and never go in as HTML.
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /* ───────── Storage ───────── */

  function read(key, fallback) {
    try {
      var v = localStorage.getItem("mathbattle." + key);
      return v == null ? fallback : JSON.parse(v);
    } catch (e) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem("mathbattle." + key, JSON.stringify(value)); return true; }
    catch (e) { return false; }
  }

  function players() { return read("players", []); }
  function log(id) { return id ? read("log." + id, []) : []; }
  function current() {
    var list = players(), id = read("player", null);
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0] || null;
  }
  function byId(id) { return players().filter(function (p) { return p.id === id; })[0] || null; }
  function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function sameName(a, b) { return a.trim().toLowerCase() === b.trim().toLowerCase(); }

  // Adds a finished battle. Returns its id, or null if the device refused to store it.
  function add(battle) {
    var p = current();
    if (!p) return null;
    var list = log(p.id);
    battle.id = newId();
    battle.at = Date.now();
    list.push(battle);
    return write("log." + p.id, list) ? battle.id : null;
  }

  function markSeen(battleId) {
    var p = current(), list = p ? log(p.id) : [];
    list.forEach(function (b) { if (b.id === battleId) { b.seen = true; if (b.sent === 1) delete b.sent; } });
    if (p) { write("log." + p.id, list); root.MathSquad.soon(); }
  }

  /* ───────── Online save (js/squad.js decides when, this part knows the records) ───────── */

  function setPlayer(id, fields, hero) {
    var list = players();
    list.forEach(function (p) { if (p.id === id) Object.keys(fields).forEach(function (k) { p[k] = fields[k]; }); });
    write("players", list);
    if (hero) write("hero." + id, hero);
  }
  // The name or the character changed: the newest change wins when devices disagree.
  function touch(id) { setPlayer(id, { at: Date.now() }); root.MathSquad.soon(); }

  // What to send next for one soldier. `have` counts the battles the sheet should hold afterwards.
  function outbox(id, limit) {
    var p = byId(id), list = log(id), flagged = afterAnswers(list), c = Honours.career(list);
    if (!p) return null;
    var out = list.filter(function (b) { return !b.sent; }).slice(0, limit);
    var held = list.filter(function (b) { return b.sent === 1 || out.indexOf(b) >= 0; });
    return {
      player: { id: p.id, name: p.name, code: p.code, was: p.was || "", since: p.since, at: p.at || 0, hero: read("hero." + id, null),
        rank: c.rank.name, points: c.merit, medals: c.awards },
      battles: out.map(function (b) {
        return { id: b.id, at: b.at, key: b.key, hits: b.hits, total: b.total, skipped: b.skipped, score: b.score,
          streak: b.streak, ms: b.ms, topics: b.topics || {}, seen: !!b.seen, after: !!flagged[b.id] };
      }),
      have: held.length, seen: held.filter(function (b) { return b.seen; }).length
    };
  }
  function delivered(id, batch, saved, rejected) {
    var list = log(id), seen = {};
    batch.forEach(function (b) { seen[b.id] = b.seen; });
    list.forEach(function (b) {
      if (rejected.indexOf(b.id) >= 0) b.sent = -1;
      else if (saved.indexOf(b.id) >= 0 && seen[b.id] === !!b.seen) b.sent = 1;   // else it changed meanwhile
    });
    write("log." + id, list);
  }
  // Only battles this game can show are taken in.
  function sound(b) {
    return !!b && typeof b.id === "string" && typeof b.at === "number" && (b.key === "super" || /^([1-9]|1[0-2])\.(easy|medium|hard|extreme)$/.test(b.key)) &&
      b.total > 0 && b.hits >= 0 && b.hits <= b.total && b.ms >= 0;
  }
  // Joins the sheet's battles with this device's. True if the sheet lacks some that it had before.
  function merge(id, theirs) {
    var list = log(id), mine = {}, there = {}, lost = false;
    list.forEach(function (b) { mine[b.id] = b; });
    theirs.filter(sound).forEach(function (b) {
      there[b.id] = true;
      if (mine[b.id]) { if (b.seen) mine[b.id].seen = true; return; }
      b.sent = 1;
      list.push(b);
    });
    list.forEach(function (b) { if (b.sent === 1 && !there[b.id]) { delete b.sent; lost = true; } });
    list.sort(function (a, b) { return a.at - b.at; });
    write("log." + id, list);
    return lost;
  }
  // Takes a soldier off this device, after they logged out.
  function forget(id) {
    write("players", players().filter(function (p) { return p.id !== id; }));
    ["log.", "hero."].forEach(function (k) { try { localStorage.removeItem("mathbattle." + k + id); } catch (e) { /* private mode */ } });
    if (read("player", null) === id) write("player", (players()[0] || {}).id || null);
    if (viewing === id) viewing = null;
    paintPicker();
  }
  // A soldier who logged in with their name and PIN becomes the current one.
  function install(p, battles) {
    var list = players(), here = byId(p.id);
    if (list.some(function (x) { return x.id !== p.id && sameName(x.name, p.name); }))
      return { error: "Another soldier on this device is called " + p.name + ". Rename that one first." };
    if (!here) {
      list.push({ id: p.id, name: p.name, since: p.since, at: p.at, code: p.code });
      if (!write("players", list)) return { error: "This device is not allowing progress to be saved" };
      if (p.hero) write("hero." + p.id, p.hero);
    } else if (p.at > (here.at || 0)) setPlayer(p.id, { name: p.name, at: p.at, code: p.code, was: "", refused: "", offline: false }, p.hero);
    else setPlayer(p.id, { code: p.code, was: "", refused: "", offline: false });
    merge(p.id, battles || []);
    write("player", p.id);
    viewing = p.id;
    paintPicker();
    return { id: p.id };
  }

  /* ───────── Sums ───────── */

  function pct(hits, total) { return total ? Math.round(100 * hits / total) : 0; }
  function accuracy(b) { return pct(b.hits, b.total); }
  function missionName(key) {
    if (key === "super") return "Super Challenger";
    var k = key.split(".");
    return "Grade " + k[0] + " · " + TIERS.filter(function (t) { return t[0] === k[1]; })[0][1];
  }

  function best(list, key) {
    return list.filter(function (b) { return b.key === key; }).reduce(function (a, b) {
      return !a || b.hits / b.total > a.hits / a.total ||
        (b.hits / b.total === a.hits / a.total && b.score > a.score) ? b : a;
    }, null);
  }

  function summary(list) {
    var s = { battles: list.length, hits: 0, total: 0, ms: 0, score: 0, streak: 0, buckets: {}, topics: {}, last: null };
    list.forEach(function (b) {
      s.hits += b.hits; s.total += b.total; s.ms += b.ms; s.score += b.score;
      s.streak = Math.max(s.streak, b.streak);
      s.last = b;
      var k = s.buckets[b.key] = s.buckets[b.key] || { battles: 0, best: 0 };
      k.battles++; k.best = Math.max(k.best, accuracy(b));
      Object.keys(b.topics || {}).forEach(function (t) {
        var sum = s.topics[t] = s.topics[t] || [0, 0];
        sum[0] += b.topics[t][0]; sum[1] += b.topics[t][1];
      });
    });
    s.accuracy = pct(s.hits, s.total);
    s.fought = Object.keys(s.buckets).length;
    return s;
  }

  // Battles fought after the answers of the same bucket had been unlocked.
  function afterAnswers(list) {
    var seen = {}, out = {};
    list.forEach(function (b) { if (seen[b.key]) out[b.id] = true; if (b.seen) seen[b.key] = true; });
    return out;
  }

  function duration(ms) {
    var m = Math.round(ms / 60000);
    if (m < 1) return Math.round(ms / 1000) + " s";
    return m < 60 ? m + " min" : Math.floor(m / 60) + " h " + (m % 60) + " min";
  }
  function day(at) {
    var d = new Date(at), today = new Date(), diff;
    diff = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()) -
      new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
    if (diff === 0) return "Today";
    if (diff === 1) return "Yesterday";
    return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  }
  function time(at) { return new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }); }
  function plural(n, word) { return n + " " + word + (n === 1 ? "" : "s"); }

  /* ───────── Soldier picker and name dialog ───────── */

  function paintPicker() {
    var sel = $("soldier"), p = current();
    sel.innerHTML = "";
    if (!p) sel.appendChild(new Option("No soldier yet", ""));
    players().forEach(function (x) { sel.appendChild(new Option(x.name, x.id)); });
    sel.value = p ? p.id : "";
    sel.disabled = !p;
  }

  var naming = null;         // {rename: id | null, then: callback | null}

  function askName(opts) {
    naming = opts || {};
    var p = naming.rename ? byId(naming.rename) : null;
    $("name-title").textContent = p ? "Rename soldier" : "Enlist a soldier";
    $("name-text").textContent = p
      ? "The battles on the record stay as they are."
      : "Battles are recorded under this name, so each person should have their own.";
    $("name-ok").textContent = p ? "Save" : "Enlist";
    $("name-input").value = p ? p.name : "";
    $("name-msg").textContent = "";
    $("name-modal").hidden = false;
    $("name-input").focus();
    $("name-input").select();
  }
  function closeName() { $("name-modal").hidden = true; naming = null; }

  var NAME_USED = "Another soldier on this device has that name";
  function nameUsed(name, id) { return players().some(function (p) { return p.id !== id && sameName(p.name, name); }); }
  // Adds a soldier and makes them the current one. Returns {id} or {error}.
  function create(name, extra) {
    if (nameUsed(name)) return { error: NAME_USED };
    var list = players(), p = { id: newId(), name: name, since: Date.now(), at: Date.now() };
    Object.keys(extra || {}).forEach(function (k) { p[k] = extra[k]; });
    list.push(p);
    if (!write("players", list)) return { error: "This device is not allowing progress to be saved" };
    write("player", p.id);
    viewing = p.id;
    paintPicker();
    return { id: p.id };
  }

  function submitName(e) {
    e.preventDefault();
    var name = $("name-input").value.replace(/\s+/g, " ").trim(), id = naming.rename, then = naming.then;
    if (!name) { $("name-msg").textContent = "Enter a name"; return; }
    if (id && nameUsed(name, id)) { $("name-msg").textContent = NAME_USED; return; }
    if (id) setPlayer(id, { name: name, at: Date.now() });
    else {
      var made = create(name);
      if (made.error) { $("name-msg").textContent = made.error; return; }
      id = made.id;
    }
    viewing = id;
    closeName();
    paintPicker();
    hooks.changed();
    if ($("screen-record").classList.contains("is-active")) render();
    root.MathSquad.soon();
    if (then) then();
  }

  function choose(id) {
    if (!byId(id)) return;
    write("player", id);
    paintPicker();
    hooks.changed();
  }

  /* ───────── Tooltip (bars and map cells) ───────── */

  function tip(node, lines) {
    function open() {
      var t = $("rec-tip");
      t.innerHTML = "";
      lines.forEach(function (line, i) { t.appendChild(el(i ? "span" : "strong", "", line)); });
      t.hidden = false;
      var r = node.getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight;
      t.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + "px";
      t.style.top = (r.top - h - 8 < 8 ? r.bottom + 8 : r.top - h - 8) + "px";
    }
    function close() { $("rec-tip").hidden = true; }
    node.addEventListener("mouseenter", open);
    node.addEventListener("mouseleave", close);
    node.addEventListener("focus", open);
    node.addEventListener("blur", close);
    node.setAttribute("aria-label", lines.join(", "));
  }

  /* ───────── Service record screen ───────── */

  function tile(label, value, note) {
    var d = el("div", "");
    d.appendChild(el("dt", "", label));
    d.appendChild(el("dd", "", value));
    if (note) d.appendChild(el("dd", "rec-note", note));
    return d;
  }

  function level(p) { return p >= 100 ? 4 : p >= WON_AT ? 3 : p >= 60 ? 2 : 1; }

  function mapCell(key, s, c) {
    var b = s.buckets[key], cell = el("button", "map-cell" + (b ? " lv" + level(b.best) : "")), o = Honours.offer(c, key, hooks.size(key));
    cell.type = "button";
    cell.appendChild(el("span", "map-pct", b ? b.best + "%" : "–"));
    var got = el("span", "mini-stars");
    got.innerHTML = Honours.starRow(c.stars[key] || 0) + Honours.bolt(c.speed[key]);
    cell.appendChild(got);
    tip(cell, [missionName(key), b ? "Best " + b.best + "%, " + plural(b.battles, "battle") : "Not fought yet",
      c.closed[key] ? "Answers unlocked, so no more stars" : o ? o.text + " +" + o.points + " points" : "Everything earned"]);
    cell.addEventListener("click", function () { $("rec-tip").hidden = true; hooks.deploy(key); });
    return cell;
  }

  function paintMap(s, c) {
    var map = $("rec-map");
    map.innerHTML = "";
    map.appendChild(el("span", "map-head", "Grade"));
    TIERS.forEach(function (t) { map.appendChild(el("span", "map-head", t[1])); });
    for (var g = 1; g <= 12; g++) {
      map.appendChild(el("span", "map-grade", String(g)));
      for (var i = 0; i < 4; i++) map.appendChild(mapCell(g + "." + TIERS[i][0], s, c));
    }
    map.appendChild(el("span", "map-grade map-super", "Super Challenger"));
    var cell = mapCell("super", s, c);
    cell.classList.add("map-wide");
    map.appendChild(cell);
    var key = $("map-key");
    key.innerHTML = "";
    [["map-none", "Not fought"], ["lv1", "Failed"], ["lv2", "Passed"], ["lv3", "Won"], ["lv4", "Flawless"]].forEach(function (k) {
      var li = el("li", "");
      li.appendChild(el("i", k[0]));
      li.appendChild(document.createTextNode(k[1]));
      key.appendChild(li);
    });
  }

  function paintTrend(list) {
    var plot = $("rec-trend"), shown = list.slice(-TREND);
    plot.innerHTML = "";
    shown.forEach(function (b, i) {
      var a = accuracy(b), slot = el("div", "bar-slot"), bar = el("i", "bar");
      slot.tabIndex = 0;
      slot.setAttribute("role", "img");
      bar.style.height = Math.max(a, 1) + "%";
      if (i === shown.length - 1) bar.appendChild(el("span", "bar-label", a + "%"));
      slot.appendChild(bar);
      tip(slot, [missionName(b.key), a + "% · " + b.hits + " of " + b.total, day(b.at) + ", " + time(b.at)]);
      plot.appendChild(slot);
    });
    $("rec-trend-title").textContent = list.length > TREND ? "Accuracy, last " + TREND + " battles" : "Accuracy, battle by battle";
    var note = "Oldest on the left, latest on the right.";
    if (list.length >= 6) {
      var n = Math.min(5, Math.floor(list.length / 2));
      var now = summary(list.slice(-n)).accuracy, before = summary(list.slice(-2 * n, -n)).accuracy;
      note = "Last " + n + " battles " + now + "%, the " + n + " before that " + before + "%. " +
        (now - before >= 5 ? "Improving." : before - now >= 5 ? "Slipping, or facing harder missions." : "Holding steady.");
    }
    $("rec-trend-note").textContent = note;
  }

  function paintTopics(s) {
    var box = $("rec-topics"), names = Object.keys(s.topics);
    box.innerHTML = "";
    var weak = names.filter(function (t) { return s.topics[t][0] < s.topics[t][1]; }).sort(function (a, b) {
      var x = s.topics[a], y = s.topics[b];
      return x[0] / x[1] - y[0] / y[1] || (y[1] - y[0]) - (x[1] - x[0]) || (a < b ? -1 : 1);
    }).slice(0, 6);
    if (!weak.length) {
      box.appendChild(el("li", "rec-empty", names.length
        ? "No misses on any topic so far."
        : "Topics show up here after an Easy, Medium or Hard battle."));
      return;
    }
    weak.forEach(function (t) {
      var li = el("li", "");
      li.appendChild(el("span", "topic-name", t));
      li.appendChild(el("span", "topic-count", s.topics[t][0] + " of " + s.topics[t][1] + " right"));
      box.appendChild(li);
    });
  }

  function paintLog(list, c) {
    var body = $("rec-log"), flagged = afterAnswers(list);
    body.innerHTML = "";
    list.slice().reverse().slice(0, logLimit).forEach(function (b) {
      var tr = el("tr", ""), name = el("td", "", missionName(b.key));
      if (flagged[b.id]) name.appendChild(el("span", "log-tag", "answers seen before"));
      tr.appendChild(el("td", "log-date", day(b.at) + ", " + time(b.at)));
      tr.appendChild(name);
      tr.appendChild(el("td", "num", b.hits + "/" + b.total));
      tr.appendChild(el("td", "num", accuracy(b) + "%"));
      tr.appendChild(el("td", "num", duration(b.ms)));
      tr.appendChild(el("td", "num log-merit", "+" + c.gains[b.id].total));
      var result = Honours.resultFor(accuracy(b)), td = el("td", "log-result", result.name);
      td.insertBefore(el("span", "log-stars" + (c.gains[b.id].closed ? " is-void" : ""), Honours.starText(result.stars)), td.firstChild);
      if (c.gains[b.id].speed) {
        var fast = el("span", "log-bolt");
        fast.innerHTML = Honours.bolt(true);
        fast.title = "Speed bonus earned";
        td.appendChild(fast);
      }
      tr.appendChild(td);
      body.appendChild(tr);
    });
    var more = $("rec-more");
    more.hidden = list.length <= logLimit;
    more.textContent = "Show all " + list.length + " battles";
  }

  function paintSquad() {
    var list = players(), body = $("rec-squad");
    $("rec-squad-panel").hidden = list.length < 2;
    body.innerHTML = "";
    list.forEach(function (p) {
      var s = summary(log(p.id)), c = Honours.career(log(p.id)), tr = el("tr", p.id === viewing ? "is-viewing" : ""), td = el("td", "");
      var b = el("button", "link", p.name);
      b.type = "button";
      b.addEventListener("click", function () { viewing = p.id; logLimit = LOG_PAGE; payTier = null; tabset.go("climb", true); render(); window.scrollTo(0, 0); });
      td.appendChild(b);
      tr.appendChild(td);
      tr.appendChild(el("td", "", c.rank.name));
      tr.appendChild(el("td", "num", String(c.awards)));
      tr.appendChild(el("td", "num", String(s.battles)));
      tr.appendChild(el("td", "num", s.battles ? s.accuracy + "%" : "–"));
      tr.appendChild(el("td", "num", c.won + " of " + BUCKETS));
      tr.appendChild(el("td", "", s.last ? day(s.last.at) : "No battles yet"));
      body.appendChild(tr);
    });
  }

  function paintMedals(c) {
    var box = $("rec-medals");
    box.innerHTML = "";
    $("rec-medal-count").textContent = c.awards + " of " + Honours.MEDALS.length + " earned";
    Honours.GROUPS.forEach(function (title, g) {
      var ul = el("ul", "medals");
      box.appendChild(el("h4", "medal-group", title));
      c.medals.forEach(function (m) { if (m.medal.group === g) ul.appendChild(medalCard(m)); });
      box.appendChild(ul);
    });
  }

  function medalCard(m) {
    var li = el("li", "medal" + (m.level ? " has-" + m.level : "")), art = el("div", "medal-pic"), body = el("div", "medal-body");
    var levels = el("ol", "levels"), bar = el("span", "medal-bar"), fill = el("i", "");
    art.innerHTML = Honours.medalArt(m.medal, m.level);          // built from constants, no player text
    body.appendChild(el("strong", "", m.medal.name));
    body.appendChild(el("p", "medal-task", m.medal.what));
    if (m.medal.rank) body.appendChild(el("p", "medal-rank", m.medal.rank));
    m.medal.steps.forEach(function (n, i) {
      var got = i < m.level, step = el("li", "level level-" + (i + 1) + (got ? " is-got" : i === m.level ? " is-next" : ""));
      step.appendChild(el("i", ""));
      step.appendChild(el("span", "", Honours.METALS[i + 1]));
      step.appendChild(el("b", "", got ? "Earned" : String(n)));
      levels.appendChild(step);
    });
    body.appendChild(levels);
    if (m.goal) {
      fill.style.width = 100 * m.value / m.goal + "%";
      bar.appendChild(fill);
      body.appendChild(bar);
    }
    body.appendChild(el("span", "medal-count", m.goal
      ? m.value + " of " + m.goal + " for " + Honours.METALS[m.level + 1].toLowerCase() : "All three levels earned"));
    li.appendChild(art); li.appendChild(body);
    return li;
  }

  /* ───────── Climb tab: where am I, what do I do now, what does it pay ───────── */

  function focusGrade(c) { return c.lastKey && c.lastKey !== "super" ? +c.lastKey.split(".")[0] : hooks.grade(); }

  function paintClimb(c) {
    var list = c.next ? Honours.needs(c, c.next) : [], open = list.filter(function (n) { return !Honours.met(n); }), box = $("climb-needs");
    var name = c.next && c.next.name, k = open.length === 1 ? open[0].need - open[0].have : 0;
    $("climb-title").textContent = !c.next ? "You hold the highest rank"
      : open.length > 1 ? "What you need to become a " + name
      : { points: "Get " + plural(k, "more point"), grades: "Complete " + plural(k, "more grade"),
          missions: "Win " + plural(k, "more mission"), flawless: "Finish " + plural(k, "more mission") + " perfectly",
          speed: "Win " + plural(k, "more mission") + " in time" }[open[0].id] + " to become a " + name;
    $("climb-from").innerHTML = Honours.insignia(c.rank);
    $("climb-from-name").textContent = c.rank.name;
    $("climb-goal").hidden = !c.next;
    if (c.next) {
      $("climb-to").innerHTML = Honours.insignia(c.next);
      $("climb-to-name").textContent = c.next.name;
      $("climb-to-note").textContent = "Next rank";
    }
    box.innerHTML = "";
    if (!c.next) box.appendChild(el("li", "", "You have " + Honours.num(c.merit) + " points."));
    list.forEach(function (n) {
      var li = el("li", Honours.met(n) ? "is-met" : ""), top = el("div", "need-top"), bar = el("div", "merit-bar"), fill = el("i", "");
      top.appendChild(el("span", "", n.label));
      top.appendChild(el("strong", "", (Honours.met(n) ? "✓ " : "") + Honours.num(n.have) + " of " + Honours.num(n.need)));
      fill.style.width = 100 * Math.min(1, n.have / n.need) + "%";
      bar.appendChild(fill);
      li.appendChild(top); li.appendChild(bar);
      if (n.id === "grades" && !Honours.met(n)) {
        var best = Object.keys(c.gradeWins).filter(function (g) { return c.gradeWins[g] < 4; })
          .sort(function (a, b) { return c.gradeWins[b] - c.gradeWins[a] || a - b; })[0];
        if (best) li.appendChild(el("p", "", "Closest: Grade " + best + ". Still to win: " + TIERS.filter(function (t) {
          return !(c.stars[best + "." + t[0]] >= 2);
        }).map(function (t) { return t[1]; }).join(", ")));
      }
      box.appendChild(li);
    });
    var lost = Honours.blocked(c) ? Honours.spoiled(c).map(missionName) : [];
    $("climb-note").hidden = !lost.length;
    $("climb-note").textContent = lost.length ? name + " is out of reach for this soldier, because answers were unlocked before these missions were won: " +
      lost.join(", ") + "." : "";
  }

  // One mission to play now, the first that earns a promotion if any does, and two others.
  function paintOrders(c) {
    var box = $("rec-orders"), list = Honours.orders(c, hooks.size, focusGrade(c));
    function effect(o) { return Honours.effect(c, o.key, hooks.size(o.key), o.kind === "speed" ? Math.max(2, c.stars[o.key] || 0) : o.star, o.kind === "speed"); }
    var up = list.filter(function (o) { return c.next && /^Makes/.test(effect(o)); })[0], first = up || list[0];
    box.innerHTML = "";
    $("do-now").hidden = !first;
    $("rec-orders-title").textContent = first ? "Do this now" : "Every star and speed bonus near your grade is yours";
    $("rec-more-orders").hidden = list.length < 2;
    if (first) {
      $("do-name").textContent = missionName(first.key);
      $("do-text").textContent = first.text;
      $("do-points").textContent = "+" + first.points + " points";
      $("do-effect").textContent = effect(first);
      $("do-go").onclick = function () { hooks.play(first.key); };
    }
    list.forEach(function (o) {
      if (o === first) return;
      var li = el("li", "order"), body = el("div", "do-body"), gain = el("div", "do-gain"), go = el("button", "btn btn-ghost", "Start");
      body.appendChild(el("strong", "", missionName(o.key)));
      body.appendChild(el("p", "", o.text));
      gain.appendChild(el("strong", "", "+" + o.points + " points"));
      gain.appendChild(el("span", "", effect(o)));
      go.type = "button";
      go.setAttribute("aria-label", "Start " + missionName(o.key));
      go.addEventListener("click", function () { hooks.play(o.key); });
      li.appendChild(body); li.appendChild(gain); li.appendChild(go);
      box.appendChild(li);
    });
    payGrade = first && first.key !== "super" ? +first.key.split(".")[0] : focusGrade(c);
    if (!payTier) payTier = first ? (first.key === "super" ? "super" : first.key.split(".")[1]) : "easy";
  }

  var payTier = null, payGrade = null;        // mission shown in "How many points will I get?"

  function paintPay(c) {
    var key = payTier === "super" ? "super" : payGrade + "." + payTier, total = hooks.size(key), value = Honours.starValue(key);
    var tabs = $("pay-tabs"), box = $("payoffs");
    tabs.innerHTML = "";
    TIERS.concat([["super", "Super Challenger"]]).forEach(function (t) {
      var b = el("button", "pay-" + t[0], t[1]);
      b.type = "button";
      b.setAttribute("aria-pressed", String(t[0] === payTier));
      b.addEventListener("click", function () { payTier = t[0]; paintPay(c); tabs.querySelector(".pay-" + t[0]).focus(); });
      tabs.appendChild(b);
    });
    var had = c.stars[key] || 0, shut = !!c.closed[key];
    $("pay-mission").textContent = missionName(key) + " has " + total + " questions. " + (shut ? "You unlocked its answers, so it pays no more points."
      : had ? "You already have " + plural(had, "star") + " here, so you would earn:" : "You would earn:");
    box.innerHTML = "";
    function card(art, when, name, points, cls) {
      var li = el("li", cls || ""), pic = el("span", "payoff-pic");
      pic.innerHTML = art;
      li.appendChild(pic);
      li.appendChild(el("span", "payoff-when", when));
      li.appendChild(el("strong", "", points));
      li.appendChild(el("span", "payoff-name", name));
      box.appendChild(li);
    }
    function stars(n) { return "<span class='mini-stars'>" + Honours.starRow(n) + "</span>"; }
    card(stars(0), "Fewer than " + Honours.hitsFor(1, total) + " right", "Failed. Try again.", "0 points", "is-fail");
    [1, 2, 3].forEach(function (n) {
      card(stars(n), n === 3 ? "All " + total + " right" : Honours.hitsFor(n, total) + " or more right",
        ["Passed. ", "Won. ", "Flawless. "][n - 1] + (shut ? "" : n <= had ? "Already yours." : Honours.effect(c, key, total, n, false) + "."),
        (shut ? 0 : Math.max(0, n - had) * value) + " points");
    });
    card(Honours.bolt(true), Honours.hitsFor(2, total) + " or more right, inside " + Honours.minutes(Honours.limitMs(key, total)),
      c.speed[key] ? "Speed bonus. Already yours." : shut ? "Speed bonus." : "Speed bonus, added on top.",
      "+" + (shut || c.speed[key] ? 0 : value) + " points", "is-speed");
  }

  function paintLadder(c) {
    var box = $("rec-ladder");
    box.innerHTML = "";
    Honours.RANKS.forEach(function (r, i) {
      var li = el("li", i < c.rankNo ? "is-past" : i === c.rankNo ? "is-now" : "is-next"), art = el("div", "ladder-pic");
      art.innerHTML = Honours.insignia(r);
      li.appendChild(art);
      li.appendChild(el("strong", "", r.name));
      li.appendChild(el("span", "", Honours.num(r.merit) + " points"));
      if (r.flawless || r.grades) li.appendChild(el("span", "ladder-extra", "and more, see below"));
      if (i === c.rankNo || i === c.rankNo + 1) li.appendChild(el("em", "", i === c.rankNo ? "You" : "Next"));
      box.appendChild(li);
    });

    var top = $("rec-top");
    top.innerHTML = "";
    Honours.RANKS.forEach(function (r, i) {
      if (!r.grades && !r.missions) return;
      var li = el("li", i <= c.rankNo ? "is-past" : ""), art = el("div", "top-pic"), body = el("div", ""), list = el("ul", ""), state = Honours.needs(c, r);
      art.innerHTML = Honours.insignia(r);
      body.appendChild(el("strong", "", r.name));
      Honours.asks(r).forEach(function (text, n) {
        var done = Honours.met(state[n]);
        list.appendChild(el("li", done ? "is-met" : "", text + (done ? "\u00a0✓" : "")));
      });
      body.appendChild(list);
      li.appendChild(art); li.appendChild(body);
      top.appendChild(li);
    });
  }

  /* ───────── Tabs ───────── */

  var tabset = null;                           // wired in init; the panes slide and fade (js/ui.js)

  function render() {
    var p = byId(viewing) || current();
    viewing = p ? p.id : null;
    var list = log(viewing), s = summary(list), any = list.length > 0, c = Honours.career(list);
    $("rec-badge").innerHTML = Honours.insignia(c.rank);
    $("rec-rank").textContent = c.rank.name + " · " + Honours.num(c.merit) + " points · " + c.awards + (c.awards === 1 ? " medal" : " medals");
    $("rec-rank").hidden = !p;
    $("rec-name").textContent = p ? p.name : "No soldier yet";
    $("rec-status").textContent = !p ? "Enlist a soldier to start a record."
      : any ? "Last battle " + day(s.last.at).replace(/^(Today|Yesterday)$/, function (w) { return w.toLowerCase(); }) +
          ": " + missionName(s.last.key) + ", " + s.last.hits + " of " + s.last.total + "."
      : "No battles yet. Finish a mission and it will show up here.";
    $("rec-rename").hidden = !p;
    $("rec-export").disabled = !players().some(function (x) { return log(x.id).length; });

    var tiles = $("rec-tiles");
    tiles.innerHTML = "";
    tiles.appendChild(tile("Battles fought", String(s.battles)));
    tiles.appendChild(tile("Accuracy", any ? s.accuracy + "%" : "–", any ? s.hits + " of " + s.total + " targets" : ""));
    tiles.appendChild(tile("Missions won", c.won + " of " + BUCKETS, "Won at " + WON_AT + "% or more"));
    tiles.appendChild(tile("Time in battle", any ? duration(s.ms) : "–"));
    tiles.appendChild(tile("Longest streak", any ? "×" + s.streak : "–"));
    tiles.appendChild(tile("Stars and speed bonuses", c.starTotal + c.speedTotal + " of " + 4 * BUCKETS, plural(c.starTotal, "star") + ", " + c.speedTotal + (c.speedTotal === 1 ? " speed bonus" : " speed bonuses")));

    $("rec-detail").hidden = !any;
    $("rec-log-panel").hidden = !any;
    if (any) { paintMap(s, c); paintTrend(list); paintTopics(s); paintLog(list, c); }
    paintClimb(c);
    paintOrders(c);
    paintPay(c);
    paintMedals(c);
    paintLadder(c);
    paintSquad();
  }

  /* ───────── Report file ───────── */

  function csvCell(v) {
    v = String(v);
    if (/^[=+\-@]/.test(v)) v = "'" + v;         // keeps a spreadsheet from reading a name as a formula
    return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function stamp(at) {
    var d = new Date(at), two = function (n) { return (n < 10 ? "0" : "") + n; };
    return [d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()), two(d.getHours()) + ":" + two(d.getMinutes())];
  }
  function reportCsv() {
    var rows = [["Soldier", "Date", "Time", "Mission", "Correct", "Questions", "Skipped", "Accuracy %", "Result", "Stars", "Points earned", "Score", "Minutes", "Answers seen before"]];
    players().forEach(function (p) {
      var list = log(p.id), flagged = afterAnswers(list), c = Honours.career(list);
      list.forEach(function (b) {
        var w = stamp(b.at), result = Honours.resultFor(accuracy(b));
        rows.push([p.name, w[0], w[1], missionName(b.key), b.hits, b.total, b.skipped, accuracy(b),
          result.name, result.stars, c.gains[b.id].total, b.score, (b.ms / 60000).toFixed(1), flagged[b.id] ? "Yes" : "No"]);
      });
    });
    return rows.map(function (r) { return r.map(csvCell).join(","); }).join("\r\n") + "\r\n";
  }
  function exportReport() {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + reportCsv()], { type: "text/csv;charset=utf-8" }));
    a.download = "math-battle-report-" + stamp(Date.now())[0] + ".csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
  }

  /* ───────── Wiring ───────── */

  function init(h) {
    hooks = h;
    paintPicker();
    tabset = root.MathUI.tabs("rec", ["climb", "medals", "progress"]);
    $("soldier").addEventListener("change", function () { choose(this.value); });
    $("soldier-new").addEventListener("click", function () { hooks.newPlayer(); });
    $("name-form").addEventListener("submit", submitName);
    $("name-cancel").addEventListener("click", closeName);
    $("name-modal").addEventListener("click", function (e) { if (e.target === this) closeName(); });
    $("name-modal").addEventListener("keydown", function (e) { if (e.key === "Escape") closeName(); });
    $("rec-rename").addEventListener("click", function () { askName({ rename: viewing }); });
    $("rec-export").addEventListener("click", exportReport);
    $("rec-more").addEventListener("click", function () { logLimit = Infinity; render(); });
    window.addEventListener("scroll", function () { $("rec-tip").hidden = true; }, { passive: true });
  }

  root.MathRecord = {
    init: init,
    current: current,
    log: log,
    askName: askName,
    add: add,
    markSeen: markSeen,
    players: players, byId: byId, setPlayer: setPlayer, touch: touch,
    outbox: outbox, delivered: delivered, merge: merge, install: install, create: create, forget: forget,
    // Repaints what is on screen after progress arrived from another device.
    refresh: function () { paintPicker(); if ($("screen-record").classList.contains("is-active")) render(); },
    // The current soldier's career, or what it was before one battle.
    career: function (without) {
      var p = current();
      return Honours.career(log(p && p.id).filter(function (b) { return b.id !== without; }));
    },
    best: function (key) { var p = current(); return p ? best(log(p.id), key) : null; },
    show: function () { var p = current(); viewing = p ? p.id : null; logLimit = LOG_PAGE; payTier = null; tabset.go("climb", true); render(); },
    viewing: function () { return viewing; },
    choose: choose,
    reportCsv: reportCsv
  };
})(window);
