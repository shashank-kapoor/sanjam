// Geometry check: parked-car rectangles vs cells, panel vs road/dock.
// Usage: node tools/check-geometry.mjs [port]   (default 8080, the built output)
// For each level below, computes every parked car's top-face oriented rect
// from the LIVE nodes + the generator's opaque bounds, then asserts:
//  (a) rect centre within 0.06*cell of the occupied-cells centroid
//  (b) all 4 rect corners inside the union of occupied cells + 0.08*cell
//  (c) straight–straight pairs: no top-face rect intersection (SAT, -2 px);
//      pairs involving a diagonal may overlap <=0.10*cell silhouette
//      penetration, and no car may cover another's arrow
//  (d) the car's full drawn sprite bounds lie inside the lot panel
//  (e) the panel lies between road bottom + 12 and dock top - 12
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { carGeom, CANVAS, silPoly, arrowGeom } from './gen-cars.mjs';

const PORT = Number(process.argv[2]) || 8080;
const LEVELS = [1, 8, 20, 50, 100, 101, 113, 120];
const DIR_VEC = {
    up: [0, 1], down: [0, -1], left: [-1, 0], right: [1, 0],
    'up-left': [-1, 1], 'up-right': [1, 1], 'down-left': [-1, -1], 'down-right': [1, -1],
};

/* ------------------------------ CDP boilerplate ----------------------------- */
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const prof = '/tmp/geom_' + Math.random().toString(36).slice(2, 7);
const proc = execFile(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--window-size=560,1000', 'about:blank'], () => {});
await new Promise(r => setTimeout(r, 3000));
const port = Number(readFileSync(prof + '/DevToolsActivePort', 'utf8').split('\n')[0]);
const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const page = list.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0;
const pend = new Map();
const send = (m, p = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method: m, params: p })); return new Promise(r => pend.set(i, r)); };
await new Promise(r => ws.onopen = r);
ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); }
};
const evaljs = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
};
await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 540, height: 960, deviceScaleFactor: 2, mobile: false });

const PRE = `
var A = () => { let a=null; const s=cc.director.getScene(); if(!s) return null; s.walk(n=>{const c=n.getComponent('AppRoot');if(c)a=c;}); return a; };
var G = () => { const a=A(); const gr=a['gameRoot']; return { gr, g:gr?gr['game']:null }; };
`;

/* ------------------------------- gather state ------------------------------ */
const SNAP = `(function(){
    const {gr,g}=G();
    const lot = gr['lot'], road = gr['road'], dock = gr['dock'];
    const cars=[];
    for (const c of g.cars) {
        if (c.state !== 'parked') continue;
        const cv = lot['carNodes'].get(c.id);
        if (!cv) continue;
        const p = cv.parts.node.position, s = cv.parts.node.scale;
        cars.push({ id:c.id, x:c.x, y:c.y, dir:c.dir, len:c.len,
            px:p.x, py:p.y, sc:s.x });
    }
    const rt = road.node.getComponent('cc.UITransform');
    const dt = dock.getComponent('cc.UITransform');
    return { cars, gridW:lot['gridW'], gridH:lot['gridH'], cell:lot['cell'],
        zoneY: gr['lotZone'].position.y,
        roadBot: road.node.parent.position.y + road.node.position.y - rt.contentSize.height/2,
        dockTop: gr['botBar'].position.y + dock.position.y + dt.contentSize.height/2 };
})()`;

/* --------------------------------- geometry -------------------------------- */
const angOf = (dir) => {
    const [dx, dy] = DIR_VEC[dir];
    return Math.atan2(dy, dx); // CCW, y-up
};
// occupied cells centroid + per-cell AABB (lot-local, y-up)
const cellsOf = (c, cell, gridW, gridH) => {
    const [dx, dy] = DIR_VEC[c.dir];
    const cells = [];
    for (let k = 0; k < c.len; k++) {
        const gx = c.x + dx * k, gy = c.y + dy * k;
        cells.push([gx * cell - gridW / 2, gy * cell - gridH / 2,
                    (gx + 1) * cell - gridW / 2, (gy + 1) * cell - gridH / 2]);
    }
    return cells;
};
// oriented top-face rect: car-space bounds -> rotate to heading in lot space
const faceRect = (c, C, sc) => {
    const { faceCar } = carGeom(c.len <= 1 ? 1 : c.len <= 2 ? 2 : 3, HEAD[c.dir]);
    const bcx = (faceCar[0] + faceCar[2]) / 2 * sc, bcy = -(faceCar[1] + faceCar[3]) / 2 * sc;
    const a = angOf(c.dir);
    // rotate the car-space bounds centre by the heading (car +y down -> lot +y up)
    return {
        cx: c.px + bcx * Math.cos(a) + bcy * Math.sin(a),
        cy: c.py - bcx * Math.sin(a) + bcy * Math.cos(a),
        hw: (faceCar[2] - faceCar[0]) / 2 * sc, hh: (faceCar[3] - faceCar[1]) / 2 * sc,
        cos: Math.cos(a), sin: Math.sin(a),
    };
};
const corners = (r) => {
    const u = [r.cos, r.sin], v = [-r.sin, r.cos];
    return [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([sx, sy]) => [
        r.cx + u[0] * r.hw * sx + v[0] * r.hh * sy,
        r.cy + u[1] * r.hw * sx + v[1] * r.hh * sy,
    ]);
};
// full drawn bounds (canvas px) -> axis-aligned rect in lot local
const drawnRect = (c, C, sc) => {
    const { drawn } = carGeom(c.len <= 1 ? 1 : c.len <= 2 ? 2 : 3, HEAD[c.dir]);
    return [c.px + (drawn[0] - C / 2) * sc, c.py - (drawn[3] - C / 2) * sc,
            c.px + (drawn[2] - C / 2) * sc, c.py - (drawn[1] - C / 2) * sc];
};
// SAT for two oriented rects; returns separation (<0 = overlap depth)
const sep = (r1, r2) => {
    const pts1 = corners(r1), pts2 = corners(r2);
    const axes = [
        [r1.cos, r1.sin], [-r1.sin, r1.cos],
        [r2.cos, r2.sin], [-r2.sin, r2.cos],
    ];
    let best = -1e9;
    for (const ax of axes) {
        const proj = (pts) => pts.map(p => p[0] * ax[0] + p[1] * ax[1]);
        const a = proj(pts1), b = proj(pts2);
        best = Math.max(best, Math.min(...a) - Math.max(...b), Math.min(...b) - Math.max(...a));
    }
    return best; // max gap over axes; <=0 means intersect (depth)
};
const sat = (r1, r2, shrink = 2) => sep(r1, r2) <= shrink;
// True-shape separation: the actual rounded silhouette polygon (car space,
// y-down) rotated to the heading — corner radii pull the drawn body in from
// the rect's corners, so this measures real pixel clearance.
const polyOf = (c, sc) => {
    const a = angOf(c.dir);
    const pts = silPoly(c.len <= 1 ? 1 : c.len <= 2 ? 2 : 3, HEAD[c.dir]);
    return pts.map(([x, y]) => {
        const wy = -y;
        return [c.px + (x * Math.cos(a) - wy * Math.sin(a)) * sc,
                c.py + (x * Math.sin(a) + wy * Math.cos(a)) * sc];
    });
};
// same transform for the roof-arrow polygon
const arrowOf = (c, sc) => {
    const a = angOf(c.dir);
    const pts = arrowGeom(c.len <= 1 ? 1 : c.len <= 2 ? 2 : 3, HEAD[c.dir]);
    return pts.map(([x, y]) => {
        const wy = -y;
        return [c.px + (x * Math.cos(a) - wy * Math.sin(a)) * sc,
                c.py + (x * Math.sin(a) + wy * Math.cos(a)) * sc];
    });
};
const isDiagDir = (dir) => dir.includes('-');
const polySep = (p1, p2) => {
    const normals = (p) => p.map((a, i) => {
        const b = p[(i + 1) % p.length], ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey) || 1;
        return [-ey / l, ex / l];
    });
    let best = -1e9;
    for (const ax of [...normals(p1), ...normals(p2)]) {
        const pr = (pts) => pts.map(p => p[0] * ax[0] + p[1] * ax[1]);
        const a = pr(p1), b = pr(p2);
        best = Math.max(best, Math.min(...a) - Math.max(...b), Math.min(...b) - Math.max(...a));
    }
    return best;
};
const ptInRect = (p, r, pad) => p[0] >= r[0] - pad && p[0] <= r[2] + pad && p[1] >= r[1] - pad && p[1] <= r[3] + pad;

const HEAD = { right: 'r', up: 'u', down: 'd', left: 'l', 'up-right': 'ur', 'down-right': 'dr', 'up-left': 'ul', 'down-left': 'dl' };

/* ----------------------------------- run ----------------------------------- */
await send('Page.navigate', { url: `http://localhost:${PORT}/` });
await new Promise(r => setTimeout(r, 3000));
await evaljs(`localStorage.setItem('sandjam.save.v1', ${JSON.stringify(JSON.stringify({
    v: 1, unlocked: 200, completed: [], coins: 999,
    boosters: { spot: 0, shuffle: 0, lift: 0, swap: 0 }, giftedBoosters: ['spot', 'shuffle', 'lift', 'swap'],
    lives: 5, livesAt: Date.now(), dailyDay: Math.floor(Date.now() / 86400000), dailyStreak: 0,
    challengeDay: -1, sound: true, haptics: true,
}))})`);
await send('Page.reload', {});
for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 500));
    const ok = await evaljs(`${PRE} (()=>{const a=A();return a && a.levels && a.levels.length>0;})()`);
    if (ok) break;
    if (i === 39) { console.log('app never became ready'); process.exit(1); }
}

let fails = 0;
for (const lv of LEVELS) {
    await evaljs(`${PRE} A().play(${lv})`);
    await new Promise(r => setTimeout(r, 2200));
    const s = await evaljs(`${PRE} ${SNAP}`);
    const errs = [];
    const { cell, gridW, gridH, cars } = s;
    const panel = [-gridW / 2 - 16, -gridH / 2 - 16, gridW / 2 + 16, gridH / 2 + 16]; // lot-local
    const zoneY = s.zoneY; // grid node centred in zone -> lot-local + zoneY = root y

    const rects = new Map();
    for (const c of cars) {
        const model = c.len <= 1 ? 1 : c.len <= 2 ? 2 : 3;
        const C = CANVAS[model];
        const r = faceRect(c, C, c.sc);
        rects.set(c.id, r);
        const cells = cellsOf(c, cell, gridW, gridH);
        // (a) centre vs occupied-cells centroid
        const ccx = cells.reduce((a2, b) => a2 + (b[0] + b[2]) / 2, 0) / cells.length;
        const ccy = cells.reduce((a2, b) => a2 + (b[1] + b[3]) / 2, 0) / cells.length;
        const dc = Math.hypot(r.cx - ccx, r.cy - ccy);
        if (dc > 0.06 * cell) errs.push(`car ${c.id} centre off by ${dc.toFixed(1)} (> ${(0.06 * cell).toFixed(1)})`);
        // (b) every corner inside union of occupied cells + 0.08cell
        const pad = 0.08 * cell;
        for (const p of corners(r)) {
            if (!cells.some(cc => ptInRect(p, cc, pad))) {
                errs.push(`car ${c.id} corner (${p[0].toFixed(0)},${p[1].toFixed(0)}) outside cells+pad`);
            }
        }
        // (d) drawn bounds inside the panel
        const d = drawnRect(c, C, c.sc);
        if (d[0] < panel[0] - 0.5 || d[1] < panel[1] - 0.5 || d[2] > panel[2] + 0.5 || d[3] > panel[3] + 0.5) {
            errs.push(`car ${c.id} drawn bounds [${d.map(v => v.toFixed(0)).join(',')}] outside panel [${panel.map(v => v.toFixed(0)).join(',')}]`);
        }
    }
    // (c) pairwise collisions. Straight–straight pairs must keep the rect
    // margin; a pair involving a diagonal may overlap, but its true-shape
    // penetration is capped at 0.10*cell and no car may cover another's arrow.
    const rr = [...rects.entries()];
    let worstPen = Infinity, worstArrow = Infinity, diagPairs = 0;
    for (let i = 0; i < rr.length; i++) for (let j = i + 1; j < rr.length; j++) {
        const a = cars.find(c=>c.id===rr[i][0]), b = cars.find(c=>c.id===rr[j][0]);
        if (!isDiagDir(a.dir) && !isDiagDir(b.dir)) {
            if (sat(rr[i][1], rr[j][1])) {
                const ps = polySep(polyOf(a, a.sc), polyOf(b, b.sc));
                errs.push(`cars ${rr[i][0]}(${a.dir}@${a.x},${a.y} l${a.len}) & ${rr[j][0]}(${b.dir}@${b.x},${b.y} l${b.len}) rects ${sep(rr[i][1],rr[j][1]).toFixed(1)}px (need >2), drawn shapes ${ps.toFixed(1)}px apart`);
            }
            continue;
        }
        diagPairs++;
        const pa = polyOf(a, a.sc), pb = polyOf(b, b.sc);
        const ps = polySep(pa, pb);
        worstPen = Math.min(worstPen, ps);
        if (ps < -0.10 * cell) {
            errs.push(`cars ${a.id}(${a.dir}@${a.x},${a.y}) & ${b.id}(${b.dir}@${b.x},${b.y}) silhouettes penetrate ${(-ps).toFixed(1)}px > ${(0.10 * cell).toFixed(1)}`);
        }
        // no car's arrow may be covered by the other's silhouette
        const ca = polySep(arrowOf(a, a.sc), pb);
        const cb = polySep(arrowOf(b, b.sc), pa);
        worstArrow = Math.min(worstArrow, ca, cb);
        if (ca <= 0) errs.push(`car ${b.id}(${b.dir}) covers car ${a.id}'s arrow (${ca.toFixed(1)}px)`);
        if (cb <= 0) errs.push(`car ${a.id}(${a.dir}) covers car ${b.id}'s arrow (${cb.toFixed(1)}px)`);
    }
    // (e) panel between road bottom + 12 and dock top - 12 (root coords, y-up)
    const panelTop = zoneY + gridH / 2 + 16, panelBot = zoneY - gridH / 2 - 16;
    if (panelTop > s.roadBot - 12 + 0.5) errs.push(`panel top ${panelTop.toFixed(0)} within 12 of road bottom ${s.roadBot.toFixed(0)}`);
    if (panelBot < s.dockTop + 12 - 0.5) errs.push(`panel bottom ${panelBot.toFixed(0)} within 12 of dock top ${s.dockTop.toFixed(0)}`);

    const diagNote = diagPairs
        ? `, diag pairs ${diagPairs}: worst pen ${worstPen.toFixed(1)}px, worst arrow clearance ${worstArrow.toFixed(1)}px`
        : '';
    if (errs.length) { fails += errs.length; console.log(`L${lv}: FAIL (${errs.length})${diagNote}`); errs.slice(0, 12).forEach(e => console.log('   -', e)); }
    else console.log(`L${lv}: PASS (cell ${cell.toFixed(1)}, ${cars.length} cars, panel ${Math.round(gridW + 32)}x${Math.round(gridH + 32)}${diagNote})`);
}
console.log(fails ? `\n${fails} failures` : '\nALL PASS');
proc.kill();
process.exit(fails ? 1 : 0);
