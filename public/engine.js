// Step Check: compares each line of a solution with the line before it. Plain rules, no AI, no network.
// checkSolution({ mode: "solve" | "simplify" | "physics", given, steps, degrees }) -> { lines, wrong, message }
(function (root) {
  "use strict";

  class ReadError extends Error {}

  // ---------- units ----------
  // Dimensions are powers of [m, kg, s, A, K, mol].
  const D = (m = 0, kg = 0, s = 0, A = 0, K = 0, mol = 0) => [m, kg, s, A, K, mol];
  const NONE = D();
  const UNITS = {};
  const unit = (dim, table) => { for (const [name, factor] of Object.entries(table)) UNITS[name] = { factor, dim }; };
  unit(D(1), { m: 1, km: 1e3, dm: 0.1, cm: 1e-2, mm: 1e-3, "µm": 1e-6, "μm": 1e-6, um: 1e-6, nm: 1e-9 });
  unit(D(0, 1), { kg: 1, g: 1e-3, mg: 1e-6, t: 1e3 });
  unit(D(0, 0, 1), { s: 1, ms: 1e-3, min: 60, h: 3600 });
  unit(D(0, 0, 0, 1), { A: 1, mA: 1e-3 });
  unit(D(0, 0, 0, 0, 1), { K: 1 });
  unit(D(0, 0, 0, 0, 0, 1), { mol: 1 });
  unit(D(1, 1, -2), { N: 1, kN: 1e3, mN: 1e-3 });
  unit(D(2, 1, -2), { J: 1, kJ: 1e3, MJ: 1e6, Wh: 3600, kWh: 3.6e6, eV: 1.602176634e-19 });
  unit(D(2, 1, -3), { W: 1, kW: 1e3, MW: 1e6, mW: 1e-3 });
  unit(D(-1, 1, -2), { Pa: 1, hPa: 100, kPa: 1e3, MPa: 1e6, bar: 1e5 });
  unit(D(0, 0, 1, 1), { C: 1, mC: 1e-3, "µC": 1e-6, "μC": 1e-6, uC: 1e-6 });
  unit(D(2, 1, -3, -1), { V: 1, kV: 1e3, mV: 1e-3 });
  unit(D(2, 1, -3, -2), { "Ω": 1, ohm: 1, "kΩ": 1e3, kohm: 1e3 });
  unit(D(0, 0, -1), { Hz: 1, kHz: 1e3, MHz: 1e6 });
  unit(D(0, 1, -2, -1), { T: 1, mT: 1e-3 });
  unit(D(3), { l: 1e-3, L: 1e-3, ml: 1e-6, mL: 1e-6 });

  const addDim = (a, b, k = 1) => a.map((x, i) => x + k * b[i]);
  const sameDim = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 1e-9);

  // ---------- reading a line ----------
  const FUNCS = ["sqrt", "asin", "acos", "atan", "sin", "cos", "tan", "exp", "abs", "ln", "log"];
  const SUPER = { "⁰": 0, "¹": 1, "²": 2, "³": 3, "⁴": 4, "⁵": 5, "⁶": 6, "⁷": 7, "⁸": 8, "⁹": 9, "⁻": "-" };

  function clean(text) {
    return text
      .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (s) => "^(" + [...s].map((c) => SUPER[c]).join("") + ")")
      .replace(/[−–—]/g, "-").replace(/[×·⋅∙]/g, "*").replace(/[÷:]/g, "/").replace(/\*\*/g, "^")
      .replace(/√/g, "sqrt").replace(/Ω/g, "Ω").replace(/≅|≃|~/g, "≈").replace(/\|([^|]+)\|/g, "abs($1)")
      .replace(/(\d),(?=\d)/g, "$1.")
      .replace(/[\[{]/g, "(").replace(/[\]}]/g, ")").replace(/\u00a0/g, " ");
  }

  const LETTER = /[A-Za-zΑ-Ωα-ωΔ]/;

  function tokenize(src, opts) {
    const out = [];
    let i = 0;
    const names = opts.names || [];
    while (i < src.length) {
      const c = src[i];
      if (/\s/.test(c)) { i++; continue; }
      const rest = src.slice(i);
      let m = /^(\d+(?:\.\d*)?|\.\d+)(?:[eE]([+-]?\d+)(?![A-Za-z]))?/.exec(rest);
      if (m) {
        const token = { t: "num", v: Number(m[0]), text: m[0] };
        i += m[0].length;
        if (src[i] === "°") {
          if (/^°\s*C/.test(src.slice(i))) throw new ReadError("I can't read °C. Write the temperature in K.");
          token.degree = true; i++;
        } else if (opts.units) {
          const u = readUnit(src.slice(i));
          // "2 m a" is 2 times m times a: a unit is never followed directly by another letter
          if (u && !/^\s*[A-Za-zΑ-Ωα-ω]/.test(src.slice(i + u.length))) { token.unit = u; i += u.length; }
        }
        out.push(token);
        continue;
      }
      if (LETTER.test(c)) {
        const f = FUNCS.find((n) => rest.startsWith(n));
        if (f) { out.push({ t: "fn", v: f }); i += f.length; continue; }
        const named = names.find((n) => rest.startsWith(n));
        if (named) { out.push({ t: "var", v: named }); i += named.length; continue; }
        if (/^pi(?![a-z])/.test(rest)) { out.push({ t: "num", v: Math.PI, text: "pi", exact: true }); i += 2; continue; }
        if (c === "π") { out.push({ t: "num", v: Math.PI, text: "π", exact: true }); i++; continue; }
        if (/^e\s*\^/.test(rest)) { out.push({ t: "num", v: Math.E, text: "e", exact: true }); i++; continue; }
        m = /^.(?:_[A-Za-z0-9]+|\d+)?/.exec(rest);
        if (/^.\d/.test(m[0]) && !opts.units) throw new ReadError(`I can't read "${m[0]}". For a power, write ${c}^${m[0].slice(1)}.`);
        out.push({ t: "var", v: m[0].replace("_", "") }); i += m[0].length; continue;
      }
      if ("+-*/^()".includes(c)) { out.push({ t: c }); i++; continue; }
      throw new ReadError(`I can't read "${c}".`);
    }
    return out;
  }

  // A unit right after a number: "3 m/s^2", "6 N*m". A letter that goes on as a word is no unit.
  function readUnit(text) {
    const per = /^([^()]*\/\s*)\(([^()]+)\)/.exec(text); // "J/(kg*K)" is J/kg/K
    if (per) {
      const u = readUnit(per[1] + per[2].replace(/\s*[*\s]\s*/g, "/"));
      if (u && u.length === per[1].length + per[2].replace(/\s*[*\s]\s*/g, "/").length) return { ...u, length: per[0].length, label: per[0].trim() };
    }
    const one = /^(\s*)([A-Za-zµμΩ]+)(?:\^\(?(-?\d+)\)?)?/;
    let pos = 0, factor = 1, dim = NONE, sign = 1, found = false, label = "";
    for (;;) {
      const m = one.exec(text.slice(pos));
      if (!m || !Object.hasOwn(UNITS, m[2])) break;
      const p = sign * (m[3] ? Number(m[3]) : 1), u = UNITS[m[2]];
      factor *= u.factor ** p; dim = addDim(dim, u.dim, p); found = true;
      pos += m[0].length; label = text.slice(0, pos).trim();
      const op = /^\s*([*/])?(?=\s*[A-Za-zµμΩ])/.exec(text.slice(pos));
      if (!op) break;
      const next = one.exec(text.slice(pos + op[0].length));
      if (!next || !Object.hasOwn(UNITS, next[2])) break;
      sign = op[1] === "/" ? -1 : op[1] === "*" ? 1 : sign;
      pos += op[0].length;
    }
    return found ? { factor, dim, length: label.length + (text.length - text.trimStart().length), label } : null;
  }

  function parse(src, opts) {
    const tokens = tokenize(src, opts);
    if (!tokens.length) throw new ReadError("One side is empty.");
    let i = 0;
    const peek = () => tokens[i]?.t;
    const sum = () => {
      let a = product();
      while (peek() === "+" || peek() === "-") { const op = tokens[i++].t; a = { op, a, b: product() }; }
      return a;
    };
    const product = () => {
      let a = signed();
      for (;;) {
        const t = peek();
        if (t === "*" || t === "/") { i++; a = { op: t, a, b: signed() }; }
        else if (t === "num" || t === "var" || t === "fn" || t === "(") {
          if (t === "num" && tokens[i - 1].t === "num") throw new ReadError("Two numbers stand next to each other. Put a sign between them.");
          a = { op: "*", a, b: power() };
        } else return a;
      }
    };
    const signed = () => {
      if (peek() === "-") { i++; return { op: "neg", a: signed() }; }
      if (peek() === "+") { i++; return signed(); }
      return power();
    };
    const power = () => {
      const a = atom();
      if (peek() === "^") { i++; return { op: "^", a, b: signed() }; }
      return a;
    };
    const atom = () => {
      const k = tokens[i++];
      if (!k) throw new ReadError("The line stops too early.");
      if (k.t === "num") return { op: "num", v: k.unit ? k.v * k.unit.factor : k.v, raw: k.v, text: k.text, unit: k.unit, degree: k.degree, exact: k.exact };
      if (k.t === "var") return { op: "var", v: k.v };
      if (k.t === "(") {
        const a = sum();
        if (peek() !== ")") throw new ReadError("A bracket is not closed.");
        i++; return a;
      }
      if (k.t === "fn") {
        let p = null;
        if (peek() === "^") { i++; p = atom(); }
        const a = peek() === "(" ? atom() : product1();
        const f = { op: "fn", f: k.v, a };
        return p ? { op: "^", a: f, b: p } : f;
      }
      throw new ReadError(k.t === ")" ? "There is a bracket too many." : `There is a "${k.t}" in the wrong place.`);
    };
    // sin 2x, sqrt 2: numbers and letters that touch, without a bracket
    const product1 = () => {
      let a = power();
      while (peek() === "var" && a.op !== "fn") a = { op: "*", a, b: power() };
      return a;
    };
    const tree = sum();
    if (i < tokens.length) throw new ReadError(tokens[i].t === ")" ? "There is a bracket too many." : "I can't read this line.");
    return tree;
  }

  function walk(n, visit) { visit(n); if (n.a) walk(n.a, visit); if (n.b) walk(n.b, visit); }
  const varsOf = (...trees) => { const s = new Set(); trees.forEach((t) => walk(t, (n) => n.op === "var" && s.add(n.v))); return s; };
  const numbersOf = (...trees) => { const l = []; trees.forEach((t) => walk(t, (n) => n.op === "num" && l.push(n))); return l; };

  // ---------- numbers ----------
  function value(n, env, deg) {
    switch (n.op) {
      case "num": return n.degree && !deg ? n.v * Math.PI / 180 : n.v;
      case "var": return Object.hasOwn(env, n.v) ? env[n.v] : NaN;
      case "neg": return -value(n.a, env, deg);
      case "+": return value(n.a, env, deg) + value(n.b, env, deg);
      case "-": return value(n.a, env, deg) - value(n.b, env, deg);
      case "*": return value(n.a, env, deg) * value(n.b, env, deg);
      case "/": { const d = value(n.b, env, deg); return d === 0 ? NaN : value(n.a, env, deg) / d; }
      case "^": {
        const a = value(n.a, env, deg), b = value(n.b, env, deg);
        if (a < 0 && !Number.isInteger(b)) { // odd roots, such as (-8)^(1/3)
          const inv = 1 / b;
          return Math.abs(inv - Math.round(inv)) < 1e-9 && Math.round(inv) % 2 ? -((-a) ** b) : NaN;
        }
        return a ** b;
      }
      case "fn": {
        const a = value(n.a, env, deg), r = deg ? Math.PI / 180 : 1;
        switch (n.f) {
          case "sqrt": return a < 0 && a > -1e-12 ? 0 : Math.sqrt(a);
          case "sin": return Math.sin(a * r);
          case "cos": return Math.cos(a * r);
          case "tan": return Math.abs(Math.cos(a * r)) < 1e-12 ? NaN : Math.tan(a * r);
          case "asin": return Math.asin(a) / r;
          case "acos": return Math.acos(a) / r;
          case "atan": return Math.atan(a) / r;
          case "exp": return Math.exp(a);
          case "abs": return Math.abs(a);
          case "ln": return a > 0 ? Math.log(a) : NaN;
          case "log": return a > 0 ? Math.log10(a) : NaN;
        }
      }
    }
    return NaN;
  }

  // A polynomial is { c, m }: coefficients, and the size of what was added up in each, so that rounding noise can be told from a real term.
  const P = {
    of: (v) => ({ c: [v], m: [Math.abs(v)] }),
    add(a, b, k = 1) {
      const c = [], m = [];
      for (let i = 0; i < Math.max(a.c.length, b.c.length); i++) { c.push((a.c[i] || 0) + k * (b.c[i] || 0)); m.push((a.m[i] || 0) + (b.m[i] || 0)); }
      return { c, m };
    },
    mul(a, b) {
      const n = a.c.length + b.c.length - 1, c = Array(n).fill(0), m = Array(n).fill(0);
      a.c.forEach((x, i) => b.c.forEach((y, j) => { c[i + j] += x * y; m[i + j] += a.m[i] * b.m[j]; }));
      return { c, m };
    },
    trim(p) {
      const c = p.c.map((x, i) => (Math.abs(x) <= 1e-11 * p.m[i] ? 0 : x));
      while (c.length && c[c.length - 1] === 0) c.pop();
      return c;
    },
  };

  // The tree as numerator / denominator in one unknown, or null when it is not such a fraction.
  function fraction(n, x, env, deg) {
    const one = P.of(1);
    if (!varsOf(n).has(x)) { const v = value(n, env, deg); return Number.isFinite(v) ? { n: P.of(v), d: one } : null; }
    if (n.op === "var") return { n: { c: [0, 1], m: [0, 1] }, d: one };
    if (n.op === "fn") return null;
    const a = fraction(n.a, x, env, deg);
    if (!a) return null;
    if (n.op === "neg") return { n: P.mul(a.n, P.of(-1)), d: a.d };
    if (n.op === "^") {
      const k = value(n.b, env, deg);
      if (varsOf(n.b).has(x) || !Number.isInteger(k) || Math.abs(k) > 8) return null;
      let r = { n: one, d: one };
      for (let i = 0; i < Math.abs(k); i++) r = { n: P.mul(r.n, a.n), d: P.mul(r.d, a.d) };
      return k < 0 ? { n: r.d, d: r.n } : r;
    }
    const b = fraction(n.b, x, env, deg);
    if (!b) return null;
    if (n.op === "*") return { n: P.mul(a.n, b.n), d: P.mul(a.d, b.d) };
    if (n.op === "/") return { n: P.mul(a.n, b.d), d: P.mul(a.d, b.n) };
    return { n: P.add(P.mul(a.n, b.d), P.mul(b.n, a.d), n.op === "-" ? -1 : 1), d: P.mul(a.d, b.d) };
  }

  const at = (c, x) => c.reduceRight((s, k) => s * x + k, 0);
  const sizeAt = (c, x) => c.reduceRight((s, k) => s * Math.abs(x) + Math.abs(k), 0);

  function polyRoots(c) {
    let zero = false;
    c = [...c];
    while (c.length && c[0] === 0) { c.shift(); zero = true; }
    const n = c.length - 1, roots = zero ? [0] : [];
    if (n < 1) return roots;
    const s = Math.abs(c[0] / c[n]) ** (1 / n); // scale, so that very large and very small answers behave
    const k = c.map((v, i) => (v / c[0]) * s ** i);
    return roots.concat(realRoots(k).map((r) => r * s)).sort((a, b) => a - b);
  }
  function realRoots(c) {
    const n = c.length - 1;
    if (n < 1) return [];
    if (n === 1) return [-c[0] / c[1]];
    const bends = realRoots(c.slice(1).map((v, i) => v * (i + 1)).map((v) => v));
    const far = 1 + Math.max(...c.slice(0, n).map((v) => Math.abs(v / c[n])));
    const marks = [-far, ...bends, far], out = [];
    const put = (r) => { if (!out.some((o) => near(o, r, 1e-6))) out.push(r); };
    const flat = (r) => Math.abs(at(c, r)) <= 1e-11 * sizeAt(c, r);
    bends.filter(flat).forEach(put);
    for (let i = 0; i + 1 < marks.length; i++) {
      let [a, b] = [marks[i], marks[i + 1]], fa = at(c, a);
      if (flat(a) || flat(b) || fa * at(c, b) > 0) continue;
      for (let k = 0; k < 200 && b - a > 0; k++) { const m = (a + b) / 2, fm = at(c, m); if (m === a || m === b) break; if (fa * fm <= 0) b = m; else { a = m; fa = fm; } }
      put((a + b) / 2);
    }
    return out;
  }

  // Roots of any other function, by looking for places where it crosses or touches zero.
  function scanRoots(f, size) {
    const xs = [0];
    for (let v = 1e-12; v < 1e12; v *= 1.03) xs.push(v, -v);
    for (let v = -200; v <= 200; v++) xs.push(v / 4);
    xs.sort((a, b) => a - b);
    const out = [], put = (r) => { if (!out.some((o) => near(o, r, 1e-6) || Math.abs(o - r) < 1e-11)) out.push(r); };
    const tiny = (x) => Math.abs(f(x)) <= 1e-10 * (size(x) || 1);
    const ys = xs.map(f);
    for (let i = 0; i < xs.length; i++) {
      if (ys[i] === 0 || (Number.isFinite(ys[i]) && tiny(xs[i]) && Math.abs(xs[i]) >= 0.25)) { put(xs[i]); continue; }
      if (i + 1 < xs.length && ys[i] * ys[i + 1] < 0) {
        let a = xs[i], b = xs[i + 1], fa = ys[i];
        for (let k = 0; k < 200; k++) { const m = (a + b) / 2, fm = f(m); if (m === a || m === b) break; if (fa * fm <= 0) b = m; else { a = m; fa = fm; } }
        const m = (a + b) / 2;
        if (Math.abs(f(m)) <= 1e-6 * (size(m) || 1)) put(m);
      } else if (i && i + 1 < xs.length && Math.abs(ys[i]) < Math.abs(ys[i - 1]) && Math.abs(ys[i]) <= Math.abs(ys[i + 1])) {
        let a = xs[i - 1], b = xs[i + 1];
        for (let k = 0; k < 120; k++) { const p = a + (b - a) / 3, q = b - (b - a) / 3; if (Math.abs(f(p)) < Math.abs(f(q))) b = q; else a = p; }
        if (tiny((a + b) / 2)) put((a + b) / 2);
      }
    }
    return out.sort((a, b) => a - b);
  }

  const near = (a, b, tol = 1e-5) => a === b || Math.abs(a - b) <= tol * Math.max(Math.abs(a), Math.abs(b));
  const ALL = "all";

  // What the unknown can be so that one of the line's equations holds: a list of numbers, or ALL.
  function solutions(eqs, x, env, deg) {
    const out = [];
    for (const { l, r } of eqs) {
      const free = varsOf(l, r).has(x);
      if (!free) {
        const a = value(l, env, deg), b = value(r, env, deg);
        if (near(a, b, 1e-9) || Math.abs(a - b) < 1e-12) return ALL;
        continue;
      }
      const diff = { op: "-", a: l, b: r };
      const q = fraction(diff, x, env, deg);
      let found;
      if (q) {
        const c = P.trim(q.n), d = P.trim(q.d);
        if (!c.length) return ALL;
        found = polyRoots(c).filter((v) => Math.abs(at(d, v)) > 1e-7 * sizeAt(d, v) && Number.isFinite(value(diff, { ...env, [x]: tidy(v) }, deg)));
      } else {
        const f = (v) => value(diff, { ...env, [x]: v }, deg);
        const size = (v) => Math.abs(value(l, { ...env, [x]: v }, deg)) + Math.abs(value(r, { ...env, [x]: v }, deg));
        const probe = [0.37, 1.9, 3.3, 7.7, -1.3].filter((v) => Number.isFinite(f(v)));
        if (probe.length > 1 && probe.every((v) => Math.abs(f(v)) <= 1e-10 * (size(v) || 1))) return ALL;
        found = scanRoots(f, size);
      }
      for (const v of found) if (!out.some((o) => near(o, v))) out.push(v);
    }
    return out;
  }
  // 2.0000000000000004 is 2: a hole in a function is only found at the exact number
  const tidy = (v) => Number(v.toPrecision(12));

  // ---------- one line ----------
  const isolated = (e) => e.l.op === "var" && !varsOf(e.r).has(e.l.v);

  function readLine(raw, ctx) {
    let s = clean(raw).replace(/^\s*(?:=>|⇒|⟹|→|->|⇔|<=>)\s*/, "").trim();
    if (/[<>≤≥≠]/.test(s)) throw new ReadError("I can't check inequalities yet.");
    const approx = s.includes("≈");
    s = s.replace(/≈/g, "=").replace(/\.$/, "");
    const opts = { units: ctx.mode === "physics" && ctx.units !== false, names: ctx.names };
    if (/^no (real )?solutions?$/i.test(s)) return { eqs: [], segs: [], approx, none: true, solved: true };
    const lead = /^=/.test(s);
    if (lead) s = s.slice(1);
    const eqs = [], segs = [];
    let left = lead ? ctx.left : null;
    for (const part of s.split(/\s+(?:or|and)\s+|;|,\s+|∨/i)) {
      if (!part.trim()) continue;
      const versions = part.includes("±") ? [part.replace(/±/g, "+"), part.replace(/±/g, "-")] : [part];
      for (let v of versions) {
        if (ctx.mode === "solve" && ctx.unknowns) v = v.replace(/^\s*([a-z])_?[12](?=\s*=)/, (m, c) => (ctx.unknowns.has(c) ? c : m));
        const sides = v.split("=").map((t) => parse(t, opts));
        if (ctx.mode === "simplify") { segs.push(...sides); continue; }
        if (sides.length === 1) {
          if (!left) throw new ReadError("There is no = sign in this line.");
          eqs.push({ l: left, r: sides[0] });
        } else {
          left = sides[0];
          eqs.push({ l: sides[0], r: sides[sides.length - 1], chain: sides.slice(1) });
        }
      }
    }
    if (!eqs.length && !segs.length) throw new ReadError("I can't read this line.");
    return { eqs, segs, approx, solved: eqs.length > 0 && eqs.every(isolated), left: eqs[0]?.l };
  }

  const trees = (line) => (line.segs.length ? line.segs : line.eqs.flatMap((e) => [e.l, e.r]));

  // How far a rounded number may be off: half of its last digit. Only for decimals that are new in this line.
  function rounding(line, before) {
    const old = new Set(before.map((n) => n.text));
    let tol = line.approx ? 5e-3 : 0;
    for (const n of numbersOf(...trees(line))) {
      if (n.exact || old.has(n.text) || !n.text.includes(".") || !n.raw) continue;
      const mantissa = n.text.split(/e/i)[0];
      tol = Math.max(tol, (0.501 * 10 ** -(mantissa.length - mantissa.indexOf(".") - 1)) / Math.abs(Number(mantissa)));
    }
    return tol;
  }

  // Physics answers are often rounded to whole numbers: 384.9 J to 385 J, or 1234 J to 1200 J.
  function wholeRounding(line) {
    if (line.eqs.length !== 1 || !isolated(line.eqs[0]) || line.eqs[0].r.op !== "num") return 0;
    const n = line.eqs[0].r;
    if (n.raw < 10 || !Number.isInteger(n.raw) || /[.e]/i.test(n.text)) return 0;
    const digits = n.text.replace(/0+$/, "");
    return (0.501 * (digits.length > 1 ? 10 ** (n.text.length - digits.length) : 1)) / n.raw;
  }

  function show(v) {
    if (Math.abs(v - Math.round(v)) < 1e-9 && Math.abs(v) < 1e9) return String(Math.round(v));
    for (let d = 2; d <= 12; d++) if (near(v * d, Math.round(v * d), 1e-9) && Math.abs(v) < 1e3) return `${Math.round(v * d)}/${d}`;
    return String(Number(v.toPrecision(4)));
  }

  const SAMPLES = [[1.7, 2.3, 3.1, 0.9, 4.3, 1.1], [2.9, 1.3, 0.7, 3.7, 1.9, 2.1], [0.6, 3.3, 2.7, 1.5, 0.8, 5.2]];
  const POINTS = [1.37, 2.71, 0.43, 5.19, -1.83, -0.61, 3.07];

  // ---------- simplify ----------
  function sameValue(a, b, names, deg, tol) {
    let seen = 0;
    for (let k = 0; k < POINTS.length; k++) {
      const env = Object.fromEntries(names.map((n, i) => [n, POINTS[(k + 2 * i) % POINTS.length] * (1 + 0.11 * i)]));
      const x = value(a, env, deg), y = value(b, env, deg);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      seen++;
      if (!near(x, y, Math.max(1e-9, tol)) && Math.abs(x - y) > 1e-10) return { same: false, env, x, y };
      if (!names.length) break;
    }
    return seen ? { same: true } : { unknown: true };
  }

  function simplifyHint(a, b, names, deg) {
    if (names.length !== 1) return "";
    const f = fraction({ op: "-", a, b }, names[0], {}, deg);
    if (!f || P.trim(f.d).length !== 1) return "";
    const off = P.trim(f.n).map((c, i) => (c ? i : -1)).filter((i) => i >= 0);
    if (off.length !== 1) return "";
    const x = names[0], what = off[0] === 0 ? "plain numbers" : off[0] === 1 ? `${x} terms` : `${x}^${off[0]} terms`;
    return `Only the ${what} are off. Work those out again.`;
  }

  function checkSimplify(lines, ctx) {
    let prev = null;
    return run(lines, (raw, no) => {
      const line = readLine(raw, ctx);
      let first = !prev, rounded = false;
      for (const seg of line.segs) {
        if (prev) {
          const names = [...varsOf(prev.tree, seg)].sort(), tol = rounding({ ...line, segs: [seg] }, numbersOf(prev.tree));
          const r = sameValue(prev.tree, seg, names, ctx.deg, 0);
          if (r.unknown) return { status: "unread", text: "I found no numbers for which I can work this out, so I can't check it." };
          if (!r.same) {
            if (tol && sameValue(prev.tree, seg, names, ctx.deg, tol).same) rounded = true;
            else {
              const where = prev.no === no ? "The parts of this line are not equal." : `This is not equal to line ${prev.no}.`;
              const pick = names.length ? ` Try ${names.map((n) => `${n} = ${show(r.env[n])}`).join(", ")}: you get ${show(r.x)} before and ${show(r.y)} here.` : "";
              return { status: "wrong", text: where + pick, hint: simplifyHint(prev.tree, seg, names, ctx.deg) };
            }
          }
        }
        prev = { tree: seg, no };
      }
      if (first) return { status: "start", text: line.segs.length > 1 ? "Your starting line. Its parts are equal." : "Your starting line." };
      return rounded ? { status: "rounded", text: "Right, after rounding." } : { status: "ok", text: "Equal to the line before." };
    });
  }

  // ---------- solve and physics ----------
  function equationHint(prev, line, x, env, deg) {
    if (prev.eqs.length !== 1 || line.eqs.length !== 1) return "";
    if (isolated(prev.eqs[0]) && isolated(line.eqs[0])) return "Work out the right side again.";
    const at = (v) => {
      const e = { ...env, [x]: v };
      return [prev.eqs[0].l, line.eqs[0].l, prev.eqs[0].r, line.eqs[0].r].map((t) => value(t, e, deg));
    };
    const rows = [1.37, 2.71, 4.43].map(at);
    if (rows.flat().some((v) => !Number.isFinite(v))) return "";
    const zero = (v) => Math.abs(v) < 1e-9;
    const bracket = (t) => { let hit = false; walk(t, (n) => { if ((n.op === "*" && [n.a, n.b].some((k) => k.op === "+" || k.op === "-")) || (n.op === "-" && (n.b.op === "+" || n.b.op === "-"))) hit = true; }); return hit; };
    const { l, r } = prev.eqs[0], next = line.eqs[0];
    if ((rows.every(([, , c, d]) => zero(c - d)) && bracket(l) && !bracket(next.l)) || (rows.every(([a, b]) => zero(a - b)) && bracket(r) && !bracket(next.r))) return "Look at the bracket again: what stands in front of it goes with every term inside.";
    if (rows.every(([a, b, c, d]) => zero(b - a + (d - c)) && !zero(b - a))) return "It looks as if something moved to the other side without changing its sign.";
    const ratio = (i) => { const k = rows.map((r) => r[i + 1] / r[i]); return k.every((q) => near(q, k[0], 1e-9)) ? k[0] : null; };
    const L = ratio(0), R = ratio(2);
    const plain = (k) => near(k, Math.round(k), 1e-9) || near(1 / k, Math.round(1 / k), 1e-9);
    const did = (k) => { const up = Math.abs(k) >= 1; return `${up ? "multiplied" : "divided"} by ${show(up ? k : 1 / k)}`; };
    if (L && plain(L) && !near(L, 1, 1e-9) && (R === null || !near(L, R, 1e-9))) return `The left side was ${did(L)}. Did the same happen to all of the right side?`;
    if (R && plain(R) && !near(R, 1, 1e-9)) return `The right side was ${did(R)}. Did the same happen to all of the left side?`;
    return "";
  }

  function has(list, v, tol) { return list === ALL || list.some((o) => near(o, v, Math.max(1e-5, tol))); }

  // Compares two lines in the unknown x. Other letters without a value get sample numbers.
  function compare(prev, start, line, x, others, env, ctx, tol) {
    const sets = others.length ? SAMPLES.map((s) => Object.fromEntries(others.map((n, i) => [n, s[i % 6] * (1 + Math.floor(i / 6))]))) : [{}];
    const res = { lost: false, added: null, exact: true };
    for (const more of sets) {
      const e = { ...env, ...more };
      const before = solutions(prev.eqs, x, e, ctx.deg), first = solutions(start.eqs, x, e, ctx.deg), now = solutions(line.eqs, x, e, ctx.deg);
      if (now === ALL) { if (before !== ALL) res.added = res.added ?? ALL; continue; }
      if (before === ALL) { res.lost = true; res.fromAll = true; continue; }
      const need = before.filter((v) => has(first, v, tol));
      for (const v of need) { if (!has(now, v, tol)) { res.lost = true; res.lostSome = now.length > 0 && now.every((w) => has(before, w, tol)); res.lostNegative = v < 0 && now.some((w) => w > 0); } else if (!has(now, v, 0)) res.exact = false; }
      for (const v of now) if (!has(before, v, tol) && !has(first, v, tol)) { res.added = res.added ?? v; res.env = e; }
      if (line.solved) for (const v of now) if (!has(first, v, tol) && has(before, v, tol)) res.stray = v;
    }
    return res;
  }

  // The dimension of a tree. null: can't tell, as in "2 * 3" where the numbers may stand for given values.
  const bareNumber = (n) => !varsOf(n).size && !numbersOf(n).some((k) => k.unit);
  function dimOf(n, ctx, top = true) {
    if (top && bareNumber(n)) return null;
    switch (n.op) {
      case "num":
        if (n.unit) return n.unit.dim;
        if (n.exact || n.degree) return NONE;
        return (Number.isInteger(n.v) && n.v <= 12 || n.v === 0.5) && !ctx.givenNumbers.some((g) => near(g, n.v, 1e-9)) ? NONE : null;
      case "var": return ctx.dims[n.v] || null;
      case "neg": return dimOf(n.a, ctx);
      case "+": case "-": {
        const a = dimOf(n.a, ctx), b = dimOf(n.b, ctx);
        if (a && b && !sameDim(a, b)) throw new UnitClash();
        return a || b;
      }
      case "*": case "/": { const a = dimOf(n.a, ctx, false), b = dimOf(n.b, ctx, false); return a && b ? addDim(a, b, n.op === "*" ? 1 : -1) : null; }
      case "^": { const a = dimOf(n.a, ctx); return a && !varsOf(n.b).size ? a.map((v) => v * value(n.b, {}, true)) : null; }
      case "fn": { const a = dimOf(n.a, ctx); return n.f === "sqrt" ? a && a.map((v) => v / 2) : n.f === "abs" ? a : NONE; }
    }
    return null;
  }
  class UnitClash extends Error {}

  function checkEquations(lines, ctx) {
    let prev = null, start = null, last = null, startNo = 0;

    const begin = (line, no, text) => {
      if (last) { // the answer of the part before is known from here on
        ctx.known[last.x] = last.v; ctx.written[last.x] = last.w ?? last.v;
        if (last.dim) ctx.dims[last.x] = last.dim;
        last = null;
      }
      prev = start = line; startNo = no;
      note(line);
      return { status: "start", text };
    };
    const note = (line) => {
      if (line.eqs.length !== 1 || !isolated(line.eqs[0])) return;
      const { l, r } = line.eqs[0];
      if ([...varsOf(r)].some((n) => !Object.hasOwn(ctx.known, n))) return;
      const v = value(r, ctx.known, ctx.deg);
      if (Number.isFinite(v)) last = { x: l.v, v, w: value(r, ctx.written, ctx.deg), dim: ctx.dims[l.v] };
    };
    const units = (line) => {
      if (ctx.mode !== "physics") return null;
      try {
        for (const e of line.eqs) {
          const b = dimOf(e.r, ctx), a = isolated(e) ? ctx.dims[e.l.v] : dimOf(e.l, ctx);
          if (a && b && !sameDim(a, b)) {
            return { status: "wrong", text: "The two sides have different units.", hint: numbersOf(e.r).some((n) => n.unit) ? `Which unit does ${isolated(e) ? e.l.v : "the left side"} have? Work it out from the units of the given values.` : "Check the formula: put only the units in, and see what comes out." };
          }
          if (isolated(e) && b && !ctx.dims[e.l.v]) ctx.dims[e.l.v] = b;
        }
      } catch (err) {
        if (!(err instanceof UnitClash)) throw err;
        return { status: "wrong", text: "This line adds or subtracts things that have different units.", hint: "You can add metres to metres, but not metres to seconds. Check the formula." };
      }
      return null;
    };

    const step = (line, no) => {
      const clash = units(line);
      if (!clash) return judge(line, no);
      // A bare number can stand for a value with a unit ("E = 9 * h"). Then the numbers decide, not the units.
      const bare = numbersOf(...trees(line)).some((n) => !n.unit && !n.exact && !n.degree);
      if (!bare || !prev || numbersOf(...trees(line)).some((n) => n.unit)) return clash;
      const res = judge(line, no);
      return ["ok", "rounded", "careful"].includes(res.status) ? res : clash;
    };
    const judge = (line, no) => {
      const known = (n) => Object.hasOwn(ctx.known, n);
      const open = (l) => [...varsOf(...trees(l))].filter((n) => !known(n));
      if (!prev) return begin(line, no, "Your starting line. I take it as it is, so check it against the question.");
      const now = open(line), before = new Set([...open(prev), ...open(start)]);
      const fresh = now.filter((n) => !before.has(n));
      if (fresh.length) return begin(line, no, `${fresh.join(" and ")} is new here, so I start again from this line. Check it against the question.`);

      const shared = now.filter((n) => open(prev).includes(n));
      const x = line.solved && line.eqs.length && now.includes(line.eqs[0].l.v) ? line.eqs[0].l.v : shared[0] || [...before][0];
      if (!x) {
        const good = line.eqs.some((e) => near(value(e.l, ctx.known, ctx.deg), value(e.r, ctx.known, ctx.deg), Math.max(1e-6, rounding(line, []))));
        return good ? { status: "ok", text: "Both sides are equal." } : { status: "wrong", text: "The two sides are not equal." };
      }
      const others = [...before].filter((n) => n !== x);
      if (others.length && line.eqs.length && now.length < before.size && now.length === 1 && numbersOf(...trees(line)).length) {
        const gone = others.filter((n) => !now.includes(n));
        const r = compare(prev, start, line, x, others, ctx.known, ctx, 0);
        if (r.lost || r.added !== null) return { status: "unread", text: `I don't know ${gone.join(" and ")}. Put ${gone.length > 1 ? "their values" : "its value"} under "Given" and I can check this line.` };
      }
      if ([...prev.eqs, ...start.eqs, ...line.eqs].some((e) => [e.l, e.r].some((t) => { let hit = false; walk(t, (n) => { if (n.op === "fn" && /^(sin|cos|tan)$/.test(n.f) && varsOf(n.a).has(x)) hit = true; }); return hit; }))) {
        return { status: "unread", text: `I can't check an equation with ${x} inside sin, cos or tan yet.` };
      }

      const hasUnits = numbersOf(...trees(line)).some((n) => n.unit);
      const seenNumbers = [...numbersOf(...trees(prev)), ...ctx.givenTokens];
      const tol = Math.max(rounding(line, seenNumbers), ctx.mode === "physics" ? wholeRounding(line) : 0);
      let r = compare(prev, start, line, x, others, ctx.known, ctx, tol), plain = false;
      const good = (q) => !q.lost && q.added === null;
      if (!good(r) && ctx.mode === "physics" && !hasUnits && ctx.differs) {
        const w = compare(start, start, line, x, others, ctx.written, ctx, tol);
        if (good(w)) { r = w; plain = true; }
      }
      const soft = ctx.mode === "physics" || others.length > 0;
      const from = `line ${prev.no}`;
      if (r.lost || (r.added !== null && line.solved) || (r.added !== null && !soft && r.lost)) {
        if (soft && r.lostNegative && r.lostSome && r.added === null) {
          prev = line; note(line);
          return { status: "careful", text: "Right, if you only want the positive answer." };
        }
        if (r.fromAll) return { status: "wrong", text: `Every ${x} fits ${from}, but not every ${x} fits this one.` };
        if (r.lostSome && r.added === null) return { status: "wrong", text: `A solution of ${from} is missing here.`, hint: "Did you take a square root without ±, or divide by something that can be 0?" };
        const conv = ctx.differs && hasUnits ? `Check the units: ${ctx.differs}.` : "";
        const hint = conv || (others.length ? "" : equationHint(prev, line, x, ctx.known, ctx.deg));
        const extra = others.length ? " If this is a second equation, I can only check one equation at a time." : "";
        const v = r.added;
        if (typeof v === "number" && !others.length && prev.eqs.length === 1 && !hasUnits) {
          const e = { ...ctx.known, [x]: v }, a = value(prev.eqs[0].l, e, ctx.deg), b = value(prev.eqs[0].r, e, ctx.deg);
          const test = Number.isFinite(a) && Number.isFinite(b) && !(isolated(prev.eqs[0])) ? ` Put it in ${from}: the left side is ${show(a)}, the right side is ${show(b)}.` : "";
          return { status: "wrong", text: `This line does not follow from ${from}. It says ${x} can be ${show(v)}.${test}`, hint };
        }
        return { status: "wrong", text: `This line does not follow from ${from}.${extra}`, hint };
      }
      if (r.stray !== undefined && ctx.differs && hasUnits) return { status: "wrong", text: `This does not fit your starting line (line ${startNo}).`, hint: `Check the units: ${ctx.differs}.` };
      if (r.stray !== undefined) return { status: "wrong", text: `${x} = ${show(r.stray)} does not fit your starting line (line ${startNo}).`, hint: "Squaring, or multiplying by something with the unknown in it, can add answers that are not real ones. Test each answer in the first line." };
      if (r.added !== null) { prev = line; return { status: "careful", text: "This step can add answers that do not fit the line before. Test your answers in the first line at the end." }; }
      if (plain) { prev = line; note(line); return { status: "careful", text: `You used the numbers as given, without converting: ${ctx.differs}. That only works if the units fit together.` }; }
      prev = line; note(line);
      const bare = ctx.mode === "physics" && line.solved && !hasUnits && ctx.givenUnits && line.eqs.every((e) => e.r.op === "num") && !(ctx.dims[x] && sameDim(ctx.dims[x], NONE));
      if (bare) return { status: "careful", text: "The number is right. Add its unit." };
      return r.exact ? { status: "ok", text: `Follows from the line before.` } : { status: "rounded", text: "Right, after rounding." };
    };

    return run(lines, (raw, no) => {
      ctx.unknowns = start ? varsOf(...trees(start)) : null;
      ctx.left = prev?.eqs[0]?.l || null;
      const attempt = (units) => {
        const saved = [prev, start, last, startNo, { ...ctx.known }, { ...ctx.written }, { ...ctx.dims }];
        const line = readLine(raw, { ...ctx, units });
        // "F = m*a = 2*3 = 6 N" is read as F = m*a, then F = 2*3, then F = 6 N
        const chain = line.eqs.length === 1 && line.eqs[0].chain?.length > 1 ? line.eqs[0].chain : null;
        const parts = chain ? chain.map((r, i) => ({ ...line, eqs: [{ l: line.eqs[0].l, r }], solved: isolated({ l: line.eqs[0].l, r }), approx: line.approx && i > 0 })) : [line];
        let res = null, opened = false;
        for (const p of parts) {
          p.no = no;
          const one = step(p, no);
          if (one.status === "start") opened = true;
          if (one.status === "wrong" || one.status === "unread") {
            if (res) one.text = one.text.replace("This line does not follow from line " + no, "The parts of this line are not equal");
            res = one; break;
          }
          if (!res || one.status !== "ok") res = one;
        }
        if (opened && parts.length > 1 && res.status === "ok") res = { status: "start", text: "Your starting line. Its parts are equal." };
        return { res, undo: () => { [prev, start, last, startNo] = saved; Object.assign(ctx, { known: saved[4], written: saved[5], dims: saved[6] }); } };
      };
      const a = attempt(true);
      if (ctx.mode === "physics" && a.res.status === "wrong" && /\d\s+[a-zA-Z]/.test(raw)) { // "2 m a" can mean 2 times m times a
        a.undo();
        let b = null;
        try { b = attempt(false); } catch (e) { if (!(e instanceof ReadError)) throw e; }
        if (b && ["ok", "rounded", "careful"].includes(b.res.status)) return b.res;
        if (b) b.undo();
      }
      return a.res;
    });
  }

  // Goes through the lines and stops at the first wrong one.
  function run(lines, check) {
    const out = [];
    let wrong = null;
    lines.forEach((raw, i) => {
      const no = i + 1, s = raw.trim();
      if (!s) return out.push({ no, status: "empty" });
      if (wrong) return out.push({ no, status: "later" });
      if (/^(#|\/\/)/.test(s) || (/[A-Za-z]{3,}\s+[A-Za-z]{2,}/.test(s) && !s.includes("=") && !/^no (real )?solution/i.test(s))) return out.push({ no, status: "note", text: "A note. I skip it." });
      let r;
      try { r = check(raw, no); } catch (e) {
        if (!(e instanceof ReadError)) throw e;
        r = { status: "unread", text: e.message };
      }
      if (r.status !== "unread" && /\d\/\d+[A-Za-zα-ω]/.test(clean(s)) && !/\d\/\d+\s*(m|s|h|kg)\b/.test(s)) r.aside = `I read ${/\d+\/\d+[A-Za-zα-ω]/.exec(clean(s))[0]} as a fraction times the letter. Use brackets if you mean something else.`;
      if (r.status === "wrong") wrong = no;
      out.push({ no, ...r });
    });
    return { lines: out, wrong };
  }

  // [1, 0, -1, ...] is "m/s"
  function dimLabel(dim) {
    const names = ["m", "kg", "s", "A", "K", "mol"];
    const part = (sign) => names.map((n, i) => (dim[i] * sign > 0 ? n + (Math.abs(dim[i]) === 1 ? "" : "^" + Math.abs(dim[i])) : "")).filter(Boolean);
    const top = part(1).join("*") || "1", low = part(-1);
    return low.length ? `${top}/${low.length > 1 ? `(${low.join("*")})` : low[0]}` : top;
  }

  // "m = 2 kg", one per line or with commas between
  function readGiven(text, ctx) {
    const problems = [];
    const items = clean(text || "").split(/\n|;|,\s+/).map((s) => s.trim()).filter(Boolean);
    ctx.names = items.map((s) => s.split("=")[0].trim().replace("_", "")).filter((n) => /^[A-Za-zα-ωΔ][A-Za-z0-9]+$/.test(n)).sort((a, b) => b.length - a.length);
    const differ = [];
    for (const s of items) {
      try {
        const m = /^([A-Za-zα-ωΔ][A-Za-z0-9_]*)\s*[=≈]\s*(.+)$/.exec(s);
        if (!m) throw new ReadError(`write it like m = 2 kg`);
        const tree = parse(m[2], { units: true, names: ctx.names });
        if (varsOf(tree).size) throw new ReadError(`I don't know "${[...varsOf(tree)].join(", ")}". Is it a unit?`);
        const name = m[1].replace("_", ""), nums = numbersOf(tree), v = value(tree, {}, ctx.deg);
        if (!Number.isFinite(v)) throw new ReadError("this has no value");
        ctx.known[name] = v;
        const written = nums.length === 1 ? (tree.op === "neg" ? -nums[0].raw : nums[0].raw) : v;
        ctx.written[name] = written;
        const u = nums.find((n) => n.unit);
        if (u) { ctx.givenUnits = true; ctx.dims[name] = dimOf(tree, { ...ctx, givenNumbers: [] }) || u.unit.dim; if (!near(written, v, 1e-12)) differ.push(`${m[2].trim()} is ${Number(v.toPrecision(4))} ${dimLabel(ctx.dims[name])}`); }
        else ctx.dims[name] = nums.some((n) => n.degree) ? NONE : null;
        ctx.givenNumbers.push(v, written); ctx.givenTokens.push(...nums);
      } catch (e) {
        if (!(e instanceof ReadError || e instanceof UnitClash)) throw e;
        problems.push(`"${s}": ${e.message || "the units don't fit together"}`);
      }
    }
    ctx.differs = differ.join(", ");
    return problems;
  }

  function checkSolution({ mode = "solve", given = "", steps = "", degrees = true }) {
    const ctx = { mode, deg: degrees, known: {}, written: {}, dims: {}, givenNumbers: [], givenTokens: [], names: [], differs: "", givenUnits: false };
    const lines = steps.split("\n");
    const problems = mode === "physics" ? readGiven(given, ctx) : [];
    if (mode === "physics") {
      const names = lines.map((l) => /^\s*([A-Z][a-z]+|[A-Za-zα-ωΔ]_[A-Za-z0-9]+)\s*=/.exec(l)?.[1]?.replace("_", "")).filter((n) => n && n.length > 1 && !ctx.names.includes(n));
      ctx.names = [...ctx.names, ...names].sort((a, b) => b.length - a.length);
    }
    const src = mode === "physics" ? lines.map((l) => l.replace(/([A-Za-zα-ωΔ])_([A-Za-z0-9]+)/g, "$1$2")) : lines;
    if (mode === "physics") { // v0 and Fz written with _ anywhere are names too
      const found = [...steps.matchAll(/([A-Za-zα-ωΔ])_([A-Za-z0-9]+)/g)].map((m) => m[1] + m[2]);
      ctx.names = [...new Set([...ctx.names, ...found])].sort((a, b) => b.length - a.length);
    }
    const res = mode === "simplify" ? checkSimplify(src, ctx) : checkEquations(src, ctx);
    const checked = res.lines.filter((l) => ["ok", "rounded", "careful", "wrong"].includes(l.status)).length;
    const unread = res.lines.filter((l) => l.status === "unread").length;
    return { ...res, problems, checked, unread };
  }

  root.StepCheck = { checkSolution };
  if (typeof module !== "undefined") module.exports = root.StepCheck;
})(typeof self !== "undefined" ? self : globalThis);
