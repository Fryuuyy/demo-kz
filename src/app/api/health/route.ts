export const runtime = "nodejs";
export async function GET() { return Response.json({ ok: true, service: "demo-kz", storageConfigured: Boolean(process.env.BLOB_READ_WRITE_TOKEN), timestamp: new Date().toISOString() }); }
