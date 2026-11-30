// 서버 공용: Firebase 관리자 연결 + 개인번호 암호화
import admin from "firebase-admin";
import crypto from "node:crypto";

export function init() {
  if (!admin.apps.length) {
    // Vercel 환경변수 FIREBASE_SERVICE_ACCOUNT 에 비공개 키 JSON 파일 내용을 그대로 붙여 넣음 (base64 값도 받음)
    let raw = (process.env.FIREBASE_SERVICE_ACCOUNT || "").trim();
    if (!raw && process.env.FIREBASE_SERVICE_ACCOUNT_B64) raw = Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_B64, "base64").toString("utf8").trim();
    if (!raw) throw new Error("Vercel 환경변수 FIREBASE_SERVICE_ACCOUNT 가 비어 있습니다. 넣은 뒤 Redeploy 하세요.");
    if (!raw.startsWith("{")) raw = Buffer.from(raw, "base64").toString("utf8").trim();
    let sa;
    try { sa = JSON.parse(raw); } catch { throw new Error("FIREBASE_SERVICE_ACCOUNT 값이 올바르지 않습니다. JSON 파일 내용을 { 부터 } 까지 통째로 붙여 넣으세요."); }
    if (!sa.private_key || !sa.client_email) throw new Error("FIREBASE_SERVICE_ACCOUNT 에 비공개 키 JSON 파일(서비스 계정 키)을 넣으세요.");
    admin.initializeApp({ credential: admin.credential.cert(sa) });
  }
  return admin;
}

// 개인번호는 저장하지 않고, 비밀 키(NUMBER_PEPPER)로 만든 되돌릴 수 없는 값만 저장합니다.
// 6자리 숫자는 경우의 수가 적어서, 비밀 키 없이 만든 값은 쉽게 거꾸로 찾아낼 수 있기 때문입니다.
export function numKey(num) {
  const pepper = process.env.NUMBER_PEPPER;
  if (!pepper || pepper.length < 16) throw new Error("NUMBER_PEPPER 환경변수(16자 이상)를 설정하세요.");
  // 비밀 키 + 일부러 느린 계산(scrypt): 저장소와 비밀 키가 함께 털려도 번호를 하나씩 맞춰 보기 매우 어렵게
  return crypto.scryptSync(String(num), "counsel-card:" + pepper, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString("hex");
}
