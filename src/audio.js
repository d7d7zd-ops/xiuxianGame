// 全部音效与音乐盒背景音乐都由 WebAudio 实时合成，无需音频文件
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const MUSIC_VOL = 0.32;

function load(k, d) {
  try {
    const v = localStorage.getItem(k);
    return v === null ? d : v;
  } catch (e) {
    return d;
  }
}
function save(k, v) {
  try {
    localStorage.setItem(k, v);
  } catch (e) { /* 无痕模式可能不可用 */ }
}

export class Sound {
  constructor() {
    this.ctx = null;
    // 音效、背景音乐分开开关，并记住玩家的选择
    this.sfxOn = load('dk_sfx', load('dk_muted', '0') === '1' ? '0' : '1') === '1';
    this.musicOn = load('dk_music', '1') === '1';
    this.music = { on: false, step: 0, next: 0, theme: null };
  }

  get muted() {
    return !this.sfxOn && !this.musicOn;
  }

  // 必须在用户点击中调用（iOS 限制）
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.75;
      this.master.connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.sfxOn ? 1 : 0;
      this.sfxBus.connect(this.master);
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.musicOn ? MUSIC_VOL : 0;
      this.musicBus.connect(this.master);
      this.timer = setInterval(() => this.schedule(), 40);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
  }
  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setSfx(on) {
    this.sfxOn = on;
    save('dk_sfx', on ? '1' : '0');
    if (this.sfxBus) this.sfxBus.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.03);
  }

  setMusic(on) {
    this.musicOn = on;
    save('dk_music', on ? '1' : '0');
    if (!this.musicBus) return;
    // 淡入淡出，避免咔哒声；重新打开时从下一拍接上
    this.musicBus.gain.setTargetAtTime(on ? MUSIC_VOL : 0, this.ctx.currentTime, 0.15);
    if (on) this.music.next = Math.max(this.music.next, this.ctx.currentTime + 0.05);
  }

  tone(freq, dur = 0.15, { type = 'sine', vol = 0.3, slide = 0, delay = 0, bus } = {}) {
    if (!this.ctx) return;
    const target = bus || this.sfxBus;
    if (target === this.sfxBus && !this.sfxOn) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(target);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noise(dur = 0.2, vol = 0.2, freq = 1200, { bus, delay = 0, type = 'bandpass' } = {}) {
    if (!this.ctx) return;
    const target = bus || this.sfxBus;
    if (target === this.sfxBus && !this.sfxOn) return;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(f);
    f.connect(g);
    g.connect(target);
    src.start(this.ctx.currentTime + delay);
  }

  midi(n) {
    return 440 * Math.pow(2, (n - 69) / 12);
  }

  fish(combo) {
    const n = 84 + PENTA[Math.min(combo, PENTA.length - 1) % PENTA.length];
    this.tone(this.midi(n), 0.12, { type: 'triangle', vol: 0.18 });
    this.tone(this.midi(n + 12), 0.08, { type: 'sine', vol: 0.06, delay: 0.02 });
  }
  jump() { this.tone(420, 0.18, { type: 'sine', vol: 0.18, slide: 2.2 }); }
  slide() { this.noise(0.22, 0.25, 900); }
  lane() { this.tone(660, 0.07, { type: 'sine', vol: 0.07, slide: 1.3 }); }
  bump() { this.tone(200, 0.12, { type: 'triangle', vol: 0.2, slide: 0.7 }); }
  hit() {
    this.tone(180, 0.35, { type: 'square', vol: 0.12, slide: 0.4 });
    this.noise(0.25, 0.35, 400);
    // 委屈的"喵~"
    this.tone(820, 0.32, { type: 'sine', vol: 0.12, slide: 0.65, delay: 0.12 });
  }
  meow() {
    this.tone(700, 0.12, { type: 'sine', vol: 0.12, slide: 1.25 });
    this.tone(880, 0.3, { type: 'sine', vol: 0.12, slide: 0.7, delay: 0.1 });
  }
  power() {
    [0, 4, 7, 12, 16].forEach((s, i) => this.tone(this.midi(76 + s), 0.25, { type: 'triangle', vol: 0.14, delay: i * 0.06 }));
  }
  shadow() {
    this.tone(220, 0.6, { type: 'sawtooth', vol: 0.06, slide: 3 });
    [0, 3, 7, 10].forEach((s, i) => this.tone(this.midi(64 + s), 0.4, { type: 'sine', vol: 0.12, delay: i * 0.05 }));
  }
  portal() {
    [0, 7, 12, 16, 19, 24].forEach((s, i) => this.tone(this.midi(72 + s), 0.5, { type: 'sine', vol: 0.12, delay: i * 0.07 }));
  }
  heart() {
    this.tone(this.midi(79), 0.15, { type: 'triangle', vol: 0.15 });
    this.tone(this.midi(84), 0.3, { type: 'triangle', vol: 0.15, delay: 0.1 });
  }
  gameOver() {
    [12, 7, 4, 0].forEach((s, i) => this.tone(this.midi(67 + s), 0.4, { type: 'triangle', vol: 0.14, delay: i * 0.16 }));
  }
  achieve() {
    [0, 4, 7, 12].forEach((n, i) => this.tone(this.midi(79 + n), 0.35, { type: 'triangle', vol: 0.13, delay: 0.25 + i * 0.08 }));
    this.tone(this.midi(103), 0.6, { type: 'sine', vol: 0.06, delay: 0.6 });
  }
  // 吃一口：短促的"嗷呜"，连吃时音阶往上走，连成一段旋律
  bite(combo = 0, kind = 'snack') {
    if (kind === 'milk') return this.milk(Math.min(combo, 5));
    if (kind === 'cake') {
      [0, 4, 7, 12, 16].forEach((n, i) => this.tone(this.midi(79 + n), 0.22, { type: 'triangle', vol: 0.13, delay: i * 0.05 }));
      return;
    }
    const n = 72 + PENTA[combo % PENTA.length];
    this.noise(0.045, 0.12, 2400);
    this.tone(this.midi(n), 0.13, { type: 'triangle', vol: 0.15, slide: 1.06 });
    this.tone(this.midi(n + 12), 0.08, { type: 'sine', vol: 0.05, delay: 0.02 });
  }
  // 升档：和弦 + 上扬，越大越低沉有力
  tierUp(t) {
    const base = [0, 72, 67, 60, 55][t];
    [0, 4, 7, 12].forEach((n, i) => this.tone(this.midi(base + n), 0.4, { type: 'triangle', vol: 0.14, delay: i * 0.045 }));
    this.tone(this.midi(base - 12), 0.5, { type: 'sine', vol: 0.22, slide: 1.5 });
    if (t >= 3) {
      this.tone(150, 0.6, { type: 'sawtooth', vol: 0.08, slide: 0.6, delay: 0.05 });
      this.noise(0.4, 0.2, 300);
    }
  }
  // 消化掉一档：泄气声
  deflate() {
    this.tone(520, 0.35, { type: 'sine', vol: 0.12, slide: 0.45 });
    this.noise(0.25, 0.08, 900);
  }
  // 打嗝
  burp() {
    this.tone(130, 0.45, { type: 'sawtooth', vol: 0.12, slide: 0.55 });
    this.tone(95, 0.4, { type: 'square', vol: 0.05, slide: 0.7, delay: 0.04 });
    this.noise(0.35, 0.25, 260);
    [12, 7, 4, 0].forEach((n, i) => this.tone(this.midi(76 + n), 0.18, { type: 'triangle', vol: 0.07, delay: 0.35 + i * 0.05 }));
  }
  smash(tier = 0) {
    if (tier >= 2) this.tone(70 + 30 / tier, 0.25, { type: 'sine', vol: 0.18 + tier * 0.04, slide: 0.5 });
    this.noise(0.18, 0.35, 700);
    this.tone(300, 0.2, { type: 'square', vol: 0.06, slide: 2.5 });
    this.tone(this.midi(88), 0.15, { type: 'triangle', vol: 0.1, delay: 0.05 });
  }
  // 喝牛奶：一瓶比一瓶高的"咕嘟"
  milk(n) {
    const f = this.midi(72 + [0, 2, 4, 7, 9, 12][Math.min(n, 5)]);
    this.tone(f * 0.5, 0.12, { type: 'sine', vol: 0.18, slide: 2 });
    this.tone(f, 0.18, { type: 'triangle', vol: 0.12, delay: 0.06 });
  }
  // 变身：低沉的大猫吼 + 上行琶音
  roar() {
    this.tone(160, 0.7, { type: 'sawtooth', vol: 0.1, slide: 0.55 });
    this.tone(330, 0.5, { type: 'sine', vol: 0.16, slide: 1.5, delay: 0.05 });
    this.tone(260, 0.6, { type: 'sine', vol: 0.14, slide: 0.6, delay: 0.3 });
    this.noise(0.5, 0.25, 300);
    [0, 4, 7, 12, 16, 19].forEach((n, i) => this.tone(this.midi(67 + n), 0.3, { type: 'triangle', vol: 0.1, delay: 0.35 + i * 0.05 }));
  }
  shrink() {
    this.tone(500, 0.3, { type: 'sine', vol: 0.14, slide: 2.2 });
    this.tone(this.midi(88), 0.2, { type: 'triangle', vol: 0.08, delay: 0.2 });
  }
  // 大猫的脚步声
  stomp(tier = 3) {
    this.tone(tier >= 4 ? 60 : 90, 0.22, { type: 'sine', vol: tier >= 4 ? 0.38 : 0.26, slide: 0.5 });
    this.noise(0.12, tier >= 4 ? 0.22 : 0.14, 220);
  }
  // 吃到形态美食：每种形态一个小动机
  form(type) {
    const motifs = {
      marsh: [0, 7, 12, 16],
      ice: [12, 7, 4, 12],
      chili: [0, 3, 7, 10],
      jelly: [0, 12, 0, 12],
      can: [7, 4, 0, -5],
    };
    (motifs[type] || [0, 4, 7]).forEach((n, i) => this.tone(this.midi(74 + n), 0.2, { type: type === 'chili' ? 'square' : 'triangle', vol: type === 'chili' ? 0.06 : 0.13, delay: i * 0.06 }));
    if (type === 'chili') this.noise(0.4, 0.2, 500);
    if (type === 'ice') this.tone(1800, 0.3, { type: 'sine', vol: 0.05, slide: 0.6, delay: 0.1 });
  }
  // 果冻落地：啵嘤
  boing() {
    this.tone(180, 0.35, { type: 'sine', vol: 0.25, slide: 2.8 });
    this.tone(90, 0.2, { type: 'sine', vol: 0.2, slide: 0.5 });
  }
  // 菜谱：第一次发现时更隆重
  recipe(first) {
    const notes = first ? [0, 4, 7, 12, 16, 19, 24] : [0, 7, 12, 16];
    notes.forEach((n, i) => this.tone(this.midi(72 + n), 0.3, { type: 'triangle', vol: 0.14, delay: i * 0.06 }));
    this.tone(this.midi(48), 0.8, { type: 'sine', vol: 0.18, slide: 1.5 });
  }
  bossAppear() {
    [0, -1, -5, -7].forEach((n, i) => this.tone(this.midi(55 + n), 0.4, { type: 'sawtooth', vol: 0.07, delay: i * 0.18 }));
    this.tone(70, 1.0, { type: 'sine', vol: 0.3, slide: 0.6 });
    this.noise(0.8, 0.2, 200);
  }
  bossWarn() {
    this.tone(880, 0.12, { type: 'square', vol: 0.06 });
    this.tone(880, 0.12, { type: 'square', vol: 0.06, delay: 0.18 });
  }
  bossHit() {
    this.tone(60, 0.5, { type: 'sine', vol: 0.4, slide: 0.5 });
    this.noise(0.4, 0.35, 500);
    [12, 16, 19].forEach((n, i) => this.tone(this.midi(76 + n), 0.2, { type: 'triangle', vol: 0.1, delay: 0.1 + i * 0.05 }));
  }
  bossDefeat() {
    this.noise(0.8, 0.4, 400);
    [0, 4, 7, 12, 7, 12, 16, 19, 24].forEach((n, i) => this.tone(this.midi(67 + n), 0.3, { type: 'triangle', vol: 0.13, delay: 0.2 + i * 0.09 }));
  }
  click() { this.tone(880, 0.06, { type: 'sine', vol: 0.1 }); }

  /* ---------- 音乐盒背景音乐 ---------- */
  startMusic(theme) {
    this.music.theme = theme;
    if (!this.music.on && this.ctx) {
      this.music.on = true;
      this.music.next = this.ctx.currentTime + 0.1;
      this.music.t0 = this.music.next;
      this.music.step = 0;
    }
  }

  // 体型对应的乐器层：在下一小节切换
  setLayer(n) {
    this.layerTarget = n;
  }

  // 当前是第几拍（带小数），大体型的脚步按这个对齐。没有音乐时按游戏时间算
  beatPos(gameT) {
    if (this.ctx && this.music.on && this.music.t0 !== undefined) {
      return Math.max(0, (this.ctx.currentTime - this.music.t0) / (60 / 112));
    }
    return gameT / (60 / 112);
  }
  setTheme(theme) { this.music.theme = theme; }
  stopMusic() { this.music.on = false; }

  schedule() {
    if (!this.ctx || !this.music.on || !this.music.theme) return;
    if (!this.musicOn) {
      // 关掉音乐时不排音符，只让节拍时钟往前走
      this.music.next = Math.max(this.music.next, this.ctx.currentTime);
      return;
    }
    const th = this.music.theme;
    const stepDur = 60 / 112 / 2; // 八分音符
    while (this.music.next < this.ctx.currentTime + 0.15) {
      const st = this.music.step;
      const delay = Math.max(0, this.music.next - this.ctx.currentTime);
      if (st % 8 === 0) this.layer = this.layerTarget || 0; // 只在小节线上加减乐器
      const L = this.layer || 0;
      const mb = this.musicBus;
      const bar = Math.floor(st / 8) % 4;
      const chords = [0, 5, 3, 4]; // I - vi - IV - V（在音阶里的级数）
      const sc = th.scale;
      const deg = chords[bar];
      // 低音
      if (st % 4 === 0) {
        this.tone(this.midi(th.root - 24 + sc[deg % sc.length]), 0.6, { type: 'triangle', vol: 0.16, delay, bus: this.musicBus });
      }
      // 音乐盒旋律：琶音 + 偶尔的变奏
      const pattern = [0, 2, 4, 2, 5, 4, 2, 1];
      let idx = deg + pattern[st % 8];
      if ((st * 7) % 13 === 0) idx += 1;
      const note = th.root + (sc[idx % sc.length] + 12 * Math.floor(idx / sc.length));
      this.tone(this.midi(note), 0.5, { type: 'sine', vol: 0.1, delay, bus: this.musicBus });
      this.tone(this.midi(note + 12), 0.25, { type: 'triangle', vol: L >= 3 ? 0.06 : 0.025, delay, bus: mb });
      // 圆猫：轻柔的底鼓（1、3 拍）
      if (L >= 1 && st % 4 === 0) this.tone(140, 0.22, { type: 'sine', vol: 0.32, slide: 0.32, delay, bus: mb });
      // 大猫：贝斯
      if (L >= 2 && [0, 3, 4, 6].includes(st % 8)) {
        this.tone(this.midi(th.root - 24 + sc[(deg + (st % 8 === 6 ? 4 : 0)) % sc.length]), 0.22, { type: 'sawtooth', vol: 0.05, delay, bus: mb });
      }
      // 巨猫：完整鼓组（2、4 拍军鼓 + 八分踩镲）
      if (L >= 3) {
        if (st % 4 === 2) this.noise(0.14, 0.22, 1800, { bus: mb, delay });
        this.noise(0.035, 0.08, 7000, { bus: mb, delay, type: 'highpass' });
      }
      // 怪兽猫：十六分踩镲 + 和声铺底
      if (L >= 4) {
        this.noise(0.03, 0.06, 8000, { bus: mb, delay: delay + stepDur / 2, type: 'highpass' });
        if (st % 8 === 0) {
          for (const k of [0, 2, 4]) this.tone(this.midi(th.root - 12 + sc[(deg + k) % sc.length]), 2.0, { type: 'sine', vol: 0.05, delay, bus: mb });
        }
      }
      this.music.next += stepDur;
      this.music.step++;
    }
  }
}
