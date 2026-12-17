/* =========================================================================
   연뮤 정산판 v2 · 공지·캐스팅 스케줄 텍스트 파서 (10차 수정)
   -------------------------------------------------------------------------
   공식 공지 글(텍스트)이나 캐스팅표 OCR 결과에서
     · 이벤트 이름 · 기간 · 시간 · 장소(예매처) · 요약        → parseEventNoticeText
     · 회차별 (날짜, 시간, 출연진[])                          → parseCastSchedule
   를 뽑아 낸다. 채운 값은 언제나 사용자가 눈으로 보고 고치는 것을 전제로 한다.

   여기에는 **순수 함수만** 둔다(DOM·저장소 없음). 그래야 브라우저와
   `node` 검증 스크립트(`_verify_v2/test_notice_parse.mjs`)가 같은 코드를 쓴다.

   파서가 지키는 것
     · 날짜는 공연 기간(`periodStart`~`periodEnd`) 안에서 가장 그럴듯한 해를 고른다.
     · 요일 표시(`12/15(월)`)가 있으면 그 요일에 맞춰 하루 이내로 보정한다(OCR 오차).
     · 출연진 이름은 작품의 공식 `cast` 목록과 대조해 띄어쓰기·오탈자(한 글자)를 보정한다.
     · 확실하지 않은 것은 지어내지 않고 `warnings`/`unmatched` 로 돌려준다.
   ========================================================================= */

const WEEKDAYS = '일월화수목금토';
const PLACE_WORDS = /(MD\s*부스|굿즈\s*부스|부스|로비|매표소|안내데스크|현장|극장|공연장|아트센터|아트홀|홀|TOM|티오엠|대학로|충무|세종|블루스퀘어|샤롯데|예술의전당|링크아트|디큐브|스테이지|1층|2층|B1)/;
const VENDOR_WORDS = [
  ['예스24', /예스\s*24|YES\s*24/i],
  ['NOL', /NOL|놀\s*인터파크|인터파크|interpark/i],
  ['티켓링크', /티켓\s*링크|ticketlink/i],
  ['멜론티켓', /멜론\s*티켓|melon/i],
  ['네이버예약', /네이버\s*예약|booking\.naver/i],
  ['카카오', /카카오|kakao/i],
  ['리티켓', /리티켓|reticket/i],
  ['타임티켓', /타임\s*티켓|timeticket/i],
];
const PLACE_WORDS_G = new RegExp(PLACE_WORDS.source, 'g');
const EVENT_WORDS = /(이벤트|증정|할인|타임\s*세일|커튼콜|포토\s*카드|포토카드|무대\s*인사|럭키\s*드로우|응모|추첨|특전|굿즈|MD|팬\s*사인|사인회|시사회|프리뷰|재관람|스탬프|도장|쿠폰|배송|증빙|기념|한정|선착순|오픈|공개|해시태그)/;
const GREETING = /^(안녕하세요|안녕하십니까|관객\s*여러분|고객\s*여러분|공지\s*드립니다|알려\s*드립니다|다음과\s*같이)/;
/* 70차 — 티켓오픈·예매안내·취소마감 문구가 붙은 줄.
   `티켓오픈 1/5(화) 14:00` 을 회차로 읽으면 1/5 14:00 공연이 생기고,
   `취소마감 1/10 17:00` 이 마지막 회차처럼 들어갔다. 회차·기간에서 뺀다. */
const TICKET_NOTICE_WORDS = /(티켓\s*오픈|예매\s*오픈|예매\s*시작|예매\s*기간|예매\s*일정|예매\s*마감|취소\s*마감|취소\s*기한|오픈\s*일시|판매\s*오픈|판매\s*시작|선\s*예매|프리\s*세일|얼리\s*버드|1차\s*오픈|2차\s*오픈|3차\s*오픈|오픈\s*시간|마감\s*시간)/;
/** 이 줄이 티켓오픈·예매안내·취소마감 안내인가 (회차가 아니다) */
export function isTicketNoticeLine(line) {
  return TICKET_NOTICE_WORDS.test(String(line == null ? '' : line));
}
const HEADER_WORDS = /^(날짜|시간|일시|요일|출연|출연진|배우|캐스팅|배역|구분|회차|공연일|공연\s*일시|일자)$/;
const LABEL_TAIL = /(장소|일시|기간|대상|내용|기간\s*및\s*장소|문의|주최|주관|참여\s*방법|유의\s*사항)$/;
const OCR_LABEL_SEP = /^(?:[①-⑩]|\d{1,2}[).]|[▶●■◆★☆※◇○\-–—•·:：|])\s*/;
const LEADING_EMOJI = /^(?:[\u{1F000}-\u{1FAFF}\u{2190}-\u{2BFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]\s*)+/u;

/* ── 작은 도우미 ────────────────────────────────────────────────────── */
const pad2 = (n) => String(n).padStart(2, '0');
function isoOf(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function parseISO(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}
const DAY = 86400000;

export function cleanText(raw) {
  return String(raw == null ? '' : raw)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u00a0\u2000-\u200b\u3000]/g, ' ')
    .replace(/[\u2018\u2019\u201b]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2013|\u2014|\u2015/g, '~');
}

/** 줄 단위로 다듬는다. 표 구분자(|, │)는 공백으로 바꾼다. */
export function cleanLines(raw) {
  return cleanText(raw)
    .split('\n')
    .map((line) => line
      .replace(/\t/g, ' ')
      .replace(/[│┃｜]/g, ' | ')
      .replace(/\s+/g, ' ')
      .trim())
    .filter((line) => line && !/^[-=_~·.\s|]+$/.test(line));
}

/* ── 날짜 토큰 ──────────────────────────────────────────────────────── */
const RE_YMD = /(\d{4})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?/g;
const RE_KO_MD = /(\d{1,2})\s*월\s*(\d{1,2})\s*일/g;
const RE_NUM_MD = /(?<![\d:.])(\d{1,2})\s*[./-]\s*(\d{1,2})(?![\d:])/g;
const RE_MONTH_ONLY = /(?:^|[\s[(【])(\d{1,2})\s*월(?:\s*[)\]}】])?(?=$|[\s,.])/;

function maskRange(text, start, end) {
  return text.slice(0, start) + '\u0000'.repeat(Math.max(0, end - start)) + text.slice(end);
}

/**
 * 글 안의 날짜 토큰을 앞에서부터 찾는다. `12/15(월)`, `2026.12.15`, `12월 15일` 모두.
 * @returns {{y:number|null,m:number,d:number,weekday:number|null,start:number,end:number}[]}
 */
export function scanDateTokens(text) {
  const src = String(text || '');
  let masked = src;
  const hits = [];
  const push = (y, m, d, start, end) => {
    if (!(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) return;
    const after = src.slice(end, end + 10);
    const wm = after.match(/^\)?\s*\(?\s*([일월화수목금토])(?:요일)?\s*\)?/);
    hits.push({
      y: y ? Number(y) : null,
      m: Number(m),
      d: Number(d),
      weekday: wm ? WEEKDAYS.indexOf(wm[1]) : null,
      start,
      end,
    });
  };
  for (const re of [RE_YMD, RE_KO_MD]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(masked)) !== null) {
      if (re === RE_YMD) push(m[1], m[2], m[3], m.index, m.index + m[0].length);
      else push(null, m[1], m[2], m.index, m.index + m[0].length);
      masked = maskRange(masked, m.index, m.index + m[0].length);
    }
  }
  RE_NUM_MD.lastIndex = 0;
  let n;
  while ((n = RE_NUM_MD.exec(masked)) !== null) {
    push(null, n[1], n[2], n.index, n.index + n[0].length);
    masked = maskRange(masked, n.index, n.index + n[0].length);
  }
  return hits.sort((a, b) => a.start - b.start);
}

function isRangeBetween(gap) {
  const s = String(gap || '');
  if (!s.trim()) return false;
  if (/[~∼〜]/.test(s)) return true;
  if (/\bto\b/i.test(s)) return true;
  if (/부터|에서/.test(s)) return true;
  /* `12/15-12/20` 처럼 붙은 하이픈 하나 */
  return /^-+$/.test(s.trim());
}

/**
 * 날짜 범위를 하나 고른다 (없으면 빈 값).
 * @returns {{start:{...}|null,end:{...}|null,list:Array,dates:string[]}}
 */
export function findDateRange(text) {
  const tokens = scanDateTokens(text);
  if (!tokens.length) return { start: null, end: null, list: [], dates: [] };
  const dates = [];
  let endToken = tokens[0];
  for (let i = 1; i < tokens.length; i += 1) {
    const gap = String(text).slice(tokens[i - 1].end, tokens[i].start);
    if (isRangeBetween(gap) && Math.abs(tokens[i].start - tokens[i - 1].end) <= 24) {
      endToken = tokens[i];
      break;
    }
  }
  for (const t of tokens.slice(0, 12)) dates.push(t);
  return { start: tokens[0], end: endToken, list: tokens, dates };
}

/* 70차 — 날짜 옆에 적힌 요일을 실제 달력과 대조한다.
   예전에는 하루 이내로 **조용히** 옮겼는데, 그러면 `1/13(화)` 이 1/12 로 바뀌어
   공지에 없는 날짜가 생겼다. 이제는 날짜를 그대로 두고 경고만 남긴다.
   ⚠️ 다만 기간(`periodStart`~`periodEnd`)이 있어서 표기한 날짜가 기간 밖이고
   요일이 맞는 옆 날짜가 기간 안이면, OCR 이 날짜를 한 글자 잘못 읽은 것으로 보고
   그 날짜로 보정한다(근거가 있을 때만). */
function alignWeekday(date, weekday, period) {
  if (weekday == null || !Number.isInteger(weekday)) return { date, shifted: false };
  if (date.getDay() === weekday) return { date, shifted: false };
  const ps = parseISO(period && period.periodStart);
  const pe = parseISO(period && period.periodEnd);
  if (!ps || !pe) return { date, shifted: false };
  const inside = (d) => d >= ps && d <= pe;
  if (inside(date)) return { date, shifted: false };
  for (const shift of [1, -1]) {
    const cand = new Date(date.getFullYear(), date.getMonth(), date.getDate() + shift);
    if (cand.getDay() !== weekday) continue;
    if (inside(cand)) return { date: cand, shifted: true };
  }
  return { date, shifted: false };
}

const WEEKDAY_NAMES = '일월화수목금토';
const dotOfISO = (iso) => String(iso || '').replace(/-/g, '.');

/**
 * 연도를 붙인다. 공연 기간이 있으면 그 안에 들어오는 해를, 없으면 **다가오는 해**를 고른다.
 */
export function resolveDate(token, ctx = {}) {
  return resolveDateWithNote(token, ctx).iso;
}

/**
 * `resolveDate` + 요일 대조 결과.
 * @returns {{iso:string, note:string}} note 는 사용자에게 보여 줄 한 줄 경고(없으면 "")
 */
export function resolveDateWithNote(token, ctx = {}) {
  if (!token) return { iso: '', note: '' };
  const baseYear = Number(ctx.baseYear) || new Date().getFullYear();
  const periodStart = parseISO(ctx.periodStart);
  const periodEnd = parseISO(ctx.periodEnd);
  const today = parseISO(ctx.today) || new Date();
  const years = [token.y || baseYear];
  if (!token.y) years.push((token.y || baseYear) + 1, (token.y || baseYear) - 1);
  let best = null;
  for (const y of years) {
    const raw = new Date(y, token.m - 1, token.d);
    if (raw.getMonth() !== token.m - 1) continue; // 2/30 같은 값
    let score;
    if (periodStart && periodEnd) {
      if (raw < periodStart) score = (periodStart - raw) / DAY + 0.25;
      else if (raw > periodEnd) score = (raw - periodEnd) / DAY + 0.25;
      else score = 0;
    } else {
      const gapDays = (raw - today) / DAY;
      /* 70차 — 기간이 비어 있는 작품(〈두 번째 아이〉)에서 12월에 `1/12~1/31` 을 읽으면
         올해(2026) 1월로 붙어 지난 날짜가 됐다. **앞으로 올 날짜를 먼저** 고르고,
         사흘 안에 막 지난 날짜(취소마감·어제 회차)만 그대로 둔다. */
      score = Math.abs(gapDays) + (gapDays < -3 ? 60 : 0);
    }
    /* 요일이 맞는 해를 살짝 우선한다(두 해 모두 그럴듯할 때의 마지막 단서) */
    if (token.weekday != null && raw.getDay() !== token.weekday) score += 1.5;
    if (!best || score < best.score) best = { date: raw, score };
  }
  if (!best) return { iso: '', note: '' };
  const aligned = alignWeekday(best.date, token.weekday, { periodStart, periodEnd });
  const iso = isoOf(aligned.date);
  let note = '';
  if (token.weekday != null && Number.isInteger(token.weekday)) {
    const want = WEEKDAY_NAMES[token.weekday];
    if (aligned.date.getDay() !== token.weekday) {
      note = `${token.m}/${token.d}(${want}) 표기와 실제 요일이 달라요 — ${dotOfISO(iso)}(${WEEKDAY_NAMES[aligned.date.getDay()]})로 읽었어요.`;
    } else if (aligned.shifted) {
      note = `${token.m}/${token.d}(${want}) 가 공연 기간 밖이라 ${dotOfISO(iso)}(${want})로 맞췄어요.`;
    }
  }
  return { iso, note };
}

/* ── 시간 토큰 ──────────────────────────────────────────────────────── */
const RE_TIME = /(오전|오후|AM|PM)?\s*(\d{1,2})\s*(?:[:：]\s*(\d{2})|시(?:\s*(?:(\d{1,2})\s*분)?)?)/gi;

export function scanTimeTokens(text) {
  const out = [];
  RE_TIME.lastIndex = 0;
  let m;
  while ((m = RE_TIME.exec(String(text || ''))) !== null) {
    /* 55차 — `공연 시작 1시간 전`·`2시간` 같은 **걸리는 시간**은 회차 시각이 아니다.
       `1시간`을 01:00 으로 읽어 공지 맨 아래 주의사항 숫자가 공연 시각으로 섞였다. */
    if (/^\s*(?:오전|오후|AM|PM)?\s*\d{1,2}\s*시\s*간/i.test(m[0])) continue;
    const hour = Number(m[2]);
    let minutes = m[3] != null ? Number(m[3]) : (m[4] != null ? Number(m[4]) : 0);
    if (m[3] == null && m[4] == null && !/시/.test(m[0])) continue;
    if (!(hour >= 0 && hour <= 24) || !(minutes >= 0 && minutes <= 59)) continue;
    const marker = String(m[1] || '').toUpperCase();
    let h = hour;
    if (/PM|오후/.test(marker) && h < 12) h += 12;
    if (/AM|오전/.test(marker) && h === 12) h = 0;
    if (h > 23) continue;
    out.push({ h, min: minutes, text: m[0].trim(), start: m.index, end: m.index + m[0].length, marked: !!marker });
  }
  return out;
}

/** 8시처럼 오전/오후가 없는 시각을 작품의 다른 회차 시각에 맞춰 정한다. */
function inferHour(h, marked, timeHint) {
  if (marked) return h;
  const hints = (timeHint || []).map((t) => Number(String(t).slice(0, 2))).filter((n) => n >= 0);
  const wantPM = hints.includes(h + 12) && !hints.includes(h);
  const wantAM = hints.includes(h) && !hints.includes(h + 12);
  if (h >= 13) return h;
  if (h === 12) return 12;
  if (wantAM) return h;
  if (wantPM) return h + 12;
  /* 힌트가 없으면 저녁 공연이 흔하므로 1~11시는 오후로 읽되 8시 이전은 그대로 둔다 */
  return h;
}

function fmtTime(h, min) {
  return `${pad2(h)}:${pad2(min)}`;
}

/* ── 이름 대조 ──────────────────────────────────────────────────────── */
function normName(text) {
  return String(text || '')
    .replace(/\([^)]*\)/g, '')
    .replace(/[\s·.,/|]/g, '')
    .replace(/(배우|님|역)$/g, '')
    .trim();
}

function editDistance(a, b) {
  if (a === b) return 0;
  const s = Array.from(a);
  const t = Array.from(b);
  if (Math.abs(s.length - t.length) > 2) return 9;
  const dp = Array.from({ length: s.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= t.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= s.length; i += 1) {
    for (let j = 1; j <= t.length; j += 1) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (s[i - 1] === t[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[s.length][t.length];
}

/**
 * 이름 하나를 공식 출연진 목록에 맞춘다.
 * @returns {{name:string, exact:boolean, distance:number}|null}
 */
export function matchCastName(raw, castNames = []) {
  const want = normName(raw);
  if (!want || want.length < 2) return null;
  const list = (castNames || []).map((n) => String(n || '').trim()).filter(Boolean);
  for (const name of list) {
    if (normName(name) === want) return { name, exact: true, distance: 0 };
  }
  /* 이름 일부만 읽힌 경우(성이 빠짐) — 두 글자 이상 겹치고 유일하면 인정 */
  const partial = list.filter((name) => {
    const n = normName(name);
    return (n.length - want.length >= 1) && n.endsWith(want);
  });
  if (partial.length === 1) return { name: partial[0], exact: false, distance: 1 };
  if (want.length >= 3) {
    const near = list
      .map((name) => ({ name, d: editDistance(normName(name), want) }))
      .filter((x) => x.d <= 1)
      .sort((a, b) => a.d - b.d);
    if (near.length === 1) return { name: near[0].name, exact: false, distance: near[0].d };
  }
  return null;
}

/** 이름처럼 생긴 토큰인지 (한글 2~5자, 영문 이름) */
function looksLikeName(token) {
  const t = String(token || '').trim();
  if (!t) return false;
  if (/^[가-힣]{2,5}$/.test(t)) return true;
  if (/^[A-Za-z][A-Za-z.\-]{1,15}$/.test(t)) return true;
  return false;
}

/**
 * 한 줄(또는 표 칸 묶음)에서 출연진 이름을 뽑는다.
 * 글에 나온 **순서 그대로** 돌려준다(역할 순서 정렬은 `orderCastByRole` 이 맡는다).
 * 공식 목록과 맞춘 이름은 공식 표기로 바꾸고, 맞지 않는 토큰은 `unmatched` 로 돌려준다.
 */
export function extractCastNames(text, castNames = []) {
  const cleaned = String(text || '')
    .replace(/출연(진)?|배우|캐스팅|CAST/gi, ' ')
    .replace(/[()[\]{}]/g, ' ')
    .replace(/[,，、·\/|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return { cast: [], unmatched: [] };
  const list = (castNames || []).map((n) => String(n || '').trim()).filter(Boolean);
  const cast = [];
  const unmatched = [];
  for (const token of cleaned.split(' ')) {
    const t = token.trim();
    if (!t) continue;
    const hit = matchCastName(t, list);
    if (hit) {
      if (!cast.includes(hit.name)) cast.push(hit.name);
      continue;
    }
    if (list.length && looksLikeName(t) && !unmatched.includes(t)) unmatched.push(t);
    else if (!list.length && looksLikeName(t) && !cast.includes(t)) cast.push(t);
  }
  return { cast, unmatched };
}

/**
 * 회차 출연진을 배역 순서로 정렬한다 (사무엘·H·헨리 …).
 * `castRoles` 가 없으면 받은 순서를 그대로 둔다.
 */
export function orderCastByRole(names, { roles = [], castRoles = null } = {}) {
  const list = (names || []).slice();
  if (!castRoles || !Object.keys(castRoles).length) return list;
  const out = [];
  const used = new Set();
  const order = (roles && roles.length) ? roles.slice() : Object.keys(castRoles);
  for (const role of order) {
    for (const name of (castRoles[role] || [])) {
      if (list.includes(name) && !used.has(name)) { out.push(name); used.add(name); }
    }
  }
  for (const name of list) if (!used.has(name)) out.push(name);
  return out;
}

/* ── 배역 → 배우 (31차) ──────────────────────────────────────────────
   캐스팅표·공지 글에서 `배역: 배우, 배우` 꼴을 **보수적으로** 읽는다.
   확실하지 않은 줄은 배역으로 만들지 않는다(잘못된 배역은 화면을 더 헷갈리게 한다).
   지원하는 모양
     · `사무엘: 원종환, 박민성` · `사무엘 | 원종환 김지철` · `사무엘   원종환 박민성`
     · `원종환(사무엘), 박민성(사무엘)`
     · `사무엘 역 - 원종환`
   결과: { roles: ['사무엘', ...], castRoles: { 사무엘: ['원종환', ...] } } */
const ROLE_STOP = new Set([
  '배역', '배우', '출연', '출연진', '캐스팅', '역할', '역할명', '구분', '이름', '성명', '날짜', '시간', '일시', '요일',
  '장소', '기간', '공연', '회차', '공연일', '비고', '안내', '공지', '주연', '조연', '역', '성별', '나이', '소개',
  '예매', '예매처', '문의', '할인', '가격', '금액', '주최', '주관', '제작', '기획', '협찬', '후원', '티켓',
  '대상', '조건', '혜택', '런타임', '관람', '장르', '극장', '공연장', '작품', '제목', '팀', '파트', '프로필',
]);
const ACTOR_SPLIT = /[,，、·\/|]+|\s{2,}/;

function isActorToken(t) {
  const s = String(t || '').trim();
  if (!s || s.length > 20) return false;
  if (/^[가-힣]{2,6}$/.test(s)) return true;
  return /^[A-Za-z][A-Za-z.\-']{1,19}(?:\s[A-Za-z][A-Za-z.\-']{1,19}){0,2}$/.test(s);
}

function roleLabelOf(t) {
  const s = String(t || '').replace(/[\[\]【】]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || s.length > 14) return '';
  if (/[0-9:：%~]/.test(s)) return '';
  if (!/[가-힣A-Za-z]/.test(s)) return '';
  const bare = s.replace(/\s*역$/, '').replace(/\s*\(역\)$/, '').trim();
  if (!bare || ROLE_STOP.has(bare.replace(/\s/g, ''))) return '';
  return bare;
}

export function parseCastRoles(raw, { castNames = [] } = {}) {
  const known = new Set((castNames || []).map((n) => String(n || '').trim()).filter(Boolean));
  const map = new Map();
  const add = (role, names) => {
    const key = String(role || '').trim();
    if (!key) return;
    /* 한 칸에 `원종환 김지철` 처럼 여러 이름을 적은 경우도 이름 단위로 나눈다
       (영문 두 낱말 이름은 먼저 통째로 시도한다) */
    const list = [];
    for (const raw of (Array.isArray(names) ? names : [])) {
      const t = String(raw || '').trim();
      if (!t) continue;
      if (isActorToken(t)) { list.push(t); continue; }
      for (const part of t.split(/\s+/)) if (isActorToken(part)) list.push(part);
    }
    if (!list.length) return;
    if (!map.has(key)) map.set(key, []);
    const bucket = map.get(key);
    for (const n of list) if (!bucket.includes(n)) bucket.push(n);
  };

  for (const raw0 of cleanLines(raw)) {
    const line = String(raw0 || '').replace(/^[•·▶■◆*-]\s*/, '').trim();
    if (!line) continue;
    if (HEADER_WORDS.test(line) || lineLooksLikeHeader(line)) continue;

    /* ① `배우(배역)` 꼴 — 한 줄에 여러 명이 있어도 된다 */
    const paren = [...line.matchAll(/([가-힣]{2,6}|[A-Za-z][A-Za-z.\-']{1,19})\s*[\(\[]\s*([^)\]]{1,16})\s*[\)\]]/g)];
    if (paren.length) {
      for (const m of paren) {
        const role = roleLabelOf(m[2]);
        const name = m[1].trim();
        if (role && isActorToken(name) && !known.has(role)) add(role, [name]);
      }
      continue;
    }

    /* ② 칸 나누기 — `|`, `:`, `-`, 두 칸 이상 공백 */
    let cells = line.split(/\s*[|｜]\s*/).map((c) => c.trim()).filter(Boolean);
    if (cells.length < 2) {
      const m = line.match(/^(.{1,16}?)\s*[:：]\s*(.+)$/);
      if (m) cells = [m[1].trim(), m[2].trim()];
    }
    if (cells.length < 2) {
      const m = line.match(/^([^\s].{0,14}?)\s{2,}(.+)$/);
      if (m) cells = [m[1].trim(), m[2].trim()];
    }
    if (cells.length < 2) {
      const m = line.match(/^(.{1,16}?)\s*역\s*[-–—:]\s*(.+)$/);
      if (m) cells = [m[1].trim(), m[2].trim()];
    }
    if (cells.length < 2) continue;

    const role = roleLabelOf(cells[0]);
    if (!role || known.has(role)) continue;   // 배역 칸이 배우 이름이면 배역이 아니다
    const names = cells.slice(1).join(' ').split(ACTOR_SPLIT).map((t) => t.trim()).filter(Boolean);
    /* 배역 칸 뒤에 `배우` 같은 머리글이 섞였으면 건너뛴다 */
    if (names.some((n) => ROLE_STOP.has(n.replace(/\s/g, '')))) continue;
    add(role, names);
  }

  const castRoles = {};
  const roles = [];
  for (const [role, actors] of map) {
    if (!actors.length) continue;
    castRoles[role] = actors;
    roles.push(role);
  }
  const total = roles.reduce((n, r) => n + castRoles[r].length, 0);
  const hitKnown = roles.some((r) => castRoles[r].some((n) => known.has(n)));
  /* 확실한 경우만 남긴다 — 배역 2개 이상, 또는 확인된 출연진 이름과 맞물린 1개 */
  if (roles.length >= 2 && total >= 2) return { roles, castRoles };
  if (roles.length === 1 && hitKnown) return { roles, castRoles };
  return { roles: [], castRoles: {} };
}

/* ── 공지 글 → 이벤트 ──────────────────────────────────────────────── */
function stripDateParts(text) {
  let out = String(text || '');
  for (const token of scanDateTokens(out).slice().reverse()) {
    out = out.slice(0, token.start) + ' ' + out.slice(token.end);
  }
  out = out.replace(/\(\s*[일월화수목금토](?:요일)?\s*\)/g, ' ');
  out = out.replace(/\s*[~∼〜]\s*/g, ' ').replace(/\s+/g, ' ');
  return out.replace(/\s*[-–—:·|~]+\s*$/g, '').replace(/^\s*[-–—:·|~]+\s*/, '').trim();
}

function tidyTitle(text) {
  let t = String(text || '').trim();
  if (!t) return '';
  t = t.replace(LEADING_EMOJI, '').replace(OCR_LABEL_SEP, '');
  t = t.replace(LEADING_EMOJI, '');
  t = t.replace(/^[\[【(（]\s*(공지|이벤트|EVENT|NOTICE|안내)\s*[\]】)）]\s*/i, '');
  t = t.replace(/[#＃]\S+/g, ' ');
  t = t.replace(/https?:\/\/\S+/g, ' ');
  t = stripDateParts(t);
  t = t.replace(/\s*[-–—:·|~]+\s*$/g, '').trim();
  t = t.replace(/^[\s\-–—:·|~]+/, '').trim();
  t = t.replace(/\s{2,}/g, ' ');
  /* 55차 — `크리스마스 특별 커튼콜: 이벤트 기간에 한해 …습니다.` 처럼
     콜론 뒤에 **설명 문장**이 붙은 OCR 줄은 앞의 제목만 남긴다 */
  const colon = t.match(/^(.{4,40}?)\s*[:：]\s*(.+)$/);
  if (colon && colon[2].length >= 12 && /(습니다|합니다|됩니다|입니다|해요|드립니다)[.!]?\s*$/.test(colon[2])) t = colon[1];
  return t.slice(0, 60).trim();
}

function firstUrl(text) {
  const m = String(text || '').match(/https?:\/\/[^\s<>"')\]]+/);
  return m ? m[0].replace(/[.,)]+$/, '') : '';
}

function placeFromLines(lines) {
  let place = '';
  let vendor = '';
  for (const line of lines) {
    const bare = String(line || '').replace(/^[-–—•·*]\s*/, '').trim();
    const labeled = bare.match(/^(?:장소|위치|장소\s*및\s*예매처|사용\s*장소|수령\s*장소)\s*[:：|]?\s*(.+)$/);
    const body = String(labeled ? labeled[1] : bare).replace(LEADING_EMOJI, '').trim();
    /* 55차 — `(매표소 운영 시간 : 공연 시작 1시간 전~…)` 같은 주의사항 문장을 장소로 읽던 것 */
    if (!labeled && (/^[(（\[]/.test(body) || /운영\s*시간|매표소\s*운영|공연\s*시작\s*\d/.test(body))) continue;
    if (!place && PLACE_WORDS.test(body) && body.length <= 60 && !EVENT_WORDS.test(body.replace(PLACE_WORDS_G, ' '))) {
      place = body.replace(/^(?:장소|위치)\s*[:：|]?\s*/, '').trim();
    }
    if (!vendor) {
      for (const [label, re] of VENDOR_WORDS) {
        if (re.test(line)) { vendor = label; break; }
      }
    }
  }
  if (place && vendor && !place.includes(vendor)) return `${place} · ${vendor}`;
  return place || vendor;
}

/* ── 날짜 + 회차 시각 나열 읽기 (55차) ───────────────────────────────
   `진행 공연 12.24(목) 20:00, 12.25(금) 15:00, 19:00, 12.26(토) 15:00`
   한 줄에서 **날짜마다 그 뒤에 붙은 회차 시각**을 묶어 돌려준다.
   날짜 토큰과 다음 날짜 토큰 사이만 보므로, 같은 줄이 아닌 주의사항
   (`공연 시작 1시간 전~`) 의 숫자가 섞이지 않는다. */
export function scanDateSlotGroups(raw) {
  const groups = [];
  for (const line of cleanText(raw).split('\n')) {
    if (isTicketNoticeLine(line)) continue;   // 70차 — 티켓오픈·취소마감 줄은 회차가 아니다
    const tokens = scanDateTokens(line);
    if (!tokens.length) continue;
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      const next = tokens[i + 1];
      const seg = line.slice(token.end, next ? next.start : line.length);
      /* 문장이 이어지면(`…습니다. 15:00`) 회차 목록이 아니다 — 마침표 뒤는 뺀다 */
      const stop = seg.search(/[.。]\s/);
      const body = stop > 0 ? seg.slice(0, stop) : seg;
      const times = [];
      for (const t of scanTimeTokens(body)) {
        const text = fmtTime(t.h, t.min);
        if (!times.some((x) => x.text === text)) times.push({ h: t.h, min: t.min, text });
      }
      if (!times.length) continue;
      groups.push({ token, times, line });
    }
  }
  return groups;
}

/**
 * 공지 글 / OCR 결과 → 이벤트 등록 폼에 채울 값.
 * @param {string} raw
 * @param {{baseYear?:number, periodStart?:string, periodEnd?:string, today?:string, venue?:string}} opts
 */
export function parseEventNoticeText(raw, opts = {}) {
  const lines = cleanLines(raw);
  const text = lines.join('\n');
  /* 70차 — 티켓오픈·예매안내·취소마감 줄의 날짜·시각은 이벤트 기간·시간이 아니다 */
  const dateLines = lines.filter((line) => !isTicketNoticeLine(line));
  const dateText = dateLines.join('\n');
  const ticketSkipped = dateLines.length !== lines.length;
  const warnings = [];
  const notes = [];
  const weekdayNotes = [];
  const noteWeekday = (resolved) => {
    if (resolved && resolved.note && !weekdayNotes.includes(resolved.note)) weekdayNotes.push(resolved.note);
  };
  const url = firstUrl(text);

  /* ── 55차 — 날짜마다 회차 시각이 나열된 공지 ──────────────────────
     `진행 공연 12.24(목) 20:00, 12.25(금) 15:00, 19:00, 12.26(토) 15:00`
     처럼 **날짜 + 그날의 회차 시각**이 이어지는 줄을 날짜별로 묶는다.
     17차까지는 시각이 2개 이상이면 무조건 `첫시각~끝시각`으로 뭉개
     (`20:00~15:00`) 날짜별 회차를 잃고, 종료일도 첫 날짜로 남았다. */
  const slotRows = [];
  for (const group of scanDateSlotGroups(dateText)) {
    const resolved = resolveDateWithNote(group.token, opts);
    noteWeekday(resolved);
    const iso = resolved.iso;
    if (!iso) continue;
    const hit = slotRows.find((r) => r.iso === iso);
    if (hit) {
      for (const t of group.times) if (!hit.times.includes(t.text)) hit.times.push(t.text);
      continue;
    }
    slotRows.push({ iso, m: group.token.m, d: group.token.d, times: group.times.map((t) => t.text) });
  }
  slotRows.sort((a, b) => a.iso.localeCompare(b.iso));
  const slotTimeCount = slotRows.reduce((n, r) => n + r.times.length, 0);
  /* 두 날짜 이상에 시각이 붙었거나, 하루에 시각이 둘 이상이면 날짜별 회차로 본다 */
  const useSlots = slotRows.length >= 2 || (slotRows.length === 1 && slotTimeCount >= 2);
  const slotTimeText = slotRows.map((r) => `${r.m}/${r.d} ${r.times.join(', ')}`).join(' · ');

  /* 기간 — 날짜가 가장 많이 나온 구간의 첫 범위를 쓴다 */
  const range = findDateRange(dateText);
  let dateStart = '';
  let dateEnd = '';
  /* 두 날짜를 `~`로 이은 **명시적 기간**이 있는지 (없으면 시작=끝으로 남는다) */
  const explicitRange = !!(range.start && range.end && range.end.start !== range.start.start);
  if (range.start) {
    const startRes = resolveDateWithNote(range.start, opts);
    const endRes = resolveDateWithNote(range.end, opts);
    noteWeekday(startRes);
    noteWeekday(endRes);
    dateStart = startRes.iso;
    dateEnd = endRes.iso;
    if (dateStart && dateEnd && dateEnd < dateStart) dateEnd = dateStart;
    notes.push(dateStart === dateEnd ? `날짜 ${dateStart}` : `기간 ${dateStart} ~ ${dateEnd}`);
    if (useSlots && !explicitRange) notes.pop();   // 아래에서 날짜별 회차로 다시 적는다
    if (range.list.length > 2 && !(useSlots && !explicitRange)) {
      const extra = range.list.slice(0, 8).map((t) => resolveDateWithNote(t, opts).iso).filter(Boolean);
      if (new Set(extra).size > 2) notes.push(`날짜가 여러 개예요(${extra.join(', ')}) — 기간으로 넣었으니 확인해 주세요.`);
    }
  } else {
    warnings.push('날짜를 찾지 못했어요.');
  }
  /* 명시적 기간 줄이 없고 날짜별 회차가 있으면 그 날짜들을 기간으로 쓴다 (55차) */
  if (useSlots && !explicitRange) {
    dateStart = slotRows[0].iso;
    dateEnd = slotRows[slotRows.length - 1].iso;
    notes.push(dateStart === dateEnd ? `날짜 ${dateStart}` : `날짜별 회차 ${dateStart} ~ ${dateEnd}`);
  }

  /* 시간 — 날짜 부분을 지운 글에서 찾는다 (12/15의 15를 시각으로 읽지 않게).
     55차 — 날짜별 회차로 읽혔으면 그 값을 그대로 쓴다. */
  const textNoDates = stripDateParts(dateText);
  const times = useSlots ? [] : scanTimeTokens(textNoDates);
  let timeText = '';
  if (useSlots) {
    timeText = slotTimeText;
  } else if (times.length >= 2) {
    /* `15:00, 19:00` 처럼 쉼표로 이어졌으면 목록, `11:00~14:00` 이면 범위 */
    const gap = textNoDates.slice(times[0].end, times[1].start);
    timeText = /^\s*[,，]\s*$/.test(gap)
      ? times.map((t) => fmtTime(t.h, t.min)).join(', ')
      : `${fmtTime(times[0].h, times[0].min)}~${fmtTime(times[times.length - 1].h, times[times.length - 1].min)}`;
  } else if (times.length === 1) {
    const before = textNoDates.slice(Math.max(0, times[0].start - 3), times[0].start);
    const after = textNoDates.slice(times[0].end, times[0].end + 4);
    if (/[~∼〜]/.test(after) || /까지/.test(after)) timeText = `${fmtTime(times[0].h, times[0].min)}~`;
    else if (/[~∼〜]|부터|이후/.test(before)) timeText = `~${fmtTime(times[0].h, times[0].min)}`;
    else timeText = fmtTime(times[0].h, times[0].min);
  }
  if (timeText) notes.push(`시간 ${timeText}`);

  /* 제목 — 날짜·인사말·링크를 뺀 줄 중 이벤트다운 줄을 먼저 고른다 */
  let title = '';
  const candidates = lines
    .filter((line) => !/^https?:\/\//i.test(line))
    .filter((line) => !/^[#＃]/.test(line))
    .filter((line) => !GREETING.test(line.replace(OCR_LABEL_SEP, '')))
    .filter((line) => line.length >= 2 && line.length <= 80);
  for (const line of candidates) {
    const cleaned = stripDateParts(line.replace(/https?:\/\/\S+/g, ' '));
    if (!cleaned) continue;
    if (EVENT_WORDS.test(cleaned) && !LABEL_TAIL.test(cleaned)) { title = tidyTitle(line); break; }
  }
  if (!title) {
    for (const line of candidates) {
      const cleaned = stripDateParts(line.replace(/https?:\/\/\S+/g, ' '));
      if (cleaned.length >= 2 && !HEADER_WORDS.test(cleaned) && !/^[·▪-]?\s*(문의|주최|주관|대상|혜택|기간)/.test(cleaned)) {
        title = tidyTitle(line);
        break;
      }
    }
  }
  if (!title) warnings.push('이벤트 이름을 찾지 못했어요. 직접 입력해 주세요.');

  const place = placeFromLines(lines) || String(opts.venue || '');
  if (place) notes.push(`장소 ${place}`);
  if (ticketSkipped) notes.push('티켓오픈·예매안내 줄의 날짜는 기간에서 뺐어요.');
  for (const line of weekdayNotes.slice(0, 3)) if (!warnings.includes(line)) warnings.push(line);

  /* 요약 — 제목 줄과 링크를 뺀 나머지 */
  const titleLineIndex = lines.findIndex((line) => tidyTitle(line) === title);
  const descLines = lines
    .filter((line, i) => i !== titleLineIndex)
    .filter((line) => !/^https?:\/\//i.test(line))
    .map((line) => line.replace(/^[-–—•·]\s*/, '').trim())
    .filter(Boolean);
  const desc = descLines.join(' ').slice(0, 1000).trim();

  return {
    title,
    dateStart,
    dateEnd: dateEnd && dateEnd !== dateStart ? dateEnd : '',
    timeText,
    place,
    desc,
    url,
    notes,
    warnings,
  };
}

/* ── 캐스팅 스케줄 글 → 회차 목록 ──────────────────────────────────── */
function lineLooksLikeHeader(line) {
  const parts = String(line || '').split(/\s*[|·]\s*|\s{2,}/).map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return false;
  return parts.every((p) => HEADER_WORDS.test(p) || /^[가-힣]{2,5}$/.test(p)) && parts.some((p) => HEADER_WORDS.test(p));
}

/**
 * 캐스팅표/스케줄 글 → [{date, time, cast, unmatched}]
 * 한 줄에 `12/15(화) 20:00 원종환, 박민성` 처럼 와도 되고,
 * 표를 복사해 한 칸씩 줄로 내려온 글(날짜 / 요일 / 시간 / 이름들)도 읽는다.
 */
export function parseCastSchedule(raw, opts = {}) {
  const castNames = (opts.castNames || []).map((n) => String(n || '').trim()).filter(Boolean);
  const lines = cleanLines(raw);
  const warnings = [];
  const weekdayNotes = [];
  const noteWeekday = (resolved) => {
    if (resolved && resolved.note && !weekdayNotes.includes(resolved.note)) weekdayNotes.push(resolved.note);
  };
  let ticketSkipped = 0;
  const rows = [];
  let monthHint = null;
  let pending = null;      // { date, cast:[], unmatched:[] }
  let current = null;      // 마지막으로 만든 row (이름이 뒤따라오면 채운다)

  const pushRow = (date, time, cast, unmatched) => {
    if (!date || !time) return null;
    const row = { date, time, cast: cast.slice(), unmatched: unmatched.slice() };
    rows.push(row);
    return row;
  };
  const flushPending = () => {
    if (!pending) return;
    if (pending.date && pending.cast.length) {
      warnings.push(`${pending.date} 회차에 시간이 없어 건너뛰었어요.`);
    }
    pending = null;
  };

  for (const rawLine of lines) {
    let line = rawLine.replace(/^[•·▶■◆*-]\s*/, '').trim();
    if (!line) continue;
    if (HEADER_WORDS.test(line) || lineLooksLikeHeader(line)) continue;
    /* 70차 — `티켓오픈 1/5(화) 14:00` · `취소마감 1/10 17:00` 은 회차가 아니다 */
    if (isTicketNoticeLine(line)) { ticketSkipped += 1; continue; }
    const monthOnly = line.match(RE_MONTH_ONLY);
    if (monthOnly && !scanDateTokens(line).length) { monthHint = Number(monthOnly[1]); continue; }
    if (/^(출연진|출연|배우|캐스팅)\s*[:：]?$/.test(line)) continue;

    const dateTokens = scanDateTokens(line);
    const times = scanTimeTokens(line);

    if (dateTokens.length) {
      flushPending();
      const dateToken = dateTokens[0];
      if (!dateToken.y && dateToken.m == null && monthHint) dateToken.m = monthHint;
      if (!dateToken.y && monthHint && !dateToken.m) dateToken.m = monthHint;
      const resolved = resolveDateWithNote(dateToken, { ...opts, baseYear: opts.baseYear });
      noteWeekday(resolved);
      const date = resolved.iso;
      /* 날짜·시간 글자를 지우고 남은 글에서 이름을 뽑는다.
         글자 수를 그대로 두고 지워야 뒤에 오는 시각 위치가 어긋나지 않는다. */
      let rest = line;
      const blank = (start, end) => { rest = rest.slice(0, start) + ' '.repeat(Math.max(0, end - start)) + rest.slice(end); };
      for (const t of dateTokens) blank(t.start, t.end);
      for (const t of times) blank(t.start, t.end);
      rest = rest.replace(/\([일월화수목금토](요일)?\)/g, ' ').replace(/^[-–—:·|)\s]+/, ' ').trim();
      const found = extractCastNames(rest, castNames);

      if (!date) {
        warnings.push(`날짜를 읽지 못한 줄: ${rawLine.slice(0, 40)}`);
        continue;
      }
      if (times.length) {
        const uniqueTimes = [];
        for (const t of times) {
          const h = inferHour(t.h, t.marked, opts.timeHint);
          const hhmm = fmtTime(h, t.min);
          if (!uniqueTimes.includes(hhmm)) uniqueTimes.push(hhmm);
        }
        let next = null;
        for (const hhmm of uniqueTimes) {
          next = pushRow(date, hhmm, found.cast, found.unmatched);
        }
        current = next;
      } else {
        pending = { date, cast: found.cast, unmatched: found.unmatched };
        current = null;
      }
      continue;
    }

    if (times.length) {
      if (!pending) {
        /* 날짜 없이 시간만 있는 줄 — 바로 앞 회차에 시간이 하나 더 붙은 경우(15:00 / 19:00) */
        if (current) {
          let rest = line;
          for (const t of times.slice().reverse()) rest = rest.slice(0, t.start) + ' ' + rest.slice(t.end);
          const found = extractCastNames(rest, castNames);
          for (const t of times) {
            const hhmm = fmtTime(inferHour(t.h, t.marked, opts.timeHint), t.min);
            if (rows.some((r) => r.date === current.date && r.time === hhmm)) continue;
            const row = pushRow(current.date, hhmm, found.cast.length ? found.cast : current.cast,
              found.cast.length ? found.unmatched : current.unmatched);
            if (row) current = row;
          }
          continue;
        }
        warnings.push(`날짜 없이 시간만 있는 줄을 건너뛰었어요: ${rawLine.slice(0, 30)}`);
        continue;
      }
      const found = extractCastNames(line.replace(/\d{1,2}\s*[:：]\s*\d{2}/g, ' '), castNames);
      for (const t of times) {
        const hhmm = fmtTime(inferHour(t.h, t.marked, opts.timeHint), t.min);
        current = pushRow(pending.date, hhmm, found.cast.length ? found.cast : pending.cast,
          found.cast.length ? found.unmatched : pending.unmatched);
      }
      pending = null;
      continue;
    }

    /* 이름만 있는 줄 — 아직 이름이 없는 회차에 붙인다 */
    const found = extractCastNames(line, castNames);
    if (!found.cast.length && !found.unmatched.length) continue;
    if (current && !current.cast.length) {
      current.cast = found.cast;
      current.unmatched = found.unmatched;
    } else if (pending && !pending.cast.length) {
      pending.cast = found.cast;
      pending.unmatched = found.unmatched;
    } else if (current && found.cast.length) {
      for (const name of found.cast) if (!current.cast.includes(name)) current.cast.push(name);
      for (const name of found.unmatched) if (!current.unmatched.includes(name)) current.unmatched.push(name);
    } else if (!current && !pending && found.cast.length) {
      warnings.push(`날짜를 알 수 없는 출연진 줄: ${rawLine.slice(0, 30)}`);
    }
  }
  flushPending();
  if (ticketSkipped) warnings.push('티켓오픈·예매안내 줄은 회차에서 뺐어요.');
  for (const note of weekdayNotes.slice(0, 3)) if (!warnings.includes(note)) warnings.push(note);

  /* 같은 날짜·시간이 두 번 나오면 하나로 합친다 */
  const map = new Map();
  for (const row of rows) {
    const key = `${row.date} ${row.time}`;
    const prev = map.get(key);
    if (!prev) { map.set(key, row); continue; }
    for (const name of row.cast) if (!prev.cast.includes(name)) prev.cast.push(name);
    for (const name of row.unmatched) if (!prev.unmatched.includes(name)) prev.unmatched.push(name);
  }
  const out = Array.from(map.values()).sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  if (!out.length && lines.length) warnings.push('회차를 찾지 못했어요. 날짜와 시간이 한 줄에 있는지 확인해 주세요.');

  const unmatchedAll = [];
  for (const row of out) for (const n of row.unmatched) if (!unmatchedAll.includes(n)) unmatchedAll.push(n);
  /* 31차 — 같은 글에 배역 칸이 있으면 배역별 배우도 함께 돌려준다 */
  const roleData = parseCastRoles(raw, { castNames });
  return { rows: out, warnings, unmatched: unmatchedAll, roles: roleData.roles, castRoles: roleData.castRoles };
}

/* ── 58차 — 공지 글 → 선택 목록에 올릴 이벤트·회차 ────────────────────
   ✨ 공지 자동 찾기의 2번(개별 공지)에서 **중계 서버 없이**(또는 서버 판독이
   비었을 때) 앱이 직접 만든다. 카톡·포스터형 공지는
     `진행 공연 12.24(목) 20:00, 12.25(금) 15:00, 19:00, 12.26(토) 15:00`
   처럼 **한 줄에 날짜별 회차**가 나열되는 경우가 많다. 그 줄은 날짜마다 붙은
   시각만 그 날짜로 묶고, 이벤트 이름 줄에는 가장 가까운 기간을 붙인다.
   확실하지 않은 값은 만들지 않고 warnings 로 넘긴다(사용자가 보고 고른다).
   @param {string} raw 공지 글(붙여넣은 글·OCR 글·이미지에서 옮긴 글)
   @param {{baseYear?:number, periodStart?:string, periodEnd?:string, castNames?:string[]}} opts
   @returns {{events:Array, performances:Array, warnings:string[]}}
*/
export function parseNoticeRows(raw, opts = {}) {
  const lines = cleanLines(raw);
  const text = lines.join('\n');
  const warnings = [];
  const baseYear = Number(String(opts.periodStart || '').slice(0, 4)) || new Date().getFullYear();
  const ctx = { ...opts, baseYear };
  const periodStart = String(opts.periodStart || '');
  const periodEnd = String(opts.periodEnd || '');
  const inPeriod = (iso) => !iso || !(periodStart && periodEnd) || (iso >= periodStart && iso <= periodEnd);

  /* ① 한 줄에 날짜 + 그날의 회차 시각이 나열된 줄 */
  const performances = [];
  const seenPerf = new Set();
  const slotDates = [];
  const weekdayNotes = [];
  const noteWeekday = (resolved) => {
    if (resolved && resolved.note && !weekdayNotes.includes(resolved.note)) weekdayNotes.push(resolved.note);
  };
  for (const group of scanDateSlotGroups(text)) {
    const resolved = resolveDateWithNote(group.token, ctx);
    noteWeekday(resolved);
    const iso = resolved.iso;
    if (!iso || !inPeriod(iso)) continue;
    if (!slotDates.includes(iso)) slotDates.push(iso);
    for (const t of group.times) {
      const key = `${iso}|${t.text}`;
      if (seenPerf.has(key)) continue;
      seenPerf.add(key);
      performances.push({ date: iso, time: t.text, cast: [] });
    }
  }

  /* ② 표·캐스팅표 꼴 줄(한 줄에 날짜 하나 + 시각) — ①에서 못 잡은 날짜만 */
  const table = parseCastSchedule(text, { ...ctx, castNames: opts.castNames });
  for (const row of table.rows || []) {
    if (!row || !row.date || !row.time) continue;
    if (slotDates.includes(row.date)) continue;
    if (!inPeriod(row.date)) continue;
    const key = `${row.date}|${row.time}`;
    if (seenPerf.has(key)) continue;
    seenPerf.add(key);
    performances.push({ date: row.date, time: row.time, cast: Array.isArray(row.cast) ? row.cast : [] });
  }
  performances.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));

  /* ③ 이벤트 이름 줄 — 줄마다 가장 가까운 기간(날짜 범위)을 붙인다 */
  const ranges = [];
  lines.forEach((line, i) => {
    const tokens = scanDateTokens(line);
    if (tokens.length >= 2) {
      const fromRes = resolveDateWithNote(tokens[0], ctx);
      const toRes = resolveDateWithNote(tokens[tokens.length - 1], ctx);
      noteWeekday(fromRes);
      noteWeekday(toRes);
      const from = fromRes.iso;
      const to = toRes.iso;
      if (from) ranges.push({ at: i, start: from, end: to && to > from ? to : '' });
    } else if (tokens.length === 1 && /[~∼〜]|부터|까지|기간/.test(line)) {
      const resolved = resolveDateWithNote(tokens[0], ctx);
      noteWeekday(resolved);
      const iso = resolved.iso;
      if (iso) ranges.push({ at: i, start: iso, end: '' });
    }
  });
  const nearestRange = (at) => {
    let best = null;
    for (const r of ranges) {
      const gap = Math.abs(r.at - at);
      if (gap > 10) continue;
      if (!best || gap < best.gap) best = { ...r, gap };
    }
    return best;
  };

  const events = [];
  const seenEvent = new Set();
  lines.forEach((line, i) => {
    const src = String(line || '');
    if (!src || /^https?:\/\//i.test(src)) return;
    if (/^[·•▪‣◦✓✔☑]\s*/.test(src)) return;                       // 목록·체크 항목은 이벤트 이름이 아니다
    if (/(습니다|합니다|됩니다|입니다|해요|드립니다|있습니다|주세요|바랍니다)\s*[.!]?$/.test(src)) return;  // 설명 문장
    if (GREETING.test(src.replace(OCR_LABEL_SEP, ''))) return;
    if (!EVENT_WORDS.test(src)) return;
    const title = tidyTitle(src);
    if (!title || title.length < 2) return;
    if (/^(기간|장소|일시|대상|내용|문의|주최|주관)/.test(title)) return;
    const tokens = scanDateTokens(src);
    const own = tokens.length ? { start: resolveDate(tokens[0], ctx), end: '' } : nearestRange(i);
    if (!own || !own.start) return;
    if (!inPeriod(own.start)) return;
    const key = `${own.start}|${title}`;
    if (seenEvent.has(key)) return;
    seenEvent.add(key);
    const times = scanTimeTokens(src).map((t) => fmtTime(t.h, t.min));
    events.push({
      title,
      dateStart: own.start,
      dateEnd: own.end && own.end > own.start ? own.end : '',
      timeText: times.length ? times.join(', ') : '',
      place: '',
      desc: '',
      url: '',
      confidence: 'low',
    });
  });

  if (!performances.length) warnings.push('글에서 날짜·시간이 함께 있는 회차를 찾지 못했어요.');
  if (!events.length) warnings.push('글에서 이벤트 이름을 찾지 못했어요.');
  for (const note of weekdayNotes.slice(0, 3)) if (!warnings.includes(note)) warnings.push(note);
  return { events: events.slice(0, 30), performances: performances.slice(0, 60), warnings };
}

/* ── 이 공지가 이 작품 것인지 검증 (17차 수정) ──────────────────────
   공지 링크·붙여넣기 글·OCR 글은 **다른 작품의 공지**일 수 있다. 예전에는
   확인 없이 그대로 폼에 채워 엉뚱한 작품에 이벤트가 붙었다. 여기서는 글자와
   링크 주소만 보고 판정한다(DOM·네트워크·저장소 없음 — 그래서 단위 검증이 쉽다).

     · 공지에 내 작품 제목/별칭이 있으면            → 통과(ok)
     · 없는데 다른 작품 이름이 또렷이 있으면        → other_show (자동 채우기 차단)
     · 링크 URL 의 @계정이 다른 작품 공식 계정뿐이면 → other_show
     · 날짜가 공연 기간 밖이면                      → out_of_period (확인 후 적용)
     · 아무 단서도 없으면                           → uncertain (부드러운 안내)

   부르는 쪽(app.js)은 `level: 'block'` 이면 폼 칸을 건드리지 않고
   `그래도 채우기` 버튼을 띄운다. */
const MATCH_CACHE = new Map();

function looseOf(text) {
  const key = String(text == null ? '' : text);
  if (MATCH_CACHE.has(key)) return MATCH_CACHE.get(key);
  const out = key
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
  if (MATCH_CACHE.size > 4000) MATCH_CACHE.clear();
  MATCH_CACHE.set(key, out);
  return out;
}

function escapeRe(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* 이름을 띄어쓰기 무관하게 찾는 정규식 조각 — `브로큰 넘버스` ↔ `브로큰넘버스` */
function looseNameRegex(name) {
  return String(name).trim().split(/\s+/).map(escapeRe).join('\\s*');
}

/* 낱말 경계까지 맞는 등장 — 두 글자 이름(`햄릿`)을 아무 글자 안에서나 잡지 않으려고 쓴다 */
function strongMention(text, name) {
  const body = looseNameRegex(name);
  if (!body) return false;
  const bounded = new RegExp(`(^|[^\\p{L}\\p{N}])${body}(?=$|[^\\p{L}\\p{N}])`, 'iu');
  if (bounded.test(text)) return true;
  /* `<작품명>` · `[작품명]` · `#작품명` 처럼 확실히 이름으로 적힌 자리 */
  const wrapped = new RegExp(`[<〈《\\[(【'\"]\\s*${body}\\s*[>〉》)】\\]'\"]|#${body}`, 'iu');
  return wrapped.test(text);
}

/** 글 안에 이 이름이 있는가. 세 글자 이상은 그대로, 두 글자는 낱말로 선명할 때만 인정. */
function mentionOf(text, looseText, name) {
  const loose = looseOf(name);
  if (loose.length < 2) return false;
  if (!looseText.includes(loose)) return false;
  if (loose.length >= 3) return true;
  return strongMention(text, name);
}

/* 괄호 부제를 뗀 제목 — 카탈로그의 bareTitle 과 같은 목적(여기서는 느슨하게) */
function withoutParens(text) {
  return String(text == null ? '' : text).replace(/[(（\[{【][^)）\]}】]*[)）\]}】]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** 작품을 가리키는 이름들 — 제목·괄호 뗀 제목·짧은 제목·별칭 */
function showNames(show) {
  const out = [];
  const add = (v) => {
    const s = String(v == null ? '' : v).trim();
    if (s && !out.includes(s)) out.push(s);
  };
  const s = show || {};
  add(s.title);
  add(withoutParens(s.title));
  add(s.shortTitle);
  for (const alias of Array.isArray(s.aliases) ? s.aliases : []) add(alias);
  return out;
}

/* 같은 작품인가 — id·slug·제목(괄호 부제 무시)으로 본다 */
function isSameShow(a, b) {
  if (!a || !b) return false;
  if (a.id && b.id && a.id === b.id) return true;
  if (a.catalogSlug && b.catalogSlug && a.catalogSlug === b.catalogSlug) return true;
  const la = looseOf(withoutParens(a.title));
  const lb = looseOf(withoutParens(b.title));
  if (la && la === lb) return true;
  return false;
}

/* 링크 주소에서 @계정을 뽑는다 (x.com/intra_official, instagram.com/intra.official …) */
const RESERVED_HANDLES = new Set(['i', 'intent', 'home', 'search', 'hashtag', 'explore', 'share', 'status', 'statuses', 'settings', 'notifications', 'messages', 'compose', 'login', 'signup', 'tos', 'privacy', 'about', 'download', 'help', 'en', 'ko', 'kr', 'user', 'users', 'p', 'reel', 'reels', 'stories', 'tv', 'watch', 'shorts', 'channel', 'c', 'book', 'booking', 'ticket', 'tickets', 'notice', 'event']);
const HANDLE_HOSTS = /^(x\.com|twitter\.com|instagram\.com|threads\.net|threads\.com|youtube\.com|youtu\.be|tiktok\.com|facebook\.com|m\.me|t\.me)$/;

function accountOfUrl(raw) {
  const text = String(raw == null ? '' : raw).trim();
  if (!text) return '';
  /* DOM 의 URL 객체 없이 읽는다 — node·QuickJS 같은 검증 환경에서도 같은 결과 */
  const m = /^(?:[a-z][a-z0-9+.\-]*:)?(?:\/\/)?([^\/?#\s]+)([^?#\s]*)/i.exec(text);
  if (!m) return '';
  const host = String(m[1])
    .toLowerCase()
    .replace(/^[^@]*@/, '')
    .replace(/:\d+$/, '')
    .replace(/^(www|m|mobile)\./, '');
  if (!host.includes('.')) return '';
  const segs = String(m[2] || '').split('/').filter(Boolean).map((s) => {
    try { return decodeURIComponent(s); } catch (_) { return s; }
  });
  if (!segs.length) return '';
  const first = segs[0];
  if (!/^@?[A-Za-z0-9._]{2,40}$/.test(first)) return '';
  const handle = first.replace(/^@/, '').toLowerCase();
  if (RESERVED_HANDLES.has(handle)) return '';
  /* 계정 주소를 쓰는 사이트가 아니면 경로 첫 칸이 `@handle` 일 때만 계정으로 본다 */
  if (!HANDLE_HOSTS.test(host) && !/^@/.test(first)) return '';
  return handle;
}

function accountKey(handle) {
  return String(handle || '').toLowerCase().replace(/[._]/g, '');
}

/** 작품의 공식 링크들에 등록된 @계정 (비교용 키) */
function accountsOfShow(show) {
  const out = new Set();
  for (const link of Array.isArray(show && show.officialLinks) ? show.officialLinks : []) {
    const url = typeof link === 'string' ? link : (link && link.url);
    const handle = accountOfUrl(url);
    if (handle) out.add(accountKey(handle));
  }
  return out;
}

function shiftISO(iso, days) {
  const d = parseISO(iso);
  if (!d) return '';
  d.setDate(d.getDate() + days);
  return isoOf(d);
}

const dotDate = (iso) => String(iso || '').replace(/-/g, '.');

/** 글에서 뽑은 날짜(없으면 빈 배열) — 공연 기간 안에서 해를 고른다 */
function datesFromNotice(text, show) {
  const clean = cleanText(text);
  const range = findDateRange(clean);
  const ctx = { periodStart: show && show.periodStart, periodEnd: show && show.periodEnd };
  const out = [];
  for (const token of [range.start, range.end]) {
    if (!token) continue;
    const iso = resolveDate(token, ctx);
    if (iso && !out.includes(iso)) out.push(iso);
  }
  return out.sort();
}

/**
 * 공지 글·링크가 이 작품 것인지 검증한다.
 * @param {string} text 공지 원문(붙여넣기·OCR·링크 본문)
 * @param {object} show 현재 보고 있는 작품 ({ title, subtitle, aliases, periodStart, periodEnd, officialLinks })
 * @param {{url?:string, catalogShows?:Array, dates?:string[], quietUncertain?:boolean}} opts
 * @returns {{
 *   ok: boolean, level: 'ok'|'warn'|'block', mismatch: ''|'uncertain'|'other_show'|'out_of_period',
 *   matchedTitle: string, detectedTitle: string, detectedName: string, account: string,
 *   dateRange: {start:string,end:string}|null, message: string, reasons: string[]
 * }}
 */
export function validateNoticeForShow(text, show, opts = {}) {
  const self = show || {};
  const raw = String(text == null ? '' : text);
  const catalogShows = Array.isArray(opts.catalogShows) ? opts.catalogShows : [];
  const reasons = [];
  const out = {
    ok: true,
    level: 'ok',
    mismatch: '',
    matchedTitle: '',
    detectedTitle: '',
    detectedName: '',
    account: '',
    dateRange: null,
    message: '',
    reasons,
  };
  if (!raw.trim() && !opts.url) {
    out.ok = false;
    out.mismatch = 'uncertain';
    out.message = '검증할 공지 글이 비어 있어요.';
    return out;
  }

  /* 링크 주소는 글에 박혀 있을 수도 있다 */
  const url = String(opts.url || '').trim() || firstUrl(cleanText(raw));
  const body = raw.replace(/https?:\/\/\S+/gi, ' ');
  const looseText = looseOf(body);
  const myNames = showNames(self);

  /* 1) 내 작품 이름이 글에 있는가 */
  for (const name of myNames) {
    if (mentionOf(body, looseText, name)) { out.matchedTitle = name; break; }
  }
  if (out.matchedTitle) reasons.push(`공지에 '${out.matchedTitle}' 이름이 있어요.`);

  /* 2) 링크 URL 의 @계정 */
  const handle = accountOfUrl(url);
  out.account = handle;
  const myAccounts = accountsOfShow(self);
  const accountIsMine = !!handle && myAccounts.has(accountKey(handle));

  /* 3) 다른 작품 — 이름이 또렷이 나오거나, 링크 계정이 그 작품 공식 계정뿐일 때 */
  let other = null;
  const otherAccounts = new Map();   // 계정 키 → 작품 제목
  const needAccounts = !!handle && !accountIsMine;
  const myNameKeys = new Set(myNames.map((n) => looseOf(n)));
  for (const cand of catalogShows) {
    if (!cand || typeof cand !== 'object') continue;
    if (isSameShow(cand, self)) continue;
    const candNames = showNames(cand);
    /* 이 작품 이름을 그대로 담고 있는 중복 항목은 다른 작품으로 보지 않는다 */
    if (candNames.some((n) => myNameKeys.has(looseOf(n)))) continue;
    if (!other) {
      for (const name of candNames) {
        if (mentionOf(body, looseText, name)) { other = { show: cand, name }; break; }
      }
    }
    if (needAccounts) {
      for (const key of accountsOfShow(cand)) if (!otherAccounts.has(key)) otherAccounts.set(key, cand.title);
    }
  }

  let accountOtherTitle = '';
  if (handle && !accountIsMine) {
    const key = accountKey(handle);
    if (otherAccounts.has(key)) accountOtherTitle = otherAccounts.get(key);
  } else if (handle && accountIsMine) {
    reasons.push(`링크 계정(@${handle})이 이 작품 공식 링크예요.`);
  }

  if (!out.matchedTitle) {
    if (other) {
      out.mismatch = 'other_show';
      out.detectedName = other.name;
      out.detectedTitle = other.show.title || other.name;
      reasons.push(`공지에 다른 작품 '${out.detectedTitle}' 이름이 있어요(${other.name}).`);
    } else if (accountOtherTitle) {
      out.mismatch = 'other_show';
      out.detectedTitle = accountOtherTitle;
      reasons.push(`링크 계정(@${handle})이 '${accountOtherTitle}' 공식 링크예요.`);
    }
  } else if (other && accountOtherTitle) {
    /* 내 이름도 있고 다른 작품 계정도 있으면 링크 쪽을 더 믿는다 */
    out.mismatch = 'other_show';
    out.detectedTitle = accountOtherTitle;
    reasons.push(`링크 계정(@${handle})이 '${accountOtherTitle}' 공식 링크예요.`);
  } else if (accountOtherTitle) {
    /* 내 이름이 글에 있어도 링크가 다른 작품 공식 계정이면 그쪽을 믿는다 */
    out.mismatch = 'other_show';
    out.detectedTitle = accountOtherTitle;
    reasons.push(`링크 계정(@${handle})이 '${accountOtherTitle}' 공식 링크예요.`);
  }

  if (out.mismatch === 'other_show') {
    out.ok = false;
    out.level = 'block';
    const who = out.detectedTitle || '다른 작품';
    out.message = `⚠️ 이 공지는 '${who}' 등 다른 공연 공지일 수 있어요. 현재 작품(${self.title || '이 작품'})이 맞는지 확인해 주세요.`;
  }

  /* 4) 기간 — 공지 날짜가 공연 기간 밖인가 */
  const ps = String(self.periodStart || '');
  const pe = String(self.periodEnd || '');
  const dates = (Array.isArray(opts.dates) ? opts.dates : datesFromNotice(raw, self))
    .map(String).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  if (dates.length) out.dateRange = { start: dates[0], end: dates[dates.length - 1] };
  if (dates.length && ps && pe) {
    const early = shiftISO(ps, -30);
    const first = dates[0];
    const last = dates[dates.length - 1];
    if ((early && first < early) || last > pe) {
      reasons.push(`공지 날짜 ${dotDate(first)}~${dotDate(last)} 가 공연 기간 ${dotDate(ps)}~${dotDate(pe)} 밖이에요.`);
      if (!out.mismatch) {
        out.mismatch = 'out_of_period';
        out.level = 'block';
        out.ok = false;
        out.message = `⚠️ 공지 날짜(${dotDate(first)}${last !== first ? `~${dotDate(last)}` : ''})가 이 작품 공연 기간(${dotDate(ps)} ~ ${dotDate(pe)}) 밖이에요. 다른 공연 공지인지 확인해 주세요.`;
      }
    }
  }

  /* 5) 단서가 하나도 없으면 — 부드럽게 한 번만 확인 */
  if (!out.mismatch && !out.matchedTitle && !accountIsMine) {
    out.mismatch = 'uncertain';
    reasons.push(`공지에서 '${self.title || '이 작품'}' 이름을 찾지 못했어요.`);
    if (opts.quietUncertain) {
      out.level = 'ok';
      out.ok = true;
    } else {
      out.level = 'warn';
      out.ok = true;
      out.message = `공지에서 '${self.title || '이 작품'}' 이름을 찾지 못했어요. 다른 공연 공지가 아닌지 한 번만 확인해 주세요.`;
    }
  } else if (!out.mismatch && !out.matchedTitle && accountIsMine) {
    reasons.push(`링크 계정(@${handle})이 이 작품 공식 링크라 이 작품 공지로 봐요.`);
  }

  return out;
}

export const __test = { normName, editDistance, inferHour, tidyTitle, placeFromLines, looksLikeName, looseOf, accountOfUrl, showNames, resolveDateWithNote, isTicketNoticeLine };
