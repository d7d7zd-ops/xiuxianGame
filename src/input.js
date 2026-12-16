// 手机手势：滑动（上跳/下滑/左右换道）、双击（影遁）；电脑键盘也能玩
export class Input {
  constructor(el, handlers) {
    this.h = handlers;
    this.touch = null;
    this.lastTap = 0;
    this.enabled = true;

    const threshold = () => Math.max(18, Math.min(window.innerWidth, window.innerHeight) * 0.05);

    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled || e.target.closest('[data-ui]')) return;
      this.touch = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), fired: false, max: 0 };
    });

    el.addEventListener('pointermove', (e) => {
      const tc = this.touch;
      if (!tc || tc.id !== e.pointerId || tc.fired) return;
      const dx = e.clientX - tc.x;
      const dy = e.clientY - tc.y;
      const dist = Math.hypot(dx, dy);
      tc.max = Math.max(tc.max, dist);
      // 手指一划过阈值就立刻响应，不用等抬手——跑酷里反应速度很重要
      if (dist > threshold()) {
        tc.fired = true;
        if (Math.abs(dx) > Math.abs(dy)) this.h.swipe(dx > 0 ? 'right' : 'left');
        else this.h.swipe(dy > 0 ? 'down' : 'up');
      }
    });

    const end = (e) => {
      const tc = this.touch;
      if (!tc || tc.id !== e.pointerId) return;
      this.touch = null;
      if (tc.fired || e.type === 'pointercancel') return;
      const dt = performance.now() - tc.t;
      if (dt < 300 && tc.max < 14) {
        const now = performance.now();
        if (now - this.lastTap < 320) {
          this.lastTap = 0;
          this.h.doubleTap && this.h.doubleTap();
        } else {
          this.lastTap = now;
          this.h.tap && this.h.tap();
        }
      }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);

    // 阻止 iOS 橡皮筋滚动、双指缩放、长按菜单
    const stop = (e) => {
      if (e.target.closest && e.target.closest('[data-scroll]')) return;
      e.preventDefault();
    };
    document.addEventListener('touchmove', stop, { passive: false });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      // 在输入框里打字时不要触发快捷键
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable)) return;
      const k = e.key.toLowerCase();
      const map = {
        arrowleft: 'left', a: 'left',
        arrowright: 'right', d: 'right',
        arrowup: 'up', w: 'up', ' ': 'up',
        arrowdown: 'down', s: 'down',
      };
      if (map[k]) {
        e.preventDefault();
        this.h.swipe(map[k]);
      } else if (k === 'e' || k === 'shift') {
        this.h.doubleTap && this.h.doubleTap();
      } else if (k === 'escape' || k === 'p') {
        this.h.pause && this.h.pause();
      } else if (k === 'm') {
        this.h.music && this.h.music();
      } else if (k === 'enter') {
        this.h.enter && this.h.enter();
      }
    });
  }
}
