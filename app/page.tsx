"use client";

import { useEffect, useState } from "react";

type ChatMessage = { id: number; senderRole: "user" | "admin"; body: string; createdAt: string };
type DashboardData = { balance: number; approvedCount: number; videos: { id: number; title: string; category: string; status: string; createdAt: string }[]; referralCode: string | null; referredBy: boolean; referralCount: number };

async function optimizeScreenshot(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Lütfen ekran görüntüsü seç.");
  const source = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => { const element = new Image(); element.onload = () => resolve(element); element.onerror = reject; element.src = source; });
    const longestSide = 1280;
    const scale = Math.min(1, longestSide / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.72));
    if (!blob || blob.size > 700 * 1024) throw new Error("Ekran görüntüsü çok büyük. Lütfen daha küçük bir görsel seç.");
    return new File([blob], "teyit-ekran-goruntusu.jpg", { type: "image/jpeg" });
  } finally { URL.revokeObjectURL(source); }
}

export default function Home() {
  const [view, setView] = useState<"dashboard">("dashboard");
  const isAdminPath = typeof window !== "undefined" && window.location.pathname === "/admin";
  const [showForm, setShowForm] = useState(false);
  const [opening, setOpening] = useState(false);
  const [showMessages, setShowMessages] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatText, setChatText] = useState("");
  const [sent, setSent] = useState(false);
  const [user, setUser] = useState<{ name: string; picture?: string } | null>(null);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [presence, setPresence] = useState({ online: 0, visitors: 0 });
  const [adminPassword, setAdminPassword] = useState("");
  const [adminMessage, setAdminMessage] = useState("");
  const [showPayout, setShowPayout] = useState(false);
  const [payoutName, setPayoutName] = useState("");
  const [payoutIban, setPayoutIban] = useState("");
  const [sessionBlocked, setSessionBlocked] = useState(false);
  const [manualReferralCode, setManualReferralCode] = useState("");
  useEffect(() => { const code = new URLSearchParams(window.location.search).get("ref")?.trim(); if (code) setManualReferralCode(code); }, []);
  const referralCodeForLogin = manualReferralCode.trim();
  const googleLoginUrl = /^[A-Za-z0-9_-]{8,64}$/.test(referralCodeForLogin)
    ? `https://haberkazanc.halkompleksi33.workers.dev/api/auth/google?ref=${encodeURIComponent(referralCodeForLogin)}`
    : "https://haberkazanc.halkompleksi33.workers.dev/api/auth/google";
  useEffect(() => {
    const handoff = new URLSearchParams(window.location.hash.slice(1)).get("hk");
    if (handoff) { setOpening(true); window.history.replaceState(null, "", window.location.pathname + window.location.search); }
    const ready = handoff ? fetch("/api/auth/handoff", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: handoff }) }).then((response) => response.ok).catch(() => false) : Promise.resolve(false);
    ready.then(() => fetch("/api/auth/me", { credentials: "include", cache: "no-store" })).then((response) => response.ok ? response.json() : null).then((currentUser) => {
      setUser(currentUser);
      if (handoff && !currentUser) setSessionBlocked(true);
      if (currentUser) { setPayoutName(currentUser.name || ""); fetch("/api/dashboard").then((response) => response.ok ? response.json() : null).then(setDashboard).catch(() => setDashboard(null)); } else setDashboard(null);
    }).catch(() => setUser(null)).finally(() => setOpening(false));
  }, []);
  useEffect(() => {
    if (!user) return;
    fetch("/api/messages", { credentials: "include" }).then((response) => response.ok ? response.json() : null).then((data) => { if (data) setMessages(data.messages || []); }).catch(() => undefined);
  }, [user]);
  useEffect(() => {
    let visitorId = localStorage.getItem("hk_visitor_id");
    if (!visitorId) { visitorId = crypto.randomUUID().replaceAll("-", ""); localStorage.setItem("hk_visitor_id", visitorId); }
    const ping = () => fetch("/api/presence", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ visitorId }) }).then((response) => response.ok ? response.json() : null).then((data) => { if (data) setPresence(data); }).catch(() => undefined);
    ping();
    const timer = window.setInterval(ping, 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const sendMessage = async (event: React.FormEvent<HTMLFormElement>) => { event.preventDefault(); const body = chatText.trim(); if (!body) return; const response = await fetch("/api/messages", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ body }) }); const data = await response.json().catch(() => null); if (response.ok && data?.message) { setMessages((items) => [...items, data.message]); setChatText(""); } else alert("Mesaj gönderilemedi. Lütfen yeniden giriş yapıp tekrar dene."); };
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      const form = new FormData(event.currentTarget);
      const screenshot = form.get("screenshot");
      if (!(screenshot instanceof File)) throw new Error("Lütfen ekran görüntüsü seç.");
      form.set("screenshot", await optimizeScreenshot(screenshot));
      const response = await fetch("/api/videos", { method: "POST", credentials: "include", body: form });
      const data = await response.json().catch(() => ({}));
      if (response.ok) { setSent(true); setShowForm(false); }
      else if (response.status === 401) alert("Oturumun sona ermiş. Lütfen Google ile yeniden giriş yap.");
      else alert(data.error || "Teyit kaydı gönderilemedi. Lütfen tekrar dene.");
    } catch (error) { alert(error instanceof Error ? error.message : "Teyit kaydı gönderilemedi."); }
  };
  const submitPayout = async (event: React.FormEvent<HTMLFormElement>) => { event.preventDefault(); const response = await fetch("/api/payouts", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ fullName: payoutName, iban: payoutIban }) }); const data = await response.json().catch(() => ({})); if (response.ok) { setShowPayout(false); alert(`${data.amount} TL ödeme talebin incelemeye alındı.`); } else alert(data.error || "Ödeme talebi oluşturulamadı."); };
  const claimReferral = async () => {
    const code = manualReferralCode.trim();
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(code)) { alert("Geçerli bir referans kodu gir."); return; }
    const response = await fetch("/api/referrals/claim", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { alert(data.error || "Referans kodu uygulanamadı."); return; }
    setDashboard((current) => current ? { ...current, balance: data.balance, referredBy: data.referredBy } : current);
    alert("Referans kodu uygulandı. İlk videon onaylanınca referans sahibine 10 TL eklenir.");
  };
  return <main className="min-h-screen bg-[#f4f8fc] text-slate-950">
    {sessionBlocked && <p className="bg-amber-100 px-5 py-3 text-center text-sm text-slate-800">Tarayıcın girişi burada tutmadı. <a className="font-bold underline" href="https://haberkazanc.halkompleksi33.workers.dev/" target="_top">Panelini açmak için buraya dokun</a></p>}
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-[#f4f8fc]/95 backdrop-blur"><div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between px-5 sm:px-8">
      <button className="flex items-center gap-3 text-left" onClick={() => setView("dashboard")}><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#1457d9] text-lg font-black text-white">H</span><span><strong className="block text-base tracking-tight">HaberKazanç</strong><span className="block text-xs text-slate-500">İçeriğini gelire dönüştür</span></span></button>
      {user && <nav className="hidden items-center gap-1 md:flex"><button onClick={() => setView("dashboard")} className={view === "dashboard" ? "nav active" : "nav"}>Panelim</button><button onClick={() => setShowForm(true)} className="nav">Haber yükle</button><button onClick={() => user ? setShowMessages(true) : alert("Mesajlaşmak için önce Google ile giriş yapmalısın.")} className="nav">Mesajlar</button></nav>}
      <div className="hidden items-center gap-3 text-xs font-semibold text-slate-600 lg:flex"><span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-emerald-500" />{presence.online} online</span><span>👁 {presence.visitors} ziyaretçi</span></div>
      {user && <button type="button" aria-label="Mesajlar" onClick={() => setShowMessages(true)} className="grid h-10 w-10 place-items-center rounded-xl border border-slate-200 bg-white text-base shadow-sm md:hidden">💬</button>}
      {user ? <button onClick={() => fetch("/api/auth/logout", { method: "POST" }).then(() => setUser(null))} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold shadow-sm"><span className="grid h-7 w-7 place-items-center overflow-hidden rounded-full bg-[#dbeafe] text-xs text-[#1457d9]">{user.picture ? <img src={user.picture} alt="" className="h-full w-full object-cover" /> : user.name.slice(0, 2).toUpperCase()}</span><span className="hidden sm:inline">{user.name}</span></button> : <a href={googleLoginUrl} target="_top" className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold shadow-sm"><span className="grid h-7 w-7 place-items-center rounded-full bg-[#dbeafe] text-xs text-[#1457d9]">G</span><span>Giriş yap</span></a>}
    </div></header>
    {isAdminPath ? <Admin password={adminPassword} setPassword={setAdminPassword} message={adminMessage} reset={async () => { const response = await fetch("/api/admin/reset", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: adminPassword }) }); setAdminMessage(response.ok ? "Yönetim verileri sıfırlandı." : "Şifre hatalı."); }} /> : opening ? <p className="px-5 py-24 text-center text-slate-600">Panelin açılıyor…</p> : !user ? <Welcome googleLoginUrl={googleLoginUrl} referralCode={manualReferralCode} setReferralCode={setManualReferralCode} /> : <Dashboard openForm={() => setShowForm(true)} openPayout={() => setShowPayout(true)} sent={sent} userName={user?.name} dashboard={dashboard} referralCode={manualReferralCode} setReferralCode={setManualReferralCode} googleLoginUrl={googleLoginUrl} claimReferral={claimReferral} />}
    {showPayout && <div className="modal-backdrop"><form className="modal" onSubmit={submitPayout}><button type="button" className="close" onClick={() => setShowPayout(false)}>×</button><p className="eyebrow">ÖDEME TALEBİ</p><h2>Ödeme bilgilerini gir</h2><p className="form-intro">Talebin incelemeye alınır. IBAN bilgini doğru girdiğinden emin ol.</p><label>Ad soyad<input required value={payoutName} onChange={(event) => setPayoutName(event.target.value)} maxLength={120} /></label><label>Türkiye IBAN<input required value={payoutIban} onChange={(event) => setPayoutIban(event.target.value.toUpperCase())} placeholder="TR00 0000 0000 0000 0000 0000 00" inputMode="text" maxLength={32} /></label><button className="primary wide">Ödeme talebi oluştur</button></form></div>}
    {showMessages && <div className="modal-backdrop"><form className="modal" onSubmit={sendMessage}><button type="button" className="close" onClick={() => setShowMessages(false)}>×</button><p className="eyebrow">ÖZEL MESAJLAR</p><h2>Yönetimle mesajlaş</h2><p className="form-intro">Sorunu, önerini veya gönderinle ilgili notunu doğrudan yönetime yaz.</p><div className="max-h-72 space-y-3 overflow-y-auto rounded-xl bg-slate-50 p-3">{messages.length ? messages.map((item) => <div key={item.id} className={item.senderRole === "user" ? "ml-8 rounded-xl bg-[#1457d9] px-3 py-2 text-sm text-white" : "mr-8 rounded-xl bg-white px-3 py-2 text-sm text-slate-700 shadow-sm"}><strong className="mb-1 block text-xs opacity-70">{item.senderRole === "user" ? "Sen" : "Yönetim"}</strong>{item.body}</div>) : <p className="py-6 text-center text-sm text-slate-500">Henüz mesaj yok. İlk mesajı sen gönder.</p>}</div><label>Mesajın<textarea required value={chatText} onChange={(event) => setChatText(event.target.value)} rows={3} maxLength={1000} placeholder="Mesajını yaz..." /></label><button className="primary wide">Mesaj gönder</button></form></div>}
    {showForm && <div className="modal-backdrop"><form className="modal" onSubmit={submit}><button type="button" className="close" onClick={() => setShowForm(false)}>×</button><p className="eyebrow">VİDEO TEYİTİ</p><h2>Gönderini teyit için yükle</h2><p className="form-intro">Videonu önce WhatsApp üzerinden gönder, ardından gönderi ekran görüntünü buraya ekle.</p><a className="mb-5 flex items-center justify-between rounded-xl border border-[#c9ddd2] bg-[#f5fcf7] px-4 py-3 text-sm font-semibold text-[#17663e] transition hover:border-[#25d366] hover:bg-[#ecfbf0]" target="_blank" rel="noreferrer" href="https://wa.me/905307285405?text=HaberKazanç%20video%20gönderimim%20için%20teyit%20istiyorum."><span><span className="mr-2 inline-grid h-6 w-6 place-items-center rounded-full bg-[#25d366] text-xs text-white">↗</span>WhatsApp’tan video gönder</span><span className="text-xs font-medium text-slate-500">0530 728 54 05</span></a><label>Google hesabın<input name="accountName" readOnly value={user?.name || "Google ile giriş gerekli"} /></label><label>WhatsApp gönderi ekran görüntüsü<input required name="screenshot" type="file" accept="image/png,image/jpeg,image/webp" /><span className="hint">PNG, JPG veya WebP ekran görüntüsü</span></label><label>Kısa not (isteğe bağlı)<textarea name="note" rows={2} placeholder="Videonla ilgili kısa bilgi..." /></label><button className="primary wide">Teyiti yönetici onayına gönder</button></form></div>}
  </main>;
}

function GoogleButton({ href }: { href: string }) {
  return <a href={href} target="_top" className="google-start"><span className="google-mark" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.3h5.9a5 5 0 0 1-2.2 3.3v2.8h3.6c2.1-1.9 3.3-4.8 3.3-8.2Z" /><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.2v2.8A11 11 0 0 0 12 23Z" /><path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2.2a11 11 0 0 0 0 9.8l3.6-2.8Z" /><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.6l3.2-3.1A11 11 0 0 0 2.2 7.1l3.6 2.8C6.7 7.3 9.1 5.4 12 5.4Z" /></svg></span>Google ile başla</a>;
}

function Welcome({ googleLoginUrl, referralCode, setReferralCode }: { googleLoginUrl: string; referralCode: string; setReferralCode: (value: string) => void }) {
  const steps = [
    ["Google ile gir", "Ayrı bir şifre gerekmez."],
    ["Videonu WhatsApp’tan gönder", "Sonra gönderinin ekran görüntüsünü siteye yükle."],
    ["Onaylanınca 50 TL kazan", "Bakiyen 250 TL olunca IBAN’ına ödeme iste."],
  ];
  return <section className="mx-auto max-w-5xl px-5 pb-14 pt-7 sm:px-8 md:pt-14">
    <div className="grid gap-9 md:grid-cols-[1.1fr_.9fr] md:items-center md:gap-14">
      <div>
        <p className="mb-3 text-sm font-bold text-[#1457d9]">Mersin Manşet’in haber videosu sayfası</p>
        <h1 className="!tracking-[-0.04em]">Videonu gönder,<br />50 TL kazan</h1>
        <p className="lede">Mersin’de bir olaya mı denk geldin? Çek, gönder. Onaylanan her video için bakiyene 50 TL eklenir.</p>
        <GoogleButton href={googleLoginUrl} />
        <p className="mt-3 text-center text-sm text-slate-600 md:text-left">Üyelik ücretsiz.</p>
      </div>
      <div>
        <h2>Nasıl çalışır?</h2>
        <ol className="steps">{steps.map(([title, text], index) => <li key={title}><span>{index + 1}</span><div><strong>{title}</strong><p>{text}</p></div></li>)}</ol>
      </div>
    </div>
    <div className="mt-9 border-t border-slate-200 pt-6 text-sm text-slate-600">
      <details open={referralCode ? true : undefined}><summary className="cursor-pointer font-bold text-slate-700">Davet kodun var mı?</summary><input aria-label="Davet kodu" value={referralCode} onChange={(event) => setReferralCode(event.target.value)} className="mt-3 w-full max-w-sm rounded-lg border border-slate-300 bg-white px-3 py-3 text-base" placeholder="Kodu buraya yaz" maxLength={64} /><p className="mt-2">Kodu yaz, sonra “Google ile başla”ya dokun.</p></details>
      <p className="mt-6">Sorun için WhatsApp: <a className="font-bold text-[#17663e] underline" target="_blank" rel="noreferrer" href="https://wa.me/905307285405">0530 728 54 05</a></p>
      <p className="mt-3"><a className="underline" href="/kosullar" target="_blank" rel="noreferrer">Kullanım koşulları</a> · <a className="underline" href="/gizlilik" target="_blank" rel="noreferrer">Gizlilik</a></p>
    </div>
  </section>;
}

function Dashboard({ openForm, openPayout, sent, userName, dashboard, referralCode, setReferralCode, googleLoginUrl, claimReferral }: { openForm: () => void; openPayout: () => void; sent: boolean; userName?: string; dashboard: DashboardData | null; referralCode: string; setReferralCode: (value: string) => void; googleLoginUrl: string; claimReferral: () => void }) {
  const balance = dashboard?.balance ?? 0;
  const remaining = Math.max(250 - balance, 0);
  return <section className="mx-auto max-w-7xl px-5 py-8 sm:px-8"><div className="mb-8 flex flex-col justify-between gap-5 md:flex-row md:items-end"><div><p className="eyebrow">KATKI PANELİ</p><h1>Merhaba, {userName || "Kullanıcı"} <span>✦</span></h1><p className="lede">Video haberini gönder, onaylandığında bakiyene 50 TL eklenir.</p></div><button className="primary" onClick={openForm}>+ Video Teyit Yükle</button></div>{sent && <div className="mb-6 rounded-2xl border border-[#bce4d0] bg-[#effcf4] px-5 py-4 text-sm text-[#17663e]"><strong>Videon incelemeye gönderildi.</strong> Onaylandığında bakiyene 50 TL eklenecek.</div>}<div className="grid gap-5 lg:grid-cols-[1.4fr_.9fr_.9fr]"><article className="balance-card"><p>Mevcut bakiye</p><div className="balance"><strong>{balance}</strong><span>TL</span></div><div className="progress"><span style={{ width: `${Math.max(0, Math.min((balance / 250) * 100, 100))}%` }} /></div><small>Çekim limiti için <b>{remaining} TL</b> daha kazanmalısın</small></article><article className="stat-card"><span className="icon blue">✓</span><div><p>Onaylanan video</p><strong>{dashboard?.approvedCount ?? 0}</strong><small>Henüz onaylanan video yok</small></div></article><article className="stat-card"><span className="icon orange">₺</span><div><p>Çekilebilir tutar</p><strong>{balance >= 250 ? `${balance} TL` : "—"}</strong><small>Minimum limit: 250 TL</small></div></article></div><div className="mt-8 grid gap-8 lg:grid-cols-[1.55fr_.8fr]"><section className="panel"><div className="panel-head"><div><p className="eyebrow">VİDEOLARIM</p><h2>Son gönderiler</h2></div><button className="link" onClick={openForm}>Yeni video →</button></div><div className="divide-y divide-slate-100">{dashboard?.videos?.length ? dashboard.videos.map((item) => <article key={item.id} className="submission"><span className="topic amber">▶</span><div className="min-w-0 flex-1"><h3>{item.title}</h3><p>{item.category} · {new Date(item.createdAt).toLocaleDateString("tr-TR")}</p></div><span className="badge amber">{item.status}</span></article>) : <p className="px-5 py-8 text-sm text-slate-500">Henüz video haber göndermedin.</p>}</div></section><aside className="space-y-5"><section className="panel payout"><p className="eyebrow">PARA ÇEKME</p><h2>250 TL’ye ulaşınca</h2><p>IBAN bilgini ekleyerek ödeme talebi oluşturabilirsin. Talepler haftalık işleme alınır.</p><button className={balance >= 250 ? "payout-ready" : undefined} disabled={balance < 250} onClick={openPayout}>{balance >= 250 ? "✨ Ödeme talebi oluştur" : "Ödeme talebi oluştur"}</button></section><section className="note"><strong>Referansla kazan</strong><p>Bağlantını paylaş; referansınla katılan her kişinin ilk videosu onaylandığında hesabına <b>10 TL</b> eklenir.</p>{dashboard?.referralCode ? <a className="mt-3 block break-all text-xs font-semibold text-[#1457d9]" target="_top" href={`https://www.mersinmanset.tr/haberkazanc/?ref=${dashboard.referralCode}`}>www.mersinmanset.tr/haberkazanc/?ref={dashboard.referralCode}</a> : <p className="mt-2 text-xs">Google ile giriş yaptıktan sonra referans bağlantın burada görünür.</p>}<div className="mt-4 border-t border-slate-200 pt-4"><p className="text-xs font-bold text-slate-700">Referans kodu gir</p>{dashboard?.referredBy ? <p className="mt-1 text-xs text-emerald-700">Referans kodun uygulandı.</p> : <>{<input value={referralCode} onChange={(event) => setReferralCode(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs" placeholder="Referans kodu" maxLength={64} />}{userName ? <button type="button" className="primary mt-2 w-full py-2 text-xs" onClick={claimReferral}>Kodu uygula</button> : <a className="mt-2 block rounded-lg bg-[#1457d9] px-3 py-2 text-center text-xs font-bold text-white" href={googleLoginUrl} target="_top">Kodla Google ile giriş yap</a>}<p className="mt-2 text-[11px] text-slate-500">Kod yalnızca bir kez uygulanabilir.</p></>}</div></section></aside></div></section>;
}

function Admin({ password, setPassword, message, reset }: { password: string; setPassword: (value: string) => void; message: string; reset: () => void }) { return <section className="mx-auto max-w-2xl px-5 py-8 sm:px-8"><p className="eyebrow">YÖNETİM ALANI</p><h1>Yönetim paneli</h1><p className="lede">Bekleyen video teyitleri ve kazanç kayıtlarını buradan yönetebilirsin.</p><section className="panel mt-8"><h2>Verileri sıfırla</h2><p className="mt-2 text-sm text-slate-600">Bu işlem video teyitlerini, kullanıcı bakiyelerini ve referans kayıtlarını kalıcı olarak temizler.</p><label className="mt-5 block">Yönetim şifresi<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Şifre" /></label><button type="button" className="reject mt-4" onClick={reset}>Tüm yönetim verilerini sıfırla</button>{message && <p className="mt-4 text-sm font-semibold text-[#17663e]">{message}</p>}</section></section>; }