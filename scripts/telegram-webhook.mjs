import { Api } from "grammy";

const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_WEBHOOK_SECRET: secret, TELEGRAM_BOT_USERNAME: name, APP_URL: app } = process.env;
if (!token || !name || !/^https:\/\//.test(app || "") || !/^[\w-]{32,256}$/.test(secret || "")) {
  throw new Error("Задайте HTTPS-адрес приложения, токен, имя бота и секрет вебхука длиной 32–256 символов.");
}
try {
  const api = new Api(token);
  const me = await api.getMe();
  if (me.username.toLowerCase() !== name.replace(/^@/, "").toLowerCase()) throw new Error();
  const url = new URL("/api/telegram/webhook", app).href;
  await api.setWebhook(url, { secret_token: secret, allowed_updates: ["message"] });
  if ((await api.getWebhookInfo()).url !== url) throw new Error();
  console.log("Вебхук подключён для @" + me.username);
} catch {
  console.error("Не удалось подключить вебхук. Проверьте адрес, имя бота и доступ к Telegram.");
  process.exitCode = 1;
}
