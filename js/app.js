/* =========================================================================
   연뮤 정산판 v2 — 화면 로직 (4단계)
   포스터 달력 · 예정/실예매 구분 · 관극 카드(캐보·후기·도장 적립) ·
   작품별 도장판 · 내역서 OCR 연동 · 설정/백업/복원
   ＋ 공연정보 페이지(이벤트 달력·출연진/페어 필터·회차→관람 예정 등록) ·
     공용 카탈로그 병합 · 공연 직접 등록/JSON 공유
   ＋ 지출 정산(기간·작품 필터, 양도/양수/나눔 규칙) · 공식 좌석배치도 마킹 ·
     정산 이미지(PNG) 생성·저장·공유
   ========================================================================= */

import * as db from './db.js';
import * as cat from './catalog.js';
import { layoutForVenue, seatKeysFor, seatLabel, rowText, layoutIndex, parseSeatText, setVenueCatalog, curvedSeats, gridSeats } from './seatmap.js';
import { fetchVenues, VENUES_PATH } from './venues.js';
import { drawSettlePNG, canvasToBlob } from './settle-png.js';
import { parseEventNoticeText, parseCastSchedule, parseCastRoles, parseNoticeRows, orderCastByRole, validateNoticeForShow } from './notice-parse.js';
import { FRIEND_COLORS, friendColorHex, friendContentHash, friendEventsFromRecords, friendShareCodeValid, normFriendCode, sanitizeFriendEvents } from './friends.js';
/* 70차 — 📋 요청함 카드(자동 후보 미리보기·출처 태그)는 화면 코드와 분리해 둔다 */
import { reqItemHTML, reqThumbHTML } from './req-inbox-view.js';

/* ── 작은 도우미 ──────────────────────────────────────────────────── */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const pad2 = (n) => String(n).padStart(2, '0');

const STATUS = {
  planned: { label: '관람 예정', emoji: '🗓️', cls: 'planned', desc: '티켓 없이 일정만' },
  booked: { label: '실예매', emoji: '🎫', cls: 'booked', desc: '예매 완료 · 내역서 있음' },
  transfer: { label: '양도·양수·나눔', emoji: '🤝', cls: 'transfer', desc: '주고받은 티켓' },
};
/* 112차 — 일정 종류 선택에서는 `양도·양수·나눔`을 뺐다(관람 예정 · 실예매만).
   좌석별 `[내 자리 | 양도 | 나눔]` 토글이 그 역할을 한다. 예전에 저장한 `status: 'transfer'`
   기록은 STATUS.transfer 로 그대로 읽고 표시한다(하위 호환). */
const STATUS_ORDER = ['planned', 'booked'];

/* 61차 — 이벤트 직접 등록 UI는 **관리자 모드에서만** 보인다.
   여기 스위치(`EVENT_MANUAL_UI`)는 화면을 통째로 끄는 용도로 남겨 두고, 실제 노출은
   아래 `adminMode` 와 함께 본다(사용자 모드에서는 버튼·안내 모달이 DOM 에도 없다). */
const EVENT_MANUAL_UI = true;

/* ── 61차 — 관리자 모드(🔑) ────────────────────────────────────────
   켜는 길은 세 가지다.
   ① 67차 — 전용 링크 `#admin={키}`(보조 `?admin={키}`)로 앱을 열면 자동으로 켜진다.
   ② 67차 — 상단 로고(`.brand`)를 짧은 시간에 5번 두드리면 열리는 열쇠 입력 창에 키를 넣는다.
   ③ 67차 — 켜져 있을 때 우측 상단 빨간 🔑 칩을 누르면 꺼진다.
   상태는 이 기기의 localStorage(`ymv2.admin`)에만 남아 새로고침해도 유지되고,
   **사용자 모드에서는 🔑 칩 자체를 화면에 그리지 않는다**.
   평문 키는 코드에 넣지 않는다 — 넣은 문자열의 SHA-256 해시만 비교한다. */
const ADMIN_HASH = 'a6f82931b2a9128b902cf0ae1f629b2ba353c3dbcc6804cc273e3997c235215b';
const ADMIN_LS_KEY = 'ymv2.admin';
/* 65차 — 관리자 키 **원문**. 요청함 API(`X-Admin-Key`)에만 쓰고, 저장하지 않는다
   (localStorage·IndexedDB·백업·공유 링크 어디에도 남기지 않는다). 새로고침하면 사라진다. */
let adminKeyRaw = '';
let adminMode = (() => {
  try { return localStorage.getItem(ADMIN_LS_KEY) === 'on'; } catch (_) { return false; }
})();

function sha256Hex(text) {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then((buf) => (
    Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
  ));
}

/* 관리자 모드 켜기/끄기 — 칩 색·작품 정보 ✏️ 버튼·지금 열려 있는 공연정보 화면을 함께 맞춘다 */
function applyAdminMode(on) {
  adminMode = !!on;
  try {
    if (adminMode) localStorage.setItem(ADMIN_LS_KEY, 'on');
    else localStorage.removeItem(ADMIN_LS_KEY);
  } catch (_) { /* 저장이 막힌 브라우저 */ }
  const chip = $('#btnAdmin');
  if (chip) {
    /* 67차 — 사용자 모드(관리자 모드 OFF)에서는 열쇠 칩을 화면에서 없앤다.
       일반 접속 화면에는 🎭 · 👥 · ⚙️ 만 보이고, 관리자 모드 ON 일 때만 빨간 🔑 칩이 나타난다. */
    chip.hidden = !adminMode;
    chip.classList.toggle('is-on', adminMode);
    chip.setAttribute('aria-pressed', adminMode ? 'true' : 'false');
    /* 사용자 모드에서는 ‘관리자’라는 말을 화면·보조기기에 드러내지 않는다 */
    chip.title = adminMode ? '관리자 모드 켜짐 · 누르면 끄기' : '열쇠';
    chip.setAttribute('aria-label', adminMode ? '관리자 모드 끄기' : '열쇠');
  }
  const editBtn = $('#btnShowEdit');
  if (editBtn) editBtn.hidden = !adminMode;
  /* 65차 — 📋 요청함은 관리자 모드에서만 보인다(사용자 모드에서는 DOM 에서 숨김) */
  const inboxBtn = $('#btnRequestInbox');
  if (inboxBtn) inboxBtn.hidden = !adminMode;
  /* 관리자 모드를 끄면 메모리에 둔 열쇠 원문도 지운다 */
  if (!adminMode) adminKeyRaw = '';
  /* 열쇠 상태가 바뀌면 공연정보 화면의 관리자 전용 버튼을 다시 그린다 */
  if (state.showPage && els.showPage && !els.showPage.hidden) renderShowPage({ keepScroll: true });
}

/* 열쇠 칩을 눌렀을 때 — 켜져 있으면 바로 끄고, 꺼져 있으면 키 입력 창을 연다
   (67차 — 사용자 모드에서는 칩이 화면에 없으므로 실제로는 '끄기' 만 쓰인다) */
function onAdminChipClick() {
  if (adminMode) {
    applyAdminMode(false);
    toast('관리자 모드를 껐어요.', '🔒');
    return;
  }
  openAdminKeyModal();
}

/* ── 67차 — 전용 관리자 링크(`#admin={키}` · 보조 `?admin={키}`) ──────────
   주소에 실린 키를 읽어 SHA-256 해시로 대조하고, 맞으면 관리자 모드를 자동으로 켠 뒤
   주소창의 키는 바로 지운다(history.replaceState). 틀린 키는 조용히 버리고 일반 사용자 모드를 유지한다. */
function readAdminKeyFromUrl() {
  let key = '';
  try {
    const params = new URLSearchParams(location.search || '');
    if (params.has('admin')) key = params.get('admin') || '';
  } catch (_) { /* noop */ }
  if (!key) {
    const hash = String(location.hash || '');
    if (hash.startsWith('#admin=')) key = hash.slice('#admin='.length);
  }
  if (!key) return '';
  try { key = decodeURIComponent(key); } catch (_) { /* 인코딩이 깨진 값은 그대로 본다 */ }
  return String(key).trim();
}

/* 주소창에서 열쇠를 지운다 — 맞든 틀리든 남겨 두지 않는다(화면 캡처·기록에 남지 않게) */
function clearAdminFromUrl() {
  try {
    const url = new URL(location.href);
    let dirty = false;
    if (url.searchParams.has('admin')) { url.searchParams.delete('admin'); dirty = true; }
    let hash = url.hash;
    if (hash.startsWith('#admin=')) { hash = ''; dirty = true; }
    if (dirty) history.replaceState(null, '', `${url.pathname}${url.search}${hash}`);
  } catch (_) { /* noop */ }
}

async function applyAdminHash() {
  const raw = readAdminKeyFromUrl();
  if (!raw) return;
  if (window.crypto && crypto.subtle) {
    try {
      const hex = await sha256Hex(raw);
      if (hex === ADMIN_HASH) {
        adminKeyRaw = raw;   // 요청함 API 에만 쓴다(저장하지 않음)
        applyAdminMode(true);
        toast('관리자 모드를 켰어요.', '🔑');
      }
      /* 해시가 다르면 아무 말도 하지 않는다 — 사용자 모드 그대로 */
    } catch (err) {
      console.warn('[admin]', err);
    }
  }
  clearAdminFromUrl();
}

/* ── 67차 — 숨은 재진입 경로(백업) ─────────────────────────────────
   홈 화면에 일반 주소로 설치해 둔 상태에서 관리자 모드를 다시 켜야 할 때를 위해,
   상단 로고/제목(`.brand`)을 짧은 시간에 5번 두드리면 기존 🔑 입력 창을 연다.
   일반 사용자는 이 경로를 모르고, 화면에도 아무 표시가 없다. */
const BRAND_TAP_NEEDED = 5;
const BRAND_TAP_WINDOW_MS = 3000;
let brandTapTimes = [];
function onBrandTap() {
  const now = Date.now();
  brandTapTimes = brandTapTimes.filter((t) => now - t <= BRAND_TAP_WINDOW_MS);
  brandTapTimes.push(now);
  if (brandTapTimes.length < BRAND_TAP_NEEDED) return;
  brandTapTimes = [];
  openAdminKeyModal();
}

function openAdminKeyModal(next, onCancel) {
  openModal({
    title: '🔑 열쇠',
    body: `
      <p class="set-note">열쇠가 있으면 여기에 넣어 주세요.</p>
      <div class="field">
        <label for="adminKeyInput">열쇠</label>
        <input type="password" id="adminKeyInput" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="열쇠 입력">
        <p class="field-hint" id="adminKeyHint" hidden></p>
      </div>`,
    foot: `<button type="button" class="btn ghost" data-act="cancel">취소</button>
      <button type="button" class="btn primary" data-act="ok">확인</button>`,
    autoFocus: '#adminKeyInput',
    onMount: ({ bodyEl, footEl }) => {
      const input = $('#adminKeyInput', bodyEl);
      const hint = $('#adminKeyHint', bodyEl);
      const okBtn = footEl.querySelector('[data-act="ok"]');
      const submit = async () => {
        const raw = String(input.value || '').trim();
        if (!raw) {
          hint.hidden = false;
          hint.textContent = '열쇠를 입력해 주세요.';
          input.focus();
          return;
        }
        if (!(window.crypto && crypto.subtle)) {
          hint.hidden = false;
          hint.textContent = '이 브라우저에서는 열쇠를 확인할 수 없어요. https 주소로 열어 주세요.';
          return;
        }
        okBtn.disabled = true;
        try {
          const hex = await sha256Hex(raw);
          if (hex !== ADMIN_HASH) {
            hint.hidden = false;
            hint.textContent = '열쇠가 맞지 않아요.';
            input.select();
            return;
          }
          adminKeyRaw = raw;   // 요청함 API 에만 쓴다(저장하지 않음)
          applyAdminMode(true);
          closeModal();
          toast('관리자 모드를 켰어요.', '🔑');
          if (typeof next === 'function') setTimeout(next, 0);
        } catch (err) {
          console.error(err);
          hint.hidden = false;
          hint.textContent = '열쇠를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
        } finally {
          okBtn.disabled = false;
        }
      };
      okBtn.addEventListener('click', submit);
      footEl.querySelector('[data-act="cancel"]').addEventListener('click', () => {
        closeModal();
        if (typeof onCancel === 'function') onCancel();
      });
      input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); submit(); } });
    },
  });
}

/* ══ 68차 — 관리자 편집 → 공용 DB(`catalog/shows.json`) 자동 반영 ═════════
   관리자 모드(🔑)에서 작품 정보·이벤트·회차를 저장·삭제하면
     ① 이 기기(IndexedDB)에 먼저 저장해 화면에 바로 보이게 하고,
     ② 곧바로 중계 서버 `POST /admin/catalog-patch` 로 **바뀐 부분만** 보낸다.
   서버는 그 내용을 `catalog/patches/*.json` 으로 저장소에 커밋하고, 저장소 Actions
   (`apply-admin-patch.yml`)가 1~2분 안에 `catalog/shows.json` 에 합쳐 배포한다.
   그래서 다음에 앱을 새로 고쳐 공용 DB 를 받으면 수정한 내용이 모든 사용자에게 보인다.
   · 사용자 모드에서는 이 통신을 하지 않는다.
   · 열쇠 원문(`adminKeyRaw`)은 새로고침하면 사라진다 — 그때만 한 번 더 묻는다.
   ========================================================================= */
const CATALOG_PATCH_TIMEOUT = 25000;
let adminKeyWaiter = null;

/* 열쇠 원문이 메모리에 없으면 한 번만 묻는다(동시에 여러 번 불러도 창은 하나) */
function askAdminKeyOnce() {
  if (adminKeyRaw) return Promise.resolve(adminKeyRaw);
  if (adminKeyWaiter) return adminKeyWaiter;
  adminKeyWaiter = new Promise((resolve) => {
    const done = (value) => { adminKeyWaiter = null; resolve(value); };
    openAdminKeyModal(() => done(adminKeyRaw || ''), () => done(''));
  });
  return adminKeyWaiter;
}

/* 작품 정보 패치에 담을 공식 정보 — 개인 기록(예매·좌석·금액·후기)은 절대 담지 않는다 */
function catalogShowPayloadOf(show) {
  const cast = showCastNames(show);
  return {
    title: String(show.title || '').trim(),
    subtitle: String(show.subtitle || '').trim(),
    shortTitle: String(show.shortTitle || '').trim(),
    aliases: (Array.isArray(show.aliases) ? show.aliases : []).map(String),
    venue: String(show.venue || '').trim(),
    venueId: String(show.venueId || ''),
    periodStart: String(show.periodStart || ''),
    periodEnd: String(show.periodEnd || ''),
    runtimeMin: Number(show.runtimeMin) > 0 ? Number(show.runtimeMin) : null,
    runtimeText: String(show.runtimeText || ''),
    officialLinks: (Array.isArray(show.officialLinks) ? show.officialLinks : [])
      .filter((l) => l && l.url)
      .map((l) => ({ label: String(l.label || l.url), kind: String(l.kind || 'link'), url: String(l.url) })),
    roles: (Array.isArray(show.roles) ? show.roles : []).map(String),
    cast,
    /* 배역표는 **저장된 값**만 보낸다(회차 캐스팅에서 추정한 값은 보내지 않는다) */
    ...(show.castRoles && typeof show.castRoles === 'object' && Object.keys(show.castRoles).length
      ? { castRoles: show.castRoles } : {}),
    actorBirthYear: show.actorBirthYear && typeof show.actorBirthYear === 'object' ? show.actorBirthYear : {},
    castGenders: show.castGenders && typeof show.castGenders === 'object' ? show.castGenders : {},
    castNote: String(show.castNote || ''),
    season: String(show.season || ''),
    schedule: show.schedule && typeof show.schedule === 'object' ? show.schedule : null,
  };
}

/* 서버로 보내기 — 성공·실패를 토스트로만 알리고 앱 화면은 막지 않는다.
   `target` 은 `{ id, catalogSlug, title }` 모양이면 된다(로컬 작품·요청함 항목 모두). */
async function sendCatalogPatch(op, target, payload, { quiet = false } = {}) {
  if (!adminMode) return null;      // 사용자 모드에서는 공용 DB 를 건드리지 않는다
  const show = target || {};
  const body = {
    op,
    showId: String(show.id || ''),
    showSlug: String(show.catalogSlug || ''),
    showTitle: String(show.title || ''),
    payload,
  };
  try {
    const key = await askAdminKeyOnce();
    if (!key) {
      if (!quiet) toast('공용 DB 반영은 열쇠가 없어 건너뛰었어요.', '🔑');
      return null;
    }
    const res = await requestsFetch('/admin/catalog-patch', {
      method: 'POST',
      admin: true,
      payload: body,
      timeout: CATALOG_PATCH_TIMEOUT,
    });
    if (res.ok && res.data && res.data.ok) {
      if (!quiet) toast('공용 DB 반영을 시작했어요 (약 1~2분 내 전체 적용)', '🌐');
      return res.data;
    }
    const msg = (res.data && (res.data.message || res.data.error)) || `공용 DB 반영을 시작하지 못했어요 (HTTP ${res.status}).`;
    if (!quiet) toast(msg, '⚠️');
    return null;
  } catch (err) {
    console.warn('[catalog-patch]', err);
    if (!quiet) toast((err && err.message) || '공용 DB 반영을 시작하지 못했어요.', '⚠️');
    return null;
  }
}

const TRANSFER_KINDS = { out: '양도', in: '양수', share: '나눔' };const TRANSFER_FILTERS = [['all', '전체'], ['out', '양도'], ['in', '양수'], ['share', '나눔']];

/* 양도·양수에 나눔이 함께 붙은 기록은 `양도 · 나눔`처럼 한 이름으로 보여 준다.
   예전에 저장한 단독 `share` 기록은 그대로 `나눔`으로 읽는다. */
function transferLabel(rec) {
  if (!rec) return '';
  const kind = rec.transferKind || '';
  if (kind === 'share') return '나눔';
  const base = TRANSFER_KINDS[kind] || '양도';
  return rec.transferShare ? `${base} · 나눔` : base;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
/* v3 · 11차 — 관극 카드 후기 6종(시야 3 · 일반 3) + 시야 후기 공유.
   예전 `review = { acting, sight, sound, memo }` 은 읽을 때 새 칸으로 옮겨 읽고,
   저장할 때도 예전 이름(acting·sight·sound·memo)을 함께 남겨 100% 호환을 지킨다. */
const REVIEW_SIGHT_AXES = [
  { key: 'sight', field: 'starSight', legacy: 'sight', label: '시야' },
  { key: 'seat', field: 'starSeat', legacy: '', label: '좌석' },
  { key: 'sound', field: 'starSound', legacy: 'sound', label: '음향' },
];
const REVIEW_GENERAL_AXES = [
  { key: 'actor', field: 'starActor', legacy: '', label: '배우' },
  { key: 'acting', field: 'starActing', legacy: 'acting', label: '연기' },
  { key: 'direction', field: 'starDirection', legacy: '', label: '연출' },
];
/* 예전 후기 모달 전용(지금은 열지 않지만 남겨 둔 코드와 호환) */
const REVIEW_AXES = [
  { key: 'acting', label: '연기' },
  { key: 'sight', label: '시야' },
  { key: 'sound', label: '음향' },
];
const REVIEW_MAX = 10000;
/* 시야 후기 공유 게시판(중계 워커 `yeonmyu-notice` · D1 `sight_reviews`) 기본 주소 */
const SIGHT_DEFAULT_SERVER = 'https://yeonmyu-notice.imurdemian.workers.dev';
const SIGHT_TIMEOUT = 15000;
/* v3 · 39차 — 시야 후기 사진 첨부(후기당 최대 3장 · 장당 150KB · 합계 400KB · 긴 변 960px WebP 자동 압축) */
const SIGHT_PHOTO_MAX = 3;
const SIGHT_PHOTO_MAX_BYTES = 150 * 1024;
const SIGHT_PHOTO_TOTAL_MAX_BYTES = 400 * 1024;
const SIGHT_PHOTO_MAX_EDGE = 960;
const SIGHT_PHOTO_CACHE_TTL = 300000;
const SIGHT_PHOTO_MIN_BUDGET = 20 * 1024;
const sightPhotoCache = new Map();       /* reviewId → { ts, photos: [{ id, idx, mime, dataUrl, byteSize }] } */
const sightBoardPhotoState = new Map();  /* reviewId → { open, loading, error, photos } */
let sightWebpSupport = null;
/* 관극 카드에서 펼쳐 둔 후기 패널의 기록 id (기본은 접힘) */
let detailReviewOpenId = '';
const DEFAULT_SLOTS = 7;

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function isoOf(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function parseISO(iso) {
  if (!iso || typeof iso !== 'string') return null;
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}
function fmtDateLong(iso) {
  const d = parseISO(iso);
  if (!d) return '날짜 미정';
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})`;
}
function fmtDateDot(iso) {
  const d = parseISO(iso);
  if (!d) return '';
  return `${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
}
/* 188차 — 도장칸의 `12/12 D` · `12/24 N` · `12/31 MD` 표기용 슬래시 날짜 */
function fmtDateSlash(iso) {
  const d = parseISO(iso);
  if (!d) return '';
  return `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}`;
}
/* 금액 표시 — 0원도 그대로 보여야 하는 곳(지출 정산)에서 쓴다 */
function moneyText(n) {
  return `${(Number(n) || 0).toLocaleString('ko-KR')}원`;
}

function fmtMoney(n) {
  const num = Number(n);
  if (!Number.isFinite(num) || num <= 0) return '';
  return `${num.toLocaleString('ko-KR')}원`;
}
function fmtBytes(bytes) {
  if (!bytes || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
function fmtStamp(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
function esc(text) {
  return String(text == null ? '' : text)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function newId(prefix) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
function clamp(n, min, max) {
  const v = Number(n);
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, Math.round(v)));
}

/* ── 상태 ─────────────────────────────────────────────────────────── */
const state = {
  tab: 'calendar',
  view: { y: new Date().getFullYear(), m: new Date().getMonth() },
  selectedDate: todayISO(),
  records: [],
  shows: [],
  stamps: [],
  settings: {},
  editingId: null,
  pickStatus: 'booked',
  transferFilter: 'all',
  /* v3 · 50차 — 양도·양수 탭 v4: 검색어 · 보기/연도/정렬/열림 상태 */
  transferQuery: '',
  transferUi: { view: 'main', year: null, month: null, sort: 'desc', weekOpen: {}, groupOpen: {}, groupFull: {}, yearOpen: false },
  /* 4단계 — 지출·좌석표·정산 이미지 */
  expPeriod: 'all',
  expShow: 'all',
  settleView: 'seat',   /* 42차 — 좌석표·지출 2차 탭: 좌석표 정산(기본) / 지출 정산 */
  seatShow: null,
  png: null,
  pending: { receipt: null, seat: null },
  objectUrls: [],
  photos: { receipt: null, seat: null }, // 폼에서 보여 줄 미리보기 URL
  ocrPending: null,  // 튜토리얼에서 키를 저장하면 바로 읽을 내역서
  review: { recId: null, mode: 'edit', share: true, stars: { sight: 0, seat: 0, sound: 0, actor: 0, acting: 0, direction: 0 } },
  boardDraft: null,
  /* 3단계 */
  showPage: null,           // { showId, backTo, month:{y,m}, cast:[], pickDate:'', showPast:false }
  showSearch: '',
  /* 124차 — `내 관극 작품`에서 펼쳐 둔 폐막작 연도(없으면 null) */
  showListClosedYear: null,
  catalog: { status: 'idle', syncedAt: null, added: 0, updated: 0, total: 0, error: null },
  /* 56차 — 친구 관극 일정 공유 (내 공유 1 · 친구 목록 n) */
  friends: {
    share: { on: false, code: '', writeKey: '', nickname: '', contentHash: '', updatedAt: '', error: '' },
    list: [],
    syncing: false,
  },
  /* 1단계 — 공용 극장 좌석배치도(catalog/venues.json) */
  venues: [],
  /* 171차 — 재관람·다관람 공지 색인(catalog/revisit-cards.json) — 도장판 자동 채움용 */
  revisits: [],
  /* v3 · 12차 — 시야 탭(5색 히트맵 · 좌석별 후기 게시판 · 단독 등록) */
  sight: {
    showId: '',
    summary: null,            /* { seats: [{ seatKey, seatLabel, avg, avgSight, avgSeat, avgSound, count }], total } */
    summaryLoaded: false,
    loading: false,
    error: '',
    selectedSeatKey: '',
    selectedSeatLabel: '',
    page: 1,
    reviews: [],
    reviewTotal: 0,
    totalPages: 1,
    reviewsLoaded: false,
    reviewsLoading: false,
    reviewsError: '',
    seatFilter: '',
    searchQuery: '',
    optionsOpen: false,
    imageMapId: '',
  },
};

/* ── DOM ──────────────────────────────────────────────────────────── */
const els = {
  brandSub: $('#brandSub'),
  overlay: $('#overlay'),
  modal: $('#modal'),
  modalTitle: $('#modalTitle'),
  modalBody: $('#modalBody'),
  modalFoot: $('#modalFoot'),
  ocrOverlay: $('#ocrOverlay'),
  ocrStatus: $('#ocrStatus'),
  ocrKeyInput: $('#ocrKeyInput'),
  reviewOverlay: $('#reviewOverlay'),
  lightbox: $('#lightbox'),
  lightboxImg: $('#lightboxImg'),
  lightboxOps: $('#lightboxOps'),
  lightboxPrev: $('#btnLightboxPrev'),
  lightboxNext: $('#btnLightboxNext'),
  toastWrap: $('#toastWrap'),
  calGrid: $('#calGrid'),
  monthLabel: $('#btnThisMonth'),
  monthStrip: $('#monthStrip'),
  dayTitle: $('#dayTitle'),
  dayCount: $('#dayCount'),
  dayList: $('#dayList'),
  expPeriod: $('#expPeriod'),
  expShow: $('#expShow'),
  expSummary: $('#expSummary'),
  expNote: $('#expNote'),
  expByShow: $('#expByShow'),
  expByTicket: $('#expByTicket'),
  seatWorkTabs: $('#seatWorkTabs'),
  btnSeatmapVendor: $('#btnSeatmapVendor'),
  btnSeatmapGrade: $('#btnSeatmapGrade'),
  seatMapTitle: $('#seatMapTitle'),
  seatStageBar: $('#seatStageBar'),
  seatPngBar: $('#seatPngBar'),
  actorCard: $('#actorCard'),
  actorCardTitle: $('#actorCardTitle'),
  seatMeta: $('#seatMeta'),
  seatMap: $('#seatMap'),
  seatDetail: $('#seatDetail'),
  seatCast: $('#seatCast'),
  castMeta: $('#castMeta'),
  castHint: $('#castHint'),
  pngMeta: $('#pngMeta'),
  transferSummary: $('#transferSummary'),
  stampSummary: $('#stampSummary'),
  stampFilterBar: $('#stampFilterBar'),
  stampsList: $('#stampsList'),
  stampsEmpty: $('#stampsEmpty'),
  transferList: $('#transferList'),
  transferFilters: $('#transferFilters'),
  transferEmpty: $('#transferEmpty'),
  /* v3 · 50차 — 양도·양수 탭 v4 (검색 · 지난 목록 연도/월 그리드 · 월별 상세) */
  transferSearchWrap: $('#transferSearchWrap'),
  transferSearch: $('#transferSearch'),
  transferSearchClear: $('#transferSearchClear'),
  transferViewMain: $('#transferViewMain'),
  transferViewSearch: $('#transferViewSearch'),
  transferViewPast: $('#transferViewPast'),
  transferViewMonth: $('#transferViewMonth'),
  transferSearchList: $('#transferSearchList'),
  transferPastBtn: $('#transferPastBtn'),
  transferPastCount: $('#transferPastCount'),
  tpYearPrev: $('#tpYearPrev'),
  tpYearNext: $('#tpYearNext'),
  tpYearCenter: $('#tpYearCenter'),
  tpYears: $('#tpYears'),
  tpGrid: $('#tpGrid'),
  tpMonthTitle: $('#tpMonthTitle'),
  tpSortBtn: $('#tpSortBtn'),
  tpMonthSum: $('#tpMonthSum'),
  tpMonthList: $('#tpMonthList'),
  expenseList: $('#expenseList'),
  showPage: $('#showPage'),
  showPageBody: $('#showPageBody'),
  spTitle: $('#spTitle'),
  btnShowFav: $('#btnShowFav'),
};

/* ── 토스트 · 모달 ────────────────────────────────────────────────── */
function toast(message, icon = '') {
  $$('.toast', els.toastWrap).forEach((el) => el.remove());
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = icon ? `<span aria-hidden="true">${icon}</span><span>${esc(message)}</span>` : `<span>${esc(message)}</span>`;
  els.toastWrap.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 300);
  }, 2400);
}

let lastFocused = null;
let modalCleanup = null;
/* v3 · 17차 — 관극 카드처럼 닫기 전에 확인이 필요한 모달의 가로채기 훅. (intent) => true 면 닫지 않는다 */
let modalGuard = null;
/* v3 · 17차 — 후기 미저장 이탈 확인 팝업(모달 위에 겹쳐 뜨는 오버레이) */
let rvExitGuard = null;

function lockScroll() {
  const anyOpen = !els.overlay.hidden || !els.ocrOverlay.hidden
    || !els.reviewOverlay.hidden || !els.lightbox.hidden
    || !!(els.showPage && !els.showPage.hidden);
  document.body.classList.toggle('modal-open', anyOpen);
}

/* ── 모바일 가상 키보드 ───────────────────────────────────────────────
   키보드가 올라오면 보이는 영역(visualViewport)이 줄어든다.
   - interactive-widget=resizes-content 를 지원하는 브라우저: 레이아웃까지 같이 줄어든다.
   - 지원하지 않는 브라우저/PWA: 레이아웃은 그대로라 시트가 자판 뒤로 숨는다.
     → 자판 높이만큼 오버레이를 띄운다(bottom: var(--vv-bottom)).
   CSS 변수 --vvh(실제 보이는 높이)·--vv-bottom(자판에 가려진 아래 여백)과
   html.kbd-open 을 실시간으로 맞춘다. */
let vvFrame = 0;
let vvRestH = 0;   /* 키보드가 없을 때의 보이는 높이(가장 큰 값 = 기기 화면 높이) */

function syncVisualViewport() {
  const root = document.documentElement;
  const vv = window.visualViewport;
  const layoutH = window.innerHeight || root.clientHeight || 0;
  const visibleH = vv ? vv.height : layoutH;
  if (visibleH > vvRestH) vvRestH = visibleH;
  /* 자판에 가려진 높이 — 리사이즈를 지원하는 브라우저에서는 0에 가깝다 */
  const hiddenBottom = vv ? Math.max(0, Math.round(layoutH - (vv.height + vv.offsetTop))) : 0;
  root.style.setProperty('--vvh', `${Math.round(visibleH)}px`);
  root.style.setProperty('--vv-bottom', `${hiddenBottom}px`);
  /* 기기 화면보다 120px 넘게 줄었거나 아래가 가려졌으면 키보드가 올라온 것으로 본다 */
  root.classList.toggle('kbd-open', hiddenBottom > 120 || (vvRestH - visibleH) > 120);
}

function queueVisualViewportSync() {
  if (vvFrame) return;
  vvFrame = requestAnimationFrame(() => {
    vvFrame = 0;
    syncVisualViewport();
  });
}

function watchVisualViewport() {
  syncVisualViewport();
  window.addEventListener('resize', queueVisualViewportSync);
  window.addEventListener('orientationchange', () => { vvRestH = 0; queueVisualViewportSync(); });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', queueVisualViewportSync);
    window.visualViewport.addEventListener('scroll', queueVisualViewportSync);
  }
  /* 입력창에서 손을 떼면 자판이 닫히는 애니메이션 뒤에 한 번 더 맞춰 본다 */
  document.addEventListener('focusout', () => { setTimeout(queueVisualViewportSync, 150); });
}

function openModal({ title, body, foot = '', onMount = null, wide = false, autoFocus = null }) {
  /* 102차 — 모달을 덮어쓰기 전에 앞 모달이 붙인 리스너를 정리한다.
     (관극 카드 → `🎫 예매 완료로 전환`처럼 다른 모달 위에 바로 열면 #modalBody 클릭·변경
      리스너가 쌓여, 도장판 `＋ 적립 추가`·`새 도장판 발급`을 한 번 눌러도 여러 번 실행되던 버그) */
  if (typeof modalCleanup === 'function') { modalCleanup(); modalCleanup = null; }
  lastFocused = document.activeElement;
  els.modalTitle.textContent = title;
  els.modalBody.innerHTML = body;
  els.modalBody.scrollTop = 0;
  els.modalFoot.innerHTML = foot;
  els.modal.classList.toggle('modal-wide', !!wide);
  els.overlay.hidden = false;
  lockScroll();
  if (typeof onMount === 'function') onMount({ bodyEl: els.modalBody, footEl: els.modalFoot });
  requestAnimationFrame(() => {
    /* 입력창 자동 포커스는 폼 모달에서만. 설정처럼 읽기 위주 모달에서 키보드가 올라오지 않게. */
    const target = autoFocus ? $(autoFocus, els.modalBody) : null;
    if (target) target.focus({ preventScroll: true });
    else els.modal.focus({ preventScroll: true });
  });
}

function closeModal() {
  if (rvExitGuard) rvExitGuard.dismiss();
  modalGuard = null;
  els.overlay.hidden = true;
  els.modalBody.innerHTML = '';
  els.modalFoot.innerHTML = '';
  closeTitleAutocompletes();   // 69차 — 모달이 닫히면 작품명 자동완성 목록도 함께 걷는다
  if (typeof modalCleanup === 'function') { modalCleanup(); modalCleanup = null; }
  revokeObjectUrls();
  lockScroll();
  if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus({ preventScroll: true });
  lastFocused = null;
}

function confirmDialog({ title, message, confirmLabel = '확인', danger = false, onConfirm }) {
  openModal({
    title,
    body: `<p class="set-note" style="font-size:13.5px;line-height:1.6;color:var(--text)">${message}</p>`,
    foot: '<button type="button" class="btn ghost" data-act="cancel">취소</button>'
      + `<button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-act="ok">${esc(confirmLabel)}</button>`,
    onMount: ({ footEl }) => {
      footEl.querySelector('[data-act="cancel"]').addEventListener('click', closeModal);
      footEl.querySelector('[data-act="ok"]').addEventListener('click', async () => {
        const btn = footEl.querySelector('[data-act="ok"]');
        btn.disabled = true;
        try { await onConfirm(); } finally { btn.disabled = false; }
      });
    },
  });
}

function trackUrl(url) {
  if (!url) return url;
  state.objectUrls.push(url);
  return url;
}
function revokeObjectUrls() {
  for (const url of state.objectUrls) {
    try { URL.revokeObjectURL(url); } catch (_) { /* noop */ }
  }
  state.objectUrls = [];
}
/* 포스터 Blob URL 은 화면을 다시 그릴 때마다 새로 만들지 않고, 같은 Blob 이면 재사용한다.
   (매번 만들고 해제하면 그리는 순간 이미지 요청이 끊겨 콘솔에 오류가 남는다) */
const posterCache = new Map(); // showId -> { blob, url }
function posterUrlFor(show) {
  if (!show) return '';
  /* 3단계: 공용 카탈로그 포스터는 경로 문자열로 온다 (Blob 이 아님) */
  if (!show.poster) return show.posterUrl || '';
  if (!show.id) return '';
  const hit = posterCache.get(show.id);
  if (hit && hit.blob === show.poster) return hit.url;
  if (hit) {
    try { URL.revokeObjectURL(hit.url); } catch (_) { /* noop */ }
  }
  const url = URL.createObjectURL(show.poster);
  posterCache.set(show.id, { blob: show.poster, url });
  return url;
}
function prunePosterCache() {
  const ids = new Set(state.shows.map((s) => s.id));
  for (const [id, hit] of Array.from(posterCache.entries())) {
    if (ids.has(id)) continue;
    try { URL.revokeObjectURL(hit.url); } catch (_) { /* noop */ }
    posterCache.delete(id);
  }
}

const boardImageCache = new Map(); // boardId -> { blob, url }
function boardImageUrl(board) {
  if (!board || !board.image || !board.id) return '';
  const hit = boardImageCache.get(board.id);
  if (hit && hit.blob === board.image) return hit.url;
  if (hit) {
    try { URL.revokeObjectURL(hit.url); } catch (_) { /* noop */ }
  }
  const url = URL.createObjectURL(board.image);
  boardImageCache.set(board.id, { blob: board.image, url });
  return url;
}
function pruneBoardImageCache() {
  const ids = new Set(state.stamps.map((b) => b.id));
  for (const [id, hit] of Array.from(boardImageCache.entries())) {
    if (ids.has(id)) continue;
    try { URL.revokeObjectURL(hit.url); } catch (_) { /* noop */ }
    boardImageCache.delete(id);
  }
}

/* ── 데이터 ───────────────────────────────────────────────────────── */
async function loadAll() {
  const [records, shows, stamps, settings] = await Promise.all([
    db.getAll('records'),
    db.getAll('shows'),
    db.getAll('stamps'),
    db.settingsAll(),
  ]);
  state.records = records.sort((a, b) => `${a.date}${a.time || '99:99'}`.localeCompare(`${b.date}${b.time || '99:99'}`));
  state.shows = shows.sort((a, b) => String(a.title).localeCompare(String(b.title), 'ko'));
  state.stamps = stamps;
  state.settings = settings;
  /* 94차 — 도장판 칸 계산 결과는 state 가 바뀔 때마다 다시 계산한다 */
  stampPlanCache = null;
  /* 131차 — 공연정보 검색 인덱스·내 기록 Map 도 state 가 바뀌면 비운다 */
  showListIndexCache = null;
  /* 56차 — 내 일정이 바뀌었을 수 있으니 공유 중이면 5초 뒤 한 번 올린다 */
  scheduleFriendsUpload();
}

/* v3 · 13차 — 일정 달력(월간 그리드 · 날짜 카운트 · 하단 일정 요약 카드)에 보여 줄 기록인가.
   · 관람 예정·실예매(내 자리/양수 좌석이 하나라도 있으면) → 표시
   · 양수(transferKind 'in', '양수 · 나눔' 포함) · 나눔(받음, 'share') → 표시
   · 양도(transferKind 'out', '양도 · 나눔' 포함)와 실예매 좌석을 전부 양도로 보낸 기록 → 제외
   이벤트 달력·공연정보가 쓰는 ‘내 관극 기록’ 기준(isMyRecord)과 같다.
   데이터(state.records)와 양도·양수 탭·지출 등 다른 계산은 건드리지 않는다. */
function isCalendarVisibleRecord(rec) {
  return isMyRecord(rec);
}

function recordsByDate() {
  const map = new Map();
  for (const rec of state.records) {
    if (!rec.date) continue;
    if (!isCalendarVisibleRecord(rec)) continue;
    if (!map.has(rec.date)) map.set(rec.date, []);
    map.get(rec.date).push(rec);
  }
  for (const list of map.values()) {
    list.sort((a, b) => String(a.time || '99:99').localeCompare(String(b.time || '99:99')));
  }
  return map;
}

function showById(id) {
  if (!id) return null;
  return state.shows.find((s) => s.id === id) || null;
}

function showFor(rec) {
  if (!rec) return null;
  const byId = showById(rec.showId);
  if (byId) return byId;
  const title = String(rec.showTitle || '').trim();
  if (!title) return null;
  /* 제목이 `뮤지컬 〈브로큰 넘버스〉`·`브로큰넘버스` 처럼 달라도 공용 DB 작품(포스터·정보)으로 잇는다 */
  const loose = cat.matchShowByTitle(state.shows, title);
  if (loose) return loose;
  const want = title.toLowerCase();
  return state.shows.find((s) => String(s.title || '').trim().toLowerCase() === want) || null;
}

function recordShowId(rec) {
  const show = showFor(rec);
  return (show && show.id) || rec.showId || '';
}

function isShowTimeReached(rec) {
  if (!rec || !rec.date) return false;
  const t = /^\d{2}:\d{2}/.test(String(rec.time || '')) ? String(rec.time).slice(0, 5) : '00:00';
  const dt = new Date(`${rec.date}T${t}:00`);
  if (Number.isNaN(dt.getTime())) return false;
  return Date.now() >= dt.getTime();
}

/* ── 테마 ─────────────────────────────────────────────────────────── */
function applyTheme(theme) {
  const value = ['auto', 'light', 'dark'].includes(theme) ? theme : 'auto';
  document.documentElement.dataset.theme = value;
  try { localStorage.setItem('ymv2.theme', value); } catch (_) { /* noop */ }
  return value;
}

/* ── 달력 (포스터 배경) ───────────────────────────────────────────── */
function makePosterResolver() {
  return (show) => posterUrlFor(show);
}

function cellArtsHTML(recs, posterUrl) {
  const shown = recs.slice(0, 3);
  const arts = shown.map((rec) => {
    const show = showFor(rec);
    const url = posterUrl(show);
    const planned = rec.status === 'planned';
    const cls = ['art', url ? 'img' : 'text', planned ? 'planned' : ''].filter(Boolean).join(' ');
    /* 작품명 텍스트 배지는 그날 일정이 하나뿐이라 폭이 넉넉할 때만. 콜라주에서는 색 블록으로 둔다 */
    if (url) return `<span class="${cls}" style="background-image:url('${url}')"></span>`;
    const title = String(rec.showTitle || '공연').trim() || '공연';
    const label = shown.length === 1 ? `<em>${esc(title)}</em>` : '';
    return `<span class="${cls}">${label}</span>`;
  }).join('');
  return `<span class="cell-arts">${arts}</span>`;
}

function cellTimesHTML(recs) {
  const chips = recs.slice(0, 2).map((rec) => {
    const planned = rec.status === 'planned';
    /* 103차 — 실예매라도 모든 좌석을 양도·나눔 보냈으면 달력에 양도·나눔 표시로 남긴다 */
    const allGiven = bookedAllGivenOf(rec);
    /* 예정 회차는 시간 대신 '예정' 배지로 — 흑백·점선과 함께 한눈에 구분되게 */
    /* v3 · 13차 — 일정 달력에는 양수·나눔 기록만 남으므로, 시간이 없는 양도·양수 기록의 칸 라벨은
       실제 구분(양수 / 나눔 / 양수 · 나눔)을 보여 준다 */
    const label = planned ? '예정'
      : allGiven ? (allGiven === 'share' ? '나눔' : '양도')
        : (rec.time || (rec.status === 'transfer' ? transferLabel(rec) : '관람'));
    const cls = planned ? 'planned' : (rec.status === 'transfer' || allGiven) ? 'transfer' : '';
    return `<span class="tchip ${cls}">${esc(label)}</span>`;
  }).join('');
  return `<span class="cell-times">${chips}</span>`;
}

function renderCalendar() {
  prunePosterCache();
  const { y, m } = state.view;
  const byDate = recordsByDate();
  const friendByDate = friendsByDate();
  const posterUrl = makePosterResolver();
  els.monthLabel.textContent = `${y}년 ${m + 1}월`;

  const first = new Date(y, m, 1);
  const start = new Date(y, m, 1 - first.getDay());
  const today = todayISO();

  els.calGrid.innerHTML = '';
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const iso = isoOf(d);
    const recs = byDate.get(iso) || [];
    const fEntries = friendByDate.get(iso) || [];
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'cell';
    cell.dataset.date = iso;
    cell.setAttribute('role', 'gridcell');
    if (d.getMonth() !== m) cell.classList.add('out');
    if (d.getDay() === 0) cell.classList.add('sun');
    if (d.getDay() === 6) cell.classList.add('sat');
    if (iso === today) cell.classList.add('today');
    if (iso === state.selectedDate) cell.classList.add('sel');
    const plannedCount = recs.filter((r) => r.status === 'planned').length;
    const statusNote = recs.length
      ? `, 일정 ${recs.length}건${plannedCount ? ` (예정 ${plannedCount}건)` : ''}`
      : '';
    const friendNote = fEntries.length ? `, 친구 일정 ${fEntries.length}건` : '';
    cell.setAttribute('aria-label', `${d.getMonth() + 1}월 ${d.getDate()}일${statusNote}${friendNote}`);
    cell.setAttribute('aria-pressed', iso === state.selectedDate ? 'true' : 'false');

    if (fEntries.length) cell.classList.add('has-friends');
    if (recs.length) {
      cell.classList.add('has-art');
      const cnt = recs.length >= 2 ? `<span class="cell-cnt">${recs.length}</span>` : '';
      cell.innerHTML = `${cellArtsHTML(recs, posterUrl)}<span class="num">${d.getDate()}</span>${cnt}${cellTimesHTML(recs)}${cellFriendDotsHTML(fEntries)}`;
    } else {
      cell.innerHTML = `<span class="num">${d.getDate()}</span><span class="marks"></span>${cellFriendDotsHTML(fEntries)}`;
    }
    els.calGrid.appendChild(cell);
  }

  renderDayPanel(byDate, posterUrl, friendByDate);
  renderMonthStrip();
}

function renderDayPanel(byDate, posterUrl, friendByDate = null) {
  const iso = state.selectedDate;
  const recs = byDate.get(iso) || [];
  const fEntries = friendByDate ? (friendByDate.get(iso) || []) : [];
  const today = todayISO();
  const d = parseISO(iso);
  const label = d ? `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})` : '날짜';
  els.dayTitle.textContent = iso === today ? `오늘 · ${label}` : label;
  els.dayCount.textContent = recs.length || fEntries.length
    ? `${recs.length ? `${recs.length}건` : '내 일정 없음'}${fEntries.length ? ` · 친구 ${fEntries.length}` : ''}`
    : '일정 없음';

  if (!recs.length && !fEntries.length) {
    els.dayList.innerHTML = `<div class="empty-inline">이 날은 등록된 일정이 없어요.<br><b>＋ 일정 추가</b>로 첫 관극을 채워 보세요.</div>`;
    return;
  }
  els.dayList.innerHTML = recs.map((rec) => recordCardHTML(rec, { posterUrl, fav: true })).join('') + friendDaySectionHTML(fEntries);
}

/* 날짜를 고르면 달력 아래 '그날 일정' 카드로 부드럽게 이동한다.
   일정이 없는 날은 부르지 않고(빈 날은 제자리에 그대로), 오른쪽 칸처럼 이미
   화면에 들어와 있을 때도 움직이지 않는다. */
function revealDayPanel() {
  const head = els.dayTitle;
  if (!head) return;
  const bar = document.querySelector('.topbar');
  const barH = bar ? bar.getBoundingClientRect().height : 0;
  const rect = head.getBoundingClientRect();
  const top = barH + 8;
  const vh = window.innerHeight || 0;
  if (rect.top >= top && rect.top <= top + (vh - top) * 0.5) return;
  const y = Math.max(0, Math.round(window.scrollY + rect.top - barH - 10));
  try { window.scrollTo({ top: y, behavior: 'smooth' }); }
  catch (_) { window.scrollTo(0, y); }
}

/* ── 49차 — 관극 카드 공연명 옆 표식 ───────────────────────────────
   공연정보 페이지(46차)와 같은 규칙으로 `(26-27)` 공연 연도 괄호 · `초`/`재`/`삼`
   시즌 네모칸 · 러닝타임을 붙인다. 값은 공용 공연 DB(카탈로그)의 작품 정보에서
   읽고, 작품을 잇지 못한 기록은 관극한 해만이라도 적는다. */
function showYearTagOf(show, rec) {
  const yearOf = (iso) => { const m = String(iso || '').match(/^(\d{4})/); return m ? m[1].slice(2) : ''; };
  const y1 = yearOf(show && show.periodStart);
  const y2 = yearOf(show && show.periodEnd);
  if (y1) return y2 && y2 !== y1 ? `(${y1}-${y2})` : `(${y1})`;
  const own = yearOf(rec && rec.date);
  return own ? `(${own})` : '';
}

function showSeasonOf(show) {
  return String((show && show.season) || '').trim();
}

/* 카드처럼 좁은 자리에는 `170분` 처럼 짧게 — 전체 표기(`170분 (인터미션 20분)`)는 title 로 */
function runtimeShortOf(show) {
  if (!show) return '';
  const min = Number(show.runtimeMin);
  if (min > 0) return `${min}분`;
  const text = String(show.runtimeText || '').trim();
  if (!text) return '';
  const h = text.match(/(\d+)\s*시간(?:\s*(\d+)\s*분)?/);
  if (h) return h[2] ? `${h[1]}시간 ${h[2]}분` : `${h[1]}시간`;
  const m = text.match(/(\d+)\s*분/);
  return m ? `${m[1]}분` : text;
}

function recordCardHTML(rec, { posterUrl = null, note = '', showDate = false, badgeText = '', badgeCls = '', seatHTMLOverride = null, priceOverride = null, fav = false } = {}) {
  const st = STATUS[rec.status] || STATUS.planned;
  const badgeLabel = badgeText || (rec.status === 'transfer' ? transferLabel(rec) : st.label);
  const badgeClsFinal = badgeCls || st.cls;
  const bits = [];
  if (showDate) bits.push(esc(fmtDateDot(rec.date)));
  if (rec.venue) bits.push(esc(rec.venue));
  const seatText = seatTextOf(rec);
  /* 103차 — 좌석 옆에 양도·나눔 배지 (좌석표에 없는 좌석까지 카드에는 모두 남긴다) */
  const seatHTML = seatHTMLOverride != null ? seatHTMLOverride : (seatText ? seatTextWithMarksHTML(rec) : '');
  const price = priceOverride != null ? fmtMoney(priceOverride) : fmtMoney(rec.price);
  const subHTML = [bits.join(' · '), seatHTML].filter(Boolean).join(' · ');
  const sub = subHTML || esc(st.desc || '');
  const show = showFor(rec);
  const url = posterUrl && show ? posterUrl(show) : '';
  /* 49차 — 공연명 옆 `(26-27)` 연도 · 시즌 네모칸 · 러닝타임 */
  const yearTag = showYearTagOf(show, rec);
  const season = showSeasonOf(show);
  const runtimeFull = showRuntimeText(show);
  const runtime = runtimeShortOf(show);
  const titleMeta = `${yearTag || season ? `<span class="rc-badges">${yearTag ? `<span class="rc-year">${esc(yearTag)}</span>` : ''}${season ? `<span class="rc-season" title="시즌 표기">${esc(season)}</span>` : ''}</span>` : ''}${
    runtime ? `<span class="rc-runtime" title="러닝타임${runtimeFull && runtimeFull !== runtime ? ` · ${esc(runtimeFull)}` : ''}">${esc(runtime)}</span>` : ''}`;
  const thumb = url
    ? `<img class="rc-thumb${rec.status === 'planned' ? ' is-planned' : ''}" src="${url}" alt="">`
    : `<span class="rc-thumb empty" aria-hidden="true">${st.emoji}</span>`;
  /* 186차 — 달력 아래 일정 요약 카드: 작품 제목 옆 ☆/★ 즐겨찾기 토글.
     공용 DB(내 작품 포함)에 매칭되는 작품이 없으면 별을 숨긴다(임의 ID 생성 금지). */
  const favId = fav && show && show.id ? show.id : '';
  const titleHTML = `<span class="rc-title"><span class="rc-title-name">${esc(rec.showTitle || '제목 없음')}</span>${titleMeta}</span>`;
  const titleRow = favId
    ? `<span class="rc-title-row">${titleHTML}${favStarButtonHTML(favId, 'rc-fav')}</span>`
    : titleHTML;
  /* 157차 — 관람 완료 기록에 아직 못 받은 당일 혜택이 있으면 목록 카드에 `🎁 미수령` 배지 */
  const giftPending = recordBenefitPendingCount(rec);
  const giftBadge = giftPending > 0
    ? `<span class="rc-gift" title="받을 혜택이 ${giftPending}건 남아 있어요">🎁 미수령</span>`
    : '';
  /* 186차 — 별 버튼을 카드 안에 넣으려면 바깥을 button 대신 role=button div 로 둔다
     (button 안에 button 을 넣을 수 없어서). 키보드 Enter/Space 는 record-list 핸들러가 받는다. */
  return `
  <div class="record-card" role="button" tabindex="0" data-id="${esc(rec.id)}">
    ${thumb}
    <span class="rc-main">
      <span class="rc-top">
        <span class="badge ${badgeClsFinal}">${esc(badgeLabel)}</span>
        ${giftBadge}
        ${rec.time ? `<span class="rc-time">${esc(rec.time)}</span>` : ''}
        ${price ? `<span class="rc-price">${price}</span>` : ''}
        ${note ? `<span class="rc-note">${esc(note)}</span>` : ''}
      </span>
      ${titleRow}
      <span class="rc-sub">${sub}</span>
    </span>
  </div>`;
}

function monthRecords() {
  const { y, m } = state.view;
  const prefix = `${y}-${pad2(m + 1)}`;
  return state.records.filter((r) => String(r.date || '').startsWith(prefix));
}

function renderMonthStrip() {
  const all = monthRecords();
  /* v3 · 13차 — 달력 화면의 월 요약 건수도 달력에 보이는 기록(양수·나눔 · 일반 관극) 기준으로 센다(양도 제외).
     ‘이번 달 결제’는 지출 규칙(expenseInfoOf)대로 이번 달 전체 기록에서 계산한다. */
  const recs = all.filter(isCalendarVisibleRecord);
  const counts = { planned: 0, booked: 0, transfer: 0 };
  let total = 0;
  for (const r of all) {
    /* 103차 — 달력 상단 지출 합계도 지출 정산과 같은 함수(expenseInfoOf) 한 곳으로 계산 */
    const info = expenseInfoOf(r);
    if (info.included) total += info.amount;
  }
  for (const r of recs) if (counts[r.status] != null) counts[r.status] += 1;
  if (!recs.length && total <= 0) {
    els.monthStrip.innerHTML = '<span class="stat-pill">이번 달 일정 <b>0</b>건</span>';
    return;
  }
  const pills = [
    `<span class="stat-pill"><i class="dot booked"></i>실예매 <b>${counts.booked}</b>건</span>`,
    `<span class="stat-pill"><i class="dot planned"></i>관람 예정 <b>${counts.planned}</b>건</span>`,
    `<span class="stat-pill"><i class="dot transfer"></i>양수·나눔 <b>${counts.transfer}</b>건</span>`,
  ];
  if (total > 0) pills.push(`<span class="stat-pill">이번 달 결제 <b>${total.toLocaleString('ko-KR')}원</b></span>`);
  els.monthStrip.innerHTML = pills.join('');
}

function shiftMonth(delta) {
  const d = new Date(state.view.y, state.view.m + delta, 1);
  state.view = { y: d.getFullYear(), m: d.getMonth() };
  const today = parseISO(todayISO());
  if (today && today.getFullYear() === d.getFullYear() && today.getMonth() === d.getMonth()) {
    state.selectedDate = todayISO();
  } else {
    state.selectedDate = isoOf(new Date(d.getFullYear(), d.getMonth(), 1));
  }
  renderCalendar();
}

function gotoThisMonth() {
  const now = new Date();
  state.view = { y: now.getFullYear(), m: now.getMonth() };
  state.selectedDate = todayISO();
  renderCalendar();
}

/* ── 이미지 고르기 · 압축 ─────────────────────────────────────────── */
function pickImageFile({ maxW = 1400, quality = 0.85, maxBytes = 1200000 } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    document.body.appendChild(input);
    const done = (value) => { try { input.remove(); } catch (_) { /* noop */ } resolve(value); };
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      if (!file) { done(null); return; }
      if (!file.type.startsWith('image/')) {
        toast('이미지 파일만 붙일 수 있어요.', '⚠️');
        done(null);
        return;
      }
      try { done(await compressImageFile(file, { maxW, quality, maxBytes })); }
      catch (err) {
        console.error(err);
        toast('사진을 읽지 못했어요. 다른 사진으로 해보세요.', '⚠️');
        done(null);
      }
    }, { once: true });
    input.click();
  });
}

async function readFileAsBlob(input, opts) {
  const file = input.files && input.files[0];
  try { input.value = ''; } catch (_) { /* noop */ }
  if (!file) return null;
  if (!file.type.startsWith('image/')) {
    toast('이미지 파일만 붙일 수 있어요.', '⚠️');
    return null;
  }
  try {
    return await compressImageFile(file, opts);
  } catch (err) {
    console.error(err);
    toast('사진을 읽지 못했어요. 다른 사진으로 해보세요.', '⚠️');
    return null;
  }
}

/* v3 · 14차 — 캐보(캐스팅 보드) 사진 여러 장(최대 5장).
   파일 한 번에 여러 장을 고를 수 있고(여러 장 선택), 고른 순서대로 압축해 돌려준다.
   maxCount 를 넘는 파일은 버리고 `skipped` 로 알려 준다. */
const CAST_IMAGE_MAX = 5;
const CAST_IMAGE_OPTS = { maxW: 1280, quality: 0.84, maxBytes: 1100000 };
async function readFilesAsBlobs(input, opts, maxCount = CAST_IMAGE_MAX) {
  const files = Array.from(input.files || []);
  try { input.value = ''; } catch (_) { /* noop */ }
  if (!files.length) return { blobs: [], skipped: 0 };
  const images = files.filter((f) => f && f.type && f.type.startsWith('image/'));
  if (!images.length) {
    toast('이미지 파일만 붙일 수 있어요.', '⚠️');
    return { blobs: [], skipped: files.length };
  }
  const take = images.slice(0, Math.max(0, maxCount));
  const blobs = [];
  for (const file of take) {
    try { blobs.push(await compressImageFile(file, opts)); }
    catch (err) { console.error(err); toast('사진을 읽지 못했어요. 다른 사진으로 해보세요.', '⚠️'); }
  }
  return { blobs, skipped: files.length - take.length };
}

/* v3 · 14차 — 기록의 캐보 사진 목록. 새 `castImages` 배열이 있으면 그것을, 없으면(예전 1장) `castImage` 하나를 읽는다. */
function castImagesOf(rec) {
  if (!rec) return [];
  if (Array.isArray(rec.castImages) && rec.castImages.length) return rec.castImages.filter(Boolean);
  return rec.castImage ? [rec.castImage] : [];
}

/* 내역서·좌석표처럼 글자를 읽어야 하는 사진은 **가로 폭**이 중요하다.
   세로로 긴 모바일 캡처(예: 1080×4200)를 `max(width, height)`나 용량만 보고 줄이면
   가로가 300~400px까지 쪼그라들어 한글 OCR이 뭉개진다.
   그래서 용량이 넘칠 때는 ① JPEG 품질을 먼저 낮추고 ② 그래도 넘칠 때만 가로 폭을
   줄이며 ③ `minWidth` 아래로는 내려가지 않는다(원본보다 크게 늘리지도 않는다). */
function compressImageFile(file, { maxW = 1400, quality = 0.85, maxBytes = 1200000, minWidth = 0, minQuality = 0.55 } = {}) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('파일을 읽지 못했습니다.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('이미지를 열지 못했습니다.'));
      img.onload = () => {
        let scale = img.width > maxW ? maxW / img.width : 1; // 원본보다 크게 늘리지 않는다
        const floorScale = Math.min(1, Math.max(1, minWidth) / img.width); // 가로 폭 하한
        let q = quality;
        const finish = (blob) => {
          if (!blob) { reject(new Error('이미지를 변환하지 못했습니다.')); return; }
          /* 원본 파일을 들고 있으면 OCR에는 원본을 그대로 보낼 수 있다 */
          try { blob.sourceFile = file; } catch (_) { /* noop */ }
          resolve(blob);
        };
        const step = (attempt) => {
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          canvas.toBlob((blob) => {
            if (!blob) { finish(null); return; }
            if (blob.size <= maxBytes || attempt >= 8) { finish(blob); return; }
            if (q > minQuality + 0.001) q = Math.max(minQuality, q - 0.07);
            else if (scale > floorScale + 0.001) scale = Math.max(floorScale, scale * 0.9);
            else { finish(blob); return; } // 더 줄일 수 없으면 그대로 쓴다
            step(attempt + 1);
          }, 'image/jpeg', q);
        };
        step(0);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* 내역서 사진 저장용 — 가로 폭을 지키고(최소 1080px) 용량은 넉넉히 */
const RECEIPT_IMAGE_OPTS = { maxW: 1600, quality: 0.86, maxBytes: 1400000, minWidth: 1080, minQuality: 0.55 };
/* 좌석표 사진 저장용 — 좌석 배치가 읽히도록 가로 1400px까지 */
const SEAT_IMAGE_OPTS = { maxW: 1400, quality: 0.85, maxBytes: 1200000 };

/* ── 일정 추가: 종류 고르기 ──────────────────────────────────────── */
function openAddChooser() {
  const options = STATUS_ORDER.map((key) => {
    const st = STATUS[key];
    const desc = key === 'planned'
      ? '보고 싶은 회차를 먼저 잡아 둘 때 · 티켓 없음'
      : key === 'booked'
        ? '예매를 마쳤을 때 · 내역서·좌석표 첨부'
        : '티켓을 양도·양수·나눔 했을 때';
    return `
      <button type="button" class="status-opt" role="radio" aria-checked="false" data-status="${key}">
        <span class="so-emoji" aria-hidden="true">${st.emoji}</span>
        <span class="so-text"><span class="so-title">${st.label}</span><span class="so-desc">${desc}</span></span>
        <span class="so-check" aria-hidden="true">›</span>
      </button>`;
  }).join('');

  openModal({
    title: '일정 추가',
    body: `
      <p class="set-note">연뮤 관극 기록만 담아요. 어떤 기록인지 먼저 골라 주세요.</p>
      <div class="status-pick" role="radiogroup" aria-label="일정 종류">${options}</div>
      <p class="field-hint">고른 뒤 작품·날짜를 넣으면 달력에 바로 표시돼요. <b>관람 예정</b>은 흑백, <b>실예매</b>는 컬러 포스터로 보여요.</p>`,
    foot: '<button type="button" class="btn ghost block" data-act="cancel">취소</button>',
    onMount: ({ bodyEl, footEl }) => {
      bodyEl.querySelectorAll('[data-status]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const status = btn.dataset.status;
          closeModal();
          if (status === 'planned') openRecordForm({ status });
          else openEntryMethodChooser({ status });
        });
      });
      footEl.querySelector('[data-act="cancel"]').addEventListener('click', closeModal);
    },
  });
}

/* ── 일정 추가: 등록 방식(내역서 이미지 / 직접 입력) 고르기 ───────── */
function openEntryMethodChooser({ status }) {
  const st = STATUS[status] || STATUS.booked;
  openModal({
    title: `${st.emoji} ${st.label} 등록`,
    body: `
      <p class="set-note">어떻게 넣을까요? 내역서 사진이 있으면 읽어서 채워 드려요.</p>
      <div class="status-pick" role="radiogroup" aria-label="등록 방식" id="methodPick">
        <button type="button" class="status-opt" role="radio" aria-checked="false" data-method="receipt">
          <span class="so-emoji" aria-hidden="true">🧾</span>
          <span class="so-text"><span class="so-title">내역서 이미지로 등록</span><span class="so-desc">사진을 고르면 일시·금액·좌석을 읽어 채워요</span></span>
          <span class="so-check" aria-hidden="true">›</span>
        </button>
        <button type="button" class="status-opt" role="radio" aria-checked="false" data-method="manual">
          <span class="so-emoji" aria-hidden="true">✍️</span>
          <span class="so-text"><span class="so-title">직접 입력</span><span class="so-desc">빈 칸을 직접 채워요 · 사진은 나중에도 붙일 수 있어요</span></span>
          <span class="so-check" aria-hidden="true">›</span>
        </button>
      </div>`,
    foot: '<button type="button" class="btn ghost block" data-act="back">‹ 종류 다시 고르기</button>',
    onMount: ({ bodyEl, footEl }) => {
      bodyEl.querySelectorAll('[data-method]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const method = btn.dataset.method;
          closeModal();
          if (method === 'manual') openRecordForm({ status });
          else startReceiptIntake({ status });
        });
      });
      footEl.querySelector('[data-act="back"]').addEventListener('click', () => {
        closeModal();
        openAddChooser();
      });
    },
  });
}

/* 내역서 사진 → (키 튜토리얼) → 사진 선택 → OCR → 폼 */
async function startReceiptIntake({ status }) {
  let key = state.settings['ocr.key'] || await db.settingGet('ocr.key', '');
  if (!key) {
    const seen = await db.settingGet('ocr.tutorialSeen', false);
    if (!seen) {
      await askOcrKey({ skipLabel: '건너뛰고 사진만 붙이기' });
      key = state.settings['ocr.key'] || await db.settingGet('ocr.key', '');
    }
  }

  const blob = await pickImageFile(RECEIPT_IMAGE_OPTS);
  if (!blob) {
    /* 사진을 고르지 않으면 빈 폼이라도 바로 열어 준다 */
    openRecordForm({ status });
    return;
  }
  if (!key) {
    openRecordForm({ status, prefillReceipt: blob, ocrNotice: { type: 'fail', text: '키가 없어 내역서는 사진으로만 붙였어요. 아래 [🔑 OCR 키 넣고 자동 읽기]를 누르면 이 사진을 바로 읽어 채워 드려요.' } });
    return;
  }

  openModal({
    title: '내역서 읽는 중',
    body: '<div class="ocr-scan loading" style="font-size:12.5px">⏳ 내역서에서 공연명·일시·공연장·좌석·예매처·금액·예매번호를 찾고 있어요…</div>',
  });
  let parsed = null;
  let notice = null;
  try {
    const text = await ocrSpaceParse(blob, key);
    parsed = parseReceiptText(text);
    const found = OCR_RECEIPT_FIELDS.filter((k) => parsed[k]);
    if (!found.length) notice = { type: 'fail', text: '글자는 읽었지만 채울 항목을 찾지 못했어요. 직접 입력해 주세요.' };
  } catch (err) {
    console.warn('[OCR]', err);
    notice = { type: 'fail', text: ocrErrorMessage(err) };
  }
  if (els.overlay.hidden) return; // 읽는 동안 사용자가 창을 닫았으면 그대로 둔다
  openRecordForm({ status, prefill: parsed, prefillReceipt: blob, ocrNotice: notice });
}

function applyPrefillToForm(parsed, formEl) {
  return applyReceiptFields(parsed, formEl, { overwrite: true });
}

/* ── 권종명 · 할인쿠폰 ───────────────────────────────────────────────
   예전에는 `discount` 한 칸에 몰아 두었지만, 권종명(좌석 등급·할인권 이름)과
   할인쿠폰(실제로 쓴 쿠폰)은 다른 정보다. 예전 데이터는 권종명으로 읽는다. */
const OCR_TICKETTYPE_FALLBACK = '직접 입력';

function ticketTypeOf(rec) {
  if (!rec) return '';
  const value = rec.ticketType != null ? rec.ticketType : rec.discount;
  return String(value || '').trim();
}

/* 폼에 보이는 '직접 입력'은 안내말이라 저장하지 않는다 */
function ticketTypeFromInput(value) {
  const text = String(value || '').trim();
  return text === OCR_TICKETTYPE_FALLBACK ? '' : text;
}

/* ── 좌석 · 권종 (한 번에 두 매 이상) ────────────────────────────────
   예전 기록은 `seat`·`ticketType` 한 칸짜리 문자열이다. 두 장 이상 예매하면
   좌석마다 권종이 다를 수 있어 `seatItems: [{ seat, ticketType }, …]`를 함께 쓴다.
   단일 문자열 기록도 seatItemsOf()가 한 줄짜리 배열로 바꿔 읽으므로 저장·표시·
   좌석표 마킹이 모두 같은 길로 흐른다(100% 하위 호환). */
function seatItemsOf(rec) {
  if (!rec) return [];
  if (Array.isArray(rec.seatItems) && rec.seatItems.length) {
    const items = rec.seatItems
      .map((it) => {
        const row = {
          seat: String((it && it.seat) || '').trim(),
          ticketType: ticketTypeFromInput((it && it.ticketType) || ''),
        };
        /* 130차 — 좌석별 양도·양수(+나눔) 상태와 선택 금액 (없으면 내 자리·균등 배분).
           예전 단독 `transfer: 'share'` 는 양도+나눔으로 읽어 그대로 이어 준다. */
        const transfer = seatTransferOf(it);
        if (transfer) row.transfer = transfer;
        if (seatShareOf(it)) row.share = true;
        const p = seatPriceOf(it);
        if (p) row.price = p;
        return row;
      })
      .filter((it) => it.seat || it.ticketType);
    if (items.length) return items;
  }
  const seat = String(rec.seat || '').trim();
  const ticketType = ticketTypeOf(rec);
  if (!seat && !ticketType) return [];
  return [{ seat, ticketType }];
}

/* ── 103차 → 130차 — 좌석별 양도·양수·나눔 ─────────────────────────────
   seatItems 각 항목의 선택 필드
     · transfer : ''(내 자리, 기본) | 'out'(양도) | 'in'(양수)
     · share    : 독립 보조 토글(나눔). 'out'·'in' 과 함께 쓸 수 있다
                  (양도+나눔 = `양도 · 나눔`, 양수+나눔 = `양수 · 나눔`)
     · price    : 선택적 좌석별 금액(숫자). 비워 두면 rec.price 를 좌석 수로 균등 배분
   예전(103차) 단독 `transfer: 'share'`(나눔 보냄)는 `양도 · 나눔`과 같은 뜻이라
   `{ transfer: 'out', share: true }` 로 읽어 하위 호환을 지킨다. */
function normalizeSeatTransfer(rawTransfer, rawShare) {
  const t = String(rawTransfer || '');
  if (t === 'share') return { transfer: 'out', share: true };
  if (t === 'out' || t === 'in') return { transfer: t, share: !!rawShare };
  return { transfer: '', share: false };
}
function seatTransferOf(it) {
  return normalizeSeatTransfer(it && it.transfer, it && it.share).transfer;
}
function seatShareOf(it) {
  return normalizeSeatTransfer(it && it.transfer, it && it.share).share;
}
/* 이 좌석이 내 자리인가 — '내 자리'와 '양수'는 내가 앉는 좌석, '양도'는 남에게 간 좌석 */
function seatIsOwn(it) {
  const t = seatTransferOf(it);
  return t === '' || t === 'in';
}
function seatPriceOf(it) {
  const n = Number(it && it.price);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}
function seatTransferBadge(it) {
  const t = seatTransferOf(it);
  if (!t) return '';
  const base = t === 'out' ? '양도' : '양수';
  return seatShareOf(it) ? `${base} · 나눔` : base;
}
/* 좌석 하나가 차지하는 금액 — 직접 적은 금액 우선, 없으면 총액 균등 배분 */
function seatAmountOf(rec, item) {
  const explicit = seatPriceOf(item);
  if (explicit) return explicit;
  const total = Number(rec && rec.price) || 0;
  if (!total) return 0;
  const items = seatItemsOf(rec);
  let seatTotal = 0;
  for (const it of items) seatTotal += it.seat ? countSeatsInText(it.seat) : 1;
  const cnt = item && item.seat ? countSeatsInText(item.seat) : 1;
  return Math.round(total * cnt / Math.max(1, seatTotal));
}
/* 실예매 지출에서 빼는 좌석 금액 — 양도(판매) 좌석과 나눔 양수(0원) 좌석.
   나눔 양도(양도+나눔)와 레거시 단독 나눔(지출 포함)은 내 돈을 낸 것이라 빼지 않는다. */
function seatOutDeductionOf(rec) {
  const total = Number(rec && rec.price) || 0;
  if (!total) return 0;
  let deducted = 0;
  for (const it of seatItemsOf(rec)) {
    const t = seatTransferOf(it);
    const share = seatShareOf(it);
    if ((t === 'out' && !share) || (t === 'in' && share)) deducted += seatAmountOf(rec, it);
  }
  return Math.min(total, deducted);
}
function seatTransferSummaryOf(rec) {
  const items = seatItemsOf(rec);
  const out = items.filter((it) => seatTransferOf(it) === 'out');
  const taken = items.filter((it) => seatTransferOf(it) === 'in');
  const share = items.filter((it) => seatShareOf(it));
  return { items, out, in: taken, share, hasGiven: out.length + taken.length > 0 };
}
/* 내가 앉는(또는 받은) 좌석 — 실예매 안의 양도 보낸 좌석은 뺀다. 양수(in)는 내 자리로 넣는다 */
function ownSeatItemsOf(rec) {
  const items = seatItemsOf(rec);
  if (rec && rec.status === 'booked') return items.filter(seatIsOwn);
  return items;
}
function ownSeatTextOf(rec) {
  return ownSeatItemsOf(rec).map((it) => it.seat).filter(Boolean).join(' · ');
}
function ownSeatCountOf(rec) {
  let n = 0;
  for (const it of ownSeatItemsOf(rec)) if (it.seat) n += countSeatsInText(it.seat);
  return n;
}
function ownSeatListOf(rec) {
  const out = [];
  for (const it of ownSeatItemsOf(rec)) {
    if (!it.seat) continue;
    for (const chunk of String(it.seat).split(/[·,、/]/).map((s) => s.trim()).filter(Boolean)) {
      if (!out.includes(chunk)) out.push(chunk);
    }
  }
  return out;
}
/* 이 기록이 내 관극으로 남는가 — 실예매의 모든 좌석을 양도·나눔 보냈으면 내 자리가 아니다 */
function hasOwnSeat(rec) {
  if (!rec || rec.status !== 'booked') return true;
  const items = seatItemsOf(rec);
  if (!items.length) return true;
  return items.some(seatIsOwn);
}
/* 실예매인데 모든 좌석을 남에게 보냈을 때 — 'out' | 'share' | '' */
function bookedAllGivenOf(rec) {
  if (!rec || rec.status !== 'booked') return '';
  const items = seatItemsOf(rec);
  if (!items.length) return '';
  const given = items.filter((it) => !seatIsOwn(it));
  if (given.length !== items.length) return '';
  return given.every((it) => seatShareOf(it)) ? 'share' : 'out';
}
function seatBadgeHTML(it, { sm = false } = {}) {
  const t = seatTransferOf(it);
  if (!t) return '';
  const cls = `${t}${seatShareOf(it) ? ' share' : ''}`;
  return `<span class="seat-xfer${sm ? ' sm' : ''} ${cls}">${esc(seatTransferBadge(it))}</span>`;
}
/* 좌석 이름 옆에 양도·나눔 배지를 붙인 HTML */
function seatTextWithMarksHTML(rec, { price = false, sm = true } = {}) {
  const seats = seatItemsOf(rec).filter((it) => it.seat);
  if (!seats.length) return '';
  const marked = seats.some((it) => seatTransferOf(it)) || (price && seats.some((it) => seatPriceOf(it)));
  if (!marked) return esc(seats.map((it) => it.seat).join(' · '));
  return seats.map((it) => {
    const p = price && seatPriceOf(it) ? ` <span class="seat-price">${esc(moneyText(seatPriceOf(it)))}</span>` : '';
    return `${esc(it.seat)}${seatBadgeHTML(it, { sm })}${p}`;
  }).join(' · ');
}

/* 좌석 문자열 전체 — 좌석표 마킹·카드 요약에 쓴다 (여러 매면 ' · '로 잇는다) */
function seatTextOf(rec) {
  return seatItemsOf(rec).map((it) => it.seat).filter(Boolean).join(' · ');
}

/* 좌석 문자열 하나에 든 자리 수.
   "R석B구역1열12번,R석B구역1열13번,R석B구역1열14번"처럼 한 칸에 쉼표로
   여러 자리를 적은 경우도 자리마다 센다(예전에는 1석으로 셌다). */
function countSeatsInText(text) {
  const raw = String(text || '').replace(/\u00a0/g, ' ').trim();
  if (!raw) return 0;
  const parsed = parseSeatText(raw);
  if (parsed.length) return parsed.length;
  return raw.split(/[·,、/]/).map((s) => s.trim()).filter(Boolean).length;
}

/* 기록 한 건의 좌석 수 — 좌석 칸마다 자리 수를 더한다 */
function seatCountOf(rec) {
  let n = 0;
  for (const it of seatItemsOf(rec)) if (it.seat) n += countSeatsInText(it.seat);
  return n;
}

/* 기록의 좌석을 자리 하나씩 풀어 놓은 목록 — "A,B번,C번" → [A, B번, C번] */
function seatListOf(rec) {
  const out = [];
  for (const it of seatItemsOf(rec)) {
    if (!it.seat) continue;
    for (const chunk of String(it.seat).split(/[·,、/]/).map((s) => s.trim()).filter(Boolean)) {
      if (!out.includes(chunk)) out.push(chunk);
    }
  }
  return out;
}

/* 권종명 목록 — 좌석마다 다르면 여러 개, 같으면 하나 */
function ticketTypesOf(rec) {
  const out = [];
  for (const it of seatItemsOf(rec)) {
    const value = String(it.ticketType || '').trim();
    if (value && !out.includes(value)) out.push(value);
  }
  if (!out.length) {
    const legacy = ticketTypeOf(rec);
    if (legacy) out.push(legacy);
  }
  return out;
}

/* 저장용 권종명 — 한 가지면 그 값, 섞여 있으면 ' · '로 잇는다 */
function ticketTypeStoreValue(items) {
  const list = [];
  for (const it of items || []) {
    const value = String((it && it.ticketType) || '').trim();
    if (value && !list.includes(value)) list.push(value);
  }
  return list.join(' · ');
}

/* 1층 B열 12번 · 1층 B열 13번 → 1층 B열 12번 · 13번 (같은 열일 때만 줄인다) */
function collapseSeatNums(seats) {
  const list = (seats || []).map((s) => String(s || '').trim()).filter(Boolean);
  if (list.length <= 1) return list[0] || '';
  const parts = list.map((s) => {
    const m = s.match(/^(.*?)(\d{1,3})\s*번\s*$/);
    return m ? { pre: m[1].replace(/\s+$/, ''), num: m[2] } : null;
  });
  if (parts.every(Boolean) && parts.every((p) => p.pre === parts[0].pre)) {
    return `${parts[0].pre} ${parts[0].num}번${parts.slice(1).map((p) => ` · ${p.num}번`).join('')}`;
  }
  return list.join(' · ');
}

/* 관극 카드에 보여 줄 좌석·권종 — 좌석별 권종이 다르면 좌석마다 짝지어 보여 준다 */
function seatDisplayOf(rec) {
  const items = seatItemsOf(rec);
  const seats = items.map((it) => it.seat).filter(Boolean);
  const types = ticketTypesOf(rec);
  const perSeat = types.length > 1;
  if (perSeat) {
    return {
      seatText: '',
      typeText: '',
      pairs: items.filter((it) => it.seat).map((it) => `${it.seat} · ${it.ticketType || '권종 미기재'}`),
      count: seats.length,
    };
  }
  const seatText = seats.length
    ? `${collapseSeatNums(seats)}${seats.length > 1 ? ` (${seats.length}매)` : ''}`
    : '';
  return { seatText, typeText: types[0] || '', pairs: null, count: seats.length };
}

/* ── 좌석 · 권종 입력 줄 (폼·전환 시트가 함께 쓴다) ─────────────────── */
function seatRowsIdOf(prefix) {
  return prefix === 'c' ? 'convSeatRows' : 'seatRows';
}

/* 130차 — 좌석마다 주 선택 [내 자리 | 양도 | 양수] + 독립 보조 토글 [나눔].
   양도·양수를 고르면 좌석 금액 칸이 열리고, 나눔은 양도·양수와 함께 켤 수 있다.
   내 자리를 고르면 나눔은 자동으로 꺼지고 비활성화된다. */
function seatRowHTML({ seat = '', ticketType = '', transfer = '', share = false, price = 0 } = {}, { first = false, prefix = 'f' } = {}) {
  const norm = normalizeSeatTransfer(transfer, share);
  const t = norm.transfer;
  const shareOn = norm.share;
  const priceStr = Number(price) > 0 ? Number(price).toLocaleString('ko-KR') : '';
  const xbtn = (val, label) => `<button type="button" class="xfer-btn${t === val ? ' is-on' : ''}" data-xfer="${val}" aria-pressed="${t === val ? 'true' : 'false'}">${label}</button>`;
  const shareTip = t ? '양도·양수와 함께 나눔' : '양도 또는 양수를 먼저 선택해 주세요';
  return `<div class="seat-line" data-transfer="${t}" data-share="${shareOn ? 'true' : ''}">
      <div class="sl-main">
        <input type="text" class="sl-seat"${first ? ` id="${prefix}Seat"` : ''} autocomplete="off"
          placeholder="좌석 (예: R석 1층 B열 12번)" value="${esc(seat)}">
        <input type="text" class="sl-type"${first ? ` id="${prefix}TicketType"` : ''} autocomplete="off"
          placeholder="권종명 (예: 프리뷰 할인)" value="${esc(ticketType)}">
        <button type="button" class="sl-del" data-act="seatdel" aria-label="이 좌석 줄 빼기" title="이 줄 빼기">✕</button>
      </div>
      <div class="sl-foot">
        <div class="sl-xfer-row">
          <div class="sl-xfer" role="group" aria-label="이 좌석 상태">${xbtn('', '내 자리')}${xbtn('out', '양도')}${xbtn('in', '양수')}</div>
          <button type="button" class="share-btn${shareOn ? ' is-on' : ''}" data-share-btn aria-pressed="${shareOn ? 'true' : 'false'}"${t ? '' : ' disabled'} title="${shareTip}">나눔</button>
        </div>
        <label class="sl-price-wrap"${t ? '' : ' hidden'}>
          <span class="sl-price-label">좌석 금액</span>
          <input type="text" class="sl-price" inputmode="numeric" autocomplete="off" placeholder="비우면 균등 배분" value="${esc(priceStr)}">
        </label>
      </div>
    </div>`;
}

function seatRowsHTML(items, prefix = 'f') {
  const list = Array.isArray(items) && items.length ? items : [{ seat: '', ticketType: '' }];
  return `<div class="seat-rows" id="${seatRowsIdOf(prefix)}" data-prefix="${prefix}">
      ${list.map((it, i) => seatRowHTML(it, { first: i === 0, prefix })).join('')}
    </div>
    <div class="seat-tools">
      <button type="button" class="btn soft sm" data-act="seatadd">＋ 좌석 추가</button>
      <button type="button" class="btn ghost sm" data-act="seatcopy">동일 권종 적용</button>
    </div>`;
}

function seatLinesOf(box) {
  return box ? $$('.seat-line', box) : [];
}

function seatItemsFromRows(box) {
  const items = seatLinesOf(box)
    .map((line) => {
      const item = {
        seat: String((line.querySelector('.sl-seat') || {}).value || '').trim(),
        ticketType: ticketTypeFromInput((line.querySelector('.sl-type') || {}).value),
      };
      const t = line.dataset.transfer === 'out' || line.dataset.transfer === 'in' ? line.dataset.transfer : '';
      if (t) item.transfer = t;
      if (t && line.dataset.share === 'true') item.share = true;
      if (t) {
        const digits = String((line.querySelector('.sl-price') || {}).value || '').replace(/[^\d]/g, '');
        if (digits && Number(digits) > 0) item.price = Number(digits);
      }
      return item;
    })
    .filter((it) => it.seat || it.ticketType);
  /* 좌석이 적힌 줄이 있으면 빈 줄(권종만 남은 줄)은 저장하지 않는다 */
  if (items.some((it) => it.seat)) return items.filter((it) => it.seat);
  return items;
}

/* 줄을 다시 그린다. `ocrAuto`면 OCR이 채운 값으로 표시해 두어 사람이 고친 값과 구분한다 */
function renderSeatRows(box, items, { ocrAuto = false } = {}) {
  if (!box) return;
  const prefix = box.dataset.prefix || 'f';
  const list = Array.isArray(items) && items.length ? items : [{ seat: '', ticketType: '' }];
  box.innerHTML = list.map((it, i) => seatRowHTML(it, { first: i === 0, prefix })).join('');
  if (ocrAuto) {
    $$('input', box).forEach((el) => { if (el.value) el.dataset.ocrAuto = el.value; });
  }
}

/* 폼 안의 좌석 줄 조작 — 추가·삭제·첫 줄 권종 복사
   `els.modalBody` 에 붙인 리스너를 돌려주는 함수로 떼어 낼 수 있게 한다
   (1단계 — 모달을 다시 열 때마다 리스너가 하나씩 쌓이던 것을 modalCleanup 으로 정리). */
function bindSeatRows(bodyEl, prefix = 'f') {
  const box = $(`#${seatRowsIdOf(prefix)}`, bodyEl);
  if (!box) return () => {};
  const onClick = (ev) => {
    /* 130차 — 좌석 상태 주 선택 [내 자리 | 양도 | 양수], 나눔은 독립 보조 토글 */
    const xbtn = ev.target.closest('[data-xfer]');
    if (xbtn) {
      const line = xbtn.closest('.seat-line');
      if (!line) return;
      const val = xbtn.dataset.xfer === 'out' || xbtn.dataset.xfer === 'in' ? xbtn.dataset.xfer : '';
      line.dataset.transfer = val;
      $$('[data-xfer]', line).forEach((b) => {
        const on = (b.dataset.xfer || '') === val;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      const shareBtn = line.querySelector('[data-share-btn]');
      if (!val) {
        /* 내 자리로 돌리면 나눔은 자동 해제·비활성화 */
        line.dataset.share = '';
        if (shareBtn) {
          shareBtn.classList.remove('is-on');
          shareBtn.setAttribute('aria-pressed', 'false');
        }
      }
      if (shareBtn) {
        shareBtn.disabled = !val;
        shareBtn.title = val ? '양도·양수와 함께 나눔' : '양도 또는 양수를 먼저 선택해 주세요';
      }
      const wrap = line.querySelector('.sl-price-wrap');
      if (wrap) wrap.hidden = !val;
      return;
    }
    const shareBtn = ev.target.closest('[data-share-btn]');
    if (shareBtn) {
      const line = shareBtn.closest('.seat-line');
      if (!line) return;
      const base = line.dataset.transfer === 'out' || line.dataset.transfer === 'in' ? line.dataset.transfer : '';
      if (!base || shareBtn.disabled) return;
      const on = !shareBtn.classList.contains('is-on');
      shareBtn.classList.toggle('is-on', on);
      shareBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      line.dataset.share = on ? 'true' : '';
      return;
    }
    const btn = ev.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'seatadd') {
      const prev = seatLinesOf(box).slice(-1)[0];
      const prevType = prev ? ticketTypeFromInput((prev.querySelector('.sl-type') || {}).value) : '';
      const wrap = document.createElement('div');
      wrap.innerHTML = seatRowHTML({ seat: '', ticketType: prevType });
      const line = wrap.firstElementChild;
      box.appendChild(line);
      const seatInput = line.querySelector('.sl-seat');
      if (seatInput) seatInput.focus();
      return;
    }
    if (act === 'seatdel') {
      const line = btn.closest('.seat-line');
      if (!line) return;
      const lines = seatLinesOf(box);
      if (lines.length <= 1) {
        $$('input', line).forEach((el) => { el.value = ''; delete el.dataset.ocrAuto; });
        return;
      }
      line.remove();
      /* 첫 줄이 빠지면 남은 첫 줄이 #fSeat·#fTicketType 자리를 이어받는다 */
      const first = seatLinesOf(box)[0];
      if (first) {
        const s = first.querySelector('.sl-seat');
        const t = first.querySelector('.sl-type');
        if (s && !s.id) s.id = `${prefix}Seat`;
        if (t && !t.id) t.id = `${prefix}TicketType`;
      }
      return;
    }
    if (act === 'seatcopy') {
      const lines = seatLinesOf(box);
      if (!lines.length) return;
      const value = ticketTypeFromInput((lines[0].querySelector('.sl-type') || {}).value);
      lines.slice(1).forEach((line) => {
        const input = line.querySelector('.sl-type');
        if (input) input.value = value;
      });
      toast(value ? `첫 줄 권종 ‘${value}’을 아래 줄에 똑같이 넣었어요.` : '첫 줄에 권종명을 먼저 적어 주세요.', '🎟️');
    }
  };
  const onInput = (ev) => {
    const el = ev.target.closest('.sl-price');
    if (!el) return;
    const digits = String(el.value || '').replace(/[^\d]/g, '');
    el.value = digits ? Number(digits).toLocaleString('ko-KR') : '';
  };
  bodyEl.addEventListener('click', onClick);
  bodyEl.addEventListener('input', onInput);
  return () => {
    bodyEl.removeEventListener('click', onClick);
    bodyEl.removeEventListener('input', onInput);
  };
}

/* OCR이 읽은 좌석별 권종을 폼에 채운다 (사람이 이미 적은 값은 건드리지 않는다) */
function applySeatItemsToForm(items, formEl, { overwrite = false } = {}) {
  const box = $('#seatRows', formEl) || $('#convSeatRows', formEl);
  if (!box || !Array.isArray(items) || !items.length) return false;
  const touched = seatLinesOf(box).some((line) => {
    const s = line.querySelector('.sl-seat');
    const t = line.querySelector('.sl-type');
    return [s, t].some((el) => {
      if (!el) return false;
      const value = String(el.value || '').trim();
      return value && value !== (el.dataset.ocrAuto || '') && value !== OCR_TICKETTYPE_FALLBACK;
    });
  });
  if (!overwrite && touched) return false;
  renderSeatRows(box, items, { ocrAuto: true });
  return true;
}

/* 연락처 4자리 — 숫자만 남기고 마지막 네 자리를 쓴다 */
function phone4FromInput(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length > 4 ? digits.slice(-4) : digits;
}

/* 4자리 칸은 숫자만 받고, 번호를 통째로 붙여 넣으면 뒤 4자리만 남긴다 */
function bindPhone4Input(selector, root) {
  const el = $(selector, root || document);
  if (!el) return;
  el.addEventListener('input', () => {
    const next = phone4FromInput(el.value);
    if (el.value !== next) el.value = next;
  });
  el.addEventListener('paste', (ev) => {
    const clip = ev.clipboardData || window.clipboardData;
    const text = clip && typeof clip.getData === 'function' ? clip.getData('text') : '';
    const digits = String(text || '').replace(/\D/g, '');
    if (digits.length <= 4) return;
    ev.preventDefault();
    el.value = phone4FromInput(digits);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

/* '직접 입력'이 적힌 칸은 누르면 통째로 골라져 바로 고쳐 쓸 수 있게 한다 */
function bindTicketTypeFallback(selector, root) {
  const el = $(selector, root || document);
  if (!el) return;
  const selectIfFallback = () => {
    if (el.value === OCR_TICKETTYPE_FALLBACK) el.select();
  };
  el.addEventListener('focus', selectIfFallback);
  el.addEventListener('click', selectIfFallback);
}

/* ══ 69차 — 작품명 자동완성 (2글자 이상) ═════════════════════════════════
   전에는 `<input list="showTitles">` 네이티브 datalist 에 작품 2,388편을 통째로 붙여 두었다.
   모바일 브라우저는 포커스만 줘도 그것을 전부 펼쳐 화면을 가렸고, 1글자만 쳐도 목록이 쏟아졌다.
   그래서 datalist 를 걷어내고 목록을 직접 그린다 — 입력란 바로 아래(자리가 없으면 위)에
   떠 있는 목록이라 모달 본문 스크롤에 잘리지 않는다.
     · 2글자 미만: 목록을 아예 띄우지 않는다. 포커스만으로는 뜨지 않는다.
     · 2글자 이상: 제목·짧은 제목·별칭에 그 글자가 들어간 작품을 최대 18건.
     · 항목을 누르면 그 작품의 **정식 제목**이 입력란에 들어간다(별칭으로 골라도 정식 제목).
   `enabled()` 가 false 인 동안(요청 분류 `공연 정보 등록 요청`)은 목록을 띄우지 않는다 —
   그 분류는 디비에 없는 공연 이름을 그대로 적는 칸이라 자동완성이 방해가 된다. */
const TITLE_AC_MIN = 2;
const TITLE_AC_MAX = 18;
let titleAcCleanups = [];

function closeTitleAutocompletes() {
  const jobs = titleAcCleanups;
  titleAcCleanups = [];
  for (const job of jobs) {
    try { job(); } catch (_) { /* noop */ }
  }
}

/* 비교용 문자열 — 공백·문장부호·가운뎃점을 걷어낸 소문자 (`윌리엄과 윌리엄의 윌리엄들` → `윌리엄과윌리엄의윌리엄들`) */
function acKey(text) {
  return String(text || '').toLowerCase()
    .replace(/[\s·・.,:;'"“”‘’()\[\]{}<>〈〉《》\-_/\\|!?~`^*+@#$%&=]/g, '');
}

/* 176차 — 제목·짧은 제목·별칭이 정확히 1글자인 작품(판·탓·굴)을 찾는다.
   1글자 입력은 이렇게 정확히 일치하는 작품이 있을 때만 자동완성·자동 공지에 쓴다.
   다른 1글자 입력(예: 'ㅋ', '아')은 null 이라 검색 잡음이 생기지 않는다. */
function titleAcShortExact(shows, query) {
  const key = acKey(query);
  if (key.length !== 1) return null;
  for (const s of (Array.isArray(shows) ? shows : [])) {
    if (!s) continue;
    if (acKey(s.title) === key) return s;
    if (s.shortTitle && acKey(s.shortTitle) === key) return s;
    if (Array.isArray(s.aliases) && s.aliases.some((a) => acKey(a) === key)) return s;
  }
  return null;
}

/* 작품 목록을 비교용으로 한 번만 펼쳐 둔다 — state.shows 가 새로 들어오면 다시 만든다 */
let titleAcCache = { ref: null, len: -1, rows: [] };
function titleAcRows(shows) {
  const list = Array.isArray(shows) ? shows : [];
  if (titleAcCache.ref === list && titleAcCache.len === list.length) return titleAcCache.rows;
  const rows = [];
  const seen = new Set();
  for (const s of list) {
    const title = String((s && s.title) || '').trim();
    if (!title) continue;
    const key = acKey(title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const extra = [...new Set([s.shortTitle, ...(Array.isArray(s.aliases) ? s.aliases : [])]
      .map((t) => String(t || '').trim())
      .filter((t) => t && acKey(t) && acKey(t) !== key))];
    rows.push({ title, extra, key, extraKey: extra.map(acKey) });
  }
  titleAcCache = { ref: list, len: list.length, rows };
  return rows;
}

/* 글자가 들어간 작품 찾기 — 띄어쓰기로 나눈 말이 모두 들어 있으면 된다(순서는 상관없다).
   순서: 첫 말로 시작하는 제목 → 별칭 앞 → 제목 중간 → 별칭 중간 → 그 밖 */
function titleAcMatches(shows, query) {
  const tokens = String(query || '').trim().toLowerCase().split(/\s+/).map(acKey).filter(Boolean);
  if (!tokens.length) return { items: [], total: 0 };
  const joined = tokens.join('');
  /* 176차 — 1글자 입력은 제목·별칭이 정확히 그 1글자인 작품만 후보로 둔다 */
  const short = joined.length < TITLE_AC_MIN;
  if (short && !titleAcShortExact(shows, query)) return { items: [], total: 0 };
  const hasAll = (hay) => tokens.every((t) => hay.includes(t));
  const t0 = tokens[0];
  const scored = [];
  for (const row of titleAcRows(shows)) {
    const inTitle = short ? row.key === joined : hasAll(row.key);
    const inExtra = short ? row.extraKey.includes(joined) : row.extraKey.some(hasAll);
    if (!inTitle && !inExtra) continue;
    let score = 4;
    if (inTitle && row.key.startsWith(t0)) score = 0;
    else if (!inTitle && row.extraKey.some((k) => k.startsWith(t0))) score = 1;
    else if (inTitle && row.key.includes(t0)) score = 2;
    else if (inExtra) score = 3;
    scored.push({ row, score });
  }
  scored.sort((a, b) => a.score - b.score
    || a.row.title.length - b.row.title.length
    || a.row.title.localeCompare(b.row.title, 'ko'));
  return { items: scored.slice(0, TITLE_AC_MAX).map((s) => s.row), total: scored.length };
}

/* 목록에서 찾은 글자에 표시를 준다 — 긴 말부터, 띄어쓰기까지 똑같이 들어 있는 말 하나 */
function acHighlight(text, query) {
  const raw = String(text || '');
  const lower = raw.toLowerCase();
  const tokens = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean)
    .sort((a, b) => b.length - a.length);
  for (const tok of tokens) {
    const at = lower.indexOf(tok);
    if (at < 0) continue;
    return esc(raw.slice(0, at)) + `<mark>${esc(raw.slice(at, at + tok.length))}</mark>` + esc(raw.slice(at + tok.length));
  }
  return esc(raw);
}

/* 입력란 하나에 자동완성 목록을 붙인다. 모달이 닫히면 closeTitleAutocompletes() 가 걷는다. */
function bindTitleAutocomplete(input, { enabled = () => true, onPick = null } = {}) {
  if (!input || input.dataset.titleAc === 'on') return null;
  input.dataset.titleAc = 'on';
  input.setAttribute('autocomplete', 'off');
  input.removeAttribute('list');

  const listEl = document.createElement('div');
  listEl.className = 'title-ac';
  listEl.id = `${input.id || 'titleAc'}List`;
  listEl.hidden = true;
  listEl.setAttribute('role', 'listbox');
  listEl.setAttribute('aria-label', '작품 목록');
  document.body.appendChild(listEl);
  input.setAttribute('aria-controls', listEl.id);
  input.setAttribute('aria-expanded', 'false');

  let items = [];
  let active = -1;
  let isOpen = false;
  let justPicked = false;

  const place = () => {
    const r = input.getBoundingClientRect();
    const vh = window.innerHeight || document.documentElement.clientHeight;
    const gap = 5;
    const below = vh - r.bottom - gap - 10;
    const above = r.top - gap - 10;
    const goUp = below < 160 && above > below;
    const maxH = Math.max(96, Math.min(340, goUp ? above : below));
    listEl.style.left = `${Math.round(r.left)}px`;
    listEl.style.width = `${Math.round(r.width)}px`;
    listEl.style.maxHeight = `${Math.round(maxH)}px`;
    if (goUp) {
      listEl.style.top = 'auto';
      listEl.style.bottom = `${Math.round(vh - r.top + gap)}px`;
    } else {
      listEl.style.bottom = 'auto';
      listEl.style.top = `${Math.round(r.bottom + gap)}px`;
    }
  };

  const hide = () => {
    if (isOpen) {
      listEl.hidden = true;
      listEl.innerHTML = '';
    }
    isOpen = false;
    active = -1;
    items = [];
    input.setAttribute('aria-expanded', 'false');
  };

  const markActive = (idx) => {
    active = idx;
    listEl.querySelectorAll('.title-ac-item').forEach((el, i) => {
      el.classList.toggle('is-on', i === idx);
      el.setAttribute('aria-selected', i === idx ? 'true' : 'false');
    });
    const cur = listEl.querySelectorAll('.title-ac-item')[idx];
    if (cur && typeof cur.scrollIntoView === 'function') cur.scrollIntoView({ block: 'nearest' });
  };

  const pick = (row) => {
    justPicked = true;
    input.value = row.title;
    hide();
    input.dispatchEvent(new Event('input', { bubbles: true }));
    justPicked = false;
    if (typeof onPick === 'function') onPick(row.title);
  };

  const show = () => {
    const typed = String(input.value || '').trim();
    const key = acKey(typed);
    /* 176차 — 1글자 제목 작품(판·탓·굴)은 정확히 일치할 때만 목록을 띄운다 */
    const shortOk = key.length === 1 && !!titleAcShortExact(state.shows, typed);
    if (input.disabled || input.readOnly || !enabled() || (key.length < TITLE_AC_MIN && !shortOk)) {
      hide();
      return;
    }
    const { items: found, total } = titleAcMatches(state.shows, typed);
    /* 이미 정식 제목을 다 적었으면 다시 띄우지 않는다 (1글자 제목은 눌러서 고를 수 있게 남긴다) */
    if (!found.length || (found.length === 1 && found[0].title === typed && key.length >= TITLE_AC_MIN)) {
      hide();
      return;
    }
    items = found;
    active = -1;
    listEl.innerHTML = found.map((row, i) => `
      <button type="button" class="title-ac-item" role="option" aria-selected="false" data-ac="${i}">
        <span class="ac-title">${acHighlight(row.title, typed)}</span>
        ${row.extra.length ? `<span class="ac-meta">${esc(row.extra.slice(0, 3).join(' · '))}</span>` : ''}
      </button>`).join('')
      + (total > found.length ? `<p class="title-ac-more">…외 ${total - found.length}건 · 더 치면 좁혀져요</p>` : '');
    listEl.hidden = false;
    isOpen = true;
    input.setAttribute('aria-expanded', 'true');
    place();
  };

  input.addEventListener('input', () => {
    if (justPicked) return;
    show();
  });
  input.addEventListener('focus', show);
  input.addEventListener('blur', () => {
    setTimeout(() => { if (document.activeElement !== input) hide(); }, 140);
  });
  input.addEventListener('keydown', (ev) => {
    if (!isOpen) return;
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      markActive(Math.min(items.length - 1, active + 1));
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      markActive(Math.max(0, active - 1));
    } else if (ev.key === 'Enter') {
      if (active >= 0 && items[active]) {
        ev.preventDefault();
        pick(items[active]);
      }
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      hide();
    }
  });
  /* pointerdown 으로 받아야 모바일 키보드가 내려가지 않고 입력란 포커스가 유지된다 */
  listEl.addEventListener('pointerdown', (ev) => {
    const btn = ev.target.closest('[data-ac]');
    if (!btn) return;
    ev.preventDefault();
    const row = items[Number(btn.dataset.ac)];
    if (row) pick(row);
  });

  const onViewportChange = () => {
    if (!isOpen) return;
    const r = input.getBoundingClientRect();
    const vh = window.innerHeight || document.documentElement.clientHeight;
    if (!input.isConnected || r.bottom < 0 || r.top > vh) { hide(); return; }
    place();
  };
  window.addEventListener('scroll', onViewportChange, true);
  window.addEventListener('resize', onViewportChange);

  titleAcCleanups.push(() => {
    hide();
    window.removeEventListener('scroll', onViewportChange, true);
    window.removeEventListener('resize', onViewportChange);
    if (listEl.parentNode) listEl.parentNode.removeChild(listEl);
  });

  return { close: hide };
}

/* ── 일정 폼 ──────────────────────────────────────────────────────── */
function openRecordForm({ status: initialStatus = 'booked', record = null, prefill = null, prefillReceipt = null, ocrNotice = null } = {}) {
  state.editingId = record ? record.id : null;
  state.pickStatus = record ? record.status : initialStatus;
  const isEdit = !!record;
  const r = record || {};
  /* 112차 — 예전에 저장한 `status: 'transfer'` 기록을 수정할 때는 일정 종류 버튼에
     체크가 없어도 기존 양도·양수 구분(transferKind·transferShare)을 그대로 지킨다.
     종류를 바꾸지 않고 저장하면 양도·양수 탭에 그대로 남는다. */
  const legacyTransfer = !!(record && record.status === 'transfer');
  state.pending = {
    receipt: record ? record.receiptImage || null : (prefillReceipt || null),
    seat: record ? record.seatImage || null : null,
  };
  /* 69차 — datalist(2,388편 통째)를 걷어냈다. 2글자 이상 칠 때만 뜨는 목록은 onMount 에서 붙인다. */

  const statusOptions = STATUS_ORDER.map((key) => {
    const st = STATUS[key];
    return `
      <button type="button" class="status-opt" role="radio" aria-checked="${key === state.pickStatus}" data-status="${key}">
        <span class="so-emoji" aria-hidden="true">${st.emoji}</span>
        <span class="so-text"><span class="so-title">${st.label}</span><span class="so-desc">${st.desc}</span></span>
        <span class="so-check" aria-hidden="true">✓</span>
      </button>`;
  }).join('');

  openModal({
    title: isEdit ? '일정 수정' : '새 일정',
    autoFocus: prefill ? '#fTitle' : null,
    body: `
      <form class="form" id="recForm" novalidate>
        <div class="ocr-scan" id="ocrScan" hidden></div>
        <div class="field">
          <label>일정 종류</label>
          <div class="status-pick" role="radiogroup" aria-label="일정 종류" id="statusPick">${statusOptions}</div>
          ${legacyTransfer ? `<p class="field-hint" id="legacyTransferHint">예전에 저장한 양도·양수·나눔 기록이에요. 종류를 그대로 두면 <b>양도·양수 탭</b>에 남고, 위에서 관람 예정·실예매를 고르면 일반 일정으로 바뀌어요.</p>` : ''}
        </div>
        <div class="field">
          <label>내역서 · 좌석표 이미지</label>
          <div class="attach-grid" id="attachGrid"></div>
          <button type="button" class="btn soft sm ocr-run" id="btnOcrRun" hidden>🔑 OCR 키 넣고 자동 읽기</button>
          <p class="field-hint">내역서를 붙이면 <b>공연명·일시·좌석·금액·예매번호</b>를 자동으로 읽어 채워요. 용량은 자동으로 줄여서 보관해요.</p>
          <input type="file" id="fileReceipt" accept="image/*">
          <input type="file" id="fileSeat" accept="image/*">
        </div>
        <div class="field">
          <label for="fTitle">작품명 <span aria-hidden="true" style="color:var(--danger)">*</span></label>
          <input type="text" id="fTitle" autocomplete="off" placeholder="예: 윌리엄과 윌리엄의 윌리엄들" value="${esc(r.showTitle || '')}" required>
          <p class="field-hint">${prefill ? '내역서에서 읽은 작품명이에요. 다르면 고쳐 주세요. ' : ''}2글자 이상 치면 디비에 있는 작품이 <b>목록으로 떠요</b>(별칭도 돼요). 처음 넣는 작품은 공연 정보에도 함께 저장돼요. 포스터는 관극 카드의 <b>공연정보</b>에서 올릴 수 있어요.</p>
        </div>
        <div class="field-row">
          <div class="field">
            <label for="fDate">날짜 <span aria-hidden="true" style="color:var(--danger)">*</span></label>
            <input type="date" id="fDate" value="${esc(r.date || state.selectedDate || todayISO())}" required>
          </div>
          <div class="field">
            <label for="fTime">시간</label>
            <input type="time" id="fTime" value="${esc(r.time || '')}">
          </div>
        </div>
        <div class="field">
          <label for="fVenue">공연장</label>
          <input type="text" id="fVenue" placeholder="예: 대학로 TOM 1관" value="${esc(r.venue || '')}">
        </div>
        <div class="field">
          <label>좌석 · 권종명</label>
          ${seatRowsHTML(seatItemsOf(r), 'f')}
          <p class="field-hint">2매 이상이면 <b>＋ 좌석 추가</b>로 줄을 늘리고, 좌석마다 다른 권종이면 그 줄에 따로 적어 주세요. 좌석 등급·할인권 이름은 <b>권종명</b> 칸에 넣어요.</p>
        </div>
        <div class="field-row">
          <div class="field">
            <label for="fVendor">예매처</label>
            <input type="text" id="fVendor" placeholder="예: 예스24" value="${esc(r.vendor || '')}">
          </div>
          <div class="field">
            <label for="fPrice">결제 금액</label>
            <div class="money-wrap">
              <input type="text" id="fPrice" inputmode="numeric" placeholder="0" value="${r.price ? Number(r.price).toLocaleString('ko-KR') : ''}">
              <span class="won">원</span>
            </div>
          </div>
        </div>
        <div class="field">
          <label for="fCoupon">할인쿠폰</label>
          <input type="text" id="fCoupon" placeholder="예: [네이버] 2,500원 할인" value="${esc(r.coupon || '')}">
        </div>
        <div class="field">
          <label for="fBookingNo">예매번호</label>
          <input type="text" id="fBookingNo" placeholder="예매처에서 받은 번호" value="${esc(r.bookingNo || '')}">
        </div>
        <div class="field-row">
          <div class="field">
            <label for="fBooker">예매자</label>
            <input type="text" id="fBooker" placeholder="예매한 사람 이름" value="${esc(r.booker || '')}">
          </div>
          <div class="field">
            <label for="fBookerPhone4">연락처 4자리</label>
            <input type="text" id="fBookerPhone4" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="뒤 4자리" value="${esc(r.bookerPhone4 || '')}">
          </div>
        </div>
        <p class="field-hint">예매자 옆에는 예매할 때 쓴 휴대폰 번호 뒤 4자리를 적어 두세요. 내역서에 번호가 있으면 자동으로 채워요.</p>
        <div class="field">
          <label for="fMemo">관극 메모</label>
          <textarea id="fMemo" placeholder="캐스팅, 함께 본 사람, 기억해 둘 것…">${esc(r.memo || '')}</textarea>
          <p class="field-hint">별점 후기는 관극 카드에서 <b>후기 작성</b>으로 따로 남겨요.</p>
        </div>
      </form>`,
    foot: `
      <button type="button" class="btn ghost" data-act="cancel">취소</button>
      <button type="button" class="btn primary" data-act="save">${isEdit ? '수정 저장' : '저장'}</button>`,
    onMount: ({ bodyEl, footEl }) => {
      const attachGrid = $('#attachGrid', bodyEl);
      renderAttachTiles(attachGrid);

      const formEl = $('#recForm', bodyEl);
      formEl.addEventListener('submit', (ev) => ev.preventDefault());
      const detachSeatRows = bindSeatRows(bodyEl, 'f');
      bindTitleAutocomplete($('#fTitle', bodyEl));   // 69차 — 2글자 이상이면 작품 목록

      bodyEl.querySelectorAll('#statusPick [data-status]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.pickStatus = btn.dataset.status;
          bodyEl.querySelectorAll('#statusPick [data-status]').forEach((b) => {
            b.setAttribute('aria-checked', b.dataset.status === state.pickStatus ? 'true' : 'false');
          });
          const legacyHint = $('#legacyTransferHint', bodyEl);
          if (legacyHint) legacyHint.hidden = true;
        });
      });

      /* 내역서에서 읽은 값을 먼저 채우고, 무엇을 채웠는지 보여 준다 */
      const scanBox = $('#ocrScan', bodyEl);
      const dateEl = $('#fDate', bodyEl);
      if (!isEdit && dateEl) dateEl.dataset.ocrDefault = dateEl.value;
      bindTicketTypeFallback('#fTicketType', bodyEl);
      bindPhone4Input('#fBookerPhone4', bodyEl);
      if (prefill) {
        const result = applyPrefillToForm(prefill, bodyEl);
        const doneText = receiptScanDoneText(result.filled, result);
        if (doneText) setScan(scanBox, 'done', doneText);
        else if (!ocrNotice) setScan(scanBox, 'fail', '글자는 읽었지만 채울 항목을 찾지 못했어요. 직접 입력해 주세요.');
      }
      if (ocrNotice) setScan(scanBox, ocrNotice.type, ocrNotice.text);

      /* 키가 없거나 다시 읽고 싶을 때, 폼 안에서 바로 OCR */
      const ocrBtn = $('#btnOcrRun', bodyEl);
      const syncOcrBtn = () => {
        if (!ocrBtn) return;
        const hasReceipt = !!state.pending.receipt;
        ocrBtn.hidden = !hasReceipt;
        if (!hasReceipt) return;
        const hasKey = !!(state.settings['ocr.key'] || '');
        ocrBtn.dataset.mode = hasKey ? 'run' : 'key';
        ocrBtn.textContent = hasKey ? '🧾 내역서 다시 읽기' : '🔑 OCR 키 넣고 자동 읽기';
      };
      syncOcrBtn();
      if (ocrBtn) {
        ocrBtn.addEventListener('click', async () => {
          const blob = state.pending.receipt;
          if (!blob) return;
          if (ocrBtn.dataset.mode === 'key') {
            state.ocrPending = { blob, formEl: bodyEl, onDone: syncOcrBtn };
            await askOcrKey({ skipLabel: '닫기' });
            if (!(state.settings['ocr.key'] || '')) state.ocrPending = null;
            syncOcrBtn();
          } else {
            await runReceiptOcr(blob, bodyEl, { onDone: syncOcrBtn });
          }
        });
      }

      const priceEl = $('#fPrice', bodyEl);
      priceEl.addEventListener('input', () => {
        const digits = priceEl.value.replace(/[^\d]/g, '');
        priceEl.value = digits ? Number(digits).toLocaleString('ko-KR') : '';
      });

      const receiptInput = $('#fileReceipt', bodyEl);
      const seatInput = $('#fileSeat', bodyEl);
      receiptInput.addEventListener('change', async () => {
        const blob = await readFileAsBlob(receiptInput, RECEIPT_IMAGE_OPTS);
        if (!blob) return;
        state.pending.receipt = blob;
        renderAttachTiles(attachGrid);
        syncOcrBtn();
        await maybeShowOcrTutorial();
        const key = state.settings['ocr.key'] || '';
        if (key) await runReceiptOcr(blob, bodyEl, { onDone: syncOcrBtn });
        else state.ocrPending = { blob, formEl: bodyEl, onDone: syncOcrBtn };
      });
      seatInput.addEventListener('change', async () => {
        const blob = await readFileAsBlob(seatInput, { maxW: 1400, quality: 0.85, maxBytes: 1200000 });
        if (!blob) return;
        state.pending.seat = blob;
        renderAttachTiles(attachGrid);
      });

      modalCleanup = () => {
        detachSeatRows();
        if (state.photos.receipt) URL.revokeObjectURL(state.photos.receipt);
        if (state.photos.seat) URL.revokeObjectURL(state.photos.seat);
        state.photos = { receipt: null, seat: null };
        state.ocrPending = null;
      };

      footEl.querySelector('[data-act="cancel"]').addEventListener('click', closeModal);
      footEl.querySelector('[data-act="save"]').addEventListener('click', async (ev) => {
        const btn = ev.currentTarget;
        btn.disabled = true;
        try {
          const ok = await saveRecord(bodyEl);
          if (ok) closeModal();
        } finally {
          btn.disabled = false;
        }
      });
    },
  });
}

function renderAttachTiles(grid) {
  const makeTile = (key, icon, label) => {
    const blob = state.pending[key];
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'attach-tile' + (blob ? ' has-img' : '');
    tile.dataset.attach = key;
    tile.setAttribute('aria-label', `${label} ${blob ? '바꾸기' : '추가'}`);
    if (blob) {
      if (state.photos[key]) URL.revokeObjectURL(state.photos[key]);
      const url = URL.createObjectURL(blob);
      state.photos[key] = url;
      tile.innerHTML = `<img src="${url}" alt="${label} 미리보기"><span class="at-done">✓ ${label}</span>`
        + `<span class="at-remove" role="button" tabindex="0" data-remove="${key}" aria-label="${label} 지우기">✕</span>`;
    } else {
      tile.innerHTML = `<span class="at-ico" aria-hidden="true">${icon}</span><span class="at-label">${label} 추가</span><span class="at-hint">사진 선택</span>`;
    }
    const dropImage = () => {
      state.pending[key] = null;
      renderAttachTiles(grid);
    };
    tile.addEventListener('click', (ev) => {
      const removeBtn = ev.target.closest('[data-remove]');
      if (removeBtn) {
        ev.stopPropagation();
        dropImage();
        return;
      }
      const input = key === 'receipt' ? $('#fileReceipt') : $('#fileSeat');
      if (input) input.click();
    });
    tile.addEventListener('keydown', (ev) => {
      if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.closest('[data-remove]')) {
        ev.preventDefault();
        ev.stopPropagation();
        dropImage();
      }
    });
    return tile;
  };
  grid.innerHTML = '';
  grid.appendChild(makeTile('receipt', '🧾', '내역서'));
  grid.appendChild(makeTile('seat', '💺', '좌석표'));
}

async function ensureShowForTitle(title, fields = {}) {
  const now = new Date().toISOString();
  /* 별칭(예: '윌삼')으로 적어도 같은 작품으로 묶는다 — 카탈로그 작품과 기록이 갈라지지 않게 */
  let show = cat.matchShowByTitle(state.shows, title)
    || state.shows.find((s) => String(s.title).trim().toLowerCase() === title.toLowerCase());
  if (!show) {
    show = {
      id: newId('show'),
      origin: 'user',
      title,
      venue: fields.venue || '',
      periodStart: '',
      periodEnd: '',
      runtimeMin: null,
      poster: null,
      cast: [],
      performances: [],
      events: [],
      schedule: null,
      createdAt: now,
      updatedAt: now,
    };
    await db.put('shows', show);
  } else if (fields.venue && !show.venue) {
    show.venue = fields.venue;
    show.updatedAt = now;
    await db.put('shows', show);
  }
  return show;
}

async function saveRecord(formEl) {
  const title = ($('#fTitle', formEl).value || '').trim();
  const date = ($('#fDate', formEl).value || '').trim();
  if (!title) {
    toast('작품명을 입력해 주세요.', '✏️');
    $('#fTitle', formEl).focus();
    return false;
  }
  if (!date) {
    toast('날짜를 골라 주세요.', '📅');
    $('#fDate', formEl).focus();
    return false;
  }
  const priceRaw = ($('#fPrice', formEl).value || '').replace(/[^\d]/g, '');
  const now = new Date().toISOString();
  const existing = state.editingId ? state.records.find((r) => r.id === state.editingId) : null;
  const seatItems = seatItemsFromRows($('#seatRows', formEl));

  /* 112차 — 예전 `status: 'transfer'` 기록을 종류 변경 없이 저장하면 기존 양도·양수 구분을 지킨다.
     관람 예정·실예매로 바꿔 저장하면 양도·양수 구분은 비운다. */
  let transferKind = null;
  let transferShare = false;
  if (state.pickStatus === 'transfer') {
    transferKind = existing ? (existing.transferKind || null) : null;
    transferShare = existing ? !!existing.transferShare : false;
  }

  const record = {
    ...(existing || {}),
    id: existing ? existing.id : newId('rec'),
    status: state.pickStatus,
    transferKind,
    transferShare,
    showTitle: title,
    date,
    time: ($('#fTime', formEl).value || '').trim(),
    venue: ($('#fVenue', formEl).value || '').trim(),
    seat: seatItems.map((it) => it.seat).filter(Boolean).join(' · '),
    seatItems,
    vendor: ($('#fVendor', formEl).value || '').trim(),
    ticketType: ticketTypeStoreValue(seatItems),
    coupon: ($('#fCoupon', formEl).value || '').trim(),
    price: priceRaw ? Number(priceRaw) : 0,
    bookingNo: ($('#fBookingNo', formEl).value || '').trim(),
    booker: ($('#fBooker', formEl).value || '').trim(),
    bookerPhone4: phone4FromInput($('#fBookerPhone4', formEl).value),
    memo: ($('#fMemo', formEl).value || '').trim(),
    receiptImage: state.pending.receipt || null,
    seatImage: state.pending.seat || null,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
  };
  /* 94차 — 좌석이 바뀌어도 기존 좌석별 적립 설정(적립 수·제외·도장판)을 잃지 않게 맞춰 둔다 */
  const remappedEntries = remapStampEntriesForSeats(existing, seatItems);
  if (remappedEntries !== undefined) record.stampEntries = remappedEntries;
  /* v3 · 1차 — 좌석이 바뀌어도 혜택 수령 슬롯을 새 좌석 수·좌석명에 맞춘다 */
  const remappedBenefits = remapBenefitClaimsForSeats(existing, record);
  if (remappedBenefits !== undefined) record.benefitClaims = remappedBenefits;

  try {
    const show = await ensureShowForTitle(title, { venue: record.venue });
    record.showId = show.id;
    delete record.discount; // 예전 `할인` 한 칸 데이터는 ticketType 으로 옮겼다
    await db.put('records', record);
    await loadAll();
    const d = parseISO(record.date);
    if (d) {
      state.view = { y: d.getFullYear(), m: d.getMonth() };
      state.selectedDate = record.date;
    }
    renderAll();
    const wasPlanned = existing && existing.status === 'planned';
    if (wasPlanned && record.status === 'booked') {
      /* 102차 — 일정 수정 폼에서 관람 예정 → 실예매로 바꿔도 같은 도장판 안내를 보여 준다 */
      const notice = stampConvertNotice(record.id);
      toast(notice.text, notice.icon);
    } else {
      toast(
        existing ? '일정을 수정했어요.' : '달력에 일정을 담았어요.',
        existing ? '✏️' : '✅',
      );
    }
    /* 처음 담는 작품에 이벤트 달력이 없으면 지금 만들지 묻는다 (모달이 닫힌 뒤에 띄운다)
       61차 — 이벤트를 직접 만드는 길은 관리자 모드에서만 연다. 사용자 모드에서는 묻지 않는다. */
    if (EVENT_MANUAL_UI && adminMode && !existing) {
      const savedShow = showById(record.showId) || state.shows.find((s) => s.id === record.showId);
      if (savedShow) setTimeout(() => offerEventCalendar(savedShow), 80);
    }
    requestAnimationFrame(() => {
      els.dayTitle.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return true;
  } catch (err) {
    console.error(err);
    toast('저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.', '⚠️');
    return false;
  }
}

/* ── 예매 완료로 전환 ─────────────────────────────────────────────── */
function openConvertSheet(rec) {
  state.pending = { receipt: rec.receiptImage || null, seat: rec.seatImage || null };
  openModal({
    title: '🎫 예매 완료로 전환',
    body: `
      <p class="set-note"><b>${esc(rec.showTitle)}</b> · ${esc(fmtDateLong(rec.date))}${rec.time ? ` ${esc(rec.time)}` : ''}<br>
        예매 정보를 넣으면 달력에서 <b>컬러 포스터</b>로 바뀌고, 도장판 적립 대상이 돼요.</p>
      <form class="form" id="convForm" novalidate>
        <div class="field">
          <label>좌석 · 권종명</label>
          ${seatRowsHTML(seatItemsOf(rec), 'c')}
          <p class="field-hint">2매 이상이면 <b>＋ 좌석 추가</b>로 줄을 늘려 좌석마다 권종을 적을 수 있어요.</p>
        </div>
        <div class="field-row">
          <div class="field">
            <label for="cVendor">예매처</label>
            <input type="text" id="cVendor" placeholder="예: 예스24" value="${esc(rec.vendor || '')}">
          </div>
          <div class="field">
            <label for="cPrice">결제 금액</label>
            <div class="money-wrap">
              <input type="text" id="cPrice" inputmode="numeric" placeholder="0" value="${rec.price ? Number(rec.price).toLocaleString('ko-KR') : ''}">
              <span class="won">원</span>
            </div>
          </div>
        </div>
        <div class="field">
          <label for="cCoupon">할인쿠폰</label>
          <input type="text" id="cCoupon" placeholder="예: [네이버] 2,500원 할인" value="${esc(rec.coupon || '')}">
        </div>
        <div class="field">
          <label for="cBookingNo">예매번호</label>
          <input type="text" id="cBookingNo" placeholder="예매처에서 받은 번호" value="${esc(rec.bookingNo || '')}">
        </div>
        <div class="field-row">
          <div class="field">
            <label for="cBooker">예매자</label>
            <input type="text" id="cBooker" placeholder="예매한 사람 이름" value="${esc(rec.booker || '')}">
          </div>
          <div class="field">
            <label for="cBookerPhone4">연락처 4자리</label>
            <input type="text" id="cBookerPhone4" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="뒤 4자리" value="${esc(rec.bookerPhone4 || '')}">
          </div>
        </div>
        <div class="field">
          <label>내역서 · 좌석표 이미지</label>
          <div class="attach-grid" id="attachGrid"></div>
          <div class="ocr-scan" id="ocrScan" hidden></div>
          <input type="file" id="fileReceipt" accept="image/*">
          <input type="file" id="fileSeat" accept="image/*">
        </div>
      </form>`,
    foot: `
      <button type="button" class="btn ghost" data-act="cancel">취소</button>
      <button type="button" class="btn primary" data-act="save">전환</button>`,
    onMount: ({ bodyEl, footEl }) => {
      const attachGrid = $('#attachGrid', bodyEl);
      renderAttachTiles(attachGrid);
      const detachSeatRows = bindSeatRows(bodyEl, 'c');

      const priceEl = $('#cPrice', bodyEl);
      priceEl.addEventListener('input', () => {
        const digits = priceEl.value.replace(/[^\d]/g, '');
        priceEl.value = digits ? Number(digits).toLocaleString('ko-KR') : '';
      });
      bindTicketTypeFallback('#cTicketType', bodyEl);
      bindPhone4Input('#cBookerPhone4', bodyEl);

      $('#fileReceipt', bodyEl).addEventListener('change', async (ev) => {
        const blob = await readFileAsBlob(ev.currentTarget, RECEIPT_IMAGE_OPTS);
        if (!blob) return;
        state.pending.receipt = blob;
        renderAttachTiles(attachGrid);
        await maybeShowOcrTutorial();
        const key = state.settings['ocr.key'] || '';
        if (key) await runReceiptOcr(blob, bodyEl);
        else state.ocrPending = { blob, formEl: bodyEl };
      });
      $('#fileSeat', bodyEl).addEventListener('change', async (ev) => {
        const blob = await readFileAsBlob(ev.currentTarget, { maxW: 1400, quality: 0.85, maxBytes: 950000 });
        if (!blob) return;
        state.pending.seat = blob;
        renderAttachTiles(attachGrid);
      });

      modalCleanup = () => {
        detachSeatRows();
        if (state.photos.receipt) URL.revokeObjectURL(state.photos.receipt);
        if (state.photos.seat) URL.revokeObjectURL(state.photos.seat);
        state.photos = { receipt: null, seat: null };
        state.ocrPending = null;
      };

      footEl.querySelector('[data-act="cancel"]').addEventListener('click', closeModal);
      footEl.querySelector('[data-act="save"]').addEventListener('click', async (ev) => {
        const btn = ev.currentTarget;
        btn.disabled = true;
        try {
          const priceRaw = ($('#cPrice', bodyEl).value || '').replace(/[^\d]/g, '');
          const seatItems = seatItemsFromRows($('#convSeatRows', bodyEl));
          const next = {
            ...rec,
            status: 'booked',
            transferKind: null,
            seat: seatItems.map((it) => it.seat).filter(Boolean).join(' · '),
            seatItems,
            vendor: ($('#cVendor', bodyEl).value || '').trim(),
            ticketType: ticketTypeStoreValue(seatItems),
            coupon: ($('#cCoupon', bodyEl).value || '').trim(),
            price: priceRaw ? Number(priceRaw) : 0,
            bookingNo: ($('#cBookingNo', bodyEl).value || '').trim(),
            booker: ($('#cBooker', bodyEl).value || '').trim(),
            bookerPhone4: phone4FromInput($('#cBookerPhone4', bodyEl).value),
            receiptImage: state.pending.receipt || null,
            seatImage: state.pending.seat || null,
            updatedAt: new Date().toISOString(),
          };
          delete next.discount; // 예전 `할인` 한 칸 데이터는 ticketType 으로 옮겼다
          await db.put('records', next);
          await loadAll();
          renderAll();
          closeModal();
          const notice = stampConvertNotice(next.id);
          toast(notice.text, notice.icon);
          openDetail(next.id);
        } catch (err) {
          console.error(err);
          toast('전환하지 못했어요. 잠시 뒤 다시 시도해 주세요.', '⚠️');
        } finally {
          btn.disabled = false;
        }
      });
    },
  });
}

/* ── 관극 카드 (상세) ─────────────────────────────────────────────── */
/* v3 · 11차 — 후기 6종(시야·좌석·음향 / 배우·연기·연출) · 2묶음 메모 · 시야 후기 공유 */
function reviewStarOf(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  const r = Math.round(n);
  return r >= 1 && r <= 5 ? r : 0;
}

/* rec 또는 review 객체 하나를 받아 새 필드 모양으로 정리한다.
   옛 기록은 `sight`→starSight, `sound`→starSound, `acting`→starActing, `memo`→generalMemo 로 매핑. */
function reviewNormalize(recOrRv) {
  const rv = (recOrRv && recOrRv.review && typeof recOrRv.review === 'object')
    ? recOrRv.review
    : (recOrRv && typeof recOrRv === 'object' ? recOrRv : {});
  const pick = (a, b) => (a === undefined || a === null ? b : a);
  const text = (v) => String(v == null ? '' : v).slice(0, REVIEW_MAX);
  return {
    starSight: reviewStarOf(pick(rv.starSight, rv.sight)),
    starSeat: reviewStarOf(rv.starSeat),
    starSound: reviewStarOf(pick(rv.starSound, rv.sound)),
    starActor: reviewStarOf(rv.starActor),
    starActing: reviewStarOf(pick(rv.starActing, rv.acting)),
    starDirection: reviewStarOf(rv.starDirection),
    sightMemo: text(rv.sightMemo),
    generalMemo: text(pick(rv.generalMemo, pick(rv.memo, rv.reviewMemo))),
  };
}

function reviewHasContent(rv) {
  if (!rv) return false;
  const n = reviewNormalize(rv);
  return !!(n.starSight || n.starSeat || n.starSound || n.starActor || n.starActing || n.starDirection
    || n.sightMemo.trim() || n.generalMemo.trim());
}

function reviewAvgOf(values) {
  const list = (Array.isArray(values) ? values : []).map(reviewStarOf).filter((v) => v > 0);
  if (!list.length) return 0;
  return Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 10) / 10;
}

/* 접힘 한 줄 요약 — 예: `🔭 시야 ★4.7 · 🎭 일반 ★4.7` */
function reviewSummaryText(rec) {
  if (!reviewHasContent(rec && rec.review)) return '후기 미작성';
  const n = reviewNormalize(rec);
  const sAvg = reviewAvgOf([n.starSight, n.starSeat, n.starSound]);
  const gAvg = reviewAvgOf([n.starActor, n.starActing, n.starDirection]);
  const sTxt = sAvg ? `★${sAvg.toFixed(1)}` : '★—';
  const gTxt = gAvg ? `★${gAvg.toFixed(1)}` : '★—';
  return `🔭 시야 ${sTxt} · 🎭 일반 ${gTxt}`;
}

function reviewDraftFromRec(rec) {
  const n = reviewNormalize(rec);
  /* v3 · 39차 — 시야 사진 초안. 로컬(sightPhotos)이 있으면 그대로 쓰고,
     공유 후기(sightReviewId)인데 로컬이 비어 있으면 패널을 펼칠 때 서버에서 불러온다. */
  const hasLocal = Array.isArray(rec && rec.sightPhotos);
  const localPhotos = hasLocal ? sightPhotoListClean(rec.sightPhotos) : [];
  const hasShared = !!(rec && rec.sightReviewId);
  return {
    recId: rec && rec.id ? rec.id : null,
    mode: 'edit',
    share: !(rec && rec.sightShare === false),
    stars: {
      sight: n.starSight, seat: n.starSeat, sound: n.starSound,
      actor: n.starActor, acting: n.starActing, direction: n.starDirection,
    },
    photos: localPhotos,
    photosOrig: localPhotos.slice(),
    photosFetched: hasLocal || !hasShared,
    photosFetching: false,
    photosTouched: false,
    photosNeedsSync: !!rec.sightPhotoSyncPending,
  };
}

/* 접힘 요약 줄의 `📷 N` 배지·편집 영역의 사진 개수 — 초안이 아직 서버 사진을 안 불러왔으면 기록의 사진 수를 쓴다 */
function reviewPhotoCountOf(rec) {
  const d = state.review;
  if (d && rec && d.recId === rec.id) {
    if (d.photosTouched || d.photosFetched) return sightPhotoListClean(d.photos).length;
  }
  if (Array.isArray(rec && rec.sightPhotos)) return sightPhotoListClean(rec.sightPhotos).length;
  return Math.max(0, Math.min(SIGHT_PHOTO_MAX, Number(rec && rec.sightPhotoCount) || 0));
}

/* 관극 카드 후기 패널의 사진 에디터가 지금 보여 줄 사진 목록 */
function detailReviewDraftPhotos(rec) {
  const d = state.review;
  if (d && rec && d.recId === rec.id) return sightPhotoListClean(d.photos);
  return sightPhotoListClean(rec && rec.sightPhotos);
}

function reviewStarRowHTML(ax, val) {
  const v = reviewStarOf(val);
  const items = [1, 2, 3, 4, 5].map((n) => `<button type="button" class="rv-star${n <= v ? ' on' : ''}" data-rv-star="${ax.key}:${n}" aria-label="${ax.label} ${n}점" aria-pressed="${n <= v ? 'true' : 'false'}">★</button>`).join('');
  return `<div class="rv-row" data-rv-row="${ax.key}"><span class="rv-label">${ax.label}</span><span class="rv-stars">${items}</span></div>`;
}

function detailReviewArrowText(rec, open) {
  if (open) return '[접기 ▴]';
  return reviewHasContent(rec && rec.review) ? '[펼쳐 보기 ▾]' : '[작성하기 ▾]';
}

/* 관극 카드의 후기 섹션 — 기본 접힘 한 줄 요약 + 펼치면 6종 별점·2묶음 메모 */
function detailReviewSectionHTML(rec) {
  const n = reviewNormalize(rec);
  const open = !!(rec && detailReviewOpenId && detailReviewOpenId === rec.id);
  const share = !(rec && rec.sightShare === false);
  const shared = !!(rec && rec.sightReviewId);
  const anon = rec && rec.sightAnonName ? String(rec.sightAnonName) : '';
  const sharedHTML = shared
    ? `<span class="rv-share-status" data-rv-shared-name>공유 중${anon ? ` · ${esc(anon)}` : ''}</span>`
    : '';
  const sightLen = n.sightMemo.length;
  const generalLen = n.generalMemo.length;
  const photoCount = reviewPhotoCountOf(rec);
  const draftPhotos = detailReviewDraftPhotos(rec);
  return `<div class="card-sec review-sec" id="detailReviewSec">
        <div class="card-sec-head">
          <span class="card-sec-title">📖 후기</span>
        </div>
        <button type="button" class="rv-summary${open ? ' open' : ''}" data-rv-toggle aria-expanded="${open ? 'true' : 'false'}">
          <span class="rv-sum-text">${esc(reviewSummaryText(rec))}</span>
          ${photoCount > 0 ? `<span class="rv-sum-photo" data-rv-sum-photo>📷 ${photoCount}</span>` : ''}
          <span class="rv-sum-arrow">${esc(detailReviewArrowText(rec, open))}</span>
        </button>
        <div class="rv-panel" data-rv-panel ${open ? '' : 'hidden'}>
          <label class="rv-share-row">
            <input type="checkbox" data-rv-share ${share ? 'checked' : ''}>
            <span class="rv-share-text">
              <span class="rv-share-label">🔭 시야 후기 공유</span>
              <span class="rv-share-sub">시야·좌석·음향 별점과 시야 메모를 익명 게시판에 올려요</span>
            </span>
          </label>
          <div class="rv-group" data-rv-group="sight">
            <div class="rv-group-head">
              <span class="rv-group-title">🔭 시야 후기</span>
              ${sharedHTML}
            </div>
            <div class="rv-rows">${REVIEW_SIGHT_AXES.map((ax) => reviewStarRowHTML(ax, n[ax.field])).join('')}</div>
            <div class="field rv-memo-field">
              <label for="rvSightMemo">시야 메모</label>
              <textarea id="rvSightMemo" data-rv-memo="sightMemo" maxlength="${REVIEW_MAX}" placeholder="무대가 잘 보이는지, 시야 각도, 좌석 편안함…">${esc(n.sightMemo)}</textarea>
              <div class="rv-count" data-rv-count="sightMemo">${sightLen.toLocaleString('ko-KR')} / ${REVIEW_MAX.toLocaleString('ko-KR')}자</div>
            </div>
            ${sightPhotoEditorHTML(draftPhotos)}
          </div>
          <div class="rv-group" data-rv-group="general">
            <div class="rv-group-head">
              <span class="rv-group-title">🎭 일반 후기</span>
            </div>
            <div class="rv-rows">${REVIEW_GENERAL_AXES.map((ax) => reviewStarRowHTML(ax, n[ax.field])).join('')}</div>
            <div class="field rv-memo-field">
              <label for="rvGeneralMemo">일반 메모</label>
              <textarea id="rvGeneralMemo" data-rv-memo="generalMemo" maxlength="${REVIEW_MAX}" placeholder="배우·연기·연출, 인상 깊었던 장면…">${esc(n.generalMemo)}</textarea>
              <div class="rv-count" data-rv-count="generalMemo">${generalLen.toLocaleString('ko-KR')} / ${REVIEW_MAX.toLocaleString('ko-KR')}자</div>
            </div>
          </div>
          <p class="ocr-status err" data-rv-hint hidden></p>
          <!-- v3 · 17차 — 접기·저장은 모달 하단 고정 바가 대신한다. data-rv-save 로직은 그대로 둔다 -->
          <div class="rv-actions" hidden>
            <button type="button" class="btn ghost sm" data-rv-cancel>접기</button>
            <button type="button" class="btn primary sm" data-rv-save>저장</button>
          </div>
        </div>
      </div>`;
}

/* ── 시야 후기 공유(중계 워커 `yeonmyu-notice` · /sight/reviews) ──────── */
function sightServerUrl() {
  return String((typeof workerUrlNow === 'function' && workerUrlNow()) || SIGHT_DEFAULT_SERVER).replace(/\/+$/, '');
}

async function sightFetch(path, { method = 'GET', payload = null, editKey = '', timeout = SIGHT_TIMEOUT } = {}) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeout) : null;
  const headers = {};
  if (method !== 'GET') headers['content-type'] = 'application/json';
  if (editKey) headers['X-Edit-Key'] = editKey;
  try {
    const res = await fetch(`${sightServerUrl()}${path}`, {
      method,
      headers,
      body: method === 'GET' ? undefined : JSON.stringify(payload || {}),
      cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined,
    });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data: data || {} };
  } catch (err) {
    if (err && err.name === 'AbortError') throw new Error('시야 후기 서버 응답이 너무 늦어요.');
    throw new Error('시야 후기 서버에 닿지 못했어요.');
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function sightNewEditKey() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch (_) { /* noop */ }
  const rand = () => Math.random().toString(36).slice(2);
  return `ymv3-${Date.now().toString(36)}-${rand()}${rand()}`.slice(0, 64);
}

/* ── v3 · 39차 — 시야 후기 사진(최대 3장) 유틸 ───────────────────────────
   서버 규격: `["data:image/webp;base64,…"]` 문자열 data URL 배열(0~3장 · 장당 150KB · 합계 400KB,
   webp/jpeg/png). 브라우저에서 긴 변 960px 이하로 줄이고 WebP(품질 0.8→0.65→0.5→…)로 압축해 올린다. */
function sightDataUrlMime(dataUrl) {
  const m = /^data:(image\/(?:webp|jpeg|png));base64,[A-Za-z0-9+/]+={0,2}$/.exec(String(dataUrl || ''));
  return m ? m[1].toLowerCase() : '';
}

function sightDataUrlBytes(dataUrl) {
  const s = String(dataUrl || '');
  const i = s.indexOf(',');
  if (i < 0) return 0;
  const b64 = s.slice(i + 1).replace(/\s+/g, '');
  let pad = 0;
  if (b64.endsWith('==')) pad = 2;
  else if (b64.endsWith('=')) pad = 1;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - pad);
}

/* 저장·표시용으로 배열을 정리 — data URL 문자열(또는 {dataUrl})만, 최대 3장 */
function sightPhotoListClean(list) {
  const out = [];
  const arr = Array.isArray(list) ? list : [];
  for (const p of arr) {
    const url = typeof p === 'string' ? p : (p && p.dataUrl ? String(p.dataUrl) : '');
    if (!sightDataUrlMime(url)) continue;
    out.push(url);
    if (out.length >= SIGHT_PHOTO_MAX) break;
  }
  return out;
}

function sightPhotosSame(a, b) {
  const x = sightPhotoListClean(a);
  const y = sightPhotoListClean(b);
  if (x.length !== y.length) return false;
  for (let i = 0; i < x.length; i += 1) if (x[i] !== y[i]) return false;
  return true;
}

function sightDetectWebp() {
  if (sightWebpSupport !== null) return Promise.resolve(sightWebpSupport);
  return new Promise((resolve) => {
    try {
      const c = document.createElement('canvas');
      c.width = 1; c.height = 1;
      c.toBlob((b) => {
        sightWebpSupport = !!(b && b.type === 'image/webp');
        resolve(sightWebpSupport);
      }, 'image/webp', 0.8);
    } catch (_) {
      sightWebpSupport = false;
      resolve(false);
    }
  });
}

function sightCanvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    try { canvas.toBlob((b) => resolve(b || null), type, quality); } catch (_) { resolve(null); }
  });
}

function sightBlobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    try {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.onerror = () => reject(new Error('read'));
      fr.readAsDataURL(blob);
    } catch (err) { reject(err); }
  });
}

function sightDecodeImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      try { URL.revokeObjectURL(url); } catch (_) { /* noop */ }
      const err = new Error('decode');
      err.code = 'decode';
      reject(err);
    };
    img.src = url;
  });
}

/* 이미지 파일 하나를 긴 변 960px 이하 · budgetBytes 이하로 압축해 data URL 로 돌려준다.
   품질 0.8 → 0.65 → 0.5 → 0.35 → 0.25 순으로 내려가고, 그래도 크면 해상도를 0.8배씩 줄여 다시 시도.
   WebP 인코딩을 지원하지 않는 브라우저는 JPEG 로 폴백한다. */
async function sightCompressImageFile(file, budgetBytes) {
  const { img, url } = await sightDecodeImageFile(file);
  try {
    const nw = Number(img.naturalWidth) || 0;
    const nh = Number(img.naturalHeight) || 0;
    if (!nw || !nh) { const err = new Error('decode'); err.code = 'decode'; throw err; }
    const webpOk = await sightDetectWebp();
    const types = webpOk ? ['image/webp', 'image/jpeg'] : ['image/jpeg'];
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    const limit = Math.min(SIGHT_PHOTO_MAX_BYTES, Number(budgetBytes) || SIGHT_PHOTO_MAX_BYTES);
    let scale = Math.min(1, SIGHT_PHOTO_MAX_EDGE / Math.max(nw, nh));
    for (let round = 0; round < 5; round += 1) {
      const w = Math.max(1, Math.round(nw * scale));
      const h = Math.max(1, Math.round(nh * scale));
      canvas.width = w;
      canvas.height = h;
      for (const mime of types) {
        for (const q of [0.8, 0.65, 0.5, 0.35, 0.25]) {
          ctx.clearRect(0, 0, w, h);
          if (mime === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); }
          try { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; } catch (_) { /* noop */ }
          ctx.drawImage(img, 0, 0, w, h);
          const blob = await sightCanvasToBlob(canvas, mime, q);
          if (!blob) continue;
          const outType = String(blob.type || '').toLowerCase();
          if (mime === 'image/webp' && outType !== 'image/webp') break;   // WebP 미지원 → JPEG 로
          if (outType !== 'image/webp' && outType !== 'image/jpeg') continue;
          if (blob.size > limit) continue;
          const dataUrl = await sightBlobToDataUrl(blob);
          if (sightDataUrlMime(dataUrl) && sightDataUrlBytes(dataUrl) <= SIGHT_PHOTO_MAX_BYTES) return dataUrl;
        }
      }
      scale *= 0.8;
      if (Math.max(nw, nh) * scale < 240) break;
    }
    return null;
  } finally {
    try { URL.revokeObjectURL(url); } catch (_) { /* noop */ }
  }
}

/* 파일 목록을 순서대로 압축해 기존 사진 뒤에 붙인다. 남은 합계 용량 안에서만 받는다. */
async function sightAddPhotoFiles(fileList, currentPhotos) {
  const files = Array.from(fileList || []);
  let photos = sightPhotoListClean(currentPhotos);
  let total = photos.reduce((n, p) => n + sightDataUrlBytes(p), 0);
  const out = { photos, added: 0, skipped: 0, error: '' };
  if (!files.length) return out;
  const isImageFile = (f) => {
    const t = String((f && f.type) || '').toLowerCase();
    const name = String((f && f.name) || '');
    if (/svg/i.test(t) || /\.svg$/i.test(name)) return false;
    if (/^image\//.test(t)) return true;
    return /\.(jpe?g|png|webp|heic|heif|gif|bmp|avif)$/i.test(name);
  };
  for (const file of files) {
    if (photos.length >= SIGHT_PHOTO_MAX) { out.skipped += 1; continue; }
    if (!isImageFile(file)) { out.error = 'JPG · PNG · WebP 같은 이미지 파일만 올릴 수 있어요.'; continue; }
    const budget = Math.min(SIGHT_PHOTO_MAX_BYTES, SIGHT_PHOTO_TOTAL_MAX_BYTES - total);
    if (budget < SIGHT_PHOTO_MIN_BUDGET) {
      out.error = '사진 용량이 가득 찼어요. 사진을 하나 지우고 다시 시도해 주세요.';
      break;
    }
    try {
      const dataUrl = await sightCompressImageFile(file, budget);
      const bytes = sightDataUrlBytes(dataUrl);
      if (!dataUrl || !sightDataUrlMime(dataUrl) || bytes > SIGHT_PHOTO_MAX_BYTES || total + bytes > SIGHT_PHOTO_TOTAL_MAX_BYTES) {
        out.error = out.error || '사진을 압축하지 못했어요. 다른 사진으로 시도해 주세요.';
        continue;
      }
      photos.push(dataUrl);
      total += bytes;
      out.added += 1;
    } catch (err) {
      if (err && err.code === 'decode') out.error = '이 사진은 읽을 수 없어요. JPG · PNG · WebP 사진을 올려 주세요.';
      else out.error = out.error || '사진을 압축하지 못했어요. 다른 사진으로 시도해 주세요.';
    }
  }
  if (out.skipped > 0) out.error = `사진은 최대 ${SIGHT_PHOTO_MAX}장까지 올릴 수 있어요.`;
  out.photos = photos;
  return out;
}

/* 사진 첨부 UI — 관극 카드 후기 패널과 시야 탭 단독 등록 폼이 같은 부품을 쓴다 */
function sightPhotoEditorHTML(photos) {
  const list = sightPhotoListClean(photos);
  const n = list.length;
  const full = n >= SIGHT_PHOTO_MAX;
  const thumbs = list.map((src, i) => `<div class="sfp-thumb">
        <button type="button" class="sfp-thumb-btn" data-sfp-preview="${i}" aria-label="시야 사진 ${i + 1} 크게 보기"><img src="${esc(src)}" alt="시야 사진 ${i + 1}"></button>
        <button type="button" class="sfp-x" data-sfp-del="${i}" aria-label="시야 사진 ${i + 1} 삭제" title="삭제">✕</button>
      </div>`).join('');
  return `<div class="sfp" data-sfp>
      <div class="sfp-head">
        <span class="sfp-title">📷 시야 사진 <b data-sfp-count>${n}/${SIGHT_PHOTO_MAX}</b></span>
        <span class="sfp-note">긴 변 960px · 장당 150KB 자동 압축</span>
      </div>
      ${n ? `<div class="sfp-strip" data-sfp-strip>${thumbs}</div>` : ''}
      <button type="button" class="btn soft sm sfp-add" data-sfp-add ${full ? 'disabled hidden' : ''}>＋ 시야 사진 추가 (${n}/${SIGHT_PHOTO_MAX})</button>
      <input type="file" accept="image/webp,image/jpeg,image/png,image/*" multiple hidden data-sfp-input>
      <p class="sfp-msg" data-sfp-msg hidden></p>
    </div>`;
}

function sightPhotoEditorReplace(editorEl, photos) {
  if (!editorEl) return null;
  const tmp = document.createElement('div');
  tmp.innerHTML = sightPhotoEditorHTML(photos);
  const next = tmp.firstElementChild;
  editorEl.replaceWith(next);
  return next;
}

function sightPhotoMsg(editorEl, text, isErr = true) {
  const el = editorEl && editorEl.querySelector('[data-sfp-msg]');
  if (!el) return;
  el.textContent = text || '';
  el.hidden = !text;
  el.classList.toggle('err', !!text && !!isErr);
  el.classList.toggle('ok', !!text && !isErr);
}

/* 사진 확대 보기 — 좌우 넘기기 가능한 라이트박스 갤러리 */
function openSightPhotoGallery(photos, index = 0, label = '시야 사진') {
  const urls = sightPhotoListClean(photos);
  if (!urls.length) return;
  const i = Math.max(0, Math.min(urls.length - 1, Number(index) || 0));
  openLightbox(urls[i], { gallery: urls, index: i, galleryLabel: label });
}

/* ── 시야 후기 사진 서버 캐시(GET /sight/reviews/:id/photos) ─────────── */
function sightPhotoCacheGet(reviewId) {
  const id = String(reviewId || '');
  const hit = sightPhotoCache.get(id);
  if (!hit) return null;
  if (Date.now() - Number(hit.ts || 0) > SIGHT_PHOTO_CACHE_TTL) { sightPhotoCache.delete(id); return null; }
  return hit.photos;
}

function sightPhotoCacheSet(reviewId, list) {
  const id = String(reviewId || '');
  if (!id) return [];
  const photos = (Array.isArray(list) ? list : []).map((p, i) => {
    const dataUrl = typeof p === 'string' ? p : String((p && p.dataUrl) || '');
    return {
      id: (p && typeof p === 'object' && Number(p.id)) || 0,
      idx: (p && typeof p === 'object' && Number.isFinite(Number(p.idx))) ? Number(p.idx) : i,
      mime: (p && typeof p === 'object' && p.mime) || sightDataUrlMime(dataUrl),
      dataUrl,
      byteSize: (p && typeof p === 'object' && Number(p.byteSize)) || sightDataUrlBytes(dataUrl),
    };
  }).filter((p) => sightDataUrlMime(p.dataUrl)).slice(0, SIGHT_PHOTO_MAX);
  sightPhotoCache.set(id, { ts: Date.now(), photos });
  return photos;
}

async function sightFetchPhotos(reviewId, { force = false } = {}) {
  const id = String(reviewId || '');
  if (!id) return [];
  if (!force) {
    const hit = sightPhotoCacheGet(id);
    if (hit) return hit;
  }
  let res;
  try {
    res = await sightFetch(`/sight/reviews/${encodeURIComponent(id)}/photos`);
  } catch (err) {
    throw new Error((err && err.message) || '사진을 불러오지 못했어요.');
  }
  if (!res.ok) {
    if (res.status === 404) return sightPhotoCacheSet(id, []);
    throw new Error((res.data && res.data.error) || `사진을 불러오지 못했어요 (HTTP ${res.status})`);
  }
  return sightPhotoCacheSet(id, Array.isArray(res.data.photos) ? res.data.photos : []);
}

/* 좌석 정보(내 좌석 기준 첫 자리) → seatLabel(표시) · seatKey(정규화 키) */
function sightSeatInfoOf(rec) {
  if (!rec) return { seatLabel: '', seatKey: '' };
  let seat = '';
  let own = [];
  try { own = ownSeatItemsOf(rec); } catch (_) { own = []; }
  for (const it of own) {
    const s = String((it && it.seat) || '').trim();
    if (s) { seat = s; break; }
  }
  if (!seat) {
    const raw = String(rec.seat || '').trim();
    if (raw) seat = raw.split(/[·、,]/)[0].trim();
  }
  seat = seat.replace(/\s+/g, ' ').trim().slice(0, 120);
  return { seatLabel: seat, seatKey: db.normSeatKey(seat).slice(0, 160) };
}

/* 관극 표식 watchedBadge — `YYMMDD` + `D`/`N`/`MD`.
   같은 날 2회차 이상이면 188차 stampSessionDnLabel 규칙을 그대로 쓰고,
   하루 1회차면 시각 기준(17시 전 D · 22시 이후 MD · 그 밖 N), 시각을 모르면 null. */
function sightWatchedBadgeOf(rec) {
  const d = parseISO(rec && rec.date);
  if (!d) return null;
  const yymmdd = `${String(d.getFullYear()).slice(-2)}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
  let slot = '';
  try { slot = stampSessionDnLabel(rec) || ''; } catch (_) { slot = ''; }
  if (!slot) {
    const t = normTime(rec && rec.time);
    if (!t) return null;
    if (t >= STAMP_DN_LATE) slot = 'MD';
    else slot = Number(t.slice(0, 2)) < SESSION_MATINEE_BEFORE_HOUR ? 'D' : 'N';
  }
  return `${yymmdd}${slot}`;
}

function sightReviewPayload(rec, rv, seatInfo, photos = null) {
  const show = (typeof showFor === 'function' && showFor(rec)) || {};
  const showId = String(recordShowId(rec) || rec.showId || '').trim().slice(0, 80);
  const showTitle = String(rec.showTitle || show.title || '').trim().slice(0, 120);
  const payload = {
    showId,
    showTitle,
    venueId: String(show.venueId || '').trim().slice(0, 80),
    seatKey: seatInfo.seatKey,
    seatLabel: seatInfo.seatLabel,
    starSight: rv.starSight,
    starSeat: rv.starSeat,
    starSound: rv.starSound,
    memo: String(rv.sightMemo || '').slice(0, REVIEW_MAX),
    watchedBadge: sightWatchedBadgeOf(rec),
  };
  /* v3 · 39차 — photos 는 data URL 문자열 배열(0~3장). null 이면 아예 생략(PUT 에서 기존 사진 유지) */
  if (photos !== null) payload.photos = sightPhotoListClean(photos);
  return payload;
}

/* 공유 등록(POST) 또는 수정(PUT). 성공하면 rec 에 저장할 sync 필드를 돌려준다.
   v3 · 39차 — photosTouched 가 true 일 때만 PUT 에 photos 를 실어 교체한다(`[]` 면 서버 사진 전체 삭제).
   변경이 없으면 photos 를 생략해 서버의 기존 사진을 그대로 둔다. */
async function sightShareSave(rec, rv, seatInfo, { photos = null, photosTouched = false } = {}) {
  const payload = sightReviewPayload(rec, rv, seatInfo);
  const photoList = sightPhotoListClean(photos == null ? (rec.sightPhotos || []) : photos);
  if (!payload.showId || !payload.showTitle) {
    return { ok: false, reason: 'no-show', error: '공연 정보가 연결된 기록만 시야 후기를 공유할 수 있어요.' };
  }
  const now = new Date().toISOString();
  let editKey = String(rec.sightEditKey || '').trim();
  if (editKey.length < 8 || editKey.length > 256) editKey = sightNewEditKey();
  if (rec.sightReviewId) {
    const putPayload = photosTouched ? { ...payload, photos: photoList } : payload;
    const res = await sightFetch(`/sight/reviews/${encodeURIComponent(rec.sightReviewId)}`, { method: 'PUT', payload: putPayload, editKey });
    if (res.ok && res.data && res.data.ok) {
      sightCacheInvalidate(payload.showId);
      const serverCount = Number(res.data.photoCount);
      if (photosTouched) {
        sightPhotoCacheSet(rec.sightReviewId, photoList);
        sightBoardPhotoState.delete(String(rec.sightReviewId));
      }
      return {
        ok: true, kind: 'updated',
        fields: {
          sightEditKey: editKey,
          sightAnonName: res.data.anonName || rec.sightAnonName || '',
          sightSeq: Number(res.data.seq) || rec.sightSeq || 0,
          sightSyncedAt: now,
          sightPhotoCount: Number.isFinite(serverCount) ? serverCount : photoList.length,
        },
      };
    }
    if (res.status !== 404) {
      return { ok: false, kind: 'updated', status: res.status, error: (res.data && res.data.error) || `HTTP ${res.status}` };
    }
    /* 404 — 서버에서 이미 지워졌다. 새 후기로 다시 등록한다. */
  }
  const created = await sightFetch('/sight/reviews', { method: 'POST', payload: { ...payload, photos: photoList, editKey }, editKey });
  if (created.ok && created.data && created.data.ok) {
    sightCacheInvalidate(payload.showId);
    sightPhotoCacheSet(created.data.id, photoList);
    sightBoardPhotoState.delete(String(created.data.id));
    const createdCount = Number(created.data.photoCount);
    return {
      ok: true, kind: 'created',
      fields: {
        sightReviewId: created.data.id,
        sightAnonName: created.data.anonName || '',
        sightSeq: Number(created.data.seq) || 0,
        sightEditKey: editKey,
        sightSyncedAt: now,
        sightPhotoCount: Number.isFinite(createdCount) ? createdCount : photoList.length,
      },
    };
  }
  return { ok: false, kind: 'created', status: created.status, error: (created.data && created.data.error) || `HTTP ${created.status}` };
}

async function sightShareDelete(rec) {
  const id = String((rec && rec.sightReviewId) || '').trim();
  if (!id) return { ok: true, kind: 'none' };
  const editKey = String(rec.sightEditKey || '').trim();
  if (!editKey) return { ok: false, status: 403, error: '수정 키가 없어요.' };
  const res = await sightFetch(`/sight/reviews/${encodeURIComponent(id)}`, { method: 'DELETE', editKey, payload: { editKey } });
  if (res.ok || res.status === 404) {
    sightCacheInvalidate(recordShowId(rec) || rec.showId);
    return { ok: true };
  }
  return { ok: false, status: res.status, error: (res.data && res.data.error) || `HTTP ${res.status}` };
}

function refreshDetailReviewSection(bodyEl, rec, { keepOpen = false } = {}) {
  const sec = bodyEl && bodyEl.querySelector('#detailReviewSec');
  if (!sec || !rec) return;
  if (keepOpen) detailReviewOpenId = rec.id;
  if (!state.review || state.review.recId !== rec.id) state.review = reviewDraftFromRec(rec);
  sec.outerHTML = detailReviewSectionHTML(rec);
}

/* 관극 카드의 후기 저장 — 기기에 먼저 저장하고, 조건이 맞으면 시야 후기를 공유/수정/해제한다. */
async function saveInlineReview(recId, bodyEl) {
  const rec = state.records.find((r) => r.id === recId);
  if (!rec) return;
  const draft = (state.review && state.review.recId === recId) ? state.review : reviewDraftFromRec(rec);
  const stars = draft.stars || {};
  const memoEl = (k) => (bodyEl ? bodyEl.querySelector(`[data-rv-memo="${k}"]`) : null);
  const sightMemo = String((memoEl('sightMemo') || {}).value || '').slice(0, REVIEW_MAX);
  const generalMemo = String((memoEl('generalMemo') || {}).value || '').slice(0, REVIEW_MAX);
  const share = draft.share !== false;
  const sSight = reviewStarOf(stars.sight);
  const sSeat = reviewStarOf(stars.seat);
  const sSound = reviewStarOf(stars.sound);
  const sActor = reviewStarOf(stars.actor);
  const sActing = reviewStarOf(stars.acting);
  const sDirection = reviewStarOf(stars.direction);
  const now = new Date().toISOString();
  const photos = sightPhotoListClean(draft.photos);
  /* 사진이 바뀌었거나 지난번에 서버 반영이 실패했을 때만 PUT 에 photos 를 싣는다 */
  const sendPhotos = (!!draft.photosTouched && !sightPhotosSame(photos, draft.photosOrig)) || !!draft.photosNeedsSync;
  const review = {
    starSight: sSight, starSeat: sSeat, starSound: sSound,
    starActor: sActor, starActing: sActing, starDirection: sDirection,
    sightMemo, generalMemo,
    /* 예전 필드 이름도 함께 저장 — 과거 버전·백업·병합 100% 호환 */
    acting: sActing, sight: sSight, sound: sSound, memo: generalMemo,
    updatedAt: now,
  };
  let nextRec = { ...rec, review, sightShare: share, sightPhotos: photos, updatedAt: now };
  await db.put('records', nextRec);
  await loadAll();

  let message = '후기를 저장했어요.';
  let icon = '📖';
  try {
    if (share) {
      const seatInfo = sightSeatInfoOf(rec);
      const sightFilled = sSight >= 1 && sSeat >= 1 && sSound >= 1;
      const hasShow = !!(recordShowId(rec) || rec.showId) && !!String(rec.showTitle || '').trim();
      const hadId = !!nextRec.sightReviewId;
      if (!hasShow) {
        message = '공연 정보가 연결된 기록만 시야 후기를 공유할 수 있어요. 후기는 기기에 저장했어요.';
        icon = '⚠️';
      } else if (!seatInfo.seatLabel) {
        message = '좌석 정보를 입력해야 시야 후기를 공유할 수 있어요. 후기는 기기에 저장했어요.';
        icon = '💺';
      } else if (!sightFilled) {
        message = `${hadId ? '시야 후기 공유를 갱신하려면' : '시야 후기를 공유하려면'} 시야·좌석·음향 별점을 모두 채워 주세요. 후기는 기기에 저장했어요.`;
        icon = '🔭';
      } else {
        /* 수정 키는 네트워크 실패를 겪어도 다시 쓸 수 있게 보내기 전에 기기에 먼저 저장한다 */
        if (!String(nextRec.sightEditKey || '').trim()) {
          nextRec.sightEditKey = sightNewEditKey();
          await db.put('records', nextRec);
        }
        const saved = await sightShareSave(nextRec, reviewNormalize(review), seatInfo, { photos, photosTouched: sendPhotos });
        if (saved.ok) {
          nextRec = { ...nextRec, ...saved.fields, sightPhotoSyncPending: false };
          await db.put('records', nextRec);
          await loadAll();
          const anon = nextRec.sightAnonName ? ` · ${nextRec.sightAnonName}` : '';
          const photoNote = sendPhotos && photos.length ? ` · 사진 ${photos.length}장` : '';
          message = saved.kind === 'created' ? `시야 후기를 공유했어요${anon}${photoNote}` : `시야 후기 공유를 수정했어요${anon}${photoNote}`;
          icon = '🔭';
        } else {
          if (sendPhotos) {
            nextRec = { ...nextRec, sightPhotoSyncPending: true };
            await db.put('records', nextRec);
          }
          message = `후기는 기기에 저장했어요. 시야 후기 공유${hadId ? ' 수정' : ''}은 잠시 뒤 다시 시도해 주세요.`;
          icon = '⚠️';
        }
      }
    } else if (nextRec.sightReviewId) {
      const del = await sightShareDelete(nextRec);
      if (del.ok) {
        nextRec = { ...nextRec, sightReviewId: '', sightAnonName: '', sightSeq: 0, sightSyncedAt: '', sightPhotoSyncPending: false };
        await db.put('records', nextRec);
        await loadAll();
        message = '후기를 저장하고 시야 후기 공유를 해제했어요.';
        icon = '🔓';
      } else {
        message = '후기는 기기에 저장했어요. 시야 후기 공유 해제는 잠시 뒤 다시 시도해 주세요.';
        icon = '⚠️';
      }
    }
  } catch (err) {
    console.warn('[sight] share sync', err);
    if (share && sendPhotos) {
      nextRec = { ...nextRec, sightPhotoSyncPending: true };
      try { await db.put('records', nextRec); } catch (_) { /* noop */ }
    }
    message = '후기는 기기에 저장했어요. 공유 서버에 닿지 못해 잠시 뒤 다시 시도해 주세요.';
    icon = '⚠️';
  }
  await loadAll();
  const fresh = state.records.find((r) => r.id === recId) || nextRec;
  detailReviewOpenId = recId;
  state.review = reviewDraftFromRec(fresh);
  refreshDetailReviewSection(bodyEl, fresh, { keepOpen: true });
  toast(message, icon);
}

/* 관극 카드의 내역서·좌석표는 상단 버튼(`🧾 예매내역서 보기` / `💺 좌석표 보기`) 하나로만
   다룬다. 사진이 있으면 눌러서 크게 보고, 없으면 그 자리에서 등록한다(중복 타일 없음). */
function readOnlyStars(rv) {
  return REVIEW_AXES.map((ax) => {
    const v = Number(rv[ax.key]) || 0;
    const stars = [1, 2, 3, 4, 5].map((n) => `<span class="rv-star${n <= v ? ' on' : ''}">★</span>`).join('');
    return `<div class="rv-row"><span class="rv-label">${ax.label}</span><span class="rv-stars">${stars}</span></div>`;
  }).join('');
}

function openDetail(id) {
  const rec = state.records.find((r) => r.id === id);
  if (!rec) return;
  /* 157차 — 혜택 섹션의 펼침 상태는 카드를 새로 열 때 초기화 */
  benefitHiddenOpenKey = '';
  benefitAddFormOpenKey = '';
  const st = STATUS[rec.status] || STATUS.planned;
  const show = showFor(rec) || {};
  /* v3 · 11차 — 후기 패널은 카드를 새로 열 때 접힘, 편집 초안은 기록에서 읽는다 */
  detailReviewOpenId = '';
  state.review = reviewDraftFromRec(rec);
  const castNames = Array.isArray(show.cast)
    ? show.cast.map((c) => (typeof c === 'string' ? c : c && c.name)).filter(Boolean)
    : [];

  const rows = [];
  rows.push(['공연명', rec.showTitle || '제목 없음']);
  rows.push(['일시', `${fmtDateLong(rec.date)}${rec.time ? ` ${rec.time}` : ''}`]);
  if (rec.venue) rows.push(['공연장', rec.venue]);
  /* 49차 — 러닝타임도 카드에서 바로 보이게 한다(공용 공연 DB 작품 정보)
     53차 — 표(`러닝타임 100분 (인터미션 없음)`)는 그대로 두고, 위 `[실예매] 20:00` 줄에도
            `100분` 칩을 붙인다. */
  const runtimeFull = showRuntimeText(show);
  if (runtimeFull) rows.push(['러닝타임', runtimeFull]);
  const detailRuntime = runtimeShortOf(show);
  const detailRuntimeChip = detailRuntime
    ? `<span class="rc-runtime" title="러닝타임${runtimeFull && runtimeFull !== detailRuntime ? ` · ${esc(runtimeFull)}` : ''}">${esc(detailRuntime)}</span>`
    : '';
  if (rec.status === 'transfer' && (rec.transferKind || rec.transferShare)) rows.push(['구분', transferLabel(rec)]);
  const seatInfo = seatDisplayOf(rec);
  /* 103차 — 관극 카드에는 같은 예매번호 안의 모든 좌석을 두고, 양도·나눔 좌석 옆에 배지를 붙인다 */
  const seatItemsAll = seatItemsOf(rec).filter((it) => it.seat);
  const anySeatMark = seatItemsAll.some((it) => seatTransferOf(it) || seatPriceOf(it));
  const seatDetailHTML = (it) => `${esc(it.seat)}${seatBadgeHTML(it)}${seatPriceOf(it) ? ` <span class="seat-price">${esc(moneyText(seatPriceOf(it)))}</span>` : ''}`;
  if (seatInfo.pairs) {
    if (seatInfo.pairs.length) {
      const html = seatItemsAll.map((it) => `${seatDetailHTML(it)} · ${esc(it.ticketType || '권종 미기재')}`).join('<br>');
      rows.push(['좌석 · 권종', { html }]);
    }
  } else {
    if (seatInfo.seatText) {
      if (anySeatMark) rows.push(['좌석', { html: seatItemsAll.map(seatDetailHTML).join(' · ') }]);
      else rows.push(['좌석', seatInfo.seatText]);
    }
    if (seatInfo.typeText) rows.push(['권종명', seatInfo.typeText]);
  }
  if (rec.vendor) rows.push(['예매처', rec.vendor]);
  if (rec.coupon) rows.push(['할인쿠폰', rec.coupon]);
  if (rec.bookingNo) rows.push(['예매번호', rec.bookingNo]);
  if (Number(rec.price) > 0) rows.push(['결제 금액', fmtMoney(rec.price)]);
  if (rec.status === 'booked' && seatTransferSummaryOf(rec).hasGiven) {
    const info = expenseInfoOf(rec);
    rows.push(['지출 반영', info.included
      ? `${moneyText(info.amount)}${info.label ? ` (${info.label})` : ''}`
      : '0원 (지출 제외)']);
  }
  const booker4 = String(rec.bookerPhone4 || '').replace(/\D/g, '').slice(-4);
  if (rec.booker && booker4) rows.push(['예매자', `${rec.booker} (${booker4})`]);
  else if (rec.booker) rows.push(['예매자', rec.booker]);
  else if (booker4) rows.push(['연락처 4자리', booker4]);

  /* 대표 이미지 — 공연 포스터(카탈로그 포스터 경로 또는 내가 올린 포스터 Blob).
     포스터가 없으면 상태 아이콘을 그대로 보여 준다. */
  const posterUrl = posterUrlFor(show);
  const receiptUrl = rec.receiptImage ? trackUrl(URL.createObjectURL(rec.receiptImage)) : '';
  const seatUrl = rec.seatImage ? trackUrl(URL.createObjectURL(rec.seatImage)) : '';
  /* v3 · 14차 — 캐보는 여러 장(최대 5장). 예전 1장(castImage)은 castImagesOf 가 하나짜리 목록으로 읽는다 */
  const castBlobs = castImagesOf(rec);
  const castUrls = castBlobs.map((blob) => trackUrl(URL.createObjectURL(blob)));
  const castCount = castUrls.length;
  const castAtMax = castCount >= CAST_IMAGE_MAX;

  const showRefId = show.id || rec.showId || '';
  const boardList = stampBoardsForShow(showRefId, rec.showTitle || '');
  const board = boardList[0] || null;

  /* 49차 — 카드 제목 줄에도 공연 연도 `(26-27)` · 시즌 네모칸을 붙인다(관극 카드 목록과 같은 규칙) */
  const detailYearTag = showYearTagOf(show, rec);
  const detailSeason = showSeasonOf(show);
  const detailMeta = `${detailYearTag ? `<span class="rc-year">${esc(detailYearTag)}</span>` : ''}${
    detailSeason ? `<span class="rc-season" title="시즌 표기">${esc(detailSeason)}</span>` : ''}`;

  /* 77차 — 관극 카드 상단 당일 이벤트 간략 칩. 원문 링크가 있으면 새 탭으로 연다. */
  const detailEvents = eventsForRecordOnDate(rec, show);
  const detailEventsHTML = detailEvents.length
    ? `<div class="detail-events" aria-label="이 날 이벤트">${detailEvents.map((ev) => {
        const evUrl = eventLinkOf(ev);
        const inner = `<span class="dev-ico" aria-hidden="true">🎉</span><span class="dev-title">${esc(ev.title)}</span>${evUrl ? '<span class="dev-arrow" aria-hidden="true">↗</span>' : ''}`;
        return evUrl
          ? `<a class="detail-ev is-link" href="${esc(evUrl)}" target="_blank" rel="noopener noreferrer" title="${esc(ev.title)} · 공식 공지 원문 열기">${inner}</a>`
          : `<span class="detail-ev" title="${esc(ev.title)}">${inner}</span>`;
      }).join('')}</div>`
    : '';

  const castBlock = castCount
    ? `<div class="cast-grid" id="castGrid">${castUrls.map((url, i) => `
         <span class="cast-thumb">
           <button type="button" class="cast-thumb-btn" data-zoom="${url}" data-zoom-label="${esc(rec.showTitle)} 캐스팅 보드 ${i + 1}/${castCount}" aria-label="캐스팅 보드 ${i + 1}번째 사진 크게 보기">
             <img src="${url}" alt="${esc(rec.showTitle)} 캐스팅 보드 ${i + 1}">
           </button>
           <button type="button" class="cast-del" data-cast-del="${i}" aria-label="캐스팅 보드 ${i + 1}번째 사진 삭제" title="이 사진 삭제">×</button>
         </span>`).join('')}</div>`
    : `<label class="cast-empty" for="castFile">
         <span class="ce-ico" aria-hidden="true">🖼️</span>
         <span>캐보(캐스팅 보드) 등록</span>
         <span class="ce-sub">공연장 캐스팅 보드 사진을 올려 두면 여기에 보여요 · 최대 ${CAST_IMAGE_MAX}장</span>
       </label>`;

  openModal({
    title: '관극 카드',
    wide: true,
    body: `
      <div class="detail-hero">
        ${posterUrl
          ? `<img class="detail-poster${rec.status === 'planned' ? ' is-planned' : ''}" src="${posterUrl}" alt="${esc(rec.showTitle)} 포스터">`
          : `<span class="detail-poster" aria-hidden="true">${st.emoji}</span>`}
        <div class="detail-head">
          <div class="rc-top"><span class="badge ${st.cls}">${st.label}</span>${rec.time ? `<span class="rc-time">${esc(rec.time)}</span>` : ''}${detailRuntimeChip}</div>
          <div class="detail-title-row">
            <div class="detail-title"><span class="detail-title-name">${esc(rec.showTitle)}</span>${detailMeta}</div>
            ${show.id ? favStarButtonHTML(show.id, 'df-fav') : ''}
          </div>
          <div class="detail-meta">${esc(fmtDateLong(rec.date))}${rec.venue ? ` · ${esc(rec.venue)}` : ''}</div>
          ${detailEventsHTML}
        </div>
      </div>

      ${rec.status === 'planned'
        ? `<button type="button" class="btn primary block" data-act="convert">🎫 예매 완료로 전환</button>`
        : ''}

      <div class="detail-rows">
        ${rows.map(([k, v]) => `<div class="detail-row"><span class="k">${esc(k)}</span><span class="v">${v && typeof v === 'object' && v.html != null ? v.html : esc(v)}</span></div>`).join('')}
      </div>

      <div class="card-actions">
        ${receiptUrl
          ? '<button type="button" class="btn ghost sm" data-act="receipt">🧾 예매내역서 보기</button>'
          : '<button type="button" class="btn soft sm" data-photo-add="receipt">🧾 내역서 등록</button>'}
        ${seatUrl
          ? '<button type="button" class="btn ghost sm" data-act="seatimg">💺 좌석표 보기</button>'
          : '<button type="button" class="btn soft sm" data-photo-add="seat">💺 좌석표 등록</button>'}
      </div>

      <button type="button" class="detail-link" data-act="showinfo">
        <span>🔗 공연정보 연동
          <span class="dl-sub">공식 이벤트·회차·출연진을 보고 관람 예정으로 담아요</span>
        </span>
        <span aria-hidden="true">›</span>
      </button>

      <div class="card-sec">
        <div class="card-sec-head">
          <span class="card-sec-title">🎬 캐스팅 보드${castCount ? ` <span class="cast-count" id="castCount">${castCount}/${CAST_IMAGE_MAX}</span>` : ''}</span>
          ${castCount
            ? (castAtMax
              ? `<span class="cast-full-note">최대 ${CAST_IMAGE_MAX}장</span>`
              : `<label class="btn sm cast-add-btn" for="castFile" id="castAddBtn">＋ 사진 추가</label>`)
            : ''}
        </div>
        ${castBlock}
        ${!castNames.length && !castCount && show.id ? '<p class="field-hint">출연진은 공연정보에서 쉼표로 나열해 넣을 수 있어요.</p>' : ''}
        ${castCount ? `<div class="cast-actions"><span class="cast-hint">사진을 누르면 크게 보기 · × 로 한 장씩 삭제</span><button type="button" class="btn ghost sm" data-act="castdel">캐보 전체 지우기</button></div>` : ''}
        <input type="file" id="castFile" accept="image/*" multiple>
      </div>

      ${detailReviewSectionHTML(rec)}

      <div class="card-sec">
        <div class="card-sec-head">
          <span class="card-sec-title">💮 도장판 적립</span>
          <button type="button" class="btn ghost sm" data-act="board">${board ? '도장판 보기' : '도장판 만들기'}</button>
        </div>
        <div id="detailBoardBox">${detailBoardBoxHTML(rec, showRefId)}</div>
      </div>

      <div class="card-sec" id="detailBenefitSec">
        ${benefitSectionHTML(rec)}
      </div>

      ${rec.memo ? `<div class="field"><label>관극 메모</label><div class="memo-box">${esc(rec.memo)}</div></div>` : ''}
      <input type="file" id="detailFileReceipt" accept="image/*">
      <input type="file" id="detailFileSeat" accept="image/*">
      <input type="hidden" id="detailId" value="${esc(rec.id)}">`,
    foot: `
      <button type="button" class="btn ghost" data-act="close">닫기</button>
      <button type="button" class="btn danger-soft" data-act="del">삭제</button>
      <button type="button" class="btn primary" data-act="edit">수정</button>
      <button type="button" class="btn ghost" data-foot-review="collapse" hidden>접기</button>
      <button type="button" class="btn primary" data-foot-review="save" hidden>후기 저장</button>`,
    onMount: ({ bodyEl, footEl }) => {
      /* ── 내역서·좌석표 사후 등록 (카드에서는 등록과 크게 보기만) ──────── */
      const labelOf = (key) => (key === 'receipt' ? '내역서' : '좌석표');
      const fileInputOf = (key) => $(key === 'receipt' ? '#detailFileReceipt' : '#detailFileSeat', bodyEl);
      const pickPhoto = (key) => {
        const input = fileInputOf(key);
        if (input) input.click();
      };
      const reopen = () => {
        closeModal();
        openDetail(rec.id);
      };
      const savePhoto = async (key, blob) => {
        const patch = key === 'receipt' ? { receiptImage: blob } : { seatImage: blob };
        await db.put('records', { ...rec, ...patch, updatedAt: new Date().toISOString() });
        await loadAll();
        renderAll();
        reopen();
        toast(`${labelOf(key)}를 저장했어요.`, key === 'receipt' ? '🧾' : '💺');
      };
      const openPhoto = (key) => {
        const url = key === 'receipt' ? receiptUrl : seatUrl;
        if (!url) { pickPhoto(key); return; }
        openLightbox(url, { label: labelOf(key) });
      };

      const onBodyClick = (ev) => {
        /* 186차 — 관극 카드 제목 옆 별: 즐겨찾기만 토글하고 다른 동작으로 번지지 않게 */
        const fav = ev.target.closest('[data-fav-show]');
        if (fav) {
          ev.preventDefault();
          ev.stopPropagation();
          toggleFavoriteShow(fav.dataset.favShow);
          return;
        }
        const add = ev.target.closest('[data-photo-add]');
        if (add) pickPhoto(add.dataset.photoAdd);
      };
      bodyEl.addEventListener('click', onBodyClick);
      /* 94차 — 관극 카드의 좌석별 적립 컨트롤 (적립/제외 · 적립 수 · 도장판 · 이어 적립) */
      const stopStampBind = bindStampManage(bodyEl, {
        onChange: async () => {
          renderAll();
          const box = $('#detailBoardBox', bodyEl);
          if (box) {
            const freshRec = state.records.find((r) => r.id === rec.id) || rec;
            box.innerHTML = detailBoardBoxHTML(freshRec, showRefId);
          }
        },
      });
      /* 1단계 — 관극 카드를 다시 열 때마다 이 리스너가 쌓이지 않게 모달을 닫을 때 뗀다 */
      /* 157차 — 🎁 당일 혜택 수령: 자동 이벤트 · 도장판 연동 · 직접 추가 항목의 체크/수량 조절 */
      const refreshBenefitSec = () => {
        const sec = $('#detailBenefitSec', bodyEl);
        if (!sec) return;
        const freshRec = state.records.find((r) => r.id === rec.id) || rec;
        sec.innerHTML = benefitSectionHTML(freshRec);
      };
      /* v3 · 1차 — 좌석 1자리 = 슬롯 1개: 상태·좌석·메모를 바꿔 저장한다 */
      const patchBenefitSlot = async (it, slotIdx, patch) => {
        await saveBenefitClaimsChange(rec.id, (claims, _rec, now) => {
          const slots = (Array.isArray(it.slots) ? it.slots : []).map((s) => benefitStoredSlot(s));
          if (!slots[slotIdx]) slots[slotIdx] = normalizeBenefitSlot({});
          if (patch && Object.prototype.hasOwnProperty.call(patch, 'seat')) {
            const want = String(patch.seat || '').trim();
            const prev = String(slots[slotIdx].seat || '').trim();
            if (want !== prev && want) {
              const clash = slots.findIndex((s, k) => k !== slotIdx && s.seat && db.normSeatKey(s.seat) === db.normSeatKey(want));
              if (clash >= 0) {
                slots[clash] = normalizeBenefitSlot({ ...slots[clash], seat: prev, extra: !prev, label: prev ? '' : (slots[clash].label || '여분') });
              }
            }
          }
          slots[slotIdx] = normalizeBenefitSlot({ ...slots[slotIdx], ...patch, updatedAt: now });
          const stored = slots.map((s) => normalizeBenefitSlot(s));
          if (it.kind === 'event') {
            claims.events[it.key] = { slots: stored, updatedAt: now };
          } else {
            const c = claims.custom.find((x) => x.id === it.key);
            if (!c) return;
            c.slots = stored;
            c.updatedAt = now;
          }
        });
      };
      const onBenefitClick = async (ev) => {
        const el = ev.target && ev.target.closest
          ? ev.target.closest('[data-bc-add-toggle],[data-bc-add-cancel],[data-bc-toggle],[data-bc-inc],[data-bc-dec],[data-bc-hide],[data-bc-restore],[data-bc-hidden-toggle],[data-bc-del],[data-bc-slot-add],[data-bc-slot],[data-bcp-seat],[data-bcp-status],[data-bcp-cancel],[data-bcp-save],[data-bcp-del],[data-bm-slot],[data-bmp-status],[data-bmp-book],[data-bmp-showall],[data-bmp-direct],[data-bmp-cancel],[data-bmp-save]')
          : null;
        if (!el) return;
        ev.preventDefault();
        /* v3 · 2차 — 도장판 누적 연동 항목의 1매 칩(#1/#2…) → 인라인 4상태 편집기 */
        if (el.dataset.bmSlot !== undefined) {
          const fresh = state.records.find((r) => r.id === rec.id) || rec;
          const slotKey = el.dataset.bcKey || '';
          const slotIdx = Number(el.dataset.bmSlot) || 0;
          const item = benefitClaimItemsFor(fresh).find((x) => x.key === slotKey);
          if (!item || item.kind !== 'milestone') return;
          if (benefitMsPickState && benefitMsPickState.recId === rec.id && benefitMsPickState.key === item.key && benefitMsPickState.idx === slotIdx) {
            benefitMsPickState = null;
            refreshBenefitSec();
            return;
          }
          const x = (item.items || [])[slotIdx];
          if (!x) return;
          benefitPickState = null;
          benefitMsPickState = {
            recId: rec.id,
            key: item.key,
            boardId: item.boardId,
            viewKey: item.viewKey || '',
            at: item.at,
            label: item.label,
            idx: slotIdx,
            status: x.item.status,
            usedDate: x.item.usedDate || '',
            usedRecordId: x.item.usedRecordId || '',
            expiresAt: x.item.expiresAt || '',
            note: x.item.note || '',
            showAllShows: false,
          };
          refreshBenefitSec();
          const pick = bodyEl.querySelector('#detailBenefitSec [data-bmp]');
          if (pick && pick.scrollIntoView) pick.scrollIntoView({ block: 'nearest' });
          return;
        }
        if (el.closest('[data-bmp]')) {
          const p = benefitMsPickState;
          if (!p) return;
          const wrap = el.closest('[data-bmp]');
          const sync = () => readBenefitEditorDOM(wrap, 'bmp', p);
          if (el.dataset.bmpStatus !== undefined) {
            sync();
            const nxt = el.dataset.bmpStatus;
            p.status = nxt === 'got' || nxt === 'used' || nxt === 'traded' ? nxt : 'pending';
            if (p.status !== 'used') p.usedRecordId = '';
            refreshBenefitSec();
            return;
          }
          if (el.dataset.bmpBook !== undefined) {
            sync();
            const r2 = state.records.find((r) => r.id === el.dataset.bmpBook);
            if (r2) {
              p.usedRecordId = r2.id;
              p.usedDate = r2.date || p.usedDate;
              refreshBenefitSec();
            }
            return;
          }
          if (el.dataset.bmpShowall !== undefined) {
            sync();
            p.showAllShows = !p.showAllShows;
            refreshBenefitSec();
            return;
          }
          if (el.dataset.bmpDirect !== undefined) {
            sync();
            p.usedRecordId = '';
            refreshBenefitSec();
            return;
          }
          if (el.dataset.bmpCancel !== undefined) {
            benefitMsPickState = null;
            refreshBenefitSec();
            return;
          }
          if (el.dataset.bmpSave !== undefined) {
            sync();
            const fresh = state.records.find((r) => r.id === rec.id) || rec;
            const item = benefitClaimItemsFor(fresh).find((x) => x.key === p.key);
            if (!item) { benefitMsPickState = null; refreshBenefitSec(); return; }
            const board = state.stamps.find((b) => b.id === (p.boardId || item.boardId));
            if (!board) { toast('도장판을 찾지 못했어요.', '⚠️'); return; }
            const views = benefitMsViews(board);
            const view = views.find((v) => v.key === p.viewKey)
              || views.find((v) => v.at === p.at && v.label === p.label)
              || views.find((v) => v.at === p.at);
            if (!view) { benefitMsPickState = null; refreshBenefitSec(); return; }
            el.disabled = true;
            const status = p.status;
            const linked = status === 'used' && p.usedRecordId
              ? state.records.find((r) => r.id === p.usedRecordId) : null;
            const usedDate = status === 'used' ? (normalIsoDate(p.usedDate) || (linked && linked.date) || todayISO()) : '';
            const usedRecordId = status === 'used' && linked ? linked.id : '';
            const patch = {
              status,
              usedDate,
              usedRecordId,
              expiresAt: normalIsoDate(p.expiresAt),
              note: String(p.note || '').trim().slice(0, 200),
              updatedAt: new Date().toISOString(),
            };
            const uses = benefitUsesOf(board);
            const arr = (uses[view.key] || []).slice();
            if (!arr[p.idx]) { benefitMsPickState = null; refreshBenefitSec(); return; }
            arr[p.idx] = normalizeBenefitUseItem({ ...arr[p.idx], ...patch });
            uses[view.key] = arr;
            try {
              await saveBoardBenefitUses(board, uses);
              benefitMsPickState = null;
              renderAll();
              refreshBenefitSec();
              const labelTxt = `${p.label} #${p.idx + 1}`;
              if (status === 'traded') toast(`교환으로 표시했어요${patch.note ? ` — ${patch.note}` : ''} (${labelTxt})`, '⇄');
              else if (status === 'used') toast(`사용 완료 — ${labelTxt}${usedDate ? ` · ${fmtDateSlash(usedDate)}` : ''}`, '✓');
              else if (status === 'got') toast(`보유로 표시했어요 — ${labelTxt}`, '🎟️');
              else toast(`미수령으로 되돌렸어요 — ${labelTxt}`, '○');
            } catch (err) {
              console.error(err);
              toast('혜택 상태를 저장하지 못했어요.', '⚠️');
              refreshBenefitSec();
            }
            return;
          }
        }
        /* 좌석 1자리 = 슬롯 1개 — 누르면 좌석·상태 선택 미니 시트를 연다 */
        if (el.dataset.bcSlot !== undefined) {
          const fresh = state.records.find((r) => r.id === rec.id) || rec;
          const slotKey = el.dataset.bcKey || '';
          const slotIdx = Number(el.dataset.bcSlot) || 0;
          const item = benefitClaimItemsFor(fresh).find((x) => x.key === slotKey);
          if (!item) return;
          if (benefitPickState && benefitPickState.recId === rec.id && benefitPickState.key === item.key && benefitPickState.slotIdx === slotIdx) {
            benefitPickState = null;
            refreshBenefitSec();
            return;
          }
          const slotList = Array.isArray(item.slots) ? item.slots : [];
          const curSlot = slotList[slotIdx] || { seat: '', status: '', note: '', manual: false };
          const seats = benefitSeatSlotsOf(fresh);
          const curStatus = curSlot.resolved || benefitSlotResolvedStatus(curSlot, benefitShowTimeReached(fresh));
          let seat = curSlot.seat || '';
          if (!seat && !curSlot.extra) {
            const usedSeats = new Set(slotList.filter((s, i) => i !== slotIdx && s.seat).map((s) => db.normSeatKey(s.seat)));
            seat = seats.find((s) => s && !usedSeats.has(db.normSeatKey(s))) || '';
          }
          benefitPickState = {
            recId: rec.id,
            key: item.key,
            slotIdx,
            seat,
            status: curStatus === 'traded' ? 'traded' : (curStatus === 'got' ? 'got' : 'pending'),
            note: curSlot.note || '',
            active: !!curSlot.manual,
          };
          refreshBenefitSec();
          const pick = bodyEl.querySelector('#detailBenefitSec [data-bcp]');
          if (pick && pick.scrollIntoView) pick.scrollIntoView({ block: 'nearest' });
          return;
        }
        if (el.dataset.bcpSeat !== undefined) {
          const p = benefitPickState;
          if (!p) return;
          const fresh = state.records.find((r) => r.id === rec.id) || rec;
          const seats = benefitSeatSlotsOf(fresh);
          const i = Number(el.dataset.bcpSeat) || 0;
          if (!seats[i]) return;
          p.seat = seats[i];
          const wrap = el.closest('[data-bcp]');
          if (wrap) wrap.querySelectorAll('[data-bcp-seat]').forEach((b) => {
            const on = b === el;
            b.classList.toggle('is-on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
          return;
        }
        if (el.dataset.bcpStatus !== undefined) {
          const p = benefitPickState;
          if (!p) return;
          const nextStatus = el.dataset.bcpStatus;
          p.status = nextStatus === 'traded' ? 'traded' : (nextStatus === 'pending' ? 'pending' : 'got');
          const wrap = el.closest('[data-bcp]');
          if (wrap) {
            wrap.querySelectorAll('[data-bcp-status]').forEach((b) => {
              const on = b.dataset.bcpStatus === p.status;
              b.classList.toggle('is-on', on);
              b.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
            const noteWrap = wrap.querySelector('[data-bcp-note-wrap]');
            if (noteWrap) noteWrap.hidden = p.status !== 'traded';
            if (p.status === 'traded') {
              const inp = wrap.querySelector('[data-bcp-note]');
              if (inp) inp.focus({ preventScroll: true });
            }
          }
          return;
        }
        if (el.dataset.bcpCancel !== undefined) {
          benefitPickState = null;
          refreshBenefitSec();
          return;
        }
        if (el.dataset.bcpSave !== undefined) {
          const p = benefitPickState;
          if (!p) return;
          const fresh = state.records.find((r) => r.id === rec.id) || rec;
          const item = benefitClaimItemsFor(fresh).find((x) => x.key === p.key);
          if (!item) { benefitPickState = null; refreshBenefitSec(); return; }
          const wrap = el.closest('[data-bcp]');
          const noteInput = wrap ? wrap.querySelector('[data-bcp-note]') : null;
          const note = p.status === 'traded' ? String((noteInput && noteInput.value) || '').trim().slice(0, 80) : '';
          el.disabled = true;
          try {
            await patchBenefitSlot(item, p.slotIdx, { seat: p.seat || '', status: p.status, note, manual: true });
            benefitPickState = null;
            refreshBenefitSec();
            if (p.status === 'traded') toast(`교환으로 표시했어요${note ? ` — ${note}` : ''}`, '⇄');
            else if (p.status === 'pending') toast(`미수령으로 표시했어요 — ${item.label}`, '○');
            else toast(`수령 완료 — ${item.label}`, '🎁');
          } catch (err) {
            console.error(err);
            toast('수령 표시를 저장하지 못했어요.', '⚠️');
            refreshBenefitSec();
          }
          return;
        }
        if (el.dataset.bcpDel !== undefined) {
          const p = benefitPickState;
          if (!p) return;
          const fresh = state.records.find((r) => r.id === rec.id) || rec;
          const item = benefitClaimItemsFor(fresh).find((x) => x.key === p.key);
          if (!item || item.kind !== 'custom' || !item.slots || item.slots.length <= 1) return;
          el.disabled = true;
          try {
            await saveBenefitClaimsChange(rec.id, (claims, _rec, now) => {
              const c = claims.custom.find((x) => x.id === p.key);
              if (!c) return;
              c.slots = item.slots.map((s) => benefitStoredSlot(s)).filter((_s, i) => i !== p.slotIdx);
              c.layoutEdited = true;
              c.updatedAt = now;
            });
            benefitPickState = null;
            refreshBenefitSec();
            toast('슬롯을 삭제했어요.', '🗑️');
          } catch (err) {
            console.error(err);
            toast('슬롯을 삭제하지 못했어요.', '⚠️');
            refreshBenefitSec();
          }
          return;
        }
        if (el.dataset.bcSlotAdd !== undefined) {
          const fresh = state.records.find((r) => r.id === rec.id) || rec;
          const addKey = el.dataset.bcSlotAdd || '';
          const addItem = benefitClaimItemsFor(fresh).find((x) => x.key === addKey);
          if (!addItem || addItem.kind !== 'custom') return;
          el.disabled = true;
          try {
            await saveBenefitClaimsChange(rec.id, (claims, _rec, now) => {
              const c = claims.custom.find((x) => x.id === addKey);
              if (!c) return;
              const slots = (Array.isArray(addItem.slots) ? addItem.slots : []).map((s) => benefitStoredSlot(s));
              slots.push(normalizeBenefitSlot({ extra: true, label: `추가 ${slots.length + 1}`, manual: false }));
              c.slots = slots;
              c.layoutEdited = true;
              c.updatedAt = now;
            });
            refreshBenefitSec();
            toast(`슬롯을 하나 더 추가했어요 — ${addItem.label}`, '➕');
          } catch (err) {
            console.error(err);
            toast('슬롯을 추가하지 못했어요.', '⚠️');
            refreshBenefitSec();
          }
          return;
        }
        if (el.dataset.bcAddToggle !== undefined) {
          benefitAddFormOpenKey = benefitAddFormOpenKey === rec.id ? '' : rec.id;
          refreshBenefitSec();
          const nameInput = $('#bcAddName', bodyEl);
          if (nameInput) nameInput.focus({ preventScroll: true });
          return;
        }
        if (el.dataset.bcAddCancel !== undefined) {
          benefitAddFormOpenKey = '';
          refreshBenefitSec();
          return;
        }
        if (el.dataset.bcHiddenToggle !== undefined) {
          benefitHiddenOpenKey = benefitHiddenOpenKey === rec.id ? '' : rec.id;
          refreshBenefitSec();
          return;
        }
        const key = el.dataset.bcToggle || el.dataset.bcInc || el.dataset.bcDec || el.dataset.bcHide || el.dataset.bcRestore || el.dataset.bcDel || '';
        if (el.dataset.bcHide !== undefined) {
          try {
            await saveBenefitClaimsChange(rec.id, (claims) => {
              if (!claims.hidden.includes(key)) claims.hidden.push(key);
            });
            refreshBenefitSec();
            toast('혜택 항목을 숨겼어요. 아래 ‘숨긴 항목 다시 보기’에서 되돌릴 수 있어요.', '🙈');
          } catch (err) { console.error(err); toast('혜택 항목을 숨기지 못했어요.', '⚠️'); }
          return;
        }
        if (el.dataset.bcRestore !== undefined) {
          try {
            await saveBenefitClaimsChange(rec.id, (claims) => {
              claims.hidden = claims.hidden.filter((k) => k !== key);
            });
            refreshBenefitSec();
            toast('숨긴 혜택 항목을 다시 보이게 했어요.', '👁️');
          } catch (err) { console.error(err); toast('혜택 항목을 되돌리지 못했어요.', '⚠️'); }
          return;
        }
        if (el.dataset.bcDel !== undefined) {
          try {
            await saveBenefitClaimsChange(rec.id, (claims) => {
              claims.custom = claims.custom.filter((c) => c.id !== key);
            });
            refreshBenefitSec();
            toast('직접 추가한 항목을 삭제했어요.', '🗑️');
          } catch (err) { console.error(err); toast('항목을 삭제하지 못했어요.', '⚠️'); }
          return;
        }
        const fresh = state.records.find((r) => r.id === rec.id) || rec;
        const it = benefitClaimItemsFor(fresh).find((x) => x.key === key);
        if (!it) return;
        let nextGot = it.got;
        if (el.dataset.bcToggle !== undefined) nextGot = it.got >= it.total ? 0 : it.total;
        else if (el.dataset.bcInc !== undefined) nextGot = Math.min(it.total, it.got + 1);
        else if (el.dataset.bcDec !== undefined) nextGot = Math.max(0, it.got - 1);
        if (nextGot === it.got) return;
        el.disabled = true;
        if (it.kind === 'milestone') {
          /* 도장판 혜택은 board.usedCount 가 원본 — 도장판 탭과 같은 함수로 저장해 즉시 동기화 */
          const board = state.stamps.find((b) => b.id === it.boardId);
          if (!board) { refreshBenefitSec(); return; }
          try {
            await saveMilestoneUsed(board, it.at, nextGot, it.total, it.label);
            renderAll();
            refreshBenefitSec();
          } catch (err) {
            console.error(err);
            toast('수령 표시를 저장하지 못했어요.', '⚠️');
            refreshBenefitSec();
          }
          return;
        }
        try {
          await saveBenefitClaimsChange(rec.id, (claims, _rec, now) => {
            if (it.kind === 'event') {
              claims.events[it.key] = { got: nextGot, total: it.total, updatedAt: now };
            } else {
              const c = claims.custom.find((x) => x.id === it.key);
              if (c) { c.got = nextGot; c.updatedAt = now; }
            }
          });
          refreshBenefitSec();
          if (nextGot >= it.total) toast(`수령 완료 — ${it.label}`, '🎁');
        } catch (err) {
          console.error(err);
          toast('수령 표시를 저장하지 못했어요.', '⚠️');
          refreshBenefitSec();
        }
      };
      const onBenefitChange = async (ev) => {
        const input = ev.target && ev.target.closest ? ev.target.closest('[data-bc-total]') : null;
        if (!input) return;
        const key = input.dataset.bcTotal;
        const parsed = Math.round(Number(input.value) || 0);
        const total = Math.max(1, Math.min(20, Number.isFinite(parsed) && parsed > 0 ? parsed : 1));
        input.value = String(total);
        const fresh = state.records.find((r) => r.id === rec.id) || rec;
        const it = benefitClaimItemsFor(fresh).find((x) => x.key === key);
        if (!it || it.kind === 'milestone' || it.total === total) return;
        try {
          await saveBenefitClaimsChange(rec.id, (claims, _rec, now) => {
            if (it.kind === 'event') {
              const prevSlots = Array.isArray(it.slots) ? it.slots : [];
              claims.events[it.key] = { got: Math.min(it.got, total), total, updatedAt: now, slots: prevSlots.slice(0, total) };
            } else {
              const c = claims.custom.find((x) => x.id === it.key);
              if (c) { c.total = total; c.got = Math.min(c.got, total); c.updatedAt = now; }
            }
          });
          refreshBenefitSec();
          toast(`이 회차 수량을 ${total}개로 바꿨어요.`, '🔢');
        } catch (err) {
          console.error(err);
          toast('수량을 바꾸지 못했어요.', '⚠️');
          refreshBenefitSec();
        }
      };
      const onBenefitSubmit = async (ev) => {
        const form = ev.target && ev.target.closest ? ev.target.closest('#bcAddForm') : null;
        if (!form) return;
        ev.preventDefault();
        const nameInput = $('#bcAddName', form);
        const label = String((nameInput && nameInput.value) || '').trim();
        if (!label) {
          toast('수령 항목 이름을 적어 주세요.', '✏️');
          if (nameInput) nameInput.focus();
          return;
        }
        const fresh = state.records.find((r) => r.id === rec.id) || rec;
        const dup = benefitClaimsOf(fresh).custom.some((c) => c.label === label);
        if (dup) {
          toast('같은 이름의 항목이 이미 있어요.', 'ℹ️');
          return;
        }
        try {
          await saveBenefitClaimsChange(rec.id, (claims, _rec, now) => {
            /* 슬롯은 비워 두고 저장 → 화면에서 지금 예매 좌석 수만큼 자동으로 맞춰진다 */
            claims.custom.push({ id: newId('bc'), label: label.slice(0, 50), slots: [], layoutEdited: false, updatedAt: now });
          });
          benefitAddFormOpenKey = '';
          refreshBenefitSec();
          toast(`수령 항목 ‘${label}’을 추가했어요.`, '➕');
        } catch (err) {
          console.error(err);
          toast('수령 항목을 추가하지 못했어요.', '⚠️');
        }
      };
      const onBenefitInput = (ev) => {
        const inp = ev.target && ev.target.closest ? ev.target.closest('[data-bcp-note]') : null;
        if (inp && benefitPickState) benefitPickState.note = String(inp.value || '').slice(0, 80);
      };
      bodyEl.addEventListener('click', onBenefitClick);
      bodyEl.addEventListener('change', onBenefitChange);
      bodyEl.addEventListener('input', onBenefitInput);
      bodyEl.addEventListener('submit', onBenefitSubmit);
      /* 1단계 — 관극 카드를 다시 열 때마다 이 리스너가 쌓이지 않게 모달을 닫을 때 뗀다 */
      modalCleanup = () => {
        if (rvExitGuard) rvExitGuard.dismiss();
        modalGuard = null;
        bodyEl.removeEventListener('click', onBodyClick);
        bodyEl.removeEventListener('click', onReviewClick);
        bodyEl.removeEventListener('input', onReviewInput);
        bodyEl.removeEventListener('change', onReviewChange);
        bodyEl.removeEventListener('click', onBenefitClick);
        bodyEl.removeEventListener('change', onBenefitChange);
        bodyEl.removeEventListener('input', onBenefitInput);
        bodyEl.removeEventListener('submit', onBenefitSubmit);
        benefitPickState = null;
        benefitMsPickState = null;
        stopStampBind();
      };
      ['receipt', 'seat'].forEach((key) => {
        const input = fileInputOf(key);
        if (!input) return;
        input.addEventListener('change', async () => {
          const blob = await readFileAsBlob(input, key === 'receipt' ? RECEIPT_IMAGE_OPTS : SEAT_IMAGE_OPTS);
          if (!blob) return;
          await savePhoto(key, blob);
        });
      });

      bodyEl.querySelectorAll('[data-zoom]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const key = btn.dataset.zoom;
          if (key === 'receipt' || key === 'seat') openPhoto(key);
          else openLightbox(key, btn.dataset.zoomLabel ? { label: btn.dataset.zoomLabel } : {});
        });
      });
      /* v3 · 17차 — 하단 고정 바: 기본(닫기·삭제·수정) ↔ 후기 편집 중(접기·후기 저장).
         저장하지 않은 후기가 있으면 닫기·수정·삭제로 나가기 전에 확인 팝업을 띄운다 */
      footEl.querySelector('[data-act="close"]').addEventListener('click', () => requestDetailClose());
      footEl.querySelector('[data-act="edit"]').addEventListener('click', () => requestDetailEdit());
      footEl.querySelector('[data-act="del"]').addEventListener('click', () => requestDetailDel());
      footEl.querySelector('[data-foot-review="collapse"]').addEventListener('click', () => requestReviewCollapse());
      footEl.querySelector('[data-foot-review="save"]').addEventListener('click', () => { doReviewSave(); });

      const receiptBtn = bodyEl.querySelector('[data-act="receipt"]');
      if (receiptBtn && receiptUrl) receiptBtn.addEventListener('click', () => openPhoto('receipt'));
      const seatBtn = bodyEl.querySelector('[data-act="seatimg"]');
      if (seatBtn && seatUrl) seatBtn.addEventListener('click', () => openPhoto('seat'));

      const convertBtn = bodyEl.querySelector('[data-act="convert"]');
      if (convertBtn) convertBtn.addEventListener('click', () => openConvertSheet(rec));

      bodyEl.querySelector('[data-act="showinfo"]').addEventListener('click', () => {
        /* 3단계: 작품 페이지(이벤트 달력·회차·출연진 필터)로 바로 이어진다 */
        if (show.id) {
          closeModal();
          openShowPage(show.id, { backTo: null, fromRecord: rec.id });
        } else {
          openShowSheet('', { backTo: rec.id });
        }
      });

      /* 112차 — `후기 보기` 대신 `후기 수정`: 누르면 바로 편집 모달이 열린다
         v3 · 11차 — 관극 카드 안 접힘/펼침 후기 패널(6종 별점·2묶음 메모·시야 후기 공유)로 대체 */
      const freshRec = () => state.records.find((r) => r.id === rec.id) || rec;
      /* ── v3 · 17차 — 후기 편집 중 하단 고정 바(접기·후기 저장) + 미저장 이탈 방지 ── */
      const reviewPanelEl = () => bodyEl.querySelector('#detailReviewSec [data-rv-panel]');
      const isReviewOpen = () => detailReviewOpenId === rec.id && !!reviewPanelEl() && !reviewPanelEl().hidden;

      /* 하단 고정 바 전환 — 기본(닫기·삭제·수정) ↔ 후기 편집(접기·후기 저장) */
      const setFootMode = (reviewMode) => {
        if (!footEl) return;
        footEl.classList.toggle('rv-foot-mode', !!reviewMode);
        footEl.querySelectorAll('[data-act]').forEach((b) => { b.hidden = !!reviewMode; });
        footEl.querySelectorAll('[data-foot-review]').forEach((b) => { b.hidden = !reviewMode; });
      };

      /* 현재 입력값(별점 6종 + 시야·일반 메모 + 공유 체크) — dirty 판정·스냅샷 기준 */
      const readReviewDraft = () => {
        const d = (state.review && state.review.recId === rec.id) ? state.review : reviewDraftFromRec(freshRec());
        const st = d.stars || {};
        const memoVal = (k) => {
          const el = bodyEl.querySelector(`[data-rv-memo="${k}"]`);
          return el ? String(el.value || '').slice(0, REVIEW_MAX) : '';
        };
        const shareEl = bodyEl.querySelector('[data-rv-share]');
        return {
          stars: {
            sight: reviewStarOf(st.sight), seat: reviewStarOf(st.seat), sound: reviewStarOf(st.sound),
            actor: reviewStarOf(st.actor), acting: reviewStarOf(st.acting), direction: reviewStarOf(st.direction),
          },
          sightMemo: memoVal('sightMemo'),
          generalMemo: memoVal('generalMemo'),
          share: shareEl ? !!shareEl.checked : d.share !== false,
          photosTouched: !!d.photosTouched,
          photosNeedsSync: !!d.photosNeedsSync,
        };
      };
      const sameReviewDraft = (a, b) => {
        if (!a || !b) return false;
        for (const k of ['sight', 'seat', 'sound', 'actor', 'acting', 'direction']) {
          const av = Number(a.stars && a.stars[k]) || 0;
          const bv = Number(b.stars && b.stars[k]) || 0;
          if (av !== bv) return false;
        }
        return a.sightMemo === b.sightMemo && a.generalMemo === b.generalMemo && !!a.share === !!b.share
          && !!a.photosTouched === !!b.photosTouched && !!a.photosNeedsSync === !!b.photosNeedsSync;
      };
      let rvSnapshot = null;      /* 후기 칸을 펼친 시점(또는 마지막 저장·폐기 직후)의 값 */
      const captureReviewSnapshot = () => { rvSnapshot = readReviewDraft(); };
      const isReviewDirty = () => isReviewOpen() && !!rvSnapshot && !sameReviewDraft(readReviewDraft(), rvSnapshot);

      const collapseReviewPanel = () => {
        if (rvExitGuard) rvExitGuard.dismiss();
        const panel = reviewPanelEl();
        if (panel) panel.hidden = true;
        detailReviewOpenId = '';
        const toggle = bodyEl.querySelector('[data-rv-toggle]');
        if (toggle) {
          toggle.setAttribute('aria-expanded', 'false');
          toggle.classList.remove('open');
          const arrow = toggle.querySelector('.rv-sum-arrow');
          if (arrow) arrow.textContent = detailReviewArrowText(freshRec(), false);
        }
        setFootMode(false);
      };
      const openReviewPanel = (toggle, panel) => {
        panel.hidden = false;
        toggle.setAttribute('aria-expanded', 'true');
        toggle.classList.add('open');
        detailReviewOpenId = rec.id;
        const arrow = toggle.querySelector('.rv-sum-arrow');
        if (arrow) arrow.textContent = detailReviewArrowText(freshRec(), true);
        captureReviewSnapshot();
        setFootMode(true);
        /* v3 · 39차 — 공유 후기를 수정할 때 서버에 올라간 사진을 한 번 불러와 미리보기로 보여 준다 */
        loadDetailServerPhotos();
      };

      /* ── v3 · 39차 — 관극 카드 후기 사진 편집 ─────────────────────────── */
      const detailDraft = () => {
        if (!state.review || state.review.recId !== rec.id) state.review = reviewDraftFromRec(freshRec());
        return state.review;
      };
      /* 접힘 요약 줄의 `📷 N` 배지를 지금 사진 개수로 맞춘다 */
      const syncDetailPhotoSummary = () => {
        const d = detailDraft();
        const toggle = bodyEl.querySelector('#detailReviewSec [data-rv-toggle]');
        if (!toggle) return;
        const n = sightPhotoListClean(d.photos).length;
        let el = toggle.querySelector('[data-rv-sum-photo]');
        if (!n) { if (el) el.remove(); return; }
        if (!el) {
          el = document.createElement('span');
          el.className = 'rv-sum-photo';
          el.setAttribute('data-rv-sum-photo', '');
          const arrow = toggle.querySelector('.rv-sum-arrow');
          toggle.insertBefore(el, arrow || null);
        }
        el.textContent = `📷 ${n}`;
      };
      const markDetailPhotosChanged = () => {
        const d = detailDraft();
        d.photos = sightPhotoListClean(d.photos);
        d.photosTouched = !sightPhotosSame(d.photos, d.photosOrig);
        d.photosNeedsSync = false;
        syncDetailPhotoSummary();
      };
      const renderDetailPhotoEditor = (msgText = '', isErr = true) => {
        const d = detailDraft();
        const cur = bodyEl.querySelector('#detailReviewSec [data-sfp]');
        const fresh = sightPhotoEditorReplace(cur, d.photos);
        if (fresh && msgText) sightPhotoMsg(fresh, msgText, isErr);
        return fresh;
      };
      const handleDetailPhotoFiles = async (fileList) => {
        const d = detailDraft();
        const cur = bodyEl.querySelector('#detailReviewSec [data-sfp]');
        if (cur) {
          const b = cur.querySelector('[data-sfp-add]');
          if (b) b.disabled = true;
          sightPhotoMsg(cur, '사진을 압축하는 중…', false);
        }
        let out;
        try { out = await sightAddPhotoFiles(fileList, d.photos); }
        catch (_) { out = { photos: sightPhotoListClean(d.photos), added: 0, skipped: 0, error: '사진을 압축하지 못했어요. 다른 사진으로 시도해 주세요.' }; }
        if (out.added > 0) {
          d.photos = sightPhotoListClean(out.photos);
          markDetailPhotosChanged();
        }
        if (out.error) {
          renderDetailPhotoEditor(out.error, true);
          toast(out.error, '⚠️');
        } else if (out.added > 0) {
          renderDetailPhotoEditor(`사진 ${out.added}장을 첨부했어요. 저장하면 후기에 반영돼요.`, false);
        } else {
          renderDetailPhotoEditor();
        }
      };
      const loadDetailServerPhotos = async () => {
        const r = freshRec();
        if (!r || !r.sightReviewId) return;
        const d = detailDraft();
        if (d.photosFetched || d.photosFetching) return;
        d.photosFetching = true;
        const cur = bodyEl.querySelector('#detailReviewSec [data-sfp]');
        if (cur) sightPhotoMsg(cur, '서버에 올라간 사진을 불러오는 중…', false);
        try {
          const list = await sightFetchPhotos(r.sightReviewId);
          const urls = sightPhotoListClean(list.map((p) => p.dataUrl));
          d.photosFetching = false;
          d.photosFetched = true;
          if (!d.photosTouched) {
            d.photos = urls;
            d.photosOrig = urls.slice();
          }
          /* 서버 사진을 기기에도 남겨 둔다 — 다음부터는 로컬(sightPhotos)만으로 미리보기 */
          const idx = state.records.findIndex((x) => x.id === r.id);
          if (idx >= 0) {
            const nextRec = { ...state.records[idx], sightPhotos: urls, sightPhotoCount: urls.length };
            state.records[idx] = nextRec;
            try { await db.put('records', nextRec); } catch (_) { /* noop */ }
          }
          renderDetailPhotoEditor();
          syncDetailPhotoSummary();
        } catch (err) {
          d.photosFetching = false;
          const ed = bodyEl.querySelector('#detailReviewSec [data-sfp]');
          if (ed) sightPhotoMsg(ed, '사진을 불러오지 못했어요. 잠시 뒤 다시 열어 보세요.', true);
        }
      };

      /* 버리기 — 저장된 값으로 후기 패널을 되돌린다 */
      const restoreReviewFromRecord = () => {
        const fresh = freshRec();
        state.review = reviewDraftFromRec(fresh);
        const sec = bodyEl.querySelector('#detailReviewSec');
        if (sec) {
          detailReviewOpenId = rec.id;   /* 패널을 연 상태로 다시 그린 뒤 collapseReviewPanel 이 접는다 */
          sec.outerHTML = detailReviewSectionHTML(fresh);
        }
        captureReviewSnapshot();
      };

      /* 후기 저장 — 기존 saveInlineReview 흐름 그대로 + 성공하면 패널을 접고 하단 바를 되돌린다 */
      let rvSaving = false;
      const doReviewSave = async () => {
        if (rvSaving) return false;
        rvSaving = true;
        const footSave = footEl ? footEl.querySelector('[data-foot-review="save"]') : null;
        if (footSave) footSave.disabled = true;
        const inlineSave = bodyEl.querySelector('[data-rv-save]');
        if (inlineSave) inlineSave.disabled = true;
        let ok = false;
        try {
          await saveInlineReview(rec.id, bodyEl);
          ok = true;
        } catch (err) {
          console.error(err);
          toast('후기를 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.', '⚠️');
        } finally {
          rvSaving = false;
          if (footSave) footSave.disabled = false;
          const b = bodyEl.querySelector('[data-rv-save]');
          if (b) b.disabled = false;
        }
        if (ok) {
          captureReviewSnapshot();
          collapseReviewPanel();
        }
        return ok;
      };

      /* 이탈 방지 확인 팝업 — 저장 / 버리기 / 계속 쓰기 (모달을 덮지 않는 별도 오버레이) */
      const openReviewExitGuard = (action) => {
        if (rvExitGuard) return;
        const prevFocus = document.activeElement;
        const el = document.createElement('div');
        el.className = 'rv-guard-overlay';
        el.innerHTML = `
          <div class="rv-guard" role="alertdialog" aria-modal="true" aria-labelledby="rvGuardTitle" aria-describedby="rvGuardMsg" tabindex="-1">
            <div class="rv-guard-ico" aria-hidden="true">✍️</div>
            <p class="rv-guard-title" id="rvGuardTitle">저장하지 않은 후기가 있어요</p>
            <p class="rv-guard-msg" id="rvGuardMsg">지금 나가면 작성 중인 후기가 사라져요.<br>저장하고 나갈까요?</p>
            <div class="rv-guard-actions">
              <button type="button" class="btn primary" data-rv-guard="save">저장</button>
              <button type="button" class="btn danger-soft" data-rv-guard="discard">버리기</button>
              <button type="button" class="btn ghost" data-rv-guard="stay">계속 쓰기</button>
            </div>
          </div>`;
        const dismiss = () => {
          if (!el.isConnected) return;
          el.remove();
          if (rvExitGuard && rvExitGuard.el === el) rvExitGuard = null;
          try {
            if (prevFocus && typeof prevFocus.focus === 'function' && document.contains(prevFocus)) {
              prevFocus.focus({ preventScroll: true });
            }
          } catch (_) { /* noop */ }
        };
        rvExitGuard = { el, dismiss };
        el.addEventListener('click', async (ev) => {
          if (ev.target === el) { dismiss(); return; }
          const b = ev.target.closest('[data-rv-guard]');
          if (!b || b.disabled) return;
          ev.preventDefault();
          const kind = b.dataset.rvGuard;
          if (kind === 'stay') { dismiss(); return; }
          if (kind === 'discard') {
            restoreReviewFromRecord();
            dismiss();
            if (typeof action === 'function') action();
            return;
          }
          if (kind === 'save') {
            el.querySelectorAll('button').forEach((x) => { x.disabled = true; });
            dismiss();
            const ok = await doReviewSave();
            if (ok && typeof action === 'function') action();
          }
        });
        document.body.appendChild(el);
        requestAnimationFrame(() => {
          const target = el.querySelector('.rv-guard');
          if (target && target.focus) target.focus({ preventScroll: true });
        });
      };

      /* dirty 일 때만 확인 팝업으로 막고, 아니면 바로 실행 */
      const guardReviewExit = (action) => {
        if (isReviewDirty()) { openReviewExitGuard(action); return; }
        action();
      };
      const requestReviewCollapse = () => guardReviewExit(() => collapseReviewPanel());
      const requestDetailClose = () => guardReviewExit(() => closeModal());
      const requestDetailEdit = () => guardReviewExit(() => {
        const latest = freshRec();   /* 후기를 방금 저장했을 수 있어 최신 기록으로 연다 */
        closeModal();
        openRecordForm({ status: latest.status, record: latest });
      });
      const requestDetailDel = () => guardReviewExit(() => {
        confirmDialog({
          title: '이 기록을 지울까요?',
          message: `<b>${esc(rec.showTitle)}</b> · ${esc(fmtDateLong(rec.date))}<br>내역서·좌석표·캐보·후기도 함께 지워져요. 되돌릴 수 없어요.`,
          confirmLabel: '삭제',
          danger: true,
          onConfirm: async () => {
            /* 94차 — 삭제한 일정의 도장판 배정·좌석별 설정을 같은 예매번호의 남은 일정으로 승계한다 */
            /* v3 · 11차 — 공유한 시야 후기(sightReviewId)가 있으면 서버에서도 지운다(실패해도 로컬 삭제는 진행)
               카드 안에서 후기를 저장한 직후에는 rec 캡처가 저장 전일 수 있어 state 의 최신 기록을 쓴다 */
            const delTarget = state.records.find((r) => r.id === rec.id) || rec;
            const { successor, sightShareId, sightDeleteOk } = await deleteRecordWithStampSuccession(delTarget);
            await loadAll();
            closeModal();
            renderAll();
            if (sightShareId && !sightDeleteOk) {
              toast('기록은 지웠지만 공유한 시야 후기는 지우지 못했어요. 잠시 뒤 다시 시도해 주세요.', '⚠️');
            } else if (successor) {
              toast('도장판 적립을 같은 예매번호의 남은 일정으로 옮겼어요', '🎟️');
            } else {
              toast(sightShareId ? '기록과 공유한 시야 후기를 지웠어요.' : '기록을 지웠어요.', '🗑️');
            }
          },
        });
      });

      /* × 버튼·배경 탭·ESC 닫기도 같은 확인을 거친다 */
      modalGuard = (intent) => {
        if (intent === 'close' && isReviewOpen() && isReviewDirty()) {
          openReviewExitGuard(() => closeModal());
          return true;
        }
        return false;
      };

      const onReviewClick = (ev) => {
        const t = ev.target;
        if (!t || !t.closest) return;
        const sfpAdd = t.closest('[data-sfp-add]');
        if (sfpAdd) {
          ev.preventDefault();
          const inp = bodyEl.querySelector('#detailReviewSec [data-sfp-input]');
          if (inp) { inp.value = ''; inp.click(); }
          return;
        }
        const sfpDel = t.closest('[data-sfp-del]');
        if (sfpDel) {
          ev.preventDefault();
          const d = detailDraft();
          const i = Number(sfpDel.dataset.sfpDel) || 0;
          d.photos = sightPhotoListClean(d.photos).filter((_, idx) => idx !== i);
          markDetailPhotosChanged();
          renderDetailPhotoEditor();
          return;
        }
        const sfpPrev = t.closest('[data-sfp-preview]');
        if (sfpPrev) {
          ev.preventDefault();
          openSightPhotoGallery(detailDraft().photos, Number(sfpPrev.dataset.sfpPreview) || 0, '시야 사진');
          return;
        }
        const toggle = t.closest('[data-rv-toggle]');
        if (toggle) {
          ev.preventDefault();
          const panel = reviewPanelEl();
          if (!panel) return;
          if (panel.hidden) openReviewPanel(toggle, panel);
          else requestReviewCollapse();
          return;
        }
        const star = t.closest('[data-rv-star]');
        if (star) {
          ev.preventDefault();
          const [key, nRaw] = String(star.dataset.rvStar || '').split(':');
          const n = Number(nRaw) || 0;
          if (!state.review || state.review.recId !== rec.id) state.review = reviewDraftFromRec(freshRec());
          if (!state.review.stars) state.review.stars = {};
          state.review.stars[key] = Number(state.review.stars[key]) === n ? 0 : n;
          const val = Number(state.review.stars[key]) || 0;
          const row = star.closest('[data-rv-row]') || bodyEl;
          row.querySelectorAll('[data-rv-star]').forEach((b) => {
            const bn = Number(String(b.dataset.rvStar || '').split(':')[1]) || 0;
            b.classList.toggle('on', bn <= val);
            b.setAttribute('aria-pressed', bn <= val ? 'true' : 'false');
          });
          const hint = bodyEl.querySelector('[data-rv-hint]');
          if (hint) hint.hidden = true;
          return;
        }
        if (t.closest('[data-rv-cancel]')) {
          ev.preventDefault();
          requestReviewCollapse();
          return;
        }
        const saveBtn = t.closest('[data-rv-save]');
        if (saveBtn) {
          ev.preventDefault();
          if (saveBtn.disabled) return;
          doReviewSave();
        }
      };
      const onReviewInput = (ev) => {
        const t = ev.target;
        if (!t || !t.dataset || !t.dataset.rvMemo) return;
        const key = t.dataset.rvMemo;
        const count = bodyEl.querySelector(`[data-rv-count="${key}"]`);
        if (count) {
          const len = String(t.value || '').length;
          count.textContent = `${len.toLocaleString('ko-KR')} / ${REVIEW_MAX.toLocaleString('ko-KR')}자`;
        }
      };
      const onReviewChange = (ev) => {
        const t = ev.target;
        if (!t) return;
        if (t.matches && t.matches('#detailReviewSec [data-sfp-input]')) {
          const files = t.files ? Array.from(t.files) : [];
          if (files.length) handleDetailPhotoFiles(files);
          return;
        }
        if (!t.dataset || t.dataset.rvShare === undefined) return;
        if (!state.review || state.review.recId !== rec.id) state.review = reviewDraftFromRec(freshRec());
        state.review.share = !!t.checked;
        if (t.checked) {
          const seatInfo = sightSeatInfoOf(freshRec());
          if (!seatInfo.seatLabel) toast('좌석 정보를 입력해야 시야 후기를 공유할 수 있어요.', '💺');
        }
      };
      bodyEl.addEventListener('click', onReviewClick);
      bodyEl.addEventListener('input', onReviewInput);
      bodyEl.addEventListener('change', onReviewChange);

      bodyEl.querySelector('[data-act="board"]').addEventListener('click', () => {
        const nowBoards = stampBoardsForShow(showRefId, rec.showTitle || '');
        if (nowBoards.length) {
          const cur = currentBoardForRecord(rec.id) || nowBoards[0];
          closeModal();
          focusBoard(cur.id);
        } else {
          openBoardSheet({ presetShowId: showRefId });
        }
      });

      const castInput = $('#castFile', bodyEl);
      const saveCastImages = async (next, message) => {
        const now = new Date().toISOString();
        const fresh = state.records.find((r) => r.id === rec.id) || rec;
        const clean = next.slice(0, CAST_IMAGE_MAX);
        /* 기존 1장 필드(castImage)는 첫 사진을 그대로 미러해 옛 코드·백업 100% 호환 */
        await db.put('records', { ...fresh, castImages: clean, castImage: clean[0] || null, updatedAt: now });
        await loadAll();
        closeModal();
        openDetail(rec.id);
        toast(message, '🖼️');
      };
      castInput.addEventListener('change', async () => {
        const fresh = state.records.find((r) => r.id === rec.id) || rec;
        const cur = castImagesOf(fresh);
        const room = Math.max(0, CAST_IMAGE_MAX - cur.length);
        if (!room) {
          try { castInput.value = ''; } catch (_) { /* noop */ }
          toast('캐보는 최대 5장까지 등록할 수 있어요.', '🖼️');
          return;
        }
        const { blobs, skipped } = await readFilesAsBlobs(castInput, CAST_IMAGE_OPTS, room);
        if (skipped > 0) toast('캐보는 최대 5장까지 등록할 수 있어요.', '🖼️');
        if (!blobs.length) return;
        const next = cur.concat(blobs).slice(0, CAST_IMAGE_MAX);
        await saveCastImages(next, blobs.length > 1
          ? `캐보 사진 ${blobs.length}장을 추가했어요. (${next.length}/${CAST_IMAGE_MAX})`
          : `캐보를 저장했어요. (${next.length}/${CAST_IMAGE_MAX})`);
      });
      bodyEl.querySelectorAll('[data-cast-del]').forEach((btn) => {
        btn.addEventListener('click', async (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const idx = Number(btn.dataset.castDel);
          const fresh = state.records.find((r) => r.id === rec.id) || rec;
          const cur = castImagesOf(fresh);
          if (!(idx >= 0 && idx < cur.length)) return;
          const next = cur.filter((_, i) => i !== idx);
          await saveCastImages(next, next.length ? `캐보 사진을 지웠어요. (${next.length}/${CAST_IMAGE_MAX})` : '캐보를 지웠어요.');
        });
      });
      const castDel = bodyEl.querySelector('[data-act="castdel"]');
      if (castDel) {
        castDel.addEventListener('click', async () => {
          await saveCastImages([], '캐보를 지웠어요.');
        });
      }
    },
  });
}

/* ── 공연 정보 시트 ───────────────────────────────────────────────── */
/* 56차 — ✏️ 작품 정보의 좌석배치도 등록 폼에서 공용 DB 배치도 현황을 알린다 */
function officialSeatNote(show) {
  const maps = officialSeatMapsOf(show);
  if (!maps.length) {
    return '<p class="field-hint smr-official">공용 DB에는 이 작품 좌석배치도가 아직 없어요. 공식 배치도를 찾게 되면 함께 보여 드려요.</p>';
  }
  const names = maps.map((m) => m.label || seatMapKindLabel(m.kind)).filter(Boolean);
  return `<p class="field-hint smr-official">공용 DB 좌석배치도 ${maps.length}장 — ${esc(names.join(', '))}</p>`;
}

/* 57차 — 좌석배치도 공용 DB 반영 요청(중계 서버 → GitHub PR) ────────
   올린 배치도를 내 기기(IndexedDB)에 저장한 뒤, 체크되어 있으면 중계 서버
   `POST /contribute-seatmap` 으로 보내 GitHub PR 을 만든다.
   서버가 없거나 요청이 실패해도 내 기기 저장은 그대로 남는다. */
const SEATMAP_PR_MAX_BASE64 = 2000000;   // 서버 상한(2MB)에 맞춘다

async function seatMapBlobBase64(blob) {
  const dataUrl = await blobDataUrl(blob);
  const hit = /^data:([^;,]+)?;base64,(.*)$/i.exec(String(dataUrl || ''));
  if (!hit) return null;
  return {
    mimeType: String(hit[1] || (blob && blob.type) || 'image/jpeg').toLowerCase(),
    base64: hit[2],
  };
}

async function contributeSeatMaps(show, maps, sourceUrl) {
  const base = workerUrlNow();
  const results = [];
  if (!base) {
    return maps.map((m) => ({ ...m, ok: false, error: '중계 서버 주소가 설정되지 않았어요(⚙️ 설정 → ✨ 자동 등록 중계 서버).' }));
  }
  for (const map of maps) {
    const label = String(map.label || '').trim() || seatMapKindLabel(map.kind);
    try {
      const bin = map.blob ? await seatMapBlobBase64(map.blob) : null;
      if (!bin) throw new Error('이미지를 읽지 못했어요.');
      if (bin.base64.length > SEATMAP_PR_MAX_BASE64) throw new Error('이미지가 너무 커요(1.5MB 이하로 다시 올려 주세요).');
      const res = await fetch(`${base}/contribute-seatmap`, {
        method: 'POST',
        cache: 'no-store',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          showId: show.id || '',
          showSlug: show.catalogSlug || '',
          showTitle: show.title || '',
          kind: map.kind || 'grade',
          label,
          vendor: '',
          grades: '',
          sourceUrl: String(sourceUrl || '').trim(),
          note: '',
          imageBase64: bin.base64,
          mimeType: bin.mimeType,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || !data.ok) {
        throw new Error((data && data.error) || `중계 서버가 응답하지 않았어요 (HTTP ${res.status})`);
      }
      results.push({ id: map.id, label, ok: true, prUrl: data.prUrl, prNumber: data.prNumber });
    } catch (err) {
      results.push({ id: map.id, label, ok: false, error: (err && err.message) || '공용 DB 반영 요청에 실패했어요.' });
    }
  }
  return results;
}

/* 결과 안내 — 성공한 PR 은 누를 수 있는 링크로, 실패는 이유와 함께 보여 준다 */
function showSeatMapPrResult(results, backTo = null) {
  const okOnes = results.filter((r) => r.ok);
  const bad = results.filter((r) => !r.ok);
  const head = okOnes.length
    ? '🌐 공용 DB 반영 요청(PR)을 올렸어요!'
    : '⚠️ 내 기기엔 저장됐고, 공용 DB 요청만 실패했어요';
  const body = `
    <p class="set-note">좌석배치도는 <b>내 기기(이 브라우저)</b>에 이미 저장돼 있어요. ${okOnes.length ? '공용 DB는 관리자가 PR을 확인해 합치면 모든 사용자에게 보여요.' : ''}</p>
    ${okOnes.length ? `<div class="smr-pr-results">${okOnes.map((r) => `<a class="smr-pr-open" href="${esc(r.prUrl)}" target="_blank" rel="noopener noreferrer"><b>PR #${esc(r.prNumber || '')}</b><span>${esc(r.label)} · PR 열기 ↗</span></a>`).join('')}</div>` : ''}
    ${bad.length ? `<ul class="smr-pr-errors">${bad.map((r) => `<li><b>${esc(r.label)}</b> — ${esc(r.error || '실패')}</li>`).join('')}</ul>` : ''}
    ${bad.length ? '<p class="field-hint">중계 서버 주소(⚙️ 설정)와 인터넷 연결을 확인한 뒤, ✏️ 작품 정보에서 다시 저장하면 새 배치도만 다시 올릴 수 있어요.</p>' : ''}`;
  openModal({
    title: head,
    body,
    foot: '<button type="button" class="btn primary" data-pr-close>확인</button>',
    onMount: ({ footEl }) => {
      footEl.querySelector('[data-pr-close]').addEventListener('click', () => {
        closeModal();
        if (backTo) openDetail(backTo);
      });
    },
  });
}

function openShowSheet(showId, { backTo = null } = {}) {
  const show = showById(showId) || {
    id: '', title: '', venue: '', periodStart: '', periodEnd: '', runtimeMin: null,
    poster: null, cast: [],
  };
  const castText = Array.isArray(show.cast)
    ? show.cast.map((c) => (typeof c === 'string' ? c : c && c.name)).filter(Boolean).join(', ')
    : '';
  const linksText = (Array.isArray(show.officialLinks) ? show.officialLinks : [])
    .map((l) => `${l.label || ''}|${l.url || ''}`.replace(/^\|/, '')).join('\n');
  /* 58차 — 공용 DB(카탈로그) 포스터(`posterUrl` 경로)도 미리보기로 보여 준다.
     예전에는 Blob(`show.poster`)만 보길래, 이미 포스터가 있는 공용 DB 작품도
     빈 `포스터 등록` 박스로 보였다. */
  const catalogPoster = (!show.poster && show.posterUrl) ? show.posterUrl : '';
  const posterUrl = show.poster ? trackUrl(URL.createObjectURL(show.poster)) : catalogPoster;

  const back = () => {
    closeModal();
    if (backTo) openDetail(backTo);
  };

  openModal({
    title: show.id ? '✏️ 작품 정보' : '＋ 공연 직접 등록',
    body: `
      <p class="set-note">작품 공통 정보예요. 여기서 넣은 포스터가 달력과 관극 카드에 쓰이고, <b>공연정보 페이지</b>의 이벤트·회차와 이어져요.</p>
      <form class="form" id="showForm" novalidate>
        <div class="field">
          <label>포스터</label>
          <div class="poster-row">
            <label class="poster-pick" for="posterFile" aria-label="포스터 ${posterUrl ? '바꾸기' : '등록'}">
              ${posterUrl ? `<img src="${posterUrl}" alt="포스터 미리보기">` : '<span aria-hidden="true">🖼️</span><span>포스터<br>등록</span>'}
            </label>
            <div class="field" style="gap:6px">
              <p class="field-hint" style="margin:0">${catalogPoster ? '<b>공용 DB 포스터</b>를 보여 주고 있어요. ' : ''}세로 포스터를 올리면 달력 칸 배경과 관극 카드에 그대로 보여요. 포스터가 없으면 작품명 배지로 표시돼요.</p>
              <div class="poster-btns">
                ${posterUrl ? '<button type="button" class="btn soft sm" data-act="posterpick">포스터 변경</button>' : ''}
                ${show.poster ? '<button type="button" class="btn ghost sm" data-act="posterdel">포스터 지우기</button>' : ''}
              </div>
            </div>
          </div>
          <input type="file" id="posterFile" accept="image/*">
        </div>
        <div class="field">
          <label for="sTitle">공연명 <span aria-hidden="true" style="color:var(--danger)">*</span></label>
          <input type="text" id="sTitle" value="${esc(show.title || '')}" required>
        </div>
        <div class="field">
          <label for="sSubtitle">부제</label>
          <input type="text" id="sSubtitle" placeholder="예: 10주년, 6년 만의 재연" value="${esc(show.subtitle || '')}">
        </div>
        <div class="field">
          <label for="sVenue">공연장</label>
          <input type="text" id="sVenue" placeholder="예: 대학로 TOM 1관" value="${esc(show.venue || '')}">
        </div>
        <div class="field-row">
          <div class="field">
            <label for="sFrom">공연 시작</label>
            <input type="date" id="sFrom" value="${esc(show.periodStart || '')}">
          </div>
          <div class="field">
            <label for="sTo">공연 종료</label>
            <input type="date" id="sTo" value="${esc(show.periodEnd || '')}">
          </div>
        </div>
        <div class="field">
          <label for="sSeason">시즌 <span class="field-hint" style="display:inline;font-weight:500">(공식 자료로 확인된 경우만)</span></label>
          <select id="sSeason">
            ${['', '초', '재', '삼', '사', '오'].map((v) => `<option value="${v}"${String(show.season || '') === v ? ' selected' : ''}>${v === '' ? '표시 안 함' : `${v}연`}</option>`).join('')}
            <option value="__custom"${show.season && !['', '초', '재', '삼', '사', '오'].includes(String(show.season)) ? ' selected' : ''}>직접 입력</option>
          </select>
          <p class="field-hint">공연명 옆에 작은 네모칸으로 표시돼요. 확인되지 않았으면 비워 두세요.</p>
        </div>
        <div class="field">
          <label for="sRuntime">러닝타임 (분)</label>
          <input type="number" id="sRuntime" min="0" max="600" step="5" placeholder="예: 150" value="${show.runtimeMin ? Number(show.runtimeMin) : ''}">
        </div>
        <div class="field">
          <label for="sCast">출연진</label>
          <input type="text" id="sCast" placeholder="이름을 쉼표로 (예: 서만석, 피렐리)" value="${esc(castText)}">
          <p class="field-hint">관극 카드 아래에 배우 이름 칩으로 보여요. 공연정보 페이지의 출연진·페어 필터도 이 목록을 써요.</p>
        </div>
        <div class="field">
          <label for="sLinks">공식 링크 <span class="field-hint" style="display:inline;font-weight:500">(한 줄에 하나 · @계정명만 적어도 돼요)</span></label>
          <textarea id="sLinks" rows="3" placeholder="@od_musical
X @od_musical|https://x.com/od_musical">${esc(linksText)}</textarea>
          <p class="field-hint">공연정보 페이지 위쪽에 바로가기 칩으로 붙고, 누르면 공식 계정·예매처가 열려요. <b>@계정명</b> 만 적으면 <b>공식 X (@계정명)</b> 으로 저장되니 주소를 똑같이 적지 않아도 돼요.</p>
        </div>
        <div class="field seatmap-register" id="smrBox">
          <label>💺 좌석배치도 이미지 등록</label>
          <p class="field-hint">예매처·등급별 좌석도를 직접 올려 두면 <b>공연정보</b>의 <b>💺 좌석배치도</b> 칩과 <b>좌석표·지출</b> 탭의 <b>[예매처별] [등급별]</b> 버튼에서 바로 열려요. 올린 이미지는 먼저 <b>내 폰(이 브라우저)</b>에 저장되고, 아래 <b>공용 DB 반영 요청</b>을 켜 두면 같은 이미지를 <b>GitHub PR</b>로도 올려 검수 뒤 모든 사용자에게 보여요.</p>
          ${officialSeatNote(show)}
          <div class="smr-list" id="smrList"></div>
          <div class="smr-add">
            <div class="field-row">
              <div class="field">
                <label for="smrKind">구분</label>
                <select id="smrKind">
                  <option value="vendor">예매처별</option>
                  <option value="grade">등급별</option>
                  <option value="vendor-grade">예매처·등급별</option>
                </select>
              </div>
              <div class="field">
                <label for="smrLabel">라벨·메모 <span class="field-hint" style="display:inline;font-weight:500">(선택)</span></label>
                <input type="text" id="smrLabel" placeholder="예: 티켓링크 · 등급별">
              </div>
            </div>
            <div class="smr-pick-row">
              <label class="btn soft sm smr-pick" for="smrFile">🖼️ 이미지 선택</label>
              <span class="smr-file-name" id="smrFileName">선택한 파일 없음</span>
            </div>
            <input type="file" id="smrFile" accept="image/*">
            <p class="field-hint smr-status" id="smrStatus" hidden></p>
            <div class="smr-contrib">
              <label class="smr-check">
                <input type="checkbox" id="smrContribute" checked>
                <span>🌐 공용 DB에도 반영 요청하기 <small>(GitHub PR 자동 생성)</small></span>
              </label>
              <div class="field">
                <label for="smrSourceUrl">출처 링크 <span class="field-hint" style="display:inline;font-weight:500">(선택)</span></label>
                <input type="url" id="smrSourceUrl" placeholder="예: https://x.com/… 공지 주소" inputmode="url" autocomplete="off" spellcheck="false">
              </div>
              <p class="field-hint">새로 올린 배치도만 요청해요. 관리자가 PR을 확인해 공용 DB에 합치면 모든 사용자에게 보여요.</p>
            </div>
          </div>
        </div>
      </form>`,
    foot: '<button type="button" class="btn ghost" data-act="cancel">닫기</button>'
      + '<button type="button" class="btn primary" data-act="save">저장</button>',
    onMount: ({ bodyEl, footEl }) => {
      let poster = show.poster || null;
      const tile = $('.poster-pick', bodyEl);
      const posterBtns = $('.poster-btns', bodyEl);
      const posterInput = $('#posterFile', bodyEl);
      /* 58차 — 포스터 타일·버튼을 한 곳에서 다시 그린다.
         · 내가 올린 포스터(Blob) → 그 이미지 + [포스터 변경]·[포스터 지우기]
         · 공용 DB 포스터(경로)   → 그 이미지 + [포스터 변경]
         · 둘 다 없을 때만 빈 `포스터 등록` 박스 */
      const redrawTile = () => {
        if (poster) {
          const url = trackUrl(URL.createObjectURL(poster));
          tile.innerHTML = `<img src="${url}" alt="포스터 미리보기">`;
          tile.dataset.preview = url;
        } else if (catalogPoster) {
          if (tile.dataset.preview) { try { URL.revokeObjectURL(tile.dataset.preview); } catch (_) { /* noop */ } }
          delete tile.dataset.preview;
          tile.innerHTML = `<img src="${catalogPoster}" alt="포스터 미리보기">`;
        } else {
          if (tile.dataset.preview) { try { URL.revokeObjectURL(tile.dataset.preview); } catch (_) { /* noop */ } }
          delete tile.dataset.preview;
          tile.innerHTML = '<span aria-hidden="true">🖼️</span><span>포스터<br>등록</span>';
        }
        tile.setAttribute('aria-label', `포스터 ${(poster || catalogPoster) ? '바꾸기' : '등록'}`);
        if (posterBtns) {
          posterBtns.innerHTML = (poster || catalogPoster)
            ? '<button type="button" class="btn soft sm" data-act="posterpick">포스터 변경</button>'
              + (poster ? '<button type="button" class="btn ghost sm" data-act="posterdel">포스터 지우기</button>' : '')
            : '';
          const pick = posterBtns.querySelector('[data-act="posterpick"]');
          if (pick) pick.addEventListener('click', () => { if (posterInput) posterInput.click(); });
          const del = posterBtns.querySelector('[data-act="posterdel"]');
          if (del) del.addEventListener('click', () => { poster = null; redrawTile(); });
        }
      };

      posterInput.addEventListener('change', async () => {
        const blob = await readFileAsBlob(posterInput, { maxW: 1000, quality: 0.86, maxBytes: 1100000 });
        if (!blob) return;
        poster = blob;
        redrawTile();
      });

      /* 처음 그릴 때도 버튼을 붙인다(포스터가 이미 있는 작품이면 [포스터 변경]) */
      redrawTile();

      /* ── 56차 — 💺 좌석배치도 이미지 등록 ─────────────────────────
         올린 이미지는 여기에 모아 두었다가 아래 **저장**을 누를 때 작품 정보와
         함께 `userSeatMaps` 로 저장한다(새 작품 등록이면 id 가 생길 때 함께). */
      let userMaps = rawUserSeatMapsOf(show).map((m) => ({ ...m }));
      /* 58차 — 공용 DB(카탈로그) 좌석배치도도 **실제 썸네일**로 함께 보여 준다.
         예전에는 `공용 DB 좌석배치도 1장` 텍스트만 있고 그 아래 `아직 직접 등록한
         좌석배치도가 없어요.` 가 크게 떠서, 이미 등록된 배치도를 없다고 오해했다. */
      const officialMaps = officialSeatMapsOf(show);
      const smrList = $('#smrList', bodyEl);
      const smrKind = $('#smrKind', bodyEl);
      const smrLabel = $('#smrLabel', bodyEl);
      const smrFile = $('#smrFile', bodyEl);
      const smrName = $('#smrFileName', bodyEl);
      const smrStatus = $('#smrStatus', bodyEl);
      const contributeBox = $('#smrContribute', bodyEl);
      const sourceInput = $('#smrSourceUrl', bodyEl);
      const smrSay = (text, bad = false) => {
        if (!smrStatus) return;
        smrStatus.hidden = !text;
        smrStatus.textContent = text || '';
        smrStatus.classList.toggle('err', !!bad);
      };
      const redrawUserMaps = () => {
        if (!smrList) return;
        /* 공용 DB·내 등록 **둘 다 0장**일 때만 안내 문구 */
        if (!userMaps.length && !officialMaps.length) {
          smrList.innerHTML = '<p class="smr-empty">아직 등록된 좌석배치도가 없어요. 아래에서 공식 배치도를 올려 두면 바로 열 수 있어요.</p>';
          return;
        }
        const officialHtml = officialMaps.map((m, i) => {
          const label = String(m.label || '').trim() || seatMapKindLabel(m.kind);
          const sub = [seatMapKindLabel(m.kind), m.vendor, m.grades].filter(Boolean).join(' · ');
          return `<div class="smr-item is-official">
            <button type="button" class="smr-thumb" data-smr-official="${i}" title="크게 보기" aria-label="${esc(label)} 크게 보기">
              ${m.src ? `<img src="${esc(m.src)}" alt="${esc(label)} 미리보기" loading="lazy" decoding="async">` : '<span aria-hidden="true">💺</span>'}
            </button>
            <div class="smr-meta"><b>${esc(label)}</b><small>${esc(sub)}</small></div>
            <span class="smr-badge">공용 DB</span>
          </div>`;
        }).join('');
        const userHtml = userMaps.map((m, i) => {
          const url = seatMapUrlFor(m);
          const label = String(m.label || '').trim() || seatMapKindLabel(m.kind);
          const when = m.createdAt ? fmtDateDot(m.createdAt) : '';
          /* 57차 — 공용 DB 반영 요청(PR)을 올린 배치도는 그 자리에서 PR 로 열린다 */
          const pr = m.prUrl
            ? `<a class="smr-pr-link" href="${esc(m.prUrl)}" target="_blank" rel="noopener noreferrer" title="공용 DB 반영 요청 PR 열기">🌐 PR #${esc(m.prNumber || '')} ↗</a>`
            : '';
          return `<div class="smr-item">
            <button type="button" class="smr-thumb" data-smr-open="${i}" title="크게 보기" aria-label="${esc(label)} 크게 보기">
              ${url ? `<img src="${esc(url)}" alt="${esc(label)} 미리보기" loading="lazy" decoding="async">` : '<span aria-hidden="true">💺</span>'}
            </button>
            <div class="smr-meta"><b>${esc(label)}</b><small>${esc(seatMapKindLabel(m.kind))}${when ? ` · ${esc(when)}` : ''}</small>${pr}</div>
            <button type="button" class="btn ghost sm" data-smr-del="${i}">삭제</button>
          </div>`;
        }).join('');
        smrList.innerHTML = officialHtml + userHtml;
      };
      redrawUserMaps();
      if (smrList) {
        smrList.addEventListener('click', (ev) => {
          const off = ev.target.closest('[data-smr-official]');
          if (off) {
            const m = officialMaps[Number(off.dataset.smrOfficial)];
            if (m && m.src) openLightbox(m.src, { label: String(m.label || '').trim() || seatMapKindLabel(m.kind) });
            return;
          }
          const open = ev.target.closest('[data-smr-open]');
          if (open) {
            const m = userMaps[Number(open.dataset.smrOpen)];
            const url = m ? seatMapUrlFor(m) : '';
            if (url) openLightbox(url, { label: String(m.label || '').trim() || seatMapKindLabel(m.kind) });
            return;
          }
          const del = ev.target.closest('[data-smr-del]');
          if (del) {
            const [gone] = userMaps.splice(Number(del.dataset.smrDel), 1);
            if (gone) dropSeatMapUrl(gone);
            redrawUserMaps();
            smrSay('저장을 누르면 이 배치도가 지워져요.');
          }
        });
      }
      if (smrFile) {
        smrFile.addEventListener('change', async () => {
          const file = smrFile.files && smrFile.files[0];
          if (smrName) smrName.textContent = file ? file.name : '선택한 파일 없음';
          if (!file) return;
          smrSay('이미지를 줄이는 중…');
          const blob = await readFileAsBlob(smrFile, { maxW: 1600, quality: 0.86, maxBytes: 1400000, minWidth: 700 });
          if (smrName) smrName.textContent = '선택한 파일 없음';
          if (!blob) { smrSay(''); return; }
          const kind = (smrKind && smrKind.value) || 'grade';
          const typed = ((smrLabel && smrLabel.value) || '').trim();
          userMaps.push({
            id: newId('usm'),
            kind,
            label: typed || seatMapKindLabel(kind),
            blob,
            mime: blob.type || 'image/jpeg',
            createdAt: new Date().toISOString(),
          });
          if (smrLabel) smrLabel.value = '';
          redrawUserMaps();
          smrSay('배치도를 더했어요. 아래 저장을 누르면 이 작품에 붙어요.');
        });
      }

      footEl.querySelector('[data-act="cancel"]').addEventListener('click', back);
      footEl.querySelector('[data-act="save"]').addEventListener('click', async (ev) => {
        const title = ($('#sTitle', bodyEl).value || '').trim();
        if (!title) { toast('공연명을 입력해 주세요.', '✏️'); return; }
        const btn = ev.currentTarget;
        btn.disabled = true;
        try {
          const now = new Date().toISOString();
          const links = parseOfficialLinkLines($('#sLinks', bodyEl).value, show.officialLinks);
          const perf = Array.isArray(show.performances) ? show.performances : [];
          const events = Array.isArray(show.events) ? show.events : [];
          const row = {
            ...show,
            id: show.id || newId('show'),
            origin: show.origin || 'user',
            title,
            subtitle: ($('#sSubtitle', bodyEl).value || '').trim(),
            venue: ($('#sVenue', bodyEl).value || '').trim(),
            periodStart: ($('#sFrom', bodyEl).value || '').trim(),
            periodEnd: ($('#sTo', bodyEl).value || '').trim(),
            runtimeMin: $('#sRuntime', bodyEl).value ? Number($('#sRuntime', bodyEl).value) : null,
            season: (() => { const v = $('#sSeason', bodyEl).value; return v === '__custom' ? (window.prompt('시즌 표기 (예: 초, 재, 삼)', '') || '').trim() : v; })(),
            cast: ($('#sCast', bodyEl).value || '').split(',').map((n) => n.trim()).filter(Boolean).map((name) => ({ name })),
            officialLinks: links,
            performances: perf,
            events,
            poster,
            /* 56차 — 직접 등록한 좌석배치도: 저장할 때만 반영되고, 동기화로는 지우지 않는다
               57차 — 이미 공용 DB 반영 요청(PR)을 올린 배치도는 그 기록을 잃지 않게 함께 넘긴다
               (빠지면 저장할 때마다 같은 PR 을 다시 만들게 된다) */
            userSeatMaps: userMaps
              .filter((m) => m && (m.blob || m.src))
              .map((m) => ({
                id: m.id || newId('usm'),
                kind: String(m.kind || 'grade'),
                label: String(m.label || '').trim() || seatMapKindLabel(m.kind),
                blob: m.blob || null,
                src: m.src || '',
                mime: m.mime || '',
                createdAt: m.createdAt || now,
                ...(m.prUrl ? { prUrl: m.prUrl, prNumber: m.prNumber || null, prAt: m.prAt || '' } : {}),
              })),
            createdAt: show.createdAt || now,
            updatedAt: now,
          };
          await db.put('shows', row);

          /* 57차 — 공용 DB 반영 요청: 새로 올린(아직 PR 없는) 배치도만 중계 서버로 보낸다.
             내 기기 저장(db.put)은 이미 끝났으므로, 여기서 실패해도 내 화면은 그대로다. */
          let prResults = [];
          const wantPublic = !!(contributeBox && contributeBox.checked);
          const pendingMaps = row.userSeatMaps.filter((m) => m.blob && !m.prUrl);
          if (wantPublic && pendingMaps.length) {
            toast(`공용 DB 반영 요청을 올리는 중… (${pendingMaps.length}장)`, '🌐');
            prResults = await contributeSeatMaps(row, pendingMaps, (sourceInput && sourceInput.value) || '');
            const okOnes = prResults.filter((r) => r.ok);
            if (okOnes.length) {
              const byId = new Map(okOnes.map((r) => [r.id, r]));
              const nextMaps = row.userSeatMaps.map((m) => {
                const hit = byId.get(m.id);
                return hit ? { ...m, prUrl: hit.prUrl, prNumber: hit.prNumber, prAt: new Date().toISOString() } : m;
              });
              await db.put('shows', { ...row, userSeatMaps: nextMaps, updatedAt: new Date().toISOString() });
            }
          }

          /* 이름을 바꾸면 이 작품의 일정·도장판 제목도 함께 맞춘다 */
          if (show.id && show.title !== title) {
            for (const rec of state.records.filter((r) => r.showId === row.id)) {
              await db.put('records', { ...rec, showTitle: title, updatedAt: now });
            }
            for (const board of state.stamps.filter((b) => b.showId === row.id)) {
              await db.put('stamps', { ...board, showTitle: title, updatedAt: now });
            }
          }

          await loadAll();
          renderAll();
          closeModal();
          /* 68차 — 관리자 모드면 직접 고친 작품 정보를 공용 DB 에도 반영한다 */
          if (adminMode) sendCatalogPatch('upsert_show', row, catalogShowPayloadOf(row));
          if (prResults.length) showSeatMapPrResult(prResults, backTo);
          else toast('공연 정보를 저장했어요.', '🎭');
          if (backTo && !prResults.length) openDetail(backTo);
        } catch (err) {
          console.error(err);
          toast('저장하지 못했어요.', '⚠️');
        } finally {
          btn.disabled = false;
        }
      });
    },
  });
}

/* ── 후기 모달 ────────────────────────────────────────────────────── */
function renderReviewStars(editable) {
  const host = $('#rvStars');
  if (!host) return;
  const { stars } = state.review;
  host.innerHTML = REVIEW_AXES.map((ax) => {
    const val = Number(stars[ax.key]) || 0;
    const items = [1, 2, 3, 4, 5].map((n) => (editable
      ? `<button type="button" class="rv-star${n <= val ? ' on' : ''}" data-star="${ax.key}:${n}" aria-label="${ax.label} ${n}점">★</button>`
      : `<span class="rv-star${n <= val ? ' on' : ''}">★</span>`)).join('');
    return `<div class="rv-row"><span class="rv-label">${ax.label}</span><span class="rv-stars">${items}</span></div>`;
  }).join('');
  if (editable) {
    host.querySelectorAll('[data-star]').forEach((b) => {
      b.addEventListener('click', () => {
        const [key, n] = b.dataset.star.split(':');
        const next = Number(n);
        state.review.stars[key] = state.review.stars[key] === next ? 0 : next;
        renderReviewStars(true);
        const hint = $('#rvHint');
        if (hint) hint.hidden = true;
      });
    });
  }
}

function setReviewMode(view) {
  state.review.mode = view ? 'view' : 'edit';
  renderReviewStars(!view);
  $('#rvMemoEdit').hidden = view;
  $('#rvMemoView').hidden = !view;
  $('#rvFootEdit').hidden = view;
  $('#rvFootView').hidden = !view;
}

function openReview(recId, mode) {
  const rec = state.records.find((r) => r.id === recId);
  if (!rec) return;
  const saved = rec.review || {};
  state.review = {
    recId,
    mode: 'edit',
    stars: {
      acting: Number(saved.acting) || 0,
      sight: Number(saved.sight) || 0,
      sound: Number(saved.sound) || 0,
    },
  };
  $('#rvTitle').textContent = `${mode === 'view' ? '📖 후기 보기' : (reviewHasContent(saved) ? '📝 후기 수정' : '✍️ 후기 작성')} · ${rec.showTitle || '관극'}`;
  $('#rvSub').textContent = `${String(rec.date || '').replace(/-/g, '.')} ${rec.time || ''} · 별점은 비워 두어도 저장돼요. 메모는 10,000자까지 쓸 수 있어요.`;
  const memo = String(saved.memo || '');
  $('#rvMemo').value = memo;
  $('#rvMemoView').textContent = memo.trim() || '메모는 비어 있어요.';
  $('#rvCount').textContent = `${memo.length.toLocaleString('ko-KR')} / 10,000자`;
  $('#rvHint').hidden = true;
  setReviewMode(mode === 'view');
  els.reviewOverlay.hidden = false;
  lockScroll();
  if (mode !== 'view') requestAnimationFrame(() => $('#rvMemo').focus({ preventScroll: true }));
}

function closeReview() {
  els.reviewOverlay.hidden = true;
  lockScroll();
}

async function saveReviewFromModal() {
  const { recId, stars } = state.review;
  const rec = state.records.find((r) => r.id === recId);
  if (!rec) { closeReview(); return; }
  const memo = String($('#rvMemo').value || '').slice(0, REVIEW_MAX);
  const anyStar = REVIEW_AXES.some((ax) => Number(stars[ax.key]) > 0);
  if (!anyStar && !memo.trim()) {
    const hint = $('#rvHint');
    hint.textContent = '별점이나 메모 중 하나는 넣어 주세요.';
    hint.hidden = false;
    return;
  }
  const review = {
    acting: Number(stars.acting) || 0,
    sight: Number(stars.sight) || 0,
    sound: Number(stars.sound) || 0,
    memo,
    updatedAt: new Date().toISOString(),
  };
  await db.put('records', { ...rec, review, updatedAt: new Date().toISOString() });
  await loadAll();
  closeReview();
  closeModal();
  openDetail(recId);
  toast('후기를 저장했어요.', '📖');
}

/* ── OCR: 내역서 자동 읽기 ───────────────────────────────────────── */
function setScan(box, stateName, message) {
  if (!box) return;
  if (stateName === 'hide') { box.hidden = true; box.textContent = ''; return; }
  box.hidden = false;
  box.className = `ocr-scan ${stateName}`;
  box.textContent = message;
}

function pad2num(n) { return String(n).padStart(2, '0'); }

/* ── 내역서 파싱 ─────────────────────────────────────────────────────
   구 버전(archive/old-board-backup/ocr/app.py)에서 예스24·놀(인터파크)·
   티켓링크 실제 내역서로 검증한 규칙을 JS로 옮기고, 공연명·공연장·
   할인(권종)·예매자까지 폼에 채우도록 넓혔다.
   실제 내역서 원문·개인 정보는 소스에 넣지 않는다(검증 스크립트에서만 사용). */
const OCR_GENRES = '가족뮤지컬|어린이뮤지컬|뮤직콘서트|뮤지컬|연극|콘서트|오페라|발레|무용|인형극|전시|페스티벌';
const OCR_DATE_LABELS = ['관람일시', '관람 일시', '공연일시', '공연 일시', '관람일', '관람 일', '공연일', '관람날짜', '관람시간', '관람이'];
const OCR_DATE_SKIP = ['예매일', '예매 일', '예약일', '결제일', '발매', '취소', '취소기한', '취소마감', '작성일', '예매일자', '문의'];
const OCR_VENUE_HINT = /(디큐브|링크아트|대학로|TOM|아트홀|극장|공연장|아트센터|블루스퀘어|샤롯데|예술의전당|세종문화|유니플렉스|충무아트|홀|센터)/i;
const OCR_RECEIPT_FIELDS = ['title', 'date', 'time', 'venue', 'seat', 'vendor', 'ticketType', 'coupon', 'price', 'bookingNo', 'booker', 'bookerPhone4'];
const OCR_FIELD_LABELS = {
  title: '공연명', date: '날짜', time: '시간', venue: '공연장', seat: '좌석',
  vendor: '예매처', ticketType: '권종명', coupon: '할인쿠폰', price: '금액', bookingNo: '예매번호', booker: '예매자',
  bookerPhone4: '연락처 4자리',
};

function ocrCleanLines(raw) {
  return String(raw || '').replace(/\r\n?/g, '\n').split('\n')
    .map((line) => line
      .replace(/\t/g, ' | ')
      .replace(/[│┃｜]/g, ' | ')
      .replace(/[ \u00a0]+/g, ' ')
      .trim()
      .replace(/^[|·\-—>]+/, '')
      .replace(/[|·\-—>]+$/, '')
      .trim())
    .filter(Boolean);
}

/* OCR이 붙여 읽은 날짜·시각을 되돌린다 (2026.12.2014:00, 2027.0109 …) */
function ocrFixGluedDates(raw) {
  let out = String(raw || '');
  out = out.replace(/(20\d{2})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{2})(\d{1,2}\s*[:：]\s*\d{2})/g, '$1.$2.$3 $4');
  out = out.replace(/(20\d{2})\s*[.\-/]\s*(\d{2})(\d{2})(?!\d)/g, '$1.$2.$3');
  out = out.replace(/(20\d{2})(0[1-9]|1[0-2])\s*[.\-/]\s*(\d{1,2})(?!\d)/g, '$1.$2.$3');
  return out;
}

/* '라벨 값' 형태에서 값만 꺼낸다. 값이 다음 줄에 있으면 그 줄을 쓴다. */
function ocrLabelValue(lines, labels, nextCount = 2) {
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    for (const label of labels) {
      const pos = line.indexOf(label);
      if (pos < 0) continue;
      const rest = line.slice(pos + label.length).replace(/^[\s:：|·\-—>]+/, '').trim();
      if (rest && !/^[|·\-—>:：]+$/.test(rest)) return rest;
      for (let n = 1; n <= nextCount && i + n < lines.length; n += 1) {
        const next = lines[i + n].replace(/^[\s:：|·\-—>]+/, '').trim();
        if (next) return next;
      }
    }
  }
  return '';
}

function ocrDateFromGroups(y, mo, d) {
  const year = Number(y); const month = Number(mo); const day = Number(d);
  if (!(year >= 2000 && year <= 2099 && month >= 1 && month <= 12 && day >= 1 && day <= 31)) return '';
  return `${year}-${pad2num(month)}-${pad2num(day)}`;
}

/* 관람일을 고른다 — '관람일시'가 붙은 줄을 우선하고 예매일·취소기한은 뺀다. */
function parseReceiptDate(lines) {
  const strict = [];
  const loose = [];
  lines.forEach((line, idx) => {
    let hit = false;
    for (const m of line.matchAll(/(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?/g)) {
      strict.push({ idx, line, m });
      hit = true;
    }
    if (hit) return;
    for (const m of line.matchAll(/(20\d{2})\s*[.\-/]?\s*(\d{2})\s*[.\-/]?\s*(\d{2})(?!\d)/g)) {
      loose.push({ idx, line, m });
    }
  });
  const pool = strict.length ? strict : loose;
  const scored = [];
  for (const item of pool) {
    const value = ocrDateFromGroups(item.m[1], item.m[2], item.m[3]);
    if (!value) continue;
    /* 라벨과 값이 줄로 갈라 읽힌 내역서 — 바로 윗줄 라벨을 본다 (예매일 vs 관람일시) */
    const prev = item.idx > 0 ? lines[item.idx - 1] : '';
    const watch = OCR_DATE_LABELS.some((label) => item.line.includes(label) || prev.includes(label));
    const skip = OCR_DATE_SKIP.some((label) => item.line.includes(label) || prev.includes(label));
    const hasTime = /\d{1,2}\s*[:：]\s*\d{2}/.test(item.line);
    scored.push({ value, idx: item.idx, line: item.line, watch, skip, hasTime });
  }
  if (!scored.length) return { value: '', idx: null, line: '' };
  /* 113차 — 라벨이 붙지 않은 날짜가 둘 이상이면 더 늦은 날짜(관람일)를 고른다.
     관람일시 라벨이 붙은 날짜 > 라벨 없는 날짜(늦은 날짜 우선) > 예매일·취소기한 등. */
  const rank = (x) => (x.watch ? 2 : (x.skip ? 0 : 1));
  scored.sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    if (ra !== rb) return rb - ra;
    /* 관람일·라벨 없는 날짜는 예매일보다 늦다 — 같은 등급이면 늦은 날짜를 먼저 */
    if (ra >= 1 && a.value !== b.value) return b.value.localeCompare(a.value);
    if (a.hasTime !== b.hasTime) return a.hasTime ? -1 : 1;
    return a.idx - b.idx;
  });
  const best = scored[0];
  return { value: best.value, idx: best.idx, line: best.line };
}

function parseReceiptTime(lines, dateHit) {
  const candidates = [];
  const collect = (idx, line, bonus) => {
    for (const m of line.matchAll(/(오전|오후|AM|PM)?\s*(\d{1,2})\s*[:：시]\s*(\d{2})\s*분?/gi)) {
      candidates.push({ idx, line, m });
      if (bonus) candidates[candidates.length - 1].bonus = bonus;
    }
  };
  if (dateHit && dateHit.line) collect(dateHit.idx, dateHit.line, 2);
  lines.forEach((line, idx) => { if (/[:：]/.test(line)) collect(idx, line, 0); });

  let best = '';
  let bestScore = -Infinity;
  for (const item of candidates) {
    let hour = Number(item.m[2]);
    const minute = Number(item.m[3]);
    if (hour > 24 || minute > 59) continue;
    const mer = (item.m[1] || '').toLowerCase();
    if ((mer === '오후' || mer === 'pm') && hour < 12) hour += 12;
    if ((mer === '오전' || mer === 'am') && hour === 12) hour = 0;
    if (hour > 23) continue;
    let score = item.bonus || 0;
    if (OCR_DATE_LABELS.some((label) => item.line.includes(label))) score += 3;
    if (OCR_DATE_SKIP.some((label) => item.line.includes(label))) score -= 4;
    score -= item.idx * 0.01;
    if (score > bestScore) { bestScore = score; best = `${pad2num(hour)}:${pad2num(minute)}`; }
  }
  return best;
}

function ocrMoneyOf(text) {
  const m = String(text || '').match(/(\d{1,3}(?:,\d{3})+|\d{4,7})/);
  if (!m) return 0;
  const amount = Number(m[1].replace(/,/g, ''));
  return amount >= 1000 && amount <= 5000000 ? amount : 0;
}

/* 결제금액 — '총 결제금액'을 먼저, 없으면 티켓금액, 마지막으로 결제 줄 */
function parseReceiptPrice(lines, vendor) {
  if (vendor === '네이버 예매') {
    /* 네이버는 `결제금액`(할인 전)과 `합계`(할인 뒤 실제 결제)가 따로 있다 — 합계를 쓴다 */
    for (let i = 0; i < lines.length; i += 1) {
      if (!/^합\s*계/.test(lines[i])) continue;
      const same = ocrMoneyOf(lines[i].replace(/^합\s*계/, ''));
      if (same) return same;
      for (let n = 1; n <= 2 && i + n < lines.length; n += 1) {
        const next = lines[i + n];
        if (OCR_SECTION_LABELS.test(next) || OCR_ROW_LABELS.test(next)) break;
        const amount = ocrMoneyOf(next);
        if (amount) return amount;
      }
    }
  }
  const total = ocrLabelValue(lines, ['총 결제금액', '총결제금액', '총 결제 금액', '총결제 금액', '최종 결제금액', '최종결제금액', '결제금액', '결제 금액', '총 금액', '총금액']);
  let amount = ocrMoneyOf(total);
  if (amount) return amount;
  const ticket = ocrLabelValue(lines, ['티켓금액', '티켓 금액']);
  amount = ocrMoneyOf(ticket);
  if (amount) return amount;
  for (const line of lines) {
    if (!/결제|승인|합계/.test(line) || !/원|₩|\d{1,3},\d{3}/.test(line)) continue;
    amount = ocrMoneyOf(line);
    if (amount) return amount;
  }
  let best = 0;
  for (const line of lines) {
    if (!/원|₩/.test(line)) continue;
    const value = ocrMoneyOf(line);
    if (value > best) best = value;
  }
  return best;
}

function parseReceiptBookingNo(lines, text) {
  const labelled = ocrLabelValue(lines, ['예매번호', '예매 번호', '예약번호', '예약 번호', '티켓 번호', '티켓번호', '예매 NO', '예매NO']);
  let m = labelled.match(/([A-Za-z]\d{8,14}|\d{8,14})/);
  if (m) return m[1].toUpperCase();
  m = text.match(/\b([A-Z]\d{9,13})\b/);
  if (m) return m[1].toUpperCase();
  m = text.match(/\b(\d{10,14})\b/);
  if (m) return m[1];
  return '';
}

/* 예매처 판별 — 네이버 예매는 문구가 확실할 때만 고른다.
   예스24 내역서의 `[네이버] 2,500원 할인`·`네이버페이예스24 쿠폰`, 놀의 결제수단 `Npay`
   때문에 남의 내역서를 네이버로 오판하지 않도록, 네이버 예매 고유의 문구가 겹쳐 있을 때만 네이버로 본다. */
const OCR_NAVER_SIGNALS = [/다시\s*예매/, /리뷰\s*남기기/, /예매자\s*정보/, /이용\s*확인/, /네이버\s*예매/];

function parseReceiptVendor(text, bookingNo) {
  const naverHits = OCR_NAVER_SIGNALS.filter((re) => re.test(text)).length;
  if (naverHits >= 2 || /네이버\s*(예매|예약)/.test(text)) return '네이버 예매';
  const table = [
    [/예스\s*24|yes\s*24|예스이십사|YES머니|예매확인\s*\/\s*취소|거래명세서/i, '예스24'],
    [/티켓\s*링크|ticketlink|NHN\s*LINK|취소\s*\(가능\)일/i, '티켓링크'],
    [/인터파크|NOL|놀\s*티켓|가격\s*등급/i, 'NOL(인터파크)'],
    [/멜론\s*티켓|멜론티켓/i, '멜론티켓'],
    [/플레이티켓/i, '플레이티켓'],
  ];
  for (const [re, label] of table) if (re.test(text)) return label;
  if (/^Y\d{9,13}$/.test(bookingNo)) return '예스24';
  if (/^T\d{9,13}$/.test(bookingNo)) return 'NOL(인터파크)';
  return '';
}

const OCR_VENUE_LABELS = ['관람장소', '공연장소', '공연장', '관람자소', '관람 장소', '공연홀', '장소'];

function ocrCleanVenue(value) {
  return String(value || '')
    .replace(new RegExp(`^(?:${OCR_GENRES})\\s*[•·\\-▶>]?\\s*`), '')
    .replace(/\s*(약도|익도|약\s*도|위치\s*보기|좌석\s*위치.*)$/g, '')
    .replace(/\s*(좌석|예매|결제)\s*[:：]?\s*.*$/, '')
    .replace(/^[<>•·|:：▶︎\s]+/, '')
    .replace(/[<>•·|:：\]\)〉》▶︎\s]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function ocrLooksLikeVenue(value) {
  const text = String(value || '');
  if (text.length < 2 || text.length > 40) return false;
  if (/^\d{4}/.test(text)) return false;
  if (/(예매|결제|취소|수수료|티켓|좌석|열\s*\d+\s*번|\d{1,2}\s*[:：]\s*\d{2})/.test(text)) return false;
  return OCR_VENUE_HINT.test(text) || /(?:극장|홀|아트센터|씨어터|시어터|1관|2관|3관)$/.test(text);
}

function parseReceiptVenue(lines) {
  let value = ocrCleanVenue(ocrLabelValue(lines, OCR_VENUE_LABELS, 1));
  if (ocrLooksLikeVenue(value)) return value;
  /* 라벨을 못 읽었거나 라벨이 없는 내역서 — 제목 근처에서 공연장처럼 생긴 줄을 찾는다
     (예스24: 제목 아래 `대학로 TOM 1관`, 놀: 제목 아래 `뮤지컬• 디큐브 링크아트센터`) */
  for (const line of lines.slice(0, 12)) {
    const cells = line.split('|').map((cell) => cell.trim()).filter(Boolean);
    for (const cell of cells) {
      const candidate = ocrCleanVenue(cell);
      if (ocrLooksLikeVenue(candidate)) return candidate;
    }
  }
  return '';
}

const OCR_GRADE_WORDS = 'VIP|R|S|A|B|OP|프리미엄|일반|전석';

function ocrGrade(word) {
  const value = String(word || '').trim();
  return value.endsWith('석') ? value : `${value}석`;
}

/* 등급 이름 — `R석`·`R`·`기억석`·`VIP석` 모두 */
const OCR_SEAT_GRADE = '(?:VIP|R|S|A|B|OP|프리미엄|일반|전석|[가-힣]{1,4}석)석?';
const OCR_SEAT_CELL_GRADE = new RegExp(`^${OCR_SEAT_GRADE}$`);
const OCR_SEAT_CATEGORY = '(?:테이블|바\\s*스툴|발코니|일렬|무대)\\s*석';

/* 좌석 표기가 들어 있을 만한 글자 — `R석 B구역 3열 5번`, `1층 E열 11번`, `테이블석 5번` 등 */
function ocrSeatLooksLikeLine(line) {
  return /(\d\s*층|[A-E]\s*(?:구역|블록)|[A-Z]\s*열|\d{1,2}\s*열|\d{1,3}\s*번|테이블|바\s*스툴|발코니|일렬\s*석|무대석)/.test(String(line || ''));
}

/* 좌석 한 줄에서 등급·층·구역·열(또는 테이블석·바스툴석·발코니L/R 같은 이름)·번호를 뽑는다.
   112차 — 예매처마다 표기가 달라도 같은 규칙으로 읽는다.
     `R석 B구역 3열 5번` · `S석 1층 C구역02열 014번` · `1층 B구역 3열 5번` · `B구역 3열 5번`
     `1층 E열 011번` · `E열 11번` · `3열 5번` · `테이블석 5번` · `무대석 바스툴석 3번`
     `발코니 L 5번` · `R석 1층 B구역 3열 5번 6번`(한 줄에 번호 여럿) 등 */
function ocrSeatComponentsOf(text) {
  let work = String(text || '').replace(/\u00a0/g, ' ').replace(/[|｜]/g, ' ').trim();
  if (!work) return null;
  let grade = '';
  const gm = work.match(new RegExp(`^(${OCR_SEAT_GRADE})(?![가-힣])\\s*`));
  if (gm) {
    const word = gm[1];
    /* 테이블석·바스툴석·발코니석·일렬석·무대석은 등급이 아니라 좌석 종류/층 이름이고,
       `좌석`·`객석`은 등급이 아니라 라벨 낱말이다 */
    if (/^(?:좌석|객석)$/.test(word)) {
      work = work.slice(gm[0].length).trim();
      const gm2 = work.match(new RegExp(`^(${OCR_SEAT_GRADE})(?![가-힣])\\s*`));
      if (gm2 && !new RegExp(`^${OCR_SEAT_CATEGORY}$`).test(gm2[1])) {
        grade = ocrGrade(gm2[1]);
        work = work.slice(gm2[0].length).trim();
      }
    } else if (!new RegExp(`^${OCR_SEAT_CATEGORY}$`).test(word)) {
      grade = ocrGrade(word);
      work = work.slice(gm[0].length).trim();
    }
  }
  let floor = '';
  const fm = work.match(/(\d)\s*층/);
  if (fm) { floor = fm[1]; work = work.replace(fm[0], ' '); }
  else if (/무대석/.test(work)) { floor = '무대석'; work = work.replace(/무대석/g, ' '); }
  let zone = '';
  const zm = work.match(/([A-E])\s*(?:구역|블록)/i);
  if (zm) { zone = zm[1].toUpperCase(); work = work.replace(zm[0], ' '); }
  let row = '';
  const lrm = work.match(/([A-Z])\s*열/);
  if (lrm) { row = lrm[1].toUpperCase(); work = work.replace(lrm[0], ' '); }
  else {
    const nrm = work.match(/(\d{1,2})\s*열/);
    if (nrm) { row = String(parseInt(nrm[1], 10)); work = work.replace(nrm[0], ' '); }
  }
  if (!row) {
    if (/테이블\s*석|테이블/.test(work)) { row = '테이블석'; work = work.replace(/테이블\s*석|테이블/g, ' '); }
    else if (/바\s*스툴\s*석|바\s*스툴/.test(work)) { row = '바스툴석'; work = work.replace(/바\s*스툴\s*석|바\s*스툴/g, ' '); }
    else if (/일렬\s*석/.test(work)) { row = 'S'; work = work.replace(/일렬\s*석/g, ' '); }
    else if (/발코니\s*석?/.test(work)) {
      const sm = work.match(/발코니\s*석?\s*(L|R|좌|우)(?![가-힣A-Za-z])/i) || work.match(/(L|R|좌|우)\s*발코니/);
      const side = sm ? ({ 좌: 'L', 우: 'R' }[sm[1]] || String(sm[1]).toUpperCase()) : '';
      row = side ? `발코니${side}` : '';
      work = work.replace(/발코니\s*석?(\s*(?:L|R|좌|우))?/i, ' ');
    }
  }
  let nums = Array.from(work.matchAll(/(\d{1,3})\s*번/g)).map((m) => parseInt(m[1], 10)).filter((n) => n > 0);
  if (!nums.length && (floor || zone || row)) {
    /* `번`을 못 읽은 표 — 층·구역·열을 떼고 남은 숫자를 좌석 번호로 쓴다 */
    nums = Array.from(work.matchAll(/(?:^|\s)(\d{1,3})(?=\s|$)/g)).map((m) => parseInt(m[1], 10)).filter((n) => n > 0);
  }
  if (!nums.length) return null;
  if (!floor && !zone && !row) return null;
  return { grade, floor, zone, row, nums };
}

function ocrSeatTextOf(comp, num) {
  const parts = [];
  if (comp.grade) parts.push(comp.grade);
  if (comp.floor) parts.push(comp.floor === '무대석' ? '무대석' : `${comp.floor}층`);
  if (comp.zone) parts.push(`${comp.zone}구역`);
  if (comp.row) parts.push(/^[A-Z]$/.test(comp.row) || /^\d+$/.test(comp.row) ? `${comp.row}열` : comp.row);
  parts.push(`${Number(num)}번`);
  return parts.join(' ');
}

/* 한 줄에서 좌석을 모두 뽑는다 — 표 칸으로 쪼개져 읽힌 `R석 | B구역 3열 | 5번`도 합쳐서 읽고,
   한 줄에 `3열 5번 6번`처럼 번호가 여럿이면 좌석마다 하나씩 만든다. */
function ocrSeatsFromLine(line) {
  const raw = String(line || '').trim();
  if (!raw) return [];
  const cells = raw.split('|').map((cell) => cell.trim()).filter(Boolean);
  const candidates = [];
  if (cells.length > 1) candidates.push(cells.join(' '));
  candidates.push(raw);
  for (const candidate of candidates) {
    const comp = ocrSeatComponentsOf(candidate);
    if (!comp || !comp.nums.length) continue;
    return comp.nums.map((num) => ocrSeatTextOf(comp, num));
  }
  return [];
}

function ocrSeatFromLine(line) {
  return ocrSeatsFromLine(line)[0] || '';
}

function parseReceiptSeat(lines, vendor) {
  const seatLines = ocrSeatLinesOf(lines);
  if (vendor === '네이버 예매') {
    /* 네이버는 `내역` 아래 `R석 1층 E열 011번` (등급과 좌석이 다른 칸으로 갈라져 읽히기도 한다) */
    const hit = ocrFindRow(seatLines, /^내역/);
    const zone = hit ? seatLines.slice(hit.idx, hit.idx + 4) : seatLines;
    for (const line of zone) {
      if (!/(\d\s*층|열|번)/.test(line)) continue;
      if (/^합\s*계|수수료|쿠폰|결제/.test(line)) continue;
      const seats = ocrSeatsFromLine(line);
      if (seats.length) return seats[0];
    }
  }
  let best = '';
  let bestScore = -Infinity;
  seatLines.forEach((line, idx) => {
    if (!/(열|번|구역|블록)/.test(line)) return;
    const seats = ocrSeatsFromLine(line);
    if (!seats.length) return;
    const seat = seats[0];
    let score = 0;
    if (line.includes('좌석')) score += 2;
    if (/(VIP|R|S|A|B|OP|프리미엄|일반|전석)/.test(seat)) score += 3;
    if (seat.includes('층')) score += 1;
    score -= idx * 0.001;
    if (score > bestScore) { bestScore = score; best = seat; }
  });
  return best;
}

/* ── 여러 매 예매 — 좌석별로 나누어 읽기 ─────────────────────────────
   `1층 B열 12번, 1층 B열 13번`처럼 한 줄에 두 좌석이 읽히거나,
   `12번 · 13번`처럼 앞 좌석의 층·구역·열을 이어받는 표기를 모두 살린다.
   표(칸)로 읽힌 내역서는 `좌석` 칸과 `권종` 칸을 줄마다 짝지어 준다. */
function ocrSeatContextOf(seatText) {
  const text = String(seatText || '');
  const grade = (text.match(new RegExp(`^(${OCR_SEAT_GRADE})\\s`)) || [])[1] || '';
  const floor = (text.match(/(\d)\s*층/) || [])[1] || (/무대석/.test(text) ? '무대석' : '');
  const zone = (text.match(/([A-E])\s*(?:구역|블록)/) || [])[1] || '';
  const row = (text.match(/([A-Z])\s*열/) || [])[1]
    || (text.match(/(\d{1,2})\s*열/) || [])[1]
    || (text.match(/(테이블석|바스툴석|발코니[LR]|일렬석)/) || [])[1]
    || '';
  return { grade, floor, zone, row: row === '일렬석' ? 'S' : row };
}

function ocrSeatFromNumber(num, ctx) {
  if (!ctx || !(ctx.row || ctx.floor || ctx.zone)) return '';
  const parts = [];
  if (ctx.grade) parts.push(ctx.grade);
  if (ctx.floor) parts.push(ctx.floor === '무대석' ? '무대석' : `${ctx.floor}층`);
  if (ctx.zone) parts.push(`${ctx.zone}구역`);
  if (ctx.row) parts.push(/^[A-Z]$/.test(ctx.row) || /^\d+$/.test(ctx.row) ? `${ctx.row}열` : ctx.row);
  parts.push(`${Number(num)}번`);
  return parts.join(' ');
}

/* 113차 — `좌석(1) | R석`·`좌석위치 R석`처럼 등급만 따로 읽힌 줄을 알아본다.
   예스24 내역서에서 좌석 등급(R석 등)이 떨어지지 않게 바로 뒤 좌석 줄과 잇는다. */
function ocrSeatGradeOnlyOf(line) {
  const raw = String(line || '').trim();
  if (!raw) return '';
  const isGradeWord = (w) => /^(?:VIP|R|S|A|B|OP|프리미엄|일반|전석|[가-힣]{1,4}석)석?$/.test(w)
    && !/^(?:좌석|객석|무대석|테이블석|발코니석|일렬석|바스툴석)$/.test(w);
  const cells = raw.split('|').map((c) => c.trim()).filter(Boolean);
  let grade = '';
  for (const cell of cells) {
    if (isGradeWord(cell)) { if (grade) return ''; grade = ocrGrade(cell); continue; }
    const m = cell.match(/^(?:\[\s*)?좌석\s*(?:\(\d+\))?\s*(?:위치)?(?:\s*\])?\s*[:：]?\s+(.+)$/);
    if (m && isGradeWord(m[1].trim())) { if (grade) return ''; grade = ocrGrade(m[1].trim()); continue; }
    if (/^(?:\[\s*)?좌석\s*(?:\(\d+\))?\s*(?:위치)?(?:\s*\])?$/.test(cell)) continue;
    if (/^\d+\s*매$/.test(cell) || /^\?+$/.test(cell)) continue;
    return '';
  }
  return grade;
}

/* OCR이 좌석 한 줄을 중간에서 끊었을 때(`R석 B구역 3열` / `5번`) 두 줄을 이어 붙인다 */
function ocrSeatLinesOf(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = String(lines[i] || '').trim();
    const next = String(lines[i + 1] || '').trim();
    const next2 = String(lines[i + 2] || '').trim();
    const hasCtx = /(\d\s*층|[A-E]\s*(?:구역|블록)|[A-Z]\s*열|\d{1,2}\s*열|테이블|바\s*스툴|발코니|일렬\s*석|무대석)/.test(line);
    const hasNum = /\d{1,3}\s*번/.test(line);
    if (line && next && line.length <= 40 && next.length <= 40) {
      if (hasCtx && !hasNum && /\d{1,3}\s*번/.test(next)) { out.push(`${line} ${next}`); i += 1; continue; }
      /* `좌석` 같은 일반 단어를 등급 줄로 오인하지 않게 — 짧은 실제 등급(`R석`·`기억석`)만 잇는다 */
      const gradeOnly = line.length <= 5 && new RegExp(`^(?:VIP|R|S|A|B|OP|프리미엄|일반|전석|[가-힣]{1,4}석)석?$`).test(line)
        && !/좌석|무대석|테이블|바\s*스툴|발코니|일렬/.test(line);
      if (gradeOnly && ocrSeatLooksLikeLine(next)) { out.push(`${line} ${next}`); i += 1; continue; }
    }
    /* 113차 — 라벨 옆에 등급만 읽힌 줄(`좌석(1) | R석`)을 바로 아래 좌석 줄과 잇는다 */
    const separately = ocrSeatGradeOnlyOf(line);
    if (separately) {
      if (next && ocrSeatLooksLikeLine(next) && /\d{1,3}\s*번/.test(next)) { out.push(`${separately} ${next}`); i += 1; continue; }
      if (/^(?:\[\s*)?좌석\s*(?:위치)?(?:\s*\])?$/.test(next) && next2 && ocrSeatLooksLikeLine(next2) && /\d{1,3}\s*번/.test(next2)) {
        out.push(`${separately} ${next2}`); i += 2; continue;
      }
    }
    out.push(line);
  }
  return out;
}

/* 줄마다 좌석 표기를 모두 뽑는다 (순서 유지·중복 제거) */
function ocrSeatsFromLines(lines) {
  const seats = [];
  const ctx = { grade: '', floor: '', zone: '', row: '' };
  const pushSeat = (seat) => {
    const clean = String(seat || '').trim();
    if (!clean) return;
    if (!seats.includes(clean)) seats.push(clean);
    const next = ocrSeatContextOf(clean);
    for (const key of Object.keys(ctx)) if (next[key]) ctx[key] = next[key];
  };
  for (const line of ocrSeatLinesOf(lines)) {
    const raw = String(line || '').trim();
    if (!raw) continue;
    if (!ocrSeatLooksLikeLine(raw)) continue;
    if (/^(합\s*계|결제|수수료|쿠폰|취소|예매\s*번호|티켓\s*번호|할인)/.test(raw)) continue;
    const pieces = raw.split(/\s*[,·、]\s*|\s+및\s+|(?<=\d\s*번)\s+(?=(?:\d\s*층|[A-E]\s*(?:구역|블록)|[A-Z]\s*열|\d{1,2}\s*열|테이블|바\s*스툴|발코니|무대석))/);
    for (const chunk of pieces) {
      const piece = chunk.trim();
      if (!piece) continue;
      const found = ocrSeatsFromLine(piece);
      if (found.length) { found.forEach(pushSeat); continue; }
      /* 층·구역·열 없이 번호만 남은 조각 — 앞 좌석의 문맥을 이어받는다 */
      if (/^(?:\d{1,3}\s*번?\s*)+$/.test(piece)) {
        for (const m of piece.matchAll(/(\d{1,3})/g)) {
          const carried = ocrSeatFromNumber(m[1], ctx);
          if (carried) pushSeat(carried);
        }
      }
    }
  }
  return seats;
}

/* 표 형식 내역서: 좌석 칸과 권종 칸을 같은 줄에서 짝짓는다 */
function ocrSeatTicketTable(lines) {
  const pairs = new Map();
  for (let i = 0; i < lines.length; i += 1) {
    if (!lines[i].includes('|')) continue;
    const head = ocrCells(lines[i]);
    if (head.length < 2) continue;
    const typeCol = head.findIndex((cell) => /^권\s*종(명)?$|^할인$|^가\s*격\s*등\s*급$/.test(cell));
    if (typeCol < 0) continue;
    const seatCol = head.findIndex((cell) => /^좌\s*석/.test(cell));
    for (let n = 1; n <= 6 && i + n < lines.length; n += 1) {
      const row = ocrCells(lines[i + n]);
      if (row.length < 2) break;
      if (!row.some((cell) => /\d/.test(cell))) break;
      const seatCell = seatCol >= 0 ? row[seatCol] : row.join(' ');
      let seatList = ocrSeatsFromLine(seatCell);
      if (!seatList.length) seatList = ocrSeatsFromLine(row.join(' '));
      const type = ocrStripAmount(row[typeCol] || '');
      if (!seatList.length || !type) continue;
      if (OCR_ROW_LABELS.test(type) || /\d{3,}\s*원/.test(type)) continue;
      for (const seat of seatList) if (!pairs.has(seat)) pairs.set(seat, type);
    }
  }
  return pairs;
}

/* 좌석 줄 바로 다음 줄에 권종명(과 금액)이 오는 내역서 — 티켓링크 등 */
function ocrSeatTypeAfterSeatLines(lines) {
  const pairs = new Map();
  const seatLines = ocrSeatLinesOf(lines);
  for (let i = 0; i < seatLines.length - 1; i += 1) {
    const line = seatLines[i];
    if (line.includes('|')) continue;
    if (!ocrSeatLooksLikeLine(line) || !/\d{1,3}\s*번/.test(line)) continue;
    const seats = ocrSeatsFromLine(line);
    if (!seats.length) continue;
    let next = '';
    let hasAmount = false;
    for (let n = 1; n <= 2 && i + n < seatLines.length; n += 1) {
      const cand = seatLines[i + n].trim();
      if (!cand || cand.includes('|')) break;
      if (OCR_SECTION_LABELS.test(cand) || OCR_ROW_LABELS.test(cand)) break;
      if (ocrSeatLooksLikeLine(cand) && /\d{1,3}\s*번/.test(cand)) break;
      if (/^[-–−]?\s*[\d,]{3,}\s*(원|₩|₴)?$/.test(cand)) { hasAmount = true; break; }
      if (/(원|₩|₴)/.test(cand)) {
        hasAmount = true;
        const value = ocrStripAmount(cand);
        if (value.length >= 2 && !isLabelLikeTicketType(value)) next = value;
        break;
      }
      const value = ocrStripAmount(cand);
      if (value.length >= 2 && /[가-힣A-Za-z0-9]/.test(value) && !isLabelLikeTicketType(value)) { next = value; continue; }
      break;
    }
    if (next && hasAmount) for (const seat of seats) if (!pairs.has(seat)) pairs.set(seat, next);
  }
  return pairs;
}

/* 좌석 줄 아래에 있어도 권종명이 아닌 낱말(결제·합계·좌석 라벨 등) */
function isLabelLikeTicketType(value) {
  const text = String(value || '').trim();
  if (!text) return true;
  if (OCR_ROW_LABELS.test(text) || OCR_SECTION_LABELS.test(text)) return true;
  if (/^(?:(?:총\s*)?결제(?:\s*금액)?|결제\s*정보|합\s*계|할인|할인\s*금액|티켓\s*금액|예매\s*수수료|수수료|쿠폰|배송료|좌석|예매|취소|전체선택|영수증|사용\s*내역)$/.test(text)) return true;
  return false;
}

function parseReceiptSeatItems(lines, vendor) {
  const seats = ocrSeatsFromLines(lines);
  if (!seats.length) return [];
  const tableTypes = ocrSeatTicketTable(lines);
  const afterTypes = ocrSeatTypeAfterSeatLines(lines);
  return seats.map((seat) => ({
    seat,
    ticketType: ocrStripAmount(tableTypes.get(seat) || afterTypes.get(seat) || '').trim(),
  }));
}

/* ── 권종명 · 할인쿠폰 ───────────────────────────────────────────────
   같은 자리를 예매처마다 다른 곳에서 읽는다.
     네이버 예매 · 결제금액 섹션의 `기본` 줄      (예: R석 50% 할인권 소지자(1인1매/할인권실물지참))
     놀          · 좌석 정보의 `가격 등급` 값     (예: 일반(14세이상관람가))
     티켓링크    · 좌석정보 박스 좌석 줄 다음 줄의 금액 앞 글자 (예: 넌 틀리지 않았다고)
     예스24      · `할인금액` 줄 괄호 안           (예: 프리뷰 할인)
   구분이 안 되면 비워 둔다 — 폼은 그 칸에 `직접 입력`을 보여 준다. */

const OCR_SECTION_LABELS = /^(결제\s*정보|결제\s*금액|결제금액|결제\s*수단|결제수단|예매\s*정보|예매정보|티켓\s*수령(방법)?|티켓수령(방법)?|취소\s*및?\s*환불.*|취소\s*(가능\s*)?(기한|수수료)|좌석\s*[·ㆍ]?\s*부가상품|좌석\s*정보|좌석정보|예매자\s*정보|이용\s*확인|이용확인|예매\s*내역|결제\s*내역|영수증\s*보기|오시는\s*길|판매자\s*연락처)$/;
const OCR_ROW_LABELS = /^(기본|수수료|쿠폰|합계|할인|할인\s*금액|할인금액|티켓\s*금액|티켓금액|예매\s*수수료|예매수수료|배송료|결제금액|결제\s*금액|총\s*결제\s*금액|가격|가격\s*등급|좌석\s*정보|티켓\s*번호)$/;
const OCR_AMOUNT_LINE = /^[-–−]?\s*[\d,]{3,}\s*(원|₩|₴|g|G)?$/;

/* 130차 — 영수증/내역서 필드 라벨만 있는 문자열.
   `할인쿠폰` 값으로 `총 결제금액`·`배송료`·`예매번호` 같은 다음 필드 라벨이 끌려오는
   오탐을 버리기 위한 목록(숫자·할인·쿠폰 같은 실제 값 단서가 없는 순수 라벨). */
const OCR_FIELD_LABEL_ONLY = /^(?:총\s*결제\s*금액|최종\s*결제\s*금액|결제\s*금액|결제금액|총\s*금액|총금액|합\s*계|합계|할인\s*금액|할인금액|할인\s*쿠폰(?:\s*명)?|쿠폰\s*명?|적용\s*쿠폰|쿠폰|할인|티켓\s*금액|티켓금액|예매\s*수수료|예매수수료|취소\s*수수료|취소수수료|수수료|배송\s*료|배송료|배송\s*비|배송비|배송|현장\s*수령|현장수령|티켓\s*수령(?:\s*방법)?|티켓수령(?:\s*방법)?|예매\s*번호|예매번호|예매\s*일(?:자)?|예매일|예매자(?:\s*명)?|관람\s*일시|관람일시|관람\s*일|공연\s*일시|관람\s*장소|공연\s*장소|공연장|공연장소|좌석\s*(?:위치|정보)?|좌석|권종(?:\s*명)?|가격\s*등급|가격등급|결제\s*수단|결제수단|현금\s*영수증|기본|결제\s*정보|예매\s*정보|예매\s*내역|결제\s*내역|티켓\s*명|공연\s*명|작품\s*명|상품\s*명|예매처)$/;

function ocrFieldLabelOnly(value) {
  const first = String(value || '').split('|')[0]
    .replace(/^[\s:：·\-–—>]+/, '')
    .replace(/[\s:：?？]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!first) return false;
  if (OCR_FIELD_LABEL_ONLY.test(first)) return true;
  /* `총 결제금액 42,000원` 처럼 라벨 뒤에 금액만 붙은 줄도 필드 라벨로 본다 */
  const stripped = first
    .replace(/\s*[-–−]?\s*[\d,]+\s*(?:원|₩|₴)?\s*$/, '')
    .replace(/[\s:：?？]+$/, '')
    .trim();
  return !!stripped && stripped !== first && OCR_FIELD_LABEL_ONLY.test(stripped);
}

/* 줄 끝에 붙은 금액을 떼어 낸다 — '넌 틀리지 않았다고 33,000원' → '넌 틀리지 않았다고'
   글자에 붙은 숫자(티켓 번호 T1234567890)는 건드리지 않는다. */
function ocrStripAmount(text) {
  return String(text || '')
    .replace(/\s[-–−]?\s?[\d,]{3,}\s*(원|₩|₴)\s*$/, '')
    .replace(/\s[-–−]?\s?[\d,]{3,}\s*$/, '')
    .replace(/^[-–−]?\s?[\d,]{3,}\s*(원|₩|₴)\s*$/, '')
    .trim();
}

function ocrParenOpen(text) {
  let depth = 0;
  for (const ch of String(text || '')) {
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
  }
  return depth > 0;
}

/* OCR이 줄을 중간에서 끊어 읽은 값을 잇는다. 괄호 안에서 끊겼으면 붙여 쓴다. */
function ocrJoinPart(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (ocrParenOpen(a) || /[(\[〈<]$/.test(a) || /^[)\]〉>]/.test(b)) return `${a}${b}`;
  return `${a} ${b}`;
}

/* 라벨이 있는 줄을 찾아 { idx, rest } 로 돌려준다 */
function ocrFindRow(lines, re) {
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(re);
    if (m) {
      const rest = lines[i].slice(m.index + m[0].length).replace(/^[\s:：|·\-—>]+/, '').trim();
      return { idx: i, rest };
    }
  }
  return null;
}

/* 라벨 다음 값을 모은다. 값이 다음 줄로 넘어가면 이어 붙인다. */
function ocrCollectRow(lines, re, { maxLines = 2, stripAmount = true } = {}) {
  const hit = ocrFindRow(lines, re);
  if (!hit) return '';
  let value = '';
  let rest = hit.rest;
  /* 라벨 옆에 금액만 있는 줄(`할인금액 28,000원`) — 값은 읽혔지만 권종명 같은 글자는 없다.
     이때 다른 줄을 뒤져 값을 끌어오면 옆 줄 쿠폰 문구를 집게 되므로 더 찾지 않는다. */
  const amountOnly = !!(rest && OCR_AMOUNT_LINE.test(rest));
  if (amountOnly) return '';
  if (rest) value = stripAmount ? ocrStripAmount(rest) : rest;
  /* 라벨이 여러 줄 썰인 뒤 값이 같은 순서로 오는 표(놀) — 라벨 줄 수만큼 건너뛰어 값을 찾는다 */
  if (!value && !amountOnly) {
    let start = hit.idx;
    while (start - 1 >= 0 && OCR_ROW_LABELS.test(lines[start - 1])) start -= 1;
    let end = hit.idx;
    while (end + 1 < lines.length && OCR_ROW_LABELS.test(lines[end + 1])) end += 1;
    if (end > hit.idx || start < hit.idx) {
      const target = end + 1 + (hit.idx - start);
      const candidate = target < lines.length ? lines[target].trim() : '';
      if (candidate && !OCR_AMOUNT_LINE.test(candidate) && !OCR_SECTION_LABELS.test(candidate)) {
        value = stripAmount ? ocrStripAmount(candidate) : candidate;
      }
    }
  }
  for (let n = 1; n <= maxLines && hit.idx + n < lines.length; n += 1) {
    const line = lines[hit.idx + n].trim();
    if (!line) break;
    const firstCell = line.split('|')[0].trim();
    if (OCR_SECTION_LABELS.test(line) || OCR_ROW_LABELS.test(line)) break;
    if (line.includes('|') && (OCR_SECTION_LABELS.test(firstCell) || OCR_ROW_LABELS.test(firstCell))) break;
    /* 130차 — 금액이 붙은 필드 라벨 줄(`총 결제금액 42,000원`)도 다음 필드라 값을 끌어오지 않는다 */
    if (ocrFieldLabelOnly(line)) break;
    if (!value) {
      if (OCR_AMOUNT_LINE.test(line)) break;
      value = stripAmount ? ocrStripAmount(line) : line;
      continue;
    }
    if (OCR_AMOUNT_LINE.test(line)) break;
    /* 다음 줄이 또 다른 라벨(+금액) 줄이면 값을 더 붙이지 않는다
       (`가격 등급 프리뷰 할인` 다음의 `총 결제 금액 83,000원` 같은 줄) */
    if (/^(총\s*결제\s*금액|결제\s*금액|결제금액|합계|할인\s*금액|할인금액|티켓\s*금액|티켓금액|예매\s*수수료|수수료|쿠폰|배송료)(?=\s|$|[\d,(])/.test(line)) break;
    if (line.includes('|') && /\|\s*[-–−]?[\d,]{3,}\s*(원|₩|₴)?\s*$/.test(line)) break; // 금액 칸이 있는 줄
    value = ocrJoinPart(value, stripAmount ? ocrStripAmount(line) : line);
    if (!ocrParenOpen(value)) break;
  }
  return value;
}

/* 값 끝에 붙은 안내용 괄호를 떼어 낸다 — 혜영 님 기준 "표시에서 괄호는 무시".
     놀 `일반(14세이상관람가)`            → `일반`
     네이버 `R석 50% 할인권 소지자(1인1매/할인권실물지참)` → `R석 50% 할인권 소지자`
     `NOL 카드 할인(1인4매) 10%` 처럼 숫자가 붙은 할인 정보는 괄호가 끝이 아니라 그대로 둔다. */
function ocrStripTrailingParens(value) {
  let out = String(value || '').trim();
  for (let i = 0; i < 3; i += 1) {
    const m = out.match(/^(.*\S)\s*[\(（]\s*[^()（）]*\s*[\)）]\s*$/);
    if (!m) break;
    const head = m[1].trim();
    if (head.length < 2) break;
    out = head;
  }
  return out;
}

function ocrCleanTicketType(value) {
  const text = ocrStripTrailingParens(String(value || '')
    .replace(/\s*\|.*$/, '')
    .replace(/^[\s·:：\-—]+|[\s·:：\-—]+$/g, '')
    .replace(/\s*[\(（]\s*[^()（）]*$/, '') // 줄이 끊겨 닫는 괄호를 못 읽은 조각
    .replace(/\s{2,}/g, ' ')
    .trim());
  return text.length >= 2 ? text.slice(0, 40) : '';
}

function ocrCleanCoupon(value) {
  const text = String(value || '')
    .replace(/\s*\|.*$/, '')
    .replace(/^[\s·:：\-—]+|[\s·:：\-—]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!text || text.length < 2 || /^[-–−]?\s*[\d,]+\s*원?$/.test(text)) return '';
  /* 130차 — `총 결제금액`·`할인금액`·`배송료`·`예매번호` 같은 필드 라벨은 할인쿠폰이 아니다 */
  if (ocrFieldLabelOnly(text)) return '';
  /* 113차 — 배송료(`0원/현장수령`)나 배송료 라벨은 할인쿠폰이 아니다 */
  if (/^(?:[-–−]?\s*[\d,]+\s*원\s*[\/·|]?\s*)?(?:현장\s*수령|배송\s*료)$/.test(text)) return '';
  if (/^배송\s*료\s*[:：]?\s*[-–−]?\s*[\d,]+\s*원?$/.test(text)) return '';
  return text.slice(0, 60);
}

/* 표 형식 내역서(탭으로 칸이 나뉜 표) — 머리줄의 `권종`·`할인` 칸을 찾아 값 줄의 같은 칸을 읽는다 */
function ocrCells(line) { return String(line || '').split('|').map((cell) => cell.trim()); }

function ocrTableColumnValue(lines, headerRe, hintRe) {
  for (let i = 0; i < lines.length; i += 1) {
    if (!lines[i].includes('|')) continue;
    const head = ocrCells(lines[i]);
    if (head.length < 2) continue;
    const col = head.findIndex((cell) => headerRe.test(cell));
    if (col < 0) continue;
    for (let n = 1; n <= 4 && i + n < lines.length; n += 1) {
      const row = ocrCells(lines[i + n]);
      if (row.length < 2) continue; // 표 사이에 끼어든 "날짜만 있는 줄"
      if (!row.some((cell) => /\d/.test(cell))) break; // 다음 머리줄
      if (hintRe && !row.some((cell) => hintRe.test(cell))) continue;
      const cell = row[col] || '';
      if (!cell || OCR_ROW_LABELS.test(cell)) continue;
      const base = ocrStripAmount(cell);
      /* 권종과 좌석이 한 칸에 붙어 읽힌 경우: '쿠폰팩 1+1 예매권 1층 B블록 3열 27번' */
      const prefix = base.split(/\d+\s*층/)[0].trim();
      const pureSeat = ocrSeatFromLine(base) && (!prefix || /^[A-Z]{1,4}석?$/.test(prefix));
      if (pureSeat) continue; // 권종 칸이 비어 좌석이 밀려 온 줄
      const value = prefix.length >= 2 && !/^[A-Z]{1,4}석?$/.test(prefix) ? prefix : base;
      if (value) return value;
    }
  }
  return '';
}

/* 티켓링크 — 좌석정보 박스의 좌석 줄 다음 줄, 금액 앞 글자가 권종명 */
function ocrTicketTypeAfterSeat(lines) {
  for (let i = 0; i < lines.length - 1; i += 1) {
    if (lines[i].includes('|')) continue; // 표는 표 열로 읽는다
    if (!ocrSeatFromLine(lines[i])) continue;
    const next = lines[i + 1];
    if (next.includes('|')) continue;
    const firstCell = next.trim();
    if (!firstCell || OCR_SECTION_LABELS.test(firstCell) || OCR_ROW_LABELS.test(firstCell)) continue;
    if (!/(원|₩|₴)/.test(next)) continue; // 좌석 줄 아래에 금액이 함께 읽힌 줄만
    const value = ocrStripAmount(next);
    if (value.length < 2) continue;
    if (/^(전체선택|좌석.*|취소.*|예매.*)$/.test(value)) continue;
    return value;
  }
  return '';
}

/* 표에서 `가격 | 등급`처럼 두 칸으로 갈라진 머리줄의 값 칸을 읽는다 (놀) */
function ocrNolSplitGradeColumn(lines) {
  for (let i = 0; i < lines.length; i += 1) {
    if (!lines[i].includes('|')) continue;
    const head = ocrCells(lines[i]);
    const gi = head.findIndex((cell) => /^가\s*격$/.test(cell));
    if (gi < 0) continue;
    const col = /^등\s*급$/.test(head[gi + 1] || '') ? gi + 1 : gi;
    for (let n = 1; n <= 4 && i + n < lines.length; n += 1) {
      const row = ocrCells(lines[i + n]);
      if (row.length < 2) continue;
      if (!row.some((cell) => /\d/.test(cell))) break;
      const cell = row[col] || '';
      if (!cell || OCR_ROW_LABELS.test(cell)) continue;
      const value = ocrStripAmount(cell);
      if (value && !/^[A-Z]{1,4}석?$/.test(value)) return value;
    }
  }
  return '';
}

function parseReceiptTicketType(lines, vendor) {
  if (vendor === '네이버 예매') {
    const value = ocrCollectRow(lines, /^기본/, { maxLines: 2 });
    if (value) return ocrCleanTicketType(value);
  }
  if (vendor === 'NOL(인터파크)') {
    /* 놀의 권종명은 오직 `가격 등급`(`가격등급`) 라벨 값이다.
       라벨이 없으면 쿠폰·할인 문구나 다른 표의 `권종` 칸으로 대신 채우지 않고
       빈 값으로 돌려 폼이 `직접 입력`을 띄우게 한다. */
    const gradeLabel = /^가\s*격\s*등\s*급/;
    let value = '';
    const gradeHit = ocrFindRow(lines, gradeLabel);
    if (gradeHit) {
      value = gradeHit.rest ? ocrStripAmount(gradeHit.rest) : '';
      if (!value) {
        /* 라벨과 값이 줄로 갈라진 놀 내역서 — 바로 다음 줄의 첫 칸이 값(좌석·섹션 라벨은 제외) */
        for (let n = 1; n <= 2 && gradeHit.idx + n < lines.length && !value; n += 1) {
          const line = lines[gradeHit.idx + n].trim();
          if (!line || OCR_SECTION_LABELS.test(line) || OCR_ROW_LABELS.test(line)) break;
          const first = line.split('|')[0].trim();
          if (!first || OCR_AMOUNT_LINE.test(first)) break;
          value = ocrStripAmount(first);
        }
      }
      if (value && (OCR_AMOUNT_LINE.test(value) || isLabelLikeTicketType(value))) value = '';
    }
    /* OCR이 `가격` / `등급`을 두 줄로 끊었을 때 (표 머리줄 `가격 | 등급 | 금액` 은 제외) */
    if (!value) {
      for (let i = 0; i < lines.length - 1; i += 1) {
        if (lines[i].includes('|') || lines[i + 1].includes('|')) continue;
        const joined = `${lines[i]} ${lines[i + 1]}`;
        if (!gradeLabel.test(joined)) continue;
        const rest = joined.slice(joined.match(gradeLabel)[0].length).replace(/^[\s:：|·\-—>]+/, '').trim();
        value = rest ? ocrStripAmount(rest) : ocrStripAmount(String(lines[i + 2] || '').split('|')[0].trim());
        if (value && (OCR_AMOUNT_LINE.test(value) || isLabelLikeTicketType(value))) value = '';
        if (value) break;
      }
    }
    if (value) return ocrCleanTicketType(value);
    let column = ocrTableColumnValue(lines, /^가\s*격\s*등\s*급$/, /\d/);
    if (!column) column = ocrNolSplitGradeColumn(lines);
    if (column) return ocrCleanTicketType(column);
    return '';
  }
  if (vendor === '예스24') {
    /* 예스24 권종명은 `할인금액 28,000원(프리뷰 할인)`의 괄호 안만 쓴다.
       괄호가 없으면 금액이나 다른 줄을 권종명으로 끌어오지 않고 비워 둔다(→ `직접 입력`).
       112차 — 금액과 괄호가 다음 줄들로 끊겨 읽힌 경우도 최대 3줄까지 이어 본다. */
    const hit = ocrFindRow(lines, /^할인\s*금액/);
    if (hit) {
      const joined = [hit.rest, ...lines.slice(hit.idx + 1, hit.idx + 4)].join(' ');
      const inner = (joined.match(/\(([^()]{2,})\)/) || joined.match(/\(([^()]{2,})/) || [])[1];
      if (inner) return ocrCleanTicketType(inner);
    }
    const value = ocrCollectRow(lines, /^할인\s*금액/, { maxLines: 2 });
    const inner = (value.match(/\(([^()]{2,})\)/) || [])[1];
    if (inner) return ocrCleanTicketType(inner);
    const column = ocrTableColumnValue(lines, /^권\s*종(명)?$|^할인\s*구분$|^티켓\s*종류$/, /열\s*\d*\s*번|원/);
    if (column) return ocrCleanTicketType(column);
    return '';
  }
  if (vendor === '티켓링크') {
    const column = ocrTableColumnValue(lines, /^권\s*종(명)?$|^티켓\s*종류$|^할인\s*구분$/, /열\s*\d*\s*번|원/);
    if (column) return ocrCleanTicketType(column);
    const labelled = ocrCollectRow(lines, /^권\s*종(명)?|^티켓\s*종류/, { maxLines: 2 });
    if (labelled && !/좌석등급|가격|구분/.test(labelled)) return ocrCleanTicketType(labelled);
    const afterSeat = ocrTicketTypeAfterSeat(lines) || Array.from(ocrSeatTypeAfterSeatLines(lines).values())[0] || '';
    if (afterSeat) return ocrCleanTicketType(afterSeat);
  }
  if (!['네이버 예매', 'NOL(인터파크)', '예스24', '티켓링크'].includes(vendor)) {
    const labelled = ocrCollectRow(lines, /^권\s*종(명)?|^티켓\s*종류|^할인\s*구분/, { maxLines: 2 });
    if (labelled && !/좌석등급|가격|구분/.test(labelled)) return ocrCleanTicketType(labelled);
  }
  const column = ocrTableColumnValue(lines, /^권\s*종(명)?$|^티켓\s*종류$|^할인\s*구분$/, /열\s*\d*\s*번|원/);
  if (column) return ocrCleanTicketType(column);
  return '';
}

/* 표 칸으로 나뉜 할인쿠폰 줄 — `할인쿠폰 | [네이버] 2,500원 할인` */
function ocrCouponCellValue(lines) {
  const labelRe = /^(?:할인\s*쿠폰\s*명?|쿠폰\s*명|적용\s*쿠폰)$/;
  for (let i = 0; i < lines.length; i += 1) {
    if (!lines[i].includes('|')) continue;
    const cells = ocrCells(lines[i]);
    const idx = cells.findIndex((cell) => labelRe.test(cell));
    if (idx < 0) continue;
    for (let j = idx + 1; j < cells.length; j += 1) {
      const raw = cells[j];
      if (!raw || /^[-–−]?\s*[\d,]+\s*원?$/.test(raw)) continue;
      const value = ocrCleanCoupon(ocrStripAmount(raw));
      if (value) return value;
    }
    for (let n = 1; n <= 2 && i + n < lines.length; n += 1) {
      if (!lines[i + n].includes('|')) break;
      const row = ocrCells(lines[i + n]);
      const raw = row[idx] || row.slice(idx + 1).join(' ');
      if (!raw || /^[-–−]?\s*[\d,]+\s*원?$/.test(raw)) continue;
      const value = ocrCleanCoupon(ocrStripAmount(raw));
      if (value) return value;
    }
  }
  return '';
}

/* 113차 — `할인쿠폰 2,500원` 다음 줄에 `([네이버] 2,500원 할인)`처럼 괄호 설명이
   떨어져 읽힌 경우(Case C)를 합쳐 읽는다. 금액만 있는 줄은 그 자체로는 쿠폰명이 아니라
   괄호 설명이 붙을 때까지 아래 1~2줄을 이어 본다. */
function ocrCouponSplitValue(lines) {
  const hit = ocrFindRow(lines, /^할인\s*쿠폰\s*명?|^쿠폰\s*명|^적용\s*쿠폰/);
  if (!hit) return '';
  let text = hit.rest;
  let idx = hit.idx;
  if (!text) {
    for (let n = 1; n <= 2 && idx + n < lines.length; n += 1) {
      const cand = lines[idx + n].trim();
      if (!cand) continue;
      if (OCR_SECTION_LABELS.test(cand)) break;
      if (OCR_ROW_LABELS.test(cand) && !/^[-–−]?\s*[\d,]+\s*원/.test(cand)) break;
      if (ocrFieldLabelOnly(cand)) break; // 130차 — 바로 다음 줄이 `총 결제금액` 같은 필드 라벨이면 빈 값
      text = cand;
      idx += n;
      break;
    }
  }
  if (!text) return '';
  let amountOnly = OCR_AMOUNT_LINE.test(text) || /^[-–−]?\s*[\d,]+\s*원$/.test(text);
  for (let n = 1; n <= 2 && idx + n < lines.length; n += 1) {
    const next = lines[idx + n].trim();
    if (!next) continue;
    if (OCR_SECTION_LABELS.test(next) || OCR_ROW_LABELS.test(next)) break;
    if (ocrFieldLabelOnly(next)) break; // 130차 — 쿠폰 설명으로 필드 라벨을 붙이지 않는다
    if (/^[(（\[]/.test(next)) {
      text = amountOnly ? `${text}${next}` : ocrJoinPart(text, next);
      amountOnly = false;
      if (!ocrParenOpen(text)) break;
      continue;
    }
    if (amountOnly && /할인|쿠폰/.test(next)) { text = ocrJoinPart(text, next); break; }
    if (!ocrParenOpen(text)) break;
    text = `${text}${next}`;
  }
  return text;
}

function parseReceiptCoupon(lines, vendor) {
  if (vendor === '네이버 예매') {
    const hit = ocrFindRow(lines, /^쿠폰/);
    if (!hit) return '';
    const isAmount = (cell) => /^[-–−]?\s*[\d,]{3,}\s*(원|₩|g|G)?$/.test(cell);
    /* 표로 읽힌 줄: `쿠폰 쿠폰적용 0pay | -10,000` — 두 번째 칸이 쿠폰 금액이다 */
    const cells = hit.rest.split('|').map((cell) => cell.trim()).filter(Boolean);
    let value = cells.length && cells[0] && !isAmount(cells[0]) ? cells[0] : '';
    let amount = 0;
    for (let i = 1; i < cells.length; i += 1) {
      if (!isAmount(cells[i])) continue;
      amount = ocrMoneyOf(cells[i]);
      if (amount) break;
    }
    /* 앞 줄에 이미 쓰인 금액(수수료가 밀려 온 값)은 쿠폰 금액이 아니다 */
    const seen = new Set();
    for (let i = 0; i < hit.idx; i += 1) {
      for (const m of lines[i].matchAll(/[\d,]{3,}/g)) seen.add(m[0].replace(/,/g, ''));
    }
    for (let n = 1; n <= 3 && !amount && hit.idx + n < lines.length; n += 1) {
      const line = lines[hit.idx + n].trim();
      if (!line || OCR_SECTION_LABELS.test(line) || OCR_ROW_LABELS.test(line)) break;
      if (!value) {
        if (OCR_AMOUNT_LINE.test(line)) continue;
        value = line;
        continue;
      }
      const m = line.match(/^(?:.*\|)?\s*([-–−]?\s*[\d,]{3,})\s*(원|₩|g|G)?$/);
      if (!m) continue;
      const digits = m[1].replace(/[^\d]/g, '');
      if (seen.has(digits)) continue;
      amount = ocrMoneyOf(m[1]);
      break;
    }
    if (amount) value = ocrJoinPart(value, `(-${amount.toLocaleString('ko-KR')}원)`);
    return ocrCleanCoupon(value);
  }
  let value = ocrCollectRow(lines, /^할인\s*쿠폰\s*명?|^쿠폰\s*명|^적용\s*쿠폰/, { maxLines: 3, stripAmount: false });
  let cleaned = ocrCleanCoupon(value);
  if (cleaned) return cleaned;
  /* 113차 — 금액만 있는 줄에 괄호 설명이 다음 줄로 떨어진 쿠폰 */
  value = ocrCouponSplitValue(lines);
  cleaned = ocrCleanCoupon(value);
  if (cleaned) return cleaned;
  /* 라벨이 다른 칸 뒤에 있거나(표) 값이 옆·아래 칸에 따로 읽힌 경우 */
  const cellValue = ocrCouponCellValue(lines);
  if (cellValue) return cellValue;
  const hit = ocrFindRow(lines, /(?:^|\|)\s*할인\s*쿠폰\s*명?/);
  if (hit && hit.rest) {
    const next = ocrCleanCoupon(hit.rest);
    if (next) return next;
  }
  return '';
}

/* ── 연락처 뒤 4자리 ───────────────────────────────────────────────
   `010-0000-0000` · `01000000000` · `010 0000 0000` 처럼 휴대폰 번호가 읽히면
   뒤 4자리를, `연락처` 라벨 옆에 4자리만 적혀 있으면 그 값을 쓴다.
   판매자 연락처(네이버 내역서)는 예매자 번호가 아니므로 건너뛴다. */
const OCR_PHONE_LABEL = /^(연락처|휴대폰|휴대전화|핸드폰|전화번호)\s*[:：]?$/;
const OCR_MOBILE = /(?:^|[^\d])(01[016789])\D{0,2}(\d{3,4})\D{0,2}(\d{4})(?!\d)/;

function parseReceiptPhone4(lines) {
  const rows = lines
    .map((line) => ({ line }))
    .filter(({ line }) => !/판매자\s*연락처/.test(line));
  /* 1) 휴대폰 번호가 통째로 읽힌 줄 */
  for (const { line } of rows) {
    const m = line.match(OCR_MOBILE);
    if (m) return m[3];
  }
  /* 2) `연락처 5678` 처럼 라벨 옆에 네 자리만 적힌 줄 */
  for (const { line } of rows) {
    const m = line.match(/^(?:연락처|휴대폰|휴대전화|핸드폰|전화번호)\s*[:：]?\s*(\d{4})(?!\d)/);
    if (m) return m[1];
  }
  /* 3) `연락처` 라벨과 네 자리가 줄로 갈라 읽힌 경우 (바로 다음 줄만 본다) */
  for (let i = 0; i < rows.length - 1; i += 1) {
    if (!OCR_PHONE_LABEL.test(rows[i].line.trim())) continue;
    const next = rows[i + 1].line.trim();
    if (/^\d{4}$/.test(next)) return next;
    const m = next.match(OCR_MOBILE);
    if (m) return m[3];
  }
  /* 4) 예스24 내역서 맨 위에 예매자가 적어 둔 네 자리(예: `5678`).
        앞쪽에서 "네 자리만 있는 줄"이 **하나뿐**일 때만 쓴다. */
  const early = rows.slice(0, 10).map(({ line }) => line.trim()).filter((line) => /^\d{4}$/.test(line));
  if (early.length === 1) return early[0];
  return '';
}

function parseReceiptBooker(lines) {
  let value = ocrLabelValue(lines, ['예매자명', '예매자', '예약자', '예매자 이름'], 0);
  value = value.replace(/[(\[].*?[)\]]/g, ' ').replace(/[\d\-]/g, ' ').trim().replace(/^[·|:：\s]+/, '');
  if (/^(정보|닫기|보기|확인)$/.test(value)) return ''; // `예매자 정보` 접힌 칸 제목
  let m = value.match(/([가-힣]{2,5})/);
  if (m) return m[1];
  for (const line of lines) {
    m = line.match(/^티켓명\s*[|]?\s*([가-힣]{2,4})\s*$/);
    if (m) return m[1];
  }
  return '';
}

function ocrCleanTitle(value) {
  let title = String(value || '');
  title = title.replace(new RegExp(`^(?:${OCR_GENRES})\\s*`), '');
  title = title.replace(/[<>〈〉《》「」『』\[\]]/g, ' ');
  title = title.replace(/\([^)]*\)/g, ' '); // (SWEENEY TODD) 같은 원제
  title = title.replace(/\s*[-–—]\s*\d+\s*주년.*$/, '');
  title = title.replace(/\s*[-–—]\s*\d+\s*$/, '');
  title = title.replace(/\s{2,}/g, ' ').trim();
  title = title.replace(/^[·|:：\s]+|[·|:：\s]+$/g, '');
  return title.length >= 2 ? title.slice(0, 50) : '';
}

function ocrTitleFromChunk(chunk) {
  if (!chunk) return '';
  let m = chunk.match(new RegExp(`(?:${OCR_GENRES})\\s*[\\[〈<《「『]\\s*([^\\[\\]〈〉<>《》「」『』|]{2,50})\\s*[\\]〉>》」』]`));
  if (m) return m[1];
  m = chunk.match(/[\[〈<《「『]\s*([^\[\]〈〉<>《》「」『』|]{2,50})\s*[\]〉>》」』]/);
  if (m && !/^\d/.test(m[1])) return m[1];
  m = chunk.match(new RegExp(`(?:${OCR_GENRES})\\s+([^|(\\[〈<]{2,45}?)(?=\\s*[(\\[〈<]|\\s*[-–—]\\s*\\d|\\s*\\||\\s*티켓명|\\s*예매|$)`, 'i'));
  if (m) return m[1];
  return '';
}

/* 공연명 — '티켓명/공연명' 라벨 → 〈…〉·[…] → '뮤지컬 스위니토드' 형태 순서 */
function parseReceiptTitle(lines) {
  const labelled = ocrLabelValue(lines, ['티켓명', '공연명', '작품명', '상품명'], 1);
  let title = ocrTitleFromChunk(labelled) || (labelled ? ocrCleanTitle(labelled) : '');
  if (!title) {
    /* 112차 — 여러 줄을 한 줄로 붙이면 뒤의 표·금액까지 제목으로 먹을 수 있어 먼저 줄마다 본다 */
    for (const line of lines.slice(0, 12)) {
      const hit = ocrTitleFromChunk(line);
      if (hit) { title = hit; break; }
    }
  }
  if (!title) title = ocrTitleFromChunk(lines.slice(0, 10).join(' '));
  if (!title) {
    for (const line of lines.slice(0, 14)) {
      if (!new RegExp(`(?:${OCR_GENRES})`).test(line)) continue;
      if (line.length > 45 || OCR_VENUE_HINT.test(line) || line.includes('•')) continue;
      title = line;
      break;
    }
  }
  return ocrCleanTitle(title);
}

/* 113차 — 예스24 표처럼 OCR이 왼쪽 라벨 열을 먼저, 오른쪽 값 열을 나중에 떼어 놓은
   경우(Case B)를 `라벨 값` 한 줄씩으로 되돌린다. 라벨이 3개 이상 연속이고 그 뒤에
   같은 수만큼 값 줄이 이어질 때만 열 분리로 본다. */
function ocrColLabelInfo(line) {
  const text = String(line || '').trim();
  if (!text) return null;
  if (/^예매\s*번호$/.test(text)) return { key: 'bookingNo', label: '예매번호' };
  if (/^예매\s*자(\s*명)?$/.test(text)) return { key: 'booker', label: '예매자' };
  if (/^예매\s*일(자)?$/.test(text)) return { key: 'bookingDate', label: '예매일' };
  if (/^(?:관람|공연)\s*(?:일시|일|날짜|시간)$/.test(text)) return { key: 'watchDate', label: '관람일시' };
  if (/^\[?\s*좌석\s*(?:\(\d+\))?\s*(?:위치)?\s*\]?$/.test(text)) return { key: 'seat', label: '좌석' };
  if (/^티켓\s*수령(\s*방법)?$/.test(text)) return { key: 'pickup', label: '티켓수령' };
  if (/^티켓\s*금액$/.test(text)) return { key: 'ticketAmount', label: '티켓금액' };
  if (/^예매\s*수수료$/.test(text)) return { key: 'fee', label: '예매수수료' };
  if (/^배송\s*료$/.test(text)) return { key: 'shipping', label: '배송료' };
  if (/^할인\s*금액$/.test(text)) return { key: 'discount', label: '할인금액' };
  if (/^할인\s*쿠폰(\s*명)?$/.test(text)) return { key: 'coupon', label: '할인쿠폰' };
  if (/^총\s*결제\s*금액$/.test(text)) return { key: 'total', label: '총 결제금액' };
  if (/^현금\s*영수증\s*\??$/.test(text)) return { key: 'cashReceipt', label: '현금영수증' };
  if (/^결제\s*수단$/.test(text)) return { key: 'payMethod', label: '결제수단' };
  if (/^연락처$/.test(text)) return { key: 'phone', label: '연락처' };
  if (/^\?+$/.test(text)) return { key: '_q', label: '' };
  return null;
}

function ocrColumnSplitLines(lines) {
  const out = [];
  /* ocrCleanLines 가 앞의 `-`를 떼어 버린 안내 문구 줄도 값으로 세지 않는다 */
  const noteLine = (line) => /^[-–—•·>]/.test(line) || /^\?+$/.test(line)
    || /(?:티켓교부처|지참해|신분증|예매내역서|받으시면\s*됩니다|유의\s*사항)/.test(line);
  let i = 0;
  while (i < lines.length) {
    let j = i;
    const run = [];
    while (j < lines.length) {
      const info = ocrColLabelInfo(lines[j]);
      if (!info) {
        /* 라벨 열 사이에 낀 `결제내역`·`예매내역` 같은 구역 머리줄은 건너뛰고 계속 본다 */
        if (run.length && OCR_SECTION_LABELS.test(lines[j]) && j + 1 < lines.length && ocrColLabelInfo(lines[j + 1])) { j += 1; continue; }
        break;
      }
      if (info.key === '_q' && !run.length) break;
      run.push(info);
      j += 1;
    }
    const logical = [];
    for (const item of run) {
      if (item.key === '_q') continue;
      if (item.key === 'seat' && logical.some((x) => x.key === 'seat')) continue;
      logical.push(item);
    }
    if (logical.length >= 3) {
      const values = [];
      let k = j;
      while (k < lines.length && values.length < logical.length) {
        const line = String(lines[k] || '').trim();
        if (ocrColLabelInfo(line) || OCR_SECTION_LABELS.test(line)) break;
        if (noteLine(line)) { k += 1; continue; }
        values.push(line);
        k += 1;
      }
      if (values.length >= logical.length) {
        /* 값 블록 끝까지 남은 줄(결제수단처럼 두 줄로 끊긴 값·안내 문구)은 정리한다 */
        while (k < lines.length) {
          const line = String(lines[k] || '').trim();
          if (!line) { k += 1; continue; }
          if (ocrColLabelInfo(line) || OCR_SECTION_LABELS.test(line)) break;
          if (noteLine(line)) { k += 1; continue; }
          if (logical[logical.length - 1].key === 'payMethod') values[values.length - 1] = `${values[values.length - 1]} ${line}`;
          k += 1;
        }
        logical.forEach((lab, n) => out.push(`${lab.label} ${values[n]}`.trim()));
        i = k;
        continue;
      }
    }
    out.push(lines[i]);
    i += 1;
  }
  return out;
}

function parseReceiptText(raw) {
  const text = ocrFixGluedDates(String(raw || '').replace(/\r/g, ''));
  const cleanedLines = ocrCleanLines(text);
  const lines = ocrColumnSplitLines(cleanedLines);
  const dateHit = parseReceiptDate(lines);
  const bookingNo = parseReceiptBookingNo(lines, text);
  const vendor = parseReceiptVendor(text, bookingNo);
  const seatItemsRaw = parseReceiptSeatItems(lines, vendor);
  const singleSeat = seatItemsRaw.length ? '' : parseReceiptSeat(lines, vendor);
  const allSeats = seatItemsRaw.length ? seatItemsRaw : (singleSeat ? [{ seat: singleSeat, ticketType: '' }] : []);
  let ticketType = parseReceiptTicketType(lines, vendor);
  if (!ticketType && allSeats.length === 1 && allSeats[0].ticketType) ticketType = allSeats[0].ticketType;
  const parsed = {
    title: parseReceiptTitle(lines),
    date: dateHit.value,
    time: parseReceiptTime(lines, dateHit),
    venue: parseReceiptVenue(lines),
    seat: allSeats.map((it) => it.seat).join(' · '),
    seatItems: allSeats.length > 1
      ? allSeats.map((it) => ({ seat: it.seat, ticketType: it.ticketType || ticketType || '' }))
      : [],
    vendor,
    ticketType,
    coupon: parseReceiptCoupon(lines, vendor),
    price: parseReceiptPrice(lines, vendor),
    bookingNo,
    booker: parseReceiptBooker(lines),
    bookerPhone4: parseReceiptPhone4(lines),
  };
  parsed.found = OCR_RECEIPT_FIELDS.filter((key) => parsed[key]);
  return parsed;
}

/* 폼(일정 폼·전환 시트)에 읽은 값을 채운다. 사람이 직접 넣은 값은 건드리지 않고,
   OCR이 넣었던 값(ocrAuto)과 날짜 기본값(ocrDefault)은 새 결과로 덮어쓴다. */
function receiptFieldSelectors(formEl) {
  if ($('#convForm', formEl)) {
    return {
      seat: '#cSeat', vendor: '#cVendor', ticketType: '#cTicketType', coupon: '#cCoupon',
      price: '#cPrice', bookingNo: '#cBookingNo', booker: '#cBooker', bookerPhone4: '#cBookerPhone4',
    };
  }
  return {
    title: '#fTitle', date: '#fDate', time: '#fTime', venue: '#fVenue', seat: '#fSeat',
    vendor: '#fVendor', ticketType: '#fTicketType', coupon: '#fCoupon',
    price: '#fPrice', bookingNo: '#fBookingNo', booker: '#fBooker', bookerPhone4: '#fBookerPhone4',
  };
}

function applyReceiptFields(parsed, formEl, { overwrite = false } = {}) {
  const map = receiptFieldSelectors(formEl);
  const filled = [];
  for (const key of OCR_RECEIPT_FIELDS) {
    const sel = map[key];
    if (!sel) continue;
    const value = parsed[key];
    if (value === undefined || value === null || value === '') continue;
    const el = $(sel, formEl);
    if (!el) continue;
    const next = key === 'price' ? Number(value).toLocaleString('ko-KR') : String(value);
    const current = String(el.value || '').trim();
    const ours = el.dataset.ocrAuto || '';
    const untouched = !current || current === '0' || current === ours || current === (el.dataset.ocrDefault || '');
    if (!overwrite && !untouched) continue;
    if (current !== next) {
      el.value = next;
      el.dataset.ocrAuto = next;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    filled.push(key);
  }

  /* 좌석을 여러 매로 읽었으면 줄을 좌석 수만큼 늘려 채운다 (사람이 적은 값은 그대로) */
  if (Array.isArray(parsed.seatItems) && parsed.seatItems.length > 1) {
    applySeatItemsToForm(parsed.seatItems, formEl, { overwrite });
  }

  /* 권종명을 가려내지 못했으면 빈 칸 대신 `직접 입력`을 띄워 바로 고쳐 쓰게 한다 */
  let ticketTypeFallback = false;
  const ttSel = map.ticketType;
  const ttEl = ttSel ? $(ttSel, formEl) : null;
  if (ttEl && !parsed.ticketType) {
    const current = String(ttEl.value || '').trim();
    const ours = ttEl.dataset.ocrAuto || '';
    const untouched = !current || current === ours || current === (ttEl.dataset.ocrDefault || '');
    if (overwrite || untouched) {
      if (current !== OCR_TICKETTYPE_FALLBACK) {
        ttEl.value = OCR_TICKETTYPE_FALLBACK;
        ttEl.dataset.ocrAuto = OCR_TICKETTYPE_FALLBACK;
        ttEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
      ticketTypeFallback = true;
    }
  }
  return { filled, ticketTypeFallback };
}

function applyParsedToForm(parsed, formEl) {
  return applyReceiptFields(parsed, formEl);
}

/* 자동으로 채운 항목 이름 — 날짜·시간은 '일시'로 묶어 보여 준다 */
function receiptFilledText(keys) {
  const set = new Set(keys);
  const parts = [];
  if (set.has('title')) parts.push('공연명');
  if (set.has('date') && set.has('time')) parts.push('일시');
  else {
    if (set.has('date')) parts.push('날짜');
    if (set.has('time')) parts.push('시간');
  }
  for (const key of ['venue', 'seat', 'vendor', 'ticketType', 'coupon', 'price', 'bookingNo', 'booker', 'bookerPhone4']) {
    if (set.has(key)) parts.push(OCR_FIELD_LABELS[key]);
  }
  return parts;
}

function receiptScanDoneText(keys, { ticketTypeFallback = false } = {}) {
  const parts = receiptFilledText(keys);
  if (!parts.length) return '';
  const tail = ticketTypeFallback
    ? ' 권종명은 내역서에서 구분하지 못해 ‘직접 입력’으로 적어 두었어요 — 칸을 누르면 바로 고쳐 쓸 수 있어요.'
    : '';
  return `✅ ${parts.join(' · ')} 자동 채움 — 틀린 부분만 고쳐서 저장해 주세요.${tail}`;
}

function ocrErrorMessage(err) {
  const msg = String((err && err.message) || '');
  if (/E413/i.test(msg)) return '사진 용량이 커서 읽지 못했어요. 조금 작게 찍거나 직접 입력해 주세요.';
  if (/E501|429|한도|rate/i.test(msg)) {
    return '무료 키의 요청 한도를 넘었어요. 잠시 뒤 다시 시도하거나 직접 입력해 주세요.';
  }
  if (/E5\d\d|apikey|api\s*key|unauthor|invalid|forbidden|403|401/i.test(msg)) {
    return '무료 키가 올바르지 않거나 한도를 넘었어요. 설정에서 키를 확인해 주세요. 직접 입력도 언제나 됩니다.';
  }
  if (/abort|timeout|시간/i.test(msg)) return '읽는 데 시간이 너무 오래 걸렸어요. 직접 입력해 주세요.';
  if (/failed to fetch|network|load failed|cors/i.test(msg)) return 'OCR 서버에 닿지 못했어요(오프라인일 수 있어요). 직접 입력해 주세요.';
  return '내역서를 읽지 못했어요. 직접 입력해 주세요.';
}

/* OCR.space 무료 키는 파일 1MB까지 — 그 아래로 맞추되 가로 폭은 지킨다 */
const OCR_IMAGE_LIMIT = 950 * 1024;
const OCR_UPLOAD_OPTS = { maxW: 2400, quality: 0.9, maxBytes: OCR_IMAGE_LIMIT, minWidth: 1000, minQuality: 0.5 };

/* OCR에 보낼 이미지: 원본이 한도 안이면 원본 그대로(가장 잘 읽힌다),
   넘치면 원본에서 다시 줄인다 — 이미 줄인 사진을 또 줄이지 않는다. */
async function blobForOcr(blob) {
  const src = (blob && blob.sourceFile) || blob;
  if (!src) return null;
  if (src.size <= OCR_IMAGE_LIMIT) return src;
  return compressImageFile(src, OCR_UPLOAD_OPTS);
}

async function ocrSpaceParse(blob, key) {
  const upload = await blobForOcr(blob);
  if (!upload) throw new Error('내역서 사진을 열지 못했어요.');
  const body = new FormData();
  body.append('apikey', key);
  body.append('language', 'kor');
  body.append('isOverlayRequired', 'false');
  body.append('detectOrientation', 'true');
  body.append('scale', 'true');
  body.append('OCREngine', '2');
  /* isTable: 라벨과 값을 한 줄씩 짝지어 돌려준다 — 예매자명·공연장·좌석처럼
     라벨과 값이 위아래로 갈라지던 내역서가 이 값으로 크게 좋아졌다(2026-12-14 검증). */
  body.append('isTable', 'true');
  body.append('file', upload, 'receipt.jpg');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  let res;
  try {
    res = await fetch('https://api.ocr.space/parse/image', { method: 'POST', body, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
  return readOcrResponse(res);
}

/* OCR.space 응답 해석 — 사진 업로드와 이미지 주소(`parse/imageurl`)가 함께 쓴다. */
async function readOcrResponse(res) {
  if (res.status === 429) throw new Error('E501: 분당/월 요청 한도 초과');
  if (res.status === 413) throw new Error('E413: 파일 용량 초과');
  if (!res.ok) throw new Error(`OCR 서버 응답 ${res.status}`);
  const json = await res.json();
  if (json.IsErroredOnProcessing) {
    const msg = Array.isArray(json.ErrorMessage) ? json.ErrorMessage[0] : json.ErrorMessage;
    throw new Error(msg || 'OCR 처리에 실패했어요.');
  }
  return (json.ParsedResults || []).map((r) => r.ParsedText || '').join('\n');
}

async function runReceiptOcr(blob, formEl, { onDone = null } = {}) {
  const box = $('#ocrScan', formEl);
  if (!box || !blob) { if (onDone) onDone(); return []; }
  const key = state.settings['ocr.key'] || await db.settingGet('ocr.key', '');
  if (!key) { setScan(box, 'hide'); if (onDone) onDone(); return []; }
  setScan(box, 'loading', '⏳ 내역서에서 공연명·일시·좌석·금액을 읽는 중…');
  try { box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_) { /* noop */ }
  let filled = [];
  try {
    const text = await ocrSpaceParse(blob, key);
    const parsed = parseReceiptText(text);
    const result = applyParsedToForm(parsed, formEl);
    filled = result.filled;
    const found = Array.isArray(parsed.found) ? parsed.found : [];
    const doneText = receiptScanDoneText(filled, result);
    if (doneText) {
      setScan(box, 'done', doneText);
      toast(`${receiptFilledText(filled).join('·')} 자동 입력`, '🧾');
    } else if (found.length) {
      /* 112차 — 내역서에서 항목은 읽었지만 이미 적힌 값과 같거나 채워 둔 칸이라 그대로 둔 경우.
         이때 '채울 항목을 찾지 못했어요'라고 하면 오해를 부른다. */
      setScan(box, 'done', `✅ ${receiptFilledText(found).join(' · ')} 항목을 읽었어요 — 이미 적힌 값과 같거나 직접 채워 둔 칸은 그대로 두었어요.`);
      toast(`${receiptFilledText(found).join('·')} 인식`, '🧾');
    } else if (text.trim()) {
      setScan(box, 'fail', '글자는 읽었지만 채울 항목을 찾지 못했어요. 직접 입력해 주세요.');
    } else {
      setScan(box, 'fail', '내역서에서 글자를 찾지 못했어요. 사진을 밝게 다시 찍거나 직접 입력해 주세요.');
    }
  } catch (err) {
    console.warn('[OCR]', err);
    setScan(box, 'fail', ocrErrorMessage(err));
  } finally {
    if (onDone) onDone();
  }
  return filled;
}

/* ── OCR 무료 키 튜토리얼 ────────────────────────────────────────── */
let ocrTutorialWaiter = null;

/* 튜토리얼을 띄우고, 키를 저장했는지(또는 건너뛰었는지)를 기다린다. */
function askOcrKey({ skipLabel = null } = {}) {
  return new Promise((resolve) => {
    ocrTutorialWaiter = resolve;
    openOcrTutorial({ skipLabel });
  });
}

function resolveOcrTutorial(hasKey) {
  if (!ocrTutorialWaiter) return;
  const done = ocrTutorialWaiter;
  ocrTutorialWaiter = null;
  done(!!hasKey);
}

async function maybeShowOcrTutorial() {
  try {
    const key = state.settings['ocr.key'] || await db.settingGet('ocr.key', '');
    const seen = await db.settingGet('ocr.tutorialSeen', false);
    if (key || seen) return;
    openOcrTutorial();
  } catch (err) {
    console.error(err);
  }
}

function openOcrTutorial({ skipLabel = null } = {}) {
  els.ocrKeyInput.value = '';
  els.ocrStatus.hidden = true;
  els.ocrStatus.classList.remove('err');
  $('#btnOcrSkip').textContent = skipLabel || '건너뛰고 직접 입력';
  els.ocrOverlay.hidden = false;
  lockScroll();
  requestAnimationFrame(() => els.ocrKeyInput.focus({ preventScroll: true }));
}

function closeOcrTutorial() {
  els.ocrOverlay.hidden = true;
  $('#btnOcrSkip').textContent = '건너뛰고 직접 입력';
  lockScroll();
  resolveOcrTutorial(!!state.settings['ocr.key']);
}

function normalizeOcrKey(value) {
  return String(value || '').replace(/^\s*ocrspace\s*:/i, '').trim();
}

async function saveOcrKeyFromTutorial() {
  const raw = normalizeOcrKey(els.ocrKeyInput.value);
  if (!raw) {
    els.ocrStatus.hidden = false;
    els.ocrStatus.classList.add('err');
    els.ocrStatus.textContent = '키를 붙여넣거나, 아래에서 ‘건너뛰고 직접 입력’을 눌러 주세요.';
    return;
  }
  await db.settingSet('ocr.key', raw);
  await db.settingSet('ocr.tutorialSeen', true);
  await db.settingSet('ocr.savedAt', new Date().toISOString());
  state.settings = await db.settingsAll();
  closeOcrTutorial();
  toast('무료 키를 저장했어요. 이제 내역서를 자동으로 읽어요.', '🔑');
  const pending = state.ocrPending;
  state.ocrPending = null;
  if (pending && pending.blob && pending.formEl && document.body.contains(pending.formEl)) {
    runReceiptOcr(pending.blob, pending.formEl, { onDone: pending.onDone || null });
  }
}

function skipOcrTutorial() {
  const waiting = !!ocrTutorialWaiter;
  db.settingSet('ocr.tutorialSeen', true)
    .then(() => db.settingsAll())
    .then((s) => { state.settings = s; })
    .catch(() => {});
  closeOcrTutorial();
  if (waiting) toast('키 없이 사진만 붙일게요. 일시·금액은 직접 입력해 주세요.', '📎');
  else toast('직접 입력으로 진행할게요. 키는 설정에서 언제든 넣을 수 있어요.', '✏️');
}

/* ── 도장판 ───────────────────────────────────────────────────────── */
/* 94차 — 도장판 적립 규칙
   · board.slotRule = 'show'(기본) | 'none'  (95차 — 'day'(같은 날짜 1개) 제거, 옛 값은 'show' 로 읽는다)
       'show' 같은 회차(날짜+시간)는 기본 1개만 자동 적립
       'none' 제한 없음
   · record.stampEntries = 좌석마다 [{ seat, mode:'auto'|'stamp'|'exclude', count, boardId, carry:[] }]
       mode 'auto'    기본(규칙을 따름)
       mode 'stamp'   사용자가 적립을 켠 좌석(규칙 예외)
       mode 'exclude' 제외(교환·나눔·미적립)
       count          1~20 (2=더블·3=트리플·4=쿼드 …)
       boardId        주 도장판('' = 자동)
       carry          주 도장판이 모자랄 때 이어 적립할 도장판 id 목록
   · 빈 칸 부족으로 남는 도장은 기존 다른 도장판에 자동으로 붓지 않고
     ‘이월 대기’로 둔 뒤, 새 도장판을 발급(copyBoardEmpty)하거나 사용자가 고른 기존 도장판으로 이어 적립한다.
   · 기존 데이터 호환: board.assigned(회차→도장판) · board.skip(자동 제외)은 그대로 읽는다. */

const STAMP_RULES = ['show', 'none'];
let stampPlanCache = null;
/* 104차 — 도장판 탭 상단 가로 슬라이딩 필터: '' = 전체, 그 외 = 작품 묶음 key */
let stampFilterKey = '';

function stampRuleOf(board) {
  const r = board && board.slotRule;
  /* 95차 — 옛 저장값 'day' 등 'none' 이 아닌 값은 모두 'show'(같은 회차 1개)로 읽는다 */
  return r === 'none' ? 'none' : 'show';
}

function stampRuleLabel(rule) {
  return rule === 'none' ? '제한 없음' : '같은 회차 1개';
}

function stampWhenKey(rec) {
  const t = String((rec && rec.time) || '').trim();
  return `${String((rec && rec.date) || '')}|${/^\d{1,2}:\d{2}/.test(t) ? t.slice(0, 5).padStart(5, '0') : t}`;
}

function stampSeatsOf(rec) {
  const items = seatItemsOf(rec);
  if (items.length) {
    return items.map((it, i) => ({ idx: i, seat: String(it.seat || '').trim() || `좌석 ${i + 1}` }));
  }
  return [{ idx: 0, seat: String((rec && rec.seat) || '').trim() || '좌석 1' }];
}

/* ── 188차 — 도장칸 `D` / `N` / `MD` 표기 ────────────────────────────
   혜영 님 확정 규칙(하루 2회차 이상인 날에만):
     · 22:00 이후 시작 야간 회차 → `MD`
     · 그 밖의 회차 중 가장 이른 회차 → `D`, 나머지(늦은) 회차 → `N`
     · 하루 1회차뿐인 날 · 시각이 비어 있는 기록 → 표시 없음(날짜만)
   판별 목록은 공용 DB(show.performances)의 같은 날짜 회차 시각을 시각 순으로.
   공용 DB 회차가 없는 수동 기록이면 내 state.records 의 같은 작품·같은 날짜 시각으로. */
const STAMP_DN_LATE = '22:00';

function stampSessionTimesFor(rec) {
  const date = String((rec && rec.date) || '');
  if (!date) return [];
  const show = showFor(rec);
  let times = [];
  if (show && Array.isArray(show.performances)) {
    for (const p of show.performances) {
      if (!p || p.date !== date) continue;
      const t = normTime(p.time);
      if (t) times.push(t);
    }
  }
  if (!times.length) {
    const refId = recordShowId(rec);
    const title = String((rec && rec.showTitle) || '').trim().toLowerCase();
    for (const r of state.records) {
      if (!r || r.date !== date) continue;
      const t = normTime(r.time);
      if (!t) continue;
      const same = refId ? recordShowId(r) === refId : (!!title && String(r.showTitle || '').trim().toLowerCase() === title);
      if (same) times.push(t);
    }
  }
  return Array.from(new Set(times)).sort();
}

/* 이 회차가 낮(D)·밤(N)·야간(MD) 중 무엇인지 — 해당 없으면 '' */
function stampSessionDnLabel(rec) {
  const t = normTime(rec && rec.time);
  if (!t) return '';
  const times = stampSessionTimesFor(rec).slice();
  if (!times.includes(t)) times.push(t);
  const uniq = Array.from(new Set(times)).sort();
  if (uniq.length < 2) return '';
  if (t >= STAMP_DN_LATE) return 'MD';
  const daytime = uniq.filter((x) => x < STAMP_DN_LATE);
  if (!daytime.length) return '';
  return t === daytime[0] ? 'D' : 'N';
}

/* 도장칸 라벨 — `12/12` · `12/12 D` · `12/31 MD` (시각이 비면 날짜만) */
function stampSlotDateLabel(date, dn = '') {
  const d = fmtDateSlash(date);
  if (!d) return '';
  return dn ? `${d} ${dn}` : d;
}

/* ── 188차 — 도장·혜택 ‘교환’ — 도장판 전용 exchangeStamps ───────────
   실제 관극 기록(state.records)·결제 금액·지출 통계·좌석표에는 절대 섞지 않고
   도장판에만 `교환` 도장으로 따로 쌓는다. 백업(db.exportPayload)에도 boards 안에 포함된다.
     board.exchangeStamps = [{ id, date, slot: ''|'D'|'N'|'MD', note, createdAt,
       direction: 'in'|'out', targetType: 'stamp'|'board', tradeId, counterBoardId, counterShowTitle, giveCount, takeCount }]
   v3 · 43차 — 도장판 ↔ 도장 비대칭(N↔M) 맞교환.
     · direction 'out'(보냄) 기록은 내 도장판 빈 칸을 차지하지 않는다(슬롯은 'in' 만 채움).
     · 판 통째를 넘긴 도장판에는 board.tradedOut = { tradeId, date, note, toShowTitle, toBoardId, giveCount, takeCount, createdAt } 를 붙여
       카드에 `⇄ 교환으로 넘김` 배지를 띄운다(판 자체·관극 기록은 삭제하지 않음).
     · 같은 tradeId 로 보낸 쪽/받은 쪽 기록을 묶어 `거래 전체 삭제` 로 한꺼번에 정리한다. */
const EXCHANGE_SLOTS = ['', 'D', 'N', 'MD'];

function exchangeStampsOf(board) {
  const raw = board && Array.isArray(board.exchangeStamps) ? board.exchangeStamps : [];
  const out = [];
  for (const it of raw) {
    if (!it || typeof it !== 'object') continue;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(it.date || '')) ? String(it.date) : '';
    const slotRaw = String(it.slot || '');
    const slot = EXCHANGE_SLOTS.includes(slotRaw) ? slotRaw : '';
    const item = {
      id: String(it.id || '').trim() || `ex-${out.length + 1}`,
      date,
      slot,
      note: String(it.note || '').trim().slice(0, 80),
      createdAt: String(it.createdAt || ''),
      direction: it.direction === 'out' ? 'out' : 'in',
      targetType: it.targetType === 'board' ? 'board' : 'stamp',
    };
    const tradeId = String(it.tradeId || '').trim().slice(0, 60);
    if (tradeId) item.tradeId = tradeId;
    const counterBoardId = String(it.counterBoardId || '').trim().slice(0, 60);
    if (counterBoardId) item.counterBoardId = counterBoardId;
    const counterShowTitle = String(it.counterShowTitle || '').trim().slice(0, 80);
    if (counterShowTitle) item.counterShowTitle = counterShowTitle;
    if (it.giveCount != null && it.giveCount !== '' && Number.isFinite(Number(it.giveCount))) item.giveCount = clamp(it.giveCount, 0, 99);
    if (it.takeCount != null && it.takeCount !== '' && Number.isFinite(Number(it.takeCount))) item.takeCount = clamp(it.takeCount, 0, 99);
    out.push(item);
  }
  return out;
}

/* 받은(적립) 교환 도장만 — 보낸(out) 기록은 빈 칸을 차지하지 않는다 */
function exchangeInStampsOf(board) {
  return exchangeStampsOf(board).filter((x) => x.direction !== 'out');
}

function boardTradedOutOf(board) {
  const t = board && board.tradedOut;
  if (!t || typeof t !== 'object') return null;
  const tradeId = String(t.tradeId || '').trim().slice(0, 60);
  if (!tradeId) return null;
  return {
    tradeId,
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(t.date || '')) ? String(t.date) : '',
    note: String(t.note || '').trim().slice(0, 80),
    toShowTitle: String(t.toShowTitle || '').trim().slice(0, 80),
    toBoardId: String(t.toBoardId || '').trim().slice(0, 60),
    giveCount: clamp(t.giveCount, 0, 99),
    takeCount: clamp(t.takeCount, 0, 99),
    createdAt: String(t.createdAt || ''),
  };
}

function exchangeStampSort(a, b) {
  return String(a.date || '9999-99-99').localeCompare(String(b.date || '9999-99-99'))
    || String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
    || String(a.id || '').localeCompare(String(b.id || ''));
}

async function saveExchangeStamps(boardId, list) {
  const board = state.stamps.find((b) => b.id === boardId);
  if (!board) return null;
  const cleaned = exchangeStampsOf({ exchangeStamps: list });
  const nextBoard = { ...board, exchangeStamps: cleaned, updatedAt: new Date().toISOString() };
  await db.put('stamps', nextBoard);
  state.stamps = state.stamps.map((b) => (b.id === boardId ? nextBoard : b));
  stampPlanCache = null;
  return nextBoard;
}

/* 도장칸이 채워졌나 — 실제 도장 또는 교환 도장 */
function slotFilled(slot) {
  return !!(slot && (slot.rec || slot.exchange));
}

/* ⇄ 교환 도장 추가·수정 모달 — 방향(받음/보냄) + 날짜 + 회차 구분(없음/D/N/MD) + 교환 메모 */
function openExchangeSheet(boardId, exId = '') {
  const board = state.stamps.find((b) => b.id === boardId);
  if (!board) return;
  const list = exchangeStampsOf(board);
  const cur = exId ? list.find((x) => x.id === exId) : null;
  if (exId && !cur) { toast('교환 도장을 찾지 못했어요.', '⚠️'); return; }
  /* v3 · 42차 — tradeId 로 묶인 맞교환 거래는 단건 편집 대신 거래 상세(전체 삭제)로 */
  if (cur && cur.tradeId) { openTradeDetailSheet(cur.tradeId); return; }
  let slotVal = cur ? cur.slot : '';
  let dirVal = cur ? cur.direction : 'in';
  const label = boardDisplayLabels(stampBoardsForShow(board.showId, board.showTitle || '')).get(board.id) || board.title || '도장판';
  const dateLbl = () => (dirVal === 'out' ? '도장 보낸 날짜' : '도장 받은 날짜');
  openModal({
    title: cur ? '⇄ 교환 도장 수정' : '⇄ 교환 도장 추가',
    body: `
      <p class="set-note"><b>${esc(label)}</b>에 <b>교환</b> 도장으로 따로 쌓아요. 실제 관극 기록·결제 금액·지출 통계·좌석표에는 들어가지 않아요.</p>
      <div class="form ex-form">
        <div class="field">
          <label>방향</label>
          <div class="ex-slot-chips" role="group" aria-label="교환 방향">
            <button type="button" class="ex-chip${dirVal === 'in' ? ' is-on' : ''}" data-ex-dir="in" aria-pressed="${dirVal === 'in' ? 'true' : 'false'}">⇄ 받음</button>
            <button type="button" class="ex-chip${dirVal === 'out' ? ' is-on' : ''}" data-ex-dir="out" aria-pressed="${dirVal === 'out' ? 'true' : 'false'}">⇄ 보냄</button>
          </div>
          <p class="field-hint" id="exDirHint">${dirVal === 'out' ? '보낸 도장은 빈 칸을 차지하지 않고 `⇄ 넘김`으로 목록에만 남아요.' : '받은 도장은 빈 칸에 `교환` 도장으로 채워져요.'}</p>
        </div>
        <div class="field">
          <label for="exDate" id="exDateLbl">${dateLbl()}</label>
          <input type="date" id="exDate" value="${esc(cur && cur.date ? cur.date : todayISO())}">
        </div>
        <div class="field">
          <label>회차 구분</label>
          <div class="ex-slot-chips" role="group" aria-label="회차 구분">
            ${EXCHANGE_SLOTS.map((v) => `<button type="button" class="ex-chip${slotVal === v ? ' is-on' : ''}" data-ex-slot="${v}" aria-pressed="${slotVal === v ? 'true' : 'false'}">${v || '없음'}</button>`).join('')}
          </div>
        </div>
        <div class="field">
          <label for="exNote">교환 메모</label>
          <input type="text" id="exNote" maxlength="80" value="${esc(cur ? cur.note : '')}" placeholder="예: 12/12 N 도장과 교환 · 윌삼 엽서와 교환">
        </div>
      </div>`,
    foot: `${cur ? '<button type="button" class="btn danger-soft" data-act="exdel">삭제</button>' : ''}
      <button type="button" class="btn ghost" data-act="cancel">취소</button>
      <button type="button" class="btn primary" data-act="save">저장</button>`,
    onMount: ({ bodyEl, footEl }) => {
      bodyEl.querySelectorAll('[data-ex-slot]').forEach((btn) => {
        btn.addEventListener('click', () => {
          slotVal = btn.dataset.exSlot || '';
          bodyEl.querySelectorAll('[data-ex-slot]').forEach((x) => {
            const on = x === btn;
            x.classList.toggle('is-on', on);
            x.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
        });
      });
      bodyEl.querySelectorAll('[data-ex-dir]').forEach((btn) => {
        btn.addEventListener('click', () => {
          dirVal = btn.dataset.exDir === 'out' ? 'out' : 'in';
          bodyEl.querySelectorAll('[data-ex-dir]').forEach((x) => {
            const on = x === btn;
            x.classList.toggle('is-on', on);
            x.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
          const lbl = $('#exDateLbl', bodyEl);
          if (lbl) lbl.textContent = dateLbl();
          const hint = $('#exDirHint', bodyEl);
          if (hint) hint.textContent = dirVal === 'out' ? '보낸 도장은 빈 칸을 차지하지 않고 `⇄ 넘김`으로 목록에만 남아요.' : '받은 도장은 빈 칸에 `교환` 도장으로 채워져요.';
        });
      });
      footEl.querySelector('[data-act="cancel"]').addEventListener('click', closeModal);
      const delBtn = footEl.querySelector('[data-act="exdel"]');
      if (delBtn) delBtn.addEventListener('click', async () => {
        delBtn.disabled = true;
        try {
          await saveExchangeStamps(boardId, list.filter((x) => x.id !== cur.id));
          closeModal();
          renderAll();
          toast('교환 도장을 지웠어요.', '🗑️');
        } catch (err) {
          console.error(err);
          toast('교환 도장을 지우지 못했어요.', '⚠️');
          delBtn.disabled = false;
        }
      });
      footEl.querySelector('[data-act="save"]').addEventListener('click', async (ev) => {
        const btn = ev.currentTarget;
        const date = String(($('#exDate', bodyEl) || {}).value || '').trim();
        const note = String(($('#exNote', bodyEl) || {}).value || '').trim().slice(0, 80);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
          toast('도장 받은 날짜를 골라 주세요.', '📅');
          return;
        }
        const now = new Date().toISOString();
        const next = cur
          ? list.map((x) => (x.id === cur.id ? { ...x, date, slot: slotVal, note, direction: dirVal } : x))
          : [...list, { id: newId('ex'), date, slot: slotVal, note, createdAt: now, direction: dirVal, targetType: 'stamp' }];
        btn.disabled = true;
        try {
          await saveExchangeStamps(boardId, next);
          closeModal();
          renderAll();
          toast(cur ? '교환 도장을 수정했어요.' : (dirVal === 'out' ? '보낸 도장을 기록했어요.' : '교환 도장을 추가했어요.'), '⇄');
        } catch (err) {
          console.error(err);
          toast('교환 도장을 저장하지 못했어요.', '⚠️');
          btn.disabled = false;
        }
      });
    },
  });
}

/* ── v3 · 43차 — 도장판 ↔ 도장 비대칭(N↔M) 맞교환 ───────────────────
   보낸 수 N 과 받은 수 M 은 서로 독립(3 ↔ 1 · 1 ↔ 2 · 판 1장 ↔ 도장 2개 …).
   저장 한 번으로 보내는 판에 out 기록(+통째면 tradedOut), 받는 판에 M개의 in 교환 도장을
   같은 tradeId 로 묶어 남긴다. 실제 관극 기록·지출·좌석표는 절대 바꾸지 않는다. */
function exchangeTradeRatioText(ex) {
  if (!ex || ex.giveCount == null || ex.takeCount == null) return '';
  return `보냄 ${ex.giveCount} ↔ 받음 ${ex.takeCount}${ex.counterShowTitle ? ` (${ex.counterShowTitle})` : ''}`;
}

function exchangeTradeInfo(tradeId) {
  const info = { tradeId, outList: [], inList: [], outBoard: null, inBoard: null };
  if (!tradeId) return info;
  for (const b of state.stamps) {
    for (const ex of exchangeStampsOf(b)) {
      if (ex.tradeId !== tradeId) continue;
      if (ex.direction === 'out') {
        info.outList.push({ board: b, ex });
        if (!info.outBoard) info.outBoard = b;
      } else {
        info.inList.push({ board: b, ex });
        if (!info.inBoard) info.inBoard = b;
      }
    }
  }
  return info;
}

function exchangeTradeBoardLabel(board, fallbackTitle = '') {
  if (!board) return fallbackTitle || '도장판';
  const label = boardDisplayLabels(stampBoardsForShow(board.showId, board.showTitle || '')).get(board.id) || board.title || '도장판';
  return board.showTitle ? `${board.showTitle} · ${label}` : label;
}

/* 거래 전체 삭제 — 같은 tradeId 의 exchangeStamps(양쪽) + tradedOut 을 한꺼번에 정리 */
async function deleteExchangeTrade(tradeId) {
  const tid = String(tradeId || '').trim();
  if (!tid) return 0;
  let changed = 0;
  for (const b of state.stamps.slice()) {
    const before = exchangeStampsOf(b);
    const after = before.filter((x) => x.tradeId !== tid);
    const hasTraded = !!(b.tradedOut && String(b.tradedOut.tradeId || '') === tid);
    if (after.length === before.length && !hasTraded) continue;
    const next = { ...b, exchangeStamps: after, updatedAt: new Date().toISOString() };
    if (hasTraded) delete next.tradedOut;
    await db.put('stamps', next);
    changed += 1;
  }
  if (changed) {
    stampPlanCache = null;
    await loadAll();
  }
  return changed;
}

/* 맞교환 거래 상세 — 양쪽(보낸 판·받은 판)과 비율, `거래 전체 삭제` 버튼 */
function openTradeDetailSheet(tradeId) {
  const tid = String(tradeId || '').trim();
  if (!tid) return;
  const info = exchangeTradeInfo(tid);
  const outEntry = info.outList[0] ? info.outList[0].ex : null;
  const inEntry = info.inList[0] ? info.inList[0].ex : null;
  const ref = outEntry || inEntry;
  if (!ref) { toast('맞교환 거래를 찾지 못했어요.', '⚠️'); return; }
  const giveCount = ref.giveCount != null ? ref.giveCount : (outEntry ? 1 : 0);
  const takeCount = ref.takeCount != null ? ref.takeCount : info.inList.length;
  const isBoardGive = !!(outEntry && outEntry.targetType === 'board');
  const outBoard = info.outBoard;
  const inBoard = info.inBoard
    || (outEntry && outEntry.counterBoardId ? state.stamps.find((b) => b.id === outEntry.counterBoardId) : null);
  const fromLabel = outBoard
    ? exchangeTradeBoardLabel(outBoard)
    : (inEntry && inEntry.counterShowTitle ? inEntry.counterShowTitle : '보낸 도장판');
  const toLabel = inBoard
    ? exchangeTradeBoardLabel(inBoard)
    : (outEntry && outEntry.counterShowTitle ? outEntry.counterShowTitle : '받은 도장판');
  const dateTxt = stampSlotDateLabel(ref.date, ref.slot) || '날짜 미정';
  openModal({
    title: '⇄ 맞교환 거래',
    body: `
      <div class="tw-preview">⇄ 보냄 ${giveCount} ↔ 받음 ${takeCount}</div>
      <div class="tw-detail tw-form ex-form">
        <div class="tw-detail-row"><span class="k">보낸 쪽 (나)</span><span class="v"><b>${esc(fromLabel)}</b> · ${isBoardGive ? '도장판 통째 1장' : `도장 ${giveCount}개`}</span></div>
        <div class="tw-detail-row"><span class="k">받은 쪽 (상대)</span><span class="v"><b>${esc(toLabel)}</b> · 도장 ${takeCount}개</span></div>
        <div class="tw-detail-row"><span class="k">날짜</span><span class="v">${esc(dateTxt)}</span></div>
        ${ref.note ? `<div class="tw-detail-row"><span class="k">메모</span><span class="v">${esc(ref.note)}</span></div>` : ''}
      </div>
      <p class="set-note" style="margin-top:10px">이 거래로 바뀌는 것은 도장판의 교환 표시뿐이에요. 실제 관극 기록·결제 금액·지출 통계·좌석표는 바뀌지 않아요.</p>`,
    foot: '<button type="button" class="btn danger-soft" data-act="tdel">거래 전체 삭제</button>'
      + '<button type="button" class="btn ghost" data-act="cancel">닫기</button>',
    onMount: ({ footEl }) => {
      footEl.querySelector('[data-act="cancel"]').addEventListener('click', closeModal);
      footEl.querySelector('[data-act="tdel"]').addEventListener('click', () => {
        confirmDialog({
          title: '맞교환 거래를 전체 취소할까요?',
          message: `보낸 쪽의 <b>${isBoardGive ? '⇄ 교환으로 넘김 표시와 ' : ''}넘김 기록</b>과 받는 쪽에 적립된 교환 도장 <b>${takeCount}개</b>가 함께 지워져요.`
            + '<br><br>실제 관극 기록·결제 금액·지출 통계·좌석표는 그대로 남아요.',
          confirmLabel: '전체 삭제',
          danger: true,
          onConfirm: async () => {
            try {
              await deleteExchangeTrade(tid);
              closeModal();
              renderAll();
              toast('맞교환 거래를 전체 취소했어요.', '🗑️');
            } catch (err) {
              console.error(err);
              toast('맞교환 거래를 지우지 못했어요.', '⚠️');
            }
          },
        });
      });
    },
  });
}

/* ⇄ 도장판 ↔ 도장 맞교환 만들기 모달 (보내는 판 boardId 에서 시작) */
function openExchangeTradeSheet(boardId) {
  const sendBoard = state.stamps.find((b) => b.id === boardId);
  if (!sendBoard) return;
  const sendLabel = boardDisplayLabels(stampBoardsForShow(sendBoard.showId, sendBoard.showTitle || '')).get(sendBoard.id) || sendBoard.title || '도장판';
  const slotsMap = allBoardSlots();
  const sendSlots = slotsMap.get(sendBoard.id) || [];
  const sendFilled = sendSlots.filter(slotFilled).length;
  const sendTraded = boardTradedOutOf(sendBoard);
  /* 받을 후보 — 보내는 판을 뺀 모든 도장판 */
  const others = state.stamps.filter((b) => b.id !== sendBoard.id).slice()
    .sort((a, b) => String(a.showTitle || '').localeCompare(String(b.showTitle || ''), 'ko')
      || String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  const labelByShow = new Map();
  for (const b of others) {
    const key = boardShowKey(b) || '';
    if (!labelByShow.has(key)) {
      labelByShow.set(key, boardDisplayLabels(others.filter((x) => (boardShowKey(x) || '') === key)));
    }
  }
  const optionsHtml = others.map((b) => {
    const lbl = (labelByShow.get(boardShowKey(b) || '') || new Map()).get(b.id) || b.title || '도장판';
    const os = slotsMap.get(b.id) || [];
    const f = os.filter(slotFilled).length;
    const t = os.length || Math.max(1, Number(b.slots) || DEFAULT_SLOTS);
    return `<option value="${esc(b.id)}">${esc(b.showTitle || '작품')} · ${esc(lbl)} (${f}/${t})</option>`;
  }).join('');
  const defGive = sendFilled > 0 ? sendFilled : 1;
  let giveType = 'stamp';
  let slotVal = '';
  let giveN = defGive;
  let takeM = 1;
  openModal({
    title: '⇄ 도장판 ↔ 도장 맞교환',
    body: `
      <p class="set-note">도장판과 도장을 서로 맞바꾼 기록이에요. 보낸 수와 받은 수가 달라도(예: 3 ↔ 1 · 판 1장 ↔ 도장 2개) 그대로 기록할 수 있어요. 실제 관극 기록·결제 금액·지출 통계·좌석표는 바뀌지 않아요.</p>
      <div class="form ex-form tw-form">
        <div class="field">
          <label>보낼 쪽 (나) · <b>${esc(sendLabel)}</b></label>
          <div class="tw-seg" role="group" aria-label="보낼 방식">
            <button type="button" class="ex-chip is-on" data-tw-give="stamp" aria-pressed="true">도장 N개</button>
            <button type="button" class="ex-chip" data-tw-give="board" aria-pressed="false">도장판 통째(1장)</button>
          </div>
          <div class="tw-row" id="twGiveRow">
            <label for="twGiveN" class="tw-inline-lbl">보낼 도장</label>
            <input type="number" id="twGiveN" min="0" max="30" inputmode="numeric" value="${defGive}" aria-label="보낼 도장 개수">
            <span class="tw-unit">개</span>
            <span class="tw-hint" id="twGiveHint">현재 적립 ${sendFilled}개</span>
          </div>
        </div>
        <div class="field">
          <label for="twToBoard">받을 쪽 (상대)</label>
          <select id="twToBoard" class="field-select">
            <option value="">도장판을 골라 주세요</option>
            ${optionsHtml}
            <option value="__new__">＋ 새 도장판 만들어 받기</option>
          </select>
          <div class="tw-newbox" id="twNewBox" hidden>
            <div class="field-row">
              <div class="field">
                <label for="twNewShow">새 작품명</label>
                <input type="text" id="twNewShow" autocomplete="off" spellcheck="false" maxlength="60" placeholder="작품명을 적어 주세요">
              </div>
              <div class="field">
                <label for="twNewSlots">도장 칸 수</label>
                <input type="number" id="twNewSlots" min="1" max="30" inputmode="numeric" value="${DEFAULT_SLOTS}">
              </div>
            </div>
          </div>
          <div class="tw-row">
            <label for="twTakeM" class="tw-inline-lbl">받을 도장</label>
            <input type="number" id="twTakeM" min="0" max="30" inputmode="numeric" value="1" aria-label="받을 도장 개수">
            <span class="tw-unit">개</span>
            <span class="tw-hint" id="twTakeHint"></span>
          </div>
        </div>
        <div class="tw-preview" id="twPreview" role="status" aria-live="polite">⇄ 보냄 ${defGive} ↔ 받음 1</div>
        <div class="field">
          <label for="twDate">교환 날짜</label>
          <input type="date" id="twDate" value="${todayISO()}">
        </div>
        <div class="field">
          <label>회차 구분</label>
          <div class="ex-slot-chips" role="group" aria-label="회차 구분">
            ${EXCHANGE_SLOTS.map((v) => `<button type="button" class="ex-chip${slotVal === v ? ' is-on' : ''}" data-tw-slot="${v}" aria-pressed="${slotVal === v ? 'true' : 'false'}">${v || '없음'}</button>`).join('')}
          </div>
        </div>
        <div class="field">
          <label for="twNote">메모</label>
          <input type="text" id="twNote" maxlength="80" placeholder="예: 윌삼 3개 ↔ 브넘 1개 · 엽서 교환">
        </div>
      </div>`,
    foot: '<button type="button" class="btn ghost" data-act="cancel">취소</button>'
      + '<button type="button" class="btn primary" data-act="save">맞교환 기록</button>',
    onMount: ({ bodyEl, footEl }) => {
      const toSel = $('#twToBoard', bodyEl);
      const newBox = $('#twNewBox', bodyEl);
      const giveRow = $('#twGiveRow', bodyEl);
      const giveInput = $('#twGiveN', bodyEl);
      const takeInput = $('#twTakeM', bodyEl);
      const giveHint = $('#twGiveHint', bodyEl);
      const takeHint = $('#twTakeHint', bodyEl);
      const preview = $('#twPreview', bodyEl);
      if (!others.length) {
        toSel.value = '__new__';
      }
      const readNums = () => {
        if (giveType === 'board') return { g: 1, m: clamp(takeInput ? takeInput.value : 1, 0, 30) };
        return { g: clamp(giveInput ? giveInput.value : 0, 0, 30), m: clamp(takeInput ? takeInput.value : 0, 0, 30) };
      };
      const toTitleNow = () => {
        const v = toSel ? toSel.value : '';
        if (v === '__new__') return (($('#twNewShow', bodyEl) || {}).value || '').trim();
        const b = state.stamps.find((x) => x.id === v);
        return b ? (b.showTitle || b.title || '도장판') : '';
      };
      const toEmptyNow = () => {
        const v = toSel ? toSel.value : '';
        if (v === '__new__') return clamp(($('#twNewSlots', bodyEl) || {}).value, 1, 30);
        const b = state.stamps.find((x) => x.id === v);
        if (!b) return null;
        const os = allBoardSlots().get(b.id) || [];
        return Math.max(0, (os.length || Math.max(1, Number(b.slots) || DEFAULT_SLOTS)) - os.filter(slotFilled).length);
      };
      const paint = () => {
        const v = toSel ? toSel.value : '';
        if (newBox) newBox.hidden = v !== '__new__';
        if (giveRow) giveRow.hidden = giveType === 'board';
        if (giveHint) giveHint.textContent = giveType === 'board' ? '도장판 통째 1장' : `현재 적립 ${sendFilled}개`;
        const nums = readNums();
        const title = toTitleNow();
        if (takeHint) {
          const empty = toEmptyNow();
          takeHint.textContent = empty == null ? '' : (v === '__new__' ? `새 도장판 ${empty}칸` : `빈 칸 ${empty}개`);
        }
        if (preview) {
          const ratio = `⇄ 보냄 ${nums.g} ↔ 받음 ${nums.m}${title ? ` (${title})` : ''}`;
          preview.textContent = giveType === 'board' ? `${ratio} · 도장판 통째` : ratio;
        }
      };
      bodyEl.querySelectorAll('[data-tw-give]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const next = btn.dataset.twGive === 'board' ? 'board' : 'stamp';
          if (next === 'board' && sendTraded) {
            toast('이미 `⇄ 교환으로 넘김`으로 표시된 도장판이에요. 먼저 기존 거래를 취소해 주세요.', '⚠️');
            return;
          }
          if (giveType === 'stamp' && giveInput) giveN = clamp(giveInput.value, 0, 30);
          giveType = next;
          bodyEl.querySelectorAll('[data-tw-give]').forEach((x) => {
            const on = x === btn;
            x.classList.toggle('is-on', on);
            x.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
          if (giveInput && giveType === 'stamp') giveInput.value = String(giveN);
          paint();
        });
      });
      bodyEl.querySelectorAll('[data-tw-slot]').forEach((btn) => {
        btn.addEventListener('click', () => {
          slotVal = btn.dataset.twSlot || '';
          bodyEl.querySelectorAll('[data-tw-slot]').forEach((x) => {
            const on = x === btn;
            x.classList.toggle('is-on', on);
            x.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
        });
      });
      [toSel, giveInput, takeInput, $('#twNewShow', bodyEl), $('#twNewSlots', bodyEl)].forEach((el) => {
        if (!el) return;
        el.addEventListener('input', paint);
        el.addEventListener('change', paint);
      });
      paint();
      footEl.querySelector('[data-act="cancel"]').addEventListener('click', closeModal);
      footEl.querySelector('[data-act="save"]').addEventListener('click', async (ev) => {
        const btn = ev.currentTarget;
        const date = String(($('#twDate', bodyEl) || {}).value || '').trim();
        const note = String(($('#twNote', bodyEl) || {}).value || '').trim().slice(0, 80);
        const toVal = toSel ? toSel.value : '';
        const nums = readNums();
        const giveCount = giveType === 'board' ? 1 : nums.g;
        const takeCount = nums.m;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('교환 날짜를 골라 주세요.', '📅'); return; }
        if (!toVal) { toast('받을 도장판을 골라 주세요.', '🎟️'); return; }
        if (giveType === 'board' && sendTraded) { toast('이미 `⇄ 교환으로 넘김`으로 표시된 도장판이에요.', '⚠️'); return; }
        if (giveCount <= 0 && takeCount <= 0) { toast('보내거나 받을 도장을 1개 이상 정해 주세요.', '⇄'); return; }
        let newShowTitle = '';
        let newSlots = clamp(($('#twNewSlots', bodyEl) || {}).value, 1, 30);
        if (toVal === '__new__') {
          newShowTitle = String(($('#twNewShow', bodyEl) || {}).value || '').trim();
          if (!newShowTitle) { toast('새 도장판의 작품명을 적어 주세요.', '🎭'); return; }
          if (takeCount <= 0 && giveType !== 'board') { /* 도장 0개여도 새 판은 만들 수 있음 */ }
        }
        btn.disabled = true;
        try {
          const now = new Date().toISOString();
          const tradeId = `tr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const freshSend = state.stamps.find((b) => b.id === sendBoard.id) || sendBoard;
          let toBoardRow = null;
          if (toVal === '__new__') {
            const show = await ensureShowForTitle(newShowTitle, {});
            toBoardRow = {
              id: newId('stamp'), showId: show.id, showTitle: show.title, title: `${show.title} 도장판`,
              slots: newSlots, slotRule: 'show', milestones: [], benefitUses: {}, used: [], usedCount: {},
              skip: [], assigned: [], image: null, exchangeStamps: [], createdAt: now, updatedAt: now,
            };
          } else {
            toBoardRow = state.stamps.find((b) => b.id === toVal);
            if (!toBoardRow) { toast('받을 도장판을 찾지 못했어요.', '⚠️'); btn.disabled = false; return; }
          }
          const toShowTitle = toBoardRow.showTitle || toBoardRow.title || '도장판';
          const sendShowTitle = freshSend.showTitle || freshSend.title || '도장판';
          const outEntry = {
            id: newId('ex'), date, slot: slotVal, note, createdAt: now,
            direction: 'out', targetType: giveType === 'board' ? 'board' : 'stamp', tradeId,
            counterBoardId: toBoardRow.id, counterShowTitle: toShowTitle, giveCount, takeCount,
          };
          const sendNext = { ...freshSend, exchangeStamps: [...exchangeStampsOf(freshSend), outEntry], updatedAt: now };
          if (giveType === 'board') {
            sendNext.tradedOut = { tradeId, date, note, toShowTitle, toBoardId: toBoardRow.id, giveCount, takeCount, createdAt: now };
          }
          const inEntries = Array.from({ length: takeCount }, () => ({
            id: newId('ex'), date, slot: slotVal, note, createdAt: now,
            direction: 'in', targetType: 'stamp', tradeId,
            counterBoardId: freshSend.id, counterShowTitle: sendShowTitle, giveCount, takeCount,
          }));
          const toNext = { ...toBoardRow, exchangeStamps: [...exchangeStampsOf(toBoardRow), ...inEntries], updatedAt: now };
          await db.put('stamps', toNext);
          await db.put('stamps', sendNext);
          stampPlanCache = null;
          await loadAll();
          closeModal();
          renderAll();
          toast(`⇄ 보냄 ${giveCount} ↔ 받음 ${takeCount} 맞교환을 기록했어요.`, '⇄');
        } catch (err) {
          console.error(err);
          toast('맞교환을 저장하지 못했어요.', '⚠️');
          btn.disabled = false;
        }
      });
    },
  });
}

/* ── 112차 — 도장 적립 배수 이벤트(더블·트리플·쿼드·N배·N개 적립) ─────
   공용 DB show.events 에서 도장 적립 배수 이벤트를 찾아, 그 이벤트가 걸린 회차
   (날짜·기간·회차 시간)면 자동 적립 수를 2/3/4… 로 올린다.
   사용자가 수동으로 바꾼 적립 수(mode 'stamp'·count)는 자동 배수가 덮어쓰지 않는다. */
const STAMP_MULT_NAMES = { 2: '더블', 3: '트리플', 4: '쿼드', 5: '펜타' };

function stampMultiplierFromText(text) {
  if (!text) return 0;
  let mult = 0;
  const take = (n) => {
    const k = Math.round(Number(n) || 0);
    if (k >= 2 && k <= 10) mult = Math.max(mult, k);
  };
  if (/더블\s*적립|적립\s*더블|더블적립/.test(text)) take(2);
  if (/트리플\s*적립|적립\s*트리플|트리플적립/.test(text)) take(3);
  if (/쿼드\s*적립|적립\s*쿼드|쿼드적립/.test(text)) take(4);
  if (/펜타\s*적립|적립\s*펜타|펜타적립/.test(text)) take(5);
  for (const m of text.matchAll(/(\d{1,2})\s*배\s*(?:적립|도장)/g)) take(m[1]);
  for (const m of text.matchAll(/(?:도장|스탬프|적립\s*카드)\s*(\d{1,2})\s*개/g)) take(m[1]);
  if (/(?:도장|스탬프)\s*\d{1,2}\s*개를?\s*추가로/.test(text)) take(2);
  return mult;
}

function stampEventMultiplierOf(ev) {
  if (!ev || typeof ev !== 'object') return 0;
  /* 제목의 배수를 먼저 믿는다 — 본문에는 조건부 보너스(`+1 적립권 사용 시 총 도장 3개`)가 섞여 있다 */
  const titleMult = stampMultiplierFromText(String(ev.title || ''));
  if (titleMult >= 2) return titleMult;
  const body = [ev.desc, ev.timeText].filter(Boolean).join(' ').replace(/총\s*도장\s*\d{1,2}\s*개/g, ' ');
  return stampMultiplierFromText(body);
}

/* 이벤트가 걸린 날짜·회차 시간 — `더블 적립 기간 12/30~12/31`, `12/25 14:00 회차` 같은 세부 조건을 읽는다 */
function stampEventWindowOf(ev) {
  const text = [ev.title, ev.desc, ev.timeText].filter(Boolean).join(' ');
  const dates = Array.isArray(ev.dates) ? ev.dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)) : [];
  let start = /^\d{4}-\d{2}-\d{2}$/.test(String(ev.dateStart || '')) ? ev.dateStart : (dates[0] || '');
  let end = /^\d{4}-\d{2}-\d{2}$/.test(String(ev.dateEnd || '')) ? ev.dateEnd : (dates[dates.length - 1] || '');
  let dateSet = dates.length ? new Set(dates) : null;
  const sub = text.match(/(?:더블|트리플|쿼드|펜타|(\d{1,2})\s*배)\s*적립\s*기간\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*[~\-–]\s*(\d{1,2})\s*\/\s*(\d{1,2})/);
  if (sub) {
    const year = Number(String(start || '').slice(0, 4)) || new Date().getFullYear();
    const mk = (mo, d, y) => `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    start = mk(Number(sub[2]), Number(sub[3]), year);
    end = mk(Number(sub[4]), Number(sub[5]), Number(sub[4]) < Number(sub[2]) ? year + 1 : year);
    dateSet = null;
  }
  const times = [];
  for (const m of text.matchAll(/(\d{1,2})\s*:\s*(\d{2})\s*(?:회차|공연)/g)) {
    times.push(`${pad2(Number(m[1]))}:${m[2]}`);
  }
  return { dates: dateSet, start, end, times };
}

function stampRecMatchesEvent(rec, win) {
  const date = String((rec && rec.date) || '');
  if (!date) return false;
  if (win.dates) { if (!win.dates.has(date)) return false; }
  else if (win.start && win.end) { if (date < win.start || date > win.end) return false; }
  else if (win.start && date !== win.start) return false;
  if (win.times.length) {
    const t = String((rec && rec.time) || '').slice(0, 5);
    if (!win.times.includes(t)) return false;
  }
  return true;
}

/* 이 회차에 적용되는 자동 적립 배수 — { count, label, eventTitle, eventId } */
function autoStampCountFor(show, rec) {
  const base = { count: 1, label: '', eventTitle: '', eventId: '' };
  if (!show || !rec || !rec.date) return base;
  const events = Array.isArray(show.events) ? show.events : [];
  let best = base;
  for (const ev of events) {
    const mult = stampEventMultiplierOf(ev);
    if (mult < 2) continue;
    if (!stampRecMatchesEvent(rec, stampEventWindowOf(ev))) continue;
    if (mult > best.count) {
      best = {
        count: mult,
        label: `${STAMP_MULT_NAMES[mult] || `${mult}배`} 적립 이벤트`,
        eventTitle: String(ev.title || ''),
        eventId: String(ev.id || ''),
      };
    }
  }
  return best;
}

function normalizeStampEntry(raw, seatText) {
  const e = raw && typeof raw === 'object' ? raw : {};
  let mode = e.mode;
  if (mode !== 'stamp' && mode !== 'exclude' && mode !== 'auto') {
    mode = e.skip === true || e.excluded === true ? 'exclude' : 'auto';
  }
  return {
    seat: String(e.seat != null ? e.seat : (seatText || '')).trim(),
    mode,
    count: Math.max(1, Math.min(20, Math.round(Number(e.count) || 1))),
    boardId: typeof e.boardId === 'string' ? e.boardId : '',
    carry: Array.isArray(e.carry) ? [...new Set(e.carry.filter((x) => typeof x === 'string' && x))] : [],
  };
}

function stampEntriesOf(rec) {
  const seats = stampSeatsOf(rec);
  const raw = Array.isArray(rec && rec.stampEntries) ? rec.stampEntries : [];
  return seats.map((s, i) => normalizeStampEntry(raw[i], s.seat));
}

/* 좌석이 바뀐 기록을 저장할 때 예전 좌석별 설정을 새 좌석 순서에 맞춘다 */
function remapStampEntriesForSeats(existing, seatItems) {
  const old = Array.isArray(existing && existing.stampEntries) ? existing.stampEntries : null;
  if (!old || !old.length) return undefined;
  const list = Array.isArray(seatItems) && seatItems.length ? seatItems : [{ seat: '' }];
  const seats = list.map((it, i) => String((it && it.seat) || '').trim() || `좌석 ${i + 1}`);
  const usedOld = new Set();
  return seats.map((seat, i) => {
    const key = db.normSeatKey(seat);
    let j = old.findIndex((e, k) => !usedOld.has(k) && e && db.normSeatKey(e.seat) === key);
    if (j < 0 && i < old.length && !usedOld.has(i)) j = i;
    if (j >= 0) { usedOld.add(j); return { ...normalizeStampEntry(old[j], seat), seat }; }
    return null;
  });
}

function boardSlotsFor(boardId) {
  const map = allBoardSlots();
  return map.get(boardId) || [];
}

/* 작품 참조(showId·작품명) 해석 — showId가 오래되어 없어졌으면 작품명(별칭 포함)으로 찾는다.
   백업 병합·공용 카탈로그 합침 뒤에도 도장판과 관극 기록이 같은 작품으로 묶이게. */
function showRefOf(showId, titleHint = '') {
  const byId = showId ? showById(showId) : null;
  if (byId) return byId;
  const hint = String(titleHint || '').trim();
  return hint ? cat.matchShowByTitle(state.shows, hint) : null;
}

function boardShowKey(board) {
  if (!board) return '';
  const resolved = showRefOf(board.showId, board.showTitle || board.title || '');
  if (resolved) return resolved.id;
  if (board.showId) return `id:${board.showId}`;
  return `title:${cat.normalizeTitle(board.showTitle || board.title || '')}`;
}

/* 이 관극 기록이 그 작품의 것인가 — showId가 달라도 정규화 작품명이 같으면 같은 작품으로 본다 */
function recordMatchesShowRef(r, showId, titleHint = '') {
  if (!r) return false;
  if (showId && recordShowId(r) === showId) return true;
  const show = showRefOf(showId, titleHint);
  if (show && recordShowId(r) === show.id) return true;
  const title = String(r.showTitle || '').trim();
  const wantTitle = (show && show.title) || String(titleHint || '').trim();
  if (!title || !wantTitle) return false;
  if (show) {
    const hit = cat.matchShowByTitle([show], title);
    if (hit && hit.id === show.id) return true;
  }
  const wantNorm = cat.normalizeTitle(wantTitle);
  if (wantNorm && cat.normalizeTitle(title) === wantNorm) return true;
  const wantLoose = cat.looseTitle(wantTitle);
  return Boolean(wantLoose && cat.looseTitle(title) === wantLoose);
}

/* 지난 실예매 회차 — 이 작품의 도장판들이 찍는 대상.
   94차 — 다른 기기와 병합돼 showId가 달라진 기록도 같은 정규화 작품명이면 포함한다.
   102차 — showId가 사라진 옛 도장판도 작품명(별칭 포함)으로 기록과 잇는다. */
function bookedPastRecords(showId, titleHint = '') {
  if (!showId && !titleHint) return [];
  return state.records
    .filter((r) => r.status === 'booked' && isShowTimeReached(r) && recordMatchesShowRef(r, showId, titleHint))
    .sort((a, b) => `${a.date}${a.time || ''}`.localeCompare(`${b.date}${b.time || ''}`));
}

/* 아직 도장이 찍히지 않은 이 작품의 일정 — 도장판 탭의 ‘관람 후 적립 예정 · 관람 예정’ 안내용.
   booked 인데 관람 시간 전이면 ‘관람 후 적립 예정’, planned 면 ‘관람 예정’이다. */
function pendingStampRecords(showId, titleHint = '') {
  const booked = [];
  const planned = [];
  if (!showId && !titleHint) return { booked, planned };
  for (const r of state.records) {
    if (!r || !r.date || !isMyRecord(r)) continue;
    if (!recordMatchesShowRef(r, showId, titleHint)) continue;
    if (r.status === 'booked') {
      if (!isShowTimeReached(r)) booked.push(r);
    } else if (r.status === 'planned') {
      planned.push(r);
    }
  }
  const cmp = (a, b) => `${a.date}${a.time || ''}`.localeCompare(`${b.date}${b.time || ''}`);
  return { booked: booked.sort(cmp), planned: planned.sort(cmp) };
}

/* 한 작품의 도장판들을 만든 순서대로 — showId가 오래되어 어긋난 도장판도 작품명으로 이어 찾는다 */
function stampBoardsForShow(showId, titleHint = '') {
  if (!showId && !titleHint) return [];
  const want = showRefOf(showId, titleHint);
  const wantKey = want ? want.id : (showId ? `id:${showId}` : `title:${cat.normalizeTitle(titleHint)}`);
  return state.stamps.filter((b) => {
    if (!b) return false;
    if (showId && b.showId === showId) return true;
    return boardShowKey(b) === wantKey;
  })
    .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
      || String(a.id).localeCompare(String(b.id)));
}

function stampBoardForShow(showId, titleHint = '') {
  return stampBoardsForShow(showId, titleHint)[0] || null;
}

/* 실예매 전환 직후 — 도장판에 무슨 일이 일어났는지 토스트로 알려 준다.
   (지난 회차는 바로 적립 / 아직 관람 전이면 관람 후 적립 예정 / 같은 회차 제한 / 만차) */
function stampConvertNotice(recId) {
  const rec = state.records.find((r) => r.id === recId);
  if (!rec) return { text: '실예매로 전환했어요. 달력에 컬러로 표시돼요.', icon: '🎫' };
  const boards = stampBoardsForShow(recordShowId(rec), rec.showTitle || '');
  if (!boards.length) return { text: '실예매로 전환했어요. 달력에 컬러로 표시돼요.', icon: '🎫' };
  const plan = computeStampPlan();
  const st = plan.statusByRec.get(recId);
  if (!st) return { text: '실예매로 전환했어요. 관람 시간이 지나면 도장판에 자동으로 찍혀요.', icon: '🎫' };
  const seats = st.seats || [];
  const placed = seats.reduce((n, s) => n + (Number(s.placed) || 0), 0);
  if (placed > 0) return { text: `실예매로 전환했어요 — 도장판에 ${placed}칸 적립했어요.`, icon: '🎟️' };
  if (seats.some((s) => s.state === 'excluded')) return { text: '실예매로 전환했어요. 이 회차는 제외로 표시되어 있어 도장은 찍지 않았어요.', icon: '🎫' };
  if (seats.some((s) => s.reason === 'rule-show')) return { text: '실예매로 전환했어요. 같은 회차 일정이 이미 있어 자동 적립은 건너뛰었어요.', icon: '🎫' };
  if (seats.some((s) => s.reason === 'full' || s.reason === 'overflow')) return { text: '실예매로 전환했어요. 도장판 칸이 부족해요 — 관극 카드에서 새 도장판을 발급해 이어 적립할 수 있어요.', icon: '🎫' };
  return { text: '실예매로 전환했어요. 달력에 컬러로 표시돼요.', icon: '🎫' };
}

/* 도장판이 여러 장이면 이름이 겹칠 수 있어(기본 이름이 `작품명 도장판`) 만든 순서를 붙여 구분한다 */
function boardDisplayLabels(boards) {
  const base = boards.map((b, i) => String(b.title || b.showTitle || '도장판').trim() || `도장판 ${i + 1}`);
  const count = new Map();
  base.forEach((t) => count.set(t, (count.get(t) || 0) + 1));
  const used = new Map();
  const out = new Map();
  boards.forEach((b, i) => {
    let label = base[i];
    if (count.get(label) > 1) {
      const n = (used.get(label) || 0) + 1;
      used.set(label, n);
      label = `${label} (${n}번째)`;
    }
    out.set(b.id, label);
  });
  return out;
}

/* 이 회차가 지금 어느 도장판에 찍혀 있는지 */
function currentBoardForRecord(recordId) {
  const rec = state.records.find((r) => r.id === recordId);
  if (!rec) return null;
  const boards = stampBoardsForShow(recordShowId(rec), rec.showTitle || '');
  if (!boards.length) return null;
  const slotsMap = allBoardSlots();
  return boards.find((b) => (slotsMap.get(b.id) || []).some((s) => s.rec && s.rec.id === recordId)) || null;
}

/* ── 도장판 칸 계산 ─────────────────────────────────────────────────
   한 작품(showId)의 도장판들에 지난 실예매 회차를 어떻게 찍을지 한 번에 계산한다.
   돌려주는 값
     · slotsByBoard : boardId → [{ n, rec, seatIdx, seat, part, partTotal }]
     · statusByRec  : recordId → { seats:[{ idx, seat, mode, count, placed, state, reason, boardIds }], carryPending }
   state가 바뀔 때마다 loadAll()이 stampPlanCache 를 비운다. */
function computeStampPlan() {
  if (stampPlanCache) return stampPlanCache;
  const out = new Map();
  const statusByRec = new Map();
  const byShow = new Map();
  for (const b of state.stamps) {
    if (!b || !b.id) continue;
    /* 102차 — showId가 사라졌거나 비어 있는 도장판은 작품명으로 다시 묶는다 */
    const key = boardShowKey(b) || '';
    if (!byShow.has(key)) byShow.set(key, []);
    byShow.get(key).push(b);
  }
  for (const [key, list] of byShow) {
    const boards = list.slice().sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
      || String(a.id).localeCompare(String(b.id)));
    const showId = showById(key) ? key : '';
    const titleHint = boards[0] ? (boards[0].showTitle || boards[0].title || '') : '';
    const pool = bookedPastRecords(showId, titleHint);
    const slotMap = new Map();
    const unitsByBoard = new Map();
    const remaining = new Map();
    for (const b of boards) {
      const total = Math.max(1, Number(b.slots) || DEFAULT_SLOTS);
      const slots = [];
      for (let n = 1; n <= total; n += 1) slots.push({ n, rec: null, seatIdx: null, seat: '', part: 0, partTotal: 0 });
      slotMap.set(b.id, slots);
      unitsByBoard.set(b.id, []);
      remaining.set(b.id, total);
    }
    const boardById = new Map(boards.map((b) => [b.id, b]));
    const autoKeyShow = new Set();
    const unitsInOrder = [];   // 회차 순서대로: 레코드 → 좌석 → 도장 번호(part)

    for (const rec of pool) {
      const seats = stampSeatsOf(rec);
      const entries = stampEntriesOf(rec);
      const autoMult = autoStampCountFor(showFor(rec), rec);
      const st = {
        recId: rec.id,
        seats: seats.map((s, i) => ({
          idx: i, seat: s.seat, mode: entries[i].mode, count: 1, placed: 0,
          state: 'pending', reason: '', boardIds: [],
          autoCount: autoMult.count, autoLabel: autoMult.count > 1 ? autoMult.label : '',
          autoTitle: autoMult.eventTitle || '',
        })),
        carryPending: 0,
      };
      statusByRec.set(rec.id, st);
      /* 옛 데이터 — board.assigned 에 이 회차가 있으면 첫 좌석을 그 도장판에 지정한 것으로 읽는다 */
      let legacyBoard = null;
      for (const b of boards) {
        if (Array.isArray(b.assigned) && b.assigned.includes(rec.id)) { legacyBoard = b; break; }
      }
      seats.forEach((s, si) => {
        let e = entries[si];
        const stSeat = st.seats[si];
        /* 103차 → 130차 — 실예매 좌석이 양도(남에게 감)면 도장판 자동 적립 기본값을 제외로 둔다.
           양수(in)는 내 자리라 적립 대상에 남긴다.
           (사용자가 회차 배정·관극 카드에서 ‘＋ 적립 추가’로 수동 변경할 수 있다) */
        const givenSeat = !seatIsOwn(seatItemsOf(rec)[si]);
        if (e.mode === 'exclude' || (e.mode === 'auto' && givenSeat)) { stSeat.state = 'excluded'; stSeat.count = e.count; return; }
        if (si === 0 && legacyBoard && e.mode === 'auto' && !e.boardId && e.count === 1 && !e.carry.length) {
          e = { ...e, mode: 'stamp', boardId: legacyBoard.id };
        }
        const count = e.mode === 'auto' ? Math.max(1, Math.min(20, Number(autoMult.count) || 1)) : Math.max(1, Math.min(20, Number(e.count) || 1));
        stSeat.count = count;
        /* 112차 — 자동 배수(더블·트리플)는 수동 변경(explicit)과 구분한다.
           사용자가 적립 수를 바꿨거나(mode 'stamp') 도장판을 직접 골랐으면 그 값을 그대로 존중한다. */
        const explicit = e.mode === 'stamp' || !!e.boardId || e.carry.length > 0;
        /* 도장판을 직접 고른 좌석(boardId)만 먼저 자리를 잡는다.
           이월 대상(carry)만 있는 좌석은 회차 순서대로 빈 칸을 먼저 채운 뒤 남는 도장을 carry 로 보낸다. */
        const pinned = !!e.boardId;
        for (let p = 1; p <= count; p += 1) {
          unitsInOrder.push({ rec, si, seat: s.seat, p, count, entry: e, stSeat, explicit, pinned, done: false, auto: e.mode === 'auto' && !explicit });
        }
      });
    }

    const autoPlacedBoard = new Map(); // 자동 적립의 첫 도장이 놓인 도장판 — 배수 도장은 같은 판에 이어 놓는다
    const placeUnit = (unit, board, isAuto) => {
      unitsByBoard.get(board.id).push({
        rec: unit.rec, seatIdx: unit.si, seat: unit.seat, part: unit.p, partTotal: unit.count,
      });
      remaining.set(board.id, remaining.get(board.id) - 1);
      const stSeat = unit.stSeat;
      stSeat.placed += 1;
      if (!stSeat.boardIds.includes(board.id)) stSeat.boardIds.push(board.id);
      if (isAuto) {
        autoKeyShow.add(stampWhenKey(unit.rec));
        autoPlacedBoard.set(`${unit.rec.id}:${unit.si}`, board);
      }
    };

    /* 도장판을 직접 고른 좌석(예외·이월 대상) — 회차 순서와 상관없이 먼저 자리를 잡는다.
       (예전의 board.assigned·도장판 선택 드롭다운으로 고른 회차가 다른 회차에 밀리지 않게) */
    const pinnedPrimary = new Map(); // `${recId}:${seatIdx}` → 주 도장판 id
    const placeExplicit = (unit) => {
      const e = unit.entry;
      const seatKey = `${unit.rec.id}:${unit.si}`;
      const targets = [];
      if (e.boardId) {
        if (boardById.has(e.boardId)) targets.push(e.boardId);
        for (const id of e.carry) if (boardById.has(id) && !targets.includes(id)) targets.push(id);
      } else {
        let primary = pinnedPrimary.get(seatKey);
        if (!primary) {
          const first = boards.find((b) => remaining.get(b.id) > 0);
          if (first) { primary = first.id; pinnedPrimary.set(seatKey, primary); }
        }
        if (primary && boardById.has(primary)) targets.push(primary);
        for (const id of e.carry) if (boardById.has(id) && !targets.includes(id)) targets.push(id);
      }
      const target = targets.find((id) => remaining.get(id) > 0);
      if (target) {
        placeUnit(unit, boardById.get(target), false);
        unit.done = true;
      } else {
        unit.stSeat.state = 'blocked';
        unit.stSeat.reason = 'overflow';
      }
    };

    /* ① 도장판을 직접 고른 좌석 (boardId·carry) */
    for (const unit of unitsInOrder) {
      if (unit.pinned) placeExplicit(unit);
    }

    /* ② 나머지는 회차 순서대로
       - 기본(자동)은 만든 순서대로 빈 칸에, 중복 적립 제한(slotRule)을 지키며
       - 예외로 켜 둔 좌석(count>1·간단 적립 추가)은 회차 순서에 따라 남은 빈 칸만큼 채우고
         모자란 도장은 이월 대기(overflow)로 둔다 (기존 다른 도장판에 자동으로 붓지 않는다) */
    for (const unit of unitsInOrder) {
      if (unit.done || unit.pinned) continue;
      if (unit.explicit) { placeExplicit(unit); continue; }
      /* 112차 — 자동 배수 도장의 두 번째 칸부터는 같은 좌석의 첫 도장이 놓인 판에 이어 놓는다.
         같은 회차 중복 제한(slotRule)은 첫 도장에만 적용된다. */
      if (unit.auto && unit.p > 1) {
        const prev = autoPlacedBoard.get(`${unit.rec.id}:${unit.si}`);
        if (prev) {
          if (remaining.get(prev.id) > 0) { placeUnit(unit, prev, true); unit.done = true; }
          else { unit.stSeat.state = 'blocked'; unit.stSeat.reason = 'overflow'; }
          continue;
        }
      }
      const rec = unit.rec;
      const when = stampWhenKey(rec);
      let sawRule = '';
      let sawSkip = false;
      let sawRoom = false;
      let placedOn = null;
      for (const b of boards) {
        if (remaining.get(b.id) <= 0) continue;
        sawRoom = true;
        if (Array.isArray(b.skip) && b.skip.includes(rec.id)) { sawSkip = true; continue; }
        const rule = stampRuleOf(b);
        if (rule !== 'none') {
          if (autoKeyShow.has(when)) { if (!sawRule) sawRule = 'rule-show'; continue; }
        }
        placedOn = b;
        break;
      }
      if (placedOn) {
        placeUnit(unit, placedOn, true);
        unit.done = true;
      } else {
        unit.stSeat.state = 'blocked';
        unit.stSeat.reason = sawRule || (sawRoom && sawSkip ? 'skip' : 'full');
      }
    }

    /* ③ 좌석별 결과 상태 */
    for (const st of statusByRec.values()) {
      for (const s of st.seats) {
        if (s.state === 'excluded') continue;
        if (s.placed >= s.count) { s.state = 'stamped'; s.reason = ''; }
        else if (s.placed > 0) { s.state = 'partial'; }
        else if (s.state !== 'blocked') { s.state = 'blocked'; if (!s.reason) s.reason = 'full'; }
        if (s.state === 'partial') st.carryPending += (s.count - s.placed);
        else if (s.state === 'blocked' && s.reason === 'overflow') st.carryPending += s.count;
      }
    }

    /* ④ 도장판마다 회차 순으로 1번 칸부터 채운다 (한 좌석의 분할 도장은 part 순서대로) */
    for (const b of boards) {
      const list = unitsByBoard.get(b.id).sort((x, y) =>
        stampWhenKey(x.rec).localeCompare(stampWhenKey(y.rec))
        || String(x.rec.date || '').localeCompare(String(y.rec.date || ''))
        || (x.seatIdx - y.seatIdx)
        || (x.part - y.part)
        || String(x.rec.id).localeCompare(String(y.rec.id)));
      const slots = slotMap.get(b.id);
      list.forEach((u, i) => {
        if (i >= slots.length) return;
        slots[i] = { n: i + 1, rec: u.rec, seatIdx: u.seatIdx, seat: u.seat, part: u.part, partTotal: u.partTotal };
      });
      /* 188차 — 실제 도장 뒤 남은 빈 칸에 `교환` 도장(board.exchangeStamps)을 날짜 순으로 채운다.
         관극 기록(state.records)과는 별개라 여기서만 합쳐 보여 준다.
         v3 · 42차 — 보낸(out) 기록은 내 도장판 빈 칸을 차지하지 않는다('in' 만 채움). */
      const exList = exchangeInStampsOf(b).slice().sort(exchangeStampSort);
      let exIdx = 0;
      for (let i = 0; i < slots.length && exIdx < exList.length; i += 1) {
        if (slots[i].rec) continue;
        slots[i] = { ...slots[i], exchange: exList[exIdx] };
        exIdx += 1;
      }
      out.set(b.id, slots);
    }
  }
  stampPlanCache = { slotsByBoard: out, statusByRec };
  return stampPlanCache;
}

function allBoardSlots() {
  return computeStampPlan().slotsByBoard;
}

function boardStamps(boardId) {
  return boardSlotsFor(boardId).filter(slotFilled).length;
}

/* 76차 — 도장판 빈 판 복사.
   같은 작품의 기존 도장판 이름과 겹치지 않게 `이름 (2)`, `이름 (3)` …으로 붙인다.
   (이미 `이름 (2)`인 판을 복사하면 `이름 (3)` — 꼬리 번호는 하나만 쓴다) */
function nextBoardCopyTitle(board) {
  const boards = board.showId
    ? stampBoardsForShow(board.showId, board.showTitle || '')
    : state.stamps.filter((b) => !b.showId && String(b.showTitle || '') === String(board.showTitle || ''));
  const raw = String(board.title || board.showTitle || '도장판').trim() || '도장판';
  const root = raw.replace(/\s*\(\d+\)\s*$/, '').trim() || raw;
  const used = new Set(boards.map((b) => String(b.title || '').trim()));
  let n = 2;
  while (used.has(`${root} (${n})`)) n += 1;
  return `${root} (${n})`;
}

async function copyBoardEmpty(board) {
  if (!board) return null;
  const now = new Date().toISOString();
  const milestones = Array.isArray(board.milestones)
    ? board.milestones.map((m) => ({
      at: Number(m.at) || 1,
      label: String(m.label || ''),
      count: benefitMsCountOf(m),
      ...(m.countExplicit ? { countExplicit: true } : {}),
      ...(normalIsoDate(m.expiresAt) ? { expiresAt: normalIsoDate(m.expiresAt) } : {}),
    }))
    : [];
  const row = {
    id: newId('stamp'),
    showId: board.showId || '',
    showTitle: board.showTitle || '',
    title: nextBoardCopyTitle(board),
    slots: Math.max(1, Number(board.slots) || DEFAULT_SLOTS),
    slotRule: stampRuleOf(board),
    milestones,
    benefitUses: {},
    used: [],
    usedCount: {},
    skip: [],
    assigned: [],
    image: board.image || null,
    ...(board.noticeId ? { noticeId: board.noticeId } : {}),
    ...(board.noticeOff ? { noticeOff: true } : {}),
    ...(board.noticeTitle ? { noticeTitle: board.noticeTitle } : {}),
    ...(board.noticeMemo ? { noticeMemo: board.noticeMemo } : {}),
    ...(board.noticeUrl ? { noticeUrl: board.noticeUrl } : {}),
    createdAt: now,
    updatedAt: now,
  };
  await db.put('stamps', row);
  return row;
}

/* ── 194차 → v3 · 2차 — 재관람 혜택 1매 단위 관리 (board.benefitUses) ─────────
   board.benefitUses[`${at}::${label}`] = [
     { status: 'pending' | 'got' | 'used' | 'traded', usedDate: 'YYYY-MM-DD', usedRecordId: '',
       expiresAt: 'YYYY-MM-DD', note: '', updatedAt: '' }, …
   ]
   · 같은 회차(at)에 혜택 종류가 여러 개 있어도 `${at}::${label}` 키로 구분한다(중복 행은 #2, #3…).
   · v3 · 2차 — 교환(traded)은 ‘수령 후 교환해 이미 사용한 것’으로 본다: 완료 배지·수령 수량에는 포함,
     보유 할인권에는 제외(모아보기 ‘사용 완료’ 탭에 ⇄ 교환 배지로 표시).
   · `used` 는 사용한 날짜(usedDate)와 연결한 예매 기록(usedRecordId)을 함께 저장할 수 있다.
   · 기존 board.usedCount[at] · board.used 는 benefitUses 가 없을 때 앞 매수부터 `보유(got)`로
     자동 변환해 손실 없이 읽는다. 저장할 때는 usedCount · used 도 함께 맞춰 관극 카드
     `도장판 누적 연동`과 100% 양방향 호환을 유지한다. */

function normalIsoDate(v) {
  const s = String(v || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

function benefitUseKey(at, label) {
  return `${Math.round(Number(at) || 0)}::${String(label || '').trim() || '혜택'}`;
}

function normalizeBenefitUseItem(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const st = r.status === 'got' || r.status === 'used' || r.status === 'traded' ? r.status : 'pending';
  return {
    status: st,
    usedDate: st === 'used' ? normalIsoDate(r.usedDate) : '',
    usedRecordId: st === 'used' ? String(r.usedRecordId || '').trim().slice(0, 80) : '',
    expiresAt: normalIsoDate(r.expiresAt),
    note: String(r.note || '').trim().slice(0, 200),
    updatedAt: String(r.updatedAt || ''),
  };
}

function benefitUseKeysFor(board) {
  const msList = Array.isArray(board && board.milestones) ? board.milestones : [];
  const seen = {};
  return msList.map((ms) => {
    const base = benefitUseKey(ms && ms.at, ms && ms.label);
    seen[base] = (seen[base] || 0) + 1;
    return seen[base] === 1 ? base : `${base}#${seen[base]}`;
  });
}

/* v3 · 2차 — ‘40% 할인권 2매’ · ‘포토카드 3장’ 처럼 혜택 이름에 수량이 적혀 있는데
   count 가 1(또는 비어 있음)로 저장된 옛 도장판은 그 수량만큼 1매 슬롯으로 펼친다.
   사용자가 수량 칸을 직접 고치면 countExplicit: true 가 붙어 그 값을 우선한다. */
function benefitMsInferredCount(ms) {
  if (!ms || ms.countExplicit) return 0;
  if (Math.round(Number(ms.count) || 1) > 1) return 0;
  const label = String(ms.label || '').replace(/\s+/g, ' ');
  const nums = [];
  for (const m of label.matchAll(/(?:^|[^\d])(\d{1,2})\s*(?:매|장|개|권)(?!\s*(?:당|까지|중|이상|미만))/g)) {
    const n = Number(m[1]);
    if (n >= 2 && n <= 20 && !nums.includes(n)) nums.push(n);
  }
  return nums.length ? Math.max(...nums) : 0;
}

function benefitMsCountOf(ms) {
  const raw = Math.max(1, Math.min(20, Math.round(Number(ms && ms.count) || 1)));
  if (raw > 1) return raw;
  const inferred = benefitMsInferredCount(ms);
  return inferred > 1 ? inferred : raw;
}

/* v3 · 5차 — 혜택 이름 끝의 ‘2매·1장·2개·1권’ 꼬리표 분리.
   ‘3회’·‘40%’·‘2인’·‘1차’처럼 단위가 다른 표기는 건드리지 않는다. */
function stripBenefitCountSuffix(label) {
  return String(label || '')
    .replace(/\s*\d{1,2}\s*(?:매|장|개|권)(\s*\([^()]*\))\s*$/, '$1')
    .replace(/\s*\d{1,2}\s*(?:매|장|개|권)\s*$/, '')
    .trim();
}

function benefitCountSuffixOf(label) {
  const m = String(label || '').match(/(?:^|[^\d])(\d{1,2})\s*(?:매|장|개|권)(?:\s*\([^()]*\))?\s*$/);
  if (!m) return 0;
  return Math.max(1, Math.min(20, Number(m[1]) || 0));
}

/* 이름 끝 수량 꼬리표가 실제 총 수량과 같을 때만 떼어 낸다(표시·수정 폼 공용).
   ‘40% 할인권 2매’ + 총 수량 2 → ‘40% 할인권’ + 2 (2매가 다시 2배로 보이지 않게) */
function cleanBenefitMsLabelForCount(label, count) {
  const raw = String(label || '').trim();
  const suffixN = benefitCountSuffixOf(raw);
  if (suffixN > 0 && suffixN === Math.max(1, Math.round(Number(count) || 1))) {
    return stripBenefitCountSuffix(raw);
  }
  return raw;
}

/* OCR·공지 판독 결과 한 줄을 폼 저장 형태로 맞춘다 — 수량 꼬리표를 먼저 읽고 이름을 정리 */
function normalizeScannedMilestone(m, { maxAt = 30 } = {}) {
  const at = clamp(Number(m && m.at) || 0, 1, maxAt);
  const rawLabel = String((m && m.label) || '').trim();
  const suffixN = benefitCountSuffixOf(rawLabel);
  const rawCount = clamp(Number(m && m.count) || 1, 1, 20);
  const count = suffixN > 0 ? Math.max(rawCount, suffixN) : rawCount;
  return {
    at,
    label: stripBenefitCountSuffix(rawLabel).slice(0, 40).trim(),
    count: clamp(count, 1, 20),
    expiresAt: normalIsoDate(m && m.expiresAt),
  };
}

function benefitLabelHasCount(label, n) {
  const num = Math.max(1, Math.round(Number(n) || 1));
  return new RegExp(`(?:^|[^\\d])${num}\\s*(?:매|장|개|권)`).test(String(label || ''));
}

function benefitMsIndex(board, ms) {
  const msList = Array.isArray(board && board.milestones) ? board.milestones : [];
  const i = msList.indexOf(ms);
  if (i >= 0) return i;
  const at = Math.round(Number(ms && ms.at) || 0);
  const label = String((ms && ms.label) || '').trim() || '혜택';
  return msList.findIndex((m) => Math.round(Number(m.at) || 0) === at
    && (String(m.label || '').trim() || '혜택') === label);
}

function benefitUsesOf(board) {
  const msList = Array.isArray(board && board.milestones) ? board.milestones : [];
  const saved = board && board.benefitUses && typeof board.benefitUses === 'object' ? board.benefitUses : {};
  const keys = benefitUseKeysFor(board);
  const out = {};
  const savedAt = new Set();
  for (const k of Object.keys(saved)) {
    if (!Array.isArray(saved[k])) continue;
    const at = Math.round(Number(String(k).split('::')[0]) || 0);
    if (at >= 1) savedAt.add(at);
  }
  const groupsByAt = new Map();
  msList.forEach((ms, i) => {
    const at = Math.round(Number(ms.at) || 0);
    if (!(at >= 1)) return;
    const count = benefitMsCountOf(ms);
    const key = keys[i];
    const rawArr = Array.isArray(saved[key]) ? saved[key] : null;
    const arr = [];
    for (let j = 0; j < count; j += 1) arr.push(normalizeBenefitUseItem(rawArr ? rawArr[j] : null));
    out[key] = arr;
    if (!groupsByAt.has(at)) groupsByAt.set(at, []);
    groupsByAt.get(at).push(arr);
  });
  /* 기존 usedCount · used → benefitUses 가 아직 없는 회차만 앞 매수부터 `보유`로 자동 변환(손실 0) */
  const uMap = board && board.usedCount && typeof board.usedCount === 'object' ? board.usedCount : {};
  const legacyUsed = Array.isArray(board && board.used) ? board.used.map(Number) : [];
  for (const [at, arrs] of groupsByAt.entries()) {
    if (savedAt.has(at)) continue;
    let n = Number(uMap[at]);
    if (!Number.isFinite(n)) n = legacyUsed.includes(at) ? arrs.reduce((s, a) => s + a.length, 0) : 0;
    n = Math.max(0, Math.round(n));
    for (const arr of arrs) {
      for (let j = 0; j < arr.length && n > 0; j += 1, n -= 1) {
        arr[j] = { ...arr[j], status: 'got' };
      }
    }
  }
  return out;
}

function benefitUsedCountFromUses(board, uses, keys) {
  const msList = Array.isArray(board && board.milestones) ? board.milestones : [];
  const map = {};
  msList.forEach((ms, i) => {
    const at = Math.round(Number(ms.at) || 0);
    if (!(at >= 1)) return;
    const arr = (uses && uses[keys[i]]) || [];
    /* v3 · 2차 — 교환(traded)도 수령한 것으로 센다(수령 후 교환 = 이미 사용) */
    const got = arr.filter((x) => x && x.status !== 'pending').length;
    if (got > 0) map[at] = (map[at] || 0) + got;
  });
  return map;
}

async function saveBoardBenefitUses(board, uses) {
  if (!board) return null;
  const msList = Array.isArray(board.milestones) ? board.milestones : [];
  const keys = benefitUseKeysFor(board);
  const out = {};
  msList.forEach((ms, i) => {
    const count = benefitMsCountOf(ms);
    const key = keys[i];
    const src = Array.isArray(uses && uses[key]) ? uses[key] : [];
    out[key] = Array.from({ length: count }, (_, j) => normalizeBenefitUseItem(src[j] || null));
  });
  const usedCount = benefitUsedCountFromUses(board, out, keys);
  const used = Object.keys(usedCount).map(Number).filter((k) => usedCount[k] > 0).sort((a, b) => a - b);
  const nextBoard = { ...board, benefitUses: out, usedCount, used, updatedAt: new Date().toISOString() };
  await db.put('stamps', nextBoard);
  state.stamps = state.stamps.map((b) => (b.id === nextBoard.id ? nextBoard : b));
  return nextBoard;
}

function benefitExpiryOf(board, msIdx, item) {
  const ms = (board && Array.isArray(board.milestones) ? board.milestones[msIdx] : null) || {};
  return normalIsoDate(item && item.expiresAt) || normalIsoDate(ms.expiresAt) || '';
}

function benefitDaysLeft(iso) {
  const d = parseISO(iso);
  if (!d) return null;
  return Math.round((d - parseISO(todayISO())) / 86400000);
}

function benefitDDayLabel(days) {
  if (days == null) return '';
  if (days === 0) return 'D-DAY';
  return days > 0 ? `D-${days}` : `D+${-days}`;
}

function fmtMonthDay(iso) {
  const d = parseISO(iso);
  if (!d) return '';
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

/* 도장판 하나의 혜택 구간별 1매 단위 상태(칩 렌더·요약용) */
function benefitMsViews(board) {
  const msList = Array.isArray(board && board.milestones) ? board.milestones : [];
  const keys = benefitUseKeysFor(board);
  const uses = benefitUsesOf(board);
  return msList.map((ms, i) => {
    const arr = uses[keys[i]] || [];
    const items = arr.map((item, j) => {
      const expiresAt = benefitExpiryOf(board, i, item);
      const daysLeft = expiresAt ? benefitDaysLeft(expiresAt) : null;
      const usedRecord = item.status === 'used' && item.usedRecordId
        ? (state.records.find((r) => r.id === item.usedRecordId) || null)
        : null;
      return {
        item,
        idx: j,
        expiresAt,
        daysLeft,
        urgent: item.status === 'got' && daysLeft != null && daysLeft <= 7,
        usedRecord,
        usedRecordSummary: usedRecord ? benefitRecordBookingSummary(usedRecord, board) : '',
      };
    });
    const rawLabel = String(ms.label || '').trim() || '혜택';
    const total = arr.length;
    return {
      ms,
      msIndex: i,
      key: keys[i],
      at: Math.round(Number(ms.at) || 0),
      /* v3 · 5차 — ‘40% 할인권 2매’ + 2매 슬롯 → 이름은 ‘40% 할인권’, 총 수량 칩이 2매를 표시 */
      label: cleanBenefitMsLabelForCount(rawLabel, total) || '혜택',
      total,
      items,
      used: items.filter((x) => x.item.status === 'used').length,
      traded: items.filter((x) => x.item.status === 'traded').length,
      held: items.filter((x) => x.item.status === 'got').length,
      pending: items.filter((x) => x.item.status === 'pending').length,
      defaultExpiresAt: normalIsoDate(ms.expiresAt),
    };
  });
}

/* 모든 작품의 할인권 1매 단위를 한 줄로 펼쳐 모아보기·상단 요약에 쓴다 */
function allBenefitUseItems() {
  const out = [];
  for (const board of state.stamps) {
    const views = benefitMsViews(board);
    const boardLabel = board.title || board.showTitle || '도장판';
    for (const v of views) {
      for (const x of v.items) {
        out.push({
          boardId: board.id,
          boardLabel,
          showTitle: board.showTitle || '',
          key: v.key,
          msIndex: v.msIndex,
          at: v.at,
          label: v.label,
          idx: x.idx,
          total: v.total,
          item: x.item,
          expiresAt: x.expiresAt,
          daysLeft: x.daysLeft,
          usedRecord: x.usedRecord || null,
          usedRecordSummary: x.usedRecordSummary || '',
        });
      }
    }
  }
  return out;
}

function benefitWalletSummary() {
  const items = allBenefitUseItems();
  const held = items.filter((x) => x.item.status === 'got');
  const used = items.filter((x) => x.item.status === 'used');
  const traded = items.filter((x) => x.item.status === 'traded');
  const urgent = held.filter((x) => x.daysLeft != null && x.daysLeft <= 7);
  return { items, held, used, traded, urgent };
}

/* ── v3 · 2차 — 혜택 1매 상태 편집기 공용 도우미 ──────────────────────
   ① 사용한 예매 선택: 지급 회차일(earnedDate)부터 유효기간(expiresAt) 안의 내 예매 기록.
      기본은 같은 작품만, `다른 작품도 보기` 를 켜면 다른 작품까지. 혜택을 만들어 준 회차
      기록(earnedRecId)은 제외하고, 양도로 보낸 기록(isMyRecord=false)도 뺀다.
   ② 상태 4택(미수령·보유·사용·교환) + 사용일 + 유효기간 + 메모 입력을 관극 카드 인라인과
      도장판 모달이 같은 HTML로 쓴다(prefix 로 data 속성만 구분). */
function benefitRecordBookingSummary(rec, board = null) {
  if (!rec) return '';
  const bits = [];
  if (board && !recordMatchesShowRef(rec, board.showId || '', board.showTitle || '')) {
    const st = String(rec.showTitle || '').trim();
    if (st) bits.push(st);
  }
  const day = fmtMonthDay(rec.date) || String(rec.date || '');
  const time = String(rec.time || '').trim().slice(0, 5);
  if (day || time) bits.push(`${day}${time ? ` ${time}` : ''}`.trim());
  const seats = benefitSeatListOf(rec).map(seatShortLabel).filter(Boolean).join('·');
  if (seats) bits.push(seats);
  return bits.filter(Boolean).join(' ');
}

function benefitEarnedInfo(board, at) {
  try {
    if (!board) return { date: '', recId: '' };
    const plan = computeStampPlan();
    const slots = plan.slotsByBoard.get(board.id) || [];
    const atNum = Number(at) || 0;
    let hit = slots.find((s) => Number(s.n) === atNum && s.rec);
    if (!hit) {
      const before = slots.filter((s) => Number(s.n) <= atNum && s.rec).sort((a, b) => Number(b.n) - Number(a.n));
      hit = before[0] || null;
    }
    if (hit && hit.rec) return { date: hit.rec.date || '', recId: hit.rec.id || '' };
  } catch (_) { /* noop */ }
  return { date: '', recId: '' };
}

function benefitBookingCandidates(board, earnedInfo, expiresAt, showAllShows) {
  const showId = (board && board.showId) || '';
  const showTitle = (board && board.showTitle) || '';
  const out = [];
  for (const r of state.records) {
    if (!r || !r.date) continue;
    if (!isMyRecord(r)) continue;
    if (earnedInfo && earnedInfo.recId && r.id === earnedInfo.recId) continue;
    if (earnedInfo && earnedInfo.date && r.date < earnedInfo.date) continue;
    if (expiresAt && r.date > expiresAt) continue;
    const sameShow = recordMatchesShowRef(r, showId, showTitle);
    if (!sameShow && !showAllShows) continue;
    out.push({ rec: r, sameShow });
  }
  return out.sort((a, b) => `${a.rec.date}${a.rec.time || ''}`.localeCompare(`${b.rec.date}${b.rec.time || ''}`));
}

function benefitBookingPickerHTML(board, draft, earnedInfo, expiresAt, prefix) {
  const cands = benefitBookingCandidates(board, earnedInfo, expiresAt, !!(draft && draft.showAllShows));
  if (!cands.length) {
    return '<p class="bc-book-empty">이 기간에 고를 수 있는 예매 기록이 없어요.<br>날짜만 <b>직접 입력</b>할 수 있어요.</p>';
  }
  return cands.map(({ rec: r, sameShow }) => {
    const on = draft.usedRecordId === r.id;
    const time = String(r.time || '').trim().slice(0, 5);
    const seats = benefitSeatListOf(r).map(seatShortLabel).filter(Boolean).join('·');
    const main = `${fmtMonthDay(r.date)}${time ? ` ${time}` : ''}${seats ? ` · ${seats}` : ''}`;
    const sub = `${!sameShow ? `🎭 ${String(r.showTitle || '').trim()} · ` : ''}${r.status === 'planned' ? '관람 예정' : '예매'}`;
    return `<button type="button" class="bc-book${on ? ' is-on' : ''}" data-${prefix}-book="${esc(r.id)}" aria-pressed="${on ? 'true' : 'false'}">
      <span class="bc-book-main">${esc(main)}</span>
      <span class="bc-book-sub">${esc(sub)}</span>
    </button>`;
  }).join('');
}

function benefitUseEditorHTML(draft, ctx, prefix) {
  const d = draft || {};
  const st = d.status === 'got' || d.status === 'used' || d.status === 'traded' ? d.status : 'pending';
  const expiresAt = normalIsoDate(d.expiresAt) || '';
  /* 사용한 예매 후보 범위는 매수별 덮어쓰기 유효기간이 없으면 혜택 구간 기본 유효기간을 쓴다 */
  const effectiveExpiresAt = expiresAt || normalIsoDate(ctx && ctx.defaultExpiresAt) || '';
  const usedDate = normalIsoDate(d.usedDate) || '';
  const statusBtn = (val, cls, txt) => `<button type="button" class="bc-pick-chip ${cls}${st === val ? ' is-on' : ''}" data-${prefix}-status="${val}" aria-pressed="${st === val ? 'true' : 'false'}">${txt}</button>`;
  const bookingBlock = st === 'used'
    ? `<div class="bc-pick-book-wrap">
        <div class="bc-book-head">
          <span class="bc-pick-lab bc-book-lab">사용한 예매 선택</span>
          <button type="button" class="bc-book-toggle${d.showAllShows ? ' is-on' : ''}" data-${prefix}-showall aria-pressed="${d.showAllShows ? 'true' : 'false'}">다른 작품도 보기</button>
        </div>
        <div class="bc-book-list" role="group" aria-label="사용한 예매 선택">
          ${benefitBookingPickerHTML(ctx.board, { ...d, status: st }, ctx.earnedInfo, effectiveExpiresAt, prefix)}
          <button type="button" class="bc-book bc-book-direct${!d.usedRecordId ? ' is-on' : ''}" data-${prefix}-direct aria-pressed="${!d.usedRecordId ? 'true' : 'false'}">
            <span class="bc-book-main">✏️ 직접 입력</span><span class="bc-book-sub">예매 카드 없이 날짜만 적기</span>
          </button>
        </div>
      </div>`
    : '';
  const notePh = st === 'traded'
    ? '무엇과 교환했나요? (예: 12/27 낮 40% 할쿠와 교환)'
    : (st === 'used' ? '메모 (선택) — 예: 1/10 14:00 B12 예매에 사용' : '메모 (선택)');
  const expHint = ctx.defaultExpiresAt
    ? `비우면 혜택 구간 기본 유효기간(${ctx.defaultExpiresAt})을 써요.`
    : '';
  return `
    <div class="bc-pick-row"><span class="bc-pick-lab">상태</span><div class="bc-pick-chips" role="group" aria-label="혜택 상태">
      ${statusBtn('pending', 'pending', '○ 미수령')}
      ${statusBtn('got', 'got held', '● 보유')}
      ${statusBtn('used', 'used', '✓ 사용')}
      ${statusBtn('traded', 'traded', '⇄ 교환')}
    </div></div>
    ${bookingBlock}
    <div class="bc-pick-dates">
      <label class="bc-pick-field"><span>사용일 (사용 시)</span>
        <input type="date" data-${prefix}-date value="${esc(usedDate)}"${st === 'used' ? '' : ' disabled'}></label>
      <label class="bc-pick-field"><span>유효기간</span>
        <input type="date" data-${prefix}-expires value="${esc(expiresAt)}"></label>
    </div>
    ${st === 'used' && expHint ? `<p class="bc-pick-hint">${esc(expHint)}</p>` : ''}
    <div class="bc-pick-note">
      <input type="text" class="bc-pick-input" data-${prefix}-note maxlength="200" value="${esc(String(d.note || ''))}" placeholder="${esc(notePh)}" aria-label="혜택 메모">
    </div>`;
}

function readBenefitEditorDOM(root, prefix, draft) {
  if (!root || !draft) return;
  const dateEl = root.querySelector(`[data-${prefix}-date]`);
  const expEl = root.querySelector(`[data-${prefix}-expires]`);
  const noteEl = root.querySelector(`[data-${prefix}-note]`);
  if (dateEl && !dateEl.disabled) draft.usedDate = normalIsoDate(dateEl.value) || '';
  if (expEl) draft.expiresAt = normalIsoDate(expEl.value) || '';
  if (noteEl) draft.note = String(noteEl.value || '').slice(0, 200);
  if (draft.usedRecordId && draft.usedDate) {
    const rec = state.records.find((r) => r.id === draft.usedRecordId);
    if (rec && rec.date && rec.date !== draft.usedDate) draft.usedRecordId = '';
  }
}

/* 55차 보완 → 194차 개편 — 이 도장판에서 그 회차 혜택을 몇 개 받았는지(0~count). */
function msUsedCount(board, at, total) {
  const count = Math.max(1, Number(total) || 1);
  const msList = Array.isArray(board && board.milestones) ? board.milestones : [];
  const target = msList.find((m) => Math.round(Number(m.at) || 0) === Number(at));
  if (!target) {
    const map = board && board.usedCount;
    const n = map && typeof map === 'object' ? Number(map[at]) : NaN;
    const legacy = Array.isArray(board && board.used) && board.used.map(Number).includes(Number(at));
    return Math.min(count, Math.max(0, Math.round(Number.isFinite(n) ? n : (legacy ? count : 0))));
  }
  const views = benefitMsViews(board);
  const v = views[benefitMsIndex(board, target)];
  return v ? Math.min(count, v.total - v.pending) : 0;
}

/* 관극 카드 `도장판 누적 연동` −/＋ · 토글 → board.benefitUses 의 해당 혜택 매수를 맞춘다.
   이미 `사용 완료(used)` 로 기록한 매수의 사용 기록은 이 경로에서 지우지 않는다. */
async function saveMilestoneUsed(board, at, next, total, label = '') {
  if (!board) return;
  const msList = Array.isArray(board.milestones) ? board.milestones : [];
  const atNum = Math.round(Number(at) || 0);
  const lb = String(label || '').trim();
  let msIdx = lb
    ? msList.findIndex((m) => Math.round(Number(m.at) || 0) === atNum && (String(m.label || '').trim() || '혜택') === lb)
    : -1;
  if (msIdx < 0) msIdx = msList.findIndex((m) => Math.round(Number(m.at) || 0) === atNum);
  if (msIdx < 0) return;
  const keys = benefitUseKeysFor(board);
  const uses = benefitUsesOf(board);
  const key = keys[msIdx];
  const arr = (uses[key] || []).map((x) => normalizeBenefitUseItem(x));
  const count = arr.length;
  const n = Math.min(count, Math.max(0, Math.round(Number(next) || 0)));
  const received = arr.filter((x) => x.status !== 'pending').length;
  const now = new Date().toISOString();
  if (n > received) {
    let need = n - received;
    for (let i = 0; i < arr.length && need > 0; i += 1) {
      if (arr[i].status === 'pending') {
        arr[i] = { ...arr[i], status: 'got', updatedAt: now };
        need -= 1;
      }
    }
  } else if (n < received) {
    let need = received - n;
    for (let i = arr.length - 1; i >= 0 && need > 0; i -= 1) {
      if (arr[i].status === 'got') {
        arr[i] = { ...arr[i], status: 'pending', updatedAt: now };
        need -= 1;
      }
    }
    /* 보유를 다 풀어도 부족하면 사용 완료 기록은 지우지 않고 그대로 둔다(사용 기록 보호) */
  }
  uses[key] = arr;
  await saveBoardBenefitUses(board, uses);
  renderStampsPanel();
  const gotNow = arr.filter((x) => x.status !== 'pending').length;
  if (count > 1) toast(`${atNum}회 혜택 수령 ${gotNow}/${count}`, gotNow ? '🎁' : '↩️');
  else toast(gotNow ? '혜택 수령 완료로 표시했어요.' : '수령 표시를 풀었어요.', gotNow ? '🎁' : '↩️');
}

/* v3 · 2차 — 도장판 혜택 칩 탭 → 관극 카드와 같은 4상태(미수령·보유·사용·교환) +
   사용한 예매 연결 편집기를 모달로 연다(수령/교환·사용 모두 같은 편집기로 수정). */
async function onBenefitChipTap(board, key, idx, chipEl = null) {
  if (!board) return;
  const view = benefitMsViews(board).find((v) => v.key === key);
  const x = view && view.items[idx];
  if (!view || !x) return;
  openBenefitUseSheet(board.id, key, idx, { fromCollection: false });
}

/* ── 194차 — 보유 할인권 모아보기 · 사용 기록 미니 팝업 ─────────────── */

function benefitCollectionRowHTML(x, tab) {
  const it = x.item;
  const ordTxt = x.total > 1 ? `<span class="bu-idx">${x.idx + 1}/${x.total}매</span>` : '';
  if (tab === 'used') {
    const isTraded = it.status === 'traded';
    const badge = isTraded
      ? `<span class="bu-badge traded">⇄ 교환${x.expiresAt ? ` · ~${esc(fmtMonthDay(x.expiresAt))}` : ''}</span>`
      : `<span class="bu-badge used">사용 ${esc(it.usedDate ? fmtDateSlash(it.usedDate) : '')}</span>`;
    const subBits = [x.boardLabel];
    if (!isTraded && x.usedRecordSummary) subBits.push(x.usedRecordSummary);
    if (it.note) subBits.push(it.note);
    return `<button type="button" class="bu-row${isTraded ? ' traded' : ''}" data-bu-open data-bu-board="${esc(x.boardId)}" data-bu-key="${esc(x.key)}" data-bu-idx="${x.idx}" data-bu-tab="used" aria-label="${esc(x.showTitle || x.boardLabel)} ${x.at}회 ${esc(x.label)} ${isTraded ? '교환 기록 수정' : '사용 기록 수정'}">
      <span class="bu-row-top">
        <span class="bu-show">🎭 ${esc(x.showTitle || x.boardLabel)}</span>
        ${badge}
      </span>
      <span class="bu-row-main"><span class="bu-at">${x.at}회</span><b>${esc(x.label)}</b>${ordTxt}</span>
      <span class="bu-row-sub">${esc(subBits.filter(Boolean).join(' · '))}</span>
    </button>`;
  }
  const urgent = x.daysLeft != null && x.daysLeft <= 7;
  const expBadge = x.expiresAt
    ? `<span class="bu-badge${urgent ? ' urgent' : ''}">~${esc(fmtMonthDay(x.expiresAt))}${urgent ? ` · ${esc(benefitDDayLabel(x.daysLeft))}` : ''}</span>`
    : '<span class="bu-badge">유효기간 없음</span>';
  return `<button type="button" class="bu-row" data-bu-open data-bu-board="${esc(x.boardId)}" data-bu-key="${esc(x.key)}" data-bu-idx="${x.idx}" data-bu-tab="held" aria-label="${esc(x.showTitle || x.boardLabel)} ${x.at}회 ${esc(x.label)} 사용 기록하기">
    <span class="bu-row-top">
      <span class="bu-show">🎭 ${esc(x.showTitle || x.boardLabel)}</span>
      ${expBadge}
    </span>
    <span class="bu-row-main"><span class="bu-at">${x.at}회</span><b>${esc(x.label)}</b>${ordTxt}</span>
    <span class="bu-row-sub">${esc(x.boardLabel)}${it.note ? ` · ${esc(it.note)}` : ''}</span>
  </button>`;
}

function openBenefitCollectionSheet(initialTab = 'held') {
  let tab = initialTab === 'used' ? 'used' : 'held';
  const sortHeld = (a, b) => {
    const ae = a.expiresAt ? 0 : 1;
    const be = b.expiresAt ? 0 : 1;
    if (ae !== be) return ae - be;
    if (a.expiresAt && b.expiresAt && a.expiresAt !== b.expiresAt) return a.expiresAt.localeCompare(b.expiresAt);
    return String(a.showTitle || a.boardLabel).localeCompare(String(b.showTitle || b.boardLabel), 'ko')
      || a.at - b.at || a.idx - b.idx;
  };
  const sortUsed = (a, b) => String(b.item.usedDate || b.item.updatedAt || '').localeCompare(String(a.item.usedDate || a.item.updatedAt || ''))
    || String(b.item.updatedAt || '').localeCompare(String(a.item.updatedAt || ''))
    || String(a.showTitle || a.boardLabel).localeCompare(String(b.showTitle || b.boardLabel), 'ko');

  openModal({
    title: '🎟️ 보유 할인권 모아보기',
    body: `<div class="bu-sheet">
      <div class="bu-tabs" role="tablist" aria-label="할인권 보기">
        <button type="button" class="bu-tab is-on" role="tab" data-bu-tab-btn="held" aria-selected="true">보유 중 <b>0</b></button>
        <button type="button" class="bu-tab" role="tab" data-bu-tab-btn="used" aria-selected="false">사용 완료 <b>0</b></button>
      </div>
      <div class="bu-list" id="buList" role="tabpanel"></div>
    </div>`,
    foot: '<button type="button" class="btn ghost" data-act="close">닫기</button>',
    onMount: ({ bodyEl, footEl }) => {
      const listEl = $('#buList', bodyEl);
      const tabs = $$('[data-bu-tab-btn]', bodyEl);
      const paint = () => {
        const items = allBenefitUseItems();
        const held = items.filter((x) => x.item.status === 'got').sort(sortHeld);
        /* v3 · 2차 — 교환(traded)은 이미 사용한 것으로 보고 `사용 완료` 탭에 ⇄ 교환 배지로 모은다 */
        const used = items.filter((x) => x.item.status === 'used' || x.item.status === 'traded').sort(sortUsed);
        const tradedCount = used.filter((x) => x.item.status === 'traded').length;
        const heldBtn = tabs.find((t) => t.dataset.buTabBtn === 'held');
        const usedBtn = tabs.find((t) => t.dataset.buTabBtn === 'used');
        heldBtn.querySelector('b').textContent = String(held.length);
        usedBtn.querySelector('b').textContent = String(used.length);
        usedBtn.title = tradedCount ? `사용·교환 합계 (교환 ${tradedCount})` : '사용 완료';
        tabs.forEach((t) => {
          const on = t.dataset.buTabBtn === tab;
          t.classList.toggle('is-on', on);
          t.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        const rows = tab === 'used' ? used : held;
        listEl.innerHTML = rows.length
          ? rows.map((x) => benefitCollectionRowHTML(x, tab)).join('')
          : `<p class="bu-empty">${tab === 'used' ? '아직 사용 완료한 혜택이 없어요.' : '보유 중인 할인권이 없어요.<br>도장판에서 혜택 구간에 닿으면 <b>○ 미수령</b> 칩을 눌러 <b>● 보유</b>로 바꿀 수 있어요.'}</p>`;
      };
      tabs.forEach((t) => t.addEventListener('click', () => {
        tab = t.dataset.buTabBtn === 'used' ? 'used' : 'held';
        paint();
      }));
      listEl.addEventListener('click', (ev) => {
        const row = ev.target.closest('[data-bu-open]');
        if (!row) return;
        openBenefitUseSheet(row.dataset.buBoard, row.dataset.buKey, Number(row.dataset.buIdx) || 0, { fromCollection: true, collectionTab: tab });
      });
      paint();
      footEl.querySelector('[data-act="close"]').addEventListener('click', closeModal);
    },
  });
}

function openBenefitUseSheet(boardId, key, idx, { fromCollection = false, collectionTab = 'held' } = {}) {
  const board = state.stamps.find((b) => b.id === boardId);
  if (!board) return;
  const view = benefitMsViews(board).find((v) => v.key === key);
  const x = view && view.items[idx];
  if (!view || !x) return;
  const it = x.item;
  const showTitle = board.showTitle || '작품';
  const boardLabel = board.title || board.showTitle || '도장판';
  const earnedInfo = benefitEarnedInfo(board, view.at);
  const ctx = { board, earnedInfo, defaultExpiresAt: view.defaultExpiresAt || '' };
  const draft = {
    status: it.status,
    usedDate: it.usedDate || '',
    usedRecordId: it.usedRecordId || '',
    expiresAt: x.expiresAt || '',
    note: it.note || '',
    showAllShows: false,
  };

  openModal({
    title: '🎟️ 혜택 사용 기록',
    body: `<div class="form" id="benefitUseForm">
      <div class="bu-info">
        <div class="bu-info-top">
          <span class="bu-show">🎭 ${esc(showTitle)}</span>
        </div>
        <div class="bu-info-main"><span class="bu-at">${view.at}회</span><b>${esc(view.label)}</b><span class="bu-idx">${idx + 1}/${view.total}매</span></div>
        <div class="bu-info-sub">${esc(boardLabel)}</div>
      </div>
      <div id="buEditorFields">${benefitUseEditorHTML(draft, ctx, 'bu')}</div>
    </div>`,
    foot: '<button type="button" class="btn ghost" data-act="close">취소</button><button type="button" class="btn primary" data-bu-save>저장</button>',
    onMount: ({ bodyEl, footEl }) => {
      const fieldEl = $('#buEditorFields', bodyEl);
      const paint = () => { fieldEl.innerHTML = benefitUseEditorHTML(draft, ctx, 'bu'); };
      const sync = () => readBenefitEditorDOM(fieldEl, 'bu', draft);
      bodyEl.addEventListener('click', (ev) => {
        const stBtn = ev.target.closest('[data-bu-status]');
        if (stBtn) {
          sync();
          const next = stBtn.dataset.buStatus;
          draft.status = next === 'got' || next === 'used' || next === 'traded' ? next : 'pending';
          if (draft.status !== 'used') draft.usedRecordId = '';
          paint();
          return;
        }
        const bookBtn = ev.target.closest('[data-bu-book]');
        if (bookBtn) {
          sync();
          const rec = state.records.find((r) => r.id === bookBtn.dataset.buBook);
          if (rec) {
            draft.usedRecordId = rec.id;
            draft.usedDate = rec.date || draft.usedDate;
            paint();
          }
          return;
        }
        if (ev.target.closest('[data-bu-showall]')) {
          sync();
          draft.showAllShows = !draft.showAllShows;
          paint();
          return;
        }
        if (ev.target.closest('[data-bu-direct]')) {
          sync();
          draft.usedRecordId = '';
          paint();
        }
      });
      bodyEl.addEventListener('input', sync);
      bodyEl.addEventListener('change', sync);
      footEl.addEventListener('click', async (ev) => {
        if (ev.target.closest('[data-act="close"]')) { closeModal(); return; }
        const btn = ev.target.closest('[data-bu-save]');
        if (!btn) return;
        sync();
        btn.disabled = true;
        const status = draft.status;
        const rec = status === 'used' && draft.usedRecordId
          ? state.records.find((r) => r.id === draft.usedRecordId)
          : null;
        const usedDate = status === 'used' ? (normalIsoDate(draft.usedDate) || (rec && rec.date) || todayISO()) : '';
        const usedRecordId = status === 'used' && rec ? rec.id : '';
        const patch = {
          status,
          usedDate,
          usedRecordId,
          expiresAt: normalIsoDate(draft.expiresAt),
          note: String(draft.note || '').trim().slice(0, 200),
          updatedAt: new Date().toISOString(),
        };
        const freshBoard = state.stamps.find((b) => b.id === boardId) || board;
        const uses = benefitUsesOf(freshBoard);
        const arr = (uses[key] || []).slice();
        if (!arr[idx]) { btn.disabled = false; return; }
        arr[idx] = normalizeBenefitUseItem({ ...arr[idx], ...patch });
        uses[key] = arr;
        try {
          await saveBoardBenefitUses(freshBoard, uses);
          renderAll();
          closeModal();
          const labelTxt = `${view.label}${view.total > 1 ? ` #${idx + 1}` : ''}`;
          if (status === 'traded') toast(`교환으로 표시했어요${patch.note ? ` — ${patch.note}` : ''} (${labelTxt})`, '⇄');
          else if (status === 'used') toast(`사용 완료 — ${labelTxt}${usedDate ? ` · ${fmtDateSlash(usedDate)}` : ''}`, '✓');
          else if (status === 'got') toast(`보유로 표시했어요 — ${labelTxt}`, '🎟️');
          else toast(`미수령으로 되돌렸어요 — ${labelTxt}`, '○');
          if (fromCollection) openBenefitCollectionSheet(collectionTab);
        } catch (err) {
          console.error(err);
          toast('혜택 상태를 저장하지 못했어요.', '⚠️');
          btn.disabled = false;
        }
      });
    },
  });
}

/* ── 좌석별 적립 설정 저장 ────────────────────────────────────────── */

async function patchSeatStamp(recId, seatIdx, patch) {
  const rec = state.records.find((r) => r.id === recId);
  if (!rec) return null;
  const entries = stampEntriesOf(rec);
  const cur = entries[seatIdx] || normalizeStampEntry(null, '');
  const nextEntry = { ...cur, ...patch };
  nextEntry.count = Math.max(1, Math.min(20, Math.round(Number(nextEntry.count) || 1)));
  nextEntry.carry = Array.isArray(nextEntry.carry) ? [...new Set(nextEntry.carry.filter(Boolean))] : [];
  nextEntry.boardId = typeof nextEntry.boardId === 'string' ? nextEntry.boardId : '';
  nextEntry.mode = nextEntry.mode === 'stamp' || nextEntry.mode === 'exclude' ? nextEntry.mode : 'auto';
  if (nextEntry.mode === 'exclude') nextEntry.carry = [];
  entries[seatIdx] = nextEntry;
  const now = new Date().toISOString();
  const nextRec = { ...rec, stampEntries: entries, updatedAt: now };
  await db.put('records', nextRec);

  /* 옛 board.assigned/skip 참조 정리 — 이제 좌석별 stampEntries 가 기준이다 */
  const boards = stampBoardsForShow(recordShowId(nextRec), nextRec.showTitle || '');
  for (const b of boards) {
    let assigned = Array.isArray(b.assigned) ? b.assigned : [];
    let skip = Array.isArray(b.skip) ? b.skip : [];
    let changed = false;
    if (assigned.includes(recId)) { assigned = assigned.filter((id) => id !== recId); changed = true; }
    if (nextEntry.mode === 'stamp' && skip.includes(recId) && (!nextEntry.boardId || nextEntry.boardId === b.id || nextEntry.carry.includes(b.id))) {
      skip = skip.filter((id) => id !== recId);
      changed = true;
    }
    if (changed) await db.put('stamps', { ...b, assigned, skip, updatedAt: now });
  }
  await loadAll();
  return nextRec;
}

/* 빈 칸이 모자라 이월 대기 중인 도장 — 새 도장판을 발급해 이어 적립한다 */
async function issueCarryBoard(recId, seatIdx) {
  const rec = state.records.find((r) => r.id === recId);
  if (!rec) return null;
  const entries = stampEntriesOf(rec);
  const cur = entries[seatIdx] || normalizeStampEntry(null, '');
  const plan = computeStampPlan();
  const st = plan.statusByRec.get(recId);
  const stSeat = st && st.seats[seatIdx];
  const boards = stampBoardsForShow(recordShowId(rec), rec.showTitle || '');
  if (!boards.length) return null;
  const sourceId = (stSeat && stSeat.boardIds && stSeat.boardIds[0]) || cur.boardId || boards[0].id;
  const source = state.stamps.find((b) => b.id === sourceId) || boards[0];
  const row = await copyBoardEmpty(source);
  if (!row || !row.id) return null;
  /* 주 도장판(boardId)은 고정하지 않고 이월 대상(carry)에만 새 도장판을 붙인다.
     (고정하면 앞선 회차보다 먼저 자리를 잡아 버려 ‘빈 칸만큼 채우고 새 판으로’ 순서가 깨진다) */
  const carry = [...new Set([...(cur.carry || []), row.id])].filter((id) => id !== cur.boardId);
  await patchSeatStamp(recId, seatIdx, {
    carry,
    mode: cur.mode === 'exclude' ? 'stamp' : cur.mode,
  });
  toast('새 도장판을 발급해서 이어 적립했어요.', '🆕');
  return row;
}

/* 빈 칸이 모자라 이월 대기 중인 도장 — 사용자가 고른 기존 도장판에 이어 적립한다 */
async function addCarryBoard(recId, seatIdx, boardId) {
  const rec = state.records.find((r) => r.id === recId);
  if (!rec) return null;
  const entries = stampEntriesOf(rec);
  const cur = entries[seatIdx] || normalizeStampEntry(null, '');
  const boards = stampBoardsForShow(recordShowId(rec), rec.showTitle || '');
  if (!boards.some((b) => b.id === boardId)) return null;
  /* 이월 대상(carry)에만 붙인다 — 주 도장판은 회차 순서대로 빈 칸에서 자동으로 정해진다 */
  const carry = [...new Set([...(cur.carry || []), boardId])].filter((id) => id !== cur.boardId);
  await patchSeatStamp(recId, seatIdx, {
    carry,
    mode: cur.mode === 'exclude' ? 'stamp' : cur.mode,
  });
  return rec;
}

/* ── 좌석별 적립 UI ────────────────────────────────────────────────── */

function stampSeatStateInfo(seatState, entry) {
  if (entry.mode === 'exclude' || seatState.state === 'excluded') return { label: '제외됨', cls: 'off', excluded: true };
  const count = seatState.count || 1;
  const placed = seatState.placed || 0;
  if (seatState.state === 'stamped') return { label: count > 1 ? `적립 중 (${count}개)` : '적립 중', cls: 'on', excluded: false };
  if (seatState.state === 'partial') return { label: `적립 중 ${placed}/${count} · 남은 도장 ${count - placed}개`, cls: 'wait', excluded: false };
  if (seatState.state === 'blocked') {
    if (seatState.reason === 'rule-show') return { label: '미적립 (같은 회차 제한)', cls: 'wait', excluded: false };
    if (seatState.reason === 'skip') return { label: '제외됨 (자동 적립 제외)', cls: 'off', excluded: false };
    if (seatState.reason === 'overflow') return { label: `이월 대기 (남은 도장 ${Math.max(0, count - placed)}개)`, cls: 'wait', excluded: false };
    return { label: '미적립 (도장판 칸 부족)', cls: 'wait', excluded: false };
  }
  return { label: '미적립', cls: 'wait', excluded: false };
}

function stampCountControlHTML(entry, effectiveCount = null) {
  const c = Math.max(1, Math.min(20, Number(effectiveCount != null ? effectiveCount : entry.count) || 1));
  const preset = [1, 2, 3, 4].includes(c);
  return `<span class="sm-count-wrap">
    <select class="sm-count" data-sm-count aria-label="적립할 도장 수">
      <option value="1"${c === 1 ? ' selected' : ''}>1개</option>
      <option value="2"${c === 2 ? ' selected' : ''}>2개 (더블)</option>
      <option value="3"${c === 3 ? ' selected' : ''}>3개 (트리플)</option>
      <option value="4"${c === 4 ? ' selected' : ''}>4개 (쿼드)</option>
      <option value="custom"${preset ? '' : ' selected'}>직접 입력</option>
    </select>
    <input type="number" class="sm-count-custom" data-sm-count-custom min="1" max="20" inputmode="numeric" value="${c}"${preset ? ' hidden' : ''} aria-label="적립할 도장 수 직접 입력">
  </span>`;
}

function stampSeatRowHTML(rec, seatIdx, seatText, entry, seatState, boards, labels) {
  const info = stampSeatStateInfo(seatState, entry);
  const excluded = info.excluded;
  const stState = seatState.state || 'pending';
  const placed = seatState.placed || 0;
  const count = seatState.count || 1;
  const blocked = !excluded && (stState === 'blocked' || stState === 'pending');
  const activeStamp = !excluded && !blocked;
  const overflowPending = !excluded && stState === 'blocked' && seatState.reason === 'overflow';
  const fullPending = !excluded && stState === 'blocked' && seatState.reason === 'full';
  const partialPending = !excluded && stState === 'partial';
  const pendingCount = partialPending || overflowPending ? Math.max(0, count - placed) : (fullPending ? count : 0);
  const showPending = pendingCount > 0;
  const curBoardId = entry.boardId || '';
  const primaryId = curBoardId || (seatState.boardIds && seatState.boardIds[0]) || '';
  const carry = entry.carry || [];
  const otherBoards = boards.filter((b) => b.id !== primaryId && !carry.includes(b.id));
  const boardPick = boards.length >= 2 ? `<select class="sm-board" data-sm-board aria-label="적립할 도장판">
      <option value=""${curBoardId ? '' : ' selected'}>자동 (만든 순서대로)</option>
      ${boards.map((b) => `<option value="${esc(b.id)}"${curBoardId === b.id ? ' selected' : ''}>${esc(labels.get(b.id) || '도장판')}</option>`).join('')}
    </select>` : '';
  return `<div class="sm-seat" data-sm-rec="${esc(rec.id)}" data-sm-seat="${seatIdx}">
    <div class="sm-seat-head">
      <span class="sm-seat-name">💺 ${esc(seatText)}</span>
      ${seatState.autoCount > 1 && entry.mode === 'auto'
        ? `<span class="sm-auto-badge" title="${esc(seatState.autoTitle || seatState.autoLabel)} — 공용 DB 이벤트에 따른 자동 적립">⚡ ${esc(seatState.autoLabel)}</span>`
        : ''}
      <span class="sm-state ${info.cls}">${esc(info.label)}</span>
    </div>
    <div class="sm-controls">
      <div class="sm-mode" role="group" aria-label="적립 상태">
        <button type="button" class="sm-mbtn${activeStamp ? ' on' : ''}" data-sm-mode="stamp" aria-pressed="${activeStamp ? 'true' : 'false'}">${activeStamp ? '적립 중' : '＋ 적립 추가'}</button>
        <button type="button" class="sm-mbtn${excluded ? ' on' : ''}" data-sm-mode="exclude" aria-pressed="${excluded ? 'true' : 'false'}" title="${excluded ? '다시 누르면 자동으로 되돌려요' : '교환·나눔·미적립으로 제외'}">${excluded ? '제외됨' : '− 제외'}</button>
      </div>
      <label class="sm-field"><span class="sm-flabel">적립 수</span>${stampCountControlHTML(entry, count)}</label>
      ${boardPick ? `<label class="sm-field"><span class="sm-flabel">도장판</span>${boardPick}</label>` : ''}
    </div>
    ${showPending ? `<div class="sm-pending">
      <span class="sm-pending-note">💮 남은 도장 <b>${pendingCount}개</b></span>
      <div class="sm-pending-acts">
        <button type="button" class="btn soft sm" data-sm-carry-new>🆕 새 도장판 발급해서 이어 적립</button>
        ${otherBoards.length ? `<select class="sm-carry-pick" data-sm-carry-pick aria-label="기존 다른 도장판에 이어 적립">
          <option value="">기존 다른 도장판 선택…</option>
          ${otherBoards.map((b) => `<option value="${esc(b.id)}">${esc(labels.get(b.id) || '도장판')}</option>`).join('')}
        </select>` : ''}
      </div>
    </div>` : ''}
  </div>`;
}

function stampRecordBlockHTML(rec, { boards, labels, plan, withHeader = false }) {
  const entries = stampEntriesOf(rec);
  const seats = stampSeatsOf(rec);
  const st = plan.statusByRec.get(rec.id);
  const seatStates = st ? st.seats : seats.map((s, i) => ({
    idx: i, seat: s.seat, mode: entries[i].mode, count: 1, placed: 0, state: 'pending', reason: '', boardIds: [],
  }));
  const pendingTotal = seatStates.reduce((n, s) => n
    + (s.state === 'partial' ? Math.max(0, (s.count || 1) - s.placed) : 0)
    + (s.state === 'blocked' && s.reason === 'overflow' ? (s.count || 1) : 0), 0);
  const rows = seats.map((s, si) => stampSeatRowHTML(rec, si, s.seat, entries[si], seatStates[si], boards, labels)).join('');
  const header = withHeader
    ? `<div class="sm-rec-head">
        <span class="sm-rec-date">${esc(fmtDateLong(rec.date))}${rec.time ? ` ${esc(rec.time)}` : ''}</span>
        ${rec.bookingNo ? `<span class="sm-rec-sub">예매 ${esc(rec.bookingNo)}</span>` : ''}
      </div>`
    : '';
  return `<div class="sm-rec" data-sm-rec="${esc(rec.id)}">
    ${header}
    ${pendingTotal > 0 ? `<div class="sm-pending-badge">💮 남은 도장 ${pendingTotal}개</div>` : ''}
    <div class="sm-seats">${rows}</div>
  </div>`;
}

/* 도장판 회차 관리(수정 모달·🔀 회차 배정 모달) 목록 — 지난 실예매 회차 전부를 좌석별로 */
function stampManageListHTML(showId) {
  const boards = stampBoardsForShow(showId);
  if (!boards.length) return '';
  const labels = boardDisplayLabels(boards);
  const plan = computeStampPlan();
  const pool = bookedPastRecords(showId, boards[0] ? boards[0].showTitle : '');
  if (!pool.length) {
    return '<p class="field-hint">아직 관람이 끝난 실예매 회차가 없어요. 관람이 끝난 회차는 자동으로 찍혀요.</p>';
  }
  return pool.map((r) => stampRecordBlockHTML(r, { boards, labels, plan, withHeader: true })).join('');
}

/* 좌석별 적립 컨트롤(＋ 적립 추가 / − 제외 / 적립 수 / 도장판 / 이어 적립) 공통 처리.
   컨트롤을 담은 컨테이너의 innerHTML 을 갈아끼워도 리스너가 유지되도록 컨테이너에 위임한다. */
function bindStampManage(container, { onChange } = {}) {
  if (!container) return () => {};
  const after = async () => { if (typeof onChange === 'function') await onChange(); };
  const seatOf = (target) => target.closest('[data-sm-seat]');
  const onClick = async (ev) => {
    const modeBtn = ev.target.closest('[data-sm-mode]');
    if (modeBtn) {
      ev.preventDefault();
      const seatEl = seatOf(modeBtn);
      if (!seatEl) return;
      const recId = seatEl.dataset.smRec;
      const seatIdx = Number(seatEl.dataset.smSeat);
      const rec = state.records.find((r) => r.id === recId);
      if (!rec) return;
      const cur = stampEntriesOf(rec)[seatIdx] || normalizeStampEntry(null, '');
      const want = modeBtn.dataset.smMode;
      let patch;
      if (want === 'exclude') {
        /* 103차 → 130차 — 양도 좌석은 기본이 제외라서 ‘제외됨’을 누르면 적립으로 바뀐다 */
        const givenSeat = !seatIsOwn(seatItemsOf(rec)[seatIdx]);
        if (cur.mode === 'exclude') patch = { mode: 'auto', carry: [] };
        else if (cur.mode === 'auto' && givenSeat) patch = { mode: 'stamp' };
        else patch = { mode: 'exclude' };
      } else {
        if (cur.mode === 'stamp') return;
        patch = { mode: 'stamp' };
      }
      modeBtn.disabled = true;
      try {
        await patchSeatStamp(recId, seatIdx, patch);
        await after();
      } catch (err) {
        console.error(err);
        toast('도장판 적립 설정을 저장하지 못했어요.', '⚠️');
        modeBtn.disabled = false;
      }
      return;
    }
    const carryNew = ev.target.closest('[data-sm-carry-new]');
    if (carryNew) {
      const seatEl = seatOf(carryNew);
      if (!seatEl) return;
      carryNew.disabled = true;
      try {
        await issueCarryBoard(seatEl.dataset.smRec, Number(seatEl.dataset.smSeat));
        await after();
      } catch (err) {
        console.error(err);
        toast('새 도장판을 발급하지 못했어요.', '⚠️');
        carryNew.disabled = false;
      }
    }
  };
  const onChangeEv = async (ev) => {
    const seatEl = seatOf(ev.target);
    if (!seatEl) return;
    const recId = seatEl.dataset.smRec;
    const seatIdx = Number(seatEl.dataset.smSeat);
    const rec = state.records.find((r) => r.id === recId);
    if (!rec) return;
    const cur = stampEntriesOf(rec)[seatIdx] || normalizeStampEntry(null, '');
    try {
      const countSel = ev.target.closest('[data-sm-count]');
      if (countSel) {
        const custom = seatEl.querySelector('[data-sm-count-custom]');
        if (custom) custom.hidden = countSel.value !== 'custom';
        if (countSel.value === 'custom') { if (custom) { try { custom.focus(); } catch (_) { /* noop */ } } return; }
        const n = Math.max(1, Math.min(20, Number(countSel.value) || 1));
        await patchSeatStamp(recId, seatIdx, { count: n, mode: 'stamp' });
        await after();
        return;
      }
      const customInp = ev.target.closest('[data-sm-count-custom]');
      if (customInp) {
        const n = Math.max(1, Math.min(20, Math.round(Number(customInp.value) || 1)));
        customInp.value = String(n);
        await patchSeatStamp(recId, seatIdx, { count: n, mode: 'stamp' });
        await after();
        return;
      }
      const boardSel = ev.target.closest('[data-sm-board]');
      if (boardSel) {
        const boardId = boardSel.value;
        const patch = { boardId, carry: [] };
        if (boardId) patch.mode = 'stamp';
        await patchSeatStamp(recId, seatIdx, patch);
        await after();
        return;
      }
      const carryPick = ev.target.closest('[data-sm-carry-pick]');
      if (carryPick && carryPick.value) {
        await addCarryBoard(recId, seatIdx, carryPick.value);
        await after();
      }
    } catch (err) {
      console.error(err);
      toast('도장판 적립 설정을 저장하지 못했어요.', '⚠️');
    }
  };
  container.addEventListener('click', onClick);
  container.addEventListener('change', onChangeEv);
  return () => {
    container.removeEventListener('click', onClick);
    container.removeEventListener('change', onChangeEv);
  };
}

/* ── 도장판 목록 ───────────────────────────────────────────────────── */

/* 104차 — 도장판의 ‘최근 관람일’.
   그 도장판에 실제로 적립된 회차 중 가장 최근 date+time,
   없으면 같은 작품의 가장 최근 실예매/관람일(booked), 그것도 없으면 createdAt 뒤쪽 배치. */
function boardRecentWatchInfo(board, slots, showId, showTitle) {
  let latest = '';
  for (const slot of slots || []) {
    const rec = slot && slot.rec;
    if (!rec || !rec.date) continue;
    const key = `${rec.date} ${rec.time || ''}`.trim();
    if (key > latest) latest = key;
  }
  if (!latest) {
    for (const r of state.records) {
      if (!r || !r.date || r.status !== 'booked') continue;
      if (!recordMatchesShowRef(r, showId, showTitle)) continue;
      const key = `${r.date} ${r.time || ''}`.trim();
      if (key > latest) latest = key;
    }
  }
  return {
    hasDate: !!latest,
    key: latest,
    created: String(board.createdAt || ''),
    id: String(board.id || ''),
  };
}

/* 104차 — 최근 관람순 정렬. 관람일 있는 판이 먼저, 빈 판은 뒤쪽(만든 날 내림차순).
   같은 날이면 최근에 만든(뒤 번호) 판이 위로 온다. */
function compareStampRecent(a, b) {
  if (a.hasDate !== b.hasDate) return a.hasDate ? -1 : 1;
  if (a.hasDate) {
    const byDate = b.key.localeCompare(a.key);
    if (byDate) return byDate;
  }
  return b.created.localeCompare(a.created) || b.id.localeCompare(a.id);
}

/* ── 171차 — 도장판의 재관람 공지 자동 채움 ───────────────────────────
   `catalog/revisit-cards.json`에 작품별로 보관한 재관람·다관람 공지 중
   대표 공지 하나를 골라 도장판에 이미지·안내·출처 링크를 자동으로 보여 준다.
   · 도장판을 새로 만들면 대표 공지 id 가 `noticeId` 로 저장된다.
   · 공지를 고르면 `noticeId`, 끄면 `noticeOff` 가 저장된다.
   · 사용자가 직접 고친 제목·메모·링크는 `noticeTitle`·`noticeMemo`·`noticeUrl` 로
     저장되어 자동 공지보다 먼저 쓰인다(자동 채움은 사용자의 값을 덮어쓰지 않는다).
   · 사용자가 직접 올린 도장판 이미지(`board.image`)는 공지 이미지보다 우선한다. */
function revisitShowOfBoard(board) {
  if (!board) return null;
  const key = boardShowKey(board);
  const ref = showRefOf(board.showId, board.showTitle || board.title || '');
  const ids = [key, ref && ref.id, board.showId].filter(Boolean);
  for (const id of ids) {
    if (id.startsWith('id:') || id.startsWith('title:')) continue;
    const hit = (state.revisits || []).find((s) => s && s.showId === id);
    if (hit) return hit;
  }
  /* v3 · 40차 — 도장판에 적힌 작품명이 별칭(`브넘`)·괄호 부제(`브로큰 넘버스 (26)`·`브로큰 넘버스`)
     ·장르 말머리만 달라도 같은 작품의 재관람 공지로 잇는다. */
  const hints = [board.showTitle, ref && ref.title, board.title]
    .map((x) => String(x || '').trim()).filter(Boolean);
  for (const hint of hints) {
    const hit = cat.revisitShowFor(state.revisits || [], '', hint);
    if (hit) return hit;
  }
  return null;
}

function noticeImageList(notice) {
  /* 176차 — images 안에 role:'card'(혜택 안내 카드 그래픽)가 있으면 대표(첫 장)로 올린다.
     문자열 배열·role 이 없는 기존 형식은 순서 그대로 쓴다. */
  return (notice && Array.isArray(notice.images) ? notice.images : [])
    .map((x, i) => ({
      src: typeof x === 'string' ? x : ((x && (x.src || x.url)) || ''),
      card: !!(x && typeof x === 'object' && x.role === 'card'),
      i,
    }))
    .filter((x) => x.src)
    .sort((a, b) => (Number(b.card) - Number(a.card)) || (a.i - b.i))
    .map((x) => x.src);
}

/* 이 도장판에 지금 보여 줄 공지 — 없으면 null(빈 상태). */
function boardNoticeView(board) {
  if (!board) return null;
  const rshow = revisitShowOfBoard(board);
  const notices = (rshow && Array.isArray(rshow.notices)) ? rshow.notices : [];
  const customTitle = String(board.noticeTitle || '').trim();
  const customMemo = String(board.noticeMemo || '').trim();
  const customUrl = String(board.noticeUrl || '').trim();
  const hasCustom = !!(customTitle || customMemo || customUrl);
  let picked = null;
  if (board.noticeId) picked = notices.find((n) => n.id === board.noticeId) || null;
  if (!picked && !board.noticeOff && notices.length) {
    /* 예전 도장판에 사용자가 직접 올린 이미지가 있으면 공지 이미지를 자동으로 끼워 넣지 않는다 */
    const userImageOnly = !!board.image && !board.noticeId && !hasCustom;
    if (!userImageOnly) picked = cat.pickRevisitNotice(notices);
  }
  if (!picked && !hasCustom) return null;
  const images = board.image ? [] : noticeImageList(picked);
  return {
    rshow, notices, picked, hasCustom,
    title: customTitle || (picked && picked.title) || '재관람 공지',
    summary: customMemo || (picked && picked.summary) || '',
    url: customUrl || (picked && picked.sourceUrl) || '',
    date: (picked && picked.date) || '',
    kind: (picked && picked.kind) || '',
    images,
    isAuto: !board.noticeId && !hasCustom && !!picked,
  };
}

function boardNoticeHTML(board) {
  const v = boardNoticeView(board);
  if (!v) return '';
  const firstImg = v.images[0] || '';
  const extra = v.images.slice(1);
  const count = v.notices.length;
  return `<div class="sb-notice" data-notice-board="${esc(board.id)}">
    <div class="sb-notice-top">
      <span class="sb-notice-tag">📌 ${v.picked ? '재관람 공지' : '공지 메모'}${v.isAuto ? ' · 자동' : ''}</span>
      ${v.date ? `<span class="sb-notice-date">${esc(v.date)}</span>` : ''}
    </div>
    ${firstImg ? `<button type="button" class="sb-notice-img" data-zoom="${esc(firstImg)}" data-zoom-label="${esc(v.title)}" aria-label="${esc(v.title)} 크게 보기"><img src="${esc(firstImg)}" alt="${esc(v.title)}" loading="lazy" decoding="async"></button>` : ''}
    ${extra.length ? `<div class="sb-notice-thumbs">${extra.map((src) => `<button type="button" class="sb-notice-thumb" data-zoom="${esc(src)}" data-zoom-label="${esc(v.title)}" aria-label="공지 이미지 크게 보기"><img src="${esc(src)}" alt="" loading="lazy" decoding="async"></button>`).join('')}</div>` : ''}
    <div class="sb-notice-body">
      <div class="sb-notice-title">${esc(v.title)}</div>
      ${v.summary ? `<p class="sb-notice-sum">${esc(v.summary)}</p>` : ''}
      <div class="sb-notice-links">
        ${v.url ? `<a class="sb-notice-src" href="${esc(v.url)}" target="_blank" rel="noopener noreferrer">원문 보기 ↗</a>` : ''}
        ${count ? `<button type="button" class="sb-notice-more" data-notice-list="${esc(board.id)}">📋 공지 ${count}건 모두 보기</button>` : ''}
      </div>
    </div>
  </div>`;
}

/* v3 · 44차 — 재관람 혜택 팝업의 공지 분류·정렬 규칙(모든 작품 공통).
   · 보조(접힘): 일회성 적립·도장 이벤트, 예매처 일반 할인표 — 카탈로그의 공지는 그대로 두고 표시만 나눈다.
   · 메인(펼침): 혜택 안내 본문 → 실물 카드 공개 → 할인권·교환권 공개 → 수령·트랙리스트·변경·기타. */
const REVISIT_SUB_EVENT_KIND = /적립|도장\s*(?:이벤트|적립|데이|위크)/;
const REVISIT_SUB_EVENT_TITLE = /더블\s*적립|트리플\s*적립|적립\s*데이|적립\s*위크|적립\s*week|적립\s*이벤트|도장\s*(?:적립|위크|데이|2배|3배)/i;
const REVISIT_CORE_KIND = /재관람\s*카드|매니아\s*카드|다관람|재관람\s*혜택/;
const REVISIT_GUIDE_TITLE = /혜택\s*안내|카드\s*안내|CARD\s*안내|다관람\s*혜택|발급|이용\s*안내/i;
const REVISIT_TICKET_TABLE = /할인정보|할인표/;
const REVISIT_HARD = /수령|입고|연장|소진|지연|변경|위조|중단|종료|품절|오류|트랙\s*리스트|당첨|발표|응모/;

function revisitNoticeIsEvent(n) {
  return REVISIT_SUB_EVENT_KIND.test(String(n.kind || '')) || REVISIT_SUB_EVENT_TITLE.test(String(n.title || ''));
}

/* 보조(접힘) 묶음으로 보낼 공지인지 — 적립·도장 이벤트, 예매처 일반 할인표.
   예매처(source:'ticket')에서 긁어온 것이어도 재관람·매니아 카드 혜택 안내 본문은 메인에 남긴다. */
function revisitNoticeIsSecondary(n) {
  const title = String(n.title || '');
  const kind = String(n.kind || '');
  if (revisitNoticeIsEvent(n)) return true;
  const core = REVISIT_GUIDE_TITLE.test(title) || REVISIT_CORE_KIND.test(kind);
  if ((String(n.source || '') === 'ticket' || REVISIT_TICKET_TABLE.test(title)) && !core) return true;
  return false;
}

/* 제목 앞머리(대시·가운뎃점 앞)만으로 공지의 주제를 판단한다.
   예: `재관람카드 혜택 안내 — 3회차 40% 할인권 …` → 주제는 `혜택 안내`. */
function revisitNoticeHead(n) {
  return String(n.title || '').split(/\s+[—–]\s+|\s+-\s+/)[0].split(/\s+·\s+/)[0].trim();
}

/* 1 혜택 안내 본문 · 2 실물 카드 공개 · 3 할인권·교환권 공개 · 4 수령·트랙리스트·변경·기타 */
function revisitNoticeRank(n) {
  const head = revisitNoticeHead(n);
  const kind = String(n.kind || '');
  const hard = REVISIT_HARD.test(head);
  if (!hard && /(?:혜택\s*안내|(?:카드|CARD)[^—–]{0,24}안내|다관람\s*혜택|혜택\s*공지|이용\s*안내)/i.test(`${head} ${kind}`)
    && !/실물|공개|할인권|교환권|쿠폰/.test(head)) return 1;
  if (!hard && /(?:실물\s*공개|(?:카드|CARD)[^—–]{0,40}공개|디자인\s*공개|도장\s*공개|구성\s*공개|MD\s*공개)/i.test(head)) return 2;
  if (!hard && /할인권|교환권|할인쿠폰|쿠폰/.test(head)) return 3;
  return 4;
}

function compareRevisitMainNotices(a, b) {
  return revisitNoticeRank(a) - revisitNoticeRank(b)
    || String(b.date || '').localeCompare(String(a.date || ''))
    || String(a.id || '').localeCompare(String(b.id || ''));
}

/* 보조 그룹: 적립 이벤트 → 할인표 순, 같은 종류끼리는 날짜 내림차순 → ID 오름차순 */
function compareRevisitSubNotices(a, b) {
  return Number(revisitNoticeIsEvent(b)) - Number(revisitNoticeIsEvent(a))
    || String(b.date || '').localeCompare(String(a.date || ''))
    || String(a.id || '').localeCompare(String(b.id || ''));
}

/* 191차 — 작품 헤더의 `재관람 혜택` 버튼 → 그 작품의 재관람·다관람 공지 이미지/안내 뷰어.
   도장판마다 흩어져 있던 `🖼️ 도장판 이미지` 버튼을 작품 헤더 한 곳으로 모으고,
   공지 이미지(크게 보기) · 제목 · 안내 · 원문 링크와 도장판에 직접 올린 이미지·메모를 함께 보여 준다. */
function openRevisitBenefitSheet(groupKey) {
  const boards = state.stamps.filter((b) => (boardShowKey(b) || `title:${b.showTitle || ''}`) === groupKey);
  const first = boards[0] || null;
  const resolvedShow = showById(groupKey) || null;
  const showTitle = (resolvedShow && resolvedShow.title) || (first && first.showTitle) || '';
  const showId = (resolvedShow && resolvedShow.id) || (first && first.showId) || '';
  const rshow = (first && revisitShowOfBoard(first)) || cat.revisitShowFor(state.revisits || [], showId, showTitle);
  const notices = (rshow && Array.isArray(rshow.notices)) ? rshow.notices.slice() : [];
  const currentIds = new Set();
  const customViews = [];
  for (const b of boards) {
    const v = boardNoticeView(b);
    if (v && v.picked && v.picked.id) currentIds.add(v.picked.id);
    if (v && v.hasCustom) customViews.push({ board: b, view: v });
  }
  /* v3 · 44차 — 핵심 혜택 안내(메인)와 적립 이벤트·예매처 할인표(보조)를 나눠 각각 정렬한다. */
  const mainNotices = notices.filter((n) => !revisitNoticeIsSecondary(n)).sort(compareRevisitMainNotices);
  const subNotices = notices.filter((n) => revisitNoticeIsSecondary(n)).sort(compareRevisitSubNotices);
  const labels = boardDisplayLabels(boards);
  const imageViews = boards.map((b) => ({ board: b, url: boardImageUrl(b) })).filter((x) => x.url);

  const noticeCardHTML = (n) => {
    const imgs = noticeImageList(n);
    const firstImg = imgs[0] || '';
    const extra = imgs.slice(1);
    const on = currentIds.has(n.id);
    const tag = n.kind || '재관람 혜택 공지';
    return `<div class="rvb-card${on ? ' on' : ''}" data-notice-card="${esc(n.id || '')}">
      <div class="rvb-card-top">
        <span class="sb-notice-tag">♻️ ${esc(tag)}</span>
        ${n.date ? `<span class="sb-notice-date">${esc(n.date)}</span>` : ''}
      </div>
      ${firstImg ? `<button type="button" class="sb-notice-img" data-zoom="${esc(firstImg)}" data-zoom-label="${esc(n.title || '재관람 공지')}" aria-label="${esc(n.title || '재관람 공지')} 크게 보기"><img src="${esc(firstImg)}" alt="${esc(n.title || '재관람 공지')}" loading="lazy" decoding="async"></button>` : ''}
      ${extra.length ? `<div class="sb-notice-thumbs">${extra.map((src) => `<button type="button" class="sb-notice-thumb" data-zoom="${esc(src)}" data-zoom-label="${esc(n.title || '재관람 공지')}" aria-label="공지 이미지 크게 보기"><img src="${esc(src)}" alt="" loading="lazy" decoding="async"></button>`).join('')}</div>` : ''}
      <div class="sb-notice-body">
        <div class="sb-notice-title">${esc(n.title || '재관람 공지')}</div>
        ${n.summary ? `<p class="rvb-sum">${esc(n.summary)}</p>` : ''}
        ${n.sourceUrl ? `<div class="sb-notice-links"><a class="sb-notice-src" href="${esc(n.sourceUrl)}" target="_blank" rel="noopener noreferrer">원문 보기 ↗</a></div>` : ''}
      </div>
    </div>`;
  };

  const customCardHTML = ({ board, view }) => `<div class="rvb-card">
    <div class="rvb-card-top">
      <span class="sb-notice-tag">📝 공지 메모</span>
      <span class="sb-notice-date">${esc(labels.get(board.id) || board.title || '도장판')}</span>
    </div>
    <div class="sb-notice-body">
      <div class="sb-notice-title">${esc(view.title)}</div>
      ${view.summary ? `<p class="rvb-sum">${esc(view.summary)}</p>` : ''}
      ${view.url ? `<div class="sb-notice-links"><a class="sb-notice-src" href="${esc(view.url)}" target="_blank" rel="noopener noreferrer">원문 보기 ↗</a></div>` : ''}
    </div>
  </div>`;

  const imageCardHTML = ({ board, url }) => `<div class="rvb-card">
    <div class="rvb-card-top">
      <span class="sb-notice-tag">🖼️ 직접 올린 이미지</span>
      <span class="sb-notice-date">${esc(labels.get(board.id) || board.title || '도장판')}</span>
    </div>
    <button type="button" class="sb-notice-img" data-zoom="${esc(url)}" data-zoom-label="${esc(labels.get(board.id) || board.title || '도장판')} 이미지" aria-label="직접 올린 이미지 크게 보기"><img src="${esc(url)}" alt="직접 올린 이미지" loading="lazy" decoding="async"></button>
  </div>`;

  /* v3 · 40차 — 재관람 혜택 팝업 표시 정리:
     · `board.image` 는 `🖼️ 직접 올린 이미지` 로 부른다(실제 도장판 사진일 수도, 혜택 공지 이미지를 다시 올린 것일 수도 있다).
     · 공지 카드(공용 공지·직접 적은 공지 메모)가 하나라도 있으면 직접 올린 이미지는
       `<details class="rvb-fold">` 안에 접어 둔다(기본 닫힘 — 필요할 때만 펼쳐 본다).
     · 공지 카드가 없을 때는 빈 화면이 되지 않도록 기존처럼 바로 펼쳐 보여 준다.
     v3 · 44차 — 보조(적립 이벤트·예매처 할인표)는 핵심 혜택 안내가 1건 이상일 때만
     `<details class="rvb-fold">` 로 접고, 핵심이 0건이면 접지 않고 바로 보여 준다. */
  const coreCards = [...mainNotices.map(noticeCardHTML), ...customViews.map(customCardHTML)];
  const subCards = subNotices.map(noticeCardHTML);
  const imageCards = imageViews.map(imageCardHTML);
  const subFoldHTML = `<details class="rvb-fold" data-rvb-sub="1"><summary class="rvb-fold-sum">📋 적립 이벤트 · 할인표 (${subNotices.length}건) 보기</summary><div class="rvb-list rvb-fold-body">${subCards.join('')}</div></details>`;
  const imageFoldHTML = `<details class="rvb-fold" data-rvb-images="1"><summary class="rvb-fold-sum">🖼️ 직접 올린 이미지 (${imageViews.length}장) 보기</summary><div class="rvb-list rvb-fold-body">${imageCards.join('')}</div></details>`;
  let listHTML = '';
  if (coreCards.length) {
    listHTML = `<div class="rvb-list" data-rvb-main="1">${coreCards.join('')}</div>`;
    if (subCards.length) listHTML += subFoldHTML;
    if (imageCards.length) listHTML += imageFoldHTML;
  } else if (subCards.length) {
    /* 핵심 혜택 안내가 없는 작품 — 보조 공지도 접지 않고 바로 보여 준다 */
    listHTML = `<div class="rvb-list" data-rvb-sub-open="1">${subCards.join('')}</div>`;
    if (imageCards.length) listHTML += imageFoldHTML;
  } else if (imageCards.length) {
    listHTML = `<div class="rvb-list">${imageCards.join('')}</div>`;
  }
  const body = `<div class="rvb-wrap">
    ${showTitle ? `<p class="set-note" style="margin-top:0"><b>${esc(showTitle)}</b>의 재관람·다관람 혜택 공지예요. 이미지를 누르면 크게 볼 수 있어요.</p>` : ''}
    ${listHTML
      ? listHTML
      : '<p class="field-hint" style="margin:0">이 작품에 보관된 재관람 혜택 공지가 없어요.<br>도장판 <b>수정</b>에서 도장판 이미지나 공지 문구를 직접 넣을 수 있어요.</p>'}
  </div>`;
  openModal({
    title: '♻️ 재관람 혜택',
    body,
    foot: '<button type="button" class="btn primary" data-act="close">닫기</button>',
    onMount: ({ bodyEl, footEl }) => {
      const onClick = (ev) => {
        const zoom = ev.target.closest('[data-zoom]');
        if (!zoom) return;
        ev.preventDefault();
        openLightbox(zoom.dataset.zoom, { label: zoom.dataset.zoomLabel || '재관람 혜택' });
      };
      bodyEl.addEventListener('click', onClick);
      const closeBtn = footEl.querySelector('[data-act="close"]');
      if (closeBtn) closeBtn.addEventListener('click', closeModal);
      modalCleanup = () => { bodyEl.removeEventListener('click', onClick); };
    },
  });
}

/* 도장판 카드에서 `공지 N건 모두 보기` — 목록에서 다른 공지를 골라 바꾼다. */
function openNoticeListSheet(boardId) {
  const board = state.stamps.find((b) => b.id === boardId);
  if (!board) return;
  const rshow = revisitShowOfBoard(board);
  if (!rshow || !Array.isArray(rshow.notices) || !rshow.notices.length) {
    toast('이 작품에 보관된 재관람 공지가 없어요.', '📌');
    return;
  }
  const current = boardNoticeView(board);
  const currentId = current && current.picked ? current.picked.id : '';
  const def = cat.pickRevisitNotice(rshow.notices);
  const notices = rshow.notices.slice().sort((a, b) => {
    if (a.id === currentId) return -1;
    if (b.id === currentId) return 1;
    return String(b.date || '').localeCompare(String(a.date || '')) || String(a.id).localeCompare(String(b.id));
  });
  const itemHTML = (n) => {
    const imgs = noticeImageList(n);
    const thumb = imgs[0];
    const on = n.id === currentId;
    return `<div class="nl-item${on ? ' on' : ''}">
      ${thumb ? `<button type="button" class="nl-thumb" data-nl-zoom="${esc(thumb)}" data-nl-zoom-label="${esc(n.title || '재관람 공지')}" aria-label="공지 이미지 크게 보기"><img src="${esc(thumb)}" alt="" loading="lazy" decoding="async">${imgs.length > 1 ? `<span class="nl-thumb-n">${imgs.length}장</span>` : ''}</button>` : '<span class="nl-thumb nl-thumb-empty" aria-hidden="true">📌</span>'}
      <div class="nl-main">
        <div class="nl-title">${esc(n.title || '재관람 공지')}</div>
        <div class="nl-meta">${n.date ? `${esc(n.date)}${n.kind ? ' · ' : ''}` : ''}${n.kind ? esc(n.kind) : ''}</div>
        ${n.summary ? `<p class="nl-sum">${esc(n.summary)}</p>` : ''}
        <div class="nl-actions">
          <button type="button" class="btn ${on ? 'soft' : 'primary'} sm" data-nl-pick="${esc(board.id)}" data-nl-id="${esc(n.id)}"${on ? ' disabled' : ''}>${on ? '지금 표시 중' : '이 공지로 설정'}</button>
          ${n.sourceUrl ? `<a class="btn ghost sm" href="${esc(n.sourceUrl)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none">원문 ↗</a>` : ''}
          ${imgs.length > 1 ? imgs.slice(1).map((src, i) => `<button type="button" class="btn ghost sm" data-nl-zoom="${esc(src)}" data-nl-zoom-label="${esc(n.title || '재관람 공지')}">🖼️ ${i + 2}</button>`).join('') : ''}
        </div>
      </div>
    </div>`;
  };
  openModal({
    title: `📌 재관람 공지 ${rshow.notices.length}건`,
    body: `<div class="notice-list">
      <p class="set-note" style="margin-top:0"><b>${esc(board.title || rshow.title || '도장판')}</b>에 표시할 공지를 골라 주세요. 고른 공지는 이 기기에 저장되고, 나중에 자동으로 바뀌지 않아요.</p>
      ${notices.map(itemHTML).join('')}
      <div class="nl-foot">
        <button type="button" class="btn ghost sm" data-nl-reset="${esc(board.id)}">↩️ 대표 공지로 되돌리기</button>
      </div>
    </div>`,
    foot: '<button type="button" class="btn primary" data-act="close">닫기</button>',
    onMount: ({ bodyEl, footEl }) => {
      bodyEl.addEventListener('click', async (ev) => {
        const zoom = ev.target.closest('[data-nl-zoom]');
        if (zoom) { openLightbox(zoom.dataset.nlZoom, { label: zoom.dataset.nlZoomLabel || '재관람 공지' }); return; }
        const pick = ev.target.closest('[data-nl-pick]');
        if (pick) {
          const bid = pick.dataset.nlPick;
          const b = state.stamps.find((x) => x.id === bid);
          const id = pick.dataset.nlId;
          if (!b || !id) return;
          pick.disabled = true;
          try {
            const next = { ...b, noticeId: id, noticeOff: false, updatedAt: new Date().toISOString() };
            delete next.noticeOff;
            await db.put('stamps', next);
            await loadAll();
            renderAll();
            closeModal();
            toast('이 공지를 도장판에 표시할게요.', '📌');
          } catch (err) {
            console.error(err);
            toast('공지를 바꾸지 못했어요.', '⚠️');
            pick.disabled = false;
          }
          return;
        }
        const reset = ev.target.closest('[data-nl-reset]');
        if (reset) {
          const b = state.stamps.find((x) => x.id === reset.dataset.nlReset);
          const d = cat.pickRevisitNotice(rshow.notices);
          if (!b || !d) return;
          reset.disabled = true;
          try {
            const next = { ...b, noticeId: d.id, updatedAt: new Date().toISOString() };
            delete next.noticeOff;
            await db.put('stamps', next);
            await loadAll();
            renderAll();
            closeModal();
            toast('대표 공지로 되돌렸어요.', '↩️');
          } catch (err) {
            console.error(err);
            toast('공지를 되돌리지 못했어요.', '⚠️');
            reset.disabled = false;
          }
        }
      });
      footEl.querySelector('[data-act="close"]').addEventListener('click', closeModal);
    },
  });
}

/* 194차 — 도장판 탭 상단 `🎟️ 보유 할인권 N매` 요약 칩 */
function walletChipHTML() {
  const wallet = benefitWalletSummary();
  if (!wallet.items.length) return '';
  const doneBits = [];
  if (wallet.used.length) doneBits.push(`<span class="bwc-stat used">✓ 사용 ${wallet.used.length}</span>`);
  if (wallet.traded.length) doneBits.push(`<span class="bwc-stat traded">⇄ 교환 ${wallet.traded.length}</span>`);
  const aria = `보유 할인권 ${wallet.held.length}매${wallet.used.length ? ` · 사용 ${wallet.used.length}` : ''}${wallet.traded.length ? ` · 교환 ${wallet.traded.length}` : ''} 모아보기`;
  return `<button type="button" class="benefit-wallet-chip${wallet.urgent.length ? ' has-urgent' : ''}" data-benefit-wallet aria-label="${esc(aria)}">
      <span aria-hidden="true">🎟️</span> 보유 할인권 <b>${wallet.held.length}</b>매${wallet.urgent.length ? `<span class="bwc-urgent">임박 ${wallet.urgent.length}매</span>` : ''}${doneBits.length ? `<span class="bwc-done">${doneBits.join('')}</span>` : ''}
    </button>`;
}

function renderStampsPanel() {
  pruneBoardImageCache();
  const boards = state.stamps.slice().sort((a, b) => String(a.showTitle || '').localeCompare(String(b.showTitle || ''), 'ko')
    || String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
    || String(a.id).localeCompare(String(b.id)));
  const plan = computeStampPlan();
  const slotsMap = plan.slotsByBoard;

  const shows = new Set(boards.map((b) => boardShowKey(b) || b.showId || ''));
  let totalStamps = 0;
  for (const b of boards) totalStamps += (slotsMap.get(b.id) || []).filter(slotFilled).length;

  els.stampSummary.innerHTML = boards.length
    ? [
      `<span class="stat-pill">도장판 <b>${boards.length}</b>장</span>`,
      `<span class="stat-pill">작품 <b>${shows.size}</b>개</span>`,
      `<span class="stat-pill">모은 도장 <b>${totalStamps}</b>개</span>`,
      walletChipHTML(),
    ].join('')
    : '<span class="stat-pill">아직 만든 도장판이 없어요</span>';

  els.stampsEmpty.hidden = boards.length > 0;
  if (!boards.length) {
    stampFilterKey = '';
    els.stampFilterBar.hidden = true;
    els.stampFilterBar.innerHTML = '';
    els.stampsList.innerHTML = '';
    return;
  }

  /* 75차 — 작품별로 묶는다. 묶음 머리에 그 작품이 미리 골라진 `＋ 도장판 추가` 버튼.
     102차 — showId가 오래되어 어긋난 도장판도 같은 작품 묶음으로 모은다. */
  const groups = [];
  const groupByShow = new Map();
  for (const board of boards) {
    const key = boardShowKey(board) || `title:${board.showTitle || ''}`;
    if (!groupByShow.has(key)) {
      const gShow = showById(key);
      const g = {
        key,
        showId: (gShow && gShow.id) || '',
        showTitle: (gShow && gShow.title) || board.showTitle || '',
        boards: [],
      };
      groupByShow.set(key, g);
      groups.push(g);
    }
    groupByShow.get(key).boards.push(board);
  }

  /* 104차 — 만든 순서(번호순) + 표시 이름 + 최근 관람일 계산 */
  const recentByBoard = new Map();
  for (const g of groups) {
    g.boards.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
      || String(a.id).localeCompare(String(b.id)));
    g.labels = boardDisplayLabels(g.boards);
    for (const b of g.boards) {
      recentByBoard.set(b.id, boardRecentWatchInfo(b, slotsMap.get(b.id) || [], g.showId, g.showTitle));
    }
  }

  /* 104차 — 작품 칩 순서 = 그 작품에서 가장 최근인 도장판 기준(최근 관람순) */
  const topBoardOf = (g) => g.boards.slice()
    .sort((a, b) => compareStampRecent(recentByBoard.get(a.id), recentByBoard.get(b.id)))[0];
  groups.sort((a, b) => compareStampRecent(recentByBoard.get(topBoardOf(a).id), recentByBoard.get(topBoardOf(b).id))
    || String(a.showTitle || '').localeCompare(String(b.showTitle || ''), 'ko'));

  /* 104차 — 고른 공연이 사라졌으면(삭제로 0장) 자동으로 `전체`로 복귀 */
  let resetBarScroll = false;
  if (stampFilterKey && !groups.some((g) => g.key === stampFilterKey)) {
    stampFilterKey = '';
    resetBarScroll = true;
  }

  /* 104차 — 상단 가로 슬라이딩 필터 메뉴: 전체 + 도장판이 있는 작품별 칩 */
  const prevBarScroll = els.stampFilterBar.scrollLeft;
  els.stampFilterBar.hidden = false;
  els.stampFilterBar.innerHTML = [
    `<button type="button" class="stamp-filter-chip${stampFilterKey ? '' : ' is-on'}" role="tab" aria-selected="${stampFilterKey ? 'false' : 'true'}" data-stamp-filter="" aria-controls="stampsList">전체<b>${boards.length}</b></button>`,
    ...groups.map((g) => `<button type="button" class="stamp-filter-chip${stampFilterKey === g.key ? ' is-on' : ''}" role="tab" aria-selected="${stampFilterKey === g.key ? 'true' : 'false'}" data-stamp-filter="${esc(g.key)}" aria-controls="stampsList" title="${esc(g.showTitle || '작품')}"><span class="sfc-name">🎭 ${esc(g.showTitle || '작품')}</span><b>${g.boards.length}</b></button>`),
  ].join('');
  els.stampFilterBar.scrollLeft = resetBarScroll ? 0 : prevBarScroll;

  const buildCard = (board, g, boardIdx) => {
    const inGroup = g.boards;
    const labels = g.labels;
    const multi = inGroup.length >= 2;
    const slots = slotsMap.get(board.id) || [];
    const filled = slots.filter(slotFilled).length;
    const total = slots.length;
    const rule = stampRuleOf(board);
    const exList = exchangeStampsOf(board).slice().sort(exchangeStampSort);
    const exInList = exList.filter((x) => x.direction !== 'out');
    const tradedOut = boardTradedOutOf(board);
    const exShown = slots.filter((s) => s.exchange).length;
    const exOverflow = exInList.length - exShown;
    /* 112차 — 이 도장판에 더블·트리플 적립 이벤트로 자동 2·3개 찍힌 회차가 있으면 짧은 안내를 붙인다 */
    const autoLabels = [];
    for (const st of plan.statusByRec.values()) {
      for (const ss of (st.seats || [])) {
        if (ss.mode === 'auto' && ss.autoCount > 1 && ss.state === 'stamped' && (ss.boardIds || []).includes(board.id)) {
          const label = ss.autoLabel || `${ss.autoCount}배 적립 이벤트`;
          if (!autoLabels.includes(label)) autoLabels.push(label);
        }
      }
    }
    const autoNote = autoLabels.length ? `<div class="sb-auto-note">⚡ ${esc(autoLabels.join(' · '))} 회차 자동 적립</div>` : '';
    const grid = slots.map((slot) => {
      if (slot.rec) {
        const seatLabel = slot.seat ? ` · ${slot.seat}` : '';
        const partLabel = slot.partTotal > 1 ? ` (${slot.part}/${slot.partTotal})` : '';
        /* 188차 — 하루 2회차 이상인 날에만 낮 D · 밤 N · 야간(22:00+) MD 를 날짜 옆에 붙인다 */
        const dn = stampSessionDnLabel(slot.rec);
        const dateTxt = stampSlotDateLabel(slot.rec.date, dn);
        const dnLong = dn === 'MD' ? '야간 공연 MD' : (dn === 'D' ? '낮 공연 D' : (dn === 'N' ? '밤 공연 N' : ''));
        return `<button type="button" class="stamp-slot on${slot.partTotal > 1 ? ' split' : ''}${dn ? ' has-dn' : ''}" data-rec="${esc(slot.rec.id)}" data-dn="${esc(dn)}" title="${esc(fmtDateLong(slot.rec.date))}${slot.rec.time ? ` ${esc(slot.rec.time)}` : ''}${dnLong ? ` · ${dnLong}` : ''}${esc(seatLabel)}${partLabel} 관극 카드">
          <span class="sn">✓</span><span class="sd">${esc(dateTxt)}</span>
          ${slot.partTotal > 1 ? `<span class="sp-part">${slot.part}/${slot.partTotal}</span>` : ''}
        </button>`;
      }
      if (slot.exchange) {
        /* 188차 — 교환 도장: `교환` 배지 + `12/27 N` — 탭하면 메모 확인·수정·삭제 */
        const ex = slot.exchange;
        const exDate = stampSlotDateLabel(ex.date, ex.slot);
        const exTitle = `교환 도장${exDate ? ` · ${exDate}` : ''}${ex.note ? ` · ${ex.note}` : ''} — 눌러서 메모 수정·삭제`;
        return `<button type="button" class="stamp-slot on ex" data-ex-board="${esc(board.id)}" data-ex-stamp="${esc(ex.id)}" title="${esc(exTitle)}" aria-label="${esc(exTitle)}">
          <span class="sn ex-badge">교환</span><span class="sd">${esc(exDate)}</span>
        </button>`;
      }
      return `<span class="stamp-slot" aria-label="${slot.n}번 칸 비어 있음"><span class="sn">${slot.n}</span></span>`;
    }).join('');
    /* v3 · 42차 — 교환 목록: 받음은 기존 금색, 보냄(out)·맞교환 거래는 차분한 점선 회색 + 비율 */
    const exItems = [];
    const seenTradeIn = new Set();
    for (const ex of exList) {
      const exDateTxt = esc(stampSlotDateLabel(ex.date, ex.slot) || '날짜 미정');
      const ratio = exchangeTradeRatioText(ex);
      if (ex.direction === 'out') {
        const boardWhole = ex.targetType === 'board';
        exItems.push(`<button type="button" class="sb-ex-item out" data-ex-board="${esc(board.id)}" data-ex-stamp="${esc(ex.id)}"${ex.tradeId ? ` data-trade-id="${esc(ex.tradeId)}"` : ''}><b>⇄ 넘김 ${exDateTxt}${boardWhole ? ' · 도장판 통째' : ''}</b>${ratio ? ` <span class="sb-ex-ratio">${esc(ratio)}</span>` : ''}${ex.note ? ` · ${esc(ex.note)}` : ''}</button>`);
        continue;
      }
      if (ex.tradeId) {
        if (seenTradeIn.has(ex.tradeId)) continue;
        seenTradeIn.add(ex.tradeId);
        const cnt = exInList.filter((x) => x.tradeId === ex.tradeId).length;
        exItems.push(`<button type="button" class="sb-ex-item trade" data-ex-board="${esc(board.id)}" data-ex-stamp="${esc(ex.id)}" data-trade-id="${esc(ex.tradeId)}"><b>⇄ ${exDateTxt}${cnt > 1 ? ` ×${cnt}` : ''}</b>${ratio ? ` <span class="sb-ex-ratio">${esc(ratio)}</span>` : ''}${ex.note ? ` · ${esc(ex.note)}` : ''}</button>`);
        continue;
      }
      exItems.push(`<button type="button" class="sb-ex-item" data-ex-board="${esc(board.id)}" data-ex-stamp="${esc(ex.id)}"><b>⇄ ${exDateTxt}</b>${ex.note ? ` ${esc(ex.note)}` : ''}</button>`);
    }
    const exListHTML = exItems.length
      ? `<div class="sb-ex-list" aria-label="교환 도장 목록">${exItems.join('')}</div>`
      : '';
    const exOverflowNote = exOverflow > 0
      ? `<div class="sb-ex-note">⇄ 교환 도장 ${exOverflow}개는 빈 칸이 없어 아직 표시되지 않아요 — 새 도장판을 발급하거나 수정에서 칸 수를 늘려 주세요.</div>`
      : '';

    /* 194차 → v3 · 2차 — 혜택 구간을 1매당 4단계(미수령/보유/사용/교환) 개별 칩으로 표시 */
    const msList = benefitMsViews(board)
      .filter((v) => v.at >= 1)
      .sort((a, b) => a.at - b.at)
      .map((v) => {
        const reached = filled >= v.at;
        const sumBits = [];
        if (v.used) sumBits.push(`사용 ${v.used}`);
        if (v.traded) sumBits.push(`교환 ${v.traded}`);
        if (v.held) sumBits.push(`보유 ${v.held}`);
        if (v.pending) sumBits.push(`미수령 ${v.pending}`);
        if (!sumBits.length) sumBits.push(`미수령 ${v.total}`);
        const summary = sumBits.join(' / ');
        const chips = v.items.map((x) => {
          const it = x.item;
          const ord = v.total > 1 ? `<span class="ms-chip-n" aria-hidden="true">#${x.idx + 1}</span>` : '';
          if (it.status === 'pending') {
            return `<button type="button" class="ms-chip pending" data-ms-chip="${esc(v.key)}" data-ms-idx="${x.idx}" title="눌러서 상태 선택" aria-label="${v.at}회 ${esc(v.label)} ${x.idx + 1}번째 매수 · 미수령 · 눌러서 상태 선택"><span class="ms-chip-ico" aria-hidden="true">○</span>${ord}미수령</button>`;
          }
          if (it.status === 'got') {
            const expTxt = x.expiresAt ? `~${fmtMonthDay(x.expiresAt)}` : '';
            const dayTxt = x.expiresAt ? benefitDDayLabel(x.daysLeft) : '';
            return `<button type="button" class="ms-chip got${x.urgent ? ' urgent' : ''}" data-ms-chip="${esc(v.key)}" data-ms-idx="${x.idx}" title="${esc(`눌러서 사용 기록·유효기간·메모${x.expiresAt ? ` · 유효기간 ~${x.expiresAt}${dayTxt ? ` (${dayTxt})` : ''}` : ''}${it.note ? ` · ${it.note}` : ''}`)}" aria-label="${v.at}회 ${esc(v.label)} ${x.idx + 1}번째 매수 · 보유${x.expiresAt ? ` · 유효기간 ${x.expiresAt} ${dayTxt}` : ''}"><span class="ms-chip-ico" aria-hidden="true">●</span>${ord}보유${expTxt ? `<span class="ms-chip-exp">${expTxt}${x.urgent ? ` ${dayTxt}` : ''}</span>` : ''}</button>`;
          }
          if (it.status === 'traded') {
            const memo = it.note || '';
            return `<button type="button" class="ms-chip traded" data-ms-chip="${esc(v.key)}" data-ms-idx="${x.idx}" title="${esc(`눌러서 교환 기록 수정${memo ? ` · ${memo}` : ''}${x.expiresAt ? ` · 유효기간 ~${x.expiresAt}` : ''}`)}" aria-label="${v.at}회 ${esc(v.label)} ${x.idx + 1}번째 매수 · 교환${memo ? ` · ${memo}` : ''}"><span class="ms-chip-ico" aria-hidden="true">⇄</span>${ord}교환${memo ? '<span class="ms-chip-note" aria-hidden="true">📝</span>' : ''}</button>`;
          }
          const usedTxt = it.usedDate ? `사용 ${fmtMonthDay(it.usedDate)}` : '사용';
          const bookTxt = x.usedRecordSummary ? ` · ${x.usedRecordSummary}` : '';
          return `<button type="button" class="ms-chip used" data-ms-chip="${esc(v.key)}" data-ms-idx="${x.idx}" title="${esc(`눌러서 사용 기록 수정${it.usedDate ? ` · ${it.usedDate} 사용` : ''}${bookTxt}${it.note ? ` · ${it.note}` : ''}`)}" aria-label="${v.at}회 ${esc(v.label)} ${x.idx + 1}번째 매수 · 사용 완료${it.usedDate ? ` ${it.usedDate}` : ''}${bookTxt}"><span class="ms-chip-ico" aria-hidden="true">✓</span>${ord}${esc(usedTxt)}${it.note ? '<span class="ms-chip-note" aria-hidden="true">📝</span>' : ''}</button>`;
        }).join('');
        return `<div class="ms-row${reached ? ' reached' : ' locked'}" data-ms-row="${v.at}">
          <div class="ms-row-head">
            <span class="ms-at">${v.at}회</span>
            <span class="ms-label">${esc(v.label)}${benefitLabelHasCount(v.label, v.total) ? '' : `<span class="ms-total">${v.total}매</span>`}</span>
            <span class="ms-sum">${esc(summary)}</span>
          </div>
          <div class="ms-chips" role="group" aria-label="${v.at}회 ${esc(v.label)} 매수별 상태">${chips}</div>
        </div>`;
      }).join('');

    const label = labels.get(board.id) || board.title || '도장판';
    const tradedBadge = tradedOut
      ? `<button type="button" class="sb-traded-badge" data-traded-badge="${esc(board.id)}" data-trade-id="${esc(tradedOut.tradeId)}" title="눌러서 이 맞교환 거래 보기·전체 취소">⇄ 교환으로 넘김</button>`
      : '';
    const tradedLine = tradedOut
      ? `<div class="sb-traded-line">⇄ ${esc(tradedOut.toShowTitle || '상대 도장판')}에 넘김 · 보냄 ${tradedOut.giveCount} ↔ 받음 ${tradedOut.takeCount}${tradedOut.date ? ` · ${esc(stampSlotDateLabel(tradedOut.date, ''))}` : ''}</div>`
      : '';

    return `<div class="stamp-board-part${tradedOut ? ' is-traded' : ''}" data-board="${esc(board.id)}">
      <div class="sb-head">
        <div>
          <div class="sb-title">💮 ${esc(label)}${tradedBadge}</div>
          <div class="sb-sub">${esc(board.showTitle || '')}${board.showTitle ? ' · ' : ''}${total}칸 중 ${filled}칸 적립${multi ? ` · 도장판 ${boardIdx + 1}/${inGroup.length}` : ''} · ${esc(stampRuleLabel(rule))}</div>
          ${tradedLine}
        </div>
        <span class="sb-count">${filled} / ${total}</span>
      </div>
      ${autoNote}
      <div class="sb-grid">${grid}</div>
      ${exOverflowNote}
      ${exListHTML}
      ${msList ? `<div class="sb-ms">${msList}</div>` : ''}
      ${/* v3 · 41차 — 도장판 카드 안의 `📌 재관람 공지` 박스는 작품 헤더의 `재관람 혜택` 팝업과 중복이라 도장판 카드에서는 그리지 않는다.
           (board.noticeId · boardNoticeView · openRevisitBenefitSheet · 혜택 자동 추출 로직은 그대로 유지) */ ''}
      <div class="sb-actions">
        <button type="button" class="btn soft sm" data-ex-add="${esc(board.id)}">＋ 교환 도장</button>
        <button type="button" class="btn soft sm" data-ex-trade="${esc(board.id)}">⇄ 판↔도장 교환</button>
        <button type="button" class="btn ghost sm" data-board-copy="${esc(board.id)}">📋 복사</button>
        <button type="button" class="btn ghost sm" data-board-edit="${esc(board.id)}">수정</button>
        <button type="button" class="btn danger-soft sm" data-board-del="${esc(board.id)}">삭제</button>
      </div>
    </div>`;
  };

  /* 191차 — 작품 헤더(공연 제목 옆)의 `재관람 혜택` 컴팩트 칩.
     도장판마다 중복으로 있던 `🖼️ 도장판 이미지` 버튼을 이 한 곳으로 모아,
     누르면 그 작품의 재관람 공지 이미지/안내 뷰어가 열린다. */
  const revisitChipHTML = (g) => `<button type="button" class="sb-revisit-chip" data-revisit-key="${esc(g.key)}" aria-label="${esc(g.showTitle || '작품')} 재관람 혜택 보기">재관람 혜택</button>`;
  const groupHeadHTML = (g) => `<div class="sb-group-head">
      <span class="sb-group-name">🎭 ${esc(g.showTitle || '작품')}</span>
      ${revisitChipHTML(g)}
      <span class="sb-group-n">도장판 ${g.boards.length}장</span>
    </div>`;

  /* 112차 — 같은 공연의 도장판이 여러 장이면 카드 하나 안에 구분선으로 이어 붙인다.
     도장판마다의 메뉴(복사·수정·삭제 등)와 `data-board` 는 그대로 두어
     버튼 동작·스크롤·혜택 체크가 한 장씩 있던 때와 같게 동작한다.
     191차 — 도장판이 1장인 작품도 작품 헤더(제목 + 재관람 혜택 + 장 수)를 보여 준다. */
  const buildShowCard = (g, { showHead = true } = {}) => {
    const parts = g.boards.map((b, i) => buildCard(b, g, i)).join('<div class="sb-divider" role="separator" aria-hidden="true"></div>');
    const head = showHead ? groupHeadHTML(g) : '';
    return `<div class="stamp-board stamp-show-card" data-show-card="${esc(g.key)}">${head}${parts}</div>`;
  };

  if (stampFilterKey) {
    /* 104차 — 특정 공연 칩: 그 작품의 도장판만 + 적립 예정 안내 + `＋ 도장판 추가` 유지 */
    const g = groups.find((x) => x.key === stampFilterKey);
    els.stampsList.innerHTML = `<div class="stamp-group" data-show-group="${esc(g.showId)}">
      <div class="sg-head">
        <div class="sg-title-row">
          <div class="sg-name">🎭 ${esc(g.showTitle || '작품')}<span class="sg-count">도장판 ${g.boards.length}장</span></div>
          ${revisitChipHTML(g)}
        </div>
        ${g.showId ? `<button type="button" class="btn soft sm" data-show-add="${esc(g.showId)}">＋ 도장판 추가</button>` : ''}
      </div>
      ${stampsPendingHTML(g.showId, g.showTitle)}
      ${buildShowCard(g, { showHead: false })}
    </div>`;
  } else {
    /* 104차 — 전체: 작품 묶음 없이 최근 관람순으로 나열
       112차 — 같은 공연의 도장판들은 한 카드로 이어 붙이고, 묶음의 기준일은 그 공연 판들 중
       가장 최근 관람일이다(groups 는 위에서 이미 그 기준으로 정렬해 두었다). */
    els.stampsList.innerHTML = groups.map((g) => buildShowCard(g)).join('');
  }
}

/* 102차 — 도장판 탭 안내: 아직 찍히지 않은 같은 작품의 일정을 보여 준다.
   실예매 전환했는데 관람 시간 전이면 ‘관람 후 적립 예정’, 관람 예정이면 ‘관람 예정’으로 깔끔히 설명된다. */
function stampsPendingHTML(showId, titleHint) {
  const { booked, planned } = pendingStampRecords(showId, titleHint);
  if (!booked.length && !planned.length) return '';
  const fmt = (list) => {
    const shown = list.slice(0, 3).map((r) => `${fmtDateDot(r.date)}${r.time ? ` ${r.time}` : ''}`).join(' · ');
    return list.length > 3 ? `${shown} 외 ${list.length - 3}개` : shown;
  };
  const line = (cls, ico, label, list, tail) => `<p class="field-hint ${cls}" style="margin:0;line-height:1.5">
      <span aria-hidden="true" style="margin-right:4px">${ico}</span><b>${label} ${list.length}개</b> — ${esc(fmt(list))}<br>${tail}
    </p>`;
  const lines = [];
  if (booked.length) lines.push(line('sb-pending-booked', '⏳', '관람 후 적립 예정', booked, '관람 시간이 지나면 자동으로 도장이 찍혀요.'));
  if (planned.length) lines.push(line('sb-pending-planned', '🗓️', '관람 예정', planned, '실예매로 전환하면 관람 시간이 지난 뒤 찍혀요.'));
  return `<div class="sb-pending" style="display:flex;flex-direction:column;gap:5px;background:var(--surface-2);border:1px dashed var(--border);border-radius:10px;padding:8px 10px">${lines.join('')}</div>`;
}

function focusBoard(boardId) {
  switchTab('stamps');
  requestAnimationFrame(() => {
    const el = els.stampsList.querySelector(`[data-board="${boardId}"]`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
}

/* ── 관극 카드의 `💮 도장판 적립` 칸 ─────────────────────────────────
   75차 — 도장판 진행 막대. 94차 — 좌석별로 적립/제외·적립 수·도장판을 바로 바꾼다. */
function detailBoardBoxHTML(rec, showId) {
  const boards = stampBoardsForShow(showId, (rec && rec.showTitle) || '');
  if (!boards.length) {
    return '<p class="field-hint">이 작품의 도장판을 만들면 지난 회차가 자동으로 찍혀요.</p>';
  }
  const plan = computeStampPlan();
  const labels = boardDisplayLabels(boards);
  const multi = boards.length >= 2;
  const rows = boards.map((b) => {
    const slots = plan.slotsByBoard.get(b.id) || [];
    const filled = slots.filter(slotFilled).length;
    const total = slots.length || Math.max(1, Number(b.slots) || DEFAULT_SLOTS);
    const pct = Math.round((filled / Math.max(1, total)) * 100);
    const has = slots.some((s) => s.rec && s.rec.id === rec.id);
    return `<div class="mini-bar-row db-row${has ? ' on' : ''}">
      ${multi ? `<span class="db-name">${esc(labels.get(b.id))}</span>` : ''}
      <span>${filled} / ${total}칸</span><span class="mini-progress"><i style="width:${pct}%"></i></span>
    </div>`;
  }).join('');

  const canStamp = rec.status === 'booked' && isShowTimeReached(rec);
  if (!canStamp) {
    let msg;
    if (rec.status === 'booked') msg = '관람이 끝난 실예매 회차만 도장이 찍혀요. 이 회차는 관람 후에 찍혀요.';
    else if (rec.status === 'planned') msg = '관람 예정 회차예요. ‘🎫 예매 완료로 전환’을 누르면 실예매가 되고, 관람 시간이 지나면 도장이 찍혀요.';
    else msg = '관람이 끝난 실예매 회차만 도장이 찍혀요.';
    return rows + `<p class="field-hint">${msg}</p>`;
  }
  /* 191차 — 관극 카드의 도장판 적립 칸에서는 좌석별 적립 방식(적립/제외 · 적립 수 · 도장판 · 이어 적립)
     UI를 숨긴다. 진행 막대만 보여 주고, 좌석별 설정 데이터와 도장판 수정 모달의 기능은 그대로 둔다. */
  return rows;
}

/* ── 🔀 회차 배정 모달 — 도장판이 1장일 때도 열린다 ─────────────────── */
function openBoardAssignSheet(showId) {
  const boards = stampBoardsForShow(showId);
  if (!boards.length) return;
  const labels = boardDisplayLabels(boards);
  const summaryHtml = () => {
    const plan = computeStampPlan();
    return boards.map((b) => {
      const slots = plan.slotsByBoard.get(b.id) || [];
      const filled = slots.filter(slotFilled).length;
      return `<span class="ba-pill">${esc(labels.get(b.id))} <b>${filled}/${slots.length}</b> · ${esc(stampRuleLabel(stampRuleOf(b)))}</span>`;
    }).join('');
  };
  openModal({
    title: '🔀 회차·좌석별 적립 관리',
    body: `
      <p class="set-note">이 작품에는 도장판이 <b>${boards.length}장</b> 있어요. 지난 실예매 회차를 좌석마다 <b>적립 / 제외(교환·나눔) / 적립 수(더블·트리플·쿼드) / 도장판</b>으로 바꿀 수 있어요. 기본은 같은 회차(날짜+시간)에 도장 1개만 찍히고, <b>더블·트리플 등 적립 배수 이벤트</b>가 걸린 회차는 자동으로 2개·3개가 찍혀요(직접 바꾼 적립 수는 그대로 유지).</p>
      <div class="ba-summary" id="baSummary">${summaryHtml()}</div>
      <div class="ba-list" id="baList">${stampManageListHTML(showId)}</div>`,
    foot: '<button type="button" class="btn primary" data-act="close">닫기</button>',
    onMount: ({ bodyEl, footEl }) => {
      const list = $('#baList', bodyEl);
      const summary = $('#baSummary', bodyEl);
      const cleanup = bindStampManage(list, {
        onChange: async () => {
          renderAll();
          summary.innerHTML = summaryHtml();
          list.innerHTML = stampManageListHTML(showId);
        },
      });
      modalCleanup = cleanup;
      footEl.querySelector('[data-act="close"]').addEventListener('click', closeModal);
    },
  });
}

/* v3 · 5차 — 재관람 공지 글에서 사용기간·유효기간의 끝 날짜를 읽는다.
   예) `사용기간 : 2026년 12월 11일(금) ~ 2027년 2월 21일(일)` → '2027-02-21'
       `유효기간: 2027.02.21` · `2027년 2월 21일(일)까지` · `사용기간 ~ 2/21`(연도 추정) */
function isoFromYmd(y, m, d) {
  const yy = Number(y); const mm = Number(m); const dd = Number(d);
  if (!(yy >= 2000 && yy <= 2100 && mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31)) return '';
  const dt = new Date(Date.UTC(yy, mm - 1, dd));
  if (dt.getUTCFullYear() !== yy || dt.getUTCMonth() !== mm - 1 || dt.getUTCDate() !== dd) return '';
  return `${yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

function inferNoticeYear(month, baseIso, startIso) {
  const start = normalIsoDate(startIso);
  if (start) {
    const sy = Number(start.slice(0, 4));
    const sm = Number(start.slice(5, 7));
    return month < sm ? sy + 1 : sy;
  }
  const base = normalIsoDate(baseIso);
  if (base) {
    const by = Number(base.slice(0, 4));
    const bm = Number(base.slice(5, 7));
    return month < bm ? by + 1 : by;
  }
  const now = new Date(Date.now() + 9 * 3600 * 1000);
  const ty = now.getUTCFullYear();
  const tm = now.getUTCMonth() + 1;
  return month < tm ? ty + 1 : ty;
}

function parseNoticeExpiresAt(raw, opts = {}) {
  const text = String(raw || '').replace(/\r/g, ' ').replace(/\u00a0/g, ' ')
    .replace(/[～–—]/g, '~');
  if (!text.trim()) return '';
  const FULL = '(\\d{4})\\s*[.\\-/년]\\s*(\\d{1,2})\\s*[.\\-/월]\\s*(\\d{1,2})';
  const MD = '(\\d{1,2})\\s*[.\\-/월]\\s*(\\d{1,2})';
  const SEP = '(?:[\\s\\S]{0,80}?(?:~|부터|\\s-\\s))';
  const tryFull = (re) => {
    const m = text.match(re);
    if (!m) return '';
    return isoFromYmd(m[1], m[2], m[3]);
  };
  /* ① 사용기간 / 유효기간 뒤의 기간 끝 날짜 (연도 포함) */
  for (const re of [
    new RegExp(`사용\\s*기간\\s*[:：]?\\s*${SEP}\\s*${FULL}`),
    new RegExp(`유효\\s*기간\\s*[:：]?\\s*(?:${SEP}\\s*)?${FULL}`),
  ]) {
    const iso = tryFull(re);
    if (iso) return iso;
  }
  /* ② `…까지` 로 끝나는 마감일 (연도 포함) */
  const untilIso = tryFull(new RegExp(`${FULL}\\s*(?:일)?\\s*(?:\\([월화수목금토일]\\))?\\s*까지`));
  if (untilIso) return untilIso;

  /* ③ 연도가 빠진 끝 날짜 — 같은 기간 줄의 시작 날짜 → opts.periodEnd → 오늘(KST) 기준으로 연도 추정 */
  const lineMatch = text.match(new RegExp(`(?:사용|유효)\\s*기간\\s*[:：]?[^\\n]*?(?:~|부터)\\s*${MD}`));
  if (lineMatch) {
    const mm = Number(lineMatch[1]);
    const dd = Number(lineMatch[2]);
    const before = lineMatch[0].split(/(?:~|부터)/)[0];
    let startIso = '';
    const fm = before.match(new RegExp(FULL));
    if (fm) startIso = isoFromYmd(fm[1], fm[2], fm[3]);
    if (!startIso) {
      const sm = before.match(new RegExp(MD));
      if (sm) startIso = isoFromYmd(inferNoticeYear(Number(sm[1]), opts.periodEnd, ''), sm[1], sm[2]);
    }
    const iso = isoFromYmd(inferNoticeYear(mm, opts.periodEnd, startIso), mm, dd);
    if (iso) return iso;
  }
  const untilMd = text.match(new RegExp(`${MD}\\s*(?:일)?\\s*(?:\\([월화수목금토일]\\))?\\s*까지`));
  if (untilMd) {
    const iso = isoFromYmd(inferNoticeYear(Number(untilMd[1]), opts.periodEnd, ''), untilMd[1], untilMd[2]);
    if (iso) return iso;
  }
  return '';
}

/* 사용기간을 다루는 할인·쿠폰 계열 혜택에만 만료일을 붙인다(실물 굿즈·OST 등에는 붙이지 않음) */
function isDiscountBenefitLabel(label) {
  const s = String(label || '');
  if (/(OST|폴라로이드|포토\s*카드|포토카드|포스터|키트|엽서|다이어리|프로그램북|굿즈|배지|스티커|키링|사인)/i.test(s)) return false;
  return /(할인|쿠폰|티켓|예매|관람권)/.test(s);
}

/* ── 193차 — 재관람 공지 글에서 도장판 칸 수·혜택 구간 추출 ────────────
   새 도장판에서 작품을 고르면 대표 재관람 공지의 글(제목·요약)에서 바로 혜택을
   채우는 1차 파서이자, OCR 서버·키가 없거나 이미지 판독이 실패했을 때의 폴백.
   예) "재관람 카드(도장판) 총 3칸 · 3회 적립 시 40% 할인권 2매"
       → { slots: 3, milestones: [{ at: 3, label: '40% 할인권', count: 2 }], bonusNote: '' }
       "3회 포토카드 9종 / 7회 지정 폴라로이드 사진 1장 + 실황 OST"
       → { slots: 7, milestones: [3회…, 7회…], bonusNote: '' }
   199차 — 실물 혜택에 흔한 '키트·포스터'를 혜택 단어에 추가(하트셉수트 8회 모래알 멤버십 키트,
   헝키쇼 6회 사인 포스터 누락 수정). 날짜(12/11 회차)의 일부 숫자와 "1회 관람 가능" 같은
   이용 안내 문구는 회차 구간으로 잡지 않는다(헝키쇼 11칸·1회 오탐 수정).
   v3 · 5차 — 사용기간·유효기간 끝 날짜를 할인·쿠폰 계열 혜택 expiresAt 에 채우고,
   이름 끝 ‘2매·1장·2개·1권’ 꼬리표는 총 수량으로 옮긴다. */
function stampReadingFromNoticeText(raw, opts = {}) {
  const src = String(raw || '').replace(/\r/g, ' ').replace(/\u00a0/g, ' ')
    .replace(/([가-힣A-Za-z)\]%])\.(?=\s|$)/g, '$1\n')
    .replace(/,\s*(?=(?:[1-9]|1[0-9]|20)\s*(?:회차|회(?!차)|번째)(?!\s*(?:만|당|씩|부터|까지)))/g, '\n');
  const empty = { slots: 0, milestones: [], bonusNote: '', expiresAt: '' };
  if (!src.trim()) return empty;
  const BENEFIT = /(할인|증정|쿠폰|무료|제공|교환|권|카드|OST|포토|폴라로이드|포스터|키트|엽서|다이어리|프로그램북|승선권|동행증|배지|스티커|키링|실황|굿즈|선물|문답|책|%|원)/i;
  const STRONG = /(할인|증정|쿠폰|무료|교환|OST|포토|폴라로이드|포스터|키트|엽서|다이어리|프로그램북|승선권|동행증|배지|스티커|키링|실황|굿즈|선물|문답|%)/i;
  const segments = src.split(/\n|[·•|]|\s\/\s|—|–/)
    .map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const pieces = [];
  for (const seg of segments) {
    const headRe = /(?:^|[^\d])([1-9]|1[0-9]|20)\s*(?:회차|회(?!차)|번째)(?!\s*(?:만|당|씩|부터|까지))/g;
    const ms = [...seg.matchAll(headRe)];
    if (!ms.length) continue;
    ms.forEach((m, i) => {
      const digitAt = m.index + m[0].search(/\d/);
      /* 199차 — "12/11 회차" 같은 날짜의 일부 숫자는 회차 수가 아니다 */
      if (digitAt > 0 && /[\/\-~:.]/.test(seg[digitAt - 1])) return;
      const next = ms[i + 1];
      const end = next ? next.index + next[0].search(/\d/) : seg.length;
      pieces.push(seg.slice(digitAt, end).trim());
    });
  }
  const found = [];
  for (const piece of pieces) {
    /* 199차 — "1회 관람 가능" 같은 이용 안내 문구는 혜택 구간이 아니다 */
    if (/^[1-9][0-9]?\s*(?:회차|회|번째)\s*(?:관람|사용|이용|수령|교환)\s*가능/.test(piece)) continue;
    const m = piece.match(/^([1-9]|1[0-9]|20)\s*(?:회차|회(?!차)|번째)\s*(?:(?:유료\s*)?관람|적립|도장|달성|완료)?\s*(?:시|하면|후|에|마다|완료\s*시)?\s*[:：\-–,]?\s*(.+)$/);
    if (!m) continue;
    const at = Number(m[1]);
    let label = m[2]
      .replace(/^[\s:：·,\-–]+/, '')
      .replace(/^(?:유료\s*)?(?:관람|적립|도장|달성|완료)\s*(?:시|후|하면|완료\s*시)?\s*/, '')
      .replace(/^(?:혜택|보상)\s*[:：]?\s*/, '')
      .replace(/[\s,]+$/, '');
    const open = label.lastIndexOf('(');
    if (open > 6 && !label.includes(')', open)) label = label.slice(0, open).trim();
    label = label.slice(0, 40).trim();
    /* v3 · 5차 — ‘40% 할인권 2매’ → 총 수량 2를 먼저 읽고 이름 끝의 ‘2매’ 꼬리표는 뗀다 */
    const suffixN = benefitCountSuffixOf(label);
    const cm = label.match(/(\d{1,2})\s*(?:매|장|개|권|명)/);
    const count = Math.min(20, Math.max(1, suffixN || (cm ? Number(cm[1]) : 1)));
    label = stripBenefitCountSuffix(label);
    if (label.length < 2 || !BENEFIT.test(label)) continue;
    if (/(공연일|운영시간|지참|불가|중복\s*적립|제외|유의사항)/.test(label) && !STRONG.test(label)) continue;
    const prev = found.find((x) => x.at === at);
    if (prev) { if (label.length > prev.label.length) { prev.label = label; prev.count = count; } continue; }
    found.push({ at, label, count, expiresAt: '' });
  }
  found.sort((a, b) => a.at - b.at);
  /* v3 · 5차 — 사용기간·유효기간 끝 날짜를 할인·쿠폰 계열 혜택에만 채운다 */
  const expiresAt = parseNoticeExpiresAt(src, opts);
  if (expiresAt) found.forEach((m) => { if (isDiscountBenefitLabel(m.label)) m.expiresAt = expiresAt; });
  const slotMatch = src.match(/(?:총|전체|합계)?\s*(\d{1,2})\s*(?:칸|스탬프)/) || src.match(/(?:총|전체)\s*(\d{1,2})\s*(?:개|장)/);
  const lastAt = found.length ? found[found.length - 1].at : 0;
  const slots = Math.min(30, Math.max(slotMatch ? Number(slotMatch[1]) : 0, lastAt));
  return { slots, milestones: found, bonusNote: '', expiresAt };
}

/* 75차 — 도장판 만들기/수정 모달. 상단의 `✨ 재관람 공지 이미지로 자동 채우기`,
   `🔗 공지 링크·글 붙여넣기로 채우기` 박스는 걷어냈다. 작품은 `<select>` 대신
   69차 작품명 자동완성(2글자 이상)이 붙는 검색 입력으로 고른다.
   94차 — 중복 적립 제한(slotRule) · 회차·좌석별 적립 관리(＋ 적립 추가 / − 제외 / 적립 수) 추가.
   95차 — 중복 적립 제한에서 ‘같은 날짜 1개’('day') 옵션을 걷어내고 ‘같은 회차 1개’('show')·‘제한 없음’('none')만 둔다. */
function openBoardSheet({ board = null, presetShowId = null } = {}) {
  const isEdit = !!board;
  const shows = state.shows.slice();
  if (!shows.length && !isEdit) {
    toast('먼저 일정을 하나 등록해 주세요. 작품이 생기면 도장판을 만들 수 있어요.', '📅');
    return;
  }
  const presetShow = !board && presetShowId ? showById(presetShowId) : null;
  let pickedShowId = presetShow ? presetShow.id : '';
  /* v3 · 5차 — 저장된 ‘40% 할인권 2매’ + 총 수량 2 는 이름을 ‘40% 할인권’으로 정리해
     수량 칸(2)과 겹쳐 ‘2매 × 2 = 4매’처럼 보이지 않게 한다(옛 count 1 + 이름 2매도 2로 인식). */
  const milestones = Array.isArray(board && board.milestones) && board.milestones.length
    ? board.milestones.map((m) => {
        const count = benefitMsCountOf(m);
        const rawLabel = String(m.label || '');
        return {
          at: Number(m.at) || 1,
          label: cleanBenefitMsLabelForCount(rawLabel, count) || rawLabel,
          count,
          ...(m.countExplicit ? { countExplicit: true } : {}),
          expiresAt: normalIsoDate(m.expiresAt),
        };
      })
    : [{ at: 3, label: '', count: 1, expiresAt: '' }];
  const imageUrl = board && board.image ? trackUrl(URL.createObjectURL(board.image)) : '';
  const rule = stampRuleOf(board);
  const editShowId = board ? (board.showId || '') : '';
  /* 171차 — 재관람 공지 자동 채움 초안. 새 도장판은 대표 공지를 미리 골라 둔다. */
  const noticePickId = (rshow) => { const p = cat.pickRevisitNotice(rshow && rshow.notices); return p ? p.id : ''; };
  const editRefShow = board ? showRefOf(board.showId, board.showTitle || '') : null;
  const editRShow = editRefShow ? cat.revisitShowFor(state.revisits, editRefShow.id, editRefShow.title) : null;
  const presetRShow = presetShow ? cat.revisitShowFor(state.revisits, presetShow.id, presetShow.title) : null;
  const legacyAutoNotice = !!board && !board.image && !board.noticeId && !board.noticeOff
    && !board.noticeTitle && !board.noticeMemo && !board.noticeUrl;
  state.boardDraft = {
    image: (board && board.image) || null,
    milestones,
    notice: {
      id: board ? ((board.noticeId || (legacyAutoNotice ? noticePickId(editRShow) : '')) || '') : noticePickId(presetRShow),
      off: !!(board && board.noticeOff),
      title: (board && board.noticeTitle) || '',
      memo: (board && board.noticeMemo) || '',
      url: (board && board.noticeUrl) || '',
      listOpen: false,
      /* 새 도장판·예전 빈 도장판은 작품을 바꾸면 그 작품의 대표 공지로 따라 바뀐다 */
      autoPick: !board || legacyAutoNotice || !!(board && !board.image && !board.noticeOff && board.noticeId),
    },
  };

  const msRowsHTML = (list) => list.map((m, i) => `
    <div class="ms-edit-row" data-ms-row="${i}" data-count-explicit="${m.countExplicit ? '1' : '0'}">
      <div class="ms-edit-main">
        <input type="number" class="ms-at-input" min="1" max="99" inputmode="numeric" value="${Number(m.at) || ''}" aria-label="혜택 회차">
        <input type="text" class="ms-label-input" maxlength="40" placeholder="혜택 이름 (예: 40% 할인권)" value="${esc(m.label)}">
        <input type="number" class="ms-count-input" min="1" max="20" inputmode="numeric" value="${benefitMsCountOf(m)}" aria-label="혜택 총 수량">
        <button type="button" class="icon-btn sm" data-ms-del="${i}" aria-label="이 혜택 구간 지우기">✕</button>
      </div>
      <label class="ms-edit-exp"><span>유효기간</span><input type="date" class="ms-exp-input" value="${esc(normalIsoDate(m.expiresAt))}" aria-label="혜택 구간 기본 유효기간 (선택)"></label>
    </div>`).join('');

  openModal({
    title: isEdit ? '도장판 수정' : '도장판 만들기',
    body: `
      <form class="form" id="boardForm" novalidate>
        ${isEdit
          ? `<p class="set-note"><b>${esc(board.showTitle || '')}</b> · ${esc(board.title || '도장판')}</p>`
          : `<div class="field">
               <label for="bShow">작품</label>
               <input type="text" id="bShow" autocomplete="off" spellcheck="false" placeholder="작품명을 검색해 주세요" value="${esc(presetShow ? presetShow.title : '')}" aria-describedby="bShowHint">
               <p class="field-hint" id="bShowHint">이름을 <b>2글자 이상</b> 치면 디비에 있는 작품이 목록으로 떠요. 목록에 없으면 그 이름으로 새 작품을 저장해요.</p>
             </div>`}
        <div class="field">
          <label for="bTitle">도장판 이름</label>
          <input type="text" id="bTitle" maxlength="60" value="${esc(board ? board.title || '' : '')}" placeholder="비우면 ‘작품명 도장판’으로 저장해요">
        </div>
        <div class="field-row">
          <div class="field">
            <label for="bSlots">도장 칸 수</label>
            <input type="number" id="bSlots" min="1" max="30" inputmode="numeric" value="${board ? Number(board.slots) || DEFAULT_SLOTS : DEFAULT_SLOTS}">
          </div>
          <div class="field">
            <label for="bSlotRule">중복 적립 제한</label>
            <select id="bSlotRule" class="field-select">
              <option value="show"${rule === 'show' ? ' selected' : ''}>같은 회차 1개 (기본)</option>
              <option value="none"${rule === 'none' ? ' selected' : ''}>제한 없음</option>
            </select>
          </div>
        </div>
        <p class="field-hint" style="margin-top:-4px">관람이 끝난 <b>실예매</b> 회차가 순서대로 자동 적립돼요. 기본은 같은 회차(날짜+시간)에 도장 <b>1개</b>만 찍혀요.</p>
        <div class="field">
          <label>도장판 이미지 (선택)</label>
          <div class="poster-row">
            <label class="poster-pick" for="boardFile" aria-label="도장판 이미지 ${imageUrl ? '바꾸기' : '등록'}">
              ${imageUrl ? `<img src="${imageUrl}" alt="도장판 미리보기">` : '<span aria-hidden="true">💮</span><span>이미지<br>등록</span>'}
            </label>
            <div class="poster-side">
              <p class="field-hint" style="margin:0">공식 도장판·혜택 안내 이미지를 올려 두면 카드에서 크게 볼 수 있어요.</p>
              <div class="poster-side-btns">
                <button type="button" class="btn soft sm sb-ocr-btn" data-sb="image" id="btnBoardOcr"${(board && board.image) ? '' : ' hidden'}>🔎 이미지로 자동 채우기</button>
                <button type="button" class="btn ghost sm" id="btnBoardImgClear"${imageUrl ? '' : ' hidden'}>🗑️ 이미지 지우기</button>
              </div>
            </div>
          </div>
          <input type="file" id="boardFile" accept="image/*">
          <p class="ai-status" data-sb="status" id="boardOcrStatus" hidden></p>
        </div>
        <div class="field" id="boardNoticeField">
          <label for="bNoticeTitle">재관람 공지 (선택)</label>
          <div class="nb-box" id="nbSlot"></div>
        </div>
        <div class="field">
          <label>혜택 구간</label>
          <div class="ms-edit-head" aria-hidden="true"><span>회차</span><span>혜택</span><span>총 수량</span><span></span></div>
          <div class="ms-edit" id="msList">${msRowsHTML(milestones)}</div>
          <div class="ms-trim-note" id="msTrimNote" role="status" hidden></div>
          <button type="button" class="btn ghost sm" data-act="msadd">＋ 혜택 구간 추가</button>
          <p class="field-hint">예: 3회 · 40% 할인권 · 총 수량 2 → 슬롯 2개. 회차에 닿으면 카드에서 <b>1매 단위로 ○ 미수령 → ● 보유 → 사용 완료</b>를 기록하고 유효기간·메모를 남길 수 있어요. 유효기간을 비워 두면 매수마다 따로 넣을 수 있어요.</p>
        </div>
        ${isEdit ? `
          <div class="field">
            <label>회차·좌석별 적립 관리</label>
            <div class="stamp-manage" id="boardManage">${stampManageListHTML(editShowId)}</div>
            <p class="field-hint">‘＋ 적립 추가’로 같은 회차 제한을 예외로 찍거나, 제외(교환·나눔)·적립 수·도장판을 좌석마다 바꿀 수 있어요.</p>
          </div>` : ''}
      </form>`,
    foot: '<button type="button" class="btn ghost" data-act="cancel">취소</button>'
      + `<button type="button" class="btn primary" data-act="save">${isEdit ? '수정 저장' : '만들기'}</button>`,
    onMount: ({ bodyEl, footEl }) => {
      const msList = $('#msList', bodyEl);
      const draft = state.boardDraft;
      let noticeEditorReady = false;

      /* 193차 — 재관람 공지 자동 OCR 결과 캐시(같은 작품·공지에 한 번만 실행) */
      const autoNoticeCache = new Map();
      const autoNoticeInflight = new Set();
      const autoFilled = { slots: false, ms: false };
      let autoNoticeAppliedKey = '';
      let autoNoticeTimer = null;
      let autoNoticeSeq = 0;
      let boardSheetAlive = true;
      modalCleanup = () => {
        boardSheetAlive = false;
        if (autoNoticeTimer) { clearTimeout(autoNoticeTimer); autoNoticeTimer = null; }
      };

      const redrawMs = () => { msList.innerHTML = msRowsHTML(draft.milestones); wireMs(); };
      const wireMs = () => {
        msList.querySelectorAll('[data-ms-del]').forEach((btn) => {
          btn.addEventListener('click', () => {
            readMs();
            draft.milestones.splice(Number(btn.dataset.msDel), 1);
            if (!draft.milestones.length) draft.milestones.push({ at: 1, label: '', count: 1, expiresAt: '' });
            redrawMs();
          });
        });
      };
      const readMs = () => {
        draft.milestones = $$('.ms-edit-row', msList).map((row) => {
          const explicit = row.dataset.countExplicit === '1';
          const base = {
            at: Number($('.ms-at-input', row).value) || 0,
            label: ($('.ms-label-input', row).value || '').trim(),
            count: Math.max(1, Math.min(20, Number(($('.ms-count-input', row) || {}).value) || 1)),
            ...(explicit ? { countExplicit: true } : {}),
            expiresAt: normalIsoDate(($('.ms-exp-input', row) || {}).value),
          };
          base.count = benefitMsCountOf(base);
          return base;
        });
      };
      wireMs();
      bodyEl.querySelector('[data-act="msadd"]').addEventListener('click', () => {
        readMs();
        draft.milestones.push({ at: draft.milestones.length ? Math.max(...draft.milestones.map((m) => m.at || 0)) + 1 : 3, label: '', count: 1, expiresAt: '' });
        redrawMs();
      });

      /* v3 · 5차 — 도장 칸 수를 줄이면 새 칸 수보다 큰 혜택 구간(at > slots)을 잠시 빼 두고
         `되돌리기`로 복원할 수 있게 한다. input 이 아니라 change/blur 에서만 실행해
         칸 수를 1 → 10 으로 칠 때 중간값(1)에 구간이 잘리지 않게 한다. */
      const trimNoteEl = $('#msTrimNote', bodyEl);
      const slotsInput = $('#bSlots', bodyEl);
      const touched = { slots: false, ms: false };
      let trimmedBySlots = [];
      let slotsPlaceholder = false;
      let lastSlotsValue = slotsInput ? String(slotsInput.value) : '';
      const paintSlotsTrimNote = () => {
        if (!trimNoteEl) return;
        if (!trimmedBySlots.length) {
          trimNoteEl.hidden = true;
          trimNoteEl.innerHTML = '';
          return;
        }
        const cur = clamp(slotsInput ? slotsInput.value : DEFAULT_SLOTS, 1, 30);
        const ats = trimmedBySlots.map((m) => Math.round(Number(m.at) || 0)).filter((n) => n >= 1).sort((a, b) => a - b);
        const atTxt = ats.map((a) => `${a}회`).join(', ');
        trimNoteEl.hidden = false;
        trimNoteEl.innerHTML = `<span>칸 수(${cur})보다 큰 ${trimmedBySlots.length}개 구간${atTxt ? `(${atTxt})` : ''}을 제외했어요.</span>`
          + '<button type="button" class="btn ghost sm" data-slots-undo>되돌리기</button>';
      };
      const applySlotsTrim = () => {
        if (!slotsInput) return;
        const rawSlots = Number(slotsInput.value);
        if (!Number.isFinite(rawSlots) || rawSlots < 1) { slotsInput.value = lastSlotsValue; return; }
        const newSlots = clamp(rawSlots, 1, 30);
        slotsInput.value = String(newSlots);
        lastSlotsValue = String(newSlots);
        readMs();
        let current = draft.milestones.slice();
        if (slotsPlaceholder && current.length === 1 && !current[0].label) current = [];
        slotsPlaceholder = false;
        const pool = [...current, ...trimmedBySlots];
        const keep = [];
        const cut = [];
        for (const m of pool) {
          const at = Math.round(Number(m.at) || 0);
          if (at > newSlots) cut.push(m); else keep.push(m);
        }
        keep.sort((a, b) => (Number(a.at) || 0) - (Number(b.at) || 0));
        if (!keep.length) {
          keep.push({ at: newSlots, label: '', count: 1, expiresAt: '' });
          slotsPlaceholder = true;
        }
        draft.milestones = keep;
        trimmedBySlots = cut;
        redrawMs();
        paintSlotsTrimNote();
      };
      const undoSlotsTrim = () => {
        if (!trimmedBySlots.length) return;
        readMs();
        let current = draft.milestones.slice();
        if (slotsPlaceholder && current.length === 1 && !current[0].label) current = [];
        slotsPlaceholder = false;
        const restored = [...current, ...trimmedBySlots]
          .filter((m) => Math.round(Number(m.at) || 0) >= 1)
          .sort((a, b) => (Number(a.at) || 0) - (Number(b.at) || 0));
        trimmedBySlots = [];
        draft.milestones = restored.length ? restored : [{ at: 3, label: '', count: 1, expiresAt: '' }];
        const maxAt = restored.reduce((mx, m) => Math.max(mx, Math.round(Number(m.at) || 0)), 0);
        if (slotsInput && maxAt >= 1) {
          const next = clamp(Math.max(maxAt, Number(slotsInput.value) || 0), 1, 30);
          slotsInput.value = String(next);
          lastSlotsValue = String(next);
          touched.slots = true;
        }
        redrawMs();
        paintSlotsTrimNote();
      };
      if (trimNoteEl) {
        trimNoteEl.addEventListener('click', (ev) => {
          if (ev.target.closest('[data-slots-undo]')) { touched.slots = true; undoSlotsTrim(); }
        });
      }
      if (slotsInput) {
        slotsInput.addEventListener('input', () => { touched.slots = true; });
        slotsInput.addEventListener('change', () => { applySlotsTrim(); });
        slotsInput.addEventListener('blur', () => {
          if (String(slotsInput.value) !== lastSlotsValue) applySlotsTrim();
        });
      }

      /* 94차 — 회차·좌석별 적립 관리(수정 모달) */
      const manageEl = $('#boardManage', bodyEl);
      if (manageEl) {
        bindStampManage(manageEl, {
          onChange: async () => {
            renderAll();
            manageEl.innerHTML = stampManageListHTML(editShowId);
          },
        });
      }

      /* 75차 — 작품 검색 입력: 2글자 이상이면 자동완성 목록, 고르면 그 작품으로 */
      const showInput = $('#bShow', bodyEl);
      const showHint = $('#bShowHint', bodyEl);
      const paintShowHint = () => {
        if (!showHint || !showInput) return;
        const title = (showInput.value || '').trim();
        const picked = pickedShowId ? showById(pickedShowId) : null;
        if (picked && picked.title === title) {
          showHint.innerHTML = `🎭 <b>${esc(picked.title)}</b> 작품으로 저장해요.`;
        } else if (title.length >= 2 || titleAcShortExact(state.shows, title)) {
          const hit = cat.matchShowByTitle(state.shows, title)
            || state.shows.find((s) => String(s.title || '').trim().toLowerCase() === title.toLowerCase());
          showHint.innerHTML = hit
            ? `🎭 <b>${esc(hit.title)}</b> — 목록에서 고르거나 이 이름 그대로 저장할 수 있어요.`
            : '목록에 없는 이름이에요. 이 이름으로 새 작품을 만들어 도장판을 저장해요.';
        } else {
          showHint.innerHTML = '이름을 <b>2글자 이상</b> 치면 디비에 있는 작품이 목록으로 떠요. 목록에 없으면 그 이름으로 새 작품을 저장해요.';
        }
        if (noticeEditorReady && typeof renderNoticeEditor === 'function') renderNoticeEditor();
      };
      if (showInput) {
        bindTitleAutocomplete(showInput, {
          onPick: (title) => {
            const hit = state.shows.find((s) => String(s.title || '').trim() === title);
            pickedShowId = hit ? hit.id : '';
            paintShowHint();
          },
        });
        showInput.addEventListener('input', () => {
          const hit = pickedShowId ? showById(pickedShowId) : null;
          if (!hit || hit.title !== (showInput.value || '').trim()) pickedShowId = '';
          paintShowHint();
        });
        paintShowHint();
      }

      /* ── 105차 — 도장판 이미지에서 칸 수·혜택 자동 채우기(75차에 걷어낸 기능 복원) ──
         75차에 지운 별도 상단 박스(#sbAI) 없이, 기존 ‘도장판 이미지’ 첨부 칸에서 바로 이어서 읽는다.
         · 새 도장판(추가): 이미지를 고르면 자동으로 판독 → 아직 손대지 않은 칸만 채운다.
         · 수정: 실수로 덮어쓰지 않게 자동으로 돌지 않고 `🔎 이미지로 자동 채우기` 버튼을
           눌렀을 때만 판독 결과를 폼에 반영한다. (칸 수·혜택만 반영, 이름·작품은 빈 칸만)
         · 판독 실패·키/중계 서버 미설정이어도 이미지 첨부는 그대로 저장된다. */
      const sbStatus = $('[data-sb="status"]', bodyEl);
      const sbBtn = $('[data-sb="image"]', bodyEl);
      let sbBusy = false;
      msList.addEventListener('input', (ev) => {
        touched.ms = true;
        const t = ev.target;
        if (t && t.classList && t.classList.contains('ms-count-input')) {
          const row = t.closest('.ms-edit-row');
          if (row) row.dataset.countExplicit = '1';
        }
      });
      msList.addEventListener('click', (ev) => { if (ev.target.closest('[data-ms-del]')) touched.ms = true; });
      bodyEl.querySelector('[data-act="msadd"]').addEventListener('click', () => { touched.ms = true; });

      const boardInput = $('#boardFile', bodyEl);
      const setBoardImage = (blob) => {
        if (!blob) return;
        draft.image = blob;
        paintBoardImageTile();
      };

      /* ── 171차 — 재관람 공지 자동 채움/선택/직접 수정 ────────────────────
         작품을 고르면 그 작품의 대표 공지를 자동으로 잡고, 다른 공지로 바꾸거나
         끌 수 있다. 직접 올린 이미지(draft.image)는 공지 이미지보다 우선한다. */
      const nbSlot = $('#nbSlot', bodyEl);
      const nb = draft.notice;
      /* 193차 — `재관람 공지 (선택)` 영역은 관리자 모드에서만 보인다(일반 사용자에게는 숨김) */
      const nbField = $('#boardNoticeField', bodyEl);
      if (nbField) nbField.hidden = !adminMode;
      function noticeCurrentShow() {
        if (isEdit) return showRefOf(board.showId, board.showTitle || '') || null;
        const picked = pickedShowId ? showById(pickedShowId) : null;
        if (picked) return picked;
        const typed = (($('#bShow', bodyEl) || {}).value || '').trim();
        if (typed.length >= 2) {
          return cat.matchShowByTitle(state.shows, typed)
            || state.shows.find((x) => String(x.title || '').trim().toLowerCase() === typed.toLowerCase()) || null;
        }
        /* 176차 — 1글자 제목 작품(판·탓·굴)은 정확히 일치할 때만 자동 공지를 잡는다 */
        if (typed.length === 1) return titleAcShortExact(state.shows, typed);
        return null;
      }
      function noticeShowNow() {
        const show = noticeCurrentShow();
        return show ? cat.revisitShowFor(state.revisits, show.id, show.title) : null;
      }
      function readNoticeFields() {
        const t = $('#bNoticeTitle', bodyEl); if (t) nb.title = (t.value || '').trim();
        const m = $('#bNoticeMemo', bodyEl); if (m) nb.memo = (m.value || '').trim();
        const u = $('#bNoticeUrl', bodyEl); if (u) nb.url = (u.value || '').trim();
      }
      function pickedNoticeNow() {
        const rshow = noticeShowNow();
        const notices = (rshow && rshow.notices) || [];
        if (nb.off) return { rshow, notices, picked: null };
        let picked = nb.id ? notices.find((n) => n.id === nb.id) || null : null;
        if (!picked && notices.length && nb.autoPick && !draft.image) {
          const p = cat.pickRevisitNotice(notices);
          if (p) { nb.id = p.id; picked = p; }
        }
        return { rshow, notices, picked };
      }
      function paintBoardImageTile() {
        const tile = $('.poster-pick', bodyEl);
        const clearBtn = $('#btnBoardImgClear', bodyEl);
        if (clearBtn) clearBtn.hidden = !draft.image;
        if (sbBtn) sbBtn.hidden = !draft.image;
        if (!tile) return;
        tile.setAttribute('aria-label', `도장판 이미지 ${draft.image ? '바꾸기' : '등록'}`);
        if (draft.image) {
          tile.innerHTML = `<img src="${trackUrl(URL.createObjectURL(draft.image))}" alt="도장판 미리보기">`;
          return;
        }
        const { picked } = pickedNoticeNow();
        const src = picked ? (noticeImageList(picked)[0] || '') : '';
        tile.innerHTML = src
          ? `<img src="${esc(src)}" alt="재관람 공지 이미지 미리보기"><span class="poster-auto-tag">📌 자동</span>`
          : '<span aria-hidden="true">💮</span><span>이미지<br>등록</span>';
      }
      function renderNoticeEditor() {
        if (!nbSlot) return;
        const rshow = noticeShowNow();
        const notices = (rshow && rshow.notices) || [];
        if (nb.id && !notices.some((n) => n.id === nb.id)) {
          nb.id = (!nb.off && nb.autoPick) ? noticePickId(rshow) : '';
        }
        if (!nb.id && !nb.off && notices.length && nb.autoPick && !draft.image) nb.id = noticePickId(rshow);
        const picked = nb.id ? notices.find((n) => n.id === nb.id) || null : null;
        const imgs = picked && !draft.image ? noticeImageList(picked) : [];
        /* 193차 — `재관람 공지 (선택)` 영역은 관리자 모드에서만 그린다. 일반 사용자 모드에서도
           대표 공지 선택(nb.id) · 이미지 미리보기 · 자동 OCR → 혜택 구간 채움은 그대로 동작한다. */
        if (!adminMode) {
          nbSlot.innerHTML = '';
          paintBoardImageTile();
          scheduleAutoNoticeFill();
          return;
        }
        let head = '';
        if (nb.off) {
          head = `<div class="nb-head"><div class="nb-state">🚫 재관람 공지 자동 채움을 꺼 두었어요.${notices.length ? ` <span class="nb-sub">(이 작품 공지 ${notices.length}건)</span>` : ''}</div>`
            + (notices.length ? '<button type="button" class="btn soft sm" data-nb="on">다시 켜기</button>' : '') + '</div>';
        } else if (picked) {
          head = `<div class="nb-card">
              ${imgs[0] ? `<button type="button" class="nb-thumb" data-nb-zoom="${esc(imgs[0])}" data-nb-zoom-label="${esc(picked.title || '재관람 공지')}" aria-label="공지 이미지 크게 보기"><img src="${esc(imgs[0])}" alt="" loading="lazy" decoding="async">${imgs.length > 1 ? `<span class="nb-thumb-n">${imgs.length}장</span>` : ''}</button>` : ''}
              <div class="nb-card-main">
                <div class="nb-card-title">${esc(picked.title || '재관람 공지')}</div>
                <div class="nb-card-meta">${picked.date ? esc(picked.date) : ''}${picked.date && picked.kind ? ' · ' : ''}${picked.kind ? esc(picked.kind) : ''}</div>
                ${picked.sourceUrl ? `<a class="nb-src" href="${esc(picked.sourceUrl)}" target="_blank" rel="noopener noreferrer">원문 보기 ↗</a>` : ''}
              </div>
            </div>
            <div class="nb-btns">
              ${notices.length > 1 ? `<button type="button" class="btn soft sm" data-nb-list>${nb.listOpen ? '▲ 공지 목록 닫기' : `🔄 다른 공지 고르기 (${notices.length}건)`}</button>` : ''}
              <button type="button" class="btn ghost sm" data-nb-off>🚫 공지 지우기</button>
            </div>`;
        } else if (notices.length) {
          head = `<div class="nb-head"><div class="nb-state">📌 이 작품의 재관람 공지가 <b>${notices.length}건</b> 있어요.<br><span class="nb-sub">대표 공지를 불러오면 이미지·안내·출처가 도장판에 채워져요.${draft.image ? ' 직접 올린 도장판 이미지는 그대로 둬요.' : ''}</span></div>
              <button type="button" class="btn soft sm" data-nb="on">📌 공지 불러오기</button></div>`;
        } else if (!noticeCurrentShow()) {
          head = '<p class="field-hint" style="margin:0">작품을 고르면 그 작품의 재관람 공지가 있을 때 대표 공지를 자동으로 채워요.</p>';
        } else {
          head = '<p class="field-hint" style="margin:0">이 작품에 보관된 재관람 공지가 없어요. 도장판 이미지를 올리거나, 아래에 공지 문구·링크를 직접 적으면 도장판 카드에 보여요.</p>';
        }
        const listHTML = (nb.listOpen && !nb.off && notices.length)
          ? `<div class="nb-list">${notices.slice().sort((a, b) => {
            if (a.id === nb.id) return -1; if (b.id === nb.id) return 1;
            return String(b.date || '').localeCompare(String(a.date || ''));
          }).map((n) => `<button type="button" class="nb-list-item${n.id === nb.id ? ' on' : ''}" data-nb-pick="${esc(n.id)}">
              ${noticeImageList(n)[0] ? `<img src="${esc(noticeImageList(n)[0])}" alt="" loading="lazy" decoding="async">` : '<span class="nb-list-ico" aria-hidden="true">📌</span>'}
              <span class="nb-list-txt"><b>${esc(n.title || '재관람 공지')}</b><small>${n.date ? esc(n.date) : ''}${n.kind ? ` · ${esc(n.kind)}` : ''}</small></span>
              ${n.id === nb.id ? '<em>표시 중</em>' : ''}
            </button>`).join('')}</div>` : '';
        nbSlot.innerHTML = `${head}${listHTML}
          <details class="nb-manual"${(nb.title || nb.memo || nb.url) ? ' open' : ''}>
            <summary>✏️ 공지 제목·안내·링크 직접 수정</summary>
            <div class="nb-fields">
              <label for="bNoticeTitle">공지 제목</label>
              <input type="text" id="bNoticeTitle" maxlength="80" value="${esc(nb.title)}" placeholder="${esc(picked ? picked.title : '예: 재관람 카드 혜택 안내')}">
              <label for="bNoticeMemo">공지 안내 문구</label>
              <textarea id="bNoticeMemo" rows="3" maxlength="1200" placeholder="${esc(picked && picked.summary ? picked.summary.slice(0, 120) : '예: 3회 40% 할인권 / 5회 폴라로이드')}">${esc(nb.memo)}</textarea>
              <label for="bNoticeUrl">공지 출처 링크</label>
              <input type="url" id="bNoticeUrl" inputmode="url" autocomplete="off" spellcheck="false" value="${esc(nb.url)}" placeholder="${esc(picked && picked.sourceUrl ? picked.sourceUrl : 'https://x.com/…')}">
            </div>
          </details>`;
        paintBoardImageTile();
        scheduleAutoNoticeFill();
      }
      if (nbSlot) {
        nbSlot.addEventListener('click', (ev) => {
          const zoom = ev.target.closest('[data-nb-zoom]');
          if (zoom) { openLightbox(zoom.dataset.nbZoom, { label: zoom.dataset.nbZoomLabel || '재관람 공지' }); return; }
          readNoticeFields();
          if (ev.target.closest('[data-nb="on"]')) {
            nb.off = false; nb.autoPick = true;
            nb.id = nb.id || noticePickId(noticeShowNow());
            nb.listOpen = false;
            renderNoticeEditor();
            return;
          }
          if (ev.target.closest('[data-nb-off]')) {
            nb.off = true; nb.id = ''; nb.listOpen = false;
            renderNoticeEditor();
            return;
          }
          if (ev.target.closest('[data-nb-list]')) { nb.listOpen = !nb.listOpen; renderNoticeEditor(); return; }
          const pick = ev.target.closest('[data-nb-pick]');
          if (pick) { nb.id = pick.dataset.nbPick; nb.off = false; nb.autoPick = false; nb.listOpen = false; renderNoticeEditor(); }
        });
        nbSlot.addEventListener('input', () => { readNoticeFields(); });
      }
      const imgClearBtn = $('#btnBoardImgClear', bodyEl);
      if (imgClearBtn) imgClearBtn.addEventListener('click', () => {
        draft.image = null;
        if (boardInput) boardInput.value = '';
        if (sbStatus) { sbStatus.hidden = true; sbStatus.textContent = ''; }
        paintBoardImageTile();
      });
      noticeEditorReady = true;
      renderNoticeEditor();
      const normTitle = (v) => String(v || '').toLowerCase().replace(/[^0-9a-z가-힣]+/g, '');

      /* 판독 결과를 폼에 반영 — force=true(버튼으로 직접 실행)면 칸 수·혜택을 덮어쓴다.
         force=false(이미지 고르자마자 자동)면 사용자가 손대지 않은 칸만 채운다. */
      const applyStampReading = (data, { force = false } = {}) => {
        const filled = [];
        const kept = [];
        /* 작품 이름 — 비어 있을 때만 */
        const readShowTitle = String((data && data.showTitle) || '').trim();
        if (!isEdit && showInput && !(showInput.value || '').trim() && readShowTitle) {
          showInput.value = readShowTitle;
          const want = normTitle(readShowTitle);
          const hit = state.shows.find((s) => normTitle(s.title) === want)
            || state.shows.find((s) => want && (normTitle(s.title).includes(want) || want.includes(normTitle(s.title))));
          pickedShowId = hit ? hit.id : '';
          paintShowHint();
          filled.push('작품');
        }
        /* 도장판 이름 — 비어 있을 때만 */
        const titleEl = $('#bTitle', bodyEl);
        const readBoardTitle = String((data && data.boardTitle) || '').trim();
        if (readBoardTitle && titleEl && !titleEl.value.trim()) {
          titleEl.value = readBoardTitle.slice(0, 60);
          filled.push('도장판 이름');
        }
        /* 도장 칸 수 */
        const slotsEl = $('#bSlots', bodyEl);
        const readSlots = Number(data && data.slots);
        if (slotsEl && readSlots >= 1) {
          if (force || !touched.slots) {
            slotsEl.value = clamp(readSlots, 1, 30);
            lastSlotsValue = String(slotsEl.value);
            filled.push(`도장 칸 ${clamp(readSlots, 1, 30)}칸`);
          } else kept.push('도장 칸 수');
        }
        /* 혜택 구간 — v3 · 5차: 수량 꼬리표 분리 + 공지에서 읽은 유효기간 반영 */
        if (Array.isArray(data && data.milestones) && data.milestones.length) {
          const rows = data.milestones
            .map((m) => normalizeScannedMilestone(m))
            .filter((m) => m.at >= 1 && m.label)
            .sort((a, b) => a.at - b.at);
          const readingExpiry = normalIsoDate(data && data.expiresAt);
          if (readingExpiry) rows.forEach((r) => { if (!r.expiresAt && isDiscountBenefitLabel(r.label)) r.expiresAt = readingExpiry; });
          if (rows.length) {
            if (force || !touched.ms) {
              draft.milestones = rows;
              trimmedBySlots = [];
              slotsPlaceholder = false;
              redrawMs();
              paintSlotsTrimNote();
              filled.push(`혜택 ${rows.length}구간`);
            } else kept.push('혜택 구간');
          }
        }
        return { filled, kept };
      };

      /* 중계 서버 없이 기기에 무료 OCR 키만 있을 때 — 글자에서 칸 수·혜택을 간단히 추린다 */
      const stampFromText = (raw, opts = {}) => {
        const lines = String(raw || '').split(/\r?\n/).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
        const milestones = [];
        for (const line of lines) {
          const m = line.match(/(?:^|[^\d])(\d{1,2})\s*(?:회|번째|번|차)\s*[:.)\-]?\s*(.+)$/);
          if (!m) continue;
          const at = Number(m[1]);
          if (!(at >= 1 && at <= 30)) continue;
          const rawLabel = m[2].replace(/^[\s:·.\-]+/, '').replace(/\|+$/g, '').trim().slice(0, 40);
          if (rawLabel.length < 2 || !/[가-힣a-zA-Z%]/.test(rawLabel)) continue;
          /* ‘1회 관람 후 스탬프 1개’ 같은 적립 안내 문장은 혜택이 아니다 */
          if (/^(관람|적립|스탬프|도장)/.test(rawLabel) && !/(할인|증정|쿠폰|무료|제공|교환|권|카드|OST|포토)/.test(rawLabel)) continue;
          if (/^[1-9][0-9]?\s*(?:회차|회|번째)\s*(?:관람|사용|이용|수령|교환)\s*가능/.test(line.trim())) continue;
          const suffixN = benefitCountSuffixOf(rawLabel);
          const cm = rawLabel.match(/(\d{1,2})\s*(?:매|장|개|권|명)/);
          const count = clamp(suffixN || (cm ? Number(cm[1]) : 1), 1, 20);
          const label = stripBenefitCountSuffix(rawLabel);
          if (label.length < 2) continue;
          if (!milestones.some((x) => x.at === at)) milestones.push({ at, label, count, expiresAt: '' });
        }
        milestones.sort((a, b) => a.at - b.at);
        /* v3 · 5차 — OCR 글에서도 사용기간·유효기간 끝 날짜를 할인·쿠폰 계열에만 채운다 */
        const expiresAt = parseNoticeExpiresAt(raw, opts);
        if (expiresAt) milestones.forEach((x) => { if (isDiscountBenefitLabel(x.label)) x.expiresAt = expiresAt; });
        const cm2 = String(raw || '').match(/(?:총|전체)?\s*(\d{1,2})\s*(?:칸|스탬프|도장)/);
        const lastAt = milestones.length ? milestones[milestones.length - 1].at : 0;
        const slots = Math.min(30, Math.max(cm2 ? Number(cm2[1]) : 0, lastAt));
        return { showTitle: '', boardTitle: '', slots, milestones, bonusNote: '', expiresAt };
      };

      const runStampOcr = async ({ force = false } = {}) => {
        if (sbBusy) return;
        const blob = draft.image;
        if (!blob) { setAiStatus(sbStatus, 'fail', '먼저 도장판 이미지를 등록해 주세요. 이미지 칸을 누르면 고를 수 있어요.'); return; }
        sbBusy = true;
        if (sbBtn) sbBtn.disabled = true;
        const showTitleForOcr = (() => {
          if (showInput && (showInput.value || '').trim()) return showInput.value.trim();
          const picked = pickedShowId ? showById(pickedShowId) : (board && board.showId ? showById(board.showId) : null);
          return (picked && picked.title) || (board && board.showTitle) || '';
        })();
        const report = (data) => {
          const { filled, kept } = applyStampReading(data, { force });
          const bits = [filled.length ? `${filled.join(' · ')} 채웠어요` : '채울 값을 찾지 못했어요'];
          if (kept.length) bits.push(`${kept.join(' · ')}는 이미 적은 값이 있어 그대로 뒀어요`);
          if (data && data.bonusNote) bits.push(`📌 ${data.bonusNote}`);
          setAiStatus(sbStatus, filled.length ? 'done' : 'warn',
            `${bits.join(' · ')} — 화면에서 확인하고 [${isEdit ? '수정 저장' : '만들기'}]를 눌러 주세요.`);
        };
        const failFriendly = (msg) => setAiStatus(sbStatus, 'fail', `${msg} 이미지는 그대로 저장돼요.`);
        try {
          const worker = workerUrlNow();
          if (worker) {
            setAiStatus(sbStatus, 'loading', '⏳ 도장판 이미지에서 칸 수·혜택을 읽는 중… (보통 10~30초, 느리면 1분쯤)');
            let data = null;
            try {
              const imageBase64 = await blobDataUrl(blob);
              if (!imageBase64) { failFriendly('이미지를 읽지 못했어요. 다른 사진으로 해보세요.'); return; }
              data = await workerFetch(worker, {
                method: 'POST',
                timeout: 150000,
                payload: { mode: 'stamp-board', showTitle: showTitleForOcr, noticeUrl: '', noticeText: '', imageBase64 },
              });
            } catch (err) {
              console.warn('[stamp-board]', err);
              const d = err && err.data;
              if (!(d && d.reason === 'no-vision')) {
                failFriendly((err && err.message) || '중계 서버에 닿지 못했어요.');
                return;
              }
              data = d;   /* 판독 키가 없는 서버 → 아래 OCR 키로 한 번 더 시도 */
            }
            if (data && data.ok) { report(data); return; }
            if (data && data.reason === 'no-vision') {
              /* OCR.space 키로 넘어간다 */
            } else {
              const msg = [data && data.error, data && data.hint].filter(Boolean).join(' ');
              failFriendly(msg || '도장판 정보를 찾지 못했어요.');
              return;
            }
          }
          /* 중계 서버가 없거나 판독 키가 없을 때 — 기기에 저장된 무료 OCR 키로 글자를 읽어 본다 */
          const key = await ocrKeyNow();
          if (!key) {
            setAiStatus(sbStatus, 'fail',
              '이미지는 그대로 저장돼요. 이미지로 자동 채우기를 쓰려면 ⚙️ 설정에서 ✨ 중계 서버 주소나 무료 OCR 키를 넣어 주세요. 직접 입력도 언제나 돼요.');
            return;
          }
          setAiStatus(sbStatus, 'loading', '⏳ OCR로 도장판 이미지의 글자를 읽는 중…');
          try {
            const raw = await ocrSpaceParse(blob, key);
            /* v3 · 5차 — 공지문 파서가 더 많은 혜택·유효기간을 읽으면 그것을 쓰고, 아니면 간단 파서로 */
            const noticeReading = stampReadingFromNoticeText(raw, { periodEnd: normalIsoDate(board && board.createdAt) });
            const reading = (noticeReading.slots || noticeReading.milestones.length) ? noticeReading : stampFromText(raw);
            if (!reading.slots && !reading.milestones.length) {
              failFriendly('이미지에서 도장 칸·혜택을 찾지 못했어요. 직접 입력해 주세요.');
              return;
            }
            report(reading);
          } catch (err) {
            console.warn('[stamp-board OCR]', err);
            failFriendly(ocrErrorMessage(err).replace(/\s*직접 입력해 주세요\.?$/, ''));
          }
        } finally {
          sbBusy = false;
          if (sbBtn) sbBtn.disabled = false;
        }
      };

      /* ── 193차 — 작품을 고르면 대표 재관람 공지에서 칸 수·혜택 구간을 자동으로 구성 ──
         새 도장판(!isEdit)에서만 돈다. ① 공지 제목·요약 글에서 먼저 즉시 추출하고,
         ② 중계 서버나 무료 OCR 키가 있으면 대표 공지 이미지도 이어서 판독한다.
         · 사용자가 이미 손댄 값(touched)은 덮어쓰지 않는다.
         · 같은 (작품, 공지)는 한 번만 OCR 하고 결과를 캐시한다(중복 호출 방지).
         · OCR 서버·키가 없거나 실패해도 공지 글 추출값을 그대로 두고 안내한다. */
      const autoNoticeKeyOf = (show, notice) => `${(show && (show.id || show.title)) || ''}::${(notice && (notice.id || notice.title)) || ''}`;
      const autoNoticeTextOf = (notice) => [notice && notice.title, notice && notice.summary, notice && notice.body, notice && notice.memo]
        .filter(Boolean).join('\n');
      const fetchNoticeImageBlob = async (src) => {
        try {
          const res = await fetch(src, { cache: 'force-cache' });
          if (!res.ok) return null;
          const raw = await res.blob();
          if (!raw || !raw.size) return null;
          if (/^image\//i.test(raw.type || '')) return raw;
          /* 정적 서버가 webp 를 octet-stream 으로 줄 때가 있어 — 확장자로 이미지 형식을 맞춘다 */
          const ext = (String(src).split('?')[0].match(/\.(webp|png|jpe?g|gif)$/i) || [])[1] || '';
          const type = ext ? `image/${ext.toLowerCase() === 'jpg' ? 'jpeg' : ext.toLowerCase()}` : 'image/webp';
          return new Blob([raw], { type });
        } catch (err) {
          console.warn('[revisit notice image]', err);
          return null;
        }
      };
      /* 이전 작품의 자동 채움값(손대지 않은 칸만)을 기본값으로 되돌린다 */
      const resetAutoFilled = () => {
        if (!touched.slots && autoFilled.slots) {
          const el = $('#bSlots', bodyEl);
          if (el) el.value = String(DEFAULT_SLOTS);
          lastSlotsValue = String(DEFAULT_SLOTS);
          autoFilled.slots = false;
        }
        if (!touched.ms && autoFilled.ms) {
          draft.milestones = [{ at: 3, label: '', count: 1, expiresAt: '' }];
          trimmedBySlots = [];
          slotsPlaceholder = false;
          redrawMs();
          paintSlotsTrimNote();
          autoFilled.ms = false;
        }
      };
      const applyAutoNoticeReading = (reading) => {
        const slots = clamp(Number(reading && reading.slots) || 0, 0, 30);
        const milestones = (Array.isArray(reading && reading.milestones) ? reading.milestones : [])
          .map((m) => normalizeScannedMilestone(m))
          .filter((m) => m.at >= 1 && m.label)
          .sort((a, b) => a.at - b.at);
        if (!slots && !milestones.length) return;
        /* 칸 수·혜택만 반영한다(작품·도장판 이름은 건드리지 않음). force=false — 사용자가 만진 칸은 유지 */
        const { filled, kept } = applyStampReading({
          showTitle: '', boardTitle: '', slots, milestones,
          bonusNote: (reading && reading.bonusNote) || '',
          expiresAt: normalIsoDate(reading && reading.expiresAt),
        }, { force: false });
        const filledMs = filled.some((x) => /^혜택/.test(x));
        const filledSlots = filled.some((x) => /^도장 칸/.test(x));
        if (filledMs) autoFilled.ms = true;
        if (filledSlots) autoFilled.slots = true;
        const n = milestones.length;
        const bits = [];
        if (filledMs && filledSlots) {
          bits.push(`혜택 구간 ${n}개와 도장 칸 ${slots}칸을 자동으로 채웠어요! 맞는지 확인해 주세요.`);
        } else if (filledMs) {
          bits.push(`혜택 구간 ${n}개를 자동으로 채웠어요! 맞는지 확인해 주세요.`);
        } else if (filledSlots) {
          bits.push(`도장 칸 수를 ${slots}칸으로 자동으로 채웠어요! 맞는지 확인해 주세요.`);
        }
        if (kept.length) bits.push(`이미 적어 둔 값(${kept.join(' · ')})은 그대로 뒀어요.${!filledMs && n ? ` (공지에서 읽은 혜택 구간 ${n}개)` : ''}`);
        if (bits.length) setAiStatus(sbStatus, filled.length ? 'done' : 'warn', bits.join(' '));
      };

      function scheduleAutoNoticeFill() {
        if (isEdit) return;
        if (autoNoticeTimer) clearTimeout(autoNoticeTimer);
        autoNoticeTimer = setTimeout(() => { autoNoticeTimer = null; void runAutoNoticeFill(); }, 260);
      }

      async function runAutoNoticeFill() {
        if (isEdit || !boardSheetAlive) return;
        const { picked } = pickedNoticeNow();
        if (!picked) {
          if (autoNoticeAppliedKey) { resetAutoFilled(); autoNoticeAppliedKey = ''; }
          return;
        }
        const show = noticeCurrentShow();
        const key = autoNoticeKeyOf(show, picked);
        if (autoNoticeAppliedKey !== key) resetAutoFilled();   /* 다른 작품·공지로 바뀜 → 이전 자동 채움값 걷어내기 */
        const seq = ++autoNoticeSeq;

        /* 이미 읽어 둔 작품·공지 → 저장해 둔 결과만 다시 반영(OCR 중복 호출 없음) */
        if (autoNoticeCache.has(key)) {
          const cached = autoNoticeCache.get(key);
          if (cached && (cached.slots || (cached.milestones || []).length)) {
            if (autoNoticeAppliedKey === key) return;   /* 이미 같은 작품·공지 결과를 반영했으면 다시 안 함 */
            autoNoticeAppliedKey = key;
            applyAutoNoticeReading(cached);
          }
          return;
        }
        if (autoNoticeInflight.has(key)) return;

        const noticeText = autoNoticeTextOf(picked);
        const textReading = stampReadingFromNoticeText(noticeText, { periodEnd: normalIsoDate(picked && picked.date) });
        const hasText = !!(textReading.slots || textReading.milestones.length);
        if (hasText) { autoNoticeAppliedKey = key; applyAutoNoticeReading(textReading); }

        /* 대표 공지 이미지 — 중계 서버나 무료 OCR 키가 있을 때만 이어서 판독한다 */
        const imgSrc = noticeImageList(picked)[0] || '';
        const worker = workerUrlNow();
        let ocrKey = '';
        if (imgSrc && !worker) { try { ocrKey = await ocrKeyNow(); } catch (_) { ocrKey = ''; } }
        if (!imgSrc || (!worker && !ocrKey)) {
          autoNoticeCache.set(key, { ...textReading });
          if (!hasText) setAiStatus(sbStatus, 'warn', '재관람 공지에서 혜택 구간을 찾지 못했어요. 직접 입력해 주세요.');
          return;
        }
        if (seq !== autoNoticeSeq || !boardSheetAlive) return;

        autoNoticeInflight.add(key);
        setAiStatus(sbStatus, 'loading', '⏳ 재관람 공지 이미지에서 혜택 구간을 읽고 있어요…');
        let reading = null;
        try {
          const blob = await fetchNoticeImageBlob(imgSrc);
          if (blob) {
            let useWorker = !!worker;
            if (useWorker) {
              try {
                const imageBase64 = await blobDataUrl(blob);
                const data = await workerFetch(worker, {
                  method: 'POST',
                  timeout: 150000,
                  payload: { mode: 'stamp-board', showTitle: (show && show.title) || '', noticeUrl: '', noticeText: noticeText.slice(0, 2000), imageBase64 },
                });
                if (data && data.ok) {
                  reading = {
                    slots: Number(data.slots) || 0,
                    milestones: Array.isArray(data.milestones) ? data.milestones : [],
                    bonusNote: data.bonusNote || '',
                    expiresAt: normalIsoDate(data.expiresAt) || normalIsoDate(textReading.expiresAt),
                  };
                } else if (data && data.reason === 'no-vision') {
                  useWorker = false;   /* 판독 키 없는 서버 → 아래 OCR.space 로 한 번 더 */
                } else {
                  console.warn('[revisit ocr]', data && (data.error || data.reason));
                }
              } catch (err) { console.warn('[revisit ocr · worker]', err); }
            }
            if (!reading && !useWorker) {
              const keyNow = ocrKey || await ocrKeyNow().catch(() => '');
              if (keyNow) {
                try {
                  const raw = await ocrSpaceParse(blob, keyNow);
                  const parsed = stampReadingFromNoticeText(raw, { periodEnd: normalIsoDate(picked && picked.date) });
                  if (parsed.slots || parsed.milestones.length) reading = parsed;
                } catch (err) { console.warn('[revisit ocr · ocr.space]', err); }
              }
            }
          }
        } finally {
          autoNoticeInflight.delete(key);
        }

        const okReading = !!(reading && (reading.slots || (reading.milestones || []).length));
        autoNoticeCache.set(key, okReading ? { ...reading } : { ...textReading });

        /* 판독 중에 모달이 닫히거나 다른 작품·공지로 바뀌면 화면은 건드리지 않는다 */
        if (!boardSheetAlive || seq !== autoNoticeSeq) return;
        if (autoNoticeKeyOf(noticeCurrentShow(), pickedNoticeNow().picked) !== key) return;

        if (okReading) {
          autoNoticeAppliedKey = key;
          applyAutoNoticeReading(reading);
        } else if (hasText) {
          autoNoticeAppliedKey = key;
          applyAutoNoticeReading(textReading);   /* OCR 실패 — 글에서 뽑은 값 그대로 안내 */
        } else {
          setAiStatus(sbStatus, 'warn', '재관람 공지 이미지에서 혜택 구간을 자동으로 찾지 못했어요. 직접 입력해 주세요.');
        }
      }

      boardInput.addEventListener('change', async () => {
        const blob = await readFileAsBlob(boardInput, { maxW: 1200, quality: 0.85, maxBytes: 1100000 });
        if (!blob) return;
        setBoardImage(blob);
        if (!isEdit) {
          /* 새 도장판 — 이미지를 고르면 바로 읽어 폼을 채운다(사용자가 손댄 칸은 그대로) */
          await runStampOcr({ force: false });
        } else {
          /* 수정 — 기존 값을 실수로 덮지 않도록 버튼을 누를 때만 반영 */
          setAiStatus(sbStatus, 'warn', '이미지를 등록했어요. [🔎 이미지로 자동 채우기]를 누르면 칸 수·혜택을 읽어 폼에 채워요. (자동으로 덮어쓰지 않아요)');
        }
      });
      if (sbBtn) sbBtn.addEventListener('click', () => runStampOcr({ force: true }));

      footEl.querySelector('[data-act="cancel"]').addEventListener('click', closeModal);
      footEl.querySelector('[data-act="save"]').addEventListener('click', async (ev) => {
        const btn = ev.currentTarget;
        btn.disabled = true;
        try {
          readMs();
          readNoticeFields();
          const now = new Date().toISOString();
          let showId = board ? board.showId : '';
          let showTitle = board ? board.showTitle : '';
          if (!isEdit) {
            const typed = ($('#bShow', bodyEl).value || '').trim();
            if (!typed) {
              toast('작품을 검색해 주세요.', '🎭');
              btn.disabled = false;
              $('#bShow', bodyEl).focus();
              return;
            }
            const picked = pickedShowId ? showById(pickedShowId) : null;
            if (picked && picked.title === typed) {
              showId = picked.id;
              showTitle = picked.title;
            } else {
              const hit = cat.matchShowByTitle(state.shows, typed)
                || state.shows.find((s) => String(s.title || '').trim().toLowerCase() === typed.toLowerCase());
              if (hit) {
                showId = hit.id;
                showTitle = hit.title;
              } else {
                const show = await ensureShowForTitle(typed, {});
                showId = show.id;
                showTitle = show.title;
              }
            }
          }
          const slots = clamp($('#bSlots', bodyEl).value, 1, 30);
          const ruleEl = $('#bSlotRule', bodyEl);
          const slotRule = ruleEl && ruleEl.value === 'none' ? 'none' : 'show';
          /* v3 · 5차 — 칸 수를 늘렸다 줄인 뒤 저장해도 새 칸 수보다 큰 혜택 구간은 남기지 않는다 */
          const milestones = state.boardDraft.milestones
            .filter((m) => m.at >= 1 && m.label && Math.round(Number(m.at) || 0) <= slots)
            .map((m) => ({
              at: clamp(m.at, 1, 99),
              label: m.label,
              count: clamp(benefitMsCountOf(m) || 1, 1, 20),
              ...(m.countExplicit ? { countExplicit: true } : {}),
              ...(normalIsoDate(m.expiresAt) ? { expiresAt: normalIsoDate(m.expiresAt) } : {}),
            }));
          const title = ($('#bTitle', bodyEl).value || '').trim() || `${showTitle} 도장판`;
          /* 94차 — 수정 중에 적립 관리로 바뀐 값(assigned·skip 등)이 있으므로 최신 보드에서 읽는다 */
          const fresh = isEdit ? (state.stamps.find((b) => b.id === board.id) || board) : null;

          /* 194차 — 혜택 1매 단위 기록(benefitUses)을 혜택 구간 변경(이름·수량·회차 수정·삭제) 뒤에도 이어 붙인다(손실 0) */
          const nextKeys = benefitUseKeysFor({ milestones });
          const nextUses = {};
          if (fresh) {
            const prevMs = Array.isArray(fresh.milestones) ? fresh.milestones : [];
            const prevKeys = benefitUseKeysFor(fresh);
            const prevUses = benefitUsesOf(fresh);
            const matched = prevKeys.map(() => false);
            milestones.forEach((m, i) => {
              const key = nextKeys[i];
              const count = benefitMsCountOf(m);
              let src = null;
              const keyIdx = prevKeys.indexOf(key);
              if (keyIdx >= 0 && !matched[keyIdx]) { src = prevUses[prevKeys[keyIdx]] || []; matched[keyIdx] = true; }
              if (!src) {
                const at = Math.round(Number(m.at) || 0);
                const cand = prevMs.findIndex((om, oi) => !matched[oi] && Math.round(Number(om.at) || 0) === at);
                if (cand >= 0) { src = prevUses[prevKeys[cand]] || []; matched[cand] = true; }
              }
              nextUses[key] = Array.from({ length: count }, (_, j) => normalizeBenefitUseItem(src ? src[j] : null));
            });
          } else {
            milestones.forEach((m, i) => {
              nextUses[nextKeys[i]] = Array.from({ length: benefitMsCountOf(m) }, () => normalizeBenefitUseItem(null));
            });
          }
          const derivedUsedCount = benefitUsedCountFromUses({ milestones }, nextUses, nextKeys);
          const derivedUsed = Object.keys(derivedUsedCount).map(Number).filter((k) => derivedUsedCount[k] > 0).sort((a, b) => a - b);

          const row = {
            ...(fresh || {}),
            id: fresh ? fresh.id : newId('stamp'),
            showId,
            showTitle,
            title,
            slots,
            slotRule,
            milestones,
            benefitUses: nextUses,
            used: derivedUsed,
            usedCount: derivedUsedCount,
            skip: fresh && Array.isArray(fresh.skip) ? fresh.skip : [],
            assigned: fresh && Array.isArray(fresh.assigned) ? fresh.assigned : [],
            image: state.boardDraft.image || null,
            createdAt: fresh ? fresh.createdAt : now,
            updatedAt: now,
          };
          /* 171차 — 재관람 공지 설정 저장. 사용자가 직접 고친 값이 자동 공지보다 먼저 쓰인다. */
          const nbFinal = state.boardDraft.notice || {};
          if (nbFinal.off) row.noticeOff = true; else delete row.noticeOff;
          if (!nbFinal.off && nbFinal.id) row.noticeId = String(nbFinal.id); else delete row.noticeId;
          const nTitle = String(nbFinal.title || '').trim().slice(0, 80);
          const nMemo = String(nbFinal.memo || '').trim().slice(0, 1200);
          const nUrl = String(nbFinal.url || '').trim().slice(0, 500);
          if (nTitle) row.noticeTitle = nTitle; else delete row.noticeTitle;
          if (nMemo) row.noticeMemo = nMemo; else delete row.noticeMemo;
          if (nUrl) row.noticeUrl = nUrl; else delete row.noticeUrl;
          await db.put('stamps', row);
          await loadAll();
          renderAll();
          closeModal();
          toast(isEdit ? '도장판을 수정했어요.' : '도장판을 만들었어요.', '🎟️');
          switchTab('stamps');
          focusBoard(row.id);
        } catch (err) {
          console.error(err);
          toast('도장판을 저장하지 못했어요.', '⚠️');
        } finally {
          btn.disabled = false;
        }
      });
    },
  });
}

/* ── 94차 — 중복 일정 정리 ─────────────────────────────────────────── */
function recordStampWeight(rec, refs) {
  let w = 0;
  if (refs.assigned.has(rec.id) || refs.skipped.has(rec.id)) w += 4;
  if (refs.placed.has(rec.id)) w += 2;
  if (Array.isArray(rec.stampEntries) && rec.stampEntries.some((e) => e && ((e.mode && e.mode !== 'auto') || e.boardId || (Number(e.count) || 1) > 1 || (Array.isArray(e.carry) && e.carry.length)))) w += 2;
  const rv = rec.review;
  if (rv && reviewHasContent(rv)) w += 1;
  if (rec.receiptImage || rec.seatImage || castImagesOf(rec).length) w += 0.5;
  return w;
}

function duplicateRecordGroups() {
  const map = new Map();
  for (const r of state.records) {
    const key = db.recordMergeKey(r);
    if (!key) continue;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(r);
  }
  const groups = [];
  if (![...map.values()].some((l) => l.length > 1)) return groups;
  const plan = computeStampPlan();
  const refs = { assigned: new Set(), skipped: new Set(), placed: new Set() };
  for (const b of state.stamps) {
    for (const id of (Array.isArray(b.assigned) ? b.assigned : [])) refs.assigned.add(id);
    for (const id of (Array.isArray(b.skip) ? b.skip : [])) refs.skipped.add(id);
  }
  for (const slots of plan.slotsByBoard.values()) for (const s of slots) if (s.rec) refs.placed.add(s.rec.id);
  for (const [key, list] of map) {
    if (list.length <= 1) continue;
    const sorted = list.slice().sort((a, b) => recordStampWeight(b, refs) - recordStampWeight(a, refs)
      || String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
      || String(a.id).localeCompare(String(b.id)));
    groups.push({ key, keep: sorted[0], dups: sorted.slice(1) });
  }
  return groups;
}

async function dedupeRecords(groups) {
  const now = new Date().toISOString();
  const remap = new Map();
  let mergedCount = 0;
  for (const g of groups) {
    let merged = g.keep;
    for (const d of g.dups) {
      merged = db.mergeRecordPair(merged, d);
      remap.set(d.id, g.keep.id);
      mergedCount += 1;
    }
    merged.id = g.keep.id;
    merged.showId = g.keep.showId || merged.showId || '';
    merged.updatedAt = now;
    await db.put('records', merged);
  }
  if (remap.size) {
    for (const b of state.stamps) {
      const assigned = Array.isArray(b.assigned) ? b.assigned : [];
      const skip = Array.isArray(b.skip) ? b.skip : [];
      if (!assigned.some((id) => remap.has(id)) && !skip.some((id) => remap.has(id))) continue;
      const mapIds = (list) => [...new Set(list.map((id) => remap.get(id) || id))];
      await db.put('stamps', { ...b, assigned: mapIds(assigned), skip: mapIds(skip), updatedAt: now });
    }
    for (const dupId of remap.keys()) await db.remove('records', dupId);
  }
  await loadAll();
  renderAll();
  return { merged: mergedCount };
}

function openDedupeSheet() {
  const groups = duplicateRecordGroups();
  const total = groups.reduce((n, g) => n + g.dups.length, 0);
  const desc = (r) => `${esc(r.showTitle || '')} · ${esc(fmtDateLong(r.date))}${r.time ? ` ${esc(r.time)}` : ''} · ${esc(seatTextOf(r) || r.seat || '좌석 없음')}${r.bookingNo ? ` · 예매 ${esc(r.bookingNo)}` : ''}`;
  const body = !groups.length
    ? '<p class="set-note">같은 예매번호·날짜·시간·좌석의 중복 일정이 없어요.</p>'
    : `<p class="set-note">같은 예매번호·날짜·시간·좌석의 일정이 <b>${groups.length}쌍</b>(<b>${total}건</b> 합치기) 있어요. 도장판 배정이 있는 쪽을 남기고 하나로 합쳐요.</p>
       <div class="dedupe-list">${groups.map((g) => `<div class="dedupe-group">
         <div class="dedupe-line keep"><span class="dedupe-tag">유지</span><span>${desc(g.keep)}</span></div>
         ${g.dups.map((d) => `<div class="dedupe-line dup"><span class="dedupe-tag">합치기</span><span>${desc(d)}</span></div>`).join('')}
       </div>`).join('')}</div>`;
  openModal({
    title: '🧹 중복 일정 정리',
    body,
    foot: '<button type="button" class="btn ghost" data-act="close">닫기</button>'
      + (groups.length ? `<button type="button" class="btn primary" data-act="run">중복 ${total}건 합치기</button>` : ''),
    onMount: ({ footEl }) => {
      footEl.querySelector('[data-act="close"]').addEventListener('click', () => { closeModal(); openSettings('setBackup'); });
      const run = footEl.querySelector('[data-act="run"]');
      if (run) {
        run.addEventListener('click', async () => {
          run.disabled = true;
          try {
            const res = await dedupeRecords(groups);
            closeModal();
            toast(`중복 일정 ${res.merged}건을 정리했어요.`, '🧹');
            openSettings('setBackup');
          } catch (err) {
            console.error(err);
            toast('중복 일정을 정리하지 못했어요.', '⚠️');
            run.disabled = false;
          }
        });
      }
    },
  });
}

/* ── 94차 — 일정 삭제 시 도장판 배정 자동 승계 ─────────────────────── */
function recordSuccessorFor(rec) {
  if (!rec) return null;
  const no = db.normBookingNo(rec.bookingNo);
  if (!no) return null;
  const cands = state.records.filter((r) => r.id !== rec.id && r.status === 'booked' && db.normBookingNo(r.bookingNo) === no);
  if (!cands.length) return null;
  const recSeat = db.normSeatKey(db.recordSeatText(rec));
  const exact = cands.find((r) => r.date === rec.date && String(r.time || '') === String(rec.time || '') && db.normSeatKey(db.recordSeatText(r)) === recSeat);
  if (exact) return exact;
  const sameSlot = cands.find((r) => r.date === rec.date && String(r.time || '') === String(rec.time || ''));
  return sameSlot || null;
}

async function deleteRecordWithStampSuccession(rec) {
  if (!rec) return { successor: null, moved: false };
  const successor = recordSuccessorFor(rec);
  const now = new Date().toISOString();
  const mapId = (id) => (successor && id === rec.id ? successor.id : id);

  for (const b of state.stamps) {
    const assigned = Array.isArray(b.assigned) ? b.assigned : [];
    const skip = Array.isArray(b.skip) ? b.skip : [];
    const hasA = assigned.includes(rec.id);
    const hasS = skip.includes(rec.id);
    if (!hasA && !hasS) continue;
    let nextAssigned = [];
    let nextSkip = [];
    if (successor) {
      nextAssigned = [...new Set(assigned.map(mapId))];
      nextSkip = [...new Set(skip.map(mapId))];
    } else {
      nextAssigned = assigned.filter((id) => id !== rec.id);
      nextSkip = skip.filter((id) => id !== rec.id);
    }
    await db.put('stamps', { ...b, assigned: nextAssigned, skip: nextSkip, updatedAt: now });
  }

  /* 좌석별 적립 설정도 남은 일정으로 옮긴다 */
  if (successor && Array.isArray(rec.stampEntries) && rec.stampEntries.length) {
    const seats = stampSeatsOf(successor);
    const old = rec.stampEntries;
    const usedOld = new Set();
    const mapped = seats.map((s, i) => {
      const key = db.normSeatKey(s.seat);
      let j = old.findIndex((e, k) => !usedOld.has(k) && e && db.normSeatKey(e.seat) === key);
      if (j < 0 && i < old.length && !usedOld.has(i)) j = i;
      if (j >= 0) { usedOld.add(j); return { ...normalizeStampEntry(old[j], s.seat), seat: s.seat }; }
      return null;
    });
    if (mapped.some(Boolean)) {
      const nextSucc = { ...successor, stampEntries: mapped, updatedAt: now };
      if (!nextSucc.showId && rec.showId) nextSucc.showId = rec.showId;
      await db.put('records', nextSucc);
    }
  } else if (successor && !successor.showId && rec.showId) {
    await db.put('records', { ...successor, showId: rec.showId, updatedAt: now });
  }

  await db.remove('records', rec.id);
  /* v3 · 11차 — 공유한 시야 후기가 있으면 서버 행도 지우려 시도한다(실패해도 로컬 삭제는 막지 않는다) */
  let sightShareId = String(rec.sightReviewId || '').trim();
  let sightDeleteOk = true;
  if (sightShareId) {
    try {
      const del = await sightShareDelete(rec);
      sightDeleteOk = !!del.ok;
    } catch (err) {
      console.warn('[sight] delete on record remove', err);
      sightDeleteOk = false;
    }
  }
  return { successor, moved: !!successor, sightShareId, sightDeleteOk };
}

/* ══ 3단계: 공연정보 페이지 · 공용 카탈로그 ═════════════════════════ */

function normTime(value) {
  const s = String(value == null ? '' : value).trim();
  const m = s.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return '';
  return `${m[1].padStart(2, '0')}:${m[2]}`;
}

function fmtPeriod(show) {
  const a = show && show.periodStart ? show.periodStart : '';
  const b = show && show.periodEnd ? show.periodEnd : '';
  const dotted = (iso) => {
    const d = parseISO(iso);
    return d ? `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}` : iso;
  };
  if (a && b) return `${dotted(a)} ~ ${dotted(b)}`;
  return a || b || '기간 미정';
}

function showRuntimeText(show) {
  if (!show) return '';
  if (show.runtimeText) return show.runtimeText;
  if (show.runtimeMin) return `${show.runtimeMin}분`;
  return '';
}

function showCastNames(show) {
  const out = [];
  const push = (value) => {
    const name = String(typeof value === 'string' ? value : (value && value.name) || '').trim();
    if (name && !out.includes(name)) out.push(name);
  };
  (Array.isArray(show.cast) ? show.cast : []).forEach(push);
  (Array.isArray(show.performances) ? show.performances : []).forEach((p) => (Array.isArray(p.cast) ? p.cast : []).forEach(push));
  return out;
}

/* ── 배역 → 배우 ───────────────────────────────────────────────────
   카탈로그의 `castRoles`(배역별 배우)를 먼저 쓰고, 없으면 공식 회차 캐스팅에서
   `roles` 순서대로 읽어 만든다(샤이닝처럼 배역을 돌아가며 맡는 배우는
   가장 많이 맡은 배역을 대표 배역으로 삼는다). */
function castRolesOf(show) {
  if (!show) return null;
  if (show.castRoles && typeof show.castRoles === 'object' && Object.keys(show.castRoles).length) {
    return show.castRoles;
  }
  const roles = Array.isArray(show.roles) ? show.roles : [];
  const perfs = Array.isArray(show.performances) ? show.performances : [];
  if (!roles.length || !perfs.length) return null;
  const tally = new Map();
  for (const perf of perfs) {
    const cast = Array.isArray(perf.cast) ? perf.cast : [];
    if (cast.length !== roles.length) continue;
    cast.forEach((name, i) => {
      const key = String(name || '').trim();
      if (!key) return;
      if (!tally.has(key)) tally.set(key, new Map());
      const row = tally.get(key);
      row.set(roles[i], (row.get(roles[i]) || 0) + 1);
    });
  }
  if (!tally.size) return null;
  const map = {};
  for (const [name, row] of tally) {
    const role = Array.from(row.entries()).sort((a, b) => b[1] - a[1])[0][0];
    if (!map[role]) map[role] = [];
    if (!map[role].includes(name)) map[role].push(name);
  }
  return map;
}

/* 배역 순서 → 그 배역 안에서 나이 많은 순(출생연도 오름차순).
   출생연도를 모르는 배우는 확인된 배우 뒤에 공식 캐스팅 순서대로 둔다. */
function sortCastByAge(show, names) {
  const birth = (show && show.actorBirthYear) || {};
  const official = new Map();
  (Array.isArray(show && show.cast) ? show.cast : []).forEach((value, i) => {
    const name = String(typeof value === 'string' ? value : (value && value.name) || '').trim();
    if (name && !official.has(name)) official.set(name, i);
  });
  return names.slice().sort((a, b) => {
    const ya = Number(birth[a]) || 0;
    const yb = Number(birth[b]) || 0;
    if (ya && yb && ya !== yb) return ya - yb;
    if (ya && !yb) return -1;
    if (!ya && yb) return 1;
    const oa = official.has(a) ? official.get(a) : 999;
    const ob = official.has(b) ? official.get(b) : 999;
    if (oa !== ob) return oa - ob;
    return String(a).localeCompare(String(b), 'ko');
  });
}

/* 배역별 그룹 — 없으면 배역 이름 없이 한 줄 */
function showCastGroups(show) {
  const names = showCastNames(show);
  if (!names.length) return [];
  const roles = castRolesOf(show);
  if (!roles) return [{ role: '', ...genderSplitOf(show, sortCastByAge(show, names)) }];
  const order = Array.isArray(show.roles) && show.roles.length ? show.roles.slice() : Object.keys(roles);
  for (const key of Object.keys(roles)) if (!order.includes(key)) order.push(key);
  const groups = [];
  const placed = new Set();
  for (const role of order) {
    const list = (roles[role] || []).filter((n) => names.includes(n));
    if (!list.length) continue;
    list.forEach((n) => placed.add(n));
    groups.push({ role, ...genderSplitOf(show, sortCastByAge(show, list)) });
  }
  const rest = names.filter((n) => !placed.has(n));
  if (rest.length) groups.push({ role: '그 외', ...genderSplitOf(show, sortCastByAge(show, rest)) });
  return groups;
}

/* 31차 — 배우 프로필 사진 주소(`show.actorPhotos[배우]`) — 없으면 '' */
function actorPhotoOf(show, name) {
  const map = show && show.actorPhotos;
  if (!map || typeof map !== 'object') return '';
  const url = map[name] || map[String(name || '').trim()];
  return typeof url === 'string' ? url : '';
}

/* ── 41차 — 배우 성별 메타 ────────────────────────────────────────
   `show.castGenders` = { 배우: 'M' | 'F' }. 같은 배역에 남·여가 섞인
   젠더프리 캐스팅(사춘기 A·B역 등)에서 성별로 나눠 보여 주기 위한 값이다.
   확인된 배우만 들어 있고, 모르는 배우는 성별 없이 기존 순서(나이순)를 지킨다. */
function castGendersOf(show) {
  const raw = show && show.castGenders;
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  for (const [name, value] of Object.entries(raw)) {
    const g = String(value || '').trim().toUpperCase();
    const key = String(name || '').trim();
    if (key && (g === 'M' || g === 'F')) out[key] = g;
  }
  return out;
}


/* 나이순으로 놓인 이름 목록을 성별로 나눈다 — 남 → 여 → 성별 모름 순.
   한 배역에 남·여가 같이 있을 때만 나누고(그 밖에는 그대로), 각 성별 안에서는
   들어온 나이순을 유지한다. */
function genderSplitOf(show, sortedNames) {
  const genders = castGendersOf(show);
  const male = [];
  const female = [];
  const unknown = [];
  for (const name of sortedNames) {
    const g = genders[name];
    if (g === 'M') male.push(name);
    else if (g === 'F') female.push(name);
    else unknown.push(name);
  }
  if (!male.length || !female.length) {
    return { actors: sortedNames.slice(), segments: [], mixed: false };
  }
  const segments = [
    { gender: 'M', actors: male },
    { gender: 'F', actors: female },
    ...(unknown.length ? [{ gender: '', actors: unknown }] : []),
  ].filter((seg) => seg.actors.length);
  return { actors: segments.flatMap((seg) => seg.actors), segments, mixed: true };
}

/* 배역 → 배우 — 공지에서 읽은 배역 정보를 작품에 보탠다(31차).
   이미 있는 배역·배우는 지우지 않고, 없던 것만 더한다. 저장할 게 없으면 null. */
function mergeCastRoles(show, incoming) {
  if (!show || !incoming || !Array.isArray(incoming.roles) || !incoming.roles.length) return null;
  const roles = Array.isArray(show.roles) ? show.roles.slice() : [];
  const castRoles = { ...(castRolesOf(show) || {}) };
  let changed = false;
  for (const role of incoming.roles) {
    const actors = (incoming.castRoles && incoming.castRoles[role]) || [];
    if (!castRoles[role]) { castRoles[role] = []; changed = true; }
    for (const n of actors) {
      if (!castRoles[role].includes(n)) { castRoles[role].push(n); changed = true; }
    }
    if (!roles.includes(role)) { roles.push(role); changed = true; }
  }
  return changed ? { roles, castRoles } : null;
}

/* 공지 응답·글에서 배역 정보를 꺼낸다 — 서버가 읽은 값 우선, 없으면 글에서 직접 */
function rolesFromNoticeData(data, rawText, show) {
  const clean = (obj) => {
    const src = obj && typeof obj.castRoles === 'object' && !Array.isArray(obj.castRoles) ? obj.castRoles : {};
    const out = {};
    for (const [role, actors] of Object.entries(src)) {
      const list = (Array.isArray(actors) ? actors : []).map((n) => String(n || '').trim()).filter(Boolean);
      if (role && list.length) out[String(role).trim()] = list;
    }
    const order = (Array.isArray(obj && obj.roles) ? obj.roles : []).map((r) => String(r || '').trim()).filter((r) => out[r]);
    for (const role of Object.keys(out)) if (!order.includes(role)) order.push(role);
    return { roles: order, castRoles: out };
  };
  const fromWorker = clean(data);
  if (fromWorker.roles.length) return fromWorker;
  try { return clean(parseCastRoles(rawText || '', { castNames: showCastNames(show) })); } catch (_) { return { roles: [], castRoles: {} }; }
}

function myRecordsFor(show) {
  if (!show || !show.id) return [];
  return state.records.filter((r) => recordShowId(r) === show.id);
}

/* 117차 — 내가 실제로 보는(갖고 있는) 기록인지.
   `양도·양수·나눔`(status 'transfer') 중 양수(in)·나눔 받음(share)은 내 관극 기록이지만,
   양도(out)로 넘긴 기록은 내가 보지 않으므로 뺀다. */
function isMyRecord(rec) {
  if (!rec) return false;
  if (rec.status === 'transfer') return rec.transferKind === 'in' || rec.transferKind === 'share';
  /* 130차 — 실예매 안의 좌석별 양도·양수도 반영: 양수(in)는 내 자리, 모든 좌석을 양도했으면 내 기록이 아니다 */
  if (rec.status === 'booked') return hasOwnSeat(rec);
  return true;
}

function recordForPerformance(show, perf) {
  const recs = myRecordsFor(show).filter(isMyRecord);
  const exact = recs.find((r) => r.date === perf.date && normTime(r.time) === normTime(perf.time));
  if (exact) return exact;
  return recs.find((r) => r.date === perf.date && !normTime(r.time)) || null;
}

/* ── 공연정보 페이지 ─────────────────────────────────────────────── */
function openShowPage(showId, { backTo = null, fromRecord = null } = {}) {
  const show = showById(showId);
  if (!show) { toast('작품 정보를 찾지 못했어요.', '⚠️'); return; }
  const recs = myRecordsFor(show).filter(isMyRecord).slice()
    .sort((a, b) => `${a.date}${a.time || ''}`.localeCompare(`${b.date}${b.time || ''}`));
  const today = todayISO();
  const next = recs.find((r) => r.date && r.date >= today);
  let anchor = (next && next.date) || '';
  if (!anchor && show.periodStart && show.periodEnd && show.periodStart <= today && today <= show.periodEnd) anchor = today;
  if (!anchor) anchor = show.periodStart || today;
  const d = parseISO(anchor) || new Date();
  state.showPage = {
    showId: show.id,
    backTo,
    fromRecord,
    month: { y: d.getFullYear(), m: d.getMonth() },
    cast: [],
    pickDate: '',
    seatMapId: '',
    showPast: false,
  };
  els.showPage.hidden = false;
  els.showPage.scrollTop = 0;
  lockScroll();
  renderShowPage({ keepScroll: false });
}

function closeShowPage() {
  const sp = state.showPage;
  els.showPage.hidden = true;
  els.showPageBody.innerHTML = '';
  state.showPage = null;
  lockScroll();
  if (sp && sp.fromRecord) openDetail(sp.fromRecord);
}

function renderShowPage({ keepScroll = true } = {}) {
  if (!state.showPage || els.showPage.hidden) return;
  const show = showById(state.showPage.showId);
  if (!show) { closeShowPage(); return; }
  const scrollTop = keepScroll ? els.showPage.scrollTop : 0;
  els.spTitle.textContent = show.title || '공연정보';
  updateShowPageFavButton();
  /* 51차 — 섹션 순서: 요약 → 출연진·페어 필터 → 이벤트·회차 달력.
     페어를 고르면 바로 아래 달력에서 그 배우 회차만 남으므로 한 흐름으로 보인다.
     페이지 가운데 큰 `🪑 공식 좌석배치도` 카드는 뺐고(#spSeatMaps → 팝업),
     좌석배치도는 위 요약 줄의 `💺 … 좌석배치도` 칩을 눌러 팝업으로 연다.
     spSeatMapHTML() 은 되돌릴 수 있게 함수만 남겨 둔다. */
  els.showPageBody.innerHTML = spHeroHTML(show) + spCastHTML(show) + spProgramsHTML(show) + spEventsHTML(show) + spFootHTML(show);
  if (keepScroll) els.showPage.scrollTop = scrollTop;
  else els.showPage.scrollTop = 0;
}

function spHeroHTML(show) {
  const posterUrl = posterUrlFor(show);
  const recs = myRecordsFor(show).filter(isMyRecord);
  const planned = recs.filter((r) => r.status === 'planned').length;
  const booked = recs.filter((r) => r.status === 'booked').length;
  const allLinks = officialLinksOf(show);
  /* 31차 — 정식 티켓팅 오픈 예매처만 보여 준다 */
  const links = allLinks.filter(isVisibleOfficialLink);
  /* 35차 — 예매처·공식 홈페이지와 SNS 계정을 갈라 놓는다.
     SNS(X·인스타)는 예매 버튼 줄에 섞이면 이름만 길어 줄을 잡아먹어서, 아래 작은 칩 줄로 뺐다. */
  const snsLinks = links.filter((l) => String(l.kind || '').toLowerCase() === 'sns');
  const bookingLinks = links.filter((l) => String(l.kind || '').toLowerCase() !== 'sns');
  /* 36차 — 버튼 이름은 화면에서만 짧게 통일하고(카탈로그 원본 라벨은 그대로),
     2개 이상이면 한 줄에 2개씩 놓는다. */
  const bookingItems = bookingLinkItems(bookingLinks);
  const linksClass = bookingItems.length >= 2 ? 'sp-links two-col' : 'sp-links';
  const linksHint = allLinks.length
    ? '정식 오픈한 예매처가 아직 없어요. 공식 X·공홈에서 열림 소식을 확인해 주세요.'
    : (adminMode ? '공식 링크가 아직 없어요. ✏️에서 추가할 수 있어요.' : '공식 링크가 아직 없어요.');
  /* 1단계 — 공용 극장 좌석배치도(catalog/venues.json)가 이 작품에 붙었는지 */
  const layout = layoutForVenue(show.venue, show.venueId);
  /* 47차 — 작품에 수집된 공식(예매처·등급별) 좌석배치도가 있으면 그쪽을 먼저 보여 준다.
     51차 — 페이지 안 카드 대신 **팝업**으로 띄운다(칩을 누르면 바로 열린다).
     56차 — 내가 직접 등록한 배치도도 같은 칩으로 열린다.
     106차 — 공식이든 내가 올린 것이든 버튼 문구는 `💺 좌석배치도` 로 통일한다.
     (`.내 좌석배치도.` 라고 하면 내가 올렸다고 표시되는 것처럼 보여 어색하다는 피드백) */
  const officialMaps = officialSeatMapsOf(show);
  const userMaps = rawUserSeatMapsOf(show);
  const seatChip = (officialMaps.length || userMaps.length)
    ? `<button type="button" class="sp-venue-chip is-official" data-venue-map="1" title="좌석배치도를 팝업으로 봅니다">💺 좌석배치도</button>`
    : layout
    ? `<button type="button" class="sp-venue-chip" data-venue-map="1" title="이 극장의 공용 좌석배치도를 크게 봅니다">💺 ${esc(layout.name)} 좌석배치도</button>`
    : '';
  const meta = [];
  if (show.venue) meta.push(`<span class="sp-line">📍 ${esc(show.venue)}</span>`);
  const bits = [fmtPeriod(show)];
  if (showRuntimeText(show)) bits.push(showRuntimeText(show));
  meta.push(`<span class="sp-line">🗓 ${esc(bits.join(' · '))}</span>`);
  /* 46차 — 공연명 줄: `(26)`·`(26-27)` 연도 괄호 + 시즌 네모칸 + 관람 횟수 */
  const yearOf = (iso) => { const m = String(iso || '').match(/^(\d{4})/); return m ? m[1].slice(2) : ''; };
  const y1 = yearOf(show.periodStart);
  const y2 = yearOf(show.periodEnd);
  const yearTag = y1 ? (y2 && y2 !== y1 ? `(${y1}-${y2})` : `(${y1})`) : '';
  const season = String(show.season || '').trim();
  const seasonBox = season ? `<span class="sp-season-box" title="시즌 표기">${esc(season)}</span>` : '';
  const mineChips = recs.length
    ? `${booked ? `<span class="sp-mine-chip booked">관람 ${booked}회</span>` : ''}${planned ? `<span class="sp-mine-chip planned">예정 ${planned}회</span>` : ''}`
    : '';
  const mine = recs.length
    ? ''
    : '<p class="sp-hint">아직 내 관극 기록이 없어요. 아래 달력에서 날짜를 누르고 <b>관람 예정 등록</b>을 누르면 달력에 담겨요.</p>';
  /* 53차 — 링크 줄 정리.
     ① 예매처가 1개이고 공식 SNS 도 1개면 두 링크를 **한 줄에 나란히** 놓는다
        (예: `티켓링크 ↗` `X @nangman_b20 ↗`). 그 밖의 경우는 예매처 줄 + SNS 줄 그대로.
     ② SNS 칩 앞의 `SNS` 머리글은 뺐다 — `X @계정`·`IG @계정` 만 봐도 SNS 임이 드러난다. */
  const bookingAnchor = ({ link: l, label }) => `<a class="sp-link${isTicketPurchaseLink(l) ? ' sp-link-ticket' : ''}" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" title="${esc(l.label || label)}">${esc(label)} ↗</a>`;
  const snsAnchor = (l) => `<a class="sp-link-sns" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" title="${esc(l.label || 'SNS')}">${esc(shortSnsLinkLabel(l) || 'SNS')} ↗</a>`;
  /* 77차 — SNS가 2개 이상이면 예매처 버튼처럼 2열 그리드로 한 줄에 나란히 놓는다.
     1개면 그대로 작은 칩 하나, 3개 이상이면 2개씩 줄바꿈. */
  const snsClass = snsLinks.length >= 2 ? 'sp-sns-links two-col' : 'sp-sns-links';
  const linksHTML = bookingItems.length === 1 && snsLinks.length === 1
    ? `<div class="sp-links one-line">${bookingAnchor(bookingItems[0])}${snsAnchor(snsLinks[0])}</div>`
    : `${bookingItems.length ? `<div class="${linksClass}">${bookingItems.map(bookingAnchor).join('')}</div>` : `<p class="sp-hint">${linksHint}</p>`}${snsLinks.length ? `<div class="${snsClass}">${snsLinks.map(snsAnchor).join('')}</div>` : ''}`;
  return `
  <section class="sp-hero">
    <div class="sp-poster">
      ${posterUrl
        ? `<img src="${esc(posterUrl)}" alt="${esc(show.title)} 포스터">`
        : `<span aria-hidden="true">🎭</span>`}
    </div>
    <div class="sp-meta">
      <p class="sp-kicker">🎭 공연정보</p>
      <h3 class="sp-name"><span class="sp-name-line">${esc(show.title)}${show.subtitle ? ` <small>${esc(show.subtitle)}</small>` : ''}<span class="sp-year">${esc(yearTag)}</span>${seasonBox}</span>${mineChips ? `<span class="sp-name-mine">${mineChips}</span>` : ''}</h3>
      ${meta.join('')}
      ${linksHTML}
      ${mine}
    </div>
    <div class="sp-tools">
      <button type="button" class="btn soft sm sp-refresh" data-act="refresh" aria-label="새로고침" title="공용 DB의 최신 공연 정보로 새로 고치기"><span class="sp-refresh-icon" aria-hidden="true">🔄</span><span class="sp-refresh-label">새로고침</span></button>
      ${seatChip}
    </div>
    ${/* 65차 — 사용자 모드에서도 보이는 📮 업데이트 요청. 위의 두 버튼 줄이 좁아(390px) 한 줄을 따로 쓴다. */ ''}
    <div class="sp-request-row">
      <button type="button" class="btn ghost sm sp-request" data-act="updatereq" aria-label="업데이트 요청">
        <span aria-hidden="true">📮</span><span>업데이트 요청</span><small>공식 공지 링크만 있으면 돼요</small>
      </button>
    </div>
  </section>`;
}

/* ── 아직 채우지 못한 작품 정보 ────────────────────────────────────
   이벤트 달력이 비어 있는 작품은 나중에라도 이어서 채울 수 있게 배너로 알린다. */
function showEventGaps(show) {
  const gaps = [];
  if (!(Array.isArray(show.events) && show.events.length)) gaps.push('공식 이벤트 공지를 아직 넣지 않았어요');
  if (!(Array.isArray(show.performances) && show.performances.length)) gaps.push('회차·캐스팅 스케줄이 비어 있어요');
  if (!(Array.isArray(show.cast) && show.cast.length)) gaps.push('출연진이 비어 있어요');
  if (!show.poster && !show.posterUrl && !posterUrlFor(show)) gaps.push('공식 포스터가 아직 없어요');
  return gaps;
}

function missingBannerHTML(show) {
  const gaps = showEventGaps(show);
  if (!gaps.length) return '';
  /* 25차 수정 — 배너 안의 버튼 줄(.ev-missing-actions)을 뺐다.
     바로 위 `.sp-ev-actions` 에 `＋ 회차 등록` 이 이미 있고, 작품 정보는 헤더의 ✏️ 로 들어가므로
     같은 버튼이 두 줄로 겹쳐 보였다. 배너는 부족한 정보 안내만 남긴다.
     `addperf`·`edit`·`addevent` 핸들러는 그대로 살아 있다(위 버튼·✏️·이벤트 폼에서 쓴다). */
  return `<div class="ev-missing">
      <div class="ev-missing-title">⚠️ 아직 채우지 못한 정보가 있어요</div>
      <ul class="ev-missing-list">${gaps.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>
    </div>`;
}

/* 일정을 새로 담은 직후, 이벤트 달력이 없는 작품이면 지금 만들지 묻는다 */
function offerEventCalendar(show) {
  if (!show || !show.id) return;
  if (Array.isArray(show.events) && show.events.length) return;
  openModal({
    title: '🎉 이벤트 달력이 아직 없어요',
    body: `
      <p class="set-note"><b>${esc(show.title)}</b>의 공식 이벤트·회차 정보가 아직 없어요.<br>
        지금 바로 이벤트 달력을 만드시겠어요?<br>
        <span class="ev-offer-sub">나중에 <b>🎭 공연정보</b>에서도 언제든 만들 수 있어요.</span></p>
      <ul class="ev-offer-list">
        <li><b>지금 만들기</b> — 이벤트 이름·기간·공식 원문 링크를 바로 넣어요</li>
        <li><b>나중에 만들기</b> — 달력에 그대로 두고, 공연정보의 ⚠️ 배너에서 이어서 만들어요</li>
      </ul>`,
    foot: `<button type="button" class="btn ghost" data-act="later">나중에 만들기</button>
      <button type="button" class="btn primary" data-act="now">지금 만들기</button>`,
    onMount: ({ footEl }) => {
      footEl.querySelector('[data-act="later"]').addEventListener('click', () => {
        closeModal();
        toast('공연정보의 ⚠️ 배너에서 언제든 이벤트 달력을 만들 수 있어요.', '🎭');
      });
      footEl.querySelector('[data-act="now"]').addEventListener('click', () => {
        closeModal();
        openEventForm({ show });
      });
    },
  });
}

/* 이벤트 하나를 달력 위 띠(bar)로 그리기 위해 기간을 낸다.
   12/19 수정 — `dates` 가 있으면 중복 제거·정렬한 뒤 하루씩 이어지는 날짜끼리
   연속 구간(run)으로 묶어 구간마다 띠 하나를 만든다.
   (예전에는 휴관일 한 칸만 빠져도 전체 기간을 하루짜리 띠로 전부 쪼개 버렸다.)
   예: [12/15..12/20, 12/22..12/27, 12/29..1/3] → 띠 3개.
   `dates` 가 비어 있으면 dateStart~dateEnd 를 그대로 한 띠로 쓴다. */
function spEventBars(events) {
  const out = [];
  for (const ev of events) {
    const dates = Array.from(new Set((Array.isArray(ev.dates) ? ev.dates : []).map(String).filter(Boolean))).sort();
    if (!dates.length) {
      const from = String(ev.dateStart || '').trim();
      const to = String(ev.dateEnd || from).trim();
      if (!from) continue;
      out.push({ ev, start: from, end: to || from });
      continue;
    }
    const runs = [];
    for (const d of dates) {
      const day = parseISO(d);
      if (!day) continue;
      const last = runs[runs.length - 1];
      if (last && Math.round((day - last.lastDay) / 86400000) === 1) {
        last.end = d;
        last.lastDay = day;
      } else {
        runs.push({ start: d, end: d, lastDay: day });
      }
    }
    if (!runs.length) {
      const from = String(ev.dateStart || dates[0] || '').trim();
      if (!from) continue;
      out.push({ ev, start: from, end: String(ev.dateEnd || from).trim() || from });
      continue;
    }
    if (runs.length === 1) {
      /* dates 가 한 덩어리면 기존처럼 dateStart~dateEnd(있으면)를 쓴다 */
      out.push({ ev, start: ev.dateStart || runs[0].start, end: ev.dateEnd || runs[0].end });
    } else {
      for (const r of runs) out.push({ ev, start: r.start, end: r.end });
    }
  }
  return out;
}

/* 이벤트 띠 색 — 이벤트마다 다른 색으로 구분한다(열 가지가 돌아 쓴다) */
const EVENT_COLORS = ['#3b5bdb', '#c2410c', '#0f766e', '#a21caf', '#b45309', '#15803d', '#b91c1c', '#4338ca', '#0369a1', '#7c3aed'];
function eventColorOf(events) {
  const sorted = (events || []).slice().sort((a, b) => String(a.dateStart || '').localeCompare(String(b.dateStart || ''))
    || String(a.title || '').localeCompare(String(b.title || ''), 'ko'));
  const map = new Map();
  sorted.forEach((ev, i) => map.set(ev.id, EVENT_COLORS[i % EVENT_COLORS.length]));
  return (id) => map.get(id) || EVENT_COLORS[0];
}

/* ── 41차 — 회차(납공·밤공)에만 걸리는 이벤트 ──────────────────────
   같은 날이라도 납공과 밤공에 적용되는 이벤트가 다를 수 있다(수레바퀴 아래서
   12/25 — 14:00 트리플 적립 · 18:00 크리스마스 럭키드로우).
   이벤트에 `times: ['14:00']`(정확한 시각) 또는 `session: 'matinee'|'evening'`
   (납공·밤공)을 적으면 그 회차에만 걸리는 이벤트로 다룬다. */
const SESSION_MATINEE_BEFORE_HOUR = 17;

function eventSessionOf(ev) {
  if (!ev || typeof ev !== 'object') return null;
  const times = (Array.isArray(ev.times) ? ev.times : []).map((t) => normTime(t)).filter((t) => /^\d{2}:\d{2}$/.test(t));
  const session = String(ev.session || '').toLowerCase();
  const startTime = /^\d{2}:\d{2}$/.test(normTime(ev.startTime)) ? normTime(ev.startTime) : '';
  const endTime = /^\d{2}:\d{2}$/.test(normTime(ev.endTime)) ? normTime(ev.endTime) : '';
  if (!times.length && session !== 'matinee' && session !== 'evening' && !startTime && !endTime) return null;
  return { times, session: session === 'matinee' || session === 'evening' ? session : '', startTime, endTime };
}

function eventSessionBadge(ev) {
  const spec = eventSessionOf(ev);
  if (!spec) return '';
  if (spec.times.length) return spec.times.map((t) => `${Number(String(t).slice(0, 2))}시`).join('·');
  if (spec.session) return spec.session === 'matinee' ? '☀️낮' : '🌙밤';
  const h = (t) => `${Number(String(t).slice(0, 2))}시`;
  if (spec.startTime && spec.endTime) return `${h(spec.startTime)}~${h(spec.endTime)}`;
  if (spec.startTime) return `${h(spec.startTime)}~`;
  return `~${h(spec.endTime)}`;
}

/* 59차 — 이벤트 수정 폼의 `대상 회차` 안내 문구.
   `boundary` 는 첫날/마지막 날 회차 경계(`startTime`/`endTime`)로 걸린 이벤트의 배지 글자. */
function eventScopeHint(scope, boundary) {
  if (scope === 'matinee') return `${SESSION_MATINEE_BEFORE_HOUR}시 전 낮 공연에만 걸려요.`;
  if (scope === 'evening') return `${SESSION_MATINEE_BEFORE_HOUR}시 이후 밤 공연에만 걸려요.`;
  if (scope === 'times') return '적은 시각의 회차에만 걸려요. 쉼표로 여럿 적을 수 있어요.';
  if (boundary) return `지금은 회차 경계(${boundary})로 걸려 있어요. 그대로 두면 유지되고, 다른 칸을 고르면 풀려요.`;
  return '그 기간의 모든 회차에 걸쳐요.';
}

/* 77차 — 관극 카드 상단에 그날의 이벤트를 간략 칩으로 보여 주기 위한 도우미.
   ① 이벤트의 `dates`에 날짜가 있거나, `dates` 없이 `dateStart`~`dateEnd` 범위가 그 날을 덮으면 당일 이벤트.
   ② 그날 회차 시각이 걸린 이벤트(`times`·`session`·`startTime`/`endTime`)는 그 회차에 해당할 때만.
   ③ 시각 구분이 없는 전일(종일) 이벤트는 그날 모든 회차에 해당한다. */
function eventLinkOf(ev) {
  return String((ev && (ev.url || ev.sourceUrl || ev.link)) || '').trim();
}

function eventOccursOnDate(ev, iso) {
  if (!ev || !iso) return false;
  const dates = (Array.isArray(ev.dates) ? ev.dates : []).map(String).filter(Boolean);
  if (dates.includes(iso)) return true;
  if (!dates.length) {
    const from = String(ev.dateStart || '').trim();
    const to = String(ev.dateEnd || from).trim();
    if (from && iso >= from && iso <= (to || from)) return true;
  }
  return false;
}

function eventsForRecordOnDate(rec, show) {
  if (!rec || !rec.date) return [];
  const src = show || showFor(rec);
  const events = Array.isArray(src && src.events) ? src.events : [];
  const perf = { date: rec.date, time: rec.time || '' };
  return events.filter((ev) => ev && ev.title && eventOccursOnDate(ev, rec.date) && eventAppliesToPerf(ev, perf));
}

/* 이 회차에 이 이벤트가 걸리는가 — 회차 한정이 아니면 항상 true
   `startTime`/`endTime` 은 첫날/마지막 날의 경계 회차를 뜻한다
   (예: `12/25 18:30 공연부터 12/27 14:00 공연까지`) */
function eventAppliesToPerf(ev, perf) {
  const spec = eventSessionOf(ev);
  if (!spec) return true;
  const time = normTime(perf && perf.time);
  if (!/^\d{2}:\d{2}$/.test(time)) return true;
  if (spec.times.length) return spec.times.includes(time);
  if (spec.session === 'matinee') return Number(time.slice(0, 2)) < SESSION_MATINEE_BEFORE_HOUR;
  if (spec.session === 'evening') return Number(time.slice(0, 2)) >= SESSION_MATINEE_BEFORE_HOUR;
  const date = String((perf && perf.date) || '');
  const first = String(ev.dateStart || (Array.isArray(ev.dates) ? ev.dates[0] : '') || '');
  const last = String(ev.dateEnd || (Array.isArray(ev.dates) ? ev.dates[ev.dates.length - 1] : '') || '');
  if (spec.startTime && first && date && date <= first) return time >= spec.startTime;
  if (spec.endTime && last && date && date >= last) return time <= spec.endTime;
  return true;
}

/* ══ 157차 — 관극 카드 `🎁 당일 혜택 수령` 풀 패키지 ═══════════════
   관극 기록에 걸린 공용 DB 이벤트 중 ‘그날 관람하고 받을 수 있는’ 수령형 혜택만
   자동 선별하고, 도장판 혜택(msUsedCount)·직접 추가 항목까지 한 섹션에서 체크·수량
   조절한다. 저장 위치는 기록 자체의 `benefitClaims`:
     rec.benefitClaims = {
       events: { [evId]: { got, total, updatedAt } },
       hidden: [evId, …],
       custom: [{ id, label, got, total, updatedAt }],
     }
   도장판 혜택은 기존처럼 board.usedCount 가 원본이라 관극 카드 ↔ 도장판 탭이
   같은 값을 즉시 읽고 쓴다(양방향 동기화). */
const BENEFIT_CLAIM_INCLUDE = [
  '증정', '엽서', '포카', '포토카드', '할인권', '티켓홀더', '북마크', '책갈피', '스티커',
  '배지', '뱃지', '키링', '굿즈', '폴라', '폴라로이드', '싸인', '사인', '마그넷', '텀블러',
  '에코백', '리유저블', '포스터', '프로그램북', '팜플렛', '기프트', '증정품', '선물', '럭키드로우',
];
/* 제외 키워드와 함께 있어도 이 명시적 수령 키워드가 있으면 수령형으로 본다
   (182차: '럭키드로우' 제거 — 티켓오픈·할인·무대인사 같은 복합 행사에서 추첨 이벤트 문구만으로
   수령형에 걸리지 않도록. 단독 럭키드로우 위크는 INCLUDE 키워드로 그대로 잡힌다.) */
const BENEFIT_CLAIM_EXPLICIT = ['증정', '엽서', '포카', '포토카드', '할인권', '키링', '기프트'];
const BENEFIT_CLAIM_EXCLUDE = [
  '티켓오픈', '티켓 오픈', '타임세일', '타임 세일', '링크위크', '링크 위크', 'LINK : 72',
  '무대인사', '무대 인사', '커튼콜 데이', '커튼콜 위크', '관객과의 대화', '하이터치', '하이터치회',
  '슈가데이', '슈가DAY', '그래이공', '피처링', '포토타임',
  '취소', '변경',
];
/* 182차 — 제목 자체가 할인·특가·타임세일 같은 판매/할인 공지인데 제목에 명시적 증정 키워드
   (증정·엽서·포토카드·할인권 등)가 없으면, 설명(desc)의 부수 문구 때문에 수령형으로 보지 않는다.
   예) ‘슈가데이 50% (NOL 단독)’ → 제외 / ‘3회 40% 할인권 증정’ → 유지 */
const BENEFIT_CLAIM_TITLE_DISCOUNT = /\d+\s*%|할인|특가|타임\s*세일|TIME\s*SALE|슈가\s*데이|슈가DAY/i;
/* 온라인 후기·SNS 인증 이벤트는 당일 현장 수령형이 아니라서 명시 키워드가 있어도 뺀다 */
const BENEFIT_CLAIM_ALWAYS_EXCLUDE = ['관람 후기', '관람후기', '후기 이벤트', '후기이벤트', '리뷰 이벤트', '리뷰이벤트', 'SNS', '인증샷', '인스타', '블로그'];

let benefitHiddenOpenKey = '';   // ‘숨긴 항목 다시 보기’ 펼친 관극 기록 id
let benefitAddFormOpenKey = '';  // ‘＋ 수령 항목 추가’ 폼 펼친 관극 기록 id
/* 188차 — 좌석·상태 선택 미니 시트가 열린 체크칸: { recId, key, slotIdx, seat, status, note, active } */
let benefitPickState = null;

function benefitClaimEventText(ev) {
  return `${String((ev && ev.title) || '')} ${String((ev && ev.desc) || '')}`;
}

function isBenefitClaimEvent(ev) {
  if (!ev) return false;
  /* 183차 — 공용 DB 이벤트에 명시된 분류 필드(`claimable: true|false`)를 최우선 신뢰.
     값이 있는 이벤트는 아래 182차 키워드 규칙을 거치지 않는다(없을 때만 폴백). */
  if (typeof ev.claimable === 'boolean') return ev.claimable;
  if (!ev.title) return false;
  const text = benefitClaimEventText(ev);
  /* 183차 — '프리뷰 이벤트'가 '리뷰 이벤트' 검사에 걸려 쿠폰팩 증정 같은 혜택이 빠지던 문제 수정 */
  const alwaysText = text.replace(/프리뷰\s*이벤트/g, '');
  if (BENEFIT_CLAIM_ALWAYS_EXCLUDE.some((k) => alwaysText.includes(k))) return false;
  if (!BENEFIT_CLAIM_INCLUDE.some((k) => text.includes(k))) return false;
  const title = String(ev.title || '');
  if (BENEFIT_CLAIM_TITLE_DISCOUNT.test(title)
    && !BENEFIT_CLAIM_EXPLICIT.some((k) => title.includes(k))) return false;
  const excluded = BENEFIT_CLAIM_EXCLUDE.some((k) => text.includes(k))
    || /(^|[^A-Za-z])GV([^A-Za-z]|$)/.test(text);
  if (!excluded) return true;
  return BENEFIT_CLAIM_EXPLICIT.some((k) => text.includes(k));
}

function benefitEventKey(ev) {
  const id = String((ev && ev.id) || '').trim();
  if (id) return id;
  return `ttl:${String((ev && ev.title) || '').trim()}`;
}

/* 내 관람 매수 — 좌석 배열이 있으면 양도(out)·나눔으로 보낸 좌석을 빼고 센다. 없으면 최소 1 */
function benefitSeatCountOf(rec) {
  const items = seatItemsOf(rec);
  if (!items.length) return 1;
  let n = 0;
  for (const it of items) {
    if (!it) continue;
    if (!seatIsOwn(it)) continue;
    const seat = String(it.seat || '').trim();
    n += seat ? countSeatsInText(seat) : 1;
  }
  return Math.max(1, n);
}

/* 이벤트 제목·설명의 `1매당 N종/N개/N장`, `1인당 N매/N개`, `N종 증정` 같은 명시 숫자 → 배수 N */
function benefitMultiplierFromText(raw) {
  const text = String(raw || '').replace(/\s+/g, ' ');
  let mult = 0;
  const take = (n) => { const k = Math.round(Number(n) || 0); if (k >= 1 && k <= 20) mult = Math.max(mult, k); };
  for (const m of text.matchAll(/(?:1\s*매|1\s*인)\s*당/g)) {
    const rest = text.slice(m.index + m[0].length);
    const stop = rest.search(/[·\n]/);
    const win = rest.slice(0, stop >= 0 ? Math.min(stop, 36) : 36);
    const pick = win.match(/중\s*(?:랜덤\s*)?(\d{1,2})\s*(?:종|개|매|장|권|세트)/);
    const inSet = win.match(/\(\s*(\d{1,2})\s*(?:종|개|매|장)\s*\)/);
    const num = win.match(/(\d{1,2})\s*(?:종|개|장|매|권|세트)/);
    if (pick) take(pick[1]);
    else if (inSet) take(inSet[1]);
    else if (num) take(num[1]);
    else if (/랜덤/.test(win)) take(1);
  }
  for (const m of text.matchAll(/(\d{1,2})\s*종\s*(?:중\s*(?:랜덤\s*)?(\d{1,2})\s*종\s*)?(?:랜덤\s*)?(?:증정|지급|제공)/g)) {
    const full = m[0];
    if (full.includes('중') || full.includes('랜덤')) take(m[2] || 1);
    else take(m[1]);
  }
  return mult;
}

function benefitAutoTotalFor(ev, rec) {
  const base = benefitSeatCountOf(rec);
  const mult = benefitMultiplierFromText(benefitClaimEventText(ev));
  return Math.max(1, Math.min(20, base * (mult || 1)));
}

/* v3 · 1차 — 혜택 수령을 도장판처럼 ‘예매 좌석 1자리 = 슬롯 1개’ 모델로 바꿨다.
   슬롯 하나는
     { seat: '예매 좌석 표기', status: '' | 'pending' | 'got' | 'traded', note: '교환 메모',
       manual: true|false, extra?: true, label?: '추가 1', updatedAt }
   로 저장한다. manual=false 는 ‘기본값’ 슬롯이라 화면에서 관극 일시가 지났으면 자동으로 수령 ✓,
   아직이면 미수령 ○ 로 보여 준다. 사용자가 수령/미수령/교환을 고르면 manual=true 로 저장되어
   자동 규칙이 다시 덮어쓰지 않는다.
   슬롯 수는 저장된 total 이 아니라 지금 예매한 내 좌석 수에 맞춘다(좌석 추가·삭제·변경은 좌석
   이름으로 추적해 체크·교환·미수령을 최대한 보존). 예전 저장값
     · 157차 `{ got, total }` → 앞의 got 석을 ‘수령(수동)’으로 옮긴다
     · 188차 `slots: [{ seat, status, note, updatedAt }]` → updatedAt 이 있거나 수령·교환인 칸을 ‘수동’으로 읽는다
   둘 다 에러 없이 읽고, total 이 좌석 수와 어긋나게 저장돼 있던 자료(예: total 1, 실제 2자리)도
   현재 좌석 수만큼 슬롯을 다시 만든다. */
function normalizeBenefitSlot(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const rawStatus = s.status === 'got' || s.status === 'traded' || s.status === 'pending' ? s.status : '';
  const hasManual = typeof s.manual === 'boolean';
  const manual = hasManual
    ? s.manual
    : (rawStatus === 'got' || rawStatus === 'traded' || (rawStatus === 'pending' && !!String(s.updatedAt || '')));
  const status = manual ? (rawStatus || 'pending') : '';
  return {
    seat: String(s.seat || '').trim().slice(0, 80),
    extra: !!s.extra,
    label: String(s.label || '').trim().slice(0, 20),
    status,
    manual,
    note: status === 'traded' ? String(s.note || '').trim().slice(0, 80) : '',
    updatedAt: String(s.updatedAt || ''),
  };
}

/* 저장용 슬롯 — 화면 전용 필드(resolved 등)를 떼고 정규화만 한다 */
function benefitStoredSlot(s) {
  return normalizeBenefitSlot(s);
}

/* 이 기록에서 내가 앉는 좌석을 한 자리씩 — 슬롯 1개가 좌석 1자리에 1:1로 붙는다.
   좌석 표기가 없으면 자리 수만큼 빈 라벨 슬롯을 만든다(최소 1개). */
function benefitSeatSlotsOf(rec) {
  const out = [];
  for (const it of ownSeatItemsOf(rec)) {
    const raw = String((it && it.seat) || '').trim();
    if (!raw) { if (it) out.push(''); continue; }
    const parsed = parseSeatText(raw);
    if (parsed.length) for (const p of parsed) out.push(String(p.raw || raw).trim());
    else for (const chunk of raw.split(/[·,、/]/).map((s) => s.trim()).filter(Boolean)) out.push(chunk);
  }
  const n = Math.max(1, benefitSeatCountOf(rec));
  if (!out.length) return Array.from({ length: n }, () => '');
  while (out.length < n) out.push('');
  return out;
}

/* 관극 일시가 지났는가 — 날짜+시작 시간 기준. 시간이 없으면 그날이 끝난 뒤(23:59:59)에 지난 것으로 본다 */
function benefitShowTimeReached(rec) {
  if (!rec || !rec.date) return false;
  const m = String(rec.time || '').trim().match(/^(\d{1,2}):(\d{2})/);
  const stamp = m ? `${rec.date}T${pad2(Number(m[1]))}:${m[2]}:00` : `${rec.date}T23:59:59`;
  const dt = new Date(stamp);
  if (Number.isNaN(dt.getTime())) return false;
  return Date.now() >= dt.getTime();
}

function benefitSlotResolvedStatus(slot, past) {
  if (slot && slot.manual) return slot.status || 'pending';
  return past ? 'got' : 'pending';
}

/* 저장된 슬롯을 지금 예매 좌석에 맞춘다.
   ① 좌석 이름이 같은 저장 슬롯 → 그 자리
   ② 같은 순번이면서 이름이 비었거나 바뀐 슬롯 → 그 자리
   ③ 못 붙인 수동 기록(좌석이 사라진 경우 등) → 뒤에 남겨 보존
   ④ 나머지 자리 → 기본(자동) 슬롯 */
function benefitSyncSlots(rawSlots, seats, opts = {}) {
  const list = (Array.isArray(rawSlots) ? rawSlots : []).map((s) => normalizeBenefitSlot(s));
  const out = seats.map(() => null);
  const used = new Set();
  const keys = seats.map((s) => db.normSeatKey(s));
  list.forEach((s, i) => {
    const k = db.normSeatKey(s.seat);
    if (!k) return;
    const at = keys.findIndex((sk, j) => sk === k && out[j] === null);
    if (at >= 0) { used.add(i); out[at] = { ...s, seat: seats[at] }; }
  });
  seats.forEach((seat, j) => {
    if (out[j] !== null) return;
    const s = list[j];
    if (!s || used.has(j)) return;
    const k = db.normSeatKey(s.seat);
    if (!k || !keys.includes(k)) { used.add(j); out[j] = { ...s, seat }; }
  });
  const legacyGot = Math.max(0, Math.round(Number(opts.legacyGot) || 0));
  if (!list.length && legacyGot > 0) {
    for (let j = 0; j < Math.min(legacyGot, out.length); j += 1) {
      if (out[j] === null) out[j] = normalizeBenefitSlot({ seat: seats[j], status: 'got', manual: true });
    }
  }
  seats.forEach((seat, j) => {
    if (out[j] === null) out[j] = normalizeBenefitSlot({ seat });
  });
  if (opts.allowExtra !== false) {
    list.forEach((s, i) => { if (!used.has(i) && (s.manual || s.extra)) out.push(s); });
  }
  return out.map((s) => normalizeBenefitSlot(s));
}

function normalizeBenefitClaims(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const events = {};
  if (src.events && typeof src.events === 'object' && !Array.isArray(src.events)) {
    for (const [k, v] of Object.entries(src.events)) {
      const key = String(k || '').trim();
      if (!key || !v || typeof v !== 'object') continue;
      const slots = Array.isArray(v.slots) ? v.slots.map((s) => normalizeBenefitSlot(s)) : [];
      events[key] = {
        slots,
        legacyGot: slots.length ? 0 : Math.max(0, Math.round(Number(v.got) || 0)),
        updatedAt: String(v.updatedAt || ''),
      };
    }
  }
  const hidden = [];
  for (const k of Array.isArray(src.hidden) ? src.hidden : []) {
    const key = String(k || '').trim();
    if (key && !hidden.includes(key)) hidden.push(key);
  }
  const custom = [];
  for (const it of Array.isArray(src.custom) ? src.custom : []) {
    if (!it || typeof it !== 'object') continue;
    const label = String(it.label || '').trim();
    if (!label) continue;
    const slots = Array.isArray(it.slots) ? it.slots.map((s) => normalizeBenefitSlot(s)) : [];
    custom.push({
      id: String(it.id || '').trim() || `bc-${custom.length + 1}`,
      label: label.slice(0, 60),
      slots,
      legacyGot: slots.length ? 0 : Math.max(0, Math.round(Number(it.got) || 0)),
      layoutEdited: !!it.layoutEdited,
      updatedAt: String(it.updatedAt || ''),
    });
  }
  return { events, hidden, custom };
}

function benefitClaimsOf(rec) {
  return normalizeBenefitClaims(rec && rec.benefitClaims);
}

/* 일정 수정으로 좌석이 바뀐 기록을 저장할 때 혜택 슬롯도 새 좌석에 맞춰 둔다 */
function remapBenefitClaimsForSeats(existing, nextRec) {
  if (!existing || !existing.benefitClaims || !nextRec) return undefined;
  const claims = normalizeBenefitClaims(existing.benefitClaims);
  const seats = benefitSeatSlotsOf(nextRec);
  const out = { events: {}, hidden: claims.hidden.slice(), custom: [] };
  for (const [k, e] of Object.entries(claims.events)) {
    out.events[k] = { slots: benefitSyncSlots(e.slots, seats, { legacyGot: e.legacyGot }), updatedAt: e.updatedAt };
  }
  for (const c of claims.custom) {
    out.custom.push({
      ...c,
      slots: c.layoutEdited ? c.slots : benefitSyncSlots(c.slots, seats, { legacyGot: c.legacyGot }),
    });
  }
  return out;
}

/* 이 관극 기록(rec)에 닿은 도장판 혜택 구간 — 그 기록이 채운 도장 칸 번호 안에
   임계 회차(at)가 들어가는 도장판 혜택만. got/total 은 도장판의 usedCount 가 원본. */
function benefitMilestoneItemsFor(rec) {
  const out = [];
  if (!rec) return out;
  const boards = stampBoardsForShow(recordShowId(rec), rec.showTitle || '');
  if (!boards.length) return out;
  const plan = computeStampPlan();
  for (const b of boards) {
    const slots = plan.slotsByBoard.get(b.id) || [];
    const mine = slots.filter((s) => s.rec && s.rec.id === rec.id).map((s) => Number(s.n)).filter((n) => n > 0);
    if (!mine.length) continue;
    const lo = Math.min(...mine);
    const hi = Math.max(...mine);
    const views = benefitMsViews(b);
    for (const ms of (Array.isArray(b.milestones) ? b.milestones : []).slice().sort((a, b2) => Number(a.at) - Number(b2.at))) {
      const view = views[benefitMsIndex(b, ms)];
      if (!view) continue;
      const at = view.at;
      if (!(at >= lo && at <= hi)) continue;
      const atSlot = slots.find((s) => Number(s.n) === at && s.rec);
      const earnedRec = (atSlot && atSlot.rec) || rec;
      out.push({
        kind: 'milestone',
        key: `ms:${b.id}:${at}:${view.key}`,
        boardId: b.id,
        viewKey: view.key,
        boardTitle: b.title || b.showTitle || '',
        boardShowId: b.showId || '',
        boardShowTitle: b.showTitle || '',
        at,
        label: view.label,
        /* v3 · 2차 — 보유(got) · 사용(used) · 교환(traded) 모두 수령한 것으로 본다 */
        got: view.total - view.pending,
        total: view.total,
        items: view.items.map((x) => ({
          idx: x.idx,
          item: x.item,
          expiresAt: x.expiresAt,
          daysLeft: x.daysLeft,
          urgent: x.urgent,
          usedRecord: x.usedRecord || null,
          usedRecordSummary: x.usedRecordSummary || '',
        })),
        defaultExpiresAt: view.defaultExpiresAt || '',
        earnedDate: (earnedRec && earnedRec.date) || '',
        earnedRecId: (earnedRec && earnedRec.id) || '',
        hidden: false,
        link: '',
      });
    }
  }
  return out;
}

/* 이 카드에 보이는 수령 항목(자동 이벤트 + 도장판 + 직접 추가, 숨김 제외).
   이벤트·직접 추가 항목은 지금 예매 좌석 수만큼 슬롯을 맞추고, 슬롯마다 화면용
   `resolved`(관극 일시 경과 시 자동 수령 ✓)를 계산해 둔다. */
function benefitClaimItemsFor(rec) {
  const claims = benefitClaimsOf(rec);
  const hiddenSet = new Set(claims.hidden);
  const seats = benefitSeatSlotsOf(rec);
  const past = benefitShowTimeReached(rec);
  const finishSlots = (synced) => {
    const slots = synced.map((s) => ({ ...normalizeBenefitSlot(s), resolved: benefitSlotResolvedStatus(s, past) }));
    const got = slots.filter((s) => s.resolved !== 'pending').length;
    return { slots, got, total: slots.length };
  };
  const items = [];
  const events = eventsForRecordOnDate(rec, showFor(rec)).filter(isBenefitClaimEvent);
  for (const ev of events) {
    const key = benefitEventKey(ev);
    if (hiddenSet.has(key)) continue;
    const saved = claims.events[key];
    const fin = finishSlots(benefitSyncSlots(saved ? saved.slots : [], seats, { legacyGot: saved ? saved.legacyGot : 0 }));
    items.push({
      kind: 'event',
      key,
      label: String(ev.title || '').trim(),
      link: eventLinkOf(ev),
      got: fin.got,
      total: fin.total,
      slots: fin.slots,
      past,
      updatedAt: saved ? saved.updatedAt : '',
      hidden: false,
      ev,
    });
  }
  for (const m of benefitMilestoneItemsFor(rec)) items.push(m);
  for (const c of claims.custom) {
    const synced = c.layoutEdited
      ? c.slots.map((s) => normalizeBenefitSlot(s))
      : benefitSyncSlots(c.slots, seats, { legacyGot: c.legacyGot });
    const fin = finishSlots(synced);
    items.push({
      kind: 'custom', key: c.id, id: c.id, label: c.label, link: '',
      got: fin.got, total: fin.total, slots: fin.slots, past,
      layoutEdited: c.layoutEdited, updatedAt: c.updatedAt, hidden: false,
    });
  }
  return items;
}

/* 숨긴 자동 이벤트 항목(복원 목록용) */
function benefitHiddenEventsFor(rec) {
  const claims = benefitClaimsOf(rec);
  if (!claims.hidden.length) return [];
  const events = eventsForRecordOnDate(rec, showFor(rec)).filter(isBenefitClaimEvent);
  const out = [];
  for (const ev of events) {
    const key = benefitEventKey(ev);
    if (claims.hidden.includes(key)) {
      out.push({ key, label: String(ev.title || '').trim(), link: eventLinkOf(ev) });
    }
  }
  return out;
}

/* 완료 배지용 — 슬롯 단위 집계(2자리 × 2항목이면 4칸). 도장판 누적 연동 항목은 수령 수량 단위 */
function benefitSummaryFor(rec) {
  const items = benefitClaimItemsFor(rec);
  let total = 0;
  let done = 0;
  for (const it of items) {
    if (it.kind === 'milestone') {
      total += Math.max(0, Number(it.total) || 0);
      done += Math.max(0, Math.min(Number(it.got) || 0, Number(it.total) || 0));
    } else {
      total += it.slots ? it.slots.length : 0;
      done += Math.max(0, Number(it.got) || 0);
    }
  }
  return { total, done, pending: Math.max(0, total - done) };
}

/* 관람 완료로 보는 기록 — 달력의 ‘관람 완료’와 같은 기준(실예매/받은 티켓 + 공연 시각 지남) */
function isRecordWatched(rec) {
  if (!rec || !isShowTimeReached(rec)) return false;
  if (rec.status === 'booked') return hasOwnSeat(rec);
  if (rec.status === 'transfer') return rec.transferKind === 'in' || rec.transferKind === 'share';
  return false;
}

/* 관극 목록 카드의 `🎁 미수령` 배지에 쓸 미수령 개수(관람 완료 기록만) */
function recordBenefitPendingCount(rec) {
  if (!isRecordWatched(rec)) return 0;
  return benefitSummaryFor(rec).pending;
}

async function saveBenefitClaimsChange(recId, mutate) {
  const rec = state.records.find((r) => r.id === recId);
  if (!rec) return null;
  const claims = benefitClaimsOf(rec);
  const now = new Date().toISOString();
  mutate(claims, rec, now);
  const next = { ...rec, benefitClaims: normalizeBenefitClaims(claims), updatedAt: now };
  await db.put('records', next);
  const idx = state.records.findIndex((r) => r.id === next.id);
  if (idx >= 0) state.records[idx] = next; else state.records.push(next);
  renderAll();
  return next;
}

function benefitItemControlHTML(it) {
  const done = it.got >= it.total;
  const key = esc(it.key);
  if (it.total > 1) {
    return `<div class="ms-count bc-stepper" role="group" aria-label="${esc(it.label)} 수령 수량">
      <button type="button" class="ms-step" data-bc-dec="${key}" ${it.got <= 0 ? 'disabled' : ''} aria-label="${esc(it.label)} 수령 하나 줄이기">−</button>
      <span class="ms-got${done ? ' done' : ''}">${it.got}/${it.total}</span>
      <button type="button" class="ms-step" data-bc-inc="${key}" ${done ? 'disabled' : ''} aria-label="${esc(it.label)} 수령 하나 늘리기">＋</button>
    </div>`;
  }
  return `<button type="button" class="ms-toggle bc-toggle${done ? ' on' : ''}" data-bc-toggle="${key}" aria-pressed="${done ? 'true' : 'false'}">${done ? '수령 완료' : '미수령'}</button>`;
}

/* 188차 — 이 회차에 예매한 내 좌석 목록(양도로 보낸 좌석 제외). 좌석 표기가 없으면 빈 배열 */
function benefitSeatListOf(rec) {
  const out = [];
  for (const it of ownSeatItemsOf(rec)) {
    const raw = String((it && it.seat) || '').trim();
    if (!raw) continue;
    const parsed = parseSeatText(raw);
    if (parsed.length) {
      for (const p of parsed) out.push(String(p.raw || raw).trim());
    } else {
      for (const chunk of raw.split(/[·,、/]/).map((s) => s.trim()).filter(Boolean)) out.push(chunk);
    }
  }
  return out.filter((s, i) => s && out.indexOf(s) === i);
}

/* 좌석 표기를 짧게 — `R석 1층 B열 12번` → `B12`, `R석 2열 12번` → `2열 12번` */
function seatShortLabel(text) {
  const raw = String(text || '').trim();
  if (!raw) return '';
  const parsed = parseSeatText(raw);
  if (parsed.length === 1) {
    const p = parsed[0];
    const num = p.num != null ? String(p.num) : '';
    const row = String(p.row || '').trim();
    if (row && num) {
      if (/^[A-Za-z]{1,2}\d*$/.test(row)) return `${row}${num}`;
      if (/^\d+$/.test(row)) return `${row}열 ${num}번`;
      return `${row} ${num}번`;
    }
    if (num) return `${num}번`;
  }
  return raw.length > 12 ? `${raw.slice(0, 11)}…` : raw;
}

/* 슬롯 아래에 보일 짧은 좌석 라벨 — 좌석 표기가 없으면 ‘추가 1’ 또는 번호 */
function benefitSlotLabel(slot, idx, total) {
  if (!slot) return '';
  if (slot.seat) return seatShortLabel(slot.seat);
  if (slot.extra) return slot.label || '여분';
  return total > 1 ? `${idx + 1}` : '';
}

/* 좌석 1자리 = 체크칸 1개 — 기본 ○ · 수령 ✓ · 교환 ⇄, 칸 아래에는 늘 짧은 좌석 라벨 */
function benefitSlotChecksHTML(it) {
  const slots = Array.isArray(it.slots) ? it.slots : [];
  const key = esc(it.key);
  const checks = slots.map((s, i) => {
    const st = s.resolved || benefitSlotResolvedStatus(s, !!it.past);
    const sym = st === 'got' ? '✓' : (st === 'traded' ? '⇄' : '○');
    const lab = benefitSlotLabel(s, i, slots.length);
    const stateText = st === 'got' ? '수령 완료' : (st === 'traded' ? `교환${s.note ? ` — ${s.note}` : ''}` : '미수령');
    return `<button type="button" class="bc-chk ${st}${s.manual ? ' manual' : ' auto'}" data-bc-slot="${i}" data-bc-key="${key}" aria-label="${esc(it.label)} ${esc(lab || `${i + 1}번`)} 슬롯 · ${esc(stateText)}" aria-pressed="${st !== 'pending' ? 'true' : 'false'}" title="${esc(stateText)}"><span class="bc-chk-sym" aria-hidden="true">${sym}</span>${lab ? `<span class="bc-chk-seat">${esc(lab)}</span>` : ''}</button>`;
  }).join('');
  return `<div class="bc-checks" role="group" aria-label="${esc(it.label)} 좌석별 수령 체크">${checks}</div>`;
}

/* ⇄ 교환 항목의 메모/배지 — 무엇과 교환했는지 한눈에 */
function benefitTradeNotesHTML(it) {
  const slots = Array.isArray(it.slots) ? it.slots : [];
  const notes = slots.map((s, i) => {
    if (!s || (s.resolved || benefitSlotResolvedStatus(s, !!it.past)) !== 'traded') return '';
    const short = benefitSlotLabel(s, i, slots.length);
    return `<span class="bc-trade-note">⇄ ${esc(s.note || '교환')}${short ? ` <em>· ${esc(short)}</em>` : ''}</span>`;
  }).filter(Boolean);
  return notes.length ? `<div class="bc-trade-notes">${notes.join('')}</div>` : '';
}

/* 좌석·상태 선택 미니 시트(관극 카드 안 인라인) — 수령 ✓ · 미수령 ○ · 교환 ⇄ */
function benefitPickHTML(it, rec) {
  const p = benefitPickState;
  if (!p || p.recId !== rec.id || p.key !== it.key) return '';
  const slots = Array.isArray(it.slots) ? it.slots : [];
  const seats = benefitSeatSlotsOf(rec);
  const cur = slots[p.slotIdx] || {};
  const lab = benefitSlotLabel(cur, p.slotIdx, slots.length);
  const seatRow = seats.length > 1
    ? `<div class="bc-pick-row"><span class="bc-pick-lab">좌석</span><div class="bc-pick-chips" role="group" aria-label="좌석 선택">
        ${seats.map((full, i) => {
          const on = !!full && db.normSeatKey(p.seat) === db.normSeatKey(full);
          return `<button type="button" class="bc-pick-chip seat${on ? ' is-on' : ''}" data-bcp-seat="${i}" aria-pressed="${on ? 'true' : 'false'}"${full ? '' : ' disabled'}>${esc(full ? seatShortLabel(full) : `${i + 1}번`)}</button>`;
        }).join('')}
      </div></div>`
    : '';
  const delBtn = it.kind === 'custom' && slots.length > 1
    ? '<button type="button" class="btn ghost sm bc-del-slot" data-bcp-del>이 슬롯 삭제</button>'
    : '';
  return `<div class="bc-pick" data-bcp>
    <div class="bc-pick-head">
      <span class="bc-pick-title">${esc(lab || `${p.slotIdx + 1}번`)} 슬롯 · 상태 선택</span>
      <button type="button" class="bc-pick-x" data-bcp-cancel aria-label="닫기">✕</button>
    </div>
    ${seatRow}
    <div class="bc-pick-row"><span class="bc-pick-lab">상태</span><div class="bc-pick-chips" role="group" aria-label="수령 상태">
      <button type="button" class="bc-pick-chip got${p.status === 'got' ? ' is-on' : ''}" data-bcp-status="got" aria-pressed="${p.status === 'got' ? 'true' : 'false'}">수령 ✓</button>
      <button type="button" class="bc-pick-chip pending${p.status === 'pending' ? ' is-on' : ''}" data-bcp-status="pending" aria-pressed="${p.status === 'pending' ? 'true' : 'false'}">미수령 ○</button>
      <button type="button" class="bc-pick-chip traded${p.status === 'traded' ? ' is-on' : ''}" data-bcp-status="traded" aria-pressed="${p.status === 'traded' ? 'true' : 'false'}">교환 ⇄</button>
    </div></div>
    <div class="bc-pick-note" data-bcp-note-wrap${p.status === 'traded' ? '' : ' hidden'}>
      <input type="text" class="bc-pick-input" data-bcp-note maxlength="80" value="${esc(p.note || '')}" placeholder="무엇과 교환했나요? (예: 12/27 D 도장과 교환)" aria-label="교환 메모">
    </div>
    <div class="bc-pick-actions">
      ${delBtn}
      <span class="bc-spacer"></span>
      <button type="button" class="btn ghost sm" data-bcp-cancel>취소</button>
      <button type="button" class="btn primary sm" data-bcp-save>저장</button>
    </div>
  </div>`;
}

function benefitRowHTML(it, rec) {
  const done = it.got >= it.total;
  const key = esc(it.key);
  const icon = it.kind === 'milestone' ? '🎟️' : (it.kind === 'custom' ? '📝' : '🎉');
  /* 164차 — 수량 기준을 한눈에 구분: 자동·직접은 `이 회차`(그날 이 회차 내 좌석 기준),
     도장판 연동은 `도장판 누적`(누적 회차 기준). */
  const chipText = it.kind === 'milestone' ? '도장판 누적 연동' : (it.kind === 'custom' ? '직접' : '자동');
  const atTag = it.kind === 'milestone' ? `<span class="bc-at">${it.at}회</span>` : '';
  const linkHTML = it.link
    ? `<a class="bc-link" href="${esc(it.link)}" target="_blank" rel="noopener noreferrer" title="공식 공지 원문 열기" aria-label="${esc(it.label)} 공식 공지 원문 열기">↗</a>`
    : '';
  /* 191차 — `이 회차 [N]` 수량 박스 제거: ○/✓/⇄ 체크 동그라미 자체가 좌석·지급 개수를 나타낸다.
     v3 · 2차 — 도장판 누적 연동 항목도 1매 슬롯 칩(#1/#2…)으로 바꾸고, 칩을 가운데 정렬한다.
     숨기기·✕·＋ 슬롯·총 N매 같은 보조 버튼은 제목줄로 올려 칩 정렬을 방해하지 않는다. */
  const sideBtn = it.kind === 'event'
    ? `<button type="button" class="bc-mini" data-bc-hide="${key}" title="이 항목 숨기기">숨기기</button>`
    : (it.kind === 'custom'
      ? `<button type="button" class="bc-mini bc-del" data-bc-del="${key}" title="이 항목 삭제" aria-label="${esc(it.label)} 삭제">✕</button>`
      : '');
  const isMs = it.kind === 'milestone';
  const slotItem = it.kind === 'event' || it.kind === 'custom';
  const addSlotBtn = it.kind === 'custom'
    ? `<button type="button" class="bc-mini" data-bc-slot-add="${key}" title="이 항목에 슬롯 하나 더 추가">＋ 슬롯</button>`
    : '';
  const msTotal = isMs && !benefitLabelHasCount(it.label, it.total)
    ? `<span class="bc-ms-total">총 ${it.total}매</span>` : '';
  return `<div class="bc-row${done ? ' got' : ''}${isMs ? ' is-ms' : ''}" data-bc-row="${key}">
    <div class="bc-row-top">
      <span class="bc-label"><span class="bc-ico" aria-hidden="true">${icon}</span>${atTag}<span class="bc-name">${esc(it.label)}</span></span>
      ${linkHTML}
      ${msTotal}
      <span class="bc-src ${it.kind}">${esc(chipText)}</span>
      ${addSlotBtn}
      ${sideBtn}
    </div>
    <div class="bc-row-bot">
      ${isMs ? benefitMsChecksHTML(it) : (slotItem ? benefitSlotChecksHTML(it) : benefitItemControlHTML(it))}
    </div>
    ${isMs ? benefitMsNotesHTML(it) : (slotItem ? benefitTradeNotesHTML(it) : '')}
    ${isMs ? benefitMsPickHTML(it, rec) : (slotItem ? benefitPickHTML(it, rec) : '')}
  </div>`;
}

function benefitHiddenListHTML(rec) {
  const hidden = benefitHiddenEventsFor(rec);
  if (!hidden.length) return '';
  const open = benefitHiddenOpenKey === rec.id;
  const rows = open
    ? `<div class="bc-hidden-list">${hidden.map((h) => `<div class="bc-hidden-row">
        <span class="bc-name">${esc(h.label)}</span>
        ${h.link ? `<a class="bc-link" href="${esc(h.link)}" target="_blank" rel="noopener noreferrer" title="공식 공지 원문 열기">↗</a>` : ''}
        <button type="button" class="bc-mini" data-bc-restore="${esc(h.key)}">복원</button>
      </div>`).join('')}</div>`
    : '';
  return `<div class="bc-hidden">
    <button type="button" class="bc-hidden-toggle" data-bc-hidden-toggle aria-expanded="${open ? 'true' : 'false'}">숨긴 항목 ${hidden.length}개 다시 보기 <span aria-hidden="true">${open ? '▴' : '▾'}</span></button>
    ${rows}
  </div>`;
}

function benefitAddFormHTML(rec) {
  if (benefitAddFormOpenKey !== rec.id) return '';
  return `<form class="bc-add-form" id="bcAddForm" novalidate>
    <input type="text" class="bc-add-name" id="bcAddName" maxlength="50" placeholder="수령 항목 이름 (예: 포토카드)" aria-label="수령 항목 이름">
    <button type="submit" class="btn soft sm" data-bc-add-save>추가</button>
    <button type="button" class="btn ghost sm" data-bc-add-cancel>취소</button>
  </form>`;
}

function benefitSectionHTML(rec) {
  const items = benefitClaimItemsFor(rec);
  const summary = benefitSummaryFor(rec);
  const addOpen = benefitAddFormOpenKey === rec.id;
  const progress = summary.total
    ? `<span class="bc-progress${summary.pending === 0 ? ' done' : ''}">${summary.done}/${summary.total} 완료</span>`
    : '';
  const list = items.length
    ? `<div class="bc-list">${items.map((it) => benefitRowHTML(it, rec)).join('')}</div>`
    : '<p class="field-hint bc-empty">이 회차에 자동 선별된 수령형 혜택이 없어요. 받은 게 있으면 직접 추가해 보세요.</p>';
  return `<div class="card-sec-head bc-sec-head">
      <span class="card-sec-title">🎁 당일 혜택 수령 ${progress}</span>
      <button type="button" class="btn ghost sm" data-bc-add-toggle>${addOpen ? '닫기' : '＋ 수령 항목 추가'}</button>
    </div>
    ${addOpen ? benefitAddFormHTML(rec) : ''}
    ${list}
    ${benefitHiddenListHTML(rec)}
    <p class="field-hint bc-note">관극 일시가 지나면 좌석마다 자동으로 수령 <b>✓</b>로 바뀌어요. 슬롯을 눌러 <b>수령 ✓</b> · <b>미수령 ○</b> · <b>교환 ⇄</b>로 바꿀 수 있고, 도장판 혜택은 1매마다 <b>○ 미수령 · ● 보유 · ✓ 사용 · ⇄ 교환</b>을 장부에 기록해요.</p>`;
}

/* ── v3 · 2차 — 도장판 누적 연동 항목을 1매 슬롯 칩(#1/#2…)으로 보여 준다 ──
   상태: ○ 미수령 · ● 보유 · ✓ 사용 · ⇄ 교환. 칩을 누르면 인라인 편집기(bc-pick)에서
   4상태·사용한 예매 선택·사용일·유효기간·메모를 저장한다(도장판 탭과 같은 board.benefitUses). */
let benefitMsPickState = null;

function benefitMsChecksHTML(it) {
  const items = Array.isArray(it.items) ? it.items : [];
  const key = esc(it.key);
  const checks = items.map((x, i) => {
    const st = x.item.status;
    const cls = st === 'got' ? 'held' : st;
    const sym = st === 'got' ? '●' : (st === 'used' ? '✓' : (st === 'traded' ? '⇄' : '○'));
    const stateText = st === 'got' ? '보유' : (st === 'used' ? '사용' : (st === 'traded' ? '교환' : '미수령'));
    const labTxt = `#${i + 1} ${stateText}`;
    const extra = st === 'used' && x.usedRecordSummary
      ? ` · ${x.usedRecordSummary}`
      : (st === 'traded' && x.item.note ? ` · ${x.item.note}` : '');
    const aria = `${it.at}회 ${it.label} ${i + 1}번째 매수 · ${stateText}${extra}`;
    return `<button type="button" class="bc-chk ${cls}${x.item.status !== 'pending' ? ' manual' : ' auto'}" data-bm-slot="${i}" data-bc-key="${key}" aria-pressed="${st !== 'pending' ? 'true' : 'false'}" aria-label="${esc(aria)}" title="${esc(aria)}"><span class="bc-chk-sym" aria-hidden="true">${sym}</span><span class="bc-chk-seat">${esc(labTxt)}</span></button>`;
  }).join('');
  return `<div class="bc-checks bc-ms-checks" role="group" aria-label="${it.at}회 ${esc(it.label)} 매수별 수령 상태">${checks}</div>`;
}

/* 사용·교환한 매수의 메모/연결 예매/유효기간을 한 줄씩 */
function benefitMsNotesHTML(it) {
  const items = Array.isArray(it.items) ? it.items : [];
  const notes = [];
  items.forEach((x, i) => {
    const st = x.item.status;
    if (st !== 'used' && st !== 'traded') return;
    const expTxt = x.expiresAt ? ` (유효 ~${fmtMonthDay(x.expiresAt)})` : '';
    if (st === 'traded') {
      notes.push(`<span class="bc-ms-note traded"><b>⇄ #${i + 1} 교환</b> · ${esc(x.item.note || '교환')}${esc(expTxt)}</span>`);
    } else {
      const bookTxt = x.usedRecordSummary || (x.item.usedDate ? fmtMonthDay(x.item.usedDate) : '사용');
      const memo = x.item.note ? ` · ${x.item.note}` : '';
      notes.push(`<span class="bc-ms-note used"><b>✓ #${i + 1} 사용</b> · ${esc(bookTxt)}${esc(memo)}${esc(expTxt)}</span>`);
    }
  });
  return notes.length ? `<div class="bc-ms-notes">${notes.join('')}</div>` : '';
}

function benefitMsPickHTML(it, rec) {
  const p = benefitMsPickState;
  if (!p || p.recId !== rec.id || p.key !== it.key) return '';
  const board = state.stamps.find((b) => b.id === p.boardId) || {
    showId: it.boardShowId || '', showTitle: it.boardShowTitle || '',
  };
  const ctx = {
    board,
    earnedInfo: { date: it.earnedDate || rec.date || '', recId: it.earnedRecId || rec.id },
    defaultExpiresAt: it.defaultExpiresAt || '',
  };
  return `<div class="bc-pick bc-ms-pick" data-bmp>
    <div class="bc-pick-head">
      <span class="bc-pick-title">${esc(it.label)} #${p.idx + 1} · 상태 선택</span>
      <button type="button" class="bc-pick-x" data-bmp-cancel aria-label="닫기">✕</button>
    </div>
    ${benefitUseEditorHTML(p, ctx, 'bmp')}
    <div class="bc-pick-actions">
      <span class="bc-spacer"></span>
      <button type="button" class="btn ghost sm" data-bmp-cancel>취소</button>
      <button type="button" class="btn primary sm" data-bmp-save>저장</button>
    </div>
  </div>`;
}

/* ── 공식 좌석배치도 (예매처·등급별 이미지) ────────────────────────
   39차 — 공식 X·예매처 공지에 올라온 좌석배치도 이미지를 카탈로그
   (`seatMapImages`)에서 그대로 보여 준다. 탭으로 예매처/등급별 배치도를 고르고,
   이미지를 누르면 크게 보기(lightbox)로 열린다. 없는 작품은 섹션을 그리지 않는다. */
function spSeatMapHTML(show) {
  const maps = Array.isArray(show.seatMapImages) ? show.seatMapImages.filter((m) => m && m.src) : [];
  if (!maps.length) return '';
  const cur = maps.find((m) => m.id === state.showPage.seatMapId) || maps[0];
  const tabs = maps.map((m) => {
    const on = m.id === cur.id;
    const sub = [m.vendor, m.grades].filter(Boolean).join(' · ');
    return `<button type="button" class="sm-tab${on ? ' is-on' : ''}" data-seatmap="${esc(m.id)}" aria-pressed="${on ? 'true' : 'false'}">
        <b>${esc(m.label)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}
      </button>`;
  }).join('');
  const caption = [
    cur.sourceLabel ? esc(cur.sourceLabel) : '',
    cur.note ? esc(cur.note) : '',
  ].filter(Boolean).join(' · ');
  return `
  <section class="sp-seatmaps" id="spSeatMaps" aria-label="공식 좌석배치도">
    <div class="sm-head">
      <h4 class="sm-title">🪑 공식 좌석배치도</h4>
      <span class="sm-hint">예매처·등급별 공식 배치도예요. 눌러서 크게 볼 수 있어요.</span>
    </div>
    ${maps.length > 1 ? `<div class="sm-tabs" role="tablist">${tabs}</div>` : ''}
    <figure class="sm-fig">
      <button type="button" class="sm-open" data-seatmap-open="${esc(cur.src)}" data-seatmap-label="${esc(show.title + ' ' + cur.label)}" title="크게 보기">
        <img src="${esc(cur.src)}" alt="${esc(`${show.title} ${cur.label}`)}" loading="lazy" decoding="async">
        <span class="sm-zoom" aria-hidden="true">⤢ 크게 보기</span>
      </button>
      <figcaption class="sm-cap">
        ${maps.length === 1 ? `<b>${esc(cur.label)}</b> ` : ''}${caption}
        ${cur.sourceUrl ? ` · <a href="${esc(cur.sourceUrl)}" target="_blank" rel="noopener noreferrer">공식 원문 ↗</a>` : ''}
      </figcaption>
    </figure>
  </section>`;
}

function spEventsHTML(show) {
  const { y, m } = state.showPage.month;
  const pickDate = state.showPage.pickDate;
  const events = Array.isArray(show.events) ? show.events : [];
  const colorOf = eventColorOf(events);
  const byDate = new Map();
  for (const ev of events) {
    for (const date of Array.isArray(ev.dates) ? ev.dates : []) {
      if (!byDate.has(date)) byDate.set(date, []);
      byDate.get(date).push(ev);
    }
  }
  const mine = new Map();
  for (const rec of myRecordsFor(show)) {
    if (!isMyRecord(rec) || !rec.date) continue;
    const done = (rec.status === 'booked' || rec.status === 'transfer') && isShowTimeReached(rec);
    if (mine.get(rec.date) === 'done') continue;
    mine.set(rec.date, done ? 'done' : 'upcoming');
  }

  /* 회차도 같은 달력에 올린다 — 날짜 칸 안에 그날 회차 시간과 출연진을 적는다.
     배우·페어 필터가 걸려 있으면 그 배우(또는 페어)가 나오는 회차만 남긴다. */
  const allPerfs = Array.isArray(show.performances) ? show.performances : [];
  const castSel = state.showPage.cast;
  const fitsFilter = (p) => !castSel.length || castSel.every((n) => (Array.isArray(p.cast) ? p.cast : []).includes(n));
  const perfByDate = new Map();
  for (const p of allPerfs) {
    if (!p || !p.date || !fitsFilter(p)) continue;
    if (!perfByDate.has(p.date)) perfByDate.set(p.date, []);
    perfByDate.get(p.date).push(p);
  }
  for (const list of perfByDate.values()) {
    list.sort((a, b) => normTime(a.time).localeCompare(normTime(b.time)) || String(a.time).localeCompare(String(b.time)));
  }
  const perfCount = Array.from(perfByDate.values()).reduce((s, l) => s + l.length, 0);

  const first = new Date(y, m, 1);
  const start = new Date(y, m, 1 - first.getDay());
  const today = todayISO();
  const gridDates = [];
  for (let i = 0; i < 42; i += 1) gridDates.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  const indexOfISO = (iso) => {
    const d = parseISO(iso);
    if (!d) return -1;
    return Math.round((d - start) / 86400000);
  };

  /* ── 주(week)마다 띠를 줄(lane)로 나눠 겹치지 않게 놓는다 ─────────── */
  const weekLanes = [[], [], [], [], [], []];
  for (const bar of spEventBars(events)) {
    let i0 = indexOfISO(bar.start);
    let i1 = indexOfISO(bar.end);
    if (i0 < 0 && i1 < 0) continue;
    if (i1 < 0) i1 = i0;
    if (i0 < 0) i0 = i1;
    if (i0 > 41 || i1 > 41) i1 = Math.min(i1, 41);
    if (i0 > 41) continue;
    for (let w = 0; w < 6; w += 1) {
      const weekStart = w * 7;
      const weekEnd = weekStart + 6;
      if (i1 < weekStart || i0 > weekEnd) continue;
      const c0 = Math.max(i0, weekStart) - weekStart;
      const c1 = Math.min(i1, weekEnd) - weekStart;
      const lanes = weekLanes[w];
      let lane = 0;
      while (lanes[lane] && lanes[lane].some((seg) => !(c1 < seg.c0 || c0 > seg.c1))) lane += 1;
      if (!lanes[lane]) lanes[lane] = [];
      lanes[lane].push({ bar, c0, c1 });
    }
  }

  const weeksHtml = [];
  for (let w = 0; w < 6; w += 1) {
    const lanes = weekLanes[w];
    const laneCount = lanes.length;
    const cells = gridDates.slice(w * 7, w * 7 + 7).map((d, ci) => {
      const iso = isoOf(d);
      const evs = byDate.get(iso) || [];
      const my = mine.get(iso);
      const cls = ['ecell'];
      if (d.getMonth() !== m) cls.push('out');
      if (iso === today) cls.push('today');
      if (evs.length) cls.push('has-ev');
      if (my) cls.push('has-mine', my);
      if (iso === pickDate) cls.push('picked');
      const dayPerfs = perfByDate.get(iso) || [];
      if (dayPerfs.length) cls.push('has-perf');
      if (castSel.length && dayPerfs.length) cls.push('is-match');
      const label = `${d.getMonth() + 1}월 ${d.getDate()}일${evs.length ? `, 이벤트 ${evs.length}건` : ''}${dayPerfs.length ? `, 회차 ${dayPerfs.length}개 ${dayPerfs.map((p) => `${normTime(p.time) || p.time} ${(p.cast || []).join(' ')}`).join(' / ')}` : ''}${my ? ', 내 관극 회차' : ''}`;
      const perfHtml = dayPerfs.length ? `<span class="ec-perfs">${dayPerfs.map((p) => {
        const mineRec = recordForPerformance(show, p);
        /* 41차 — 이 회차에만 걸리는 이벤트는 띠 색 그대로 작은 색 점으로 찍는다 */
        const dots = evs.filter((ev) => eventAppliesToPerf(ev, p) && eventSessionOf(ev))
          .map((ev) => `<i class="ep-dot" style="--bar-c:${colorOf(ev.id)}" title="${esc(ev.title)}"></i>`).join('');
        /* 164차 — 달력 칸 출연진을 전 작품 공통으로 통일: 2인 캐스트는 한 줄에 한 명씩 2줄,
           1인은 1줄, 3인 이상은 기존처럼 공백으로 이어 자연 줄바꿈·말줄임. */
        const castNames = (Array.isArray(p.cast) ? p.cast : []).map((n) => String(n == null ? '' : n).trim()).filter(Boolean);
        const castHtml = castNames.length === 2
          ? `<i class="ep-cast is-two">${castNames.map((n) => `<span class="ep-actor">${esc(n)}</span>`).join('')}</i>`
          : `<i class="ep-cast">${esc(castNames.join(' ') || '출연진 미공개')}</i>`;
        return `<span class="ep${mineRec ? ' is-mine' : ''}"><b>${esc(normTime(p.time) || String(p.time || ''))}</b>${dots ? `<span class="ep-dots">${dots}</span>` : ''}${castHtml}</span>`;
      }).join('')}</span>` : '';
      return `<button type="button" class="${cls.join(' ')}" style="grid-column:${ci + 1}" data-date="${iso}" aria-label="${esc(label)}">
      <span class="enum">${d.getDate()}</span>
      ${my ? '<span class="estar" aria-hidden="true">★</span>' : ''}
      ${perfHtml}
    </button>`;
    }).join('');
    const barsHtml = laneCount
      ? lanes.map((segments, lane) => segments.map(({ bar, c0, c1 }) => {
        const ev = bar.ev;
        const spanText = bar.start === bar.end
          ? fmtDateDot(bar.start)
          : `${fmtDateDot(bar.start)} ~ ${fmtDateDot(bar.end)}`;
        const cls = ['ebar'];
        if (ev.source === 'user') cls.push('is-user');
        if (c1 - c0 >= 1) cls.push('is-span');
        const badge = eventSessionBadge(ev);
        return `<button type="button" class="${cls.join(' ')}" style="grid-column:${c0 + 1} / ${c1 + 2}; grid-row:${lane + 2}; --bar-c:${colorOf(ev.id)}"
          data-ebar="${esc(ev.id)}" data-ebar-date="${esc(bar.start)}" title="${esc(`${spanText} · ${badge ? `${badge} ` : ''}${ev.title}`)}" aria-label="${esc(`${spanText} ${badge ? `${badge} ` : ''}${ev.title}`)}">
          ${badge ? `<span class="ebar-s">${esc(badge)}</span>` : ''}<span class="ebar-t">${esc(ev.title)}</span>
        </button>`;
      }).join('')).join('')
      : '';
    weeksHtml.push(`<div class="eweek" style="grid-template-rows:auto${laneCount ? ` repeat(${laneCount}, 16px)` : ''}">
      ${cells}${barsHtml}
    </div>`);
  }

  const castText = state.showPage.cast.length
    ? ` · ${state.showPage.cast.join(' · ')} 회차만`
    : '';
  return `
  <section class="sp-sec" id="spEvents">
    <div class="sp-sec-head">
      <h4>🎉 이벤트 · 회차 달력 <span class="sp-count">이벤트 ${events.length} · 회차 ${perfCount}</span></h4>
    </div>
    <!-- 45차 — 공지 자동 찾기·회차 등록·중복 정리를 달력 이동 버튼과 같은 줄로 -->
    <div class="sp-monthrow">
      <div class="sp-monthnav">
        <button type="button" class="icon-btn sm" data-mnav="-1" aria-label="이전 달">‹</button>
        <button type="button" class="sp-month-label" data-act="thismonth" title="이번 달로">${y}년 ${m + 1}월</button>
        <button type="button" class="icon-btn sm" data-mnav="1" aria-label="다음 달">›</button>
      </div>
      ${/* 63차 — 공용 이벤트·회차를 채우고 고치는 버튼은 전부 관리자 모드 전용이다.
           `＋ 이벤트 직접 등록`(61차) · `✨ 공지 자동 찾기` · `＋ 회차 등록` 를
           모두 `adminMode` 로 감싸고, 사용자 모드에서는 버튼 줄 자체를 그리지 않는다
           (DOM 에도 없다). 핸들러 case 'addevent' · 'autonotice' · 'addperf' 는
           지우지 않고 그대로 살아 있다.
           64차 — `🧹 중복 정리 (N)`(`data-act="dedupe"`) 버튼은 이 줄에서 아예 뺐다.
           중복 정리는 `🔄 최신 정보 동기화` 때 자동으로 돌고, 핸들러 `case 'dedupe'` 와
           `dedupeStoredShowEvents()`·`cleanShowEvents()` 는 그대로 남겨 둔다. */ ''}
      ${adminMode ? `<div class="sp-ev-actions sp-nav-actions">
      ${EVENT_MANUAL_UI ? `<button type="button" class="btn soft sm" data-act="addevent">＋ 이벤트 직접 등록</button>` : ''}
      <button type="button" class="btn primary sm" data-act="autonotice">✨ 공지 자동 찾기</button>
      <button type="button" class="btn ghost sm" data-act="addperf">＋ 회차 등록</button>
      </div>` : ''}
    </div>
    ${missingBannerHTML(show)}
    <div class="ecal-dow" aria-hidden="true"><span class="sun">일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span class="sat">토</span></div>
    <div class="ecal" role="grid" aria-label="${esc(show.title)} 이벤트·회차 달력">${weeksHtml.join('')}</div>
    ${/* 127차 — 달력 아래 범례에서 `공식 이벤트`·`직접 등록` 표시를 뺐다(혜영 님 요청). */ ''}
    <p class="ecal-legend"><span class="lg-star gold">★ 관람 완료</span><span class="lg-star sky">★ 관람 예정</span><span class="lg-mine">빨간 테두리 = 내 회차</span><span>띠를 누르면 원문 · 날짜를 누르면 회차 상세</span></p>
    <p class="sp-hint">날짜 칸에 그날 회차 시간과 출연진이 적혀 있어요.${castText ? `<b>${esc(castText)}</b> 보는 중이에요.` : ''} 날짜를 누르면 전체 출연진과 <b>관람 예정 등록</b> 버튼이 열려요.</p>
    ${/* 19차 수정 — 등록된 이벤트 목록은 화면에서 뺐다(이벤트는 자동 수집·공지로 채우는 쪽이 안전).
         spEventListHTML() 함수와 data-event-edit 수정 핸들러는 지우지 않고 남겨 두었다.
         다시 보이려면 다음 줄 주석을 풀면 된다. spEventListHTML(show, events) */ ''}
    ${!events.length && !perfCount ? `<p class="sp-empty">이 작품에는 아직 이벤트도 회차도 없어요.${adminMode ? ' 위의 버튼으로 채워 주세요.' : ''}</p>` : ''}
  </section>`;
}

/* ── 등록된 이벤트 목록 (17차) ──────────
   달력 띠를 누르면 원문으로 가 버려 수정할 길이 없고, 다른 달에 걸친 이벤트는
   찾기도 어려웠다. 달력 아래에 목록을 깔고 항목마다 `✏️ 수정` 버튼을 둬서
   수정·삭제로 바로 들어가게 한다. */
function spEventListHTML(show, events) {
  const list = (Array.isArray(events) ? events : []).filter((ev) => ev && ev.title);
  if (!list.length) return '';
  const colorOf = eventColorOf(list);
  const whenOf = (ev) => {
    const dates = (Array.isArray(ev.dates) ? ev.dates : []).map(String).filter(Boolean).sort();
    const from = ev.dateStart || dates[0] || '';
    const to = ev.dateEnd || dates[dates.length - 1] || from;
    if (!from) return '날짜 미정';
    const span = to && to !== from ? `${fmtDateDot(from)} ~ ${fmtDateDot(to)}` : fmtDateDot(from);
    return span;
  };
  const sorted = list.slice().sort((a, b) => {
    const da = String(a.dateStart || (a.dates || [])[0] || '');
    const db = String(b.dateStart || (b.dates || [])[0] || '');
    return da.localeCompare(db) || String(a.title).localeCompare(String(b.title), 'ko');
  });
  return `
    <div class="sp-ev-list" id="spEventList">
      <div class="sp-ev-list-head">
        <b>📋 등록된 이벤트 (${list.length})</b>
        <span>✏️ 를 누르면 고치거나 지울 수 있어요</span>
      </div>
      <ul class="sp-ev-items">
        ${sorted.map((ev) => {
          const meta = [];
          meta.push(whenOf(ev));
          if (ev.timeText) meta.push(ev.timeText);
          if (ev.place) meta.push(ev.place);
          return `<li class="sp-ev-item">
            <i class="sp-ev-dot" style="--bar-c:${colorOf(ev.id)}" aria-hidden="true"></i>
            <div class="sp-ev-main">
              <div class="sp-ev-top">
                <b class="sp-ev-title">${esc(ev.title)}</b>
                ${/* 127차 — 이벤트 카드의 `직접 등록` 칩도 뺐다. */ ''}
                ${ev.edited ? '<span class="sp-ev-tag">고침</span>' : ''}
              </div>
              <p class="sp-ev-meta">${esc(meta.filter(Boolean).join(' · '))}</p>
            </div>
            <div class="sp-ev-ops">
              ${ev.url ? `<a class="sp-ev-link" href="${esc(ev.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(ev.title)} 원문 열기">원문 ↗</a>` : ''}
              <button type="button" class="btn ghost sm sp-ev-edit" data-event-edit="${esc(ev.id)}" aria-label="${esc(ev.title)} 수정">✏️ 수정</button>
            </div>
          </li>`;
        }).join('')}
      </ul>
    </div>`;
}

/* ── 105차 — 출연진 배우칩 줄 배치 ───────────────────────────────────
   배역의 배우 수 n 에 따라 한 줄에 놓을 칩 수를 정한다.
     n = 1 → [1] · n = 2 → [2] · n = 3 → [3] (무조건 한 줄)
     n >= 4 → 한 줄 최대 3명, 1명짜리 외톨이 줄이 생기지 않게 홀짝 균형:
       n % 3 === 0 → [3, 3, ...]
       n % 3 === 2 → [3, ..., 3, 2]
       n % 3 === 1 → [3, ..., 2, 2]   (예: 4 → [2,2], 7 → [3,2,2], 10 → [3,3,2,2]) */
function castRowSizes(n) {
  const total = Math.max(0, Math.floor(Number(n) || 0));
  if (!total) return [];
  if (total <= 3) return [total];
  const q = Math.floor(total / 3);
  const r = total % 3;
  if (r === 0) return Array(q).fill(3);
  if (r === 2) return [...Array(q).fill(3), 2];
  /* r === 1 — 마지막 4명을 3+1 대신 2+2 로 나눠 외톨이를 없앤다 */
  return [...Array(q - 1).fill(3), 2, 2];
}

/* 배역의 배우 목록(표시 순서 그대로)을 castRowSizes 대로 잘라 줄 배열로 만든다 */
function castRowsFor(names) {
  const list = Array.isArray(names) ? names : [];
  const out = [];
  let i = 0;
  for (const size of castRowSizes(list.length)) {
    out.push(list.slice(i, i + size));
    i += size;
  }
  return out;
}

/* 390px 폭에서 그 줄이 칸을 넘칠 것 같으면 true — 긴 이름(4글자 이상)이 섞인 줄만
   CSS 가 살짝 더 조이게(`.is-tight`) 한다. 한글 1자 = 1em, 영문/숫자 = 0.6em 로 어림한다. */
function castNameEm(name) {
  let em = 0;
  for (const ch of String(name || '')) {
    if (/\s/.test(ch)) em += 0.35;
    else if (/[A-Z]/.test(ch)) em += 0.72;
    else if (/[\u0000-\u00ff]/.test(ch)) em += 0.6;
    else em += 1;
  }
  return em;
}
function castLineIsTight(names) {
  const list = Array.isArray(names) ? names : [];
  const em = list.reduce((sum, n) => sum + castNameEm(n), 0);
  if (list.length >= 3) return em > 9.05;   // 3인 줄 — 3글자 이름 셋(9em)까지가 기본
  if (list.length === 2) return em > 14.5;  // 2인 줄 — 아주 긴 이름 둘일 때만
  return false;
}

function spCastHTML(show) {
  /* 128차 — 배우칩 옆 숫자도 배역별 출연 횟수(그 배역으로 나온 회차 수)로 센다.
     1인 다역 작품에서 다른 배역 횟수까지 더해지지 않게. */
  const rounds = castRoundCountsFor(show);
  const groups = showCastGroups(show);
  if (!groups.length) {
    return `
    <section class="sp-sec">
      <div class="sp-sec-head"><h4>🎭 출연진 · 페어 필터</h4></div>
      <p class="sp-empty">아직 출연진 정보가 없어요.${adminMode ? ' ✏️ 작품 정보에서 출연진을 넣거나 <b>＋ 회차 직접 등록</b>으로 채워 주세요.' : ''}</p>
    </section>`;
  }
  const sel = state.showPage.cast;
  /* 31차 — 배우 프로필 사진(`show.actorPhotos`)이 있으면 이름 앞에 작고 동그란 썸네일 */
  const faceOf = (name) => actorPhotoOf(show, name);
  /* 출생연도는 정렬에만 쓰고 화면에는 표시하지 않는다 */
  const chip = (name, role = '') => {
    const face = faceOf(name);
    const n = castRoundCountOf(rounds, role, name);
    return `<button type="button" class="chip-toggle sp-cast${face ? ' has-face' : ''}" data-cast="${esc(name)}" aria-pressed="${sel.includes(name) ? 'true' : 'false'}">${face ? `<img class="sp-face" src="${esc(face)}" alt="" width="34" height="34" loading="lazy" decoding="async">` : ''}<span class="sp-cast-name">${esc(name)}</span>${n ? ` <b>${n}</b>` : ''}</button>`;
  };
  /* 41차 — 같은 배역에 남·여가 섞인 작품(젠더프리 캐스팅)은 성별로 나눠 놓는다.
     성별을 모르는 배우는 뒤에 붙는다.
     42차 보정 — 성별로 모아 정렬하되 `남`·`여` 글자는 화면에 쓰지 않는다.
     (같은 배역 안에서 성별끼리 붙여 놓는 것만 유지)
     105차 — `group.actors` 가 이미 성별 묶음 순서를 편 순서 그대로라, 그 목록을
     castRowsFor 로 줄 단위(.sp-cast-line)로 잘라 한 줄씩 렌더링한다. */
  const groupLines = (group) => castRowsFor(group.actors || []).map((names) =>
    `<span class="sp-cast-line cols-${names.length}${castLineIsTight(names) ? ' is-tight' : ''}">${names.map((name) => chip(name, group.role || '')).join('')}</span>`
  ).join('');
  return `
  <section class="sp-sec" id="spCast">
    <div class="sp-sec-head">
      <h4>🎭 출연진 · 페어 필터 ${sel.length ? `<span class="sp-count">${sel.length}명 선택</span>` : ''}</h4>
      ${sel.length ? '<button type="button" class="btn ghost sm" data-act="castreset">초기화</button>' : ''}
    </div>
    <div class="cast-roles">
      ${groups.map((group) => `<div class="cast-role-row">
        <span class="cast-role-name">${esc(group.role || '출연진')}</span>
        <span class="sp-chips">${groupLines(group)}</span>
      </div>`).join('')}
    </div>
    <p class="sp-hint">${sel.length > 1 ? '두 배우가 <b>함께</b> 나오는 회차만 아래 달력에 남아요.' : '한 명을 고르면 그 배우가 나오는 회차만, 두 명 이상 고르면 함께 나오는 회차만 아래 달력에 남아요.'} 배역 순서대로 놓았어요.</p>
  </section>`;
}

/* v3 · 9차 — 프로그램 목차 이미지(카탈로그 `programImages`).
   공식 X·공지에 올라온 프로그램 목차(1부·2부 등) 이미지를 2열로 나란히 보여 주고,
   누르면 크게 보기(lightbox)로 열린다. 없는 작품은 섹션을 그리지 않는다. */
function spProgramsHTML(show) {
  const list = Array.isArray(show && show.programImages)
    ? show.programImages.filter((m) => m && m.src) : [];
  if (!list.length) return '';
  const first = list[0];
  const caption = [first.sourceLabel ? esc(first.sourceLabel) : '', first.note ? esc(first.note) : '']
    .filter(Boolean).join(' · ');
  const labelOf = (m) => String((m && m.label) || '프로그램 목차').trim();
  return `
  <section class="sp-sec" id="spPrograms" aria-label="프로그램 목차">
    <div class="sp-sec-head"><h4>🎼 프로그램 목차</h4><span class="sp-count">${list.length}장</span></div>
    <div class="sp-program-grid${list.length === 1 ? ' is-single' : ''}">
      ${list.map((m) => `<button type="button" class="sp-program-card" data-seatmap-open="${esc(m.src)}" data-seatmap-label="${esc(`${show.title} ${labelOf(m)}`)}" title="크게 보기">
        <span class="sp-program-label">${esc(labelOf(m))}</span>
        <img src="${esc(m.src)}" alt="${esc(`${show.title} ${labelOf(m)}`)}" loading="lazy" decoding="async">
        <span class="sm-zoom" aria-hidden="true">⤢ 크게 보기</span>
      </button>`).join('')}
    </div>
    ${caption ? `<p class="sm-cap">${caption}${first.sourceUrl ? ` · <a href="${esc(first.sourceUrl)}" target="_blank" rel="noopener noreferrer">공식 원문 ↗</a>` : ''}</p>` : ''}
  </section>`;
}

/* 165차 — 회차 배지 자동 표시 (데이터 수정 없이 코드만으로).
   · 첫공·막공: 해당 작품 performances 의 가장 빠른/늦은 (date, time) 이고 그 날짜가
     periodStart/periodEnd 와 **정확히** 같을 때만 붙인다. 앞뒤가 비는 작품(오픈런·부분
     스케줄)에 가짜 첫공·막공이 붙지 않게 하기 위해서다. 이미 badge 에 같은 글자가 있으면
     중복으로 붙이지 않는다.
   · 전관 계열: note 에 전관·그래이공·피처링·슈가데이가 있으면 작은 배지로 보여 준다.
     단 `전관 판매 마감`(관람권 판매 마감 안내)은 전관 회차가 아니므로 거른다. */
function perfSeriesKind(text) {
  const t = String(text || '');
  if (/그래이공/i.test(t)) return 'grae';
  if (/피처링/.test(t)) return 'feat';
  if (/슈가\s*(?:데이|DAY)/i.test(t)) return 'sugar';
  if (/전관/.test(t) && !/전관\s*판매\s*마감/.test(t)) return 'group';
  return '';
}
function perfNoteBadge(note) {
  const t = String(note || '');
  const kind = perfSeriesKind(t);
  if (!kind) return null;
  if (kind === 'grae') {
    const m = t.match(/#\s*(\d+)/);
    return { text: `그래이공DAY${m ? ` #${m[1]}` : ''}`, kind };
  }
  if (kind === 'feat') {
    const m = t.match(/트랙\s*#?\s*(\d+)/);
    return { text: `피처링${m ? ` #${m[1]}` : ''}`, kind };
  }
  if (kind === 'sugar') {
    const m = t.match(/#\s*(\d+)/);
    return { text: `슈가데이${m ? ` #${m[1]}` : ''}`, kind };
  }
  return { text: '전관', kind };
}
function perfBoundaryKeys(show) {
  const perfs = (Array.isArray(show && show.performances) ? show.performances : [])
    .filter((p) => p && p.date && p.time);
  let first = '';
  let last = '';
  for (const p of perfs) {
    const k = `${p.date} ${normTime(p.time) || String(p.time)}`;
    if (!first || k < first) first = k;
    if (!last || k > last) last = k;
  }
  return { first, last };
}
function perfBadgesOf(show, p, boundary) {
  const out = [];
  const badgeText = String((p && p.badge) || '').trim();
  /* 기존 badge 에 적힌 첫공·막공도 자동 배지와 같은 스타일(is-first·is-last)로 보여 준다 */
  const seriesKind = perfSeriesKind(badgeText);
  const badgeKind = seriesKind
    || (badgeText.includes('첫공') ? 'first' : (badgeText.includes('막공') ? 'last' : ''));
  const noteBadge = perfNoteBadge(p && p.note);
  /* 이미 배지가 있으면 그것을 보여 주고, 배지가 일반 '전관'뿐이면 note 의 구체 시리즈를 대신 보여 준다 */
  if (seriesKind && seriesKind !== 'group') out.push({ text: badgeText, kind: seriesKind });
  else if (seriesKind === 'group' && noteBadge && noteBadge.kind !== 'group') out.push(noteBadge);
  else {
    if (badgeText) out.push({ text: badgeText, kind: badgeKind });
    if (noteBadge) out.push(noteBadge);
  }
  const key = p ? `${p.date} ${normTime(p.time) || String(p.time)}` : '';
  const hasBadge = (label) => badgeText.includes(label) || out.some((b) => b.text.includes(label));
  if (boundary && p && key === boundary.first && p.date === (show && show.periodStart) && !hasBadge('첫공')) {
    out.push({ text: '첫공', kind: 'first' });
  }
  if (boundary && p && key === boundary.last && p.date === (show && show.periodEnd) && !hasBadge('막공')) {
    out.push({ text: '막공', kind: 'last' });
  }
  return out;
}

/* ── 날짜 칸 → 그날 회차·이벤트 상세 시트 ──────────────────────────
   회차 목록을 아래에 길게 늘어놓는 대신, 달력에서 날짜를 누르면 그날 회차의
   전체 출연진과 `관람 예정 등록`(이미 담았으면 관극 카드 열기)을 보여 준다. */
function openShowDateSheet(show, iso) {
  const d = parseISO(iso);
  if (!d) return;
  const sel = state.showPage ? state.showPage.cast : [];
  const events = (Array.isArray(show.events) ? show.events : [])
    .filter((e) => (Array.isArray(e.dates) ? e.dates : []).includes(iso));
  const perfs = (Array.isArray(show.performances) ? show.performances : [])
    .filter((p) => p && p.date === iso && (!sel.length || sel.every((n) => (Array.isArray(p.cast) ? p.cast : []).includes(n))))
    .sort((a, b) => normTime(a.time).localeCompare(normTime(b.time)));
  const colorOf = eventColorOf(show.events || []);
  /* 56차 — 이 날 친구 일정도 날짜 상세에서 함께 본다 */
  const friendEntries = friendsByDate().get(iso) || [];

  const evHtml = events.map((ev) => {
    const from = ev.dateStart || (ev.dates || [])[0] || '';
    const to = ev.dateEnd || (ev.dates || []).slice(-1)[0] || from;
    const span = from && to && from !== to ? `${fmtDateDot(from)} ~ ${fmtDateDot(to)}` : fmtDateDot(from);
    const meta = [ev.place, ev.timeText].filter(Boolean).join(' · ');
    /* v3 · 29차 — 회차(낮공·밤공·특정 시각) 한정 이벤트는 날짜 상세 카드 제목 옆에도 배지를 단다 */
    const evBadge = eventSessionBadge(ev);
    /* 61차 — 수정 버튼은 관리자 모드에서만, 62차 — 삭제 버튼도 관리자 모드에서만 그린다
       (사용자 모드 DOM 에는 ✏️ 수정·🗑️ 삭제 둘 다 없다). 둘 다 없어 빈 `.ds-ops` 만 남으면
       flex gap 만큼 아래가 벌어지므로, 내용이 있을 때만 감싼다. */
    const ops = [
      ev.url ? `<a class="btn soft sm" href="${esc(ev.url)}" target="_blank" rel="noopener noreferrer">원문 ↗</a>` : '',
      adminMode ? `<button type="button" class="btn ghost sm" data-ds-edit="${esc(ev.id)}" aria-label="${esc(ev.title)} 수정">✏️ 수정</button>` : '',
      /* 28차 수정 — 자동 정리로 걸러지지 않은 이상한 항목은 여기서 1탭으로 지운다(확인 창 뒤 삭제) */
      adminMode ? `<button type="button" class="btn ghost sm ds-del" data-ds-del="${esc(ev.id)}" aria-label="${esc(ev.title)} 삭제">🗑️ 삭제</button>` : '',
    ].filter(Boolean).join('');
    return `<div class="ds-ev" style="--bar-c:${colorOf(ev.id)}">
        <div class="ds-ev-top"><b>${esc(ev.title)}</b>${evBadge ? `<span class="ds-ev-s">${esc(evBadge)}</span>` : ''}<span class="ds-when">${esc(span)}</span></div>
        ${meta ? `<p class="ds-meta">${esc(meta)}</p>` : ''}
        ${ev.desc ? `<p class="ds-desc">${esc(ev.desc)}</p>` : ''}
        ${ops ? `<div class="ds-ops">${ops}</div>` : ''}
      </div>`;
  }).join('');

  const perfBounds = perfBoundaryKeys(show);
  const perfHtml = perfs.map((p) => {
    const rec = recordForPerformance(show, p);
    /* 41차 — 이 회차에 걸리는 이벤트를 색 점 + 이름표로 함께 적는다 */
    const scopeEvents = events.filter((ev) => eventAppliesToPerf(ev, p));
    const tags = scopeEvents.map((ev) => `<span class="ds-evtag" style="--bar-c:${colorOf(ev.id)}">${esc(ev.title)}</span>`).join('');
    return `<div class="ds-perf${rec ? ' is-mine' : ''}">
        <div class="ds-perf-top"><b>${esc(normTime(p.time) || String(p.time || ''))}</b>
          ${perfBadgesOf(show, p, perfBounds).map((bd) => `<span class="ds-badge${bd.kind ? ` is-${bd.kind}` : ''}">${esc(bd.text)}</span>`).join('')}
          ${rec ? `<span class="ds-state">${rec.status === 'planned' ? '📅 관람 예정' : (rec.status === 'transfer' ? `🤝 ${transferLabel(rec)}` : '🎫 실예매')}</span>` : ''}</div>
        ${/* 57차 — 배우 칩을 시각 바로 아래로 올리고 크게 키운다(날짜를 누르는 이유가 「그날 누가 하나」라서) */ ''}
        <p class="ds-cast">${(Array.isArray(p.cast) ? p.cast : []).length
          ? (Array.isArray(p.cast) ? p.cast : []).map((n) => {
              const face = actorPhotoOf(show, n);
              return `<span class="ds-actor">${face ? `<img class="sp-face sm" src="${esc(face)}" alt="" width="30" height="30" loading="lazy" decoding="async">` : '<span class="ds-actor-fallback" aria-hidden="true">🎭</span>'}${esc(n)}</span>`;
            }).join('')
          : '<span class="ds-cast-none">출연진 미공개</span>'}</p>
        ${tags ? `<p class="ds-evtags">${tags}</p>` : ''}
        <div class="ds-ops"><button type="button" class="btn ${rec ? 'soft' : 'primary'} sm" data-ds-perf="${esc(p.date)}|${esc(p.time)}">${rec ? '내 관극 카드 열기' : '＋ 관람 예정 등록'}</button></div>
      </div>`;
  }).join('');

  /* 51차 — 날짜 상세는 **회차(시각·출연진·관람 예정 등록)를 맨 위**에, 공식 이벤트는 아래에.
     날짜를 누르는 이유는 대개 「그날 누가 하나」라서 회차를 먼저 보인다. */
  const body = `
    ${sel.length ? `<p class="ds-filter">🎭 ${esc(sel.join(' · '))} 나오는 회차만 보는 중</p>` : ''}
    ${perfs.length ? `<p class="ds-label">🗓 회차</p>${perfHtml}` : ''}
    ${events.length ? `<p class="ds-label">🎉 공식 이벤트</p>${evHtml}` : ''}
    ${friendEntries.length ? friendDaySectionHTML(friendEntries) : ''}
    ${!events.length && !perfs.length && !friendEntries.length ? '<p class="sp-empty">이 날은 이벤트도 회차도 없어요.</p>' : ''}`;

  openModal({
    title: `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})`,
    body,
    /* 63차 — `＋ 회차 등록` 은 공용 회차를 새로 넣는 버튼이라 관리자 모드에서만 그린다.
       사용자 모드 날짜 상세에는 `닫기` 만 남고, 회차 카드 안의 `＋ 관람 예정 등록`
       (= 내 관극 기록) 은 그대로 둔다. */
    foot: `<button type="button" class="btn ghost" data-ds-close>닫기</button>${adminMode ? '\n      <button type="button" class="btn soft" data-ds-addperf>＋ 회차 등록</button>' : ''}`,
    onMount: ({ bodyEl, footEl }) => {
      const onBodyClick = (ev) => {
        const edit = ev.target.closest('[data-ds-edit]');
        if (edit) {
          const found = (show.events || []).find((e) => e.id === edit.dataset.dsEdit);
          /* 59차 — 저장·삭제 뒤 이 날짜의 상세 시트로 되돌아온다 */
          if (found) { closeModal(); openEventForm({ show, event: found, returnDate: iso }); }
          return;
        }
        /* 28차 수정 — 이 이벤트만 지운다(확인 창을 거친다). 내 관극 기록은 건드리지 않는다. */
        const del = ev.target.closest('[data-ds-del]');
        if (del) {
          const found = (show.events || []).find((e) => e.id === del.dataset.dsDel);
          if (!found) return;
          confirmDialog({
            title: '🗑️ 이벤트 삭제',
            message: `<b>${esc(found.title)}</b> 이벤트를 달력에서 지웁니다.<br>지우면 되돌릴 수 없어요.<br><span class="field-hint">내 관극 기록·좌석·금액은 그대로 남아요.</span>`,
            confirmLabel: '삭제',
            danger: true,
            onConfirm: async () => {
              const next = {
                ...show,
                events: (show.events || []).filter((e) => e.id !== found.id),
                updatedAt: new Date().toISOString(),
              };
              await db.put('shows', next);
              await loadAll();
              renderAll();
              closeModal();
              toast('이벤트를 지웠어요.', '🗑️');
              const fresh = showById(show.id);
              if (fresh && state.showPage && !els.showPage.hidden) {
                renderShowPage();
                openShowDateSheet(fresh, iso);
              }
            },
          });
          return;
        }
        const perfBtn = ev.target.closest('[data-ds-perf]');
        if (perfBtn) {
          const [date, time] = String(perfBtn.dataset.dsPerf).split('|');
          const perf = (show.performances || []).find((p) => p.date === date && normTime(p.time) === normTime(time));
          if (!perf) return;
          closeModal();
          registerPlanned(show, perf);
        }
      };
      bodyEl.addEventListener('click', onBodyClick);
      footEl.querySelector('[data-ds-close]').addEventListener('click', () => closeModal());
      /* 63차 — 사용자 모드에는 이 버튼이 없으므로 null 을 확인하고 붙인다 */
      const addPerfBtn = footEl.querySelector('[data-ds-addperf]');
      if (addPerfBtn) addPerfBtn.addEventListener('click', () => { closeModal(); openPerformanceForm({ show }); });
      /* 20차 수정 보완 — `openModal()` 은 `els.modalBody` 의 **innerHTML 만** 비우고 그 요소의
         리스너는 남긴다. 정리하지 않으면 날짜 시트를 열 때마다 bodyEl 클릭 리스너가 하나씩 쌓여
         `＋ 관람 예정 등록` 한 번에 같은 관극 기록이 두 건 이상 저장된다(7차 수정부터 있던 버그).
         시트가 닫힐 때 이 리스너를 떼어 낸다(발치 버튼은 innerHTML 과 함께 사라지므로 그 둘만). */
      modalCleanup = () => { bodyEl.removeEventListener('click', onBodyClick); };
    },
  });
}

/* 18차 수정 — `📤 공용 DB에 제보하기` 는 보류. 화면에서 버튼만 빼고
   openSubmitSheet() · cat.buildSubmission() · cat.submissionIssue() ·
   scripts/merge-submission.mjs 는 지우지 않고 그대로 둔다.
   다시 열 때는 spFootHTML() 에서 아래 `data-act="submitdb"` 버튼 한 줄만 되살리면 된다
   (액션 핸들러 case 'submitdb' 와 시트·window.__YM 내보내기도 살아 있음). */
function spFootHTML(show) {
  const evCount = Array.isArray(show.events) ? show.events.length : 0;
  const pfCount = Array.isArray(show.performances) ? show.performances.length : 0;
  return `
  <section class="sp-foot">
    <button type="button" class="btn primary sm" data-act="shareshow">🔗 공유 링크 복사</button>
    <button type="button" class="btn ghost sm" data-act="showlist">☰ 작품 목록</button>
    <p class="sp-hint">공유 링크에는 이 작품의 <b>공식 정보 · 이벤트 ${evCount}건 · 회차 ${pfCount}건</b>만 담겨요. 내 관극 기록·좌석·금액·메모·OCR 키는 들어가지 않아요.</p>
    <p class="sp-src">자료 제공: <a href="https://www.kopis.or.kr" target="_blank" rel="noopener noreferrer">KOPIS 공연예술통합전산망</a> · 작품의 공식 공연 정보만 담고, 회차·캐스팅은 예매처 공지로 확인해 주세요.</p>
  </section>`;
}

/* ── 공유 링크 (11차 수정) ────────────────────────────────────────
   공연정보 페이지의 [🔗 공유 링크 복사] → 작품의 공식 정보·이벤트·회차만
   압축해 URL 해시로 만들고 클립보드에 복사한다(복사가 막히면 공유 시트,
   그마저 없으면 링크를 화면에 띄운다). */
async function shareShowLink(show) {
  let url = '';
  try {
    const token = await cat.encodeShowShare(show);
    url = `${location.origin}${location.pathname}${location.search}#${cat.SHARE_HASH_KEY}=${token}`;
  } catch (err) {
    console.error('[share]', err);
    toast(err && err.message ? err.message : '공유 링크를 만들지 못했어요.', '⚠️');
    return;
  }
  if (await copyText(url)) {
    toast('공유 링크를 복사했어요. 붙여넣어 보내면 받은 사람이 한 번에 추가할 수 있어요.', '🔗');
    return;
  }
  if (navigator.share) {
    try {
      await navigator.share({ title: `${show.title} 공연 정보`, text: `${show.title} 공식 정보·이벤트·회차를 연뮤 정산판에 담아 보세요.`, url });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      console.warn('[share]', err);
    }
  }
  openShareLinkSheet(show, url);
}

function openShareLinkSheet(show, url) {
  openModal({
    title: '🔗 공유 링크',
    body: `
      <p class="set-note"><b>${esc(show.title)}</b> 공연 정보 링크예요. 복사해서 그대로 보내 주세요.</p>
      <div class="field">
        <label for="shareUrl">공유 링크</label>
        <textarea id="shareUrl" rows="4" readonly spellcheck="false">${esc(url)}</textarea>
        <p class="field-hint">링크를 길게 눌러 직접 복사해도 돼요.</p>
      </div>`,
    foot: '<button type="button" class="btn ghost" data-act="close">닫기</button>'
      + '<button type="button" class="btn primary" data-act="copy">📋 복사</button>',
    onMount: ({ bodyEl, footEl }) => {
      footEl.querySelector('[data-act="close"]').addEventListener('click', closeModal);
      footEl.querySelector('[data-act="copy"]').addEventListener('click', async () => {
        const area = $('#shareUrl', bodyEl);
        const ok = await copyText(url);
        if (!ok && area) { area.focus(); area.select(); }
        toast(ok ? '공유 링크를 복사했어요.' : '복사가 막혔어요. 링크를 길게 눌러 복사해 주세요.', ok ? '📋' : '⚠️');
      });
    },
  });
}

/* 해시의 공유 링크를 지운다 — 새로 고쳐도 같은 확인창이 또 뜨지 않게 */
function clearShareHash() {
  try { history.replaceState(null, '', `${location.pathname}${location.search}`); } catch (_) { /* noop */ }
}

let shareHashBusy = false;
async function handleShareHash() {
  const hash = String(location.hash || '');
  const prefix = `#${cat.SHARE_HASH_KEY}=`;
  if (!hash.startsWith(prefix) || shareHashBusy) return;
  shareHashBusy = true;
  const token = hash.slice(prefix.length);
  let parsed;
  try {
    parsed = await cat.decodeShowShare(decodeURIComponent(token));
  } catch (err) {
    console.warn('[share]', err);
    toast('공유 링크를 읽지 못했어요. 링크가 잘리지 않았는지 확인해 주세요.', '⚠️');
    clearShareHash();
    shareHashBusy = false;
    return;
  }
  clearShareHash();
  shareHashBusy = false;
  openShareReceiveSheet(parsed);
}

/* 받은 공연 정보 확인 시트 — [추가]를 눌러야 정산판에 담는다 */
function openShareReceiveSheet(parsed) {
  const evCount = Array.isArray(parsed.events) ? parsed.events.length : 0;
  const pfCount = Array.isArray(parsed.performances) ? parsed.performances.length : 0;
  const existing = cat.matchShowByTitle(state.shows, parsed.title);
  const period = [parsed.periodStart, parsed.periodEnd].filter(Boolean).join(' ~ ');
  const meta = [parsed.venue, period].filter(Boolean).join(' · ');
  openModal({
    title: '🔗 공유받은 공연 정보',
    body: `
      <p class="share-lead"><b>${esc(parsed.title)}</b> 공연 정보(이벤트 <b>${evCount}건</b> · 회차 <b>${pfCount}건</b>)를 내 정산판에 추가할까요?</p>
      ${meta ? `<p class="share-meta">${esc(meta)}</p>` : ''}
      <ul class="sb-safe">
        <li><b>추가되는 것</b> — 작품 정보 · 공식 이벤트 · 회차</li>
        <li><b>들어 있지 않은 것</b> — 보낸 사람의 관극 기록 · 좌석 · 금액 · 메모 · 사진</li>
      </ul>
      ${existing ? '<p class="sp-hint">이미 정산판에 있는 작품이에요. <b>빠진 이벤트·회차만</b> 더하고, 내가 고친 값과 관극 기록은 그대로 둘게요.</p>' : ''}`,
    foot: '<button type="button" class="btn ghost" data-act="cancel">나중에</button>'
      + '<button type="button" class="btn primary" data-act="add">내 정산판에 추가</button>',
    onMount: ({ footEl }) => {
      footEl.querySelector('[data-act="cancel"]').addEventListener('click', () => {
        closeModal();
        toast('공유받은 정보를 담지 않았어요.', '🔗');
      });
      footEl.querySelector('[data-act="add"]').addEventListener('click', async (evt) => {
        const btn = evt.currentTarget;
        btn.disabled = true;
        try {
          const saved = await saveParsedShowShare(parsed);
          closeModal();
          openShowPage(saved.id, {});
          toast(existing ? '같은 작품 정보에 합쳤어요.' : '공유받은 공연 정보를 추가했어요.', '📥');
        } catch (err) {
          console.error(err);
          toast('추가하지 못했어요. 잠시 뒤 다시 시도해 주세요.', '⚠️');
          btn.disabled = false;
        }
      });
    },
  });
}

/* 공유·가져온 공연 정보를 저장한다 — 같은 작품이면 합치고, 내 값은 지킨다 */
async function saveParsedShowShare(parsed) {
  const now = new Date().toISOString();
  const existing = cat.matchShowByTitle(state.shows, parsed.title);
  let saved;
  if (existing) {
    const { show } = cat.mergeShow(existing, {
      slug: existing.catalogSlug || `user-${existing.id}`,
      title: parsed.title,
      shortTitle: parsed.shortTitle,
      aliases: parsed.aliases,
      venue: parsed.venue,
      periodStart: parsed.periodStart,
      periodEnd: parsed.periodEnd,
      runtimeMin: parsed.runtimeMin,
      runtimeText: parsed.runtimeText,
      posterUrl: parsed.posterUrl,
      officialLinks: parsed.officialLinks,
      roles: parsed.roles,
      cast: parsed.cast,
      castRoles: parsed.castRoles,
      actorBirthYear: parsed.actorBirthYear,
      schedule: parsed.schedule,
      performances: parsed.performances,
      events: parsed.events,
      updatedAt: now,
    }, { additive: true });
    saved = { ...show, events: mergeUserEvents(show.events, parsed.events) };
  } else {
    saved = { ...parsed, id: newId('show'), createdAt: now, updatedAt: now };
  }
  await db.put('shows', saved);
  await loadAll();
  renderAll();
  return saved;
}

/* ── 회차 → 관람 예정 등록 ──────────────────────────────────────── */
async function registerPlanned(show, perf) {
  const existing = recordForPerformance(show, perf);
  if (existing) { openDetail(existing.id); return; }
  const now = new Date().toISOString();
  const row = {
    id: newId('rec'),
    showId: show.id,
    showTitle: show.title,
    status: 'planned',
    transferKind: null,
    transferShare: false,
    date: perf.date,
    time: normTime(perf.time) || String(perf.time || ''),
    venue: show.venue || '',
    seat: '',
    vendor: '',
    ticketType: '',
    coupon: '',
    price: 0,
    bookingNo: '',
    booker: '',
    bookerPhone4: '',
    cast: Array.isArray(perf.cast) ? perf.cast.slice() : [],
    memo: '',
    receiptImage: null,
    seatImage: null,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await db.put('records', row);
    const d = parseISO(row.date);
    if (d) { state.view = { y: d.getFullYear(), m: d.getMonth() }; state.selectedDate = row.date; }
    await loadAll();
    renderAll();
    toast(`${fmtDateDot(row.date)} ${row.time} 관람 예정으로 담았어요. 달력에 흑백 점선으로 보여요.`, '👁️');
  } catch (err) {
    console.error(err);
    toast('등록하지 못했어요. 잠시 뒤 다시 시도해 주세요.', '⚠️');
  }
}

/* ── 185차 — 공연정보 즐겨찾기 (최대 5개) ───────────────────────────
   · 저장: settings 스토어 `favoriteShowIds` (string[], 최대 5개). state.settings 에
     그대로 들어 있어 JSON 백업/복원·기기 이동에도 함께 따라간다. 없으면 빈 배열.
   · 검색창이 비어 있으면 즐겨찾기한 작품만, 검색어를 치면 전체 DB에서 검색한다. */
const MAX_FAVORITE_SHOWS = 5;
function favoriteShowIds() {
  const raw = state.settings && state.settings.favoriteShowIds;
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const id of raw) {
    if (typeof id !== 'string' || !id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= MAX_FAVORITE_SHOWS) break;
  }
  return out;
}
const isFavoriteShow = (id) => !!id && favoriteShowIds().includes(id);

/* 186차 — 일정 요약 카드(.rc-fav) · 관극 카드(.df-fav)에서도 같은 별을 쓰는 공용 헬퍼.
   185차 공연정보 목록(.sl-fav)·상세(.sp-fav)와 같은 데이터(favoriteShowIds)·모양을 쓴다. */
function favStarButtonHTML(showId, cls = 'rc-fav') {
  if (!showId) return '';
  const on = isFavoriteShow(showId);
  const label = on ? '즐겨찾기 해제' : '즐겨찾기에 추가';
  return `<button type="button" class="${cls}${on ? ' is-on' : ''}" data-fav-show="${esc(showId)}" aria-pressed="${on ? 'true' : 'false'}" aria-label="${label}" title="${label}"><span class="${cls}-star" aria-hidden="true">${on ? '★' : '☆'}</span></button>`;
}

function syncFavStarButton(btn) {
  if (!btn) return;
  const showId = btn.dataset.favShow || '';
  const on = !!showId && isFavoriteShow(showId);
  const label = on ? '즐겨찾기 해제' : '즐겨찾기에 추가';
  btn.classList.toggle('is-on', on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.setAttribute('aria-label', label);
  btn.title = label;
  const star = btn.firstElementChild;
  if (star) star.textContent = on ? '★' : '☆';
}

function updateShowPageFavButton() {
  const btn = els.btnShowFav;
  if (!btn) return;
  const showId = state.showPage ? state.showPage.showId : '';
  const on = !!showId && isFavoriteShow(showId);
  const label = on ? '즐겨찾기 해제' : '즐겨찾기에 추가';
  btn.classList.toggle('is-on', on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.setAttribute('aria-label', label);
  btn.title = label;
  const star = btn.querySelector('.sp-fav-star');
  if (star) star.textContent = on ? '★' : '☆';
}

function refreshFavoriteUI() {
  if (!els.overlay.hidden) {
    const bodyEl = els.modalBody;
    if (bodyEl && $('#slList', bodyEl)) {
      const inputEl = $('#showSearch', bodyEl);
      if (inputEl) state.showSearch = inputEl.value;
      const scrollTop = bodyEl.scrollTop;
      renderShowListInto(bodyEl);
      bodyEl.scrollTop = scrollTop;
    }
  }
  if (state.showPage && !els.showPage.hidden) updateShowPageFavButton();
  /* v3 · 46차 — 🎟️ 티켓팅 스케줄러 시트가 열려 있으면 별표·필터 숫자도 바로 맞춘다 */
  if (!els.overlay.hidden && $('#tkDays')) renderTicketingList();
  /* 186차 — 달력 아래 일정 요약 카드 · 관극 카드의 별도 즉시 맞춘다(양방향 동기화) */
  document.querySelectorAll('button[data-fav-show]').forEach(syncFavStarButton);
}

async function toggleFavoriteShow(showId) {
  const show = showById(showId);
  if (!show) return false;
  const cur = favoriteShowIds();
  const on = cur.includes(showId);
  if (!on && cur.length >= MAX_FAVORITE_SHOWS) {
    toast(`즐겨찾기는 최대 ${MAX_FAVORITE_SHOWS}개까지 지정할 수 있어요. 기존 별을 먼저 해제해 주세요.`, '⭐');
    return false;
  }
  const next = on ? cur.filter((id) => id !== showId) : cur.concat(showId);
  state.settings = { ...state.settings, favoriteShowIds: next };
  refreshFavoriteUI();
  toast(on ? '즐겨찾기에서 해제했어요.' : `즐겨찾기에 담았어요 (${next.length}/${MAX_FAVORITE_SHOWS})`, on ? '☆' : '★');
  try {
    await db.settingSet('favoriteShowIds', next);
  } catch (err) {
    console.error(err);
    state.settings = { ...state.settings, favoriteShowIds: cur };
    refreshFavoriteUI();
    toast('즐겨찾기를 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.', '⚠️');
    return false;
  }
  return true;
}

/* ── 작품 목록(공연정보 목록 시트) ──────────────────────────────── */
function openShowList() {
  /* 124차 — 목록을 새로 열면 펼쳐 둔 폐막작 연도는 접는다 */
  state.showListClosedYear = null;
  /* 131차 — 열 때마다 검색 인덱스·내 기록 Map 을 새로 만들고 표시 수를 40편으로 되돌린다 */
  invalidateShowListCache();
  showListQueryKey = null;
  showListShownLimit = SHOW_LIST_PAGE;
  /* 66차 — 등록 버튼을 모드에 따라 나눈다.
     사용자 모드(기본): `＋ 공연 직접 등록` 을 감추고 `📮 공연 등록 요청` 만 보인다
       (공용 DB 에 없는 공연은 요청으로 받아 관리자가 채운다).
     관리자 모드(🔑): 지금까지처럼 직접 등록한다. */
  const footHTML = adminMode
    ? '<button type="button" class="btn ghost" data-act="addshow">＋ 공연 직접 등록</button>'
      + '<button type="button" class="btn primary" data-act="close">닫기</button>'
    : '<button type="button" class="btn ghost" data-act="registerreq">📮 공연 등록 요청</button>'
      + '<button type="button" class="btn primary" data-act="close">닫기</button>';
  openModal({
    title: '🎭 공연정보',
    body: `
      <div class="sl-tools">
        <input type="search" id="showSearch" placeholder="작품명·공연장 검색" autocomplete="off" value="${esc(state.showSearch || '')}">
        <button type="button" class="btn soft sm" data-act="sync" title="공용 공연정보를 지금 새로 고쳐요">🔄 새로고침</button>
      </div>
      <p class="sl-favbar"><span class="sl-fav-count" id="slFavCount">즐겨찾기 0/${MAX_FAVORITE_SHOWS}</span></p>
      <p class="field-hint" id="catalogNote"></p>
      <div class="sl-list" id="slList"></div>`,
    foot: footHTML,
    onMount: ({ bodyEl, footEl }) => {
      const search = $('#showSearch', bodyEl);
      /* 131차 — ② 입력 디바운스(120ms) + 한글 IME 조합 가드
         · 조합 중(compositionstart ~ compositionend, ev.isComposing)에는 중간 글자로 다시 그리지 않는다.
         · 조합이 끝나면(compositionend) 즉시 검색을 반영한다.
         · 검색어를 완전히 지웠을 때('')는 디바운스 없이 바로 빈 검색어 화면으로 돌아간다.
         · 그 밖의 입력은 120ms 디바운스 뒤 한 번만 그린다. */
      let composing = false;
      let debounceTimer = null;
      const cancelDebounce = () => { if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null; } };
      const renderNow = () => {
        cancelDebounce();
        state.showSearch = search.value;
        renderShowListInto(bodyEl);
      };
      search.addEventListener('compositionstart', () => { composing = true; cancelDebounce(); });
      search.addEventListener('compositionend', () => { composing = false; renderNow(); });
      search.addEventListener('input', (ev) => {
        if (ev.isComposing || composing) return;   /* 조합 중 중간 입력은 거른다 */
        const val = search.value;
        if (val.trim() === '') { state.showSearch = val; renderNow(); return; }
        cancelDebounce();
        debounceTimer = setTimeout(() => {
          debounceTimer = null;
          if (composing) return;
          state.showSearch = search.value;
          renderShowListInto(bodyEl);
        }, 120);
      });
      /* 186차 — 목록 모달을 닫을 때 #modalBody 에 붙인 클릭·키보드 핸들러를 뗀다.
         (185차에는 이 핸들러들이 쌓여, 목록을 두 번 열면 별 클릭이 두 번 실행되어
          방금 담은 즐겨찾기가 곧바로 해제되던 버그를 함께 고친다) */
      const onListClick = (ev) => {
        /* 185차 — 별 버튼은 즐겨찾기만 토글하고 상세 페이지로 넘어가지 않는다 */
        const favBtn = ev.target.closest('.sl-fav');
        if (favBtn) {
          ev.preventDefault();
          ev.stopPropagation();
          toggleFavoriteShow(favBtn.dataset.showId);
          return;
        }
        /* 131차 — 검색 결과 '더 보기': 40편씩 이어서 펼친다 */
        const moreBtn = ev.target.closest('[data-act="more-shows"]');
        if (moreBtn) {
          showListShownLimit += SHOW_LIST_PAGE;
          renderShowListInto(bodyEl);
          requestAnimationFrame(() => {
            const again = bodyEl.querySelector('.sl-more-btn');
            if (again) { try { again.focus({ preventScroll: true }); } catch (_) { /* noop */ } }
          });
          return;
        }
        const sync = ev.target.closest('[data-act="sync"]');
        if (sync) { syncCatalog({ manual: true }).then(() => renderShowListInto(bodyEl)); return; }
        /* 124차 — 폐막작 연도 링크: 누르면 그 해 폐막작 목록을 열고, 다시 누르면 접는다 */
        const yearLink = ev.target.closest('[data-closed-year]');
        if (yearLink) {
          const y = String(yearLink.dataset.closedYear || '');
          state.showListClosedYear = state.showListClosedYear === y ? null : y;
          renderShowListInto(bodyEl);
          requestAnimationFrame(() => {
            const again = bodyEl.querySelector(`[data-closed-year="${y}"]`);
            if (again) { try { again.focus({ preventScroll: true }); } catch (_) { /* noop */ } again.scrollIntoView({ block: 'nearest' }); }
          });
          return;
        }
        const row = ev.target.closest('[data-show]');
        if (row) {
          const id = row.dataset.show;
          if (state.showPage) closeShowPage();
          closeModal();
          openShowPage(id, {});
        }
      };
      /* 185차 — 목록 항목은 role=button div 이므로 키보드 Enter/Space 도 연다 */
      const onListKey = (ev) => {
        if (ev.key !== 'Enter' && ev.key !== ' ') return;
        if (ev.target.closest('.sl-fav')) return;
        const row = ev.target.closest('.sl-row');
        if (!row) return;
        ev.preventDefault();
        row.click();
      };
      bodyEl.addEventListener('click', onListClick);
      bodyEl.addEventListener('keydown', onListKey);
      modalCleanup = () => {
        cancelDebounce();
        bodyEl.removeEventListener('click', onListClick);
        bodyEl.removeEventListener('keydown', onListKey);
      };
      const addBtn = footEl.querySelector('[data-act="addshow"]');
      if (addBtn) addBtn.addEventListener('click', () => openShowSheet('', {}));
      const reqRegisterBtn = footEl.querySelector('[data-act="registerreq"]');
      if (reqRegisterBtn) {
        reqRegisterBtn.addEventListener('click', () => {
          openUpdateRequestSheet(null, { category: 'show_register' });
        });
      }
      footEl.querySelector('[data-act="close"]').addEventListener('click', closeModal);
      renderShowListInto(bodyEl);
    },
  });
}

/* ── 124차 — `내 관극 작품` 공연 중 / 폐막 연도별 분리 ─────────────
   제목 옆 표식은 관극 카드(49차)·공연정보 페이지(46차)와 같은 헬퍼
   (showYearTagOf · showSeasonOf)와 같은 스타일(rc-badges · rc-year · rc-season)을 쓴다.
   당일(todayISO()) 기준으로 `periodEnd`가 오늘 이후이거나 미상이면 기본 목록,
   `periodEnd`가 오늘보다 앞서면 폐막작으로 보고 폐막 연도별로 나눈다.
   129차 — 정렬은 이미 본 작품(공연 시각이 지난 기록이 있는 작품)을 먼저, 그 안에서는
   가장 최근에 본 회차 내림차순. 예정만 있는 작품은 뒤쪽에 두고 가장 가까운 예정 회차
   오름차순. 동률이면 제목 가나다순. */
function myRecordSortKey(rec) {
  const date = String((rec && rec.date) || '');
  const time = normTime(rec && rec.time) || '';
  return `${date}T${time}`;
}

/* 129차 — 작품 하나의 정렬 기준과 대표 기록(latestRec)
   pastRecs: 공연 시각이 이미 지난 기록(이미 본 작품), futureRecs: 아직 안 된 기록.
   이미 본 작품이면 pastRecs 중 가장 최근, 예정만 있으면 futureRecs 중 가장 가까운 기록을 대표로 삼는다. */
function myShowSortPick(recs) {
  const pastRecs = recs.filter(isShowTimeReached);
  const futureRecs = recs.filter((r) => !isShowTimeReached(r));
  if (pastRecs.length) {
    const latestRec = pastRecs.reduce((best, r) => (myRecordSortKey(r) > myRecordSortKey(best) ? r : best), pastRecs[0]);
    return { seen: true, latestRec, latest: myRecordSortKey(latestRec) };
  }
  const nearestRec = futureRecs.reduce((best, r) => (myRecordSortKey(r) < myRecordSortKey(best) ? r : best), futureRecs[0]);
  return { seen: false, latestRec: nearestRec, latest: myRecordSortKey(nearestRec) };
}

/* ── 131차 — 공연정보 검색 인덱스 · 내 기록 Map 1회 캐시 ────────────
   공연정보 모달을 열 때(그리고 syncCatalog·loadAll 로 state 가 바뀔 때) 딱 한 번만
   state.shows(약 2,400편)와 state.records 를 훑어:
     · 작품별 소문자 검색 문자열 hay 와 정렬용 제목(title)
     · showId → { mine, latestRec, latest, seen, groupRec, groupLatest } Map
       (내 기록 state.records 를 단 한 번 순회 — 예전 2,400 × records 이중 순회 제거)
   를 만들어 둔다. 검색 입력마다 이 캐시를 재사용하므로 타이핑 중 버벅임이 사라진다.
   ①·③·④ 의 정렬·표시 수·같은 결과 DOM 스킵도 이 캐시 위에서 처리한다. */
const SHOW_LIST_PAGE = 40;
let showListShownLimit = SHOW_LIST_PAGE;
let showListQueryKey = null;
let showListIndexCache = null;
let showListIndexVersion = 0;
const KO_COLLATOR = (typeof Intl !== 'undefined' && typeof Intl.Collator === 'function')
  ? new Intl.Collator('ko')
  : null;
const compareKo = (a, b) => (KO_COLLATOR ? KO_COLLATOR.compare(a, b) : String(a).localeCompare(String(b), 'ko'));

function invalidateShowListCache() { showListIndexCache = null; }

function getShowListIndex() {
  const shows = state.shows || [];
  const records = state.records || [];
  if (showListIndexCache && showListIndexCache.showsRef === shows && showListIndexCache.recordsRef === records) {
    return showListIndexCache;
  }
  const byId = new Map();
  for (const show of shows) { if (show && show.id) byId.set(show.id, show); }
  /* 내 기록(state.records)을 단 한 번만 순회해 showId 별로 모은다 */
  const grouped = new Map();
  for (const rec of records) {
    if (!isMyRecord(rec)) continue;
    let id = rec.showId && byId.has(rec.showId) ? rec.showId : '';
    if (!id) id = recordShowId(rec);
    if (!id) continue;
    let list = grouped.get(id);
    if (!list) { list = []; grouped.set(id, list); }
    list.push(rec);
  }
  const mine = new Map();
  for (const [id, recs] of grouped) {
    /* 검색 결과 배지용 — 전체 기록 중 가장 늦은 회차 (기존 검색 코드와 같은 기준) */
    let latestRec = recs[0];
    for (let i = 1; i < recs.length; i += 1) {
      if (myRecordSortKey(recs[i]) > myRecordSortKey(latestRec)) latestRec = recs[i];
    }
    /* 124·129차 내 관극 작품 정렬용 — 이미 본 작품은 최근 관람, 예정만 있으면 가장 가까운 예정 */
    const pick = myShowSortPick(recs);
    mine.set(id, {
      mine: recs.length,
      latestRec,
      latest: myRecordSortKey(latestRec),
      seen: pick.seen,
      groupRec: pick.latestRec,
      groupLatest: pick.latest,
    });
  }
  const list = shows.map((show) => {
    const m = show && show.id ? mine.get(show.id) : null;
    const hay = [show.title, show.subtitle, show.shortTitle, show.venue, ...(Array.isArray(show.aliases) ? show.aliases : [])]
      .filter(Boolean).join(' ').toLowerCase();
    return {
      show,
      hay,
      title: String((show && show.title) || ''),
      mine: m ? m.mine : 0,
      latestRec: m ? m.latestRec : null,
      latest: m ? m.latest : '',
    };
  });
  /* 185차 — idx.list 가 제목 가나다순인지 한 번만 확인해 두고(보통 loadAll 이 정렬해 둠),
     검색 결과는 제목순을 그대로 살린 채 `내 기록 있음` 부분만 다시 정렬한다. */
  let titleOrdered = true;
  for (let i = 1; i < list.length; i += 1) {
    if (compareKo(list[i - 1].title, list[i].title) > 0) { titleOrdered = false; break; }
  }
  showListIndexVersion += 1;
  showListIndexCache = { version: showListIndexVersion, showsRef: shows, recordsRef: records, shows, list, mine, titleOrdered, rows: new Map(), rowParts: new Map() };
  return showListIndexCache;
}

/* 검색어 하나의 결과 — 내 기록 많은 순 → 같은 그룹끼리 제목 가나다순(Intl.Collator('ko') 단일 인스턴스) */
function searchShowRows(q) {
  const idx = getShowListIndex();
  const hit = idx.rows.get(q);
  if (hit) return hit;
  /* 185차 — 전체 일치 목록을 다시 정렬하지 않는다.
     idx.list 는 제목순이므로 `내 기록 있음` 과 `없음` 으로 한 번만 나눠 담고,
     내 기록 있는 쪽(보통 수십 건 이하)만 정렬하면 기존과 같은 순서가 나온다. */
  const plain = [];
  const mineRows = [];
  for (const e of idx.list) {
    if (!e.hay.includes(q)) continue;
    if (e.mine) mineRows.push(e); else plain.push(e);
  }
  let rows;
  if (idx.titleOrdered) {
    if (mineRows.length > 1) mineRows.sort((a, b) => (b.mine - a.mine) || compareKo(a.title, b.title));
    rows = mineRows.length ? mineRows.concat(plain) : plain;
  } else {
    rows = mineRows.concat(plain);
    rows.sort((a, b) => (b.mine - a.mine) || compareKo(a.title, b.title));
  }
  if (idx.rows.size >= 40) idx.rows.clear();
  idx.rows.set(q, rows);
  return rows;
}

function myShowGroups() {
  /* 131차 — 상태별로 다시 훑지 않고 getShowListIndex() 의 내 기록 Map 을 그대로 재사용한다 */
  const idx = getShowListIndex();
  const today = todayISO();
  const ongoing = [];
  const closedByYear = new Map();
  for (const show of idx.shows) {
    const m = show && show.id ? idx.mine.get(show.id) : null;
    if (!m || !m.mine) continue;
    const item = { show, mine: m.mine, latestRec: m.groupRec, seen: m.seen, latest: m.groupLatest };
    const periodEnd = String(show.periodEnd || '').trim();
    if (periodEnd && periodEnd < today) {
      const year = periodEnd.slice(0, 4);
      if (!closedByYear.has(year)) closedByYear.set(year, []);
      closedByYear.get(year).push(item);
    } else {
      ongoing.push(item);
    }
  }
  /* 1순위 이미 본 작품(최근 관람 내림차순) → 2순위 예정만 있는 작품(가까운 순 오름차순) → 동률 제목 가나다순 */
  const byOrder = (a, b) => {
    if (a.seen !== b.seen) return a.seen ? -1 : 1;
    const cmp = a.seen
      ? String(b.latest).localeCompare(String(a.latest))
      : String(a.latest).localeCompare(String(b.latest));
    return cmp || compareKo(String(a.show.title || ''), String(b.show.title || ''));
  };
  ongoing.sort(byOrder);
  const closedYears = [...closedByYear.keys()].sort((a, b) => b.localeCompare(a))
    .map((year) => ({ year, items: closedByYear.get(year).slice().sort(byOrder) }));
  return { ongoing, closedYears };
}

function showListBadgesHTML(show, rec) {
  const yearTag = showYearTagOf(show, rec);
  const season = showSeasonOf(show);
  if (!yearTag && !season) return '';
  return `<span class="rc-badges sl-badges">${yearTag ? `<span class="rc-year">${esc(yearTag)}</span>` : ''}${season ? `<span class="rc-season" title="시즌 표기">${esc(season)}</span>` : ''}</span>`;
}

function renderShowListInto(bodyEl) {
  const list = $( '#slList', bodyEl);
  const note = $('#catalogNote', bodyEl);
  if (!list) return;
  const q = String(state.showSearch || '').trim().toLowerCase();
  /* 검색어가 바뀌면 표시 수를 40편으로 되돌린다(같은 검색어에서 '더 보기'로 늘린 수는 유지) */
  if (showListQueryKey !== q) { showListQueryKey = q; showListShownLimit = SHOW_LIST_PAGE; }
  const favIds = favoriteShowIds();
  const favSet = new Set(favIds);
  const favSig = favIds.join(',');
  const favCount = $('#slFavCount', bodyEl);
  if (favCount) favCount.textContent = `즐겨찾기 ${favIds.length}/${MAX_FAVORITE_SHOWS}`;
  const updateNote = () => {
    if (!note) return;
    const c = state.catalog;
    if (c.status === 'loading') note.textContent = '공용 카탈로그를 확인하는 중이에요…';
    else if (c.status === 'ok') note.textContent = `공용 카탈로그 ${c.total}작품 · ${fmtStamp(c.syncedAt)} 확인${c.added || c.updated ? ` (새 작품 ${c.added} · 갱신 ${c.updated})` : ''}`;
    else if (c.status === 'error') note.textContent = `카탈로그를 받지 못했어요 (${c.error || '오프라인'}). 저장된 정보로 계속 쓸 수 있어요.`;
    else note.textContent = '공용 카탈로그는 하루 한 번 새로 확인해요. 지금도 내려받을 수 있어요.';
  };

  /* 185차 — 항목 한 줄에서 별 버튼을 뺀 나머지 HTML 은 작품별로 한 번만 만들어 캐시한다
     (같은 작품이 여러 검색어에 걸려 다시 그려져도 esc·문자열 조립을 반복하지 않는다) */
  const rowHTML = (entry, cache) => {
    const { show, mine, latestRec = null } = entry;
    let parts = cache ? cache.get(show.id) : null;
    if (!parts) {
      const url = posterUrlFor(show);
      const bits = [show.venue, fmtPeriod(show)].filter(Boolean);
      const noEvents = !(Array.isArray(show.events) && show.events.length);
      const badges = showListBadgesHTML(show, latestRec);
      const titleText = `${show.title || ''}${show.subtitle ? ` ${show.subtitle}` : ''}`;
      parts = {
        pre: `<span class="sl-poster">${url ? `<img src="${esc(url)}" alt="" loading="lazy" decoding="async">` : '<span aria-hidden="true">🎭</span>'}</span>`
          + '<span class="sl-main"><span class="sl-title">'
          + `<span class="sl-title-name" title="${esc(titleText)}">${esc(show.title)}${show.subtitle ? ` <small>${esc(show.subtitle)}</small>` : ''}</span>`,
        post: `${badges}</span>`
          + `<span class="sl-sub">${esc(bits.join(' · ') || '정보 없음')}</span></span>`
          + `<span class="sl-side">${noEvents ? '<span class="sl-badge is-warn">⚠️ 이벤트 없음</span>' : ''}${mine ? `<span class="sl-badge">내 기록 ${mine}</span>` : (show.catalogSlug ? '<span class="sl-badge is-empty">공식 정보</span>' : '<span class="sl-badge is-empty">정보 없음</span>')}${show.catalogSlug ? '' : '<span class="sl-badge is-user">직접 등록</span>'}</span>`,
      };
      if (cache) cache.set(show.id, parts);
    }
    const on = favSet.has(show.id);
    const label = on ? '즐겨찾기 해제' : '즐겨찾기에 추가';
    const star = `<button type="button" class="sl-fav${on ? ' is-on' : ''}" data-act="fav-show" data-show-id="${esc(show.id)}" aria-pressed="${on ? 'true' : 'false'}" aria-label="${label}" title="${label}"><span class="sl-fav-star" aria-hidden="true">${on ? '★' : '☆'}</span></button>`;
    return `<div class="sl-row" role="button" tabindex="0" data-show="${esc(show.id)}">${parts.pre}${star}${parts.post}</div>`;
  };

  /* 즐겨찾기 화면용 항목 — 검색 인덱스(2,400여 편)를 만들지 않고 해당 작품만 골라 본다.
     내 기록이 있으면(보통 수십 건) 한 번만 순회해 showId 별 횟수·최근 회차를 모은다. */
  const favoriteEntries = () => {
    const recByShow = new Map();
    if (favIds.length && state.records.length) {
      const byId = new Map();
      for (const s of state.shows) if (s && s.id) byId.set(s.id, s);
      for (const rec of state.records) {
        if (!isMyRecord(rec)) continue;
        const id = rec.showId && byId.has(rec.showId) ? rec.showId : recordShowId(rec);
        if (!id) continue;
        const hit = recByShow.get(id);
        if (!hit) recByShow.set(id, { count: 1, latestRec: rec });
        else {
          hit.count += 1;
          if (myRecordSortKey(rec) > myRecordSortKey(hit.latestRec)) hit.latestRec = rec;
        }
      }
    }
    return favIds.map((id) => {
      const show = showById(id);
      if (!show) return null;
      const hit = recByShow.get(id);
      return { show, mine: hit ? hit.count : 0, latestRec: hit ? hit.latestRec : null };
    }).filter(Boolean);
  };

  let sig = '';
  let html = '';

  if (q) {
    /* ③ 검색 결과는 상위 40편부터 — 남은 작품은 '더 보기'로 40편씩 이어서 펼친다.
       185차 — 검색할 때만 인덱스를 만든다(빈 검색어 즐겨찾기 화면은 인덱스 없이 O(5)). */
    const idx = getShowListIndex();
    const rows = searchShowRows(q);
    const shown = rows.slice(0, showListShownLimit);
    const remain = rows.length - shown.length;
    /* ④ 마지막으로 그린 목록과 같은 결과(검색어·표시 수·즐겨찾기·작품 순서)면 DOM 을 다시 만들지 않는다 */
    sig = `q|${idx.version}|${q}|${rows.length}|${showListShownLimit}|${favSig}|${shown.map((r) => r.show.id).join(',')}`;
    if (list.dataset.renderSig === sig) { updateNote(); return; }
    html = shown.length
      ? shown.map((r) => rowHTML(r, idx.rowParts)).join('')
        + (remain > 0
          ? '<div class="sl-more">'
            + `<p class="sl-hint sl-hint-inline">검색 결과 ${rows.length.toLocaleString('ko-KR')}편 중 ${shown.length}편 표시 중<small>‘더 보기’를 누르면 ${SHOW_LIST_PAGE}편씩 더 보여요</small></p>`
            + `<button type="button" class="sl-more-btn" data-act="more-shows">더 보기 (남은 ${remain.toLocaleString('ko-KR')}편)</button>`
            + '</div>'
          : '')
      : `<p class="sp-empty">찾는 작품이 없어요. ${adminMode ? '<b>＋ 공연 직접 등록</b>' : '<b>📮 공연 등록 요청</b>'}으로 추가할 수 있어요.</p>`;
  } else {
    /* 185차 — 검색창이 비어 있으면 즐겨찾기한 작품(최대 5개)만 깔끔하게 보여 준다 */
    sig = `f|${favSig}|${state.shows.length}|${state.catalog.syncedAt || ''}`;
    if (list.dataset.renderSig === sig) { updateNote(); return; }
    const favEntries = favoriteEntries();
    if (favEntries.length) {
      html = `<p class="sl-section">⭐ 즐겨찾기한 작품 <small>${favEntries.length}/${MAX_FAVORITE_SHOWS}</small></p>`
        + favEntries.map((e) => rowHTML(e, null)).join('');
    } else {
      html = '<p class="sl-hint sl-fav-empty">자주 보는 작품 제목 옆 ☆를 눌러 즐겨찾기해 보세요 (최대 5개)'
        + `<small>검색창에 작품명·공연장을 입력하면 공용 공연정보 ${state.shows.length.toLocaleString('ko-KR')}편에서 찾아볼 수 있어요</small></p>`;
    }
  }

  list.innerHTML = html;
  list.dataset.renderSig = sig;
  updateNote();
}

/* ── 카탈로그 병합 ──────────────────────────────────────────────── */
/* 같은 작품이 둘로 남았으면(내역서로 먼저 등록한 작품 + 공용 카탈로그 작품) 하나로 합친다.
   기록·도장판이 걸린 쪽을 남기고 showId 를 그쪽으로 옮기므로 관극 기록은 그대로 남는다. */
async function consolidateShowsNow() {
  const counts = new Map();
  const bump = (id) => { if (id) counts.set(id, (counts.get(id) || 0) + 1); };
  for (const rec of state.records) bump(rec.showId);
  for (const board of state.stamps) bump(board.showId);
  const res = cat.consolidateShows(state.shows, { recordCount: (s) => counts.get(s.id) || 0 });
  if (!res.removed.length) return res;
  const now = new Date().toISOString();
  for (const show of res.merged) await db.put('shows', show);
  for (const link of res.links) {
    for (const rec of state.records.filter((r) => r.showId === link.from)) {
      await db.put('records', { ...rec, showId: link.to, showTitle: link.toTitle, updatedAt: now });
    }
    for (const board of state.stamps.filter((b) => b.showId === link.from)) {
      await db.put('stamps', { ...board, showId: link.to, showTitle: link.toTitle, updatedAt: now });
    }
    await db.remove('shows', link.from);
  }
  console.info('[카탈로그] 중복 작품 합침:', res.links.map((l) => `${l.fromTitle} → ${l.toTitle}`).join(', '));
  return res;
}

/* ── 공용 극장 좌석배치도 (1단계 자동 등록) ───────────────────────
   `catalog/venues.json` 을 읽어 두면 작품에 좌석도를 따로 적지 않아도
   작품의 공연장 이름·venueId 로 그 극장의 좌석배치도가 자동으로 붙는다.
   파일을 못 읽어도 앱은 `js/seatmap.js` 의 내장 배치도로 그대로 동작한다. */
async function loadVenues({ bust = false, quiet = true } = {}) {
  try {
    const data = await fetchVenues({ bust });
    state.venues = Array.isArray(data.venues) ? data.venues : [];
    setVenueCatalog(state.venues);
    return state.venues;
  } catch (err) {
    if (!quiet) console.info('극장 좌석배치도를 받지 못했습니다:', err && err.message);
    return state.venues;
  }
}

/* ── 171차 — 재관람·다관람 공지 색인 (catalog/revisit-cards.json) ──────
   재관람 카드·매니아 카드·다관람 혜택·도장판 공지 원문과 이미지를 작품별로
   따로 모아 둔 공용 파일이다. 도장판을 만들 때 그 작품의 공지 이미지·안내·
   출처 링크를 자동으로 채우는 데 쓴다. 못 읽어도 도장판 기능은 그대로 동작한다. */
async function loadRevisits({ bust = false, quiet = true } = {}) {
  try {
    const data = await cat.fetchRevisitCards({ bust });
    state.revisits = Array.isArray(data.shows) ? data.shows : [];
    return state.revisits;
  } catch (err) {
    if (!quiet) console.info('재관람 공지를 받지 못했습니다:', err && err.message);
    return state.revisits;
  }
}

/* `🔄 최신 정보 동기화` — 서비스워커·HTTP 캐시를 건너뛰고 공용 DB(작품 정보·
   극장 좌석배치도)를 새로 받아 화면(달력·회차·이벤트·좌석배치도)을 바로 갱신한다.
   **내 관극 기록·좌석·금액은 건드리지 않는다** — 공용 정보만 새로 받는다.
   v3 · 9차 — 메인 화면(달력)의 `#btnSyncMain` 과 작품 상세의 `[data-act="refresh"]`
   두 버튼이 같은 핸들러·진행 상태·토스트를 함께 쓴다. */
function refreshButtons() {
  return [$('#btnSyncMain'), els.showPageBody ? $('[data-act="refresh"]', els.showPageBody) : null]
    .filter(Boolean);
}
async function refreshLatest() {
  const btns = refreshButtons();
  if (btns.some((b) => b.disabled)) return null;
  btns.forEach((b) => {
    b.disabled = true;
    b.classList.add('is-busy');
    b.setAttribute('aria-busy', 'true');
  });
  try {
    const venues = await loadVenues({ bust: true, quiet: false });
    await loadRevisits({ bust: true, quiet: false });
    const result = await syncCatalog({ bust: true });
    /* 28차 수정 — 동기화하면서 저장된 이벤트의 중복도 함께 정리한다 */
    const cleaned = await dedupeAllStoredEvents();
    if (state.showPage) renderShowPage();
    renderAll();
    if (result && result.status === 'ok') {
      const bits = [`작품 ${Number(result.total || 0).toLocaleString('ko-KR')}편`];
      if (venues.length) bits.push(`극장 좌석도 ${venues.length}곳`);
      if (state.revisits.length) bits.push(`재관람 공지 ${state.revisits.length}작품`);
      if (cleaned.removed) bits.push(`중복 이벤트 ${cleaned.removed}건 정리`);
      toast(`최신 정보로 새로 고쳤어요 — ${bits.join(' · ')}`, '🔄');
    } else if (cleaned.removed) {
      toast(`최신 정보는 받지 못했지만 중복 이벤트 ${cleaned.removed}건을 정리했어요.`, '🧹');
    } else {
      toast('최신 정보를 받지 못했어요. 저장된 정보로 계속 볼 수 있어요.', '⚠️');
    }
    return result;
  } finally {
    /* 9차 — 화면을 다시 그리면 작품 상세 버튼은 새 노드가 되므로 그때마다 다시 찾는다 */
    refreshButtons().forEach((b) => {
      b.disabled = false;
      b.classList.remove('is-busy');
      b.removeAttribute('aria-busy');
    });
  }
}

/* ── 28차 수정 — 저장된 중복 이벤트 정리(저장까지) ─────────────────
   `🧹 중복 정리 (N)` 버튼 · `🔄 최신 정보 동기화` 가 부른다. 만든 배열이 원래와
   같으면 아무것도 쓰지 않는다(내 관극 기록·좌석·금액은 건드리지 않는다). */
async function dedupeShowEvents(show) {
  if (!show) return 0;
  const res = dedupeStoredShowEvents(show);
  if (!res.removed) return 0;
  await db.put('shows', { ...show, events: res.events, updatedAt: new Date().toISOString() });
  return res.removed;
}

async function dedupeAllStoredEvents() {
  let removed = 0;
  let shows = 0;
  for (const show of state.shows.slice()) {
    const n = await dedupeShowEvents(show);
    if (!n) continue;
    removed += n;
    shows += 1;
  }
  if (removed) {
    await loadAll();
    renderAll();
  }
  return { removed, shows };
}

/* `🧹 중복 정리 (N)` — 확인 없이 바로 합치고 달력을 다시 그린다 */
async function cleanShowEvents(show) {
  if (!show) return;
  const res = dedupeStoredShowEvents(show);
  if (!res.removed) {
    toast('중복 이벤트가 없어요.', '✅');
    return;
  }
  await db.put('shows', { ...show, events: res.events, updatedAt: new Date().toISOString() });
  await loadAll();
  renderAll();
  if (state.showPage) renderShowPage();
  toast(`중복 이벤트 ${res.removed}건을 정리했어요 — ${res.events.length}건만 남겼어요.`, '🧹');
}

async function syncCatalog({ manual = false, bust = false } = {}) {
  state.catalog = { ...state.catalog, status: 'loading', error: null };
  if (!els.overlay.hidden) renderShowListInto(els.modalBody);
  try {
    const data = await cat.fetchCatalog({ bust });
    const dedupe = await consolidateShowsNow();
    const base = dedupe.removed.length ? dedupe.shows : state.shows;
    const result = cat.mergeCatalog(base, data.shows);
    for (const show of result.changed) await db.put('shows', show);
    const syncedAt = new Date().toISOString();
    const joined = dedupe.removed.length;
    state.catalog = { status: 'ok', syncedAt, added: result.added, updated: result.updated, total: result.total, joined, error: null };
    await db.settingSet('catalog.lastSyncAt', syncedAt);
    if (result.changed.length || joined) { await loadAll(); renderAll(); }
    /* 131차 — 카탈로그를 새로 받았으면 검색 인덱스·내 기록 Map 캐시를 비우고 다시 그린다 */
    invalidateShowListCache();
    /* 목록 시트를 열어 둔 채 새로 고쳤다면 그 자리에서도 바로 갱신 */
    if (!els.overlay.hidden) renderShowListInto(els.modalBody);
    if (manual) {
      const tail = joined ? ` · 중복 작품 ${joined}개 하나로` : '';
      toast(result.changed.length || joined
        ? `공연정보를 새로 고쳤어요 — 새 작품 ${result.added} · 갱신 ${result.updated}${tail}`
        : '이미 최신 공연정보예요.', '🎭');
    }
    return state.catalog;
  } catch (err) {
    console.info('공용 카탈로그를 받지 못했습니다:', err && err.message);
    state.catalog = { ...state.catalog, status: 'error', error: (err && err.message) || '알 수 없는 오류' };
    if (manual) toast('공연정보를 받지 못했어요. 저장된 정보로 계속 쓸 수 있어요.', '⚠️');
    return state.catalog;
  }
}

/* ── 공지·캐스팅표 가져오기 (10차 수정) ──────────────────────────────
   공식 공지 캡처(무료 OCR)나 복사해 붙여넣은 글에서 이벤트·회차를 뽑아
   등록 폼을 채운다. 채운 값은 언제나 화면에서 확인·수정한 뒤 저장한다. */
const NOTICE_IMAGE_OPTS = { maxW: 1800, quality: 0.88, maxBytes: 1400000, minWidth: 1000, minQuality: 0.55 };
/* 55차 — 도장판 공지 이미지는 Gemini 판독·도장판 이미지 저장 둘 다에 쓰이므로 조금 더 줄여 올린다(느린 판독·큰 저장 방지) */
const STAMP_IMAGE_OPTS = { maxW: 1600, quality: 0.86, maxBytes: 900000, minWidth: 1000, minQuality: 0.6 };

function aiImportPanelHTML({ id, summary, lead, placeholder, rows = 4, imageLabel, parseLabel, open = false, link = true, linkLabel = '🔗 링크 불러오기' }) {
  return `
    <details class="ai-box" id="${id}"${open ? ' open' : ''}>
      <summary>${summary}</summary>
      <div class="ai-body">
        <button type="button" class="btn primary block ai-image" data-ai="image">${imageLabel}</button>
        <p class="ai-lead">${lead}</p>
        ${link ? `<div class="ai-link">
          <input type="url" class="ai-link-input" id="${id}Link" inputmode="url" autocomplete="off" spellcheck="false" placeholder="공지 링크 (https://x.com/…)" aria-label="공지 링크">
          <button type="button" class="btn soft sm" data-ai="link">${linkLabel}</button>
        </div>` : ''}
        <textarea class="ai-text" id="${id}Text" rows="${rows}" spellcheck="false" placeholder="${esc(placeholder)}"></textarea>
        <div class="ai-actions">
          <button type="button" class="btn soft sm" data-ai="parse">${parseLabel}</button>
        </div>
        <p class="ai-status" data-ai="status" hidden></p>
        <div class="ai-hint" data-ai="hint" hidden></div>
        <div class="ai-extra" data-ai="extra"></div>
      </div>
    </details>`;
}

function aiParts(root, id) {
  return {
    box: $(`#${id}`, root),
    text: $(`#${id}Text`, root),
    link: $(`#${id}Link`, root),
    status: $(`[data-ai="status"]`, root),
    hint: $(`[data-ai="hint"]`, root),
    extra: $(`[data-ai="extra"]`, root),
  };
}

function setAiStatus(statusEl, kind, message) {
  if (!statusEl) return;
  statusEl.hidden = !message;
  statusEl.className = `ai-status ${kind || ''}`.trim();
  statusEl.textContent = message || '';
}

/* ── 다른 작품 공지 차단 (17차) ─────
   공지가 이 작품 것이 아닐 수 있으면 폼 칸을 **하나도 건드리지 않고**
   무엇이 걸렸는지 + `그래도 채우기` 버튼만 띄운다. */
function showNoticeBlock(parts, check, { parsed = null, label = '그래도 채우기' } = {}) {
  if (!parts) return;
  setAiStatus(parts.status, 'fail', (check && check.message) || '이 공지가 이 작품 것이 맞는지 확인해 주세요.');
  if (!parts.extra) return;
  const bits = [];
  if (parsed && parsed.title) bits.push(`읽은 이름: ${parsed.title}`);
  if (parsed && parsed.dateStart) {
    const from = fmtDateDot(parsed.dateStart) || parsed.dateStart;
    const to = parsed.dateEnd && parsed.dateEnd !== parsed.dateStart ? (fmtDateDot(parsed.dateEnd) || parsed.dateEnd) : '';
    bits.push(`읽은 날짜: ${from}${to ? ` ~ ${to}` : ''}`);
  }
  parts.extra.innerHTML = `<div class="ai-block">
      ${bits.length ? `<p class="ai-block-read">${esc(bits.join(' · '))}</p>` : ''}
      <button type="button" class="btn danger-soft sm block" data-ai="force">${esc(label)}</button>
    </div>`;
}

function clearNoticeBlock(parts) {
  if (parts && parts.extra) parts.extra.innerHTML = '';
}

async function ocrKeyNow() {
  return state.settings['ocr.key'] || await db.settingGet('ocr.key', '');
}

/* 키가 없으면 기존 무료 키 튜토리얼을 띄우고, 저장됐는지 다시 확인한다. */
async function ocrKeyForImport() {
  let key = await ocrKeyNow();
  if (key) return key;
  const seen = await db.settingGet('ocr.tutorialSeen', false);
  if (!seen) await askOcrKey({ skipLabel: '건너뛰고 글 붙여넣기' });
  return ocrKeyNow();
}

/* 공지 이미지 → 글.
   55차 — 중계 서버(Gemini 비전)가 연결돼 있으면 **서버 판독을 먼저** 쓰고, 서버가 없거나
   실패했을 때만 OCR.space(무료 개인 키)로 넘어간다. 재관람 카드처럼 글자가 큼직한
   안내 이미지는 비전이 더 정확하고, 사용자가 따로 OCR 키를 넣지 않아도 된다. */
async function readNoticeImage({ statusEl, textEl, show = null }) {
  const blob = await pickImageFile(NOTICE_IMAGE_OPTS);
  if (!blob) return '';

  const worker = workerUrlNow();
  if (worker) {
    setAiStatus(statusEl, 'loading', '⏳ 중계 서버(Gemini)가 공지 이미지를 읽는 중… (10~20초)');
    try {
      const imageBase64 = await blobDataUrl(blob);
      const data = await workerFetch(worker, {
        method: 'POST',
        payload: {
          mode: 'analyze',
          showTitle: (show && show.title) || '',
          officialLinks: [],
          noticeUrl: '',
          text: '',
          imageBase64,
          periodStart: (show && show.periodStart) || '',
          periodEnd: (show && show.periodEnd) || '',
          castNames: show ? showCastNames(show) : [],
        },
      });
      const got = noticeTextFromWorker(data);
      if (got) {
        if (textEl) textEl.value = got;
        return got;
      }
      setAiStatus(statusEl, 'fail', (data && data.error) || '중계 서버가 이미지에서 글자를 찾지 못했어요.');
    } catch (err) {
      console.warn('[notice image · worker]', err);
      setAiStatus(statusEl, 'fail', `중계 서버 판독에 실패했어요(${(err && err.message) || '오류'}). OCR 키로 다시 시도해요.`);
    }
  }

  const key = await ocrKeyForImport();
  if (!key) {
    setAiStatus(statusEl, 'fail', '중계 서버도 OCR 키도 없어 이미지를 읽지 못했어요. 공지 글을 복사해 붙여넣고 [자동 읽기]를 눌러 주세요. (OCR 키는 ⚙️ 설정에서 넣을 수 있어요.)');
    return '';
  }
  setAiStatus(statusEl, 'loading', '⏳ 사진에서 글자를 읽는 중… 공지가 길면 10초쯤 걸려요.');
  try {
    const raw = await ocrSpaceParse(blob, key);
    const got = String(raw || '').trim();
    if (!got) {
      setAiStatus(statusEl, 'fail', '사진에서 글자를 찾지 못했어요. 더 밝게 찍거나 공지 글을 붙여넣어 주세요.');
      return '';
    }
    if (textEl) textEl.value = got;
    return got;
  } catch (err) {
    console.warn('[OCR]', err);
    setAiStatus(statusEl, 'fail', ocrErrorMessage(err));
    return '';
  }
}

/* 중계 서버 응답 → 공지 글. 비전이 옮긴 줄(55차 `visionText`)을 먼저 쓰고, 없으면
   읽은 이벤트·회차를 사람이 읽는 형태로 이어 붙인다(글자 파서가 날짜·회차를 다시 맞춘다). */
function noticeTextFromWorker(data) {
  const vt = String((data && data.visionText) || '').trim();
  if (vt) return vt;
  const lines = [];
  const raw = String((data && data.rawText) || '').trim();
  if (raw) lines.push(raw.slice(0, 3000));
  const dot = (iso) => (fmtDateDot(String(iso || '').slice(0, 10)) || String(iso || ''));
  for (const ev of (data && Array.isArray(data.events) ? data.events : [])) {
    const when = ev.dateStart
      ? (ev.dateEnd && ev.dateEnd !== ev.dateStart ? `${dot(ev.dateStart)}~${dot(ev.dateEnd)}` : dot(ev.dateStart))
      : '';
    const line = [ev.title, when, ev.timeText, ev.place, ev.desc].filter(Boolean).join(' · ');
    if (line) lines.push(line);
  }
  return lines.join('\n').trim().slice(0, 4000);
}

/* ── 공지 링크 읽기 (11차 · 13차 확장) ──────────────────────────────
   X(트위터) 공지는 공개 JSON API 로 **본문 + 첨부 이미지 주소**까지 받는다.
     · fxtwitter `api.fxtwitter.com/i/status/{id}`   — 1순위(이미지 원본 주소)
     · vxtwitter `api.vxtwitter.com/i/status/{id}`   — 2순위(같은 모양으로 맞춰 읽음)
   둘 다 CORS `*` 로 열려 있고 로그인·키가 필요 없다(2026-12-14 실측).
   트윗 주소의 숫자 id 만 쓰므로 사용자 이름·내 계정 정보는 어디로도 나가지 않는다.
   둘 다 실패하면 oembed(`publish.twitter.com/oembed`)로 본문 글자만 읽는다.
   인스타그램·예매처처럼 링크를 직접 읽을 수 없는 곳은 원문 링크 칸만 채우고
   “공지 캡처를 올리거나 글을 붙여넣어 달라”고 안내한다. */
const NOTICE_LINK_TIMEOUT = 12000;
/* OCR 호출을 아끼려고 공지 이미지는 앞 3장까지만 읽는다(무료 키는 월 25,000회) */
const NOTICE_MAX_IMAGES = 3;

/* 붙여넣은 링크 → { kind: 'x' | 'other' | 'x-profile' | 'empty' | 'invalid' } */
function parseNoticeLink(raw) {
  const text = String(raw || '').trim();
  if (!text) return { kind: 'empty' };
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch (_) {
    return { kind: 'invalid' };
  }
  if (!/^https?:$/.test(url.protocol) || !url.hostname.includes('.')) return { kind: 'invalid' };
  const host = url.hostname.toLowerCase().replace(/^(www|mobile)\./, '');
  if (host === 'x.com' || host === 'twitter.com') {
    const hit = url.pathname.match(/\/status(?:es)?\/(\d+)/);
    if (!hit) return { kind: 'x-profile', url: url.href, host };
    return { kind: 'x', id: hit[1], url: `https://x.com/i/status/${hit[1]}`, original: url.href, host };
  }
  return { kind: 'other', url: url.href, host };
}

const HTML_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…',
  mdash: '—', ndash: '–', middot: '·', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
};

function decodeHtmlEntities(text) {
  return String(text || '').replace(/&(#[\d]+|#x[0-9a-f]+|[a-z]+);/gi, (all, code) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return Number.isFinite(n) ? String.fromCodePoint(n) : all;
    }
    const hit = HTML_ENTITIES[code.toLowerCase()];
    return hit != null ? hit : all;
  });
}

/* oembed 의 blockquote HTML → 공지 글자. 사진·짧은 링크·해시태그 링크는 뺀다. */
function tweetHtmlToText(html) {
  const block = String(html || '');
  const body = (block.match(/<p[^>]*>([\s\S]*?)<\/p>/i) || [null, block])[1];
  const text = body
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (all, href, label) => {
      if (/pic\.twitter\.com|\/\/t\.co\//i.test(href) || /\/hashtag\//i.test(href)) return '';
      return label;
    })
    .replace(/<[^>]+>/g, '');
  return decodeHtmlEntities(text)
    .replace(/pic\.twitter\.com\/\S+/gi, '')
    .replace(/\s*—\s*[^\n]{0,80}\(@[^)]*\)[^\n]*$/m, '')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/* X 이미지 주소는 `?name=orig`(원본 크기)로 받아야 OCR 이 잘 읽는다 */
function xImageUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (/^https:\/\/pbs\.twimg\.com\/media\//i.test(raw) && !/[?&]name=/.test(raw)) return `${raw}?name=orig`;
  return raw;
}

/* fxtwitter 응답(`{ tweet: { text, author, media } }`) → { text, author, images } */
function describeFxTweet(payload) {
  const tweet = payload && payload.tweet;
  if (!tweet) return null;
  const media = tweet.media || {};
  const photos = Array.isArray(media.photos)
    ? media.photos
    : (Array.isArray(media.all) ? media.all : []).filter((m) => m && (m.type === 'photo' || m.type === 'image'));
  const images = photos
    .map((p) => ({ url: xImageUrl(p && p.url), width: (p && p.width) || null, height: (p && p.height) || null }))
    .filter((p) => p.url);
  return {
    text: String(tweet.text || tweet.raw_text || '').trim(),
    author: (tweet.author && (tweet.author.name || tweet.author.screen_name)) || '',
    images,
  };
}

/* vxtwitter 응답(`{ text, media_extended[] }`) → 같은 모양 */
function describeVxTweet(payload) {
  if (!payload || (!payload.text && !payload.media_extended && !payload.mediaURLs)) return null;
  const list = Array.isArray(payload.media_extended) && payload.media_extended.length
    ? payload.media_extended
    : (payload.mediaURLs || []).map((url) => ({ url }));
  const images = list
    .filter((m) => m && (!m.type || m.type === 'image' || m.type === 'photo'))
    .map((m) => ({
      url: xImageUrl(m.url),
      width: (m.size && m.size.width) || null,
      height: (m.size && m.size.height) || null,
    }))
    .filter((m) => m.url);
  return {
    text: String(payload.text || '').trim(),
    author: payload.user_name || payload.user_screen_name || '',
    images,
  };
}

/* 공개 X JSON API — 앞에서부터 차례로 시도하고, 모두 실패하면 oembed 로 내려간다.
   주소에 트윗 **id 만** 넣는다(작성자 이름·검색어 없음). */
const NOTICE_X_APIS = [
  { name: 'fxtwitter', endpoint: (info) => `https://api.fxtwitter.com/i/status/${info.id}`, describe: describeFxTweet },
  { name: 'vxtwitter', endpoint: (info) => `https://api.vxtwitter.com/i/status/${info.id}`, describe: describeVxTweet },
];

async function fetchJsonWithTimeout(url, timeout = NOTICE_LINK_TIMEOUT) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeout) : null;
  try {
    const res = await fetch(url, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function fetchNoticeFromLink(info) {
  let lastErr = null;
  for (const api of NOTICE_X_APIS) {
    try {
      const got = api.describe(await fetchJsonWithTimeout(api.endpoint(info)));
      if (got && (got.text || got.images.length)) return { ...got, source: api.name };
    } catch (err) {
      lastErr = err;
      console.info(`[notice-link] ${api.name} 실패:`, err && err.message);
    }
  }
  /* 마지막 — oembed(본문 글자만, 이미지 없음) */
  try {
    const data = await fetchJsonWithTimeout(`https://publish.twitter.com/oembed?url=${encodeURIComponent(info.url)}&omit_script=1&dnt=true&lang=ko`);
    return { text: tweetHtmlToText(data && data.html), author: (data && data.author_name) || '', images: [], source: 'oembed' };
  } catch (err) {
    throw lastErr || err;
  }
}

/* OCR.space — 이미지 **주소**를 그대로 넘긴다(`parse/imageurl`).
   pbs.twimg.com 은 브라우저 CORS 를 막아 두어 직접 내려받을 수 없지만,
   OCR 서버가 대신 받아 읽으므로 사진을 저장·재업로드하지 않아도 된다. */
async function ocrSpaceParseUrl(imageUrl, key) {
  if (!imageUrl) throw new Error('이미지 주소가 없어요.');
  const params = new URLSearchParams({
    apikey: key,
    url: imageUrl,
    language: 'kor',
    isOverlayRequired: 'false',
    detectOrientation: 'true',
    scale: 'true',
    OCREngine: '2',
    isTable: 'true',
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  let res;
  try {
    res = await fetch(`https://api.ocr.space/parse/imageurl?${params.toString()}`, { cache: 'no-store', signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
  return readOcrResponse(res);
}

/* 공지 이미지 여러 장 → 글자. 한 장씩 차례로 읽어 무료 키 한도를 아끼고,
   한 장이 실패해도 나머지는 계속 읽는다. 키 오류면 그 자리에서 멈춘다. */
async function ocrNoticeImages(images, { key, statusEl } = {}) {
  const list = (images || []).slice(0, NOTICE_MAX_IMAGES);
  const texts = [];
  const failed = [];
  let keyError = null;
  for (let i = 0; i < list.length; i += 1) {
    if (statusEl) setAiStatus(statusEl, 'loading', `⏳ 공지 이미지 ${i + 1}/${list.length}장에서 글자를 읽는 중…`);
    try {
      const got = String((await ocrSpaceParseUrl(list[i].url, key)) || '').trim();
      if (got) texts.push(got);
      else failed.push(i + 1);
    } catch (err) {
      console.warn('[notice-image-ocr]', err);
      failed.push(i + 1);
      if (/apikey|api\s*key|unauthor|invalid|forbidden|40[13]|E5\d\d|한도|429/i.test(String((err && err.message) || ''))) {
        keyError = err;
        break;
      }
    }
  }
  return { text: texts.join('\n\n'), read: texts.length, total: list.length, failed, keyError };
}

/* 본문 글 + 이미지 OCR 글을 한 덩어리로 — 파서는 위에서부터 읽으므로 본문이 먼저 */
function joinNoticeTexts(baseText, ocrText) {
  return [String(baseText || '').trim(), String(ocrText || '').trim()].filter(Boolean).join('\n\n');
}

/* 이미지까지 읽었으면 채운 결과 안내 뒤에 덧붙인다 */
function noteNoticeImages(statusEl, ocr) {
  if (!statusEl || !ocr || !ocr.total) return;
  const bits = [];
  if (ocr.read) bits.push(`📎 공지 이미지 ${ocr.read}장 읽음`);
  if (ocr.failed && ocr.failed.length) bits.push(`이미지 ${ocr.failed.length}장은 읽지 못했어요`);
  if (!bits.length) return;
  statusEl.textContent = `${statusEl.textContent} · ${bits.join(' · ')}`;
}

async function readNoticeLink({ statusEl, textEl, linkEl }) {
  const info = parseNoticeLink(linkEl ? linkEl.value : '');
  if (info.kind === 'empty') {
    setAiStatus(statusEl, 'fail', '공지 링크를 먼저 넣어 주세요.');
    return null;
  }
  if (info.kind === 'invalid') {
    setAiStatus(statusEl, 'fail', '링크 주소를 확인해 주세요. https:// 로 시작하는 주소를 넣어야 해요.');
    return null;
  }
  if (info.kind === 'x-profile') {
    setAiStatus(statusEl, 'fail', 'X 게시물 주소가 아니에요. 공지 게시물(/status/숫자) 링크를 넣어 주세요.');
    return { ok: false, url: '', text: '', reason: 'not-post' };
  }
  if (info.kind !== 'x') {
    setAiStatus(statusEl, 'fail', '링크 내용을 직접 읽을 수 없는 사이트예요. 공지 캡처를 올리거나 글을 복사해 붙여넣어 주세요.');
    return { ok: false, url: info.url, text: '', reason: 'not-readable' };
  }
  setAiStatus(statusEl, 'loading', '⏳ 공지 링크에서 글과 첨부 이미지를 찾는 중…');
  try {
    const got = await fetchNoticeFromLink(info);
    const images = got.images || [];
    if (!got.text && !images.length) {
      setAiStatus(statusEl, 'fail', '링크에서 글자도 이미지도 찾지 못했어요. 공지 캡처를 올리거나 글을 복사해 붙여넣어 주세요.');
      return { ok: false, url: info.url, text: '', images: [], reason: 'empty' };
    }
    if (textEl && got.text) textEl.value = got.text;
    return { ok: true, url: info.url, text: got.text, author: got.author, images, source: got.source };
  } catch (err) {
    console.warn('[notice-link]', err);
    const why = err && err.name === 'AbortError' ? '링크를 읽는 데 시간이 너무 오래 걸렸어요' : '링크를 읽지 못했어요';
    setAiStatus(statusEl, 'fail', `${why}. 공지 캡처를 올리거나 글을 복사해 붙여넣어 주세요.`);
    return { ok: false, url: info.url, text: '', images: [], reason: 'error' };
  }
}

/* ── 공지 이미지까지 자동으로 (13차) ───────────────────────────────
   키가 없으면 본문 글자만 먼저 넘기고, 공지 이미지가 몇 장인지 알리며 키 입력으로
   이어 준다. 키를 넣으면 그 이미지를 그 자리에서 읽어 같은 폼에 마저 채운다. */
function noticeKeyHintHTML({ total, shown, images = [] }) {
  const tail = total > shown ? ` (앞 ${shown}장까지)` : '';
  return `${noticeThumbsHTML(images)}
    <p class="ai-note">📎 공지에 이미지 <b>${total}장</b>${tail}이 있어요. 이미지 속 글자까지 자동으로 채우려면 <b>무료 OCR 키</b>가 필요해요 — 키는 이 기기에만 저장됩니다.</p>
    <button type="button" class="btn soft sm block" data-ai="ocr-image">🔑 무료 OCR 키 넣고 이미지까지 읽기</button>`;
}

function showNoticeKeyHint(parts, info) {
  if (!parts.hint) return;
  parts.hint.hidden = false;
  parts.hint.innerHTML = noticeKeyHintHTML(info);
}

function hideNoticeKeyHint(parts) {
  if (!parts.hint) return;
  parts.hint.hidden = true;
  parts.hint.innerHTML = '';
}

/* 공지 이미지 미리보기 — 읽은 이미지를 눈으로 확인할 수 있게 */
function noticeThumbsHTML(images) {
  const list = (images || []).slice(0, NOTICE_MAX_IMAGES);
  if (!list.length) return '';
  return `<div class="ai-thumbs">${list.map((im, i) => `<a href="${esc(im.url)}" target="_blank" rel="noopener noreferrer" title="공지 이미지 ${i + 1} 원본 열기"><img src="${esc(im.url)}" alt="공지 이미지 ${i + 1}" loading="lazy"></a>`).join('')}</div>`;
}

/* 이미지까지 읽었을 때 — 읽은 이미지를 보여 준다(키 안내 없이) */
function showNoticeThumbs(parts, { images = [] } = {}) {
  if (!parts.hint || !images.length) return;
  parts.hint.hidden = false;
  parts.hint.innerHTML = noticeThumbsHTML(images);
}

/* 키를 넣은 뒤 미뤄 둔 공지 이미지를 마저 읽어 apply 로 넘긴다. */
async function readPendingNoticeImages({ parts, pending, apply }) {
  if (!pending || !pending.images.length) return;
  const okKey = await askOcrKey({ skipLabel: '건너뛰고 직접 입력' });
  const key = okKey ? await ocrKeyNow() : '';
  if (!key) { setAiStatus(parts.status, 'loading', '본문 글자만 채웠어요. 공지 이미지는 직접 확인해 주세요.'); return; }
  const ocr = await ocrNoticeImages(pending.images, { key, statusEl: parts.status });
  if (ocr.keyError) {
    setAiStatus(parts.status, 'fail', ocrErrorMessage(ocr.keyError));
    return;
  }
  const combined = joinNoticeTexts(pending.text, ocr.text);
  if (parts.text) parts.text.value = combined;
  hideNoticeKeyHint(parts);
  const heldUrl = pending.url || '';
  pending.images = [];
  apply(combined, { images: ocr, thumbs: pending.thumbs || [], url: heldUrl });
}

/* 공지 글 → 이벤트 폼. 이미 적은 값은 덮지 않고, 무엇을 채웠는지 알린다.
   `autoValues` 는 **아까 우리가 자동으로 채운 칸**의 지도 — 그 칸은 사람이 적은 값이
   아니므로 이미지 OCR 결과가 더 좋은 값일 때 덮어쓴다(13차). */
function applyNoticeToEventForm(root, show, text, { autoValues = null, url = '', force = false } = {}) {
  const parts = aiParts(root, 'evImport');
  const { status } = parts;
  if (!String(text || '').trim()) {
    setAiStatus(status, 'fail', '공지 글을 먼저 붙여넣어 주세요.');
    return null;
  }
  const parsed = parseEventNoticeText(text, {
    periodStart: show.periodStart,
    periodEnd: show.periodEnd,
    today: todayISO(),
    venue: show.venue,
  });
  /* 17차 — 다른 작품 공지·공연 기간 밖이면 폼을 덮어쓰지 않고 확인부터 받는다 */
  const check = validateNoticeForShow(text, show, {
    url: url || parsed.url,
    catalogShows: state.shows,
    dates: [parsed.dateStart, parsed.dateEnd].filter(Boolean),
  });
  if (check.level === 'block' && !force) {
    showNoticeBlock(parts, check, { parsed, label: '그래도 채우기' });
    return { parsed, check, filled: [], kept: [], autoValues: autoValues || {}, blocked: true };
  }
  clearNoticeBlock(parts);
  const filled = [];
  const kept = [];
  const prevAuto = autoValues || {};
  const mine = {};
  const put = (sel, value, label, { overwrite = false } = {}) => {
    if (!value) return;
    const el = $(sel, root);
    if (!el) return;
    const ours = prevAuto[sel] != null && prevAuto[sel] === el.value;
    if (el.value && el.value !== value && !overwrite && !ours) { if (!kept.includes(label)) kept.push(label); return; }
    el.value = value;
    mine[sel] = value;
    if (!filled.includes(label)) filled.push(label);
    return el;
  };
  put('#eTitle', parsed.title, '이름');
  /* 시작일은 오늘 날짜로 미리 채워 둔 값이라, 공지에서 찾은 날짜가 있으면 바꿔 준다 */
  const fromEl = $('#eFrom', root);
  const fromIsPrefill = fromEl && fromEl.value === todayISO();
  put('#eFrom', parsed.dateStart, '시작일', { overwrite: fromIsPrefill });
  if (parsed.dateEnd) put('#eTo', parsed.dateEnd, '종료일');
  put('#eWhen', parsed.timeText, '시간');
  const placeEl = $('#ePlace', root);
  const placeIsPrefill = !placeEl.value || placeEl.value === (show.venue || '');
  const placed = put('#ePlace', parsed.place, '장소', { overwrite: placeIsPrefill });
  if (placed && parsed.place) { const hint = $('#ePlaceHint', root); if (hint) hint.hidden = false; }
  put('#eDesc', parsed.desc, '설명');
  put('#eUrl', parsed.url || url, '원문 링크');

  const bits = [];
  if (filled.length) bits.push(`${filled.join(' · ')} 채웠어요`);
  if (kept.length) bits.push(`${kept.join(' · ')}은(는) 이미 적은 값을 그대로 뒀어요`);
  if (parsed.warnings.length) bits.push(parsed.warnings.join(' '));
  if (check.level === 'warn' && check.message) bits.push(check.message);
  setAiStatus(status, check.level === 'warn' ? 'warn' : (filled.length ? 'done' : 'fail'),
    bits.join(' · ') || '채울 항목을 찾지 못했어요. 직접 적어 주세요.');
  if (filled.length) {
    toast(`${filled.join('·')} 자동 입력 — 화면에서 확인해 주세요.`, '📋');
    const first = $('#eTitle', root);
    if (first) { try { first.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (_) { /* noop */ } }
  }
  return { parsed, check, filled, kept, autoValues: mine, blocked: false };
}

function bindNoticeImport({ bodyEl, show }) {
  const parts = aiParts(bodyEl, 'evImport');
  if (!parts.box) return;
  let autoValues = {};                            // 우리가 자동으로 채운 칸(사람이 고친 칸은 아님)
  let pending = { images: [], text: '', thumbs: [], url: '' };  // 키가 없어 미뤄 둔 공지 이미지
  let blocked = null;                             // 다른 작품 공지로 막아 둔 글 (그래도 채우기용)
  let busy = false;

  const applyEvent = (text, { images = null, thumbs = null, force: forced = false, url = '' } = {}) => {
    const res = applyNoticeToEventForm(bodyEl, show, text, { autoValues, force: forced, url });
    if (res && res.blocked) { blocked = { text, url }; return res; }
    if (res && res.autoValues) autoValues = res.autoValues;
    blocked = null;
    if (images) noteNoticeImages(parts.status, images);
    if (thumbs && thumbs.length) showNoticeThumbs(parts, { images: thumbs, ocr: images });
    return res;
  };

  /* 공지 링크 → 본문 + (키가 있으면) 첨부 이미지까지 읽어 채운다 */
  const importFromLink = async () => {
    const got = await readNoticeLink({ statusEl: parts.status, textEl: parts.text, linkEl: parts.link });
    if (!got) return;
    if (!got.ok) {
      const urlEl = $('#eUrl', bodyEl);
      if (urlEl && got.url) urlEl.value = got.url;
      return;
    }
    const images = got.images || [];
    const hasText = !!String(got.text || '').trim();
    if (!images.length) { applyEvent(got.text, { url: got.url }); return; }
    const key = await ocrKeyNow();
    if (!key) {
      pending = { images, text: got.text, thumbs: images, url: got.url };
      if (hasText) applyEvent(got.text, { url: got.url });
      else setAiStatus(parts.status, 'loading', `공지에 이미지 ${images.length}장만 있어요. 이미지 속 글자를 읽어 채우려면 무료 OCR 키가 필요해요.`);
      showNoticeKeyHint(parts, { total: images.length, shown: Math.min(images.length, NOTICE_MAX_IMAGES), images });
      /* 무료 키를 아직 본 적 없는 사용자면 그자리에서 키 입력으로 이어 준다 */
      if (!(await db.settingGet('ocr.tutorialSeen', false))) {
        await readPendingNoticeImages({ parts, pending, apply: applyEvent });
      }
      return;
    }
    const ocr = await ocrNoticeImages(images, { key, statusEl: parts.status });
    if (ocr.keyError) {
      if (hasText) applyEvent(got.text, { url: got.url });
      noteNoticeImages(parts.status, ocr);
      pending = { images, text: got.text, thumbs: images, url: got.url };
      showNoticeKeyHint(parts, { total: images.length, shown: Math.min(images.length, NOTICE_MAX_IMAGES), images });
      return;
    }
    const combined = joinNoticeTexts(got.text, ocr.text);
    if (parts.text) parts.text.value = combined;
    applyEvent(combined, { images: ocr, thumbs: images, url: got.url });
  };

  parts.box.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-ai]');
    if (!btn || btn.tagName === 'SUMMARY') return;
    if (busy && (btn.dataset.ai === 'link' || btn.dataset.ai === 'ocr-image' || btn.dataset.ai === 'force')) return;
    try {
      if (btn.dataset.ai === 'force') {
        if (!blocked) return;
        busy = true;
        const held = blocked;
        applyEvent(held.text, { force: true, url: held.url });
        return;
      }
      if (btn.dataset.ai === 'link') {
        busy = true;
        await importFromLink();
        return;
      }
      if (btn.dataset.ai === 'ocr-image') {
        busy = true;
        await readPendingNoticeImages({ parts, pending, apply: applyEvent });
        return;
      }
      if (btn.dataset.ai === 'image') {
        const got = await readNoticeImage({ statusEl: parts.status, textEl: parts.text, show });
        if (got) applyEvent(got);
        return;
      }
      if (btn.dataset.ai === 'parse') applyEvent(parts.text ? parts.text.value : '');
    } finally {
      busy = false;
    }
  });
}

/* ── 회차 일괄 등록: 캐스팅표 OCR / 스케줄 글 ──────────────────────── */
function noticeImportPanelHTML() {
  return aiImportPanelHTML({
    id: 'evImport',
    summary: '📷 공지 이미지 OCR · 🔗 공지 링크 · 📋 글 붙여넣기',
    lead: '공지 캡처를 올리면 <b>이름·기간·시간·장소</b>를 찾아 채워요. X 공지 <b>링크</b>를 넣으면 첨부 이미지까지 찾아 글자를 읽어요. 저장 전에 화면에서 확인해 주세요.',
    placeholder: '[이벤트] 커튼콜 위크 · 포토카드 증정 - 12/15(화)~12/20(일)\n장소: 대학로 TOM 1관 1층 로비',
    rows: 4,
    imageLabel: '📷 공지 이미지로 자동 채우기',
    parseLabel: '📋 붙여넣은 글 자동 읽기',
    open: true,
  });
}
function perfBulkPanelHTML() {
  return aiImportPanelHTML({
    id: 'pfBulk',
    summary: '📷 캐스팅표 OCR · 🔗 공지 링크 · 📋 스케줄 글 일괄 등록',
    lead: '공식 캐스팅표·공지 캡처를 올리면 회차를 한 번에 찾아요. X 공지 <b>링크</b>를 넣으면 첨부 이미지까지 읽어요. <b>미리보기에서 회차를 골라</b> 등록하세요.',
    placeholder: '12/15(화) 20:00 원종환, 박민성, 이진우\n12/16(수) 15:00 박유덕, 김지철, 이세헌\n…',
    rows: 5,
    imageLabel: '📷 공지 이미지로 자동 채우기',
    parseLabel: '📋 미리보기 만들기',
    open: true,
  });
}

function bindPerfBulk({ bodyEl, footEl, show }) {
  const parts = aiParts(bodyEl, 'pfBulk');
  const bulkBtn = footEl.querySelector('[data-act="bulk"]');
  if (!parts.box || !bulkBtn) return;
  let rows = [];
  /* 31차 — 캐스팅표에서 읽은 배역·배우 (등록 시 작품 정보에 함께 저장) */
  let rolesFromTable = { roles: [], castRoles: {} };

  const existingOf = () => new Map((show.performances || []).map((p) => [`${p.date}|${normTime(p.time)}`, p]));
  const syncFoot = () => {
    const picked = rows.filter((r) => r.checked).length;
    if (!rows.length) { bulkBtn.hidden = true; bulkBtn.textContent = '한 번에 등록'; return; }
    bulkBtn.hidden = false;
    bulkBtn.disabled = picked === 0;
    bulkBtn.textContent = `${picked}회차 한 번에 등록`;
  };

  const renderPreview = (parsed, check = null) => {
    if (parsed && parsed.roles && parsed.roles.length) rolesFromTable = { roles: parsed.roles, castRoles: parsed.castRoles || {} };
    const existing = existingOf();
    const roles = Array.isArray(show.roles) ? show.roles : [];
    const roleMap = castRolesOf(show);
    rows = parsed.rows.map((r) => {
      const dup = existing.get(`${r.date}|${r.time}`);
      return { ...r, cast: orderCastByRole(r.cast, { roles, castRoles: roleMap }), dup: !!dup, checked: !dup };
    });
    const unmatchedAll = [];
    rows.forEach((r) => r.unmatched.forEach((n) => { if (!unmatchedAll.includes(n)) unmatchedAll.push(n); }));
    parts.extra.innerHTML = rows.length ? `
      <div class="ai-prev" id="pfPrev">
        <div class="ai-prev-head"><b>${rows.length}회차</b><span>체크한 회차만 등록해요 · 이미 있는 회차는 기본으로 건너뜁니다</span></div>
        ${rows.map((r, i) => {
          const d = parseISO(r.date);
          const when = `${fmtDateDot(r.date)}${d ? `(${WEEKDAYS[d.getDay()]})` : ''} ${r.time}`;
          return `<label class="ai-row${r.dup ? ' is-dup' : ''}${r.checked ? '' : ' off'}">
            <input type="checkbox" data-airow="${i}"${r.checked ? ' checked' : ''}>
            <span class="ai-row-main">
              <b>${esc(when)}</b>
              <span class="ai-row-cast">${esc(r.cast.join(' · ') || '출연진 미확인')}</span>
              ${r.unmatched.length ? `<span class="ai-warn">사전에 없는 이름: ${esc(r.unmatched.join(', '))}</span>` : ''}
            </span>
            ${r.dup ? '<span class="ai-tag">이미 있음 · 대체</span>' : ''}
          </label>`;
        }).join('')}
        ${unmatchedAll.length ? `<p class="ai-note">작품 출연진 목록에 없는 이름이 있어요(${esc(unmatchedAll.join(', '))}). 그대로 등록해도 되지만 오타인지 확인해 주세요.</p>` : ''}
        ${parsed.warnings.length ? `<p class="ai-note warn">${esc(parsed.warnings.join(' '))}</p>` : ''}
      </div>` : '';
    parts.extra.querySelectorAll('[data-airow]').forEach((box) => {
      box.addEventListener('change', () => {
        const i = Number(box.dataset.airow);
        if (!rows[i]) return;
        rows[i].checked = box.checked;
        const label = box.closest('.ai-row');
        if (label) label.classList.toggle('off', !box.checked);
        syncFoot();
      });
    });
    syncFoot();
    const warn = check && check.level === 'warn' && check.message ? ` ${check.message}` : '';
    setAiStatus(parts.status, rows.length ? 'done' : 'fail',
      rows.length ? `${rows.length}회차를 읽었어요. 등록할 회차를 확인해 주세요.${warn}` : '회차를 찾지 못했어요. 날짜와 시간이 함께 있는지 확인해 주세요.');
    if (rows.length) {
      const prev = $('#pfPrev', parts.extra);
      if (prev) { try { prev.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (_) { /* noop */ } }
    }
  };

  const parseNow = (text, { force: forced = false, url = '' } = {}) => {
    if (!String(text || '').trim()) { setAiStatus(parts.status, 'fail', '스케줄 글을 먼저 붙여넣어 주세요.'); return null; }
    const timeHint = (show.performances || []).map((p) => normTime(p.time)).filter(Boolean);
    const parsed = parseCastSchedule(text, {
      castNames: showCastNames(show),
      periodStart: show.periodStart,
      periodEnd: show.periodEnd,
      today: todayISO(),
      timeHint,
    });
    /* 17차 — 다른 작품 공지·공연 기간 밖이면 미리보기를 만들지 않고 확인부터 받는다.
       캐스팅표에는 작품명이 드물어 이름이 없는 것만으로는 막지 않는다(quietUncertain). */
    const check = validateNoticeForShow(text, show, {
      url,
      catalogShows: state.shows,
      dates: parsed.rows.map((r) => r.date),
      quietUncertain: true,
    });
    if (check.level === 'block' && !forced) {
      rows = [];
      showNoticeBlock(parts, check, { label: '그래도 등록' });
      syncFoot();
      return { blocked: true, check };
    }
    renderPreview(parsed, check);
    return { parsed, check, blocked: false };
  };

  let pending = { images: [], text: '', thumbs: [], url: '' };  // 키가 없어 미뤄 둔 공지 이미지
  let blocked = null;                                          // 다른 작품 공지로 막아 둔 글
  let busy = false;

  const applyParsed = (text, { images = null, thumbs = null, force: forced = false, url = '' } = {}) => {
    const res = parseNow(text, { force: forced, url });
    if (res && res.blocked) { blocked = { text, url }; return res; }
    blocked = null;
    if (images) noteNoticeImages(parts.status, images);
    if (thumbs && thumbs.length) showNoticeThumbs(parts, { images: thumbs, ocr: images });
    return res;
  };

  /* 공지 링크 → 본문 + (키가 있으면) 첨부 이미지(캐스팅표)까지 읽는다 */
  const importFromLink = async () => {
    const got = await readNoticeLink({ statusEl: parts.status, textEl: parts.text, linkEl: parts.link });
    if (!got) return;
    if (!got.ok) return;
    const images = got.images || [];
    const hasText = !!String(got.text || '').trim();
    if (!images.length) { applyParsed(got.text, { url: got.url }); return; }
    const key = await ocrKeyNow();
    if (!key) {
      pending = { images, text: got.text, thumbs: images, url: got.url };
      if (hasText) applyParsed(got.text, { url: got.url });
      else setAiStatus(parts.status, 'loading', `공지에 이미지 ${images.length}장만 있어요. 이미지 속 글자를 읽어 채우려면 무료 OCR 키가 필요해요.`);
      showNoticeKeyHint(parts, { total: images.length, shown: Math.min(images.length, NOTICE_MAX_IMAGES), images });
      if (!(await db.settingGet('ocr.tutorialSeen', false))) {
        await readPendingNoticeImages({ parts, pending, apply: applyParsed });
      }
      return;
    }
    const ocr = await ocrNoticeImages(images, { key, statusEl: parts.status });
    if (ocr.keyError) {
      if (hasText) applyParsed(got.text, { url: got.url });
      noteNoticeImages(parts.status, ocr);
      pending = { images, text: got.text, thumbs: images, url: got.url };
      showNoticeKeyHint(parts, { total: images.length, shown: Math.min(images.length, NOTICE_MAX_IMAGES), images });
      return;
    }
    const combined = joinNoticeTexts(got.text, ocr.text);
    if (parts.text) parts.text.value = combined;
    applyParsed(combined, { images: ocr, thumbs: images, url: got.url });
  };

  parts.box.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-ai]');
    if (!btn || btn.tagName === 'SUMMARY') return;
    if (busy && (btn.dataset.ai === 'link' || btn.dataset.ai === 'ocr-image' || btn.dataset.ai === 'force')) return;
    try {
      if (btn.dataset.ai === 'force') {
        if (!blocked) return;
        busy = true;
        const held = blocked;
        applyParsed(held.text, { force: true, url: held.url });
        return;
      }
      if (btn.dataset.ai === 'link') {
        busy = true;
        await importFromLink();
        return;
      }
      if (btn.dataset.ai === 'ocr-image') {
        busy = true;
        await readPendingNoticeImages({ parts, pending, apply: applyParsed });
        return;
      }
      if (btn.dataset.ai === 'image') {
        const got = await readNoticeImage({ statusEl: parts.status, textEl: parts.text, show });
        if (got) applyParsed(got);
        return;
      }
      if (btn.dataset.ai === 'parse') applyParsed(parts.text ? parts.text.value : '');
    } finally {
      busy = false;
    }
  });

  bulkBtn.addEventListener('click', async (ev) => {
    const picked = rows.filter((r) => r.checked);
    if (!picked.length) { toast('등록할 회차를 골라 주세요.', '☑️'); return; }
    const btn = ev.currentTarget;
    btn.disabled = true;
    try {
      const existing = existingOf();
      let performances = (show.performances || []).slice();
      for (const r of picked) {
        performances = performances.filter((p) => !(p.date === r.date && normTime(p.time) === r.time));
        const old = existing.get(`${r.date}|${r.time}`);
        const row = { date: r.date, time: r.time, cast: r.cast.slice() };
        if (old && old.badge) row.badge = old.badge;
        performances.push(row);
      }
      performances.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
      /* cast 배열의 모양(문자열/객체)은 기존 작품을 따른다 */
      const names = showCastNames({ ...show, performances });
      const before = Array.isArray(show.cast) ? show.cast : [];
      const isObj = before.length > 0 && typeof before[0] === 'object';
      const byName = new Map(before.map((v) => [typeof v === 'string' ? v : (v && v.name) || '', v]));
      const cast = names.map((n) => byName.get(n) || (isObj ? { name: n } : n));
      /* 31차 — 캐스팅표에 배역 칸이 있었으면 배역·배우도 함께 저장 */
      const rolePatch = mergeCastRoles(show, rolesFromTable);
      await db.put('shows', { ...show, ...(rolePatch || {}), performances, cast, updatedAt: new Date().toISOString() });
      await loadAll();
      renderAll();
      closeModal();
      toast(`${picked.length}회차를 한 번에 등록했어요.${rolePatch ? ' 배역 정보도 함께 저장했어요.' : ''}`, '🗓️');
    } catch (err) {
      console.error(err);
      toast('저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.', '⚠️');
      btn.disabled = false;
    }
  });
}

/* ══ 26차 수정 · 2단계 — 중계 서버(Cloudflare Worker)로 공식 공지 자동 찾기 ══
   X·공홈·이미지 공지는 브라우저가 직접 읽지 못한다(공식 페이지는 CORS 를 닫아 두고,
   Gemini 키를 공개 저장소의 웹앱에 넣으면 누구나 볼 수 있다).
   그래서 작은 중계 서버(`worker/`)에 읽기를 맡기고, 돌아온 항목은 **반드시**
   `validateNoticeForShow` 로 한 번 더 걸러 다른 공연 공지·공연 기간 밖을 막는다.
   서버 주소는 이 기기의 localStorage(`ymv2.worker.url`)에만 둔다 — 공유 링크·백업에 실리지 않는다. */
const WORKER_URL_KEY = 'ymv2.worker.url';
const WORKER_TIMEOUT = 90000;

function workerUrlNow() {
  try { return String(localStorage.getItem(WORKER_URL_KEY) || '').trim().replace(/\/+$/, ''); } catch (_) { return ''; }
}

/* 저장 — http(s) 주소일 때만 남긴다. 잘못된 값이면 '' 을 돌려주고 저장하지 않는다. */
function workerUrlSave(raw) {
  const url = String(raw || '').trim().replace(/\/+$/, '');
  const ok = /^https?:\/\/[^\s/?#]+(\/\S*)?$/i.test(url);
  try {
    if (!url) localStorage.removeItem(WORKER_URL_KEY);
    else if (ok) localStorage.setItem(WORKER_URL_KEY, url);
  } catch (_) { /* 저장이 막힌 브라우저 — 이번 실행 동안만 쓴다 */ }
  return ok ? url : '';
}

function linkHostOf(raw) {
  try { return new URL(String(raw)).hostname.replace(/^(www|mobile)\./, ''); } catch (_) { return String(raw || ''); }
}

function officialLinksOf(show) {
  return (Array.isArray(show && show.officialLinks) ? show.officialLinks : []).filter((l) => l && l.url);
}

/* ── 31차 — 정식 티켓팅 오픈 예매처만 표시 ─────────────────────────────
   사용자 요청: "정식 티켓팅 오픈이 열리는 사이트만 예매링크 표시하고 나머진 숨겨".
   `catalog/shows.json` 의 데이터는 그대로 두고 **화면에서만** 거른다(지운 게 아니라 숨긴 것).
   · kind !== 'ticket' (공식 X·인스타·공홈 등) 은 모두 그대로 보여 준다.
   · kind === 'ticket' 이거나 라벨이 `예매` 로 끝나는 링크는 아래 정식 예매처만 보여 준다.
     할인·대행·커머스(타임티켓·코스타·플레이티켓·네이버예약·카카오·쿠팡·11번가·29CM·2TM 등)는 숨긴다. */
const OFFICIAL_TICKET_DOMAINS = [
  /* 놀유니버스(인터파크) */ 'interpark.com', 'nol.yanolja.com', 'nol.world',
  /* NHN티켓링크 */ 'ticketlink.co.kr',
  /* 예스24 */ 'yes24.com',
  /* 멜론티켓 */ 'ticket.melon.com', 'melon.com',
  /* 클립서비스 */ 'clipservice.co.kr',
  /* 주요 극장·공공 자체 예매처 */
  'sejongpac.or.kr', 'ntck.or.kr', 'ntok.go.kr', 'theater.arko.or.kr', 'lgart.com', 'sac.or.kr',
  'moduarttheater.or.kr', 'quad.or.kr', 'charlottetheater.co.kr', 'bluesquare.kr', 'bscc.or.kr', 'gdfac.or.kr',
];

function isTicketPurchaseLink(l) {
  if (!l) return false;
  if (String(l.kind || '').toLowerCase() === 'ticket') return true;
  return /예매$/.test(String(l.label || '').replace(/\s+/g, ''));
}

function isOfficialTicketingHost(host) {
  const h = String(host || '').toLowerCase();
  if (!h) return false;
  return OFFICIAL_TICKET_DOMAINS.some((d) => h === d || h.endsWith(`.${d}`));
}

function isVisibleOfficialLink(l) {
  if (!l || !l.url) return false;
  if (!isTicketPurchaseLink(l)) return true;
  return isOfficialTicketingHost(linkHostOf(l.url));
}

/* 36차 — 공연정보 상단 버튼 이름을 짧게 통일한다.
   `catalog/shows.json` 의 원본 라벨은 건드리지 않고 화면에 그릴 때만 줄인다.
   `NHN티켓링크 예매` → `티켓링크`, `신시컴퍼니 공식 홈페이지` → `신시컴퍼니 공홈`,
   `공식 X (@handle)` → `X @handle`, `... 인스타그램` → `IG @handle`. */
const SHORT_LINK_ALIASES = [
  [/^(?:nhn)?\s*티켓링크/i, '티켓링크'],
  [/^놀\s*유니버스/, '놀유니버스'],
  [/^(?:yes|예스)\s*24/i, '예스24'],
  [/^네이버\s*n?\s*예약/i, '네이버예약'],
  [/^클립서비스/, '클립서비스'],
  [/^카카오톡?\s*예약/, '카카오예약'],
  [/^코스타/, '코스타'],
  [/^대학로\s*티켓닷컴/, '대학로티켓'],
  [/^2tm/i, '2TM'],
  [/^lg\s*아트센터/i, 'LG아트센터'],
  /* 이름이 길어 2열 칸을 넘기던 곳은 짧은 이름으로 (36차) */
  [/^아르코대학로예술극장/, '아르코대학로'],
  [/^더블케이엔터테인먼트/, '더블케이'],
  [/^emk\s*뮤지컬컴퍼니/i, 'EMK'],
  [/^라이브러리컴퍼니/, '라이브러리'],
  [/^설앤수컴퍼니/, '설앤수'],
  [/^뮤지컬\s*겨울왕국/, '겨울왕국'],
  [/^오페라의\s*유령/, '오페라유령'],
];

function shortOfficialLinkLabel(link) {
  const kind = String((link && link.kind) || '').toLowerCase();
  const raw = String((link && link.label) || '').trim();
  if (kind === 'sns') return shortSnsLinkLabel(link) || 'SNS';
  if (!raw) return '공식 링크';
  /* 뒤에 붙은 안내(회차·캐스팅)는 버튼에서 뺀다 — `티켓링크 66624 · 출연 일정` → `티켓링크` */
  let s = raw.split(/\s*[·|]\s*/)[0].trim();
  /* `… 공식 홈페이지` → `… 공홈` */
  s = s.replace(/\s*공식\s*홈페이지\s*$/, ' 공홈').trim();
  /* 끝의 `예매`·`예약`은 뺀다 — `놀유니버스 예매` → `놀유니버스` */
  s = s.replace(/\s*(?:예매|예약하기|예약)\s*$/, '').trim();
  /* 이름 뒤 괄호 부연은 뺀다 — `코스타(Coaster)` → `코스타` */
  s = s.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  let tail = '';
  if (/\s공홈$/.test(s)) { tail = ' 공홈'; s = s.replace(/\s공홈$/, '').trim(); }
  /* 상품 번호 같은 꼬리 숫자는 뺀다 — `리티켓 PF303133` → `리티켓` */
  s = s.replace(/\s+(?:[A-Za-z]{0,4})?\d{3,}.*$/, '').trim();
  for (const [re, short] of SHORT_LINK_ALIASES) {
    if (re.test(s)) { s = short; break; }
  }
  if (!s) return tail ? tail.trim() : (raw || '공식 링크');
  return s + tail;
}

/* 인스타그램 **계정 주소**(`instagram.com/<handle>`)에서 핸들만 꺼낸다 */
const IG_RESERVED = /^(p|reel|reels|explore|explore\/|accounts|stories|tv|about|legal)$/i;
function instagramHandleOf(raw) {
  try {
    const url = new URL(String(raw || '').trim());
    const host = url.hostname.toLowerCase().replace(/^(www|mobile)\./, '');
    if (host !== 'instagram.com') return '';
    const m = url.pathname.match(/^\/([A-Za-z0-9_.]{1,30})\/?$/);
    if (!m || IG_RESERVED.test(m[1])) return '';
    return m[1];
  } catch (_) { return ''; }
}

function shortSnsLinkLabel(link) {
  const raw = String((link && link.label) || '').trim();
  const url = String((link && link.url) || '');
  const xh = xProfileHandleOf(url);
  if (xh) return `X @${xh}`;
  const igh = instagramHandleOf(url);
  if (igh) return `IG @${igh}`;
  /* 주소에서 못 꺼내면 라벨의 `@handle` 을 쓴다 — `공식 X (@nangman_b20)` */
  const m = raw.match(/@\s*([A-Za-z0-9_.]{1,30})/);
  if (m) return `${/인스타|instagram|^ig\b/i.test(raw) ? 'IG' : 'X'} @${m[1]}`;
  return raw.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

/* 예매처·공홈 버튼 목록. 같은 이름이 한 작품에 두 번 나오면(예: `국립극단 예매` +
   `국립극단 공식 홈페이지`) 뒤엣것을 `공홈`·상품 번호로 구분해 준다.
   73차 — 같은 주소가 두 번 들어 있으면(예: `수컴퍼니 공식 홈페이지` 중복) 한 번만 보여 주고,
   이미 `… 공홈` 인 이름 뒤에 `공홈` 을 또 붙이지 않는다(`수컴퍼니 공홈 공홈` 방지). */
function bookingLinkItems(links) {
  const used = new Set();
  const seenUrls = new Set();
  return (links || []).filter((l) => {
    const key = String((l && l.url) || '').trim().toLowerCase();
    if (!key || seenUrls.has(key)) return false;
    seenUrls.add(key);
    return true;
  }).map((l) => {
    let label = shortOfficialLinkLabel(l);
    if (used.has(label)) {
      const isSite = String(l.kind || '').toLowerCase() === 'site';
      const code = (String(l.url || '').match(/(?:product\/|bizes\/|idx=|id=|GoodsCode=|p_idx=|playNum=|\/)(\d{4,})/i) || [])[1] || '';
      const alt = isSite ? (label.endsWith(' 공홈') ? label : `${label} 공홈`) : (code ? `${label} ${code}` : label);
      if (alt !== label && !used.has(alt)) label = alt;
    }
    used.add(label);
    return { link: l, label };
  });
}

/* 29차 — X **계정 주소**(`https://x.com/<handle>`)인지. 개별 글(`/status/…`)과 구분한다.
   계정 주소를 고르면 중계 서버가 그 계정의 최근 글·캐스팅표를 자동으로 살핀다. */
const X_RESERVED = /^(i|home|search|explore|notifications|messages|hashtag|intent|share|compose|settings|login|signup|tos|privacy|about)$/i;
function xProfileHandleOf(raw) {
  try {
    const url = new URL(String(raw || '').trim());
    const host = url.hostname.toLowerCase().replace(/^(www|mobile)\./, '');
    if (host !== 'x.com' && host !== 'twitter.com') return '';
    const m = url.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/?$/);
    if (!m || X_RESERVED.test(m[1])) return '';
    return m[1];
  } catch (_) { return ''; }
}

/* 30차 — `@계정명` · `x.com/계정명` · `https://twitter.com/계정명/` 어느 쪽으로 적어도
   X **계정**으로 알아본다(→ `https://x.com/<handle>`). 개별 글(`/status/…`)·다른 사이트는
   null 로 돌려주어 원래 값을 그대로 다룬다. */
function normalizeXInput(raw) {
  const s = String(raw || '').trim().replace(/[.,;:)\]}>"'\s]+$/, '');
  if (!s) return null;
  /* `@handle` 한 줄 — 작품 정보 칸처럼 주소가 아닌 곳에서도 이 형태만은 계정으로 본다 */
  const at = s.match(/^@\s*([A-Za-z0-9_]{1,15})$/);
  if (at && !X_RESERVED.test(at[1])) return { handle: at[1], url: `https://x.com/${at[1]}`, source: 'handle' };
  /* `x.com/handle` 처럼 http(s) 를 빼고 적은 경우도 받는다 */
  let full = s;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(full) && /^(www\.|mobile\.)?(x|twitter)\.com\//i.test(full)) full = `https://${full}`;
  let url;
  try { url = new URL(full); } catch (_) { return null; }
  const host = url.hostname.toLowerCase().replace(/^(www|mobile)\./, '');
  if (host !== 'x.com' && host !== 'twitter.com') return null;
  const pm = url.pathname.match(/^\/([A-Za-z0-9_]{1,15})\/?$/);
  if (!pm || X_RESERVED.test(pm[1])) return null;   // 개별 글(/status/…)·검색 등은 계정이 아니다
  return { handle: pm[1], url: `https://x.com/${pm[1]}`, source: 'url' };
}

/* 30차 — 작품 정보 시트의 `공식 링크` 칸. 한 줄에 `@계정명` 만 적어도
   `{ label: '공식 X (@계정명)', kind: 'sns', url: 'https://x.com/계정명' }` 로 저장한다. */
function parseOfficialLinkLines(raw, prevLinks = []) {
  const kinds = new Map((Array.isArray(prevLinks) ? prevLinks : [])
    .filter((l) => l && l.url).map((l) => [String(l.url), l.kind || '']));
  return String(raw || '').split('\n').map((line) => line.trim()).filter(Boolean)
    .map((line) => {
      const cut = line.indexOf('|');
      const label = cut >= 0 ? line.slice(0, cut).trim() : '';
      const value = cut >= 0 ? line.slice(cut + 1).trim() : line;
      const x = normalizeXInput(value);
      if (x) return { label: label || `공식 X (@${x.handle})`, kind: 'sns', url: x.url };
      const out = { label: label || value, url: value };
      const prevKind = kinds.get(value);
      if (prevKind) out.kind = prevKind;
      return out;
    })
    .filter((l) => /^https?:\/\//i.test(l.url))
    /* 같은 주소를 두 번 적어도 칩이 두 개 붙지 않게 — 앞에 것만 남긴다 */
    .filter((l, i, all) => all.findIndex((o) => o.url.toLowerCase() === l.url.toLowerCase()) === i);
}

/* 30차 — 작품의 `officialLinks` 맨 앞에 공식 X 계정을 넣는다. 이미 연결돼 있으면 그대로. */
function withXAccountLink(list, x) {
  const links = (Array.isArray(list) ? list : []).filter((l) => l && l.url);
  if (!x || !x.handle) return links.slice();
  const want = String(x.handle).toLowerCase();
  if (links.some((l) => (xProfileHandleOf(l.url) || '').toLowerCase() === want)) return links.slice();
  return [{ label: `공식 X (@${x.handle})`, kind: 'sns', url: `https://x.com/${x.handle}` }, ...links];
}

/* 중계 서버 부르기 — GET 은 /health, POST 는 /analyze */
async function workerFetch(base, { method = 'GET', payload = null, timeout = WORKER_TIMEOUT } = {}) {
  const url = String(base || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(url)) throw new Error('중계 서버 주소가 http:// 또는 https:// 로 시작해야 해요.');
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeout) : null;
  try {
    const res = await fetch(`${url}${method === 'POST' ? '/analyze' : '/health'}`, {
      method,
      cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined,
      headers: method === 'POST' ? { 'content-type': 'application/json' } : undefined,
      body: method === 'POST' ? JSON.stringify(payload || {}) : undefined,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error((data && (data.error || data.hint)) || `중계 서버가 응답하지 않았어요 (HTTP ${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    if (!data) throw new Error('중계 서버 응답을 읽지 못했어요.');
    return data;
  } catch (err) {
    if (err && err.name === 'AbortError') throw new Error('중계 서버 응답이 너무 늦어요. 잠시 뒤 다시 시도해 주세요.');
    if (err instanceof TypeError) throw new Error('중계 서버에 닿지 못했어요. 주소와 인터넷 연결을 확인해 주세요.');
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* ══ 56차 — 친구 관극 일정 공유·비교 (Cloudflare D1) ══════════════════
   친구와 **관극 일정만** 나눠 서로의 달력을 겹쳐 봅니다.
     · 내 일정 올리기: records 가 바뀌면 5초 디바운스 + contentHash 비교로
       바뀌었을 때만 `POST /friends/share` (같으면 D1 쓰기도 건너뛴다).
     · 친구 일정: 공유 코드로 `GET /friends/share/:code` — 앱을 열 때·5분 지났을 때만.
   보내는 값은 날짜·시간·작품명·상태뿐이고(js/friends.js 의 화이트리스트),
   서버도 같은 규칙으로 한 번 더 정제합니다.
   공유 코드·쓰기 키는 **이 기기의 localStorage** 에만 둡니다 — 백업·공유 링크에 실리지 않아요. */
const FRIENDS_SHARE_KEY = 'ymv2.friends.share';
const FRIENDS_LIST_KEY = 'ymv2.friends.list';
const FRIENDS_DEFAULT_SERVER = 'https://yeonmyu-relay.imurdemian-d67.workers.dev';
const FRIENDS_FETCH_TTL = 5 * 60 * 1000;   // 친구 일정 5분 캐시
const FRIENDS_UPLOAD_DELAY = 5000;         // 내 일정 바뀜 → 5초 뒤 올림
const FRIENDS_TIMEOUT = 15000;

function friendsServerUrl() {
  return workerUrlNow() || FRIENDS_DEFAULT_SERVER;
}

function friendsReadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch (_) { return fallback; }
}
function friendsWriteJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* 저장이 막힌 브라우저 */ }
}

function friendsShareShape(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    on: !!src.on,
    code: String(src.code || '').toUpperCase(),
    writeKey: String(src.writeKey || ''),
    nickname: String(src.nickname || ''),
    contentHash: String(src.contentHash || ''),
    updatedAt: String(src.updatedAt || ''),
    error: String(src.error || ''),
  };
}

function friendsListShape(raw) {
  const list = Array.isArray(raw) ? raw : [];
  return list
    .filter((f) => f && typeof f === 'object' && f.code)
    .map((f) => ({
      code: String(f.code || '').toUpperCase(),
      nickname: String(f.nickname || ''),
      color: friendColorHex(f.color),
      visible: f.visible !== false,
      events: sanitizeFriendEvents(f.events),
      updatedAt: String(f.updatedAt || ''),
      fetchedAt: Number(f.fetchedAt) || 0,
      error: String(f.error || ''),
    }));
}

function friendsLoad() {
  state.friends.share = friendsShareShape(friendsReadJSON(FRIENDS_SHARE_KEY, {}));
  state.friends.list = friendsListShape(friendsReadJSON(FRIENDS_LIST_KEY, []));
}
function friendsSaveShare() { friendsWriteJSON(FRIENDS_SHARE_KEY, state.friends.share); }
function friendsSaveList() { friendsWriteJSON(FRIENDS_LIST_KEY, state.friends.list); }

/* 중계 서버 부르기 — 공지용 `workerFetch` 와 달리 경로를 그대로 받는다 */
async function friendsFetchApi(path, { method = 'GET', payload = null, timeout = FRIENDS_TIMEOUT } = {}) {
  const base = friendsServerUrl();
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeout) : null;
  try {
    const res = await fetch(`${base}${path}`, {
      method,
      cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined,
      headers: payload ? { 'content-type': 'application/json' } : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error((data && (data.error || data.hint)) || `친구 일정 서버가 응답하지 않았어요 (HTTP ${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    if (!data) throw new Error('친구 일정 서버 응답을 읽지 못했어요.');
    return data;
  } catch (err) {
    if (err && err.name === 'AbortError') throw new Error('친구 일정 서버 응답이 너무 늦어요. 잠시 뒤 다시 시도해 주세요.');
    if (err instanceof TypeError) throw new Error('친구 일정 서버에 닿지 못했어요. 인터넷 연결을 확인해 주세요.');
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* ── 내 일정 올리기 ────────────────────────────────────────────────── */
let friendsUploadTimer = null;

function friendsNicknameNow() {
  return String(state.friends.share.nickname || '').replace(/\s+/g, ' ').trim().slice(0, 24);
}

function friendEventsNow() {
  return friendEventsFromRecords(state.records, (rec) => recordShowId(rec));
}

/* 내 일정이 바뀌었을 때 부른다 — 5초 뒤 한 번만 올린다 */
function scheduleFriendsUpload() {
  const share = state.friends && state.friends.share;
  if (!share || !share.on) return;
  if (friendsUploadTimer) clearTimeout(friendsUploadTimer);
  friendsUploadTimer = setTimeout(() => { friendsUpload().catch(() => {}); }, FRIENDS_UPLOAD_DELAY);
}

async function friendsUpload({ force = false } = {}) {
  const share = state.friends.share;
  if (!share.on) return { ok: false, skipped: true, reason: 'off' };
  const nickname = friendsNicknameNow();
  const events = friendEventsNow();
  const hash = await friendContentHash(nickname, events);
  /* 바뀐 게 없으면 서버를 부르지 않는다 */
  if (!force && share.code && hash === share.contentHash) return { ok: true, skipped: true, local: true };
  const payload = { nickname, events, contentHash: hash };
  if (share.code && share.writeKey) { payload.shareCode = share.code; payload.writeKey = share.writeKey; }
  state.friends.syncing = true;
  try {
    const data = await friendsFetchApi('/friends/share', { method: 'POST', payload });
    if (data && data.shareCode) share.code = String(data.shareCode).toUpperCase();
    if (data && data.writeKey) share.writeKey = String(data.writeKey);
    share.contentHash = hash;
    share.updatedAt = String((data && data.updatedAt) || new Date().toISOString());
    share.error = '';
    friendsSaveShare();
    return data;
  } catch (err) {
    share.error = (err && err.message) || '내 일정을 올리지 못했어요.';
    friendsSaveShare();
    throw err;
  } finally {
    state.friends.syncing = false;
  }
}

/* ── 친구 일정 받기 ────────────────────────────────────────────────── */
async function friendsFetchOne(friend) {
  const data = await friendsFetchApi(`/friends/share/${encodeURIComponent(friend.code)}`);
  friend.events = sanitizeFriendEvents(data && data.events);
  friend.updatedAt = String((data && data.updatedAt) || '');
  friend.fetchedAt = Date.now();
  friend.error = '';
  return friend;
}

async function friendsFetchAll({ force = false } = {}) {
  const targets = state.friends.list.filter((f) => f.visible && f.code);
  if (!targets.length) return { ok: 0, total: 0 };
  const stale = targets.some((f) => !f.fetchedAt || (Date.now() - f.fetchedAt) > FRIENDS_FETCH_TTL);
  if (!force && !stale) return { ok: 0, total: 0, cached: true };
  let ok = 0;
  await Promise.all(targets.map(async (f) => {
    try { await friendsFetchOne(f); ok += 1; }
    catch (err) { f.error = (err && err.message) || '친구 일정을 받지 못했어요.'; }
  }));
  friendsSaveList();
  renderCalendar();
  if (friendsSheetEl) refreshFriendsSheet();
  return { ok, total: targets.length };
}

/* ── 달력에 겹쳐 보여 주기 ─────────────────────────────────────────── */
function friendsByDate() {
  const map = new Map();
  for (const friend of state.friends.list) {
    if (!friend.visible) continue;
    for (const ev of friend.events || []) {
      if (!ev || !ev.date) continue;
      if (!map.has(ev.date)) map.set(ev.date, []);
      map.get(ev.date).push({ friend, ev });
    }
  }
  for (const list of map.values()) {
    list.sort((a, b) => String(a.ev.time || '99:99').localeCompare(String(b.ev.time || '99:99'))
      || String(a.friend.nickname).localeCompare(String(b.friend.nickname), 'ko'));
  }
  return map;
}

/* v3 · 32차 — 달력 칸 우상단 미니 이니셜 배지(사람 기준·중복 없이 최대 2명) + `+n`
   별명 첫 글자(이모지·서로게이트 쌍 안전), 별명이 없으면 '친구' → '친'. */
function friendInitialOf(friend) {
  const nick = String((friend && friend.nickname) || '친구').trim() || '친구';
  return Array.from(nick)[0] || '친';
}

function cellFriendDotsHTML(entries) {
  if (!entries || !entries.length) return '';
  const people = [];
  for (const { friend } of entries) {
    if (!people.some((p) => p.code === friend.code)) people.push(friend);
  }
  const shown = people.slice(0, 2);
  const more = people.length - shown.length;
  const badges = shown.map((f) => `<b class="fb" style="background:${friendColorHex(f.color)}">${esc(friendInitialOf(f))}</b>`).join('');
  return `<span class="cell-friends" aria-hidden="true">${badges}${more > 0 ? `<b class="fb more">+${more}</b>` : ''}</span>`;
}

/* 그날 일정 카드 아래 — 친구 일정 줄 (내 카드와 색·모양을 달리한다) */
function friendDaySectionHTML(entries) {
  if (!entries || !entries.length) return '';
  const rows = entries.map(({ friend, ev }) => {
    const planned = ev.status === 'planned';
    return `<li class="fd-item" style="--fc:${friendColorHex(friend.color)}">
        <span class="fd-who">${esc(friend.nickname || '친구')}</span>
        <span class="fd-title">${esc(ev.showTitle || '제목 없음')}</span>
        ${ev.time ? `<span class="fd-time">${esc(ev.time)}</span>` : ''}
        <span class="fd-state ${planned ? 'planned' : 'booked'}">${planned ? '예정' : '관람'}</span>
      </li>`;
  }).join('');
  return `<div class="friend-day">
      <div class="fd-head"><span aria-hidden="true">👥</span> 친구 일정 <b>${entries.length}</b></div>
      <ul class="fd-list">${rows}</ul>
    </div>`;
}

/* ── 👥 친구 일정 모달 ─────────────────────────────────────────────── */
let friendsSheetEl = null;
let friendsDraftColor = 'mint';

function friendsLastSyncText() {
  const stamps = state.friends.list.filter((f) => f.visible && f.fetchedAt).map((f) => f.fetchedAt);
  if (!stamps.length) return '아직 받아 온 일정이 없어요';
  return `마지막 확인 ${friendShortStamp(Math.max(...stamps))}`;
}

/* 목록 안에서는 짧게 `12.17 05:33` — 390px 에서 줄이 넘어가지 않게 */
function friendShortStamp(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function friendRowHTML(friend) {
  const when = friendShortStamp(friend.fetchedAt);
  const meta = friend.error
    ? `<span class="fr-err">${esc(friend.error)}</span>`
    : when
      ? `일정 ${friend.events.length}건 · ${esc(when)} 확인`
      : '아직 확인 전';
  return `<div class="fr-row">
      <div class="fr-main">
        <div class="fr-name"><span class="fr-dot" style="background:${friendColorHex(friend.color)}" aria-hidden="true"></span>${esc(friend.nickname || '친구')}
          <span class="fr-vis ${friend.visible ? 'on' : 'off'}">${friend.visible ? '달력에 표시' : '숨김'}</span>
        </div>
        <div class="fr-meta"><code>${esc(friend.code)}</code></div>
        <div class="fr-meta">${meta}</div>
      </div>
      <div class="fr-ops">
        <button type="button" class="btn ghost sm" data-fr="toggle-friend" data-code="${esc(friend.code)}">${friend.visible ? '숨기기' : '보이기'}</button>
        <button type="button" class="btn ghost sm fr-del" data-fr="del-friend" data-code="${esc(friend.code)}" aria-label="${esc(friend.nickname || '친구')} 삭제">🗑</button>
      </div>
    </div>`;
}

function friendsSheetHTML() {
  const share = state.friends.share;
  const list = state.friends.list;
  const base = friendsServerUrl();
  const usingDefault = !workerUrlNow();
  const statusText = !share.on
    ? '꺼짐 — 내 일정을 아무도 볼 수 없어요'
    : (share.error ? `올리지 못했어요 · ${share.error}`
      : (share.updatedAt ? `공유 중 · 마지막 올림 ${fmtStamp(share.updatedAt)}` : '공유 중'));
  const colorButtons = FRIEND_COLORS.map((c) => `<button type="button" class="fr-color${friendsDraftColor === c.key ? ' is-on' : ''}" role="radio" aria-checked="${friendsDraftColor === c.key}" data-fr-color="${c.key}" title="${esc(c.label)}" style="--fc:${c.hex}"><span></span></button>`).join('');

  return `
    <div class="settings friends">
      <section class="set-section">
        <h3>내 일정 공유</h3>
        <div class="set-card">
          <div class="set-row">
            <div class="sr-main">
              <div class="sr-label">친구와 내 관극 일정 나누기
                <span class="key-state ${share.on ? 'on' : 'off'}">${share.on ? '켜짐' : '꺼짐'}</span>
              </div>
              <div class="sr-desc">${esc(statusText)}</div>
            </div>
            <button type="button" class="fr-switch" data-fr="toggle-share" aria-pressed="${share.on}" aria-label="내 일정 공유 ${share.on ? '끄기' : '켜기'}"><span></span></button>
          </div>
          ${share.on ? `
            <div class="field">
              <label for="frNick">내 별명 (친구 달력에 보여요)</label>
              <div class="input-with-btn">
                <input type="text" id="frNick" maxlength="24" value="${esc(share.nickname)}" placeholder="예: 해나" autocomplete="off">
                <button type="button" class="btn soft sm" data-fr="save-nick">저장</button>
              </div>
            </div>
            ${share.code ? `
              <div class="fr-code">
                <span class="fr-code-label">내 공유 코드</span>
                <code id="frMyCode">${esc(share.code)}</code>
                <button type="button" class="btn ghost sm" data-fr="copy-code">복사</button>
              </div>
              <div class="set-actions">
                <button type="button" class="btn ghost sm" data-fr="rotate">🔁 코드 재발급</button>
                <button type="button" class="btn danger-soft sm" data-fr="revoke">공유 끄기</button>
              </div>
              <p class="set-note">코드를 아는 사람은 누구나 내 관극 일정을 볼 수 있어요. 코드를 재발급하면 예전 코드로는 볼 수 없어요.</p>
            ` : `
              <p class="set-note">${esc(share.error || '공유 코드를 만드는 중이에요…')}</p>
              ${share.error ? '<div class="set-actions"><button type="button" class="btn soft sm" data-fr="retry-upload">다시 시도</button></div>' : ''}
            `}
          ` : `
            <p class="set-note">켜면 <b>관람 예정·관람 완료</b> 일정의 <b>날짜·시간·작품명·상태</b>만 올라가요. 예매번호·예매자·금액·좌석·내역서·후기·메모는 <b>보내지 않아요</b>. 양도·양수 일정도 빠집니다.</p>
          `}
        </div>
      </section>

      <section class="set-section">
        <h3>친구 추가</h3>
        <div class="set-card">
          <div class="field-row">
            <div class="field">
              <label for="frAddCode">친구 공유 코드</label>
              <input type="text" id="frAddCode" placeholder="친구에게 받은 코드" autocomplete="off" spellcheck="false" autocapitalize="characters">
            </div>
            <div class="field">
              <label for="frAddNick">표시할 별명</label>
              <input type="text" id="frAddNick" maxlength="24" placeholder="예: 혜영" autocomplete="off">
            </div>
          </div>
          <div class="field">
            <label>달력에 표시할 색</label>
            <div class="fr-colors" role="radiogroup" aria-label="친구 표시 색">${colorButtons}</div>
          </div>
          <button type="button" class="btn primary block" data-fr="add-friend">＋ 친구 추가</button>
          <p class="set-note">친구가 <b>내 일정 공유</b>를 켜고 알려 준 코드를 넣으면, 그 친구의 관극 일정이 내 달력에 같이 보여요.</p>
        </div>
      </section>

      <section class="set-section">
        <h3>친구${list.length ? ` (${list.length})` : ''}</h3>
        ${list.length
          ? `<div class="set-card fr-list">${list.map(friendRowHTML).join('')}</div>`
          : '<div class="set-card"><p class="set-note">아직 등록한 친구가 없어요. 친구의 공유 코드를 넣으면 그 친구의 관극 일정이 달력에 함께 보여요.</p></div>'}
      </section>

      <section class="set-section">
        <div class="set-card">
          <div class="fr-sync-row">
            <button type="button" class="btn primary sm" data-fr="refresh">🔄 친구 일정 새로고침</button>
            <span class="fr-sync-note">${esc(friendsLastSyncText())}</span>
          </div>
          <p class="set-note">서버: <b>${esc(base)}</b>${usingDefault ? ' (기본 주소)' : ''}<br>⚙️ 설정에서 중계 서버 주소를 넣으면 그 서버를 써요. 공유 코드·쓰기 키는 이 기기에만 저장됩니다.</p>
        </div>
      </section>
    </div>`;
}

function refreshFriendsSheet() {
  if (!friendsSheetEl) return;
  friendsSheetEl.innerHTML = friendsSheetHTML();
}

function openFriendsSheet() {
  friendsDraftColor = (FRIEND_COLORS.find((c) => !state.friends.list.some((f) => f.color === c.hex)) || FRIEND_COLORS[0]).key;
  openModal({
    title: '👥 친구 일정',
    body: friendsSheetHTML(),
    foot: '<button type="button" class="btn ghost" data-fr-foot="close">닫기</button>',
    onMount: ({ bodyEl, footEl }) => {
      friendsSheetEl = bodyEl;
      footEl.querySelector('[data-fr-foot="close"]').addEventListener('click', closeModal);
      /* 클릭은 bindEvents 에서 `els.modalBody` 에 한 번만 붙인다(모달을 여러 번 열어도 안 쌓임) */
      modalCleanup = () => { friendsSheetEl = null; };
    },
  });
}

async function onFriendsSheetClick(ev) {
  const colorBtn = ev.target.closest('[data-fr-color]');
  if (colorBtn) {
    friendsDraftColor = colorBtn.dataset.frColor;
    refreshFriendsSheet();
    return;
  }
  const btn = ev.target.closest('[data-fr]');
  if (!btn || btn.disabled) return;
  const act = btn.dataset.fr;
  const share = state.friends.share;

  if (act === 'toggle-share') {
    if (share.on) { askFriendsRevoke(); return; }
    btn.disabled = true;
    share.on = true;
    share.error = '';
    friendsSaveShare();
    refreshFriendsSheet();
    try {
      await friendsUpload({ force: true });
      toast('내 일정 공유를 켰어요. 친구에게 공유 코드를 알려 주세요.', '👥');
    } catch (err) {
      toast((err && err.message) || '내 일정을 올리지 못했어요.', '⚠️');
    }
    refreshFriendsSheet();
    return;
  }

  if (act === 'save-nick') {
    const input = $('#frNick', friendsSheetEl || document);
    const nick = String((input && input.value) || '').replace(/\s+/g, ' ').trim().slice(0, 24);
    share.nickname = nick;
    friendsSaveShare();
    btn.disabled = true;
    try {
      await friendsUpload({ force: true });
      toast(nick ? `별명을 ‘${nick}’(으)로 저장했어요.` : '별명을 지웠어요. 친구 달력에는 ‘친구’로 보여요.', '✏️');
    } catch (err) {
      toast((err && err.message) || '별명을 올리지 못했어요.', '⚠️');
    }
    refreshFriendsSheet();
    return;
  }

  if (act === 'retry-upload') {
    btn.disabled = true;
    try {
      await friendsUpload({ force: true });
      toast('내 일정을 올렸어요. 친구에게 공유 코드를 알려 주세요.', '👥');
    } catch (err) {
      toast((err && err.message) || '아직 올리지 못했어요.', '⚠️');
    }
    refreshFriendsSheet();
    return;
  }

  if (act === 'copy-code') {
    if (!share.code) { toast('아직 공유 코드가 없어요.', '👥'); return; }
    const ok = await copyText(share.code);
    toast(ok ? '공유 코드를 복사했어요. 친구에게 보내 주세요.' : `공유 코드: ${share.code}`, ok ? '📋' : '👥');
    return;
  }

  if (act === 'rotate') {
    if (!share.code || !share.writeKey) { toast('먼저 내 일정 공유를 켜 주세요.', '👥'); return; }
    confirmDialog({
      title: '🔁 공유 코드 재발급',
      message: '새 코드를 만들면 <b>예전 코드를 가진 친구는 내 일정을 볼 수 없어요.</b><br>친구에게 새 코드를 다시 알려 주셔야 해요.',
      confirmLabel: '재발급',
      onConfirm: async () => {
        try {
          const data = await friendsFetchApi('/friends/rotate', { method: 'POST', payload: { shareCode: share.code, writeKey: share.writeKey } });
          share.code = String((data && data.shareCode) || share.code).toUpperCase();
          share.updatedAt = String((data && data.updatedAt) || share.updatedAt);
          share.error = '';
          friendsSaveShare();
          toast('새 공유 코드를 만들었어요. 친구에게 알려 주세요.', '🔁');
        } catch (err) {
          share.error = (err && err.message) || '코드를 재발급하지 못했어요.';
          friendsSaveShare();
          toast(share.error, '⚠️');
        }
        openFriendsSheet();
      },
    });
    return;
  }

  if (act === 'revoke') { askFriendsRevoke(); return; }

  if (act === 'add-friend') {
    const codeInput = $('#frAddCode', friendsSheetEl || document);
    const nickInput = $('#frAddNick', friendsSheetEl || document);
    const code = normFriendCode(codeInput && codeInput.value);
    const nick = String((nickInput && nickInput.value) || '').replace(/\s+/g, ' ').trim().slice(0, 24);
    if (!friendShareCodeValid(code)) {
      toast('공유 코드를 확인해 주세요(영문·숫자 8~24자).', '👥');
      if (codeInput) codeInput.focus();
      return;
    }
    if (share.code && code === share.code) { toast('내 공유 코드예요. 친구 코드를 넣어 주세요.', '👥'); return; }
    if (state.friends.list.some((f) => f.code === code)) { toast('이미 등록한 친구예요.', '👥'); return; }
    btn.disabled = true;
    const friend = {
      code,
      nickname: nick || `친구 ${state.friends.list.length + 1}`,
      color: (FRIEND_COLORS.find((c) => c.key === friendsDraftColor) || FRIEND_COLORS[0]).hex,
      visible: true,
      events: [],
      updatedAt: '',
      fetchedAt: 0,
      error: '',
    };
    try {
      await friendsFetchOne(friend);
      state.friends.list.push(friend);
      friendsSaveList();
      renderCalendar();
      toast(`${friend.nickname} 님의 일정 ${friend.events.length}건을 받았어요.`, '👥');
    } catch (err) {
      friend.error = (err && err.message) || '친구 일정을 받지 못했어요.';
      state.friends.list.push(friend);
      friendsSaveList();
      renderCalendar();
      toast(`${friend.nickname} 님을 등록했어요. 일정은 나중에 다시 확인할게요.`, '👥');
    }
    refreshFriendsSheet();
    return;
  }

  if (act === 'toggle-friend') {
    const code = String(btn.dataset.code || '').toUpperCase();
    const friend = state.friends.list.find((f) => f.code === code);
    if (!friend) return;
    friend.visible = !friend.visible;
    friendsSaveList();
    renderCalendar();
    refreshFriendsSheet();
    if (friend.visible && (!friend.fetchedAt || (Date.now() - friend.fetchedAt) > FRIENDS_FETCH_TTL)) {
      friendsFetchAll().catch(() => {});
    }
    return;
  }

  if (act === 'del-friend') {
    const code = String(btn.dataset.code || '').toUpperCase();
    const friend = state.friends.list.find((f) => f.code === code);
    if (!friend) return;
    confirmDialog({
      title: '친구 삭제',
      message: `<b>${esc(friend.nickname || '친구')}</b> 님의 일정을 내 달력에서 지웁니다.<br>내 일정 공유는 그대로예요.`,
      confirmLabel: '삭제',
      danger: true,
      onConfirm: async () => {
        state.friends.list = state.friends.list.filter((f) => f.code !== code);
        friendsSaveList();
        renderCalendar();
        openFriendsSheet();
        toast('친구를 지웠어요.', '🗑️');
      },
    });
    return;
  }

  if (act === 'refresh') {
    btn.disabled = true;
    const before = btn.textContent;
    btn.textContent = '⏳ 받는 중…';
    try {
      const res = await friendsFetchAll({ force: true });
      toast(res.total ? `친구 일정 ${res.ok}/${res.total}명을 새로 받았어요.` : '등록된 친구가 없어요.', '🔄');
    } catch (err) {
      toast((err && err.message) || '친구 일정을 받지 못했어요.', '⚠️');
    }
    btn.disabled = false;
    btn.textContent = before;
    refreshFriendsSheet();
  }
}

function askFriendsRevoke() {
  const share = state.friends.share;
  confirmDialog({
    title: '공유 끄기',
    message: '서버에 올린 내 관극 일정을 <b>바로 지웁니다.</b><br>예전 공유 코드로는 아무도 볼 수 없게 돼요. 내 기기의 기록은 그대로 남아요.',
    confirmLabel: '공유 끄기',
    danger: true,
    onConfirm: async () => {
      let deleted = false;
      if (share.code && share.writeKey) {
        try {
          await friendsFetchApi('/friends/share', { method: 'DELETE', payload: { shareCode: share.code, writeKey: share.writeKey } });
          deleted = true;
        } catch (err) {
          /* 서버에 이미 없으면(404) 그것도 끈 것으로 본다 */
          if (err && err.status === 404) deleted = true;
          else toast((err && err.message) || '서버에서 지우지 못했어요. 잠시 뒤 다시 시도해 주세요.', '⚠️');
        }
      }
      if (!deleted && share.code && share.writeKey) { openFriendsSheet(); return; }
      state.friends.share = friendsShareShape({ on: false });
      friendsSaveShare();
      if (friendsUploadTimer) clearTimeout(friendsUploadTimer);
      openFriendsSheet();
      toast('내 일정 공유를 껐어요. 서버에서도 지웠어요.', '👥');
    },
  });
}

function blobDataUrl(blob) {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    } catch (_) { resolve(''); }
  });
}

/* 공지 한 항목(이벤트·회차)마다 작품 검증 — 계획서의 필수 단계 */
function validateAutoNoticeItem(row, { rawText, sourceUrl, show }) {
  const item = row.item || {};
  const own = row.kind === 'event'
    ? [item.title, item.place, item.desc, item.timeText].filter(Boolean).join('\n')
    : [item.date, item.time, (Array.isArray(item.cast) ? item.cast : []).join(' ')].filter(Boolean).join(' ');
  const text = [rawText, own].filter(Boolean).join('\n');
  return validateNoticeForShow(text, show, {
    url: sourceUrl,
    catalogShows: state.shows,
    dates: row.kind === 'event' ? [item.dateStart, item.dateEnd].filter(Boolean) : [item.date],
    /* 캐스팅표에는 작품 이름이 드물어, 이름이 없는 것만으로 막지는 않는다 */
    quietUncertain: row.kind === 'perf',
  });
}

/* ── 27차 수정 — 중복 판정 강화 ─────────────────────────────────────
   26차까지는 제목이 **완전히 같을 때**만 같은 이벤트로 봤다. 그래서
   `[공지] 2차 스페셜 커튼콜 위크` 와 `2차 스페셜 커튼콜 위크 안내` 처럼
   앞뒤 표기만 다른 같은 공지가 목록에 두 번 남았다. 이제 세 갈래로 본다.
     ① 같은 원문 링크 — 쿼리·트레일링 슬래시를 떼고 twitter.com↔x.com 을 맞춘다
     ② 제목 포함 관계 — 짧은 쪽이 4글자 이상이고 긴 쪽에 들어 있으면 같은 것
     ③ 기간이 겹치고 핵심 낱말이 겹침 — `안내`·`이벤트` 같은 껍데기 낱말을 뺀
        낱말이 절반 이상 겹치면 같은 것
   단 `1차`·`2차`·`3회`처럼 차수를 가리키는 말이 서로 다르면 다른 이벤트로 둔다. */
const EVENT_TITLE_STOP = new Set([
  '공지', '공지사항', '안내', '이벤트', '특별', '혜택', '진행', '대상', '참여',
  '관련', '모집', '확정', '공개', '일정', '기간', '당첨', '발표', '현장', '온라인',
  '스페셜', '위크',
  /* 40차 수정 — `데이`·`증정`은 이벤트 이름을 가르지 못하는 껍데기 낱말이다.
     이것만 겹치면 다른 이벤트가 같은 것으로 묶였다(사춘기: `트리플 적립 데이`·
     `팔찌 증정 데이`가 `앵콜 데이`로, `쿠폰팩 증정`이 `미공개 프로필 엽서
     증정`으로 합쳐져 달력에서 사라졌다). */
  '데이', '증정',
]);
const EVENT_JOSA = /(에서|에게|으로|부터|까지|이라고|라고|에는|에도|와|과|을|를|이|가|은|는|의|에|도|만|로|들)$/;

/* 28차 수정 — 제목 앞의 머리표시(`[공지]`)·이모지·기호(`✓` `🖥️` `🧱`)를 떼고 본다.
   같은 공지를 여러 번 등록하면 `✓`(공지 본문의 체크 표시)나 공지 태그 이모지가
   제목 앞에 붙은 채로 달력에 남아, 같은 이벤트인데도 다른 제목으로 보였다. */
function stripEventDecor(value) {
  let s = String(value || '');
  for (let i = 0; i < 4; i += 1) {
    const next = s
      .replace(/^\s*(?:\[[^\]]*\]|【[^】]*】|\([^)]*\))\s*/, '')   /* [공지] (안내) */
      .replace(/^[^0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ]+/, '');                 /* ✓ 🖥️ 🧱 🎉 */
    if (next === s) break;
    s = next;
  }
  /* 끝의 말줄임(`…`, `...`) — 달력 띠에서 잘려 저장된 제목 */
  return s.replace(/(?:\.{2,}|…)+\s*$/, '').replace(/\s+/g, ' ').trim();
}

function eventTitleKey(value) {
  return stripEventDecor(value).replace(/[\s·ㆍ\-–—()[\]{}]/g, '').toLowerCase();
}

/* 제목↔본문 대조용 — 기호·띄어쓰기를 모두 떼고 글자와 숫자만 남긴다 */
function eventTextCore(value) {
  return String(value || '').replace(/[^0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ]+/g, '').toLowerCase();
}

/* 한쪽 제목이 다른 쪽 본문(desc)에 그대로 들어 있는가 — 같은 공지가 제목 칸과 설명 칸을
   뒤바꿔 두 번 등록된 경우(예: `✓ 공연 종료 후 진행되는 …` ↔ `2차 스페셜 커튼콜 위크 안내`)를 잡는다. */
function eventTitleInBody(titleValue, descValue) {
  const t = eventTextCore(stripEventDecor(titleValue));
  const d = eventTextCore(descValue);
  return t.length >= 4 && d.length >= 4 && d.includes(t);
}

/* 원문 링크 비교용 — 트윗 주소는 쿼리·슬래시·도메인 표기가 달라도 같은 글로 본다 */
function eventUrlKey(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^(www|m|mobile)\./i, '');
  const cut = s.indexOf('/');
  const host = (cut < 0 ? s : s.slice(0, cut)).toLowerCase();
  let path = cut < 0 ? '' : s.slice(cut);
  path = path.replace(/[?#].*$/, '').replace(/\/+$/, '').replace(/\/i\/web\/status\//i, '/status/');
  const h = host === 'twitter.com' ? 'x.com' : host;
  if (h === 'x.com') {
    /* 트윗 번호만 같으면 같은 글 — /<계정>/status/<번호> · /i/web/status/<번호> 모두 */
    const m = /\/status\/(\d+)/i.exec(path);
    if (m) return `x.com/status/${m[1]}`;
  }
  return `${h}${path}`;
}

/* 이벤트가 걸친 날짜 — `dates` 배열과 기간(dateStart/dateEnd, startDate/endDate) 모두 읽는다 */
function eventDateList(ev) {
  const out = [];
  const push = (v) => {
    const s = String(v || '').trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s) && !out.includes(s)) out.push(s);
  };
  if (!ev || typeof ev !== 'object') return out;
  (Array.isArray(ev.dates) ? ev.dates : []).forEach(push);
  const from = String(ev.dateStart || ev.startDate || '').slice(0, 10);
  const to = String(ev.dateEnd || ev.endDate || '').slice(0, 10);
  push(from);
  push(to);
  /* 기간만 있는 항목은 교집합을 볼 수 있게 사이 날짜를 채운다 */
  if (from && to && to > from) for (const d of datesBetween(from, to)) push(d);
  return out.sort();
}

/* 차수 표기(1차·2회·3주년) — 서로 다르면 같은 이름이라도 다른 이벤트다 */
function eventOrdinals(value) {
  const s = String(value || '').replace(/\s+/g, '');
  const out = [];
  const re = /제?\d+(?:차|회|기|탄|주년)/g;
  let m;
  while ((m = re.exec(s))) if (!out.includes(m[0])) out.push(m[0]);
  return out.sort();
}

/* 제목 핵심 낱말 — 괄호 주석·조사·껍데기 낱말을 뺀다 */
function eventTokens(value) {
  const cleaned = String(value || '')
    .replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}|【[^】]*】/g, ' ')
    .replace(/[^0-9a-zA-Z가-힣ㄱ-ㅎㅏ-ㅣ]+/g, ' ')
    .trim();
  if (!cleaned) return [];
  const out = [];
  for (let t of cleaned.split(/\s+/)) {
    if (!t || EVENT_TITLE_STOP.has(t) || /^\d+$/.test(t)) continue;
    if (t.length >= 3) {
      const cut = t.replace(EVENT_JOSA, '');
      if (cut.length >= 2) t = cut;
    }
    if (EVENT_TITLE_STOP.has(t) || /^\d+$/.test(t)) continue;
    if (!out.includes(t)) out.push(t);
  }
  return out;
}

/* 'strong' = 같은 이벤트로 봐도 되는 제목 / 'weak' = 기간이 겹칠 때만 같은 것 */
function eventTitleMatch(a, b) {
  const ka = eventTitleKey(a);
  const kb = eventTitleKey(b);
  if (!ka || !kb) return 'none';
  const oa = eventOrdinals(a);
  const ob = eventOrdinals(b);
  if (oa.length || ob.length) {
    if (oa.length !== ob.length || oa.some((x) => !ob.includes(x))) return 'none';
  }
  if (ka === kb) return 'strong';
  const short = ka.length <= kb.length ? ka : kb;
  const long = short === ka ? kb : ka;
  if (short.length >= 4 && long.includes(short)) return 'strong';
  const ta = eventTokens(a);
  const tb = eventTokens(b);
  if (!ta.length || !tb.length) return 'none';
  const common = ta.filter((t) => tb.includes(t));
  if (!common.length) return 'none';
  const onlyA = ta.filter((t) => !tb.includes(t));
  const onlyB = tb.filter((t) => !ta.includes(t));
  if (!onlyA.length || !onlyB.length) return 'strong';
  /* 40차 수정 — `weak`(기간이 겹칠 때만 같은 것)로 보려면 겹치는 낱말이
     두 개 이상이거나, 세 글자 이상의 낱말 하나는 있어야 한다.
     짧은 껍데기 낱말(`데이`·`증정` 등) 하나로 묶이면 다른 이벤트가 사라진다. */
  const solid = common.some((t) => t.length >= 3) || common.length >= 2;
  if (!solid) return 'none';
  return common.length / Math.min(ta.length, tb.length) >= 0.5 ? 'weak' : 'none';
}

/* 한 응답 안에서 온 항목끼리 — 링크는 모두 같은 공지 주소라 제목·기간으로만 본다 */
function sameEventByTitle(a, b) {
  const m = eventTitleMatch(a && a.title, b && b.title);
  if (m === 'strong') return true;
  if (m !== 'weak') return false;
  const da = eventDateList(a || {});
  const db = eventDateList(b || {});
  return da.some((d) => db.includes(d));
}

function matchEvent(events, item) {
  const list = Array.isArray(events) ? events : [];
  if (!item || typeof item !== 'object') return null;
  /* 40·44차 — 제목이 같아도 기간이 겹치지 않거나(인접 포함) 원문·id 가 다른
     공식 이벤트면 새 회차의 이벤트다 */
  const titleHit = list.find((ev) => ev && sameEventByTitle(item, ev)
    && !officialEventsDiffer(item, ev) && eventOccurrenceClose(item, ev));
  if (titleHit) return { ev: titleHit, why: 'title' };
  const urlKey = eventUrlKey(item.url || item.sourceUrl || item.link);
  if (!urlKey) return null;
  const urlHit = list.find((ev) => ev && urlKey === eventUrlKey(ev.url || ev.sourceUrl || ev.link));
  if (!urlHit) return null;
  /* 한 공지에 실린 여러 이벤트 — 양쪽 다 차수 표기(1차·2차)를 쓰는데 서로 다르면 다른 것 */
  const oa = eventOrdinals(item.title);
  const ob = eventOrdinals(urlHit.title);
  if (oa.length && ob.length && (oa.length !== ob.length || oa.some((x) => !ob.includes(x)))) return null;
  return { ev: urlHit, why: 'url' };
}

function findSameEvent(events, item) {
  const hit = matchEvent(events, item);
  return hit ? hit.ev : null;
}

/* ── 28차 수정 — 이미 저장된 중복 이벤트 정리 ──────────────────────
   27차까지의 중복 판정은 **한 번의 공지 응답 안에서만** 쓰였다. 그래서 표기만 달리
   여러 번 등록된 이벤트가 달력에 그대로 쌓였다(브로큰 넘버스 12/15 칸 —
   `✓ 유료 티켓 1매당 멜로디 카드 1매 증정` + `🖥️ 멜로디 카드 증정 위크 안내`,
   `✓ 공연 종료 후 진행되는 스페셜 커튼콜 시에만 플래시 없이 촬…` +
   `🧱 2차 스페셜 커튼콜 위크 안내` + `2차 스페셜 커튼콜 위크`).
   저장된 이벤트끼리 볼 때는 ① 27차 판정(제목·차수·기간)에 ② **제목↔본문 대조**를
   더한다. 한쪽 제목이 다른 쪽 본문에 그대로 들어 있으면 제목 칸과 설명 칸이
   뒤바뀐 같은 이벤트로 본다(이때는 `2차` 표기가 한쪽에만 있어도 같은 것으로 본다).
   원문 링크로는 묶지 않는다 — 공지 하나에 서로 다른 이벤트가 여럿 실릴 수 있다. */
/* ── 40차 수정 — 두 이벤트 기간 사이의 날짜 간격 ────────────────────
   같은 이름의 이벤트라도 **기간이 떨어져 있으면 다른 회차의 이벤트**다.
   사춘기의 `앵콜 데이`(11/24~11/29)와 `앵콜 데이`(12/15~12/20)가 제목만 같다는
   이유로 하나로 합쳐져 11/24~12/20 한 달짜리 띠로 보이던 문제를 막는다.
   겹치면 0, 떨어져 있으면 사이에 낀 날짜 수(11/29·12/15 → 15일).
   한쪽이라도 날짜가 없으면 판단하지 않는다(null) — 예전처럼 제목으로만 본다. */
function eventRangeGapDays(a, b) {
  const da = eventDateList(a || {});
  const db = eventDateList(b || {});
  if (!da.length || !db.length) return null;
  const dayNo = (s) => {
    const t = Date.parse(`${String(s || '').slice(0, 10)}T00:00:00Z`);
    return Number.isFinite(t) ? Math.round(t / 86400000) : NaN;
  };
  const a1 = dayNo(da[0]);
  const a2 = dayNo(da[da.length - 1]);
  const b1 = dayNo(db[0]);
  const b2 = dayNo(db[db.length - 1]);
  if (![a1, a2, b1, b2].every(Number.isFinite)) return null;
  if (a2 < b1) return b1 - a2 - 1;
  if (b2 < a1) return a1 - b2 - 1;
  return 0;
}

/* 44차 — 같은 이름이라도 **기간이 실제로 겹칠 때만** 같은 이벤트로 본다.
   예전에는 2일 이하 간격(인접)도 같은 것으로 봤는데, 월요일 휴관 때문에
   지난주 일요일에 끝난 `링크위크 타임세일`(12/7~13)과 이번주 화요일에 시작한
   `타임세일`(12/15~20)이 하나로 합쳐져 12/14가 빈 채 하루짜리 띠로 끊겨 보였다. */
const STORED_EVENT_SAME_GAP_DAYS = 0;

/* 같은 회차로 볼 만큼 가까운가 (날짜를 모를 때는 예전처럼 같은 것으로 본다) */
function eventOccurrenceClose(a, b) {
  const gap = eventRangeGapDays(a, b);
  return gap == null || gap <= STORED_EVENT_SAME_GAP_DAYS;
}

/* 공용 카탈로그의 공식 이벤트인가 (`evt_` 로 시작하는 id 는 공지에서 만든 것) */
function isCatalogEvent(ev) {
  return !!(ev && ev.id && !/^evt[_-]/i.test(String(ev.id)));
}

/* 공식 이벤트끼리 id·원문 주소가 다르면 서로 다른 이벤트로 굳게 본다.
   44차 — 같은 이름이라도 원문이 다른 두 공지(주간 타임세일 등)를 합치지 않게. */
function officialEventsDiffer(a, b) {
  if (!isCatalogEvent(a) || !isCatalogEvent(b)) return false;
  if (String(a.id) !== String(b.id)) return true;
  const ua = eventUrlKey(a.url || a.sourceUrl);
  const ub = eventUrlKey(b.url || b.sourceUrl);
  return !!(ua && ub && ua !== ub);
}

function sameStoredEvent(a, b) {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (a === b) return true;
  if (a.id && b.id && a.id === b.id) return true;
  /* 44차 — 원문·id 가 다른 공식 카탈로그 이벤트는 합치지 않는다 */
  if (officialEventsDiffer(a, b)) return false;
  /* ① 27차 규칙 — 제목 포함 관계·핵심 낱말(차수 표기가 다르면 다른 이벤트)
     40차 — 제목이 같아도 기간이 떨어져 있으면 합치지 않는다
     44차 — 기간이 실제로 겹칠 때만 같은 이벤트(인접 허용 없음) */
  if (sameEventByTitle(a, b) && eventOccurrenceClose(a, b)) return true;
  /* ② 제목↔본문 — 기간이 겹칠 때만 */
  const da = eventDateList(a);
  const dbList = eventDateList(b);
  if (da.length && dbList.length && !da.some((d) => dbList.includes(d))) return false;
  return eventTitleInBody(a.title, b.desc) || eventTitleInBody(b.title, a.desc);
}

/* 어느 쪽을 남길까 — 앞 기준이 뒤 기준을 이긴다.
   ① 공용 카탈로그 기본 이벤트(`evt_` 로 시작하지 않는 공식 id, 예: `ev-bn-curtain2`)
   ② 공지 본문 체크 표시(`✓`)로 시작하지 않는 이름 ③ 말줄임으로 잘리지 않은 제목
   ④ 앞에 이모지·기호가 없는 이름 ⑤ 짧은 제목 ⑥ 원문·본문·장소·시간이 더 찬 쪽 */
function eventKeepScore(ev) {
  if (!ev || typeof ev !== 'object') return -1;
  const title = String(ev.title || '').trim();
  const official = ev.id && !/^evt[_-]/i.test(String(ev.id)) ? 1 : 0;
  const clean = title && !/^[✓✔☑☐·•※]/.test(title) ? 1 : 0;
  const whole = title && !/(?:\.{2,}|…)\s*$/.test(title) ? 1 : 0;
  const plain = title && !/^[^0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ]/.test(title) ? 1 : 0;
  const short = title.length && title.length <= 20 ? 2 : (title.length <= 32 ? 1 : 0);
  const rich = ['url', 'desc', 'place', 'timeText']
    .filter((key) => String(ev[key] || '').trim()).length;
  return official * 10000 + clean * 1000 + whole * 100 + plain * 10 + short * 2 + rich;
}

/* 남기는 쪽의 빈 칸을 다른 쪽에서 채운다 — 없는 정보를 잃지 않게 */
function mergeStoredEvent(base, extra) {
  const out = { ...base };
  for (const key of ['url', 'desc', 'place', 'timeText']) {
    const mine = String(out[key] || '').trim();
    const other = String(extra[key] || '').trim();
    out[key] = other.length > mine.length ? other : mine;
  }
  const dates = Array.from(new Set([...eventDateList(base), ...eventDateList(extra)])).sort();
  if (dates.length) {
    out.dates = dates;
    out.dateStart = dates[0];
    out.dateEnd = dates[dates.length - 1];
  }
  if (!String(out.title || '').trim()) out.title = String(extra.title || '').trim();
  if (!out.source && extra.source) out.source = extra.source;
  if (extra.edited) out.edited = true;
  return out;
}

/* 작품 하나의 저장된 이벤트에서 같은 것끼리 묶어 1건씩만 남긴 새 배열을 만든다.
   저장은 하지 않는다(부르는 쪽에서 `db.put`). */
function dedupeStoredShowEvents(show) {
  const before = Array.isArray(show && show.events) ? show.events.length : 0;
  const list = (Array.isArray(show && show.events) ? show.events : []).filter((ev) => ev && typeof ev === 'object');
  const groups = [];
  for (const ev of list) {
    const hits = groups.filter((g) => g.members.some((m) => sameStoredEvent(ev, m)));
    if (!hits.length) { groups.push({ members: [ev] }); continue; }
    /* 두 묶음에 다 걸리면 하나로 합친다 (A≈B, B≈C 인데 A·C 는 따로 보이는 경우) */
    const keep = hits[0];
    keep.members.push(ev);
    for (const other of hits.slice(1)) {
      keep.members.push(...other.members);
      groups.splice(groups.indexOf(other), 1);
    }
  }
  const events = groups.map(({ members }) => {
    let base = members[0];
    for (const ev of members) if (eventKeepScore(ev) > eventKeepScore(base)) base = ev;
    return members.reduce((acc, ev) => (ev === base ? acc : mergeStoredEvent(acc, ev)), { ...base });
  }).sort((a, b) => String(a.dateStart || '').localeCompare(String(b.dateStart || ''))
    || String(a.title || '').localeCompare(String(b.title || ''), 'ko'));
  return { events, removed: Math.max(0, before - events.length), kept: groups.length };
}

/* ── 한 번의 응답 안 중복 제거(27차) ───────────────────────────────
   비전과 글자 파서가 같은 회차·이벤트를 두 번 담아 오면 1건만 남긴다.
   회차는 출연진이 더 많은 쪽, 이벤트는 비어 있는 칸을 채운 쪽을 남긴다. */
function richerText(a, b) {
  const x = String(a == null ? '' : a).trim();
  const y = String(b == null ? '' : b).trim();
  return y.length > x.length ? y : x;
}

function mergeNoticeEvent(base, extra) {
  if (String(extra.title || '').trim()) {
    const better = !String(base.title || '').trim()
      || (base.confidence === 'low' && extra.confidence !== 'low')
      || (base.confidence === extra.confidence && String(extra.title).length > String(base.title).length);
    if (better) base.title = extra.title;
  }
  const starts = [base.dateStart, extra.dateStart].map((v) => String(v || '').slice(0, 10)).filter(Boolean).sort();
  const ends = [base.dateEnd, extra.dateEnd].map((v) => String(v || '').slice(0, 10)).filter(Boolean).sort();
  base.dateStart = starts[0] || base.dateStart || '';
  base.dateEnd = ends.length ? ends[ends.length - 1] : '';
  if (base.dateEnd && base.dateEnd <= base.dateStart) base.dateEnd = '';
  base.timeText = richerText(base.timeText, extra.timeText);
  base.place = richerText(base.place, extra.place);
  base.desc = richerText(base.desc, extra.desc);
  base.url = base.url || extra.url || '';
  if (extra.confidence === 'high') base.confidence = 'high';
  return base;
}

function dedupeNoticeEvents(list) {
  const out = [];
  let merged = 0;
  for (const ev of (Array.isArray(list) ? list : [])) {
    if (!ev || typeof ev !== 'object') continue;
    const same = out.find((prev) => sameEventByTitle(ev, prev) && eventOccurrenceClose(ev, prev));
    if (same) { merged += 1; mergeNoticeEvent(same, ev); continue; }
    out.push({ ...ev });
  }
  return { list: out, merged };
}

function dedupeNoticePerformances(list) {
  const out = [];
  const byKey = new Map();
  let merged = 0;
  for (const p of (Array.isArray(list) ? list : [])) {
    if (!p || typeof p !== 'object') continue;
    const date = String(p.date || '').slice(0, 10);
    /* 회차는 `HH:MM` 으로 읽히는 것만 — 등록 단계에서도 이 형식만 받는다 */
    const time = normTime(p.time);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !time) continue;
    const cast = (Array.isArray(p.cast) ? p.cast : [p.cast])
      .map((n) => String(n || '').trim()).filter(Boolean);
    const key = `${date}|${time}`;
    const prev = byKey.get(key);
    if (prev) {
      merged += 1;
      if (cast.length > prev.cast.length) prev.cast = cast;
      continue;
    }
    const row = { ...p, date, time, cast };
    byKey.set(key, row);
    out.push(row);
  }
  return { list: out, merged };
}

/* 중계 서버 주소가 아직 없을 때 — 혼란 없이 설정으로 이끈다 */
function openWorkerSetupGuide(show) {
  openModal({
    title: '✨ 공지 자동 찾기',
    body: `
      <p class="set-note">중계 서버(Cloudflare Worker) 주소를 설정에 넣으면 <b>X·공홈·이미지 공지도 버튼 한 번으로 자동 등록</b>됩니다.</p>
      <ul class="ev-offer-list">
        <li><b>1</b> — Cloudflare 무료 계정으로 중계 서버를 만들고(<b>5분</b> · 카드 등록 없음)</li>
        <li><b>2</b> — 나온 주소를 ⚙️ 설정 → <b>✨ 자동 등록 중계 서버</b> 에 넣고 <b>연결 확인</b></li>
        ${show ? `<li><b>3</b> — 다시 이 작품의 <b>✨ 공지 자동 찾기</b> 를 누르면 공지를 읽어 회차·이벤트를 찾아요</li>` : ''}
      </ul>
      <p class="set-note">서버 없이도 지금처럼 <b>＋ 회차 등록</b> 안의 <b>📷 캐스팅표 OCR · 🔗 공지 링크</b> 로 채울 수 있어요.</p>`,
    foot: '<button type="button" class="btn ghost" data-act="cancel">닫기</button>'
      + '<button type="button" class="btn primary" data-act="go">설정으로 이동</button>',
    onMount: ({ footEl }) => {
      footEl.querySelector('[data-act="cancel"]').addEventListener('click', closeModal);
      footEl.querySelector('[data-act="go"]').addEventListener('click', () => {
        closeModal();
        openSettings('setWorker');
      });
    },
  });
}

/* ── 공지 자동 찾기 모달 ─────────────────────────────────────────── */
function openAutoNotice(show) {
  if (!show) return;
  /* 58차 — 중계 서버가 없어도 2번(개별 공지 글·캡처)은 기기에서 직접 읽는다.
     예전에는 서버 안내만 띄우고 끝나서 아무것도 못 했다. */
  const hasWorker = !!workerUrlNow();

  /* 31차 — 드롭다운에도 정식 예매처만 (숨긴 예매 링크는 공지 읽기 대상으로도 고를 수 없게) */
  const links = officialLinksOf(show).filter(isVisibleOfficialLink);
  /* 29차 — 공식 X 계정이 있으면 그것을 기본으로 고른다. 공지 트윗 주소를 직접
     복사해 넣지 않아도 [✨ 공지 읽고 찾기] 한 번으로 최근 글·캐스팅표를 살핀다. */
  const profileLink = links.find((l) => xProfileHandleOf(l.url)) || null;
  const defaultProfile = profileLink ? xProfileHandleOf(profileLink.url) : '';
  const firstLink = profileLink
    ? String(profileLink.url || '')
    : (links.length ? String(links[0].url || '') : '');
  const options = links.map((l) => {
    const isX = /(^|\.)(x|twitter)\.com$/i.test(linkHostOf(l.url));
    const isProfile = !!xProfileHandleOf(l.url);
    return `<option value="${esc(l.url)}"${l === profileLink ? ' selected' : ''}>${esc(`${isProfile ? 'X 계정' : (isX ? 'X 글' : '공홈')} · ${l.label || linkHostOf(l.url)}`)}</option>`;
  }).join('');

  openModal({
    title: '✨ 공지 자동 찾기',
    wide: true,
    body: `
      <p class="set-note"><b>${esc(show.title)}</b>의 공지를 읽어 <b>회차·이벤트</b>를 찾아요. <b>1번</b>은 공식 계정·홈페이지를, <b>2번</b>은 넣은 공지 하나만 읽어요. 다른 공연 공지·기간 밖 항목은 등록 전에 자동으로 막습니다.</p>
      ${hasWorker ? '' : '<p class="ai-note warn an-noworker">중계 서버가 아직 설정되지 않았어요 — <b>2번</b>의 공지 글·캡처는 이 기기에서 직접 읽고, <b>1번</b>(공식 계정 스캔)만 서버가 필요해요. <button type="button" class="btn ghost sm" data-an="setworker">⚙️ 중계 서버 설정</button></p>'}
      <div class="an-box" data-an="sec1">
        <div class="an-box-head">
          <span class="an-no">1</span>
          <span class="an-box-title"><b>공식 계정 · 홈페이지 스캔</b><small>작품 공식 X 계정의 최근 글·캐스팅표를 훑어요</small></span>
        </div>
        <div class="form" id="anFormScan">
          ${links.length ? `<div class="field"><label for="anPick">작품 공식 링크</label><select id="anPick">${options}<option value="">직접 입력</option></select></div>` : ''}
          <div class="field">
            <label for="anUrl">공식 링크 · @계정명</label>
            <input type="text" id="anUrl" inputmode="text" value="${esc(firstLink)}" placeholder="@공식계정 또는 공식 홈페이지 주소" autocomplete="off" autocapitalize="off" spellcheck="false">
            <label class="an-linkx" data-an="linkx" hidden>
              <input type="checkbox" data-an="linkxChk" checked>
              <span><b data-an="linkxHandle"></b>를 이 작품의 공식 X 계정으로 연결·저장<small>스캔 결과가 0건이어도 연결은 그대로 남아요</small></span>
            </label>
            <p class="field-hint" data-an="linkxNote" hidden></p>
            <p class="field-hint">${defaultProfile
              ? `공식 X 계정 <b>@${esc(defaultProfile)}</b> — 그대로 <b>[🔍 공식 계정 스캔]</b>을 누르면 그 계정의 <b>최근 글·캐스팅표</b>를 살펴 회차·이벤트를 찾아요. 공지 하나만 읽으려면 <b>2번</b>을 쓰세요.`
              : '<b>@계정명</b> 만 적어도 그 계정을 이 작품의 공식 X 계정으로 연결하고 최근 글·캐스팅표를 살펴요. 공식 홈페이지 주소를 넣어도 돼요.'}</p>
          </div>
        </div>
        <div class="an-actions">
          <button type="button" class="btn ghost sm" data-an="linkonly" hidden>🔗 연결만 저장</button>
          <button type="button" class="btn soft sm" data-an="scan"${hasWorker ? '' : ' disabled title="중계 서버를 설정하면 공식 계정을 스캔할 수 있어요"'}>🔍 공식 계정 스캔</button>
        </div>
      </div>
      <div class="an-box is-direct" data-an="sec2">
        <div class="an-box-head">
          <span class="an-no">2</span>
          <span class="an-box-title"><b>개별 공지 링크 · 사진 · 글만 읽기</b><small>여기 넣은 것만 읽어요 — 1번의 공식 계정은 보내지 않아요${hasWorker ? '' : ' · 기기에서 직접 읽기'}</small></span>
        </div>
        <div class="form" id="anFormDirect">
          <div class="field">
            <label for="anDirectUrl">개별 공지 링크 <span class="field-hint" style="display:inline;font-weight:500">(선택)</span></label>
            <input type="text" id="anDirectUrl" inputmode="text" value="" placeholder="개별 공지 트윗(x.com/.../status/...) 또는 공지 페이지 주소" autocomplete="off" autocapitalize="off" spellcheck="false">
            <p class="field-hint an-direct-warn" data-an="directWarn" hidden></p>
          </div>
          <div class="field">
            <label for="anText">공지 글 <span class="field-hint" style="display:inline;font-weight:500">(선택)</span></label>
            <textarea id="anText" rows="3" placeholder="공지 글을 붙여넣으면 링크 없이도 찾아요"></textarea>
          </div>
        </div>
        <div class="ai-thumbs an-thumbs" data-an="thumb" hidden></div>
        <div class="an-actions">
          <button type="button" class="btn ghost sm" data-an="image">📷 공지 캡처 넣기</button>
          <button type="button" class="btn primary sm" data-an="direct">📄 이 공지만 읽기</button>
        </div>
      </div>
      <p class="ai-status" data-an="status" hidden></p>
      <div class="ai-extra" data-an="extra"></div>`,
    foot: '<button type="button" class="btn ghost" data-act="cancel">닫기</button>'
      + '<button type="button" class="btn primary" data-act="save" disabled>선택 항목 달력에 등록</button>',
    onMount: ({ bodyEl, footEl }) => {
      const parts = {
        status: $('[data-an="status"]', bodyEl),
        extra: $('[data-an="extra"]', bodyEl),
        thumb: $('[data-an="thumb"]', bodyEl),
      };
      const saveBtn = footEl.querySelector('[data-act="save"]');
      const urlEl = $('#anUrl', bodyEl);
      const directEl = $('#anDirectUrl', bodyEl);
      const textEl = $('#anText', bodyEl);
      const pickEl = $('#anPick', bodyEl);
      const directWarnEl = $('[data-an="directWarn"]', bodyEl);
      let pickedImage = '';   // data URL (공지 캡처)
      let pickedBlob = null;  // 58차 — 중계 서버 없이 OCR 로 읽을 때 쓰는 원본 Blob
      let rows = [];          // { idx, kind, item, check, dup, blocked, checked }
      let rawText = '';
      let sourceUrl = '';
      let busy = false;
      /* 31차 — 공지에서 읽은 배역별 출연진 (등록 시 작품 정보에 함께 저장) */
      let roleSuggest = { roles: [], castRoles: {} };

      /* 30차 — `@계정명`·`x.com/계정명` 한 줄로도 이 작품의 공식 X 계정을 연결한다 */
      const linkXRow = $('[data-an="linkx"]', bodyEl);
      const linkXChk = $('[data-an="linkxChk"]', bodyEl);
      const linkXHandle = $('[data-an="linkxHandle"]', bodyEl);
      const linkXNote = $('[data-an="linkxNote"]', bodyEl);
      const linkOnlyBtn = $('[data-an="linkonly"]', bodyEl);
      const showNow = () => showById(show.id) || show;
      const linkedHandle = (list) => ((list || []).map((l) => (xProfileHandleOf(l && l.url) || '').toLowerCase()).filter(Boolean));
      const hasHandle = (handle) => linkedHandle(officialLinksOf(showNow())).includes(String(handle || '').toLowerCase());

      const syncLinkX = () => {
        const x = normalizeXInput(urlEl.value);
        const has = x ? hasHandle(x.handle) : false;
        const need = !!(x && !has);
        if (linkXRow) linkXRow.hidden = !need;
        if (linkOnlyBtn) linkOnlyBtn.hidden = !need;
        if (need && linkXHandle) linkXHandle.textContent = `@${x.handle}`;
        if (linkXNote) {
          linkXNote.hidden = !(x && has);
          if (x && has) linkXNote.innerHTML = `이미 이 작품의 공식 X 계정 <b>@${esc(x.handle)}</b>로 연결돼 있어요.`;
        }
      };

      /* 입력값을 작품의 `officialLinks` 맨 앞에 저장한다 — 스캔 결과가 0건이어도 연결은 남는다 */
      const linkXAccount = async (x) => {
        const cur = showNow();
        if (!cur || !cur.id) return { ok: false, msg: '이 작품을 먼저 저장해야 X 계정을 연결할 수 있어요.' };
        const already = hasHandle(x.handle);
        if (!already) {
          const list = withXAccountLink(officialLinksOf(cur), x);
          await db.put('shows', { ...cur, officialLinks: list, updatedAt: new Date().toISOString() });
          await loadAll();
          if (state.showPage && state.showPage.showId === show.id) renderShowPage();
          if (pickEl) {
            const opt = document.createElement('option');
            opt.value = x.url;
            opt.textContent = `X 계정 · 공식 X (@${x.handle})`;
            pickEl.insertBefore(opt, pickEl.firstElementChild || null);
            pickEl.value = x.url;
          }
        }
        urlEl.value = x.url;
        syncLinkX();
        return { ok: true, added: !already };
      };

      urlEl.addEventListener('input', syncLinkX);
      syncLinkX();

      if (pickEl) {
        pickEl.addEventListener('change', () => {
          if (pickEl.value) urlEl.value = pickEl.value;
          syncLinkX();
        });
      }

      /* 38차 — 2번 칸에 `@계정명`·`x.com/계정명`(개별 글이 아님)을 넣으면 1번으로 안내한다.
         계정 주소가 2번 흐름에 섞이면 계정 스캔이 돌아 X 429 에 걸리기 때문이다. */
      const directProfile = () => (directEl ? normalizeXInput(directEl.value) : null);
      const syncDirectWarn = () => {
        if (!directWarnEl || !directEl) return;
        const x = directProfile();
        directWarnEl.hidden = !x;
        if (!x) { directWarnEl.innerHTML = ''; return; }
        directWarnEl.innerHTML = `X <b>계정 주소</b>(@${esc(x.handle)})예요 — 계정 전체를 훑으려면 <b>1번</b>의 [🔍 공식 계정 스캔]을 누르고, 2번에는 개별 공지 주소(x.com/…/status/…)나 사진·글만 넣어 주세요. <button type="button" class="btn ghost sm" data-an="directMove">1번으로 옮기기</button>`;
        const move = directWarnEl.querySelector('[data-an="directMove"]');
        if (move) {
          move.addEventListener('click', () => {
            if (urlEl) urlEl.value = x.url;
            directEl.value = '';
            syncLinkX();
            syncDirectWarn();
            setAiStatus(parts.status, 'done', `1번 칸으로 옮겼어요. [🔍 공식 계정 스캔]을 누르면 @${x.handle} 의 최근 글을 훑어요.`);
            if (urlEl) urlEl.focus();
          });
        }
      };

      const setThumb = () => {
        if (!parts.thumb) return;
        parts.thumb.hidden = !pickedImage;
        parts.thumb.innerHTML = pickedImage
          ? `<a href="${esc(pickedImage)}" target="_blank" rel="noopener noreferrer" title="공지 캡처 크게 보기"><img src="${esc(pickedImage)}" alt="공지 캡처"></a>`
          : '';
      };

      const syncSave = () => {
        const n = rows.filter((r) => r.checked).length;
        saveBtn.disabled = n === 0;
        saveBtn.textContent = n
          ? `선택 항목 달력에 등록 (${n})`
          : (rows.length ? '등록할 항목을 골라 주세요' : '선택 항목 달력에 등록');
      };

      const eventWhen = (item) => {
        const from = item.dateStart ? (fmtDateDot(item.dateStart) || item.dateStart) : '';
        const to = item.dateEnd && item.dateEnd !== item.dateStart ? (fmtDateDot(item.dateEnd) || item.dateEnd) : '';
        return [from && to ? `${from} ~ ${to}` : from, item.timeText, item.place].filter(Boolean).join(' · ');
      };
      const perfWhen = (item) => {
        const d = parseISO(item.date);
        return `${fmtDateDot(item.date) || item.date}${d ? `(${WEEKDAYS[d.getDay()]})` : ''} ${normTime(item.time) || item.time || ''}`.trim();
      };

      const rowHtml = (row) => {
        const badge = row.blocked
          ? '<span class="ai-tag an-tag-block">⛔ 차단</span>'
          : row.dup
            ? `<span class="ai-tag">${row.dupWhy === 'url' ? '같은 공지 링크' : '이미 있음'}</span>`
            : row.check && row.check.level === 'warn'
              ? '<span class="ai-tag">확인</span>'
              : row.item && row.item.confidence === 'low'
                ? '<span class="ai-tag">글자만 읽음</span>'
                : '';
        const main = `<span class="ai-row-main">
            <b>${row.kind === 'event' ? `🎉 ${esc(row.item.title || '')}` : esc(perfWhen(row.item || {}))}</b>
            <span class="ai-row-cast">${esc(row.kind === 'event'
              ? (eventWhen(row.item || {}) || '기간 미확인')
              : (Array.isArray(row.item.cast) && row.item.cast.length ? row.item.cast.join(' · ') : '출연진 미확인'))}</span>
            ${row.check && row.check.message ? `<span class="an-why">${esc(row.check.message)}</span>` : ''}
          </span>`;
        if (row.blocked) return `<div class="ai-row an-row is-block">${main}${badge}</div>`;
        return `<label class="ai-row an-row${row.dup ? ' is-dup' : ''}${row.checked ? '' : ' off'}">
            <input type="checkbox" data-anrow="${row.idx}"${row.checked ? ' checked' : ''}>
            ${main}${badge}
          </label>`;
      };

      /* 27차 — 한 응답 안 중복은 1건만, 이미 달력에 있는 항목은 기본으로 숨기고
         '이미 있는 항목 N건 보기'를 눌렀을 때만 보여 준다 */
      let showDup = false;
      let lastView = { notes: [], warnings: [], merged: 0 };
      const renderRows = (view = {}) => {
        lastView = { notes: [], warnings: [], merged: 0, ...view };
        const { notes, warnings, merged } = lastView;
        rows.forEach((row, i) => { row.idx = i; });
        const roleNote = roleSuggest.roles.length
          ? `<p class="ai-note">🎭 배역 ${roleSuggest.roles.length}개도 읽었어요 — ${esc(roleSuggest.roles.slice(0, 6).join(' · '))}${roleSuggest.roles.length > 6 ? ' …' : ''} <span class="ai-note-sub">(등록하면 작품 정보에 함께 저장돼요)</span></p>`
          : '';
        if (!rows.length) { parts.extra.innerHTML = roleNote; syncSave(); return; }
        const blockedRows = rows.filter((r) => r.blocked);
        const dupRows = rows.filter((r) => !r.blocked && r.dup);
        const newRows = rows.filter((r) => !r.blocked && !r.dup);
        const newEv = newRows.filter((r) => r.kind === 'event');
        const newPf = newRows.filter((r) => r.kind === 'perf');
        parts.extra.innerHTML = `
          ${roleNote}
          ${warnings.length ? `<p class="ai-note warn">${esc(warnings.join(' '))}</p>` : ''}
          ${notes.length ? `<p class="ai-note">${esc(notes.join(' · '))}</p>` : ''}
          ${merged ? `<p class="ai-note">같은 내용이 두 번 온 ${merged}건은 하나로 합쳤어요.</p>` : ''}
          ${newEv.length ? `<div class="ai-prev an-sec">
            <div class="ai-prev-head"><b>🎉 이벤트 ${newEv.length}개</b><span>체크한 것만 등록해요</span></div>
            ${newEv.map(rowHtml).join('')}
          </div>` : ''}
          ${newPf.length ? `<div class="ai-prev an-sec">
            <div class="ai-prev-head"><b>🗓 회차 ${newPf.length}개</b><span>체크한 것만 등록해요</span></div>
            ${newPf.map(rowHtml).join('')}
          </div>` : ''}
          ${!newRows.length ? `<p class="an-empty"><b>새로 등록할 항목이 없어요</b> — 모두 이미 달력에 있어요.</p>` : ''}
          ${dupRows.length ? `<div class="an-dup">
            <div class="an-dup-head">
              <span>이미 등록된 ${dupRows.length}건은 건너뛰었어요</span>
              <button type="button" class="btn ghost sm" data-an="dupToggle">${showDup ? '접기' : `[이미 있는 항목 ${dupRows.length}건 보기]`}</button>
            </div>
            <div class="an-dup-list"${showDup ? '' : ' hidden'}>${dupRows.map(rowHtml).join('')}</div>
          </div>` : ''}
          ${blockedRows.length ? `<div class="ai-prev an-sec">
            <div class="ai-prev-head"><b>⛔ 등록하지 않는 항목 ${blockedRows.length}개</b><span>다른 공연 공지이거나 공연 기간 밖이에요</span></div>
            ${blockedRows.map(rowHtml).join('')}
          </div>` : ''}`;
        const toggle = parts.extra.querySelector('[data-an="dupToggle"]');
        if (toggle) {
          toggle.addEventListener('click', () => { showDup = !showDup; renderRows(lastView); });
        }
        parts.extra.querySelectorAll('[data-anrow]').forEach((box) => {
          box.addEventListener('change', () => {
            const i = Number(box.dataset.anrow);
            if (!rows[i]) return;
            rows[i].checked = box.checked;
            const label = box.closest('.an-row');
            if (label) label.classList.toggle('off', !box.checked);
            syncSave();
          });
        });
        syncSave();
      };

      /* 58차 — 읽은 이벤트·회차를 목록으로 그리는 부분(중계 서버 결과·앱 직접 파싱 모두 여기로 모인다) */
      const applyParsed = ({ events: rawEvents = [], perfs: rawPerfs = [], notes = [], warnings = [], merged: extraMerged = 0 }) => {
        /* 27차 — 응답 안 중복을 먼저 1건으로 합친 뒤, 달력에 이미 있는 것과 대조한다 */
        const evDedupe = dedupeNoticeEvents(Array.isArray(rawEvents) ? rawEvents : []);
        const pfDedupe = dedupeNoticePerformances(Array.isArray(rawPerfs) ? rawPerfs : []);
        const events = evDedupe.list;
        const perfs = pfDedupe.list;
        const merged = evDedupe.merged + pfDedupe.merged + (Number(extraMerged) || 0);
        const existingPerf = new Map((Array.isArray(show.performances) ? show.performances : [])
          .map((p) => [`${p.date}|${normTime(p.time)}`, p]));
        const existingEvents = Array.isArray(show.events) ? show.events : [];

        for (const ev of events) rows.push({ kind: 'event', item: ev });
        for (const p of perfs) rows.push({ kind: 'perf', item: p });

        for (const row of rows) {
          row.check = validateAutoNoticeItem(row, { rawText, sourceUrl, show });
          const hit = row.kind === 'perf'
            ? (existingPerf.has(`${row.item.date}|${normTime(row.item.time)}`) ? { why: 'title' } : null)
            : matchEvent(existingEvents, row.item);
          row.dup = !!hit;
          row.dupWhy = hit ? hit.why : '';
          row.blocked = !!(row.check && row.check.level === 'block');
          row.checked = !row.blocked && !row.dup;
        }

        renderRows({ notes, warnings, merged });
        const blocked = rows.filter((r) => r.blocked).length;
        const dupCount = rows.filter((r) => !r.blocked && r.dup).length;
        const okCount = rows.filter((r) => r.checked).length;
        const bits = [`이벤트 ${events.length}개 · 회차 ${perfs.length}개를 찾았어요.`];
        if (merged) bits.push(`같은 내용 ${merged}건은 하나로 합쳤어요.`);
        if (blocked) bits.push(`${blocked}개는 검증에서 막았어요.`);
        if (dupCount) bits.push(`이미 달력에 있는 ${dupCount}건은 건너뛰었어요.`);
        bits.push(okCount ? '등록할 항목을 확인해 주세요.' : '새로 등록할 항목이 없어요.');
        setAiStatus(parts.status, blocked ? 'warn' : 'done', bits.join(' '));
        if (rows.length) {
          try { parts.extra.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_) { /* noop */ }
        }
      };

      /* 58차 — 앱이 직접 글자로 읽기(중계 서버가 비었거나, 서버 판독이 빈손일 때).
         성공하면 목록을 그리고 true — 실패하면 false 로 실패 화면을 남긴다. */
      const localRowsFrom = (text, why) => {
        const src = String(text || '').trim();
        if (!src) return false;
        const cur = showNow();
        const parsed = parseNoticeRows(src, {
          baseYear: Number(String(cur.periodStart || '').slice(0, 4)) || undefined,
          periodStart: cur.periodStart || '',
          periodEnd: cur.periodEnd || '',
          castNames: showCastNames(cur),
        });
        if (!parsed.events.length && !parsed.performances.length) return false;
        roleSuggest = rolesFromNoticeData({ events: parsed.events, performances: parsed.performances }, src, cur);
        applyParsed({ events: parsed.events, perfs: parsed.performances, notes: [why], warnings: parsed.warnings, merged: 0 });
        return true;
      };

      /* 58차 — 중계 서버가 이미지를 못 읽었을 때(무료 판독 한도·일시 장애),
         이 기기의 무료 OCR 키로 사진 글자를 읽어 앱 파서로 회차·이벤트를 만든다.
         키가 없으면 아무 것도 하지 않고 false(안내만 남긴다). */
      const imageOcrFallback = async () => {
        if (!pickedBlob) return false;
        let key = '';
        try { key = await ocrKeyNow(); } catch (_) { key = ''; }
        if (!key) return false;
        setAiStatus(parts.status, 'loading', '⏳ 중계 서버 판독이 안 돼서, 기기의 OCR 키로 사진을 읽는 중…');
        try {
          const got = String(await ocrSpaceParse(pickedBlob, key) || '').trim();
          if (!got) return false;
          rawText = got;
          return localRowsFrom(got, '중계 서버 대신 기기 OCR 키로 사진에서 글자를 읽어 찾았어요.');
        } catch (err) {
          console.warn('[auto-notice ocr]', err);
          return false;
        }
      };

      const applyResult = async (data, { noticeUrl, text, retry = null }) => {
        /* 58차 — 이미지로만 읽었을 때도 `visionText` 를 읽은 글자로 둔다(작품 이름·기간 검증에 쓰인다) */
        rawText = String(data.rawText || data.visionText || text || '').trim();
        sourceUrl = String(data.sourceUrl || noticeUrl || '').trim();
        const notes = Array.isArray(data.notes) ? data.notes.filter(Boolean) : [];
        const warnings = Array.isArray(data.warnings) ? data.warnings.filter(Boolean) : [];
        rows = [];

        if (!data.ok) {
          /* 58차 — 중계 서버가 "못 찾았다"고 해도 **이미지에서 옮긴 글**이 와 있으면
             앱이 그 글자로 직접 회차·이벤트를 다시 맞춘다(판독 JSON 이 비거나 잘린 경우). */
          const fromImage = String(data.visionText || '').trim();
          if (fromImage && localRowsFrom(fromImage, '중계 서버 판독이 비어, 이미지에서 읽은 글자로 다시 찾았어요.')) return;
          if (!fromImage && String(data.rawText || '').trim() && localRowsFrom(data.rawText, '읽어 온 글자로 회차·이벤트를 다시 찾았어요.')) return;
          if (await imageOcrFallback()) return;
          setAiStatus(parts.status, 'fail', [data.error || '공지에서 회차·이벤트를 찾지 못했어요.', data.hint || ''].filter(Boolean).join(' '));
          parts.extra.innerHTML = [
            notes.length ? `<p class="ai-note">${esc(notes.join(' · '))}</p>` : '',
            warnings.length ? `<p class="ai-note warn">${esc(warnings.join(' '))}</p>` : '',
            retry ? '<button type="button" class="btn soft sm an-retry" data-an="retry">🔁 다시 읽기</button>' : '',
          ].join('');
          const retryBtn = parts.extra.querySelector('[data-an="retry"]');
          if (retryBtn && retry) {
            retryBtn.addEventListener('click', () => { retryBtn.disabled = true; retry(); });
          }
          syncSave();
          return;
        }

        /* 31차 — 이 공지에서 읽은 배역·배우 */
        roleSuggest = rolesFromNoticeData(data, rawText, showNow());
        applyParsed({
          events: data.events,
          perfs: data.performances,
          notes,
          warnings,
          merged: Number(data.deduped) || 0,
        });
      };

      const failRun = async (err) => {
        console.warn('[auto-notice]', err);
        /* 58차 — 중계 서버에 닿지 못했거나 응답이 늦었을 때도 기기 OCR 키로 이어 간다 */
        if (await imageOcrFallback()) return;
        const hint = err && err.data && err.data.hint ? ` ${err.data.hint}` : '';
        setAiStatus(parts.status, 'fail', `${(err && err.message) || '공지를 읽지 못했어요.'}${hint}`);
        parts.extra.innerHTML = '';
      };

      /* 38차 — 1번 구역. 작품 공식 계정·홈페이지를 훑는 유일한 버튼(`scan-profile`).
         2번 구역의 개별 링크·사진·글은 절대 여기로 섞이지 않는다. */
      const runScan = async () => {
        if (busy) return;
        let noticeUrl = (urlEl.value || '').trim();
        if (!noticeUrl) {
          setAiStatus(parts.status, 'fail', '1번에는 작품 공식 링크나 @계정명을 넣어 주세요. 공지 하나만 읽으려면 아래 2번 [📄 이 공지만 읽기]를 눌러 주세요.');
          if (urlEl) urlEl.focus();
          return;
        }
        /* 30차 — `@계정명` 한 줄이면 주소로 바꾸고, 체크돼 있을 때는 스캔 전에
           이 작품의 공식 X 계정으로 먼저 저장한다(스캔 결과가 0건이어도 연결은 남는다). */
        const xInput = normalizeXInput(noticeUrl);
        if (xInput) {
          noticeUrl = xInput.url;
          urlEl.value = xInput.url;
          if (linkXChk && linkXRow && !linkXRow.hidden && linkXChk.checked) {
            try { await linkXAccount(xInput); } catch (err) { console.warn('[auto-notice link]', err); }
          }
        }
        const profileHandle = xInput ? xInput.handle : '';
        busy = true;
        rows = [];
        renderRows();
        setAiStatus(parts.status, 'loading', profileHandle
          ? `⏳ 공식 X(@${profileHandle})의 최근 글에서 공지·캐스팅표를 찾는 중… (10~20초｜X가 잠시 막으면 2번에 개별 글 링크를 넣어 주세요)`
          : '⏳ 중계 서버가 공식 홈페이지를 읽는 중… (10~20초)');
        try {
          const data = await workerFetch(workerUrlNow(), {
            method: 'POST',
            /* 58차 — 공지·캐스팅표 이미지 판독은 Gemini 가 붐볐 때 1분을 넘기기도 한다.
               기본 90초에서 끊기지 않게 이 모달만 오래 기다린다(판독 재시도 포함). */
            timeout: 150000,
            payload: {
              mode: profileHandle ? 'scan-profile' : 'analyze',
              showTitle: show.title || '',
              officialLinks: officialLinksOf(show),
              noticeUrl,
              text: '',
              imageBase64: '',
              periodStart: show.periodStart || '',
              periodEnd: show.periodEnd || '',
              castNames: showCastNames(show),
            },
          });
          await applyResult(data, { noticeUrl, text: '', retry: runScan });
        } catch (err) {
          await failRun(err);
        } finally {
          busy = false;
        }
      };

      /* 38차 — 2번 구역. 개별 공지 링크·캡처 사진·공지 글 **만** 보낸다.
         `officialLinks` 를 비워 보내는 것이 핵심 — 중계 서버는 `noticeUrl` 이 비면
         `officialLinks` 에서 링크를 골라 읽으므로, 그대로 두면 공식 X 계정 스캔으로 새어 나간다. */
      const runDirect = async () => {
        if (busy) return;
        const cur = showNow();
        const noticeUrl = directEl ? (directEl.value || '').trim() : '';
        const text = (textEl.value || '').trim();
        const asProfile = directProfile();
        if (asProfile) {
          syncDirectWarn();
          setAiStatus(parts.status, 'fail', `2번 칸의 @${asProfile.handle} 는 X 계정 주소예요. 계정 전체를 훑으려면 1번 [🔍 공식 계정 스캔]을 누르고, 2번에는 개별 공지 주소(x.com/…/status/…)나 사진·글만 넣어 주세요.`);
          if (directEl) directEl.focus();
          return;
        }
        if (!noticeUrl && !text && !pickedImage) {
          setAiStatus(parts.status, 'fail', '2번에는 개별 공지 링크·공지 캡처·공지 글 중 하나는 넣어 주세요.');
          return;
        }
        busy = true;
        rows = [];
        renderRows();
        setAiStatus(parts.status, 'loading', `⏳ 넣은 공지만 읽는 중…${pickedImage ? ' 사진 판독은 20~60초 걸릴 수 있어요(느릴 때는 1분 넘게).' : ''}`);
        try {
          /* 58차 — 중계 서버가 없으면 **기기에서 직접** 읽는다.
             공지 글은 그대로, 사진은 OCR.space(무료 개인 키)로 글자를 옮긴 뒤
             앱의 글자 파서(parseNoticeRows)로 회차·이벤트를 맞춘다. */
          if (!hasWorker) {
            let source = text;
            if (!source && pickedBlob) {
              const key = await ocrKeyForImport();
              if (!key) {
                setAiStatus(parts.status, 'fail', '중계 서버가 없어 사진은 OCR 키로 읽어야 해요. ⚙️ 설정에서 무료 OCR 키를 넣거나, 공지 글을 복사해 붙여넣어 주세요.');
                return;
              }
              setAiStatus(parts.status, 'loading', '⏳ 사진에서 글자를 읽는 중… 공지가 길면 10초쯤 걸려요.');
              source = String(await ocrSpaceParse(pickedBlob, key) || '').trim();
            }
            if (!source) {
              setAiStatus(parts.status, 'fail', noticeUrl
                ? '중계 서버가 없어 링크는 읽지 못해요. 공지 글을 붙여넣거나 공지 캡처를 넣어 주세요.'
                : '2번에는 개별 공지 캡처·공지 글 중 하나는 넣어 주세요.');
              return;
            }
            rawText = source;
            sourceUrl = noticeUrl;
            if (!localRowsFrom(source, '중계 서버 없이 기기에서 글자로 읽었어요.')) {
              setAiStatus(parts.status, 'fail', '공지 글에서 회차·이벤트를 찾지 못했어요. 날짜·시간이 적힌 부분을 그대로 붙여넣어 주세요.');
              parts.extra.innerHTML = '<button type="button" class="btn soft sm an-retry" data-an="retry">🔁 다시 읽기</button>';
              const again = parts.extra.querySelector('[data-an="retry"]');
              if (again) again.addEventListener('click', () => { again.disabled = true; runDirect(); });
            }
            return;
          }
          const data = await workerFetch(workerUrlNow(), {
            method: 'POST',
            timeout: 150000,   // 58차 — 이미지 판독은 느릴 때가 있어 이 모달만 150초까지 기다린다
            payload: {
              mode: 'analyze',
              showTitle: cur.title || '',
              officialLinks: [],
              noticeUrl,
              text,
              imageBase64: pickedImage || '',
              periodStart: cur.periodStart || '',
              periodEnd: cur.periodEnd || '',
              castNames: showCastNames(cur),
            },
          });
          await applyResult(data, { noticeUrl, text, retry: runDirect });
        } catch (err) {
          await failRun(err);
        } finally {
          busy = false;
        }
      };

      bodyEl.querySelector('[data-an="image"]').addEventListener('click', async () => {
        const blob = await pickImageFile(NOTICE_IMAGE_OPTS);
        if (!blob) return;
        pickedBlob = blob;
        pickedImage = await blobDataUrl(blob);
        setThumb();
        if (pickedImage) setAiStatus(parts.status, 'done', '공지 캡처를 넣었어요. 사진만 읽으려면 2번의 [📄 이 공지만 읽기]를 눌러 주세요.');
      });
      bodyEl.querySelector('[data-an="scan"]').addEventListener('click', runScan);
      bodyEl.querySelector('[data-an="direct"]').addEventListener('click', runDirect);
      const setWorkerBtn = bodyEl.querySelector('[data-an="setworker"]');
      if (setWorkerBtn) {
        setWorkerBtn.addEventListener('click', () => {
          closeModal();
          openWorkerSetupGuide(show);
        });
      }
      if (directEl) {
        directEl.addEventListener('input', syncDirectWarn);
        syncDirectWarn();
      }
      if (linkOnlyBtn) {
        linkOnlyBtn.addEventListener('click', async () => {
          const x = normalizeXInput(urlEl.value);
          if (!x) return;
          linkOnlyBtn.disabled = true;
          try {
            const res = await linkXAccount(x);
            setAiStatus(parts.status, res.ok ? 'done' : 'fail', res.ok
              ? `공식 X 계정 @${x.handle} 를 이 작품에 연결했어요. 공지 링크 드롭다운에도 바로 떠요.`
              : res.msg);
            if (res.ok) toast(`공식 X 계정 @${x.handle} 연결했어요.`, '🔗');
          } catch (err) {
            console.warn('[auto-notice link]', err);
            setAiStatus(parts.status, 'fail', '공식 X 계정을 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
          } finally {
            linkOnlyBtn.disabled = false;
          }
        });
      }
      footEl.querySelector('[data-act="cancel"]').addEventListener('click', closeModal);

      saveBtn.addEventListener('click', async () => {
        const picked = rows.filter((r) => r.checked);
        if (!picked.length) return;
        saveBtn.disabled = true;
        saveBtn.textContent = '등록하는 중…';
        try {
          let events = (Array.isArray(show.events) ? show.events : []).slice();
          let performances = (Array.isArray(show.performances) ? show.performances : []).slice();
          let evAdded = 0;
          let pfAdded = 0;
          let evSkipped = 0;
          for (const row of picked) {
            if (row.kind === 'event') {
              /* 이미 있는 항목을 사용자가 직접 체크했을 때 — 제목이 같은 항목이면 그대로 두고,
                 링크만 같고 다른 이벤트면(공지 하나에 여러 이벤트) 새로 넣는다 */
              const hit = matchEvent(events, row.item);
              if (hit && hit.why === 'title') { evSkipped += 1; continue; }
              const from = String(row.item.dateStart || '');
              if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) continue;
              const to = row.item.dateEnd && row.item.dateEnd > from ? row.item.dateEnd : from;
              const dates = datesBetween(from, to);
              if (!dates.length) continue;
              events.push({
                id: newId('evt'),
                title: String(row.item.title || '').trim(),
                place: String(row.item.place || '').trim(),
                timeText: String(row.item.timeText || '').trim(),
                desc: String(row.item.desc || '').trim(),
                url: String(row.item.url || sourceUrl || '').trim(),
                dates,
                dateStart: dates[0],
                dateEnd: dates[dates.length - 1],
                source: 'notice',
                edited: true,
              });
              evAdded += 1;
            } else {
              const time = normTime(row.item.time);
              const date = String(row.item.date || '');
              if (!time || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
              performances = performances.filter((p) => !(p.date === date && normTime(p.time) === time));
              const cast = orderCastByRole(
                (Array.isArray(row.item.cast) ? row.item.cast : []).map((n) => String(n || '').trim()).filter(Boolean),
                { roles: Array.isArray(show.roles) ? show.roles : [], castRoles: castRolesOf(show) },
              );
              performances.push({ date, time, cast });
              pfAdded += 1;
            }
          }
          if (!evAdded && !pfAdded) {
            toast(evSkipped ? '이미 달력에 있는 항목이에요.' : '새로 등록할 항목이 없어요.', 'ℹ️');
            syncSave();
            return;
          }
          performances.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
          events.sort((a, b) => String(a.dateStart).localeCompare(String(b.dateStart)) || String(a.title).localeCompare(String(b.title), 'ko'));
          /* cast 배열의 모양(문자열/객체)은 기존 작품을 따른다 */
          const names = showCastNames({ ...show, performances });
          const before = Array.isArray(show.cast) ? show.cast : [];
          const isObj = before.length > 0 && typeof before[0] === 'object';
          const byName = new Map(before.map((v) => [typeof v === 'string' ? v : (v && v.name) || '', v]));
          const cast = names.map((n) => byName.get(n) || (isObj ? { name: n } : n));
          /* 30차 — 이 모달에서 공식 X 계정을 방금 저장했을 수 있으니 쓰기 직전의 작품을 다시 읽는다 */
          const curShow = showNow();
          /* 31차 — 읽어 둔 배역·배우도 함께 저장(비어 있거나 보강할 게 있을 때만) */
          const rolePatch = mergeCastRoles(curShow, roleSuggest);
          await db.put('shows', { ...curShow, ...(rolePatch || {}), events, performances, cast, updatedAt: new Date().toISOString() });
          await loadAll();
          renderAll();
          closeModal();
          toast(`${pfAdded ? `회차 ${pfAdded}개 ` : ''}${evAdded ? `이벤트 ${evAdded}개 ` : ''}달력에 등록했어요.${rolePatch ? ' 배역 정보도 함께 저장했어요.' : ''}${evSkipped ? ` (이미 있는 이벤트 ${evSkipped}건은 그대로 뒀어요)` : ''}`.trim(), '✨');
        } catch (err) {
          console.error(err);
          toast('등록하지 못했어요. 잠시 뒤 다시 시도해 주세요.', '⚠️');
          saveBtn.disabled = false;
          syncSave();
        }
      });
    },
  });
}

/* ── 이벤트 직접 등록 · 수정 ────────────────────────────────────── */
function datesBetween(from, to) {
  if (!from) return [];
  const end = to && to >= from ? to : from;
  const out = [];
  const cur = parseISO(from);
  const last = parseISO(end);
  if (!cur || !last) return [];
  while (cur <= last && out.length < 400) {
    out.push(isoOf(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

/* 59차 — 이벤트 등록·수정 폼.
   수정 모드에서는 제목·시작/종료일·**대상 회차(전체·낮공·밤공·특정 시각)**·메모·공지 링크를
   고칠 수 있고, 손대지 않은 칸(`times`·`session`·`startTime`·`endTime` 등)은 원래 값을
   그대로 들고 간다(공용 DB에서 온 회차 한정 정보를 잃지 않게).
   `returnDate` 를 주면 저장·삭제 뒤 그 날짜의 날짜 상세 시트를 다시 연다. */
function openEventForm({ show, event = null, returnDate = '' }) {
  const base = event && typeof event === 'object' ? { ...event } : null;
  const ev = base || { title: '', dateStart: todayISO(), dateEnd: '', timeText: '', place: show.venue || '', desc: '', url: '' };
  /* 원문 링크는 `url` 이 정본. 옛 칸(`link`·`sourceUrl`)이 있으면 읽기만 같이 한다 */
  const linkOf = String(ev.url || ev.link || ev.sourceUrl || '').trim();
  const spec = eventSessionOf(ev);
  const initScope = !spec ? 'all' : (spec.times.length ? 'times' : (spec.session || 'all'));
  const scopeList = [['all', '전체'], ['matinee', '☀️ 낮공'], ['evening', '🌙 밤공']];
  if (spec && spec.times.length) scopeList.push(['times', `⏰ ${spec.times.map((t) => `${Number(String(t).slice(0, 2))}시`).join('·')}`]);
  const boundaryBadge = spec && !spec.times.length && !spec.session ? eventSessionBadge(ev) : '';
  openModal({
    title: event ? '✏️ 이벤트 수정' : '＋ 이벤트 직접 등록',
    body: `
      <p class="set-note">공식 계정 공지를 보고 직접 적어 두는 칸이에요. <b>${esc(show.title)}</b></p>
      ${event ? '' : noticeImportPanelHTML()}
      <form class="form" id="evForm" novalidate>
        <div class="field">
          <label for="eTitle">이벤트 이름 <span aria-hidden="true" style="color:var(--danger)">*</span></label>
          <input type="text" id="eTitle" value="${esc(ev.title || '')}" placeholder="예: 커튼콜 위크, 포토카드 증정">
        </div>
        <div class="field-row">
          <div class="field"><label for="eFrom">시작일 <span aria-hidden="true" style="color:var(--danger)">*</span></label><input type="date" id="eFrom" value="${esc(ev.dateStart || '')}"></div>
          <div class="field"><label for="eTo">종료일 <span class="field-hint" style="display:inline;font-weight:500">(하루면 비워 두세요)</span></label><input type="date" id="eTo" value="${esc(ev.dateEnd && ev.dateEnd !== ev.dateStart ? ev.dateEnd : '')}"></div>
        </div>
        <div class="field">
          <label>대상 회차 <span class="field-hint" style="display:inline;font-weight:500">(기간 전체면 「전체」 그대로)</span></label>
          <div class="filter-row" id="eScope" role="group" aria-label="대상 회차">
            ${scopeList.map(([key, label]) => `<button type="button" class="filter-chip" data-scope="${key}" aria-selected="${key === initScope ? 'true' : 'false'}">${label}</button>`).join('')}
          </div>
          <p class="field-hint" id="eScopeHint">${esc(eventScopeHint(initScope, boundaryBadge))}</p>
        </div>
        <div class="field" id="eTimesWrap"${initScope === 'times' ? '' : ' hidden'}>
          <label for="eTimes">특정 시각</label>
          <input type="text" id="eTimes" value="${esc(spec && spec.times.length ? spec.times.join(', ') : '')}" placeholder="예: 18:00, 20:00">
          <p class="field-hint">쉼표로 시각을 여럿 적을 수 있어요.</p>
        </div>
        <div class="field"><label for="eWhen">시간·안내 문구</label><input type="text" id="eWhen" value="${esc(ev.timeText || '')}" placeholder="예: 12/15~12/20 · 18:00~"></div>
        <div class="field"><label for="ePlace">장소</label><input type="text" id="ePlace" value="${esc(ev.place || '')}" placeholder="예: 대학로 TOM 1관"><p class="field-hint ai-place-hint" id="ePlaceHint" hidden>공지에 적힌 장소·예매처예요. 작품 공연장과 다르면 그대로 두세요.</p></div>
        <div class="field"><label for="eDesc">설명</label><textarea id="eDesc" rows="2" placeholder="혜택·조건을 적어 두세요">${esc(ev.desc || '')}</textarea></div>
        <div class="field"><label for="eUrl">공식 원문 링크</label><input type="url" id="eUrl" inputmode="url" value="${esc(linkOf)}" placeholder="https://x.com/…"><p class="field-hint">비워 두면 카드에 <b>원문 링크 없음</b>으로 표시돼요. 링크를 넣으면 달력 띠를 눌렀을 때 바로 열려요.</p></div>
      </form>`,
    foot: '<button type="button" class="btn ghost" data-act="cancel">취소</button>'
      + (event ? '<button type="button" class="btn danger-soft" data-act="del">삭제</button>' : '')
      + '<button type="button" class="btn primary" data-act="save">저장</button>',
    onMount: ({ bodyEl, footEl }) => {
      if (!event) bindNoticeImport({ bodyEl, show });
      /* 59차 — 저장·삭제 뒤 돌아갈 곳(날짜 상세 시트) */
      const backToDate = () => {
        if (!returnDate) return;
        const fresh = showById(show.id);
        if (!fresh) return;
        if (!state.showPage || els.showPage.hidden) return;
        renderShowPage();
        openShowDateSheet(fresh, returnDate);
      };
      /* 59차 — 대상 회차 칩. 한 번이라도 고르면 `scopeTouched` 가 서고, 그때만
         `times`·`session`·`startTime`·`endTime` 을 새 선택으로 바꾼다. 건드리지 않으면
         공용 DB 에서 온 회차 한정 정보를 그대로 두고 저장한다. */
      let scope = initScope;
      let scopeTouched = false;
      const scopeRow = $('#eScope', bodyEl);
      const timesWrap = $('#eTimesWrap', bodyEl);
      const scopeHintEl = $('#eScopeHint', bodyEl);
      const syncScope = () => {
        scopeRow.querySelectorAll('[data-scope]').forEach((b) => {
          b.setAttribute('aria-selected', b.dataset.scope === scope ? 'true' : 'false');
        });
        if (timesWrap) timesWrap.hidden = scope !== 'times';
        if (scopeHintEl) scopeHintEl.textContent = eventScopeHint(scope, boundaryBadge);
      };
      if (scopeRow) scopeRow.addEventListener('click', (e2) => {
        const b = e2.target.closest('[data-scope]');
        if (!b) return;
        scope = b.dataset.scope;
        scopeTouched = true;
        syncScope();
      });
      footEl.querySelector('[data-act="cancel"]').addEventListener('click', closeModal);
      const delBtn = footEl.querySelector('[data-act="del"]');
      if (delBtn) {
        delBtn.addEventListener('click', async () => {
          const next = { ...show, events: (show.events || []).filter((e) => e.id !== event.id), updatedAt: new Date().toISOString() };
          await db.put('shows', next);
          await loadAll();
          renderAll();
          closeModal();
          /* 68차 — 공용 DB 에서도 이 이벤트를 지운다 */
          if (adminMode) sendCatalogPatch('delete_event', next, { eventId: String(event.id || ''), title: String(event.title || '') });
          toast('이벤트를 지웠어요.', '🗑️');
          backToDate();
        });
      }
      footEl.querySelector('[data-act="save"]').addEventListener('click', async (evt) => {
        const title = ($('#eTitle', bodyEl).value || '').trim();
        const from = ($('#eFrom', bodyEl).value || '').trim();
        const to = ($('#eTo', bodyEl).value || '').trim();
        if (!title) { toast('이벤트 이름을 입력해 주세요.', '✏️'); $('#eTitle', bodyEl).focus(); return; }
        if (!from) { toast('시작일을 골라 주세요.', '📅'); $('#eFrom', bodyEl).focus(); return; }
        if (to && to < from) { toast('종료일이 시작일보다 앞설 수 없어요.', '📅'); return; }
        const url = ($('#eUrl', bodyEl).value || '').trim();
        if (url && !/^https?:\/\//i.test(url)) { toast('원문 링크는 https://로 시작해야 해요.', '🔗'); return; }
        const dates = datesBetween(from, to || from);
        const row = {
          ...(base || {}),
          id: (event && event.id) || newId('evt'),
          title,
          place: ($('#ePlace', bodyEl).value || '').trim(),
          timeText: ($('#eWhen', bodyEl).value || '').trim(),
          desc: ($('#eDesc', bodyEl).value || '').trim(),
          url,
          dates,
          dateStart: dates[0] || from,
          dateEnd: dates[dates.length - 1] || from,
          source: event && event.source ? event.source : 'user',
          edited: true,
        };
        /* 원래 `link`·`sourceUrl` 칸을 같이 쓰던 이벤트는 값이 어긋나지 않게 맞춘다 */
        if (base && Object.prototype.hasOwnProperty.call(base, 'link')) row.link = url;
        if (base && Object.prototype.hasOwnProperty.call(base, 'sourceUrl')) row.sourceUrl = url;
        if (scopeTouched) {
          delete row.times;
          delete row.session;
          delete row.startTime;
          delete row.endTime;
          if (scope === 'times') {
            const times = ($('#eTimes', bodyEl).value || '').split(/[,\s]+/).map((t) => normTime(t))
              .filter((t) => /^\d{2}:\d{2}$/.test(t));
            if (!times.length) { toast('시각을 18:00 처럼 적어 주세요.', '🕗'); return; }
            row.times = times;
          } else if (scope === 'matinee' || scope === 'evening') {
            row.session = scope;
          }
        }
        const events = (show.events || []).filter((e) => e.id !== row.id).concat(row);
        const next = { ...show, events, updatedAt: new Date().toISOString() };
        const btn = evt.currentTarget;
        btn.disabled = true;
        try {
          await db.put('shows', next);
          await loadAll();
          renderAll();
          closeModal();
          /* 68차 — 등록·수정한 이벤트를 공용 DB 에도 반영한다 */
          if (adminMode) sendCatalogPatch('upsert_events', next, [row]);
          toast(event ? '이벤트를 고쳤어요.' : '이벤트를 등록했어요.', '🎉');
          backToDate();
        } catch (err) {
          console.error(err);
          toast('저장하지 못했어요.', '⚠️');
        } finally {
          btn.disabled = false;
        }
      });
    },
  });
}

/* ── 회차·캐스팅 직접 등록 ─────────────────────────────────────── */
function openPerformanceForm({ show, perf = null }) {
  const p = perf || { date: todayISO(), time: '', cast: [], badge: '' };
  openModal({
    title: perf ? '✏️ 회차 수정' : '＋ 회차·캐스팅 직접 등록',
    body: `
      <p class="set-note">공식 캐스팅 일정을 보고 직접 적는 칸이에요. <b>${esc(show.title)}</b></p>
      ${perf ? '' : perfBulkPanelHTML()}
      <form class="form" id="perfForm" novalidate>
        <div class="field-row">
          <div class="field"><label for="pDate">날짜 <span aria-hidden="true" style="color:var(--danger)">*</span></label><input type="date" id="pDate" value="${esc(p.date || '')}"></div>
          <div class="field"><label for="pTime">시간 <span aria-hidden="true" style="color:var(--danger)">*</span></label><input type="time" id="pTime" value="${esc(normTime(p.time) || '')}"></div>
        </div>
        <div class="field"><label for="pCast">출연진</label><input type="text" id="pCast" value="${esc(Array.isArray(p.cast) ? p.cast.join(', ') : '')}" placeholder="역할 순서대로 쉼표로 (예: 원종환, 김지철, 이진우)"><p class="field-hint">한 명이 바뀌어도 그 회차만 고치면 돼요.</p></div>
        <div class="field"><label for="pBadge">배지</label><input type="text" id="pBadge" value="${esc(p.badge || '')}" placeholder="예: 첫공, 막공, 슈가데이"></div>
      </form>`,
    foot: '<button type="button" class="btn ghost" data-act="cancel">취소</button>'
      + (perf ? '<button type="button" class="btn danger-soft" data-act="del">삭제</button>' : '<button type="button" class="btn soft" data-act="bulk" hidden>한 번에 등록</button>')
      + '<button type="button" class="btn primary" data-act="save">저장</button>',
    onMount: ({ bodyEl, footEl }) => {
      if (!perf) bindPerfBulk({ bodyEl, footEl, show });
      footEl.querySelector('[data-act="cancel"]').addEventListener('click', closeModal);
      const delBtn = footEl.querySelector('[data-act="del"]');
      if (delBtn) {
        delBtn.addEventListener('click', async () => {
          const performances = (show.performances || []).filter((x) => !(x.date === perf.date && normTime(x.time) === normTime(perf.time)));
          await db.put('shows', { ...show, performances, updatedAt: new Date().toISOString() });
          await loadAll();
          renderAll();
          closeModal();
          /* 68차 — 공용 DB 에서도 이 회차를 지운다 */
          if (adminMode) sendCatalogPatch('delete_perf', show, { performances: [{ date: perf.date, time: normTime(perf.time) }] });
          toast('회차를 지웠어요.', '🗑️');
        });
      }
      footEl.querySelector('[data-act="save"]').addEventListener('click', async (evt) => {
        const date = ($('#pDate', bodyEl).value || '').trim();
        const time = normTime($('#pTime', bodyEl).value);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('날짜를 골라 주세요.', '📅'); return; }
        if (!time) { toast('시간을 넣어 주세요.', '🕗'); $('#pTime', bodyEl).focus(); return; }
        const castNames = ($('#pCast', bodyEl).value || '').split(',').map((n) => n.trim()).filter(Boolean);
        const badge = ($('#pBadge', bodyEl).value || '').trim();
        const oldKey = perf ? `${perf.date}|${normTime(perf.time)}` : '';
        const nextRow = { date, time, cast: castNames, ...(badge ? { badge } : {}), edited: true };
        const performances = (show.performances || [])
          .filter((x) => `${x.date}|${normTime(x.time)}` !== oldKey && !(x.date === date && normTime(x.time) === time))
          .concat(nextRow)
          .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
        const castAll = showCastNames({ ...show, performances });
        const btn = evt.currentTarget;
        btn.disabled = true;
        try {
          await db.put('shows', { ...show, performances, cast: castAll.map((name) => ({ name })), updatedAt: new Date().toISOString() });
          await loadAll();
          renderAll();
          closeModal();
          /* 68차 — 등록·수정한 회차를 공용 DB 에도 반영한다.
             날짜·시간을 바꿔 저장했으면 **예전 회차도 지운다**(안 지우면 공용 DB 에 옛 회차가 남는다). */
          if (adminMode) {
            const moved = perf && (perf.date !== date || normTime(perf.time) !== time);
            if (moved) sendCatalogPatch('delete_perf', show, { performances: [{ date: perf.date, time: normTime(perf.time) }] });
            sendCatalogPatch('upsert_perfs', show, [nextRow]);
          }
          toast(perf ? '회차를 고쳤어요.' : '회차를 등록했어요.', '🗓️');
        } catch (err) {
          console.error(err);
          toast('저장하지 못했어요.', '⚠️');
        } finally {
          btn.disabled = false;
        }
      });
    },
  });
}

/* ── 클립보드 공통 도우미 ─────────────────────────────────────────── */
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext !== false) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (err) { console.warn('[copy]', err); }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch (err) {
    console.warn('[copy]', err);
    return false;
  }
}

function openSubmitSheet(show) {
  let basePayload;
  try {
    basePayload = cat.buildSubmission(show);
  } catch (err) {
    console.error(err);
    toast(err && err.message ? err.message : '제보 내용을 만들지 못했어요.', '\u26A0\uFE0F');
    return;
  }
  const evCount = basePayload.show.events.length;
  const pfCount = basePayload.show.performances.length;
  openModal({
    title: '\u{1F4E4} 공용 DB에 제보하기',
    body: `
      <p class="set-note">공식 공지를 찾았으면 <b>링크와 메모만</b> 적어 주세요. 나머지는 정산판에 있는 공식 정보로 채워 보내요.</p>
      <div class="sb-facts">
        <span class="fact">공식 이벤트 ${evCount}건</span>
        <span class="fact">회차 ${pfCount}건</span>
      </div>
      <div class="field">
        <label for="sbTitle">작품명 <span aria-hidden="true" style="color:var(--danger)">*</span></label>
        <input type="text" id="sbTitle" value="${esc(show.title || '')}" autocomplete="off">
      </div>
      <div class="field">
        <label for="sbUrl">공지 링크</label>
        <input type="url" id="sbUrl" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://x.com/…">
        <p class="field-hint">공식 계정·예매처의 공지 주소를 붙여넣어 주세요.</p>
      </div>
      <div class="field">
        <label for="sbMemo">간단 메모 <span class="field-hint" style="display:inline;font-weight:500">(선택)</span></label>
        <textarea id="sbMemo" rows="3" maxlength="500" placeholder="예: 12/15 커튼콜 위크 공지가 빠져 있어요"></textarea>
      </div>
      <ul class="sb-safe">
        <li><b>담기는 것</b> — 작품명·공연장·기간·출연진·회차 캐스팅·이벤트·공식 링크·공지 링크·메모</li>
        <li><b>빠지는 것</b> — 예매번호·좌석·금액·예매자·후기·내 사진 (개인 기록은 넣지 않아요)</li>
      </ul>`,
    foot: '<button type="button" class="btn ghost" data-act="close">닫기</button>'
      + '<button type="button" class="btn primary" data-act="issue">GitHub 이슈로 제보 \u2197</button>',
    onMount: ({ bodyEl, footEl }) => {
      footEl.querySelector('[data-act="close"]').addEventListener('click', closeModal);
      footEl.querySelector('[data-act="issue"]').addEventListener('click', async (evt) => {
        const titleInput = $('#sbTitle', bodyEl);
        const title = (titleInput.value || '').trim();
        const noticeUrl = ($('#sbUrl', bodyEl).value || '').trim();
        const memo = ($('#sbMemo', bodyEl).value || '').trim();
        if (!title) { toast('작품명을 적어 주세요.', '\u270F\uFE0F'); titleInput.focus(); return; }
        if (noticeUrl && !/^https?:\/\//i.test(noticeUrl)) { toast('공지 링크는 https://로 시작해야 해요.', '\u{1F517}'); $('#sbUrl', bodyEl).focus(); return; }
        if (!noticeUrl && !memo) { toast('공지 링크나 메모 중 하나는 적어 주세요.', '\u270F\uFE0F'); $('#sbUrl', bodyEl).focus(); return; }
        const payload = { ...basePayload, show: { ...basePayload.show, title } };
        let issue;
        try {
          issue = cat.submissionIssue({ payload, noticeUrl, memo });
        } catch (err) {
          console.error(err);
          toast(err && err.message ? err.message : '제보 내용을 만들지 못했어요.', '\u26A0\uFE0F');
          return;
        }
        const btn = evt.currentTarget;
        btn.disabled = true;
        let opened = null;
        /* 'noopener' 를 옵션으로 주면 항상 null 이 돌아와 차단 여부를 알 수 없다 —
           창을 먼저 열고 opener 참조만 끊어 안전하게 둔다. */
        try { opened = window.open(issue.url, '_blank'); } catch (err) { console.warn(err); }
        if (opened) { try { opened.opener = null; } catch (_) { /* noop */ } }
        btn.disabled = false;
        if (opened) {
          closeModal();
          toast('GitHub 이슈 창을 열었어요. 내용을 확인하고 제출해 주세요.', '\u{1F4E4}');
          return;
        }
        const body2 = document.createElement('p');
        body2.className = 'sp-hint';
        body2.innerHTML = '새 창이 막혔어요. 아래 링크를 눌러 이어서 제보해 주세요.';
        const link = document.createElement('a');
        link.className = 'btn soft sm';
        link.href = issue.url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = 'GitHub 이슈 열기 \u2197';
        link.style.textDecoration = 'none';
        link.style.marginTop = '8px';
        bodyEl.appendChild(body2);
        bodyEl.appendChild(link);
        toast('새 창이 막혔어요. 화면의 링크를 눌러 주세요.', '\u{1F517}');
      });
    },
  });
}

/* ══ 65차 — 📮 이벤트 업데이트 요청 · 📋 요청함 ══════════════════════════
   사용자 모드: 공식 공지 링크를 붙여 공용 DB(이벤트·회차·공연 정보) 업데이트를 요청한다.
     · 서버(중계 워커 2.8.0)가 ①이미 접수된 내용 ②공용 DB에 이미 있는 내용 ③링크 내용과
       요청 내용이 명백히 다른지 를 자동으로 본다. 반려되면 그 이유를 그대로 보여 준다.
     · 접수되면 "매일 오전 6시 · 오후 6시 · 자정에 순차 검토" 안내를 보여 준다.
   관리자 모드(🔑): `📋 요청함` 에서 대기·승인필요 건을 보고 ✅ 승인 / ❌ 반려 / 🗑️ 지우기.
     · 관리자 경로는 `X-Admin-Key` 헤더가 있어야 답한다. 키 원문은 **이 실행 메모리에만**
       둔다(저장하지 않는다). 새로고침하면 열쇠를 한 번 더 넣어야 한다.
     · 사용자 모드에서는 목록·요청함 버튼이 DOM 에도 없다.
   ========================================================================= */
const REQ_DEFAULT_SERVER = 'https://yeonmyu-notice.imurdemian.workers.dev';
const REQ_TIMEOUT = 120000;
const REQ_MEMO_MAX = 100;
const REQ_CATS = [
  { key: 'show_register', label: '공연 정보 등록 요청', desc: '디비에 없어 공연 일정에서 검색이 안 되는 공연' },
  { key: 'event_update', label: '이벤트 추가/수정/삭제 요청', desc: '공연 정보는 있는데 이벤트 업데이트가 안 된 경우' },
  { key: 'perf_add', label: '회차 정보 추가 요청', desc: '회차 캐스팅 정보 업데이트' },
  { key: 'other', label: '기타', desc: '그 밖의 요청 · 100자 이내' },
];
/* 관리자 키 원문(`adminKeyRaw`)은 위쪽 61차 관리자 모드 블록에서 선언한다 —
   localStorage·IndexedDB·백업에 남기지 않고 이 실행 메모리에만 둔다. */

function requestsServerUrl() {
  return (workerUrlNow() || REQ_DEFAULT_SERVER).replace(/\/+$/, '');
}

async function requestsFetch(path, { method = 'GET', payload = null, admin = false, timeout = REQ_TIMEOUT } = {}) {
  const base = requestsServerUrl();
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeout) : null;
  const headers = {};
  if (method !== 'GET') headers['content-type'] = 'application/json';
  if (admin) {
    if (!adminKeyRaw) throw new Error('열쇠를 먼저 넣어 주세요.');
    headers['X-Admin-Key'] = adminKeyRaw;
  }
  try {
    const res = await fetch(`${base}${path}`, {
      method,
      headers,
      body: method === 'GET' ? undefined : JSON.stringify(payload || {}),
      cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined,
    });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data: data || {} };
  } catch (err) {
    if (err && err.name === 'AbortError') throw new Error('요청 서버 응답이 너무 늦어요. 잠시 뒤 다시 시도해 주세요.');
    throw new Error('요청 서버에 닿지 못했어요. 인터넷 연결을 확인해 주세요.');
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* 사진 한 장을 1000px JPEG 로 줄여 data URL 로 — 서버·DB 용량을 아낀다 */
async function requestImageDataUrl(file) {
  const blob = await compressImageFile(file, { maxW: 1000, quality: 0.72, maxBytes: 420000, minQuality: 0.5 });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('사진을 읽지 못했습니다.'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(blob);
  });
}

/* 요청 시각 표기 — 70차부터 js/req-inbox-view.js 의 `fmtReqTime` 을 쓴다 */

/* ── 📮 요청 모달 ─────────────────────────────────────────────────── */
function openUpdateRequestSheet(show, opts = {}) {
  const presetShow = show && show.id ? show : null;
  /* 66차 — 부른 곳에 따라 시작 분류를 고를 수 있다(공연정보 목록의 `📮 공연 등록 요청` → show_register).
     기본값은 지금까지처럼 `event_update`. */
  const startCat = opts && REQ_CATS.some((c) => c.key === opts.category) ? opts.category : 'event_update';
  let category = startCat;
  let image = null;   // { dataUrl, name }

  const catHTML = REQ_CATS.map((c) => `
    <label class="req-cat" data-cat="${c.key}">
      <input type="radio" name="reqCategory" value="${c.key}" ${c.key === category ? 'checked' : ''}>
      <span class="req-cat-body"><b>${esc(c.label)}</b><small>${esc(c.desc)}</small></span>
    </label>`).join('');

  openModal({
    title: '📮 업데이트 요청',
    wide: true,
    body: `
      <p class="set-note">공식 공지 <b>링크 하나</b>면 충분해요. 링크 내용과 요청 내용을 대조한 뒤 매일 <b>오전 6시 · 오후 6시 · 자정</b>에 순차적으로 검토·반영해요.</p>
      <div class="field">
        <span class="req-label">요청 분류</span>
        <div class="req-cats">${catHTML}</div>
      </div>
      <div class="field">
        <label for="reqShow" id="reqShowLabel">작품</label>
        <input type="text" id="reqShow" autocomplete="off" spellcheck="false"
          placeholder="작품명을 검색하거나 직접 적어 주세요" value="${presetShow ? esc(presetShow.title) : ''}">
        <p class="field-hint" id="reqShowHint">공용 디비에 있는 작품이에요. 이름을 2글자 이상 치면 목록에서 골라져요.</p>
      </div>
      <div class="field">
        <label for="reqUrl">공지 링크 <span class="req-req">필수</span></label>
        <input type="url" id="reqUrl" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://x.com/…">
        <p class="field-hint">X 게시물 · 공식 홈페이지 · 예매처 공지 주소</p>
      </div>
      <div class="field">
        <label for="reqImage">공지 이미지 <span class="req-opt">선택</span></label>
        <input type="file" id="reqImage" accept="image/*" class="req-file">
        <div class="req-thumb" id="reqThumb" hidden>
          <img id="reqThumbImg" alt="첨부한 공지 이미지">
          <button type="button" class="btn ghost sm" id="reqThumbDel">지우기</button>
        </div>
        <p class="field-hint">캐스팅표처럼 글자가 많은 사진이면 링크와 함께 올려 주세요.</p>
      </div>
      <div class="field" id="reqMemoField" hidden>
        <label for="reqMemo">요청 내용 <span class="req-req">필수</span></label>
        <textarea id="reqMemo" rows="3" maxlength="${REQ_MEMO_MAX}" placeholder="예: 12/24 크리스마스 포토카드 이벤트가 빠져 있어요"></textarea>
        <div class="req-count" id="reqMemoCount">0 / ${REQ_MEMO_MAX}</div>
      </div>
      <p class="ocr-status err" id="reqHint" hidden></p>`,
    foot: `<button type="button" class="btn ghost" data-req="cancel">취소</button>
      <button type="button" class="btn primary" data-req="send">요청 보내기</button>`,
    onMount: ({ bodyEl, footEl }) => {
      const showEl = $('#reqShow', bodyEl);
      const urlEl = $('#reqUrl', bodyEl);
      const memoEl = $('#reqMemo', bodyEl);
      const memoField = $('#reqMemoField', bodyEl);
      const memoCount = $('#reqMemoCount', bodyEl);
      const hint = $('#reqHint', bodyEl);
      const sendBtn = footEl.querySelector('[data-req="send"]');
      const fileEl = $('#reqImage', bodyEl);
      const thumb = $('#reqThumb', bodyEl);
      const thumbImg = $('#reqThumbImg', bodyEl);

      /* 69차 — 작품 칸은 2글자 이상일 때만 목록을 띄운다. `공연 정보 등록 요청` 은 디비에 없는
         공연 이름을 그대로 적는 칸이라 목록을 완전히 끈다(오타 없이 그대로 접수되게). */
      const reqAc = bindTitleAutocomplete(showEl, { enabled: () => category !== 'show_register' });
      const showHint = (msg) => {
        hint.hidden = false;
        hint.textContent = msg;
      };
      const clearHint = () => { hint.hidden = true; hint.textContent = ''; };

      const paint = () => {
        const isRegister = category === 'show_register';
        $('#reqShowLabel', bodyEl).textContent = isRegister ? '공연명' : '작품';
        showEl.placeholder = isRegister ? '디비에 없는 공연 이름을 적어 주세요' : '작품명을 검색하거나 직접 적어 주세요';
        $('#reqShowHint', bodyEl).textContent = isRegister
          ? '공연 일정에서 검색되지 않는 새 공연이면 이름을 그대로 적어 주세요. (자동 목록은 떠지 않아요)'
          : '공용 디비에 있는 작품이에요. 이름을 2글자 이상 치면 목록에서 골라져요.';
        memoField.hidden = category !== 'other';
        /* 69차 — 디비에 없는 공연 이름을 적는 분류에서는 열려 있던 작품 목록도 걷는다 */
        if (isRegister && reqAc) reqAc.close();
      };

      bodyEl.querySelectorAll('input[name="reqCategory"]').forEach((input) => {
        input.addEventListener('change', () => {
          if (!input.checked) return;
          category = input.value;
          clearHint();
          paint();
          if (category === 'other') memoEl.focus();
        });
      });

      memoEl.addEventListener('input', () => {
        memoCount.textContent = `${memoEl.value.length} / ${REQ_MEMO_MAX}`;
      });

      fileEl.addEventListener('change', async () => {
        const file = (fileEl.files || [])[0];
        if (!file) return;
        clearHint();
        try {
          const dataUrl = await requestImageDataUrl(file);
          image = { dataUrl, name: file.name || '공지 이미지' };
          thumbImg.src = dataUrl;
          thumb.hidden = false;
        } catch (err) {
          console.error(err);
          image = null;
          thumb.hidden = true;
          showHint('사진을 읽지 못했어요. 다른 사진으로 다시 시도해 주세요.');
        }
      });
      $('#reqThumbDel', bodyEl).addEventListener('click', () => {
        image = null;
        fileEl.value = '';
        thumb.hidden = true;
        thumbImg.removeAttribute('src');
      });

      footEl.querySelector('[data-req="cancel"]').addEventListener('click', closeModal);

      sendBtn.addEventListener('click', async () => {
        if (sendBtn.disabled) return;
        const title = showEl.value.trim();
        const noticeUrl = urlEl.value.trim();
        const memo = memoEl.value.trim();
        clearHint();
        if (category !== 'other' && !title) {
          showHint(category === 'show_register' ? '공연명을 적어 주세요.' : '작품을 골라 주세요.');
          showEl.focus();
          return;
        }
        if (!noticeUrl) {
          showHint('공지 링크를 넣어 주세요. 링크가 있어야 확인해서 반영할 수 있어요.');
          urlEl.focus();
          return;
        }
        if (!/^https?:\/\//i.test(noticeUrl)) {
          showHint('공지 링크는 http:// 또는 https:// 주소로 넣어 주세요.');
          urlEl.focus();
          return;
        }
        if (category === 'other' && !memo) {
          showHint(`기타 요청은 내용을 ${REQ_MEMO_MAX}자 이내로 적어 주세요.`);
          memoEl.focus();
          return;
        }
        if ([...memo].length > REQ_MEMO_MAX) {
          showHint(`메모는 ${REQ_MEMO_MAX}자 이내로 적어 주세요.`);
          memoEl.focus();
          return;
        }
        let showId = '';
        if (category !== 'show_register') {
          const hit = cat.matchShowByTitle(state.shows, title)
            || state.shows.find((s) => String(s.title || '').trim().toLowerCase() === title.toLowerCase());
          if (!hit) {
            showHint('작품을 목록에서 골라 주세요. 디비에 없는 공연이면 분류를 「공연 정보 등록 요청」으로 바꿔 주세요.');
            showEl.focus();
            return;
          }
          showId = hit.id;
        }

        sendBtn.disabled = true;
        const prevLabel = sendBtn.textContent;
        sendBtn.textContent = '확인 중…';
        try {
          const res = await requestsFetch('/requests/submit', {
            method: 'POST',
            payload: {
              category,
              showId,
              showTitle: title,
              noticeUrl,
              memo: category === 'other' ? memo : '',
              imageDataUrl: image ? image.dataUrl : '',
            },
          });
          const data = res.data || {};
          if (res.ok && data.ok) {
            showRequestResult({
              kind: 'ok',
              title: '요청을 접수했어요',
              message: data.message || '정보 제공 감사합니다!',
              meta: `접수번호 ${data.id}${data.status === 'needs_review' ? ' · 내용 확인 후 반영 여부가 결정돼요' : ''}`,
              icon: '📮',
            });
            return;
          }
          const code = String(data.code || '');
          showRequestResult({
            kind: 'fail',
            title: code === 'duplicate' ? '이미 있는 내용이에요' : (code === 'mismatch' ? '링크 내용이 달라요' : '접수하지 못했어요'),
            message: data.message || '요청을 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.',
            meta: code === 'duplicate'
              ? '공용 디비에 이미 반영돼 있거나, 같은 신청이 접수돼 있어요.'
              : (code === 'mismatch' ? '요청한 작품·내용과 링크의 글이 서로 다른 것 같아요. 맞는 공지 링크인지 확인해 주세요.' : ''),
            icon: '🚫',
          });
        } catch (err) {
          console.error(err);
          sendBtn.disabled = false;
          sendBtn.textContent = prevLabel;
          showHint(err && err.message ? err.message : '요청을 보내지 못했어요.');
        }
      });

      paint();
      if (!presetShow) showEl.focus();
    },
  });
}

/* 결과 카드 — 모달 본문을 결과로 바꾸고 발은 [닫기] 하나만 남긴다 */
function showRequestResult({ kind, title, message, meta = '', icon = '📮' }) {
  openModal({
    title: kind === 'ok' ? '📮 요청 접수' : '🚫 요청 반려',
    body: `
      <div class="req-result ${kind === 'ok' ? 'ok' : 'fail'}">
        <div class="req-result-emoji" aria-hidden="true">${icon}</div>
        <h3>${esc(title)}</h3>
        <p class="req-result-msg">${esc(message)}</p>
        ${meta ? `<p class="req-result-meta">${esc(meta)}</p>` : ''}
      </div>`,
    foot: '<button type="button" class="btn primary" data-req="close">닫기</button>',
    onMount: ({ footEl }) => {
      footEl.querySelector('[data-req="close"]').addEventListener('click', closeModal);
    },
  });
}

/* ── 📋 요청함 (관리자 모드 전용) ──────────────────────────────────── */
function openRequestInbox() {
  if (!adminMode) return;
  if (!adminKeyRaw) {
    /* 열쇠 원문은 저장하지 않는다 — 새로고침 뒤에는 한 번 더 넣는다 */
    toast('열쇠를 한 번 더 넣어 주세요.', '🔑');
    openAdminKeyModal(() => openRequestInbox());
    return;
  }
  const groups = [
    { key: 'pending,needs_review', label: '대기·승인필요' },
    /* 70차 — 자동 수집기·비서가 올린 후보만 모아 보는 탭 */
    { key: 'pending,needs_review', label: '🤖 자동 후보', source: 'auto' },
    { key: 'approved', label: '승인됨' },
    { key: 'applied', label: '반영완료' },
    { key: 'rejected', label: '반려' },
  ];
  let status = groups[0].key;
  let sourceFilter = '';

  openModal({
    title: '📋 요청함',
    wide: true,
    body: `
      <div class="req-inbox-tabs" role="tablist" aria-label="요청 상태">
        ${groups.map((g, i) => `<button type="button" class="req-inbox-tab${i === 0 ? ' is-on' : ''}" data-reqstatus="${g.key}" data-reqsource="${g.source || ''}" role="tab" aria-selected="${i === 0 ? 'true' : 'false'}">${esc(g.label)}</button>`).join('')}
      </div>
      <p class="req-inbox-note" id="reqInboxNote"></p>
      <div class="req-inbox-list" id="reqInboxList"><p class="sp-hint">불러오는 중…</p></div>`,
    foot: '<button type="button" class="btn ghost" data-req="refresh">🔄 새로고침</button>'
      + '<button type="button" class="btn primary" data-req="close">닫기</button>',
    onMount: ({ bodyEl, footEl }) => {
      const listEl = $('#reqInboxList', bodyEl);
      const noteEl = $('#reqInboxNote', bodyEl);
      const itemById = new Map();   // 68차 — 승인할 때 작품명·공지 주소를 쓰려고 들고 있다

      const load = async () => {
        listEl.innerHTML = '<p class="sp-hint">불러오는 중…</p>';
        try {
          const sourceQuery = sourceFilter ? `&source=${encodeURIComponent(sourceFilter)}` : '';
          const res = await requestsFetch(`/requests/list?status=${encodeURIComponent(status)}&limit=50${sourceQuery}`, { admin: true });
          if (!res.ok) {
            const msg = (res.data && res.data.message) || `요청함을 열지 못했어요 (HTTP ${res.status}).`;
            listEl.innerHTML = `<p class="ocr-status err">${esc(msg)}</p>`;
            return;
          }
          const data = res.data || {};
          const counts = data.counts || {};
          const autoPending = Number(data.autoPending) || 0;
          noteEl.textContent = `대기 ${counts.pending || 0} · 승인필요 ${counts.needs_review || 0} · 승인 ${counts.approved || 0} · 반영완료 ${counts.applied || 0} · 반려 ${counts.rejected || 0}`
            + (autoPending ? ` · 🤖 자동 후보 ${autoPending}` : '');
          const items = Array.isArray(data.items) ? data.items : [];
          itemById.clear();
          for (const it of items) itemById.set(String(it.id), it);
          if (!items.length) {
            listEl.innerHTML = sourceFilter === 'auto'
              ? '<p class="sp-empty">검수 기다리는 자동 후보가 없어요.</p>'
              : '<p class="sp-empty">이 상태의 요청이 없어요.</p>';
            return;
          }
          listEl.innerHTML = items.map((it) => reqItemHTML(it)).join('');
          fillAutoThumbs(listEl, items);
        } catch (err) {
          console.error(err);
          listEl.innerHTML = `<p class="ocr-status err">${esc(err && err.message ? err.message : '요청함을 열지 못했어요.')}</p>`;
        }
      };

      /* 70차 — 자동 후보의 원문 이미지를 카드 안에 바로 띄운다(관리자가 원문과 추출 결과를 나란히 본다).
         목록 응답에는 이미지 본문을 넣지 않고, 후보 카드 3장까지만 `/requests/item` 으로 가져온다. */
      const fillAutoThumbs = async (root, items) => {
        const targets = items.filter((it) => it.source === 'auto' && it.hasImage).slice(0, 3);
        for (const it of targets) {
          try {
            const res = await requestsFetch(`/requests/item?id=${encodeURIComponent(it.id)}`, { admin: true });
            const url = res.ok && res.data && res.data.item && res.data.item.imageDataUrl;
            const key = window.CSS && CSS.escape ? CSS.escape(String(it.id)) : String(it.id);
            const slot = root.querySelector(`[data-reqthumb="${key}"]`);
            if (!url || !slot) continue;
            slot.outerHTML = reqThumbHTML(it, url);
          } catch (err) {
            console.warn('[req-thumb]', it.id, err);
          }
        }
      };

      const decide = async (id, action) => {
        try {
          const res = await requestsFetch('/requests/decide', {
            method: 'POST',
            admin: true,
            payload: { id, action, by: '윤혜영·해나', reason: action === 'reject' ? '관리자 반려' : '' },
          });
          if (!res.ok || !(res.data && res.data.ok)) {
            toast((res.data && res.data.message) || '처리하지 못했어요.', '⚠️');
            return;
          }
          toast(action === 'approve' ? '승인했어요.' : (action === 'reject' ? '반려했어요.' : '반영완료로 표시했어요.'), action === 'reject' ? '❌' : '✅');
          /* 68차 — 승인한 요청을 공용 DB 반영 대기열(패치)로 이어 붙인다.
             승인한 공지 주소가 `catalog/shows.json` 의 그 작품 `notices` 에 남아
             같은 공지를 다시 제보해도 중복으로 걸린다. (이벤트·회차 내용 반영은
             기존 정기 반영이 처리하고, 다 되면 `✔️ 반영완료`로 표시한다)
             70차 — **자동 후보(hasPayload)는 중계 서버가 직접** 이벤트·회차 패치를
             커밋하므로 여기서 또 보내지 않는다(같은 패치를 두 번 커밋하지 않게). */
          if (action === 'approve') {
            const item = itemById.get(String(id));
            const commits = res.data && res.data.applied && Array.isArray(res.data.applied.commits) ? res.data.applied.commits : [];
            if (commits.length) {
              toast(`공용 DB 반영을 시작했어요 (${commits.length}건 · 약 1~2분 내 적용)`, '🌐');
            }
            if (item && item.noticeUrl && !item.hasPayload) {
              sendCatalogPatch('request_approved', { id: item.showId, title: item.showTitle }, {
                requestId: item.id,
                category: item.category,
                showTitle: item.showTitle,
                noticeUrl: item.noticeUrl,
                memo: item.memo,
                approvedAt: new Date().toISOString(),
              });
            }
          }
          load();
        } catch (err) {
          console.error(err);
          toast(err && err.message ? err.message : '처리하지 못했어요.', '⚠️');
        }
      };

      bodyEl.addEventListener('click', async (ev) => {
        const tab = ev.target.closest('[data-reqstatus]');
        if (tab) {
          status = tab.dataset.reqstatus;
          sourceFilter = tab.dataset.reqsource || '';
          bodyEl.querySelectorAll('[data-reqstatus]').forEach((b) => {
            const on = b === tab;
            b.classList.toggle('is-on', on);
            b.setAttribute('aria-selected', on ? 'true' : 'false');
          });
          load();
          return;
        }
        const dec = ev.target.closest('[data-reqdecide]');
        if (dec) {
          const id = dec.dataset.reqid;
          const action = dec.dataset.reqdecide;
          if (action === 'reject') {
            confirmDialog({
              title: '❌ 요청 반려',
              message: '이 요청을 반려할까요? 반려한 요청은 같은 내용으로 다시 신청할 수 있어요.',
              confirmLabel: '반려',
              danger: true,
              onConfirm: async () => { await decide(id, 'reject'); },
            });
            return;
          }
          await decide(id, action);
          return;
        }
        const del = ev.target.closest('[data-reqdel]');
        if (del) {
          const id = del.dataset.reqdel;
          confirmDialog({
            title: '🗑️ 요청 지우기',
            message: '이 요청을 DB 에서 지울까요? 시험용으로 넣은 요청을 정리할 때 씁니다.',
            confirmLabel: '지우기',
            danger: true,
            onConfirm: async () => {
              try {
                const res = await requestsFetch(`/requests/item?id=${encodeURIComponent(id)}`, { method: 'DELETE', admin: true });
                if (!res.ok) {
                  toast((res.data && res.data.message) || '지우지 못했어요.', '⚠️');
                  return;
                }
                toast('요청을 지웠어요.', '🗑️');
                load();
              } catch (err) {
                console.error(err);
                toast(err && err.message ? err.message : '지우지 못했어요.', '⚠️');
              }
            },
          });
          return;
        }
        const img = ev.target.closest('[data-reqimg]');
        if (img) {
          try {
            const res = await requestsFetch(`/requests/item?id=${encodeURIComponent(img.dataset.reqimg)}`, { admin: true });
            const url = res.ok && res.data && res.data.item && res.data.item.imageDataUrl;
            if (!url) { toast('첨부 이미지가 없어요.', '🖼'); return; }
            openLightbox(url, { label: '공지 이미지' });
          } catch (err) {
            console.error(err);
            toast('이미지를 열지 못했어요.', '⚠️');
          }
        }
      });

      footEl.querySelector('[data-req="close"]').addEventListener('click', closeModal);
      footEl.querySelector('[data-req="refresh"]').addEventListener('click', load);
      load();
    },
  });
}

/* 61차 — `공연 정보 파일 (JSON)` 섹션을 설정에서 지우면서, 그 내보내기·가져오기
   함수(downloadJson·safeFileName·exportShowJson·importShowJsonFromPicker)도 함께 지웠다.
   공연 정보는 공연정보 페이지의 `🔗 공유 링크`로만 주고받는다. */

function mergeUserEvents(current, incoming) {
  const map = new Map((current || []).map((e) => [e.id, e]));
  for (const e of incoming || []) {
    const prev = map.get(e.id);
    if (prev && (prev.source === 'user' || prev.edited)) continue;
    map.set(e.id, { ...e, source: 'user' });
  }
  return Array.from(map.values()).sort((a, b) => String(a.dateStart).localeCompare(String(b.dateStart)) || String(a.title).localeCompare(String(b.title), 'ko'));
}

/* ── 공연정보 페이지 이벤트 연결 ────────────────────────────────── */
function bindShowPage() {
  if (!els.showPage || els.showPageBody.dataset.wired) return;
  els.showPageBody.dataset.wired = '1';
  els.showPageBody.addEventListener('click', (ev) => {
    const sp = state.showPage;
    if (!sp) return;
    const show = showById(sp.showId);
    if (!show) return;

    const editEv = ev.target.closest('[data-event-edit]');
    if (editEv) {
      const found = (show.events || []).find((e) => e.id === editEv.dataset.eventEdit);
      if (found) openEventForm({ show, event: found });
      return;
    }

    /* 달력 위 이벤트 띠 → 공식 원문(원문이 없으면 그 날짜 상세로) */
    const bar = ev.target.closest('[data-ebar]');
    if (bar) {
      const found = (show.events || []).find((e) => e.id === bar.dataset.ebar);
      if (!found) return;
      if (found.url) {
        window.open(found.url, '_blank', 'noopener');
        return;
      }
      openShowDateSheet(show, bar.dataset.ebarDate || (found.dates || [])[0] || '');
      return;
    }

    /* 날짜 칸 → 그날 회차·이벤트 상세(출연진 · 관람 예정 등록) */
    const cell = ev.target.closest('.ecell');
    if (cell) {
      openShowDateSheet(show, cell.dataset.date);
      return;
    }

    const mnav = ev.target.closest('[data-mnav]');
    if (mnav) {
      const delta = Number(mnav.dataset.mnav) || 0;
      const d = new Date(sp.month.y, sp.month.m + delta, 1);
      sp.month = { y: d.getFullYear(), m: d.getMonth() };
      sp.pickDate = '';
      renderShowPage();
      return;
    }

    const castBtn = ev.target.closest('[data-cast]');
    if (castBtn) {
      const name = castBtn.dataset.cast;
      sp.cast = sp.cast.includes(name) ? sp.cast.filter((n) => n !== name) : sp.cast.concat(name);
      /* 고른 배우가 이번 달에 없으면 그 배우가 나오는 첫 달로 달력을 옮긴다 */
      if (sp.cast.length) {
        const all = (show.performances || []).filter((p) => sp.cast.every((n) => (Array.isArray(p.cast) ? p.cast : []).includes(n)));
        const prefix = `${sp.month.y}-${pad2(sp.month.m + 1)}`;
        if (all.length && !all.some((p) => String(p.date).startsWith(prefix))) {
          const d = parseISO(all[0].date);
          if (d) sp.month = { y: d.getFullYear(), m: d.getMonth() };
        }
      }
      sp.pickDate = '';
      renderShowPage();
      return;
    }

    const act = ev.target.closest('[data-act]');
    if (!act) {
      /* 45차 — 극장 좌석배치도 칩을 누르면 그 극장 배치도를 크게 */
      /* 51차 — 작품에 공식 좌석배치도(예매처·등급별)가 있으면 그 배치도를 **팝업**으로
         바로 띄운다(페이지 안 카드는 없앴다). 없으면 공용 극장 배치도 모달. */
      const vmChip = ev.target.closest('[data-venue-map]');
      if (vmChip) {
        const live = showById(sp.showId) || show;
        const maps = seatMapImagesOf(live);
        if (maps.length) {
          openOfficialSeatMapModal(live, maps);
          return;
        }
        openVenueMapModal(layoutForVenue(live.venue, live.venueId), live);
        return;
      }
      /* 좌석배치도 탭 · 크게 보기 */
      const smOpen = ev.target.closest('[data-seatmap-open]');
      if (smOpen) {
        openLightbox(smOpen.dataset.seatmapOpen, { label: smOpen.dataset.seatmapLabel || '좌석배치도' });
        return;
      }
      const smTab = ev.target.closest('[data-seatmap]');
      if (smTab) {
        sp.seatMapId = smTab.dataset.seatmap;
        renderShowPage();
      }
      return;
    }
    switch (act.dataset.act) {
      case 'close': closeShowPage(); break;
      case 'edit': openShowSheet(show.id, {}); break;
      case 'addevent': openEventForm({ show }); break;
      case 'autonotice': openAutoNotice(show); break;
      case 'addperf': openPerformanceForm({ show }); break;
      case 'castreset': sp.cast = []; sp.pickDate = ''; renderShowPage(); break;
      case 'pickclear': sp.pickDate = ''; renderShowPage(); break;
      case 'thismonth': {
        const now = new Date();
        sp.month = { y: now.getFullYear(), m: now.getMonth() };
        sp.pickDate = '';
        renderShowPage();
        break;
      }
      case 'shareshow': shareShowLink(show); break;
      case 'refresh': refreshLatest(); break;
      case 'dedupe': cleanShowEvents(show); break;
      case 'submitdb': openSubmitSheet(show); break;
      case 'updatereq': openUpdateRequestSheet(show); break;
      case 'showlist': openShowList(); break;
      default: break;
    }
  });
}

/* ── 이미지 크게 보기 ─────────────────────────────────────────────── */
/* 이미지 크게 보기. `변경`/`지우기`를 넘기면 사진을 보면서 바로 바꾸거나 지울 수 있다.
   v3 · 39차 — gallery(사진 여러 장)를 넘기면 좌우 넘기기 버튼으로 갤러리를 돌아볼 수 있다. */
let lightboxGallery = null;
function openLightbox(url, { label = '', onChange = null, onDelete = null, gallery = null, index = 0, galleryLabel = '' } = {}) {
  const urls = Array.isArray(gallery) ? gallery.filter((u) => !!u) : [];
  if (urls.length > 1) {
    lightboxGallery = {
      urls,
      idx: Math.max(0, Math.min(urls.length - 1, Number(index) || 0)),
      baseLabel: galleryLabel || label || '사진',
    };
  } else {
    lightboxGallery = null;
  }
  if (lightboxGallery) {
    paintLightbox(
      lightboxGallery.urls[lightboxGallery.idx],
      `${lightboxGallery.baseLabel} ${lightboxGallery.idx + 1}/${lightboxGallery.urls.length}`,
      null, null,
    );
  } else {
    paintLightbox(url, label || (urls.length === 1 ? galleryLabel : ''), onChange, onDelete);
  }
  els.lightbox.hidden = false;
  lockScroll();
}
function paintLightbox(url, label, onChange, onDelete) {
  if (!url) return;
  els.lightboxImg.src = url;
  els.lightboxImg.alt = label ? `${label} 크게 보기` : '첨부 이미지 크게 보기';
  const ops = els.lightboxOps;
  ops.innerHTML = '';
  if (label) {
    const tag = document.createElement('span');
    tag.className = 'lb-label';
    tag.textContent = label;
    ops.appendChild(tag);
  }
  const addOp = (text, cls, fn) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `lb-op${cls ? ` ${cls}` : ''}`;
    btn.textContent = text;
    btn.addEventListener('click', () => {
      closeLightbox();
      fn();
    });
    ops.appendChild(btn);
  };
  if (typeof onChange === 'function') addOp('🔄 변경', '', onChange);
  if (typeof onDelete === 'function') addOp('🗑️ 지우기', 'del', onDelete);
  ops.hidden = !ops.children.length;
  const multi = !!(lightboxGallery && lightboxGallery.urls.length > 1);
  if (els.lightboxPrev) els.lightboxPrev.hidden = !multi;
  if (els.lightboxNext) els.lightboxNext.hidden = !multi;
}
function lightboxStep(delta) {
  if (!lightboxGallery) return;
  const n = lightboxGallery.urls.length;
  if (n < 2) return;
  lightboxGallery.idx = (lightboxGallery.idx + delta + n) % n;
  paintLightbox(
    lightboxGallery.urls[lightboxGallery.idx],
    `${lightboxGallery.baseLabel} ${lightboxGallery.idx + 1}/${n}`,
    null, null,
  );
}
function closeLightbox() {
  els.lightbox.hidden = true;
  els.lightboxImg.removeAttribute('src');
  lightboxGallery = null;
  if (els.lightboxPrev) els.lightboxPrev.hidden = true;
  if (els.lightboxNext) els.lightboxNext.hidden = true;
  if (els.lightboxOps) {
    els.lightboxOps.innerHTML = '';
    els.lightboxOps.hidden = true;
  }
  lockScroll();
}

/* ── 설정 · 백업 ──────────────────────────────────────────────────── */
async function openSettings(focusSection = null) {
  let summary;
  try {
    summary = await db.storageSummary();
  } catch (err) {
    console.error(err);
    summary = { counts: { shows: 0, records: 0, stamps: 0, settings: 0 }, bytes: 0, quota: null, usage: null };
  }
  const imageCount = state.records.reduce((n, r) => n + (r.receiptImage ? 1 : 0) + (r.seatImage ? 1 : 0) + castImagesOf(r).length, 0)
    + state.shows.reduce((n, s) => n + (s.poster ? 1 : 0), 0)
    + state.stamps.reduce((n, b) => n + (b.image ? 1 : 0), 0);
  const lastBackup = state.settings['backup.lastAt'] ? fmtStamp(state.settings['backup.lastAt']) : '아직 없음';
  const theme = state.settings['ui.theme'] || 'auto';
  const ocrKey = state.settings['ocr.key'] || '';
  const workerUrl = workerUrlNow();
  const keyTail = ocrKey ? ocrKey.slice(-4) : '';

  const body = `
    <div class="settings">
      <section class="set-section">
        <h3>저장 현황</h3>
        <div class="set-card">
          <div class="count-grid">
            <div class="count-cell"><div class="cn">${summary.counts.shows}</div><div class="ck">공연</div></div>
            <div class="count-cell"><div class="cn">${summary.counts.records}</div><div class="ck">일정</div></div>
            <div class="count-cell"><div class="cn">${summary.counts.stamps}</div><div class="ck">도장판</div></div>
            <div class="count-cell"><div class="cn">${imageCount}</div><div class="ck">이미지</div></div>
          </div>
          <div class="storage-line">앱 데이터 약 <b>${fmtBytes(summary.bytes)}</b>${summary.usage ? ` · 브라우저 저장소 ${fmtBytes(summary.usage)} 사용 중` : ''}</div>
          <p class="set-note">모든 기록은 이 기기의 IndexedDB에 저장돼요. 기기를 옮기거나 브라우저를 정리하기 전에 JSON으로 백업해 두세요.</p>
        </div>
      </section>

      <section class="set-section">
        <h3>화면 테마</h3>
        <div class="set-card">
          <div class="seg" id="themeSeg">
            <button type="button" data-theme-value="auto" aria-pressed="${theme === 'auto'}">자동</button>
            <button type="button" data-theme-value="light" aria-pressed="${theme === 'light'}">라이트</button>
            <button type="button" data-theme-value="dark" aria-pressed="${theme === 'dark'}">다크</button>
          </div>
        </div>
      </section>

      <section class="set-section">
        <h3>OCR 무료 개인 키</h3>
        <div class="set-card">
          <div class="set-row">
            <div class="sr-main">
              <div class="sr-label">내역서 자동 읽기
                <span class="key-state ${ocrKey ? 'on' : 'off'}">${ocrKey ? '등록됨' : '미등록'}</span>
              </div>
              <div class="sr-desc">OCR.space 무료 키 · 월 25,000회 · 카드 등록 없음</div>
            </div>
          </div>
          <div class="input-with-btn">
            <input type="text" id="setOcrKey" placeholder="발급받은 무료 키 붙여넣기" value="" autocomplete="off" spellcheck="false">
            <button type="button" class="btn soft sm" id="btnSetOcrKey">${ocrKey ? '교체' : '저장'}</button>
          </div>
          <div class="set-actions">
            <a class="btn ghost sm" href="https://ocr.space/ocrapi/freekey" target="_blank" rel="noopener noreferrer" style="text-decoration:none">무료 키 발급 ↗</a>
            ${ocrKey ? '<button type="button" class="btn danger-soft sm" id="btnOcrKeyDelete">키 삭제</button>' : ''}
            <button type="button" class="btn ghost sm" id="btnOcrTutorialAgain">튜토리얼 다시 보기</button>
          </div>
          <p class="set-note">${ocrKey ? `저장된 키 끝자리 <b>${esc(keyTail)}</b> · ` : ''}키는 이 기기에만 저장되고 앱 파일에는 들어가지 않아요. 앱을 공유해도 다른 사람에게 전달되지 않아요.</p>
        </div>
      </section>

      ${adminMode ? `
      <section class="set-section" id="setWorker">
        <h3>✨ 자동 등록 중계 서버 (Cloudflare Worker)</h3>
        <div class="set-card">
          <div class="set-row">
            <div class="sr-main">
              <div class="sr-label">공지 자동 찾기
                <span class="key-state ${workerUrl ? 'on' : 'off'}" id="setWorkerState">${workerUrl ? '주소 저장됨' : '미설정'}</span>
              </div>
              <div class="sr-desc">X·공홈·이미지 공지를 서버가 읽어 회차·이벤트로 찾아 줍니다</div>
            </div>
          </div>
          <div class="input-with-btn">
            <input type="url" id="setWorkerUrl" inputmode="url" placeholder="https://yeonmyu-notice.내이름.workers.dev" value="${esc(workerUrl)}" autocomplete="off" spellcheck="false">
            <button type="button" class="btn soft sm" id="btnWorkerSave">저장</button>
          </div>
          <div class="set-actions">
            <button type="button" class="btn primary sm" id="btnWorkerCheck">연결 확인</button>
            ${workerUrl ? '<button type="button" class="btn danger-soft sm" id="btnWorkerDelete">주소 지우기</button>' : ''}
            <a class="btn ghost sm" href="https://github.com/imurdemian/yeonmyu-board/tree/main/worker" target="_blank" rel="noopener noreferrer" style="text-decoration:none">서버 만드는 법 ↗</a>
          </div>
          <p class="ai-status" id="workerStatus" hidden></p>
          <p class="set-note">
            주소는 이 기기에만 저장돼요. 서버에는 <b>작품 이름·공지 링크·이미지</b>만 보내고 <b>예매·관극 기록은 보내지 않아요</b>. 이미지 속 글자 읽기는 서버에 Gemini 키(<b>GEMINI_API_KEY</b>)가 있을 때만 동작하고, 없으면 공지 링크의 본문 글자만 읽어요.
          </p>
        </div>
      </section>` : ''}

      <section class="set-section" id="setBackup">
        <h3>백업 · 복원</h3>
        <div class="set-card">
          <div class="set-row">
            <div class="sr-main">
              <div class="sr-label">JSON 백업</div>
              <div class="sr-desc">마지막 백업 · ${esc(lastBackup)}</div>
            </div>
          </div>
          <div class="set-actions">
            <button type="button" class="btn primary sm" id="btnExport">JSON 내보내기</button>
            <button type="button" class="btn ghost sm" id="btnImport">JSON 불러오기</button>
            <button type="button" class="btn ghost sm" id="btnDedupe">🧹 중복 일정 정리</button>
          </div>
          <input type="file" id="importFile" accept="application/json,.json">
          <p class="set-note">포스터·캐보·도장판 이미지와 후기까지 한 파일에 담겨요. 불러올 때 <b>덮어쓰기</b>(현재 데이터를 모두 지우고 복원) 또는 <b>병합</b>(같은 예매번호·날짜·시간·좌석의 일정은 하나로 합치고 나머지는 유지)을 고를 수 있어요.</p>
          <p class="set-note"><b>🧹 중복 일정 정리</b>를 누르면 다른 기기와 병합하며 생긴 같은 일정을 미리 보고 하나로 합쳐요. 도장판 배정이 있는 쪽을 남겨요.</p>
          <p class="set-note">백업 파일에는 OCR 키도 함께 담겨요. 다른 사람에게 건넬 파일이라면 설정에서 키를 지운 뒤 내보내 주세요.</p>
        </div>
      </section>

      <section class="set-section">
        <h3>데이터 관리</h3>
        <div class="set-card">
          <div class="sr-main">
            <div class="sr-label">모든 데이터 삭제</div>
            <div class="sr-desc">공연·일정·이미지·도장판·설정을 이 기기에서 지워요.</div>
          </div>
          <div class="set-actions">
            <button type="button" class="btn danger-soft sm" id="btnReset">초기화</button>
          </div>
        </div>
      </section>

      <section class="set-section">
        <h3>앱 정보</h3>
        <div class="set-card">
          <div class="set-row">
            <div class="sr-main">
              <div class="sr-label">연뮤 정산판 v2</div>
              <div class="sr-desc">2단계 · 포스터 달력 · 관극 카드 · 도장판 (schema ${db.SCHEMA_VERSION})</div>
            </div>
          </div>
          ${isStandalone()
            ? '<p class="set-note">지금 앱으로 실행 중이에요. 홈 화면 아이콘으로 열면 주소창 없이 뜹니다.</p>'
            : installPrompt
              ? '<button type="button" class="btn ghost sm" id="btnInstall">홈 화면에 앱으로 설치</button>'
              : '<p class="set-note">브라우저 메뉴의 <b>홈 화면에 추가</b>로 앱처럼 열 수 있어요.</p>'}
          <p class="set-note">공개용 정적 웹앱이에요. 앱 소스에는 개인 예매 정보나 OCR 키가 들어 있지 않아요.</p>
        </div>
      </section>
    </div>`;

  openModal({
    title: '설정 · 백업',
    body,
    foot: '<button type="button" class="btn ghost" data-act="close">닫기</button>',
    onMount: ({ bodyEl, footEl }) => {
      footEl.querySelector('[data-act="close"]').addEventListener('click', closeModal);

      bodyEl.querySelectorAll('#themeSeg [data-theme-value]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const value = applyTheme(btn.dataset.themeValue);
          await db.settingSet('ui.theme', value);
          state.settings = await db.settingsAll();
          bodyEl.querySelectorAll('#themeSeg [data-theme-value]').forEach((b) => {
            b.setAttribute('aria-pressed', b.dataset.themeValue === value ? 'true' : 'false');
          });
        });
      });

      const keyInput = $('#setOcrKey', bodyEl);
      $('#btnSetOcrKey', bodyEl).addEventListener('click', async () => {
        const value = normalizeOcrKey(keyInput.value);
        if (!value) { toast('키를 입력해 주세요.', '🔑'); keyInput.focus(); return; }
        await db.settingSet('ocr.key', value);
        await db.settingSet('ocr.savedAt', new Date().toISOString());
        state.settings = await db.settingsAll();
        toast('OCR 무료 키를 저장했어요.', '🔑');
        rerenderSettings(bodyEl);
      });
      const delBtn = $('#btnOcrKeyDelete', bodyEl);
      if (delBtn) {
        delBtn.addEventListener('click', async () => {
          await db.settingDelete('ocr.key');
          state.settings = await db.settingsAll();
          toast('키를 지웠어요.', '🗑️');
          rerenderSettings(bodyEl);
        });
      }
      $('#btnOcrTutorialAgain', bodyEl).addEventListener('click', openOcrTutorial);

      /* 26차 — 중계 서버(Cloudflare Worker) 주소 저장 · 연결 확인
         140차 — 이 섹션은 관리자 모드에서만 그린다(사용자 모드 DOM 에는 없다). */
      const workerInput = $('#setWorkerUrl', bodyEl);
      const workerStatus = $('#workerStatus', bodyEl);
      const workerSaveBtn = $('#btnWorkerSave', bodyEl);
      if (workerInput && workerSaveBtn) workerSaveBtn.addEventListener('click', () => {
        const raw = (workerInput.value || '').trim();
        if (!raw) { toast('중계 서버 주소를 먼저 넣어 주세요.', '✨'); workerInput.focus(); return; }
        const saved = workerUrlSave(raw);
        if (!saved) {
          setAiStatus(workerStatus, 'fail', '주소는 http:// 또는 https:// 로 시작해야 해요.');
          workerInput.focus();
          return;
        }
        toast('중계 서버 주소를 저장했어요.', '✨');
        rerenderSettings(bodyEl);
      });
      const workerCheckBtn = $('#btnWorkerCheck', bodyEl);
      if (workerInput && workerCheckBtn) workerCheckBtn.addEventListener('click', async (ev) => {
        const btn = ev.currentTarget;
        const raw = (workerInput.value || '').trim();
        if (!raw) {
          setAiStatus(workerStatus, 'fail', '중계 서버 주소를 먼저 넣어 주세요.');
          workerInput.focus();
          return;
        }
        btn.disabled = true;
        setAiStatus(workerStatus, 'loading', '⏳ 중계 서버에 연결해 보는 중…');
        try {
          const data = await workerFetch(raw, { method: 'GET', timeout: 12000 });
          const saved = workerUrlSave(raw);
          const stateEl = $('#setWorkerState', bodyEl);
          if (stateEl && saved) {
            stateEl.textContent = '주소 저장됨';
            stateEl.className = 'key-state on';
          }
          setAiStatus(workerStatus, data.hasVision ? 'done' : 'warn', data.hasVision
            ? `연결했어요 · 이미지 글자 읽기 사용 가능${data.model ? ` (${data.model})` : ''}`
            : '연결했어요 · 서버에 Gemini 키가 없어 공지 링크의 본문 글자만 읽어요. 이미지까지 읽으려면 서버에 GEMINI_API_KEY 를 넣어 주세요.');
          toast('중계 서버에 연결했어요.', '✨');
        } catch (err) {
          console.warn('[worker-health]', err);
          setAiStatus(workerStatus, 'fail', (err && err.message) || '중계 서버에 연결하지 못했어요.');
        } finally {
          btn.disabled = false;
        }
      });
      const workerDelBtn = $('#btnWorkerDelete', bodyEl);
      if (workerDelBtn) {
        workerDelBtn.addEventListener('click', () => {
          workerUrlSave('');
          toast('중계 서버 주소를 지웠어요.', '🗑️');
          rerenderSettings(bodyEl);
        });
      }

      $('#btnExport', bodyEl).addEventListener('click', async (ev) => {
        const btn = ev.currentTarget;
        btn.disabled = true;
        btn.textContent = '내보내는 중…';
        try {
          const payload = await db.exportPayload();
          const json = JSON.stringify(payload, null, 2);
          const blob = new Blob([json], { type: 'application/json' });
          const d = new Date();
          const name = `yeonmyu-board-backup-${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}.json`;
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = name;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          await db.settingSet('backup.lastAt', new Date().toISOString());
          state.settings = await db.settingsAll();
          toast(`백업 파일을 내려받았어요 (${fmtBytes(blob.size)})`, '💾');
          const desc = $('#setBackup .sr-desc', bodyEl);
          if (desc) desc.textContent = `마지막 백업 · ${fmtStamp(new Date().toISOString())}`;
        } catch (err) {
          console.error(err);
          toast('백업 파일을 만들지 못했어요.', '⚠️');
        } finally {
          btn.disabled = false;
          btn.textContent = 'JSON 내보내기';
        }
      });

      const importInput = $('#importFile', bodyEl);
      $('#btnImport', bodyEl).addEventListener('click', () => importInput.click());
      importInput.addEventListener('change', async () => {
        const file = importInput.files && importInput.files[0];
        importInput.value = '';
        if (!file) return;
        await startImport(file);
      });
      const dedupeBtn = $('#btnDedupe', bodyEl);
      if (dedupeBtn) dedupeBtn.addEventListener('click', () => openDedupeSheet());

      $('#btnReset', bodyEl).addEventListener('click', () => {
        const counts = summary.counts;
        confirmDialog({
          title: '모든 데이터를 지울까요?',
          message: `공연 <b>${counts.shows}</b>개 · 일정 <b>${counts.records}</b>건 · 도장판 <b>${counts.stamps}</b>장 · 이미지 <b>${imageCount}</b>장이 이 기기에서 사라져요.<br>되돌릴 수 없으니 먼저 JSON으로 백업해 두세요.`,
          confirmLabel: '모두 삭제',
          danger: true,
          onConfirm: async () => {
            await db.clearAll();
            applyTheme('auto');
            await loadAll();
            closeModal();
            renderAll();
            toast('모든 데이터를 지웠어요.', '🧹');
          },
        });
      });

      const installBtn = $('#btnInstall', bodyEl);
      if (installBtn && installPrompt) {
        installBtn.addEventListener('click', async () => {
          installPrompt.prompt();
          try { await installPrompt.userChoice; } catch (_) { /* noop */ }
          installPrompt = null;
          installBtn.disabled = true;
          installBtn.textContent = '설치 창을 닫았어요';
        });
      }

      if (focusSection) {
        const target = bodyEl.querySelector(`#${focusSection}`);
        if (target) setTimeout(() => target.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60);
      }
    },
  });
}

function rerenderSettings(bodyEl) {
  const scroll = bodyEl.scrollTop;
  openSettings();
  requestAnimationFrame(() => {
    if (els.modalBody) els.modalBody.scrollTop = scroll;
  });
}

async function startImport(file) {
  let payload;
  try {
    const text = await file.text();
    payload = JSON.parse(text);
    db.validatePayload(payload);
  } catch (err) {
    console.error(err);
    toast(err && err.message ? err.message : '백업 파일을 읽지 못했어요.', '⚠️');
    return;
  }
  const counts = db.countPayload(payload);
  const exported = payload.exportedAt ? fmtStamp(payload.exportedAt) : '날짜 정보 없음';
  const rows = [
    ['일정', counts.records], ['공연', counts.shows], ['도장판', counts.stamps],
  ].map(([k, v]) => `<b>${k} ${v}</b>`).join(' · ');

  openModal({
    title: '백업 불러오기',
    body: `
      <p class="set-note" style="font-size:13px;color:var(--text)">
        <b>${esc(file.name)}</b><br>${esc(exported)} 백업 · ${rows}
      </p>
      <div class="field">
        <label>불러오는 방법</label>
        <div class="status-pick" id="importMode" role="radiogroup" aria-label="불러오는 방법">
          <button type="button" class="status-opt" role="radio" aria-checked="true" data-mode="replace">
            <span class="so-emoji" aria-hidden="true">♻️</span>
            <span class="so-text"><span class="so-title">덮어쓰기</span><span class="so-desc">지금 데이터를 모두 지우고 백업 내용으로 복원</span></span>
            <span class="so-check" aria-hidden="true">✓</span>
          </button>
          <button type="button" class="status-opt" role="radio" aria-checked="false" data-mode="merge">
            <span class="so-emoji" aria-hidden="true">➕</span>
            <span class="so-text"><span class="so-title">병합</span><span class="so-desc">같은 항목은 백업 것으로 바꾸고, 나머지는 남기기</span></span>
            <span class="so-check" aria-hidden="true">✓</span>
          </button>
        </div>
      </div>`,
    foot: '<button type="button" class="btn ghost" data-act="cancel">취소</button>'
      + '<button type="button" class="btn primary" data-act="run">불러오기</button>',
    onMount: ({ bodyEl, footEl }) => {
      let mode = 'replace';
      bodyEl.querySelectorAll('#importMode [data-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          mode = btn.dataset.mode;
          bodyEl.querySelectorAll('#importMode [data-mode]').forEach((b) => {
            b.setAttribute('aria-checked', b.dataset.mode === mode ? 'true' : 'false');
          });
        });
      });
      footEl.querySelector('[data-act="cancel"]').addEventListener('click', () => {
        closeModal();
        openSettings('setBackup');
      });
      footEl.querySelector('[data-act="run"]').addEventListener('click', async (ev) => {
        const btn = ev.currentTarget;
        btn.disabled = true;
        btn.textContent = '불러오는 중…';
        try {
          const res = await db.importPayload(payload, { mode });
          await loadAll();
          renderAll();
          closeModal();
          const st2 = (res && res._stats) || {};
          if (mode === 'merge') {
            toast(`백업을 병합했어요 · 새 일정 ${st2.recordsAdded || 0}건 · 합친 일정 ${st2.recordsMerged || 0}건`, '📥');
          } else {
            toast(`백업을 복원했어요 · 일정 ${counts.records}건`, '📥');
          }
          openSettings('setBackup');
        } catch (err) {
          console.error(err);
          toast('복원하지 못했어요. 파일을 확인해 주세요.', '⚠️');
          btn.disabled = false;
          btn.textContent = '불러오기';
        }
      });
    },
  });
}

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches
    || window.navigator.standalone === true;
}

/* ── 좌석표·지출 탭 ───────────────────────────────────────────────── */
/* 지출 규칙 (해나 님 판 개편본과 동일)
     · 실예매(booked)          → 지출 합계에 포함
        103차 — 실예매 안에 좌석별 양도(out)가 있으면 그 좌석 금액을 빼고,
                 나눔(share) 좌석은 내 돈 내고 준 것이라 그대로 포함한다
     · 양수(take)              → 포함 (나눔 양수는 0원)
     · 양도(give)              → 달력·관극 카드·지출에서 제외
     · 나눔 양도(give+share)   → 지출 합계에 금액 그대로 포함
     · 관람 예정(planned)      → 확정 지출에서 제외 (참고 표시만) */
function showKeyOf(rec) {
  return recordShowId(rec) || `title:${String(rec.showTitle || '').trim().toLowerCase()}`;
}

function expenseInfoOf(rec) {
  const price = Number(rec.price) || 0;
  if (rec.status === 'booked') {
    /* 130차 — 좌석별 양도(out)·양수(in) + 나눔(share) 조합까지 지출에 반영:
       양도만=제외, 양도+나눔·나눔 양수(레거시 포함)=포함, 양수=포함, 양수+나눔=0원 */
    const items = seatItemsOf(rec);
    if (!items.some((it) => seatTransferOf(it))) return { included: true, amount: price, kind: 'booked', label: '' };
    let outOnly = 0; let outShare = 0; let inPaid = 0; let inShare = 0;
    for (const it of items) {
      const t = seatTransferOf(it);
      const share = seatShareOf(it);
      if (t === 'out') { if (share) outShare += 1; else outOnly += 1; }
      else if (t === 'in') { if (share) inShare += 1; else inPaid += 1; }
    }
    const notes = [];
    if (outOnly) notes.push(`양도 ${outOnly}석 제외`);
    if (outShare) notes.push(`나눔 ${outShare}석 포함`);
    if (inPaid) notes.push(`양수 ${inPaid}석 포함`);
    if (inShare) notes.push(`나눔 양수 ${inShare}석 0원`);
    const deducted = seatOutDeductionOf(rec);
    const amount = Math.max(0, price - deducted);
    const mineSeat = items.some(seatIsOwn);
    if (price > 0 && amount <= 0 && !mineSeat) {
      return { included: false, amount: 0, kind: 'bookedGiven', label: `${notes.join(' · ')} · 지출 제외` };
    }
    return { included: true, amount, kind: 'booked', label: notes.join(' · ') };
  }
  if (rec.status === 'transfer') {
    const dir = rec.transferKind;
    if (dir === 'in') {
      return rec.transferShare
        ? { included: true, amount: 0, kind: 'takeShare', label: '나눔 양수 · 0원' }
        : { included: true, amount: price, kind: 'take', label: '양수' };
    }
    if (dir === 'out') {
      return rec.transferShare
        ? { included: true, amount: price, kind: 'giveShare', label: '나눔 양도 · 지출 반영' }
        : { included: false, amount: 0, kind: 'give', label: '양도 · 지출 제외' };
    }
    return { included: false, amount: 0, kind: 'share', label: '나눔 · 지출 제외' };
  }
  return { included: false, amount: 0, kind: rec.status || 'planned', label: '관람 예정 · 지출 제외' };
}

function monthKeyOf(rec) {
  return String(rec.date || '').slice(0, 7);
}

function monthsWithRecords() {
  const map = new Map();
  for (const rec of state.records) {
    const key = monthKeyOf(rec);
    if (!/^\d{4}-\d{2}$/.test(key)) continue;
    map.set(key, (map.get(key) || 0) + 1);
  }
  return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
}

function monthLabel(key) {
  const [y, m] = String(key).split('-');
  return `${y}년 ${Number(m)}월`;
}

function periodText() {
  return state.expPeriod === 'all' ? '전체 기간' : monthLabel(state.expPeriod);
}

function recordsInExpenseFilter() {
  return state.records.filter((rec) => {
    if (state.expPeriod !== 'all' && monthKeyOf(rec) !== state.expPeriod) return false;
    if (state.expShow !== 'all' && showKeyOf(rec) !== state.expShow) return false;
    return true;
  });
}

function expenseSet() {
  const recs = recordsInExpenseFilter();
  const rows = recs.map((rec) => ({ rec, info: expenseInfoOf(rec) }));
  const paid = rows.filter((x) => x.info.included);
  const total = paid.reduce((sum, x) => sum + x.info.amount, 0);
  const count = paid.length;
  const planned = rows.filter((x) => x.rec.status === 'planned');
  return {
    rows,
    paid,
    total,
    count,
    average: count ? Math.round(total / count) : 0,
    plannedCount: planned.length,
    plannedAmount: planned.reduce((sum, x) => sum + (Number(x.rec.price) || 0), 0),
  };
}

function showTitleOf(key) {
  if (key.startsWith('title:')) return key.slice(6);
  const show = showById(key);
  return (show && show.title) || key;
}

function renderExpenseFilters() {
  if (!els.expPeriod) return;
  const months = monthsWithRecords();
  if (state.expPeriod !== 'all' && !months.some(([k]) => k === state.expPeriod)) state.expPeriod = 'all';
  els.expPeriod.innerHTML = [
    `<option value="all">전체 기간</option>`,
    ...months.map(([key, n]) => `<option value="${key}">${esc(monthLabel(key))} (${n})</option>`),
  ].join('');
  els.expPeriod.value = state.expPeriod;

  /* 작품 목록은 지출·좌석 기록이 있는 작품만 */
  const map = new Map();
  for (const rec of state.records) {
    const key = showKeyOf(rec);
    if (!map.has(key)) map.set(key, { key, title: rec.showTitle || '제목 없음', count: 0 });
    map.get(key).count += 1;
  }
  const shows = Array.from(map.values()).sort((a, b) => String(a.title).localeCompare(String(b.title), 'ko'));
  if (state.expShow !== 'all' && !shows.some((s) => s.key === state.expShow)) state.expShow = 'all';
  els.expShow.innerHTML = [
    `<option value="all">전체 작품</option>`,
    ...shows.map((s) => `<option value="${esc(s.key)}">${esc(s.title)} (${s.count})</option>`),
  ].join('');
  els.expShow.value = state.expShow;
}

function renderExpenseSummary(set) {
  /* 48차 — 구 버전 #expenseCard 의 3칸 요약 그리드(총 지출 합계 · 총 관극 · 지출 제외)를
     신 버전 규칙(양도 제외 · 나눔 양도 포함 · 관람 예정 제외)에 맞춰 채운다. */
  const today = todayISO();
  const mine = set.rows.filter((x) => x.info.kind !== 'give' && x.info.kind !== 'share' && x.info.kind !== 'bookedGiven');
  const doneCount = mine.filter((x) => x.info.kind !== 'planned' && x.rec.date && x.rec.date < today).length;
  const giveRows = set.rows.filter((x) => x.info.kind === 'give' || x.info.kind === 'share' || x.info.kind === 'bookedGiven');
  const excludedAmount = set.plannedAmount + giveRows.reduce((s, x) => s + (Number(x.rec.price) || 0), 0);
  els.expSummary.innerHTML = `
    <div class="stat-box">
      <div class="stat-label">총 지출 합계</div>
      <div class="stat-val">${moneyText(set.total)}</div>
      <div class="stat-sub">티켓 평균 ${moneyText(set.average)}</div>
    </div>
    <div class="stat-box">
      <div class="stat-label">총 관극</div>
      <div class="stat-val">${mine.length}<small>회</small></div>
      <div class="stat-sub">완료 ${doneCount} · 예정 ${set.plannedCount}</div>
    </div>
    <div class="stat-box">
      <div class="stat-label">지출 제외</div>
      <div class="stat-val">${moneyText(excludedAmount)}</div>
      <div class="stat-sub">예정 ${set.plannedCount} · 양도 ${giveRows.length}</div>
    </div>`;
  const bits = [];
  if (set.plannedCount) bits.push(`관람 예정 <b>${set.plannedCount}건</b> · ${moneyText(set.plannedAmount)}은 확정 지출에서 빠져요`);
  else bits.push('관람 예정 일정은 확정 지출에서 빠져요');
  const gives = set.rows.filter((x) => x.info.kind === 'give');
  if (gives.length) bits.push(`양도 <b>${gives.length}건</b>은 지출에서 빠져요`);
  const shareOut = set.rows.filter((x) => x.info.kind === 'giveShare');
  if (shareOut.length) bits.push(`나눔 양도 <b>${shareOut.length}건</b>은 금액 그대로 지출에 넣었어요`);
  const bookedOut = set.rows.filter((x) => x.info.kind === 'booked' && /양도/.test(x.info.label || ''));
  if (bookedOut.length) bits.push(`좌석별 양도 <b>${bookedOut.length}건</b>은 그 좌석 금액을 빼고 계산했어요`);
  const bookedShareOnly = set.rows.filter((x) => x.info.kind === 'booked' && /나눔/.test(x.info.label || ''));
  if (bookedShareOnly.length) bits.push(`좌석별 나눔 <b>${bookedShareOnly.length}건</b>은 금액 그대로 지출에 넣었어요`);
  els.expNote.innerHTML = bits.join(' · ');
}

function renderExpenseByShow(set) {
  const map = new Map();
  for (const { rec, info } of set.paid) {
    const key = showKeyOf(rec);
    if (!map.has(key)) map.set(key, { key, title: rec.showTitle || '제목 없음', count: 0, total: 0 });
    const item = map.get(key);
    item.count += 1;
    item.total += info.amount;
  }
  const list = Array.from(map.values()).sort((a, b) => b.total - a.total);
  if (!list.length) {
    els.expByShow.innerHTML = '';
    return;
  }
  els.expByShow.innerHTML = `
    <div class="exp-bars-head"><h3>작품별 지출</h3><span class="pill">${list.length}작품</span></div>
    ${list.map((x) => {
    const pct = set.total ? Math.round((x.total / set.total) * 100) : 0;
    /* 막대 길이와 옆의 % 가 같은 뜻이 되게 전체 대비 비중으로 그린다 */
    return `<div class="exp-bar-row">
        <div class="exp-bar-top">
          <span class="eb-title">${esc(x.title)}</span>
          <span class="eb-amount">${x.count}회 · <b>${moneyText(x.total)}</b></span>
        </div>
        <div class="exp-bar"><i style="width:${Math.max(2, pct)}%"></i></div>
        <span class="eb-pct">${pct}%</span>
      </div>`;
  }).join('')}`;
}

function renderExpenseByTicket(set) {
  const map = new Map();
  for (const { rec, info } of set.paid) {
    if (info.kind === 'takeShare') continue;
    const label = ticketTypeOf(rec) || '권종 미기재';
    if (!map.has(label)) map.set(label, { label, count: 0, total: 0 });
    const item = map.get(label);
    item.count += 1;
    item.total += info.amount;
  }
  const list = Array.from(map.values()).sort((a, b) => b.total - a.total).slice(0, 6);
  if (!list.length) {
    els.expByTicket.innerHTML = '';
    return;
  }
  els.expByTicket.innerHTML = `
    <div class="exp-bars-head"><h3>권종 · 할인</h3><span class="pill">${list.length}종</span></div>
    <div class="ticket-chips">${list.map((x) => `<span class="ticket-chip">${esc(x.label)} <b>${x.count}회</b> · ${moneyText(x.total)}</span>`).join('')}</div>`;
}

/* 48차 — 구 버전 장부(작품별 접기/펼치기 + 행 클릭 → 관극 카드) 이식 */
const LEDGER_OPEN_PREFIX = 'ymv2.ledgerOpen.';
function ledgerIsOpen(key) {
  try { return sessionStorage.getItem(LEDGER_OPEN_PREFIX + key) === '1'; } catch (e) { return false; }
}
function ledgerSetOpen(key, open) {
  try {
    if (open) sessionStorage.setItem(LEDGER_OPEN_PREFIX + key, '1');
    else sessionStorage.removeItem(LEDGER_OPEN_PREFIX + key);
  } catch (e) { /* 저장이 막혀 있어도 화면은 그대로 동작합니다 */ }
}

function ledgerRowHTML(rec) {
  const info = expenseInfoOf(rec);
  const seatText = seatTextOf(rec);
  const status = info.kind === 'planned'
    ? '관람 예정'
    : rec.status === 'transfer'
      ? transferLabel(rec)
      : info.kind === 'bookedGiven'
        ? '양도'
        : (rec.date && rec.date < todayISO() ? '관람완료' : '예매');
  const bits = [fmtDateDot(rec.date), rec.time, seatText, status, ticketTypeOf(rec)].filter(Boolean);
  const priceText = info.included ? moneyText(info.amount) : (info.kind === 'planned' ? '예정' : '제외');
  const name = seatText || (rec.status === 'transfer' ? transferLabel(rec) : '좌석 미정');
  const tag = info.label ? `<span class="exp-tag ${info.kind}">${esc(info.label)}</span>` : '';
  return `<button type="button" class="ledger-row${info.included ? '' : ' muted'}" data-id="${esc(rec.id)}">
      <span class="ledger-left">
        <span class="ledger-name">${esc(name)}${tag ? ` ${tag}` : ''}</span>
        <span class="ledger-sub">${esc(bits.join(' · '))}</span>
      </span>
      <span class="ledger-amt">${priceText}</span>
    </button>`;
}

function renderExpenseList(set) {
  const rows = set.rows.slice();
  if (!rows.length) {
    els.expenseList.innerHTML = '<div class="empty-inline">이 조건에 맞는 기록이 없어요.<br>기간이나 작품을 <b>전체</b>로 바꿔 보세요.</div>';
    return;
  }
  const map = new Map();
  for (const x of rows) {
    const key = showKeyOf(x.rec);
    if (!map.has(key)) {
      map.set(key, { key, title: x.rec.showTitle || showTitleOf(key) || '제목 없음', items: [], total: 0 });
    }
    const g = map.get(key);
    g.items.push(x);
    if (x.info.included) g.total += x.info.amount;
  }
  const groups = Array.from(map.values())
    .sort((a, b) => b.total - a.total || a.title.localeCompare(b.title, 'ko'));
  for (const g of groups) {
    g.items.sort((a, b) => `${a.rec.date || ''}${a.rec.time || ''}`.localeCompare(`${b.rec.date || ''}${b.rec.time || ''}`));
  }
  let html = '';
  groups.forEach((g, i) => {
    const open = ledgerIsOpen(g.key);
    const paidCount = g.items.filter((x) => x.info.included).length;
    html += `<div class="ledger-work-head">
        <span class="lwh-main">
          <span class="lwh-title">${esc(g.title)}</span>
          <span class="lwh-sub">${paidCount}회 · 소계 <span class="mono">${moneyText(g.total)}</span></span>
        </span>
        <button type="button" class="lwh-toggle${open ? ' open' : ''}" data-ledger-toggle="${esc(g.key)}" aria-expanded="${open ? 'true' : 'false'}" aria-controls="ledgerGroup-${i}">
          <span class="lwh-toggle-text">${open ? '접기' : '상세보기'}</span><span class="lwh-caret" aria-hidden="true">${open ? '▴' : '▾'}</span>
        </button>
      </div>
      <div class="ledger-group" id="ledgerGroup-${i}"${open ? '' : ' hidden'}>${g.items.map((x) => ledgerRowHTML(x.rec)).join('')}</div>`;
  });
  html += `<div class="ledger-total"><span>전체 합계 · ${set.paid.length}회</span><span class="mono">${moneyText(set.total)}</span></div>`;
  els.expenseList.innerHTML = html;
}

/* ── ② 좌석표 정산 ────────────────────────────────────────────────
   47차 — 관람 예정(planned) 으로 적은 좌석도 배치도에 찍는다(노란색 `soon`).
   양도는 받은 쪽(in·share)만 내 자리로 본다. */
function seatRecordsFor(showKey) {
  return state.records.filter((rec) => {
    if (showKeyOf(rec) !== showKey) return false;
    /* 103차 — 실예매 안의 양도·나눔 좌석은 빼고 내가 앉는 좌석만 좌석표에 찍는다 */
    if (!ownSeatTextOf(rec)) return false;
    if (rec.status === 'booked' || rec.status === 'planned') return true;
    if (rec.status === 'transfer') return rec.transferKind === 'in' || rec.transferKind === 'share';
    return false;
  });
}

/* 그 작품에서 실제로 돈을 낸 실예매·양수(나눔 양수 포함) — 배우별 관람 횟수의 바탕 */
function paidRecordsFor(showKey) {
  return state.records.filter((rec) => {
    if (showKeyOf(rec) !== showKey) return false;
    /* 103차 — 모든 좌석을 양도·나눔 보낸 실예매는 관람 횟수에서 빠진다 */
    if (rec.status === 'booked') return hasOwnSeat(rec);
    if (rec.status === 'transfer') return rec.transferKind === 'in' || rec.transferKind === 'share';
    return false;
  });
}

function showsWithSeats() {
  const map = new Map();
  for (const rec of state.records) {
    if (!ownSeatTextOf(rec)) continue;
    /* 47차 — 관람 예정 좌석도 작품 목록에 올린다(양도 `give` 는 내 자리가 아니다) */
    const mine = rec.status === 'booked' || rec.status === 'planned'
      || (rec.status === 'transfer' && (rec.transferKind === 'in' || rec.transferKind === 'share'));
    if (!mine) continue;
    const key = showKeyOf(rec);
    if (!map.has(key)) map.set(key, { key, title: rec.showTitle || '제목 없음', venue: rec.venue || '', count: 0 });
    map.get(key).count += ownSeatCountOf(rec) || 1;
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count);
}

/* 48차 — 작품 선택을 드롭다운 대신 구 버전처럼 가로 탭/칩(#seatWorkTabs)으로 */
function renderSeatWorkTabs(shows) {
  if (!els.seatWorkTabs) return;
  if (!shows.length) {
    els.seatWorkTabs.innerHTML = '';
    els.seatWorkTabs.hidden = true;
    state.seatShow = null;
    return;
  }
  els.seatWorkTabs.hidden = false;
  if (!shows.some((s) => s.key === state.seatShow)) state.seatShow = shows[0].key;
  els.seatWorkTabs.innerHTML = shows
    .map((s) => {
      const on = s.key === state.seatShow;
      return `<button type="button" class="seat-work-tab${on ? ' is-on' : ''}" role="tab" aria-selected="${on ? 'true' : 'false'}" data-seatwork="${esc(s.key)}" title="${esc(s.title)}"><span class="swt-title">${esc(s.title)}</span><small>${s.count}석</small></button>`;
    })
    .join('');
}

/* 작품 키(showId 또는 제목 키)로 공연 객체를 찾는다 — 기록에만 있는 작품도 공용 DB로 이어 찾음 */
function seatShowOfKey(key) {
  if (!key) return null;
  const byId = showById(key);
  if (byId) return byId;
  const rec = state.records.find((r) => showKeyOf(r) === key) || null;
  return showFor(rec);
}

/* 48차 — 공식 좌석배치도(seatMapImages)를 예매처별 / 등급별로 나눈다.
   label·grades 에 `예매처`·`등급` 이 적혀 있는지로 구분하고(둘 다 적혔으면 양쪽에),
   어느 쪽도 아니면 공식 배치도(generic)로 둔다. */
function seatMapKindOf(m) {
  /* 50차 — 카탈로그에는 `kind`(`vendor`·`grade`·`vendor-grade`)가 이미 들어 있다.
     label 문자열만 보면 `공식 좌석배치도`·`좌석배치도(예매처)` 처럼 이름이 다른 작품
     (오픈 더 도어·인간실격·두 번째 아이·WBB 등)이 예매처별·등급별에서 빠졌다. */
  const txt = `${m.label || ''} ${m.grades || ''}`;
  const kind = String(m.kind || '').trim().toLowerCase();
  return {
    vendor: kind === 'vendor' || kind === 'vendor-grade' || txt.includes('예매처'),
    grade: kind === 'grade' || kind === 'vendor-grade' || txt.includes('등급'),
  };
}
function seatMapsByKind(show) {
  const maps = seatMapImagesOf(show);
  const vendor = [];
  const grade = [];
  const generic = [];
  for (const m of maps) {
    const k = seatMapKindOf(m);
    if (k.vendor) vendor.push(m);
    if (k.grade) grade.push(m);
    if (!k.vendor && !k.grade) generic.push(m);
  }
  return { maps, vendor, grade, generic };
}

/* 제목 줄의 [예매처별]·[등급별] 버튼 상태 — 해당 작품에 그 구분의 공식 배치도가 없으면 흐리게 */
function syncSeatMapKindButtons(show) {
  const k = seatMapsByKind(show);
  const set = (btn, list, label) => {
    if (!btn) return;
    const has = list.length > 0;
    btn.classList.toggle('is-dim', !has);
    /* 흐린 버튼도 눌러서 안내를 받을 수 있게 disabled·aria-disabled 로 막지 않는다 */
    btn.dataset.kindMissing = has ? 'false' : 'true';
    btn.title = has
      ? `${label} 공식 좌석배치도 보기`
      : (k.maps.length ? `${label} 구분 공식 배치도가 없어요` : '공용 극장 좌석배치도 보기');
  };
  set(els.btnSeatmapVendor, k.vendor, '예매처별');
  set(els.btnSeatmapGrade, k.grade, '등급별');
  if (els.btnSeatmapVendor) els.btnSeatmapVendor.hidden = !show;
  if (els.btnSeatmapGrade) els.btnSeatmapGrade.hidden = !show;
}

/* 48차 — [예매처별]·[등급별] 버튼: 해당 구분 공식 배치도 → 바로 열기(1장이면 크게 보기,
   여러 장이면 모달) / 없으면 안내 후 공식 배치도 → 공용 극장 좌석배치도 모달 */
function openSeatKindMap(kind) {
  if (!state.seatShow) return;
  const show = seatShowOfKey(state.seatShow);
  const label = kind === 'vendor' ? '예매처별' : '등급별';
  const k = seatMapsByKind(show);
  const list = k[kind];
  if (list.length === 1) {
    openLightbox(list[0].src, { label: `${(show && show.title) || ''} ${list[0].label || label}`.trim() });
    return;
  }
  if (list.length > 1) {
    openOfficialSeatMapModal(show, list);
    return;
  }
  if (k.maps.length) {
    toast(`이 작품은 ${label} 구분 공식 배치도가 없어요. 공식 좌석배치도를 열어 드릴게요.`, '💺');
    openOfficialSeatMapModal(show, k.maps);
    return;
  }
  /* 공식 배치도가 하나도 없으면 공용 극장 좌석배치도 모달 */
  const rec = state.records.find((r) => showKeyOf(r) === state.seatShow) || null;
  const venue = (show && show.venue) || (rec && rec.venue) || '';
  const layout = layoutForVenue(venue, show && show.venueId);
  if (layout) {
    openVenueMapModal(layout, null);
  } else {
    toast('이 작품은 아직 좌석배치도가 없어요.', '💺');
  }
}

function seatRoundsHTML(recs) {
  return recs.map((rec) => {
    const done = rec.date < todayISO();
    return `<button type="button" class="seat-round-row" data-id="${esc(rec.id)}">
        <span class="srr-state ${done ? 'done' : 'soon'}">${done ? '관람 완료' : '관람 예정'}</span>
        <span class="srr-main">
          <span class="srr-top"><b>${esc(fmtDateDot(rec.date))}</b> ${esc(rec.time || '')}
            ${rec.status === 'transfer' ? `<span class="badge ${STATUS.transfer.cls}">${esc(transferLabel(rec))}</span>` : ''}</span>
          <span class="srr-sub">${esc(ownSeatTextOf(rec))}${rec.price ? ` · ${fmtMoney(rec.price)}` : ''}</span>
        </span>
        <span class="srr-arrow" aria-hidden="true">›</span>
      </button>`;
  }).join('');
}

function seatSummaryListHTML(recs) {
  /* 공식 배치도가 없는 공연장: 구역/열/좌석별 내 좌석 목록 + 빈도 */
  const map = new Map();
  for (const rec of recs) {
    const key = ownSeatTextOf(rec);
    if (!key) continue;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(rec);
  }
  const rows = Array.from(map.entries()).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'ko'));
  return `<div class="seat-key-list">${rows.map(([key, list]) => {
    const done = list.filter((r) => r.date < todayISO()).length;
    return `<button type="button" class="seat-key-chip" data-seat-key="${esc(key)}">
        <span class="skc-name">${esc(key)}</span>
        <span class="skc-meta">${list.length}회${done ? ` · 완료 ${done}` : ''} · ${moneyText(list.reduce((s, r) => s + (Number(r.price) || 0), 0))}</span>
      </button>`;
  }).join('')}</div>`;
}

/* ── 49차 — 좌석배치도 가로 스크롤을 가운데로 ───────────────────────
   처음 그릴 때는 중블(가로 정중앙 · B구역/정면 STAGE 기준)이 화면 가운데 오게 두고,
   좌석을 고르면 그 좌석이 가운데 오게 옮긴다.
   좌석표 DOM 은 그릴 때마다 통째로 새로 만들어져 `scrollLeft` 가 0 으로 돌아가므로,
   그릴 때마다(그리고 숨겨 두었던 패널이 보일 때마다) 다시 맞춘다. */
let seatPickedKey = '';
let seatPickedShowKey = '';

function seatScrollerOf(el) {
  return el && el.closest ? el.closest('.seatmap-scroll') : null;
}

/* 중블 기준점 — 원형·부채꼴은 호 전체, 직사각은 가장 넓은 열(정면 B구역)의 가운데 */
function seatMiddleAnchorOf(scroller) {
  if (!scroller) return null;
  const arc = scroller.querySelector('.seatmap-arc-wrap');
  if (arc) return arc;
  /* v3 · 19차 — 공식 격자 좌석도(grid)는 중블 가운데 기준점(.grid-anchor)으로 */
  const grid = scroller.querySelector('.seatmap-grid');
  if (grid) return grid.querySelector('.grid-anchor') || grid;
  const inner = scroller.querySelector('.seatmap-inner');
  if (!inner) return null;
  let best = null;
  $$('.seat-row', inner).forEach((row) => {
    if (!best || row.offsetWidth > best.offsetWidth) best = row;
  });
  return best || inner;
}

function scrollSeatToCenter(scroller, el, { smooth = false } = {}) {
  if (!scroller || !el) return;
  if (scroller.scrollWidth <= scroller.clientWidth + 1) return;
  const sc = scroller.getBoundingClientRect();
  const r = el.getBoundingClientRect();
 /* 회전한 원형 좌석도 중심은 같으므로 지금 보이는 위치를 기준으로 계산한다 */
  const target = scroller.scrollLeft + (r.left - sc.left) + r.width / 2 - sc.width / 2;
  const max = scroller.scrollWidth - scroller.clientWidth;
  const left = Math.max(0, Math.min(max, Math.round(target)));
  try {
    if (smooth && scroller.scrollTo) scroller.scrollTo({ left, behavior: 'smooth' });
    else scroller.scrollLeft = left;
  } catch (_) { scroller.scrollLeft = left; }
}

function centerSeatScrollViews(root, { smooth = false } = {}) {
  if (!root) return;
  const run = () => {
    $$('.seatmap-scroll', root).forEach((scroller) => {
      if (scroller.scrollWidth <= scroller.clientWidth + 1) return;
      const picked = seatPickedKey
        ? $$('[data-seat]', scroller).find((b) => b.dataset.seat === seatPickedKey && b.classList.contains('is-selected'))
        : null;
      if (picked) { scrollSeatToCenter(scroller, picked, { smooth }); return; }
      const anchor = seatMiddleAnchorOf(scroller);
      if (anchor) scrollSeatToCenter(scroller, anchor, { smooth });
    });
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
  else run();
}

function renderSeatMap(recs) {
  /* 49차 — 작품을 바꾸면 골라 둔 좌석도 초기화한다(그 화면은 중블 가운데부터) */
  const showKeyNow = state.seatShow || '';
  if (showKeyNow !== seatPickedShowKey) {
    seatPickedShowKey = showKeyNow;
    seatPickedKey = '';
  }
  const show = state.seatShow ? seatShowOfKey(state.seatShow) : (recs[0] ? showFor(recs[0]) : null);
  const title = show ? show.title : (recs[0] && recs[0].showTitle) || '';
  const venue = (show && show.venue) || (recs[0] && recs[0].venue) || '';
  const layout = layoutForVenue(venue, show && show.venueId);
  const marks = new Map();
  const unplaced = [];

  /* 48차 — 구 버전처럼 제목 줄(💺 {극장명} 좌석표) + 예매처별·등급별 버튼 */
  if (els.seatMapTitle) els.seatMapTitle.textContent = `💺 ${venue || title || '좌석표'} 좌석표`;
  syncSeatMapKindButtons(show);

  const seatTotal = recs.reduce((s, r) => s + (ownSeatCountOf(r) || 1), 0);
  if (!layout) {
    const keys = new Set(recs.map((r) => ownSeatTextOf(r)).filter(Boolean));
    els.seatMeta.textContent = `총 ${recs.length}매 (${keys.size}개 좌석)`;
    els.seatMeta.title = venue ? `${venue} · 좌석배치도 없음` : '좌석배치도 없음';
    els.seatStageBar.hidden = true;
    els.seatMap.className = 'seatmap-body generic';
    els.seatMap.innerHTML = `${seatSummaryListHTML(recs)}
      <p class="seatmap-hint">이 공연장의 공식 좌석배치도가 아직 없어 구역·열·좌석별 목록으로 보여 드려요. 좌석을 누르면 회차가 열려요.</p>`;
    els.seatDetail.innerHTML = '<p class="seatmap-hint">색이 있는 좌석을 누르면 그 회차 관극 카드가 열려요.</p>';
    els.seatMap.onclick = (ev) => {
      const chip = ev.target.closest('[data-seat-key]');
      if (!chip) return;
      const list = recs.filter((r) => ownSeatTextOf(r) === chip.dataset.seatKey);
      $$('.seat-key-chip.is-selected', els.seatMap).forEach((b) => b.classList.remove('is-selected'));
      chip.classList.add('is-selected');
      if (list.length === 1) { openDetail(list[0].id); return; }
      els.seatDetail.innerHTML = `<div class="seat-detail-head">
          <strong>${esc(chip.dataset.seatKey)}</strong>
          <span class="muted-small">${list.length}회 · ${moneyText(list.reduce((s, r) => s + (Number(r.price) || 0), 0))}</span>
        </div>${seatRoundsHTML(list)}`;
    };
    return;
  }

  for (const rec of recs) {
    const keys = seatKeysFor(layout, ownSeatTextOf(rec));
    if (!keys.length) { unplaced.push(rec); continue; }
    const soon = !(rec.date < todayISO());
    const seenKeys = new Set();
    for (const key of keys) {
      /* v3 · 47차 — 한 회차에서 같은 좌석 키가 두 번 나와도 한 번만 센다 */
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      const prev = marks.get(key);
      const before = prev ? prev.recs : [];
      const dup = before.some((r) => (r.id && rec.id) ? r.id === rec.id : r === rec);
      marks.set(key, {
        kind: prev && prev.kind === 'done' ? 'done' : (soon ? 'soon' : 'done'),
        recs: dup ? before : before.concat(rec),
        hasSoon: !!(prev && prev.hasSoon) || soon,
      });
    }
  }

  els.seatMeta.textContent = `총 ${recs.length}매 (${marks.size || seatTotal}개 좌석)`;
  els.seatMeta.title = layout.source === 'venue-catalog'
    ? `${layout.name} · 공용 극장 좌석배치도(catalog/venues.json)`
    : (layout.name || '');
  /* 48차 — 직사각형 배치도 위에만 구 버전 STAGE 바를 둔다(원형·3면·부채꼴·공식 격자 배치도는 자체 STAGE 있음) */
  els.seatStageBar.hidden = !!layout.curve || !!layout.grid;
  els.seatMap.className = 'seatmap-body';
  els.seatMap.innerHTML = seatMapHTML(layout, marks)
    + (unplaced.length
      ? `<p class="seatmap-hint">배치도에서 자리를 찾지 못한 좌석 ${unplaced.length}건: ${unplaced.map((r) => esc(ownSeatTextOf(r))).join(', ')}</p>`
      : '');
  renderSeatLegend(layout, marks);
  /* 49차 — 다시 그린 뒤에도 고른 좌석은 그 좌석 기준으로, 처음 화면은 중블 가운데로 */
  if (seatPickedKey) {
    const again = $$('[data-seat]', els.seatMap).find((b) => b.dataset.seat === seatPickedKey);
    if (again) again.classList.add('is-selected');
    else seatPickedKey = '';
  }
  centerSeatScrollViews(els.seatMap);
}

/* v3 · 47차 — 좌석 하나에 몇 회 앉았는지(1~4단계 색)와 관람 예정이 섞였는지.
   marks 의 한 항목은 { kind, recs, hasSoon } 이다. hasSoon 이 없는 옛 형태도
   recs 의 날짜(또는 kind)로 같은 뜻을 읽는다.
   v3 · 48차 — 좌석 우상단 숫자 배지(`seat-cnt`)는 해나님 지시로 뺐다(4단계 색 +
   예정 금색 테두리 + `data-cnt`·aria·title 의 횟수만 남긴다). */
function seatVisitInfo(mark, label) {
  if (!mark) return null;
  const recs = Array.isArray(mark.recs) ? mark.recs : [];
  const count = recs.length || 1;
  const soon = mark.hasSoon != null
    ? !!mark.hasSoon
    : (recs.length ? recs.some((r) => String((r && r.date) || '') >= todayISO()) : mark.kind === 'soon');
  const cls = `v${Math.min(4, count)}${soon ? ' has-soon' : ''}`;
  const aria = `${label} · ${count}회${soon ? ' · 예정 포함' : ''}`;
  return { count, soon, cls, aria };
}

/* 45차 — 배치도 HTML 만들기 (좌석표 탭·극장 배치도 모달이 함께 쓴다)
   v3 · 12차 — `heat: true` 면 시야 탭 5색 히트맵 모드: marks 가 없는 좌석은 연회색,
   후기가 있는 좌석(mark.kind = h5…h1)은 그 색으로 칠한 클릭 버튼이 된다. */
function seatMapHTML(layout, marks, { arcWidth = 520, heat = false } = {}) {
  /* v3 · 19차 — 공식 격자(직교·사선) 배치도: 충무아트센터 중극장 블랙 · 대학로 TOM 2관.
     좌석 크기(16~18px)와 최소 간격(2px 이상)이 확보되는 픽셀 배율을 엔진이 정하고,
     캔버스 폭 상한(860px)을 두지 않는다 — 화면과 정산표 PNG 가 같은 좌표를 쓴다. */
  const grid = layout.grid ? gridSeats(layout) : null;
  if (grid && grid.seats.length) {
    const st = grid.stage;
    const stageHTML = st
      ? (st.shape === 'poly'
        ? `<svg class="grid-stage poly" style="left:${st.left}px;top:${st.top}px;width:${st.width}px;height:${st.height}px" viewBox="${st.left} ${st.top} ${st.width} ${st.height}" aria-hidden="true"><polygon points="${st.points.map((p) => `${p[0]},${p[1]}`).join(' ')}"/><text x="${st.cx.toFixed(1)}" y="${st.cy.toFixed(1)}">STAGE</text></svg>`
        : `<div class="grid-stage" style="left:${st.left}px;top:${st.top}px;width:${st.width}px;height:${st.height}px" aria-hidden="true">STAGE</div>`)
      : '';
    const zoneHTML = grid.zoneLabels.map((z) => `<span class="grid-zone" style="left:${z.x}px;top:${z.y}px">${esc(z.text)}</span>`).join('');
    const rowLabelHTML = grid.rowLabels.map((l) => `<span class="grid-rowlabel" style="left:${l.x}px;top:${l.y}px">${esc(l.text)}</span>`).join('');
    const wheelHTML = grid.wheelchairs.map((wv) => `<span class="grid-wheel" style="left:${wv.x}px;top:${wv.y}px" aria-hidden="true">♿</span>`).join('');
    const seatsHTML = grid.seats.map((seat) => {
      const mark = marks.get(seat.key);
      const label = seatLabel(layout, seat.key);
      const style = `left:${seat.px}px;top:${seat.py}px;width:${seat.pw}px;height:${seat.ph}px`;
      const font = Math.min(10, Math.max(7, Math.min(seat.pw, seat.ph) * 0.62)).toFixed(1);
      const inner = `<i class="sg-bg"${seat.rot ? ` style="transform:rotate(${seat.rot}deg)"` : ''}></i><b class="sg-n" style="font-size:${font}px">${seat.num}</b>`;
      if (heat) {
        if (!mark) return `<span class="seat-g heat none" style="${style}" aria-hidden="true">${inner}</span>`;
        const aria = `${label} · 평균 ★${Number(mark.avg || 0).toFixed(1)} · 후기 ${Number(mark.count || 0)}건`;
        return `<button type="button" class="seat-g heat ${mark.kind}${mark.selected ? ' is-selected' : ''}" data-seat="${esc(seat.key)}" data-sight-seat-key="${esc(mark.seatKey || '')}" data-sight-seat-label="${esc(mark.seatLabel || label)}" aria-label="${esc(aria)}" title="${esc(aria)}" style="${style}">${inner}</button>`;
      }
      if (!mark) return `<span class="seat-g" style="${style}" aria-hidden="true">${inner}</span>`;
      const info = seatVisitInfo(mark, label);
      return `<button type="button" class="seat-g ${info.cls}" data-seat="${esc(seat.key)}" data-cnt="${info.count}" aria-label="${esc(info.aria)}" title="${esc(info.aria)}" style="${style}">${inner}</button>`;
    }).join('');
    /* v3 · 33차 — 구역 이름이 한 글자(A·B·C)일 때만 뒤에 '구역'을 붙인다(1F A·테이블석·2층처럼 이미 이름인 구역은 그대로) */
    const zoneTexts = grid.zoneLabels.map((z) => z.text.replace(/구역$/, ''));
    const zoneKey = zoneTexts.join(' · ');
    const zoneUnit = zoneKey && zoneTexts.every((t) => /^[A-Za-z]$/.test(t));
    return `
      <div class="seatmap-floor">
        <div class="seat-floor-label"><span class="seat-floor-pill">${esc((layout.floors[0] || {}).label || '객석')}</span>${zoneKey ? `<span class="arc-zone-key">${esc(zoneKey)}${zoneUnit ? '구역' : ''}</span>` : ''}</div>
        <div class="seatmap-scroll"><div class="seatmap-grid" style="width:${grid.width}px;height:${grid.height}px">
          <span class="grid-anchor" style="left:${grid.anchor.x}px;top:${grid.anchor.y}px" aria-hidden="true"></span>
          ${stageHTML}${zoneHTML}${rowLabelHTML}${wheelHTML}${seatsHTML}
        </div></div>
      </div>`;
  }

  /* 44차 — 원형·3면·부채꼴 극장은 각도·반지름 좌표로 그린다(화면·PNG 같은 엔진) */
  const curved = layout.curve ? curvedSeats(layout) : null;
  if (curved && curved.seats.length) {
    /* 47차 — 좌석 번호가 늘 읽히도록, 가장 큰 좌석 칸이 15px 이상 되게 폭을 늘린다. */
    const maxSize = curved.seats.reduce((s, seat) => Math.max(s, seat.size || 0), 0) || 0.02;
    const px = Math.min(860, Math.max(arcWidth, Math.ceil(15 / maxSize)));
    const seatPx = maxSize * px;
    const numFont = Math.min(11, Math.max(8, seatPx * 0.6)).toFixed(1);
    const seatsHTML = curved.seats.map((seat) => {
      const mark = marks.get(seat.key);
      const label = seatLabel(layout, seat.key);
      const inner = `<span style="transform:rotate(${-seat.rot}deg);font-size:${numFont}px">${seat.num}</span>`;
      const pos = `left:${(seat.x * 100).toFixed(2)}%;top:${(seat.y * 100).toFixed(2)}%;width:${(seat.size * 100).toFixed(2)}%;transform:translate(-50%,-50%) rotate(${seat.rot.toFixed(1)}deg)`;
      const posRot = `${pos};--seat-rot:${seat.rot.toFixed(1)}deg`;
      if (heat) {
        if (!mark) return `<span class="seat-arc heat none" style="${pos}" aria-hidden="true">${inner}</span>`;
        const aria = `${label} · 평균 ★${Number(mark.avg || 0).toFixed(1)} · 후기 ${Number(mark.count || 0)}건`;
        return `<button type="button" class="seat-arc heat ${mark.kind}${mark.selected ? ' is-selected' : ''}" data-seat="${esc(seat.key)}" data-sight-seat-key="${esc(mark.seatKey || '')}" data-sight-seat-label="${esc(mark.seatLabel || label)}" aria-label="${esc(aria)}" title="${esc(aria)}" style="${pos}">${inner}</button>`;
      }
      if (!mark) {
        return `<span class="seat-arc" style="${pos}" aria-hidden="true">${inner}</span>`;
      }
      const info = seatVisitInfo(mark, label);
      return `<button type="button" class="seat-arc ${info.cls}" data-seat="${esc(seat.key)}" data-cnt="${info.count}" aria-label="${esc(info.aria)}" title="${esc(info.aria)}" style="${posRot}">${inner}</button>`;
    }).join('');
    return `
      <div class="seatmap-floor">
        <div class="seat-floor-label"><span class="seat-floor-pill">${esc((layout.floors[0] || {}).label || '객석')}</span><span class="arc-zone-key">${esc(Object.keys((layout.curve || {}).zones || {}).join(' · '))}구역</span></div>
        <div class="seatmap-scroll"><div class="seatmap-arc-wrap" style="width:${px}px">
          <div class="arc-stage">STAGE</div>
          <div class="seatmap-arc" style="padding-bottom:${(curved.aspect * 100).toFixed(1)}%">${seatsHTML}${
            (curved.zoneLabels || []).map((z) => `<span class="arc-zone" style="left:${(z.x * 100).toFixed(2)}%;top:${(z.y * 100).toFixed(2)}%;transform:translate(-50%,-50%) rotate(${(z.deg - 90).toFixed(1)}deg)"><span style="transform:rotate(${(-(z.deg - 90)).toFixed(1)}deg)">${esc(z.zone)}</span></span>`).join('')
          }</div>
        </div></div>
      </div>`;
  }

  const floorsHTML = layout.floors.map((floor) => `
    <div class="seatmap-floor">
      <div class="seat-floor-label"><span class="seat-floor-pill">${esc(floor.label)}</span></div>
      <div class="seatmap-scroll"><div class="seatmap-inner">
        ${floor.rows.map((row) => {
    if (row.gapRow) return '<div class="seat-aisle-y" aria-hidden="true"></div>';
    const cells = row.cells.map((cell) => {
      if (cell.gap != null) {
        return `<span class="seat-blank${cell.aisle ? ' aisle' : ''}" style="width:${cell.gap}em" aria-hidden="true"></span>`;
      }
      const key = layout.key(floor.label, row.label, cell);
      const mark = marks.get(key);
      const label = seatLabel(layout, key);
      if (heat) {
        if (!mark) return `<span class="seat-box heat none" aria-hidden="true">${cell.num}</span>`;
        const aria = `${label} · 평균 ★${Number(mark.avg || 0).toFixed(1)} · 후기 ${Number(mark.count || 0)}건`;
        return `<button type="button" class="seat-box heat ${mark.kind}${mark.selected ? ' is-selected' : ''}" data-seat="${esc(key)}" data-sight-seat-key="${esc(mark.seatKey || '')}" data-sight-seat-label="${esc(mark.seatLabel || label)}" aria-label="${esc(aria)}" title="${esc(aria)}">${cell.num}</button>`;
      }
      if (!mark) {
        return `<span class="seat-box" aria-hidden="true">${cell.num}</span>`;
      }
      const info = seatVisitInfo(mark, label);
      return `<button type="button" class="seat-box ${info.cls}" data-seat="${esc(key)}" data-cnt="${info.count}" aria-label="${esc(info.aria)}" title="${esc(info.aria)}">${cell.num}</button>`;
    }).join('');
    return `<div class="seat-row"><span class="seat-row-label">${esc(rowText(row.label))}</span>${cells}<span class="seat-row-label">${esc(rowText(row.label))}</span></div>`;
  }).join('')}
      </div></div>
    </div>`).join('');
  return floorsHTML;
}

/* ── 45차 — 극장 좌석배치도 크게 보기 ─────────────────────────────
   47차 — 예매처·등급별 **공식** 좌석배치도가 수집된 작품은 그것부터 보여 준다.
   우리가 그린 공용 극장 도면은 공식 배치도가 하나도 없을 때만 쓴다.
   56차 — ✏️ 작품 정보에서 **사용자가 직접 등록한 좌석배치도**(show.userSeatMaps)도
   공용 DB 배치도와 똑같이 합쳐서 돌려준다. 그래서 공연정보의 💺 칩과
   좌석표·지출 탭의 [예매처별]·[등급별] 버튼이 두 종류를 함께 연다. */
const SEATMAP_KIND_LABEL = { vendor: '예매처별', grade: '등급별', 'vendor-grade': '예매처·등급별' };
function seatMapKindLabel(kind) {
  return SEATMAP_KIND_LABEL[String(kind || '').toLowerCase()] || '좌석배치도';
}

/* 사용자가 올린 배치도는 Blob 그대로 IndexedDB 에 저장한다. 화면에 그릴 때만
   object URL 로 바꾸고, 같은 Blob 이면 URL 을 재사용한다(매번 만들고 해제하면
   그리는 순간 이미지 요청이 끊겨 콘솔에 오류가 남는다 — 포스터와 같은 방식). */
const userSeatMapUrls = new Map(); // map.id -> { blob, url }
function seatMapUrlFor(map) {
  if (!map) return '';
  if (map.src) return map.src;
  const blob = map.blob || null;
  if (!blob || typeof URL === 'undefined') return '';
  const key = String(map.id || '');
  const hit = key ? userSeatMapUrls.get(key) : null;
  if (hit && hit.blob === blob) return hit.url;
  if (hit) { try { URL.revokeObjectURL(hit.url); } catch (_) { /* noop */ } }
  const url = URL.createObjectURL(blob);
  if (key) userSeatMapUrls.set(key, { blob, url });
  return url;
}
function dropSeatMapUrl(map) {
  const key = String((map && map.id) || '');
  const hit = key ? userSeatMapUrls.get(key) : null;
  if (hit) {
    try { URL.revokeObjectURL(hit.url); } catch (_) { /* noop */ }
    userSeatMapUrls.delete(key);
  }
}

/** 공용 DB(카탈로그)에서 온 공식 좌석배치도 */
function officialSeatMapsOf(show) {
  const off = (show && Array.isArray(show.seatMapImages) ? show.seatMapImages : [])
    .filter((m) => m && m.src);
  return off.map((m) => ({ ...m, source: m.source || 'catalog' }));
}

/** ✏️ 작품 정보에서 사용자가 직접 등록한 좌석배치도 */
function rawUserSeatMapsOf(show) {
  if (!show) return [];
  const direct = Array.isArray(show.userSeatMaps) ? show.userSeatMaps : [];
  /* 예전 형식(`seatMapImages` 안에 source: 'user')도 함께 읽는다 */
  const legacy = Array.isArray(show.seatMapImages)
    ? show.seatMapImages.filter((m) => m && (m.source === 'user' || (m.blob && !m.src)))
    : [];
  const out = [];
  for (const m of [...direct, ...legacy]) {
    if (!m || (!m.blob && !m.src)) continue;
    if (m.id && out.some((x) => x.id === m.id)) continue;
    out.push(m);
  }
  return out;
}

/** 사용자가 등록한 좌석배치도 — 화면에 그릴 수 있게 src(object URL)를 붙여 준다 */
function userSeatMapsOf(show) {
  return rawUserSeatMapsOf(show).map((m, i) => {
    const kind = String(m.kind || '').toLowerCase();
    return {
      ...m,
      id: m.id || `usm-${i + 1}`,
      kind: kind || 'grade',
      label: String(m.label || '').trim() || seatMapKindLabel(kind),
      source: 'user',
      sourceLabel: m.sourceLabel || '내가 등록',
      src: seatMapUrlFor(m),
    };
  }).filter((m) => m.src);
}

/* 공식 + 사용자 등록 배치도를 한 목록으로 — 공식이 먼저, 내가 올린 것이 뒤 */
function seatMapImagesOf(show) {
  return officialSeatMapsOf(show).concat(userSeatMapsOf(show));
}

function openVenueMapModal(layout, show = null) {
  const maps = seatMapImagesOf(show);
  if (maps.length) { openOfficialSeatMapModal(show, maps); return; }
  if (!layout) return;
  openModal({
    title: `💺 ${layout.name} 좌석배치도`,
    body: `<div class="venue-map-modal">
        <p class="vm-label">공용 극장 좌석배치도 · ${Number(layout.seatCount || 0).toLocaleString('ko-KR')}석${layout.note ? ` · ${esc(layout.note)}` : ''}</p>
        <div class="vm-map" id="vmMap">${seatMapHTML(layout, new Map(), { arcWidth: 560 })}</div>
      </div>`,
    foot: '<button type="button" class="btn ghost" data-vm-close>닫기</button>',
    onMount: ({ bodyEl, footEl }) => {
      /* 49차 — 모달을 열면 처음엔 중블(가운데)부터 보이게 */
      centerSeatScrollViews(bodyEl);
      footEl.querySelector('[data-vm-close]').addEventListener('click', () => closeModal());
    },
  });
}

/* 47차 — 공식 좌석배치도만 모아 보는 모달(예매처·등급 탭 + 누르면 크게 보기) */
function openOfficialSeatMapModal(show, maps) {
  const title = (show && show.title) || '공식';
  /* 56차 — 내가 등록한 배치도가 섞여 있으면 제목·안내도 그에 맞춘다 */
  const hasUser = maps.some((m) => m && m.source === 'user');
  const onlyUser = hasUser && !maps.some((m) => m && m.source !== 'user');
  /* 공식·내 등록이 섞였을 때만 탭에 '내가 등록'을 붙인다(전부 내 것일 때는 군더더기) */
  const subOf = (m) => [m.source === 'user' && !onlyUser ? '내가 등록' : '', m.vendor, m.grades]
    .filter(Boolean).map((v) => esc(v)).join(' · ');
  const capOf = (m) => [m.sourceLabel ? esc(m.sourceLabel) : '', m.note ? esc(m.note) : ''].filter(Boolean).join(' · ')
    + (m.sourceUrl ? ` · <a href="${esc(m.sourceUrl)}" target="_blank" rel="noopener noreferrer">공식 원문 ↗</a>` : '');
  const cur = maps[0];
  const tabs = maps.map((m, i) => `<button type="button" class="sm-tab${i === 0 ? ' is-on' : ''}" data-vm-tab="${i}" role="tab" aria-selected="${i === 0 ? 'true' : 'false'}">
        <b>${esc(m.label)}</b>${subOf(m) ? `<small>${subOf(m)}</small>` : ''}
      </button>`).join('');
  openModal({
    title: `💺 ${title} ${onlyUser ? '좌석배치도' : '공식 좌석배치도'}`,
    body: `<div class="venue-map-modal vm-official-only">
        <p class="vm-label">${onlyUser
          ? '내가 등록한 좌석배치도예요. 그림을 누르면 크게 볼 수 있어요.'
          : hasUser
            ? '공식 배치도와 내가 등록한 배치도예요. 그림을 누르면 크게 볼 수 있어요.'
            : '예매처·등급별 공식 배치도예요. 그림을 누르면 크게 볼 수 있어요.'}</p>
        ${maps.length > 1 ? `<div class="sm-tabs" role="tablist">${tabs}</div>` : ''}
        <figure class="sm-fig">
          <button type="button" class="sm-open" data-seatmap-open="${esc(cur.src)}" data-seatmap-label="${esc(`${title} ${cur.label}`)}" title="크게 보기">
            <img data-vm-img src="${esc(cur.src)}" alt="${esc(`${title} ${cur.label}`)}" loading="lazy" decoding="async">
            <span class="sm-zoom" aria-hidden="true">⤢ 크게 보기</span>
          </button>
          <figcaption class="sm-cap" data-vm-cap>${maps.length === 1 ? `<b>${esc(cur.label)}</b> ` : ''}${capOf(cur)}</figcaption>
        </figure>
      </div>`,
    foot: '<button type="button" class="btn ghost" data-vm-close>닫기</button>',
    onMount: ({ bodyEl, footEl }) => {
      footEl.querySelector('[data-vm-close]').addEventListener('click', () => closeModal());
      bodyEl.addEventListener('click', (ev) => {
        const tab = ev.target.closest('[data-vm-tab]');
        if (tab) {
          const m = maps[Number(tab.dataset.vmTab)];
          if (!m) return;
          const btn = bodyEl.querySelector('[data-seatmap-open]');
          const img = bodyEl.querySelector('[data-vm-img]');
          const cap = bodyEl.querySelector('[data-vm-cap]');
          if (btn) {
            btn.dataset.seatmapOpen = m.src;
            btn.dataset.seatmapLabel = `${title} ${m.label}`;
          }
          if (img) { img.src = m.src; img.alt = `${title} ${m.label}`; }
          if (cap) cap.innerHTML = `${maps.length === 1 ? `<b>${esc(m.label)}</b> ` : ''}${capOf(m)}`;
          bodyEl.querySelectorAll('[data-vm-tab]').forEach((b) => {
            const on = b === tab;
            b.classList.toggle('is-on', on);
            b.setAttribute('aria-selected', on ? 'true' : 'false');
          });
          return;
        }
        const open = ev.target.closest('[data-seatmap-open]');
        if (open) openLightbox(open.dataset.seatmapOpen, { label: open.dataset.seatmapLabel || '좌석배치도' });
      });
    },
  });
}

/* 좌석 범례 + 안내 (직사각·곡선 배치도 공통) */
function renderSeatLegend(layout, marks) {
  /* 48차 — 구 버전처럼 범례 아래에 안내 문구만 둔다(공식 배치도는 제목 줄 예매처별·등급별 버튼) */
  els.seatDetail.innerHTML = `<div class="seat-legend">
      <span class="lg"><i class="seat-dot v1"></i>1회</span>
      <span class="lg"><i class="seat-dot v2"></i>2회</span>
      <span class="lg"><i class="seat-dot v3"></i>3회</span>
      <span class="lg"><i class="seat-dot v4"></i>4회+</span>
      <span class="lg"><i class="seat-dot soon-ring"></i>예정 포함</span>
      <span class="lg"><i class="seat-dot empty"></i>빈 좌석</span>
    </div>
    <p class="seatmap-hint">색이 있는 좌석을 누르면 그 회차 관극 카드가 열려요.</p>`;

  /* 좌석 선택 → 회차 목록 */
  els.seatMap.onclick = (ev) => {
    const box = ev.target.closest('[data-seat]');
    if (!box) return;
    const key = box.dataset.seat;
    const mark = marks.get(key);
    if (!mark) return;
    /* 47차 — 직사각·원형 배치도 모두 선택 표시를 지운다 */
    $$('.seat-box.is-selected, .seat-arc.is-selected, .seat-g.is-selected', els.seatMap).forEach((b) => b.classList.remove('is-selected'));
    box.classList.add('is-selected');
    /* 49차 — 고른 좌석이 가로 가운데 오게 옮긴다(리렌더 뒤에도 이 기준을 유지) */
    seatPickedKey = key;
    scrollSeatToCenter(seatScrollerOf(box), box, { smooth: true });
    if (mark.recs.length === 1) {
      openDetail(mark.recs[0].id);
      return;
    }
    els.seatDetail.innerHTML = `<div class="seat-detail-head">
        <strong>${esc(seatLabel(layout, key))}</strong>
        <span class="muted-small">${mark.recs.length}회 · ${fmtMoney(mark.recs.reduce((s, r) => s + (Number(r.price) || 0), 0))}</span>
      </div>${seatRoundsHTML(mark.recs)}`;
    els.seatDetail.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
}

function renderSeatSection() {
  const shows = showsWithSeats();
  renderSeatWorkTabs(shows);
  if (!state.seatShow) {
    if (els.seatMapTitle) els.seatMapTitle.textContent = '💺 좌석표';
    if (els.seatStageBar) els.seatStageBar.hidden = true;
    if (els.seatPngBar) els.seatPngBar.hidden = true;
    if (els.actorCard) els.actorCard.hidden = true;
    if (els.actorCardTitle) els.actorCardTitle.textContent = '🎭 배우별 관람';
    syncSeatMapKindButtons(null);
    els.seatMap.className = 'seatmap-body generic';
    els.seatMap.innerHTML = '<div class="empty-inline">좌석이 적힌 실예매·양수 기록이 아직 없어요.<br>관극 카드에 좌석을 적으면 여기에 자리가 찍혀요.</div>';
    els.seatDetail.innerHTML = '';
    els.seatMeta.textContent = '';
    renderSeatCast([]);
    return;
  }
  if (els.seatPngBar) els.seatPngBar.hidden = false;
  if (els.actorCard) els.actorCard.hidden = false;
  const show = seatShowOfKey(state.seatShow);
  const recs = seatRecordsFor(state.seatShow);
  renderSeatMap(recs);
  renderSeatCast(paidRecordsFor(state.seatShow), show);
}

/* ── 배우별 관람 횟수 ───────────────────────────────────────────────
   그 작품의 실예매·양수(나눔 양수 포함) 기록에서 본 회차의 출연진을 모아 센다.
   기록에 출연진이 적혀 있으면 그것을, 없으면 같은 날짜·시간 회차의 캐스팅을,
   회차 정보가 아예 없는 작품만 작품 출연진으로 대신한다. */
function recordedCastFor(rec) {
  const own = Array.isArray(rec.cast)
    ? rec.cast.map((n) => String(typeof n === 'string' ? n : (n && n.name) || '').trim()).filter(Boolean)
    : [];
  if (own.length) return own;
  const show = showFor(rec);
  if (!show) return [];
  const perfs = Array.isArray(show.performances) ? show.performances : [];
  if (perfs.length) {
    const perf = perfs.find((p) => p.date === rec.date && normTime(p.time) === normTime(rec.time));
    if (perf && Array.isArray(perf.cast) && perf.cast.length) {
      return perf.cast.map((n) => String(n || '').trim()).filter(Boolean);
    }
    return [];
  }
  return showCastNames(show);
}

/* ── 128차 — 배역별 카운트 공통 헬퍼 ──────────────────────────────
   〈샤이닝〉(프로이트·융·쉐도우)처럼 한 배우가 회차마다 다른 배역을 맡는
   **모든 1인 다역 작품**은 배우 이름만으로 세면 배역이 섞인다(예: 양지원이
   프로이트로 본 1회 + 쉐도우로 본 1회가 양쪽 배역 칩 모두에 2회로 붙던 문제).
   회차 캐스팅 배열 cast[i] 가 작품 roles[i] 와 1:1 로 대응하면 (배역, 배우) 쌍으로 센다. */
function castRolesListOf(show) {
  return Array.isArray(show && show.roles)
    ? show.roles.map((r) => String(r == null ? '' : r).trim())
    : [];
}

function roleCastKey(role, name) {
  return `${role}\u0000${name}`;
}

/* 회차 캐스팅 배열이 roles 순서와 1:1 로 대응하는지(1인 다역 판정) */
function isRoleAlignedCast(roles, cast) {
  return Array.isArray(roles) && roles.length > 1 && Array.isArray(cast) && cast.length === roles.length;
}

function sameNameSet(a, b) {
  const sa = new Set(a);
  const sb = new Set(b);
  if (sa.size !== sb.size) return false;
  for (const n of sa) if (!sb.has(n)) return false;
  return true;
}

/* 128차 — 관람 기록 하나에서 본 회차의 출연진을 배역과 함께 읽는다.
   - 기록 캐스트와 공식 회차 캐스트가 집합이 같으면 공식 순서(배역 인덱스)를 쓴다
     (사용자가 쉼표·공백으로 순서를 섞어 적어도 배역이 어긋나지 않게).
   - 기록 캐스트가 roles 길이와 같으면 그 순서를 배역 인덱스로 본다.
   - rec.castByRole(배역명 → 배우) 이 있으면 그것을 우선한다.
   - 그 밖에 배역 인덱스로 맞출 수 없으면 기존처럼 이름으로만 센다(안전 폴백). */
function recordedRoleCastFor(rec, show = null) {
  const resolved = showFor(rec);
  const s = (show && (Array.isArray(show.performances) || Array.isArray(show.roles))) ? show : (resolved || show);
  const roles = castRolesListOf(s);
  const perfs = Array.isArray(s && s.performances) ? s.performances : [];
  const perf = perfs.length
    ? perfs.find((p) => p && p.date === rec.date && normTime(p.time) === normTime(rec.time))
    : null;
  const perfCast = perf && Array.isArray(perf.cast)
    ? perf.cast.map((n) => String(n || '').trim()).filter(Boolean)
    : [];
  const own = Array.isArray(rec.cast)
    ? rec.cast.map((n) => String(typeof n === 'string' ? n : (n && n.name) || '').trim()).filter(Boolean)
    : [];
  const aligned = (cast) => ({ aligned: true, roles, cast });
  const plain = (names) => ({ aligned: false, names: Array.from(new Set(names)) });

  if (roles.length > 1) {
    if (rec.castByRole && typeof rec.castByRole === 'object' && !Array.isArray(rec.castByRole)) {
      const byRole = roles.map((role) => {
        const v = rec.castByRole[role];
        const first = Array.isArray(v) ? v[0] : v;
        return String(first || '').trim();
      });
      if (byRole.some(Boolean)) return aligned(byRole);
    }
    if (own.length) {
      if (perfCast.length === roles.length && sameNameSet(own, perfCast)) return aligned(perfCast);
      if (own.length === roles.length) return aligned(own);
      return plain(own);
    }
    if (perfCast.length) {
      if (perfCast.length === roles.length) return aligned(perfCast);
      return plain(perfCast);
    }
    if (!perfs.length) return plain(showCastNames(s));
    return plain([]);
  }
  /* roles 가 없거나 하나뿐인 1인 1역 작품 — 예전처럼 이름으로만 센다 */
  if (own.length) return plain(own);
  if (perfCast.length) return plain(perfCast);
  if (!perfs.length) return plain(showCastNames(s));
  return plain([]);
}

/* 관람 기록에 나온 배우별 횟수 — 128차 배역별(role, actor) 기준.
   roleCounts: 배역 인덱스로 맞춰진 기록의 (배역\0배우) 횟수
   fallbackCounts: 배역을 맞출 수 없는 기록의 이름 횟수(기존과 같은 안전 폴백)
   totalCounts: 이름 기준 총 횟수(배역 그룹에 없는 배우용) */
function castCountsOf(recs, show = null) {
  const roleCounts = new Map();
  const fallbackCounts = new Map();
  const totalCounts = new Map();
  const bump = (map, key) => map.set(key, (map.get(key) || 0) + 1);
  for (const rec of recs) {
    const info = recordedRoleCastFor(rec, show);
    if (info.aligned) {
      const seen = new Set();
      info.roles.forEach((role, i) => {
        const name = String(info.cast[i] || '').trim();
        if (!name) return;
        const key = roleCastKey(role, name);
        if (seen.has(key)) return;
        seen.add(key);
        bump(roleCounts, key);
        bump(totalCounts, name);
      });
    } else {
      for (const name of info.names) {
        bump(fallbackCounts, name);
        bump(totalCounts, name);
      }
    }
  }
  return { roles: castRolesListOf(show), roleCounts, fallbackCounts, totalCounts };
}

/* 행(배역+배우) 하나의 내 관람 횟수 */
function castRowCountOf(counts, role, name) {
  if (!counts) return 0;
  const r = String(role || '');
  if (Array.isArray(counts.roles) && counts.roles.includes(r)) {
    return (counts.roleCounts.get(roleCastKey(r, name)) || 0) + (counts.fallbackCounts.get(name) || 0);
  }
  return counts.totalCounts.get(name) || 0;
}

/* 128차 — 작품 전체 회차의 배역별 출연 횟수(공연정보 배우칩 숫자·정산표 분모).
   공식 performances 의 cast[i] 와 roles[i] 가 1:1 이면 배역별로, 아니면 이름으로 센다. */
function castRoundCountsFor(show) {
  const roles = castRolesListOf(show);
  const perfs = Array.isArray(show && show.performances) ? show.performances : [];
  const roleCounts = new Map();
  const fallbackCounts = new Map();
  const totalCounts = new Map();
  const bump = (map, key) => map.set(key, (map.get(key) || 0) + 1);
  for (const p of perfs) {
    const cast = Array.isArray(p && p.cast) ? p.cast.map((n) => String(n || '').trim()).filter(Boolean) : [];
    if (isRoleAlignedCast(roles, cast)) {
      const seen = new Set();
      cast.forEach((name, i) => {
        const key = roleCastKey(roles[i], name);
        if (seen.has(key)) return;
        seen.add(key);
        bump(roleCounts, key);
        bump(totalCounts, name);
      });
    } else {
      for (const name of new Set(cast)) {
        bump(fallbackCounts, name);
        bump(totalCounts, name);
      }
    }
  }
  return { roles, roleCounts, fallbackCounts, totalCounts };
}

function castRoundCountOf(counts, role, name) {
  if (!counts) return 0;
  const r = String(role || '');
  if (Array.isArray(counts.roles) && counts.roles.includes(r)) {
    return (counts.roleCounts.get(roleCastKey(r, name)) || 0) + (counts.fallbackCounts.get(name) || 0);
  }
  return counts.totalCounts.get(name) || 0;
}

/* 한 작품의 **전 캐스트** + 내 관람 횟수.
   관람한 배우만 세면 "이 작품에 누가 나오는데 나는 누구를 봤나"를 알 수 없어서,
   작품의 전 캐스트를 배역 순서 → 나이순으로 놓고 관람한 배우만 횟수를 채운다.
   아직 못 본 배우는 0회로 남기고, 카탈로그에 없는데 기록에만 있는 배우는 뒤에 붙인다.
   117차 — 1인 2역(샤이닝 쉐도우처럼 같은 배우가 여러 배역을 맡는 경우)은
   배역마다 그 배우를 놓는다(공연정보 배우칩의 배역별 목록과 같게).
   같은 배역 안에서만 중복을 막고, 전 캐스트 인원수는 이름 기준으로 중복 없이 센다.
   128차 — 횟수는 배역별로 센다(프로이트로 본 횟수와 쉐도우로 본 횟수를 섞지 않는다). */
function castTableFor(recs, show = null) {
  const counts = castCountsOf(recs, show);
  const genders = show ? castGendersOf(show) : {};
  const rows = [];
  const placed = new Set();
  for (const group of (show ? showCastGroups(show) : [])) {
    const mixed = !!group.mixed;
    const seenInGroup = new Set();
    const role = group.role || '';
    for (const name of group.actors) {
      if (seenInGroup.has(name)) continue;
      seenInGroup.add(name);
      placed.add(name);
      rows.push({ name, role, count: castRowCountOf(counts, role, name),
        gender: genders[name] || '', roleMixed: mixed });
    }
  }
  const rest = [];
  for (const [name, count] of counts.totalCounts) {
    if (!placed.has(name)) rest.push({ name, role: '', count, gender: genders[name] || '', roleMixed: false });
  }
  rest.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'));
  rows.push(...rest);
  const uniqueNames = new Set(rows.map((r) => r.name));
  const seenNames = new Set(rows.filter((r) => r.count > 0).map((r) => r.name));
  return {
    rows,
    seen: seenNames.size,
    total: uniqueNames.size,
  };
}

function renderSeatCast(recs, show = null) {
  if (!els.seatCast) return;
  if (els.actorCardTitle) els.actorCardTitle.textContent = `🎭 ${(show && show.title) || '작품'} 배우별 관람`;
  const table = castTableFor(recs, show);
  if (!table.rows.length) {
    els.seatCast.innerHTML = '<div class="empty-inline">아직 배우 명단이 없어요.<br><b>공연정보</b>에서 회차 출연진을 채우면 전 캐스트와 내 관람 횟수를 함께 세어 드려요.</div>';
    if (els.castMeta) els.castMeta.textContent = '';
    if (els.castHint) els.castHint.textContent = '';
    return;
  }
  /* 41차 — 배역별로 묶어 배역명 머리표를 달고(배역 순서대로), 각 배우에게는
     작품 안 배우 프로필 사진(`.sp-face`)을 동그랗게 붙인다. 같은 배역에 남·여가
     섞여 있으면 그 안에서 남 → 여 순으로 나누고 `남`·`여` 표시를 넣는다.
     112차 — 공연정보의 배우칩 규칙(104·105차)과 같게: 아바타 34px, castRowSizes 로
     줄을 나눠 1~3명 1줄 · 4명 2+2 · 5명 3+2 · 6명 3+3 · 7명 3+2+2 균형 정렬한다. */
  const blocks = [];
  for (const row of table.rows) {
    const last = blocks[blocks.length - 1];
    if (!last || last.role !== row.role) blocks.push({ role: row.role, rows: [row] });
    else last.rows.push(row);
  }
  const faceOf = (name) => actorPhotoOf(show, name);
  const chipOf = (row) => {
    const face = faceOf(row.name);
    return `<span class="chip-toggle sp-cast seat-cast-chip${row.count ? '' : ' is-zero'}${face ? ' has-face' : ''}" title="${esc(row.role || '출연진')} · ${row.count}회 관람">${
      face ? `<img class="sp-face" src="${esc(face)}" alt="" width="34" height="34" loading="lazy" decoding="async">` : ''
    }<span class="sp-cast-name">${esc(row.name)}</span><b class="ccc-n">${row.count}회</b></span>`;
  };
  els.seatCast.innerHTML = `<div class="cast-role-blocks">${blocks.map((block) => {
    const seen = block.rows.filter((r) => r.count > 0).length;
    /* 42차 보정 — 성별로 모아 놓기만 하고 `남`·`여` 글자는 쓰지 않는다 */
    const rowByName = new Map(block.rows.map((r) => [r.name, r]));
    const lines = castRowsFor(block.rows.map((r) => r.name)).map((names) =>
      `<span class="sp-cast-line cols-${names.length}${castLineIsTight(names) ? ' is-tight' : ''}">${names.map((n) => chipOf(rowByName.get(n))).join('')}</span>`
    ).join('');
    const showHead = blocks.length > 1 || block.role;
    return `<div class="cast-role-block">${showHead ? `<div class="cast-role-head"><span class="cast-role-name">${esc(block.role || '그 외')}</span><span class="cast-role-n">${block.rows.length}명 · ${seen}명 관람</span></div>` : ''}<div class="seat-cast-lines">${lines}</div></div>`;
  }).join('')}</div>`;
  if (els.castMeta) els.castMeta.textContent = `전 캐스트 ${table.total}명 중 ${table.seen}명 관람`;
  if (els.castHint) els.castHint.textContent = '작품의 전 캐스트를 배역 순서대로 놓았어요. 내가 본 배우는 강조색, 아직 못 본 배우는 회색 0회예요.';
}

/* ── ③ 정산 이미지(PNG) ──────────────────────────────────────────── */
/* ── ③ 좌석 정산표(PNG) ────────────────────────────────────────────
   지출 금액·지출 목록이 아니라 `어느 자리에 앉았는지`를 한 장으로 만든다.
   기간·작품 필터를 그대로 따르고, 예매번호·예매자·연락처는 넣지 않는다. */
function seatSettleRecords() {
  /* 103차 — 실예매 안의 양도·나눔 좌석은 빼고 내가 앉는 좌석이 있는 기록만 */
  const usable = (rec) => (rec.status === 'booked'
    || (rec.status === 'transfer' && (rec.transferKind === 'in' || rec.transferKind === 'share')))
    && !!ownSeatTextOf(rec);
  /* 43차 — 좌석표 정산 탭에서 고른 작품(state.seatShow) 하나만 대상으로 한다.
     (기간·작품 필터는 [지출 정산] 탭의 값이라 여기서는 쓰지 않는다) */
  const key = String(state.seatShow || '');
  if (key) return state.records.filter((rec) => showKeyOf(rec) === key && usable(rec));
  return recordsInExpenseFilter().filter(usable);
}

function seatSettleModel() {
  const recs = seatSettleRecords().slice()
    .sort((a, b) => `${a.date}${a.time || ''}`.localeCompare(`${b.date}${b.time || ''}`));

  /* 작품별로 묶는다 (기록에 나온 순서) — 여러 작품이 섞여도 공연마다
     공식 좌석배치도를 따로 그리기 위해서다. */
  const order = [];
  const byShow = new Map();
  for (const rec of recs) {
    const key = showKeyOf(rec);
    if (!byShow.has(key)) { byShow.set(key, []); order.push(key); }
    byShow.get(key).push(rec);
  }

  let title = '전체 작품';
  if (state.seatShow) title = showTitleOf(state.seatShow);
  else if (state.expShow !== 'all') title = showTitleOf(state.expShow);
  else if (order.length === 1 && recs[0]) title = recs[0].showTitle || '전체 작품';

  const today = todayISO();
  const sections = [];
  const venues = [];
  let seatCount = 0;

  for (const key of order) {
    const list = byShow.get(key);
    const show = showById(key);
    const venue = (show && show.venue) || (list.find((r) => r.venue) || {}).venue || '';
    if (venue && !venues.includes(venue)) venues.push(venue);

    /* 좌석 텍스트 — 배치도가 없는 공연은 이 목록을 그대로 보여 준다 */
    const seatTexts = [];
    for (const rec of list) {
      for (const chunk of ownSeatListOf(rec)) if (!seatTexts.includes(chunk)) seatTexts.push(chunk);
      seatCount += ownSeatCountOf(rec);
    }

    /* 공연마다 공식 좌석배치도가 있으면 그 배치도 위에 내 자리를 찍는다 */
    const layout = layoutForVenue(venue, show && show.venueId);
    let marks = null;
    let seats = [];
    const extraSeats = [];
    if (layout) {
      const filled = new Map();
      const keys = [];
      for (const rec of list) {
        const done = String(rec.date || '') < today;
        for (const chunk of ownSeatListOf(rec)) {
          const hit = seatKeysFor(layout, chunk);
          if (!hit.length && !extraSeats.includes(chunk)) extraSeats.push(chunk);
          for (const k of hit) if (!keys.includes(k)) keys.push(k);
        }
        /* v3 · 47차 — 좌석마다 { kind, recs, hasSoon } 를 쌓는다. recs.length 가
           그 좌석에 앉은 관람 횟수(정산표 PNG 4단계 색)이고, 같은 회차 안에서 같은
           좌석 키가 두 번 들어와도 한 번만 센다. */
        const seenKeys = new Set();
        for (const k of seatKeysFor(layout, ownSeatTextOf(rec))) {
          if (seenKeys.has(k)) continue;
          seenKeys.add(k);
          const prev = filled.get(k);
          const before = prev ? prev.recs : [];
          const dup = before.some((r) => (r.id && rec.id) ? r.id === rec.id : r === rec);
          filled.set(k, {
            kind: prev && prev.kind === 'done' ? 'done' : (done ? 'done' : 'soon'),
            recs: dup ? before : before.concat(rec),
            hasSoon: !!(prev && prev.hasSoon) || !done,
          });
        }
      }
      if (keys.length) {
        const ord = new Map(Array.from(layoutIndex(layout).keys()).map((k, i) => [k, i]));
        keys.sort((a, b) => (ord.get(a) ?? 9999) - (ord.get(b) ?? 9999));
        marks = filled;
        seats = keys.map((k) => seatLabel(layout, k));
      }
    }

    /* 42차 — 정산표 카드에 쓰는 작품 정보(기간·내 관람 횟수·전체 회차수) */
    sections.push({
      title: (show && show.title) || list[0].showTitle || '제목 없음',
      venue,
      layout: marks ? layout : null,
      marks,
      seats,
      extraSeats,
      seatTexts,
      periodStart: (show && show.periodStart) || '',
      periodEnd: (show && show.periodEnd) || '',
      /* 45차 — 정산표 배경·톤에 쓰는 공식 포스터 */
      poster: (show && (show.posterUrl || '')) || list.find((r) => r.posterUrl)?.posterUrl || '',
      myCount: list.length,
      totalRounds: (show && Array.isArray(show.performances)) ? show.performances.length : 0,
      showId: key,
    });
  }

  /* 배우별 — 작품마다 전 캐스트(0회 포함)를 세고, 합계는 이름 중복을 빼고 센다 */
  const castGroups = order.map((key, i) => {
    const show = showById(key) || { id: key, title: showTitleOf(key), cast: [] };
    const table = castTableFor(byShow.get(key), show);
    /* 42차 — 배우별 '내 관람 횟수 / 그 배우 전체 출연 회차수'와 프로필 사진
       128차 — 1인 다역 작품은 그 배역으로 나온 회차 수를 분모로 쓴다 */
    const rounds = castRoundCountsFor(show);
    const rows = table.rows.map((row) => ({
      ...row,
      total: castRoundCountOf(rounds, row.role, row.name),
      photo: actorPhotoOf(show, row.name),
    }));
    return { title: sections[i].title, venue: sections[i].venue, rows, seen: table.seen, total: table.total };
  }).filter((g) => g.rows.length);
  const seenNames = new Set();
  const allNames = new Set();
  for (const group of castGroups) {
    for (const row of group.rows) {
      allNames.add(row.name);
      if (row.count > 0) seenNames.add(row.name);
    }
  }

  return {
    stamp: `${new Date().getFullYear()}.${pad2(new Date().getMonth() + 1)}.${pad2(new Date().getDate())} 기준`,
    periodLabel: periodText(),
    title,
    /* 공연장이 하나면 그 이름, 여럿이면 이름 하나만 찍지 않고 '공연장 N곳' */
    venue: venues.length === 1 ? venues[0] : (venues.length ? `공연장 ${venues.length}곳` : ''),
    scope: [periodText(), title].filter(Boolean).join(' · '),
    count: recs.length,
    seatCount,
    sections,
    castGroups,
    castSeen: seenNames.size,
    castTotal: allNames.size,
    hasData: recs.length > 0,
  };
}

function pngFileName() {
  /* 43차 — 작품별로 따로 저장: `좌석정산표_작품명_날짜.png` */
  const show = state.seatShow ? showTitleOf(state.seatShow)
    : (state.expShow === 'all' ? '전체작품' : showTitleOf(state.expShow));
  const safe = String(show).replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 30);
  const d = new Date();
  const day = `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
  return `좌석정산표_${safe}_${day}.png`;
}

async function renderSettlePNG() {
  let built;
  try {
    built = await drawSettlePNG(seatSettleModel());
  } catch (err) {
    console.error(err);
    state.png = null;
    if (els.pngMeta) els.pngMeta.textContent = '정산표를 만들지 못했어요';
    return;
  }
  state.png = built;
  if (els.pngMeta) els.pngMeta.textContent = `${built.width} × ${built.height}px · PNG`;
}

/* 48차 — 정산표 이미지 미리보기(라이트박스) */
function openPngPreview() {
  if (!state.png) {
    toast('좌석 정산표를 아직 만들지 못했어요.', '⚠️');
    return;
  }
  const title = state.seatShow ? showTitleOf(state.seatShow) : '전체 작품';
  openLightbox(state.png.dataUrl, { label: `좌석 정산표 · ${title}` });
}

async function savePng() {
  if (!state.png) {
    toast('좌석 정산표를 아직 만들지 못했어요.', '⚠️');
    return;
  }
  const a = document.createElement('a');
  a.href = state.png.dataUrl;
  a.download = pngFileName();
  document.body.appendChild(a);
  a.click();
  a.remove();
  toast('좌석 정산표를 저장했어요.', '🖼️');
}

async function sharePng() {
  if (!state.png) {
    toast('좌석 정산표를 아직 만들지 못했어요.', '⚠️');
    return;
  }
  const blob = await canvasToBlob(state.png.canvas);
  if (!blob) { toast('공유할 이미지를 만들지 못했어요.', '⚠️'); return; }
  const file = new File([blob], pngFileName(), { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: '연뮤 좌석 정산표', text: '관극 좌석 정산표' });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  toast('이 브라우저는 이미지 공유를 지원하지 않아요. [💾 PNG 저장]으로 내려받아 첨부해 주세요.', '📤');
}

function renderSeatPanel() {
  renderExpenseFilters();
  const set = expenseSet();
  renderExpenseSummary(set);
  renderExpenseByShow(set);
  renderExpenseByTicket(set);
  renderExpenseList(set);
  renderSeatSection();
  if (state.tab === 'seats') renderSettlePNG();
}

/* ── 🤝 양도·양수·나눔 탭 ────────────────────────────────────────── */
/* 103차 — 기존 `status: 'transfer'` 기록 뿐 아니라 실예매(booked) 안에서 좌석별로
   양도(out)·나눔(share) 체크된 좌석도 자동으로 집계한다. source:'seat' 항목은
   원본 관극 카드(rec.id)로 바로 열린다. */
function transferEntries() {
  const out = [];
  for (const rec of state.records) {
    const date = String(rec.date || '');
    if (rec.status === 'transfer') {
      const kind = rec.transferKind || '';
      const share = !!rec.transferShare;
      const keys = [];
      if (kind === 'out') keys.push('out');
      if (kind === 'in') keys.push('in');
      if (kind === 'share' || share) keys.push('share');
      out.push({
        source: 'transfer', rec, date, time: rec.time || '',
        dir: kind === 'in' ? 'in' : (kind === 'out' ? 'out' : 'share'),
        share, keys, seat: '', idx: -1,
        amount: Number(rec.price) || 0,
      });
      continue;
    }
    if (rec.status !== 'booked') continue;
    seatItemsOf(rec).forEach((it, idx) => {
      const t = seatTransferOf(it);
      if (!t) return;
      const share = seatShareOf(it);
      const keys = [t];
      if (share) keys.push('share'); // 양도·양수에 나눔이 붙은 좌석은 나눔 필터에도 보인다
      out.push({
        source: 'seat', rec, date, time: rec.time || '',
        dir: t, share, keys,
        seat: it.seat || `좌석 ${idx + 1}`, idx,
        amount: seatAmountOf(rec, it),
      });
    });
  }
  return out.sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`));
}

function transferEntryMatches(entry, filter) {
  if (filter === 'all') return true;
  return entry.keys.includes(filter);
}

/* ── 🤝 양도·양수 탭 v4 (v3 · 50차) ────────────────────────────────
   · 메인: 공연명 검색(120ms 디바운스) + 예정 목록(주간 아코디언 → 같은 회차 자동 묶음 → 1줄 행)
   · 지난 목록: 연도 전환(‹ YYYY년 ▾ ›) + 1분기(3개월)×4줄 12개월 박스 → 월별 공연일자순 상세
   · 모두 state.records 메모리에서만 O(N)(<1ms)으로 처리한다 — 서버 호출 0회.
   · 열림/접힘·연도·정렬·보기 상태는 state.transferUi 에 남겨 필터·정렬 전환에도 유지한다. */
const TRANSFER_GROUP_PREVIEW_ROWS = 3;
const TRANSFER_EVENT_TITLE_PRIORITY = /폴라|적립|스탬프|도장|증정|포토카드|포카|엽서|굿즈|할인권|쿠폰|무대인사|커튼콜|시야|포토타임|싸인|사인|MD|프로그램북/;
let transferSearchTimer = 0;
let transferSearchComposing = false;

function transferUiState() {
  if (!state.transferUi || typeof state.transferUi !== 'object') {
    state.transferUi = { view: 'main', year: null, month: null, sort: 'desc', weekOpen: {}, groupOpen: {}, groupFull: {}, yearOpen: false };
  }
  const ui = state.transferUi;
  if (!ui.weekOpen || typeof ui.weekOpen !== 'object') ui.weekOpen = {};
  if (!ui.groupOpen || typeof ui.groupOpen !== 'object') ui.groupOpen = {};
  if (!ui.groupFull || typeof ui.groupFull !== 'object') ui.groupFull = {};
  if (ui.view !== 'past' && ui.view !== 'month') ui.view = 'main';
  if (ui.sort !== 'asc') ui.sort = 'desc';
  if (typeof state.transferQuery !== 'string') state.transferQuery = '';
  return ui;
}

function transferTimeText(time) {
  const t = String(time || '').trim();
  return /^\d{2}:\d{2}/.test(t) ? t.slice(0, 5) : t;
}

function transferDateWeekText(iso) {
  const d = parseISO(iso);
  if (!d) return String(iso || '');
  return `${d.getMonth() + 1}/${pad2(d.getDate())}(${WEEKDAYS[d.getDay()]})`;
}

/* 주간 월요일 키(YYYY-MM-DD) — date 문자열 사전순 비교만으로 O(N) 버킷팅 */
function transferWeekKeyOf(iso) {
  const d = parseISO(iso);
  if (!d) return '';
  const back = (d.getDay() + 6) % 7;   /* 월요일 = 0 */
  return isoOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() - back));
}

function transferWeekRangeText(weekKey) {
  const mon = parseISO(weekKey);
  if (!mon) return '';
  const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
  const f = (d) => `${d.getMonth() + 1}/${d.getDate()}(${WEEKDAYS[d.getDay()]})`;
  return `${f(mon)}~${f(sun)}`;
}

function transferWeekTitleText(weekKey, today) {
  const cur = transferWeekKeyOf(today);
  const range = transferWeekRangeText(weekKey);
  if (!cur) return range;
  if (weekKey === cur) return `이번 주 · ${range}`;
  const d = parseISO(weekKey);
  const c = parseISO(cur);
  if (d && c) {
    const diff = Math.round((d - c) / 86400000);
    if (diff === 7) return `다음 주 · ${range}`;
    if (diff === -7) return `지난 주 · ${range}`;
  }
  return range;
}

function transferShowKeyOf(entry) {
  const rec = entry.rec || {};
  const id = recordShowId(rec);
  if (id) return `id:${id}`;
  return `t:${cat.normalizeTitle(rec.showTitle || '')}`;
}

function transferGroupKeyOf(entry) {
  return `${transferShowKeyOf(entry)}|${entry.date}|${String(entry.time || '')}`;
}

function transferEntryBadgeOf(entry) {
  if (entry.dir === 'out' || entry.dir === 'in') {
    const base = entry.dir === 'out' ? '양도' : '양수';
    return { text: entry.share ? `${base} · 나눔` : base, kind: entry.dir };
  }
  return { text: '나눔', kind: 'share' };
}

function transferEntryAmountInfo(entry) {
  const amount = Number(entry.amount) || 0;
  const money = moneyText(amount);
  if (entry.dir === 'in') {
    if (entry.share) return { text: '0원', cls: 'is-zero', title: '나눔 양수 · 지출 0원' };
    return { text: `+${amount.toLocaleString('ko-KR')}`, cls: 'is-in', title: `양수 · ${money} 지출 포함` };
  }
  if (entry.dir === 'out') {
    if (entry.share) return { text: money, cls: 'is-mid', title: `나눔 양도 · ${money} 지출 포함` };
    return { text: '제외', cls: 'is-out', title: `양도 · ${money} 지출 제외` };
  }
  return { text: '제외', cls: 'is-zero', title: '나눔 · 지출 제외' };
}

/* 회차 묶음·월 요약의 `지출 반영` 합계 — 상단 요약 카드 공식과 같은 값을 만든다 */
function transferEntryExpenseOf(entry) {
  const amount = Number(entry.amount) || 0;
  if (entry.keys.includes('in')) return entry.share ? 0 : amount;
  if (entry.keys.includes('out')) return entry.share ? amount : 0;
  if (entry.source === 'seat' && entry.dir === 'share') return amount;
  return 0;
}

function transferCountsOf(entries) {
  let out = 0; let inC = 0; let share = 0;
  for (const e of entries) {
    if (e.keys.includes('out')) out += 1;
    if (e.keys.includes('in')) inC += 1;
    if (e.keys.includes('share')) share += 1;
  }
  return { out, in: inC, share };
}

/* 해당 날짜 카탈로그 이벤트를 가벼운 배지 글자로 — 폴라데이/더블적립/트리플적립 우선 */
function transferEventShortLabel(ev) {
  const title = String((ev && ev.title) || '').replace(/\s+/g, ' ').trim();
  if (!title) return '';
  if (/트리플\s*적립|적립\s*트리플|3배\s*적립/.test(title)) return '트리플적립';
  if (/더블\s*적립|적립\s*더블|2배\s*적립/.test(title)) return '더블적립';
  if (/폴라데이/.test(title)) return '폴라데이';
  if (/폴라로이드|폴라/.test(title)) return '폴라로이드';
  const cleaned = title
    .replace(/^[\s\[\]〈〉<>{}()·•\-–—'"“”]+/, '')
    .replace(/\s*(이벤트|EVENT)\s*$/i, '')
    .replace(/\s*[-–—:]\s*$/, '')
    .trim();
  if (!cleaned) return '';
  return cleaned.length > 10 ? `${cleaned.slice(0, 10)}…` : cleaned;
}

function transferEventsFor(rec) {
  const list = eventsForRecordOnDate(rec, showFor(rec));
  if (!list.length) return [];
  const picked = list.map((ev, i) => {
    const title = String((ev && ev.title) || '');
    const label = transferEventShortLabel(ev);
    let score = 0;
    if (/폴라|적립/.test(title)) score += 6;
    if (TRANSFER_EVENT_TITLE_PRIORITY.test(title)) score += 3;
    if (isBenefitClaimEvent(ev)) score += 2;
    if (/티켓\s*오픈|오픈\s*공지|예매\s*오픈|타임\s*세일|타임세일|특가/.test(title)) score -= 4;
    return { ev, label, score, i };
  }).filter((x) => x.label);
  picked.sort((a, b) => b.score - a.score || a.i - b.i);
  const seen = new Set();
  const out = [];
  for (const p of picked) {
    if (seen.has(p.label)) continue;
    seen.add(p.label);
    out.push({ ...p.ev, _short: p.label });
    if (out.length >= 3) break;
  }
  return out;
}

function transferEventChipsHTML(events, max = 3) {
  if (!events || !events.length) return '';
  return events.slice(0, max).map((ev) => {
    const label = ev._short || transferEventShortLabel(ev);
    if (!label) return '';
    return `<span class="tx-ev" title="${esc(ev.title || label)}">${esc(label)}</span>`;
  }).join('');
}

function transferRowsSorted(entries, dir = 'asc') {
  const sign = dir === 'desc' ? -1 : 1;
  return entries.slice().sort((a, b) => {
    const ka = `${a.date} ${String(a.time || '')}`;
    const kb = `${b.date} ${String(b.time || '')}`;
    if (ka === kb) return 0;
    return ka < kb ? -sign : sign;
  });
}

/* 한 회차 묶음 안의 순서 — 양도 → 양수 → 나눔 (같은 방향이면 원래 좌석 순서) */
function transferEntriesForGroup(entries) {
  const rank = (e) => (e.dir === 'out' ? 0 : e.dir === 'in' ? 1 : 2);
  return entries.slice().sort((a, b) => rank(a) - rank(b) || (a.idx - b.idx));
}

/* 회차 키(공연명/showId + 날짜 + 시간)로 묶음 — 2건 이상이면 묶음 카드 */
function transferGroupModel(entries, dir = 'asc') {
  const groups = new Map();
  for (const e of transferRowsSorted(entries, dir)) {
    const key = transferGroupKeyOf(e);
    if (!groups.has(key)) groups.set(key, { key, entries: [], sortKey: `${e.date} ${String(e.time || '')}` });
    groups.get(key).entries.push(e);
  }
  const list = Array.from(groups.values());
  const sign = dir === 'desc' ? -1 : 1;
  list.sort((a, b) => (a.sortKey === b.sortKey ? 0 : (a.sortKey < b.sortKey ? -1 : 1) * sign));
  for (const g of list) g.entries = transferEntriesForGroup(g.entries);
  return list;
}

function transferWeeksOf(entries) {
  const map = new Map();
  for (const e of entries) {
    const wk = transferWeekKeyOf(e.date);
    if (!wk) continue;
    if (!map.has(wk)) map.set(wk, []);
    map.get(wk).push(e);
  }
  return map;
}

function transferSingleRowHTML(entry) {
  const rec = entry.rec || {};
  const badge = transferEntryBadgeOf(entry);
  const amt = transferEntryAmountInfo(entry);
  const time = transferTimeText(entry.time);
  const seat = entry.seat || seatTextOf(rec) || ticketTypeOf(rec) || '';
  const dt = `${entry.date ? transferDateWeekText(entry.date) : '날짜 미정'}${time ? ` ${time}` : ''}`;
  const evs = transferEventsFor(rec).slice(0, 1);
  return `<div class="tx-row" role="button" tabindex="0" data-open-rec="${esc(rec.id)}" aria-label="${esc(`${dt} ${rec.showTitle || ''} ${seat} ${badge.text} ${amt.text}`)}">
      <span class="tx-badge is-${badge.kind}">${esc(badge.text)}</span>
      <span class="tx-row-main"><span class="tx-row-dt">${esc(dt)}</span> · <span class="tx-row-show">${esc(rec.showTitle || '제목 없음')}</span>${seat ? ` · <span class="tx-row-seat">${esc(seat)}</span>` : ''}</span>
      ${transferEventChipsHTML(evs, 1)}
      <span class="tx-amt ${amt.cls}" title="${esc(amt.title)}">${esc(amt.text)}</span>
    </div>`;
}

function transferGroupRowHTML(entry) {
  const rec = entry.rec || {};
  const badge = transferEntryBadgeOf(entry);
  const amt = transferEntryAmountInfo(entry);
  const seat = entry.seat || seatTextOf(rec) || ticketTypeOf(rec) || '좌석 미정';
  return `<div class="tx-grow" role="button" tabindex="0" data-open-rec="${esc(rec.id)}" aria-label="${esc(`${seat} ${badge.text} ${amt.text}`)}">
      <span class="tx-badge is-${badge.kind}">${esc(badge.text)}</span>
      <span class="tx-grow-seat">${esc(seat)}</span>
      <span class="tx-amt ${amt.cls}" title="${esc(amt.title)}">${esc(amt.text)}</span>
    </div>`;
}

function transferGroupCardHTML(group) {
  const ui = transferUiState();
  const entries = group.entries;
  const first = entries[0];
  const rec0 = first.rec || {};
  const key = group.key;
  const open = ui.groupOpen[key] !== false;
  const full = ui.groupFull[key] === true;
  const time = transferTimeText(first.time);
  const dt = `${transferDateWeekText(first.date)}${time ? ` ${time}` : ''}`;
  const c = transferCountsOf(entries);
  const expense = entries.reduce((s, e) => s + transferEntryExpenseOf(e), 0);
  const evs = transferEventsFor(rec0);
  const countParts = [];
  if (c.out) countParts.push(`양도 ${c.out}`);
  if (c.in) countParts.push(`양수 ${c.in}`);
  if (c.share) countParts.push(`나눔 ${c.share}`);
  const head = `<button type="button" class="tx-group-head" data-tg-toggle="${esc(key)}" aria-expanded="${open ? 'true' : 'false'}">
      <span class="tx-caret" aria-hidden="true">${open ? '▼' : '▶'}</span>
      <span class="tx-group-title">${esc(dt)} · <b>${esc(rec0.showTitle || '제목 없음')}</b></span>
      <span class="tx-count">${entries.length}건</span>
      ${transferEventChipsHTML(evs, 3)}
    </button>`;
  if (!open) {
    return `<div class="tx-group is-collapsed" data-tg="${esc(key)}">${head}</div>`;
  }
  const shown = full ? entries : entries.slice(0, TRANSFER_GROUP_PREVIEW_ROWS);
  const moreN = entries.length - shown.length;
  const rows = shown.map(transferGroupRowHTML).join('');
  const more = moreN > 0
    ? `<button type="button" class="tx-more" data-tg-more="${esc(key)}">… 외 ${moreN}건 더 <span>(탭해서 펼치기)</span></button>`
    : (full && entries.length > TRANSFER_GROUP_PREVIEW_ROWS
      ? `<button type="button" class="tx-more" data-tg-more="${esc(key)}">접기 <span>▲</span></button>` : '');
  return `<div class="tx-group" data-tg="${esc(key)}">
      ${head}
      <div class="tx-group-body">
        <div class="tx-group-sum">${esc(countParts.join(' · '))} <span class="tx-sum-sep" aria-hidden="true">|</span> 지출 반영 ${expense.toLocaleString('ko-KR')}원</div>
        <div class="tx-group-rows">${rows}${more}</div>
      </div>
    </div>`;
}

function transferGroupListHTML(groups) {
  return groups.map((g) => (g.entries.length >= 2 ? transferGroupCardHTML(g) : transferSingleRowHTML(g.entries[0]))).join('');
}

function transferWeekHTML(weekKey, entries, { today, scope, defOpen, pastTag = false }) {
  const ui = transferUiState();
  const stateKey = `${scope}:${weekKey}`;
  const open = ui.weekOpen[stateKey] !== undefined ? ui.weekOpen[stateKey] === true : defOpen;
  const groups = transferGroupModel(entries, 'asc');
  const title = transferWeekTitleText(weekKey, today);
  const head = `<button type="button" class="tx-week-head" data-tw-toggle="${esc(stateKey)}" aria-expanded="${open ? 'true' : 'false'}">
      <span class="tx-caret" aria-hidden="true">${open ? '▼' : '▶'}</span>
      <span class="tx-week-title">${esc(title)}</span>
      ${pastTag ? '<span class="tx-week-tag">지난</span>' : ''}
      <span class="tx-week-meta">${entries.length}건${open ? '' : ' · 접힘'}</span>
    </button>`;
  return `<div class="tx-week${open ? ' is-open' : ''}" data-tw="${esc(stateKey)}">
      ${head}
      ${open ? `<div class="tx-week-body">${transferGroupListHTML(groups)}</div>` : ''}
    </div>`;
}

function transferSearchMatches(entries, rawQuery) {
  const needle = String(rawQuery || '').replace(/\s+/g, '').toLowerCase();
  if (!needle) return [];
  return entries.filter((e) => {
    const rec = e.rec || {};
    const show = showFor(rec);
    const hay = `${rec.showTitle || ''} ${(show && show.title) || ''} ${rec.venue || ''}`.replace(/\s+/g, '').toLowerCase();
    return hay.includes(needle);
  });
}

function transferSearchHTML(filtered, rawQuery) {
  const today = todayISO();
  const q = String(rawQuery || '').trim();
  const matched = transferSearchMatches(filtered, q);
  const upN = matched.filter((e) => e.date && e.date >= today).length;
  const pastN = matched.length - upN;
  const meta = `<div class="tx-search-meta">‘${esc(q)}’ 검색 결과 <b>${matched.length}건</b>${matched.length ? ` · 예정 ${upN} · 지난 ${pastN}` : ''}</div>`;
  if (!matched.length) {
    return `${meta}<div class="empty-inline">‘${esc(q)}’와 일치하는 양도·양수 기록이 없어요.<br>공연명을 다시 확인하거나 <b>×</b>를 눌러 기본 화면으로 돌아가세요.</div>`;
  }
  const weeks = transferWeeksOf(matched);
  const keys = Array.from(weeks.keys()).sort().reverse();   /* 최근 주부터 */
  const curWeek = transferWeekKeyOf(today);
  const html = keys.map((wk) => transferWeekHTML(wk, transferRowsSorted(weeks.get(wk), 'asc'), {
    today, scope: 'search', defOpen: true, pastTag: wk < curWeek,
  })).join('');
  return `${meta}${html}`;
}

/* 지난 기록만 연도·월로 묶는다(공연일 < today) */
function transferPastModel(filtered) {
  const today = todayISO();
  const past = filtered.filter((e) => e.date && e.date < today);
  const byYear = new Map();
  const byMonth = new Map();
  for (const e of past) {
    const y = e.date.slice(0, 4);
    if (!/^\d{4}$/.test(y)) continue;
    byYear.set(y, (byYear.get(y) || 0) + 1);
    const mk = e.date.slice(0, 7);
    if (!byMonth.has(mk)) byMonth.set(mk, []);
    byMonth.get(mk).push(e);
  }
  const curYear = String(new Date().getFullYear());
  const years = new Set(byYear.keys());
  years.add(curYear);
  const sortedYears = Array.from(years).sort((a, b) => b.localeCompare(a));
  return { past, byYear, byMonth, curYear, sortedYears };
}

function transferPastModelNow() {
  const filtered = transferEntries().filter((e) => transferEntryMatches(e, state.transferFilter));
  return transferPastModel(filtered);
}

function transferPastVisibleYear(model, ui) {
  let year = ui.year != null ? String(ui.year) : '';
  if (!model.sortedYears.includes(year)) {
    year = model.byYear.has(model.curYear)
      ? model.curYear
      : (model.sortedYears.find((y) => model.byYear.has(y)) || model.curYear);
    ui.year = Number(year);
  }
  return year;
}

function renderTransferPastView(model, ui) {
  const year = transferPastVisibleYear(model, ui);
  const idx = model.sortedYears.indexOf(year);
  /* sortedYears 는 내림차순 — 앞쪽(idx-1)이 더 최근 연도, 뒤쪽(idx+1)이 더 오래된 연도 */
  const newer = idx > 0 ? model.sortedYears[idx - 1] : '';
  const older = idx >= 0 && idx < model.sortedYears.length - 1 ? model.sortedYears[idx + 1] : '';
  if (els.tpYearCenter) {
    els.tpYearCenter.innerHTML = `${esc(year)}년 <span class="tp-yc-caret" aria-hidden="true">▾</span>`;
    els.tpYearCenter.setAttribute('aria-expanded', ui.yearOpen ? 'true' : 'false');
  }
  if (els.tpYearPrev) els.tpYearPrev.disabled = !older;
  if (els.tpYearNext) els.tpYearNext.disabled = !newer;
  if (els.tpYears) {
    els.tpYears.hidden = !ui.yearOpen;
    els.tpYears.innerHTML = ui.yearOpen ? model.sortedYears.map((y) => {
      const n = model.byYear.get(y) || 0;
      const on = y === year;
      return `<button type="button" class="tp-year-opt${on ? ' is-on' : ''}" role="option" aria-selected="${on ? 'true' : 'false'}" data-tp-year="${esc(y)}">
          <span class="tp-yo-year">${esc(y)}년</span><span class="tp-yo-cnt">${n}건</span>
        </button>`;
    }).join('') : '';
  }
  /* 12개월 박스 — 한 줄에 1분기(3개월)씩 총 4줄 */
  const now = new Date();
  const nowYear = String(now.getFullYear());
  const nowMonth = now.getMonth() + 1;
  const quarters = ['1분기', '2분기', '3분기', '4분기'];
  let html = '';
  for (let q = 0; q < 4; q += 1) {
    const cells = [];
    for (let k = 0; k < 3; k += 1) {
      const m = q * 3 + k + 1;
      const mk = `${year}-${pad2(m)}`;
      const n = (model.byMonth.get(mk) || []).length;
      const isCur = year === nowYear && m === nowMonth;
      cells.push(`<button type="button" class="tp-month${n ? ' has-rec' : ''}${isCur ? ' is-current' : ''}" data-tp-month="${m}"${n ? '' : ' disabled'} aria-label="${Number(m)}월 ${n ? `${n}건` : '기록 없음'}">
          <span class="tp-month-label">${Number(m)}월</span>
          <span class="tp-month-count">${n ? `${n}건` : '기록 없음'}</span>
        </button>`);
    }
    html += `<div class="tp-quarter">
        <div class="tp-quarter-label">${quarters[q]}</div>
        <div class="tp-quarter-row">${cells.join('')}</div>
      </div>`;
  }
  if (els.tpGrid) els.tpGrid.innerHTML = html;
}

function renderTransferMonthView(model, ui) {
  const year = transferPastVisibleYear(model, ui);
  const month = Number(ui.month);
  const mk = `${year}-${pad2(month)}`;
  const list = model.byMonth.get(mk) || [];
  const dir = ui.sort === 'asc' ? 'asc' : 'desc';
  if (els.tpMonthTitle) els.tpMonthTitle.textContent = `${year}년 ${month}월 (${list.length}건)`;
  if (els.tpSortBtn) {
    els.tpSortBtn.textContent = dir === 'desc' ? '최신순 ↓' : '오래된순 ↑';
    els.tpSortBtn.setAttribute('aria-label', dir === 'desc' ? '현재 최신순 — 눌러서 오래된순으로 바꾸기' : '현재 오래된순 — 눌러서 최신순으로 바꾸기');
  }
  if (els.tpMonthSum) {
    const c = transferCountsOf(list);
    const expense = list.reduce((s, e) => s + transferEntryExpenseOf(e), 0);
    const parts = [];
    if (c.out) parts.push(`양도 ${c.out}`);
    if (c.in) parts.push(`양수 ${c.in}`);
    if (c.share) parts.push(`나눔 ${c.share}`);
    els.tpMonthSum.innerHTML = `${esc(parts.join(' · ') || '기록 없음')} <span class="tx-sum-sep" aria-hidden="true">|</span> 지출 반영 ${expense.toLocaleString('ko-KR')}원`;
  }
  if (els.tpMonthList) {
    els.tpMonthList.innerHTML = list.length
      ? transferGroupListHTML(transferGroupModel(list, dir))
      : '<div class="empty-inline">이 달에는 조건에 맞는 양도·양수 기록이 없어요.</div>';
  }
}

function renderTransferMainView(filtered, allPastTotal) {
  const today = todayISO();
  const undated = filtered.filter((e) => !e.date);
  const upcoming = filtered.filter((e) => e.date && e.date >= today);
  if (els.transferList) {
    if (!upcoming.length && !undated.length) {
      const cond = state.transferFilter !== 'all'
        ? '이 조건에 맞는 예정 기록이 없어요.<br>위에서 <b>전체</b>를 눌러 보거나 아래에서 지난 기록을 확인해 보세요.'
        : '예정된 양도·양수 기록이 없어요.<br>아래 <b>지난 목록 보기</b>에서 지난 기록을 볼 수 있어요.';
      els.transferList.innerHTML = `<div class="empty-inline">${cond}</div>`;
    } else {
      const weeks = transferWeeksOf(upcoming);
      const keys = Array.from(weeks.keys()).sort();
      const curWeek = transferWeekKeyOf(today);
      const hasCur = weeks.has(curWeek);
      const weekHTML = keys.map((wk) => {
        const list = transferRowsSorted(weeks.get(wk), 'asc');
        const defOpen = (wk === curWeek) || (!hasCur && wk === keys[0]);
        return transferWeekHTML(wk, list, { today, scope: 'main', defOpen });
      }).join('');
      els.transferList.innerHTML = `${undated.map(transferSingleRowHTML).join('')}${weekHTML}`;
    }
  }
  if (els.transferPastBtn) els.transferPastBtn.disabled = allPastTotal <= 0;
  if (els.transferPastCount) {
    els.transferPastCount.textContent = allPastTotal > 0 ? `지난 기록 ${allPastTotal}건` : '지난 기록 없음';
  }
}

function renderTransferPanel() {
  const entries = transferEntries();
  const ui = transferUiState();
  const counts = { all: entries.length };
  for (const [key] of TRANSFER_FILTERS) if (key !== 'all') counts[key] = entries.filter((e) => transferEntryMatches(e, key)).length;
  const sum = (list) => list.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const outAll = entries.filter((e) => e.keys.includes('out'));
  const inAll = entries.filter((e) => e.keys.includes('in'));
  const shareAll = entries.filter((e) => e.keys.includes('share'));
  const givePaid = outAll.filter((e) => !e.share);
  const giveShared = outAll.filter((e) => e.share);
  const takeShared = inAll.filter((e) => e.share);
  const seatShare = shareAll.filter((e) => e.source === 'seat' && e.dir === 'share');

  if (els.transferSummary) {
    const shareIncluded = giveShared.length + seatShare.length;
    els.transferSummary.innerHTML = `
      <div class="stat-card"><span class="k">양도</span><span class="v">${counts.out || 0}<small>건</small></span><span class="s">${moneyText(sum(outAll))}</span></div>
      <div class="stat-card"><span class="k">양수</span><span class="v">${counts.in || 0}<small>건</small></span><span class="s">${moneyText(sum(inAll))}</span></div>
      <div class="stat-card"><span class="k">나눔</span><span class="v">${counts.share || 0}<small>건</small></span><span class="s">${shareIncluded ? `${shareIncluded}건 지출 반영` : '지출 제외'}</span></div>
      <div class="stat-card"><span class="k">지출 반영</span><span class="v">${(sum(giveShared) + sum(seatShare) + sum(inAll) - sum(takeShared)).toLocaleString('ko-KR')}<small>원</small></span><span class="s">${givePaid.length ? `양도 ${givePaid.length}건 제외` : '양도 제외'}</span></div>`;
  }

  if (els.transferFilters) {
    els.transferFilters.innerHTML = TRANSFER_FILTERS.map(([key, label]) => {
      const on = key === state.transferFilter;
      return `<button type="button" class="filter-chip" role="tab" data-tf="${key}" aria-selected="${on ? 'true' : 'false'}" aria-pressed="${on ? 'true' : 'false'}">${label} <b>${counts[key] || 0}</b></button>`;
    }).join('');
  }

  const hasEntries = entries.length > 0;
  if (els.transferEmpty) els.transferEmpty.hidden = hasEntries;
  if (!hasEntries) {
    if (els.transferSearchWrap) els.transferSearchWrap.hidden = true;
    if (els.transferViewMain) els.transferViewMain.hidden = true;
    if (els.transferViewSearch) els.transferViewSearch.hidden = true;
    if (els.transferViewPast) els.transferViewPast.hidden = true;
    if (els.transferViewMonth) els.transferViewMonth.hidden = true;
    if (els.transferList) els.transferList.innerHTML = '';
    if (els.transferSearchList) els.transferSearchList.innerHTML = '';
    if (els.tpMonthList) els.tpMonthList.innerHTML = '';
    return;
  }

  const today = todayISO();
  const allPastTotal = entries.filter((e) => e.date && e.date < today).length;
  const filtered = entries.filter((e) => transferEntryMatches(e, state.transferFilter));
  const query = String(state.transferQuery || '').trim();
  if (query) ui.view = 'main';
  if (ui.view === 'month') {
    const m = Number(ui.month);
    if (!Number.isInteger(m) || m < 1 || m > 12) { ui.view = 'past'; ui.month = null; }
  }

  if (els.transferSearchWrap) els.transferSearchWrap.hidden = ui.view !== 'main';
  if (els.transferViewMain) els.transferViewMain.hidden = !(ui.view === 'main' && !query);
  if (els.transferViewSearch) els.transferViewSearch.hidden = !(ui.view === 'main' && !!query);
  if (els.transferViewPast) els.transferViewPast.hidden = !(ui.view === 'past' && !query);
  if (els.transferViewMonth) els.transferViewMonth.hidden = !(ui.view === 'month' && !query);

  if (query) {
    if (els.transferSearchList) els.transferSearchList.innerHTML = transferSearchHTML(filtered, query);
    return;
  }
  if (ui.view === 'past') {
    renderTransferPastView(transferPastModel(filtered), ui);
    return;
  }
  if (ui.view === 'month') {
    renderTransferMonthView(transferPastModel(filtered), ui);
    return;
  }
  renderTransferMainView(filtered, allPastTotal);
}

/* ── 양도·양수 탭 v4 조작 (탭 root 에 한 번만 위임) ─────────────────── */
function transferQueueSearch(input) {
  const clearBtn = $('#transferSearchClear');
  if (clearBtn) clearBtn.hidden = !String(input.value || '').trim();
  if (transferSearchTimer) clearTimeout(transferSearchTimer);
  transferSearchTimer = setTimeout(() => {
    transferSearchTimer = 0;
    state.transferQuery = input.value || '';
    renderTransferPanel();
  }, 120);
}

function clearTransferSearch() {
  if (transferSearchTimer) { clearTimeout(transferSearchTimer); transferSearchTimer = 0; }
  state.transferQuery = '';
  const ui = transferUiState();
  ui.view = 'main';
  ui.yearOpen = false;
  const input = els.transferSearch || $('#transferSearch');
  if (input) input.value = '';
  const clearBtn = $('#transferSearchClear');
  if (clearBtn) clearBtn.hidden = true;
  renderTransferPanel();
}

function scrollTransferViewIntoView(sel) {
  const target = $(sel);
  if (!target || target.hidden) return;
  const head = target.querySelector('.tp-head') || target;
  if (head && head.scrollIntoView) head.scrollIntoView({ block: 'nearest' });
}

function goTransferView(view) {
  const ui = transferUiState();
  if (view === 'past') {
    ui.view = 'past';
    ui.yearOpen = false;
  } else {
    ui.view = 'main';
    ui.yearOpen = false;
    ui.month = null;
  }
  renderTransferPanel();
  scrollTransferViewIntoView(view === 'past' ? '#transferViewPast' : '#transferViewMain');
}

function toggleTransferWeek(stateKey, wasOpen) {
  const ui = transferUiState();
  ui.weekOpen[stateKey] = !wasOpen;
  renderTransferPanel();
}

function toggleTransferGroup(key, wasOpen) {
  const ui = transferUiState();
  ui.groupOpen[key] = !wasOpen;
  renderTransferPanel();
}

function toggleTransferGroupFull(key) {
  const ui = transferUiState();
  ui.groupFull[key] = ui.groupFull[key] !== true;
  renderTransferPanel();
}

function toggleTransferYearList() {
  const ui = transferUiState();
  ui.yearOpen = !ui.yearOpen;
  renderTransferPanel();
}

function selectTransferPastYear(year) {
  const y = Number(year);
  if (!Number.isInteger(y)) return;
  const ui = transferUiState();
  ui.year = y;
  ui.yearOpen = false;
  renderTransferPanel();
}

function stepTransferPastYear(dir) {
  const ui = transferUiState();
  const model = transferPastModelNow();
  const year = transferPastVisibleYear(model, ui);
  const idx = model.sortedYears.indexOf(year);
  /* 내림차순 목록 — 왼쪽(‹, dir<0)=더 오래된 연도, 오른쪽(›, dir>0)=더 최근 연도 */
  const nextIdx = idx + (dir < 0 ? 1 : -1);
  if (nextIdx < 0 || nextIdx >= model.sortedYears.length) return;
  ui.year = Number(model.sortedYears[nextIdx]);
  ui.yearOpen = false;
  renderTransferPanel();
}

function openTransferMonthView(month) {
  const m = Number(month);
  if (!Number.isInteger(m) || m < 1 || m > 12) return;
  const ui = transferUiState();
  ui.month = m;
  ui.view = 'month';
  ui.yearOpen = false;
  renderTransferPanel();
  scrollTransferViewIntoView('#transferViewMonth');
}

function toggleTransferSort() {
  const ui = transferUiState();
  ui.sort = ui.sort === 'desc' ? 'asc' : 'desc';
  renderTransferPanel();
}

function bindTransferV4() {
  const panel = $('#panel-transfer');
  if (!panel || panel.dataset.txv4Wired) return;
  panel.dataset.txv4Wired = '1';
  panel.addEventListener('click', (ev) => {
    const clearBtn = ev.target.closest('#transferSearchClear');
    if (clearBtn) { clearTransferSearch(); return; }
    const tw = ev.target.closest('[data-tw-toggle]');
    if (tw) { toggleTransferWeek(tw.dataset.twToggle, tw.getAttribute('aria-expanded') === 'true'); return; }
    const more = ev.target.closest('[data-tg-more]');
    if (more) { toggleTransferGroupFull(more.dataset.tgMore); return; }
    const tg = ev.target.closest('[data-tg-toggle]');
    if (tg) { toggleTransferGroup(tg.dataset.tgToggle, tg.getAttribute('aria-expanded') === 'true'); return; }
    const yOpt = ev.target.closest('[data-tp-year]');
    if (yOpt) { selectTransferPastYear(yOpt.dataset.tpYear); return; }
    const mBtn = ev.target.closest('[data-tp-month]');
    if (mBtn) { if (!mBtn.disabled) openTransferMonthView(mBtn.dataset.tpMonth); return; }
    const arrow = ev.target.closest('#tpYearPrev, #tpYearNext');
    if (arrow) { if (!arrow.disabled) stepTransferPastYear(arrow.id === 'tpYearPrev' ? -1 : 1); return; }
    if (ev.target.closest('#tpYearCenter')) { toggleTransferYearList(); return; }
    if (ev.target.closest('#tpSortBtn')) { toggleTransferSort(); return; }
    const back = ev.target.closest('[data-tview]');
    if (back) { goTransferView(back.dataset.tview === 'past' ? 'past' : 'main'); return; }
    if (ev.target.closest('#transferPastBtn')) { goTransferView('past'); return; }
    const rec = ev.target.closest('[data-open-rec]');
    if (rec) { openDetail(rec.dataset.openRec); return; }
  });
  panel.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const rec = ev.target.closest('[data-open-rec]');
    if (!rec) return;
    ev.preventDefault();
    openDetail(rec.dataset.openRec);
  });
  const input = els.transferSearch || $('#transferSearch');
  if (input) {
    input.addEventListener('compositionstart', () => { transferSearchComposing = true; });
    input.addEventListener('compositionend', () => {
      transferSearchComposing = false;
      transferQueueSearch(input);
    });
    input.addEventListener('input', () => {
      if (transferSearchComposing) {
        const clearBtn = $('#transferSearchClear');
        if (clearBtn) clearBtn.hidden = !String(input.value || '').trim();
        return;
      }
      transferQueueSearch(input);
    });
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && input.value) {
        ev.preventDefault();
        clearTransferSearch();
      }
    });
  }
}

/* 양도·양수 카드 아래에 붙는 지출 안내 */
function transferExpenseNote(rec) {
  const info = expenseInfoOf(rec);
  if (info.kind === 'takeShare') return '나눔 양수 · 지출 0원';
  if (info.kind === 'giveShare') return '나눔 양도 · 지출 포함';
  if (info.kind === 'take') return '양수 · 지출 포함';
  return '지출 제외';
}

/* ── 탭 ───────────────────────────────────────────────────────────── */
/* 42차 — 좌석표·지출 패널 안의 2차 탭 표시. 구 버전처럼 [좌석표 정산]이 기본이고
   지출은 그 두 번째 탭이다. */
function applySettleView() {
  const view = state.settleView === 'expense' ? 'expense' : 'seat';
  state.settleView = view;
  $$('#settleSubTabs [data-settleview]').forEach((btn) => {
    const on = btn.dataset.settleview === view;
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  $$('[data-settleview-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.settleviewPanel !== view;
  });
  /* 49차 — 숨겨 둔 좌석표가 보이는 순간 중블(또는 고른 좌석) 기준으로 다시 맞춘다 */
  if (view === 'seat' && els.seatMap) centerSeatScrollViews(els.seatMap);
}

/* ══ v3 · 12차 — 시야 탭: 5색 히트맵 · 좌석별 후기 게시판 · 단독 등록 ═══════════
   · 작품 선택(즐겨찾기·최근 관극 우선 추천 + 카탈로그 검색) → GET /sight/summary
   · 좌표 있는 극장: 기존 좌석배치도 좌표(seatMapHTML heat)로 좌석별 평균 별점 5색 칠하기
   · 좌표 없는 극장: 공식 좌석배치도 이미지(확대) + 후기 있는 좌석 칩 목록·검색
   · 좌석을 고르면 그 좌석 후기, `전체 보기`면 작품 전체 최근순 10개/쪽 + 이전/다음
   · ＋ 후기 등록: 예매정보 없이 시야 후기만 올림(watchedBadge: null). 수정 키는
     settings `sightStandaloneReviews` 맵에 보관한다(JSON 백업·복원에 함께 실림). */

const SIGHT_PAGE_LIMIT = 10;
const SIGHT_STANDALONE_KEY = 'sightStandaloneReviews';

/* v3 · 15차 — 시야 탭 인메모리 캐시(60초 TTL + 쓰기 성공 시 즉시 무효화).
   같은 작품/좌석/페이지로 60초 안에 돌아오면 네트워크 대기 없이 즉시 캐시로 그린다. */
const SIGHT_CACHE_TTL = 60000;
const sightCache = {
  summary: new Map(),   /* showId → { ts, data: { seats, total } } */
  reviews: new Map(),   /* `${showId}|${seatKey}|${page}` → { ts, data: { items, total, totalPages, page } } */
};

function sightCacheFresh(entry) {
  return !!entry && (Date.now() - Number(entry.ts || 0)) < SIGHT_CACHE_TTL;
}

function sightReviewsCacheKey(showId, seatKey, page) {
  return `${showId}|${seatKey || ''}|${page}`;
}

function sightCacheGetSummary(showId) {
  const hit = sightCache.summary.get(showId);
  if (!hit) return null;
  if (!sightCacheFresh(hit)) { sightCache.summary.delete(showId); return null; }
  return hit.data;
}

function sightCacheSetSummary(showId, data) {
  sightCache.summary.set(showId, { ts: Date.now(), data });
}

function sightCacheGetReviews(showId, seatKey, page) {
  const key = sightReviewsCacheKey(showId, seatKey, page);
  const hit = sightCache.reviews.get(key);
  if (!hit) return null;
  if (!sightCacheFresh(hit)) { sightCache.reviews.delete(key); return null; }
  return hit.data;
}

function sightCacheSetReviews(showId, seatKey, page, data) {
  sightCache.reviews.set(sightReviewsCacheKey(showId, seatKey, page), { ts: Date.now(), data });
}

/* 쓰기(POST·PUT·DELETE) 성공 시 해당 작품의 summary·reviews 캐시를 즉시 비운다 */
function sightCacheInvalidate(showId) {
  const id = String(showId || '').trim();
  if (!id) return;
  sightCache.summary.delete(id);
  const prefix = `${id}|`;
  for (const key of Array.from(sightCache.reviews.keys())) {
    if (key.startsWith(prefix)) sightCache.reviews.delete(key);
  }
}

function sightHeatClass(avg) {
  const v = Number(avg);
  if (!Number.isFinite(v) || v <= 0) return 'none';
  if (v >= 4.5) return 'h5';
  if (v >= 3.5) return 'h4';
  if (v >= 2.5) return 'h3';
  if (v >= 1.5) return 'h2';
  return 'h1';
}

function sightFmtDateTime(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function sightStandaloneMap() {
  const raw = state.settings ? state.settings[SIGHT_STANDALONE_KEY] : null;
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...raw } : {};
}

async function sightStandaloneSet(next) {
  state.settings = { ...state.settings, [SIGHT_STANDALONE_KEY]: next };
  try { await db.settingSet(SIGHT_STANDALONE_KEY, next); } catch (err) { console.warn('[sight] standalone map save', err); }
}

function sightSelectedShow() {
  return state.sight.showId ? showById(state.sight.showId) : null;
}

function sightRecommendedShows() {
  const out = [];
  const seen = new Set();
  const add = (show, tag) => {
    if (!show || !show.id || seen.has(show.id)) return;
    seen.add(show.id);
    out.push({ show, tag });
  };
  for (const id of favoriteShowIds()) add(showById(id), '★ 즐겨찾기');
  const recs = (state.records || []).filter((r) => r && r.date && isMyRecord(r))
    .slice().sort((a, b) => `${b.date}${b.time || ''}`.localeCompare(`${a.date}${a.time || ''}`));
  for (const r of recs) {
    const show = showById(recordShowId(r)) || showFor(r);
    add(show, '최근 관극');
    if (out.length >= 12) break;
  }
  return out;
}

/* ── 작품 선택 드롭다운 ─────────────────────────────────────────────── */
function sightShowOptionHTML(show, tag) {
  const on = show.id === state.sight.showId;
  return `<button type="button" class="sight-show-opt${on ? ' is-on' : ''}" role="option" aria-selected="${on ? 'true' : 'false'}" data-sight-opt="${esc(show.id)}">
      <span class="sso-title">${esc(show.title || '')}</span>
      <span class="sso-sub">${tag ? `<span class="sso-tag">${esc(tag)}</span>` : ''}${show.venue ? esc(show.venue) : ''}</span>
    </button>`;
}

function sightShowOptionsHTML() {
  const q = String(state.sight.searchQuery || '').trim().toLowerCase();
  if (!q) {
    const recs = sightRecommendedShows();
    if (!recs.length) return '<p class="sight-opt-empty">즐겨찾기·관극 기록이 아직 없어요. 작품명이나 공연장으로 검색해 주세요.</p>';
    return `<p class="sight-opt-head">추천 작품 (즐겨찾기 · 최근 관극)</p>${recs.map((r) => sightShowOptionHTML(r.show, r.tag)).join('')}`;
  }
  const rows = searchShowRows(q).slice(0, 20);
  if (!rows.length) return `<p class="sight-opt-empty">‘${esc(state.sight.searchQuery)}’와 맞는 작품이 없어요.</p>`;
  return rows.map((r) => sightShowOptionHTML(r.show, r.mine ? `내 관극 ${r.mine}` : '')).join('');
}

function renderSightOptions() {
  const st = state.sight;
  const optEl = $('#sightShowOptions');
  if (!optEl) return;
  optEl.hidden = !st.optionsOpen;
  optEl.innerHTML = st.optionsOpen ? sightShowOptionsHTML() : '';
  const input = $('#sightShowInput');
  if (input) input.setAttribute('aria-expanded', st.optionsOpen ? 'true' : 'false');
}

function renderSightNow() {
  const nowEl = $('#sightShowNow');
  if (!nowEl) return;
  const show = sightSelectedShow();
  nowEl.innerHTML = show
    ? `<span class="ssn-tag">선택한 작품</span><b class="ssn-title">${esc(show.title)}</b>${show.venue ? `<span class="ssn-venue">${esc(show.venue)}</span>` : ''}`
    : '<span class="ssn-empty">아직 선택한 작품이 없어요. 위에서 작품을 검색해 골라 주세요.</span>';
}

/* ── 5색 히트맵 ─────────────────────────────────────────────────────── */
function sightHeatMarksFor(layout, seats, selectedSeatKey) {
  const marks = new Map();
  if (!layout || !Array.isArray(seats) || !seats.length) return marks;
  const idx = layoutIndex(layout);
  const norm = db.normSeatKey;
  const byNormLabel = new Map();
  const byNormKey = new Map();
  for (const key of idx.keys()) {
    const n = norm(seatLabel(layout, key));
    if (n) {
      if (!byNormLabel.has(n)) byNormLabel.set(n, []);
      byNormLabel.get(n).push(key);
    }
    const nk = norm(key);
    if (nk && !byNormKey.has(nk)) byNormKey.set(nk, key);
  }
  const assign = (seat, key) => {
    const prev = marks.get(key);
    if (prev && prev.count > (Number(seat.count) || 0)) return;
    marks.set(key, {
      kind: sightHeatClass(seat.avg),
      avg: Number(seat.avg) || 0,
      count: Number(seat.count) || 0,
      seatKey: seat.seatKey,
      seatLabel: seat.seatLabel || seatLabel(layout, key),
      selected: !!selectedSeatKey && seat.seatKey === selectedSeatKey,
    });
  };
  for (const seat of seats) {
    const keys = new Set();
    const nk = norm(seat.seatKey || '');
    if (nk) {
      if (byNormLabel.has(nk)) for (const k of byNormLabel.get(nk)) keys.add(k);
      if (byNormKey.has(nk)) keys.add(byNormKey.get(nk));
    }
    try {
      for (const k of seatKeysFor(layout, seat.seatLabel || '')) keys.add(k);
    } catch (_) { /* 좌석 문자열을 읽지 못하면 칩 목록으로만 보여 준다 */ }
    for (const k of keys) assign(seat, k);
  }
  return marks;
}

function renderSightMap() {
  const st = state.sight;
  const show = sightSelectedShow();
  const titleEl = $('#sightMapTitle');
  const metaEl = $('#sightMapMeta');
  const mapEl = $('#sightMap');
  if (!mapEl) return;
  if (!show) {
    if (titleEl) titleEl.textContent = '💺 좌석배치도 히트맵';
    if (metaEl) metaEl.textContent = '';
    mapEl.className = 'sight-map';
    mapEl.innerHTML = '<p class="sight-hint">작품을 선택하면 좌석별 평균 별점을 5색으로 칠한 좌석배치도를 보여 드려요.</p>';
    return;
  }
  const layout = layoutForVenue(show.venue, show.venueId);
  const seats = (st.summary && Array.isArray(st.summary.seats)) ? st.summary.seats : [];
  const total = (st.summary && Number(st.summary.total)) || 0;
  if (st.loading && !st.summaryLoaded) {
    if (titleEl) titleEl.textContent = '💺 좌석배치도 히트맵';
    if (metaEl) metaEl.textContent = '';
    mapEl.className = 'sight-map';
    mapEl.innerHTML = '<p class="sight-hint">시야 후기를 불러오는 중…</p>';
    return;
  }
  if (st.error && !st.summaryLoaded) {
    if (titleEl) titleEl.textContent = '💺 좌석배치도 히트맵';
    if (metaEl) metaEl.textContent = '';
    mapEl.className = 'sight-map';
    mapEl.innerHTML = `<p class="sight-hint">시야 후기를 불러오지 못했어요. ${esc(st.error)}</p><div><button type="button" class="btn soft sm" data-sight-retry>다시 시도</button></div>`;
    return;
  }
  if (layout) {
    const marks = sightHeatMarksFor(layout, seats, st.selectedSeatKey);
    if (titleEl) titleEl.textContent = `💺 ${layout.name || show.venue || '좌석'} 히트맵`;
    if (metaEl) metaEl.textContent = `후기 ${total}건 · 좌석 ${seats.length}곳`;
    const stage = (layout.curve || layout.grid) ? '' : '<div class="stage-bar" aria-hidden="true">STAGE (무대)</div>';
    const hint = total === 0
      ? '<p class="sight-hint">아직 이 작품의 시야 후기가 없어요. ＋ 후기 등록으로 첫 후기를 남겨 보세요.</p>'
      : '<p class="sight-hint">좌석 색이 평균 별점이에요. 후기가 있는 좌석을 누르면 그 좌석의 후기를 아래에 보여 드려요.</p>';
    mapEl.className = 'seatmap-body sight-map-body';
    mapEl.innerHTML = stage + seatMapHTML(layout, marks, { heat: true }) + hint;
    centerSeatScrollViews(mapEl);
    /* v3 · 15차 — 숨은 패널에서 그렸으면(다른 탭에서 renderAll) 가로 스크롤 중앙 정렬은 보일 때 다시 맞춘다 */
    sightMapRenderedVisible = !!(mapEl.offsetParent !== null);
    return;
  }
  /* 좌표 없는 공연장 — 공식 좌석배치도 이미지(확대 가능) */
  const maps = seatMapImagesOf(show);
  if (metaEl) metaEl.textContent = `후기 ${total}건 · 좌석 ${seats.length}곳`;
  if (maps.length) {
    const cur = maps.find((m) => m.id === st.imageMapId) || maps[0];
    if (titleEl) titleEl.textContent = `💺 ${show.venue || show.title} 좌석배치도`;
    const tabs = maps.length > 1
      ? `<div class="sm-tabs" role="tablist">${maps.map((m) => `<button type="button" class="sm-tab${m.id === cur.id ? ' is-on' : ''}" data-sight-img-tab="${esc(m.id)}" aria-pressed="${m.id === cur.id ? 'true' : 'false'}"><b>${esc(m.label)}</b></button>`).join('')}</div>`
      : '';
    const cap = [cur.sourceLabel || '', cur.note || ''].filter(Boolean).map(esc).join(' · ');
    mapEl.className = 'sight-map sight-map-image';
    mapEl.innerHTML = `${tabs}<figure class="sm-fig">
        <button type="button" class="sm-open" data-sight-map-open="${esc(cur.src)}" data-sight-map-label="${esc(`${show.title} ${cur.label || '좌석배치도'}`)}" title="크게 보기">
          <img src="${esc(cur.src)}" alt="${esc(`${show.title} ${cur.label || '좌석배치도'}`)}" loading="lazy" decoding="async">
          <span class="sm-zoom" aria-hidden="true">⤢ 크게 보기</span>
        </button>
        <figcaption class="sm-cap">${maps.length === 1 ? `<b>${esc(cur.label || '좌석배치도')}</b> ` : ''}${cap}</figcaption>
      </figure>
      <p class="sight-hint">이 공연장은 좌석 좌표 정보가 없어 공식 좌석배치도 이미지로 보여 드려요. 아래 ‘후기 있는 좌석’에서 좌석을 골라 후기를 볼 수 있어요.</p>`;
    return;
  }
  if (titleEl) titleEl.textContent = '💺 좌석배치도';
  mapEl.className = 'sight-map';
  mapEl.innerHTML = '<p class="sight-hint">이 작품은 등록된 좌석배치도가 없어요. 아래 좌석 목록과 전체 후기 게시판에서 후기를 볼 수 있어요.</p>';
}

/* ── 후기 있는 좌석 칩 목록 · 좌석 검색 ─────────────────────────────── */
function sightSeatMatchesFilter(seat, q) {
  if (!q) return true;
  const hay = `${seat.seatLabel || ''} ${seat.seatKey || ''}`.toLowerCase();
  return q.split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

function renderSightChips() {
  const st = state.sight;
  const el = $('#sightSeatChips');
  if (!el) return;
  if (!sightSelectedShow()) { el.innerHTML = '<p class="sight-hint">작품을 고르면 후기가 있는 좌석이 여기에 모여요.</p>'; return; }
  if (st.loading && !st.summaryLoaded) { el.innerHTML = '<p class="sight-hint">불러오는 중…</p>'; return; }
  if (st.error && !st.summaryLoaded) { el.innerHTML = '<p class="sight-hint">시야 후기를 불러오지 못했어요.</p>'; return; }
  const seats = (st.summary && Array.isArray(st.summary.seats)) ? st.summary.seats : [];
  if (!seats.length) { el.innerHTML = '<p class="sight-hint">아직 후기가 있는 좌석이 없어요.</p>'; return; }
  const q = String(st.seatFilter || '').trim().toLowerCase();
  const list = seats.filter((s) => sightSeatMatchesFilter(s, q)).slice()
    .sort((a, b) => (Number(b.count) || 0) - (Number(a.count) || 0)
      || String(a.seatLabel || a.seatKey).localeCompare(String(b.seatLabel || b.seatKey), 'ko'));
  if (!list.length) { el.innerHTML = `<p class="sight-hint">‘${esc(st.seatFilter)}’와 맞는 좌석이 없어요.</p>`; return; }
  el.innerHTML = list.map((s) => {
    const cls = sightHeatClass(s.avg);
    const on = !!st.selectedSeatKey && s.seatKey === st.selectedSeatKey;
    const label = s.seatLabel || s.seatKey;
    return `<button type="button" class="sight-seat-chip ${cls}${on ? ' is-selected' : ''}" data-sight-seat-key="${esc(s.seatKey)}" data-sight-seat-label="${esc(label)}" aria-pressed="${on ? 'true' : 'false'}"><i class="sight-dot ${cls}" aria-hidden="true"></i>${esc(label)} · ★${(Number(s.avg) || 0).toFixed(1)} (${Number(s.count) || 0})</button>`;
  }).join('');
}

/* ── 후기 게시판 ────────────────────────────────────────────────────── */
function sightMineInfoFor(rv) {
  if (!rv || !rv.id) return null;
  const map = sightStandaloneMap();
  const own = map[rv.id];
  if (own && own.editKey) return { kind: 'standalone', entry: own, editKey: String(own.editKey) };
  const rec = (state.records || []).find((r) => r && r.sightReviewId === rv.id && String(r.sightEditKey || '').trim());
  if (rec) return { kind: 'record', record: rec, editKey: String(rec.sightEditKey).trim() };
  return null;
}

function sightAvgOfReview(rv) {
  const v = Number(rv && rv.avg);
  if (Number.isFinite(v) && v > 0) return v;
  const s = (Number(rv && rv.starSight) || 0) + (Number(rv && rv.starSeat) || 0) + (Number(rv && rv.starSound) || 0);
  return Math.round((s / 3) * 10) / 10;
}

function sightReviewCardHTML(rv) {
  const mine = sightMineInfoFor(rv);
  const memo = String(rv.memo || '');
  const avg = sightAvgOfReview(rv);
  const badge = rv.watchedBadge ? `<span class="src-badge">[${esc(rv.watchedBadge)}]</span>` : '';
  const when = sightFmtDateTime(rv.createdAt);
  return `<article class="sight-review-card${mine ? ' is-mine' : ''}" data-sight-review-id="${esc(rv.id)}">
      <div class="src-head">
        <span class="src-anon">${esc(rv.anonName || '익명')}</span>
        ${badge}
        ${when ? `<span class="src-time">${esc(when)}</span>` : ''}
        ${mine ? '<span class="src-mine">내 후기</span>' : ''}
      </div>
      <div class="src-seat">💺 ${esc(rv.seatLabel || rv.seatKey || '좌석 미상')}</div>
      <div class="src-stars"><b>★${avg.toFixed(1)}</b> · 시야 ${Number(rv.starSight) || 0} · 좌석 ${Number(rv.starSeat) || 0} · 음향 ${Number(rv.starSound) || 0}</div>
      ${memo ? `<div class="src-memo-wrap"><div class="src-memo is-clamped" data-sight-memo>${esc(memo)}</div><button type="button" class="src-more" data-sight-more aria-expanded="false" hidden>더보기</button></div>` : ''}
      ${sightCardPhotosHTML(rv)}
      ${mine ? `<div class="src-actions">
          <button type="button" class="btn soft sm" data-sight-edit="${esc(rv.id)}">수정</button>
          <button type="button" class="btn ghost sm" data-sight-del="${esc(rv.id)}">삭제</button>
        </div>` : ''}
    </article>`;
}

/* v3 · 39차 — 게시판 후기 카드의 사진 영역.
   목록 응답에는 photoCount 만 오므로, `📷 사진 N장 보기`를 눌렀을 때만 GET /sight/reviews/:id/photos 로 불러온다. */
function sightCardPhotosHTML(rv) {
  const id = String((rv && rv.id) || '');
  const count = Number(rv && rv.photoCount) || 0;
  if (!id || count <= 0) return '';
  const stt = sightBoardPhotoState.get(id) || {};
  if (!stt.open) {
    return `<div class="src-photos" data-src-photos="${esc(id)}"><button type="button" class="src-photo-btn" data-sight-photos="${esc(id)}" aria-expanded="false">📷 사진 ${count}장 보기</button></div>`;
  }
  if (stt.loading) {
    return `<div class="src-photos is-open" data-src-photos="${esc(id)}"><button type="button" class="src-photo-btn" data-sight-photos="${esc(id)}" aria-expanded="true" disabled>📷 사진 불러오는 중…</button></div>`;
  }
  if (stt.error) {
    return `<div class="src-photos is-open" data-src-photos="${esc(id)}"><p class="src-photo-err">${esc(stt.error)}</p><button type="button" class="src-photo-btn" data-sight-photos="${esc(id)}" data-sight-photos-retry="1">🔄 다시 불러오기</button></div>`;
  }
  const photos = Array.isArray(stt.photos) ? stt.photos : [];
  if (!photos.length) {
    return `<div class="src-photos is-open" data-src-photos="${esc(id)}"><p class="src-photo-err">올라온 사진이 없어요.</p><button type="button" class="src-photo-btn" data-sight-photos="${esc(id)}" aria-expanded="true">📷 사진 ${count}장 보기</button></div>`;
  }
  return `<div class="src-photos is-open" data-src-photos="${esc(id)}">
      <div class="src-photo-strip">
        ${photos.map((p, i) => `<button type="button" class="src-photo-thumb" data-sight-photo-open="${esc(id)}" data-sight-photo-idx="${i}" aria-label="시야 사진 ${i + 1} 크게 보기"><img src="${esc(p.dataUrl)}" alt="시야 사진 ${i + 1}" loading="lazy"></button>`).join('')}
      </div>
      <button type="button" class="src-photo-close" data-sight-photos-close="${esc(id)}">사진 접기</button>
    </div>`;
}

function sightPatchBoardPhotos(id) {
  const listEl = $('#sightReviews');
  const rv = (state.sight.reviews || []).find((x) => x && x.id === id);
  if (!listEl || !rv) return;
  const cur = Array.from(listEl.querySelectorAll('[data-src-photos]')).find((el) => el.dataset.srcPhotos === id);
  if (!cur) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = sightCardPhotosHTML(rv);
  if (tmp.firstElementChild) cur.replaceWith(tmp.firstElementChild);
}

async function sightToggleBoardPhotos(id, { force = false } = {}) {
  const rv = (state.sight.reviews || []).find((x) => x && x.id === id);
  if (!rv) return;
  const cur = sightBoardPhotoState.get(id) || {};
  if (cur.open && !force) {
    sightBoardPhotoState.set(id, { ...cur, open: false });
    sightPatchBoardPhotos(id);
    return;
  }
  sightBoardPhotoState.set(id, { ...cur, open: true, loading: true, error: '' });
  sightPatchBoardPhotos(id);
  try {
    const photos = await sightFetchPhotos(id, { force: !!force });
    sightBoardPhotoState.set(id, { open: true, loading: false, error: '', photos });
  } catch (err) {
    sightBoardPhotoState.set(id, { open: true, loading: false, error: (err && err.message) || '사진을 불러오지 못했어요.', photos: [] });
  }
  sightPatchBoardPhotos(id);
}

/* 메모가 실제로 3줄을 넘으면 `더보기` 버튼을 드러낸다 */
function sightApplyMemoClamps(root) {
  $$('.src-memo-wrap', root).forEach((wrap) => {
    const memo = wrap.querySelector('.src-memo');
    const btn = wrap.querySelector('[data-sight-more]');
    if (!memo || !btn) return;
    const over = memo.scrollHeight > memo.clientHeight + 2;
    btn.hidden = !over;
    if (!over) memo.classList.remove('is-clamped');
  });
}

function renderSightBoard() {
  const st = state.sight;
  const titleEl = $('#sightBoardTitle');
  const countEl = $('#sightBoardCount');
  const allBtn = $('#btnSightAll');
  const listEl = $('#sightReviews');
  const pagerEl = $('#sightPager');
  if (!listEl) return;
  const show = sightSelectedShow();
  const seatLabel = st.selectedSeatKey ? (st.selectedSeatLabel || st.selectedSeatKey) : '';
  if (titleEl) titleEl.textContent = seatLabel ? `💺 ${seatLabel} 후기` : '전체 후기';
  if (countEl) countEl.textContent = st.reviewsLoaded ? `총 ${st.reviewTotal}개` : '';
  if (allBtn) allBtn.hidden = !st.selectedSeatKey;
  if (!show) {
    listEl.innerHTML = '<p class="sight-hint">작품을 고르면 시야 후기가 여기에 보여요.</p>';
    if (pagerEl) pagerEl.innerHTML = '';
    return;
  }
  if (st.reviewsLoading && !st.reviewsLoaded) {
    listEl.innerHTML = '<p class="sight-hint">후기를 불러오는 중…</p>';
    if (pagerEl) pagerEl.innerHTML = '';
    return;
  }
  if (st.reviewsError) {
    listEl.innerHTML = `<p class="sight-hint">후기를 불러오지 못했어요. ${esc(st.reviewsError)}</p><div><button type="button" class="btn soft sm" data-sight-retry-reviews>다시 시도</button></div>`;
    if (pagerEl) pagerEl.innerHTML = '';
    return;
  }
  const items = st.reviews || [];
  if (!st.reviewsLoaded) {
    listEl.innerHTML = '<p class="sight-hint">후기를 불러오는 중…</p>';
    if (pagerEl) pagerEl.innerHTML = '';
    return;
  }
  if (!items.length) {
    listEl.innerHTML = `<p class="sight-hint">${st.selectedSeatKey ? '이 좌석에는 아직 시야 후기가 없어요.' : '아직 등록된 시야 후기가 없어요.'} ＋ 후기 등록으로 첫 후기를 남겨 보세요.</p>`;
  } else {
    listEl.innerHTML = items.map(sightReviewCardHTML).join('');
    sightApplyMemoClamps(listEl);
  }
  if (pagerEl) {
    if (!st.reviewTotal) { pagerEl.innerHTML = ''; }
    else {
      const cur = Math.min(Math.max(1, st.page), st.totalPages);
      pagerEl.innerHTML = `<button type="button" class="btn ghost sm" data-sight-page="prev" ${cur <= 1 ? 'disabled' : ''}>‹ 이전</button>
        <span class="sight-page-info" data-sight-page-info>${cur} / ${st.totalPages}</span>
        <button type="button" class="btn ghost sm" data-sight-page="next" ${cur >= st.totalPages ? 'disabled' : ''}>다음 ›</button>`;
    }
  }
}

function renderSightPanel() {
  if (!$('#panel-sight')) return;
  renderSightNow();
  renderSightOptions();
  renderSightMap();
  renderSightChips();
  renderSightBoard();
  sightRenderedSig = sightPanelSignature();
}

/* v3 · 15차 — 지금 시야 패널이 어떤 데이터로 그려져 있는지 서명.
   60초 캐시 적중으로 같은 작품·좌석·페이지에 돌아왔을 때 "이미 같은 데이터로 그려 둔 패널"이면
   무거운 히트맵 DOM을 다시 만들지 않고 그대로 보여 준다(0ms). 데이터가 조금이라도 달라졌으면 다시 그린다. */
let sightRenderedSig = '';
let sightMapRenderedVisible = true;
function sightPanelSignature() {
  const st = state.sight;
  let standaloneKeys = '';
  try { standaloneKeys = Object.keys(sightStandaloneMap()).sort().join(','); } catch (_) { standaloneKeys = ''; }
  return JSON.stringify([
    st.showId, !!st.summaryLoaded, !!st.loading, st.error || '',
    st.summary ? [st.summary.total, st.summary.seats] : null,
    st.selectedSeatKey || '', st.selectedSeatLabel || '', st.page,
    !!st.reviewsLoaded, !!st.reviewsLoading, st.reviewsError || '', st.reviewTotal, st.totalPages, st.reviews,
    st.seatFilter || '', !!st.optionsOpen, st.searchQuery || '', st.imageMapId || '',
    state.records.length, standaloneKeys,
  ]);
}

/* ── 데이터 불러오기 ────────────────────────────────────────────────── */
let sightSummarySeq = 0;
let sightReviewsSeq = 0;

function sightApplySummary(st, data) {
  st.summary = { seats: Array.isArray(data && data.seats) ? data.seats : [], total: Number(data && data.total) || 0 };
  st.summaryLoaded = true;
  st.error = '';
}

function sightApplyReviews(st, data) {
  st.reviews = Array.isArray(data && data.items) ? data.items : [];
  st.reviewTotal = Number(data && data.total) || 0;
  st.totalPages = Math.max(1, Number(data && data.totalPages) || 1);
  st.page = Math.max(1, Number(data && data.page) || 1);
  st.reviewsLoaded = true;
  st.reviewsError = '';
}

/* summary·reviews 요청 한 건 — 캐시 적중이면 네트워크 없이 즉시 반환하고, 받은 값은 캐시에 적립한다 */
async function sightRequestSummary(showId, force = false) {
  if (!force) {
    const cached = sightCacheGetSummary(showId);
    if (cached) return { ok: true, cached: true, data: cached };
  }
  const res = await sightFetch(`/sight/summary?showId=${encodeURIComponent(showId)}`);
  if (!res.ok || !res.data || !res.data.ok) throw new Error((res.data && res.data.error) || `HTTP ${res.status}`);
  const seats = Array.isArray(res.data.seats) ? res.data.seats : [];
  const data = { seats, total: Number(res.data.total) || 0 };
  sightCacheSetSummary(showId, data);
  return { ok: true, cached: false, data };
}

async function sightRequestReviews(showId, seatKey, page, force = false) {
  if (!force) {
    const cached = sightCacheGetReviews(showId, seatKey, page);
    if (cached) return { ok: true, cached: true, data: cached };
  }
  const params = new URLSearchParams();
  params.set('showId', showId);
  if (seatKey) params.set('seatKey', seatKey);
  params.set('page', String(page));
  params.set('limit', String(SIGHT_PAGE_LIMIT));
  const res = await sightFetch(`/sight/reviews?${params.toString()}`);
  if (!res.ok || !res.data || !res.data.ok) throw new Error((res.data && res.data.error) || `HTTP ${res.status}`);
  const data = {
    items: Array.isArray(res.data.items) ? res.data.items : [],
    total: Number(res.data.total) || 0,
    totalPages: Math.max(1, Number(res.data.totalPages) || 1),
    page: Math.max(1, Number(res.data.page) || 1),
  };
  sightCacheSetReviews(showId, seatKey, page, data);
  return { ok: true, cached: false, data };
}

async function sightLoadReviews({ keepPage = false, force = false } = {}) {
  const show = sightSelectedShow();
  const st = state.sight;
  if (!show) { renderSightBoard(); return; }
  const showId = show.id;
  const token = ++sightReviewsSeq;
  if (!keepPage) st.page = 1;
  const seatKey = st.selectedSeatKey || '';
  const page = Math.max(1, Number(st.page) || 1);
  /* 60초 캐시 적중 — 네트워크 없이 즉시 게시판 렌더 */
  if (!force) {
    const cached = sightCacheGetReviews(showId, seatKey, page);
    if (cached) {
      sightApplyReviews(st, cached);
      st.reviewsLoading = false;
      renderSightBoard();
      sightRenderedSig = sightPanelSignature();
      return;
    }
  }
  st.reviewsLoading = true;
  st.reviewsError = '';
  renderSightBoard();
  try {
    const out = await sightRequestReviews(showId, seatKey, page, force);
    if (token !== sightReviewsSeq || st.showId !== showId) return;
    sightApplyReviews(st, out.data);
  } catch (err) {
    if (token !== sightReviewsSeq || st.showId !== showId) return;
    st.reviewsError = (err && err.message) || '후기를 불러오지 못했어요.';
    if (!st.reviewsLoaded) { st.reviews = []; st.reviewTotal = 0; st.totalPages = 1; }
  } finally {
    if (token === sightReviewsSeq && st.showId === showId) {
      st.reviewsLoading = false;
      renderSightBoard();
      sightRenderedSig = sightPanelSignature();
    }
  }
}

async function sightLoadShow({ selectSeatKey = '', selectSeatLabel = '', keepPage = false, force = false } = {}) {
  const show = sightSelectedShow();
  const st = state.sight;
  if (!show) { renderSightPanel(); return; }
  const showId = show.id;
  if (!keepPage) st.page = 1;
  const startSeatKey = st.selectedSeatKey || '';
  const wantSeatKey = selectSeatKey || startSeatKey;
  const startPage = Math.max(1, Number(st.page) || 1);

  /* 60초 캐시 적중 — summary·reviews가 모두 있으면 네트워크 없이 즉시 렌더(0ms) */
  if (!force) {
    const cachedSummary = sightCacheGetSummary(showId);
    const cachedReviews = sightCacheGetReviews(showId, wantSeatKey, startPage);
    if (cachedSummary && cachedReviews) {
      sightSummarySeq += 1;
      sightReviewsSeq += 1;
      st.loading = false;
      sightApplySummary(st, cachedSummary);
      if (selectSeatKey) {
        const hit = st.summary.seats.find((s) => s.seatKey === selectSeatKey);
        if (hit) {
          st.selectedSeatKey = hit.seatKey;
          st.selectedSeatLabel = selectSeatLabel || hit.seatLabel || hit.seatKey;
        }
      }
      st.reviewsLoading = false;
      sightApplyReviews(st, cachedReviews);
      /* 이미 같은 데이터로 그려 둔 패널이면 DOM을 그대로 보여 준다(0ms) — 달라졌으면 다시 그린다 */
      if (sightPanelSignature() !== sightRenderedSig) {
        renderSightPanel();
      } else if (!sightMapRenderedVisible) {
        /* 숨은 채로 그려 둔 패널이었다: 내용은 최신이므로 보이는 지금 스크롤 중앙만 다시 맞춘다 */
        centerSeatScrollViews($('#sightMap'));
        sightMapRenderedVisible = true;
      }
      return;
    }
  }

  const token = ++sightSummarySeq;
  const reviewToken = ++sightReviewsSeq;
  st.loading = true;
  st.error = '';
  st.reviewsLoading = true;
  st.reviewsError = '';
  renderSightPanel();

  /* v3 · 15차 — summary와 reviews를 선택된 showId가 정해진 즉시 동시에 출발(병렬).
     정상 케이스에선 두 요청이 함께 끝나 왕복 1번으로 끝난다. */
  const [summarySettled, reviewsSettled] = await Promise.allSettled([
    sightRequestSummary(showId, force),
    sightRequestReviews(showId, wantSeatKey, startPage, force),
  ]);
  if (token !== sightSummarySeq || st.showId !== showId) return;

  let summaryOk = false;
  if (summarySettled.status === 'fulfilled' && summarySettled.value && summarySettled.value.ok) {
    sightApplySummary(st, summarySettled.value.data);
    summaryOk = true;
  } else {
    const err = summarySettled.status === 'rejected' ? summarySettled.reason : null;
    st.error = (err && err.message) || '시야 후기 서버에 닿지 못했어요.';
    if (!st.summaryLoaded) st.summary = { seats: [], total: 0 };
  }
  st.loading = false;

  /* summary 응답으로 좌석 선택을 검증 — 선택이 목록에서 사라졌을 때만 해제하고 후기를 한 번 재조회 */
  const seats = st.summary.seats;
  let seatChanged = false;
  if (summaryOk) {
    const hit = selectSeatKey ? seats.find((s) => s.seatKey === selectSeatKey) : null;
    if (selectSeatKey && hit) {
      const nextLabel = selectSeatLabel || hit.seatLabel || hit.seatKey;
      seatChanged = st.selectedSeatKey !== hit.seatKey || st.selectedSeatLabel !== nextLabel;
      st.selectedSeatKey = hit.seatKey;
      st.selectedSeatLabel = nextLabel;
    } else if (st.selectedSeatKey && !seats.some((s) => s.seatKey === st.selectedSeatKey)) {
      st.selectedSeatKey = '';
      st.selectedSeatLabel = '';
      seatChanged = true;
    }
  }
  renderSightMap();
  renderSightChips();

  if (seatChanged) {
    await sightLoadReviews({ keepPage });
    return;
  }
  if (reviewToken !== sightReviewsSeq) return;

  if (reviewsSettled.status === 'fulfilled' && reviewsSettled.value && reviewsSettled.value.ok) {
    sightApplyReviews(st, reviewsSettled.value.data);
  } else {
    const err = reviewsSettled.status === 'rejected' ? reviewsSettled.reason : null;
    st.reviewsError = (err && err.message) || '후기를 불러오지 못했어요.';
    if (!st.reviewsLoaded) { st.reviews = []; st.reviewTotal = 0; st.totalPages = 1; }
  }
  st.reviewsLoading = false;
  renderSightBoard();
  sightRenderedSig = sightPanelSignature();
}

function sightSelectShow(showId) {
  const show = showById(showId);
  if (!show) return;
  const st = state.sight;
  st.showId = show.id;
  st.summary = null;
  st.summaryLoaded = false;
  st.error = '';
  st.selectedSeatKey = '';
  st.selectedSeatLabel = '';
  st.reviews = [];
  st.reviewTotal = 0;
  st.totalPages = 1;
  st.reviewsLoaded = false;
  st.page = 1;
  st.seatFilter = '';
  st.imageMapId = '';
  st.optionsOpen = false;
  st.searchQuery = '';
  const input = $('#sightShowInput');
  if (input) input.value = '';
  const filter = $('#sightSeatFilter');
  if (filter) filter.value = '';
  renderSightPanel();
  sightLoadShow();
}

/* v3 · 40차 — 좌석 번호를 누르면 후기가 바뀐 뒤 그 후기 칸(게시판 카드)으로 부드럽게 스크롤한다.
   상단 고정 바(.topbar) 높이를 빼서 제목이 가려지지 않게 하고, 후기 칸을 1초 남짓 은은하게 강조한다.
   선택 해제(같은 좌석 다시 누르기 · 전체 보기)일 때는 스크롤하지 않는다. */
let sightScrollSeq = 0;

function sightBoardEl() {
  return document.querySelector('#panel-sight .sight-board-card');
}

function sightTopbarHeight() {
  const bar = document.querySelector('.topbar');
  const h = bar ? bar.getBoundingClientRect().height : 0;
  return Math.ceil(Number(h) || 0);
}

function sightRevealBoard(seq) {
  /* 좌표 없는 공연장은 좌석배치도 이미지가 늦게 뜨면 후기 칸 위치가 내려가므로 최대 0.7초만 기다린다 */
  const imgs = Array.from(document.querySelectorAll('#sightMap img'));
  const pending = imgs.filter((img) => !img.complete).map((img) => new Promise((resolve) => {
    img.addEventListener('load', resolve, { once: true });
    img.addEventListener('error', resolve, { once: true });
  }));
  const wait = pending.length
    ? Promise.race([Promise.all(pending), new Promise((resolve) => setTimeout(resolve, 700))])
    : Promise.resolve();
  wait.then(() => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (seq !== sightScrollSeq) return;
      const board = sightBoardEl();
      if (!board) return;
      const top = board.getBoundingClientRect().top + window.scrollY - sightTopbarHeight() - 10;
      const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      window.scrollTo({ top: Math.max(0, Math.round(top)), behavior: reduce ? 'auto' : 'smooth' });
      board.classList.remove('sight-board-flash');
      void board.offsetWidth;
      board.classList.add('sight-board-flash');
      window.setTimeout(() => board.classList.remove('sight-board-flash'), 1150);
    }));
  });
}

async function sightSelectSeat(seatKey, seatLabel) {
  const st = state.sight;
  if (!seatKey) return;
  const seq = ++sightScrollSeq;
  if (st.selectedSeatKey === seatKey) {
    /* 이미 선택된 좌석을 다시 누르면 선택 해제(전체 후기) — 이때는 스크롤하지 않는다 */
    st.selectedSeatKey = '';
    st.selectedSeatLabel = '';
    st.page = 1;
    renderSightPanel();
    await sightLoadReviews();
    return;
  }
  st.selectedSeatKey = seatKey;
  st.selectedSeatLabel = seatLabel || seatKey;
  st.page = 1;
  renderSightPanel();
  await sightLoadReviews();
  if (seq !== sightScrollSeq) return;
  sightRevealBoard(seq);
}

async function sightGoPage(dir) {
  const st = state.sight;
  const next = dir === 'next' ? st.page + 1 : st.page - 1;
  if (next < 1 || next > st.totalPages) return;
  st.page = next;
  await sightLoadReviews({ keepPage: true });
  const titleEl = $('#sightBoardTitle');
  if (titleEl) { try { titleEl.scrollIntoView({ block: 'start' }); } catch (_) { /* noop */ } }
}

function sightEnterTab({ force = false } = {}) {
  const st = state.sight;
  if (!st.showId) {
    const recs = sightRecommendedShows();
    if (recs.length) st.showId = recs[0].show.id;
  }
  if (!st.showId) { renderSightPanel(); return; }
  /* v3 · 15차 — sightLoadShow가 패널 렌더까지 한 번에 맡는다(캐시 적중이면 즉시 1회, 아니면 로딩 표시 1회).
     이전처럼 renderSightPanel() 뒤에 sightLoadShow()가 또 그리는 중복 렌더를 없앴다. */
  return sightLoadShow({ keepPage: true, force });
}

/* ── ＋ 후기 등록 / 내 후기 수정·삭제 (단독 등록) ────────────────────── */
function renderSightStarRow(key, label, val) {
  const v = reviewStarOf(val);
  const items = [1, 2, 3, 4, 5].map((n) => `<button type="button" class="rv-star${n <= v ? ' on' : ''}" data-sf-star="${key}:${n}" aria-label="${label} ${n}점" aria-pressed="${n <= v ? 'true' : 'false'}">★</button>`).join('');
  return `<div class="rv-row" data-sf-row="${key}"><span class="rv-label">${label}</span><span class="rv-stars">${items}</span></div>`;
}

function openSightStandaloneModal({ review = null } = {}) {
  const editing = !!review;
  let show = null;
  if (editing) {
    show = showById(review.showId) || sightSelectedShow()
      || { id: review.showId, title: review.showTitle || '', venue: '', venueId: '' };
  } else {
    show = sightSelectedShow();
  }
  if (!show || !show.id) { toast('작품을 먼저 선택해 주세요.', '🔭'); return; }
  const draft = {
    showId: show.id,
    showTitle: show.title || (editing ? review.showTitle : '') || '',
    venueId: show.venueId || '',
    seatLabel: editing ? String(review.seatLabel || '') : '',
    stars: {
      sight: editing ? reviewStarOf(review.starSight) : 0,
      seat: editing ? reviewStarOf(review.starSeat) : 0,
      sound: editing ? reviewStarOf(review.starSound) : 0,
    },
    memo: editing ? String(review.memo || '').slice(0, REVIEW_MAX) : '',
    /* v3 · 39차 — 시야 사진(최대 3장). 수정이면 열 때 서버 사진을 불러와 채운다 */
    photos: [],
    photosOrig: [],
    photosFetched: !editing,
    photosTouched: false,
  };
  const body = `<div class="sight-form" data-sight-form>
      <div class="sf-show"><span class="sf-show-label">작품</span><b data-sf-show-title>${esc(draft.showTitle)}</b>${show.venue ? `<small>${esc(show.venue)}</small>` : ''}</div>
      <div class="field">
        <label for="sfSeat">좌석</label>
        <input type="text" id="sfSeat" data-sf-seat maxlength="120" placeholder="예: 1층 A열 1번" value="${esc(draft.seatLabel)}" autocomplete="off">
      </div>
      <div class="sf-stars" role="group" aria-label="시야 후기 별점">
        ${renderSightStarRow('sight', '시야', draft.stars.sight)}
        ${renderSightStarRow('seat', '좌석', draft.stars.seat)}
        ${renderSightStarRow('sound', '음향', draft.stars.sound)}
      </div>
      <div class="field">
        <label for="sfMemo">시야 메모</label>
        <textarea id="sfMemo" data-sf-memo maxlength="${REVIEW_MAX}" placeholder="무대가 잘 보이는지, 시야 각도, 좌석 편안함…">${esc(draft.memo)}</textarea>
        <div class="rv-count" data-sf-count>${draft.memo.length.toLocaleString('ko-KR')} / ${REVIEW_MAX.toLocaleString('ko-KR')}자</div>
      </div>
      ${sightPhotoEditorHTML(draft.photos)}
      <p class="ocr-status err" data-sf-error hidden></p>
    </div>`;
  const foot = `<button type="button" class="btn ghost" data-sf-cancel>취소</button><button type="button" class="btn primary" data-sf-save>${editing ? '수정' : '등록'}</button>`;
  openModal({
    title: editing ? '🔭 시야 후기 수정' : '🔭 시야 후기 등록',
    body,
    foot,
    onMount: ({ bodyEl, footEl }) => {
      const errorEl = bodyEl.querySelector('[data-sf-error]');
      const showErr = (msg) => { errorEl.textContent = msg || ''; errorEl.hidden = !msg; };
      const photoEditorEl = () => bodyEl.querySelector('[data-sfp]');
      const renderPhotos = (msgText = '', isErr = true) => {
        const fresh = sightPhotoEditorReplace(photoEditorEl(), draft.photos);
        if (fresh && msgText) sightPhotoMsg(fresh, msgText, isErr);
        return fresh;
      };
      const loadPhotos = async () => {
        const cur = photoEditorEl();
        if (cur) sightPhotoMsg(cur, '사진 불러오는 중…', false);
        try {
          const list = await sightFetchPhotos(review.id);
          const urls = sightPhotoListClean(list.map((p) => p.dataUrl));
          draft.photos = urls;
          draft.photosOrig = urls.slice();
          draft.photosFetched = true;
          renderPhotos();
        } catch (_) {
          renderPhotos('사진을 불러오지 못했어요. 사진은 그대로 두고 수정할 수 있어요.', true);
        }
      };
      if (editing) loadPhotos();
      const handlePick = async (files) => {
        const cur = photoEditorEl();
        if (cur) {
          const b = cur.querySelector('[data-sfp-add]');
          if (b) b.disabled = true;
          sightPhotoMsg(cur, '사진을 압축하는 중…', false);
        }
        let out;
        try { out = await sightAddPhotoFiles(files, draft.photos); }
        catch (_) { out = { photos: sightPhotoListClean(draft.photos), added: 0, skipped: 0, error: '사진을 압축하지 못했어요. 다른 사진으로 시도해 주세요.' }; }
        if (out.added > 0) {
          draft.photos = sightPhotoListClean(out.photos);
          draft.photosTouched = !sightPhotosSame(draft.photos, draft.photosOrig);
        }
        if (out.error) { renderPhotos(out.error, true); toast(out.error, '⚠️'); }
        else if (out.added > 0) renderPhotos(`사진 ${out.added}장을 첨부했어요.`, false);
        else renderPhotos();
      };
      bodyEl.addEventListener('click', (ev) => {
        const sfpAdd = ev.target.closest('[data-sfp-add]');
        if (sfpAdd) {
          ev.preventDefault();
          const inp = bodyEl.querySelector('[data-sfp-input]');
          if (inp) { inp.value = ''; inp.click(); }
          return;
        }
        const sfpDel = ev.target.closest('[data-sfp-del]');
        if (sfpDel) {
          ev.preventDefault();
          const i = Number(sfpDel.dataset.sfpDel) || 0;
          draft.photos = sightPhotoListClean(draft.photos).filter((_, idx) => idx !== i);
          draft.photosTouched = !sightPhotosSame(draft.photos, draft.photosOrig);
          renderPhotos();
          return;
        }
        const sfpPrev = ev.target.closest('[data-sfp-preview]');
        if (sfpPrev) {
          ev.preventDefault();
          openSightPhotoGallery(draft.photos, Number(sfpPrev.dataset.sfpPreview) || 0, '시야 사진');
          return;
        }
        const star = ev.target.closest('[data-sf-star]');
        if (!star) return;
        const parts = String(star.dataset.sfStar || '').split(':');
        const k = parts[0];
        const n = Number(parts[1]) || 0;
        if (!k) return;
        draft.stars[k] = n;
        bodyEl.querySelectorAll(`[data-sf-star^="${k}:"]`).forEach((b) => {
          const v = Number(String(b.dataset.sfStar || '').split(':')[1]) || 0;
          b.classList.toggle('on', v <= n);
          b.setAttribute('aria-pressed', v <= n ? 'true' : 'false');
        });
        showErr('');
      });
      bodyEl.addEventListener('change', (ev) => {
        const t = ev.target;
        if (!t || !t.matches || !t.matches('[data-sfp-input]')) return;
        const files = t.files ? Array.from(t.files) : [];
        if (files.length) handlePick(files);
      });
      const memoEl = bodyEl.querySelector('[data-sf-memo]');
      const countEl = bodyEl.querySelector('[data-sf-count]');
      memoEl.addEventListener('input', () => {
        draft.memo = String(memoEl.value || '').slice(0, REVIEW_MAX);
        countEl.textContent = `${draft.memo.length.toLocaleString('ko-KR')} / ${REVIEW_MAX.toLocaleString('ko-KR')}자`;
      });
      footEl.querySelector('[data-sf-cancel]').addEventListener('click', closeModal);
      const saveBtn = footEl.querySelector('[data-sf-save]');
      saveBtn.addEventListener('click', async () => {
        const seatEl = bodyEl.querySelector('[data-sf-seat]');
        const seatLabel = String(seatEl.value || '').replace(/\s+/g, ' ').trim().slice(0, 120);
        const seatKey = db.normSeatKey(seatLabel).slice(0, 160);
        if (!seatLabel || !seatKey) { showErr('좌석을 입력해 주세요. 예: 1층 A열 1번'); seatEl.focus(); return; }
        const sSight = reviewStarOf(draft.stars.sight);
        const sSeat = reviewStarOf(draft.stars.seat);
        const sSound = reviewStarOf(draft.stars.sound);
        if (!sSight || !sSeat || !sSound) { showErr('시야·좌석·음향 별점을 모두 선택해 주세요.'); return; }
        const memo = String(memoEl.value || '').slice(0, REVIEW_MAX);
        saveBtn.disabled = true;
        showErr('');
        try {
          if (editing) {
            await sightStandaloneUpdate(review, {
              seatKey, seatLabel, starSight: sSight, starSeat: sSeat, starSound: sSound, memo,
              photos: draft.photos, photosTouched: draft.photosTouched, photosFetched: draft.photosFetched,
            });
          } else {
            await sightStandaloneCreate({
              showId: draft.showId, showTitle: draft.showTitle, venueId: draft.venueId,
              seatKey, seatLabel, starSight: sSight, starSeat: sSeat, starSound: sSound, memo,
              photos: draft.photos,
            });
          }
          closeModal();
        } catch (err) {
          showErr((err && err.message) || '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
        } finally {
          saveBtn.disabled = false;
        }
      });
    },
  });
}

async function sightStandaloneCreate({ showId, showTitle, venueId, seatKey, seatLabel, starSight, starSeat, starSound, memo, photos = [] }) {
  const editKey = sightNewEditKey();
  const photoList = sightPhotoListClean(photos);
  const payload = {
    showId, showTitle, venueId: venueId || '', seatKey, seatLabel,
    starSight, starSeat, starSound, memo, watchedBadge: null, editKey,
    photos: photoList,
  };
  let res;
  try {
    res = await sightFetch('/sight/reviews', { method: 'POST', payload, editKey });
  } catch (_) {
    throw new Error('시야 후기 서버에 닿지 못했어요. 잠시 뒤 다시 시도해 주세요.');
  }
  if (!res.ok || !res.data || !res.data.ok) {
    throw new Error((res.data && res.data.error) || `등록하지 못했어요 (HTTP ${res.status})`);
  }
  const id = String(res.data.id || '');
  const entry = {
    id, editKey, showId, showTitle, seatKey, seatLabel,
    anonName: String(res.data.anonName || ''), seq: Number(res.data.seq) || 0,
    photoCount: Number(res.data.photoCount) || photoList.length,
    createdAt: String(res.data.createdAt || new Date().toISOString()),
    updatedAt: new Date().toISOString(),
  };
  const map = sightStandaloneMap();
  map[id] = entry;
  await sightStandaloneSet(map);
  sightPhotoCacheSet(id, photoList);
  sightBoardPhotoState.delete(id);
  sightCacheInvalidate(showId);
  toast(`시야 후기를 등록했어요${entry.anonName ? ` · ${entry.anonName}` : ''}`, '🔭');
  if (state.sight.showId !== showId) {
    state.sight.showId = showId;
    state.sight.optionsOpen = false;
  }
  await sightLoadShow({ selectSeatKey: seatKey, selectSeatLabel: seatLabel });
  return entry;
}

async function sightStandaloneUpdate(review, { seatKey, seatLabel, starSight, starSeat, starSound, memo, photos = [], photosTouched = false, photosFetched = false }) {
  const mine = sightMineInfoFor(review);
  if (!mine || !mine.editKey) throw new Error('이 후기의 수정 키를 찾지 못했어요.');
  const id = String(review.id);
  const photoList = sightPhotoListClean(photos);
  const payload = { starSight, starSeat, starSound, memo, seatKey, seatLabel };
  /* v3 · 39차 — 사진을 바꿨을 때만 photos 를 실어 교체(`[]`면 서버 사진 전체 삭제). 생략이면 기존 사진 유지 */
  if (photosTouched) payload.photos = photoList;
  let res;
  try {
    res = await sightFetch(`/sight/reviews/${encodeURIComponent(id)}`, { method: 'PUT', payload, editKey: mine.editKey });
  } catch (_) {
    throw new Error('시야 후기 서버에 닿지 못했어요. 잠시 뒤 다시 시도해 주세요.');
  }
  if (!res.ok || !res.data || !res.data.ok) {
    if (res.status === 404) throw new Error('이미 지워진 후기예요.');
    throw new Error((res.data && res.data.error) || `수정하지 못했어요 (HTTP ${res.status})`);
  }
  sightCacheInvalidate(review.showId || state.sight.showId);
  if (photosTouched || photosFetched) sightPhotoCacheSet(id, photoList);
  if (photosTouched) sightBoardPhotoState.delete(id);
  if (mine.kind === 'standalone') {
    const map = sightStandaloneMap();
    if (map[id]) {
      map[id] = {
        ...map[id], seatKey, seatLabel,
        photoCount: Number(res.data.photoCount) || (photosTouched ? photoList.length : (Number(map[id].photoCount) || 0)),
        updatedAt: new Date().toISOString(),
      };
      await sightStandaloneSet(map);
    }
  } else if (mine.kind === 'record' && mine.record) {
    const rec = state.records.find((r) => r.id === mine.record.id);
    if (rec) {
      const n = reviewNormalize(rec.review);
      const now = new Date().toISOString();
      const nextReview = {
        ...n, starSight, starSeat, starSound, sightMemo: memo,
        acting: n.starActing, sight: starSight, sound: starSound, memo: n.generalMemo,
        updatedAt: now,
      };
      const patch = { ...rec, review: nextReview, sightSyncedAt: now, updatedAt: now, sightPhotoSyncPending: false };
      if (photosTouched || photosFetched) {
        patch.sightPhotos = photoList;
        patch.sightPhotoCount = Number(res.data.photoCount) || photoList.length;
      }
      await db.put('records', patch);
      await loadAll();
    }
  }
  toast('시야 후기를 수정했어요.', '🔭');
  await sightLoadShow({});
  return true;
}

async function sightStandaloneDelete(review, mineArg = null) {
  const mine = mineArg || sightMineInfoFor(review);
  if (!mine || !mine.editKey) throw new Error('이 후기의 수정 키를 찾지 못했어요.');
  const id = String(review.id);
  let res;
  try {
    res = await sightFetch(`/sight/reviews/${encodeURIComponent(id)}`, { method: 'DELETE', editKey: mine.editKey, payload: { editKey: mine.editKey } });
  } catch (_) {
    throw new Error('시야 후기 서버에 닿지 못했어요. 잠시 뒤 다시 시도해 주세요.');
  }
  if (!res.ok && res.status !== 404) {
    throw new Error((res.data && res.data.error) || `삭제하지 못했어요 (HTTP ${res.status})`);
  }
  sightCacheInvalidate(review.showId || state.sight.showId);
  sightPhotoCache.delete(id);
  sightBoardPhotoState.delete(id);
  if (mine.kind === 'standalone') {
    const map = sightStandaloneMap();
    if (map[id]) { delete map[id]; await sightStandaloneSet(map); }
  } else if (mine.kind === 'record' && mine.record) {
    const rec = state.records.find((r) => r.id === mine.record.id);
    if (rec) {
      const now = new Date().toISOString();
      await db.put('records', { ...rec, sightReviewId: '', sightAnonName: '', sightSeq: 0, sightSyncedAt: '', sightPhotoSyncPending: false, updatedAt: now });
      await loadAll();
    }
  }
  toast('시야 후기를 삭제했어요.', '🗑️');
  await sightLoadShow({});
  return true;
}

function sightAskDelete(review) {
  const mine = sightMineInfoFor(review);
  if (!mine || !mine.editKey) { toast('이 후기의 수정 키를 찾지 못했어요.', '⚠️'); return; }
  const label = `${review.seatLabel || review.seatKey || ''} · ${review.anonName || '익명'}`;
  confirmDialog({
    title: '시야 후기 삭제',
    message: `이 시야 후기를 지울까요?<br><b>${esc(label)}</b><br>지운 후기는 되돌릴 수 없어요.`,
    confirmLabel: '삭제',
    danger: true,
    onConfirm: async () => {
      try {
        await sightStandaloneDelete(review, mine);
        closeModal();
      } catch (err) {
        toast((err && err.message) || '삭제하지 못했어요.', '⚠️');
        closeModal();
      }
    },
  });
}

/* ── 시야 탭 이벤트 (한 번만 붙인다) ────────────────────────────────── */
function bindSightEvents() {
  const panel = $('#panel-sight');
  if (!panel || panel.dataset.sightWired === '1') return;
  panel.dataset.sightWired = '1';
  const input = $('#sightShowInput');
  const openOptions = () => { state.sight.optionsOpen = true; renderSightOptions(); };
  const closeOptions = () => {
    if (!state.sight.optionsOpen) return;
    state.sight.optionsOpen = false;
    renderSightOptions();
  };
  if (input) {
    input.addEventListener('focus', openOptions);
    input.addEventListener('click', openOptions);
    input.addEventListener('input', () => {
      state.sight.searchQuery = String(input.value || '');
      state.sight.optionsOpen = true;
      renderSightOptions();
    });
    input.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closeOptions(); });
  }
  const listBtn = $('#btnSightShowList');
  if (listBtn) listBtn.addEventListener('click', () => {
    if (state.sight.optionsOpen && !String((input && input.value) || '').trim()) { closeOptions(); return; }
    if (input) input.value = '';
    state.sight.searchQuery = '';
    state.sight.optionsOpen = true;
    renderSightOptions();
  });
  document.addEventListener('click', (ev) => {
    if (!state.sight.optionsOpen) return;
    if (ev.target.closest && ev.target.closest('.sight-picker-card')) return;
    closeOptions();
  });
  const seatFilter = $('#sightSeatFilter');
  if (seatFilter) seatFilter.addEventListener('input', () => {
    state.sight.seatFilter = String(seatFilter.value || '');
    renderSightChips();
  });
  const addBtn = $('#btnSightAdd');
  if (addBtn) addBtn.addEventListener('click', () => openSightStandaloneModal());
  panel.addEventListener('click', (ev) => {
    const opt = ev.target.closest('[data-sight-opt]');
    if (opt) { sightSelectShow(opt.dataset.sightOpt); return; }
    const imgTab = ev.target.closest('[data-sight-img-tab]');
    if (imgTab) { state.sight.imageMapId = imgTab.dataset.sightImgTab; renderSightMap(); return; }
    const mapOpen = ev.target.closest('[data-sight-map-open]');
    if (mapOpen) { openLightbox(mapOpen.dataset.sightMapOpen, { label: mapOpen.dataset.sightMapLabel || '좌석배치도' }); return; }
    if (ev.target.closest('[data-sight-retry]')) { sightLoadShow({ force: true }); return; }
    if (ev.target.closest('[data-sight-retry-reviews]')) { sightLoadReviews({ keepPage: true, force: true }); return; }
    if (ev.target.closest('#btnSightRefresh')) { sightEnterTab({ force: true }); return; }
    /* v3 · 39차 — 게시판 카드 시야 사진: 보기/접기 · 다시 불러오기 · 썸네일 → 라이트박스 */
    const photoBtn = ev.target.closest('[data-sight-photos]');
    if (photoBtn) { sightToggleBoardPhotos(photoBtn.dataset.sightPhotos, { force: photoBtn.dataset.sightPhotosRetry === '1' }); return; }
    const photoClose = ev.target.closest('[data-sight-photos-close]');
    if (photoClose) {
      sightBoardPhotoState.set(photoClose.dataset.sightPhotosClose, { open: false });
      sightPatchBoardPhotos(photoClose.dataset.sightPhotosClose);
      return;
    }
    const photoOpen = ev.target.closest('[data-sight-photo-open]');
    if (photoOpen) {
      const rid = photoOpen.dataset.sightPhotoOpen;
      const idx = Number(photoOpen.dataset.sightPhotoIdx) || 0;
      const stt = sightBoardPhotoState.get(rid);
      const photos = (stt && Array.isArray(stt.photos) && stt.photos.length) ? stt.photos : (sightPhotoCacheGet(rid) || []);
      openSightPhotoGallery(photos.map((p) => p.dataUrl), idx, '시야 사진');
      return;
    }
    const seat = ev.target.closest('[data-sight-seat-key]');
    if (seat) { sightSelectSeat(seat.dataset.sightSeatKey, seat.dataset.sightSeatLabel || ''); return; }
    if (ev.target.closest('#btnSightAll')) {
      sightScrollSeq += 1;
      state.sight.selectedSeatKey = '';
      state.sight.selectedSeatLabel = '';
      state.sight.page = 1;
      renderSightPanel();
      sightLoadReviews();
      return;
    }
    const pageBtn = ev.target.closest('[data-sight-page]');
    if (pageBtn) { sightGoPage(pageBtn.dataset.sightPage); return; }
    const more = ev.target.closest('[data-sight-more]');
    if (more) {
      const wrap = more.closest('.src-memo-wrap');
      const memo = wrap ? wrap.querySelector('.src-memo') : null;
      if (memo) {
        const open = memo.classList.toggle('is-clamped') === false;
        more.textContent = open ? '접기' : '더보기';
        more.setAttribute('aria-expanded', open ? 'true' : 'false');
      }
      return;
    }
    const edit = ev.target.closest('[data-sight-edit]');
    if (edit) {
      const rv = (state.sight.reviews || []).find((x) => x.id === edit.dataset.sightEdit);
      if (rv) openSightStandaloneModal({ review: rv });
      return;
    }
    const del = ev.target.closest('[data-sight-del]');
    if (del) {
      const rv = (state.sight.reviews || []).find((x) => x.id === del.dataset.sightDel);
      if (rv) sightAskDelete(rv);
      return;
    }
  });
}

/* ══ v3 · 46차 — 🎟️ 2주 티켓팅 스케줄러 ══════════════════════════════
   공용 DB(catalog/shows.json)의 이벤트 중 **실제 티켓오픈 일정만** 골라
   오늘부터 14일(today ~ today+13)을 날짜별로 보여 준다.
   · 제외: 할인·타임세일·조기예매 할인·수험생·패키지·후기/리뷰 이벤트 등(오픈 자체가 아닌 것),
     대상 공연 기간만 잡힌 15~30일짜리 이벤트(오픈일은 timeText 에서 따로 읽는다 → 오탐 0).
   · 시각은 `timeText` 의 실제 오픈 날짜·시각을 파싱(선예매·사전인증·일반예매 분리).
   · 같은 작품·같은 날짜의 오픈 공지 + 캐스팅 스케줄 동반 공지는 한 카드로 합친다. */
const TICKETING_DAYS = 14;
const TICKETING_POS_RE = /(티켓\s*오픈|티켓오픈|ticket\s*open|선\s*예매|사전\s*인증|일반\s*예매|추가\s*좌석|추가좌석|예매\s*오픈|추가\s*티켓\s*오픈)/i;
const TICKETING_NEG_RE = /(할인|타임\s*세일|타임세일|특가|얼리버드|수험생|패키지|포토타임|굿즈|후기|리뷰|개막\s*기념|개막기념|오픈\s*기념|변경\s*안내|연기|추후\s*공지|오픈\s*리허설|오픈\s*스테이지|무대인사|증정|커튼콜)/i;
const TICKETING_SCHEDULE_RE = /(캐스팅\s*스케줄|캐스트\s*스케줄|스케줄\s*(?:포함|첨부|안내|공개))/;
const TICKETING_SKIP_SEG_RE = /^\s*(?:대상|오픈\s*회차|오픈\s*기간|공연\s*기간|적용|무통장)/;
const ticketingState = { filter: 'all', hideEmpty: false, expanded: new Set(), items: [], today: '' };

function ticketingISO(year, month, day, baseIso) {
  const base = parseISO(baseIso) || new Date();
  let y = Number(year);
  if (!y) {
    y = base.getFullYear();
    const bm = base.getMonth() + 1;
    if (month < bm - 6) y += 1;
    else if (month > bm + 6) y -= 1;
  }
  if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) return '';
  const dt = new Date(y, month - 1, day);
  if (dt.getFullYear() !== y || dt.getMonth() !== month - 1 || dt.getDate() !== day) return '';
  return `${y}-${pad2(month)}-${pad2(day)}`;
}

/* 날짜 뒤에 붙은 시각/HH:MM → 'HH:MM' (오전·오후·시·분) */
function ticketingClock(text) {
  const m = String(text || '').match(/(오전|오후)?\s*(\d{1,2})\s*(?::|시)\s*(\d{1,2})?/);
  if (!m) return '';
  let h = Number(m[2]);
  const mi = Number(m[3] || 0);
  const ap = m[1] || '';
  if (!Number.isFinite(h) || mi > 59 || h > 23) return '';
  if (ap === '오후' && h < 12) h += 12;
  if (ap === '오전' && h === 12) h = 0;
  if (h > 23) return '';
  return `${pad2(h)}:${pad2(mi)}`;
}

/* 문맥/구간에서 오픈 구분 배지 읽기 — 없으면 '' */
function ticketingLabelOf(ctx) {
  const t = String(ctx || '');
  if (/사전\s*인증/.test(t)) return '사전인증';
  if (/선\s*예매/.test(t)) return '선예매';
  if (/일반\s*예매|일반예매/.test(t)) return '일반예매';
  if (/추가\s*좌석|추가\s*오픈/.test(t)) return '추가좌석';
  return '';
}

/* 이벤트 timeText → [{ date, time, label }] — 선예매·일반예매·사전인증을 날짜별로 나눈다
   예: "12/29(화) 선예매 12:00~14:00 (예스24 단독) · 일반예매 16:00"
   → 날짜 없는 뒤 구간은 바로 앞 날짜(또는 dateStart)를 이어받아 16:00 일반예매로 분리 */
function ticketingParseTimes(ev) {
  const text = String((ev && ev.timeText) || '').trim();
  if (!text) return [];
  const baseIso = String((ev && (ev.dateStart || (Array.isArray(ev.dates) && ev.dates[0]))) || '');
  const out = [];
  let lastIso = '';
  for (const rawSeg of text.split(/[·•\n]/)) {
    const seg = rawSeg.trim();
    if (!seg || TICKETING_SKIP_SEG_RE.test(seg)) continue;
    const re = /(20\d{2})[-./](\d{1,2})[-./](\d{1,2})|(?<!\d)(\d{1,2})[/.](\d{1,2})(?!\d)/g;
    let m;
    let foundDate = false;
    while ((m = re.exec(seg))) {
      const iso = m[1]
        ? ticketingISO(m[1], Number(m[2]), Number(m[3]), baseIso)
        : ticketingISO(0, Number(m[4]), Number(m[5]), baseIso);
      if (!iso) continue;
      foundDate = true;
      lastIso = iso;
      const tail = seg.slice(m.index + m[0].length, m.index + m[0].length + 24);
      const time = ticketingClock(tail);
      if (!time) continue;
      const ctx = seg.slice(Math.max(0, m.index - 12), m.index + m[0].length + 14);
      out.push({ date: iso, time, label: ticketingLabelOf(ctx) || '오픈' });
    }
    if (!foundDate) {
      const time = ticketingClock(seg);
      const label = ticketingLabelOf(seg);
      const date = lastIso || (/^\d{4}-\d{2}-\d{2}$/.test(baseIso) ? baseIso : '');
      if (time && label && date) out.push({ date, time, label });
    }
  }
  return out;
}

/* 이벤트 하나 → 티켓오픈 일정 목록(아니면 빈 배열) */
function ticketingEventEntries(ev) {
  const title = String((ev && ev.title) || '');
  if (!title || !TICKETING_POS_RE.test(title) || TICKETING_NEG_RE.test(title)) return [];
  const dates = (Array.isArray(ev.dates) ? ev.dates : []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  let entries = ticketingParseTimes(ev);
  if (!entries.length) {
    const start = ev.dateStart || dates[0] || '';
    const end = ev.dateEnd || dates[dates.length - 1] || '';
    const a = parseISO(start);
    const b = parseISO(end);
    const spanDays = (a && b) ? Math.round((b - a) / 86400000) : 0;
    /* 오픈 날짜를 못 찾았으면 1~2일짜리 이벤트만 그 날짜로 인정한다(기간만 잡힌 긴 이벤트 오탐 방지) */
    if (spanDays > 1) return [];
    entries = (dates.length ? dates : [start]).filter(Boolean).map((d) => ({ date: d, time: '', label: '오픈' }));
  }
  return entries;
}

function ticketingRangeISO(nowIso = todayISO(), days = TICKETING_DAYS) {
  const base = parseISO(nowIso) || new Date();
  const out = [];
  for (let i = 0; i < days; i += 1) {
    out.push(isoOf(new Date(base.getFullYear(), base.getMonth(), base.getDate() + i)));
  }
  return out;
}

function ticketingRoundLabels(text) {
  const t = String(text || '');
  const out = [];
  const round = t.match(/(\d{1,2})\s*차/);
  if (round) out.push(`${round[1]}차`);
  else if (/프리뷰|preview/i.test(t)) out.push('프리뷰');
  if (/추가\s*좌석|추가좌석|추가\s*오픈|추가\s*티켓\s*오픈/.test(t)) out.push('추가좌석');
  if (/마지막|LAST\s*TICKET|final\s*open/i.test(t)) out.push('마지막');
  return out;
}

/* 대상 공연 기간 — 제목 괄호(1/19~2/7) 우선, 없으면 timeText/desc 의 대상·오픈 회차·공연 기간 */
function ticketingPeriodOf(ev) {
  const title = String((ev && ev.title) || '');
  const paren = title.match(/[(（]([^()（）]*?(?:\d{1,2}[\/.]\d{1,2}|\d{4}[.\-]\d{1,2})[^()（）]*?)[)）]/);
  if (paren) return paren[1].replace(/\s+/g, ' ').trim();
  const txt = [ev.timeText, ev.desc].filter(Boolean).join(' · ');
  const r = txt.match(/(?:대상|오픈\s*회차|오픈\s*기간|공연\s*기간)\s*[:]?\s*(20\d{2}[-./]\d{1,2}[-./]\d{1,2}(?:\([일월화수목금토]\))?\s*[~\-–]\s*(?:20\d{2}[-./])?\d{1,2}[-./]\d{1,2}(?:\([일월화수목금토]\))?)/);
  return r ? r[1].trim() : '';
}

function ticketingNoteText(ev) {
  const time = String((ev && ev.timeText) || '').trim();
  const desc = String((ev && ev.desc) || '')
    .replace(/\s*·?\s*게시물\s*이미지:\s*\S+/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/(?:\s*[,·]){2,}\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s,·]+$/g, '')
    .trim();
  return [time, desc].filter(Boolean).join(' — ');
}

function ticketingEventRank(ev) {
  const t = String((ev && ev.title) || '');
  if (/캐스팅\s*스케줄|캐스트\s*스케줄|스케줄/.test(t)) return 2;
  return 1;
}

function ticketingCardFromGroup(g) {
  const pairs = g.pairs.slice().sort((a, b) => ticketingEventRank(a.ev) - ticketingEventRank(b.ev));
  const time = g.entries.map((e) => e.time).filter(Boolean).sort()[0] || '';
  const labels = [];
  g.entries.forEach((ent) => { if (ent.label && ent.label !== '오픈' && !labels.includes(ent.label)) labels.push(ent.label); });
  /* 사전인증과 선예매가 같은 카드에 들어오는 경우 이 카드의 구분 배지는 첫 항목 것만 쓴다 */
  if (labels.length > 1) labels.length = 1;
  const roundLabels = [];
  pairs.forEach(({ ev }) => ticketingRoundLabels(ev.title).forEach((b) => { if (!roundLabels.includes(b)) roundLabels.push(b); }));
  const places = [];
  const periods = [];
  const notes = [];
  let openUrl = '';
  let scheduleUrl = '';
  let scheduleInline = false;
  pairs.forEach(({ ev }) => {
    const p = String(ev.place || '').trim();
    if (p && !places.includes(p)) places.push(p);
    const period = ticketingPeriodOf(ev);
    if (period && !periods.includes(period)) periods.push(period);
    const note = ticketingNoteText(ev);
    if (note && !notes.includes(note)) notes.push(note);
    const tagText = `${ev.title || ''} ${ev.desc || ''}`;
    if (TICKETING_SCHEDULE_RE.test(tagText)) scheduleInline = true;
    const u = String(ev.openUrl || ev.sourceUrl || ev.url || '').trim();
    if (!openUrl && u) openUrl = u;
    const su = String(ev.scheduleUrl || '').trim();
    if (!scheduleUrl && su) scheduleUrl = su;
  });
  /* 오픈 공지와 별개인 캐스팅·티켓팅 스케줄 공지 → 스케줄 링크로 */
  pairs.forEach(({ ev }) => {
    const u = String(ev.scheduleUrl || ev.url || ev.sourceUrl || '').trim();
    if (!u || u === openUrl || u === scheduleUrl) return;
    const tagText = `${ev.title || ''} ${ev.desc || ''}`;
    if (ticketingEventRank(ev) === 2 || TICKETING_SCHEDULE_RE.test(tagText)) scheduleUrl = u;
  });
  if (!openUrl && scheduleUrl) openUrl = scheduleUrl;
  return {
    key: g.key,
    date: g.date,
    time,
    showId: g.showId,
    showTitle: String(g.show.title || ''),
    roundLabels,
    labels,
    places,
    periodText: periods.join(' · '),
    notes,
    openUrl,
    scheduleUrl: (scheduleUrl && scheduleUrl !== openUrl) ? scheduleUrl : '',
    scheduleCombined: scheduleInline || (!!scheduleUrl && scheduleUrl === openUrl),
    eventCount: pairs.length,
    eventIds: pairs.map(({ ev }) => ev.id || ''),
  };
}

function buildTicketingItems(nowIso = todayISO(), days = TICKETING_DAYS) {
  const range = ticketingRangeISO(nowIso, days);
  const lo = range[0];
  const hi = range[range.length - 1];
  const groups = new Map();
  for (const show of (state.shows || [])) {
    const evs = Array.isArray(show.events) ? show.events : [];
    for (const ev of evs) {
      if (!ev || typeof ev !== 'object') continue;
      const entries = ticketingEventEntries(ev);
      if (!entries.length) continue;
      entries.forEach((ent) => {
        if (!ent.date || ent.date < lo || ent.date > hi) return;
        /* 같은 작품·같은 날짜·같은 구분(선예매/일반예매/사전인증/오픈)만 한 카드로 — 선예매·일반예매는
           시각이 달라 따로 보여 줘야 한다(〈앨런 튜링〉 12/29 12:00 선예매 · 16:00 일반예매) */
        const key = `${show.id}|${ent.date}|${ent.label || '오픈'}`;
        let g = groups.get(key);
        if (!g) { g = { key, date: ent.date, showId: show.id, show, entries: [], pairs: [] }; groups.set(key, g); }
        g.entries.push(ent);
        if (!g.pairs.some((x) => x.ev === ev)) g.pairs.push({ ev, entry: ent });
      });
    }
  }
  const items = [];
  groups.forEach((g) => items.push(ticketingCardFromGroup(g)));
  items.sort((a, b) => a.date.localeCompare(b.date)
    || (a.time || '99:99').localeCompare(b.time || '99:99')
    || String(a.showTitle).localeCompare(String(b.showTitle), 'ko'));
  return items;
}

function ticketingDayHeadHTML(iso, count) {
  const d = parseISO(iso);
  if (!d) return '';
  const dow = d.getDay();
  const cls = dow === 0 ? ' is-sun' : (dow === 6 ? ' is-sat' : '');
  const t0 = parseISO(ticketingState.today);
  const diff = t0 ? Math.round((d - t0) / 86400000) : -1;
  const flag = diff === 0 ? '<span class="tk-day-flag">오늘</span>'
    : (diff === 1 ? '<span class="tk-day-flag is-tomorrow">내일</span>' : '');
  return `<div class="tk-day-head"><span class="tk-day-date">${d.getMonth() + 1}월 ${d.getDate()}일</span><span class="tk-day-dow${cls}">${WEEKDAYS[dow]}</span>${flag}${count ? `<span class="tk-day-note">${count}건</span>` : ''}</div>`;
}

function ticketingDetailHTML(it) {
  const d = parseISO(it.date);
  const when = d ? `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})${it.time ? ` ${it.time}` : ''}` : it.date;
  const rows = [
    `<dt>오픈 시각</dt><dd>${esc(when)}</dd>`,
    it.periodText ? `<dt>대상 공연 기간</dt><dd>${esc(it.periodText)}</dd>` : '',
    it.places.length ? `<dt>예매처</dt><dd>${esc(it.places.join(' · '))}</dd>` : '',
  ].filter(Boolean).join('');
  const notes = (it.notes || []).map((n) => `<p class="tk-detail-note">${esc(n)}</p>`).join('');
  const links = [];
  const combined = it.scheduleCombined && !it.scheduleUrl;
  if (it.openUrl) {
    links.push(`<a class="btn soft sm" data-tk-link="open" href="${esc(it.openUrl)}" target="_blank" rel="noopener noreferrer">${combined ? '📄 오픈·스케줄 공지' : '📄 오픈 정보 공지'}</a>`);
  }
  if (it.scheduleUrl) {
    links.push(`<a class="btn soft sm" data-tk-link="schedule" href="${esc(it.scheduleUrl)}" target="_blank" rel="noopener noreferrer">🗓️ 스케줄 공지</a>`);
  }
  links.push(`<button type="button" class="btn ghost sm" data-tk-show="${esc(it.showId)}">🎭 작품 상세</button>`);
  const note = combined ? '<p class="tk-detail-note">📌 오픈 정보와 캐스팅 스케줄이 한 공지에 함께 안내돼 있어요.</p>' : '';
  return `<div class="tk-detail" data-tk-detail="${esc(it.key)}">
      <dl class="tk-detail-grid">${rows}</dl>
      ${notes}
      <div class="tk-links">${links.join('')}</div>
      ${note}
    </div>`;
}

function ticketingItemHTML(it) {
  const fav = isFavoriteShow(it.showId);
  const open = ticketingState.expanded.has(it.key);
  const badges = [];
  it.roundLabels.forEach((r) => badges.push(`<span class="tk-badge is-round">${esc(r)}</span>`));
  it.labels.forEach((l) => badges.push(`<span class="tk-badge is-label">${esc(l)}</span>`));
  if (it.places.length) badges.push(`<span class="tk-place">${esc(it.places.join(' · '))}</span>`);
  const timeHtml = it.time ? `<span class="tk-time">${esc(it.time)}</span>` : '<span class="tk-time is-none">시간?</span>';
  return `<li class="tk-item${open ? ' is-open' : ''}${fav ? ' is-fav' : ''}" data-tk-item="${esc(it.key)}">
      <button type="button" class="tk-item-head" data-tk-toggle="${esc(it.key)}" aria-expanded="${open ? 'true' : 'false'}">
        ${timeHtml}
        <span class="tk-main">
          <span class="tk-show">${fav ? '<span class="tk-star" aria-hidden="true">★</span>' : ''}${esc(it.showTitle)}</span>
          <span class="tk-meta-row">${badges.join('')}</span>
        </span>
        <span class="tk-chev" aria-hidden="true">▾</span>
      </button>
      ${open ? ticketingDetailHTML(it) : ''}
    </li>`;
}

function ticketingDaysHTML() {
  const range = ticketingRangeISO(ticketingState.today, TICKETING_DAYS);
  const visible = (ticketingState.items || []).filter((it) => ticketingState.filter !== 'fav' || isFavoriteShow(it.showId));
  if (!visible.length) {
    return `<div class="tk-empty">이 ${TICKETING_DAYS}일 동안 ${ticketingState.filter === 'fav' ? '즐겨찾기한 작품의 ' : ''}티켓오픈 일정이 없어요.</div>`;
  }
  const byDate = new Map();
  visible.forEach((it) => { const arr = byDate.get(it.date) || []; arr.push(it); byDate.set(it.date, arr); });
  const out = [];
  range.forEach((iso) => {
    const list = byDate.get(iso) || [];
    if (!list.length) {
      if (ticketingState.hideEmpty) return;
      out.push(`<section class="tk-day is-empty" data-tk-day="${iso}">${ticketingDayHeadHTML(iso, 0)}<div class="tk-day-empty">일정 없음</div></section>`);
      return;
    }
    out.push(`<section class="tk-day" data-tk-day="${iso}">${ticketingDayHeadHTML(iso, list.length)}<ul class="tk-items">${list.map(ticketingItemHTML).join('')}</ul></section>`);
  });
  return out.join('');
}

function renderTicketingList() {
  const box = $('#tkDays');
  if (!box) return;
  const scroller = box.closest('.modal-body');
  const sc = scroller ? scroller.scrollTop : 0;
  box.innerHTML = ticketingDaysHTML();
  if (scroller) scroller.scrollTop = sc;
  const shell = box.closest('.tk-shell');
  if (shell) {
    const favCount = ticketingState.items.filter((it) => isFavoriteShow(it.showId)).length;
    shell.querySelectorAll('[data-tk-filter]').forEach((b) => {
      b.setAttribute('aria-selected', b.dataset.tkFilter === ticketingState.filter ? 'true' : 'false');
      const bEl = b.querySelector('b');
      if (bEl) bEl.textContent = String(b.dataset.tkFilter === 'fav' ? favCount : ticketingState.items.length);
    });
  }
}

function openTicketingScheduler() {
  ticketingState.filter = 'all';
  ticketingState.hideEmpty = false;
  ticketingState.expanded = new Set();
  ticketingState.today = todayISO();
  ticketingState.items = buildTicketingItems(ticketingState.today, TICKETING_DAYS);
  const range = ticketingRangeISO(ticketingState.today, TICKETING_DAYS);
  const rangeText = `${fmtMonthDay(range[0])} ~ ${fmtMonthDay(range[range.length - 1])}`;
  const favCount = ticketingState.items.filter((it) => isFavoriteShow(it.showId)).length;
  const body = `
    <div class="tk-shell">
      <div class="tk-summary">
        <span class="tk-sum-main"><span aria-hidden="true">🎟️</span><span>${TICKETING_DAYS}일 동안 오픈 <span class="tk-num" id="tkCountAll">${ticketingState.items.length}</span>건</span></span>
        <span class="tk-sum-range">${esc(rangeText)}</span>
      </div>
      <div class="tk-controls">
        <div class="filter-row tk-filters" role="tablist" aria-label="티켓팅 목록 필터">
          <button type="button" class="filter-chip" role="tab" data-tk-filter="all" aria-selected="true">전체 <b>${ticketingState.items.length}</b></button>
          <button type="button" class="filter-chip" role="tab" data-tk-filter="fav" aria-selected="false">★ 즐겨찾기만 <b>${favCount}</b></button>
        </div>
        <label class="tk-hide-toggle"><input type="checkbox" id="tkHideEmpty"><span>일정 없는 날 숨기기</span></label>
      </div>
      <div class="tk-days" id="tkDays"></div>
    </div>`;
  openModal({
    title: '🎟️ 티켓팅 스케줄러',
    body,
    foot: '<button type="button" class="btn ghost" data-act="close">닫기</button>',
    onMount: ({ bodyEl, footEl }) => {
      footEl.querySelector('[data-act="close"]').addEventListener('click', closeModal);
      const onClick = (ev) => {
        const filterBtn = ev.target.closest('[data-tk-filter]');
        if (filterBtn) {
          ticketingState.filter = filterBtn.dataset.tkFilter === 'fav' ? 'fav' : 'all';
          renderTicketingList();
          return;
        }
        const toggle = ev.target.closest('[data-tk-toggle]');
        if (toggle) {
          const key = toggle.dataset.tkToggle || '';
          if (ticketingState.expanded.has(key)) ticketingState.expanded.delete(key);
          else ticketingState.expanded.add(key);
          renderTicketingList();
          return;
        }
        const showBtn = ev.target.closest('[data-tk-show]');
        if (showBtn) {
          const id = showBtn.dataset.tkShow || '';
          closeModal();
          if (id) openShowPage(id);
        }
      };
      const onChange = (ev) => {
        if (ev.target && ev.target.id === 'tkHideEmpty') {
          ticketingState.hideEmpty = !!ev.target.checked;
          renderTicketingList();
        }
      };
      bodyEl.addEventListener('click', onClick);
      bodyEl.addEventListener('change', onChange);
      modalCleanup = () => {
        bodyEl.removeEventListener('click', onClick);
        bodyEl.removeEventListener('change', onChange);
      };
      renderTicketingList();
    },
  });
}

function switchTab(tab) {
  state.tab = tab;
  $$('.tab').forEach((btn) => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  const panels = { calendar: '#panel-calendar', stamps: '#panel-stamps', seats: '#panel-seats', sight: '#panel-sight', transfer: '#panel-transfer' };
  Object.entries(panels).forEach(([key, sel]) => {
    const panel = $(sel);
    if (panel) panel.hidden = key !== tab;
  });
  /* v3 · 15차 — 탭 전환 때 5개 탭을 전부 다시 그리지 않고 활성 탭 하나만 그린다.
     (데이터 변경 뒤의 전체 갱신은 기존대로 renderAll()이 맡는다) */
  if (tab === 'calendar') renderCalendar();
  else if (tab === 'stamps') renderStampsPanel();
  else if (tab === 'seats') renderSeatPanel();
  else if (tab === 'sight') sightEnterTab();
  else if (tab === 'transfer') renderTransferPanel();
  /* 탭 전환에 꼭 필요한 경량 갱신은 그대로 유지한다 */
  updateBrandSub();
  applySettleView();
  bindPanelActions();
  if (els.showPage && !els.showPage.hidden) renderShowPage({ keepScroll: true });
}

function renderAll() {
  renderCalendar();
  renderStampsPanel();
  renderSeatPanel();
  renderSightPanel();
  renderTransferPanel();
  updateBrandSub();
  applySettleView();
  bindPanelActions();
  if (els.showPage && !els.showPage.hidden) renderShowPage({ keepScroll: true });
}

function bindPanelActions() {
  /* 194차 — 도장판 탭 상단 `🎟️ 보유 할인권 N매` 요약 칩 → 모아보기 팝업 */
  if (els.stampSummary && !els.stampSummary.dataset.wired) {
    els.stampSummary.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-benefit-wallet]')) openBenefitCollectionSheet('held');
    });
    els.stampSummary.dataset.wired = '1';
  }
  /* 도장판 카드의 버튼·도장·이미지 (매 렌더마다 다시 붙인다) */
  if (!els.stampsList.dataset.wired) {
    els.stampsList.addEventListener('click', async (ev) => {
      const zoom = ev.target.closest('[data-zoom]');
      if (zoom) { openLightbox(zoom.dataset.zoom, { label: zoom.dataset.zoomLabel || '도장판 이미지' }); return; }
      /* 191차 — 작품 헤더 `재관람 혜택` → 재관람 공지 이미지/안내 뷰어 */
      const revisitBtn = ev.target.closest('[data-revisit-key]');
      if (revisitBtn) { openRevisitBenefitSheet(revisitBtn.dataset.revisitKey); return; }
      const noticeListBtn = ev.target.closest('[data-notice-list]');
      if (noticeListBtn) { openNoticeListSheet(noticeListBtn.dataset.noticeList); return; }
      const addForShow = ev.target.closest('[data-show-add]');
      if (addForShow) { openBoardSheet({ presetShowId: addForShow.dataset.showAdd }); return; }
      const assignBtn = ev.target.closest('[data-board-assign]');
      if (assignBtn) { openBoardAssignSheet(assignBtn.dataset.boardAssign); return; }
      /* 188차 — 교환 도장: 추가 버튼 · 채워진 [교환] 칸/목록 탭 → 메모 확인·수정·삭제 */
      const exAdd = ev.target.closest('[data-ex-add]');
      if (exAdd) { openExchangeSheet(exAdd.dataset.exAdd); return; }
      /* v3 · 43차 — 도장판 ↔ 도장 비대칭 맞교환: 시작 버튼 · 넘김 배지 · 거래 항목은 거래 상세로 */
      const exTrade = ev.target.closest('[data-ex-trade]');
      if (exTrade) { openExchangeTradeSheet(exTrade.dataset.exTrade); return; }
      const tradedBadge = ev.target.closest('[data-traded-badge]');
      if (tradedBadge) {
        const tb = state.stamps.find((b) => b.id === tradedBadge.dataset.tradedBadge);
        const t = boardTradedOutOf(tb);
        if (t) openTradeDetailSheet(t.tradeId);
        return;
      }
      const exSlot = ev.target.closest('[data-ex-stamp]');
      if (exSlot) {
        const eb = state.stamps.find((b) => b.id === exSlot.dataset.exBoard);
        const ee = eb ? exchangeStampsOf(eb).find((x) => x.id === exSlot.dataset.exStamp) : null;
        if (ee && ee.tradeId) openTradeDetailSheet(ee.tradeId);
        else openExchangeSheet(exSlot.dataset.exBoard, exSlot.dataset.exStamp);
        return;
      }
      const slot = ev.target.closest('[data-rec]');
      if (slot && slot.dataset.rec) { openDetail(slot.dataset.rec); return; }
      const card = ev.target.closest('[data-board-card]');
      if (card) {
        if (card.dataset.boardCard) openDetail(card.dataset.boardCard);
        return;
      }
      const copy = ev.target.closest('[data-board-copy]');
      if (copy) {
        const board = state.stamps.find((b) => b.id === copy.dataset.boardCopy);
        if (!board) return;
        copy.disabled = true;
        try {
          const row = await copyBoardEmpty(board);
          await loadAll();
          renderAll();
          toast('도장판을 복사했어요.', '📋');
          focusBoard(row.id);
        } catch (err) {
          console.error(err);
          toast('도장판을 복사하지 못했어요.', '⚠️');
          copy.disabled = false;
        }
        return;
      }
      const edit = ev.target.closest('[data-board-edit]');
      if (edit) {
        const board = state.stamps.find((b) => b.id === edit.dataset.boardEdit);
        if (board) openBoardSheet({ board });
        return;
      }
      const del = ev.target.closest('[data-board-del]');
      if (del) {
        const board = state.stamps.find((b) => b.id === del.dataset.boardDel);
        if (!board) return;
        confirmDialog({
          title: '도장판을 지울까요?',
          message: `<b>${esc(board.title || board.showTitle || '도장판')}</b>과 적립 현황·첨부 이미지가 사라져요. 관극 기록은 그대로 남아요.`,
          confirmLabel: '삭제',
          danger: true,
          onConfirm: async () => {
            await db.remove('stamps', board.id);
            await loadAll();
            closeModal();
            renderAll();
            toast('도장판을 지웠어요.', '🗑️');
          },
        });
      }
    });
    els.stampsList.dataset.wired = '1';
    /* 194차 — 혜택 칩: 미수령 1탭 → 보유 전환 / 보유·사용 완료 탭 → 사용 기록 미니 팝업 */
    els.stampsList.addEventListener('click', (ev) => {
      const chip = ev.target.closest('[data-ms-chip]');
      if (!chip) return;
      ev.preventDefault();
      ev.stopPropagation();
      const holder = chip.closest('[data-board]');
      const board = holder && state.stamps.find((b) => b.id === holder.dataset.board);
      if (!board) return;
      void onBenefitChipTap(board, chip.dataset.msChip, Number(chip.dataset.msIdx) || 0, chip);
    }, true);

  }
}

/* ── 이벤트 연결 ──────────────────────────────────────────────────── */
function bindEvents() {
  $('#btnAdd').addEventListener('click', openAddChooser);
  /* 66차 — 달력 위 `📮 업데이트 요청` 버튼은 없앴다(요청 창구는 공연정보 화면).
     📋 요청함은 관리자 모드에서만 보인다. */
  const inboxBtn = $('#btnRequestInbox');
  if (inboxBtn) {
    inboxBtn.hidden = !adminMode;
    inboxBtn.addEventListener('click', openRequestInbox);
  }
  $('#btnShows').addEventListener('click', openShowList);
  $('#btnShowsCal').addEventListener('click', openShowList);
  /* v3 · 46차 — 🎟️ 티켓팅: 오늘부터 14일 티켓오픈 스케줄러 시트 */
  const ticketingBtn = $('#btnTicketing');
  if (ticketingBtn) ticketingBtn.addEventListener('click', openTicketingScheduler);
  /* v3 · 9차 — 메인 화면(달력)의 `🔄 최신 정보 동기화` 버튼. 작품 상세의 같은 버튼과
     같은 핸들러(refreshLatest)를 쓴다 — 진행 상태·토스트도 함께 움직인다. */
  const syncMainBtn = $('#btnSyncMain');
  if (syncMainBtn) syncMainBtn.addEventListener('click', () => refreshLatest());
  $('#btnShowBack').addEventListener('click', closeShowPage);
  $('#btnShowEdit').addEventListener('click', () => {
    if (state.showPage) openShowSheet(state.showPage.showId, {});
  });
  $('#btnShowList').addEventListener('click', openShowList);
  /* 185차 — 공연정보 상세 제목 옆 별: 즐겨찾기 토글 */
  if (els.btnShowFav) els.btnShowFav.addEventListener('click', (ev) => {
    ev.stopPropagation();
    if (state.showPage) toggleFavoriteShow(state.showPage.showId);
  });
  bindShowPage();
  $('#btnPrevMonth').addEventListener('click', () => shiftMonth(-1));
  $('#btnNextMonth').addEventListener('click', () => shiftMonth(1));
  $('#btnThisMonth').addEventListener('click', gotoThisMonth);
  $('#btnSettings').addEventListener('click', () => openSettings());
  /* 61차 — 백업(💾) 칩은 없애고 그 자리에 열쇠(🔑) 칩. 설정은 ⚙️ 에서 연다.
     67차 — 사용자 모드에서는 이 칩이 숨는다. 숨은 재진입 경로는 로고 5번 두드리기(아래). */
  $('#btnAdmin').addEventListener('click', onAdminChipClick);
  const brandEl = $('.brand');
  if (brandEl) brandEl.addEventListener('click', onBrandTap);
  $('#btnFriends').addEventListener('click', openFriendsSheet);
  /* 56차 — 친구 일정 모달의 버튼·색 선택은 `els.modalBody` 에 한 번만 붙인다.
     (모달을 열 때마다 붙이면 같은 클릭이 두 번 처리된다) */
  els.modalBody.addEventListener('click', onFriendsSheetClick);
  $('#btnModalClose').addEventListener('click', () => {
    /* v3 · 17차 — 모달이 닫기를 가로채면(후기 미저장 확인 등) 닫지 않는다 */
    if (typeof modalGuard === 'function' && modalGuard('close')) return;
    closeModal();
  });
  $('#btnOcrClose').addEventListener('click', closeOcrTutorial);
  $('#btnOcrSkip').addEventListener('click', skipOcrTutorial);
  $('#btnOcrSave').addEventListener('click', saveOcrKeyFromTutorial);
  $('#btnOcrPaste').addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      els.ocrKeyInput.value = (text || '').trim();
      els.ocrKeyInput.focus();
    } catch (_) {
      els.ocrKeyInput.focus();
    }
  });
  $('#btnLightboxClose').addEventListener('click', closeLightbox);
  if ($('#btnLightboxPrev')) $('#btnLightboxPrev').addEventListener('click', (ev) => { ev.stopPropagation(); lightboxStep(-1); });
  if ($('#btnLightboxNext')) $('#btnLightboxNext').addEventListener('click', (ev) => { ev.stopPropagation(); lightboxStep(1); });
  els.lightbox.addEventListener('click', (ev) => {
    if (ev.target === els.lightbox) closeLightbox();
  });

  /* 후기 모달 */
  $('#btnReviewClose').addEventListener('click', closeReview);
  $('#rvFootEdit [data-rv="cancel"]').addEventListener('click', closeReview);
  $('#rvFootEdit [data-rv="save"]').addEventListener('click', saveReviewFromModal);
  $('#rvFootView [data-rv="close"]').addEventListener('click', closeReview);
  $('#rvFootView [data-rv="edit"]').addEventListener('click', () => setReviewMode(false));
  $('#rvMemo').addEventListener('input', (ev) => {
    const len = String(ev.currentTarget.value || '').length;
    $('#rvCount').textContent = `${len.toLocaleString('ko-KR')} / 10,000자`;
  });

  els.overlay.addEventListener('click', (ev) => {
    if (ev.target !== els.overlay) return;
    if (typeof modalGuard === 'function' && modalGuard('close')) return;
    closeModal();
  });

  const newBoard = () => openBoardSheet({});
  $('#btnNewBoard').addEventListener('click', newBoard);
  $('#btnNewBoardEmpty').addEventListener('click', newBoard);

  /* 104차 — 도장판 탭 상단 가로 슬라이딩 필터 (전체 / 작품별) */
  els.stampFilterBar.addEventListener('click', (ev) => {
    const chip = ev.target.closest('[data-stamp-filter]');
    if (!chip) return;
    const next = chip.dataset.stampFilter || '';
    if (next === stampFilterKey) return;
    stampFilterKey = next;
    renderStampsPanel();
    if (!next) els.stampFilterBar.scrollLeft = 0;
  });

  $$('.tab').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
  /* v3 · 12차 — 시야 탭(작품 선택 · 히트맵 · 후기 게시판 · 단독 등록) 이벤트 */
  bindSightEvents();

  /* 42차 — 좌석표·지출 안의 2차 탭(좌석표 정산 / 지출 정산). 기본은 좌석표 정산. */
  const settleTabs = $('#settleSubTabs');
  if (settleTabs) {
    settleTabs.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-settleview]');
      if (!btn) return;
      const view = btn.dataset.settleview === 'expense' ? 'expense' : 'seat';
      state.settleView = view;
      applySettleView();
    });
  }
  applySettleView();

  els.calGrid.addEventListener('click', (ev) => {
    const cell = ev.target.closest('.cell');
    if (!cell) return;
    const iso = cell.dataset.date;
    const d = parseISO(iso);
    if (d && d.getMonth() !== state.view.m) state.view = { y: d.getFullYear(), m: d.getMonth() };
    state.selectedDate = iso;
    renderCalendar();
    /* 일정이 등록된 날만 그날 일정 카드로 이동 — 빈 날(달력에서 제외한 양도 건만 있는 날 포함)은 화면을 움직이지 않는다 */
    if (state.records.some((r) => r.date === iso && isCalendarVisibleRecord(r))) requestAnimationFrame(revealDayPanel);
  });

  const onRecordClick = (ev) => {
    /* 186차 — 일정 요약 카드의 별 버튼은 즐겨찾기만 토글하고 관극 카드를 열지 않는다 */
    const fav = ev.target.closest('[data-fav-show]');
    if (fav) {
      ev.preventDefault();
      ev.stopPropagation();
      toggleFavoriteShow(fav.dataset.favShow);
      return;
    }
    const card = ev.target.closest('.record-card[data-id]');
    if (!card) return;
    openDetail(card.dataset.id);
  };
  els.dayList.addEventListener('click', onRecordClick);
  els.transferList.addEventListener('click', onRecordClick);
  /* 186차 — record-card 가 role=button div 가 됐으니 키보드 Enter/Space 도 연다 */
  const onRecordKey = (ev) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    if (ev.target.closest('[data-fav-show]')) return;
    const card = ev.target.closest('.record-card[data-id]');
    if (!card) return;
    ev.preventDefault();
    openDetail(card.dataset.id);
  };
  els.dayList.addEventListener('keydown', onRecordKey);
  els.transferList.addEventListener('keydown', onRecordKey);
  /* v3 · 50차 — 양도·양수 탭 v4 조작 위임(검색·주간/회차 아코디언·연도 전환·월 상세) */
  bindTransferV4();
  /* 48차 — 지출 정산: 작품별 상세보기 접기/펼치기 + 행 클릭 → 관극 카드 */
  if (els.expenseList) {
    els.expenseList.addEventListener('click', (ev) => {
      const toggle = ev.target.closest('[data-ledger-toggle]');
      if (toggle) {
        const key = toggle.dataset.ledgerToggle;
        const head = toggle.closest('.ledger-work-head');
        const group = head && head.nextElementSibling;
        if (!group || !group.classList.contains('ledger-group')) return;
        const open = group.hidden;
        group.hidden = !open;
        toggle.classList.toggle('open', open);
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        const label = toggle.querySelector('.lwh-toggle-text');
        if (label) label.textContent = open ? '접기' : '상세보기';
        const caret = toggle.querySelector('.lwh-caret');
        if (caret) caret.textContent = open ? '▴' : '▾';
        ledgerSetOpen(key, open);
        return;
      }
      const row = ev.target.closest('.ledger-row[data-id]');
      if (row) openDetail(row.dataset.id);
    });
  }

  if (els.transferFilters) {
    els.transferFilters.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-tf]');
      if (!btn) return;
      state.transferFilter = btn.dataset.tf;
      renderTransferPanel();
    });
  }

  /* 지출 필터 · 좌석표 작품 · 정산 이미지 */
  if (els.expPeriod) {
    els.expPeriod.addEventListener('change', () => {
      state.expPeriod = els.expPeriod.value;
      renderSeatPanel();
    });
  }
  if (els.expShow) {
    els.expShow.addEventListener('change', () => {
      state.expShow = els.expShow.value;
      renderSeatPanel();
    });
  }
  /* 48차 — 작품 가로 탭(#seatWorkTabs) 한 번의 탭으로 작품 전환 */
  if (els.seatWorkTabs) {
    els.seatWorkTabs.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-seatwork]');
      if (!btn || btn.dataset.seatwork === state.seatShow) return;
      state.seatShow = btn.dataset.seatwork;
      renderSeatSection();
      const on = els.seatWorkTabs.querySelector('.seat-work-tab.is-on');
      if (on && on.scrollIntoView) on.scrollIntoView({ inline: 'center', block: 'nearest' });
      /* 43차 — 고른 작품 하나로 배우별 관람·좌석 정산표도 함께 다시 그린다 */
      if (state.tab === 'seats') renderSettlePNG();
    });
  }
  /* 48차 — 제목 줄 [예매처별] [등급별] → 해당 공식 좌석배치도 / 공용 극장 좌석배치도 */
  if (els.btnSeatmapVendor) els.btnSeatmapVendor.addEventListener('click', () => openSeatKindMap('vendor'));
  if (els.btnSeatmapGrade) els.btnSeatmapGrade.addEventListener('click', () => openSeatKindMap('grade'));
  if (els.seatDetail) {
    els.seatDetail.addEventListener('click', (ev) => {
      /* 45차 — 공용 극장 좌석배치도 배지 */
      /* 47차 — 기록에서만 잡히는 작품도 공용 DB 작품 정보(공식 배치도)로 이어 찾는다 */
      const vmChip = ev.target.closest('[data-venue-map]');
      if (vmChip) {
        const show = state.seatShow
          ? (showById(state.seatShow) || showFor((seatRecordsFor(state.seatShow) || [])[0]) || null)
          : null;
        const venue = (show && show.venue) || '';
        openVenueMapModal(layoutForVenue(venue, show && show.venueId), show);
        return;
      }
      const row = ev.target.closest('[data-id]');
      if (row) openDetail(row.dataset.id);
    });
  }
  const pngPreview = $('#btnPngPreview');
  if (pngPreview) pngPreview.addEventListener('click', openPngPreview);
  const pngSave = $('#btnPngSave');
  if (pngSave) pngSave.addEventListener('click', savePng);
  const pngShare = $('#btnPngShare');
  if (pngShare) pngShare.addEventListener('click', sharePng);

  document.addEventListener('keydown', (ev) => {
    /* v3 · 17차 — 후기 미저장 이탈 확인 팝업이 떠 있는 동안에는 그 팝업 안에서만 움직인다 */
    if (rvExitGuard && rvExitGuard.el && document.contains(rvExitGuard.el)) {
      if (ev.key === 'Escape') { ev.preventDefault(); rvExitGuard.dismiss(); return; }
      if (ev.key === 'Tab') {
        const btns = $$('button:not([disabled])', rvExitGuard.el).filter((el) => el.offsetParent !== null);
        if (btns.length) {
          const first = btns[0];
          const last = btns[btns.length - 1];
          const cur = document.activeElement;
          if (ev.shiftKey && (cur === first || !rvExitGuard.el.contains(cur))) { ev.preventDefault(); last.focus(); }
          else if (!ev.shiftKey && cur === last) { ev.preventDefault(); first.focus(); }
        }
      }
      return;
    }
    if (ev.key === 'Tab') {
      const overlay = !els.lightbox.hidden ? els.lightbox
        : !els.reviewOverlay.hidden ? els.reviewOverlay
          : !els.ocrOverlay.hidden ? els.ocrOverlay
            : !els.overlay.hidden ? els.overlay : null;
      if (!overlay) return;
      const focusables = $$('a[href], button:not([disabled]), input:not([disabled]):not([type="file"]), select, textarea, [tabindex]:not([tabindex="-1"])', overlay)
        .filter((el) => el.offsetParent !== null);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (ev.shiftKey && (document.activeElement === first || document.activeElement === els.modal)) {
        ev.preventDefault();
        last.focus();
      } else if (!ev.shiftKey && document.activeElement === last) {
        ev.preventDefault();
        first.focus();
      }
      return;
    }
    if (ev.key !== 'Escape') {
      if (!els.lightbox.hidden && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) {
        ev.preventDefault();
        lightboxStep(ev.key === 'ArrowLeft' ? -1 : 1);
        return;
      }
    }
    if (ev.key !== 'Escape') return;
    if (!els.lightbox.hidden) { closeLightbox(); return; }
    if (!els.reviewOverlay.hidden) { closeReview(); return; }
    if (!els.ocrOverlay.hidden) { closeOcrTutorial(); return; }
    if (!els.overlay.hidden) {
      if (typeof modalGuard === 'function' && modalGuard('close')) return;
      closeModal();
    }
  });
}

/* ── 시작 ─────────────────────────────────────────────────────────── */
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (ev) => {
  ev.preventDefault();
  installPrompt = ev;
});

async function init() {
  /* 56차 — 친구 일정 공유 상태(내 코드·친구 목록)는 localStorage 에서 먼저 읽는다 */
  friendsLoad();
  try {
    await db.openDb();
    await loadAll();
    applyTheme(state.settings['ui.theme'] || 'auto');
  } catch (err) {
    console.error(err);
    toast('이 브라우저에서는 저장소를 열지 못했어요. 시크릿 모드인지 확인해 주세요.', '⚠️');
  }
  bindEvents();
  /* 67차 — 전용 링크(`#admin=…`)로 열렸으면 관리자 모드를 자동으로 켜고 주소의 열쇠를 지운다 */
  await applyAdminHash();
  /* 61차 — 이 기기에 저장된 관리자 모드 상태를 화면(열쇠 칩·✏️ 버튼)에 반영한다 */
  applyAdminMode(adminMode);
  watchVisualViewport();
  renderAll();
  updateBrandSub();
  registerServiceWorker();
  /* 56차 — 친구 일정은 앱을 열 때 한 번(5분 캐시가 지났으면) 조용히 받아 온다 */
  friendsFetchAll().catch(() => {});
  /* 공유 링크(#share-show=…)로 열렸다면 확인 시트를 띄운다 */
  handleShareHash().catch(() => {});
  window.addEventListener('hashchange', () => { handleShareHash().catch(() => {}); });
  /* 공용 카탈로그는 화면을 띄운 뒤 조용히 확인한다 (실패해도 앱은 그대로 동작) */
  /* 1단계 — 공용 극장 좌석배치도(catalog/venues.json)도 함께 읽어 둔다.
     못 읽어도 js/seatmap.js 의 내장 배치도로 그대로 그려진다. */
  loadVenues()
    .then((venues) => { if (venues.length) renderAll(); })
    .catch(() => {});
  /* 171차 — 재관람·다관람 공지 색인도 함께 읽어 둔다(도장판 자동 채움에 쓴다) */
  loadRevisits()
    .then((list) => { if (list.length) renderAll(); })
    .catch(() => {});
  const lastSync = state.settings['catalog.lastSyncAt'] || '';
  const stale = !lastSync || (Date.now() - new Date(lastSync).getTime()) > 6 * 3600 * 1000;
  if (stale) syncCatalog().catch(() => {});
}

function updateBrandSub() {
  const upcoming = state.records
    .filter((r) => r.date && r.date >= todayISO() && isMyRecord(r))
    .sort((a, b) => `${a.date}${a.time || ''}`.localeCompare(`${b.date}${b.time || ''}`))[0];
  if (!upcoming) {
    els.brandSub.textContent = '예매부터 관람 기록까지';
    return;
  }
  const d = parseISO(upcoming.date);
  const diff = Math.round((d - parseISO(todayISO())) / 86400000);
  const when = diff === 0 ? '오늘' : diff === 1 ? '내일' : `${diff}일 뒤`;
  els.brandSub.textContent = `${when} · ${upcoming.showTitle}`;
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol === 'file:') return;
  const register = () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.info('서비스 워커 등록을 건너뜁니다:', err && err.message);
    });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

/* 테스트·디버그용 손잡이 (앱 동작에는 영향 없음) */
window.YMB = {
  db,
  state,
  refresh: async () => { await loadAll(); renderAll(); },
  openSettings,
  openDetail,
  openBoardSheet,
  stampReadingFromNoticeText,
  openShowPage,
  openShowList,
  openShowDateSheet,
  syncCatalog,
  matchShowByTitle: cat.matchShowByTitle,
  normalizeTitle: cat.normalizeTitle,
  parseReceiptText,
  parseReceiptTicketType,
  parseReceiptCoupon,
  /* 113차 — 열 분리(라벨 열 → 값 열) OCR 보정 검증용 손잡이 */
  ocrColumnSplitLines,
  openRecordForm,
  runReceiptOcr,
  /* 10차 수정 — 공지·캐스팅표 자동 채움 · 공용 DB 제보 */
  parseEventNoticeText,
  parseCastSchedule,
  orderCastByRole,
  openEventForm,
  openPerformanceForm,
  openSubmitSheet,
  buildSubmission: cat.buildSubmission,
  submissionIssue: cat.submissionIssue,
  /* 11차 수정 — 공지 링크 읽기 · 공유 링크 */
  parseNoticeLink,
  tweetHtmlToText,
  readNoticeLink,
  /* 17차 수정 — 공지가 이 작품 것인지 검증 · 등록된 이벤트 목록 */
  validateNoticeForShow,
  spEventListHTML,
  shareShowLink,
  openShareReceiveSheet,
  handleShareHash,
  saveParsedShowShare,
  encodeShowShare: cat.encodeShowShare,
  decodeShowShare: cat.decodeShowShare,
  /* 4단계 — 지출·좌석표·정산 이미지 */
  settleModel: seatSettleModel,
  seatSettleModel,
  /* v3 · 47차 — 좌석표 관람 횟수 4단계 색·예정 테두리 (48차에 숫자 배지 제거 · 검증용 손잡이) */
  seatMapHTML,
  seatVisitInfo,
  renderSettlePNG,
  savePng,
  shares: { seatKeysFor, layoutForVenue, layoutIndex, gridSeats, curvedSeats, seatLabel },
  /* 31차 — 정식 예매처 필터 */
  isVisibleOfficialLink,
  isTicketPurchaseLink,
  OFFICIAL_TICKET_DOMAINS,
  /* 1단계 — 공용 극장 좌석배치도 · 🔄 최신 정보 동기화 */
  /* 56차 — 친구 관극 일정 공유 */
  openFriendsSheet,
  friendsFetchAll,
  friendsUpload,
  friendsByDate,
  friendEventsNow,
  loadVenues,
  refreshLatest,
  venuesPath: VENUES_PATH,
  /* 94차 — 도장판 적립 규칙·좌석별 설정·병합·삭제 승계 (검증용 손잡이) */
  stampPlan: computeStampPlan,
  stampEntriesOf,
  stampSeatsOf,
  /* 112차 — 도장 적립 배수 이벤트(더블·트리플…) 자동 적립 (검증용 손잡이) */
  autoStampCountFor,
  stampEventMultiplierOf,
  parseReceiptSeatItems,
  /* 105차 — 배우칩 줄 배치 규칙 (검증용 손잡이) */
  castRowSizes,
  /* 165차 — 회차 배지(첫공·막공 자동, 전관 시리즈) (검증용 손잡이) */
  perfBadgesOf,
  perfNoteBadge,
  perfBoundaryKeys,
  castRowsFor,
  castLineIsTight,
  /* v3 · 13차 — 일정 달력 양도 건 제외 기준 (검증용 손잡이) */
  isCalendarVisibleRecord,
  /* v3 · 14차 — 캐보 여러 장(최대 5장) (검증용 손잡이) */
  castImagesOf,
  CAST_IMAGE_MAX,
  /* 103차 — 좌석별 양도·나눔·지출 계산 (검증용 손잡이) */
  expenseInfoOf,
  seatItemsOf,
  seatTransferOf,
  ownSeatTextOf,
  seatOutDeductionOf,
  transferEntries,
  patchSeatStamp,
  issueCarryBoard,
  duplicateRecordGroups,
  dedupeRecords,
  deleteRecordWithStampSuccession,
  recordMergeKey: db.recordMergeKey,
  /* 124차 — 내 관극 작품 공연 중/폐막 연도별 분리·제목 옆 연도·시즌 배지 (검증용 손잡이) */
  myShowGroups,
  showListBadgesHTML,
  renderShowListInto,
  /* 131차 — 검색 인덱스·내 기록 Map 캐시와 검색 결과 (검증용 손잡이) */
  getShowListIndex,
  searchShowRows,
  invalidateShowListCache,
  /* 185차 — 공연정보 즐겨찾기 (검증용 손잡이) */
  MAX_FAVORITE_SHOWS,
  favoriteShowIds,
  isFavoriteShow,
  toggleFavoriteShow,
  updateShowPageFavButton,
  /* 128차 — 1인 다역 배역별 관람·출연 횟수 (검증용 손잡이) */
  castTableFor,
  castCountsOf,
  castRoundCountsFor,
  recordedRoleCastFor,
  /* 188차 — 도장 D/N/MD · 교환 도장 · 좌석별 혜택 체크 (검증용 손잡이) */
  benefitClaimItemsFor,
  benefitClaimsOf,
  benefitSeatListOf,
  benefitSeatSlotsOf,
  benefitShowTimeReached,
  benefitSummaryFor,
  seatShortLabel,
  exchangeStampsOf,
  exchangeInStampsOf,
  boardTradedOutOf,
  saveExchangeStamps,
  openExchangeSheet,
  openExchangeTradeSheet,
  openTradeDetailSheet,
  deleteExchangeTrade,
  exchangeTradeInfo,
  stampSessionDnLabel,
  stampSlotDateLabel,
  /* 194차 — 재관람 혜택 할인권 1매 단위 수령·사용·유효기간 (검증용 손잡이) */
  benefitUsesOf,
  benefitMsViews,
  allBenefitUseItems,
  benefitWalletSummary,
  openBenefitCollectionSheet,
  openBenefitUseSheet,
  saveBoardBenefitUses,
  saveMilestoneUsed,
  /* v3 · 11차 — 관극 카드 후기 6종 · 시야 후기 공유 (검증용 손잡이) */
  reviewNormalize,
  reviewHasContent,
  reviewSummaryText,
  detailReviewSectionHTML,
  sightSeatInfoOf,
  sightWatchedBadgeOf,
  sightServerUrl,
  sightShareSave,
  sightShareDelete,
  saveInlineReview,
  SIGHT_DEFAULT_SERVER,
  /* v3 · 12차 — 시야 탭 (검증용 손잡이) */
  sightHeatClass,
  sightHeatMarksFor,
  sightFmtDateTime,
  sightStandaloneMap,
  sightRecommendedShows,
  sightSelectShow,
  sightSelectSeat,
  sightLoadShow,
  sightLoadReviews,
  sightGoPage,
  sightEnterTab,
  openSightStandaloneModal,
  sightStandaloneCreate,
  sightStandaloneUpdate,
  sightStandaloneDelete,
  renderSightPanel,
  SIGHT_STANDALONE_KEY,
  SIGHT_PAGE_LIMIT,
  /* v3 · 15차 — 탭 단일 렌더 · 시야 캐시 (검증용 손잡이) */
  switchTab,
  /* v3 · 46차 — 🎟️ 2주 티켓팅 스케줄러 (검증용 손잡이) */
  TICKETING_DAYS,
  ticketingRangeISO,
  ticketingParseTimes,
  ticketingEventEntries,
  ticketingEventEntriesOfEvent: ticketingEventEntries,
  buildTicketingItems,
  openTicketingScheduler,
  SIGHT_CACHE_TTL,
  sightCache,
  sightCacheInvalidate,
  sightCacheGetSummary,
  sightCacheGetReviews,
};

init();
