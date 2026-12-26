// Bakiye hareketleri. Her işlem tek D1 batch'inde (tek transaction) yapılır;
// "changes() = 1" koşulu, bir önceki komut gerçekten kayıt değiştirdiyse devam eder.
// Böylece aynı istek iki kez gelse de para iki kez işlenmez.

export const VIDEO_REWARD = 50;
export const REFERRAL_REWARD = 10;
export const PAYOUT_AMOUNT = 250;

/** paid = 0: davet kaydedildi, ödül bekliyor. Eski kayıtların ödülü zaten verildiği için varsayılan 1. */
export async function ensureReferrals(db: D1Database) {
  await db.prepare("CREATE TABLE IF NOT EXISTS referrals (referred_sub TEXT PRIMARY KEY, referrer_sub TEXT NOT NULL, reward INTEGER NOT NULL DEFAULT 10, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, paid INTEGER NOT NULL DEFAULT 1)").run();
  const columns = await db.prepare("PRAGMA table_info(referrals)").all<{ name: string }>();
  if (!columns.results?.some((column) => column.name === "paid")) await db.prepare("ALTER TABLE referrals ADD COLUMN paid INTEGER NOT NULL DEFAULT 1").run();
}

export async function approveVideo(db: D1Database, id: number, userId: string) {
  await ensureReferrals(db);
  await db.batch([
    db.prepare("UPDATE videos SET status = 'Onaylandı' WHERE id = ? AND status <> 'Onaylandı'").bind(id),
    db.prepare("UPDATE contributors SET balance = balance + ? WHERE google_sub = ? AND changes() = 1").bind(VIDEO_REWARD, userId),
    // Davet ödülü, davet edilen kişinin ilk onaylı videosunda bir kez verilir.
    db.prepare("UPDATE referrals SET paid = 1 WHERE referred_sub = ? AND paid = 0 AND changes() = 1").bind(userId),
    db.prepare("UPDATE contributors SET balance = balance + ? WHERE google_sub = (SELECT referrer_sub FROM referrals WHERE referred_sub = ?) AND changes() = 1").bind(REFERRAL_REWARD, userId),
  ]);
}

/** Onaylı video reddedilirse verilen ödül geri alınır. Para çekilmişse bakiye eksiye düşer ve sonraki kazançtan kapanır. */
export async function rejectVideo(db: D1Database, id: number, userId: string) {
  await db.batch([
    db.prepare("UPDATE contributors SET balance = balance - ? WHERE google_sub = ? AND EXISTS (SELECT 1 FROM videos WHERE id = ? AND status = 'Onaylandı')").bind(VIDEO_REWARD, userId, id),
    db.prepare("UPDATE videos SET status = 'Reddedildi' WHERE id = ?").bind(id),
  ]);
}

/** Talep bekliyorsa ve bakiye yetiyorsa onaylar; onayladıysa true döner. */
export async function approvePayout(db: D1Database, id: number, userId: string) {
  const [approved] = await db.batch([
    db.prepare("UPDATE payout_requests SET status = 'Onaylandı' WHERE id = ? AND status = 'İnceleniyor' AND EXISTS (SELECT 1 FROM contributors WHERE google_sub = ? AND balance >= payout_requests.amount)").bind(id, userId),
    db.prepare("UPDATE contributors SET balance = balance - (SELECT amount FROM payout_requests WHERE id = ?) WHERE google_sub = ? AND changes() = 1").bind(id, userId),
  ]);
  return approved.meta.changes === 1;
}
