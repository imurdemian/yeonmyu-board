/* =========================================================================
   연뮤 정산판 v2 — 공식 좌석배치도 데이터 (4단계 · 1단계 자동 등록)
   -------------------------------------------------------------------------
   좌석표는 열·번호를 임의로 만들지 않고 공식 계정·예매처가 올린 좌석배치도를
   그대로 옮긴다. 아래 배치도는 구 버전 정산판에서 검증해 쓰던 것을 그대로
   가져왔다(좌석 수·구역·열 나눔 동일).

     tom1      대학로 TOM 1관 (A~R열)                — 윌리엄과 윌리엄의 윌리엄들
     tom2      대학로 TOM 2관 (B·C·D구역 1~7열)      — 샤이닝
     cube      디큐브 링크아트센터 (1F 1~20열 · 2F 1~12열, A·B·C구역) — 스위니토드
     yes24_1   예스24 스테이지 1관 (1F A~N열 · 2F O~T열) — 나르치스와 골드문트
     chungmu   충무아트센터 중극장 블랙 (A·B·C구역 1~7열 · 3면 반원) — 인트라 무로스
     seokyeong NOL 서경스퀘어 스콘 1관 (A·B·C구역)     — 아가사
     yegreen   예그린씨어터 (A·B구역 1~10열)           — 사춘기
     shart     SH아트홀 (1층 A 1~52·B 1~87·C 1~45 · 2층 D·E 1~34 · 판매보류 23) — 수레바퀴 아래서
     linkthespace1 링크더스페이스 1관 (1층 A~J열 · 2층 A~E열) — 브로큰 넘버스
     lguplus   LG아트센터 서울 (U+ 스테이지) — 두 번째 아이 (무대석·1층 E~N열·2층 O~Q열·발코니석)
     yes24_artwon1 예스24아트원(구.대학로아트원씨어터) 1관 — 앨런 튜링 (1F A~M열 · 2F N~Q열)

   같은 배치도를 `catalog/venues.json`(공용 극장 좌석배치도 DB)에도 그대로 담아
   둔다 — 앱은 그 파일을 먼저 읽어 쓰고, 못 읽으면 아래 내장 배치도로 그린다.
   (`scripts/build-venues.mjs` 가 아래 정의에서 그대로 뽑아 만든다 — 좌석을
   임의로 만들지 않는다.) 작품에 좌석도가 없으면 작품의 공연장 이름을 정규화해
   (`js/venues.js` matchVenue) 그 극장의 배치도를 자동으로 붙인다.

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

/* ── 좌석 칸 키 ───────────────────────────────────────────────────────
   배치도마다 칸을 가리키는 이름(키)이 다르다. 함수로 두면 파일(JSON)에 담을 수
   없으므로 `keyFmt` 문자열로 적고 여기서 함수를 만든다.
     {floor} 층 표시(floorMap 으로 바꾼다) · {zone} 구역 · {row} 열 · {num} 번호 */
export function makeSeatKey(fmt, floorMap) {
  const pattern = String(fmt || '{row}-{num}');
  const codeOf = (floorLabel) => {
    const raw = String(floorLabel == null ? '' : floorLabel);
    if (!raw) return '';
    if (floorMap && floorMap[raw] != null) return String(floorMap[raw]);
    const digit = raw.replace(/\D/g, '');
    if (digit && floorMap && floorMap[digit] != null) return String(floorMap[digit]);
    return raw;
  };
  const fill = (parts) => pattern
    .replace(/\{floor\}/g, parts.floor == null ? '' : String(parts.floor))
    .replace(/\{zone\}/g, parts.zone == null ? '' : String(parts.zone))
    .replace(/\{row\}/g, parts.row == null ? '' : String(parts.row))
    .replace(/\{num\}/g, parts.num == null ? '' : String(parts.num));
  return {
    key: (floorLabel, rowLabel, cell) => fill({ floor: codeOf(floorLabel), zone: cell.zone || '', row: rowLabel, num: cell.num }),
    pkey: (p) => fill({ floor: codeOf(p.floor), zone: p.zone || '', row: p.row, num: p.num }),
  };
}

/* ── 배치도 ───────────────────────────────────────────────────────── */

/* 대학로 TOM 1관 — A~R열 (1~5열 아래쪽, 6~8열 3분할, 9~18열 통로 2개, Q·R열 끝열 줄어듦) */
const tom1 = {
  id: 'tom1',
  name: '대학로 TOM 1관',
  aliases: ['대학로 TOM 1관', 'TOM 1관', '대학로 TOM1관', '티오엠씨어터(구. 문화공간필링) (1관)', '티오엠씨어터 (1관)', '티오엠씨어터 1관'],
  match: /TOM\s*1\s*관|대학로\s*TOM|티오엠\s*씨어터.*1\s*관/i,
  matchRule: { includeAny: ['TOM', '티오엠'], include: ['1관'], exclude: ['2관'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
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

/* 대학로 TOM 2관 — 〈샤이닝〉 공식 좌석배치도(shining-vendor-grade.jpg) · v3 · 19차
   C구역(정면·수평) 1~6열 · B구역(왼쪽 45° 사선) 1~7열 · D구역(오른쪽 -45° 사선) 1~6열.
   공식 도면의 격자를 그대로 옮기고(원호 curve 없음), 칸 간격만 최소 2px 이상 되게 잡았다.
   좌표 단위: C구역 가로 피치 1칸 = 1 · C구역 세로 피치 0.79.
   사선 구역은 한 칸 걸음 (±0.7086, ∓0.7086) · 열 간격 (±0.72, ±0.72). */
const T2_RP = 0.79;
const T2_S = 0.7086;
const t2n = (n) => +Number(n).toFixed(3);
const tom2 = {
  id: 'tom2',
  name: '대학로 TOM 2관',
  aliases: ['대학로 TOM 2관', 'TOM 2관', '대학로 TOM2관', '티오엠씨어터(구. 문화공간필링) (2관)', '티오엠씨어터 (2관)', '티오엠씨어터 2관'],
  match: /TOM\s*2\s*관|대학로\s*TOM\s*2|티오엠\s*씨어터.*2\s*관/i,
  matchRule: { includeAny: ['TOM', '티오엠'], include: ['2관'], exclude: ['1관'] },
  zoneNames: true,
  keyFmt: '{zone}-{row}-{num}',
  grid: {
    seat: { w: 0.88, h: 0.67 },
    rowPitch: T2_RP,
    fit: { seat: 0.66, px: 16 },
    stage: {
      shape: 'poly',
      points: [[-0.53, -9.52], [19.8, -9.52], [19.8, -6.27], [16.69, -3.02], [2.62, -3.02], [-0.53, -6.27]],
    },
    zones: [
      { text: 'C구역', x: 9.6, y: -1.0 },
      { text: 'B구역', x: -2.3, y: -4.85 },
      { text: 'D구역', x: 20.2, y: -4.3 },
    ],
    anchor: { x: 9.6, y: 2.0 },
  },
  floors: [{
    label: '1층',
    rows: [
      /* C구역 — 정면, 수평 6열 (1번이 왼쪽 → 오른쪽) */
      { label: '1', cells: seat(1, 14, 'C'), x: 3, y: 0, dx: 1, dy: 0 },
      { label: '2', cells: seat(1, 15, 'C'), x: 2, y: T2_RP, dx: 1, dy: 0 },
      { label: '3', cells: seat(1, 16, 'C'), x: 2, y: t2n(2 * T2_RP), dx: 1, dy: 0 },
      { label: '4', cells: seat(1, 17, 'C'), x: 1, y: t2n(3 * T2_RP), dx: 1, dy: 0 },
      { label: '5', cells: seat(1, 18, 'C'), x: 1, y: t2n(4 * T2_RP), dx: 1, dy: 0 },
      { label: '6', cells: seat(1, 21, 'C'), x: 0, y: t2n(5 * T2_RP), dx: 1, dy: 0 },
      /* B구역 — 왼쪽 45° 사선. 1번이 무대 쪽(오른쪽 아래), 번호가 왼쪽 위로 커진다 */
      { label: '1', cells: seat(1, 8, 'B'), x: -0.486, y: -1.546, dx: -T2_S, dy: -T2_S, rot: 45, w: 0.66, h: 0.66 },
      { label: '2', cells: seat(1, 10, 'B'), x: -0.497, y: -0.117, dx: -T2_S, dy: -T2_S, rot: 45, w: 0.66, h: 0.66 },
      { label: '3', cells: seat(1, 11, 'B'), x: -1.217, y: 0.603, dx: -T2_S, dy: -T2_S, rot: 45, w: 0.66, h: 0.66 },
      { label: '4', cells: seat(1, 11, 'B'), x: -1.937, y: 1.323, dx: -T2_S, dy: -T2_S, rot: 45, w: 0.66, h: 0.66 },
      { label: '5', cells: seat(1, 10, 'B'), x: -2.657, y: 2.043, dx: -T2_S, dy: -T2_S, rot: 45, w: 0.66, h: 0.66 },
      { label: '6', cells: seat(1, 8, 'B'), x: -4.086, y: 2.054, dx: -T2_S, dy: -T2_S, rot: 45, w: 0.66, h: 0.66 },
      { label: '7', cells: seat(1, 6, 'B'), x: -5.515, y: 2.065, dx: -T2_S, dy: -T2_S, rot: 45, w: 0.66, h: 0.66 },
      /* D구역 — 오른쪽 -45° 사선. 1번이 무대 쪽(왼쪽), 번호가 오른쪽 아래로 커진다 */
      { label: '1', cells: seat(1, 8, 'D'), x: 18.38, y: -1.272, dx: T2_S, dy: -T2_S, rot: -45, w: 0.66, h: 0.66 },
      { label: '2', cells: seat(1, 9, 'D'), x: 19.1, y: -0.552, dx: T2_S, dy: -T2_S, rot: -45, w: 0.66, h: 0.66 },
      { label: '3', cells: seat(1, 10, 'D'), x: 19.82, y: 0.168, dx: T2_S, dy: -T2_S, rot: -45, w: 0.66, h: 0.66 },
      { label: '4', cells: seat(1, 10, 'D'), x: 20.54, y: 0.888, dx: T2_S, dy: -T2_S, rot: -45, w: 0.66, h: 0.66 },
      { label: '5', cells: seat(1, 9, 'D'), x: 21.26, y: 1.608, dx: T2_S, dy: -T2_S, rot: -45, w: 0.66, h: 0.66 },
      { label: '6', cells: seat(1, 9, 'D'), x: 21.98, y: 2.328, dx: T2_S, dy: -T2_S, rot: -45, w: 0.66, h: 0.66 },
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
  aliases: ['디큐브 링크아트센터', '디큐브링크아트센터 (디큐브씨어터)', '디큐브씨어터'],
  match: /디큐브|D\s*CUBE/i,
  matchRule: { include: ['디큐브'] },
  zoneNames: true,
  keyFmt: '{floor}-{zone}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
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
  aliases: ['예스24 스테이지 1관', '예스24 스테이지(구. DCF대명문화공장) (1관)', '예스24스테이지 1관'],
  /* `예스24아트원 (1관)`·`예스24 스테이지 (2관)` 은 다른 극장·다른 홀이다 */
  match: /예스\s*24\s*스테이지[^)]{0,30}1\s*관/i,
  matchRule: { include: ['예스24스테이지'], exclude: ['아트원', '라이브홀'], hall: '1관' },
  zoneNames: false,
  keyFmt: '{row}-{num}',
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

/* 충무아트센터 중극장 블랙 — 〈인트라 무로스〉 공식 좌석배치도(intra-vendor-grade.jpg) · v3 · 19차
   중앙 직사각형 STAGE를 3면으로 감싸는 단일 평면.
   A구역(왼쪽 세로 열) 1~7열 · B구역(정면 가로 열) 1~7열 · C구역(오른쪽 세로 열) 1~7열.
   공식 도면의 37칸 × 21줄 격자를 그대로 옮기고(원호 curve 없음), 좌석이 겹치지 않게 칸 간격만 2px 이상 잡았다.
   좌표 단위: 가로 피치 1칸 = 1 · 세로 피치 0.72. A·C구역은 세로 열이라 1번이 아래(무대 쪽)에서 위로,
   B구역은 가로 열이라 1번이 왼쪽에서 오른쪽으로 번호가 커진다. */
const CM_RP = 0.72;
const cmn = (n) => +Number(n).toFixed(3);
const chungmu = {
  id: 'chungmu',
  name: '충무아트센터 중극장 블랙',
  aliases: ['충무아트센터 중극장 블랙', '충무아트센터 (중극장 블랙)'],
  match: /충무아트센터.{0,10}중극장|중극장\s*블랙/i,
  matchRule: { include: ['충무아트센터'], includeAny: ['중극장', '블랙'], exclude: ['대극장'] },
  zoneNames: true,
  keyFmt: '{zone}-{row}-{num}',
  grid: {
    seat: { w: 0.88, h: 0.6 },
    rowPitch: CM_RP,
    fit: { seat: 0.88, px: 18 },
    stage: { shape: 'rect', x: 9.5, y: cmn(-1.36 * CM_RP), w: 16.91, h: cmn(11.66 * CM_RP) },
    zones: [
      { text: 'A구역', x: 7.45, y: 3.42 },
      { text: 'C구역', x: 28.95, y: 3.42 },
      { text: 'B구역', x: 18.3, y: 9.05 },
    ],
    wheelchairs: [
      { x: 7, y: cmn(19 * CM_RP) }, { x: 8, y: cmn(19 * CM_RP) }, { x: 9, y: cmn(19 * CM_RP) }, { x: 10, y: cmn(19 * CM_RP) },
    ],
    anchor: { x: 18.5, y: 12.3 },
  },
  floors: [{
    label: '1층',
    rows: [
      /* A구역 — 왼쪽 세로 열 (1번이 아래 → 위로 커진다) */
      { label: '1', cells: seat(1, 11, 'A'), x: 6, y: cmn(10 * CM_RP), dx: 0, dy: -CM_RP },
      { label: '2', cells: seat(1, 12, 'A'), x: 5, y: cmn(11 * CM_RP), dx: 0, dy: -CM_RP },
      { label: '3', cells: seat(1, 13, 'A'), x: 4, y: cmn(12 * CM_RP), dx: 0, dy: -CM_RP },
      { label: '4', cells: seat(1, 14, 'A'), x: 3, y: cmn(13 * CM_RP), dx: 0, dy: -CM_RP },
      { label: '5', cells: seat(1, 15, 'A'), x: 2, y: cmn(14 * CM_RP), dx: 0, dy: -CM_RP },
      { label: '6', cells: [...seat(1, 6, 'A'), ...blank(3), ...seat(7, 12, 'A')], x: 1, y: cmn(15 * CM_RP), dx: 0, dy: -CM_RP },
      { label: '7', cells: seat(1, 5, 'A'), x: 0, y: cmn(15 * CM_RP), dx: 0, dy: -CM_RP },
      /* B구역 — 정면 가로 열 (1번이 왼쪽 → 오른쪽으로 커진다) */
      { label: '1', cells: seat(1, 22, 'B'), x: 8, y: cmn(14 * CM_RP), dx: 1, dy: 0 },
      { label: '2', cells: seat(1, 25, 'B'), x: 6, y: cmn(15 * CM_RP), dx: 1, dy: 0 },
      { label: '3', cells: seat(1, 28, 'B'), x: 5, y: cmn(16 * CM_RP), dx: 1, dy: 0 },
      { label: '4', cells: seat(1, 31, 'B'), x: 3, y: cmn(17 * CM_RP), dx: 1, dy: 0 },
      { label: '5', cells: seat(1, 34, 'B'), x: 2, y: cmn(18 * CM_RP), dx: 1, dy: 0 },
      { label: '6', cells: [...seat(1, 3, 'B'), ...blank(22), ...seat(26, 34, 'B')], x: 2, y: cmn(19 * CM_RP), dx: 1, dy: 0 },
      { label: '7', cells: [...seat(1, 2, 'B'), ...blank(24), ...seat(27, 34, 'B')], x: 2, y: cmn(20 * CM_RP), dx: 1, dy: 0 },
      /* C구역 — 오른쪽 세로 열 (1번이 아래 → 위로 커진다) */
      { label: '1', cells: seat(1, 11, 'C'), x: 30, y: cmn(10 * CM_RP), dx: 0, dy: -CM_RP },
      { label: '2', cells: seat(1, 12, 'C'), x: 31, y: cmn(11 * CM_RP), dx: 0, dy: -CM_RP },
      { label: '3', cells: seat(1, 13, 'C'), x: 32, y: cmn(12 * CM_RP), dx: 0, dy: -CM_RP },
      { label: '4', cells: seat(1, 14, 'C'), x: 33, y: cmn(13 * CM_RP), dx: 0, dy: -CM_RP },
      { label: '5', cells: seat(1, 15, 'C'), x: 34, y: cmn(14 * CM_RP), dx: 0, dy: -CM_RP },
      { label: '6', cells: [...seat(1, 6, 'C'), ...blank(3), ...seat(7, 12, 'C')], x: 35, y: cmn(15 * CM_RP), dx: 0, dy: -CM_RP },
      { label: '7', cells: seat(1, 5, 'C'), x: 36, y: cmn(15 * CM_RP), dx: 0, dy: -CM_RP },
    ],
  }],
};

/* NOL 서경스퀘어 스콘 1관 — 1층 0~13열(A·B·C구역) · 2층 14~19열 */
const seokyeong = {
  id: 'seokyeong',
  name: 'NOL 서경스퀘어 스콘 1관',
  aliases: ['NOL 서경스퀘어 스콘 1관', 'NOL 서경스퀘어(구. 서경대학교 공연예술센터) (스콘1관)', '서경스퀘어 스콘 1관'],
  /* 스콘 2관은 좌석배치도가 다르다 — 홀 표시가 다르면 붙이지 않는다 */
  match: /서경스퀘어[^)]{0,40}스콘\s*1\s*관|스콘\s*1\s*관/i,
  matchRule: { include: ['서경스퀘어'], exclude: ['2관'], hall: '1관' },
  zoneNames: true,
  keyFmt: '{floor}-{zone}-{row}-{num}',
  floorMap: { '1층': '1', '2층': '2', 1: '1', 2: '2' },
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
  aliases: ['예그린씨어터', '예그린 씨어터'],
  match: /예그린/i,
  matchRule: { include: ['예그린'] },
  zoneNames: true,
  keyFmt: '{zone}-{row}-{num}',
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

/* SH아트홀 — 〈수레바퀴 아래서〉 공식 좌석배치도(SEATING CHART · 픽스포트 공연 큐레이션 노트)
   1층 A·B·C구역(R석) · 2층 D·E구역(S석). 구역마다 **1번부터 이어지는 번호제**이고,
   열(1~10열)은 층마다 같은 줄을 뜻한다 — A는 10열까지, B는 8열까지, C는 9열까지 앉는다.
     · A구역 1~52 — 1~9열 각 5석(1~45) · 10열은 앞으로 나온 7석(46~52, B 아래까지 뻗는다)
     · B구역 1~87 — 1~7열 각 11석(1~77) · 8열은 82번과 83번 사이 기둥 자리 한 칸을 비운 10석
     · C구역 1~45 — 1~9열 각 5석 (오른쪽 끝 = 5·10·15·20·25…)
     · D구역 1~34 — 1열 1~2 · 2열 3~5 · 3~4열 10석 · 5열 9석 (왼쪽 맞춤)
     · E구역 1~34 — 1~2열 2석 · 3~5열 10석 (오른쪽 맞춤)
   공식 도면의 판매보류석(회색) 23석 — A 1·2·3·6·7·11·16·46·47 · C 3·4·5·9·10·15·20 ·
   D 6·7·8 · E 12·13·14·25. "추후 좌석 상황에 따라 오픈될 수 있습니다"라서 좌석은 그대로 두고
   `hold` 로만 표시한다(관람 기록이 있으면 그 색이 우선).
   좌표 단위: 1칸 = 공식 도면 13.6px · 한 줄 간격 0.82칸. 도면처럼 A·B·C·D·E 구역 이름과
   1층·2층 표시를 그 자리에 두고, C·E구역은 열 번호가 오른쪽에 붙어 있어 dx:-1(오른쪽→왼쪽)로
   담았다(번호·키는 도면 그대로). */
const SH_RP = 0.82;                      /* 한 줄 간격(칸) — 공식 도면 11.15px / 13.6px */
const shSeat = (num, zone, hold) => (hold ? { num, zone, hold: true } : { num, zone });
/* 구역 번호는 1번부터 이어진다 — from>to 로 주면 도면처럼 오른쪽에서 왼쪽으로 놓는다 */
const shSeq = (from, to, zone, holds = []) => {
  const out = [];
  const step = from <= to ? 1 : -1;
  for (let n = from; step > 0 ? n <= to : n >= to; n += step) out.push(shSeat(n, zone, holds.includes(n)));
  return out;
};
const shY1 = (r) => +(0.4 + SH_RP * (r - 1)).toFixed(2);    /* 1층 1~10열 */
const shY2 = (r) => +(10.33 + SH_RP * (r - 1)).toFixed(2);  /* 2층 1~5열 */
const shA = [];
const shB = [];
const shC = [];
const shD = [];
const shE = [];
for (let r = 1; r <= 10; r += 1) {
  const aTo = r === 10 ? 52 : r * 5;
  const aHolds = [[1, 2, 3], [6, 7], [11], [16]][r - 1] || (r === 10 ? [46, 47] : []);
  shA.push({ label: String(r), x: 0.5, y: shY1(r), dx: 1, dy: 0, cells: shSeq(aTo - (r === 10 ? 6 : 4), aTo, 'A', aHolds) });
}
for (let r = 1; r <= 8; r += 1) {
  const from = (r - 1) * 11 + 1;
  shB.push({
    label: String(r), x: 7.35, y: shY1(r), dx: 1, dy: 0,
    cells: r === 8
      ? [...shSeq(78, 82, 'B'), ...blank(1), ...shSeq(83, 87, 'B')]
      : shSeq(from, from + 10, 'B'),
  });
}
for (let r = 1; r <= 9; r += 1) {
  const to = r * 5;
  const holds = [[3, 4, 5], [9, 10], [15], [20]][r - 1] || [];
  shC.push({ label: String(r), x: 24.06, y: shY1(r), dx: -1, dy: 0, cells: shSeq(to, to - 4, 'C', holds) });
}
shD.push({ label: '1', x: 0.5, y: shY2(1), dx: 1, dy: 0, cells: shSeq(1, 2, 'D') });
shD.push({ label: '2', x: 0.5, y: shY2(2), dx: 1, dy: 0, cells: shSeq(3, 5, 'D') });
shD.push({ label: '3', x: 0.5, y: shY2(3), dx: 1, dy: 0, cells: shSeq(6, 15, 'D', [6, 7, 8]) });
shD.push({ label: '4', x: 0.5, y: shY2(4), dx: 1, dy: 0, cells: shSeq(16, 25, 'D') });
shD.push({ label: '5', x: 0.5, y: shY2(5), dx: 1, dy: 0, cells: shSeq(26, 34, 'D') });
shE.push({ label: '1', x: 24.5, y: shY2(1), dx: -1, dy: 0, cells: shSeq(2, 1, 'E') });
shE.push({ label: '2', x: 24.5, y: shY2(2), dx: -1, dy: 0, cells: shSeq(4, 3, 'E') });
shE.push({ label: '3', x: 24.5, y: shY2(3), dx: -1, dy: 0, cells: shSeq(14, 5, 'E', [12, 13, 14]) });
shE.push({ label: '4', x: 24.5, y: shY2(4), dx: -1, dy: 0, cells: shSeq(24, 15, 'E') });
shE.push({ label: '5', x: 24.5, y: shY2(5), dx: -1, dy: 0, cells: shSeq(34, 25, 'E', [25]) });
const shart = {
  id: 'shart',
  name: 'SH아트홀',
  aliases: ['SH아트홀', 'SH 아트홀'],
  match: /SH\s*아트홀|SHART/i,
  matchRule: { includeAny: ['SH아트홀', 'SH아트'] },
  zoneNames: true,
  keyFmt: '{zone}-{row}-{num}',
  grid: {
    seat: { w: 0.86, h: 0.7 },
    rowPitch: SH_RP,
    fit: { seat: 0.86, px: 16 },
    /* 한 캠버스에 1층·2층을 도면처럼 같이 그리므로 층 표시는 직접 적고, 제목 줄 구역 목록은 뺄다 */
    floorPill: '1·2층',
    zoneKey: false,
    stage: { shape: 'rect', x: -0.5, y: -3.5, w: 27.4, h: 1.5 },
    zones: [
      { text: '1층', x: 12.7, y: -1.1 },
      { text: 'A구역', x: 3.0, y: -0.42 },
      { text: 'B구역', x: 12.3, y: -0.42 },
      { text: 'C구역', x: 22.65, y: -0.42 },
      { text: '2층', x: 12.6, y: 10.9 },
      { text: 'D구역', x: 2.65, y: 9.6 },
      { text: 'E구역', x: 21.4, y: 9.6 },
    ],
    anchor: { x: 12.3, y: 3.7 },
  },
  floors: [
    { label: '1층', rows: [...shA, ...shB, ...shC] },
    { label: '2층', rows: [...shD, ...shE] },
  ],
};

/* 링크더스페이스 1관 — 1층 A~J열 182석 · 2층 A~E열 97석 (티켓링크 〈브로큰 넘버스〉 배치도 기준) */
const linkthespace1 = {
  id: 'linkthespace1',
  name: '링크더스페이스 1관',
  aliases: ['링크더스페이스 1관', 'LINK THE SPACE 1관', '링크더스페이스(LINK THE SPACE) (1관)', '링크더스페이스'],
  match: /링크더스페이스|LINK\s*THE\s*SPACE/i,
  matchRule: { include: ['링크더스페이스', 'LINK THE SPACE'], includeAny: ['1관'], exclude: ['2관', '링크아트센터'] },
  zoneNames: false,
  keyFmt: '{floor}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  floors: [
    {
      label: '1층',
      rows: [
        { label: 'A', cells: [...seat(1, 3), ...blank(0.9), ...seat(4, 15), ...blank(0.9), ...seat(16, 18)] },
        { label: 'B', cells: [...seat(1, 3), ...blank(0.9), ...seat(4, 14), ...blank(0.9), ...seat(15, 17)] },
        { label: 'C', cells: [...seat(1, 4), ...blank(0.9), ...seat(5, 14), ...blank(0.9), ...seat(15, 18)] },
        { label: 'D', cells: [...seat(1, 4), ...blank(0.9), ...seat(5, 15), ...blank(0.9), ...seat(16, 19)] },
        { label: 'E', cells: [...seat(1, 4), ...blank(0.9), ...seat(5, 14), ...blank(0.9), ...seat(15, 18)] },
        { label: 'F', cells: [...seat(1, 4), ...blank(0.9), ...seat(5, 15), ...blank(0.9), ...seat(16, 19)] },
        { label: 'G', cells: [...seat(1, 4), ...blank(0.9), ...seat(5, 15), ...blank(0.9), ...seat(16, 19)] },
        { label: 'H', cells: [...seat(1, 4), ...blank(0.9), ...seat(5, 15), ...blank(0.9), ...seat(16, 19)] },
        { label: 'I', cells: [...seat(1, 4), ...blank(0.9), ...seat(5, 15), ...blank(0.9), ...seat(16, 19)] },
        { label: 'J', cells: [...seat(1, 7), ...blank(0.9), ...seat(8, 12), ...blank(0.9), ...seat(14, 17)] },
      ],
    },
    {
      label: '2층',
      rows: [
        { label: 'A', cells: [...seat(1, 10), ...blank(0.9), ...seat(11, 20)] },
        { label: 'B', cells: [...seat(1, 10), ...blank(0.9), ...seat(11, 20)] },
        { label: 'C', cells: [...seat(1, 10), ...blank(0.9), ...seat(11, 20)] },
        { label: 'D', cells: [...seat(1, 10), ...blank(0.9), ...seat(11, 20)] },
        { label: 'E', cells: [...seat(1, 8), ...blank(0.9), ...seat(9, 17)] },
      ],
    },
  ],
};

/* LG아트센터 서울 (U+ 스테이지) — 〈두 번째 아이〉 공식 좌석배치도(catalog/seatmaps/twochildren-seatmap.jpg)
   · 무대석: 테이블석 1~32번 · 바스툴석 1~18번 · 일렬석 S열 1~10번
   · 일반석 1층: E~N열 (E열 2~20번 / F·H·J·L·N열은 16번 없음 · 나머지 1~21번)
   · 일반석 2층: O열 1~21번 · P열 3~20번 · Q열 3~19번
   · 발코니석: 좌(L)·우(R) 각 1~12번
   공식 도면의 판매보류석(E열 2·3번, 발코니 1~3번)도 도면에 그려진 자리 그대로 담는다.

   v3 · 33차 — 공식 도면 좌표 1:1 격자(grid) 재배치(이전 표 모양 → 도면과 같은 좌표):
     · 무대석(STAGE 박스 안): 왼쪽에 테이블석 2×4쌍(1~16 | 17~32, 네 묶음 사이 한 줄 여백)
       가운데 STAGE 자리, 오른쪽에 바스툴석(1~6 세로 · 7~11 세로 · 12~14 는 11 오른쪽 가로 · 15~18 아래 가로)
     · 1층 E~N열 위 정중앙에 일렬석 S열(5~14번 바로 위)
     · 발코니석 L·R — 1층 양옆 세로 12줄(1번은 S열 한 줄 위, 2번은 S열, 12번은 N열 높이)
     · 2층 O~Q열
   좌석 키는 32차와 100% 동일 — 무대석은 열 이름이 '테이블석'·'바스툴석'(세로줄도 같은 열 이름),
   발코니석은 층 '발코니석' + 열 '발코니L'·'발코니R' 그대로라 STG--테이블석-1 · BAL--발코니L-1 … 이 바뀌지 않는다.
   같은 '테이블석'·'바스툴석' 열이 여러 줄이라 이름은 한 줄에만 보이고 나머지 줄은 labelText: '' 로 숨긴다. */
const LGU_P = 0.688;   /* 한 줄 간격 — 공식 도면 열 간격 21.5px 기준(좌석 폭 1단위) */
const LGU_TOP = -8.66; /* 테이블석 첫 묶음 윗줄 — S열(0)에서 12.6줄 위(공식 도면 162px) */
/* 테이블석 세로 한 줄 — 2×2 네 묶음을 두 칸씩 내려오며, 묶음 사이는 한 줄 여백 */
const lguTableCol = (x, n0, named) => ({
  label: '테이블석', ...(named ? {} : { labelText: '' }),
  x, y: LGU_TOP, dx: 0, dy: LGU_P,
  cells: [
    { num: n0 }, { num: n0 + 2 }, { gap: 1 },
    { num: n0 + 4 }, { num: n0 + 6 }, { gap: 1 },
    { num: n0 + 8 }, { num: n0 + 10 }, { gap: 1 },
    { num: n0 + 12 }, { num: n0 + 14 },
  ],
});
const lguRow = (label, y, cells) => ({ label, x: 0, y, dx: 1, dy: 0, cells });
const lguGeneralRows = [
  lguRow('S', 0, [...blank(4), ...seat(1, 10, null), ...blank(7)]), // 일렬석 (S열 1~10번) — E열 5~14번 바로 위
  lguRow('E', LGU_P, [...blank(1), ...seat(2, 20), ...blank(1)]),
  lguRow('F', LGU_P * 2, [...seat(1, 15), ...blank(1), ...seat(17, 21)]),
  lguRow('G', LGU_P * 3, seat(1, 21)),
  lguRow('H', LGU_P * 4, [...seat(1, 15), ...blank(1), ...seat(17, 21)]),
  lguRow('I', LGU_P * 5, seat(1, 21)),
  lguRow('J', LGU_P * 6, [...seat(1, 15), ...blank(1), ...seat(17, 21)]),
  lguRow('K', LGU_P * 7, seat(1, 21)),
  lguRow('L', LGU_P * 8, [...seat(1, 15), ...blank(1), ...seat(17, 21)]),
  lguRow('M', LGU_P * 9, seat(1, 21)),
  lguRow('N', LGU_P * 10, [...seat(1, 15), ...blank(1), ...seat(17, 21)]),
];
const lguplus = {
  id: 'lguplus',
  name: 'LG아트센터 서울 (U+ 스테이지)',
  aliases: ['LG아트센터 서울 (U+ 스테이지)', 'LG아트센터 서울 (U+스테이지)', 'LG아트센터 서울 U+ 스테이지', 'LG아트센터 서울(U+ 스테이지)', 'U+ 스테이지'],
  match: /U\s*\+\s*스테이지/i,
  matchRule: { include: ['스테이지'], includeAny: ['U+'], exclude: ['시그니처', 'SIGNATURE'] },
  zoneNames: false,
  keyFmt: '{floor}-{zone}-{row}-{num}',
  floorMap: { '무대석': 'STG', '1층': '1F', '2층': '2F', '발코니석': 'BAL', 1: '1F', 2: '2F' },
  grid: {
    seat: { w: 0.88, h: 0.6 },
    rowPitch: LGU_P,
    fit: { seat: 0.88, px: 9.6 },
    /* 공식 도면의 회색 STAGE 박스 — 왼쪽은 테이블석 첫 칸 앞, 오른쪽은 바스툴석 14번 끝(도면 140~589px).
       윗변만 '테이블석' 이름이 박스 안에 들어오도록 도면(153px)보다 0.76단위 올렸다 */
    stage: { shape: 'rect', x: -1.06, y: -10.2, w: 20.9, h: 9.07 },
    /* 2층 O~Q열 왼쪽 표시 — 공식 도면의 '2F' 자리(층 이름 '2층'은 좌석 키에 그대로 남는다) */
    zones: [{ text: '2층', x: -2.6, y: LGU_P * 13 }],
    anchor: { x: 10, y: 3.44 },
  },
  floors: [
    {
      label: '1층',
      rows: lguGeneralRows,
    },
    {
      label: '2층',
      rows: [
        lguRow('O', LGU_P * 13, seat(1, 21)),
        lguRow('P', LGU_P * 14, [...blank(2), ...seat(3, 20), ...blank(1)]),
        lguRow('Q', LGU_P * 15, [...blank(2), ...seat(3, 19), ...blank(2)]),
      ],
    },
    {
      label: '무대석',
      rows: [
        /* 테이블석 — 왼쪽 1~16 · 오른쪽 17~32, 세로 8줄(2×2 네 묶음) */
        lguTableCol(0, 1, true),
        lguTableCol(1, 2, false),
        lguTableCol(4, 17, false),
        lguTableCol(5, 18, false),
        /* 바스툴석 — 1~6 세로 · 7~11 세로 · 12~14 는 11 오른쪽 가로 · 15~18 아래 가로 */
        { label: '바스툴석', x: 14, y: LGU_TOP + LGU_P * 2, dx: 0, dy: LGU_P, cells: seat(1, 6) },
        { label: '바스툴석', labelText: '', x: 16, y: LGU_TOP + LGU_P * 2, dx: 0, dy: LGU_P, cells: seat(7, 11) },
        { label: '바스툴석', labelText: '', x: 17, y: LGU_TOP + LGU_P * 7, dx: 1, dy: 0, cells: seat(12, 14) },
        { label: '바스툴석', labelText: '', x: 15, y: LGU_TOP + LGU_P * 9, dx: 1, dy: 0, cells: seat(15, 18) },
      ],
    },
    {
      label: '발코니석',
      rows: [
        /* 1층 양옆 세로 12줄 — 1번(S열 한 줄 위)에서 12번(N열 높이)까지 */
        { label: '발코니L', x: -4, y: -LGU_P, dx: 0, dy: LGU_P, cells: seat(1, 12) },
        { label: '발코니R', x: 24, y: -LGU_P, dx: 0, dy: LGU_P, cells: seat(1, 12) },
      ],
    },
  ],
};

/* 예스24아트원(구.대학로아트원씨어터) 1관 — 〈앨런 튜링〉 예매처·등급별 공식 좌석배치도
   (catalog/seatmaps/alanturing-vendor-grade.jpg)
   · 1F: A열 22~1번(22·1번 판매보류) · B열 22~1번 · C열 13~1번 · D·F~K열 22~1번
     E열 21~1번 · L열 14~1번 · M열 16~1번 (L·M열 가운데 CONTROLBOOTH)
   · 2F: N열 23~1번(23·1번 판매보류) · O열 22~1번 · P열 18~1번 · Q열 20~1번
   번호는 왼쪽이 큰 번호(22→1)다. */
const artwonRow = (label, groups) => ({
  label,
  cells: groups.reduce((acc, g, i) => {
    if (!i) return acc.concat(g.cells);
    const sep = g.sep === 'blank' ? blank(g.w || 1) : aisle(g.w || 1);
    return acc.concat(sep, g.cells);
  }, []),
});
const yes24Artwon1 = {
  id: 'yes24_artwon1',
  name: '예스24아트원(구.대학로아트원씨어터) (1관)',
  aliases: ['예스24아트원(구.대학로아트원씨어터) (1관)', '예스24아트원 (1관)', '예스24아트원 1관', '대학로아트원씨어터 1관', '대학로아트원 (1관)'],
  match: /예스\s*24\s*아트원|대학로\s*아트원/i,
  matchRule: { include: ['아트원'], includeAny: ['1관'], exclude: ['2관', '3관', '스테이지'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [
    {
      label: '1층',
      rows: [
        { label: 'A', cells: [...blank(1), ...seat(22, 1), ...blank(1)] },
        { label: 'B', cells: [...blank(1), ...seat(22, 1), ...blank(1)] },
        { label: 'C', cells: [...blank(5), ...seat(13, 1), ...blank(6)] },
        artwonRow('D', [{ cells: seat(22, 19) }, { cells: seat(18, 5) }, { cells: seat(4, 1) }]),
        artwonRow('E', [{ cells: seat(21, 18) }, { cells: seat(17, 5) }, { cells: seat(4, 1), sep: 'blank', w: 2 }]),
        artwonRow('F', [{ cells: seat(22, 19) }, { cells: seat(18, 5) }, { cells: seat(4, 1) }]),
        artwonRow('G', [{ cells: seat(22, 19) }, { cells: seat(18, 5) }, { cells: seat(4, 1) }]),
        artwonRow('H', [{ cells: seat(22, 19) }, { cells: seat(18, 5) }, { cells: seat(4, 1) }]),
        artwonRow('I', [{ cells: seat(22, 19) }, { cells: seat(18, 5) }, { cells: seat(4, 1) }]),
        artwonRow('J', [{ cells: seat(22, 19) }, { cells: seat(18, 5) }, { cells: seat(4, 1) }]),
        artwonRow('K', [{ cells: seat(22, 19) }, { cells: seat(18, 5) }, { cells: seat(4, 1) }]),
        artwonRow('L', [{ cells: seat(14, 11) }, { cells: seat(10, 8) }, { cells: seat(7, 5), sep: 'blank', w: 8 }, { cells: seat(4, 1) }]),
        artwonRow('M', [{ cells: seat(16, 9) }, { cells: seat(8, 1), sep: 'blank', w: 8 }]),
      ],
    },
    {
      label: '2층',
      rows: [
        { label: 'N', cells: [...seat(23, 1), ...blank(1)] },
        { label: 'O', cells: [...blank(1), ...seat(22, 1), ...blank(1)] },
        { label: 'P', cells: [...blank(5), ...seat(18, 1), ...blank(1)] },
        { label: 'Q', cells: [...blank(3), ...seat(20, 1), ...blank(1)] },
      ],
    },
  ],
};

/* ── 113차 — 공용 극장 좌석배치도 1차 보강 (9곳) ─────────────────────
   catalog/seatmaps/ 의 공식 좌석배치도 이미지를 직접 판독해 옮긴 배치도.
   임의로 좌석을 만들지 않고 도면에 보이는 구역·열·번호·휠체어석만 담는다. */

/* 국립극단 [명동] · 명동예술극장 — 1층 291석 · 2층 116석 · 3층 101석 = 508석
   (catalog/seatmaps/antigone-seat-1f.jpg · -2f.jpg · -3f.jpg,
    국립극단 홈페이지 좌석배치도 팝업. BOX 1·2열과 휠체어 W1~W3/W1~W6 포함)
   v3 · 36차 — 공식 도면 1:1 격자(grid) 재배치(이전: BOX 1·2열과 W석을 메인 블록 아래 가로 줄로 이어 붙임):
     · 1칸 = 공식 도면 56.3px · 한 줄 간격 60px · 좌석 칸 0.86×0.62칸
     · 1층(도면 antigone-seat-1f) — 가운데 14석 블록(열 0~13) 좌우에 왼쪽 블록(최대 6석, 오른쪽 끝 −2.63칸)과
       오른쪽 블록(최대 6석, 왼쪽 끝 15.57칸)이 병렬. 12·13열은 도면처럼 좌·중·우 세 조각으로 나뉜다.
       W1~W3은 12·13열 왼쪽 자리(도면 W1~W3 휠체어 자리), BOX 1열·BOX 2열은 양쪽 벽면 세로 열(1~5).
     · 2층(antigone-seat-2f) — 좌 7석 | 중앙 14석 | 우 7석 병렬(1~3열), 4열은 중앙 14석,
       W1~W6은 가운데 아래, BOX 1·2열 1~6은 양쪽 벽면 세로 열.
     · 3층(antigone-seat-3f) — 좌 7석 | 중앙 14석 | 우 7석 병렬(1~3열), 4열은 중앙 11석,
       BOX 1·2열 1~3은 양쪽 벽면 세로 열.
     · 좌석 키는 35차와 100% 동일 (1F-1-1… · 1F-12-8…22 · 1F-W-1…3 · 1F-BOX1-1…5 · 2F-… · 3F-…). */
const MD_L = -2.63;     /* 1층 왼쪽 블록 오른쪽 끝(열) */
const MD_L2 = -2.56;    /* 2·3층 왼쪽 블록 오른쪽 끝(열) */
const MD_R = 15.57;     /* 1층 오른쪽 블록 왼쪽 끝(열) */
const MD_R2 = 15.6;     /* 2·3층 오른쪽 블록 왼쪽 끝(열) */
const MD_BOX_L = -10.9; /* BOX 1열 기둥(열) */
const MD_BOX_R = 23.9;  /* BOX 2열 기둥(열) */
const MD_Y = 60 / 56.3;   /* 한 줄 간격 60px ÷ 1칸 56.3px */
const mdRow = (label, x, y, cells, extra = {}) => ({
  label, labelText: '', x: +x.toFixed(2), y: +(y * MD_Y).toFixed(2), dx: 1, dy: 0, w: 0.86, h: 0.62, cells, ...extra,
});
const myeongdong = {
  id: 'myeongdong',
  name: '국립극단 [명동] (명동예술극장)',
  aliases: ['국립극단 [명동] (명동예술극장)', '명동예술극장', '국립극단 명동예술극장'],
  match: /명동\s*예술극장/i,
  matchRule: { include: ['명동예술극장'] },
  zoneNames: false,
  keyFmt: '{floor}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', '3층': '3F', 1: '1F', 2: '2F', 3: '3F' },
  grid: {
    seat: { w: 0.86, h: 0.62 },
    rowPitch: 1,
    fit: { seat: 0.86, px: 11 },
    stage: { shape: 'rect', x: -3.37, y: -3.73, w: 19.7, h: 1.77 },
    zones: [
      { text: '1층', x: -13.2, y: -0.45 },
      { text: '2층', x: -13.2, y: 21.74 },
      { text: '3층', x: -13.2, y: 30.69 },
      { text: 'BOX1열', x: MD_BOX_L, y: 4.16 },
      { text: 'BOX2열', x: MD_BOX_R, y: 4.16 },
      { text: 'BOX1열', x: MD_BOX_L, y: 14.1 },
      { text: 'BOX2열', x: MD_BOX_R, y: 14.1 },
      { text: 'BOX1열', x: MD_BOX_L, y: 24.83 },
      { text: 'BOX2열', x: MD_BOX_R, y: 24.83 },
    ],
    anchor: { x: 6.5, y: 6.4 },
  },
  floors: [
    {
      label: '1층',
      rows: [
        /* 1~10열 — 왼쪽 블록 · 가운데 14석 · 오른쪽 블록(1열은 가운데 14석만) */
        mdRow('1', 0, 0, seat(1, 14), { labelText: '1' }),
        mdRow('2', MD_L - 2, 1, seat(1, 3), { labelText: '' }),
        mdRow('2', 0, 1, seat(4, 17), { labelText: '2' }),
        mdRow('2', MD_R, 1, seat(18, 20)),
        mdRow('3', MD_L - 4, 2, seat(1, 5)),
        mdRow('3', 0, 2, seat(6, 19), { labelText: '3' }),
        mdRow('3', MD_R, 2, seat(20, 24)),
        mdRow('4', MD_L - 4, 3, seat(1, 5)),
        mdRow('4', 0, 3, seat(6, 19), { labelText: '4' }),
        mdRow('4', MD_R, 3, seat(20, 24)),
        ...[5, 6, 7, 8, 9, 10].map((r) => {
          const y = r - 1;
          const first = (r - 5) * 6 + 1;
          return [
            mdRow(String(r), MD_L - 5, y, seat(1, 6)),
            mdRow(String(r), 0, y, seat(7, 20), { labelText: String(r) }),
            mdRow(String(r), MD_R, y, seat(21, 26)),
          ];
        }).flat(),
        /* 11열 — 가운데 12석 */
        mdRow('11', 1, 10.1, seat(1, 12), { labelText: '11' }),
        /* 12·13열 — 좌·중·우 세 조각 (8~11 | 12~15 | 16~22 · 8~10 | 11~13 | 14~20) */
        mdRow('12', 0.49, 12.14, seat(8, 11)),
        mdRow('12', 9.43, 12.14, seat(12, 15), { labelText: '12' }),
        mdRow('12', MD_R, 12.14, seat(16, 22)),
        mdRow('13', 1.48, 13.2, seat(8, 10)),
        mdRow('13', 9.43, 13.2, seat(11, 13), { labelText: '13' }),
        mdRow('13', MD_R, 13.2, seat(14, 20)),
        /* W1~W3 — 12·13열 왼쪽 자리 */
        mdRow('W', -7.84, 12.72, seat(1, 3), { dx: 2.32, labelText: 'W' }),
        /* BOX 1열·BOX 2열 1~5 — 양쪽 벽면 세로 열 */
        mdRow('BOX1', MD_BOX_L, 5, seat(1, 5), { dx: 0, dy: 1, labelText: '' }),
        mdRow('BOX2', MD_BOX_R, 5, seat(1, 5), { dx: 0, dy: 1, labelText: '' }),
      ],
    },
    {
      label: '2층',
      rows: [
        ...['1', '2', '3'].map((r, k) => {
          const y = 20.76 + k;
          return [
            mdRow(r, MD_L2 - 6, y, seat(1, 7)),
            mdRow(r, 0, y, seat(8, 21), { labelText: r }),
            mdRow(r, MD_R2, y, seat(22, 28)),
          ];
        }).flat(),
        mdRow('4', 0, 23.76, seat(1, 14), { labelText: '4' }),
        mdRow('W', 1.53, 25.94, seat(1, 6), { dx: 2.005, labelText: 'W' }),
        mdRow('BOX1', MD_BOX_L, 14.2, seat(1, 6), { dx: 0, dy: 1, labelText: '' }),
        mdRow('BOX2', MD_BOX_R, 14.2, seat(1, 6), { dx: 0, dy: 1, labelText: '' }),
      ],
    },
    {
      label: '3층',
      rows: [
        ...['1', '2', '3'].map((r, k) => {
          const y = 29.0 + k;
          return [
            mdRow(r, MD_L2 - 6, y, seat(1, 7)),
            mdRow(r, 0, y, seat(8, 21), { labelText: r }),
            mdRow(r, MD_R2, y, seat(22, 28)),
          ];
        }).flat(),
        mdRow('4', 1.45, 32.0, seat(1, 11), { labelText: '4' }),
        mdRow('BOX1', MD_BOX_L, 24.33, seat(1, 3), { dx: 0, dy: 1, labelText: '' }),
        mdRow('BOX2', MD_BOX_R, 24.33, seat(1, 3), { dx: 0, dy: 1, labelText: '' }),
      ],
    },
  ],
};

/* 국립정동극장 세실 (구. 세실극장) — 232석 (A열 64 · B열 106 · C열 61 + 휠체어석 1)
   (catalog/seatmaps/melo-seatmap.jpg · geumseong-seatmap.jpg · cheongsachorong-seatmap.jpg.
    A/B/C열은 좌석 번호가 블록 안에서 1번부터 이어지는 번호제라 열 이름을 A/B/C로 두고 번호를 그대로 쓴다)
   v3 · 34차 — 공식 도면 1:1 격자(grid) 재배치(이전: A 11줄 → B 11줄 → C 11줄 세로 3단 적층
    → 공식: 무대 아래 A(6석×11줄) | B(10석×11줄) | C(6석×11줄) 좌·중·우 가로 병렬):
     · 가로 좌표 — A 0~5칸 · B 7.5~16.5칸 · C 19~24칸(블록 사이 1.5칸 여백 · 공식 도면 23.6px/칸)
     · 세로 — 11줄, 한 줄 간격 0.9칸(공식 도면 21.1px/줄)
     · A열 9·10줄(49~58)은 오른쪽 한 칸 비움 · B열 9·10줄(81~96)은 왼쪽 한 칸 들여쓰기
     · C열 8·9줄 왼쪽 1~2칸은 휠체어 자리(45~48·50~53은 3~6칸 · 54~58은 2~6칸) —
       W열 1번(휠체어석 1)은 공식 도면 휠체어 아이콘 자리(C열 8·9줄 왼쪽 두 칸 가운데)에 둔다
     · 열 이름은 블록 머리(A열·B열·C열)로만 보이고 줄마다 반복하지 않는다(labelText '').
   좌석 키는 33차와 100% 동일 (A-1…64 · B-1…106 · C-1…42·45~48·50~64 · W-1). */
const JDS_P = 0.9;   /* 한 줄 간격 — 공식 도면 세로 21.1px / 가로 23.6px */
const jdsRow = (label, x, y, cells) => ({ label, labelText: '', x, y: +y.toFixed(2), dx: 1, dy: 0, cells });
const jdsAB = [[1, 6], [7, 12], [13, 18], [19, 24], [25, 30], [31, 36], [37, 42], [43, 48], [49, 53], [54, 58], [59, 64]];
const jeongdongSecil = {
  id: 'jeongdong_secil',
  name: '국립정동극장 세실 (구.세실극장)',
  aliases: ['국립정동극장 세실 (구.세실극장)', '국립정동극장 세실 (구.세실극장) (국립정동극장 세실 (구.세실극장))', '국립정동극장 세실', '세실극장'],
  match: /국립정동극장\s*세실|세실극장/i,
  matchRule: { include: ['국립정동극장세실'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  grid: {
    seat: { w: 0.88, h: 0.72 },
    rowPitch: JDS_P,
    fit: { seat: 0.88, px: 11.5 },
    stage: { shape: 'rect', x: -0.8, y: -5.0, w: 25.5, h: 1.6 },
    zones: [
      { text: 'A열', x: 2.5, y: -1.7 },
      { text: 'B열', x: 12, y: -1.7 },
      { text: 'C열', x: 21.5, y: -1.7 },
    ],
    anchor: { x: 12, y: 4.5 },
  },
  floors: [{
    label: '1층',
    rows: [
      /* A열 1~64번 — 왼쪽 블록(x 0~5): 6석씩 8줄, 49~58번은 5석(오른쪽 한 칸 비움), 59~64번은 6석 */
      ...jdsAB.map(([a, b], i) => jdsRow('A', 0, i * JDS_P, seat(a, b))),
      /* B열 1~106번 — 가운데 블록(x 7.5~16.5): 10석씩 8줄, 81~96번은 8석(왼쪽 한 칸 들여쓰기), 97~106번은 10석 */
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => jdsRow('B', 7.5, i * JDS_P, seat(i * 10 + 1, i * 10 + 10))),
      jdsRow('B', 7.5, 8 * JDS_P, [...blank(1), ...seat(81, 88)]),
      jdsRow('B', 7.5, 9 * JDS_P, [...blank(1), ...seat(89, 96)]),
      jdsRow('B', 7.5, 10 * JDS_P, seat(97, 106)),
      /* C열 1~61번 — 오른쪽 블록(x 19~24): 7줄(1~42) 뒤 8·9줄 왼쪽 두 칸이 휠체어 자리 */
      ...[0, 1, 2, 3, 4, 5, 6].map((i) => jdsRow('C', 19, i * JDS_P, seat(i * 6 + 1, i * 6 + 6))),
      jdsRow('C', 19, 7 * JDS_P, [...blank(2), ...seat(45, 48)]),
      jdsRow('C', 19, 8 * JDS_P, [...blank(2), ...seat(50, 53)]),
      jdsRow('C', 19, 9 * JDS_P, [...blank(1), ...seat(54, 58)]),
      jdsRow('C', 19, 10 * JDS_P, seat(59, 64)),
      /* 휠체어석 1 — 공식 도면 휠체어 아이콘 자리(C열 8·9줄 왼쪽 두 칸 가운데) */
      jdsRow('W', 19.5, 7.5 * JDS_P, [{ num: 1 }]),
    ],
  }],
};

/* 링크아트센터드림 드림3관 — 212석 (A~K열 204 + L열 1~8번)
   (catalog/seatmaps/heartbit-seatmap.jpg · jukeume-grade.jpg · chorok-grade.jpg ·
    herzklang-grade.jpg. L열은 공연에 따라 1~7번만 쓰거나 없는 경우가 있다) */
const linkdream3 = {
  id: 'linkdream3',
  name: '링크아트센터드림 드림3관',
  aliases: ['링크아트센터드림 드림3관', '링크아트센터드림 (드림 3관)', '링크아트센터드림 (드림3관)'],
  match: /드림\s*3\s*관/i,
  matchRule: { include: ['링크아트센터드림'], hall: '3관' },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      { label: 'A', cells: [...seat(1, 10), ...aisle(), ...seat(11, 20)] },
      { label: 'B', cells: [...seat(1, 10), ...aisle(), ...seat(11, 19)] },
      { label: 'C', cells: [...seat(1, 10), ...aisle(), ...seat(11, 20)] },
      { label: 'D', cells: [...seat(1, 10), ...aisle(), ...seat(11, 19)] },
      ...['E', 'F', 'G'].map((l) => ({ label: l, cells: [...seat(1, 7), ...aisle(), ...seat(8, 17)] })),
      ...['H', 'I', 'J'].map((l) => ({ label: l, cells: [...seat(1, 9), ...aisle(), ...seat(10, 19)] })),
      { label: 'K', cells: [...seat(1, 9), ...aisle(), ...seat(10, 18)] },
      { label: 'L', cells: seat(1, 8) },
    ],
  }],
};

/* 링크아트센터 (벅스홀) — 402석 + 휠체어석 1 (B열 오른쪽 끝)
   (catalog/seatmaps/shoot-the-crow-seatmap.jpg · blackmary-grade.jpg · traceu-grade.jpg.
    좌석 번호는 오른쪽이 1번이다 — 왼쪽 블록 21~28, 가운데 9~20, 오른쪽 1~8) */
const linkBugs = {
  id: 'link_bugs',
  name: '링크아트센터 (벅스홀)',
  aliases: ['링크아트센터 (벅스홀)', '링크아트센터 벅스홀', '벅스홀'],
  match: /벅스\s*홀/i,
  matchRule: { include: ['링크아트센터'], includeAny: ['벅스홀'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      { label: 'A', cells: [...seat(22, 18), ...aisle(), ...seat(17, 6), ...aisle(), ...seat(5, 1)] },
      { label: 'B', cells: [...seat(26, 20), ...aisle(), ...seat(19, 8), ...aisle(), ...seat(7, 1)] },
      ...['C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'].map((l) => ({ label: l, cells: [...seat(28, 21), ...aisle(), ...seat(20, 9), ...aisle(), ...seat(8, 1)] })),
      { label: 'L', cells: [...seat(25, 25), ...blank(1), ...seat(24, 21), ...aisle(), ...seat(20, 9), ...aisle(), ...seat(8, 1)] },
      { label: 'M', cells: [...seat(25, 25), ...blank(1), ...seat(24, 21), ...aisle(), ...seat(20, 9), ...aisle(), ...seat(8, 1)] },
      { label: 'N', cells: [...seat(25, 13), ...aisle(), ...seat(12, 1)] },
      { label: 'O', cells: [...seat(27, 13), ...aisle(), ...seat(12, 1)] },
      { label: 'W', cells: [{ num: 1 }] },
    ],
  }],
};

/* 예스24 스테이지 2관 — 1층 A~L열 226석 · 2층 M~O열 51석 = 277석
   (catalog/seatmaps/closer-grade.jpg · flower-grade.jpg · aprilfools-grade.jpg.
    K·L열 가운데는 콘솔 자리) */
const yes24_2 = {
  id: 'yes24_2',
  name: '예스24 스테이지 2관',
  aliases: ['예스24 스테이지 2관', '예스24 스테이지(구. DCF대명문화공장) (2관)', '예스24스테이지 2관', '예스24 스테이지 (2관)'],
  match: /예스\s*24\s*스테이지.*2\s*관/i,
  matchRule: { include: ['예스24스테이지'], exclude: ['아트원', '라이브홀'], hall: '2관' },
  zoneNames: false,
  keyFmt: '{floor}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  floors: [
    {
      label: '1층',
      rows: [
        { label: 'A', cells: [...blank(1), ...seat(1, 3), ...aisle(), ...seat(4, 14), ...aisle(), ...seat(15, 18), ...blank(1)] },
        { label: 'B', cells: [...seat(1, 4), ...aisle(), ...seat(5, 16), ...aisle(), ...seat(17, 20)] },
        { label: 'C', cells: [...seat(1, 4), ...aisle(), ...seat(5, 15), ...aisle(), ...seat(16, 19)] },
        { label: 'D', cells: [...seat(1, 4), ...aisle(), ...seat(5, 16), ...aisle(), ...seat(17, 20)] },
        { label: 'E', cells: [...seat(1, 4), ...aisle(), ...seat(5, 15), ...aisle(), ...seat(16, 19)] },
        ...['F', 'G', 'H', 'I'].map((l) => ({ label: l, cells: [...seat(1, 4), ...aisle(), ...seat(5, 16), ...aisle(), ...seat(17, 20)] })),
        { label: 'J', cells: [...blank(1), ...seat(1, 6), ...aisle(), ...seat(7, 15), ...aisle(), ...seat(16, 19), ...blank(1)] },
        { label: 'K', cells: [...seat(1, 7), ...aisle(), ...blank(3), ...seat(8, 14)] },
        { label: 'L', cells: [...seat(1, 8), ...aisle(), ...blank(3), ...seat(9, 17)] },
      ],
    },
    {
      label: '2층',
      rows: [
        { label: 'M', cells: seat(1, 17) },
        { label: 'N', cells: seat(1, 16) },
        { label: 'O', cells: seat(1, 18) },
      ],
    },
  ],
};

/* 홍익대 대학로 아트센터 (대극장) — 1층 449석(OP 32 · A 96 · B 217 · C 96 · 휠체어 8) · 2층 253석
   (catalog/seatmaps/six-seat-1f.jpg · six-seat-2f.jpg · paganini-grade.jpg ·
    fanletter-grade.jpg. 휠체어석 W1~W8은 1층 B구역 1열·16열 양 끝) */
const hongikSideCount = { 2: 6, 3: 6, 4: 6, 5: 5, 6: 5, 7: 6, 8: 6, 9: 6, 10: 6, 11: 6, 12: 6, 13: 5, 14: 5, 15: 5 };
const hongikCenterEnd = { 2: 14, 3: 15, 4: 14, 5: 15, 6: 14, 7: 15, 8: 14, 9: 15, 10: 14, 11: 15, 12: 14, 13: 15, 14: 14, 15: 15 };
const hongikBig = {
  id: 'hongik_big',
  name: '홍익대 대학로 아트센터 (대극장)',
  aliases: ['홍익대 대학로 아트센터 (대극장)', '홍익대 대학로 아트센터 대극장', '홍익대 대학로 아트센터'],
  match: /홍익대\s*대학로\s*아트센터.*대극장/i,
  matchRule: { include: ['홍익대대학로아트센터'], includeAny: ['대극장'], exclude: ['소극장'] },
  zoneNames: true,
  keyFmt: '{floor}-{zone}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  floors: [
    {
      label: '1층',
      rows: [
        /* OP구역 — 무대 앞 1열 1~14번 · 2열 1·2번 + 3~16번 + 17·18번 */
        { label: '1', cells: seat(1, 14, 'OP') },
        { label: '2', cells: [...seat(1, 2, 'OP'), ...aisle(), ...seat(3, 16, 'OP'), ...aisle(), ...seat(17, 18, 'OP')] },
        /* A·B·C구역 1~17열 */
        { label: '1', cells: [
          ...blank(1), ...seat(1, 5, 'A'), ...aisle(),
          { num: 1, zone: 'W' }, { num: 2, zone: 'W' }, ...seat(1, 7, 'B'), { num: 3, zone: 'W' }, { num: 4, zone: 'W' }, ...aisle(),
          ...seat(1, 5, 'C'), ...blank(1),
        ] },
        ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((r) => {
          const side = hongikSideCount[r];
          return {
            label: String(r),
            cells: [...seat(1, side, 'A'), ...aisle(), ...seat(1, hongikCenterEnd[r], 'B'), ...aisle(), ...seat(1, side, 'C')],
          };
        }),
        { label: '16', cells: [
          ...seat(1, 6, 'A'), ...aisle(),
          ...seat(1, 7, 'B'), { num: 5, zone: 'W' }, { num: 6, zone: 'W' }, { num: 7, zone: 'W' }, { num: 8, zone: 'W' }, ...aisle(),
          ...seat(1, 6, 'C'),
        ] },
        { label: '17', cells: [...seat(1, 6, 'A'), ...aisle(), ...blank(15), ...aisle(), ...seat(1, 6, 'C')] },
      ],
    },
    {
      label: '2층',
      rows: [
        /* A·C구역은 1~8열(각 6석), B구역은 1~11열 */
        ...[[15, 6], [14, 6], [15, 6], [14, 6], [15, 6], [14, 6], [15, 6], [14, 6]].map(([b, side], i) => ({
          label: String(i + 1),
          cells: [...seat(1, side, 'A'), ...aisle(), ...seat(1, b, 'B'), ...aisle(), ...seat(1, side, 'C')],
        })),
        { label: '9', cells: [...blank(6), ...aisle(), ...seat(1, 15, 'B'), ...aisle(), ...blank(6)] },
        { label: '10', cells: [...blank(6), ...aisle(), ...seat(1, 14, 'B'), ...aisle(), ...blank(6)] },
        { label: '11', cells: [...blank(6), ...aisle(), ...seat(1, 12, 'B'), ...aisle(), ...blank(6)] },
      ],
    },
  ],
};

/* 국립극장 (달오름극장) — 1층 350석(일반 344 + 휠체어 6) · 2층 142석 = 492석
   (catalog/seatmaps/dajeong-seatmap.jpg(2026-11) · ongong-seatmap.jpg · dangsin-seatmap.jpg,
    국립극장 공식 좌석배치도. A구역 좌 · B구역 중앙 · C구역 우 3블록.
    A·C 날개는 무대 쪽을 향한 부채꼴 — 줄이 20° 안팎 기울고 위로 갈수록 바깥으로 퍼진다.
    1층 M열은 6·7번·18·19번과 좌우 휠체어석 3석씩, 2층 F열은 가운데 B구역이 없다)
   v3 · 36차 — 공식 도면 1:1 격자(grid) 재배치(이전: A·B·C 블록과 줄을 전부 위→아래로 이어 붙여 평면화):
     · 1칸 = 공식 도면 18px · 한 줄 간격 24.3px · 좌석 칸 0.86×0.62칸
     · B구역(중앙) 1~12열은 수평 줄, 번호는 블록 가운데 정렬(위로 갈수록 좁아지는 부채꼴).
       M열은 B 6·7번(왼쪽) · 18·19번(오른쪽), 휠체어 W1~3(왼쪽)·W4~6(오른쪽).
     · A구역(왼쪽 날개)과 C구역(오른쪽 날개)은 줄마다 +20.4° / −20.4° 기울인 사선 줄 —
       도면처럼 무대(위)에서 바깥으로 벌어지고 좌석 타일도 줄 방향으로 돌아간다(rot).
     · 2층은 B 1~5열 수평 줄 + A·C 날개(약 ±14.2°) + F열 날개만(가운데 없음).
     · 구역 이름 A구역·B구역·C구역은 블록 위. 번호·열 이름은 35차와 100% 동일
       (1F-A-A-1… · 1F-B-A-1… · 1F-C-A-1… · 1F-W-M-1…6 · 1F-B-M-6·7·18·19 · 2F-…). */
const DAL_X0 = 376.3;   /* B구역 가운데(px) */
const DAL_Y0 = 551;     /* 1층 A열 높이(px) */
const DAL_COL = 18;     /* 1칸 = 공식 도면 18px */
const DAL_ROW = 24.27;  /* 1층 한 줄 간격 24.3px */
const dalX = (px) => +((px - DAL_X0) / DAL_COL).toFixed(2);
const dalY = (py) => +((py - DAL_Y0) / DAL_COL).toFixed(2);   /* 세로도 가로와 같은 18px 단위 */
const dalRow = (label, x, y, cells, extra = {}) => ({
  label, labelText: '', x, y, dx: 1, dy: 0, w: 0.86, h: 0.62, cells, ...extra,
});
/* 가운데 B구역 — 번호 a~b, 가운데 정렬 */
const dalCenter = (label, y, a, b) => dalRow(label, -((b - a) / 2), y, seat(a, b, 'B'), { labelText: '' });
/* 날개 A·C — 번호 a~b, 줄 방향(dx,dy)과 기울기(rot) */
const dalWing = (label, zone, xpx, ypx, a, b, dx, dy, rot, labelText = '') => ({
  label, labelText, x: dalX(xpx), y: dalY(ypx), dx: +dx.toFixed(3), dy: +dy.toFixed(3), rot,
  w: 0.78, h: 0.56, cells: seat(a, b, zone),
});
const DAL_W_DX = 17.7 / DAL_COL;   /* 1층 날개 좌석 걸음(칸) */
const DAL_W_DY = 6.6 / DAL_COL;   /* 날개 줄 기울기(칸) */
const DAL_2F_DX = 17 / DAL_COL;
const DAL_2F_DY = 4.3 / DAL_COL;
/* 1층 A구역(왼쪽 날개) A~L — [시작px x, 시작px y, 번호 a, 번호 b] */
const DAL_1FA = [
  [122, 492, 1, 9], [112, 516, 1, 9], [102, 540, 1, 9], [92, 564, 1, 9], [94, 592, 1, 8], [94, 618, 1, 8],
  [94, 646, 1, 7], [94, 673, 1, 6], [94, 700, 1, 6], [94, 728, 1, 5], [94, 754, 1, 5], [94, 782, 1, 5],
];
const DAL_1FC = [ /* 1층 C구역(오른쪽 날개) — A구역을 가운데 기준으로 뒤집은 자리 */
  [489.0, 544.8, 19, 27], [499.0, 568.8, 20, 28], [509.0, 592.8, 21, 29], [519.0, 616.8, 22, 30],
  [534.7, 638.2, 22, 29], [534.7, 664.2, 23, 30], [552.4, 685.6, 23, 29], [570.1, 706.0, 23, 28],
  [570.1, 733.0, 24, 29], [587.8, 754.4, 24, 28], [587.8, 780.4, 25, 29], [587.8, 808.4, 20, 24],
];
const DAL_2FA = [[159, 1010, 1, 5], [130, 1030, 1, 6], [136, 1055, 1, 5], [130, 1075, 1, 5], [138, 1101, 1, 4], [109, 1119, 1, 6]];
const DAL_2FC = [[534, 1043, 20, 24], [538, 1058, 22, 27], [527, 1073, 22, 26], [554, 1088, 23, 27], [558, 1103, 23, 26], [564, 1122, 22, 27]];
const daloreum = {
  id: 'daloreum',
  name: '국립극장 (달오름극장)',
  aliases: ['국립극장 (달오름극장)', '달오름극장', '국립극장 달오름극장'],
  match: /달오름/i,
  matchRule: { include: ['달오름극장'] },
  zoneNames: true,
  keyFmt: '{floor}-{zone}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  grid: {
    seat: { w: 0.86, h: 0.62 },
    rowPitch: 1,
    fit: { seat: 0.86, px: 11 },
    stage: { shape: 'rect', x: dalX(260), y: dalY(462), w: dalX(492) - dalX(260), h: dalY(520) - dalY(462) },
    zones: [
      { text: 'A구역', x: dalX(140), y: dalY(470) },
      { text: 'B구역', x: 0, y: -1.4 },
      { text: 'C구역', x: dalX(612), y: dalY(470) },
      { text: 'M열', x: dalX(210), y: dalY(836) },
      { text: '2층', x: 0, y: dalY(1008) },
      { text: 'A구역', x: dalX(120), y: dalY(1008) },
      { text: 'C구역', x: dalX(630), y: dalY(1008) },
    ],
    anchor: { x: 0, y: 5 },
  },
  floors: [
    {
      label: '1층',
      rows: [
        /* A구역(왼쪽 날개) A~L — +20.4° */
        ...DAL_1FA.map(([x, y, a, b], i) => dalWing('ABCDEFGHIJKL'[i], 'A', x, y, a, b, DAL_W_DX, DAL_W_DY, 20.4, 'ABCDEFGHIJKL'[i])),
        /* B구역(가운데) A~L — 수평 줄, 가운데 정렬 */
        dalCenter('A', 0, 10, 18), dalCenter('B', 1, 10, 19), dalCenter('C', 2, 10, 20), dalCenter('D', 3, 10, 21),
        dalCenter('E', 4, 9, 21), dalCenter('F', 5, 9, 22), dalCenter('G', 6, 8, 22), dalCenter('H', 7, 7, 22),
        dalCenter('I', 8, 7, 23), dalCenter('J', 9, 6, 23), dalCenter('K', 10, 6, 24), dalCenter('L', 11, 6, 19),
        /* C구역(오른쪽 날개) A~L — −20.4° */
        ...DAL_1FC.map(([x, y, a, b], i) => dalWing('ABCDEFGHIJKL'[i], 'C', x, y, a, b, DAL_W_DX, -DAL_W_DY, -20.4)),
        /* M열 — B 6·7(왼쪽) · 18·19(오른쪽) · 휠체어 W1~3(왼쪽) · W4~6(오른쪽) */
        dalRow('M', -7, 11.83, seat(6, 7, 'B'), { labelText: 'M' }),
        dalRow('M', 6, 11.83, seat(18, 19, 'B'), { labelText: '' }),
        dalRow('M', -15.8, 15.6, seat(1, 3, 'W'), { dx: 1.7, labelText: 'W' }),
        dalRow('M', 12.2, 15.6, seat(4, 6, 'W'), { dx: 1.7, labelText: '' }),
      ],
    },
    {
      label: '2층',
      rows: [
        ...DAL_2FA.map(([x, y, a, b], i) => dalWing('ABCDEF'[i], 'A', x, y, a, b, DAL_2F_DX, DAL_2F_DY, 14.2, 'ABCDEF'[i])),
        /* B구역 2층 A~E — 가운데 x 370px 정렬 */
        ...[
          [6, 19, 1036], [7, 21, 1058], [6, 21, 1078], [6, 22, 1099], [5, 22, 1121],
        ].map(([a, b, py], i) => ({
          label: 'ABCDE'[i], labelText: '', x: dalX(370) - (b - a) / 2, y: dalY(py),
          dx: 1, dy: 0, w: 0.86, h: 0.62, cells: seat(a, b, 'B'),
        })),
        ...DAL_2FC.map(([x, y, a, b], i) => dalWing('ABCDEF'[i], 'C', x, y, a, b, DAL_2F_DX, -DAL_2F_DY, -14.2)),
      ],
    },
  ],
};

/* 국립정동극장 (본관) — 340석 + 휠체어석 2 = 342
   (catalog/seatmaps/seom-seatmap.jpg · cheongsachorong-seatmap.jpg · piedpiper-seatmap.jpg.
    D·E·F열은 무대 앞 OP석(3줄), A·B·C열은 뒤 블록(13줄). B열 마지막 줄은 97번 + 휠체어 2석 + 98번)
   v3 · 34차 — 공식 도면 1:1 격자(grid) 재배치(이전: D열→E열→F열→A열→B열→C열 6개 층 세로 적층
    → 공식: 상단 OP석 D·E·F 3박스 가로 병렬 + 하단 A·B·C 3블록 가로 병렬):
     · 가로 좌표 — A 0~6칸 · B 8~15칸 · C 17~23칸(블록 사이 한 칸 통로 · 공식 도면 32.3px/칸)
     · OP석 — D는 A열 오른쪽 6칸에 맞춤(x 1~6) · E는 B열과 같은 x 8~15 · F는 C열 왼쪽 6칸(x 17~22)
     · 세로 — OP석 3줄(y 0~2) · A·B·C열 13줄(y 5~17, 공식 도면 31.6~32.4px/줄)
     · B열 13줄: 97(1번째 칸) · 휠체어 W1(2번째 칸) · W2(7번째 칸) · 98(8번째 칸)
     · 열 이름은 블록 머리(D열·E열·F열·A열·B열·C열)로만 보이고 줄마다 반복하지 않는다(labelText '').
   좌석 키는 33차와 100% 동일 (A-1…91 · B-1…98 · C-1…91 · D-1…18 · E-1…24 · F-1…18 · W-1·W-2). */
const JD_P = 1;   /* 한 줄 간격 — 공식 도면 세로 31.6px / 가로 32.3px */
const jdRow = (label, x, y, cells) => ({ label, labelText: '', x, y, dx: 1, dy: 0, cells });
const jeongdong = {
  id: 'jeongdong',
  name: '국립정동극장',
  aliases: ['국립정동극장'],
  match: /국립정동극장(?!\s*세실)/i,
  matchRule: { include: ['국립정동극장'], exclude: ['세실'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  grid: {
    seat: { w: 0.88, h: 0.76 },
    rowPitch: JD_P,
    fit: { seat: 0.88, px: 11 },
    stage: { shape: 'rect', x: -1.8, y: -3.6, w: 26.6, h: 1.25 },
    zones: [
      { text: 'D열', x: 3.5, y: -1.3 },
      { text: 'E열', x: 11.5, y: -1.3 },
      { text: 'F열', x: 19.5, y: -1.3 },
      { text: 'A열', x: 3, y: 3.9 },
      { text: 'B열', x: 11.5, y: 3.9 },
      { text: 'C열', x: 20, y: 3.9 },
    ],
    anchor: { x: 11.5, y: 11 },
  },
  floors: [{
    label: '1층',
    rows: [
      /* OP석 D·E·F — 무대 앞 3줄, 3박스 가로 병렬 */
      ...[0, 1, 2].map((r) => jdRow('D', 1, r * JD_P, seat(r * 6 + 1, r * 6 + 6))),
      ...[0, 1, 2].map((r) => jdRow('E', 8, r * JD_P, seat(r * 8 + 1, r * 8 + 8))),
      ...[0, 1, 2].map((r) => jdRow('F', 17, r * JD_P, seat(r * 6 + 1, r * 6 + 6))),
      /* A열 1~91 — 왼쪽 블록(x 0~6), 13줄 */
      ...Array.from({ length: 13 }, (_, i) => jdRow('A', 0, 5 + i * JD_P, seat(i * 7 + 1, i * 7 + 7))),
      /* B열 — 가운데 블록(x 8~15), 1~96 12줄 + 마지막 줄 97 · (휠체어 자리 6칸) · 98 */
      ...Array.from({ length: 12 }, (_, i) => jdRow('B', 8, 5 + i * JD_P, seat(i * 8 + 1, i * 8 + 8))),
      jdRow('B', 8, 5 + 12 * JD_P, [{ num: 97 }, ...blank(6), { num: 98 }]),
      /* C열 1~91 — 오른쪽 블록(x 17~23), 13줄 */
      ...Array.from({ length: 13 }, (_, i) => jdRow('C', 17, 5 + i * JD_P, seat(i * 7 + 1, i * 7 + 7))),
      /* 휠체어석 W1·W2 — B열 13줄의 2번째 칸(x 9) · 7번째 칸(x 14) */
      jdRow('W', 9, 5 + 12 * JD_P, [{ num: 1 }]),
      jdRow('W', 14, 5 + 12 * JD_P, [{ num: 2 }]),
    ],
  }],
};

/* 대학로 자유극장 (자유문화발전소) — 233석 (A~L열, 3블록)
   (catalog/seatmaps/punk-grade.jpg · othello-vendor-grade.jpg) */
const jayu = {
  id: 'jayu',
  name: '대학로 자유극장 (자유문화발전소)',
  aliases: ['대학로 자유극장 (자유문화발전소)', '대학로 자유극장 (자유문화발전소) (대학로 자유극장 (자유문화발전소) )', '대학로 자유극장', '자유극장', '자유문화발전소'],
  match: /자유극장|자유문화발전소/i,
  matchRule: { include: ['자유극장'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      { label: 'A', cells: [...blank(3), ...seat(4, 6), ...aisle(), ...seat(7, 13), ...aisle(), ...seat(14, 19)] },
      { label: 'B', cells: [...blank(2), ...seat(4, 6), ...aisle(), ...seat(7, 14), ...aisle(), ...seat(15, 20)] },
      { label: 'C', cells: [...seat(1, 6), ...aisle(), ...seat(7, 13), ...aisle(), ...seat(14, 20)] },
      { label: 'D', cells: [...seat(1, 6), ...aisle(), ...seat(7, 14), ...aisle(), ...seat(15, 21)] },
      { label: 'E', cells: [...seat(1, 6), ...aisle(), ...seat(7, 13), ...aisle(), ...seat(14, 20)] },
      { label: 'F', cells: [...seat(1, 6), ...aisle(), ...seat(7, 14), ...aisle(), ...seat(15, 20)] },
      { label: 'G', cells: [...seat(1, 6), ...aisle(), ...seat(7, 13), ...aisle(), ...seat(14, 20)] },
      { label: 'H', cells: [...seat(1, 6), ...aisle(), ...seat(7, 14), ...aisle(), ...seat(15, 20)] },
      { label: 'I', cells: [...seat(1, 6), ...aisle(), ...seat(7, 13), ...aisle(), ...seat(14, 19)] },
      { label: 'J', cells: [...seat(1, 6), ...aisle(), ...seat(7, 14), ...aisle(), ...seat(15, 20)] },
      { label: 'K', cells: [...seat(1, 6), ...aisle(), ...seat(7, 13), ...aisle(), ...seat(14, 20)] },
      { label: 'L', cells: [...seat(1, 6), ...aisle(), ...seat(7, 14), ...aisle(), ...seat(15, 20)] },
    ],
  }],
};

/* ── 115차 — 공용 극장 좌석배치도 2차 보강 (10곳) ─────────────────────
   catalog/seatmaps/ 의 공식 좌석배치도 이미지를 직접 판독해 옮긴 배치도.
   임의로 좌석을 만들지 않고 도면에 보이는 구역·열·번호만 담는다. */

/* 링크아트센터드림 (드림 4관) — 209석
   (catalog/seatmaps/doraonda-seatmap.jpg · trophyboys-grade.jpg ·
    parkyeol-seatmap.jpg · geulja-vendor.jpg. A~D열 1~19, E~G열 1~7 | 8~17,
    H~J열 1~9 | 10~19, K열 1~9 | 10~18, L열 1~7.
    공연에 따라 C열 19번은 없고(돌아온다만 19번까지), L열은 1~5번만 쓰거나(돌아온다·너를
    위한 글자) 아예 없다(박열).) */
const linkdream4 = {
  id: 'linkdream4',
  name: '링크아트센터드림 (드림 4관)',
  aliases: ['링크아트센터드림 (드림 4관)', '링크아트센터드림 (드림4관)', '링크아트센터드림 드림4관', '드림 4관'],
  match: /드림\s*4\s*관/i,
  matchRule: { include: ['링크아트센터드림'], hall: '4관' },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      ...['A', 'B', 'C', 'D'].map((l) => ({ label: l, cells: seat(1, 19) })),
      ...['E', 'F', 'G'].map((l) => ({ label: l, cells: [...seat(1, 7), ...aisle(), ...seat(8, 17)] })),
      ...['H', 'I', 'J'].map((l) => ({ label: l, cells: [...seat(1, 9), ...aisle(), ...seat(10, 19)] })),
      { label: 'K', cells: [...seat(1, 9), ...aisle(), ...seat(10, 18)] },
      { label: 'L', cells: seat(1, 7) },
    ],
  }],
};

/* 예스24아트원(구.대학로아트원씨어터) 2관 — 1층 가·A~J열 207석 · 2층 K~M열 62석 = 269석
   (catalog/seatmaps/heartsep-grade.jpg · heartsep-vendor.jpg · stravinsky-grade.jpg ·
    stravinsky-vendor.jpg · starcrossed-grade.jpg · mouthpiece-seatmap.jpg(예스24아트원 공식 PDF).
    번호는 왼쪽이 큰 번호다. 가열 1~19 · A열 22 · B열 21 · C열 22 · D열 21 · E열 22 ·
    F열 20 · G열 20 · H열 18 · I열 10~6 | CONTROL BOOTH | 5~1 · J열 12~7 | CONTROL BOOTH | 6~1 ·
    K열 19 · L열 20 · M열 23. 공식 PDF(2025-08)·스타크로스드는 가열 없이 1층 188석이고,
    하트셉수트·스트라빈스키 차트에는 가열(1~19)이 더 있다) */
const yes24_artwon2 = {
  id: 'yes24_artwon2',
  name: '예스24아트원(구.대학로아트원씨어터) (2관)',
  aliases: ['예스24아트원(구.대학로아트원씨어터) (2관)', '예스24아트원 (2관)', '예스24아트원 2관', '대학로아트원씨어터 2관', '대학로아트원 (2관)'],
  match: /아트원.*2\s*관/i,
  matchRule: { include: ['아트원'], includeAny: ['2관'], exclude: ['1관', '3관', '스테이지'], hall: '2관' },
  zoneNames: false,
  keyFmt: '{floor}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  floors: [
    {
      label: '1층',
      rows: [
        { label: '가', cells: [...blank(3), ...seat(19, 1)] },
        { label: 'A', cells: seat(22, 1) },
        { label: 'B', cells: [...blank(1), ...seat(21, 1)] },
        { label: 'C', cells: seat(22, 1) },
        { label: 'D', cells: [...blank(1), ...seat(21, 1)] },
        { label: 'E', cells: seat(22, 1) },
        { label: 'F', cells: [...blank(2), ...seat(20, 1)] },
        { label: 'G', cells: [...blank(2), ...seat(20, 1)] },
        { label: 'H', cells: [...blank(4), ...seat(18, 1)] },
        { label: 'I', cells: [...blank(2), ...seat(10, 6), ...blank(6), ...seat(5, 1)] },
        { label: 'J', cells: [...seat(12, 7), ...blank(8), ...seat(6, 1)] },
      ],
    },
    {
      label: '2층',
      rows: [
        { label: 'K', cells: [...blank(3), ...seat(19, 1)] },
        { label: 'L', cells: [...blank(2), ...seat(20, 1)] },
        { label: 'M', cells: seat(23, 1) },
      ],
    },
  ],
};

/* 유니플렉스 1관(대극장) — 1층 1~20열 424석 · 2층 1~10열 231석 = 655석
   (catalog/seatmaps/antlers-grade.jpg · antlers-vendor.jpg · hague-grade.jpg ·
    hague-vendor.jpg · goddess-grade.jpg · eternity-seatmap.jpg.
    번호는 왼쪽 1~6 | 가운데 7~17/18/19 | 오른쪽 20~25(1층), 18~24(2층).
    휠체어석은 번호 없이 ♿ 아이콘만 있다 — 1층 9·10열 왼쪽 1석씩, 1층 10열 뒤 4석, 2층 1열 왼쪽 1석) */
const unipluxRows1F = [
  [4, 6, 7, 18, 20, 22],
  [4, 6, 7, 19, 20, 22],
  [3, 6, 7, 18, 20, 23],
  [2, 6, 7, 17, 20, 24],
  [2, 6, 7, 18, 20, 24],
  [1, 6, 7, 17, 20, 25],
  [1, 6, 7, 16, 20, 25],
  [1, 6, 7, 17, 20, 25],
  [3, 6, 7, 16, 20, 25],
  [3, 6, 7, 17, 20, 25],
  [3, 6, 7, 15, 20, 25],
  [1, 6, 7, 16, 20, 25],
  [1, 6, 7, 17, 20, 25],
  [1, 6, 7, 16, 20, 25],
  [1, 6, 7, 17, 20, 25],
  [1, 6, 7, 16, 20, 25],
  [1, 6, 7, 17, 20, 25],
  [3, 6, 7, 16, 20, 25],
  [3, 6, 7, 16, 20, 25],
  [2, 6, 7, 16, 20, 25],
];
const unipluxRows2F = [
  [3, 6, 7, 17, 18, 24],
  [1, 6, 7, 17, 18, 24],
  [1, 6, 7, 17, 18, 24],
  [1, 6, 7, 17, 18, 24],
  [1, 6, 7, 17, 18, 24],
  [1, 6, 7, 17, 18, 24],
  [1, 6, 7, 17, 18, 24],
  [1, 6, 7, 17, 18, 24],
  [3, 6, 8, 17, 18, 24],
  [3, 6, 9, 17, 18, 24],
];
const unipluxRow = (label, [l0, l1, c0, c1, r0, r1]) => ({
  label,
  cells: [...blank(l0 - 1), ...seat(l0, l1), ...aisle(), ...seat(c0, c1), ...aisle(), ...seat(r0, r1)],
});
const uniplux1 = {
  id: 'uniplux1',
  name: '유니플렉스 1관(대극장)',
  aliases: ['유니플렉스 (1관(대극장))', '유니플렉스 1관(대극장)', '유니플렉스 1관 (대극장)', '유니플렉스 1관', '유니플렉스 대극장'],
  match: /유니플렉스.*1\s*관|유니플렉스.*대극장/i,
  matchRule: { include: ['유니플렉스'], hall: '1관' },
  zoneNames: false,
  keyFmt: '{floor}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  floors: [
    { label: '1층', rows: unipluxRows1F.map((r, i) => unipluxRow(String(i + 1), r)) },
    { label: '2층', rows: unipluxRows2F.map((r, i) => unipluxRow(String(i + 1), r)) },
  ],
};

/* 플러스씨어터(구. 컬처스페이스 엔유) — 1층 A~O열 238석 · 2층 P~T열 74석 = 312석
   (catalog/seatmaps/sidereus-grade.jpg · sidereus-vendor.jpg · littlehoops-grade.jpg ·
    littlehoops-vendor.jpg · nanjangi-grade.jpg · nanjangi-vendor.jpg · yeonpyeonji-vendor-grade.jpg.
    A·B·D·F·H·J열 1~4 | 5~15 | 16~19 · C·E·G·I·K열 1~4 | 5~14 | 15~18 · L열 1~2 | 3~13 | 14~17 ·
    M열 1~2 | 3~4 | 5~8 · N열 1~2 | 3~4 · O열 1~5 · 2층 P·Q열 1~16, R·S·T열 1~14) */
const plusRows1F = [
  ['A', [1, 4], [5, 15], [16, 19]],
  ['B', [1, 4], [5, 15], [16, 19]],
  ['C', [1, 4], [5, 14], [15, 18]],
  ['D', [1, 4], [5, 15], [16, 19]],
  ['E', [1, 4], [5, 14], [15, 18]],
  ['F', [1, 4], [5, 15], [16, 19]],
  ['G', [1, 4], [5, 14], [15, 18]],
  ['H', [1, 4], [5, 15], [16, 19]],
  ['I', [1, 4], [5, 14], [15, 18]],
  ['J', [1, 4], [5, 15], [16, 19]],
  ['K', [1, 4], [5, 14], [15, 18]],
  ['L', [1, 2], [3, 13], [14, 17]],
  ['M', [1, 2], [3, 4], [5, 8]],
  ['N', [1, 2], [3, 4]],
  ['O', [1, 5]],
];
const plusRow = ([label, ...segs]) => {
  const cells = [];
  let pos = 1;
  let first = true;
  for (const [a, b] of segs) {
    if (!first) cells.push(...aisle());
    if (a > pos) cells.push(...blank(a - pos));
    cells.push(...seat(a, b));
    pos = b + 1;
    first = false;
  }
  return { label, cells };
};
const plusTheater = {
  id: 'plus_theater',
  name: '플러스씨어터(구. 컬처스페이스 엔유)',
  aliases: ['플러스씨어터(구. 컬처스페이스 엔유)', '플러스씨어터(구. 컬처스페이스 엔유) (플러스씨어터(구. 컬처스페이스 엔유))', '플러스씨어터', '컬처스페이스 엔유'],
  match: /플러스\s*씨어터|컬처스페이스\s*엔유/i,
  matchRule: { include: ['플러스씨어터'] },
  zoneNames: false,
  keyFmt: '{floor}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  floors: [
    { label: '1층', rows: plusRows1F.map(plusRow) },
    {
      label: '2층',
      rows: [
        { label: 'P', cells: seat(1, 16) },
        { label: 'Q', cells: seat(1, 16) },
        { label: 'R', cells: seat(1, 14) },
        { label: 'S', cells: seat(1, 14) },
        { label: 'T', cells: seat(1, 14) },
      ],
    },
  ],
};

/* KT&G 상상마당 대치아트홀 — 가 121석 · 나 180석 · 다 121석 = 422석
   (catalog/seatmaps/gorae-seatmap.jpg · loveletter-seatmap.jpg · brahms-seatmap.jpg.
    가·나·다 3구역 1~13열. 가·다 1열 1~10, 2열 1~10, 3~10열 1~11, 11열 1~3 + 4~7, 12·13열 1~3.
    나 1열 1~8 → 12열 1~19 → 13열 1~18. 러브레터 도면은 구역을 좌·중·우로 적는다.
    11열 가운데와 그 아래 휠체어 자리는 번호 없는 아이콘)
   v3 · 48차 — 공식 도면 1:1 격자(grid) 재배치(이전: 3구역을 한 줄로 이어 붙인 직선 3블록):
     · 1칸 = 공식 도면 18.55px · 한 줄 간격 19.6px(≈1.06칸) · 좌석 칸 0.86×0.86칸
     · 가구역(왼쪽) — 1번 쪽(10번째 칸) 맞춤: 1·2열 1~10(1~10칸) · 3~10열 1~11(0~10칸) ·
       11열 1~3(0~2칸) + 4~7(7~10칸) · 12·13열 1~3(8~10칸)
     · 나구역(가운데) — 줄마다 한 칸씩 자란다: 1열 19~26칸 · 2열 18~26칸 · 3열 17~26칸 … 12열 13~31칸 · 13열 13~30칸
     · 다구역(오른쪽) — 34칸부터 왼쪽 맞춤: 1·2열 1~10(34~43칸) · 3~10열 1~11(34~44칸) ·
       11열 1~4(34~37칸) + 5~7(41~43칸) · 12·13열 1~3(34~36칸)
   좌석 키는 47차와 100% 동일 (가-1-1… · 나-1-1… · 다-1-1…). */
const daechiRowY = [0, 1.08, 2.12, 3.18, 4.23, 5.28, 6.33, 7.39, 8.45, 9.49, 10.57, 11.59, 12.67];   /* 1~13열 */
const daechiMidX = [19, 18, 17, 17, 16, 16, 15, 15, 14, 14, 13, 13, 13];
const daechiMidCnt = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 18];
const daechiRow = (label, y, x, cells, labelText = '') => ({ label, labelText, x, y, dx: 1, dy: 0, cells });
const daechiArthall = {
  id: 'daechi_arthall',
  name: 'KT&G 상상마당 대치아트홀',
  aliases: ['KT&G 상상마당 대치아트홀', 'KT&G 상상마당 대치 아트홀', '상상마당 대치아트홀'],
  match: /상상마당\s*대치|대치\s*아트홀/i,
  matchRule: { include: ['상상마당'], includeAny: ['대치'] },
  zoneNames: true,
  keyFmt: '{zone}-{row}-{num}',
  grid: {
    seat: { w: 0.86, h: 0.86 },
    rowPitch: 1.06,
    fit: { seat: 0.86, px: 10.5 },
    stage: { shape: 'rect', x: -0.5, y: -4.5, w: 45.5, h: 2.1 },
    zones: [
      { text: '가', x: 5, y: -1.15 },
      { text: '나', x: 21.5, y: -1.15 },
      { text: '다', x: 39.3, y: -1.15 },
    ],
    anchor: { x: 21.5, y: 6.4 },
  },
  floors: [{
    label: '1층',
    rows: Array.from({ length: 13 }, (_, i) => {
      const n = i + 1;
      const y = daechiRowY[i];
      const out = [];
      let left;
      if (i === 10) left = [...seat(1, 3, '가'), ...blank(4), ...seat(4, 7, '가')];
      else left = seat(1, i < 2 ? 10 : (i >= 11 ? 3 : 11), '가');
      const lx = i < 2 ? 1 : (i >= 11 ? 8 : 0);
      out.push(daechiRow(String(n), y, lx, left));
      /* 10열부터는 '10열' 글자가 넓어 가운데 블록 첫 좌석과 닿는다 — 빈 줄에 이름만 두어 블록 사이 통로에 앉힌다.
         v3 · 63차 — 좌석 칸이 0개인 줄은 venues.json 검증(`좌석 칸이 없습니다`)에 걸려, 한 칸 폭 빈 칸(gap)을 둔 이름 전용 줄로 적는다(좌석·자리표시 좌표 변화 없음). */
      if (i >= 9) out.push({ label: String(n), labelText: rowText(String(n)), x: i === 9 ? 12.95 : 12.45, y, dx: 1, dy: 0, cells: blank(1) });
      out.push(daechiRow(String(n), y, daechiMidX[i], seat(1, daechiMidCnt[i], '나'), i >= 9 ? '' : rowText(String(n))));
      let right;
      if (i === 10) right = [...seat(1, 4, '다'), ...blank(3), ...seat(5, 7, '다')];
      else right = seat(1, i < 2 ? 10 : (i >= 11 ? 3 : 11), '다');
      out.push(daechiRow(String(n), y, 34, right));
      return out;
    }).flat(),
  }],
};

/* LG아트센터 서울 (LG SIGNATURE 홀) — 1층 749석 · 2층 315석 · 3층 278석 = 1,342석
   (catalog/seatmaps/chicago-seatmap.jpg · dracula-grade.jpg · dracula-vendor.jpg ·
    beetlejuice-grade.jpg · beetlejuice-vendor.jpg.
    1층 OP1~OP5열(무대 앞) + BL·BR(1~6) + 1~23열 · 2층 BL·BR(1~4) + 1~8열 · 3층 1~8열.
    드라큘라 도면에는 OP3~OP5만 그려져 있고 OP1·OP2는 시카고 도면 기준.
    1층 22~23열 가운데와 23열 좌우 끝은 휠체어석 표시(드라큘라 도면 파랑)) */
const lgRow = (label, segs) => {
  const cells = [];
  let pos = 1;
  let first = true;
  for (const [a, b] of segs) {
    if (!first) cells.push(...aisle());
    if (a > pos) cells.push(...blank(a - pos));
    cells.push(...seat(a, b));
    pos = b + 1;
    first = false;
  }
  return { label, cells };
};
const lgRows1F = [
  ['OP1', [[10, 25]]],
  ['OP2', [[7, 9], [10, 24], [29, 31]]],
  ['OP3', [[6, 9], [10, 25], [29, 32]]],
  ['OP4', [[6, 9], [10, 26], [29, 32]]],
  ['OP5', [[6, 9], [10, 27], [29, 32]]],
  ['1', [[6, 9], [10, 28], [29, 32]]],
  ['2', [[6, 9], [10, 27], [29, 32]]],
  ['3', [[6, 9], [10, 28], [29, 32]]],
  ['4', [[5, 9], [10, 27], [29, 33]]],
  ['5', [[5, 9], [10, 26], [29, 33]]],
  ['6', [[5, 9], [10, 26], [29, 33]]],
  ['7', [[4, 9], [10, 26], [29, 34]]],
  ['8', [[4, 9], [10, 26], [29, 34]]],
  ['9', [[4, 9], [10, 27], [29, 34]]],
  ['10', [[4, 9], [10, 27], [29, 34]]],
  ['11', [[4, 9], [10, 28], [29, 34]]],
  ['12', [[5, 9], [10, 27], [29, 33]]],
  ['13', [[6, 9], [10, 28], [29, 32]]],
  ['14', [[8, 9], [10, 27], [29, 30]]],
  ['15', [[11, 27]]],
  ['16', [[15, 22]]],
  ['17', [[1, 9], [10, 28], [29, 37]]],
  ['18', [[1, 9], [10, 27], [29, 37]]],
  ['19', [[1, 9], [10, 28], [29, 37]]],
  ['20', [[1, 9], [10, 27], [29, 37]]],
  ['21', [[1, 9], [10, 13], [25, 28], [29, 37]]],
  ['22', [[1, 9], [10, 12], [26, 28], [29, 37]]],
  ['23', [[2, 9], [29, 36]]],
];
const lgRows2F = [
  ['1', [[1, 13], [14, 28], [33, 45]]],
  ['2', [[2, 13], [14, 29], [33, 44]]],
  ['3', [[3, 13], [14, 30], [33, 43]]],
  ['4', [[4, 13], [14, 31], [33, 42]]],
  ['5', [[4, 13], [14, 32], [33, 42]]],
  ['6', [[5, 13], [14, 31], [33, 41]]],
  ['7', [[5, 13], [14, 32], [33, 41]]],
  ['8', [[5, 13], [14, 32], [33, 41]]],
];
const lgRows3F = [
  ['1', [[1, 12], [13, 27], [32, 43]]],
  ['2', [[2, 12], [13, 28], [32, 42]]],
  ['3', [[2, 12], [13, 29], [32, 42]]],
  ['4', [[3, 12], [13, 30], [32, 41]]],
  ['5', [[3, 12], [13, 31], [32, 41]]],
  ['6', [[4, 12], [13, 30], [32, 40]]],
  ['7', [[6, 12], [13, 31], [32, 38]]],
  ['8', [[13, 28]]],
];
const lgSignature = {
  id: 'lg_signature',
  name: 'LG아트센터 서울 (LG SIGNATURE 홀)',
  aliases: ['LG아트센터 서울 (LG SIGNATURE 홀)', 'LG아트센터 서울 LG SIGNATURE 홀', 'LG아트센터 서울 (LG시그니처 홀)', 'LG SIGNATURE 홀'],
  match: /LG\s*SIGNATURE|LG\s*시그니처/i,
  matchRule: { include: ['LG아트센터서울'], includeAny: ['SIGNATURE', '시그니처'] },
  zoneNames: false,
  keyFmt: '{floor}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', '3층': '3F', 1: '1F', 2: '2F', 3: '3F' },
  floors: [
    {
      label: '1층',
      rows: [
        ...lgRows1F.slice(0, 5).map(([l, s]) => lgRow(l, s)),
        { label: 'BL', cells: seat(1, 6) },
        { label: 'BR', cells: seat(1, 6) },
        ...lgRows1F.slice(5).map(([l, s]) => lgRow(l, s)),
      ],
    },
    {
      label: '2층',
      rows: [
        { label: 'BL', cells: seat(1, 4) },
        { label: 'BR', cells: seat(1, 4) },
        ...lgRows2F.map(([l, s]) => lgRow(l, s)),
      ],
    },
    { label: '3층', rows: lgRows3F.map(([l, s]) => lgRow(l, s)) },
  ],
};

/* NOL 씨어터 대학로 우리카드홀 — 1층 608석(OP석 17 포함) · 2층 317석(BOX 8 포함) = 925석
   (catalog/seatmaps/shingwa-seatmap.jpg(NOL 씨어터 대학로 공식 시설 안내) · doolittle-grade.jpg ·
    doolittle-vendor.jpg · secretly-grade.jpg.
    공식 시설 안내는 935석(1층 618·2층 317) — 19열 D1~D10 10석은 번호가 글자(D)라 배치도에 넣지 않았다
    (닥터 두리틀 차트에는 그 자리가 휠체어석 아이콘). OP석 1~17 · 1층 1~20열 3블록 ·
    2층 BOX 1~8 + 1~10열. 1층 1열은 가운데 블록뿐이고 20열은 양옆 4석씩뿐이다) */
const nolWooriRows1F = [
  ['1', [[10, 27]]],
  ['2', [[6, 9], [10, 26], [28, 31]]],
  ['3', [[6, 9], [10, 27], [28, 31]]],
  ['4', [[5, 9], [10, 26], [28, 32]]],
  ['5', [[4, 9], [10, 27], [28, 33]]],
  ['6', [[3, 9], [10, 26], [28, 34]]],
  ['7', [[3, 9], [10, 27], [28, 34]]],
  ['8', [[2, 9], [10, 26], [28, 35]]],
  ['9', [[3, 9], [10, 27], [28, 34]]],
  ['10', [[1, 9], [10, 26], [28, 36]]],
  ['11', [[1, 9], [10, 27], [28, 36]]],
  ['12', [[1, 9], [10, 26], [28, 36]]],
  ['13', [[2, 9], [10, 27], [28, 35]]],
  ['14', [[2, 9], [10, 26], [28, 35]]],
  ['15', [[2, 9], [10, 27], [28, 35]]],
  ['16', [[1, 9], [10, 26], [28, 36]]],
  ['17', [[1, 9], [10, 27], [28, 36]]],
  ['18', [[1, 9], [10, 26], [28, 36]]],
  ['19', [[1, 1], [12, 25], [36, 36]]],
  ['20', [[1, 4], [33, 36]]],
];
const nolWooriRows2F = [
  ['1', [[2, 9], [10, 26], [28, 35]]],
  ['2', [[2, 9], [10, 27], [28, 35]]],
  ['3', [[1, 9], [10, 26], [28, 36]]],
  ['4', [[1, 9], [10, 27], [28, 36]]],
  ['5', [[1, 9], [10, 26], [28, 36]]],
  ['6', [[1, 9], [10, 27], [28, 36]]],
  ['7', [[1, 9], [10, 26], [28, 36]]],
  ['8', [[3, 7], [12, 25], [30, 34]]],
  ['9', [[3, 8], [12, 24], [29, 34]]],
  ['10', [[10, 25]]],
];
const nolDaehakroWoori = {
  id: 'nol_daehakro_woori',
  name: 'NOL 씨어터 대학로 (우리카드홀)',
  aliases: ['NOL 씨어터 대학로 (구. 대학로뮤지컬센터) (우리카드홀 )', 'NOL 씨어터 대학로 (구. 대학로뮤지컬센터) (우리카드홀)', 'NOL 씨어터 대학로 우리카드홀', 'NOL 씨어터 대학로 (우리카드홀)', '우리카드홀'],
  match: /우리카드\s*홀/i,
  matchRule: { include: ['우리카드홀'] },
  zoneNames: false,
  keyFmt: '{floor}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  floors: [
    {
      label: '1층',
      rows: [
        { label: 'OP', cells: seat(1, 17) },
        ...nolWooriRows1F.map(([l, s]) => lgRow(l, s)),
      ],
    },
    {
      label: '2층',
      rows: [
        { label: 'BOX', cells: [...seat(1, 4), ...aisle(), ...seat(5, 8)] },
        ...nolWooriRows2F.map(([l, s]) => lgRow(l, s)),
      ],
    },
  ],
};

/* 동덕여대공연예술센터 (코튼홀) — 가열 1~107 · 나열 1~187 · 다열 1~107 = 401석
   (catalog/seatmaps/pan-grade.jpg · pan-vendor.jpg · iceforest-vendor-grade.jpg · jonguigiwon-grade.jpg.
    가·나·다 3구역이 앞줄부터 번호가 이어지는 번호제 —
    가·다열 17줄(1~6 · 7~13 · 14~20 · 21~27 · 28~32 · 33~38 · 39~44 · 45~51 · 52~58 · 59~65 ·
    66~70 · 71~75 · 76~81 · 82~87 · 88~94 · 95~101 · 102~107), 나열 17줄 각 1~11번씩 1~187)
   v3 · 34차 — 공식 도면 1:1 격자(grid) 재배치(이전: 가 17줄 → 나 17줄 → 다 17줄 세로 3단 적층
    → 공식: 무대 아래 가(7칸) | 나(11칸) | 다(7칸) 3구역 가로 병렬 17행):
     · 가로 좌표 — 가 0~6칸 · 나 7.7~17.7칸 · 다 19.4~25.4칸(공식 도면 26.6px/칸)
     · 세로 — 17줄, 한 줄 간격 1.35칸(공식 도면 36px/줄, 좌석 칸이 세로로 긴 모양)
     · 가는 짧은 줄을 오른쪽 7번째 칸에 맞추고(왼쪽 비움) · 다는 왼쪽부터 채운다(공식 도면과 같은 정렬)
     · 구역 이름은 위 머리(가·나·다), 줄 번호 1~17은 가 블록 왼쪽에 작게(labelText) 보인다.
   좌석 키는 33차와 100% 동일 (가-1…107 · 나-1…187 · 다-1…107). */
const COT_P = 1.35;   /* 한 줄 간격 — 공식 도면 세로 36px / 가로 26.6px */
const cottonSide = [[1, 6], [7, 13], [14, 20], [21, 27], [28, 32], [33, 38], [39, 44], [45, 51], [52, 58], [59, 65], [66, 70], [71, 75], [76, 81], [82, 87], [88, 94], [95, 101], [102, 107]];
const cottonGaLead = [1, 0, 0, 0, 2, 1, 1, 0, 0, 0, 2, 2, 1, 1, 0, 0, 1];   /* 가 블록 짧은 줄의 왼쪽 빈 칸 수 */
const dongdukCotton = {
  id: 'dongduk_cotton',
  name: '동덕여대공연예술센터 (코튼홀)',
  aliases: ['동덕여대공연예술센터 (코튼홀)', '동덕여자대학교 공연예술센터 코튼홀', '동덕여대공연예술센터 코튼홀', '코튼홀'],
  match: /동덕여.*코튼|코튼\s*홀/i,
  matchRule: { include: ['동덕여'], includeAny: ['코튼홀'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  grid: {
    seat: { w: 0.86, h: 1.16 },
    rowPitch: COT_P,
    fit: { seat: 0.86, px: 10.5 },
    stage: { shape: 'rect', x: -0.4, y: -4.9, w: 26.3, h: 1.4 },
    zones: [
      { text: '가', x: 3, y: -1.85 },
      { text: '나', x: 12.7, y: -1.85 },
      { text: '다', x: 22.4, y: -1.85 },
    ],
    anchor: { x: 12.2, y: 8 * COT_P },
  },
  floors: [{
    label: '1층',
    rows: [
      /* 가열 1~107 — 왼쪽 블록(x 0~6), 짧은 줄은 왼쪽을 비워 오른쪽에 맞춤. 줄 번호 1~17을 왼쪽에 보인다 */
      ...cottonSide.map(([a, b], i) => ({
        label: '가', labelText: String(i + 1), x: 0, y: +(i * COT_P).toFixed(2), dx: 1, dy: 0,
        cells: [...(cottonGaLead[i] ? blank(cottonGaLead[i]) : []), ...seat(a, b)],
      })),
      /* 나열 1~187 — 가운데 블록(x 7.7~17.7), 17줄 × 11석 */
      ...Array.from({ length: 17 }, (_, i) => ({ label: '나', labelText: '', x: 7.7, y: +(i * COT_P).toFixed(2), dx: 1, dy: 0, cells: seat(i * 11 + 1, i * 11 + 11) })),
      /* 다열 1~107 — 오른쪽 블록(x 19.4~25.4), 짧은 줄은 왼쪽부터 채움 */
      ...cottonSide.map(([a, b], i) => ({ label: '다', labelText: '', x: 19.4, y: +(i * COT_P).toFixed(2), dx: 1, dy: 0, cells: seat(a, b) })),
    ],
  }],
};

/* 두산아트센터 (연강홀) — 1층 A·B·C구역 399석 · 2층 D·E·F구역 232석 = 631석
   (catalog/seatmaps/fleabag-seatmap.jpg(두산아트센터 공식 좌석배치도) · letmefly-grade.jpg ·
    letmefly-vendor.jpg · ppangya-vendor-grade.jpg.
    공식 도면 헤더에는 1층 389석으로 적혀 있으나 도면에 그려진 번호 좌석을 그대로 세면 399석이다.
    A구역 1열 9~14 → 12열 1~14 · B구역 1~14(12줄) · C구역 1열 1~3 · 2열 1~7 · 3열 1~9 · 4열 1~10 ·
    5열 1~9 · 6열 1~11 · 7~9열 1~7 · 10~11열 1~8 · 12열 1~9 ·
    2층 D 1~6열(1~11 · 2~11 · 4~11 · 5~11 · 2~11 · 1~11) · E 1~4열 1~18 · 5열 3~18 · 6열 3~14 ·
    F 1열 1~11 · 2~3열 1~13 · 4열 1~14 · 5~6열 3~14.
    렛미플라이 차트는 A구역 최대 13번(D열 6열은 11번까지)이라 공연별 차이가 있다) */
const doosanA = [[9, 14], [7, 14], [5, 14], [3, 14], [5, 14], [3, 14], [3, 14], [3, 14], [2, 14], [2, 14], [1, 14], [1, 14]];
const doosanC = [[1, 3], [1, 7], [1, 9], [1, 10], [1, 9], [1, 11], [1, 7], [1, 7], [1, 7], [1, 8], [1, 8], [1, 9]];
const doosanD = [[1, 11], [2, 11], [4, 11], [5, 11], [2, 11], [1, 11]];
const doosanE = [[1, 18], [1, 18], [1, 18], [1, 18], [3, 18], [3, 14]];
const doosanF = [[1, 11], [1, 13], [1, 13], [1, 14], [3, 14], [3, 14]];
const doosanBlock = (zone, [a, b]) => ({ label: zone, cells: [...blank(a - 1), ...seat(a, b, zone)] });
const doosanYonkang = {
  id: 'doosan_yonkang',
  name: '두산아트센터 (연강홀)',
  aliases: ['두산아트센터 (연강홀)', '두산아트센터 연강홀', '연강홀'],
  match: /연강\s*홀/i,
  matchRule: { include: ['두산아트센터'], includeAny: ['연강홀'] },
  zoneNames: true,
  keyFmt: '{zone}-{row}-{num}',
  floors: [
    {
      label: '1층',
      rows: Array.from({ length: 12 }, (_, i) => ({
        label: String(i + 1),
        cells: [
          ...doosanBlock('A', doosanA[i]).cells, ...aisle(),
          ...seat(1, 14, 'B'), ...aisle(),
          ...seat(doosanC[i][0], doosanC[i][1], 'C'),
        ],
      })),
    },
    {
      label: '2층',
      rows: Array.from({ length: 6 }, (_, i) => ({
        label: String(i + 1),
        cells: [
          ...doosanBlock('D', doosanD[i]).cells, ...aisle(),
          ...doosanBlock('E', doosanE[i]).cells, ...aisle(),
          ...doosanBlock('F', doosanF[i]).cells,
        ],
      })),
    },
  ],
};

/* 링크아트센터 (페이코홀) — A~S열 475석
   (catalog/seatmaps/mahagoni-seatmap.jpg · sachanmi2-vendor-grade.jpg · historyboys-vendor-grade.jpg.
    A열 1~4 | 5~16 | 17~22 · B열 1~4 | 5~16 | 17~23 · C~F열 1~6 | 7~18 | 19~26 ·
    G열 1~5 | 6~17 | 18~25 · H~M열 1~6 | 7~18 | 19~26 · N·O열 1~5 | 6~17 | 18~25 ·
    P·Q열 1~6 | 7~18 | 19~26 · R열 1~2 | 3~19 | 20~27 · S열 1~8 | 9~16.
    B열 왼쪽의 W는 번호 없는 휠체어석 1자리) */
const paycoRows = [
  ['A', [1, 4], [5, 16], [17, 22]],
  ['B', [1, 4], [5, 16], [17, 23]],
  ['C', [1, 6], [7, 18], [19, 26]],
  ['D', [1, 6], [7, 18], [19, 26]],
  ['E', [1, 6], [7, 18], [19, 26]],
  ['F', [1, 6], [7, 18], [19, 26]],
  ['G', [1, 5], [6, 17], [18, 25]],
  ['H', [1, 6], [7, 18], [19, 26]],
  ['I', [1, 6], [7, 18], [19, 26]],
  ['J', [1, 6], [7, 18], [19, 26]],
  ['K', [1, 6], [7, 18], [19, 26]],
  ['L', [1, 6], [7, 18], [19, 26]],
  ['M', [1, 6], [7, 18], [19, 26]],
  ['N', [1, 5], [6, 17], [18, 25]],
  ['O', [1, 5], [6, 17], [18, 25]],
  ['P', [1, 6], [7, 18], [19, 26]],
  ['Q', [1, 6], [7, 18], [19, 26]],
  ['R', [1, 2], [3, 19], [20, 27]],
  ['S', [1, 8], [9, 16]],
];
const linkPayco = {
  id: 'link_payco',
  name: '링크아트센터 (페이코홀)',
  aliases: ['링크아트센터 (페이코홀)', '링크아트센터 페이코홀', '페이코홀'],
  match: /페이코\s*홀/i,
  matchRule: { include: ['링크아트센터'], includeAny: ['페이코홀'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{ label: '1층', rows: paycoRows.map(plusRow) }],
};

/* ── 116차 — 공용 극장 좌석배치도 3차 보강 (10곳) ─────────────────────
   catalog/seatmaps/ 의 공식 좌석배치도 이미지를 직접 판독해 옮긴 배치도.
   임의로 좌석을 만들지 않고 도면에 보이는 구역·열·번호만 담는다. */

/* 링크아트센터드림 (드림 2관) — 211석
   (catalog/seatmaps/fated-seatmap.jpg · ayeogo-vendor.jpg · outcast-grade.jpg.
    A~D열 1~10 | 11~20(B·D열 11~19) · E~G열 1~7 | 8~17 · H~J열 1~9 | 10~19 ·
    K열 1~9 | 10~18 · L열 1~7. A여고 사서 도면은 J·K열 왼쪽 2·3번 사이에 출입구 통로가 있다) */
const linkdream2 = {
  id: 'linkdream2',
  name: '링크아트센터드림 (드림 2관)',
  aliases: ['링크아트센터드림 (드림 2관)', '링크아트센터드림 (드림2관)', '링크아트센터드림 드림2관', '드림 2관'],
  match: /드림\s*2\s*관/i,
  matchRule: { include: ['링크아트센터드림'], hall: '2관' },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      ...[['A', 20], ['B', 19], ['C', 20], ['D', 19]].map(([l, r]) => ({ label: l, cells: [...seat(1, 10), ...aisle(), ...seat(11, r)] })),
      ...['E', 'F', 'G'].map((l) => ({ label: l, cells: [...blank(2), ...seat(1, 7), ...aisle(), ...seat(8, 17)] })),
      ...['H', 'I', 'J'].map((l) => ({ label: l, cells: [...seat(1, 2), ...seat(3, 9), ...aisle(), ...seat(10, 19)] })),
      { label: 'K', cells: [...seat(1, 2), ...seat(3, 9), ...aisle(), ...seat(10, 18)] },
      { label: 'L', cells: seat(1, 7) },
    ],
  }],
};

/* 브이씨어터 — 85석 (가~아열 8줄, 번호는 오른쪽이 1번)
   (catalog/seatmaps/jikso-grade.jpg(2026-10) · nalgae-seatmap.jpg · seogeul-seatmap.jpg(2026-01).
    2026-01 도면은 가~사열 7줄(사열 9~6 | 5~1)이고, 2026-10 직소 도면은 사열이 8~5 | 4~1로
    바뀌고 맨 뒤 아열(9~6 | 5~1)이 더해져 가~아열 8줄이다 — 최신 도면을 따랐다.
    가열 15~1 한 줄 · 나·다열 14~4 | 3~1 · 라열 9~5 | 4~1 · 마·바·사열 8~5 | 4~1 · 아열 9~6 | 5~1) */
const vTheater = {
  id: 'v_theater',
  name: '브이씨어터',
  aliases: ['브이씨어터', '브이 씨어터', 'V씨어터'],
  match: /브이\s*씨어터|V\s*씨어터/i,
  matchRule: { include: ['브이씨어터'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      { label: '가', cells: seat(15, 1) },
      { label: '나', cells: [...seat(14, 4), ...aisle(), ...seat(3, 1)] },
      { label: '다', cells: [...seat(14, 4), ...aisle(), ...seat(3, 1)] },
      gapRow(),
      { label: '라', cells: [...seat(9, 5), ...aisle(), ...seat(4, 1)] },
      { label: '마', cells: [...blank(1), ...seat(8, 5), ...aisle(), ...seat(4, 1)] },
      { label: '바', cells: [...blank(1), ...seat(8, 5), ...aisle(), ...seat(4, 1)] },
      { label: '사', cells: [...blank(1), ...seat(8, 5), ...aisle(), ...seat(4, 1)] },
      { label: '아', cells: [...seat(9, 6), ...blank(1), ...aisle(), ...seat(5, 1)] },
    ],
  }],
};

/* 세종문화회관 (세종S씨어터) — 1층 181석 · 2층 132석 = 313석
   (catalog/seatmaps/nature-grade.jpg · nature-presale.jpg(2026-07) · wasp-grade.jpg(2026-03).
    1층 OP석 3줄 1~51 · 1층 1~6열(1열 ♿1·♿2·3~9·♿10·♿11, 2~6열 1~15) ·
    1층 L열 1~22(두 줄: 12~22와 1~11) · 1층 R열 1~22(1~11과 12~22) ·
    2층 고정석 1~5열 1~20 · 2층 L·R열 1~16.
    wasp 도면은 1층 1~7열(7줄)이었고, 2026-07 네이처 도면은 1~6열로 바뀌었다.
    튜링머신 도면(2025-12)은 무대를 가운데 두고 C구역(무대 위 1~3열)·B·D구역(좌우 1~13열)을 두는
    다른 구성이라 따르지 않았다)
   v3 · 36차 — 공식 도면 1:1 격자(grid) 재배치(이전: L·R 사이드 열을 가로 행으로 이어 붙임):
     · 1칸 = 공식 도면 30px · 한 줄 간격 23px(≈0.77칸) · 좌석 칸 0.86×0.62칸
     · 1층 L열(왼쪽)·R열(오른쪽)은 공식 도면처럼 사이드 두 줄짜리 세로 기둥(11줄 × 2열 = 22석):
       L은 왼쪽 줄 12~22 · 오른쪽 줄 1~11, R은 왼쪽 줄 1~11 · 오른쪽 줄 12~22.
     · 2층 L·R열 16석은 도면처럼 1층 양옆 벽면의 세로 기둥(1~7 위 · 8~16 아래, 사이 한 줄 여백).
     · 1층 1열은 ♿1·♿2(넓은 두 칸) | 3~9 | ♿10·♿11(넓은 두 칸) — 도면의 넓은 휠체어 칸 그대로.
     · 2층 고정석 1~5열(1~20)은 1층 아래 가로 블록.
   좌석 키는 35차와 100% 동일 (1F-OP-1…51 · 1F-1-1…11 · 1F-2-1…1F-6-15 · 1F-L-1…22 · 1F-R-1…22 ·
    2F-1-1…2F-5-20 · 2F-L-1…16 · 2F-R-1…16). */
const SJS_P = 0.767;   /* 한 줄 간격(칸) — 공식 도면 세로 23px / 가로 30px */
const sjsRow = (label, x, y, cells, extra = {}) => ({ label, labelText: '', x: +x.toFixed(2), y: +y.toFixed(2), dx: 1, dy: 0, cells, ...extra });
const sejongS = {
  id: 'sejong_s',
  name: '세종문화회관 (세종S씨어터)',
  aliases: ['세종문화회관 (세종S씨어터)', '세종문화회관 세종S씨어터', '세종S씨어터', '세종 S씨어터'],
  match: /세종\s*S\s*씨어터/i,
  matchRule: { include: ['세종문화회관'], includeAny: ['S씨어터'] },
  zoneNames: false,
  keyFmt: '{floor}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  grid: {
    seat: { w: 0.86, h: 0.62 },
    rowPitch: SJS_P,
    fit: { seat: 0.86, px: 10.5 },
    stage: { shape: 'rect', x: -1.45, y: -6.57, w: 16.63, h: 5.2 },
    zones: [
      { text: 'L열', x: -4.12, y: -3.3 },
      { text: 'R열', x: 17.6, y: -3.3 },
      { text: '1F', x: 7, y: 9.4 },
      { text: '2F', x: 7, y: 15.9 },
      { text: 'L열', x: -7.13, y: -4.9 },
      { text: 'R열', x: 21.13, y: -4.9 },
    ],
    anchor: { x: 7, y: 5 },
  },
  floors: [
    {
      label: '1층',
      rows: [
        /* OP석 1~51 — 무대 앞 3줄(17석×3) */
        sjsRow('OP', -1, 0, seat(1, 17)),
        sjsRow('OP', -1, 0.75, seat(18, 34)),
        sjsRow('OP', -1, 1.5, seat(35, 51)),
        /* 1열 — ♿1·♿2(두 칸 너비) | 3~9 | ♿10·♿11(두 칸 너비) */
        sjsRow('1', 0.5, 3.55, [{ num: 1, zone: 'W' }, { num: 2, zone: 'W' }], { dx: 2, w: 1.85, h: 0.62 }),
        sjsRow('1', 4, 3.55, seat(3, 9)),
        sjsRow('1', 11.5, 3.55, [{ num: 10, zone: 'W' }, { num: 11, zone: 'W' }], { dx: 2, w: 1.85, h: 0.62 }),
        /* 2~6열 — 15석씩 5줄 */
        ...[2, 3, 4, 5, 6].map((r, k) => sjsRow(String(r), 0, +(4.30 + k * SJS_P).toFixed(2), seat(1, 15))),
        /* 1층 L열(왼쪽) — 세로 두 줄: 왼쪽 12~22 · 오른쪽 1~11 */
        sjsRow('L', -4.12, -1.8, seat(12, 22), { dx: 0, dy: SJS_P, labelText: '' }),
        sjsRow('L', -3.10, -1.8, seat(1, 11), { dx: 0, dy: SJS_P, labelText: '' }),
        /* 1층 R열(오른쪽) — 왼쪽 1~11 · 오른쪽 12~22 */
        sjsRow('R', 17.10, -1.8, seat(1, 11), { dx: 0, dy: SJS_P, labelText: '' }),
        sjsRow('R', 18.10, -1.8, seat(12, 22), { dx: 0, dy: SJS_P, labelText: '' }),
      ],
    },
    {
      label: '2층',
      rows: [
        ...['1', '2', '3', '4', '5'].map((r, k) => sjsRow(r, -2.5, +(11.83 + k * SJS_P).toFixed(2), seat(1, 20))),
        /* 2층 L·R열 16석 — 1층 양옆 벽면의 세로 기둥(1~7 위 · 8~16 아래) */
        sjsRow('L', -7.13, -3.28, [...seat(1, 7), ...blank(1.26), ...seat(8, 16)], { dx: 0, dy: 0.77 }),
        sjsRow('R', 21.13, -3.28, [...seat(1, 7), ...blank(1.26), ...seat(8, 16)], { dx: 0, dy: 0.77 }),
      ],
    },
  ],
};

/* 예술의전당 [서울] (자유소극장) — 1층 162석(A 85 · B 77) · 2층 45석 · 3층 30석 = 237석
   (catalog/seatmaps/umimachi-seatmap.jpg(2026-11) · turkishblues-grade.jpg · clublatin-grade.jpg.
    1층 A·B블록 1~9열(A 1~10, B 1~9 — 1열은 A 6~10 · B 1~5이고 양 끝에 번호 없는 휠체어석 ♿ 2+2) ·
    2층 1~45번(왼쪽 사이드 1~14 · 뒤 15~23·24~31 · 오른쪽 사이드 32~45) ·
    3층 46~75번(왼쪽 46~55 · 뒤 56~60·61~65 · 오른쪽 66~75). 2·3층은 번호가 이어지는 단일 번호제) */
const sacJaru = {
  id: 'sac_jaru',
  name: '예술의전당 [서울] (자유소극장)',
  aliases: ['예술의전당 [서울] (자유소극장)', '예술의전당 자유소극장', '예술의전당 서울 자유소극장', '자유소극장'],
  match: /자유\s*소극장/i,
  matchRule: { include: ['예술의전당'], includeAny: ['자유소극장'] },
  zoneNames: true,
  keyFmt: '{floor}-{zone}{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', '3층': '3F', 1: '1F', 2: '2F', 3: '3F' },
  floors: [
    {
      label: '1층',
      rows: [
        { label: '1', cells: [...blank(2), ...seat(6, 10, 'A'), ...aisle(2), ...seat(1, 5, 'B'), ...blank(2)] },
        ...[2, 3, 4, 5, 6, 7, 8, 9].map((r) => ({ label: String(r), cells: [...seat(1, 10, 'A'), ...aisle(2), ...seat(1, 9, 'B')] })),
      ],
    },
    { label: '2층', rows: [{ label: '', cells: seat(1, 45) }] },
    { label: '3층', rows: [{ label: '', cells: seat(46, 75) }] },
  ],
};

/* 예스24 스테이지 3관 (구. 수현재씨어터) — 255석
   (catalog/seatmaps/human-vendor-grade.jpg(2026-11) · unbenannt-presale.jpg · unbenannt-vendor.jpg ·
    elephant-vendor.jpg. 1~14열 3블록 —
    1·3·7·8·9·10·11·12열 1~4 | 5~15 | 16~19 · 2·4·6열 1~4 | 5~14 | 15~18 ·
    5열 3~4 | 5~15 | 16~19 · 6열 2~4 | 5~14 | 15~18 · 13열 1~4 | 6~15 | 16~19 ·
    14열 1~3 | 8~15 | 16~19. 네 장 모두 좌석 번호가 같다) */
const yes24_3 = {
  id: 'yes24_3',
  name: '예스24 스테이지 3관',
  aliases: ['예스24 스테이지(구. DCF대명문화공장) (3관(구. 수현재씨어터))', '예스24 스테이지 3관', '예스24 스테이지(구. DCF대명문화공장) (3관)', '예스24스테이지 3관', '예스24 스테이지 3관(구. 수현재씨어터)', '수현재씨어터'],
  match: /예스\s*24\s*스테이지.*3\s*관/i,
  matchRule: { include: ['예스24스테이지'], exclude: ['아트원', '라이브홀'], hall: '3관' },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      { label: '1', cells: [...seat(1, 4), ...aisle(), ...seat(5, 15), ...aisle(), ...seat(16, 19)] },
      { label: '2', cells: [...seat(1, 4), ...aisle(), ...seat(5, 14), ...aisle(), ...seat(15, 18)] },
      { label: '3', cells: [...seat(1, 4), ...aisle(), ...seat(5, 15), ...aisle(), ...seat(16, 19)] },
      { label: '4', cells: [...seat(1, 4), ...aisle(), ...seat(5, 14), ...aisle(), ...seat(15, 18)] },
      { label: '5', cells: [...blank(2), ...seat(3, 4), ...aisle(), ...seat(5, 15), ...aisle(), ...seat(16, 19)] },
      { label: '6', cells: [...blank(1), ...seat(2, 4), ...aisle(), ...seat(5, 14), ...aisle(), ...seat(15, 18)] },
      ...[7, 8, 9, 10, 11, 12].map((r) => ({ label: String(r), cells: [...seat(1, 4), ...aisle(), ...seat(5, 15), ...aisle(), ...seat(16, 19)] })),
      { label: '13', cells: [...seat(1, 4), ...aisle(), ...blank(1), ...seat(6, 15), ...aisle(), ...seat(16, 19)] },
      { label: '14', cells: [...seat(1, 3), ...aisle(), ...blank(3), ...seat(8, 15), ...aisle(), ...seat(16, 19)] },
    ],
  }],
};

/* 유니플렉스 3관(소극장 · Theater GREEN) — 202석 + 휠체어석 3
   (catalog/seatmaps/thechoice-seatmap.jpg · actormusician-seatmap.jpg(NOL 유니플렉스 공식 홈페이지),
    midnight-seatmap.jpg(2026-11, 공연별 예매처 배치도).
    공식 홈페이지 도면: 2열 17 · 3열 18 · 4열 17 · 5열 18 · 6열 17 · 7열 18 · 8열 17 · 9열 17 ·
    10열 15 · 11열 15 · 12열 13 · 13열 12 · 14열 3~10(♿ 2석 왼쪽 + ♿ 1석 오른쪽).
    미드나잇 THE FINAL 도면은 11~14열이 각 1~10·1~10·1~10·1~9로 적혀 공연별 차이가 있다) */
const uniplux3 = {
  id: 'uniplux3',
  name: '유니플렉스 3관(소극장)',
  aliases: ['유니플렉스 (3관(소극장))', '유니플렉스 3관(소극장)', '유니플렉스 3관 (소극장)', '유니플렉스 3관', '유니플렉스 소극장'],
  match: /유니플렉스.*3\s*관|유니플렉스.*소극장/i,
  matchRule: { include: ['유니플렉스'], hall: '3관' },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      { label: '2', cells: [...blank(1), ...seat(1, 17)] },
      { label: '3', cells: seat(1, 18) },
      { label: '4', cells: [...blank(1), ...seat(1, 17)] },
      { label: '5', cells: seat(1, 18) },
      { label: '6', cells: [...blank(1), ...seat(1, 17)] },
      { label: '7', cells: seat(1, 18) },
      { label: '8', cells: [...blank(1), ...seat(1, 17)] },
      { label: '9', cells: [...blank(1), ...seat(1, 17)] },
      { label: '10', cells: [...blank(2), ...seat(1, 15)] },
      { label: '11', cells: [...blank(2), ...seat(1, 15)] },
      { label: '12', cells: [...blank(3), ...seat(1, 13)] },
      { label: '13', cells: [...blank(4), ...seat(1, 12)] },
      { label: '14', cells: [...blank(5), ...seat(3, 10)] },
    ],
  }],
};

/* 충무아트센터 (대극장) — 1,240석 (1층 689 · 2층 283 · 3층 268)
   1층 A·B·C구역 1~20열 + 2층 A·B·C구역 + 3층 A·B·C구역
   (catalog/seatmaps/rebecca-grade.jpg · rebecca-vendor.jpg(2026-12) · swingdays-grade.jpg ·
    hanbok-grade.jpg · hanbok-vendor.jpg.
    1층 A 1~3열 1~7 · 4열 1~8 · 5~20열 1~9 + W1~W6 · B 1~20열 17/16 교대 · C 1~3열 1~7 ·
    4열 1~8 · 5~20열 1~9 · 21열 1~7 ·
    2층 A 1~6열 1~9 · 7열 1~7 · B 1~7열 16/15 교대 · 8~10열 1~11 · 11열 1~8 · C 1~6열 1~9 + W1~W6 ·
    2층 사이드 S1~S6(좌·우) · 3층 A·C 1~8열 1~9 · B 1~8열 16/15 교대.
    레베카 도면에는 사이드 S1~S6이 그려져 있지 않고, 한복 입은 남자·스윙 데이즈 도면에는 있다.
    한복 도면 2층 B 10열은 1~10이었으나 레베카 도면은 1~11이다)
   v3 · 36차 — 공식 도면 1:1 격자(grid) 재배치(이전: 3개 층 모든 블록을 세로 1열로 이어 붙임):
     · 1칸 = 공식 도면 24px · 한 줄 간격 22px(≈0.917칸) · 좌석 칸 0.86×0.66칸
     · A구역 0~8열 · B구역 10~26열 · C구역 28~36열 세 블록 가로 병렬(도면과 같은 열 위치):
       A·C는 1~3열 7석(2~8·28~34) · 4열 8석(1~8·28~35) · 5~20열 9석(0~8·28~36),
       B는 홀수 열 17석(10~26) · 짝수 열 16석(10~25) 왼쪽 맞춤.
     · 1층 W1~W6은 A구역 21열 자리(2~7칸), C 21열은 29~35칸.
     · 2층 사이드 S1~S6(한복 입은 남자 도면)은 도면처럼 A구역 왼쪽 끝(0칸)·C구역 오른쪽 끝(36칸)
       위쪽 세로 6줄(2층 1열 바로 위)에 세로 열로 두었다.
     · 2층 C구역 W1~W6은 C 7열 자리(29~34칸). 3층은 1~8열 세 블록 가로 병렬.
   좌석 키는 35차와 100% 동일 (1F-A-1-1… 1F-A-W-1…6 · 1F-C-21-1…7 · 2F-A-S-1…6 · 2F-C-W-1…6 …). */
const CMB_P = 0.917;   /* 한 줄 간격(칸) — 공식 도면 세로 22px / 가로 24px */
const cmbRow = (label, x, y, cells, zone, extra = {}) => ({
  label, labelText: '', x, y: +y.toFixed(2), dx: 1, dy: 0, w: 0.86, h: 0.66,
  cells, ...extra,
});
const chungmuBig = {
  id: 'chungmu_big',
  name: '충무아트센터 (대극장)',
  aliases: ['충무아트센터 (대극장)', '충무아트센터 대극장'],
  match: /충무아트센터.*대극장/i,
  matchRule: { include: ['충무아트센터'], includeAny: ['대극장'], exclude: ['중극장', '블랙'] },
  zoneNames: true,
  keyFmt: '{floor}-{zone}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', '3층': '3F', 1: '1F', 2: '2F', 3: '3F' },
  grid: {
    seat: { w: 0.86, h: 0.66 },
    rowPitch: CMB_P,
    fit: { seat: 0.86, px: 11.5 },
    stage: { shape: 'rect', x: 3, y: -5.6, w: 29.9, h: 2.1 },
    zones: [
      { text: 'A구역', x: 4, y: -1.9 },
      { text: 'B구역', x: 18.5, y: -1.9 },
      { text: 'C구역', x: 32.5, y: -1.9 },
      { text: '2층', x: -4.2, y: 24.0 },
      { text: 'A구역', x: 4, y: 24.0 },
      { text: 'B구역', x: 18.5, y: 24.0 },
      { text: 'C구역', x: 32.5, y: 24.0 },
      { text: '3층', x: -4.2, y: 35.8 },
      { text: 'A구역', x: 4, y: 35.8 },
      { text: 'B구역', x: 18.5, y: 35.8 },
      { text: 'C구역', x: 32.5, y: 35.8 },
      { text: 'S', x: -1.4, y: 19.5 },
      { text: 'S', x: 37.4, y: 19.5 },
    ],
    anchor: { x: 18.5, y: 8 },
  },
  floors: [
    {
      label: '1층',
      rows: (() => {
        const rows = [];
        for (let r = 1; r <= 20; r += 1) {
          const aCnt = r <= 3 ? 7 : r === 4 ? 8 : 9;
          const bCnt = r % 2 === 1 ? 17 : 16;
          const y = (r - 1) * CMB_P;
          rows.push(
            cmbRow(String(r), 9 - aCnt, y, seat(1, aCnt, 'A'), 'A'),
            cmbRow(String(r), 10, y, seat(1, bCnt, 'B'), 'B', { labelText: String(r) }),
            cmbRow(String(r), 28, y, seat(1, aCnt, 'C'), 'C'),
          );
        }
        rows.push(cmbRow('W', 2, 20 * CMB_P, seat(1, 6, 'A'), 'A', { labelText: '' }));
        rows.push(cmbRow('21', 29, 20 * CMB_P, seat(1, 7, 'C'), 'C'));
        return rows;
      })(),
    },
    {
      label: '2층',
      rows: (() => {
        const rows = [];
        for (let r = 1; r <= 11; r += 1) {
          const y = 25.0 + (r - 1) * CMB_P;
          if (r <= 6) {
            rows.push(
              cmbRow(String(r), 0, y, seat(1, 9, 'A'), 'A'),
              cmbRow(String(r), 10, y, seat(1, r % 2 === 1 ? 16 : 15, 'B'), 'B', { labelText: String(r) }),
              cmbRow(String(r), 28, y, seat(1, 9, 'C'), 'C'),
            );
          } else if (r === 7) {
            rows.push(
              cmbRow('7', 0, y, seat(1, 7, 'A'), 'A'),
              cmbRow('7', 10, y, seat(1, 16, 'B'), 'B', { labelText: '7' }),
              cmbRow('W', 29, y, seat(1, 6, 'C'), 'C'),
            );
          } else {
            rows.push(cmbRow(String(r), r <= 10 ? 12 : 13, y, seat(1, r <= 10 ? 11 : 8, 'B'), 'B', { labelText: String(r) }));
          }
        }
        /* 2층 사이드 S1~S6 — A구역 왼쪽 끝(0칸)·C구역 오른쪽 끝(36칸) 위쪽 세로 6줄 */
        for (let k = 0; k < 6; k += 1) {
          const y = 25.0 - (6 - k) * CMB_P;
          rows.push(cmbRow('S', 0, y, [{ num: k + 1, zone: 'A' }], 'A', { dx: 0, dy: 1, labelText: '' }));
          rows.push(cmbRow('S', 36, y, [{ num: k + 1, zone: 'C' }], 'C', { dx: 0, dy: 1, labelText: '' }));
        }
        return rows;
      })(),
    },
    {
      label: '3층',
      rows: Array.from({ length: 8 }, (_, i) => {
        const r = i + 1;
        const y = 36.8 + (r - 1) * CMB_P;
        return [
          cmbRow(String(r), 0, y, seat(1, 9, 'A'), 'A'),
          cmbRow(String(r), 10, y, seat(1, r % 2 === 1 ? 16 : 15, 'B'), 'B', { labelText: String(r) }),
          cmbRow(String(r), 28, y, seat(1, 9, 'C'), 'C'),
        ];
      }).flat(),
    },
  ],
};

/* 홍익대 대학로 아트센터 (소극장) — 124석 (A~I열 9줄 2블록)
   (catalog/seatmaps/ripley-seatmap.jpg(2026-11) — A열 1~6 | 7~12, B~I열 1~7 | 8~14.
    인화 도면(2026-03)은 A·C구역 6열×11번 + B구역 4열, 벙커 트릴로지 도면(2025-10)은
    돌출 무대에 A·C구역 3열 + B구역 4열인 다른 구성이라 최신 리플리 도면을 따랐다) */
const hongikSmall = {
  id: 'hongik_small',
  name: '홍익대 대학로 아트센터 (소극장)',
  aliases: ['홍익대 대학로 아트센터 (소극장)', '홍익대 대학로 아트센터 소극장', '홍익대 아트센터 소극장'],
  match: /홍익대\s*대학로\s*아트센터.*소극장/i,
  matchRule: { include: ['홍익대대학로아트센터'], includeAny: ['소극장'], exclude: ['대극장'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      { label: 'A', cells: [...blank(1), ...seat(1, 6), ...aisle(), ...seat(7, 12), ...blank(2)] },
      ...['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'].map((l) => ({ label: l, cells: [...seat(1, 7), ...aisle(), ...seat(8, 14)] })),
    ],
  }],
};

/* NOL 씨어터 대학로 우리투자증권홀 (구. 중극장) — 1층 348석 · 2층 153석 = 501석
   (catalog/seatmaps/choir-seatmap.jpg(NOL 씨어터 대학로 공식 홈페이지) · karamazov-seatmap.jpg.
    1층 1~14열 — 1열 가운데 8~11 · D1~D5 · 21~24, 왼쪽 1~7번 블록(2열 6~7 … 11~14열 1~7),
    오른쪽 25~31번 블록(2열 25~26 … 11~14열 25~31), 가운데 8~23/24번.
    19열 D1~D10처럼 글자 번호 D1~D5 5석은 번호 좌석이 아니라 넣지 않았다(공식 안내에 포함).
    2층 1~5열 — 왼쪽 1~8 · 가운데 9~25/24 · 오른쪽 26~33) */
const nolInvestLeft1F = [[], [6, 7], [6, 7], [5, 7], [5, 7], [4, 7], [4, 7], [3, 7], [2, 7], [2, 7], [1, 7], [1, 7], [1, 7], [1, 7]];
const nolInvestRight1F = [[], [25, 26], [25, 26], [25, 27], [25, 27], [25, 28], [25, 28], [25, 29], [25, 30], [25, 30], [25, 31], [25, 31], [25, 31], [25, 31]];
const nolInvestRows1F = Array.from({ length: 14 }, (_, i) => {
  const r = i + 1;
  const cells = [];
  const [la, lb] = nolInvestLeft1F[i];
  if (la) cells.push(...blank(la - 1), ...seat(la, lb));
  else cells.push(...blank(7));
  cells.push(...aisle());
  if (r === 1) cells.push(...seat(8, 11), ...blank(5), ...seat(21, 24));
  else cells.push(...seat(8, r % 2 === 1 ? 24 : 23));
  cells.push(...aisle());
  const [ra, rb] = nolInvestRight1F[i];
  if (ra) cells.push(...seat(ra, rb), ...blank(7 - (rb - 24)));
  else cells.push(...blank(7));
  return { label: String(r), cells };
});
const nolInvest2F = [
  [[3, 8], [9, 25], [26, 31]],
  [[3, 8], [9, 24], [26, 31]],
  [[2, 8], [9, 25], [26, 32]],
  [[1, 8], [9, 24], [26, 33]],
  [[1, 8], [9, 25], [26, 33]],
].map(([l, m, r], i) => ({
  label: String(i + 1),
  cells: [
    ...blank(l[0] - 1), ...seat(l[0], l[1]), ...aisle(),
    ...seat(m[0], m[1]), ...aisle(),
    ...seat(r[0], r[1]), ...blank(33 - r[1]),
  ],
}));
const nolDaehakroInvest = {
  id: 'nol_daehakro_invest',
  name: 'NOL 씨어터 대학로 (우리투자증권홀)',
  aliases: ['NOL 씨어터 대학로 (구. 대학로뮤지컬센터) (우리투자증권홀(구.중극장))', 'NOL 씨어터 대학로 (우리투자증권홀)', 'NOL 씨어터 대학로 우리투자증권홀', '우리투자증권홀', '우리투자증권홀(구.중극장)'],
  match: /우리투자증권\s*홀/i,
  matchRule: { include: ['우리투자증권홀'] },
  zoneNames: false,
  keyFmt: '{floor}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  floors: [
    { label: '1층', rows: nolInvestRows1F },
    { label: '2층', rows: nolInvest2F },
  ],
};

/* et theatre 1 (구. 눈빛극장) — 233석 (A~J열 10줄 2블록)
   (catalog/seatmaps/cheongsaechi-grade.jpg · cabin-grade.jpg.
    A·B열 1~12 | 13~24 · C~E열 1~13 | 14~25 · F열 1~13 | 14~20 · G·H열 1~12 | 13~24 ·
    I열 1~13 | 14~25 · J열 1~9 | 10~17. 두 도면이 모두 같다) */
const etTheatre1 = {
  id: 'et_theatre1',
  name: 'et theatre 1 (구. 눈빛극장)',
  aliases: ['et theatre 1 (구. 눈빛극장) (et theatre 1 (구. 눈빛극장) )', 'et theatre 1 (구. 눈빛극장)', 'et theatre 1', '눈빛극장'],
  match: /et\s*theatre\s*1|눈빛극장/i,
  matchRule: { include: ['ettheatre1'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      { label: 'A', cells: [...blank(1), ...seat(1, 12), ...aisle(), ...seat(13, 24)] },
      { label: 'B', cells: [...blank(1), ...seat(1, 12), ...aisle(), ...seat(13, 24)] },
      ...['C', 'D', 'E'].map((l) => ({ label: l, cells: [...seat(1, 13), ...aisle(), ...seat(14, 25)] })),
      { label: 'F', cells: [...seat(1, 13), ...aisle(), ...seat(14, 20), ...blank(5)] },
      { label: 'G', cells: [...blank(1), ...seat(1, 12), ...aisle(), ...seat(13, 24)] },
      { label: 'H', cells: [...blank(1), ...seat(1, 12), ...aisle(), ...seat(13, 24)] },
      { label: 'I', cells: [...seat(1, 13), ...aisle(), ...seat(14, 25)] },
      { label: 'J', cells: [...blank(3), ...seat(1, 9), ...aisle(), ...seat(10, 17)] },
    ],
  }],
};

/* ── 118차 — 공용 극장 좌석배치도 4차 보강 (31~40번 중 9곳 · 두산아트센터 Space111은 보류) ──
   catalog/seatmaps/ 의 공식 좌석배치도 이미지를 직접 판독해 옮긴 배치도.
   임의로 좌석을 만들지 않고 도면에 보이는 구역·열·번호만 담는다. */

/* 광림아트센터 (BBCH홀) — 960석 (1층 636 · 2층 324)
   (catalog/seatmaps/twocities-grade.jpg(2026-12 두 도시 이야기) — 좌석 번호가 적힌 도면.
    seopyeonje-grade.jpg(2026-04 서편제)는 등급 색만 있고 번호가 없으나 구역·열 구성이 같다.
    1층 A~R열 3블록: A 6~10 | 11~30 | 31~35 · B 5~10 | 11~30 | 31~36 · C 4~10 | 11~30 | 31~37 ·
    D·E 3~10 | 11~30 | 31~38 · F 2~10 | 11~30 | 31~39 · G~P 1~10 | 11~30 | 31~40(H·I열 가운데 11~28) ·
    Q열 가운데 11~16 · 25~30 + 좌우 휠체어석 W1~W5 / W6~W10 · R열 가운데 11~16 · 25~30.
    2층 S~Z열: S 1~10 | 11~31 | 32~41 · T·U 1~10 | 11~29(한 칸 들여쓰기) | 32~41 · V~Z 1~10 | 11~31 | 32~41.
    휠체어석 W1~W10 은 Q열 좌우에 zone 'W' 로 두어 키가 1F-Q-1~10 이 된다) */
const gwanglim1F = [
  ['A', 6, 30, 35], ['B', 5, 30, 36], ['C', 4, 30, 37],
  ['D', 3, 30, 38], ['E', 3, 30, 38], ['F', 2, 30, 39],
  ['G', 1, 30, 40], ['H', 1, 28, 40], ['I', 1, 28, 40],
  ['J', 1, 30, 40], ['K', 1, 30, 40], ['L', 1, 30, 40], ['M', 1, 30, 40],
  ['N', 1, 30, 40], ['O', 1, 30, 40], ['P', 1, 30, 40],
].map(([label, l, cEnd, r]) => ({
  label,
  cells: [
    ...blank(l - 1), ...seat(l, 10), ...aisle(),
    ...seat(11, cEnd), ...blank(30 - cEnd), ...aisle(),
    ...seat(31, r), ...blank(40 - r),
  ],
}));
gwanglim1F.push(
  { label: 'Q', cells: [
    ...seat(1, 5, 'W'), ...blank(5), ...aisle(),
    ...seat(11, 16), ...blank(8), ...seat(25, 30), ...aisle(),
    ...seat(6, 10, 'W'), ...blank(5),
  ] },
  { label: 'R', cells: [
    ...blank(10), ...aisle(),
    ...seat(11, 16), ...blank(8), ...seat(25, 30),
  ] },
);
const gwanglim2F = [
  ['S', 31, 0], ['T', 29, 1], ['U', 29, 1],
  ['V', 31, 0], ['W', 31, 0], ['X', 31, 0], ['Y', 31, 0], ['Z', 31, 0],
].map(([label, cEnd, pad]) => ({
  label,
  cells: [
    ...seat(1, 10), ...aisle(),
    ...blank(pad), ...seat(11, cEnd), ...blank(21 - pad - (cEnd - 10)), ...aisle(),
    ...seat(32, 41),
  ],
}));
const gwanglimBbch = {
  id: 'gwanglim_bbch',
  name: '광림아트센터 (BBCH홀)',
  aliases: ['광림아트센터 (BBCH홀)', '광림아트센터 BBCH홀', '광림아트센터 (BBCH홀 )', '광림아트센터', 'BBCH홀'],
  match: /광림아트센터|BBCH\s*홀/i,
  matchRule: { include: ['광림아트센터'] },
  zoneNames: false,
  keyFmt: '{floor}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  floors: [
    { label: '1층', rows: gwanglim1F },
    { label: '2층', rows: gwanglim2F },
  ],
};

/* 국립극장 (해오름극장) — 1,209석 (1층 738 · 2층 246 · 3층 225)
   (catalog/seatmaps/venice-seatmap.jpg(2026-07 베니스의 상인) 기준 — 번호와 OP석이 모두 있는 최신 도면.
    banya-seatmap.jpg(2026-05 국립극단, 반야 아재)는 2·3층 A·C구역 번호가 6~12·5~11·4~9·3~7 등으로
    다르게 적혀 있어 최신 베니스 도면을 따랐다.
    1층 OP석 3줄: 1열 1~20 · 2열 1~27 · 3열 1~29 (열 이름이 없어 앞줄부터 OP 1·2·3열로 둠)
    1층 A·B·C구역 1~20열 —
      A(좌) 1·2열 1~5 / 3~7열 1~6 / 8~12열 1~7 / 13~17열 1~8 / 18·19열 1~7 / 20열 1~4
      B(중) 1·3·5·7·9·11·13열 1~17 / 2·4·6·8·10·12열 1~18 / 14열 1~19 / 15열 1~18 / 16열 1~19 /
            17열 1~20 / 18열 1~19 / 19열 1~20 / 20열 휠체어석 11자리(번호 없음)
      C(우) A와 같은 모양(20열은 휠체어 아이콘 옆 1~2번)
    1층 BOX 1~4 (1~10 · 1~18 · 1~10 · 1~18)
    2층 A·B·C구역 1~6열 — A·C 1열 1~12 / 2~5열 1~8 / 6열 1~7 · B 1열 1~23 / 2~6열 1~21 · BOX 1·2 1~8
    3층 A·B·C구역 1~5열 — A·C 1열 1~12 / 2열 1~11 / 3·4열 1~9 / 5열 1~7 · B 1·2열 1~24 / 3열 1~21 /
      4·5열 1~22 · BOX 1·2 1~8)
   v3 · 36차 — 공식 도면 1:1 격자(grid) 재배치(이전: BOX 1~4 와 2·3층 BOX 1·2 를 메인 블록 아래 가로 줄로 이어 붙임):
     · 1칸 = 공식 도면 11.6px · 한 줄 간격 9.8px(≈0.845칸) · 좌석 칸 0.84×0.52칸
     · BOX 1(1층 왼쪽 위)·BOX 3(오른쪽 위)·BOX 2(왼쪽 아래)·BOX 4(오른쪽 아래)는 도면처럼
       좌우 벽면을 따라 세로 열(1~10 · 1~5)로 두고, BOX 2·4 의 6~18번(가로 두 줄)은 도면처럼
       아래쪽 가로 두 줄에 두었다.
     · 2층·3층 BOX 1(왼쪽)·BOX 2(오른쪽) 8석은 도면처럼 좌우 벽면 세로 열(가운데 여백 두고 1~4 · 5~8).
     · 1층 A구역 오른쪽 맞춤(227.2px) · B구역 가운데 정렬(371px) · C구역 왼쪽 맞춤(514.8px).
     · 2·3층은 도면의 줄별 시작 자리와 칸 폭을 그대로 옮겼다(1열 A·C 12석은 좁은 칸, 2·3층 B구역 21~24석 등).
     · OP석 1~3줄은 무대 앞 가운데(1열 2|16|2 · 2·3열 5|17|5).
   좌석 키는 35차와 100% 동일 (1F-OP1-1… · 1F-A1-1… · 1F-BOX1-1… · 2F-BOX1-1…8 …). */
const HAV_U = 11.6;    /* 공식 도면 1칸(가로) = 11.6px */
const havU = (px) => +(px / HAV_U).toFixed(2);
const havRow = (label, xpx, ypx, cells, extra = {}) => ({
  label, labelText: '', x: havU(xpx), y: havU(ypx), dx: 1, dy: 0, w: 0.84, h: 0.52, cells, ...extra,
});
const hav1FA = [5, 5, 6, 6, 6, 6, 6, 7, 7, 7, 7, 7, 8, 8, 8, 8, 8, 7, 7, 4];
const hav1FB = [17, 18, 17, 18, 17, 18, 17, 18, 17, 18, 17, 18, 17, 19, 18, 19, 20, 19, 20, 0];
const hav1FC = [5, 5, 6, 6, 6, 6, 6, 7, 7, 7, 7, 7, 8, 8, 8, 8, 8, 7, 7, 2];
const hav1FY = (r) => (r <= 13 ? 355 + (r - 1) * 9.78 : 514 + (r - 14) * 9.78);
/* 2·3층 줄별 [시작px x, 칸 간격 px, 좌석 수] — 2층 A·C [r1 12석 · r2~5 8석 · r6 7석], B [r1 23석 · r2~6 21석] */
const HAV2FA = [[105, 9.1, 12], [97, 11.75, 8], [97, 11.75, 8], [97, 11.75, 8], [97, 11.75, 8], [111, 11.4, 7]];
const HAV2FB = [[242, 11.78, 23], [252, 11.8, 21], [252, 11.8, 21], [252, 11.8, 21], [252, 11.8, 21], [252, 11.8, 21]];
const HAV2FC = [[539, 9.1, 12], [562, 11.75, 8], [562, 11.75, 8], [562, 11.75, 8], [562, 11.75, 8], [562, 11.4, 7]];
const HAV3FA = [[148, 6.7, 12], [148, 7.3, 11], [137, 7.7, 9], [137, 7.7, 9], [137, 9.7, 7]];
const HAV3FB = [[241, 12.0, 24], [241, 12.0, 24], [253, 12.0, 21], [253, 12.0, 22], [253, 12.0, 22]];
const HAV3FC = [[540, 6.7, 12], [540, 7.3, 11], [562, 7.7, 9], [562, 7.7, 9], [562, 9.7, 7]];
const havNarrow = (dxpx) => ({ dx: +(dxpx / HAV_U).toFixed(3), w: +((dxpx / HAV_U) * 0.84).toFixed(2) });
const haeoreum = {
  id: 'haeoreum',
  name: '국립극장 (해오름극장)',
  aliases: ['국립극장 (해오름극장)', '국립극장 해오름극장', '해오름극장'],
  match: /해오름\s*극장/i,
  matchRule: { include: ['국립극장'], includeAny: ['해오름'] },
  zoneNames: true,
  keyFmt: '{floor}-{zone}{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', '3층': '3F', 1: '1F', 2: '2F', 3: '3F' },
  grid: {
    seat: { w: 0.84, h: 0.52 },
    rowPitch: 0.845,
    fit: { seat: 0.84, px: 12.5 },
    stage: { shape: 'rect', x: havU(230), y: havU(258), w: havU(520), h: havU(58) },
    zones: [
      { text: 'A구역', x: havU(222), y: havU(336) },
      { text: 'B구역', x: havU(382), y: havU(336) },
      { text: 'C구역', x: havU(560), y: havU(336) },
      { text: '2층', x: havU(70), y: havU(690) },
      { text: 'A구역', x: havU(160), y: havU(690) },
      { text: 'B구역', x: havU(371), y: havU(690) },
      { text: 'C구역', x: havU(590), y: havU(690) },
      { text: '3층', x: havU(70), y: havU(846) },
      { text: 'A구역', x: havU(180), y: havU(846) },
      { text: 'B구역', x: havU(371), y: havU(846) },
      { text: 'C구역', x: havU(575), y: havU(846) },
    ],
    anchor: { x: havU(371), y: havU(650) },
  },
  floors: [
    {
      label: '1층',
      rows: [
        /* OP석 3줄 — 1열 2|16|2 · 2·3열 5|17|5 */
        havRow('1', 216.8, 287, [...seat(1, 2, 'OP'), ...blank(3.62), ...seat(3, 18, 'OP'), ...blank(4.07), ...seat(19, 20, 'OP')]),
        havRow('2', 180.8, 297.5, [...seat(1, 5, 'OP'), ...blank(3.19), ...seat(6, 22, 'OP'), ...blank(3.51), ...seat(23, 27, 'OP')]),
        havRow('3', 168.8, 308, [...seat(1, 6, 'OP'), ...blank(3.22), ...seat(7, 23, 'OP'), ...blank(3.52), ...seat(24, 29, 'OP')]),
        /* A·B·C구역 1~20열 — A 오른쪽 맞춤(227.2px) · B 가운데(371px) · C 왼쪽 맞춤(514.8px) */
        ...hav1FA.map((a, i) => {
          const y = hav1FY(i + 1);
          const b = hav1FB[i];
          const c = hav1FC[i];
          return [
            havRow(String(i + 1), 227.2 - (a - 1) * HAV_U, y, seat(1, a, 'A')),
            ...(b ? [havRow(String(i + 1), 371 - ((b - 1) * HAV_U) / 2, y, seat(1, b, 'B'), { labelText: String(i + 1) })] : []),
            havRow(String(i + 1), 514.8, y, seat(1, c, 'C')),
          ];
        }).flat(),
        /* 1층 BOX 1(왼쪽 위 1~10) · BOX 3(오른쪽 위 1~10) — 세로 열 */
        havRow('BOX1', 44, 383, seat(1, 10), { dx: 0, dy: 0.785, w: 0.84, h: 0.56, labelText: 'BOX1열' }),
        havRow('BOX3', 698, 383, seat(1, 10), { dx: 0, dy: 0.785, w: 0.84, h: 0.56, labelText: 'BOX3열' }),
        /* 1층 BOX 2(왼쪽 아래) — 세로 1~5 + 가로 6~12 · 13~18 두 줄 */
        havRow('BOX2', 44, 516, seat(1, 5), { dx: 0, dy: 0.95, w: 0.84, h: 0.56, labelText: '' }),
        havRow('BOX2', 60.7, 593, seat(6, 12), { w: 0.84, h: 0.56, labelText: '' }),
        havRow('BOX2', 73.5, 602, seat(13, 18), { w: 0.84, h: 0.56, labelText: '' }),
        /* 1층 BOX 4(오른쪽 아래) — 세로 1~5 + 가로 12~6 · 18~13 두 줄 */
        havRow('BOX4', 698, 516, seat(1, 5), { dx: 0, dy: 0.95, w: 0.84, h: 0.56, labelText: '' }),
        havRow('BOX4', 610.7, 593, seat(12, 6), { w: 0.84, h: 0.56, labelText: '' }),
        havRow('BOX4', 610.7, 602, seat(18, 13), { w: 0.84, h: 0.56, labelText: '' }),
      ],
    },
    {
      label: '2층',
      rows: [
        ...HAV2FA.map(([x, dx, n], i) => havRow(String(i + 1), x, 703 + i * 10.5, seat(1, n, 'A'), havNarrow(dx))),
        ...HAV2FB.map(([x, dx, n], i) => havRow(String(i + 1), x, 703 + i * 10.5, seat(1, n, 'B'), { ...havNarrow(dx), labelText: String(i + 1) })),
        ...HAV2FC.map(([x, dx, n], i) => havRow(String(i + 1), x, 703 + i * 10.5, seat(1, n, 'C'), havNarrow(dx))),
        /* 2층 BOX 1(왼쪽)·BOX 2(오른쪽) 1~8 — 위 1~4 · 아래 5~8 두 묶음(도면처럼 가운데 여백) */
        havRow('BOX1', 44, 664, [...seat(1, 4), ...blank(1.43), ...seat(5, 8)], { dx: 0, dy: 1.0, w: 0.84, h: 0.56, labelText: 'BOX1열' }),
        havRow('BOX2', 698, 664, [...seat(1, 4), ...blank(1.43), ...seat(5, 8)], { dx: 0, dy: 1.0, w: 0.84, h: 0.56, labelText: 'BOX2열' }),
      ],
    },
    {
      label: '3층',
      rows: [
        ...HAV3FA.map(([x, dx, n], i) => havRow(String(i + 1), x, 862 + i * 10.6, seat(1, n, 'A'), havNarrow(dx))),
        ...HAV3FB.map(([x, dx, n], i) => havRow(String(i + 1), x, 862 + i * 10.6, seat(1, n, 'B'), { ...havNarrow(dx), labelText: String(i + 1) })),
        ...HAV3FC.map(([x, dx, n], i) => havRow(String(i + 1), x, 862 + i * 10.6, seat(1, n, 'C'), havNarrow(dx))),
        havRow('BOX1', 44, 813, [...seat(1, 4), ...blank(1.5), ...seat(5, 8)], { dx: 0, dy: 1.0, w: 0.84, h: 0.56, labelText: 'BOX1열' }),
        havRow('BOX2', 698, 813, [...seat(1, 4), ...blank(1.5), ...seat(5, 8)], { dx: 0, dy: 1.0, w: 0.84, h: 0.56, labelText: 'BOX2열' }),
      ],
    },
  ],
};

/* 대학로예술극장 (대극장) — 450석 (+ 번호 없는 휠체어석 ♿ 8)
   (catalog/seatmaps/tulip-seatmap.jpg — 한국문화예술위원회 아르코·대학로예술극장 공식 홈페이지 도면,
    458석=휠체어 8석 포함. haenyeo-grade.jpg(2026-03 해녀 연심)는 B구역 2열 1~10·5·6열 1~12·9·10열 1~14,
    12열 오른쪽 1~8 로 적혀 있고 L·R 박스석이 없어 공식 홈페이지 도면을 따랐다.
    1층 A·B·C구역 1~10열: A·C 1~6열 1~7 · 7~10열 1~6 ·
      B 1열 ♿ 1~6 ♿ · 2열 1~11 · 3·4열 1~12 · 5·6열 1~13 · 7·8열 1~14 · 9·10열 1~15 ·
      11열은 ♿ 3자리(번호 없음) / 콘솔 ·
    1층 12열 A 1~8 · C 1~7 · 좌우 박스석 L1~L8 · R1~R8
    2층 D·E구역 1~5열: 1열 1~14 · 2~4열 1~15 · 5열 1~16 · 좌우 박스석 L1~L6 · R1~R6)
   v3 · 36차 — 공식 도면 1:1 격자(grid) 재배치(이전: 좌우 박스석 L·R 을 각 층 아래 가로 줄로 이어 붙임):
     · 1칸 = 공식 도면 1px(도면 좌표 그대로) · 좌석 칸 12×10px · fit 12px → 10.5px
     · 1층 A·C 날개는 줄마다 약 ±15.5° 기운 사선 줄(부채꼴: 위에서 바깥으로 퍼지고 rot 으로 좌석 타일도 회전),
       B구역은 수평 줄(1열 6석 · 2열 11석 · 3·4열 12석 · 5·6열 13석 · 7·8열 14석 · 9·10열 15석).
     · 1층 좌우 박스석 L·R 1~8은 도면처럼 양쪽 벽면의 세로 열, 2층 L·R 1~6도 양쪽 벽면 세로 열.
     · 1층 12열(A 1~8 · C 1~7)은 A·C 날개 아래 도면 자리(기울기 약 7°).
   좌석 키는 35차와 100% 동일 (1F-A1-1… · 1F-B1-1… · 1F-A12-1… · 1F-L-1…8 · 2F-D1-1… · 2F-L-1…6). */
const DH_U = 12.5;    /* 1칸 = 공식 도면 12.5px */
const dhP = (px) => +(px / DH_U).toFixed(2);
/* 도면 px 좌표를 칸 단위로 옮긴다 — extra 의 dx·dy·w·h 도 px 값을 주면 함께 바꾼다 */
const dhRow = (label, x, y, cells, extra = {}) => {
  const e = { ...extra };
  if (e.dx != null) e.dx = +(e.dx / DH_U).toFixed(3);
  if (e.dy != null) e.dy = +(e.dy / DH_U).toFixed(3);
  if (e.w != null) e.w = +(e.w / DH_U).toFixed(2);
  if (e.h != null) e.h = +(e.h / DH_U).toFixed(2);
  return {
    label, labelText: '', x: dhP(x), y: dhP(y), dx: +(14.6 / DH_U).toFixed(3), dy: 0, rot: 0, w: 0.86, h: 0.66,
    cells, ...e,
  };
};
const dhWing = (label, zone, x, y, n, dx, dy, rot) => dhRow(label, x, y, seat(1, n, zone), { dx, dy, rot });
const daehakroBig = {
  id: 'daehakro_big',
  name: '대학로예술극장 (대극장)',
  aliases: ['대학로예술극장 (대극장)', '대학로예술극장 대극장', '대학로 예술극장 (대극장)'],
  match: /대학로\s*예술극장.*대극장/i,
  matchRule: { include: ['대학로예술극장'], includeAny: ['대극장'], exclude: ['소극장'] },
  zoneNames: true,
  keyFmt: '{floor}-{zone}{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  grid: {
    seat: { w: 0.86, h: 0.66 },
    rowPitch: 1.15,
    fit: { seat: 0.86, px: 9.5 },
    stage: { shape: 'rect', x: dhP(330), y: dhP(205), w: dhP(180), h: dhP(48) },
    zones: [
      { text: 'A구역', x: dhP(255), y: dhP(250) },
      { text: 'B구역', x: dhP(400), y: dhP(292) },
      { text: 'C구역', x: dhP(588), y: dhP(250) },
      { text: 'L', x: dhP(147), y: dhP(296) },
      { text: 'R', x: dhP(697), y: dhP(296) },
      { text: '2층', x: dhP(110), y: dhP(930) },
      { text: 'D구역', x: dhP(290), y: dhP(995) },
      { text: 'E구역', x: dhP(580), y: dhP(995) },
      { text: 'L', x: dhP(128), y: dhP(935) },
      { text: 'R', x: dhP(714), y: dhP(935) },
    ],
    anchor: { x: dhP(421), y: dhP(400) },
  },
  floors: [
    {
      label: '1층',
      rows: [
        /* A구역(왼쪽 날개) 1~10열 — 도면 줄마다 기운 사선 */
        dhWing('1', 'A', 212, 272, 7, 14.4, 4.2, 16.3),
        dhWing('2', 'A', 208, 296, 7, 14.4, 4.2, 16.3),
        dhWing('3', 'A', 204, 320, 7, 14.4, 4.2, 16.3),
        dhWing('4', 'A', 206, 348, 7, 13.6, 3.8, 15.6),
        dhWing('5', 'A', 202, 372, 7, 13.6, 3.8, 15.6),
        dhWing('6', 'A', 201, 396, 7, 13.5, 3.8, 15.7),
        dhWing('7', 'A', 211, 426, 6, 13.2, 3.6, 15.3),
        dhWing('8', 'A', 208, 450, 6, 13.3, 3.6, 15.2),
        dhWing('9', 'A', 204, 474, 6, 13.3, 3.6, 15.2),
        dhWing('10', 'A', 204, 500, 6, 13.3, 3.6, 15.2),
        /* B구역(가운데) 1~10열 — 수평 줄 */
        dhRow('1', 385, 310, seat(1, 6, 'B'), { labelText: '1' }),
        dhRow('2', 320, 331, seat(1, 11, 'B'), { labelText: '2' }),
        dhRow('3', 316, 354, seat(1, 12, 'B'), { labelText: '3' }),
        dhRow('4', 312, 380, seat(1, 12, 'B'), { labelText: '4' }),
        dhRow('5', 308, 403, seat(1, 13, 'B'), { labelText: '5' }),
        dhRow('6', 305, 429, seat(1, 13, 'B'), { labelText: '6' }),
        dhRow('7', 325, 453, seat(1, 14, 'B'), { labelText: '7' }),
        dhRow('8', 325, 478, seat(1, 14, 'B'), { labelText: '8' }),
        dhRow('9', 319, 502, seat(1, 15, 'B'), { labelText: '9' }),
        dhRow('10', 319, 527, seat(1, 15, 'B'), { labelText: '10' }),
        /* C구역(오른쪽 날개) 1~10열 — A구역을 가운데(421px) 기준으로 뒤집은 좌표 */
        dhWing('1', 'C', 543.6, 297.2, 7, 14.4, -4.2, -16.3),
        dhWing('2', 'C', 547.6, 321.2, 7, 14.4, -4.2, -16.3),
        dhWing('3', 'C', 551.6, 345.2, 7, 14.4, -4.2, -16.3),
        dhWing('4', 'C', 554.4, 370.8, 7, 13.6, -3.8, -15.6),
        dhWing('5', 'C', 558.4, 394.8, 7, 13.6, -3.8, -15.6),
        dhWing('6', 'C', 560.0, 418.8, 7, 13.5, -3.8, -15.7),
        dhWing('7', 'C', 565.0, 444.0, 6, 13.2, -3.6, -15.3),
        dhWing('8', 'C', 567.5, 468.0, 6, 13.3, -3.6, -15.2),
        dhWing('9', 'C', 571.5, 492.0, 6, 13.3, -3.6, -15.2),
        dhWing('10', 'C', 571.5, 518.0, 6, 13.3, -3.6, -15.2),
        /* 12열 — A 1~8 · C 1~7 (도면 자리, 기울기 약 7°) */
        dhWing('12', 'A', 202, 608, 8, 14.7, 1.8, 7),
        dhWing('12', 'C', 537.1, 620.6, 7, 14.7, -1.8, -7),
        /* 좌우 박스석 L·R 1~8 — 양쪽 벽면 세로 열 */
        dhRow('L', 147, 320, seat(1, 8), { dx: 0, dy: 24.6, w: 13, h: 11, labelText: '' }),
        dhRow('R', 697, 320, seat(1, 8), { dx: 0, dy: 24.6, w: 13, h: 11, labelText: '' }),
      ],
    },
    {
      label: '2층',
      rows: [
        /* 2층 D구역(왼쪽)·E구역(오른쪽) 1~5열 — 도면처럼 약 ±10° 기운 사선 */
        dhWing('1', 'D', 214, 1021, 14, 14.9, 2.7, 10.3),
        dhWing('2', 'D', 184, 1042, 15, 14.9, 2.7, 10.3),
        dhWing('3', 'D', 184, 1068, 15, 14.9, 2.7, 10.3),
        dhWing('4', 'D', 185, 1096, 15, 14.9, 2.7, 10.3),
        dhWing('5', 'D', 170, 1118, 16, 14.9, 2.7, 10.3),
        dhWing('1', 'E', 463, 1043, 14, 14.9, -2.7, -10.3),
        dhWing('2', 'E', 462, 1072, 15, 14.9, -2.7, -10.3),
        dhWing('3', 'E', 462, 1098, 15, 14.9, -2.7, -10.3),
        dhWing('4', 'E', 462, 1126, 15, 14.9, -2.7, -10.3),
        dhWing('5', 'E', 462, 1154, 16, 14.9, -2.7, -10.3),
        /* 2층 좌우 박스석 L·R 1~6 — 양쪽 벽면 세로 열 */
        dhRow('L', 128, 957, seat(1, 6), { dx: 0, dy: 23.5, w: 13, h: 11, labelText: '' }),
        dhRow('R', 714, 957, seat(1, 6), { dx: 0, dy: 23.5, w: 13, h: 11, labelText: '' }),
      ],
    },
  ],
};

/* 대학로예술극장 (소극장) — 132석
   (catalog/seatmaps/pool-seatmap.jpg · dombak-seatmap.jpg — 대학로예술극장 공식 홈페이지 도면 두 장이 같다.
    A·B·C구역 1~6열: A·C구역 1~6열 1~6 · 7~12 · 13~18 · 19~24 · 25~30 · 31~36 ·
    B구역 1~6열 1~10 · 11~20 · 21~30 · 31~40 · 41~50 · 51~60.
    도면에 열 이름이 없어 앞줄부터 1~6열로 두었다. 휠체어석 ♿ 1자리는 번호가 없어 넣지 않았다) */
const dhSmallRows = [
  { label: '1', a: [1, 6], b: [1, 10] },
  { label: '2', a: [7, 12], b: [11, 20] },
  { label: '3', a: [13, 18], b: [21, 30] },
  { label: '4', a: [19, 24], b: [31, 40] },
  { label: '5', a: [25, 30], b: [41, 50] },
  { label: '6', a: [31, 36], b: [51, 60] },
].map((r) => ({
  label: r.label,
  cells: [
    ...seat(r.a[0], r.a[1], 'A'), ...aisle(),
    ...seat(r.b[0], r.b[1], 'B'), ...aisle(),
    ...seat(r.a[0], r.a[1], 'C'),
  ],
}));
const daehakroSmall = {
  id: 'daehakro_small',
  name: '대학로예술극장 (소극장)',
  aliases: ['대학로예술극장 (소극장)', '대학로예술극장 소극장', '대학로 예술극장 (소극장)'],
  match: /대학로\s*예술극장.*소극장/i,
  matchRule: { include: ['대학로예술극장'], includeAny: ['소극장'], exclude: ['대극장'] },
  zoneNames: true,
  keyFmt: '{zone}-{row}-{num}',
  floors: [{ label: '1층', rows: dhSmallRows }],
};

/* 백암아트홀 — 412석 (1층 304 · 2층 108)
   (catalog/seatmaps/mossforest-grade.jpg(2026-10 이끼숲) · marli-grade.jpg · marli-vendor.jpg(2025-12 말리) —
    세 도면이 같다. 1층 A~M열 · 2층 N~R열.
    1층: A 3~24 · B~E 2~25 · F 1~26 · G·H 3~24 · I~L 1~26 · M 2~13 (오른쪽은 번호 없는 휠체어석 5자리)
    2층: N 2~21 (좌 2~6 · 중 7~16 · 우 17~21) · O~R 1~22 (좌 1~6 · 중 7~16 · 우 17~22)) */
const baegamRow = (label, s, e) => ({
  label,
  cells: [
    ...blank(s - 1), ...seat(s, 13), ...aisle(), ...seat(14, e), ...blank(26 - e),
  ],
});
const baegam1FRows = [
  baegamRow('A', 3, 24),
  baegamRow('B', 2, 25),
  baegamRow('C', 2, 25),
  baegamRow('D', 2, 25),
  baegamRow('E', 2, 25),
  baegamRow('F', 1, 26),
  baegamRow('G', 3, 24),
  baegamRow('H', 3, 24),
  baegamRow('I', 1, 26),
  baegamRow('J', 1, 26),
  baegamRow('K', 1, 26),
  baegamRow('L', 1, 26),
  { label: 'M', cells: [...blank(1), ...seat(2, 13), ...aisle(), ...blank(13)] },
];
const baegam2FRows = [
  { label: 'N', cells: [...blank(1), ...seat(2, 6), ...aisle(), ...seat(7, 16), ...aisle(), ...seat(17, 21), ...blank(1)] },
  ...[['O', 22], ['P', 22], ['Q', 22], ['R', 22]].map(([label, e]) => ({
    label,
    cells: [...seat(1, 6), ...aisle(), ...seat(7, 16), ...aisle(), ...seat(17, e)],
  })),
];
const baegamArthall = {
  id: 'baegam_arthall',
  name: '백암아트홀',
  aliases: ['백암아트홀', '백암 아트홀'],
  match: /백암\s*아트홀/i,
  matchRule: { include: ['백암아트홀'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [
    { label: '1층', rows: baegam1FRows },
    { label: '2층', rows: baegam2FRows },
  ],
};

/* 산울림소극장 — 91석 (반원 · 원형 무대를 둘러싼 A~D열 4줄 + 왼쪽 뒤 E열 3석)
   (catalog/seatmaps/playwithhamlet-grade.jpg(2026-08 플레이위드 햄릿) 기준 — 반원형 무대를 둘러싼
    A 1~20 · B 1~23 · C 1~24 · D 1~21 열이 한 줄로 이어지는 번호제(번호는 오른쪽 끝 1번부터 왼쪽으로 커진다)
    + 왼쪽 뒤 E 1~3. 실제 반원 극장이라 원형·3면 엔진(curve)으로 그린다.
    jongeon-grade.jpg(2026-03 얼떨결에 종언)는 가동·나동·다동(각 24·26·24석)+S동 1~18(등받이 보조석)의
    다른 구성이라 따르지 않았다) */
const sanullimSmall = {
  id: 'sanullim_small',
  name: '산울림소극장',
  aliases: ['산울림소극장', '산울림 소극장', '소극장 산울림'],
  match: /산울림\s*소극장|소극장\s*산울림/i,
  matchRule: { include: ['산울림'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  /* 실제 반원 극장 — 원형·3면 엔진(curvedSeats)으로 그린다 */
  curve: {
    zones: { '객석': 168, E: 170 },
    zoneEnds: { '객석': 12, E: 150 },
    innerRadius: 0.34,
    rowGap: 0.062,
    stageAt: 'top',
  },
  floors: [{
    label: '1층',
    rows: [
      { label: 'A', cells: seat(20, 1) },
      { label: 'B', cells: seat(23, 1) },
      { label: 'C', cells: seat(24, 1) },
      { label: 'D', cells: seat(21, 1) },
      { label: 'E', cells: seat(3, 1, 'E') },
    ],
  }],
};

/* 아르코예술극장 (소극장) — 110석
   (catalog/seatmaps/johnx-vendor.jpg · johnx-night.jpg(2026-12 존X 무의미해) ·
    decidingset-seatmap.jpg(2026-03 디사이딩 세트 — 아르코·대학로예술극장 공식 홈페이지).
    세 도면의 번호가 같다: 나구역(왼쪽)·가구역(오른쪽) 각 1~55번 6열 —
    1열 1~9(오른쪽이 1번) · 2열 10~18 · 3열 19~27 · 4열 28~36 · 5열 37~45 · 6열 46~55.
    휠체어석 1자리는 번호 없는 아이콘이라 넣지 않았다) */
const arkoSmallRows = [
  [9, 1], [18, 10], [27, 19], [36, 28], [45, 37], [55, 46],
].map(([from, to], i) => ({
  label: String(i + 1),
  cells: [
    ...seat(from, to, '나'), ...aisle(),
    ...seat(from, to, '가'),
  ],
}));
const arkoSmall = {
  id: 'arko_small',
  name: '아르코예술극장 (소극장)',
  aliases: ['아르코예술극장 (소극장)', '아르코예술극장 소극장', '아르코 예술극장 (소극장)'],
  match: /아르코\s*예술극장.*소극장/i,
  matchRule: { include: ['아르코예술극장'], includeAny: ['소극장'], exclude: ['대극장'] },
  zoneNames: true,
  keyFmt: '{zone}-{row}-{num}',
  floors: [{ label: '1층', rows: arkoSmallRows }],
};

/* 업스테이지 (UP Stage) — 153석 (A~M열 2블록)
   (catalog/seatmaps/shook-grade.jpg(2026-07 SHOOK) · randj-grade.jpg(2026-02 알앤제이) — 두 도면이 같다.
    A·B열 1~6 | 7~10 · C~L열 1~6 | 7~12 · M열 1~6 | 7 | 8~13) */
const upstageRows = [
  ['A', 10], ['B', 10],
  ['C', 12], ['D', 12], ['E', 12], ['F', 12], ['G', 12],
  ['H', 12], ['I', 12], ['J', 12], ['K', 12], ['L', 12],
  ['M', 13],
].map(([label, n]) => {
  if (n === 13) return { label, cells: [...seat(1, 6), ...aisle(), ...seat(7, 7), ...aisle(), ...seat(8, 13)] };
  if (n === 10) return { label, cells: [...seat(1, 6), ...aisle(), ...seat(7, 10), ...blank(3)] };
  return { label, cells: [...seat(1, 6), ...aisle(), ...seat(7, 12), ...blank(1)] };
});
const upstage = {
  id: 'upstage',
  name: '업스테이지 (UP Stage)',
  aliases: ['업스테이지 (UP Stage) (업스테이지 (UP Stage) )', '업스테이지 (UP Stage)', '업스테이지', 'UP Stage'],
  match: /업스테이지|UP\s*Stage/i,
  matchRule: { include: ['업스테이지'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{ label: '1층', rows: upstageRows }],
};

/* 예술의전당 [서울] (CJ 토월극장) — 976석 (OP석 63 · 1층 480 · 2층 240 · 3층 193)
   (catalog/seatmaps/navillera-grade.jpg(2026-05 서울예술단, 나빌레라) — 번호가 적힌 유일한 도면.
    hongdo-grade.jpg(2026-04 홍도)는 등급 색만 있고 번호가 없다.
    1층 OP석(ORCHESTRA PIT) 3줄: 1열 1~19(1~4·5~15·16~19) · 2열 1~22(1~5·6~17·18~22) · 3열 1~22 (열 이름이 없어 앞줄부터 1~3열로 둠)
    1층 A블록(왼쪽)·B블록(가운데)·C블록(오른쪽) 1~14열 —
      A 1~14열 1~9·1~10·1~10·1~11·1~11·1~11·1~12·1~12·1~12·1~11·1~10·1~9·1~8·1~3
      B 1~14열 1~13·1~13·1~14·1~14·1~15·1~15·1~16·1~16·1~16·1~17·1~17·1~18·1~18·(14열 콘솔)
      C 1~14열 A와 같음(14열 1~3)
    2층 A·B·C블록 1~10열 — A·C 1·2열 1~2 · 3·4열 1~3 · 5·6열 1~14 · 7·8열 1~15 · 9열 1~9 · 10열 1~4 /
      B 5열 1~16 · 6열 1~17 · 7열 1~18 · 8열 1~19 · 9열 1·2·3·4·9·10·11·12
    3층 A·B·C블록 1~10열 — A 1열 1~2 · 2열 1~3 · 3열 1~14 · 4·5열 1~15 · 6열 1~10 · 7열 1~4 /
      B 5열 1~17 · 6열 1~18 · 7열 1~19 · 8열 1~2·3~11·12~13 /
      C 4열 1~2 · 5열 1~3 · 6열 1~14 · 7·8열 1~15 · 9열 1~10 · 10열 1~4
    도면 오식 2곳: 1층 A블록 8열이 1~9·11·11·12 로, 3층 A블록 6열이 4·5·7·7·9·9 로 겹쳐 인쇄돼 있어
    같은 블록의 다른 열과 이어지는 번호(1~12 · 1~10)로 바로잡았다.
    휠체어석 w4·w5·w10 등(1층 A·C 14열, 2층 A·C 9열, 2층 B 9열)은 숫자 번호가 아니라 넣지 않았다)
   v3 · 36차 — 공식 도면 1:1 격자(grid) 재배치(이전: A·B·C 블록과 층을 전부 세로 1열로 이어 붙임):
     · 1칸 = 공식 도면 18px · 한 줄 간격 16px · 좌석 칸 0.86×0.66칸
     · 1층 A블록(왼쪽)은 오른쪽 끝 14.7칸 맞춤 — 앞줄이 좁고 뒤로 갈수록 왼쪽으로 넓어지는 부채꼴 계단 모양,
       B블록(가운데)은 24.5칸 가운데 정렬(13→18석), C블록(오른쪽)은 35.3칸 왼쪽 맞춤.
       세 블록 사이 수직 통로와 좌석 줄은 도면처럼 같은 격자에 맞춘다.
     · OP석 3줄은 무대 앞 가운데(칸 폭 12px), 1층 14열 A·C 1~3은 도면 자리.
     · 2·3층은 A·C 블록이 바깥 끝(왼쪽 0칸 · 오른쪽 49칸) 맞춤, B블록은 가운데 정렬.
   좌석 키는 35차와 100% 동일 (1F-OP-1-1… · 1F-A-1-1… · 2F-A-1-1… · 3F-C-10-4 …). */
const NAV_X0 = 92;     /* 도면 칸 기준점(px) — A블록 왼쪽 끝 */
const NAV_COL = 18;    /* 1칸 = 공식 도면 18px */
const NAV_Y0 = 420;    /* 1층 1열 높이(px) */
const NAV_ROW = 16;    /* 한 줄 간격 16px */
const navX = (px) => +((px - NAV_X0) / NAV_COL).toFixed(2);
const navY = (py) => +((py - NAV_Y0) / NAV_COL).toFixed(2);   /* 세로도 가로와 같은 18px 단위 */
const navRow = (label, zone, x, y, cells, extra = {}) => ({
  label, labelText: '', x: +Number(x).toFixed(2), y: +Number(y).toFixed(2), dx: 1, dy: 0, w: 0.86, h: 0.66, cells, ...extra,
});
const navRowZ = (label, zone, x, y, from, to, extra = {}) => navRow(label, zone, x, y, seat(from, to, zone), extra);
const NAV_A = [9, 10, 10, 11, 11, 11, 12, 12, 12, 11, 10, 9, 8];
const NAV_B = [13, 13, 14, 14, 15, 15, 16, 16, 16, 17, 17, 18, 18];
const NAV_2FA = [2, 2, 3, 3, 14, 14, 15, 15, 9, 4];
const NAV_2FB = [0, 0, 0, 0, 16, 17, 18, 19, 0, 0];
const NAV_3FA = [2, 3, 14, 15, 15, 10, 4, 0, 0, 0];
const NAV_3FB = [0, 0, 0, 0, 17, 18, 19, 13, 0, 0];
const NAV_3FC = [0, 0, 0, 2, 3, 14, 15, 15, 10, 4];
const sacTowol = {
  id: 'sac_towol',
  name: '예술의전당 [서울] (CJ 토월극장)',
  aliases: ['예술의전당 [서울] (CJ 토월극장)', '예술의전당 CJ 토월극장', '예술의전당 서울 CJ 토월극장', 'CJ 토월극장', '토월극장'],
  match: /토월\s*극장/i,
  matchRule: { include: ['예술의전당'], includeAny: ['토월'] },
  zoneNames: true,
  keyFmt: '{floor}-{zone}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', '3층': '3F', 1: '1F', 2: '2F', 3: '3F' },
  grid: {
    seat: { w: 0.86, h: 0.66 },
    rowPitch: 1,
    fit: { seat: 0.86, px: 12 },
    stage: { shape: 'rect', x: 14, y: -9.5, w: 22, h: 1.8 },
    zones: [
      { text: 'OP석', x: navX(470), y: navY(296) - 0.5 },
      { text: 'A블록', x: 7, y: -1.5 },
      { text: 'B블록', x: 24.5, y: -1.5 },
      { text: 'C블록', x: 42, y: -1.5 },
      { text: '2층', x: 24.5, y: navY(685) - 0.9 },
      { text: 'A블록', x: 7, y: navY(685) - 0.9 },
      { text: 'B블록', x: 24.5, y: navY(685) - 0.9 },
      { text: 'C블록', x: 42, y: navY(685) - 0.9 },
      { text: '3층', x: 24.5, y: navY(887) - 0.9 },
      { text: 'A블록', x: 7, y: navY(887) - 0.9 },
      { text: 'B블록', x: 24.5, y: navY(887) - 0.9 },
      { text: 'C블록', x: 42, y: navY(887) - 0.9 },
    ],
    anchor: { x: 24.5, y: 6 },
  },
  floors: [
    {
      label: '1층',
      rows: [
        /* OP석 3줄 — 1열 1~4 | 5~15 | 16~19 · 2·3열 1~5 | 6~17 | 18~22 (칸 폭 12px) */
        navRowZ('1', 'OP', navX(352), navY(312), 1, 4, { dx: 0.667, w: 0.58 }),
        navRowZ('1', 'OP', navX(420), navY(312), 5, 15, { dx: 0.667, w: 0.58 }),
        navRowZ('1', 'OP', navX(567), navY(312), 16, 19, { dx: 0.667, w: 0.58 }),
        navRowZ('2', 'OP', navX(309), navY(330), 1, 5, { dx: 0.667, w: 0.58 }),
        navRowZ('2', 'OP', navX(420), navY(330), 6, 17, { dx: 0.667, w: 0.58 }),
        navRowZ('2', 'OP', navX(570), navY(330), 18, 22, { dx: 0.667, w: 0.58 }),
        navRowZ('3', 'OP', navX(309), navY(345), 1, 5, { dx: 0.667, w: 0.58 }),
        navRowZ('3', 'OP', navX(420), navY(345), 6, 17, { dx: 0.667, w: 0.58 }),
        navRowZ('3', 'OP', navX(570), navY(345), 18, 22, { dx: 0.667, w: 0.58 }),
        /* A블록 1~13열(오른쪽 끝 14.7칸) · B블록 1~13열(가운데 24.5칸) · C블록 1~13열(왼쪽 35.3칸) */
        ...NAV_A.map((a, i) => {
          const y = i;
          const b = NAV_B[i];
          return [
            navRowZ(String(i + 1), 'A', 14.7 - (a - 1), y, 1, a, { labelText: String(i + 1) }),
            navRowZ(String(i + 1), 'B', 24.5 - (b - 1) / 2, y, 1, b, { labelText: '' }),
            navRowZ(String(i + 1), 'C', 35.3, y, 1, a, { labelText: '' }),
          ];
        }).flat(),
        /* 14열 — A 1~3 (도면 자리 265px) · C 1~3 (728px) */
        navRowZ('14', 'A', 9.6, 13, 1, 3),
        navRowZ('14', 'C', 35.3, 13, 1, 3),
      ],
    },
    {
      label: '2층',
      rows: (() => {
        const rows = [];
        for (let i = 0; i < 10; i += 1) {
          const y = navY(685 + i * NAV_ROW);
          const a = NAV_2FA[i];
          const b = NAV_2FB[i];
          if (a) {
            const ax = i === 8 ? 6.06 : i === 9 ? 9.1 : 0;
            rows.push(navRowZ(String(i + 1), 'A', ax, y, 1, a, { labelText: String(i + 1) }));
          }
          if (i === 8) {
            /* B 9열 — 1~2 | 3~4 | 9~10 | 11~12 (그 사이 휠체어 w5·w7·w8 자리) */
            rows.push(navRow('9', 'B', 15.0, y, [
              ...seat(1, 2, 'B'), ...blank(2), ...seat(3, 4, 'B'), ...blank(10), ...seat(9, 10, 'B'), ...blank(1), ...seat(11, 12, 'B'),
            ], { labelText: '' }));
          } else if (b) {
            const right = 32.9;
            rows.push(navRowZ(String(i + 1), 'B', right - (b - 1), y, 1, b, { labelText: '' }));
          }
          if (a) {
            const cx = i === 8 ? 35.9 : i === 9 ? 37.9 : 49.0 - (a - 1);
            rows.push(navRowZ(String(i + 1), 'C', cx, y, 1, a, { labelText: '' }));
          }
        }
        return rows;
      })(),
    },
    {
      label: '3층',
      rows: (() => {
        const rows = [];
        for (let i = 0; i < 10; i += 1) {
          const y = navY(887 + i * NAV_ROW);
          const a = NAV_3FA[i];
          const b = NAV_3FB[i];
          const c = NAV_3FC[i];
          if (a) rows.push(navRowZ(String(i + 1), 'A', i === 5 ? 5.11 : i === 6 ? 9.06 : 0, y, 1, a, { labelText: String(i + 1) }));
          if (b) {
            const bx = i === 4 ? 16.9 : i === 5 ? 16.9 : i === 6 ? 15.7 : 15.0;
            rows.push(navRowZ(String(i + 1), 'B', bx, y, 1, b, { labelText: '' }));
          }
          if (c) {
            const cx = i === 3 ? 47 : i === 4 ? 46 : i === 5 ? 35.9 : i === 6 ? 34.8 : i === 7 ? 34.8 : i === 8 ? 35.9 : 37.9;
            rows.push(navRowZ(String(i + 1), 'C', cx, y, 1, c, { labelText: a ? '' : String(i + 1) }));
          }
        }
        return rows;
      })(),
    },
  ],
};

/* ── 120차 — 공용 극장 좌석배치도 5차 보강 (41~52번 중 12곳) ──
   catalog/seatmaps/ 의 공식 좌석배치도 이미지를 직접 판독해 옮긴 배치도.
   임의로 좌석을 만들지 않고 도면에 보이는 구역·열·번호만 담는다. */

/* 빈 칸(null)은 통로(gap)로, 번호는 그대로 칸으로 만든다 — 번호가 구역별로 이어지는
   도면(터치파이브·굿씨어터)에서 줄마다 칸을 직접 적지 않으려고 쓴다. */
const seqCells = (nums, zone = null) => {
  const cells = [];
  let gap = 0;
  for (const n of nums) {
    if (n == null) { gap += 1; continue; }
    if (gap) { cells.push(...blank(gap)); gap = 0; }
    cells.push(zone ? { num: n, zone } : { num: n });
  }
  return cells;
};
/* 세로 열마다 번호가 이어지는 블록(터치파이브·굿씨어터 A·C구역)을 가로 줄로 편다.
   cols: [{ at: 첫 줄(0부터), from: 시작 번호, to: 끝 번호(내림차순 가능) }] — 왼쪽 열부터. */
const blockRows = (nRows, cols, zone = null) => {
  const grid = Array.from({ length: nRows }, () => Array(cols.length).fill(null));
  cols.forEach((col, c) => {
    const step = col.to >= col.from ? 1 : -1;
    let n = col.from;
    for (let i = 0; ; i += 1) {
      if (col.at + i >= nRows) break;
      grid[col.at + i][c] = n;
      if (n === col.to) break;
      n += step;
    }
  });
  return grid.map((arr) => seqCells(arr, zone));
};

/* JS아트홀 (구. 고스트씨어터 구.다소니씨어터) — 185석
   (catalog/seatmaps/elsinore-grade.jpg(2025-12 엘시노어 SEATING CHART) — 번호가 적힌 유일한 도면.
    A~I열 9줄, 통로 하나를 사이에 둔 좌 1~10 | 우 11~21(21석).
    D·E·G열은 왼쪽 1번 자리가 없어 2~10(20석), H열은 좌 2~11 · 우 12~21(20석)로 번호가 한 칸 밀린다.
    판매보류석(회색)도 번호가 있는 좌석이라 그대로 담았다) */
const jsArthall = {
  id: 'js_arthall',
  name: 'JS아트홀 (구. 고스트씨어터 구.다소니씨어터)',
  aliases: ['JS아트홀 (구. 고스트씨어터 구.다소니씨어터)', 'JS아트홀 (구. 고스트씨어터 구.다소니씨어터) ', 'JS아트홀', '고스트씨어터', '다소니씨어터'],
  match: /JS\s*아트홀/i,
  matchRule: { include: ['JS아트홀'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      { label: 'A', cells: [...seat(1, 10), ...aisle(), ...seat(11, 21)] },
      { label: 'B', cells: [...seat(1, 10), ...aisle(), ...seat(11, 21)] },
      { label: 'C', cells: [...seat(1, 10), ...aisle(), ...seat(11, 21)] },
      { label: 'D', cells: [...blank(1), ...seat(2, 10), ...aisle(), ...seat(11, 21)] },
      { label: 'E', cells: [...blank(1), ...seat(2, 10), ...aisle(), ...seat(11, 21)] },
      { label: 'F', cells: [...seat(1, 10), ...aisle(), ...seat(11, 21)] },
      { label: 'G', cells: [...blank(1), ...seat(2, 10), ...aisle(), ...seat(11, 21)] },
      { label: 'H', cells: [...blank(1), ...seat(2, 11), ...aisle(), ...blank(1), ...seat(12, 21)] },
      { label: 'I', cells: [...seat(1, 10), ...aisle(), ...seat(11, 21)] },
    ],
  }],
};

/* JTN 아트홀 (구. 대학로예술마당) (2관) — 210석
   (catalog/seatmaps/inside-me-seatmap.jpg(인사이드 미) — JTN 아트홀 공식 홈페이지 2관 좌석배치도.
    단층 1~12열, 통로 하나를 사이에 둔 좌 1~10 | 우 11~18(18석).
    12열은 왼쪽 7~10 네 자리만 있고 1~6 자리는 음향 콘솔(CONSOLE)이라 비어 있다.
    휠체어석은 1열 좌석으로 배정된다는 공식 예매 공지를 따랐다) */
const jtnArthall2 = {
  id: 'jtn_arthall_2',
  name: 'JTN 아트홀(구. 대학로예술마당) (2관)',
  aliases: ['JTN 아트홀(구. 대학로예술마당) (2관)', 'JTN 아트홀 2관', 'JTN아트홀 2관', 'JTN 아트홀(구. 대학로예술마당) 2관', '대학로예술마당 2관'],
  match: /JTN\s*아트홀.*2\s*관/i,
  matchRule: { include: ['JTN아트홀'], exclude: ['1관', '3관', '4관'], hall: '2관' },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((r) => ({ label: String(r), cells: [...seat(1, 10), ...aisle(), ...seat(11, 18)] })),
      { label: '12', cells: [...blank(6), ...seat(7, 10), ...aisle(), ...seat(11, 18)] },
    ],
  }],
};

/* NOL 서경스퀘어 (스콘2관) — 264석 (A 48 · B 168 · C 48)
   (catalog/seatmaps/geuttaedo-seatmap.jpg(2025-10 그때도 오늘2: 꽃신) — 공연배달서비스 간다 공식 X.
    A·C구역 4석씩 12줄 · B구역 13석씩 12줄 + 맨 앞줄은 한 칸 들여 쓴 1~12.
    도면에 열 이름이 없어 앞줄부터 1~12열(B구역은 1~13열)로 두었다.
    왼쪽 위 휠체어 아이콘 4자리는 번호가 없어 넣지 않았다)
   v3 · 35차 — 공식 도면 1:1 격자(grid) 재배치(이전: A 12줄 → B 13줄 → C 12줄 세로 3단 적층
    → 공식: 무대 아래 A(4석×12줄) | B(13석×13줄) | C(4석×12줄) 세 구역 가로 병렬):
     · 1칸 = 공식 도면 40px · 한 줄 간격 37.6px(≈0.94칸) · 좌석 칸 0.92×0.8칸
     · 가로 — A 0~3칸 · B 4.8~16.8칸 · C 18.6~21.6칸 / 세로 — A·C는 B의 2번째 줄부터 12줄, B는 맨 앞줄이 한 칸 들여쓰기
     · 위쪽 휠체어 아이콘 4+4자리는 번호가 없어 grid.wheelchairs 로만 둔다
     · 줄 번호(1~12열)는 왼쪽 A구역에만 보인다(B구역 1~13열은 줄 이름을 숨긴다).
   좌석 키는 34차와 100% 동일 (A-1-1…A-12-4 · B-1-1…B-13-13 · C-1-1…C-12-4). */
const SK_P = 0.94;   /* 한 줄 간격 — 공식 도면 세로 37.6px / 가로 40px */
const seokyeong2 = {
  id: 'seokyeong_2',
  name: 'NOL 서경스퀘어 (스콘2관)',
  aliases: ['NOL 서경스퀘어 (스콘2관)', 'NOL 서경스퀘어 스콘 2관', 'NOL 서경스퀘어(구. 서경대학교 공연예술센터) (스콘2관)', '서경스퀘어 스콘2관', '스콘2관'],
  match: /스콘\s*2\s*관/i,
  matchRule: { include: ['서경스퀘어'], exclude: ['1관'], hall: '2관' },
  zoneNames: true,
  keyFmt: '{zone}-{row}-{num}',
  grid: {
    seat: { w: 0.92, h: 0.8 },
    rowPitch: SK_P,
    fit: { seat: 0.92, px: 11.5 },
    stage: { shape: 'rect', x: 4.38, y: -4.85, w: 12.85, h: 1.48 },
    zones: [
      { text: 'A구역', x: 1.5, y: -2.0 },
      { text: 'B구역', x: 10.8, y: -2.0 },
      { text: 'C구역', x: 20.1, y: -2.0 },
    ],
    wheelchairs: [
      { x: 0, y: -0.7 }, { x: 1, y: -0.7 }, { x: 2, y: -0.7 }, { x: 3, y: -0.7 },
      { x: 18.6, y: -0.7 }, { x: 19.6, y: -0.7 }, { x: 20.6, y: -0.7 }, { x: 21.6, y: -0.7 },
    ],
    anchor: { x: 10.8, y: 5 },
  },
  floors: [{
    label: '1층',
    rows: [
      /* A구역 — 왼쪽 4석×12줄(B의 2번째 줄 높이에서 시작) */
      ...Array.from({ length: 12 }, (_, i) => ({ label: String(i + 1), labelText: String(i + 1), x: 0, y: +(SK_P * (i + 1)).toFixed(2), dx: 1, dy: 0, cells: seat(1, 4, 'A') })),
      /* B구역 — 가운데 13석×13줄, 맨 앞줄은 한 칸 들여쓴 1~12 */
      ...Array.from({ length: 13 }, (_, i) => ({ label: String(i + 1), labelText: '', x: 4.8, y: +(SK_P * i).toFixed(2), dx: 1, dy: 0, cells: i ? seat(1, 13, 'B') : [...blank(1), ...seat(1, 12, 'B')] })),
      /* C구역 — 오른쪽 4석×12줄 */
      ...Array.from({ length: 12 }, (_, i) => ({ label: String(i + 1), labelText: '', x: 18.6, y: +(SK_P * (i + 1)).toFixed(2), dx: 1, dy: 0, cells: seat(1, 4, 'C') })),
    ],
  }],
};

/* TOUCH FIVE 전용관 — 1층 213석 (A 53 · B 69 · C 91)
   (catalog/seatmaps/touchfive-seatmap.jpg(NOL 상품 상세 SEAT INFO) — 공식 좌석배치도.
    1층은 무대 앞 중앙 B구역·좌 A구역·우 C구역 3블록이고, 번호는 구역마다 따로 이어지는 번호제다.
    A구역 2~57번(1·7~9 없음) · B구역 1~78번(23~25·37~39·51·64·65 없음) · C구역 2~95번(1·8·67·81 없음).
    2층은 SPECIAL ROOM(1매 4인 입장)과 BALCONY STANDING(S1~S6)으로 좌석번호가 없고 스탠딩은
    현장 선착순 입장이라 넣지 않았다 — 1층 번호 좌석만 담는다.
    keyFmt '{zone}-{num}' — "A구역 47번" → A-47)
   v3 · 35차 — 공식 도면 1:1 격자(grid) 재배치(이전: A 11줄 → B 6줄 → C 16줄 세로 3단 적층
    → 공식: A 왼쪽 날개(6칸×11줄) · C 오른쪽 날개(8칸×16줄) · B 아래 가운데(19칸×6줄)의 ㄷ자 배치):
     · 1칸 = 공식 도면 20.7px · 한 줄 간격 12.1px(≈0.585칸) · 좌석 칸 0.96×0.58칸(가로로 넓은 칸)
     · A·B는 기존 번호(공식 도면과 같은 번호)를 그대로 옮겼고, B 6줄의 들여쓰기(2·0·3·3·2·2칸)도 도면 그대로다
     · C구역은 공식 도면 번호가 C2~C95(1·8·67·81 없음)인데 기존 좌석 키는 C-1~C-93(빈 번호 없음)이라
       키를 유지해야 해서, 도면의 칸 모양(91칸 = c0 6 · c1 8 · c2 11 · c3 13 · c4 13 · c5 13 · c6 13 · c7 14)에
       번호를 작은 것부터 1~91 차례로 채우고 92·93 은 오른쪽 끝줄(c7 14·15행)에 두었다
     · 번호판(1번 칸)은 앞줄·왼쪽부터 — A 11줄 · B 6줄 · C 16줄, 구역 이름은 각 블록 위(A구역·B구역·C구역). */
const TF_P = 0.585;   /* 한 줄 간격 — 공식 도면 세로 12.1px / 가로 20.7px */
const tfRow = (label, x, y, dx, dy, cells) => ({ label, labelText: '', x: +x.toFixed(2), y: +y.toFixed(2), dx, dy, cells });
const tfC = (pairs) => {
  const cells = [];
  let cur = 0;
  for (const [col, num] of pairs) {
    if (col > cur) cells.push(...blank(col - cur));
    cells.push({ num, zone: 'C' });
    cur = col + 1;
  }
  return cells;
};
const touchfive = {
  id: 'touchfive',
  name: 'TOUCH FIVE 전용관',
  aliases: ['TOUCH FIVE 전용관', 'TOUCH FIVE', '터치파이브 전용관', '터치 파이브 전용관'],
  match: /TOUCH\s*FIVE/i,
  matchRule: { include: ['TOUCHFIVE'] },
  zoneNames: true,
  keyFmt: '{zone}-{num}',
  grid: {
    seat: { w: 0.96, h: 0.55 },
    rowPitch: TF_P,
    fit: { seat: 0.96, px: 12 },
    stage: { shape: 'rect', x: 6.6, y: -2.03, w: 15.12, h: 8.12 },
    zones: [
      { text: 'A구역', x: 1.5, y: -1.0 },
      { text: 'B구역', x: 17, y: 6.4 },
      { text: 'C구역', x: 26.3, y: -1.0 },
    ],
    anchor: { x: 17, y: 4 },
  },
  floors: [{
    label: '1층',
    rows: [
      /* A구역 — 왼쪽 날개 6칸×11줄: 3↔4열 사이 · 1↔2열 사이가 계단식(번호는 열마다 아래로 이어짐) */
      ...blockRows(11, [
        { at: 0, from: 47, to: 57 }, { at: 1, from: 37, to: 46 }, { at: 1, from: 27, to: 36 },
        { at: 1, from: 17, to: 26 }, { at: 3, from: 10, to: 16 }, { at: 3, from: 2, to: 6 },
      ], 'A').map((cells, i) => tfRow('', 0, i * TF_P, 1, 0, cells)),
      /* B구역 — 아래 가운데 6줄: 1~19 · 20~40 · 41~63 · 64~89 · 90~117 · 118~145 */
      tfRow('', 8.31, 7.49, 1, 0, [...blank(2), ...seat(1, 9, 'B')]),
      tfRow('', 8.31, 7.49 + TF_P, 1, 0, seat(10, 22, 'B')),
      tfRow('', 8.31, 7.49 + TF_P * 2, 1, 0, [...blank(3), ...seat(26, 36, 'B')]),
      tfRow('', 8.31, 7.49 + TF_P * 3, 1, 0, [...blank(3), ...seat(40, 50, 'B')]),
      tfRow('', 8.31, 7.49 + TF_P * 4, 1, 0, [...blank(2), ...seat(52, 63, 'B')]),
      tfRow('', 8.31, 7.49 + TF_P * 5, 1, 0, [...blank(2), ...seat(66, 78, 'B')]),
      /* C구역 — 오른쪽 날개 8칸×16줄(도면 칸 모양 그대로, 번호는 작은 것부터 차례대로) */
      tfRow('', 23.33, -0.11, 1, 0, tfC([[7, 78]])),
      tfRow('', 23.33, -0.11 + TF_P, 1, 0, tfC([[1, 7], [3, 26], [7, 79]])),
      tfRow('', 23.33, -0.11 + TF_P * 2, 1, 0, tfC([[0, 1], [1, 8], [3, 27], [7, 80]])),
      tfRow('', 23.33, -0.11 + TF_P * 3, 1, 0, tfC([[0, 2], [1, 9], [2, 15], [3, 28], [4, 39], [5, 52], [6, 65], [7, 81]])),
      tfRow('', 23.33, -0.11 + TF_P * 4, 1, 0, tfC([[0, 3], [1, 10], [2, 16], [3, 29], [4, 40], [5, 53], [6, 66], [7, 82]])),
      tfRow('', 23.33, -0.11 + TF_P * 5, 1, 0, tfC([[0, 4], [1, 11], [2, 17], [3, 30], [4, 41], [5, 54], [6, 67], [7, 83]])),
      tfRow('', 23.33, -0.11 + TF_P * 6, 1, 0, tfC([[0, 5], [1, 12], [2, 18], [3, 31], [4, 42], [5, 55], [6, 68], [7, 84]])),
      tfRow('', 23.33, -0.11 + TF_P * 7, 1, 0, tfC([[0, 6], [1, 13], [2, 19], [3, 32], [4, 43], [5, 56], [6, 69], [7, 85]])),
      tfRow('', 23.33, -0.11 + TF_P * 8, 1, 0, tfC([[1, 14], [2, 20], [3, 33], [4, 44], [5, 57], [6, 70], [7, 86]])),
      tfRow('', 23.33, -0.11 + TF_P * 9, 1, 0, tfC([[2, 21], [3, 34], [4, 45], [5, 58], [6, 71], [7, 87]])),
      tfRow('', 23.33, -0.11 + TF_P * 10, 1, 0, tfC([[2, 22], [3, 35], [4, 46], [5, 59], [6, 72], [7, 88]])),
      tfRow('', 23.33, -0.11 + TF_P * 11, 1, 0, tfC([[2, 23], [3, 36], [4, 47], [5, 60], [6, 73], [7, 89]])),
      tfRow('', 23.33, -0.11 + TF_P * 12, 1, 0, tfC([[2, 24], [3, 37], [4, 48], [5, 61], [6, 74], [7, 90]])),
      tfRow('', 23.33, -0.11 + TF_P * 13, 1, 0, tfC([[2, 25], [3, 38], [4, 49], [5, 62], [6, 75], [7, 91]])),
      tfRow('', 23.33, -0.11 + TF_P * 14, 1, 0, tfC([[4, 50], [5, 63], [6, 76], [7, 92]])),
      tfRow('', 23.33, -0.11 + TF_P * 15, 1, 0, tfC([[4, 51], [5, 64], [6, 77], [7, 93]])),
    ],
  }],
};

/* 구름아래소극장 — 192석
   (catalog/seatmaps/hwinter-seatmap.jpg(NOL 상품 상세 SEAT 04 · 2026 H.WINTER) — 번호가 적힌 도면.
    A~J열 3블록(A·B·C 각 1~6 | 4~16/7~19 | 17~19/20~25 등), 번호는 블록을 넘어 한 줄로 이어진다.
    A~E열 1~3 | 4~16 | 17~19(19석) · F열 1~6 | 7~19 | 20~25(25석) ·
    G·H열 1~6 | 7~18 | 19~24(24석) · I·J열 1~6 | (가운데 F.O.H 자리) | 19~24(12석).
    위쪽 휠체어 아이콘 4자리는 번호가 없어 넣지 않았다) */
const gureumSo = {
  id: 'gureum_so',
  name: '구름아래소극장',
  aliases: ['구름아래소극장'],
  match: /구름아래소극장/,
  matchRule: { include: ['구름아래소극장'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      ...['A', 'B', 'C', 'D', 'E'].map((l) => ({ label: l, cells: [...blank(3), ...seat(1, 3), ...aisle(), ...seat(4, 16), ...aisle(), ...seat(17, 19), ...blank(3)] })),
      { label: 'F', cells: [...seat(1, 6), ...aisle(), ...seat(7, 19), ...aisle(), ...seat(20, 25)] },
      { label: 'G', cells: [...seat(1, 6), ...aisle(), ...seat(7, 18), ...blank(1), ...aisle(), ...seat(19, 24)] },
      { label: 'H', cells: [...seat(1, 6), ...aisle(), ...seat(7, 18), ...blank(1), ...aisle(), ...seat(19, 24)] },
      { label: 'I', cells: [...seat(1, 6), ...aisle(), ...blank(13), ...aisle(), ...seat(19, 24)] },
      { label: 'J', cells: [...seat(1, 6), ...aisle(), ...blank(13), ...aisle(), ...seat(19, 24)] },
    ],
  }],
};


/* 굿씨어터 (더굿씨어터) — 329석 (A 91 · B 145 · C 93)
   (catalog/seatmaps/posh-grade.jpg(2026-10 포쉬 SEAT PLAN) · posh-vendor.jpg — 두 장 번호 동일.
    A구역(좌)·B구역(앞 중앙)·C구역(우) 3구역이 각자 1번부터 이어지는 번호제.
    A구역 8열(왼쪽부터 83~91 · 69~82 · 55~68 · 40~54 · 27~39 · 17~26 · 8~16 · 1~7),
    B구역 6줄(1~19 · 20~40 · 41~63 · 64~89 · 90~117 · 118~145),
    C구역 8열(1~7 · 8~15 · 16~26 · 27~39 · 40~54 · 55~70 · 71~86 · 87~93).
    시야제한석·판매보류석도 번호가 있는 좌석이라 그대로 담았다 — keyFmt '{zone}-{num}', "A구역 12번" → A-12)
   v3 · 35차 — 공식 도면 1:1 격자(grid) 재배치(이전: A 16줄 → B 6줄 → C 16줄 세로 3단 적층
    → 공식: A 왼쪽 날개(8칸×16줄) · C 오른쪽 날개(8칸×16줄) · B 아래 가운데(19~28칸×6줄)의 ㄷ자 배치):
     · 1칸 = 공식 도면 27.5px · 한 줄 간격 21.1px(≈0.765칸) · 좌석 칸 0.86×0.62칸
     · A·C 날개는 16줄 그대로(위가 1열 쪽 = 번호 작은 쪽) — 열마다 아래로 번호가 이어지는 번호제
     · B는 A·C 15번째 줄 높이에서 시작해 6줄, 아래로 갈수록 넓어진다(들여쓰기 5·4·3·1·0·0칸)
     · 구역 이름은 A구역(왼쪽 위) · B구역(가운데) · C구역(오른쪽 위). */
const GD_P = 0.7655;  /* 한 줄 간격 — 공식 도면 세로 21.1px / 가로 27.5px */
const goodTheater = {
  id: 'good_theater',
  name: '굿씨어터',
  aliases: ['굿씨어터', '더굿씨어터'],
  match: /굿씨어터/,
  matchRule: { include: ['굿씨어터'] },
  zoneNames: true,
  keyFmt: '{zone}-{num}',
  grid: {
    seat: { w: 0.86, h: 0.62 },
    rowPitch: GD_P,
    fit: { seat: 0.88, px: 11.5 },
    stage: { shape: 'rect', x: 10.38, y: -0.65, w: 13.13, h: 7.96 },
    zones: [
      { text: 'A구역', x: 3.5, y: -1.5 },
      { text: 'B구역', x: 17.4, y: 9.7 },
      { text: 'C구역', x: 30.1, y: -1.5 },
    ],
    anchor: { x: 17, y: 7 },
  },
  floors: [{
    label: '1층',
    rows: [
      /* A구역 — 왼쪽 날개 8칸×16줄 */
      ...blockRows(16, [
        { at: 6, from: 91, to: 83 }, { at: 2, from: 82, to: 69 }, { at: 2, from: 68, to: 55 },
        { at: 0, from: 54, to: 40 }, { at: 1, from: 39, to: 27 }, { at: 3, from: 26, to: 17 },
        { at: 3, from: 16, to: 8 }, { at: 4, from: 7, to: 1 },
      ], 'A').map((cells, i) => ({ label: '', labelText: '', x: 0, y: +(i * GD_P).toFixed(2), dx: 1, dy: 0, cells })),
      /* B구역 — 아래 가운데 6줄(19·21·23·26·28·28석, 들여쓰기 5·4·3·1·0·0칸) */
      { label: '', labelText: '', x: 3.38, y: +(14 * GD_P).toFixed(2), dx: 1, dy: 0, cells: [...blank(5), ...seat(1, 19, 'B')] },
      { label: '', labelText: '', x: 3.38, y: +(15 * GD_P).toFixed(2), dx: 1, dy: 0, cells: [...blank(4), ...seat(20, 40, 'B')] },
      { label: '', labelText: '', x: 3.38, y: +(16 * GD_P).toFixed(2), dx: 1, dy: 0, cells: [...blank(3), ...seat(41, 63, 'B')] },
      { label: '', labelText: '', x: 3.38, y: +(17 * GD_P).toFixed(2), dx: 1, dy: 0, cells: [...blank(1), ...seat(64, 89, 'B')] },
      { label: '', labelText: '', x: 3.38, y: +(18 * GD_P).toFixed(2), dx: 1, dy: 0, cells: seat(90, 117, 'B') },
      { label: '', labelText: '', x: 3.38, y: +(19 * GD_P).toFixed(2), dx: 1, dy: 0, cells: seat(118, 145, 'B') },
      /* C구역 — 오른쪽 날개 8칸×16줄 */
      ...blockRows(16, [
        { at: 4, from: 7, to: 1 }, { at: 4, from: 15, to: 8 }, { at: 2, from: 26, to: 16 },
        { at: 1, from: 39, to: 27 }, { at: 0, from: 54, to: 40 }, { at: 0, from: 70, to: 55 },
        { at: 0, from: 86, to: 71 }, { at: 7, from: 93, to: 87 },
      ], 'C').map((cells, i) => ({ label: '', labelText: '', x: 26.6, y: +(i * GD_P).toFixed(2), dx: 1, dy: 0, cells })),
    ],
  }],
};

/* 극장 PLOT (신촌) — 103석 (A 20 · B 45 · C 38)
   (catalog/seatmaps/ilhotunnel-grade.jpg(2026-07-24 두둥프로젝트 공식 X · 일호터널 변경 안내) — 번호가 적힌 도면.
    A구역(좌)은 세로 열 3줄이 한 줄(열)이고 번호가 앞에서 뒤로 1~7(가운데 열은 6석),
    C구역(우)은 세로 열 5줄이 한 줄(열)이고 번호가 1~8(가운데 열은 6석) — 무대 쪽에 가까운 열부터 1열로 두었다.
    B구역(앞 중앙)은 가로 5줄 — 1열 2~8 · 2·3열 1~9 · 4·5열 1~10(10번은 판매보류석).
    왼쪽 위 GATE·오른쪽 출입구 표시는 좌석이 아니다 — keyFmt '{zone}-{row}-{num}', "A구역 1열 3번" → A-1-3)
   v3 · 35차 — 공식 도면 1:1 격자(grid) 재배치(이전: A 3줄 → B 5줄 → C 5줄 세로 3단 적층 · A·C는 행/열까지 전치
    → 공식: A 왼쪽 세로블록(3칸×7행) · C 오른쪽 세로블록(5칸×8행) · B 아래 가운데 가로 5줄):
     · 1칸 = 공식 도면 41px(A·C 열 간격) · 한 줄 간격 26.3px(≈0.64칸) · B의 열 간격 37.9px(걸음 dx 0.924) · 좌석 칸 0.85×0.50칸
     · A·C는 세로 열(row.dx 0, dy -0.64) — 1열(무대 쪽)이 맨 오른쪽/왼쪽 열이고 번호는 아래(1열)에서 위(7·8열)로 이어진다:
       A 1열 6석(2~7열) · 2·3열 7석(1~7열) / C 1열 6석(2~7열) · 2~5열 8석(1~8열)
     · B는 가로 5줄 — 1열 한 칸 들여쓰기 2~8 · 2·3열 1~9 · 4·5열 1~10(10번 판매보류석 포함)
     · 구역 이름은 각 블록 아래(A구역·B구역·C구역 — 공식 도면과 같은 자리), 줄 이름은 숨긴다. */
const PLOT_P = 0.642;   /* 한 줄 간격 — 공식 도면 세로 26.3px / 가로 41px */
const plotRow = (label, x, y, dx, dy, cells) => ({ label, labelText: '', x: +x.toFixed(2), y: +y.toFixed(2), dx, dy, cells });
const theaterPlot = {
  id: 'theater_plot',
  name: '극장 PLOT',
  aliases: ['극장 PLOT', '극장PLOT', '신촌 극장 PLOT', 'PLOT'],
  match: /극장\s*PLOT/i,
  matchRule: { include: ['극장PLOT'] },
  zoneNames: true,
  keyFmt: '{zone}-{row}-{num}',
  grid: {
    seat: { w: 0.85, h: 0.5 },
    rowPitch: PLOT_P,
    fit: { seat: 0.85, px: 13 },
    stage: { shape: 'rect', x: 3.18, y: -1.62, w: 9.27, h: 5.85 },
    zones: [
      { text: 'A구역', x: 1, y: 4.75 },
      { text: 'B구역', x: 8.13, y: 8.85 },
      { text: 'C구역', x: 15.46, y: 4.75 },
    ],
    anchor: { x: 8.1, y: 4.5 },
  },
  floors: [{
    label: '1층',
    rows: [
      /* A구역 — 왼쪽 세로 3줄: 3열(x 0) · 2열(x 1) 7석(1~7열), 1열(x 2) 6석(2~7열) */
      plotRow('3', 0, PLOT_P * 6, 0, -PLOT_P, seat(1, 7, 'A')),
      plotRow('2', 1, PLOT_P * 6, 0, -PLOT_P, seat(1, 7, 'A')),
      plotRow('1', 2, PLOT_P * 5, 0, -PLOT_P, seat(1, 6, 'A')),
      /* B구역 — 아래 가운데 가로 5줄: 1열 2~8(한 칸 들여쓰기) · 2·3열 1~9 · 4·5열 1~10 */
      plotRow('1', 3.63, 5.51, 0.924, 0, [...blank(1), ...seat(2, 8, 'B')]),
      plotRow('2', 3.63, 5.51 + 0.605, 0.924, 0, seat(1, 9, 'B')),
      plotRow('3', 3.63, 5.51 + 0.605 * 2, 0.924, 0, seat(1, 9, 'B')),
      plotRow('4', 3.63, 5.51 + 0.605 * 3, 0.924, 0, seat(1, 10, 'B')),
      plotRow('5', 3.63, 5.51 + 0.605 * 4, 0.924, 0, seat(1, 10, 'B')),
      /* C구역 — 오른쪽 세로 5줄: 1열(x 13.46) 6석(2~8열은 1~6) · 2~5열(x 14.46~17.46) 8석(1~8열) */
      plotRow('1', 13.46, PLOT_P * 5, 0, -PLOT_P, seat(1, 6, 'C')),
      plotRow('2', 14.46, PLOT_P * 6, 0, -PLOT_P, seat(1, 8, 'C')),
      plotRow('3', 15.46, PLOT_P * 6, 0, -PLOT_P, seat(1, 8, 'C')),
      plotRow('4', 16.46, PLOT_P * 6, 0, -PLOT_P, seat(1, 8, 'C')),
      plotRow('5', 17.46, PLOT_P * 6, 0, -PLOT_P, seat(1, 8, 'C')),
    ],
  }],
};

/* 극장 온 (ON) (구. CJ아지트) (공연장) — 193석
   (catalog/seatmaps/jamesbyrondean-grade.jpg(2026-01 제임스 바이런 딘 SEAT GUIDE) — 공식 X.
    A~F열 1~17(17석) · G열 2~16 자리 1~15(15석) · H·I열 왼쪽 1~4 · 오른쪽 5~8(8석) ·
    J열 1~16(16석) · K·L열 1~14(14석) · M열 1~16(16석, 왼쪽 1~8은 미판매석).
    시야제한석(H·I열 4·5번)과 미판매석도 번호가 있는 좌석이라 그대로 담았다) */
const theaterOn = {
  id: 'theater_on',
  name: '극장 온 (ON) (구.CJ아지트) (공연장)',
  aliases: ['극장 온 (ON) (구.CJ아지트) (공연장)', '극장 온 (ON)', '극장 온', '극장ON', 'CJ아지트', '극장 온(구.CJ아지트)'],
  match: /극장\s*온\s*\(?ON/i,
  matchRule: { include: ['극장온'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      ...['A', 'B', 'C', 'D', 'E', 'F'].map((l) => ({ label: l, cells: seat(1, 17) })),
      { label: 'G', cells: [...blank(1), ...seat(1, 15), ...blank(1)] },
      { label: 'H', cells: [...blank(1), ...seat(1, 4), ...blank(7), ...seat(5, 8), ...blank(1)] },
      { label: 'I', cells: [...blank(1), ...seat(1, 4), ...blank(7), ...seat(5, 8), ...blank(1)] },
      { label: 'J', cells: [...seat(1, 16), ...blank(1)] },
      { label: 'K', cells: [...blank(1), ...seat(1, 14), ...blank(2)] },
      { label: 'L', cells: [...blank(1), ...seat(1, 14), ...blank(2)] },
      { label: 'M', cells: [...seat(1, 16), ...blank(1)] },
    ],
  }],
};

/* 나온씨어터 — 95석
   (catalog/seatmaps/akryeong-grade.jpg(2025-11 MUSEat 공식 X · 악령 SEAT PLAN) — 번호가 적힌 도면.
    A~I열 9줄. A·C~F열 1~12(12석) · B·G열은 한 칸 들여 쓴 1~11(11석) ·
    H열은 왼쪽이 콘솔이고 오른쪽 1~6(6석) · I열은 오른쪽 1~7(7석, 판매보류석).
    C~F열 1번(미판매석)과 판매보류석도 번호가 있는 좌석이라 그대로 담았다) */
const naonTheater = {
  id: 'naon_theater',
  name: '나온씨어터',
  aliases: ['나온씨어터'],
  match: /나온씨어터/,
  matchRule: { include: ['나온씨어터'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      { label: 'A', cells: seat(1, 12) },
      { label: 'B', cells: [...blank(0.5), ...seat(1, 11), ...blank(0.5)] },
      { label: 'C', cells: seat(1, 12) },
      { label: 'D', cells: seat(1, 12) },
      { label: 'E', cells: seat(1, 12) },
      { label: 'F', cells: seat(1, 12) },
      { label: 'G', cells: [...blank(0.5), ...seat(1, 11), ...blank(0.5)] },
      { label: 'H', cells: [...blank(6), ...seat(1, 6)] },
      { label: 'I', cells: [...blank(6), ...seat(1, 7)] },
    ],
  }],
};

/* 나인진홀 (구.청년극장) (나인진홀 2관) — 94석
   (catalog/seatmaps/badmagnet-grade.jpg(2026-06 극단 날로 공식 X · 우리들의 나쁜 자석) — 번호가 적힌 도면.
    A~I열 9줄, 통로 하나를 사이에 둔 좌 1~6 | 우 7~10(10석). J열은 오른쪽 1~4 네 자리(4석, 판매보류석).
    판매보류석(회색 — I열 전체·J열)도 번호가 있는 좌석이라 그대로 담았다) */
const ninejin2 = {
  id: 'ninejin_2',
  name: '나인진홀 (구.청년극장) (나인진홀 2관)',
  aliases: ['나인진홀 (구.청년극장) (나인진홀 2관)', '나인진홀 2관', '나인진홀(구.청년극장) 2관', '청년극장 2관'],
  match: /나인진홀.*2\s*관/i,
  matchRule: { include: ['나인진홀'], exclude: ['1관', '3관'], hall: '2관' },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      ...['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'].map((l) => ({ label: l, cells: [...seat(1, 6), ...aisle(), ...seat(7, 10)] })),
      { label: 'J', cells: [...blank(6), ...aisle(), ...seat(1, 4)] },
    ],
  }],
};

/* 대학로 스카이씨어터 (2관(5층 구 JK아트홀)) — 139석
   (catalog/seatmaps/naibyeol-grade.jpg(2026-04 MUSEat 공식 X · 나의 별) — 번호가 적힌 도면.
    A~H열 16석이 2구역(좌) 16~13 | 1구역(중앙) 12~5 | 3구역(우) 4~1 순서로 오른쪽이 1번이다.
    I열은 11~8과 판매보류석 줄 7~1로 나뉘어 인쇄돼 있으나 I열 11~1 한 줄이다.
    판매보류석도 번호가 있는 좌석이라 그대로 담았다)
   v3 · 36차 — 공식 도면 1:1 격자(grid) 재배치(이전: I열 11~8 · 7~1 이 두 행으로 쪼개져 세로로 쌓임
    → 공식: A~H열 4석|8석|4석 세 블록 가로 병렬, I열 11~1을 한 행으로 복원):
     · 1칸 = 공식 도면 46px · 한 줄 간격 41.4px(≈0.9칸) · 좌석 칸 0.87×0.82칸
     · 왼쪽 블록(16~13) 4칸 · 가운데 블록(12~5) 8칸 · 오른쪽 블록(4~1) 4칸 — 블록 사이 2.25칸 통로
     · I열 11~8은 왼쪽 블록 4칸, 7~1은 가운데 오른쪽 끝~오른쪽 블록 자리(도면처럼 7~1 일곱 칸이 이어짐)에
       두어 11~1을 한 줄로 복원했다.
   좌석 키는 35차와 100% 동일 (A-16…A-1 · I-11…I-1). */
const skyRow = (label, y, cells) => ({ label, labelText: '', x: 0, y: +y.toFixed(2), dx: 1, dy: 0, cells });
const skyTheater2 = {
  id: 'sky_theater_2',
  name: '대학로 스카이씨어터 (2관)',
  aliases: ['대학로 스카이씨어터 (2관(5층 구 JK아트홀))', '대학로 스카이씨어터 (2관)', '대학로 스카이씨어터 2관', '스카이씨어터 2관', 'JK아트홀'],
  match: /스카이\s*씨어터.*2\s*관/i,
  matchRule: { include: ['스카이씨어터'], exclude: ['1관'], hall: '2관' },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  grid: {
    seat: { w: 0.87, h: 0.82 },
    rowPitch: 0.9,
    fit: { seat: 0.87, px: 12 },
    stage: { shape: 'rect', x: -0.49, y: -3.16, w: 18.59, h: 1.11 },
    zones: [
      { text: '2구역', x: 1.5, y: -1.15 },
      { text: '1구역', x: 8.7, y: -1.15 },
      { text: '3구역', x: 16, y: -1.15 },
    ],
    anchor: { x: 8.74, y: 4 },
  },
  floors: [{
    label: '1층',
    rows: [
      ...['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((l, i) => skyRow(l, i * 0.9, [
        ...seat(16, 13), ...blank(2.25), ...seat(12, 5), ...blank(2.25), ...seat(4, 1),
      ])),
      /* I열 11~1 — 한 줄로 복원: 11~8 왼쪽 블록 · 7~5 가운데 오른쪽 끝 · 4~1 오른쪽 블록 */
      skyRow('I', 8 * 0.9, [...seat(11, 8), ...blank(7.5), ...seat(7, 1)]),
    ],
  }],
};

/* 대학로스타시티 (스타시티) — 128석
   (catalog/seatmaps/takeoff-seatmap.jpg(2025-10 뮤지컬 테이크 오프 공식 X · NOL티켓 단독) — 번호가 적힌 도면.
    A~L열 12줄, 통로 하나를 사이에 둔 좌 1~6 | 우 1~12 두 블록.
    A열 1~5 | 6~10 · B·D·F·J열 1~6 | 7~12 · C·E·G·K열 1~5 | 6~11 · H·I열 1~5 | 6~10 · L열은 오른쪽 1~6만 있다.
    5석 줄은 왼쪽 블록에서 반 칸 들여 놓여 있어 그대로 두었다) */
const starCity = {
  id: 'star_city',
  name: '대학로스타시티 (스타시티)',
  aliases: ['대학로스타시티 (스타시티)', '대학로스타시티', '스타시티'],
  match: /스타시티/,
  matchRule: { include: ['스타시티'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      { label: 'A', cells: [...blank(0.5), ...seat(1, 5), ...blank(0.5), ...aisle(), ...seat(6, 10), ...blank(1)] },
      { label: 'B', cells: [...seat(1, 6), ...aisle(), ...seat(7, 12)] },
      { label: 'C', cells: [...blank(0.5), ...seat(1, 5), ...blank(0.5), ...aisle(), ...seat(6, 11)] },
      { label: 'D', cells: [...seat(1, 6), ...aisle(), ...seat(7, 12)] },
      { label: 'E', cells: [...blank(0.5), ...seat(1, 5), ...blank(0.5), ...aisle(), ...seat(6, 11)] },
      { label: 'F', cells: [...seat(1, 6), ...aisle(), ...seat(7, 12)] },
      { label: 'G', cells: [...blank(0.5), ...seat(1, 5), ...blank(0.5), ...aisle(), ...seat(6, 11)] },
      { label: 'H', cells: [...blank(0.5), ...seat(1, 5), ...blank(0.5), ...aisle(), ...seat(6, 10), ...blank(1)] },
      { label: 'I', cells: [...blank(0.5), ...seat(1, 5), ...blank(0.5), ...aisle(), ...seat(6, 10), ...blank(1)] },
      { label: 'J', cells: [...seat(1, 6), ...aisle(), ...seat(7, 12)] },
      { label: 'K', cells: [...blank(0.5), ...seat(1, 5), ...blank(0.5), ...aisle(), ...seat(6, 11)] },
      { label: 'L', cells: [...blank(6), ...aisle(), ...seat(1, 6)] },
    ],
  }],
};

/* ── 122차 — 공용 극장 좌석배치도 6차 보강 (53~63번 중 10곳 · 샤롯데씨어터는 번호 없는 도면이라 보류) ──
   catalog/seatmaps/ 의 공식 좌석배치도 이미지를 직접 판독해 옮긴 배치도.
   임의로 좌석을 만들지 않고 도면에 보이는 구역·열·번호만 담는다. */

/* 더 서울라이티움 (갤러리아포레) (G층 전용관) — 310석
   (catalog/seatmaps/karamazov-grade.jpg(2026-08 네버엔딩플레이 공식 X · 까라마조프의 자매들) — 번호가 적힌 도면.
    A·B·C블록 1~9열. A블록은 4·7·8·9·10·11·11·12·4석(번호가 왼쪽으로 커짐: 4 3 2 1 … 12 11 … 1),
    B블록은 1~8열 1~19번 · 9열은 1~7 · 13~19(8~12 없음), C블록은 3·4·7·8·9·10·11·12·4석.
    C블록 1열의 W1~W3은 휠체어석으로 번호가 W1~W3이라 1~3번으로 담았다)
   v3 · 48차 — 공식 도면 1:1 격자(grid) 재배치(이전: A·B·C를 한 줄로 이어 붙인 직선 3블록):
     · 1칸 = 공식 도면 18.7px · 한 줄 간격 12.7px(≈0.68칸) · 좌석 칸 0.86×0.64칸
     · A블록(왼쪽 계단) — 1번(오른쪽 끝) 맞춤: 1열 4석 · 2열 7석 … 8열 12석 · 9열 4석(A 4·7·8·9·10·11·11·12·4)
     · B블록(가운데) — 0.91~19.4칸 1~19번 · 9열 1~7 + (8~12 빈 칸) + 13~19
     · C블록(오른쪽 계단) — 1번(왼쪽 끝) 맞춤: 1열 W1~W3 · 2열 1~4 · 3열 1~7 … 8열 1~12 · 9열 1~4
   좌석 키는 47차와 100% 동일 (A-1-1… · B-1-1… · C-1-1…). */
const seoulLityumACnt = [4, 7, 8, 9, 10, 11, 11, 12, 4];
const seoulLityumCCnt = [3, 4, 7, 8, 9, 10, 11, 12, 4];
const litRowY = [0, 0.68, 1.36, 2.04, 2.71, 3.39, 4.07, 4.75, 5.43];
const litRow = (label, y, x, cells, labelText = '') => ({ label, labelText, x, y, dx: 1, dy: 0, cells });
const seoulLityum = {
  id: 'seoul_lityum',
  name: '더 서울라이티움 (갤러리아포레) (G층 전용관)',
  aliases: ['더 서울라이티움 (갤러리아포레) (G층 전용관)', '더 서울라이티움 (갤러리아포레) G층 전용관', '더 서울라이티움', '서울라이티움', '더서울라이티움'],
  match: /서울\s*라이티움/i,
  matchRule: { includeAny: ['서울라이티움'] },
  zoneNames: true,
  keyFmt: '{zone}-{row}-{num}',
  grid: {
    seat: { w: 0.86, h: 0.64 },
    rowPitch: 0.679,
    fit: { seat: 0.86, px: 10.5 },
    stage: { shape: 'rect', x: -3.2, y: -4.5, w: 28.5, h: 1.9 },
    zones: [
      { text: 'A블록', x: -6.0, y: -1.45 },
      { text: 'B블록', x: 10.4, y: -1.45 },
      { text: 'C블록', x: 27.2, y: -1.45 },
    ],
    anchor: { x: 10.4, y: 2 },
  },
  floors: [{
    label: '1층',
    rows: Array.from({ length: 9 }, (_, i) => {
      const n = i + 1;
      const y = litRowY[i];
      const a = seoulLityumACnt[i];
      const c = seoulLityumCCnt[i];
      const b = i === 8 ? [...seat(1, 7, 'B'), ...blank(5), ...seat(13, 19, 'B')] : seat(1, 19, 'B');
      return [
        litRow(String(n), y, -(a - 0.5), seat(a, 1, 'A')),
        litRow(String(n), y, 1.41, b),
        litRow(String(n), y, 22.26, seat(1, c, 'C')),
      ];
    }).flat(),
  }],
};

/* 더 줌 아트센터 — 80석 (A 14 · B·C·D 16 · E 18)
   (catalog/seatmaps/chunja-seatmap.jpg(2026-10 NOL티켓 상품 상세 · 이상한 나라의 춘자씨).
    A~E열 5줄 번호가 왼쪽부터 1~14/1~16/1~18. A열 14번 오른쪽 휠체어 아이콘은 번호가 없어 넣지 않았다) */
const theZoom = {
  id: 'the_zoom',
  name: '더 줌 아트센터',
  aliases: ['더 줌 아트센터', '더줌아트센터', '줌 아트센터'],
  match: /더\s*줌\s*아트센터/i,
  matchRule: { includeAny: ['줌아트센터'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      { label: 'A', cells: [...blank(2), ...seat(1, 14), ...blank(2)] },
      { label: 'B', cells: [...blank(1), ...seat(1, 16), ...blank(1)] },
      { label: 'C', cells: [...blank(1), ...seat(1, 16), ...blank(1)] },
      { label: 'D', cells: [...blank(1), ...seat(1, 16), ...blank(1)] },
      { label: 'E', cells: seat(1, 18) },
    ],
  }],
};

/* 링크아트센터드림 (드림 1관) — 351석 (1층 248 · 2층 103)
   (catalog/seatmaps/widerstand-grade.jpg(2026-06 라이브러리컴퍼니 공식 X · 비더슈탄트).
    1층 A~N열 — A·B·C 1~4|5~16|17~20 · D 1~4|5~15|16~19 · E 1~3(초록 휠체어석) · F 가운데 1~12|13~16 ·
    G·H·I 좌 1|2~13|14~17 · J~M 1~4|5~16|17~20 · N 1~19.
    2층 B~G열 — B 1~5|6~14|15~18 · C~F 1~4|5~13|14~17 · G 1~5|6~14|15~17. 판매보류석(회색)도 번호가 있어 포함) */
const linkdream1 = {
  id: 'linkdream1',
  name: '링크아트센터드림 (드림 1관)',
  aliases: ['링크아트센터드림 (드림 1관)', '링크아트센터드림 드림 1관', '링크아트센터드림 1관', '드림 1관', '드림1관'],
  match: /링크아트센터드림.*1\s*관/i,
  matchRule: { include: ['링크아트센터드림'], hall: '1관' },
  zoneNames: false,
  keyFmt: '{floor}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  floors: [
    {
      label: '1층',
      rows: [
        ...['A', 'B', 'C'].map((l) => ({ label: l, cells: [...seat(1, 4), ...aisle(), ...seat(5, 16), ...aisle(), ...seat(17, 20)] })),
        { label: 'D', cells: [...seat(1, 4), ...aisle(), ...seat(5, 15), ...aisle(), ...seat(16, 19)] },
        { label: 'E', cells: seat(1, 3) },
        { label: 'F', cells: [...blank(4), ...aisle(), ...seat(1, 12), ...aisle(), ...seat(13, 16)] },
        ...['G', 'H', 'I'].map((l) => ({ label: l, cells: [...blank(3), ...seat(1, 1), ...aisle(), ...seat(2, 13), ...aisle(), ...seat(14, 17)] })),
        ...['J', 'K', 'L', 'M'].map((l) => ({ label: l, cells: [...seat(1, 4), ...aisle(), ...seat(5, 16), ...aisle(), ...seat(17, 20)] })),
        { label: 'N', cells: [...seat(1, 8), ...aisle(), ...seat(9, 17), ...aisle(), ...seat(18, 19)] },
      ],
    },
    {
      label: '2층',
      rows: [
        { label: 'B', cells: [...seat(1, 5), ...aisle(), ...seat(6, 14), ...aisle(), ...seat(15, 18)] },
        ...['C', 'D', 'E', 'F'].map((l) => ({ label: l, cells: [...blank(1), ...seat(1, 4), ...aisle(), ...seat(5, 13), ...aisle(), ...seat(14, 17)] })),
        { label: 'G', cells: [...seat(1, 5), ...aisle(), ...seat(6, 14), ...aisle(), ...seat(15, 17)] },
      ],
    },
  ],
};

/* 마포아트센터 (아트홀맥) — 1,002자리 (번호 좌석 1층 610 · 2층 382 + 번호 없는 휠체어석 12)
   (catalog/seatmaps/tushin-seat-1f.jpg · tushin-seat-2f.jpg(마포문화재단 공식 홈페이지 좌석배치도).
    1층 OP석 1~3열 19·21·21 = 61 · A·C구역 1~4열 각 7 · 5~7열 각 8 · 8~10열 각 9 · 11~14열 각 10 · 17열 11 · 18열 9 · 19열 5 (15·16열은 좌우 휠체어석 자리)
    · B구역 1~2열 11 · 3~4열 12 · 5~6열 13 · 7~8열 14 · 9열 15 · 10~11열 16 · 12~13열 17 · 14열 18 · 15~18열 14 · 19열 1~3·12~14.
    2층 D·F구역 1~3열 10·11·11 · 4~7열 12 · 8열 10 · 9열 6 · 10열 7 · E구역 1~2열 17 · 3~4열 18 · 5~6열 19 · 7~8열 20 · 9열 13 · 10열 15.
    좌우 휠체어 아이콘 12자리는 번호가 없어 넣지 않았다. 도면 번호 좌석 합계 992석 + ♿ 12 = 1,004(공식 안내 1,004석과 같은 수) */
const artmacPad = (cnt, width, zone) => {
  const left = Math.floor((width - cnt) / 2);
  return [...blank(left), ...seat(1, cnt, zone), ...blank(width - cnt - left)];
};
const artmacACnt = [7, 7, 7, 7, 8, 8, 8, 9, 9, 9, 10, 10, 10, 10, 0, 0, 11, 9, 5];
const artmacBCnt = [11, 11, 12, 12, 13, 13, 14, 14, 15, 16, 16, 17, 17, 18, 14, 14, 14, 14, 0];
const artmacMapo1FRows = [
  { label: '1', cells: [...blank(1), ...seat(1, 19, 'OP'), ...blank(1)] },
  { label: '2', cells: seat(1, 21, 'OP') },
  { label: '3', cells: seat(1, 21, 'OP') },
  ...artmacACnt.map((a, i) => {
    const r = i + 1;
    const b = r === 19
      ? [...seat(1, 3, 'B'), ...blank(8), ...seat(12, 14, 'B'), ...blank(4)]
      : artmacPad(artmacBCnt[i], 18, 'B');
    const aCells = a ? artmacPad(a, 11, 'A') : blank(11);
    const cCells = a ? artmacPad(a, 11, 'C') : blank(11);
    return { label: String(r), cells: [...aCells, ...aisle(), ...b, ...aisle(), ...cCells] };
  }),
];
const artmacDCnt = [10, 11, 11, 12, 12, 12, 12, 10, 6, 7];
const artmacECnt = [17, 17, 18, 18, 19, 19, 20, 20, 13, 15];
const artmacMapo2FRows = artmacDCnt.map((d, i) => ({
  label: String(i + 1),
  cells: [...artmacPad(d, 12, 'D'), ...aisle(), ...artmacPad(artmacECnt[i], 20, 'E'), ...aisle(), ...artmacPad(d, 12, 'F')],
}));
const artmacMapo = {
  id: 'artmac_mapo',
  name: '마포아트센터 (아트홀맥)',
  aliases: ['마포아트센터 (아트홀맥)', '마포아트센터 아트홀맥', '아트홀맥', '아트홀 맥'],
  match: /마포아트센터.*아트홀\s*맥/i,
  matchRule: { include: ['마포아트센터'], includeAny: ['아트홀맥'] },
  zoneNames: true,
  keyFmt: '{floor}-{zone}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  floors: [
    { label: '1층', rows: artmacMapo1FRows },
    { label: '2층', rows: artmacMapo2FRows },
  ],
};

/* 명보아트홀 (와일드와일드 전용관) — 310석
   (catalog/seatmaps/wildwild-seatmap.jpg(NOL 상품 상세 · 와일드 와일드 공식 SEATING PLAN) — 1~18열 번호제.
    1열 1~6|7~12 · 2열 1~7|8~14 · 3·4열 1~6|7~12 · 5~15열 1~20(짝수 열 6·8·10·12·14열은 1~21) ·
    16열 1~4|5~15|16~19 · 17·18열 1~4|5~8. 시야방해석(노랑)·WILD WILD석(분홍)도 번호가 있어 포함) */
const myeongboWild = {
  id: 'myeongbo_wild',
  name: '명보아트홀 (와일드와일드 전용관)',
  aliases: ['명보아트홀 (와일드와일드 전용관)', '명보아트홀 와일드와일드 전용관', '명보아트홀 와일드와일드관'],
  match: /명보아트홀.*와일드와일드/i,
  matchRule: { include: ['명보아트홀'], includeAny: ['와일드와일드'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      { label: '1', cells: [...blank(1), ...seat(1, 6), ...blank(7), ...seat(7, 12), ...blank(1)] },
      { label: '2', cells: [...seat(1, 7), ...blank(6), ...seat(8, 14), ...blank(1)] },
      { label: '3', cells: [...blank(1), ...seat(1, 6), ...blank(7), ...seat(7, 12), ...blank(1)] },
      { label: '4', cells: [...blank(1), ...seat(1, 6), ...blank(7), ...seat(7, 12), ...blank(1)] },
      ...Array.from({ length: 11 }, (_, i) => {
        const r = i + 5;
        const cnt = r % 2 === 0 ? 21 : 20;
        return { label: String(r), cells: [...seat(1, cnt), ...blank(21 - cnt)] };
      }),
      { label: '16', cells: [...seat(1, 4), ...blank(1), ...seat(5, 15), ...blank(1), ...seat(16, 19)] },
      { label: '17', cells: [...seat(1, 4), ...blank(12), ...seat(5, 8), ...blank(1)] },
      { label: '18', cells: [...seat(1, 4), ...blank(12), ...seat(5, 8), ...blank(1)] },
    ],
  }],
};

/* 브릭스씨어터 (구. 콘텐츠 그라운드) — 202석
   (catalog/seatmaps/pijang-vendor.jpg(2026-11 피장파장의 오류 공식 X · 2차 티켓오픈) — A~K열 11줄.
    좌·우 두 블록, 번호가 한 줄 안에서 이어짐 — A 1~10|11~20 · B·C 1~9|10~18 · D~G 1~10|11~20 ·
    H 1~9|10~19 · I 1~8|9~16 · J 1~9|10~18 · K 1~13(가운데 통로 없음). 판매불가석(진한 색)도 번호가 있어 포함) */
const bricksRows = [['A', 10, 20], ['B', 9, 18], ['C', 9, 18], ['D', 10, 20], ['E', 10, 20], ['F', 10, 20], ['G', 10, 20], ['H', 9, 19], ['I', 8, 16], ['J', 9, 18]];
const bricksTheater = {
  id: 'bricks_theater',
  name: '브릭스씨어터 (구. 콘텐츠 그라운드)',
  aliases: ['브릭스씨어터 (구. 콘텐츠 그라운드) (브릭스씨어터 (구. 콘텐츠 그라운드))', '브릭스씨어터 (구. 콘텐츠 그라운드)', '브릭스씨어터', '브릭스 씨어터', '콘텐츠 그라운드'],
  match: /브릭스\s*씨어터|콘텐츠\s*그라운드/i,
  matchRule: { includeAny: ['브릭스씨어터', '콘텐츠그라운드'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      ...bricksRows.map(([l, lc, total]) => ({
        label: l,
        cells: [...blank(10 - lc), ...seat(1, lc), ...aisle(), ...seat(lc + 1, total), ...blank(10 - (total - lc))],
      })),
      { label: 'K', cells: [...blank(1), ...seat(1, 13), ...blank(7)] },
    ],
  }],
};

/* 블루스퀘어 (우리은행홀) — 1,691석 (1층 991 · 2층 430 · 3층 270)
   (catalog/seatmaps/billy-vendor.jpg(2026-01 신시컴퍼니 공식 X · 빌리 엘리어트 프리뷰 도면).
    번호가 층 왼쪽부터 이어짐 — 1층 A구역 1~15 · B구역 16~31/32 · C구역 34~48(32·33 없음).
    1층 1~7열은 A 8~15·7~15·6~15·6~15·5~15·4~15·3~15 / B 16~31·16~32 교대 / C 34~41·34~42·34~43·34~43·34~44·34~45·34~46,
    8~22열 A 1~15 · B 16~31(짝수 16~32 · 8열만 16~31) · C 34~48, 23열 B 16~32.
    1층 맨 뒤 초록 줄은 휠체어석 2~9 · 10~17(가운데 23열 16~32와 번호가 겹쳐 별도 W열로 담음).
    2층 1~5·10열 A 1~15 · B 16~31(10열 16~28) · C 32~46, 6열 B 16~29·C 32~44, 7~9열 A 3~15 · B 16~28 · C 32~44.
    3층 1·2·4·5열 A 2~16 · B 17~32 · C 33~47, 3열 A 5~16 · B 17~32 · C 33~44, 6열 A 1~16 · B 17~23+24~30 · C 33~48.
    도면 오식: 1층 B 4열 끝 31·31 → 32, 6열 끝 31·21 → 32 로 바로잡았다(다른 열과 이어지는 번호).
    이 등급별 도면에는 오케스트라 피트석이 없다(공식 1층 1,066석 = 도면 991 + OP 76) */
const bluesquare1FCnt = [16, 17, 16, 17, 16, 17, 16];
const bluesquare1FRows = Array.from({ length: 23 }, (_, i) => {
  const r = i + 1;
  let lCells;
  if (r <= 7) {
    const start = [8, 7, 6, 6, 5, 4, 3][r - 1];
    lCells = [...blank(start - 1), ...seat(start, 15)];
  } else if (r <= 22) lCells = seat(1, 15);
  else lCells = blank(15);
  let cEnd;
  if (r <= 7) cEnd = 15 + bluesquare1FCnt[r - 1];
  else if (r <= 22) cEnd = r % 2 === 0 ? 31 : 32;
  else cEnd = 32;
  const cCnt = cEnd - 15;
  let rCells;
  if (r <= 7) {
    const end = [41, 42, 43, 43, 44, 45, 46][r - 1];
    rCells = [...seat(34, end), ...blank(15 - (end - 34 + 1))];
  } else if (r <= 22) rCells = seat(34, 48);
  else rCells = blank(15);
  return {
    label: String(r),
    cells: [...lCells, ...aisle(), ...seat(16, cEnd), ...blank(17 - cCnt), ...aisle(), ...rCells],
  };
});
const bluesquare2FRows = Array.from({ length: 10 }, (_, i) => {
  const r = i + 1;
  let lCells, cEnd, rEnd;
  if (r <= 5) { lCells = seat(1, 15); cEnd = 31; rEnd = 46; }
  else if (r === 6) { lCells = [...blank(2), ...seat(3, 15)]; cEnd = 29; rEnd = 44; }
  else if (r <= 9) { lCells = [...blank(2), ...seat(3, 15)]; cEnd = 28; rEnd = 44; }
  else { lCells = seat(1, 15); cEnd = 28; rEnd = 46; }
  const cCnt = cEnd - 15;
  const rCnt = rEnd - 31;
  return {
    label: String(r),
    cells: [...lCells, ...aisle(), ...seat(16, cEnd), ...blank(16 - cCnt), ...aisle(), ...seat(32, rEnd), ...blank(15 - rCnt)],
  };
});
const bluesquare3FRows = [
  { l: [2, 16], c: [[17, 32]], r: [33, 47] },
  { l: [2, 16], c: [[17, 32]], r: [33, 47] },
  { l: [5, 16], c: [[17, 32]], r: [33, 44] },
  { l: [2, 16], c: [[17, 32]], r: [33, 47] },
  { l: [2, 16], c: [[17, 32]], r: [33, 47] },
  { l: [1, 16], c: [[17, 23], [24, 30]], r: [33, 48] },
].map((row, i) => {
  const lStart = row.l[0];
  const lCells = [...blank(lStart - 1), ...seat(lStart, row.l[1])];
  const cCells = row.c.flatMap(([a, b], j) => (j ? [...blank(1), ...seat(a, b)] : seat(a, b)));
  const cCount = row.c.reduce((s, [a, b]) => s + (b - a + 1), 0);
  const rStart = row.r[0];
  return {
    label: String(i + 1),
    cells: [...lCells, ...aisle(), ...cCells, ...blank(16 - cCount), ...aisle(), ...seat(rStart, row.r[1]), ...blank(16 - (row.r[1] - rStart + 1))],
  };
});
const bluesquareWoori = {
  id: 'bluesquare_woori',
  name: '블루스퀘어 (우리은행홀)',
  aliases: ['블루스퀘어 (우리은행홀 (구. 인터파크홀, 구. 신한카드홀) )', '블루스퀘어 (우리은행홀)', '블루스퀘어 우리은행홀', '블루스퀘어 우리은행홀 (구. 인터파크홀, 구. 신한카드홀)', '블루스퀘어 신한카드홀', '블루스퀘어 인터파크홀', '우리은행홀'],
  match: /블루스퀘어.*(우리은행홀|신한카드홀|인터파크홀)/i,
  matchRule: { include: ['블루스퀘어'], includeAny: ['우리은행홀', '신한카드홀', '인터파크홀'], exclude: ['우리WON뱅킹', 'WON뱅킹', '우리원뱅킹'] },
  zoneNames: false,
  keyFmt: '{floor}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', '3층': '3F', 1: '1F', 2: '2F', 3: '3F' },
  floors: [
    {
      label: '1층',
      rows: [
        ...bluesquare1FRows,
        { label: 'W', cells: [...blank(1), ...seat(2, 9), ...blank(6), ...aisle(), ...blank(17), ...aisle(), ...seat(10, 17), ...blank(7)] },
      ],
    },
    { label: '2층', rows: bluesquare2FRows },
    { label: '3층', rows: bluesquare3FRows },
  ],
};

/* 서강대 메리홀 (대극장) — 428석 (1층 180 · 2층 200 · 1st BALCONY 30 · 2nd BALCONY 18)
   (catalog/seatmaps/immigration-seatmap.jpg(서강대학교 메리홀 공식 홈페이지 좌석배치도 · 입국심사).
    1층 A~J열 10줄 각 1~4|5~14|15~18 = 18석.
    2층 K~S열 — S 1~10 · R 1~10|11~15|16~18 · Q·P 1~10|11~26 · O~K 1~9|10~24.
    좌우 발코니는 1st BALCONY(L·R) 각 1~15 · 2nd BALCONY(L·R) 각 1~9. 공식 428석과 합계가 맞는다)
   v3 · 48차 — 공식 도면 1:1 격자(grid) 재배치(이전: 발코니를 1층 아래 가로 행으로 이어 붙임):
     · 1칸 = 공식 도면 12.35px · 2층 줄 간격 22.2px(≈1.8칸) · 1층 23.7px(≈1.92칸) · 좌석 칸 0.86×0.86칸
     · 2층 왼쪽 1~10(0.5~9.5칸) · O~K는 1~9(1.5~9.5칸, 오른쪽 맞춤) / 가운데는 12.93칸부터
       (R 11~15 · Q·P 11~26 · O~K 10~24) / R 오른쪽 16~18은 26.01~28.01칸
     · 1층 왼쪽 1~4(4.63~7.63칸) · 가운데 5~14(10.70~19.70칸) · 오른쪽 15~18(23.01~26.01칸)
     · 1st BALCONY L·R 1~15 = 공식 도면의 양옆 세로 15칸(15→1 아래로, 세 칸 묶음 사이 한 칸 여백 · x −1.15 / 31.58칸)
     · 2nd BALCONY L·R 1~9 = 공식 도면의 45° 마름모 9칸(홀수 9·7·5·3·1 · 짝수 8·6·4·2 두 줄)
       ※ 도면 글자는 9칸 마름모를 '1st BALCONY', 15칸 세로 열을 '2nd BALCONY'라 적었지만
         기존 좌석 키(1B-L-1…15 · 2B-L-1…9)를 100% 지키려고 15칸 열을 1st · 마름모를 2nd 로 두었다.
   좌석 키는 47차와 100% 동일 (1F-A-1… · 2F-K-1… · 1B-L-1…15 · 2B-L-1…9). */
const MARY_1F_G = [['J', 18.19], ['I', 20.22], ['H', 22.12], ['G', 24.04], ['F', 25.98], ['E', 27.87], ['D', 29.81], ['C', 31.73], ['B', 33.65], ['A', 35.58]];
const MARY_2F_G = [['S', -0.02], ['R', 1.77], ['Q', 3.54], ['P', 5.31], ['O', 7.10], ['N', 8.86], ['M', 10.68], ['L', 12.49], ['K', 14.39]];
const maryRow = (label, y, x, cells, extra = {}) => ({ label, labelText: '', x, y, dx: 1, dy: 0, cells, ...extra });
const maryhallBig = {
  id: 'maryhall_big',
  name: '서강대 메리홀 (대극장)',
  aliases: ['서강대 메리홀 (대극장)', '서강대 메리홀 대극장', '서강대학교 메리홀 대극장', '메리홀 대극장'],
  match: /메리홀.*대극장/i,
  matchRule: { include: ['메리홀'], includeAny: ['대극장'], exclude: ['소극장'] },
  zoneNames: false,
  keyFmt: '{floor}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', '1st BALCONY': '1B', '2nd BALCONY': '2B', 1: '1F', 2: '2F' },
  grid: {
    seat: { w: 0.86, h: 0.86 },
    rowPitch: 1.8,
    fit: { seat: 0.86, px: 10 },
    stage: { shape: 'rect', x: 1, y: -3.0, w: 29, h: 1.8 },
    zones: [
      { text: '2층', x: -3.9, y: 0.5 },
      { text: '1층', x: -3.9, y: 20.2 },
    ],
    anchor: { x: 15, y: 8 },
  },
  floors: [
    {
      label: '1층',
      rows: MARY_1F_G.flatMap(([l, y]) => [
        maryRow(l, y, 4.63, seat(1, 4), { labelText: l }),
        maryRow(l, y, 10.70, seat(5, 14)),
        maryRow(l, y, 23.01, seat(15, 18)),
      ]),
    },
    {
      label: '2층',
      rows: MARY_2F_G.flatMap(([l, y]) => {
        const out = [];
        if (l === 'S') out.push(maryRow(l, y, 0.5, seat(1, 10), { labelText: l }));
        else if (l === 'R') {
          out.push(maryRow(l, y, 0.5, seat(1, 10), { labelText: l }));
          out.push(maryRow(l, y, 12.93, seat(11, 15)));
          out.push(maryRow(l, y, 26.01, seat(16, 18)));
        } else if (l === 'Q' || l === 'P') {
          out.push(maryRow(l, y, 0.5, seat(1, 10), { labelText: l }));
          out.push(maryRow(l, y, 12.93, seat(11, 26)));
        } else {
          out.push(maryRow(l, y, 1.51, seat(1, 9), { labelText: l }));
          out.push(maryRow(l, y, 12.93, seat(10, 24)));
        }
        return out;
      }),
    },
    {
      label: '1st BALCONY',
      rows: [
        maryRow('L', 19.90, -1.15, [...seat(15, 11), ...blank(1.58), ...seat(10, 6), ...blank(1.77), ...seat(5, 1)], { dx: 0, dy: 1.148, labelText: 'L' }),
        maryRow('R', 19.90, 31.58, [...seat(15, 11), ...blank(1.58), ...seat(10, 6), ...blank(1.77), ...seat(5, 1)], { dx: 0, dy: 1.148, labelText: 'R' }),
      ],
    },
    {
      label: '2nd BALCONY',
      rows: [
        maryRow('L', 29.85, 2.16, seat(9, 1).filter((c) => c.num % 2 === 1), { dx: 0, dy: 2.62, rot: 45, w: 0.66, h: 0.66 }),
        maryRow('L', 30.51, 1.38, seat(8, 1).filter((c) => c.num % 2 === 0), { dx: 0, dy: 2.65, rot: 45, w: 0.66, h: 0.66 }),
        maryRow('R', 29.72, 28.46, seat(9, 1).filter((c) => c.num % 2 === 1), { dx: 0, dy: 2.62, rot: 45, w: 0.66, h: 0.66 }),
        maryRow('R', 30.48, 29.15, seat(8, 1).filter((c) => c.num % 2 === 0), { dx: 0, dy: 2.65, rot: 45, w: 0.66, h: 0.66 }),
      ],
    },
  ],
};

/* 성수아트홀(성수문화복지회관) — 344석 (1층 242 · 2층 102)
   (catalog/seatmaps/hyeonhok-seatmap.jpg(2026-12 라이브러리씨어터 공식 X · 현혹 낭독공연) — 가·나·다구역.
    1층 가구역 A~L열 — A 1~3(뒤 ♿ 2자리는 번호 없음) · B~J 1~6 · K·L 1~5 / 나구역 A~J열 1~11 /
     다구역 A~L열 — A 4번 한 자리(앞 ♿ 2자리) · B~J 1~6 · K·L 2~6.
    2층 가구역 A~E열 1~7(A~D)·1~4(E) · 나구역 A~D열 1~10 · 다구역 A~E열 — A 1~5 · B~D 1~7 · E 4~7.
    미판매석(회색)은 번호가 있어 포함) */
const seongsuArthall = {
  id: 'seongsu_arthall',
  name: '성수아트홀(성수문화복지회관) (성수아트홀(성수문화복지회관))',
  aliases: ['성수아트홀(성수문화복지회관) (성수아트홀(성수문화복지회관))', '성수아트홀(성수문화복지회관)', '성수아트홀', '성수문화복지회관'],
  match: /성수\s*아트홀/i,
  matchRule: { includeAny: ['성수아트홀'] },
  zoneNames: true,
  keyFmt: '{floor}-{zone}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  floors: [
    {
      label: '1층',
      rows: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'].map((l, i) => {
        let ga, na, da;
        if (i === 0) {
          ga = [...seat(1, 3, '가'), ...blank(3)];
          na = seat(1, 11, '나');
          da = [...blank(3), ...seat(4, 4, '다'), ...blank(2)];
        } else if (i < 10) {
          ga = seat(1, 6, '가');
          na = seat(1, 11, '나');
          da = seat(1, 6, '다');
        } else {
          ga = [...seat(1, 5, '가'), ...blank(1)];
          na = blank(11);
          da = [...blank(1), ...seat(2, 6, '다')];
        }
        return { label: l, cells: [...ga, ...aisle(), ...na, ...aisle(), ...da] };
      }),
    },
    {
      label: '2층',
      rows: ['A', 'B', 'C', 'D', 'E'].map((l, i) => {
        const ga = i < 4 ? seat(1, 7, '가') : [...seat(1, 4, '가'), ...blank(3)];
        const na = i < 4 ? seat(1, 10, '나') : blank(10);
        let da;
        if (i === 0) da = [...seat(1, 5, '다'), ...blank(2)];
        else if (i < 4) da = seat(1, 7, '다');
        else da = [...blank(3), ...seat(4, 7, '다')];
        return { label: l, cells: [...ga, ...aisle(), ...na, ...aisle(), ...da] };
      }),
    },
  ],
};

/* 세우아트센터 (1관) — 231석 (VIP석 177 · R석 54)
   (catalog/seatmaps/purloinedbook-seatmap.jpg(2026-12 뮤지컬 도둑맞은 책 공식 X · 2차 티켓오픈) — A~P열 16줄.
    VIP석 A~L열 — A·B·C 1~8|9~17 · D~L 1~7|8~14.
    R석 M~P열 — M·N 1~7|8~15 · O·P 1~6|7~12. 번호가 한 줄 안에서 이어짐) */
const sewoo1 = {
  id: 'sewoo_1',
  name: '세우아트센터 (1관)',
  aliases: ['세우아트센터 (1관)', '세우아트센터 1관', '세우아트센터(1관)'],
  match: /세우아트센터.*1\s*관/i,
  matchRule: { include: ['세우아트센터'], hall: '1관' },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      ...['A', 'B', 'C'].map((l) => ({ label: l, cells: [...seat(1, 8), ...aisle(), ...seat(9, 17)] })),
      ...['D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'].map((l) => ({ label: l, cells: [...blank(1), ...seat(1, 7), ...aisle(), ...seat(8, 14), ...blank(2)] })),
      ...['M', 'N'].map((l) => ({ label: l, cells: [...blank(1), ...seat(1, 7), ...aisle(), ...seat(8, 15), ...blank(1)] })),
      ...['O', 'P'].map((l) => ({ label: l, cells: [...seat(1, 6), ...blank(2), ...aisle(), ...blank(1), ...seat(7, 12), ...blank(2)] })),
    ],
  }],
};

/* ── 125차 — 공용 극장 좌석배치도 7차(마지막) 보강 (64~74번 중 9곳 · 연우소극장·올림픽공원 티켓링크 라이브 아레나는 보류) ──
   catalog/seatmaps/ 의 공식 좌석배치도 이미지를 직접 판독해 옮긴 배치도.
   임의로 좌석을 만들지 않고 도면에 보이는 구역·열·번호만 담는다. */

/* 성수·구간이 나뉜 한 줄 — `[[시작번호, 끝번호], …]` 사이에 통로(aisle)를 둔다 */
const segRow = (label, segs) => ({
  label,
  cells: segs.flatMap(([a, b], i) => (i ? [...aisle(), ...seat(a, b)] : seat(a, b))),
});

/* 세종문화회관 (세종M씨어터) — 609석 (1층 295 + L·R열 30 + 2층 284)
   (catalog/seatmaps/oedipus-grade.jpg(세종문화회관 공식 홈페이지 · 오이디푸스, 2026-07-09). 1F·2F.
    1층 1~13열 — 1·2열 1~4|5~21|22~25 · 3열 1~5|6~22|23~27 · 4열 1~5|6~21|22~26 · 5열 1~6|7~23|24~29 ·
    6열 1~6|7~22|23~28 · 7열 1~6|7~23|24~29 · 8열 1~6|7~22|23~28 · 9열 1~3|4~18|19~22 · 10열 1~5|6~19|20~24 ·
    11열 1~4|5~14|15~18 · 12열 1~3 · 4~6 · 13열 1~4 · 5~8.
    1층 좌우 L열·R열 — 각 1~10 + 11~15(두 줄). 2층 1~11열 — 1열 1~21 · 2열 1~25 · 3~9열 1~29 ·
    10열 1~23 · 11열 1~12(11·12 사이 기둥). 시야제한석(주황)·휠체어석(초록)도 번호가 있어 포함)
   v3 · 48차 — 공식 도면 1:1 격자(grid) 재배치(이전: L·R열을 1층 맨 아래 가로 행으로 이어 붙임):
     · 1칸 = 공식 도면 21.4px · 한 줄 간격 21.3px(≈1칸) · 좌석 칸 0.86×0.84칸
     · 1층 왼쪽 블록은 줄마다 1번 자리가 계단처럼 달라진다(1·2열 4~7칸 · 3·4열 3~7칸 · 5~8열 0~5칸 ·
       9열 0~2칸 · 10열 0~4칸 · 11열 0~3칸 · 12열 0~2칸 · 13열 0~3칸) — 2열과 3열 사이 · 8열과 9열 사이는 통로
     · 가운데 블록은 반 칸 어긋난 자리(8.5~24.5칸 등)에서 줄마다 17→16→17→16→15→14→10석으로 줄어든다
     · 오른쪽 블록 — 1·2열 22~25(28~31칸) · 3열 23~27 · 4열 22~26(28~32칸) · 5~8열 28~33칸 ·
       9~13열은 오른쪽 끝(33칸) 맞춤(30~33 · 29~33 · 30~33 · 31~33 · 30~33칸)
     · L열(왼쪽)·R열(오른쪽) — 9열 높이부터 세로 두 줄 기둥: 안쪽 줄 1~10(위→아래) · 바깥 줄 11~15(아래 5줄)
     · 2층 — 1열 6.5~26.5칸(21석) · 2열 3.5~27.5칸(25석) · 3~9열 2.5~30.5칸(29석) · 10열 5.5~27.5칸(23석) ·
       11열 12~22칸 1~11 + 기둥(23칸) + 12번(24칸)
   좌석 키는 47차와 100% 동일 (1F-1-1…25 · 1F-12-1…6 · 1F-L-1…15 · 1F-R-1…15 · 2F-1-1…21 … 2F-11-12). */
const SJM_Y = [0, 0.99, 2.77, 3.78, 4.78, 5.76, 6.77, 7.77, 9.64, 10.63, 11.63, 12.63, 13.61];
const sjmLeft = [[4, 1, 4], [4, 1, 4], [3, 1, 5], [3, 1, 5], [0, 1, 6], [0, 1, 6], [0, 1, 6], [0, 1, 6], [0, 1, 3], [0, 1, 5], [0, 1, 4], [0, 1, 3], [0, 1, 4]];
const sjmMid = [[8.5, 5, 21], [8.5, 5, 21], [8.5, 6, 22], [9, 6, 21], [8.5, 7, 23], [9, 7, 22], [8.5, 7, 23], [9, 7, 22], [9.5, 4, 18], [10, 6, 19], [11.5, 5, 14], null, null];
const sjmRight = [[28, 22, 25], [28, 22, 25], [28, 23, 27], [28, 22, 26], [28, 24, 29], [28, 23, 28], [28, 24, 29], [28, 23, 28], [30, 19, 22], [29, 20, 24], [30, 15, 18], [31, 4, 6], [30, 5, 8]];
const sjmRow = (label, y, x, cells, extra = {}) => ({ label, labelText: '', x, y, dx: 1, dy: 0, cells, ...extra });
const sejongM = {
  id: 'sejong_m',
  name: '세종문화회관 (세종M씨어터)',
  aliases: ['세종문화회관 (세종M씨어터)', '세종문화회관 세종M씨어터', '세종M씨어터', '세종문화회관 M씨어터', '세종문화회관 (M씨어터)'],
  match: /세종\s*M\s*씨어터/i,
  matchRule: { include: ['세종문화회관'], includeAny: ['M씨어터'] },
  zoneNames: false,
  keyFmt: '{floor}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  grid: {
    seat: { w: 0.86, h: 0.84 },
    rowPitch: 0.99,
    fit: { seat: 0.86, px: 10.5 },
    stage: { shape: 'rect', x: -0.79, y: -5.27, w: 34.79, h: 3.04 },
    zones: [
      { text: 'L열', x: -3.0, y: 8.61 },
      { text: 'R열', x: 36.22, y: 8.61 },
      { text: '2층', x: 1.0, y: 19.24 },
    ],
    anchor: { x: 19, y: 9.6 },
  },
  floors: [
    {
      label: '1층',
      rows: [
        ...SJM_Y.flatMap((y, i) => {
          const label = String(i + 1);
          const out = [sjmRow(label, y, sjmLeft[i][0], seat(sjmLeft[i][1], sjmLeft[i][2]))];
          if (sjmMid[i]) out.push(sjmRow(label, y, sjmMid[i][0], seat(sjmMid[i][1], sjmMid[i][2])));
          out.push(sjmRow(label, y, sjmRight[i][0], seat(sjmRight[i][1], sjmRight[i][2])));
          return out;
        }),
        /* L열(왼쪽) — 세로 두 줄: 안쪽 1~10 · 바깥쪽 11~15(아래 5줄) */
        sjmRow('L', 9.59, -2.75, seat(1, 10), { dx: 0, dy: 0.98 }),
        sjmRow('L', 14.49, -3.73, seat(11, 15), { dx: 0, dy: 0.98 }),
        /* R열(오른쪽) — 왼쪽 줄 1~10 · 바깥쪽 11~15(아래 5줄) */
        sjmRow('R', 9.59, 35.70, seat(1, 10), { dx: 0, dy: 0.98 }),
        sjmRow('R', 14.49, 36.73, seat(11, 15), { dx: 0, dy: 0.98 }),
      ],
    },
    {
      label: '2층',
      rows: [
        sjmRow('1', 19.24, 6.5, seat(1, 21)),
        sjmRow('2', 20.24, 3.5, seat(1, 25)),
        ...[21.22, 22.24, 23.23, 24.22, 25.24, 26.22, 27.23].map((y, i) => sjmRow(String(i + 3), y, 2.5, seat(1, 29))),
        sjmRow('10', 28.23, 5.5, seat(1, 23)),
        sjmRow('11', 29.22, 12, [...seat(1, 11), ...blank(1), ...seat(12, 12)]),
      ],
    },
  ],
};

/* 세종문화회관 (세종대극장) — 3,022석 (1층 1,030 · 2층 964 · 3층 1,028)
   (catalog/seatmaps/beethoven-grade.jpg(EMK뮤지컬컴퍼니 공식 X · 베토벤 등급별 좌석배치도, 2026-06-16).
    각 층 A~E/F/H 블록은 블록 안에서 앞줄 왼쪽부터 번호가 이어지는 번호제(블록 이름이 'A열'…로 적혀 있다).
    1층 A 1~198(5·6·7·8·9·10·11·12·13×10석) · B 1~219(12석×17줄 · 10석 · 5석) · C 1~192(12석×16줄, 아래 음향부스) ·
      D 1~221(12석×18줄 · 5석) · E 1~200(5·6·7·8·9·10·11·12·13×10석 · 2석).
    2층 A·G 1~88(4·5·4·4·5·5·6·7·8·8·9·9·9·5석) · B·F 1~144(8석×18줄) · C·E 1~154(13석×2줄 · 8석×16줄) ·
      D 1~192(10석×5줄 · 51~53|54~63|64~66 · 67~86 · 87~104·105~122·123~140·141~158 각 9|9 · 159~178 · 179~186 · 187~192).
    3층 A·H 1~119(7·7·8·8·9·9·10·3·3·3·10·10·10·10·4·4·4석) · B·G 1~136(8석×17줄) ·
      C·F 1~96(8석×7줄 · 2석×3줄 · 7석×4줄 · 2석×3줄) · D·E 1~163(9석×7줄 · 10석×7줄 · 10석×3줄).
    계단(빈 줄)은 넣지 않았다. 합계 3,022석.
   v3 · 35차 — 공식 도면 1:1 격자(grid) 재배치(이전: 블록별 행을 전부 이어붙여 세로 1열 6,300px 적층
    → 공식: 1층 A~E 5블록 · 2층 A~G 7블록 · 3층 A~H 8블록이 층마다 가로 병렬, 층은 위→아래로 1층·2층·3층):
     · 좌표 단위 1칸 = 공식 도면 13px · 한 줄 간격 13px(1층 13.15px ≈ 1.01칸) · 좌석 칸 0.92×0.84칸
     · 블록마다 [블록 이름, 첫 칸 중심 px, '행별 좌석 칸 범위' 19/21/19행] — 범위 문자열은 블록 안 상대 열 번호다
       ('0-11' = 0~11열 연속, '0 2 4 6 8' = 0·2·4·6·8열, '' = 계단·빈 줄).
       sjBlock() 이 번호를 1번부터 앞줄 왼쪽→오른쪽으로 이어 붙이고(기존 번호 그대로), 칸 사이 빈 열은 blank() 로 채운다.
     · 2층 D 블록은 좌·우 조각이 계단을 사이에 두고 떨어져 있다(51~53·64~66 · 67~71·82~86 · 9|9 두 조각 ·
       179·180 / 181·182 처럼 좌우가 떨어진 줄도 공식 도면 그대로 같은 규칙으로 담았다).
     · 층 이름은 왼쪽에 '2층'·'3층' 표시(1층은 층 배지), 블록 이름 'A열'…은 각 블록 위(공식 도면과 같은 자리).
   좌석 키는 34차와 100% 동일 (1F·2F·3F × A~H × 번호). */
const SJ_PH = 13;      /* 공식 도면 1칸 = 13px */
const SJ_PX = 27;      /* px → 칸 기준점(도면 왼쪽 끝) */
const sjX = (px) => +((px - SJ_PX) / SJ_PH).toFixed(2);
const sjY = (px) => +((px - 285) / SJ_PH).toFixed(2);
const SJ_1F = [
  ['A', 115.5, '8-12|7-12|6-12|5-12|4-12|3-12|2-12|1-12|0-12|0-12|0-12|0-12|0-12|0-12|0-12|0-12|0-12|0-12|'],
  ['B', 300.0, '0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0 2 4-11|4 6 8 10-11'],
  ['C', 472.5, '0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|||'],
  ['D', 645.0, '0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0-11|0 2 4 6 8'],
  ['E', 817.0, '0-4|0-5|0-6|0-7|0-8|0-9|0-10|0-11|0-12|0-12|0-12|0-12|0-12|0-12|0-12|0-12|0-12|0-12|0 2'],
];
const SJ_2F = [
  ['A', 35.0, '6-9|5-9||6-9|6-9|5-9|5-9|4-9|||||||3-9|2-9|2-9|1-9|1-9|1-9|0 2 4 6 8'],
  ['B', 180.0, '0-7|0-7||0-7|0-7|0-7|0-7|0-7||0-7|0-7|0-7|0-7|0-7|0-7|0-7|0-7|0-7|0-7|0-7|'],
  ['C', 300.0, '0-12|0-12||0-7|0-7|0-7|0-7|0-7||0-7|0-7|0-7|0-7|0-7|0-7|0-7|0-7|0-7|0-7|0-7|'],
  ['D', 420.0, '5-14|5-14||5-14|5-14|5-14|0-2 5-14 17-19|0-19||0-8 11-19|0-8 11-19|0-8 11-19|0-8 11-19|0-19|0-1 18-19|0-1 18-19|0 19|0 19|0 19||'],
  ['E', 632.0, '0-12|0-12||5-12|5-12|5-12|5-12|5-12||5-12|5-12|5-12|5-12|5-12|5-12|5-12|5-12|5-12|5-12|5-12|'],
  ['F', 816.5, '0-7|0-7||0-7|0-7|0-7|0-7|0-7||0-7|0-7|0-7|0-7|0-7|0-7|0-7|0-7|0-7|0-7|0-7|'],
  ['G', 936.5, '0-3|0-4||0-3|0-3|0-4|0-4|0-5|||||||0-6|0-7|0-7|0-8|0-8|0-8|0 2 4 6 8'],
];
const SJ_3F = [
  ['A', 39.5, '3-9|3-9|2-9|2-9|1-9|1-9|0-9||7-9|7-9|7-9|0-9|0-9|0-9|0-9||6-9|6-9|6-9'],
  ['B', 185.5, '0-7|0-7|0-7|0-7|0-7|0-7|0-7||0-7|0-7|0-7|0-7|0-7|0-7|0-7||0-7|0-7|0-7'],
  ['C', 305.5, '0-7|0-7|0-7|0-7|0-7|0-7|0-7||0-1|0-1|0-1|0-6|0-6|0-6|0-6||0-1|0-1|0-1'],
  ['D', 412.5, '1-9|1-9|1-9|1-9|1-9|1-9|1-9||0-9|0-9|0-9|0-9|0-9|0-9|0-9||0-9|0-9|0-9'],
  ['E', 559.0, '0-8|0-8|0-8|0-8|0-8|0-8|0-8||0-9|0-9|0-9|0-9|0-9|0-9|0-9||0-9|0-9|0-9'],
  ['F', 692.0, '0-7|0-7|0-7|0-7|0-7|0-7|0-7||6-7|6-7|6-7|1-7|1-7|1-7|1-7||6-7|6-7|6-7'],
  ['G', 812.0, '0-7|0-7|0-7|0-7|0-7|0-7|0-7||0-7|0-7|0-7|0-7|0-7|0-7|0-7||0-7|0-7|0-7'],
  ['H', 932.0, '0-6|0-6|0-7|0-7|0-8|0-8|0-9||0-2|0-2|0-2|0-9|0-9|0-9|0-9||0-3|0-3|0-3'],
];
/* 블록 하나를 행(row) 목록으로 편다 — 줄 번호(slot) 0부터 13px 간격, 번호는 1번부터 앞줄 왼쪽→오른쪽으로 이어진다.
   이름은 블록 머리(구역 이름 'A열'…)로만 보이고 줄마다 반복하지 않는다(labelText ''). */
const sjBlock = (label, anchorPx, spec, yBase, pitch) => {
  let n = 1;
  const out = [];
  spec.split('|').forEach((line, slot) => {
    if (!line) return;
    const cells = [];
    let cur = 0;
    for (const part of line.split(' ')) {
      const m = part.match(/^(\d+)-(\d+)$/);
      const from = m ? Number(m[1]) : Number(part);
      const to = m ? Number(m[2]) : from;
      if (from > cur) cells.push(...blank(from - cur));
      for (let c = from; c <= to; c += 1) { cells.push({ num: n }); n += 1; }
      cur = to + 1;
    }
    out.push({ label, labelText: '', x: sjX(anchorPx), y: +(yBase + slot * pitch).toFixed(2), dx: 1, dy: 0, cells });
  });
  return out;
};
const sejongBig = {
  id: 'sejong_big',
  name: '세종문화회관 (세종대극장)',
  aliases: ['세종문화회관 (세종대극장)', '세종문화회관 세종대극장', '세종대극장', '세종문화회관 대극장'],
  match: /세종\s*대\s*극장/i,
  matchRule: { include: ['세종문화회관'], includeAny: ['대극장'] },
  zoneNames: false,
  keyFmt: '{floor}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', '3층': '3F', 1: '1F', 2: '2F', 3: '3F' },
  grid: {
    seat: { w: 0.92, h: 0.84 },
    rowPitch: 1.01,
    fit: { seat: 0.92, px: 11.5 },
    stage: { shape: 'rect', x: sjX(278), y: sjY(190), w: +((812 - 278) / SJ_PH).toFixed(2), h: +((237 - 190) / SJ_PH).toFixed(2) },
    zones: [
      { text: 'A열', x: sjX(193.5), y: sjY(262) }, { text: 'B열', x: sjX(372), y: sjY(262) },
      { text: 'C열', x: sjX(544.5), y: sjY(262) }, { text: 'D열', x: sjX(717), y: sjY(262) },
      { text: 'E열', x: sjX(896), y: sjY(262) },
      { text: '2층', x: sjX(44.5), y: sjY(570) },
      { text: 'A열', x: sjX(91.5), y: sjY(570) }, { text: 'B열', x: sjX(231), y: sjY(570) },
      { text: 'C열', x: sjX(345.5), y: sjY(570) }, { text: 'D열', x: sjX(544.5), y: sjY(570) },
      { text: 'E열', x: sjX(742.5), y: sjY(570) }, { text: 'F열', x: sjX(862.5), y: sjY(570) },
      { text: 'G열', x: sjX(995.5), y: sjY(570) },
      { text: '3층', x: sjX(44.5), y: sjY(893) },
      { text: 'A열', x: sjX(91.5), y: sjY(893) }, { text: 'B열', x: sjX(238), y: sjY(893) },
      { text: 'C열', x: sjX(357.5), y: sjY(893) }, { text: 'D열', x: sjX(478), y: sjY(893) },
      { text: 'E열', x: sjX(611), y: sjY(893) }, { text: 'F열', x: sjX(743.5), y: sjY(893) },
      { text: 'G열', x: sjX(862.5), y: sjY(893) }, { text: 'H열', x: sjX(983), y: sjY(893) },
    ],
    anchor: { x: 39.85, y: 9 },
  },
  floors: [
    { label: '1층', rows: SJ_1F.flatMap(([label, anchor, spec]) => sjBlock(label, anchor, spec, 0, 1.0115)) },
    { label: '2층', rows: SJ_2F.flatMap(([label, anchor, spec]) => sjBlock(label, anchor, spec, 23.58, 1)) },
    { label: '3층', rows: SJ_3F.flatMap(([label, anchor, spec]) => sjBlock(label, anchor, spec, 48.73, 1)) },
  ],
};

/* 스타스테이지 — 204석 (A~F열 139 · G~L열 65)
   (catalog/seatmaps/hunkyshow-seatmap.jpg(NOL 상품 상세 · 헝키쇼 공식 좌석배치도).
    A~F열은 좌·가운데·우 세 블록, 번호가 한 줄 안에서 이어짐 —
    A 1~3|4~17|18~20 · B·C 1~6|7~19|20~24 · D 1~6|7~19|20~25 · E 1~7|8~20|21~26 · F 1~4|5~17|18~20.
    G~L열은 가운데 한 블록 — G 1~12 · H 1~11 · I 1~10 · J 1~11 · K 1~10 · L 1~11) */
const starStage = {
  id: 'star_stage',
  name: '스타스테이지',
  aliases: ['스타스테이지', '스타 스테이지'],
  match: /스타\s*스테이지/i,
  matchRule: { includeAny: ['스타스테이지'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      segRow('A', [[1, 3], [4, 17], [18, 20]]),
      segRow('B', [[1, 6], [7, 19], [20, 24]]),
      segRow('C', [[1, 6], [7, 19], [20, 24]]),
      segRow('D', [[1, 6], [7, 19], [20, 25]]),
      segRow('E', [[1, 7], [8, 20], [21, 26]]),
      segRow('F', [[1, 4], [5, 17], [18, 20]]),
      { label: 'G', cells: seat(1, 12) },
      { label: 'H', cells: seat(1, 11) },
      { label: 'I', cells: seat(1, 10) },
      { label: 'J', cells: seat(1, 11) },
      { label: 'K', cells: seat(1, 10) },
      { label: 'L', cells: seat(1, 11) },
    ],
  }],
};

/* 스튜디오 블루 — 150석 (가열 82 · 나열 68)
   (catalog/seatmaps/journeysend-grade.jpg(림 컴퍼니 공식 X · 저니스 엔드 SEAT PLAN, 2025-12-09).
    가열·나열 두 블록, 1~11열. 1열은 S01~S07(가열)·S08~S14(나열) → 번호 1~7·8~14로 담았다.
    2~11열은 블록마다 열의 십의 자리로 번호가 시작한다(2열 1~7 · 3열 11~17 … 11열 91~97) —
    한 블록 안에서 번호가 겹치지 않아 열 이름은 두고 번호만 도면 그대로 옮겼다.
    10·11열 나열은 81~85·91~95(5석). 보류석(노랑)·시야제한석(분홍)도 번호가 있어 포함) */
const studioBlueRows = Array.from({ length: 11 }, (_, i) => {
  const r = i + 1;
  if (r === 1) return { label: '1', cells: [...seat(1, 7, '가'), ...aisle(), ...seat(8, 14, '나')] };
  const start = (r - 2) * 10 + 1;
  const naEnd = r >= 10 ? start + 4 : start + 6;
  return {
    label: String(r),
    cells: [...seat(start, start + 6, '가'), ...aisle(), ...seat(start, naEnd, '나')],
  };
});
const studioBlue = {
  id: 'studio_blue',
  name: '스튜디오 블루',
  aliases: ['스튜디오 블루', '스튜디오블루'],
  match: /스튜디오\s*블루/i,
  matchRule: { includeAny: ['스튜디오블루'] },
  zoneNames: true,
  keyFmt: '{zone}-{row}-{num}',
  floors: [{ label: '1층', rows: studioBlueRows }],
};

/* 예스24아트원(구.대학로아트원씨어터) (3관) — 165석 (A~H열 · I~J열)
   (catalog/seatmaps/openthedoor-vendor-grade.jpg(X @kwaksunyoung511 · 오픈 더 도어 예매처별 좌석배치도, 2026-10-19).
    A~J열 10줄 — 번호가 오른쪽부터 왼쪽으로 커진다: A 18~1 · B 17~1 · C 18~1 · D 17~1 · E 18~1 ·
    F 17~1 · G 18~1 · H 17~1 · I 13~1(왼쪽 14~18 자리는 CONTROL BOOTH) · J 12~1(왼쪽 13~18 CONTROL BOOTH).
    판매보류석(진한 색)도 번호가 있어 포함) */
const yes24Artwon3 = {
  id: 'yes24_artwon3',
  name: '예스24아트원(구.대학로아트원씨어터) (3관)',
  aliases: ['예스24아트원(구.대학로아트원씨어터) (3관)', '예스24아트원 (3관)', '예스24아트원 3관', '대학로아트원씨어터 3관', '대학로아트원 (3관)'],
  match: /아트원.*3\s*관/i,
  matchRule: { include: ['아트원'], includeAny: ['3관'], exclude: ['1관', '2관', '스테이지'], hall: '3관' },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: [
      { label: 'A', cells: seat(18, 1) },
      { label: 'B', cells: seat(17, 1) },
      { label: 'C', cells: seat(18, 1) },
      { label: 'D', cells: seat(17, 1) },
      { label: 'E', cells: seat(18, 1) },
      { label: 'F', cells: seat(17, 1) },
      { label: 'G', cells: seat(18, 1) },
      { label: 'H', cells: seat(17, 1) },
      { label: 'I', cells: seat(13, 1) },
      { label: 'J', cells: seat(12, 1) },
    ],
  }],
};

/* 코엑스아티움(Coex Artium) — 1,006석 (1층 760 · 2층 246)
   (catalog/seatmaps/rent-vendor.jpg(신시컴퍼니 공식 X · 렌트 예매처별 좌석배치도, 2025-09-17).
    1층 OP구역 1열 1~28 · 2열 1~29(OP 57) / A구역 1~21열 1~8(7·8·16·17열은 2~8) + 22열 D1~D4(번호 1~4로 담음) /
      B구역 1~23열 — 1~10열 16·15 교대 · 11~21열 1~16 · 22·23열 1~17 / C구역 1~21열 1~8(7·8열은 1~7) + 22열 D5~D8(번호 5~8로 담음).
    2층 A구역 1~6열 1~8 · 7열 1~5 + D9(번호 9) · 8열 1~4 /
      B구역 1·2열 1~16 · 3~6열 1~17 · 7열 1~14 · 8열 1~16 /
      C구역 1~6열 1~8 · 7열 D10(번호 10) + 1~5 · 8열 1~4.
    휠체어석 D1~D10은 글자 번호라 숫자만 남겨 행 번호로 찾히게 했다(D1→1 … D10→10). 판매보류석(회색)도 번호가 있어 포함) */
const coexA = (r) => {
  if (r <= 21) return [7, 8, 16, 17].includes(r) ? [...blank(1), ...seat(2, 8, 'A')] : seat(1, 8, 'A');
  if (r === 22) return [...blank(4), ...seat(1, 4, 'A')];
  return blank(8);
};
const coexBCnt = [16, 15, 16, 15, 16, 15, 16, 15, 16, 15, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16, 17, 17];
const coexC = (r) => {
  if (r <= 21) return [7, 8].includes(r) ? seat(1, 7, 'C') : seat(1, 8, 'C');
  if (r === 22) return [...seat(5, 8, 'C'), ...blank(4)];
  return blank(8);
};
const coexArtium1FRows = [
  { label: '1', cells: seat(1, 28, 'OP') },
  { label: '2', cells: seat(1, 29, 'OP') },
  ...Array.from({ length: 23 }, (_, i) => {
    const r = i + 1;
    return { label: String(r), cells: [...coexA(r), ...aisle(), ...seat(1, coexBCnt[r - 1], 'B'), ...aisle(), ...coexC(r)] };
  }),
];
const coexArtium2FRows = Array.from({ length: 8 }, (_, i) => {
  const r = i + 1;
  const bCnt = [16, 16, 17, 17, 17, 17, 14, 16][i];
  let a;
  let c;
  if (r <= 6) {
    a = seat(1, 8, 'A');
    c = seat(1, 8, 'C');
  } else if (r === 7) {
    a = [...blank(1), ...seat(1, 5, 'A'), ...blank(2), ...seat(9, 9, 'A')];
    c = [...seat(10, 10, 'C'), ...blank(1), ...seat(1, 5, 'C'), ...blank(1)];
  } else {
    a = [...blank(2), ...seat(1, 4, 'A'), ...blank(2)];
    c = [...blank(2), ...seat(1, 4, 'C'), ...blank(2)];
  }
  return { label: String(r), cells: [...a, ...aisle(), ...seat(1, bCnt, 'B'), ...aisle(), ...c] };
});
const coexArtium = {
  id: 'coex_artium',
  name: '코엑스아티움(Coex Artium) (코엑스아티움(Coex Artium))',
  aliases: ['코엑스아티움(Coex Artium) (코엑스아티움(Coex Artium))', '코엑스아티움(Coex Artium)', '코엑스아티움', 'Coex Artium'],
  match: /코엑스\s*아티움/i,
  matchRule: { includeAny: ['코엑스아티움'] },
  zoneNames: true,
  keyFmt: '{floor}-{zone}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  floors: [
    { label: '1층', rows: coexArtium1FRows },
    { label: '2층', rows: coexArtium2FRows },
  ],
};

/* 큐씨어터(구. 수상한흥신소전용관) — 221석 (1층 173 · 2층 48)
   (catalog/seatmaps/seolganghwa-seatmap.jpg(티켓링크 공지 · 음악극 설강화 좌석배치도).
    1층 A~K열 — 번호가 오른쪽부터 왼쪽으로 커진다:
    A 18~13|12~1 · B 19~14|13~1 · C 18~13|12~1 · D 20~15|14~3 + 무대 옆 2~1 · E·F 21~16|15~4 + 3~1 ·
    G 14~4 + 3~1 · H 12~3 + 2~1 · I·J 12~9 · (8 없음) · 7~3(I는 + 2~1) · K 14~5.
    2층 A열 1~10 · B열 10~1 · 20~11 · C열 1~9 | 11~19(10 없음, 두 줄). 판매보류석(회색)도 번호가 있어 포함)
   v3 · 35차 — 공식 도면 1:1 격자(grid) 재배치(1층 A~K열은 그대로 두고, 2층을 공식 도면대로):
     · 1층 — 기존 줄·칸 그대로, 줄마다 가장 넓은 줄(23칸) 기준으로 가운데 정렬(x = (23 − 줄 폭)/2)만 맞췄다
     · 2층 — 공식: A열 왼쪽 세로 10줄(1~10) · C열 오른쪽 세로 두 줄(1~9 | 11~19) · B열 가운데 아래 가로 2줄
       (윗줄 10~1 · 아랫줄 20~11) — 1층 K열 아래 1.5칸 여백을 두고 놓았다(2층 1행 y 12.5 · 한 줄 간격 0.99칸)
     · 1칸 = 공식 도면 27px(1층 칸 간격 — 2층 칸도 27px) · 좌석 칸 0.9×0.85칸
     · 2층 줄 이름은 숨기고(같은 'C' 줄이 두 개라) 구역 이름만 A열·B열·C열 로 표시. */
const QT_P = 0.99;    /* 한 줄 간격 — 공식 도면 세로 26.8px / 가로 27px */
const qTheater = {
  id: 'q_theater',
  name: '큐씨어터(구. 수상한흥신소전용관) (큐씨어터(구. 수상한흥신소전용관))',
  aliases: ['큐씨어터(구. 수상한흥신소전용관) (큐씨어터(구. 수상한흥신소전용관))', '큐씨어터(구. 수상한흥신소전용관)', '큐씨어터', '수상한흥신소전용관'],
  match: /큐\s*씨어터/i,
  matchRule: { includeAny: ['큐씨어터'] },
  zoneNames: false,
  keyFmt: '{floor}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  grid: {
    seat: { w: 0.9, h: 0.85 },
    rowPitch: QT_P,
    fit: { seat: 0.9, px: 13 },
    stage: { shape: 'rect', x: 0.55, y: -3.65, w: 21.9, h: 1.48 },
    zones: [
      { text: '2층', x: 11.5, y: 11.5 },
      { text: 'A열', x: -1.8, y: 17.0 },
      { text: 'B열', x: 11.2, y: 20.8 },
      { text: 'C열', x: 25.3, y: 16.4 },
    ],
    anchor: { x: 11.5, y: 5 },
  },
  floors: [
    {
      label: '1층',
      rows: (() => {
        const rows = [
          segRow('A', [[18, 13], [12, 1]]),
          segRow('B', [[19, 14], [13, 1]]),
          segRow('C', [[18, 13], [12, 1]]),
          segRow('D', [[20, 15], [14, 3], [2, 1]]),
          segRow('E', [[21, 16], [15, 4], [3, 1]]),
          segRow('F', [[21, 16], [15, 4], [3, 1]]),
          segRow('G', [[14, 4], [3, 1]]),
          segRow('H', [[12, 3], [2, 1]]),
          { label: 'I', cells: [...seat(12, 9), ...blank(1), ...seat(7, 3), ...aisle(), ...seat(2, 1)] },
          { label: 'J', cells: [...seat(12, 9), ...blank(1), ...seat(7, 3)] },
          { label: 'K', cells: seat(14, 5) },
        ];
        const widthOf = (row) => row.cells.reduce((s, c) => s + (c.gap != null ? c.gap : 1), 0);
        const maxW = Math.max(...rows.map(widthOf));
        return rows.map((row, i) => ({ label: row.label, x: +((maxW - widthOf(row)) / 2).toFixed(2), y: i, dx: 1, dy: 0, cells: row.cells }));
      })(),
    },
    {
      label: '2층',
      rows: [
        /* A열 — 왼쪽 세로 10줄(1~10) */
        { label: 'A', labelText: '', x: 0, y: 12.5, dx: 0, dy: QT_P, cells: seat(1, 10) },
        /* C열 — 오른쪽 세로 두 줄: 1~9 | 11~19 */
        { label: 'C', labelText: '', x: 22.52, y: 12.5, dx: 0, dy: QT_P, cells: seat(1, 9) },
        { label: 'C', labelText: '', x: 23.52, y: 12.5, dx: 0, dy: QT_P, cells: seat(11, 19) },
        /* B열 — 가운데 아래 가로 2줄: 10~1 · 20~11 */
        { label: 'B', labelText: '', x: 6.7, y: 21.94, dx: 1, dy: 0, cells: seat(10, 1) },
        { label: 'B', labelText: '', x: 6.7, y: 22.93, dx: 1, dy: 0, cells: seat(20, 11) },
      ],
    },
  ],
};

/* 한국콘텐츠진흥원 CKL스테이지 — 190석 (1~10열 각 19석)
   (catalog/seatmaps/dongbaekdang-seatmap.jpg(NOL티켓 상품 상세 · 동백당; 빵집의 사람들 SEATING PLAN).
    1~10열 번호제 — 왼쪽 1~5 | 가운데 6~14 | 오른쪽 15~19 세 블록, 번호가 한 줄 안에서 이어진다.
    1열 2~5·15~18번은 도면 머리말에 휠체어 1~4로 노란 줄이 그어져 있다(번호 그대로 포함)) */
const cklStage = {
  id: 'ckl_stage',
  name: '한국콘텐츠진흥원 CKL스테이지',
  aliases: ['한국콘텐츠진흥원 CKL스테이지', '한국콘텐츠진흥원CKL스테이지', 'CKL스테이지', 'CKL Stage'],
  match: /CKL\s*스테이지/i,
  matchRule: { includeAny: ['CKL스테이지'] },
  zoneNames: false,
  keyFmt: '{row}-{num}',
  floors: [{
    label: '1층',
    rows: Array.from({ length: 10 }, (_, i) => ({
      label: String(i + 1),
      cells: [...seat(1, 5), ...aisle(), ...seat(6, 14), ...aisle(), ...seat(15, 19)],
    })),
  }],
};

/* 한예극장 — 146석 (1층 특C~E열 36 · A~G열 70 · 2층 H~J열 30 · K열 10)
   (catalog/seatmaps/eolim-grade.jpg(아트인셉션 공식 X · 어림없는 청춘 좌석배치도 변경 안내, 2026-11-05).
    1층 특C~E열 1~6|7~12(12석 — 1·12는 미판매) · A~G열 1~10(R석).
    2층 H~J열 1~5|6~10(S석) · K열 1~10(미판매). 미판매석(진한 색)도 번호가 있어 포함) */
const hanyeTheater = {
  id: 'hanye_theater',
  name: '한예극장',
  aliases: ['한예극장'],
  match: /한예극장/i,
  matchRule: { includeAny: ['한예극장'] },
  zoneNames: false,
  keyFmt: '{floor}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  floors: [
    {
      label: '1층',
      rows: [
        ...['특C', '특D', '특E'].map((l) => ({ label: l, cells: [...seat(1, 6), ...aisle(), ...seat(7, 12)] })),
        ...['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((l) => ({ label: l, cells: seat(1, 10) })),
      ],
    },
    {
      label: '2층',
      rows: [
        ...['H', 'I', 'J'].map((l) => ({ label: l, cells: [...seat(1, 5), ...aisle(), ...seat(6, 10)] })),
        { label: 'K', cells: seat(1, 10) },
      ],
    },
  ],
};


/* ── v3 · 29차 — 좌석표 모달 미연결 9개 극장 좌표화 ─────────────────────
   catalog/seatmaps/ 의 공식 좌석배치도 이미지를 직접 판독해 옮긴 배치도.
   임의로 좌석을 만들지 않고 도면에 보이는 구역·열·번호만 담는다.
   (기존 대학로 TOM 1·2관은 별칭·matchRule 보강으로 티오엠씨어터 1·2관을 연결) */

/* 국립극장 (하늘극장) — 620석 (A~G구역 7개 블록 · 9~10열 · 가운데 무대를 반원으로 감싼 구조)
   (catalog/seatmaps/moonlight-seatmap.jpg — 국립극장 공식 홈페이지 하늘극장 좌석배치도(좌석 621석 + 휠체어 6석 = 627석),
    gasina-vendor.jpg(오지게 재밌는 가시나들 예매처별), learfather-seatmap.jpg(리어왕외전), madang-seatmap.jpg(마당놀이) 대조.
    구역별 열 수: A·B·C·G 10열 · D·E·F 9열. 각 열 1번부터 시작한다.
    구역별 좌석 수 — A 104 · B 94 · C 86 · D 57 · E 94 · F 81 · G 104 = 620
    (공식 621석과 1석 차 — 리어왕외전 도면의 F구역 82석 표기와 도면 판독 차이).
    휠체어석 6자리는 번호가 없어 넣지 않았다. 마당놀이의 H구역은 이 공연 전용 가변석이라 넣지 않았다.
    공식 도면은 무대가 아래에 있으나 화면 공통 규격(STAGE 위)에 맞춰 위아래로 뒤집어 담았다) */
const HANEUL_ROWS = {
  A: [6, 7, 8, 9, 10, 11, 12, 13, 14, 14],
  B: [5, 6, 7, 8, 9, 10, 11, 12, 13, 13],
  C: [4, 5, 6, 7, 8, 9, 10, 11, 13, 13],
  D: [4, 4, 5, 6, 6, 7, 8, 8, 9],
  E: [6, 7, 8, 9, 11, 12, 13, 14, 14],
  F: [5, 6, 7, 8, 9, 10, 11, 12, 13],
  G: [6, 7, 8, 9, 10, 11, 12, 13, 14, 14],
};
const haneul = {
  id: 'haneul',
  name: '국립극장 (하늘극장)',
  aliases: ['국립극장 (하늘극장)', '국립극장 하늘극장', '하늘극장'],
  match: /하늘\s*극장/i,
  matchRule: { include: ['국립극장'], includeAny: ['하늘극장'] },
  zoneNames: true,
  keyFmt: '{zone}-{row}-{num}',
  curve: {
    zones: { A: 180, B: 151.9, C: 125.6, D: 99.2, E: 79.7, F: 51.6, G: 25.3 },
    zoneEnds: { A: 155.9, B: 129.6, C: 103.2, D: 83.7, E: 55.6, F: 29.3, G: 1.2 },
    innerRadius: 0.45,
    rowGap: 0.061,
    stageAt: 'top',
  },
  floors: [{
    label: '1층',
    rows: Object.entries(HANEUL_ROWS).flatMap(([zone, counts]) => counts.map((n, i) => ({
      label: String(i + 1),
      cells: seat(1, n, zone),
    }))),
  }],
};

/* 한전아트센터 — 986석 (1층 667 · 2층 319)
   (catalog/seatmaps/rnj-grade.jpg · rnj-vendor.jpg — 뮤지컬 로미오와 줄리엣 공식 X 1st TICKET OPEN, 2026-10-27.
    1층 A~L열 5블록(좌·좌중·중앙·우중·우) — A·B 1~31 · C 1~33 · D 1~35 · E~H 1~36 · I·J 1~38 · K 1~39 · L 1~40.
    1층 M~R열(뒤쪽 아래 블록) — M·N 1~44 · O 1~38 · P·Q 1~36 · R 1~12·23~34(가운데 SOUND BOOTH).
    1층 좌우 박스 J·K 각 1~8.
    2층 A 1~15·24~38 · B·C 1~40 · D 1~40 · E 1~38 · F 1~36 · G 1~34 · H 1~32 · I 1~15·20~33.
    사석(회색)도 번호가 있는 자리라 포함했다)
   v3 · 48차 — 공식 도면 1:1 격자(grid) 재배치(이전: 5블록을 블록 너비 안 가운데 정렬로 이어 붙임):
     · 1칸 = 공식 도면 15.85px · A~L 줄 간격 15.8px(≈1칸) · M~R 17.1px(≈1.08칸) · 2층 16.5~21px · 좌석 칸 0.86×0.86칸
     · 블록마다 시작 칸이 다르다 — 1층 A·B: 2~6 / 11~17 / 21~27 / 30~36 / 41~45칸(5·7·7·7·5석)
       C: 1~6 / 11~17 / 21~27 / 30~36 / 41~46칸 …
       L: 0~6 / 9~17 / 19~27 / 30~38 / 41~46칸 ※ 공식 도면 L 오른쪽 블록은 35~41(7석)이지만
          기존 좌석 키(35~40 6석)를 지키려고 35~40만 41~46칸에 두었다
     · 1층 M~R(뒤 블록) — M·N 0~6 / 8~17 / 19~28 / 30~39 / 41~47칸 · O 3~6 / 8~17 / 19~28 / 30~39 / 41~44칸 ·
       P·Q 4~6 / 8~17 / 19~28 / 30~39 / 41~43칸 · R 5~6 / 8~17 / (가운데 빈 칸) / 30~39 / 41~42칸
     · J·K 박스 = 1층 왼쪽 끝(0칸)·오른쪽 끝(47칸)의 세로 8칸(1·2 + 3·4·5 + 6·7·8 묶음)
     · 2층 A 4~12 / 14~19 / 29~34 / 36~44칸 · B·C 3~12 / 14~23 / 25~34 / 36~45칸 ·
       D 2~6 / 8~15 / 17~23 / 25~31 / 33~40 / 42~46칸 (E~H는 한 칸씩 줄며 6블록) ·
       I 6~15 / 18~22 / 26~29 / 33~42칸
   좌석 키는 47차와 100% 동일 (1F-A-1… · 1F-J박스-1…8 · 2F-I-33 등). */
const kepcoRowBlocks = (label, y, blocks) => blocks.map((blk, i) => (blk ? {
  label, labelText: i === 0 ? '' : label, x: blk[0], y, dx: 1, dy: 0, cells: seat(blk[1], blk[2]),
} : null)).filter(Boolean);
const KEPCO_1F_G = [
  ['A', 0, [[2, 1, 5], [11, 6, 12], [21, 13, 19], [30, 20, 26], [41, 27, 31]]],
  ['B', 1, [[2, 1, 5], [11, 6, 12], [21, 13, 19], [30, 20, 26], [41, 27, 31]]],
  ['C', 2, [[1, 1, 6], [11, 7, 13], [21, 14, 20], [30, 21, 27], [41, 28, 33]]],
  ['D', 3, [[1, 1, 6], [10, 7, 14], [21, 15, 21], [30, 22, 29], [41, 30, 35]]],
  ['E', 4, [[1, 1, 6], [10, 7, 14], [20, 15, 22], [30, 23, 30], [41, 31, 36]]],
  ['F', 5, [[1, 1, 6], [10, 7, 14], [20, 15, 22], [30, 23, 30], [41, 31, 36]]],
  ['G', 6, [[1, 1, 6], [10, 7, 14], [20, 15, 22], [30, 23, 30], [41, 31, 36]]],
  ['H', 7, [[1, 1, 6], [10, 7, 14], [20, 15, 22], [30, 23, 30], [41, 31, 36]]],
  ['I', 8, [[1, 1, 6], [9, 7, 15], [20, 16, 23], [30, 24, 32], [41, 33, 38]]],
  ['J', 9, [[1, 1, 6], [9, 7, 15], [20, 16, 23], [30, 24, 32], [41, 33, 38]]],
  ['K', 10, [[1, 1, 6], [9, 7, 15], [19, 16, 24], [30, 25, 33], [41, 34, 39]]],
  ['L', 11, [[0, 1, 7], [9, 8, 16], [19, 17, 25], [30, 26, 34], [41, 35, 40]]],
];
const KEPCO_1FL_G = [
  ['M', 12.97, [[0, 1, 7], [8, 8, 17], [19, 18, 27], [30, 28, 37], [41, 38, 44]]],
  ['N', 14.04, [[0, 1, 7], [8, 8, 17], [19, 18, 27], [30, 28, 37], [41, 38, 44]]],
  ['O', 15.11, [[3, 1, 4], [8, 5, 14], [19, 15, 24], [30, 25, 34], [41, 35, 38]]],
  ['P', 16.18, [[4, 1, 3], [8, 4, 13], [19, 14, 23], [30, 24, 33], [41, 34, 36]]],
  ['Q', 17.26, [[4, 1, 3], [8, 4, 13], [19, 14, 23], [30, 24, 33], [41, 34, 36]]],
  ['R', 18.33, [[5, 1, 2], [8, 3, 12], null, [30, 23, 32], [41, 33, 34]]],
];
const KEPCO_2F_G = [
  ['A', 29.18, [[4, 1, 9], [14, 10, 15], [29, 24, 29], [36, 30, 38]]],
  ['B', 30.38, [[3, 1, 10], [14, 11, 20], [25, 21, 30], [36, 31, 40]]],
  ['C', 31.55, [[3, 1, 10], [14, 11, 20], [25, 21, 30], [36, 31, 40]]],
  ['D', 33.69, [[2, 1, 5], [8, 6, 13], [17, 14, 20], [25, 21, 27], [33, 28, 35], [42, 36, 40]]],
  ['E', 34.70, [[3, 1, 4], [8, 5, 12], [17, 13, 19], [25, 20, 26], [33, 27, 34], [42, 35, 38]]],
  ['F', 35.71, [[4, 1, 3], [8, 4, 11], [17, 12, 18], [25, 19, 25], [33, 26, 33], [42, 34, 36]]],
  ['G', 36.72, [[5, 1, 2], [8, 3, 10], [17, 11, 17], [25, 18, 24], [33, 25, 32], [42, 33, 34]]],
  ['H', 37.66, [[6, 1, 1], [8, 2, 9], [17, 10, 16], [25, 17, 23], [33, 24, 31], [42, 32, 32]]],
  ['I', 39.87, [[6, 1, 10], [18, 11, 15], [26, 20, 23], [33, 24, 33]]],
];
const kepcoBox = (label, x) => ({
  label, labelText: '', x, y: 18.80, dx: 0, dy: 1.148,
  cells: [...seat(1, 2), ...blank(1), ...seat(3, 5), ...blank(1), ...seat(6, 8)],
});
const kepco = {
  id: 'kepco',
  name: '한전아트센터',
  aliases: ['한전아트센터', '한전 아트센터'],
  match: /한전\s*아트센터/i,
  matchRule: { includeAny: ['한전아트센터'] },
  zoneNames: false,
  keyFmt: '{floor}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  grid: {
    seat: { w: 0.86, h: 0.86 },
    rowPitch: 1,
    fit: { seat: 0.86, px: 10.5 },
    stage: { shape: 'rect', x: 10, y: -3.8, w: 28, h: 2.1 },
    zones: [
      { text: '1층', x: 24, y: -0.95 },
      { text: '2층', x: 24, y: 28.2 },
      { text: 'J', x: 0, y: 17.75 },
      { text: 'K', x: 47, y: 17.75 },
    ],
    anchor: { x: 24, y: 5 },
  },
  floors: [
    {
      label: '1층',
      rows: [
        ...KEPCO_1F_G.flatMap(([l, i, blocks]) => kepcoRowBlocks(l, +(i * 0.997).toFixed(2), blocks)),
        ...KEPCO_1FL_G.flatMap(([l, y, blocks]) => kepcoRowBlocks(l, y, blocks)),
        kepcoBox('J박스', 0),
        kepcoBox('K박스', 47),
      ],
    },
    {
      label: '2층',
      rows: KEPCO_2F_G.flatMap(([l, y, blocks]) => kepcoRowBlocks(l, y, blocks)),
    },
  ],
};

/* 연우소극장 — 82석 (A블록 1~5열 · B블록 1~11열, 무대를 ㄱ자로 감싼 구조)
   (catalog/seatmaps/space-seatmap.jpg — 티켓링크 상품 공지 66775 · 뮤지컬 〈우주보다 멀고 빛보다 가까운〉 좌석배치도.
    A블록 — 무대 앞 1~5열: 1~4열은 4석 | 통로 | 4석(8석), 5열은 가운데 자리가 있어 9석.
    B블록 — 무대 왼쪽 옆 1~11열: 열마다 4석(오른쪽이 1번 · 무대 쪽), 가운데 6열은 왼쪽 4번 자리 1석만.
    번호는 A블록이 도면에 없어 왼쪽부터 1~8번(5열 1~9번), B블록 4→1번으로 도면 숫자를 그대로 옮겼다.
    공식 격자(grid) 엔진으로 두 블록을 ㄱ자로 놓았다) */
const yeonwoo = {
  id: 'yeonwoo',
  name: '연우소극장',
  aliases: ['연우소극장', '연우 소극장'],
  match: /연우\s*소극장/i,
  matchRule: { includeAny: ['연우소극장'] },
  zoneNames: true,
  keyFmt: '{zone}-{row}-{num}',
  grid: {
    seat: { w: 0.84, h: 0.84 },
    rowPitch: 1.1,
    fit: { seat: 0.84, px: 16 },
    stage: { shape: 'rect', x: -0.2, y: 6.6, w: 9, h: 11.2 },
    zones: [
      { text: 'A블록', x: 4.5, y: -1.3 },
      { text: 'B블록', x: -4.5, y: 12.6 },
    ],
    anchor: { x: 4.5, y: 9.5 },
  },
  floors: [{
    label: '1층',
    rows: [
      ...Array.from({ length: 5 }, (_, i) => ({
        label: String(i + 1),
        cells: i === 4
          ? seat(1, 9, 'A')
          : [...seat(1, 4, 'A'), ...aisle(), ...seat(5, 8, 'A')],
        x: 0, y: i * 1.1, dx: 1, dy: 0,
      })),
      ...Array.from({ length: 11 }, (_, i) => ({
        label: String(i + 1),
        cells: i === 5 ? [{ num: 4, zone: 'B' }] : seat(4, 1, 'B'),
        x: -6, y: 0.2 + i * 1.1, dx: 1, dy: 0,
      })),
    ],
  }],
};

/* 샤롯데씨어터 — 1,224석 (1층 708 · 2층 516)
   (catalog/seatmaps/dreamroad-grade.jpg — 에이콤 공식 X · 〈몽유도원〉 1차 티켓 오픈 좌석배치도, 2026-02-06.
    도면에 좌석 번호가 없는 격자형이라 칸 수를 직접 세어 담았다(구역별 왼쪽부터 1번).
    1층 A·B·C구역 1~20열 — A·C 4·5·6·7·8·8·9·10·10·11·12·12·13·14×7 = 199석(1열 없음) ·
    B 15석(홀수 열)·16석(짝수 열) 20열 = 310석.
    2층 A·B·C구역 1~12열 — A·C 13석(1·2열)·14석(3~12열) = 166석 · B 16/15석 교대 11열 + 12열 13석(2 | 9 | 2) = 184석.
    2층 8~12열은 도면에 추후 오픈석으로 표시된 노란 줄이다) */
const CHARLOTTE_1F_A = [0, 4, 5, 6, 7, 8, 8, 9, 10, 10, 11, 12, 12, 13, 14, 14, 14, 14, 14, 14];
const CHARLOTTE_2F_A = [13, 13, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14];
const CHARLOTTE_2F_B = [16, 15, 16, 15, 16, 15, 16, 15, 16, 15, 16, 13];
const charlotteSeats = (n, zone) => (n > 0 ? seat(1, n, zone) : []);
const charlotteRow = (label, aCnt, bCells, cCnt, aWidth, cWidth) => ({
  label,
  cells: [
    ...blank(aWidth - aCnt), ...charlotteSeats(aCnt, 'A'), ...aisle(),
    ...bCells,
    ...aisle(), ...charlotteSeats(cCnt, 'C'), ...blank(cWidth - cCnt),
  ],
});
const charlotte = {
  id: 'charlotte',
  name: '샤롯데씨어터',
  aliases: ['샤롯데씨어터', '샤롯데 씨어터', '롯데시네마 샤롯데씨어터'],
  match: /샤롯데\s*씨어터/i,
  matchRule: { includeAny: ['샤롯데씨어터'] },
  zoneNames: true,
  keyFmt: '{floor}-{zone}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  floors: [
    {
      label: '1층',
      rows: CHARLOTTE_1F_A.map((aCnt, i) => {
        const r = i + 1;
        const bCnt = r % 2 === 1 ? 15 : 16;
        return charlotteRow(String(r), aCnt, charlotteSeats(bCnt, 'B'), aCnt, 14, 14);
      }),
    },
    {
      label: '2층',
      rows: CHARLOTTE_2F_A.map((aCnt, i) => {
        const r = i + 1;
        const bCnt = CHARLOTTE_2F_B[i];
        const bCells = r === 12
          ? [...seat(1, 2, 'B'), ...blank(1), ...seat(3, 11, 'B'), ...blank(1), ...seat(12, 13, 'B')]
          : charlotteSeats(bCnt, 'B');
        return charlotteRow(String(r), aCnt, bCells, aCnt, 14, 14);
      }),
    },
  ],
};


/* 롯데콘서트홀 — 2,036석 (1층 1,538 · 2층 498, 휠체어 22석 포함 · 빈야드 구조)
   (catalog/seatmaps/lalala-grade.webp — NOL 티켓 26015877 〈라라라 송년음악회〉 등급별 좌석배치도.
    공식 도면은 등급 색과 구역 블록만 있고 좌석 번호가 없어, 구역별 좌석 수를 공식 안내(총 2,036석 =
    휠체어 22석 포함 · 1층 1,538석 · 2층 498석)와 예매 화면 구역 집계에 맞춰 담았다:
    1층 A 137 · B 122 · C 371 · D 122 · E 137 · L 90 · R 90 · LP 151 · RP 151 · P 167
    2층 A 47 · B 60 · C 162 · D 60 · E 47 · L 61 · R 61.
    열별 좌석 수는 공개되지 않아 구역마다 5~23열로 고르게 나눴고, 좌석 번호는 왼쪽부터 1번으로 매겼다.
    무대를 가운데 두고 1층 A~E는 무대 앞 · L·R는 양옆 · LP·RP·P는 무대 뒤, 2층 A~E는 1층 뒤쪽 · L·R는 바깥쪽이다.
    공식 격자(grid) 엔진으로 배치했다) */
const lotteBlockRows = (zone, count, rows, cx, y0, pitch = 0.86) => {
  const base = Math.floor(count / rows);
  const extra = count % rows;
  return Array.from({ length: rows }, (_, i) => {
    const n = base + (i < extra ? 1 : 0);
    return {
      label: String(i + 1),
      cells: seat(1, n, zone),
      x: +(cx - (n - 1) / 2).toFixed(2),
      y: +(y0 + i * pitch).toFixed(2),
      dx: 1, dy: 0,
    };
  });
};
const lotteConcert = {
  id: 'lotte_concert',
  name: '롯데콘서트홀',
  aliases: ['롯데콘서트홀', '롯데 콘서트홀', '롯데콘서트홀 (빈야드)'],
  match: /롯데\s*콘서트홀/i,
  matchRule: { includeAny: ['롯데콘서트홀'] },
  zoneNames: true,
  keyFmt: '{floor}-{zone}-{row}-{num}',
  floorMap: { '1층': '1F', '2층': '2F', 1: '1F', 2: '2F' },
  grid: {
    seat: { w: 0.78, h: 0.6 },
    rowPitch: 0.86,
    fit: { seat: 0.8, px: 11 },
    stage: { shape: 'rect', x: -5, y: -3, w: 10, h: 6 },
    zones: [
      { text: '1F A', x: -24, y: 5.2 }, { text: '1F B', x: -13.5, y: 4.2 }, { text: '1F C', x: 0, y: 2.6 },
      { text: '1F D', x: 13.5, y: 4.2 }, { text: '1F E', x: 24, y: 5.2 },
      { text: '1F L', x: -24, y: -5.4 }, { text: '1F R', x: 24, y: -5.4 },
      { text: '1F LP', x: -15.5, y: -21.4 }, { text: '1F P', x: 0, y: -21.8 }, { text: '1F RP', x: 15.5, y: -21.4 },
      { text: '2F A', x: -24, y: 25.0 }, { text: '2F B', x: -13.5, y: 24.0 }, { text: '2F C', x: 0, y: 23.3 },
      { text: '2F D', x: 13.5, y: 24.0 }, { text: '2F E', x: 24, y: 25.0 },
      { text: '2F L', x: -33, y: -5.4 }, { text: '2F R', x: 33, y: -5.4 },
    ],
    anchor: { x: 0, y: 0 },
  },
  floors: [
    {
      label: '1층',
      rows: [
        ...lotteBlockRows('A', 137, 14, -24, 6.8),
        ...lotteBlockRows('B', 122, 14, -13.5, 5.6),
        ...lotteBlockRows('C', 371, 23, 0, 4.2),
        ...lotteBlockRows('D', 122, 14, 13.5, 5.6),
        ...lotteBlockRows('E', 137, 14, 24, 6.8),
        ...lotteBlockRows('L', 90, 12, -24, -4.2),
        ...lotteBlockRows('R', 90, 12, 24, -4.2),
        ...lotteBlockRows('LP', 151, 14, -15.5, -20.0),
        ...lotteBlockRows('P', 167, 14, 0, -20.5),
        ...lotteBlockRows('RP', 151, 14, 15.5, -20.0),
      ],
    },
    {
      label: '2층',
      rows: [
        ...lotteBlockRows('A', 47, 8, -24, 26.4),
        ...lotteBlockRows('B', 60, 8, -13.5, 25.4),
        ...lotteBlockRows('C', 162, 10, 0, 24.8),
        ...lotteBlockRows('D', 60, 8, 13.5, 25.4),
        ...lotteBlockRows('E', 47, 8, 24, 26.4),
        ...lotteBlockRows('L', 61, 8, -33, -4.2),
        ...lotteBlockRows('R', 61, 8, 33, -4.2),
      ],
    },
  ],
};


/* 올림픽공원 (티켓링크 라이브 아레나 (핸드볼경기장)) — 5,003석 (이동석 2,100 · 고정석 2,903)
   (catalog/seatmaps/xia-vol9-seatmap.jpg — NOL 26016270 〈XIA Musical Concert with Orchestra Vol.9〉 좌석배치도.
    공식 도면은 구역 블록만 있고 좌석 번호가 없어, 구역 구성(FLOOR A·B·C / 1층 1~15구역 / 2층 30~43구역 · F1~F3)을
    그대로 옮기고 좌석 수는 시설 공식 수용 인원(5,003석 = 이동석 2,100석 + 고정석 2,903석)을 구역에 나눠 담았다:
    FLOOR A·B·C 700석씩(2,100) · 1층 1~15구역 120석씩(1,800) · 2층 30~43구역 60석씩(840) · F1·F2 88석 · F3 87석(263).
    CONSOLE·SKY 구역은 좌석이 아니라 제외했다. 열별·번호는 도면에 없어 왼쪽부터 1번으로 매겼다.
    아레나 콘서트라 공연마다 구역 구성이 달라질 수 있어 이 배치도는 〈XIA Vol.9〉 도면 기준이다.
    공식 격자(grid) 엔진으로 배치했다) */
const ARENA = (id, n, rows, cx, y0) => lotteBlockRows(id, n, rows, cx, y0, 0.8);
const ARENA_BLOCKS_1F = [
  ['15', 120, 8, -48, -22], ['14', 120, 8, -48, -14.4], ['13', 120, 8, -48, -6.8], ['12', 120, 8, -48, 0.8], ['11', 120, 8, -48, 8.4],
  ['10', 120, 8, -32, 17], ['9', 120, 8, -16, 17], ['8', 120, 8, 0, 17],
  ['1', 120, 8, 48, -29.6], ['2', 120, 8, 48, -22], ['3', 120, 8, 48, -14.4], ['4', 120, 8, 48, -6.8],
  ['5', 120, 8, 48, 0.8], ['6', 120, 8, 48, 8.4], ['7', 120, 8, 48, 16],
];
const ARENA_BLOCKS_2F = [
  ['43', 60, 5, -76, -22], ['42', 60, 5, -76, -16.6], ['41', 60, 5, -76, -11.2], ['40', 60, 5, -76, -5.8], ['39', 60, 5, -76, -0.4],
  ['38', 60, 5, -21, 25.5], ['37', 60, 5, -7, 25.5], ['36', 60, 5, 7, 25.5], ['35', 60, 5, 21, 25.5],
  ['34', 60, 5, 76, -22], ['33', 60, 5, 76, -16.6], ['32', 60, 5, 76, -11.2], ['31', 60, 5, 76, -5.8], ['30', 60, 5, 76, -0.4],
  ['F3', 87, 11, -90, -10], ['F2', 88, 11, 90, -10], ['F1', 88, 11, 0, 31.5],
];
const olympicArena = {
  id: 'olympic_arena',
  name: '올림픽공원 (티켓링크 라이브 아레나 (핸드볼경기장))',
  aliases: ['올림픽공원 (티켓링크 라이브 아레나 (핸드볼경기장))', '티켓링크 라이브 아레나', '티켓링크 라이브 아레나 (핸드볼경기장)', '올림픽공원 핸드볼경기장', '올림픽핸드볼경기장'],
  match: /라이브\s*아레나|핸드볼경기장/i,
  matchRule: { includeAny: ['라이브아레나', '핸드볼경기장'] },
  zoneNames: true,
  keyFmt: '{zone}-{row}-{num}',
  grid: {
    seat: { w: 0.8, h: 0.62 },
    rowPitch: 0.8,
    fit: { seat: 0.8, px: 8 },
    stage: { shape: 'rect', x: -6, y: -28, w: 12, h: 4 },
    zones: [
      { text: 'FLOOR A', x: -26, y: -23.4 }, { text: 'FLOOR B', x: 0, y: -23.4 }, { text: 'FLOOR C', x: 26, y: -23.4 },
      ...ARENA_BLOCKS_1F.map(([z, , , cx, y0]) => ({ text: z, x: cx, y: y0 - 1.1 })),
      ...ARENA_BLOCKS_2F.map(([z, , , cx, y0]) => ({ text: z, x: cx, y: y0 - 1.1 })),
    ],
    anchor: { x: 0, y: -26 },
  },
  floors: [
    {
      label: '1층',
      rows: [
        ...ARENA('A', 700, 28, -26, -22),
        ...ARENA('B', 700, 28, 0, -22),
        ...ARENA('C', 700, 28, 26, -22),
        ...ARENA_BLOCKS_1F.flatMap(([z, n, rows, cx, y0]) => ARENA(z, n, rows, cx, y0)),
      ],
    },
    {
      label: '2층',
      rows: ARENA_BLOCKS_2F.flatMap(([z, n, rows, cx, y0]) => ARENA(z, n, rows, cx, y0)),
    },
  ],
};

/* ── 내장 배치도 묶음 ──────────────────────────────────────────────
   `keyFmt` 로 칸 키 함수를 붙여 앱이 그대로 쓰는 모양으로 만든다. */
const BUILTIN = [tom1, tom2, cube, yes24, chungmu, seokyeong, yegreen, shart, linkthespace1, lguplus, yes24Artwon1,
  jeongdongSecil, jeongdong, myeongdong, linkdream3, linkBugs, yes24_2, hongikBig, daloreum, jayu,
  linkdream4, yes24_artwon2, uniplux1, plusTheater, daechiArthall, lgSignature, nolDaehakroWoori, dongdukCotton, doosanYonkang, linkPayco,
  linkdream2, vTheater, sejongS, sacJaru, yes24_3, uniplux3, chungmuBig, hongikSmall, nolDaehakroInvest, etTheatre1,
  gwanglimBbch, haeoreum, daehakroBig, daehakroSmall, baegamArthall, sanullimSmall, arkoSmall, upstage, sacTowol,
  jsArthall, jtnArthall2, seokyeong2, touchfive, gureumSo, goodTheater, theaterPlot, theaterOn, naonTheater, ninejin2, skyTheater2, starCity,
  seoulLityum, theZoom, linkdream1, artmacMapo, myeongboWild, bricksTheater, bluesquareWoori, maryhallBig, seongsuArthall, sewoo1,
  sejongM, sejongBig, starStage, studioBlue, yes24Artwon3, coexArtium, qTheater, cklStage, hanyeTheater,
  haneul, kepco, yeonwoo, charlotte, lotteConcert, olympicArena]
  .map((layout) => ({ ...layout, ...makeSeatKey(layout.keyFmt, layout.floorMap), source: 'builtin' }));

export const LAYOUTS = Object.fromEntries(BUILTIN.map((layout) => [layout.id, layout]));
export const LAYOUT_ORDER = BUILTIN.map((layout) => layout.id);

/* ── 공용 극장 좌석배치도 DB (catalog/venues.json) ───────────────────
   앱이 파일을 읽어 오면 여기에 담아 두고, 이름·venueId 로 먼저 찾는다.
   못 읽었거나 파일에 없는 극장이면 내장 배치도로 그대로 그린다. */
let venueLayouts = [];

/** venues.json 의 venues 배열 → 이 모듈이 쓰는 배치도 배열 */
export function layoutsFromVenues(venues) {
  const out = [];
  for (const v of Array.isArray(venues) ? venues : []) {
    if (!v || !v.id || !Array.isArray(v.floors) || !v.floors.length) continue;
    let match = null;
    if (v.match) {
      try { match = new RegExp(String(v.match), 'i'); } catch (_) { match = null; }
    }
    out.push({
      ...v,
      ...makeSeatKey(v.keyFmt, v.floorMap),
      match,
      source: 'venue-catalog',
    });
  }
  return out;
}

/** 앱이 읽어 온 공용 극장 좌석배치도를 등록한다 (빈 배열이면 내장만 쓴다) */
export function setVenueCatalog(venues) {
  venueLayouts = layoutsFromVenues(venues);
  return venueLayouts;
}

export function venueCatalog() {
  return venueLayouts;
}


/* ── 44차 — 원형 · 3면 · 부채꼴 극장 범용 배치 엔진 ─────────────────────
   직사각 행/열 표로는 3면(좌·정면·우)으로 감싸는 극장(충무아트센터 중극장 블랙,
   디큐브 링크아트센터의 부채꼴 등)이 전혀 닮지 않는다. 그래서 좌석을 **각도·반지름**
   으로 배치하는 범용 엔진을 둔다. 화면(`app.js`)과 정산표 PNG(`settle-png.js`)가
   **같은 함수**를 쓰므로 두 곳의 모양이 언제나 같다.

   venues.json 의 층(floor) 또는 극장(layout)에 이런 값을 적으면 켜진다:
     "curve": {
       "zones": { "A": 168, "B": 115, "C": 60 },   // 구역별 시작 각(도)
       "zoneEnds": { "A": 120, "B": 65, "C": 12 }, // 구역별 끝 각(도) — 없으면 다음 구역 시작
       "innerRadius": 0.34, "rowGap": 0.055,
       "stageAt": "top"
     }
   0도 = 오른쪽, 90도 = 아래. 무대가 위에 있으므로 좌석은 168~12도(아래쪽 부채꼴)에 놓인다.

   반환: { seats:[{key, floor, row, zone, num, x, y, rot, size}], aspect } — x·y·size 는
   0~1 정규 좌표(폭 기준), rot 은 좌석 타일을 무대 쪽으로 돌리는 각도. */
const ARC_PAD = 0.04;
export function curvedSeats(layout) {
  const curve = layout && layout.curve;
  if (!curve || !Array.isArray(layout.floors)) return null;
  const zones = curve.zones || {};
  const zoneEnds = curve.zoneEnds || {};
  const zoneOrder = Object.keys(zones);
  const rowOrder = [];
  for (const floor of layout.floors) {
    for (const row of floor.rows) {
      if (row.gapRow) continue;
      if (!rowOrder.some((r) => r.label === row.label)) rowOrder.push({ label: row.label });
    }
  }
  const radiusOf = (rowLabel) => {
    const idx = rowOrder.findIndex((r) => r.label === rowLabel);
    return (curve.innerRadius != null ? curve.innerRadius : 0.34) + Math.max(0, idx) * (curve.rowGap || 0.055);
  };
  const raw = [];
  for (const floor of layout.floors) {
    for (const row of floor.rows) {
      if (row.gapRow) continue;
      const byZone = new Map();
      for (const cell of row.cells) {
        if (!cell || cell.num == null) continue;
        const zone = cell.zone != null && cell.zone !== '' ? String(cell.zone) : (zoneOrder[0] || '');
        if (!byZone.has(zone)) byZone.set(zone, []);
        byZone.get(zone).push(cell);
      }
      for (const [zone, cells] of byZone) {
        const a0 = zones[zone] != null ? zones[zone] : (zones[zoneOrder[0]] != null ? zones[zoneOrder[0]] : 168);
        let a1 = zoneEnds[zone];
        if (a1 == null) {
          const zi = zoneOrder.indexOf(zone);
          a1 = zi >= 0 && zones[zoneOrder[zi + 1]] != null ? zones[zoneOrder[zi + 1]] : (zi === zoneOrder.length - 1 ? 12 : a0 - 45);
        }
        const n = cells.length;
        cells.forEach((cell, i) => {
          const t = n === 1 ? 0.5 : i / (n - 1);
          const deg = a0 + (a1 - a0) * t;
          const rad = (deg * Math.PI) / 180;
          const r = radiusOf(row.label);
          raw.push({
            key: layout.key(floor.label, row.label, cell),
            floor: floor.label, row: row.label, zone, num: cell.num,
            xr: r * Math.cos(rad), yr: r * Math.sin(rad), deg,
          });
        });
      }
    }
  }
  if (!raw.length) return null;
  /* 정규 좌표로 — 무대(중심 0.5, 0.5)에서의 상대 위치를 0~1 상자에 맞춘다 */
  const xs = raw.map((p) => p.xr);
  const ys = raw.map((p) => p.yr);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = Math.max(1e-6, maxX - minX);
  const spanY = Math.max(1e-6, maxY - minY);
  const box = 1 - ARC_PAD * 2;
  const scale = Math.min(box / spanX, box / spanY);
  const cx = 0.5 - ((minX + maxX) / 2) * scale;
  const cy = 0.5 - ((minY + maxY) / 2) * scale;
  const seats = raw.map((p) => ({
    key: p.key, floor: p.floor, row: p.row, zone: p.zone, num: p.num,
    x: cx + p.xr * scale,
    y: cy + p.yr * scale,
    rot: p.deg - 90,
    deg: p.deg,
  }));
  /* 좌석 한 칸 크기 — 이웃한 좌석 사이 최소 거리의 0.82 배(폭 기준) */
  let minDist = 1;
  for (let i = 0; i < seats.length; i += 1) {
    for (let j = i + 1; j < seats.length; j += 1) {
      const dx = seats[i].x - seats[j].x;
      const dy = seats[i].y - seats[j].y;
      const d = Math.hypot(dx, dy);
      if (d > 1e-6 && d < minDist) minDist = d;
    }
  }
  const size = Math.max(0.012, Math.min(0.05, minDist * 0.82));
  for (const seat of seats) seat.size = size;
  /* 구역 이름(A·B·C)을 바깥쪽에 놓을 자리 — 3면 구조가 한눈에 보이게 */
  const zoneLabels = [];
  const outerRow = rowOrder[rowOrder.length - 1];
  const outerR = radiusOf(outerRow.label) + (curve.rowGap || 0.055) * 0.9;
  for (const zone of zoneOrder) {
    const a0 = zones[zone];
    let a1 = zoneEnds[zone];
    if (a1 == null) {
      const zi = zoneOrder.indexOf(zone);
      a1 = zi >= 0 && zones[zoneOrder[zi + 1]] != null ? zones[zoneOrder[zi + 1]] : (zi === zoneOrder.length - 1 ? 12 : a0 - 45);
    }
    const deg = (a0 + a1) / 2;
    const rad = (deg * Math.PI) / 180;
    zoneLabels.push({
      zone, deg,
      x: Math.min(0.96, Math.max(0.04, cx + Math.cos(rad) * outerR * scale)),
      y: Math.min(0.96, Math.max(0.04, cy + Math.sin(rad) * outerR * scale)),
    });
  }
  return { seats, zoneLabels, aspect: (maxY - minY + size) / (maxX - minX + size) || 1, stageAt: curve.stageAt || 'top' };
}

/* ── v3 · 19차 — 공식 격자(직교·사선) 좌석표 엔진 ─────────────────────────
   공식 좌석배치도를 **행·열 격자 그대로** 옮긴 극장(충무아트센터 중극장 블랙,
   대학로 TOM 2관)을 그린다. 원호(curve) 대신 각 열(row)이 시작 좌표와 한 칸씩
   나아가는 벡터를 갖고, 좌석은 그 위에 놓인다. 사선 구역은 row.rot(도) 만큼
   좌석 칸을 돌린다(글자는 정방향 유지).

   venues.json · 내장 배치도의 `grid`:
     seat: { w, h }       기본 좌석 칸 크기(가로 피치 1칸 = 1 단위)
     stage: { shape:'rect', x,y,w,h } | { shape:'poly', points:[[x,y],…] }
     zones: [{ text, x, y }] · wheelchairs: [{ x, y }] · anchor: { x, y }(중블 가운데)
     fit: { seat, px }    이 단위값(fit.seat)을 fit.px 픽셀로 그린다 → 캔버스 폭 자동 계산
   각 열(row): x,y(1번 좌석 중심, 단위) · dx,dy(한 칸 걸음) · rot(도, 사선 구역) ·
              w,h(이 열만 다른 좌석 크기, 사선 구역 정사각형)

   반환: { seats:[{key,floor,row,zone,num,x,y,rot,w,h,px,py,pw,ph}], stage, rowLabels,
           zoneLabels, wheelchairs, anchor, unitPx, width, height, aspect, bbox }
   px·py·pw·ph·width·height 는 모두 **픽셀**(좌상단이 0,0) — 화면(app.js)과 정산표
   PNG(settle-png.js)가 같은 출력을 그대로 그린다. */
const GRID_PAD = 16;
export function gridSeats(layout) {
  const grid = layout && layout.grid;
  if (!grid || !Array.isArray(layout.floors)) return null;
  const seatW = (grid.seat && grid.seat.w) || 0.86;
  const seatH = (grid.seat && grid.seat.h) || 0.58;
  const rowPitch = grid.rowPitch || 0.72;
  const raw = [];
  const rowLabels = [];
  for (const floor of layout.floors) {
    for (const row of floor.rows) {
      if (!row || row.gapRow) continue;
      if (row.x == null || row.y == null) continue;
      const x0 = Number(row.x);
      const y0 = Number(row.y);
      const dx = row.dx == null ? 1 : Number(row.dx);
      const dy = row.dy == null ? 0 : Number(row.dy);
      const w = row.w != null ? Number(row.w) : seatW;
      const h = row.h != null ? Number(row.h) : seatH;
      const rot = Number(row.rot) || 0;
      let i = 0;
      for (const cell of row.cells) {
        if (cell == null) { i += 1; continue; }
        if (cell.gap != null) { i += Number(cell.gap) || 1; continue; }
        raw.push({
          key: layout.key(floor.label, row.label, cell),
          floor: floor.label, row: row.label, zone: cell.zone || '', num: cell.num,
          ...(cell.hold ? { hold: true } : {}),
          x: x0 + i * dx, y: y0 + i * dy, rot, w, h,
        });
        i += 1;
      }
      /* 열 이름 — 1번 좌석의 진행 반대쪽(앞)에 둔다.
         v3 · 33차 — row.labelText 를 주면 그 글자를 쓴다(빈 문자열이면 이름을 숨긴다: 무대석 테이블석·바스툴석처럼
         같은 열 이름이 여러 줄에 반복되는 경우). 좌석 키에는 계속 row.label 이 쓰인다. */
      const labelText = row.labelText != null ? String(row.labelText) : rowText(row.label);
      const stepLen = Math.hypot(dx, dy) || 1;
      if (labelText) {
        rowLabels.push({
          text: labelText,
          x: x0 - (dx / stepLen) * 0.95,
          y: y0 - (dy / stepLen) * 0.95,
        });
      }
    }
  }
  if (!raw.length) return null;

  /* 좌석 회전을 감싸는 가로·세로 반지름 */
  const extentOf = (s) => {
    const r = (Math.abs(s.rot || 0) * Math.PI) / 180;
    const c = Math.abs(Math.cos(r));
    const sn = Math.abs(Math.sin(r));
    return { hx: (s.w * c + s.h * sn) / 2, hy: (s.w * sn + s.h * c) / 2 };
  };

  /* 전체 좌표 범위 — 좌석 · 무대 · 라벨 · 휠체어석 모두 */
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  const grow = (ax, ay, bx, by) => {
    if (ax < x0) x0 = ax; if (ay < y0) y0 = ay;
    if (bx > x1) x1 = bx; if (by > y1) y1 = by;
  };
  for (const s of raw) {
    const e = extentOf(s);
    grow(s.x - e.hx, s.y - e.hy, s.x + e.hx, s.y + e.hy);
  }
  const stageIn = grid.stage || null;
  if (stageIn && stageIn.shape === 'poly' && Array.isArray(stageIn.points)) {
    for (const p of stageIn.points) grow(Number(p[0]), Number(p[1]), Number(p[0]), Number(p[1]));
  } else if (stageIn) {
    grow(Number(stageIn.x), Number(stageIn.y), Number(stageIn.x) + Number(stageIn.w), Number(stageIn.y) + Number(stageIn.h));
  }
  const zoneLabels = Array.isArray(grid.zones) ? grid.zones.map((z) => ({ text: String(z.text || ''), x: Number(z.x), y: Number(z.y) })) : [];
  for (const z of zoneLabels) {
    const half = Math.max(0.3, z.text.length * 0.26);
    grow(z.x - half, z.y - 0.24, z.x + half, z.y + 0.24);
  }
  /* v3 · 33차 — '발코니L'처럼 두 글자 넘는 열 이름도 잘리지 않게 글자 수만큼 자리를 잡는다 */
  for (const l of rowLabels) {
    const half = Math.max(0.42, l.text.length * 0.26);
    grow(l.x - half, l.y - 0.2, l.x + half, l.y + 0.2);
  }
  const wheels = Array.isArray(grid.wheelchairs) ? grid.wheelchairs.map((wv) => ({ x: Number(wv.x), y: Number(wv.y) })) : [];
  for (const wv of wheels) grow(wv.x - 0.3, wv.y - 0.3, wv.x + 0.3, wv.y + 0.3);

  /* 캔버스 픽셀 배율 — fit.seat(단위)을 fit.px 픽셀로. 상한(860px) 없이 좌석 크기로 폭이 정해진다. */
  const fit = grid.fit || {};
  const unitPx = Number(grid.unitPx) || (Number(fit.px) || 18) / (Number(fit.seat) || seatW);
  const padU = GRID_PAD / unitPx;
  x0 -= padU; y0 -= padU; x1 += padU; y1 += padU;
  const bbox = { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
  const PX = (v) => +((v - x0) * unitPx).toFixed(2);
  const PY = (v) => +((v - y0) * unitPx).toFixed(2);
  const PN = (v) => +((v) * unitPx).toFixed(2);

  const seats = raw.map((s) => ({
    ...s,
    px: PX(s.x), py: PY(s.y), pw: PN(s.w), ph: PN(s.h),
    rx: s.x, ry: s.y,
  }));
  const width = Math.ceil(bbox.w * unitPx);
  const height = Math.ceil(bbox.h * unitPx);

  let stage = null;
  if (stageIn) {
    if (stageIn.shape === 'poly' && Array.isArray(stageIn.points)) {
      const points = stageIn.points.map((p) => [PX(Number(p[0])), PY(Number(p[1]))]);
      const xs = points.map((p) => p[0]); const ys = points.map((p) => p[1]);
      const left = Math.min(...xs); const top = Math.min(...ys);
      const w = Math.max(...xs) - left; const h = Math.max(...ys) - top;
      stage = { shape: 'poly', points, left, top, width: w, height: h, cx: left + w / 2, cy: top + h * 0.42 };
    } else {
      const left = PX(Number(stageIn.x)); const top = PY(Number(stageIn.y));
      const w = PN(Number(stageIn.w)); const h = PN(Number(stageIn.h));
      stage = { shape: 'rect', left, top, width: w, height: h, cx: left + w / 2, cy: top + h / 2 };
    }
  }
  const anchorIn = grid.anchor || { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  return {
    seats, stage,
    rowLabels: rowLabels.map((l) => ({ text: l.text, x: PX(l.x), y: PY(l.y) })),
    zoneLabels: zoneLabels.map((z) => ({ text: z.text, x: PX(z.x), y: PY(z.y) })),
    wheelchairs: wheels.map((wv) => ({ x: PX(wv.x), y: PY(wv.y) })),
    anchor: { x: PX(Number(anchorIn.x)), y: PY(Number(anchorIn.y)) },
    unitPx, width, height, aspect: height / Math.max(1, width), bbox, rowPitch,
  };
}

/* 열 이름 표시 — 숫자 열은 '5열', 글자 열은 'B' 그대로 */
export function rowText(label) {
  return /^\d+$/.test(String(label)) || /^[가-힣]$/.test(String(label)) ? `${label}열` : String(label);
}

/* ── 공연장 이름·venueId → 배치도 ────────────────────────────────────
   1) 공용 DB 에서 venueId 로 (sync 가 붙여 둔 값 — 가장 확실하다)
   2) 공용 DB 에서 이름·별칭·matchRule 로 (정규화 매칭)
   3) 내장 배치도에서 이름으로 (파일을 못 읽은 경우) */
export function layoutForVenue(venue, venueId = '') {
  const wantId = String(venueId || '').trim();
  if (wantId) {
    const hit = venueLayouts.find((layout) => layout.id === wantId);
    if (hit) return hit;
    const builtin = LAYOUTS[wantId];
    if (builtin) return builtin;
  }
  const raw = String(venue || '');
  if (!raw) return null;
  if (venueLayouts.length) {
    const norm = normalizeName(raw);
    const exact = venueLayouts.filter((layout) => [layout.name, ...(layout.aliases || [])]
      .map(normalizeName).filter(Boolean).includes(norm));
    if (exact.length === 1) return exact[0];
    if (!exact.length) {
      const hall = (norm.match(/(\d{1,2})관/) || [])[1];
      const hits = venueLayouts.filter((layout) => {
        const rule = layout.matchRule;
        if (!rule || typeof rule !== 'object') return layout.match ? layout.match.test(raw) : false;
        const include = (rule.include || []).map(normalizeName);
        const includeAny = (rule.includeAny || []).map(normalizeName);
        const exclude = (rule.exclude || []).map(normalizeName);
        if (!include.length && !includeAny.length) return false;
        if (include.some((t) => !norm.includes(t))) return false;
        if (includeAny.length && !includeAny.some((t) => norm.includes(t))) return false;
        if (exclude.some((t) => norm.includes(t))) return false;
        if (rule.hall && hall !== String(rule.hall).replace(/\s+/g, '')) return false;
        return true;
      });
      if (hits.length === 1) return hits[0];
    }
    return null;
  }
  /* TOM 2관을 TOM 1관보다 먼저 본다 (두 글자만 다르고 TOM 1관 정규식에 걸린다) */
  if (/TOM\s*2\s*관/i.test(raw)) return LAYOUTS.tom2;
  for (const id of LAYOUT_ORDER) {
    const layout = LAYOUTS[id];
    if (layout.match && layout.match.test(raw)) return layout;
  }
  return null;
}

/* 이름 비교용 정규화 — js/venues.js 의 normalizeVenueName 과 같은 규칙 */
function normalizeName(text) {
  return String(text == null ? '' : text)
    .normalize('NFKC')
    .replace(/[〈〉《》\[\]『』()（）{}]/g, ' ')
    .replace(/[·ㆍ.,!?~\-–—:;"'“”‘’_/\\]/g, ' ')
    .replace(/\s+/g, '')
    .toLowerCase();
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
    /* 114차 — OP석(홍익대 대극장)·OP구역 표기를 읽는다 */
    const gm = chunk.trim().match(/^(VIP|OP|R|S|A|B|일반|전|지정|자유|스탠딩)\s*석\s*/i);
    let work = chunk.replace(/^(VIP|OP|R|S|A|B|일반|전|지정|자유|스탠딩)\s*석\s*/i, '').trim();
    if (gm && /^OP$/i.test(gm[1])) ctx.zone = 'OP';
    /* 118차 — "1층 OP석 3열 5번" 처럼 층 표기가 앞에 와도 OP석을 구역 'OP' 로 읽는다 */
    else if (/OP\s*석/i.test(chunk)) ctx.zone = 'OP';
    const fm = work.match(/(\d)\s*(층|F)/i);
    if (fm) { ctx.floor = fm[1]; work = work.replace(fm[0], ' '); }
    else if (/무대석/.test(work)) { ctx.floor = '무대석'; work = work.replace(/무대석/g, ' '); }
    /* 114차 — 두 글자 구역(OP구역)까지 읽는다 · 115차 — 한글 구역(가·나·다구역, 상상마당 대치) */
    /* v3 · 30차 — 숫자 구역(올림픽공원 아레나 1~15·30~43구역)까지 읽는다 */
    const zm = work.match(/([A-Z]{1,2}\d?|[가나다좌중우]|\d{1,2})\s*(?:구역|블록)/i);
    if (zm) { ctx.zone = /[가-힣]/.test(zm[1]) ? zm[1] : zm[1].toUpperCase(); work = work.replace(zm[0], ' '); }
    /* 125차 — "가열 2열 1번" 처럼 한글 블록(가열·나열)이 숫자 열 앞에 오면 그 한글을 구역으로 읽는다 (스튜디오 블루) */
    const gz = work.match(/([가-힣])\s*열\s*(?=\d{1,2}\s*열)/);
    if (gz) { ctx.zone = gz[1]; work = work.replace(gz[0], ' '); }
    /* 114차 — BOX 1열 / BOX1열 표기 (명동예술극장)
       115차 — OP1~OP5열(LG SIGNATURE 홀) · BL/BR열(LG SIGNATURE 홀) · BOX열(번호 없음, NOL 대학로)
              · 한글 열(가열·나열·다열 — 예스24아트원 2관 · 동덕여대 코튼홀) */
    const bm = work.match(/BOX\s*(\d)\s*열/i);
    const om = bm ? null : work.match(/OP\s*(\d)\s*열/i);
    const sm = bm || om ? null : work.match(/(BL|BR)\s*열/i);
    const km = bm || om || sm ? null : work.match(/BOX(?!\s*\d\s*열)/i);
    /* 125차 — 특C~E열 (한예극장) — 특이 붙은 열 이름 */
    const tm = bm || om || sm || km ? null : work.match(/(특\s*[A-Z])\s*열/i);
    const hm = bm || om || sm || km || tm ? null : work.match(/([가-힣])\s*열/);
    let rm = bm || om || sm || km || tm || hm ? null : work.match(/([A-Z])\s*열/);
    if (bm) {
      ctx.row = `BOX${bm[1]}`;
      work = work.replace(/BOX\s*\d\s*열/i, ' ');
    } else if (om) {
      ctx.row = `OP${om[1]}`;
      work = work.replace(om[0], ' ');
    } else if (sm) {
      ctx.row = sm[1].toUpperCase();
      work = work.replace(sm[0], ' ');
    } else if (km) {
      ctx.row = 'BOX';
      work = work.replace(km[0], ' ');
    } else if (tm) {
      ctx.row = tm[1].replace(/\s+/g, '').toUpperCase();
      work = work.replace(tm[0], ' ');
    } else if (hm) {
      ctx.row = hm[1];
      work = work.replace(hm[0], ' ');
    } else if (rm) {
      ctx.row = rm[1].toUpperCase();
      work = work.replace(rm[0], ' ');
    } else {
      rm = work.match(/(\d{1,2})\s*열/);
      if (rm) {
        ctx.row = String(parseInt(rm[1], 10));
        work = work.replace(rm[0], ' ');
      } else if (/OP\s*석/i.test(chunk)) {
        /* 115차 — NOL 씨어터 대학로 우리카드홀 "OP석 1층 12번" (OP석 한 줄 1~17번) */
        ctx.row = 'OP';
      }
    }
    /* 112차 — 무대석·발코니석·테이블석처럼 열 대신 이름으로 부르는 자리 */
    if (/테이블\s*석|테이블/.test(work)) {
      ctx.row = '테이블석';
      work = work.replace(/테이블\s*석|테이블/g, ' ');
    } else if (/바\s*스툴\s*석|바\s*스툴/.test(work)) {
      ctx.row = '바스툴석';
      work = work.replace(/바\s*스툴\s*석|바\s*스툴/g, ' ');
    } else if (/일렬\s*석/.test(work)) {
      if (!ctx.row) ctx.row = 'S';
      work = work.replace(/일렬\s*석/g, ' ');
    } else if (/발코니\s*석?/.test(work)) {
      const sm = work.match(/발코니\s*석?\s*(L|R|좌|우)(?![가-힣A-Za-z])/i) || work.match(/(L|R|좌|우)\s*발코니/);
      const side = sm ? ({ 좌: 'L', 우: 'R' }[sm[1]] || String(sm[1]).toUpperCase()) : '';
      ctx.row = side ? `발코니${side}` : '';
      work = work.replace(/발코니\s*석?(\s*(?:L|R|좌|우))?/i, ' ');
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
      /* 115차 — 한글 구역 별칭: 상상마당 대치아트홀은 가·나·다(고래의 아이)와 좌·중·우(러브레터)를 같이 쓴다.
         또 구역 이름을 열 이름으로 쓰는 도면(동덕여대 코튼홀)은 "가구역 5번"을 "가열 5번"으로 읽는다 */
      const zAlias = { 좌: '가', 중: '나', 우: '다' };
      if (p.zone && zAlias[p.zone]) {
        const altZone = layout.pkey({ ...p, zone: zAlias[p.zone] });
        if (idx.has(altZone)) key = altZone;
      }
      if (!idx.has(key) && p.zone && !p.row && ['가', '나', '다'].includes(p.zone)) {
        const altRow = layout.pkey({ ...p, row: p.zone });
        if (idx.has(altRow)) key = altRow;
      }
    }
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
      /* 115차 — 층을 적은 좌석은 다른 층의 같은 열·번호로 넘어가지 않는다 */
      const codeOf = (floorLabel) => (layout.floorMap && layout.floorMap[floorLabel] != null ? String(layout.floorMap[floorLabel]) : String(floorLabel));
      const wantFloor = p.floor ? codeOf(p.floor) : '';
      for (const [k, v] of idx.entries()) {
        /* 114차 — 구역을 적은 좌석은 다른 구역의 같은 열·번호로 넘어가지 않는다
           (예: 홍익대 1층 B구역 2열 15번 → OP구역 2열 15번으로 오인 방지) */
        if (p.zone && String(v.cell.zone || '') !== String(p.zone)) continue;
        if (wantFloor && codeOf(v.floor) !== wantFloor) continue;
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
  /* 43차 — 층이 둘 이상인 배치도(링크더스페이스 1관 등)는 1층도 층을 붙여
     `1층 A열 9번`처럼 읽히게 한다(층이 하나뿐이면 예전처럼 생략).
     112차 — 무대석·발코니석처럼 `석`으로 끝나는 층 이름도 그대로 붙이고,
     열 이름이 글자·숫자가 아니면(테이블석 등) `열`을 덧붙이지 않는다. */
  const multiFloor = Array.isArray(layout.floors) && layout.floors.length > 1;
  const floorLabel = String(hit.floor);
  const floor = (multiFloor || hit.floor !== '1층') && /층$|^\d+$/.test(floorLabel) ? `${hit.floor} ` : '';
  const floorText = /층$/.test(floorLabel) ? floor
    : (/^\d+$/.test(floorLabel) ? `${hit.floor}층 `
      : (/석$/.test(floorLabel) ? `${floorLabel} ` : floor));
  const rowTextPart = /^[A-Z]$/i.test(String(hit.row)) || /^\d+$/.test(String(hit.row)) ? `${hit.row}열`
    : (/^[가-힣]$/.test(String(hit.row)) ? `${hit.row}열` : String(hit.row));
  /* 120차 — 열 이름이 없는 배치도(터치파이브·굿씨어터·자유소극장 2·3층)는 빈 열 자리 때문에
     공백이 두 번 들어가지 않게 한다 */
  const rowPart = rowTextPart ? `${rowTextPart} ` : '';
  return `${floorText}${zone ? `${zone}구역 ` : ''}${rowPart}${hit.cell.num}번`;
}
