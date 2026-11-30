// ▼▼▼ 이 파일만 학교 상황에 맞게 고치면 됩니다 ▼▼▼

// Firebase 콘솔 → 프로젝트 설정 → 내 앱(웹) → SDK 설정 및 구성 에서 복사
export const firebaseConfig = {
  apiKey: "AIzaSyBLQOqLWz97JZc0Wxw_HNxaB-7wPGpmz-c",
  authDomain: "public-counseling-b7d6e.firebaseapp.com",
  projectId: "public-counseling-b7d6e",
  storageBucket: "public-counseling-b7d6e.firebasestorage.app",
  messagingSenderId: "710217657015",
  appId: "1:710217657015:web:549a31c7be1150ad56fb32",
};

// 교사: Google 계정을 쓰지 않습니다. 배포 후 처음 교사 화면에서 정한 '교사 비밀번호'로만 들어옵니다.

// 개인번호(6자리)는 선생님이 정한 방법으로 만들어 카드를 만들 때 직접 넣습니다. 만드는 방법은 앱에 적지 않습니다.

export const EXAM_YEAR = 2028;     // 대입 학년도
export const GRADE = 3;            // 학년
export const IDLE_LOGOUT_MIN = 30; // 이 시간(분) 동안 조작이 없으면 자동 로그아웃
