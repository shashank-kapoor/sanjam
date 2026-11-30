// Generates all sprite PNGs for Phase 3 pass 2 via SVG -> resvg.
// Cars point along +x. Layers per model: shadow, under (tyres), body (grayscale
// tint mask), detail (windows/lights/arrow). Plus planter, asphalt, wood_frame,
// backdrop_park. Also writes /tmp/pj/sprites/sheet.png.
import { Resvg } from '@resvg/resvg-js';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const OUT = '/Users/shashank/NewProject/assets/resources/sprites';
const SHEET_DIR = '/tmp/pj/sprites';
mkdirSync(OUT, { recursive: true });
mkdirSync(SHEET_DIR, { recursive: true });

const CELL = 256;      // px per grid cell
const PAD = 32;        // padding around the car
const CAN_H = 256 + PAD * 2;
const BODY_W = 205;    // 80% of cell

// 8 palette colours (mirrors core/config.ts)
const PALETTE = ['#E53935', '#FB8C00', '#FDD835', '#43A047', '#1E88E5', '#8E24AA', '#F06292', '#F4F1EA'];

function render(svg, path) {
    const png = new Resvg(svg, { background: 'rgba(0,0,0,0)', fitTo: { mode: 'original' } }).render();
    writeFileSync(path, png.asPng());
    console.log('wrote', path.split('/').pop());
}

/* -------------------------------- car geometry ------------------------------- */

function geom(model) {
    const len = model;
    const w = len * CELL + PAD * 2;
    const bl = len * CELL * 0.9;
    return {
        w, h: CAN_H,
        x0: (w - bl) / 2, x1: (w + bl) / 2,
        yc: CAN_H / 2, hw: BODY_W / 2,
        bl,
    };
}

/** Body silhouette path (slightly tapered front at +x). */
function bodyPath(model, g) {
    const { x0, x1, yc, hw } = g;
    if (model === 1) {
        const tp = 60, fw = hw * 0.86; // taper length + front half-width
        return `M ${x0 + 26} ${yc - hw}
                Q ${x0} ${yc - hw} ${x0} ${yc - hw + 26}
                L ${x0} ${yc + hw - 26} Q ${x0} ${yc + hw} ${x0 + 26} ${yc + hw}
                L ${x1 - tp} ${yc + fw} Q ${x1 - 14} ${yc + fw} ${x1} ${yc + fw - 30}
                L ${x1} ${yc - fw + 30} Q ${x1 - 14} ${yc - fw} ${x1 - tp} ${yc - fw} Z`;
    }
    if (model === 2) {
        const r = 26, tp = 44, fw = hw * 0.92;
        return `M ${x0 + r} ${yc - hw}
                L ${x1 - tp} ${yc - fw} Q ${x1 - 6} ${yc - fw} ${x1} ${yc - fw + 22}
                L ${x1} ${yc + fw - 22} Q ${x1 - 6} ${yc + fw} ${x1 - tp} ${yc + fw}
                L ${x0 + r} ${yc + hw} Q ${x0} ${yc + hw} ${x0} ${yc + hw - r}
                L ${x0} ${yc - hw + r} Q ${x0} ${yc - hw} ${x0 + r} ${yc - hw} Z`;
    }
    const r = 24, tp = 36, fw = hw * 0.94;
    return `M ${x0 + r} ${yc - hw}
            L ${x1 - tp} ${yc - fw} Q ${x1 - 4} ${yc - fw} ${x1} ${yc - fw + 20}
            L ${x1} ${yc + fw - 20} Q ${x1 - 4} ${yc + fw} ${x1 - tp} ${yc + fw}
            L ${x0 + r} ${yc + hw} Q ${x0} ${yc + hw} ${x0} ${yc + hw - r}
            L ${x0} ${yc - hw + r} Q ${x0} ${yc - hw} ${x0 + r} ${yc - hw} Z`;
}

/** Roof rect [x, y, w, h] in canvas coords. */
function roofRect(model, g) {
    const { x0, x1, yc, hw, bl } = g;
    if (model === 1) {
        const rw = bl * 0.52, rh = hw * 1.34;
        return [x0 + bl * 0.24, yc - rh / 2, rw, rh, 44];
    }
    if (model === 2) {
        const rw = bl * 0.70, rh = hw * 1.24;
        return [x0 + bl * 0.16, yc - rh / 2, rw, rh, 30];
    }
    const rw = bl * 0.82, rh = hw * 1.30;
    return [x0 + bl * 0.10, yc - rh / 2, rw, rh, 26];
}

/** Roof arrow: white chevron + tail, pointing +x. Bus keeps the small
 *  60%-of-roof arrow; small car/van get much bigger arrows sized off the BODY. */
function arrowPath(model, g) {
    const [rx, ry, rw] = roofRect(model, g);
    const cx = rx + rw / 2, cy = g.yc;
    if (model === 3) {
        const L = rw * 0.6, s = L * 0.30;
        const x0 = cx - L / 2;
        return `M ${x0} ${cy - s * 0.22} L ${x0 + L * 0.55} ${cy - s * 0.22}
                L ${x0 + L * 0.55} ${cy - s * 0.62} L ${x0 + L} ${cy}
                L ${x0 + L * 0.55} ${cy + s * 0.62} L ${x0 + L * 0.55} ${cy + s * 0.22}
                L ${x0} ${cy + s * 0.22} Z`;
    }
    const bodyW = g.hw * 2;
    const L = g.bl * (model === 1 ? 0.62 : 0.50);
    const hh = bodyW * 0.60 / 2;   // head half-width ≈ 60% of body width
    const st = hh * 0.45;          // shaft half-thickness ≈ 45% of head width
    const hb = L * 0.55;
    const x0 = cx - L / 2;
    return `M ${x0} ${cy - st} L ${x0 + hb} ${cy - st}
            L ${x0 + hb} ${cy - hh} L ${x0 + L} ${cy}
            L ${x0 + hb} ${cy + hh} L ${x0 + hb} ${cy + st}
            L ${x0} ${cy + st} Z`;
}

/* ----------------------------------- layers ---------------------------------- */

function svgOpen(g) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${g.w}" height="${g.h}" viewBox="0 0 ${g.w} ${g.h}">`;
}

function carShadow(model) {
    const g = geom(model);
    const [x0, x1, yc, hw] = [g.x0, g.x1, g.yc, g.hw];
    return `${svgOpen(g)}
    <defs><filter id="b"><feGaussianBlur stdDeviation="14"/></filter></defs>
    <g filter="url(#b)">
      <rect x="${x0 - 10}" y="${yc - hw - 6}" width="${x1 - x0 + 20}" height="${hw * 2 + 12}" rx="46" fill="#000" opacity="0.35"/>
    </g></svg>`;
}

function carUnder(model) {
    const g = geom(model);
    const { x0, x1, yc, hw, bl } = g;
    const tw = 30, th = 46;
    const peek = 7;
    const oy = hw - th / 2 + peek;
    const ax1 = x0 + bl * (model === 1 ? 0.24 : 0.20);
    const ax2 = x0 + bl * (model === 1 ? 0.74 : 0.78);
    const tyres = [ax1, ax2].map(ax =>
        `<rect x="${ax - tw / 2}" y="${yc - oy - th / 2}" width="${tw}" height="${th}" rx="12" fill="#2A2A2A"/>
         <rect x="${ax - tw / 2}" y="${yc + oy - th / 2}" width="${tw}" height="${th}" rx="12" fill="#2A2A2A"/>`
    ).join('');
    return `${svgOpen(g)}${tyres}</svg>`;
}

function carBody(model) {
    const g = geom(model);
    const [rx, ry, rw, rh, rr] = roofRect(model, g);
    return `${svgOpen(g)}
    <defs>
      <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#B5B5B5"/>
        <stop offset="0.22" stop-color="#E8E8E8"/>
        <stop offset="0.5" stop-color="#F6F6F6"/>
        <stop offset="0.78" stop-color="#E8E8E8"/>
        <stop offset="1" stop-color="#B5B5B5"/>
      </linearGradient>
      <linearGradient id="long" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#D8D8D8"/>
        <stop offset="0.18" stop-color="#FFFFFF"/>
        <stop offset="0.85" stop-color="#FFFFFF"/>
        <stop offset="1" stop-color="#D0D0D0"/>
      </linearGradient>
      <filter id="soft"><feGaussianBlur stdDeviation="5"/></filter>
    </defs>
    <path d="${bodyPath(model, g)}" fill="url(#shade)"/>
    <path d="${bodyPath(model, g)}" fill="url(#long)" opacity="0.35"/>
    <rect x="${rx - 6}" y="${ry - 5}" width="${rw + 12}" height="${rh + 10}" rx="${rr + 6}" fill="#8F8F8F" opacity="0.65" filter="url(#soft)"/>
    <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="${rr}" fill="#FBFBFB"/>
    <line x1="${rx + rw + 14}" y1="${g.yc - rh * 0.30}" x2="${rx + rw + 14}" y2="${g.yc + rh * 0.30}" stroke="#C2C2C2" stroke-width="3" opacity="0.8"/>
  </svg>`;
}

function carDetail(model) {
    const g = geom(model);
    const [rx, ry, rw, rh, rr] = roofRect(model, g);
    const { yc, hw, x1, bl } = g;
    const winG = `url(#win)`;
    let mid = '';

    if (model === 1) {
        // windshield + rear window hugging the bubble roof
        mid += `<rect x="${rx + rw - 8}" y="${ry + 10}" width="34" height="${rh - 20}" rx="12" fill="${winG}"/>`;
        mid += `<rect x="${rx - 24}" y="${ry + 14}" width="28" height="${rh - 28}" rx="11" fill="${winG}"/>`;
        mid += `<rect x="${rx + 10}" y="${ry + 2}" width="${rw - 44}" height="16" rx="8" fill="#37485A"/>`;
        mid += `<rect x="${rx + 10}" y="${ry + rh - 18}" width="${rw - 44}" height="16" rx="8" fill="#37485A"/>`;
    } else if (model === 2) {
        mid += `<rect x="${rx + rw - 10}" y="${ry + 8}" width="40" height="${rh - 16}" rx="10" fill="${winG}"/>`;
        mid += `<rect x="${rx - 30}" y="${ry + 12}" width="30" height="${rh - 24}" rx="10" fill="${winG}"/>`;
        // roof rack: two side rails + two cross bars, arrow fits between them
        const ry0 = ry + 6, ry1 = ry + rh - 6;
        mid += `<rect x="${rx + 10}" y="${ry0}" width="${rw - 60}" height="10" rx="5" fill="#8A8A8A"/>`;
        mid += `<rect x="${rx + 10}" y="${ry1 - 10}" width="${rw - 60}" height="10" rx="5" fill="#8A8A8A"/>`;
        mid += `<rect x="${rx + rw * 0.20}" y="${ry0}" width="12" height="${rh - 12}" rx="6" fill="#7A7A7A"/>`;
        mid += `<rect x="${rx + rw * 0.78}" y="${ry0}" width="12" height="${rh - 12}" rx="6" fill="#7A7A7A"/>`;
    } else {
        // bus: wide front windshield + side window rows + roof stripe
        mid += `<rect x="${rx + rw - 14}" y="${ry + 6}" width="52" height="${rh - 12}" rx="12" fill="${winG}"/>`;
        mid += `<rect x="${rx - 38}" y="${ry + 10}" width="34" height="${rh - 20}" rx="11" fill="${winG}"/>`;
        const wy = 14;
        for (let x = rx + 26; x < rx + rw - 80; x += 42) {
            mid += `<rect x="${x}" y="${ry + 4}" width="30" height="${wy}" rx="7" fill="#37485A"/>`;
            mid += `<rect x="${x}" y="${ry + rh - wy - 4}" width="30" height="${wy}" rx="7" fill="#37485A"/>`;
        }
        mid += `<rect x="${rx + 20}" y="${yc - 7}" width="${rw - 110}" height="14" rx="7" fill="#DEDEDE" opacity="0.85"/>`;
    }
    // glints on the windshields
    mid += `<rect x="${rx + rw - 14}" y="${ry + 10}" width="10" height="${rh * 0.5}" rx="5" fill="#FFFFFF" opacity="0.35"/>`;
    // headlights front, tail lights rear
    mid += `<circle cx="${x1 - 10}" cy="${yc - hw + 26}" r="11" fill="#FFF6D8" stroke="#C9C9C9" stroke-width="2"/>`;
    mid += `<circle cx="${x1 - 10}" cy="${yc + hw - 26}" r="11" fill="#FFF6D8" stroke="#C9C9C9" stroke-width="2"/>`;
    mid += `<rect x="${g.x0 + 6}" y="${yc - hw + 14}" width="10" height="30" rx="5" fill="#D32F2F"/>`;
    mid += `<rect x="${g.x0 + 6}" y="${yc + hw - 44}" width="10" height="30" rx="5" fill="#D32F2F"/>`;
    // specular on roof + edge streaks
    mid += `<ellipse cx="${rx + rw * 0.42}" cy="${ry + rh * 0.34}" rx="${rw * 0.30}" ry="${rh * 0.20}" fill="#FFFFFF" opacity="0.40"/>`;
    mid += `<line x1="${rx + 14}" y1="${ry + 7}" x2="${rx + rw - 14}" y2="${ry + 7}" stroke="#FFFFFF" stroke-width="3" opacity="0.45" stroke-linecap="round"/>`;
    mid += `<line x1="${rx + 14}" y1="${ry + rh - 7}" x2="${rx + rw - 14}" y2="${ry + rh - 7}" stroke="#FFFFFF" stroke-width="3" opacity="0.45" stroke-linecap="round"/>`;
    // thin outline + roof arrow
    mid += `<path d="${bodyPath(model, g)}" fill="none" stroke="#2B2B2B" stroke-opacity="0.25" stroke-width="4"/>`;
    mid += `<path d="${arrowPath(model, g)}" fill="#FFFFFF" stroke="#2B2B2B" stroke-width="${model === 1 ? 6 : 5}" stroke-linejoin="round"/>`;
    return `${svgOpen(g)}
    <defs>
      <linearGradient id="win" x1="0" y1="0" x2="0.4" y2="1">
        <stop offset="0" stop-color="#2B3A4A"/><stop offset="1" stop-color="#4A6072"/>
      </linearGradient>
    </defs>
    ${mid}</svg>`;
}

/* ------------------------------- other sprites ------------------------------- */

const planterSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">
  <defs>
    <radialGradient id="bush" cx="0.42" cy="0.38" r="0.75">
      <stop offset="0" stop-color="#7FB87F"/><stop offset="0.7" stop-color="#4E8B55"/><stop offset="1" stop-color="#35663C"/>
    </radialGradient>
    <filter id="pb"><feGaussianBlur stdDeviation="10"/></filter>
  </defs>
  <ellipse cx="132" cy="146" rx="108" ry="104" fill="#000" opacity="0.28" filter="url(#pb)"/>
  <rect x="14" y="14" width="228" height="228" rx="34" fill="#BDBAB0"/>
  <rect x="30" y="30" width="196" height="196" rx="26" fill="#A8A49A"/>
  <circle cx="128" cy="128" r="82" fill="url(#bush)"/>
  <circle cx="104" cy="108" r="26" fill="#8FC78F" opacity="0.5"/>
  <circle cx="158" cy="120" r="18" fill="#6BA96F" opacity="0.5"/>
  <circle cx="120" cy="152" r="20" fill="#3E7D4A" opacity="0.55"/>
  <path d="M 60 200 A 90 90 0 0 0 196 200" stroke="#8A866C" stroke-width="5" fill="none" opacity="0.5"/>
</svg>`;

const asphaltSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
  <defs>
    <filter id="an" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="3" seed="7" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.35 0.35 0.35 0 0"/>
      <feComposite in2="SourceGraphic" operator="over"/>
    </filter>
  </defs>
  <rect width="512" height="512" fill="#E3E0D8"/>
  <rect width="512" height="512" fill="#000" filter="url(#an)" opacity="0.05"/>
  <g fill="#D6D3CB" opacity="0.7">
    <circle cx="80" cy="120" r="3"/><circle cx="300" cy="60" r="2.4"/><circle cx="440" cy="200" r="3"/>
    <circle cx="160" cy="330" r="2.2"/><circle cx="380" cy="420" r="3.2"/><circle cx="60" cy="460" r="2.6"/>
    <circle cx="480" cy="480" r="2"/><circle cx="220" cy="240" r="2.8"/><circle cx="330" cy="300" r="2"/>
  </g>
</svg>`;

const woodFrameSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">
  <defs>
    <linearGradient id="wd" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#B98A5A"/><stop offset="0.5" stop-color="#A3743F"/><stop offset="1" stop-color="#8A5F36"/>
    </linearGradient>
    <filter id="wg"><feTurbulence type="fractalNoise" baseFrequency="0.012 0.14" numOctaves="2" seed="4" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.30  0 0 0 0 0.19  0 0 0 0 0.08  0.22 0.22 0.22 0 0"/>
      <feComposite in2="SourceGraphic" operator="over"/></filter>
  </defs>
  <path d="M0 14 Q0 0 14 0 H242 Q256 0 256 14 V242 Q256 256 242 256 H14 Q0 256 0 242 Z
           M44 44 H212 V212 H44 Z" fill="url(#wd)" fill-rule="evenodd"/>
  <rect width="256" height="256" fill="url(#wd)" filter="url(#wg)" opacity="0.28"
        mask="url(#fm)"/>
  <mask id="fm">
    <path d="M0 14 Q0 0 14 0 H242 Q256 0 256 14 V242 Q256 256 242 256 H14 Q0 256 0 242 Z
             M44 44 H212 V212 H44 Z" fill="#fff" fill-rule="evenodd"/>
  </mask>
  <path d="M44 44 H212 V212 H44 Z" fill="none" stroke="#6B4A28" stroke-width="7"/>
  <path d="M0 14 Q0 0 14 0 H242" fill="none" stroke="#D9B380" stroke-width="5" opacity="0.7"/>
  <path d="M212 44 V212 H44" fill="none" stroke="#5A3D22" stroke-width="5" opacity="0.55"/>
</svg>`;

const backdropSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="960">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#DCEBF2"/><stop offset="0.62" stop-color="#EEF3EC"/><stop offset="1" stop-color="#FAF6EC"/>
    </linearGradient>
    <filter id="bf"><feGaussianBlur stdDeviation="18"/></filter>
    <filter id="bf2"><feGaussianBlur stdDeviation="30"/></filter>
  </defs>
  <rect width="540" height="960" fill="#FAF6EC"/>
  <rect width="540" height="445" fill="url(#sky)"/>
  <g filter="url(#bf2)">
    <ellipse cx="60" cy="330" rx="200" ry="90" fill="#C4D6B0"/>
    <ellipse cx="330" cy="300" rx="230" ry="110" fill="#B8CCA4"/>
    <ellipse cx="560" cy="340" rx="190" ry="95" fill="#C4D6B0"/>
  </g>
  <g filter="url(#bf)">
    <circle cx="80" cy="250" r="60" fill="#9FBE90"/>
    <circle cx="150" cy="290" r="42" fill="#8FB382"/>
    <circle cx="450" cy="240" r="70" fill="#9FBE90"/>
    <circle cx="380" cy="300" r="40" fill="#8FB382"/>
    <circle cx="510" cy="300" r="36" fill="#A9C49B"/>
  </g>
  <g fill="#FFFFFF" opacity="0.10">
    <circle cx="90" cy="120" r="34"/><circle cx="200" cy="80" r="18"/><circle cx="320" cy="150" r="26"/>
    <circle cx="430" cy="90" r="38"/><circle cx="510" cy="170" r="15"/><circle cx="150" cy="190" r="12"/>
    <circle cx="270" cy="50" r="22"/><circle cx="380" cy="210" r="16"/>
  </g>
</svg>`;

/* ---------------------------------- render ----------------------------------- */

for (let m = 1; m <= 3; m++) {
    render(carShadow(m), `${OUT}/car_${m}_shadow.png`);
    render(carUnder(m), `${OUT}/car_${m}_under.png`);
    render(carBody(m), `${OUT}/car_${m}_body.png`);
    render(carDetail(m), `${OUT}/car_${m}_detail.png`);
}
render(planterSvg, `${OUT}/planter.png`);
render(asphaltSvg, `${OUT}/asphalt.png`);
render(woodFrameSvg, `${OUT}/wood_frame.png`);
render(backdropSvg, `${OUT}/backdrop_park.png`);

// UI icons (128 px source = 64 design px at 2x), wordmark + app icon.
const { ICONS } = await import('./icons.mjs');
for (const [name, svg] of Object.entries(ICONS)) {
    render(svg, `${OUT}/${name}.png`);
}
const { KIT } = await import('./gen-kit.mjs');
for (const [name, svg] of Object.entries(KIT)) {
    render(svg, `${OUT}/${name}.png`);
}
await import('./gen-brand.mjs');

/* ------------------------------- contact sheet ------------------------------- */

function hexTintFilter(hex, id) {
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    return `<filter id="${id}"><feColorMatrix type="matrix" values="${r.toFixed(3)} 0 0 0 0  0 ${g.toFixed(3)} 0 0 0  0 0 ${b.toFixed(3)} 0 0  0 0 0 1 0"/></filter>`;
}

function carGroup(model, tintId, x, y, angle = 0) {
    const g = geom(model);
    const body = carBody(model).replace(/<\/?svg[^>]*>/g, '');
    const under = carUnder(model).replace(/<\/?svg[^>]*>/g, '');
    const detail = carDetail(model).replace(/<\/?svg[^>]*>/g, '');
    const shadow = carShadow(model).replace(/<\/?svg[^>]*>/g, '');
    const rot = angle ? ` transform="rotate(${angle} ${g.w / 2} ${g.h / 2})"` : '';
    return `<g transform="translate(${x} ${y})">
      <g${rot}>
        <g transform="translate(10 -12)">${shadow}</g>
        ${under}
        <g filter="url(#${tintId})">${body}</g>
        ${detail}
      </g>
    </g>`;
}

function buildSheet() {
    const cellW = 880, cellH = 340;
    const rows = PALETTE.length;
    const W = 4 * cellW + 40;
    const H = rows * cellH + 60;
    let defs = '';
    PALETTE.forEach((hex, i) => { defs += hexTintFilter(hex, `t${i}`); });
    let content = `<rect width="${W}" height="${H}" fill="#E3E0D8"/>`;
    PALETTE.forEach((hex, i) => {
        const y = 20 + i * cellH;
        for (let m = 1; m <= 3; m++) {
            const g = geom(m);
            const x = 20 + (m - 1) * cellW + (cellW - g.w) / 2 - 10;
            content += carGroup(m, `t${i}`, x, y + (cellH - g.h) / 2 - 20);
        }
    });
    // dedicated 45-degree sample: green van in the fourth column, green row
    const g2 = geom(2);
    content += carGroup(2, 't3', 20 + 3 * cellW + (cellW - g2.w) / 2 - 10, 20 + 3 * cellH + (cellH - g2.h) / 2 - 20, 45);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs}</defs>${content}</svg>`;
}

render(buildSheet(), `${SHEET_DIR}/sheet.png`);

// Stage-D kit sheet: every chrome/icon piece on cream AND a mid-green swatch
// so the baked outlines/shadows can be judged on light + saturated ground.
function kitSheet() {
    const names = [...Object.keys(KIT).filter(n => !n.startsWith('backdrop')), 'wordmark', ...Object.keys(ICONS)];
    const cell = 300, cols = 7;
    const rows = Math.ceil(names.length / cols);
    const W = cols * cell, H = rows * cell * 2 + 40;
    const img = (n) => `data:image/png;base64,${readFileSync(`${OUT}/${n}.png`).toString('base64')}`;
    let content = `<rect width="${W}" height="${H}" fill="#FAF6EC"/>
      <rect y="${H / 2}" width="${W}" height="${H / 2}" fill="#4E8B55"/>`;
    names.forEach((n, i) => {
        const col = i % cols, row = Math.floor(i / cols);
        const x = col * cell + cell / 2, y = row * cell + cell / 2;
        for (const half of [0, H / 2]) {
            content += `<image href="${img(n)}" x="${x - 120}" y="${half + y - 120}" width="240" height="240" preserveAspectRatio="xMidYMid meet"/>`;
        }
        content += `<text x="${x}" y="${y + 136}" font-size="20" text-anchor="middle" fill="#4A4742" font-family="monospace">${n}</text>`;
        content += `<text x="${x}" y="${H / 2 + y + 136}" font-size="20" text-anchor="middle" fill="#FFF" font-family="monospace">${n}</text>`;
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${content}</svg>`;
}

mkdirSync('/tmp/pj/prod2', { recursive: true });
render(kitSheet(), '/tmp/pj/prod2/kit_sheet.png');
console.log('done');
