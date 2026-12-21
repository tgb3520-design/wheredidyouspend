// 금융감독원 '금융상품 한눈에' 오픈 API에서 은행·저축은행 예금·적금 상품을 받아 public/finlife.json 으로 저장
// GitHub Actions(finlife.yml)가 하루 한 번 실행한다. 인증키: 저장소 비밀값 FINLIFE_KEY
import { writeFileSync, readFileSync, existsSync } from 'node:fs';

const KEY = process.env.FINLIFE_KEY;
if (!KEY) { console.log('FINLIFE_KEY 비밀값이 없어서 건너뛰어요'); process.exit(0); }
const OUT = new URL('../public/finlife.json', import.meta.url);
const KINDS = [['deposit', '예금', 'depositProductsSearch'], ['saving', '적금', 'savingProductsSearch']];
const GROUPS = [['020000', '은행'], ['030300', '저축은행']];

async function get(api, grp, page) {
  const u = `https://finlife.fss.or.kr/finlifeapi/${api}.json?auth=${KEY}&topFinGrpNo=${grp}&pageNo=${page}`;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(u, { headers: { 'User-Agent': 'eottasseotni/1.0' } });
      const j = await r.json();
      const res = j.result || {};
      if (res.err_cd && res.err_cd !== '000') throw new Error(`${res.err_cd} ${res.err_msg}`);
      return res;
    } catch (e) { if (i === 2) throw e; await new Promise(r => setTimeout(r, 2000)); }
  }
}
const clean = s => String(s || '').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

const items = new Map();
for (const [kind, kindKo, api] of KINDS) for (const [grp, grpKo] of GROUPS) {
  let page = 1, max = 1;
  do {
    const res = await get(api, grp, page);
    max = +res.max_page_no || 1;
    for (const b of res.baseList || []) {
      const id = `${kind}-${b.fin_co_no}-${b.fin_prdt_cd}`;
      items.set(id, {
        id, kind: kindKo, grp: grpKo, bank: b.kor_co_nm, name: b.fin_prdt_nm,
        join: clean(b.join_way), who: clean(b.join_member), cond: clean(b.spcl_cnd), note: clean(b.etc_note),
        limit: b.max_limit || null, from: b.dcls_strt_day || '', rates: []
      });
    }
    for (const o of res.optionList || []) {
      const it = items.get(`${kind}-${o.fin_co_no}-${o.fin_prdt_cd}`);
      if (!it) continue;
      it.rates.push({ m: +o.save_trm || 0, t: o.intr_rate_type_nm || '', r: o.rsrv_type_nm || '', base: o.intr_rate == null ? null : +o.intr_rate, max: o.intr_rate2 == null ? null : +o.intr_rate2 });
    }
    page++;
  } while (page <= max);
  console.log(kindKo, grpKo, '받음');
}
const list = [...items.values()].sort((a, b) => a.bank.localeCompare(b.bank, 'ko') || a.name.localeCompare(b.name, 'ko'));
const body = JSON.stringify({ src: '금융감독원 금융상품 한눈에', items: list });
const prev = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
const prevBody = prev ? JSON.stringify({ src: JSON.parse(prev).src, items: JSON.parse(prev).items }) : '';
if (prevBody === body) { console.log('바뀐 상품이 없어요'); process.exit(0); }
writeFileSync(OUT, JSON.stringify({ src: '금융감독원 금융상품 한눈에', at: new Date().toISOString(), items: list }));
console.log(`상품 ${list.length}개 저장`);
