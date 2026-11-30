const express = require("express");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pipeline } = require("node:stream/promises");
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const { parseEvent, parseHeader, parsePlayerInfo, listGameEvents } = require("@laihoe/demoparser2");

const app = express();
app.use(express.json({ limit: "32kb" }));
const port = Number(process.env.PORT || 10000);
const secret = process.env.WORKER_SECRET;
const jobs = new Map();
const uploadTickets = new Map();
const JOB_TTL_MS = 6 * 60 * 60 * 1000;
const TICKET_TTL_MS = 15 * 60 * 1000;
const MAX_IN_MEMORY_JOBS = 100;
const allowedDemo = (name) => /\.dem(\.gz|\.zst|\.bz2)?$/i.test(name);

function pruneJobs() {
  const now = Date.now();
  for (const [id, job] of jobs) if (now - Date.parse(job.createdAt) > JOB_TTL_MS) jobs.delete(id);
  for (const [token, ticket] of uploadTickets) if (ticket.expiresAt < now) uploadTickets.delete(token);
  while (jobs.size > MAX_IN_MEMORY_JOBS) jobs.delete(jobs.keys().next().value);
}
setInterval(pruneJobs, 60 * 1000).unref();

function requireWorkerSecret(req, res, next) {
  if (!secret || req.get("x-worker-secret") !== secret) return res.status(401).json({ error: "Unauthorized" });
  next();
}

app.get("/health", (_req, res) => res.json({
  ok: true, service: "csdemo-analysis-worker", parser: "demoparser2",
  uploadMode: "direct-stream", supported: [".dem", ".dem.gz", ".dem.zst", ".dem.bz2"],
  voiceExtraction: "not_implemented", videoRendering: "not_implemented"
}));

app.post("/upload-ticket", requireWorkerSecret, (_req, res) => {
  pruneJobs();
  const token = crypto.randomBytes(32).toString("hex");
  uploadTickets.set(token, { expiresAt: Date.now() + TICKET_TTL_MS, used: false });
  res.json({ ticket: token, expiresAt: new Date(Date.now() + TICKET_TTL_MS).toISOString() });
});

app.options("/upload/:ticket", (_req, res) => {
  res.set({ "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "PUT, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "600" });
  res.status(204).end();
});

app.put("/upload/:ticket", async (req, res) => {
  res.set("Access-Control-Allow-Origin", "*");
  const ticket = uploadTickets.get(req.params.ticket);
  if (!ticket || ticket.used || ticket.expiresAt < Date.now()) return res.status(401).json({ error: "Upload ticket is invalid, expired or already used." });
  const filename = String(req.query.filename || "");
  if (!allowedDemo(filename) || filename.length > 255 || filename.includes("/") || filename.includes("\\\\")) {
    return res.status(415).json({ error: "Supported formats: .dem, .dem.gz, .dem.zst and .dem.bz2." });
  }
  if (!req.is("application/octet-stream")) return res.status(415).json({ error: "Upload must use application/octet-stream." });
  ticket.used = true;
  const uploadId = crypto.randomUUID();
  const filePath = path.join(os.tmpdir(), "csdemo-" + uploadId + ".upload");
  try {
    await pipeline(req, fs.createWriteStream(filePath, { flags: "wx" }));
    const stat = await fs.promises.stat(filePath);
    if (!stat.size) throw new Error("Uploaded file is empty.");
    ticket.uploadId = uploadId;
    ticket.filePath = filePath;
    ticket.filename = filename;
    res.json({ uploadId, bytes: stat.size });
  } catch (error) {
    uploadTickets.delete(req.params.ticket);
    fs.promises.unlink(filePath).catch(() => {});
    if (!res.headersSent) res.status(400).json({ error: error instanceof Error ? error.message : "Upload failed." });
  }
});

async function decompress(input, originalName) {
  const lower = originalName.toLowerCase();
  if (lower.endsWith(".dem")) return input;
  const output = path.join(os.tmpdir(), path.basename(input) + ".dem");
  let command, args;
  if (lower.endsWith(".dem.gz")) { command = "gzip"; args = ["-dc", input]; }
  else if (lower.endsWith(".dem.zst")) { command = "zstd"; args = ["-q", "-d", "-c", input]; }
  else if (lower.endsWith(".dem.bz2")) { command = "bzip2"; args = ["-dc", input]; }
  else throw new Error("Unsupported demo extension.");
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
    const events = parseEvent(demoPath, "player_death",
      ["attacker_name", "user_name", "weapon", "headshot", "attacker_steamid", "user_steamid"],
      ["total_rounds_played"]);
    const rows = Array.isArray(events) ? events : [];
    const kills = rows.map((event, index) => ({
      id: index + 1, tick: Number(event.tick ?? 0), round: Number(event.total_rounds_played ?? 0) + 1,
      attacker: event.attacker_name || "Unknown", attackerSteamId: event.attacker_steamid || null,
      victim: event.user_name || "Unknown", victimSteamId: event.user_steamid || null,
      weapon: event.weapon || "unknown", headshot: Boolean(event.headshot)
    }));
    const grouped = new Map();
    for (const kill of kills) {
      if (!kill.attackerSteamId || kill.attacker === "Unknown") continue;
      const key = kill.round + ":" + kill.attackerSteamId;
      const item = grouped.get(key) || { round: kill.round, attacker: kill.attacker, attackerSteamId: kill.attackerSteamId, kills: [] };
      item.kills.push(kill); grouped.set(key, item);
    }
    const multikills = [...grouped.values()].filter(item => item.kills.length >= 2).map(item => ({
      round: item.round, player: item.attacker, playerSteamId: item.attackerSteamId, count: item.kills.length,
      type: item.kills.length >= 5 ? "ACE" : item.kills.length === 4 ? "QUAD_KILL" : item.kills.length === 3 ? "TRIPLE_KILL" : "DOUBLE_KILL",
      ticks: item.kills.map(kill => kill.tick)
    }));
    const headshots = kills.filter(kill => kill.headshot).length;
    job.status = "completed";
    job.result = {
      status: "parsed", source: originalName,
      match: { map: header?.map_name || null, server: header?.server_name || null,
        demoVersion: header?.demo_version_name || null, playerCount: Array.isArray(playersRaw) ? playersRaw.length : 0 },
      players: Array.isArray(playersRaw) ? playersRaw : [], killCount: kills.length, headshotCount: headshots,
      headshotRate: kills.length ? Math.round(headshots / kills.length * 1000) / 10 : 0,
      multikills, kills, availableGameEvents: Array.isArray(gameEvents) ? gameEvents : [],
      voice: { status: "not_implemented", message: "Voice packet extraction is not implemented." },
      playback: { status: "not_available", message: "POV playback and MP4 rendering are not yet deployed." }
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

app.post("/analyze", requireWorkerSecret, (req, res) => {
  const { uploadId, filename } = req.body || {};
  if (typeof uploadId !== "string" || typeof filename !== "string" || !allowedDemo(filename)) {
    return res.status(400).json({ error: "Valid uploadId and supported filename are required." });
  }
  const ticketEntry = [...uploadTickets.entries()].find(([, value]) => value.uploadId === uploadId);
  if (!ticketEntry) return res.status(404).json({ error: "Uploaded file not found or expired." });
  const [ticketToken, ticket] = ticketEntry;
  if (!ticket.filePath || ticket.filename !== filename) return res.status(400).json({ error: "Upload metadata does not match." });
  uploadTickets.delete(ticketToken);
  pruneJobs();
  const jobId = crypto.randomUUID();
  const job = { id: jobId, status: "queued", createdAt: new Date().toISOString() };
  jobs.set(jobId, job);
  res.status(202).json({ jobId, status: job.status });
  parseDemo(ticket.filePath, filename, job);
});

app.get("/jobs/:id", requireWorkerSecret, (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: "Job not found or expired" });
  res.json(job);
});

app.listen(port, "0.0.0.0", () => console.log("CSDEMO worker listening on " + port));
