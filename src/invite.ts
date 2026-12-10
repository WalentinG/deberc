// Код приглашения из ссылки или QR. Ссылка — `https://t.me/<бот>[/<приложение>]?startapp=<код>` (docs/API.md →
// «Общий доступ»); в Mini App код приходит как start_param, сканер QR отдаёт всю ссылку.

/** Код — буквы и цифры (сервер выдаёт 12 знаков). */
const CODE_RE = /^[A-Za-z0-9]{6,64}$/;

/** Код из start_param или из текста QR (ссылка со startapp= или сам код). null — это не приглашение. */
export function inviteCode(text: string | null | undefined): string | null {
  const raw = (text ?? '').trim();
  if (!raw) return null;
  if (CODE_RE.test(raw)) return raw;
  try {
    const url = new URL(raw);
    const code = url.searchParams.get('startapp') ?? url.searchParams.get('tgWebAppStartParam');
    return code && CODE_RE.test(code) ? code : null;
  } catch {
    return null;
  }
}
