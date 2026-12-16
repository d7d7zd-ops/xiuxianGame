// 世界：循环地面、两侧装饰、障碍物 / 收集物 / 传送门的生成与回收
import * as THREE from 'three';
import { curve, gradientMap, instantiate } from './materials.js';
import {
  THEMES, THEME_LEN, themeIndexAt, makeTextures, buildDecorLibrary, pickDecor,
  buildObstacleLibrary, buildPickups, buildPortal, OBSTACLE_BOX,
} from './themes.js';

export const LANE_X = [-2.2, 0, 2.2];
const TILE_LEN = 20;
const TILE_COUNT = 9;
const TRACK_W = 6.9;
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

    this.buildTiles();
    this.reset();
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
    if (this.decor) for (const d of this.decor) this.release(d.obj);
    this.entities = [];
    this.decor = [];
    const base = Math.floor(start / TILE_LEN) * TILE_LEN;
    this.decorCursor = start - 15;
    this.spawnCursor = start + 40;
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
    obj.position.set(LANE_X[lane], 0, 0);
    obj.rotation.set(0, 0, 0);
    obj.scale.setScalar(1);
    const e = { kind: 'obs', type, lane, d, y: 0, obj, box: OBSTACLE_BOX[type], alive: true };
    this.entities.push(e);
    return e;
  }

  addFish(lane, d, y = 0.6) {
    const obj = this.obtain('fish', () => {
      const g = instantiate(this.pick.fish);
      g.scale.setScalar(1.25);
      return g;
    });
    obj.position.set(LANE_X[lane], y, 0);
    const e = { kind: 'fish', lane, d, y, obj, alive: true, magnet: false };
    this.entities.push(e);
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
      const g = instantiate(this.pick[type]);
      g.scale.setScalar(1.3);
      return g;
    });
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
      if (dc.floaty) dc.obj.position.y = dc.baseY + Math.sin(t * 1.2 + dc.seed) * 0.3;
    }

    // 传送门
    while (this.portalNext * THEME_LEN < runDist + VIEW_AHEAD) {
      const b = this.portalNext * THEME_LEN;
      this.addPortal(b, themeIndexAt(b));
      this.portalNext++;
    }

    // 障碍 & 收集物
    while (this.spawnCursor < runDist + VIEW_AHEAD) {
      this.generateRow(this.spawnCursor, game);
    }
    for (let i = this.entities.length - 1; i >= 0; i--) {
      const e = this.entities[i];
      if (!e.alive || e.d < runDist - 10) {
        this.release(e.obj);
        this.entities.splice(i, 1);
        continue;
      }
      if (e.magnet) continue; // 被毛线球吸引的小鱼干由游戏逻辑控制位置
      const z = runDist - e.d;
      e.obj.position.z = z;
      // 障碍物越过小猫后沉入地面，避免挡住镜头
      if (e.kind === 'obs') e.obj.position.y = z > 1.2 ? -(z - 1.2) * (z - 1.2) * 0.5 : 0;
      if (e.kind === 'fish') {
        e.obj.rotation.y = t * 3 + e.d * 0.3;
        e.obj.position.y = e.y + Math.sin(t * 4 + e.d) * 0.08;
      } else if (e.kind === 'power') {
        e.obj.rotation.y = t * 2;
        e.obj.position.y = e.y + Math.sin(t * 3) * 0.15;
      } else if (e.kind === 'portal') {
        e.obj.userData.veil.material.opacity = 0.14 + Math.sin(t * 4) * 0.06;
      }
    }
  }

  /* ---------- 关卡生成（难度刻意设计得很温和） ---------- */
  generateRow(d, game) {
    const th = THEMES[themeIndexAt(d)].id;
    const diff = Math.min(1, d / 2600); // 0 → 1
    const gap = THREE.MathUtils.lerp(27, 17, diff) + rnd(0, 6);

    if (this.nearBoundary(d)) {
      this.spawnCursor += 12;
      return;
    }

    // 新手引导：首次游玩时按顺序教学
    if (game.tutorial && d < 200) {
      this.tutorialRow(d, th);
      return;
    }

    const lanes = [0, 1, 2];
    const r = Math.random();
    const powerRoll = Math.random();

    if (powerRoll < 0.11 && d > 120) {
      // 道具行
      const lane = rndi(3);
      let type = pick(['bubble', 'yarn', 'bubble', 'yarn']);
      if (game.hearts < game.maxHearts && Math.random() < 0.45) type = 'heart';
      this.addPower(type, lane, d);
      this.fishLine((lane + 1 + rndi(2)) % 3, d - 6, 5);
    } else if (r < 0.42 || diff < 0.08) {
      // 单个障碍 + 旁边一排小鱼干
      const type = pick(['low', 'low', 'high', 'block']);
      const lane = rndi(3);
      this.addObstacle(type, lane, d, th);
      if (type === 'low' && Math.random() < 0.6) this.fishArc(lane, d, game.speed);
      else this.fishLine(pick(lanes.filter((l) => l !== lane)), d - 5, 5);
    } else if (r < 0.7) {
      // 两个障碍，留一条路
      const free = rndi(3);
      const others = lanes.filter((l) => l !== free);
      for (const l of others) {
        const type = diff > 0.35 && Math.random() < 0.35 ? pick(['low', 'high']) : 'block';
        this.addObstacle(type, l, d, th);
      }
      this.fishLine(free, d - 6, 6);
    } else if (r < 0.84 && diff > 0.15) {
      // 整排矮墙或整排横杆：全体跳 / 全体滑
      const type = Math.random() < 0.55 ? 'low' : 'high';
      for (const l of lanes) this.addObstacle(type, l, d, th);
      if (type === 'low') this.fishArc(1, d, game.speed);
      else this.fishLine(1, d - 2, 3, 0.35);
    } else {
      // 只有小鱼干的"喘息"行，在跑道间蛇形
      let lane = rndi(3);
      for (let i = 0; i < 8; i++) {
        this.addFish(lane, d - 8 + i * 2.2);
        if (i % 3 === 2) lane = Math.max(0, Math.min(2, lane + (Math.random() < 0.5 ? -1 : 1)));
      }
    }
    this.spawnCursor += gap;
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
      this.addFish(lane, d, y);
      if (++i % 5 === 0) lane = Math.max(0, Math.min(2, lane + (Math.random() < 0.5 ? -1 : 1)));
    }
  }

  // 复活时把眼前的障碍清掉
  clearAhead(runDist, len) {
    for (const e of this.entities) {
      if (e.kind === 'obs' && e.d > runDist - 2 && e.d < runDist + len) e.alive = false;
    }
  }
}
