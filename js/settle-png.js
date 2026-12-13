/* =========================================================================
   연뮤 정산판 v2 — 정산 이미지(PNG) 생성 (4단계)
   -------------------------------------------------------------------------
   HTML5 Canvas 로 정산 요약 한 장을 그린다.

   · 들어가는 것: 기간·작품, 관람 횟수, 총 지출, 평균, 작품별 분포,
     권종·할인, 좌석표 마킹(또는 좌석 요약), 기준일
   · 절대 넣지 않는 것: 예매번호 · 예매자 이름 · 연락처 4자리 · 내역서 사진 ·
     후기/메모 — 불특정 다수(SNS)에 그대로 공유할 수 있게 하기 위해서다.
   ========================================================================= */

import { rowText } from './seatmap.js';

const W = 540;          // 논리 폭 (×2 로 그려 1080px)
const PAD = 34;
const SCALE = 2;

const C = {
  bg: '#f5f4ef',
  card: '#ffffff',
  ink: '#1b1a16',
  sub: '#67645a',
  muted: '#8d887b',
  line: '#e4e2d7',
  accent: '#3b5bdb',
  accentSoft: '#edf1ff',
  gold: '#a9791f',
  goldSoft: '#fbf2df',
  emptySeat: '#e8e7de',
  done: '#3b5bdb',
  soon: '#d9a13b',
};

const FONT = (weight, size) => `${weight} ${size}px "Noto Sans KR","Pretendard","Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif`;
const money = (n) => `${Number(n || 0).toLocaleString('ko-KR')}원`;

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
  let t = String(text);
  if (ctx.measureText(t).width <= maxW) return t;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t}…`;
}

/* 좌석표 그리기 — 배치도의 칸을 그대로 그린다 (표시된 좌석만 색을 채운다) */
function drawSeatMap(ctx, layout, marks, { x, y, width }) {
  const unitsOf = (row) => row.cells.reduce((s, c) => s + (c.gap != null ? c.gap : 1), 0);
  const items = [];
  let maxUnits = 1;
  for (const floor of layout.floors) {
    items.push({ type: 'floor', label: floor.label });
    for (const row of floor.rows) {
      if (row.gapRow) { items.push({ type: 'gap' }); continue; }
      maxUnits = Math.max(maxUnits, unitsOf(row));
      items.push({ type: 'row', row, floor: floor.label });
    }
  }
  const avail = Math.min(width, 436);
  const cell = Math.min(8.6, (avail - 20) / maxUnits);
  const rowH = Math.max(6, cell * 1.32);
  const left = x + (width - avail) / 2;
  const gridX = left + 19;
  const gridW = avail - 19;
  let cy = y;
  for (const item of items) {
    if (item.type === 'floor') {
      cy += 1;
      ctx.fillStyle = C.muted;
      ctx.font = FONT(700, 8.5);
      ctx.textAlign = 'left';
      ctx.fillText(item.label, left, cy + 8);
      cy += 12;
      continue;
    }
    if (item.type === 'gap') { cy += rowH * 0.55; continue; }
    const { row, floor } = item;
    const w = unitsOf(row) * cell;
    let cx = gridX + (gridW - w) / 2;
    ctx.fillStyle = C.muted;
    ctx.font = FONT(600, 7.5);
    ctx.textAlign = 'right';
    ctx.fillText(rowText(row.label), gridX - 4, cy + cell * 0.85);
    ctx.textAlign = 'left';
    for (const c of row.cells) {
      if (c.gap != null) { cx += c.gap * cell; continue; }
      const key = layout.key(floor, row.label, c);
      const mark = marks.get(key);
      const size = Math.max(2, cell - 2);
      ctx.fillStyle = mark ? (mark === 'done' ? C.done : C.soon) : C.emptySeat;
      roundRect(ctx, cx + 0.5, cy + 0.6, size, size, size * 0.3);
      ctx.fill();
      cx += cell;
    }
    cy += rowH;
  }
  return { height: cy - y, cell, rowH };
}

/* ── 본체 ─────────────────────────────────────────────────────────── */
export function drawSettlePNG(model) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const H = 900; // 임시 높이(그리는 동안 늘려 잡는다)
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  ctx.scale(SCALE, SCALE);

  const draw = (height) => {
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, height);
    /* 위쪽 띠 */
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 0, W, 4);
    let y = PAD;

    /* 머리 */
    ctx.fillStyle = C.accent;
    ctx.font = FONT(700, 11);
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('연뮤 정산판', PAD, y + 2);
    ctx.fillStyle = C.muted;
    ctx.font = FONT(500, 11);
    ctx.textAlign = 'right';
    ctx.fillText(model.stamp, W - PAD, y + 2);
    ctx.textAlign = 'left';
    y += 22;

    ctx.fillStyle = C.ink;
    ctx.font = FONT(800, 30);
    ctx.fillText('관극 정산', PAD, y + 22);
    y += 34;

    ctx.fillStyle = C.sub;
    ctx.font = FONT(600, 13);
    ctx.fillText(fitText(ctx, model.periodLabel, W - PAD * 2), PAD, y + 10);
    if (model.showLabel && model.showLabel !== '전체 작품') {
      y += 19;
      ctx.fillStyle = C.muted;
      ctx.font = FONT(500, 12);
      ctx.fillText(fitText(ctx, model.showLabel, W - PAD * 2), PAD, y + 8);
    }
    y += 30;

    /* 숫자 카드 3개 */
    const gap = 8;
    const boxW = (W - PAD * 2 - gap * 2) / 3;
    const boxes = [
      ['관람', `${model.count}`, '회'],
      ['총 지출', `${Number(model.total || 0).toLocaleString('ko-KR')}`, '원'],
      ['회차 평균', `${Number(model.average || 0).toLocaleString('ko-KR')}`, '원'],
    ];
    const boxH = 66;
    boxes.forEach(([label, value, unit], i) => {
      const bx = PAD + i * (boxW + gap);
      ctx.fillStyle = C.card;
      roundRect(ctx, bx, y, boxW, boxH, 12);
      ctx.fill();
      ctx.strokeStyle = C.line;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = C.muted;
      ctx.font = FONT(600, 10.5);
      ctx.textAlign = 'left';
      ctx.fillText(label, bx + 12, y + 19);
      ctx.fillStyle = C.ink;
      ctx.font = FONT(800, 18);
      ctx.fillText(value, bx + 12, y + 45);
      const vw = ctx.measureText(value).width;
      ctx.fillStyle = C.sub;
      ctx.font = FONT(600, 10);
      ctx.fillText(unit, bx + 12 + vw + 3, y + 45);
    });
    y += boxH + 14;

    if (model.plannedCount > 0) {
      ctx.fillStyle = C.muted;
      ctx.font = FONT(500, 10.5);
      ctx.fillText(`관람 예정 ${model.plannedCount}건 · ${money(model.plannedAmount)}은 확정 지출에서 제외`, PAD, y + 8);
      y += 18;
    }

    /* 작품별 분포 */
    const shows = model.byShow || [];
    if (shows.length) {
      y += 6;
      ctx.fillStyle = C.ink;
      ctx.font = FONT(700, 13);
      ctx.fillText('작품별 지출', PAD, y + 12);
      ctx.fillStyle = C.muted;
      ctx.font = FONT(500, 10.5);
      ctx.textAlign = 'right';
      ctx.fillText(`${shows.length}작품`, W - PAD, y + 12);
      ctx.textAlign = 'left';
      y += 24;
      const maxTotal = Math.max(...shows.map((s) => s.total), 1);
      for (const s of shows.slice(0, 7)) {
        ctx.fillStyle = C.ink;
        ctx.font = FONT(600, 11.5);
        ctx.fillText(fitText(ctx, s.title, W - PAD * 2 - 150), PAD, y + 10);
        ctx.fillStyle = C.sub;
        ctx.font = FONT(600, 10.5);
        ctx.textAlign = 'right';
        ctx.fillText(`${s.count}회 · ${money(s.total)}`, W - PAD, y + 10);
        ctx.textAlign = 'left';
        y += 15;
        const barW = W - PAD * 2;
        ctx.fillStyle = C.emptySeat;
        roundRect(ctx, PAD, y, barW, 5, 2.5);
        ctx.fill();
        const w = Math.max(3, barW * (s.total / maxTotal));
        ctx.fillStyle = C.accent;
        roundRect(ctx, PAD, y, w, 5, 2.5);
        ctx.fill();
        ctx.fillStyle = C.muted;
        ctx.font = FONT(500, 9.5);
        ctx.textAlign = 'right';
        ctx.fillText(`${Math.round(s.share * 100)}%`, W - PAD, y + 15);
        ctx.textAlign = 'left';
        y += 22;
      }
      if (shows.length > 7) {
        ctx.fillStyle = C.muted;
        ctx.font = FONT(500, 10);
        ctx.fillText(`외 ${shows.length - 7}작품`, PAD, y + 9);
        y += 16;
      }
    }

    /* 권종·할인 */
    const tickets = (model.byTicket || []).filter((t) => t.label).slice(0, 4);
    if (tickets.length) {
      y += 4;
      ctx.fillStyle = C.ink;
      ctx.font = FONT(700, 12);
      ctx.fillText('권종 · 할인', PAD, y + 10);
      y += 18;
      let cx = PAD;
      ctx.font = FONT(600, 10);
      for (const t of tickets) {
        const text = `${fitText(ctx, t.label, 150)} ${t.count}회`;
        const tw = ctx.measureText(text).width + 16;
        if (cx + tw > W - PAD) break;
        ctx.fillStyle = C.accentSoft;
        roundRect(ctx, cx, y, tw, 20, 10);
        ctx.fill();
        ctx.fillStyle = C.accent;
        ctx.fillText(text, cx + 8, y + 13.5);
        cx += tw + 6;
      }
      y += 28;
    }

    /* 좌석 */
    y += 4;
    ctx.fillStyle = C.line;
    ctx.fillRect(PAD, y, W - PAD * 2, 1);
    y += 18;
    ctx.fillStyle = C.ink;
    ctx.font = FONT(700, 12);
    ctx.fillText('좌석', PAD, y + 10);
    ctx.fillStyle = C.muted;
    ctx.font = FONT(500, 9.5);
    ctx.textAlign = 'right';
    ctx.fillText(model.seatNote || '', W - PAD, y + 10);
    ctx.textAlign = 'left';
    y += 20;

    if (model.seatMap) {
      const marks = new Map(model.seatMap.marks);
      const box = drawSeatMap(ctx, model.seatMap.layout, marks, { x: PAD, y, width: W - PAD * 2 });
      y += box.height + 8;
      /* 범례 */
      ctx.font = FONT(500, 9.5);
      let lx = PAD;
      const legend = [['done', '관람 완료'], ['soon', '관람 예정']];
      for (const [kind, label] of legend) {
        ctx.fillStyle = kind === 'done' ? C.done : C.soon;
        roundRect(ctx, lx, y + 1, 8, 8, 2);
        ctx.fill();
        ctx.fillStyle = C.sub;
        ctx.fillText(label, lx + 12, y + 9);
        lx += 12 + ctx.measureText(label).width + 14;
      }
      y += 20;
      if (model.seatMap.seats.length) {
        ctx.fillStyle = C.sub;
        ctx.font = FONT(500, 9.5);
        const text = model.seatMap.seats.slice(0, 6).join(' · ') + (model.seatMap.seats.length > 6 ? ` 외 ${model.seatMap.seats.length - 6}석` : '');
        /* 두 줄까지 감싼다 */
        const words = text.split(' · ');
        let line = '';
        for (const w of words) {
          const next = line ? `${line} · ${w}` : w;
          if (ctx.measureText(next).width > W - PAD * 2) {
            ctx.fillText(line, PAD, y + 8);
            y += 13;
            line = w;
          } else line = next;
        }
        if (line) { ctx.fillText(line, PAD, y + 8); y += 13; }
      }
    } else {
      const rows = model.seatList || [];
      if (!rows.length) {
        ctx.fillStyle = C.muted;
        ctx.font = FONT(500, 10.5);
        ctx.fillText('등록된 좌석이 없어요.', PAD, y + 10);
        y += 18;
      }
      for (const r of rows.slice(0, 8)) {
        ctx.fillStyle = C.ink;
        ctx.font = FONT(600, 11);
        ctx.fillText(fitText(ctx, r.title, 200), PAD, y + 10);
        ctx.fillStyle = C.sub;
        ctx.font = FONT(500, 10);
        ctx.textAlign = 'right';
        ctx.fillText(fitText(ctx, r.seats.join(' · '), W - PAD - 210), W - PAD, y + 10);
        ctx.textAlign = 'left';
        y += 17;
      }
      if (rows.length > 8) {
        ctx.fillStyle = C.muted;
        ctx.font = FONT(500, 10);
        ctx.fillText(`외 ${rows.length - 8}작품`, PAD, y + 9);
        y += 16;
      }
    }

    /* 꼬리 */
    y += 10;
    ctx.fillStyle = C.line;
    ctx.fillRect(PAD, y, W - PAD * 2, 1);
    y += 16;
    ctx.fillStyle = C.muted;
    ctx.font = FONT(500, 9.5);
    ctx.fillText('예매번호 · 예매자 · 연락처 없이 만든 정산 이미지', PAD, y + 8);
    ctx.textAlign = 'right';
    ctx.fillText('연뮤 정산판', W - PAD, y + 8);
    ctx.textAlign = 'left';
    y += 22;
    return Math.ceil(y + PAD * 0.6);
  };

  /* 내용 높이를 먼저 재고(넉넉히) 다시 그린다 */
  let height = draw(H);
  if (Math.abs(height - H) > 8) {
    canvas.height = height * SCALE;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(SCALE, SCALE);
    height = draw(height);
  }
  canvas.dataset.height = String(height);
  return {
    canvas,
    width: W * SCALE,
    height: height * SCALE,
    dataUrl: canvas.toDataURL('image/png'),
  };
}

export function canvasToBlob(canvas) {
  return new Promise((resolve) => {
    if (canvas.toBlob) canvas.toBlob((b) => resolve(b), 'image/png');
    else resolve(null);
  });
}
