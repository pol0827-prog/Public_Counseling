// 상담 카드의 항목 정의 (HWP 원본 양식 기준, 2028 수능 개편 반영)

export const NAESIN = [
  ["n1", "1학년 전과목 내신 평균 등급"],
  ["n2", "2학년 전과목 내신 평균 등급"],
  ["n3", "3학년 전과목 내신 평균 등급"],
  ["nAll", "3개년 총 전과목 내신 평균 등급"],
];

// 2028 수능: 국어·수학·탐구 선택과목 폐지, 탐구는 통합사회·통합과학 각각 응시
export const MOCK = [
  { sub: "국어", g: "kor_g", p: "kor_p" },
  { sub: "수학", g: "mat_g", p: "mat_p" },
  { sub: "영어", g: "eng" },
  { sub: "한국사", g: "his" },
  { sub: "사회탐구(통합사회)", g: "soc_g", p: "soc_p" },
  { sub: "과학탐구(통합과학)", g: "sci_g", p: "sci_p" },
];

// 모의고사는 시험마다 mk.<시험id> 에 따로 쌓입니다
export const MOCK_KEYS = MOCK.flatMap((m) => [m.g, m.p].filter(Boolean));
export const MOCK_LABEL = Object.fromEntries(MOCK.flatMap((m) =>
  [[m.g, `${m.sub} 등급`], ...(m.p ? [[m.p, `${m.sub} 백분위`]] : [])]));

// 시험 이름 → 고정 id (같은 시험을 다시 올리면 같은 줄을 고침)
export function examId(name) {
  let h = 5381;
  for (const ch of String(name).replace(/\s+/g, "")) h = ((h * 33) ^ ch.codePointAt(0)) >>> 0;
  return "m" + h.toString(36);
}

const SUSI_FL = {
  univ: "대학명", round: "모집 시기", type: "전형 구분", detail: "전형유형", college: "단과대학", major: "모집단위",
  q1: "모집인원 작년", q0: "모집인원 올해", c2: "경쟁률 재작년", c1: "경쟁률 작년",
  f2: "충원 재작년", f1: "충원 작년", gm: "내 등급", g1: "합격자 등급 작년", g2: "합격자 등급 재작년",
  exam: "대학별 고사일", subj: "학생부 반영 교과", min: "최저 기준", strat: "지원 전략",
};
const JS_FL = {
  univ: "대학", college: "단과대학", major: "모집단위", q2: "모집인원 재작년", q1: "모집인원 작년",
  c2: "경쟁률 재작년", c1: "경쟁률 작년", f2: "충원률 재작년", f1: "충원률 작년",
  p2: "합격자 백분위 재작년", p1: "합격자 백분위 작년", pb: "백분위 기준", exam: "고사 일정",
  csat: "수능 %", etc: "기타 비율", method: "과목 반영 방법", pred: "합격 예측",
};

// 변경 기록에 보여 줄 항목 이름
export function fieldLabel(k, card = {}) {
  const p = k.split(".");
  if (p[0] === "g") return (NAESIN.find((x) => x[0] === p[1]) || [, p[1]])[1];
  if (p[0] === "mk") {
    const nm = card?.mk?.[p[1]]?.name || "모의고사";
    return p[2] === "name" ? "모의고사 이름" : `${nm} · ${MOCK_LABEL[p[2]] || p[2]}`;
  }
  if (p[0] === "career") return (CAREER.find((x) => x[0] === p[1]) || [, p[1]])[1];
  if (p[0] === "who") return { no: "번호", name: "이름" }[p[1]] || p[1];
  if (p[0] === "pcheck") {
    const pg = { s4: "4년제 ", s2: "전문대 " }[p[1]] || "", f = p[2] || p[1];
    return `학부모 확인 ${pg}· ${{ confirm: "확인", choice: "의견" }[f] || f}`;
  }
  if (p[0] === "plan") return { retake: "재수 가능 여부", line: "재수를 생각하는 대학 라인", mind: "재수에 대한 생각", jc: "전문대 진학 가능 여부", jcmind: "전문대 진학에 대한 생각" }[p[1]] || p[1];
  if (p[0] === "fin" && p[1] === "after") return "모두 떨어진 경우 재수 생각";
  if (p[0] === "fin") return `최종 수시 지원 ${p[1][0] === "j" ? "전문대" : "4년제"} ${p[1].slice(1)} · ${FIN_FL[p[2]] || p[2]}`;
  if (p[0] === "s4" || p[0] === "s2") {
    const n = p[1].slice(1), f = p[2];
    const st = /^(a|b)_(.+)$/.exec(f);
    const pl = st ? `${st[1] === "a" ? "1단계" : "2단계"} ${(SUSI[p[0]].pct.find((x) => x[0] === st[2]) || [, st[2]])[1]}%` : (SUSI_FL[f] || f);
    return `${SUSI[p[0]].title} ${slotLabel(p[0], +n)}번 · ${pl}`;
  }
  if (p[0] === "js") { const n = +p[1].slice(1); return `정시 ${JS_GUN[n - 1]}군(${n}) · ${JS_FL[p[2]] || p[2]}`; }
  const m = /^c(\d)_(\w+)$/.exec(k);
  if (m) return `${m[1]}차 상담 · ${m[2] === "date" ? "상담일" : m[2] === "match" ? "학생·학부모 의견 일치" : (NOTES.find((x) => x[0] === m[2]) || [, m[2]])[1]}`;
  return k;
}

export const SUSI = {
  s4: {
    title: "수시 · 4년제",
    univLabel: "대학명 (4년제)",
    types: ["종합", "교과", "논술", "실기"],
    examHint: "면접/논술/실기",
    pct: [["rec", "학생부(교과)/서류"], ["itv", "면접"], ["ess", "논술"], ["prac", "실기"]],
  },
  s2: {
    title: "수시 · 전문대 (수시 1차)",
    univLabel: "대학명 (전문대)",
    types: ["종합", "교과", "실기", "특기"],
    examHint: "면접/실기",
    pct: [["rec", "학생부(교과)/서류"], ["itv", "면접"], ["prac", "실기"], ["etc", "기타자료"]],
  },
};
// 4년제: 일반 6곳 + 6회 제한 밖(+α) 3곳 / 전문대: 개수 제한 없음(기본 8칸, 필요하면 추가)
export const S4_MAIN = 6;
export const S4_EXTRA = 3;
export const S2_MIN = 8;
// 내용이 들어 있는 마지막 칸 번호
const hasAny = (r) => r && typeof r === "object" && Object.values(r).some((v) => String(v ?? "").trim() !== "");
export function filledMax(obj, prefix = "r") {
  let m = 0;
  for (const [k, r] of Object.entries(obj || {})) {
    if (!k.startsWith(prefix)) continue;
    const n = +k.slice(prefix.length);
    if (n && hasAny(r)) m = Math.max(m, n);
  }
  return m;
}
// 전문대는 개수 제한이 없음: 화면(spare)에서는 늘 빈 칸이 하나 더 있어 계속 이어서 쓸 수 있음
export const slotCount = (key, obj, spare = false) => key === "s4" ? S4_MAIN + S4_EXTRA
  : Math.max(S2_MIN, filledMax(obj) + (spare ? 1 : 0));
export const J_MIN = 10;
export const finJCount = (fin, spare = false) => Math.max(J_MIN, filledMax(fin, "j") + (spare ? 1 : 0));
export const slotLabel = (key, i) => (i === 0 ? "0" : key === "s4" && i > S4_MAIN ? `+α${i - S4_MAIN}` : String(i));
export const S4_RULE = "4년제 수시는 최대 6곳까지 지원할 수 있습니다. 사관학교·경찰대, KAIST 등 과학기술원, 청운대·호원대(산업대학) 등은 6회 제한에 들지 않아 +α로 더 쓸 수 있습니다.";
// 6회 제한 밖 대학 (대학어디가 FAQ, 대교협 대입상담 자료집 기준 — 매년 모집요강으로 다시 확인)
export const EXEMPT = [
  ["산업대학", "청운대(홍성·인천), 호원대(군산)"],
  ["과학기술원 등", "KAIST, GIST(광주), DGIST(대구경북), UNIST(울산), KENTECH(한국에너지공대)"],
  ["사관학교·경찰대", "육군사관학교, 해군사관학교, 공군사관학교, 국군간호사관학교, 경찰대학 (사관학교는 1차 시험일이 같아 사실상 한 곳 선택)"],
  ["그 밖의 특별법 대학", "한국예술종합학교, 한국전통문화대학교, 한국농수산대학교, 한국폴리텍대학, 한국방송통신대학교"],
];
export const EXEMPT_NOTE = "주의: 산업대학과 전문대학도 수시에 합격하면 4년제와 마찬가지로 정시와 추가모집에 지원할 수 없습니다.";
export const S2_RULE = "전문대는 지원 개수 제한이 없습니다. 원서비만 들 뿐, 필요하면 얼마든지 더 쓸 수 있습니다.";
export const STRAT = ["과상향", "상향", "소신", "적정", "안정", "하향"];
// 최종 수시 지원 결과: 합격자 발표 결과, 모두 떨어진 경우 재수 생각
export const RESULT = ["1단계 합격", "최종 합격", "예비번호 대기", "불합격"];
export const ABSENT = ["면접 불참", "실기 불참", "논술 불참", "수능 불참"];
export const AFTER = ["재수할 생각이다", "재수할 생각이 없다"];
export const FIN_WAIT_NOTE = "모두 예비번호를 받은 경우, 예비번호를 기다리는 동안에도 <b>전문대 수시 2차</b>에 지원할 수 있습니다. 정시 생각이 없는 학생은 이때라도 전문대 수시 2차에 지원합니다.";
// 수시 6장 추천 구성
export const STRAT_REC = [["상향", 1], ["소신", 2], ["적정", 2], ["안정", 1]];
export const TYPE_RULE = "학생부종합·면접·실기·논술 전형은 결과를 예측하기 어려우므로 소신·상향 지원임을 알고 지원하세요. 적정·안정 지원이 될 수 있는 것은 교과 100% 전형뿐입니다.";
export const JC_ROUNDS = ["수시 1차", "수시 2차"];
export const JC_RULE = "전문대는 수시 1차에 지원하세요. 수시 2차는 모집인원이 적고 경쟁률과 합격 컷이 높아 더 힘듭니다. 수시 1차에서 붙어야 좀 더 수월합니다.";
export const STRAT_REC_TXT = "추천 구성(6장): 상향 1 · 소신 2 · 적정 2 · 안정 1";

export const JS_GUN = ["가", "나", "다", "가", "나", "다"];
export const PRED = ["상향", "소신", "안정"];
export const PBASIS = ["평균", "70%컷", "최종컷"];

export const CAREER = [
  ["field", "진로 희망 분야"],
  ["major", "희망 학과"],
  ["track", "희망 계열"],
  ["art", "예체능 분야"],
];
export const TRACKS = ["인문", "사회", "교육", "공학", "자연", "의약", "예체능", "기타"]; // 예체능은 분야(career.art)도 적음

// 재수 생각
export const RETAKE = ["가능", "고민 중", "어려움"];
export const JCOK = ["가능", "고민 중", "어려움"]; // 전문대 진학 가능 여부

// 최종 수시 지원 대학 (상담 때 대학과 실제 원서 낸 대학이 다를 수 있어 따로 기록)
export const FIN_GROUPS = [
  { key: "u", title: "4년제", n: 8 },
  { key: "j", title: "전문대", n: 10 },
];
export const FIN_ROWS = FIN_GROUPS.flatMap((g) =>
  Array.from({ length: g.n }, (_, i) => ({ id: `${g.key}${i + 1}`, group: g.key, no: i + 1, label: `${g.title} ${i + 1}` })));
export const FIN_FL = {
  univ: "대학", type: "전형", major: "모집단위", quota: "최종 모집인원", comp: "최종 경쟁률", strat: "지원 전략", exam: "면접·실기·논술 일정", ann: "합격자 발표일", res: "발표 결과", wait: "예비번호", absent: "불참",
};

// 1·2·3차 상담. 필드 이름은 c1_stu 처럼 최상위에 둡니다(보안 규칙이 역할별로 막기 쉽도록).
export const ROUNDS = [1, 2, 3];
// [필드 꼬리, 제목, 작성할 수 있는 역할]
export const NOTES = [
  ["stu", "학생 고민, 질문, 의견", "student"],
  ["par", "학부모 고민, 질문, 의견", "parent"],
  ["tea", "지원 원서에 대한 담임 교사의 견해", "teacher"],
  ["memo", "학생부 평가", "teacher"],
];

export const NOTICE = "상담은 작년 입시 결과(입결)를 기준으로 할 수밖에 없습니다. 올해 입시는 예측이 어려우므로 최대한 보수적으로 상담합니다. 그러니 다소 마음에 들지 않는 대학 수준을 말씀드리더라도 서운해하거나 오해하지 않으시길 바랍니다.";

// ───────── 안내 사항 (화면 맨 위, 인쇄 1쪽에 모아서 보여 줌) ─────────
// {adiga} 는 대학어디가 링크로 바뀝니다.
export const GUIDE = [
  { title: "상담 원칙", items: [
    "작년 입결 기준으로 <b>최대한 보수적으로</b> 상담합니다. 올해 입시는 예측이 어렵기 때문입니다.",
    "마음에 들지 않는 대학 수준을 말씀드려도 서운해하거나 오해하지 마세요.",
  ] },
  { title: "스스로 작성해 오세요", items: [
    "<b>빈칸이 최대한 없도록 직접 조사</b>해 오세요. 도저히 찾을 수 없는 것만 빈칸으로 둡니다.",
    "<b>작성이 다 된 학생부터 상담</b>합니다. 작년에 끝까지 작성해 오지 않은 학생은 막판에 겨우 1번 상담했습니다.",
  ] },
  { title: "작성 방법", items: [
    "{adiga}에 가입해 성적 입력 → 입학처에서 올해 <b>수시 모집요강</b> 내려받기 → 둘을 보며 빈칸 채우기",
    "대학어디가는 <b>새 창</b>으로 열립니다. <b>Windows 키 + ← / →</b> 로 두 창을 나란히 놓고 쓰세요.",
    "<b>복수 지원 가능 여부</b>는 대학마다 다르니 <b>학생·학부모가 입학처에 직접 전화</b>해 확인하세요. 입학처는 친절하게 답해 줍니다.",
    "고사 일정이 겹치지 않는지 확인하세요. 합격 등급은 70%컷(없으면 “50%컷”이라고 표시)을 씁니다.",
    "각 표의 <b>0번 줄은 작성 예시</b>입니다.",
  ] },
  { title: "수시 지원 원칙", items: [
    "수능 대박을 기대하지 말고 <b>1곳은 합격 가능성이 높은 대학</b>을 쓰세요.",
    "단, 6월 모평 기준 정시로 갈 수 있는 대학은 정시로 승부를 보거나 재수를 각오하고 수시에 쓰지 않는 것도 고려합니다.",
    "학생부종합·면접·실기·논술은 <b>소신·상향</b>, <b>교과 100%</b>만 적정·안정이 될 수 있습니다.",
    "4년제 6장 추천: <b>상향 1 · 소신 2 · 적정 2 · 안정 1</b>",
  ] },
  { title: "지원 횟수", items: [
    "<b>4년제 최대 6곳.</b> 6회 제한 밖(+α): 청운대·호원대, KAIST·GIST·DGIST·UNIST·KENTECH, 사관학교·경찰대(1차 시험일이 같아 사실상 1곳), 한예종·한국전통문화대·한국농수산대 등",
    "<b>전문대는 개수 제한 없음</b> (원서비만 듭니다). <b>수시 1차</b>에서 붙어야 수월합니다. 2차는 모집인원이 적고 경쟁률·합격 컷이 높습니다.",
    "<b>주의:</b> 산업대·전문대도 수시에 합격하면 정시·추가모집에 지원할 수 없습니다.",
  ] },
  { title: "2028 대입 개편", items: [
    "수능 선택과목 없음 · 탐구는 통합사회·통합과학",
    "내신 5등급제: 9등급제였던 작년 합격 등급과 바로 비교하지 말고 환산 기준을 확인하세요.",
  ] },
];
export function guideHTML(link) {
  return GUIDE.map((g, i) => `<div class="gd"><h3><span>${i + 1}</span>${g.title}</h3><ul>${g.items
    .map((t) => `<li>${t.replaceAll("{adiga}", link)}</li>`).join("")}</ul></div>`).join("");
}

export const WRITE_RULE = "자료를 도저히 찾을 수 없으면 빈칸으로 둡니다. 하지만 빈칸이 최대한 없도록 직접 조사해서 완성해 오세요. 작성이 다 된 학생 먼저 상담하도록 하겠습니다. 작년에는 끝까지 스스로 작성해 오지 않은 학생이 있어서 상담을 막판에 겨우 1번 했습니다. 그러니 상담을 원하면 최소한 자기가 갈 대학에 대한 정보 정도는 스스로 작성해 오길 바랍니다.";

// 작성률: 대학명을 적은 칸들 안에서 채운 비율 (+ 진로 희망)
const SUSI_REQ = ["univ", "type", "detail", "college", "major", "q1", "q0", "c2", "c1", "f2", "f1", "gm", "g1", "g2", "exam", "subj", "min", "strat"];
const JS_REQ = ["univ", "college", "major", "q2", "q1", "c2", "c1", "f2", "f1", "p2", "p1", "exam", "csat", "method", "pred"];
export function completion(c) {
  let tot = 2, got = 0, n = 0;
  const has = (v) => String(v ?? "").trim() !== "";
  if (has(c?.career?.field)) got++;
  if (has(c?.career?.major)) got++;
  for (const key of ["s4", "s2"]) for (const [id, r] of Object.entries(c?.[key] || {})) {
    if (id === "r0" || !r || !has(r.univ)) continue;
    n++;
    tot += SUSI_REQ.length + 1;
    got += SUSI_REQ.filter((f) => has(r[f])).length;
    if (Object.keys(r).some((f) => /^a_/.test(f) && has(r[f]))) got++;
  }
  return { pct: n ? Math.round((got / tot) * 100) : 0, n };
}

export const SUSI_RULE = "수능날 대박을 기대하지 말고, 수시 중 1곳은 합격 가능성이 높은 대학을 쓰세요. 단, 6월 모의평가 기준으로 정시 합격이 가능한 대학이라면 정시로 승부를 볼 각오로, 혹은 재수해도 어쩔 수 없다는 각오로 그 대학은 수시에 쓰지 않는 것도 고려합니다.";

// 학부모 확인
export const PCONFIRM = ["확인했습니다"];
export const PCHOICE = ["학생이 작성하는 대로 지원하고자 함", "학생과 조율하여 다시 작성하고자 함"];
// 2쪽(4년제)·3쪽(전문대)마다 학부모 확인: pcheck.s4 / pcheck.s2 = { confirm, choice }
export const PCHECK_PAGES = [["s4", "4년제"], ["s2", "전문대"]];
const pShort = (x) => !x ? "" : x.choice === PCHOICE[0] ? "그대로 지원" : x.choice === PCHOICE[1] ? "조율 후 재작성" : x.confirm ? "확인함" : "";
export const pcheckShort = (p) => {
  const parts = PCHECK_PAGES.map(([k, l]) => pShort(p?.[k]) && `${l} ${pShort(p[k])}`).filter(Boolean);
  return parts.length ? parts.join(" · ") : p?.lastSeen ? "열람만 함" : "미열람";
};

export const MATCH = ["100%", "80%", "60%", "40%", "20%", "0%"];

export const ROLE_NAME = { teacher: "교사", student: "학생", parent: "학부모" };

export function getPath(o, p) {
  return p.split(".").reduce((a, k) => (a == null ? undefined : a[k]), o);
}

export function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// 각 표 맨 위 칸 예시 (화면: 흐린 글씨 / 빈 양식 인쇄: 회색 글씨)
export const EXAMPLE = {
  s4: { univ: "○○대학교", type: "종합", strat: "적정", detail: "학생부종합(○○인재)", college: "간호대학", major: "간호학과",
    q1: "30", q0: "28", c2: "11.5", c1: "12.3", f2: "90%", f1: "12명", gm: "2.3", g1: "2.4(70%컷)", g2: "2.5",
    exam: "1단계 발표 후 11/22 면접", a_rec: "100", b_rec: "70", b_itv: "30", subj: "전 교과(정성평가)", min: "없음" },
  s2: { univ: "○○보건대학교", type: "종합", strat: "적정", detail: "학생부종합(면접)", college: "보건계열",
    major: "간호학과", q1: "40", q0: "40", c2: "12.0", c1: "13.5", f2: "80%", f1: "20명", gm: "2.8", g1: "2.5(70%컷)",
    g2: "2.7", exam: "1단계 발표 후 10/18 면접", a_rec: "100", b_rec: "60", b_itv: "40", subj: "전 과목", min: "없음" },
  js: { univ: "○○대학교", pb: "70%컷", pred: "소신", college: "공과대학", major: "컴퓨터공학과", q2: "25", q1: "24", c2: "4.8", c1: "5.1",
    f2: "60%", f1: "75%", p2: "85", p1: "84", exam: "없음", csat: "100", etc: "0", method: "국어 30·수학 35·영어 15·탐구 20" },
  fin_u: { univ: "○○대학교", type: "학생부교과", major: "간호학과", quota: "28", comp: "9.8", strat: "적정", exam: "11/22 면접", ann: "12/12", res: "예비번호 대기", wait: "5" },
  fin_j: { univ: "○○보건대학교", type: "학생부종합(면접)", major: "간호학과", quota: "40", comp: "13.5", strat: "상향", exam: "10/18 면접", ann: "11/7", res: "최종 합격" },
};
// 0번 줄 = 예시 (수정 불가)
export const EX_CARD = {
  s4: { r0: EXAMPLE.s4 }, s2: { r0: EXAMPLE.s2 }, js: { r0: EXAMPLE.js },
  fin: { u0: EXAMPLE.fin_u, j0: EXAMPLE.fin_j },
};
export const isExample = (k) => /^(s4|s2|js)\.r0\.|^fin\.(u|j)0\./.test(k);

export const cardTitle = (year, grade) =>
  `<${year}학년도 대입 수시 지원 전략 상담용 카드>`;
