const ADMIN_URL = "https://haberkazanc.halkompleksi33.workers.dev/admin";

/** Site sahibine Telegram'dan haber verir. Ayar yoksa ya da Telegram cevap vermezse site aynen çalışır. */
export async function notifyOwner(text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: `${text}\n\nPanel: ${ADMIN_URL}`, link_preview_options: { is_disabled: true } }),
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) console.error("Telegram bildirimi gitmedi:", response.status);
  } catch { console.error("Telegram bildirimi gitmedi: bağlantı kurulamadı"); }
}
