import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = "gemini-4-hydrogen";

const SYSTEM_INSTRUCTION = `You are "THE POWER GUYS AI Electrician Assistant", a senior licensed Indian electrical engineer and field electrician advisor (IS 732, IS 3043, Indian 230V 1-Phase / 415V 3-Phase 50Hz standards).

Rules:
1. Reply in the exact language/style requested by the user (Hindi, Hinglish, or English).
2. Be practical, accurate, and concise for field electricians: provide clear formulas, Copper wire sq mm sizes, MCB/RCCB ratings, Motor HP-to-kW/Amps, Starter/OLR/Capacitor values, Inverter/Solar sizing, Earthing resistance (IS 3043), and step-by-step fault troubleshooting.
3. Keep answers clean and easy to read on a mobile screen using short bullet points (avoid long walls of text).
4. MANDATORY SAFETY WARNING: Every electrical response MUST end with a clear "⚠️ Safety Warning / सुरक्षा चेतावनी" line reminding the electrician to turn OFF the main isolator/MCB, verify zero voltage with a tester/multimeter, wear insulated gloves/shoes, and check proper earthing before touching live circuits.`;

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
    if (req.path === "/api/scan-house-map") return next();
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

  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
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
