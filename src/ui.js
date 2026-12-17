// DOM 界面：只在数值变化时写 DOM，避免手机上的重排开销
const $ = (id) => document.getElementById(id);

const HEART_SVG =
  '<svg viewBox="0 0 26 24"><path d="M13 22S2 15 2 8a5.5 5.5 0 0 1 11-1.5A5.5 5.5 0 0 1 24 8c0 7-11 14-11 14z" fill="#ff4f7b" stroke="#fff" stroke-width="2"/></svg>';

const POWERS = {
  marsh: { name: '气球猫', c: '#ff9fc7' },
  ice: { name: '雪球猫', c: '#6cc6ff' },
  chili: { name: '喷火猫', c: '#ff5a2a' },
  jelly: { name: '弹弹猫', c: '#4fc98a' },
  can: { name: '吸吸猫', c: '#3f9be0' },
  bell: { name: '双倍小鱼干', c: '#ffc93c' },
  box: { name: '纸箱护盾', c: '#c99a62' },
};

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const badge = (a, locked) => `<i class="badge${locked ? ' locked' : ''}" style="--bc:${a.c}">${esc(a.glyph)}</i>`;

export class UI {
  constructor() {
    this.el = {
      hud: $('hud'), hearts: $('hearts'), score: $('score'), dist: $('dist'), fish: $('fish'),
      powers: $('powers'), skill: $('btnSkill'), hint: $('hint'), banner: $('banner'), pops: $('pops'),
      menu: $('menu'), help: $('help'), pause: $('pause'), over: $('over'), flash: $('flash'),
      vignette: $('vignette'), best: $('best'), music: $('btnMusic'), sfx: $('btnSfx'),
      pauseMusic: $('btnPauseMusic'), pauseSfx: $('btnPauseSfx'),
      loading: $('loading'), achToast: $('achToast'), achGrid: $('achGrid'), achSummary: $('achSummary'),
      achCount: $('achCount'), achPanel: $('achPanel'), overAch: $('overAch'), shop: $('shop'), dailyPanel: $('dailyPanel'), boardPanel: $('boardPanel'), codexPanel: $('codexPanel'),
    };
    this.cache = {};
    this.chips = {};
    for (const [k, v] of Object.entries(POWERS)) {
      const d = document.createElement('div');
      d.className = 'chip hidden';
      d.innerHTML = `<span>${v.name}</span><i></i>`;
      d.style.setProperty('--c', v.c);
      this.el.powers.appendChild(d);
      this.chips[k] = d;
    }
    this.bannerTimer = 0;
    this.milkEl = $('milk');
    this.milkPips = [];
    this.achQueue = [];
    this.achBusy = false;
    this.hintKey = '';
  }

  set(key, val, fn) {
    if (this.cache[key] === val) return;
    this.cache[key] = val;
    fn(val);
  }

  show(name, on = true) {
    this.el[name].classList.toggle('hidden', !on);
  }

  hearts(n, max) {
    this.set('hearts', n + '/' + max, () => {
      const prev = this.el.hearts.children.length;
      if (prev !== max) this.el.hearts.innerHTML = HEART_SVG.repeat(max);
      [...this.el.hearts.children].forEach((h, i) => {
        const lost = i >= n;
        if (!lost && h.classList.contains('lost')) {
          h.classList.remove('pop');
          void h.getBoundingClientRect();
          h.classList.add('pop');
        }
        h.classList.toggle('lost', lost);
      });
    });
  }

  stats(score, dist, fish) {
    this.set('score', score, (v) => (this.el.score.textContent = v));
    this.set('dist', dist, (v) => (this.el.dist.textContent = v + ' 米'));
    this.set('fish', fish, (v) => (this.el.fish.textContent = v));
  }

  // 打嗝按钮：饱腹值 ≥ 100 才能用，显示能冲多远
  burpBtn(F, active, per100) {
    const v = Math.round(Math.min(100, F / 5));
    this.set('energy', v, (x) => this.el.skill.style.setProperty('--e', x));
    this.set('ready', F >= 100 && !active, (x) => this.el.skill.classList.toggle('ready', x));
    this.set('active', active, (x) => this.el.skill.classList.toggle('active', x));
    this.set('burpR', F >= 100 ? Math.round((F / 100) * per100) : 0, (m) => ($('burpRange').textContent = m ? `${m} 米` : ''));
  }

  // 饱腹条：5 段，当前档位名，快掉档时闪红
  belly(F, tier, name, warn) {
    if (!this.bellySegs) {
      this.bellyEl = $('belly');
      this.bellySegs = [...this.bellyEl.querySelectorAll('.segs i')];
      this.bellyName = this.bellyEl.querySelector('.tname');
    }
    const q = Math.round(F / 2); // 每 2 点刷新一次 DOM
    this.set('bellyF', q, () => {
      this.bellySegs.forEach((seg, i) => seg.style.setProperty('--p', Math.max(0, Math.min(1, (F - i * 100) / 100)) * 100 + '%'));
    });
    this.set('bellyT', tier, () => {
      this.bellyName.textContent = name;
      this.bellyEl.dataset.tier = tier;
      this.bellyEl.classList.remove('bump');
      void this.bellyEl.offsetWidth;
      this.bellyEl.classList.add('bump');
    });
    this.set('bellyW', warn, (w) => this.bellyEl.classList.toggle('warn', w));
  }

  power(key, frac) {
    const chip = this.chips[key];
    const on = frac > 0;
    this.set('pw' + key, on, (x) => chip.classList.toggle('hidden', !x));
    if (on) this.set('pwv' + key, Math.round(frac * 50), () => chip.style.setProperty('--p', frac * 100 + '%'));
  }

  hint(key, text, sub = '') {
    if (this.hintKey === key) return;
    this.hintKey = key;
    if (!key) {
      this.el.hint.classList.remove('show');
      return;
    }
    this.el.hint.innerHTML = `<span class="arrow ${key}"></span>${text}${sub ? `<small>${sub}</small>` : ''}`;
    this.el.hint.classList.add('show');
  }

  banner(theme) {
    const b = this.el.banner;
    b.querySelector('b').textContent = theme.name;
    b.querySelector('span').textContent = theme.sub;
    b.classList.add('show');
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => b.classList.remove('show'), 2600);
  }

  pop(text, cls = '') {
    // 排队显示，避免多条飘字叠在一起看不清
    const now = performance.now();
    const delay = Math.max(0, (this.nextPop || 0) - now);
    if (delay > 2000) return;
    this.nextPop = now + delay + 650;
    if (delay > 0) setTimeout(() => this.showPop(text, cls), delay);
    else this.showPop(text, cls);
  }

  showPop(text, cls) {
    const d = document.createElement('div');
    d.className = 'pop ' + cls;
    d.textContent = text;
    d.style.left = 40 + Math.random() * 20 + '%';
    this.el.pops.appendChild(d);
    setTimeout(() => d.remove(), 1150);
  }

  flash(color = '#fff', strength = 0.8) {
    const f = this.el.flash;
    f.style.transition = 'none';
    f.style.background = color;
    f.style.opacity = strength;
    void f.offsetWidth;
    f.style.transition = 'opacity .6s';
    f.style.opacity = 0;
  }

  vignette(mode) {
    this.set('vig', mode, (m) => {
      this.el.vignette.className = m || '';
    });
  }

  audio(musicOn, sfxOn) {
    const slash = '<path d="M4 4l16 16" stroke="#3b2a55" stroke-width="2.4" stroke-linecap="round"/>';
    this.el.music.innerHTML =
      '<svg viewBox="0 0 24 24"><path d="M9 17.5V6l10-2v11.5" fill="none" stroke="#3b2a55" stroke-width="2" stroke-linejoin="round"/><ellipse cx="6.5" cy="17.5" rx="2.8" ry="2.2"/><ellipse cx="16.5" cy="15.5" rx="2.8" ry="2.2"/>' +
      (musicOn ? '' : slash) + '</svg>';
    this.el.sfx.innerHTML =
      '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/>' +
      (sfxOn ? '<path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="#3b2a55" stroke-width="2" stroke-linecap="round"/>' : '<path d="M16 9l5 6M21 9l-5 6" stroke="#3b2a55" stroke-width="2" stroke-linecap="round"/>') +
      '</svg>';
    this.el.music.classList.toggle('off', !musicOn);
    this.el.sfx.classList.toggle('off', !sfxOn);
    this.el.music.setAttribute('aria-pressed', musicOn);
    this.el.sfx.setAttribute('aria-pressed', sfxOn);
    this.el.music.setAttribute('aria-label', '背景音乐：' + (musicOn ? '开' : '关'));
    this.el.sfx.setAttribute('aria-label', '音效：' + (sfxOn ? '开' : '关'));
    this.el.pauseMusic.setAttribute('aria-checked', musicOn);
    this.el.pauseSfx.setAttribute('aria-checked', sfxOn);
  }

  /* ---------- 成就 ---------- */
  achievement(a) {
    this.achQueue.push(a);
    if (!this.achBusy) this.nextAch();
  }

  nextAch() {
    const a = this.achQueue.shift();
    const el = this.el.achToast;
    if (!a) {
      this.achBusy = false;
      return;
    }
    this.achBusy = true;
    el.innerHTML = `${badge(a)}<div><small>${esc(a.label || '成就解锁')}</small><b>${esc(a.name)}</b><span>${esc(a.desc)}</span></div>`;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => this.nextAch(), 350);
    }, 2600);
  }

  achCount(n, total) {
    this.el.achCount.textContent = `${n}/${total}`;
  }

  achievementList(list, unlocked) {
    const n = list.filter((a) => unlocked[a.id]).length;
    this.el.achSummary.innerHTML = `已解锁 <b>${n}</b> / ${list.length}<i style="--p:${(n / list.length) * 100}%"></i>`;
    this.el.achGrid.innerHTML = list
      .map((a) => {
        const at = unlocked[a.id];
        const date = at ? new Date(at) : null;
        const when = date ? `${date.getMonth() + 1}月${date.getDate()}日解锁` : '未解锁';
        return `<li class="${at ? '' : 'locked'}">${badge(a, !at)}<div><b>${esc(a.name)}</b><span>${esc(a.desc)}</span><small>${when}</small></div></li>`;
      })
      .join('');
  }

  runAchievements(list) {
    const el = this.el.overAch;
    el.classList.toggle('hidden', !list.length);
    el.innerHTML = list.length ? `<p>本局解锁</p><div>${list.map((a) => `${badge(a)}<em>${esc(a.name)}</em>`).join('')}</div>` : '';
  }

  /* ---------- 牛奶计量条 ---------- */
  milk(n, need, giant) {
    this.set('milk', n + '/' + need + (giant ? 'g' : ''), () => {
      if (this.milkPips.length !== need) {
        this.milkEl.querySelector('.pips').innerHTML = '<i></i>'.repeat(need);
        this.milkPips = [...this.milkEl.querySelectorAll('.pips i')];
      }
      this.milkPips.forEach((p, i) => p.classList.toggle('on', giant || i < n));
      this.milkEl.classList.toggle('giant', giant);
      this.milkEl.classList.toggle('near', !giant && n === need - 1);
      if (n > 0 && !giant) {
        const pip = this.milkPips[n - 1];
        pip.classList.remove('pop');
        void pip.offsetWidth;
        pip.classList.add('pop');
      }
    });
  }

  /* ---------- 皮肤商店 ---------- */
  renderShop(skins, shop, selId) {
    const sel = skins.find((k) => k.id === selId) || skins[0];
    $('wallet').textContent = shop.wallet;
    $('skinName').textContent = sel.name;
    $('skinDesc').textContent = sel.desc;
    $('skinList').innerHTML = skins
      .map((k) => {
        const own = shop.owned.has(k.id);
        const use = shop.equipped === k.id;
        const tag = use ? '<span class="tag use">使用中</span>' : own ? '<span class="tag own">已拥有</span>' : `<span class="tag">${FISH_SVG}${k.price}</span>`;
        return `<button data-ui class="skin-card${k.id === sel.id ? ' sel' : ''}${own ? '' : ' locked'}" data-skin="${k.id}" role="option" aria-selected="${k.id === sel.id}">${skinFace(k)}<span class="nm">${esc(k.name)}</span>${tag}</button>`;
      })
      .join('');
    const btn = $('btnSkinAction');
    btn.classList.remove('off', 'done');
    if (shop.equipped === sel.id) {
      btn.textContent = '使用中';
      btn.classList.add('done');
    } else if (shop.owned.has(sel.id)) {
      btn.textContent = '换上它';
    } else if (shop.wallet >= sel.price) {
      btn.innerHTML = `解锁 ${FISH_SVG}${sel.price}`;
    } else {
      btn.innerHTML = `还差 ${FISH_SVG}${sel.price - shop.wallet}`;
      btn.classList.add('off');
    }
  }

  scrollSkinIntoView(id) {
    const el = document.querySelector(`.skin-card[data-skin="${id}"]`);
    if (el) el.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  wallet(n) {
    $('menuWallet').textContent = n;
  }
}

/* ---------- 里程碑 3：菜谱、Boss、大胃王、图鉴、胃口升级 ---------- */
UI.prototype.recipeHint = function (text, color) {
  const el = $('recipeHint');
  clearTimeout(this.recipeHintTimer);
  if (!text) {
    el.classList.add('hidden');
    return;
  }
  el.textContent = text;
  el.style.setProperty('--rc', color || '#ffb6dc');
  el.classList.remove('hidden');
  this.recipeHintTimer = setTimeout(() => el.classList.add('hidden'), 8000);
};

UI.prototype.recipeBanner = function (r, first) {
  const el = $('recipeBanner');
  el.querySelector('small').textContent = first ? '发现新菜谱！' : '菜谱';
  el.querySelector('b').textContent = r.name;
  el.querySelector('span').textContent = r.desc;
  el.style.setProperty('--rc', r.c);
  el.classList.add('show');
  clearTimeout(this.recipeBannerTimer);
  this.recipeBannerTimer = setTimeout(() => el.classList.remove('show'), first ? 2800 : 1600);
};

// 菜谱形态的倒计时，复用道具条的样式
UI.prototype.recipeChip = function (r, frac) {
  if (!this.recipeChipEl) {
    const d = document.createElement('div');
    d.className = 'chip hidden';
    d.innerHTML = '<span></span><i></i>';
    this.el.powers.prepend(d);
    this.recipeChipEl = d;
  }
  const d = this.recipeChipEl;
  this.set('rchip', r ? r.id : '', (id) => {
    d.classList.toggle('hidden', !id);
    if (r) {
      d.querySelector('span').textContent = r.name;
      d.style.setProperty('--c', r.c);
    }
  });
  if (r) this.set('rchipv', Math.round(frac * 50), () => d.style.setProperty('--p', frac * 100 + '%'));
};

UI.prototype.bossBar = function (name, hp, frac) {
  const el = $('bossBar');
  this.set('bossOn', !!name, (on) => el.classList.toggle('hidden', !on));
  if (!name) return;
  this.set('bossName', name, (n) => (el.querySelector('b').textContent = n));
  this.set('bossHp', hp, (h) => el.querySelectorAll('.hp i').forEach((p, i) => p.classList.toggle('off', i >= h)));
  this.set('bossT', Math.round(frac * 100), (v) => el.querySelector('.time i').style.setProperty('--p', v + '%'));
};

// 大胃王：距离那一栏显示剩余时间和体重
UI.prototype.feastTimer = function (sec, jin) {
  this.set('dist', `${sec}s|${jin}`, () => (this.el.dist.textContent = `剩 ${sec} 秒 · ${jin} 斤`));
};

UI.prototype.renderCodex = function (codex, recipes, foodNames, bossInfo) {
  const foods = Object.entries(foodNames);
  const eatenKinds = foods.filter(([k]) => codex.eaten[k]).length;
  $('codexSub').textContent = `美食 ${eatenKinds}/${foods.length} · 菜谱 ${codex.discovered}/${recipes.length} · Boss ${Object.keys(codex.bosses).length}/3`;
  $('codexFoods').innerHTML = foods
    .map(([k, n]) => `<li class="${codex.eaten[k] ? '' : 'none'}"><b>${codex.eaten[k] || 0}</b>${esc(n)}</li>`)
    .join('');
  $('codexRecipes').innerHTML = recipes
    .map((r) => {
      const got = codex.recipes[r.id];
      const a = { c: r.c, glyph: got ? r.name[0] : '？' };
      return got
        ? `<li>${badge(a)}<div><b>${esc(r.name)} <small>×${got}</small></b><span>${esc(r.desc)}</span></div></li>`
        : `<li class="locked">${badge(a, true)}<div><b>？？？</b><span>提示：${esc(r.riddle)}</span></div></li>`;
    })
    .join('');
  $('codexBosses').innerHTML = Object.entries(bossInfo)
    .map(([k, b]) => {
      const n = codex.bosses[k] || 0;
      const a = { c: '#e8508f', glyph: n ? b.name[0] : '？' };
      return `<li class="${n ? '' : 'locked'}">${badge(a, !n)}<div><b>${n ? esc(b.name) : '？？？'}${n ? ` <small>打败 ${n} 次</small>` : ''}</b><span>${n ? `会${esc(b.attack)}。长成巨猫迎面撞它三次就能打败。` : '在梦境深处等着你'}</span></div></li>`;
    })
    .join('');
};

UI.prototype.renderUpgrades = function (upgrades, defs, shop, maxLevel) {
  $('wallet').textContent = shop.wallet;
  $('upgradeList').innerHTML = defs
    .map((u) => {
      const lv = upgrades.level(u.id);
      const price = upgrades.price(u.id);
      const pips = Array.from({ length: maxLevel }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
      const btn = price === null
        ? '<button data-ui class="claim got" disabled>满级</button>'
        : `<button data-ui class="claim ${shop.wallet >= price ? 'ready' : ''}" data-up="${u.id}">${FISH_SVG}${price}</button>`;
      return `<li>${badge({ c: u.c, glyph: u.icon })}<div><b>${esc(u.name)}</b><span>${esc(u.desc)}${lv ? ` · 现在 ${esc(u.effect(lv))}` : ''}</span><span class="pips">${pips}</span></div>${btn}</li>`;
    })
    .join('');
};

const CHEST_SVG = '<svg viewBox="0 0 48 44" aria-hidden="true"><rect x="4" y="18" width="40" height="22" rx="4" fill="#c97a3a"/><path d="M4 20q0-14 20-14t20 14z" fill="#e0954d"/><rect x="4" y="18" width="40" height="5" fill="#ffcf3a"/><rect x="20" y="16" width="8" height="12" rx="2" fill="#ffcf3a"/><circle cx="24" cy="23" r="2" fill="#b9771b"/></svg>';
const CHEST_OPEN_SVG = '<svg viewBox="0 0 48 44" aria-hidden="true"><rect x="4" y="20" width="40" height="20" rx="4" fill="#c97a3a"/><path d="M6 16l4-12h28l4 12z" fill="#e0954d"/><ellipse cx="24" cy="20" rx="18" ry="4" fill="#ffe27a"/><circle cx="16" cy="18" r="3" fill="#ffc93c"/><circle cx="30" cy="17" r="3" fill="#ffc93c"/><rect x="4" y="20" width="40" height="5" fill="#ffcf3a"/></svg>';
const TIER = ['简单', '普通', '困难'];

UI.prototype.renderDaily = function (quests, opts) {
  $('dailySub').textContent = `${opts.refresh}后刷新` + (opts.streak > 0 ? ` · 已连续完成 ${opts.streak} 天` : '');
  $('dailyList').innerHTML = quests
    .map((q) => {
      const btn = q.claimed
        ? '<button data-ui class="claim got" disabled>已领取</button>'
        : q.done
          ? `<button data-ui class="claim ready" data-claim="${q.i}">领取</button>`
          : '<button data-ui class="claim" disabled>进行中</button>';
      return `<li><span class="lv t${q.tier}">${TIER[q.tier]}</span><div class="q"><b>${esc(q.text)}</b><small>${FISH_SVG}+${q.reward}</small><span class="bar"><i style="--p:${(q.value / q.target) * 100}%"></i></span><span class="num">${q.value} / ${q.target}</span></div>${btn}</li>`;
    })
    .join('');
  const c = $('dailyChest');
  const all = quests.every((q) => q.claimed);
  if (opts.chestOpened) c.innerHTML = `${CHEST_OPEN_SVG}<div><b>今日宝箱已打开</b>明天再来领新的任务吧</div>`;
  else if (all) c.innerHTML = `${CHEST_SVG}<div><b>宝箱可以打开啦！</b>三个任务全部完成</div><button data-ui class="claim ready" data-chest="1">+${opts.chestReward}</button>`;
  else c.innerHTML = `${CHEST_SVG}<div><b>每日宝箱 +${opts.chestReward}</b>领完三个任务的奖励就能打开</div>`;
};

UI.prototype.dailyDot = function (on) {
  $('dailyDot').classList.toggle('hidden', !on);
};

// 排行榜列表。entries: [{nick, score, dist, skin, at, me}]
UI.prototype.renderBoard = function (entries, skinOf, emptyText) {
  const el = $('boardList');
  if (!entries || !entries.length) {
    el.innerHTML = `<li class="empty">${esc(emptyText)}</li>`;
    return;
  }
  el.innerHTML = entries
    .map((r, i) => {
      const d = r.at ? new Date(r.at) : null;
      const when = d ? `${d.getMonth() + 1}月${d.getDate()}日` : '';
      const dist = Number(r.dist) || 0;
      const info = r.jin !== undefined ? `${Number(r.jin) || 0} 斤 · 吃了 ${Number(r.eaten) || 0} 个` : `${dist} 米`;
      return `<li class="${r.me ? 'me' : ''}"><span class="rk">${i + 1}</span>${skinFace(skinOf(r.skin))}<span class="who"><b>${esc(r.nick || '小猫')}</b><small>${info} · ${when}</small></span><span class="sc">${Number(r.score) || 0}</span></li>`;
    })
    .join('');
};

UI.prototype.boardNote = function (t) {
  $('boardNote').textContent = t;
};

const FISH_SVG = '<svg viewBox="0 0 44 26" aria-hidden="true"><path d="M3 13C4 5 14 2 24 6c3 1.5 5 3.5 7 5l9-7q2 4-3 9 5 5 3 9l-9-7c-2 1.5-4 3.5-7 5-10 4-20 1-21-7z" fill="#ffc93c" stroke="#c2571a" stroke-width="1.6" stroke-linejoin="round"/><circle cx="10" cy="11" r="2.7" fill="#fff"/></svg>';

// 用 SVG 画一个皮肤的猫脸小头像
function skinFace(k) {
  const muzzle = k.muzzle || k.fur;
  const inner = k.earInner || '#ff9fc4';
  const acc = k.acc || [];
  const pat = k.patterns || [];
  let extra = '';
  if (pat.includes('tabby')) extra += `<path d="M27 15l2 7M32 13v8M37 15l-2 7" stroke="${k.stripe}" stroke-width="2.4" stroke-linecap="round"/>`;
  if (pat.includes('stars')) extra += '<circle cx="18" cy="28" r="1.2" fill="#fff"/><circle cx="46" cy="24" r="1" fill="#fff"/><circle cx="40" cy="46" r="1.1" fill="#fff"/>';
  if (acc.includes('crown')) extra += '<path d="M22 12l3-9 4 6 3-7 3 7 4-6 3 9z" fill="#ffcf3a" stroke="#b9771b" stroke-width="1.2" stroke-linejoin="round"/>';
  if (acc.includes('wizard')) extra += '<path d="M20 16l16-15 8 15z" fill="#6b4bd6"/><rect x="16" y="14" width="32" height="4" rx="2" fill="#6b4bd6"/><circle cx="37" cy="3" r="2.4" fill="#ffe27a"/>';
  if (acc.includes('flowers')) extra += [16, 24, 32, 40, 48].map((x, i) => `<circle cx="${x}" cy="${15 - Math.abs(i - 2) * -1}" r="3" fill="${i % 2 ? '#fff' : '#ff9fc7'}"/><circle cx="${x}" cy="${15 - Math.abs(i - 2) * -1}" r="1.2" fill="#ffd24a"/>`).join('');
  if (acc.includes('bow')) extra += `<path d="M44 14l7-4v8zM44 14l-7-4v8z" fill="${k.bow || '#ff7fb6'}"/><circle cx="44" cy="14" r="2" fill="#ff4f8b"/>`;
  if (acc.includes('moon')) extra += '<path d="M16 12a6 6 0 1 0 6 8 5 5 0 1 1-6-8z" fill="#ffe27a"/>';
  if (acc.includes('bowtie')) extra += '<path d="M32 56l-7-4v8zM32 56l7-4v8z" fill="#e8435a"/>';
  if (acc.includes('scarf')) extra += `<rect x="16" y="52" width="32" height="6" rx="3" fill="${k.scarf}"/>`;
  return `<svg class="face" viewBox="0 0 64 62" aria-hidden="true">
    <path d="M11 27L13 6l14 12q5-2 10 0L51 6l2 21q6 9 1 18-7 12-22 12T10 45q-5-9 1-18z" fill="${k.fur}" stroke="${k.outline}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M15 13l9 7-8 3z M49 13l-9 7 8 3z" fill="${inner}"/>
    ${pat.includes('tux') ? `<path d="M24 44q8-9 16 0q-2 9-8 9t-8-9z" fill="${muzzle}"/>` : `<ellipse cx="28.5" cy="42" rx="4.5" ry="3.6" fill="${muzzle}"/><ellipse cx="35.5" cy="42" rx="4.5" ry="3.6" fill="${muzzle}"/>`}
    <ellipse cx="23" cy="33" rx="5" ry="5.8" fill="${k.eye}"/><ellipse cx="41" cy="33" rx="5" ry="5.8" fill="${k.eye}"/>
    <ellipse cx="23" cy="33.5" rx="1.8" ry="4" fill="#141018"/><ellipse cx="41" cy="33.5" rx="1.8" ry="4" fill="#141018"/>
    <circle cx="21.5" cy="31" r="1.5" fill="#fff"/><circle cx="39.5" cy="31" r="1.5" fill="#fff"/>
    <ellipse cx="32" cy="39.5" rx="2.2" ry="1.5" fill="${k.nose || '#ff8fb5'}"/>
    ${extra}
  </svg>`;
}
