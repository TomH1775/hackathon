import {create, all} from 'mathjs'

// Checks answers by computing them. Expressions come from a model, so only plain
// arithmetic, algebra and a short list of functions are evaluated; anything else
// returns null ("can't tell") instead of running.
const math = create(all, {})

const FUNCS = new Set(['sqrt', 'cbrt', 'nthRoot', 'abs', 'log', 'log10', 'log2', 'exp', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'factorial', 'combinations', 'permutations', 'round', 'floor', 'ceil'])
const CONSTS = new Set(['pi', 'e', 'i'])
const OPS = new Set(['+', '-', '*', '/', '^', '!'])
const EPS = 1e-6

const SUPER = {'⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-'}

function tidy(s) {
  return String(s).trim()
    .replace(/[−–]/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/π/g, 'pi')
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, m => '^(' + [...m].map(c => SUPER[c]).join('') + ')')
    .replace(/√\s*(\d+(?:\.\d+)?|[a-z]\b|(?=\())/gi, (_, a) => a ? `sqrt(${a})` : 'sqrt')
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/\bln\s*\(/g, 'log(')
    .replace(/\b([a-z])\s*\(/gi, '$1*(') // x(x+1) is a product, not a call
}

// Parses to a compiled expression and its variables, or null if it isn't allowed.
function compile(src) {
  const s = tidy(src)
  if (!s || s.length > 200) return null
  let node
  try { node = math.parse(s) } catch { return null }
  const vars = new Set()
  let ok = true
  const counting = /combinations|permutations|factorial|!/.test(s)
  node.traverse((n, path) => {
    if (n.isConstantNode) { if (typeof n.value !== 'number' || (counting && n.value > 170)) ok = false }
    else if (n.isOperatorNode) { if (!OPS.has(n.op)) ok = false }
    else if (n.isFunctionNode) { if (!n.fn.isSymbolNode || !FUNCS.has(n.fn.name)) ok = false }
    else if (n.isSymbolNode) {
      if (path === 'fn') return
      if (CONSTS.has(n.name)) return
      if (/^[a-z]$/i.test(n.name)) vars.add(n.name); else ok = false
    } else if (!n.isParenthesisNode) ok = false
  })
  return ok ? {code: node.compile(), vars: [...vars]} : null
}

// Number or Complex, or null.
function run(c, scope = {}) {
  try {
    const v = c.code.evaluate({...scope})
    if (typeof v === 'number') return Number.isFinite(v) ? v : null
    if (math.isComplex(v)) return Number.isFinite(v.re) && Number.isFinite(v.im) ? (Math.abs(v.im) < 1e-12 ? v.re : v) : null
  } catch {}
  return null
}

const mag = v => typeof v === 'number' ? Math.abs(v) : math.abs(v)
export const near = (a, b, eps = EPS) => mag(math.subtract(a, b)) <= eps * Math.max(1, mag(a), mag(b))

// Half a unit in the last place of a plain decimal such as "0.67", else 0.
const slack = src => { const d = String(src).trim().match(/^(?:[a-z]\s*=\s*)?[-−]?\d*\.(\d+)$/i)?.[1].length; return d ? 0.5 * 10 ** -d + 1e-9 : 0 }

// Equal, or equal once rounded to the decimals the answer shows.
export function matches(want, answer) {
  const got = valueOf(answer)
  if (want == null || got == null) return null
  return near(want, got) || (typeof want === 'number' && typeof got === 'number' && Math.abs(want - got) <= slack(answer))
}

// Value of an expression without variables ("3/4", "2sqrt(5)", "x = 7" -> 7), or null.
export function valueOf(src) {
  if (src == null) return null
  const c = compile(String(src).replace(/^\s*[a-z]\s*=\s*(?!=)/i, ''))
  return c && !c.vars.length ? run(c) : null
}

// "2, -3", "x = 2 or x = -3", "{2, -3}", "±3" -> values, or null if any part isn't a number.
const splitValues = src => String(src).replace(/[{}]/g, '').replace(/(\d),(?=\d{3}\b)/g, '$1').split(/\s*(?:,|;|\bor\b|\band\b)\s*/i).filter(Boolean)
    .flatMap(p => p.includes('±') ? [p.replace('±', '+'), p.replace('±', '-')] : [p])
export function valuesOf(src) {
  if (src == null) return null
  const parts = splitValues(src)
  const vals = parts.map(valueOf)
  return vals.length && vals.every(v => v != null) ? vals : null
}

function satisfies(equation, variable, values, pads) {
  const sides = String(equation).split('=')
  if (sides.length !== 2) return null
  const l = compile(sides[0]), r = compile(sides[1])
  if (!l || !r || [...l.vars, ...r.vars].some(v => v !== variable) || !(l.vars.length + r.vars.length)) return null
  return values.every((x, i) => {
    const a = run(l, {[variable]: x}), b = run(r, {[variable]: x})
    const pad = pads[i]
    if (pad) { // rounded root: the sides must cross within the rounding
      const gap = v => { const p = run(l, {[variable]: v}), q = run(r, {[variable]: v}); return typeof p === 'number' && typeof q === 'number' ? p - q : NaN }
      if (gap(x - pad) * gap(x + pad) <= 0) return true
    }
    if (a == null || b == null) return false
    // A real root that makes a side non-real is extraneous for a high-school class.
    if (typeof x === 'number' && (typeof a !== 'number' || typeof b !== 'number')) return false
    return near(a, b)
  })
}

const POINTS = [0.7, 1.3, 2.1, 3.7, 5.2, -1.4, -2.6]
export function equivalent(a, b) {
  const x = compile(a ?? ''), y = compile(b ?? '')
  if (!x || !y) return null
  const vars = [...new Set([...x.vars, ...y.vars])]
  let compared = 0
  for (const [i] of POINTS.entries()) {
    const scope = Object.fromEntries(vars.map((v, j) => [v, POINTS[(i + 3 * j) % POINTS.length]]))
    const p = run(x, scope), q = run(y, scope)
    // Undefined or non-real points (a negative under a root) say nothing about the domain students use.
    if (typeof p !== 'number' || typeof q !== 'number') continue
    if (!near(p, q)) return false
    compared++
  }
  return compared >= (vars.length ? 3 : 1) ? true : null
}

const distinct = vs => vs.filter((v, i) => vs.findIndex(w => near(v, w)) === i)

// Does `answer` fit `spec` = {kind: evaluate|solve|equivalent, expression, variable?}?
// true: computed and matches. false: computed and wrong. null: can't be computed.
export function fits(spec, answer) {
  if (!spec?.expression || answer == null || answer === '') return null
  if (spec.kind === 'evaluate') {
    return matches(valueOf(spec.expression), answer)
  }
  if (spec.kind === 'solve') {
    const parts = splitValues(answer), vals = valuesOf(answer)
    return vals && satisfies(spec.expression, spec.variable || 'x', vals, parts.map(slack))
  }
  if (spec.kind === 'equivalent') return equivalent(spec.expression, answer)
  return null
}

// For multiple choice: the marked choice must fit and no other choice may fit as well.
// For "solve", another choice fits as well when it lists at least as many true solutions.
export function onlyChoiceFits(spec, choices, index) {
  const own = fits(spec, choices[index])
  if (own !== true) return own
  for (const [i, c] of choices.entries()) {
    if (i === index || fits(spec, c) !== true) continue
    if (spec.kind !== 'solve' || distinct(valuesOf(c)).length >= distinct(valuesOf(choices[index])).length) return false
  }
  return true
}

// Load and warm the parser at startup: Cloudflare doesn't bill that to a request's CPU time.
fits({kind: 'solve', expression: 'x^2 - 5x + 6 = 0'}, '2, 3')
fits({kind: 'equivalent', expression: '(x+2)(x-3)'}, 'x^2 - x - 6')
fits({kind: 'evaluate', expression: 'log(8, 2) + sqrt(4)/2 - abs(-1)'}, '3')

// Substitution alone can't prove that both roots were supplied. For simple
// quadratics, combine polynomial coefficients [constant, linear, quadratic].
// Unknown syntax falls back to the existing substitution check.
export function completeQuadratic(spec, answer) {
  const parts = tidy(spec.expression).split('=')
  if (parts.length !== 2 || parts.some(p => !compile(p))) return null
  function coeff(n) {
    if (n.isParenthesisNode) return coeff(n.content)
    if (n.isConstantNode) return [Number(n.value), 0, 0]
    if (n.isSymbolNode && n.name === (spec.variable || 'x')) return [0, 1, 0]
    if (!n.isOperatorNode) return null
    const a = coeff(n.args[0])
    if (!a) return null
    if (n.args.length === 1) return n.op === '-' ? a.map(x => -x) : null
    const b = coeff(n.args[1])
    if (!b) return null
    if (n.op === '+' || n.op === '-') return a.map((x,i) => x + (n.op === '+' ? b[i] : -b[i]))
    if (n.op === '^' && n.args[1].isConstantNode && b[0] === 2 && !a[2]) return [a[0]**2,2*a[0]*a[1],a[1]**2]
    if (n.op === '*' && !a[2] && !b[2]) return [a[0]*b[0], a[0]*b[1]+a[1]*b[0], a[1]*b[1]]
    if (n.op === '*' && !a[1] && !a[2]) return b.map(x => x*a[0])
    return null
  }
  const [l,r] = parts.map(src => coeff(math.parse(src)))
  if (!l || !r) return null
  const [c,b,a] = l.map((x,i) => x-r[i])
  if (!a || b*b-4*a*c <= 0) return null
  const vals = valuesOf(answer)
  if (!vals || vals.some(x => typeof x !== 'number')) return null
  // A pair of different approximations of the same root isn't a pair of roots.
  const axis = -b/(2*a)
  return vals.some(x => x < axis) && vals.some(x => x > axis)
}
