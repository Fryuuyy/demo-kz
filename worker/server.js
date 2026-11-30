const express = require("express");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pipeline } = require("node:stream/promises");
const { Readable } = require("node:stream");
const { spawn } = require("node:child_process");
const { parseEvent, parseHeader, parsePlayerInfo, listGameEvents } = require("@laihoe/demoparser2");

const app = express();
app.use(express.json({ limit: "32kb" }));
const port = Number(process.env.PORT || 10000);
const secret = process.env.WORKER_SECRET;
const jobs = new Map();
const JOB_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_IN_MEMORY_JOBS = 100;
function pruneJobs() {
  const now = Date.now();
  for (const [id, job] of jobs) {
    if (now - Date.parse(job.createdAt) > JOB_TTL_MS) jobs.delete(id);
  }
  while (jobs.size > MAX_IN_MEMORY_JOBS) jobs.delete(jobs.keys().next().value);
}
setInterval(pruneJobs, 10 * 60 * 1000).unref();

app.get("/health", (_req, res) => res.json({
  ok: true, service: "csdemo-analysis-worker", parser: "demoparser2",
  supported: [".dem", ".dem.gz", ".dem.zst", ".dem.bz2"],
  voiceExtraction: "not_implemented", videoRendering: "not_implemented"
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
    const child = spawn(command, args);
    const out = fs.createWriteStream(output);
    child.stderr.on("data", chunk => console.error(command, String(chunk)));
    const close = new Promise((resolve, reject) => {
      child.on("error", reject);
      child.on("close", code => code === 0 ? resolve() : reject(new Error(command + " decompression failed with exit code " + code)));
    });
    await Promise.all([pipeline(child.stdout, out), close]);
    return output;
  } catch (error) {
    fs.promises.unlink(output).catch(() => {});
    throw error;
  }
}

async function parseDemo(filePath, originalName, job) {
  let demoPath = filePath;
  try {
    job.status = "decompressing";
    demoPath = await decompress(filePath, originalName);
    job.status = "parsing";
    const header = parseHeader(demoPath);
    const playersRaw = parsePlayerInfo(demoPath);
    const gameEvents = listGameEvents(demoPath);
    const events = parseEvent(
      demoPath,
      "player_death",
      ["attacker_name", "user_name", "weapon", "headshot", "attacker_steamid", "user_steamid"],
      ["total_rounds_played"]
    );
    const rows = Array.isArray(events) ? events : [];
    const kills = rows.map((event, index) => ({
      id: index + 1,
      tick: Number(event.tick ?? 0),
      round: Number(event.total_rounds_played ?? 0) + 1,
      attacker: event.attacker_name || "Unknown",
      attackerSteamId: event.attacker_steamid || null,
      victim: event.user_name || "Unknown",
      victimSteamId: event.user_steamid || null,
      weapon: event.weapon || "unknown",
      headshot: Boolean(event.headshot)
    }));
    const byRoundPlayer = new Map();
    for (const kill of kills) {
      if (!kill.attackerSteamId || kill.attacker === "Unknown") continue;
      const key = kill.round + ":" + kill.attackerSteamId;
      const item = byRoundPlayer.get(key) || { round: kill.round, attacker: kill.attacker, attackerSteamId: kill.attackerSteamId, kills: [] };
      item.kills.push(kill);
      byRoundPlayer.set(key, item);
    }
    const multikills = [...byRoundPlayer.values()]
      .filter(item => item.kills.length >= 2)
      .map(item => ({
        round: item.round,
        player: item.attacker,
        playerSteamId: item.attackerSteamId,
        count: item.kills.length,
        type: item.kills.length >= 5 ? "ACE" : item.kills.length === 4 ? "QUAD_KILL" : item.kills.length === 3 ? "TRIPLE_KILL" : "DOUBLE_KILL",
        ticks: item.kills.map(kill => kill.tick)
      }));
    const headshots = kills.filter(kill => kill.headshot).length;
    job.status = "completed";
    job.result = {
      status: "parsed",
      source: originalName,
      match: {
        map: header?.map_name || null,
        server: header?.server_name || null,
        demoVersion: header?.demo_version_name || null,
        playerCount: Array.isArray(playersRaw) ? playersRaw.length : 0
      },
      players: Array.isArray(playersRaw) ? playersRaw : [],
      killCount: kills.length,
      headshotCount: headshots,
      headshotRate: kills.length ? Math.round(headshots / kills.length * 1000) / 10 : 0,
      multikills,
      kills,
      availableGameEvents: Array.isArray(gameEvents) ? gameEvents : [],
      voice: {
        status: "not_implemented",
        message: "The current JavaScript binding does not expose voice packet extraction. Voice cannot be reconstructed if it was not recorded."
      },
      playback: {
        status: "not_available",
        message: "This worker extracts structured match events; POV playback and MP4 rendering are separate modules not yet deployed."
      }
    };
  } catch (error) {
    console.error("Demo parse failed", error);
    job.status = "failed";
    job.error = error instanceof Error ? error.message : "Unknown parser error";
  } finally {
    fs.promises.unlink(filePath).catch(() => {});
    if (demoPath !== filePath) fs.promises.unlink(demoPath).catch(() => {});
  }
}

app.post("/analyze", (req, res, next) => {
  if (!secret || req.get("x-worker-secret") !== secret) return res.status(401).json({ error: "Unauthorized" });
  next();
}, async (req, res) => {
  const { signedUrl, filename } = req.body || {};
  if (typeof signedUrl !== "string" || typeof filename !== "string") {
    return res.status(400).json({ error: "signedUrl and filename are required" });
  }
  let parsed;
  try { parsed = new URL(signedUrl); } catch { return res.status(400).json({ error: "Invalid signed URL" }); }
  if (parsed.protocol !== "https:" || !parsed.hostname.endsWith(".private.blob.vercel-storage.com")) {
    return res.status(400).json({ error: "Only Vercel private Blob signed URLs are accepted" });
  }
  if (!/\.dem(\.gz|\.zst|\.bz2)?$/i.test(filename)) {
    return res.status(415).json({ error: "Unsupported demo extension" });
  }
  pruneJobs();
  const jobId = require("node:crypto").randomUUID();
  const filePath = path.join(os.tmpdir(), "csdemo-" + jobId + ".upload");
  const job = { id: jobId, status: "downloading", createdAt: new Date().toISOString() };
  jobs.set(jobId, job);
  res.status(202).json({ jobId, status: job.status });
  try {
    const response = await fetch(signedUrl);
    if (!response.ok || !response.body) throw new Error("Private Blob download failed: HTTP " + response.status);
    await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(filePath));
    parseDemo(filePath, filename, job);
  } catch (error) {
    fs.promises.unlink(filePath).catch(() => {});
    job.status = "failed";
    job.error = error instanceof Error ? error.message : "Download failed";
  }
});

app.get("/jobs/:id", (req, res) => {
  if (!secret || req.get("x-worker-secret") !== secret) return res.status(401).json({ error: "Unauthorized" });
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: "Job not found or expired" });
  res.json(job);
});

app.listen(port, "0.0.0.0", () => console.log("CSDEMO worker listening on " + port));
