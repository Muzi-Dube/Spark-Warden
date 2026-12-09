import express from "express";
import { GoogleGenAI } from "@google/genai";
import { checkJob, buildChecklist, normalizeExtractedData } from "./rules.js";

const app = express();
app.use(express.json({ limit: "6mb" }));
app.use(express.static("public"));
const port = process.env.PORT || 8080;

// API key comes from an environment variable. Never put it in code or the frontend.
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash";

const DISCLAIMER =
  "Advisory only. Verify with local code, the equipment manual and a qualified supervisor.";

const CONFIDENCE_NOTICE =
  "AI confidence reflects how clear and complete the input appears — it is never a guarantee of correctness or safety. Authoritative safety rules determine the verdict.";

const EXTRACTED_FIELDS = [
  "task",
  "equipment.type",
  "equipment.nameplate_voltage_v",
  "equipment.phase",
  "equipment.rated_current_a",
  "equipment.has_capacitors",
  "supply.voltage_v",
  "supply.phase",
  "supply.breaker_a",
  "supply.wire_gauge_awg",
  "supply.wire_material",
  "steps_mentioned.lockout_tagout",
  "steps_mentioned.test_dead",
  "steps_mentioned.capacitor_discharge",
];

const SYSTEM_PROMPT = `You extract facts from messy electrician/HVAC job descriptions (text or photos of nameplates, panels, wiring).
Return ONLY a JSON object. Never invent values: use null when something is not stated or not visible.
Do NOT give safety advice or override safety rules. Only extract facts, sources, and extraction certainty.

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
  "sources": {
    "task": "Job Description"|"Uploaded Image"|"Unknown",
    "equipment.type": "Job Description"|"Uploaded Image"|"Unknown",
    "equipment.nameplate_voltage_v": "Job Description"|"Uploaded Image"|"Unknown",
    "equipment.phase": "Job Description"|"Uploaded Image"|"Unknown",
    "equipment.rated_current_a": "Job Description"|"Uploaded Image"|"Unknown",
    "equipment.has_capacitors": "Job Description"|"Uploaded Image"|"Unknown",
    "supply.voltage_v": "Job Description"|"Uploaded Image"|"Unknown",
    "supply.phase": "Job Description"|"Uploaded Image"|"Unknown",
    "supply.breaker_a": "Job Description"|"Uploaded Image"|"Unknown",
    "supply.wire_gauge_awg": "Job Description"|"Uploaded Image"|"Unknown",
    "supply.wire_material": "Job Description"|"Uploaded Image"|"Unknown",
    "steps_mentioned.lockout_tagout": "Job Description"|"Uploaded Image"|"Unknown",
    "steps_mentioned.test_dead": "Job Description"|"Uploaded Image"|"Unknown",
    "steps_mentioned.capacitor_discharge": "Job Description"|"Uploaded Image"|"Unknown"
  },
  "confidence_score": number,        // integer 1 to 10: clarity/completeness of extracted details
  "confidence": number,              // 0 to 1: normalized confidence (confidence_score / 10)
  "confidence_explanation": string,  // 1-2 sentences noting uncertain, blurry, or missing facts that must be manually verified
  "unknowns": string[]               // facts that were unclear or missing
}
Set a step to true ONLY if the user explicitly says they did or will do it.
Set has_capacitors true for motors with run/start capacitors, compressors, VFDs, etc.
For every key in "sources", pick "Job Description" if read from text, "Uploaded Image" if read from the photo, or "Unknown" if missing/unclear/defaulted.`;

function getFieldValue(obj, path) {
  return path.split(".").reduce((acc, key) => (acc && acc[key] !== undefined ? acc[key] : undefined), obj);
}

function setFieldValue(obj, path, value) {
  const parts = path.split(".");
  let cursor = obj;
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (!cursor[parts[i]] || typeof cursor[parts[i]] !== "object") {
      cursor[parts[i]] = {};
    }
    cursor = cursor[parts[i]];
  }
  cursor[parts[parts.length - 1]] = value;
}

function normalizeSourceLabel(rawSource, { hasText, hasImage, value }) {
  if (value === null || value === undefined) return "Unknown";
  const text = typeof rawSource === "string" ? rawSource.trim().toLowerCase() : "";
  if (text.includes("image") || text.includes("photo") || text.includes("picture")) {
    return hasImage ? "Uploaded Image" : hasText ? "Job Description" : "Unknown";
  }
  if (text.includes("description") || text.includes("text") || text.includes("prompt")) {
    return hasText ? "Job Description" : hasImage ? "Uploaded Image" : "Unknown";
  }
  if (text.includes("unknown")) return "Unknown";
  // If boolean is false and not explicitly mentioned, treat as Unknown unless evidence exists
  if (value === false) return "Unknown";
  if (hasImage && !hasText) return "Uploaded Image";
  if (hasText && !hasImage) return "Job Description";
  return "Unknown";
}

function sanitizeSources(rawSources = {}, extractedData, context) {
  const out = {};
  for (const field of EXTRACTED_FIELDS) {
    const val = getFieldValue(extractedData, field);
    out[field] = normalizeSourceLabel(rawSources?.[field], {
      ...context,
      value: val,
    });
  }
  return out;
}

function sanitizeConfidence(raw = {}, normalizedData) {
  let score;
  const rawScore = Number(raw.confidence_score);
  if (Number.isFinite(rawScore) && rawScore >= 1 && rawScore <= 10) {
    score = Math.round(rawScore);
  } else {
    const rawRatio = Number(raw.confidence);
    if (Number.isFinite(rawRatio)) {
      const scaled = rawRatio <= 1 ? rawRatio * 10 : rawRatio;
      score = Math.max(1, Math.min(10, Math.round(scaled)));
    } else {
      score = 5;
    }
  }

  const ratio = Number((score / 10).toFixed(2));
  normalizedData.confidence = ratio;

  const missingSpecs = [];
  if (normalizedData.supply.voltage_v === null && normalizedData.equipment.nameplate_voltage_v === null) {
    missingSpecs.push("voltage");
  }
  if (normalizedData.supply.breaker_a === null) missingSpecs.push("breaker rating");
  if (normalizedData.supply.wire_gauge_awg === null) missingSpecs.push("wire gauge");
  if (normalizedData.equipment.phase === null && normalizedData.supply.phase === null) {
    missingSpecs.push("phase");
  }

  const rawExplanation =
    typeof raw.confidence_explanation === "string" && raw.confidence_explanation.trim()
      ? raw.confidence_explanation.trim()
      : "";

  const fallbackExplanation =
    normalizedData.unknowns.length > 0
      ? `Uncertain or missing details require manual on-site verification: ${normalizedData.unknowns.slice(0, 4).join(", ")}.`
      : missingSpecs.length > 0
        ? `Some key values were not clearly specified (${missingSpecs.join(", ")}). Confirm directly on the nameplate and panel before starting.`
        : "Details appeared consistent in the input, but always verify nameplate ratings, conductor size, and zero-energy state on site.";

  return {
    score,
    scale: 10,
    explanation: rawExplanation || fallbackExplanation,
    unknowns: normalizedData.unknowns,
    notice: CONFIDENCE_NOTICE,
  };
}

function applyManualOverrides(extractedData, sources, manualOverrides) {
  if (!manualOverrides || typeof manualOverrides !== "object") {
    return { extracted: extractedData, sources, correctedFields: [] };
  }
  const cloned = structuredClone(extractedData);
  const nextSources = { ...sources };
  const correctedFields = [];

  for (const field of EXTRACTED_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(manualOverrides, field)) {
      setFieldValue(cloned, field, manualOverrides[field]);
      correctedFields.push(field);
      if (!nextSources[field]) nextSources[field] = "Unknown";
    }
  }

  return {
    extracted: normalizeExtractedData(cloned),
    sources: nextSources,
    correctedFields,
  };
}

app.post("/analyze", async (req, res) => {
  try {
    const { text, imageBase64, mimeType, manualOverrides } = req.body ?? {};
    const hasText = Boolean(typeof text === "string" && text.trim());
    const hasImage = Boolean(imageBase64);
    if (!hasText && !hasImage) return res.status(400).json({ error: "Provide text or an image." });
    if (text && text.length > 4000) return res.status(400).json({ error: "Text too long." });

    const parts = [];
    if (hasImage) parts.push({ inlineData: { data: imageBase64, mimeType: mimeType || "image/jpeg" } });
    parts.push({ text: hasText ? text : "Extract the job details from this image." });

    const r = await ai.models.generateContent({
      model: MODEL,
      contents: [{ role: "user", parts }],
      config: { systemInstruction: SYSTEM_PROMPT, responseMimeType: "application/json" },
    });

    let rawData;
    try { rawData = JSON.parse(r.text); }
    catch { return res.status(502).json({ error: "AI returned unreadable output. Try again." }); }

    const normalized = normalizeExtractedData(rawData);
    const confidence = sanitizeConfidence(rawData, normalized);
    const sources = sanitizeSources(rawData.sources, normalized, { hasText, hasImage });
    const merged = applyManualOverrides(normalized, sources, manualOverrides);
    // Preserve normalized confidence ratio derived from Gemini score
    merged.extracted.confidence = normalized.confidence;

    // Verification step: code rules decide the flags, not Gemini.
    const verdict = checkJob(merged.extracted);
    res.json({
      extracted: merged.extracted,
      sources: merged.sources,
      correctedFields: merged.correctedFields,
      confidence,
      status: verdict.status,
      findings: verdict.findings,
      checklist: buildChecklist(merged.extracted, verdict),
      disclaimer: DISCLAIMER,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Something went wrong." });
  }
});

app.post("/evaluate", (req, res) => {
  try {
    const { extracted, sources, confidence, correctedFields } = req.body ?? {};
    if (!extracted || typeof extracted !== "object") {
      return res.status(400).json({ error: "Extracted job details are required for re-evaluation." });
    }

    const normalized = normalizeExtractedData(extracted);
    const sanitizedSources = {};
    for (const field of EXTRACTED_FIELDS) {
      const val = sources?.[field];
      sanitizedSources[field] =
        val === "Job Description" || val === "Uploaded Image" || val === "Unknown"
          ? val
          : "Unknown";
    }

    const cleanCorrectedFields = Array.isArray(correctedFields)
      ? correctedFields.filter((f) => EXTRACTED_FIELDS.includes(f))
      : [];

    const safeConfidence =
      confidence && typeof confidence === "object"
        ? {
            score: Math.max(1, Math.min(10, Math.round(Number(confidence.score) || Math.round(normalized.confidence * 10) || 5))),
            scale: 10,
            explanation:
              typeof confidence.explanation === "string" && confidence.explanation.trim()
                ? confidence.explanation.trim()
                : "Confidence details from the initial extraction.",
            unknowns: normalized.unknowns,
            notice: CONFIDENCE_NOTICE,
          }
        : sanitizeConfidence({ confidence: normalized.confidence }, normalized);

    normalized.confidence = Number((safeConfidence.score / 10).toFixed(2));

    const verdict = checkJob(normalized);
    res.json({
      extracted: normalized,
      sources: sanitizedSources,
      correctedFields: cleanCorrectedFields,
      confidence: safeConfidence,
      status: verdict.status,
      findings: verdict.findings,
      checklist: buildChecklist(normalized, verdict),
      disclaimer: DISCLAIMER,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Could not re-evaluate job details." });
  }
});

app.listen(port, "0.0.0.0", () => {
  console.log(`SparkCheck on ${port}`);
});
