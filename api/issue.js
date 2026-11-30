// 교사 전용: 카드의 학생·학부모 개인번호 발급(재발급)·삭제. 번호 자체는 저장하지 않음.
import { init, numKey } from "../lib/fb.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "잘못된 요청입니다." });
  let admin;
  try { admin = init(); numKey("0"); } catch (e) { return res.status(500).json({ error: "서버 설정을 확인하세요: " + e.message }); }
  const db = admin.firestore();

  // 교사 확인: 교사 비밀번호로 받은 로그인 토큰(role: teacher)만 통과
  const token = String(req.headers.authorization || "").replace(/^Bearer /, "");
  let role;
  try { role = (await admin.auth().verifyIdToken(token)).role; } catch { return res.status(401).json({ error: "다시 로그인하세요." }); }
  if (role !== "teacher") return res.status(403).json({ error: "교사만 발급할 수 있습니다." });

  const { cardId, student, parent, remove } = req.body || {};
  if (typeof cardId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(cardId)) return res.status(400).json({ error: "카드를 찾을 수 없습니다." });
  const old = await db.collection("keys").where("cardId", "==", cardId).get();

  if (remove) { // 카드 삭제 때 번호도 함께 지움
    const b = db.batch(); old.docs.forEach((d) => b.delete(d.ref)); await b.commit();
    return res.json({ ok: true });
  }

  const s = String(student || ""), p = String(parent || "");
  if (!/^\d{6}$/.test(s) || !/^\d{6}$/.test(p) || s === p)
    return res.status(400).json({ error: "번호 형식을 확인하세요." });
  if (!(await db.doc(`cards/${cardId}`).get()).exists) return res.status(404).json({ error: "카드를 찾을 수 없습니다." });

  const ks = numKey(s), kp = numKey(p);
  const [a, c] = await Promise.all([db.doc(`keys/${ks}`).get(), db.doc(`keys/${kp}`).get()]);
  if (a.exists && a.data().cardId !== cardId) return res.status(409).json({ error: "학생 번호가 다른 카드에서 이미 쓰이고 있습니다. 다른 번호를 정해 주세요." });
  if (c.exists && c.data().cardId !== cardId) return res.status(409).json({ error: "학부모 번호가 다른 카드에서 이미 쓰이고 있습니다. 다른 번호를 정해 주세요." });

  const b = db.batch();
  old.docs.forEach((d) => { if (d.id !== ks && d.id !== kp) b.delete(d.ref); });
  b.set(db.doc(`keys/${ks}`), { cardId, role: "student" });
  b.set(db.doc(`keys/${kp}`), { cardId, role: "parent" });
  await b.commit();
  return res.json({ ok: true });
}
