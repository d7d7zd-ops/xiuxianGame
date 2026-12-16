// 公共材质工具：卡通渐变、"弯曲世界"顶点着色、几何体合并
import * as THREE from 'three';

// 弯曲世界：在视图空间里根据深度把远处的物体往下压，形成"小星球"般的梦幻地平线
export const curveUniforms = {
  uCurve: { value: 0.0017 },
  uBend: { value: 0.0 },
};

const CURVE_GLSL = /* glsl */ `
  float czz = min(mvPosition.z, 0.0);
  mvPosition.y -= czz * czz * uCurve;
  mvPosition.x += czz * czz * uBend;
`;

export function curveChunk() {
  return CURVE_GLSL;
}

export function curve(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uCurve = curveUniforms.uCurve;
    shader.uniforms.uBend = curveUniforms.uBend;
    const project = THREE.ShaderChunk.project_vertex.replace(
      'gl_Position = projectionMatrix * mvPosition;',
      CURVE_GLSL + '\ngl_Position = projectionMatrix * mvPosition;'
    );
    shader.vertexShader =
      'uniform float uCurve;\nuniform float uBend;\n' +
      shader.vertexShader.replace('#include <project_vertex>', project);
  };
  mat.customProgramCacheKey = () => 'curved-v1';
  return mat;
}

// 三阶卡通光照
function makeGradient() {
  const data = new Uint8Array([110, 110, 110, 255, 185, 185, 185, 255, 255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}
export const gradientMap = makeGradient();

const cache = new Map();
export function toon(color, opts = {}) {
  const key = 't' + color + JSON.stringify(opts);
  if (!cache.has(key)) {
    cache.set(key, curve(new THREE.MeshToonMaterial({ color, gradientMap, ...opts })));
  }
  return cache.get(key);
}
export function basic(color, opts = {}) {
  const key = 'b' + color + JSON.stringify(opts);
  if (!cache.has(key)) {
    cache.set(key, curve(new THREE.MeshBasicMaterial({ color, ...opts })));
  }
  return cache.get(key);
}

// 顶点色材质：用于合并后的多色道具，一个道具 = 一次绘制
export const vcToon = curve(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap }));
export const vcGlow = curve(new THREE.MeshBasicMaterial({ vertexColors: true }));
// 收集物用：带一点自发光，在暗色场景里也亮晶晶
export const vcBright = curve(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap, emissive: '#6b4500' }));

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

/**
 * 把多个简单几何体合并成一个带顶点色的几何体。
 * part: { g: geometry, c: color, p:[x,y,z], r:[x,y,z], s: number|[x,y,z] }
 */
export function mergeParts(parts) {
  let total = 0;
  const prepared = parts.map((pt) => {
    const g = pt.g.index ? pt.g.toNonIndexed() : pt.g.clone();
    const s = pt.s === undefined ? 1 : pt.s;
    _p.set(...(pt.p || [0, 0, 0]));
    _q.setFromEuler(_e.set(...(pt.r || [0, 0, 0])));
    if (Array.isArray(s)) _s.set(...s);
    else _s.set(s, s, s);
    _m.compose(_p, _q, _s);
    g.applyMatrix4(_m);
    total += g.attributes.position.count;
    return { g, c: pt.c, fn: pt.colorFn };
  });
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const col = new Float32Array(total * 3);
  let o = 0;
  for (const { g, c, fn } of prepared) {
    const n = g.attributes.position.count;
    const pa = g.attributes.position.array;
    pos.set(pa, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    _c.set(c);
    for (let i = 0; i < n; i++) {
      // colorFn(x, y, z, color)：按顶点位置上色，用来做渐变
      if (fn) fn(pa[i * 3], pa[i * 3 + 1], pa[i * 3 + 2], _c);
      col[(o + i) * 3] = _c.r;
      col[(o + i) * 3 + 1] = _c.g;
      col[(o + i) * 3 + 2] = _c.b;
    }
    o += n;
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * 构建道具：lit 部分用卡通光照，glow 部分不受光（发光），返回可复用的"模板"。
 */
export function makeProp(lit = [], glow = []) {
  return {
    lit: lit.length ? mergeParts(lit) : null,
    glow: glow.length ? mergeParts(glow) : null,
  };
}

export function instantiate(tpl, litMat) {
  const g = new THREE.Group();
  if (tpl.lit) {
    const m = new THREE.Mesh(tpl.lit, litMat || vcToon);
    m.frustumCulled = false;
    g.add(m);
  }
  if (tpl.glow) {
    const m = new THREE.Mesh(tpl.glow, vcGlow);
    m.frustumCulled = false;
    g.add(m);
  }
  return g;
}

// 常用几何体（共享，合并时会被复制）
export const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(1, 14, 10),
  sphereHi: new THREE.SphereGeometry(1, 20, 14),
  hemi: new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
  cone: new THREE.ConeGeometry(1, 1, 12),
  torus: new THREE.TorusGeometry(1, 0.3, 8, 20),
  octa: new THREE.OctahedronGeometry(1, 0),
  ico: new THREE.IcosahedronGeometry(1, 0),
};
