/* Math Battle — the player's character: gear, looks, the drawing of them, and the profile screen.
 *
 * Gear is unlocked by ranks and medals, which are worked out from the battle log (js/honours.js).
 * Only the choices are stored, per soldier:
 *   mathbattle.hero.<id>   {gear: {weapon, vest, helmet, gadget}, look: {uniform, skin, hair}}
 *
 * The four stats change how a battle plays out on screen (js/combat.js): damage numbers, how much
 * the shield takes, how long enemy guns need, and repairs. They never touch questions, marks,
 * stars or points, so nobody can equip their way to a rank.
 */
(function (root) {
  "use strict";

  var Honours = root.MathHonours, Record = root.MathRecord, UI = root.MathUI, Store = UI.Store;

  var STATS = [
    { id: "fire", name: "Firepower", what: "Bigger damage numbers on every hit." },
    { id: "shield", name: "Shield", what: "Takes more enemy fire before it runs out." },
    { id: "radar", name: "Radar", what: "Enemy guns need longer to load." },
    { id: "repair", name: "Repair", what: "Every hit mends more of your shield." }
  ];

  // `need`: {rank: index in RANKS} or {medal: id}, both at their first level; none = from the start.
  // `box` is the part of the 200 x 250 figure that shows the item on its card.
  var SLOTS = [
    { id: "weapon", name: "Weapon", box: "58 112 136 72", items: [
      { id: "rifle", name: "Field Rifle", stats: { fire: 30 } },
      { id: "carbine", name: "Light Carbine", stats: { fire: 24, radar: 14 }, need: { rank: 1 } },
      { id: "cannon", name: "Shoulder Cannon", stats: { fire: 52, radar: -6 }, need: { rank: 3 } },
      { id: "rail", name: "Rail Gun", stats: { fire: 72, shield: -8 }, need: { rank: 6 } }
    ] },
    { id: "vest", name: "Armour", box: "46 98 108 94", items: [
      { id: "canvas", name: "Canvas Vest", stats: { shield: 24 } },
      { id: "plate", name: "Plate Vest", stats: { shield: 40, radar: -4 }, need: { rank: 2 } },
      { id: "reactive", name: "Reactive Armour", stats: { shield: 54, fire: -4 }, need: { rank: 4 } },
      { id: "titan", name: "Titan Suit", stats: { shield: 74, radar: -8 }, need: { rank: 7 } }
    ] },
    { id: "helmet", name: "Helmet", box: "50 18 100 92", items: [
      { id: "steel", name: "Steel Helmet", stats: { shield: 8, radar: 10 } },
      { id: "scout", name: "Scout Cap", stats: { radar: 26 }, need: { medal: "speed" } },
      { id: "visor", name: "Visor Helmet", stats: { shield: 12, radar: 32 }, need: { rank: 5 } },
      { id: "marshal", name: "Marshal's Cap", stats: { fire: 14, shield: 14, radar: 24, repair: 14 }, need: { rank: 10 } }
    ] },
    { id: "gadget", name: "Gadget", box: "0 0 200 250", items: [
      { id: "radio", name: "Field Radio", stats: { radar: 10, repair: 10 }, box: "28 74 70 100" },
      { id: "kit", name: "Repair Kit", stats: { repair: 36 }, need: { medal: "battles" }, box: "42 160 60 52" },
      { id: "drone", name: "Scout Drone", stats: { radar: 36, repair: 12, shield: -6 }, need: { medal: "flawless" }, box: "0 6 76 60" },
      { id: "core", name: "Energy Core", stats: { repair: 56, fire: 10 }, need: { medal: "super" }, box: "66 112 68 64" }
    ] }
  ];

  var LOOKS = [
    { id: "uniform", name: "Uniform", items: [["olive", "Olive", "#6f8a3c"], ["navy", "Navy", "#34608f"], ["desert", "Desert", "#b4935a"],
      ["crimson", "Crimson", "#a53d38"], ["slate", "Slate", "#66757d"], ["violet", "Violet", "#71559c"]] },
    { id: "skin", name: "Skin", items: [["s1", "Skin tone 1", "#f7d7bd"], ["s2", "Skin tone 2", "#e8b88f"], ["s3", "Skin tone 3", "#cf9463"],
      ["s4", "Skin tone 4", "#a86f42"], ["s5", "Skin tone 5", "#7d4d2b"], ["s6", "Skin tone 6", "#553220"]] },
    { id: "hair", name: "Hair", items: [["short", "Short"], ["long", "Long"], ["curly", "Curly"], ["bun", "Bun"], ["scarf", "Headscarf"]] }
  ];

  function find(list, id) { return list.filter(function (x) { return (x.id || x[0]) === id; })[0] || null; }

  function unlocked(item, c) {
    if (!item.need) return true;
    if (item.need.rank) return c.rankNo >= item.need.rank;
    return c.medals.some(function (m) { return m.medal.id === item.need.medal && m.level > 0; });
  }
  function howTo(item) {
    if (item.need.rank) return "Reach " + Honours.RANKS[item.need.rank].name;
    var m = find(Honours.MEDALS, item.need.medal);
    return m.task(m.steps[0]);
  }

  // The saved choices, with anything unknown or no longer unlocked replaced by the starter item.
  function choices(id, c) {
    var saved = (id && Store.get("hero." + id, null)) || {}, out = { gear: {}, look: {} };
    SLOTS.forEach(function (s) {
      var item = find(s.items, (saved.gear || {})[s.id]);
      out.gear[s.id] = item && unlocked(item, c) ? item.id : s.items[0].id;
    });
    LOOKS.forEach(function (l) { out.look[l.id] = (find(l.items, (saved.look || {})[l.id]) || l.items[0])[0]; });
    return out;
  }

  function statsOf(gear) {
    var sum = {};
    STATS.forEach(function (s) { sum[s.id] = 0; });
    SLOTS.forEach(function (slot) {
      var item = find(slot.items, gear[slot.id]);
      Object.keys(item.stats).forEach(function (k) { sum[k] += item.stats[k]; });
    });
    STATS.forEach(function (s) { sum[s.id] = Math.max(0, Math.min(100, sum[s.id])); });
    return sum;
  }

  function career(id) { return Honours.career(id ? Record.log(id) : []); }

  // What the battle needs to know about the current soldier.
  function kit() {
    var p = Record.current(), c = career(p && p.id), mine = choices(p && p.id, c), s = statsOf(mine.gear);
    return { name: p ? p.name : "You", weapon: mine.gear.weapon, figure: figure(mine), stats: s,
      power: 1 + s.fire / 100, shield: 100 + s.shield, repair: Math.round(s.repair / 5), guns: 1 + s.radar / 200 };
  }

  // Gear that became available between two careers.
  function newGear(before, after) {
    var out = [];
    SLOTS.forEach(function (s) { s.items.forEach(function (i) { if (unlocked(i, after) && !unlocked(i, before)) out.push(i.name); }); });
    return out;
  }

  /* ───────── The figure (SVG from constants only, 200 x 250, facing right) ───────── */

  function shade(hex, k) {                       // k < 0 darker, k > 0 lighter
    var n = parseInt(hex.slice(1), 16);
    return "#" + [16, 8, 0].map(function (b) {
      var v = (n >> b) & 255;
      v = Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k);
      return ("0" + v.toString(16)).slice(-2);
    }).join("");
  }

  var WEAPON_ART = {
    rifle: "<path d='M64 146h20l4 6h20v10H92l-14 10H64z' fill='#6d4a2a'/><rect x='88' y='146' width='50' height='12' rx='2' fill='#3b443d'/><rect x='136' y='149' width='46' height='5' fill='#59645c'/><path d='M112 158h12l3 18h-11z' fill='#2b322d'/><rect x='176' y='144' width='4' height='6' fill='#59645c'/><path d='M92 146h40' stroke='#8d9a90' stroke-width='2'/>",
    carbine: "<path d='M70 148h16v14l-12 8h-4z' fill='#38434a'/><rect x='84' y='144' width='52' height='15' rx='4' fill='#4b5c66'/><rect x='134' y='149' width='28' height='5' fill='#8fa3ad'/><rect x='94' y='133' width='28' height='8' rx='4' fill='#26313a'/><circle cx='121' cy='137' r='3.4' fill='#8fd8ff'/><path d='M104 141v4M114 141v4' stroke='#26313a' stroke-width='4'/><path d='M112 158h11l-2 16h-9z' fill='#26313a'/><rect x='88' y='149' width='22' height='3' fill='#9be15d'/>",
    cannon: "<rect x='62' y='134' width='104' height='26' rx='6' fill='#56603f'/><rect x='62' y='134' width='104' height='8' rx='4' fill='#7d8a5d'/><rect x='160' y='129' width='18' height='36' rx='4' fill='#2d332a'/><rect x='172' y='137' width='8' height='20' fill='#0b0d0a'/><rect x='60' y='131' width='12' height='32' rx='3' fill='#2d332a'/><path d='M106 160h13v15h-13z' fill='#2d332a'/><path d='M86 134v26M134 134v26' stroke='#f2d544' stroke-width='5'/><rect x='98' y='122' width='24' height='10' rx='3' fill='#2d332a'/>",
    rail: "<path d='M60 142l18-6h62v28H78l-18-6z' fill='#dfe7ea'/><path d='M78 136h62v7H70z' fill='#fff'/><path d='M138 138h50l4 6h-54zM138 156h54l-4 6h-50z' fill='#9aa7ad'/><path d='M140 150h50' stroke='#5fe3ff' stroke-width='5'/><path d='M84 150h46' stroke='#5fe3ff' stroke-width='4' stroke-dasharray='7 5'/><path d='M108 164h13l-3 14h-10z' fill='#6c7a81'/><circle cx='74' cy='150' r='4' fill='#5fe3ff'/>"
  };
  var VEST_ART = {
    canvas: "<path d='M70 110h14l6 12h20l6-12h14l4 70H66z' fill='#a8935c'/><path d='M72 146h24v22H70zM104 146h24l2 22h-26z' fill='#8a7746'/><path d='M72 152h24M104 152h24' stroke='#c9b67e' stroke-width='2'/><path d='M100 122v58' stroke='#6f5f36' stroke-width='3'/>",
    plate: "<path d='M66 108h18l6 12h20l6-12h18l4 74H62z' fill='#6b7780'/><path d='M74 126h52v24l-26 12-26-12z' fill='#aebbc3'/><path d='M74 126h52v8H74z' fill='#dbe4e9'/><path d='M66 168h68' stroke='#39434a' stroke-width='6'/><circle cx='78' cy='168' r='2.5' fill='#dbe4e9'/><circle cx='122' cy='168' r='2.5' fill='#dbe4e9'/>",
    reactive: "<path d='M62 106h22l6 12h20l6-12h22l4 78H58z' fill='#2c333b'/><g fill='#ff8f2b'><path d='M70 124h16l4 9-4 9H70z'/><path d='M130 124h-16l-4 9 4 9h16z'/></g><path d='M92 144h16l6 11-6 11H92l-6-11z' fill='#ffb366'/><path d='M66 172h68' stroke='#ff8f2b' stroke-width='4'/><path d='M62 108l22-2 4 10-26 8zM138 108l-22-2-4 10 26 8z' fill='#4a545e'/>",
    titan: "<path d='M60 106h24l6 12h20l6-12h24l4 80H56z' fill='#c9d3d8'/><path d='M66 118h24l10 14 10-14h24v28l-34 22-34-22z' fill='#eef4f6'/><path d='M100 132v34' stroke='#8a979e' stroke-width='3'/><path d='M66 150l34 22 34-22' fill='none' stroke='#ffd24a' stroke-width='4'/><path d='M50 106q12-14 34-4l-4 20q-18-2-30 4zM150 106q-12-14-34-4l4 20q18-2 30 4z' fill='#f7fbfc' stroke='#ffd24a' stroke-width='3'/>"
  };
  var HELMET_ART = {
    steel: "<path d='M60 66q0-42 42-42t42 42q-42-9-84 0z' fill='#5d6f3a'/><path d='M66 52q8-22 34-23' fill='none' stroke='#8ba35b' stroke-width='5' stroke-linecap='round'/><path d='M56 64q46-13 92 0v8q-46-12-92 0z' fill='#42512a'/>",
    scout: "<path d='M62 62q2-34 40-34t40 32z' fill='#39506b'/><path d='M62 58q40-10 80-2l28 8q2 7-8 7-50-10-100-3z' fill='#26394f'/><path d='M62 66q-5 14 0 24' fill='none' stroke='#1b2530' stroke-width='5'/><rect x='55' y='76' width='14' height='20' rx='6' fill='#1b2530'/><path d='M64 94q10 14 26 10' fill='none' stroke='#1b2530' stroke-width='3'/><circle cx='102' cy='44' r='6' fill='#9be15d'/>",
    visor: "<path d='M58 84q-6-62 44-62t44 60l-8 8-72 2z' fill='#3d4954'/><path d='M66 44q12-16 32-17' fill='none' stroke='#74858f' stroke-width='5' stroke-linecap='round'/><path d='M74 62q36-8 72 0l-3 20q-34 5-66 0z' fill='#39d0f2'/><path d='M80 66q16-4 30-4l-12 18-16-1z' fill='#fff' opacity='.55'/>",
    marshal: "<path d='M54 48q4-26 48-26t50 24l-14 14H68z' fill='#1f2b45'/><path d='M66 52h74v13H66z' fill='#ffd24a'/><path d='M64 64q40-8 80 0l10 8q-46-10-92 0z' fill='#0e1422'/><path d='M102 27l4 8 9 1-6.500 6 1.500 9-8-4-8 4 1.500-9-6.500-6 9-1z' fill='#ffd24a'/>"
  };
  var GADGET_BACK = { radio: "<rect x='40' y='106' width='32' height='54' rx='5' fill='#39452c'/><rect x='45' y='113' width='14' height='10' fill='#9be15d'/><path d='M46 130h14M46 137h14' stroke='#8ba35b' stroke-width='3'/><path d='M48 106V80' stroke='#aab5a0' stroke-width='3'/><circle class='f-led' cx='48' cy='79' r='4' fill='#ff5a47'/>" };
  var GADGET_FRONT = {
    kit: "<rect x='54' y='172' width='36' height='28' rx='5' fill='#f1f4ee'/><path d='M66 172v-5h12v5' fill='none' stroke='#aab5a0' stroke-width='4'/><path d='M72 178v16M64 186h16' stroke='#4f9a2c' stroke-width='6'/>",
    drone: "<g class='f-drone'><path d='M12 26h48' stroke='#8fa3ad' stroke-width='4'/><g class='f-rotor' fill='#cfe3ea'><rect x='2' y='18' width='22' height='4' rx='2'/><rect x='48' y='18' width='22' height='4' rx='2'/></g><path d='M22 26h28l-4 16H26z' fill='#4b5c66'/><circle cx='36' cy='35' r='6' fill='#8fd8ff'/><circle class='f-led' cx='46' cy='30' r='2.600' fill='#ff5a47'/><path d='M26 44l-5 8M46 44l5 8' stroke='#8fa3ad' stroke-width='3'/></g>",
    core: "<circle cx='100' cy='140' r='19' fill='#123' stroke='#cfd8dc' stroke-width='4'/><circle class='f-core' cx='100' cy='140' r='12' fill='#5fe3ff'/><path d='M103 131l-9 11h6l-2 9 9-12h-6z' fill='#fff'/>"
  };

  function hairArt(style, part) {
    var dark = "#2a1d16", light = "#4a3426";
    if (part === "back") {
      if (style === "long") return "<path d='M62 62q-8 44 2 66 12 8 22 0V70zM142 62q8 44-2 62-8 8-16 2V70z' fill='" + dark + "'/>";
      if (style === "bun") return "<circle cx='58' cy='58' r='17' fill='" + dark + "'/><path d='M50 50q8-5 15 0' stroke='" + light + "' stroke-width='3' fill='none'/>";
      if (style === "scarf") return "<path d='M60 60q-12 50 6 66 34 12 70-2 14-20 6-64z' fill='#2d6f73'/>";
      return "";
    }
    if (style === "scarf") return "<path d='M58 76q-2-50 44-50t44 48q2 44-30 50l-28-2Q60 116 58 76zM72 80q0 32 30 32t30-32q0-26-30-26T72 80z' fill='#3d9196' fill-rule='evenodd'/><path d='M60 88q4 30 34 36' stroke='#2d6f73' stroke-width='3' fill='none'/>";
    if (style === "curly") return "<g fill='" + dark + "'><circle cx='68' cy='54' r='13'/><circle cx='80' cy='42' r='14'/><circle cx='98' cy='36' r='15'/><circle cx='117' cy='40' r='14'/><circle cx='132' cy='52' r='13'/><circle cx='64' cy='70' r='9'/><circle cx='139' cy='67' r='8'/></g>";
    return "<path d='M64 78q-6-48 38-48t40 44q-6-14-16-20-18 8-48 4-10 6-14 20z' fill='" + dark + "'/><path d='M76 46q12-11 28-10' stroke='" + light + "' stroke-width='3' fill='none' stroke-linecap='round'/>";
  }

  function ribbons(c) {
    var got = c ? c.medals.filter(function (m) { return m.level; }).slice(0, 6) : [], out = "";
    got.forEach(function (m, i) {
      var x = 107 + (i % 3) * 9, y = 122 + Math.floor(i / 3) * 7;
      out += "<rect x='" + x + "' y='" + y + "' width='8' height='5.500' fill='" + m.medal.ribbon[0] + "' stroke='#0b0d0a' stroke-width='.6'/><rect x='" + (x + 2.6) + "' y='" + y + "' width='2.800' height='5.500' fill='" + m.medal.ribbon[1] + "'/>";
    });
    return out;
  }

  // mine: {gear, look}; c: career, for the medal ribbons on the chest (optional).
  function figure(mine, c) {
    var g = mine.gear, cloth = find(LOOKS[0].items, mine.look.uniform)[2], skin = find(LOOKS[1].items, mine.look.skin)[2];
    var dark = shade(cloth, -0.35), hair = mine.look.hair, blush = shade(skin, -0.18);
    return "<svg class='fig' viewBox='0 0 200 250' aria-hidden='true'>" +
      "<g class='f-legs'><path d='M72 176h27l-2 50H74zM101 176h27l-2 50h-23z' fill='" + dark + "'/><path d='M74 206h22v6H74zM104 206h22v6h-22z' fill='" + shade(cloth, -0.5) + "'/>" +
      "<path d='M70 224h28v18H64q-2-11 6-18zM102 224h26q12 4 14 18h-40z' fill='#241d17'/><path d='M64 240h34v5H64zM102 240h40v5h-40z' fill='#0f0c0a'/></g>" +
      "<g class='f-body'>" + (GADGET_BACK[g.gadget] || "") + hairArt(hair, "back") +
      "<path d='M68 112q-16 4-18 30l4 22 16-2 4-30z' fill='" + dark + "'/>" +
      "<path d='M66 116q2-10 20-12h28q18 2 20 12l2 68H64z' fill='" + cloth + "'/><path d='M64 176h72v10H64z' fill='#2a2118'/><rect x='94' y='175' width='13' height='12' rx='2' fill='#ffd24a'/>" +
      VEST_ART[g.vest] + ribbons(c) +
      "<g class='f-head'><path d='M88 98h26v14q-13 8-26 0z' fill='" + blush + "'/><circle cx='64' cy='80' r='8' fill='" + blush + "'/>" +
      "<path d='M66 74q0-38 36-38t38 38q0 34-38 34-36 0-36-34z' fill='" + skin + "'/>" +
      "<g class='f-eyes'><ellipse cx='95' cy='80' rx='5' ry='6.500' fill='#1a1512'/><ellipse cx='122' cy='80' rx='5' ry='6.500' fill='#1a1512'/><circle cx='97' cy='77.500' r='1.800' fill='#fff'/><circle cx='124' cy='77.500' r='1.800' fill='#fff'/></g>" +
      "<path d='M88 70q7-4 13-1M117 69q6-3 12 1' stroke='#2a1d16' stroke-width='3.400' fill='none' stroke-linecap='round'/>" +
      "<path d='M100 95q9 7 18 0' stroke='#5a2a1c' stroke-width='3' fill='none' stroke-linecap='round'/><circle cx='85' cy='91' r='5' fill='#e2473a' opacity='.22'/><circle cx='131' cy='91' r='5' fill='#e2473a' opacity='.22'/>" +
      hairArt(hair, "front") + HELMET_ART[g.helmet] + "</g>" +
      (GADGET_FRONT[g.gadget] || "") +
      "<g class='f-arms'>" + WEAPON_ART[g.weapon] +
      "<path d='M124 114q18 4 20 24l-6 22-14-4 2-18z' fill='" + cloth + "'/><circle cx='131' cy='161' r='8.500' fill='" + skin + "'/><path d='M62 128l22 34 16 4 2-10-12-6-10-26z' fill='" + cloth + "'/><circle cx='102' cy='163' r='8.500' fill='" + skin + "'/></g></g></svg>";
  }

  // One item on its own, cut out of the figure's coordinates.
  function itemArt(slot, item) {
    var art = { weapon: WEAPON_ART, vest: VEST_ART, helmet: HELMET_ART }[slot.id];
    return "<svg viewBox='" + (item.box || slot.box) + "' aria-hidden='true'>" +
      (art ? art[item.id] : (GADGET_BACK[item.id] || "") + (GADGET_FRONT[item.id] || "")) + "</svg>";
  }

  /* ───────── Profile screen ───────── */

  var who = null, c = null, mine = null;         // the soldier on screen, their career and choices
  var trying = null;                             // {slot, item} being compared, or null
  var tabset = null;

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function signed(n) { return (n > 0 ? "+" : "−") + Math.abs(n); }

  function save() { Store.set("hero." + who.id, mine); Record.touch(who.id); }

  function gearWith(t) {
    var gear = {};
    SLOTS.forEach(function (s) { gear[s.id] = t && t.slot === s ? t.item.id : mine.gear[s.id]; });
    return gear;
  }

  function paintFigure(move) {
    $("pro-figure").innerHTML = figure({ gear: gearWith(trying), look: mine.look }, c);
    if (move) UI.kick($("pro-figure"), "is-" + move);
  }

  // The bars are built once, so a change slides instead of jumping.
  function buildStats() {
    var box = $("pro-stats");
    STATS.forEach(function (s) {
      var li = el("li", "stat"), top = el("div", "stat-top"), bar = el("div", "stat-bar");
      top.appendChild(el("span", "stat-name", s.name));
      top.appendChild(el("strong", "stat-val"));
      top.appendChild(el("em", "stat-delta"));
      ["stat-base", "stat-gain", "stat-loss"].forEach(function (cls) { bar.appendChild(el("i", cls)); });
      li.id = "stat-" + s.id;
      li.title = s.what;
      li.appendChild(top); li.appendChild(bar); li.appendChild(el("p", "stat-what", s.what));
      box.appendChild(li);
    });
  }
  // Bright bar = what stays. Green = what the new item adds. Red = what it takes away.
  function paintStats() {
    var now = statsOf(mine.gear), then = statsOf(gearWith(trying)), words = [];
    STATS.forEach(function (s) {
      var li = $("stat-" + s.id), a = now[s.id], b = then[s.id], d = b - a, part = li.querySelectorAll(".stat-bar i");
      li.className = "stat" + (d > 0 ? " is-up" : d < 0 ? " is-down" : "");
      li.querySelector(".stat-val").textContent = d ? a + " → " + b : String(a);
      li.querySelector(".stat-delta").textContent = d ? (d > 0 ? "▲ " : "▼ ") + signed(d) : "";
      part[0].style.width = Math.min(a, b) + "%";
      part[1].style.left = a + "%"; part[1].style.width = Math.max(0, d) + "%";
      part[2].style.left = b + "%"; part[2].style.width = Math.max(0, -d) + "%";
      if (d) words.push(s.name + " " + signed(d));
    });
    var box = $("pro-compare"), btn = $("pro-equip");
    box.classList.toggle("is-on", !!trying);
    if (!trying) {
      $("pro-compare-title").textContent = "Pick gear to compare it";
      $("pro-compare-text").textContent = "Green is what you gain, red is what you lose.";
      btn.hidden = true;
      return;
    }
    var old = find(trying.slot.items, mine.gear[trying.slot.id]), can = unlocked(trying.item, c);
    $("pro-compare-title").textContent = trying.item.name + " instead of " + old.name;
    $("pro-compare-text").textContent = (words.join(", ") || "No change") + "." + (can ? "" : " Locked. " + howTo(trying.item) + " to unlock it.");
    btn.hidden = false;
    btn.disabled = !can;
    btn.textContent = can ? "Equip" : "Locked";
  }

  function paintGear() {
    var box = $("pro-gear"), focused = document.activeElement && document.activeElement.id, total = 0, got = 0;
    box.innerHTML = "";
    SLOTS.forEach(function (slot) {
      var row = el("div", "gear-row"), list = el("div", "gear-list");
      row.appendChild(el("h4", "gear-slot", slot.name));
      slot.items.forEach(function (item) {
        var can = unlocked(item, c), worn = mine.gear[slot.id] === item.id, on = trying && trying.item === item;
        var b = el("button", "gear" + (worn ? " is-worn" : "") + (on ? " is-trying" : "") + (can ? "" : " is-locked")), pic = el("span", "gear-pic");
        total++; if (can) got++;
        b.type = "button";
        b.id = "gear-" + item.id;
        b.setAttribute("aria-pressed", String(worn));
        pic.innerHTML = itemArt(slot, item);
        b.appendChild(pic);
        b.appendChild(el("strong", "", item.name));
        b.appendChild(el("span", "gear-state", worn ? "Equipped" : can ? "Tap to compare" : howTo(item)));
        b.addEventListener("click", function () { compare(slot, item); });
        list.appendChild(b);
      });
      row.appendChild(list);
      box.appendChild(row);
    });
    $("pro-gear-count").textContent = got + " of " + total + " unlocked";
    if (/^gear-/.test(focused || "") && $(focused)) $(focused).focus({ preventScroll: true });
  }

  function compare(slot, item) {
    var worn = mine.gear[slot.id] === item.id;
    trying = worn || trying && trying.item === item ? null : { slot: slot, item: item };
    UI.Sound.select();
    paintFigure("swap"); paintStats(); paintGear();
  }
  function equip() {
    if (!trying || !unlocked(trying.item, c)) return;
    var id = trying.item.id;
    mine.gear[trying.slot.id] = id;
    trying = null;
    save();
    UI.Sound.equip();
    paintFigure("equipped"); paintStats(); paintGear();
    $("gear-" + id).focus({ preventScroll: true });
  }

  function paintLooks() {
    var box = $("pro-looks");
    box.innerHTML = "";
    LOOKS.forEach(function (l) {
      var row = el("div", "gear-row"), list = el("div", "look-list");
      row.appendChild(el("h4", "gear-slot", l.name));
      l.items.forEach(function (x) {
        var b = el("button", "look" + (x[2] ? "" : " look-word"), x[2] ? null : x[1]);
        b.type = "button";
        if (x[2]) { b.style.setProperty("--c", x[2]); b.setAttribute("aria-label", x[1]); b.title = x[1]; }
        b.setAttribute("aria-pressed", String(mine.look[l.id] === x[0]));
        b.addEventListener("click", function () {
          mine.look[l.id] = x[0];
          save();
          UI.Sound.select();
          Array.prototype.forEach.call(list.children, function (n) { n.setAttribute("aria-pressed", String(n === b)); });
          paintFigure("swap");
        });
        list.appendChild(b);
      });
      row.appendChild(list);
      box.appendChild(row);
    });
  }

  function paintCareer() {
    var box = $("pro-facts");
    box.innerHTML = "";
    [["Rank", c.rank.name], ["Points", Honours.num(c.merit)], ["Missions won", c.won + " of 49"], ["Medals", c.awards + " of " + Honours.MEDALS.length],
      ["Perfect missions", String(c.flawless)], ["Won in time", String(c.speedTotal)]].forEach(function (f) {
      var d = el("div", "");
      d.appendChild(el("dt", "", f[0])); d.appendChild(el("dd", "", f[1]));
      box.appendChild(d);
    });
    $("pro-next").textContent = Honours.toNext(c) + (c.next ? "." : "");
    $("pro-next-fill").style.width = 100 * Honours.progress(c) + "%";
    var next = [];
    SLOTS.forEach(function (s) { s.items.forEach(function (i) { if (!unlocked(i, c)) next.push([s, i]); }); });
    // Rank gear comes in rank order; medal gear can be won at any time, so it goes first.
    next.sort(function (a, b) { return (a[1].need.rank || 0) - (b[1].need.rank || 0); });
    var list = $("pro-unlocks");
    list.innerHTML = "";
    $("pro-unlocks-title").textContent = next.length ? "Gear to unlock next" : "Every piece of gear is yours";
    next.slice(0, 4).forEach(function (n) {
      var li = el("li", ""), pic = el("span", "gear-pic"), words = el("span", "");
      pic.innerHTML = itemArt(n[0], n[1]);
      words.appendChild(el("strong", "", n[1].name));
      words.appendChild(el("span", "", howTo(n[1])));
      li.appendChild(pic); li.appendChild(words);
      list.appendChild(li);
    });
  }

  function show(tab) {
    who = Record.current();
    c = career(who.id);
    mine = choices(who.id, c);
    trying = null;
    $("pro-name").textContent = who.name;
    $("pro-rank").textContent = c.rank.name;
    $("pro-badge").innerHTML = Honours.insignia(c.rank);
    tabset.go(tab || "gear", true);
    paintFigure("equipped"); paintStats(); paintGear(); paintLooks(); paintCareer();
  }

  function init() {
    buildStats();
    tabset = UI.tabs("pro", ["gear", "look", "career"], function (name) {
      if (name === "gear" || !trying) return;
      trying = null;                             // an item that was only being compared comes off again
      paintFigure("swap"); paintStats(); paintGear();
    });
    $("pro-equip").addEventListener("click", equip);
    $("pro-figure").addEventListener("click", function () {      // the character salutes
      UI.kick(this, "is-salute");
      UI.Sound.turn(true);
    });
  }

  root.MathHero = { init: init, show: show, kit: kit, newGear: newGear, figure: figure, choices: choices, statsOf: statsOf,
    unlocked: unlocked, SLOTS: SLOTS, STATS: STATS };
})(window);
