const test = require("node:test");
const assert = require("node:assert");
const { checkSolution } = require("../public/engine.js");

// Each case: name, mode, lines, number of the first wrong line (null: none), and optionally the statuses, the given values, a word that must be in the message.
const S = "solve", X = "simplify", F = "physics";
const cases = [
  ["linear, right", S, "3(x + 2) = 18\n3x + 6 = 18\n3x = 12\nx = 4", null, "start ok ok ok"],
  ["bracket not multiplied out", S, "3(x + 2) = 18\n3x + 2 = 18\n3x = 16", 2, "start wrong later", null, /bracket/],
  ["sign when moving a number", S, "2x + 5 = 13\n2x = 18\nx = 9", 2, null, null, /sign/],
  ["sign when moving x", S, "3x = x + 6\n4x = 6", 2, null, null, /sign/],
  ["divided one side only", S, "2x = 8\nx = 8", 2, null, null, /divided by 2/],
  ["quadratic by factors", S, "x^2 - 5x + 6 = 0\n(x - 2)(x - 3) = 0\nx - 2 = 0 or x - 3 = 0\nx = 2 or x = 3", null],
  ["quadratic, wrong factors", S, "x² - 5x + 6 = 0\n(x - 1)(x - 6) = 0\nx = 1 or x = 6", 2],
  ["lost root", S, "x^2 = 9\nx = 3", 2, null, null, /missing/],
  ["both roots", S, "x^2 = 9\nx = ±3", null],
  ["divided by x", S, "x^2 = 3x\nx = 3", 2, null, null, /missing/],
  ["double root", S, "x^2 - 6x + 9 = 0\n(x-3)^2 = 0\nx = 3", null],
  ["formula with ±", S, "x^2 - 4x + 1 = 0\nx = (4 ± sqrt(16 - 4))/2\nx = 2 ± sqrt(3)\nx ≈ 3.73 or x ≈ 0.27", null, "start ok ok rounded"],
  ["x1 and x2", S, "x^2 - 5x + 6 = 0\nx1 = 2, x2 = 3", null],
  ["list after or", S, "x^2 - 5x + 6 = 0\nx = 2 or 3", null],
  ["squaring adds a root", S, "sqrt(x) = x - 2\nx = (x - 2)^2\nx^2 - 5x + 4 = 0\nx = 1 or x = 4", 4, "start careful ok wrong", null, /starting line/],
  ["squaring, root dropped", S, "sqrt(x) = x - 2\nx = (x - 2)^2\nx^2 - 5x + 4 = 0\nx = 4", null],
  ["fraction equation", S, "6/x = 2\n6 = 2x\nx = 3", null],
  ["fraction with a hole", S, "(x^2 - 4)/(x - 2) = 0\nx + 2 = 0\nx = -2", null],
  ["no solution", S, "x^2 + 4 = 0\nx^2 = -4\nno solution", null],
  ["no solution, wrongly", S, "x^2 - 4 = 0\nno solution", 2],
  ["rounded", S, "3x = 10\nx = 3.33", null, "start rounded"],
  ["rounded wrongly", S, "3x = 10\nx = 3.34", 2],
  ["decimal comma", S, "2x = 5\nx = 2,5", null, "start ok"],
  ["exponential", S, "2^x = 8\nx = 3", null],
  ["logarithm", S, "e^x = 5\nx = ln(5)\nx ≈ 1.61", null],
  ["formula turned round", S, "F = m*a\na = F/m", null],
  ["formula turned round wrongly", S, "F = ma\na = F*m", 2],
  ["v^2 = 2gh", S, "v^2 = 2*g*h\nv = sqrt(2*g*h)", null, "start careful"],
  ["note lines are skipped", S, "2x = 8\ndivide both sides\nx = 4", null, "start note ok"],
  ["inequality is not judged", S, "2x > 8\nx > 4", null, "unread unread"],
  ["trig unknown is not judged", S, "sin(x) = 0.5\nx = 30", null, "start unread"],
  ["power typed as x2", S, "x2 = 9\nx = 3", null, null, null, /x\^2/],
  ["error later on", S, "5x - 3 = 2x + 9\n5x = 2x + 12\n3x = 12\nx = 3", 4],
  ["arrows", S, "2x + 1 = 7\n=> 2x = 6\n=> x = 3", null],
  ["constant line", S, "x + 1 = x + 2\n1 = 2\nno solution", null],
  ["big numbers", S, "x/3000000 = 25\nx = 75000000", null],

  ["expand, right", X, "(x + 3)^2\n= x^2 + 6x + 9", null, "start ok"],
  ["expand, middle term gone", X, "(x + 3)^2 = x^2 + 9", 1, null, null, /x terms/],
  ["chain", X, "2(x + 3) - x\n= 2x + 6 - x\n= x + 6", null],
  ["minus before a bracket", X, "5 - (x - 2)\n5 - x - 2\n3 - x", 2, null, null, /plain numbers/],
  ["fractions", X, "1/2 + 1/3\n3/6 + 2/6\n5/6", null],
  ["fractions added top and bottom", X, "1/2 + 1/3\n2/5", 2],
  ["cancel", X, "(x^2 - 9)/(x - 3)\n(x - 3)(x + 3)/(x - 3)\nx + 3", null],
  ["two letters", X, "(a + b)(a - b)\na^2 - b^2", null],
  ["two letters, wrong", X, "(a + b)^2\na^2 + b^2", 2],
  ["trig identity", X, "sin(x)^2 + cos(x)^2\n1", null],
  ["sin^2 x", X, "sin^2(x) + cos^2(x)\n1", null],
  ["roots", X, "sqrt(50)\nsqrt(25)*sqrt(2)\n5√2\n7.07", null, "start ok ok rounded"],
  ["order of work", X, "2 + 3*4\n5*4\n20", 2],

  ["force", F, "F = m*a\nF = 2*3\nF = 6 N", null, "start ok ok", "m = 2 kg\na = 3 m/s^2"],
  ["force in one line", F, "F = m*a = 2 kg * 3 m/s^2 = 6 N", null, null, "m = 2 kg, a = 3 m/s²"],
  ["force, slip", F, "F = m*a\nF = 2*3\nF = 5 N", 3, null, "m = 2 kg\na = 3 m/s^2"],
  ["force, wrong unit", F, "F = m*a\nF = 6 J", 2, null, "m = 2 kg\na = 3 m/s^2", /units/],
  ["force, no unit", F, "F = m*a\nF = 6", null, "start careful", "m = 2 kg\na = 3 m/s^2", /unit/],
  ["wrong formula by units", F, "v = 5 m/s\nv = s*t", 2, null, "s = 10 m\nt = 2 s", /units/],
  ["km/h converted", F, "s = v*t\ns = 20*10\ns = 200 m", null, null, "v = 72 km/h\nt = 10 s"],
  ["km/h not converted", F, "s = v*t\ns = 72*10\ns = 720 m", 3, "start careful wrong", "v = 72 km/h\nt = 10 s", /Check the units: 72 km\/h is 20 m\/s/],
  ["km and hours are fine", F, "s = v*t\ns = 72*2\ns = 144 km", null, null, "v = 72 km/h\nt = 2 h"],
  ["energy to speed", F, "m*g*h = 1/2*m*v^2\nv^2 = 2*g*h\nv = sqrt(2*g*h)\nv = sqrt(2*9.81*5)\nv = 9.9 m/s", null, null, "m = 3 kg\ng = 9.81 m/s^2\nh = 5 m"],
  ["two parts", F, "v = g*t\nv = 19.62 m/s\nEk = 1/2*m*v^2\nEk = 385 J", null, null, "g = 9.81 m/s^2\nt = 2 s\nm = 2 kg"],
  ["two parts, square forgotten", F, "v = g*t\nv = 19.62 m/s\nEk = 1/2*m*v^2\nEk = 19.62 J", 4, null, "g = 9.81 m/s^2\nt = 2 s\nm = 2 kg"],
  ["missing value is asked for", F, "F = m*a\nF = 6 N", null, "start unread", "a = 3 m/s^2", /don't know m/],
  ["2 m a with spaces", F, "F = 2 m a\nF = 12 N", null, null, "m = 2 kg\na = 3 m/s^2"],
  ["ohm", F, "U = R*I\nI = U/R\nI = 12/4\nI = 3 A", null, null, "U = 12 V\nR = 4 ohm"],
  ["ohm upside down", F, "U = R*I\nI = R/U", 2, null, "U = 12 V\nR = 4 ohm"],
  ["subscripts", F, "v = v_0 + a*t\nv = 5 + 2*3\nv = 11 m/s", null, null, "v_0 = 5 m/s\na = 2 m/s^2\nt = 3 s"],
  ["slope angle", F, "F = m*g*sin(b)\nF = 2*9.81*sin(30)\nF = 9.81 N", null, null, "m = 2 kg\ng = 9.81 m/s^2\nb = 30°"],
  ["1/2 m v^2 with spaces", F, "E = 1/2 m v^2\nE = 1/2*2*3^2\nE = 9 J", null, null, "m = 2 kg\nv = 3 m/s"],
  ["product of values worked out", F, "E = m*g*h\nE = 20*h\nE = 100 J", null, null, "m = 2 kg\ng = 10 m/s^2\nh = 5 m"],
  ["part worked out first", F, "v = v_0 + a*t\nv = v_0 + 6\nv = 11 m/s", null, null, "v_0 = 5 m/s\na = 2 m/s^2\nt = 3 s"],
  ["rounded to a whole number, wrongly", F, "F = m*g\nF = 19 N", 2, null, "m = 2 kg\ng = 9.81 m/s^2"],
  ["adding metres and seconds", F, "x = s + t", 1, null, "s = 5 m\nt = 2 s", /different units/],
  ["heat, unit with a bracket", F, "Q = m*c*T\nQ = 2*4200*10\nQ = 84 kJ", null, null, "m = 2 kg\nc = 4200 J/(kg*K)\nT = 10 K"],
  ["root worked out wrongly", F, "t = sqrt(2*s/g)\nt = sqrt(2*20/10)\nt = 4 s", 3, null, "s = 20 m\ng = 10 m/s^2", /right side again/],
  ["bars", S, "|x| = 3\nx = ±3", null, "start ok"],
  ["density", F, "ρ = m/V\nm = ρ*V\nm = 1000*0.002\nm = 2 kg", null, null, "ρ = 1000 kg/m^3\nV = 2 l"],
];

for (const [name, mode, steps, wrong, statuses, given, says] of cases) {
  test(`${mode}: ${name}`, () => {
    const r = checkSolution({ mode, steps, given: given || "" });
    const dump = JSON.stringify(r, null, 1);
    assert.deepEqual(r.problems, [], dump);
    assert.equal(r.wrong, wrong, dump);
    if (statuses) assert.equal(r.lines.map((l) => l.status).join(" "), statuses, dump);
    else if (!says) assert.ok(!r.lines.some((l) => l.status === "unread"), dump);
    if (says) assert.match(r.lines.map((l) => `${l.text || ""} ${l.hint || ""}`).join(" "), says, dump);
  });
}

test("a given value it can't read is named", () => {
  assert.equal(checkSolution({ mode: F, given: "m = 2 bananas", steps: "F = m*3" }).problems.length, 1);
});

test("any typing gives an answer, never a crash", () => {
  const bits = ["x", "=", "2", "(", ")", "+", "-", "/", "^", " ", "or", "sqrt", "±", ",", ".", "\n", "m", "kg", "°", "0", "≈", "sin", "_", "e"];
  let seed = 7;
  const next = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 1500; i++) {
    const text = Array.from({ length: 1 + next(14) }, () => bits[next(bits.length)]).join("");
    checkSolution({ mode: [S, X, F][i % 3], given: "m = 2 kg", steps: text });
  }
});
