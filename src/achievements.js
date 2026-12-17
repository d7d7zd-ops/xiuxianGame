// 成就系统：单局数据 run + 累计数据 life，解锁记录保存在本机
const KEY = 'dk_ach';
const LIFE_KEY = 'dk_life';

// glyph 是徽章上的字，c 是徽章颜色
export const ACHIEVEMENTS = [
  { id: 'first', name: '初次梦游', desc: '完成第一次奔跑', glyph: '梦', c: '#ff7fb6', test: (r) => r.over },
  { id: 'm100', name: '百米小猫', desc: '单局跑出 100 米', glyph: '百', c: '#ffb347', test: (r) => r.dist >= 100 },
  { id: 'm1000', name: '千米旅行家', desc: '单局跑出 1000 米', glyph: '千', c: '#f5a623', test: (r) => r.dist >= 1000 },
  { id: 'm3000', name: '梦境长跑家', desc: '单局跑出 3000 米', glyph: '远', c: '#e8508f', test: (r) => r.dist >= 3000 },
  { id: 'worlds', name: '三界漫游', desc: '单局走遍糖果王国、月光蘑菇林、云端天空城', glyph: '虹', c: '#a88bff', test: (r) => r.themes.size >= 3 },
  { id: 'fish100', name: '小鱼干收藏家', desc: '单局收集 100 条小鱼干', glyph: '鱼', c: '#ffc93c', test: (r) => r.fish >= 100 },
  { id: 'fish1000', name: '大胃王', desc: '累计收集 1000 条小鱼干', glyph: '饱', c: '#ff9d2e', test: (r, l) => l.fish >= 1000 },
  { id: 'combo', name: '一口气吃光', desc: '连续吃到 20 条小鱼干', glyph: '连', c: '#ffd24a', test: (r) => r.maxCombo >= 20 },
  { id: 'jumper', name: '弹跳毛球', desc: '单局跳跃 50 次', glyph: '跳', c: '#6cc6ff', test: (r) => r.jumps >= 50 },
  { id: 'slider', name: '滑铲高手', desc: '单局下滑 30 次', glyph: '滑', c: '#4fb8ff', test: (r) => r.slides >= 30 },
  { id: 'double', name: '弹弹猫', desc: '变成弹弹猫，在空中连跳 3 次', glyph: '弹', c: '#4fc98a', test: (r) => r.doubleJumps >= 3 },
  { id: 'shadow10', name: '一嗝千里', desc: '一次打嗝冲走 10 个障碍', glyph: '嗝', c: '#7ab8e8', test: (r) => r.burpBest >= 10 },
  { id: 'smash5', name: '火力全开', desc: '一次喷火烧掉 5 个障碍', glyph: '火', c: '#ff5a2a', test: (r) => r.smashBest >= 5 },
  { id: 'snowball', name: '雪球滚滚', desc: '一个雪球粘住 6 个障碍', glyph: '雪', c: '#6cc6ff', test: (r) => r.snowBest >= 6 },
  { id: 'guardian', name: '甜点克星', desc: '撞碎一个甜点守卫', glyph: '糕', c: '#ff8fc7', test: (r) => r.guardians >= 1 },
  { id: 'box', name: '纸箱真香', desc: '让纸箱替你挡下一次碰撞', glyph: '箱', c: '#c99a62', test: (r) => r.boxBlocks >= 1 },
  { id: 'clean500', name: '毫发无伤', desc: '连续 500 米没有受伤', glyph: '安', c: '#7ee8b0', test: (r) => r.cleanBest >= 500 },
  { id: 'close3', name: '好险好险', desc: '单局 3 次侧面擦过障碍', glyph: '险', c: '#ff9f80', test: (r) => r.bumps >= 3 },
  { id: 'collector', name: '美食家', desc: '吃过全部 5 种形态美食', glyph: '食', c: '#ff6b8b', test: (r, l) => ['marsh', 'ice', 'chili', 'jelly', 'can'].every((f) => l.powers.includes(f)) },
  { id: 'revive', name: '九命猫', desc: '用小鱼干续命一次', glyph: '命', c: '#ff4f7b', test: (r) => r.revived },
  { id: 'round', name: '圆滚滚', desc: '吃美食第一次长大一档', glyph: '圆', c: '#ffb6dc', test: (r) => r.maxTier >= 1 },
  { id: 'giant', name: '巨猫出动', desc: '第一次长成巨猫', glyph: '巨', c: '#ffb020', test: (r) => r.giants >= 1 },
  { id: 'monster', name: '怪兽来袭', desc: '第一次变成怪兽猫', glyph: '兽', c: '#ff6b3d', test: (r) => r.monsters >= 1 },
  { id: 'rampage', name: '横冲直撞', desc: '保持大猫以上不掉档，撞飞 12 个障碍', glyph: '轰', c: '#e8508f', test: (r) => r.giantSmashBest >= 12 },
  { id: 'chef', name: '小小美食家', desc: '发现第一个隐藏菜谱', glyph: '厨', c: '#ffb6dc', test: (r, l) => l.recipes >= 1 },
  { id: 'chef4', name: '大厨', desc: '发现全部 4 个隐藏菜谱', glyph: '谱', c: '#e8508f', test: (r, l) => l.recipes >= 4 },
  { id: 'bossCake', name: '蛋糕切切乐', desc: '打败千层蛋糕怪', glyph: '切', c: '#ff8fc7', test: (r) => !!r.bossKills.cake },
  { id: 'bossPudding', name: '布丁退散', desc: '打败布丁幽灵', glyph: '散', c: '#f6b84a', test: (r) => !!r.bossKills.pudding },
  { id: 'bossCloud', name: '云开雾散', desc: '打败棉花糖云怪', glyph: '晴', c: '#8fd6ff', test: (r) => !!r.bossKills.cloud },
  { id: 'bigeater', name: '大胃王', desc: '大胃王挑战里吃到 40 斤', glyph: '胖', c: '#ff9d2e', test: (r) => r.feastJin >= 40 },
  { id: 'upgrader', name: '胃口无底洞', desc: '任意一项胃口升级到满级', glyph: '胃', c: '#7ee8b0', test: (r, l) => !!l.upgradeMax },
  { id: 'fashion', name: '时尚喵', desc: '在皮肤商店解锁第一款新皮肤', glyph: '衣', c: '#a46bff', test: (r, l) => l.skins >= 2 },
  { id: 'wardrobe', name: '衣橱满满', desc: '解锁全部 8 款皮肤', glyph: '橱', c: '#ff7fb6', test: (r, l) => l.skins >= 8 },
  { id: 'score5k', name: '梦境之星', desc: '单局得分超过 5000', glyph: '星', c: '#ffcf3a', test: (r) => r.score >= 5000 },
];

function load(key, d) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : d;
  } catch (e) {
    return d;
  }
}
function save(key, v) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch (e) { /* 无痕模式下不保存 */ }
}

export function newRun() {
  return {
    over: false, dist: 0, fish: 0, score: 0, jumps: 0, slides: 0, doubleJumps: 0,
    shadowPass: 0, smash: 0, smashBest: 0, giants: 0, giantSmash: 0, giantSmashBest: 0, milk: 0, smashTotal: 0, recipes: 0, bossMet: 0, bosses: 0, bossKills: {}, feastJin: 0, forms: 0, snowBest: 0, quakeHits: 0, guardians: 0, decor: 0, snacks: 0, maxTier: 0, monsters: 0, burpClear: 0, burpBest: 0, holes: 0, gates: 0, powers: 0, portals: 0, boxBlocks: 0, bumps: 0, revived: false,
    combo: 0, maxCombo: 0, cleanFrom: 0, cleanBest: 0, themes: new Set([0]),
  };
}

export class Achievements {
  constructor(onUnlock) {
    this.onUnlock = onUnlock;
    this.unlocked = load(KEY, {});
    this.life = { fish: 0, dist: 0, runs: 0, powers: [], ...load(LIFE_KEY, {}) };
    this.thisRun = [];
  }

  get count() {
    return ACHIEVEMENTS.filter((a) => this.unlocked[a.id]).length;
  }

  startRun() {
    this.thisRun = [];
  }

  addPower(type) {
    if (!this.life.powers.includes(type)) {
      this.life.powers.push(type);
      save(LIFE_KEY, this.life);
    }
  }

  // 一局结束时把这局的数据累加进总数
  endRun(run) {
    // 续命后再结束时只累加增量，避免重复计算
    const c = run.counted || { fish: 0, dist: 0, run: false };
    this.life.fish += run.fish - c.fish;
    this.life.dist += Math.max(0, Math.floor(run.dist) - c.dist);
    if (!c.run) this.life.runs += 1;
    run.counted = { fish: run.fish, dist: Math.floor(run.dist), run: true };
    save(LIFE_KEY, this.life);
  }

  check(run, extra = {}) {
    // 累计鱼数按"已存 + 本局"实时判断
    const pending = run.fish - (run.counted ? run.counted.fish : 0);
    const life = { ...this.life, ...extra, fish: this.life.fish + (run.over ? 0 : pending) };
    for (const a of ACHIEVEMENTS) {
      if (this.unlocked[a.id]) continue;
      if (a.test(run, life)) {
        this.unlocked[a.id] = Date.now();
        this.thisRun.push(a);
        save(KEY, this.unlocked);
        this.onUnlock(a);
      }
    }
  }
}
