// PKNU_MAIN 부경대 공지알리미 Scriptable 본체. 실행용 스크립트(pknu.js)가 Pages에서 받아 실행한다.
// 앱으로 열면 웹앱을 WebView로 띄우고(bridge.js와 통로), 위젯·단축어로 돌면 새 공지를 확인해 알린다.
// 자료는 웹앱과 같은 data/notices.json(Actions가 30분마다 모음), 설정은 웹앱 localStorage를 복사해 둔 state.json.

const SITE = "https://vkagovkago.github.io/pknu-notice-config/";
const ALLOW = /(^|\.)(pknu\.ac\.kr|ocu\.ac\.kr|kcucon\.or\.kr)$/; // native fetch는 학교 사이트만
const BLUE = "#1E63C7";
const QUIET = (h) => h >= 22 || h < 8; // 밤엔 알리지 않는다(앱·웹과 같은 규칙). 확인만 미뤄 두고 아침에 알림

const fm = FileManager.local();
const DIR = fm.joinPath(fm.documentsDirectory(), "pknu");
if (!fm.fileExists(DIR)) fm.createDirectory(DIR, true);
const path = (n) => fm.joinPath(DIR, n);
const readJson = (n, d) => { try { return fm.fileExists(path(n)) ? JSON.parse(fm.readString(path(n))) : d; } catch (e) { return d; } };
const writeJson = (n, v) => fm.writeString(path(n), JSON.stringify(v));
const sleep = (ms) => new Promise((r) => Timer.schedule(ms, false, r));
const hostOf = (u) => (/^https?:\/\/([^/:?#]+)/i.exec(u) || [])[1] || "";

// 웹앱 store는 값마다 JSON 문자열로 저장한다
function pref(key, d) {
  const s = readJson("state.json", {})[key];
  try { return s == null ? d : JSON.parse(s); } catch (e) { return d; }
}

// ---------- 공지 ----------
async function loadNotices() {
  try {
    const r = new Request(SITE + "data/notices.json");
    r.timeoutInterval = 20;
    const d = await r.loadJSON();
    if (d && d.boards) { writeJson("notices.json", d); return d; }
  } catch (e) {}
  return readJson("notices.json", { boards: {} }); // 오프라인이면 지난번 것
}
// all: 제외 키워드에 걸린 글도(본 글 기록용. 제외 키워드를 지웠을 때 옛 글이 새 글로 뜨지 않게)
function myNotices(d, all = false) {
  const ex = all ? [] : pref("excludes", []).filter(Boolean);
  return pref("boards", ["academic"]).flatMap((id) => {
    const b = d.boards[id];
    return b ? b.items.map((n) => ({ ...n, board: b.name, boardId: id, key: `${id}|${n.no}` })) : [];
  }).filter((n) => !ex.some((k) => n.title.includes(k)))
    .sort((a, b) => (b.date || "").localeCompare(a.date || "") || b.no - a.no);
}
// 앱 shortenTag와 같은 규칙
function shortTag(name) {
  const m = /^([^(]*)\((.*)\)\s*$/.exec(name);
  const out = (m ? m[1] : name).trim(), inside = m ? m[2].trim() : "";
  const t = out.replace(/ 공지사항$/, "").trim() || out;
  return inside.endsWith("전공") ? inside.split("·").find((x) => x.endsWith("전공")) : t;
}
const openUrl = (key) => `scriptable:///run/${encodeURIComponent(Script.name())}?notice=${encodeURIComponent(key)}`;

// 새 공지 확인. 처음 보는 게시판은 조용히 기준만 잡는다(게시판을 새로 담자마자 수십 개 알림이 쏟아지지 않게).
async function checkNew(d, now = new Date()) {
  const list = myNotices(d), every = myNotices(d, true);
  const seen = readJson("seen.json", null);
  const boards = pref("boards", ["academic"]);
  if (!seen) { writeJson("seen.json", { keys: every.map((n) => n.key), boards }); return []; }
  const known = new Set(seen.keys), oldBoards = new Set(seen.boards || []);
  const fresh = list.filter((n) => !known.has(n.key) && oldBoards.has(n.boardId));
  if (fresh.length && QUIET(now.getHours())) return [];
  const kw = pref("keywords", []).filter(Boolean);
  for (const n of fresh.slice(0, 3)) {
    const no = new Notification();
    const hit = kw.find((k) => n.title.includes(k));
    no.title = `${hit ? `[${hit}] ` : ""}${shortTag(n.board)} 새 공지`;
    no.body = n.title;
    no.threadIdentifier = n.boardId;
    no.openURL = openUrl(n.key);
    await no.schedule();
  }
  if (fresh.length > 3) {
    const no = new Notification();
    no.title = "새 공지";
    no.body = `외 ${fresh.length - 3}개가 더 올라왔어요`;
    no.openURL = `scriptable:///run/${encodeURIComponent(Script.name())}`;
    await no.schedule();
  }
  writeJson("seen.json", { keys: [...new Set([...every.map((n) => n.key), ...seen.keys])].slice(0, 5000), boards });
  return fresh;
}

// ---------- 위젯 ----------
function widget(d, family) {
  const fg = Color.dynamic(new Color("#1B1C1F"), new Color("#F2F2F4"));
  const sub = Color.dynamic(new Color("#6B7078"), new Color("#9EA3AB"));
  const w = new ListWidget();
  w.backgroundColor = Color.dynamic(new Color("#F7F7F5"), new Color("#18191B"));
  w.setPadding(12, 14, 12, 14);
  w.url = `scriptable:///run/${encodeURIComponent(Script.name())}`;
  const head = w.addStack();
  const t = head.addText("공지");
  t.font = Font.boldSystemFont(13); t.textColor = new Color(BLUE);
  head.addSpacer();
  if (d.updated) {
    const u = head.addText(String(d.updated).slice(11, 16));
    u.font = Font.systemFont(11); u.textColor = sub;
  }
  w.addSpacer(6);
  const rows = { small: 2, medium: 3, large: 8, extraLarge: 8 }[family] || 3;
  const list = myNotices(d).slice(0, rows);
  if (!list.length) { const e = w.addText("담은 게시판에 공지가 없어요"); e.font = Font.systemFont(12); e.textColor = sub; }
  for (const n of list) {
    const row = w.addStack();
    row.layoutVertically();
    row.url = openUrl(n.key);
    const tag = row.addText(`${shortTag(n.board)} · ${(n.date || "").slice(5).replace("-", ".")}`);
    tag.font = Font.systemFont(10.5); tag.textColor = sub;
    const title = row.addText(n.title);
    title.font = Font.mediumSystemFont(family === "small" ? 12 : 13);
    title.textColor = fg; title.lineLimit = family === "small" ? 2 : 1;
    w.addSpacer(5);
  }
  w.addSpacer();
  w.refreshAfterDate = new Date(Date.now() + 30 * 60000);
  return w;
}

// ---------- 앱(WebView) ----------
const ops = {
  async fetch({ url }) {
    if (!/^https?:/i.test(url) || !ALLOW.test(hostOf(url))) throw new Error("학교 사이트만 읽을 수 있어요");
    const r = new Request(url);
    r.timeoutInterval = 20;
    const data = await r.load();
    const h = r.response.headers || {};
    const type = h[Object.keys(h).find((k) => k.toLowerCase() === "content-type")] || "";
    return { status: r.response.statusCode, type, body: data.toBase64String() };
  },
  async open({ url }) { Safari.open(url); return true; },
  async save(state) { writeJson("state.json", state); return true; },
  async load() { return readJson("state.json", null); },
};

async function runApp(noticeKey) {
  const wv = new WebView();
  wv.shouldAllowRequest = (req) => {
    if (req.url.startsWith(SITE) || req.url.startsWith("about:")) return true;
    Safari.open(req.url); // 웹앱 밖으로 나가는 링크는 사파리로
    return false;
  };
  const loading = wv.loadURL(SITE + "?host=scriptable" + (noticeKey ? `#notice/${encodeURIComponent(noticeKey)}` : ""));
  let open = true;
  const shown = wv.present(true).then(() => { open = false; });
  await loading;
  while (open) {
    let q = "[]";
    try { q = await wv.evaluateJavaScript("typeof __pknuTake == 'function' ? __pknuTake() : '[]'", false); } catch (e) {}
    for (const c of JSON.parse(q || "[]")) {
      const op = ops[c.op];
      (op ? op(c.args || {}) : Promise.reject(new Error("모르는 요청: " + c.op)))
        .then((v) => wv.evaluateJavaScript(`__pknuDone(${c.id}, true, ${JSON.stringify(v ?? null)})`, false))
        .catch((e) => wv.evaluateJavaScript(`__pknuDone(${c.id}, false, ${JSON.stringify(String(e.message || e))})`, false))
        .catch(() => {});
    }
    await sleep(100);
  }
  await shown;
}

// ---------- 시작 ----------
async function main() {
  if (config.runsInWidget) {
    const d = await loadNotices();
    await checkNew(d); // 위젯이 새로 그려질 때마다 새 공지도 확인
    Script.setWidget(widget(d, config.widgetFamily));
  } else if (config.runsInApp) {
    await runApp((args.queryParameters || {}).notice);
  } else {
    // 단축어 자동화(앱 열지 않고 실행): 새 공지만 확인
    const fresh = await checkNew(await loadNotices());
    Script.setShortcutOutput(fresh.length ? `새 공지 ${fresh.length}개` : "새 공지 없음");
  }
  Script.complete();
}

module.exports = { main, myNotices, checkNew, shortTag, ops, widget };
