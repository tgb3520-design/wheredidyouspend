/* ---------- 우대금리 챙기기 ----------
   쓰는 사람만 켠다 (S.rate.on). 상품마다 우대 조건을 두고, 달력 기준(1일~말일)으로 채웠는지 센다.
   조건 종류: card(카드 실적 금액) · income(입금 금액) · auto(자동이체 건수) · month(매달 직접 체크) · once(한 번만 체크)
   card/income/auto 는 결제 알림으로 들어온 내역(tx.via = 알림 보낸 앱, tx.ap = 자동이체)과 메모에서 '찾을 말'로 센다.
   상품은 금감원 공시(public/finlife.json)에서 고르거나, 상품 설명 캡처를 읽거나, 직접 적는다.
   지금 달 상태는 S.rateStat 에 남겨 서버가 말일 5일 전에 푸시를 보낸다. */
const RATE_T={card:'카드 실적',income:'입금·급여',auto:'자동이체',month:'매달 직접 체크',once:'한 번만 체크'};
const RATE_BANK={'아이엠뱅크':'iM','대구은행':'iM','토스뱅크':'토스','카카오뱅크':'카카오뱅크','케이뱅크':'케이뱅크','국민은행':'KB','신한은행':'신한','우리은행':'우리','하나은행':'하나','농협':'NH','중소기업은행':'IBK','부산은행':'BNK','경남은행':'BNK','광주은행':'광주','전북은행':'JB','제주은행':'제주','수협':'수협','스탠다드차타드':'SC'};
let FSS=null,FSSP=null,rateEd=null,rateBusy=false;
function rateState(){if(!S.rate||typeof S.rate!=='object')S.rate={on:false,prods:[]};if(!Array.isArray(S.rate.prods))S.rate.prods=[];return S.rate}
const rateYm=()=>today().slice(0,7);
function rateBankName(b){return String(b||'').replace(/주식회사|㈜|\(주\)/g,'').replace('아이엠뱅크','iM뱅크').trim()}
function rateKw(bank){for(const k in RATE_BANK)if(String(bank||'').includes(k))return RATE_BANK[k];return rateBankName(bank).split(' ')[0]||''}
function rateMoney(s){const m=String(s).match(/(\d[\d,]*(?:\.\d+)?)\s*만\s*원/);if(m)return Math.round(parseFloat(m[1].replace(/,/g,''))*1e4);
  const w=String(s).match(/(\d{1,3}(?:,\d{3})+|\d{4,})\s*원/);return w?parseInt(w[1].replace(/,/g,''),10):0}
/* 우대조건 글 → 조건 목록 (앱이 제안하고 사람이 확인한다) */
function rateParse(text,bank){
  const t=String(text||'').replace(/\r/g,'').replace(/([①-⑳])/g,'\n$1').replace(/\s\/\s/g,'\n');
  const out=[];let pend=[];
  for(let line of t.split('\n')){
    line=line.replace(/^[\s\-–·•*○◦▶▷※ㆍ]+/,'').replace(/^[①-⑳]\s*/,'').replace(/^\(?\d{1,2}[).]\s+/,'').trim();
    if(!line)continue;
    const r=line.match(/(?:연\s*)?(\d+(?:\.\d+)?)\s*%\s*p?/i),rate=r?parseFloat(r[1]):null;
    if(/^각\s*(연|우대|\d)/.test(line)){if(rate!=null)for(const c of pend)if(c.rate==null)c.rate=rate;pend=[];continue}
    const body=line.replace(/[:：]?\s*(각\s*)?(최고|최대)?\s*(연\s*)?\d+(?:\.\d+)?\s*%\s*p?(\s*(의\s*)?(우대\s*(금리|이율))?\s*(제공|적용|우대|가산))?/gi,'').replace(/[:：,]\s*$/,'').replace(/\s{2,}/g,' ').trim();
    const core=body.replace(/항목별|적용|조건|충족\s*시?|가산\s*금리|우대\s*(이율|금리)|최고|최대|합계|[()（）,:：\s]/g,'');
    if(core.length<2||/^없음$/.test(core))continue;
    if(/우대\s*(조건|금리)\s*없음|상품\s*설명서|참조|참고|유의\s*사항|가입\s*가능|에\s*한하여|중복\s*적용되지/.test(body))continue;
    if(/^[\d년개월제,.\s/~]+$/.test(body))continue;
    if(/(아래|다음).{0,20}(충족|해당|요건)/.test(body)&&body.length<60)continue;
    const c={id:uid(),text:body.slice(0,120),rate,type:'month',kw:'',amt:0,n:0};
    if(/자동\s*이체|납입\s*성공|저금\s*성공|정기\s*납입|이체하여\s*(불입|납입)|(불입|납입)\s*(횟수|회차)/.test(body)){c.type='auto';const n=body.match(/(\d+)\s*(건|회)/);c.n=n?+n[1]:1;c.kw=''}
    else if(/카드|결제\s*실적|결제\s*금액|이용\s*실적/.test(body)){c.type='card';c.amt=rateMoney(body);c.kw=bank?rateKw(bank):''}
    else if(/급여|월급|소득\s*이체|연금\s*(입금|수령)|입금\s*(실적|액|금액)|이체\s*입금/.test(body)){c.type='income';c.amt=rateMoney(body);c.kw=bank?rateKw(bank):''}
    else if(/가입|보유|등록|동의|신규|첫|처음|최초|비대면|인터넷|모바일|오픈뱅킹|만기\s*해지|재예치|추천|쿠폰|이벤트|청약/.test(body))c.type='once';
    out.push(c);if(rate==null)pend.push(c);
  }
  return out;
}
/* 이번 달(달력) 조건 하나의 상태 */
function rateEval(c,ym){
  const kw=String(c.kw||'').trim().toLowerCase();
  const hit=t=>!kw||[t.via,t.memo].some(v=>v&&String(v).toLowerCase().includes(kw));
  const tx=S.tx.filter(t=>String(t.d).startsWith(ym));
  if(c.type==='card'||c.type==='income'){
    const cur=tx.filter(t=>(c.type==='card'?t.t==='out':t.t==='in'||t.t==='tr')&&hit(t)).reduce((s,t)=>s+t.a,0),need=c.amt||0;
    const met=need>0?cur>=need:cur>0;
    return {met,auto:true,hint:met?`${won(cur)}원 · 채웠어`:need?`${won(need-cur)}원 더`:'아직 없어',cur,need}}
  if(c.type==='auto'){const cur=tx.filter(t=>t.ap&&hit(t)).length,need=c.n||1;
    return {met:cur>=need,auto:true,hint:cur>=need?`${cur}건 · 채웠어`:`${need-cur}건 더`,cur,need}}
  if(c.type==='once')return {met:!!c.done,auto:false,hint:c.done?'확인함':'한 번 확인해 줘'};
  const m=!!(c.mon&&c.mon[ym]);return {met:m,auto:false,hint:m?'이번 달 체크함':'이번 달 체크해 줘'}
}
function rateProdStat(p,ym){
  const ev=p.conds.map(c=>({c,...rateEval(c,ym)}));
  const got=ev.filter(e=>e.met).reduce((s,e)=>s+(e.c.rate||0),0),all=ev.reduce((s,e)=>s+(e.c.rate||0),0);
  return {ev,got,all,met:ev.filter(e=>e.met).length,n:ev.length}
}
const ratePct=x=>(Math.round(x*100)/100).toString();
function rateDaysLeft(){const d=new Date(),last=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();return last-d.getDate()}
/* 가계부 첫 화면 카드 */
function renderRate(){
  const R=rateState(),box=$('rateBook');if(!box)return;
  const on=R.on&&R.prods.length>0;box.hidden=!on;
  const ym=rateYm(),left=rateDaysLeft();
  // 서버 푸시용 지금 달 상태 (바뀌었을 때만 저장)
  const unmet=[];
  if(on){
    $('rateDday').textContent=left?`${+ym.slice(5)}월 · 말일까지 ${left}일`:`${+ym.slice(5)}월 · 오늘이 말일`;
    $('rateDday').classList.toggle('urg',left<=5);
    $('rateBookList').innerHTML=R.prods.map(p=>{const st=rateProdStat(p,ym);
      const miss=st.ev.filter(e=>!e.met&&e.c.type!=='once');for(const e of miss)unmet.push(`${p.name}: ${RATE_T[e.c.type]} ${e.hint}`);
      return `<div class="rp"><button class="rph" data-rateedit="${p.id}"><span class="rpn">${esc(p.name)}</span><span class="rps">${st.met}/${st.n} 채움${st.all?` · +${ratePct(st.got)}%p / ${ratePct(st.all)}%p`:''}</span></button>
        <div class="rbar">${st.ev.map(e=>`<i class="${e.met?'on':''}"></i>`).join('')}</div>
        <div class="rcs">${st.ev.map(e=>`<label class="rc${e.met?' on':''}">${e.auto?`<span class="rdot" aria-hidden="true"></span>`:`<input type="checkbox" data-ratechk="${p.id}|${e.c.id}"${e.met?' checked':''}>`}<span class="rct">${esc(e.c.text)}</span><span class="rch">${e.c.rate?`+${ratePct(e.c.rate)}%p · `:''}${esc(e.hint)}</span></label>`).join('')}</div></div>`}).join('');
  }
  const stat=on?{ym,unmet:unmet.slice(0,6)}:null;
  if(JSON.stringify(stat)!==JSON.stringify(S.rateStat||null)){S.rateStat=stat;setTimeout(()=>{if(!applyingRemote)save()},0)}
  // 홈 화면 아이콘 배지: 말일 7일 전부터 못 채운 조건 수
  try{if(navigator.setAppBadge){if(on&&left<=7&&unmet.length)navigator.setAppBadge(unmet.length);else navigator.clearAppBadge()}}catch(e){}
  renderRateSet();
}
function renderRateSet(){
  if(!$('rateSec'))return;const R=rateState();
  $('rateOn').checked=!!R.on;$('rateOnBox').hidden=!R.on;
  $('rateProds').innerHTML=R.prods.length?R.prods.map(p=>`<div class="rpr"><div><b>${esc(p.name)}</b><span class="note" style="margin:0;display:block">${esc(p.bank||'')}${p.base!=null?` · 기본 ${ratePct(p.base)}%`:''}${p.max!=null?` · 최고 ${ratePct(p.max)}%`:''} · 조건 ${p.conds.length}개</span></div><button class="mini" data-rateedit="${p.id}">고치기</button></div>`).join('')
    :'<p class="note" style="margin:0 0 6px">아직 챙길 상품이 없어요. 아래에서 상품을 넣어 주세요.</p>';
}
/* 시트 */
function rateOpen(mode){$('rateSheet').classList.add('open');$('rateFindBox').hidden=mode!=='find';$('rateEditBox').hidden=mode!=='edit';
  $('rateTtl').textContent=mode==='find'?'공시 상품에서 찾기':mode==='shot'?'캡처 읽는 중':'우대 조건 확인';$('rateShotBox').hidden=mode!=='shot'}
function rateClose(){$('rateSheet').classList.remove('open');rateEd=null}
async function rateLoadFss(){
  if(FSS)return FSS;if(!FSSP)FSSP=fetch('finlife.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw new Error(r.status);return r.json()}).then(j=>FSS=j).catch(e=>{FSSP=null;throw e});
  return FSSP}
async function rateFind(){
  rateOpen('find');$('rateQ').value='';$('rateResults').innerHTML='';$('rateFindMsg').textContent='상품 목록을 불러오는 중…';
  try{const j=await rateLoadFss();$('rateFindMsg').textContent=`은행·저축은행 예금·적금 ${j.items.length}개 · ${j.at?new Date(j.at).toLocaleDateString('ko-KR')+' 공시 기준':''}`;$('rateAt').textContent=j.at?new Date(j.at).toLocaleDateString('ko-KR')+' 기준':''}
  catch(e){$('rateFindMsg').textContent='상품 목록을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.'}
  setTimeout(()=>$('rateQ').focus(),50);
}
function rateSearch(q){
  if(!FSS)return;const ws=q.toLowerCase().replace(/아이엠|im/g,'아이엠').split(/\s+/).filter(Boolean);
  if(!ws.length){$('rateResults').innerHTML='';return}
  const res=FSS.items.filter(it=>{const h=(it.bank+' '+it.name+' '+it.kind).toLowerCase().replace(/im/g,'아이엠');return ws.every(w=>h.includes(w))}).slice(0,40);
  $('rateResults').innerHTML=res.length?res.map(it=>{const top=it.rates.reduce((m,r)=>r.max!=null&&r.max>(m||0)?r.max:m,null),base=it.rates.reduce((m,r)=>r.base!=null&&r.base>(m||0)?r.base:m,null);
    return `<button class="rres" data-ratepick="${esc(it.id)}"><span><b>${esc(it.name)}</b><span class="note" style="margin:0;display:block">${esc(rateBankName(it.bank))} · ${it.kind}${it.grp==='저축은행'?' · 저축은행':''}</span></span><span class="num" style="white-space:nowrap">${base!=null?ratePct(base):'-'}~${top!=null?ratePct(top):'-'}%</span></button>`}).join('')
    :'<p class="note">찾는 상품이 없어요. 공시에 없는 특판·이벤트 상품은 캡처로 넣어 주세요.</p>';
}
function ratePick(id){
  const it=FSS&&FSS.items.find(x=>x.id===id);if(!it)return;
  const base=it.rates.reduce((m,r)=>r.base!=null&&r.base>(m??-1)?r.base:m,null),max=it.rates.reduce((m,r)=>r.max!=null&&r.max>(m??-1)?r.max:m,null);
  rateEd={id:uid(),name:it.name,bank:rateBankName(it.bank),base,max,src:'fss',fid:it.id,raw:it.cond,conds:rateParse(it.cond,it.bank),isNew:true};
  rateEdit();
}
function rateEdit(){rateOpen('edit');renderRateEd()}
function renderRateEd(){
  const p=rateEd;if(!p)return;
  $('rpName').value=p.name||'';$('rpBank').value=p.bank||'';$('rpBase').value=p.base??'';$('rpMax').value=p.max??'';
  $('rateDel').hidden=!!p.isNew;
  $('rateRaw').hidden=!p.raw;$('rateRawTxt').textContent=p.raw||'';
  $('rateConds').innerHTML=p.conds.length?p.conds.map((c,i)=>`<div class="rce" data-rc="${i}">
    <div class="rcer"><textarea data-rcf="text" rows="2" aria-label="조건 ${i+1} 내용">${esc(c.text)}</textarea><button class="del" data-rcdel aria-label="조건 ${i+1} 삭제">×</button></div>
    <div class="rceg"><label>종류<select data-rcf="type">${Object.entries(RATE_T).map(([k,v])=>`<option value="${k}"${k===c.type?' selected':''}>${v}</option>`).join('')}</select></label>
      <label>우대 %p<input data-rcf="rate" inputmode="decimal" value="${c.rate??''}" placeholder="0.2"></label>
      ${c.type==='card'||c.type==='income'?`<label>월 금액<input data-rcf="amt" inputmode="numeric" value="${c.amt?won(c.amt):''}" placeholder="300,000"></label>`:''}
      ${c.type==='auto'?`<label>월 건수<input data-rcf="n" inputmode="numeric" value="${c.n||1}"></label>`:''}
      ${c.type==='card'||c.type==='income'||c.type==='auto'?`<label class="wide">알림에서 찾을 말<input data-rcf="kw" value="${esc(c.kw||'')}" placeholder="예: 현대카드, iM, 토스"></label>`:''}</div>
    <p class="note rceh">${c.type==='card'?'이 말이 들어간 앱 알림·메모의 지출을 달마다 더해요.':c.type==='income'?'이 말이 들어간 입금을 달마다 더해요.':c.type==='auto'?"알림에 '자동이체'가 찍힌 출금을 세요. 찾을 말을 넣으면 그 계좌·상품 것만 세요.":c.type==='once'?'가입·등록처럼 한 번만 하면 되는 조건이에요. 한 번 체크하면 계속 채운 걸로 봐요.':'자동으로 셀 수 없는 조건이에요. 달마다 직접 체크해요.'}</p></div>`).join('')
    :'<p class="note">조건이 없어요. 아래에서 추가해 주세요.</p>';
}
function rateEdRead(){
  const p=rateEd;if(!p)return;
  p.name=$('rpName').value.trim();p.bank=$('rpBank').value.trim();
  const f=v=>{v=String(v).replace(/[^\d.]/g,'');return v===''?null:parseFloat(v)};p.base=f($('rpBase').value);p.max=f($('rpMax').value);
  document.querySelectorAll('#rateConds .rce').forEach(el=>{const c=p.conds[+el.dataset.rc];if(!c)return;
    el.querySelectorAll('[data-rcf]').forEach(inp=>{const k=inp.dataset.rcf;let v=inp.value;
      if(k==='rate')c.rate=f(v);else if(k==='amt')c.amt=parseInt(String(v).replace(/[^\d]/g,''),10)||0;else if(k==='n')c.n=parseInt(v,10)||1;else c[k]=k==='text'?v.trim():v})});
}
function rateSave(){
  rateEdRead();const p=rateEd;if(!p)return;
  if(!p.name){toast('상품 이름을 적어 주세요');$('rpName').focus();return}
  p.conds=p.conds.filter(c=>c.text);
  const R=rateState(),i=R.prods.findIndex(x=>x.id===p.id),isNew=p.isNew;delete p.isNew;
  if(i>=0)R.prods[i]=p;else R.prods.push(p);R.on=true;
  rateClose();save();render();toast(isNew?`${p.name}을(를) 챙기기 시작했어요`:'저장했어요');
}
async function rateShot(file){
  rateOpen('shot');rateBusy=true;$('rateShotMsg').textContent='글자 인식 도구를 준비하는 중이에요. 처음 한 번은 10초쯤 걸려요.';
  let w=null;
  try{
    await loadTess();w=await Tesseract.createWorker('kor+eng',1,{logger:m=>{if(m.status==='recognizing text')$('rateShotMsg').textContent=`상품 설명을 읽는 중… ${Math.round((m.progress||0)*100)}%`}});
    const {data}=await w.recognize(file);await w.terminate();w=null;
    const text=String(data.text||'').replace(/[ \t]+/g,' ').replace(/ ?\n ?/g,'\n').trim();
    const lines=text.split('\n').map(s=>s.trim()).filter(Boolean);
    const name=(lines.find(l=>/(적금|예금|통장|저축)/.test(l)&&l.length<=30)||'').replace(/[^\w가-힣 ]/g,'').trim();
    const bank=(lines.join(' ').match(/(아이엠뱅크|iM\s*뱅크|토스뱅크|카카오뱅크|케이뱅크|국민은행|KB|신한|우리|하나|농협|NH|기업은행|IBK|부산은행|경남은행|광주은행|전북은행|제주은행|수협|SC제일)/i)||[''])[0];
    const condTxt=lines.filter(l=>/(우대|조건|자동이체|카드|급여|가입|보유|등록|동의|실적|%)/.test(l)).join('\n');
    const rates=[...text.matchAll(/연?\s*(\d{1,2}\.\d{1,2})\s*%/g)].map(m=>+m[1]).filter(x=>x<20);
    rateEd={id:uid(),name,bank:rateBankName(bank),base:rates.length?Math.min(...rates.filter(x=>x>=1)):null,max:rates.length?Math.max(...rates):null,src:'shot',raw:condTxt,conds:rateParse(condTxt,bank),isNew:true};
    if(rateEd.base===Infinity)rateEd.base=null;
    rateEdit();toast('캡처에서 읽은 내용이에요. 틀린 곳을 고쳐 주세요');
  }catch(e){if(w)try{w.terminate()}catch(_){};$('rateShotMsg').textContent='글자를 읽지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'}
  finally{rateBusy=false}
}
document.addEventListener('click',e=>{
  const sh=$('rateSheet');if(e.target===sh){rateClose();return}
  const b=e.target.closest('button');if(!b)return;
  if(b.id==='rateFind')rateFind();
  else if(b.id==='rateShotBtn')$('rateFile').click();
  else if(b.id==='rateNew'){rateEd={id:uid(),name:'',bank:'',base:null,max:null,src:'manual',conds:[{id:uid(),text:'',rate:null,type:'month',kw:'',amt:0,n:0}],isNew:true};rateEdit()}
  else if(b.id==='rateClose'){if(!rateBusy)rateClose()}
  else if(b.dataset.ratepick)ratePick(b.dataset.ratepick);
  else if(b.dataset.rateedit){const p=rateState().prods.find(x=>x.id===b.dataset.rateedit);if(p){rateEd=JSON.parse(JSON.stringify(p));rateEdit()}}
  else if(b.id==='rateAddCond'){rateEdRead();rateEd.conds.push({id:uid(),text:'',rate:null,type:'month',kw:'',amt:0,n:0});renderRateEd();const t=document.querySelectorAll('#rateConds textarea');t.length&&t[t.length-1].focus()}
  else if(b.hasAttribute('data-rcdel')){rateEdRead();rateEd.conds.splice(+b.closest('.rce').dataset.rc,1);renderRateEd()}
  else if(b.id==='rateSave')rateSave();
  else if(b.id==='rateDel'){if(!confirm(`${rateEd.name}을(를) 우대금리 챙기기에서 뺄까요?`))return;const R=rateState();R.prods=R.prods.filter(x=>x.id!==rateEd.id);rateClose();save();render();toast('상품을 뺐어요')}
});
document.addEventListener('change',e=>{
  const t=e.target;
  if(t.id==='rateOn'){rateState().on=t.checked;save();render()}
  else if(t.id==='rateFile'&&t.files&&t.files[0]){const f=t.files[0];t.value='';rateShot(f)}
  else if(t.dataset&&t.dataset.ratechk){const [pid,cid]=t.dataset.ratechk.split('|'),p=rateState().prods.find(x=>x.id===pid),c=p&&p.conds.find(x=>x.id===cid);if(!c)return;
    if(c.type==='once')c.done=t.checked;else{c.mon=c.mon||{};if(t.checked)c.mon[rateYm()]=true;else delete c.mon[rateYm()]}save();render()}
  else if(t.dataset&&t.dataset.rcf==='type'){rateEdRead();renderRateEd()}
});
document.addEventListener('input',e=>{if(e.target.id==='rateQ')rateSearch(e.target.value.trim())});
