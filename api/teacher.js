// 교사 로그인: Google 계정 없이 '교사 비밀번호'로만 들어옴.
// 처음 들어온 사람이 비밀번호를 정하면, 그 뒤로는 그 비밀번호로만 들어올 수 있음.
// 서버에는 비밀번호가 아니라 되돌릴 수 없는 암호값만 저장 (이메일·계정 정보 없음).
import crypto from "node:crypto";
import { init, numKey } from "../lib/fb.js";

const WINDOW = 15 * 60 * 1000;
const MAX_FAILS = 5;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hashPw = (pw, salt) => numKey(`teacher:${salt}:${pw}`);
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  let admin;
  try { admin = init(); numKey("0"); } catch (e) { return res.status(500).json({ error: "서버 설정을 확인하세요: " + e.message }); }
  const db = admin.firestore();
  const ownerRef = db.doc("config/owner");

  // 교사 비밀번호가 정해졌는지만 알려 줌
  if (req.method === "GET") return res.json({ setup: !(await ownerRef.get()).exists });
  if (req.method !== "POST") return res.status(405).json({ error: "잘못된 요청입니다." });

  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  const rateRef = db.collection("_rate").doc("t-" + crypto.createHash("sha256").update(`${process.env.RATE_SALT || "salt"}:${ip}`).digest("hex").slice(0, 30));
  const now = Date.now();
  let r = (await rateRef.get()).data() || { fails: 0, since: now };
  if (now - r.since > WINDOW) r = { fails: 0, since: now };
  if (r.fails >= MAX_FAILS) return res.status(429).json({ error: "비밀번호를 여러 번 틀려 15분 동안 막혔습니다." });

  const { password, newPassword, setup } = req.body || {};
  const pw = String(password || "");
  if (pw.length < 8) return res.status(400).json({ error: "교사 비밀번호는 8자 이상입니다." });

  const fail = async () => {
    await rateRef.set({ fails: r.fails + 1, since: r.since });
    await sleep(700);
    return res.status(401).json({ error: "교사 비밀번호가 맞지 않습니다." });
  };
  const token = () => admin.auth().createCustomToken("teacher", { role: "teacher" });

  // 처음 한 번: 비밀번호 정하기 (이미 정해져 있으면 거부)
  if (setup) {
    const salt = crypto.randomBytes(16).toString("hex");
    try {
      await db.runTransaction(async (tx) => {
        if ((await tx.get(ownerRef)).exists) throw new Error("exists");
        tx.create(ownerRef, { salt, hash: hashPw(pw, salt), at: now });
      });
    } catch { return res.status(409).json({ error: "교사 비밀번호가 이미 정해져 있습니다. 그 비밀번호로 로그인하세요." }); }
    return res.json({ token: await token() });
  }

  const o = await ownerRef.get();
  if (!o.exists) return res.status(409).json({ error: "아직 교사 비밀번호가 없습니다. 먼저 비밀번호를 정하세요." });
  if (!same(hashPw(pw, o.data().salt), o.data().hash)) return fail();

  // 비밀번호 바꾸기 (지금 비밀번호가 맞을 때만)
  if (newPassword !== undefined) {
    const np = String(newPassword || "");
    if (np.length < 8) return res.status(400).json({ error: "새 비밀번호는 8자 이상입니다." });
    const salt = crypto.randomBytes(16).toString("hex");
    await ownerRef.set({ salt, hash: hashPw(np, salt), at: now });
    return res.json({ ok: true });
  }
  return res.json({ token: await token() });
}
