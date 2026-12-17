/* =========================================================================
   연뮤 정산판 v2 · 📋 요청함 카드 HTML (70차)
   ---------------------------------------------------------------------------
   요청함 목록의 카드 한 장을 만드는 **순수 함수**만 둔다(DOM·저장소 없음).
   그래서 앱(`js/app.js`)과 390px 화면 검증 페이지(`test/req-inbox-unit.html`)가
   **같은 코드**로 같은 카드를 그린다.

   70차에서 카드에 더한 것
     · `[자동수집]` 출처 태그 + 후보를 올린 수집기 이름(예하)
     · 후보 추출 결과 미리보기 — 이벤트(이름·기간), 회차(날짜별 시각)
     · 원문 이미지 미리보기 자리(`data-reqthumb`) — 앱이 목록을 그린 뒤 채운다
     · 자동 후보는 `✅ 승인` 한 번에 공용 DB 반영까지 이어진다(문구로 알린다)
   ========================================================================= */

export const REQ_STATUS_LABEL = {
  pending: { text: '대기중', cls: 'pending' },
  needs_review: { text: '승인필요', cls: 'needs' },
  approved: { text: '승인됨', cls: 'approved' },
  applied: { text: '반영완료', cls: 'applied' },
  rejected: { text: '반려', cls: 'rejected' },
};

/* 출처 — 70차. 자동 수집 후보만 화면에 태그로 표시한다 */
export const REQ_SOURCE_LABEL = { auto: '[자동수집]', user: '' };

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

const dotOf = (iso) => String(iso || '').replace(/-/g, '.');
const mdOf = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${Number(m[2])}/${Number(m[3])}` : '';
};

/* 요청 시각은 서버가 ISO(UTC)로 준다 — 이 기기의 시간대(한국)로 바꿔 보여 준다 */
export function fmtReqTime(iso) {
  const d = new Date(String(iso || ''));
  if (Number.isNaN(d.getTime())) return String(iso || '');
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 이벤트 한 줄의 기간 표기 — `2027.01.12~2027.01.31` · 하루면 `2027.01.12` */
export function reqEventPeriod(event) {
  const start = dotOf(event && event.dateStart);
  const end = dotOf(event && event.dateEnd);
  if (start && end && end !== start) return `${start}~${end}`;
  return start || '';
}

/** 회차 미리보기 — `1/12 15:00·19:00 · 1/13 15:00 외 6건` */
export function reqPerfPreviewText(perfPreview, total) {
  const list = Array.isArray(perfPreview) ? perfPreview : [];
  const byDate = new Map();
  for (const perf of list) {
    const date = String((perf && perf.date) || '');
    if (!date) continue;
    if (!byDate.has(date)) byDate.set(date, []);
    const time = String((perf && perf.time) || '');
    if (time) byDate.get(date).push(time);
  }
  const parts = Array.from(byDate.entries())
    .map(([date, times]) => `${mdOf(date)}${times.length ? ` ${times.join('·')}` : ''}`.trim());
  const shown = list.filter((perf) => perf && perf.date).length;
  const more = Math.max(0, (Number(total) || 0) - shown);
  const head = parts.join(' · ');
  if (!head) return '';
  return more > 0 ? `${head} 외 ${more}건` : head;
}

/** 원문 이미지 자리 — 앱이 목록을 그린 뒤 실제 이미지로 채운다 */
export function reqThumbSlotHTML(item) {
  const id = esc(item && item.id);
  return `<button type="button" class="req-thumb-slot" data-reqimg="${id}" data-reqthumb="${id}">🖼 원문 이미지</button>`;
}

/** 원문 이미지(data URL) — 앱의 지연 로딩·시험 페이지가 같은 모양을 쓴다 */
export function reqThumbHTML(item, dataUrl) {
  const id = esc(item && item.id);
  if (!dataUrl) return reqThumbSlotHTML(item);
  return `<button type="button" class="req-thumb-shot" data-reqimg="${id}" aria-label="원문 이미지 크게 보기">`
    + `<img src="${esc(dataUrl)}" alt="원문 공지 이미지" loading="lazy"></button>`;
}

/** 후보 추출 결과 미리보기 — 자동 후보가 아니면 빈 문자열 */
export function reqCandidateHTML(item) {
  const cand = item && item.candidate;
  if (!cand) return '';
  const events = Array.isArray(cand.eventPreview) ? cand.eventPreview : [];
  const eventCount = Number(cand.events) || 0;
  const perfCount = Number(cand.performances) || 0;
  const days = Number(cand.perfDays) || 0;
  const who = String(cand.extractor || item.collector || '').trim();
  const counts = [
    eventCount ? `이벤트 ${eventCount}` : '',
    perfCount ? `회차 ${perfCount}${days ? ` (${days}일)` : ''}` : '',
  ].filter(Boolean).join(' · ');
  const eventList = events.length
    ? `<ul class="req-cand-events">${events.map((ev) => {
      const period = reqEventPeriod(ev);
      return `<li><span class="req-cand-date">${esc(period)}</span> ${esc(ev && ev.title)}</li>`;
    }).join('')}${eventCount > events.length ? `<li class="req-cand-more">…외 ${eventCount - events.length}건</li>` : ''}</ul>`
    : '';
  const perfText = reqPerfPreviewText(cand.perfPreview, perfCount);
  return `<div class="req-cand">
      <div class="req-cand-head">
        ${who ? `<span class="req-cand-by">${esc(who)}</span>` : ''}
        <span class="req-cand-n">${esc(counts)}</span>
      </div>
      ${item.hasImage ? reqThumbSlotHTML(item) : ''}
      ${eventList}
      ${perfText ? `<p class="req-cand-perfs"><b>회차</b> ${esc(perfText)}</p>` : ''}
      ${cand.extractedAt ? `<p class="req-cand-when">추출 ${esc(fmtReqTime(cand.extractedAt))}</p>` : ''}
    </div>`;
}

/**
 * 요청함 카드 한 장.
 * @param {object} item 서버 `/requests/list` 의 한 항목
 */
export function reqItemHTML(item) {
  const it = item || {};
  const st = REQ_STATUS_LABEL[it.status] || { text: it.status || '', cls: '' };
  const auto = it.source === 'auto';
  const canDecide = it.status === 'pending' || it.status === 'needs_review' || it.status === 'approved';
  /* 70차 — 자동 후보는 ✅ 승인 한 번에 공용 DB 반영까지 이어진다 */
  const approveLabel = it.hasPayload ? '✅ 승인 · 공용 DB 반영' : '✅ 승인';
  return `<article class="req-item${auto ? ' is-auto' : ''}" data-reqid="${esc(it.id)}">
      <div class="req-item-head">
        <span class="req-chip ${esc(st.cls)}">${esc(st.text)}</span>
        ${auto ? `<span class="req-src">${esc(REQ_SOURCE_LABEL.auto)}</span>` : ''}
        <b class="req-item-title">${esc(it.showTitle || '(작품명 없음)')}</b>
        <span class="req-item-time">${esc(fmtReqTime(it.createdAt))}</span>
      </div>
      <p class="req-item-cat">${esc(it.categoryLabel || it.category || '')}</p>
      ${it.memo ? `<p class="req-item-memo">${esc(it.memo)}</p>` : ''}
      ${reqCandidateHTML(it)}
      <div class="req-item-links">
        <a href="${esc(it.noticeUrl)}" target="_blank" rel="noopener noreferrer">공지 링크 ↗</a>
        ${it.hasImage && !it.candidate ? `<button type="button" class="req-linkbtn" data-reqimg="${esc(it.id)}">🖼 이미지</button>` : ''}
        ${it.candidate && it.hasImage ? `<button type="button" class="req-linkbtn" data-reqimg="${esc(it.id)}">🔍 크게 보기</button>` : ''}
        ${it.approvedBy ? `<span class="req-item-by">${esc(it.approvedBy)}</span>` : ''}
      </div>
      ${it.reviewReason && it.status !== 'needs_review' ? `<p class="req-item-why">${esc(it.reviewReason)}</p>` : ''}
      <div class="req-item-ops">
        ${canDecide && it.status !== 'approved' ? `<button type="button" class="btn soft sm" data-reqdecide="approve" data-reqid="${esc(it.id)}">${esc(approveLabel)}</button>` : ''}
        ${it.status === 'approved' ? `<button type="button" class="btn soft sm" data-reqdecide="applied" data-reqid="${esc(it.id)}">✔️ 반영완료</button>` : ''}
        ${it.status !== 'rejected' && it.status !== 'applied' ? `<button type="button" class="btn ghost sm" data-reqdecide="reject" data-reqid="${esc(it.id)}">❌ 반려</button>` : ''}
        <button type="button" class="btn ghost sm req-del" data-reqdel="${esc(it.id)}">🗑️ 지우기</button>
      </div>
    </article>`;
}

export const __test = { esc, mdOf, dotOf };
