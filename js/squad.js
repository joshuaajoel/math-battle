/* Math Battle — reports finished battles to the owner's scoreboard.
 *
 * The scoreboard is a Google Sheet that belongs to whoever shares the game (scoreboard/SETUP.md).
 * While SCOREBOARD_URL is empty this feature is off and nothing ever leaves the device.
 *
 * Sent per battle: the soldier's name, the mission, the result and the time. No answers, no
 * e-mail, no location. Battles wait on the device and go out when there is a connection; the
 * sheet ignores any it already has, so sending twice does no harm.
 */
(function (root) {
  "use strict";

  var SCOREBOARD_URL = "";

  var BATCH = 50, RETRY_MS = 60000;
  var busy = false, timer = null, listeners = [];

  function on() { return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(SCOREBOARD_URL); }
  function tell(state) { listeners.forEach(function (f) { f(state); }); }
  function later() { clearTimeout(timer); timer = setTimeout(send, RETRY_MS); }

  function send() {
    if (!on() || busy) return;
    var waiting = root.MathRecord.unsent(BATCH);
    if (!waiting.length) return;
    busy = true;
    // text/plain keeps this a simple request, which a Google script can answer directly.
    fetch(SCOREBOARD_URL, {
      method: "POST", credentials: "omit", referrerPolicy: "no-referrer",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ v: 1, battles: waiting })
    }).then(function (r) { return r.json(); }).then(function (r) {
      busy = false;
      if (!r || !r.ok || !Array.isArray(r.saved)) throw new Error("refused");
      var done = r.saved.concat(r.rejected || []);
      root.MathRecord.markSent(done);
      if (!done.length) { tell("waiting"); later(); return; }
      if (root.MathRecord.unsent(1).length) send(); else tell("sent");
    }).catch(function () { busy = false; tell("waiting"); later(); });
  }

  window.addEventListener("online", send);

  root.MathSquad = {
    on: on,
    send: send,
    listen: function (f) { listeners.push(f); }
  };
})(window);
