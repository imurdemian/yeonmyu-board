/* =========================================================================
   연뮤 정산판 v2 — 좌석 정산표 PNG (53차 · 포스터 톤 + 스마트 2단/상하 배치 · 콤팩트 배우 카드
   · 상·하 배치에서 배우가 적은 배역 2개를 배역 구분선과 함께 한 줄에 나란히)
   -------------------------------------------------------------------------
   · 배경: 작품 공식 포스터를 은은하게(블러·그라데이션) 깔고, 포스터에서 뽑은
     주조색으로 STAGE 바·구분선·강조 숫자·좌석 색조를 맞춘다.
     (포스터 픽셀을 못 읽으면 안전한 기본 톤으로 돌아간다)
   · 배치: 좌석배치도가 가로로 넓거나 배우가 많으면 **상·하**(위: 작품정보+좌석도 /
     아래: 배우 카드 5열), 세로로 긴 극장이면 **좌·우**(좌: 정보+좌석도 / 우: 배우 카드)를
     자동으로 고른다. 한쪽이 텅 비거나 세로로 과하게 길어지지 않게.
   · 절대 넣지 않는 것: 예매번호 · 예매자 · 연락처 · 금액 · 내역서 사진 · 후기
   ========================================================================= */

import { rowText, curvedSeats, gridSeats } from './seatmap.js';

const W = 820;
const SCALE = 2;
const PAD = 36;
const CARD_GAP = 8;
const ROLE_HEAD_H = 24;
const ROLE_HEAD_PAD = 2;
const BLOCK_GAP = 16;
/* 112차 — 캐스트 사진 비율은 줄이고 관람 횟수·좌석도 비율은 크게 키웠다 */
const SUMMARY_H = 124;
const SIDE_SPLIT = 0.58;   // 좌·우 배치: 왼쪽(정보+좌석도) 가로 비율
const STACK_SPLIT = 0.42;  // 상·하 배치: 위 줄에서 왼쪽(정보) 가로 비율(나머지는 좌석도)
/* 53차 — 한 줄에 나란히 놓는 소규모 배역 짝 */
const PAIR_GAP = 20;        // 두 배역 사이(가운데 세로 구분선) 여백
/* 117차 — 배우 4명 이하 배역끼리 짝짓는다(예전 2명 이하 → 4명 이하).
   한 줄에 2배역까지, 폭이 모자라면(좌·우 배치) 예전처럼 단독 줄로 남긴다. */
const SMALL_ROLE_MAX = 4;   // 이 인원 이하인 배역끼리만 짝짓는다(5명 이상은 단독 줄)
/* 53차 — 배우 사진 얼굴 중심 크롭 */
const FACE_TARGET_H = 0.6;  // 카드 높이 대비 얼굴(얼굴 박스) 높이 목표
const FACE_FY = 0.42;       // 얼굴 중심을 두는 카드 세로 위치
const FACE_FX = 0.52;       // 얼굴 중심을 두는 카드 가로 위치(왼쪽 이름 띠 피함)
const FACE_MAX_ZOOM = 1.55; // 얼굴이 작은 사진 확대 상한

const BASE = {
  ink: '#1b1a16',
  sub: '#5d6159',
  muted: '#8b9089',
  line: '#d8ded6',
  accent: '#3b5bdb',
  accentInk: '#2f4bb8',
  stage: '#8ea69a',
  seat: '#dfe6de',
  /* v3 · 47차 — 포스터가 없을 때도 화면과 같은 명도 4단계(1회 밝음 → 4회+ 진함) */
  visit1: 'hsl(220, 55%, 84%)',
  visit2: 'hsl(220, 62%, 66%)',
  visit3: 'hsl(220, 62%, 46%)',
  visit4: 'hsl(220, 56%, 28%)',
  paper: '#fdfdfb',
};
/* v3 · 47차 — 관람 예정이 포함된 좌석의 금색 테두리(화면 .has-soon 과 같은 색) */
const SOON_RING = '#d9a13b';

const FONT = (weight, size) => `${weight} ${size}px "Noto Sans KR","Pretendard","Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif`;

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function fitText(ctx, text, maxW) {
  let t = String(text == null ? '' : text);
  if (ctx.measureText(t).width <= maxW) return t;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t}…`;
}

/* 제목 줄바꿈 — 낱말 사이 공백을 살리고(52차), 공백 없이 긴 낱말은 글자 단위로 끊는다 */
function wrapLines(ctx, text, maxW, maxLines = 2) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const words = [];
  for (const w of raw.split(/\s+/)) {
    if (ctx.measureText(w).width <= maxW) { words.push(w); continue; }
    let buf = '';
    for (const ch of w) {
      if (buf && ctx.measureText(buf + ch).width > maxW) { words.push(buf); buf = ch; }
      else buf += ch;
    }
    if (buf) words.push(buf);
  }
  const lines = [];
  let line = '';
  let more = false;
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxW && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines - 1 && i < words.length - 1) {
        /* 마지막 줄까지 다 썼는데 남은 낱말이 있으면 말줄임 */
        more = true;
        break;
      }
    } else line = next;
  }
  if (line && lines.length < maxLines) lines.push(line);
  const last = lines[lines.length - 1];
  if (last && ctx.measureText(last).width > maxW) lines[lines.length - 1] = fitText(ctx, last, maxW);
  if (more && last) lines[lines.length - 1] = fitText(ctx, `${lines[lines.length - 1]}…`, maxW);
  return lines;
}

const dotDate = (iso) => String(iso || '').replace(/-/g, '.');

/* ── 색 유틸 ─────────────────────────────────────────────────────── */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return [h * 360, s, l];
}
function hslCss(h, s, l, a = 1) {
  return `hsla(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%, ${a})`;
}

/* 포스터에서 주조색 뽑기 — 채도 높은 픽셀들의 평균 색조 */
export function paletteFromImage(img) {
  try {
    const c = document.createElement('canvas');
    c.width = 40; c.height = 56;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, c.width, c.height);
    const data = g.getImageData(0, 0, c.width, c.height).data;
    let best = null;
    const buckets = new Map();
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], gg = data[i + 1], bb = data[i + 2], a = data[i + 3];
      if (a < 200) continue;
      const [h, s, l] = rgbToHsl(r, gg, bb);
      if (s < 0.18 || l < 0.14 || l > 0.88) continue;
      const key = Math.round(h / 20) * 20;
      const rec = buckets.get(key) || { n: 0, s: 0, l: 0 };
      rec.n += 1; rec.s += s; rec.l += l;
      buckets.set(key, rec);
      if (!best || s * (1 - Math.abs(l - 0.5)) > best.score) best = { h, s, l, score: s * (1 - Math.abs(l - 0.5)) };
    }
    let top = null;
    for (const [key, rec] of buckets) {
      const score = rec.n * (rec.s / rec.n);
      if (!top || score > top.score) top = { key, score, s: rec.s / rec.n, l: rec.l / rec.n };
    }
    const hue = top ? top.key : (best ? best.h : 220);
    return {
      hue,
      accent: hslCss(hue, 0.56, 0.44),
      accentInk: hslCss(hue, 0.62, 0.36),
      stage: hslCss(hue, 0.28, 0.56),
      line: hslCss(hue, 0.18, 0.86),
      wash: hslCss(hue, 0.42, 0.965),
      /* v3 · 47차 — 포스터 주조색(hue)은 그대로 두고 명도만 4단계로 넓힌다
         (1회 밝음 → 4회+ 진함). visit3 만 색조가 튀던 것을 없앴다. */
      visit1: hslCss(hue, 0.55, 0.84),
      visit2: hslCss(hue, 0.62, 0.66),
      visit3: hslCss(hue, 0.62, 0.46),
      visit4: hslCss(hue, 0.56, 0.28),
    };
  } catch (_) {
    return null;
  }
}

/* ── 이미지 ──────────────────────────────────────────────────────── */
async function loadImage(src) {
  if (!src) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/* ── 얼굴 위치·크기(사진마다 한 번만 계산해 캐시) ──────────────────
   53차: 카드가 세로로 길어 정사각 프로필을 그냥 가운데 크롭하면 얼굴이
   좌우·위아래로 잘리고, 사진마다 얼굴 크기도 달라 보였다.
   `assets/actors/faces.json` 에 적어 둔 얼굴 박스(검출기로 미리 잰 값)를
   우선 쓰고, 그 목록에 없는 사진(새로 추가된 배우 등)은 픽셀에서 가볍게
   추정한다. 둘 다 실패하면 안전한 기본값(가운데·위쪽)으로 돌아간다. */
const FACE_MAP_URL = new URL('../assets/actors/faces.json', import.meta.url).href;
let faceMapPromise = null;

function loadFaceMap() {
  if (!faceMapPromise) {
    faceMapPromise = fetch(FACE_MAP_URL)
      .then((res) => (res && res.ok ? res.json() : null))
      .catch(() => null);
  }
  return faceMapPromise;
}

const photoKeyOf = (src) => String(src || '').split('?')[0].split('/').pop();

/* 사진에서 피부톤 덩어리를 찾아 얼굴 박스를 추정 — bbox 목록이 없을 때만 쓴다.
   같은 출처(same-origin)가 아니면 getImageData 가 SecurityError 를 내므로 감싼다. */
function estimateFace(img) {
  try {
    const N = 40;
    const c = document.createElement('canvas');
    c.width = N; c.height = N;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, N, N);
    const data = g.getImageData(0, 0, N, N).data;
    const mask = new Uint8Array(N * N);
    let skin = 0;
    for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
      const r = data[i], gg = data[i + 1], b = data[i + 2], a = data[i + 3];
      if (a < 180) continue;
      const y = 0.299 * r + 0.587 * gg + 0.114 * b;
      const cb = 128 - 0.168736 * r - 0.331264 * gg + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * gg - 0.081312 * b;
      if (cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173 && y >= 50) { mask[p] = 1; skin += 1; }
    }
    const frac = skin / (N * N);
    /* 피부가 거의 없거나 화면을 덮으면(따뜻한 배경·의상) 믿지 않는다 */
    if (frac < 0.04 || frac > 0.55) return null;
    /* 가장 큰 덩어리(4방향 연결) */
    const seen = new Uint8Array(N * N);
    let best = null;
    for (let p0 = 0; p0 < N * N; p0 += 1) {
      if (!mask[p0] || seen[p0]) continue;
      const stack = [p0];
      seen[p0] = 1;
      let n = 0, x0 = N, x1 = 0, y0 = N, y1 = 0;
      while (stack.length) {
        const p = stack.pop();
        const px = p % N, py = (p - px) / N;
        n += 1;
        if (px < x0) x0 = px; if (px > x1) x1 = px;
        if (py < y0) y0 = py; if (py > y1) y1 = py;
        for (const q of [p - 1, p + 1, p - N, p + N]) {
          if (q < 0 || q >= N * N || seen[q] || !mask[q]) continue;
          if (q === p - 1 && px === 0) continue;
          if (q === p + 1 && px === N - 1) continue;
          seen[q] = 1; stack.push(q);
        }
      }
      if (!best || n > best.n) best = { n, x0, x1, y0, y1 };
    }
    if (!best) return null;
    const fw = (best.x1 - best.x0 + 1) / N;
    const fh = (best.y1 - best.y0 + 1) / N;
    const ar = fh / fw;
    /* 얼굴 비슷한 비율·크기일 때만 */
    if (fw < 0.12 || fh < 0.16 || fh > 0.8 || ar < 0.8 || ar > 2.0) return null;
    return { cx: (best.x0 + best.x1 + 1) / 2 / N, cy: (best.y0 + best.y1 + 1) / 2 / N, fh };
  } catch (_) {
    return null;
  }
}

/* 사진 하나의 초점·확대 배율 — 얼굴이 작게 찍힌 사진은 확대해 얼굴 크기를 맞춘다 */
function focusFor(face) {
  const fx = face ? clamp(face.cx, 0.08, 0.92) : 0.5;
  const fy = face ? clamp(face.cy, 0.05, 0.95) : FACE_FY;
  const fh = face ? face.fh : 0.45;
  const zoom = clamp(FACE_TARGET_H / Math.max(0.12, fh), 1, FACE_MAX_ZOOM);
  return { fx, fy, fh, zoom };
}

/* ── 좌석배치도 ──────────────────────────────────────────────────── */
function seatMapGeometry(layout, width) {
  const unitsOf = (row) => row.cells.reduce((s, c) => s + (c.gap != null ? c.gap : 1), 0);
  let maxUnits = 1;
  let rows = 0;
  let floors = 0;
  let gaps = 0;
  for (const floor of layout.floors) {
    floors += 1;
    for (const row of floor.rows) {
      if (row.gapRow) { gaps += 1; continue; }
      maxUnits = Math.max(maxUnits, unitsOf(row));
      rows += 1;
    }
  }
  const avail = width - 26;
  const cell = clamp(avail / Math.max(1, maxUnits), 4.5, 12.5);
  const rowH = Math.max(6, cell * 1.34);
  const height = 20 + floors * 13 + rows * rowH + gaps * (rowH * 0.5) + 8;
  return { cell, rowH, height };
}

/* v3 · 47차 — 관람 예정이 포함된 좌석인가. seatSettleModel 이 hasSoon 을 넣고,
   없으면 kind·recs 날짜로 같은 뜻을 읽는다. */
function markHasSoon(mark) {
  if (!mark) return false;
  if (mark.hasSoon != null) return !!mark.hasSoon;
  if (Array.isArray(mark.recs) && mark.recs.length) {
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return mark.recs.some((r) => String((r && r.date) || '') >= today);
  }
  return mark.kind === 'soon';
}

/* v3 · 47차 — 관람 예정 좌석 위에 금색 테두리를 그린다(칸 안쪽으로 들어오게) */
function strokeSoonRing(ctx, x, y, w, h, r, lw) {
  const inset = Math.min(lw / 2, w / 4, h / 4);
  ctx.strokeStyle = SOON_RING;
  ctx.lineWidth = lw;
  roundRect(ctx, x + inset, y + inset, Math.max(0.5, w - inset * 2), Math.max(0.5, h - inset * 2), Math.max(0.5, r - inset));
  ctx.stroke();
}

function drawSeatMap(ctx, layout, marks, { x, y, width, pal }) {
  const { cell, rowH } = seatMapGeometry(layout, width);
  const left = x;
  const labelW = 22;
  const gridW = width - labelW - 4;
  let cy = y + 4;
  for (const floor of layout.floors) {
    ctx.fillStyle = BASE.muted;
    ctx.font = FONT(700, 10);
    ctx.textAlign = 'left';
    ctx.fillText(floor.label, left, cy + 9);
    cy += 13;
    for (const row of floor.rows) {
      if (row.gapRow) { cy += rowH * 0.5; continue; }
      const units = row.cells.reduce((s, c) => s + (c.gap != null ? c.gap : 1), 0);
      const w = units * cell;
      let cx = left + labelW + Math.max(0, (gridW - w) / 2);
      ctx.fillStyle = BASE.muted;
      ctx.font = FONT(600, 8);
      ctx.textAlign = 'right';
      ctx.fillText(rowText(row.label), left + labelW - 3, cy + cell * 0.88);
      for (const c of row.cells) {
        if (c.gap != null) { cx += c.gap * cell; continue; }
        const key = layout.key(floor.label, row.label, c);
        const mark = marks && marks.get(key);
        const n = mark ? ((mark.recs && mark.recs.length) || 1) : 0;
        ctx.fillStyle = n >= 4 ? pal.visit4 : n === 3 ? pal.visit3 : n === 2 ? pal.visit2 : n === 1 ? pal.visit1 : BASE.seat;
        const size = Math.max(2.4, cell - 1.6);
        const seatH = Math.max(2.4, cell * 0.86);
        roundRect(ctx, cx, cy, size, seatH, 1.6);
        ctx.fill();
        if (n && markHasSoon(mark)) strokeSoonRing(ctx, cx, cy, size, seatH, 1.6, clamp(cell * 0.16, 0.9, 1.8));
        cx += cell;
      }
      cy += rowH;
    }
  }
}

function curvedMapGeometry(layout, width) {
  const geo = curvedSeats(layout);
  if (!geo) return null;
  return { geo, height: Math.round(width * geo.aspect) + 18 };
}

function drawCurvedMap(ctx, layout, marks, { x, y, width, pal }) {
  const built = curvedMapGeometry(layout, width);
  if (!built) return 0;
  const { geo } = built;
  const h = built.height - 18;
  const stageW = width * 0.6;
  ctx.fillStyle = pal.stage;
  roundRect(ctx, x + (width - stageW) / 2, y, stageW, 14, 4);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = FONT(700, 8.5);
  ctx.textAlign = 'center';
  ctx.fillText('STAGE', x + width / 2, y + 10);
  ctx.textAlign = 'left';
  const top = y + 20;
  for (const seat of geo.seats) {
    const px = x + seat.x * width;
    const py = top + seat.y * h;
    const size = clamp(seat.size * width * 1.55, 3.6, 10.5);
    const mark = marks && marks.get(seat.key);
    const n = mark ? ((mark.recs && mark.recs.length) || 1) : 0;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate((seat.rot * Math.PI) / 180);
    ctx.fillStyle = n >= 4 ? pal.visit4 : n === 3 ? pal.visit3 : n === 2 ? pal.visit2 : n === 1 ? pal.visit1 : BASE.seat;
    roundRect(ctx, -size / 2, -size / 2, size, size, Math.min(2, size / 3));
    ctx.fill();
    if (n && markHasSoon(mark)) strokeSoonRing(ctx, -size / 2, -size / 2, size, size, Math.min(2, size / 3), clamp(size * 0.16, 0.8, 1.8));
    ctx.restore();
  }
  ctx.fillStyle = BASE.muted;
  ctx.font = FONT(800, 9);
  ctx.textAlign = 'center';
  for (const z of (geo.zoneLabels || [])) {
    ctx.fillText(z.zone, x + z.x * width, top + z.y * h + 3);
  }
  ctx.textAlign = 'left';
  return built.height;
}

/* v3 · 19차 — 공식 격자(직교·사선) 좌석표 PNG — 화면(app.js)과 같은 gridSeats() 좌표를 그대로 그린다 */
function gridMapGeometry(layout, width) {
  const geo = gridSeats(layout);
  if (!geo) return null;
  const scale = width / Math.max(1, geo.width);
  return { geo, scale, height: Math.round(geo.height * scale) + 14 };
}

function drawGridMap(ctx, layout, marks, { x, y, width, pal }) {
  const built = gridMapGeometry(layout, width);
  if (!built) return 0;
  const { geo, scale } = built;
  const top = y + 14;
  const PX = (v) => x + v * scale;
  const PY = (v) => top + v * scale;
  if (geo.stage) {
    ctx.fillStyle = pal.stage;
    if (geo.stage.shape === 'poly') {
      ctx.beginPath();
      geo.stage.points.forEach((p, i) => (i ? ctx.lineTo(PX(p[0]), PY(p[1])) : ctx.moveTo(PX(p[0]), PY(p[1]))));
      ctx.closePath();
      ctx.fill();
    } else {
      roundRect(ctx, PX(geo.stage.left), PY(geo.stage.top), geo.stage.width * scale, geo.stage.height * scale, 4);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = FONT(700, 7.5);
    ctx.textAlign = 'center';
    ctx.fillText('STAGE', PX(geo.stage.cx), PY(geo.stage.cy) + 2.5);
    ctx.textAlign = 'left';
  }
  for (const seat of geo.seats) {
    const mark = marks && marks.get(seat.key);
    const n = mark ? ((mark.recs && mark.recs.length) || 1) : 0;
    ctx.save();
    ctx.translate(PX(seat.px), PY(seat.py));
    if (seat.rot) ctx.rotate((seat.rot * Math.PI) / 180);
    ctx.fillStyle = n >= 4 ? pal.visit4 : n === 3 ? pal.visit3 : n === 2 ? pal.visit2 : n === 1 ? pal.visit1 : BASE.seat;
    const gw = seat.pw * scale;
    const gh = seat.ph * scale;
    roundRect(ctx, -gw / 2, -gh / 2, gw, gh, 1.4);
    ctx.fill();
    if (n && markHasSoon(mark)) strokeSoonRing(ctx, -gw / 2, -gh / 2, gw, gh, 1.4, clamp(Math.min(gw, gh) * 0.16, 0.8, 1.8));
    ctx.restore();
  }
  ctx.fillStyle = BASE.muted;
  ctx.font = FONT(800, 7);
  ctx.textAlign = 'center';
  for (const z of geo.zoneLabels) ctx.fillText(z.text, PX(z.x), PY(z.y) + 2.5);
  ctx.font = FONT(600, 5.6);
  for (const l of geo.rowLabels) ctx.fillText(l.text, PX(l.x), PY(l.y) + 2);
  ctx.textAlign = 'left';
  return built.height;
}

function drawLegend(ctx, x, y, pal, width) {
  /* v3 · 47차 — 4단계 색에 '예정 포함' 금색 테두리 항목을 더한다 */
  const items = [['1회', pal.visit1], ['2회', pal.visit2], ['3회', pal.visit3], ['4회 이상', pal.visit4], ['예정 포함', null]];
  ctx.font = FONT(600, 9);
  const itemW = items.map(([label]) => 16 + ctx.measureText(label).width + 14);
  const total = itemW.reduce((a, b) => a + b, 0) - 14;
  let cx = width != null ? x + Math.max(0, (width - total) / 2) : x;
  items.forEach(([label, color], i) => {
    if (color) {
      ctx.fillStyle = color;
      roundRect(ctx, cx, y, 10, 10, 3);
      ctx.fill();
    } else {
      ctx.fillStyle = BASE.paper;
      roundRect(ctx, cx, y, 10, 10, 3);
      ctx.fill();
      ctx.strokeStyle = SOON_RING;
      ctx.lineWidth = 2;
      roundRect(ctx, cx + 1, y + 1, 8, 8, 2.2);
      ctx.stroke();
    }
    ctx.fillStyle = BASE.sub;
    ctx.textAlign = 'left';
    ctx.fillText(label, cx + 14, y + 9);
    cx += itemW[i];
  });
}

/* ── 배우 카드 ──────────────────────────────────────────────────── */
function drawPhotoCard(ctx, { x, y, w, h, name, count, total, img, pal, face }) {
  ctx.save();
  roundRect(ctx, x, y, w, h, 8);
  ctx.clip();
  if (img) {
    /* 53차 — 얼굴 중심 크롭: 얼굴이 작게 잡힌 사진은 확대하고, 얼굴이 카드
       가운데(살짝 위·오른쪽)에 오도록 잘라 낸다. 카드 밖으로 나가지 않게 클램프. */
    const { fx, fy, zoom } = focusFor(face);
    const base = Math.max(w / img.width, h / img.height);
    const s = base * zoom;
    const dw = img.width * s;
    const dh = img.height * s;
    let dx = x + w * FACE_FX - fx * dw;
    let dy = y + h * FACE_FY - fy * dh;
    dx = dw >= w ? clamp(dx, x + w - dw, x) : x + (w - dw) / 2;
    dy = dh >= h ? clamp(dy, y + h - dh, y) : y + (h - dh) / 2;
    ctx.drawImage(img, dx, dy, dw, dh);
  } else {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, pal.wash);
    g.addColorStop(1, pal.line);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(60,64,58,0.42)';
    ctx.font = FONT(800, Math.max(14, Math.round(w * 0.26)));
    ctx.textAlign = 'center';
    ctx.fillText(String(name || '?').slice(0, 1), x + w * 0.62, y + h * 0.5 + Math.round(w * 0.09));
  }
  /* 왼쪽 세로 이름이 사진 위에서도 읽히도록 왼쪽에 얇은 스크림을 깐다 */
  const side = ctx.createLinearGradient(x, y, x + Math.max(26, w * 0.34), y);
  side.addColorStop(0, 'rgba(8,10,8,0.6)');
  side.addColorStop(0.55, 'rgba(8,10,8,0.26)');
  side.addColorStop(1, 'rgba(8,10,8,0)');
  ctx.fillStyle = side;
  ctx.fillRect(x, y, Math.max(26, w * 0.34), h);
  const grad = ctx.createLinearGradient(x, y + h * 0.44, x, y + h);
  grad.addColorStop(0, 'rgba(8,10,8,0)');
  grad.addColorStop(1, 'rgba(8,10,8,0.78)');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y + h * 0.44, w, h * 0.56);
  const small = h < 90;
  ctx.save();
  ctx.translate(x + 11, y + h - (small ? 24 : 26));
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#ffffff';
  ctx.font = FONT(700, small ? 10 : 11);
  ctx.textAlign = 'left';
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 3;
  ctx.fillText(fitText(ctx, name, h - (small ? 32 : 58)), 0, 0);
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
  ctx.restore();
  ctx.textAlign = 'right';
  const tail = ` / ${total || '-'}`;
  ctx.font = FONT(700, small ? 9.5 : 10.5);
  const tailW = ctx.measureText(tail).width;
  const rightEdge = x + w - (small ? 6 : 8);
  ctx.font = FONT(800, small ? 14 : 16);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(count), rightEdge - tailW, y + h - (small ? 6 : 8));
  ctx.font = FONT(700, small ? 9.5 : 10.5);
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.fillText(tail, rightEdge, y + h - (small ? 6 : 8));
  ctx.restore();
  ctx.textAlign = 'left';
}

function drawRoleHeader(ctx, role, x, y, width, pal) {
  ctx.font = FONT(800, 12.5);
  ctx.textAlign = 'center';
  const label = fitText(ctx, role || '출연진', Math.max(40, width - 26));
  const tw = ctx.measureText(label).width;
  const cx = x + width / 2;
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y + 8.5);
  ctx.lineTo(cx - tw / 2 - 10, y + 8.5);
  ctx.moveTo(cx + tw / 2 + 10, y + 8.5);
  ctx.lineTo(x + width, y + 8.5);
  ctx.stroke();
  ctx.fillStyle = BASE.ink;
  ctx.fillText(label, cx, y + 12.5);
  ctx.textAlign = 'left';
  return ROLE_HEAD_H;
}

function roleBlocks(group) {
  const out = [];
  for (const row of (group ? group.rows : [])) {
    const last = out[out.length - 1];
    if (!last || last.role !== row.role) out.push({ role: row.role, rows: [row] });
    else last.rows.push(row);
  }
  return out;
}

/* 53차 — 배우가 적은 배역 둘을 한 줄에 나란히 묶는다(가운데 세로 구분선).
   117차 — 기준을 배우 2명 이하 → 4명 이하로 넓혔다. 상·하 배치에서만,
   두 배역이 한 줄로 들어가는 폭(반쪽 폭×2 + PAIR_GAP ≤ castW)이면 짝짓고,
   폭이 모자라거나 5명 이상이거나 짝이 안 맞으면 단독 줄로 남긴다.
   (예: 스위니토드 — 3·4명 이하 배역끼리 2배역/1줄, 샤이닝 — 프로이트|융, 쉐도우(6명)는 단독) */
function pairCastBlocks(blocks, { cardW, cols, castW }) {
  const singleRowW = (n) => Math.min(n, cols) * (cardW + CARD_GAP) - CARD_GAP;
  const small = (blk) => !!blk && blk.rows.length <= SMALL_ROLE_MAX && blk.rows.length <= cols;
  const fitsPair = (a, b) => {
    const halfW = Math.max(singleRowW(a.rows.length), singleRowW(b.rows.length));
    return halfW * 2 + PAIR_GAP <= castW;
  };
  const out = [];
  for (let i = 0; i < blocks.length; i += 1) {
    const a = blocks[i];
    const b = blocks[i + 1];
    if (small(a) && small(b) && fitsPair(a, b)) {
      out.push({
        a, b,
        wA: singleRowW(a.rows.length),
        wB: singleRowW(b.rows.length),
      });
      i += 1;
    } else out.push({ a, b: null, wA: singleRowW(a.rows.length), wB: 0 });
  }
  return out;
}

/* ── 배경(포스터 톤) ─────────────────────────────────────────────── */
function drawBackdrop(ctx, w, h, poster, pal) {
  ctx.fillStyle = pal.wash;
  ctx.fillRect(0, 0, w, h);
  if (poster) {
    /* 위쪽에 포스터를 크게 흐리게 깔고, 아래로 갈수록 종이색으로 */
    ctx.save();
    ctx.globalAlpha = 0.5;
    try { ctx.filter = 'blur(22px)'; } catch (_) { /* blur 미지원 */ }
    const ir = poster.width / poster.height;
    const bw = Math.max(w, h * ir) * 1.15;
    const bh = bw / ir;
    ctx.drawImage(poster, (w - bw) / 2, Math.min(0, h * 0.28 - bh / 2), bw, bh);
    ctx.restore();
    const veil = ctx.createLinearGradient(0, 0, 0, h);
    veil.addColorStop(0, 'rgba(255,255,255,0.42)');
    veil.addColorStop(0.34, 'rgba(255,255,255,0.78)');
    veil.addColorStop(1, 'rgba(255,255,255,0.94)');
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, w, h);
  }
  /* 종이 카드 — 내용이 놓이는 영역은 깨끗하게 */
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  roundRect(ctx, PAD - 14, 62, w - (PAD - 14) * 2, h - 100, 18);
  ctx.fill();
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 1;
  ctx.stroke();
}

/* ── 정산표 정보 칼럼 도우미 ─────────────────────────────────────── */
const infoWidthFor = (stacked) => (stacked ? W * STACK_SPLIT : W * SIDE_SPLIT) - PAD - 16;
function infoHeightFor(titleLines, sec) {
  let y = 16 + 24 + titleLines.length * 32;
  if (dotDate(sec.periodStart) || dotDate(sec.periodEnd)) y += 19;
  if (sec.venue) y += 18;
  return y + 10 + SUMMARY_H;
}
function mapBlockHeight(sec, width) {
  if (sec.layout && sec.layout.curve) {
    const g = curvedMapGeometry(sec.layout, width);
    return (g ? g.height : 0) + 34;
  }
  if (sec.layout && sec.layout.grid) {
    const g = gridMapGeometry(sec.layout, width);
    return (g ? g.height : 0) + 34;
  }
  if (sec.layout) return 24 + seatMapGeometry(sec.layout, width).height + 34;
  return 20 + Math.min(7, (sec.seatTexts || []).length) * 16;
}

/* ── 본체 ───────────────────────────────────────────────────────── */
export async function drawSettlePNG(model) {
  const groups = Array.isArray(model.castGroups) ? model.castGroups : [];
  const sections = Array.isArray(model.sections) ? model.sections : [];

  /* 포스터·배우 사진 미리 읽기 */
  const posters = [];
  for (const sec of sections) posters.push(await loadImage(sec.poster));
  const photoCache = new Map();
  const wantPhotos = [];
  for (const g of groups) for (const r of g.rows) if (r.photo && !photoCache.has(r.photo)) { photoCache.set(r.photo, null); wantPhotos.push(r.photo); }
  await Promise.all(wantPhotos.map(async (src) => { photoCache.set(src, await loadImage(src)); }));

  /* 얼굴 박스 — 미리 잰 목록 우선, 없으면 사진에서 추정, 둘 다 안 되면 기본 초점 */
  const faceMap = await loadFaceMap();
  const faceCache = new Map();
  const faceOf = (row) => {
    if (!row || !row.photo) return null;
    const key = photoKeyOf(row.photo);
    if (faceCache.has(key)) return faceCache.get(key);
    let face = null;
    const hit = faceMap && faceMap[key];
    if (Array.isArray(hit) && hit.length >= 3) face = { cx: hit[0], cy: hit[1], fh: hit[2] };
    else {
      const img = photoCache.get(row.photo);
      face = img ? estimateFace(img) : null;
    }
    faceCache.set(key, face);
    return face;
  };

  const plans = sections.map((sec, i) => {
    const group = groups[i];
    const poster = posters[i];
    const pal = (poster && paletteFromImage(poster)) || {
      hue: 220, accent: BASE.accent, accentInk: BASE.accentInk, stage: BASE.stage,
      line: BASE.line, wash: '#f3f5f2', visit1: BASE.visit1, visit2: BASE.visit2,
      visit3: BASE.visit3, visit4: BASE.visit4,
    };
    /* 좌석배치도가 가로로 넓거나 배우가 많으면 상·하 배치 */
    const useCurve = !!(sec.layout && sec.layout.curve);
    const useGrid = !!(sec.layout && sec.layout.grid);
    const probeCurved = useCurve ? curvedMapGeometry(sec.layout, W * 0.5) : null;
    const probeGrid = useGrid ? gridMapGeometry(sec.layout, W * 0.5) : null;
    const probeFlat = sec.layout && !useCurve && !useGrid ? seatMapGeometry(sec.layout, W * 0.5) : null;
    const probeH = probeCurved ? probeCurved.height : (probeGrid ? probeGrid.height : (probeFlat ? probeFlat.height : 0));
    const rows = group ? group.rows.length : 0;
    const wide = !sec.layout || ((useCurve || useGrid)
      ? ((probeCurved || probeGrid) && (probeCurved || probeGrid).geo.aspect < 0.85)
      : (probeH < W * 0.24));
    const stacked = wide || rows > 12;
    const mapW = stacked ? W * (1 - STACK_SPLIT) - PAD : W * SIDE_SPLIT - PAD - 10;
    const curved = useCurve ? curvedMapGeometry(sec.layout, mapW) : null;
    const grid = useGrid ? gridMapGeometry(sec.layout, mapW) : null;
    const flat = sec.layout && !useCurve && !useGrid ? seatMapGeometry(sec.layout, mapW) : null;
    const mapH = curved ? curved.height : (grid ? grid.height : (flat ? flat.height : 0));
    const mapBlockH = mapBlockHeight(sec, mapW);
    const infoW = infoWidthFor(stacked);
    const measure = document.createElement('canvas').getContext('2d');
    measure.font = FONT(800, 27);
    const titleLines = wrapLines(measure, sec.title, infoW, 2);
    const infoH = infoHeightFor(titleLines, sec);
    return { sec, group, poster, pal, titleLines, stacked, mapH, mapBlockH, infoW, infoH, curvedGeo: curved, flatGeo: flat };
  });

  /* 카드 크기·높이 계산 */
  const COLS_SIDE = 5;
  const COLS_STACK = 8;
  for (const plan of plans) {
    const { group } = plan;
    const blocks = roleBlocks(group);
    /* 한 배역에 배우가 몇 명인지에 맞춰 열 수를 정한다(빈 칸이 크게 남지 않게) */
    const maxPerRole = blocks.reduce((m, blk) => Math.max(m, blk.rows.length), 1);
    const cols = Math.max(2, Math.min(plan.stacked ? COLS_STACK : COLS_SIDE, maxPerRole));
    const rightW = plan.stacked ? (W - PAD * 2) : W * (1 - SIDE_SPLIT) - PAD - 6;
    const maxCardW = plan.stacked ? 66 : 58;
    const cardW = Math.min(maxCardW, Math.floor((rightW - (cols - 1) * CARD_GAP) / cols));
    const cardH = Math.round(cardW * 1.24);
    const blockH = (n) => ROLE_HEAD_H + ROLE_HEAD_PAD + n * (cardH + CARD_GAP) - CARD_GAP + BLOCK_GAP;
    /* 53차 — 상·하 배치에서는 소규모 배역 둘을 한 줄에 짝짓고, 그 높이로 잡는다 */
    const rowWOf = (n) => Math.min(n, cols) * (cardW + CARD_GAP) - CARD_GAP;
    const castRows = plan.stacked
      ? pairCastBlocks(blocks, { cardW, cols, castW: rightW })
      : blocks.map((blk) => ({ a: blk, b: null, wA: rowWOf(blk.rows.length), wB: 0 }));
    const castH = castRows.reduce((s, e) => s + blockH(Math.max(
      Math.ceil(e.a.rows.length / cols),
      e.b ? Math.ceil(e.b.rows.length / cols) : 1,
    )), 0);
    plan.blocks = blocks;
    plan.castRows = castRows;
    plan.cols = cols;
    plan.cardW = cardW;
    plan.cardH = cardH;
    plan.castH = castH;
    plan.topH = plan.stacked
      ? Math.max(plan.infoH, plan.mapBlockH) + 20
      : Math.max(plan.infoH + 18 + plan.mapBlockH, castH, 210);
    plan.totalH = plan.stacked ? plan.topH + castH + 40 : plan.topH + 40;
  }

  const headerH = 78;
  const H = Math.max(420, headerH + plans.reduce((s, p) => s + p.totalH, 0) + 40);

  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext('2d');
  ctx.scale(SCALE, SCALE);

  /* 배경 — 첫 작품 포스터 톤 */
  drawBackdrop(ctx, W, H, plans[0] && plans[0].poster, plans[0] ? plans[0].pal : {
    hue: 220, accent: BASE.accent, line: BASE.line, wash: '#f3f5f2',
  });

  /* 머리글 */
  const pal0 = plans[0] ? plans[0].pal : { accent: BASE.accent };
  ctx.fillStyle = pal0.accent;
  ctx.font = FONT(800, 13);
  ctx.textAlign = 'left';
  ctx.fillText('연뮤 정산판', PAD, 42);
  roundRect(ctx, PAD, 49.5, 26, 2.5, 1.25);
  ctx.fill();
  ctx.fillStyle = BASE.muted;
  ctx.font = FONT(500, 11);
  ctx.textAlign = 'right';
  ctx.fillText(model.stamp || '', W - PAD, 42);
  ctx.textAlign = 'left';

  let y = headerH;
  for (const plan of plans) {
    const { sec, group, pal, titleLines, stacked, blocks, cardW, cardH, cols, infoW } = plan;
    const top = y;

    /* ── 작품 정보 (좌상단) ── */
    const infoX = PAD;
    const infoCx = infoX + infoW / 2;
    ctx.fillStyle = BASE.ink;
    ctx.font = FONT(800, 27);
    ctx.textAlign = 'left';
    titleLines.forEach((line, i) => ctx.fillText(line, PAD, top + 16 + 24 + i * 32));
    let ly = top + 16 + 24 + titleLines.length * 32;

    ctx.fillStyle = BASE.sub;
    ctx.font = FONT(600, 12);
    const period = [dotDate(sec.periodStart), dotDate(sec.periodEnd)].filter(Boolean).join(' ~ ');
    if (period) { ctx.fillText(fitText(ctx, period, infoW), PAD, ly + 6); ly += 19; }
    if (sec.venue) {
      ctx.fillStyle = BASE.muted;
      ctx.font = FONT(500, 11.5);
      ctx.fillText(fitText(ctx, sec.venue, infoW), PAD, ly + 6);
      ly += 18;
    }
    ly += 10;

    /* 총 관람 횟수 — 정보 칼럼 안 가운데 정렬된 요약 카드(112차: 더 크게) */
    const boxW = Math.min(infoW, 340);
    const boxX = infoX + (infoW - boxW) / 2;
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    roundRect(ctx, boxX, ly, boxW, SUMMARY_H, 16);
    ctx.fill();
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = 1;
    ctx.stroke();
    const myCount = String(sec.myCount || 0);
    const rounds = String(sec.totalRounds || 0);
    const tailTxt = ` / ${rounds}`;
    ctx.font = FONT(800, 60);
    const countW = ctx.measureText(myCount).width;
    ctx.font = FONT(700, 25);
    const tailW = ctx.measureText(tailTxt).width;
    const numX = infoCx - (countW + 4 + tailW) / 2;
    ctx.textAlign = 'left';
    ctx.fillStyle = BASE.ink;
    ctx.font = FONT(800, 60);
    ctx.fillText(myCount, numX, ly + 68);
    ctx.fillStyle = pal.accent;
    ctx.font = FONT(700, 25);
    ctx.fillText(tailTxt, numX + countW + 4, ly + 68);
    ctx.fillStyle = BASE.muted;
    ctx.font = FONT(600, 11.5);
    ctx.textAlign = 'center';
    ctx.fillText('내 관람 횟수 / 전체 공연 회차수', infoCx, ly + 104);
    ctx.textAlign = 'left';
    const infoBottom = ly + SUMMARY_H;

    /* ── 좌석배치도 ──
       상·하 배치면 오른쪽 위에, 좌·우 배치면 왼쪽 정보 아래에 놓는다(겹치지 않게) */
    const mapX = stacked ? W * STACK_SPLIT : PAD;
    const mapW = stacked ? W * (1 - STACK_SPLIT) - PAD : W * SIDE_SPLIT - PAD - 10;
    let my = stacked ? top + Math.max(2, (plan.infoH - plan.mapBlockH) / 2) : infoBottom + 18;
    if (sec.layout && sec.layout.curve) {
      my += drawCurvedMap(ctx, sec.layout, sec.marks, { x: mapX, y: my, width: mapW, pal });
    } else if (sec.layout && sec.layout.grid) {
      my += drawGridMap(ctx, sec.layout, sec.marks, { x: mapX, y: my, width: mapW, pal });
    } else if (sec.layout) {
      ctx.fillStyle = pal.stage;
      roundRect(ctx, mapX, my, mapW, 16, 4);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = FONT(700, 9);
      ctx.textAlign = 'center';
      ctx.fillText('STAGE', mapX + mapW / 2, my + 11.5);
      ctx.textAlign = 'left';
      my += 24;
      drawSeatMap(ctx, sec.layout, sec.marks, { x: mapX, y: my, width: mapW, pal });
      my += seatMapGeometry(sec.layout, mapW).height;
    } else {
      ctx.fillStyle = BASE.sub;
      ctx.font = FONT(700, 10.5);
      ctx.fillText('앉은 좌석', mapX, my + 10);
      my += 20;
      ctx.font = FONT(500, 10.5);
      for (const t of (sec.seatTexts || []).slice(0, 7)) {
        ctx.fillStyle = BASE.sub;
        ctx.fillText(fitText(ctx, t, mapW), mapX, my + 8);
        my += 16;
      }
    }
    if (sec.layout) { drawLegend(ctx, mapX, my + 10, pal, mapW); my += 34; }

    /* ── 배우 카드 ── */
    /* 좌·우 배치에서는 배우 카드 묶음을 섹션 세로 가운데로 놓아 위아래 여백을 고르게 한다 */
    let cy2 = stacked ? top + plan.topH : top + Math.max(4, (plan.topH - plan.castH) / 2);
    const castX = stacked ? PAD : W * SIDE_SPLIT + 6;
    const castW = stacked ? W - PAD * 2 : W * (1 - SIDE_SPLIT) - PAD - 6;
    if (group && blocks.length) {
      for (const entry of plan.castRows) {
        /* 한 줄에 놓을 반쪽들: 단독이면 castW 전체, 짝이면 왼쪽·오른쪽 */
        const halves = entry.b
          ? (() => {
            /* 두 반쪽 폭을 카드가 많은 쪽에 맞춰 같게 — 구분선이 줄 가운데에 온다 */
            const halfW = Math.max(entry.wA, entry.wB);
            const pairW = halfW * 2 + PAIR_GAP;
            const startX = castX + Math.max(0, (castW - pairW) / 2);
            return [
              { blk: entry.a, x: startX, w: halfW },
              { blk: entry.b, x: startX + halfW + PAIR_GAP, w: halfW },
            ];
          })()
          : [{ blk: entry.a, x: castX, w: castW }];
        const pairDivX = entry.b ? castX + castW / 2 : 0;
        const headTop = cy2;
        let lines = 1;
        for (const half of halves) {
          const blk = half.blk;
          drawRoleHeader(ctx, blk.role, half.x, cy2, half.w, pal);
          const cardTop = cy2 + ROLE_HEAD_H + ROLE_HEAD_PAD;
          const inner = half.x + Math.max(0, (half.w - Math.min(blk.rows.length, cols) * (cardW + CARD_GAP) + CARD_GAP) / 2);
          blk.rows.forEach((row, idx) => {
            const col = idx % cols;
            const line = Math.floor(idx / cols);
            drawPhotoCard(ctx, {
              x: inner + col * (cardW + CARD_GAP),
              y: cardTop + line * (cardH + CARD_GAP),
              w: cardW, h: cardH,
              name: row.name, count: row.count, total: row.total,
              img: row.photo ? photoCache.get(row.photo) : null, pal,
              face: faceOf(row),
            });
          });
          lines = Math.max(lines, Math.ceil(blk.rows.length / cols));
        }
        const blockTop = cy2;
        cy2 += ROLE_HEAD_H + ROLE_HEAD_PAD;
        const cardBottom = cy2 + lines * (cardH + CARD_GAP) - CARD_GAP;
        /* 53차 — 짝지은 두 배역 사이 가운데에 은은한 세로 구분선 */
        if (entry.b) {
          ctx.save();
          ctx.strokeStyle = pal.line;
          ctx.lineWidth = 1;
          ctx.beginPath();
          const divTop = blockTop + ROLE_HEAD_H + ROLE_HEAD_PAD + 6;
          const divBottom = cardBottom - 10;
          ctx.moveTo(pairDivX, divTop);
          ctx.lineTo(pairDivX, Math.max(divTop + 4, divBottom));
          ctx.stroke();
          ctx.restore();
        }
        cy2 += lines * (cardH + CARD_GAP) - CARD_GAP + BLOCK_GAP;
      }
    } else {
      ctx.fillStyle = BASE.muted;
      ctx.font = FONT(500, 11.5);
      ctx.fillText('출연진 정보가 아직 없어요 — 공연정보에서 회차 출연진을 채우면 배우 카드가 그려져요.', castX, cy2 + 14);
    }

    /* 구분선 */
    ctx.strokeStyle = pal.line;
    ctx.beginPath();
    ctx.moveTo(PAD, top + plan.totalH - 20);
    ctx.lineTo(W - PAD, top + plan.totalH - 20);
    ctx.stroke();
    y = top + plan.totalH;
  }

  ctx.fillStyle = BASE.muted;
  ctx.font = FONT(500, 9.5);
  ctx.textAlign = 'left';
  ctx.fillText('예매번호 · 예매자 · 연락처 · 금액 없이 만든 좌석 정산표', PAD, Math.min(H - 16, y + 12));
  ctx.textAlign = 'right';
  ctx.fillText('연뮤 정산판', W - PAD, Math.min(H - 16, y + 12));
  ctx.textAlign = 'left';

  return { canvas, dataUrl: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
}

export function canvasToBlob(canvas) {
  return new Promise((resolve) => {
    if (!canvas) { resolve(null); return; }
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}
