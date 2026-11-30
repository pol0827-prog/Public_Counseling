// 성적 파일(엑셀·CSV·PDF)을 표로 읽고, 어느 열이 어느 칸인지 추측합니다.
// 파일은 교사 브라우저 안에서만 읽고, 서버에는 카드 번호에 맞춘 성적 값만 올라갑니다.

const HEAD_WORDS = /카드|개인번호|학번|이름|성명|번호|국어|수학|영어|한국사|사회|과학|탐구|등급|백분위|학년|평균|표준/;
const SUB_WORDS = /등급|백분위|표준|원점수|석차|점수/;

export const cell = (v) => String(v ?? "").replace(/\s+/g, " ").trim();

export function normalizeRows(rows) {
  return rows.map((r) => (r || []).map(cell)).filter((r) => r.some((c) => c !== ""));
}

// 머리글 줄 찾기 (+ 아래 줄이 등급/백분위 같은 하위 머리글이면 합침)
export function detectHeader(rows) {
  let h = 0, best = -1;
  const PURE_SUB = /^(등급|백분위|표준점수|표점|원점수|석차|점수)$/;
  rows.slice(0, 15).forEach((r, i) => {
    const score = r.filter((c) => HEAD_WORDS.test(c) && !PURE_SUB.test(c.replace(/\s/g, ""))).length;
    if (score > best) { best = score; h = i; }
  });
  const width = Math.max(...rows.map((r) => r.length), 0);
  const top = [];
  let last = "";
  for (let c = 0; c < width; c++) {          // 병합된 머리글 칸 채우기
    const v = rows[h]?.[c] || "";
    if (v) last = v;
    top.push(v || last);
  }
  const next = rows[h + 1] || [];
  const isSub = next.filter((c) => SUB_WORDS.test(c)).length >= 2;
  const labels = top.map((t, c) => {
    const s = isSub ? next[c] || "" : "";
    if (!s) return rows[h]?.[c] || (isSub ? t : "") || "";
    return t === s ? t : `${t} ${s}`.trim();
  });
  return { h, labels, start: h + (isSub ? 2 : 1) };
}

const colName = (i) => { let s = ""; i++; while (i) { s = String.fromCharCode(65 + ((i - 1) % 26)) + s; i = Math.floor((i - 1) / 26); } return s; };
export const colLabel = (labels, i) => `${colName(i)}열${labels[i] ? " · " + labels[i] : ""}`;

const has = (l, ws) => ws.every((w) => (Array.isArray(w) ? w.some((x) => l.includes(x)) : l.includes(w)));

export const SUBJECT_WORDS = {
  kor: ["국어"], mat: ["수학"], eng: ["영어"], his: ["한국사"],
  soc: ["통합사회", "사회", "사탐"], sci: ["통합과학", "과학", "과탐"],
};

export function guessMap(labels, kind) {
  const L = labels.map((l) => l.replace(/\s/g, ""));
  const used = new Set();
  const pick = (test) => {
    const i = L.findIndex((l, j) => !used.has(j) && l && test(l));
    if (i >= 0) used.add(i);
    return i;
  };
  const m = {};
  if (kind === "fin") {
    m.univ = pick((l) => /대학명|^대학$|대학교?$|학교명/.test(l) && !/구분|유형/.test(l));
    m.grp = pick((l) => /구분|대학유형|4년제|전문대/.test(l));
    m.type = pick((l) => /전형/.test(l) && !/일정|일자/.test(l));
    m.major = pick((l) => /모집단위|학과|학부|전공/.test(l));
    m.quota = pick((l) => /모집인원|인원/.test(l));
    m.comp = pick((l) => /경쟁률/.test(l));
    m.exam = pick((l) => /면접|실기|논술|고사|시험일|일정/.test(l));
    m.ann = pick((l) => /발표/.test(l) && !/결과/.test(l));
    m.res = pick((l) => /결과|합격|합불|당락/.test(l));
    m.wait = pick((l) => /예비|순위/.test(l));
  } else if (kind === "naesin") {
    m.n1 = pick((l) => /1학년/.test(l));
    m.n2 = pick((l) => /2학년/.test(l));
    m.n3 = pick((l) => /3학년/.test(l));
    m.nAll = pick((l) => /전체|3개년|전학년|총|종합|평균/.test(l));
  } else {
    for (const [s, words] of Object.entries(SUBJECT_WORDS)) {
      const subj = (l) => words.some((w) => l.includes(w));
      if (s === "eng" || s === "his") {
        const a = pick((l) => subj(l) && /등급/.test(l));
        m[s] = a >= 0 ? a : pick((l) => subj(l) && !/원점수|표준|백분위/.test(l));
      } else {
        m[`${s}_g`] = pick((l) => subj(l) && /등급/.test(l));
        m[`${s}_p`] = pick((l) => subj(l) && /백분위/.test(l));
      }
    }
  }
  for (const k of Object.keys(m)) if (m[k] < 0) delete m[k];
  return m;
}

export function guessKey(labels) {
  const L = labels.map((l) => l.replace(/\s/g, ""));
  for (const re of [/카드/, /학번/, /이름|성명/]) {
    const i = L.findIndex((l) => re.test(l));
    if (i >= 0) return i;
  }
  return -1;
}

export function cleanVal(v) {
  return cell(v).replace(/등급$/, "").trim();
}

// 대응표 텍스트 (엑셀에서 두 열 복사: "학번<탭>J001" 또는 "이름 J001") → Map
export function parseLookup(text) {
  const m = new Map();
  for (const line of String(text || "").split(/\r?\n/)) {
    const parts = line.split(/[\t,]+|\s{2,}|\s(?=[Jj]\d{3}\s*$)/).map(cell).filter(Boolean);
    if (parts.length < 2) continue;
    const id = parts.find((p) => /^[Jj]\d{3}$/.test(p))?.toUpperCase();
    const key = parts.find((p) => p !== id);
    if (id && key) m.set(key.replace(/\s/g, ""), id);
  }
  return m;
}

// 표 → [{key, num, vals}] ; num 은 카드 번호 J001 (없으면 null)
export function extract(rows, start, map, keyIdx, idRe, lookup) {
  const out = [];
  for (const r of rows.slice(start)) {
    const key = cell(r[keyIdx]);
    if (!key || HEAD_WORDS.test(key) && !/\d/.test(key)) continue;
    const k = key.replace(/\s/g, "");
    const num = idRe.test(k) ? k : (lookup.get(k) || null);
    const vals = {};
    for (const [f, i] of Object.entries(map)) {
      if (i == null || i < 0) continue;
      const v = cleanVal(r[i]);
      if (v !== "") vals[f] = v;
    }
    if (Object.keys(vals).length) out.push({ key, num, vals });
  }
  return out;
}

// pdf.js 텍스트 조각 → 줄/칸
export function pdfItemsToRows(pages) {
  const rows = [];
  for (const items of pages) {
    const lines = [];
    for (const it of items) {
      const s = cell(it.str); if (!s) continue;
      const x = it.transform[4], y = it.transform[5], w = it.width || s.length * 5;
      let line = lines.find((l) => Math.abs(l.y - y) < 3);
      if (!line) { line = { y, parts: [] }; lines.push(line); }
      line.parts.push({ x, w, s });
    }
    lines.sort((a, b) => b.y - a.y);
    for (const l of lines) {
      l.parts.sort((a, b) => a.x - b.x);
      const cells = [];
      let prevEnd = -Infinity;
      for (const p of l.parts) {
        const gap = p.x - prevEnd;
        if (cells.length && gap > -1 && gap < 1.5) cells[cells.length - 1] += p.s; // 한 글자씩 쪼개진 조각만 이어 붙임
        else cells.push(p.s);
        prevEnd = p.x + p.w;
      }
      rows.push(cells);
    }
  }
  return rows;
}

// ───────── 최종 수시 지원 결과 파일 비교 ─────────
const normU = (v) => cell(v).replace(/\s|\(.*?\)|（.*?）/g, "").replace(/대학교$/, "대").replace(/대학$/, "대");
const normM = (v) => cell(v).replace(/\s|\(.*?\)|（.*?）/g, "");
// 발표 결과 글자 → 앱의 체크 항목
export function finResult(text, RESULT, ABSENT) {
  const t = cell(text).replace(/\s/g, ""); const out = {};
  if (!t) return out;
  if (/불참|결시|미응시|미참석/.test(t)) out.absent = ABSENT.find((a) => t.includes(a.slice(0, 2))) || ABSENT[0];
  else if (/예비|대기/.test(t)) { out.res = RESULT[2]; const n = t.match(/\d+/); if (n) out.wait = n[0]; }
  else if (/불합|탈락|불$/.test(t)) out.res = RESULT[3];
  else if (/1단계|1차|단계합격/.test(t)) out.res = RESULT[0];
  else if (/합격|합$|추합|최초/.test(t)) out.res = RESULT[1];
  return out;
}
export function finGroup(grpText, univ) {
  const g = cell(grpText);
  if (/전문/.test(g)) return "j";
  if (/4년|일반|대학교/.test(g)) return "u";
  const u = cell(univ).replace(/\s/g, "");
  return /전문대|보건대|폴리텍|대학$/.test(u) && !/대학교$/.test(u) ? "j" : "u";
}
// 한 카드: 지금 적힌 최종 지원(fin)과 파일 줄들을 비교 → [{id, group, univ, major, kind:'add'|'chg'|'miss', changes:[{f, from, to}]}]
export function finDiff(fin, fileRows, FIELDS_F, filledMax) {
  const ex = Object.entries(fin || {}).filter(([id, r]) => /^[uj][1-9]\d*$/.test(id) && r && cell(r.univ))
    .map(([id, r]) => ({ id, group: id[0], r, used: false }));
  const next = { u: filledMax(fin, "u"), j: filledMax(fin, "j") };
  const out = [];
  for (const v of fileRows) {
    if (!cell(v.univ)) continue;
    const m = ex.find((e) => !e.used && normU(e.r.univ) === normU(v.univ)
      && (!cell(v.major) || !cell(e.r.major) || normM(e.r.major) === normM(v.major) || normM(e.r.major).includes(normM(v.major)) || normM(v.major).includes(normM(e.r.major))));
    if (m) {
      m.used = true;
      const changes = FIELDS_F.filter((f) => cell(v[f]) && cell(v[f]) !== cell(m.r[f])).map((f) => ({ f, from: cell(m.r[f]), to: cell(v[f]) }));
      if (changes.length) out.push({ id: m.id, group: m.group, univ: m.r.univ, major: m.r.major || "", kind: "chg", changes });
    } else {
      const g = finGroup(v.grp, v.univ);
      const id = g + (++next[g]);
      out.push({ id, group: g, univ: v.univ, major: v.major || "", kind: "add",
        changes: FIELDS_F.filter((f) => cell(v[f])).map((f) => ({ f, from: "", to: cell(v[f]) })) });
    }
  }
  for (const e of ex) if (!e.used) out.push({ id: e.id, group: e.group, univ: e.r.univ, major: e.r.major || "", kind: "miss", changes: [] });
  return out;
}
