/* ---------- 결제 알림 자동 기록 ----------
   아이폰 단축어 '알림 자동화'가 은행·카드 앱 알림을 hooks/{연결 키}/n 에 바로 넣는다 (로그인 없이, 키만으로 '추가'만 가능).
   앱은 로그인한 상태에서 그 목록을 지켜보다가, 결제·입금 알림을 내역으로 옮기고 원본은 지운다.
   연결 키는 S.hook.key 로 계정과 같이 동기화된다. 읽지 못한 알림은 S.hookMiss 에 최근 20개만 남긴다. */
const HOOK_URL=k=>`https://firestore.googleapis.com/v1/projects/${FB_CONFIG.projectId}/databases/(default)/documents/hooks/${k}/n?key=${FB_CONFIG.apiKey}`;
let hookUnsub=null,hookKeyOn='',hookQ=[],hookBusy=false,hookErr='';
function hookNewKey(){const a='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789',r=new Uint8Array(32);crypto.getRandomValues(r);return [...r].map(x=>a[x%a.length]).join('')}
function hookStop(){if(hookUnsub){hookUnsub();hookUnsub=null}hookKeyOn='';hookErr=''}
function hookStart(){
  const k=S.hook&&S.hook.key;
  if(!fb||!fbUser||!k){hookStop();return}
  if(hookKeyOn===k)return;
  hookStop();hookKeyOn=k;
  hookUnsub=fb.db.collection('hooks').doc(k).collection('n').onSnapshot(qs=>{
    if(hookErr){hookErr='';renderHook()}
    for(const ch of qs.docChanges())if(ch.type==='added')hookQ.push({id:ch.doc.id,ref:ch.doc.ref,data:ch.doc.data()});
    hookDrain();
  },e=>{hookUnsub=null;hookErr='받은 결제함을 열지 못했어요. 잠시 뒤 앱을 다시 열어 주세요. ('+(e.code||'')+')';renderHook()});
}
// 편집 중이거나 계정 데이터를 고르는 중이면 잠깐 미룬다
setInterval(()=>{if(hookQ.length&&!hookBusy)hookDrain()},2000);
async function hookDrain(){
  if(hookBusy||!hookQ.length||busy()||fbChoice)return;
  hookBusy=true;const batch=hookQ.splice(0);
  try{
    const add=[],gone=[],miss=[];
    for(const it of batch.sort((a,b)=>String(a.data.at||'').localeCompare(String(b.data.at||'')))){
      if(S.tx.some(t=>t.nid===it.id))continue;
      const r=notiParse({title:it.data.title,body:it.data.body,app:it.data.app,at:it.data.at,seen:Date.now()});
      if(r.kind==='skip'){if(r.why!=='결제 알림이 아니에요'&&r.why!=='광고·혜택 알림'&&r.why!=='빈 알림')miss.push({at:r.at,app:it.data.app||'',text:hookText(it.data),why:r.why});continue}
      if(r.kind==='cancel'){
        const pool=[...S.tx,...add].filter(t=>t.t==='out'&&t.a===r.a&&Math.abs(dOf(t.d)-dOf(r.d))<=7*864e5);
        const hit=pool.find(t=>t.src==='noti'&&normNm(t.memo)===normNm(r.memo))||pool.find(t=>t.src==='noti')||pool.find(t=>normNm(t.memo)===normNm(r.memo));
        if(hit){const i=add.indexOf(hit);if(i>=0)add.splice(i,1);else gone.push(hit)}
        else miss.push({at:r.at,app:it.data.app||'',text:hookText(it.data),why:'취소 알림인데 맞는 내역이 없어요'});
        continue}
      // 같은 결제가 두 앱(예: 카드 앱 + 카카오톡)에서 함께 오면 하나만
      const twin=[...S.tx,...add].find(t=>t.a===r.a&&t.d===r.d&&((t.nAt&&Math.abs(t.nAt-r.at)<5*60e3)||normNm(t.memo)===normNm(r.memo)&&t.src==='noti'));
      if(twin)continue;
      let t=r.kind==='in'?'in':'out',cat;
      const x={id:uid(),d:r.d,t,a:r.a,memo:r.memo,src:'noti',nid:it.id,nAt:r.at,via:String(it.data.app||it.data.title||'').slice(0,40)};
      if(/자동\s*이체/.test(hookText(it.data)))x.ap=true;
      if(t==='in'){const g=trGuess(x,null);if(g&&!g.keep){x.t='tr';x.cat='이체';if(g.acc)x.acc=g.acc;if(g.dup)continue}else x.cat=guessCat(x.memo,'in')}
      else if(r.send&&nameIn(normNm(x.memo),S.trNames)){x.t='tr';x.cat='이체'}
      else x.cat=guessCat(x.memo,'out');
      if(x.t==='in'&&S.hookAcc)x.acc=S.hookAcc;
      add.push(x)}
    if(miss.length){S.hookMiss=[...miss,...(S.hookMiss||[])].slice(0,20)}
    if(add.length||gone.length||miss.length){
      const ids=new Set(gone.map(t=>t.id));S.tx=S.tx.filter(t=>!ids.has(t.id));S.tx.push(...add);save();render();
      const msg=[add.length?`꿀꿀이가 결제 알림 ${add.length}건 받아 적었어`:'',gone.length?`취소된 ${gone.length}건은 지웠어`:''].filter(Boolean).join(' · ');
      if(msg)toast(msg,()=>{const a=new Set(add.map(t=>t.id));S.tx=S.tx.filter(t=>!a.has(t.id));S.tx.push(...gone);save();render()});
    }
    // 내역으로 옮긴(또는 버린) 원본 알림은 지운다
    await Promise.all(batch.map(it=>it.ref.delete().catch(()=>{})));
  }finally{hookBusy=false}
  renderHook();
}
function hookText(d){return [d.title,d.body].filter(Boolean).join(' / ').slice(0,300)}
async function hookMake(){
  if(!fb||!fbUser){toast('먼저 아래 PC·폰 동기화에서 로그인해 주세요');return}
  const old=S.hook&&S.hook.key,k=hookNewKey();
  try{
    await fb.db.collection('hooks').doc(k).set({uid:fbUser.uid,at:Date.now()});
    if(old)fb.db.collection('hooks').doc(old).delete().catch(()=>{});
    S.hook={key:k,at:Date.now()};save();hookStart();renderHook();
    toast(old?'새 연결 키를 만들었어요. 단축어의 주소도 바꿔 주세요':'연결 키를 만들었어요. 아래 순서대로 단축어를 만들어 주세요');
  }catch(e){toast('연결 키를 만들지 못했어요. ('+(e.code||e.message||'')+')')}
}
async function hookOff(){
  const k=S.hook&&S.hook.key;if(!k)return;
  if(!confirm('결제 알림 자동 기록을 끌까요? 지금 연결 키로는 더 이상 기록되지 않아요.'))return;
  try{if(fb&&fbUser)await fb.db.collection('hooks').doc(k).delete()}catch(e){}
  delete S.hook;hookStop();save();renderHook();toast('결제 알림 자동 기록을 껐어요');
}
function renderHook(){
  if(!$('hookSec'))return;
  const k=S.hook&&S.hook.key,on=!!(fbUser&&k);
  if(fbUser&&k&&hookKeyOn!==k)hookStart();
  $('hookState').textContent=!fbUser?'알림을 계정에 받아 두었다가 옮겨요. 아래 PC·폰 동기화에서 먼저 로그인해 주세요.'
    :!k?'은행·카드 앱 알림이 오면 아이폰 단축어가 금액과 가맹점을 어따썼니로 보내요. 앱을 열지 않아도 기록돼요. (iOS 27 이상)'
    :hookErr||'켜져 있어요. 단축어가 보낸 알림은 앱을 열면 바로 내역에 들어가요.';
  $('hookMake').hidden=!fbUser||!!k;$('hookOn').hidden=!on;
  if(on){
    $('hookUrl').value=HOOK_URL(k);
    const accs=[...planTotals(planFor(month)).keys()],sel=$('hookAcc');
    const opts='<option value="">입금은 계좌 없이</option>'+accs.map(a=>`<option${a===S.hookAcc?' selected':''}>${esc(a)}</option>`).join('');
    if(sel.dataset.o!==opts){sel.innerHTML=opts;sel.dataset.o=opts}
    const ms=S.hookMiss||[];$('hookMissBox').hidden=!ms.length;$('hookMissN').textContent=ms.length;
    $('hookMiss').innerHTML=ms.map((m,i)=>`<div class="hm"><div class="note" style="margin:0">${esc(new Date(m.at).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}))}${m.app?' · '+esc(m.app):''} · ${esc(m.why)}</div><div class="hmt">${esc(m.text)}</div></div>`).join('');
  }
}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
  if(b.id==='hookMake'||b.id==='hookNew'){if(b.id==='hookNew'&&!confirm('연결 키를 새로 만들까요? 지금 단축어에 넣은 주소는 더 이상 쓸 수 없어요.'))return;hookMake()}
  else if(b.id==='hookOff')hookOff();
  else if(b.id==='hookCopy'){const v=$('hookUrl').value;(navigator.clipboard?navigator.clipboard.writeText(v):Promise.reject()).then(()=>toast('주소를 복사했어요'),()=>{$('hookUrl').select();document.execCommand('copy');toast('주소를 복사했어요')})}
  else if(b.id==='hookMissClear'){S.hookMiss=[];save();renderHook()}
});
document.addEventListener('change',e=>{if(e.target.id==='hookAcc'){S.hookAcc=e.target.value||'';save()}});
