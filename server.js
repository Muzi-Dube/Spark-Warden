import express from "express";
import { GoogleGenAI } from "@google/genai";
import { checkJob, buildChecklist } from "./rules.js";

const app = express();
app.use(express.json({ limit: "6mb" }));
app.use(express.static("public"));

// API key comes from an environment variable. Never put it in code or the frontend.
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash";

const SYSTEM_PROMPT = `You extract facts from messy electrician/HVAC job descriptions (text or photos of nameplates, panels, wiring).
Return ONLY a JSON object. Never invent values: use null when something is not stated or not visible.
Do NOT give safety advice. Only extract facts.

Schema:
{
  "task": string|null,
  "equipment": {
    "type": string|null,
    "nameplate_voltage_v": number|null,
    "phase": 1|3|null,
    "rated_current_a": number|null,
    "has_capacitors": boolean
  },
  "supply": {
    "voltage_v": number|null,
    "phase": 1|3|null,
    "breaker_a": number|null,
    "wire_gauge_awg": number|null,
    "wire_material": "copper"|"aluminum"|null
  },
  "steps_mentioned": {
    "lockout_tagout": boolean,
    "test_dead": boolean,
    "capacitor_discharge": boolean
  },
  "confidence": number,   // 0 to 1: how sure you are about the extraction
  "unknowns": string[]    // facts that were unclear or missing
}
Set a step to true ONLY if the user explicitly says they did or will do it.
Set has_capacitors true for motors with run/start capacitors, compressors, VFDs, etc.`;

app.post("/analyze", async (req, res) => {
  try {
    const { text, imageBase64, mimeType } = req.body ?? {};
    if (!text && !imageBase64) return res.status(400).json({ error: "Provide text or an image." });
    if (text && text.length > 4000) return res.status(400).json({ error: "Text too long." });

    const parts = [];
    if (imageBase64) parts.push({ inlineData: { data: imageBase64, mimeType: mimeType || "image/jpeg" } });
    parts.push({ text: text || "Extract the job details from this image." });

    const r = await ai.models.generateContent({
      model: MODEL,
      contents: [{ role: "user", parts }],
      config: { systemInstruction: SYSTEM_PROMPT, responseMimeType: "application/json" },
    });

    let data;
    try { data = JSON.parse(r.text); }
    catch { return res.status(502).json({ error: "AI returned unreadable output. Try again." }); }

    // Verification step: code rules decide the flags, not Gemini.
    const verdict = checkJob(data);
    res.json({
      extracted: data,
      status: verdict.status,
      findings: verdict.findings,
      checklist: buildChecklist(data),
      disclaimer: "Advisory only. Verify with local code, the equipment manual and a qualified supervisor.",
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Something went wrong." });
  }
});

const port = process.env.PORT || 8080; // Cloud Run provides PORT
app.listen(port, () => console.log(`SparkCheck on ${port}`));
