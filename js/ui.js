/* Math Battle — small things every screen shares: storage, sound and the tab transition.
 *
 * All sound is made with Web Audio on the spot, so there are no audio files. It goes through one
 * compressor, so several effects at once never crackle. "Comms: off" silences everything.
 */
(function (root) {
  "use strict";

  var Store = {
    get: function (key, fallback) {
      try {
        var v = localStorage.getItem("mathbattle." + key);
        return v == null ? fallback : JSON.parse(v);
      } catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { localStorage.setItem("mathbattle." + key, JSON.stringify(value)); return true; }
      catch (e) { return false; }                // private mode
    }
  };

  function calm() { return !!root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches; }

  // Plays a CSS animation class from its start, even when it is already on.
  function kick(node, cls) { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); }

  /* ───────── Sound ───────── */

  var Sound = (function () {
    var ctx = null, out = null, hiss = null, on = Store.get("sound", true), listeners = [];

    function ready() {
      if (!on) return false;
      try {
        if (!ctx) {
          ctx = new (root.AudioContext || root.webkitAudioContext)();
          out = ctx.createDynamicsCompressor();
          out.connect(ctx.destination);
        }
        if (ctx.state === "suspended") ctx.resume();
        return true;
      } catch (e) { return false; }              // audio unavailable
    }

    function tone(freq, dur, type, delay, vol, slideTo) {
      if (!ready()) return;
      var t = ctx.currentTime + (delay || 0), osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = type || "square";
      osc.frequency.setValueAtTime(freq, t);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      gain.gain.setValueAtTime(vol || 0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain); gain.connect(out);
      osc.start(t); osc.stop(t + dur + 0.02);
    }

    // A burst of noise through a filter that slides from one pitch to another: blasts and clunks.
    function noise(dur, from, to, vol, delay, type) {
      if (!ready()) return;
      if (!hiss) {
        hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        var d = hiss.getChannelData(0);
        for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      var t = ctx.currentTime + (delay || 0), src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), gain = ctx.createGain();
      src.buffer = hiss; src.loop = true;
      f.type = type || "lowpass";
      f.frequency.setValueAtTime(from, t);
      f.frequency.exponentialRampToValueAtTime(to, t + dur);
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(gain); gain.connect(out);
      src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
    }

    /* The lock screen's music: an eight-second loop of a soft chord with slow bell notes. Every
     * pitch is rounded to a whole number of waves per loop, so the join cannot be heard. It plays
     * through a low-pass filter, as if from behind the doors; each bolt opens the filter a little. */
    var LOOP = 8, MUFFLED = [320, 480, 720, 1080, 1600], bed = null, wanted = false, level = 0;

    function loopBuffer() {
      var rate = 22050, n = LOOP * rate, buf = ctx.createBuffer(1, n, rate), d = buf.getChannelData(0), i;
      function fit(f) { return 2 * Math.PI * Math.round(f * LOOP) / LOOP / rate; }
      [[65.4, 0.30], [98, 0.22], [130.8, 0.20], [196, 0.12], [329.6, 0.06], [392, 0.05]].forEach(function (p, v) {
        var w = fit(p[0]), w2 = fit(p[0] + 0.25 * (v + 1)), slow = fit((v % 3 + 1) / LOOP);
        for (i = 0; i < n; i++) d[i] += p[1] * (0.7 + 0.3 * Math.sin(slow * i + v)) * (Math.sin(w * i) + 0.5 * Math.sin(w2 * i) + 0.25 * Math.sin(2 * w * i));
      });
      [523.3, 784, 659.3, 987.8, 523.3, 659.3, 784, 587.3].forEach(function (f, k) {
        var w = fit(f), len = 2.4 * rate, start = k * rate;
        for (i = 0; i < len; i++) d[(start + i) % n] += 0.34 * Math.exp(-i / (0.55 * rate)) * Math.min(1, i / 300) * (Math.sin(w * i) + 0.3 * Math.sin(2 * w * i));
      });
      return buf;
    }
    function ambientStart() {
      wanted = true;
      if (bed || !ready()) return;
      var src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), gain = ctx.createGain();
      src.buffer = loopBuffer(); src.loop = true;
      f.type = "lowpass"; f.Q.value = 0.9; f.frequency.value = MUFFLED[level];
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 1.4);
      src.connect(f); f.connect(gain); gain.connect(out);
      src.start();
      bed = { src: src, filter: f, gain: gain };
    }
    function ambientLift(n) {
      level = Math.min(n, MUFFLED.length - 1);
      if (bed) bed.filter.frequency.setTargetAtTime(MUFFLED[level], ctx.currentTime, 0.25);
    }
    // seconds: how long the fade takes; opened: let the music come through clearly as the doors part.
    function ambientEnd(seconds, opened) {
      if (!bed) return;
      var b = bed, t = ctx.currentTime;
      bed = null;
      if (opened) { b.filter.frequency.cancelScheduledValues(t); b.filter.frequency.setTargetAtTime(9000, t, 0.5); }
      b.gain.gain.cancelScheduledValues(t);
      b.gain.gain.setTargetAtTime(0.0001, t + (opened ? 0.5 : 0), seconds / 4);
      b.src.stop(t + seconds + 0.6);
    }

    // The notes of C major, climbing: one per bolt, or per character of an access code.
    var SCALE = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5, 1568, 1975.5];

    return {
      isOn: function () { return on; },
      toggle: function () {
        on = !on;
        Store.set("sound", on);
        if (on) { if (wanted) ambientStart(); } else ambientEnd(0.2, false);
        listeners.forEach(function (f) { f(on); });
        return on;
      },
      onToggle: function (f) { listeners.push(f); f(on); },

      select: function () { tone(880, 0.05, "square", 0, 0.03); },
      deploy: function () { tone(220, 0.12, "sawtooth"); tone(330, 0.12, "sawtooth", 0.1); tone(440, 0.2, "sawtooth", 0.2); },
      star: function (n) { tone(700 + 180 * n, 0.16, "triangle", 0, 0.1); tone(1400 + 360 * n, 0.2, "triangle", 0.05, 0.05); },
      promote: function () { [[392, 0], [523, 0.14], [659, 0.28], [784, 0.42], [1047, 0.6], [784, 0.6], [523, 0.6]].forEach(function (n) { tone(n[0], n[1] < 0.5 ? 0.2 : 0.9, "triangle", n[1], 0.1); }); },
      medal: function (delay) { tone(988, 0.14, "triangle", delay, 0.09); tone(1319, 0.4, "triangle", delay + 0.09, 0.09); },
      denied: function () { tone(150, 0.28, "sawtooth", 0, 0.08); tone(95, 0.3, "sawtooth", 0.08, 0.08); },
      done: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.18, "triangle", i * 0.13, 0.1); }); },
      equip: function () { noise(0.07, 3200, 900, 0.1, 0, "bandpass"); tone(392, 0.09, "triangle", 0.04, 0.08); tone(587, 0.16, "triangle", 0.11, 0.08); },

      // Battle
      turn: function (mine) { tone(mine ? 523 : 262, 0.09, "triangle", 0, 0.05); tone(mine ? 784 : 208, 0.16, "triangle", 0.08, 0.05); },
      fire: function (weapon) {
        if (weapon === "rail") { tone(1800, 0.22, "sawtooth", 0, 0.05, 180); noise(0.16, 6000, 900, 0.1, 0); return; }
        if (weapon === "cannon") { noise(0.26, 1400, 120, 0.28, 0); tone(150, 0.2, "sine", 0, 0.22, 50); return; }
        for (var i = 0; i < 3; i++) noise(0.07, 4200, 700, 0.13, i * 0.06);
      },
      boom: function (size, delay) {               // size 0 (soldier) to 1 (command base)
        noise(0.28 + 0.4 * size, 1500 - 700 * size, 60, 0.24 + 0.14 * size, delay);
        tone(130 - 50 * size, 0.28 + 0.3 * size, "sine", delay, 0.26, 34);
      },
      streak: function (n) { tone(660 + 60 * Math.min(n, 12), 0.08, "triangle", 0, 0.08); tone(990 + 90 * Math.min(n, 12), 0.14, "triangle", 0.06, 0.08); },
      miss: function () { tone(420, 0.24, "sine", 0, 0.06, 130); },
      hurt: function () { noise(0.3, 700, 80, 0.26, 0); tone(110, 0.26, "sawtooth", 0, 0.07, 48); },

      // Locks
      chime: function (n) {
        var f = SCALE[Math.max(0, Math.min(n, SCALE.length - 1))];
        tone(f, 0.9, "sine", 0, 0.16); tone(f * 2, 0.5, "sine", 0.01, 0.05); tone(f * 3.01, 0.22, "sine", 0, 0.025);
        noise(0.04, 2600, 900, 0.07, 0, "bandpass");
      },
      unlock: function () {
        noise(0.16, 900, 70, 0.5, 0); tone(96, 0.24, "sine", 0, 0.42, 38);                 // the bolt drops
        noise(0.06, 2400, 1300, 0.2, 0.1, "bandpass"); tone(185, 0.07, "square", 0.1, 0.07); // and settles
        [261.63, 329.63, 392, 523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) {
          tone(f, 2.2 - i * 0.12, "triangle", 0.14 + i * 0.018, i < 4 ? 0.075 : 0.05);
        });
      },
      ambient: { start: ambientStart, lift: ambientLift, stop: function () { wanted = false; ambientEnd(1.8, true); } }
    };
  })();

  /* ───────── Tabs: the old pane slides and fades out while the new one slides and fades in ───────── */

  var SLIDE_MS = 340;
  // forward: the new tab is to the right of the old one, so things move left.
  function swap(from, to, forward) {
    var box = to.parentNode;
    if (box.swapDone) box.swapDone();
    if (!from || from === to || calm()) {
      if (from && from !== to) from.hidden = true;
      to.hidden = false;
      return;
    }
    to.hidden = false;
    from.className = "pane-out " + (forward ? "to-left" : "to-right");
    to.className = "pane-in " + (forward ? "from-right" : "from-left");
    box.classList.add("is-swapping");
    var timer = setTimeout(end, SLIDE_MS);
    function end() {
      clearTimeout(timer);
      box.swapDone = null;
      from.hidden = true;
      from.className = to.className = "";
      box.classList.remove("is-swapping");
    }
    box.swapDone = end;
  }

  // Wires a row of tabs. names: pane names in order; ids are <prefix>-tab-<name> / <prefix>-pane-<name>.
  // changed(name) runs on every switch.
  function tabs(prefix, names, changed) {
    var now = null;
    function $(kind, n) { return document.getElementById(prefix + "-" + kind + "-" + n); }
    function go(name, still) {
      var old = now;
      now = name;
      names.forEach(function (n) {
        $("tab", n).setAttribute("aria-selected", String(n === name));
        $("tab", n).tabIndex = n === name ? 0 : -1;
        if (n !== name && (still || n !== old)) $("pane", n).hidden = true;
      });
      swap(still || !old ? null : $("pane", old), $("pane", name), names.indexOf(name) > names.indexOf(old));
      if (changed) changed(name);
    }
    names.forEach(function (n, i) {
      $("tab", n).addEventListener("click", function () { if (n !== now) go(n); });
      $("tab", n).addEventListener("keydown", function (e) {
        var step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        var to = names[(i + step + names.length) % names.length];
        go(to); $("tab", to).focus();
      });
    });
    return { go: go, current: function () { return now; } };
  }

  root.MathUI = { Store: Store, Sound: Sound, calm: calm, kick: kick, tabs: tabs };
})(window);
