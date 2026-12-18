// web/scriptable/main.js를 가짜 Scriptable 환경에서 돌려 보는 검사. 실행: node tools/test_scriptable.js
// 아이폰이 없어 실제 Scriptable API는 흉내만 낸다(새 공지 판단·밤 규칙·위젯 줄 수·fetch 허용 목록).
const assert = require("assert");
const fs = require("fs"), os = require("os"), path = require("path");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pknu-scriptable-"));
const sent = [];
let notices;
global.FileManager = { local: () => ({
  documentsDirectory: () => tmp, joinPath: (a, b) => path.join(a, b),
  fileExists: (p) => fs.existsSync(p), createDirectory: (p) => fs.mkdirSync(p, { recursive: true }),
  readString: (p) => fs.readFileSync(p, "utf8"), writeString: (p, s) => fs.writeFileSync(p, s),
}) };
global.Request = class { constructor(url) { this.url = url; } async loadJSON() { return notices; }
  async load() { this.response = { statusCode: 200, headers: { "content-type": "text/html; charset=euc-kr" } }; return { toBase64String: () => "QQ==" }; } };
global.Notification = class { async schedule() { sent.push({ title: this.title, body: this.body, url: this.openURL }); } };
global.Script = { name: () => "공지알리미" };
global.Timer = { schedule: (ms, r, f) => setTimeout(f, ms) };
class Stack { constructor() { this.items = []; } addText(t) { const x = { t }; this.items.push(x); return x; } addStack() { const s = new Stack(); this.items.push(s); return s; }
  addSpacer() {} setPadding() {} layoutVertically() {} }
global.ListWidget = Stack;
global.Color = class { constructor(h) { this.h = h; } static dynamic(a) { return a; } };
global.Font = { boldSystemFont: () => 0, systemFont: () => 0, mediumSystemFont: () => 0 };
global.module = { exports: {} };
eval(fs.readFileSync(path.join(__dirname, "../web/scriptable/main.js"), "utf8"));
const M = module.exports;

const item = (no, title, date = "2026-12-18") => ({ no, title, date, url: `https://www.pknu.ac.kr/main/163?action=view&no=${no}` });
const state = (o) => fs.writeFileSync(path.join(tmp, "pknu", "state.json"), JSON.stringify(Object.fromEntries(Object.entries(o).map(([k, v]) => [k, JSON.stringify(v)]))));
const noon = new Date(2026, 11, 18, 12), night = new Date(2026, 11, 18, 23);

(async () => {
  notices = { boards: { academic: { name: "학사공지", items: [item(1, "가"), item(2, "나")] }, lib: { name: "도서관 공지사항", items: [item(9, "책")] } } };
  state({ boards: ["academic"], keywords: ["장학"], excludes: ["광고"] });

  // 처음엔 기준만 잡고 알리지 않는다
  assert.deepStrictEqual(await M.checkNew(notices, noon), []);
  assert.strictEqual(sent.length, 0);

  // 새 글 + 키워드 표시, 제외 키워드는 빠진다
  notices.boards.academic.items.push(item(3, "국가장학금 신청"), item(4, "광고 글"));
  assert.strictEqual((await M.checkNew(notices, noon)).length, 1);
  assert.deepStrictEqual(sent.map((s) => s.title), ["[장학] 학사공지 새 공지"]);
  assert.ok(sent[0].url.includes("notice=academic%7C3"));
  assert.strictEqual((await M.checkNew(notices, noon)).length, 0); // 같은 글은 다시 안 알림

  // 밤에는 미뤄 두고 아침에 알린다
  notices.boards.academic.items.push(item(5, "밤 글"));
  assert.strictEqual((await M.checkNew(notices, night)).length, 0);
  assert.strictEqual((await M.checkNew(notices, noon)).length, 1);

  // 새로 담은 게시판은 조용히 기준만
  state({ boards: ["academic", "lib"] });
  sent.length = 0;
  assert.strictEqual((await M.checkNew(notices, noon)).length, 0);
  notices.boards.lib.items.push(item(10, "새 책"));
  assert.strictEqual((await M.checkNew(notices, noon)).length, 1);

  // 4개 넘으면 3개 + 묶음 하나
  sent.length = 0;
  notices.boards.academic.items.push(...[11, 12, 13, 14, 15].map((n) => item(n, "글" + n)));
  await M.checkNew(notices, noon);
  assert.strictEqual(sent.length, 4);
  assert.strictEqual(sent[3].body, "외 2개가 더 올라왔어요");

  // 위젯 줄 수
  const w = M.widget({ ...notices, updated: "2026-12-18T11:06+09:00" }, "medium");
  assert.strictEqual(w.items.filter((x) => x instanceof Stack).length - 1, 3);
  assert.strictEqual(M.shortTag("공과대학(기계·에너지전공)"), "에너지전공");

  // fetch는 학교 사이트만
  await assert.rejects(M.ops.fetch({ url: "https://evil.example.com/" }));
  await assert.rejects(M.ops.fetch({ url: "https://pknu.ac.kr.evil.com/" }));
  assert.strictEqual((await M.ops.fetch({ url: "https://www.pknu.ac.kr/main/163" })).type, "text/html; charset=euc-kr");
  console.log("ok");
})().catch((e) => { console.error(e); process.exit(1); });
