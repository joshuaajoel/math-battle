/* Math Battle — the battle stage: enemy units, health bars, hits, shakes, numbers and turn banners.
 *
 * Every question is one enemy unit, and the difficulty decides which: soldiers, tanks, warships,
 * fortresses, or the command base in Super Challenger.
 *
 * The stage is used twice. DURING A MISSION it must not give away which answers were right, so
 * every shot plays the same hit, the smoke hides the outcome, and the enemy bar is an estimate:
 * what is left if every shot landed. Only things the player already knows (a skipped target, a
 * ship that fired first) cost shield there. IN THE DEBRIEF the same battle plays with the real
 * results: hits destroy units, and after a miss the enemy takes its turn.
 *
 * Nothing here counts for stars, points or ranks.
 */
(function (root) {
  "use strict";

  var UI = root.MathUI, Sound = UI.Sound;

  // hp: health of one unit. parts: the share of each blow, with a label when it breaks something.
  // guns: the unit fires if a target takes longer than the mission's pace.
  var UNITS = {
    easy: { one: "Soldier", many: "Soldiers", hp: 100, size: 0, parts: [["", 1]], brief: "One good hit takes each one out." },
    medium: { one: "Tank", many: "Tanks", hp: 200, size: 0.35, parts: [["Armour", 0.35], ["Hull", 0.65]], brief: "Armoured: break the plates, then the hull." },
    hard: { one: "Warship", many: "Warships", hp: 400, size: 0.6, guns: true, parts: [["", 0.25], ["", 0.3], ["Sinking", 0.45]], brief: "Tough, and their guns load while you think." },
    extreme: { one: "Fortress", many: "Fortresses", hp: 800, size: 0.8, guns: true, parts: [["Armour", 0.2], ["", 0.2], ["", 0.25], ["Core", 0.35]], brief: "Thick walls, huge health and heavy guns." },
    "super": { one: "Command base", many: "Command bases", hp: 2000, size: 1, guns: true, parts: [["Shield", 0.2], ["", 0.15], ["", 0.2], ["Core", 0.45]], brief: "The enemy's best defended bases." }
  };

  /* ───────── Art (240 x 130, ground at 122, facing left) ───────── */

  var ART = {
    easy: "<g class='u-all'><path d='M140 92h12l-2 28h-14zM154 92h12l6 28h-14z' fill='#4b4238'/><path d='M132 116h18v6h-22zM156 116h18v6h-18z' fill='#221d18'/>" +
      "<path d='M136 60q2-8 12-8h12q10 0 12 8l-2 36h-32z' fill='#9c4b3c'/><path d='M140 60l26 30M138 78h32' stroke='#5e2a21' stroke-width='5'/><rect x='168' y='58' width='14' height='28' rx='3' fill='#6b5a3e'/>" +
      "<circle cx='152' cy='40' r='15' fill='#d9a37c'/><path d='M134 38q0-20 19-20t19 20z' fill='#7a3a2e'/><path d='M130 37h42v5h-42z' fill='#5e2a21'/><circle cx='143' cy='45' r='2.400' fill='#1a1512'/><path d='M138 52q5-3 8 0' stroke='#1a1512' stroke-width='2' fill='none'/>" +
      "<g class='u-gun'><rect x='92' y='66' width='62' height='6' rx='2' fill='#2b2b2b'/><rect x='134' y='62' width='34' height='10' rx='3' fill='#5a3d25'/><path d='M138 72h8l2 12h-8z' fill='#2b2b2b'/></g><path d='M170 62l-16 14-12-4 2-8 8 1 10-9z' fill='#9c4b3c'/><circle cx='142' cy='69' r='5' fill='#d9a37c'/></g>",
    medium: "<g class='u-all'><path d='M50 92h168q12 0 8 10l-14 16q-4 4-10 4H62q-8 0-12-6l-10-14q-2-10 10-10z' fill='#2b2b26'/><g fill='#5c5a4b' stroke='#15150f' stroke-width='3'><circle cx='64' cy='107' r='11'/><circle cx='92' cy='109' r='11'/><circle cx='120' cy='109' r='11'/><circle cx='148' cy='109' r='11'/><circle cx='176' cy='109' r='11'/><circle cx='204' cy='106' r='11'/></g>" +
      "<path d='M36 82l22-16h150l20 14-4 16H44z' fill='#8a6d35'/><path d='M36 82l22-16h150l8 6H60l-18 14z' fill='#b3924f'/><path d='M70 78h26v12H70zM104 78h26v12h-26zM138 78h26v12h-26z' fill='#6d5527'/>" +
      "<g class='u-gun'><rect x='6' y='46' width='92' height='9' rx='2' fill='#5f4a22'/><rect x='2' y='43' width='16' height='15' rx='3' fill='#3b2f18'/></g><path d='M88 66l8-28q2-6 10-6h52q10 0 14 8l10 26z' fill='#9a7b3e'/><path d='M96 38q2-6 10-6h52q10 0 14 8H96z' fill='#c4a35e'/><rect x='120' y='24' width='30' height='9' rx='3' fill='#6d5527'/><circle cx='146' cy='54' r='8' fill='#c8402f'/><path d='M146 48l5.500 9.500h-11z' fill='#ffe08a'/><path d='M166 32V6' stroke='#cdbf8f' stroke-width='2'/><path class='u-flag' d='M166 6l22 6-22 7z' fill='#c8402f'/></g>",
    hard: "<g class='u-all'><path d='M6 84h226l-18 34q-2 6-10 6H44q-8 0-12-6z' fill='#4d5b66'/><path d='M6 84h226l-5 9H12z' fill='#8fa1ad'/><path d='M24 104h196l-6 12H32z' fill='#8d2f25'/><g fill='#1d262c'><circle cx='60' cy='98' r='3'/><circle cx='84' cy='98' r='3'/><circle cx='108' cy='98' r='3'/><circle cx='132' cy='98' r='3'/><circle cx='156' cy='98' r='3'/><circle cx='180' cy='98' r='3'/></g>" +
      "<path d='M92 84V58h86v26z' fill='#6d7f8b'/><path d='M104 58V38h46l8 20z' fill='#8fa1ad'/><path d='M108 44h34v7h-34z' fill='#ffd98a'/><path d='M160 58V30h16v28z' fill='#4d5b66'/><path d='M160 30h16v8h-16z' fill='#c8402f'/><path d='M124 38V8M112 18h24' stroke='#aebdc7' stroke-width='3'/><path class='u-flag' d='M124 6l20 5-20 6z' fill='#c8402f'/>" +
      "<g class='u-gun'><path d='M46 84V72q0-6 6-6h22q6 0 6 6v12z' fill='#33414b'/><rect x='10' y='69' width='42' height='6' rx='2' fill='#22303a'/><rect x='10' y='77' width='42' height='5' rx='2' fill='#22303a'/></g><path d='M188 84V74q0-5 5-5h16q5 0 5 5v10z' fill='#33414b'/><path class='u-smoke' d='M168 26q-8-8 2-14t0-12' stroke='#8b959b' stroke-width='5' fill='none' stroke-linecap='round' opacity='.6'/></g><path class='u-sea' d='M-30 118q15-8 30 0t30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0 30 0v14H-30z' fill='#1d5470'/>",
    extreme: "<g class='u-all'><path d='M34 122l10-56h160l12 56z' fill='#5d5049'/><path d='M44 66h160l3 12H41z' fill='#8a7a70'/><path d='M44 66V52h16v14M72 66V52h16v14M100 66V52h16v14M128 66V52h16v14M156 66V52h16v14M184 66V52h16v14' fill='#8a7a70'/><path d='M92 52V24h60v28z' fill='#6f6057'/><path d='M92 24V12h12v12M112 24V12h12v12M134 24V12h18v12' fill='#8a7a70'/><path d='M104 122V98q0-16 17-16t17 16v24z' fill='#1f1815'/><path d='M112 122V100M121 122V96M130 122V100' stroke='#4a3d36' stroke-width='3'/>" +
      "<path d='M60 92h18v10H60zM164 92h18v10h-18z' fill='#ff5a47'/><path d='M112 34h20v8h-20z' fill='#ffb366'/><g class='u-gun'><path d='M18 78h44v12H18z' fill='#2a2320'/><rect x='12' y='75' width='10' height='18' rx='2' fill='#1a1512'/><circle cx='62' cy='84' r='12' fill='#3b312c'/></g><path d='M122 12V-6' stroke='#cdbf8f' stroke-width='2.500'/><path class='u-flag' d='M122-6l24 7-24 7z' fill='#ff5a47'/><path d='M50 110h30M160 110h34' stroke='#443933' stroke-width='4'/></g>",
    "super": "<g class='u-all'><path d='M20 122q4-64 98-64t102 64z' fill='#3a3350'/><path d='M44 90q20-32 74-32t76 32z' fill='#5b4f7d'/><path d='M60 122V98h116v24z' fill='#1d1930'/><g fill='#ffd24a'><rect x='70' y='104' width='12' height='8'/><rect x='92' y='104' width='12' height='8'/><rect x='132' y='104' width='12' height='8'/><rect x='154' y='104' width='12' height='8'/></g><path d='M112 122v-20h12v20z' fill='#ff5a47'/>" +
      "<path d='M96 60V40h48v20z' fill='#4a4068'/><path d='M120 40V24' stroke='#cfc6ea' stroke-width='4'/><path d='M96 6q4 24 30 24 16-2 20-14z' fill='#cfc6ea'/><path d='M122 18l10-16' stroke='#cfc6ea' stroke-width='3'/><circle class='f-led' cx='133' cy='0' r='4' fill='#ff5a47'/><path d='M186 92V46q0-12 8-20 8 8 8 20v46z' fill='#dfe3ec'/><path d='M186 46q0-12 8-20 8 8 8 20z' fill='#c8402f'/><path d='M186 80l-8 14h32l-8-14z' fill='#c8402f'/>" +
      "<g class='u-gun'><path d='M6 78l56 8v10L6 90z' fill='#1a1628'/><rect x='0' y='74' width='12' height='19' rx='3' fill='#0d0b16'/><circle cx='62' cy='92' r='13' fill='#2a2440'/></g></g>"
  };

  // Small silhouettes for the target range and the difficulty buttons.
  var ICONS = {
    easy: "<circle cx='12' cy='6.500' r='3.500'/><path d='M8 5.500q0-4.500 4-4.500t4 4.500zM8 11h8l1 6h-2v5h-2.500v-5h-1v5H9v-5H7zM2 12h7v1.600H2z'/>",
    medium: "<path d='M2 16h20l-2.500 4.500h-15zM3 15l2.500-3h14l2.500 3zM9 11l1-4h7l1.500 4zM1 8h9v1.800H1z'/>",
    hard: "<path d='M1 14h22l-3 6H4zM8 13V9h9v4zM10 8V5h4l1 3zM12 4V1h1.200v3zM2 11h5v1.500H2zM4 13v-2h3v2z'/>",
    extreme: "<path d='M3 21L4.500 10V7h3v2h2.500V4h5v5h2V7h3v3L21.500 21h-7v-5q0-2-2.200-2T10 16v5z' />",
    "super": "<path d='M1.500 20q0-9 10.500-9t10.500 9zM11.300 10V6h1.400v4zM7 2q1 5 6 5 3-.5 4-3zM2 21h20v1.500H2z'/>"
  };
  function icon(tier) { return "<svg class='unit-icon' viewBox='0 0 24 24' aria-hidden='true'><g class='unit-shape'>" + ICONS[tier] + "</g></svg>"; }
  function targetIcon(tier) {
    return "<svg viewBox='0 0 24 24' aria-hidden='true'><g class='unit-shape'>" + ICONS[tier] + "</g>" +
      "<path class='mark mark-hit' d='M5 12.500l4.600 4.600L19 7'/><path class='mark mark-miss' d='M6 6l12 12M18 6L6 18'/></svg>";
  }

  function scene(tier) {
    var land = {
      easy: "<path d='M0 120q120-60 260-20t280-30 240 30 220-30v130H0z' fill='#1c2a14'/><path d='M0 150q200-40 420-10t580-14v74H0z' fill='#24351a'/>",
      medium: "<path d='M0 130l140-50 120 40 170-66 150 70 180-50 240 60v66H0z' fill='#33290f'/><path d='M0 156q260-30 520-6t480-10v60H0z' fill='#43361a'/>",
      hard: "<path d='M0 104l90-30 70 26 110-14 60 18h670v96H0z' fill='#13202a'/><path d='M0 118h1000v82H0z' fill='#123a50'/><path d='M0 140h1000' stroke='#1d5470' stroke-width='3' stroke-dasharray='60 40'/>",
      extreme: "<path d='M0 130L130 30l90 70L370 10l130 100L640 24l120 90 110-60 130 70v76H0z' fill='#291512'/><path d='M0 158q240-26 500-8t500-12v62H0z' fill='#38201b'/>",
      "super": "<g fill='#cfc6ea'><circle cx='80' cy='30' r='2'/><circle cx='220' cy='54' r='1.500'/><circle cx='390' cy='20' r='2'/><circle cx='520' cy='64' r='1.500'/><circle cx='660' cy='26' r='2'/><circle cx='860' cy='48' r='1.500'/></g><path d='M0 140q240-50 500-16t500-22v98H0z' fill='#1d1830'/><path d='M0 160q300-20 1000-6v46H0z' fill='#282141'/>"
    }[tier];
    return "<svg class='st-land' viewBox='0 0 1000 200' preserveAspectRatio='none' aria-hidden='true'>" + land + "</svg>";
  }

  /* ───────── Shield sums, the same for the stage and the debrief numbers ───────── */

  // steps: [{hit: true | false | null (not known yet), late}]. Returns the shield after each step.
  function tally(steps, kit, total) {
    var left = kit.shield, loss = Math.round(200 / total), late = Math.round(60 / total);
    var out = steps.map(function (s) {
      if (s.late) left = Math.max(0, left - late);
      if (s.hit === true) left = Math.min(kit.shield, left + kit.repair);
      if (s.hit === false) left = Math.max(0, left - loss);
      return left;
    });
    out.loss = loss; out.late = late;
    return out;
  }

  /* ───────── Stage ───────── */

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function bar(cls, name) {
    return "<div class='st-hp " + cls + "'><div class='st-hp-top'><strong>" + name + "</strong><span></span></div>" +
      "<div class='st-bar'><i class='st-lag'></i><i class='st-now'></i></div></div>";
  }

  function create(box) {
    box.innerHTML = "<div class='st-bars'>" + bar("st-me", "") + bar("st-foe-hp", "") + "</div>" +
      "<div class='st-field'><div class='st-scene'></div><div class='st-hero'></div><div class='st-foe'></div>" +
      "<div class='st-guns' hidden><span></span><div><i></i></div></div><div class='st-fx'></div><div class='st-hurt'></div><div class='st-banner' role='presentation'></div></div>";
    function q(s) { return box.querySelector(s); }
    var hero = q(".st-hero"), foe = q(".st-foe"), fx = q(".st-fx"), hurt = q(".st-hurt"), flag = q(".st-banner"), guns = q(".st-guns");
    var me = q(".st-me"), them = q(".st-foe-hp");
    var kit = null, tier = "easy", total = 10, timers = [], gunTimer = null;

    function at(ms, f) { timers.push(setTimeout(f, ms)); }

    // Two layers: the bright one drops at once, the pale one behind it waits and then drains.
    function setBar(node, share, jump) {
      var parts = node.querySelectorAll(".st-bar i"), w = 100 * Math.max(0, Math.min(1, share)) + "%";
      node.classList.toggle("is-low", share <= 0.25);
      if (jump) node.classList.add("is-still");
      parts[0].style.width = w; parts[1].style.width = w;
      if (jump) { void node.offsetWidth; node.classList.remove("is-still"); }
    }
    function setShield(left, jump) {
      setBar(me, left / kit.shield, jump);
      me.querySelector("span").textContent = left ? "Shield " + left : "Shield down";
      hero.classList.toggle("is-bare", !left);
    }
    function setForce(share, jump) { setBar(them, share, jump); }

    // Stops whatever is still playing and clears the air, so the next action starts clean.
    function clear() {
      timers.forEach(clearTimeout); timers = [];
      fx.innerHTML = "";
      hero.classList.remove("is-recoil", "is-hit");
      foe.classList.remove("is-hit", "is-armed", "is-smoked");
      hurt.classList.remove("is-on");
      flag.className = "st-banner";
    }
    function stopGuns() { clearInterval(gunTimer); gunTimer = null; guns.hidden = true; }

    function setup(o) {                          // {tier, total, kit, pass, win, guess}: pass and win = hits needed
      them.querySelector("strong").textContent = o.guess ? "Enemy force (estimate)" : "Enemy force";
      stopGuns(); clear();
      tier = o.tier; total = o.total; kit = o.kit;
      box.className = "stage stage-" + tier;
      q(".st-scene").innerHTML = scene(tier);
      hero.innerHTML = kit.figure;
      hero.className = "st-hero";
      me.querySelector("strong").textContent = kit.name;
      var rail = them.querySelector(".st-bar");
      Array.prototype.forEach.call(rail.querySelectorAll(".st-line"), function (n) { rail.removeChild(n); });
      [["Pass", o.pass], ["Win", o.win]].forEach(function (l) {
        var line = el("b", "st-line");
        line.appendChild(el("em", "", l[0]));
        line.style.right = 100 * (1 - l[1] / total) + "%";
        rail.appendChild(line);
      });
      them.querySelector("span").textContent = total + " " + UNITS[tier].many.toLowerCase();
      setShield(kit.shield, true); setForce(1, true);
      enter(true);
    }

    function enter(still) {
      foe.innerHTML = "<svg viewBox='0 -10 240 140' aria-hidden='true'>" + ART[tier] + "</svg>";
      foe.className = "st-foe" + (still || UI.calm() ? "" : " is-in");
    }

    function banner(text, kind, stay) {
      if (UI.calm() && !stay) return;
      flag.textContent = text;
      flag.className = "st-banner is-" + kind + (stay ? " is-final" : "");
      if (!stay) UI.kick(flag, "is-on");
    }

    function float(text, side, cls, slot) {      // side: where the number rises from
      var n = el("span", "st-float at-" + side + (cls ? " " + cls : ""), text);
      n.style.setProperty("--n", String(slot || 0));
      fx.appendChild(n);
    }
    function spark(side, cls) { fx.appendChild(el("i", "st-spark at-" + side + " " + (cls || ""))); }
    function quake(hard) {
      UI.kick(document.querySelector("main"), hard ? "is-quake-hard" : "is-quake");
    }

    // Our shot. o: {hit, sent, streak, last, force (share left after it), done(ms)}. Returns its length.
    function shoot(o) {
      var unit = UNITS[tier], land = o.hit || o.sent, t = 230;
      if (UI.calm()) { setForce(o.force, true); return 0; }
      UI.kick(hero, "is-recoil");
      Sound.fire(kit.weapon);
      spark("muzzle");
      fx.appendChild(el("i", "st-shot shot-" + kit.weapon + (land ? "" : " is-wide")));
      if (!land) {
        at(t, function () { float("Missed", "foe", "is-miss"); Sound.miss(); });
        return t + 420;
      }
      var gap = unit.parts.length > 2 ? 120 : 150;
      unit.parts.forEach(function (p, i) {
        at(t + i * gap, function () {
          var dealt = Math.round(unit.hp * p[1] * kit.power / 5) * 5, end = i === unit.parts.length - 1;
          UI.kick(foe, "is-hit");
          spark("foe", "spark-" + i);
          float((p[0] ? p[0] + " " : "") + "−" + dealt, "foe", end ? "is-big" : "", i);
          if (i === 0) setForce(o.force);
          Sound.boom(unit.size * (end ? 1 : 0.5), 0);
          quake(end && unit.size > 0.3);
        });
      });
      t += (unit.parts.length - 1) * gap;
      if (o.streak > 2) at(t + 90, function () { float("Streak ×" + o.streak, "streak", "is-streak"); });
      at(t + 200, function () {
        foe.classList.remove("is-hit");
        for (var i = 0; i < 5; i++) { var puff = el("i", "st-puff"); puff.style.setProperty("--i", String(i)); fx.appendChild(puff); }
        foe.classList.add(o.sent ? "is-smoked" : "is-down");
      });
      return t + 560;
    }

    // Their shot. amount: shield lost, left: shield after it.
    function strike(amount, left) {
      if (UI.calm()) { setShield(left, true); return 0; }
      UI.kick(foe, "is-armed");
      at(130, function () { spark("foe-gun"); fx.appendChild(el("i", "st-shot shot-enemy")); Sound.fire("cannon"); });
      at(400, function () {
        UI.kick(hero, "is-hit"); UI.kick(hurt, "is-on");
        spark("hero");
        float("−" + amount, "hero", "is-hurt");
        setShield(left);
        Sound.hurt();
        quake(true);
      });
      return 820;
    }

    function mend(amount, left) {
      setShield(left, UI.calm());
      if (amount > 0 && !UI.calm()) float("+" + amount, "hero", "is-mend");
    }

    // The enemy guns load while a target is open. onFire runs once if they get their shot off.
    function load(ms, onFire) {
      stopGuns();
      if (!UNITS[tier].guns) return;
      var t0 = Date.now(), text = guns.querySelector("span"), fill = guns.querySelector("i"), shown = -1;
      guns.hidden = false;
      guns.classList.remove("is-near", "is-fired");
      function tick() {
        var left = Math.max(0, ms - (Date.now() - t0)), s = Math.ceil(left / 1000);
        if (s === shown) return;
        shown = s;
        text.textContent = left ? "Guns load in " + Math.floor(s / 60) + ":" + (s % 60 < 10 ? "0" : "") + s % 60 : "Guns fired";
        fill.style.width = 100 * (1 - left / ms) + "%";
        guns.classList.toggle("is-near", left > 0 && left <= 10000);
        if (!left) { clearInterval(gunTimer); gunTimer = null; guns.classList.add("is-fired"); onFire(); }
      }
      tick();
      gunTimer = setInterval(tick, 250);
    }

    return { setup: setup, enter: enter, clear: clear, at: at, banner: banner, shoot: shoot, strike: strike, mend: mend,
      load: load, stopGuns: stopGuns, setShield: setShield, setForce: setForce,
      stop: function () { stopGuns(); clear(); },
      // The last picture of the debrief: the enemy beaten, or still standing.
      finish: function (beaten, text) {
        foe.className = "st-foe" + (beaten ? " is-gone" : "");
        banner(text, beaten ? "won" : "held", true);
      } };
  }

  root.MathCombat = { create: create, tally: tally, icon: icon, targetIcon: targetIcon, UNITS: UNITS, ART: ART };
})(window);
