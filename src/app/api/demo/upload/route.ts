import { handleUpload } from "@vercel/blob/client";
import { NextRequest } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const allowed = [".dem", ".dem.gz", ".dem.zst", ".dem.bz2"];

export async function POST(request: NextRequest) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return Response.json({ error: "Private storage is not configured. Add BLOB_READ_WRITE_TOKEN to the Vercel project." }, { status: 503 });
  }
  try {
    const body = await request.json();
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const lower = pathname.toLowerCase();
        if (!allowed.some((ext) => lower.endsWith(ext))) throw new Error("Unsupported demo file type.");
        return {
          allowedContentTypes: ["application/octet-stream", "application/gzip", "application/zstd", "application/x-bzip2"],
          addRandomSuffix: true
        };
      },
      onUploadCompleted: async ({ blob }) => {
        console.info("Demo upload completed", { pathname: blob.pathname, size: blob.size });
      }
    });
    return Response.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload initialization failed.";
    return Response.json({ error: message }, { status: 400 });
  }
}
