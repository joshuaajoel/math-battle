/* Math Battle — the opening lock screen.
 *
 * Two steel doors cover the game. Four bolts hold them shut; each one opened plays the next note
 * of a climbing chord and lets a little more of the music through. The last one drops the main
 * bolt, and the doors part. It is a start screen, not protection: there is no code, and it has
 * nothing to do with the access codes for the answers.
 */
(function (root) {
  "use strict";

  var UI = root.MathUI, Sound = UI.Sound, BOLTS = 4;
  function $(id) { return document.getElementById(id); }

  // opened(): called once the main screen can be used.
  function init(name, opened) {
    var lock = $("lock"), bolts = Array.prototype.slice.call(lock.querySelectorAll(".lock-bolt")), open = 0, done = false;
    var behind = [document.querySelector("main"), document.querySelector(".topbar")];

    // Both doors show the same picture, each its own half, so it splits cleanly down the middle.
    $("lock-right").innerHTML = $("lock-left").innerHTML;
    behind.forEach(function (n) { n.inert = true; });
    document.documentElement.classList.add("is-locked");
    $("lock-text").textContent = (name ? "Welcome back, " + name + ". " : "") + "Open the four bolts to enter.";

    function turn(b) {
      if (done || b.classList.contains("is-open")) return;
      b.classList.add("is-open");
      b.setAttribute("aria-label", b.getAttribute("aria-label").replace("closed", "open"));
      Sound.ambient.start();
      Sound.chime(open);
      open++;
      Sound.ambient.lift(open);
      lock.style.setProperty("--open", String(open));
      if (open === BOLTS) { done = true; setTimeout(release, UI.calm() ? 0 : 420); return; }
      $("lock-note").textContent = open + " of " + BOLTS + " bolts open";
      var next = bolts.filter(function (x) { return !x.classList.contains("is-open"); })[0];
      if (next && document.activeElement === b) next.focus();
    }

    function release() {
      done = true;
      $("lock-note").textContent = "Unlocked";
      Sound.unlock();
      Sound.ambient.stop();
      lock.classList.add("is-released");                       // the dial turns, the seam lights up
      var still = UI.calm();
      setTimeout(function () {
        document.documentElement.classList.remove("is-locked");
        behind.forEach(function (n) { n.inert = false; });
        document.body.classList.add("is-entering");            // the main screen eases forward
        lock.classList.add("is-parted");
        setTimeout(function () {
          lock.hidden = true;
          document.body.classList.remove("is-entering");
          opened();
        }, still ? 0 : 1250);
      }, still ? 0 : 560);
    }

    bolts.forEach(function (b) { b.addEventListener("click", function () { turn(b); }); });
    $("lock-skip").addEventListener("click", function () { if (!done) release(); });
    $("lock-sound").addEventListener("click", function () { Sound.toggle(); });
    Sound.onToggle(function (on) {
      $("lock-sound").textContent = "Comms: " + (on ? "on" : "off");
      $("lock-sound").setAttribute("aria-pressed", String(on));
    });

    // Browsers allow sound only after the first touch or key press; the Windows app allows it at once.
    function wake() { if (!done) Sound.ambient.start(); }
    lock.addEventListener("pointerdown", wake);
    lock.addEventListener("keydown", wake);
    if (/Electron/.test(navigator.userAgent)) wake();
    bolts[0].focus({ preventScroll: true });
  }

  root.MathLock = { init: init };
})(window);
