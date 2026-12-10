/* 발자취 지도 — EXIF만 브라우저에서 읽는다. 사진은 전송하지 않는다. */
(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };
  var fmt = function (n) { return Math.round(n).toLocaleString('ko-KR'); };

  /* ---------- 한국 주요 도시 (사진 위치 → 동네 이름) ---------- */
  var CITIES = [
    ['서울', 37.5665, 126.9780], ['부산', 35.1796, 129.0756], ['대구', 35.8714, 128.6014],
    ['인천', 37.4563, 126.7052], ['광주', 35.1595, 126.8526], ['대전', 36.3504, 127.3845],
    ['울산', 35.5384, 129.3114], ['세종', 36.4800, 127.2890], ['수원', 37.2636, 127.0286],
    ['성남', 37.4200, 127.1265], ['고양', 37.6584, 126.8320], ['용인', 37.2411, 127.1776],
    ['부천', 37.5034, 126.7660], ['안산', 37.3219, 126.8309], ['안양', 37.3943, 126.9568],
    ['남양주', 37.6360, 127.2165], ['화성', 37.1995, 126.8312], ['평택', 36.9921, 127.1129],
    ['의정부', 37.7381, 127.0338], ['파주', 37.7599, 126.7802], ['춘천', 37.8813, 127.7300],
    ['원주', 37.3422, 127.9202], ['강릉', 37.7519, 128.8761], ['속초', 38.2070, 128.5918],
    ['청주', 36.6424, 127.4890], ['충주', 36.9910, 127.9259], ['천안', 36.8151, 127.1139],
    ['아산', 36.7898, 127.0019], ['공주', 36.4465, 127.1190], ['전주', 35.8242, 127.1480],
    ['익산', 35.9483, 126.9576], ['군산', 35.9676, 126.7368], ['목포', 34.8118, 126.3922],
    ['여수', 34.7604, 127.6622], ['순천', 34.9506, 127.4872], ['광양', 34.9407, 127.6959],
    ['나주', 35.0160, 126.7108], ['포항', 36.0190, 129.3435], ['경주', 35.8562, 129.2247],
    ['구미', 36.1195, 128.3446], ['안동', 36.5684, 128.7294], ['창원', 35.2280, 128.6811],
    ['김해', 35.2342, 128.8890], ['진주', 35.1800, 128.1076], ['거제', 34.8806, 128.6211],
    ['통영', 34.8544, 128.4331], ['양산', 35.3350, 129.0373], ['제주', 33.4996, 126.5312],
    ['서귀포', 33.2541, 126.5601], ['담양', 35.3211, 126.9882], ['보성', 34.7714, 127.0800],
    ['해남', 34.5736, 126.5990], ['완도', 34.3110, 126.7550], ['태안', 36.7456, 126.2980],
    ['양양', 38.0755, 128.6190], ['단양', 36.9845, 128.3650]
  ];

  function hav(a, b) {
    var R = 6371, r = Math.PI / 180;
    var dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
    var s = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  function nearestCity(lat, lng) {
    var best = null, bestD = 1e9;
    for (var i = 0; i < CITIES.length; i++) {
      var d = hav([lat, lng], [CITIES[i][1], CITIES[i][2]]);
      if (d < bestD) { bestD = d; best = CITIES[i][0]; }
    }
    return bestD <= 45 ? best : null;
  }

  function hourColor(h) {
    if (h == null) return '#8b95a1';
    if (h >= 6 && h < 18) return '#3182f6';
    if (h >= 18 && h < 22) return '#f59f00';
    return '#7048e8';
  }
  function fmtDate(dt) {
    return dt.getFullYear() + '.' + pad(dt.getMonth() + 1) + '.' + pad(dt.getDate()) + ' ' + pad(dt.getHours()) + ':' + pad(dt.getMinutes());
  }
  function fmtDay(dt) {
    return dt.getFullYear() + '년 ' + (dt.getMonth() + 1) + '월 ' + dt.getDate() + '일';
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  /* ---------- 상태 ---------- */
  var state = { photos: [], noGps: 0, fail: 0, total: 0, unlocked: false, map: null, layer: null, blobs: [] };
  var toastEl = $('#toast'), toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('on'); }, 2800);
  }

  /* ---------- 사진 읽기 ---------- */
  function pickDate(ex, file) {
    var t = ex && (ex.DateTimeOriginal || ex.CreateDate || ex.ModifyDate || ex.DateTimeDigitized);
    if (t instanceof Date && !isNaN(t.getTime())) return t;
    if (typeof t === 'string') { var d = new Date(t); if (!isNaN(d.getTime())) return d; }
    return new Date(file.lastModified || Date.now());
  }

  // exifr 결과는 옵션에 따라 평평한 객체이거나 {ifd0, exif, gps}로 나뉘어 온다.
  function flatten(ex) {
    if (!ex || typeof ex !== 'object') return {};
    if (ex.ifd0 || ex.exif || ex.gps) {
      return Object.assign({}, ex.ifd0 || {}, ex.exif || {}, ex.gps || {});
    }
    return ex;
  }
  function dmsToDeg(v) {
    if (typeof v === 'number') return v;
    if (Array.isArray(v) && v.length === 3) return (+v[0]) + (+v[1]) / 60 + (+v[2]) / 3600;
    return NaN;
  }
  function readGps(flat) {
    var lat = flat.latitude, lng = flat.longitude;
    if (!isFinite(lat)) {
      lat = dmsToDeg(flat.GPSLatitude);
      if (String(flat.GPSLatitudeRef || 'N').toUpperCase() === 'S') lat = -lat;
    }
    if (!isFinite(lng)) {
      lng = dmsToDeg(flat.GPSLongitude);
      if (String(flat.GPSLongitudeRef || 'E').toUpperCase() === 'W') lng = -lng;
    }
    return [lat, lng];
  }

  function makeThumb(place, color) {
    var label = String(place || '사진').replace(/^(광주|서울|부산|제주|여수|순천|대전|서귀포)\s+/, '');
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="140" height="140">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="' + color + '"/><stop offset="1" stop-color="#1d2b45"/></linearGradient></defs>' +
      '<rect width="140" height="140" fill="url(#g)"/>' +
      '<circle cx="70" cy="58" r="16" fill="rgba(255,255,255,.35)"/>' +
      '<text x="70" y="104" font-size="13" font-family="sans-serif" fill="rgba(255,255,255,.92)" text-anchor="middle">' +
      label.slice(0, 8) + '</text></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function showProg(done, total) {
    var el = $('#prog');
    el.classList.remove('hidden');
    $('#progBar').style.width = total ? Math.round(done / total * 100) + '%' : '0%';
    $('#progNum').textContent = done + ' / ' + total;
    $('#progText').textContent = done < total ? '사진에서 위치·촬영시각 읽는 중…' : '정리하는 중…';
  }

  function parseFiles(files) {
    var list = Array.prototype.filter.call(files, function (f) {
      return /^image\//i.test(f.type || '') || /\.(jpe?g|heic|heif|png|webp|tiff?)$/i.test(f.name);
    });
    if (!list.length) { toast('사진 파일이 없어요.'); return Promise.resolve(); }
    if (list.length > 600) { list = list.slice(0, 600); toast('한 번에 600장까지 읽어요. 앞의 600장만 볼게요.'); }

    state.total = list.length;
    if (/[?&]debug=1/.test(location.search)) window.__dbg = { files: list, last: null };
    showProg(0, list.length);

    var photos = [], noGps = 0, fail = 0;
    var chain = Promise.resolve();

    list.forEach(function (f, i) {
      chain = chain.then(function () {
        var opts = { gps: true, exif: true, ifd0: true, interop: true, mergeOutput: true, xmp: false, icc: false, iptc: false, jfif: false, ihdr: false };
        return exifr.parse(f, opts).then(function (raw) {
          var ex = flatten(raw);
          if (window.__dbg) window.__dbg.last = { raw: raw, flat: ex, name: f.name, type: f.type, size: f.size };
          var ll = readGps(ex);
          var lat = ll[0], lng = ll[1];
          var dt = pickDate(ex, f);
          if (isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
            var city = nearestCity(lat, lng);
            photos.push({
              lat: +lat, lng: +lng, dt: dt, hour: dt.getHours(),
              city: city || '그 외 지역',
              place: city || ('위도 ' + lat.toFixed(2) + ', 경도 ' + lng.toFixed(2)),
              file: f
            });
          } else {
            noGps++;
          }
        }).catch(function (err) {
          fail++;
          window.__errors.push('exif: ' + (f && f.name) + ' ' + String((err && err.message) || err));
        });
      }).then(function () {
        if (i % 3 === 0 || i === list.length - 1) {
          showProg(i + 1, list.length);
          return new Promise(function (r) { setTimeout(r, 0); });
        }
      });
    });

    return chain.then(function () {
      $('#prog').classList.add('hidden');
      if (!photos.length) {
        toast('위치정보(GPS)가 있는 사진을 못 찾았어요. 아이폰은 ‘정확한 위치’ 설정을 확인해 주세요.');
        return;
      }
      photos.sort(function (a, b) { return a.dt - b.dt; });
      state.photos = photos;
      state.noGps = noGps;
      state.fail = fail;
      state.label = '내 사진 ' + list.length + '장';
      renderFree();
      toast('브라우저 안에서 ' + list.length + '장 확인 · 지도에 ' + photos.length + '장');
    });
  }

  /* ---------- 요약 ---------- */
  function summary() {
    var ps = state.photos;
    var first = ps[0].dt, last = ps[ps.length - 1].dt;
    var far = { d: 0, a: null, b: null };
    for (var i = 0; i < ps.length; i++) {
      for (var j = i + 1; j < ps.length; j++) {
        var d = hav([ps[i].lat, ps[i].lng], [ps[j].lat, ps[j].lng]);
        if (d > far.d) far = { d: d, a: ps[i], b: ps[j] };
      }
    }
    var cityCount = {}, hourCount = {}, monthCount = new Array(12).fill(0);
    ps.forEach(function (p) {
      cityCount[p.city] = (cityCount[p.city] || 0) + 1;
      hourCount[p.hour] = (hourCount[p.hour] || 0) + 1;
      monthCount[p.dt.getMonth()] += 1;
    });
    var topCity = Object.keys(cityCount).sort(function (a, b) { return cityCount[b] - cityCount[a]; })[0];
    var peakH = Object.keys(hourCount).sort(function (a, b) { return hourCount[b] - hourCount[a]; })[0];
    var dawn = ps.filter(function (p) { return p.hour >= 0 && p.hour <= 5; }).length;
    return {
      first: first, last: last, far: far, cityCount: cityCount,
      placeCount: Object.keys(cityCount).length,
      topCity: topCity, topCityN: cityCount[topCity],
      peakH: +peakH, peakHN: hourCount[peakH],
      dawn: dawn, dawnPct: Math.round(dawn / ps.length * 100),
      hourCount: hourCount, monthCount: monthCount, years: first.getFullYear()
    };
  }

  function renderFree() {
    var s = summary();
    state.sum = s;
    $('#freeAmount').innerHTML = state.photos.length + '<small>장</small>';
    var farTxt = s.far.d >= 1
      ? '가장 멀리는 <b>' + fmt(s.far.d) + 'km</b> — ' + s.far.a.city + '에서 ' + s.far.b.city + '까지.'
      : '';
    $('#freeLine').innerHTML =
      '위치가 찍힌 사진 <b>' + state.photos.length + '장</b> · ' + fmtDay(s.first) + '부터 ' + fmtDay(s.last) + '까지. ' + farTxt;
    $('#chipPlaces').textContent = s.placeCount + '곳';
    $('#chipDawn').textContent = s.dawn + '컷';
    $('#chipNoGps').textContent = state.noGps + '장';
    $('#fileMeta').innerHTML =
      '🖼️ ' + state.label + ' · 위치 확인 <b>' + state.photos.length + '장</b> · 위치 없음 ' + state.noGps + '장' +
      (state.fail ? ' · 읽지 못함 ' + state.fail + '장' : '') + '<br>' +
      '위치가 빠진 사진은 카메라의 ‘정확한 위치’가 꺼져 있었거나, SNS로 받은 사본이라 EXIF가 지워진 경우예요.';
    $('#uploadCard').classList.add('hidden');
    $('#freeCard').classList.remove('hidden');
    $('#lockedCard').classList.remove('hidden');
    $('#resetRow').classList.remove('hidden');
    if (state.unlocked) renderReport();
  }

  /* ---------- 지도 ---------- */
  function initMap() {
    if (state.map) { state.map.invalidateSize(); redraw(); return; }
    if (typeof L === 'undefined') {
      $('#map').innerHTML = '<div style="padding:20px;font-size:12.5px;color:#6b7684;line-height:1.6">지도 라이브러리를 불러오지 못했어요. 새로고침하면 대부분 해결됩니다.</div>';
      return;
    }
    var map = L.map('map', { scrollWheelZoom: false, zoomControl: true, attributionControl: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
    }).addTo(map);
    state.map = map;
    window.__map = map;
    state.layer = L.layerGroup().addTo(map);

    var lats = state.photos.map(function (p) { return p.lat; });
    var lngs = state.photos.map(function (p) { return p.lng; });
    var bounds = [[Math.min.apply(null, lats), Math.min.apply(null, lngs)], [Math.max.apply(null, lats), Math.max.apply(null, lngs)]];
    var span = Math.max(bounds[1][0] - bounds[0][0], bounds[1][1] - bounds[0][1]);
    if (span < 0.05) map.setView([bounds[0][0], bounds[0][1]], 15);
    else map.fitBounds(bounds, { padding: [30, 30], maxZoom: 13 });

    var t = null;
    map.on('moveend zoomend', function () {
      clearTimeout(t);
      t = setTimeout(redraw, 120);
    });
    map.on('popupopen', function (e) {
      var el = e.popup.getElement();
      if (!el) return;
      var img = el.querySelector('img[data-idx]');
      if (!img) return;
      var p = state.photos[+img.getAttribute('data-idx')];
      if (p && p.file && !img.src) {
        var url = URL.createObjectURL(p.file);
        state.blobs.push(url);
        img.src = url;
      }
    });
    setTimeout(function () { map.invalidateSize(); redraw(); }, 80);
  }

  function project(lat, lng, z) {
    var size = 256 * Math.pow(2, z);
    var x = (lng + 180) / 360 * size;
    var sin = Math.sin(lat * Math.PI / 180);
    var y = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size;
    return { x: x, y: y };
  }

  function popupHtml(p, idx) {
    var thumb = p.file ? '<img data-idx="' + idx + '" alt="">' : '<img src="' + (p.thumb || '') + '" alt="">';
    return '<div class="pp">' + thumb +
      '<div class="d">' + fmtDate(p.dt) + '</div>' +
      '<div class="p">' + p.place + '</div></div>';
  }

  function redraw() {
    var map = state.map;
    if (!map || !state.layer) return;
    state.layer.clearLayers();
    var z = map.getZoom(), size = 62;
    var buckets = {};
    state.photos.forEach(function (p, i) {
      var pt = project(p.lat, p.lng, z);
      var key = Math.floor(pt.x / size) + ':' + Math.floor(pt.y / size);
      (buckets[key] = buckets[key] || []).push(i);
    });
    var keys = Object.keys(buckets);
    keys.forEach(function (k) {
      var idxs = buckets[k];
      if (idxs.length === 1) {
        var p = state.photos[idxs[0]];
        L.circleMarker([p.lat, p.lng], {
          radius: z >= 13 ? 8 : 6.5, color: '#ffffff', weight: 2.2,
          fillColor: hourColor(p.hour), fillOpacity: 1
        }).bindPopup(popupHtml(p, idxs[0]), { maxWidth: 230, minWidth: 190 }).addTo(state.layer);
      } else {
        var lat = 0, lng = 0;
        idxs.forEach(function (i) { lat += state.photos[i].lat; lng += state.photos[i].lng; });
        lat /= idxs.length; lng /= idxs.length;
        L.marker([lat, lng], {
          icon: L.divIcon({
            className: 'cluster', iconSize: [40, 40], iconAnchor: [20, 20],
            html: '<span>' + idxs.length + '</span>'
          })
        }).on('click', function () {
          var m = state.map;
          if (m.getZoom() >= 17) {
            m.setView([lat, lng], 17);
          } else {
            m.setView([lat, lng], Math.min(m.getZoom() + 2, 18));
          }
        }).addTo(state.layer);
      }
    });
  }

  /* ---------- 리포트 ---------- */
  function renderReport() {
    var s = state.sum || summary();
    state.sum = s;
    $('#report').classList.remove('hidden');
    initMap();
    $('#mapCount').textContent = state.photos.length + '장 · ' + s.placeCount + '곳';

    $('#peakHour').textContent = s.peakH + '시';
    $('#peakHourN').textContent = s.peakHN + '컷';
    $('#dawnN').textContent = s.dawn + '컷';
    $('#dawnPct').textContent = '전체 ' + s.dawnPct + '%';
    $('#topPlace').textContent = s.topCity;
    $('#topPlaceN').textContent = s.topCityN + '장';

    var maxH = Math.max.apply(null, [1].concat(Object.keys(s.hourCount).map(function (h) { return s.hourCount[h]; })));
    var hb = '';
    for (var h = 0; h < 24; h++) {
      var v = s.hourCount[h] || 0;
      hb += '<div class="b' + (h === s.peakH ? ' hi' : '') + '"><i style="height:' + (v ? Math.max(4, v / maxH * 100) : 2) + '%"></i></div>';
    }
    $('#hourBars').innerHTML = hb;
    $('#hourLabels').innerHTML = (function () {
      var out = '';
      for (var i = 0; i < 24; i++) out += '<span>' + ([0, 6, 12, 18].indexOf(i) >= 0 ? i : '') + '</span>';
      return out;
    })();
    $('#hourNote').innerHTML = '제일 많이 찍은 시간은 <b>' + s.peakH + '시</b>(' + s.peakHN + '컷), 새벽 0~5시에 찍은 사진은 <b>' + s.dawn + '컷</b>이에요.';

    var maxM = Math.max.apply(null, [1].concat(s.monthCount));
    var bestM = s.monthCount.indexOf(maxM);
    $('#monthBars').innerHTML = s.monthCount.map(function (v, i) {
      return '<div class="b' + (i === bestM && v ? ' hi' : '') + '"><i style="height:' + (v ? Math.max(4, v / maxM * 100) : 2) + '%"></i></div>';
    }).join('');
    $('#monthLabels').innerHTML = s.monthCount.map(function (v, i) { return '<span>' + (i + 1) + '</span>'; }).join('');
    $('#monthNote').innerHTML = s.years + '년 <b>' + (bestM + 1) + '월</b>에 ' + maxM + '장으로 제일 많이 다녔어요.';

    var recent = state.photos.slice(-6).reverse();
    $('#timeline').innerHTML = recent.map(function (p) {
      var idx = state.photos.indexOf(p);
      var src = p.file ? '' : (p.thumb || '');
      return '<div class="row"><img src="' + src + '" data-tl="' + idx + '" alt="">' +
        '<div><div class="nm">' + p.place + '</div><div class="dt">' + fmtDate(p.dt) + '</div></div></div>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('#timeline img[data-tl]'), function (img) {
      var p = state.photos[+img.getAttribute('data-tl')];
      if (p && p.file) {
        var url = URL.createObjectURL(p.file);
        state.blobs.push(url);
        img.src = url;
      }
    });
  }

  /* ---------- 공유 카드 ---------- */
  function roundRect(ctx, x0, y0, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x0 + r, y0);
    ctx.arcTo(x0 + w, y0, x0 + w, y0 + h, r);
    ctx.arcTo(x0 + w, y0 + h, x0, y0 + h, r);
    ctx.arcTo(x0, y0 + h, x0, y0, r);
    ctx.arcTo(x0, y0, x0 + w, y0, r);
    ctx.closePath();
  }

  function drawShareCard() {
    var s = state.sum || summary();
    var W = 1080, H = 1350;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var x = cv.getContext('2d');
    var g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0d1b2a');
    g.addColorStop(1, '#16355c');
    x.fillStyle = g; x.fillRect(0, 0, W, H);

    x.fillStyle = 'rgba(255,255,255,.62)';
    x.font = '700 30px Pretendard, "Malgun Gothic", sans-serif';
    x.fillText('2026 발자취 지도', 72, 120);

    x.fillStyle = '#ffffff';
    x.font = '800 78px Pretendard, "Malgun Gothic", sans-serif';
    x.fillText(state.photos.length + '장', 72, 226);
    x.font = '700 38px Pretendard, "Malgun Gothic", sans-serif';
    x.fillStyle = 'rgba(255,255,255,.82)';
    x.fillText(fmt(s.far.d) + 'km · ' + s.placeCount + '곳 · 새벽 ' + s.dawn + '컷', 72, 286);

    // 발자취 패널
    var px = 56, py = 330, pw = W - 112, ph = 600;
    x.fillStyle = 'rgba(255,255,255,.055)';
    roundRect(x, px, py, pw, ph, 26); x.fill();
    x.strokeStyle = 'rgba(255,255,255,.08)'; x.lineWidth = 1;
    for (var i = 1; i < 5; i++) {
      x.beginPath(); x.moveTo(px, py + ph * i / 5); x.lineTo(px + pw, py + ph * i / 5); x.stroke();
      x.beginPath(); x.moveTo(px + pw * i / 5, py); x.lineTo(px + pw * i / 5, py + ph); x.stroke();
    }

    var lats = state.photos.map(function (p) { return p.lat; });
    var lngs = state.photos.map(function (p) { return p.lng; });
    var minLat = Math.min.apply(null, lats), maxLat = Math.max.apply(null, lats);
    var minLng = Math.min.apply(null, lngs), maxLng = Math.max.apply(null, lngs);
    var spanLat = Math.max(maxLat - minLat, 0.02), spanLng = Math.max(maxLng - minLng, 0.02);
    var pad = 54;
    var scale = Math.min((pw - pad * 2) / spanLng, (ph - pad * 2) / spanLat);
    var cx = px + pw / 2, cy = py + ph / 2;
    var midLat = (minLat + maxLat) / 2, midLng = (minLng + maxLng) / 2;
    var toXY = function (p) {
      return [cx + (p.lng - midLng) * scale, cy - (p.lat - midLat) * scale];
    };

    // 시간 순서대로 이어진 발자취 선
    x.beginPath();
    state.photos.forEach(function (p, i) {
      var pt = toXY(p);
      if (i === 0) x.moveTo(pt[0], pt[1]); else x.lineTo(pt[0], pt[1]);
    });
    x.strokeStyle = 'rgba(140,180,255,.30)'; x.lineWidth = 2.2; x.lineJoin = 'round'; x.stroke();

    state.photos.forEach(function (p) {
      var pt = toXY(p);
      x.beginPath();
      x.arc(pt[0], pt[1], 6.4, 0, Math.PI * 2);
      x.fillStyle = hourColor(p.hour);
      x.globalAlpha = 0.92; x.fill(); x.globalAlpha = 1;
    });

    // 가장 많이 찍은 두 곳 이름표
    var byCity = {};
    state.photos.forEach(function (p) {
      var b = byCity[p.city] = byCity[p.city] || { n: 0, lat: 0, lng: 0 };
      b.n++; b.lat += p.lat; b.lng += p.lng;
    });
    Object.keys(byCity).sort(function (a, b) { return byCity[b].n - byCity[a].n; }).slice(0, 2).forEach(function (name) {
      var b = byCity[name];
      var pt = toXY({ lat: b.lat / b.n, lng: b.lng / b.n });
      x.font = '800 26px Pretendard, "Malgun Gothic", sans-serif';
      x.fillStyle = 'rgba(255,255,255,.88)';
      x.textAlign = 'center';
      x.fillText(name + ' ' + b.n, pt[0], pt[1] - 18);
      x.textAlign = 'left';
    });

    x.fillStyle = 'rgba(255,255,255,.5)';
    x.font = '600 23px Pretendard, "Malgun Gothic", sans-serif';
    x.fillText('● 낮 06–17   ● 저녁 18–21   ● 밤·새벽 22–05', 84, py + ph - 20);

    // 통계
    var rows = [
      ['가장 멀리 간 거리', fmt(s.far.d) + 'km'],
      ['가장 많이 찍은 시간', s.peakH + '시 (' + s.peakHN + '컷)'],
      ['가장 많이 찍은 곳', s.topCity + ' (' + s.topCityN + '장)'],
      ['다녀온 곳', s.placeCount + '곳']
    ];
    var y = 1004;
    rows.forEach(function (r) {
      x.fillStyle = 'rgba(255,255,255,.6)';
      x.font = '600 29px Pretendard, "Malgun Gothic", sans-serif';
      x.fillText(r[0], 72, y);
      x.fillStyle = '#ffffff';
      x.font = '800 31px Pretendard, "Malgun Gothic", sans-serif';
      x.textAlign = 'right'; x.fillText(r[1], W - 72, y); x.textAlign = 'left';
      y += 54;
    });

    x.fillStyle = 'rgba(255,255,255,.5)';
    x.font = '600 23px Pretendard, "Malgun Gothic", sans-serif';
    x.fillText('사진은 업로드하지 않고, 이 폰 안에서 EXIF만 읽었어요.', 72, 1264);
    x.font = '800 23px Pretendard, "Malgun Gothic", sans-serif';
    x.fillText('nemodong-kitchen · 발자취 지도', 72, 1302);
    return cv;
  }

  /* ---------- 이벤트 ---------- */
  var input = $('#fileInput');
  $('#pickBtn').addEventListener('click', function (e) { e.preventDefault(); input.click(); });
  $('#drop').addEventListener('click', function (e) { if (e.target !== input) input.click(); });
  input.addEventListener('change', function () {
    if (input.files && input.files.length) parseFiles(input.files);
    input.value = '';
  });
  ['dragenter', 'dragover'].forEach(function (ev) {
    $('#drop').addEventListener(ev, function (e) { e.preventDefault(); $('#drop').classList.add('over'); });
  });
  ['dragleave', 'drop'].forEach(function (ev) {
    $('#drop').addEventListener(ev, function (e) { e.preventDefault(); $('#drop').classList.remove('over'); });
  });
  $('#drop').addEventListener('drop', function (e) {
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) parseFiles(e.dataTransfer.files);
  });

  var sampleBtn = $('#sampleBtn'), sampleLabel = sampleBtn.innerHTML;
  sampleBtn.addEventListener('click', function () {
    if (!window.SAMPLE_FOOTPRINT) { toast('샘플을 불러오지 못했어요.'); return; }
    sampleBtn.disabled = true;
    sampleBtn.innerHTML = '<span class="spin"></span> 샘플 정리 중…';
    setTimeout(function () {
      var data = window.SAMPLE_FOOTPRINT;
      var palette = ['#3182f6', '#5c7cfa', '#f59f00', '#7048e8', '#12b886', '#e8590c'];
      var photos = data.photos.map(function (p, i) {
        var dt = new Date(p.ts);
        return {
          lat: p.lat, lng: p.lng, dt: dt, hour: p.hour, place: p.place,
          city: (nearestCity(p.lat, p.lng) || p.place.split(' ')[0]),
          thumb: makeThumb(p.place, palette[i % palette.length])
        };
      });
      state.photos = photos;
      state.noGps = data.noGps.length;
      state.fail = 0;
      state.total = photos.length + data.noGps.length;
      state.label = '샘플 사진 ' + state.total + '장 (여행 다닌 1년)';
      sampleBtn.disabled = false;
      sampleBtn.innerHTML = sampleLabel;
      renderFree();
      toast('샘플 ' + photos.length + '장 · 지도는 잠금 해제 후에 열려요');
    }, 500);
  });

  var unlockBtn = $('#unlockBtn');
  unlockBtn.addEventListener('click', function () {
    unlockBtn.disabled = true;
    unlockBtn.innerHTML = '<span class="spin"></span> 광고 확인 중…';
    setTimeout(function () {
      state.unlocked = true;
      unlockBtn.disabled = false;
      unlockBtn.innerHTML = '잠금 해제 완료 · 지도 열림';
      $('#lockedCard').classList.add('hidden');
      renderReport();
      toast('보상형 광고 시청 완료(데모) — 지도 열림!');
      $('#report').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 460);
  });

  $('#saveBtn').addEventListener('click', function () {
    try {
      var cv = drawShareCard();
      var url = cv.toDataURL('image/png');
      $('#preview').style.display = 'block';
      $('#previewImg').src = url;
      var a = document.createElement('a');
      a.href = url; a.download = '2026-발자취-지도.png';
      document.body.appendChild(a); a.click(); a.remove();
      toast('요약 카드 PNG 저장 완료');
    } catch (e) {
      window.__errors.push('card: ' + e);
      toast('이미지를 만들지 못했어요: ' + e.message);
    }
  });

  $('#resetBtn').addEventListener('click', function () {
    state.blobs.forEach(function (u) { URL.revokeObjectURL(u); });
    if (state.map) { try { state.map.remove(); } catch (e) { } }
    state = { photos: [], noGps: 0, fail: 0, total: 0, unlocked: false, map: null, layer: null, blobs: [] };
    $('#freeCard').classList.add('hidden');
    $('#lockedCard').classList.add('hidden');
    $('#report').classList.add('hidden');
    $('#uploadCard').classList.remove('hidden');
    $('#resetRow').classList.add('hidden');
    $('#preview').style.display = 'none';
    $('#prog').classList.add('hidden');
    unlockBtn.disabled = false;
    unlockBtn.innerHTML = '보상형 광고 보고 지도 전체 열기 <span class="demo-tag">데모</span>';
    var mapEl = document.getElementById('map');
    mapEl.innerHTML = '';
    mapEl.removeAttribute('_leaflet_id');
    mapEl.className = '';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
})();
