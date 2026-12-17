// 胃口升级：用小鱼干买，4 种 × 5 级
export const UPGRADE_PRICES = [80, 150, 250, 400, 600];

export const UPGRADES = [
  { id: 'digest', name: '慢慢消化', desc: '消化速度每级 -6%', icon: '胃', c: '#7ee8b0', effect: (lv) => `消化 -${lv * 6}%` },
  { id: 'start', name: '开局零食', desc: '开局饱腹值每级 +20', icon: '饼', c: '#ffb6dc', effect: (lv) => `开局 +${lv * 20}` },
  { id: 'form', name: '形态延长', desc: '形态持续时间每级 +0.5 秒', icon: '时', c: '#8fd6ff', effect: (lv) => `+${(lv * 0.5).toFixed(1)} 秒` },
  { id: 'burp', name: '嗝力十足', desc: '打嗝冲击波范围每级 +10%', icon: '嗝', c: '#ffd24a', effect: (lv) => `范围 +${lv * 10}%` },
];

export const MAX_LEVEL = UPGRADE_PRICES.length;

export class Upgrades {
  constructor() {
    let d = {};
    try {
      d = JSON.parse(localStorage.getItem('dk_upgrades') || '{}') || {};
    } catch (e) { /* ignore */ }
    this.lv = {};
    for (const u of UPGRADES) this.lv[u.id] = Math.max(0, Math.min(MAX_LEVEL, Number(d[u.id]) || 0));
  }

  level(id) {
    return this.lv[id] || 0;
  }

  price(id) {
    const lv = this.level(id);
    return lv >= MAX_LEVEL ? null : UPGRADE_PRICES[lv];
  }

  // shop: 有 wallet 和 deposit() 的钱包
  buy(id, shop) {
    const p = this.price(id);
    if (p === null || shop.wallet < p) return false;
    shop.deposit(-p);
    this.lv[id]++;
    try {
      localStorage.setItem('dk_upgrades', JSON.stringify(this.lv));
    } catch (e) { /* ignore */ }
    return true;
  }

  get maxed() {
    return UPGRADES.some((u) => this.level(u.id) >= MAX_LEVEL);
  }

  // 游戏里用到的倍率
  get digestMul() {
    return 1 - 0.06 * this.level('digest');
  }
  get startFull() {
    return 20 * this.level('start');
  }
  get formBonus() {
    return 0.5 * this.level('form');
  }
  get burpMul() {
    return 1 + 0.1 * this.level('burp');
  }
}
