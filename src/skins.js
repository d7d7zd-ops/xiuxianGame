// 皮肤商店：用小鱼干解锁皮肤
// fur 毛色 / sock 爪子 / muzzle 嘴套和围兜 / stripe 条纹 / eye 眼睛 / outline 描边
// patterns: tux 燕尾服围兜, tabby 虎斑条纹, stars 身上的小星星
// grow: 变大后的样子（round 越大身体越圆，acc 越大配饰跟着长得越多）
// acc: bow 蝴蝶结, bowtie 领结, wizard 魔法帽, crown 王冠, flowers 花环, moon 月牙发夹, scarf 围巾
export const SKINS = [
  {
    id: 'xiaohei', grow: { round: 0.3, acc: 0 }, name: '小黑', desc: '最初的梦游小黑猫，戴着红项圈和小铃铛。', price: 0,
    fur: '#1d1a24', sock: '#f4f0ff', eye: '#d8f564', outline: '#c3b2ff', collar: '#ff4f6e', tailTip: '#1d1a24',
  },
  {
    id: 'tuxedo', grow: { round: 0.2, acc: 1 }, name: '燕尾服绅士', desc: '白围兜、白手套，还系着红领结。', price: 60,
    fur: '#1f1c26', sock: '#ffffff', muzzle: '#ffffff', eye: '#9be36a', outline: '#e4dcff', collar: '#2f3a8f',
    tailTip: '#ffffff', patterns: ['tux'], acc: ['bowtie'],
  },
  {
    id: 'orange', grow: { round: 1, acc: 0.5 }, name: '橘子汽水', desc: '圆滚滚的虎斑橘猫，围着一条暖暖的围巾。', price: 100,
    fur: '#f4a24c', sock: '#fff3e0', muzzle: '#fff3e0', stripe: '#d0661f', eye: '#7fd37a', nose: '#ff8f8f',
    outline: '#fff1c2', tailTip: '#d0661f', patterns: ['tabby'], acc: ['scarf'], scarf: '#4fb8ff',
  },
  {
    id: 'snow', grow: { round: 0.7, acc: 0.8 }, name: '雪球', desc: '蓝眼睛的雪白小猫，耳边别着粉色蝴蝶结。', price: 150,
    fur: '#f6f3fb', sock: '#ffffff', muzzle: '#ffffff', eye: '#5fb8ff', nose: '#ffa5c0', earInner: '#ffc2d6',
    outline: '#ffb6d9', collar: '#ff7fb6', tailTip: '#f6f3fb', acc: ['bow'], bow: '#ff7fb6',
  },
  {
    id: 'sakura', grow: { round: 0.4, acc: 1 }, name: '樱花团子', desc: '粉粉的樱花色小猫，头戴一圈小花环。', price: 200,
    fur: '#ffc2da', sock: '#ffffff', muzzle: '#fff0f6', eye: '#a46bff', nose: '#ff6f9f', earInner: '#ff8fb5',
    outline: '#ffffff', collar: '#7ee08a', tailTip: '#ffffff', acc: ['flowers'],
  },
  {
    id: 'wizard', grow: { round: 0.2, acc: 1.2 }, name: '小小魔法师', desc: '戴尖顶魔法帽的紫夜小猫，帽尖的星星会转。', price: 260,
    fur: '#2a2140', sock: '#c7b3ff', eye: '#ffd24a', outline: '#a88bff', collar: '#ffd24a', tailTip: '#c7b3ff',
    acc: ['wizard'],
  },
  {
    id: 'galaxy', grow: { round: 0.3, acc: 0.6 }, name: '星空喵', desc: '毛里藏着星星的银河小猫，夜里会微微发光。', price: 360,
    fur: '#21185a', sock: '#7ff3ff', eye: '#7ff3ff', nose: '#ff8fe0', earInner: '#b48cff', outline: '#7ff3ff',
    collar: '#b48cff', glow: '#140c48', tailTip: '#7ff3ff', patterns: ['stars'], acc: ['moon'],
  },
  {
    id: 'royal', grow: { round: 0.5, acc: 1.5 }, name: '皇家蓝猫', desc: '灰蓝色的英短殿下，琥珀色的眼睛，头顶小王冠。', price: 450,
    fur: '#8d94ad', sock: '#e6e9f5', muzzle: '#b4bace', eye: '#ffb347', nose: '#c98a9a', earInner: '#d9a0b4',
    outline: '#ffe27a', collar: '#7b3cff', tailTip: '#8d94ad', acc: ['crown'],
  },
];

function load(k, d) {
  try {
    const v = localStorage.getItem(k);
    return v === null ? d : JSON.parse(v);
  } catch (e) {
    return d;
  }
}
function save(k, v) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch (e) { /* 无痕模式下不保存 */ }
}

// 小鱼干钱包 + 已拥有的皮肤 + 当前装备
export class Shop {
  constructor() {
    this.wallet = Math.max(0, Number(load('dk_wallet', 0)) || 0);
    this.owned = new Set(load('dk_skins', ['xiaohei']));
    this.owned.add('xiaohei');
    this.equipped = load('dk_skin', 'xiaohei');
    if (!this.owned.has(this.equipped)) this.equipped = 'xiaohei';
  }

  get(id) {
    return SKINS.find((s) => s.id === id) || SKINS[0];
  }

  get current() {
    return this.get(this.equipped);
  }

  deposit(n) {
    this.wallet = Math.max(0, this.wallet + Math.round(n));
    save('dk_wallet', this.wallet);
  }

  buy(id) {
    const s = this.get(id);
    if (this.owned.has(id) || this.wallet < s.price) return false;
    this.wallet -= s.price;
    this.owned.add(id);
    save('dk_wallet', this.wallet);
    save('dk_skins', [...this.owned]);
    return true;
  }

  equip(id) {
    if (!this.owned.has(id)) return false;
    this.equipped = id;
    save('dk_skin', id);
    return true;
  }
}
