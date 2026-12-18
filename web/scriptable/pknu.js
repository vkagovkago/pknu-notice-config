// 부경대 공지알리미 (아이폰 Scriptable용, 학생이 만든 비공식 앱)
// 이 파일은 실행용입니다. 열 때마다 최신 본체를 받아 실행하므로 다시 받을 필요가 없어요.
// 위젯: 홈 화면에 Scriptable 위젯을 놓고 Script를 이 스크립트로 고르세요.
const MAIN = "https://vkagovkago.github.io/pknu-notice-config/scriptable/main.js";
const fm = FileManager.local();
const dir = fm.joinPath(fm.documentsDirectory(), "pknu");
const file = fm.joinPath(dir, "main.js");
if (!fm.fileExists(dir)) fm.createDirectory(dir, true);
// 위젯은 6시간에 한 번만 새 본체를 확인(위젯은 실행 시간이 짧다)
const stale = !fm.fileExists(file) || Date.now() - fm.modificationDate(file).getTime() > 6 * 3600e3;
if (config.runsInApp || stale) {
  try {
    const r = new Request(MAIN + "?t=" + Date.now());
    r.timeoutInterval = 10;
    const s = await r.loadString();
    if (r.response.statusCode === 200 && s.startsWith("// PKNU_MAIN")) fm.writeString(file, s);
  } catch (e) {}
}
if (!fm.fileExists(file)) throw new Error("처음 한 번은 인터넷 연결이 필요해요");
await importModule(file).main();
