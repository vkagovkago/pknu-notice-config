// 아이폰 Scriptable 앱 안에서 열렸을 때(주소에 ?host=scriptable)만 켜지는 부분.
// Scriptable(web/scriptable/main.js)이 이 페이지를 WebView로 띄우고, 브라우저가 못 하는 일
// (학교 사이트 직접 읽기·사파리로 열기·설정을 위젯과 나누기)을 native()로 대신 해 준다.
// 보통 브라우저에서는 아무것도 하지 않는다.
"use strict";

const NATIVE = new URLSearchParams(location.search).get("host") === "scriptable";

// ---------- 통로 ----------
// Scriptable이 0.1초마다 __pknuTake()로 쌓인 요청을 가져가 처리하고, 결과는 __pknuDone()으로 돌려준다.
const bridge = { seq: 0, queue: [], pending: {} };
function native(op, args = {}) {
  return new Promise((resolve, reject) => {
    const id = ++bridge.seq;
    bridge.pending[id] = { resolve, reject };
    bridge.queue.push({ id, op, args });
  });
}
window.__pknuTake = () => JSON.stringify(bridge.queue.splice(0));
window.__pknuDone = (id, ok, value) => {
  const p = bridge.pending[id];
  if (!p) return;
  delete bridge.pending[id];
  ok ? p.resolve(value) : p.reject(new Error(value));
};

// ---------- 학교 페이지 읽기 ----------
// native fetch는 바이트를 base64로 준다. 학교 사이트엔 EUC-KR 페이지가 섞여 있어 글자 인코딩은 여기서 푼다.
async function nativeText(url) {
  const r = await native("fetch", { url });
  if (r.status >= 400) throw new Error(`HTTP ${r.status}`);
  const bytes = Uint8Array.from(atob(r.body), (c) => c.charCodeAt(0));
  const head = new TextDecoder("latin1").decode(bytes.slice(0, 2048));
  const cs = (/charset=["']?([\w-]+)/i.exec(r.type || "") || /charset=["']?([\w-]+)/i.exec(head) || [, "utf-8"])[1];
  try { return new TextDecoder(cs.toLowerCase()).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}

// 공지 본문 뽑기. 안드로이드 NoticeDetailFetcher.fetchBody를 옮긴 것. 학교 사이트가 바뀌면 같이 고친다.
const BODY_BLOCK = new Set(["P", "DIV", "LI", "TR", "H1", "H2", "H3", "H4", "H5", "H6", "TABLE", "UL", "OL"]);
const FILE_EXT = /\.(hwpx?|pdf|docx?|xlsx?|pptx?|zip|txt)(\?|$)/i;
const CHROME = "nav, header, footer, aside, .gnb, #gnb, .lnb, #lnb, .snb, #snb, .header, #header, .footer, #footer, "
  + ".nav, #nav, .menu, #menu, [class*=quick], [id*=quick], .sitemap, #sitemap";
const PAGING = ", .board_btn, .np-page, .paging-wrap, .a_paging, .board-view-more, .board-view-btns, .board-view-contbtns";
const TABLE_MARK = "§§TABLE§§";

const absUrl = (v, base) => { try { return v ? new URL(v, base).href : ""; } catch { return ""; } };
const isPknu = (u) => { try { return /(^|\.)pknu\.ac\.kr$/.test(new URL(u).hostname); } catch { return false; } };
const httpsIfPknu = (u) => (u.startsWith("http://") && isPknu("https://" + u.slice(7)) ? "https://" + u.slice(7) : u);
const textOf = (el) => (el.textContent || "").replace(/\s+/g, " ").trim();

function linesOf(el) {
  let out = "";
  (function walk(n) {
    if (n.nodeType === 3) out += n.nodeValue.replace(/\s+/g, " ");
    else if (n.nodeType === 1) {
      if (n.tagName === "BR") out += "\n";
      n.childNodes.forEach(walk);
      if (BODY_BLOCK.has(n.tagName)) out += "\n";
    }
  })(el);
  return out.split("\n").map((s) => s.trim()).filter(Boolean).join("\n");
}
function markTables(body) {
  const tables = [];
  body.querySelectorAll("table").forEach((t) => {
    if (!t.isConnected || !body.contains(t)) return; // 바깥 표가 먼저 바뀌어 떨어져 나간 안쪽 표
    let trs = t.querySelectorAll(":scope > thead > tr, :scope > tbody > tr, :scope > tfoot > tr");
    if (!trs.length) trs = t.querySelectorAll(":scope > tr");
    const rows = [...trs].map((tr) => [...tr.querySelectorAll(":scope > th, :scope > td")].map(textOf)).filter((r) => r.length);
    if (Math.max(0, ...rows.map((r) => r.length)) >= 2) {
      tables.push(rows);
      t.replaceWith(body.ownerDocument.createTextNode(`\n${TABLE_MARK}\n`));
    }
  });
  return tables;
}
function toBlocks(text, tables) {
  const out = [];
  text.split(TABLE_MARK).forEach((part, i) => {
    if (part.trim()) out.push({ p: part.replace(/^\n+|\n+$/g, "") });
    if (i < tables.length) out.push({ table: tables[i] });
  });
  return out;
}
function guessBody(doc) {
  const work = doc.cloneNode(true);
  work.querySelectorAll(CHROME + PAGING).forEach((e) => e.remove());
  const cands = [...work.querySelectorAll("td, div, article, section")].filter((el) => {
    const len = textOf(el).length;
    if (len <= 80) return false;
    const linkLen = [...el.querySelectorAll("a")].reduce((s, a) => s + textOf(a).length, 0);
    return linkLen < len * 0.5;
  });
  if (!cands.length) return null;
  const max = Math.max(...cands.map((e) => textOf(e).length));
  return cands.filter((e) => textOf(e).length >= max * 0.9).sort((a, b) => textOf(a).length - textOf(b).length)[0];
}
function attachmentsOf(doc, pageUrl) {
  const form = {};
  doc.querySelectorAll("form[name=board_form] input[type=hidden]").forEach((i) => (form[i.name] = i.value));
  const clean = doc.cloneNode(true);
  clean.querySelectorAll(CHROME).forEach((e) => e.remove());
  const out = [];
  clean.querySelectorAll("a[href]").forEach((a) => {
    const href = a.getAttribute("href"), name = textOf(a);
    const file = FILE_EXT.test(href) || /download|boarddown|notice_file_down|downfile/i.test(href)
      || a.querySelector("img[alt=첨부파일], img[src*=file_icon]");
    if (file && name) out.push({ name, url: absUrl(href, pageUrl) });
  });
  if (Object.keys(form).length) {
    clean.querySelectorAll("a[onclick*=downFile]").forEach((a) => {
      const m = /downFile\('?(\d+)'?\)/.exec(a.getAttribute("onclick")), name = textOf(a);
      if (!m || !name) return;
      const q = new URLSearchParams({ ...form, fidx: m[1] });
      out.push({ name, url: `${new URL(pageUrl).origin}/base/portal/bbs/downFile.do?${q}` });
    });
  }
  return out.filter((x, i) => x.url && out.findIndex((y) => y.url === x.url) === i);
}
function parseNotice(html, url) {
  let doc = new DOMParser().parseFromString(html, "text/html");
  let body, attachments = [];
  if (new URL(url).hostname === "www.ocu.ac.kr") {
    // OCU는 본문 HTML이 textarea 값으로 들어 있다
    const raw = doc.querySelector("textarea#boardContentsTxt")?.value;
    if (!raw?.trim()) return null;
    doc = new DOMParser().parseFromString(raw, "text/html");
    body = doc.body;
  } else {
    doc.querySelectorAll("script, style, iframe, input, select, textarea, button").forEach((e) => e.remove());
    attachments = attachmentsOf(doc, url);
    body = ["td.bdvEdit", "div.bdvTxt", "div.readcontent", "div.board-view-wrap", "div.mp-entry"]
      .map((s) => doc.querySelector(s)).find(Boolean) || guessBody(doc);
    if (!body) return null;
    body.querySelectorAll(CHROME + PAGING).forEach((e) => e.remove());
  }
  const images = [...body.querySelectorAll("img")]
    .filter((i) => i.getAttribute("alt") !== "첨부파일" && !/file_icon/i.test(i.getAttribute("src") || ""))
    .map((i) => httpsIfPknu(absUrl(i.getAttribute("src"), url))).filter(Boolean);
  const tables = markTables(body);
  const blocks = toBlocks(linesOf(body), tables);
  return blocks.length || images.length ? { blocks, images, attachments } : null;
}

// ---------- 공지 본문 화면 ----------
function findNotice(k) {
  if (shown[k]) return shown[k];
  const [id, no] = k.split("|");
  const b = data.notices?.boards?.[id];
  const n = b?.items.find((x) => String(x.no) === no);
  return n ? { ...n, board: b.name, boardId: id } : bookmarks()[k];
}
const linkify = (s) => esc(s).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
function bodyHtml(d) {
  const blocks = d.blocks.map((b) => b.p != null
    ? `<p class="nb">${linkify(b.p).replace(/\n/g, "<br>")}</p>`
    : `<div class="nt"><table>${b.table.map((r) => `<tr>${r.map((c) => `<td>${linkify(c)}</td>`).join("")}</tr>`).join("")}</table></div>`).join("");
  const imgs = d.images.map((u) => `<img class="ni" src="${esc(u)}" loading="lazy" alt="">`).join("");
  const files = d.attachments.length
    ? `<div class="card"><h2>첨부파일</h2>${d.attachments.map((a) => `<a class="row" href="${esc(a.url)}" target="_blank" rel="noopener"><div class="grow">${esc(a.name)}</div>${icon("open")}</a>`).join("")}</div>` : "";
  return blocks + imgs + files;
}

if (NATIVE) {
  routes.notice = {
    title: "공지", sub: true, tab: "notices",
    html(k) {
      const n = findNotice(k);
      if (!n) return '<div class="empty">공지를 찾지 못했어요</div>';
      return `<div class="card"><div class="sub">${esc(n.board || "")} · ${esc(n.date || "")}</div>
        <h2 style="margin-top:6px">${esc(n.title)}</h2><div id="nbody"><div class="empty">본문 불러오는 중…</div></div></div>`;
    },
    src: () => findNotice(decodeURIComponent(location.hash.split("/")[1] || ""))?.url,
    async after(k) {
      const n = findNotice(k), box = $("#nbody");
      if (!n || !box) return;
      try {
        const d = parseNotice(await nativeText(n.url), n.url);
        if ($("#nbody") !== box) return; // 그사이 다른 화면으로 갔다
        box.innerHTML = d ? bodyHtml(d) : '<div class="empty">본문을 읽지 못했어요. 아래 원본 페이지에서 보세요.</div>';
      } catch (e) {
        if ($("#nbody") === box) box.innerHTML = `<div class="empty">불러오지 못했어요 (${esc(e.message)})</div>`;
      }
    },
  };

  // 공지 줄을 누르면 사파리 대신 본문 화면으로, 다른 새 창 링크는 사파리로
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[href]");
    if (!a || e.defaultPrevented) return;
    if (a.dataset.read && findNotice(a.dataset.read)) { e.preventDefault(); location.hash = `#notice/${encodeURIComponent(a.dataset.read)}`; return; }
    if (a.target === "_blank" || !a.href.startsWith(location.origin)) { e.preventDefault(); native("open", { url: a.href }); }
  });

  // 설정(localStorage) 전체를 Scriptable 쪽에도 복사해 둔다. 위젯·새 공지 알림이 이걸 읽고,
  // WebView 저장공간이 지워지면 여기서 되살린다.
  let saveTimer;
  const shareState = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => native("save", { ...localStorage }).catch(() => {}), 800); };
  const set0 = store.set;
  store.set = (k, v) => { set0(k, v); shareState(); };
  native("load").then((saved) => {
    if (!saved || localStorage.length) return shareState();
    Object.entries(saved).forEach(([k, v]) => localStorage.setItem(k, v));
    readCache = null;
    render();
  }).catch(() => {});
  document.documentElement.classList.add("native");
}
