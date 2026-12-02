// Generates all sprite PNGs for Phase 3 pass 2 via SVG -> resvg.
// Cars point along +x. Layers per model: shadow, under (tyres), body (grayscale
// tint mask), detail (windows/lights/arrow). Plus planter, asphalt, wood_frame,
// backdrop_park. Also writes /tmp/pj/sprites/sheet.png.
import { Resvg } from '@resvg/resvg-js';
import { carSprites, HEADINGS, CANVAS, RENDER_SCALE, carBody, carDetail, carShadow, carUnder } from './gen-cars.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../assets/resources/sprites', import.meta.url));
const SHEET_DIR = '/tmp/pj/sprites';
mkdirSync(OUT, { recursive: true });
mkdirSync(SHEET_DIR, { recursive: true });

// 8 palette colours (mirrors core/config.ts)
const PALETTE = ['#D3222A', '#FF7A00', '#FFD21F', '#2E9E3F', '#2D8BE8', '#7B2FB5', '#F79AC0', '#F4ECDD'];

function render(svg, path, zoom = 1) {
    const fitTo = zoom === 1 ? { mode: 'original' } : { mode: 'zoom', value: zoom };
    const png = new Resvg(svg, { background: 'rgba(0,0,0,0)', fitTo }).render();
    writeFileSync(path, png.asPng());
    console.log('wrote', path.split('/').pop());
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
  <rect width="512" height="512" fill="#BFC4D1"/>
  <rect width="512" height="512" fill="#000" filter="url(#an)" opacity="0.05"/>
  <g fill="#A9AFC0" opacity="0.7">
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

for (const [name, svg] of carSprites()) {
    render(svg, `${OUT}/${name}.png`, RENDER_SCALE);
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

function carGroup(model, h, tintId, x, y, scale) {
    const C = CANVAS[model];
    const strip = (svg) => svg.replace(/<\/?svg[^>]*>/g, '');
    return `<g transform="translate(${x} ${y}) scale(${scale})">
        ${strip(carShadow(model, h))}
        ${strip(carUnder(model, h))}
        <g filter="url(#${tintId})">${strip(carBody(model, h))}</g>
        ${strip(carDetail(model, h))}
    </g>`;
}

// E4 contact sheet: 3 models x 8 headings x 8 colours on the lot colour at
// real in-game size for an 8-row lot (cell 82) and a 14-row lot (cell 46),
// plus a 4x zoom band.
function buildSheet() {
    const LOT = '#BFC4D1';
    const bands = [
        { label: '8-row  cell=82', cell: 82 },
        { label: '14-row cell=46', cell: 46 },
    ];
    const margin = 14;
    // measure band height: 8 colour rows
    let sections = '';
    let y = 50;
    let maxW = 0;
    for (const b of bands) {
        const scale = b.cell / 256;
        let bandH = 0, bandW = 0;
        for (let m = 1; m <= 3; m++) {
            const C = CANVAS[m] * scale;
            const colW = C * 1.06, rowH = C * 1.02;
            bandH += rowH * 8 + 44;
            bandW = Math.max(bandW, 60 + colW * 8);
        }
        bandH += 30;
        let by = y;
        sections += `<text x="16" y="${y - 8}" font-size="30" font-family="monospace" fill="#333">${b.label}</text>`;
        for (let m = 1; m <= 3; m++) {
            const C = CANVAS[m] * scale;
            const colW = C * 1.06, rowH = C * 1.02;
            sections += `<text x="18" y="${by + 20}" font-size="22" font-family="monospace" fill="#333">m${m}</text>`;
            by += 30;
            PALETTE.forEach((hex, ci) => {
                HEADINGS.forEach((h, hi) => {
                    const x = 60 + hi * colW, yy = by + ci * rowH;
                    sections += carGroup(m, h, `t${ci}`, x + (colW - CANVAS[m] * scale) / 2, yy, scale);
                });
            });
            by += rowH * 8 + 14;
        }
        y += bandH;
        maxW = Math.max(maxW, bandW);
    }
    // 4x zoom band: model 2, all headings, three colours
    const zs = (82 * 4) / 256;
    sections += `<text x="16" y="${y - 8}" font-size="30" font-family="monospace" fill="#333">4x zoom (m2)</text>`;
    [0, 3, 2].forEach((ci, k) => {
        HEADINGS.forEach((h, hi) => {
            sections += carGroup(2, h, `t${ci}`, 60 + hi * CANVAS[2] * zs * 1.04, y + k * CANVAS[2] * zs * 1.0, zs);
        });
    });
    y += CANVAS[2] * zs * 3 + 40;
    maxW = Math.max(maxW, 60 + 8 * CANVAS[2] * zs * 1.04);
    let defs = '';
    PALETTE.forEach((hex, i) => { defs += hexTintFilter(hex, `t${i}`); });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(maxW)}" height="${Math.ceil(y)}" viewBox="0 0 ${maxW} ${y}"><defs>${defs}</defs><rect width="${maxW}" height="${y}" fill="${LOT}"/>${sections}</svg>`;
}

mkdirSync('/tmp/pj/cars', { recursive: true });
render(buildSheet(), '/tmp/pj/cars/sheet.png');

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
