// 甜点 Boss：在小猫前方倒着跑，按节拍发动攻击；隔一阵会冲过来——
// 这时巨猫以上（或雪球）迎面撞上去算一击，3 击打败；太小的猫要换道躲开。25 秒没打败它会自己离开。
import * as THREE from 'three';
import { instantiate, vcBright } from './materials.js';
import { buildBoss, BOSS_INFO } from './themes.js';
import { LANE_X, BEAT } from './world.js';

export const BOSS_TIME = 30;
const CHASE_AHEAD = 18;
const BOSS_HW = 1.25;

export class Boss {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.tpls = { cake: buildBoss('cake'), pudding: buildBoss('pudding'), cloud: buildBoss('cloud') };
    this.a = null;
  }

  get active() {
    return !!this.a;
  }

  start(type) {
    this.stop();
    const tpl = this.tpls[type];
    const root = new THREE.Group();
    const layers = tpl.layers.map((l) => {
      const g = instantiate(l, vcBright);
      root.add(g);
      return g;
    });
    root.traverse((m) => (m.frustumCulled = false));
    this.scene.add(root);
    this.a = {
      type, info: BOSS_INFO[type], root, layers, float: tpl.float,
      hp: 3, t: 0, ahead: 70, lane: 1, x: 0, phase: 'enter',
      attackT: 2, attacks: 0, tauntT: 4, flying: [], flash: 0, leaveT: 0, scale: 1.25,
    };
    return this.a;
  }

  stop() {
    if (!this.a) return;
    this.scene.remove(this.a.root);
    for (const f of this.a.flying) this.scene.remove(f.obj);
    this.a = null;
  }

  /**
   * ctx: { G, big: bool 能不能撞伤 Boss, catHW, catHD, onHit(hp), onDefeat(), onLeave(), onContact(), onTaunt(), onAttack() }
   */
  update(dt, ctx) {
    const a = this.a;
    if (!a) return;
    const G = ctx.G;
    a.t += dt;
    a.flash = Math.max(0, a.flash - dt * 3);

    // 被撞飞的蛋糕层
    for (let i = a.flying.length - 1; i >= 0; i--) {
      const f = a.flying[i];
      f.vy -= 22 * dt;
      f.obj.position.x += f.vx * dt;
      f.obj.position.y += f.vy * dt;
      f.obj.position.z += f.vz * dt;
      f.obj.rotation.x += f.spin * dt;
      f.obj.rotation.z += f.spin * 0.6 * dt;
      if (f.obj.position.y < -12) {
        this.scene.remove(f.obj);
        a.flying.splice(i, 1);
      }
    }

    if (a.phase === 'dead') {
      if (!a.flying.length) this.stop();
      return;
    }

    if (a.phase === 'enter') {
      a.ahead += (CHASE_AHEAD - a.ahead) * Math.min(1, dt * 1.5);
      if (a.ahead < CHASE_AHEAD + 1) a.phase = 'chase';
    } else if (a.phase === 'chase') {
      a.ahead += (CHASE_AHEAD - a.ahead) * Math.min(1, dt * 3);
      // 按节拍攻击：每 3 拍一次，每 2 次攻击换一条道
      a.attackT -= dt;
      if (a.attackT <= 0) {
        a.attackT = BEAT * 3;
        this.attack(G);
        a.attacks++;
        if (a.attacks % 2 === 0) a.lane = Math.floor(Math.random() * 3);
        ctx.onAttack();
      }
      a.tauntT -= dt;
      if (a.tauntT <= 0) {
        a.phase = 'taunt';
        a.lane = Math.floor(Math.random() * 3);
        ctx.onTaunt(a.lane);
      }
    } else if (a.phase === 'taunt') {
      // 先停一下（蓄力），再冲过来
      a.tauntT -= dt;
      const charge = a.tauntT < -0.6;
      if (charge) a.ahead -= 11 * dt;
      const dx = Math.abs(a.x - G.x);
      if (charge && a.ahead < ctx.catHD + 1.2 * a.scale && dx < BOSS_HW * a.scale * 0.8 + ctx.catHW) {
        if (ctx.big) this.hit(ctx);
        else ctx.onContact();
        a.phase = 'retreat';
      } else if (a.ahead < 0.3) {
        a.phase = 'retreat';
      }
    } else if (a.phase === 'retreat') {
      a.ahead += 16 * dt;
      if (a.ahead >= CHASE_AHEAD) {
        a.phase = 'chase';
        a.tauntT = 4.5 + Math.random();
      }
    } else if (a.phase === 'leave') {
      a.leaveT += dt;
      a.ahead += 25 * dt;
      if (a.leaveT > 2.2) {
        this.stop();
        return;
      }
    }

    if (a.phase !== 'leave' && a.t > BOSS_TIME) {
      a.phase = 'leave';
      ctx.onLeave();
    }

    // 位置与动画
    a.x += (LANE_X[a.lane] - a.x) * Math.min(1, dt * 3);
    const bob = a.float > 0 ? Math.sin(a.t * 2.5) * 0.2 : Math.abs(Math.sin(a.t * 8)) * 0.18;
    const shake = a.phase === 'taunt' && a.tauntT > -0.6 ? (Math.random() - 0.5) * 0.25 : 0;
    a.root.position.set(a.x + shake, a.float + bob + (a.phase === 'leave' ? a.leaveT * a.leaveT * 3 : 0), -a.ahead);
    a.root.rotation.z = Math.sin(a.t * (a.float > 0 ? 2 : 8)) * 0.05;
    // 跟着小猫的体型变大，免得巨猫时 Boss 显得太小
    a.scale += (1.25 * Math.max(1, ctx.G.scale * 0.6) - a.scale) * Math.min(1, dt * 2);
    const s = 1 + a.flash * 0.12;
    a.root.scale.set(a.scale * s, a.scale / s, a.scale * s);
  }

  attack(G) {
    const a = this.a;
    const d = G.runDist + a.ahead - 1.5;
    const th = a.info.theme;
    if (a.type === 'cake') {
      this.world.addObstacle('roll', a.lane, d, th);
    } else if (a.type === 'pudding') {
      this.world.addGoo(a.lane, d - 1);
    } else {
      const e = this.world.addObstacle('low', Math.floor(Math.random() * 3), d, th);
      e.drop = 6; // 从天上掉下来
    }
  }

  hit(ctx) {
    const a = this.a;
    a.hp--;
    a.flash = 1;
    const layer = a.layers[a.hp];
    if (layer) this.fling(layer, 1);
    ctx.onHit(a.hp);
    if (a.hp <= 0) {
      for (const l of a.layers) if (l.parent === a.root) this.fling(l, 1.4);
      a.phase = 'dead';
      ctx.onDefeat();
    }
  }

  fling(obj, power) {
    const a = this.a;
    const wp = new THREE.Vector3();
    obj.getWorldPosition(wp);
    a.root.remove(obj);
    obj.position.copy(wp);
    this.scene.add(obj);
    a.flying.push({ obj, vx: (Math.random() - 0.5) * 10 * power, vy: (10 + Math.random() * 6) * power, vz: -4 - Math.random() * 6, spin: (Math.random() - 0.5) * 10 });
  }
}
