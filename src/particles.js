// 轻量粒子系统：一个 Points = 一次绘制
import * as THREE from 'three';
import { curveUniforms, curveChunk } from './materials.js';

export const pointScale = { value: 600 };

function makeMaterial(additive) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCurve: curveUniforms.uCurve,
      uBend: curveUniforms.uBend,
      uScale: pointScale,
    },
    vertexShader: /* glsl */ `
      uniform float uCurve;
      uniform float uBend;
      uniform float uScale;
      attribute float size;
      attribute float alpha;
      attribute vec3 color;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vColor = color;
        vAlpha = alpha;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        ${curveChunk()}
        gl_PointSize = size * uScale / max(0.1, -mvPosition.z);
        gl_Position = projectionMatrix * mvPosition;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float d = length(p);
        // 柔和圆点 + 十字星芒
        float core = smoothstep(0.5, 0.0, d);
        float star = max(0.0, 1.0 - abs(p.x) * 14.0) * smoothstep(0.5, 0.0, abs(p.y))
                   + max(0.0, 1.0 - abs(p.y) * 14.0) * smoothstep(0.5, 0.0, abs(p.x));
        float a = (core * core + star * 0.5) * vAlpha;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vColor, a);
      }`,
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}

export class Particles {
  constructor(max = 300, additive = true) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.cursor = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(g, makeMaterial(additive));
    this.points.frustumCulled = false;
    this.geo = g;
    this._c = new THREE.Color();
  }

  emit(x, y, z, color, count = 8, opt = {}) {
    const speed = opt.speed ?? 3;
    const size = opt.size ?? 0.25;
    const life = opt.life ?? 0.7;
    const grav = opt.gravity ?? -4;
    const up = opt.up ?? 1.5;
    const spread = opt.spread ?? 0.2;
    this._c.set(color);
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      this.pos[i * 3] = x + (Math.random() - 0.5) * spread;
      this.pos[i * 3 + 1] = y + (Math.random() - 0.5) * spread;
      this.pos[i * 3 + 2] = z + (Math.random() - 0.5) * spread;
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * speed;
      this.vel[i * 3] = Math.cos(a) * e;
      this.vel[i * 3 + 1] = up + (Math.random() - 0.3) * speed;
      this.vel[i * 3 + 2] = Math.sin(a) * e + (opt.vz ?? 0);
      this.col[i * 3] = this._c.r;
      this.col[i * 3 + 1] = this._c.g;
      this.col[i * 3 + 2] = this._c.b;
      this.life[i] = this.maxLife[i] = life * (0.7 + Math.random() * 0.6);
      this.size0[i] = size * (0.6 + Math.random() * 0.8);
      this.grav[i] = grav;
    }
  }

  // worldDz：世界整体向镜头移动的距离（粒子跟着地面走）
  update(dt, worldDz = 0) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / this.maxLife[i]);
      this.vel[i * 3 + 1] += this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt + worldDz;
      this.alpha[i] = k;
      this.size[i] = this.size0[i] * (0.4 + 0.6 * k);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;
  }

  clear() {
    this.life.fill(0);
    this.alpha.fill(0);
  }
}

// 环境漂浮粒子（糖霜 / 萤火虫 / 星光），在镜头前方循环
export class Ambient {
  constructor(count = 90) {
    this.count = count;
    this.pos = new Float32Array(count * 3);
    this.col = new Float32Array(count * 3);
    this.size = new Float32Array(count);
    this.alpha = new Float32Array(count);
    this.seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.pos[i * 3] = (Math.random() - 0.5) * 34;
      this.pos[i * 3 + 1] = 0.5 + Math.random() * 7;
      this.pos[i * 3 + 2] = -Math.random() * 90 + 8;
      this.seed[i] = Math.random() * 100;
      this.size[i] = 0.12 + Math.random() * 0.22;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(g, makeMaterial(true));
    this.points.frustumCulled = false;
    this.geo = g;
    this.color = new THREE.Color('#ffffff');
  }

  update(dt, t, worldDz) {
    for (let i = 0; i < this.count; i++) {
      const s = this.seed[i];
      let z = this.pos[i * 3 + 2] + worldDz + dt * 0.5;
      if (z > 8) {
        z -= 98;
        this.pos[i * 3] = (Math.random() - 0.5) * 34;
        this.pos[i * 3 + 1] = 0.5 + Math.random() * 7;
      }
      this.pos[i * 3 + 2] = z;
      this.pos[i * 3] += Math.sin(t * 0.7 + s) * dt * 0.4;
      this.pos[i * 3 + 1] += Math.cos(t * 0.9 + s) * dt * 0.3;
      this.alpha[i] = 0.45 + 0.45 * Math.sin(t * 2.5 + s * 3);
      this.col[i * 3] = this.color.r;
      this.col[i * 3 + 1] = this.color.g;
      this.col[i * 3 + 2] = this.color.b;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;
  }
}
