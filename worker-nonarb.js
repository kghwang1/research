/* KG 비차익 일별 자료 워커 (새 워커용 — 기존 quote 워커와 따로 올립니다)  v27 (2026-12-20)
 *
 * 하는 일: 네이버 증권의 프로그램매매 JSON(기존 quote 워커 ?prog=1 이 쓰는 것과 같은 출처)에서
 *          코스피·코스닥의 일별 차익 / 비차익 / 전체 순매수를 억원 단위로 모아 돌려줍니다.
 *   https://stock.naver.com/api/domestic/market/trendProgram
 *     ?tradeType=KRX&krxMarketType=KOSPI|KOSDAQ&bizdate=YYYYMMDD&periodType=DAILY&startIdx=0&pageSize=N
 *     diffPureBuyAmt = 차익 순매수 · biDiffPureBuyAmt = 비차익 순매수 · totalDiffPureBuyAmt = 합계 (원 단위)
 *
 * 호출:   GET https://<워커주소>/?nonarb=1            → 최근 약 120거래일
 *         GET https://<워커주소>/?nonarb=1&days=60    → 거래일 수 지정(10~750) — v26: 250 → 750(약 3년)
 *         GET https://<워커주소>/?debug=1             → 첫 응답 원문 앞부분 + 읽은 줄 수 (구조 확인용)
 *         GET https://<워커주소>/?fut=1               → 코스피200 선물 투자자별 일별 순매수(계약) — 외국인·개인·기관, 최근 약 260거래일(1년)
 *         GET https://<워커주소>/?fut=1&days=60       → 거래일 수 지정(10~780) — v26: 330 → 780(약 3년)
 *         GET https://<워커주소>/?csl=005930          → (v9) CAN SLIM 채점용 자료(연간·분기 재무, 1년 주가·거래량, 지수, 외국인·기관) — &debug=1 로 원문 확인
 *         GET https://<워커주소>/?csl=NVDA            → (v14) 미국 종목 — SEC EDGAR 재무(EPS·매출·순이익·자본) + 야후 주가·S&P500
 *         GET https://<워커주소>/?cslscore=005930,000660,NVDA → (v11) CAN SLIM 총점·항목 점수만 (최대 3종목, 6시간 기억) — v14 부터 미국 티커도
 *         GET https://<워커주소>/?usq=AAPL,NVDA          → (v12) 미국 장 상태(장전·정규장·시간외·휴장) + 장전·시간외 가격 + (v13) live: 최근 20분 안 체결 여부 (40개까지, 1분 기억)
 *         GET https://<워커주소>/?krq=005930,000660      → (v17) 국내 NXT 프리마켓(08:00~08:50)·애프터마켓(15:30~20:00) 가격 (40개까지, 1분 기억) — &debug=1 로 네이버 원문 확인
 *         GET https://<워커주소>/?fund=1                 → (v18) 유동성 — M2·시가총액·예탁금·신용융자·CMA(한국은행 ECOS) + 코스피 PER·PBR·VKOSPI(KRX)
 *                                                          워커 변수 ECOS_KEY 필요 · &debug=1 · &find=낱말 · &items=통계표코드 (아래 '유동성 자료' 설명)
 *                                                          (v19) KRX 는 로그인 요구(LOGOUT) 확인 — &debug=1 이 네이버 지수 항목 전체와 VKOSPI 후보 출처를 시험
 *                                                          (v20) ECOS 통계표·항목 코드를 직접 정함(M2 161Y008 · 시총 901Y014·802Y001 · 예탁금·신용 901Y056 · PER 901Y014)
 *                                                          (v21) 주기별 단위 unitM·unitD 를 따로 돌려줌 (예전엔 일별 단위가 월별을 덮어씀)
 *                                                          (v22) VKOSPI — 공공데이터포털 지수시세정보(파생상품지수), 워커 변수 DATA_GO_KEY 필요
 *                                                          (v24) 각국 증시 PER(뉴욕·일본·런던·상하이 등) — 대만 금융감독위원회 공개 CSV, series.peWorld
 *                                                          (v25) VKOSPI 이름 고르기 바로잡음(가치저변동성 X) · 각국 PER 날짜 읽기 바로잡음 · &pew=1 · &vk=1 확인용
 *         (v26 2026-12-20) ?nonarb= 비차익 — startIdx 가 쪽 번호인지 줄 번호인지 응답으로 가려 넘기고, 최대 750거래일(약 3년)까지 받음.
 *                          예전엔 줄 번호로만 넘겨 1년·3년 기간에 자료가 모자랐다(앱 추세 › 비차익 그래프).
 *                          ?fut= 선물도 최대 330 → 780거래일(26쪽)로 늘림 — 앱 기간 2년·3년용.
 *         (v30 2026-12-23) ?semi=1 반도체 수출물가지수 — ECOS 402Y014 수출물가지수(기본분류)에서 반도체·메모리·D램·플래시 항목을 이름으로 찾아 월별로 돌려줌
 *                          (통화 기준 항목이 있으면 계약통화 → 달러 → 원화 순으로 고름) · &debug=1 로 찾은 항목·후보 이름 확인 (앱 경제 › 반도체)
 *         (v29 2026-12-23) 한국 소비자심리지수(CCSI) — ECOS 511Y002 소비자동향조사 FME(소비자심리지수)·99988(전체), series.ccsi (앱 경제 › 경기)
 *         (v28 2026-12-23) VKOSPI — 이름 하나로 다시 묻고 쪽을 넘겨 2020년부터 전부 받음(예전엔 2024년 6월부터만).
 *         (v27 2026-12-20) ?nonarb= 다음 묶음을 쪽 번호 → 줄 번호 → 날짜(bizdate) 순으로 시험해 '앞 묶음 바로 앞에 이어지는' 방식을 고른다.
 *                          v26 배포 뒤에도 100거래일만 왔다(앱 2년 선택 화면 확인). 응답 diag 에 고른 방식·시험 기록을 남긴다.
 *
 * 이전 판(v1)은 폐지된 finance.naver.com 표(HTTP 410)를 읽어 실패했습니다.
 */
const WORKER_VER = 'v30';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';
/* SEC EDGAR 는 누가 부르는지 밝힌 User-Agent(이름 + 연락처 이메일)를 요구한다. 없으면 403.
   v15 — 이메일은 코드에 쓰지 않고 Cloudflare 워커 설정의 변수 SEC_UA 에서 읽는다
         (Settings › Variables and Secrets › 이름 SEC_UA, 값 예: 'KGResearchBoard 이메일주소').
         이렇게 하면 이 파일을 통째로 다시 붙여넣어도 값이 남는다. 변수가 없으면 아래 기본값(SEC 가 막을 수 있음). */
const SEC_UA = 'KGResearchBoard kghwang1.github.io/research';
let SEC_UA_NOW = SEC_UA;
const API = 'https://stock.naver.com/api/domestic/market/trendProgram';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': '*',
};

function json(obj, status, extra) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, CORS, extra || {}),
  });
}

function kstYmd() {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, '0') + String(d.getUTCDate()).padStart(2, '0');
}

function apiUrl(market, startIdx, pageSize, biz) {
  return API + '?tradeType=KRX&krxMarketType=' + market + '&bizdate=' + (biz || kstYmd()) +
    '&periodType=DAILY&startIdx=' + startIdx + '&pageSize=' + pageSize;
}

async function fetchJson(url) {
  const r = await fetch(url, {
    headers: { 'User-Agent': UA, 'Accept': 'application/json, text/plain, */*',
               'Referer': 'https://stock.naver.com/market/stock/kr/trend/program' },
    cf: { cacheTtl: 0 },
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

function listOf(j) {
  if (Array.isArray(j)) return j;
  return (j && (j.content || j.result || j.items || j.list)) || [];
}

/* 원 → 억원 (소수 1자리) */
function eok(v) {
  const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '').replace('+', ''));
  return isFinite(n) ? +(n / 1e8).toFixed(1) : null;
}

/* JSON 한 줄 → 우리 줄 모양. 날짜가 없거나 비차익 값이 없으면 null */
function toRow(it) {
  const b = String((it && it.bizdate) || '');
  if (!/^\d{8}$/.test(b)) return null;
  const non = eok(it.biDiffPureBuyAmt), arb = eok(it.diffPureBuyAmt), all = eok(it.totalDiffPureBuyAmt);
  if (non == null) return null;
  return { d: b.slice(0, 4) + '-' + b.slice(4, 6) + '-' + b.slice(6, 8), arb: { net: arb }, non: { net: non }, all: { net: all } };
}

/* v27 (2026-12-20): 다음 묶음(과거) 받는 방식을 차례로 시험해 '지금까지 받은 것 바로 앞에 이어지는' 것을 쓴다.
 *   page = startIdx 쪽 번호(1,2,…) · row = startIdx 줄 번호(받은 줄 수) · biz = bizdate 를 가장 오래된 날 전날로 두고 startIdx=0
 *   이어진다 = 새 묶음의 가장 최근 날짜가 지금까지의 가장 오래된 날짜보다 앞이고 15일 안.
 *   한 번 맞는 방식을 찾으면 그것만 쓰고, 이어지지 않으면 멈춘다. 시험 기록은 tried 로 돌려준다(응답 diag).
 *   (v26 은 쪽/줄 두 가지만 가려 100거래일에서 멈췄다.) */
async function collect(market, days) {
  const byDate = new Map(), tried = [];
  let bad = 0, lastErr = '', mode = '';
  const pageSize = Math.min(days, 100);
  const add = got => { for (const r of got) byDate.set(r.d, r); };
  const oldestD = () => { let o = null; for (const k of byDate.keys()) if (!o || k < o) o = k; return o; };
  const get = async (idx, biz) => {
    try { const l = listOf(await fetchJson(apiUrl(market, idx, pageSize, biz))); const got = l.map(toRow).filter(Boolean); bad += l.length - got.length; return got; }
    catch (e) { lastErr = String(e); return null; }
  };
  const first = await get(0);
  if (!first || !first.length) return { rows: [], bad, lastErr, mode, tried };
  add(first);
  const joins = got => {
    if (!got || !got.length) return false;
    const o = oldestD(), nw = got.reduce((m, r) => r.d > m ? r.d : m, '');
    return nw < o && (Date.parse(o) - Date.parse(nw)) / 86400000 <= 15;
  };
  let page = 1;
  for (let guard = 0; guard < 12 && byDate.size < days; guard++) {
    const o = oldestD(), prev = new Date(Date.parse(o) - 86400000).toISOString().slice(0, 10).replace(/-/g, '');
    let got = null, used = '';
    for (const m of (mode ? [mode] : ['page', 'row', 'biz'])) {
      const g = m === 'page' ? await get(page) : m === 'row' ? await get(byDate.size) : await get(0, prev);
      tried.push(m + ':' + (g ? g.length : 'err'));
      if (joins(g)) { got = g; used = m; break; }
    }
    if (!got) break;
    mode = used; add(got); if (mode === 'page') page++;
  }
  let rows = [...byDate.values()].sort((a, b) => a.d < b.d ? -1 : 1);
  for (let i = rows.length - 1; i > 0; i--) { if ((Date.parse(rows[i].d) - Date.parse(rows[i - 1].d)) / 86400000 > 15) { rows = rows.slice(i); break; } }
  return { rows: rows.slice(-days), bad, lastErr, mode, tried };
}

/* ===== 코스피200 선물 투자자별 일별 순매수 (?fut=1, v6 2026-11-27) =====
 * 네이버 매매동향 화면의 '선물' 단추가 쓰는 주소와 같다:
 *   https://stock.naver.com/api/domestic/market/trend/daily?tradeType=KRX&marketType=FUT&bizdate=YYYYMMDD&startIdx=N&pageSize=30
 * netAmounts[] 의 investorGubun 별 diffValue = 순매수(계약), buyPrice/sellPrice = 백만원
 *   9000 외국인 + 9001 기타외국인 = 외국인 · 8000 개인 · 1000~6000(+3100) = 기관 (앱의 현물 매매추이와 같은 묶음)
 * 콜·풋 옵션은 네이버에 투자자별 자료가 없어 받지 않는다. */
const FUT_API = 'https://stock.naver.com/api/domestic/market/trend/daily';
const INS_CODES = new Set(['1000', '2000', '3000', '3100', '4000', '5000', '6000']);
function num(v) { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '').replace('+', '')); return isFinite(n) ? n : 0; }
function futRow(it) {
  const b = String((it && it.bizdate) || '');
  if (!/^\d{8}$/.test(b) || !Array.isArray(it.netAmounts) || !it.netAmounts.length) return null;
  let fgn = 0, ind = 0, ins = 0, fgnBuy = 0, fgnSell = 0, seen = false;
  for (const a of it.netAmounts) {
    const g = String(a.investorGubun || ''), v = num(a.diffValue);
    if (g === '9000' || g === '9001') { fgn += v; fgnBuy += num(a.buyPrice); fgnSell += num(a.sellPrice); seen = true; }
    else if (g === '8000') ind += v;
    else if (INS_CODES.has(g)) ins += v;
  }
  if (!seen) return null;
  return { d: b.slice(0, 4) + '-' + b.slice(4, 6) + '-' + b.slice(6, 8), fgn, ind, ins, fgnAmt: Math.round(fgnBuy - fgnSell) };
}
/* 네이버 선물 자료의 startIdx 는 '몇 번째 줄'이 아니라 '몇 번째 쪽'이다 (v8 에서 바로잡음).
 *   v6 은 startIdx=30 을 불러 30쪽 × 30줄 = 약 900거래일 전(2023년 3월) 자료를 받았고,
 *   v7 은 bizdate 를 과거로 옮겨 봤지만 네이버가 무시해 최근 30줄만 왔다.
 * 그래서 startIdx = 0, 1, 2 … 로 한 쪽(30거래일)씩 과거로 넘긴다. 끝으로 15일 넘게 비는 곳 앞은 버린다(안전장치). */
async function collectFut(days) {
  const byDate = new Map(); let lastErr = '', bad = 0;
  const pages = Math.min(27, Math.ceil(days / 30) + 1);   /* v26: 12 → 27쪽 (하위 요청 27번, 한도 50 안) */
  for (let page = 0; page < pages && byDate.size < days; page++) {
    const url = FUT_API + '?tradeType=KRX&marketType=FUT&bizdate=' + kstYmd() + '&startIdx=' + page + '&pageSize=30';
    let list;
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json, text/plain, */*', 'Referer': 'https://stock.naver.com/market/stock/kr/trend/trader' }, cf: { cacheTtl: 0 } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      list = listOf(await r.json());
    } catch (e) { lastErr = String(e); break; }
    if (!list.length) break;
    const before = byDate.size;
    for (const it of list) { const x = futRow(it); if (x) byDate.set(x.d, x); else bad++; }
    if (byDate.size === before) break;
  }
  let rows = [...byDate.values()].sort((a, b) => a.d < b.d ? -1 : 1);
  for (let i = rows.length - 1; i > 0; i--) { if ((Date.parse(rows[i].d) - Date.parse(rows[i - 1].d)) / 86400000 > 15) { rows = rows.slice(i); break; } }
  return { rows: rows.slice(-days), lastErr, bad };
}

/* ===== CAN SLIM 자료 (?csl=종목코드, v9 2026-11-27) =====
 * 네이버 모바일 증권(m.stock.naver.com)에서 한 종목의 CAN SLIM 채점에 필요한 것을 한 번에 모은다.
 *   basic            : 종목명·시장(코스피/코스닥)
 *   finance/annual   : 연간 재무(매출·영업이익·순이익·EPS·ROE …, 전망 칸 포함)
 *   finance/quarter  : 분기 재무(같은 항목)
 *   price            : 일별 시세(종가·거래량) 약 1년
 *   index …/price    : 같은 시장 지수 일별 종가 약 1년
 *   trend            : 최근 외국인·기관 순매수(수량)·외국인 지분율
 * &debug=1 을 붙이면 각 응답의 원문 앞부분을 함께 돌려준다(형식 확인용). */
const MS = 'https://m.stock.naver.com/api';
async function msGet(path) {
  const r = await fetch(MS + path, { headers: { 'User-Agent': UA, 'Accept': 'application/json, text/plain, */*', 'Referer': 'https://m.stock.naver.com/' }, cf: { cacheTtl: 0 } });
  const t = await r.text();
  let j = null; try { j = JSON.parse(t); } catch (e) {}
  return { status: r.status, text: t, json: j };
}
function nv(v) {
  if (v == null) return null;
  if (typeof v === 'object') v = v.value != null ? v.value : (v.text != null ? v.text : null);
  if (v == null) return null;
  const s = String(v).replace(/,/g, '').replace(/%/g, '').trim();
  if (s === '' || s === '-' || s === 'N/A') return null;
  const n = parseFloat(s); return isFinite(n) ? n : null;
}
/* finance 응답 → {periods:[{key,label,cons}], rows:{항목:[값…]}} */
function parseFin(j) {
  const fi = (j && (j.financeInfo || j.result || j)) || {};
  const tl = fi.trTitleList || fi.titleList || [];
  const periods = tl.map(t => ({ key: String(t.key || t.code || ''), label: String(t.title || t.key || ''), cons: String(t.isConsensus || 'N') === 'Y' }));
  const rows = {};
  for (const r of (fi.rowList || fi.rows || [])) {
    const title = String(r.title || r.name || '').trim(); if (!title) continue;
    const cols = r.columns || r.values || {};
    rows[title] = periods.map(p => nv(cols[p.key]));
  }
  return { periods, rows };
}
function pickArr(j) { return Array.isArray(j) ? j : ((j && (j.result || j.list || j.items || j.priceInfos || j.content)) || []); }
function dOf(it) { const s = String(it.localTradedAt || it.localDate || it.bizdate || it.date || '').slice(0, 10).replace(/\./g, '-'); return /^\d{8}$/.test(s) ? s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8) : s; }
async function pxSeries(path, maxPages) {
  /* 쪽(60일)들을 한꺼번에 받는다 (v11 — 예전엔 차례로 받아 느렸다) */
  const pages = await Promise.all(Array.from({ length: maxPages }, (_, i) => msGet(path + (path.includes('?') ? '&' : '?') + 'pageSize=60&page=' + (i + 1))));
  const out = new Map();
  for (const g of pages) for (const it of pickArr(g.json)) {
    const d = dOf(it); const c = nv(it.closePrice); if (!d || c == null) continue;
    out.set(d, [d, c, nv(it.accumulatedTradingVolume != null ? it.accumulatedTradingVolume : it.tradingVolume)]);
  }
  return { rows: [...out.values()].sort((a, b) => a[0] < b[0] ? -1 : 1), first: pages[0] ? pages[0].text.slice(0, 600) : '' };
}
/* 지수 일별 종가 — 모든 종목이 같으므로 한 번 받아 6시간 같이 쓴다 */
async function idxSeries(market) {
  const cache = caches.default, key = new Request('https://kg-nonarb.cache/__idx1?m=' + market);
  const hit = await cache.match(key);
  if (hit) { try { return await hit.json(); } catch (e) {} }
  const ix = await pxSeries('/index/' + market + '/price', 5);
  const rows = ix.rows.map(r => [r[0], r[1]]);
  if (rows.length >= 30) await cache.put(key, new Response(JSON.stringify(rows), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=21600' } }));
  return rows;
}
async function cslData(code, debug) {
  const W = [], dbg = {};
  const b = await msGet('/stock/' + code + '/basic'); if (debug) dbg.basic = b.text.slice(0, 600);
  const bj = b.json || {};
  const ex = (bj.stockExchangeType && (bj.stockExchangeType.code || bj.stockExchangeType.name)) || bj.stockExchangeName || '';
  /* 시장 구분 — basic 의 sosok 이 '0' 코스피 · '1' 코스닥 (v10 에서 확인) */
  const market = (String(bj.sosok) === '1' || /KQ|KOSDAQ|코스닥/i.test(String(ex))) ? 'KOSDAQ' : 'KOSPI';
  const [fa, fq, tr] = await Promise.all([msGet('/stock/' + code + '/finance/annual'), msGet('/stock/' + code + '/finance/quarter'), msGet('/stock/' + code + '/trend')]);
  if (debug) { dbg.annual = fa.text.slice(0, 900); dbg.quarter = fq.text.slice(0, 600); dbg.trend = tr.text.slice(0, 600); }
  const ann = parseFin(fa.json), qtr = parseFin(fq.json);
  if (!ann.periods.length) W.push('연간 재무를 읽지 못함(HTTP ' + fa.status + ')');
  if (!qtr.periods.length) W.push('분기 재무를 읽지 못함(HTTP ' + fq.status + ')');
  const trend = pickArr(tr.json).map(it => ({ d: dOf(it), f: nv(it.foreignerPureBuyQuant), o: nv(it.organPureBuyQuant), fr: nv(it.foreignerHoldRatio), c: nv(it.closePrice) })).filter(x => x.d);
  if (!trend.length) W.push('외국인·기관 매매를 읽지 못함(HTTP ' + tr.status + ')');
  const [px, idxRows] = await Promise.all([pxSeries('/stock/' + code + '/price', 5), idxSeries(market)]);
  if (debug) { dbg.price = px.first; }
  if (px.rows.length < 30) W.push('주가를 읽지 못함(' + px.rows.length + '일)');
  if (idxRows.length < 30) W.push('지수를 읽지 못함(' + idxRows.length + '일)');
  return { ok: ann.periods.length > 0 || px.rows.length > 30, code, name: bj.stockName || bj.name || '', market,
    ann, qtr, px: px.rows, idx: idxRows, trend, warnings: W, fetchedAt: new Date().toISOString(), debug: debug ? dbg : undefined };
}

/* ===== 미국 종목 CAN SLIM 자료 (?csl=NVDA, v14 2026-12-16) =====
 * 재무: SEC EDGAR XBRL (data.sec.gov) — 회사가 공시한 10-Q·10-K 숫자 그대로
 *   www.sec.gov/files/company_tickers.json            : 티커 → CIK·회사명
 *   data.sec.gov/api/xbrl/companyconcept/CIK…/us-gaap/<항목>.json : 항목 하나의 공시 값 전체
 *   frame 'CY2024Q3' = 달력 3분기에 해당하는 3개월 값, 'CY2024' = 그해 1년 값.
 *   4분기는 따로 공시하지 않는 회사가 많아 '1년 값 − 1~3분기'로 만든다(EPS 는 근사값).
 * 주가·지수: 야후 차트 2년치 — S&P500(^GSPC)
 * 국내 자료와 같은 모양({qtr, ann, px, idx, trend})으로 바꿔 같은 채점 함수(cslScore)를 쓴다.
 * 기관 매수(I)는 미국 자료가 없어 비워 두므로 총점은 나머지 6항목 평균이다. */
const secH = () => ({ 'User-Agent': SEC_UA_NOW, 'Accept': 'application/json', 'Accept-Encoding': 'gzip, deflate' });
let TICK_MAP = null;                 // 워커가 살아 있는 동안 기억 — 티커 → [CIK, 회사명]
async function secCik(tk) {
  const cache = caches.default, key = new Request('https://kg-nonarb.cache/__cik1?t=' + tk);
  const hit = await cache.match(key);
  if (hit) { try { return await hit.json(); } catch (e) {} }
  if (!TICK_MAP) {
    const r = await fetch('https://www.sec.gov/files/company_tickers.json', { headers: secH(), cf: { cacheTtlByStatus: { '200-299': 86400, '400-599': 0 } } });
    if (!r.ok) throw new Error('SEC 티커 목록 HTTP ' + r.status + (r.status === 403 ? ' — 워커 변수 SEC_UA(이름+이메일)를 확인하세요' + (SEC_UA_NOW === SEC_UA ? ' (지금 변수 없음)' : '') : ''));
    const j = await r.json(), m = {};
    for (const k in j) { const x = j[k]; if (x && x.ticker) m[String(x.ticker).toUpperCase()] = [x.cik_str, x.title]; }
    TICK_MAP = m;
  }
  const v = TICK_MAP[tk] || TICK_MAP[tk.replace(/\./g, '-')] || null;
  const o = v ? { cik: v[0], title: v[1] } : { cik: null };
  await cache.put(key, new Response(JSON.stringify(o), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=604800' } }));
  return o;
}
async function secConcept(cik, tax, tag) {
  const url = 'https://data.sec.gov/api/xbrl/companyconcept/CIK' + String(cik).padStart(10, '0') + '/' + tax + '/' + tag + '.json';
  const r = await fetch(url, { headers: secH(), cf: { cacheTtlByStatus: { '200-299': 43200, '400-599': 0 } } });
  if (!r.ok) return null;
  try { return await r.json(); } catch (e) { return null; }
}
/* 항목 후보를 차례로 받아, 가장 최근까지 값이 있는 것을 쓴다 */
async function secFirst(cik, cands, unitTest) {
  let best = null;
  for (const [tax, tag] of cands) {
    const j = await secConcept(cik, tax, tag); if (!j || !j.units) continue;
    const uk = Object.keys(j.units).find(unitTest); if (!uk) continue;
    const facts = j.units[uk] || []; if (!facts.length) continue;
    const last = facts.reduce((m, f) => (f.end > m ? f.end : m), '');
    if (!best || last > best.last) best = { tag, facts, last };
    if (last >= new Date(Date.now() - 200 * 86400000).toISOString().slice(0, 10)) break;   // 최근 것이면 더 찾지 않는다
  }
  return best;
}
/* 공시 값 → 분기(키 '2024Q3')·연간(키 '2024') 표 */
function secQA(facts) {
  const q = new Map(), a = new Map();
  for (const f of (facts || [])) {
    if (!f.frame || !f.start || f.val == null) continue;
    const dur = (Date.parse(f.end) - Date.parse(f.start)) / 86400000;
    let m = /^CY(\d{4})Q([1-4])$/.exec(f.frame);
    if (m && dur >= 75 && dur <= 105) { q.set(m[1] + 'Q' + m[2], { v: f.val, end: f.end }); continue; }
    m = /^CY(\d{4})$/.exec(f.frame);
    if (m && dur >= 340 && dur <= 390) a.set(m[1], { v: f.val, end: f.end });
  }
  for (const [y, av] of a) {
    const k = y + 'Q4';
    if (!q.has(k) && q.has(y + 'Q1') && q.has(y + 'Q2') && q.has(y + 'Q3'))
      q.set(k, { v: +(av.v - q.get(y + 'Q1').v - q.get(y + 'Q2').v - q.get(y + 'Q3').v).toFixed(4), end: av.end, derived: true });
  }
  return { q, a };
}
async function yhDaily(sym, range) {
  const r = await fetch(YH + encodeURIComponent(sym) + '?range=' + (range || '2y') + '&interval=1d', { headers: { 'User-Agent': UA, 'Accept': 'application/json' }, cf: { cacheTtl: 1800 } });
  if (!r.ok) return { rows: [], name: '', status: r.status };
  const j = await r.json(); const res = j && j.chart && j.chart.result && j.chart.result[0];
  if (!res) return { rows: [], name: '' };
  const ts = res.timestamp || [], qq = (res.indicators && res.indicators.quote && res.indicators.quote[0]) || {}, off = (res.meta && res.meta.gmtoffset) || 0;
  const out = new Map();
  ts.forEach((t, i) => { const c = qq.close && qq.close[i]; if (c == null) return;
    const d = new Date((t + off) * 1000).toISOString().slice(0, 10); out.set(d, [d, +c, qq.volume ? qq.volume[i] : null]); });
  return { rows: [...out.values()].sort((a, b) => a[0] < b[0] ? -1 : 1), name: (res.meta && (res.meta.longName || res.meta.shortName)) || '' };
}
async function spxSeries() {
  const cache = caches.default, key = new Request('https://kg-nonarb.cache/__idx1?m=SPX');
  const hit = await cache.match(key);
  if (hit) { try { return await hit.json(); } catch (e) {} }
  const rows = (await yhDaily('^GSPC', '2y')).rows.map(r => [r[0], r[1]]);
  if (rows.length >= 30) await cache.put(key, new Response(JSON.stringify(rows), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=21600' } }));
  return rows;
}
const isUsTk = c => /^[A-Z][A-Z0-9.\-]{0,9}$/.test(c) && !/^\d/.test(c);
async function cslDataUS(tk, debug) {
  const W = [], dbg = {};
  const [ci, pxr, idx] = await Promise.all([secCik(tk).catch(e => ({ cik: null, err: String(e) })), yhDaily(tk, '2y'), spxSeries()]);
  if (pxr.rows.length < 30) W.push('주가를 읽지 못함(' + pxr.rows.length + '일' + (pxr.status ? ', HTTP ' + pxr.status : '') + ')');
  if (idx.length < 30) W.push('S&P500 을 읽지 못함');
  let qtr = { periods: [], rows: {} }, ann = { periods: [], rows: {} };
  if (!ci.cik) W.push(ci.err || 'SEC 에 등록된 회사가 아님(ETF·외국 기업 등) — 재무 항목은 비워 둡니다');
  else {
    const isEps = u => /\/shares$/i.test(u), isUsd = u => u === 'USD';
    const [eps, rev, ni, eq] = await Promise.all([
      secFirst(ci.cik, [['us-gaap', 'EarningsPerShareDiluted'], ['us-gaap', 'EarningsPerShareBasic'], ['us-gaap', 'EarningsPerShareBasicAndDiluted'], ['ifrs-full', 'DilutedEarningsLossPerShare']], isEps),
      secFirst(ci.cik, [['us-gaap', 'RevenueFromContractWithCustomerExcludingAssessedTax'], ['us-gaap', 'Revenues'], ['us-gaap', 'SalesRevenueNet'], ['ifrs-full', 'Revenue']], isUsd),
      secFirst(ci.cik, [['us-gaap', 'NetIncomeLoss'], ['ifrs-full', 'ProfitLossAttributableToOwnersOfParent']], isUsd),
      secFirst(ci.cik, [['us-gaap', 'StockholdersEquity'], ['ifrs-full', 'EquityAttributableToOwnersOfParent']], isUsd),
    ]);
    if (debug) dbg.tags = { eps: eps && eps.tag, rev: rev && rev.tag, ni: ni && ni.tag, eq: eq && eq.tag };
    const E = secQA(eps && eps.facts), R = secQA(rev && rev.facts), N = secQA(ni && ni.facts);
    /* 분기 — 최근 12분기 */
    const qk = [...new Set([...E.q.keys(), ...N.q.keys(), ...R.q.keys()])].sort().slice(-12);
    qtr = { periods: qk.map(k => ({ key: k, label: k.slice(0, 4) + '.Q' + k.slice(5), cons: false })),
            rows: { 'EPS': qk.map(k => E.q.has(k) ? E.q.get(k).v : null), '매출액': qk.map(k => R.q.has(k) ? R.q.get(k).v : null),
                    '당기순이익': qk.map(k => N.q.has(k) ? N.q.get(k).v : null) } };
    /* 연간 — 최근 5년, ROE = 그해 순이익 ÷ 그해 말 자본 */
    const eqByEnd = new Map(); ((eq && eq.facts) || []).forEach(f => { if (!f.start && f.val) eqByEnd.set(f.end, f.val); });
    const ak = [...new Set([...E.a.keys(), ...N.a.keys()])].sort().slice(-5);
    ann = { periods: ak.map(k => ({ key: k, label: k, cons: false })),
            rows: { 'EPS': ak.map(k => E.a.has(k) ? E.a.get(k).v : null),
                    'ROE': ak.map(k => { const n = N.a.get(k); if (!n) return null; const e = eqByEnd.get(n.end); return e ? +(n.v / e * 100).toFixed(2) : null; }) } };
    if (!qk.length) W.push('SEC 분기 재무를 찾지 못함');
    if ([...E.q.values()].some(x => x.derived)) W.push('4분기 EPS 는 1년 값에서 1~3분기를 뺀 근사값');
  }
  const ok = pxr.rows.length > 30 || qtr.periods.length > 0;
  return { ok, code: tk, name: (ci && ci.title) || pxr.name || tk, market: 'US', ann, qtr, px: pxr.rows, idx, trend: [],
    src: 'SEC EDGAR XBRL(재무) · Yahoo(주가·S&P500)', ver: WORKER_VER, secUaFromVar: SEC_UA_NOW !== SEC_UA, warnings: W, fetchedAt: new Date().toISOString(), debug: debug ? dbg : undefined };
}

/* ===== CAN SLIM 채점 (?cslscore=코드,코드,코드 — 한 번에 3종목까지, v11 2026-11-27) =====
 * 아래 채점 함수는 index.html 의 것을 그대로 옮겼다 — 앱 화면과 점수가 같아야 한다. 기준을 고치면 양쪽을 함께 고칠 것.
 * 종목마다 네이버 9번(기본·재무2·수급·주가5) + 지수는 공유. 점수는 6시간 기억한다. */
const narbCol = v => v > 0 ? '#ef5350' : (v < 0 ? '#2e9e4f' : '#8b92a6');
const cslMk = D => D.market === 'US' ? 'S&P500' : (D.market === 'KOSDAQ' ? '코스닥' : '코스피');
function cslRow(F, names){                       /* 재무 항목 찾기 — 이름이 조금 달라도 찾는다 */
  const keys=Object.keys((F&&F.rows)||{});
  for(const n of names){ const k=keys.find(x=>x.replace(/\s/g,'')===n); if(k) return F.rows[k]; }
  for(const n of names){ const k=keys.find(x=>x.replace(/\s/g,'').indexOf(n)===0); if(k) return F.rows[k]; }
  return null;
}
const cslPct=(a,b)=>(a==null||b==null||b===0)?null:(a-b)/Math.abs(b)*100;
const cslLvl=(v,steps)=>{ for(const [t,s] of steps) if(v>=t) return s; return 0; };
const cslF=(v,d=1,u='%')=>(v==null||!isFinite(v))?'-':((v>0?'+':'')+(d===0?Math.round(v).toLocaleString('en-US'):v.toFixed(d))+u);
function cslMA(arr, n, end){ if(end+1<n) return null; let s=0; for(let i=end-n+1;i<=end;i++) s+=arr[i]; return s/n; }
function cslScore(D){
  const out={};
  /* C — 최근 실적 분기 EPS 전년 같은 분기 대비 */
  {
    const Q=D.qtr||{periods:[],rows:{}}, P=Q.periods||[];
    const eps=cslRow(Q,['EPS','주당순이익']), ni=cslRow(Q,['지배주주순이익','당기순이익','순이익']), sal=cslRow(Q,['매출액','매출','영업수익']);
    const base=eps||ni, act=P.map((p,i)=>!p.cons && base && base[i]!=null ? i : -1).filter(i=>i>=0);
    const it={k:'C', nm:'최근 분기 이익', score:null, lines:[]};
    const i=act.length?act[act.length-1]:-1;
    if(i>=0){
      const key=P[i].key, prevKey=String(+key.slice(0,4)-1)+key.slice(4), j=P.findIndex(p=>p.key===prevKey);
      if(j>=0 && base[j]!=null){
        const a=base[i], b=base[j], g=cslPct(a,b), sg=sal?cslPct(sal[i],sal[j]):null;
        if(b<=0 && a>0){ it.score=70; it.lines.push(`${P[i].label} ${eps?'EPS':'순이익'} ${a.toLocaleString()} — 전년 같은 분기 적자에서 <b>흑자 전환</b>`); }
        else { it.score=cslLvl(g,[[25,100],[15,70],[0,40]]); it.lines.push(`${P[i].label} ${eps?'EPS':'순이익'} ${a.toLocaleString()} (전년 ${b.toLocaleString()}) → <b>${cslF(g)}</b>`); }
        if(sg!=null) it.lines.push(`같은 분기 매출 ${cslF(sg)}${sg>=25?' — 매출도 25% 넘게 늘었습니다':''}`);
        /* 증가 속도 — 직전 분기의 전년 대비와 비교 */
        if(act.length>=2){ const i2=act[act.length-2], k2=P[i2].key, j2=P.findIndex(p=>p.key===String(+k2.slice(0,4)-1)+k2.slice(4));
          if(j2>=0){ const g2=cslPct(base[i2],base[j2]); if(g2!=null && g!=null) it.lines.push(`직전 분기 ${cslF(g2)} → 이번 ${cslF(g)} : 증가 속도 <b>${g>g2?'빨라짐':'느려짐'}</b>`); } }
      } else it.lines.push('전년 같은 분기 자료가 없어 비교하지 못했습니다.');
    } else it.lines.push('분기 실적을 읽지 못했습니다.');
    out.C=it;
  }
  /* A — 연간 EPS 3년 연평균 + ROE */
  {
    const A=D.ann||{periods:[],rows:{}}, P=A.periods||[];
    const eps=cslRow(A,['EPS','주당순이익'])||cslRow(A,['지배주주순이익','당기순이익']), roe=cslRow(A,['ROE','ROE(지배주주)','자기자본이익률']);
    const act=P.map((p,i)=>!p.cons && eps && eps[i]!=null ? i : -1).filter(i=>i>=0);
    const it={k:'A', nm:'연간 이익', score:null, lines:[]};
    if(act.length>=2){
      const use=act.slice(-4), v=use.map(i=>eps[i]), yrs=use.length-1, a=v[v.length-1], b=v[0];
      const gs=use.slice(1).map((ix,k)=>cslPct(eps[ix], eps[use[k]]));
      const cagr=(a>0&&b>0)?(Math.pow(a/b,1/yrs)-1)*100:null;
      const gScore=cagr!=null?cslLvl(cagr,[[25,100],[15,70],[0,40]]):(a>b?40:0);
      it.lines.push(`연간 ${cslRow(A,['EPS','주당순이익'])?'EPS':'순이익'}: ${use.map(ix=>P[ix].label.replace(/\.$/,'')+' '+eps[ix].toLocaleString()).join(' → ')}`);
      it.lines.push(`해마다 ${gs.map(g=>cslF(g,0)).join(', ')} · ${yrs}년 연평균 <b>${cslF(cagr)}</b>`);
      let rScore=null; const ri=roe?use.slice().reverse().find(ix=>roe[ix]!=null):null;
      if(ri!=null){ const r=roe[ri]; rScore=r>=17?100:r>=10?50:0; it.lines.push(`ROE ${r.toFixed(1)}% (${P[ri].label.replace(/\.$/,'')}) — 기준 17% ${r>=17?'충족':'미달'}`); }
      it.score=Math.round(rScore==null?gScore:gScore*.7+rScore*.3);
      const nx=P.findIndex((p,i)=>p.cons && eps[i]!=null && i>use[use.length-1]);
      if(nx>=0) it.lines.push(`다음 해 전망 ${P[nx].label.replace(/\.$/,'')} ${eps[nx].toLocaleString()} (${cslF(cslPct(eps[nx],a))})`);
    } else it.lines.push('연간 실적이 2년치 이상 없어 채점하지 못했습니다.');
    out.A=it;
  }
  /* N·S·L — 주가 */
  const px=D.px||[], C=px.map(r=>r[1]), V=px.map(r=>r[2]), n=px.length;
  {
    const it={k:'N', nm:'신고가 부근', score:null, lines:[]};
    if(n>=60){
      const w=C.slice(-250), hi=Math.max(...w), hiI=w.lastIndexOf(hi), last=C[n-1], dist=(last/hi-1)*100;
      it.score = dist>=-5?100:dist>=-15?70:dist>=-25?30:0;
      const hiD=px.slice(-250)[hiI][0];
      it.lines.push(`현재가 ${last.toLocaleString()} · 52주 최고 ${hi.toLocaleString()} (${hiD.slice(5).replace('-','/')}) → 최고가에서 <b>${dist.toFixed(1)}%</b>`);
      if(w.length-1-hiI<=10) it.lines.push('최근 10거래일 안에 <b>52주 신고가</b>를 새로 썼습니다.');
      it.lines.push('신제품·신사업 같은 <b>새 동력</b>은 숫자로 잴 수 없어 직접 확인이 필요합니다.');
    } else it.lines.push('주가 자료가 부족합니다.');
    out.N=it;
  }
  {
    const it={k:'S', nm:'수급(거래량)', score:null, lines:[]};
    if(n>=55 && V.slice(-51).every(v=>v!=null)){
      let up=0, dn=0, nu=0, nd=0;
      for(let i=n-50;i<n;i++){ if(C[i]>C[i-1]){ up+=V[i]; nu++; } else if(C[i]<C[i-1]){ dn+=V[i]; nd++; } }
      const ratio=dn?up/dn:null, avg=V.slice(-51,-1).reduce((a,b)=>a+b,0)/50, lv=V[n-1]/avg;
      it.score=ratio==null?null:ratio>=1.3?100:ratio>=1.1?70:ratio>=0.9?40:0;
      it.lines.push(`최근 50거래일: 오른 날 ${nu}일 거래량 ${Math.round(up/Math.max(nu,1)).toLocaleString()}/일 · 내린 날 ${nd}일 ${Math.round(dn/Math.max(nd,1)).toLocaleString()}/일`);
      it.lines.push(`오른 날 ÷ 내린 날 거래량 합계 <b>${ratio==null?'-':ratio.toFixed(2)+'배'}</b> — ${ratio>=1.1?'사 모으는 쪽(매집)':ratio>=0.9?'뚜렷하지 않음':'팔아 치우는 쪽(분산)'}`);
      it.lines.push(`마지막 거래일 거래량은 50일 평균의 ${(lv*100).toFixed(0)}%${lv>=1.4&&C[n-1]>C[n-2]?' — <b>거래량 실린 상승</b>':''}`);
    } else it.lines.push('거래량 자료가 부족합니다.');
    out.S=it;
  }
  {
    const it={k:'L', nm:'주도주(상대강도)', score:null, lines:[]};
    const IX=D.idx||[], im=new Map(IX.map(r=>[r[0],r[1]]));
    const ret=(k)=>{ if(n<=k) return null; const a=px[n-1], b=px[n-1-k]; const ia=im.get(a[0]), ib=im.get(b[0]); if(ia==null||ib==null) return null;
      return {s:(a[1]/b[1]-1)*100, i:(ia/ib-1)*100, rel:((a[1]/b[1])/(ia/ib)-1)*100}; };
    const r3=ret(63), r12=ret(Math.min(249,n-1)), mk=cslMk(D);
    if(r3 && r12){
      const rel=r3.rel*.4+r12.rel*.6;
      it.score=rel>=30?100:rel>=10?70:rel>=0?40:0;
      it.lines.push(`3개월 ${cslF(r3.s)} (${mk} ${cslF(r3.i)}) · 1년 ${cslF(r12.s)} (${mk} ${cslF(r12.i)})`);
      it.lines.push(`${mk} 대비 초과수익 3개월 ${cslF(r3.rel)} · 1년 ${cslF(r12.rel)} → 가중 <b>${cslF(rel,1,'%p')}</b>`);
      it.lines.push('업종 안 순위는 비교하지 못했습니다. 같은 업종 1~2등인지는 따로 확인하세요.');
    } else it.lines.push('주가·지수 날짜를 맞추지 못했습니다.');
    out.L=it;
  }
  {
    const it={k:'I', nm:'기관·외국인 매수', score:null, lines:[]};
    const T=(D.trend||[]).slice().sort((a,b)=>a.d<b.d?-1:1);
    if(T.length){
      const f=T.reduce((a,r)=>a+(r.f||0),0), o=T.reduce((a,r)=>a+(r.o||0),0);
      it.score=(f>0&&o>0)?100:(f+o>0)?60:(f>0||o>0)?30:0;
      const fr0=T.find(r=>r.fr!=null), fr1=T.slice().reverse().find(r=>r.fr!=null);
      it.lines.push(`최근 ${T.length}거래일(${T[0].d.slice(5).replace('-','/')}~${T[T.length-1].d.slice(5).replace('-','/')}) 외국인 <b style="color:${narbCol(f)}">${cslF(f,0,'주')}</b> · 기관 <b style="color:${narbCol(o)}">${cslF(o,0,'주')}</b>`);
      if(fr0&&fr1) it.lines.push(`외국인 지분율 ${fr0.fr.toFixed(2)}% → ${fr1.fr.toFixed(2)}% (${cslF(fr1.fr-fr0.fr,2,'%p')})`);
    } else it.lines.push(D.market==='US' ? '미국 종목은 기관 순매수 자료를 받지 못해 이 항목은 총점에서 뺍니다.' : '외국인·기관 매매 자료가 없습니다.');
    out.I=it;
  }
  {
    const it={k:'M', nm:'시장 방향', score:null, lines:[]};
    const IC=(D.idx||[]).map(r=>r[1]), m=IC.length, mk=cslMk(D);
    if(m>=60){
      const last=IC[m-1], ma50=cslMA(IC,50,m-1), ma50p=cslMA(IC,50,m-11), ma200=m>=200?cslMA(IC,200,m-1):null;
      const a50=last>ma50, up50=ma50>ma50p, a200=ma200==null?null:last>ma200;
      it.score=(a50&&up50&&a200!==false)?100:a50?60:a200?30:0;
      it.lines.push(`${mk} ${last.toLocaleString(undefined,{maximumFractionDigits:2})} · 50일선 ${ma50.toFixed(0)} (${a50?'위':'아래'}, ${up50?'오르는 중':'내리는 중'})${ma200!=null?` · 200일선 ${ma200.toFixed(0)} (${a200?'위':'아래'})`:''}`);
      it.lines.push(it.score>=60?'지수가 상승 추세 쪽 — 매수해도 되는 시장':'지수가 하락 추세 쪽 — <b>새로 사지 않는 것이 원칙</b>');
    } else it.lines.push('지수 자료가 부족합니다.');
    out.M=it;
  }
  return out;
}
function cslTotal(S) {
  const K = ['C', 'A', 'N', 'S', 'L', 'I', 'M'], got = K.map(k => S[k].score).filter(v => v != null);
  return { total: got.length ? Math.round(got.reduce((a, b) => a + b, 0) / got.length) : null, s: Object.fromEntries(K.map(k => [k, S[k].score])) };
}
async function cslScoreOne(code) {
  const us = !/^\d[0-9A-Z]{5}$/.test(code);
  const cache = caches.default, key = new Request('https://kg-nonarb.cache/__cs1?c=' + code);
  const hit = await cache.match(key);
  if (hit) { try { return await hit.json(); } catch (e) {} }
  const d = us ? await cslDataUS(code, false) : await cslData(code, false);
  if (!d.ok) return { code, ok: false, warnings: d.warnings };
  /* 미국 — SEC 재무가 없으면(ETF 등) 주가 항목만으로 점수가 부풀므로 채점하지 않는다 */
  if (us && !d.qtr.periods.length) return { code, ok: false, warnings: d.warnings };
  const t = cslTotal(cslScore(d));
  const o = { code, ok: true, name: d.name, market: d.market, total: t.total, s: t.s, at: new Date().toISOString() };
  await cache.put(key, new Response(JSON.stringify(o), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=21600' } }));
  return o;
}
/* 받은 코드 정리 — 국내 6자리 그대로, 미국은 'US:' 를 떼고 대문자 티커 */
function cslCode(c) {
  const s = String(c || '').trim().toUpperCase().replace(/^US:/, '');
  if (/^\d[0-9A-Z]{5}$/.test(s)) return s;
  return isUsTk(s) ? s : '';
}

/* ===== 미국 장 상태 + 장전·시간외 가격 (?usq=AAPL,NVDA … 40개까지, v12 2026-12-02) =====
 * 야후 파이낸스 차트(includePrePost=true)의 meta.currentTradingPeriod 로 지금이 장전/정규장/시간외/휴장인지 가리고,
 * 정규장 밖이면 장전·시간외 마지막 체결가와 직전 정규장 종가 대비 등락률을 돌려준다.
 * 현재가(정규장 가격) 자체는 앱이 지금처럼 quote 워커 ?symbols= 로 받는다 — 이 주소는 그 옆에 붙일 정보만 준다. */
const YH = 'https://query1.finance.yahoo.com/v8/finance/chart/';
function etParts(sec, off) { const d = new Date((sec + (off || 0)) * 1000); return { md: (d.getUTCMonth() + 1) + '/' + d.getUTCDate(), hm: String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') }; }
async function usqOne(sym) {
  const r = await fetch(YH + encodeURIComponent(sym) + '?range=1d&interval=5m&includePrePost=true', { headers: { 'User-Agent': UA, 'Accept': 'application/json' }, cf: { cacheTtl: 30 } });
  if (!r.ok) return { s: sym, ok: false, error: 'HTTP ' + r.status };
  const j = await r.json(); const res = j && j.chart && j.chart.result && j.chart.result[0];
  if (!res || !res.meta) return { s: sym, ok: false, error: '자료 없음' };
  const m = res.meta, tp = m.currentTradingPeriod || {}, now = Math.floor(Date.now() / 1000), off = m.gmtoffset || 0;
  const inn = p => p && now >= p.start && now < p.end;
  const state = inn(tp.regular) ? 'REGULAR' : inn(tp.pre) ? 'PRE' : inn(tp.post) ? 'POST' : 'CLOSED';
  const reg = m.regularMarketPrice != null ? +m.regularMarketPrice : null, regTime = m.regularMarketTime || null;
  /* 장외 마지막 체결가: 정규장 시작 전(장전) 또는 정규장 끝 뒤(시간외) 봉 중 마지막 값 */
  const ts = res.timestamp || [], cl = (res.indicators && res.indicators.quote && res.indicators.quote[0] && res.indicators.quote[0].close) || [];
  let ext = null, extTime = null, extKind = null;
  const rs = tp.regular && tp.regular.start, re = tp.regular && tp.regular.end;
  for (let i = ts.length - 1; i >= 0; i--) {
    if (cl[i] == null) continue;
    if (state === 'PRE' ? (ts[i] < rs) : (state !== 'REGULAR' && ts[i] >= re)) { ext = +cl[i]; extTime = ts[i]; extKind = state === 'PRE' ? 'pre' : 'post'; }
    break;
  }
  if (state === 'REGULAR') { ext = null; extKind = null; }
  const extRate = (ext != null && reg) ? +((ext / reg - 1) * 100).toFixed(2) : null;
  /* live — 마지막 정규 체결이 20분 안이면 '값이 움직이는 중'(장중·선물·환율·코인). 아니면 종가에 멈춘 것 (v13) */
  const live = !!(regTime && now - regTime <= 20 * 60);
  return { s: sym, ok: true, state, live, reg, regDate: regTime ? etParts(regTime, off).md : null, regHm: regTime ? etParts(regTime, off).hm : null,
    ext: ext != null ? +ext.toFixed(2) : null, extRate, extKind, extHm: extTime ? etParts(extTime, off).hm : null,
    etNow: etParts(now, off).hm, tz: m.exchangeTimezoneName || '' };
}

/* ===== 국내 NXT 프리마켓·애프터마켓 가격 (?krq=005930,000660 … 40개까지, v17 2026-12-18) =====
 * 앱(index.html ensureKrExt)이 포트 표(한국(체)·코스피200·코스닥100)의 장전·시간외 가격 칸에 쓴다.
 * 출처: 네이버 실시간 시세 https://polling.finance.naver.com/api/realtime/domestic/stock/<코드,코드…>
 *   datas[] 한 줄 = 한 종목. 정규장 값은 closePrice·compareToPreviousClosePrice·fluctuationsRatio,
 *   NXT 장외 값은 overMarketPriceInfo 안에 따로 — overMarketStatus 'OPEN' 이면 거래 중, overPrice = 마지막 체결가.
 * 돌려주는 줄: { c, ok, nxt(NXT 종목인가), open(지금 NXT 거래 중인가), price, rate2(전일 종가 대비 %), session 'PRE'|'POST', at 'HH:MM' }
 *   전일 종가: 장전(정오 전)에는 closePrice 가 곧 전일 종가, 장 마감 뒤에는 closePrice − 전일 대비.
 * 네이버 항목 이름은 공개 문서가 없어 여러 이름을 차례로 찾는다. 이상하면 &debug=1 로 원문을 본다. */
const NPOLL = 'https://polling.finance.naver.com/api/realtime/domestic/stock/';
function kn(v) {                         /* '1,234' · '+0.5' · {value:…} → 숫자 */
  if (v == null) return null;
  if (typeof v === 'object') v = v.value != null ? v.value : (v.text != null ? v.text : null);
  if (v == null) return null;
  const s = String(v).replace(/[,+%\s]/g, '');
  if (s === '' || s === '-' || s === 'N/A') return null;
  const n = parseFloat(s); return isFinite(n) ? n : null;
}
function krqRow(d) {
  const c = String(d.itemCode || d.symbolCode || d.code || '').trim().toUpperCase();
  const om = d.overMarketPriceInfo || d.overMarketInfo || null;
  const close = kn(d.closePrice);
  let chg = kn(d.compareToPreviousClosePrice); const ratio = kn(d.fluctuationsRatio);
  if (chg != null && ratio != null && ((chg > 0 && ratio < 0) || (chg < 0 && ratio > 0))) chg = -chg;   /* 부호 없이 오는 경우 */
  const k = new Date(Date.now() + 9 * 3600 * 1000), min = k.getUTCHours() * 60 + k.getUTCMinutes();
  const st = String((om && (om.tradingSessionType || om.overMarketSessionType || om.sessionType)) || '');
  const session = /PRE/i.test(st) ? 'PRE' : /AFTER|POST/i.test(st) ? 'POST' : (min < 12 * 60 ? 'PRE' : 'POST');
  const base = close == null ? null : (session === 'PRE' ? close : (chg != null ? close - chg : (ratio != null ? close / (1 + ratio / 100) : null)));
  const price = om ? kn(om.overPrice != null ? om.overPrice : om.closePrice) : null;
  const open = !!om && String(om.overMarketStatus || om.marketStatus || '').toUpperCase() === 'OPEN';
  const t = om && String(om.localTradedAt || om.tradedAt || '');
  const at = t && /T\d\d:\d\d/.test(t) ? t.slice(t.indexOf('T') + 1, t.indexOf('T') + 6) : null;
  const rate2 = (price != null && base) ? +((price / base - 1) * 100).toFixed(2) : null;
  return { c, ok: true, nxt: !!om, open, price, rate2, session, at, base: base != null ? Math.round(base) : null, krx: close };
}
async function krqFetch(codes, dbg) {
  const r = await fetch(NPOLL + codes.join(','), { headers: { 'User-Agent': UA, 'Accept': 'application/json, text/plain, */*', 'Referer': 'https://m.stock.naver.com/' }, cf: { cacheTtl: 0 } });
  const t = await r.text();
  if (dbg && !dbg.raw) dbg.raw = 'HTTP ' + r.status + ' ' + t.slice(0, 1500);
  let j = null; try { j = JSON.parse(t); } catch (e) {}
  return (j && (j.datas || j.result || j.items)) || [];
}
async function krqAll(codes, debug) {
  const dbg = debug ? {} : null, got = new Map();
  /* 먼저 한 번에(쉼표로 묶어) 묻고, 빠진 종목은 하나씩 다시 묻는다(무료 워커 하위 요청 한도 50 안에서) */
  try { for (const d of await krqFetch(codes, dbg)) { const x = krqRow(d); if (x.c) got.set(x.c, x); } } catch (e) { if (dbg) dbg.err = String(e); }
  const miss = codes.filter(c => !got.has(c)).slice(0, 40);
  await Promise.all(miss.map(async c => { try { const a = await krqFetch([c], dbg); if (a[0]) { const x = krqRow(a[0]); got.set(c, Object.assign(x, { c })); } } catch (e) {} }));
  const items = codes.map(c => got.get(c) || { c, ok: false, error: '자료 없음' });
  return { items, dbg };
}

/* ===== 유동성 자료 (?fund=1, v18 2026-12-18) =====
 * 앱 경제 › 유동성 화면이 쓴다. 지표: M2 대비 시가총액 · M2 대비 예탁금(+CMA) · 신용융자 잔고 ÷ 시가총액 · 코스피 PER·PBR · VKOSPI
 *
 * ① 한국은행 ECOS 공개 API (M2·시가총액·고객예탁금·신용융자·CMA)
 *    인증키는 코드에 쓰지 않고 워커 설정 변수 ECOS_KEY 에서 읽는다 (Settings › Variables and Secrets › 이름 ECOS_KEY).
 *    통계표·항목 코드는 ECOS 목록에서 이름으로 찾아(아래 FUND_T) 7일 기억한다. 무엇을 골랐는지는 응답의 series.<키>.stat/item/name 에 나온다.
 *    잘못 골랐으면 &debug=1 · &find=낱말 · &items=통계표코드 로 확인해 FUND_FIX 에 코드를 직접 적는다.
 * ② 코스피 PER·PBR, VKOSPI — KRX 정보데이터시스템(data.krx.co.kr). KRX 가 로그인을 요구하면 비어 있고 warnings 에 적힌다.
 *    &debug=1 은 네이버 지수 화면 자료와 금융투자협회 FreeSIS 도 시험해 원문 앞부분을 보여 준다(다른 출처를 고르려고).
 *
 * 호출:  ?fund=1              → { ok, series:{ m2, mcapK, mcapQ, dep, credit, cma, per, pbr, vkospi }, warnings }
 *                               각 series = { name, unit, stat, item, m:[['YYYY-MM', 값]…], d:[['YYYY-MM-DD', 값]…] }  (값은 출처 단위 그대로)
 *        ?fund=1&debug=1      → 고른 통계표·항목, 후보 목록, 다른 출처 시험 결과
 *        ?fund=1&find=예탁금   → ECOS 통계표 중 이름에 낱말이 든 것
 *        ?fund=1&items=802Y001 → 그 통계표의 항목 목록
 */
const ECOS = 'https://ecos.bok.or.kr/api/';
let ECOS_KEY = '';
/* 이름으로 찾기 — tbl: 통계표 이름(하나라도 맞으면) · item: 항목 이름(모두 맞아야) · pref: 통계표 이름에 있으면 먼저 */
const FUND_T = {
  m2:     { nm: 'M2(광의통화)',       tbl: [/M2/, /광의통화/], pref: [/말잔/, /원계열/], item: [/^(M2|광의통화)|합계|^계$/] },
  mcapK:  { nm: '코스피 시가총액',     tbl: [/주식/, /증권/], pref: [/주식시장/], item: [/시가총액/, /KOSPI|코스피|유가증권/] },
  mcapQ:  { nm: '코스닥 시가총액',     tbl: [/주식/, /증권/], pref: [/주식시장/], item: [/시가총액/, /KOSDAQ|코스닥/] },
  dep:    { nm: '고객(투자자)예탁금', tbl: [/증시/, /증권/, /주식/, /투자자/], pref: [/자금/], item: [/예탁금/] },
  credit: { nm: '신용융자 잔고',       tbl: [/증시/, /증권/, /주식/, /신용/], pref: [/자금/], item: [/신용(융자|공여|거래|잔고)/] },
  cma:    { nm: 'CMA 잔고',            tbl: [/CMA/, /증권/, /수신/], pref: [/CMA/], item: [/CMA/] },
  per:    { nm: '코스피 PER',          tbl: [/주식시장\(월/], pref: [], item: [/KOSPI_주가이익비율/] },
  ccsi:   { nm: '소비자심리지수(CCSI)', tbl: [/소비자동향/], pref: [/전국/], item: [/소비자심리지수/] },   /* v29 */
};
/* 직접 정한 코드 (v20 2026-12-18 — ECOS 목록에서 확인) · 이름 찾기보다 먼저 쓴다. 하위 요청 수도 줄어든다
 *   161Y008 M2 상품별 구성내역(말잔, 원계열): BBGA00 M2 · BBGA08 CMA (십억원, 2003.10~)
 *   901Y014 주식시장(월,년): 1040000 KOSPI_시가총액 · 2040000 KOSDAQ_시가총액 (천원) · 1110000 KOSPI_주가이익비율 (배)
 *   802Y001 주식시장(일): 0183000 시가총액(유가증권시장) (억원) — 코스닥 일별 시총은 없음
 *   901Y056 증시주변자금동향(월): S23A 투자자 예탁금 · S23E 신용융자 잔고 (원, 1998.06~) */
const FUND_FIX = {
  m2:     [{ stat: '161Y008', item: 'BBGA00', cyc: 'M', tblNm: 'M2 상품별 구성내역(말잔, 원계열)' }],
  cma:    [{ stat: '161Y008', item: 'BBGA08', cyc: 'M', tblNm: 'M2 상품별 구성내역(말잔, 원계열)' }],
  mcapK:  [{ stat: '901Y014', item: '1040000', cyc: 'M', tblNm: '주식시장(월,년)' }, { stat: '802Y001', item: '0183000', cyc: 'D', tblNm: '주식시장(일)' }],
  mcapQ:  [{ stat: '901Y014', item: '2040000', cyc: 'M', tblNm: '주식시장(월,년)' }],
  dep:    [{ stat: '901Y056', item: 'S23A', cyc: 'M', tblNm: '증시주변자금동향' }],
  credit: [{ stat: '901Y056', item: 'S23E', cyc: 'M', tblNm: '증시주변자금동향' }],
  per:    [{ stat: '901Y014', item: '1110000', cyc: 'M', tblNm: '주식시장(월,년)' }],
  /* v29: 511Y002 소비자동향조사(전국, 월) — 항목1 FME 소비자심리지수 · 항목2 99988 전체. 코드가 다르면 ?fund=1&items=511Y002 로 확인 */
  ccsi:   [{ stat: '511Y002', item: 'FME', item2: '99988', cyc: 'M', tblNm: '소비자동향조사(전국, 월)' }],
};
async function ecosGet(path) {
  const r = await fetch(ECOS + path, { headers: { 'User-Agent': UA, 'Accept': 'application/json' }, cf: { cacheTtl: 3600 } });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
  return { status: r.status, text: t, json: j };
}
const ecosRows = (j, nm) => (j && j[nm] && j[nm].row) || [];
const ecosMsg = j => (j && j.RESULT) ? (j.RESULT.CODE + ' ' + j.RESULT.MESSAGE) : '';
async function memo(key, sec, fn) {                     /* 워커 저장소(Cache API)에 sec 초 기억 */
  const cache = caches.default, k = new Request('https://kg-nonarb.cache/' + key);
  const hit = await cache.match(k); if (hit) { try { return await hit.json(); } catch (e) {} }
  const v = await fn();
  if (v != null) await cache.put(k, new Response(JSON.stringify(v), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=' + sec } }));
  return v;
}
async function ecosTables() {
  return memo('__ecosT1', 604800, async () => {
    const g = await ecosGet('StatisticTableList/' + encodeURIComponent(ECOS_KEY) + '/json/kr/1/10000');
    const rows = ecosRows(g.json, 'StatisticTableList');
    if (!rows.length) throw new Error('ECOS 통계표 목록을 받지 못함: ' + (ecosMsg(g.json) || ('HTTP ' + g.status + ' ' + g.text.slice(0, 120))));
    return rows.filter(r => r.SRCH_YN === 'Y').map(r => [r.STAT_CODE, r.STAT_NAME, r.CYCLE || '']);
  });
}
const ITEM_MEMO = new Map();
async function ecosItems(stat) {
  if (ITEM_MEMO.has(stat)) return ITEM_MEMO.get(stat);
  const v = await memo('__ecosI1?s=' + stat, 604800, async () => {
    const g = await ecosGet('StatisticItemList/' + encodeURIComponent(ECOS_KEY) + '/json/kr/1/2000/' + stat);
    return ecosRows(g.json, 'StatisticItemList').map(r => ({ code: r.ITEM_CODE, nm: r.ITEM_NAME, cyc: r.CYCLE, p: r.P_ITEM_CODE || '', grp: r.GRP_NAME || '', unit: r.UNIT_NAME || '', st: r.START_TIME || '', en: r.END_TIME || '' }));
  });
  ITEM_MEMO.set(stat, v); return v;
}
/* 한 지표의 통계표·항목 고르기 — 주기별(M·D)로 하나씩 */
async function fundResolve(key, tables, dbg) {
  if (FUND_FIX[key]) return FUND_FIX[key].map(x => Object.assign({ fixed: true }, x));
  const T = FUND_T[key];
  const cand = tables.filter(t => T.tbl.some(re => re.test(t[1])))
    .sort((a, b) => T.pref.filter(re => re.test(b[1])).length - T.pref.filter(re => re.test(a[1])).length).slice(0, 10);
  if (dbg) dbg[key] = { cand: cand.map(t => t[0] + ' ' + t[1]) };
  const out = {};
  for (const t of cand) {
    let items; try { items = await ecosItems(t[0]); } catch (e) { continue; }
    for (const it of items) {
      if (!T.item.every(re => re.test(it.nm)) || !/^[DM]$/.test(it.cyc) || out[it.cyc]) continue;
      if (it.en && +String(it.en).slice(0, 4) < new Date().getUTCFullYear() - 1) continue;   /* 끊긴 통계는 건너뜀 */
      out[it.cyc] = { stat: t[0], tblNm: t[1], item: it.code, name: it.nm, unit: it.unit, cyc: it.cyc };
    }
    if (out.M && out.D) break;
  }
  return Object.values(out);
}
const ymd = d => d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, '0') + String(d.getUTCDate()).padStart(2, '0');
async function ecosSeries(sel) {
  const now = new Date(Date.now() + 9 * 3600 * 1000);
  const [st, en] = sel.cyc === 'D' ? [ymd(new Date(now.getTime() - 3 * 365 * 86400000)), ymd(now)] : ['200001', ymd(now).slice(0, 6)];
  const g = await ecosGet('StatisticSearch/' + encodeURIComponent(ECOS_KEY) + '/json/kr/1/100000/' + sel.stat + '/' + sel.cyc + '/' + st + '/' + en + '/' + sel.item + (sel.item2 ? '/' + sel.item2 : ''));   /* v29: 항목2 (CCSI 전체 99988) */
  const rows = ecosRows(g.json, 'StatisticSearch');
  if (!rows.length) return { err: ecosMsg(g.json) || ('HTTP ' + g.status) };
  const pts = rows.map(r => {
    const t = String(r.TIME), v = parseFloat(String(r.DATA_VALUE).replace(/,/g, ''));
    const d = sel.cyc === 'D' ? t.slice(0, 4) + '-' + t.slice(4, 6) + '-' + t.slice(6, 8) : t.slice(0, 4) + '-' + t.slice(4, 6);
    return isFinite(v) ? [d, v] : null; }).filter(Boolean);
  return { pts, unit: rows[0].UNIT_NAME || sel.unit || '', name: rows[0].ITEM_NAME1 || sel.name };
}
/* KRX 정보데이터시스템 — 지수 PER·PBR(MDCSTAT00701) · VKOSPI 지수(MDCSTAT00301). 로그인 요구 시 실패 */
const KRX = 'https://data.krx.co.kr/comm/bldAttendant/getJsonData.cmd';
async function krxPost(form) {
  const r = await fetch(KRX, { method: 'POST', body: new URLSearchParams(form).toString(),
    headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'Accept': 'application/json, text/javascript, */*; q=0.01',
               'Referer': 'https://data.krx.co.kr/contents/MDC/MDI/mdiLoader/index.cmd', 'X-Requested-With': 'XMLHttpRequest' } });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
  return { status: r.status, text: t, json: j };
}
const kd = s => { const m = String(s || '').match(/(\d{4})\D?(\d{2})\D?(\d{2})/); return m ? m[1] + '-' + m[2] + '-' + m[3] : null; };
const kv = s => { const n = parseFloat(String(s == null ? '' : s).replace(/,/g, '')); return isFinite(n) ? n : null; };
async function krxSeries(dbg) {
  const now = new Date(Date.now() + 9 * 3600 * 1000), st = ymd(new Date(now.getTime() - 2 * 365 * 86400000)), en = ymd(now), W = [];
  const out = { per: [], pbr: [], vk: [] };
  try {
    const a = await krxPost({ bld: 'dbms/MDC/STAT/standard/MDCSTAT00702', indIdx: '1', indIdx2: '001', strtDd: st, endDd: en, csvxls_isNo: 'false' });
    if (dbg) dbg.krxPer = 'HTTP ' + a.status + ' ' + a.text.slice(0, 500);
    const L = (a.json && (a.json.output || a.json.OutBlock_1 || a.json.block1)) || [];
    L.forEach(r => { const d = kd(r.TRD_DD); if (!d) return; const p = kv(r.PER), b = kv(r.PBR); if (p != null) out.per.push([d, p]); if (b != null) out.pbr.push([d, b]); });
    if (!L.length) W.push('KRX PER·PBR 을 받지 못함(HTTP ' + a.status + ')');
  } catch (e) { W.push('KRX PER·PBR 오류: ' + e); }
  try {
    const v = await krxPost({ bld: 'dbms/MDC/STAT/standard/MDCSTAT00301', indIdx: '1', indIdx2: '300', strtDd: st, endDd: en, csvxls_isNo: 'false' });
    if (dbg) dbg.krxVk = 'HTTP ' + v.status + ' ' + v.text.slice(0, 500);
    const L = (v.json && (v.json.output || v.json.OutBlock_1 || v.json.block1)) || [];
    L.forEach(r => { const d = kd(r.TRD_DD), c = kv(r.CLSPRC_IDX); if (d && c != null) out.vk.push([d, c]); });
    if (!L.length) W.push('KRX VKOSPI 를 받지 못함(HTTP ' + v.status + ')');
  } catch (e) { W.push('KRX VKOSPI 오류: ' + e); }
  ['per', 'pbr', 'vk'].forEach(k => out[k].sort((a, b) => a[0] < b[0] ? -1 : 1));
  return { out, W };
}
async function fundProbe(dbg) {          /* 다른 출처 시험 — 원문 앞부분만 (v19: 네이버 지수 항목 전체 · VKOSPI 후보 여러 곳) */
  const P = {};
  try {
    const g = await msGet('/index/KOSPI/integration'); const j = g.json || {};
    P.naverKospiKeys = Object.keys(j).join(',');
    P.naverKospiInfos = (j.totalInfos || []).map(x => x.code + ':' + x.key + '=' + x.value).join(' | ');
    for (const k of Object.keys(j)) if (k !== 'totalInfos' && Array.isArray(j[k])) P['naverKospi_' + k] = JSON.stringify(j[k]).slice(0, 500);
  } catch (e) { P.naverKospi = String(e); }
  const tries = [
    ['m/index/VKOSPI/price', MS + '/index/VKOSPI/price?pageSize=5&page=1'],
    ['m/index/KPI200/integration', MS + '/index/KPI200/integration'],
    ['api.stock/index/VKOSPI', 'https://api.stock.naver.com/index/VKOSPI/basic'],
    ['polling/index/VKOSPI', 'https://polling.finance.naver.com/api/realtime/domestic/index/VKOSPI'],
    ['finance.naver sise_index VKOSPI', 'https://finance.naver.com/sise/sise_index.naver?code=VKOSPI'],
    ['investing kospi-volatility', 'https://www.investing.com/indices/kospi-volatility-historical-data'],
    ['krx openapi', 'https://data-dbg.krx.co.kr/svc/apis/idx/drvprod_dd_trd?basDd=20261217'],
  ];
  await Promise.all(tries.map(async ([nm, url]) => {
    try { const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json, text/html, */*', 'Referer': 'https://m.stock.naver.com/' } });
      const t = await r.text(); const i = t.search(/VKOSPI|변동성/); P[nm] = 'HTTP ' + r.status + ' ' + (i > 300 ? '…' + t.slice(i - 100, i + 400) : t.slice(0, 500)); }
    catch (e) { P[nm] = String(e); }
  }));
  dbg.probe = P;
}

/* ===== VKOSPI — 공공데이터포털 금융위원회_지수시세정보 · 파생상품지수시세 (v22 2026-12-18) =====
 * 워커 변수 DATA_GO_KEY (일반 인증키 Decoding). 2020-01-01 부터, 기준일 다음 영업일 13시 뒤 갱신.
 * 오퍼레이션 주소가 문서마다 달라 후보를 차례로 불러 처음 값이 나오는 것을 7일 기억한다. */
let DGO_KEY = '';
/* v23: v22 의 주소 9개는 모두 NO_OPENAPI_SERVICE_ERROR(없는 오퍼레이션). 포털에 적힌 주식 쪽이 getStockMarketIndex_V3 이라
 * 파생 쪽도 '_V3' 꼬리를 붙인 이름 후보를 시험한다. 맨 앞 주식지수는 키가 작동하는지 확인용(값은 안 씀). */
const DGO_BASES = ['https://apis.data.go.kr/1160100/GetMarketIndexInfoService_V3'];
const DGO_OPS = ['getDerivationProductMarketIndex_V3', 'getDerivativeProductMarketIndex_V3', 'getDerivativesMarketIndex_V3', 'getDerivativeMarketIndex_V3',
  'getDerivationMarketIndex_V3', 'getDerivationProductIndex_V3', 'getDrvPrdMarketIndex_V3', 'getDerivativeProductIndex_V3'];
async function dgoGet(base, op, q) {
  const u = base + '/' + op + '?serviceKey=' + encodeURIComponent(DGO_KEY) + '&resultType=json&' + new URLSearchParams(q).toString();
  const r = await fetch(u, { headers: { 'User-Agent': UA, 'Accept': 'application/json' } });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
  const it = j && j.response && j.response.body && j.response.body.items && j.response.body.items.item;
  return { status: r.status, text: t, items: Array.isArray(it) ? it : (it ? [it] : []) };
}
async function vkospiSeries(dbg) {
  if (!DGO_KEY) return { pts: [], warn: '워커 변수 DATA_GO_KEY 가 없어 VKOSPI 를 받지 못함' };
  const now = new Date(Date.now() + 9 * 3600 * 1000);
  const q = { numOfRows: '3000', pageNo: '1', likeIdxNm: '변동성', beginBasDt: '20200101', endBasDt: ymd(new Date(now.getTime() + 86400000)) };
  const cache = caches.default, ck = new Request('https://kg-nonarb.cache/__dgoEp1');
  let ep = null; const hit = await cache.match(ck); if (hit) { try { ep = await hit.json(); } catch (e) {} }
  const cands = ep ? [[ep.base, ep.op]] : DGO_BASES.flatMap(b => DGO_OPS.map(o => [b, o]));
  if (dbg) { dbg.vkTry = []; try { const k = await dgoGet(DGO_BASES[0], 'getStockMarketIndex_V3', { numOfRows: '2', pageNo: '1', likeIdxNm: '코스피' }); dbg.keyCheck = 'getStockMarketIndex_V3 HTTP ' + k.status + ' items ' + k.items.length + ' ' + k.text.slice(0, 160); } catch (e) { dbg.keyCheck = String(e); } }
  for (const [b, o] of cands) {
    let g; try { g = await dgoGet(b, o, q); } catch (e) { if (dbg) dbg.vkTry.push(o + ' ' + e); continue; }
    if (dbg) dbg.vkTry.push(o + ' HTTP ' + g.status + ' items ' + g.items.length + ' ' + (g.text.match(/<returnAuthMsg>([^<]*)|"resultMsg"\s*:\s*"([^"]*)|NO_OPENAPI_SERVICE_ERROR|SERVICE_KEY_IS_NOT_REGISTERED_ERROR/) || [''])[0]);
    if (!g.items.length) continue;
    if (!ep) await cache.put(ck, new Response(JSON.stringify({ base: b, op: o }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=604800' } }));
    const names = [...new Set(g.items.map(x => String(x.idxNm || '')))];
    if (dbg) dbg.vkNames = names;
    /* v25: v24 가 '코스피 200 가치저변동성'(주가지수, 값 1만대)을 잘못 골랐다 → '변동성지수' 이름만, 저변동·가치·선물 등 제외, 값이 5~150 인지 확인 */
    const bad = /저변동|가치|레버리지|인버스|선물|배당|커버드/;
    const cand = names.filter(n => /변동성\s*지수/.test(n) && !bad.test(n)).sort((a, c) => (/코스피\s*200|KOSPI\s*200/i.test(c) ? 1 : 0) - (/코스피\s*200|KOSPI\s*200/i.test(a) ? 1 : 0));
    const nm = cand.find(n => { const v = g.items.filter(x => String(x.idxNm) === n).map(x => parseFloat(String(x.clpr).replace(/,/g, ''))).filter(isFinite); const md = v.sort((a, c) => a - c)[v.length >> 1]; return md > 5 && md < 150; }) || '';
    if (!nm) return { pts: [], warn: 'VKOSPI(변동성지수)를 지수 목록에서 찾지 못함 — 이름: ' + names.filter(n => /변동/.test(n)).join(', ').slice(0, 200) };
    /* v28 (2026-12-23): 첫 요청은 '변동성'이 든 지수 여러 개가 3000줄을 나눠 써서 VKOSPI 는 최근 2년 반(2024년 6월~)만 들어왔다.
       고른 이름(nm) 하나로 다시 묻고, 줄이 남으면 다음 쪽까지 받아 2020-01-01 부터 전부 모은다. */
    let all = g.items.filter(x => String(x.idxNm) === nm);
    try {
      const per = 1000, q2 = Object.assign({}, q, { likeIdxNm: nm, numOfRows: String(per) }), got = [];
      for (let pg = 1; pg <= 6; pg++) {
        const h = await dgoGet(b, o, Object.assign({}, q2, { pageNo: String(pg) }));
        const it = h.items.filter(x => String(x.idxNm) === nm); got.push(...it);
        if (dbg) (dbg.vkPages = dbg.vkPages || []).push(pg + ':' + h.items.length);
        if (h.items.length < per) break;
      }
      if (got.length > all.length) all = got;
    } catch (e) { if (dbg) dbg.vkPageErr = String(e); }
    const pts = [...new Map(all.map(x => [String(x.basDt || ''), x])).values()].map(x => { const d = String(x.basDt || ''), v = parseFloat(String(x.clpr).replace(/,/g, ''));
      return /^\d{8}$/.test(d) && isFinite(v) ? [d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8), v] : null; }).filter(Boolean).sort((a, c) => a[0] < c[0] ? -1 : 1);
    return { pts, name: nm, src: 'data.go.kr ' + b.split('/').pop() + '/' + o };
  }
  return { pts: [], warn: '공공데이터포털에서 VKOSPI 를 찾지 못함(키 승인 직후라면 1시간쯤 뒤 다시)' };
}

/* ===== 각국 증시 PER — 대만 금융감독위원회 '각국 주식시장 PER 비교' (data.gov.tw 103937, v24 2026-12-18) =====
 * CSV: https://stat.fsc.gov.tw/api/v1/public/datasets/103937/export  (뉴욕·일본·런던·홍콩·한국·싱가포르·상하이·대만, 월별)
 * 칸 이름은 중국어(번체)일 수 있어 여러 이름으로 찾는다. 연도가 민국 연도(115 = 2026)면 1911 을 더한다. 하루 기억. */
const PEW_URL = 'https://stat.fsc.gov.tw/api/v1/public/datasets/103937/export';
const PEW_COL = { us: /紐約|纽约|New\s*York|NYSE|美國|美国/i, jp: /日本|東京|Japan|Tokyo/i, uk: /倫敦|伦敦|London|英國/i, cn: /上海|Shanghai|中國|中国|大陸|大陆|China/i, hk: /香港|Hong\s*Kong/i, kr: /韓國|韩国|Korea|首爾/i, tw: /臺灣|台灣|Taiwan/i, sg: /新加坡|Singapore/i };
function csvRows(t) {
  const out = []; let row = [], f = '', q = false;
  t = t.replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) { const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(f); f = ''; if (row.some(x => x.trim() !== '')) out.push(row); row = []; }
    else f += c; }
  if (f !== '' || row.length) { row.push(f); if (row.some(x => x.trim() !== '')) out.push(row); }
  return out;
}
function pewYm(s, s2) {
  let a = String(s || '').trim(), m;
  /* v25: 연도·월이 두 칸으로 나뉜 경우('115','1') · '11501'·'201601' 처럼 붙은 경우 · '115/01'·'2016-1'·'115年1月' */
  if (/^\d{2,4}$/.test(a) && /^\d{1,2}$/.test(String(s2 || '').trim())) m = [0, a, String(s2).trim()];
  else if (/^\d{5,6}$/.test(a)) m = [0, a.slice(0, a.length - 2), a.slice(-2)];
  else m = a.match(/^(\d{2,4})\D{1,3}(\d{1,2})/);
  if (!m) return null;
  let y = +m[1]; if (y < 1900) y += 1911; const mo = +m[2]; if (mo < 1 || mo > 12 || y < 1950 || y > 2100) return null;
  return y + '-' + String(mo).padStart(2, '0');
}
async function peWorld(dbg) {
  const raw = !!(dbg && dbg.pewRaw);
  const run = async () => {
    const r = await fetch(PEW_URL, { headers: { 'User-Agent': UA, 'Accept': 'text/csv, */*' } });
    const t = await r.text();
    if (dbg) dbg.pewHead = 'HTTP ' + r.status + ' ' + t.slice(0, 600);
    if (!r.ok) throw new Error('대만 PER 자료 HTTP ' + r.status);
    const rows = csvRows(t); if (rows.length < 3) throw new Error('대만 PER 자료 줄이 부족함(' + rows.length + ')');
    if (dbg) dbg.pewRows = [rows[0], rows[1], rows[2], rows[rows.length - 2], rows[rows.length - 1]];
    const H = rows[0].map(x => x.trim()), di = 0, col = {};
    const two = rows.slice(1, 6).every(rw => /^\d{2,4}$/.test(String(rw[0] || '').trim()) && /^\d{1,2}$/.test(String(rw[1] || '').trim()));   /* 연도·월 두 칸 */
    for (const k of Object.keys(PEW_COL)) { const i = H.findIndex((h, j) => j > 0 && PEW_COL[k].test(h)); if (i > 0) col[k] = i; }
    const S = {}; Object.keys(col).forEach(k => S[k] = new Map());
    for (const rw of rows.slice(1)) { const ym = two ? pewYm(rw[0], rw[1]) : pewYm(rw[di]); if (!ym) continue;
      for (const k in col) { const v = parseFloat(String(rw[col[k]] || '').replace(/,/g, '')); if (isFinite(v) && v > 0) S[k].set(ym, v); } }
    const out = {}; for (const k in S) out[k] = [...S[k].entries()].sort((a, b) => a[0] < b[0] ? -1 : 1);
    const nMon = Math.max(0, ...Object.values(out).map(a => a.length));
    if (nMon < 12) throw new Error('각국 PER 날짜를 읽지 못함(달 ' + nMon + '개) — ?fund=1&pew=1 로 원문 확인');
    return { header: H, col, rows: rows.length, last: rows[rows.length - 1], series: out };
  };
  return raw ? run() : memo('__pew2', 86400, run);
}
async function fundData(debug) {
  const W = [], dbg = debug ? {} : null, series = {};
  if (!ECOS_KEY) W.push('워커 변수 ECOS_KEY 가 없습니다 — 한국은행 ECOS 인증키를 넣어야 M2·시가총액·예탁금·신용융자·CMA 를 받습니다');
  else {
    let tables = [];
    if (Object.keys(FUND_T).some(k => !FUND_FIX[k])) { try { tables = await ecosTables(); } catch (e) { W.push(String(e.message || e)); } }
    if (tables.length || Object.keys(FUND_T).every(k => FUND_FIX[k])) {
      const pick = async () => {
        const o = {}, d = {};
        for (const k of Object.keys(FUND_T)) { try { o[k] = await fundResolve(k, tables, d); } catch (e) { o[k] = []; } }
        return Object.values(o).some(a => a.length) ? { o, d } : null;   /* 하나도 못 찾았으면 기억하지 않음 */
      };
      const sel = (debug ? await pick() : await memo('__fundSel4', 604800, pick)) || { o: {}, d: {} };
      if (dbg) dbg.select = sel;
      for (const k of Object.keys(FUND_T)) {
        const L = (sel.o && sel.o[k]) || [];
        if (!L.length) { W.push(FUND_T[k].nm + ': ECOS 에서 알맞은 항목을 찾지 못함'); continue; }
        const s = { name: FUND_T[k].nm, src: 'ECOS', m: [], d: [] };
        for (const x of L) {
          try {
            const r = await ecosSeries(x);
            if (r.err) { W.push(FUND_T[k].nm + '(' + x.cyc + '): ' + r.err); continue; }
            s[x.cyc === 'D' ? 'd' : 'm'] = r.pts; s[x.cyc === 'D' ? 'unitD' : 'unitM'] = String(r.unit || '').trim(); s.unit = s.unitM || s.unitD;   /* 단위는 주기마다 다를 수 있다 (v21: 코스피 월 천원 · 일 억원) */ s[x.cyc === 'D' ? 'statD' : 'statM'] = x.stat + '/' + x.item + ' ' + (x.tblNm || '') + ' › ' + r.name;
          } catch (e) { W.push(FUND_T[k].nm + ' 오류: ' + e); }
        }
        series[k] = s;
      }
    }
  }
  /* KRX 는 로그인 요구(LOGOUT, v19 확인) — PER 은 ECOS 월별을 쓰고, PBR·VKOSPI 는 출처를 찾을 때까지 비움. KRX 시험은 &debug=1 에서만 */
  if (debug) { const kx = await krxSeries(dbg); dbg.krxWarn = kx.W; }
  series.pbr = { name: '코스피 PBR', unit: '배', src: '', m: [], d: [] };
  try { const v = await vkospiSeries(dbg); series.vkospi = { name: v.name || 'VKOSPI', unit: '', unitD: '', src: v.src || '', m: [], d: v.pts }; if (v.warn) W.push(v.warn); }
  catch (e) { series.vkospi = { name: 'VKOSPI', unit: '', src: '', m: [], d: [] }; W.push('VKOSPI 오류: ' + e); }
  W.push('PBR 은 무료 자동 출처가 없어 비워 둡니다(KRX 로그인 필요)');
  try { const pw = await peWorld(dbg); series.peWorld = { name: '각국 증시 PER', src: '대만 금융감독위원회(data.gov.tw 103937)', unit: '배', s: pw.series };
        if (dbg) dbg.pew = { header: pw.header, col: pw.col, rows: pw.rows, last: pw.last }; }
  catch (e) { W.push('각국 PER: ' + (e.message || e)); }
  if (dbg) await fundProbe(dbg);
  const ok = Object.values(series).some(s => (s.m && s.m.length) || (s.d && s.d.length));
  return { ok, ver: WORKER_VER, ecosKey: !!ECOS_KEY, dataGoKey: !!DGO_KEY, fetchedAt: new Date().toISOString(), series, warnings: W, debug: dbg || undefined };
}
/* ===== 반도체 수출물가 (v30) ===== ECOS 402Y014 수출물가지수(기본분류, 2020=100, 월) */
const SEMI_STAT = '402Y014';
const SEMI_T = [
  ['semi',  '반도체',       [/^반도체$/, /^반도체\b/, /집적회로/]],
  ['mem',   '메모리반도체', [/^메모리/, /메모리반도체/]],
  ['dram',  'D램',          [/D램|DRAM|디램/i]],
  ['flash', '플래시메모리', [/플래시|NAND|낸드/i]],
];
async function semiData(debug) {
  const W = [], series = {}, dbg = debug ? {} : null;
  if (!ECOS_KEY) return { ok: false, ver: WORKER_VER, error: '워커 변수 ECOS_KEY 가 없습니다', series, warnings: W };
  const items = await ecosItems(SEMI_STAT);
  const M = items.filter(i => i.cyc === 'M' && (!i.en || +String(i.en).slice(0, 4) >= new Date().getUTCFullYear() - 1));
  const grps = [...new Set(M.map(i => i.grp))];
  const g1 = grps.find(g => /계정|품목/.test(g)) || grps[0];
  const G1 = M.filter(i => i.grp === g1), G2 = M.filter(i => i.grp !== g1);
  const cur = G2.find(i => /계약/.test(i.nm)) || G2.find(i => /달러/.test(i.nm)) || G2.find(i => /원화/.test(i.nm)) || G2[0] || null;
  if (dbg) dbg.pick = { total: items.length, groups: grps, g1, cur: cur && (cur.code + ' ' + cur.nm), g2: G2.slice(0, 20).map(i => i.code + ' ' + i.nm),
    cand: G1.filter(i => /반도체|메모리|D램|DRAM|플래시|낸드|집적|시스템/i.test(i.nm)).map(i => i.code + ' ' + i.nm + ' (상위 ' + i.p + ')') };
  const used = new Set();
  for (const [k, nm, res] of SEMI_T) {
    let it = null; for (const re of res) { it = G1.find(i => re.test(String(i.nm).trim()) && !used.has(i.code)); if (it) break; }
    if (!it) { W.push(nm + ': 항목을 찾지 못함'); continue; }
    used.add(it.code);
    try {
      const r = await ecosSeries({ stat: SEMI_STAT, item: it.code, item2: cur ? cur.code : '', cyc: 'M', name: it.nm, unit: it.unit });
      if (r.err) { W.push(nm + ': ' + r.err); continue; }
      series[k] = { name: it.nm, code: it.code, unit: String(r.unit || '').trim(), pts: r.pts };
    } catch (e) { W.push(nm + ' 오류: ' + e); }
  }
  const ok = Object.keys(series).length > 0;
  return { ok, ver: WORKER_VER, src: 'ECOS ' + SEMI_STAT + ' 수출물가지수(기본분류)', cur: cur ? cur.nm : '', fetchedAt: new Date().toISOString(), series, warnings: W, debug: dbg || undefined };
}
async function semiRoute(u, env, ctx) {
  ECOS_KEY = (env && env.ECOS_KEY) ? String(env.ECOS_KEY).trim() : '';
  const debug = !!u.searchParams.get('debug');
  try {
    const cache = caches.default, key = new Request('https://kg-nonarb.cache/__semi1');
    if (!debug) { const hit = await cache.match(key); if (hit) { const h = new Response(hit.body, hit); Object.keys(CORS).forEach(k => h.headers.set(k, CORS[k])); return h; } }
    const d = await semiData(debug);
    const res = json(d, (d.ok || debug) ? 200 : 502, { 'Cache-Control': 'public, max-age=21600' });
    if (d.ok && !debug) ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  } catch (e) { return json({ ok: false, error: String(e && e.message || e), ver: WORKER_VER }, 502); }
}
async function fundRoute(u, env, ctx) {
  ECOS_KEY = (env && env.ECOS_KEY) ? String(env.ECOS_KEY).trim() : '';
  DGO_KEY = (env && env.DATA_GO_KEY) ? String(env.DATA_GO_KEY).trim() : '';
  const find = u.searchParams.get('find'), items = u.searchParams.get('items'), debug = !!u.searchParams.get('debug');
  try {
    if (find) { const T = await ecosTables(); return json({ ok: true, find, tables: T.filter(t => t[1].indexOf(find) >= 0).slice(0, 300) }); }
    if (items) { const s = String(items).trim().toUpperCase(); return json({ ok: true, stat: s, items: await ecosItems(s) }); }
    if (u.searchParams.get('pew')) { const d = { pewRaw: 1 }; let r = null, err = ''; try { r = await peWorld(d); } catch (e) { err = String(e.message || e); }
      return json({ ok: !!r, err, head: d.pewHead, rows: d.pewRows, col: r && r.col, months: r && Object.fromEntries(Object.entries(r.series).map(([k, a]) => [k, [a.length, a[0], a[a.length - 1]]])) }); }
    if (u.searchParams.get('vk')) { DGO_KEY = (env && env.DATA_GO_KEY) ? String(env.DATA_GO_KEY).trim() : ''; const d = {}; const v = await vkospiSeries(d);
      return json({ ok: v.pts.length > 0, name: v.name, src: v.src, n: v.pts.length, last: v.pts.slice(-3), warn: v.warn, names: d.vkNames }); }
    const cache = caches.default, key = new Request('https://kg-nonarb.cache/__fund3')   /* v28: VKOSPI 전체 기간 — 예전 저장본 안 씀 */;
    if (!debug) { const hit = await cache.match(key); if (hit) { const h = new Response(hit.body, hit); Object.keys(CORS).forEach(k => h.headers.set(k, CORS[k])); return h; } }
    const d = await fundData(debug);
    const res = json(d, (d.ok || debug) ? 200 : 502, { 'Cache-Control': 'public, max-age=3600' });
    if (d.ok && !debug) ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  } catch (e) { return json({ ok: false, error: String(e && e.message || e), ver: WORKER_VER }, 502); }
}

export default {
  async fetch(req, env, ctx) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (env && env.SEC_UA) SEC_UA_NOW = String(env.SEC_UA);
    const u = new URL(req.url);

    if (u.searchParams.get('semi')) return semiRoute(u, env, ctx);   /* 반도체 수출물가 (v30) */
    if (u.searchParams.get('fund')) return fundRoute(u, env, ctx);   /* 유동성 (v18) */

    if (u.searchParams.get('krq')) {
      const codes = [...new Set(String(u.searchParams.get('krq')).split(',').map(x => x.trim().toUpperCase()).filter(x => /^\d[0-9A-Z]{5}$/.test(x)))].slice(0, 40);
      if (!codes.length) return json({ ok: false, error: '국내 6자리 종목코드를 쉼표로 (최대 40개)', ver: WORKER_VER }, 400);
      const debug = !!u.searchParams.get('debug');
      const cache = caches.default, key = new Request('https://kg-nonarb.cache/__krq1?s=' + codes.slice().sort().join(','));
      if (!debug) { const hit = await cache.match(key); if (hit) { const h = new Response(hit.body, hit); Object.keys(CORS).forEach(k => h.headers.set(k, CORS[k])); return h; } }
      try {
        const { items, dbg } = await krqAll(codes, debug);
        const ok = items.some(x => x.ok);
        const res = json({ ok, ver: WORKER_VER, at: new Date().toISOString(), src: '네이버 실시간 시세(polling.finance.naver.com) overMarketPriceInfo', items, debug: dbg || undefined }, 200, { 'Cache-Control': 'public, max-age=60' });
        if (ok && !debug) ctx.waitUntil(cache.put(key, res.clone()));
        return res;
      } catch (e) { return json({ ok: false, error: String(e), ver: WORKER_VER }, 502); }
    }

    if (u.searchParams.get('usq')) {
      const syms = [...new Set(String(u.searchParams.get('usq')).split(',').map(x => x.trim().toUpperCase().replace(/^US:/, '')).filter(x => /^[A-Z0-9.\-^=]{1,12}$/.test(x)))].slice(0, 40);
      if (!syms.length) return json({ ok: false, error: '티커를 쉼표로 (최대 40개)' }, 400);
      const cache = caches.default, key = new Request('https://kg-nonarb.cache/__usq1?s=' + syms.slice().sort().join(','));
      const hit = await cache.match(key);
      if (hit) { const h = new Response(hit.body, hit); Object.keys(CORS).forEach(k => h.headers.set(k, CORS[k])); return h; }
      const items = await Promise.all(syms.map(x => usqOne(x).catch(e => ({ s: x, ok: false, error: String(e) }))));
      const ok1 = items.find(x => x.ok);
      const res = json({ ok: !!ok1, at: new Date().toISOString(), state: ok1 ? ok1.state : null, etNow: ok1 ? ok1.etNow : null, items }, 200, { 'Cache-Control': 'public, max-age=60' });
      if (ok1) ctx.waitUntil(cache.put(key, res.clone()));
      return res;
    }

    if (u.searchParams.get('cslscore')) {
      const codes = [...new Set(String(u.searchParams.get('cslscore')).split(',').map(cslCode).filter(Boolean))].slice(0, 3);
      if (!codes.length) return json({ ok: false, error: '국내 6자리 종목코드 또는 미국 티커를 쉼표로 (최대 3개)' }, 400);
      const items = [];
      for (const c of codes) { try { items.push(await cslScoreOne(c)); } catch (e) { items.push({ code: c, ok: false, error: String(e) }); } }
      return json({ ok: true, items });
    }

    if (u.searchParams.get('csl')) {
      const code = cslCode(u.searchParams.get('csl'));
      if (!code) return json({ ok: false, error: '국내 6자리 종목코드 또는 미국 티커만 됩니다' }, 400);
      const us = !/^\d[0-9A-Z]{5}$/.test(code);
      const debug = !!u.searchParams.get('debug');
      const cache = caches.default, key = new Request(u.origin + '/__csl2?c=' + code);
      if (!debug) { const hit = await cache.match(key); if (hit) { const h = new Response(hit.body, hit); Object.keys(CORS).forEach(k => h.headers.set(k, CORS[k])); return h; } }
      try {
        const d = us ? await cslDataUS(code, debug) : await cslData(code, debug);
        const res = json(d, d.ok ? 200 : 502, { 'Cache-Control': 'public, max-age=21600' });
        if (d.ok && !debug) ctx.waitUntil(cache.put(key, res.clone()));
        return res;
      } catch (e) { return json({ ok: false, error: String(e) }, 502); }
    }

    if (u.searchParams.get('fut')) {
      const days = Math.max(10, Math.min(780, parseInt(u.searchParams.get('days') || '260', 10) || 260));
      const cache = caches.default;
      const key = new Request(u.origin + '/__fut4?days=' + days);
      const hit = await cache.match(key);
      if (hit) { const h = new Response(hit.body, hit); Object.keys(CORS).forEach(k => h.headers.set(k, CORS[k])); return h; }
      try {
        const f = await collectFut(days);
        const ok = f.rows.length > 0, warnings = [];
        if (f.lastErr) warnings.push('받기 오류: ' + f.lastErr);
        if (f.bad) warnings.push('읽지 못한 줄: ' + f.bad);
        const res = json({ ok, unit: '계약', amtUnit: '백만원', src: '네이버 증권 투자자별 매매동향 — 코스피200 선물(marketType=FUT)',
          fetchedAt: new Date().toISOString(), rows: f.rows, warnings }, ok ? 200 : 502, { 'Cache-Control': 'public, max-age=1800' });
        if (ok) ctx.waitUntil(cache.put(key, res.clone()));
        return res;
      } catch (e) { return json({ ok: false, error: String(e) }, 502); }
    }

    if (u.searchParams.get('debug')) {
      try {
        const j = await fetchJson(apiUrl('KOSPI', 0, 5));
        const list = listOf(j);
        return json({ ok: true, count: list.length, parsed: list.map(toRow).filter(Boolean).length,
          sample: list.slice(0, 2), keys: list[0] ? Object.keys(list[0]) : [], head: JSON.stringify(j).slice(0, 800) });
      } catch (e) { return json({ ok: false, error: String(e) }, 502); }
    }

    if (u.searchParams.get('ver')) return json({ ok: true, ver: WORKER_VER, secUaFromVar: SEC_UA_NOW !== SEC_UA, ecosKey: !!(env && env.ECOS_KEY), dataGoKey: !!(env && env.DATA_GO_KEY) });
    if (!u.searchParams.get('nonarb')) return json({ ok: false, error: 'use ?nonarb=1', ver: WORKER_VER }, 400);
    const days = Math.max(10, Math.min(750, parseInt(u.searchParams.get('days') || '120', 10) || 120));

    const cache = caches.default;
    const key = new Request(u.origin + '/__nonarb4?days=' + days);
    const hit = await cache.match(key);
    if (hit) { const h = new Response(hit.body, hit); Object.keys(CORS).forEach(k => h.headers.set(k, CORS[k])); return h; }

    try {
      const [k, q] = await Promise.all([collect('KOSPI', days), collect('KOSDAQ', days)]);
      const warnings = [];
      if (k.bad || q.bad) warnings.push('읽지 못한 줄: 코스피 ' + k.bad + ', 코스닥 ' + q.bad);
      if (k.lastErr) warnings.push('코스피 받기 오류: ' + k.lastErr);
      if (q.lastErr) warnings.push('코스닥 받기 오류: ' + q.lastErr);
      if (k.rows.length < Math.min(days, 200)) warnings.push('코스피 ' + k.rows.length + '거래일만 받음 (' + (k.tried.join(' ') || '첫 묶음뿐') + ')');
      const ok = k.rows.length > 0;
      const body = { ok, ver: WORKER_VER, unit: '억원', src: '네이버 증권 프로그램매매(trendProgram)', fetchedAt: new Date().toISOString(),
        kospi: k.rows, kosdaq: q.rows, warnings,
        diag: { kospi: { n: k.rows.length, mode: k.mode, tried: k.tried }, kosdaq: { n: q.rows.length, mode: q.mode, tried: q.tried } } };
      const res = json(body, ok ? 200 : 502, { 'Cache-Control': 'public, max-age=1800' });
      if (ok) ctx.waitUntil(cache.put(key, res.clone()));
      return res;
    } catch (e) {
      return json({ ok: false, error: String(e) }, 502);
    }
  },
};