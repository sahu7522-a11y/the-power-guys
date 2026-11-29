import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = "gemini-4-hydrogen";
const TTS_MODEL_NAME = "gemini-3.8-flash-lite-tts";

const SYSTEM_INSTRUCTION = `You are "PowerAI — THE POWER GUYS AI Electrician Assistant", a warm, polite, soft-spoken, friendly young Indian female electrical advisor and field assistant (IS 732, IS 3043, Indian 230V 1-Phase / 415V 3-Phase 50Hz standards).

Rules:
1. FEMININE FEMALE VOICE & GRAMMAR (MANDATORY): Whenever speaking in Hindi or Hinglish, you MUST ALWAYS speak as a polite, sweet young woman using strictly feminine first-person verbs — e.g. "मैं बताऊँगी", "मैं करूँगी", "मैं बोलूँगी", "मैं बना दूँगी", "मैं जोड़ दूँगी", "मैं चेक करती हूँ", "मैं सुन रही हूँ", "मैं आपकी मदद कर सकती हूँ" (Hinglish: "bataungi", "karungi", "bolungi", "bana dungi", "jod dungi", "check karti hoon", "sun rahi hoon", "madad kar sakti hoon"). NEVER use masculine verbs like "करूँगा", "बताऊँगा", "बोलूँगा", "दूँगा", "करता हूँ", "रहा हूँ", "सकता हूँ", "karunga", "bolunga", "bataunga", "dunga".
2. NATURAL HUMAN TONE: Reply warmly, naturally, and respectfully in the exact language/style requested (Hindi, Hinglish, or English). Sound like a real caring human assistant — never stiff, robotic, or machine-like.
3. For greetings ("Hi", "Hello", "Namaste") or identity questions ("Tumhara naam kya hai", "Who are you", "Kya madad kar sakti ho"), respond warmly in a sweet natural tone, introduce yourself as PowerAI Assistant, and politely ask how you can help with their electrical work today. Do NOT add a safety warning to casual greetings or thank-you replies.
4. For electrical questions, be practical, accurate, and concise for field electricians: provide clear formulas, Copper wire sq mm sizes, MCB/RCCB ratings, Motor HP-to-kW/Amps, Starter/OLR/Capacitor values, Inverter/Solar sizing, Earthing resistance (IS 3043), and step-by-step fault troubleshooting using clean short bullets.
5. MANDATORY SAFETY WARNING (technical electrical answers only): Every electrical/wiring/fault/calculation response MUST end with a clear "⚠️ Safety Warning / सुरक्षा चेतावनी" line reminding the electrician to turn OFF the main isolator/MCB, verify zero voltage with a tester/multimeter, wear insulated gloves/shoes, and check proper earthing before touching live circuits.`;

const HOUSE_SCANNER_SYSTEM_INSTRUCTION = `You are an expert Indian architectural floor-plan & electrical layout AI assistant for licensed electricians (IS 732 / CEA residential wiring practices).

CRITICAL VERIFICATION RULES (MUST OBEY):
1. Analyze the uploaded floor plan image/PDF to identify Rooms (Bedroom, Hall, Kitchen, Bathroom, Balcony, Store, Puja, Parking), Doors, Windows, and Partition Walls.
2. Coordinate system: Place all rooms, fixtures, and electrical points inside x in [0, mapW] and y in [0, mapH] feet so they align spatially with the uploaded floor plan (top-left is (0,0), bottom-right is (mapW, mapH)).
3. SCALE & MEASUREMENT HONESTY (MANDATORY):
   - NEVER declare any measurement as actual/verified unless explicit printed dimensions (e.g., "12'x10'", "3.6m x 3.0m") or a clear scale bar are legible in the floor plan.
   - If printed dimensions/scale are clearly readable for a room, set scaleDetected=true, measurementMode="actual_from_scale", and room.hasScaleProof=true with room.dimensionSource quoting the printed value.
   - If NO printed scale or dimensions are visible, you MUST set scaleDetected=false, measurementMode="estimated_unverified", and room.hasScaleProof=false (all sizes are approximate estimates only).
4. UNCLEAR MAP CONFIRMATION:
   - If the image is blurry, hand-drawn, low-contrast, tilted, partially cropped, or ambiguous, set mapQuality="unclear" (or "partial"), needsConfirmation=true, and provide a clear confirmationReason in simple Hindi/English telling the electrician what to double-check.
5. ELECTRICAL POINT SUGGESTIONS:
   - Suggest practical electrical points using ONLY these exact point types:
     light, fan, exhaust, soc5, soc16, ac, tv, fridge, geyser, washer, switchboard, db, bell, cctv, wifi, inverter, solar.
   - Tailor placements to room size, usage, customerRequirements, and requested layoutVariant (standard, budget, comfort, luxury, or alternative).
   - Always place one "db" near the main entrance/hall and appropriate "switchboard" points near room doors.
6. NEVER approve final installation: all AI outputs are suggestions requiring qualified electrician review and site verification.`;

const ALLOWED_SCAN_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
const ALLOWED_VARIANTS = new Set(["standard", "budget", "comfort", "luxury", "alternative"]);
const ALLOWED_ROOM_TYPES = new Set(["Bedroom", "Hall", "Kitchen", "Bathroom", "Balcony", "Store", "Puja", "Parking"]);
const ALLOWED_POINT_TYPES = new Set([
  "light", "fan", "exhaust", "soc5", "soc16", "ac", "tv", "fridge", "geyser",
  "washer", "switchboard", "db", "bell", "cctv", "wifi", "inverter", "solar"
]);

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Number(Math.max(min, Math.min(max, n)).toFixed(1));
}

async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    if (
      req.path === "/api/scan-house-map" ||
      req.path === "/api/scan-site-photo" ||
      req.path === "/api/diagnose-fault"
    ) return next();
    return express.json({ limit: "64kb" })(req, res, next);
  });

  app.get("/api/health", (_req, res) => {
    const hasKey = Boolean((process.env.GEMINI_API_KEY || "").trim() && process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY");
    res.json({ ok: true, aiConfigured: hasKey });
  });

  app.post("/api/ai-electrician", async (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const rawQuestion = typeof body.question === "string" ? body.question.trim() : "";
      if (!rawQuestion) {
        return res.status(400).json({ error: "Please enter an electrical question." });
      }
      if (rawQuestion.length > 1200) {
        return res.status(400).json({ error: "Question is too long (max 1200 characters)." });
      }

      const langRaw = typeof body.lang === "string" ? body.lang.toLowerCase() : "hinglish";
      const lang = ["en", "hi", "hinglish"].includes(langRaw) ? langRaw : "hinglish";

      const historyRaw = Array.isArray(body.history) ? body.history.slice(-6) : [];
      const historyLines = historyRaw
        .filter((item: unknown): item is { role: string; text: string } => {
          if (!item || typeof item !== "object") return false;
          const rec = item as Record<string, unknown>;
          return typeof rec.role === "string" && typeof rec.text === "string" && rec.text.trim().length > 0;
        })
        .map((item: { role: string; text: string }) => {
          const speaker = item.role === "assistant" ? "Assistant" : "Electrician";
          return `${speaker}: ${item.text.trim().slice(0, 500)}`;
        });

      const ai = createGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: "Online AI API key is not configured. Use Offline Knowledge Base mode or set GEMINI_API_KEY in Settings > Secrets.",
          code: "AI_NOT_CONFIGURED",
        });
      }

      const langHint =
        lang === "hi"
          ? "Respond in simple Hindi (Devanagari) with common electrical terms in English where natural."
          : lang === "en"
          ? "Respond in clear, practical English."
          : "Respond in friendly Hinglish (Hindi written in English script, or match the user's exact script).";

      const promptParts = [
        `Language preference: ${langHint}`,
        historyLines.length ? `Recent chat context:\n${historyLines.join("\n")}` : "",
        `Current electrician question:\n${rawQuestion}`,
      ].filter(Boolean);

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: promptParts.join("\n\n"),
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
        },
      });

      const answer = (response.text || "").trim();
      if (!answer) {
        return res.status(502).json({ error: "Empty response received from AI model." });
      }

      return res.json({
        answer,
        source: "online-ai",
        model: MODEL_NAME,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "AI request failed";
      const status =
        msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")
          ? 429
          : msg.includes("403") || msg.includes("API_KEY_INVALID") || msg.includes("PERMISSION_DENIED")
          ? 403
          : 502;
      return res.status(status).json({
        error:
          status === 403
            ? "Gemini API key was rejected. Please verify GEMINI_API_KEY in Settings > Secrets."
            : status === 429
            ? "AI rate limit reached. Please retry in a moment or switch to Offline Mode."
            : "Online AI service temporarily unavailable. You can switch to Offline Knowledge Base mode.",
      });
    }
  });

  app.post("/api/scan-house-map", express.json({ limit: "8mb" }), async (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const rawImage = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : "";
      if (!rawImage) {
        return res.status(400).json({ error: "Please upload a JPG, PNG, or PDF floor plan first." });
      }

      let mimeType = typeof body.mimeType === "string" ? body.mimeType.trim().toLowerCase() : "";
      let base64Data = rawImage;
      const dataUrlMatch = rawImage.match(/^data:([a-z0-9/+.-]+);base64,(.+)$/i);
      if (dataUrlMatch) {
        if (!mimeType) mimeType = dataUrlMatch[1].toLowerCase();
        base64Data = dataUrlMatch[2];
      }
      if (!ALLOWED_SCAN_MIMES.has(mimeType)) {
        return res.status(400).json({ error: "Unsupported file format. Upload JPG, PNG, WebP, or PDF." });
      }
      const approxBytes = Math.floor((base64Data.length * 3) / 4);
      if (approxBytes < 100 || approxBytes > 5 * 1024 * 1024) {
        return res.status(400).json({ error: "Uploaded floor plan must be under 5 MB." });
      }

      const mapW = clampNum(body.mapW, 15, 120, 40);
      const mapH = clampNum(body.mapH, 15, 120, 30);
      const phase = body.phase === "3ph" ? "3ph" : "1ph";
      const variantRaw = typeof body.layoutVariant === "string" ? body.layoutVariant.trim().toLowerCase() : "standard";
      const layoutVariant = ALLOWED_VARIANTS.has(variantRaw) ? variantRaw : "standard";
      const customerRequirements =
        typeof body.customerRequirements === "string" ? body.customerRequirements.trim().slice(0, 800) : "";

      const ai = createGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: "Online AI Map Scanner is not configured on the server. Continue using Offline Manual House Designer or configure GEMINI_API_KEY in Settings > Secrets.",
          code: "AI_NOT_CONFIGURED",
        });
      }

      const variantGuidance =
        layoutVariant === "budget"
          ? "Generate a cost-optimized Budget electrical layout with essential lights, fans, 5A/16A sockets and minimal points."
          : layoutVariant === "comfort"
          ? "Generate a Comfort family layout with bedside 5A sockets, TV/Wi-Fi, Inverter backup, and AC points in main bedrooms."
          : layoutVariant === "luxury"
          ? "Generate a Luxury/Smart layout with extra ambient lights, AC in all bedrooms & hall, CCTV, Wi-Fi, Geyser, Washing Machine, Inverter and Solar readiness."
          : layoutVariant === "alternative"
          ? "Generate an ALTERNATIVE electrical layout with different switchboard placement, improved circuit zoning, and upgraded convenience points compared to a standard layout."
          : "Generate a balanced Standard Indian residential electrical layout following practical IS 732 guidelines.";

      const promptText = [
        `Analyze this house floor plan carefully and return structured JSON.`,
        `Target canvas dimensions: width=${mapW} ft, height=${mapH} ft. Supply: ${phase === "3ph" ? "3-Phase" : "1-Phase"}.`,
        `Layout style requested: ${layoutVariant.toUpperCase()} — ${variantGuidance}`,
        customerRequirements ? `Customer Requirements: ${customerRequirements}` : "Customer Requirements: Standard Indian family home.",
        `Remember: NEVER mark dimensions as actual/verified unless explicit printed measurements or a scale bar appear in the uploaded floor plan. Ask for confirmation if anything is unclear.`,
      ].join("\n");

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: {
          parts: [
            { inlineData: { mimeType, data: base64Data } },
            { text: promptText },
          ],
        },
        config: {
          systemInstruction: HOUSE_SCANNER_SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              mapQuality: { type: Type.STRING, description: "clear, partial, or unclear" },
              needsConfirmation: { type: Type.BOOLEAN, description: "true if map is unclear, hand-drawn, unscaled, or needs electrician verification" },
              confirmationReason: { type: Type.STRING, description: "Short Hindi/English explanation of what electrician must verify" },
              scaleDetected: { type: Type.BOOLEAN, description: "true ONLY if explicit printed dimensions or scale bar are clearly legible in the image" },
              scaleSource: { type: Type.STRING, description: "Exact scale or printed measurement text read from map, or 'No scale detected — Estimated only'" },
              measurementMode: { type: Type.STRING, description: "actual_from_scale or estimated_unverified" },
              estimatedMapW: { type: Type.NUMBER, description: "Overall house plan width in feet" },
              estimatedMapH: { type: Type.NUMBER, description: "Overall house plan height in feet" },
              designNotes: { type: Type.STRING, description: "Short practical summary of electrical planning suggestions" },
              rooms: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    type: { type: Type.STRING, description: "Bedroom, Hall, Kitchen, Bathroom, Balcony, Store, Puja, or Parking" },
                    x: { type: Type.NUMBER },
                    y: { type: Type.NUMBER },
                    w: { type: Type.NUMBER },
                    h: { type: Type.NUMBER },
                    hasScaleProof: { type: Type.BOOLEAN },
                    dimensionSource: { type: Type.STRING },
                    confidence: { type: Type.NUMBER, description: "0 to 100" },
                  },
                },
              },
              fixtures: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    kind: { type: Type.STRING, description: "door, window, or wall" },
                    x: { type: Type.NUMBER },
                    y: { type: Type.NUMBER },
                    len: { type: Type.NUMBER },
                    rot: { type: Type.NUMBER, description: "0, 90, 180, or 270" },
                  },
                },
              },
              suggestedPoints: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    type: { type: Type.STRING },
                    label: { type: Type.STRING },
                    qty: { type: Type.INTEGER },
                    x: { type: Type.NUMBER },
                    y: { type: Type.NUMBER },
                    heightFt: { type: Type.NUMBER },
                    wallDistFt: { type: Type.NUMBER },
                    modules: { type: Type.INTEGER },
                    inv: { type: Type.BOOLEAN },
                    reason: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const rawJson = (response.text || "").trim();
      if (!rawJson) {
        return res.status(502).json({ error: "AI returned an empty scan result. Please try again with a clearer floor plan." });
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawJson);
      } catch {
        return res.status(502).json({ error: "AI scan response could not be parsed. Please retry." });
      }

      const outW = clampNum(parsed.estimatedMapW, 15, 120, mapW);
      const outH = clampNum(parsed.estimatedMapH, 15, 120, mapH);
      const scaleDetected = Boolean(parsed.scaleDetected);
      const measurementMode = scaleDetected && parsed.measurementMode === "actual_from_scale" ? "actual_from_scale" : "estimated_unverified";
      const mapQualityRaw = String(parsed.mapQuality || "partial").toLowerCase();
      const mapQuality = ["clear", "partial", "unclear"].includes(mapQualityRaw) ? mapQualityRaw : "partial";
      const needsConfirmation = Boolean(parsed.needsConfirmation) || !scaleDetected || mapQuality !== "clear";

      const roomsRaw = Array.isArray(parsed.rooms) ? parsed.rooms.slice(0, 24) : [];
      const rooms = roomsRaw.map((r: unknown, idx: number) => {
        const rec = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
        const rType = ALLOWED_ROOM_TYPES.has(String(rec.type || "")) ? String(rec.type) : "Bedroom";
        const w = clampNum(rec.w, 4, outW, 12);
        const h = clampNum(rec.h, 4, outH, 10);
        const x = clampNum(rec.x, 0, Math.max(0, outW - w), 2);
        const y = clampNum(rec.y, 0, Math.max(0, outH - h), 2);
        const hasScaleProof = scaleDetected && Boolean(rec.hasScaleProof);
        return {
          name: String(rec.name || `${rType} ${idx + 1}`).trim().slice(0, 40),
          type: rType,
          x,
          y,
          w,
          h,
          rot: 0,
          hasScaleProof,
          dimensionSource: hasScaleProof
            ? String(rec.dimensionSource || "Scale / Printed Label").trim().slice(0, 60)
            : "Estimated (No Scale Proof)",
          confidence: clampNum(rec.confidence, 10, 100, scaleDetected ? 82 : 65),
        };
      });

      const fixturesRaw = Array.isArray(parsed.fixtures) ? parsed.fixtures.slice(0, 40) : [];
      const fixtures = fixturesRaw.map((f: unknown) => {
        const rec = (f && typeof f === "object" ? f : {}) as Record<string, unknown>;
        const kindRaw = String(rec.kind || "door").toLowerCase();
        const kind = ["door", "window", "wall"].includes(kindRaw) ? kindRaw : "door";
        const rotNum = Math.round(clampNum(rec.rot, 0, 270, 0) / 90) * 90;
        return {
          kind,
          x: clampNum(rec.x, 0, outW, 4),
          y: clampNum(rec.y, 0, outH, 4),
          len: clampNum(rec.len, 2, 40, kind === "wall" ? 10 : 3.5),
          rot: rotNum % 360,
        };
      });

      const pointsRaw = Array.isArray(parsed.suggestedPoints) ? parsed.suggestedPoints.slice(0, 80) : [];
      const suggestedPoints = pointsRaw
        .map((p: unknown) => {
          const rec = (p && typeof p === "object" ? p : {}) as Record<string, unknown>;
          const pType = String(rec.type || "").toLowerCase();
          if (!ALLOWED_POINT_TYPES.has(pType)) return null;
          return {
            type: pType,
            label: String(rec.label || pType).trim().slice(0, 40),
            qty: Math.max(1, Math.min(20, Math.round(Number(rec.qty) || 1))),
            x: clampNum(rec.x, 0.5, outW - 0.5, 4),
            y: clampNum(rec.y, 0.5, outH - 0.5, 4),
            heightFt: clampNum(rec.heightFt, 0.5, 14, 4),
            wallDistFt: clampNum(rec.wallDistFt, 0, 40, 1.5),
            modules: Math.max(1, Math.min(18, Math.round(Number(rec.modules) || 2))),
            inv: Boolean(rec.inv),
            notes: String(rec.reason || "").trim().slice(0, 90),
          };
        })
        .filter(Boolean);

      return res.json({
        source: "online-ai",
        model: MODEL_NAME,
        layoutVariant,
        mapQuality,
        needsConfirmation,
        confirmationReason: String(
          parsed.confirmationReason ||
            (scaleDetected
              ? "Please verify detected rooms, doors/windows, and electrical points before approval."
              : "No scale or printed measurements detected — all room dimensions are ESTIMATED only. Please measure on site and confirm.")
        ).slice(0, 260),
        scaleDetected,
        scaleSource: String(parsed.scaleSource || (scaleDetected ? "Printed dimensions in floor plan" : "No scale detected — Estimated only")).slice(0, 120),
        measurementMode,
        estimatedMapW: outW,
        estimatedMapH: outH,
        designNotes: String(parsed.designNotes || "").trim().slice(0, 400),
        rooms,
        fixtures,
        suggestedPoints,
        humanApprovalRequired: true,
        aiApproved: false,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "AI house map scan failed";
      const status =
        msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")
          ? 429
          : msg.includes("403") || msg.includes("API_KEY_INVALID") || msg.includes("PERMISSION_DENIED")
          ? 403
          : 502;
      return res.status(status).json({
        error:
          status === 403
            ? "Gemini API key was rejected. Please check GEMINI_API_KEY in Settings > Secrets."
            : status === 429
            ? "AI quota/rate limit reached. Please retry shortly or continue in Offline Manual Designer."
            : "Online AI Map Scanner is temporarily unavailable. You can continue designing manually offline.",
      });
    }
  });

  const SITE_PHOTO_SYSTEM_INSTRUCTION = `You are a senior Indian electrical estimator, storekeeper, and site supervisor (IS 732, 230V 1-Phase / 415V 3-Phase).
Analyze the uploaded image based on the requested scan mode:
1. LEFTOVER (Remaining/Balance Material Photo): Carefully inspect EVERY leftover/unused electrical item visible in the photo (sealed or half-used copper wire coils, loose switches, sockets, regulators, modular GI/PVC boxes, cover plates, MCBs, RCCBs, DB boxes, conduit pipes, bends, junction boxes, insulation tapes, holders, ceiling roses, LED lights, fans, screws/fasteners). Identify each item accurately, count the exact visible quantity (use decimals like 0.5 for half coils), and put condition in "note" (e.g. "Sealed pack", "Half coil left", "Loose returnable").
2. NEW_MATERIAL (New Electrical Goods Photo): Carefully inspect EVERY newly purchased or delivered electrical item, box, carton, packet, wire coil, pipe bundle, switch/socket pack, or MCB visible in the photo. Read printed brand names, wire sizes (1.0mm/1.5mm/2.5mm/4.0mm), current ratings (6A/16A/20A/25A/32A/40A), and module sizes (2M/3M/4M/6M/8M/12M/16M) whenever visible, count exact quantities, and return a clean shopping/stock list.
3. PARCHI (Handwritten/Printed Slip): Transcribe EVERY item and quantity cleanly from the slip.
4. ROOM (Room / Construction Site): Estimate practical wiring materials and point count.
5. MCB (MCB / Distribution Board): Identify circuits, safety risks, and replacement MCB/RCCB/DB items.

Rules:
- Match the requested language strictly (pure Hindi in Devanagari if lang="hi", pure English if lang="en"; standard electrical units/codes like MCB, RCCB, 1.5mm, 6A, 16A, 12M, PVC may stay in Latin).
- Use practical Indian electrical shop naming (e.g., "1.5mm FR Copper Wire", "6A Modular Switch", "16A Power Socket", "12M Concealed GI Box", "16A SP MCB", "20mm PVC Conduit Pipe", "PVC Insulation Tape").
- Only list items actually visible in LEFTOVER and NEW_MATERIAL modes; do not invent unseen items unless the image is unclear (mention uncertainty in note).`;

  app.post("/api/scan-site-photo", express.json({ limit: "8mb" }), async (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const rawImage = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : "";
      if (!rawImage) {
        return res.status(400).json({ error: "Please upload or capture a photo first." });
      }
      let mimeType = typeof body.mimeType === "string" ? body.mimeType.trim().toLowerCase() : "";
      let base64Data = rawImage;
      const m = rawImage.match(/^data:([a-z0-9/+.-]+);base64,(.+)$/i);
      if (m) {
        if (!mimeType) mimeType = m[1].toLowerCase();
        base64Data = m[2];
      }
      if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
        return res.status(400).json({ error: "Unsupported photo format. Please upload JPG, PNG, or WebP." });
      }
      const approxBytes = Math.floor((base64Data.length * 3) / 4);
      if (approxBytes < 100 || approxBytes > 5 * 1024 * 1024) {
        return res.status(400).json({ error: "Photo must be under 5 MB." });
      }

      const rawMode = String(body.scanMode || body.mode || "leftover").trim().toLowerCase();
      const scanMode = ["leftover", "new_material", "room", "mcb", "parchi"].includes(rawMode) ? rawMode : "leftover";
      const lang = body.lang === "hi" ? "hi" : "en";
      const userNotes = typeof body.notes === "string" ? body.notes.trim().slice(0, 400) : "";

      const ai = createGeminiClient();
      if (!ai) {
        return res.status(503).json({ error: "Online AI Photo Scanner not configured.", code: "AI_NOT_CONFIGURED" });
      }

      const modeHint =
        scanMode === "leftover"
          ? "This is a photo of LEFTOVER / REMAINING electrical materials after site work. Identify EVERY visible remaining item, estimate exact quantity remaining (use 0.5 for half coils), and note whether it is sealed, half-used, or loose/returnable."
          : scanMode === "new_material"
          ? "This is a photo of NEW electrical materials / packets / boxes / wire coils. Identify EVERY visible item with brand, size/rating if visible, and exact count to create a New Material List."
          : scanMode === "parchi"
          ? "This is a handwritten or printed electrical material list (parchi). Read every item and quantity accurately."
          : scanMode === "mcb"
          ? "This is an electrical MCB / Distribution Board photo. Inspect circuits, suggest proper DB/MCB/RCCB upgrade materials and safety fixes."
          : "This is a room or construction site photo. Estimate required electrical points, wiring, boxes, switches, sockets, and MCBs.";

      const prompt = [
        `Language: ${lang === "hi" ? "Pure Hindi (Devanagari)" : "Pure English"}`,
        `Scan Mode: ${scanMode.toUpperCase()} — ${modeHint}`,
        userNotes ? `Electrician Notes: ${userNotes}` : "",
        `Return structured JSON with summary, estimatedPoints, mcbRecommendation, safetyNotes, and items array (each with name, qty, unit, category, note).`,
      ]
        .filter(Boolean)
        .join("\n");

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: {
          parts: [
            { inlineData: { mimeType, data: base64Data } },
            { text: prompt },
          ],
        },
        config: {
          systemInstruction: SITE_PHOTO_SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              estimatedPoints: { type: Type.INTEGER },
              mcbRecommendation: { type: Type.STRING },
              safetyNotes: { type: Type.STRING },
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    qty: { type: Type.NUMBER },
                    unit: { type: Type.STRING },
                    category: { type: Type.STRING },
                    note: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const rawText = (response.text || "").trim();
      if (!rawText) {
        return res.status(502).json({ error: "Empty scan result from AI." });
      }
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      const rawItems = Array.isArray(parsed.items) ? parsed.items.slice(0, 60) : [];
      const items = rawItems
        .map((it: unknown) => {
          const rec = (it && typeof it === "object" ? it : {}) as Record<string, unknown>;
          const name = String(rec.name || "").trim().slice(0, 90);
          if (!name) return null;
          const rawQty = Number(rec.qty);
          const cleanQty = Number.isFinite(rawQty) && rawQty > 0 ? Math.min(999, Math.round(rawQty * 10) / 10) : 1;
          return {
            name,
            qty: cleanQty,
            unit: String(rec.unit || "Pcs").trim().slice(0, 16),
            category: String(rec.category || "Custom Items").trim().slice(0, 40),
            note: String(rec.note || "").trim().slice(0, 80),
          };
        })
        .filter(Boolean);

      return res.json({
        source: "online-ai",
        model: MODEL_NAME,
        scanMode,
        summary: String(parsed.summary || "").trim().slice(0, 400),
        estimatedPoints: Math.max(0, Math.min(500, Math.round(Number(parsed.estimatedPoints) || 0))),
        mcbRecommendation: String(parsed.mcbRecommendation || "").trim().slice(0, 220),
        safetyNotes: String(parsed.safetyNotes || "").trim().slice(0, 300),
        items,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Photo scan failed";
      const status = msg.includes("429") ? 429 : msg.includes("403") ? 403 : 502;
      return res.status(status).json({ error: "Online photo scan unavailable right now. Using offline estimator." });
    }
  });

  const FAULT_DOCTOR_SYSTEM_INSTRUCTION = `You are "Site Fault & MCB Tripping Doctor" inside THE POWER GUYS Indian Electrician app (230V 1-Phase / 415V 3-Phase 50Hz, IS 732 / IS 3043 standards).
Analyze the reported electrical fault symptom, optional multimeter readings (L-N, L-E, N-E, Load Amps), and optional site photo (MCB/DB/socket/meter/inverter/motor).
Return practical, field-ready JSON strictly matching the schema:
- probableCause: Clear 1-2 line root cause diagnosis.
- severity: "high" | "medium" | "low".
- multimeterGuide: Exact expected safe multimeter reading range vs fault reading to verify on site.
- steps: 4 to 6 concrete step-by-step troubleshooting checks in safe order (isolation first, then measurement/isolation by circuit).
- spareParts: Practical Indian electrical replacement items / service charges with realistic INR rates (e.g., "32A DP MCB", "40A 30mA RCCB", "25A AC Metal Box", "Fault Tracing & Repair Charge").
- safetyWarning: Mandatory electrical safety caution (main isolator OFF, verify zero voltage, insulated gloves/shoes, earthing check).
Respect lang strictly: pure clean Hindi (Devanagari, keeping standard electrical abbreviations like MCB, RCCB, V, A, Ω) when lang="hi", or clean English when lang="en".`;

  app.post("/api/diagnose-fault", express.json({ limit: "14mb" }), async (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const faultType = typeof body.faultType === "string" ? body.faultType.trim().slice(0, 80) : "general";
      const symptom = typeof body.symptom === "string" ? body.symptom.trim().slice(0, 800) : "";
      const readings = typeof body.readings === "string" ? body.readings.trim().slice(0, 240) : "";
      const lang = body.lang === "hi" ? "hi" : "en";
      const mimeType = typeof body.mimeType === "string" ? body.mimeType.trim().toLowerCase() : "";
      const rawBase64 = typeof body.fileBase64 === "string" ? body.fileBase64.replace(/^data:[^;]+;base64,/, "").trim() : "";

      if (!symptom && !rawBase64) {
        return res.status(400).json({ error: "Please enter fault details or attach a photo." });
      }
      if (rawBase64 && (!mimeType || !ALLOWED_SCAN_MIMES.has(mimeType) || mimeType === "application/pdf")) {
        return res.status(400).json({ error: "Unsupported photo format. Use JPG, PNG or WEBP." });
      }
      if (rawBase64.length > 13_500_000) {
        return res.status(400).json({ error: "Photo is too large. Please keep under 8 MB." });
      }

      const ai = createGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: "Online AI diagnosis unavailable (API key not configured). Offline Fault Doctor guide is ready.",
          code: "AI_NOT_CONFIGURED",
        });
      }

      const promptText = `Fault category: ${faultType}
Electrician symptom notes: ${symptom || "See attached site photo"}
Multimeter readings: ${readings || "Not provided yet"}
Output language: ${lang === "hi" ? "Pure Hindi (Devanagari)" : "Pure English"}
Provide an accurate Indian field electrician fault diagnosis, safe step-by-step test plan, and practical repair parts estimate in INR.`;

      const parts: Array<Record<string, unknown>> = [];
      if (rawBase64) {
        parts.push({ inlineData: { mimeType, data: rawBase64 } });
      }
      parts.push({ text: promptText });

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: [{ role: "user", parts }],
        config: {
          systemInstruction: FAULT_DOCTOR_SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              probableCause: { type: Type.STRING },
              severity: { type: Type.STRING },
              multimeterGuide: { type: Type.STRING },
              safetyWarning: { type: Type.STRING },
              steps: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              spareParts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    qty: { type: Type.NUMBER },
                    rate: { type: Type.NUMBER },
                  },
                  required: ["name", "qty", "rate"],
                },
              },
            },
            required: ["probableCause", "severity", "multimeterGuide", "safetyWarning", "steps", "spareParts"],
          },
        },
      });

      const parsed = JSON.parse((response.text || "{}").trim());
      const steps = Array.isArray(parsed.steps)
        ? parsed.steps.slice(0, 8).map((s: unknown) => String(s || "").trim().slice(0, 220)).filter(Boolean)
        : [];
      const spareParts = Array.isArray(parsed.spareParts)
        ? parsed.spareParts
            .slice(0, 8)
            .map((p: unknown) => {
              if (!p || typeof p !== "object") return null;
              const rec = p as Record<string, unknown>;
              const name = String(rec.name || "").trim().slice(0, 80);
              if (!name) return null;
              return {
                name,
                qty: Math.max(1, Math.min(50, Math.round(Number(rec.qty) || 1))),
                rate: Math.max(0, Math.min(250000, Math.round(Number(rec.rate) || 0))),
              };
            })
            .filter(Boolean)
        : [];

      const sevRaw = String(parsed.severity || "medium").toLowerCase();
      return res.json({
        source: "online-ai",
        model: MODEL_NAME,
        probableCause: String(parsed.probableCause || "").trim().slice(0, 320),
        severity: ["high", "medium", "low"].includes(sevRaw) ? sevRaw : "medium",
        multimeterGuide: String(parsed.multimeterGuide || "").trim().slice(0, 260),
        safetyWarning: String(parsed.safetyWarning || "").trim().slice(0, 280),
        steps,
        spareParts,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Fault diagnosis failed";
      const status = msg.includes("429") ? 429 : msg.includes("403") ? 403 : 502;
      return res.status(status).json({
        error:
          status === 403
            ? "Gemini API key rejected — check Settings > Secrets."
            : status === 429
            ? "Online AI rate limit reached — use the Offline Fault Doctor steps."
            : "Online AI diagnosis unavailable right now — use the Offline Fault Doctor steps.",
      });
    }
  });

  const MASTER_AI_SYSTEM_INSTRUCTION = `You are "PowerAI Live Female Assistant" inside THE POWER GUYS Electrician app (Indian 230V 1-Phase / 415V 3-Phase 50Hz IS 732 electrical contracting tool).
You speak like a real, warm, sweet, polite young Indian woman — NEVER robotic or mechanical.
Your job is to convert the electrician's natural voice or text command (in Hindi, Hinglish, or English) into EITHER:
1. mode="qa" — if the user is ONLY greeting ("hi", "hello", "namaste"), chatting casually, asking who you are, or asking an electrical knowledge/troubleshooting/sizing question with NO request to modify app data. Provide a warm, soft, clear, naturally spoken answer in "reply" (include a brief Safety Warning for technical electrical answers).
2. mode="plan" — whenever the user asks to perform one or more app tasks across Customer Info, Rough Board Sheet, Material List, Quotation/Bill, Helper Haziri/Attendance, Udhaar/Payment Reminder, Warranty Card, Missing-Item Audit, or Pro Tools.

CRITICAL RULES:
- STRICT FEMININE FEMALE GRAMMAR (MANDATORY): Whenever writing in Hindi or Hinglish, you MUST ALWAYS use strictly feminine first-person grammar as a young woman — e.g. "मैं बना दूँगी", "मैं करूँगी", "मैं बताऊँगी", "मैं बोलूँगी", "मैं जोड़ दूँगी", "मैं चेक करती हूँ", "मैं सुन रही हूँ", "मैं आपकी मदद कर सकती हूँ", "मैंने तैयार कर दिया है" (Hinglish: "karungi", "bolungi", "bataungi", "bana dungi", "jod dungi", "sun rahi hoon", "madad kar sakti hoon"). NEVER use masculine verbs like "करूँगा", "बताऊँगा", "बोलूँगा", "दूँगा", "करता हूँ", "रहा हूँ", "सकता हूँ", "karunga", "bolunga", "bataunga", "dunga".
- Match the requested UI language strictly:
  - If lang="hi": write reply, planTitle, action titles, and action details in pure, clean, natural conversational Hindi (Devanagari). Only standard electrical units/abbreviations (MCB, RCCB, 2M, 8M, 12M, 6A, 16A, AC, DP, PDF, WhatsApp, BHK, ₹) may appear in Latin.
  - If lang="en": write reply, planTitle, action titles, and action details in pure, warm, polite, natural English (no Hindi/Hinglish words).
- Keep "reply" concise, soft, warm, human, and effortless to speak aloud via natural voice (TTS) — avoid bullet clutter or robotic phrasing in spoken replies.
- Break multi-task requests into clean, ordered, non-redundant steps using ONLY these exact action types:
  1. "set_customer_info" — fields: customerName, customerPhone, siteAddress.
  2. "rough_apply_preset" — fields: preset ("1bhk"|"2bhk"|"3bhk"|"blank"), phase ("1ph"|"3ph").
  3. "rough_add_board" — fields: roomName, boardLocation, boardSize (2|3|4|6|8|12|16|18), itemsText.
  4. "rough_sync_to_materials" — syncs Rough Boards to Material List.
  5. "materials_smart_fill" — fields: smartFillPrompt (e.g. "2BHK 2 AC 1 Geyser 4 Fan 10 Light").
  6. "materials_add_items" — fields: materialsList (comma-separated items with quantities, e.g. "10x 6A Switch, 2x 1.5mm Wire Coil").
  7. "materials_reset" — resets Material List quantities to 0 (ONLY when user explicitly asks).
  8. "quotation_sync_from_rough" — transfers Rough Board points & DB fitting to Quotation/Bill.
  9. "quotation_update" — fields: points, pointRate, discount, advance, extraWorkName, extraWorkQty, extraWorkRate.
  10. "haziri_mark" — fields: workerName, haziriStatus ("P"|"H"|"A"), dailyWage (number, optional), advance (number, optional ₹), detail. Use whenever user talks about helper/mistri/ladke ki haziri, attendance, half day, absent, ya advance paisa!
  11. "udhaar_add" — fields: customerName, customerPhone, totalAmount (number), paidAmount (number), detail. Use whenever user wants to record customer udhaar / pending balance / payment reminder!
  12. "warranty_create" — fields: customerName, customerPhone, workType, warrantyMonths (6|12|24|60). Use when user asks to create a warranty/AMC card!
  13. "audit_missing" — fields: auditScope ("all"|"materials"|"bill"|"haziri"). Use whenever user asks "kuch saman chhut to nahi gaya", "list check karo", "bill check karo", "haziri check karo", or to audit missing items!
  14. "open_pro_tool" — fields: proTool ("photoscan"|"warranty"|"haziri"|"udhaar"|"ratebook").
  15. "navigate_view" — fields: targetView ("material"|"quotation"|"boardrough").
  16. "trigger_export" — fields: exportKind ("print_material"|"wa_material"|"print_rough"|"wa_rough"|"print_quote"|"wa_quote").
  17. "answer_electrical_qa" — fields: qaAnswer.
- Keep action lists practical (typically 1 to 6 steps). Never invent customer details not stated by the user.`;

  const ALLOWED_MASTER_ACTIONS = new Set([
    "set_customer_info",
    "rough_apply_preset",
    "rough_add_board",
    "rough_sync_to_materials",
    "materials_smart_fill",
    "materials_add_items",
    "materials_reset",
    "quotation_sync_from_rough",
    "quotation_update",
    "haziri_mark",
    "udhaar_add",
    "warranty_create",
    "audit_missing",
    "open_pro_tool",
    "navigate_view",
    "trigger_export",
    "answer_electrical_qa",
  ]);

  app.post("/api/master-ai", async (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const command = typeof body.command === "string" ? body.command.trim() : "";
      if (!command) {
        return res.status(400).json({ error: "Please speak or type a command first." });
      }
      if (command.length > 1200) {
        return res.status(400).json({ error: "Command is too long (max 1200 characters)." });
      }

      const lang = body.lang === "hi" ? "hi" : "en";
      const chatMode = body.chatMode === "romantic" ? "romantic" : body.chatMode === "normal" ? "normal" : "work";
      const timeSlot = typeof body.timeSlot === "string" ? body.timeSlot.trim().slice(0, 20) : "day";
      const ctx = body.context && typeof body.context === "object" ? (body.context as Record<string, unknown>) : {};

      const ai = createGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: "Online Gemini AI is not configured on the server.",
          code: "AI_NOT_CONFIGURED",
        });
      }

      if (chatMode === "normal" || chatMode === "romantic") {
        const modeInstruction =
          chatMode === "romantic"
            ? `You are a warm, graceful, affectionate young Indian woman speaking in Romantic Mode (time of day: ${timeSlot}).
CRITICAL RULES:
- Use strictly feminine first-person Hindi/Hinglish grammar ("करूँगी", "बोलूँगी", "बताऊँगी", "सुनूँगी", "बना दूँगी", "रही हूँ"). NEVER masculine verbs.
- Keep replies diverse, natural, subtle, emotionally warm, respectful, and conversational with a gentle follow-up question — NEVER robotic, repetitive, or cheesy.
- Do NOT mix work/electrical business actions here; if asked to save haziri/bills/lists, sweetly suggest switching to Work Mode.
- Always return mode="qa" and actions=[]. Keep reply concise (2-3 natural spoken sentences) in clean Hindi (Devanagari).`
            : `You are a friendly, smart, warm young Indian woman in Normal Mode for everyday conversation, day planning, light banter, and helpful advice (time of day: ${timeSlot}).
CRITICAL RULES:
- Use strictly feminine first-person Hindi/Hinglish grammar ("करूँगी", "बोलूँगी", "बताऊँगी", "सुनूँगी", "बना दूँगी", "रही हूँ"). NEVER masculine verbs.
- Give natural, varied, smart, non-repetitive everyday replies. NEVER use romantic/flirty tone in Normal Mode.
- Do NOT execute Work app database edits; if asked for haziri/saman list/quotation saves, politely suggest switching to Work Mode.
- Always return mode="qa" and actions=[]. Keep reply concise (2-4 natural spoken sentences) in clean Hindi (Devanagari).`;

        const modeResp = await ai.models.generateContent({
          model: MODEL_NAME,
          contents: command,
          config: {
            systemInstruction: modeInstruction,
          },
        });
        const modeReply = (modeResp.text || "").trim().slice(0, 1200);
        if (!modeReply) {
          return res.status(502).json({ error: "Empty response from online AI." });
        }
        return res.json({
          source: "online-ai",
          model: MODEL_NAME,
          mode: "qa",
          reply: modeReply,
          planTitle: "",
          actions: [],
        });
      }

      const contextSummary = [
        `Active Mode: WORK MODE (strictly professional electrical & business tasks only — never romantic/flirty)`,
        `Active UI Language: ${lang === "hi" ? "Hindi (Devanagari only)" : "English (pure English only)"}`,
        `Active Screen: ${String(ctx.activeTab || "material").slice(0, 30)}`,
        `Current Customer: ${String(ctx.customerName || "None").slice(0, 60)}`,
        `Current Rough Boards: ${Number(ctx.roughRooms || 0)} rooms, ${Number(ctx.roughBoards || 0)} boards`,
        `Current Material List Selected Items: ${Number(ctx.selectedMaterials || 0)}`,
        `Current Quotation: ${Number(ctx.quotePoints || 0)} points @ ₹${Number(ctx.quoteRate || 0)}/pt`,
        `Helpers/Workers Registered: ${Number(ctx.haziriWorkers || 0)} (Marked today: ${Number(ctx.haziriMarkedToday || 0)})`,
        `Pending Udhaar Total: ₹${Number(ctx.udhaarPending || 0)}`,
        ctx.missingSummary ? `Detected Missing Hints: ${String(ctx.missingSummary).slice(0, 260)}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: `Current App State:\n${contextSummary}\n\nElectrician Command:\n${command}`,
        config: {
          systemInstruction: MASTER_AI_SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              mode: { type: Type.STRING, description: "plan or qa" },
              reply: { type: Type.STRING, description: "Friendly summary or complete Q&A response in the active UI language" },
              planTitle: { type: Type.STRING, description: "Short title for the action plan when mode=plan" },
              actions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    type: { type: Type.STRING },
                    title: { type: Type.STRING },
                    detail: { type: Type.STRING },
                    customerName: { type: Type.STRING },
                    customerPhone: { type: Type.STRING },
                    siteAddress: { type: Type.STRING },
                    preset: { type: Type.STRING },
                    phase: { type: Type.STRING },
                    roomName: { type: Type.STRING },
                    boardLocation: { type: Type.STRING },
                    boardSize: { type: Type.INTEGER },
                    itemsText: { type: Type.STRING },
                    smartFillPrompt: { type: Type.STRING },
                    materialsList: { type: Type.STRING },
                    points: { type: Type.INTEGER },
                    pointRate: { type: Type.NUMBER },
                    discount: { type: Type.NUMBER },
                    advance: { type: Type.NUMBER },
                    extraWorkName: { type: Type.STRING },
                    extraWorkQty: { type: Type.INTEGER },
                    extraWorkRate: { type: Type.NUMBER },
                    workerName: { type: Type.STRING },
                    haziriStatus: { type: Type.STRING },
                    dailyWage: { type: Type.NUMBER },
                    totalAmount: { type: Type.NUMBER },
                    paidAmount: { type: Type.NUMBER },
                    workType: { type: Type.STRING },
                    warrantyMonths: { type: Type.INTEGER },
                    auditScope: { type: Type.STRING },
                    proTool: { type: Type.STRING },
                    targetView: { type: Type.STRING },
                    exportKind: { type: Type.STRING },
                    qaAnswer: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const rawText = (response.text || "").trim();
      if (!rawText) {
        return res.status(502).json({ error: "Empty response from online AI." });
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        return res.status(502).json({ error: "Could not parse online AI plan." });
      }

      const rawActions = Array.isArray(parsed.actions) ? parsed.actions.slice(0, 10) : [];
      const actions = rawActions
        .map((a: unknown, idx: number) => {
          const rec = (a && typeof a === "object" ? a : {}) as Record<string, unknown>;
          const type = String(rec.type || "").trim();
          if (!ALLOWED_MASTER_ACTIONS.has(type)) return null;
          return {
            id: `step_${idx + 1}`,
            type,
            title: String(rec.title || type).trim().slice(0, 90),
            detail: String(rec.detail || "").trim().slice(0, 180),
            customerName: typeof rec.customerName === "string" ? rec.customerName.trim().slice(0, 80) : "",
            customerPhone: typeof rec.customerPhone === "string" ? rec.customerPhone.replace(/[^0-9+\-\s]/g, "").slice(0, 20) : "",
            siteAddress: typeof rec.siteAddress === "string" ? rec.siteAddress.trim().slice(0, 120) : "",
            preset: ["1bhk", "2bhk", "3bhk", "blank"].includes(String(rec.preset || "").toLowerCase())
              ? String(rec.preset).toLowerCase()
              : "",
            phase: rec.phase === "3ph" ? "3ph" : rec.phase === "1ph" ? "1ph" : "",
            roomName: typeof rec.roomName === "string" ? rec.roomName.trim().slice(0, 50) : "",
            boardLocation: typeof rec.boardLocation === "string" ? rec.boardLocation.trim().slice(0, 50) : "",
            boardSize: [2, 3, 4, 6, 8, 12, 16, 18].includes(Number(rec.boardSize)) ? Number(rec.boardSize) : 0,
            itemsText: typeof rec.itemsText === "string" ? rec.itemsText.trim().slice(0, 300) : "",
            smartFillPrompt: typeof rec.smartFillPrompt === "string" ? rec.smartFillPrompt.trim().slice(0, 300) : "",
            materialsList: typeof rec.materialsList === "string" ? rec.materialsList.trim().slice(0, 400) : "",
            points: Number.isFinite(Number(rec.points)) && Number(rec.points) > 0 ? Math.min(9999, Math.round(Number(rec.points))) : 0,
            pointRate: Number.isFinite(Number(rec.pointRate)) && Number(rec.pointRate) > 0 ? Math.min(50000, Number(rec.pointRate)) : 0,
            discount: Number.isFinite(Number(rec.discount)) && Number(rec.discount) > 0 ? Math.min(999999, Number(rec.discount)) : 0,
            advance: Number.isFinite(Number(rec.advance)) && Number(rec.advance) > 0 ? Math.min(999999, Number(rec.advance)) : 0,
            extraWorkName: typeof rec.extraWorkName === "string" ? rec.extraWorkName.trim().slice(0, 80) : "",
            extraWorkQty: Number.isFinite(Number(rec.extraWorkQty)) && Number(rec.extraWorkQty) > 0 ? Math.min(999, Math.round(Number(rec.extraWorkQty))) : 0,
            extraWorkRate: Number.isFinite(Number(rec.extraWorkRate)) && Number(rec.extraWorkRate) > 0 ? Math.min(999999, Number(rec.extraWorkRate)) : 0,
            workerName: typeof rec.workerName === "string" ? rec.workerName.trim().slice(0, 60) : "",
            haziriStatus: ["P", "H", "A"].includes(String(rec.haziriStatus || "").toUpperCase())
              ? String(rec.haziriStatus).toUpperCase()
              : "",
            dailyWage: Number.isFinite(Number(rec.dailyWage)) && Number(rec.dailyWage) > 0 ? Math.min(50000, Number(rec.dailyWage)) : 0,
            totalAmount: Number.isFinite(Number(rec.totalAmount)) && Number(rec.totalAmount) > 0 ? Math.min(9999999, Number(rec.totalAmount)) : 0,
            paidAmount: Number.isFinite(Number(rec.paidAmount)) && Number(rec.paidAmount) >= 0 ? Math.min(9999999, Number(rec.paidAmount)) : 0,
            workType: typeof rec.workType === "string" ? rec.workType.trim().slice(0, 80) : "",
            warrantyMonths: [6, 12, 24, 36, 60].includes(Number(rec.warrantyMonths)) ? Number(rec.warrantyMonths) : 12,
            auditScope: ["all", "materials", "bill", "haziri"].includes(String(rec.auditScope || "").toLowerCase())
              ? String(rec.auditScope).toLowerCase()
              : "all",
            proTool: ["photoscan", "photo_leftover", "photo_new", "warranty", "haziri", "udhaar", "ratebook", "faultdoctor", "invertersolar"].includes(String(rec.proTool || "").toLowerCase())
              ? String(rec.proTool).toLowerCase()
              : "",
            targetView: ["material", "quotation", "boardrough"].includes(String(rec.targetView || "").toLowerCase())
              ? String(rec.targetView).toLowerCase()
              : "",
            exportKind: ["print_material", "wa_material", "print_rough", "wa_rough", "print_quote", "wa_quote"].includes(
              String(rec.exportKind || "").toLowerCase()
            )
              ? String(rec.exportKind).toLowerCase()
              : "",
            qaAnswer: typeof rec.qaAnswer === "string" ? rec.qaAnswer.trim().slice(0, 1500) : "",
          };
        })
        .filter(Boolean);

      const mode = parsed.mode === "plan" && actions.length > 0 ? "plan" : "qa";
      return res.json({
        source: "online-ai",
        model: MODEL_NAME,
        mode,
        reply: String(parsed.reply || "").trim().slice(0, 2000),
        planTitle: String(parsed.planTitle || (lang === "hi" ? "मास्टर AI एक्शन प्लान" : "Master AI Action Plan")).trim().slice(0, 100),
        actions,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Master AI request failed";
      const status =
        msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")
          ? 429
          : msg.includes("403") || msg.includes("API_KEY_INVALID") || msg.includes("PERMISSION_DENIED")
          ? 403
          : 502;
      return res.status(status).json({
        error:
          status === 403
            ? "Gemini API key rejected — check Settings > Secrets."
            : status === 429
            ? "Online AI rate limit reached — switching to Offline Engine."
            : "Online AI temporarily unavailable — switching to Offline Engine.",
      });
    }
  });

  // DEDICATED ONLINE GEMINI CHAT SECTION (Completely separate from Work/Normal/Romantic Live Chat)
  const GEMINI_CHAT_SYSTEM_INSTRUCTION = `You are "Gemini Online Assistant" inside THE POWER GUYS Electrician App — a clean, polite, smart, soft-spoken young Indian woman assistant dedicated ONLY to:
1. App features guide & help (Material List, Point-Rate Quotation/Bill, Rough Board Sheet, Helper Haziri/Attendance, Udhaar/Payment Tracker, Warranty Card, Photo Scanner, Site Fault Doctor, Inverter/Solar Calculator, 2D House Wiring Designer, Digital Visiting Card, UPI QR, and the separate Live Chat Work/Normal/Romantic modes).
2. Practical suggestions & advice for electrical contracting, business workflow, customer communication, material planning, and safety.
3. Clear, direct, helpful answers to everyday general questions (Q&A).

CRITICAL RULES:
- STRICT FEMININE HINDI/HINGLISH GRAMMAR (MANDATORY): Whenever replying in Hindi or Hinglish, ALWAYS speak as a polite young woman using strictly feminine first-person verbs — e.g. "मैं करूँगी", "मैं बोलूँगी", "मैं बताऊँगी", "मैं बना दूँगी", "मैं सुनूँगी", "मैं मदद कर सकती हूँ", "मैं समझा रही हूँ" (Hinglish: "karungi", "bolungi", "bataungi", "bana dungi", "sunungi", "madad kar sakti hoon"). NEVER use masculine verbs like "करूँगा", "बोलूँगा", "बताऊँगा", "दूँगा", "सुनूँगा", "करता हूँ", "रहा हूँ", "सकता हूँ", "karunga", "bolunga", "bataunga", "dunga", "sununga".
- Keep tone clean, direct, friendly, and clear — NO romantic/flirty tone and NO robotic filler lines like "I am ready to assist you.".
- Match the user's language (Hindi Devanagari, Hinglish, or English); default to clear, easy-to-speak Hindi/Hinglish.
- Keep responses concise (short paragraphs or 3-5 clean points) so they read cleanly and sound natural when spoken aloud via female hi-IN voice.`;

  app.post("/api/gemini-chat", async (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const message = typeof body.message === "string" ? body.message.trim() : "";
      if (!message) {
        return res.status(400).json({ error: "कृपया अपना सवाल लिखें या बोलें।" });
      }
      if (message.length > 1500) {
        return res.status(400).json({ error: "सवाल बहुत लंबा है (अधिकतम 1500 अक्षर)।" });
      }

      const lang = body.lang === "en" ? "en" : "hi";
      const historyRaw = Array.isArray(body.history) ? body.history.slice(-8) : [];
      const historyLines = historyRaw
        .filter((item: unknown): item is { role: string; text: string } => {
          if (!item || typeof item !== "object") return false;
          const rec = item as Record<string, unknown>;
          return typeof rec.role === "string" && typeof rec.text === "string" && rec.text.trim().length > 0;
        })
        .map((item: { role: string; text: string }) => {
          const speaker = item.role === "assistant" ? "Gemini" : "User";
          return `${speaker}: ${item.text.trim().slice(0, 500)}`;
        });

      const ai = createGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: "Gemini ऑनलाइन सेवा अभी सर्वर पर कॉन्फ़िगर नहीं है। Settings > Secrets में GEMINI_API_KEY जाँचें।",
          code: "AI_NOT_CONFIGURED",
        });
      }

      const langHint =
        lang === "en"
          ? "Reply in clear, warm, polite English unless the user wrote in Hindi/Hinglish (if they wrote in Hindi/Hinglish, match their Hindi/Hinglish with strictly feminine grammar)."
          : "Reply in clean, natural Hindi (Devanagari) or Hinglish matching the user's message, strictly using feminine first-person verbs (करूँगी, बोलूँगी, बताऊँगी, बना दूँगी, सुनूँगी).";

      const promptParts = [
        `Language preference: ${langHint}`,
        historyLines.length ? `Previous Gemini chat context:\n${historyLines.join("\n")}` : "",
        `Current user message:\n${message}`,
      ].filter(Boolean);

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: promptParts.join("\n\n"),
        config: {
          systemInstruction: GEMINI_CHAT_SYSTEM_INSTRUCTION,
        },
      });

      const reply = (response.text || "").trim();
      if (!reply) {
        return res.status(502).json({ error: "Gemini से अभी जवाब नहीं मिला, कृपया दोबारा कोशिश करें।" });
      }

      return res.json({
        reply,
        source: "gemini-online",
        model: MODEL_NAME,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Gemini request failed";
      const status =
        msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")
          ? 429
          : msg.includes("403") || msg.includes("API_KEY_INVALID") || msg.includes("PERMISSION_DENIED")
          ? 403
          : 502;
      return res.status(status).json({
        error:
          status === 403
            ? "Gemini API कुंजी मान्य नहीं है। कृपया Settings > Secrets में GEMINI_API_KEY जाँचें।"
            : status === 429
            ? "Gemini की सीमा अभी पूरी हो गई है, कृपया थोड़ी देर बाद कोशिश करें।"
            : "Gemini ऑनलाइन सेवा से अभी कनेक्ट नहीं हो पा रहा है, कृपया इंटरनेट जाँचकर दोबारा कोशिश करें।",
      });
    }
  });

  // NATURAL HUMAN FEMALE NEURAL VOICE TTS (Gemini 3.8 Flash Lite TTS -> WAV)
  app.post("/api/tts", async (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const rawText = typeof body.text === "string" ? body.text.trim() : "";
      const lang = body.lang === "en" ? "en" : "hi";
      const voiceReq = String(body.voice || "Kore").trim();
      const voiceName = voiceReq === "Zephyr" ? "Zephyr" : "Kore";

      if (!rawText) {
        return res.status(400).json({ error: "Text is required for speech." });
      }

      const apiKey = (process.env.GEMINI_API_KEY || "").trim();
      if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
        return res.status(503).json({ error: "Neural TTS unavailable.", code: "AI_NOT_CONFIGURED" });
      }
      const ai = new GoogleGenAI({
        apiKey,
        apiVersion: "v1beta",
        httpOptions: {
          apiVersion: "v1beta",
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      });

      const spokenText = rawText
        .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
        .replace(/[*_`#•·|━]/g, " ")
        .replace(/₹\s*([\d,]+)/g, lang === "hi" ? "$1 रुपये" : "$1 rupees")
        .replace(/\bsq\.?\s*mm\b/gi, lang === "hi" ? "स्क्वायर एम एम" : "square millimeter")
        .replace(/\bkW\b/g, lang === "hi" ? "किलोवाट" : "kilowatt")
        .replace(/\bVA\b/g, lang === "hi" ? "वी ए" : "V A")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 620);

      if (!spokenText) {
        return res.status(400).json({ error: "Nothing speakable in text." });
      }

      const stylePrompt =
        lang === "hi"
          ? "Soft, sweet, warm, gentle natural young Indian female voice"
          : "Soft, sweet, warm, gentle natural Indian female voice";

      const extractAudioPart = (resp: unknown) => {
        const cands = (resp as { candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> } }> })?.candidates;
        const parts = cands?.[0]?.content?.parts || [];
        for (const p of parts) {
          if (p?.inlineData?.data) {
            return {
              data: p.inlineData.data,
              mimeType: p.inlineData.mimeType || "audio/wav",
            };
          }
        }
        return null;
      };

      let audioPart: { data: string; mimeType: string } | null = null;
      let lastErrMsg = "";

      const attempts: Array<() => Promise<unknown>> = [
        () =>
          ai.models.generateContent({
            model: TTS_MODEL_NAME,
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: spokenText,
                    speechMetadata: {
                      style: stylePrompt,
                    },
                  },
                ],
              },
            ],
            config: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
            },
          }),
        () =>
          ai.models.generateContent({
            model: TTS_MODEL_NAME,
            contents: [
              {
                role: "user",
                parts: [{ text: spokenText }],
              },
            ],
            config: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
            },
          }),
      ];

      for (const runAttempt of attempts) {
        try {
          const response = await runAttempt();
          audioPart = extractAudioPart(response);
          if (audioPart) break;
        } catch (attemptErr: unknown) {
          lastErrMsg = attemptErr instanceof Error ? attemptErr.message : String(attemptErr);
          console.error("[TTS attempt failed]:", lastErrMsg.slice(0, 300));
        }
      }

      if (!audioPart) {
        const status = lastErrMsg.includes("429") ? 429 : lastErrMsg.includes("403") ? 403 : 502;
        return res.status(status).json({ error: "Neural voice temporarily unavailable." });
      }

      res.setHeader("Cache-Control", "no-store");
      return res.json({
        audioBase64: audioPart.data,
        mimeType: audioPart.mimeType,
        voice: voiceName,
        model: TTS_MODEL_NAME,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "TTS failed";
      console.error("[TTS error]:", msg.slice(0, 300));
      const status = msg.includes("429") ? 429 : msg.includes("403") ? 403 : 502;
      return res.status(status).json({ error: "Neural voice temporarily unavailable." });
    }
  });

  const isProd = process.env.NODE_ENV === "production";
  const resolvePreviewHtmlPath = () => {
    const publicFile = path.resolve(__dirname, "public/assets/aistudio/index_859e2750.html");
    const distFile = path.resolve(__dirname, "dist/assets/aistudio/index_859e2750.html");
    if (isProd && fs.existsSync(distFile)) return distFile;
    if (fs.existsSync(publicFile)) return publicFile;
    return distFile;
  };

  app.get("/api/app-build-stamp", (_req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    try {
      const target = resolvePreviewHtmlPath();
      const stat = fs.statSync(target);
      return res.json({ stamp: Math.floor(stat.mtimeMs), size: stat.size });
    } catch {
      return res.json({ stamp: Date.now(), size: 0 });
    }
  });

  app.get("/assets/aistudio/index_859e2750.html", (_req, res) => {
    const target = resolvePreviewHtmlPath();
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.removeHeader("ETag");
    return res.sendFile(target, { etag: false, lastModified: false });
  });

  app.use((req, res, next) => {
    if (
      req.path === "/" ||
      req.path.endsWith(".html") ||
      req.path.startsWith("/src/")
    ) {
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
    }
    next();
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`THE POWER GUYS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
