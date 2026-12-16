/* Math Battle — tiny math markup renderer (no dependencies, works offline).
 *
 * Markup (see questions/README.md):
 *   x^2  x^{n+1}  a_{n}            superscript / subscript
 *   frac{a}{b}                     stacked fraction
 *   sqrt{x}   root{3}{x}           radicals
 *   binom{n}{k}                    binomial coefficient
 *   vec{a}  hat{i}  bar{x}         arrow, hat, overline
 *   mat{a,b;c,d}  det{a,b;c,d}     matrix [ ] and determinant | |
 * Everything else is plain text / Unicode / simple HTML (<br>, <b>, <i>).
 */
(function (root) {
  "use strict";

  var ARITY = { frac: 2, sqrt: 1, root: 2, binom: 2, vec: 1, hat: 1, bar: 1, mat: 1, det: 1 };
  var CMD_RE = /^(frac|sqrt|root|binom|vec|hat|bar|mat|det)\{/;

  // s[i] must be "{"; returns [inner, indexAfterClosingBrace] or null if unbalanced.
  function readGroup(s, i) {
    var depth = 0;
    for (var j = i; j < s.length; j++) {
      if (s[j] === "{") depth++;
      else if (s[j] === "}") {
        depth--;
        if (depth === 0) return [s.slice(i + 1, j), j + 1];
      }
    }
    return null;
  }

  // s[i] is "^" or "_". Returns [content, indexAfter] for ^{..}, _{..} or a one-character ^x, else null.
  function readScript(s, i) {
    if (s[i] !== "^" && s[i] !== "_") return null;
    if (s[i + 1] === "{") return readGroup(s, i + 1);
    if (s[i] === "^" && /[0-9A-Za-z]/.test(s[i + 1] || "")) return [s[i + 1], i + 2];
    return null;
  }

  // Split on a separator at brace depth 0.
  function splitTop(s, sep) {
    var parts = [], depth = 0, cur = "";
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      if (c === sep && depth === 0) { parts.push(cur); cur = ""; }
      else cur += c;
    }
    parts.push(cur);
    return parts;
  }

  function grid(body, cls) {
    var rows = splitTop(body, ";").map(function (r) {
      return "<span class='m-row'>" + splitTop(r, ",").map(function (cell) {
        return "<span class='m-cell'>" + fmt(cell.trim()) + "</span>";
      }).join("") + "</span>";
    }).join("");
    return "<span class='m-grid " + cls + "'><span class='m-rows'>" + rows + "</span></span>";
  }

  function render(cmd, a) {
    switch (cmd) {
      case "frac":
        return "<span class='m-frac'><span class='m-num'>" + fmt(a[0]) +
          "</span><span class='m-den'>" + fmt(a[1]) + "</span></span>";
      case "sqrt":
        return "<span class='m-sqrt'><span class='m-rad'>√</span><span class='m-radicand'>" +
          fmt(a[0]) + "</span></span>";
      case "root":
        return "<span class='m-sqrt'><sup class='m-idx'>" + fmt(a[0]) +
          "</sup><span class='m-rad'>√</span><span class='m-radicand'>" + fmt(a[1]) + "</span></span>";
      case "binom":
        return "<span class='m-grid m-paren'><span class='m-rows'><span class='m-row'><span class='m-cell'>" +
          fmt(a[0]) + "</span></span><span class='m-row'><span class='m-cell'>" + fmt(a[1]) +
          "</span></span></span></span>";
      case "vec": return "<span class='m-over m-vec'>" + fmt(a[0]) + "</span>";
      case "hat": return "<span class='m-over m-hat'>" + fmt(a[0]) + "</span>";
      case "bar": return "<span class='m-bar'>" + fmt(a[0]) + "</span>";
      case "mat": return grid(a[0], "m-brack");
      case "det": return grid(a[0], "m-vbar");
    }
    return "";
  }

  function fmt(s) {
    s = String(s);
    var out = "", i = 0;
    while (i < s.length) {
      var c = s[i];

      // Commands: name{...}{...}. A command may follow a letter directly, as in 2rsqrt{3}.
      if (c >= "a" && c <= "z") {
        var m = CMD_RE.exec(s.slice(i, i + 7));
        if (m) {
          var k = i + m[1].length, args = [], ok = true;
          for (var n = 0; n < ARITY[m[1]]; n++) {
            var g = s[k] === "{" ? readGroup(s, k) : null;
            if (!g) { ok = false; break; }
            args.push(g[0]); k = g[1];
          }
          if (ok) { out += render(m[1], args); i = k; continue; }
        }
      }

      if (c === "^" || c === "_") {
        var first = readScript(s, i);
        if (first) {
          // A subscript and superscript on the same base (∑_{k=1}^{n}, x_{1}^{2}) are stacked.
          var second = s[first[1]] !== c ? readScript(s, first[1]) : null;
          if (second) {
            var sup = c === "^" ? first[0] : second[0], sub = c === "^" ? second[0] : first[0];
            out += "<span class='m-ss'><span>" + fmt(sup) + "</span><span>" + fmt(sub) + "</span></span>";
            i = second[1];
          } else {
            var tag = c === "^" ? "sup" : "sub";
            out += "<" + tag + ">" + fmt(first[0]) + "</" + tag + ">";
            i = first[1];
          }
          continue;
        }
      }

      out += c; i++;
    }
    return out;
  }

  root.MathFmt = { format: fmt };
})(window);
