// 排行榜：本机榜（总能用）+ 在线榜（在 claude.ai 上分享的网页版里，大家共用一份数据）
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

export const NICK_MAX = 10;

export function cleanNick(s) {
  return String(s || '').replace(/\s+/g, ' ').trim().slice(0, NICK_MAX);
}

/* ---------------- 本机榜：保存最好的 10 局 ---------------- */
export class LocalBoard {
  constructor(key = 'dk_board') {
    this.key = key;
    this.list = load(key, []);
    this.nick = cleanNick(load('dk_nick', '')) || '小猫' + (100 + Math.floor(Math.random() * 900));
    save('dk_nick', this.nick);
  }

  setNick(n) {
    const c = cleanNick(n);
    if (!c) return false;
    this.nick = c;
    save('dk_nick', c);
    return true;
  }

  // 记录一局；续命后再次结束时更新同一条记录。返回名次（1 开始，没进前 10 为 0）
  record(run, entry) {
    if (!run.boardId) run.boardId = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const rec = { id: run.boardId, ...entry };
    const i = this.list.findIndex((r) => r.id === rec.id);
    if (i >= 0) this.list[i] = rec;
    else this.list.push(rec);
    this.list.sort((a, b) => b.score - a.score);
    this.list = this.list.slice(0, 10);
    save(this.key, this.list);
    return this.list.findIndex((r) => r.id === rec.id) + 1;
  }
}

/* ---------------- 在线榜（claude.ai 分享页面的共享数据库） ----------------
 * 每个玩家一条文档 scores/<玩家 id>，只保存自己的最好成绩。
 * 能否写入取决于分享权限：参与者（Contributor）及以上可以上榜，仅查看者只能看。
 */
export class OnlineBoard {
  // path：scores 普通排行榜 / feast 大胃王
  constructor(path = 'scores') {
    this.path = path;
    this.state = 'idle'; // idle | connecting | ready | unavailable
    this.readonly = false;
    this.my = null; // 自己在线上的最好记录
    this.ready = null;
  }

  connect() {
    if (this.ready) return this.ready;
    const c = typeof window !== 'undefined' ? window.claude : null;
    if (!c || typeof c.use !== 'function') {
      this.state = 'unavailable';
      this.ready = Promise.resolve(false);
      return this.ready;
    }
    this.state = 'connecting';
    const timeout = new Promise((r) => setTimeout(() => r(null), 12000));
    this.ready = Promise.race([
      Promise.all([c.use('db'), c.use('user')]).then(async ([db, user]) => {
        if (!db || !user) return null;
        const id = await user.id();
        if (!id) return null;
        return { db, id };
      }),
      timeout,
    ])
      .then(async (r) => {
        if (!r) {
          this.state = 'unavailable';
          return false;
        }
        this.db = r.db;
        this.uid = r.id;
        this.state = 'ready';
        try {
          const snap = await this.db.doc(this.path + '/' + this.uid).get();
          this.my = snap.exists ? { ...snap.data() } : null;
        } catch (e) {
          this.my = null;
        }
        return true;
      })
      .catch(() => {
        this.state = 'unavailable';
        return false;
      });
    return this.ready;
  }

  async top(n = 30) {
    if (!(await this.connect())) return null;
    const snap = await this.db.collection(this.path).orderBy('score', 'desc').limit(n).get();
    return snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
  }

  // 只有打破自己的在线最好成绩才写入。返回 'saved' | 'kept' | 'readonly' | 'offline'
  async submit(entry) {
    if (!(await this.connect())) return 'offline';
    if (this.readonly) return 'readonly';
    if (this.my && this.my.score >= entry.score) {
      if (this.my.nick !== entry.nick) await this.rename(entry.nick);
      return 'kept';
    }
    const body = { nick: entry.nick, score: entry.score, dist: entry.dist || 0, skin: entry.skin, at: Date.now() };
    if (entry.jin !== undefined) {
      body.jin = entry.jin;
      body.eaten = entry.eaten;
    }
    try {
      await this.db.doc(this.path + '/' + this.uid).set(body);
      this.my = body;
      return 'saved';
    } catch (e) {
      if (e && e.code === 'invalid_argument') this.readonly = true;
      return this.readonly ? 'readonly' : 'offline';
    }
  }

  async rename(nick) {
    if (!this.my || this.readonly || this.state !== 'ready' || this.my.nick === nick) return;
    try {
      await this.db.doc(this.path + '/' + this.uid).update({ nick });
      this.my = { ...this.my, nick };
    } catch (e) {
      if (e && e.code === 'invalid_argument') this.readonly = true;
    }
  }
}
