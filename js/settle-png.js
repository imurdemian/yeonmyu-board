/* =========================================================================
   연뮤 정산판 v2 — 좌석 정산표 PNG 생성 (4단계 · 5차 수정)
   -------------------------------------------------------------------------
   HTML5 Canvas 로 `좌석 정산표` 한 장을 그린다. 지출 금액 목록이 아니라
   어느 자리에 앉았는지를 모바일·SNS에 그대로 공유할 수 있게 정리한다.

   · 들어가는 것: 기간·작품(선택 범위), 총 관람 횟수, 좌석 수, 관람 배우 수,
     **작품별** 공식 좌석배치도 마킹(배치도가 없는 작품은 좌석 텍스트 카드),
     앉은 좌석 목록, 작품별 전 캐스트 관람 횟수(0회 포함), 기준일
   · 절대 넣지 않는 것: 예매번호 · 예매자 이름 · 연락처 4자리 · 금액 ·
     내역서 사진 · 후기/메모 — 불특정 다수(SNS)에 그대로 공유할 수 있게 하기 위해서다.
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
  accentInk: '#2f4bb8',
  gold: '#a9791f',
  emptySeat: '#e8e7de',
  done: '#3b5bdb',
  soon: '#d9a13b',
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
  let t = String(text);
  if (ctx.measureText(t).width <= maxW) return t;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t}…`;
}

/* 글을 폭에 맞춰 여러 줄로 접는다 (좌석 목록·작품명) */
function wrapText(ctx, text, maxW, maxLines = 3) {
  const words = String(text || '').split(/(\s*·\s*|\s+)/).filter((w) => w && w.trim());
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line}${word}` : word;
    if (ctx.measureText(next).width > maxW) {
      if (line) lines.push(line.trim());
      line = word.trim();
      if (lines.length >= maxLines) break;
    } else line = next;
  }
  if (line && lines.length < maxLines) lines.push(line.trim());
  if (lines.length === maxLines) {
    const last = lines[maxLines - 1];
    if (ctx.measureText(last).width > maxW) lines[maxLines - 1] = fitText(ctx, last, maxW);
  }
  return lines;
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
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = C.accent;
    ctx.font = FONT(700, 11);
    ctx.textAlign = 'left';
    ctx.fillText('연뮤 정산판', PAD, y + 2);
    ctx.fillStyle = C.muted;
    ctx.font = FONT(500, 11);
    ctx.textAlign = 'right';
    ctx.fillText(model.stamp, W - PAD, y + 2);
    ctx.textAlign = 'left';
    y += 22;

    ctx.fillStyle = C.ink;
    ctx.font = FONT(800, 30);
    ctx.fillText('좌석 정산표', PAD, y + 22);
    y += 34;

    /* 선택 범위 — 기간 · 작품 */
    ctx.fillStyle = C.sub;
    ctx.font = FONT(600, 13);
    ctx.fillText(fitText(ctx, model.scope, W - PAD * 2), PAD, y + 10);
    y += 19;
    if (model.venue) {
      ctx.fillStyle = C.muted;
      ctx.font = FONT(500, 11.5);
      ctx.fillText(fitText(ctx, model.venue, W - PAD * 2), PAD, y + 8);
      y += 16;
    }
    y += 10;

    /* 숫자 카드 3개 — 총 관람 횟수 · 좌석 수 · 관람 배우 (금액은 넣지 않는다) */
    const gap = 8;
    const boxW = (W - PAD * 2 - gap * 2) / 3;
    const boxes = [
      ['총 관람', String(model.count), '회'],
      ['좌석', String(model.seatCount), '석'],
      ['관람 배우', String(model.castSeen || 0), model.castTotal ? `/ ${model.castTotal}명` : '명'],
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
      ctx.fillText(label, bx + 12, y + 19);
      ctx.fillStyle = C.ink;
      ctx.font = FONT(800, 22);
      ctx.fillText(value, bx + 12, y + 47);
      const vw = ctx.measureText(value).width;
      ctx.fillStyle = C.sub;
      ctx.font = FONT(600, 10.5);
      ctx.fillText(unit, bx + 12 + vw + 3, y + 47);
    });
    y += boxH + 16;

    if (!model.hasData) {
      ctx.fillStyle = C.muted;
      ctx.font = FONT(500, 11);
      ctx.fillText('이 기간·작품에는 실예매·양수 기록이 없어요.', PAD, y + 8);
      y += 20;
    }

    /* ── 좌석 ─────────────────────────────────────────────────── */
    ctx.fillStyle = C.line;
    ctx.fillRect(PAD, y, W - PAD * 2, 1);
    y += 18;
    ctx.fillStyle = C.ink;
    ctx.font = FONT(700, 13);
    const sections = model.sections || [];
    const mapSections = sections.filter((s) => s.layout && s.marks);
    ctx.fillText(mapSections.length ? '공식 좌석배치도' : '앉은 좌석', PAD, y + 10);
    ctx.fillStyle = C.muted;
    ctx.font = FONT(500, 9.5);
    ctx.textAlign = 'right';
    ctx.fillText(sections.length > 1
      ? `${sections.length}작품`
      : (sections.length ? (sections[0].venue || '') : ''), W - PAD, y + 10);
    ctx.textAlign = 'left';
    y += 22;

    if (!sections.length) {
      ctx.fillStyle = C.muted;
      ctx.font = FONT(500, 10.5);
      ctx.fillText('등록된 좌석이 없어요.', PAD, y + 10);
      y += 18;
    } else {
      /* 범례 — 배치도가 여러 개여도 색은 같으니 한 번만 */
      if (mapSections.length) {
        ctx.font = FONT(500, 9.5);
        let lx = PAD;
        for (const [kind, label] of [['done', '관람 완료'], ['soon', '관람 예정']]) {
          ctx.fillStyle = kind === 'done' ? C.done : C.soon;
          roundRect(ctx, lx, y + 1, 8, 8, 2);
          ctx.fill();
          ctx.fillStyle = C.sub;
          ctx.fillText(label, lx + 12, y + 9);
          lx += 12 + ctx.measureText(label).width + 14;
        }
        ctx.fillStyle = C.emptySeat;
        roundRect(ctx, lx, y + 1, 8, 8, 2);
        ctx.fill();
        ctx.fillStyle = C.sub;
        ctx.fillText('빈 좌석', lx + 12, y + 9);
        y += 19;
      }

      for (const sec of sections) {
        /* 작품이 여럿이면 배치도 섹션마다 작품명·공연장을 적는다.
           배치도가 없는 작품은 카드 안에 같은 정보를 넣으므로 머리를 따로 두지 않는다. */
        if (sections.length > 1 && sec.layout && sec.marks) {
          ctx.fillStyle = C.ink;
          ctx.font = FONT(700, 11.5);
          ctx.fillText(fitText(ctx, sec.title, W - PAD * 2 - 124), PAD, y + 10);
          if (sec.venue) {
            ctx.fillStyle = C.muted;
            ctx.font = FONT(500, 9);
            ctx.textAlign = 'right';
            ctx.fillText(fitText(ctx, sec.venue, 118), W - PAD, y + 10);
            ctx.textAlign = 'left';
          }
          y += 16;
        }

        if (sec.layout && sec.marks) {
          const box = drawSeatMap(ctx, sec.layout, new Map(sec.marks), { x: PAD, y, width: W - PAD * 2 });
          y += box.height + 7;
          const text = (sec.seats || []).concat(sec.extraSeats || []).join(' · ');
          if (text) {
            ctx.fillStyle = C.sub;
            ctx.font = FONT(500, 9.5);
            for (const line of wrapText(ctx, text, W - PAD * 2, 4)) {
              ctx.fillText(line, PAD, y + 8);
              y += 13;
            }
          }
          if ((sec.extraSeats || []).length) {
            ctx.fillStyle = C.muted;
            ctx.font = FONT(500, 8.5);
            ctx.fillText(`배치도에서 찾지 못한 좌석 ${sec.extraSeats.length}건은 글자로 적었어요.`, PAD, y + 7);
            y += 11;
          }
        } else {
          /* 공식 배치도가 없는 공연장 — 좌석 텍스트 요약 카드 */
          const text = (sec.seatTexts || []).join(' · ') || '좌석 미기재';
          const lines = wrapText(ctx, text, W - PAD * 2 - 24, 3);
          const h = 26 + lines.length * 13;
          ctx.fillStyle = C.card;
          roundRect(ctx, PAD, y, W - PAD * 2, h, 10);
          ctx.fill();
          ctx.strokeStyle = C.line;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = C.ink;
          ctx.font = FONT(700, 11);
          ctx.fillText(fitText(ctx, sec.title, W - PAD * 2 - (sections.length > 1 && sec.venue ? 150 : 24)), PAD + 11, y + 16);
          if (sections.length > 1 && sec.venue) {
            ctx.fillStyle = C.muted;
            ctx.font = FONT(500, 8.5);
            ctx.textAlign = 'right';
            ctx.fillText(fitText(ctx, sec.venue, 140), W - PAD - 11, y + 16);
            ctx.textAlign = 'left';
          }
          ctx.fillStyle = C.sub;
          ctx.font = FONT(500, 9.5);
          let ly = y + 28;
          for (const line of lines) {
            ctx.fillText(line, PAD + 11, ly);
            ly += 13;
          }
          y += h + 5;
        }
        y += 5;
      }
    }

    /* ── 배우별 관람 횟수 — 그 작품의 전 캐스트(0회 포함) ───────── */
    const castGroups = (model.castGroups || []).filter((g) => g.rows.length);
    if (castGroups.length) {
      y += 8;
      ctx.fillStyle = C.line;
      ctx.fillRect(PAD, y, W - PAD * 2, 1);
      y += 18;
      ctx.fillStyle = C.ink;
      ctx.font = FONT(700, 13);
      ctx.fillText('배우별 관람 횟수', PAD, y + 10);
      if (model.castTotal) {
        ctx.fillStyle = C.muted;
        ctx.font = FONT(500, 9.5);
        ctx.textAlign = 'right';
        ctx.fillText(`전 캐스트 ${model.castTotal}명 중 ${model.castSeen}명 관람`, W - PAD, y + 10);
        ctx.textAlign = 'left';
      }
      y += 18;

      for (const group of castGroups) {
        /* 작품이 여럿이면 작품마다 묶어서 */
        if (castGroups.length > 1) {
          ctx.fillStyle = C.accentInk;
          ctx.font = FONT(700, 11);
          ctx.fillText(fitText(ctx, group.title, W - PAD * 2 - 112), PAD, y + 12);
          ctx.fillStyle = C.muted;
          ctx.font = FONT(500, 9);
          ctx.textAlign = 'right';
          ctx.fillText(`전 캐스트 ${group.total}명 중 ${group.seen}명`, W - PAD, y + 12);
          ctx.textAlign = 'left';
          y += 18;
        }
        const maxCount = Math.max(1, ...group.rows.map((r) => r.count));
        const barsX = PAD + 92;
        const barsW = W - PAD - barsX - 46;
        let lastRole = null;
        let lastGender = null;
        const GENDER_TXT = { M: '남', F: '여' };
        for (const row of group.rows) {
          if (row.role && row.role !== lastRole) {
            ctx.fillStyle = C.muted;
            ctx.font = FONT(700, 8.5);
            ctx.fillText(row.role, PAD, y + 7);
            y += 11;
            lastRole = row.role;
            lastGender = null;
          }
          /* 41차 — 같은 배역에 남·여가 섞인 작품은 성별이 바뀔 때 이름 앞에 남·여 표시 */
          let nameX = PAD;
          if (row.roleMixed && row.gender) {
            if (row.gender !== lastGender) {
              ctx.fillStyle = C.accentInk;
              ctx.font = FONT(700, 8.5);
              ctx.fillText(GENDER_TXT[row.gender] || '', PAD, y + 9);
              nameX = PAD + 12;
              lastGender = row.gender;
            } else {
              nameX = PAD + 12;
            }
          } else if (lastGender) {
            nameX = PAD + 12;
          }
          const seenRow = row.count > 0;
          ctx.fillStyle = seenRow ? C.ink : C.muted;
          ctx.font = FONT(seenRow ? 600 : 500, 10.5);
          ctx.textAlign = 'left';
          ctx.fillText(fitText(ctx, row.name, 84 - (nameX - PAD)), nameX, y + 9);
          ctx.fillStyle = C.emptySeat;
          roundRect(ctx, barsX, y + 2, barsW, 6.5, 3.2);
          ctx.fill();
          if (seenRow) {
            ctx.fillStyle = C.accent;
            roundRect(ctx, barsX, y + 2, Math.max(3, barsW * (row.count / maxCount)), 6.5, 3.2);
            ctx.fill();
          }
          ctx.fillStyle = seenRow ? C.accentInk : C.muted;
          ctx.font = FONT(700, 9.5);
          ctx.textAlign = 'right';
          ctx.fillText(`${row.count}회`, W - PAD, y + 9);
          ctx.textAlign = 'left';
          y += 15;
        }
        y += 5;
      }
      if (model.castSeen < model.castTotal) {
        ctx.fillStyle = C.muted;
        ctx.font = FONT(500, 8.5);
        ctx.fillText('연한 회색 0회는 아직 보지 못한 배우예요.', PAD, y + 7);
        y += 12;
      }
    }

    /* 꼬리 */
    y += 10;
    ctx.fillStyle = C.line;
    ctx.fillRect(PAD, y, W - PAD * 2, 1);
    y += 16;
    ctx.fillStyle = C.muted;
    ctx.font = FONT(500, 9.5);
    ctx.fillText('예매번호 · 예매자 · 연락처 없이 만든 좌석 정산표', PAD, y + 8);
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
