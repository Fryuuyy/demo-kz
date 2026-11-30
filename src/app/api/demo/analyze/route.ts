import { issueSignedToken, presignUrl } from "@vercel/blob";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const workerUrl = process.env.DEMO_WORKER_URL;
const workerSecret = process.env.DEMO_WORKER_SECRET;

export async function POST(request: NextRequest) {
  if (!workerUrl || !workerSecret) {
    return NextResponse.json({ error: "Analysis worker is not configured." }, { status: 503 });
  }

  try {
    const body = await request.json();
    const pathname = typeof body.pathname === "string" ? body.pathname : "";
    const filename = typeof body.filename === "string" ? body.filename : pathname.split("/").pop() || "demo.dem";

    if (!pathname || pathname.length > 1024 || pathname.startsWith("/") || pathname.includes("..")) {
      return NextResponse.json({ error: "Invalid Blob pathname." }, { status: 400 });
    }
    if (!/\.dem(\.gz|\.zst|\.bz2)?$/i.test(filename)) {
      return NextResponse.json({ error: "Supported formats: .dem, .dem.gz, .dem.zst, .dem.bz2." }, { status: 415 });
    }

    const token = await issueSignedToken({
      pathname,
      operations: ["get"],
      validUntil: Date.now() + 15 * 60 * 1000
    });
    const { presignedUrl } = await presignUrl(token, {
      operation: "get",
      pathname,
      access: "private",
      validUntil: Date.now() + 10 * 60 * 1000
    });

    const response = await fetch(new URL("/analyze", workerUrl), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-worker-secret": workerSecret
      },
      body: JSON.stringify({ signedUrl: presignedUrl, filename }),
      signal: AbortSignal.timeout(25000)
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      return NextResponse.json({ error: result.error || "Worker rejected the analysis request." }, { status: response.status });
    }
    return NextResponse.json(result, { status: 202 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not start demo analysis.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  if (!workerUrl || !workerSecret) {
    return NextResponse.json({ error: "Analysis worker is not configured." }, { status: 503 });
  }
  const jobId = request.nextUrl.searchParams.get("jobId");
  if (!jobId || !/^[0-9a-f-]{36}$/i.test(jobId)) {
    return NextResponse.json({ error: "Invalid jobId." }, { status: 400 });
  }
  try {
    const response = await fetch(new URL("/jobs/" + jobId, workerUrl), {
      headers: { "x-worker-secret": workerSecret },
      cache: "no-store",
      signal: AbortSignal.timeout(10000)
    });
    const result = await response.json().catch(() => ({}));
    return NextResponse.json(result, { status: response.status });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not read analysis status.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
