// 每日任务：每天按日期抽 3 个（简单 / 普通 / 困难各一），完成后领小鱼干；三个都领完再开宝箱
export const QUEST_POOL = [
  { id: 'dist', key: 'dist', text: (n) => `今天累计跑 ${n} 米`, tiers: [1200, 2500, 4000], reward: [20, 35, 55] },
  { id: 'best', key: 'best', max: true, text: (n) => `单局跑到 ${n} 米`, tiers: [500, 1000, 1600], reward: [20, 35, 55] },
  { id: 'fish', key: 'fish', text: (n) => `收集 ${n} 条小鱼干`, tiers: [80, 160, 260], reward: [20, 35, 50] },
  { id: 'milk', key: 'milk', text: (n) => `喝 ${n} 瓶牛奶`, tiers: [6, 12, 18], reward: [20, 30, 45] },
  { id: 'giant', key: 'giants', text: (n) => `长成巨猫 ${n} 次`, tiers: [1, 2, 3], reward: [25, 40, 60] },
  { id: 'snack', key: 'snacks', text: (n) => `吃 ${n} 个点心`, tiers: [40, 90, 150], reward: [15, 30, 45] },
  { id: 'hole', key: 'holes', text: (n) => `钻 ${n} 次猫洞`, tiers: [1, 2, 4], reward: [20, 35, 50] },
  { id: 'jump', key: 'jumps', text: (n) => `跳跃 ${n} 次`, tiers: [40, 80, 140], reward: [15, 25, 40] },
  { id: 'slide', key: 'slides', text: (n) => `下滑 ${n} 次`, tiers: [20, 45, 80], reward: [15, 25, 40] },
  { id: 'smash', key: 'smashTotal', text: (n) => `撞飞 ${n} 个障碍`, tiers: [5, 12, 20], reward: [20, 35, 50] },
  { id: 'burp', key: 'burpClear', text: (n) => `打嗝冲走 ${n} 个障碍`, tiers: [4, 10, 18], reward: [20, 30, 45] },
  { id: 'power', key: 'forms', text: (n) => `吃 ${n} 个形态美食`, tiers: [2, 4, 6], reward: [15, 30, 45] },
  { id: 'recipe', key: 'recipes', text: (n) => `触发 ${n} 次隐藏菜谱`, tiers: [1, 2, 3], reward: [25, 40, 60] },
  { id: 'boss', key: 'bosses', text: (n) => `打败 ${n} 个甜点 Boss`, tiers: [1, 1, 2], reward: [30, 40, 60] },
  { id: 'decor', key: 'decor', text: (n) => `撞倒 ${n} 个路边布景`, tiers: [5, 15, 30], reward: [20, 35, 50] },
  { id: 'portal', key: 'portals', text: (n) => `穿过 ${n} 道彩虹门`, tiers: [1, 3, 5], reward: [20, 35, 55] },
  { id: 'runs', key: 'runs', text: (n) => `完成 ${n} 局奔跑`, tiers: [2, 4, 6], reward: [15, 25, 40] },
];

export const CHEST_REWARD = 60;
const KEYS = ['dist', 'best', 'fish', 'milk', 'giants', 'jumps', 'slides', 'smashTotal', 'burpClear', 'snacks', 'holes', 'powers', 'forms', 'decor', 'recipes', 'bosses', 'portals', 'runs'];

export function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function load() {
  try {
    return JSON.parse(localStorage.getItem('dk_daily') || 'null');
  } catch (e) {
    return null;
  }
}

export class Daily {
  constructor() {
    this.data = load();
    this.ensureToday();
  }

  save() {
    try {
      localStorage.setItem('dk_daily', JSON.stringify(this.data));
    } catch (e) { /* 无痕模式下不保存 */ }
  }

  // 跨过午夜就换一批新任务
  ensureToday() {
    const today = todayStr();
    // 今天的任务里如果有已经下线的任务（版本更新后），重新抽一次
    const valid = this.data && this.data.quests && this.data.quests.every((q) => QUEST_POOL.some((x) => x.id === q.id));
    if (this.data && this.data.date === today && valid) {
      for (const k of KEYS) if (this.data.prog[k] === undefined) this.data.prog[k] = 0;
      return false;
    }
    const prev = this.data || {};
    const r = rng(hash('dream-kitty-' + today));
    const pool = [...QUEST_POOL];
    const quests = [];
    for (let tier = 0; tier < 3; tier++) {
      const q = pool.splice(Math.floor(r() * pool.length), 1)[0];
      quests.push({ id: q.id, tier });
    }
    const prog = Object.fromEntries(KEYS.map((k) => [k, 0]));
    this.data = { date: today, quests, prog, claimed: [false, false, false], chest: false, streak: prev.streak || 0, lastAll: prev.lastAll || '' };
    this.save();
    return true;
  }

  list(live = null) {
    const p = live || this.data.prog;
    return this.data.quests.map((q, i) => {
      const def = QUEST_POOL.find((x) => x.id === q.id);
      const target = def.tiers[q.tier];
      const value = Math.min(target, Math.floor(p[def.key] || 0));
      return { i, def, tier: q.tier, target, value, done: value >= target, claimed: this.data.claimed[i], reward: def.reward[q.tier], text: def.text(target) };
    });
  }

  // 本局实时进度 = 已保存 + 本局还没提交的部分
  live(run) {
    const p = { ...this.data.prog };
    const c = run.dailyCounted || {};
    for (const k of KEYS) {
      if (k === 'best') p.best = Math.max(p.best, Math.floor(run.dist || 0));
      else if (k === 'runs') continue;
      else p[k] += Math.max(0, (run[k] || 0) - (c[k] || 0));
    }
    return p;
  }

  // 一局结束时把这局的数据记进今天的进度（续命后再结束只记增量）
  commit(run) {
    this.ensureToday();
    const c = run.dailyCounted || {};
    const p = this.data.prog;
    for (const k of KEYS) {
      if (k === 'best') p.best = Math.max(p.best, Math.floor(run.dist || 0));
      else if (k === 'runs') {
        if (!c.runs) p.runs += 1;
      } else p[k] += Math.max(0, (run[k] || 0) - (c[k] || 0));
    }
    run.dailyCounted = Object.fromEntries(KEYS.map((k) => [k, k === 'runs' ? 1 : run[k] || 0]));
    this.save();
  }

  claim(i) {
    const q = this.list()[i];
    if (!q || !q.done || q.claimed) return 0;
    this.data.claimed[i] = true;
    this.save();
    return q.reward;
  }

  get allClaimed() {
    return this.data.claimed.every(Boolean);
  }

  openChest() {
    if (!this.allClaimed || this.data.chest) return 0;
    this.data.chest = true;
    // 连续完成天数
    const y = new Date();
    y.setDate(y.getDate() - 1);
    this.data.streak = this.data.lastAll === todayStr(y) ? this.data.streak + 1 : 1;
    this.data.lastAll = this.data.date;
    this.save();
    return CHEST_REWARD;
  }

  // 有没有可以领的奖励（主页按钮上的小红点）
  get claimable() {
    return this.list().some((q) => q.done && !q.claimed) || (this.allClaimed && !this.data.chest);
  }

  get streak() {
    const y = new Date();
    y.setDate(y.getDate() - 1);
    const alive = this.data.lastAll === this.data.date || this.data.lastAll === todayStr(y);
    return alive ? this.data.streak : 0;
  }
}

export function untilMidnight() {
  const now = new Date();
  const m = new Date(now);
  m.setHours(24, 0, 0, 0);
  const s = Math.max(0, Math.floor((m - now) / 1000));
  return `${Math.floor(s / 3600)} 小时 ${Math.floor((s % 3600) / 60)} 分`;
}
