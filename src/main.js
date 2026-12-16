// 梦游小黑猫 —— 主循环与玩法逻辑
import * as THREE from 'three';
import { curveUniforms, instantiate, vcBright } from './materials.js';
import { THEMES, THEME_LEN, themeIndexAt, OBSTACLE_NAMES } from './themes.js';
import { World, LANE_X } from './world.js';
import { Cat } from './cat.js';
import { Particles, Ambient, pointScale } from './particles.js';
import { Sound } from './audio.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { Achievements, ACHIEVEMENTS, newRun } from './achievements.js';
import { SKINS, Shop } from './skins.js';
import { LocalBoard, OnlineBoard, cleanNick } from './leaderboard.js';
import { Daily, untilMidnight, CHEST_REWARD } from './daily.js';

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
  shadowTime: 4,
  bubbleTime: 7,
  magnetTime: 9,
  energyPerFish: 3.5,
  reviveCost: 30,
  bellTime: 10, // 金铃铛：小鱼干翻倍
  catnipTime: 4.5, // 猫薄荷：狂奔并撞飞障碍
  wingsTime: 12, // 天使翅膀：可以二段跳
  milkNeed: 6, // 喝够几瓶牛奶变身
  giantTime: 7, // 大猫持续时间
  giantScale: 2.6,
};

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
cat.applySkin(shop.current);
scene.add(cat.root, cat.shadow);
const sparks = new Particles(260, true);
const puffs = new Particles(160, false);
const ambient = new Ambient(90);
scene.add(sparks.points, puffs.points, ambient.points);

// 毛线球磁铁生效时绕着小猫转的小毛线球
const orbitYarn = instantiate(world.pick.yarn);
orbitYarn.scale.setScalar(0.55);
orbitYarn.visible = false;
scene.add(orbitYarn);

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
  energy: 0,
  shadowT: 0,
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
  skillHinted: store.get('dk_tut_skill', '0') === '1',
  seenPowers: {},
  bellT: 0,
  catnipT: 0,
  wingsT: 0,
  airJumps: 0,
  shield: false,
  milk: 0,
  giantT: 0,
  giantK: 0, // 0..1 变身的缩放过渡
  run: newRun(),
  best: Number(store.get('dk_best', '0')) || 0,
};

// 调试：?start=1000 直接从某个距离开始（方便查看后面的场景）
const params = new URLSearchParams(location.search);
const DEBUG_START = Math.max(0, Number(params.get('start')) || 0);
if (params.has('debug')) {
  window.__dk = { G, CFG, renderer, shop, cat, daily, board, online, get ach() { return ach; } };
  window.__ents = () => world.entities;
  window.__world = world;
  window.__giant = () => startGiant();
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
  return { skins: shop.owned.size };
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
    fish: 0, bonus: 0, energy: 0, shadowT: 0, bubbleT: 0, magnetT: 0, combo: 0, comboT: 0,
    themeIdx: 0, deadT: 0, reviveUsed: false, shake: 0,
    bellT: 0, catnipT: 0, wingsT: 0, airJumps: 0, shield: false, run: newRun(),
    milk: 0, giantT: 0, giantK: 0,
  });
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
    else if (G.wingsT > 0 && G.airJumps > 0) doubleJump();
    else G.jumpBuffer = 0.18;
  } else if (dir === 'down') {
    if (G.bubbleT > 0) return;
    if (!G.grounded) {
      G.vy = Math.min(G.vy, -22); // 空中下滑：快速落地并接滑铲
      G.slideQueued = true;
    } else startSlide();
  }
}

function jump() {
  G.vy = CFG.jumpV;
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
  G.vy = CFG.jumpV * 0.95;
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

function activateShadow() {
  if (G.state !== 'run' || G.energy < 100 || G.shadowT > 0) return;
  G.energy = 0;
  G.shadowT = CFG.shadowTime;
  if (ui.hintKey === 'tap') ui.hint('');
  sound.shadow();
  ui.flash('#8f5bff', 0.45);
  ui.pop('影遁！', 'violet');
  vibrate(30);
  sparks.emit(G.x, G.y + 0.6, 0, '#b38bff', 30, { speed: 4, up: 1, size: 0.35, life: 0.8 });
  if (!G.skillHinted) {
    G.skillHinted = true;
    store.set('dk_tut_skill', '1');
  }
}

function collectFish(e) {
  e.alive = false;
  const n = G.bellT > 0 ? 2 : 1; // 金铃铛：一条算两条
  G.fish += n;
  G.run.fish += n;
  G.energy = Math.min(100, G.energy + CFG.energyPerFish);
  G.combo = G.comboT > 0 ? G.combo + 1 : 0;
  G.run.maxCombo = Math.max(G.run.maxCombo, G.combo + 1);
  G.comboT = 0.5;
  sound.fish(G.combo);
  const p = e.obj.position;
  sparks.emit(p.x, p.y, p.z, '#ffe27a', n * 5, { speed: 2, up: 1.5, size: 0.22, life: 0.45 });
}

function collectMilk(e) {
  e.alive = false;
  const p = e.obj.position;
  sparks.emit(p.x, p.y, p.z, '#bfe8ff', 12, { speed: 3, up: 2, size: 0.3, life: 0.6 });
  sound.milk(G.milk);
  if (G.giantT > 0) {
    // 变身中再喝到牛奶：延长 1 秒
    G.giantT = Math.min(CFG.giantTime + 3, G.giantT + 1);
    ui.pop('+1 秒', '');
    return;
  }
  G.milk++;
  G.run.milk++;
  if (G.milk >= CFG.milkNeed) startGiant();
  else if (G.milk === 1 && !G.seenPowers.milk) {
    G.seenPowers.milk = true;
    ui.pop(`喝够 ${CFG.milkNeed} 瓶牛奶就能变身大猫！`, '');
  }
}

function startGiant() {
  G.milk = 0;
  G.giantT = CFG.giantTime;
  G.run.giants++;
  G.run.giantSmash = 0;
  G.sliding = false;
  sound.roar();
  ui.flash('#ffe27a', 0.7);
  ui.pop('变身大猫！', 'gold');
  vibrate([40, 30, 80]);
  G.shake = 0.6;
  sparks.emit(G.x, 1.2, 0, '#ffe27a', 50, { speed: 6, up: 3, size: 0.45, life: 1 });
  puffs.emit(G.x, 0.2, 0, '#ffffff', 24, { speed: 5, up: 1, size: 0.6, life: 0.8, gravity: 0 });
}

function endGiant() {
  G.giantT = 0;
  G.invuln = Math.max(G.invuln, 1.5);
  sound.shrink();
  ui.pop('变回小猫啦', 'pink');
  puffs.emit(G.x, 1, 0, '#ffffff', 20, { speed: 3, up: 1, size: 0.5, life: 0.6, gravity: 0 });
}

// 把障碍撞飞（猫薄荷冲刺和大猫变身共用）
function smashObstacle(e, z, power, bonus, text) {
  e.hitDone = true;
  G.run.smashTotal++;
  const dir = e.x === G.x ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(e.x - G.x);
  e.fly = { vx: dir * (5 + Math.random() * 4) * power, vy: (9 + Math.random() * 4) * power, spin: (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 6) };
  G.bonus += bonus;
  G.shake = Math.max(G.shake, 0.25 * power);
  sound.smash();
  ui.pop(text, 'gold');
  sparks.emit(e.x, 1, z, '#ffffff', 14, { speed: 5 * power, up: 3, size: 0.35, life: 0.6 });
}

const POWER_INFO = {
  bubble: { pop: '梦境泡泡！', tip: '飘在空中，沿着天上的小鱼干飞吧', cls: '' },
  yarn: { pop: '魔法毛线球！', tip: '附近的小鱼干会自己飞过来', cls: 'pink' },
  heart: { pop: '+1 爱心', tip: '', cls: 'pink' },
  bell: { pop: '金铃铛！', tip: '10 秒内小鱼干一条算两条', cls: 'gold' },
  catnip: { pop: '猫薄荷！', tip: '狂奔冲刺，把障碍统统撞飞', cls: '' },
  wings: { pop: '天使翅膀！', tip: '在空中再上滑一次可以二段跳', cls: '' },
  box: { pop: '纸箱护盾！', tip: '能替你挡下一次碰撞', cls: 'gold' },
  can: { pop: '鱼罐头！下鱼雨啦', tip: '', cls: 'gold' },
};

function collectPower(e) {
  e.alive = false;
  const p = e.obj.position;
  sparks.emit(p.x, p.y, p.z, '#ffffff', 20, { speed: 4, up: 2, size: 0.3, life: 0.7 });
  const info = POWER_INFO[e.type];
  if (e.type === 'bubble' && G.giantT > 0) {
    // 大猫装不进泡泡里，换成奖励分
    G.bonus += 50;
    ui.pop('泡泡 +50', '');
    sound.power();
    return;
  }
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
  if (e.type === 'bubble') {
    const wasActive = G.bubbleT > 0;
    G.bubbleT = CFG.bubbleTime;
    G.sliding = false;
    if (!wasActive) world.skyTrail(G.runDist + 10, G.runDist + 10 + G.speed * (CFG.bubbleTime - 1.2), 3.9);
  } else if (e.type === 'yarn') {
    G.magnetT = CFG.magnetTime;
  } else if (e.type === 'bell') {
    G.bellT = CFG.bellTime;
  } else if (e.type === 'catnip') {
    G.catnipT = CFG.catnipTime;
    G.run.smash = 0;
    ui.flash('#7ee06a', 0.35);
  } else if (e.type === 'wings') {
    G.wingsT = CFG.wingsTime;
    if (!G.grounded) G.airJumps = 1;
  } else if (e.type === 'box') {
    G.shield = true;
  } else if (e.type === 'can') {
    world.fishRain(G.runDist + 10, 10);
  }
}

function hurt() {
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
  G.shadowT = 0;
  G.bubbleT = 0;
  G.magnetT = 0;
  G.bellT = 0;
  G.catnipT = 0;
  G.wingsT = 0;
  G.giantT = 0;
  sound.stopMusic();
  sound.gameOver();
  vibrate([60, 50, 120]);
  ui.hint('');
}

function showOver() {
  G.state = 'over';
  const s = score();
  const isBest = s > G.best;
  if (isBest) {
    G.best = s;
    store.set('dk_best', String(s));
  }
  document.getElementById('oScore').textContent = s;
  document.getElementById('oDist').textContent = Math.floor(G.runDist) + ' 米';
  document.getElementById('oFish').textContent = G.fish;
  document.getElementById('oBest').textContent = G.best;
  document.getElementById('newBest').classList.toggle('hidden', !isBest);
  const canRevive = !G.reviveUsed && G.fish >= CFG.reviveCost;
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
  const entry = { nick: board.nick, score: s, dist: Math.floor(G.run.dist), fish: G.run.fish, skin: shop.equipped, at: Date.now() };
  const rank = board.record(G.run, entry);
  const rankEl = document.getElementById('oRank');
  rankEl.textContent = rank ? `本机榜第 ${rank} 名` : '';
  const runRef = G.run;
  online.submit(entry).then((r) => {
    if (G.run !== runRef || G.state !== 'over') return;
    const tail = r === 'saved' ? ' · 在线榜已更新' : r === 'kept' && online.my ? ` · 在线最好 ${online.my.score}` : '';
    rankEl.textContent = (rank ? `本机榜第 ${rank} 名` : '') + tail;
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
  world.clearAhead(G.runDist, 30);
  ui.show('over', false);
  ui.show('hud', true);
  sound.meow();
  sound.startMusic(THEMES[G.themeIdx]);
  startCountdown();
}

/* ---------------- 菜单 / 暂停 ---------------- */
function startGame() {
  sound.unlock();
  sound.click();
  resetRun();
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
bind('btnStart', startGame);
bind('btnRetry', startGame);
bind('btnHome', goHome);
bind('btnQuit', goHome);
bind('btnRevive', () => {
  sound.click();
  revive();
});
bind('btnPause', pauseGame);
bind('btnResume', resumeGame);
bind('btnSkill', activateShadow);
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
bind('btnShop', openShop);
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
  document.getElementById('tabLocal').classList.toggle('on', boardTab === 'local');
  document.getElementById('tabOnline').classList.toggle('on', boardTab === 'online');
  document.getElementById('tabLocal').setAttribute('aria-selected', boardTab === 'local');
  document.getElementById('tabOnline').setAttribute('aria-selected', boardTab === 'online');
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
  if (boardTab === 'local') renderBoardPanel();
}
bind('btnNick', saveNick);
document.getElementById('nickInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') saveNick();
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
  doubleTap: activateShadow,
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
  const spd = G.speed * G.slow * (G.catnipT > 0 ? 1.6 : G.giantT > 0 ? 1.35 : G.shadowT > 0 ? 1.25 : 1);
  const dz = spd * dt;
  G.runDist += dz;

  // 计时器
  G.invuln = Math.max(0, G.invuln - dt);
  G.comboT -= dt;
  G.coyote -= dt;
  G.jumpBuffer -= dt;
  if (G.magnetT > 0) G.magnetT = Math.max(0, G.magnetT - dt);
  if (G.bellT > 0) G.bellT = Math.max(0, G.bellT - dt);
  if (G.giantT > 0) {
    G.giantT -= dt;
    if (G.giantT <= 0) endGiant();
  }
  G.giantK += ((G.giantT > 0 ? 1 : 0) - G.giantK) * Math.min(1, dt * 5);
  if (G.wingsT > 0) {
    G.wingsT = Math.max(0, G.wingsT - dt);
    if (G.wingsT === 0) G.airJumps = 0;
  }
  if (G.catnipT > 0) {
    G.catnipT -= dt;
    if (G.catnipT <= 0) {
      G.catnipT = 0;
      G.invuln = Math.max(G.invuln, 0.8);
    }
  }
  if (G.shadowT > 0) {
    G.shadowT -= dt;
    if (G.shadowT <= 0) {
      G.shadowT = 0;
      G.invuln = Math.max(G.invuln, 0.8);
      ui.flash('#ffffff', 0.25);
    }
  }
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
  const nx = G.x + (tx - G.x) * Math.min(1, dt * 13);
  G.laneVel = (nx - G.x) / Math.max(dt, 1e-4);
  G.x = nx;

  // 纵向：泡泡漂浮 / 重力跳跃
  if (G.bubbleT > 0) {
    const ty = 3.3 + Math.sin(G.t * 2.2) * 0.18;
    G.y += (ty - G.y) * Math.min(1, dt * 3);
    G.vy = 0;
    G.grounded = false;
  } else {
    if (!G.grounded) {
      G.vy -= CFG.gravity * dt;
      G.y += G.vy * dt;
      if (G.y <= 0) {
        G.y = 0;
        G.vy = 0;
        G.grounded = true;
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

  // 粒子：奔跑扬尘 / 影遁拖尾
  if (G.grounded && !G.sliding && Math.random() < dt * 14) {
    puffs.emit(G.x + (Math.random() - 0.5) * 0.3, 0.05, 0.4, THEMES[G.themeIdx].id === 'forest' ? '#9d8fff' : '#ffffff', 1, { speed: 0.6, up: 0.6, size: 0.22, life: 0.4, gravity: 0, vz: 2 });
  }
  if (G.sliding && Math.random() < dt * 30) {
    sparks.emit(G.x, 0.15, 0.4, '#fff3c4', 1, { speed: 1.5, up: 1, size: 0.18, life: 0.35 });
  }
  if (G.shadowT > 0 && Math.random() < dt * 40) {
    puffs.emit(G.x + (Math.random() - 0.5) * 0.5, G.y + 0.3 + Math.random() * 0.8, 0.4, '#2a1450', 1, { speed: 0.4, up: 0.2, size: 0.55, life: 0.55, gravity: 0, vz: 3 });
    sparks.emit(G.x, G.y + 0.6, 0.3, '#b38bff', 1, { speed: 1.2, up: 0.5, size: 0.22, life: 0.5, vz: 2 });
  }
  if (G.giantT > 0 && Math.random() < dt * 30) {
    const gs = CFG.giantScale;
    sparks.emit(G.x + (Math.random() - 0.5) * 1.6, G.y + 0.3 + Math.random() * 1.2 * gs, 0.3, '#ffe27a', 1, { speed: 1, up: 1.5, size: 0.35, life: 0.6, vz: 4 });
  }
  if (G.catnipT > 0 && Math.random() < dt * 45) {
    // 彩虹拖尾
    _c.setHSL(Math.random(), 0.9, 0.65);
    sparks.emit(G.x + (Math.random() - 0.5) * 0.6, G.y + 0.2 + Math.random() * 0.9, 0.5, _c.getStyle(), 1, { speed: 0.6, up: 0.3, size: 0.3, life: 0.5, gravity: 0, vz: 6 });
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

const announced = new Set();

function collide() {
  const giant = G.giantT > 0;
  const gs = 1 + G.giantK * (CFG.giantScale - 1);
  // 大猫的碰撞范围很宽：站在中间道能扫到三条道
  const catHW = giant ? 1.5 : 0.3;
  const catHD = 0.45 * gs;
  const catTop = G.y + (G.sliding ? 0.5 : 1.15) * gs;
  const reach = giant ? 1.7 : 0.85;
  const lateral = Math.abs(G.x - LANE_X[G.lane]) > 0.06;
  const magnet = G.magnetT > 0;

  for (const e of world.entities) {
    if (!e.alive) continue;
    const z = G.runDist - e.d;
    if (e.kind === 'fish') {
      if (e.magnet) continue;
      if (magnet && z < 1 && z > -14 && Math.abs(e.obj.position.x - G.x) < 6.5) {
        e.magnet = true;
        continue;
      }
      if (Math.abs(z) < 0.9 * gs && Math.abs(e.obj.position.x - G.x) < reach && Math.abs(e.obj.position.y - (G.y + 0.55 * gs)) < 1.0 * gs) collectFish(e);
      continue;
    }
    if (e.kind === 'milk') {
      if (e.magnet) continue;
      if (magnet && z < 1 && z > -14 && Math.abs(e.obj.position.x - G.x) < 6.5) {
        e.magnet = true;
        continue;
      }
      if (Math.abs(z) < 1.0 * gs && Math.abs(e.obj.position.x - G.x) < Math.max(1.0, reach) && Math.abs(e.obj.position.y - (G.y + 0.55 * gs)) < 1.2 * gs) collectMilk(e);
      continue;
    }
    // 第一次见到新障碍时提醒一下
    if (e.kind === 'obs' && !e.announced && z < -8 && z > -24) {
      e.announced = true;
      const th = THEMES[themeIndexAt(e.d)].id;
      const name = OBSTACLE_NAMES[th][e.type];
      if (name && !announced.has(th + e.type)) {
        announced.add(th + e.type);
        ui.pop(name, 'gold');
      }
    }
    if (Math.abs(z) > 2.5) continue;
    if (e.kind === 'power') {
      if (Math.abs(z) < 1.0 && Math.abs(e.obj.position.x - G.x) < 1.0 && Math.abs(e.obj.position.y - (G.y + 0.55)) < 1.3) collectPower(e);
      continue;
    }
    if (e.kind !== 'obs' || e.hitDone) continue;
    const b = e.box;
    const ox = catHW + b.hw - Math.abs(G.x - e.x);
    const oz = catHD + b.hd - Math.abs(z);
    if (ox <= 0 || oz <= 0) continue;
    if (!(G.y < b.y1 && catTop > b.y0)) continue;

    if (giant) {
      // 大猫：一脚跨过坑，其余障碍全部撞飞
      if (e.type === 'pit') {
        e.hitDone = true;
        continue;
      }
      smashObstacle(e, z, 1.6, 30, '轰！+30');
      G.run.giantSmash++;
      G.run.giantSmashBest = Math.max(G.run.giantSmashBest, G.run.giantSmash);
      vibrate(25);
      continue;
    }
    if (G.catnipT > 0) {
      e.hitDone = true;
      if (e.type === 'pit') continue; // 冲刺速度太快，直接飞过坑
      // 猫薄荷冲刺：把障碍撞飞
      smashObstacle(e, z, 1, 20, '撞飞 +20');
      G.run.smash++;
      G.run.smashBest = Math.max(G.run.smashBest, G.run.smash);
      continue;
    }
    if (G.shadowT > 0) {
      // 影遁穿越：额外奖励
      e.hitDone = true;
      G.run.shadowPass++;
      G.bonus += 30;
      ui.pop('穿影 +30', 'violet');
      sparks.emit(e.x, 1, z, '#b38bff', 12, { speed: 3, up: 1.5, size: 0.3, life: 0.6 });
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
    hurt();
    if (e.type === 'pit' && G.state === 'run') {
      // 掉进坑里会被弹出来
      G.grounded = false;
      G.sliding = false;
      G.vy = 8;
    }
    if (G.state !== 'run') return;
  }
}

function updateMagnetFish(dt) {
  // 被毛线球吸住的小鱼干
  for (const e of world.entities) {
    if ((e.kind !== 'fish' && e.kind !== 'milk') || !e.magnet || !e.alive) continue;
    const p = e.obj.position;
    const k = Math.min(1, dt * 9);
    p.x += (G.x - p.x) * k;
    p.y += (G.y + 0.6 - p.y) * k;
    p.z += (0 - p.z) * k;
    e.obj.rotation.y += dt * 10;
    if (Math.abs(p.x - G.x) < 0.6 && Math.abs(p.z) < 0.6) (e.kind === 'milk' ? collectMilk : collectFish)(e);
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
    const fly = G.bubbleT > 0 ? 1 : 0;
    tx = G.x * 0.5;
    ty = 3.1 + (camDist - 7) * 0.32 + G.y * 0.45 + fly * 0.5 + G.giantK * 2.4;
    tz = camDist + G.giantK * 3.2;
    camLookTarget.set(G.x * 0.7, 0.9 + G.y * 0.55 + G.giantK * 1.1, -9);
  }
  const k = 1 - Math.exp(-dt * (G.state === 'menu' ? 3 : 5));
  camPos.set(tx, ty, tz);
  camera.position.lerp(camPos, k);
  camLook.lerp(camLookTarget, k);
  if (G.shake > 0) {
    G.shake = Math.max(0, G.shake - dt);
    const s = G.shake * 0.35;
    camera.position.x += (Math.random() - 0.5) * s;
    camera.position.y += (Math.random() - 0.5) * s;
  }
  camera.lookAt(camLook);
  sky.position.copy(camera.position);
  const fov = baseFov + (G.catnipT > 0 ? 10 : 0);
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

  const dt = rdt * (G.state === 'run' ? G.timeScale : 1);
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
    // 技能就绪提示（仅第一次）
    if (!G.skillHinted && G.energy >= 100 && G.shadowT <= 0 && !G.tutorial) {
      G.skillHinted = true;
      store.set('dk_tut_skill', '1');
      ui.hint('tap', '影遁已就绪！', '双击屏幕或点右下角按钮，穿越障碍');
      setTimeout(() => ui.hint(''), 3200);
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
    if (G.state !== 'run') {
      for (const e of world.entities) if (e.magnet) e.alive = false;
    }

    // 主题环境平滑过渡
    applyEnv(G.themeIdx, 1 - Math.exp(-rdt * 1.6));

    // 小猫
    cat.root.position.set(G.x, G.y, 0);
    const gs = 1 + G.giantK * (CFG.giantScale - 1);
    cat.root.scale.setScalar(gs);
    cat.shadow.position.set(G.x, 0.03, 0.05);
    const hs = Math.max(0.35, 1 - G.y * 0.18) * gs;
    cat.shadow.scale.set(hs, hs * 1.5, 1);
    // 大猫的每一步都地动山摇
    if (G.giantT > 0 && G.state === 'run' && G.grounded) {
      const step = Math.floor(cat.gait * 2);
      if (step !== lastStep) {
        G.shake = Math.max(G.shake, 0.18);
        sound.stomp();
        puffs.emit(G.x + (step ? 0.6 : -0.6), 0.1, 0.5, '#ffffff', 5, { speed: 2.5, up: 0.6, size: 0.6, life: 0.5, gravity: 0, vz: 2 });
      }
      lastStep = step;
    }
    cat.shadow.material.opacity = THEMES[G.themeIdx].id === 'forest' ? 0.35 : 0.22;
    cat.shadowForm += ((G.shadowT > 0 ? 1 : 0) - cat.shadowForm) * Math.min(1, rdt * 8);
    cat.bubble.visible = G.bubbleT > 0;
    if (cat.bubble.visible) {
      const pulse = 1 + Math.sin(G.t * 5) * 0.03;
      cat.bubble.scale.set(pulse, 1 / pulse, pulse);
      cat.bubble.material.opacity = G.bubbleT < 1.5 && Math.floor(G.t * 8) % 2 ? 0.1 : 0.28;
    }
    cat.update(rdt, {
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
      invuln: G.invuln,
      bubble: G.bubbleT > 0,
      wings: G.wingsT > 0,
      wingsFade: G.wingsT < 2 && Math.floor(G.t * 8) % 2 ? 0.6 : 1,
      shield: G.shield,
      catnip: G.catnipT > 0,
      giant: G.giantK,
    });

    orbitYarn.visible = G.magnetT > 0;
    if (orbitYarn.visible) {
      const a = G.t * 4;
      orbitYarn.position.set(G.x + Math.cos(a) * 0.9, G.y + 0.9 + Math.sin(a * 2) * 0.15, Math.sin(a) * 0.9);
      orbitYarn.rotation.set(a, a * 0.7, 0);
    }

    sparks.update(rdt, G.state === 'run' ? dz * 0.5 : 0);
    puffs.update(rdt, G.state === 'run' ? dz * 0.5 : 0);
    ambient.update(rdt, G.t, dz);
  }

  updateCamera(rdt);

  // HUD
  if (G.state === 'run' || G.state === 'countdown' || G.state === 'dying') {
    ui.stats(score(), Math.floor(G.runDist), G.fish);
    ui.hearts(Math.max(0, G.hearts), G.maxHearts);
    ui.energy(G.energy, G.shadowT > 0);
    ui.power('bubble', G.bubbleT / CFG.bubbleTime);
    ui.power('yarn', G.magnetT / CFG.magnetTime);
    ui.power('shadow', G.shadowT / CFG.shadowTime);
    ui.power('bell', G.bellT / CFG.bellTime);
    ui.power('catnip', G.catnipT / CFG.catnipTime);
    ui.power('wings', G.wingsT / CFG.wingsTime);
    ui.power('box', G.shield ? 1 : 0);
    ui.power('giant', G.giantT / CFG.giantTime);
    ui.milk(G.milk, CFG.milkNeed, G.giantT > 0);
    ui.vignette(G.giantT > 0 ? 'giant' : G.shadowT > 0 ? 'on' : G.hearts === 1 ? 'hurt' : '');
  }

  renderer.render(scene, camera);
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
