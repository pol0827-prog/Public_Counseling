// 서버 공용: Firebase 관리자 연결 + 개인번호 암호화
import admin from "firebase-admin";
import crypto from "node:crypto";

export function init() {
  if (!admin.apps.length) {
    const sa = JSON.parse(Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_B64 || "", "base64").toString("utf8"));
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
