/* =========================================================================
   연뮤 정산판 v2 — 좌석 정산표 PNG (45차 · 포스터 톤 + 스마트 2단/상하 배치)
   -------------------------------------------------------------------------
   · 배경: 작품 공식 포스터를 은은하게(블러·그라데이션) 깔고, 포스터에서 뽑은
     주조색으로 STAGE 바·구분선·강조 숫자·좌석 색조를 맞춘다.
     (포스터 픽셀을 못 읽으면 안전한 기본 톤으로 돌아간다)
   · 배치: 좌석배치도가 가로로 넓거나 배우가 많으면 **상·하**(위: 작품정보+좌석도 /
     아래: 배우 카드 5열), 세로로 긴 극장이면 **좌·우**(좌: 정보+좌석도 / 우: 배우 카드)를
     자동으로 고른다. 한쪽이 텅 비거나 세로로 과하게 길어지지 않게.
   · 절대 넣지 않는 것: 예매번호 · 예매자 · 연락처 · 금액 · 내역서 사진 · 후기
   ========================================================================= */

import { rowText, curvedSeats } from './seatmap.js';

const W = 820;
const SCALE = 2;
const PAD = 36;

const BASE = {
  ink: '#1b1a16',
  sub: '#5d6159',
  muted: '#8b9089',
  line: '#d8ded6',
  accent: '#3b5bdb',
  accentInk: '#2f4bb8',
  stage: '#8ea69a',
  seat: '#dfe6de',
  visit1: '#7fd0cf',
  visit2: '#5b8fd6',
  visit3: '#7b61d1',
  visit4: '#6f9182',
  paper: '#fdfdfb',
};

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

function wrapLines(ctx, text, maxW, maxLines = 2) {
  const words = String(text || '').split(/(\s+)/).filter((w) => w.trim());
  const lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line}${w}` : w;
    if (ctx.measureText(next).width > maxW && line) {
      lines.push(line.trim());
      line = w.trim();
      if (lines.length === maxLines) break;
    } else line = next;
  }
  if (line && lines.length < maxLines) lines.push(line.trim());
  if (lines.length === maxLines && ctx.measureText(lines[maxLines - 1]).width > maxW) {
    lines[maxLines - 1] = fitText(ctx, lines[maxLines - 1], maxW);
  }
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
function paletteFromImage(img) {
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
      visit1: hslCss(hue, 0.52, 0.72),
      visit2: hslCss(hue, 0.55, 0.56),
      visit3: hslCss((hue + 34) % 360, 0.5, 0.5),
      visit4: hslCss(hue, 0.3, 0.42),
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
  const cell = clamp(avail / Math.max(1, maxUnits), 4.5, 9.5);
  const rowH = Math.max(6, cell * 1.34);
  const height = 20 + floors * 13 + rows * rowH + gaps * (rowH * 0.5) + 8;
  return { cell, rowH, height };
}

function drawSeatMap(ctx, layout, marks, { x, y, width, pal }) {
  const { cell, rowH } = seatMapGeometry(layout, width);
  const left = x;
  const labelW = 18;
  const gridW = width - labelW - 4;
  let cy = y + 4;
  for (const floor of layout.floors) {
    ctx.fillStyle = BASE.muted;
    ctx.font = FONT(700, 8.5);
    ctx.textAlign = 'left';
    ctx.fillText(floor.label, left, cy + 8);
    cy += 12;
    for (const row of floor.rows) {
      if (row.gapRow) { cy += rowH * 0.5; continue; }
      const units = row.cells.reduce((s, c) => s + (c.gap != null ? c.gap : 1), 0);
      const w = units * cell;
      let cx = left + labelW + Math.max(0, (gridW - w) / 2);
      ctx.fillStyle = BASE.muted;
      ctx.font = FONT(600, 7);
      ctx.textAlign = 'right';
      ctx.fillText(rowText(row.label), left + labelW - 3, cy + cell * 0.88);
      for (const c of row.cells) {
        if (c.gap != null) { cx += c.gap * cell; continue; }
        const key = layout.key(floor.label, row.label, c);
        const mark = marks && marks.get(key);
        const n = mark ? ((mark.recs && mark.recs.length) || 1) : 0;
        ctx.fillStyle = n >= 4 ? pal.visit4 : n === 3 ? pal.visit3 : n === 2 ? pal.visit2 : n === 1 ? pal.visit1 : BASE.seat;
        const size = Math.max(2.4, cell - 1.6);
        roundRect(ctx, cx, cy, size, Math.max(2.4, cell * 0.86), 1.6);
        ctx.fill();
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
    const size = clamp(seat.size * width * 1.55, 3.6, 9);
    const mark = marks && marks.get(seat.key);
    const n = mark ? ((mark.recs && mark.recs.length) || 1) : 0;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate((seat.rot * Math.PI) / 180);
    ctx.fillStyle = n >= 4 ? pal.visit4 : n === 3 ? pal.visit3 : n === 2 ? pal.visit2 : n === 1 ? pal.visit1 : BASE.seat;
    roundRect(ctx, -size / 2, -size / 2, size, size, Math.min(2, size / 3));
    ctx.fill();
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

function drawLegend(ctx, x, y, pal) {
  const items = [['1회', pal.visit1], ['2회', pal.visit2], ['3회', pal.visit3], ['4회 이상', pal.visit4]];
  let cx = x;
  ctx.font = FONT(600, 9);
  for (const [label, color] of items) {
    ctx.fillStyle = color;
    roundRect(ctx, cx, y, 10, 10, 3);
    ctx.fill();
    ctx.fillStyle = BASE.sub;
    ctx.textAlign = 'left';
    ctx.fillText(label, cx + 14, y + 9);
    cx += 16 + ctx.measureText(label).width + 14;
  }
}

/* ── 배우 카드 ──────────────────────────────────────────────────── */
function drawPhotoCard(ctx, { x, y, w, h, name, count, total, img, pal }) {
  ctx.save();
  roundRect(ctx, x, y, w, h, 10);
  ctx.clip();
  if (img) {
    const ir = img.width / img.height;
    const cr = w / h;
    let dw = w, dh = h, dx = x, dy = y;
    if (ir > cr) { dh = h; dw = h * ir; dx = x - (dw - w) / 2; } else { dw = w; dh = w / ir; dy = y - (dh - h) / 2; }
    ctx.drawImage(img, dx, dy, dw, dh);
  } else {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, pal.wash);
    g.addColorStop(1, pal.line);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(60,64,58,0.55)';
    ctx.font = FONT(800, 24);
    ctx.textAlign = 'center';
    ctx.fillText(String(name || '?').slice(0, 1), x + w / 2, y + h / 2 - 8);
  }
  const grad = ctx.createLinearGradient(x, y + h * 0.42, x, y + h);
  grad.addColorStop(0, 'rgba(8,10,8,0)');
  grad.addColorStop(1, 'rgba(8,10,8,0.78)');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y + h * 0.42, w, h * 0.58);
  ctx.save();
  ctx.translate(x + 13, y + h - 32);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#ffffff';
  ctx.font = FONT(700, 12);
  ctx.textAlign = 'left';
  ctx.fillText(fitText(ctx, name, h - 66), 0, 0);
  ctx.restore();
  ctx.textAlign = 'right';
  const tail = ` / ${total || '-'}`;
  ctx.font = FONT(700, 12);
  const tailW = ctx.measureText(tail).width;
  const rightEdge = x + w - 9;
  ctx.font = FONT(800, 20);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(count), rightEdge - tailW, y + h - 9);
  ctx.font = FONT(700, 12);
  ctx.fillStyle = 'rgba(255,255,255,0.86)';
  ctx.fillText(tail, rightEdge, y + h - 9);
  ctx.restore();
  ctx.textAlign = 'left';
}

function drawRoleHeader(ctx, role, x, y, width, pal) {
  ctx.font = FONT(800, 13);
  ctx.textAlign = 'center';
  const label = role || '출연진';
  const tw = ctx.measureText(label).width;
  const cx = x + width / 2;
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y + 9.5);
  ctx.lineTo(cx - tw / 2 - 10, y + 9.5);
  ctx.moveTo(cx + tw / 2 + 10, y + 9.5);
  ctx.lineTo(x + width, y + 9.5);
  ctx.stroke();
  ctx.fillStyle = BASE.ink;
  ctx.fillText(label, cx, y + 14);
  ctx.textAlign = 'left';
  return 30;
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

  const plans = sections.map((sec, i) => {
    const group = groups[i];
    const poster = posters[i];
    const pal = (poster && paletteFromImage(poster)) || {
      hue: 220, accent: BASE.accent, accentInk: BASE.accentInk, stage: BASE.stage,
      line: BASE.line, wash: '#f3f5f2', visit1: BASE.visit1, visit2: BASE.visit2,
      visit3: BASE.visit3, visit4: BASE.visit4,
    };
    const measure = document.createElement('canvas').getContext('2d');
    measure.font = FONT(800, 27);
    const titleLines = wrapLines(measure, sec.title, W * 0.52, 2);
    const curved = sec.layout && sec.layout.curve ? curvedMapGeometry(sec.layout, W * 0.5) : null;
    const flat = sec.layout && !sec.layout.curve ? seatMapGeometry(sec.layout, W * 0.5) : null;
    const mapH = curved ? curved.height : (flat ? flat.height : 0);
    /* 좌석배치도가 가로로 넓거나 배우가 많으면 상·하 배치 */
    const wide = !sec.layout || (curved ? (curved.geo.aspect < 0.85) : (mapH < W * 0.24));
    const rows = group ? group.rows.length : 0;
    const stacked = wide || rows > 12;
    return { sec, group, poster, pal, titleLines, stacked, mapH, curvedGeo: curved, flatGeo: flat };
  });

  /* 카드 크기·높이 계산 */
  const COLS_SIDE = 3;
  const COLS_STACK = 5;
  for (const plan of plans) {
    const { group } = plan;
    const blocks = roleBlocks(group);
    /* 한 배역에 배우가 몇 명인지에 맞춰 열 수를 정한다(빈 칸이 크게 남지 않게) */
    const maxPerRole = blocks.reduce((m, blk) => Math.max(m, blk.rows.length), 1);
    const cols = Math.max(2, Math.min(plan.stacked ? COLS_STACK : COLS_SIDE, maxPerRole));
    const rightW = plan.stacked ? (W - PAD * 2) : (W - PAD * 2) * 0.5;
    const maxCardW = plan.stacked ? 138 : 112;
    const cardW = Math.min(maxCardW, Math.floor((rightW - (cols - 1) * 10) / cols));
    const cardH = Math.round(cardW * 1.3);
    const castH = blocks.reduce((s, blk) => s + 30 + 4 + Math.ceil(blk.rows.length / cols) * (cardH + 10) + 10, 0);
    plan.blocks = blocks;
    plan.cols = cols;
    plan.cardW = cardW;
    plan.cardH = cardH;
    plan.castH = castH;
    plan.mapW = plan.stacked ? W * 0.52 : (W - PAD * 2) * 0.5;
    const mapTotal = plan.mapH ? plan.mapH + 30 : 60;
    plan.topH = plan.stacked ? Math.max(210, mapTotal) + 18 : Math.max(210, mapTotal, castH);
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
  ctx.fillText('연뮤 정산판', PAD, 40);
  ctx.fillStyle = BASE.muted;
  ctx.font = FONT(500, 11);
  ctx.textAlign = 'right';
  ctx.fillText(model.stamp || '', W - PAD, 40);
  ctx.textAlign = 'left';

  let y = headerH;
  for (const plan of plans) {
    const { sec, group, pal, titleLines, stacked, blocks, cardW, cardH, cols } = plan;
    const top = y;
    const leftW = stacked ? W * 0.44 : W * 0.5;

    /* ── 작품 정보 (좌상단) ── */
    let ly = top + 10;
    ctx.fillStyle = BASE.ink;
    ctx.font = FONT(800, 27);
    ctx.textAlign = 'left';
    titleLines.forEach((line, i) => ctx.fillText(line, PAD, ly + 24 + i * 32));
    ly += 24 + titleLines.length * 32;

    ctx.fillStyle = BASE.sub;
    ctx.font = FONT(600, 12);
    const period = [dotDate(sec.periodStart), dotDate(sec.periodEnd)].filter(Boolean).join(' ~ ');
    if (period) { ctx.fillText(fitText(ctx, period, leftW - 10), PAD, ly + 6); ly += 17; }
    if (sec.venue) {
      ctx.fillStyle = BASE.muted;
      ctx.font = FONT(500, 11.5);
      ctx.fillText(fitText(ctx, sec.venue, leftW - 10), PAD, ly + 6);
      ly += 16;
    }

    ly += 12;
    const myCount = String(sec.myCount || 0);
    const rounds = String(sec.totalRounds || 0);
    ctx.fillStyle = BASE.ink;
    ctx.font = FONT(800, 50);
    ctx.fillText(myCount, PAD, ly + 40);
    const nw = ctx.measureText(myCount).width;
    ctx.fillStyle = pal.accent;
    ctx.font = FONT(700, 23);
    ctx.fillText(` / ${rounds}`, PAD + nw + 2, ly + 40);
    ctx.fillStyle = BASE.muted;
    ctx.font = FONT(600, 10);
    ctx.fillText('내 관람 횟수 / 전체 공연 회차수', PAD, ly + 58);
    ly += 72;

    /* ── 좌석배치도 ──
       상·하 배치면 오른쪽 위에, 좌·우 배치면 왼쪽 정보 아래에 놓는다(겹치지 않게) */
    const mapX = stacked ? W * 0.46 : PAD;
    const mapW = stacked ? W * 0.5 : W * 0.5 - PAD - 10;
    let my = stacked ? top + 4 : ly + 16;
    if (sec.layout && sec.layout.curve) {
      my += drawCurvedMap(ctx, sec.layout, sec.marks, { x: mapX, y: my, width: mapW, pal });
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
    if (sec.layout) { drawLegend(ctx, mapX, my + 10, pal); my += 34; }

    /* ── 배우 카드 ── */
    let cy2 = stacked ? top + plan.topH : top + 4;
    const castX = stacked ? PAD : W * 0.5 + 6;
    const castW = stacked ? W - PAD * 2 : W * 0.5 - PAD - 6;
    if (group && blocks.length) {
      for (const blk of blocks) {
        cy2 += drawRoleHeader(ctx, blk.role, castX, cy2, castW, pal);
        cy2 += 4;
        const rowW = Math.min(blk.rows.length, cols) * (cardW + 10) - 10;
        const rowX = castX + Math.max(0, (castW - rowW) / 2);
        blk.rows.forEach((row, idx) => {
          const col = idx % cols;
          const line = Math.floor(idx / cols);
          drawPhotoCard(ctx, {
            x: rowX + col * (cardW + 10),
            y: cy2 + line * (cardH + 10),
            w: cardW, h: cardH,
            name: row.name, count: row.count, total: row.total,
            img: row.photo ? photoCache.get(row.photo) : null, pal,
          });
        });
        cy2 += Math.ceil(blk.rows.length / cols) * (cardH + 10) + 10;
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
