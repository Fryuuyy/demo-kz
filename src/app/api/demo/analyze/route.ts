import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const workerUrl = process.env.DEMO_WORKER_URL;
const workerSecret = process.env.DEMO_WORKER_SECRET;

export async function POST(request: NextRequest) {
  if (!workerUrl || !workerSecret) return NextResponse.json({ error: "Analysis worker is not configured." }, { status: 503 });
  try {
    const body = await request.json();
    const uploadId = typeof body.uploadId === "string" ? body.uploadId : "";
    const filename = typeof body.filename === "string" ? body.filename : "";
    if (!/^[0-9a-f-]{36}$/i.test(uploadId) || !/^[^/\\\\]{1,255}\\.dem(\\.gz|\\.zst|\\.bz2)?$/i.test(filename)) {
      return NextResponse.json({ error: "Invalid upload ID or demo filename." }, { status: 400 });
    }
    const response = await fetch(new URL("/analyze", workerUrl), {
      method: "POST", headers: { "content-type": "application/json", "x-worker-secret": workerSecret },
      body: JSON.stringify({ uploadId, filename }), signal: AbortSignal.timeout(15000)
    });
    const result = await response.json().catch(() => ({}));
    return NextResponse.json(result, { status: response.status });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not start demo analysis." }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  if (!workerUrl || !workerSecret) return NextResponse.json({ error: "Analysis worker is not configured." }, { status: 503 });
  const jobId = request.nextUrl.searchParams.get("jobId");
  if (!jobId || !/^[0-9a-f-]{36}$/i.test(jobId)) return NextResponse.json({ error: "Invalid jobId." }, { status: 400 });
  try {
    const response = await fetch(new URL("/jobs/" + jobId, workerUrl), {
      headers: { "x-worker-secret": workerSecret }, cache: "no-store", signal: AbortSignal.timeout(10000)
    });
    const result = await response.json().catch(() => ({}));
    return NextResponse.json(result, { status: response.status });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not read analysis status." }, { status: 502 });
  }
}
