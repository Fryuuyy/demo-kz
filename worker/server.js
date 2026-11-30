const express = require("express");
const multer = require("multer");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { parseEvent } = require("@laihoe/demoparser2");

const execFileAsync = promisify(execFile);
const app = express();
const upload = multer({ dest: os.tmpdir(), limits: { fileSize: 8 * 1024 * 1024 * 1024 } });
const port = Number(process.env.PORT || 10000);
const secret = process.env.WORKER_SECRET;

app.get("/health", (_req, res) => res.json({
  ok: true, service: "csdemo-analysis-worker", parser: "demoparser2",
  compressedInput: ["dem", "dem.gz", "dem.zst", "dem.bz2"],
  voiceExtraction: "not_configured", videoRendering: "not_configured"
}));

async function decompress(input, originalName) {
  const lower = originalName.toLowerCase();
  if (lower.endsWith(".dem")) return input;
  const output = path.join(os.tmpdir(), path.basename(input) + ".dem");
  let command, args;
  if (lower.endsWith(".dem.gz")) { command = "gzip"; args = ["-dc", input]; }
  else if (lower.endsWith(".dem.zst")) { command = "zstd"; args = ["-q", "-d", "-c", input]; }
  else if (lower.endsWith(".dem.bz2")) { command = "bzip2"; args = ["-dc", input]; }
  else throw new Error("Unsupported demo extension. Expected .dem, .dem.gz, .dem.zst or .dem.bz2.");
  try {
    const out = fs.createWriteStream(output);
    await new Promise((resolve, reject) => {
      const child = require("node:child_process").spawn(command, args);
      child.stdout.pipe(out);
      child.stderr.on("data", () => {});
      child.on("error", reject);
      child.on("close", code => code === 0 ? resolve() : reject(new Error(command + " decompression failed with exit code " + code)));
      out.on("error", reject);
    });
    return output;
  } catch (error) {
    fs.promises.unlink(output).catch(() => {});
    throw error;
  }
}

app.post("/analyze", (req, res, next) => {
  if (!secret || req.get("x-worker-secret") !== secret) return res.status(401).json({ error: "Unauthorized" });
  next();
}, upload.single("demo"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Missing multipart field: demo" });
  const sourcePath = req.file.path;
  let demoPath = sourcePath;
  try {
    const originalName = req.file.originalname || "uploaded.dem";
    demoPath = await decompress(sourcePath, originalName);
    const events = parseEvent(demoPath, "player_death",
      ["attacker_name", "user_name", "weapon", "headshot"],
      ["total_rounds_played"]);
    const kills = Array.isArray(events) ? events.map((event, index) => ({
      id: index + 1, tick: Number(event.tick ?? 0),
      round: Number(event.total_rounds_played ?? 0) + 1,
      attacker: event.attacker_name || "Unknown",
      victim: event.user_name || "Unknown",
      weapon: event.weapon || "unknown", headshot: Boolean(event.headshot)
    })) : [];
    return res.json({
      status: "parsed", source: originalName, killCount: kills.length, kills,
      voice: { status: "not_checked", message: "Voice extraction is not implemented. The demo may not contain voice packets." },
      clips: { status: "not_rendered", message: "MP4 rendering is not implemented in this worker." }
    });
  } catch (error) {
    console.error("Demo parse failed", error);
    return res.status(422).json({ status: "parse_failed", error: error instanceof Error ? error.message : "Unknown parser error" });
  } finally {
    fs.promises.unlink(sourcePath).catch(() => {});
    if (demoPath !== sourcePath) fs.promises.unlink(demoPath).catch(() => {});
  }
});

app.listen(port, "0.0.0.0", () => console.log("CSDEMO worker listening on " + port));
