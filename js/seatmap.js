/* =========================================================================
   연뮤 정산판 v2 — 공식 좌석배치도 데이터 (4단계)
   -------------------------------------------------------------------------
   좌석표는 열·번호를 임의로 만들지 않고 공식 계정·예매처가 올린 좌석배치도를
   그대로 옮긴다. 아래 배치도는 구 버전 정산판에서 검증해 쓰던 것을 그대로
   가져왔다(좌석 수·구역·열 나눔 동일).

     tom1      대학로 TOM 1관 (A~R열)                — 윌리엄과 윌리엄의 윌리엄들
     tom2      대학로 TOM 2관 (B·C·D구역 1~7열)      — 샤이닝
     cube      디큐브 링크아트센터 (1F 1~20열 · 2F 1~12열, A·B·C구역) — 스위니토드
     yes24_1   예스24 스테이지 1관 (1F A~N열 · 2F O~T열) — 나르치스와 골드문트
     chungmu   충무아트센터 중극장 블랙 (A·B·C구역 1~7열) — 인트라 무로스
     seokyeong NOL 서경스퀘어 스콘 1관 (A·B·C구역)     — 아가사
     yegreen   예그린씨어터 (A·B구역 1~10열)           — 사춘기
     shart     SH아트홀 (1층 A·B·C블록 · 2층 D·E블록)  — 수레바퀴 아래서

   배치도가 없는 공연장은 앱이 '구역/열/좌석 목록·빈도' 뷰로 대신 보여 준다.
   ========================================================================= */

/* ── 칸 만들기 도우미 ─────────────────────────────────────────────── */
const seat = (from, to, zone = null) => {
  const out = [];
  if (from <= to) for (let n = from; n <= to; n += 1) out.push(zone ? { num: n, zone } : { num: n });
  else for (let n = from; n >= to; n -= 1) out.push(zone ? { num: n, zone } : { num: n });
  return out;
};
const blank = (w = 1) => [{ gap: w }];
const aisle = (w = 1) => [{ gap: w, aisle: true }];
const gapRow = () => ({ gapRow: true, cells: [] });

/* ── 배치도 ───────────────────────────────────────────────────────── */

/* 대학로 TOM 1관 — A~R열 (1~5열 아래쪽, 6~8열 3분할, 9~18열 통로 2개, Q·R열 끝열 줄어듦) */
const tom1 = {
  id: 'tom1',
  name: '대학로 TOM 1관',
  match: /TOM\s*1\s*관|대학로\s*TOM/i,
  zoneNames: false,
  key: (floor, row, cell) => `${row}-${cell.num}`,
  pkey: (p) => `${p.row}-${p.num}`,
  floors: [{
    label: '1층',
    rows: [
      { label: 'A', cells: seat(1, 20) },
      { label: 'B', cells: [...blank(0.5), ...seat(1, 19), ...blank(0.5)] },
      { label: 'C', cells: seat(1, 20) },
      { label: 'D', cells: seat(1, 20) },
      { label: 'E', cells: [...blank(0.5), ...seat(1, 19), ...blank(0.5)] },
      gapRow(),
      { label: 'F', cells: [...blank(2), ...seat(1, 2), ...aisle(), ...seat(3, 14), ...aisle(), ...seat(15, 16), ...blank(2)] },
      { label: 'G', cells: [...blank(2), ...seat(1, 2), ...aisle(), ...seat(3, 14), ...aisle(), ...seat(15, 16), ...blank(2)] },
      { label: 'H', cells: [...blank(2), ...seat(1, 2), ...aisle(), ...seat(3, 14), ...aisle(), ...seat(15, 16), ...blank(2)] },
      { label: 'I', cells: [...seat(1, 4), ...aisle(), ...seat(5, 16), ...aisle(), ...seat(17, 20)] },
      { label: 'J', cells: [...seat(1, 4), ...aisle(), ...seat(5, 16), ...aisle(), ...seat(17, 20)] },
      gapRow(),
      { label: 'K', cells: [...seat(1, 4), ...aisle(), ...seat(5, 16), ...aisle(), ...seat(17, 20)] },
      { label: 'L', cells: [...seat(1, 4), ...aisle(), ...seat(5, 16), ...aisle(), ...seat(17, 20)] },
      { label: 'M', cells: [...seat(1, 4), ...aisle(), ...seat(5, 16), ...aisle(), ...seat(17, 20)] },
      { label: 'N', cells: [...seat(1, 4), ...aisle(), ...seat(5, 16), ...aisle(), ...seat(17, 20)] },
      { label: 'O', cells: [...seat(1, 4), ...aisle(), ...seat(5, 16), ...aisle(), ...seat(17, 20)] },
      { label: 'P', cells: [...seat(1, 4), ...aisle(), ...seat(5, 16), ...aisle(), ...seat(17, 20)] },
      { label: 'Q', cells: [...seat(1, 4), ...aisle(), ...seat(5, 15), ...blank(1), ...aisle(), ...seat(16, 19)] },
      { label: 'R', cells: [...seat(1, 4), ...aisle(), ...blank(12), ...seat(5, 8)] },
    ],
  }],
};

/* 대학로 TOM 2관 — C구역(정면) 1~6열 · B구역(좌)/D구역(우) 1~7열 */
const tom2Counts = { 1: 15, 2: 16, 3: 17, 4: 18, 5: 18, 6: 17 };
const tom2Side = { 1: 8, 2: 10, 3: 11, 4: 11, 5: 11, 6: 10, 7: 9 };
const tom2 = {
  id: 'tom2',
  name: '대학로 TOM 2관',
  match: /TOM\s*2\s*관|대학로\s*TOM\s*2/i,
  zoneNames: true,
  key: (floor, row, cell) => `${cell.zone}-${row}-${cell.num}`,
  pkey: (p) => `${p.zone}-${p.row}-${p.num}`,
  floors: [{
    label: '1층',
    rows: [
      ...[1, 2, 3, 4, 5, 6].map((r) => {
        const cnt = tom2Counts[r];
        const pad = Math.floor((18 - cnt) / 2);
        return { label: String(r), cells: [...blank(pad), ...seat(1, cnt, 'C'), ...blank(18 - cnt - pad)] };
      }),
      { label: 'B · D구역', gapRow: true, cells: [] },
      ...[1, 2, 3, 4, 5, 6, 7].map((r) => {
        const cnt = tom2Side[r];
        return {
          label: String(r),
          cells: [...blank(11 - cnt), ...seat(1, cnt, 'B'), ...aisle(2), ...seat(1, cnt, 'D'), ...blank(11 - cnt)],
        };
      }),
    ],
  }],
};

/* 디큐브 링크아트센터 — 1F 1~20열 · 2F 1~12열 (A·B·C구역) */
const cubeF1A = { 1: 4, 2: 6, 3: 6, 4: 7, 5: 7, 6: 8, 7: 9, 8: 9, 9: 10, 10: 11, 11: 11, 12: 12, 13: 13, 14: 12, 15: 12, 16: 12, 17: 12, 18: 12, 19: 12, 20: 7 };
const cubeF1C = { 1: 4, 2: 6, 3: 6, 4: 7, 5: 7, 6: 8, 7: 9, 8: 9, 9: 10, 10: 11, 11: 11, 12: 12, 13: 13, 14: 12, 15: 12, 16: 12, 17: 12, 18: 12, 19: 12, 20: 12 };
const cubeAC = (r) => (r === 1 ? 13 : r === 9 ? 12 : 14);
const cube = {
  id: 'cube',
  name: '디큐브 링크아트센터',
  match: /디큐브|D\s*CUBE/i,
  zoneNames: true,
  key: (floor, row, cell) => `${floor === '2층' ? '2F' : '1F'}-${cell.zone}-${row}-${cell.num}`,
  pkey: (p) => `${p.floor === '2' ? '2F' : '1F'}-${p.zone}-${p.row}-${p.num}`,
  floors: [
    {
      label: '1층',
      rows: Array.from({ length: 20 }, (_, i) => {
        const r = i + 1;
        const a = cubeF1A[r];
        const c = cubeF1C[r];
        const bCnt = r % 2 === 1 ? 15 : 16;
        return {
          label: String(r),
          cells: [
            ...blank(13 - a), ...seat(1, a, 'A'),
            ...aisle(),
            ...(bCnt === 15 ? blank(0.5) : []), ...seat(1, bCnt, 'B'), ...(bCnt === 15 ? blank(0.5) : []),
            ...aisle(),
            ...seat(1, c, 'C'), ...blank(13 - c),
          ],
        };
      }),
    },
    {
      label: '2층',
      rows: Array.from({ length: 12 }, (_, i) => {
        const r = i + 1;
        const ac = cubeAC(r);
        return {
          label: String(r),
          cells: [
            ...blank(14 - ac), ...seat(1, ac, 'A'),
            ...aisle(),
            ...seat(1, 15, 'B'),
            ...aisle(),
            ...seat(1, ac, 'C'), ...blank(14 - ac),
          ],
        };
      }),
    },
  ],
};

/* 예스24 스테이지 1관 — 1F A~N열 · 2F O~T열 */
const yes24f1 = [
  { r: 'A', l: [1, 4], m: [5, 15], mr: 1, rt: [16, 18], rr: 1 },
  { r: 'B', l: [1, 4], m: [5, 16], mr: 0, rt: [17, 19], rr: 1 },
  { r: 'C', l: [1, 4], m: [5, 15], mr: 1, rt: [16, 19], rr: 0 },
  { r: 'D', l: [1, 4], m: [5, 16], mr: 0, rt: [17, 20], rr: 0 },
  { r: 'E', l: [1, 4], m: [5, 15], mr: 1, rt: [16, 19], rr: 0 },
  { r: 'F', l: [1, 4], m: [5, 16], mr: 0, rt: [17, 20], rr: 0 },
  { r: 'G', l: [1, 4], m: [5, 15], mr: 1, rt: [16, 19], rr: 0 },
  { r: 'H', l: [1, 4], m: [5, 16], mr: 0, rt: [17, 20], rr: 0 },
  { r: 'I', l: [1, 4], m: [5, 16], mr: 0, rt: [17, 20], rr: 0 },
  { gap: true },
  { r: 'J', l: [1, 4], m: [5, 16], mr: 0, rt: [17, 19], rr: 1 },
  { r: 'K', l: [1, 4], m: [5, 16], mr: 0, rt: [17, 20], rr: 0 },
  { r: 'L', l: [1, 4], m: [5, 16], mr: 0, rt: [17, 20], rr: 0 },
  { r: 'M', l: [1, 4], m: [5, 16], mr: 0, rt: [17, 19], rr: 1 },
  { r: 'N', l: [1, 4], m: [5, 16], mr: 0, rt: [17, 21], rr: 0 },
];
const yes24f2 = [
  { r: 'O', cnt: 20, pad: 1 },
  { r: 'P', cnt: 21, pad: 0 },
  { r: 'Q', cnt: 16, pad: 2 },
  { r: 'R', cnt: 16, pad: 2 },
  { r: 'S', cnt: 16, pad: 2 },
  { r: 'T', cnt: 18, pad: 1 },
];
const yes24 = {
  id: 'yes24_1',
  name: '예스24 스테이지 1관',
  match: /예스\s*24\s*스테이지\s*1\s*관|예스24.*1관/i,
  zoneNames: false,
  key: (floor, row, cell) => `${row}-${cell.num}`,
  pkey: (p) => `${p.row}-${p.num}`,
  floors: [
    {
      label: '1층',
      rows: yes24f1.map((sp) => (sp.gap ? gapRow() : {
        label: sp.r,
        cells: [
          ...blank(sp.l[0] - 1), ...seat(sp.l[0], sp.l[1]), ...aisle(),
          ...seat(sp.m[0], sp.m[1]), ...blank(sp.mr || 0), ...aisle(),
          ...seat(sp.rt[0], sp.rt[1]), ...blank(sp.rr || 0),
        ],
      })),
    },
    {
      label: '2층',
      rows: yes24f2.map((sp) => ({
        label: sp.r,
        cells: [...blank(sp.pad), ...seat(1, sp.cnt)],
      })),
    },
  ],
};

/* 충무아트센터 중극장 블랙 — B구역(정면) 1~7열 · A구역(좌)/C구역(우) 1~7열 */
const chungmuB = [
  { r: 1, segs: [[1, 22]], padL: 6 },
  { r: 2, segs: [[1, 25]], padL: 4 },
  { r: 3, segs: [[1, 28]], padL: 3 },
  { r: 4, segs: [[1, 31]], padL: 1 },
  { r: 5, segs: [[1, 34]], padL: 0 },
  { r: 6, segs: [[1, 3], null, [26, 34]], padL: 0, gapW: 22 },
  { r: 7, segs: [[1, 2], null, [27, 34]], padL: 0, gapW: 24 },
];
const chungmuSide = { 1: 15, 2: 14, 3: 13, 4: 12, 5: 11, 6: 2, 7: 2 };
const chungmu = {
  id: 'chungmu',
  name: '충무아트센터 중극장 블랙',
  match: /충무아트센터|중극장\s*블랙/i,
  zoneNames: true,
  key: (floor, row, cell) => `${cell.zone}-${row}-${cell.num}`,
  pkey: (p) => `${p.zone}-${p.row}-${p.num}`,
  floors: [
    {
      label: 'B구역 · 정면',
      rows: chungmuB.map((sp) => ({
        label: String(sp.r),
        cells: [
          ...blank(sp.padL || 0),
          ...sp.segs.reduce((acc, seg) => (seg ? acc.concat(seat(seg[0], seg[1], 'B')) : acc.concat(blank(sp.gapW || 1))), []),
        ],
      })),
    },
    {
      label: 'A구역(좌) · C구역(우)',
      rows: [1, 2, 3, 4, 5, 6, 7].map((r) => {
        const cnt = chungmuSide[r];
        return {
          label: String(r),
          cells: [
            ...blank(15 - cnt), ...seat(cnt, 1, 'A'), ...aisle(2), ...seat(1, cnt, 'C'), ...blank(15 - cnt),
          ],
        };
      }),
    },
  ],
};

/* NOL 서경스퀘어 스콘 1관 — 1층 0~13열(A·B·C구역) · 2층 14~19열 */
const seokyeong = {
  id: 'seokyeong',
  name: 'NOL 서경스퀘어 스콘 1관',
  match: /서경스퀘어|스콘\s*1\s*관|S\s*CON/i,
  zoneNames: true,
  key: (floor, row, cell) => `${floor === '2층' ? '2' : '1'}-${cell.zone}-${row}-${cell.num}`,
  pkey: (p) => `${p.floor}-${p.zone}-${p.row}-${p.num}`,
  floors: [
    {
      label: '1층',
      rows: Array.from({ length: 14 }, (_, i) => {
        const r = i; // 0 ~ 13
        if (r === 0) {
          return {
            label: '0열',
            cells: [...blank(5), ...aisle(), ...seat(1, 11, 'B'), ...blank(1), ...aisle(), ...blank(5)],
          };
        }
        const aStart = r >= 6 ? 2 : 5;
        return {
          label: String(r),
          cells: [
            ...blank(aStart - 2), ...seat(aStart, 6, 'A'),
            ...aisle(), ...seat(1, 12, 'B'), ...aisle(),
            ...seat(4, 8, 'C'),
          ],
        };
      }),
    },
    {
      label: '2층',
      rows: Array.from({ length: 6 }, (_, i) => {
        const r = 14 + i;
        const cells = [];
        if (r === 14) {
          cells.push(...blank(6));
        } else {
          const aStart = (r === 15 || r >= 18) ? 1 : 2;
          cells.push(...blank(aStart === 2 ? 1 : 0), ...seat(aStart, 6, 'A'));
        }
        cells.push(...aisle());
        if (r <= 17) cells.push(...seat(1, 12, 'B'));
        else cells.push(...blank(12));
        cells.push(...aisle());
        const cEnd = r === 14 ? 7 : (r === 15 || r >= 18) ? 9 : 8;
        cells.push(...seat(4, cEnd, 'C'));
        return { label: String(r), cells };
      }),
    },
  ],
};

/* 예그린씨어터 — A구역 1~10열 · B구역 1~10열 */
const yegreenRows = [
  { r: 1, a: [1, 11], b: [1, 10] },
  { r: 2, a: [1, 11], b: [1, 10] },
  { r: 3, a: [1, 11], b: [1, 10] },
  { r: 4, a: [1, 11], b: [1, 10] },
  { r: 5, a: [1, 11], b: [1, 10] },
  { r: 6, a: [1, 11], b: [1, 10] },
  { r: 7, a: [1, 11], b: [1, 10] },
  { r: 8, a: [3, 11], aPad: 2, b: [1, 9] },
  { gap: true },
  { r: 9, a: [3, 10], aPad: 2, b: [1, 10] },
  { r: 10, a: [3, 12], aPad: 1, b: [2, 10] },
];
const yegreen = {
  id: 'yegreen',
  name: '예그린씨어터',
  match: /예그린/i,
  zoneNames: true,
  key: (floor, row, cell) => `${cell.zone}-${row}-${cell.num}`,
  pkey: (p) => `${p.zone}-${p.row}-${p.num}`,
  floors: [{
    label: '1층',
    rows: yegreenRows.map((sp) => (sp.gap ? gapRow() : {
      label: String(sp.r),
      cells: [
        ...blank(sp.aPad || 0), ...seat(sp.a[0], sp.a[1], 'A'),
        ...aisle(), ...seat(sp.b[0], sp.b[1], 'B'),
      ],
    })),
  }],
};

/* SH아트홀 — 1층 A·B·C블록 · 2층 D·E블록 */
const shartF2 = { 1: 2, 2: 3, 3: 6, 4: 8, 5: 9 };
const shart = {
  id: 'shart',
  name: 'SH아트홀',
  match: /SH\s*아트홀|SHART/i,
  zoneNames: true,
  key: (floor, row, cell) => `${cell.zone}-${row}-${cell.num}`,
  pkey: (p) => `${p.zone}-${p.row}-${p.num}`,
  floors: [
    {
      label: '1층',
      rows: Array.from({ length: 10 }, (_, i) => {
        const r = i + 1;
        const aEnd = r === 10 ? 7 : 5;
        return {
          label: String(r),
          cells: [
            ...(r < 10 ? blank(2) : []), ...seat(1, aEnd, 'A'),
            ...aisle(),
            ...(r <= 8 ? seat(24, 34, 'B') : blank(11)),
            ...aisle(),
            ...(r <= 9 ? seat(35, 39, 'C') : []),
          ],
        };
      }),
    },
    {
      label: '2층',
      rows: Array.from({ length: 5 }, (_, i) => {
        const r = i + 1;
        const cnt = shartF2[r];
        return {
          label: String(r),
          cells: [...blank(9 - cnt), ...seat(1, cnt, 'D'), ...aisle(2), ...seat(1, cnt, 'E'), ...blank(9 - cnt)],
        };
      }),
    },
  ],
};

export const LAYOUTS = { tom1, tom2, cube, yes24_1: yes24, chungmu, seokyeong, yegreen, shart };
export const LAYOUT_ORDER = ['tom1', 'tom2', 'cube', 'yes24_1', 'chungmu', 'seokyeong', 'yegreen', 'shart'];

/* 열 이름 표시 — 숫자 열은 '5열', 글자 열은 'B' 그대로 */
export function rowText(label) {
  return /^\d+$/.test(String(label)) ? `${label}열` : String(label);
}

/* ── 공연장 이름 → 배치도 ─────────────────────────────────────────── */
export function layoutForVenue(venue) {
  const raw = String(venue || '');
  if (!raw) return null;
  /* TOM 2관을 TOM 1관보다 먼저 본다 (두 글자만 다르다) */
  if (/TOM\s*2\s*관/i.test(raw)) return tom2;
  for (const id of LAYOUT_ORDER) {
    const layout = LAYOUTS[id];
    if (layout.match.test(raw)) return layout;
  }
  return null;
}

/* ── 좌석 문자열 파싱 ─────────────────────────────────────────────── */
/* "R석 1층 B열 012번 · 013번", "R석 B구역 1층 014번", "R석 1층 B구역02열 005번",
   "R석 C구역02열 015번", "R석 1층 B블록 3열 27번 · 30번" 같은 표기를 모두 읽는다. */
export function parseSeatText(text) {
  const raw = String(text || '').replace(/\u00a0/g, ' ').trim();
  if (!raw) return [];
  const chunks = raw.split(/[·,]/).map((s) => s.trim()).filter(Boolean);
  const ctx = { floor: '', zone: '', row: '' };
  const out = [];
  for (const chunk of chunks) {
    let work = chunk.replace(/^(VIP|R|S|A|B|일반|전|지정|자유|스탠딩)\s*석\s*/i, '').trim();
    const fm = work.match(/(\d)\s*(층|F)/i);
    if (fm) { ctx.floor = fm[1]; work = work.replace(fm[0], ' '); }
    const zm = work.match(/([A-E])\s*(?:구역|블록)/i);
    if (zm) { ctx.zone = zm[1].toUpperCase(); work = work.replace(zm[0], ' '); }
    let rm = work.match(/([A-Z])\s*열/);
    if (rm) {
      ctx.row = rm[1].toUpperCase();
      work = work.replace(rm[0], ' ');
    } else {
      rm = work.match(/(\d{1,2})\s*열/);
      if (rm) {
        ctx.row = String(parseInt(rm[1], 10));
        work = work.replace(rm[0], ' ');
      }
    }
    const nums = Array.from(work.matchAll(/(\d{1,3})\s*번/g)).map((m) => parseInt(m[1], 10));
    for (const num of nums) out.push({ floor: ctx.floor, zone: ctx.zone, row: ctx.row, num, raw: chunk.trim() });
  }
  return out;
}

/* 배치도에 있는 칸의 키를 모두 모은다 (없는 좌석은 버리기 위해) */
export function layoutIndex(layout) {
  const map = new Map();
  if (!layout) return map;
  for (const floor of layout.floors) {
    for (const row of floor.rows) {
      if (row.gapRow) continue;
      for (const cell of row.cells) {
        if (!cell || cell.num == null) continue;
        map.set(layout.key(floor.label, row.label, cell), { floor: floor.label, row: row.label, cell });
      }
    }
  }
  return map;
}

/* 좌석 문자열 → 배치도 칸 키 목록 (배치도에 없는 좌석은 뺀다) */
export function seatKeysFor(layout, text) {
  const parsed = parseSeatText(text);
  const idx = layoutIndex(layout);
  const keys = [];
  for (const p of parsed) {
    let key = layout.pkey(p);
    if (!idx.has(key)) {
      /* 층 숫자를 열로 쓰는 표기(충무아트센터 "B구역 1층 014번") */
      if (p.floor) {
        const alt = layout.pkey({ ...p, row: p.floor });
        if (idx.has(alt)) key = alt;
      }
    }
    if (!idx.has(key)) {
      /* 그래도 없으면 같은 열·번호가 배치도에 하나뿐일 때만 그 칸으로 */
      const candidates = [];
      for (const [k, v] of idx.entries()) {
        if (v.cell.num === p.num && String(v.row) === String(p.row)) candidates.push(k);
      }
      if (candidates.length === 1) key = candidates[0];
      else continue;
    }
    if (!keys.includes(key)) keys.push(key);
  }
  return keys;
}

/* 좌석 요약 이름 — "1층 B열 12번" 처럼 읽기 좋게 */
export function seatLabel(layout, key) {
  const hit = layoutIndex(layout).get(key);
  if (!hit) return key;
  const zone = hit.cell.zone || '';
  const floor = /^\d층$/.test(hit.floor) && hit.floor !== '1층' ? `${hit.floor} ` : '';
  return `${floor}${zone ? `${zone}구역 ` : ''}${hit.row}열 ${hit.cell.num}번`;
}
