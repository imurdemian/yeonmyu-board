/* =========================================================================
   연뮤 정산판 v2 · 56차 — 친구 관극 일정 공유 (순수 함수)
   -------------------------------------------------------------------------
   친구와 나눌 **관극 일정만** 골라 내는 곳입니다. 화면·저장소·DOM 을 모르는
   순수 함수라 그대로 시험할 수 있고(`test/friends-unit.html`), 중계 서버
   (`worker/src/index.js`)도 **같은 규칙**으로 한 번 더 정제합니다(이중 정제).

   공유하는 것 — date · time · showId · showTitle · status
   공유하지 않는 것 — 예매번호·예매자·결제금액·좌석·내역서/좌석표 이미지·후기·메모
   (`status` 가 `planned`(관람 예정) · `booked`(실예매) 인 일정만 담는다.
    `transfer`(양도·양수·나눔)는 관극 일정이 아니라 뺀다.)

   contentHash 는 「보낼 내용이 지난번과 같은가」만 보는 값입니다. 같으면 서버에
   쓰지 않아 Cloudflare D1 무료 쓰기 한도(하루 10만)를 아낍니다.
   ========================================================================= */

export const FRIEND_STATUSES = ['planned', 'booked'];
export const FRIEND_MAX_EVENTS = 400;
export const FRIEND_NICK_MAX = 24;
export const FRIEND_SHOW_ID_MAX = 80;
export const FRIEND_SHOW_TITLE_MAX = 120;
/* 공유 코드는 서버가 14자(영문 대문자·숫자, 0·O·1·I 같은 헷갈리는 글자 제외)로
   발급한다. 붙여넣을 때 소문자·공백·하이픈이 섞여도 받아 준다. */
export const FRIEND_CODE_RE = /^[A-Z0-9]{8,24}$/;

export const FRIEND_COLORS = [
  { key: 'mint', label: '민트', hex: '#0f9d8f' },
  { key: 'coral', label: '코랄', hex: '#e2603f' },
  { key: 'violet', label: '보라', hex: '#7b5cd6' },
  { key: 'amber', label: '노랑', hex: '#c08a12' },
  { key: 'sky', label: '하늘', hex: '#2f7dd1' },
  { key: 'rose', label: '분홍', hex: '#d1478c' },
];

export function friendColorHex(keyOrHex) {
  const raw = String(keyOrHex || '').trim();
  const hit = FRIEND_COLORS.find((c) => c.key === raw);
  if (hit) return hit.hex;
  if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toLowerCase();
  return FRIEND_COLORS[0].hex;
}

export function normFriendCode(value) {
  return String(value == null ? '' : value).replace(/[\s-]/g, '').toUpperCase();
}

export function friendShareCodeValid(value) {
  return FRIEND_CODE_RE.test(normFriendCode(value));
}

const pad2 = (n) => String(n).padStart(2, '0');

/* `19:30` · `19시` 만 시각으로 읽는다 — 서버(`normTime`)와 같은 규칙. */
export function normFriendTime(value) {
  const s = String(value == null ? '' : value).trim();
  let m = /^(\d{1,2})\s*[:：]\s*(\d{2})$/.exec(s);
  if (m) {
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h <= 24 && min <= 59) return `${pad2(h)}:${pad2(min)}`;
    return '';
  }
  m = /^(\d{1,2})\s*시$/.exec(s);
  if (m) {
    const h = Number(m[1]);
    if (h <= 24) return `${pad2(h)}:00`;
  }
  return '';
}

export function isFriendDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return false;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return false;
  /* 2월 30일처럼 Date 가 다음 달로 넘겨 버리는 값은 받지 않는다 */
  return d.getUTCFullYear() === Number(m[1])
    && d.getUTCMonth() + 1 === Number(m[2])
    && d.getUTCDate() === Number(m[3]);
}

export function normFriendNickname(value) {
  return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, FRIEND_NICK_MAX);
}

/* 일정 정렬 기준 — 로케일(`localeCompare`)을 쓰지 않고 글자 코드로만 비교해
   브라우저와 중계 서버가 **같은 순서**를 만든다(해시가 갈리지 않게). */
export function friendEventKey(ev) {
  return `${ev.date} ${ev.time} ${ev.showTitle} ${ev.showId} ${ev.status}`;
}

function compareKey(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/**
 * 친구에게 보낼 일정만 남긴다(화이트리스트). 들어온 순서·중복과 무관하게
 * 같은 내용이면 항상 같은 배열이 나온다 — contentHash 가 흔들리지 않는다.
 */
export function sanitizeFriendEvents(events) {
  const out = [];
  const seen = new Set();
  if (!Array.isArray(events)) return out;
  for (const raw of events.slice(0, FRIEND_MAX_EVENTS)) {
    if (!raw || typeof raw !== 'object') continue;
    const date = String(raw.date == null ? '' : raw.date).trim();
    if (!isFriendDate(date)) continue;
    const status = String(raw.status == null ? '' : raw.status).trim();
    if (!FRIEND_STATUSES.includes(status)) continue;
    const ev = {
      date,
      time: normFriendTime(raw.time),
      showId: String(raw.showId == null ? '' : raw.showId).trim().slice(0, FRIEND_SHOW_ID_MAX),
      showTitle: String(raw.showTitle == null ? '' : raw.showTitle).trim().slice(0, FRIEND_SHOW_TITLE_MAX),
      status,
    };
    const key = friendEventKey(ev);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(ev);
  }
  out.sort((a, b) => compareKey(friendEventKey(a), friendEventKey(b)));
  return out;
}

/** 앱의 관극 기록 → 친구에게 보낼 일정 (예정·실예매만) */
export function friendEventsFromRecords(records, resolveShowId = null) {
  const list = Array.isArray(records) ? records : [];
  return sanitizeFriendEvents(list
    .filter((rec) => rec && rec.date && FRIEND_STATUSES.includes(String(rec.status || '')))
    .map((rec) => ({
      date: rec.date,
      time: rec.time,
      showId: (typeof resolveShowId === 'function' && resolveShowId(rec)) || rec.showId || '',
      showTitle: rec.showTitle || '',
      status: rec.status,
    })));
}

function bytesToHex(bytes) {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

/* crypto.subtle 이 없는 곳(http·아주 오래된 브라우저)에서도 «바뀌었는지»만
   알면 되므로 FNV-1a 두 갈래로 대신한다. 서버가 보내는 값과 모양이 달라도
   서버는 자기 해시를 다시 계산하므로 문제되지 않는다. */
function fallbackHash(text) {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return `fnv-${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

const hashText = async (text) => {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return bytesToHex(new Uint8Array(buf));
    }
  } catch (_) { /* 아래 대체 해시로 */ }
  return fallbackHash(text);
};

/** 보낼 내용(별명 + 일정)의 지문 — 서버 `friendContentHash` 와 같은 규칙 */
export async function friendContentHash(nickname, events) {
  const text = JSON.stringify({
    nickname: normFriendNickname(nickname),
    events: sanitizeFriendEvents(events),
  });
  return hashText(text);
}

/** 비밀 값(쓰기 키)의 SHA-256 — 서버는 이것만 저장한다 */
export async function friendSecretHash(secret) {
  return hashText(String(secret == null ? '' : secret));
}
