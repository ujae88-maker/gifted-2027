(function () {
  'use strict';
  const G = window.GIFTED;
  if (!G) return;
  const { api, showModal, esc, store } = G;
  const CODE_KEY = 'gifted2027:code';
  const ME_KEY = 'gifted2027:me';
  const DEF_BLOCKS = ['1~2', '3~4', '5~6', '7~8'];
  const TIMES = { '1~2': '09:00~10:30', '3~4': '10:40~12:10', '5~6': '13:10~14:40', '7~8': '14:50~16:20' };

  const $ = (id) => document.getElementById(id);
  const gate = $('schedGate'), body = $('schedBody'), upd = $('schedUpdated');
  let view = null;     // 지도강사용 데이터
  let loaded = false;

  // ---------- 공통 계산 ----------
  function allNames(d) {
    const set = new Set();
    (d.teachers || []).forEach((t) => set.add(t.name));
    d.dates.forEach((x) => x.cells.forEach((row) => row.forEach((n) => { if (n) set.add(n); })));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ko'));
  }
  function hours(d) {
    const h = {};
    d.dates.forEach((x) => x.cells.forEach((row) => row.forEach((n) => { if (n) h[n] = (h[n] || 0) + 2; })));
    return h;
  }
  function areaOf(d, name) {
    const t = (d.teachers || []).find((x) => x.name === name);
    if (t && t.area) return t.area;
    // 명단에 없으면 맡은 학급으로 추정
    for (const x of d.dates) for (const row of x.cells) {
      const i = row.indexOf(name);
      if (i >= 0) return d.classes[i].replace(/^중\d/, '');
    }
    return '';
  }
  function myLessons(d, name) {
    const out = [];
    d.dates.forEach((x) => x.cells.forEach((row, bi) => row.forEach((n, ci) => {
      if (n === name) out.push({ date: x.date, block: x.blocks[bi], cls: d.classes[ci], note: x.note });
    })));
    return out;
  }
  function groupLessons(ls) {
    const out = [];
    ls.forEach((x) => {
      const g = out.find((y) => y.date === x.date && y.cls === x.cls);
      if (g) g.blocks.push(x.block); else out.push({ date: x.date, cls: x.cls, note: x.note, blocks: [x.block] });
    });
    return out;
  }
  // 연속된 교시는 1~4교시처럼 묶어서 표시
  function blockLabel(bs) {
    const nums = bs.map((b) => b.split('~').map(Number)).filter((p) => p.length === 2 && !isNaN(p[0]) && !isNaN(p[1]));
    if (nums.length !== bs.length) return bs.join(', ') + '교시';
    const runs = [];
    nums.forEach((p) => {
      const r = runs[runs.length - 1];
      if (r && r[1] + 1 === p[0]) r[1] = p[1]; else runs.push([p[0], p[1]]);
    });
    return runs.map((r) => r[0] + '~' + r[1]).join(', ') + '교시';
  }
  function timeLabel(bs) {
    const t = bs.map((b) => TIMES[b]).filter(Boolean);
    if (t.length !== bs.length) return '';
    return t[0].split('~')[0] + '~' + t[t.length - 1].split('~')[1];
  }
  function shortDate(s) { return String(s).replace(/^20\d\d\./, '').replace(/\.\(/, '.(').replace(/\.(\d)/g, '. $1'); }

  // ---------- 엑셀 내보내기 ----------
  function exportXlsx(d) {
    if (!window.XLSX) { showModal('내려받기 실패', '<p>엑셀 도구를 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.</p>'); return; }
    const X = window.XLSX;
    const head = ['수업일', '교시'].concat(d.classes, ['비고']);
    const aoa = [['2027학년도 충청남도교육청과학교육원영재교육원 교과수업 일정표(학급별)'], [], head];
    const merges = [{ s: { r: 0, c: 0 }, e: { r: 0, c: head.length - 1 } }];
    d.dates.forEach((x) => {
      const r0 = aoa.length;
      x.blocks.forEach((b, bi) => aoa.push([bi === 0 ? x.date : '', b].concat(x.cells[bi], [bi === 0 ? x.note : ''])));
      if (x.blocks.length > 1) {
        merges.push({ s: { r: r0, c: 0 }, e: { r: r0 + x.blocks.length - 1, c: 0 } });
        merges.push({ s: { r: r0, c: head.length - 1 }, e: { r: r0 + x.blocks.length - 1, c: head.length - 1 } });
      }
    });
    const ws = X.utils.aoa_to_sheet(aoa);
    ws['!merges'] = merges;
    ws['!cols'] = [{ wch: 16 }, { wch: 7 }].concat(d.classes.map(() => ({ wch: 11 })), [{ wch: 16 }]);
    const h = hours(d);
    const rows = [['지도강사', '영역', '수업시수', '수업일수']].concat(Object.keys(h).sort((a, b) => (areaOf(d, a) + a).localeCompare(areaOf(d, b) + b, 'ko'))
      .map((n) => [n, areaOf(d, n), h[n], new Set(myLessons(d, n).map((x) => x.date)).size]));
    const ws2 = X.utils.aoa_to_sheet(rows);
    ws2['!cols'] = [{ wch: 12 }, { wch: 8 }, { wch: 10 }, { wch: 10 }];
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, ws, '교과수업일정표(학급별)');
    X.utils.book_append_sheet(wb, ws2, '교사별 시수');
    X.writeFile(wb, '2027학년도_교과수업_일정표.xlsx');
  }

  // ---------- 지도강사 보기 ----------
  async function loadView(code, quiet, noStore) {
    if (!quiet) body.innerHTML = '<p class="muted">일정을 불러오는 중…</p>';
    body.hidden = false;
    try {
      const res = await api({ action: 'schedGet', passcode: code });
      if (!noStore) store.set(CODE_KEY, code);
      gate.hidden = true;
      if (!res.published) {
        upd.textContent = '';
        body.innerHTML = '<div class="empty"><b>아직 교과수업 일정이 공개되지 않았습니다.</b><p>협의회에서 일정이 정해지면 이곳에 공개됩니다.</p></div>';
        return;
      }
      view = res;
      upd.textContent = res.updated ? '최종 수정 ' + res.updated : '';
      renderView();
    } catch (err) {
      gate.hidden = false;
      body.innerHTML = '<p class="warnTxt">' + esc(err.message) + '</p>';
      if (/코드/.test(err.message)) store.del(CODE_KEY);
    }
  }

  function renderView() {
    const d = view;
    const names = allNames(d);
    let me = store.get(ME_KEY) || '';
    if (me && !names.includes(me)) me = '';
    const h = hours(d);
    const filled = d.dates.reduce((s, x) => s + x.cells.reduce((t, r) => t + r.filter(Boolean).length, 0), 0);

    let html = '<div class="schedbar"><label class="inline">내 이름<select id="meSel"><option value="">전체 보기</option>' +
      names.map((n) => '<option' + (n === me ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select></label>' +
      '<div class="spacer"></div><button type="button" class="btn ghost" id="schedXlsx">엑셀로 내려받기</button>' +
      '<button type="button" class="btn ghost" id="schedReload">새로고침</button></div>';

    if (me) {
      const ls = myLessons(d, me);
      html += '<div class="mine"><div class="minehead"><b>' + esc(me) + '</b> 선생님 수업 <span>' + (h[me] || 0) + '시간 · ' +
        new Set(ls.map((x) => x.date)).size + '일</span></div>' +
        (ls.length ? '<ul>' + groupLessons(ls).map((g) => '<li><b>' + esc(shortDate(g.date)) + '</b> · ' + esc(g.cls) + ' · ' + esc(blockLabel(g.blocks)) + ' <em>' + esc(timeLabel(g.blocks)) + '</em>' +
          (g.note ? ' <span class="pill">' + esc(g.note) + '</span>' : '') + '</li>').join('') + '</ul>' : '<p class="muted">배정된 수업이 없습니다.</p>') + '</div>';
    }

    html += '<div class="tbl sched"><table><thead><tr><th>수업일</th><th>교시</th>' + d.classes.map((c) => '<th>' + esc(c) + '</th>').join('') + '<th>비고</th></tr></thead><tbody>';
    d.dates.forEach((x, di) => {
      x.blocks.forEach((b, bi) => {
        html += '<tr class="' + (bi === 0 ? 'first' : '') + (di % 2 ? ' alt' : '') + '">';
        if (bi === 0) html += '<td rowspan="' + x.blocks.length + '" class="dcell">' + esc(shortDate(x.date)) + '</td>';
        html += '<td class="bcell">' + esc(b) + '</td>' + x.cells[bi].map((n) => '<td class="' + (me && n === me ? 'me' : '') + (n ? '' : ' blank') + '">' + esc(n || '—') + '</td>').join('');
        if (bi === 0) html += '<td rowspan="' + x.blocks.length + '" class="ncell">' + esc(x.note) + '</td>';
        html += '</tr>';
      });
    });
    html += '</tbody></table></div>';
    if (!filled) html += '<p class="note">아직 입력된 수업이 없습니다.</p>';

    const list = Object.keys(h).sort((a, b) => (areaOf(d, a) + a).localeCompare(areaOf(d, b) + b, 'ko'));
    html += '<details class="hours2"' + (me ? '' : ' open') + '><summary>지도강사별 수업 시수 (' + list.length + '명)</summary><div class="chips">' +
      list.map((n) => '<button type="button" class="chip' + (n === me ? ' on' : '') + '" data-name="' + esc(n) + '"><span>' + esc(areaOf(d, n)) + '</span>' + esc(n) + ' <b>' + h[n] + '</b></button>').join('') +
      '</div><p class="note">※ 1~2교시처럼 묶음 1칸 = 2시간으로 계산합니다.</p></details>';
    body.innerHTML = html;

    $('meSel').addEventListener('change', (e) => { store.set(ME_KEY, e.target.value); renderView(); });
    body.querySelectorAll('.chip').forEach((b) => b.addEventListener('click', () => {
      store.set(ME_KEY, b.dataset.name === me ? '' : b.dataset.name); renderView();
      body.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
    $('schedXlsx').addEventListener('click', () => exportXlsx(d));
    $('schedReload').addEventListener('click', () => loadView(store.get(CODE_KEY) || '', false));
  }

  $('schedGateForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const code = e.target.elements.code.value.trim();
    if (!code) return;
    loadView(code, false);
  });

  function onRoute() {
    if (location.hash !== '#schedule' || loaded) return;
    loaded = true;
    const code = store.get(CODE_KEY);
    if (code) loadView(code, false);
  }
  window.addEventListener('hashchange', onRoute);
  onRoute();

  // ---------- 관리자 편집 ----------
  const adminBody = $('adminBody');
  let adminPw = '';      // 비밀번호는 저장하지 않고 이 화면에서만 사용
  let ed = null;         // 편집 중인 데이터
  let dirty = false;

  $('adminGate').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pw = e.target.elements.pw.value.trim();
    if (!pw) return;
    adminBody.hidden = false;
    adminBody.innerHTML = '<p class="muted">불러오는 중…</p>';
    try {
      const res = await api({ action: 'schedAdmin', passcode: pw });
      adminPw = pw;
      e.target.hidden = true;
      ed = {
        published: !!res.published, updated: res.updated, classes: res.classes, version: res.version || 0,
        teachers: res.teachers || [],
        dates: res.dates.map((x) => ({ date: x.date, note: x.note, blocks: x.blocks.slice(), cells: x.cells.map((r) => r.slice()) })),
      };
      renderAdmin();
    } catch (err) {
      adminBody.innerHTML = '<p class="warnTxt">' + esc(err.message) + '</p>';
    }
  });

  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  function rosterText() { return ed.teachers.map((t) => t.name + (t.area ? ' ' + t.area : '')).join('\n'); }
  function parseRoster(txt) {
    const seen = new Set();
    return txt.split(/\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
      const p = l.split(/[\s,\t]+/);
      return { name: p[0], area: p.slice(1).join(' ') };
    }).filter((t) => { if (seen.has(t.name)) return false; seen.add(t.name); return true; });
  }

  function renderAdmin() {
    const c = ed.classes;
    let html = '<div class="adminbar">' +
      '<label class="switch"><input type="checkbox" id="pubChk"' + (ed.published ? ' checked' : '') + '><span>지도강사에게 공개</span></label>' +
      '<span class="muted" id="saveState">' + (ed.updated ? '마지막 저장 ' + esc(ed.updated) : '아직 저장하지 않음') + '</span>' +
      '<div class="spacer"></div><button type="button" class="btn ghost" id="adHist">수정 이력</button>' +
      '<button type="button" class="btn ghost" id="adXlsx">엑셀로 내려받기</button></div>' +
      '<div class="savebar"><input id="adMemo" placeholder="수정 메모(선택) — 예: 4. 10. 중3과학 강사 교체" aria-label="수정 메모">' +
      '<button type="button" class="btn primary" id="adSave">저장하기</button></div>' +
      '<div id="histPanel" hidden></div>' +
      '<div id="adWarn"></div>' +
      '<div class="adgrid"><div class="roster"><h3>지도강사 명단 <small>한 줄에 “이름 영역”</small></h3>' +
      '<textarea id="rosterTa" rows="14" placeholder="최선경 과학&#10;박성대 수학&#10;김각영 로봇">' + esc(rosterText()) + '</textarea>' +
      '<p class="note">명단에 있는 이름은 입력할 때 자동완성되고, 명단에 없는 이름은 노란색으로 표시됩니다.</p></div><div class="dates">';
    ed.dates.forEach((x, di) => {
      html += '<div class="dcard" data-d="' + di + '"><div class="dtop">' +
        '<input class="dDate" value="' + esc(x.date) + '" aria-label="수업일">' +
        '<input class="dNote" value="' + esc(x.note) + '" placeholder="비고(예: 학부모 공개수업)" aria-label="비고">' +
        '<button type="button" class="btn ghost sm pairBtn" title="1~2교시 → 3~4교시, 5~6교시 → 7~8교시로 빈 칸 채우기">짝 교시 채우기</button>' +
        '<button type="button" class="del dDel" title="이 수업일 삭제" aria-label="수업일 삭제">×</button></div>' +
        '<div class="tbl"><table><thead><tr><th>교시</th>' + c.map((k) => '<th>' + esc(k) + '</th>').join('') + '</tr></thead><tbody>' +
        x.blocks.map((b, bi) => '<tr><td class="bcell">' + esc(b) + '</td>' + c.map((k, ci) =>
          '<td><input class="cell" list="rosterList" data-b="' + bi + '" data-c="' + ci + '" value="' + esc(x.cells[bi][ci] || '') + '" aria-label="' + esc(x.date + ' ' + b + '교시 ' + k) + '"></td>').join('') + '</tr>').join('') +
        '</tbody></table></div></div>';
    });
    html += '<button type="button" class="btn ghost" id="addDate">+ 수업일 추가</button></div></div><datalist id="rosterList"></datalist>';
    adminBody.innerHTML = html;
    fillDatalist();
    check();

    adminBody.addEventListener('input', onAdminInput);
    adminBody.addEventListener('click', onAdminClick);
    $('pubChk').addEventListener('change', (e) => { ed.published = e.target.checked; markDirty(); });
    $('adSave').addEventListener('click', save);
    $('adXlsx').addEventListener('click', () => exportXlsx(ed));
    $('adHist').addEventListener('click', toggleHistory);
    $('adHist').classList.toggle('on', histOpen);
  }

  function fillDatalist() {
    const dl = $('rosterList');
    if (dl) dl.innerHTML = ed.teachers.map((t) => '<option value="' + esc(t.name) + '">' + esc(t.area || '') + '</option>').join('');
  }
  function markDirty() {
    dirty = true;
    const s = $('saveState');
    if (s) { s.textContent = '저장하지 않은 변경 사항이 있습니다'; s.className = 'warnTxt'; }
  }

  function onAdminInput(e) {
    const t = e.target;
    const card = t.closest('.dcard');
    if (t.id === 'rosterTa') { ed.teachers = parseRoster(t.value); fillDatalist(); }
    else if (card) {
      const x = ed.dates[+card.dataset.d];
      if (t.classList.contains('dDate')) x.date = t.value;
      else if (t.classList.contains('dNote')) x.note = t.value;
      else if (t.classList.contains('cell')) x.cells[+t.dataset.b][+t.dataset.c] = t.value.trim();
    } else return;
    markDirty(); check();
  }

  function onAdminClick(e) {
    const t = e.target;
    const card = t.closest('.dcard');
    if (t.id === 'addDate') {
      ed.dates.push({ date: '', note: '', blocks: DEF_BLOCKS.slice(), cells: DEF_BLOCKS.map(() => ed.classes.map(() => '')) });
      markDirty(); rerenderKeep();
      const inputs = adminBody.querySelectorAll('.dDate'); inputs[inputs.length - 1].focus();
    } else if (card && t.classList.contains('dDel')) {
      const x = ed.dates[+card.dataset.d];
      showModal('수업일 삭제', '<p><b>' + esc(x.date || '(날짜 없음)') + '</b> 수업일과 입력된 강사를 삭제할까요? 저장해야 반영됩니다.</p>', {
        okText: '삭제', onOk: () => { ed.dates.splice(+card.dataset.d, 1); markDirty(); rerenderKeep(); },
      });
    } else if (card && t.classList.contains('pairBtn')) {
      const x = ed.dates[+card.dataset.d];
      let n = 0;
      [[0, 1], [2, 3]].forEach(([a, b]) => {
        if (!x.cells[a] || !x.cells[b]) return;
        x.cells[a].forEach((v, ci) => { if (v && !x.cells[b][ci]) { x.cells[b][ci] = v; n++; } });
      });
      if (n) { markDirty(); rerenderKeep(); }
    }
  }

  function rerenderKeep() {
    const y = window.scrollY;
    adminBody.removeEventListener('input', onAdminInput);
    adminBody.removeEventListener('click', onAdminClick);
    const wasDirty = dirty;
    const memo = $('adMemo') ? $('adMemo').value : '';
    const hp = $('histPanel');
    renderAdmin();
    if ($('adMemo')) $('adMemo').value = memo;
    if (hp) $('histPanel').replaceWith(hp);   // 열어 둔 수정 이력·버전 보기는 그대로 유지
    if (wasDirty) markDirty();
    window.scrollTo(0, y);
  }

  function check() {
    const roster = new Set(ed.teachers.map((t) => t.name));
    const conflicts = [], unknown = new Set();
    let empty = 0, total = 0;
    adminBody.querySelectorAll('.cell').forEach((i) => i.classList.remove('conflict', 'unknown'));
    ed.dates.forEach((x, di) => {
      x.cells.forEach((row, bi) => {
        const seen = {};
        row.forEach((n, ci) => {
          total++;
          if (!n) { empty++; return; }
          if (roster.size && !roster.has(n)) { unknown.add(n); mark(di, bi, ci, 'unknown'); }
          if (seen[n] != null) {
            conflicts.push(x.date + ' ' + x.blocks[bi] + '교시: ' + n + ' (' + ed.classes[seen[n]] + ', ' + ed.classes[ci] + ')');
            mark(di, bi, ci, 'conflict'); mark(di, bi, seen[n], 'conflict');
          } else seen[n] = ci;
        });
      });
    });
    const dates = ed.dates.map((x) => x.date.trim());
    const dup = dates.filter((d, i) => d && dates.indexOf(d) !== i);
    const noDate = dates.filter((d) => !d).length;
    const w = [];
    if (conflicts.length) w.push('<li class="bad"><b>같은 시간 중복 배정 ' + conflicts.length + '건</b> — ' + conflicts.map(esc).join(' / ') + '</li>');
    if (unknown.size) w.push('<li class="mid"><b>명단에 없는 이름</b> — ' + Array.from(unknown).map(esc).join(', ') + ' (오타인지 확인하거나 명단에 추가)</li>');
    if (noDate) w.push('<li class="bad"><b>날짜가 비어 있는 수업일 ' + noDate + '개</b></li>');
    if (dup.length) w.push('<li class="bad"><b>같은 날짜가 두 번 있음</b> — ' + dup.map(esc).join(', ') + '</li>');
    w.push('<li class="ok">입력 ' + (total - empty) + ' / ' + total + '칸' + (empty ? ' · 빈 칸 ' + empty + '개' : ' · 모두 입력됨') + '</li>');
    $('adWarn').innerHTML = '<ul class="checks">' + w.join('') + '</ul>';
    function mark(di, bi, ci, cls) {
      const el = adminBody.querySelector('.dcard[data-d="' + di + '"] .cell[data-b="' + bi + '"][data-c="' + ci + '"]');
      if (el) el.classList.add(cls);
    }
    return { conflicts: conflicts.length, noDate: noDate, dup: dup.length };
  }

  // ---------- 수정 이력 ----------
  let histOpen = false;
  function toggleHistory() {
    histOpen = !histOpen;
    $('histPanel').hidden = !histOpen;
    $('adHist').classList.toggle('on', histOpen);
    if (histOpen) loadHistory();
  }

  async function loadHistory() {
    const panel = $('histPanel');
    panel.hidden = false;
    panel.innerHTML = '<p class="muted">수정 이력을 불러오는 중…</p>';
    try {
      const res = await api({ action: 'schedHistory', passcode: adminPw });
      if (!res.versions.length) {
        panel.innerHTML = '<div class="hist"><h3>수정 이력</h3><p class="muted">아직 저장 기록이 없습니다. 저장할 때마다 버전이 하나씩 쌓입니다.</p></div>';
        return;
      }
      panel.innerHTML = '<div class="hist"><h3>수정 이력 <small>최근 저장이 위 · 저장할 때마다 자동 기록</small></h3><div class="tbl"><table><thead><tr>' +
        '<th>버전</th><th>저장일시</th><th>공개</th><th>변경</th><th>수정 메모 · 변경 내용</th><th></th></tr></thead><tbody>' +
        res.versions.map((v, i) => '<tr' + (i === 0 ? ' class="cur"' : '') + '><td><b>v' + v.version + '</b>' + (i === 0 ? ' <span class="pill ok">현재</span>' : '') + '</td>' +
          '<td class="nw">' + esc(v.time) + '</td><td>' + (v.published ? '공개' : '<span class="muted">비공개</span>') + '</td>' +
          '<td class="nw">' + (v.cells ? v.cells + '칸' : '-') + '</td>' +
          '<td class="sum">' + (v.memo ? '<b>' + esc(v.memo) + '</b><br>' : '') + '<span>' + esc(v.summary) + '</span></td>' +
          '<td><button type="button" class="btn ghost sm" data-ver="' + v.version + '">보기</button></td></tr>').join('') +
        '</tbody></table></div><div id="verView"></div></div>';
      panel.querySelectorAll('[data-ver]').forEach((b) => b.addEventListener('click', () => showVersion(+b.dataset.ver)));
    } catch (err) {
      panel.innerHTML = '<p class="warnTxt">' + esc(err.message) + '</p>';
    }
  }

  async function showVersion(v) {
    const box = $('verView');
    box.innerHTML = '<p class="muted">버전 ' + v + ' 불러오는 중…</p>';
    try {
      const r = await api({ action: 'schedVersion', passcode: adminPw, version: v });
      const s = r.snapshot, p = r.previous;
      const prevCell = (date, bi, ci) => {
        if (!p) return null;
        const x = p.dates.find((y) => y.date === date);
        return x && x.cells[bi] ? (x.cells[bi][ci] || '') : '';
      };
      let html = '<div class="verhead"><div><b>버전 ' + r.version + '</b> · ' + esc(r.time) + ' · ' + (r.published ? '공개' : '비공개') +
        (r.memo ? '<br><span class="muted">' + esc(r.memo) + '</span>' : '') + '</div><div class="spacer"></div>' +
        '<button type="button" class="btn ghost sm" id="verXlsx">이 버전 엑셀</button>' +
        '<button type="button" class="btn ghost sm" id="verRestore">이 버전 내용으로 되돌리기</button>' +
        '<button type="button" class="del" id="verClose" aria-label="닫기">×</button></div>';
      if (r.changes.length) html += '<details class="changes"' + (r.changes.length <= 8 ? ' open' : '') + '><summary>' + (p ? '직전 버전 대비 ' : '') + '변경 내용 ' + r.changes.length + '건</summary><ul>' +
        r.changes.map((c) => '<li>' + esc(c) + '</li>').join('') + '</ul></details>';
      html += '<div class="tbl sched small"><table><thead><tr><th>수업일</th><th>교시</th>' + r.classes.map((c) => '<th>' + esc(c) + '</th>').join('') + '<th>비고</th></tr></thead><tbody>';
      s.dates.forEach((x) => {
        const newDate = p && !p.dates.some((y) => y.date === x.date);
        x.blocks.forEach((b, bi) => {
          html += '<tr class="' + (bi === 0 ? 'first' : '') + '">';
          if (bi === 0) html += '<td rowspan="' + x.blocks.length + '" class="dcell' + (newDate ? ' chg' : '') + '">' + esc(shortDate(x.date)) + '</td>';
          html += '<td class="bcell">' + esc(b) + '</td>' + r.classes.map((c, ci) => {
            const n = (x.cells[bi] || [])[ci] || '';
            const o = prevCell(x.date, bi, ci);
            const changed = p && !newDate && o !== n;
            return '<td class="' + (changed ? 'chg' : '') + (n ? '' : ' blank') + '"' + (changed ? ' title="이전: ' + esc(o || '빈 칸') + '"' : '') + '>' +
              (changed && o ? '<s>' + esc(o) + '</s> ' : '') + esc(n || '—') + '</td>';
          }).join('');
          if (bi === 0) html += '<td rowspan="' + x.blocks.length + '" class="ncell">' + esc(x.note) + '</td>';
          html += '</tr>';
        });
      });
      html += '</tbody></table></div><p class="note">※ 색칠된 칸은 직전 버전과 달라진 곳입니다(취소선은 이전 강사).</p>';
      box.innerHTML = html;
      box.scrollIntoView({ behavior: 'smooth', block: 'start' });
      $('verClose').addEventListener('click', () => { box.innerHTML = ''; });
      $('verXlsx').addEventListener('click', () => exportXlsx({ classes: r.classes, dates: s.dates, teachers: s.teachers }));
      $('verRestore').addEventListener('click', () => {
        showModal('버전 ' + r.version + ' 내용으로 되돌리기', '<p>버전 ' + r.version + '(' + esc(r.time) + ')의 일정과 지도강사 명단을 편집기에 불러옵니다. ' +
          '<b>저장하기</b>를 눌러야 실제로 반영되며, 지금 내용도 이력에 남아 있어 언제든 다시 되돌릴 수 있습니다.</p>' +
          (dirty ? '<p class="warnTxt">저장하지 않은 지금의 편집 내용은 사라집니다.</p>' : ''), {
          okText: '불러오기',
          onOk: () => {
            ed.dates = s.dates.map((x) => ({ date: x.date, note: x.note || '', blocks: x.blocks.slice(), cells: x.cells.map((row) => row.slice()) }));
            ed.teachers = (s.teachers || []).map((t) => ({ name: t.name, area: t.area }));
            dirty = true;
            rerenderKeep();
            $('adMemo').value = '버전 ' + r.version + ' 내용으로 되돌림';
            showModal('불러왔습니다', '<p>버전 ' + r.version + '의 내용을 편집기에 불러왔습니다. 확인 후 <b>저장하기</b>를 눌러 주세요.</p>');
          },
        });
      });
    } catch (err) {
      box.innerHTML = '<p class="warnTxt">' + esc(err.message) + '</p>';
    }
  }

  async function save() {
    const r = check();
    if (r.noDate || r.dup) { showModal('저장할 수 없습니다', '<p>수업일 날짜가 비어 있거나 같은 날짜가 두 번 있습니다. 확인해 주세요.</p>'); return; }
    const go = async (force) => {
      const btn = $('adSave');
      btn.disabled = true; btn.textContent = '저장 중…';
      try {
        const res = await api({
          action: 'schedSave', passcode: adminPw, published: ed.published, teachers: ed.teachers, memo: ($('adMemo').value || '').trim(),
          baseVersion: ed.version, force: !!force,
          dates: ed.dates.map((x) => ({ date: x.date.trim(), note: x.note.trim(), blocks: x.blocks, cells: x.cells })),
        });
        dirty = false; ed.updated = res.updated; ed.version = res.version;
        const s = $('saveState'); s.className = 'muted'; s.textContent = '마지막 저장 ' + res.updated;
        $('adMemo').value = '';
        if (histOpen) loadHistory();
        showModal('저장되었습니다', '<p>' + (res.version ? '<b>버전 ' + res.version + '</b>에 기록했습니다. ' : '') + (res.published ? '지도강사 화면에 <b>공개</b>되어 있습니다.' : '<b>비공개</b> 상태입니다. 지도강사에게 보이려면 ‘지도강사에게 공개’를 켜고 저장하세요.') + '</p>');
        const tc = store.get(CODE_KEY);
        loadView(tc || adminPw, true, !tc);
      } catch (err) {
        if (err.data && err.data.conflict) {
          showModal('다른 곳에서 일정이 바뀌었습니다', '<p>' + esc(err.message) + '</p>' +
            '<p>지금 편집 중인 내용으로 저장하면 그 변경이 덮어써집니다. 바뀌기 전·후 내용은 모두 <b>수정 이력</b>에 남습니다.</p>' +
            '<p class="note">덮어쓰지 않으려면 ‘취소’를 누르고, 페이지를 새로 열어 편집을 다시 열면 최신 내용을 불러옵니다.</p>',
            { okText: '그래도 저장', onOk: () => go(true) });
        } else showModal('저장하지 못했습니다', '<p>' + esc(err.message) + '</p>');
      } finally {
        btn.disabled = false; btn.textContent = '저장하기';
      }
    };
    if (r.conflicts) showModal('중복 배정이 있습니다', '<p>같은 시간에 두 학급을 맡은 강사가 ' + r.conflicts + '건 있습니다. 그래도 저장할까요?</p>', { okText: '그래도 저장', onOk: () => go(false) });
    else go(false);
  }
})();
