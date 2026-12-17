// 三个童话场景：配色、地面贴图、装饰道具、障碍物
import * as THREE from 'three';
import { G, makeProp, mergeParts } from './materials.js';

export const THEME_LEN = 500; // 每个场景的长度（米）

export const THEMES = [
  {
    id: 'candy',
    name: '糖果王国',
    sub: '甜甜的风里飘着棉花糖',
    skyTop: '#ff9fd8', skyBot: '#ffe9cc', fog: '#ffd9e8', fogNear: 32, fogFar: 130,
    hemiSky: '#ffffff', hemiGround: '#ffb3d9', hemiI: 1.7, sun: '#fff1dc', sunI: 1.3,
    glow: '#fff6c0', stars: 0, ambient: '#ffffff',
    edge: '#ff8fc0',
    scale: [0, 2, 4, 5, 7, 9, 11], root: 72,
  },
  {
    id: 'forest',
    name: '月光蘑菇林',
    sub: '萤火虫为你点亮回家的路',
    skyTop: '#0d0a2c', skyBot: '#4c3190', fog: '#2e2263', fogNear: 22, fogFar: 115,
    hemiSky: '#a597ff', hemiGround: '#24305a', hemiI: 1.35, sun: '#c2cbff', sunI: 1.0,
    glow: '#eef0ff', stars: 1, ambient: '#d8ff7a',
    edge: '#9d7bff',
    scale: [0, 2, 3, 5, 7, 8, 10], root: 69,
  },
  {
    id: 'cloud',
    name: '云端天空城',
    sub: '踩着彩虹，跑向星星',
    skyTop: '#4fa9ff', skyBot: '#eaf7ff', fog: '#d6edff', fogNear: 32, fogFar: 130,
    hemiSky: '#ffffff', hemiGround: '#a8d6ff', hemiI: 1.7, sun: '#ffffff', sunI: 1.2,
    glow: '#fffbe0', stars: 0, ambient: '#ffffff',
    edge: '#ffd36e',
    scale: [0, 2, 4, 6, 7, 9, 11], root: 74,
  },
];

export function themeIndexAt(d) {
  return Math.max(0, Math.floor(d / THEME_LEN)) % THEMES.length;
}

/* ---------------- 程序化地面贴图 ---------------- */
function canvasTex(w, h, draw, repeatY) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, repeatY);
  t.anisotropy = 4;
  return t;
}

function dots(ctx, w, h, n, colors, rMin, rMax, seed = 1) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    ctx.arc(rnd() * w, rnd() * h, rMin + rnd() * (rMax - rMin), 0, Math.PI * 2);
    ctx.fill();
  }
}

// 跑道 3 条：贴图横向覆盖整条跑道（宽 6.9），分道线在 0.34 / 0.66
function laneDividers(ctx, w, h, color, kind) {
  ctx.fillStyle = color;
  for (const u of [0.34, 0.66]) {
    for (let y = 8; y < h; y += 32) {
      ctx.beginPath();
      if (kind === 'star') {
        const cx = u * w, cy = y + 8, r = 6;
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
          const rr = i % 2 ? r * 0.45 : r;
          ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
        }
      } else {
        ctx.arc(u * w, y + 8, 4.5, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }
}

export function makeTextures() {
  const track = {
    candy: canvasTex(256, 256, (ctx, w, h) => {
      for (let r = 0; r < 4; r++)
        for (let c = 0; c < 3; c++) {
          ctx.fillStyle = (r + c) % 2 ? '#ffe2ee' : '#fff5e8';
          ctx.fillRect((c * w) / 3, (r * h) / 4, w / 3, h / 4);
        }
      dots(ctx, w, h, 50, ['#ff9ac8', '#9ad9ff', '#ffe27a', '#b9f5b0'], 1.5, 3, 7);
      laneDividers(ctx, w, h, '#ff7fb6', 'dot');
    }, 4),
    forest: canvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#3b3168';
      ctx.fillRect(0, 0, w, h);
      let s = 3;
      const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let r = 0; r < 6; r++)
        for (let c = 0; c < 4; c++) {
          const off = r % 2 ? 32 : 0;
          ctx.fillStyle = ['#5b4c94', '#544587', '#62529e'][Math.floor(rnd() * 3)];
          const x = c * 64 + off - 28, y = r * 43 + 3;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(x + 3, y, 58, 38, 10);
          else ctx.rect(x + 3, y, 58, 38);
          ctx.fill();
        }
      laneDividers(ctx, w, h, '#7ff3ff', 'dot');
    }, 4),
    cloud: canvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#d9eeff';
      ctx.lineWidth = 6;
      for (let y = 0; y < h; y += 64) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 8) ctx.lineTo(x, y + 20 + Math.sin(x / 20) * 8);
        ctx.stroke();
      }
      laneDividers(ctx, w, h, '#ffc94d', 'star');
    }, 4),
  };
  const side = {
    candy: canvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#b9f0cc';
      ctx.fillRect(0, 0, w, h);
      dots(ctx, w, h, 90, ['#ffffff', '#ffb6d9', '#fff3a6'], 2, 5, 11);
    }, 3),
    forest: canvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#243a5e';
      ctx.fillRect(0, 0, w, h);
      dots(ctx, w, h, 40, ['#2d4a70', '#1e3354'], 10, 24, 5);
      dots(ctx, w, h, 40, ['#9ffcff', '#d9ff7a'], 1, 2.2, 9);
    }, 3),
    cloud: canvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#e6f4ff';
      ctx.fillRect(0, 0, w, h);
      dots(ctx, w, h, 60, ['#ffffff', '#f4faff'], 10, 26, 13);
    }, 3),
  };
  return { track, side };
}

/* ---------------- 道具模板 ---------------- */
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const PASTEL = ['#ff8fc7', '#8fd6ff', '#ffd66b', '#b48cff', '#7ee8b0', '#ff9f80'];
const RAINBOW = ['#ff6b8b', '#ffa45c', '#ffe066', '#7ee38f', '#6cc6ff', '#a88bff'];

function torusArc(r, tube, arc = Math.PI) {
  return new THREE.TorusGeometry(r, tube, 8, 28, arc);
}

function lollipop(color) {
  const h = rnd(2.4, 3.6);
  return makeProp([
    { g: G.cyl, c: '#ffffff', p: [0, h / 2, 0], s: [0.07, h, 0.07] },
    { g: G.cyl, c: color, p: [0, h, 0], r: [Math.PI / 2, 0, 0], s: [0.85, 0.2, 0.85] },
    { g: G.torus, c: '#ffffff', p: [0, h, 0.11], s: [0.55, 0.55, 0.5] },
    { g: G.torus, c: '#ffffff', p: [0, h, 0.11], s: [0.27, 0.27, 0.5] },
    { g: G.torus, c: '#ffffff', p: [0, h, -0.11], s: [0.55, 0.55, 0.5] },
  ]);
}

function candyCane(h = 2.6, color = '#ff4f7b') {
  const parts = [];
  const n = 7;
  for (let i = 0; i < n; i++) {
    parts.push({ g: G.cyl, c: i % 2 ? '#ffffff' : color, p: [0, (h / n) * (i + 0.5), 0], s: [0.13, h / n, 0.13] });
  }
  parts.push({ g: torusArc(0.38, 0.13), c: color, p: [0.38, h, 0] });
  return parts;
}

function cupcake() {
  const wrap = new THREE.CylinderGeometry(1, 0.75, 1, 14);
  const c = pick(PASTEL);
  const parts = [
    { g: wrap, c: '#f6c48f', p: [0, 0.6, 0], s: 1.2 },
    { g: G.sphere, c, p: [0, 1.25, 0], s: [1.3, 0.85, 1.3] },
    { g: G.sphere, c: '#ffffff', p: [0, 1.85, 0], s: [0.75, 0.5, 0.75] },
    { g: G.sphere, c: '#ff3d5e', p: [0, 2.35, 0], s: 0.24 },
  ];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    parts.push({ g: G.box, c: pick(PASTEL), p: [Math.cos(a) * 0.9, 1.6, Math.sin(a) * 0.9], r: [0, a, 0.6], s: [0.25, 0.07, 0.07] });
  }
  return makeProp(parts);
}

function gumdrop() {
  return makeProp([
    { g: G.hemi, c: pick(PASTEL), s: [rnd(0.5, 0.8), rnd(0.8, 1.2), rnd(0.5, 0.8)] },
  ]);
}

function cottonTree() {
  const c1 = pick(['#ffb6dc', '#b8e4ff', '#e2c8ff']);
  const h = rnd(2, 3);
  return makeProp([
    { g: G.cyl, c: '#fff4e6', p: [0, h / 2, 0], s: [0.1, h, 0.1] },
    { g: G.sphere, c: c1, p: [0, h + 0.4, 0], s: 1.0 },
    { g: G.sphere, c: c1, p: [0.7, h + 0.1, 0.2], s: 0.7 },
    { g: G.sphere, c: c1, p: [-0.65, h + 0.2, -0.1], s: 0.75 },
    { g: G.sphere, c: '#ffffff', p: [0.2, h + 1.1, 0.2], s: 0.45 },
  ]);
}

function donut() {
  const c = pick(['#ff8fc7', '#8b5a3c', '#b48cff']);
  return makeProp([
    { g: G.torus, c: '#f1b874', p: [0, 1.05, 0], s: [0.8, 0.8, 1.2] },
    { g: G.torus, c, p: [0, 1.05, 0.12], s: [0.82, 0.82, 0.9] },
  ]);
}

function glowMushroom(scale = 1, capColor) {
  const cap = capColor || pick(['#62f5ff', '#ff7ae6', '#b78bff', '#9dff8a']);
  const h = 1.3 * scale;
  const glow = [{ g: G.hemi, c: cap, p: [0, h, 0], s: [1.0 * scale, 0.65 * scale, 1.0 * scale] }];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    glow.push({ g: G.sphere, c: '#ffffff', p: [Math.cos(a) * 0.55 * scale, h + 0.42 * scale, Math.sin(a) * 0.55 * scale], s: 0.11 * scale });
  }
  return makeProp([{ g: G.cyl, c: '#e8dcff', p: [0, h / 2, 0], s: [0.22 * scale, h, 0.22 * scale] }], glow);
}

function darkTree() {
  const h = rnd(3, 4.5);
  const lit = [
    { g: G.cyl, c: '#3b2a55', p: [0, h / 2, 0], s: [0.28, h, 0.28] },
    { g: G.cone, c: '#1e4a63', p: [0, h * 0.55, 0], s: [1.7, 2.2, 1.7] },
    { g: G.cone, c: '#245a73', p: [0, h * 0.78, 0], s: [1.35, 1.8, 1.35] },
    { g: G.cone, c: '#2b6c86', p: [0, h, 0], s: [1.0, 1.5, 1.0] },
  ];
  const glow = [];
  for (let i = 0; i < 5; i++) {
    const a = rnd(0, Math.PI * 2);
    glow.push({ g: G.sphere, c: pick(['#fff27a', '#9ffcff']), p: [Math.cos(a) * 1.1, h * rnd(0.5, 0.8), Math.sin(a) * 1.1], s: 0.1 });
  }
  return makeProp(lit, glow);
}

function crystals() {
  const glow = [];
  const c = pick(['#7ff3ff', '#d18bff', '#ff9ee8']);
  for (let i = 0; i < 4; i++) {
    glow.push({ g: G.octa, c, p: [rnd(-0.5, 0.5), 0.5, rnd(-0.5, 0.5)], r: [rnd(-0.3, 0.3), rnd(0, 3), rnd(-0.3, 0.3)], s: [0.25, rnd(0.6, 1.2), 0.25] });
  }
  return makeProp([{ g: G.hemi, c: '#3a3366', s: [0.8, 0.3, 0.8] }], glow);
}

function cloudPuff(color = '#ffffff', scale = 1) {
  const parts = [];
  const n = 5;
  for (let i = 0; i < n; i++) {
    parts.push({ g: G.sphere, c: color, p: [(i - (n - 1) / 2) * 0.55 * scale, (0.5 + Math.sin((i / (n - 1)) * Math.PI) * 0.35) * scale, rnd(-0.2, 0.2)], s: (0.5 + Math.sin((i / (n - 1)) * Math.PI) * 0.3) * scale });
  }
  return parts;
}

function tower(h = 4, small = false) {
  const roof = pick(['#ff9ec7', '#8fc8ff', '#c7a4ff']);
  const roofH = small ? 0.9 : 1.7;
  const lit = [
    { g: G.cyl, c: '#fff7fb', p: [0, h / 2, 0], s: [0.9, h, 0.9] },
    { g: G.cyl, c: '#ffe9f3', p: [0, h + 0.1, 0], s: [1.05, 0.25, 1.05] },
    { g: G.cone, c: roof, p: [0, h + 0.1 + roofH / 2, 0], s: [1.1, roofH, 1.1] },
  ];
  if (!small) {
    lit.push({ g: G.cyl, c: '#cfa86b', p: [0, h + 2.1, 0], s: [0.03, 0.6, 0.03] });
    lit.push({ g: G.box, c: '#ffd36e', p: [0.2, h + 2.25, 0], s: [0.4, 0.25, 0.03] });
  } else {
    lit.push({ g: G.sphere, c: '#ffd36e', p: [0, h + roofH + 0.15, 0], s: 0.13 });
  }
  for (let i = 0; i < 3; i++) {
    lit.push({ g: G.box, c: '#6b7fd6', p: [Math.sin(i * 2.1) * 0.86, h * (0.35 + i * 0.2), Math.cos(i * 2.1) * 0.86], r: [0, i * 2.1, 0], s: [0.25, 0.4, 0.08] });
  }
  return makeProp(lit);
}

function rainbowDecor() {
  const glow = RAINBOW.map((c, i) => ({ g: torusArc(3.2 - i * 0.22, 0.12), c, p: [0, 0, 0] }));
  const lit = [...cloudPuff('#ffffff', 1.1).map((p) => ({ ...p, p: [p.p[0] - 2.7, p.p[1] - 0.6, p.p[2]] })), ...cloudPuff('#ffffff', 1.1).map((p) => ({ ...p, p: [p.p[0] + 2.7, p.p[1] - 0.6, p.p[2]] }))];
  return makeProp(lit, glow);
}

function floatIsland() {
  return makeProp([
    { g: G.cone, c: '#c79a6b', p: [0, -0.9, 0], r: [Math.PI, 0, 0], s: [1.6, 1.8, 1.6] },
    { g: G.cyl, c: '#9be3a0', p: [0, 0.05, 0], s: [1.65, 0.25, 1.65] },
    { g: G.cyl, c: '#8a6a4a', p: [0.4, 0.6, 0], s: [0.09, 1.0, 0.09] },
    { g: G.sphere, c: '#ffb6dc', p: [0.4, 1.3, 0], s: 0.5 },
    { g: G.sphere, c: '#ffffff', p: [-0.6, 0.35, 0.3], s: 0.3 },
  ]);
}

function starSparkle() {
  return makeProp([], [{ g: G.octa, c: '#fff3a0', s: [0.3, 0.5, 0.15] }]);
}

// 装饰工厂：返回 { tpl, y, far } —— far 表示可以放远一点的大型背景
export const DECOR = {
  candy: [
    { w: 3, make: () => lollipop(pick(PASTEL)) },
    { w: 2, make: () => makeProp(candyCane(rnd(2.2, 3.2), pick(['#ff4f7b', '#4fb8ff', '#3fcf8e']))) },
    { w: 2, make: cupcake, big: true },
    { w: 2, make: gumdrop },
    { w: 2, make: cottonTree },
    { w: 1, make: donut },
  ],
  forest: [
    { w: 4, make: () => glowMushroom(rnd(0.6, 1.3)) },
    { w: 3, make: darkTree, big: true },
    { w: 2, make: crystals },
    { w: 1, make: () => glowMushroom(rnd(2.0, 2.8)), big: true },
  ],
  cloud: [
    { w: 4, make: () => makeProp(cloudPuff('#ffffff', rnd(1, 1.8))) },
    { w: 2, make: () => tower(rnd(3, 5)), big: true },
    { w: 1, make: rainbowDecor, big: true },
    { w: 2, make: floatIsland, y: [2.5, 6], big: true },
    { w: 2, make: starSparkle, y: [1.5, 4] },
  ],
};

// 预生成一批变体，运行时只做复用
export function buildDecorLibrary() {
  const lib = {};
  for (const key of Object.keys(DECOR)) {
    lib[key] = [];
    for (const def of DECOR[key]) {
      const variants = [];
      for (let i = 0; i < 3; i++) variants.push(def.make());
      lib[key].push({ ...def, variants });
    }
  }
  return lib;
}

export function pickDecor(list) {
  const total = list.reduce((s, d) => s + d.w, 0);
  let r = Math.random() * total;
  for (const d of list) {
    if ((r -= d.w) <= 0) return d;
  }
  return list[0];
}

/* ---------------- 障碍物 ----------------
 * low   : 矮障碍，需要跳过        碰撞体 y ∈ [0, 0.75]
 * high  : 高横杆，需要下滑钻过    碰撞体 y ∈ [0.9, 2.4]
 * block : 大障碍，需要换道        碰撞体 y ∈ [0, 2.4]
 */
export const OBSTACLE_BOX = {
  low: { hw: 0.85, hd: 0.3, y0: 0, y1: 0.72 },
  high: { hw: 0.95, hd: 0.25, y0: 0.9, y1: 2.4 },
  block: { hw: 0.9, hd: 0.85, y0: 0, y1: 2.4 },
  pit: { hw: 0.8, hd: 0.7, y0: -1, y1: 0.06, pit: true }, // 坑：只有贴地时才会掉进去
  roll: { hw: 0.45, hd: 0.38, y0: 0, y1: 0.68 }, // 迎面滚来的球：跳过或换道
  sway: { hw: 0.6, hd: 0.45, y0: 0, y1: 2.2 }, // 左右游走：看准时机绕开
};

export const OBSTACLE_TYPES = ['low', 'high', 'block', 'pit', 'roll', 'sway'];

// 尺寸门：彩虹拱门 + 门板（门板贴图在 world.js 里按需求体型画）
OBSTACLE_BOX.gate = { hw: 0.9, hd: 0.3, y0: 0, y1: 3.2 };
export function buildGate() {
  const lit = [];
  for (const sx of [-1, 1]) {
    lit.push({ g: G.cyl, c: '#fff7fb', p: [sx * 1.0, 1.3, 0], s: [0.16, 2.6, 0.16] });
    lit.push({ g: G.sphere, c: '#ffd36e', p: [sx * 1.0, 2.7, 0], s: 0.2 });
    lit.push({ g: G.cyl, c: '#ffe9f3', p: [sx * 1.0, 0.08, 0], s: [0.24, 0.16, 0.24] });
  }
  const glow = RAINBOW.map((c, i) => ({ g: torusArc(1.12 - i * 0.07, 0.04), c, p: [0, 2.55, 0] }));
  return makeProp(lit, glow);
}

// 甜点守卫：站在每道彩虹门前、横跨三条跑道的巨大甜点。脚下有三个拱洞
OBSTACLE_BOX.guard = { hw: 3.6, hd: 1.0, y0: 0, y1: 5 };
export function buildGuardian(theme) {
  const leg = { candy: '#fff0f6', forest: '#efe4ff', cloud: '#ffffff' }[theme];
  const slab = { candy: '#ff9fc7', forest: '#8b6bd6', cloud: '#9fd3ff' }[theme];
  const lit = [];
  for (const x of [-3.3, -1.1, 1.1, 3.3]) {
    lit.push({ g: G.cyl, c: leg, p: [x, 0.95, 0], s: [0.26, 1.9, 0.26] });
    lit.push({ g: G.sphere, c: slab, p: [x, 1.95, 0], s: [0.34, 0.2, 0.34] });
  }
  lit.push({ g: G.box, c: slab, p: [0, 2.15, 0], s: [7.6, 0.5, 2.0] });
  const glow = [];
  if (theme === 'candy') {
    // 三层草莓蛋糕
    lit.push({ g: G.cyl, c: '#fff6ea', p: [0, 2.9, 0], s: [3.2, 1.0, 1.5] });
    lit.push({ g: G.cyl, c: '#ff8fc7', p: [0, 3.45, 0], s: [3.25, 0.12, 1.55] });
    lit.push({ g: G.cyl, c: '#fff6ea', p: [0, 3.85, 0], s: [2.2, 0.8, 1.1] });
    lit.push({ g: G.cyl, c: '#ff8fc7', p: [0, 4.28, 0], s: [2.25, 0.12, 1.12] });
    for (let i = 0; i < 5; i++) lit.push({ g: G.sphere, c: '#ff3d5e', p: [-1.6 + i * 0.8, 4.45, 0.3 * ((i % 2) - 0.5)], s: 0.2 });
    for (const x of [-0.6, 0.6]) {
      lit.push({ g: G.cyl, c: '#8fd6ff', p: [x, 4.75, 0], s: [0.06, 0.5, 0.06] });
      glow.push({ g: G.sphere, c: '#ffe066', p: [x, 5.05, 0], s: [0.08, 0.14, 0.08] });
    }
  } else if (theme === 'forest') {
    // 焦糖布丁
    lit.push({ g: G.cyl, c: '#f6d58a', p: [0, 3.2, 0], s: [2.6, 1.6, 1.3] });
    lit.push({ g: G.cyl, c: '#9a5a2a', p: [0, 4.05, 0], s: [2.5, 0.2, 1.25] });
    lit.push({ g: G.sphere, c: '#fffaf0', p: [0, 4.25, 0], s: [0.6, 0.3, 0.4] });
    lit.push({ g: G.sphere, c: '#ff3d5e', p: [0, 4.55, 0], s: 0.18 });
    for (let i = 0; i < 6; i++) glow.push({ g: G.sphere, c: '#62f5ff', p: [-2.8 + i * 1.12, 2.15, 1.02], s: 0.09 });
  } else {
    // 棉花糖云
    for (const [x, y, r, c] of [[-1.8, 3.0, 1.0, '#ffffff'], [0, 3.4, 1.3, '#ffd6ea'], [1.8, 3.0, 1.0, '#ffffff'], [-0.9, 4.1, 0.8, '#e9dcff'], [0.9, 4.1, 0.8, '#ffffff']]) {
      lit.push({ g: G.sphere, c, p: [x, y, 0], s: [r, r * 0.85, r * 0.75] });
    }
  }
  // 守卫的脸：在平台正面，朝着小猫
  const fy = 2.15;
  glow.push({ g: G.sphere, c: '#2b1d3a', p: [-0.7, fy + 0.05, 1.01], s: [0.16, 0.2, 0.04] });
  glow.push({ g: G.sphere, c: '#2b1d3a', p: [0.7, fy + 0.05, 1.01], s: [0.16, 0.2, 0.04] });
  glow.push({ g: G.sphere, c: '#ffffff', p: [-0.65, fy + 0.12, 1.04], s: 0.05 });
  glow.push({ g: G.sphere, c: '#ffffff', p: [0.75, fy + 0.12, 1.04], s: 0.05 });
  glow.push({ g: torusArc(0.22, 0.05), c: '#2b1d3a', p: [0, fy - 0.1, 1.01], r: [0, 0, Math.PI] });
  glow.push({ g: G.sphere, c: '#ff8fb5', p: [-1.2, fy - 0.08, 1.0], s: [0.22, 0.12, 0.03] });
  glow.push({ g: G.sphere, c: '#ff8fb5', p: [1.2, fy - 0.08, 1.0], s: [0.22, 0.12, 0.03] });
  return makeProp(lit, glow);
}

/* ---------------- 甜点 Boss ----------------
 * 每个 Boss 由 3 层组成（从下到上），每被巨猫撞一次，最上面的一层飞走，3 次打败。
 * 脸在最下面一层的正面（+z，朝着小猫）。
 */
function bossFace(y, z, w = 0.5) {
  return [
    { g: G.sphere, c: '#ffffff', p: [-w, y, z], s: [0.22, 0.26, 0.06] },
    { g: G.sphere, c: '#ffffff', p: [w, y, z], s: [0.22, 0.26, 0.06] },
    { g: G.sphere, c: '#2b1d3a', p: [-w + 0.03, y - 0.03, z + 0.05], s: [0.12, 0.16, 0.04] },
    { g: G.sphere, c: '#2b1d3a', p: [w - 0.03, y - 0.03, z + 0.05], s: [0.12, 0.16, 0.04] },
    { g: G.sphere, c: '#ffffff', p: [-w - 0.02, y + 0.04, z + 0.08], s: 0.04 },
    { g: G.sphere, c: '#ffffff', p: [w - 0.06, y + 0.04, z + 0.08], s: 0.04 },
    // 坏坏的眉毛
    { g: G.box, c: '#2b1d3a', p: [-w, y + 0.32, z + 0.02], r: [0, 0, -0.35], s: [0.36, 0.07, 0.04] },
    { g: G.box, c: '#2b1d3a', p: [w, y + 0.32, z + 0.02], r: [0, 0, 0.35], s: [0.36, 0.07, 0.04] },
    // 大嘴
    { g: G.sphere, c: '#6b2140', p: [0, y - 0.45, z], s: [0.36, 0.18, 0.05] },
    { g: G.box, c: '#ffffff', p: [-0.12, y - 0.36, z + 0.03], s: [0.1, 0.08, 0.02] },
    { g: G.box, c: '#ffffff', p: [0.12, y - 0.36, z + 0.03], s: [0.1, 0.08, 0.02] },
  ];
}

export const BOSS_INFO = {
  cake: { name: '千层蛋糕怪', theme: 'candy', attack: '扔糖球' },
  pudding: { name: '布丁幽灵', theme: 'forest', attack: '留下黏黏的布丁' },
  cloud: { name: '棉花糖云怪', theme: 'cloud', attack: '丢下云团' },
};

export function buildBoss(type) {
  if (type === 'cake') {
    const L0 = [
      ...candyCane(1.3, '#ff4f7b').map((p) => ({ ...p, p: [p.p[0] - 0.7, p.p[1], p.p[2]] })),
      ...candyCane(1.3, '#ff4f7b').map((p) => ({ ...p, p: [-p.p[0] + 0.7, p.p[1], p.p[2]], r: [0, Math.PI, 0] })),
      { g: G.cyl, c: '#fff6ea', p: [0, 1.85, 0], s: [1.6, 1.1, 1.5] },
      { g: G.cyl, c: '#ff8fc7', p: [0, 2.42, 0], s: [1.65, 0.14, 1.55] },
    ];
    const L1 = [
      { g: G.cyl, c: '#ffe0a8', p: [0, 2.95, 0], s: [1.2, 0.9, 1.1] },
      { g: G.cyl, c: '#8a5236', p: [0, 3.42, 0], s: [1.24, 0.12, 1.14] },
    ];
    const L2 = [
      { g: G.cyl, c: '#fff6ea', p: [0, 3.85, 0], s: [0.85, 0.75, 0.8] },
      { g: G.cyl, c: '#ff8fc7', p: [0, 4.25, 0], s: [0.88, 0.1, 0.82] },
      { g: G.sphere, c: '#ff3d5e', p: [0, 4.5, 0], s: 0.25 },
    ];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      L1.push({ g: G.sphere, c: '#ff3d5e', p: [Math.cos(a) * 1.0, 3.5, Math.sin(a) * 0.95], s: 0.15 });
    }
    return { layers: [makeProp(L0, bossFace(1.9, 1.5)), makeProp(L1), makeProp(L2, [{ g: G.sphere, c: '#ffe066', p: [0.3, 4.75, 0], s: [0.07, 0.12, 0.07] }])], float: 0 };
  }
  if (type === 'pudding') {
    const glow0 = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      glow0.push({ g: G.sphere, c: '#e6dcff', p: [Math.cos(a) * 1.2, 0.6, Math.sin(a) * 1.0], s: 0.42 });
    }
    glow0.push({ g: G.cyl, c: '#e6dcff', p: [0, 1.2, 0], s: [1.35, 1.2, 1.2] });
    const L0 = makeProp([], [...glow0, ...bossFace(1.4, 1.22, 0.45)]);
    const L1 = makeProp([{ g: G.cyl, c: '#f6d58a', p: [0, 2.35, 0], s: [1.25, 1.1, 1.1] }], [{ g: G.sphere, c: '#62f5ff', p: [-0.9, 2.2, 0.7], s: 0.1 }, { g: G.sphere, c: '#62f5ff', p: [0.9, 2.5, 0.7], s: 0.1 }]);
    const L2 = makeProp([
      { g: G.cyl, c: '#9a5a2a', p: [0, 3.0, 0], s: [1.15, 0.25, 1.05] },
      { g: G.sphere, c: '#fffaf0', p: [0, 3.25, 0], s: [0.55, 0.3, 0.5] },
      { g: G.sphere, c: '#ff3d5e', p: [0, 3.6, 0], s: 0.2 },
    ]);
    return { layers: [L0, L1, L2], float: 0.4 };
  }
  // 棉花糖云怪
  const puff = (list, c) => list.map(([x, y, z, r]) => ({ g: G.sphere, c, p: [x, y, z], s: r }));
  const L0 = makeProp(puff([[0, 1.3, 0, 1.2], [-1.1, 1.1, 0, 0.9], [1.1, 1.1, 0, 0.9], [0, 0.6, 0.4, 0.8]], '#ffffff'), bossFace(1.4, 1.15));
  const L1 = makeProp(puff([[-0.8, 2.2, -0.1, 0.75], [0.8, 2.2, -0.1, 0.75], [0, 2.35, 0.1, 0.8]], '#ffd6ea'));
  const L2 = makeProp(puff([[0, 3.0, 0, 0.65], [-0.5, 2.9, 0, 0.45], [0.5, 2.9, 0, 0.45]], '#e9dcff'), [
    { g: G.octa, c: '#ffe066', p: [0.9, 3.2, 0.3], r: [0, 0, 0.5], s: [0.12, 0.45, 0.06] },
  ]);
  return { layers: [L0, L1, L2], float: 0.8 };
}

// 布丁幽灵留下的黏黏布丁：踩到会减速，不扣血
OBSTACLE_BOX.goo = { hw: 0.9, hd: 0.9, y0: -1, y1: 0.15, goo: true };
export function buildGoo() {
  const glow = [];
  for (let i = 0; i < 5; i++) glow.push({ g: G.hemi, c: '#ffe7a8', p: [rnd(-0.5, 0.5), 0.02, rnd(-0.5, 0.5)], s: rnd(0.06, 0.12) });
  return makeProp([
    { g: G.cyl, c: '#d39a4a', p: [0, 0.02, 0], s: [0.9, 0.04, 0.85] },
    { g: G.cyl, c: '#9a5a2a', p: [0.2, 0.04, 0.1], s: [0.5, 0.04, 0.4] },
  ], glow);
}

// 怪兽猫出现时，路边逃跑的糖果小人
export function buildNpc(theme, i) {
  const c = [
    { candy: '#ff8fc7', forest: '#7ee8b0', cloud: '#ffffff' },
    { candy: '#8fd6ff', forest: '#ff9fe8', cloud: '#ffd6ea' },
    { candy: '#ffd66b', forest: '#c9b8ff', cloud: '#bfe8ff' },
  ][i % 3][theme];
  return makeProp([
    { g: G.hemi, c, p: [0, 0.18, 0], s: [0.32, 0.5, 0.32] },
    { g: G.sphere, c: '#3b2a55', p: [-0.12, 0.08, 0], s: [0.07, 0.1, 0.07] },
    { g: G.sphere, c: '#3b2a55', p: [0.12, 0.08, 0], s: [0.07, 0.1, 0.07] },
  ], [
    { g: G.sphere, c: '#2b1d3a', p: [-0.1, 0.45, 0.27], s: [0.04, 0.06, 0.02] },
    { g: G.sphere, c: '#2b1d3a', p: [0.1, 0.45, 0.27], s: [0.04, 0.06, 0.02] },
    // 惊吓的 O 型嘴
    { g: G.torus, c: '#2b1d3a', p: [0, 0.32, 0.28], s: [0.04, 0.05, 0.05] },
  ]);
}

// 猫洞：一串小拱门组成的通道，只有小猫、圆猫钻得进去
export const HOLE_LEN = 12;
OBSTACLE_BOX.hole = { hw: 0.9, hd: 0.4, y0: 0, y1: 1.8 };
export function buildHole(theme) {
  const col = { candy: '#ffb6dc', forest: '#7ee8b0', cloud: '#ffffff' }[theme];
  const col2 = { candy: '#ff7fb6', forest: '#62f5ff', cloud: '#8fd6ff' }[theme];
  const lit = [];
  const n = 5;
  for (let i = 0; i < n; i++) {
    const z = -(i / (n - 1)) * HOLE_LEN;
    lit.push({ g: torusArc(0.95, 0.12), c: i % 2 ? col : col2, p: [0, 0.15, z] });
    for (const sx of [-1, 1]) lit.push({ g: G.cyl, c: i % 2 ? col : col2, p: [sx * 0.95, 0.08, z], s: [0.12, 0.16, 0.12] });
  }
  // 入口的猫耳朵招牌
  for (const sx of [-1, 1]) lit.push({ g: G.cone, c: col2, p: [sx * 0.55, 1.25, 0], r: [0, 0, -sx * 0.35], s: [0.22, 0.35, 0.12] });
  lit.push({ g: G.box, c: '#fff7fb', p: [0, 1.22, 0.05], s: [0.9, 0.26, 0.06] });
  const glow = [
    { g: G.sphere, c: '#3b2a55', p: [-0.15, 1.24, 0.09], s: [0.035, 0.045, 0.01] },
    { g: G.sphere, c: '#3b2a55', p: [0.15, 1.24, 0.09], s: [0.035, 0.045, 0.01] },
    { g: G.sphere, c: '#ff8fb5', p: [0, 1.19, 0.09], s: [0.03, 0.02, 0.01] },
  ];
  // 地上一条闪亮的小路，提示"这里有好东西"
  for (let i = 0; i < 10; i++) glow.push({ g: G.octa, c: '#fff3a0', p: [0, 0.03, -i * 1.3], r: [Math.PI / 2, 0, 0], s: [0.06, 0.06, 0.01] });
  return makeProp(lit, glow);
}

// 第一次遇到新障碍时的提示
export const OBSTACLE_NAMES = {
  candy: { pit: '巧克力泥潭，跳过去！', roll: '滚滚糖球来啦！', sway: '果冻精灵在晃悠~' },
  forest: { pit: '星空裂缝，跳过去！', roll: '刺刺栗子滚过来了！', sway: '萤火幽灵飘来飘去~' },
  cloud: { pit: '云朵破洞，跳过去！', roll: '彩虹球滚过来了！', sway: '云朵绵羊在散步~' },
};

/* ---- 新障碍的公共零件 ---- */
const RING = new THREE.TorusGeometry(0.375, 0.035, 8, 32);
const _q = new THREE.Quaternion();
const _eu = new THREE.Euler();
const _up = new THREE.Vector3(0, 1, 0);
// 让圆锥 / 圆柱沿某个方向朝外
function along(dir) {
  _q.setFromUnitVectors(_up, dir.clone().normalize());
  _eu.setFromQuaternion(_q);
  return [_eu.x, _eu.y, _eu.z];
}
function fibDirs(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.399963;
    out.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
  }
  return out;
}
function pitBase(fill, rim, extras = []) {
  return [
    { g: G.cyl, c: fill, p: [0, 0.0, 0], s: [0.88, 0.03, 0.8] },
    { g: G.torus, c: rim, p: [0, 0.03, 0], r: [Math.PI / 2, 0, 0], s: [0.95, 0.88, 0.3] },
    ...extras,
  ];
}
// 可爱的脸：一对眼睛 + 笑嘴 + 腮红（朝向 +z，也就是朝着小猫）
function face(y, z, spread = 0.18, size = 1) {
  return [
    { g: G.sphere, c: '#2b1d3a', p: [-spread, y, z], s: [0.06 * size, 0.075 * size, 0.04] },
    { g: G.sphere, c: '#2b1d3a', p: [spread, y, z], s: [0.06 * size, 0.075 * size, 0.04] },
    { g: G.sphere, c: '#ffffff', p: [-spread + 0.02, y + 0.03, z + 0.03], s: 0.02 * size },
    { g: G.sphere, c: '#ffffff', p: [spread + 0.02, y + 0.03, z + 0.03], s: 0.02 * size },
    { g: torusArc(0.06 * size, 0.014), c: '#2b1d3a', p: [0, y - 0.07, z], r: [0, 0, Math.PI] },
    { g: G.sphere, c: '#ff8fb5', p: [-spread - 0.08, y - 0.07, z - 0.02], s: [0.05, 0.03, 0.02] },
    { g: G.sphere, c: '#ff8fb5', p: [spread + 0.08, y - 0.07, z - 0.02], s: [0.05, 0.03, 0.02] },
  ];
}

function candyObstacles() {
  const low = () => {
    const parts = [
      { g: G.box, c: '#8a5236', p: [0, 0.33, 0], s: [1.8, 0.66, 0.45] },
      { g: G.box, c: '#fff0f6', p: [0, 0.7, 0], s: [1.86, 0.14, 0.5] },
    ];
    for (let i = 0; i < 6; i++) parts.push({ g: G.box, c: pick(PASTEL), p: [-0.75 + i * 0.3, 0.79, rnd(-0.12, 0.12)], r: [0, rnd(0, 3), 0], s: [0.16, 0.05, 0.05] });
    for (let i = 0; i < 3; i++) parts.push({ g: G.box, c: '#6d3f29', p: [-0.6 + i * 0.6, 0.33, 0.235], s: [0.05, 0.5, 0.02] });
    return makeProp(parts);
  };
  const high = () => {
    const parts = [
      ...candyCane(2.4).map((p) => ({ ...p, p: [p.p[0] - 0.98, p.p[1], p.p[2]] })),
      ...candyCane(2.4, '#ff4f7b').map((p) => ({ ...p, p: [-p.p[0] + 0.98, p.p[1], p.p[2]], r: [0, Math.PI, 0] })),
    ];
    for (let i = 0; i < 6; i++) parts.push({ g: G.box, c: i % 2 ? '#ffffff' : '#ff86b8', p: [-0.83 + i * 0.333, 1.2, 0], s: [0.333, 0.5, 0.3] });
    parts.push({ g: G.torus, c: '#ff4f7b', p: [-0.22, 1.62, 0.05], r: [0, 0, 0.5], s: [0.2, 0.15, 0.4] });
    parts.push({ g: G.torus, c: '#ff4f7b', p: [0.22, 1.62, 0.05], r: [0, 0, -0.5], s: [0.2, 0.15, 0.4] });
    return makeProp(parts);
  };
  const block = () => {
    const c = pick(['#8fd6ff', '#b48cff', '#7ee8b0', '#ffd66b']);
    return makeProp([
      { g: G.box, c, p: [0, 0.95, 0], s: [1.75, 1.9, 1.6] },
      { g: G.box, c: '#ff4f7b', p: [0, 0.95, 0], s: [0.32, 1.94, 1.64] },
      { g: G.box, c: '#ff4f7b', p: [0, 0.95, 0], s: [1.79, 1.94, 0.32] },
      { g: G.torus, c: '#ff4f7b', p: [-0.3, 2.05, 0], r: [0, 0, 0.6], s: [0.32, 0.26, 0.5] },
      { g: G.torus, c: '#ff4f7b', p: [0.3, 2.05, 0], r: [0, 0, -0.6], s: [0.32, 0.26, 0.5] },
    ]);
  };
  const pit = () => {
    const extras = [];
    for (let i = 0; i < 5; i++) extras.push({ g: G.sphere, c: '#a8673f', p: [rnd(-0.5, 0.5), 0.02, rnd(-0.45, 0.45)], s: [rnd(0.08, 0.16), 0.02, rnd(0.05, 0.1)] });
    for (let i = 0; i < 3; i++) extras.push({ g: G.hemi, c: '#7d4529', p: [rnd(-0.4, 0.4), 0.0, rnd(-0.4, 0.4)], s: rnd(0.06, 0.1) });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      extras.push({ g: G.box, c: pick(PASTEL), p: [Math.cos(a) * 0.95, 0.1, Math.sin(a) * 0.88], r: [0, -a, 0.3], s: [0.14, 0.04, 0.04] });
    }
    return makeProp(pitBase('#5a2e18', '#ffc2dc', extras));
  };
  const roll = () => {
    const c = pick(['#ff6fae', '#6cc6ff', '#ffb347']);
    const parts = [
      { g: G.sphereHi, c, s: 0.38 },
      { g: RING, c: '#ffffff' },
      { g: RING, c: '#ffffff', r: [0, Math.PI / 2, 0] },
    ];
    for (const d of fibDirs(10)) parts.push({ g: G.sphere, c: pick(PASTEL), p: [d.x * 0.36, d.y * 0.36, d.z * 0.36], s: 0.055 });
    return makeProp(parts);
  };
  const sway = () => {
    const c = pick(['#7ee8b0', '#ff9fc7', '#a88bff']);
    return makeProp([
      { g: G.sphereHi, c, p: [0, 0.72, 0], s: [0.68, 0.72, 0.58] },
      { g: G.sphere, c: '#ffffff', p: [-0.22, 1.12, 0.25], s: [0.12, 0.08, 0.06] },
      { g: G.sphere, c, p: [-0.42, 1.25, 0], s: 0.17 },
      { g: G.sphere, c, p: [0.42, 1.25, 0], s: 0.17 },
      { g: G.cyl, c: '#ffffff', p: [0, 0.05, 0], s: [0.66, 0.1, 0.56] },
      ...face(0.82, 0.56),
    ]);
  };
  return { low, high, block, pit, roll, sway };
}

function forestObstacles() {
  const low = () => {
    const lit = [
      { g: G.cyl, c: '#7a5642', p: [0, 0.38, 0], r: [0, 0, Math.PI / 2], s: [0.38, 1.85, 0.38] },
      { g: G.cyl, c: '#d8b48c', p: [0.93, 0.38, 0], r: [0, 0, Math.PI / 2], s: [0.3, 0.02, 0.3] },
      { g: G.cyl, c: '#d8b48c', p: [-0.93, 0.38, 0], r: [0, 0, Math.PI / 2], s: [0.3, 0.02, 0.3] },
    ];
    const glow = [
      { g: G.hemi, c: '#62f5ff', p: [-0.4, 0.72, 0], s: [0.18, 0.12, 0.18] },
      { g: G.hemi, c: '#ff7ae6', p: [0.3, 0.72, 0.05], s: [0.14, 0.1, 0.14] },
    ];
    return makeProp(lit, glow);
  };
  const high = () => {
    const lit = [
      { g: G.cyl, c: '#3b2a55', p: [-1.0, 1.2, 0], s: [0.14, 2.4, 0.14] },
      { g: G.cyl, c: '#3b2a55', p: [1.0, 1.2, 0], s: [0.14, 2.4, 0.14] },
      { g: G.cyl, c: '#4a3566', p: [0, 1.25, 0], r: [0, 0, Math.PI / 2], s: [0.2, 2.1, 0.2] },
      { g: G.sphere, c: '#2b6c86', p: [-1.0, 2.45, 0], s: 0.35 },
      { g: G.sphere, c: '#2b6c86', p: [1.0, 2.45, 0], s: 0.35 },
    ];
    const glow = [];
    for (let i = 0; i < 7; i++) {
      glow.push({ g: G.sphere, c: i % 2 ? '#9dff8a' : '#62f5ff', p: [-0.85 + i * 0.28, 1.02 + (i % 2) * 0.05, 0.05], s: [0.1, 0.13, 0.1] });
    }
    return makeProp(lit, glow);
  };
  const block = () => {
    const cap = pick(['#ff6fa8', '#b78bff', '#ff8f5a']);
    const glow = [{ g: G.hemi, c: cap, p: [0, 1.45, 0], s: [1.15, 0.95, 1.15] }];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      glow.push({ g: G.sphere, c: '#fff6ff', p: [Math.cos(a) * 0.7, 1.95, Math.sin(a) * 0.7], s: 0.14 });
    }
    glow.push({ g: G.sphere, c: '#fff6ff', p: [0, 2.38, 0], s: 0.16 });
    return makeProp([{ g: G.cyl, c: '#efe4ff', p: [0, 0.75, 0], s: [0.5, 1.5, 0.5] }], glow);
  };
  const pit = () => {
    const glow = [];
    for (let i = 0; i < 9; i++) glow.push({ g: G.octa, c: pick(['#ffffff', '#9ffcff', '#fff3a0']), p: [rnd(-0.55, 0.55), 0.025, rnd(-0.5, 0.5)], r: [Math.PI / 2, 0, rnd(0, 3)], s: [0.04, 0.04, 0.005] });
    for (let i = 0; i < 4; i++) {
      const a = rnd(0, Math.PI * 2);
      glow.push({ g: G.hemi, c: pick(['#62f5ff', '#ff7ae6']), p: [Math.cos(a) * 0.95, 0.08, Math.sin(a) * 0.88], s: [0.1, 0.08, 0.1] });
    }
    glow.push({ g: G.torus, c: '#62f5ff', p: [0, 0.05, 0], r: [Math.PI / 2, 0, 0], s: [0.97, 0.9, 0.12] });
    return makeProp(pitBase('#0b0820', '#2b6c86'), glow);
  };
  const roll = () => {
    const parts = [{ g: G.sphereHi, c: '#8a5a3c', s: 0.3 }];
    for (const d of fibDirs(22)) parts.push({ g: G.cone, c: '#5a3a26', p: [d.x * 0.33, d.y * 0.33, d.z * 0.33], r: along(d), s: [0.06, 0.16, 0.06] });
    parts.push({ g: G.sphere, c: '#c9a27a', p: [0, 0.27, 0], s: [0.16, 0.06, 0.16] });
    return makeProp(parts);
  };
  const sway = () => {
    const c = pick(['#e6dcff', '#c9f7ff', '#ffd9f3']);
    const glow = [
      { g: G.sphereHi, c, p: [0, 1.25, 0], s: [0.52, 0.55, 0.48] },
      { g: G.cone, c, p: [0, 0.82, 0], s: [0.52, 0.7, 0.48] },
    ];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      glow.push({ g: G.sphere, c, p: [Math.cos(a) * 0.4, 0.5, Math.sin(a) * 0.36], s: 0.14 });
    }
    glow.push({ g: G.sphere, c: '#fff3a0', p: [0.55, 1.05, 0.1], s: 0.12 });
    return makeProp([{ g: G.cyl, c: '#8a6a4a', p: [0.5, 1.2, 0.1], r: [0, 0, 0.6], s: [0.02, 0.35, 0.02] }], [...glow, ...face(1.28, 0.47, 0.15)]);
  };
  return { low, high, block, pit, roll, sway };
}

function cloudObstacles() {
  const low = () => {
    const parts = cloudPuff('#9aa6c8', 0.95).map((p) => ({ ...p, s: p.s * 0.85, p: [p.p[0], p.p[1] * 0.75, p.p[2]] }));
    const glow = [{ g: G.octa, c: '#ffe066', p: [0.2, 0.25, 0.3], r: [0, 0, 0.4], s: [0.08, 0.22, 0.05] }];
    return makeProp(parts, glow);
  };
  const high = () => {
    const lit = [
      ...cloudPuff('#ffffff', 0.5).map((p) => ({ ...p, p: [p.p[0] - 1.05, p.p[1] * 2.2, p.p[2]] })),
      ...cloudPuff('#ffffff', 0.5).map((p) => ({ ...p, p: [p.p[0] + 1.05, p.p[1] * 2.2, p.p[2]] })),
    ];
    const glow = RAINBOW.slice(0, 5).map((c, i) => ({ g: G.box, c, p: [0, 1.4 - i * 0.1, 0], s: [2.0, 0.1, 0.25] }));
    return makeProp(lit, glow);
  };
  const block = () => tower(1.75, true);
  const pit = () => {
    const extras = [{ g: G.cyl, c: '#bfe4ff', p: [0, 0.01, 0], s: [0.5, 0.03, 0.45] }];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      extras.push({ g: G.sphere, c: '#ffffff', p: [Math.cos(a) * 0.92, 0.06, Math.sin(a) * 0.85], s: rnd(0.16, 0.24) });
    }
    return makeProp(pitBase('#6db8ff', '#ffffff', extras));
  };
  const roll = () => {
    // 彩虹沙滩球：竖向彩色瓣，从任何角度看都很醒目
    const parts = RAINBOW.map((c, i) => ({
      g: new THREE.SphereGeometry(0.38, 6, 12, (i / 6) * Math.PI * 2, Math.PI / 3),
      c,
    }));
    parts.push({ g: G.sphere, c: '#ffffff', p: [0, 0.37, 0], s: [0.1, 0.03, 0.1] });
    parts.push({ g: G.sphere, c: '#ffffff', p: [0, -0.37, 0], s: [0.1, 0.03, 0.1] });
    return makeProp(parts);
  };
  const sway = () => {
    const lit = [];
    for (const [x, y, z, r] of [[0, 0.75, 0, 0.42], [-0.32, 0.72, 0.05, 0.3], [0.32, 0.72, 0.05, 0.3], [0, 0.98, -0.05, 0.32], [-0.18, 0.6, -0.25, 0.3], [0.2, 0.62, -0.25, 0.3]]) {
      lit.push({ g: G.sphere, c: '#ffffff', p: [x, y, z], s: r });
    }
    lit.push({ g: G.sphereHi, c: '#5a4c6e', p: [0, 0.82, 0.42], s: [0.24, 0.26, 0.22] });
    lit.push({ g: G.sphere, c: '#5a4c6e', p: [-0.27, 0.9, 0.38], r: [0, 0, 0.8], s: [0.12, 0.06, 0.05] });
    lit.push({ g: G.sphere, c: '#5a4c6e', p: [0.27, 0.9, 0.38], r: [0, 0, -0.8], s: [0.12, 0.06, 0.05] });
    for (const [x, z] of [[-0.22, 0.2], [0.22, 0.2], [-0.22, -0.25], [0.22, -0.25]]) {
      lit.push({ g: G.cyl, c: '#5a4c6e', p: [x, 0.2, z], s: [0.06, 0.4, 0.06] });
    }
    const glow = [
      { g: G.sphere, c: '#ffffff', p: [-0.09, 0.86, 0.62], s: [0.05, 0.06, 0.03] },
      { g: G.sphere, c: '#ffffff', p: [0.09, 0.86, 0.62], s: [0.05, 0.06, 0.03] },
      { g: G.sphere, c: '#2b1d3a', p: [-0.09, 0.85, 0.645], s: 0.028 },
      { g: G.sphere, c: '#2b1d3a', p: [0.09, 0.85, 0.645], s: 0.028 },
      { g: G.sphere, c: '#ff8fb5', p: [-0.15, 0.76, 0.6], s: [0.04, 0.025, 0.02] },
      { g: G.sphere, c: '#ff8fb5', p: [0.15, 0.76, 0.6], s: [0.04, 0.025, 0.02] },
    ];
    return makeProp(lit, glow);
  };
  return { low, high, block, pit, roll, sway };
}

export function buildObstacleLibrary() {
  const sets = { candy: candyObstacles(), forest: forestObstacles(), cloud: cloudObstacles() };
  const lib = {};
  for (const k of Object.keys(sets)) {
    lib[k] = {};
    for (const type of OBSTACLE_TYPES) {
      lib[k][type] = [sets[k][type](), sets[k][type](), sets[k][type]()];
    }
  }
  return lib;
}

/* ---------------- 收集物 ---------------- */
// 小鱼干：鱼形轮廓挤出 + 圆润倒角，背深腹浅的渐变，带鳍、鳃线、鳞片、大眼睛和腮红
const LOW_SPHERE = new THREE.SphereGeometry(1, 8, 6);
const smallArc = (r, tube, arc) => new THREE.TorusGeometry(r, tube, 3, 6, arc);
function buildFish() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.42, 0.0);
  shape.bezierCurveTo(-0.4, 0.17, -0.18, 0.27, 0.04, 0.2);
  shape.bezierCurveTo(0.14, 0.16, 0.2, 0.09, 0.25, 0.05);
  shape.lineTo(0.43, 0.21);
  shape.quadraticCurveTo(0.47, 0.14, 0.38, 0.0);
  shape.quadraticCurveTo(0.47, -0.14, 0.43, -0.21);
  shape.lineTo(0.25, -0.05);
  shape.bezierCurveTo(0.2, -0.09, 0.14, -0.16, 0.04, -0.19);
  shape.bezierCurveTo(-0.18, -0.25, -0.4, -0.16, -0.42, 0.0);
  const depth = 0.1;
  const body = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.05, bevelSegments: 3, curveSegments: 8,
  });
  body.translate(0, 0, -depth / 2);
  body.computeVertexNormals();

  const finShape = new THREE.Shape();
  finShape.moveTo(-0.1, 0);
  finShape.quadraticCurveTo(0.02, 0.16, 0.16, 0.12);
  finShape.quadraticCurveTo(0.1, 0.04, 0.12, -0.02);
  const fin = new THREE.ExtrudeGeometry(finShape, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 1, curveSegments: 4 });
  fin.translate(0, 0, -0.01);

  const back = new THREE.Color('#ffa621');
  const belly = new THREE.Color('#fff2a6');
  const tail = new THREE.Color('#ff7d3b');
  const tmp = new THREE.Color();
  const bodyColor = (x, y, z, c) => {
    const k = THREE.MathUtils.smoothstep(y, -0.2, 0.18);
    c.copy(belly).lerp(back, k);
    const tk = THREE.MathUtils.smoothstep(x, 0.18, 0.42);
    c.lerp(tmp.copy(tail), tk * 0.85);
  };

  const zS = 0.118; // 身体侧面（含倒角）的位置
  const lit = [
    { g: body, c: '#ffffff', colorFn: bodyColor },
    { g: fin, c: '#ff9b2f', p: [-0.02, 0.17, 0], r: [0, 0, -0.15] },
    { g: fin, c: '#ffb347', p: [0.0, -0.16, 0], r: [Math.PI, 0, 0.25], s: [0.7, 0.7, 1] },
  ];
  const glow = [];
  for (const side of [-1, 1]) {
    const z = side * zS;
    const rotY = side > 0 ? 0 : Math.PI;
    // 鳃线
    lit.push({ g: smallArc(0.11, 0.013, Math.PI * 0.75), c: '#f08a16', p: [-0.25, 0, z], r: [0, rotY, -Math.PI * 0.375] });
    // 鳞片
    for (const [x, y] of [[-0.03, 0.04], [0.07, 0.07], [0.07, -0.03]]) {
      lit.push({ g: smallArc(0.045, 0.011, Math.PI * 0.8), c: '#f5a01e', p: [x, y, z - side * 0.012], r: [0, rotY, -Math.PI * 0.4] });
    }
    // 眼睛：眼白 + 瞳孔 + 高光
    glow.push({ g: LOW_SPHERE, c: '#ffffff', p: [-0.26, 0.06, z], s: [0.065, 0.07, 0.03] });
    glow.push({ g: LOW_SPHERE, c: '#2b1d3a', p: [-0.27, 0.055, z + side * 0.02], s: [0.042, 0.048, 0.02] });
    glow.push({ g: LOW_SPHERE, c: '#ffffff', p: [-0.285, 0.075, z + side * 0.035], s: 0.014 });
    // 腮红
    glow.push({ g: LOW_SPHERE, c: '#ff8fa8', p: [-0.31, -0.06, z - side * 0.01], s: [0.035, 0.02, 0.01] });
    // 嘴
    lit.push({ g: smallArc(0.025, 0.009, Math.PI), c: '#c2571a', p: [-0.39, -0.03, z - side * 0.04], r: [0, rotY, Math.PI] });
  }
  return { lit: mergeParts(lit), glow: mergeParts(glow), outline: body };
}

export function buildPickups() {
  const fish = buildFish();
  const yarn = makeProp([
    { g: G.sphere, c: '#ff7fb6', s: 0.42 },
    { g: G.torus, c: '#ffc2dc', r: [0.3, 0, 0], s: [0.42, 0.42, 0.25] },
    { g: G.torus, c: '#ffc2dc', r: [1.2, 0.6, 0], s: [0.42, 0.42, 0.25] },
    { g: G.torus, c: '#ffc2dc', r: [0, 1.3, 0.4], s: [0.42, 0.42, 0.25] },
    { g: G.cyl, c: '#ff7fb6', p: [0.35, -0.4, 0], r: [0, 0, 0.8], s: [0.03, 0.5, 0.03] },
  ]);
  const heart = makeProp([], [
    { g: G.sphere, c: '#ff4f7b', p: [-0.17, 0.08, 0], s: [0.23, 0.23, 0.16] },
    { g: G.sphere, c: '#ff4f7b', p: [0.17, 0.08, 0], s: [0.23, 0.23, 0.16] },
    { g: G.cone, c: '#ff4f7b', p: [0, -0.2, 0], r: [0, 0, Math.PI], s: [0.38, 0.42, 0.16] },
    { g: G.sphere, c: '#ffd0de', p: [-0.22, 0.16, 0.12], s: 0.06 },
  ]);
  const bubbleStar = makeProp([], [{ g: G.octa, c: '#fff3a0', s: [0.2, 0.3, 0.12] }]);

  // 金铃铛：小鱼干翻倍
  const bellBody = new THREE.LatheGeometry(
    [[0.02, 0.3], [0.12, 0.28], [0.2, 0.18], [0.24, 0.0], [0.3, -0.15], [0.32, -0.2], [0.0, -0.2]].map(([x, y]) => new THREE.Vector2(x, y)),
    18
  );
  const bell = makeProp([
    { g: bellBody, c: '#ffcf3a' },
    { g: G.cyl, c: '#f0a81c', p: [0, -0.17, 0], s: [0.31, 0.05, 0.31] },
    { g: G.sphere, c: '#b9771b', p: [0, -0.24, 0], s: 0.07 },
    { g: G.torus, c: '#ff4f6e', p: [-0.14, 0.38, 0], r: [0, 0, 0.5], s: [0.12, 0.09, 0.3] },
    { g: G.torus, c: '#ff4f6e', p: [0.14, 0.38, 0], r: [0, 0, -0.5], s: [0.12, 0.09, 0.3] },
    { g: G.sphere, c: '#ff4f6e', p: [0, 0.36, 0], s: 0.06 },
  ], [{ g: G.sphere, c: '#ffffff', p: [-0.1, 0.08, 0.2], s: [0.05, 0.09, 0.03] }]);

  // 猫薄荷：几片叶子 + 淡紫色小花
  const nipLit = [{ g: G.cyl, c: '#4f9d4a', p: [0, -0.05, 0], s: [0.03, 0.5, 0.03] }];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    nipLit.push({ g: G.sphere, c: i % 2 ? '#7ee06a' : '#5cc95a', p: [Math.cos(a) * 0.17, -0.05 + (i % 2) * 0.12, Math.sin(a) * 0.17], r: [0, -a, 0.9], s: [0.2, 0.06, 0.11] });
  }
  const nipGlow = [];
  for (let i = 0; i < 7; i++) {
    nipGlow.push({ g: G.sphere, c: i % 2 ? '#d9b8ff' : '#f2e2ff', p: [rnd(-0.07, 0.07), 0.22 + i * 0.035, rnd(-0.07, 0.07)], s: 0.06 });
  }
  const catnip = makeProp(nipLit, nipGlow);

  // 天使翅膀：二段跳
  const wingParts = [];
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      wingParts.push({ g: G.sphere, c: i === 2 ? '#ffe27a' : '#ffffff', p: [sx * (0.12 + i * 0.09), 0.08 - i * 0.05, 0], r: [0, 0, sx * (-0.9 - i * 0.35)], s: [0.08, 0.28 - i * 0.05, 0.03] });
    }
  }
  const wings = makeProp([], [
    ...wingParts,
    { g: G.torus, c: '#ffe27a', p: [0, 0.34, 0], r: [Math.PI / 2, 0, 0], s: [0.15, 0.15, 0.25] },
    { g: G.sphere, c: '#cfeaff', s: 0.1 },
  ]);

  // 纸箱：挡一次伤害（猫猫最爱的纸箱）
  const box = makeProp([
    { g: G.box, c: '#c99a62', p: [0, 0, 0], s: [0.5, 0.36, 0.4] },
    { g: G.box, c: '#b88a55', p: [0, 0.24, 0.27], r: [-0.9, 0, 0], s: [0.5, 0.02, 0.22] },
    { g: G.box, c: '#b88a55', p: [0, 0.24, -0.27], r: [0.9, 0, 0], s: [0.5, 0.02, 0.22] },
    { g: G.box, c: '#f2e2b8', p: [0, 0, 0.002], s: [0.12, 0.37, 0.41] },
    { g: G.sphere, c: '#8a5a3c', p: [0.14, 0.02, 0.205], s: [0.05, 0.05, 0.01] },
    { g: G.sphere, c: '#8a5a3c', p: [0.1, 0.09, 0.205], s: [0.025, 0.025, 0.01] },
    { g: G.sphere, c: '#8a5a3c', p: [0.16, 0.1, 0.205], s: [0.025, 0.025, 0.01] },
    { g: G.sphere, c: '#8a5a3c', p: [0.21, 0.07, 0.205], s: [0.025, 0.025, 0.01] },
  ]);

  // 鱼罐头：前方下一场鱼雨
  const can = makeProp([
    { g: G.cyl, c: '#d9dde8', p: [0, 0, 0], s: [0.28, 0.32, 0.28] },
    { g: G.cyl, c: '#5bb6ff', p: [0, 0, 0], s: [0.285, 0.2, 0.285] },
    { g: G.cyl, c: '#eef1f8', p: [0, 0.165, 0], s: [0.25, 0.02, 0.25] },
    { g: G.torus, c: '#b8bfd0', p: [0.08, 0.19, 0], r: [Math.PI / 2, 0, 0], s: [0.08, 0.08, 0.15] },
  ], [
    { g: G.sphere, c: '#ffc93c', p: [0, 0, 0.27], s: [0.12, 0.06, 0.03] },
    { g: G.cone, c: '#ff9d2e', p: [0.14, 0, 0.27], r: [0, 0, Math.PI / 2], s: [0.06, 0.07, 0.02] },
  ]);

  // 牛奶瓶：变身用的特殊食物，喝够了就变成大猫
  const bottle = new THREE.LatheGeometry(
    [[0, -0.26], [0.15, -0.26], [0.18, -0.22], [0.18, 0.04], [0.15, 0.12], [0.09, 0.19], [0.08, 0.26], [0, 0.26]].map(([x, y]) => new THREE.Vector2(x, y)),
    18
  );
  const milk = makeProp([
    { g: bottle, c: '#fffdf8' },
    { g: G.cyl, c: '#8fd0ff', p: [0, -0.07, 0], s: [0.185, 0.13, 0.185] },
    { g: G.cyl, c: '#ff7fb6', p: [0, 0.285, 0], s: [0.095, 0.06, 0.095] },
    { g: G.cyl, c: '#ffffff', p: [0, 0.32, 0], s: [0.07, 0.02, 0.07] },
  ], [
    // 标签上的猫爪印
    { g: G.sphere, c: '#ff7fb6', p: [0, -0.09, 0.186], s: [0.04, 0.032, 0.01] },
    { g: G.sphere, c: '#ff7fb6', p: [-0.04, -0.04, 0.18], s: 0.014 },
    { g: G.sphere, c: '#ff7fb6', p: [0, -0.03, 0.186], s: 0.014 },
    { g: G.sphere, c: '#ff7fb6', p: [0.04, -0.04, 0.18], s: 0.014 },
    { g: G.sphere, c: '#ffffff', p: [-0.1, 0.02, 0.15], s: [0.025, 0.08, 0.01] },
  ]);

  // 小点心：每个场景一种造型（糖果王国马卡龙 / 蘑菇林星星饼干 / 天空城小甜甜圈）
  const snack = {
    candy: [0, 1, 2].map((i) => {
      const c = ['#ff9fc7', '#8fd6ff', '#b9f5b0'][i];
      return makeProp([
        { g: G.sphere, c, p: [0, 0.1, 0], s: [0.26, 0.11, 0.26] },
        { g: G.sphere, c, p: [0, -0.1, 0], s: [0.26, 0.11, 0.26] },
        { g: G.cyl, c: '#fff6ea', p: [0, 0, 0], s: [0.23, 0.09, 0.23] },
      ], [{ g: G.sphere, c: '#ffffff', p: [-0.1, 0.16, 0.12], s: [0.06, 0.03, 0.03] }]);
    }),
    forest: [0, 1, 2].map((i) => {
      const star = new THREE.Shape();
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 + Math.PI / 2;
        const r = k % 2 ? 0.13 : 0.3;
        if (k === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      const g = new THREE.ExtrudeGeometry(star, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 2 });
      g.translate(0, 0, -0.04);
      const icing = ['#9ffcff', '#ffb6f0', '#fff3a0'][i];
      return makeProp([{ g, c: '#e9b878' }], [
        { g: G.sphere, c: icing, p: [0, 0, 0.1], s: [0.12, 0.12, 0.02] },
        { g: G.sphere, c: '#ffffff', p: [0.12, 0.1, 0.09], s: 0.025 },
        { g: G.sphere, c: '#ffffff', p: [-0.1, -0.08, 0.09], s: 0.02 },
      ]);
    }),
    cloud: [0, 1, 2].map((i) => {
      const icing = ['#ff9fc7', '#c7a4ff', '#8fd6ff'][i];
      const parts = [
        { g: G.torus, c: '#f1c487', s: [0.24, 0.24, 0.4] },
        { g: G.torus, c: icing, p: [0, 0, 0.04], s: [0.245, 0.245, 0.3] },
      ];
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        parts.push({ g: G.box, c: ['#ffffff', '#ffe066', '#7ee38f'][k % 3], p: [Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0.12], r: [0, 0, a], s: [0.06, 0.02, 0.02] });
      }
      return makeProp(parts);
    }),
  };

  // 金色大蛋糕：直接升一档
  const cakeParts = [
    { g: G.cyl, c: '#ffd24a', p: [0, -0.12, 0], s: [0.36, 0.22, 0.36] },
    { g: G.cyl, c: '#fff3c4', p: [0, 0.0, 0], s: [0.37, 0.04, 0.37] },
    { g: G.cyl, c: '#ffc23a', p: [0, 0.13, 0], s: [0.26, 0.2, 0.26] },
    { g: G.cyl, c: '#fff3c4', p: [0, 0.24, 0], s: [0.27, 0.04, 0.27] },
    { g: G.sphere, c: '#ff3d5e', p: [0, 0.33, 0], s: 0.08 },
  ];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    cakeParts.push({ g: G.sphere, c: '#fffaf0', p: [Math.cos(a) * 0.33, 0.02, Math.sin(a) * 0.33], s: 0.05 });
  }
  const cake = makeProp([], cakeParts);

  /* ---- 形态美食：吃到会获得 6 秒的特殊形态 ---- */
  // 棉花糖 → 气球猫
  const marsh = makeProp([
    { g: G.cyl, c: '#ffd6ea', p: [-0.14, 0.0, 0], s: [0.16, 0.3, 0.16] },
    { g: G.cyl, c: '#ffffff', p: [0.14, 0.04, 0.02], s: [0.16, 0.3, 0.16] },
    { g: G.cyl, c: '#cdeaff', p: [0, -0.06, -0.12], s: [0.15, 0.28, 0.15] },
    { g: G.cyl, c: '#e9dcff', p: [0, 0.24, 0], r: [Math.PI / 2, 0, 0.4], s: [0.13, 0.25, 0.13] },
  ], [{ g: G.sphere, c: '#ffffff', p: [-0.18, 0.12, 0.15], s: [0.04, 0.07, 0.02] }]);
  // 冰淇淋 → 雪球猫
  const ice = makeProp([
    { g: G.cone, c: '#e9b878', p: [0, -0.2, 0], r: [Math.PI, 0, 0], s: [0.2, 0.5, 0.2] },
    { g: G.sphere, c: '#bfe8ff', p: [0, 0.1, 0], s: 0.22 },
    { g: G.sphere, c: '#ffc2dc', p: [0, 0.3, 0], s: 0.19 },
    { g: G.sphere, c: '#fffaf0', p: [0, 0.46, 0], s: 0.15 },
    { g: G.sphere, c: '#ff3d5e', p: [0, 0.62, 0], s: 0.06 },
  ], [
    { g: G.box, c: '#7ee38f', p: [0.1, 0.32, 0.17], r: [0, 0, 0.6], s: [0.06, 0.02, 0.02] },
    { g: G.box, c: '#ffe066', p: [-0.08, 0.14, 0.2], r: [0, 0, -0.5], s: [0.06, 0.02, 0.02] },
    { g: G.box, c: '#6cc6ff', p: [-0.05, 0.36, 0.16], r: [0, 0, 1.2], s: [0.06, 0.02, 0.02] },
  ]);
  // 辣椒 → 喷火猫
  const chiliParts = [];
  for (let i = 0; i < 7; i++) {
    const f = i / 6;
    chiliParts.push({ g: G.sphere, c: '#ff3b2f', p: [Math.sin(f * 2.2) * 0.18, 0.28 - f * 0.55, 0], s: 0.15 - f * 0.08 });
  }
  chiliParts.push({ g: G.cyl, c: '#3fae4a', p: [0, 0.38, 0], r: [0, 0, 0.3], s: [0.04, 0.16, 0.04] });
  chiliParts.push({ g: G.sphere, c: '#3fae4a', p: [0.02, 0.3, 0], s: [0.12, 0.05, 0.12] });
  const chili = makeProp(chiliParts, [{ g: G.sphere, c: '#ffd0c8', p: [-0.06, 0.25, 0.12], s: [0.03, 0.07, 0.02] }]);
  // 果冻 → 弹弹猫
  const jelly = makeProp([
    { g: G.cyl, c: '#fff6ea', p: [0, -0.24, 0], s: [0.32, 0.05, 0.32] },
  ], [
    { g: G.hemi, c: '#7ee8b0', p: [0, -0.22, 0], s: [0.28, 0.45, 0.28] },
    { g: G.hemi, c: '#b9f5d6', p: [0, -0.22, 0], s: [0.2, 0.36, 0.2] },
    { g: G.sphere, c: '#ff3d5e', p: [0, 0.26, 0], s: 0.07 },
    { g: G.sphere, c: '#ffffff', p: [-0.1, 0.05, 0.2], s: [0.04, 0.09, 0.02] },
  ]);

  return { fish, yarn, heart, bubbleStar, bell, catnip, wings, box, can, milk, snack, cake, marsh, ice, chili, jelly };
}

// 主题切换处的彩虹传送门
export function buildPortal() {
  const glow = RAINBOW.map((c, i) => ({ g: torusArc(5.0 - i * 0.24, 0.13), c, p: [0, 0, 0] }));
  const lit = [
    ...cloudPuff('#ffffff', 1.4).map((p) => ({ ...p, p: [p.p[0] - 4.6, p.p[1] - 0.5, p.p[2]] })),
    ...cloudPuff('#ffffff', 1.4).map((p) => ({ ...p, p: [p.p[0] + 4.6, p.p[1] - 0.5, p.p[2]] })),
  ];
  return makeProp(lit, glow);
}
