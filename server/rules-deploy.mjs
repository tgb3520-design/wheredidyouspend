// firestore.rules 를 Firebase에 적용한다 (GitHub Actions에서 실행, 관리자 키 필요)
import admin from 'firebase-admin';
import { readFileSync } from 'node:fs';
const key = JSON.parse(process.env.FIREBASE_ADMIN_KEY || '{}');
if (!key.project_id) { console.log('FIREBASE_ADMIN_KEY 시크릿이 없어서 건너뛰어요'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(key) });
const src = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
try {
  const rs = await admin.securityRules().releaseFirestoreRulesetFromSource(src);
  console.log('규칙을 적용했어요:', rs.name);
} catch (e) {
  console.error('규칙을 적용하지 못했어요. Firebase 콘솔 → Firestore → 규칙에 firestore.rules 내용을 직접 붙여 넣어 주세요.\n', e.message);
  process.exit(1);
}
