/* 사진에서 위치(GPS)·촬영시각만 읽는다. 외부 라이브러리 없이 브라우저에서만 동작.
   지원: JPEG(APP1 Exif), HEIC/HEIF·AVIF(meta/iloc), PNG(eXIf), WebP(EXIF), TIFF */
(function (global) {
  'use strict';

  function str(dv, off, len) {
    var s = '';
    for (var i = 0; i < len; i++) {
      if (off + i >= dv.byteLength) break;
      s += String.fromCharCode(dv.getUint8(off + i));
    }
    return s;
  }

  function looksLikeTiff(dv, p) {
    if (p < 0 || p + 4 > dv.byteLength) return false;
    var a = dv.getUint16(p, false), b = dv.getUint16(p + 2, false);
    return (a === 0x4949 && b === 0x2A00) || (a === 0x4D4D && b === 0x002A);
  }

  function toDeg(v) {
    if (typeof v === 'number' && isFinite(v)) return v;
    if (Array.isArray(v) && v.length === 3) {
      return (+v[0] || 0) + (+v[1] || 0) / 60 + (+v[2] || 0) / 3600;
    }
    return null;
  }

  function parseExifDate(s) {
    if (!s || typeof s !== 'string') return null;
    var m = s.match(/(\d{4})[:\-\/](\d{2})[:\-\/](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
    if (!m) return null;
    var d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
    return isNaN(d.getTime()) ? null : d;
  }

  /* ---------- TIFF(EXIF) 본체 ---------- */
  function parseTiff(dv, start) {
    if (!looksLikeTiff(dv, start)) return null;
    var le = dv.getUint16(start, false) === 0x4949;
    var g16 = function (o) { return dv.getUint16(o, le); };
    var g32 = function (o) { return dv.getUint32(o, le); };
    var limit = dv.byteLength;
    if (g16(start + 2) !== 42) return null;
    var ifd0Off = start + g32(start + 4);
    if (ifd0Off <= start || ifd0Off + 2 > limit) return null;

    function unit(type) {
      switch (type) {
        case 1: case 2: case 7: return 1;
        case 3: case 8: return 2;
        case 4: case 9: case 11: return 4;
        case 5: case 10: case 12: return 8;
        default: return 0;
      }
    }

    function readVal(type, count, entry) {
      var u = unit(type);
      if (!u || count <= 0 || count > 10000) return null;
      var size = u * count;
      var base = size <= 4 ? entry + 8 : start + g32(entry + 8);
      if (base < 0 || base + size > limit) return null;
      if (type === 2) {
        var s = '';
        for (var i = 0; i < count; i++) {
          var c = dv.getUint8(base + i);
          if (c === 0) break;
          s += String.fromCharCode(c);
        }
        return s.trim() || null;
      }
      if (type === 3) {
        if (count === 1) return g16(base);
        var a16 = [];
        for (var j = 0; j < count; j++) a16.push(g16(base + j * 2));
        return a16;
      }
      if (type === 4) {
        if (count === 1) return g32(base);
        var a32 = [];
        for (var k = 0; k < count; k++) a32.push(g32(base + k * 4));
        return a32;
      }
      if (type === 5 || type === 10) {
        var out = [];
        for (var n = 0; n < count; n++) {
          var num = g32(base + n * 8);
          var den = g32(base + n * 8 + 4);
          if (!den) { out.push(0); continue; }
          var val = num / den;
          if (type === 10 && num > 0x7FFFFFFF) val = (num - 0x100000000) / den;
          out.push(val);
        }
        return count === 1 ? out[0] : out;
      }
      if (type === 1 || type === 7) {
        return count === 1 ? dv.getUint8(base) : null;
      }
      return null;
    }

    function readIFD(off) {
      if (off <= 0 || off + 2 > limit) return null;
      var n = g16(off);
      if (n > 2000) return null;
      var tags = {};
      for (var i = 0; i < n; i++) {
        var e = off + 2 + i * 12;
        if (e + 12 > limit) break;
        var tag = g16(e), type = g16(e + 2), count = g32(e + 4);
        var v = readVal(type, count, e);
        if (v !== null) tags[tag] = v;
      }
      return tags;
    }

    var ifd0 = readIFD(ifd0Off);
    if (!ifd0) return null;
    var exifIfd = ifd0[0x8769] ? readIFD(start + ifd0[0x8769]) : null;
    var gpsIfd = ifd0[0x8825] ? readIFD(start + ifd0[0x8825]) : null;

    var dtStr = (exifIfd && (exifIfd[0x9003] || exifIfd[0x9004])) || ifd0[0x0132] || null;
    var lat = null, lng = null;
    if (gpsIfd) {
      lat = toDeg(gpsIfd[2]);
      lng = toDeg(gpsIfd[4]);
      var latRef = String(gpsIfd[1] || 'N').toUpperCase().charAt(0);
      var lngRef = String(gpsIfd[3] || 'E').toUpperCase().charAt(0);
      if (lat != null && latRef === 'S') lat = -lat;
      if (lng != null && lngRef === 'W') lng = -lng;
    }
    return {
      lat: (lat != null && Math.abs(lat) <= 90) ? lat : null,
      lng: (lng != null && Math.abs(lng) <= 180) ? lng : null,
      date: parseExifDate(dtStr),
      make: ifd0[0x010F] || null
    };
  }

  /* ---------- JPEG ---------- */
  function jpegExifStart(dv) {
    var off = 2, len = dv.byteLength;
    while (off + 4 <= len) {
      if (dv.getUint8(off) !== 0xFF) { off++; continue; }
      var m = dv.getUint8(off + 1);
      if (m === 0xFF) { off++; continue; }
      if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { off += 2; continue; }
      if (m === 0xD9 || m === 0xDA) break;
      var size = dv.getUint16(off + 2, false);
      if (size < 2) break;
      if (m === 0xE1 && str(dv, off + 4, 4) === 'Exif') {
        if (looksLikeTiff(dv, off + 10)) return off + 10;
        if (looksLikeTiff(dv, off + 4)) return off + 4;
      }
      off += 2 + size;
    }
    return -1;
  }

  /* ---------- ISO-BMFF (HEIC / HEIF / AVIF) ---------- */
  function boxes(dv, start, end) {
    var list = [], off = start;
    while (off + 8 <= end) {
      var size = dv.getUint32(off, false);
      var type = str(dv, off + 4, 4);
      var hdr = 8;
      if (size === 1 && off + 16 <= end) {
        size = dv.getUint32(off + 8, false) * 4294967296 + dv.getUint32(off + 12, false);
        hdr = 16;
      } else if (size === 0) {
        size = end - off;
      }
      if (size < 8 || off + size > end) break;
      list.push({ type: type, start: off + hdr, end: off + size });
      off += size;
    }
    return list;
  }

  function readHeif(dv) {
    var top = boxes(dv, 0, dv.byteLength);
    var meta = null;
    for (var i = 0; i < top.length; i++) if (top[i].type === 'meta') meta = top[i];
    if (!meta) return null;
    var kids = boxes(dv, meta.start + 4, meta.end);
    var iinf = null, iloc = null, idat = null;
    for (var k = 0; k < kids.length; k++) {
      if (kids[k].type === 'iinf') iinf = kids[k];
      else if (kids[k].type === 'iloc') iloc = kids[k];
      else if (kids[k].type === 'idat') idat = kids[k];
    }
    if (!iinf || !iloc) return null;

    var exifId = null;
    var iv = dv.getUint8(iinf.start);
    var scan = iinf.start + 4 + (iv === 0 ? 2 : 4);
    boxes(dv, scan, iinf.end).forEach(function (b) {
      if (b.type !== 'infe') return;
      var v = dv.getUint8(b.start);
      var q = b.start + 4;
      if (v >= 3) { q += 4; } else { q += 2; }
      if (v >= 2) {
        q += 2;
        var t = str(dv, q, 4);
        if ((t === 'Exif' || t === 'exif') && exifId == null) {
          exifId = v >= 3 ? dv.getUint32(b.start + 4, false) : dv.getUint16(b.start + 4, false);
        }
      }
    });
    if (exifId == null) return null;

    var lv = dv.getUint8(iloc.start);
    var r = iloc.start + 4;
    var offSize = dv.getUint8(r) >> 4, lenSize = dv.getUint8(r) & 15;
    var baseSize = dv.getUint8(r + 1) >> 4;
    r += 2;
    var count = lv < 2 ? dv.getUint16(r, false) : dv.getUint32(r, false);
    r += lv < 2 ? 2 : 4;

    function readN(n) {
      var val = 0;
      for (var i2 = 0; i2 < n; i2++) { val = val * 256 + dv.getUint8(r + i2); }
      r += n;
      return val;
    }

    for (var j = 0; j < count; j++) {
      if (r + 2 > iloc.end) break;
      var id = lv < 2 ? dv.getUint16(r, false) : dv.getUint32(r, false);
      r += lv < 2 ? 2 : 4;
      var method = 0;
      if (lv === 1 || lv === 2) { method = dv.getUint16(r, false) & 15; r += 2; }
      r += 2;
      var baseOff = readN(baseSize);
      var extents = dv.getUint16(r, false);
      r += 2;
      var first = null;
      for (var e = 0; e < extents; e++) {
        var eOff = readN(offSize), eLen = readN(lenSize);
        if (e === 0) first = { off: baseOff + eOff, len: eLen, method: method };
      }
      if (id === exifId && first) {
        var p0 = first.method === 1 && idat ? idat.start + first.off : first.off;
        var stop = Math.min(p0 + 128, p0 + (first.len || 128));
        for (var s = p0; s < stop; s++) {
          if (looksLikeTiff(dv, s)) return parseTiff(dv, s);
        }
        return null;
      }
    }
    return null;
  }

  /* ---------- 공개 ---------- */
  function read(file) {
    return file.arrayBuffer().then(function (buf) {
      var dv = new DataView(buf);
      if (dv.byteLength < 12) return null;
      var sig0 = dv.getUint8(0), sig1 = dv.getUint8(1);

      if (sig0 === 0xFF && sig1 === 0xD8) {
        var t = jpegExifStart(dv);
        return t >= 0 ? parseTiff(dv, t) : null;
      }
      if (str(dv, 4, 4) === 'ftyp') return readHeif(dv);
      if (sig0 === 0x89 && str(dv, 1, 3) === 'PNG') {
        var off = 8;
        while (off + 8 <= dv.byteLength) {
          var len = dv.getUint32(off, false);
          var type = str(dv, off + 4, 4);
          if (type === 'eXIf') return parseTiff(dv, off + 8);
          if (type === 'IEND' || len > dv.byteLength) break;
          off += 12 + len;
        }
        return null;
      }
      if (str(dv, 0, 4) === 'RIFF' && str(dv, 8, 4) === 'WEBP') {
        var o = 12;
        while (o + 8 <= dv.byteLength) {
          var four = str(dv, o, 4);
          var sz = dv.getUint32(o + 4, true);
          if (four === 'EXIF') {
            var p = o + 8;
            if (!looksLikeTiff(dv, p)) {
              for (var q = p; q < Math.min(p + 16, dv.byteLength - 4); q++) if (looksLikeTiff(dv, q)) return parseTiff(dv, q);
              return null;
            }
            return parseTiff(dv, p);
          }
          o += 8 + sz + (sz % 2);
        }
        return null;
      }
      if (looksLikeTiff(dv, 0)) return parseTiff(dv, 0);
      return null;
    });
  }

  global.PhotoExif = { read: read };
})(window);
