/* Math Battle — answer fingerprints and sealed intel.
 *
 * The built question files (see tools/build.py) do not contain answers or solutions in readable
 * form. For each question they hold a slow salted fingerprint of the correct answer, which lets
 * the game mark an answer right or wrong. Correct answers, worked solutions and classified topic
 * tags sit in one encrypted block per bucket; the key is derived from that bucket's access code.
 *
 * Everything here is self-contained (no Web Crypto) so the page also works opened from disk.
 */
(function (root) {
  "use strict";

  // These three numbers must match tools/build.py.
  var VERSION = 1, KDF_ROUNDS = 100000, ANSWER_ROUNDS = 1000;

  // SHA-256 constants from the first 64 primes.
  var K = [], H0 = [];
  (function () {
    var composite = {}, p = 2, n = 0, i;
    while (n < 64) {
      if (!composite[p]) {
        for (i = p * p; i < 320; i += p) composite[i] = true;
        if (n < 8) H0[n] = (Math.pow(p, 1 / 2) % 1 * 4294967296) | 0;
        K[n++] = (Math.pow(p, 1 / 3) % 1 * 4294967296) | 0;
      }
      p++;
    }
  })();

  var W = new Int32Array(64);
  function rotr(x, k) { return (x >>> k) | (x << (32 - k)); }

  // SHA-256 of an ASCII string, as 64 hex characters.
  function sha256(msg) {
    var len = msg.length, total = ((len + 9 + 63) >> 6) << 6;
    var bytes = new Uint8Array(total), i;
    for (i = 0; i < len; i++) bytes[i] = msg.charCodeAt(i) & 255;
    bytes[len] = 128;
    var bits = len * 8;
    bytes[total - 4] = (bits >>> 24) & 255; bytes[total - 3] = (bits >>> 16) & 255;
    bytes[total - 2] = (bits >>> 8) & 255; bytes[total - 1] = bits & 255;

    var h0 = H0[0], h1 = H0[1], h2 = H0[2], h3 = H0[3], h4 = H0[4], h5 = H0[5], h6 = H0[6], h7 = H0[7];
    for (var off = 0; off < total; off += 64) {
      for (i = 0; i < 16; i++) {
        W[i] = (bytes[off + 4 * i] << 24) | (bytes[off + 4 * i + 1] << 16) |
               (bytes[off + 4 * i + 2] << 8) | bytes[off + 4 * i + 3];
      }
      for (i = 16; i < 64; i++) {
        var x = W[i - 15], y = W[i - 2];
        W[i] = (W[i - 16] + (rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3)) + W[i - 7] +
                (rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10))) | 0;
      }
      var a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (i = 0; i < 64; i++) {
        var t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
        var t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
      h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }
    var out = "", words = [h0, h1, h2, h3, h4, h5, h6, h7];
    for (i = 0; i < 8; i++) out += ("00000000" + (words[i] >>> 0).toString(16)).slice(-8);
    return out;
  }

  function stretch(seed, salt, rounds) {
    var h = sha256(seed);
    for (var i = 0; i < rounds; i++) h = sha256(h + salt);
    return h;
  }

  function normaliseCode(code) { return String(code).toUpperCase().replace(/[^A-Z0-9]/g, ""); }

  // Is `canon` (a canonical answer string) the correct answer to question `index` of the bucket?
  function matches(bucket, index, canon) {
    var prints = bucket.items[index].h || [];
    var print = stretch("mathbattle|ans|" + bucket.salt + "|" + index + "|" + encodeURIComponent(canon),
      bucket.salt, ANSWER_ROUNDS);
    return prints.indexOf(print) >= 0;
  }

  // Decrypts the bucket's sealed intel with an access code. Returns the list
  // [{t: topic, a: correct answer, e: worked solution}, …] or null if the code is wrong.
  function open(key, bucket, code) {
    var typed = normaliseCode(code);
    if (!bucket || bucket.v !== VERSION || !bucket.sealed || !typed) return null;
    var k = stretch("mathbattle|kdf|" + key + "|" + bucket.salt + "|" + typed, bucket.salt, KDF_ROUNDS);
    if (sha256(k + "|mac|" + bucket.sealed) !== bucket.mac) return null;
    var cipher = atob(bucket.sealed), plain = new Uint8Array(cipher.length), block = "";
    for (var i = 0; i < cipher.length; i++) {
      if (i % 32 === 0) block = sha256(k + "|ks|" + (i / 32));
      plain[i] = cipher.charCodeAt(i) ^ parseInt(block.substr((i % 32) * 2, 2), 16);
    }
    try { return JSON.parse(new TextDecoder("utf-8").decode(plain)); } catch (e) { return null; }
  }

  root.MathUnlock = { matches: matches, open: open, sha256: sha256 };
})(window);
