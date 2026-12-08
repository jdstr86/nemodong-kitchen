/* 네모와 동글이의 오늘의 픽 — data.json 기반 렌더러 */
(function () {
  'use strict';

  var LS_SAVED = 'nemoPick.saved.v1';
  var LS_LIKES = 'nemoPick.likes.v1';

  /* 제휴(텐핑) 소문박스를 보여 줄 탭. data.json이 아니라 여기서 관리한다
     (매일 data.json을 다시 쓰는 정기 작업에서 설정이 날아가지 않도록). */
  var AD_TABS = { pick: 1, deal: 1 };

  var DATA = null;
  var state = { tab: null, filters: {}, q: '' };
  var saved = loadSet(LS_SAVED);
  var likes = loadObj(LS_LIKES);

  var $ = function (id) { return document.getElementById(id); };
  var grid = $('grid');
  var tabsEl = $('tabs');
  var filtersEl = $('filters');
  var drawer = $('drawer');
  var overlay = $('overlay');

  function loadSet(k) {
    try { return new Set(JSON.parse(localStorage.getItem(k) || '[]')); }
    catch (e) { return new Set(); }
  }
  function loadObj(k) {
    try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; }
    catch (e) { return {}; }
  }
  function persist() {
    try {
      localStorage.setItem(LS_SAVED, JSON.stringify(Array.from(saved)));
      localStorage.setItem(LS_LIKES, JSON.stringify(likes));
    } catch (e) { /* 저장 공간이 막혀도 화면은 계속 동작 */ }
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function itemsOf(tabId) {
    return DATA.items.filter(function (it) { return it.tabs.indexOf(tabId) !== -1; });
  }

  function daysLeft(deadline) {
    var p = deadline.split('-').map(Number);
    var end = new Date(p[0], p[1] - 1, p[2], 0, 0, 0, 0);
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((end - today) / 86400000);
  }

  function ddayText(deadline) {
    var d = daysLeft(deadline);
    if (d > 0) return 'D-' + d;
    if (d === 0) return '오늘 마감';
    return '마감';
  }

  function badgeFor(it) {
    if (it.deadline) {
      var d = daysLeft(it.deadline);
      return { text: ddayText(it.deadline), cls: d < 0 ? 'calm' : (d <= 3 ? 'hot' : '') };
    }
    return { text: it.badge || '', cls: '' };
  }

  function isCoupang(url) { return /link\.coupang\.com/.test(url || ''); }

  function tabById(id) {
    for (var i = 0; i < DATA.tabs.length; i++) if (DATA.tabs[i].id === id) return DATA.tabs[i];
    return DATA.tabs[0];
  }

  /* ── 상단 ─────────────────────────────────── */
  function renderHead() {
    $('tagline').textContent = DATA.site.tagline;
    $('totalCount').textContent = DATA.items.length;
    var t = DATA.updatedAt;
    if (t) {
      var d = new Date(t);
      if (!isNaN(d)) {
        var p = function (n) { return String(n).padStart(2, '0'); };
        $('updatedAt').textContent = d.getFullYear() + '.' + p(d.getMonth() + 1) + '.' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
      }
    }
    $('noticeText').textContent = DATA.notice || '';
  }

  function renderTabs() {
    tabsEl.innerHTML = DATA.tabs.map(function (t) {
      var n = itemsOf(t.id).length;
      return '<button class="tab" role="tab" id="tab-' + t.id + '" data-tab="' + t.id + '"' +
        ' aria-selected="' + (t.id === state.tab) + '" aria-controls="grid" tabindex="' + (t.id === state.tab ? '0' : '-1') + '">' +
        '<span aria-hidden="true">' + t.emoji + '</span>' +
        '<span class="t-full">' + esc(t.label) + '</span>' +
        '<span class="t-short">' + esc(t.short || t.label) + '</span>' +
        '<span class="n">' + n + '</span></button>';
    }).join('');

    tabsEl.onclick = function (e) {
      var b = e.target.closest('[data-tab]');
      if (b) selectTab(b.getAttribute('data-tab'));
    };
    tabsEl.onkeydown = function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      var ids = DATA.tabs.map(function (t) { return t.id; });
      var i = ids.indexOf(state.tab);
      var next = e.key === 'ArrowRight' ? (i + 1) % ids.length : (i - 1 + ids.length) % ids.length;
      selectTab(ids[next]);
      var el = $('tab-' + ids[next]);
      if (el) el.focus();
      e.preventDefault();
    };
  }

  function selectTab(id) {
    state.tab = id;
    state.filters = {};
    renderTabs();
    renderFilters();
    render();
    var t = tabById(id);
    $('sectTitle').textContent = t.label;
    $('sectDesc').textContent = t.desc || '';
    var hasCoupang = itemsOf(id).some(function (it) { return isCoupang(it.url); });
    $('notice').hidden = !hasCoupang;
    $('adbox').hidden = !AD_TABS[id];
    if (AD_TABS[id]) window.dispatchEvent(new window.Event('resize'));
  }

  /* ── 필터 ─────────────────────────────────── */
  function renderFilters() {
    var t = tabById(state.tab);
    var groups = t.groups || [];
    filtersEl.innerHTML = groups.map(function (g) {
      var active = state.filters[g.name] || null;
      var chips = ['<button class="chip" data-group="' + esc(g.name) + '" data-tag="" aria-pressed="' + (!active) + '">전체</button>']
        .concat(g.tags.map(function (tag) {
          return '<button class="chip" data-group="' + esc(g.name) + '" data-tag="' + esc(tag) + '"' +
            ' aria-pressed="' + (active === tag) + '">' + esc(tag) + '</button>';
        }));
      return '<div class="fgroup"><span class="fname">' + esc(g.name) + '</span>' +
        '<div class="chips" role="group" aria-label="' + esc(g.name) + ' 필터">' + chips.join('') + '</div></div>';
    }).join('');

    filtersEl.onclick = function (e) {
      var b = e.target.closest('[data-group]');
      if (!b) return;
      var group = b.getAttribute('data-group');
      var tag = b.getAttribute('data-tag');
      if (!tag || state.filters[group] === tag) delete state.filters[group];
      else state.filters[group] = tag;
      renderFilters();
      render();
    };
  }

  /* ── 목록 ─────────────────────────────────── */
  function matches(it) {
    for (var g in state.filters) {
      if (Object.prototype.hasOwnProperty.call(state.filters, g)) {
        var tag = state.filters[g];
        if (tag && (it.tags || []).indexOf(tag) === -1) return false;
      }
    }
    var q = state.q.trim().toLowerCase();
    if (q) {
      var hay = [it.title, it.reason, it.meta, it.price, it.place, (it.tags || []).join(' '), it.region]
        .join(' ').toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  }

  function cardHTML(it) {
    var b = badgeFor(it);
    var badge = b.text ? '<span class="badge ' + b.cls + '">' + esc(b.text) + '</span>' : '';
    var thumbInner;
    if (it.img) {
      thumbInner = '<img src="' + esc(it.img) + '" alt="' + esc(it.alt || it.title) + '" loading="lazy" width="800" height="600">';
    } else {
      thumbInner = '<div class="ph"><span class="ico" aria-hidden="true">' + esc(it.icon || '·') + '</span>' +
        (it.iconLabel ? '<span class="lbl">' + esc(it.iconLabel) + '</span>' : '') + '</div>';
    }
    var isSaved = saved.has(it.id);
    var n = likes[it.id] || 0;
    var rel = isCoupang(it.url) ? 'sponsored noopener noreferrer' : 'noopener noreferrer';

    return '<article class="card" data-id="' + esc(it.id) + '">' +
      '<div class="thumb' + (it.imgFit === 'contain' ? ' fit-contain' : '') + '">' + badge + thumbInner + '</div>' +
      '<div class="card-body">' +
        '<h3>' + esc(it.title) + '</h3>' +
        '<p class="reason">' + esc(it.reason) + '</p>' +
        '<div class="facts">' +
          (it.price ? '<span class="price">' + esc(it.price) + '</span>' : '') +
          (it.meta ? '<span class="meta">' + esc(it.meta) + '</span>' : '') +
        '</div>' +
        ((it.tags && it.tags.length) ? '<div class="tags">' + it.tags.map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('') + '</div>' : '') +
        (it.credit ? '<p class="credit">' + esc(it.credit) + '</p>' : '') +
      '</div>' +
      '<div class="card-foot">' +
        '<a class="go" href="' + esc(it.url) + '" target="_blank" rel="' + rel + '"' +
          (isCoupang(it.url) ? ' data-ad="coupang-partners"' : '') + '>' + esc(it.cta || '자세히 보기') +
          ' <span class="arr" aria-hidden="true">↗</span></a>' +
        '<button class="save" type="button" data-save="' + esc(it.id) + '" aria-pressed="' + isSaved + '"' +
          ' aria-label="' + esc(it.title) + (isSaved ? ' 저장 해제' : ' 저장') + '">' +
          '<span class="heart" aria-hidden="true">' + (isSaved ? '♥' : '♡') + '</span>' +
          (n > 0 ? '<span class="num">' + n + '</span>' : '') +
        '</button>' +
      '</div>' +
    '</article>';
  }

  function render() {
    var list = itemsOf(state.tab).filter(matches);
    grid.innerHTML = list.length
      ? list.map(cardHTML).join('')
      : '<div class="empty"><b>조건에 맞는 픽이 없습니다</b>필터를 풀거나 다른 태그를 골라 보세요</div>';

    var total = itemsOf(state.tab).length;
    $('resultCount').textContent = list.length + '개 픽 · 전체 ' + total + '개 중';
    var filtered = Object.keys(state.filters).length > 0 || state.q.trim() !== '';
    $('resetBtn').hidden = !filtered;
  }

  /* ── 저장 ─────────────────────────────────── */
  function toggleSave(id) {
    if (saved.has(id)) {
      saved.delete(id);
    } else {
      saved.add(id);
      likes[id] = (likes[id] || 0) + 1;
    }
    persist();
    render();
    renderSavedUI();
  }

  function renderSavedUI() {
    var n = saved.size;
    $('mastCount').textContent = n;
    $('floatCount').textContent = n;
    $('drawerSub').textContent = n ? n + '개를 모았습니다' : '하트를 누른 픽만 모아 봅니다';
    if (drawer.classList.contains('on')) renderDrawer();
  }

  function renderDrawer() {
    var body = $('drawerBody');
    var list = DATA.items.filter(function (it) { return saved.has(it.id); });
    if (!list.length) {
      body.innerHTML = '<p class="drawer-empty">아직 저장한 픽이 없습니다<br>카드 아래 하트를 누르면 여기에 모입니다</p>';
      return;
    }
    body.innerHTML = list.map(function (it) {
      var thumb = it.img
        ? '<div class="mt"><img src="' + esc(it.img) + '" alt="" loading="lazy"></div>'
        : '<div class="mt"><span class="ico" aria-hidden="true">' + esc(it.icon || '·') + '</span></div>';
      return '<div class="mini">' + thumb +
        '<div class="info"><a href="' + esc(it.url) + '" target="_blank" rel="noopener noreferrer">' + esc(it.title) + '</a>' +
        '<p>' + esc(it.price || '') + (it.price && it.meta ? ' · ' : '') + esc(it.meta || '') + '</p></div>' +
        '<button class="del" type="button" data-remove="' + esc(it.id) + '">빼기</button></div>';
    }).join('');
  }

  function openDrawer() {
    renderDrawer();
    overlay.hidden = false;
    requestAnimationFrame(function () { overlay.classList.add('on'); drawer.classList.add('on'); });
    drawer.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    $('drawerClose').focus();
  }
  function closeDrawer() {
    overlay.classList.remove('on');
    drawer.classList.remove('on');
    drawer.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    setTimeout(function () { overlay.hidden = true; }, 220);
  }

  /* ── 푸터 ─────────────────────────────────── */
  function renderFooter() {
    $('footGrid').innerHTML = DATA.footer.groups.map(function (g) {
      return '<div><h3>' + esc(g.title) + '</h3><ul>' + g.links.map(function (l) {
        return '<li><a href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">' + esc(l.label) + '</a></li>';
      }).join('') + '</ul></div>';
    }).join('');
    $('footNotes').innerHTML = DATA.footer.notes.map(function (n) { return '<p>' + esc(n) + '</p>'; }).join('') +
      '<p>© 네모와 동글이 · ' + esc(DATA.notice || '') + '</p>';
  }

  /* ── 연결 ─────────────────────────────────── */
  function wire() {
    grid.addEventListener('click', function (e) {
      var b = e.target.closest('[data-save]');
      if (b) toggleSave(b.getAttribute('data-save'));
    });
    $('drawerBody').addEventListener('click', function (e) {
      var b = e.target.closest('[data-remove]');
      if (b) { toggleSave(b.getAttribute('data-remove')); renderDrawer(); }
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-open-drawer]'), function (el) {
      el.addEventListener('click', openDrawer);
    });
    $('drawerClose').addEventListener('click', closeDrawer);
    overlay.addEventListener('click', closeDrawer);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && drawer.classList.contains('on')) closeDrawer();
    });
    var s = $('search');
    var timer = null;
    s.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { state.q = s.value; render(); }, 120);
    });
    $('resetBtn').addEventListener('click', function () {
      state.filters = {}; state.q = ''; s.value = '';
      renderFilters(); render();
    });
  }

  fetch('data.json', { cache: 'no-cache' })
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (data) {
      DATA = data;
      state.tab = DATA.tabs[0].id;
      renderHead();
      renderTabs();
      renderFilters();
      render();
      renderFooter();
      renderSavedUI();
      $('sectTitle').textContent = DATA.tabs[0].label;
      $('sectDesc').textContent = DATA.tabs[0].desc || '';
      $('notice').hidden = !itemsOf(DATA.tabs[0].id).some(function (it) { return isCoupang(it.url); });
      $('adbox').hidden = !AD_TABS[DATA.tabs[0].id];
      wire();
    })
    .catch(function (err) {
      grid.innerHTML = '<div class="empty"><b>픽을 불러오지 못했습니다</b>잠시 후 새로고침해 주세요 (' + esc(err.message) + ')</div>';
    });
})();
