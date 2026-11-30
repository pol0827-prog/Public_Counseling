import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth, signInWithCustomToken, signOut,
  onAuthStateChanged, setPersistence, browserSessionPersistence,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore, doc, collection, onSnapshot, setDoc, deleteDoc, getDocs, getDoc, updateDoc,
  query, orderBy, limit, serverTimestamp, writeBatch, deleteField,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig, EXAM_YEAR, GRADE, IDLE_LOGOUT_MIN } from "./config.js";
import {
  NAESIN, MOCK, MOCK_KEYS, SUSI, S4_MAIN, slotCount, finJCount, slotLabel, S4_RULE, S2_RULE, EXEMPT, EXEMPT_NOTE, FIN_GROUPS, STRAT, RESULT, ABSENT, AFTER, FIN_WAIT_NOTE, JS_GUN, PRED, PBASIS, CAREER, TRACKS, ROUNDS, NOTES, RETAKE, JCOK, FIN_ROWS, MATCH, NOTICE, WRITE_RULE, completion, SUSI_RULE, STRAT_REC_TXT, TYPE_RULE, JC_ROUNDS, JC_RULE,
  ROLE_NAME, getPath, esc, cardTitle, fieldLabel, examId, EX_CARD, isExample, guideHTML, PCONFIRM, PCHOICE, pcheckShort,
} from "./schema.js";
import { printCard, printFinal, printFinalAll, printSlips, formPages, PAGE_TITLES, CSS as FORM_CSS, susiRow, finRow } from "./print.js";
import { openImport } from "./import-ui.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const $ = (s, r = document) => r.querySelector(s);
const view = $("#view");
// 미리보기 창 등 '양식 제출'이 막힌 곳에서도 로그인·입력 양식이 작동하도록:
// 제출 버튼 클릭·Enter 를 직접 받아 submit 이벤트로 넘김 (실제 페이지 이동은 없음)
function fireSubmit(form, e) {
  e.preventDefault();
  form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("form button");
  if (b && b.type === "submit" && !b.disabled) fireSubmit(b.form, e);
}, true);
document.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" || e.isComposing) return;
  const el = e.target;
  if (el.tagName === "INPUT" && el.form && !["button", "checkbox", "radio", "file"].includes(el.type)) fireSubmit(el.form, e);
}, true);
const ADIGA = "https://www.adiga.kr";
// 로컬판(이 컴퓨터에만 저장)에서는 번호·이름 칸을 씀. 웹판에는 개인 인적사항을 넣지 않음.
const LOCAL = !!globalThis.__LOCAL_JOIN__;

let ctx = { role: null, cardId: null };
let unsubs = [];
let cards = [];      // 교사 목록
let cur = {};        // 열린 카드 데이터 (서버 기준)
let pending = {};    // 저장 대기 중인 칸
let saveTimer = null;
let chain = Promise.resolve();
let mockSig = "";

const clearSubs = () => { unsubs.forEach((u) => u()); unsubs = []; };
const hhmm = (d) => d ? d.toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
const tsDate = (t) => (t && typeof t.toDate === "function" ? t.toDate() : null);

/* ───────── 공통 UI ───────── */
let toastT;
function toast(msg, ms = 3800) {
  const t = $("#toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), ms);
}
function openModal(title, html) {
  $("#modalTitle").textContent = title;
  $("#modalBody").innerHTML = html;
  $("#modal").hidden = false;
  return $("#modalBody");
}
function closeModal() { $("#modal").hidden = true; $("#modalBody").innerHTML = ""; }
$("#modalClose").addEventListener("click", closeModal);
$("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") closeModal(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#modal").hidden) closeModal(); });

// 인쇄가 끝나면 인쇄용 내용을 바로 지움 (개인번호 안내문 등이 화면 뒤에 남지 않도록)
let afterPrintHook = null;
function doPrint(html, after) { $("#print").innerHTML = html; afterPrintHook = after || null; setTimeout(() => window.print(), 50); }
addEventListener("afterprint", () => {
  $("#print").innerHTML = "";
  const f = afterPrintHook; afterPrintHook = null; if (f) f();
});

// 대학어디가: 다른 사이트 안에 끼워 보기를 막아 두어서 새 창으로 엶. 검색어(대학명·학과)는 복사해 둠
const ADIGA_HELP = "대학어디가가 새 창으로 열립니다. 키보드 Windows 키 + ← / → 로 두 창을 화면 왼쪽·오른쪽에 나란히 놓고 보면서 입력하세요. (Mac은 창 왼쪽 위 초록 버튼을 길게 눌러 ‘화면 왼쪽/오른쪽에 타일’)";
function openAdiga(term) {
  if (term) navigator.clipboard?.writeText(term).then(() => {}, () => {});
  const w = Math.round(screen.availWidth / 2), h = screen.availHeight;
  const win = window.open(ADIGA, "adiga", `popup,width=${w},height=${h},left=${w},top=0`);
  if (!win) window.open(ADIGA, "_blank", "noopener");
  toast((term ? `“${term}” 복사됨 — 대학어디가 검색창에 붙여넣기(Ctrl+V). ` : "") + ADIGA_HELP, 9000);
}

/* ───────── 로그인 ───────── */
const PRIVACY = `
<div class="privacy">
  <b>개인정보 보호 안내</b>
  <ul>
    <li>이 앱에는 이름·학번·반·연락처를 저장하지 않습니다. 학생은 개인번호로만 구분합니다.</li>
    <li>학생과 학부모는 개인번호가 서로 다릅니다. 학생 번호로는 학부모 칸을, 학부모 번호로는 학생 칸을 쓸 수 없습니다.</li>
    <li>저장 내용: 성적(내신·모의고사), 진로 희망, 지원 희망 대학, 상담 기록과 그 변경 기록</li>
    <li>열람 범위: 개인번호를 아는 학생·학부모와 담당 교사만. 개인번호를 다른 사람에게 알려 주지 마세요.</li>
    <li>보관 기간: 졸업과 동시에 모든 자료를 삭제합니다.</li>
    <li>공용 컴퓨터에서는 사용 후 로그아웃하세요. 창을 닫거나 ${IDLE_LOGOUT_MIN}분 동안 조작이 없으면 자동 로그아웃됩니다.</li>
  </ul>
</div>`;

function renderLogin(msg = "") {
  document.body.classList.remove("fullw");
  ctx = { role: null };
  $("#who").textContent = "";
  $("#logoutBtn").hidden = true;
  view.innerHTML = `
  <div class="hero">
    <h1>${EXAM_YEAR}학년도 대입<br>수시 지원 전략 상담 카드</h1>
    <span class="stroke" aria-hidden="true"></span>
    <p>학생 · 학부모 · 교사가 함께 쓰는 상담 카드</p>
  </div>
  <div class="gd loginfo">
    <h3><span>!</span>로그인 안내</h3>
    <p style="margin:0 0 8px;font-weight:500">이 앱은 <b>학생·학부모·교사가 삼위일체</b>가 되어 대입 원서를 더 효율적으로 넣을 수 있게 하기 위해 만들었습니다.</p>
    <ul>
      <li>각자 안내받은 <b>개인번호</b>를 입력하고 들어옵니다.</li>
      <li>학부모 개인번호로는 <b>확인만</b> 할 수 있고 수정은 할 수 없습니다. 수정하려면 <b>학생 개인번호</b>로 들어와 <b>학생 동의하에</b> 수정하세요.</li>
      <li>이 앱에는 부여된 <b>개인번호로만</b> 정보가 남고, 이름·학번·연락처 같은 <b>개인 인적사항은 들어가지 않습니다</b>.</li>
      <li><b>졸업과 동시에 자료를 모두 삭제</b>합니다.</li>
    </ul>
    <p class="optout">* 이 앱을 사용하고 싶지 않은 학생·학부모는 담임 선생님께 개인적으로 메시지 주세요.</p>
  </div>
  <div class="login">
    <form class="panel" id="codeForm" autocomplete="off">
      <h2>학생 · 학부모</h2>
      <div class="field"><span>먼저 고르세요</span>
        <div class="seg" id="roleSeg" role="radiogroup">
          <button type="button" data-v="student" aria-pressed="false">학생입니까?</button>
          <button type="button" data-v="parent" aria-pressed="false">학부모입니까?</button>
        </div></div>
      <p id="roleHint" style="margin:0 0 6px">위에서 학생인지 학부모인지 고른 뒤 개인번호를 입력하세요.</p>
      <label class="field"><span>개인번호</span><input name="num" inputmode="numeric" maxlength="6" required placeholder="6자리 숫자" disabled></label>
      <label class="check"><input type="checkbox" name="agree" required><span>위의 로그인 안내와 아래 개인정보 보호 안내를 읽었고 동의합니다.</span></label>
      <div class="err" id="codeErr"></div>
      <button class="btn pen" type="submit">카드 열기</button>
    </form>
    <form class="panel" id="tForm" autocomplete="off">
      <h2>교사</h2>
      <p id="tHint">교사 비밀번호로 로그인합니다.</p>
      <label class="field"><span>교사 비밀번호</span><input type="password" name="pw" required minlength="8" autocomplete="current-password"></label>
      <label class="field" id="pw2Wrap" hidden><span>한 번 더 입력</span><input type="password" name="pw2" minlength="8" autocomplete="new-password"></label>
      <div class="err" id="tErr">${esc(msg)}</div>
      <button class="btn" id="tBtn" type="submit">교사로 들어가기</button>
      ${LOCAL ? `<button class="btn ghost small" id="tReset" type="button" style="margin-top:8px">교사 비밀번호를 잊었어요 (카드 모두 삭제)</button>` : ""}
    </form>
  </div>${PRIVACY}`;

  let role = "";
  $("#roleSeg").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    role = b.dataset.v;
    $("#roleSeg").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    $("#roleHint").textContent = role === "student" ? "학생 개인번호를 입력하세요." : "학부모 개인번호를 입력하세요.";
    const n = $("#codeForm").num; n.disabled = false; n.focus();
  });
  $("#codeForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, btn = f.querySelector("button[type=submit]"), err = $("#codeErr");
    const num = f.num.value.replace(/\D/g, "");
    err.textContent = "";
    if (!role) { err.textContent = "학생인지 학부모인지 먼저 골라 주세요."; return; }
    if (num.length !== 6) { err.textContent = "개인번호는 6자리 숫자입니다."; return; }
    btn.disabled = true;
    try {
      const j = globalThis.__LOCAL_JOIN__ ? await globalThis.__LOCAL_JOIN__(num, role) : await (async () => {
        const r = await fetch("/api/join", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ num, role }),
        });
        const x = await r.json().catch(() => ({}));
        return r.ok ? x : { error: x.error || (role === "student" ? "학생 개인번호를 확인하세요." : "학부모 개인번호를 확인하세요.") };
      })();
      if (!j.token) throw new Error(j.error || "개인번호를 확인하세요.");
      await setPersistence(auth, browserSessionPersistence);
      await signInWithCustomToken(auth, j.token);
    } catch (ex) { err.textContent = ex.message; } finally { btn.disabled = false; }
  });
  // 교사: 처음이면 비밀번호 정하기, 그다음부터는 그 비밀번호로만
  let setupMode = false;
  teacherApi(null, "GET").then((j) => {
    if (j.error) { $("#tErr").textContent = j.error; return; }
    setupMode = !!j.setup;
    if (setupMode) {
      $("#tHint").innerHTML = "<b>처음 사용입니다.</b> 교사 비밀번호(8자 이상)를 정하세요. 처음 정한 사람만 교사로 들어올 수 있으니 <b>담임 선생님이 직접</b> 정하세요.";
      $("#pw2Wrap").hidden = false; $("#tBtn").textContent = "교사 비밀번호 정하고 들어가기";
    }
  }).catch(() => {});
  // 로컬판: 이 컴퓨터에서 정한 교사 비밀번호만 지우고 다시 정함 (카드 내용은 그대로)
  $("#tReset")?.addEventListener("click", async () => {
    if (!confirm("교사 비밀번호를 잊으면 이 컴퓨터에 저장된 카드를 모두 지우고 처음부터 시작해야 합니다.\n(다른 사람이 비밀번호를 새로 정해 카드를 보는 것을 막기 위해서입니다.)\n\n정말 모두 지울까요?")) return;
    if (prompt("지우려면 '모두 삭제' 라고 입력하세요.") !== "모두 삭제") return;
    await teacherApi({ reset: true }, "RESET");
    renderLogin("이 컴퓨터의 카드와 교사 비밀번호를 모두 지웠습니다. 새 비밀번호를 정하세요.");
  });
  $("#tForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, err = $("#tErr"), btn = $("#tBtn");
    err.textContent = "";
    if (setupMode && f.pw.value !== f.pw2.value) { err.textContent = "두 번 입력한 비밀번호가 다릅니다."; return; }
    btn.disabled = true;
    try {
      const j = await teacherApi({ password: f.pw.value, setup: setupMode });
      f.pw.value = ""; f.pw2.value = "";
      if (!j.token) throw new Error(j.error || "교사 비밀번호가 맞지 않습니다.");
      await setPersistence(auth, browserSessionPersistence);
      await signInWithCustomToken(auth, j.token);
    } catch (ex) { err.textContent = ex.message; } finally { btn.disabled = false; }
  });
}

// 교사 비밀번호 확인·설정·변경 (서버에는 암호값만 저장, 이메일·Google 계정 없음)
async function teacherApi(body, method = "POST") {
  if (globalThis.__LOCAL_TEACHER__) return globalThis.__LOCAL_TEACHER__(body, method);
  const r = await fetch("/api/teacher", method === "GET" ? { method } : {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  return r.ok ? j : { error: j.error || "교사 비밀번호가 맞지 않습니다." };
}

$("#logoutBtn").addEventListener("click", async () => { await flushNow(); await signOut(auth); });

onAuthStateChanged(auth, async (user) => {
  clearSubs(); closeModal();
  if (!user) { renderLogin(); return; }
  const { claims } = await user.getIdTokenResult();
  if (claims.cardId && (claims.role === "student" || claims.role === "parent")) {
    ctx = { role: claims.role, cardId: claims.cardId };
    $("#who").textContent = claims.role === "student" ? "학생으로 접속" : "학부모로 접속";
    $("#logoutBtn").hidden = false;
    openCard(claims.cardId);
  } else if (claims.role === "teacher") {
    ctx = { role: "teacher" };
    $("#who").textContent = "";
    $("#logoutBtn").hidden = false;
    renderList();
  } else {
    await signOut(auth);
    renderLogin("다시 로그인하세요.");
  }
});

// 자동 로그아웃
let lastAct = Date.now();
["pointerdown", "keydown", "scroll"].forEach((ev) => addEventListener(ev, () => (lastAct = Date.now()), { passive: true }));
setInterval(async () => {
  if (auth.currentUser && Date.now() - lastAct > IDLE_LOGOUT_MIN * 60000) {
    await flushNow(); await signOut(auth); toast("오랫동안 사용하지 않아 로그아웃했습니다.");
  }
}, 60000);

/* ───────── 교사: 카드 목록 ───────── */
const countUniv = (o) => Object.values(o || {}).filter((r) => r && String(r.univ || "").trim()).length;
const careerTxt = (c) => [c?.career?.major, c?.career?.track, c?.career?.field].filter(Boolean).join(" · ");

function renderList() {
  document.body.classList.remove("fullw");
  view.innerHTML = `
  <div class="listhead">
    <div><h1>${GRADE}학년 상담 카드</h1><p class="who" id="cnt"></p></div>
    <div class="row">
      <button class="btn pen" id="newBtn">+ 새 카드</button>
      <button class="btn pen" id="bulkBtn">개인번호 일괄 발급</button>
      <button class="btn ghost" id="impBtn">성적 자료 올리기 (엑셀·PDF)</button>
      <button class="btn ghost" id="impFinBtn" title="교사가 가진 지원 결과 파일과 카드의 차이를 보고 고칩니다">최종 수시 지원 결과 맞추기 (엑셀·PDF)</button>
      <button class="btn ghost" id="printAllBtn" title="모든 학생 카드를 입력한 내용 그대로 출력">반영 출력 (전체)</button>
      <button class="btn ghost" id="finAllBtn" title="반 전체의 최종 수시 지원 대학을 한 장에">최종 수시 지원 결과 출력 (전체)</button>
      <button class="btn ghost" id="blankBtn">빈 양식 인쇄</button>
    </div>
  </div>
  <div class="row" style="margin-bottom:12px"><input id="q" placeholder="카드 번호로 검색 (예: J003)" style="max-width:280px" aria-label="카드 번호로 검색">
    <select id="sortSel" style="max-width:220px" aria-label="정렬"><option value="comp">작성률 높은 순 (상담 순서)</option><option value="num">카드 번호 순</option><option value="upd">최근 수정 순</option></select></div>
  <div id="listBox"><p class="loading">불러오는 중…</p></div>
  <div class="privacy">
    <b>데이터 정리</b> — 학생·학부모에게 졸업과 동시에 모두 삭제한다고 안내했습니다. 졸업하면 모든 카드를 지워 주세요. 지운 카드는 되살릴 수 없습니다.
    <div class="row" style="margin-top:8px"><button class="btn ghost small" id="pwBtn">교사 비밀번호 바꾸기</button><button class="btn danger small" id="wipeBtn">모든 카드 삭제…</button></div>
  </div>`;

  const qy = query(collection(db, "cards"), orderBy("label"));
  const t = setTimeout(() => { const b = $("#listBox"); if (b) b.innerHTML = `<div class="empty">서버에 연결하지 못하고 있습니다. 인터넷 연결과 Firebase 설정을 확인하세요.</div>`; }, 10000);
  unsubs.push(onSnapshot(qy, (snap) => {
    clearTimeout(t);
    cards = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    drawList();
  }, (e) => { clearTimeout(t); $("#listBox").innerHTML = `<div class="empty">목록을 불러오지 못했습니다: ${esc(e.message)}</div>`; }));

  $("#q").addEventListener("input", drawList);
  $("#sortSel").addEventListener("change", drawList);
  $("#newBtn").addEventListener("click", newCardModal);
  $("#bulkBtn").addEventListener("click", bulkModal);
  $("#impBtn").addEventListener("click", () => openImport({ db, cards, openModal, closeModal, toast }));
  $("#impFinBtn").addEventListener("click", () => openImport({ db, cards, openModal, closeModal, toast, start: "fin" }));
  $("#blankBtn").addEventListener("click", () => doPrint(printCard(null)));
  $("#finAllBtn").addEventListener("click", () => {
    if (!cards.length) { toast("카드가 없습니다."); return; }
    const list = [...cards].sort((a, b) => String(a.who?.no || cardLabel(a)).localeCompare(String(b.who?.no || cardLabel(b)), "ko", { numeric: true }));
    doPrint(printFinalAll(list));
  });
  $("#printAllBtn").addEventListener("click", () => {
    if (!cards.length) { toast("카드가 없습니다."); return; }
    const list = [...cards].sort((a, b) => String(a.who?.no || cardLabel(a)).localeCompare(String(b.who?.no || cardLabel(b)), "ko", { numeric: true }));
    doPrint(list.map((c, i) => `<div style="${i ? "break-before:page" : ""}">${printCard(c, { teacher: true })}</div>`).join(""));
    toast(`${list.length}명의 카드를 입력한 내용 그대로 출력합니다. 인쇄 창에서 ‘PDF로 저장’을 고르면 파일로 저장됩니다.`);
  });
  $("#wipeBtn").addEventListener("click", wipeModal);
  $("#pwBtn").addEventListener("click", pwModal);
  $("#listBox").addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const c = cards.find((x) => x.id === b.dataset.id); if (!c) return;
    if (b.dataset.act === "open") openCard(c.id);
    if (b.dataset.act === "print") doPrint(printCard(c, { teacher: true }));
    if (b.dataset.act === "del") delModal(c);
    if (b.dataset.act === "num") reissueModal(c);
  });
}

function drawList() {
  const box = $("#listBox"); if (!box) return;
  const q = ($("#q")?.value || "").trim();
  const sort = $("#sortSel")?.value || "comp";
  const upd = (c) => tsDate(c.updatedAt)?.getTime() || 0;
  const rows = cards.filter((c) => !q || cardLabel(c).toUpperCase().includes(q.toUpperCase())) // 카드 번호로 검색
    .map((c) => ({ ...c, _cp: completion(c) }))
    .sort((a, b) => sort === "comp" ? b._cp.pct - a._cp.pct || b._cp.n - a._cp.n : sort === "upd" ? upd(b) - upd(a) : cardLabel(a).localeCompare(cardLabel(b)));
  $("#cnt").textContent = `카드 ${cards.length}장`;
  if (!cards.length) {
    box.innerHTML = `<div class="empty">아직 카드가 없습니다.<br>‘새 카드’를 눌러 학생마다 카드를 만들고 개인번호 안내문을 인쇄해 나눠 주세요.</div>`;
    return;
  }
  box.innerHTML = `<table class="list"><thead><tr><th>카드 번호 · 내신 총평균</th><th>작성률</th><th>희망</th><th>4년제</th><th>전문대</th><th>최종 수시</th><th>학부모</th><th>최근 수정</th><th></th></tr></thead><tbody>
  ${rows.map((c) => `<tr>
    <td class="num" style="white-space:nowrap"><b>${esc(cardLabel(c))}</b> <span class="navg sm" title="내신 총평균">${esc(c.g?.nAll || "-")}</span></td><td class="num"><span class="minimeter"><span style="width:${c._cp.pct}%"></span></span> ${c._cp.pct}%</td><td>${esc(careerTxt(c) || "-")}</td>
    <td class="num">${countUniv(c.s4)}</td><td class="num">${countUniv(c.s2)}</td>
    <td class="num">${countUniv(c.fin)}</td>
    <td><span class="chip ${c.pcheck?.choice || c.pcheck?.confirm ? "" : "dim"}">${esc(pcheckShort(c.pcheck))}</span></td>
    <td>${esc(hhmm(tsDate(c.updatedAt)))} ${c.updatedBy ? "· " + esc(ROLE_NAME[c.updatedBy] || "") : ""}</td>
    <td><div class="row">
      <button class="btn small" data-act="open" data-id="${esc(c.id)}">열기</button>
      <button class="btn ghost small" data-act="print" data-id="${esc(c.id)}" title="입력한 내용 그대로 출력">반영 출력</button>
      <button class="btn ghost small" data-act="num" data-id="${esc(c.id)}">번호 재발급</button>
      <button class="btn ghost small" data-act="del" data-id="${esc(c.id)}">삭제</button>
    </div></td></tr>`).join("")}
  </tbody></table>`;
}

function newCardBody(label) {
  return { label, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: "teacher", g: {}, mk: {}, career: {}, plan: {}, fin: {}, s4: {}, s2: {}, js: {} };
}
const nextLabel = () => "J" + String(Math.max(0, ...cards.map((c) => +String(c.label || "").slice(1) || 0)) + 1).padStart(3, "0");
const cardLabel = (c) => c?.label || "";

/* 개인번호 발급: 번호는 서버에 '되돌릴 수 없는 암호값'으로만 저장되고, 발급 안내문을 인쇄한 뒤에는 어디에도 남지 않습니다. */
async function issueNumbers(cardId, student, parent) {
  if (globalThis.__LOCAL_ISSUE__) return globalThis.__LOCAL_ISSUE__(cardId, student, parent);
  const token = await auth.currentUser.getIdToken();
  const r = await fetch("/api/issue", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ cardId, student, parent }),
  });
  const j = await r.json().catch(() => ({}));
  return r.ok ? { ok: true } : { error: j.error || "개인번호를 발급하지 못했습니다." };
}

function numberForm(title, label, submitText, onDone, cardId) {
  const body = openModal(title, `
    <form id="ncf" autocomplete="off">
      <p>카드 번호 <b style="font-size:18px">${esc(label)}</b></p>
      <div class="fg">
        <label class="field"><span>학생 개인번호 (6자리)</span><input name="sn" inputmode="numeric" maxlength="6" required pattern="\\d{6}" autocomplete="off" style="font-size:20px;letter-spacing:.12em"></label>
        <label class="field"><span>학부모 개인번호 (6자리)</span><input name="pn" inputmode="numeric" maxlength="6" required pattern="\\d{6}" autocomplete="off" style="font-size:20px;letter-spacing:.12em"></label>
      </div>
      <p class="note">선생님이 정한 방법으로 만든 6자리 번호를 넣으세요. 만드는 방법은 앱 어디에도 적혀 있지 않습니다.<br>
      <b>개인번호는 저장되지 않습니다.</b> 다음 화면에서 안내문을 인쇄(또는 PDF 저장)해 나눠 주세요. 인쇄를 마치거나 창을 닫으면 앱에서 지워지고 다시 볼 수 없습니다. 잃어버리면 ‘번호 재발급’을 하면 됩니다.</p>
      <div class="err" id="ncErr"></div>
      <button class="btn pen">${submitText}</button>
    </form>`);
  body.querySelector("#ncf").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button"); btn.disabled = true;
    const student = e.target.sn.value.replace(/\D/g, ""), parent = e.target.pn.value.replace(/\D/g, "");
    e.target.sn.value = ""; e.target.pn.value = "";
    const err = $("#ncErr");
    try {
      if (student.length !== 6 || parent.length !== 6) { err.textContent = "학생·학부모 개인번호를 6자리 숫자로 넣어 주세요."; return; }
      if (student === parent) { err.textContent = "학생 번호와 학부모 번호는 서로 달라야 합니다."; return; }
      const id = await onDone.before?.();
      const r = await issueNumbers(id || cardId, student, parent);
      if (r.error) { await onDone.undo?.(id); err.textContent = r.error; return; }
      showSlip([{ label, student, parent }]);
    } finally { btn.disabled = false; }
  });
}

function newCardModal() {
  const label = nextLabel();
  let ref = null;
  numberForm("새 상담 카드", label, "카드 만들고 번호 발급", {
    before: async () => { ref = doc(collection(db, "cards")); await setDoc(ref, newCardBody(label)); return ref.id; },
    undo: async () => { if (ref) await deleteDoc(ref).catch(() => {}); },
  });
}
function reissueModal(c) {
  numberForm("개인번호 재발급", cardLabel(c), "새로 발급", {}, c.id);
}

// 발급 안내문: 인쇄한 뒤 닫으면 번호는 어디에도 남지 않음
/* 개인번호 일괄 발급: 한 줄에 '학생번호 학부모번호' (로컬판은 뒤에 이름도 가능). 엑셀에서 열을 복사해 붙여 넣어도 됨 */
function bulkModal() {
  const body = openModal("개인번호 일괄 발급", `
    <p>한 줄에 한 학생씩 <b>학생 개인번호</b>와 <b>학부모 개인번호</b>(각 6자리)를 적거나, 엑셀에서 두 열을 복사해 붙여 넣으세요.${LOCAL ? " 세 번째 칸에 이름을 적으면 카드에 이름도 들어갑니다(로컬판)." : ""}</p>
    <textarea id="bulkTxt" autocomplete="off" spellcheck="false" style="min-height:220px;font:16px/1.6 ui-monospace,Menlo,monospace" placeholder="${LOCAL ? "학생번호 학부모번호 이름\n" : "학생번호 학부모번호\n"}"></textarea>
    <p class="note">줄마다 새 카드(K번호)가 만들어지고, 다 되면 안내문 전체를 한 번에 인쇄하거나 PDF 하나로 저장할 수 있습니다. <b>번호는 저장되지 않습니다.</b></p>
    <div class="err" id="bulkErr"></div>
    <div class="row"><button class="btn pen" id="bulkGo">카드 만들고 번호 발급</button></div>`);
  body.querySelector("#bulkGo").addEventListener("click", async () => {
    const btn = body.querySelector("#bulkGo"), err = body.querySelector("#bulkErr"), ta = body.querySelector("#bulkTxt");
    const lines = ta.value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const rows = [], bad = [];
    lines.forEach((l, i) => {
      const nums = l.match(/\d{6}/g) || [];
      const name = l.replace(/\d{6}/g, "").replace(/[\t,]/g, " ").trim();
      if (nums.length < 2 || nums[0] === nums[1]) bad.push(i + 1); else rows.push({ student: nums[0], parent: nums[1], name });
    });
    const all = rows.flatMap((r) => [r.student, r.parent]);
    if (new Set(all).size !== all.length) { err.textContent = "같은 번호가 두 번 이상 들어 있습니다. 확인해 주세요."; return; }
    if (bad.length) { err.textContent = `${bad.join(", ")}번째 줄을 확인하세요. 6자리 번호 두 개(서로 다른)가 있어야 합니다.`; return; }
    if (!rows.length) { err.textContent = "번호를 넣어 주세요."; return; }
    btn.disabled = true; ta.value = "";
    let n = Math.max(0, ...cards.map((c) => +String(c.label || "").slice(1) || 0));
    const done = [], fail = [];
    for (const r of rows) {
      btn.textContent = `만드는 중… ${done.length + fail.length + 1}/${rows.length}`;
      const label = "J" + String(++n).padStart(3, "0");
      const ref = doc(collection(db, "cards"));
      const body0 = newCardBody(label);
      if (LOCAL && r.name) body0.who = { name: r.name };
      await setDoc(ref, body0);
      const res = await issueNumbers(ref.id, r.student, r.parent);
      if (res.error) { await deleteDoc(ref).catch(() => {}); n--; fail.push(`${r.student}: ${res.error}`); continue; }
      done.push({ label, ...r });
    }
    rows.length = 0;
    if (!done.length) { btn.disabled = false; btn.textContent = "카드 만들고 번호 발급"; err.textContent = fail.join(" / "); return; }
    showSlip(done);
    if (fail.length) toast(`${fail.length}줄은 만들지 못했습니다(이미 쓰는 번호 등). 다시 확인해 주세요.`);
  });
}

function showSlip(list) {
  const body = openModal("개인번호 발급 안내문", `
    <p><b>이 화면을 닫으면 개인번호를 다시 볼 수 없습니다.</b> 지금 학생·학부모 휴대폰으로 문자를 보내거나 안내문을 인쇄하세요. (이전 번호는 더 이상 쓸 수 없습니다)</p>
    ${list.length === 1
      ? list.map((x) => `<div class="codes"><div class="code">학생 개인번호<b>${esc(x.student)}</b><small>카드 ${esc(x.label)}</small></div><div class="code">학부모 개인번호<b>${esc(x.parent)}</b><small>카드 ${esc(x.label)}</small></div></div>`).join("")
      : `<p><b>${list.length}명</b>의 번호를 발급했습니다. 아래 버튼으로 안내문 전체를 한 번에 인쇄하거나 PDF 파일 하나로 저장하세요.</p>
         <div class="scroll" style="max-height:40vh;overflow:auto"><table class="pre"><thead><tr><th>카드</th>${LOCAL ? "<th>이름</th>" : ""}<th>학생 개인번호</th><th>학부모 개인번호</th></tr></thead>
         <tbody>${list.map((x) => `<tr><td>${esc(x.label)}</td>${LOCAL ? `<td>${esc(x.name || "")}</td>` : ""}<td>${esc(x.student)}</td><td>${esc(x.parent)}</td></tr>`).join("")}</tbody></table></div>`}
    <div class="row" style="margin-bottom:10px">${list.length === 1 ? `<button class="btn ghost" id="smsStu">학생 문자 내용 복사</button><button class="btn ghost" id="smsPar">학부모 문자 내용 복사</button>` : ""}</div>
    <div class="row"><button class="btn pen" id="slipPrint">안내문 인쇄 · PDF 저장</button><button class="btn ghost" id="slipDone">보냈습니다 · 닫기</button></div>
    <p class="note">인쇄(또는 PDF 저장)를 마치거나 닫으면 개인번호는 앱에서 지워져 다시 볼 수 없습니다.</p>`);
  const site = LOCAL ? "선생님 컴퓨터의 상담 카드 로컬판" : location.origin;
  const sms = (who, num) => `[${EXAM_YEAR} 대입 상담 카드] ${who} 개인번호: ${num}\n접속: ${site}\n‘${who}입니까?’를 고르고 번호를 입력하세요. 번호는 앱에 저장되지 않으니 이 문자를 지우지 마시고, 다른 사람에게 알려 주지 마세요.${who === "학부모" ? " 학부모 번호로는 보기만 할 수 있습니다." : ""}`;
  const copy = (t, what) => navigator.clipboard?.writeText(t).then(() => toast(`${what} 문자 내용을 복사했습니다. 문자 앱에 붙여넣어 보내세요.`), () => toast("복사하지 못했습니다."));
  body.querySelector("#smsStu")?.addEventListener("click", () => copy(sms("학생", list[0].student), "학생"));
  body.querySelector("#smsPar")?.addEventListener("click", () => copy(sms("학부모", list[0].parent), "학부모"));
  // 인쇄·저장을 마치거나 닫으면: 창·인쇄 내용·목록·복사해 둔 문자까지 모두 지움
  const wipe = (msg) => {
    closeModal(); $("#print").innerHTML = ""; list.length = 0;
    try { navigator.clipboard?.writeText(" ").catch(() => {}); } catch {}
    toast(msg);
  };
  body.querySelector("#slipPrint").addEventListener("click", () => doPrint(printSlips(list, site), () => wipe("안내문을 인쇄(저장)했습니다. 개인번호는 앱에서 모두 지워졌습니다.")));
  body.querySelector("#slipDone").addEventListener("click", () => wipe("개인번호는 앱에서 모두 지워졌습니다."));
  $("#modalClose").addEventListener("click", () => { $("#print").innerHTML = ""; list.length = 0; }, { once: true });
}

async function deleteCardDeep(id) {
  const hs = await getDocs(collection(db, "cards", id, "history"));
  for (let i = 0; i < hs.docs.length; i += 400) {
    const b = writeBatch(db);
    hs.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref));
    await b.commit();
  }
  await deleteDoc(doc(db, "cards", id));
  if (globalThis.__LOCAL_ISSUE__) await globalThis.__LOCAL_ISSUE__(id, null, null);
  else {
    const token = await auth.currentUser.getIdToken();
    await fetch("/api/issue", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ cardId: id, remove: true }) }).catch(() => {});
  }
}

function delModal(c) {
  const body = openModal("카드 삭제", `
    <p><b>카드 ${esc(cardLabel(c))}</b>와 변경 기록, 개인번호를 모두 지웁니다. 되살릴 수 없습니다.</p>
    <button class="btn danger" id="goDel">삭제</button>`);
  body.querySelector("#goDel").addEventListener("click", async () => {
    await deleteCardDeep(c.id); closeModal(); toast("삭제했습니다.");
  });
}

function pwModal() {
  const body = openModal("교사 비밀번호 바꾸기", `
    <form id="pwf" autocomplete="off">
      <label class="field"><span>지금 비밀번호</span><input type="password" name="cur" required minlength="8" autocomplete="current-password"></label>
      <label class="field"><span>새 비밀번호 (8자 이상)</span><input type="password" name="n1" required minlength="8" autocomplete="new-password"></label>
      <label class="field"><span>새 비밀번호 한 번 더</span><input type="password" name="n2" required minlength="8" autocomplete="new-password"></label>
      <div class="err" id="pwErr"></div><button class="btn pen">바꾸기</button></form>`);
  body.querySelector("#pwf").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    if (f.n1.value !== f.n2.value) { $("#pwErr").textContent = "새 비밀번호가 서로 다릅니다."; return; }
    const j = await teacherApi({ password: f.cur.value, newPassword: f.n1.value });
    if (j.error) { $("#pwErr").textContent = j.error; return; }
    closeModal(); toast("교사 비밀번호를 바꿨습니다.");
  });
}

function wipeModal() {
  const body = openModal("모든 카드 삭제", `
    <p>카드 ${cards.length}장과 변경 기록을 모두 지웁니다. 되살릴 수 없습니다. 계속하려면 <b>삭제</b>라고 입력하세요.</p>
    <div class="row"><input id="wipeTxt" style="max-width:200px"><button class="btn danger" id="goWipe">모두 삭제</button></div>`);
  body.querySelector("#goWipe").addEventListener("click", async () => {
    if ($("#wipeTxt").value.trim() !== "삭제") { toast("‘삭제’라고 입력해야 지워집니다."); return; }
    for (const c of [...cards]) await deleteCardDeep(c.id);
    closeModal(); toast("모든 카드를 삭제했습니다.");
  });
}

/* ───────── 카드 편집 ───────── */
// 학생 번호로 들어오면 카드 전체 작성, 학부모 번호로 들어오면 보기만 (학부모 확인·학부모 의견 칸만 작성)
function memberKeys(role) {
  if (role === "parent") return ["pcheck", ...ROUNDS.map((n) => `c${n}_par`)];
  return ["g", "mk", "career", "plan", "fin", "s4", "s2", "js", ...(LOCAL ? ["who"] : []), ...ROUNDS.flatMap((n) => [`c${n}_stu`, `c${n}_match`])];
}
function canWrite(k) {
  if (isExample(k)) return false;
  if (k.startsWith("pcheck")) return ctx.role === "parent"; // 학부모 확인은 학부모만
  if (ctx.role === "teacher") return true;
  return memberKeys(ctx.role).includes(k.split(".")[0]);
}
const ro = (k) => (canWrite(k) ? "" : "readonly");
const inp = (k, label, extra = "", cls = "") =>
  `<label class="${cls}">${label}<input data-k="${k}" ${extra} ${ro(k)} autocomplete="off"></label>`;
const seg = (k, opts) =>
  `<div class="seg" data-k="${k}" role="group">${opts.map((o) => `<button type="button" data-v="${esc(o)}" aria-pressed="false" ${canWrite(k) ? "" : "disabled"}>${esc(o)}</button>`).join("")}</div>`;
const num = 'inputmode="decimal"';

// 2쪽(4년제)·3쪽(전문대) 끝의 학부모 확인 (큰 화면으로 작성)
function pcheckHTML(k) {
  const me = ctx.role === "parent";
  return `<div class="pcheck" style="margin-top:16px"><p class="grp">학부모 확인 <small>${me ? "위 내용을 보신 뒤 체크해 주세요" : "학부모만 체크할 수 있습니다"}</small></p>
      ${seg(`pcheck.${k}.confirm`, PCONFIRM)}
      <div style="margin-top:10px">${seg(`pcheck.${k}.choice`, PCHOICE)}</div></div>`;
}

function careerHTML() {
  return `<section class="blk" id="sec-career"><h2>진로 희망</h2>
    <div class="fg">
      ${inp("career.field", "진로 희망 분야 (예: 간호·보건, 소프트웨어 개발)", "", "w2")}
      ${inp("career.major", "희망 학과", "", "w2")}
    </div>
    <div style="margin-top:10px;font-size:13px;color:var(--mute)">희망 계열${seg("career.track", TRACKS)}</div>
    <div class="fg" style="margin-top:8px">${inp("career.art", "예체능이면 분야 (예: 실용음악, 체육, 디자인)", "", "w2")}</div>
    <h3 style="margin:20px 0 8px">재수 생각</h3>
    <div style="font-size:13px;color:var(--mute)">재수 가능 여부${seg("plan.retake", RETAKE)}</div>
    <div class="fg">${inp("plan.line", "이 대학 라인 이하면 재수하겠다 (예: ○○대·△△대 라인 아래면 재수)", "", "w2")}</div>
    <div class="notes" style="margin-top:10px"><label>재수에 대한 생각 · 마음<textarea data-k="plan.mind" ${ro("plan")} style="min-height:90px"></textarea></label></div>
    <h3 style="margin:20px 0 8px">전문대 진학</h3>
    <div style="font-size:13px;color:var(--mute)">전문대 진학 가능 여부${seg("plan.jc", JCOK)}</div>
    <div class="notes" style="margin-top:10px"><label>전문대 진학에 대한 생각<textarea data-k="plan.jcmind" ${ro("plan")} style="min-height:90px"></textarea></label></div>
  </section>`;
}

function mockRows(mk) {
  const list = Object.entries(mk || {}).sort((a, b) => (a[1]?.order || 0) - (b[1]?.order || 0));
  if (!list.length) return `<tr><td colspan="${MOCK_KEYS.length + 2}" style="color:var(--mute);padding:14px">아직 모의고사 성적이 없습니다. 교사가 성적 자료를 올리거나 ‘+ 모의고사 추가’로 직접 적으세요.</td></tr>`;
  return list.map(([id]) => `<tr>
    <td><input data-k="mk.${id}.name" ${ro("mk")} style="min-width:9em"></td>
    ${MOCK_KEYS.map((f) => `<td><input data-k="mk.${id}.${f}" ${num} ${ro("mk")} style="width:4.2em;text-align:center"></td>`).join("")}
    <td>${canWrite("mk") ? `<button class="btn ghost small" data-delmock="${esc(id)}" aria-label="이 시험 삭제">삭제</button>` : ""}</td></tr>`).join("");
}

function gradesHTML() {
  return `
  <section class="blk" id="sec-grade"><h2>성적 <small>교사가 성적 자료를 올리면 자동으로 채워집니다</small></h2>
    <div class="gridg">${NAESIN.map(([k, l]) => `<div class="gbox"><b>${l}</b><input data-k="g.${k}" ${num} ${ro("g")} aria-label="${l}"></div>`).join("")}</div>
    <h3 style="margin:18px 0 8px">모의고사 <small style="font-weight:400;color:var(--mute)">시험마다 한 줄씩 쌓입니다</small></h3>
    <div class="scroll"><table class="pre mock">
      <thead><tr><th rowspan="2">시험</th>${MOCK.map((m) => `<th colspan="${m.p ? 2 : 1}">${m.sub}</th>`).join("")}<th rowspan="2"></th></tr>
      <tr>${MOCK.map((m) => m.p ? "<th>등급</th><th>백분위</th>" : "<th>등급</th>").join("")}</tr></thead>
      <tbody id="mockBody"></tbody></table></div>
    ${canWrite("mk") ? `<button class="btn ghost small" id="addMock" style="margin-top:8px">+ 모의고사 추가</button>` : ""}
  </section>`;
}

function susiEntry(key, i) {
  const c = SUSI[key], p = `${key}.r${i}`;
  return `<details class="ent ${i === 0 ? "exent" : ""}" ${i === 1 ? "open" : ""}>
    <summary><span class="no" ${key === "s4" && i > S4_MAIN ? 'style="font-size:14px"' : ""}>${slotLabel(key, i)}</span><span class="sum blank" id="sum-${key}-${i}">${i === 0 ? `예시 · ${esc(EX_CARD[key].r0.univ)} · ${esc(EX_CARD[key].r0.major)} (눌러서 보기)` : "아직 비어 있음"}</span><span class="chip" id="chip-${key}-${i}"></span></summary>
    <div class="entbody">
      <p class="grp">기본 정보</p>
      <div class="fg">
        ${inp(`${p}.univ`, c.univLabel, "", "w2")}
        <div class="w2" style="display:grid;gap:3px;font-size:13px;color:var(--mute)">전형 구분${seg(`${p}.type`, c.types)}</div>
        ${inp(`${p}.detail`, "전형유형 (세부전형명)")}
        ${inp(`${p}.college`, "단과대학")}
        ${inp(`${p}.major`, "모집단위 (학과)")}
      </div>
      <p class="grp">입시 결과</p>
      <div class="fg">
        ${inp(`${p}.q1`, "모집인원 · 작년", num)}${inp(`${p}.q0`, "모집인원 · 올해", num)}
        ${inp(`${p}.c2`, "경쟁률 · 재작년")}${inp(`${p}.c1`, "경쟁률 · 작년")}
        ${inp(`${p}.f2`, "충원률/충원합격 · 재작년")}${inp(`${p}.f1`, "충원률/충원합격 · 작년")}
        ${inp(`${p}.gm`, "합격자 등급 · 내 등급", num)}${inp(`${p}.g1`, "합격자 등급 · 작년")}${inp(`${p}.g2`, "합격자 등급 · 재작년")}
      </div>
      <p class="grp">평가 방법</p>
      <div class="fg">${inp(`${p}.exam`, `대학별 고사일 (${c.examHint})`, "", "w2")}</div>
      ${["a", "b"].map((st) => `<div class="stage"><span>${st === "a" ? "일괄합산/1단계" : "2단계"}</span>
        ${c.pct.map(([f, l]) => `<label>${l} %<input data-k="${p}.${st}_${f}" ${num} ${ro(p)}></label>`).join("")}</div>`).join("")}
      <div class="fg">${inp(`${p}.subj`, "학생부 반영 교과", "", "w2")}${inp(`${p}.min`, "수능 최저 기준", "", "w2")}</div>
      <p class="grp">지원 전략</p>
      ${seg(`${p}.strat`, STRAT)}
      <div class="tools">
        <a class="btn ghost small" id="req-${key}-${i}" href="https://www.google.com/search?q=${encodeURIComponent("입학처 " + EXAM_YEAR + " 수시 모집요강")}" target="_blank" rel="noopener noreferrer">입학처 모집요강 검색 ↗</a>
      </div>
    </div></details>`;
}

function jsEntry(i) {
  const p = `js.r${i}`, gun = i === 0 ? "가" : JS_GUN[i - 1];
  return `<details class="ent ${i === 0 ? "exent" : ""}" ${i === 1 ? "open" : ""}>
    <summary><span class="no">${i === 0 ? "0" : gun}</span><span class="sum blank" id="sum-js-${i}">${i === 0 ? `예시 · ${esc(EX_CARD.js.r0.univ)} · ${esc(EX_CARD.js.r0.major)} (눌러서 보기)` : `${gun}군 · 아직 비어 있음`}</span><span class="chip" id="chip-js-${i}"></span></summary>
    <div class="entbody">
      <div class="fg">${inp(`${p}.univ`, `${gun}군 대학`, "", "w2")}${inp(`${p}.college`, "단과대학")}${inp(`${p}.major`, "모집단위 (학과)")}</div>
      <p class="grp">입시 결과</p>
      <div class="fg">
        ${inp(`${p}.q2`, "모집인원 · 재작년", num)}${inp(`${p}.q1`, "모집인원 · 작년", num)}
        ${inp(`${p}.c2`, "경쟁률 · 재작년")}${inp(`${p}.c1`, "경쟁률 · 작년")}
        ${inp(`${p}.f2`, "충원률 · 재작년")}${inp(`${p}.f1`, "충원률 · 작년")}
        ${inp(`${p}.p2`, "합격자 백분위 · 재작년", num)}${inp(`${p}.p1`, "합격자 백분위 · 작년", num)}
      </div>
      <div style="margin-top:8px;font-size:13px;color:var(--mute)">백분위 기준${seg(`${p}.pb`, PBASIS)}</div>
      <p class="grp">평가 방법</p>
      <div class="fg">
        ${inp(`${p}.exam`, "고사 일정 (면접/실기)")}
        ${inp(`${p}.csat`, "평가 비율 · 수능 %", num)}${inp(`${p}.etc`, "평가 비율 · 기타 (예: 실기 30%)")}
        ${inp(`${p}.method`, "과목 반영 방법", "", "w2")}
      </div>
      <p class="grp">합격 예측</p>
      ${seg(`${p}.pred`, PRED)}
      <div class="tools" hidden></div>
    </div></details>`;
}

const finEntry = (r) => {
    const p = `fin.${r.id}`;
    return `<details class="ent ${r.no === 0 ? "exent" : ""}" ${r.no === 1 ? "open" : ""}><summary><span class="no">${r.no}</span><span class="sum blank" id="sum-fin-${r.id}">아직 비어 있음</span><span class="chip" id="chip-fin-${r.id}"></span></summary>
    <div class="entbody">
      <div class="fg">${inp(`${p}.univ`, "대학", "", "w2")}${inp(`${p}.type`, "전형")}${inp(`${p}.major`, "모집단위 (학과)")}
        ${inp(`${p}.quota`, "최종 모집인원", num)}${inp(`${p}.comp`, "최종 경쟁률 (예: 12.4)")}</div>
      <p class="grp">지원 전략</p>${seg(`${p}.strat`, STRAT)}
      <div class="fg">${inp(`${p}.exam`, "면접·실기·논술 일정", "", "w2")}${inp(`${p}.ann`, "합격자 발표일")}${inp(`${p}.wait`, "예비번호 (몇 번)")}</div>
      <p class="grp">합격자 발표 결과</p>${seg(`${p}.res`, RESULT)}
      <p class="grp">불참</p>${seg(`${p}.absent`, ABSENT)}
    </div></details>`;
};
function finHTML() {
  const row = finEntry;
  return `<section class="blk" id="sec-fin"><h2>최종 수시 지원 결과(지원전, 지원후) <small>상담 때 대학과 실제 원서 낸 대학이 다를 수 있어 따로 적습니다</small></h2>
    <div class="tools" style="margin:0 0 10px"><span id="finSum" class="note" style="margin:0"></span></div>
    ${FIN_GROUPS.map((g) => `<h3 style="margin:16px 0 8px">${g.title} <small style="font-weight:400;color:var(--mute)">${g.key === "j" ? "개수 제한 없음 · 칸이 모자라면 계속 이어집니다" : g.n + "칸"}</small></h3>
      <div id="finlist-${g.key}">${Array.from({ length: (g.key === "j" ? finJCount(cur.fin, true) : g.n) + 1 }, (_, i) => row({ id: `${g.key}${i}`, group: g.key, no: i })).join("")}</div>`).join("")}
    <p class="note" style="margin-top:16px">※ ${FIN_WAIT_NOTE}</p>
    <p class="grp">모두 떨어진 경우</p>${seg("fin.after", AFTER)}</section>`;
}

function roundsHTML() {
  return `<section class="blk" id="sec-notes"><h2>상담 기록 <small>1차 · 2차 · 3차</small></h2>
  ${ROUNDS.map((n) => `<details class="ent" ${n === 1 ? "open" : ""}>
    <summary><span class="no">${n}차</span><span class="sum blank" id="sum-c${n}">아직 기록 없음</span><span class="chip" id="chip-c${n}"></span></summary>
    <div class="entbody">
      <div class="fg" style="max-width:420px">${inp(`c${n}_date`, "상담일", 'type="date"')}</div>
      <div style="margin-top:10px;font-size:13px;color:var(--mute)">학생 의견과 학부모 의견이 얼마나 일치하나요?${seg(`c${n}_match`, MATCH)}</div>
      <div class="notes" style="margin-top:12px">
      ${NOTES.map(([f, l, who]) => { const k = `c${n}_${f}`; return `<label>${l} <small>${canWrite(k) ? "" : `(${ROLE_NAME[who]}가 작성)`}</small><textarea data-k="${k}" ${ro(k)}></textarea></label>`; }).join("")}
      </div>
    </div></details>`).join("")}
  </section>`;
}

function historyHTML() {
  return `<section class="blk" id="sec-hist"><h2>변경 기록 <small>바뀐 내용이 모두 쌓입니다 · 최근 200건</small></h2>
    <div class="scroll"><table class="pre hist"><thead><tr><th>언제</th><th>누가</th><th>항목</th><th>이전</th><th>바뀐 값</th>${ctx.role === "teacher" ? "<th></th>" : ""}</tr></thead>
    <tbody id="histBody"><tr><td colspan="6" style="color:var(--mute)">불러오는 중…</td></tr></tbody></table></div>
  </section>`;
}

function openCard(id) {
  moreRows.s2 = 0; moreRows.j = 0;
  clearSubs(); closeModal();
  ctx.cardId = id; pending = {}; inflight = {}; cur = {}; mockSig = "";
  const t = ctx.role === "teacher";
  if (!t) curTab = "pg-1"; // 학생·학부모는 늘 1쪽(안내 사항)부터
  window.scrollTo(0, 0);
  view.innerHTML = `
  ${t ? `<div style="margin-bottom:12px"><button class="btn ghost small" id="backBtn">← 목록</button></div>
  <button class="btn pen fab" id="recBtn" title="어느 화면에서나 상담 기록을 추가">✎ 상담 기록 추가</button>` : ""}
  <article class="card">
    <div class="cardhead">
      <div>
        <h1>${esc(cardTitle(EXAM_YEAR, GRADE))}</h1>
        <div class="idline" style="margin-top:10px">카드 번호 <b style="color:var(--pen);font-size:18px" id="cardLabel"></b> <span class="navg" id="nAllChip"></span>
           <span class="note" id="pSeen"></span></div>
      </div>
      <div style="display:grid;gap:8px;justify-items:end">
        <div class="status"><span class="dot off" id="dot"></span><span id="conn">연결 중…</span></div>
        <div class="status" id="saveSt"></div>
        <div class="row">
          <button class="btn pen" id="printBtn" title="입력한 내용 그대로 출력 (PDF로 저장도 가능)">반영 출력</button>
          <button class="btn ghost" id="finPrintBtn" title="최종 수시 지원 대학만 따로 출력">최종 수시 지원 결과 출력</button>
          ${t ? `<button class="btn ghost" id="finImpBtn" title="교사 파일과 비교해 다른 점을 고칩니다">지원 결과 파일로 맞추기</button>` : ""}
          <button class="btn ghost" id="printBlank">빈 양식 인쇄</button>
        </div>
      </div>
    </div>
    ${ctx.role === "parent" ? `<p class="notice">학부모 개인번호로 들어오셨습니다. 학생이 작성한 내용은 <b>보기만</b> 할 수 있습니다. 2쪽·3쪽 아래 ‘학부모 확인’과 상담 기록의 ‘학부모 의견’ 칸만 작성할 수 있습니다.</p>` : ""}
    <div class="navrow">
    <nav class="secnav scroll pagenav" aria-label="쪽">${PAGE_TITLES.map((t, i) => `<a href="#pg-${i + 1}">${t}</a>`).join("")}<a href="#sec-hist">변경 기록</a></nav>
    <nav class="secnav scroll listnav" aria-label="구역">
      <a href="#sec-guide">안내 사항</a><a href="#sec-career">진로</a><a href="#sec-grade">성적</a><a href="#sec-s4">수시 4년제</a><a href="#sec-s2">수시 전문대</a><a href="#sec-notes">상담 기록</a><a href="#sec-fin">최종 수시 지원 결과</a><a href="#sec-hist">변경 기록</a>
    </nav>
    <div class="modebar"><b>작성 방식</b>
      <div class="seg" id="modeSeg"><button type="button" data-v="table" aria-pressed="false">표로 작성 (인쇄물 양식 그대로)</button><button type="button" data-v="list" aria-pressed="false">큰 화면으로 작성</button></div></div>
    </div>
    <section class="blk" id="sec-guide"><h2>안내 사항 <small>작성 전에 꼭 읽어 주세요</small></h2>
      <div class="comp"><div class="meter" aria-hidden="true"><span id="compBar"></span></div><p id="compTxt"></p></div>
      <div class="guide">${guideHTML(`<a href="${ADIGA}" data-adiga="" target="_blank" rel="noopener noreferrer">대학어디가</a>`)}</div>
      <p class="note">화면 맨 위 <b>‘대학어디가 (새 창)’</b> 버튼을 누르면 대학어디가가 <b>새 창</b>으로 열립니다. Windows 키 + ← / → 로 두 창을 나란히 놓고 보면서 입력하세요.</p>
    </section>
    <div id="cardBody"></div>
    ${historyHTML()}
  </article>`;

  $("#recBtn")?.addEventListener("click", recordModal);
  $("#backBtn")?.addEventListener("click", async () => { await flushNow(); clearSubs(); document.body.classList.remove("fullw"); renderList(); });
  $("#finPrintBtn").addEventListener("click", () => doPrint(printFinal(liveCard())));
  $("#finImpBtn")?.addEventListener("click", () => openImport({ db, cards: [{ ...liveCard(), id: ctx.cardId }], openModal, closeModal, toast, start: "fin" }));
  $("#printBtn").addEventListener("click", () => doPrint(printCard(liveCard(), { teacher: ctx.role === "teacher" }))); // 반영 출력: 방금 입력한 내용까지
  $("#printBlank").addEventListener("click", () => doPrint(printCard(null)));
  // 탭은 누르는 순간 바뀜 (자동 저장 표시가 바뀌며 화면이 살짝 밀려도 놓치지 않게)
  const tabGo = (e) => {
    const a = e.target.closest("a"); if (!a || cardMode !== "table") return;
    e.preventDefault(); showTab(a.getAttribute("href").slice(1)); window.scrollTo(0, 0);
  };
  $(".pagenav").addEventListener("pointerdown", tabGo);
  $(".pagenav").addEventListener("click", tabGo);
  $("#modeSeg").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    cardMode = b.dataset.v; try { localStorage.setItem("card-mode", cardMode); } catch {}
    renderBody();
  });
  renderBody();

  const ref = doc(db, "cards", id);
  let first = true;
  const slow = setTimeout(() => setConn(false, "서버 응답이 늦어지고 있습니다 — 입력한 내용은 연결되면 저장됩니다"), 10000);
  unsubs.push(onSnapshot(ref, (snap) => {
    clearTimeout(slow);
    if (!snap.exists()) { view.innerHTML = `<div class="empty">카드를 찾을 수 없습니다. 담당 선생님께 문의하세요.</div>`; return; }
    cur = snap.data();
    $("#cardLabel").textContent = cardLabel(cur);
    if (cardMode === "table" && structSig(cur) !== formSig) renderBody();
    drawMock(cur.mk);
    drawS2();
    if (first && ctx.role === "parent" && !snap.metadata.fromCache)
      updateDoc(ref, { "pcheck.lastSeen": serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: "parent" }).catch(() => {});
    applyData(cur, !first && !snap.metadata.hasPendingWrites);
    if (first && !snap.metadata.fromCache) restoreDraft();
    first = false;
    setConn(!snap.metadata.fromCache, snap.metadata.fromCache ? "오프라인 — 연결되면 저장됩니다" : "실시간 연결됨");
  }, (e) => { clearTimeout(slow); setConn(false, "카드를 열 수 없습니다: " + e.message); }));

  const hq = query(collection(db, "cards", id, "history"), orderBy("at", "desc"), limit(200));
  unsubs.push(onSnapshot(hq, (snap) => drawHistory(snap.docs.map((d) => d.data())),
    () => { const b = $("#histBody"); if (b) b.innerHTML = `<tr><td colspan="6">변경 기록을 불러오지 못했습니다.</td></tr>`; }));
}

// 표로 작성: 위쪽 탭으로 한 구역씩 한 화면에
let curTab = (() => { try { return localStorage.getItem("card-tab"); } catch { return null; } })() || "pg-1";
function showTab(id) {
  if (!document.getElementById(id)) id = "pg-1";
  curTab = id; try { localStorage.setItem("card-tab", id); } catch {}
  document.querySelectorAll(".card.tabbed section.blk").forEach((s) => s.classList.toggle("on", s.id === id));
  document.querySelectorAll(".pagenav a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#" + id));
}

// 작성 방식: 표(종이 양식처럼) / 큰 화면으로 작성
let cardMode = (() => { try { return localStorage.getItem("card-mode"); } catch { return null; } })() || (innerWidth < 700 ? "list" : "table");
function renderBody() {
  const box = $("#cardBody"); if (!box) return;
  $("#modeSeg").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === cardMode)));
  box.innerHTML = cardMode === "table" ? tableBodyHTML() : listBodyHTML();
  const tabbed = cardMode === "table";
  document.body.classList.toggle("fullw", tabbed);
  $(".card")?.classList.toggle("tabbed", tabbed);
  if (tabbed) showTab(curTab);
  $("#addMock")?.addEventListener("click", addMockModal);
  $("#addS2")?.addEventListener("click", addS2);
  mockSig = "";
  drawMock(cur.mk || {});
  drawS2();
  applyData(cur, false);
  for (const [k, v] of Object.entries(pending)) box.querySelectorAll(`[data-k="${k}"]`).forEach((el) => { if (!el.classList.contains("seg")) el.value = v; });
  refreshSummaries();
}

/* ───────── 표로 작성: 인쇄물(PDF)과 똑같은 쪽에 입력칸만 넣음 ───────── */
// 화면에서도 인쇄 양식 서식(.pp)을 그대로 쓰도록 한 번만 넣어 둠
function ensureFormCss() {
  if (document.getElementById("formCss")) return;
  const st = document.createElement("style"); st.id = "formCss";
  st.textContent = FORM_CSS.replace(/@page\{[^}]*\{[^}]*\}[^}]*\}/, "");
  document.head.appendChild(st);
}
let formSig = "";
const structSig = (d) => Object.keys(d?.mk || {}).sort().join(",");
function tableBodyHTML() {
  ensureFormCss();
  formSig = structSig(cur);
  let seen = false; try { seen = localStorage.getItem("guide-seen") === "1"; localStorage.setItem("guide-seen", "1"); } catch {}
  const pages = formPages(cur, { canWrite, guideOpen: !seen, teacher: ctx.role === "teacher" }); // 처음엔 안내 사항을 펼쳐 보여 주고, 다음부터는 접어 둠
  return pages.map((p, i) => `<section class="blk fsheet" id="pg-${i + 1}"><div class="pp edit">${p}</div></section>`).join("");
}

function listBodyHTML() {
  return `
    ${careerHTML()}
    ${gradesHTML()}
    <p class="mix" style="margin-top:22px"><b>${esc(STRAT_REC_TXT)}</b><br><span id="stratMix">지금: 아직 고른 전략이 없습니다</span></p>
    <p class="warn" id="stratWarn" hidden></p>
    ${["s4", "s2"].map((k) => `<section class="blk" id="sec-${k}"><h2>${SUSI[k].title} <small>${k === "s4" ? "6곳 + 6회 제한 밖(+α)" : "개수 제한 없음"}</small></h2>
      <p class="note" style="margin:0 0 10px">${k === "s4" ? "6곳까지 + 6회 제한 밖 대학(+α)" : "수시 1차 · 개수 제한 없음 · 합격하면 정시 지원 불가"} — 자세한 내용은 <a href="#sec-guide">안내 사항</a></p>
      ${susiEntry(k, 0)}
      <div id="ents-${k}">${Array.from({ length: slotCount(k, cur[k], true) }, (_, i) => {
        const h = susiEntry(k, i + 1);
        return k === "s4" && i === S4_MAIN ? `<p class="grp" style="margin:18px 0 8px">+α · 6회 제한 밖 대학</p>
          <p class="note" style="margin:0 0 10px">${EXEMPT.map(([g, l]) => `<b>${esc(g)}</b> ${esc(l)}`).join(" · ")}. 해마다 바뀔 수 있으니 모집요강으로 다시 확인하세요.</p>` + h : h;
      }).join("")}</div>
      ${k === "s2" ? `<p class="note">전문대는 개수 제한이 없습니다. 마지막 칸을 쓰면 빈 칸이 자동으로 하나 더 생깁니다.</p>` : ""}
      ${pcheckHTML(k)}</section>`).join("")}
    ${roundsHTML()}
    ${finHTML()}
`;
}

function drawMock(mk) {
  if (!$("#mockBody")) return;
  const sig = Object.keys(mk || {}).sort().join(",");
  if (sig === mockSig && $("#mockBody").children.length) return;
  mockSig = sig;
  $("#mockBody").innerHTML = mockRows(mk);
}

// 전문대(수시·최종) 칸: 마지막 칸에 내용이 들어가면 빈 칸을 하나 더 붙임 (두 작성 방식 모두)
function drawS2() { ensureSpare(); }
// [+ 칸 더 추가] 로 늘린 빈 칸 수 (카드를 열 때마다 0부터)
const moreRows = { s2: 0, j: 0 };
function addMoreBtns() {
  if (!canWrite) return;
  for (const [sel, k] of [["#t-s2", "s2"], ["#ents-s2", "s2"], ["#t-fin-j", "j"], ["#finlist-j", "j"]]) {
    const el = $(sel);
    if (!el || el.nextElementSibling?.dataset?.more) continue;
    el.insertAdjacentHTML("afterend", `<button type="button" class="btn ghost small no-print" data-more="${k}" style="margin:6px 0">+ 전문대 칸 5개 더 추가</button>`);
  }
}
function ensureSpare() {
  const ed = { canWrite, teacher: ctx.role === "teacher" };
  const s2need = slotCount("s2", liveObj("s2"), true) + moreRows.s2, jneed = finJCount(liveObj("fin"), true) + moreRows.j;
  addMoreBtns();
  let added = false;
  const t2 = $("#t-s2");
  if (t2) {
    const have = t2.querySelectorAll("tbody[data-slot]").length - 1;
    for (let j = have + 1; j <= s2need; j++) { t2.insertAdjacentHTML("beforeend", susiRow(cur, "s2", j, ed)); added = true; }
  }
  const tj = $("#t-fin-j");
  if (tj) {
    const have = tj.querySelectorAll("tr[data-slot]").length - 1;
    for (let j = have + 1; j <= jneed; j++) { tj.tBodies[0].insertAdjacentHTML("beforeend", finRow(cur, "j", j, ed)); added = true; }
  }
  const e2 = $("#ents-s2");
  if (e2) {
    const have = e2.querySelectorAll("details.ent").length;
    for (let j = have + 1; j <= s2need; j++) { e2.insertAdjacentHTML("beforeend", susiEntry("s2", j)); added = true; }
  }
  const ej = $("#finlist-j");
  if (ej) {
    const have = ej.querySelectorAll("details.ent").length - 1;
    for (let j = have + 1; j <= jneed; j++) { ej.insertAdjacentHTML("beforeend", finEntry({ id: `j${j}`, group: "j", no: j })); added = true; }
  }
  if (added) applyData(cur, false);
}
function addS2() {
  ensureSpare(); return;
  const n = $("#ents-s2").querySelectorAll("details.ent").length + 1;
  queueMany({ [`s2.r${n}.univ`]: "" });
  $("#ents-s2").insertAdjacentHTML("beforeend", susiEntry("s2", n));
  const d = $("#ents-s2").lastElementChild; d.open = true; d.querySelector("input")?.focus();
}

// 교사: 어느 화면에서나 상담 기록(1·2·3차) 추가·수정
function recordModal() {
  const firstEmpty = ROUNDS.find((n) => !liveVal(`c${n}_tea`) && !liveVal(`c${n}_memo`) && !liveVal(`c${n}_date`)) || ROUNDS[ROUNDS.length - 1];
  const body = openModal("상담 기록 추가", `
    <div class="row" id="recSeg" style="margin-bottom:10px">${ROUNDS.map((n) => `<button type="button" class="btn ${n === firstEmpty ? "pen" : "ghost"} small" data-n="${n}">${n}차 상담</button>`).join("")}</div>
    <div id="recForm"></div>`);
  const draw = (n) => {
    body.querySelectorAll("#recSeg button").forEach((b) => b.className = `btn ${+b.dataset.n === n ? "pen" : "ghost"} small`);
    body.querySelector("#recForm").innerHTML = `
      <div class="fg"><label class="field"><span>상담일</span><input type="date" id="r_date" value="${esc(liveVal(`c${n}_date`))}"></label>
        <label class="field"><span>학생·학부모 의견 일치</span><select id="r_match"><option value=""></option>${MATCH.map((m) => `<option ${liveVal(`c${n}_match`) === m ? "selected" : ""}>${m}</option>`).join("")}</select></label></div>
      <p class="note">학생 의견: ${esc(liveVal(`c${n}_stu`) || "(아직 없음)")}<br>학부모 의견: ${esc(liveVal(`c${n}_par`) || "(아직 없음)")}</p>
      <label class="field"><span>${esc(NOTES[2][1])}</span><textarea id="r_tea" style="min-height:120px">${esc(liveVal(`c${n}_tea`))}</textarea></label>
      <label class="field"><span>${esc(NOTES[3][1])}</span><textarea id="r_memo" style="min-height:90px">${esc(liveVal(`c${n}_memo`))}</textarea></label>
      <button class="btn pen" id="r_save">저장</button>`;
    body.querySelector("#r_save").addEventListener("click", () => {
      queueMany({
        [`c${n}_date`]: body.querySelector("#r_date").value, [`c${n}_match`]: body.querySelector("#r_match").value,
        [`c${n}_tea`]: body.querySelector("#r_tea").value, [`c${n}_memo`]: body.querySelector("#r_memo").value,
      });
      closeModal(); toast(`${n}차 상담 기록을 저장했습니다.`);
    });
  };
  body.querySelector("#recSeg").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) draw(+b.dataset.n); });
  draw(firstEmpty);
}

function addMockModal() {
  const body = openModal("모의고사 추가", `
    <form id="amf"><label class="field"><span>시험 이름</span><input name="nm" required placeholder="예: 2027년 6월 모의평가"></label>
    <button class="btn pen">추가</button></form>`);
  body.querySelector("#amf").addEventListener("submit", (e) => {
    e.preventDefault();
    const nm = e.target.nm.value.trim(); if (!nm) return;
    const id = examId(nm);
    if (cur.mk?.[id]) { toast("같은 이름의 시험이 이미 있습니다."); return; }
    queueMany({ [`mk.${id}.name`]: nm, [`mk.${id}.order`]: Date.now() });
    closeModal();
  });
}

function drawHistory(list) {
  const b = $("#histBody"); if (!b) return;
  const rows = [];
  for (const h of list) for (const [k, v] of Object.entries(h.changes || {})) rows.push({ at: tsDate(h.at), by: h.by, k, ...v });
  if (!rows.length) { b.innerHTML = `<tr><td colspan="6" style="color:var(--mute)">아직 변경 기록이 없습니다.</td></tr>`; return; }
  const short = (s) => { s = String(s ?? ""); return s.length > 40 ? s.slice(0, 40) + "…" : s; };
  b.innerHTML = rows.map((r, i) => `<tr>
    <td>${esc(hhmm(r.at))}</td><td>${esc(ROLE_NAME[r.by] || "")}</td><td>${esc(fieldLabel(r.k, cur))}</td>
    <td style="color:var(--mute)" title="${esc(r.from)}">${esc(short(r.from)) || "(빈칸)"}</td>
    <td title="${esc(r.to)}">${esc(short(r.to)) || "(빈칸)"}</td>
    ${ctx.role === "teacher" ? `<td><button class="btn ghost small" data-restore="${i}">이전 값으로</button></td>` : ""}</tr>`).join("");
  b.onclick = (e) => {
    const x = e.target.closest("[data-restore]"); if (!x) return;
    const r = rows[+x.dataset.restore];
    queueMany({ [r.k]: r.from ?? "" }); toast(`‘${fieldLabel(r.k, cur)}’을(를) 이전 값으로 되돌렸습니다.`);
  };
}

function setConn(on, msg) {
  const d = $("#dot"), c = $("#conn"); if (!d) return;
  d.classList.toggle("off", !on); c.textContent = msg;
}
function setSave(msg) { const s = $("#saveSt"); if (s) s.textContent = msg; }

function applyData(d, remote) {
  view.querySelectorAll("[data-k]").forEach((el) => {
    const k = el.dataset.k;
    if (k in pending) return;
    const ex = isExample(k);
    const v = String(getPath(ex ? EX_CARD : d, k) ?? "");
    if (ex) remote = false;
    if (el.classList.contains("seg")) {
      el.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === v)));
      return;
    }
    if (el === document.activeElement) return;
    if (el.value !== v) {
      el.value = v;
      if (remote) { el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); }
    }
  });
  refreshSummaries();
  if (!Object.keys(pending).length)
    setSave(d.updatedBy ? `마지막 수정: ${ROLE_NAME[d.updatedBy] || ""} · ${hhmm(tsDate(d.updatedAt))}` : "");
}

// 화면에 보이는 그대로의 카드 (서버 값 + 아직 저장 중인 입력)
function liveCard() {
  const o = JSON.parse(JSON.stringify(cur || {}, (k, v) => (v && typeof v.toDate === "function" ? undefined : v)));
  for (const [k, v] of Object.entries({ ...inflight, ...pending })) {
    if (v !== null && typeof v === "object") continue;
    const ks = k.split("."); let x = o;
    ks.slice(0, -1).forEach((t) => { if (typeof x[t] !== "object" || !x[t]) x[t] = {}; x = x[t]; });
    x[ks[ks.length - 1]] = v;
  }
  return o;
}
// 저장 대기 중인 값까지 합친 한 구역의 데이터
function liveObj(top) {
  const o = JSON.parse(JSON.stringify(cur[top] || {}));
  for (const [k, v] of Object.entries(pending)) {
    if (!k.startsWith(top + ".")) continue;
    const ks = k.split(".").slice(1); let x = o;
    ks.slice(0, -1).forEach((s) => { if (typeof x[s] !== "object" || !x[s]) x[s] = {}; x = x[s]; });
    x[ks[ks.length - 1]] = v;
  }
  return o;
}
const liveVal = (k) => (k in pending ? pending[k] : String(getPath(cur, k) ?? ""));

function refreshSummaries() {
  for (const key of ["s4", "s2"]) for (let i = 1; i <= slotCount(key, cur[key]); i++) {
    const p = `${key}.r${i}`, s = $(`#sum-${key}-${i}`); if (!s) continue;
    const parts = [liveVal(`${p}.univ`), liveVal(`${p}.major`), liveVal(`${p}.type`), liveVal(`${p}.detail`)].filter(Boolean);
    s.textContent = parts.length ? parts.join(" · ") : "아직 비어 있음";
    s.classList.toggle("blank", !parts.length);
    $(`#chip-${key}-${i}`).textContent = liveVal(`${p}.strat`);
    $(`#req-${key}-${i}`).href = "https://www.google.com/search?q=" + encodeURIComponent(`${liveVal(`${p}.univ`)} 입학처 ${EXAM_YEAR} 수시 모집요강`.trim());
  }
  JS_GUN.forEach((gun, j) => {
    const i = j + 1, p = `js.r${i}`, s = $(`#sum-js-${i}`); if (!s) return;
    const parts = [liveVal(`${p}.univ`), liveVal(`${p}.major`)].filter(Boolean);
    s.textContent = `${gun}군 · ` + (parts.length ? parts.join(" · ") : "아직 비어 있음");
    s.classList.toggle("blank", !parts.length);
    $(`#chip-js-${i}`).textContent = liveVal(`${p}.pred`);
  });
  let nSusi = 0, safe = 0;
  const cnt = {};
  for (const key of ["s4", "s2"]) for (let i = 1; i <= slotCount(key, cur[key]); i++) {
    if (!liveVal(`${key}.r${i}.univ`)) continue;
    nSusi++;
    const st = liveVal(`${key}.r${i}.strat`);
    if (st && key === "s4" && i <= S4_MAIN) cnt[st] = (cnt[st] || 0) + 1; // 추천 구성은 4년제 6장 기준
    if (["안정", "하향"].includes(st)) safe++;
  }
  const mx = $("#stratMix");
  if (mx) mx.textContent = Object.keys(cnt).length ? "지금: " + STRAT.filter((s) => cnt[s]).map((s) => `${s} ${cnt[s]}`).join(" · ") : "지금: 아직 고른 전략이 없습니다";
  const sw = $("#stratWarn");
  if (sw) { sw.hidden = !(nSusi >= 3 && !safe); sw.textContent = `수시 ${nSusi}곳 중 ‘안정’이나 ‘하향’이 없습니다. 1곳은 합격 가능성이 높은 대학을 넣어 보세요.`; }
  let applied = 0;
  [...FIN_ROWS.filter((r) => r.group === "u"), ...Array.from({ length: finJCount(liveObj("fin"), true) }, (_, i) => ({ id: `j${i + 1}`, group: "j" }))].forEach((r) => {
    const p = `fin.${r.id}`, s = $(`#sum-fin-${r.id}`); if (!s) return;
    const parts = [liveVal(`${p}.univ`), liveVal(`${p}.major`), liveVal(`${p}.type`)].filter(Boolean);
    const extra = [liveVal(`${p}.quota`) && `모집 ${liveVal(`${p}.quota`)}명`, liveVal(`${p}.comp`) && `경쟁률 ${liveVal(`${p}.comp`)}`, liveVal(`${p}.res`), liveVal(`${p}.wait`) && `예비 ${liveVal(`${p}.wait`)}번`, liveVal(`${p}.absent`)].filter(Boolean);
    s.textContent = parts.length ? [...parts, ...extra].join(" · ") : "아직 비어 있음";
    s.classList.toggle("blank", !parts.length);
    if (parts.length) applied++;
  });
  const cp = completion(Object.fromEntries(["career", "s4", "s2"].map((k) => [k, liveObj(k)])));
  const cb = $("#compBar"); if (cb) cb.style.width = cp.pct + "%";
  const ct = $("#compTxt"); if (ct) ct.textContent = cp.n ? `내 작성률 ${cp.pct}% · 작성한 대학 ${cp.n}곳 — 작성이 다 된 학생부터 상담합니다` : "내 작성률 0% — 아직 대학을 적지 않았습니다. 작성이 다 된 학생부터 상담합니다";
  const nc = $("#nAllChip");
  if (nc) nc.textContent = liveVal("g.nAll") || "-";
  const ps = $("#pSeen");
  if (ps) { const ls = tsDate(cur.pcheck?.lastSeen); ps.textContent = ls ? `학부모 마지막 열람: ${hhmm(ls)}` : "학부모가 아직 카드를 열어 보지 않았습니다."; }
  const fs = $("#finSum");
  if (fs) {
    const by = (g) => Object.entries(liveObj("fin")).filter(([id, r]) => id[0] === g && id.slice(1) !== "0" && r && String(r.univ || "").trim()).length;
    fs.textContent = applied ? `최종 수시 지원 ${applied}곳 (4년제 ${by("u")} · 전문대 ${by("j")})` : "";
  }
  ROUNDS.forEach((n) => {
    const s = $(`#sum-c${n}`); if (!s) return;
    const filled = NOTES.filter(([f]) => liveVal(`c${n}_${f}`).trim()).map(([, , w]) => ROLE_NAME[w]);
    const date = liveVal(`c${n}_date`);
    const ch = $(`#chip-c${n}`); if (ch) ch.textContent = liveVal(`c${n}_match`) ? `일치 ${liveVal(`c${n}_match`)}` : "";
    s.textContent = (date ? date + " · " : "") + (filled.length ? [...new Set(filled)].join("·") + " 작성" : "아직 기록 없음");
    s.classList.toggle("blank", !filled.length && !date);
  });
}

/* 저장: 바뀐 칸만 모아서 한 번에, 이전 값과 함께 변경 기록에 쌓음 */
/* 자동 저장 보험: 서버에 아직 안 들어간 입력은 이 기기에 잠시 보관했다가 다음에 카드를 열 때 되살림 */
let inflight = {};
const draftKey = () => `card-draft:${ctx.role}:${ctx.cardId}`;
function saveDraft() {
  try {
    const all = { ...inflight, ...pending };
    for (const k of Object.keys(all)) if (all[k] !== null && typeof all[k] === "object") delete all[k];
    if (Object.keys(all).length) localStorage.setItem(draftKey(), JSON.stringify(all));
    else localStorage.removeItem(draftKey());
  } catch {}
}
function restoreDraft() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(draftKey()) || "null"); } catch {}
  if (!d) return;
  const todo = Object.fromEntries(Object.entries(d).filter(([k, v]) => canWrite(k) && String(getPath(cur, k) ?? "") !== String(v ?? "")));
  if (Object.keys(todo).length) { queueMany(todo); toast(`저장되지 못했던 입력 ${Object.keys(todo).length}칸을 되살려 저장했습니다.`); }
  else { try { localStorage.removeItem(draftKey()); } catch {} }
}

function queue(k, v) {
  if (!canWrite(k)) return;
  pending[k] = v;
  if (k.startsWith("s2.") || k.startsWith("fin.j")) ensureSpare();
  saveDraft();
  setSave("저장 중…");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 800);
  refreshSummaries();
}
function queueMany(obj) {
  for (const [k, v] of Object.entries(obj)) if (canWrite(k)) pending[k] = v;
  clearTimeout(saveTimer); flush();
}
function flush() {
  const body = pending; pending = {};
  if (!Object.keys(body).length || !ctx.cardId) return chain;
  const id = ctx.cardId;
  Object.assign(inflight, body); saveDraft();
  chain = chain.then(async () => {
    const changes = {};
    for (const [k, v] of Object.entries(body)) {
      if (k.endsWith(".order") || (v !== null && typeof v === "object")) continue;
      const from = getPath(cur, k);
      if (String(from ?? "") !== String(v ?? "")) changes[k] = { from: from ?? "", to: v ?? "" };
    }
    try {
      const b = writeBatch(db);
      b.update(doc(db, "cards", id), { ...body, updatedAt: serverTimestamp(), updatedBy: ctx.role });
      if (Object.keys(changes).length)
        b.set(doc(collection(db, "cards", id, "history")), { at: serverTimestamp(), by: ctx.role, changes });
      await b.commit();
      for (const k of Object.keys(body)) if (inflight[k] === body[k]) delete inflight[k];
      saveDraft();
      setSave("자동 저장됨 " + hhmm(new Date()));
    } catch (e) {
      if (e.code === "permission-denied") {
        for (const k of Object.keys(body)) delete inflight[k];
        saveDraft(); setSave("저장 권한이 없는 항목입니다"); toast("이 항목은 수정할 수 없습니다."); return;
      }
      for (const [k, v] of Object.entries(body)) if (!(k in pending)) pending[k] = v;
      setSave("인터넷 연결을 기다리는 중 — 입력한 내용은 이 기기에 보관되어 있습니다");
      clearTimeout(saveTimer); saveTimer = setTimeout(flush, 4000);
    }
  });
  return chain;
}
async function flushNow() { clearTimeout(saveTimer); await flush(); }
addEventListener("beforeunload", (e) => { if (Object.keys(pending).length) { flush(); e.preventDefault(); } });
addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });

view.addEventListener("focusout", (e) => { if (e.target.closest?.("[data-k]") && Object.keys(pending).length) { clearTimeout(saveTimer); flush(); } });
view.addEventListener("click", (e) => {
  const b = e.target.closest("[data-more]");
  if (!b) return;
  moreRows[b.dataset.more] += 5;
  ensureSpare();
  toast("전문대 칸을 5개 더 만들었습니다. 내용을 쓴 칸만 저장·출력됩니다.");
});
view.addEventListener("input", (e) => {
  const el = e.target.closest("input[data-k],textarea[data-k],select[data-k]");
  if (el && !el.readOnly && !el.disabled) queue(el.dataset.k, el.value);
});
view.addEventListener("click", (e) => {
  const a = e.target.closest("[data-adiga]");
  if (a) {
    e.preventDefault();
    const p = a.dataset.adiga;
    openAdiga(p ? [liveVal(`${p}.univ`), liveVal(`${p}.major`)].filter(Boolean).join(" ") : "");
    return;
  }
  const dm = e.target.closest("[data-delmock]");
  if (dm) {
    const id = dm.dataset.delmock, nm = cur.mk?.[id]?.name || "이 시험";
    const body = openModal("모의고사 삭제", `<p>‘${esc(nm)}’ 성적 줄을 지웁니다. 지운 값은 변경 기록에 남습니다.</p><button class="btn danger" id="goDm">삭제</button>`);
    body.querySelector("#goDm").addEventListener("click", () => {
      const ch = {};
      for (const f of ["name", ...MOCK_KEYS]) if (cur.mk?.[id]?.[f]) ch[`mk.${id}.${f}`] = "";
      queueMany(ch);
      setTimeout(() => queueMany({ [`mk.${id}`]: deleteField() }), 300);
      closeModal();
    });
    return;
  }
  const b = e.target.closest(".seg button");
  if (b && !b.disabled && b.closest("#view .card")) {
    const g = b.closest(".seg"), k = g.dataset.k;
    if (!k) return;
    const nv = b.getAttribute("aria-pressed") === "true" ? "" : b.dataset.v;
    g.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.v === nv)));
    queue(k, nv);
  }
});
$("#adigaTop").addEventListener("click", (e) => { e.preventDefault(); openAdiga(""); });
