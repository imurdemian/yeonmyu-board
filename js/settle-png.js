/* =========================================================================
   연뮤 정산판 v2 — 좌석 정산표 PNG (42차 · 〈사의찬미〉 스타일 2단 카드)
   -------------------------------------------------------------------------
   막대 그래프를 없애고 **가로 2단 정산표 카드**로 그린다.

     · 왼쪽: 작품명 · 공연기간 · 공연장 / `내 관람 횟수 / 전체 공연 회차수`(크게)
             / 공식 좌석배치도(관람 횟수별 1회·2회·3회·4회 이상 색 구분) + 범례
     · 오른쪽: 배역별 구역(배역명 + 구분선) 아래 배우 프로필 사진 카드 그리드
               카드마다 사진 · 이름 · `내 관람 횟수 / 그 배우 전체 출연 회차수`
     · 절대 넣지 않는 것: 예매번호 · 예매자 · 연락처 · 금액 · 내역서 사진 · 후기
   ========================================================================= */

import { rowText, curvedSeats } from './seatmap.js';

const W = 820;              // 논리 폭 (×2 로 그려 1640px)
const SCALE = 2;
const PAD = 36;
const LEFT_W = 300;         // 왼쪽(작품 정보 + 좌석배치도) 폭
const COL_GAP = 30;
const RIGHT_X = PAD + LEFT_W + COL_GAP;
const RIGHT_W = W - PAD - RIGHT_X;

const C = {
  bg: '#f3f5f2',
  bg2: '#e9eee9',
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
  cardBg: '#ffffff',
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

/* ── 좌석배치도 ───────────────────────────────────────────────────────
   관람 횟수(1·2·3·4회 이상)로 칸 색을 달리한다. 배치도가 없는 작품은
   앉은 좌석 글자를 카드로 늘어놓는다(seatTexts). */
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
  const cell = Math.max(4.5, Math.min(9.5, avail / Math.max(1, maxUnits)));
  const rowH = Math.max(6, cell * 1.34);
  const height = 20 + floors * 13 + rows * rowH + gaps * (rowH * 0.5) + 8;
  return { cell, rowH, height };
}

function drawSeatMap(ctx, layout, marks, { x, y, width }) {
  const { cell, rowH } = seatMapGeometry(layout, width);
  const left = x;
  const labelW = 18;
  const gridW = width - labelW - 4;
  let cy = y + 4;
  ctx.textAlign = 'center';
  for (const floor of layout.floors) {
    /* 층 이름 */
    ctx.fillStyle = C.muted;
    ctx.font = FONT(700, 8.5);
    ctx.textAlign = 'left';
    ctx.fillText(floor.label, left, cy + 8);
    cy += 12;
    for (const row of floor.rows) {
      if (row.gapRow) { cy += rowH * 0.5; continue; }
      const units = row.cells.reduce((s, c) => s + (c.gap != null ? c.gap : 1), 0);
      const w = units * cell;
      let cx = left + labelW + Math.max(0, (gridW - w) / 2);
      ctx.fillStyle = C.muted;
      ctx.font = FONT(600, 7);
      ctx.textAlign = 'right';
      ctx.fillText(rowText(row.label), left + labelW - 3, cy + cell * 0.88);
      for (const c of row.cells) {
        if (c.gap != null) { cx += c.gap * cell; continue; }
        const key = layout.key(floor.label, row.label, c);
        const mark = marks && marks.get(key);
        const n = mark ? ((mark.recs && mark.recs.length) || 1) : 0;
        ctx.fillStyle = n >= 4 ? C.visit4 : n === 3 ? C.visit3 : n === 2 ? C.visit2 : n === 1 ? C.visit1 : C.seat;
        const size = Math.max(2.4, cell - 1.6);
        roundRect(ctx, cx, cy, size, Math.max(2.4, cell * 0.86), 1.6);
        ctx.fill();
        cx += cell;
      }
      cy += rowH;
    }
  }
  return 20 + layout.floors.length * 12 + layout.floors.reduce((s, f) => s + f.rows.length, 0) * rowH;
}

/* 44차 — 원형·3면·부채꼴 극장: 각도·반지름 좌표(화면과 같은 `curvedSeats` 엔진) */
function curvedMapGeometry(layout, width) {
  const geo = curvedSeats(layout);
  if (!geo) return null;
  return { geo, height: Math.round(width * geo.aspect) + 18 };
}

function drawCurvedMap(ctx, layout, marks, { x, y, width }) {
  const built = curvedMapGeometry(layout, width);
  if (!built) return 0;
  const { geo } = built;
  const h = built.height - 18;
  /* STAGE 막대 */
  const stageW = width * 0.6;
  ctx.fillStyle = C.stage;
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
    const size = Math.max(3.6, Math.min(9, seat.size * width * 1.55));
    const mark = marks && marks.get(seat.key);
    const n = mark ? ((mark.recs && mark.recs.length) || 1) : 0;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate((seat.rot * Math.PI) / 180);
    ctx.fillStyle = n >= 4 ? C.visit4 : n === 3 ? C.visit3 : n === 2 ? C.visit2 : n === 1 ? C.visit1 : C.seat;
    roundRect(ctx, -size / 2, -size / 2, size, size, Math.min(2, size / 3));
    ctx.fill();
    ctx.restore();
  }
  /* 구역 이름 */
  ctx.fillStyle = C.muted;
  ctx.font = FONT(800, 9);
  ctx.textAlign = 'center';
  for (const z of (geo.zoneLabels || [])) {
    ctx.fillText(z.zone, x + z.x * width, top + z.y * h + 3);
  }
  ctx.textAlign = 'left';
  return built.height;
}

function drawLegend(ctx, x, y) {
  const items = [['1회', C.visit1], ['2회', C.visit2], ['3회', C.visit3], ['4회 이상', C.visit4]];
  let cx = x;
  ctx.font = FONT(600, 9);
  for (const [label, color] of items) {
    ctx.fillStyle = color;
    roundRect(ctx, cx, y, 10, 10, 3);
    ctx.fill();
    ctx.fillStyle = C.sub;
    ctx.textAlign = 'left';
    ctx.fillText(label, cx + 14, y + 9);
    cx += 16 + ctx.measureText(label).width + 14;
  }
}

/* ── 이미지 프리로드 ─────────────────────────────────────────────── */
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

function drawPhotoCard(ctx, { x, y, w, h, name, count, total, img }) {
  const r = 10;
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  /* 사진 또는 기본 카드 */
  if (img) {
    const ir = img.width / img.height;
    const cr = w / h;
    let dw = w, dh = h, dx = x, dy = y;
    if (ir > cr) { dh = h; dw = h * ir; dx = x - (dw - w) / 2; } else { dw = w; dh = w / ir; dy = y - (dh - h) / 2; }
    ctx.drawImage(img, dx, dy, dw, dh);
  } else {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#f0f2ee');
    g.addColorStop(1, '#dfe4dc');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(93,97,89,0.55)';
    ctx.font = FONT(800, 26);
    ctx.textAlign = 'center';
    ctx.fillText(String(name || '?').slice(0, 1), x + w / 2, y + h / 2 - 10);
  }
  /* 아래쪽 그라데이션 — 이름·횟수 가독 */
  const grad = ctx.createLinearGradient(x, y + h * 0.45, x, y + h);
  grad.addColorStop(0, 'rgba(10,12,10,0)');
  grad.addColorStop(1, 'rgba(10,12,10,0.78)');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y + h * 0.45, w, h * 0.55);
  /* 이름 — 카드 왼쪽 아래에서 위로 세로쓰기(아래 횟수 줄을 피해 띄운다) */
  ctx.save();
  ctx.translate(x + 13, y + h - 32);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#ffffff';
  ctx.font = FONT(700, 12);
  ctx.textAlign = 'left';
  ctx.fillText(fitText(ctx, name, h - 66), 0, 0);
  ctx.restore();
  /* 관람 횟수 / 전체 출연 회차 */
  ctx.textAlign = 'right';
  const tail = ` / ${total || '-'}`;
  ctx.font = FONT(700, 12);
  const tailW = ctx.measureText(tail).width;
  ctx.font = FONT(800, 20);
  const countW = ctx.measureText(String(count)).width;
  const rightEdge = x + w - 9;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(count), rightEdge - tailW, y + h - 9);
  ctx.font = FONT(700, 12);
  ctx.fillStyle = 'rgba(255,255,255,0.86)';
  ctx.fillText(tail, rightEdge, y + h - 9);
  ctx.restore();
  ctx.textAlign = 'left';
}

/* 배역 머리표 — 가운데 이름, 양옆 가는 선 */
function drawRoleHeader(ctx, role, x, y, width) {
  ctx.font = FONT(800, 13);
  ctx.textAlign = 'center';
  const label = role || '출연진';
  const tw = ctx.measureText(label).width;
  const cx = x + width / 2;
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y + 9.5);
  ctx.lineTo(cx - tw / 2 - 10, y + 9.5);
  ctx.moveTo(cx + tw / 2 + 10, y + 9.5);
  ctx.lineTo(x + width, y + 9.5);
  ctx.stroke();
  ctx.fillStyle = C.ink;
  ctx.fillText(label, cx, y + 14);
  ctx.textAlign = 'left';
  return 30;
}

function drawEmptyNote(ctx, text, x, y, width) {
  ctx.fillStyle = C.muted;
  ctx.font = FONT(500, 11.5);
  ctx.textAlign = 'left';
  ctx.fillText(fitText(ctx, text, width), x, y + 10);
  return 22;
}

/* ── 본체 ─────────────────────────────────────────────────────────── */
export async function drawSettlePNG(model) {
  const groups = Array.isArray(model.castGroups) ? model.castGroups : [];
  const sections = Array.isArray(model.sections) ? model.sections : [];

  /* 사진 미리 읽기 */
  const photoCache = new Map();
  const want = [];
  for (const g of groups) for (const r of g.rows) if (r.photo && !photoCache.has(r.photo)) { photoCache.set(r.photo, null); want.push(r.photo); }
  await Promise.all(want.map(async (src) => { photoCache.set(src, await loadImage(src)); }));

  /* ── 높이 계산 ───────────────────────────────────────────── */
  const cardW = Math.floor((RIGHT_W - 3 * 10) / 4);
  const cardH = Math.round(cardW * 1.33);
  let total = 92 + 26;   /* 머리글 */
  const plans = [];
  for (let i = 0; i < sections.length; i += 1) {
    const sec = sections[i];
    const group = groups[i];
    const measure = document.createElement('canvas').getContext('2d');
    measure.font = FONT(800, 27);
    const titleLines = wrapLines(measure, sec.title, LEFT_W, 2);
    let leftH = titleLines.length * 32 + 8 + 18 + 12;
    leftH += 74;                                   /* 내 관람 횟수 / 전체 회차 */
    const curved = sec.layout && sec.layout.curve ? curvedMapGeometry(sec.layout, LEFT_W) : null;
    const geo = sec.layout ? (curved || seatMapGeometry(sec.layout, LEFT_W)) : { height: 0 };
    if (sec.layout) leftH += 18 + geo.height + 26;  /* STAGE + 배치도 + 범례 */
    else leftH += 18 + Math.min(6, (sec.seatTexts || []).length) * 16 + 22;

    let rightH = 0;
    if (group) {
      const byRole = [];
      for (const row of group.rows) {
        const last = byRole[byRole.length - 1];
        if (!last || last.role !== row.role) byRole.push({ role: row.role, rows: [row] });
        else last.rows.push(row);
      }
      for (const blk of byRole) {
        const nRows = Math.ceil(blk.rows.length / 4);
        rightH += 30 + 4 + nRows * (cardH + 10) + 10;
      }
    } else {
      rightH = 30;
    }
    const h = Math.max(leftH, rightH) + 34;
    plans.push({ sec, group, titleLines, h, geo });
    total += h;
  }
  total += 30;
  const H = Math.max(360, total);

  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext('2d');
  ctx.scale(SCALE, SCALE);

  /* 배경 */
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, C.bg);
  bg.addColorStop(1, C.bg2);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  /* 머리글 */
  ctx.fillStyle = C.accent;
  ctx.font = FONT(800, 13);
  ctx.textAlign = 'left';
  ctx.fillText('연뮤 정산판', PAD, 40);
  ctx.fillStyle = C.muted;
  ctx.font = FONT(500, 11);
  ctx.textAlign = 'right';
  ctx.fillText(model.stamp || '', W - PAD, 40);
  ctx.textAlign = 'left';
  ctx.strokeStyle = C.line;
  ctx.beginPath();
  ctx.moveTo(PAD, 52);
  ctx.lineTo(W - PAD, 52);
  ctx.stroke();

  let y = 76;
  for (const plan of plans) {
    const { sec, group, titleLines, h } = plan;
    const top = y;
    /* ── 왼쪽: 작품 정보 ─────────────────────────────── */
    let ly = top + 4;
    ctx.fillStyle = C.ink;
    ctx.font = FONT(800, 27);
    ctx.textAlign = 'left';
    titleLines.forEach((line, i) => ctx.fillText(line, PAD, ly + 24 + i * 32));
    ly += 24 + titleLines.length * 32;

    ctx.fillStyle = C.sub;
    ctx.font = FONT(600, 12);
    const period = [dotDate(sec.periodStart), dotDate(sec.periodEnd)].filter(Boolean).join(' ~ ');
    if (period) { ctx.fillText(fitText(ctx, period, LEFT_W), PAD, ly + 6); ly += 17; }
    if (sec.venue) {
      ctx.fillStyle = C.muted;
      ctx.font = FONT(500, 11.5);
      ctx.fillText(fitText(ctx, sec.venue, LEFT_W), PAD, ly + 6);
      ly += 16;
    }

    /* 내 관람 횟수 / 전체 공연 회차수 */
    ly += 14;
    const myCount = String(sec.myCount || 0);
    const rounds = String(sec.totalRounds || 0);
    ctx.fillStyle = C.ink;
    ctx.font = FONT(800, 52);
    ctx.fillText(myCount, PAD, ly + 42);
    const nw = ctx.measureText(myCount).width;
    ctx.fillStyle = C.muted;
    ctx.font = FONT(700, 24);
    ctx.fillText(` / ${rounds}`, PAD + nw + 2, ly + 42);
    ctx.fillStyle = C.muted;
    ctx.font = FONT(600, 10);
    ctx.fillText('내 관람 횟수 / 전체 공연 회차수', PAD, ly + 62);
    ly += 78;

    /* ── 좌석배치도 ─────────────────────────────────── */
    if (sec.layout && sec.layout.curve) {
      /* 곡선·3면 극장 — 곡선 엔진이 STAGE 막대까지 그린다 */
      const used = drawCurvedMap(ctx, sec.layout, sec.marks, { x: PAD, y: ly, width: LEFT_W });
      ly += used + 6;
      drawLegend(ctx, PAD, ly);
      ly += 24;
    } else if (sec.layout) {
      /* STAGE 막대 */
      ctx.fillStyle = C.stage;
      roundRect(ctx, PAD, ly, LEFT_W, 16, 4);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = FONT(700, 9);
      ctx.textAlign = 'center';
      ctx.fillText('STAGE', PAD + LEFT_W / 2, ly + 11.5);
      ctx.textAlign = 'left';
      ly += 24;
      drawSeatMap(ctx, sec.layout, sec.marks, { x: PAD, y: ly, width: LEFT_W });
      ly += seatMapGeometry(sec.layout, LEFT_W).height + 6;
      drawLegend(ctx, PAD, ly);
      ly += 24;
    } else {
      ctx.fillStyle = C.sub;
      ctx.font = FONT(700, 10.5);
      ctx.fillText('앉은 좌석', PAD, ly + 8);
      ly += 18;
      ctx.font = FONT(500, 10.5);
      const texts = (sec.seatTexts || []).slice(0, 6);
      if (!texts.length) { ctx.fillStyle = C.muted; ctx.fillText('좌석 기록이 없어요.', PAD, ly + 8); ly += 16; }
      for (const t of texts) {
        ctx.fillStyle = C.sub;
        ctx.fillText(fitText(ctx, t, LEFT_W), PAD, ly + 8);
        ly += 16;
      }
      ctx.fillStyle = C.muted;
      ctx.font = FONT(500, 9);
      ctx.fillText('이 공연장은 공식 좌석배치도가 없어 좌석 이름으로 적었어요.', PAD, ly + 10);
      ly += 20;
    }

    /* ── 오른쪽: 배역별 배우 카드 ───────────────────── */
    let ry = top + 4;
    ctx.strokeStyle = C.line;
    if (group && group.rows.length) {
      const byRole = [];
      for (const row of group.rows) {
        const last = byRole[byRole.length - 1];
        if (!last || last.role !== row.role) byRole.push({ role: row.role, rows: [row] });
        else last.rows.push(row);
      }
      for (const blk of byRole) {
        ry += drawRoleHeader(ctx, blk.role, RIGHT_X, ry, RIGHT_W);
        ry += 4;
        blk.rows.forEach((row, idx) => {
          const col = idx % 4;
          const line = Math.floor(idx / 4);
          drawPhotoCard(ctx, {
            x: RIGHT_X + col * (cardW + 10),
            y: ry + line * (cardH + 10),
            w: cardW, h: cardH,
            name: row.name, count: row.count, total: row.total,
            img: row.photo ? photoCache.get(row.photo) : null,
          });
        });
        ry += Math.ceil(blk.rows.length / 4) * (cardH + 10) + 10;
      }
    } else {
      ry += drawEmptyNote(ctx, '출연진 정보가 아직 없어요 — 공연정보에서 회차 출연진을 채우면 배우별 카드가 그려져요.', RIGHT_X, ry, RIGHT_W);
    }

    /* 구역 구분선 */
    ctx.strokeStyle = C.line;
    ctx.beginPath();
    ctx.moveTo(PAD, top + h - 14);
    ctx.lineTo(W - PAD, top + h - 14);
    ctx.stroke();
    y = top + h;
  }

  /* 꼬리말 — 개인정보 없음 안내 */
  ctx.fillStyle = C.muted;
  ctx.font = FONT(500, 9.5);
  ctx.textAlign = 'left';
  ctx.fillText('예매번호 · 예매자 · 연락처 · 금액 없이 만든 좌석 정산표', PAD, Math.min(H - 16, y + 22));
  ctx.textAlign = 'right';
  ctx.fillText('연뮤 정산판', W - PAD, Math.min(H - 16, y + 22));
  ctx.textAlign = 'left';

  return {
    canvas,
    dataUrl: canvas.toDataURL('image/png'),
    width: canvas.width,
    height: canvas.height,
  };
}

export function canvasToBlob(canvas) {
  return new Promise((resolve) => {
    if (!canvas) { resolve(null); return; }
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}
