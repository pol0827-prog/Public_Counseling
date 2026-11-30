// 학생·학부모 접속: 입력한 개인번호의 암호값으로 카드를 찾아, 그 카드만 열 수 있는 로그인 토큰을 발급합니다.
// 아무 번호나 넣어 보는 시도를 막기 위해 실패 횟수를 제한합니다.
import crypto from "node:crypto";
import { init, numKey } from "../lib/fb.js";

const WINDOW = 15 * 60 * 1000;   // 15분
const MAX_FAILS_PER_IP = 5;      // 한 접속지에서 15분에 5번 틀리면 잠금
const MAX_FAILS_GLOBAL = 60;     // 전체 합계 1시간에 60번 틀리면 전체 잠금(번호 훑기 차단)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "잘못된 요청입니다." });
  let admin;
  try { admin = init(); numKey("0"); } catch (e) { return res.status(500).json({ error: "서버 설정을 확인하세요: " + e.message }); }

  const db = admin.firestore();
  const now = Date.now();
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  const ipKey = crypto.createHash("sha256").update(`${process.env.RATE_SALT || "salt"}:${ip}`).digest("hex").slice(0, 32);
  const ipRef = db.collection("_rate").doc(ipKey);
  const gRef = db.collection("_rate").doc("global");

  const [ipSnap, gSnap] = await Promise.all([ipRef.get(), gRef.get()]);
  let ipR = ipSnap.data() || { fails: 0, since: now };
  let gR = gSnap.data() || { fails: 0, since: now };
  if (now - ipR.since > WINDOW) ipR = { fails: 0, since: now };
  if (now - gR.since > 60 * 60 * 1000) gR = { fails: 0, since: now };
  if (ipR.fails >= MAX_FAILS_PER_IP)
    return res.status(429).json({ error: "잘못 입력한 횟수가 많아 15분 동안 접속이 막혔습니다." });
  if (gR.fails >= MAX_FAILS_GLOBAL)
    return res.status(429).json({ error: "지금은 접속이 잠시 막혀 있습니다. 잠시 후 다시 시도하거나 선생님께 알려 주세요." });

  // 교사가 발급한 6자리 번호만 통과 (번호는 저장하지 않고 암호값으로만 확인)
  const n = String((req.body || {}).num || "").replace(/\D/g, "");
  const want = (req.body || {}).role; // 로그인 화면에서 고른 '학생' / '학부모'
  if (!/^\d{6}$/.test(n)) return res.status(400).json({ error: "개인번호는 6자리 숫자입니다." });
  if (!["student", "parent"].includes(want)) return res.status(400).json({ error: "학생인지 학부모인지 먼저 골라 주세요." });

  let role = null, cardId = null;
  const k = await db.doc(`keys/${numKey(n)}`).get();
  if (k.exists && k.data().role === want && (await db.doc(`cards/${k.data().cardId}`).get()).exists) {
    role = want; cardId = k.data().cardId;
  }
  if (!role) {
    await Promise.all([
      ipRef.set({ fails: ipR.fails + 1, since: ipR.since }),
      gRef.set({ fails: gR.fails + 1, since: gR.since }),
    ]);
    await sleep(600);
    return res.status(401).json({ error: want === "student" ? "학생 개인번호를 확인하세요." : "학부모 개인번호를 확인하세요." });
  }

  const token = await admin.auth().createCustomToken(`${role}-${cardId}`, { cardId, role });
  return res.status(200).json({ token });
}
