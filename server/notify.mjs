// 어따썼니 푸시 알림 발송기 — GitHub Actions에서 하루 몇 번 실행된다.
// users/{uid}.json 안의 S.push(토큰·설정·스냅샷)를 읽고, 조건에 맞으면 FCM으로 보낸다.
// 보낸 기록은 pushlog/{uid} 에 남겨 같은 알림을 두 번 보내지 않는다 (클라이언트는 이 컬렉션에 접근 못 함).
import admin from 'firebase-admin';

const key = JSON.parse(process.env.FIREBASE_ADMIN_KEY || '{}');
if (!key.project_id) { console.log('FIREBASE_ADMIN_KEY 시크릿이 아직 없어서 건너뛰어요'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(key) });
const db = admin.firestore(), fcm = admin.messaging();
const APP = 'https://where-did-you-spend-your-money.web.app/';
const TEST = process.env.PUSH_TEST === '1';

const kst = new Date(Date.now() + 9 * 3600e3);
const day = kst.toISOString().slice(0, 10), hour = kst.getUTCHours(), dow = kst.getUTCDay();
const won = n => Math.round(n).toLocaleString('ko-KR');
const daysLeft = pe => Math.round((new Date(pe + 'T00:00Z') - new Date(day + 'T00:00Z')) / 864e5) + 1;

function plan(S, log) {
  const P = S.push, pr = P.prefs || {}, sn = P.snap, out = [];
  if (TEST) return [{ title: '꿀꿀! 알림 잘 온다', body: '이제 기록 잊으면 꿀꿀이가 챙겨 줄게. 예산 넘을 것 같아도 말해 줄게.', tag: 'test' }];
  if (!sn) return out;
  const fresh = sn.pe >= day && sn.ps <= day;            // 스냅샷이 지금 기간 것인지
  const recToday = sn.lastRec === day;
  // 주간 요약 (일요일 밤 9시 이후, 하루 한 번) — 그날 기록 리마인더도 같이 담는다
  if (pr.weekly !== false && dow === 0 && hour >= 21 && log.weekly !== day) {
    const thisWeek = sn.ws <= day && sn.we >= day;
    let body = thisWeek ? `이번 주 ${won(sn.weekOut)}원 썼다` : '이번 주엔 적은 게 하나도 없네?';
    if (thisWeek && sn.main && sn.main.plan) body += ` · ${sn.main.n} 계획의 ${Math.round(sn.main.used / sn.main.plan * 100)}%`;
    if (fresh) { const l = sn.acc.filter(a => a.b > 0).slice(0, 3).map(a => a.b - a.u >= 0 ? `${a.n} ${won(a.b - a.u)}원 남음` : `${a.n} ${won(a.u - a.b)}원 초과`); if (l.length) body += '\n' + l.join(' · '); }
    if (!recToday && pr.remind !== false) body += '\n오늘 쓴 것도 잊지 말고 적자.';
    out.push({ title: '이번 주 꿀꿀이 성적표', body, tag: 'weekly', mark: { weekly: day, remind: day } });
  } else if (pr.remind !== false && hour >= 21 && log.remind !== day && !recToday) {
    out.push({ title: '오늘 쓴 돈, 적었니?', body: '아직 오늘 적은 게 없다. 꿀꿀이가 기다린다, 잊기 전에 적자.', tag: 'remind', mark: { remind: day } });
  }
  // 우대금리: 말일 5일 전부터, 이번 달 못 채운 조건이 있으면 달마다 한 번 (상태는 앱이 S.rateStat 에 남김)
  const rs = S.rateStat, ym = day.slice(0, 7);
  if (pr.rate !== false && S.rate && S.rate.on && rs && rs.ym === ym && (rs.unmet || []).length && hour >= 9 && log.rate !== ym) {
    const last = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate(), left = last - +day.slice(8, 10);
    if (left <= 5) out.push({ title: left ? `우대금리 조건, 말일까지 ${left}일 남았다` : '오늘이 우대금리 조건 마지막 날이다',
      body: rs.unmet.slice(0, 3).join('\n') + (rs.unmet.length > 3 ? `\n외 ${rs.unmet.length - 3}개` : ''), tag: 'rate', mark: { rate: ym } });
  }
  // 예산 경고 (언제든, 기간·계좌·단계마다 한 번)
  if (pr.budget !== false && fresh && hour >= 9) {
    const sent = new Set(log.budget || []);
    for (const a of sn.acc) {
      if (!a.b) continue;
      const left = a.b - a.u, lv = left < 0 ? 'over' : left / a.b <= 0.2 ? 'low' : null;
      if (!lv) continue;
      const k = `${sn.period}|${a.n}|${lv}`;
      if (sent.has(k) || (lv === 'low' && sent.has(`${sn.period}|${a.n}|over`))) continue;
      out.push(lv === 'over'
        ? { title: `${a.n} 예산 넘었다`, body: `${won(-left)}원 넘었어. 월급날까지 ${daysLeft(sn.pe)}일, 꿀꿀이랑 아껴 보자.`, tag: 'b-' + a.n, key: k }
        : { title: `${a.n} 20%도 안 남았다`, body: `${won(left)}원 남았어. ${daysLeft(sn.pe)}일 동안 하루 ${won(left / daysLeft(sn.pe))}원씩만 쓰자.`, tag: 'b-' + a.n, key: k });
    }
    if (sn.main && sn.main.plan && sn.main.used > sn.main.plan && sn.ws <= day && sn.we >= day) {
      const k = `${sn.ws}|week|${sn.main.n}`;
      if (!sent.has(k)) out.push({ title: '이번 주 계획 넘었다', body: `${sn.main.n} 이번 주 ${won(sn.main.used)}원 / 계획 ${won(sn.main.plan)}원. 꿀꿀이 홀쭉해졌어.`, tag: 'week', key: k });
    }
  }
  // 예산 경고가 여러 개면 알림 하나로 묶는다
  const bud = out.filter(m => m.key), rest = out.filter(m => !m.key);
  if (bud.length > 1) rest.push({ title: `꿀꿀이 예산 잔소리 ${bud.length}건`, body: bud.map(m => '· ' + m.title).join('\n'), tag: 'budget', keys: bud.map(m => m.key) });
  else rest.push(...bud);
  return rest;
}

let sentN = 0;
const users = await db.collection('users').get();
for (const doc of users.docs) {
  let S; try { S = JSON.parse(doc.data().json || '{}'); } catch (_) { continue; }
  const P = S.push; if (!P || !(P.tokens || []).length) continue;
  const logRef = db.collection('pushlog').doc(doc.id);
  const log = (await logRef.get()).data() || {};
  const bad = new Set(log.bad || []);
  const msgs = plan(S, log); if (!msgs.length) continue;
  const upd = { budget: [...(log.budget || [])], bad: [...bad] };
  for (const m of msgs) {
    let ok = false;
    for (const t of P.tokens) {
      if (bad.has(t.t)) continue;
      try {
        await fcm.send({ token: t.t, data: { title: m.title, body: m.body, tag: m.tag || '', url: APP },
          webpush: { headers: { Urgency: 'high', TTL: '43200' }, notification: { title: m.title, body: m.body, icon: APP + 'icon-512.png', tag: m.tag || undefined }, fcmOptions: { link: APP } } });
        ok = true; sentN++;
      } catch (e) {
        const c = e.errorInfo?.code || e.code || '';
        console.log('보내기 실패', doc.id.slice(0, 6), t.dev, c);
        if (/registration-token-not-registered|invalid-registration-token|invalid-argument/.test(c)) { bad.add(t.t); upd.bad = [...bad]; }
      }
    }
    if (ok || TEST) { if (m.mark) Object.assign(upd, m.mark); if (m.key) upd.budget.push(m.key); if (m.keys) upd.budget.push(...m.keys); }
  }
  upd.budget = upd.budget.slice(-200);
  if (!TEST) await logRef.set(upd, { merge: true });
}
console.log(`KST ${day} ${hour}시 · 보낸 알림 ${sentN}건${TEST ? ' (테스트)' : ''}`);
process.exit(0);
