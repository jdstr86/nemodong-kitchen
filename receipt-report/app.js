/* 흑역사 영수증 — 100% 브라우저 내 계산. 파일은 어디로도 전송하지 않는다. */
(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };
  var fmt = function (n) { return Math.round(n).toLocaleString('ko-KR'); };
  var CHICKEN = 23000;
  var COFFEE = 4500;

  function qty(n) {
    if (!isFinite(n)) return '-';
    if (Math.abs(n - Math.round(n)) < 0.05) return fmt(Math.round(n));
    if (Math.abs(n) < 100) return n.toFixed(1).replace(/\.0$/, '');
    return fmt(Math.floor(n));
  }

  /* ---------- 분류 ---------- */
  var DELIVERY = ['배달의민족', '배민', '요기요', '쿠팡이츠', '땡겨요', '배달특급', '위메프오', '푸드플라이'];
  var SHOPPING = ['쿠팡', '네이버페이', '네이버쇼핑', '네이버', '무신사', '올리브영', '지마켓', 'g마켓', '11번가',
    'ssg', '쓱', '컬리', '오늘의집', '유니클로', '자라', '에이블리', '지그재그', '브랜디', '롯데온', '위메프',
    '티몬', '이마트몰', '코스트코', '다이소', '스마트스토어'];

  function norm(s) { return String(s || '').toLowerCase().replace(/\s+/g, ''); }
  function hasAny(name, list) {
    for (var i = 0; i < list.length; i++) if (name.indexOf(norm(list[i])) >= 0) return true;
    return false;
  }
  function category(name) {
    var n = norm(name);
    if (hasAny(n, DELIVERY)) return 'delivery';
    if (hasAny(n, SHOPPING)) return 'shopping';
    return null;
  }

  /* ---------- 형식 감지 ---------- */
  function parseLine(line, d) {
    var out = [], cur = '', q = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (q) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') q = false;
        else cur += ch;
      } else {
        if (ch === '"') q = true;
        else if (ch === d) { out.push(cur); cur = ''; }
        else cur += ch;
      }
    }
    out.push(cur);
    return out.map(function (s) { return s.trim(); });
  }

  function detectDelimiter(lines) {
    var best = null, cands = [',', '\t', ';', '|'];
    for (var k = 0; k < cands.length; k++) {
      var d = cands[k], counts = [];
      for (var i = 0; i < Math.min(lines.length, 20); i++) {
        if (lines[i]) counts.push(parseLine(lines[i], d).length);
      }
      if (!counts.length) continue;
      var min = Math.min.apply(null, counts), max = Math.max.apply(null, counts);
      if (min >= 2 && max === min && (!best || min > best.n)) best = { d: d, n: min };
    }
    return best ? best.d : ',';
  }

  var DATE_KW = ['이용일시', '이용일자', '이용일', '거래일시', '거래일자', '거래일', '승인일시', '승인일자', '승인일',
    '사용일', '날짜', '일시', '일자', 'date'];
  var MER_KW = ['가맹점명', '가맹점', '이용가맹점', '이용처', '사용처', '상호', '거래내용', '사용내역', '내용', '적요', 'merchant'];
  var AMT_KW = ['이용금액', '승인금액', '결제금액', '청구금액', '출금액', '사용금액', '거래금액', '승인액', '금액', 'amount'];
  var SKIP_KW = ['잔액', '입금', '합계', '누적', '한도', '포인트', '할인', '수수료', '마일리지', '할부'];

  function kwHit(cell, kws) {
    var c = norm(cell);
    if (!c) return false;
    for (var i = 0; i < kws.length; i++) if (c.indexOf(norm(kws[i])) >= 0) return true;
    return false;
  }

  function findHeader(lines, delim) {
    for (var i = 0; i < Math.min(lines.length, 12); i++) {
      var cells = parseLine(lines[i], delim);
      if (cells.length < 2) continue;
      var d = -1, m = -1, a = -1;
      for (var c = 0; c < cells.length; c++) {
        if (d < 0 && kwHit(cells[c], DATE_KW)) { d = c; continue; }
        if (a < 0 && kwHit(cells[c], AMT_KW) && !kwHit(cells[c], SKIP_KW)) { a = c; continue; }
        if (m < 0 && kwHit(cells[c], MER_KW) && !kwHit(cells[c], SKIP_KW)) { m = c; continue; }
      }
      if (d >= 0 && m >= 0 && a >= 0 && d !== m && m !== a && d !== a) {
        return { row: i, cols: { date: d, merchant: m, amount: a }, mode: 'header' };
      }
    }
    return null;
  }

  function guessCols(rows) {
    if (!rows.length) return null;
    var n = rows.length, width = 0;
    rows.forEach(function (r) { width = Math.max(width, r.length); });
    var dateCol = -1, amtCol = -1, merCol = -1, bestD = 0, bestA = 0, bestM = 0;
    for (var c = 0; c < width; c++) {
      var dn = 0, an = 0, mn = 0;
      for (var i = 0; i < n; i++) {
        var v = rows[i][c];
        if (v == null || v === '') continue;
        var isD = !!parseDate(v);
        var isA = !isD && isAmount(v);
        if (isD) dn++;
        else if (isA) an++;
        else if (/[가-힣a-zA-Z]/.test(v) && v.length >= 2) mn++;
      }
      if (dn / n > 0.55 && dn / n > bestD) { bestD = dn / n; dateCol = c; }
      if (an / n > 0.55 && an / n > bestA) { bestA = an / n; amtCol = c; }
      if (mn / n > 0.4 && mn / n > bestM) { bestM = mn / n; merCol = c; }
    }
    if (dateCol < 0 || amtCol < 0) return null;
    if (merCol < 0 || merCol === dateCol || merCol === amtCol) {
      merCol = -1;
      for (var k = 0; k < width; k++) if (k !== dateCol && k !== amtCol) { merCol = k; break; }
    }
    return { row: 0, cols: { date: dateCol, merchant: merCol, amount: amtCol }, mode: 'guess' };
  }

  /* ---------- 값 파싱 ---------- */
  function parseAmount(s) {
    if (s == null) return NaN;
    var t = String(s).replace(/\u00a0/g, ' ').trim();
    if (!t) return NaN;
    var neg = false;
    if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
    t = t.replace(/[,\s원₩]/g, '');
    if (t.charAt(0) === '+') t = t.slice(1);
    if (t.charAt(0) === '-') { neg = true; t = t.slice(1); }
    if (!/^\d+(\.\d+)?$/.test(t)) return NaN;
    if (/^\d{8}$/.test(t) && /^20\d{6}$/.test(t)) return NaN; // 20260101 같은 날짜
    var v = parseFloat(t);
    if (!isFinite(v) || v > 100000000) return NaN;
    return neg ? -v : v;
  }
  function isAmount(s) { return !isNaN(parseAmount(s)); }

  function parseDate(v) {
    if (v == null) return null;
    var s = String(v).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s) return null;
    var y, mo, d, rest = '';
    var m = s.match(/(20\d{2})[-.\/년]\s*(\d{1,2})[-.\/월]\s*(\d{1,2})/);
    if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; rest = s.slice(m.index + m[0].length); }
    else if ((m = s.match(/^(20\d{2})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?$/))) {
      y = +m[1]; mo = +m[2]; d = +m[3];
      rest = (m[4] || '') + ':' + (m[5] || '00');
    }
    else if ((m = s.match(/(\d{2})[-.\/](\d{1,2})[-.\/](\d{1,2})/))) {
      y = 2000 + +m[1]; mo = +m[2]; d = +m[3]; rest = s.slice(m.index + m[0].length);
    } else return null;
    if (!(mo >= 1 && mo <= 12) || !(d >= 1 && d <= 31) || !(y >= 1990 && y <= 2100)) return null;
    var hour = null, min = 0;
    var t = rest.match(/(\d{1,2})\s*[:시]\s*(\d{1,2})?/);
    if (t) { hour = +t[1]; min = +(t[2] || 0); }
    if (hour != null && (hour > 23 || min > 59)) { hour = null; min = 0; }
    return { y: y, mo: mo, d: d, hour: hour, min: min };
  }

  /* ---------- 파일 읽기 ---------- */
  function readFileText(file) {
    return file.arrayBuffer().then(function (buf) {
      var enc = 'UTF-8', text;
      var bytes = new Uint8Array(buf);
      if (bytes[0] === 0xFF && bytes[1] === 0xFE) {
        text = new TextDecoder('utf-16le').decode(buf);
        return { text: text, enc: 'UTF-16LE' };
      }
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
      } catch (e) {
        try { text = new TextDecoder('euc-kr').decode(buf); enc = 'EUC-KR'; }
        catch (e2) { text = new TextDecoder('utf-8').decode(buf); enc = 'UTF-8(일부 깨짐)'; }
      }
      return { text: text, enc: enc };
    });
  }

  function analyze(text) {
    var clean = String(text).replace(/^\uFEFF/, '');
    var lines = clean.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    if (!lines.length) return { rows: [], meta: null };
    var delim = detectDelimiter(lines);
    var head = findHeader(lines, delim);
    var colsInfo;
    if (head) colsInfo = head;
    else {
      var probe = [];
      for (var i = 0; i < Math.min(lines.length, 40); i++) probe.push(parseLine(lines[i], delim));
      colsInfo = guessCols(probe);
      if (!colsInfo) return { rows: [], meta: null, delim: delim };
    }
    var rows = [];
    for (var j = colsInfo.row; j < lines.length; j++) {
      var cells = parseLine(lines[j], delim);
      if (cells.length < 2) continue;
      var dt = parseDate(cells[colsInfo.cols.date]);
      var amt = parseAmount(cells[colsInfo.cols.amount]);
      if (!dt || isNaN(amt) || amt === 0) continue;
      var name = String(cells[colsInfo.cols.merchant] || '').trim();
      if (!name) continue;
      if (/^(합계|총계|총액|소계|누적|잔액)/.test(name)) continue;
      rows.push({ name: name, amt: amt, y: dt.y, mo: dt.mo, d: dt.d, hour: dt.hour });
    }
    return {
      rows: rows, delim: delim, mode: colsInfo.mode,
      cols: colsInfo.mode === 'header' ? parseLine(lines[colsInfo.row], delim) : null,
      colIndex: colsInfo.cols
    };
  }

  /* ---------- 집계 ---------- */
  function compute(parsed) {
    var rows = parsed.rows;
    var deliv = 0, shop = 0, total = 0, nightAmt = 0, nightCnt = 0;
    var byMerchant = {}, byMonth = {}, byDayHour = {};
    var years = {};
    var cats = { delivery: 0, shopping: 0 };
    var catAmt = { delivery: 0, shopping: 0 };

    rows.forEach(function (r) {
      total += r.amt;
      years[r.y] = (years[r.y] || 0) + 1;
      var c = category(r.name);
      if (c === 'delivery') { deliv += r.amt; cats.delivery++; catAmt.delivery += r.amt; }
      if (c === 'shopping') { shop += r.amt; cats.shopping++; catAmt.shopping += r.amt; }
      if (r.hour != null && (r.hour >= 22 || r.hour < 4)) { nightAmt += r.amt; nightCnt++; }
      var mk = r.name;
      byMerchant[mk] = byMerchant[mk] || { n: 0, sum: 0 };
      byMerchant[mk].n++; byMerchant[mk].sum += r.amt;
      var key = r.y + '-' + r.mo;
      byMonth[key] = (byMonth[key] || 0) + r.amt;
      if (r.hour != null) {
        var dk = r.y + '-' + r.mo + '-' + r.d;
        var dow = new Date(r.y, r.mo - 1, r.d).getDay();
        var hk = dow + ':' + r.hour;
        byDayHour[hk] = (byDayHour[hk] || 0) + r.amt;
      }
    });

    var target = deliv + shop;
    var top = Object.keys(byMerchant).map(function (k) {
      return { name: k, n: byMerchant[k].n, sum: byMerchant[k].sum };
    }).sort(function (a, b) { return b.sum - a.sum; }).slice(0, 5);

    var year = Object.keys(years).sort().pop() || String(new Date().getFullYear());
    var months = [];
    for (var m = 1; m <= 12; m++) months.push(byMonth[year + '-' + m] || 0);

    var peak = { key: null, v: 0 };
    Object.keys(byDayHour).forEach(function (k) { if (byDayHour[k] > peak.v) peak = { key: k, v: byDayHour[k] }; });

    return {
      count: rows.length, total: total, delivery: deliv, shopping: shop, target: target,
      nightAmt: nightAmt, nightPct: total ? Math.round(nightAmt / total * 1000) / 10 : 0,
      nightOfTargetPct: target ? Math.round(nightAmt / target * 1000) / 10 : 0,
      shareOfTotal: total ? Math.round(target / total * 1000) / 10 : 0,
      cats: cats, catAmt: catAmt, top: top, months: months, year: year,
      byDayHour: byDayHour, peak: peak, first: rows.length ? rows[0] : null,
      nightCnt: nightCnt
    };
  }

  /* ---------- 렌더 ---------- */
  var state = { parsed: null, stats: null, unlocked: false, fileName: '', enc: '' };
  var toastEl = $('#toast'), toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('on'); }, 2600);
  }

  function renderFree() {
    var s = state.stats;
    $('#freeAmount').innerHTML = fmt(s.target) + '<small>원</small>';
    $('#freeLine').innerHTML =
      '배달·쇼핑에 쓴 돈이에요. <b>치킨 ' + qty(s.target / CHICKEN) + '마리</b>, <b>아메리카노 ' + qty(s.target / COFFEE) + '잔</b> 값.';
    $('#freeSub').innerHTML =
      '카드 결제 전체 ' + fmt(s.total) + '원 중 <b>' + s.shareOfTotal + '%</b> · 그중 <b>' + s.nightPct +
      '%</b>는 밤 10시~새벽 4시에 나갔어요';
    $('#chipDelivery').textContent = fmt(s.delivery);
    $('#chipShopping').textContent = fmt(s.shopping);
    $('#chipNight').textContent = s.nightPct + '%';

    var cols = ['날짜', '가맹점', '금액'];
    var idx = state.parsed.colIndex;
    if (state.parsed.cols) {
      cols = [state.parsed.cols[idx.date], state.parsed.cols[idx.merchant], state.parsed.cols[idx.amount]];
    }
    $('#fileMeta').innerHTML =
      '📄 <b>' + state.fileName + '</b> · ' + state.enc + ' · ' + state.stats.count + '건<br>' +
      '열 자동 매칭: ' + cols.filter(Boolean).join(' / ') +
      (state.parsed.mode === 'guess' ? ' (머리글 없이 추측)' : '');
    $('#basisNote').textContent =
      '야식 = 22:00~04:00 결제 기준 · 치킨 1마리 23,000원, 아메리카노 4,500원, 제주 왕복 130,000원으로 환산';

    $('#uploadCard').classList.add('hidden');
    $('#freeCard').classList.remove('hidden');
    $('#lockedCard').classList.remove('hidden');
    $('#resetRow').classList.remove('hidden');
    if (state.unlocked) renderReport();
  }

  function renderReport() {
    var s = state.stats;
    $('#report').classList.remove('hidden');

    // TOP5
    var maxTop = s.top.length ? s.top[0].sum : 1;
    $('#top5').innerHTML = s.top.map(function (t, i) {
      var pct = Math.max(4, Math.round(t.sum / maxTop * 100));
      return '<div class="t5">' +
        '<div class="l1"><span class="rk' + (i === 0 ? ' first' : '') + '">' + (i + 1) + '</span>' +
        '<span class="nm">' + escapeHtml(t.name) + '</span>' +
        '<span class="am">' + fmt(t.sum) + '원</span></div>' +
        '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
        '<div class="ct">' + t.n + '건 결제</div></div>';
    }).join('');

    // 월별
    var maxM = Math.max.apply(null, s.months.concat([1]));
    var peakIdx = s.months.indexOf(maxM);
    $('#months').innerHTML = s.months.map(function (v, i) {
      var h = v ? Math.max(3, Math.round(v / maxM * 100)) : 2;
      return '<div class="m' + (i === peakIdx && v ? ' hi' : '') + '"><i style="height:' + h + '%"></i></div>';
    }).join('');
    $('#monthLabels').innerHTML = s.months.map(function (v, i) {
      return '<span' + (i === peakIdx && v ? ' style="color:#3182f6;font-weight:800"' : '') + '>' + (i + 1) + '</span>';
    }).join('');
    $('#monthTotal').textContent = s.year + '년 합계';
    $('#monthNote').innerHTML = peakIdx >= 0 && s.months[peakIdx]
      ? s.year + '년 ' + (peakIdx + 1) + '월에 <b>' + fmt(s.months[peakIdx]) + '원</b>으로 제일 많이 썼어요. 월 평균 ' + fmt(s.months.reduce(function (a, b) { return a + b; }, 0) / 12) + '원.'
      : '올해 결제 내역이 없어요.';

    // 히트맵
    var dayNames = ['일', '월', '화', '수', '목', '금', '토'];
    $('#dayLabels').innerHTML = dayNames.map(function (d) { return '<span>' + d + '</span>'; }).join('');
    var maxCell = 1;
    Object.keys(s.byDayHour).forEach(function (k) { if (s.byDayHour[k] > maxCell) maxCell = s.byDayHour[k]; });
    var html = '';
    for (var dow = 0; dow < 7; dow++) {
      for (var h = 0; h < 24; h++) {
        var v = s.byDayHour[dow + ':' + h] || 0;
        var a = v ? 0.12 + 0.88 * (v / maxCell) : 0;
        var bg = v ? 'rgba(49,130,246,' + a.toFixed(3) + ')' : '#eef1f4';
        html += '<div class="c" style="background:' + bg + '" title="' + dayNames[dow] + ' ' + h + '시 · ' + fmt(v) + '원"></div>';
      }
    }
    $('#heatmap').style.gridTemplateColumns = 'repeat(24,minmax(0,1fr))';
    $('#heatmap').innerHTML = html;
    $('#hourLabels').style.gridTemplateColumns = 'repeat(24,minmax(0,1fr))';
    $('#hourLabels').innerHTML = [0, 3, 6, 9, 12, 15, 18, 21].map(function (h) {
      return '<span style="grid-column:' + (h + 1) + '">' + h + '시</span>';
    }).join('');
    if (s.peak.key) {
      var pk = s.peak.key.split(':');
      $('#heatNote').innerHTML = '제일 뜨거운 칸은 <b>' + dayNames[+pk[0]] + '요일 ' + pk[1] + '시대</b> — 1년 동안 이 칸에만 ' + fmt(s.peak.v) + '원이 나갔어요.';
    } else {
      $('#heatNote').textContent = '시간 정보가 있는 결제가 없어요.';
    }

    // 환산
    var items = [
      { em: '🍗', name: '치킨', unit: '마리', price: CHICKEN },
      { em: '☕', name: '아메리카노', unit: '잔', price: COFFEE },
      { em: '✈️', name: '제주 왕복 항공권', unit: '번', price: 130000 },
      { em: '📱', name: '아이폰 17 (256GB)', unit: '대', price: 1690000 },
      { em: '🏠', name: '광주 원룸 월세', unit: '달', price: 550000 },
      { em: '🎧', name: '에어팟 프로', unit: '개', price: 359000 }
    ];
    $('#svTotal').textContent = fmt(s.target) + '원';
    $('#savings').innerHTML = items.map(function (it) {
      return '<div class="row"><span class="em">' + it.em + '</span><span class="nm">' + it.name + '</span>' +
        '<span class="num">' + qty(s.target / it.price) + '<small>' + it.unit + '</small></span></div>';
    }).join('');
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- 공유 카드 ---------- */
  function fitText(ctx, text, maxW, size, weight) {
    var s = size;
    ctx.font = (weight || 800) + ' ' + s + 'px Pretendard, "Malgun Gothic", sans-serif';
    while (ctx.measureText(text).width > maxW && s > 18) {
      s -= 2;
      ctx.font = (weight || 800) + ' ' + s + 'px Pretendard, "Malgun Gothic", sans-serif';
    }
    return s;
  }

  function drawShareCard() {
    var s = state.stats;
    var W = 1080, H = 1350;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var x = cv.getContext('2d');
    var g = x.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#3a86f8');
    g.addColorStop(0.55, '#2470ea');
    g.addColorStop(1, '#124bc0');
    x.fillStyle = g; x.fillRect(0, 0, W, H);

    x.save();
    x.globalAlpha = 0.10; x.fillStyle = '#ffffff';
    x.beginPath(); x.arc(980, 120, 260, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.arc(90, 1230, 210, 0, Math.PI * 2); x.fill();
    x.restore();

    x.fillStyle = 'rgba(255,255,255,.72)';
    x.font = '700 30px Pretendard, "Malgun Gothic", sans-serif';
    x.fillText('2026 흑역사 영수증', 72, 128);

    x.fillStyle = '#ffffff';
    x.font = '700 40px Pretendard, "Malgun Gothic", sans-serif';
    x.fillText('배달·쇼핑에 쓴 돈', 72, 246);

    var amt = fmt(s.target) + '원';
    var size = fitText(x, amt, W - 144, 118, 800);
    x.font = '800 ' + size + 'px Pretendard, "Malgun Gothic", sans-serif';
    x.fillText(amt, 70, 380);

    x.strokeStyle = 'rgba(255,255,255,.28)'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(72, 460); x.lineTo(W - 72, 460); x.stroke();

    var lines = [
      ['치킨', qty(s.target / CHICKEN) + '마리'],
      ['아메리카노', qty(s.target / COFFEE) + '잔'],
      ['밤 10시 이후', s.nightPct + '%'],
      ['가장 많이 간 곳', s.top[0] ? s.top[0].name : '-']
    ];
    var y = 552;
    lines.forEach(function (row) {
      x.fillStyle = 'rgba(255,255,255,.7)';
      x.font = '600 36px Pretendard, "Malgun Gothic", sans-serif';
      x.fillText(row[0], 72, y);
      x.fillStyle = '#ffffff';
      var t = row[1];
      var sz = fitText(x, t, 520, 46, 800);
      x.font = '800 ' + sz + 'px Pretendard, "Malgun Gothic", sans-serif';
      x.textAlign = 'right';
      x.fillText(t, W - 72, y);
      x.textAlign = 'left';
      y += 84;
    });

    x.strokeStyle = 'rgba(255,255,255,.28)';
    x.beginPath(); x.moveTo(72, 900); x.lineTo(W - 72, 900); x.stroke();

    var n = s.target / 130000;
    var buy = '이 돈이면 제주 왕복 ' + (n >= 10 ? Math.floor(n) : n.toFixed(1)) + '번';
    x.fillStyle = 'rgba(255,255,255,.92)';
    var bs = fitText(x, buy, W - 144, 52, 700);
    x.font = '700 ' + bs + 'px Pretendard, "Malgun Gothic", sans-serif';
    x.fillText(buy, 72, 990);

    x.fillStyle = 'rgba(255,255,255,.16)';
    roundRect(x, 72, 1050, W - 144, 150, 28); x.fill();
    x.fillStyle = 'rgba(255,255,255,.9)';
    x.font = '600 28px Pretendard, "Malgun Gothic", sans-serif';
    x.fillText('파일은 서버로 보내지 않고, 이 폰 안에서만 계산했어요.', 104, 1108);
    x.font = '800 30px Pretendard, "Malgun Gothic", sans-serif';
    x.fillText('nemodong-kitchen · 흑역사 영수증', 104, 1156);

    x.fillStyle = 'rgba(255,255,255,.55)';
    x.font = '600 26px Pretendard, "Malgun Gothic", sans-serif';
    x.fillText('올해 카드값 ' + fmt(s.total) + '원 · ' + state.stats.count + '건 분석', 72, 1288);

    return cv;
  }
  function roundRect(ctx, x0, y0, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x0 + r, y0);
    ctx.arcTo(x0 + w, y0, x0 + w, y0 + h, r);
    ctx.arcTo(x0 + w, y0 + h, x0, y0 + h, r);
    ctx.arcTo(x0, y0 + h, x0, y0, r);
    ctx.arcTo(x0, y0, x0 + w, y0, r);
    ctx.closePath();
  }

  /* ---------- 실행 ---------- */
  function runAnalysis(text, meta) {
    var parsed = analyze(text);
    if (!parsed.rows.length) {
      toast('이용내역을 못 찾았어요. 날짜·가맹점·금액 열이 있는 CSV인지 확인해 주세요.');
      return false;
    }
    state.parsed = parsed;
    state.stats = compute(parsed);
    state.fileName = meta.fileName;
    state.enc = meta.enc;
    window.REPORT_DATA = state.stats;
    renderFree();
    return true;
  }

  function handleFile(file) {
    if (!file) return;
    if (file.size > 30 * 1024 * 1024) { toast('30MB 이하 파일만 열 수 있어요.'); return; }
    $('#fileMeta').textContent = '';
    readFileText(file).then(function (r) {
      var ok = runAnalysis(r.text, { fileName: file.name, enc: r.enc });
      if (ok) toast('브라우저 안에서 분석 끝 · ' + state.stats.count + '건');
    }).catch(function (err) {
      window.__errors.push('read: ' + err);
      toast('파일을 읽지 못했어요: ' + err.message);
    });
  }

  var drop = $('#drop'), input = $('#fileInput');
  $('#pickBtn').addEventListener('click', function (e) { e.preventDefault(); input.click(); });
  drop.addEventListener('click', function (e) {
    if (e.target === input) return;
    input.click();
  });
  input.addEventListener('change', function () {
    if (input.files && input.files[0]) handleFile(input.files[0]);
    input.value = '';
  });
  ['dragenter', 'dragover'].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); });
  });
  ['dragleave', 'drop'].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); });
  });
  drop.addEventListener('drop', function (e) {
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
  });

  var sampleBtn = $('#sampleBtn');
  var sampleLabel = sampleBtn.innerHTML;
  sampleBtn.addEventListener('click', function () {
    if (!window.SAMPLE_STATEMENT_CSV) { toast('샘플 데이터를 불러오지 못했어요.'); return; }
    sampleBtn.disabled = true;
    sampleBtn.innerHTML = '<span class="spin"></span> 명세서 읽는 중…';
    setTimeout(function () {
      var ok = runAnalysis(window.SAMPLE_STATEMENT_CSV, { fileName: '2026_카드이용내역(샘플).csv', enc: 'UTF-8' });
      sampleBtn.disabled = false;
      sampleBtn.innerHTML = sampleLabel;
      if (ok) toast('샘플 명세서 ' + state.stats.count + '건 · 0.4초 만에 계산 끝');
    }, 420);
  });

  var unlockBtn = $('#unlockBtn');
  unlockBtn.addEventListener('click', function () {
    unlockBtn.disabled = true;
    unlockBtn.innerHTML = '<span class="spin"></span> 광고 확인 중…';
    setTimeout(function () {
      state.unlocked = true;
      unlockBtn.disabled = false;
      unlockBtn.innerHTML = '잠금 해제 완료 · 리포트 열림';
      $('#lockedCard').classList.add('hidden');
      renderReport();
      toast('보상형 광고 시청 완료(데모) — 잠금 해제!');
      $('#report').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 460);
  });

  $('#saveBtn').addEventListener('click', function () {
    if (!state.stats) return;
    try {
      var cv = drawShareCard();
      var url = cv.toDataURL('image/png');
      var img = $('#previewImg');
      $('#preview').style.display = 'block';
      img.src = url;
      var a = document.createElement('a');
      a.href = url;
      a.download = '흑역사-영수증-2026.png';
      document.body.appendChild(a); a.click(); a.remove();
      toast('결과 카드 PNG 저장 완료');
    } catch (e) {
      window.__errors.push('card: ' + e);
      toast('이미지를 만들지 못했어요: ' + e.message);
    }
  });

  $('#resetBtn').addEventListener('click', function () {
    state = { parsed: null, stats: null, unlocked: false, fileName: '', enc: '' };
    window.REPORT_DATA = null;
    $('#freeCard').classList.add('hidden');
    $('#lockedCard').classList.add('hidden');
    $('#report').classList.add('hidden');
    $('#uploadCard').classList.remove('hidden');
    $('#resetRow').classList.add('hidden');
    $('#preview').style.display = 'none';
    unlockBtn.disabled = false;
    unlockBtn.innerHTML = '보상형 광고 보고 잠금 해제 <span class="demo-tag">데모</span>';
    sampleBtn.disabled = false;
    sampleBtn.innerHTML = sampleLabel;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
})();
