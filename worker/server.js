const express = require("express");
const multer = require("multer");
const fs = require("node:fs");
const os = require("node:os");
const { parseEvent } = require("@laihoe/demoparser2");

const app = express();
const upload = multer({ dest: os.tmpdir(), limits: { fileSize: 8 * 1024 * 1024 * 1024 } });
const port = Number(process.env.PORT || 10000);
const secret = process.env.WORKER_SECRET;

app.get("/health", (_req, res) => res.json({
  ok: true,
  service: "csdemo-analysis-worker",
  parser: "demoparser2",
  voiceExtraction: "not_configured",
  videoRendering: "not_configured"
}));

app.post("/analyze", (req, res, next) => {
  if (!secret || req.get("x-worker-secret") !== secret) return res.status(401).json({ error: "Unauthorized" });
  next();
}, upload.single("demo"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Missing multipart field: demo" });
  const tempPath = req.file.path;
  try {
    const originalName = req.file.originalname || "uploaded.dem";
    if (!originalName.toLowerCase().endsWith(".dem")) {
      return res.status(415).json({
        status: "unsupported_format",
        message: "This parser release accepts uncompressed .dem files only. Compressed files are not treated as parsed."
      });
    }
    const events = parseEvent(tempPath, "player_death",
      ["attacker_name", "user_name", "weapon", "headshot"],
      ["total_rounds_played"]);
    const kills = Array.isArray(events) ? events.map((event, index) => ({
      id: index + 1,
      tick: Number(event.tick ?? 0),
      round: Number(event.total_rounds_played ?? 0) + 1,
      attacker: event.attacker_name || "Unknown",
      victim: event.user_name || "Unknown",
      weapon: event.weapon || "unknown",
      headshot: Boolean(event.headshot)
    })) : [];
    return res.json({
      status: "parsed",
      source: originalName,
      killCount: kills.length,
      kills,
      voice: { status: "not_checked", message: "Voice extraction is not implemented in this worker release." },
      clips: { status: "not_rendered" }
    });
  } catch (error) {
    console.error("Demo parse failed", error);
    return res.status(422).json({
      status: "parse_failed",
      error: error instanceof Error ? error.message : "Unknown parser error"
    });
  } finally {
    fs.promises.unlink(tempPath).catch(() => {});
  }
});

app.listen(port, "0.0.0.0", () => console.log("CSDEMO worker listening on " + port));
