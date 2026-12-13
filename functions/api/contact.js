// お問い合わせフォーム・ご意見箱の送信を受け取るCloudflare Pages Function。
// Turnstileでスパム対策、Resend経由でCONTACT_NOTIFY_EMAILへ通知メールを送る。
// 送信内容・送信元IPはどこにも保存しない（このリクエスト処理のみで完結する）。
// ご意見箱（formType: "goiken"）は、お名前・メールアドレス・件名を任意にする。お問い合わせの必須項目は変えない。

const ALLOWED_CATEGORIES = ["記事内容の訂正・削除依頼", "情報提供", "PR・広告掲載の相談", "その他"];
export const GOIKEN_CATEGORIES = ["まちカルテへの追加要望", "取り上げてほしい地域情報", "記事への意見・誤りの指摘", "その他"];
const MAX_LENGTHS = { name: 100, email: 200, subject: 200, message: 2000 };

function stripHtml(value) {
  return String(value).replace(/<[^>]*>/g, "");
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

// メールの件名・名前欄に改行などの制御文字が入らないよう、空白に置き換える
const oneLine = (v) => String(v).replace(/[\u0000-\u001f\u007f]+/g, " ").trim();

const isText = (v, max) => typeof v === "string" && v.length > 0 && v.length <= max;
// 任意項目：未入力（undefined・空文字）か、上限以内の文字列
const isOptionalText = (v, max) => v === undefined || v === "" || (typeof v === "string" && v.length <= max);

function validContact({ name, email, category, subject, message }) {
  return (
    isText(name, MAX_LENGTHS.name) &&
    isText(email, MAX_LENGTHS.email) && isValidEmail(email) &&
    ALLOWED_CATEGORIES.includes(category) &&
    isText(subject, MAX_LENGTHS.subject) &&
    isText(message, MAX_LENGTHS.message)
  );
}

function validGoiken({ name, email, category, subject, message }) {
  return (
    isOptionalText(name, MAX_LENGTHS.name) &&
    isOptionalText(email, MAX_LENGTHS.email) && (!email || isValidEmail(email)) &&
    GOIKEN_CATEGORIES.includes(category) &&
    isOptionalText(subject, MAX_LENGTHS.subject) &&
    typeof message === "string" && message.trim().length > 0 && message.length <= MAX_LENGTHS.message
  );
}

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "送信内容を読み取れませんでした。" }, { status: 400 });
  }

  const { name, email, category, subject, message, turnstileToken, formType, website, consent } = body ?? {};
  const isGoiken = formType === "goiken";
  // ご意見箱は、プライバシーポリシーへの同意（consent: true）もサーバーで確かめる
  const valid = isGoiken
    ? validGoiken({ name, email, category, subject, message }) && consent === true
    : validContact({ name, email, category, subject, message });

  if (!valid || !turnstileToken || typeof turnstileToken !== "string") {
    return Response.json({ ok: false, error: "入力内容をご確認ください。" }, { status: 400 });
  }

  // ご意見箱の見えない入力欄（website）に値がある送信は、自動投稿とみなしてメールを送らずに終える
  if (isGoiken && typeof website === "string" && website !== "") {
    return Response.json({ ok: true });
  }

  const verifyRes = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      secret: env.TURNSTILE_SECRET_KEY,
      response: turnstileToken,
      remoteip: request.headers.get("CF-Connecting-IP") ?? "",
    }),
  });
  const verifyJson = await verifyRes.json().catch(() => ({ success: false }));
  if (!verifyJson.success) {
    return Response.json({ ok: false, error: "認証に失敗しました。もう一度お試しください。" }, { status: 400 });
  }

  const safe = {
    name: stripHtml(name ?? "").slice(0, MAX_LENGTHS.name),
    email: stripHtml(email ?? "").slice(0, MAX_LENGTHS.email),
    category: stripHtml(category),
    subject: stripHtml(subject ?? "").slice(0, MAX_LENGTHS.subject),
    message: stripHtml(message).slice(0, MAX_LENGTHS.message),
  };
  if (isGoiken) {
    safe.name = oneLine(safe.name);
  }
  // 件名はメールの見出しに入るため、お問い合わせ・ご意見箱とも改行などの制御文字を空白にする
  safe.subject = oneLine(safe.subject);

  const emailText = isGoiken
    ? [
        `投稿の種類：${safe.category}`,
        `件名：${safe.subject || "（なし）"}`,
        `お名前・団体名：${safe.name || "（未入力）"}`,
        `メールアドレス：${safe.email || "（未入力）"}`,
        "",
        "--- 内容 ---",
        safe.message,
      ].join("\n")
    : [
        `お問い合わせ種別：${safe.category}`,
        `件名：${safe.subject}`,
        `お名前・団体名：${safe.name}`,
        `メールアドレス：${safe.email}`,
        "",
        "--- 内容 ---",
        safe.message,
      ].join("\n");

  const sendRes = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
    },
    body: JSON.stringify({
      from: env.CONTACT_FROM_EMAIL,
      to: env.CONTACT_NOTIFY_EMAIL,
      ...(safe.email ? { reply_to: safe.email } : {}),
      subject: isGoiken
        ? `[宝塚Today ご意見箱] ${safe.category}：${safe.subject || "（件名なし）"}`
        : `[宝塚Today お問い合わせ] ${safe.category}：${safe.subject}`,
      text: emailText,
    }),
  });

  if (!sendRes.ok) {
    return Response.json({ ok: false, error: "送信に失敗しました。しばらくしてから再度お試しください。" }, { status: 502 });
  }

  return Response.json({ ok: true });
}
