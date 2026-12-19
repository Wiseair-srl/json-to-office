/**
 * Office Math (`m:oMath`) → LaTeX.
 *
 * The IR keeps an equation as the LaTeX its author wrote, so an imported one
 * has to become LaTeX again. This covers the structures Word's equation
 * editor produces; anything else contributes its text, which keeps the
 * symbols even where the layout is lost.
 */

import { child, elements, isElement, textOf, type XmlElement } from './xml';

const SYMBOLS: Record<string, string> = {
  α: '\\alpha',
  β: '\\beta',
  γ: '\\gamma',
  δ: '\\delta',
  ε: '\\varepsilon',
  ϵ: '\\epsilon',
  ζ: '\\zeta',
  η: '\\eta',
  θ: '\\theta',
  ι: '\\iota',
  κ: '\\kappa',
  λ: '\\lambda',
  μ: '\\mu',
  ν: '\\nu',
  ξ: '\\xi',
  π: '\\pi',
  ρ: '\\rho',
  σ: '\\sigma',
  τ: '\\tau',
  υ: '\\upsilon',
  φ: '\\varphi',
  ϕ: '\\phi',
  χ: '\\chi',
  ψ: '\\psi',
  ω: '\\omega',
  Γ: '\\Gamma',
  Δ: '\\Delta',
  Θ: '\\Theta',
  Λ: '\\Lambda',
  Ξ: '\\Xi',
  Π: '\\Pi',
  Σ: '\\Sigma',
  Φ: '\\Phi',
  Ψ: '\\Psi',
  Ω: '\\Omega',
  '×': '\\times',
  '÷': '\\div',
  '±': '\\pm',
  '∓': '\\mp',
  '≤': '\\leq',
  '≥': '\\geq',
  '≠': '\\neq',
  '≈': '\\approx',
  '≡': '\\equiv',
  '∞': '\\infty',
  '∂': '\\partial',
  '∇': '\\nabla',
  '∈': '\\in',
  '∉': '\\notin',
  '⊂': '\\subset',
  '⊆': '\\subseteq',
  '∪': '\\cup',
  '∩': '\\cap',
  '→': '\\rightarrow',
  '←': '\\leftarrow',
  '⇒': '\\Rightarrow',
  '⇔': '\\Leftrightarrow',
  '∀': '\\forall',
  '∃': '\\exists',
  '⋅': '\\cdot',
  '·': '\\cdot',
  '∝': '\\propto',
  '∼': '\\sim',
  '…': '\\ldots',
  '⋯': '\\cdots',
  '√': '\\surd',
  '−': '-',
  '∗': '*',
};

const NARY: Record<string, string> = {
  '∑': '\\sum',
  '∏': '\\prod',
  '∫': '\\int',
  '∬': '\\iint',
  '∭': '\\iiint',
  '∮': '\\oint',
  '⋃': '\\bigcup',
  '⋂': '\\bigcap',
  '∐': '\\coprod',
};

const ACCENTS: Record<string, string> = {
  '\u0302': '\\hat',
  '\u0303': '\\tilde',
  '\u0304': '\\bar',
  '\u0305': '\\bar',
  '\u0307': '\\dot',
  '\u0308': '\\ddot',
  '\u20D7': '\\vec',
  '\u030C': '\\check',
  '\u0306': '\\breve',
  '^': '\\hat',
  '~': '\\tilde',
  '¯': '\\bar',
};

const FUNCTIONS = new Set([
  'sin',
  'cos',
  'tan',
  'cot',
  'sec',
  'csc',
  'sinh',
  'cosh',
  'tanh',
  'log',
  'ln',
  'exp',
  'lim',
  'max',
  'min',
  'det',
  'gcd',
  'arcsin',
  'arccos',
  'arctan',
]);

function escapeText(text: string): string {
  let out = '';
  for (const char of text) {
    if (SYMBOLS[char]) out += `${SYMBOLS[char]} `;
    else if ('#$%&_{}'.includes(char)) out += `\\${char}`;
    else out += char;
  }
  return out;
}

/**
 * A space inside `\\text{…}`, out of reach of the cleanup of generated
 * separators. U+0000 cannot occur in XML text, so it never collides.
 */
const KEPT_SPACE = '\u0000';

/** Literal text for `\\text{…}`, its special characters escaped, not dropped. */
function escapeNormalText(text: string): string {
  let out = '';
  for (const char of text) {
    if (char === '\\') out += '\\textbackslash{}';
    // Kept from the final space cleanup: literal text keeps its spacing.
    else if (char === ' ') out += KEPT_SPACE;
    else if ('#$%&_{}'.includes(char)) out += `\\${char}`;
    else out += char;
  }
  return out;
}

function delimiter(char: string): string {
  if (char === '{' || char === '}') return `\\${char}`;
  if (char === '|') return '|';
  if (char === '‖') return '\\|';
  if (char === '⌊') return '\\lfloor';
  if (char === '⌋') return '\\rfloor';
  if (char === '⌈') return '\\lceil';
  if (char === '⌉') return '\\rceil';
  if (char === '⟨') return '\\langle';
  if (char === '⟩') return '\\rangle';
  return char;
}

function property(
  element: XmlElement,
  properties: string,
  name: string
): string | undefined {
  return child(child(element, properties), name)?.attrs['m:val'];
}

function group(element: XmlElement | undefined): string {
  return `{${element ? convertChildren(element) : ''}}`;
}

function convert(element: XmlElement): string {
  switch (element.name) {
    case 'm:r': {
      const text = elements(element, 'm:t').map(textOf).join('');
      const normal = child(child(element, 'm:rPr'), 'm:nor');
      // `m:nor` is on/off: present with no value is on, `m:val="0"` is off.
      const off = ['0', 'off', 'false'].includes(normal?.attrs['m:val'] ?? '');
      if (normal && !off) return `\\text{${escapeNormalText(text)}}`;
      const trimmed = text.trim();
      if (FUNCTIONS.has(trimmed)) return `\\${trimmed} `;
      return escapeText(text);
    }
    case 'm:f': {
      const type = property(element, 'm:fPr', 'm:type');
      const num = group(child(element, 'm:num'));
      const den = group(child(element, 'm:den'));
      if (type === 'lin') return `${num}/${den}`;
      if (type === 'noBar') return `\\binom${num}${den}`;
      return `\\frac${num}${den}`;
    }
    case 'm:sSup':
      return `${group(child(element, 'm:e'))}^${group(child(element, 'm:sup'))}`;
    case 'm:sSub':
      return `${group(child(element, 'm:e'))}_${group(child(element, 'm:sub'))}`;
    case 'm:sSubSup':
      return `${group(child(element, 'm:e'))}_${group(child(element, 'm:sub'))}^${group(child(element, 'm:sup'))}`;
    case 'm:sPre':
      return `{}_${group(child(element, 'm:sub'))}^${group(child(element, 'm:sup'))}${group(child(element, 'm:e'))}`;
    case 'm:rad': {
      const hidden = ['1', 'on', 'true'].includes(
        property(element, 'm:radPr', 'm:degHide') ?? ''
      );
      const degree = child(element, 'm:deg');
      const inner = degree ? convertChildren(degree).trim() : '';
      return hidden || !inner
        ? `\\sqrt${group(child(element, 'm:e'))}`
        : `\\sqrt[${inner}]${group(child(element, 'm:e'))}`;
    }
    case 'm:d': {
      const open = property(element, 'm:dPr', 'm:begChr') ?? '(';
      const close = property(element, 'm:dPr', 'm:endChr') ?? ')';
      const separator = property(element, 'm:dPr', 'm:sepChr') ?? '|';
      const parts = elements(element, 'm:e').map(convertChildren);
      const left = open ? `\\left${delimiter(open)}` : '\\left.';
      const right = close ? `\\right${delimiter(close)}` : '\\right.';
      return `${left}${parts.join(` ${delimiter(separator)} `)}${right}`;
    }
    case 'm:nary': {
      const char = property(element, 'm:naryPr', 'm:chr') ?? '∫';
      const operator = NARY[char] ?? escapeText(char);
      const sub = child(element, 'm:sub');
      const sup = child(element, 'm:sup');
      const lowerText = sub ? convertChildren(sub) : '';
      const upperText = sup ? convertChildren(sup) : '';
      const lower = lowerText.trim() ? `_{${lowerText}}` : '';
      const upper = upperText.trim() ? `^{${upperText}}` : '';
      return `${operator}${lower}${upper}${group(child(element, 'm:e'))}`;
    }
    case 'm:func':
      return `${convertChildren(child(element, 'm:fName') ?? element)}${group(child(element, 'm:e'))}`;
    case 'm:limLow':
      return `${group(child(element, 'm:e'))}_${group(child(element, 'm:lim'))}`;
    case 'm:limUpp':
      return `${group(child(element, 'm:e'))}^${group(child(element, 'm:lim'))}`;
    case 'm:acc': {
      const char = property(element, 'm:accPr', 'm:chr') ?? '\u0302';
      return `${ACCENTS[char] ?? '\\hat'}${group(child(element, 'm:e'))}`;
    }
    case 'm:bar': {
      const position = property(element, 'm:barPr', 'm:pos');
      return `${position === 'bot' ? '\\underline' : '\\overline'}${group(child(element, 'm:e'))}`;
    }
    case 'm:groupChr': {
      const position = property(element, 'm:groupChrPr', 'm:pos');
      return `${position === 'top' ? '\\overbrace' : '\\underbrace'}${group(child(element, 'm:e'))}`;
    }
    case 'm:m': {
      const rows = elements(element, 'm:mr').map((row) =>
        elements(row, 'm:e').map(convertChildren).join(' & ')
      );
      return `\\begin{matrix}${rows.join(' \\\\ ')}\\end{matrix}`;
    }
    case 'm:eqArr':
      return `\\begin{aligned}${elements(element, 'm:e')
        .map(convertChildren)
        .join(' \\\\ ')}\\end{aligned}`;
    case 'm:box':
    case 'm:borderBox':
    case 'm:phant':
      return convertChildren(child(element, 'm:e') ?? element);
    default:
      // A properties element says nothing; anything else gives its content.
      if (/Pr$/.test(element.name) || element.name === 'm:ctrlPr') return '';
      return convertChildren(element);
  }
}

function convertChildren(parent: XmlElement): string {
  let out = '';
  for (const node of parent.children) {
    if (isElement(node)) out += convert(node);
  }
  return out;
}

/** The LaTeX for one `m:oMath`. */
export function ommlToLatex(math: XmlElement): string {
  return (
    convertChildren(math)
      .replace(/ {2,}/g, ' ')
      .replaceAll(KEPT_SPACE, ' ')
      // `{{` and `}}` read as a template slot in authoring JSON; a space
      // between the braces means the same to LaTeX.
      .replace(/\{(?=\{)/g, '{ ')
      .replace(/\}(?=\})/g, '} ')
  );
}
