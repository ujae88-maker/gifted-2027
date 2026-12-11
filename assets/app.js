(function () {
  'use strict';
  const CFG = window.APP_CONFIG || {};
  const won = (n) => (Math.round(n) || 0).toLocaleString('ko-KR') + '원';
  const num = (v) => {
    const n = Number(String(v == null ? '' : v).replace(/[^0-9.]/g, ''));
    return isFinite(n) ? n : 0;
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 저장 불가 환경 */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* */ } },
  };
  const HOME = '학생 가정으로 직접 배송';

  // ---------- 설정값 표시 ----------
  document.querySelectorAll('[data-cfg]').forEach((el) => { el.textContent = CFG[el.dataset.cfg] || ''; });
  if (!CFG.API_URL) document.getElementById('setupBanner').hidden = false;

  // ---------- 탭 ----------
  const tabs = ['guide', 'schedule', 'files', 'material', 'book', 'team', 'check'];
  function route() {
    const id = (location.hash || '#guide').slice(1);
    const cur = tabs.includes(id) ? id : 'guide';
    tabs.forEach((t) => { document.getElementById(t).hidden = t !== cur; });
    document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === cur));
    if (tabs.includes(id)) window.scrollTo({ top: 0 });
  }
  window.addEventListener('hashchange', route);
  route();

  // ---------- 모달 ----------
  const modal = document.getElementById('modal');
  let modalOk = null;
  function showModal(title, html, opts) {
    opts = opts || {};
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = html;
    const btn = document.getElementById('modalClose');
    btn.textContent = opts.okText || '확인';
    let cancel = modal.querySelector('.cancel');
    if (opts.onOk) {
      if (!cancel) {
        cancel = document.createElement('button');
        cancel.type = 'button'; cancel.className = 'btn ghost cancel'; cancel.textContent = '취소';
        cancel.addEventListener('click', closeModal);
        btn.parentNode.insertBefore(cancel, btn);
      }
    } else if (cancel) cancel.remove();
    modalOk = opts.onOk || null;
    modal.hidden = false;
    btn.focus();
  }
  function closeModal() { modal.hidden = true; modalOk = null; }
  document.getElementById('modalClose').addEventListener('click', () => { const f = modalOk; closeModal(); if (f) f(); });
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) closeModal(); });

  // ---------- 서버 ----------
  async function api(payload) {
    if (!CFG.API_URL) throw new Error('제출 기능이 아직 연결되지 않았습니다. 담당자에게 문의해 주세요.');
    let res;
    try {
      // text/plain 으로 보내면 Apps Script에서 사전 요청(CORS preflight) 없이 처리됩니다.
      res = await fetch(CFG.API_URL, { method: 'POST', body: JSON.stringify(payload) });
    } catch (e) {
      throw new Error('서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.');
    }
    let data;
    try { data = await res.json(); } catch (e) { throw new Error('서버 응답을 읽지 못했습니다. 잠시 후 다시 시도해 주세요.'); }
    if (!data.ok) { const e = new Error(data.error || '처리하지 못했습니다.'); e.data = data; throw e; }
    return data;
  }

  window.GIFTED = { api: api, showModal: showModal, esc: esc, store: store, cfg: CFG };

  // ---------- 제출 폼 ----------
  const SPEC = {
    material: {
      title: '수업재료 구입 목록 제출',
      limit: (CFG.limits || {}).material || 500000,
      deadline: CFG.materialDeadline,
      rules: [
        '지도강사 1인당 <b>50만원 이내</b>로 수업 재료 구입 가능 (불가피하게 50만원이 넘는 경우 다른 강사의 신청 상황을 고려해 남는 예산으로 구입할 예정이므로 우선 작성해 주세요.)',
        '단가에는 <b>실구매가격의 15%를 더한 금액</b>으로 적어 주세요. (아래 단가 계산기 활용)',
        '배송지는 지도강사 소속교 또는 자택으로 적어 주세요. (과학교육원으로 배송 불가)',
        '학생 개별 배송을 원하면 해당 행의 <b>학생 가정 배송</b>을 체크해 주세요. (입학식날 학생들에게 배부 예정)',
        '학급별 학생 수: 중3과학 15명, 중3수학 15명, 중1로봇 15명, 중2로봇 15명, 중3로봇 15명 (수업 학생 수를 고려하여 수량 기재)',
      ],
      cols: [
        { k: 'name', label: '품목', req: true, ph: '예) 아두이노 키트', cls: 'w-lg' },
        { k: 'spec', label: '규격', ph: '모델명·옵션', cls: 'w-md' },
        { k: 'unitPrice', label: '단가(원)', req: true, numeric: true, cls: 'w-num' },
        { k: 'qty', label: '수량', req: true, numeric: true, cls: 'w-qty' },
        { k: 'amount', label: '금액', calc: (r) => num(r.unitPrice) * num(r.qty), cls: 'w-amt' },
        { k: 'link', label: '구입 링크', ph: 'https://', cls: 'w-lg' },
        { k: 'home', label: '학생 가정 배송', check: true, cls: 'w-chk' },
        { k: 'ship', label: '배송지(기본과 다를 때)', cls: 'w-md' },
        { k: 'note', label: '비고', cls: 'w-md' },
      ],
      amount: (r) => num(r.unitPrice) * num(r.qty),
      key: 'name',
    },
    book: {
      title: '참고도서 구입 목록 제출',
      limit: (CFG.limits || {}).book || 50000,
      deadline: CFG.bookDeadline,
      rules: [
        '수업 교재 개발을 위한 참고 도서 구입은 강사 1인당 <b>5만원 이내</b>로 가능합니다.',
        '금액에는 <b>실제 도서 가격</b>을 적어 주세요.',
        '구입한 도서의 내용이 수업자료(원고)에 들어가야 합니다.',
        '배송지는 지도강사 소속교 또는 자택으로 적어 주세요. (과학교육원으로 배송 불가)',
      ],
      cols: [
        { k: 'title', label: '도서명(저자)', req: true, ph: '예) 수학의 즐거움(홍길동)', cls: 'w-xl' },
        { k: 'price', label: '금액(원)', req: true, numeric: true, cls: 'w-num' },
        { k: 'link', label: '구입 링크', ph: 'https://', cls: 'w-lg' },
        { k: 'ship', label: '배송지(기본과 다를 때)', cls: 'w-md' },
        { k: 'note', label: '비고', cls: 'w-md' },
      ],
      amount: (r) => num(r.price),
      key: 'title',
    },
  };

  const forms = {};
  Object.keys(SPEC).forEach((type) => { forms[type] = buildForm(type); });

  function buildForm(type) {
    const sp = SPEC[type];
    const sec = document.getElementById(type);
    sec.appendChild(document.getElementById('formTpl').content.cloneNode(true));
    sec.querySelector('.ftitle').innerHTML = esc(sp.title) + ' <small>제출 기한 ' + esc(sp.deadline || '') + '</small>';
    sec.querySelector('.rules').innerHTML = '<ol>' + sp.rules.map((r) => '<li>' + r + '</li>').join('') + '</ol>';
    sec.querySelectorAll('[data-only]').forEach((el) => { if (el.dataset.only !== type) el.remove(); });
    sec.querySelector('.sLimit').textContent = won(sp.limit);

    const form = sec.querySelector('form');
    const thead = sec.querySelector('.items thead');
    const tbody = sec.querySelector('.items tbody');
    thead.innerHTML = '<tr><th class="w-no">순</th>' + sp.cols.map((c) => '<th class="' + (c.cls || '') + '">' + esc(c.label) + (c.req ? ' <i>*</i>' : '') + '</th>').join('') + '<th class="w-del"></th></tr>';

    const KEY = 'gifted2027:' + type;
    let rows = [];
    const draft = store.get(KEY);
    if (draft) {
      ['cls', 'name', 'school', 'phone', 'address'].forEach((f) => { if (draft.t && draft.t[f]) form.elements[f].value = draft.t[f]; });
      rows = Array.isArray(draft.rows) ? draft.rows : [];
    }
    while (rows.length < 3) rows.push({});

    function save() {
      const t = {};
      ['cls', 'name', 'school', 'phone', 'address'].forEach((f) => { t[f] = form.elements[f].value; });
      store.set(KEY, { t: t, rows: rows });
    }

    function render() {
      tbody.innerHTML = rows.map((r, i) => '<tr data-i="' + i + '"><td class="w-no">' + (i + 1) + '</td>' + sp.cols.map((c) => {
        if (c.calc) return '<td class="amt ' + c.cls + '" data-k="' + c.k + '">' + (c.calc(r) ? won(c.calc(r)) : '') + '</td>';
        if (c.check) return '<td class="chk ' + c.cls + '"><input type="checkbox" data-k="' + c.k + '" aria-label="' + esc(c.label) + '"' + (r.home ? ' checked' : '') + '></td>';
        const dis = c.k === 'ship' && r.home;
        return '<td class="' + (c.cls || '') + '"><input data-k="' + c.k + '" value="' + esc(dis ? HOME : (r[c.k] || '')) + '"' +
          (c.numeric ? ' inputmode="numeric"' : '') + (c.ph ? ' placeholder="' + esc(c.ph) + '"' : '') +
          (dis ? ' disabled' : '') + ' aria-label="' + (i + 1) + '번 ' + esc(c.label) + '"></td>';
      }).join('') + '<td class="w-del"><button type="button" class="del" title="행 삭제" aria-label="' + (i + 1) + '번 행 삭제">×</button></td></tr>').join('');
      totals();
    }

    function totals() {
      const used = rows.filter((r) => r[sp.key] && String(r[sp.key]).trim());
      const total = used.reduce((s, r) => s + sp.amount(r), 0);
      sec.querySelector('.sCount').textContent = used.length;
      sec.querySelector('.sTotal').textContent = won(total);
      const left = sp.limit - total;
      const leftEl = sec.querySelector('.sLeft');
      leftEl.textContent = won(left);
      leftEl.classList.toggle('neg', left < 0);
      const warn = sec.querySelector('.sWarn');
      warn.hidden = left >= 0;
      warn.textContent = left < 0 ? '한도를 ' + won(-left) + ' 넘었습니다. ' +
        (type === 'material' ? '제출은 가능하며, 남는 예산 상황에 따라 구입 여부가 정해집니다.' : '5만원 이내로 조정해 주세요.') : '';
      sec.querySelector('.sumbar').classList.toggle('over', left < 0);
    }

    tbody.addEventListener('input', (e) => {
      const tr = e.target.closest('tr'); const k = e.target.dataset.k;
      if (!tr || !k) return;
      const r = rows[+tr.dataset.i];
      if (e.target.type === 'checkbox') {
        r.home = e.target.checked;
        render(); save(); return;
      }
      r[k] = e.target.value;
      const amt = tr.querySelector('[data-k="amount"]');
      if (amt) amt.textContent = sp.amount(r) ? won(sp.amount(r)) : '';
      e.target.classList.remove('bad');
      totals(); save();
    });
    tbody.addEventListener('click', (e) => {
      if (!e.target.classList.contains('del')) return;
      rows.splice(+e.target.closest('tr').dataset.i, 1);
      if (!rows.length) rows.push({});
      render(); save();
    });
    sec.querySelector('.addRow').addEventListener('click', () => { rows.push({}); render(); save(); });
    sec.querySelector('.add5').addEventListener('click', () => { for (let i = 0; i < 5; i++) rows.push({}); render(); save(); });
    sec.querySelector('.clearAll').addEventListener('click', () => {
      showModal('목록 비우기', '<p>입력한 구입 목록을 모두 지울까요?</p>', { okText: '모두 지우기', onOk: () => { rows = [{}, {}, {}]; render(); save(); } });
    });
    form.addEventListener('input', (e) => { if (!e.target.closest('tbody')) { e.target.classList.remove('bad'); save(); } });

    // 단가 계산기
    const calcIn = sec.querySelector('.calcIn');
    if (calcIn) {
      calcIn.addEventListener('input', () => {
        sec.querySelector('.calcOut').textContent = won(Math.round(num(calcIn.value) * (1 + (CFG.markup == null ? 0.15 : CFG.markup))));
      });
    }

    // 엑셀 불러오기
    const fileIn = sec.querySelector('.xlsx');
    const upMsg = sec.querySelector('.uploadMsg');
    fileIn.addEventListener('change', async () => {
      const f = fileIn.files[0];
      if (!f) return;
      try {
        if (!window.XLSX) throw new Error('엑셀 읽기 도구를 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.');
        const wb = window.XLSX.read(await f.arrayBuffer(), { type: 'array' });
        const got = parseWorkbook(wb, type);
        const filled = rows.filter((r) => r[sp.key] && String(r[sp.key]).trim()).length;
        const apply = () => {
          rows = got.items.length ? got.items : [{}];
          while (rows.length < 3) rows.push({});
          const t = got.teacher;
          if (t.cls && !form.elements.cls.value) form.elements.cls.value = t.cls;
          if (t.name && !form.elements.name.value) form.elements.name.value = t.name;
          if (t.phone && !form.elements.phone.value) form.elements.phone.value = t.phone;
          if (t.address && !form.elements.address.value) form.elements.address.value = t.address;
          render(); save();
          upMsg.innerHTML = '<b>' + esc(f.name) + '</b>에서 ' + got.items.length + '개 항목을 불러왔습니다' +
            (got.sheet ? ' (' + esc(got.sheet) + ' 시트)' : '') + '. 내용을 확인한 뒤 제출해 주세요.' +
            (got.needGrade ? ' <b class="warnTxt">로봇 학년(학급)을 선택해 주세요.</b>' : '');
        };
        if (!got.items.length) throw new Error('양식에서 입력된 항목을 찾지 못했습니다. ' + (type === 'material' ? '품목' : '도서명') + ' 칸이 채워져 있는지 확인해 주세요.');
        if (filled) showModal('엑셀 불러오기', '<p>지금 입력된 ' + filled + '개 항목을 엑셀 내용(' + got.items.length + '개)으로 바꿀까요?</p>', { okText: '바꾸기', onOk: apply });
        else apply();
      } catch (err) {
        upMsg.innerHTML = '<b class="warnTxt">' + esc(err.message) + '</b>';
      } finally {
        fileIn.value = '';
      }
    });

    // 제출
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errs = [];
      const fe = form.elements;
      ['cls', 'name', 'phone', 'address', 'passcode'].forEach((f) => {
        if (!fe[f].value.trim()) { fe[f].classList.add('bad'); errs.push(fe[f].closest('label').querySelector('.lb').textContent.replace('*', '').trim()); }
      });
      if (fe.phone.value.trim() && fe.phone.value.replace(/\D/g, '').length < 9) { fe.phone.classList.add('bad'); errs.push('연락처 형식'); }
      const items = [];
      let rowErr = 0;
      rows.forEach((r, i) => {
        const anyVal = sp.cols.some((c) => !c.calc && !c.check && String(r[c.k] || '').trim());
        if (!anyVal) return;
        const tr = tbody.querySelector('tr[data-i="' + i + '"]');
        let bad = false;
        sp.cols.forEach((c) => {
          if (!c.req) return;
          const v = String(r[c.k] || '').trim();
          if (!v || (c.numeric && !(num(v) > 0))) { bad = true; const inp = tr.querySelector('[data-k="' + c.k + '"]'); if (inp) inp.classList.add('bad'); }
        });
        if (bad) { rowErr++; return; }
        const it = {};
        sp.cols.forEach((c) => { if (!c.calc && !c.check) it[c.k] = c.numeric ? num(r[c.k]) : String(r[c.k] || '').trim(); });
        if (r.home) it.ship = HOME;
        items.push(it);
      });
      if (rowErr) errs.push(rowErr + '개 행의 필수 칸(' + sp.cols.filter((c) => c.req).map((c) => c.label).join(', ') + ')');
      if (!items.length && !rowErr) errs.push('구입 목록(1개 이상)');
      if (errs.length) {
        showModal('입력 내용을 확인해 주세요', '<p>다음 항목을 채워 주세요.</p><ul>' + errs.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>');
        return;
      }
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true; btn.textContent = '제출 중…';
      try {
        const res = await api({
          action: 'submit', type: type, passcode: fe.passcode.value.trim(),
          teacher: { cls: fe.cls.value, name: fe.name.value.trim(), school: fe.school.value.trim(), phone: fe.phone.value.trim(), address: fe.address.value.trim() },
          items: items,
        });
        showModal(res.replaced ? '수정 제출되었습니다' : '제출되었습니다',
          '<dl class="receipt"><dt>구분</dt><dd>' + esc(SPEC[type].title.replace(' 제출', '')) + '</dd>' +
          '<dt>학급 · 지도강사</dt><dd>' + esc(fe.cls.value) + ' · ' + esc(fe.name.value) + '</dd>' +
          '<dt>항목 수</dt><dd>' + res.count + '개</dd><dt>합계</dt><dd>' + won(res.total) + ' / 한도 ' + won(res.limit) + '</dd>' +
          '<dt>접수 시각</dt><dd>' + esc(res.time) + '</dd></dl>' +
          (res.replaced ? '<p class="note">이전에 제출한 내용은 이번 목록으로 바뀌었습니다.</p>' : '') +
          '<p class="note">수정이 필요하면 같은 이름·연락처·학급으로 다시 제출하세요.</p>');
      } catch (err) {
        showModal('제출하지 못했습니다', '<p>' + esc(err.message) + '</p>');
      } finally {
        btn.disabled = false; btn.textContent = '제출하기';
      }
    });

    render();
    return {
      load(t, items) {
        ['cls', 'name', 'school', 'phone'].forEach((f) => { if (t[f] != null) form.elements[f].value = t[f]; });
        rows = items.map((it) => {
          const r = Object.assign({}, it);
          if (r.ship === HOME) { r.home = true; r.ship = ''; }
          return r;
        });
        while (rows.length < 3) rows.push({});
        render(); save();
      },
      address(a) { if (a && !form.elements.address.value) form.elements.address.value = a; },
    };
  }

  // ---------- 엑셀 양식 해석 ----------
  function parseWorkbook(wb, type) {
    const want = type === 'material' ? '품목' : '도서명(저자)';
    const other = type === 'material' ? '도서명(저자)' : '품목';
    let best = null, foundOther = false;
    wb.SheetNames.forEach((sn) => {
      const aoa = window.XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' });
      let h = -1;
      for (let i = 0; i < Math.min(aoa.length, 15); i++) {
        const row = aoa[i].map((v) => String(v).trim());
        if (row.includes(want)) { h = i; break; }
        if (row.includes(other)) foundOther = true;
      }
      if (h < 0) return;
      const head = aoa[h].map((v) => String(v).replace(/\s/g, ''));
      const ix = (names) => { for (const n of names) { const j = head.indexOf(n); if (j >= 0) return j; } return -1; };
      const items = [];
      let teacher = {};
      for (let i = h + 1; i < aoa.length; i++) {
        const r = aoa[i];
        if (String(r[0]).trim() === '예시') continue;
        const g = (names) => { const j = ix(names); return j >= 0 ? String(r[j] == null ? '' : r[j]).trim() : ''; };
        const key = g([want.replace(/\s/g, '')]);
        if (!key) continue;
        const tn = g(['지도강사', '지도교사']), tp = g(['연락처']), ship = g(['배송지']);
        if (!teacher.name && tn) teacher = { name: tn, phone: fixPhone(tp), address: ship };
        const it = type === 'material'
          ? { name: key, spec: g(['규격']), unitPrice: String(Math.round(num(g(['단가'])))), qty: String(num(g(['수량'])) || ''), link: g(['구입링크']), note: g(['비고']) }
          : { title: key, price: String(Math.round(num(g(['금액'])))), link: g(['구입링크']), note: g(['비고']) };
        if (ship === HOME || /학생\s*가정/.test(ship)) it.home = true;
        else if (ship && ship !== teacher.address) it.ship = ship;
        items.push(it);
      }
      if (items.length && (!best || items.length > best.items.length)) {
        let cls = '', needGrade = false;
        if (/과학/.test(sn)) cls = '중3과학';
        else if (/수학/.test(sn)) cls = '중3수학';
        else if (/로봇/.test(sn)) needGrade = true;
        teacher.cls = cls;
        best = { items: items, teacher: teacher, sheet: sn, needGrade: needGrade };
      }
    });
    if (!best) {
      if (foundOther) throw new Error(type === 'material' ? '참고도서 양식입니다. ‘참고도서 제출’ 메뉴에서 올려 주세요.' : '수업재료 양식입니다. ‘수업재료 제출’ 메뉴에서 올려 주세요.');
      return { items: [], teacher: {} };
    }
    return best;
  }
  function fixPhone(p) {
    let d = String(p).replace(/\D/g, '');
    if (d.length === 10 && d[0] === '1') d = '0' + d;
    if (d.length === 11) return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
    return p;
  }

  // ---------- 팀장 제출 ----------
  (function () {
    const tf = document.getElementById('teamForm');
    const st = document.getElementById('teamStatus');
    const DOCN = { plan3: '[붙임3] 영역별 교과활동 편성', plan4: '[붙임4] 학급별 연간 운영 계획' };
    const MAX = 10 * 1024 * 1024;
    const TKEY = 'gifted2027:team';
    const saved = store.get(TKEY);
    if (saved) ['area', 'name', 'phone'].forEach((f) => { if (saved[f]) tf.elements[f].value = saved[f]; });
    tf.addEventListener('input', (e) => {
      e.target.classList.remove('bad');
      store.set(TKEY, { area: tf.elements.area.value, name: tf.elements.name.value, phone: tf.elements.phone.value });
    });

    function showFile(drop) {
      const f = drop.querySelector('input').files[0];
      const dn = drop.querySelector('.dn');
      drop.classList.remove('bad');
      if (!f) { drop.classList.remove('has'); dn.textContent = '파일을 선택하거나 여기로 끌어다 놓으세요'; return; }
      const okExt = /\.(hwp|hwpx|pdf)$/i.test(f.name);
      drop.classList.toggle('has', okExt && f.size <= MAX);
      if (!okExt) { drop.classList.add('bad'); dn.textContent = f.name + ' — 한글(.hwp, .hwpx) 또는 PDF만 제출할 수 있습니다.'; return; }
      if (f.size > MAX) { drop.classList.add('bad'); dn.textContent = f.name + ' — 10MB를 넘습니다.'; return; }
      dn.textContent = f.name + ' (' + Math.max(1, Math.round(f.size / 1024)) + 'KB)';
    }
    tf.querySelectorAll('.drop').forEach((drop) => {
      const inp = drop.querySelector('input');
      inp.addEventListener('change', () => showFile(drop));
      ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
      ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
      drop.addEventListener('drop', (e) => {
        if (!e.dataTransfer.files.length) return;
        const dt = new DataTransfer(); dt.items.add(e.dataTransfer.files[0]); inp.files = dt.files; showFile(drop);
      });
    });

    const toB64 = (file) => new Promise((ok, no) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result).split(',')[1] || '');
      r.onerror = () => no(new Error(file.name + ' 파일을 읽지 못했습니다.'));
      r.readAsDataURL(file);
    });

    tf.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fe = tf.elements, errs = [];
      ['area', 'name', 'phone', 'passcode'].forEach((f) => {
        if (!fe[f].value.trim()) { fe[f].classList.add('bad'); errs.push(fe[f].closest('label').querySelector('.lb').textContent.replace('*', '').trim()); }
      });
      const picked = [];
      tf.querySelectorAll('.drop').forEach((drop) => {
        const f = drop.querySelector('input').files[0];
        if (!f) return;
        if (!/\.(hwp|hwpx|pdf)$/i.test(f.name) || f.size > MAX) { errs.push(DOCN[drop.dataset.doc] + ' 파일 형식·크기'); return; }
        picked.push({ doc: drop.dataset.doc, file: f });
      });
      if (!picked.length) errs.push('제출할 파일(1개 이상)');
      if (errs.length) { showModal('입력 내용을 확인해 주세요', '<ul>' + errs.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>'); return; }
      const btn = tf.querySelector('button[type="submit"]');
      btn.disabled = true; btn.textContent = '올리는 중…';
      try {
        const files = [];
        for (const p of picked) files.push({ doc: p.doc, name: p.file.name, type: p.file.type, data: await toB64(p.file) });
        const res = await api({ action: 'teamSubmit', passcode: fe.passcode.value.trim(), area: fe.area.value, name: fe.name.value.trim(), phone: fe.phone.value.trim(), files: files });
        showModal('제출되었습니다', '<dl class="receipt"><dt>영역 · 팀장</dt><dd>' + esc(fe.area.value) + ' · ' + esc(fe.name.value) + '</dd>' +
          res.saved.map((x) => '<dt>제출 파일</dt><dd>' + esc(x.doc) + '</dd>').join('') + '<dt>접수 시각</dt><dd>' + esc(res.time) + '</dd></dl>' +
          '<p class="note">수정이 필요하면 다시 제출하세요. 새 파일이 최신본이 됩니다.</p>');
        tf.querySelectorAll('.drop input').forEach((inp) => { inp.value = ''; showFile(inp.closest('.drop')); });
        loadStatus(fe.passcode.value.trim());
      } catch (err) {
        showModal('제출하지 못했습니다', '<p>' + esc(err.message) + '</p>');
      } finally {
        btn.disabled = false; btn.textContent = '제출하기';
      }
    });

    async function loadStatus(code) {
      st.innerHTML = '<p class="muted">현황을 불러오는 중…</p>';
      try {
        const res = await api({ action: 'teamStatus', passcode: code });
        st.innerHTML = '<h3>영역별 제출 현황</h3><div class="tbl"><table><thead><tr><th>영역</th><th>[붙임3] 영역별 교과활동 편성</th><th>[붙임4] 학급별 연간 운영 계획</th></tr></thead><tbody>' +
          ['과학', '수학', '로봇'].map((a) => '<tr><td><b>' + a + '</b></td>' + ['plan3', 'plan4'].map((k) => {
            const x = (res.status[a] || {})[k];
            return x ? '<td><span class="pill ok">제출</span> ' + esc(x.name) + ' · ' + esc(x.time) + '</td>' : '<td><span class="pill">미제출</span></td>';
          }).join('') + '</tr>').join('') + '</tbody></table></div>';
      } catch (err) {
        st.innerHTML = '<p class="warnTxt">' + esc(err.message) + '</p>';
      }
    }
    document.getElementById('teamStatusBtn').addEventListener('click', () => {
      const code = tf.elements.passcode.value.trim();
      if (!code) { tf.elements.passcode.classList.add('bad'); showModal('팀장 제출 코드를 입력해 주세요', '<p>제출 현황은 팀장 제출 코드를 입력해야 볼 수 있습니다.</p>'); return; }
      loadStatus(code);
    });
  })();

  // ---------- 제출 확인 ----------
  const checkForm = document.getElementById('checkForm');
  const out = document.getElementById('checkResult');
  checkForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fe = checkForm.elements;
    const q = { type: fe.type.value, name: fe.name.value.trim(), phone: fe.phone.value.trim(), passcode: fe.passcode.value.trim() };
    if (!q.name || !q.phone || !q.passcode) { showModal('입력 내용을 확인해 주세요', '<p>이름, 연락처, 제출 코드를 모두 입력해 주세요.</p>'); return; }
    out.innerHTML = '<p class="muted">조회 중…</p>';
    try {
      const res = await api(Object.assign({ action: 'lookup' }, q));
      renderCheck(q, res);
    } catch (err) {
      out.innerHTML = '<p class="warnTxt">' + esc(err.message) + '</p>';
    }
  });

  function renderCheck(q, res) {
    const sp = SPEC[q.type];
    if (!res.items.length) { out.innerHTML = '<p class="muted">제출한 ' + (q.type === 'material' ? '수업재료' : '참고도서') + ' 목록이 없습니다. 이름과 연락처를 확인해 주세요.</p>'; return; }
    const byCls = {};
    res.items.forEach((it) => { (byCls[it.cls] = byCls[it.cls] || []).push(it); });
    let html = '<div class="sumbar small' + (res.total > res.limit ? ' over' : '') + '"><div><span>합계</span><b>' + won(res.total) + '</b></div><div><span>한도</span><b>' + won(res.limit) +
      '</b></div><div><span>최종 제출</span><b>' + esc(res.time) + '</b></div></div>';
    Object.keys(byCls).forEach((cls) => {
      const list = byCls[cls];
      html += '<h3>' + esc(cls) + ' <small>' + list.length + '개 항목</small></h3><div class="tbl"><table><thead><tr><th>순</th>' +
        (q.type === 'material' ? '<th>품목</th><th>규격</th><th>단가</th><th>수량</th><th>금액</th><th>배송지</th>' : '<th>도서명(저자)</th><th>금액</th><th>배송지</th>') +
        '</tr></thead><tbody>' + list.map((it, i) => '<tr><td>' + (i + 1) + '</td>' + (q.type === 'material'
        ? '<td>' + esc(it.name) + '</td><td>' + esc(it.spec) + '</td><td class="amt">' + won(it.unitPrice) + '</td><td>' + esc(it.qty) + '</td><td class="amt">' + won(it.amount) + '</td><td>' + esc(it.ship) + '</td>'
        : '<td>' + esc(it.title) + '</td><td class="amt">' + won(it.price) + '</td><td>' + esc(it.ship) + '</td>') + '</tr>').join('') +
        '</tbody></table></div><div class="actions"><button type="button" class="btn ghost" data-edit="' + esc(cls) + '">이 목록 수정하기</button>' +
        '<button type="button" class="btn danger" data-cancel="' + esc(cls) + '">제출 취소</button></div>';
    });
    out.innerHTML = html;
    out.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
      const cls = b.dataset.edit;
      const list = byCls[cls];
      forms[q.type].load({ cls: cls, name: q.name, phone: q.phone, school: res.school }, list.map((it) => {
        const o = Object.assign({}, it); delete o.cls; delete o.amount;
        ['unitPrice', 'qty', 'price'].forEach((k) => { if (o[k] != null) o[k] = String(o[k]); });
        return o;
      }));
      const first = list.find((it) => it.ship && it.ship !== HOME);
      forms[q.type].address(first && first.ship);
      location.hash = '#' + q.type;
    }));
    out.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', () => {
      const cls = b.dataset.cancel;
      showModal('제출 취소', '<p><b>' + esc(cls) + '</b> ' + (q.type === 'material' ? '수업재료' : '참고도서') + ' 목록 ' + byCls[cls].length + '개 항목을 삭제할까요? 삭제하면 되돌릴 수 없습니다.</p>', {
        okText: '삭제하기',
        onOk: async () => {
          try {
            const r = await api(Object.assign({ action: 'delete', cls: cls }, q));
            showModal('제출이 취소되었습니다', '<p>' + r.deleted + '개 항목을 삭제했습니다.</p>');
            const again = await api(Object.assign({ action: 'lookup' }, q));
            renderCheck(q, again);
          } catch (err) { showModal('처리하지 못했습니다', '<p>' + esc(err.message) + '</p>'); }
        },
      });
    }));
  }
})();
