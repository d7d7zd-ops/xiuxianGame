// 世界：循环地面、两侧装饰、障碍物 / 收集物 / 传送门的生成与回收
import * as THREE from 'three';
import { curve, gradientMap, instantiate, vcBright, vcGlow } from './materials.js';
import {
  THEMES, THEME_LEN, themeIndexAt, makeTextures, buildDecorLibrary, pickDecor,
  buildObstacleLibrary, buildPickups, buildPortal, OBSTACLE_BOX, buildGate, buildHole, HOLE_LEN, buildGuardian,
  buildGoo, buildNpc,
} from './themes.js';

export const LANE_X = [-2.2, 0, 2.2];
const TILE_LEN = 20;
const TILE_COUNT = 9;
const TRACK_W = 6.9;
const ROLL_SPEED = 5; // 滚球自己的速度（叠加在世界速度上迎面而来）
const ROLL_Y = 0.4;
// 节奏：背景音乐 112 BPM，关卡按"拍"来排
export const BEAT = 60 / 112;
const HALF_BEAT = BEAT / 2;
// 美食：饱腹值
export const FOOD_VALUE = { snack: 8, milk: 35, cake: 100 };
const FOOD_HALO = { snack: '#ffb6dc', milk: '#4fb8ff', cake: '#ffd24a' };
export const POWER_COLORS = {
  heart: '#ff4f7b', bell: '#ffd24a', box: '#e0a865',
  marsh: '#ffb6dc', ice: '#8fd6ff', chili: '#ff5a3c', jelly: '#7ee8b0', can: '#5bb6ff',
};
// 5 种形态美食
export const FORMS = ['marsh', 'ice', 'chili', 'jelly', 'can'];
export const VIEW_AHEAD = 135;

const rnd = (a, b) => a + Math.random() * (b - a);
const rndi = (n) => Math.floor(Math.random() * n);
const pick = (a) => a[rndi(a.length)];

export class World {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    scene.add(this.root);

    this.tex = makeTextures();
    for (const t of Object.values(this.tex.side)) t.repeat.set(8, 4);
    this.decorLib = buildDecorLibrary();
    this.obsLib = buildObstacleLibrary();
    this.pick = buildPickups();
    this.portalTpl = buildPortal();
    this.pools = new Map();
    this.haloGeo = new THREE.RingGeometry(0.45, 0.62, 32);
    this.gateTpl = buildGate();
    this.holeTpl = { candy: buildHole('candy'), forest: buildHole('forest'), cloud: buildHole('cloud') };
    this.guardTpl = { candy: buildGuardian('candy'), forest: buildGuardian('forest'), cloud: buildGuardian('cloud') };
    this.gooTpl = buildGoo();
    this.npcTpl = {};
    for (const th of ['candy', 'forest', 'cloud']) this.npcTpl[th] = [0, 1, 2].map((i) => buildNpc(th, i));
    this.npcs = [];
    this.doorGeo = new THREE.PlaneGeometry(1.84, 2.5);
    this.doorTex = { 2: this.makeDoorTex(2), 3: this.makeDoorTex(3) };
    this.fishOutlineMat = curve(new THREE.MeshBasicMaterial({ color: '#fff6d2', side: THREE.BackSide }));

    this.buildTiles();
    this.reset();
  }

  // 尺寸门的门板：画着需要的体型
  makeDoorTex(req) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 348;
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 348);
    grad.addColorStop(0, req === 2 ? 'rgba(255,214,120,0.92)' : 'rgba(255,140,190,0.92)');
    grad.addColorStop(1, req === 2 ? 'rgba(255,170,60,0.92)' : 'rgba(200,110,255,0.92)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(8, 8, 240, 332, 28);
    else ctx.rect(8, 8, 240, 332);
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    // 大猫头剪影
    const cx = 128, cy = 150, r = req === 2 ? 62 : 78;
    ctx.fillStyle = '#2b1d3a';
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.95, cy - r * 0.2);
    ctx.lineTo(cx - r * 0.75, cy - r * 1.15);
    ctx.lineTo(cx - r * 0.25, cy - r * 0.75);
    ctx.lineTo(cx + r * 0.25, cy - r * 0.75);
    ctx.lineTo(cx + r * 0.75, cy - r * 1.15);
    ctx.lineTo(cx + r * 0.95, cy - r * 0.2);
    ctx.arc(cx, cy, r, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.38, cy - r * 0.05, r * 0.16, r * 0.2, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + r * 0.38, cy - r * 0.05, r * 0.16, r * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px "ZCOOL KuaiLe", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(req === 2 ? '大猫' : '巨猫', 128, 290);
    ctx.font = 'bold 30px "PingFang SC", sans-serif';
    ctx.fillText('才能撞开', 128, 326);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  /* ---------- 对象池 ---------- */
  obtain(key, factory) {
    const pool = this.pools.get(key);
    const obj = pool && pool.length ? pool.pop() : factory();
    obj.userData.poolKey = key;
    obj.visible = true;
    this.root.add(obj);
    return obj;
  }
  release(obj) {
    this.root.remove(obj);
    const key = obj.userData.poolKey;
    if (!this.pools.has(key)) this.pools.set(key, []);
    this.pools.get(key).push(obj);
  }

  /* ---------- 地面 ---------- */
  buildTiles() {
    const trackGeo = new THREE.PlaneGeometry(TRACK_W, TILE_LEN, 1, 10).rotateX(-Math.PI / 2);
    const sideGeo = new THREE.PlaneGeometry(44, TILE_LEN, 4, 10).rotateX(-Math.PI / 2);
    const edgeGeo = new THREE.BoxGeometry(0.4, 0.28, TILE_LEN, 1, 1, 10);
    this.tiles = [];
    for (let i = 0; i < TILE_COUNT; i++) {
      const g = new THREE.Group();
      const trackMat = curve(new THREE.MeshToonMaterial({ gradientMap, map: this.tex.track.candy }));
      const sideMat = curve(new THREE.MeshToonMaterial({ gradientMap, map: this.tex.side.candy }));
      const edgeMat = curve(new THREE.MeshToonMaterial({ gradientMap, color: '#ff8fc0' }));
      const track = new THREE.Mesh(trackGeo, trackMat);
      const left = new THREE.Mesh(sideGeo, sideMat);
      const right = new THREE.Mesh(sideGeo, sideMat);
      left.position.set(-(TRACK_W / 2 + 22), -0.05, 0);
      right.position.set(TRACK_W / 2 + 22, -0.05, 0);
      const e1 = new THREE.Mesh(edgeGeo, edgeMat);
      const e2 = new THREE.Mesh(edgeGeo, edgeMat);
      e1.position.set(-TRACK_W / 2 - 0.1, 0.1, 0);
      e2.position.set(TRACK_W / 2 + 0.1, 0.1, 0);
      g.add(track, left, right, e1, e2);
      g.children.forEach((m) => (m.frustumCulled = false));
      g.userData = { trackMat, sideMat, edgeMat, d0: 0, theme: -1 };
      this.root.add(g);
      this.tiles.push(g);
    }
  }

  setTileTheme(tile, idx) {
    if (tile.userData.theme === idx) return;
    const th = THEMES[idx];
    tile.userData.theme = idx;
    tile.userData.trackMat.map = this.tex.track[th.id];
    tile.userData.sideMat.map = this.tex.side[th.id];
    tile.userData.edgeMat.color.set(th.edge);
  }

  reset(start = 0) {
    // 清空所有实体
    if (this.entities) for (const e of this.entities) this.release(e.obj);
    if (this.npcs) for (const n of this.npcs) this.release(n.obj);
    this.npcs = [];
    if (this.decor) for (const d of this.decor) this.release(d.obj);
    this.entities = [];
    this.decor = [];
    const base = Math.floor(start / TILE_LEN) * TILE_LEN;
    this.decorCursor = start - 15;
    this.spawnCursor = start + 40;
    this.challengeAt = new Set();
    this.rowFood = 'fish';
    this.portalNext = Math.floor(start / THEME_LEN) + 1;
    this.tiles.forEach((t, i) => {
      t.userData.d0 = base + (i - 1) * TILE_LEN;
      this.setTileTheme(t, themeIndexAt(t.userData.d0));
    });
  }

  /* ---------- 装饰 ---------- */
  spawnDecor(d) {
    const th = THEMES[themeIndexAt(d)];
    const list = this.decorLib[th.id];
    const sides = Math.random() < 0.35 ? [-1, 1] : [Math.random() < 0.5 ? -1 : 1];
    for (const side of sides) {
      const def = pickDecor(list);
      const vi = rndi(def.variants.length);
      const key = `d:${th.id}:${list.indexOf(def)}:${vi}`;
      const obj = this.obtain(key, () => instantiate(def.variants[vi]));
      const x = side * (def.big ? rnd(7.5, 17) : rnd(4.8, 12));
      const y = def.y ? rnd(def.y[0], def.y[1]) : 0;
      obj.position.set(x, y, 0);
      obj.rotation.set(0, rnd(-0.6, 0.6), 0);
      obj.scale.setScalar(rnd(0.85, 1.3));
      this.decor.push({ obj, d: d + rnd(-1, 1), floaty: !!def.y, seed: Math.random() * 10, baseY: y });
    }
  }

  /* ---------- 实体 ---------- */
  addObstacle(type, lane, d, themeId) {
    const variants = this.obsLib[themeId][type];
    const vi = rndi(variants.length);
    const obj = this.obtain(`o:${themeId}:${type}:${vi}`, () => instantiate(variants[vi]));
    const y = type === 'roll' ? ROLL_Y : 0;
    obj.position.set(LANE_X[lane], y, 0);
    obj.rotation.set(0, 0, 0);
    obj.scale.setScalar(1);
    const e = { kind: 'obs', type, lane, d, x: LANE_X[lane], y, obj, box: OBSTACLE_BOX[type], alive: true };
    if (type === 'sway') {
      // 在 lane 和 lane+1 两条跑道之间来回游走
      e.mid = (LANE_X[lane] + LANE_X[lane + 1]) / 2;
      e.phase = Math.random() * Math.PI * 2;
      e.x = e.mid;
    }
    this.entities.push(e);
    return e;
  }

  addFish(lane, d, y = 0.6) {
    const obj = this.obtain('fish', () => {
      const f = this.pick.fish;
      const g = new THREE.Group();
      const body = new THREE.Mesh(f.lit, vcBright);
      const details = new THREE.Mesh(f.glow, vcGlow);
      const outline = new THREE.Mesh(f.outline, this.fishOutlineMat);
      outline.scale.set(1.09, 1.12, 1.2);
      g.add(outline, body, details);
      g.children.forEach((m) => (m.frustumCulled = false));
      g.scale.setScalar(1.2);
      return g;
    });
    obj.position.set(LANE_X[lane], y, 0);
    const e = { kind: 'fish', lane, d, y, obj, alive: true, magnet: false };
    this.entities.push(e);
    return e;
  }

  // 美食：snack 小点心 / milk 牛奶 / cake 金色大蛋糕。value 是饱腹值
  addFood(type, lane, d, y = 0.75, value = FOOD_VALUE[type]) {
    const th = THEMES[themeIndexAt(d)].id;
    const vi = type === 'snack' ? rndi(3) : 0;
    const key = type === 'snack' ? `food:snack:${th}:${vi}` : 'food:' + type;
    const obj = this.obtain(key, () => {
      const g = new THREE.Group();
      const tpl = type === 'snack' ? this.pick.snack[th][vi] : this.pick[type];
      const inner = instantiate(tpl, vcBright);
      inner.scale.setScalar({ snack: 1.25, milk: 1.8, cake: 1.6 }[type]);
      g.add(inner);
      g.userData.inner = inner;
      // 点心很多，不加光环（省绘制调用）；牛奶和蛋糕有光环
      if (type !== 'snack') {
        const halo = new THREE.Mesh(this.haloGeo, curve(new THREE.MeshBasicMaterial({ color: FOOD_HALO[type], transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false })));
        halo.rotation.x = -Math.PI / 2;
        halo.scale.setScalar(type === 'cake' ? 1.4 : 1.05);
        halo.frustumCulled = false;
        g.add(halo);
        g.userData.halo = halo;
      }
      return g;
    });
    obj.position.set(LANE_X[lane], y, 0);
    const e = { kind: 'food', food: type, value, lane, d, y, obj, alive: true, magnet: false, feast: !!this.feastRow };
    this.entities.push(e);
    return e;
  }

  // 被撞掉档时，饱腹值变成点心洒在前方，可以抢回来
  spill(runDist, count, valueEach) {
    for (let i = 0; i < count; i++) {
      const e = this.addFood('snack', rndi(3), runDist + 6 + i * (9 / Math.max(1, count - 1)) + rnd(-0.5, 0.5), 0.75, valueEach);
      e.spill = true;
      e.spillT = 0;
    }
  }

  // 尺寸门：req 是需要的体型档位（2 大猫 / 3 巨猫）
  addGate(lane, d, req, themeId) {
    const obj = this.obtain(`gate:${req}`, () => {
      const g = instantiate(this.gateTpl);
      const door = new THREE.Mesh(this.doorGeo, curve(new THREE.MeshBasicMaterial({ map: this.doorTex[req], transparent: true })));
      door.position.set(0, 1.3, 0);
      door.frustumCulled = false;
      g.add(door);
      return g;
    });
    obj.position.set(LANE_X[lane], 0, 0);
    obj.rotation.set(0, 0, 0);
    const e = { kind: 'obs', type: 'gate', req, lane, d, x: LANE_X[lane], y: 0, obj, box: OBSTACLE_BOX.gate, alive: true };
    this.entities.push(e);
    return e;
  }

  // 布丁幽灵留下的黏黏布丁
  addGoo(lane, d) {
    const obj = this.obtain('goo', () => instantiate(this.gooTpl));
    obj.position.set(LANE_X[lane], 0, 0);
    obj.rotation.set(0, Math.random() * 3, 0);
    obj.scale.setScalar(1);
    const e = { kind: 'obs', type: 'goo', lane, d, x: LANE_X[lane], y: 0, obj, box: OBSTACLE_BOX.goo, alive: true };
    this.entities.push(e);
    return e;
  }

  // 怪兽猫来了：路边的糖果小人吓得往两边跑
  spawnNpc(runDist) {
    if (this.npcs.length > 14) return;
    const th = THEMES[themeIndexAt(runDist + 25)].id;
    const vi = rndi(3);
    const obj = this.obtain(`npc:${th}:${vi}`, () => instantiate(this.npcTpl[th][vi]));
    const side = Math.random() < 0.5 ? -1 : 1;
    obj.position.set(side * rnd(4.2, 6.5), 0, 0);
    obj.rotation.set(0, side * 1.2, 0);
    obj.scale.setScalar(rnd(1.1, 1.6));
    this.npcs.push({ obj, d: runDist + rnd(18, 32), side, seed: Math.random() * 10 });
  }

  updateNpcs(runDist, dt, t) {
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      const n = this.npcs[i];
      if (n.d < runDist - 8 || Math.abs(n.obj.position.x) > 30) {
        this.release(n.obj);
        this.npcs.splice(i, 1);
        continue;
      }
      n.obj.position.x += n.side * 7 * dt;
      n.obj.position.z = runDist - n.d;
      n.obj.position.y = Math.abs(Math.sin(t * 14 + n.seed)) * 0.35;
    }
  }

  // 甜点守卫：彩虹门前 10 米，横跨三条跑道
  addGuardian(d, themeId) {
    const obj = this.obtain(`guard:${themeId}`, () => instantiate(this.guardTpl[themeId]));
    obj.position.set(0, 0, 0);
    obj.rotation.set(0, 0, 0);
    obj.scale.setScalar(1);
    const e = { kind: 'obs', type: 'guard', lane: 1, d, x: 0, y: 0, obj, box: OBSTACLE_BOX.guard, alive: true };
    this.entities.push(e);
    return e;
  }

  // 猫洞：从 d 开始，往前 HOLE_LEN 米，里面有奖励
  addHole(lane, d, themeId) {
    const obj = this.obtain(`hole:${themeId}`, () => instantiate(this.holeTpl[themeId]));
    obj.position.set(LANE_X[lane], 0, 0);
    obj.rotation.set(0, 0, 0);
    const e = { kind: 'obs', type: 'hole', lane, d, len: HOLE_LEN, x: LANE_X[lane], y: 0, obj, box: OBSTACLE_BOX.hole, alive: true };
    this.entities.push(e);
    // 洞里的奖励：一串小鱼干 + 一瓶牛奶
    for (let i = 0; i < 5; i++) this.addFish(lane, d + 1.5 + i * 2.0, 0.55);
    this.addFood('milk', lane, d + HOLE_LEN - 0.8, 0.7);
    return e;
  }

  addPower(type, lane, d) {
    const obj = this.obtain('p:' + type, () => {
      if (type === 'bubble') {
        const g = new THREE.Group();
        const s = new THREE.Mesh(
          new THREE.SphereGeometry(0.55, 20, 14),
          curve(new THREE.MeshBasicMaterial({ color: '#9fdcff', transparent: true, opacity: 0.45, depthWrite: false }))
        );
        const rim = new THREE.Mesh(
          new THREE.SphereGeometry(0.58, 20, 14),
          curve(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, side: THREE.BackSide, depthWrite: false }))
        );
        const star = instantiate(this.pick.bubbleStar);
        g.add(star, s, rim);
        return g;
      }
      const g = new THREE.Group();
      const inner = instantiate(this.pick[type], vcBright);
      inner.scale.setScalar(FORMS.includes(type) ? 1.6 : 1.3);
      g.add(inner);
      g.userData.inner = inner;
      return g;
    });
    // 地上一圈发光光环，让道具和小鱼干区分开
    if (!obj.userData.halo) {
      const halo = new THREE.Mesh(this.haloGeo, curve(new THREE.MeshBasicMaterial({ color: POWER_COLORS[type] || '#ffffff', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })));
      halo.rotation.x = -Math.PI / 2;
      halo.frustumCulled = false;
      obj.add(halo);
      obj.userData.halo = halo;
    }
    obj.position.set(LANE_X[lane], 0.9, 0);
    const e = { kind: 'power', type, lane, d, y: 0.9, obj, alive: true };
    this.entities.push(e);
    return e;
  }

  addPortal(d, toTheme) {
    const obj = this.obtain('portal', () => {
      const g = instantiate(this.portalTpl);
      const veil = new THREE.Mesh(
        new THREE.CircleGeometry(4.6, 32, 0, Math.PI),
        curve(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }))
      );
      g.add(veil);
      g.userData.veil = veil;
      return g;
    });
    obj.position.set(0, 0, 0);
    obj.userData.veil.material.color.set(THEMES[toTheme].skyTop);
    const e = { kind: 'portal', d, y: 0, obj, alive: true, to: toTheme, passed: false };
    this.entities.push(e);
    return e;
  }

  // 在 d 附近是否靠近场景交界（交界处留出空地给传送门）
  nearBoundary(d) {
    const b = Math.round(d / THEME_LEN) * THEME_LEN;
    return b > 0 && d > b - 22 && d < b + 18;
  }

  /* ---------- 每帧更新 ---------- */
  update(runDist, dt, t, game) {
    // 地面循环
    for (const tile of this.tiles) {
      if (tile.userData.d0 + TILE_LEN < runDist - 12) {
        tile.userData.d0 += TILE_COUNT * TILE_LEN;
        this.setTileTheme(tile, themeIndexAt(tile.userData.d0));
      }
      tile.position.z = runDist - (tile.userData.d0 + TILE_LEN / 2);
    }

    // 装饰
    while (this.decorCursor < runDist + VIEW_AHEAD) {
      this.spawnDecor(this.decorCursor);
      this.decorCursor += rnd(2.2, 4.6);
    }
    for (let i = this.decor.length - 1; i >= 0; i--) {
      const dc = this.decor[i];
      if (dc.d < runDist - 14) {
        this.release(dc.obj);
        this.decor.splice(i, 1);
        continue;
      }
      dc.obj.position.z = runDist - dc.d;
      if (dc.fly) {
        const f = dc.fly;
        f.vy -= 22 * dt;
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        dc.obj.position.x = f.x;
        dc.obj.position.y = f.y;
        dc.obj.rotation.x += f.spin * dt;
        dc.obj.rotation.z += f.spin * 0.5 * dt;
        if (f.y < -8) {
          this.release(dc.obj);
          this.decor.splice(i, 1);
        }
        continue;
      }
      if (dc.floaty) dc.obj.position.y = dc.baseY + Math.sin(t * 1.2 + dc.seed) * 0.3;
    }

    // 传送门
    while (this.portalNext * THEME_LEN < runDist + VIEW_AHEAD) {
      const b = this.portalNext * THEME_LEN;
      this.addPortal(b, themeIndexAt(b));
      this.addGuardian(b - 10, THEMES[themeIndexAt(b - 10)].id);
      this.portalNext++;
    }

    // 障碍 & 收集物
    while (this.spawnCursor < runDist + VIEW_AHEAD) {
      this.generateRow(this.spawnCursor, game);
    }
    for (let i = this.entities.length - 1; i >= 0; i--) {
      const e = this.entities[i];
      if (!e.alive || e.d + (e.len || 0) < runDist - 10) {
        this.release(e.obj);
        this.entities.splice(i, 1);
        continue;
      }
      if (e.magnet) continue; // 被毛线球吸引的小鱼干由游戏逻辑控制位置
      const z = runDist - e.d;
      e.obj.position.z = z;
      // 105 米以外藏在雾里，不画（省绘制调用）
      e.obj.visible = z > -105;
      if (e.absorb) {
        // 被雪球粘进去：飞向雪球并缩小
        const a = e.absorb;
        a.t += dt;
        const k = Math.min(1, a.t / 0.25);
        e.obj.position.x += (game.x - e.obj.position.x) * k;
        e.obj.position.y += (game.snowR - e.obj.position.y) * k;
        e.obj.position.z += (0 - e.obj.position.z) * k;
        e.obj.scale.setScalar(Math.max(0.01, 1 - k));
        if (k >= 1) {
          e.obj.scale.setScalar(1);
          e.alive = false;
        }
        continue;
      }
      if (e.fly) {
        // 被撞飞的障碍
        const f = e.fly;
        f.vy -= 22 * dt;
        e.obj.position.x += f.vx * dt;
        e.obj.position.y += f.vy * dt;
        e.obj.rotation.x += f.spin * dt;
        e.obj.rotation.z += f.spin * 0.6 * dt;
        if (e.obj.position.y < -6) e.alive = false;
        continue;
      }
      if (e.kind === 'obs') {
        this.animateObstacle(e, z, dt, t, runDist);
        if (e.drop > 0) {
          // 从天上掉下来的云团
          e.drop = Math.max(0, e.drop - dt * 12);
          e.obj.position.y = e.drop;
        }
        // 障碍物越过小猫后沉入地面，避免挡住镜头
        const zs = z - (e.len || 0);
        // 大家伙（甜点守卫）沉得更快，免得挡住镜头
        if (zs > 1.2) e.obj.position.y -= (zs - 1.2) * (zs - 1.2) * (e.type === 'guard' ? 3 : 0.5);
      } else if (e.kind === 'fish') {
        // 小鱼干：侧身对着镜头摇摆游动，而不是整圈旋转
        e.obj.rotation.y = Math.sin(t * 2.2 + e.d * 0.7) * 0.55;
        e.obj.rotation.z = Math.sin(t * 6 + e.d) * 0.12;
        e.obj.position.y = e.y + Math.sin(t * 4 + e.d) * 0.08;
      } else if (e.kind === 'food') {
        const inner = e.obj.userData.inner;
        inner.rotation.y = t * 2.5 + e.d;
        inner.rotation.z = Math.sin(t * 5 + e.d) * 0.15;
        let y = e.y + Math.sin(t * 3.5 + e.d) * 0.1;
        if (e.spill && e.spillT < 0.6) {
          // 洒出来的点心先蹦一下再落地
          e.spillT += dt;
          y += Math.sin((e.spillT / 0.6) * Math.PI) * 1.6;
        }
        e.obj.position.y = y;
        if (e.obj.userData.halo) {
          e.obj.userData.halo.position.y = -y + 0.04;
          e.obj.userData.halo.scale.setScalar(1.05 + Math.sin(t * 5 + e.d) * 0.15);
        }
      } else if (e.kind === 'power') {
        const inner = e.obj.userData.inner || e.obj;
        inner.rotation.y = t * 2;
        e.obj.position.y = e.y + Math.sin(t * 3) * 0.15;
        const halo = e.obj.userData.halo;
        if (halo) {
          halo.position.y = -e.obj.position.y + 0.04;
          halo.scale.setScalar(1 + Math.sin(t * 4) * 0.12);
        }
      } else if (e.kind === 'portal') {
        e.obj.userData.veil.material.opacity = 0.14 + Math.sin(t * 4) * 0.06;
      }
    }
  }

  animateObstacle(e, z, dt, t, runDist) {
    const o = e.obj;
    if (e.type === 'roll') {
      // 进入 40 米内开始迎面滚动
      const ahead = e.d - runDist;
      if (ahead < 40 && ahead > -3 && dt > 0) {
        e.d -= ROLL_SPEED * dt;
        o.rotation.x += (ROLL_SPEED / ROLL_Y) * dt;
        o.position.z = runDist - e.d;
      } else {
        o.rotation.z = Math.sin(t * 3 + e.d) * 0.08;
      }
      o.position.y = ROLL_Y + Math.abs(Math.sin(t * 9 + e.d)) * 0.04;
    } else if (e.type === 'sway') {
      const s = Math.sin(t * 1.6 + e.phase);
      e.x = e.mid + s * 1.15;
      o.position.x = e.x;
      const hop = Math.abs(Math.sin(t * 4.5 + e.phase));
      o.position.y = hop * 0.18;
      o.scale.set(1 + (1 - hop) * 0.08, 1 - (1 - hop) * 0.1, 1);
      o.rotation.z = -Math.cos(t * 1.6 + e.phase) * 0.15;
    } else {
      o.position.y = 0;
    }
  }

  /* ---------- 关卡生成：按拍子排，难度刻意设计得很温和 ---------- */
  // 每排之间隔几拍：开局 5 拍、中期 4 拍、1500 米后 3 拍
  beatsAt(d) {
    if (d < 400) return 5 + (Math.random() < 0.3 ? 1 : 0);
    if (d < 1500) return 4 + (Math.random() < 0.3 ? 1 : 0);
    return 3 + (Math.random() < 0.25 ? 1 : 0);
  }

  generateRow(d, game) {
    const th = THEMES[themeIndexAt(d)].id;
    const diff = Math.min(1, d / 2600); // 0 → 1
    const speed = game.projSpeed(d);
    this.step = Math.max(2.2, HALF_BEAT * speed); // 美食串：半拍一个
    const gapFor = (beats) => beats * BEAT * speed;

    if (this.nearBoundary(d)) {
      this.spawnCursor += 12;
      return;
    }

    // 新手引导：首次游玩时按顺序教学
    if (game.tutorial && d < 200 && game.mode !== 'feast') {
      this.rowFood = 'fish';
      this.tutorialRow(d, th);
      return;
    }

    const lanes = [0, 1, 2];
    const others = (l) => lanes.filter((x) => x !== l);
    const local = d % 500;

    // 大胃王挑战：美食翻倍，障碍很少（撞到只减速）
    if (game.mode === 'feast') {
      this.rowFood = 'snack';
      const n = Math.random() < 0.5 ? 3 : 2;
      for (const l of [...lanes].sort(() => Math.random() - 0.5).slice(0, n)) this.trail(l, d - 8, 6);
      if (Math.random() < 0.5) this.addFood('milk', rndi(3), d + 6, Math.random() < 0.3 ? 1.8 : 0.75);
      if (Math.random() < 0.15) this.addFood('cake', rndi(3), d + 3, 1.6);
      if (Math.random() < 0.12) this.addPower(pick(FORMS), rndi(3), d + 9);
      if (Math.random() < 0.5) this.addObstacle(pick(['low', 'block']), rndi(3), d + 1, th);
      this.spawnCursor += gapFor(4);
      return;
    }

    // Boss 场景：Boss 自己负责攻击，这里只放美食（打败得早，剩下的就是一场美食雨）
    if (game.isBossScene(d)) {
      this.rowFood = 'snack';
      const ls = [...lanes].sort(() => Math.random() - 0.5);
      this.trail(ls[0], d - 6, 5);
      if (Math.random() < 0.6) this.trail(ls[1], d - 4, 4);
      if (Math.random() < 0.4) this.addFood('milk', ls[2], d + 4, 0.75);
      if (Math.random() < 0.12) this.addFood('cake', rndi(3), d + 2, 1.6);
      if (Math.random() < 0.1) this.addPower(pick(FORMS), ls[2], d + 8);
      this.spawnCursor += gapFor(4);
      return;
    }

    // 盛宴段（每个梦境 395–478 米）：美食风暴 + 整排障碍墙，冲怪兽猫的高潮
    if (local >= 395 && local < 478) {
      this.rowFood = 'snack';
      this.snackValue = 18; // 盛宴的点心更顶饱
      this.feastRow = true; // 盛宴里的美食不受"越大越吃不下"的限制
      const wall = Math.random() < 0.6;
      if (wall) for (const l of lanes) if (Math.random() < 0.7) this.addObstacle(Math.random() < 0.6 ? 'low' : 'block', l, d, th);
      for (const l of lanes) this.trail(l, d - 8, 5);
      this.snackValue = 0;
      if (Math.random() < 0.75) this.addFood('cake', rndi(3), d + 6, 1.6);
      this.feastRow = false;
      this.spawnCursor += gapFor(3);
      return;
    }

    // 挑战段（300–390 米）：尺寸门 / 猫洞 / 第三条路，三选一
    if (local >= 300 && local < 390 && d > 280 && !this.challengeAt.has(Math.floor(d / 500) * 10 + (local < 345 ? 0 : 1))) {
      this.challengeAt.add(Math.floor(d / 500) * 10 + (local < 345 ? 0 : 1));
      const order = [...lanes].sort(() => Math.random() - 0.5);
      const req = d > 1200 && Math.random() < 0.5 ? 3 : 2;
      this.addGate(order[0], d, req, th);
      this.addHole(order[1], d - 2, th);
      // 第三条路：钻横杆或者跳矮墙
      this.addObstacle(Math.random() < 0.5 ? 'high' : 'low', order[2], d, th);
      // 门后面的奖励
      this.rowFood = 'snack';
      this.trail(order[0], d + 2, 4);
      this.spawnCursor += Math.max(gapFor(this.beatsAt(d)), HOLE_LEN + 10);
      return;
    }

    // 普通排：三成多的美食串是点心，其余是小鱼干
    this.rowFood = Math.random() < 0.35 ? 'snack' : 'fish';

    if (Math.random() < 0.1 && d > 120) {
      // 道具行（纸箱只在小猫时出现）
      const lane = rndi(3);
      // 形态美食为主，偶尔是金铃铛 / 纸箱（纸箱只在小猫时出现）
      let type = pick([...FORMS, ...FORMS, 'bell', 'box']);
      if (type === 'box' && game.tier > 0) type = pick(FORMS);
      if (game.hearts < game.maxHearts && Math.random() < 0.4) type = 'heart';
      this.addPower(type, lane, d);
      this.trail((lane + 1 + rndi(2)) % 3, d - 6, 5);
      this.spawnCursor += gapFor(this.beatsAt(d));
      return;
    }

    const patterns = [
      {
        // 单个障碍 + 旁边一串美食
        w: 30,
        f: () => {
          const type = pick(['low', 'low', 'high', 'block']);
          const lane = rndi(3);
          this.addObstacle(type, lane, d, th);
          if (type === 'low' && Math.random() < 0.6) this.arc(lane, d, speed);
          else this.trail(pick(others(lane)), d - 5, 5);
        },
      },
      {
        // 两个障碍，留一条路
        w: d > 60 ? 20 : 0,
        f: () => {
          const free = rndi(3);
          for (const l of others(free)) {
            const type = diff > 0.35 && Math.random() < 0.35 ? pick(['low', 'high', 'pit']) : 'block';
            this.addObstacle(type, l, d, th);
          }
          this.trail(free, d - 6, 6);
        },
      },
      {
        // 整排矮墙或整排横杆：全体跳 / 全体滑（大体型直接撞过去）
        w: diff > 0.15 ? 10 : 0,
        f: () => {
          const type = Math.random() < 0.55 ? 'low' : 'high';
          for (const l of lanes) this.addObstacle(type, l, d, th);
          if (type === 'low') this.arc(1, d, speed);
          else this.trail(1, d - 2, 3, 0.35);
        },
      },
      {
        // 坑
        w: d > 150 ? 12 : 0,
        f: () => {
          const n = diff > 0.3 && Math.random() < 0.35 ? 3 : diff > 0.12 && Math.random() < 0.5 ? 2 : 1;
          const ls = [...lanes].sort(() => Math.random() - 0.5).slice(0, n);
          for (const l of ls) this.addObstacle('pit', l, d, th);
          this.arc(ls[0], d, speed);
        },
      },
      {
        // 迎面滚来的球
        w: d > 280 ? 11 : 0,
        f: () => {
          const lane = rndi(3);
          this.addObstacle('roll', lane, d, th);
          if (diff > 0.3 && Math.random() < 0.4) {
            const l2 = pick(others(lane));
            this.addObstacle('block', l2, d - 4, th);
            this.trail(others(lane).find((x) => x !== l2), d - 8, 5);
          } else {
            this.trail(pick(others(lane)), d - 8, 5);
          }
        },
      },
      {
        // 在两条跑道之间晃来晃去的小家伙
        w: d > 420 ? 10 : 0,
        f: () => {
          const a = rndi(2);
          this.addObstacle('sway', a, d, th);
          this.trail(a === 0 ? 2 : 0, d - 6, 6);
        },
      },
      {
        // "喘息"行：美食在跑道间蛇形
        w: 9,
        f: () => {
          let lane = rndi(3);
          for (let i = 0; i < 8; i++) {
            this.item(lane, d - 8 + i * this.step);
            if (i % 3 === 2) lane = Math.max(0, Math.min(2, lane + (Math.random() < 0.5 ? -1 : 1)));
          }
        },
      },
    ];
    const total = patterns.reduce((sum, p) => sum + p.w, 0);
    let roll = Math.random() * total;
    for (const p of patterns) {
      if ((roll -= p.w) <= 0) {
        p.f();
        break;
      }
    }
    // 牛奶：大约每 3 排一瓶，偶尔挂在半空
    if (d > 60 && Math.random() < 0.25) {
      this.addFood('milk', rndi(3), d + 8 + rnd(0, 3), Math.random() < 0.25 ? 1.8 : 0.75);
    }
    // 金色大蛋糕：稀有，常在难拿的位置
    if (d > 250 && Math.random() < 0.04) this.addFood('cake', rndi(3), d + 4, 2.0);
    this.spawnCursor += gapFor(this.beatsAt(d));
  }

  // 按当前排的类型放一个小鱼干或点心
  item(lane, d, y = 0.6) {
    if (this.rowFood === 'snack') this.addFood('snack', lane, d, y + 0.15, this.snackValue || FOOD_VALUE.snack);
    else this.addFish(lane, d, y);
  }

  trail(lane, d0, n, y = 0.6) {
    for (let i = 0; i < n; i++) this.item(lane, d0 + i * (this.step || 2.2), y);
  }

  arc(lane, dCenter, speed) {
    const air = 0.7;
    const half = (speed * air) / 2;
    for (let i = -2; i <= 2; i++) {
      const x = (i / 2.5) * half;
      const h = 1.55 * (1 - (x / half) ** 2);
      this.item(lane, dCenter + x, 0.6 + h);
    }
  }

  tutorialRow(d, th) {
    const step = Math.floor((d - 40) / 40);
    if (step === 0) {
      for (const l of [0, 1, 2]) this.addObstacle('low', l, d, th).tut = 'up';
      this.fishArc(1, d, 10);
    } else if (step === 1) {
      for (const l of [0, 1, 2]) this.addObstacle('high', l, d, th).tut = 'down';
      this.fishLine(1, d - 1, 3, 0.35);
    } else if (step === 2) {
      this.addObstacle('block', 1, d, th).tut = 'side';
      this.addObstacle('block', 2, d, th).tut = 'side';
      this.fishLine(0, d - 8, 6);
    } else {
      this.fishLine(1, d - 6, 6);
    }
    this.spawnCursor += 40;
  }

  fishLine(lane, d0, n, y = 0.6) {
    for (let i = 0; i < n; i++) this.addFish(lane, d0 + i * 2.2, y);
  }

  // 跳跃弧线：跟着起跳抛物线摆放，引导玩家起跳时机
  fishArc(lane, dCenter, speed) {
    const air = 0.7;
    const half = (speed * air) / 2;
    for (let i = -2; i <= 2; i++) {
      const x = (i / 2.5) * half;
      const h = 1.55 * (1 - (x / half) ** 2);
      this.addFish(lane, dCenter + x, 0.6 + h);
    }
  }

  // 梦境泡泡期间：空中的一长串小鱼干
  skyTrail(d0, d1, y) {
    let lane = 1;
    let i = 0;
    for (let d = d0; d < d1; d += 2.4) {
      // 天上的航线：小鱼干和点心交替
      if (i % 2) this.addFood('snack', lane, d, y);
      else this.addFish(lane, d, y);
      if (++i % 5 === 0) lane = Math.max(0, Math.min(2, lane + (Math.random() < 0.5 ? -1 : 1)));
    }
  }

  // 鱼罐头：前方三条跑道铺满小鱼干
  fishRain(d0, rows = 10) {
    for (let i = 0; i < rows; i++) {
      for (const lane of [0, 1, 2]) this.addFish(lane, d0 + i * 2.2, 0.6 + (i % 2) * 0.25);
    }
  }

  // 美食雨：前方三条跑道铺满点心
  snackRain(d0, rows = 8) {
    for (let i = 0; i < rows; i++) {
      for (const lane of [0, 1, 2]) this.addFood('snack', lane, d0 + i * 2.4, 0.75 + (i % 2) * 0.3);
    }
  }

  // 复活时把眼前的障碍清掉
  clearAhead(runDist, len) {
    for (const e of this.entities) {
      if (e.kind === 'obs' && e.d > runDist - 2 && e.d < runDist + len) e.alive = false;
    }
  }
}
