/* Math Battle — stars, merit, career ranks and medals.
 *
 * Everything here is worked out from a soldier's battle log (js/record.js), so nothing extra is
 * stored and battles fought before this existed count too.
 *
 *   Stars   each mission has three: 60% (passed), 80% (won) and 100% (flawless). Each counts once.
 *   Speed   winning a mission inside its time limit earns its speed bonus, once. Only a win
 *           counts, so rushing and missing never pays.
 *   Merit   the points: the mission's star value for every star and for the speed bonus.
 *   Rank    set by total merit. The top five ranks also ask for complete grades (all four
 *           difficulties won), perfect missions and wins in time, and Field Marshal for every
 *           mission won. Those are what the four medals of group 0 reward, so these medals count
 *           for rank and the other eight are extra. A rank never goes down.
 *   Medals  twelve, each with a bronze, silver and gold level. They give no points.
 *
 * A failed mission (under 60%) counts for nothing: no points and no progress on any medal.
 *
 * Once the answers of a mission have been unlocked it earns no more stars or speed bonus. Passing
 * it still counts as a passed mission for the Campaign Medal and Roll Call, nothing else.
 */
(function (root) {
  "use strict";

  var STAR_VALUE = { easy: 10, medium: 20, hard: 40, extreme: 80, "super": 200 };
  // Time allowed for the speed bonus, in seconds per question.
  var SPEED = { easy: 30, medium: 60, hard: 90, extreme: 180, "super": 300 };
  var METALS = ["", "Bronze", "Silver", "Gold"];

  // Result of one battle by accuracy (highest first).
  var RESULTS = [
    { min: 100, stars: 3, name: "Flawless", verdict: "Every target neutralized." },
    { min: 80, stars: 2, name: "Victory", verdict: "Mission won." },
    { min: 60, stars: 1, name: "Passed", verdict: "Mission passed." },
    { min: 0, stars: 0, name: "Failed", verdict: "No points this time. Try the mission again." }
  ];

  var RANKS = [
    { name: "Recruit", merit: 0, metal: 0, dot: true },
    { name: "Private", merit: 10, metal: 0, chev: 1 },
    { name: "Corporal", merit: 40, metal: 0, chev: 2 },
    { name: "Sergeant", merit: 100, metal: 0, chev: 3 },
    { name: "Lieutenant", merit: 200, metal: 2, stars: 1 },
    { name: "Captain", merit: 350, metal: 2, stars: 2 },
    { name: "Major", merit: 550, grades: 1, metal: 2, stars: 3 },
    { name: "Colonel", merit: 900, grades: 2, metal: 3, stars: 1, bars: 2 },
    { name: "Brigadier", merit: 1400, grades: 4, flawless: 5, metal: 3, stars: 3, bars: 2 },
    { name: "General", merit: 2200, grades: 8, flawless: 5, speed: 5, metal: 3, stars: 1, swords: true },
    { name: "Field Marshal", merit: 3500, missions: 49, flawless: 15, speed: 15, metal: 3, stars: 1, swords: true, wreath: true }
  ];

  function many(n, one, more) { return n === 1 ? one : more.replace("#", n); }

  // `what` says what to count, `steps` how many are needed for bronze, silver and gold.
  // `value` reads the count from a career. `task` is one level in words, for the ceremonies.
  var MEDALS = [
    { id: "grade", group: 0, name: "Grade Commander", ribbon: ["#27496d", "#7db7e8"], emblem: "flag", burst: true, steps: [1, 4, 8],
      what: "Complete a grade: win its Easy, Medium, Hard and Extreme missions.",
      rank: "Bronze for Major, silver for Brigadier, gold for General. Colonel needs 2 grades.",
      value: function (c) { return c.gradesWon; }, task: function (n) { return "Win Easy, Medium, Hard and Extreme in " + many(n, "one grade", "# grades"); } },
    { id: "flawless", group: 0, name: "Sharpshooter", ribbon: ["#5c1f4a", "#e08ac4"], emblem: "target", steps: [1, 5, 15],
      what: "Finish missions perfectly, with every answer right.",
      rank: "Silver for Brigadier and General, gold for Field Marshal.",
      value: function (c) { return c.flawless; }, task: function (n) { return many(n, "Hit every target in a mission", "Hit every target in # missions"); } },
    { id: "speed", group: 0, name: "Quick March", ribbon: ["#2b3a5c", "#9fb3e0"], emblem: "watch", steps: [1, 5, 15],
      what: "Win missions before the timer runs out.",
      rank: "Silver for General, gold for Field Marshal.",
      value: function (c) { return c.speedTotal; }, task: function (n) { return many(n, "Win a mission in time", "Win # missions in time"); } },
    { id: "super", group: 0, name: "Challenger Crown", ribbon: ["#1a1a1a", "#ffd24a"], emblem: "crown", burst: true, steps: [12, 16, 20],
      what: "Your best result in Super Challenger, out of 20.",
      rank: "Silver for Field Marshal.",
      value: function (c) { return c.superHits; }, task: function (n) { return "Hit " + n + " of 20 in Super Challenger"; } },
    { id: "easy", group: 1, name: "Green Shield", ribbon: ["#4d8a2a", "#9be15d"], emblem: "chev1", steps: [1, 4, 12],
      what: "Win different Easy missions.",
      value: function (c) { return c.wins.easy; }, task: function (n) { return many(n, "Win an Easy mission", "Win # different Easy missions"); } },
    { id: "medium", group: 1, name: "Amber Shield", ribbon: ["#8f7a10", "#f2d544"], emblem: "chev2", steps: [1, 4, 12],
      what: "Win different Medium missions.",
      value: function (c) { return c.wins.medium; }, task: function (n) { return many(n, "Win a Medium mission", "Win # different Medium missions"); } },
    { id: "hard", group: 1, name: "Valour Star", ribbon: ["#93480a", "#ff8f2b"], emblem: "star", burst: true, steps: [1, 3, 8],
      what: "Win different Hard missions.",
      value: function (c) { return c.wins.hard; }, task: function (n) { return many(n, "Win a Hard mission", "Win # different Hard missions"); } },
    { id: "extreme", group: 1, name: "Crimson Star", ribbon: ["#8c1d10", "#ff5a47"], emblem: "flame", burst: true, steps: [1, 3, 8],
      what: "Win different Extreme missions.",
      value: function (c) { return c.wins.extreme; }, task: function (n) { return many(n, "Win an Extreme mission", "Win # different Extreme missions"); } },
    { id: "streak", group: 2, name: "Rapid Fire", ribbon: ["#1f5a55", "#6fd6c8"], emblem: "bolt", steps: [5, 10, 20],
      what: "Your most hits in a row in one mission.",
      value: function (c) { return c.streak; }, task: function (n) { return n + " hits in a row in one mission"; } },
    { id: "comeback", group: 2, name: "Never Retreat", ribbon: ["#5b3d1e", "#d9a066"], emblem: "rise", steps: [1, 3, 8],
      what: "Go back and win missions you did not win the first time.",
      value: function (c) { return c.comebacks; }, task: function (n) { return many(n, "Go back and win a mission you did not win the first time", "Go back and win # missions you did not win the first time"); } },
    { id: "battles", group: 2, name: "Campaign Medal", ribbon: ["#3c4a24", "#cdbf8f"], emblem: "swords", steps: [5, 25, 75],
      what: "Pass missions. Passing the same one again counts too.",
      value: function (c) { return c.passed; }, task: function (n) { return "Pass " + n + " missions"; } },
    { id: "days", group: 2, name: "Roll Call", ribbon: ["#6a4a12", "#f7c873"], emblem: "sun", steps: [3, 7, 30],
      what: "Pass a mission on different days.",
      value: function (c) { return c.days; }, task: function (n) { return "Pass a mission on " + n + " different days"; } }
  ];
  var GROUPS = ["Medals that count for your rank", "Extra medals for winning missions", "More extra medals"];

  /* ───────── Sums ───────── */

  function resultFor(pct) {
    for (var i = 0; i < RESULTS.length; i++) if (pct >= RESULTS[i].min) return RESULTS[i];
    return RESULTS[RESULTS.length - 1];
  }
  function tierOf(key) { return key === "super" ? "super" : key.split(".")[1]; }
  function starValue(key) { return STAR_VALUE[tierOf(key)]; }
  function limitMs(key, total) { return SPEED[tierOf(key)] * 1000 * total; }
  // Hits needed out of `total` for the first, second or third star.
  function hitsFor(star, total) {
    var min = RESULTS[3 - star].min, h = 0;
    while (Math.round(100 * h / total) < min) h++;
    return h;
  }

  // What a rank asks for, with how much of it a career has.
  function needs(c, rank) {
    var out = [{ id: "points", label: "Points", have: c.merit, need: rank.merit }];
    if (rank.grades) out.push({ id: "grades", label: "Grades where you won Easy, Medium, Hard and Extreme", have: c.gradesWon, need: rank.grades });
    if (rank.missions) out.push({ id: "missions", label: "Missions won, Super Challenger included", have: c.won, need: rank.missions });
    if (rank.flawless) out.push({ id: "flawless", label: "Perfect missions, every answer right", have: c.flawless, need: rank.flawless });
    if (rank.speed) out.push({ id: "speed", label: "Missions won before time ran out", have: c.speedTotal, need: rank.speed });
    return out;
  }
  function met(n) { return n.have >= n.need; }
  // The same as whole sentences, for the list of top ranks and the promotion screen.
  function asks(rank) {
    return [num(rank.merit) + " points"]
      .concat(rank.grades ? ["Win Easy, Medium, Hard and Extreme in " + many(rank.grades, "one grade", "# grades")] : [])
      .concat(rank.missions ? ["Win all " + rank.missions + " missions, Super Challenger included"] : [])
      .concat(rank.flawless ? ["Finish " + rank.flawless + " missions perfectly"] : [])
      .concat(rank.speed ? ["Win " + rank.speed + " missions before time runs out"] : []);
  }
  function missing(c) {
    return inWords(needs(c, c.next).filter(function (n) { return !met(n); }).map(function (n) {
      var k = n.need - n.have;
      return num(k) + " " + { points: "point", grades: "complete grade", missions: "more win", flawless: "perfect mission", speed: "win" }[n.id] +
        (k === 1 ? "" : "s") + (n.id === "speed" ? " in time" : "");
    }));
  }
  function inWords(list) { return list.length < 2 ? list.join("") : list.slice(0, -1).join(", ") + " and " + list[list.length - 1]; }

  // Missions whose answers were unlocked before they were won: they can never be won any more.
  function spoiled(c) { return Object.keys(c.closed).filter(function (k) { return !(c.stars[k] >= 2); }); }
  // True when the next rank is out of reach for good because of them.
  function blocked(c) {
    var lost = spoiled(c), grades = {};
    if (!c.next || !lost.length) return false;
    lost.forEach(function (k) { if (k !== "super") grades[k.split(".")[0]] = true; });
    return !!c.next.missions || (c.next.grades || 0) > 12 - Object.keys(grades).length;
  }

  // A soldier's whole career from the battle log (oldest battle first).
  function career(list) {
    var grades = {};
    var c = { merit: 0, stars: {}, speed: {}, best: {}, closed: {}, gains: {},
      wins: { easy: 0, medium: 0, hard: 0, extreme: 0, "super": 0 },
      superHits: 0, gradesWon: 0, flawless: 0, streak: 0, comebacks: 0, won: 0, passed: 0, days: 0,
      starTotal: 0, speedTotal: 0, lastKey: null, list: list, gradeWins: grades };
    var days = {}, beaten = {}, back = {};
    list.forEach(function (b) {
      var now = resultFor(Math.round(100 * b.hits / b.total)).stars;
      var gain = c.gains[b.id] = { newStars: 0, stars: 0, speed: 0, total: 0, closed: !!c.closed[b.key],
        inTime: b.ms <= limitMs(b.key, b.total) };
      c.lastKey = b.key;
      if (now > 0) {
        c.passed++;
        var d = new Date(b.at);
        days[d.getFullYear() + "-" + d.getMonth() + "-" + d.getDate()] = true;
      }
      if (!gain.closed) {
        var had = c.stars[b.key] || 0;
        c.best[b.key] = Math.max(c.best[b.key] || 0, b.hits);
        if (now > had) {
          gain.newStars = now - had;
          gain.stars = gain.newStars * starValue(b.key);
          c.stars[b.key] = now;
        }
        if (now >= 2 && gain.inTime && !c.speed[b.key]) {
          c.speed[b.key] = true;
          gain.speed = starValue(b.key);
        }
        if (now < 2 && had < 2) beaten[b.key] = true;
        if (now >= 2 && beaten[b.key]) back[b.key] = true;
        if (now > 0) c.streak = Math.max(c.streak, b.streak);
        if (b.key === "super" && now > 0) c.superHits = Math.max(c.superHits, b.hits);
      }
      gain.total = gain.stars + gain.speed;
      c.merit += gain.total;
      if (b.seen) c.closed[b.key] = true;
    });
    Object.keys(c.stars).forEach(function (key) {
      var s = c.stars[key], g = key.split(".")[0];
      c.starTotal += s;
      if (s === 3) c.flawless++;
      if (s < 2) return;
      c.wins[tierOf(key)]++; c.won++;
      if (key !== "super") { grades[g] = (grades[g] || 0) + 1; if (grades[g] === 4) c.gradesWon++; }
    });
    c.days = Object.keys(days).length;
    c.speedTotal = Object.keys(c.speed).length;
    c.comebacks = Object.keys(back).length;

    c.medals = MEDALS.map(function (m) {
      var v = m.value(c), level = m.steps.filter(function (s) { return v >= s; }).length;
      return { medal: m, value: v, level: level, goal: m.steps[level] || null };
    });
    c.awards = c.medals.filter(function (m) { return m.level > 0; }).length;

    c.rankNo = 0;
    while (c.rankNo < RANKS.length - 1 && needs(c, RANKS[c.rankNo + 1]).every(met)) c.rankNo++;
    c.rank = RANKS[c.rankNo];
    c.next = RANKS[c.rankNo + 1] || null;
    return c;
  }

  // What reaching `stars` in a mission (in time, if `fast`) would do for a soldier, in words. It is
  // worked out by adding that battle to the log, so it can never promise a rank that would not come.
  function effect(c, key, total, stars, fast) {
    if (!c.next) return "Highest rank held";
    var then = career(c.list.concat([{ id: "what-if", at: Date.now(), key: key, hits: hitsFor(stars, total), total: total,
      streak: 0, ms: fast ? 0 : Infinity }]));
    if (then.rankNo > c.rankNo) return "Makes you a " + then.rank.name;
    if (needs(c, c.next).length === 1) return "Then " + toNext(then);
    // The top ranks ask for several things, so say which of them this mission moves.
    var g = key.split(".")[0], out = [], next = c.next;
    if (then.gradesWon > c.gradesWon) out.push("completes Grade " + g);
    else if (next.grades && then.won > c.won && key !== "super") out.push("brings Grade " + g + " closer to complete");
    if (next.missions && then.won > c.won) out.push("adds a win");
    if (next.flawless && then.flawless > c.flawless) out.push("adds a perfect mission");
    if (next.speed && then.speedTotal > c.speedTotal) out.push("adds a win in time");
    if (!out.length) out.push("adds points");
    return inWords(out).replace(/^./, function (x) { return x.toUpperCase(); });
  }

  // How much of what the next rank asks for a soldier has, 0 to 1.
  function progress(c) {
    if (!c.next) return 1;
    var list = needs(c, c.next);
    return list.reduce(function (sum, n) { return sum + Math.min(1, n.have / n.need); }, 0) / list.length;
  }
  function toNext(c) { return c.next ? missing(c) + " to " + c.next.name : "Highest rank reached"; }
  function num(n) { return n.toLocaleString("en-IN"); }

  // Medal levels reached between two careers.
  function newMedals(before, after) {
    return after.medals.filter(function (m, i) { m.was = before.medals[i].level; return m.level > m.was; });
  }
  // The unfinished medal nearest its next level.
  function nearest(c) {
    return c.medals.filter(function (m) { return m.goal && m.value > 0; }).sort(function (a, b) {
      return b.value / b.goal - a.value / a.goal || (a.goal - a.value) - (b.goal - b.value);
    })[0] || null;
  }

  function minutes(ms) { return Math.round(ms / 60000) + " min"; }

  // The next thing a mission can still pay: {kind, text, points} or null when it is all earned.
  function offer(c, key, total) {
    if (c.closed[key]) return null;
    var n = c.stars[key] || 0;
    var best = c.best[key], had = best == null ? "" : " Your best is " + best + ".";
    if (n < 3) {
      var need = hitsFor(n + 1, total);
      return { kind: "star", star: n + 1, gap: (need - (best || 0)) / total, points: starValue(key),
        text: ["Get " + need + " of " + total + " right to pass.", "Get " + need + " of " + total + " right to win.", "Get all " + total + " right for the third star."][n] + had };
    }
    return speedOffer(c, key, total);
  }
  function speedOffer(c, key, total) {
    if (c.closed[key] || c.speed[key]) return null;
    return { kind: "speed", gap: 0.15, points: starValue(key),
      text: "Win again inside " + minutes(limitMs(key, total)) + " for the speed bonus." };
  }

  // Three missions worth playing next, easiest gain first: one to improve, one new, one for speed.
  // When the next rank asks for whole grades or every mission, the missions that finish them lead.
  function orders(c, size, grade) {
    var tiers = ["easy", "medium", "hard", "extreme"], old = [], fresh = [], fast = [], goals = [], out = [], key, g, i;
    function add(list, key, o, isNew) { if (o) { o.key = key; o.isNew = !!isNew; list.push(o); } }
    for (key in c.best) {
      add(old, key, offer(c, key, size(key)));
      if (c.stars[key] >= 2) add(fast, key, speedOffer(c, key, size(key)));
    }
    var near = [grade, grade + 1, grade - 1, grade + 2, grade - 2];
    for (i = 0; i < near.length && fresh.length < 4; i++) {
      g = near[i];
      if (g < 1 || g > 12) continue;
      tiers.forEach(function (t, n) {
        var k = g + "." + t;
        if (c.best[k] == null && !c.closed[k]) {
          add(fresh, k, offer(c, k, size(k)), true);
          fresh[fresh.length - 1].gap = 0.25 + n * 0.12 + i * 0.2;
        }
      });
    }
    function win(k, gap) {
      if (c.closed[k] || c.stars[k] >= 2) return;
      var total = size(k), need = hitsFor(2, total), best = c.best[k];
      goals.push({ kind: "star", star: 2, key: k, isNew: best == null, gap: gap - (best || 0) / total * 0.1, points: (2 - (c.stars[k] || 0)) * starValue(k),
        text: "Get " + need + " of " + total + " right to win." + (best == null ? "" : " Your best is " + best + ".") });
    }
    var unmet = c.next ? needs(c, c.next).filter(function (n) { return !met(n); }) : [];
    function wants(id) { return unmet.filter(function (n) { return n.id === id; })[0]; }
    var open = wants("grades") || wants("missions"), third = [];
    if (open) {
      var lost = {};
      spoiled(c).forEach(function (k) { lost[k.split(".")[0]] = true; });
      for (g = 1; g <= 12; g++) {
        if (open.id === "grades" && lost[g]) continue;
        // The grade with the most wins first, then the one nearest the soldier's own.
        for (i = 0; i < 4; i++) win(g + "." + tiers[i], 10 * (4 - (c.gradeWins[g] || 0)) + Math.abs(g - grade) + i * 0.15);
      }
      if (open.id === "missions") win("super", 100);
    }
    function byGap(a, b) { return a.gap - b.gap || b.points - a.points; }
    [old, fresh, fast, goals].forEach(function (l) { l.sort(byGap); });
    function take(list) {
      var o = list.filter(function (x) { return !out.some(function (y) { return y.key === x.key; }); })[0];
      if (o && out.length < 3) out.push(o);
      return !!o;
    }
    if (c.next && c.next.flawless || goals.length) {
      // One mission for each thing the rank is still waiting for, then more of the first.
      if (wants("flawless")) third = old.filter(function (o) { return o.star === 3; })
        .sort(function (a, b) { return a.points - b.points || a.gap - b.gap; });   // the easiest one to perfect
      take(goals); take(third);
      if (wants("speed")) take(fast);
      while (out.length < 3 && (take(goals) || take(third))) { /* fill up */ }
      if (out.length) return out;
    }
    take(old); take(fresh); take(fast);
    while (out.length < 3 && (take(fresh) || take(old))) { /* fill up */ }
    return out.sort(byGap);
  }

  /* ───────── Art (inline SVG, built from constants only) ───────── */

  function starPoints(cx, cy, r) {
    var p = [];
    for (var i = 0; i < 10; i++) {
      var a = Math.PI * i / 5 - Math.PI / 2, q = i % 2 ? r * 0.42 : r;
      p.push((cx + q * Math.cos(a)).toFixed(1) + "," + (cy + q * Math.sin(a)).toFixed(1));
    }
    return p.join(" ");
  }
  function star(cx, cy, r) { return "<polygon points='" + starPoints(cx, cy, r) + "'/>"; }
  var SWORDS = "<path d='M-18 -18L14 14M18 -18L-14 14M-17 9L-9 17M17 9L9 17' fill='none' stroke='currentColor' stroke-width='4' stroke-linecap='round'/>";

  // The gradients live once in the page; the art refers to them by id.
  function addPaints() {
    var metals = [["green", "#c4f593", "#5d9a33"], ["bronze", "#f0b880", "#8a4f20"], ["silver", "#f6f9fa", "#8a969e"], ["gold", "#fff0b0", "#c98c10"]];
    var d = document.createElement("div");
    d.setAttribute("aria-hidden", "true");
    d.className = "paints";
    d.innerHTML = "<svg width='0' height='0'><defs>" + metals.map(function (m) {
      return "<linearGradient id='mt-" + m[0] + "' x1='0' y1='0' x2='.6' y2='1'><stop offset='0' stop-color='" + m[1] +
        "'/><stop offset='1' stop-color='" + m[2] + "'/></linearGradient>";
    }).join("") + "</defs></svg>";
    document.body.appendChild(d);
  }

  function insignia(rank) {
    var metal = ["green", "bronze", "silver", "gold"][rank.metal], fill = "url(#mt-" + metal + ")", out = "", i;
    if (rank.dot) out += "<circle cx='50' cy='54' r='7'/>";
    for (i = 0; i < (rank.chev || 0); i++) {
      var y = 46 + (rank.chev - 1) * 8 - i * 16;
      out += "<path d='M26 " + (y + 15) + "L50 " + y + "L74 " + (y + 15) + "' fill='none' stroke='" + fill + "' stroke-width='8'/>";
    }
    if (rank.wreath) {
      for (i = 0; i < 7; i++) {
        var a = (i * 21 + 12) * Math.PI / 180, x = 36 * Math.sin(a), yy = 52 + 34 * Math.cos(a);
        out += "<ellipse cx='" + (50 - x) + "' cy='" + yy + "' rx='7' ry='3.4' transform='rotate(" + (60 - i * 21) + " " + (50 - x) + " " + yy + ")'/>" +
          "<ellipse cx='" + (50 + x) + "' cy='" + yy + "' rx='7' ry='3.4' transform='rotate(" + (i * 21 - 60) + " " + (50 + x) + " " + yy + ")'/>";
      }
    }
    if (rank.swords) out += "<g class='ins-swords' transform='translate(50 62) scale(" + (rank.wreath ? 1 : 1.25) + ")'>" + SWORDS + "</g>";
    var mid = rank.swords ? (rank.wreath ? 36 : 32) : rank.bars ? 44 : 54;
    if (rank.stars === 1) out += star(50, mid, rank.swords ? 13 : 19);
    if (rank.stars === 2) out += star(34, mid, 14) + star(66, mid, 14);
    if (rank.stars === 3) out += star(50, mid - 13, 13) + star(31, mid + 10, 13) + star(69, mid + 10, 13);
    for (i = 0; i < (rank.bars || 0); i++) out += "<rect x='28' y='" + (70 + i * 10) + "' width='44' height='5'/>";
    return "<svg viewBox='0 0 100 112' aria-hidden='true' class='ins ins-" + metal + "'>" +
      "<path class='ins-plate' d='M50 4L94 18V68L50 108L6 68V18Z' stroke='" + fill + "'/><g fill='" + fill + "'>" + out + "</g></svg>";
  }

  var EMBLEMS = {
    chev1: "<path d='M-15 8L0 -7L15 8' fill='none' stroke='currentColor' stroke-width='7'/>",
    chev2: "<path d='M-15 3L0 -12L15 3M-15 16L0 1L15 16' fill='none' stroke='currentColor' stroke-width='6'/>",
    star: star(0, 1, 20),
    flame: "<path d='M2 -21C5 -11 15 -7 15 5A15 15 0 0 1 -15 5C-15 -2 -10 -5 -9 -12C-5 -10 -3 -7 -3 -4C1 -8 3 -14 2 -21Z'/>",
    crown: "<path d='M-19 12L-19 -11L-9 -1L0 -16L9 -1L19 -11L19 12Z'/><rect x='-19' y='15' width='38' height='4'/>",
    flag: "<path d='M-11 -19V19' stroke='currentColor' stroke-width='4'/><path d='M-9 -18L17 -10L-9 -1Z'/>",
    target: "<g fill='none' stroke='currentColor' stroke-width='3.6'><circle r='12'/><path d='M0 -20V-8M0 20V8M-20 0H-8M20 0H8'/></g><circle r='3.4'/>",
    bolt: "<path d='M5 -21L-13 4H-2L-6 21L13 -5H2Z'/>",
    rise: "<path d='M0 -19L16 -1H7V18H-7V-1H-16Z'/>",
    swords: SWORDS,
    sun: "<circle r='8'/><path d='M0 -20V-13M0 20V13M-20 0H-13M20 0H13M-14 -14L-9 -9M14 -14L9 -9M-14 14L-9 9M14 14L9 9' stroke='currentColor' stroke-width='4' stroke-linecap='round'/>",
    watch: "<g fill='none' stroke='currentColor' stroke-width='3.6'><circle cy='3' r='15'/><path d='M0 3V-6M0 3L6 7M-5 -19H5M0 -19V-13'/></g>"
  };

  function medalArt(m, level) {
    var fill = level ? "url(#mt-" + METALS[level].toLowerCase() + ")" : "#26311f", burst = "", p = [], i;
    var r = level ? m.ribbon : ["#1c2517", "#26311f"];
    if (m.burst) {
      for (i = 0; i < 32; i++) {
        var a = Math.PI * i / 16, q = i % 2 ? 36 : 43;
        p.push((50 + q * Math.sin(a)).toFixed(1) + "," + (86 - q * Math.cos(a)).toFixed(1));
      }
      burst = "<polygon points='" + p.join(" ") + "' fill='" + fill + "'/>";
    }
    return "<svg viewBox='0 0 100 132' aria-hidden='true' class='medal-art" + (level ? "" : " is-locked") + "'>" +
      "<path d='M24 0H48L58 50H42Z' fill='" + r[0] + "'/><path d='M76 0H52L42 50H58Z' fill='" + r[0] + "'/>" +
      "<path d='M33 0H41L52 50H47Z' fill='" + r[1] + "'/><path d='M67 0H59L48 50H53Z' fill='" + r[1] + "'/>" +
      burst + "<circle cx='50' cy='86' r='35' fill='" + fill + "' stroke='rgba(0,0,0,.45)' stroke-width='1.5'/>" +
      "<circle cx='50' cy='86' r='29' fill='rgba(0,0,0,.10)' stroke='rgba(0,0,0,.35)' stroke-width='1.5'/>" +
      "<g transform='translate(50 86)' class='medal-emblem'>" + EMBLEMS[m.emblem] + "</g></svg>";
  }

  function starRow(n) {
    var out = "";
    for (var i = 0; i < 3; i++) out += "<svg viewBox='0 0 40 40' aria-hidden='true' class='" + (i < n ? "is-won" : "") + "'>" + star(20, 21, 18) + "</svg>";
    return out;
  }
  // A row of three small stars and the speed bolt, lit when earned.
  var BOLT = "<path d='M24 2L7 23H18L14 38L33 16H21Z'/>";
  function bolt(on) { return "<svg viewBox='0 0 40 40' aria-hidden='true' class='bolt" + (on ? " is-won" : "") + "'>" + BOLT + "</svg>"; }
  function starText(n) { return "★★★".slice(0, n) + "☆☆☆".slice(0, 3 - n); }

  /* ───────── Celebration: promotion first, then new medals ───────── */

  var queue = [], afterAll = null, sounds = null;
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function confetti(box, n) {
    var colours = ["#9be15d", "#ffd24a", "#ff8f2b", "#ff5a47", "#e4ead9"];
    box.innerHTML = "";
    for (var i = 0; i < n; i++) {
      var bit = el("i", ""), angle = Math.random() * 2 * Math.PI, far = 22 + Math.random() * 34;
      bit.style.background = colours[i % colours.length];
      bit.style.setProperty("--x", (far * Math.cos(angle)).toFixed(1) + "vmax");
      bit.style.setProperty("--y", (far * Math.sin(angle) * 0.7 - 6).toFixed(1) + "vmax");
      bit.style.setProperty("--r", Math.round(Math.random() * 900 - 450) + "deg");
      bit.style.animationDelay = (0.25 + Math.random() * 0.25).toFixed(2) + "s";
      box.appendChild(bit);
    }
  }

  function celebrate(before, after, sound, done) {
    queue = []; afterAll = done || null; sounds = sound;
    if (after.rankNo > before.rankNo) queue.push(function () { showPromotion(before, after); });
    var fresh = newMedals(before, after);
    if (fresh.length) queue.push(function () { showMedals(fresh); });
    step();
  }
  function step() {
    var next = queue.shift();
    if (next) { next(); return; }
    var open = !$("honour").hidden;
    $("honour").hidden = true;
    $("honour-bits").innerHTML = "";
    var then = afterAll;
    afterAll = null;
    if (then) then(open);                    // open: there was something to celebrate
  }
  function stage(kind, eyebrow, title, text) {
    var h = $("honour"), body = $("honour-body");
    h.className = "honour honour-" + kind;
    $("honour-eyebrow").textContent = eyebrow;
    $("honour-title").textContent = title;
    $("honour-text").textContent = text;
    $("honour-next").textContent = queue.length ? "Next" : "Continue";
    body.innerHTML = "";
    h.hidden = true; void h.offsetWidth; h.hidden = false;      // restarts the entrance animation
    $("honour-next").focus();
    return body;
  }

  function showPromotion(before, after) {
    var body = stage("rank", "Promoted", after.rank.name,
      after.next ? "Next rank: " + after.next.name + ". " + asks(after.next).join(". ") + "." : "The highest rank there is. Take a bow, commander.");
    var old = el("div", "promo-old"), fresh = el("div", "promo-new");
    old.innerHTML = insignia(before.rank);
    fresh.innerHTML = insignia(after.rank);
    body.appendChild(old); body.appendChild(fresh);
    confetti($("honour-bits"), 70);
    sounds.promote();
  }
  function showMedals(list) {
    var body = stage("medals", list.length > 1 ? list.length + " medals" : list[0].was ? "Medal upgraded" : "Medal awarded",
      list.length === 1 ? list[0].medal.name : "Decorated", list.length === 1
        ? METALS[list[0].level] + " · " + list[0].medal.task(list[0].medal.steps[list[0].level - 1])
        : "They are on your service record.");
    list.forEach(function (m, i) {
      var card = el("div", "won-medal"), art = el("div", "won-art");
      art.innerHTML = medalArt(m.medal, m.level);
      art.style.animationDelay = (0.15 + i * 0.28) + "s";
      card.appendChild(art);
      if (list.length > 1) {
        card.appendChild(el("strong", "", m.medal.name));
        card.appendChild(el("span", "", METALS[m.level] + " · " + m.medal.task(m.medal.steps[m.level - 1])));
      }
      body.appendChild(card);
      sounds.medal(0.2 + i * 0.28);
    });
    confetti($("honour-bits"), 36);
  }
  function cancel() { queue = []; afterAll = null; step(); }

  function init() {
    addPaints();
    $("honour-next").addEventListener("click", step);
    $("honour").addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); step(); }
      if (e.key === "Tab") { e.preventDefault(); $("honour-next").focus(); }     // the only control in the dialog
    });
  }

  root.MathHonours = {
    init: init, career: career, resultFor: resultFor, starValue: starValue, progress: progress, effect: effect, needs: needs, met: met, asks: asks, spoiled: spoiled, blocked: blocked, toNext: toNext,
    nearest: nearest, offer: offer, speedOffer: speedOffer, orders: orders, limitMs: limitMs, minutes: minutes, hitsFor: hitsFor, bolt: bolt, newMedals: newMedals, celebrate: celebrate, cancel: cancel,
    insignia: insignia, medalArt: medalArt, starRow: starRow, starText: starText, num: num,
    RANKS: RANKS, MEDALS: MEDALS, GROUPS: GROUPS, METALS: METALS, STAR_VALUE: STAR_VALUE
  };
})(window);
