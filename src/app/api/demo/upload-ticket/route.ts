import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 15;

const workerUrl = process.env.DEMO_WORKER_URL;
const workerSecret = process.env.DEMO_WORKER_SECRET;

export async function POST() {
  if (!workerUrl || !workerSecret) return NextResponse.json({ error: "Upload worker is not configured." }, { status: 503 });
  try {
    const response = await fetch(new URL("/upload-ticket", workerUrl), {
      method: "POST", headers: { "x-worker-secret": workerSecret },
      signal: AbortSignal.timeout(10000), cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return NextResponse.json({ error: data.error || "Could not create upload ticket." }, { status: response.status });
    return NextResponse.json({ ticket: data.ticket, uploadUrl: new URL("/upload/" + data.ticket, workerUrl).toString(), expiresAt: data.expiresAt });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not reach upload worker." }, { status: 502 });
  }
}
