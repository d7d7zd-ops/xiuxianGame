// 主角：黑色小猫咪（纯几何体搭建 + 程序动画）
import * as THREE from 'three';
import { toon, basic, curve, gradientMap } from './materials.js';

const FUR = '#1d1a24';
const _green = new THREE.Color();
const OUTLINE = '#c3b2ff';

export class Cat {
  constructor() {
    this.root = new THREE.Group(); // 位置
    this.turn = new THREE.Group(); // 朝向（菜单时转向镜头）
    this.body = new THREE.Group(); // 姿态（下滑压扁、跳跃前倾）
    this.root.add(this.turn);
    this.turn.add(this.body);

    this.furMat = curve(new THREE.MeshToonMaterial({ color: FUR, gradientMap, emissive: '#000000' }));
    this.outlineMat = curve(new THREE.MeshBasicMaterial({ color: OUTLINE, side: THREE.BackSide, transparent: true, opacity: 1 }));
    this.outlined = [];

    // 身体
    const bodyGeo = new THREE.CapsuleGeometry(0.3, 0.5, 6, 14);
    this.torso = this.part(this.body, bodyGeo, this.furMat, [0, 0.52, 0.05], [Math.PI / 2, 0, 0], [1, 1, 0.95]);

    // 头
    this.head = new THREE.Group();
    this.head.position.set(0, 0.86, -0.42);
    this.body.add(this.head);
    this.part(this.head, new THREE.SphereGeometry(0.34, 20, 16), this.furMat, [0, 0, 0], [0, 0, 0], [1.12, 0.95, 1]);
    // 耳朵
    const earGeo = new THREE.ConeGeometry(0.13, 0.28, 10);
    const pink = toon('#ff9fc4');
    for (const s of [-1, 1]) {
      const ear = this.part(this.head, earGeo, this.furMat, [s * 0.2, 0.3, 0.02], [0, 0, -s * 0.28]);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.17, 8), pink);
      inner.position.set(0, -0.03, -0.06);
      ear.add(inner);
    }
    // 眼睛（金黄色，菜单界面能看见）
    const eyeMat = basic('#d8f564');
    const pupilMat = basic('#141018');
    const shineMat = basic('#ffffff');
    this.eyes = [];
    for (const s of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(s * 0.14, 0.04, -0.27);
      const white = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 10), eyeMat);
      white.scale.set(1, 1.1, 0.6);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), pupilMat);
      pupil.scale.set(0.55, 1.2, 0.5);
      pupil.position.z = -0.045;
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), shineMat);
      shine.position.set(s * -0.025, 0.035, -0.07);
      eye.add(white, pupil, shine);
      this.head.add(eye);
      this.eyes.push(eye);
    }
    // 鼻子、腮红、胡须
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), toon('#ff8fb5'));
    nose.position.set(0, -0.06, -0.335);
    nose.scale.set(1.3, 0.8, 0.8);
    this.head.add(nose);
    for (const s of [-1, 1]) {
      const blush = new THREE.Mesh(new THREE.CircleGeometry(0.05, 12), basic('#ff8fb5', { transparent: true, opacity: 0.55 }));
      blush.position.set(s * 0.22, -0.08, -0.28);
      blush.rotation.y = Math.PI + s * 0.6;
      this.head.add(blush);
      for (let i = 0; i < 2; i++) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.32, 4), basic('#d9d2ea'));
        w.position.set(s * 0.3, -0.07 + i * 0.05, -0.24);
        w.rotation.z = Math.PI / 2 + s * (i ? -0.15 : 0.12);
        this.head.add(w);
      }
    }

    // 红色项圈 + 金色铃铛
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 8, 20), toon('#ff4f6e'));
    collar.position.set(0, 0.68, -0.33);
    collar.rotation.x = Math.PI / 2 - 0.5;
    this.body.add(collar);
    this.bell = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), toon('#ffd24a', { emissive: '#6b4a00' }));
    this.bell.position.set(0, 0.58, -0.53);
    this.body.add(this.bell);

    // 腿（白袜子）
    const legGeo = new THREE.CapsuleGeometry(0.085, 0.22, 4, 8);
    const pawMat = toon('#f4f0ff');
    this.legs = [];
    for (const [x, z] of [[-0.17, -0.28], [0.17, -0.28], [-0.17, 0.33], [0.17, 0.33]]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.4, z);
      this.body.add(pivot);
      this.part(pivot, legGeo, this.furMat, [0, -0.17, 0]);
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), pawMat);
      paw.position.set(0, -0.34, -0.02);
      paw.scale.set(1, 0.7, 1.2);
      pivot.add(paw);
      this.legs.push(pivot);
    }

    // 尾巴：一串小球，跟随正弦摆动
    this.tail = [];
    const tailGeo = new THREE.SphereGeometry(1, 10, 8);
    for (let i = 0; i < 16; i++) {
      const r = 0.088 - i * 0.0022;
      const m = this.part(this.body, tailGeo, this.furMat, [0, 0, 0], [0, 0, 0], [r, r, r], 1.22);
      this.tail.push(m);
    }

    // 地面圆影
    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.55, 20),
      curve(new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.25, depthWrite: false }))
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.02;
    this.shadow.scale.set(1, 1.5, 1);

    // 梦境泡泡（道具生效时显示）
    this.bubble = new THREE.Mesh(
      new THREE.SphereGeometry(1.05, 24, 18),
      curve(new THREE.MeshBasicMaterial({ color: '#bfe8ff', transparent: true, opacity: 0.28, depthWrite: false }))
    );
    this.bubble.position.set(0, 0.65, 0);
    this.bubble.visible = false;
    this.bubbleRim = new THREE.Mesh(
      new THREE.SphereGeometry(1.08, 24, 18),
      curve(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, side: THREE.BackSide, depthWrite: false }))
    );
    this.bubble.add(this.bubbleRim);
    this.root.add(this.bubble);

    this.buildBall(pink);
    this.buildWings();
    this.buildShield();

    this.phase = 0;
    this.ballK = 0; // 0 = 正常形态，1 = 蜷成毛球
    this.catnipForm = 0;
    this.blinkT = 2;
    this.shadowForm = 0; // 0..1 影遁形态渐变
  }

  // 跳跃时蜷成的毛球：耳朵露在外面、尾巴绕一圈、眯眼笑、白爪爪
  buildBall(pink) {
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
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.19, 8), pink);
      inner.position.set(0, -0.03, -0.05);
      ear.add(inner);
      // 眯起来的笑眼 ^ ^
      const eye = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.013, 6, 12, Math.PI), basic('#d8f564'));
      eye.position.set(sx * 0.14, 0.12, -R + 0.01);
      eye.rotation.y = Math.PI;
      this.ballSpin.add(eye);
      const blush = new THREE.Mesh(new THREE.CircleGeometry(0.045, 12), basic('#ff8fb5', { transparent: true, opacity: 0.6 }));
      blush.position.set(sx * 0.22, 0.02, -R + 0.05);
      blush.rotation.y = Math.PI + sx * 0.45;
      this.ballSpin.add(blush);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), toon('#ff8fb5'));
    nose.position.set(0, 0.04, -R - 0.01);
    this.ballSpin.add(nose);
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), toon('#ffd24a', { emissive: '#6b4a00' }));
    bell.position.set(0, -0.12, -R - 0.02);
    this.ballSpin.add(bell);
    const pawMat = toon('#f4f0ff');
    const pawGeo = new THREE.SphereGeometry(0.075, 10, 8);
    for (const [x, y, z] of [[-0.1, -0.27, -0.36], [0.1, -0.27, -0.36], [-0.16, -0.38, -0.2], [0.16, -0.38, -0.2]]) {
      const paw = new THREE.Mesh(pawGeo, pawMat);
      paw.position.set(x, y, z);
      this.ballSpin.add(paw);
    }
    // 尾巴沿着球身绕半圈多
    this.tailMat = curve(new THREE.MeshToonMaterial({ color: '#3a3248', gradientMap }));
    const tail = this.part(this.ballSpin, new THREE.TorusGeometry(0.44, 0.08, 8, 28, Math.PI * 1.25), this.tailMat, [0.16, 0, 0], [0, Math.PI / 2, Math.PI * 0.55], [1, 1, 1], 1.12);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), toon('#f4f0ff'));
    tip.position.set(0.44 * Math.cos(Math.PI * 1.25), 0.44 * Math.sin(Math.PI * 1.25), 0);
    tail.add(tip); // 白色尾巴尖，翻滚时很显眼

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
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 6, 24), gold);
    halo.position.set(0, 0.55, -0.3);
    halo.rotation.x = Math.PI / 2;
    this.wings.add(halo);
    this.halo = halo;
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
      const a = (i / 8) * Math.PI * 2;
      const m = new THREE.Mesh(geo, card);
      m.position.set(Math.cos(a) * 0.85, Math.sin(i * 1.7) * 0.15, Math.sin(a) * 0.85);
      m.rotation.y = -a + Math.PI / 2;
      m.add(new THREE.Mesh(tapeGeo, tape));
      this.shieldRing.add(m);
    }
  }

  part(parent, geo, mat, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1], outline = 1.07) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...p);
    m.rotation.set(...r);
    m.scale.set(...s);
    const o = new THREE.Mesh(geo, this.outlineMat);
    o.scale.setScalar(outline);
    m.add(o);
    parent.add(m);
    this.outlined.push(o);
    return m;
  }

  /**
   * s: { mode, speed, y, vy, sliding, slideT, laneVel, t, menu, dead, deadT, invuln, shadow, bubble }
   */
  update(dt, s) {
    const t = s.t;
    const runRate = s.mode === 'run' ? 1.6 + s.speed * 0.09 : 0;
    this.phase += dt * Math.PI * 2 * runRate;
    const ph = this.phase;
    const air = s.y > 0.05 && !s.bubble;
    const balled = air && !s.dead && s.mode === 'run';

    // 朝向：菜单时面朝镜头
    const targetTurn = s.menu ? Math.PI : 0;
    this.turn.rotation.y += (targetTurn - this.turn.rotation.y) * Math.min(1, dt * 5);

    // 身体姿态
    let sy = 1, sz = 1, pitch = 0, bob = 0;
    if (s.dead) {
      const k = Math.min(1, s.deadT * 2.2);
      this.body.rotation.z = k * Math.PI * 0.5;
      this.body.position.y = 0;
      this.legs.forEach((l, i) => (l.rotation.x = Math.sin(t * 20 + i) * 0.3 * (1 - k)));
    } else {
      this.body.rotation.z += (0 - this.body.rotation.z) * Math.min(1, dt * 10);
      if (s.sliding) {
        sy = 0.5;
        sz = 1.25;
        pitch = 0.05;
        this.legs[0].rotation.x = this.legs[1].rotation.x = -1.2;
        this.legs[2].rotation.x = this.legs[3].rotation.x = 1.2;
      } else if (air) {
        pitch = THREE.MathUtils.clamp(-s.vy * 0.04, -0.35, 0.35);
        this.legs[0].rotation.x = this.legs[1].rotation.x = -0.9;
        this.legs[2].rotation.x = this.legs[3].rotation.x = 0.9;
      } else if (s.bubble) {
        this.legs.forEach((l, i) => (l.rotation.x = Math.sin(t * 6 + i * 1.5) * 0.6));
        pitch = Math.sin(t * 2) * 0.08;
      } else if (s.mode === 'run') {
        // 小跑：前后腿交替
        this.legs[0].rotation.x = Math.sin(ph) * 0.9;
        this.legs[1].rotation.x = Math.sin(ph + 0.6) * 0.9;
        this.legs[2].rotation.x = Math.sin(ph + Math.PI) * 0.9;
        this.legs[3].rotation.x = Math.sin(ph + Math.PI + 0.6) * 0.9;
        bob = Math.abs(Math.sin(ph)) * 0.09;
        pitch = Math.sin(ph * 2) * 0.03;
      } else {
        // 待机：坐姿呼吸
        this.legs.forEach((l, i) => (l.rotation.x += (0 - l.rotation.x) * Math.min(1, dt * 8)));
        bob = Math.sin(t * 2.2) * 0.015;
      }
      const k = Math.min(1, dt * 14);
      this.body.scale.y += (sy - this.body.scale.y) * k;
      this.body.scale.z += (sz - this.body.scale.z) * k;
      this.body.rotation.x += (pitch - this.body.rotation.x) * k;
      this.body.position.y = bob;
      // 换道时身体侧倾
      this.body.rotation.y = THREE.MathUtils.clamp(-s.laneVel * 0.05, -0.4, 0.4);
    }

    // 头部轻微晃动 & 菜单时歪头
    this.head.rotation.z = s.menu ? Math.sin(t * 1.3) * 0.15 : Math.sin(ph) * 0.04;
    this.head.rotation.x = s.menu ? Math.sin(t * 0.9) * 0.08 : 0;

    // 眨眼
    this.blinkT -= dt;
    const blink = this.blinkT < 0.12 ? 0.1 : 1;
    if (this.blinkT < 0) this.blinkT = 2 + Math.random() * 3;
    for (const e of this.eyes) e.scale.y = blink;

    // 尾巴：从臀部向上翘起的 S 形
    const sway = s.mode === 'run' ? 5 : 2;
    for (let i = 0; i < this.tail.length; i++) {
      const f = i / (this.tail.length - 1);
      const x = Math.sin(t * sway - f * 2.4) * 0.28 * f;
      const y = 0.58 + Math.pow(f, 1.2) * 0.72;
      const z = 0.56 + Math.sin(f * Math.PI * 0.5) * 0.42 - f * f * f * 0.22;
      this.tail[i].position.set(x, y, z);
    }

    // 影遁形态：半透明紫色幽影 + 发光描边
    const sf = this.shadowForm;
    this.furMat.emissive.setRGB(0.18 * sf, 0.05 * sf, 0.38 * sf);
    this.furMat.transparent = sf > 0.01;
    this.furMat.opacity = 1 - sf * 0.45;
    this.outlineMat.color.set(OUTLINE).lerp(new THREE.Color('#8f5bff'), sf);

    // 跳跃：蜷成毛球在空中翻滚
    this.ballK += ((balled ? 1 : 0) - this.ballK) * Math.min(1, dt * 20);
    const bk = this.ballK;
    const bodyS = Math.max(0.001, 1 - bk);
    this.turn.scale.setScalar(bodyS);
    this.turn.position.y = 0.55 * (1 - bodyS);
    this.turn.visible = bk < 0.97;
    this.ball.visible = bk > 0.03;
    if (this.ball.visible) {
      const stretch = THREE.MathUtils.clamp(s.vy * 0.012, -0.12, 0.12);
      this.ball.scale.set(bk * (1 - stretch * 0.5), bk * (1 + stretch), bk * (1 - stretch * 0.5));
      if (balled) this.ballSpin.rotation.x -= dt * 14; // 向前翻滚
      this.ball.rotation.y = THREE.MathUtils.clamp(-s.laneVel * 0.05, -0.4, 0.4);
    } else {
      this.ballSpin.rotation.x = 0;
    }

    // 翅膀：扑腾
    this.wings.visible = !!s.wings && !s.dead;
    if (this.wings.visible) {
      const flap = Math.sin(t * (air ? 18 : 8)) * (air ? 0.55 : 0.25);
      this.wingPivots[0].rotation.z = flap;
      this.wingPivots[1].rotation.z = -flap;
      this.wings.position.y = bk > 0.5 ? 0.82 : 0.85 + this.body.position.y;
      this.wings.position.z = bk > 0.5 ? 0.3 : 0.15;
      this.halo.position.y = 0.55 + Math.sin(t * 3) * 0.04;
      this.wings.scale.setScalar(s.wingsFade ?? 1);
    }

    // 纸箱护盾
    this.shieldRing.visible = !!s.shield && !s.dead;
    if (this.shieldRing.visible) this.shieldRing.rotation.y += dt * 2.5;

    // 猫薄荷：绿色发光描边
    this.catnipForm += ((s.catnip ? 1 : 0) - this.catnipForm) * Math.min(1, dt * 8);
    const cf = this.catnipForm;
    if (cf > 0.01) {
      this.furMat.emissive.r += 0.02 * cf;
      this.furMat.emissive.g += (0.2 + Math.sin(t * 20) * 0.08) * cf;
      this.furMat.emissive.b += 0.05 * cf;
      this.outlineMat.color.lerp(_green.setHSL((t * 0.8) % 1, 0.9, 0.65), cf);
    }

    // 受伤闪烁
    this.root.visible = !(s.invuln > 0 && !s.dead && Math.floor(s.invuln * 14) % 2 === 0 && sf < 0.5);
    this.shadow.visible = true;
  }
}
