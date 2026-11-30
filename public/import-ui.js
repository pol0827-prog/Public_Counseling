import { doc, collection, writeBatch, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { normalizeRows, detectHeader, guessMap, guessKey, extract, parseLookup, pdfItemsToRows, colLabel, finResult, finDiff } from "./importer.js";
import { NAESIN, MOCK, examId, esc, getPath, RESULT, ABSENT, FIN_FL, filledMax } from "./schema.js";

const XLSX_URL = "https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs";
const PDF_BASE = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/";
const PDF_URL = PDF_BASE + "build/pdf.min.mjs";
const PDF_WORKER = PDF_BASE + "build/pdf.worker.min.mjs";
const LOOKUP_KEY = "card-lookup-v1"; // 대응표: 이 브라우저에만 저장

const FIELDS = {
  naesin: NAESIN.map(([k, l]) => [k, l]),
  fin: [["univ", "대학"], ["grp", "구분 (4년제·전문대)"], ["type", "전형"], ["major", "모집단위(학과)"], ["quota", "최종 모집인원"], ["comp", "최종 경쟁률"],
    ["exam", "면접·실기·논술 일정"], ["ann", "합격자 발표일"], ["res", "발표 결과 (합격·예비·불합격·불참)"], ["wait", "예비번호"]],
  mock: MOCK.flatMap((m) => [[m.g, `${m.sub} 등급`], ...(m.p ? [[m.p, `${m.sub} 백분위`]] : [])]),
};

async function readTable(file) {
  const buf = await file.arrayBuffer();
  if (/\.pdf$/i.test(file.name)) {
    const pdfjs = await import(PDF_URL);
    pdfjs.GlobalWorkerOptions.workerSrc = PDF_WORKER;
    const pdf = await pdfjs.getDocument({
      data: buf, cMapUrl: PDF_BASE + "cmaps/", cMapPacked: true, standardFontDataUrl: PDF_BASE + "standard_fonts/",
    }).promise;
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) pages.push((await (await pdf.getPage(i)).getTextContent()).items);
    const rows = pdfItemsToRows(pages);
    if (!rows.length) throw new Error("PDF에서 글자를 찾지 못했습니다. 스캔한 그림 PDF는 읽을 수 없으니 엑셀 파일을 올려 주세요.");
    return { sheets: { PDF: rows } };
  }
  const XLSX = await import(XLSX_URL);
  const wb = XLSX.read(buf, { type: "array" });
  const sheets = {};
  for (const n of wb.SheetNames) sheets[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: "", raw: false });
  return { sheets };
}

const FIN_SAVE = ["univ", "type", "major", "quota", "comp", "exam", "ann", "res", "wait", "absent"];

export function openImport({ db, cards, openModal, closeModal, toast, start = "mock" }) {
  const idRe = /^J\d{3}$/i; // 카드 번호 (J001)
  let lookupTxt = "";
  try { lookupTxt = localStorage.getItem(LOOKUP_KEY) || ""; } catch {}
  let sheets = {}, rows = [], hd = null, kind = start;

  const body = openModal("성적·지원 결과 자료 올리기", `
    <p>나이스 등에서 내려받은 <b>엑셀(.xlsx·.xls·.csv)</b> 또는 <b>PDF</b>를 올리면 학생별 카드에 자동으로 채웁니다. 파일은 이 컴퓨터 브라우저 안에서만 읽고, 서버에는 카드 번호와 성적·지원 값만 저장됩니다.</p>
    <div class="fg">
      <div class="w2" style="display:grid;gap:3px;font-size:13px;color:var(--mute)">자료 종류
        <div class="seg" id="kindSeg">${[["mock", "모의고사"], ["naesin", "내신 평균 등급"], ["fin", "최종 수시 지원 결과"]].map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === start}">${l}</button>`).join("")}</div></div>
      <p class="note w2" id="finHelp" ${start === "fin" ? "" : "hidden"}>학생마다 지원한 대학이 한 줄씩 있는 파일을 올리세요. 지금 카드에 적힌 최종 수시 지원 결과와 <b>다른 점만 골라 보여 주고</b>, 체크한 것만 고칩니다.</p>
      <label class="w2" id="examWrap" ${start === "mock" ? "" : "hidden"}>시험 이름 (같은 이름으로 다시 올리면 그 줄을 고칩니다)<input id="examName" placeholder="예: 2027년 6월 모의평가"></label>
      <label class="w2">파일<input type="file" id="file" accept=".xlsx,.xls,.csv,.pdf"></label>
    </div>
    <div id="step2"></div>`);

  const $ = (s) => body.querySelector(s);
  $("#kindSeg").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    kind = b.dataset.v;
    $("#kindSeg").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    $("#examWrap").hidden = kind !== "mock";
    $("#finHelp").hidden = kind !== "fin";
    if (rows.length) drawStep2();
  });
  $("#file").addEventListener("change", async (e) => {
    const f = e.target.files[0]; if (!f) return;
    $("#step2").innerHTML = `<p class="loading">파일을 읽는 중…</p>`;
    try {
      ({ sheets } = await readTable(f));
      pickSheet(Object.keys(sheets)[0]);
    } catch (ex) { $("#step2").innerHTML = `<p class="err">${esc(ex.message || "파일을 읽지 못했습니다.")}</p>`; }
  });

  function pickSheet(name) {
    rows = normalizeRows(sheets[name] || []);
    hd = detectHeader(rows);
    drawStep2(name);
  }

  function drawStep2(sheetName) {
    const names = Object.keys(sheets);
    const map = guessMap(hd.labels, kind), key = guessKey(hd.labels);
    const opts = (sel) => `<option value="-1">— 없음 —</option>` + hd.labels.map((_, i) => `<option value="${i}" ${i === sel ? "selected" : ""}>${esc(colLabel(hd.labels, i))}</option>`).join("");
    const preview = rows.slice(hd.start, hd.start + 5);
    $("#step2").innerHTML = `
      ${names.length > 1 ? `<label class="field"><span>시트</span><select id="sheetSel">${names.map((n) => `<option ${n === sheetName ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>` : ""}
      <p class="grp">파일 미리보기</p>
      <div class="scroll"><table class="pre"><thead><tr>${hd.labels.map((_, i) => `<th>${esc(colLabel(hd.labels, i))}</th>`).join("")}</tr></thead>
      <tbody>${preview.map((r) => `<tr>${hd.labels.map((_, i) => `<td>${esc(r[i] || "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <p class="grp">어느 열을 어디에 넣을까요? <small style="font-weight:400;color:var(--mute)">자동으로 골라 두었으니 확인만 하세요</small></p>
      <div class="maps">
        <label>학생 구분 열 (카드 번호·학번·이름)<select id="keySel">${opts(key)}</select></label>
        ${FIELDS[kind].map(([f, l]) => `<label>${esc(l)}<select data-f="${f}">${opts(map[f] ?? -1)}</select></label>`).join("")}
      </div>
      <details ${lookupTxt ? "" : "open"}><summary style="cursor:pointer;font-weight:500">대응표 (학번·이름 → 카드 번호)</summary>
        <p class="note">파일에 카드 번호 열이 없으면, 엑셀에서 ‘학번 | 카드 번호(J001)’ 두 열을 복사해 붙여 넣으세요. 대응표는 <b>이 컴퓨터 브라우저에만</b> 저장되고 서버에는 올라가지 않습니다.</p>
        <textarea id="lookup" style="min-height:110px" placeholder="30512	J001&#10;30513	J002">${esc(lookupTxt)}</textarea>
        <div class="row" style="margin-top:6px"><button type="button" class="btn ghost small" id="clrLookup">대응표 지우기</button></div>
      </details>
      <div class="row"><button class="btn" id="prevBtn">확인하기</button></div>
      <div id="step3"></div>`;
    $("#sheetSel")?.addEventListener("change", (e) => pickSheet(e.target.value));
    $("#clrLookup").addEventListener("click", () => { $("#lookup").value = ""; saveLookup(""); });
    $("#lookup").addEventListener("change", (e) => saveLookup(e.target.value));
    $("#prevBtn").addEventListener("click", preview3);
  }

  function saveLookup(t) { lookupTxt = t; try { localStorage.setItem(LOOKUP_KEY, t); } catch {} }

  let plan = [];
  function preview3() {
    saveLookup($("#lookup").value);
    const exam = $("#examName").value.trim();
    if (kind === "mock" && !exam) { toast("시험 이름을 적어 주세요."); $("#examName").focus(); return; }
    const keyIdx = +$("#keySel").value;
    if (keyIdx < 0) { toast("학생 구분 열을 골라 주세요."); return; }
    const map = {};
    body.querySelectorAll("[data-f]").forEach((s) => { if (+s.value >= 0) map[s.dataset.f] = +s.value; });
    if (!Object.keys(map).length) { toast("넣을 열을 하나 이상 골라 주세요."); return; }
    if (kind === "fin") return previewFin(map, keyIdx);
    const recs = extract(rows, hd.start, map, keyIdx, idRe, parseLookup(lookupTxt));
    const byLabel = new Map(cards.map((c) => [String(c.label || "").toUpperCase(), c]));
    plan = recs.map((r) => ({ ...r, num: r.num ? r.num.toUpperCase() : null }))
      .map((r) => ({ ...r, card: r.num ? byLabel.get(r.num) : null }))
      .map((r) => ({ ...r, act: !r.num ? "nokey" : r.card ? "update" : "nocard" }));
    const go = plan.filter((p) => p.act === "update");
    const st = { update: "<span class='ok'>채움</span>", nocard: "<span class='miss'>카드 없음</span>", nokey: "<span class='miss'>카드 번호 모름</span>" };
    const labels = Object.fromEntries(FIELDS[kind]);
    $("#step3").innerHTML = `
      <p class="grp">확인 — ${plan.length}명 중 <b>${go.length}명</b> 채움 ${plan.length - go.length ? `· <span class="miss">${plan.length - go.length}명 건너뜀</span>` : ""}</p>
      <div class="scroll"><table class="pre"><thead><tr><th>파일의 학생</th><th>카드</th><th>처리</th>${Object.keys(map).map((f) => `<th>${esc(labels[f])}</th>`).join("")}</tr></thead>
      <tbody>${plan.slice(0, 60).map((p) => `<tr><td>${esc(p.key)}</td><td>${esc(p.num || "")}</td><td>${st[p.act]}</td>${Object.keys(map).map((f) => `<td>${esc(p.vals[f] || "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      ${plan.length > 60 ? `<p class="note">앞의 60명만 보여 줍니다.</p>` : ""}
      ${plan.some((p) => p.act === "nokey") ? `<p class="note">‘카드 번호 모름’은 대응표에 그 학생의 학번(또는 이름)과 카드 번호를 넣으면 채워집니다.</p>` : ""}
      <div class="row" style="margin-top:10px"><button class="btn pen" id="applyBtn" ${go.length ? "" : "disabled"}>${go.length}명 카드에 넣기</button></div>`;
    $("#applyBtn").addEventListener("click", () => apply(go, exam));
  }

  async function apply(go, exam) {
    const btn = $("#applyBtn"); btn.disabled = true; btn.textContent = "넣는 중…";
    const id = kind === "mock" ? examId(exam) : null;
    try {
      for (let i = 0; i < go.length; i += 200) {
        const b = writeBatch(db);
        for (const p of go.slice(i, i + 200)) {
          const upd = {}, changes = {};
          const put = (k, v) => {
            upd[k] = v;
            const from = p.card ? getPath(p.card, k) : "";
            if (String(from ?? "") !== String(v)) changes[k] = { from: from ?? "", to: v };
          };
          if (kind === "mock") {
            if (!p.card?.mk?.[id]) { upd[`mk.${id}.order`] = Date.now(); }
            put(`mk.${id}.name`, exam);
            for (const [f, v] of Object.entries(p.vals)) put(`mk.${id}.${f}`, v);
          } else for (const [f, v] of Object.entries(p.vals)) put(`g.${f}`, v);
          b.update(doc(db, "cards", p.card.id), { ...upd, updatedAt: serverTimestamp(), updatedBy: "teacher" });
          if (Object.keys(changes).length)
            b.set(doc(collection(db, "cards", p.card.id, "history")), { at: serverTimestamp(), by: "teacher", changes, source: "성적 자료 올리기" });
        }
        await b.commit();
      }
      closeModal();
      toast(`${go.length}명의 카드에 성적을 넣었습니다.`);
    } catch (ex) {
      btn.disabled = false; btn.textContent = "다시 시도";
      toast("넣지 못했습니다: " + ex.message);
    }
  }

  // ───── 최종 수시 지원 결과: 지금 카드와 파일의 차이를 보여 주고 고르게 함 ─────
  let finPlan = [];
  function previewFin(map, keyIdx) {
    if (map.univ == null) { toast("대학 열을 골라 주세요."); return; }
    const recs = extract(rows, hd.start, map, keyIdx, idRe, parseLookup(lookupTxt));
    const byLabel = new Map(cards.map((c) => [String(c.label || "").toUpperCase(), c]));
    const per = new Map(), skip = [];
    for (const r of recs) {
      const num = r.num?.toUpperCase(), card = num && byLabel.get(num);
      if (!card) { skip.push(r.key); continue; }
      const v = { ...r.vals };
      if (v.res) Object.assign(v, finResult(v.res, RESULT, ABSENT), { res: finResult(v.res, RESULT, ABSENT).res || "" });
      if (!v.res) delete v.res;
      if (!per.has(card.id)) per.set(card.id, { card, rows: [] });
      per.get(card.id).rows.push(v);
    }
    finPlan = [];
    for (const { card, rows: fr } of per.values())
      for (const d of finDiff(card.fin, fr, FIN_SAVE, filledMax)) finPlan.push({ card, ...d });
    const nItems = finPlan.reduce((a, p) => a + p.changes.length, 0);
    const G = { u: "4년제", j: "전문대" }, K = { add: "<span class='ok'>새로 추가</span>", chg: "<span class='ok'>달라짐</span>", miss: "<span class='miss'>파일에 없음</span>" };
    let k = 0;
    $("#step3").innerHTML = `
      <p class="grp">차이 — 카드 ${per.size}장 · 고칠 항목 <b>${nItems}개</b>${skip.length ? ` · <span class="miss">카드를 못 찾은 줄 ${skip.length}개</span>` : ""}</p>
      ${finPlan.length ? `<div class="row" style="margin-bottom:6px"><button type="button" class="btn ghost small" id="finAll">모두 선택</button><button type="button" class="btn ghost small" id="finNone">모두 해제</button></div>
      <div class="scroll" style="max-height:50vh;overflow:auto"><table class="pre"><thead><tr><th>✓</th><th>카드</th><th>구분</th><th>대학 · 학과</th><th>상태</th><th>항목</th><th>지금 카드</th><th>파일</th></tr></thead><tbody>
      ${finPlan.map((p, pi) => p.changes.length ? p.changes.map((c, ci) => `<tr><td><input type="checkbox" data-fc="${pi}:${ci}" checked></td><td>${esc(p.card.label)}</td><td>${G[p.group]}</td><td>${esc(p.univ)} ${esc(p.major)}</td><td>${K[p.kind]}</td><td>${esc(FIN_FL[c.f] || c.f)}</td><td>${esc(c.from) || "<span class='miss'>(빈칸)</span>"}</td><td><b>${esc(c.to)}</b></td></tr>`).join("")
        : `<tr><td></td><td>${esc(p.card.label)}</td><td>${G[p.group]}</td><td>${esc(p.univ)} ${esc(p.major)}</td><td>${K[p.kind]}</td><td colspan="3" class="note">카드에는 있지만 파일에는 없습니다. 지우지 않으니 직접 확인하세요.</td></tr>`).join("")}
      </tbody></table></div>` : `<p class="note">파일과 카드 내용이 같습니다. 고칠 것이 없습니다.</p>`}
      ${skip.length ? `<p class="note">카드를 못 찾은 줄: ${esc([...new Set(skip)].slice(0, 15).join(", "))}${skip.length > 15 ? " …" : ""} — 대응표에 학번(또는 이름)과 카드 번호를 넣으면 맞춰집니다.</p>` : ""}
      <div class="row" style="margin-top:10px"><button class="btn pen" id="applyBtn" ${nItems ? "" : "disabled"}>체크한 항목 카드에 반영</button></div>`;
    $("#finAll")?.addEventListener("click", () => body.querySelectorAll("[data-fc]").forEach((x) => (x.checked = true)));
    $("#finNone")?.addEventListener("click", () => body.querySelectorAll("[data-fc]").forEach((x) => (x.checked = false)));
    $("#applyBtn").addEventListener("click", applyFin);
  }

  async function applyFin() {
    const pick = [...body.querySelectorAll("[data-fc]:checked")].map((x) => x.dataset.fc.split(":").map(Number));
    if (!pick.length) { toast("반영할 항목을 체크하세요."); return; }
    const btn = $("#applyBtn"); btn.disabled = true; btn.textContent = "반영하는 중…";
    const byCard = new Map();
    for (const [pi, ci] of pick) {
      const p = finPlan[pi], c = p.changes[ci];
      if (!byCard.has(p.card.id)) byCard.set(p.card.id, { upd: {}, changes: {} });
      const o = byCard.get(p.card.id), k = `fin.${p.id}.${c.f}`;
      o.upd[k] = c.to; o.changes[k] = { from: c.from, to: c.to };
    }
    try {
      const list = [...byCard.entries()];
      for (let i = 0; i < list.length; i += 200) {
        const b = writeBatch(db);
        for (const [id, o] of list.slice(i, i + 200)) {
          b.update(doc(db, "cards", id), { ...o.upd, updatedAt: serverTimestamp(), updatedBy: "teacher" });
          b.set(doc(collection(db, "cards", id, "history")), { at: serverTimestamp(), by: "teacher", changes: o.changes, source: "지원 결과 파일 반영" });
        }
        await b.commit();
      }
      closeModal();
      toast(`카드 ${byCard.size}장에 ${pick.length}개 항목을 반영했습니다. 변경 기록에 남습니다.`);
    } catch (ex) { btn.disabled = false; btn.textContent = "다시 시도"; toast("반영하지 못했습니다: " + ex.message); }
  }

}
