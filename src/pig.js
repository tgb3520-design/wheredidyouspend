/* ---------- 꿀꿀이 (가계부 첫 화면 캐릭터) ----------
   이번 주 첫 번째 계좌(계좌별 현황 맨 위)의 주간 계획 대비 쓴 돈으로 기분을 정한다.
   신남: 요일까지 하루 몫의 70% 이하 · 맑음: 보통 · 걱정: 주간 계획 80% 넘음 또는 하루 몫보다 빨리 · 홀쭉: 주간 계획 넘음
   말투는 엄마 잔소리 + 꿀꿀이. 그림은 public/pig/*.svg */
const PIG_LAB={happy:'신남',calm:'맑음',worry:'걱정',thin:'홀쭉'};
function pigMood(){
  let sn;try{sn=pushSnap()}catch(e){return null}
  const m=sn.main;if(!m||!m.plan)return {mood:'calm',sn,none:true};
  const td=sn.day,wd=Math.round((dOf(sn.we)-dOf(sn.ws))/864e5)+1,done=Math.round((dOf(td)-dOf(sn.ws))/864e5)+1;
  const pace=m.plan*done/wd,used=m.used,left=m.plan-used,daysLeft=wd-done;
  let mood='calm';
  if(used>m.plan)mood='thin';
  else if(used>=m.plan*.8||used>pace*1.1)mood='worry';
  else if(used<=pace*.7)mood='happy';
  return {mood,sn,m,used,left,daysLeft,pct:Math.round(used/m.plan*100)};
}
function pigLine(p){
  if(p.none)return '월급 나누기에서 계좌를 정해 주면 꿀꿀이가 이번 주 살림을 봐 줄게.';
  const L=won(Math.max(0,p.left)),D=p.daysLeft;
  return {
    happy:`이번 주 아주 잘하고 있다! 남은 ${L}원은 꿀꿀이가 꼭 쥐고 있을게.`,
    calm:`괜찮다, 딱 적당히 쓰고 있어. 이번 주 ${L}원 남았다.`,
    worry:p.pct>=80?`벌써 ${p.pct}% 썼다. 배달은 좀 참자? 꿀꿀이 식은땀 난다.`:`하루 몫보다 빨리 쓰고 있다. ${D?`남은 ${D}일은 `:''}천천히 가자?`,
    thin:`이번 주 ${won(-p.left)}원 넘었다... 꿀꿀이 홀쭉해진 거 보이지?${D?` 남은 ${D}일은 집밥 먹자.`:''}`
  }[p.mood];
}
function renderPig(){
  const box=$('pigBox');if(!box)return;
  const cur=month===periodOf(today());box.hidden=!cur;if(!cur)return;
  const p=pigMood();if(!p){box.hidden=true;return}
  box.dataset.mood=p.mood;
  const img=$('pigImg'),src='pig/'+p.mood+'.svg';
  if(img.getAttribute('src')!==src){img.setAttribute('src',src);img.alt='꿀꿀이 '+PIG_LAB[p.mood]}
  $('pigSay').textContent=pigLine(p);
  if(p.none){$('pigWeek').hidden=true;return}
  $('pigWeek').hidden=false;
  $('pigWk').textContent=`이번 주 ${p.m.n}`;
  $('pigNum').textContent=p.left>=0?`${won(p.left)}원 남음`:`${won(-p.left)}원 넘음`;
  $('pigNum').classList.toggle('neg',p.left<0);
  $('pigBar').style.width=Math.min(100,Math.round(p.used/p.m.plan*100))+'%';
  $('pigSub').textContent=`주간 계획 ${won(p.m.plan)}원 중 ${won(p.used)}원 · 꿀꿀이 기분 ${PIG_LAB[p.mood]}`;
}
