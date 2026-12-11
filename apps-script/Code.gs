/**
 * 2027학년도 충청남도교육청과학교육원영재교육원
 * 수업재료 · 참고도서 구입 목록 자동 취합 (Google Apps Script)
 *
 * 설치 방법은 저장소의 README.md를 참고하세요.
 * 이 스크립트는 "구글 스프레드시트 > 확장 프로그램 > Apps Script"에 붙여 넣어 사용합니다.
 */

// ===== 관리자 설정 =====
// 지도강사에게 단톡방으로 알려 줄 제출 코드입니다. 반드시 바꿔서 사용하세요.
const PASSCODE = '2027gifted';
// 1인당 한도(원)
const LIMIT = { material: 500000, book: 50000 };
// 제출 마감 이후 제출을 막으려면 날짜를 넣으세요. 예: '2027-02-05T23:59:59+09:00' (빈 문자열이면 마감 없음)
const DEADLINE = { material: '', book: '' };

// [팀장 제출] 붙임3·붙임4 파일 제출용 코드(팀장에게만 알려 주세요)
const TEAM_PASSCODE = '2027leader';
// 팀장 제출 마감(빈 문자열이면 마감 없음). 예: '2027-01-13T23:59:59+09:00'
const TEAM_DEADLINE = '';
// 파일을 저장할 구글 드라이브 폴더 ID(비워 두면 '2027 영재교육원 팀장 제출 자료' 폴더를 자동으로 만듭니다)
const FOLDER_ID = '';
// =======================

const DOCS = { plan3: '붙임3_영역별 교과활동 편성', plan4: '붙임4_학급별 연간 운영 계획' };
const MAX_FILE = 10 * 1024 * 1024; // 파일 1개 최대 10MB

// [교과수업 일정] 누리집에서 일정을 입력·수정할 관리자 비밀번호(관리자만 알고 있어야 합니다)
const ADMIN_PASSWORD = 'admin2027!';
const SCHED_CLASSES = ['중3과학', '중3수학', '중1로봇', '중2로봇', '중3로봇'];
const SCHED_BLOCKS = ['1~2', '3~4', '5~6', '7~8'];
const SCHED_DATES = ['2027.3.27.(토)', '2027.4.10.(토)', '2027.4.17.(토)', '2027.5.15.(토)',
  '2027.5.22.(토)', '2027.6.12.(토)', '2027.6.26.(토)', '2027.7.10.(토)'];

const AREAS = ['과학', '수학', '로봇'];
const CLASSES = { '중3과학': '과학', '중3수학': '수학', '중1로봇': '로봇', '중2로봇': '로봇', '중3로봇': '로봇' };

const HEAD = {
  material: ['순', '품목', '규격', '단가', '수량', '금액', '구입 링크', '배송지', '지도강사', '연락처', '비고', '학급', '소속교', '제출일시'],
  book: ['순', '도서명(저자)', '금액', '구입 링크', '배송지', '지도교사', '연락처', '비고', '학급', '소속교', '제출일시'],
};
const TITLE = {
  material: '2027학년도 충청남도교육청과학교육원영재교육원 수업재료 구입 목록',
  book: '2027학년도 충청남도교육청과학교육원영재교육원 수업교재 개발을 위한 도서 구입 목록',
};
const PREFIX = { material: '수업재료_', book: '참고도서_' };
const LABEL = { material: '수업재료', book: '참고도서' };
// 열 위치(1부터): 지도강사 이름, 연락처, 금액
const COL = {
  material: { name: 9, phone: 10, amount: 6, cls: 12, school: 13, time: 14 },
  book: { name: 6, phone: 7, amount: 3, cls: 9, school: 10, time: 11 },
};
const DATA_ROW = 3; // 1행: 제목, 2행: 머리글, 3행부터 자료

function doGet() {
  return json_({ ok: true, service: 'gifted-2027-collector' });
}

function doPost(e) {
  let req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: '요청 형식이 올바르지 않습니다.' });
  }
  const code = String(req.passcode || '').trim();
  const action = String(req.action || '');
  const isAdmin = code === ADMIN_PASSWORD;
  if (action === 'schedSave' || action === 'schedAdmin' || action === 'schedHistory' || action === 'schedVersion') {
    if (!isAdmin) return json_({ ok: false, error: '관리자 비밀번호가 올바르지 않습니다.' });
  } else if (action === 'schedGet') {
    if (code !== PASSCODE && !isAdmin) return json_({ ok: false, error: '제출 코드가 올바르지 않습니다. 단톡방 안내를 확인해 주세요.' });
  } else {
    const isTeam = action.indexOf('team') === 0;
    if (code !== (isTeam ? TEAM_PASSCODE : PASSCODE)) {
      return json_({ ok: false, error: (isTeam ? '팀장 제출 코드' : '제출 코드') + '가 올바르지 않습니다. 단톡방 안내를 확인해 주세요.' });
    }
  }
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    if (req.action === 'submit') return json_(submit_(req));
    if (req.action === 'lookup') return json_(lookup_(req));
    if (req.action === 'delete') return json_(remove_(req));
    if (req.action === 'teamSubmit') return json_(teamSubmit_(req));
    if (req.action === 'teamStatus') return json_(teamStatus_());
    if (req.action === 'schedGet') return json_(schedGet_(false));
    if (req.action === 'schedAdmin') return json_(schedGet_(true));
    if (req.action === 'schedSave') return json_(schedSave_(req));
    if (req.action === 'schedHistory') return json_(schedHistory_());
    if (req.action === 'schedVersion') return json_(schedVersion_(req.version));
    return json_({ ok: false, error: '알 수 없는 요청입니다.' });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

// ---------- 제출 ----------
function submit_(req) {
  const type = req.type;
  if (!HEAD[type]) throw new Error('구분(type)이 올바르지 않습니다.');
  if (DEADLINE[type] && new Date() > new Date(DEADLINE[type])) {
    throw new Error(LABEL[type] + ' 목록 제출 기간이 끝났습니다. 담당자에게 문의해 주세요.');
  }
  const t = req.teacher || {};
  const name = clean_(t.name), phone = normPhone_(t.phone), cls = clean_(t.cls), school = clean_(t.school);
  const address = clean_(t.address);
  if (!name) throw new Error('지도강사 이름을 입력해 주세요.');
  if (!phone) throw new Error('연락처를 입력해 주세요.');
  const area = CLASSES[cls];
  if (!area) throw new Error('학급을 선택해 주세요.');
  const items = (req.items || []).filter(function (it) {
    return clean_(type === 'material' ? it.name : it.title);
  });
  if (!items.length) throw new Error('구입할 항목을 1개 이상 입력해 주세요.');
  if (items.length > 100) throw new Error('항목은 100개까지 입력할 수 있습니다.');

  // 같은 강사(이름+연락처)가 같은 학급으로 이전에 제출한 내용은 지우고 새로 기록합니다(수정 제출).
  const removed = deleteRows_(type, name, phone, cls);

  const sh = sheet_(type, area);
  const now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
  let total = 0;
  const rows = items.map(function (it) {
    const ship = clean_(it.ship) || address;
    if (type === 'material') {
      const price = num_(it.unitPrice), qty = num_(it.qty), amt = price * qty;
      total += amt;
      return ['', txt_(it.name), txt_(it.spec), price, qty, amt, txt_(it.link), txt_(ship),
        txt_(name), phone, txt_(it.note), cls, txt_(school), now];
    }
    const amt = num_(it.price);
    total += amt;
    return ['', txt_(it.title), amt, txt_(it.link), txt_(ship), txt_(name), phone, txt_(it.note), cls, txt_(school), now];
  });
  const start = Math.max(sh.getLastRow() + 1, DATA_ROW);
  sh.getRange(start, 1, rows.length, rows[0].length).setValues(rows);
  renumber_(sh);
  rebuildSummary_();
  log_([now, LABEL[type], cls, name, school, phone, items.length, total, removed ? '수정 제출' : '신규 제출']);

  return { ok: true, count: items.length, total: total, limit: LIMIT[type], replaced: removed > 0, time: now };
}

// ---------- 내 제출 확인 ----------
function lookup_(req) {
  const type = req.type;
  if (!HEAD[type]) throw new Error('구분(type)이 올바르지 않습니다.');
  const name = clean_(req.name), phone = normPhone_(req.phone);
  if (!name || !phone) throw new Error('이름과 연락처를 입력해 주세요.');
  const c = COL[type];
  const out = [];
  let total = 0, school = '', time = '';
  const classes = [];
  AREAS.forEach(function (area) {
    const sh = SpreadsheetApp.getActive().getSheetByName(PREFIX[type] + area);
    if (!sh || sh.getLastRow() < DATA_ROW) return;
    const vals = sh.getRange(DATA_ROW, 1, sh.getLastRow() - DATA_ROW + 1, HEAD[type].length).getValues();
    vals.forEach(function (r) {
      if (clean_(r[c.name - 1]) === name && normPhone_(r[c.phone - 1]) === phone) {
        total += num_(r[c.amount - 1]);
        if (classes.indexOf(r[c.cls - 1]) < 0) classes.push(r[c.cls - 1]);
        school = r[c.school - 1];
        if (tstr_(r[c.time - 1]) > time) time = tstr_(r[c.time - 1]);
        out.push(type === 'material'
          ? { cls: r[c.cls - 1], name: r[1], spec: r[2], unitPrice: r[3], qty: r[4], amount: r[5], link: r[6], ship: r[7], note: r[10] }
          : { cls: r[c.cls - 1], title: r[1], price: r[2], link: r[3], ship: r[4], note: r[7] });
      }
    });
  });
  return { ok: true, items: out, total: total, limit: LIMIT[type], classes: classes, school: school, time: time };
}

// ---------- 제출 취소 ----------
function remove_(req) {
  const type = req.type;
  if (!HEAD[type]) throw new Error('구분(type)이 올바르지 않습니다.');
  const name = clean_(req.name), phone = normPhone_(req.phone);
  if (!name || !phone) throw new Error('이름과 연락처를 입력해 주세요.');
  const n = deleteRows_(type, name, phone, clean_(req.cls));
  rebuildSummary_();
  const now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
  log_([now, LABEL[type], clean_(req.cls), name, '', phone, 0, 0, '제출 취소(' + n + '건 삭제)']);
  return { ok: true, deleted: n };
}

// ---------- 시트 도우미 ----------
function sheet_(type, area) {
  const ss = SpreadsheetApp.getActive();
  const nm = PREFIX[type] + area;
  let sh = ss.getSheetByName(nm);
  if (sh) return sh;
  sh = ss.insertSheet(nm);
  const head = HEAD[type];
  sh.getRange(1, 1).setValue(TITLE[type] + '(' + area + ')').setFontWeight('bold').setFontSize(13);
  sh.getRange(2, 1, 1, head.length).setValues([head]).setFontWeight('bold')
    .setBackground('#dbe4f0').setHorizontalAlignment('center');
  sh.setFrozenRows(2);
  // 연락처·링크 등은 텍스트로 유지(앞자리 0 보존)
  if (type === 'material') {
    sh.getRange('D:D').setNumberFormat('#,##0');
    sh.getRange('F:F').setNumberFormat('#,##0');
    sh.getRange('J:J').setNumberFormat('@');
    sh.setColumnWidths(2, 1, 220); sh.setColumnWidth(7, 260); sh.setColumnWidth(8, 220);
  } else {
    sh.getRange('C:C').setNumberFormat('#,##0');
    sh.getRange('G:G').setNumberFormat('@');
    sh.setColumnWidths(2, 1, 280); sh.setColumnWidth(4, 260); sh.setColumnWidth(5, 220);
  }
  return sh;
}

function deleteRows_(type, name, phone, cls) {
  const c = COL[type];
  let n = 0;
  AREAS.forEach(function (area) {
    const sh = SpreadsheetApp.getActive().getSheetByName(PREFIX[type] + area);
    if (!sh || sh.getLastRow() < DATA_ROW) return;
    const vals = sh.getRange(DATA_ROW, 1, sh.getLastRow() - DATA_ROW + 1, HEAD[type].length).getValues();
    for (let i = vals.length - 1; i >= 0; i--) {
      if (clean_(vals[i][c.name - 1]) === name && normPhone_(vals[i][c.phone - 1]) === phone &&
          (!cls || clean_(vals[i][c.cls - 1]) === cls)) {
        sh.deleteRow(DATA_ROW + i);
        n++;
      }
    }
    renumber_(sh);
  });
  return n;
}

function renumber_(sh) {
  const n = sh.getLastRow() - DATA_ROW + 1;
  if (n < 1) return;
  const nums = [];
  for (let i = 1; i <= n; i++) nums.push([i]);
  sh.getRange(DATA_ROW, 1, n, 1).setValues(nums);
}

function rebuildSummary_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName('취합요약');
  if (!sh) { sh = ss.insertSheet('취합요약', 0); }
  sh.clear();
  const head = ['구분', '영역', '학급', '지도강사', '소속교', '연락처', '항목 수', '합계(원)', '한도(원)', '잔액(원)', '상태', '최종 제출'];
  const rows = [];
  ['material', 'book'].forEach(function (type) {
    const c = COL[type];
    const map = {};
    AREAS.forEach(function (area) {
      const s = ss.getSheetByName(PREFIX[type] + area);
      if (!s || s.getLastRow() < DATA_ROW) return;
      const vals = s.getRange(DATA_ROW, 1, s.getLastRow() - DATA_ROW + 1, HEAD[type].length).getValues();
      vals.forEach(function (r) {
        const key = clean_(r[c.name - 1]) + '|' + normPhone_(r[c.phone - 1]);
        if (!map[key]) map[key] = { area: area, cls: '', name: r[c.name - 1], school: r[c.school - 1],
          phone: normPhone_(r[c.phone - 1]), n: 0, sum: 0, time: '' };
        if ((', ' + map[key].cls + ', ').indexOf(', ' + r[c.cls - 1] + ', ') < 0) {
          map[key].cls = map[key].cls ? map[key].cls + ', ' + r[c.cls - 1] : String(r[c.cls - 1]);
        }
        if (map[key].area.indexOf(area) < 0) map[key].area += ', ' + area;
        map[key].n++;
        map[key].sum += num_(r[c.amount - 1]);
        if (tstr_(r[c.time - 1]) > map[key].time) map[key].time = tstr_(r[c.time - 1]);
      });
    });
    Object.keys(map).sort(function (a, b) {
      const x = map[a], y = map[b];
      return (x.cls + x.name).localeCompare(y.cls + y.name);
    }).forEach(function (k) {
      const m = map[k], left = LIMIT[type] - m.sum;
      rows.push([LABEL[type], m.area, m.cls, m.name, m.school, m.phone, m.n, m.sum, LIMIT[type], left,
        left < 0 ? '한도 초과' : '정상', m.time]);
    });
  });
  sh.getRange(1, 1).setValue('수업재료 · 참고도서 구입 목록 취합 요약 (자동 생성 — 직접 수정하지 마세요)').setFontWeight('bold');
  sh.getRange(2, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#dbe4f0');
  if (rows.length) {
    sh.getRange(3, 1, rows.length, head.length).setValues(rows);
    sh.getRange(3, 6, rows.length, 1).setNumberFormat('@');
    sh.getRange(3, 8, rows.length, 3).setNumberFormat('#,##0');
  }
  sh.setFrozenRows(2);
}

function log_(row) {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName('제출기록');
  if (!sh) {
    sh = ss.insertSheet('제출기록');
    sh.getRange(1, 1, 1, 9).setValues([['일시', '구분', '학급', '지도강사', '소속교', '연락처', '항목 수', '합계', '처리']])
      .setFontWeight('bold');
    sh.getRange('F:F').setNumberFormat('@');
  }
  sh.appendRow(row);
}

// ---------- 값 정리 ----------
// 시트가 날짜·시각 문자열을 날짜 값으로 바꿔 저장한 경우에도 같은 형식으로 돌려줍니다.
function tstr_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
  return String(v == null ? '' : v);
}
function clean_(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
function normPhone_(v) {
  const d = String(v == null ? '' : v).replace(/\D/g, '');
  if (!d) return '';
  const p = d.length === 10 && d.indexOf('1') === 0 ? '0' + d : d; // 엑셀에서 앞자리 0이 빠진 경우
  if (p.length === 11) return p.slice(0, 3) + '-' + p.slice(3, 7) + '-' + p.slice(7);
  if (p.length === 10) return p.slice(0, 3) + '-' + p.slice(3, 6) + '-' + p.slice(6);
  return p;
}
function num_(v) {
  const n = Number(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
  return isFinite(n) ? Math.round(n) : 0;
}
// 수식으로 해석되지 않도록(=, +, -, @ 로 시작하는 입력) 앞에 작은따옴표를 붙입니다.
function txt_(v) {
  const s = clean_(v).slice(0, 1000);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- 팀장 제출(붙임3·붙임4 파일) ----------
function teamSubmit_(req) {
  if (TEAM_DEADLINE && new Date() > new Date(TEAM_DEADLINE)) throw new Error('팀장 제출 기간이 끝났습니다. 담당자에게 문의해 주세요.');
  const area = clean_(req.area), name = clean_(req.name), phone = normPhone_(req.phone);
  if (AREAS.indexOf(area) < 0) throw new Error('영역을 선택해 주세요.');
  if (!name) throw new Error('팀장 이름을 입력해 주세요.');
  if (!phone) throw new Error('연락처를 입력해 주세요.');
  const files = (req.files || []).filter(function (f) { return f && DOCS[f.doc] && f.data; });
  if (!files.length) throw new Error('제출할 파일을 1개 이상 선택해 주세요.');

  const now = new Date();
  const stamp = Utilities.formatDate(now, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
  const tag = Utilities.formatDate(now, 'Asia/Seoul', 'yyyyMMdd-HHmm');
  const dir = areaFolder_(area);
  const sh = teamSheet_();
  const saved = [];
  files.forEach(function (f) {
    const orig = clean_(f.name);
    const m = orig.match(/\.(hwp|hwpx|pdf)$/i);
    if (!m) throw new Error(orig + ': 한글(.hwp, .hwpx) 또는 PDF 파일만 제출할 수 있습니다.');
    const bytes = Utilities.base64Decode(f.data);
    if (bytes.length > MAX_FILE) throw new Error(orig + ': 파일이 10MB를 넘습니다.');
    const fname = '[' + area + '] ' + DOCS[f.doc] + '_' + name + '_' + tag + '.' + m[1].toLowerCase();
    const file = dir.createFile(Utilities.newBlob(bytes, f.type || 'application/octet-stream', fname));
    // 같은 영역·문서의 이전 제출은 '이전 제출'로 표시
    const last = sh.getLastRow();
    if (last >= 2) {
      const vals = sh.getRange(2, 1, last - 1, 9).getValues();
      vals.forEach(function (r, i) {
        if (r[1] === area && r[2] === DOCS[f.doc] && r[8] === '최신') sh.getRange(i + 2, 9).setValue('이전 제출');
      });
    }
    sh.appendRow([stamp, area, DOCS[f.doc], txt_(name), phone, txt_(orig), fname, file.getUrl(), '최신']);
    saved.push({ doc: DOCS[f.doc], file: fname });
  });
  log_([stamp, '팀장 제출', area, name, '', phone, saved.length, 0, saved.map(function (x) { return x.doc; }).join(', ')]);
  return { ok: true, time: stamp, saved: saved };
}

function teamStatus_() {
  const sh = teamSheet_();
  const out = {};
  AREAS.forEach(function (a) { out[a] = {}; });
  const last = sh.getLastRow();
  if (last >= 2) {
    sh.getRange(2, 1, last - 1, 9).getValues().forEach(function (r) {
      if (r[8] !== '최신' || !out[r[1]]) return;
      const key = Object.keys(DOCS).filter(function (k) { return DOCS[k] === r[2]; })[0];
      if (key) out[r[1]][key] = { time: tstr_(r[0]), name: r[3], file: r[5] };
    });
  }
  return { ok: true, status: out };
}

function teamSheet_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName('팀장제출');
  if (!sh) {
    sh = ss.insertSheet('팀장제출');
    sh.getRange(1, 1, 1, 9).setValues([['제출일시', '영역', '문서', '팀장', '연락처', '원본 파일명', '저장 파일명', '파일 링크', '상태']])
      .setFontWeight('bold').setBackground('#dbe4f0');
    sh.getRange('E:E').setNumberFormat('@');
    sh.setFrozenRows(1);
  }
  return sh;
}

function rootFolder_() {
  if (FOLDER_ID) return DriveApp.getFolderById(FOLDER_ID);
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('TEAM_FOLDER_ID');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { /* 폴더가 삭제된 경우 새로 만듦 */ }
  }
  const f = DriveApp.createFolder('2027 영재교육원 팀장 제출 자료');
  props.setProperty('TEAM_FOLDER_ID', f.getId());
  return f;
}

function areaFolder_(area) {
  const root = rootFolder_();
  const it = root.getFoldersByName(area);
  return it.hasNext() ? it.next() : root.createFolder(area);
}

// ---------- 교과수업 일정 ----------
// '교과수업일정' 시트: 1행 제목, 2행 머리글, 3행부터 [수업일, 교시, 학급별 지도강사…, 비고]
// 스프레드시트에서 직접 고쳐도 누리집에 그대로 반영됩니다.
function schedSheet_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName('교과수업일정');
  if (sh) return sh;
  sh = ss.insertSheet('교과수업일정');
  const w = SCHED_CLASSES.length + 3;
  sh.getRange(1, 1).setValue('2027학년도 충청남도교육청과학교육원영재교육원 교과수업 일정표(학급별)').setFontWeight('bold').setFontSize(13);
  sh.getRange(2, 1, 1, w).setValues([['수업일', '교시'].concat(SCHED_CLASSES, ['비고'])])
    .setFontWeight('bold').setBackground('#dbe4f0').setHorizontalAlignment('center');
  const rows = [];
  SCHED_DATES.forEach(function (d) {
    SCHED_BLOCKS.forEach(function (b) { rows.push([d, b].concat(SCHED_CLASSES.map(function () { return ''; }), [''])); });
  });
  sh.getRange(3, 1, rows.length, w).setValues(rows);
  sh.setFrozenRows(2);
  return sh;
}

function rosterSheet_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName('지도강사명단');
  if (sh) return sh;
  sh = ss.insertSheet('지도강사명단');
  sh.getRange(1, 1, 1, 2).setValues([['이름', '영역']]).setFontWeight('bold').setBackground('#dbe4f0');
  sh.setFrozenRows(1);
  return sh;
}

function schedGet_(admin) {
  const props = PropertiesService.getScriptProperties();
  const published = props.getProperty('SCHED_PUBLISHED') === '1';
  const updated = props.getProperty('SCHED_UPDATED') || '';
  if (!admin && !published) return { ok: true, published: false };
  const sh = schedSheet_();
  const w = SCHED_CLASSES.length + 3;
  const dates = [];
  const last = sh.getLastRow();
  if (last >= 3) {
    let cur = null;
    sh.getRange(3, 1, last - 2, w).getValues().forEach(function (r) {
      const d = clean_(r[0] instanceof Date ? Utilities.formatDate(r[0], 'Asia/Seoul', 'yyyy.M.d.') : r[0]);
      const b = clean_(r[1]);
      if (!d && !b) return;
      if (d && (!cur || cur.date !== d)) { cur = { date: d, note: '', blocks: [], cells: [] }; dates.push(cur); }
      if (!cur) return;
      cur.blocks.push(b);
      cur.cells.push(SCHED_CLASSES.map(function (c, i) { return clean_(r[2 + i]); }));
      if (!cur.note && clean_(r[w - 1])) cur.note = clean_(r[w - 1]);
    });
  }
  const teachers = [];
  const rs = rosterSheet_();
  if (rs.getLastRow() >= 2) {
    rs.getRange(2, 1, rs.getLastRow() - 1, 2).getValues().forEach(function (r) {
      if (clean_(r[0])) teachers.push({ name: clean_(r[0]), area: clean_(r[1]) });
    });
  }
  const out = { ok: true, published: published, updated: updated, classes: SCHED_CLASSES, dates: dates, teachers: teachers };
  if (admin) out.version = Math.max(0, histSheet_().getLastRow() - 1);
  return out;
}

function schedSave_(req) {
  const before = snap_(schedGet_(true));
  // 편집을 연 뒤에 다른 관리자가 저장했거나 스프레드시트에서 직접 고친 경우 덮어쓰기 전에 확인
  if (!req.force) {
    const hs = histSheet_();
    const curVer = Math.max(0, hs.getLastRow() - 1);
    const lastS = lastSnap_(hs);
    const otherSave = req.baseVersion != null && Number(req.baseVersion) !== curVer;
    const sheetEdit = lastS ? !sameSched_(lastS, before) : false;
    if (otherSave || sheetEdit) {
      return { ok: false, conflict: true, error: otherSave
        ? '편집을 연 뒤에 다른 곳에서 일정이 저장되었습니다(현재 버전 ' + curVer + ').'
        : '편집을 연 뒤에 스프레드시트에서 일정이 직접 수정되었습니다.' };
    }
  }
  const list = req.dates || [];
  if (!list.length || list.length > 20) throw new Error('수업일은 1~20일까지 입력할 수 있습니다.');
  const w = SCHED_CLASSES.length + 3;
  const rows = [];
  list.forEach(function (d) {
    const date = txt_(d.date);
    if (!date) throw new Error('수업일 날짜가 비어 있습니다.');
    const blocks = (d.blocks && d.blocks.length ? d.blocks : SCHED_BLOCKS).slice(0, 8);
    blocks.forEach(function (b, bi) {
      const cells = (d.cells && d.cells[bi]) || [];
      rows.push([date, txt_(b)].concat(SCHED_CLASSES.map(function (c, i) { return txt_(cells[i]); }), [bi === 0 ? txt_(d.note) : '']));
    });
  });
  const sh = schedSheet_();
  const last = sh.getLastRow();
  if (last >= 3) {
    const blank = [];
    for (let i = 0; i < last - 2; i++) blank.push(new Array(w).fill(''));
    sh.getRange(3, 1, last - 2, w).setValues(blank);
  }
  sh.getRange(3, 1, rows.length, w).setValues(rows);

  if (Array.isArray(req.teachers)) {
    const rs = rosterSheet_();
    const rl = rs.getLastRow();
    if (rl >= 2) {
      const blank = [];
      for (let i = 0; i < rl - 1; i++) blank.push(['', '']);
      rs.getRange(2, 1, rl - 1, 2).setValues(blank);
    }
    const t = req.teachers.filter(function (x) { return x && clean_(x.name); }).slice(0, 200)
      .map(function (x) { return [txt_(x.name), txt_(x.area)]; });
    if (t.length) rs.getRange(2, 1, t.length, 2).setValues(t);
  }
  const props = PropertiesService.getScriptProperties();
  const now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
  props.setProperty('SCHED_PUBLISHED', req.published ? '1' : '0');
  props.setProperty('SCHED_UPDATED', now);
  const ver = recordVersion_(before, snap_(schedGet_(true)), now, txt_(req.memo));
  return { ok: true, updated: now, published: !!req.published, rows: rows.length, version: ver };
}

// ---------- 교과수업 일정 수정 이력 ----------
// '일정수정이력' 시트: 저장할 때마다 한 줄(버전)씩 쌓이며, G열에 그 시점의 일정 전체가 들어 있습니다.
const HIST_HEAD = ['버전', '저장일시', '공개', '수정 메모', '변경 칸 수', '변경 내용', '일정 데이터(자동 기록 — 수정하지 마세요)'];

function histSheet_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName('일정수정이력');
  if (sh) return sh;
  sh = ss.insertSheet('일정수정이력');
  sh.getRange(1, 1, 1, HIST_HEAD.length).setValues([HIST_HEAD]).setFontWeight('bold').setBackground('#dbe4f0');
  sh.setFrozenRows(1);
  sh.setColumnWidth(6, 420);
  return sh;
}

function snap_(g) {
  return {
    published: !!g.published,
    dates: (g.dates || []).map(function (x) { return { date: x.date, note: x.note, blocks: x.blocks, cells: x.cells }; }),
    teachers: (g.teachers || []).map(function (t) { return { name: t.name, area: t.area }; }),
  };
}
function sameSched_(a, b) {
  return JSON.stringify({ d: a.dates, t: a.teachers }) === JSON.stringify({ d: b.dates, t: b.teachers });
}
function isBlank_(s) {
  return !s.teachers.length && s.dates.every(function (x) {
    return !x.note && x.cells.every(function (r) { return r.every(function (n) { return !n; }); });
  });
}

// 두 일정의 차이를 사람이 읽을 수 있는 목록으로
function diff_(a, b) {
  const out = [];
  const key = function (s) {
    const m = {};
    s.dates.forEach(function (x) {
      x.blocks.forEach(function (bl, bi) {
        SCHED_CLASSES.forEach(function (c, ci) { m[x.date + '|' + bl + '|' + c] = (x.cells[bi] || [])[ci] || ''; });
      });
    });
    return m;
  };
  const da = a.dates.map(function (x) { return x.date; }), db = b.dates.map(function (x) { return x.date; });
  db.forEach(function (d) { if (da.indexOf(d) < 0) out.push('수업일 추가: ' + d); });
  da.forEach(function (d) { if (db.indexOf(d) < 0) out.push('수업일 삭제: ' + d); });
  const ma = key(a), mb = key(b);
  let cells = 0;
  Object.keys(mb).forEach(function (k) {
    const p = k.split('|');
    if (da.indexOf(p[0]) < 0) return;
    if ((ma[k] || '') !== mb[k]) { cells++; out.push(p[0] + ' ' + p[1] + '교시 ' + p[2] + ': ' + (ma[k] || '(빈 칸)') + ' → ' + (mb[k] || '(빈 칸)')); }
  });
  a.dates.forEach(function (x) {
    const y = b.dates.filter(function (z) { return z.date === x.date; })[0];
    if (y && (x.note || '') !== (y.note || '')) out.push(x.date + ' 비고: ' + (x.note || '(없음)') + ' → ' + (y.note || '(없음)'));
  });
  const ta = a.teachers.map(function (t) { return t.name + '/' + t.area; }), tb = b.teachers.map(function (t) { return t.name + '/' + t.area; });
  const addT = tb.filter(function (t) { return ta.indexOf(t) < 0; }).length, delT = ta.filter(function (t) { return tb.indexOf(t) < 0; }).length;
  if (addT || delT) out.push('지도강사 명단 변경(추가·수정 ' + addT + ', 삭제·수정 ' + delT + ')');
  return { lines: out, cells: cells };
}

function lastSnap_(sh) {
  const last = sh.getLastRow();
  if (last < 2) return null;
  try { return JSON.parse(sh.getRange(last, 7).getValue()); } catch (e) { return null; }
}

function recordVersion_(before, after, now, memo) {
  const sh = histSheet_();
  const prev = lastSnap_(sh);
  // 스프레드시트에서 직접 고친 내용(또는 이력 기능 이전 내용)이 있으면 먼저 따로 보관
  if ((prev && !sameSched_(prev, before)) || (!prev && !isBlank_(before))) {
    const d0 = prev ? diff_(prev, before) : { lines: ['이력 기록 시작 전 내용'], cells: 0 };
    sh.appendRow([sh.getLastRow(), now, before.published ? '공개' : '비공개',
      prev ? '스프레드시트에서 직접 수정된 내용(자동 보관)' : '이력 기록 시작 전 내용(자동 보관)',
      d0.cells, d0.lines.slice(0, 30).join('\n'), JSON.stringify(before)]);
  }
  const d = diff_(before, after);
  let lines = d.lines;
  if (!lines.length) lines = [before.published !== after.published ? '공개 설정만 변경' : '변경 없음'];
  if (before.published !== after.published && d.lines.length) lines.unshift(after.published ? '공개로 변경' : '비공개로 변경');
  const ver = sh.getLastRow();
  sh.appendRow([ver, now, after.published ? '공개' : '비공개', memo || '', d.cells,
    lines.slice(0, 30).join('\n') + (lines.length > 30 ? '\n…외 ' + (lines.length - 30) + '건' : ''), JSON.stringify(after)]);
  return ver;
}

function schedHistory_() {
  const sh = histSheet_();
  const last = sh.getLastRow();
  const list = [];
  if (last >= 2) {
    sh.getRange(2, 1, last - 1, 6).getValues().forEach(function (r) {
      list.push({ version: Number(r[0]), time: tstr_(r[1]), published: r[2] === '공개', memo: String(r[3] || ''),
        cells: Number(r[4]) || 0, summary: String(r[5] || '').split('\n').slice(0, 3).join(' / ') });
    });
  }
  list.reverse();
  return { ok: true, versions: list };
}

function schedVersion_(v) {
  const sh = histSheet_();
  const row = Number(v) + 1;
  if (!(row >= 2) || row > sh.getLastRow()) throw new Error('해당 버전을 찾을 수 없습니다.');
  const r = sh.getRange(row, 1, 1, 7).getValues()[0];
  let s, p = null;
  try { s = JSON.parse(r[6]); } catch (e) { throw new Error('이 버전의 일정 데이터를 읽을 수 없습니다.'); }
  if (row > 2) { try { p = JSON.parse(sh.getRange(row - 1, 7).getValue()); } catch (e) { p = null; } }
  return { ok: true, version: Number(r[0]), time: tstr_(r[1]), published: r[2] === '공개', memo: String(r[3] || ''),
    changes: String(r[5] || '').split('\n').filter(Boolean), classes: SCHED_CLASSES, snapshot: s, previous: p };
}

/** (선택) 처음 한 번 실행하면 빈 시트를 미리 만들어 둡니다. 드라이브 권한 승인도 함께 진행됩니다. */
function setup() {
  ['material', 'book'].forEach(function (type) {
    AREAS.forEach(function (area) { sheet_(type, area); });
  });
  rebuildSummary_();
  teamSheet_();
  schedSheet_();
  rosterSheet_();
  histSheet_();
  AREAS.forEach(function (a) { areaFolder_(a); });
  const def = SpreadsheetApp.getActive().getSheetByName('시트1') || SpreadsheetApp.getActive().getSheetByName('Sheet1');
  if (def && SpreadsheetApp.getActive().getSheets().length > 1) SpreadsheetApp.getActive().deleteSheet(def);
}
