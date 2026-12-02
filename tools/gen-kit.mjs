// Sand Jam UI kit sprites (Stage D): glossy moulded-plastic buttons, wooden
// panels, ribbons, HUD pills, cards, badges, the booster dock, sunburst rays
// and the two scene backdrops. Authored as SVG at 2x and rasterised with
// resvg; 9-slice insets live in assets/game/sprites.ts (SLICES table).
// Material rules shared by every piece: 4 design-px (8 tex-px) outline in the
// piece's own hue darkened ~50%, vertical light->base gradient, a gloss band
// across the upper ~45%, a darker bottom lip, and a baked soft drop shadow.
import { Resvg } from '@resvg/resvg-js';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'assets', 'resources', 'sprites');
mkdirSync(OUT, { recursive: true });

function render(svg, path) {
    const png = new Resvg(svg, { background: 'rgba(0,0,0,0)', fitTo: { mode: 'original' } }).render();
    writeFileSync(path, png.asPng());
    console.log('wrote', path.split('/').pop());
}

function darken(hex, f) {
    const r = Math.round(parseInt(hex.slice(1, 3), 16) * (1 - f));
    const g = Math.round(parseInt(hex.slice(3, 5), 16) * (1 - f));
    const b = Math.round(parseInt(hex.slice(5, 7), 16) * (1 - f));
    return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}
function lighten(hex, f) {
    const r = Math.round(parseInt(hex.slice(1, 3), 16) + (255 - parseInt(hex.slice(1, 3), 16)) * f);
    const g = Math.round(parseInt(hex.slice(3, 5), 16) + (255 - parseInt(hex.slice(3, 5), 16)) * f);
    const b = Math.round(parseInt(hex.slice(5, 7), 16) + (255 - parseInt(hex.slice(5, 7), 16)) * f);
    return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

const WOOD_T = '#B98A5A', WOOD_B = '#8A5F36', WOOD_D = '#5F4020';
const PAPER = '#FFF7E6';

/* ------------------------------ shared material ----------------------------- */

/** Defs for a glossy piece: vertical gradient + gloss gradient + clip. */
function pieceDefs(id, top, base) {
    return `
    <linearGradient id="${id}v" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${base}"/>
    </linearGradient>
    <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.35"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
    <filter id="${id}sh" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="16"/>
    </filter>`;
}

/**
 * Rounded-rect game piece, 320x320 canvas, corner r tex px.
 * Returns SVG markup (no <svg> wrapper).
 */
function piece(id, top, base, opt = {}) {
    const {
        w = 240, h = 216, r = 72, cx = 160, cy = 146,
        outline = darken(base, 0.5), lipH = 20, glossH = 0.45,
        shadowY = 14,
    } = opt;
    const x = cx - w / 2, y = cy - h / 2;
    const dark = darken(base, 0.28);
    const gi = 12; // gloss inset (6 design px)
    return `
    <clipPath id="${id}clip"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/></clipPath>
    <rect x="${x}" y="${y + shadowY}" width="${w}" height="${h}" rx="${r}"
          fill="#3A2A1C" opacity="0.25" filter="url(#${id}sh)"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="url(#${id}v)"/>
    <g clip-path="url(#${id}clip)">
      <rect x="${x}" y="${y + h - lipH}" width="${w}" height="${lipH + 8}" fill="${dark}" opacity="0.85"/>
      <rect x="${x + gi}" y="${y + gi}" width="${w - gi * 2}" height="${h * glossH}" rx="${Math.max(10, r - gi)}" fill="url(#${id}g)"/>
    </g>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"
          fill="none" stroke="${outline}" stroke-width="8"/>`;
}

const svgOpen = (w, h, defs = '') =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>`;

/* --------------------------------- buttons ---------------------------------- */

const BTN = {
    orange: ['#FFB13D', '#FB8C00'],
    green: ['#7BD15F', '#43A047'],
    blue: ['#5DB6FF', '#1E88E5'],
    red: ['#FF7A6B', '#E53935'],
    grey: ['#CFC9C0', '#A8A29A'],
};

function buttonSvg(name) {
    const [top, base] = BTN[name];
    return svgOpen(320, 320, pieceDefs('b', top, base)) + piece('b', top, base) + '</svg>';
}

/** Round icon button: circle face with the same material. */
function roundBtnSvg(name) {
    const [top, base] = BTN[name];
    const dark = darken(base, 0.5);
    const defs = `
    <radialGradient id="rv" cx="0.5" cy="0.32" r="0.9">
      <stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${base}"/>
    </radialGradient>
    <linearGradient id="rg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.4"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
    <filter id="rsh" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="14"/></filter>
    <clipPath id="rclip"><circle cx="160" cy="152" r="120"/></clipPath>`;
    return svgOpen(320, 320, defs) + `
    <circle cx="160" cy="166" r="120" fill="#3A2A1C" opacity="0.25" filter="url(#rsh)"/>
    <circle cx="160" cy="152" r="120" fill="url(#rv)"/>
    <g clip-path="url(#rclip)">
      <ellipse cx="160" cy="92" rx="104" ry="62" fill="url(#rg)"/>
      <ellipse cx="160" cy="236" rx="118" ry="46" fill="${darken(base, 0.28)}" opacity="0.8"/>
      <ellipse cx="122" cy="88" rx="56" ry="28" fill="#FFFFFF" opacity="0.32"/>
    </g>
    <circle cx="160" cy="152" r="120" fill="none" stroke="${dark}" stroke-width="8"/>
  </svg>`;
}

/* ---------------------------------- panel ----------------------------------- */

function panelSvg() {
    const defs = `
    <linearGradient id="pw" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${lighten(WOOD_T, 0.12)}"/><stop offset="1" stop-color="${WOOD_B}"/>
    </linearGradient>
    <filter id="pn" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.012 0.14" numOctaves="2" seed="4" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.30  0 0 0 0 0.19  0 0 0 0 0.08  0.22 0.22 0.22 0 0"/>
      <feComposite in2="SourceGraphic" operator="over"/>
    </filter>
    <filter id="psh" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="20"/></filter>
    <filter id="pgr" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.5" numOctaves="2" seed="9" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.35  0 0 0 0 0.27  0 0 0 0 0.14  0.05 0.05 0.05 0 0"/>
      <feComposite in2="SourceGraphic" operator="over"/>
    </filter>
    <clipPath id="pc"><rect x="52" y="62" width="472" height="452" rx="88"/></clipPath>`;
    return svgOpen(576, 576, defs) + `
    <rect x="52" y="76" width="472" height="452" rx="88" fill="#3A2A1C" opacity="0.25" filter="url(#psh)"/>
    <rect x="52" y="62" width="472" height="452" rx="88" fill="url(#pw)"/>
    <rect x="52" y="62" width="472" height="452" rx="88" fill="url(#pw)" filter="url(#pn)" opacity="0.3"/>
    <g clip-path="url(#pc)">
      <rect x="52" y="62" width="472" height="90" fill="#FFFFFF" opacity="0.14"/>
      <rect x="52" y="458" width="472" height="56" fill="${WOOD_D}" opacity="0.35"/>
    </g>
    <rect x="52" y="62" width="472" height="452" rx="88" fill="none" stroke="${WOOD_D}" stroke-width="9"/>
    <rect x="84" y="94" width="408" height="388" rx="62" fill="#000" opacity="0.12"/>
    <rect x="80" y="90" width="416" height="392" rx="64" fill="${PAPER}"/>
    <rect x="80" y="90" width="416" height="392" rx="64" fill="${PAPER}" filter="url(#pgr)" opacity="0.5"/>
    <rect x="80" y="90" width="416" height="392" rx="64" fill="none" stroke="#E3CFA8" stroke-width="5"/>
  </svg>`;
}

/* --------------------------------- ribbons ---------------------------------- */

function ribbonSvg(name) {
    const [top, base] = BTN[name];
    const dark = darken(base, 0.5), tail = darken(base, 0.32);
    const defs = `
    <linearGradient id="rv" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${base}"/>
    </linearGradient>
    <linearGradient id="rg2" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.32"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
    <filter id="rbs" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="10"/></filter>`;
    // tails: 92-wide strips at both ends, outer edge notched
    const tailShape = `<path d="M 14 30 L 106 30 L 106 130 L 14 130 L 44 80 Z"
              fill="${tail}" stroke="${dark}" stroke-width="8" stroke-linejoin="round"/>`;
    return svgOpen(512, 160, defs) + `
    <rect x="40" y="30" width="432" height="88" rx="24" fill="#3A2A1C" opacity="0.22" filter="url(#rbs)"/>
    ${tailShape}
    <g transform="translate(512 0) scale(-1 1)">${tailShape}</g>
    <path d="M 106 96 L 128 118 L 106 118 Z" fill="${darken(base, 0.45)}"/>
    <path d="M 406 96 L 384 118 L 406 118 Z" fill="${darken(base, 0.45)}"/>
    <rect x="44" y="14" width="424" height="86" rx="22" fill="url(#rv)" stroke="${dark}" stroke-width="8"/>
    <rect x="52" y="20" width="408" height="38" rx="16" fill="url(#rg2)"/>
  </svg>`;
}

/* --------------------------------- pill_dark -------------------------------- */

function pillDarkSvg() {
    const defs = `
    <linearGradient id="pd" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#4A3826"/><stop offset="1" stop-color="#3A2A1C"/>
    </linearGradient>
    <linearGradient id="pdg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000000" stop-opacity="0.3"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0"/>
    </linearGradient>
    <clipPath id="pdc"><rect x="8" y="8" width="240" height="112" rx="56"/></clipPath>`;
    return svgOpen(256, 128, defs) + `
    <rect x="8" y="8" width="240" height="112" rx="56" fill="url(#pd)" fill-opacity="0.92"/>
    <g clip-path="url(#pdc)">
      <rect x="8" y="8" width="240" height="40" fill="url(#pdg)"/>
    </g>
    <rect x="8" y="8" width="240" height="112" rx="56" fill="none" stroke="#6B5038" stroke-width="6"/>
  </svg>`;
}

function pillRedSvg() {
    const defs = `
    <linearGradient id="pr" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FF7A6B"/><stop offset="1" stop-color="#D32F2F"/>
    </linearGradient>
    <linearGradient id="prg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000000" stop-opacity="0.2"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0"/>
    </linearGradient>
    <clipPath id="prc"><rect x="8" y="8" width="240" height="112" rx="56"/></clipPath>`;
    return svgOpen(256, 128, defs) + `
    <rect x="8" y="8" width="240" height="112" rx="56" fill="url(#pr)"/>
    <g clip-path="url(#prc)">
      <rect x="8" y="8" width="240" height="40" fill="url(#prg)"/>
    </g>
    <rect x="8" y="8" width="240" height="112" rx="56" fill="none" stroke="#8C1F1B" stroke-width="6"/>
  </svg>`;
}

/** Diagonal white shine band swept across button faces (masked in-game). */
function shineSvg() {
    const defs = `
    <linearGradient id="sg" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0"/>
      <stop offset="0.5" stop-color="#FFFFFF" stop-opacity="0.55"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>`;
    return svgOpen(256, 512, defs) + `
    <g transform="rotate(-18 128 256)">
      <rect x="78" y="-120" width="100" height="760" fill="url(#sg)"/>
      <rect x="78" y="-120" width="100" height="760" fill="url(#sg)" transform="translate(34 0)" opacity="0.5"/>
    </g>
  </svg>`;
}

/* ----------------------------------- inset ---------------------------------- */

function insetSvg() {
    const defs = `
    <linearGradient id="is" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000000" stop-opacity="0.16"/>
      <stop offset="0.35" stop-color="#000000" stop-opacity="0"/>
    </linearGradient>
    <filter id="igr" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.5" numOctaves="2" seed="9" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.35  0 0 0 0 0.27  0 0 0 0 0.14  0.04 0.04 0.04 0 0"/>
      <feComposite in2="SourceGraphic" operator="over"/>
    </filter>
    <clipPath id="ic"><rect x="10" y="10" width="236" height="236" rx="56"/></clipPath>`;
    return svgOpen(256, 256, defs) + `
    <rect x="10" y="10" width="236" height="236" rx="56" fill="#EBDCC0"/>
    <rect x="10" y="10" width="236" height="236" rx="56" fill="#EBDCC0" filter="url(#igr)" opacity="0.6"/>
    <g clip-path="url(#ic)">
      <rect x="10" y="10" width="236" height="120" fill="url(#is)"/>
      <rect x="10" y="210" width="236" height="36" fill="#FFFFFF" opacity="0.25"/>
    </g>
    <rect x="10" y="10" width="236" height="236" rx="56" fill="none" stroke="#D2BF9C" stroke-width="4"/>
  </svg>`;
}

/* ----------------------------------- cards ---------------------------------- */

function cardSvg(today) {
    const rim = today ? '#E07B00' : '#DEC9A4';
    const rimD = today ? '#9A5200' : '#B49A6E';
    const defs = `
    <linearGradient id="cv" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFBF0"/><stop offset="1" stop-color="${PAPER}"/>
    </linearGradient>
    <filter id="csh" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="14"/></filter>
    ${today ? `<radialGradient id="glow" cx="0.5" cy="0.5" r="0.55">
      <stop offset="0.55" stop-color="#FFCB66" stop-opacity="0.65"/>
      <stop offset="1" stop-color="#FFCB66" stop-opacity="0"/>
    </radialGradient>` : ''}
    <clipPath id="cc"><rect x="34" y="32" width="240" height="220" rx="40"/></clipPath>`;
    const s = 320;
    return svgOpen(s, s, defs) + `
    ${today ? `<rect x="0" y="0" width="${s}" height="${s}" fill="url(#glow)"/>` : ''}
    <rect x="34" y="44" width="240" height="220" rx="40" fill="#3A2A1C" opacity="0.25" filter="url(#csh)"/>
    <rect x="34" y="32" width="240" height="220" rx="40" fill="url(#cv)"/>
    <g clip-path="url(#cc)">
      <rect x="34" y="222" width="240" height="30" fill="${rim}" opacity="0.55"/>
      <rect x="34" y="32" width="240" height="88" fill="#FFFFFF" opacity="0.35"/>
    </g>
    <rect x="34" y="32" width="240" height="220" rx="40" fill="none" stroke="${rim}" stroke-width="10"/>
    <rect x="44" y="42" width="220" height="200" rx="36" fill="none" stroke="${rimD}" stroke-width="3" opacity="0.5"/>
  </svg>`;
}

/* ---------------------------------- badges ---------------------------------- */

function badgeGreenSvg() {
    const defs = `
    <radialGradient id="bg" cx="0.5" cy="0.32" r="0.9">
      <stop offset="0" stop-color="#7BD15F"/><stop offset="1" stop-color="#43A047"/>
    </radialGradient>
    <filter id="bgs" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="7"/></filter>`;
    return svgOpen(128, 128, defs) + `
    <circle cx="64" cy="70" r="54" fill="#3A2A1C" opacity="0.25" filter="url(#bgs)"/>
    <circle cx="64" cy="64" r="54" fill="url(#bg)"/>
    <circle cx="64" cy="64" r="54" fill="none" stroke="#20501F" stroke-width="8"/>
    <ellipse cx="46" cy="40" rx="26" ry="15" fill="#FFFFFF" opacity="0.4"/>
  </svg>`;
}

function badgeRedSvg() {
    const defs = `
    <radialGradient id="br" cx="0.5" cy="0.32" r="0.9">
      <stop offset="0" stop-color="#FF7A6B"/><stop offset="1" stop-color="#E53935"/>
    </radialGradient>
    <filter id="brs" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="7"/></filter>`;
    return svgOpen(128, 128, defs) + `
    <circle cx="64" cy="70" r="54" fill="#3A2A1C" opacity="0.25" filter="url(#brs)"/>
    <circle cx="64" cy="64" r="54" fill="url(#br)"/>
    <circle cx="64" cy="64" r="54" fill="none" stroke="#8C1F1B" stroke-width="8"/>
    <ellipse cx="46" cy="40" rx="26" ry="15" fill="#FFFFFF" opacity="0.4"/>
    <rect x="54" y="30" width="20" height="46" rx="10" fill="#FFFFFF"/>
    <circle cx="64" cy="96" r="11" fill="#FFFFFF"/>
  </svg>`;
}

/* --------------------------------- tag_price --------------------------------- */

function tagPriceSvg() {
    const defs = `
    <linearGradient id="tp" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#4A3826"/><stop offset="1" stop-color="#33241A"/>
    </linearGradient>`;
    return svgOpen(256, 96, defs) + `
    <rect x="8" y="8" width="240" height="80" rx="40" fill="url(#tp)"/>
    <rect x="8" y="8" width="240" height="80" rx="40" fill="none" stroke="#6B5038" stroke-width="5"/>
    <rect x="8" y="8" width="240" height="30" rx="15" fill="#000" opacity="0.18"/>
  </svg>`;
}

/* ----------------------------------- dock ------------------------------------ */

function dockSvg() {
    const defs = `
    <linearGradient id="dw" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${lighten(WOOD_T, 0.1)}"/><stop offset="1" stop-color="${darken(WOOD_B, 0.05)}"/>
    </linearGradient>
    <linearGradient id="din" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000000" stop-opacity="0.22"/>
      <stop offset="0.4" stop-color="#000000" stop-opacity="0"/>
    </linearGradient>
    <filter id="dwn" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.015 0.2" numOctaves="2" seed="4" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.30  0 0 0 0 0.19  0 0 0 0 0.08  0.2 0.2 0.2 0 0"/>
      <feComposite in2="SourceGraphic" operator="over"/>
    </filter>
    <filter id="dsh" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="14"/></filter>`;
    return svgOpen(512, 256, defs) + `
    <rect x="10" y="26" width="492" height="184" rx="44" fill="#3A2A1C" opacity="0.25" filter="url(#dsh)"/>
    <rect x="10" y="16" width="492" height="184" rx="44" fill="url(#dw)"/>
    <rect x="10" y="16" width="492" height="184" rx="44" fill="url(#dw)" filter="url(#dwn)" opacity="0.35"/>
    <rect x="10" y="16" width="492" height="184" rx="44" fill="none" stroke="${WOOD_D}" stroke-width="8"/>
    <rect x="34" y="40" width="444" height="136" rx="30" fill="#DCC59C"/>
    <rect x="34" y="40" width="444" height="136" rx="30" fill="url(#din)"/>
    <rect x="34" y="40" width="444" height="136" rx="30" fill="none" stroke="#B99B6C" stroke-width="4"/>
  </svg>`;
}

/* ----------------------------------- rays ------------------------------------ */

function raysSvg() {
    const S = 900, C = S / 2, R = S / 2 - 8;
    const defs = `
    <radialGradient id="rf" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#FFF3B0" stop-opacity="0.8"/>
      <stop offset="0.6" stop-color="#FFED9A" stop-opacity="0.35"/>
      <stop offset="1" stop-color="#FFED9A" stop-opacity="0"/>
    </radialGradient>
    <mask id="rm"><rect width="${S}" height="${S}" fill="url(#rf)"/></mask>`;
    let rays = '';
    for (let i = 0; i < 24; i++) {
        const a = (i * 15) * Math.PI / 180, w = (6.5) * Math.PI / 180;
        const p = (aa) => `${(C + Math.cos(aa) * R).toFixed(1)} ${(C + Math.sin(aa) * R).toFixed(1)}`;
        rays += `<path d="M ${C} ${C} L ${p(a - w)} L ${p(a + w)} Z" fill="#FFD75C"/>`;
    }
    return svgOpen(S, S, defs) + `
    <g mask="url(#rm)">
      <circle cx="${C}" cy="${C}" r="${R}" fill="#FFE27E"/>
      ${rays}
    </g>
  </svg>`;
}

/* --------------------------------- backdrops --------------------------------- */

const skyHills = (skyH, w) => `
    <rect width="${w}" height="${skyH}" fill="url(#bsky)"/>
    <g filter="url(#bb2)">
      <ellipse cx="${w * 0.11}" cy="${skyH * 0.74}" rx="${w * 0.37}" ry="${skyH * 0.2}" fill="#C4D6B0"/>
      <ellipse cx="${w * 0.61}" cy="${skyH * 0.67}" rx="${w * 0.43}" ry="${skyH * 0.24}" fill="#B8CCA4"/>
      <ellipse cx="${w * 1.04}" cy="${skyH * 0.76}" rx="${w * 0.35}" ry="${skyH * 0.21}" fill="#C4D6B0"/>
    </g>
    <g filter="url(#bb1)">
      <circle cx="${w * 0.15}" cy="${skyH * 0.56}" r="${skyH * 0.13}" fill="#9FBE90"/>
      <circle cx="${w * 0.28}" cy="${skyH * 0.65}" r="${skyH * 0.09}" fill="#8FB382"/>
      <circle cx="${w * 0.83}" cy="${skyH * 0.54}" r="${skyH * 0.16}" fill="#9FBE90"/>
      <circle cx="${w * 0.70}" cy="${skyH * 0.67}" r="${skyH * 0.09}" fill="#8FB382"/>
      <circle cx="${w * 0.94}" cy="${skyH * 0.67}" r="${skyH * 0.08}" fill="#A9C49B"/>
    </g>
    <g fill="#FFFFFF" opacity="0.55">
      <ellipse cx="${w * 0.17}" cy="${skyH * 0.2}" rx="70" ry="26"/>
      <ellipse cx="${w * 0.24}" cy="${skyH * 0.16}" rx="50" ry="20"/>
      <ellipse cx="${w * 0.62}" cy="${skyH * 0.13}" rx="80" ry="28"/>
      <ellipse cx="${w * 0.70}" cy="${skyH * 0.18}" rx="55" ry="20"/>
      <ellipse cx="${w * 0.90}" cy="${skyH * 0.30}" rx="60" ry="22"/>
    </g>`;

function backdropHomeSvg() {
    const W = 1080, H = 2600, skyH = 780;
    const defs = `
    <linearGradient id="bsky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#BFDCEE"/><stop offset="0.6" stop-color="#E4EFE8"/><stop offset="1" stop-color="#F6EFD8"/>
    </linearGradient>
    <linearGradient id="bgnd" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#F0E0B8"/><stop offset="0.25" stop-color="#EDDBAF"/><stop offset="1" stop-color="#E4CF9E"/>
    </linearGradient>
    <filter id="bb1"><feGaussianBlur stdDeviation="18"/></filter>
    <filter id="bb2"><feGaussianBlur stdDeviation="30"/></filter>
    <filter id="bgr" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.4" numOctaves="2" seed="11" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.55  0 0 0 0 0.44  0 0 0 0 0.26  0.05 0.05 0.05 0 0"/>
      <feComposite in2="SourceGraphic" operator="over"/>
    </filter>`;
    // warm sand ground: dune curves + a few buried grain speckles
    let dunes = '';
    for (let i = 0; i < 9; i++) {
        const y = 900 + i * 210;
        dunes += `<path d="M -40 ${y} Q ${W * 0.25} ${y - 46} ${W * 0.55} ${y} T ${W + 40} ${y} L ${W + 40} ${y + 190} L -40 ${y + 190} Z"
                  fill="${i % 2 ? '#E8D3A4' : '#EBD9AE'}" opacity="${i === 0 ? 0.8 : 0.55}"/>`;
    }
    let specks = '';
    const rng = (i) => { const x = Math.sin(i * 127.1) * 43758.5453; return x - Math.floor(x); };
    for (let i = 0; i < 140; i++) {
        const x = rng(i) * W, y = 820 + rng(i + 99) * (H - 840);
        specks += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(2 + rng(i + 7) * 3).toFixed(1)}" fill="#C9B083" opacity="0.35"/>`;
    }
    return svgOpen(W, H, defs) + `
    <rect width="${W}" height="${H}" fill="url(#bgnd)"/>
    ${skyHills(skyH, W)}
    <path d="M -40 ${skyH - 60} Q ${W * 0.5} ${skyH + 30} ${W + 40} ${skyH - 40} L ${W + 40} ${skyH + 40} L -40 ${skyH + 40} Z" fill="#EFE0BC"/>
    ${dunes}
    ${specks}
    <rect y="${skyH}" width="${W}" height="${H - skyH}" fill="#E9D6AC" opacity="0.25" filter="url(#bgr)"/>
  </svg>`;
}

function backdropGameSvg() {
    const W = 1080, H = 1920, skyH = 470;
    const defs = `
    <linearGradient id="bsky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#DCEBF2"/><stop offset="0.62" stop-color="#EEF3EC"/><stop offset="1" stop-color="#FAF3E2"/>
    </linearGradient>
    <linearGradient id="bgnd" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#F3E9CE"/><stop offset="1" stop-color="#EDDCB4"/>
    </linearGradient>
    <filter id="bb1"><feGaussianBlur stdDeviation="18"/></filter>
    <filter id="bb2"><feGaussianBlur stdDeviation="30"/></filter>
    <filter id="bgr" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.4" numOctaves="2" seed="11" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.55  0 0 0 0 0.44  0 0 0 0 0.26  0.045 0.045 0.045 0 0"/>
      <feComposite in2="SourceGraphic" operator="over"/>
    </filter>`;
    return svgOpen(W, H, defs) + `
    <rect width="${W}" height="${H}" fill="url(#bgnd)"/>
    ${skyHills(skyH, W)}
    <path d="M 0 ${skyH + 300} Q ${W * 0.3} ${skyH + 250} ${W * 0.62} ${skyH + 310} T ${W} ${skyH + 280} L ${W} ${H} L 0 ${H} Z" fill="#E9D7AC" opacity="0.5"/>
    <path d="M 0 ${skyH + 700} Q ${W * 0.4} ${skyH + 640} ${W * 0.7} ${skyH + 720} T ${W} ${skyH + 690} L ${W} ${H} L 0 ${H} Z" fill="#E6D0A0" opacity="0.45"/>
    <rect y="${skyH}" width="${W}" height="${H - skyH}" fill="#EBD9AE" opacity="0.3" filter="url(#bgr)"/>
  </svg>`;
}

/* ----------------------------------- render ---------------------------------- */

export const KIT = {
    btn_orange: buttonSvg('orange'), btn_green: buttonSvg('green'),
    btn_blue: buttonSvg('blue'), btn_red: buttonSvg('red'), btn_grey: buttonSvg('grey'),
    btnr_orange: roundBtnSvg('orange'), btnr_green: roundBtnSvg('green'),
    btnr_blue: roundBtnSvg('blue'), btnr_red: roundBtnSvg('red'), btnr_grey: roundBtnSvg('grey'),
    panel: panelSvg(),
    ribbon_orange: ribbonSvg('orange'), ribbon_red: ribbonSvg('red'),
    ribbon_green: ribbonSvg('green'), ribbon_blue: ribbonSvg('blue'),
    pill_dark: pillDarkSvg(),
    pill_red: pillRedSvg(),
    inset: insetSvg(),
    card: cardSvg(false), card_today: cardSvg(true),
    badge_green: badgeGreenSvg(), badge_red: badgeRedSvg(),
    tag_price: tagPriceSvg(),
    dock: dockSvg(),
    rays: raysSvg(),
    shine: shineSvg(),
    backdrop_home: backdropHomeSvg(),
    backdrop_game: backdropGameSvg(),
};

if (process.argv[1] && process.argv[1].endsWith('gen-kit.mjs')) {
    for (const [name, svg] of Object.entries(KIT)) {
        render(svg, `${OUT}/${name}.png`);
    }
    console.log('kit done');
}
