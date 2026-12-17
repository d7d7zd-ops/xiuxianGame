// 菜谱组合与美食图鉴
// 8 秒内先后吃到两种食材（形态美食或牛奶），触发隐藏形态。第一次触发前，图鉴里只显示谜语。

export const RECIPE_WINDOW = 8;

export const RECIPES = [
  {
    id: 'shake', name: '奶昔巨浪', a: 'ice', b: 'milk', c: '#ffb6dc',
    desc: '冰淇淋 + 牛奶：掀起一道奶昔浪花，冲刷三条跑道', riddle: '冰冰凉凉的 + 白白香香的',
  },
  {
    id: 'fireice', name: '冰火两重天', a: 'chili', b: 'ice', c: '#ff7b5a',
    desc: '辣椒 + 冰淇淋：喷火和冰冻交替，前方三条道的障碍不是烧掉就是冻碎', riddle: '辣辣的 + 冰冰的',
  },
  {
    id: 'cloud', name: '弹力云朵', a: 'marsh', b: 'jelly', c: '#b9f5d6',
    desc: '棉花糖 + 果冻：自动高高弹跳，每次落地都震飞周围', riddle: '软软的 + 弹弹的',
  },
  {
    id: 'feast', name: '猫猫盛宴', a: 'can', b: 'milk', c: '#ffd24a',
    desc: '鱼罐头 + 牛奶：立刻长大一档，前方下一场美食雨并全部吸进嘴里', riddle: '罐头 + 白白香香的',
  },
];

// 图鉴里的食物
export const FOOD_NAMES = {
  snack: '小点心', milk: '牛奶', cake: '金色大蛋糕',
  marsh: '棉花糖', ice: '冰淇淋', chili: '辣椒', jelly: '果冻', can: '鱼罐头',
};
export const INGREDIENT_NAMES = { milk: '牛奶', marsh: '棉花糖', ice: '冰淇淋', chili: '辣椒', jelly: '果冻', can: '鱼罐头' };

function load(k, d) {
  try {
    const v = localStorage.getItem(k);
    return v ? JSON.parse(v) : d;
  } catch (e) {
    return d;
  }
}
function save(k, v) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch (e) { /* 无痕模式下不保存 */ }
}

export class Codex {
  constructor() {
    const d = load('dk_codex', {});
    this.eaten = d.eaten || {};
    this.recipes = d.recipes || {}; // id -> 触发次数
    this.bosses = d.bosses || {}; // 类型 -> 击败次数
    this.dirty = false;
  }

  eat(type) {
    this.eaten[type] = (this.eaten[type] || 0) + 1;
    this.dirty = true;
  }

  // 返回 true 表示第一次发现
  cook(id) {
    const first = !this.recipes[id];
    this.recipes[id] = (this.recipes[id] || 0) + 1;
    this.save();
    return first;
  }

  beatBoss(type) {
    this.bosses[type] = (this.bosses[type] || 0) + 1;
    this.save();
  }

  get discovered() {
    return RECIPES.filter((r) => this.recipes[r.id]).length;
  }

  save() {
    save('dk_codex', { eaten: this.eaten, recipes: this.recipes, bosses: this.bosses });
    this.dirty = false;
  }
}

// 最近吃到的食材；吃到第二种时检查是否组成菜谱
export class RecipeTracker {
  constructor() {
    this.last = null; // { id, t }
  }

  reset() {
    this.last = null;
  }

  // 返回触发的菜谱或 null
  add(id, t) {
    const prev = this.last;
    this.last = { id, t };
    if (!prev || t - prev.t > RECIPE_WINDOW) return null;
    const r = RECIPES.find((x) => x.a === prev.id && x.b === id);
    if (r) this.last = null;
    return r || null;
  }

  // 刚吃了 id，已经发现过的菜谱里有哪些能接上（用于 HUD 提示）
  hintsFor(id, codex) {
    return RECIPES.filter((r) => r.a === id && codex.recipes[r.id]);
  }
}
