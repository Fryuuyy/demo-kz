import { NextRequest } from "next/server";
export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  try {
    const body = await request.json() as { url?: string };
    const value = (body.url || "").trim();
    if (!value) return Response.json({ error: "Вставь прямую ссылку на файл демо." }, { status: 400 });
    let parsed: URL;
    try { parsed = new URL(value); } catch { return Response.json({ error: "Некорректная ссылка." }, { status: 400 }); }
    if (parsed.protocol !== "https:") return Response.json({ error: "Разрешены только HTTPS-ссылки." }, { status: 400 });
    const extOk = /\\.(dem|dem\\.gz|dem\\.zst|dem\\.bz2)(?:$|[?#])/i.test(parsed.pathname + parsed.search);
    if (!extOk) return Response.json({ error: "Ссылка должна вести непосредственно на файл .dem, .dem.gz, .dem.zst или .dem.bz2. Ссылка на страницу матча не является файлом демо." }, { status: 400 });
    return Response.json({ error: "Прямая загрузка по URL пока не подключена. Скачай демо на устройство и загрузи файл через форму — он отправится напрямую в приватное хранилище." }, { status: 501 });
  } catch {
    return Response.json({ error: "Не удалось обработать ссылку." }, { status: 400 });
  }
}
