// DOM 界面：只在数值变化时写 DOM，避免手机上的重排开销
const $ = (id) => document.getElementById(id);

const HEART_SVG =
  '<svg viewBox="0 0 26 24"><path d="M13 22S2 15 2 8a5.5 5.5 0 0 1 11-1.5A5.5 5.5 0 0 1 24 8c0 7-11 14-11 14z" fill="#ff4f7b" stroke="#fff" stroke-width="2"/></svg>';

const POWERS = {
  bubble: { name: '梦境泡泡', c: '#6cc6ff' },
  yarn: { name: '毛线磁铁', c: '#ff7fb6' },
  shadow: { name: '影遁中', c: '#8f5bff' },
  bell: { name: '双倍小鱼干', c: '#ffc93c' },
  catnip: { name: '猫薄荷冲刺', c: '#5cc95a' },
  wings: { name: '天使翅膀', c: '#8fd6ff' },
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
      achCount: $('achCount'), achPanel: $('achPanel'), overAch: $('overAch'),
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

  energy(e, active) {
    const v = Math.round(e);
    this.set('energy', v, (x) => this.el.skill.style.setProperty('--e', x));
    this.set('ready', e >= 100 && !active, (x) => this.el.skill.classList.toggle('ready', x));
    this.set('active', active, (x) => this.el.skill.classList.toggle('active', x));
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
    el.innerHTML = `${badge(a)}<div><small>成就解锁</small><b>${esc(a.name)}</b><span>${esc(a.desc)}</span></div>`;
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
}
