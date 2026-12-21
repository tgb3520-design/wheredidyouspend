/* ---------- 결제 알림 해석 ----------
   단축어 '알림 자동화'가 보내 준 알림(제목·본문·앱 이름·받은 시각)에서 금액·가맹점·날짜·종류를 읽는다.
   kind: out(지출) · in(입금) · cancel(승인 취소) · skip(결제와 상관없는 알림)
   이 파일은 build.py가 app.html 의 NOTI 자리에 그대로 넣는다. node로도 바로 시험할 수 있게 혼자 돌아간다. */
const NOTI={
  AMT:/(-?\d{1,3}(?:,\d{3})+|-?\d+)\s*원/g,
  // 이 말 바로 뒤의 금액은 결제 금액이 아님
  NOT_AMT:/(잔액|누적|한도|포인트|캐시백|적립|남은|이용\s*가능|가능\s*금액|최대|최소|합계|월\s*누적)\s*[:：]?\s*$/,
  CANCEL:/취소/,
  BILL:/결제\s*(예정|일|계좌)|청구|납부|명세서|출금\s*예정|자동\s*납부\s*예정|연체|미납/,
  AD:/광고|혜택|이벤트|쿠폰|받을\s*수\s*있|드려요|드립니다|추천|당첨|참여|신청하|가입하|확인해\s*보세요|알아보세요|무료|할인\s*받|%/,
  IN:/입금|받았어요|들어왔어요|님이[^\n]*보냈|환급|캐시백\s*지급/,
  SEND:/출금|님에게|님께|송금|이체|보냈어요|빠져나갔/,
  PAY:/승인|결제|사용|일시불|할부|체크카드|신용카드|체크\b|사용금액|결제했/,
  FOREIGN:/\b(USD|EUR|JPY|CNY|GBP|\$)\s*[\d.,]+|[\d.,]+\s*(USD|EUR|JPY|달러|엔)\b/,
  // 가맹점 이름을 고를 때 지우는 말
  STOP:/^(현대\s*카드|현대카드|토스\s*뱅크|토스뱅크|토스|iM\s*뱅크|iM뱅크|아이엠\s*뱅크|대구\s*은행|DGB|체크\s*카드|신용\s*카드|카드|승인|결제|결제\s*완료|승인\s*완료|완료|일시불|할부|사용|사용\s*완료|입금|출금|이체|송금|금액|내역|알림|국내|해외|본인|가족|개인|법인|누적|잔액|국내\s*승인|해외\s*승인|체크|신용|오프라인|온라인|간편\s*결제|결제\s*알림|승인\s*알림|입출금|입출금\s*알림|거래|거래\s*알림|계좌|통장|님|원|내|안내|에서)$/i
};
function notiNum(s){const d=String(s).replace(/[^0-9]/g,'');return d?parseInt(d,10):0}
function notiPad(n){return String(n).padStart(2,'0')}
/* 단축어가 넣은 '현재 날짜'는 기기 설정에 따라 "2026. 12. 21. 오전 11:30", "2026-12-21T11:30:00+09:00" 등으로 온다 */
function notiWhen(at,fallback){
  if(typeof at==='number'&&at>0)return at;
  const s=String(at||'').trim();
  if(s){
    const iso=Date.parse(s);if(!isNaN(iso)&&/\d{4}-\d{2}-\d{2}/.test(s))return iso;
    const m=s.match(/(\d{4})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/);
    if(m){let h=0,mi=0;const t=s.match(/(\d{1,2}):(\d{2})/);if(t){h=+t[1];mi=+t[2];if(/오후|PM/i.test(s)&&h<12)h+=12;if(/오전|AM/i.test(s)&&h===12)h=0}
      return Date.UTC(+m[1],+m[2]-1,+m[3],h-9,mi)}   // 한국 시간
  }
  return fallback||Date.now();
}
function notiKstDate(ms){const d=new Date(ms+9*3600e3);return d.getUTCFullYear()+'-'+notiPad(d.getUTCMonth()+1)+'-'+notiPad(d.getUTCDate())}
function notiParse(n){
  const title=String(n.title||'').trim(),body=String(n.body||'').trim(),app=String(n.app||'').trim();
  const all=(title&&!body.startsWith(title)?title+'\n':'')+body;
  const flat=all.replace(/\s+/g,' ').replace(/[，]/g,',').replace(/₩\s*/g,'').replace(/KRW\s*/gi,'');
  const at=notiWhen(n.at,n.seen);
  const out={kind:'skip',a:0,memo:'',d:notiKstDate(at),at,why:''};
  if(!flat){out.why='빈 알림';return out}
  const isCancel=NOTI.CANCEL.test(flat),isIn=NOTI.IN.test(flat),isSend=NOTI.SEND.test(flat),isPay=NOTI.PAY.test(flat);
  if(!isCancel&&!isIn&&!isSend&&!isPay){out.why='결제 알림이 아니에요';return out}
  // 금액
  const amts=[];
  for(const m of flat.matchAll(NOTI.AMT)){
    if(NOTI.NOT_AMT.test(flat.slice(Math.max(0,m.index-12),m.index)))continue;
    const v=notiNum(m[1]);if(v>0)amts.push({v,i:m.index,len:m[0].length})}
  if(!amts.length){out.why=NOTI.FOREIGN.test(flat)?'외화 결제라 원화 금액이 없어요':'금액이 없어요';return out}
  if(NOTI.BILL.test(flat)&&!/승인|결제했|결제\s*완료/.test(flat)){out.why='청구·납부 안내';return out}
  if(NOTI.AD.test(flat)&&!/승인|결제했|결제\s*완료|입금\s*[\d,]|출금\s*[\d,]|님이[^\n]*보냈|님에게[^\n]*보냈/.test(flat)){out.why='광고·혜택 알림';return out}
  out.kind=isCancel?'cancel':isIn&&!/님에게|님께|출금/.test(flat)?'in':'out';
  out.send=out.kind==='out'&&isSend&&!isPay;
  out.a=amts[0].v;
  // 날짜: 알림에 적힌 날짜가 있으면 그걸 쓰고, 없으면 받은 시각
  const dm=flat.match(/(?:^|[^\d])(\d{1,2})[\/.](\d{1,2})(?:\s*\([월화수목금토일]\))?\s+\d{1,2}:\d{2}/)||flat.match(/(\d{1,2})월\s*(\d{1,2})일/);
  if(dm){const mo=+dm[1],dd=+dm[2];if(mo>=1&&mo<=12&&dd>=1&&dd<=31){const base=out.d;let y=+base.slice(0,4);if(mo===12&&base.slice(5,7)==='01')y--;out.d=y+'-'+notiPad(mo)+'-'+notiPad(dd)}}
  out.memo=notiMerchant(all,out.kind,out.send)||(app?app+(out.kind==='in'?' 입금':' 결제'):(out.kind==='in'?'입금':'결제'));
  return out;
}
function notiMerchant(all,kind,send){
  const flat=all.replace(/\s+/g,' ');
  // 사람 이름: "홍길동님이 보냈어요" / "홍길동님에게 보냈어요" (가린 이름 '홍*동'은 카드 주인이라 뺌)
  if(kind==='in'||send){const p=flat.match(/([가-힣A-Za-z0-9()（）]{2,15})\s*님(?:이|에게|께|으로부터|한테)/);if(p&&!/[*＊]/.test(p[1]))return p[1]}
  // "스타벅스 강남점에서 4,500원"
  const at=flat.match(/([^\s|,\]]{1,25}(?:\s[^\s|,\]]{1,15})?)에서\s*-?[\d,]+\s*원/);
  if(at){const c=notiClean(at[1]);if(c)return c}
  // 줄·구분자로 나눈 조각 중에서 금액·날짜·흔한 말을 지우고 남는 가장 그럴듯한 조각
  const segs=all.split(/\n|\||│|·|ㅣ|\/(?!\d)/).map(notiClean).filter(Boolean);
  if(!segs.length)return '';
  let best='',score=-1;
  segs.forEach((s,i)=>{const letters=(s.match(/[가-힣A-Za-z]/g)||[]).length;if(!letters)return;const sc=letters+i*0.5;if(sc>=score){score=sc;best=s}});
  return best;
}
function notiClean(s){
  s=' '+s.replace(/\(\s*(주|유|재)\s*\)|（(주|유|재)）/g,(m,a,b)=>'\u0001'+(a||b))+' ';
  s=s.replace(/\[[^\]]*\]/g,' ').replace(/【[^】]*】/g,' ')
    .replace(/(누적|잔액|한도|이용\s*가능\s*금액|포인트|캐시백|적립)\s*[:：]?\s*-?[\d,]+\s*원?/g,' ')
    .replace(/-?\d{1,3}(?:,\d{3})+\s*원?(?:을|이|으로|를)?|-?\d+\s*원(?:을|이|으로|를)?/g,' ')
    .replace(/\d{1,2}[\/.\-]\d{1,2}(?:\s*\([월화수목금토일]\))?/g,' ').replace(/\d{1,2}:\d{2}(?::\d{2})?/g,' ').replace(/\d{1,2}월\s*\d{1,2}일/g,' ')
    .replace(/\(\s*[\d*＊]{2,}\s*\)|\*{2,}\d+|\d+\*{2,}/g,' ')
    .replace(/(오전|오후)/g,' ')
    .replace(/\S*[*＊]\S*/g,' ')                                   // 가린 이름·카드번호
    .replace(/할부\s*\d+\s*개월|\d+\s*개월/g,' ')
    .replace(/(했어요|했습니다|되었습니다|됐어요|되었어요|합니다|입니다|있어요)/g,' ')
    .replace(/[()（）<>{}"'“”‘’:：~!?.,]/g,' ');
  const w=s.split(/\s+/).filter(x=>x&&!NOTI.STOP.test(x)&&!/^\d+$/.test(x)&&!/^(승인|결제|사용|입금|출금)(완료|취소|되었|됨)?$/.test(x));
  return w.join(' ').replace(/\u0001(.)/g,'($1)').trim().slice(0,30);
}
if(typeof module!=='undefined')module.exports={notiParse,notiWhen};
