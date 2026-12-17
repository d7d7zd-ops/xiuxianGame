// 真机试玩面板：在网址后面加 #tune（或 ?tune）打开。
// 显示帧率 / 绘制调用，可以现场调关键数值、一键跳到想测的场景，最后"复制参数"发回来。
// 调过的数值存在本机 dk_tune 里，刷新后还在；"恢复默认"清掉。

const KEY = 'dk_tune';

// [键, 名称, 最小, 最大, 步长]
const PARAMS = [
  ['startSpeed', '起始速度', 6, 16, 0.5],
  ['maxSpeed', '最高速度', 12, 26, 0.5],
  ['accel', '加速度（每秒）', 0, 0.15, 0.005],
  ['digestMul', '消化倍率', 0.3, 2, 0.05],
  ['intakeMul', '吸收倍率', 0.3, 2, 0.05],
  ['snack', '点心饱腹值', 2, 20, 1],
  ['milk', '牛奶饱腹值', 10, 80, 5],
  ['formTime', '形态时长（秒）', 3, 12, 0.5],
  ['jumpScale', '跳跃高度倍率', 0.7, 1.4, 0.05],
  ['laneScale', '换道速度倍率', 0.6, 1.6, 0.05],
];

export function tuneEnabled() {
  return /(^|[#&?])tune\b/.test(location.hash) || new URLSearchParams(location.search).has('tune');
}

export function loadTune() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch (e) {
    return {};
  }
}

/**
 * api: { get(key), set(key, value), defaults: {key: value}, stats(): {fps, calls, px, tier, F, speed, dist},
 *        actions: [[label, fn], ...] }
 */
export function mountTune(api) {
  const saved = loadTune();
  for (const [k] of PARAMS) if (saved[k] !== undefined) api.set(k, saved[k]);

  const btn = document.createElement('button');
  btn.textContent = '调';
  btn.setAttribute('data-ui', '');
  btn.setAttribute('aria-label', '试玩面板');
  btn.style.cssText = 'position:absolute;left:calc(env(safe-area-inset-left,0px) + 10px);bottom:calc(env(safe-area-inset-bottom,0px) + 120px);z-index:50;width:44px;height:44px;border-radius:50%;border:0;background:#3b2a55;color:#fff;font-size:18px;font-weight:700;opacity:.85;pointer-events:auto';
  const stat = document.createElement('div');
  stat.style.cssText = 'position:absolute;left:calc(env(safe-area-inset-left,0px) + 10px);bottom:calc(env(safe-area-inset-bottom,0px) + 170px);z-index:50;font:12px/1.4 ui-monospace,monospace;color:#fff;background:rgba(43,24,74,.75);padding:4px 8px;border-radius:8px;pointer-events:none;white-space:pre';
  const panel = document.createElement('div');
  panel.setAttribute('data-ui', '');
  panel.setAttribute('data-scroll', '');
  panel.style.cssText = 'position:absolute;left:8px;right:8px;top:calc(env(safe-area-inset-top,0px) + 60px);bottom:calc(env(safe-area-inset-bottom,0px) + 60px);z-index:60;overflow-y:auto;background:rgba(255,247,239,.97);border-radius:20px;padding:14px;display:none;font:14px/1.4 system-ui,sans-serif;color:#3b2a55;pointer-events:auto;touch-action:pan-y;box-shadow:0 10px 30px rgba(43,24,74,.35)';
  document.getElementById('app').append(btn, stat, panel);

  const fmt = (v, step) => (step < 1 ? Number(v).toFixed(step < 0.01 ? 3 : 2) : String(v));
  const rows = PARAMS.map(([k, name, min, max, step]) => {
    const v = api.get(k);
    return `<label style="display:block;margin:8px 0"><span style="display:flex;justify-content:space-between"><b>${name}</b><span id="tv-${k}">${fmt(v, step)}</span></span>
      <input type="range" min="${min}" max="${max}" step="${step}" value="${v}" data-k="${k}" style="width:100%;height:32px"></label>`;
  }).join('');
  const acts = api.actions.map(([label], i) => `<button data-act="${i}" style="min-height:44px;padding:0 12px;border-radius:12px;border:0;background:#ffe0ef;font-weight:700;color:#3b2a55">${label}</button>`).join('');
  panel.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:18px">真机试玩面板</b>
      <button id="tuneClose" style="min-width:44px;min-height:44px;border:0;border-radius:12px;background:#3b2a55;color:#fff;font-weight:700">关</button></div>
    <p style="margin:4px 0 8px;font-size:12px;opacity:.7">拖动滑条马上生效（速度类在下一局开始时生效）。调好后点"复制参数"发给开发者。</p>
    <div style="display:flex;flex-wrap:wrap;gap:6px">${acts}</div>
    ${rows}
    <div style="display:flex;gap:8px;margin-top:10px">
      <button id="tuneCopy" style="flex:1;min-height:44px;border:0;border-radius:12px;background:#e8508f;color:#fff;font-weight:700">复制参数</button>
      <button id="tuneReset" style="flex:1;min-height:44px;border:0;border-radius:12px;background:#eee6f5;color:#3b2a55;font-weight:700">恢复默认</button>
    </div>
    <textarea id="tuneOut" readonly style="width:100%;margin-top:8px;min-height:90px;font:12px ui-monospace,monospace;border-radius:10px;border:1px solid #eadff4;padding:6px;display:none"></textarea>`;

  const save = () => {
    const o = {};
    for (const [k] of PARAMS) o[k] = api.get(k);
    try {
      localStorage.setItem(KEY, JSON.stringify(o));
    } catch (e) { /* ignore */ }
    return o;
  };
  panel.addEventListener('input', (e) => {
    const k = e.target.dataset.k;
    if (!k) return;
    const p = PARAMS.find((x) => x[0] === k);
    api.set(k, Number(e.target.value));
    document.getElementById('tv-' + k).textContent = fmt(api.get(k), p[4]);
    save();
  });
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b) {
      api.actions[Number(b.dataset.act)][1]();
      panel.style.display = 'none';
    }
  });
  btn.addEventListener('click', () => {
    panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
  });
  panel.querySelector('#tuneClose').addEventListener('click', () => (panel.style.display = 'none'));
  panel.querySelector('#tuneReset').addEventListener('click', () => {
    for (const [k] of PARAMS) api.set(k, api.defaults[k]);
    try {
      localStorage.removeItem(KEY);
    } catch (e) { /* ignore */ }
    panel.querySelectorAll('input[type=range]').forEach((r) => {
      r.value = api.get(r.dataset.k);
      const p = PARAMS.find((x) => x[0] === r.dataset.k);
      document.getElementById('tv-' + r.dataset.k).textContent = fmt(r.value, p[4]);
    });
  });
  panel.querySelector('#tuneCopy').addEventListener('click', () => {
    const s = api.stats();
    const text = JSON.stringify({ params: save(), device: { ua: navigator.userAgent.replace(/\s+/g, ' ').slice(0, 160), screen: `${innerWidth}x${innerHeight}@${devicePixelRatio}`, fps: s.fps, calls: s.calls, pixelRatio: s.px } });
    const out = panel.querySelector('#tuneOut');
    out.style.display = 'block';
    out.value = text;
    out.select();
    const done = () => (panel.querySelector('#tuneCopy').textContent = '已复制 ✓');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => (panel.querySelector('#tuneCopy').textContent = '请手动复制下面的文字'));
    else panel.querySelector('#tuneCopy').textContent = '请手动复制下面的文字';
  });

  // 帧率读数：每 0.5 秒刷新一次
  let frames = 0;
  let acc = 0;
  let last = performance.now();
  let fps = 0;
  api.onFrame = () => {
    const now = performance.now();
    acc += now - last;
    last = now;
    frames++;
    if (acc >= 500) {
      fps = Math.round((frames * 1000) / acc);
      frames = 0;
      acc = 0;
      const s = api.stats();
      s.fps = fps;
      stat.textContent = `${fps} fps · ${s.calls} 绘制 · 像素比 ${s.px}\n${s.tier} · 饱腹 ${s.F} · 速度 ${s.speed} · ${s.dist} 米`;
    }
  };
  const origStats = api.stats;
  api.stats = () => ({ ...origStats(), fps });
  return api;
}
