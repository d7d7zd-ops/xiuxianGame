// 梦游小黑猫 —— 主循环与玩法逻辑
import * as THREE from 'three';
import { curveUniforms, instantiate, vcBright, curve, gradientMap } from './materials.js';
import { THEMES, THEME_LEN, themeIndexAt, OBSTACLE_NAMES, BOSS_INFO } from './themes.js';
import { World, LANE_X, BEAT, FOOD_VALUE, FORMS } from './world.js';
import { Cat } from './cat.js';
import { Particles, Ambient, pointScale } from './particles.js';
import { Sound } from './audio.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { Achievements, ACHIEVEMENTS, newRun } from './achievements.js';
import { SKINS, Shop } from './skins.js';
import { LocalBoard, OnlineBoard, cleanNick } from './leaderboard.js';
import { Daily, untilMidnight, CHEST_REWARD } from './daily.js';
import { Boss, BOSS_TIME } from './boss.js';
import { RECIPES, Codex, RecipeTracker, INGREDIENT_NAMES, FOOD_NAMES } from './recipes.js';
import { Upgrades, UPGRADES, MAX_LEVEL } from './upgrades.js';
import { tuneEnabled, mountTune } from './tune.js';

/* ---------------- 可调参数（难度偏低） ---------------- */
const CFG = {
  startSpeed: 10,
  maxSpeed: 18.5,
  accel: 0.055, // 每秒加速
  gravity: 30,
  jumpV: 10.2, // 跳高约 1.7，滞空约 0.68 秒
  slideTime: 0.7,
  maxHearts: 3,
  invuln: 1.6,
  formTime: 6, // 形态持续时间（不含升级）
  recipeTime: 6, // 菜谱形态持续时间
  feastTime: 60, // 大胃王挑战时长
  formFull: 25, // 形态美食的饱腹值
  bubbleTime: 6,
  magnetTime: 6,
  reviveCost: 30,
  bellTime: 10, // 金铃铛：小鱼干翻倍
  maxFull: 500, // 饱腹值上限
  digestMul: 1, // 试玩面板可调：全局消化倍率
  intakeMul: 1, // 试玩面板可调：全局吸收倍率
  jumpScale: 1, // 试玩面板可调：跳跃高度倍率
  laneScale: 1, // 试玩面板可调：换道速度倍率
  burpPer100: 15, // 打嗝：每 100 饱腹值清掉前方多少米
  burpSpeed: 70, // 冲击波推进速度（米/秒）
};

/* ---------------- 体型：5 档（数值见 docs/吃货大猫-玩法方案.md 第 3 章） ---------------- */
const TIERS = [
  { name: '小猫', scale: 1.0, speed: 1.0, jump: 1.7, laneT: 0.18, hw: 0.3, digest: 0, cam: [0, 0, 0, 9] },
  // cam: [镜头后退, 镜头升高, FOV 增加, 看向前方多远]。猫在画面里只放大一点点，主要是"世界变小了"
  { name: '圆猫', scale: 1.35, speed: 1.05, jump: 2.0, laneT: 0.19, hw: 0.45, digest: 6, cam: [1.4, 0.8, 2, 10] },
  { name: '大猫', scale: 1.9, speed: 1.12, jump: 2.3, laneT: 0.21, hw: 0.9, digest: 12, cam: [4.0, 2.6, 4, 13] },
  { name: '巨猫', scale: 2.7, speed: 1.2, jump: 2.8, laneT: 0.23, hw: 1.6, digest: 14, cam: [7.5, 5.0, 6, 17] },
  { name: '怪兽猫', scale: 4.0, speed: 1.3, jump: 3.4, laneT: 0.26, hw: 2.6, digest: 25, cam: [12, 8.5, 9, 22] },
];
const tierOf = (F) => Math.min(4, Math.floor(F / 100));
// 越大越吃不下：同样的美食，体型越大涨得越少（怪兽猫已经撑满了）
const INTAKE = [1.0, 0.85, 0.5, 0.4, 0.15];
// 档位之间平滑插值（用于速度、镜头）
function tierLerp(k, fn) {
  const a = Math.max(0, Math.min(4, Math.floor(k)));
  const b = Math.min(4, a + 1);
  const f = k - a;
  return fn(TIERS[a]) * (1 - f) + fn(TIERS[b]) * f;
}

const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem(k);
      return v === null ? d : v;
    } catch (e) {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch (e) { /* ignore */ }
  },
};

/* ---------------- 渲染器 & 场景 ---------------- */
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(pixelRatio);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#ffd9e8', 30, 130);
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 600);
camera.position.set(0, 1.3, 3.6);

// 天空：渐变 + 太阳/月亮光晕 + 星星
const skyUniforms = {
  top: { value: new THREE.Color() },
  bot: { value: new THREE.Color() },
  glowCol: { value: new THREE.Color() },
  glowDir: { value: new THREE.Vector3(0, 0.35, -1).normalize() },
  stars: { value: 0 },
  time: { value: 0 },
};
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(400, 32, 16),
  new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top; uniform vec3 bot; uniform vec3 glowCol; uniform vec3 glowDir;
      uniform float stars; uniform float time;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(bot, top, smoothstep(-0.05, 0.55, h));
        float g = max(0.0, dot(d, normalize(glowDir)));
        col += glowCol * (pow(g, 220.0) * 1.2 + pow(g, 12.0) * 0.25 + pow(g, 3.0) * 0.08);
        if (stars > 0.0) {
          vec3 p = floor(d * 160.0);
          float n = fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          float s = step(0.993, n) * smoothstep(0.02, 0.3, h);
          col += vec3(s * stars * (0.55 + 0.45 * sin(time * 2.5 + n * 80.0)));
        }
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  })
);
sky.renderOrder = -1;
scene.add(sky);

const hemi = new THREE.HemisphereLight('#ffffff', '#ffb3d9', 1.6);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff1dc', 1.3);
sun.position.set(-4, 10, 6);
scene.add(sun);

const world = new World(scene);
const cat = new Cat();
const shop = new Shop();
const board = new LocalBoard();
const online = new OnlineBoard();
const daily = new Daily();
const codex = new Codex();
const recipeTracker = new RecipeTracker();
const upgrades = new Upgrades();
const boardFeast = new LocalBoard('dk_board_feast');
const onlineFeast = new OnlineBoard('feast');
const boss = new Boss(scene, world);
cat.applySkin(shop.current);
scene.add(cat.root, cat.shadow);
const sparks = new Particles(260, true);
const puffs = new Particles(160, false);
const ambient = new Ambient(90);
scene.add(sparks.points, puffs.points, ambient.points);

// 毛线球磁铁生效时绕着小猫转的小毛线球
const orbitYarn = instantiate(world.pick.can, vcBright);
orbitYarn.scale.setScalar(0.7);
orbitYarn.visible = false;
scene.add(orbitYarn);

// 打嗝冲击波：沿跑道向前推进的半透明弧面
const shockwave = new THREE.Mesh(
  new THREE.TorusGeometry(3.6, 0.35, 8, 40, Math.PI),
  new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.7, depthWrite: false })
);
shockwave.visible = false;
shockwave.frustumCulled = false;
scene.add(shockwave);

// 雪球：外壳旋转，猫耳朵和尾巴露在上面不转
const snowball = new THREE.Group();
const snowSpin = new THREE.Group();
snowball.add(snowSpin);
{
  const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), curve(new THREE.MeshToonMaterial({ color: '#f2f9ff', gradientMap })));
  shell.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.06, 2), curve(new THREE.MeshBasicMaterial({ color: '#8fd0ff', side: THREE.BackSide }))));
  snowSpin.add(shell);
  const earMat = curve(new THREE.MeshToonMaterial({ color: '#1d1a24', gradientMap }));
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.32, 8), earMat);
    ear.position.set(sx * 0.3, 0.98, 0.05);
    ear.rotation.z = -sx * 0.35;
    snowball.add(ear);
  }
  const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.45, 4, 8), earMat);
  tail.position.set(0.15, 0.7, 0.85);
  tail.rotation.x = -0.6;
  snowball.add(tail);
}
snowball.visible = false;
snowball.traverse((m) => (m.frustumCulled = false));
scene.add(snowball);

// 喷火猫的火焰：从嘴里喷出的锥形火舌
const flame = new THREE.Group();
{
  const outer = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#ff5a1f', transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }));
  const inner = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.85, 12, 1, true), new THREE.MeshBasicMaterial({ color: '#ffe066', transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  // 锥尖朝向小猫的嘴，开口朝前
  outer.rotation.x = Math.PI / 2;
  outer.position.z = -0.5;
  inner.rotation.x = Math.PI / 2;
  inner.position.z = -0.42;
  flame.add(outer, inner);
}
flame.visible = false;
flame.traverse((m) => (m.frustumCulled = false));
scene.add(flame);

// 奶昔巨浪：小猫前方一道粉白色的浪
const wave = new THREE.Group();
{
  // 粉色浪身 + 卷起的白色浪尖
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 8.2, 24, 1, true, 0, Math.PI), curve(new THREE.MeshToonMaterial({ color: '#ffb6dc', gradientMap, side: THREE.DoubleSide })));
  body.rotation.set(0, 0, Math.PI / 2);
  const crest = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 8.4, 16), curve(new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap })));
  crest.rotation.set(0, 0, Math.PI / 2);
  crest.position.set(0, 1.25, -0.5);
  wave.add(body, crest);
}
wave.visible = false;
wave.traverse((m) => (m.frustumCulled = false));
scene.add(wave);

// 果冻落地的震波圈
const quakeRing = new THREE.Mesh(
  new THREE.RingGeometry(0.8, 1.0, 40),
  curve(new THREE.MeshBasicMaterial({ color: '#b9f5d6', transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }))
);
quakeRing.rotation.x = -Math.PI / 2;
quakeRing.visible = false;
quakeRing.userData.t = 0;
quakeRing.frustumCulled = false;
scene.add(quakeRing);

const sound = new Sound();
const ui = new UI();

/* ---------------- 环境（主题配色插值） ---------------- */
const GLOW_DIRS = [new THREE.Vector3(0.25, 0.32, -1), new THREE.Vector3(-0.45, 0.42, -1), new THREE.Vector3(0.3, 0.5, -1)];
const env = {
  skyTop: new THREE.Color(), skyBot: new THREE.Color(), fog: new THREE.Color(), glow: new THREE.Color(),
  hemiSky: new THREE.Color(), hemiGround: new THREE.Color(), sun: new THREE.Color(), ambient: new THREE.Color(),
  hemiI: 1, sunI: 1, stars: 0, fogNear: 30, fogFar: 130, glowDir: new THREE.Vector3(),
};
const _tc = new THREE.Color();
function applyEnv(idx, k) {
  const th = THEMES[idx];
  for (const key of ['skyTop', 'skyBot', 'fog', 'glow', 'hemiSky', 'hemiGround', 'sun', 'ambient']) {
    env[key].lerp(_tc.set(th[key]), k);
  }
  env.hemiI += (th.hemiI - env.hemiI) * k;
  env.sunI += (th.sunI - env.sunI) * k;
  env.stars += (th.stars - env.stars) * k;
  env.fogNear += (th.fogNear - env.fogNear) * k;
  env.fogFar += (th.fogFar - env.fogFar) * k;
  env.glowDir.lerp(GLOW_DIRS[idx], k);

  skyUniforms.top.value.copy(env.skyTop);
  skyUniforms.bot.value.copy(env.skyBot);
  skyUniforms.glowCol.value.copy(env.glow);
  skyUniforms.glowDir.value.copy(env.glowDir);
  skyUniforms.stars.value = env.stars;
  scene.fog.color.copy(env.fog);
  scene.fog.near = env.fogNear;
  scene.fog.far = env.fogFar;
  hemi.color.copy(env.hemiSky);
  hemi.groundColor.copy(env.hemiGround);
  hemi.intensity = env.hemiI;
  sun.color.copy(env.sun);
  sun.intensity = env.sunI;
  ambient.color.copy(env.ambient);
  // 夜晚场景里让小鱼干更亮，保持金灿灿
  vcBright.emissiveIntensity = 0.8 + env.stars * 1.6;
}

/* ---------------- 游戏状态 ---------------- */
const G = {
  state: 'menu', // menu | run | countdown | paused | dying | over
  t: 0,
  runDist: 0,
  speed: CFG.startSpeed,
  slow: 1, // 受伤后短暂减速
  timeScale: 1, // 新手引导时的慢动作
  lane: 1,
  prevLane: 1,
  x: 0,
  laneVel: 0,
  y: 0,
  vy: 0,
  grounded: true,
  coyote: 0,
  jumpBuffer: 0,
  sliding: false,
  slideT: 0,
  slideQueued: false,
  hearts: CFG.maxHearts,
  maxHearts: CFG.maxHearts,
  invuln: 0,
  fish: 0,
  bonus: 0,
  bubbleT: 0,
  magnetT: 0,
  combo: 0,
  comboT: 0,
  themeIdx: 0,
  deadT: 0,
  reviveUsed: false,
  shake: 0,
  countdown: 0,
  tutorial: store.get('dk_tut', '0') !== '1',
  seenPowers: {},
  bellT: 0,
  chiliT: 0,
  jellyT: 0,
  iceT: 0,
  form: null, // 当前形态：marsh 气球猫 / ice 雪球猫 / chili 喷火猫 / jelly 弹弹猫 / can 吸吸猫
  snowR: 0, // 雪球半径
  snowCount: 0,
  wobble: 0, // 果冻落地的弹动
  burnPop: 0,
  airJumps: 0,
  shield: false,
  F: 0, // 饱腹值
  tier: 0,
  camK: 0, // 镜头跟随的档位（平滑）
  speedK: 0, // 速度跟随的档位（平滑）
  scale: 1, // 体型缩放（带弹簧过冲）
  scaleV: 0,
  bite: 0, // 吃一口的回弹
  foodCombo: 0,
  foodComboT: 0,
  hitStop: 0, // 顿帧
  lastStopAt: -1,
  slowMo: 0, // 升档慢动作
  burp: null, // 正在推进的打嗝冲击波
  inHole: null, // 正在钻的猫洞
  burpHinted: store.get('dk_tut_burp', '0') === '1',
  mode: 'run', // run 普通 / feast 大胃王挑战
  recipeId: null,
  recipeT: 0,
  feastT: 0,
  peakF: 0,
  eaten: 0,
  bossDone: new Set(),
  projSpeed: (d) => Math.min(CFG.maxSpeed, G.speed + (CFG.accel * Math.max(0, d - G.runDist)) / Math.max(1, G.speed)),
  run: newRun(),
  best: Number(store.get('dk_best', '0')) || 0,
};

// 调试：?start=1000 直接从某个距离开始（方便查看后面的场景）
const params = new URLSearchParams(location.search);
let DEBUG_START = Math.max(0, Number(params.get('start')) || 0);
if (params.has('debug')) {
  window.__dk = { G, CFG, renderer, shop, cat, daily, board, online, get ach() { return ach; } };
  window.__ents = () => world.entities;
  window.__world = world;
  window.__feed = (n) => eat(n, null);
  window.__burp = () => burp();
  window.__boss = boss;
  window.__codex = codex;
  window.__recipe = (id) => triggerRecipe(RECIPES.find((r) => r.id === id));
}

function vibrate(p) {
  try {
    if (navigator.vibrate) navigator.vibrate(p);
  } catch (e) { /* 部分内嵌环境不允许震动 */ }
}

const _c = new THREE.Color();
let achTimer = 0.5;
const ach = new Achievements((a) => {
  ui.achievement(a);
  sound.achieve();
});

// 跑步途中完成每日任务时弹一下提示
const dailyNotified = new Set();
function markDailyNotified() {
  for (const q of daily.list()) if (q.done) dailyNotified.add(daily.data.date + q.i);
}
function checkDailyLive() {
  if (daily.ensureToday()) dailyNotified.clear();
  for (const q of daily.list(daily.live(G.run))) {
    const key = daily.data.date + q.i;
    if (q.done && !q.claimed && !dailyNotified.has(key)) {
      dailyNotified.add(key);
      ui.achievement({ label: '每日任务完成', name: q.text, desc: `回到主页领取 ${q.reward} 条小鱼干`, glyph: '任', c: '#e8508f' });
      sound.achieve();
    }
  }
}

function achExtra() {
  return { skins: shop.owned.size, recipes: codex.discovered, upgradeMax: upgrades.maxed };
}

function syncRunStats() {
  const r = G.run;
  r.dist = G.runDist - DEBUG_START;
  r.score = score();
  r.cleanBest = Math.max(r.cleanBest, G.runDist - r.cleanFrom);
}

function score() {
  return Math.floor(G.runDist + G.fish * 10 + G.bonus);
}

function resetRun() {
  Object.assign(G, {
    t: 0, runDist: 0, speed: CFG.startSpeed, slow: 1, timeScale: 1,
    lane: 1, prevLane: 1, x: 0, laneVel: 0, y: 0, vy: 0, grounded: true, coyote: 0, jumpBuffer: 0,
    sliding: false, slideT: 0, slideQueued: false, hearts: CFG.maxHearts, invuln: 0,
    fish: 0, bonus: 0, bubbleT: 0, magnetT: 0, combo: 0, comboT: 0,
    themeIdx: 0, deadT: 0, reviveUsed: false, shake: 0,
    bellT: 0, chiliT: 0, jellyT: 0, iceT: 0, form: null, snowR: 0, snowCount: 0, wobble: 0, burnPop: 0,
    airJumps: 0, shield: false, run: newRun(),
    F: 0, tier: 0, camK: 0, speedK: 0, scale: 1, scaleV: 0, bite: 0, foodCombo: 0, foodComboT: 0,
    hitStop: 0, lastStopAt: -1, slowMo: 0, burp: null, inHole: null,
    recipeId: null, recipeT: 0, feastT: 0, peakF: 0, eaten: 0, bossDone: new Set(),
  });
  recipeTracker.reset();
  boss.stop();
  ui.bossBar(null);
  ui.recipeHint('');
  if (DEBUG_START) {
    G.runDist = DEBUG_START;
    G.themeIdx = themeIndexAt(DEBUG_START);
    G.tutorial = false;
  }
  G.run.cleanFrom = G.runDist;
  G.run.themes = new Set([G.themeIdx]);
  ach.startRun();
  markDailyNotified();
  world.reset(G.runDist);
  sparks.clear();
  puffs.clear();
  cat.shadowForm = 0;
  cat.bubble.visible = false;
  orbitYarn.visible = false;
  shockwave.visible = false;
  snowball.visible = false;
  wave.visible = false;
  clearSnowLumps();
  sound.setLayer(0);
  applyEnv(G.themeIdx, 1);
  sound.setTheme(THEMES[G.themeIdx]);
  ui.hint('');
  ui.vignette('');
}

/* ---------------- 动作 ---------------- */
function canControl() {
  return G.state === 'run';
}

function doSwipe(dir) {
  if (!canControl()) return;
  if (G.iceT > 0 && (dir === 'up' || dir === 'down')) return; // 雪球只能左右滚
  if (G.inHole && dir !== 'down') {
    // 在猫洞里只能往前钻
    sound.bump();
    return;
  }
  if (dir === 'left' || dir === 'right') {
    const nl = THREE.MathUtils.clamp(G.lane + (dir === 'left' ? -1 : 1), 0, 2);
    if (nl === G.lane) {
      sound.bump();
      G.shake = Math.max(G.shake, 0.12);
      return;
    }
    G.prevLane = G.lane;
    G.lane = nl;
    sound.lane();
  } else if (dir === 'up') {
    if (G.bubbleT > 0) return;
    if (G.grounded || G.coyote > 0) jump();
    else if (G.jellyT > 0) doubleJump(); // 弹弹猫：空中可以一直跳
    else G.jumpBuffer = 0.18;
  } else if (dir === 'down') {
    if (G.bubbleT > 0) return;
    if (!G.grounded) {
      G.vy = Math.min(G.vy, -22); // 空中下滑：快速落地并接滑铲
      G.slideQueued = true;
    } else startSlide();
  }
}

function jumpV() {
  // 跳高随体型按 √ 增长
  return Math.sqrt(2 * CFG.gravity * TIERS[G.tier].jump * CFG.jumpScale);
}

function jump() {
  G.vy = jumpV() * (G.jellyT > 0 ? 1.12 : 1);
  G.grounded = false;
  G.coyote = 0;
  G.jumpBuffer = 0;
  G.sliding = false;
  G.slideT = 0;
  G.airJumps = 1;
  G.run.jumps++;
  sound.jump();
  puffs.emit(G.x, 0.1, 0.2, '#ffffff', 6, { speed: 1.5, up: 0.5, size: 0.35, life: 0.45, gravity: 0 });
}

// 天使翅膀：空中再跳一次
function doubleJump() {
  G.airJumps--;
  G.vy = jumpV() * (G.jellyT > 0 ? 1.05 : 0.95);
  G.wobble = 0.6;
  G.slideQueued = false;
  G.run.doubleJumps++;
  sound.tone(620, 0.2, { type: 'sine', vol: 0.16, slide: 2 });
  sound.tone(1240, 0.15, { type: 'triangle', vol: 0.06, delay: 0.05 });
  sparks.emit(G.x, G.y + 0.7, 0.2, '#ffffff', 14, { speed: 2.5, up: -0.5, size: 0.3, life: 0.6, gravity: -2 });
}

function startSlide() {
  G.sliding = true;
  G.slideT = CFG.slideTime;
  G.slideQueued = false;
  G.run.slides++;
  sound.slide();
}

/* ---------------- 体型：吃、升档、掉档、打嗝 ---------------- */
function setTier(t, cause) {
  const old = G.tier;
  if (t === old) return;
  G.tier = t;
  sound.setLayer(t);
  if (t > old) {
    // 升档：短暂慢动作 + 无敌，弹簧过冲，镜头拉远
    G.slowMo = 0.25;
    G.invuln = Math.max(G.invuln, 0.35);
    G.scaleV += 3.5;
    G.run.maxTier = Math.max(G.run.maxTier, t);
    if (t === 3) G.run.giants++;
    if (t === 4) G.run.monsters++;
    if (t >= 2) G.run.giantSmash = old >= 2 ? G.run.giantSmash : 0;
    sound.tierUp(t);
    ui.flash(t >= 3 ? '#ffe27a' : '#ffffff', t >= 3 ? 0.55 : 0.3);
    ui.pop(t === 4 ? '怪兽猫来啦！！' : `变成${TIERS[t].name}！`, 'gold');
    vibrate(30);
    sparks.emit(G.x, 0.8 * G.scale, 0, '#ffe27a', 16 + t * 8, { speed: 3 + t, up: 2.5, size: 0.35, life: 0.8 });
    if (t >= 2 && !G.burpHinted) {
      G.burpHinted = true;
      store.set('dk_tut_burp', '1');
      ui.hint('tap', '吃饱啦！可以打嗝', '双击屏幕或点右下角：冲走前方障碍，变回小猫');
      setTimeout(() => ui.hint(''), 3400);
    }
  } else if (cause === 'digest') {
    sound.deflate();
    puffs.emit(G.x, 0.8 * G.scale, 0.3, '#ffffff', 8, { speed: 2, up: 0.6, size: 0.45, life: 0.5, gravity: 0 });
  }
}

function eat(value, e) {
  if (e) G.eaten++;
  // 盛宴段的美食至少按 80% 吸收，让高潮段真的能冲上怪兽猫
  const intake = e && e.feast && G.tier < 4 ? Math.max(0.8, INTAKE[G.tier]) : INTAKE[G.tier];
  G.F = Math.min(CFG.maxFull - 0.01, G.F + value * intake * CFG.intakeMul);
  G.bite = 1;
  cat.bite();
  G.foodCombo = G.foodComboT > 0 ? G.foodCombo + 1 : 0;
  G.foodComboT = 0.6;
  G.peakF = Math.max(G.peakF, G.F);
  const t = tierOf(G.F);
  if (t > G.tier) setTier(t, 'eat');
  if (e) {
    const p = e.obj.position;
    const col = e.food === 'cake' ? '#ffd24a' : e.food === 'milk' ? '#bfe8ff' : '#ffb6dc';
    sparks.emit(p.x, p.y, p.z, col, e.food === 'snack' ? 5 : 16, { speed: 2.5, up: 1.6, size: 0.25, life: 0.5 });
  }
}

function collectFood(e) {
  e.alive = false;
  G.run.snacks += e.food === 'snack' ? 1 : 0;
  if (e.food === 'milk') G.run.milk++;
  sound.bite(G.foodComboT > 0 ? G.foodCombo + 1 : 0, e.food);
  if (e.food === 'cake') ui.pop('金色大蛋糕！', 'gold');
  codex.eat(e.food);
  eat(e.value, e);
  if (e.food === 'milk') checkRecipe('milk');
}

// 被撞：大体型掉一档，饱腹值一半变成点心洒在前方（类似金环）
function shrinkHit() {
  if (G.mode === 'feast') return feastBump();
  const t = G.tier;
  const newF = (t - 1) * 100 + 60;
  const lost = Math.max(0, G.F - newF);
  G.F = newF;
  setTier(t - 1, 'hit');
  G.invuln = Math.max(G.invuln, 0.9);
  G.run.cleanFrom = G.runDist;
  G.shake = Math.max(G.shake, 0.3);
  hitStop(0.08);
  sound.hit();
  vibrate(60);
  ui.flash('#ff4f7b', 0.25);
  ui.pop('被撞小了！快抢回点心', 'pink');
  const n = 3 + Math.floor(Math.random() * 3);
  world.spill(G.runDist, n, Math.max(4, Math.round((lost * 0.5) / n)));
  puffs.emit(G.x, 1 * G.scale, 0.2, '#ffffff', 14, { speed: 3, up: 1, size: 0.5, life: 0.6, gravity: 0 });
}

function hitStop(sec) {
  if (G.t - G.lastStopAt < 0.1) return; // 100ms 内不叠加
  G.lastStopAt = G.t;
  G.hitStop = Math.max(G.hitStop, sec);
}

// 打嗝：清空饱腹值，变回小猫，冲击波冲走前方障碍
function burp() {
  if (G.state !== 'run' || G.F < 100 || G.burp) return;
  const range = CFG.burpPer100 * upgrades.burpMul * (G.F / 100);
  G.burp = { front: G.runDist, end: G.runDist + range, cleared: 0 };
  G.F = 0;
  setTier(0, 'burp');
  G.invuln = Math.max(G.invuln, 0.6);
  G.shake = Math.max(G.shake, 0.25);
  if (ui.hintKey === 'tap') ui.hint('');
  sound.burp();
  vibrate(50);
  ui.flash('#bfe8ff', 0.3);
  ui.pop('嗝～！', '');
  shockwave.visible = true;
  sparks.emit(G.x, 1, -0.5, '#ffffff', 24, { speed: 5, up: 1, size: 0.4, life: 0.6, vz: -8 });
}

function updateBurp(dt) {
  const b = G.burp;
  if (!b) return;
  b.front = Math.min(b.end, Math.max(b.front, G.runDist) + CFG.burpSpeed * dt);
  for (const e of world.entities) {
    if (e.kind !== 'obs' || e.hitDone || !e.alive || e.fly) continue;
    if (e.d < G.runDist - 1 || e.d > b.front) continue;
    if (e.type === 'pit' || e.type === 'guard') continue;
    smashObstacle(e, G.runDist - e.d, 1.2, 20, null);
    b.cleared++;
  }
  shockwave.position.set(0, 0.2, G.runDist - b.front);
  // 冲击波前沿喷出星光，三条跑道都有
  for (const lx of LANE_X) {
    if (Math.random() < 0.6) sparks.emit(lx, 0.4 + Math.random() * 1.5, G.runDist - b.front, Math.random() < 0.5 ? '#bfe8ff' : '#ffffff', 1, { speed: 2, up: 2, size: 0.45, life: 0.45 });
  }
  const k = (b.front - G.runDist) / Math.max(1, b.end - G.runDist);
  shockwave.scale.set(1 + k * 0.6, 1 + k * 0.6, 1);
  shockwave.material.opacity = 0.55 * (1 - k * 0.6);
  if (b.front >= b.end) {
    if (b.cleared > 0) ui.pop(`一嗝清掉 ${b.cleared} 个！+${b.cleared * 20}`, 'gold');
    G.run.burpClear += b.cleared;
    G.run.burpBest = Math.max(G.run.burpBest, b.cleared);
    G.burp = null;
    shockwave.visible = false;
  }
}

function collectFish(e) {
  e.alive = false;
  const n = G.bellT > 0 ? 2 : 1; // 金铃铛：一条算两条
  G.fish += n;
  G.run.fish += n;
  G.combo = G.comboT > 0 ? G.combo + 1 : 0;
  G.run.maxCombo = Math.max(G.run.maxCombo, G.combo + 1);
  G.comboT = 0.5;
  sound.fish(G.combo);
  const p = e.obj.position;
  sparks.emit(p.x, p.y, p.z, '#ffe27a', n * 5, { speed: 2, up: 1.5, size: 0.22, life: 0.45 });
}


// 把障碍撞飞（体型、猫薄荷、打嗝共用）
function smashObstacle(e, z, power, bonus, text) {
  e.hitDone = true;
  if (G.tier >= 2) hitStop([0, 0, 0.04, 0.06, 0.09][G.tier]);
  G.run.smashTotal++;
  const dir = e.x === G.x ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(e.x - G.x);
  e.fly = { vx: dir * (5 + Math.random() * 4) * power, vy: (9 + Math.random() * 4) * power, spin: (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 6) };
  G.bonus += bonus;
  G.shake = Math.max(G.shake, 0.25 * power);
  sound.smash(G.tier);
  if (text) ui.pop(text, 'gold');
  sparks.emit(e.x, 1, z, '#ffffff', 14, { speed: 5 * power, up: 3, size: 0.35, life: 0.6 });
}

const POWER_INFO = {
  heart: { pop: '+1 爱心', tip: '', cls: 'pink' },
  bell: { pop: '金铃铛！', tip: '10 秒内小鱼干一条算两条', cls: 'gold' },
  box: { pop: '纸箱护盾！', tip: '能替你挡下一次碰撞', cls: 'gold' },
  marsh: { pop: '棉花糖·气球猫！', tip: '鼓成气球飘起来，吃天上的美食', cls: 'pink' },
  ice: { pop: '冰淇淋·雪球猫！', tip: '滚成雪球，撞到的东西都粘进来', cls: '' },
  chili: { pop: '辣椒·喷火猫！', tip: '火焰烧掉正前方的障碍，越大喷得越远', cls: 'gold' },
  jelly: { pop: '果冻·弹弹猫！', tip: '空中可以一直上滑连跳，落地震飞周围的障碍', cls: '' },
  can: { pop: '鱼罐头·吸吸猫！', tip: '三条道的美食和小鱼干都被吸过来', cls: '' },
};
const FORM_COLORS = { marsh: '#ffb6dc', ice: '#bfe8ff', chili: '#ff5a2a', jelly: '#7ee8b0', can: '#5bb6ff' };
const FORM_TIMERS = { marsh: 'bubbleT', ice: 'iceT', chili: 'chiliT', jelly: 'jellyT', can: 'magnetT' };

function collectPower(e) {
  e.alive = false;
  const p = e.obj.position;
  sparks.emit(p.x, p.y, p.z, '#ffffff', 20, { speed: 4, up: 2, size: 0.3, life: 0.7 });
  const info = POWER_INFO[e.type];
  if (!info) return; // 旧版本的道具类型
  ui.pop(info.pop, info.cls);
  ach.addPower(e.type);
  G.run.powers++;
  if (e.type === 'heart') {
    G.hearts = Math.min(G.maxHearts, G.hearts + 1);
    sound.heart();
    return;
  }
  sound.power();
  if (!G.seenPowers[e.type] && info.tip) {
    G.seenPowers[e.type] = true;
    setTimeout(() => ui.pop(info.tip, info.cls), 500);
  }
  if (e.type === 'bell') G.bellT = CFG.bellTime;
  else if (e.type === 'box') G.shield = true;
  else {
    G.eaten++;
    codex.eat(e.type);
    startForm(e.type);
    checkRecipe(e.type);
  }
}

/* ---------------- 形态：同一时间只有一种，新的覆盖旧的 ---------------- */
function startForm(type) {
  if (G.form && G.form !== type) endForm(G.form);
  G.form = type;
  G.run.forms++;
  eat(CFG.formFull, null);
  sound.form(type);
  ui.flash(FORM_COLORS[type], 0.3);
  if (type === 'marsh') {
    const was = G.bubbleT > 0;
    G.bubbleT = formTime();
    G.sliding = false;
    // 天上的美食航线（点心和小鱼干交替）
    if (!was) world.skyTrail(G.runDist + 10, G.runDist + 10 + G.speed * (formTime() - 1.2), balloonY() + 0.55 * TIERS[G.tier].scale);
  } else if (type === 'ice') {
    if (G.iceT <= 0) {
      G.snowCount = 0;
      G.snowR = snowBase();
      clearSnowLumps();
    }
    G.iceT = formTime();
    G.sliding = false;
  } else if (type === 'chili') {
    G.chiliT = formTime();
    G.run.smash = 0;
  } else if (type === 'jelly') {
    G.jellyT = formTime();
  } else if (type === 'can') {
    G.magnetT = formTime();
  }
}

// 提前结束某个形态（被新的形态覆盖时）：让下一帧的计时器走正常的结束流程
function endForm(type) {
  const key = FORM_TIMERS[type];
  if (G[key] > 0) G[key] = 0.0001;
}

// 气球猫飘多高：体型越大飘得越高，免得脚碰到地上的障碍
function balloonY() {
  return 2.6 + 0.9 * TIERS[G.tier].scale;
}
function snowBase() {
  return 0.85 * Math.pow(TIERS[G.tier].scale, 0.85);
}

// 雪球粘住的东西：在雪球表面加一个彩色疙瘩
const snowLumpGeo = new THREE.IcosahedronGeometry(1, 0);
const snowLumpMats = {};
function addSnowLump(color) {
  if (!snowLumpMats[color]) snowLumpMats[color] = curve(new THREE.MeshToonMaterial({ color, gradientMap }));
  const m = new THREE.Mesh(snowLumpGeo, snowLumpMats[color]);
  m.position.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
  m.scale.setScalar(0.16 + Math.random() * 0.1);
  m.rotation.set(Math.random() * 3, Math.random() * 3, 0);
  m.frustumCulled = false;
  snowSpin.add(m);
}
function clearSnowLumps() {
  for (let i = snowSpin.children.length - 1; i >= 1; i--) snowSpin.remove(snowSpin.children[i]);
}

// 每帧的形态效果
function updateForms(dt) {
  const T = TIERS[G.tier];
  // 喷火：烧掉正前方的障碍，射程随体型变长
  if (G.chiliT > 0) {
    const range = 6 + 3 * G.tier;
    const band = 0.9 + T.hw * 0.5;
    const mouthY = G.y + 0.95 * G.scale;
    for (let i = 0; i < 3; i++) {
      const c = ['#ffe066', '#ff9d2e', '#ff4f2a'][i];
      sparks.emit(G.x, mouthY, -0.45 * G.scale, c, 1, { speed: 0.7, up: 0.4, size: 0.35 + G.tier * 0.12, life: 0.32, gravity: 2, vz: -(range / 0.3) });
    }
    for (const e of world.entities) {
      if (e.kind !== 'obs' || e.hitDone || !e.alive || e.fly || e.absorb) continue;
      if (['pit', 'gate', 'hole', 'guard'].includes(e.type)) continue;
      const ahead = e.d - G.runDist;
      if (ahead < 0.3 || ahead > range || Math.abs(e.x - G.x) > band) continue;
      smashObstacle(e, -ahead, 1.1, 15, null);
      sparks.emit(e.x, 1, -ahead, '#ff7b2a', 14, { speed: 3, up: 3, size: 0.4, life: 0.6 });
      puffs.emit(e.x, 1, -ahead, '#4a3f5c', 6, { speed: 1.5, up: 2, size: 0.6, life: 0.8, gravity: 0 });
      G.run.smash++;
      G.run.smashBest = Math.max(G.run.smashBest, G.run.smash);
      G.burnPop++;
    }
    if (G.burnPop > 0 && Math.random() < dt * 4) {
      ui.pop(`烧掉 ${G.burnPop} 个 +${G.burnPop * 15}`, 'gold');
      G.burnPop = 0;
    }
  }
  // 雪球：越滚越大（粘得越多越大）
  if (G.iceT > 0) {
    const target = Math.min(snowBase() * 2.4, snowBase() * (1 + 0.07 * G.snowCount) + (formTime() - G.iceT) * 0.06);
    G.snowR += (target - G.snowR) * Math.min(1, dt * 3);
  }
  // 吸吸猫：前方被吸过来的旋涡
  if (G.magnetT > 0 && Math.random() < dt * 30) {
    const x = (Math.random() - 0.5) * 7;
    sparks.emit(x, 0.5 + Math.random() * 2, -6 - Math.random() * 10, '#9fdcff', 1, { speed: 0.2, up: 0, size: 0.28, life: 0.5, gravity: 0, vz: 24 });
  }
}

// 雪球结束：炸开，小猫钻出来
function burstSnow() {
  const r = G.snowR;
  sparks.emit(G.x, r, 0, '#ffffff', 40, { speed: 6, up: 3, size: 0.45, life: 0.8 });
  puffs.emit(G.x, r, 0, '#eaf6ff', 20, { speed: 4, up: 2, size: 0.8, life: 0.8, gravity: -3 });
  G.run.snowBest = Math.max(G.run.snowBest, G.snowCount);
  if (G.snowCount > 0) ui.pop(`雪球粘住了 ${G.snowCount} 个！`, '');
  G.invuln = Math.max(G.invuln, 1.0);
  snowball.visible = false;
  clearSnowLumps();
  sound.deflate();
}

// 果冻落地：震波掀飞周围的障碍
function jellyQuake() {
  const reach = 5 + 2 * G.tier;
  let n = 0;
  for (const e of world.entities) {
    if (e.kind !== 'obs' || e.hitDone || !e.alive || e.fly || e.absorb) continue;
    if (['pit', 'gate', 'hole', 'guard'].includes(e.type)) continue;
    const ahead = e.d - G.runDist;
    if (ahead < -1.5 || ahead > reach || Math.abs(e.x - G.x) > 3.5) continue;
    smashObstacle(e, -ahead, 1.3, 15, null);
    n++;
  }
  G.run.quakeHits += n;
  if (n) ui.pop(`震飞 ${n} 个 +${n * 15}`, '');
  quakeRing.visible = true;
  quakeRing.userData.t = 0;
  quakeRing.position.set(G.x, 0.06, 0);
  G.shake = Math.max(G.shake, 0.2);
  sound.boing();
  puffs.emit(G.x, 0.1, 0, '#b9f5d6', 14, { speed: 4, up: 0.5, size: 0.5, life: 0.5, gravity: 0 });
}

/* ---------------- 菜谱组合 ---------------- */
// 刚吃到一种食材（形态美食或牛奶）：凑成菜谱就触发，否则对已发现的菜谱给出提示
function checkRecipe(id) {
  const r = recipeTracker.add(id, G.t);
  if (r) {
    triggerRecipe(r);
    return;
  }
  const hints = recipeTracker.hintsFor(id, codex);
  if (hints.length) ui.recipeHint(`再吃${INGREDIENT_NAMES[hints[0].b]} = ${hints[0].name}`, hints[0].c);
}

function triggerRecipe(r) {
  const first = codex.cook(r.id);
  G.recipeId = r.id;
  G.recipeT = CFG.recipeTime;
  G.run.recipes++;
  ui.recipeHint('');
  ui.flash(r.c, 0.6);
  sound.recipe(first);
  vibrate([30, 40, 30]);
  sparks.emit(G.x, 1.2 * G.scale, 0, r.c, 40, { speed: 6, up: 3, size: 0.45, life: 1 });
  ui.recipeBanner(r, first);
  if (r.id === 'cloud') {
    G.jellyT = Math.max(G.jellyT, CFG.recipeTime);
  } else if (r.id === 'feast') {
    if (G.tier < 4) eat(((G.tier + 1) * 100 + 50 - G.F) / INTAKE[G.tier], null);
    G.magnetT = Math.max(G.magnetT, CFG.recipeTime);
    world.snackRain(G.runDist + 10, 8);
  }
}

function updateRecipe(dt) {
  if (!G.recipeId) return;
  G.recipeT -= dt;
  if (G.recipeT <= 0) {
    G.recipeId = null;
    G.invuln = Math.max(G.invuln, 0.6);
    wave.visible = false;
    return;
  }
  const id = G.recipeId;
  if (id === 'shake' || id === 'fireice') {
    // 奶昔巨浪：浪花冲刷前方三条道；冰火两重天：交替烧掉 / 冻碎前方三条道的障碍
    const reach = id === 'shake' ? 12 : 14;
    const fire = id === 'fireice' && Math.floor(G.recipeT * 1.5) % 2 === 0;
    for (const e of world.entities) {
      if (e.kind !== 'obs' || e.hitDone || !e.alive || e.fly || e.absorb) continue;
      if (['pit', 'gate', 'hole', 'guard'].includes(e.type)) continue;
      const ahead = e.d - G.runDist;
      if (ahead < -1 || ahead > reach) continue;
      smashObstacle(e, -ahead, 1.2, 15, null);
      const col = id === 'shake' ? '#ffd6ea' : fire ? '#ff7b2a' : '#bfe8ff';
      sparks.emit(e.x, 1, -ahead, col, 14, { speed: 4, up: 3, size: 0.45, life: 0.6 });
    }
    if (id === 'shake') {
      wave.visible = true;
      wave.position.set(0, 0, -4.5 - Math.sin(G.t * 6) * 0.3);
      wave.scale.set(1, 1 + Math.sin(G.t * 9) * 0.08, 1);
      if (Math.random() < dt * 30) sparks.emit((Math.random() - 0.5) * 7, 1.2 + Math.random(), -3, '#ffffff', 1, { speed: 2, up: 3, size: 0.4, life: 0.5 });
    } else {
      // 冰火交替：火舌 / 冰晶
      flame.visible = fire;
      if (fire) {
        flame.position.set(G.x, G.y + 0.9 * G.scale, -0.35 * G.scale);
        flame.scale.set(G.scale * 1.8, G.scale * 1.8, 14);
      } else if (Math.random() < dt * 40) {
        sparks.emit(G.x + (Math.random() - 0.5) * 6, 0.3 + Math.random() * 2, -2 - Math.random() * 10, '#bfe8ff', 1, { speed: 1, up: 0.5, size: 0.35, life: 0.5, gravity: 0 });
      }
    }
  } else if (id === 'cloud') {
    // 弹力云朵：一落地就自动高高弹起
    if (G.grounded && G.state === 'run') {
      G.vy = jumpV() * 1.35;
      G.grounded = false;
      G.coyote = 0;
      G.sliding = false;
      G.wobble = 0.8;
      sound.boing();
    }
    if (Math.random() < dt * 8) puffs.emit(G.x, G.y + 0.2, 0.3, '#ffffff', 1, { speed: 0.6, up: -0.3, size: 0.6, life: 0.6, gravity: 0, vz: 3 });
  }
}

/* ---------------- 甜点 Boss ---------------- */
// Boss 场景：第 2、6、10…… 个梦境（每 2000 米一个，Boss 跟着场景轮换：布丁幽灵 → 棉花糖云怪 → 千层蛋糕怪）
function isBossSceneIdx(s) {
  return G.mode !== 'feast' && s >= 1 && (s - 1) % 4 === 0;
}
G.isBossScene = (d) => {
  const s = Math.floor(d / THEME_LEN);
  const local = d - s * THEME_LEN;
  return isBossSceneIdx(s) && local >= 40 && local < 470;
};
const BOSS_OF_THEME = { candy: 'cake', forest: 'pudding', cloud: 'cloud' };

function updateBoss(dt) {
  const s = Math.floor(G.runDist / THEME_LEN);
  const local = G.runDist - s * THEME_LEN;
  if (isBossSceneIdx(s) && local >= 50 && local < 300 && !G.bossDone.has(s) && !boss.active) {
    G.bossDone.add(s);
    const type = BOSS_OF_THEME[THEMES[themeIndexAt(G.runDist)].id];
    const a = boss.start(type);
    G.run.bossMet++;
    sound.bossAppear();
    ui.flash('#ffffff', 0.5);
    ui.pop(`${a.info.name}出现了！长成巨猫撞它`, 'gold');
  }
  if (!boss.active) {
    ui.bossBar(null);
    return;
  }
  const T = TIERS[G.tier];
  boss.update(dt, {
    G,
    big: G.tier >= 3 || G.iceT > 0,
    catHW: G.iceT > 0 ? G.snowR * 0.9 : T.hw,
    catHD: G.iceT > 0 ? G.snowR * 0.8 : 0.45 * G.scale,
    onAttack: () => sound.tone(300, 0.12, { type: 'triangle', vol: 0.08, slide: 0.6 }),
    onTaunt: () => {
      sound.bossWarn();
      ui.pop(G.tier >= 3 || G.iceT > 0 ? '它冲过来了！迎上去撞它！' : '它冲过来了！快换道！', 'pink');
    },
    onContact: () => {
      if (G.invuln > 0) return;
      if (G.tier >= 1) shrinkHit();
      else hurt();
    },
    onHit: (hp) => {
      G.bonus += 150;
      hitStop(0.14);
      G.shake = Math.max(G.shake, 0.45);
      vibrate([40, 30, 40]);
      sound.bossHit();
      sparks.emit(boss.a.x, 2.5, -boss.a.ahead, '#ffe27a', 40, { speed: 7, up: 4, size: 0.5, life: 1 });
      if (hp > 0) ui.pop(`命中！+150 还剩 ${hp} 下`, 'gold');
    },
    onDefeat: () => {
      const a = boss.a;
      G.bonus += 500;
      G.fish += 30;
      G.run.fish += 30;
      G.run.bosses++;
      G.run.bossKills[a.type] = 1;
      codex.beatBoss(a.type);
      sound.bossDefeat();
      ui.flash('#ffe27a', 0.8);
      ui.pop(`打败了${a.info.name}！+500`, 'gold');
      world.snackRain(G.runDist + 8, 10);
      world.fishRain(G.runDist + 32, 6);
    },
    onLeave: () => ui.pop(`${boss.a.info.name}溜走了……`, ''),
  });
  if (boss.active) ui.bossBar(boss.a.info.name, boss.a.hp, Math.max(0, 1 - boss.a.t / BOSS_TIME));
  else ui.bossBar(null);
}

/* ---------------- 大胃王挑战 ---------------- */
function feastBump() {
  // 大胃王模式：撞到障碍只减速
  G.slow = Math.min(G.slow, 0.5);
  G.invuln = Math.max(G.invuln, 0.6);
  G.shake = Math.max(G.shake, 0.2);
  sound.bump();
  ui.pop('撞到了，慢一下', 'pink');
}

function feastJin() {
  return Math.round((3 + G.peakF * 0.1) * 10) / 10;
}

function feastScore() {
  return Math.round(feastJin() * 100 + G.eaten * 10);
}

function formTime() {
  return CFG.formTime + upgrades.formBonus;
}

function hurt() {
  if (G.mode === 'feast') return feastBump();
  if (G.shield) {
    G.shield = false;
    G.invuln = 1.2;
    G.shake = 0.3;
    G.run.boxBlocks++;
    sound.bump();
    sound.noise(0.3, 0.3, 600);
    ui.pop('纸箱挡住了！', 'gold');
    vibrate(30);
    puffs.emit(G.x, G.y + 0.6, 0, '#c99a62', 16, { speed: 4, up: 3, size: 0.35, life: 0.8, gravity: -9 });
    return;
  }
  G.run.cleanFrom = G.runDist;
  G.hearts--;
  G.invuln = CFG.invuln;
  G.slow = 0.55;
  G.shake = 0.45;
  sound.hit();
  ui.flash('#ff4f7b', 0.35);
  vibrate(70);
  sparks.emit(G.x, G.y + 0.9, 0, '#fff3a0', 14, { speed: 3.5, up: 2, size: 0.3, life: 0.6 });
  if (G.hearts <= 0) die();
}

function die() {
  G.state = 'dying';
  G.deadT = 0;
  G.bubbleT = 0;
  G.magnetT = 0;
  G.bellT = 0;
  G.chiliT = 0;
  G.jellyT = 0;
  G.burp = null;
  G.inHole = null;
  shockwave.visible = false;
  sound.stopMusic();
  sound.gameOver();
  vibrate([60, 50, 120]);
  ui.hint('');
}

// 大胃王挑战时间到
function endFeast() {
  ui.pop('时间到！', 'gold');
  sound.achieve();
  sound.stopMusic();
  G.burp = null;
  G.recipeId = null;
  showOver();
}

function showOver() {
  G.state = 'over';
  const feast = G.mode === 'feast';
  const s = feast ? feastScore() : score();
  const bestKey = feast ? 'dk_best_feast' : 'dk_best';
  const prevBest = feast ? Number(store.get(bestKey, '0')) || 0 : G.best;
  const isBest = s > prevBest;
  if (isBest) store.set(bestKey, String(s));
  if (!feast && isBest) G.best = s;
  const $ = (id) => document.getElementById(id);
  $('overTitle').textContent = feast ? '大胃王挑战结束' : '小猫睡着啦';
  $('oL2').textContent = feast ? '最高体重' : '距离';
  $('oL3').textContent = feast ? '吃了' : '小鱼干';
  $('oScore').textContent = s;
  $('oDist').textContent = feast ? feastJin() + ' 斤' : Math.floor(G.runDist) + ' 米';
  $('oFish').textContent = feast ? G.eaten + ' 个' : G.fish;
  $('oBest').textContent = isBest ? s : prevBest;
  $('newBest').classList.toggle('hidden', !isBest);
  if (feast) G.run.feastJin = feastJin();
  codex.save();
  const canRevive = !feast && !G.reviveUsed && G.fish >= CFG.reviveCost;
  document.getElementById('btnRevive').classList.toggle('hidden', !canRevive);
  // 本局收集的小鱼干存进钱包（续命后再结束只存增量）
  const earn = G.fish - (G.run.banked || 0);
  G.run.banked = G.fish;
  shop.deposit(earn);
  document.getElementById('oBank').innerHTML = `+${Math.max(0, earn)} 条小鱼干存进钱包（共 <b>${shop.wallet}</b>）`;
  syncRunStats();
  G.run.over = true;
  ach.endRun(G.run);
  ach.check(G.run, achExtra());
  ui.runAchievements(ach.thisRun);
  daily.commit(G.run);
  ui.dailyDot(daily.claimable);
  // 排行榜
  const entry = feast
    ? { nick: board.nick, score: s, dist: 0, jin: feastJin(), eaten: G.eaten, skin: shop.equipped, at: Date.now() }
    : { nick: board.nick, score: s, dist: Math.floor(G.run.dist), fish: G.run.fish, skin: shop.equipped, at: Date.now() };
  const rank = (feast ? boardFeast : board).record(G.run, entry);
  const rankEl = document.getElementById('oRank');
  rankEl.textContent = rank ? `${feast ? '大胃王' : '本机'}榜第 ${rank} 名` : '';
  const runRef = G.run;
  (feast ? onlineFeast : online).submit(entry).then((r) => {
    if (G.run !== runRef || G.state !== 'over') return;
    const tail = r === 'saved' ? ' · 在线榜已更新' : r === 'kept' && online.my ? ` · 在线最好 ${online.my.score}` : '';
    rankEl.textContent = (rank ? `${feast ? '大胃王' : '本机'}榜第 ${rank} 名` : '') + tail;
  });
  ui.show('hud', false);
  ui.show('over', true);
}

function revive() {
  if (G.reviveUsed || G.fish < CFG.reviveCost) return;
  G.reviveUsed = true;
  G.fish -= CFG.reviveCost;
  G.run.revived = true;
  G.run.over = false;
  G.run.cleanFrom = G.runDist;
  G.hearts = 1;
  G.invuln = 2.5;
  G.slow = 0.5;
  G.y = 0;
  G.vy = 0;
  G.grounded = true;
  G.sliding = false;
  G.F = 0;
  G.inHole = null;
  setTier(0, 'revive');
  world.clearAhead(G.runDist, 30);
  ui.show('over', false);
  ui.show('hud', true);
  sound.meow();
  sound.startMusic(THEMES[G.themeIdx]);
  startCountdown();
}

/* ---------------- 菜单 / 暂停 ---------------- */
function startGame(mode) {
  sound.unlock();
  sound.click();
  resetRun();
  G.mode = mode === 'feast' ? 'feast' : 'run';
  if (G.mode === 'feast') {
    G.feastT = CFG.feastTime;
    ui.pop('大胃王挑战：60 秒，能吃多少吃多少！', 'gold');
  }
  // 胃口升级：开局零食
  if (upgrades.startFull > 0) eat(upgrades.startFull / INTAKE[0], null);
  ui.show('menu', false);
  ui.show('over', false);
  ui.show('pause', false);
  ui.show('hud', true);
  G.state = 'run';
  sound.meow();
  sound.startMusic(THEMES[G.themeIdx]);
  ui.banner(THEMES[G.themeIdx]);
}

function goHome() {
  sound.click();
  sound.stopMusic();
  resetRun();
  G.state = 'menu';
  ui.show('over', false);
  ui.show('pause', false);
  ui.show('hud', false);
  ui.show('menu', true);
  document.getElementById('best').textContent = G.best;
  ui.achCount(ach.count, ACHIEVEMENTS.length);
  ui.wallet(shop.wallet);
  daily.ensureToday();
  ui.dailyDot(daily.claimable);
}

function pauseGame() {
  if (G.state !== 'run' && G.state !== 'countdown') return;
  G.state = 'paused';
  ui.hint('');
  ui.show('pause', true);
  sound.suspend();
}

function startCountdown() {
  G.state = 'countdown';
  G.countdown = 2.4;
}

function resumeGame() {
  if (G.state !== 'paused') return;
  sound.unlock();
  sound.click();
  ui.show('pause', false);
  startCountdown();
}

const bind = (id, fn) => document.getElementById(id).addEventListener('click', fn);
bind('btnStart', () => startGame('run'));
bind('btnFeast', () => startGame('feast'));
bind('btnRetry', () => startGame(G.mode));
bind('btnHome', goHome);
bind('btnQuit', goHome);
bind('btnRevive', () => {
  sound.click();
  revive();
});
bind('btnPause', pauseGame);
bind('btnResume', resumeGame);
bind('btnSkill', burp);
bind('btnHelp', () => {
  sound.unlock();
  sound.click();
  ui.show('help', true);
});
/* ---------------- 皮肤商店 ---------------- */
let shopSel = shop.equipped;
let shopOpen = false;
function renderShop() {
  ui.renderShop(SKINS, shop, shopSel);
}
let shopTab = 'skins';
function setShopTab(t) {
  shopTab = t;
  document.getElementById('tabSkins').classList.toggle('on', t === 'skins');
  document.getElementById('tabUpgrades').classList.toggle('on', t === 'upgrades');
  document.getElementById('tabSkins').setAttribute('aria-selected', t === 'skins');
  document.getElementById('tabUpgrades').setAttribute('aria-selected', t === 'upgrades');
  document.getElementById('skinPane').classList.toggle('hidden', t !== 'skins');
  document.getElementById('upgradePane').classList.toggle('hidden', t !== 'upgrades');
  if (t === 'upgrades') ui.renderUpgrades(upgrades, UPGRADES, shop, MAX_LEVEL);
  else renderShop();
}
function openShop() {
  sound.unlock();
  sound.click();
  shopOpen = true;
  shopSel = shop.equipped;
  ui.show('menu', false);
  ui.show('shop', true);
  renderShop();
  ui.scrollSkinIntoView(shopSel);
}
function closeShop() {
  sound.click();
  shopOpen = false;
  cat.applySkin(shop.current); // 试穿没买的皮肤，退出时换回来
  ui.show('shop', false);
  ui.show('menu', true);
  ui.wallet(shop.wallet);
}
bind('btnShop', () => {
  openShop();
  setShopTab('skins');
});
bind('tabSkins', () => {
  sound.click();
  setShopTab('skins');
});
bind('tabUpgrades', () => {
  sound.click();
  setShopTab('upgrades');
});
document.getElementById('upgradeList').addEventListener('click', (e) => {
  const b = e.target.closest('[data-up]');
  if (!b) return;
  const u = UPGRADES.find((x) => x.id === b.dataset.up);
  if (upgrades.buy(u.id, shop)) {
    sound.power();
    ui.pop(`${u.name} 升到 ${upgrades.level(u.id)} 级！`, 'gold');
    ach.check(newRun(), achExtra());
  } else {
    sound.bump();
    ui.pop(`还差 ${upgrades.price(u.id) - shop.wallet} 条小鱼干`, 'pink');
  }
  ui.renderUpgrades(upgrades, UPGRADES, shop, MAX_LEVEL);
});
bind('btnShopBack', closeShop);
document.getElementById('skinList').addEventListener('click', (e) => {
  const card = e.target.closest('.skin-card');
  if (!card) return;
  shopSel = card.dataset.skin;
  cat.applySkin(shop.get(shopSel)); // 试穿
  sound.tone(880 + SKINS.findIndex((k) => k.id === shopSel) * 60, 0.08, { type: 'triangle', vol: 0.1 });
  renderShop();
  ui.scrollSkinIntoView(shopSel);
});
bind('btnSkinAction', () => {
  const skin = shop.get(shopSel);
  if (shop.equipped === skin.id) return;
  if (shop.owned.has(skin.id)) {
    shop.equip(skin.id);
    sound.meow();
  } else if (shop.buy(skin.id)) {
    shop.equip(skin.id);
    sound.power();
    ui.flash('#ffffff', 0.6);
    ui.pop(`解锁「${skin.name}」！`, 'gold');
    sparks.emit(0, 1.2, 0, '#ffe27a', 40, { speed: 4, up: 2.5, size: 0.3, life: 1 });
    ach.check(newRun(), achExtra());
  } else {
    sound.bump();
    ui.pop(`还差 ${skin.price - shop.wallet} 条小鱼干`, 'pink');
    return;
  }
  renderShop();
});
ui.wallet(shop.wallet);
ui.achCount(ach.count, ACHIEVEMENTS.length);

/* ---------------- 每日任务 ---------------- */
function renderDaily() {
  daily.ensureToday();
  ui.renderDaily(daily.list(), { refresh: untilMidnight(), streak: daily.streak, chestOpened: daily.data.chest, chestReward: CHEST_REWARD });
  ui.dailyDot(daily.claimable);
}
bind('btnDaily', () => {
  sound.unlock();
  sound.click();
  renderDaily();
  ui.show('dailyPanel', true);
});
bind('btnDailyClose', () => {
  sound.click();
  ui.show('dailyPanel', false);
  ui.wallet(shop.wallet);
});
document.getElementById('dailyPanel').addEventListener('click', (e) => {
  const b = e.target.closest('[data-claim],[data-chest]');
  if (!b) return;
  const fish = b.dataset.chest ? daily.openChest() : daily.claim(Number(b.dataset.claim));
  if (!fish) return;
  shop.deposit(fish);
  sound.power();
  ui.pop(`+${fish} 条小鱼干`, 'gold');
  if (b.dataset.chest) ui.flash('#ffe27a', 0.5);
  renderDaily();
  ui.wallet(shop.wallet);
});
ui.dailyDot(daily.claimable);
markDailyNotified();

/* ---------------- 排行榜 ---------------- */
let boardTab = 'local';
const skinOf = (id) => shop.get(id);
function renderBoardPanel() {
  for (const [id, k] of [['tabLocal', 'local'], ['tabOnline', 'online'], ['tabFeast', 'feast']]) {
    document.getElementById(id).classList.toggle('on', boardTab === k);
    document.getElementById(id).setAttribute('aria-selected', boardTab === k);
  }
  if (boardTab === 'feast') {
    // 大胃王：有在线榜就显示在线榜，否则显示本机记录
    const local = () => ui.renderBoard(boardFeast.list.map((r) => ({ ...r, nick: board.nick })), skinOf, '还没有挑战记录，去主页点"大胃王挑战"');
    ui.boardNote('大胃王挑战：60 秒里比谁吃得最胖');
    local();
    onlineFeast.top(30).then((list) => {
      if (boardTab !== 'feast' || !list) return;
      ui.boardNote('大胃王在线榜（按得分：体重 ×100 + 吃掉数 ×10）');
      ui.renderBoard(list.map((r) => ({ ...r, me: r.uid === onlineFeast.uid })), skinOf, '还没有人挑战过，快去成为第一名！');
    }).catch(() => {});
    return;
  }
  if (boardTab === 'local') {
    ui.boardNote('这台设备上最好的 10 局');
    ui.renderBoard(board.list.map((r) => ({ ...r, nick: board.nick })), skinOf, '还没有记录，快去跑一局吧');
    return;
  }
  ui.boardNote('正在连接在线排行榜…');
  ui.renderBoard([], skinOf, '加载中…');
  online.top(30).then((list) => {
    if (boardTab !== 'online') return;
    if (!list) {
      ui.boardNote('在线排行榜只在 claude.ai 上分享出去的网页版里可用（需要登录）。');
      ui.renderBoard([], skinOf, '暂时连不上在线排行榜');
      return;
    }
    const mine = online.uid;
    ui.renderBoard(list.map((r) => ({ ...r, me: r.uid === mine })), skinOf, '还没有人上榜，跑一局就能成为第一名！');
    let note = online.my ? `你的在线最好成绩：${online.my.score}` : '跑完一局后会自动上传你的最好成绩';
    if (online.readonly) note = '你现在只有查看权限：请让分享的人把你设为"参与者"，才能上榜。';
    ui.boardNote(note);
  }).catch(() => {
    if (boardTab !== 'online') return;
    ui.boardNote('在线排行榜加载失败，稍后再试');
    ui.renderBoard([], skinOf, '暂时连不上在线排行榜');
  });
}
bind('btnBoard', () => {
  sound.unlock();
  sound.click();
  document.getElementById('nickInput').value = board.nick;
  renderBoardPanel();
  ui.show('boardPanel', true);
});
bind('btnBoardClose', () => {
  sound.click();
  ui.show('boardPanel', false);
});
bind('tabLocal', () => {
  boardTab = 'local';
  renderBoardPanel();
});
bind('tabFeast', () => {
  boardTab = 'feast';
  renderBoardPanel();
});
bind('tabOnline', () => {
  boardTab = 'online';
  renderBoardPanel();
});
function saveNick() {
  const input = document.getElementById('nickInput');
  const n = cleanNick(input.value);
  if (!n || !board.setNick(n)) {
    input.value = board.nick;
    return;
  }
  input.value = board.nick;
  input.blur();
  sound.click();
  ui.pop('昵称已保存', 'pink');
  online.rename(board.nick).then(() => boardTab === 'online' && renderBoardPanel());
  onlineFeast.rename(board.nick);
  if (boardTab === 'local') renderBoardPanel();
}
bind('btnNick', saveNick);
document.getElementById('nickInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') saveNick();
});

bind('btnCodex', () => {
  sound.unlock();
  sound.click();
  codex.save();
  ui.renderCodex(codex, RECIPES, FOOD_NAMES, BOSS_INFO);
  ui.show('codexPanel', true);
});
bind('btnCodexClose', () => {
  sound.click();
  ui.show('codexPanel', false);
});
bind('btnAch', () => {
  sound.unlock();
  sound.click();
  ui.achievementList(ACHIEVEMENTS, ach.unlocked);
  ui.show('achPanel', true);
});
bind('btnAchClose', () => {
  sound.click();
  ui.show('achPanel', false);
});
bind('btnHelpClose', () => {
  sound.click();
  ui.show('help', false);
});
function toggleMusic() {
  sound.unlock();
  sound.setMusic(!sound.musicOn);
  ui.audio(sound.musicOn, sound.sfxOn);
  ui.pop(sound.musicOn ? '背景音乐 开' : '背景音乐 关', 'pink');
}
function toggleSfx() {
  sound.unlock();
  sound.setSfx(!sound.sfxOn);
  sound.click();
  ui.audio(sound.musicOn, sound.sfxOn);
}
bind('btnMusic', toggleMusic);
bind('btnSfx', toggleSfx);
bind('btnPauseMusic', toggleMusic);
bind('btnPauseSfx', toggleSfx);
ui.audio(sound.musicOn, sound.sfxOn);
document.getElementById('best').textContent = G.best;

new Input(document.getElementById('app'), {
  swipe: doSwipe,
  doubleTap: burp,
  pause: () => (G.state === 'paused' ? resumeGame() : pauseGame()),
  music: toggleMusic,
  enter: () => {
    if (G.state === 'menu') startGame();
    else if (G.state === 'over') startGame();
  },
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pauseGame();
    sound.suspend();
  }
});

/* ---------------- 尺寸适配 ---------------- */
let camDist = 9;
let baseFov = 60;
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  const aspect = w / h;
  camera.aspect = aspect;
  // 竖屏时用更大的视角，并根据屏幕宽度自动拉远镜头，保证三条跑道都在画面内
  baseFov = aspect < 0.8 ? 70 : 56;
  camera.fov = baseFov;
  camera.updateProjectionMatrix();
  const halfW = 3.15;
  const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * aspect;
  camDist = THREE.MathUtils.clamp(halfW / tanH, 6.2, 11);
  pointScale.value = (h * pixelRatio) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
}
window.addEventListener('resize', resize);
if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
resize();

/* ---------------- 更新 ---------------- */
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3(0, 0.9, 0);
const camLookTarget = new THREE.Vector3();

function updateTutorial() {
  if (!G.tutorial) return;
  if (G.runDist > 200) {
    G.tutorial = false;
    store.set('dk_tut', '1');
    ui.hint('');
    G.timeScale = 1;
    return;
  }
  let need = null;
  let near = null;
  for (const e of world.entities) {
    if (!e.tut || e.tutDone) continue;
    const ahead = e.d - G.runDist;
    if (ahead < 0.2) {
      e.tutDone = true;
      continue;
    }
    const trigger = e.tut === 'up' ? 5.2 : e.tut === 'down' ? 5.5 : 8.5;
    const ok = e.tut === 'up' ? !G.grounded : e.tut === 'down' ? G.sliding : G.lane === 0;
    if (ahead < trigger + 9 && !ok) near = e.tut;
    if (ahead < trigger && !ok) need = e.tut;
  }
  const target = need ? 0.18 : 1;
  G.timeScale += (target - G.timeScale) * 0.2;
  const show = need || near;
  if (show === 'up') ui.hint('up', '向上滑 跳过去');
  else if (show === 'down') ui.hint('down', '向下滑 钻过去');
  else if (show === 'side') ui.hint('left', '向左滑 换跑道');
  else ui.hint('');
}

function updateRun(dt) {
  // 速度
  G.speed = Math.min(CFG.maxSpeed, G.speed + CFG.accel * dt);
  G.slow += (1 - G.slow) * Math.min(1, dt * 1.2);
  G.speedK += (G.tier - G.speedK) * Math.min(1, dt * 3);
  const spd = G.speed * G.slow * tierLerp(G.speedK, (t) => t.speed) * (G.chiliT > 0 ? 1.3 : G.iceT > 0 ? 1.15 : 1) * (G.recipeId === 'shake' ? 1.2 : 1);
  const dz = spd * dt;
  G.runDist += dz;

  // 计时器
  G.invuln = Math.max(0, G.invuln - dt);
  if (godMode) G.invuln = Math.max(G.invuln, 0.2);
  G.comboT -= dt;
  G.coyote -= dt;
  G.jumpBuffer -= dt;
  if (G.magnetT > 0) G.magnetT = Math.max(0, G.magnetT - dt);
  if (G.bellT > 0) G.bellT = Math.max(0, G.bellT - dt);
  // 消化：越大越快
  G.foodComboT -= dt;
  if (G.F > 0) {
    // 后期每排之间的拍子变少（5 → 3 拍），美食更密，消化也同比加快
    const dense = 1 + THREE.MathUtils.clamp((G.runDist - 400) / 1100, 0, 1) * 0.67;
    G.F = Math.max(0, G.F - TIERS[G.tier].digest * dense * upgrades.digestMul * CFG.digestMul * dt);
    const t = tierOf(G.F);
    if (t < G.tier) setTier(t, 'digest');
  }
  updateBurp(dt);
  updateRecipe(dt);
  if (G.mode === 'feast') {
    G.feastT -= dt;
    if (G.feastT <= 0 && G.state === 'run') {
      G.feastT = 0;
      endFeast();
    }
  }
  if (G.jellyT > 0) {
    G.jellyT = Math.max(0, G.jellyT - dt);
    if (G.jellyT === 0) G.airJumps = 0;
  }
  if (G.chiliT > 0) {
    G.chiliT -= dt;
    if (G.chiliT <= 0) {
      G.chiliT = 0;
      G.invuln = Math.max(G.invuln, 0.5);
    }
  }
  if (G.iceT > 0) {
    G.iceT -= dt;
    if (G.iceT <= 0) {
      G.iceT = 0;
      burstSnow();
    }
  }
  updateForms(dt);
  if (G.form && G[FORM_TIMERS[G.form]] <= 0) G.form = null;
  if (G.bubbleT > 0) {
    G.bubbleT -= dt;
    if (G.bubbleT <= 0) {
      G.bubbleT = 0;
      G.invuln = Math.max(G.invuln, 1.3);
      G.grounded = false;
      G.vy = 2;
      sound.tone(900, 0.15, { type: 'sine', vol: 0.15, slide: 0.5 });
      sparks.emit(G.x, G.y + 0.7, 0, '#bfe8ff', 24, { speed: 4, up: 1, size: 0.3, life: 0.6 });
    }
  }

  // 横向移动（平滑插值到目标跑道）
  const tx = LANE_X[G.lane];
  // 换道：0.18 s 到 90%，体型越大越慢一点（最多慢 0.08 s）
  const laneK = (2.303 / TIERS[G.tier].laneT) * CFG.laneScale;
  const nx = G.x + (tx - G.x) * Math.min(1, dt * laneK);
  G.laneVel = (nx - G.x) / Math.max(dt, 1e-4);
  G.x = nx;

  // 纵向：泡泡漂浮 / 重力跳跃
  if (G.bubbleT > 0) {
    const ty = balloonY() + Math.sin(G.t * 2.2) * 0.18;
    G.y += (ty - G.y) * Math.min(1, dt * 3);
    G.vy = 0;
    G.grounded = false;
  } else {
    if (!G.grounded) {
      G.vy -= CFG.gravity * dt;
      G.y += G.vy * dt;
      if (G.y <= 0) {
        const fall = G.vy;
        G.y = 0;
        G.vy = 0;
        G.grounded = true;
        if (G.jellyT > 0 && fall < -6) {
          G.wobble = 1;
          jellyQuake();
        }
        puffs.emit(G.x, 0.05, 0.1, '#ffffff', 5, { speed: 1.6, up: 0.3, size: 0.3, life: 0.35, gravity: 0 });
        if (G.slideQueued) startSlide();
        else if (G.jumpBuffer > 0) jump();
      }
    } else {
      G.coyote = 0.1;
    }
  }
  if (G.sliding) {
    G.slideT -= dt;
    if (G.slideT <= 0) G.sliding = false;
  }

  // 主题切换（穿过彩虹门）
  const ti = themeIndexAt(G.runDist);
  if (ti !== G.themeIdx) {
    G.themeIdx = ti;
    G.run.themes.add(ti);
    G.run.portals++;
    ui.banner(THEMES[ti]);
    ui.flash('#ffffff', 0.85);
    sound.portal();
    sound.setTheme(THEMES[ti]);
    G.bonus += 100;
    ui.pop('新梦境 +100', 'gold');
    sparks.emit(0, 2.5, -1, '#ffffff', 40, { speed: 6, up: 2, size: 0.4, life: 1 });
  }

  collide();
  knockDecor();
  updateBoss(dt);
  // 怪兽猫：路边的糖果小人吓得往两边跑
  if (G.tier === 4 && Math.random() < dt * 5) world.spawnNpc(G.runDist);

  // 粒子：奔跑扬尘 / 影遁拖尾
  if (G.grounded && !G.sliding && Math.random() < dt * 14) {
    puffs.emit(G.x + (Math.random() - 0.5) * 0.3, 0.05, 0.4, THEMES[G.themeIdx].id === 'forest' ? '#9d8fff' : '#ffffff', 1, { speed: 0.6, up: 0.6, size: 0.22, life: 0.4, gravity: 0, vz: 2 });
  }
  if (G.sliding && Math.random() < dt * 30) {
    sparks.emit(G.x, 0.15, 0.4, '#fff3c4', 1, { speed: 1.5, up: 1, size: 0.18, life: 0.35 });
  }
  if (G.tier >= 3 && Math.random() < dt * (G.tier === 4 ? 40 : 20)) {
    const gs = G.scale;
    sparks.emit(G.x + (Math.random() - 0.5) * gs * 0.7, G.y + 0.3 + Math.random() * 1.0 * gs, 0.3, '#ffe27a', 1, { speed: 1, up: 1.5, size: 0.35, life: 0.6, vz: 4 });
  }
  if (G.chiliT > 0 && Math.random() < dt * 12) {
    // 辣得冒烟
    puffs.emit(G.x + (Math.random() - 0.5) * 0.4 * G.scale, G.y + 1.3 * G.scale, 0.2, '#ffffff', 1, { speed: 0.5, up: 1.5, size: 0.35 * G.scale, life: 0.6, gravity: 0, vz: 3 });
  }
  if (!G.grounded && G.bubbleT <= 0 && Math.random() < dt * 25) {
    // 毛球翻滚时的星星轨迹
    sparks.emit(G.x, G.y + 0.5, 0.3, '#fff3c4', 1, { speed: 0.4, up: 0, size: 0.2, life: 0.4, gravity: 0, vz: 3 });
  }
  if (G.bubbleT > 0 && Math.random() < dt * 6) {
    sparks.emit(G.x, G.y + 0.2, 0.2, '#bfe8ff', 1, { speed: 0.5, up: -0.5, size: 0.25, life: 0.8, gravity: 0, vz: 2 });
  }
  return dz;
}

// 巨猫以上：撞倒路边的棒棒糖树、蘑菇、城堡塔楼
let lastDecorSfx = 0;
let decorPop = 0;
function knockDecor() {
  if (G.tier < 3 || G.bubbleT > 0) return;
  const reachX = 1.4 * G.scale + 1.5;
  const reachZ = 1.2 * G.scale;
  for (const dc of world.decor) {
    if (dc.fly) continue;
    const z = G.runDist - dc.d;
    if (Math.abs(z) > reachZ) continue;
    const x = dc.obj.position.x;
    if (Math.abs(x - G.x) > reachX) continue;
    const dir = Math.sign(x - G.x) || 1;
    dc.fly = { x, y: dc.obj.position.y, vx: dir * (6 + Math.random() * 5), vy: 9 + Math.random() * 5, spin: (Math.random() - 0.5) * 14 };
    G.bonus += 5;
    G.run.decor++;
    decorPop++;
    sparks.emit(x, 1.5, z, '#ffffff', 8, { speed: 4, up: 2, size: 0.35, life: 0.5 });
    if (G.t - lastDecorSfx > 0.08) {
      sound.smash(2);
      lastDecorSfx = G.t;
    }
  }
  if (decorPop >= 3 || (decorPop > 0 && Math.random() < 0.02)) {
    ui.pop(`撞倒 ${decorPop} 个布景 +${decorPop * 5}`, '');
    decorPop = 0;
  }
}

const announced = new Set();

// 各档能撞碎什么：1 圆猫撞碎矮墙和滚球；2 大猫除坑外全部；3 巨猫及以上全部
function canSmash(type, tier) {
  if (tier >= 3) return type !== 'pit' || tier >= 4;
  if (tier === 2) return ['low', 'high', 'block', 'roll', 'sway'].includes(type);
  if (tier === 1) return type === 'low' || type === 'roll';
  return false;
}

// 被门 / 猫洞挡住：弹到旁边的跑道，不扣血
function pushAside(text) {
  let nl = G.prevLane !== G.lane ? G.prevLane : G.lane === 1 ? (Math.random() < 0.5 ? 0 : 2) : 1;
  G.lane = nl;
  G.run.bumps++;
  G.shake = Math.max(G.shake, 0.2);
  sound.bump();
  ui.pop(text, 'pink');
}

function collide() {
  const T = TIERS[G.tier];
  const gs = G.scale;
  const snow = G.iceT > 0;
  const catHW = snow ? G.snowR * 0.9 : T.hw;
  const catHD = snow ? G.snowR * 0.8 : 0.45 * gs;
  const catTop = snow ? G.snowR * 2 : G.y + (G.sliding ? 0.5 : 1.15) * gs;
  const reach = snow ? G.snowR + 0.3 : Math.max(0.85, T.hw + 0.4);
  const lateral = Math.abs(G.x - LANE_X[G.lane]) > 0.06;
  const magnet = G.magnetT > 0 || G.tier === 4; // 怪兽猫自动吸三条道的美食
  let stillInHole = false;

  for (const e of world.entities) {
    if (!e.alive || e.fly) continue;
    const z = G.runDist - e.d;
    if (e.kind === 'fish' || e.kind === 'food') {
      if (e.magnet) continue;
      if (magnet && z < 1 && z > (G.magnetT > 0 ? -22 : -14) && Math.abs(e.obj.position.x - G.x) < 6.5) {
        e.magnet = true;
        continue;
      }
      const pick = e.kind === 'food' ? 1.0 : 0.9;
      const cy = snow ? G.snowR : G.y + 0.55 * gs;
      const ry = snow ? G.snowR + 0.4 : 1.1 * gs;
      if (Math.abs(z) < (snow ? G.snowR : pick * Math.max(1, gs * 0.8)) && Math.abs(e.obj.position.x - G.x) < reach && Math.abs(e.obj.position.y - cy) < ry) {
        if (e.kind === 'food') collectFood(e);
        else collectFish(e);
      }
      continue;
    }
    // 第一次见到新障碍时提醒一下
    if (e.kind === 'obs' && !e.announced && z < -8 && z > -24) {
      e.announced = true;
      const th = THEMES[themeIndexAt(e.d)].id;
      const name = e.type === 'gate' ? '尺寸门：够大才撞得开！' : e.type === 'hole' ? '猫洞：小猫才钻得进去！' : e.type === 'guard' ? '甜点守卫：巨猫才撞得碎！' : OBSTACLE_NAMES[th][e.type];
      if (name && !announced.has(th + e.type)) {
        announced.add(th + e.type);
        ui.pop(name, 'gold');
      }
    }

    // 猫洞：小猫 / 圆猫从正面钻进去；大猫进不去；巨猫直接踩扁
    if (e.type === 'hole' && !e.hitDone) {
      const zIn = G.runDist + catHD > e.d && G.runDist - catHD < e.d + e.len;
      const dx = Math.abs(G.x - e.x);
      if (!zIn) continue;
      if (G.tier >= 3 || snow || (G.tier >= 2 && G.inHole === e)) {
        if (dx < catHW + 0.9) {
          smashObstacle(e, z, 1.3, 40, '踩扁猫洞 +40');
          if (G.inHole === e) G.inHole = null;
        }
        continue;
      }
      const nearEntrance = G.runDist < e.d + 0.6;
      if (G.inHole === e) {
        stillInHole = true;
        continue;
      }
      if (dx < 1.1 && nearEntrance) {
        if (G.tier <= 1) {
          G.inHole = e;
          G.lane = e.lane; // 正在换道时也能顺势钻进去
          stillInHole = true;
          G.sliding = false;
          sound.lane();
        } else {
          e.hitDone = true;
          pushAside('太胖啦，钻不进去！');
        }
      } else if (dx < 1.2 && !nearEntrance && G.invuln <= 0) {
        // 从侧面挤进猫洞：弹回去
        pushAside('从正面钻进去哦');
      }
      continue;
    }

    // 甜点守卫：巨猫以上撞碎拿大奖；大猫被挤小一档；小猫从脚下钻过去
    if (e.type === 'guard' && !e.hitDone) {
      if (Math.abs(z) > catHD + e.box.hd) continue;
      e.hitDone = true;
      if (G.tier >= 3 || snow) {
        smashObstacle(e, z, 1, 200, '撞碎甜点守卫！+200');
        e.fly.vx *= 0.3;
        e.fly.vy = 15;
        e.fly.spin *= 0.4;
        G.fish += 20;
        G.run.fish += 20;
        G.run.guardians++;
        hitStop(0.12);
        vibrate([30, 30, 60]);
        G.shake = Math.max(G.shake, 0.3);
        sparks.emit(0, 3, z, '#ffe27a', 60, { speed: 8, up: 4, size: 0.5, life: 1.1 });
      } else if (G.tier === 2) {
        G.F = 199;
        setTier(1, 'squeeze');
        sound.deflate();
        ui.pop('太胖了！挤过去变成圆猫', 'pink');
        puffs.emit(G.x, 1.2 * G.scale, 0, '#ffffff', 14, { speed: 3, up: 1, size: 0.5, life: 0.6, gravity: 0 });
      } else {
        G.fish += 5;
        G.run.fish += 5;
        sound.lane();
        ui.pop('从守卫脚下钻过去 +5 小鱼干', '');
      }
      continue;
    }
    if (Math.abs(z) > 2.5 * Math.max(1, gs * 0.6)) continue;
    if (e.kind === 'power') {
      if (Math.abs(z) < 1.0 * Math.max(1, gs * 0.7) && Math.abs(e.obj.position.x - G.x) < reach + 0.15 && Math.abs(e.obj.position.y - (G.y + 0.55 * gs)) < 1.3 * gs) collectPower(e);
      continue;
    }
    if (e.kind !== 'obs' || e.hitDone) continue;
    if (e.drop > 0.6) continue; // 还在天上掉
    const b = e.box;
    const ox = catHW + b.hw - Math.abs(G.x - e.x);
    const oz = catHD + b.hd - Math.abs(z);
    const yOverlap = G.y < b.y1 && catTop > b.y0;
    // 擦边：贴着障碍过去，奖励一点分
    if (ox <= 0 && ox > -0.15 && oz > 0 && yOverlap && !e.near && G.tier <= 1 && e.type !== 'gate') {
      e.near = true;
      G.bonus += 10;
      ui.pop('擦边 +10', '');
    }
    if (ox <= 0 || oz <= 0 || !yOverlap) continue;

    // 布丁幽灵的黏黏布丁：减速，不扣血；大体型直接踩过
    if (e.type === 'goo') {
      e.hitDone = true;
      if (G.tier >= 2 || G.iceT > 0 || G.y > 0.1) continue;
      G.slow = Math.min(G.slow, 0.6);
      sound.tone(160, 0.25, { type: 'sine', vol: 0.15, slide: 0.6 });
      ui.pop('黏糊糊！', '');
      puffs.emit(G.x, 0.2, 0, '#d39a4a', 8, { speed: 2, up: 1.5, size: 0.35, life: 0.5 });
      continue;
    }
    // 尺寸门
    if (e.type === 'gate') {
      if (G.tier >= e.req || snow) {
        smashObstacle(e, z, 1.5, 80, '撞开大门！+80');
        G.run.gates++;
        G.fish += 10;
        G.run.fish += 10;
        sparks.emit(e.x, 2, z, '#ffe27a', 30, { speed: 5, up: 3, size: 0.4, life: 0.9 });
      } else {
        e.hitDone = true;
        pushAside(`要${TIERS[e.req].name}才撞得开！`);
      }
      continue;
    }
    // 大体型 / 猫薄荷：撞飞（坑：大猫以上一步跨过）
    if (e.type === 'pit' && G.tier >= 2) {
      e.hitDone = true;
      continue;
    }
    if (canSmash(e.type, G.tier)) {
      smashObstacle(e, z, 1 + G.tier * 0.15, 10 + G.tier * 5, `轰！+${10 + G.tier * 5}`);
      if (G.tier >= 2) {
        G.run.giantSmash++;
        G.run.giantSmashBest = Math.max(G.run.giantSmashBest, G.run.giantSmash);
      }
      vibrate(20);
      continue;
    }
    if (snow) {
      // 雪球：滚过坑；其余障碍被粘进雪球
      e.hitDone = true;
      if (e.type === 'pit') continue;
      e.absorb = { t: 0 };
      G.snowCount++;
      G.run.smashTotal++;
      G.bonus += 15;
      addSnowLump(['#ff8fc7', '#8fd6ff', '#ffd66b', '#b48cff', '#7ee8b0', '#8a5236'][G.snowCount % 6]);
      sound.smash(1);
      hitStop(0.03);
      continue;
    }
    if (G.invuln > 0) continue;
    // 换道时擦到大障碍侧面：弹回原跑道，不扣血
    if (e.type === 'block' && lateral && ox < oz) {
      e.hitDone = true;
      G.lane = G.prevLane;
      G.run.bumps++;
      G.shake = Math.max(G.shake, 0.2);
      sound.bump();
      ui.pop('好险！', 'pink');
      continue;
    }
    // 游走的小家伙从侧面蹭到你：只是轻轻撞一下
    if (e.type === 'sway' && ox < oz * 0.8) {
      e.hitDone = true;
      G.run.bumps++;
      G.shake = Math.max(G.shake, 0.2);
      sound.bump();
      ui.pop('好险！', 'pink');
      continue;
    }
    e.hitDone = true;
    // 体型就是护甲：大体型掉一档，小猫才扣心
    if (G.tier >= 1) shrinkHit();
    else hurt();
    if (e.type === 'pit' && G.state === 'run') {
      // 掉进坑里会被弹出来
      G.grounded = false;
      G.sliding = false;
      G.vy = 8;
    }
    if (G.state !== 'run') return;
  }
  if (G.inHole && !stillInHole) {
    G.inHole = null;
    G.run.holes++;
    ui.pop('钻出猫洞！', 'gold');
  }
}

function updateMagnetFish(dt) {
  // 被毛线球吸住的小鱼干
  for (const e of world.entities) {
    if ((e.kind !== 'fish' && e.kind !== 'food') || !e.magnet || !e.alive) continue;
    const ty = G.iceT > 0 ? G.snowR : G.y + 0.6 * G.scale;
    const p = e.obj.position;
    const k = Math.min(1, dt * 9);
    p.x += (G.x - p.x) * k;
    p.y += (ty - p.y) * k;
    p.z += (0 - p.z) * k;
    e.obj.rotation.y += dt * 10;
    if (Math.abs(p.x - G.x) < 0.6 * G.scale && Math.abs(p.z) < 0.6 * G.scale) (e.kind === 'food' ? collectFood : collectFish)(e);
  }
}

function updateCamera(dt) {
  let tx, ty, tz;
  if (G.state === 'menu') {
    tx = 0;
    ty = shopOpen ? 1.0 : 1.1;
    tz = shopOpen ? 3.4 : 4.1;
    camLookTarget.set(0, shopOpen ? -0.05 : 0.3, 0);
  } else {
    // 镜头随体型拉远拉高（弹簧过渡约 0.6 秒），小猫在画面里的大小基本不变
    G.camK += (G.tier - G.camK) * (1 - Math.exp(-dt * 4));
    const cd = tierLerp(G.camK, (t) => t.cam[0]);
    const ch = tierLerp(G.camK, (t) => t.cam[1]);
    const look = tierLerp(G.camK, (t) => t.cam[3]);
    const fly = G.bubbleT > 0 ? 1 : 0;
    tx = G.x * 0.5;
    ty = 3.1 + (camDist - 7) * 0.32 + G.y * 0.45 + fly * 0.5 + ch;
    tz = camDist + cd;
    camLookTarget.set(G.x * 0.7, 0.9 + G.y * 0.55 + ch * 0.45, -look);
  }
  const k = 1 - Math.exp(-dt * (G.state === 'menu' ? 3 : 5));
  camPos.set(tx, ty, tz);
  camera.position.lerp(camPos, k);
  camLook.lerp(camLookTarget, k);
  if (G.shake > 0) {
    G.shake = Math.max(0, G.shake - dt);
    const s = Math.min(0.3, G.shake) * 0.35;
    // 换道时不做水平震动，避免和操作打架
    if (Math.abs(G.laneVel) < 2) camera.position.x += (Math.random() - 0.5) * s;
    camera.position.y += (Math.random() - 0.5) * s;
  }
  camera.lookAt(camLook);
  sky.position.copy(camera.position);
  const fov = baseFov + (G.state === 'menu' ? 0 : tierLerp(G.camK, (t) => t.cam[2])) + (G.chiliT > 0 ? 5 : 0);
  if (Math.abs(camera.fov - fov) > 0.05) {
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 6);
    camera.updateProjectionMatrix();
  }
}

let lastStep = 0;
let last = performance.now();
let perfAcc = 0;
let perfFrames = 0;
let perfChecks = 0;

function frame(now) {
  requestAnimationFrame(frame);
  let rdt = Math.min(0.05, (now - last) / 1000);
  last = now;

  // 自适应画质：持续掉帧时降低渲染分辨率
  perfAcc += rdt;
  perfFrames++;
  if (perfAcc > 2.5) {
    const avg = perfAcc / perfFrames;
    if (avg > 1 / 45 && pixelRatio > 1 && perfChecks < 6) {
      pixelRatio = Math.max(1, pixelRatio - 0.25);
      renderer.setPixelRatio(pixelRatio);
      resize();
    }
    perfChecks++;
    perfAcc = 0;
    perfFrames = 0;
  }

  // 顿帧：撞飞的一瞬间整个世界停 40–90 毫秒；升档慢动作 0.25 秒（0.7 倍速）
  let frozen = false;
  if (G.hitStop > 0) {
    G.hitStop -= rdt;
    frozen = true;
  }
  if (G.slowMo > 0) G.slowMo -= rdt;
  const dt = frozen ? 0 : rdt * (G.state === 'run' ? G.timeScale * (G.slowMo > 0 ? 0.7 : 1) : 1);
  G.t += rdt;
  skyUniforms.time.value = G.t;
  curveUniforms.uBend.value = Math.sin(G.t * 0.12) * 0.0009;

  let dz = 0;
  if (G.state === 'run') {
    updateTutorial();
    dz = updateRun(dt);
    updateMagnetFish(dt);
    achTimer -= rdt;
    if (achTimer <= 0) {
      achTimer = 0.5;
      syncRunStats();
      ach.check(G.run, achExtra());
      checkDailyLive();
    }
  } else if (G.state === 'countdown') {
    G.countdown -= rdt;
    const n = Math.ceil(G.countdown / 0.8);
    ui.hint('tap', n > 0 ? String(n) : '跑！');
    if (G.countdown <= 0) {
      G.state = 'run';
      ui.hint('');
      sound.resume();
    }
  } else if (G.state === 'dying') {
    G.deadT += rdt;
    const spd = G.speed * Math.max(0, 1 - G.deadT * 2);
    dz = spd * rdt;
    G.runDist += dz;
    if (G.y > 0) {
      G.vy -= CFG.gravity * rdt;
      G.y = Math.max(0, G.y + G.vy * rdt);
    }
    if (G.deadT > 1.3) showOver();
  }

  if (G.state !== 'paused') {
    world.update(G.runDist, dt, G.t, G);
    world.updateNpcs(G.runDist, dt, G.t);
    if (G.state !== 'run') {
      for (const e of world.entities) if (e.magnet) e.alive = false;
    }

    // 主题环境平滑过渡
    applyEnv(G.themeIdx, 1 - Math.exp(-rdt * 1.6));

    // 小猫
    cat.root.position.set(G.x, G.y, 0);
    // 体型：弹簧过渡（升档时过冲到 1.15 倍再回稳）+ 每吃一口鼓一下
    if (!frozen) {
      const target = TIERS[G.tier].scale;
      G.scaleV += ((target - G.scale) * 140 - G.scaleV * 13) * rdt;
      G.scale = Math.max(0.6, G.scale + G.scaleV * rdt);
      G.bite = Math.max(0, G.bite - rdt * 7);
    }
    const gs = G.scale * (1 + Math.sin(G.bite * Math.PI) * 0.06);
    cat.root.scale.setScalar(gs);
    // 弹弹猫：像果冻一样抖
    if (!frozen) G.wobble = Math.max(0, G.wobble - rdt * 2.5);
    if (G.jellyT > 0 || G.wobble > 0) {
      const w = Math.sin(G.t * 26) * (0.04 + G.wobble * 0.18);
      cat.root.scale.set(gs * (1 + w), gs * (1 - w), gs * (1 + w));
    }
    cat.shadow.position.set(G.x, 0.03, 0.05);
    const hs = Math.max(0.35, 1 - G.y * 0.18) * gs;
    cat.shadow.scale.set(hs, hs * 1.5, 1);
    // 巨猫以上：脚步对齐音乐节拍，每一拍"咚"一下
    let gaitOverride;
    if (G.tier >= 3 && G.state === 'run') {
      const beats = sound.beatPos(G.t);
      gaitOverride = G.tier === 4 ? (beats / 2) % 1 : beats % 1;
      const beatIdx = Math.floor(beats);
      if (beatIdx !== lastStep && G.grounded && !frozen) {
        G.shake = Math.max(G.shake, G.tier === 4 ? 0.1 : 0.05);
        sound.stomp(G.tier);
        puffs.emit(G.x + (beatIdx % 2 ? 0.4 : -0.4) * gs, 0.1, 0.5, '#ffffff', 4, { speed: 2.5, up: 0.6, size: 0.6, life: 0.5, gravity: 0, vz: 2 });
      }
      lastStep = beatIdx;
    }
    cat.shadow.material.opacity = THEMES[G.themeIdx].id === 'forest' ? 0.35 : 0.22;
    cat.bubble.visible = false; // 气球猫：自己鼓成球，不再套泡泡
    if (cat.bubble.visible) {
      const pulse = 1 + Math.sin(G.t * 5) * 0.03;
      cat.bubble.scale.set(pulse, 1 / pulse, pulse);
      cat.bubble.material.opacity = G.bubbleT < 1.5 && Math.floor(G.t * 8) % 2 ? 0.1 : 0.28;
    }
    cat.update(frozen ? 0 : rdt, {
      gait: gaitOverride,
      mode: G.state === 'run' || G.state === 'countdown' ? 'run' : 'idle',
      speed: G.speed,
      y: G.y,
      vy: G.vy,
      sliding: G.sliding,
      laneVel: G.laneVel,
      t: G.t,
      menu: G.state === 'menu',
      showcase: shopOpen && G.state === 'menu',
      dead: G.state === 'dying' || G.state === 'over',
      deadT: G.deadT,
      invuln: godMode ? 0 : G.invuln,
      bubble: false,
      balloon: G.bubbleT > 0,
      wings: false,
      shield: G.shield,
      catnip: false,
      formColor: G.form ? FORM_COLORS[G.form] : null,
      formFlicker: G.form === 'chili',
      giant: G.tier >= 4 ? 1 : G.tier >= 3 ? 0.5 : 0,
      tierK: G.state === 'menu' ? 0 : G.camK,
    });

    // 雪球：小猫藏在里面，只露出耳朵和尾巴
    snowball.visible = G.iceT > 0 && G.state !== 'menu';
    if (snowball.visible) {
      cat.root.visible = false;
      cat.shadow.scale.set(G.snowR * 1.3, G.snowR * 1.6, 1);
      snowball.position.set(G.x, G.snowR, 0);
      snowball.scale.setScalar(G.snowR);
      if (!frozen) snowSpin.rotation.x -= ((G.speed * 1.15) / Math.max(0.5, G.snowR)) * rdt;
      snowball.rotation.y = THREE.MathUtils.clamp(-G.laneVel * 0.03, -0.3, 0.3);
    }
    // 喷火
    flame.visible = G.chiliT > 0 && G.state === 'run';
    if (flame.visible) {
      const range = 6 + 3 * G.tier;
      const fl = 0.85 + Math.sin(G.t * 40) * 0.1 + Math.random() * 0.08;
      flame.position.set(G.x, G.y + 0.9 * G.scale, -0.35 * G.scale);
      flame.scale.set(G.scale * fl, G.scale * fl, range * (0.9 + Math.random() * 0.15));
    }
    // 果冻震波圈
    if (quakeRing.visible) {
      quakeRing.userData.t += rdt;
      const k = quakeRing.userData.t / 0.45;
      quakeRing.scale.setScalar(1 + k * (6 + G.tier * 2));
      quakeRing.material.opacity = 0.7 * (1 - Math.min(1, k));
      if (k >= 1) quakeRing.visible = false;
    }
    orbitYarn.visible = G.magnetT > 0;
    if (orbitYarn.visible) {
      const a = G.t * 4;
      const r = 0.9 * G.scale;
      orbitYarn.position.set(G.x + Math.cos(a) * r, G.y + 0.9 * G.scale + Math.sin(a * 2) * 0.15, Math.sin(a) * r);
      orbitYarn.rotation.set(a, a * 0.7, 0);
    }

    sparks.update(rdt, G.state === 'run' ? dz * 0.5 : 0);
    puffs.update(rdt, G.state === 'run' ? dz * 0.5 : 0);
    ambient.update(rdt, G.t, dz);
  }

  updateCamera(rdt);

  // HUD
  if (G.state === 'run' || G.state === 'countdown' || G.state === 'dying') {
    ui.stats(G.mode === 'feast' ? feastScore() : score(), Math.floor(G.runDist), G.fish);
    ui.hearts(Math.max(0, G.hearts), G.maxHearts);
    ui.burpBtn(G.F, G.burp !== null, CFG.burpPer100 * upgrades.burpMul);
    ui.belly(G.F, G.tier, TIERS[G.tier].name, G.tier > 0 && G.F - G.tier * 100 < 15);
    for (const f of Object.keys(FORM_TIMERS)) ui.power(f, G.form === f ? G[FORM_TIMERS[f]] / formTime() : 0);
    ui.recipeChip(G.recipeId ? RECIPES.find((r) => r.id === G.recipeId) : null, G.recipeT / CFG.recipeTime);
    if (G.mode === 'feast') ui.feastTimer(Math.ceil(G.feastT), feastJin());
    ui.power('bell', G.bellT / CFG.bellTime);
    ui.power('box', G.shield ? 1 : 0);
    ui.vignette(G.tier >= 3 ? 'giant' : G.hearts === 1 && G.tier === 0 ? 'hurt' : '');
  }

  renderer.render(scene, camera);
  if (tuneApi) tuneApi.onFrame();
}

/* ---------------- 真机试玩面板（网址后加 #tune） ---------------- */
let tuneApi = null;
let godMode = false;
// 打开页面时带 #tune，或者之后在网址后面补上 #tune，都能打开
window.addEventListener('hashchange', () => {
  if (tuneEnabled() && !tuneApi) initTune();
});
if (tuneEnabled()) initTune();
function initTune() {
  const CFG_KEYS = ['startSpeed', 'maxSpeed', 'accel', 'digestMul', 'intakeMul', 'formTime', 'jumpScale', 'laneScale'];
  const get = (k) => (CFG_KEYS.includes(k) ? CFG[k] : FOOD_VALUE[k]);
  const defaults = {};
  for (const k of [...CFG_KEYS, 'snack', 'milk']) defaults[k] = get(k);
  const startAt = (d) => {
    DEBUG_START = d;
    G.tutorial = false;
    startGame('run');
  };
  let formIdx = 0;
  tuneApi = mountTune({
    get,
    set: (k, v) => {
      if (CFG_KEYS.includes(k)) CFG[k] = v;
      else FOOD_VALUE[k] = v;
    },
    defaults,
    stats: () => ({
      calls: renderer.info.render.calls,
      px: pixelRatio,
      tier: TIERS[G.tier].name,
      F: Math.round(G.F),
      speed: G.speed.toFixed(1),
      dist: Math.floor(G.runDist),
    }),
    actions: [
      ['喂到下一档', () => G.state === 'run' && G.tier < 4 && eat(((G.tier + 1) * 100 + 30 - G.F) / (INTAKE[G.tier] * CFG.intakeMul), null)],
      ['打嗝', () => burp()],
      ['前面放形态美食', () => G.state === 'run' && world.addPower(FORMS[formIdx++ % FORMS.length], G.lane, G.runDist + 10)],
      ['无敌 开/关', () => {
        godMode = !godMode;
        ui.pop(godMode ? '无敌：开' : '无敌：关', '');
      }],
      ['从头开始', () => startAt(0)],
      ['从 Boss 开始', () => startAt(530)],
      ['从挑战段开始', () => startAt(1290)],
      ['从盛宴段开始', () => startAt(1385)],
      ['大胃王挑战', () => startGame('feast')],
    ],
  });
}

// 预热：先编译所有着色器，避免第一次出现时卡顿
applyEnv(0, 1);
resetRun();
renderer.compile(scene, camera);
requestAnimationFrame((t) => {
  last = t;
  frame(t);
  document.getElementById('loading').classList.add('gone');
});
