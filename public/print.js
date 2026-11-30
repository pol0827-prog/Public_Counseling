// 종이 양식 (A4 가로). HWP 원본 표 구성. 위쪽에 번호·이름·개인번호를 손으로 적는 칸 (로컬판은 번호·이름을 채움).
import { EXAM_YEAR, GRADE } from "./config.js";
import {
  NAESIN, MOCK, MOCK_KEYS, SUSI, S4_MAIN, slotCount, slotLabel, S4_RULE, S2_RULE, EXEMPT_NOTE, STRAT, RESULT, ABSENT, AFTER, FIN_WAIT_NOTE, JS_GUN, PRED, CAREER, TRACKS, RETAKE,
  FIN_ROWS, FIN_GROUPS, finJCount, ROUNDS, NOTES, MATCH, PBASIS, EX_CARD, isExample, guideHTML, JCOK, PCHOICE, PCONFIRM, NOTICE, SUSI_RULE, STRAT_REC_TXT, TYPE_RULE, JC_ROUNDS, JC_RULE, getPath, esc, cardTitle,
} from "./schema.js";

export const CSS = `
@page{size:A4 landscape;margin:8mm 8mm 10mm;@bottom-center{content:counter(page) " / " counter(pages) "쪽";font:8pt "Noto Sans KR","Malgun Gothic",sans-serif;color:#444}}
.pp .og3,.pp .og2{display:grid;justify-content:center;gap:0 1.4mm;white-space:nowrap;font-size:6.1pt;line-height:1;text-align:left}.pp .og3{grid-template-columns:repeat(3,auto)}.pp .og2{grid-template-columns:repeat(2,auto)}.pp .fint td,.pp .fint th{padding:.35mm .5mm;font-size:7.5pt}.pp .fint th.ph{font-size:7.5pt;padding:.2mm;line-height:1.1;letter-spacing:.3em;background:#ececec}.pp .fint th.ph2{background:#dcdcdc}.pp .artf{display:inline-block;min-width:32mm;border-bottom:.5pt solid #000;vertical-align:bottom}.pp .artf .fi{width:32mm}.pp .pcb{margin-top:1.5mm}.pp .pcb td,.pp .pcb th{height:7mm}.pp .finnote{margin:2mm 0 1mm;font-size:8pt;border:.6pt solid #000;padding:1.5mm 2mm}
.pp{font:8pt/1.3 "Noto Sans KR","Malgun Gothic",sans-serif;color:#000}
.pp h1{font-size:13pt;text-align:center;margin:0 0 3mm;font-weight:700}
.pp .idr{display:flex;justify-content:flex-end;gap:10mm;font-size:10pt;margin-bottom:2mm}
.pp .idr span{display:inline-block;min-width:32mm;border-bottom:.6pt solid #000}
.pp table{border-collapse:collapse;width:100%;margin-bottom:2.2mm;table-layout:fixed}
.pp td,.pp th{border:.6pt solid #000;padding:.8mm .7mm;text-align:center;vertical-align:middle;word-break:keep-all;overflow-wrap:anywhere}
.pp th{background:#ececec;font-weight:500}
.pp td.v{color:#1f3fb0}
.pp td.l{text-align:left}
.pp td.ex{color:#8a8a8a;font-size:6.5pt}
.pp tbody.e{break-inside:avoid}
.pp .pg{break-before:page}
.pp .opt{display:block;text-align:left;white-space:nowrap;font-size:7pt}
.pp .opts2{display:grid;grid-template-columns:auto auto;gap:0 1.2mm;justify-content:center}
.pp .opts2 .opt{font-size:6.3pt;line-height:1.05}
.pp table.su{font-size:7.3pt}
.pp table.su td,.pp table.su th{padding:.35mm .5mm}
.pp td,.pp th{padding:.6mm .6mm}
.pp .gdt{font-size:10pt;margin:.5mm 0 1.5mm}.pp .gdt small{font-weight:400;font-size:8pt;color:#555}
.pp .gd2{column-count:3;column-gap:2.5mm;margin-bottom:2mm;font-size:7.1pt;line-height:1.26}
.pp .gd{border:.6pt solid #000;border-radius:1.5mm;padding:1.6mm 2.2mm;break-inside:avoid;margin-bottom:1.6mm}
.pp .gd h3{margin:0 0 .8mm;font-size:8.6pt;display:flex;gap:1.5mm;align-items:center}
.pp .gd h3 span{display:inline-block;width:4mm;height:4mm;line-height:4mm;border-radius:50%;background:#000;color:#fff;text-align:center;font-size:7pt}
.pp .gd ul{margin:0;padding-left:3.5mm}.pp .gd li+li{margin-top:.3mm}
.pp .gd b{color:#000}
.pp .big td.v{height:32mm;text-align:left;vertical-align:top;white-space:pre-wrap}
.pp .foot{font-size:7pt;color:#555;text-align:right}
`;

// ed 가 있으면 화면 편집용: 같은 표에 값 대신 입력칸을 넣음 (ed.canWrite(k) 로 쓰기 가능 여부)
function make(d, ed) {
  const src = (k) => (isExample(k) ? EX_CARD : d);
  const raw = (k) => (src(k) ? getPath(src(k), k) ?? "" : "");
  const lock = (k) => isExample(k) || !ed.canWrite(k);
  const field = (k, multi) => multi
    ? `<textarea class="fi" data-k="${k}" ${lock(k) ? "readonly" : ""}></textarea>`
    : `<input class="fi" data-k="${k}" ${lock(k) ? "readonly" : ""} autocomplete="off">`;
  const v = (k, multi) => (ed ? field(k, multi) : esc(raw(k)));
  const td = (k, a = "", multi) => `<td class="${isExample(k) ? "ex" : "v"}" ${a}>${v(k, multi)}</td>`;
  const opts = (k, list, inline) => ed
    ? `<span class="seg ck${inline ? " inl" : ""}" data-k="${k}">${list.map((o) => `<button type="button" data-v="${esc(o)}" aria-pressed="false" ${lock(k) ? "disabled" : ""}>${esc(o)}</button>`).join("")}</span>`
    : list.map((o) => {
      const on = raw(k) === o;
      return inline ? `${on ? "■" : "□"} ${esc(o)}` : `<span class="opt">${on ? "■" : "□"} ${esc(o)}</span>`;
    }).join(inline ? "&nbsp; " : "");
  return { v, td, opts };
}

function head(d, ed) {
  // 카드 번호만 (이름·번호·개인번호는 적지 않음). 빈 양식은 손으로 적는 빈칸
  return `<h1>${esc(cardTitle(EXAM_YEAR, GRADE))}</h1>
  <div class="idr"><div>카드 번호: ${d?.label ? `<b>${esc(d.label)}</b>` : `<span style="min-width:22mm"></span>`}</div></div>`;
}

function page1(d, ed) {
  const { v, td, opts } = make(d, ed);
  const mocks = d ? Object.entries(d.mk || {}).sort((a, b) => (a[1]?.order || 0) - (b[1]?.order || 0)) : [];
  const mockRows = mocks.length || ed ? mocks.map(([mid]) => `<tr>${td(`mk.${mid}.name`)}${MOCK_KEYS.map((f) => td(`mk.${mid}.${f}`)).join("")}</tr>`).join("") + (ed && !mocks.length ? `<tr><td colspan="${MOCK_KEYS.length + 1}" style="color:#888">아래 ‘+ 모의고사 추가’를 누르거나 교사가 성적 자료를 올리면 채워집니다.</td></tr>` : "")
    : Array.from({ length: 3 }, () => `<tr><td style="height:5mm"></td>${MOCK_KEYS.map(() => "<td></td>").join("")}</tr>`).join("");
  return `${head(d, ed)}
  ${ed ? `<details class="gdd"${ed.guideOpen ? " open" : ""}><summary class="gdt">안내 사항 <small>작성 전에 꼭 읽어 주세요 · 눌러서 펼치기/접기</small></summary>` : `<h2 class="gdt" style="margin-top:0">안내 사항 <small>작성 전에 꼭 읽어 주세요</small></h2>`}
  <div class="gd2">${guideHTML('<a href="https://www.adiga.kr" style="color:#1f3fb0">대학어디가(www.adiga.kr)</a>')}</div>${ed ? "</details>" : ""}
  <h2 class="gdt" style="margin-top:0">진로 희망 · 재수 생각 · 전문대 진학 · 성적</h2>
  <table><tr><th style="width:16%">${CAREER[0][1]}</th>${td("career.field", 'style="width:34%"')}<th style="width:16%">${CAREER[1][1]}</th>${td("career.major")}</tr>
  <tr><th>희망 계열</th><td class="l" colspan="3">${opts("career.track", TRACKS.slice(0, TRACKS.indexOf("예체능") + 1), true)}(분야: ${ed ? `<span class="artf">${v("career.art")}</span>` : `<span class="artf">${esc(d ? getPath(d, "career.art") ?? "" : "")}</span>`}) &nbsp; ${opts("career.track", TRACKS.slice(TRACKS.indexOf("예체능") + 1), true)}</td></tr>
  <tr><th>재수 가능 여부</th><td class="l">${opts("plan.retake", RETAKE, true)}</td><th>이 라인 이하면 재수</th>${td("plan.line")}</tr>
  <tr><th>재수에 대한 생각</th><td class="v l" colspan="3" style="height:7mm;vertical-align:top;white-space:pre-wrap">${v("plan.mind", true)}</td></tr>
  <tr><th>전문대 진학 가능 여부</th><td class="l" colspan="3">${opts("plan.jc", JCOK, true)}</td></tr>
  <tr><th>전문대 진학에 대한 생각</th><td class="v l" colspan="3" style="height:7mm;vertical-align:top;white-space:pre-wrap">${v("plan.jcmind", true)}</td></tr>
</table>
  <table><tr><th style="width:12%">내신 평균 등급</th>${NAESIN.map(([k, l]) => `<th style="width:11%">${l.replace(" 전과목 내신 평균 등급", "").replace("3개년 총", "3개년 전체")}</th>${td(`g.${k}`)}`).join("")}</tr></table>
  <table><thead><tr><th rowspan="2" style="width:16%">모의고사</th>${MOCK.map((m) => `<th colspan="${m.p ? 2 : 1}">${m.sub}</th>`).join("")}</tr>
  <tr>${MOCK.map((m) => (m.p ? "<th>등급</th><th>백분위</th>" : "<th>등급</th>")).join("")}</tr></thead><tbody>${mockRows}</tbody></table>
  ${ed && ed.canWrite("mk") ? `<button type="button" class="btn ghost small" id="addMock">+ 모의고사 추가</button>` : ""}
`;
}

// 수시 한 줄(2행). 화면에서 칸을 이어 붙일 때도 씀
// 화면 편집 때만 대학명 칸에 '어디가' 링크 (인쇄에는 안 나옴)
function adigaCell(td, p, ed, j) {
  const cell = td(`${p}.univ`, 'rowspan="2"');
  return cell; // 대학어디가는 화면 맨 위 버튼 하나로만
}
export function susiRow(d, key, j, ed) {
  const c = SUSI[key];
  const { td, opts } = make(d, ed);
  const p = `${key}.r${j}`;
  return `<tbody class="e" data-slot="${j}"><tr>
      <td rowspan="2"><b>${slotLabel(key, j)}</b>${j === 0 ? '<br><span style="color:#8a8a8a">예시</span>' : ""}</td>${adigaCell(td, p, ed, j)}${td(`${p}.type`, 'rowspan="2"')}${td(`${p}.detail`, 'rowspan="2"', true)}${td(`${p}.college`)}
      ${["q1", "q0", "c2", "c1", "f2", "f1", "gm", "g1", "g2"].map((f) => td(`${p}.${f}`, 'rowspan="2"')).join("")}${td(`${p}.exam`, 'rowspan="2"', true)}
      <th>일괄/1단계</th>${c.pct.map(([f]) => td(`${p}.a_${f}`)).join("")}
      ${td(`${p}.subj`, 'rowspan="2"', true)}${td(`${p}.min`, 'rowspan="2"', true)}<td rowspan="2"><div class="opts2">${opts(`${p}.strat`, STRAT)}</div></td></tr>
      <tr>${td(`${p}.major`)}<th>2단계</th>${c.pct.map(([f]) => td(`${p}.b_${f}`)).join("")}</tr></tbody>`;
}
function susiTable(d, key, ed) {
  const c = SUSI[key];
  const n = slotCount(key, d ? d[key] : {}, !!ed);
  const rows = Array.from({ length: n + 1 }, (_, j) => susiRow(d, key, j, ed)).join("");
  return `<p style="margin:0 0 1.5mm;font-size:7.5pt">※ 지원 원칙·지원 횟수 안내는 1쪽 <b>안내 사항</b>을 보세요. 0번 줄은 작성 예시입니다.${key === "s2" ? " 전문대는 개수 제한이 없어 칸이 모자라면 계속 이어집니다." : ""}</p><table class="su"${ed ? ` id="t-${key}"` : ""}>
  <colgroup><col style="width:3%"><col style="width:8%"><col style="width:4.5%"><col style="width:6.5%"><col style="width:7.5%">
  ${"<col style='width:3.4%'>".repeat(9)}<col style="width:4.5%"><col style="width:4.6%">${"<col style='width:4%'>".repeat(4)}<col style="width:6%"><col style="width:6%"><col style="width:7.5%"></colgroup>
  <thead><tr><th rowspan="2">수시</th><th rowspan="2">${c.univLabel}</th><th rowspan="2">전형 구분<br>(${c.types.join("/")})</th><th rowspan="2">전형유형<br>(세부전형명)</th><th>단과대학</th>
  <th colspan="2">모집인원</th><th colspan="2">경쟁률</th><th colspan="2">충원률 혹은<br>충원합격인원</th><th colspan="3">합격자 등급<br>(70%컷, 50%컷이면 표기)</th>
  <th rowspan="2">대학별<br>고사일<br>(${c.examHint})</th><th colspan="5">단계별 평가 비율</th><th rowspan="2">학생부<br>반영 교과</th><th rowspan="2">최저 기준</th><th rowspan="2">지원<br>전략</th></tr>
  <tr><th>모집단위(학과)</th><th>작년</th><th>올해</th><th>재작년</th><th>작년</th><th>재작년</th><th>작년</th><th>내등급</th><th>작년</th><th>재작년</th>
  <th>단계</th>${c.pct.map(([, l]) => `<th>${l}%</th>`).join("")}</tr></thead>${rows}</table>`;
}

function jsTable(d, ed) {
  const { v, td, opts } = make(d, ed);
  const rows = ["예시", ...JS_GUN].map((gun, j) => {
    const p = `js.r${j}`, ex = j === 0, dd = (ex ? getPath(EX_CARD, p) : d ? getPath(d, p) : null) || {};
    const pb = ed ? `<br>${opts(`${p}.pb`, PBASIS, true)}` : dd.pb ? ` (${esc(dd.pb)})` : "";
    return `<tbody class="e"><tr><td rowspan="2"><b>${ex ? '0<br><span style="color:#8a8a8a">예시</span>' : `${gun}군${j <= 3 ? j : j - 3}`}</b></td>${adigaCell(td, p, ed, j)}${td(`${p}.college`)}
      ${["q2", "q1", "c2", "c1", "f2", "f1", "p2", "p1"].map((f) => td(`${p}.${f}`, 'rowspan="2"')).join("")}${td(`${p}.exam`, 'rowspan="2"', true)}
      <td rowspan="2" class="${ex ? "ex" : "v"}">${ed ? `<span class="ratio">수능 (${v(`${p}.csat`)})% + 기타 (${v(`${p}.etc`)})</span>` : `수능 (${esc(dd.csat || "  ")})% + 기타 (${esc(dd.etc || "  ")})`}${pb}</td>${td(`${p}.method`, 'rowspan="2"', true)}<td rowspan="2">${opts(`${p}.pred`, PRED)}</td></tr>
      <tr>${td(`${p}.major`)}</tr></tbody>`;
  }).join("");
  return `<table><colgroup><col style="width:5%"><col style="width:11%"><col style="width:11%">${"<col style='width:4.4%'>".repeat(8)}<col style="width:7%"><col style="width:13%"><col style="width:12%"><col style="width:5.8%"></colgroup>
  <thead><tr><th rowspan="2">정시</th><th rowspan="2">대학</th><th>단과대학</th><th colspan="2">모집인원</th><th colspan="2">경쟁률</th><th colspan="2">충원률</th>
  <th colspan="2">합격자 백분위<br>(평균/70%컷/최종컷)</th><th rowspan="2">고사 일정<br>(면접/실기)</th><th rowspan="2">평가 비율</th><th rowspan="2">과목 반영 방법</th><th rowspan="2">합격 예측</th></tr>
  <tr><th>모집단위(학과)</th>${"<th>재작년</th><th>작년</th>".repeat(4)}</tr></thead>${rows}</table>`;
}

// 최종 수시 지원 한 줄. 화면에서 전문대 칸을 이어 붙일 때도 씀
export function finRow(d, gkey, no, ed) {
  const { td, opts } = make(d, ed);
  const p = `fin.${gkey}${no}`;
  return `<tr data-slot="${no}"><th>${no}${no === 0 ? ' <span style="color:#8a8a8a;font-weight:400">예시</span>' : ""}</th>${td(`${p}.univ`, 'style="height:5mm"')}${td(`${p}.type`)}${td(`${p}.major`)}${td(`${p}.quota`)}${td(`${p}.comp`)}<td><div class="og3">${opts(`${p}.strat`, STRAT)}</div></td>${td(`${p}.exam`)}${td(`${p}.ann`)}<td><div class="og2">${opts(`${p}.res`, RESULT)}</div></td>${td(`${p}.wait`)}<td><div class="og2">${opts(`${p}.absent`, ABSENT)}</div></td></tr>`;
}
export function finTable(d, ed) {
  return `<h1 style="font-size:11pt;text-align:left">최종 수시 지원 결과(지원전, 지원후)</h1>
  ${FIN_GROUPS.map((g) => {
    const n = g.key === "j" ? finJCount(d?.fin, !!ed) : g.n;
    return `<table class="fint"${ed ? ` id="t-fin-${g.key}"` : ""}><colgroup><col style="width:4%"><col style="width:11%"><col style="width:8%"><col style="width:10%"><col style="width:5%"><col style="width:5%"><col style="width:13%"><col style="width:9%"><col style="width:6%"><col style="width:13%"><col style="width:5%"><col style="width:11%"></colgroup>
  <thead><tr><th rowspan="2">${g.title}</th><th colspan="8" class="ph">지원 전</th><th colspan="3" class="ph ph2">지원 후</th></tr>
  <tr><th>대학</th><th>전형</th><th>모집단위(학과)</th><th>모집인원</th><th>경쟁률</th><th>지원 전략</th><th>면접·실기·논술 일정</th><th>발표일</th><th class="ph2">합격자 발표 결과</th><th class="ph2">예비번호</th><th class="ph2">불참</th></tr></thead>
  <tbody>${Array.from({ length: n + 1 }, (_, i) => finRow(d, g.key, i, ed)).join("")}</tbody></table>`;
  }).join("")}
  <div class="finnote">※ ${FIN_WAIT_NOTE}<br><b>모두 떨어진 경우:</b> &nbsp;${make(d, ed).opts("fin.after", AFTER, true)}</div>`;
}

function roundsTable(d, ed) {
  const { v, td, opts } = make(d, ed);
  return ROUNDS.map((n) => `<table class="big"><thead><tr><th style="width:9%">${n}차 상담</th>${NOTES.map(([, l]) => `<th>${l}</th>`).join("")}</tr></thead>
    <tbody class="e"><tr><td>상담일<br><span style="color:#1f3fb0">${v(`c${n}_date`)}</span><br><br>학생·학부모<br>의견 일치<br>${opts(`c${n}_match`, MATCH)}</td>${NOTES.map(([f]) => td(`c${n}_${f}`, "", true)).join("")}</tr></tbody></table>`).join("");
}

// 5쪽 각각의 내용 (인쇄와 화면 편집이 같은 표를 씀)
// 2쪽·3쪽 아래 학부모 확인란 (학부모만 체크, 종이에는 서명)
function pcheckBox(d, k, ed) {
  const { opts } = make(d, ed);
  return `<table class="pcb"${ed ? ` id="pc-${k}"` : ""}><tr><th style="width:11%">학부모 확인</th><td class="l">${opts(`pcheck.${k}.confirm`, PCONFIRM, true)} &nbsp; ${opts(`pcheck.${k}.choice`, PCHOICE, true)}</td><td style="width:24%" class="l">학부모 서명: </td></tr></table>`;
}

export function formPages(d, ed) {
  return [
    page1(d, ed),
    head(d, ed) + susiTable(d, "s4", ed) + pcheckBox(d, "s4", ed),
    head(d, ed) + susiTable(d, "s2", ed) + pcheckBox(d, "s2", ed),
    head(d, ed) + roundsTable(d, ed),
    head(d, ed) + finTable(d, ed),
  ];
}
export const PAGE_TITLES = ["1쪽 학생 성적 및 진로 정보", "2쪽 수시 지원 4년제", "3쪽 수시 지원 전문대", "4쪽 수시 지원 상담 기록", "5쪽 최종 수시 지원 결과(지원전, 지원후)"];

export function printCard(d, opts = {}) {
  const when = new Date().toLocaleString("ko-KR");
  const pages = formPages(d);
  pages[pages.length - 1] += `<p class="foot">${d ? `출력 ${esc(when)} · 개인 성적이 담긴 문서입니다. 상담이 끝나면 파쇄해 주세요.` : "빈 양식"}</p>`;
  return `<style>${CSS}</style><div class="pp">${pages.map((p, i) => i ? `<div class="pg">${p}</div>` : p).join("")}</div>`;
}

// 개인번호 발급 안내문 (학생용·학부모용 따로 잘라서 나눠 줌). 인쇄 후에는 번호가 어디에도 남지 않습니다.
export function printSlips(list, site) {
  const one = (who, num, label) => `<div class="slip">
    <h3>${esc(EXAM_YEAR)}학년도 대입 상담 카드 · ${who} 개인번호</h3>
    <p class="big">${esc(num)}</p>
    <p>접속 주소: <b>${esc(site)}</b> → ‘${who}입니까?’를 고르고 위 번호를 입력하세요.</p>
    <p class="sm">이 번호는 앱에 저장되지 않으니 잃어버리지 마세요. 다른 사람에게 알려 주지 마세요.${who === "학부모" ? " 학부모 번호로는 보기만 할 수 있습니다." : ""}</p>
  </div>`;
  return `<style>@page{size:A4 portrait;margin:12mm}
  .sl{font:10pt/1.5 "Noto Sans KR","Malgun Gothic",sans-serif;color:#000;display:grid;grid-template-columns:1fr 1fr;gap:6mm}
  .slip{border:1pt dashed #000;padding:5mm;break-inside:avoid}.slip h3{margin:0 0 2mm;font-size:10.5pt}
  .slip .big{font:700 26pt/1.1 ui-monospace,Menlo,monospace;letter-spacing:.12em;margin:2mm 0}.slip p{margin:1mm 0}.slip .sm{font-size:8.5pt;color:#333}</style>
  <div class="sl">${list.map((x) => one("학생", x.student, x.label) + one("학부모", x.parent, x.label)).join("")}</div>`;
}

// 최종 수시 지원 대학만 따로 출력 (한 학생)
export function printFinal(d, opts = {}) {
  return `<style>${CSS}</style><div class="pp">${head(d)}${finTable(d)}
    <p class="foot">출력 ${esc(new Date().toLocaleString("ko-KR"))} · 최종 수시 지원 결과</p></div>`;
}

// 최종 수시 지원 대학 전체 요약 (교사: 반 전체를 한눈에)
export function printFinalAll(list, opts = {}) {
  const local = !!globalThis.__LOCAL_JOIN__;
  const items = (fin, g) => Object.entries(fin || {})
    .filter(([id, r]) => id[0] === g && id.slice(1) !== "0" && r && String(r.univ || "").trim())
    .sort((a, b) => +a[0].slice(1) - +b[0].slice(1))
    .map(([, r]) => `<div class="fi-item">${esc(r.univ)} ${esc(r.major || "")}${r.type ? ` <span class="sm">(${esc(r.type)})</span>` : ""}${r.comp ? ` <span class="sm">${esc(r.comp)}:1</span>` : ""}${r.strat ? ` <b class="sm">[${esc(r.strat)}]</b>` : ""}${r.res ? ` <b class="sm">→ ${esc(r.res)}${r.wait ? ` ${esc(r.wait)}번` : ""}</b>` : ""}${r.absent ? ` <b class="sm">(${esc(r.absent)})</b>` : ""}</div>`);
  const rows = list.map((c) => {
    const u = items(c.fin, "u"), j = items(c.fin, "j");
    return `<tr><td>${esc(c.label || "")}</td>
      <td class="l">${u.join("") || "-"}</td><td>${u.length}</td><td class="l">${j.join("") || "-"}</td><td>${j.length}</td></tr>`;
  }).join("");
  return `<style>${CSS}
  .pp .fall td{vertical-align:top;font-size:7.5pt}.pp .fall .l{text-align:left}.pp .fi-item{padding:.3mm 0;border-bottom:.3pt dotted #bbb}.pp .fi-item:last-child{border:0}.pp .sm{color:#555;font-size:6.8pt}</style>
  <div class="pp"><h1>&lt;${esc(EXAM_YEAR)}학년도 대입 최종 수시 지원 결과 (전체)&gt;</h1>
  <table class="fall"><colgroup><col style="width:7%"><col style="width:42%"><col style="width:4%"><col style="width:43%"><col style="width:4%"></colgroup>
  <thead><tr><th>카드 번호</th><th>4년제 (대학 · 학과 · 전형 · 경쟁률 · 전략 → 결과)</th><th>곳</th><th>전문대 (대학 · 학과 · 전형 · 경쟁률 · 전략 → 결과)</th><th>곳</th></tr></thead>
  <tbody>${rows}</tbody></table>
  <p class="foot">출력 ${esc(new Date().toLocaleString("ko-KR"))} · ${list.length}명</p></div>`;
}
