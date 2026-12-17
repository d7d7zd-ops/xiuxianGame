// 主角：小猫咪（几何体搭建 + 程序动画）
// - Q 版比例：大头、圆脸蛋、短身子，前胸 / 后臀分开，奔跑时脊柱会伸缩
// - 两节腿（大腿 + 小腿 + 肉垫），按旋转式疾驰步态摆动
// - 尾巴是每帧重新弯曲的平滑管子，会跟随身体甩动
// - 所有颜色、花纹、配饰由皮肤决定（见 skins.js）
import * as THREE from 'three';
import { toon, basic, curve, gradientMap } from './materials.js';

const TAU = Math.PI * 2;
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const damp = (a, b, k) => a + (b - a) * k;
const _c = new THREE.Color();

/* ---------- 可以弯曲的平滑管子（尾巴） ---------- */
class Tube {
  constructor(n, radial, mat) {
    this.n = n;
    this.radial = radial;
    const count = (n + 1) * radial + 1;
    this.pos = new Float32Array(count * 3);
    this.nor = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3).fill(1);
    const idx = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * radial + j;
        const b = i * radial + ((j + 1) % radial);
        const c = (i + 1) * radial + j;
        const d = (i + 1) * radial + ((j + 1) % radial);
        idx.push(a, b, c, b, d, c);
      }
    }
    const tip = (n + 1) * radial;
    for (let j = 0; j < radial; j++) idx.push(n * radial + j, n * radial + ((j + 1) % radial), tip);
    const g = new THREE.BufferGeometry();
    g.setIndex(idx);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.geo = g;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.T = new THREE.Vector3();
    this.N = new THREE.Vector3();
    this.B = new THREE.Vector3();
    this.tmp = new THREE.Vector3();
  }

  // 每一圈的颜色（尾巴尖可以是另一种颜色）
  setColors(base, tip, tipFrom = 0.78) {
    const { n, radial } = this;
    const cb = new THREE.Color(base);
    const ct = new THREE.Color(tip || base);
    for (let i = 0; i <= n + 1; i++) {
      const f = Math.min(1, i / n);
      const c = f >= tipFrom ? ct : cb;
      const count = i <= n ? radial : 1;
      const start = i <= n ? i * radial : (n + 1) * radial;
      for (let j = 0; j < count; j++) {
        this.col[(start + j) * 3] = c.r;
        this.col[(start + j) * 3 + 1] = c.g;
        this.col[(start + j) * 3 + 2] = c.b;
      }
    }
    this.geo.attributes.color.needsUpdate = true;
  }

  update(P, R) {
    const { n, radial, pos, nor, T, N, B, tmp } = this;
    T.subVectors(P[1], P[0]).normalize();
    N.set(1, 0, 0).cross(T);
    if (N.lengthSq() < 1e-4) N.set(0, 1, 0).cross(T);
    N.normalize();
    for (let i = 0; i <= n; i++) {
      if (i < n) T.subVectors(P[i + 1], P[i]).normalize();
      // 平行移动标架，避免扭曲
      N.addScaledVector(T, -N.dot(T)).normalize();
      B.crossVectors(T, N);
      for (let j = 0; j < radial; j++) {
        const a = (j / radial) * TAU;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        tmp.set(N.x * ca + B.x * sa, N.y * ca + B.y * sa, N.z * ca + B.z * sa);
        const k = (i * radial + j) * 3;
        nor[k] = tmp.x;
        nor[k + 1] = tmp.y;
        nor[k + 2] = tmp.z;
        pos[k] = P[i].x + tmp.x * R[i];
        pos[k + 1] = P[i].y + tmp.y * R[i];
        pos[k + 2] = P[i].z + tmp.z * R[i];
      }
    }
    const k = (n + 1) * radial * 3;
    pos[k] = P[n].x + T.x * R[n];
    pos[k + 1] = P[n].y + T.y * R[n];
    pos[k + 2] = P[n].z + T.z * R[n];
    nor[k] = T.x;
    nor[k + 1] = T.y;
    nor[k + 2] = T.z;
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.normal.needsUpdate = true;
  }
}

const TAIL_SEG = 14;

export class Cat {
  constructor() {
    this.root = new THREE.Group(); // 位置
    this.turn = new THREE.Group(); // 朝向（菜单时转向镜头）
    this.body = new THREE.Group(); // 整体姿态
    this.root.add(this.turn);
    this.turn.add(this.body);

    // 皮肤会改这些材质的颜色
    this.furMat = curve(new THREE.MeshToonMaterial({ color: '#1d1a24', gradientMap, emissive: '#000000' }));
    this.tailMat = curve(new THREE.MeshToonMaterial({ color: '#ffffff', vertexColors: true, gradientMap, emissive: '#000000' }));
    this.sockMat = curve(new THREE.MeshToonMaterial({ color: '#f4f0ff', gradientMap }));
    this.muzzleMat = curve(new THREE.MeshToonMaterial({ color: '#1d1a24', gradientMap }));
    this.stripeMat = curve(new THREE.MeshToonMaterial({ color: '#d9772a', gradientMap }));
    this.earInnerMat = curve(new THREE.MeshToonMaterial({ color: '#ff9fc4', gradientMap }));
    this.noseMat = curve(new THREE.MeshToonMaterial({ color: '#ff8fb5', gradientMap }));
    this.collarMat = curve(new THREE.MeshToonMaterial({ color: '#ff4f6e', gradientMap }));
    this.eyeMat = curve(new THREE.MeshBasicMaterial({ color: '#d8f564' }));
    this.outlineMat = curve(new THREE.MeshBasicMaterial({ color: '#c3b2ff', side: THREE.BackSide }));
    this.outlineBase = new THREE.Color('#c3b2ff');
    this.furBase = new THREE.Color('#1d1a24');
    this.emissiveBase = new THREE.Color('#000000');

    this.patterns = { tux: [], tabby: [], stars: [] };
    this.acc = {};

    this.buildBody();
    this.buildHead();
    this.buildLegs();
    this.buildTail();
    this.buildAccessories();
    this.buildBall();
    this.buildWings();
    this.buildShield();

    // 地面圆影
    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.55, 20),
      curve(new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.25, depthWrite: false }))
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.02;
    this.shadow.scale.set(1, 1.5, 1);

    // 梦境泡泡
    this.bubble = new THREE.Mesh(
      new THREE.SphereGeometry(1.05, 24, 18),
      curve(new THREE.MeshBasicMaterial({ color: '#bfe8ff', transparent: true, opacity: 0.28, depthWrite: false }))
    );
    this.bubble.position.set(0, 0.65, 0);
    this.bubble.visible = false;
    this.bubble.add(new THREE.Mesh(
      new THREE.SphereGeometry(1.08, 24, 18),
      curve(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, side: THREE.BackSide, depthWrite: false }))
    ));
    this.root.add(this.bubble);

    // 动画状态
    this.gait = 0; // 步态相位 0..1
    this.ballK = 0;
    this.sitK = 1;
    this.slideK = 0;
    this.catnipForm = 0;
    this.shadowForm = 0;
    this.blinkT = 2;
    this.earT = 3;
    this.earFlick = 0;
    this.lean = 0;
    this.look = 0;
    this.landT = 0;
    this.wasAir = false;
    this.biteT = 0;
  }

  // 吃一口：腮帮子鼓起来、头一点
  bite() {
    this.biteT = 0.14;
  }

  part(parent, geo, mat, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], outline = 1.07) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...p);
    m.rotation.set(...r);
    m.scale.set(...s);
    if (outline) {
      const o = new THREE.Mesh(geo, this.outlineMat);
      o.scale.setScalar(outline);
      m.add(o);
    }
    parent.add(m);
    return m;
  }

  /* ---------- 身体：前胸 + 肚子 + 后臀 ---------- */
  buildBody() {
    const sph = new THREE.SphereGeometry(1, 20, 14);
    this.sph = sph;
    this.hips = new THREE.Group();
    this.hips.position.set(0, 0.47, 0.19);
    this.chest = new THREE.Group();
    this.chest.position.set(0, 0.5, -0.16);
    this.body.add(this.hips, this.chest);
    this.part(this.hips, sph, this.furMat, [0, 0, 0], [0, 0, 0], [0.27, 0.26, 0.29]);
    this.part(this.body, sph, this.furMat, [0, 0.475, 0.02], [0, 0, 0], [0.245, 0.235, 0.3]);
    this.part(this.chest, sph, this.furMat, [0, 0, 0], [0, 0, 0], [0.28, 0.3, 0.29]);
    // 燕尾服花纹：白色围兜
    const bib = new THREE.Mesh(sph, this.muzzleMat);
    bib.position.set(0, -0.03, -0.21);
    bib.scale.set(0.17, 0.22, 0.1);
    this.chest.add(bib);
    this.patterns.tux.push(bib);
    // 虎斑：背上的条纹
    for (let i = 0; i < 4; i++) {
      const st = new THREE.Mesh(sph, this.stripeMat);
      const onHips = i >= 2;
      st.position.set(0, onHips ? 0.24 : 0.27, onHips ? (i - 2) * 0.12 - 0.02 : (i - 0.5) * 0.12);
      st.scale.set(0.2, 0.035, 0.035);
      (onHips ? this.hips : this.chest).add(st);
      this.patterns.tabby.push(st);
    }
    // 星空：身上一闪一闪的小星星
    const starMat = basic('#ffffff');
    const starGeo = new THREE.OctahedronGeometry(0.025, 0);
    for (const [grp, x, y, z] of [[this.chest, 0.2, 0.12, 0.05], [this.chest, -0.15, 0.2, -0.1], [this.hips, 0.18, 0.12, 0.1], [this.hips, -0.2, 0.05, 0.12], [this.hips, 0.02, 0.25, 0.05], [this.chest, -0.24, -0.02, 0.06]]) {
      const st = new THREE.Mesh(starGeo, starMat);
      st.position.set(x, y, z);
      grp.add(st);
      this.patterns.stars.push(st);
    }
    // 项圈 + 铃铛
    this.collar = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.04, 8, 22), this.collarMat);
    this.collar.position.set(0, 0.17, -0.12);
    this.collar.rotation.x = Math.PI / 2 - 0.55;
    this.chest.add(this.collar);
    this.bell = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 8), toon('#ffd24a', { emissive: '#6b4a00' }));
    this.bell.position.set(0, 0.07, -0.3);
    this.chest.add(this.bell);
  }

  /* ---------- 头：大圆脸、腮帮子、小嘴巴、大眼睛 ---------- */
  buildHead() {
    const sph = this.sph;
    this.neck = new THREE.Group();
    this.neck.position.set(0, 0.26, -0.17);
    this.chest.add(this.neck);
    this.head = new THREE.Group();
    this.head.position.set(0, 0.1, -0.06);
    this.neck.add(this.head);
    const h = this.head;
    this.part(h, sph, this.furMat, [0, 0, 0], [0, 0, 0], [0.34, 0.3, 0.31]);
    // 腮帮子
    this.cheeks = [-1, 1].map((sx) => this.part(h, sph, this.furMat, [sx * 0.17, -0.1, -0.05], [0, 0, 0], [0.17, 0.14, 0.17], 1.09));
    // 嘴套（燕尾服 / 白猫会是白色）
    for (const sx of [-1, 1]) {
      const m = new THREE.Mesh(sph, this.muzzleMat);
      m.position.set(sx * 0.052, -0.1, -0.265);
      m.scale.set(0.072, 0.06, 0.055);
      h.add(m);
    }
    const chin = new THREE.Mesh(sph, this.muzzleMat);
    chin.position.set(0, -0.15, -0.24);
    chin.scale.set(0.05, 0.035, 0.04);
    h.add(chin);
    // 小鼻子 + ω 嘴
    const nose = new THREE.Mesh(sph, this.noseMat);
    nose.position.set(0, -0.065, -0.3);
    nose.scale.set(0.035, 0.024, 0.022);
    h.add(nose);
    const mouthGeo = new THREE.TorusGeometry(0.026, 0.006, 4, 10, Math.PI);
    const mouthMat = basic('#3b2a55');
    for (const sx of [-1, 1]) {
      const m = new THREE.Mesh(mouthGeo, mouthMat);
      m.position.set(sx * 0.026, -0.105, -0.31);
      m.rotation.set(0, Math.PI, Math.PI);
      h.add(m);
    }
    // 眼睛：大虹膜 + 竖瞳 + 两个高光
    const pupilMat = basic('#141018');
    const shineMat = basic('#ffffff');
    this.eyes = [];
    for (const sx of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(sx * 0.13, 0.015, -0.255);
      eye.rotation.y = sx * -0.25;
      const iris = new THREE.Mesh(sph, this.eyeMat);
      iris.scale.set(0.088, 0.1, 0.05);
      const pupil = new THREE.Mesh(sph, pupilMat);
      pupil.scale.set(0.034, 0.075, 0.03);
      pupil.position.z = -0.03;
      const s1 = new THREE.Mesh(sph, shineMat);
      s1.scale.setScalar(0.024);
      s1.position.set(sx * -0.025, 0.035, -0.05);
      const s2 = new THREE.Mesh(sph, shineMat);
      s2.scale.setScalar(0.011);
      s2.position.set(sx * 0.02, -0.035, -0.048);
      eye.add(iris, pupil, s1, s2);
      h.add(eye);
      this.eyes.push(eye);
    }
    // 腮红
    const blushMat = basic('#ff8fb5', { transparent: true, opacity: 0.5 });
    for (const sx of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.CircleGeometry(0.045, 14), blushMat);
      b.position.set(sx * 0.21, -0.075, -0.235);
      b.rotation.y = Math.PI + sx * 0.7;
      h.add(b);
    }
    // 胡须
    const wMat = basic('#e6def5');
    const wGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.26, 4);
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const w = new THREE.Mesh(wGeo, wMat);
        w.position.set(sx * 0.24, -0.08 + i * 0.03, -0.2);
        w.rotation.set(0, sx * 0.25, Math.PI / 2 + sx * (i - 1) * 0.15);
        h.add(w);
      }
    }
    // 耳朵：可以抖动
    this.ears = [];
    const earGeo = new THREE.ConeGeometry(0.115, 0.24, 4, 1);
    const innerGeo = new THREE.ConeGeometry(0.07, 0.16, 4, 1);
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx * 0.17, 0.2, -0.01);
      pivot.rotation.set(-0.1, sx * 0.25, -sx * 0.32);
      h.add(pivot);
      const ear = this.part(pivot, earGeo, this.furMat, [0, 0.1, 0], [0, Math.PI / 4, 0], [1, 1, 0.7], 1.1);
      const inner = new THREE.Mesh(innerGeo, this.earInnerMat);
      inner.position.set(0, -0.02, -0.035);
      inner.scale.set(1, 1, 0.6);
      ear.add(inner);
      this.ears.push(pivot);
    }
    // 虎斑额头 "王" 字纹
    for (let i = 0; i < 3; i++) {
      const st = new THREE.Mesh(sph, this.stripeMat);
      st.position.set((i - 1) * 0.07, 0.2 - Math.abs(i - 1) * 0.02, -0.19);
      st.rotation.x = -0.6;
      st.scale.set(0.022, 0.07, 0.02);
      h.add(st);
      this.patterns.tabby.push(st);
    }
  }

  /* ---------- 两节腿 ---------- */
  buildLegs() {
    const sph = this.sph;
    const upperF = new THREE.CapsuleGeometry(0.07, 0.13, 4, 10);
    const lowerF = new THREE.CapsuleGeometry(0.06, 0.12, 4, 10);
    const upperR = new THREE.CapsuleGeometry(0.1, 0.1, 4, 10);
    const lowerR = new THREE.CapsuleGeometry(0.055, 0.14, 4, 10);
    this.legs = [];
    const make = (parent, x, y, z, front) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, z);
      parent.add(pivot);
      this.part(pivot, front ? upperF : upperR, this.furMat, [0, front ? -0.1 : -0.075, 0], [0, 0, 0], [1, 1, 1], 1.12);
      const knee = new THREE.Group();
      knee.position.y = front ? -0.19 : -0.16;
      pivot.add(knee);
      this.part(knee, front ? lowerF : lowerR, this.furMat, [0, -0.09, 0], [0, 0, 0], [1, 1, 1], 1.12);
      const paw = new THREE.Mesh(sph, this.sockMat);
      paw.position.set(0, front ? -0.18 : -0.2, -0.025);
      paw.scale.set(0.075, 0.05, 0.095);
      const po = new THREE.Mesh(sph, this.outlineMat);
      po.scale.setScalar(1.15);
      paw.add(po);
      knee.add(paw);
      // 前腿是肘，向后弯；后腿是跗关节，静止时向后折
      const leg = { pivot, knee, front, rest: front ? 0 : 0.28, kneeRest: front ? -0.05 : -0.4 };
      this.legs.push(leg);
    };
    // 顺序：左前、右前、左后、右后
    make(this.chest, -0.13, -0.1, -0.06, true);
    make(this.chest, 0.13, -0.1, -0.06, true);
    make(this.hips, -0.14, -0.06, 0.05, false);
    make(this.hips, 0.14, -0.06, 0.05, false);
  }

  /* ---------- 尾巴 ---------- */
  buildTail() {
    this.tail = new Tube(TAIL_SEG, 8, this.tailMat);
    this.tailOutline = new Tube(TAIL_SEG, 8, this.outlineMat);
    this.hips.add(this.tail.mesh, this.tailOutline.mesh);
    this.tailP = Array.from({ length: TAIL_SEG + 1 }, () => new THREE.Vector3());
    this.tailR = [];
    this.tailRO = [];
    for (let i = 0; i <= TAIL_SEG; i++) {
      const f = i / TAIL_SEG;
      const r = 0.068 * (1 - f * 0.35) * (i === TAIL_SEG ? 0.75 : 1);
      this.tailR.push(r);
      this.tailRO.push(r + 0.016);
    }
    this.tail.setColors('#ffffff');
  }

  /* ---------- 配饰（按皮肤显示） ---------- */
  buildAccessories() {
    const h = this.head;
    const sph = this.sph;
    // 蝴蝶结（戴在右耳边）
    const bow = new THREE.Group();
    const bowMat = toon('#ff7fb6');
    for (const sx of [-1, 1]) {
      const loop = new THREE.Mesh(sph, bowMat);
      loop.position.x = sx * 0.06;
      loop.scale.set(0.065, 0.045, 0.03);
      loop.rotation.z = sx * 0.3;
      bow.add(loop);
    }
    const knot = new THREE.Mesh(sph, toon('#ff4f8b'));
    knot.scale.setScalar(0.028);
    bow.add(knot);
    bow.position.set(0.2, 0.2, -0.12);
    bow.rotation.set(0, -0.4, -0.5);
    h.add(bow);
    this.acc.bow = [bow];
    this.bowMat = bowMat;

    // 领结（燕尾服）
    const tie = bow.clone();
    tie.scale.setScalar(0.9);
    tie.userData.baseScale = 0.9;
    tie.position.set(0, 0.06, -0.27);
    tie.rotation.set(0.5, 0, 0);
    this.chest.add(tie);
    tie.traverse((m) => m.isMesh && (m.material = toon('#e8435a')));
    this.acc.bowtie = [tie];

    // 魔法帽
    const hat = new THREE.Group();
    const hatMat = toon('#6b4bd6');
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.42, 16), hatMat);
    cone.position.y = 0.21;
    cone.rotation.z = 0.25;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.025, 20), hatMat);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.05, 16), toon('#ffd24a'));
    band.position.y = 0.04;
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), basic('#ffe27a'));
    star.position.set(0.07, 0.43, 0);
    star.scale.set(1, 1, 0.4);
    hat.add(cone, brim, band, star);
    hat.position.set(0, 0.25, 0.02);
    hat.rotation.set(0.15, 0, 0.12);
    h.add(hat);
    this.acc.wizard = [hat];
    this.hatStar = star;

    // 王冠
    const crown = new THREE.Group();
    const gold = toon('#ffcf3a', { emissive: '#4a3000' });
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.13, 0.08, 18, 1, true), gold);
    ring.material.side = THREE.DoubleSide;
    crown.add(ring);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.09, 6), gold);
      sp.position.set(Math.cos(a) * 0.145, 0.08, Math.sin(a) * 0.145);
      crown.add(sp);
      const gem = new THREE.Mesh(sph, basic(['#ff4f7b', '#6cc6ff', '#7ee38f'][i % 3]));
      gem.position.set(Math.cos(a) * 0.15, 0.0, Math.sin(a) * 0.15);
      gem.scale.setScalar(0.022);
      crown.add(gem);
    }
    crown.position.set(0, 0.29, 0.02);
    crown.rotation.set(0.12, 0, -0.08);
    h.add(crown);
    this.acc.crown = [crown];

    // 花环
    const wreath = new THREE.Group();
    const vine = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.018, 6, 24), toon('#6cc56a'));
    vine.rotation.x = Math.PI / 2;
    wreath.add(vine);
    const petal = new THREE.SphereGeometry(1, 8, 6);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const fl = new THREE.Group();
      const pc = i % 2 ? '#ffffff' : '#ff9fc7';
      for (let k = 0; k < 5; k++) {
        const pm = new THREE.Mesh(petal, toon(pc));
        const pa = (k / 5) * TAU;
        pm.position.set(Math.cos(pa) * 0.03, 0, Math.sin(pa) * 0.03);
        pm.scale.set(0.028, 0.012, 0.028);
        fl.add(pm);
      }
      const center = new THREE.Mesh(petal, toon('#ffd24a'));
      center.scale.set(0.018, 0.015, 0.018);
      fl.add(center);
      fl.position.set(Math.cos(a) * 0.2, 0.01, Math.sin(a) * 0.2);
      wreath.add(fl);
    }
    wreath.position.set(0, 0.22, 0.0);
    wreath.rotation.set(0.25, 0, 0);
    h.add(wreath);
    this.acc.flowers = [wreath];

    // 月牙发夹
    const moon = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.022, 6, 16, Math.PI * 1.2), basic('#ffe27a'));
    moon.position.set(-0.2, 0.2, -0.12);
    moon.rotation.set(0, 0.4, 0.9);
    h.add(moon);
    this.acc.moon = [moon];

    // 围巾
    const scarf = new THREE.Group();
    const scarfMat = toon('#ff5a6e');
    const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.06, 8, 22), scarfMat);
    wrap.rotation.x = Math.PI / 2 - 0.55;
    scarf.add(wrap);
    this.scarfTail = new THREE.Group();
    this.scarfTail.position.set(0.15, 0.0, 0.08);
    for (let i = 0; i < 3; i++) {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.12), scarfMat);
      seg.position.z = 0.06 + i * 0.11;
      this.scarfTail.add(seg);
    }
    scarf.add(this.scarfTail);
    scarf.position.set(0, 0.17, -0.12);
    this.chest.add(scarf);
    this.acc.scarf = [scarf];
    this.scarfMat = scarfMat;
  }

  /* ---------- 跳跃时蜷成的毛球 ---------- */
  buildBall() {
    this.ball = new THREE.Group();
    this.ball.position.y = 0.52;
    this.ball.scale.setScalar(0.001);
    this.ball.visible = false;
    this.root.add(this.ball);
    this.ballSpin = new THREE.Group();
    this.ball.add(this.ballSpin);
    const R = 0.46;
    this.part(this.ballSpin, new THREE.SphereGeometry(R, 22, 16), this.furMat);
    const earGeo = new THREE.ConeGeometry(0.15, 0.3, 10);
    for (const sx of [-1, 1]) {
      const ear = this.part(this.ballSpin, earGeo, this.furMat, [sx * 0.22, 0.4, -0.16], [-0.45, 0, -sx * 0.5]);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.19, 8), this.earInnerMat);
      inner.position.set(0, -0.03, -0.05);
      ear.add(inner);
      const eye = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.013, 6, 12, Math.PI), this.eyeMat);
      eye.position.set(sx * 0.14, 0.12, -R + 0.01);
      eye.rotation.y = Math.PI;
      this.ballSpin.add(eye);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), this.noseMat);
    nose.position.set(0, 0.04, -R - 0.01);
    this.ballSpin.add(nose);
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), toon('#ffd24a', { emissive: '#6b4a00' }));
    bell.position.set(0, -0.12, -R - 0.02);
    this.ballSpin.add(bell);
    const pawGeo = new THREE.SphereGeometry(0.075, 10, 8);
    for (const [x, y, z] of [[-0.1, -0.27, -0.36], [0.1, -0.27, -0.36], [-0.16, -0.38, -0.2], [0.16, -0.38, -0.2]]) {
      const paw = new THREE.Mesh(pawGeo, this.sockMat);
      paw.position.set(x, y, z);
      this.ballSpin.add(paw);
    }
    this.ballTailMat = curve(new THREE.MeshToonMaterial({ color: '#3a3248', gradientMap }));
    const tail = this.part(this.ballSpin, new THREE.TorusGeometry(0.44, 0.08, 8, 28, Math.PI * 1.25), this.ballTailMat, [0.16, 0, 0], [0, Math.PI / 2, Math.PI * 0.55], [1, 1, 1], 1.12);
    this.ballTipMat = curve(new THREE.MeshToonMaterial({ color: '#f4f0ff', gradientMap }));
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), this.ballTipMat);
    tip.position.set(0.44 * Math.cos(Math.PI * 1.25), 0.44 * Math.sin(Math.PI * 1.25), 0);
    tail.add(tip);
  }

  // 天使翅膀（二段跳道具）
  buildWings() {
    this.wings = new THREE.Group();
    this.wings.position.set(0, 0.85, 0.15);
    this.wings.visible = false;
    this.root.add(this.wings);
    const feather = new THREE.SphereGeometry(1, 10, 8);
    const white = basic('#ffffff');
    const gold = basic('#ffe27a');
    this.wingPivots = [];
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.x = sx * 0.18;
      this.wings.add(pivot);
      for (let i = 0; i < 3; i++) {
        const f = new THREE.Mesh(feather, i === 2 ? gold : white);
        f.scale.set(0.09, 0.3 - i * 0.06, 0.03);
        f.position.set(sx * (0.14 + i * 0.1), 0.1 - i * 0.05, 0);
        f.rotation.z = sx * (-0.9 - i * 0.35);
        pivot.add(f);
      }
      this.wingPivots.push(pivot);
    }
    this.halo = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 6, 24), gold);
    this.halo.position.set(0, 0.55, -0.3);
    this.halo.rotation.x = Math.PI / 2;
    this.wings.add(this.halo);
  }

  // 纸箱护盾：一圈绕着小猫转的纸板
  buildShield() {
    this.shieldRing = new THREE.Group();
    this.shieldRing.position.y = 0.6;
    this.shieldRing.visible = false;
    this.root.add(this.shieldRing);
    const card = toon('#c99a62');
    const tape = toon('#f2e2b8');
    const geo = new THREE.BoxGeometry(0.22, 0.26, 0.04);
    const tapeGeo = new THREE.BoxGeometry(0.06, 0.27, 0.045);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const m = new THREE.Mesh(geo, card);
      m.position.set(Math.cos(a) * 0.85, Math.sin(i * 1.7) * 0.15, Math.sin(a) * 0.85);
      m.rotation.y = -a + Math.PI / 2;
      m.add(new THREE.Mesh(tapeGeo, tape));
      this.shieldRing.add(m);
    }
  }

  /* ---------- 换皮肤 ---------- */
  applySkin(skin) {
    this.skin = skin;
    this.furBase.set(skin.fur);
    this.furMat.color.set(skin.fur);
    this.sockMat.color.set(skin.sock);
    this.muzzleMat.color.set(skin.muzzle || skin.fur);
    this.stripeMat.color.set(skin.stripe || skin.fur);
    this.earInnerMat.color.set(skin.earInner || '#ff9fc4');
    this.noseMat.color.set(skin.nose || '#ff8fb5');
    this.collarMat.color.set(skin.collar || '#ff4f6e');
    this.eyeMat.color.set(skin.eye);
    this.outlineBase.set(skin.outline);
    this.emissiveBase.set(skin.glow || '#000000');
    this.tail.setColors(skin.fur, skin.tailTip || skin.fur);
    _c.set(skin.fur).offsetHSL(0, 0, 0.07);
    this.ballTailMat.color.copy(_c);
    this.ballTipMat.color.set(skin.tailTip || skin.sock);
    for (const [k, list] of Object.entries(this.patterns)) {
      const on = (skin.patterns || []).includes(k);
      list.forEach((m) => (m.visible = on));
    }
    const acc = skin.acc || [];
    for (const [k, list] of Object.entries(this.acc)) list.forEach((m) => (m.visible = acc.includes(k)));
    const scarf = acc.includes('scarf');
    this.collar.visible = !scarf;
    this.bell.visible = !scarf;
    if (skin.scarf) this.scarfMat.color.set(skin.scarf);
    if (skin.bow) this.bowMat.color.set(skin.bow);
  }

  /* ---------- 腿的步态 ---------- */
  legGait(leg, p, amp, lift) {
    // 支撑相：脚掌踩地向后划；摆动相：抬腿、弯膝、向前迈
    const stance = 0.48;
    let up, kn;
    if (p < stance) {
      const s = p / stance;
      up = lerp(amp, -amp, s);
      kn = leg.front ? -0.05 - Math.sin(s * Math.PI) * 0.15 : -0.35 + Math.sin(s * Math.PI) * 0.1;
    } else {
      const s = (p - stance) / (1 - stance);
      const e = 0.5 - 0.5 * Math.cos(s * Math.PI);
      up = lerp(-amp, amp, e);
      kn = (leg.front ? -0.1 : -0.45) - Math.sin(s * Math.PI) * lift;
    }
    return [leg.rest + up, kn];
  }

  /**
   * s: { mode, speed, y, vy, sliding, laneVel, t, menu, showcase, dead, deadT, invuln, bubble, wings, wingsFade, shield, catnip }
   */
  update(dt, s) {
    const t = s.t;
    const k = (r) => Math.min(1, dt * r);
    const running = s.mode === 'run';
    const air = s.y > 0.05 && !s.bubble;
    // 跳跃时蜷成毛球；气球猫则一直鼓成球（不翻滚）
    const balled = ((air && running) || s.balloon) && !s.dead;

    // 步频随速度加快
    if (running) {
      if (s.gait !== undefined) this.gait = s.gait;
      else this.gait = (this.gait + dt * (2.0 + s.speed * 0.07)) % 1;
    }

    // 朝向：菜单时面朝镜头，皮肤商店里慢慢转圈展示
    let targetTurn = s.menu ? Math.PI : 0;
    if (s.showcase) targetTurn = Math.PI + Math.sin(t * 0.7) * 0.9;
    this.turn.rotation.y = damp(this.turn.rotation.y, targetTurn, k(5));

    // 姿态权重
    this.sitK = damp(this.sitK, !running && !s.dead ? 1 : 0, k(6));
    this.slideK = damp(this.slideK, s.sliding ? 1 : 0, k(16));
    const sit = this.sitK;
    const sl = this.slideK;

    // 落地缓冲
    if (this.wasAir && !air) this.landT = 0.18;
    this.wasAir = air;
    this.landT = Math.max(0, this.landT - dt);
    const land = Math.sin((this.landT / 0.18) * Math.PI) * (this.landT > 0 ? 1 : 0);

    // 脊柱伸缩（疾驰时前胸和后臀一张一合）
    const g = this.gait * TAU;
    const runW = running && !s.bubble ? 1 - sl : 0;
    const flex = Math.sin(g - 0.6) * runW;
    const bob = (running ? (0.5 - 0.5 * Math.cos(g * 2)) * 0.06 * runW : 0) - land * 0.08;

    if (s.dead) {
      const dk = Math.min(1, s.deadT * 2.2);
      this.body.rotation.z = dk * Math.PI * 0.5;
      this.body.position.y = 0;
      this.legs.forEach((l, i) => {
        l.pivot.rotation.x = damp(l.pivot.rotation.x, 0.4 + Math.sin(t * 20 + i) * 0.3 * (1 - dk), k(10));
        l.knee.rotation.x = damp(l.knee.rotation.x, -0.3, k(10));
      });
    } else {
      this.body.rotation.z = damp(this.body.rotation.z, -clamp(s.laneVel * 0.035, -0.35, 0.35), k(10));
      // 坐姿：前高后低；滑铲：贴地前扑
      const pitch = sit * 0.55 - sl * 0.08 + (s.bubble ? Math.sin(t * 2) * 0.08 : 0);
      this.body.rotation.x = damp(this.body.rotation.x, pitch, k(12));
      const by = bob - sit * 0.06 - sl * 0.22 + (!running && !s.menu ? 0 : 0) + Math.sin(t * 2.2) * 0.012 * sit;
      this.body.position.y = damp(this.body.position.y, by, k(20));
      this.body.position.z = damp(this.body.position.z, sit * 0.05, k(10));
      this.chest.rotation.x = -flex * 0.1;
      this.hips.rotation.x = flex * 0.14 + sl * 0.1;
      this.chest.position.z = -0.16 - flex * 0.025;
      this.hips.position.z = 0.19 + flex * 0.025;
      this.chest.scale.y = 1 - land * 0.08;

      // 腿
      const amp = 0.5 + Math.min(0.25, s.speed * 0.012);
      const offs = [0, 0.1, 0.5, 0.6]; // 旋转式疾驰：前左、前右、后左、后右
      for (let i = 0; i < 4; i++) {
        const leg = this.legs[i];
        let up = leg.rest;
        let kn = leg.kneeRest;
        if (runW > 0) {
          const [u, kk] = this.legGait(leg, (this.gait + offs[i]) % 1, leg.front ? amp : amp * 0.9, leg.front ? 1.2 : 0.9);
          up = u;
          kn = kk;
        }
        if (s.bubble) {
          // 泡泡里狗刨
          up = Math.sin(t * 6 + i * 1.6) * 0.6 + (leg.front ? 0.3 : -0.2);
          kn = -0.4 - Math.sin(t * 6 + i * 1.6) * 0.3;
        }
        if (sl > 0.01) {
          // 滑铲：前腿前伸、后腿后蹬，像超人一样
          up = lerp(up, leg.front ? 1.35 : -1.25, sl);
          kn = lerp(kn, leg.front ? 0.05 : 0.15, sl);
        }
        if (sit > 0.01) {
          // 坐着：前腿垂直，后腿折叠在身侧
          up = lerp(up, leg.front ? -0.55 : 1.05, sit);
          kn = lerp(kn, leg.front ? 0.0 : -2.0, sit);
        }
        leg.pivot.rotation.x = damp(leg.pivot.rotation.x, up, k(30));
        leg.knee.rotation.x = damp(leg.knee.rotation.x, kn, k(30));
      }
    }

    // 头：抵消身体的俯仰，保持视线平稳；换道时看向目标跑道
    this.look = damp(this.look, -clamp(s.laneVel * 0.05, -0.5, 0.5), k(8));
    const stab = -(this.body.rotation.x + this.chest.rotation.x);
    this.neck.rotation.x = stab * 0.85 + (running ? Math.sin(g * 2 + 1) * 0.03 : 0) + sl * 0.25;
    this.head.rotation.y = this.look + (s.menu && !s.showcase ? Math.sin(t * 0.6) * 0.15 : 0);
    this.head.rotation.z = s.menu ? Math.sin(t * 1.3) * 0.12 : this.body.rotation.z * -0.5;
    this.head.rotation.x = s.menu ? Math.sin(t * 0.9) * 0.05 : 0;

    // 耳朵：偶尔抖一抖；滑铲时向后贴
    this.earT -= dt;
    if (this.earT < 0) {
      this.earT = 1.5 + Math.random() * 3;
      this.earFlick = 1;
      this.earSide = Math.random() < 0.5 ? 0 : 1;
    }
    this.earFlick = Math.max(0, this.earFlick - dt * 6);
    this.ears.forEach((e, i) => {
      const flick = i === this.earSide ? Math.sin(this.earFlick * Math.PI * 3) * 0.35 * this.earFlick : 0;
      e.rotation.x = -0.1 - sl * 0.7 - (running ? 0.15 : 0) + flick;
    });

    // 吃东西：腮帮子鼓起
    this.biteT = Math.max(0, this.biteT - dt);
    const bk2 = Math.sin((this.biteT / 0.14) * Math.PI);
    for (const c of this.cheeks) c.scale.set(0.17 * (1 + bk2 * 0.35), 0.14 * (1 + bk2 * 0.25), 0.17 * (1 + bk2 * 0.3));
    this.head.scale.set(1 + bk2 * 0.04, 1 - bk2 * 0.05, 1);

    // 眨眼
    this.blinkT -= dt;
    const blink = this.blinkT < 0.12 ? 0.1 : 1;
    if (this.blinkT < 0) this.blinkT = 2 + Math.random() * 3;
    for (const e of this.eyes) e.scale.y = blink;

    // 尾巴：跑步时翘成 "?"，有甩动的滞后；坐着时绕到身前
    this.updateTail(t, running ? runW : 0, sit, sl);

    // 跳跃：蜷成毛球在空中翻滚
    this.ballK = damp(this.ballK, balled ? 1 : 0, k(20));
    const bk = this.ballK;
    const bodyS = Math.max(0.001, 1 - bk);
    this.turn.scale.setScalar(bodyS);
    this.turn.position.y = 0.55 * (1 - bodyS);
    this.turn.visible = bk < 0.97;
    this.ball.visible = bk > 0.03;
    if (this.ball.visible) {
      const stretch = clamp(s.vy * 0.012, -0.12, 0.12);
      const puff = s.balloon ? 1.35 + Math.sin(t * 3) * 0.04 : 1;
      this.ball.scale.set(bk * puff * (1 - stretch * 0.5), bk * puff * (1 + stretch), bk * puff * (1 - stretch * 0.5));
      if (balled && !s.balloon) this.ballSpin.rotation.x -= dt * 14;
      else if (s.balloon) this.ballSpin.rotation.x = damp(this.ballSpin.rotation.x, -0.3 + Math.sin(t * 1.5) * 0.15, k(4));
      this.ball.rotation.y = clamp(-s.laneVel * 0.05, -0.4, 0.4);
    } else {
      this.ballSpin.rotation.x = 0;
    }

    // 翅膀
    this.wings.visible = !!s.wings && !s.dead;
    if (this.wings.visible) {
      const flap = Math.sin(t * (air ? 18 : 8)) * (air ? 0.55 : 0.25);
      this.wingPivots[0].rotation.z = flap;
      this.wingPivots[1].rotation.z = -flap;
      this.wings.position.y = bk > 0.5 ? 0.82 : 0.82 + this.body.position.y;
      this.wings.position.z = bk > 0.5 ? 0.3 : 0.1;
      this.halo.position.y = 0.55 + Math.sin(t * 3) * 0.04;
      this.wings.scale.setScalar(s.wingsFade ?? 1);
    }

    // 皮肤变大后的样子：越大越圆、配饰跟着变大
    const tk = s.tierK || 0;
    const grow = (this.skin && this.skin.grow) || { round: 0.3, acc: 0 };
    const roundK = 1 + grow.round * 0.07 * tk;
    this.chest.scale.x = roundK;
    this.hips.scale.x = roundK * 1.05;
    this.chest.scale.z = 1 + grow.round * 0.04 * tk;
    const accK = 1 + grow.acc * 0.1 * tk;
    for (const list of Object.values(this.acc)) for (const m of list) m.scale.setScalar(accK * (m.userData.baseScale || 1));

    // 纸箱护盾
    this.shieldRing.visible = !!s.shield && !s.dead;
    if (this.shieldRing.visible) this.shieldRing.rotation.y += dt * 2.5;

    // 围巾随风飘
    if (this.acc.scarf[0].visible) {
      this.scarfTail.rotation.x = 0.4 + Math.sin(t * 9) * 0.25 * (running ? 1 : 0.3);
      this.scarfTail.rotation.y = 0.3 + Math.sin(t * 6) * 0.15;
    }
    if (this.hatStar) this.hatStar.rotation.y = t * 2;
    this.patterns.stars.forEach((m, i) => m.scale.setScalar(0.6 + 0.5 * Math.abs(Math.sin(t * 2 + i * 1.7))));

    // 影遁 / 猫薄荷 / 皮肤自带的发光
    const sf = this.shadowForm;
    const fur = this.furMat;
    fur.emissive.copy(this.emissiveBase).lerp(_c.setRGB(0.18, 0.05, 0.38), sf);
    fur.transparent = sf > 0.01;
    fur.opacity = 1 - sf * 0.45;
    if (sf > 0.01) fur.color.copy(this.furBase).lerp(_c.set('#1d1a24'), sf);
    else fur.color.copy(this.furBase);
    this.outlineMat.color.copy(this.outlineBase).lerp(_c.set('#8f5bff'), sf);
    this.catnipForm = damp(this.catnipForm, s.catnip ? 1 : 0, k(8));
    // 形态描边：气球粉、雪球蓝、喷火橙红（闪烁）、果冻绿、吸吸猫蓝
    if (s.formColor) {
      const flick = s.formFlicker ? 0.5 + 0.5 * Math.sin(t * 30) : 1;
      this.outlineMat.color.lerp(_c.set(s.formColor), 0.85 * flick + 0.1);
      fur.emissive.lerp(_c.set(s.formColor), s.formFlicker ? 0.18 * flick : s.balloon ? 0.3 : 0.06);
    }
    const cf = this.catnipForm;
    if (cf > 0.01) {
      fur.emissive.r += 0.02 * cf;
      fur.emissive.g += (0.2 + Math.sin(t * 20) * 0.08) * cf;
      fur.emissive.b += 0.05 * cf;
      this.outlineMat.color.lerp(_c.setHSL((t * 0.8) % 1, 0.9, 0.65), cf);
    }
    // 大猫变身：金色描边一闪一闪，身上微微发光
    const gk = s.giant || 0;
    if (gk > 0.01) {
      fur.emissive.lerp(_c.setRGB(0.1, 0.06, 0.0), gk * (0.5 + 0.5 * Math.sin(t * 10)));
      this.outlineMat.color.lerp(_c.set('#ffd24a'), gk);
    }
    this.tailMat.emissive.copy(fur.emissive);
    this.tailMat.transparent = fur.transparent;
    this.tailMat.opacity = fur.opacity;

    // 受伤闪烁
    this.root.visible = !(s.invuln > 0 && !s.dead && Math.floor(s.invuln * 14) % 2 === 0 && sf < 0.5);
  }

  updateTail(t, run, sit, slide) {
    const P = this.tailP;
    const L = 0.064;
    P[0].set(0, 0.07, 0.25);
    // 跑：先向后上方抬起，再向上弯成问号；坐：向后下方落地，再绕到身体侧前方
    const e0 = lerp(lerp(0.32, -0.1, slide), -0.55, sit) + Math.sin(this.gait * TAU * 2) * 0.12 * run;
    const bendP = lerp(lerp(0.085, 0.02, slide), 0.035, sit);
    const swayAmp = lerp(0.32, 0.12, sit);
    const swayF = run > 0.1 ? 4.5 : 1.6;
    let px = P[0].x;
    let py = P[0].y;
    let pz = P[0].z;
    for (let i = 1; i <= TAIL_SEG; i++) {
      const f = i / TAIL_SEG;
      const e = e0 + bendP * i + (1 - sit) * f * f * f * 0.6 * (1 - slide);
      const yaw = Math.sin(t * swayF - f * 2.4) * swayAmp * f + sit * f * 2.4;
      const ce = Math.cos(e);
      px += Math.sin(yaw) * ce * L;
      py += Math.sin(e) * L;
      pz += Math.cos(yaw) * ce * L;
      // 坐着时尾巴不要穿进地面
      if (sit > 0.5) py = Math.max(py, -0.33);
      P[i].set(px, py, pz);
    }
    this.tail.update(P, this.tailR);
    this.tailOutline.update(P, this.tailRO);
  }
}
