// ===== 관리자 설정 =====
// Apps Script를 "웹 앱"으로 배포한 뒤 받은 주소(https://script.google.com/macros/s/.../exec)를 붙여 넣으세요.
// 비워 두면 제출 기능이 "설정 전" 상태로 표시됩니다.
window.APP_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbxop8xcyLS-5y15p3NESK4rnteKjuoOevVVBOvAEsOeQnriWdAZVyPpYdAmGUl9lDAYRA/exec',

  // 화면에 표시할 제출 기한(실제 마감 차단은 Code.gs의 DEADLINE에서 설정)
  materialDeadline: '2027. 2. 5.(금)',
  bookDeadline: '추후 안내',
  teamDeadline: '추후 안내',   // 팀장 제출([붙임3]·[붙임4]) 표시용 기한

  // 1인당 한도(원)
  limits: { material: 500000, book: 50000 },

  // 수업재료 단가 기재 기준: 실구매가격 + 15%
  markup: 0.15,
};
