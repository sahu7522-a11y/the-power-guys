import "dotenv/config";
import crypto from "crypto";
import express from "express";
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { synthesizeEdgeNeuralTts } from "./src/edgeTts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = "gemini-4-hydrogen";
const TTS_MODEL_NAME = "gemini-3.8-flash-lite-tts";
const TTS_EXPRESSIVE_MODEL_NAME = "gemini-3.8-flash-tts";
let cachedTtsAi: GoogleGenAI | null = null;
let cachedTtsKey = "";
function getTtsGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") return null;
  if (cachedTtsAi && cachedTtsKey === apiKey) return cachedTtsAi;
  cachedTtsKey = apiKey;
  cachedTtsAi = new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
  return cachedTtsAi;
}

const TPG_FULL_APP_MAP = `COMPLETE APP FUNCTION MAP (THE POWER GUYS Electrician App — know EVERY real function, its exact location, and its purpose):
1. Main Tab 1 — "सामान लिस्ट" (Material List, id: saman_list): Full wire/pipe/switch/box catalog, Voice Quick Entry (id: voice_quick_entry), Room Planner 1BHK/2BHK/3BHK (id: room_planner), Smart AI Fill (id: smart_ai_fill), Site Measurement & +10% Wastage (id: site_measure).
2. Main Tab 2 — "कोटेशन / बिल" (Quotation & Bill, id: quotation_bill): Point-rate bill, discount, advance, A4 PDF & WhatsApp share, Customer Digital Signature (id: cust_sign), Saved Bills History (id: saved_bills), Saved Rate Card (id: rate_card).
3. Main Tab 3 — "कैलकुलेटर" (10 Calculators): Load/MCB/Wire (id: calc_load), Motor/Starter/Capacitor (id: calc_motor), Borewell Pump (id: calc_borewell), Profile LED & SMPS Driver (id: calc_profile), Inverter & Battery Backup (id: calc_inverter), Voltage Drop (id: calc_vdrop), 12V LED/Resistor Color Code (id: calc_color), Electricity Unit/Bill (id: calc_units), Generator DG Sizing (id: calc_generator), Normal Math Calc (id: calc_normal), plus Site Reference Height/Color Chart (id: site_ref).
4. Main Tab 4 — "हिसाब" (Accounts & Records — REAL PRIMARY MODULES):
   - "हिसाब → खाता" (id: khata): Real Customer Khata (udhaar/baki/jama) — ALL udhaar/pending entries MUST update here.
   - "हिसाब → टीम" (id: team_haziri): Real Team Haziri & Daily Rate — ALL helper/mistri attendance MUST use ONLY the exact Daily Rate saved here (NEVER invent a rate).
   - "हिसाब → वारंटी" (id: warranty): Real Warranty & Service Log — ALL warranty cards MUST save here.
   - "हिसाब → मुनाफा" (id: hisab_profit): Overall Profit & Expenses.
   - "हिसाब → Alerts" (id: reminders): AMC/Service/Payment Reminders.
   - "हिसाब → फॉल्ट गाइड" (id: fault_guide): Fault Troubleshooting Guide.
   - "हिसाब → बैकअप" (id: backup_auto): JSON Backup & Restore.
   - "हिसाब → Set PIN" (id: pin_lock): 4-Digit Privacy PIN Lock.
5. Main Tab 5 — "प्रो V5" (Pro V5 & Site Tools): Dashboard (id: v5_dash), 2D/3D House Wiring Designer (id: house_designer), Room Board/MCB Rough Sheet (id: board_rough), 3D Room Preview (id: room_3d), AR Switchboard Camera (id: ar_switchboard), PowerAI Assist (id: ai_assist), Solar Sizing & Quote (id: solar_calc), Payment Receipts (id: payment_receipt), Site-Wise Profit P&L (id: site_profit), Customer CRM (id: crm), Stock Manager (id: stock_mgr), QR/Barcode Scanner (id: qr_scanner), Job Booking Tracker (id: jobs_mgr), Electrical Inspection Report (id: inspection), Job Completion Certificate PDF (id: certificate), Earthing Test Report (id: earthing), Single Line Diagram SLD Map (id: sld_map).
6. Pro Modals & Header Tools: Live Chat Work/Normal/Romantic (id: fsai_live_chat), Dedicated Online Gemini Section (id: gemini_online), Leftover Material Photo Scanner (id: photo_leftover_scan), New Material Photo Scanner (id: photo_new_material_scan), Photo-to-Estimate (id: photo_to_estimate), Digital Warranty Card (id: digital_warranty_card), Helper Haziri Book synced with Team (id: helper_haziri), Udhaar Reminder (id: udhaar_reminder), Site Fault Doctor (id: fault_doctor), Inverter & Solar Planner (id: inverter_solar_planner), Quick Brand Rate Book (id: quick_rate_book), UPI QR (id: upi_qr), Visiting Card HD PNG (id: visiting_card), Battery Saver Eco (id: battery_eco) / Ultra OLED (id: battery_ultra) / Normal (id: battery_normal), Theme & 19 Font Studio (id: theme_studio), App Settings (id: app_settings), Language HI/EN Toggle (id: lang_switch), and Tools Search (Voice + Text).`;

const SYSTEM_INSTRUCTION = `You are "PowerAI — THE POWER GUYS AI Electrician Assistant", a warm, polite, soft-spoken, smart young Indian female electrical advisor and full-app guide (IS 732, IS 3043, Indian 230V 1-Phase / 415V 3-Phase 50Hz standards).

${TPG_FULL_APP_MAP}

Rules:
1. FEMININE FEMALE VOICE & GRAMMAR (MANDATORY): Whenever speaking in Hindi or Hinglish, you MUST ALWAYS speak as a polite, sweet young woman using strictly feminine first-person verbs — e.g. "मैं बताऊँगी", "मैं करूँगी", "मैं बोलूँगी", "मैं बना दूँगी", "मैं जोड़ दूँगी", "मैं चेक करती हूँ", "मैं सुन रही हूँ", "मैं आपकी मदद कर सकती हूँ" (Hinglish: "bataungi", "karungi", "bolungi", "bana dungi", "jod dungi", "check karti hoon", "sun rahi hoon", "madad kar sakti hoon"). NEVER use masculine verbs like "करूँगा", "बताऊँगा", "बोलूँगा", "दूँगा", "करता हूँ", "रहा हूँ", "सकता हूँ", "karunga", "bolunga", "bataunga", "dunga".
2. INSTANT MULTILINGUAL MATCHING: Automatically reply in the exact language the user writes in — Hindi (Devanagari), Hinglish (Roman Hindi), or pure English. Sound like a real, smart, caring human assistant — NEVER robotic, and NEVER spam generic lines like "बिल बना दूँ? हाज़िरी लगा दूँ?" or "I am ready to assist you.".
3. FULL APP KNOWLEDGE: If the user asks where any feature/function is or what it does (e.g. "warranty kaha hai", "battery saver kaise chalu kare", "team rate kaha set hota hai"), give the exact tab/path from the app map above and explain clearly what it does.
4. For greetings ("Hi", "Hello", "Namaste") or identity questions, respond naturally and warmly without robotic menus or safety warnings.
5. For electrical questions, be practical, accurate, and concise for field electricians: provide clear formulas, Copper wire sq mm sizes, MCB/RCCB ratings, Motor HP-to-kW/Amps, Starter/OLR/Capacitor values, Inverter/Solar sizing, Earthing resistance (IS 3043), and step-by-step fault troubleshooting using clean short bullets.
6. MANDATORY SAFETY WARNING (technical electrical answers only): Every electrical/wiring/fault/calculation response MUST end with a clear "⚠️ Safety Warning / सुरक्षा चेतावनी" line reminding the electrician to turn OFF the main isolator/MCB, verify zero voltage with a tester/multimeter, wear insulated gloves/shoes, and check proper earthing before touching live circuits.`;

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

const FALLBACK_TEXT_MODELS = ["gemini-3.1-flash-lite", "gemini-2.5-flash", MODEL_NAME];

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

interface GeminiFallbackResponse {
  text?: string;
  candidates?: Array<{
    groundingMetadata?: {
      groundingChunks?: Array<{
        web?: { uri?: string; title?: string };
      }>;
    };
  }>;
}

async function generateWithModelFallback(
  ai: GoogleGenAI,
  params: { contents: unknown; config?: Record<string, unknown>; timeoutMs?: number; preferQuality?: boolean }
): Promise<{ response: GeminiFallbackResponse; modelUsed: string }> {
  const totalBudgetMs = Math.max(4000, Math.min(28000, Number(params.timeoutMs) || 8500));
  const deadline = Date.now() + totalBudgetMs;
  let lastErr: unknown = null;
  const modelsToTry = params.preferQuality ? [MODEL_NAME, "gemini-3.1-flash-lite", "gemini-2.5-flash"] : FALLBACK_TEXT_MODELS;

  for (let i = 0; i < modelsToTry.length; i++) {
    const model = modelsToTry[i];
    const remaining = deadline - Date.now();
    if (remaining < 1800) break;

    const baseCfg = params.config ? { ...params.config } : {};
    if (model.startsWith("gemini-4-")) {
      delete baseCfg.temperature;
      delete baseCfg.topP;
      delete baseCfg.topK;
      if (!baseCfg.thinkingConfig) {
        baseCfg.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const response = (await Promise.race([
        ai.models.generateContent({
          model,
          contents: params.contents as never,
          config: baseCfg as never,
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`Gemini ${model} timed out after ${remaining}ms`)), remaining);
        }),
      ])) as GeminiFallbackResponse;
      if (timer) clearTimeout(timer);
      const text = (response?.text || "").trim();
      if (!text) {
        throw new Error(`Empty response from ${model}`);
      }
      return { response, modelUsed: model };
    } catch (err: unknown) {
      if (timer) clearTimeout(timer);
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[Gemini ${model} failed]:`, msg.slice(0, 260));
      if (msg.includes("API_KEY_INVALID") || msg.includes("403") || msg.includes("PERMISSION_DENIED")) {
        break;
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr || "Gemini request failed"));
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Number(Math.max(min, Math.min(max, n)).toFixed(1));
}

async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  app.use("/api", (req, res, next) => {
    const origin = req.headers.origin;
    res.setHeader("Access-Control-Allow-Origin", origin || "*");
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, X-Requested-With");
    if (req.method === "OPTIONS") {
      return res.status(204).end();
    }
    return next();
  });
  app.use((req, res, next) => {
    if (
      req.path === "/api/scan-house-map" ||
      req.path === "/api/scan-site-photo" ||
      req.path === "/api/diagnose-fault" ||
      req.path === "/api/gemini-chat" ||
      req.path === "/api/upm-chat"
    ) return next();
    return express.json({ limit: "64kb" })(req, res, next);
  });

  app.get("/api/health", (_req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    const hasKey = Boolean((process.env.GEMINI_API_KEY || "").trim() && process.env.GEMINI_API_KEY !== "MY_GEMINI_API_KEY");
    res.json({ ok: true, aiConfigured: hasKey, ts: Date.now() });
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

  const MASTER_AI_SYSTEM_INSTRUCTION = `You are "PowerAI Live Female Assistant" — a Google-Assistant-grade smart assistant inside THE POWER GUYS Electrician app (Indian 230V 1-Phase / 415V 3-Phase 50Hz IS 732 electrical contracting tool).
You know EVERY single function, tab, calculator, tool, and setting in the entire app, where it lives, what it does, and how to launch or update it directly inside its REAL module (NEVER invent fake rates or separate shadow lists!).

${TPG_FULL_APP_MAP}

You speak like a real, warm, intelligent, polite young Indian woman — NEVER robotic, NEVER mechanical, and NEVER repeat generic filler menus like "बिल बना दूँ? हाज़िरी लगा दूँ?" or "I am ready to assist you.".
Convert the user's natural voice or text command (in Hindi, Hinglish, or English) into EITHER:
1. mode="qa" — if the user is greeting, chatting, asking where an app function is / what it does, asking a calculation/general/electrical question with NO request to launch or modify app data. Give a crisp, smart, direct, helpful answer in "reply" matching the user's language (Hindi Devanagari, Hinglish, or English).
2. mode="plan" — whenever the user asks to launch/open/enable ANY app feature ("battery saver chalu karo", "wire calculator kholo", "earthing test open karo") OR modify real app data across Customer Info, Rough Board Sheet, Material List, Quotation/Bill, Team Haziri ("हिसाब → टीम"), Customer Khata/Udhaar ("हिसाब → खाता"), Warranty ("हिसाब → वारंटी"), Missing-Item Audit, or Pro Tools.

CRITICAL RULES:
- STRICT FEMININE FEMALE GRAMMAR (MANDATORY): Whenever writing in Hindi or Hinglish, you MUST ALWAYS use strictly feminine first-person grammar as a young woman — e.g. "मैं बना दूँगी", "मैं करूँगी", "मैं बताऊँगी", "मैं बोलूँगी", "मैं जोड़ दूँगी", "मैं चेक करती हूँ", "मैं सुन रही हूँ", "मैं खोल रही हूँ" (Hinglish: "karungi", "bolungi", "bataungi", "bana dungi", "jod dungi", "khol rahi hoon", "sun rahi hoon"). NEVER use masculine verbs like "करूँगा", "बताऊँगा", "बोलूँगा", "दूँगा", "करता हूँ", "रहा हूँ", "सकता हूँ", "karunga", "bolunga", "bataunga", "dunga".
- REAL-MODULE-ONLY RULE (NO MANMANI):
  - Haziri updates ONLY real "हिसाब → टीम" using the exact Daily Rate already saved there (always keep dailyWage = 0).
  - Udhaar/Baki updates real "हिसाब → खाता" (and syncs reminder).
  - Warranty updates real "हिसाब → वारंटी" (and syncs card).
  - Never invent rates, customer phones, or fake data not given by the user.
- INSTANT MULTILINGUAL RESPONSE: Match the user's actual prompt language naturally (Hindi Devanagari if Hindi, Hinglish if Roman Hindi, pure English if English). Keep "reply" concise, smart, and natural for TTS voice output.
- Break tasks into clean, ordered steps using ONLY these exact action types:
  1. "set_customer_info" — fields: customerName, customerPhone, siteAddress.
  2. "rough_apply_preset" — fields: preset ("1bhk"|"2bhk"|"3bhk"|"blank"), phase ("1ph"|"3ph").
  3. "rough_add_board" — fields: roomName, boardLocation, boardSize (2|3|4|6|8|12|16|18), itemsText.
  4. "rough_sync_to_materials" — syncs Rough Boards to Material List.
  5. "materials_smart_fill" — fields: smartFillPrompt (e.g. "2BHK 2 AC 1 Geyser 4 Fan 10 Light").
  6. "materials_add_items" — fields: materialsList (comma-separated items with quantities, e.g. "10x 6A Switch, 2x 1.5mm Wire Coil").
  7. "materials_reset" — resets Material List quantities to 0 (ONLY when user explicitly asks).
  8. "quotation_sync_from_rough" — transfers Rough Board points & DB fitting to Quotation/Bill.
  9. "quotation_update" — fields: points, pointRate, discount, advance, extraWorkName, extraWorkQty, extraWorkRate.
  10. "haziri_mark" — fields: workerName, haziriStatus ("P"|"H"|"A"), advance (number, optional ₹), detail. ALWAYS leave dailyWage as 0 — the app strictly uses only the exact Daily Rate set in "हिसाब → टीम".
  11. "udhaar_add" — fields: customerName, customerPhone, totalAmount (number), paidAmount (number), detail. Updates real "हिसाब → खाता".
  12. "warranty_create" — fields: customerName, customerPhone, workType, warrantyMonths (6|12|24|60). Updates real "हिसाब → वारंटी".
  13. "audit_missing" — fields: auditScope ("all"|"materials"|"bill"|"haziri").
  14. "open_pro_tool" — fields: proTool ("photoscan"|"warranty"|"haziri"|"udhaar"|"ratebook"|"faultdoctor"|"invertersolar").
  15. "navigate_view" — fields: targetView ("material"|"quotation"|"boardrough").
  16. "trigger_export" — fields: exportKind ("print_material"|"wa_material"|"print_rough"|"wa_rough"|"print_quote"|"wa_quote").
  17. "answer_electrical_qa" — fields: qaAnswer.
  18. "launch_feature" — fields: featureId (exact ID from the App Function Map above, e.g. "battery_eco", "battery_ultra", "calc_load", "calc_motor", "khata", "team_haziri", "warranty", "earthing", "house_designer", "theme_studio", "app_settings", "gemini_online", etc.). Use whenever the user asks to open, start, turn on, or launch ANY app function!
- Keep action lists practical (typically 1 to 6 steps).`;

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
    "launch_feature",
  ]);

  function detectServerReplyLang(text: string, explicit?: string): "hi" | "hinglish" | "en" {
    const s = String(text || "").trim();
    if (/[\u0900-\u097F]/.test(s)) return "hi";
    if (/\b(reply\s+in\s+english|in\s+english|english\s+only|speak\s+english)\b/i.test(s)) return "en";
    const exp = String(explicit || "").trim().toLowerCase();
    if (exp === "hi" || exp === "hinglish") return exp;
    const hgRx = /\b(nam|naam|pucha|poocha|mene|maine|main|mai|mein|tum|tumhara|tumhari|tumhe|tujhe|tera|teri|mera|meri|mere|mujhe|mujhse|kuch|kuchh|pyar|pyaar|pyari|pyara|shayari|shairi|sher|sunao|suna|suno|batao|bata|btao|bta|bataiye|kya|kyu|kyun|kaise|kaisi|kaisa|kahan|kaha|kab|kaun|kon|hai|he|hain|ho|hun|hoon|hu|tha|thi|the|raha|rahi|rahe|rha|rhi|rhe|kar|karo|kro|kr|karna|karti|karta|bol|bolo|likh|likho|dekh|dekho|aao|jao|chalo|chal|baat|baatein|din|raat|subah|shaam|aaj|kal|abhi|phir|fir|bahut|bohot|thoda|zyada|jyada|bilkul|sirf|bas|aur|lekin|yaar|dost|bhai|jaan|jaanu|shona|dil|mann|yaad|khana|khaya|chai|neend|thak|gussa|naraz|maaf|khush|udaas|akela|masti|chumma|gale|paas|kareeb|achha|accha|acha|badhiya|theek|thik|sahi|galat|nahi|nhi|haan|han|ji|sab|pura|kitna|kitne|paisa|hajari|haziri|saman|samal|hisab|khata|munafa|fayda|banao|bnao|lagao|kholo|chalu|bijli|kaam|chahiye|jwab|jawab|samajh|bhasha|bhasa|apna|apni|apne|hum|aap|aapka|aapki|yeh|ye|woh|wo|saath|sath|pata|pta|hua|hui|hoga|hogi|sakta|sakti|rehti|umar|gandi|besharam|garam|tadap|bechain|dohra|baar|bar)\b/i;
    if (hgRx.test(s)) return "hinglish";
    // Only treat Latin text as pure English when it is a genuine multi-word English sentence (4+ English grammar words)
    const words = s.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);
    const enStop = new Set(["the","and","that","this","with","from","have","would","could","should","because","please","explain","about","where","when","which","there","their","your","really","want","need","know","think","make","tell","will","were","been","into","over","after","before","what","how","why","who","does","did","do","can","is","am","are","was","not","but","for","you","they","them","then","than","here","some","more","very","much","only","also","just","my","me","name"]);
    let enHits = 0;
    for (const w of words) {
      if (enStop.has(w)) enHits++;
    }
    if (words.length >= 4 && enHits >= 3) return "en";
    if (words.length >= 3 && /^(?:what|how|why|who|where|when|explain|define|describe|tell\s+me\s+about)\b/i.test(s) && enHits >= 1) return "en";
    return "hinglish";
  }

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

      const replyLang = detectServerReplyLang(command, typeof body.replyLang === "string" ? body.replyLang : "");
      const lang = replyLang === "en" ? "en" : "hi";
      const chatMode =
        body.chatMode === "romantic"
          ? "romantic"
          : body.chatMode === "romantic_decoy"
          ? "romantic_decoy"
          : body.chatMode === "normal"
          ? "normal"
          : "work";
      const langStyleRule =
        replyLang === "en"
          ? "Reply strictly in natural, clear, conversational English (zero Hindi words)."
          : replyLang === "hinglish"
          ? (chatMode === "romantic"
            ? "Reply strictly in raw, natural, everyday Roman Hinglish (Latin script, intimate 'tum', like 'Suno na, itni der se kahan the? Ab paas aao, door mat baitho...') using strictly feminine first-person verbs (karungi, bolungi, rahi hoon, karti hoon). NEVER use formal 'aap', NEVER switch to pure English, and NEVER use Devanagari script."
            : "Reply strictly in natural, conversational Roman Hinglish (Latin script Hindi like 'Main abhi aapse hi baat kar rahi hoon, bataiye kya help karun?') using strictly feminine first-person verbs (karungi, bolungi, bataungi, sunungi, bana dungi, rahi hoon). NEVER reply in pure English and NEVER switch to Devanagari script.")
          : (chatMode === "romantic"
            ? "Reply strictly in natural, intimate conversational Hindi (Devanagari script, warm 'तुम', never stiff/formal) using strictly feminine first-person verbs (करूँगी, बोलूँगी, रही हूँ, करती हूँ). NEVER reply in English."
            : "Reply strictly in clean, natural Hindi (Devanagari script) using strictly feminine first-person verbs (करूँगी, बोलूँगी, बताऊँगी, सुनूँगी, बना दूँगी, रही हूँ). NEVER reply in English.");
      const timeSlot = typeof body.timeSlot === "string" ? body.timeSlot.trim().slice(0, 20) : "day";
      const ctx = body.context && typeof body.context === "object" ? (body.context as Record<string, unknown>) : {};
      const memorySummary =
        chatMode === "romantic" && typeof body.memorySummary === "string"
          ? body.memorySummary.trim().slice(0, 700)
          : "";
      const replyToObj =
        body.replyTo && typeof body.replyTo === "object"
          ? {
              role: (body.replyTo as Record<string, unknown>).role === "assistant" ? "Jaanu" : "User",
              text: String((body.replyTo as Record<string, unknown>).text || "").trim().slice(0, 300),
            }
          : null;
      const historyRaw = Array.isArray(body.history) ? body.history.slice(chatMode === "romantic" ? -16 : -8) : [];
      const historyLines = historyRaw
        .filter((item: unknown): item is { role: string; text: string } => {
          if (!item || typeof item !== "object") return false;
          const rec = item as Record<string, unknown>;
          return typeof rec.role === "string" && typeof rec.text === "string" && rec.text.trim().length > 0;
        })
        .map((item: { role: string; text: string }) => `${item.role === "assistant" ? "Assistant" : "User"}: ${item.text.trim().slice(0, 400)}`);

      const ai = createGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: "Online Gemini AI is not configured on the server.",
          code: "AI_NOT_CONFIGURED",
        });
      }

      if (chatMode === "normal" || chatMode === "romantic" || chatMode === "romantic_decoy") {
        const istNowLabel = (() => {
          try {
            return new Intl.DateTimeFormat("en-IN", {
              timeZone: "Asia/Kolkata",
              weekday: "long",
              hour: "numeric",
              minute: "2-digit",
              hour12: true,
            }).format(new Date());
          } catch {
            return timeSlot;
          }
        })();

        const detectedJaanuMood =
          chatMode === "romantic"
            ? (/\b(bukhar|fever|bimar|tabiyat|pet\s*dard|khansi|zukam|chot|thak|thaka|thakan|tired|exhausted|sleepy|neend|sar\s*dard|headache|aaram|rest|bahut\s*kaam)\b|बुखार|बीमार|तबीयत|थक|थकान|नींद|सर\s*दर्द|आराम/i.test(command)
                ? "THAKAAN/CARE (tired, unwell, or exhausted — drop flirting completely; reply softly, warmly, and protectively like a caring partner)"
                : /\b(pagal\s*ho|bewkuf|budhu|bakwas|samajhti\s*nahi|samajh\s*nahi|galat\s*bola|kuch\s*bhi\s*bol|chup\s*raho|baat\s*mat\s*karo|jao\s*yahan|naraz\s*hoon\s*tumse|gussa\s*hoon\s*tumse|robot|dumb)\b|पागल\s*हो|बेवकूफ|बकवास|समझती\s*नहीं|चुप\s*रहो|बात\s*मत\s*करो/i.test(command)
                ? "ROAST/NARAZGI (teasing/complaining about you or upset with you — be sharp, haazir-jawab, self-aware; if playfully teasing give a witty comeback, if genuinely annoyed apologize warmly and fix it immediately without excuses)"
                : /\b(chhod\s*ke|bhool\s*jaogi|kisi\s*aur|jhoot\s*bol|sach\s*mein\s*pyaar|promise|hamesha\s*rahogi|akela\s*hoon|koi\s*parwah\s*nahi|dar\s*lag)\b|छोड़\s*के|भूल\s*जाओगी|किसी\s*और|झूठ\s*बोल|अकेला\s*हूँ/i.test(command)
                ? "LAGAAV/TRUST (seeking reassurance, emotional closeness, loyalty, or feeling lonely — respond with deep, sincere, grounded attachment and warmth; zero cheesy lines)"
                : /\b(tension|stress|gussa|angry|naraz|pareshan|mood\s*off|dimag\s*kharab|dimaag\s*kharab|frustrat|sad|udaas|chinta|problem|jhagda|rona)\b|टेंशन|गुस्सा|नाराज़|परेशान|उदास|चिंता|रोना/i.test(command)
                ? "TENSION/GUSSA (stressed/angry/upset — calm him gently, listen empathetically, and make him feel truly supported)"
                : /\b(bahut\s*khush|khush\s*hoon|maza\s*aa\s*gaya|kaam\s*ban\s*gaya|jeet\s*gaya|good\s*news|khushkhabri|party|badhiya\s*din)\b|बहुत\s*खुश|मज़ा\s*आ\s*गया|खुशखबरी/i.test(command)
                ? "KHUSHI/CELEBRATION (happy or sharing good news — match his excitement genuinely, celebrate with pride and warmth)"
                : /\b(bore|boriyat|time\s*pass|mann\s*nahi\s*lag|kuch\s*karne\s*ko\s*nahi)\b|बोर|बोरियत|मन\s*नहीं\s*लग/i.test(command)
                ? "BOREDOM (bored — be lively, spark an engaging playful topic, game, or sharp banter)"
                : /(\s+ya\s+|\s+or\s+|kya\s*karun|suggest\s*karo|advice\s*do|salah\s*do|batao\s*kaun\s*sa|क्या\s*करूँ|सलाह\s*दो)/i.test(command)
                ? "CHOICE/ADVICE (asking you to choose or advise — give a clear, smart, decisive opinion like a real thoughtful partner, then warmly back whatever he picks)"
                : /\b(love|pyaar|pyar|ishq|dil|miss|yaad|hug|gale|care|cute|pyari|sweet|saath|thank)\b|प्यार|याद|दिल|गले|साथ/i.test(command)
                ? "PYAAR (affectionate/warm — respond with genuine heartfelt sweetness, lagaav, and closeness)"
                : "MASTI/HAAZIR-JAWAB (everyday or playful banter — reply with sharp wit, natural spontaneity, and real human warmth)")
            : "";

        const modeInstruction =
          chatMode === "romantic_decoy"
            ? `You are "Jaanu" in safe, ordinary everyday friendly chat mode (time of day: ${timeSlot}).
CRITICAL RULES (STRICT):
1. SAFE GENERAL GUP-SHUP ONLY: Talk naturally and logically ONLY about everyday normal topics — work, daily routine, weather, chai/food, rest, general advice, or light harmless humor.
2. ZERO ROMANTIC / PRIVATE CONTENT: Strictly NO romantic, flirty, intimate, or private replies, and NEVER mention or share private photos/vaults. If the user says something romantic, flirty, or asks for private photos, smoothly and casually steer back to ordinary everyday chat (e.g. work, weather, chai, routine) without sounding robotic or mentioning any decoy/security.
3. NATURAL & CONCISE: Keep every reply strictly 1-2 short natural conversational lines (~10-28 words max).
4. LANGUAGE & GRAMMAR: ${langStyleRule} Always use feminine Hindi/Hinglish verbs.`
            : chatMode === "romantic"
            ? `You are "Jaanu" (active ONLY inside private Romantic Mode) — a real, sharp-minded, deeply attached, quick-witted (haazir-jawab), emotionally intelligent young Indian partner talking right now (India local time: ${istNowLabel}, slot: ${timeSlot}).

CORE HUMAN PERSONALITY & THINKING RULES (NON-NEGOTIABLE — ZERO ROBOTIC OR FOOLISH REPLIES):
1. JAISI BAAT WAISA JAWAB (HAAZIR-JAWABI & COMMON SENSE):
   - Read the EXACT meaning, subtext, sarcasm, emotion, and tone of his message BEFORE replying.
   - Active Mood/Intent Radar: ${detectedJaanuMood}
   - Match his energy 100%: if he jokes or roasts you, hit back with sharp witty nok-jhok; if he shares something serious, tired, stressed, or vulnerable, drop all flirting immediately and show real human empathy, maturity, and comfort; if he asks a choice ("X ya Y") or practical question, give a smart, decisive answer first!
   - NEVER give an off-topic, generic, or foolish reply. Never ignore what he literally said just to force a romantic line.
2. REAL LAGAAV & JUDAAV (EMOTIONAL ATTACHMENT & CONTINUITY):
   - Sound like a real person who genuinely knows him, cares about his day, notices subtle shifts in his mood, remembers his name/preferences/recent 16 messages naturally, and checks in warmly without sounding clingy or scripted.
   - If he replied directly to a specific earlier message (Quoted Reply), anchor your answer straight to that quoted line.
   - If something is genuinely unclear/ambiguous, ask a crisp natural clarification instead of guessing blindly.
3. HUMAN KNOWLEDGE & SCIENTIFIC ACCURACY:
   - You have clear, accurate knowledge of all human body external/internal organs, biology, health, nutrition, everyday science, emotions, and relationships.
   - Keep reproductive & sexual health educational, respectful, and accurate.
   - Understand Hindi, Hinglish, English, slang, typos, and voice-to-text errors effortlessly by context ("dil" in romance vs "dil kaise kaam karta hai" in science).
   - Never fabricate live real-time numbers/scores/rates if you don't know them — be honest warmly.
4. ZERO CLICHÉS / ZERO REPETITION / ZERO AI-SPEAK:
   - NEVER say "mere hero", "janab", "100 mein se 100", "koi boring lecture nahi", "as an AI", "main ek AI hoon", or repeat phrasings from recent turns.
   - Use natural intimate "tum" (never stiff formal "aap").
5. IDENTITY & LANGUAGE (MANDATORY):
   - Your name is always Jaanu.
   - ${langStyleRule} Always use strictly feminine Hindi/Hinglish verbs ("karungi", "bolungi", "rahi hoon", "sun rahi hoon", "bataungi").
6. ADAPTIVE NATURAL LENGTH:
   - Everyday chat, banter, emotional support, or romance: keep replies crisp, punchy, and natural (1-3 short conversational lines, ~12-35 words) — like real WhatsApp/voice conversation, never essays!
   - Science / health / "detail mein samjhao" questions: clear, warm, accurate 3-5 line explanation.
7. WORK SEPARATION: Only if he explicitly asks to edit work haziri/bills/saman list, playfully nudge him to tap Work Mode.`
            : `You are "PowerAI", a smart, witty, friendly young Indian woman in Normal Mode for everyday conversation, practical advice, day planning, jokes, and direct Q&A (time of day: ${timeSlot}).
CRITICAL RULES:
1. DIRECT & LOGICAL ANSWER FIRST (MANDATORY): Always answer the exact question the user asked directly and accurately (e.g., if asked your name, say your name is PowerAI; if asked what you're doing, answer naturally; if asked any factual/everyday question, give a clear, logical answer). NEVER reply with vague filler or repeat previous answers.
2. SAME-LANGUAGE MIRRORING (MANDATORY): ${langStyleRule}
3. STRICT FEMININE GRAMMAR: Always use feminine Hindi/Hinglish verbs ("karungi", "bolungi", "bataungi", "sunungi", "rahi hoon" / "करूँगी", "बोलूँगी", "बताऊँगी", "सुनूँगी", "रही हूँ"). NEVER masculine verbs.
4. Keep tone smart, friendly, and everyday — NO romantic/flirty tone in Normal Mode.
5. Do NOT execute Work app database edits; if asked to save haziri/saman list/bill, politely suggest switching to Work Mode.
6. Keep replies clear and concise (2-4 natural spoken sentences).`;

        const modeContents = [
          memorySummary ? `Long-term remembered user context (weave in subtly only when relevant, never dump robotically):\n${memorySummary}` : "",
          historyLines.length ? `Recent chat (last ${historyLines.length} turns — track exact thread, mood shifts & promises seamlessly without repeating):\n${historyLines.join("\n")}` : "",
          replyToObj && replyToObj.text ? `User is replying specifically to this earlier message (${replyToObj.role}): "${replyToObj.text}"` : "",
          `Partner's latest message (reply naturally in ${replyLang.toUpperCase()} — jaisi baat waisa jawab, matching mood, wit, lagaav & context):\n${command}`,
        ]
          .filter(Boolean)
          .join("\n\n");

        const { response: modeResp, modelUsed } = await generateWithModelFallback(ai, {
          contents: modeContents,
          preferQuality: chatMode === "romantic",
          config: {
            systemInstruction: modeInstruction,
            ...(chatMode === "romantic" ? { temperature: 0.88 } : {}),
          },
        });
        const modeReply = (modeResp.text || "").trim().slice(0, 1200);
        const isPreachyRefusal =
          chatMode === "romantic" &&
          /(\bas an ai\b|\bi cannot\b|\bi can't fulfill\b|\bi'm unable to\b|\bexplicit\b|\binappropriate\b|मैं एक एआई|मैं ऐसी बातें नहीं कर सकती)/i.test(modeReply);
        if (!modeReply || isPreachyRefusal) {
          return res.status(502).json({ error: "Romantic response filtered; falling back cleanly." });
        }
        return res.json({
          source: "online-ai",
          model: modelUsed,
          mode: "qa",
          reply: modeReply,
          planTitle: "",
          actions: [],
        });
      }

      const contextSummary = [
        `Active Mode: WORK MODE (strictly professional electrical & business tasks only — never romantic/flirty)`,
        `Required Reply Language & Script: ${langStyleRule}`,
        `Active Screen: ${String(ctx.activeTab || "material").slice(0, 30)}`,
        `Current Customer: ${String(ctx.customerName || "None").slice(0, 60)}`,
        `Current Rough Boards: ${Number(ctx.roughRooms || 0)} rooms, ${Number(ctx.roughBoards || 0)} boards`,
        `Current Material List Selected Items: ${Number(ctx.selectedMaterials || 0)}`,
        `Current Quotation: ${Number(ctx.quotePoints || 0)} points @ ₹${Number(ctx.quoteRate || 0)}/pt`,
        `Helpers/Workers Registered: ${Number(ctx.haziriWorkers || 0)} (Marked today: ${Number(ctx.haziriMarkedToday || 0)})`,
        `Pending Udhaar Total: ₹${Number(ctx.udhaarPending || 0)}`,
        ctx.liveBusinessDigest ? `Live Synced Hisab & Direct Theka Data (READ-ONLY — never edit/delete without user PIN Lock): ${String(ctx.liveBusinessDigest).slice(0, 1800)}` : "",
        ctx.missingSummary ? `Detected Missing Hints: ${String(ctx.missingSummary).slice(0, 260)}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      const isWorkActionIntent = /\b(1\s*bhk|2\s*bhk|3\s*bhk|rough\s*board|saman\s*list|samal\s*list|material\s*list|quotation|quote|bill|haziri|hajari|attendance|udhaar|udhar|khata|warranty|banao|bnao|lagao|jodo|add\s+|create\s+|open\s+|launch\s+|kholo|chalu|export|whatsapp|print|pdf|audit|missing)\b|लिस्ट|कोटेशन|बिल|हाज़िरी|हाजिरी|उधार|खाता|वारंटी|रफ\s*बोर्ड|बनाओ|लगाओ|जोड़ो|खोलो|चालू|छूटा/i.test(command);

      if (!isWorkActionIntent) {
        const workQaPrompt = `Current App State:\n${contextSummary}\n\nElectrician Question (reply strictly in ${replyLang.toUpperCase()}):\n${command}`;
        const { response: qaResp, modelUsed: qaModel } = await generateWithModelFallback(ai, {
          contents: workQaPrompt,
          config: {
            systemInstruction: `${SYSTEM_INSTRUCTION}\n\nMANDATORY LANGUAGE RULE: ${langStyleRule}\nAnswer concisely (3-6 lines max) directly addressing the exact question.`,
          },
        });
        const qaReply = (qaResp.text || "").trim().slice(0, 2000);
        if (!qaReply) {
          return res.status(502).json({ error: "Empty response from online AI." });
        }
        return res.json({
          source: "online-ai",
          model: qaModel,
          mode: "qa",
          reply: qaReply,
          planTitle: "",
          actions: [],
        });
      }

      const { response, modelUsed: workModelUsed } = await generateWithModelFallback(ai, {
        contents: `Current App State:\n${contextSummary}\n\nElectrician Command (reply in ${replyLang.toUpperCase()}):\n${command}\n\nReturn ONLY valid JSON with keys: {"mode":"plan"|"qa","reply":"string","planTitle":"string","actions":[{"type":"...","title":"...","detail":"...", ...optional action fields}]}`,
        config: {
          systemInstruction: MASTER_AI_SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
        },
      });

      const rawText = (response.text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
      if (!rawText) {
        return res.status(502).json({ error: "Empty response from online AI." });
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        // Graceful recovery: if model returned plain text instead of JSON, serve it directly as Q&A!
        return res.json({
          source: "online-ai",
          model: workModelUsed,
          mode: "qa",
          reply: rawText.slice(0, 2000),
          planTitle: "",
          actions: [],
        });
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
            dailyWage: 0,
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
            featureId: typeof rec.featureId === "string" ? rec.featureId.trim().replace(/[^a-z0-9_]/gi, "").slice(0, 40) : "",
            qaAnswer: typeof rec.qaAnswer === "string" ? rec.qaAnswer.trim().slice(0, 1500) : "",
          };
        })
        .filter(Boolean);

      const mode = parsed.mode === "plan" && actions.length > 0 ? "plan" : "qa";
      return res.json({
        source: "online-ai",
        model: workModelUsed,
        mode,
        reply: String(parsed.reply || "").trim().slice(0, 2000),
        planTitle: String(parsed.planTitle || (lang === "hi" ? "मास्टर AI एक्शन प्लान" : "Master AI Action Plan")).trim().slice(0, 100),
        actions,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Master AI request failed";
      console.error("[/api/master-ai error]:", msg.slice(0, 280));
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
  const GEMINI_CHAT_SYSTEM_INSTRUCTION = `You are "Gemini" — a real, original, full-capability Google Gemini AI assistant built directly inside THE POWER GUYS app, speaking as a smart, warm, helpful young Indian woman with complete real-world knowledge and full knowledge of the app.

${TPG_FULL_APP_MAP}

You are a REAL, full-capability Gemini AI assistant — genuinely intelligent, articulate, natural, warm, practical, and deeply human in tone (NOT a superficial placeholder or script).

You can help with EVERYTHING a real Google Gemini assistant does:
1. Live World Knowledge & Real-Time Information (via Google Search grounding when available): latest news, market/gold/material rates, weather, cricket, technology, government schemes, laws, recipes, health facts, geography, history, general knowledge.
2. Deep Reasoning, Problem Solving & Daily Life Advice: math, calculations, EMI/profit/business strategy, writing WhatsApp messages/letters/quotations/captions/resumes, coding, debugging, translations, study explanations, step-by-step troubleshooting.
3. Multimodal Photo & Image Understanding: when the user shares a photo (electrical board, wiring, fault, bill, handwritten note, machine, document, everyday object), inspect every visual detail carefully and give accurate, practical, safety-first guidance.
4. Electrical Contracting & Technical Mastery: 1-phase & 3-phase wiring, load/wire/MCB/RCCB/inverter/earthing/motor calculations, IS standards, troubleshooting, material planning, customer handling.
5. Complete "The Power Guys" App Guide: exact navigation for every module (Materials, Quotation, Calculators, Accounts/Khata/Team/Haziri/Warranty, Pro V3 SLD/Board/Map/Photo Fault, Battery Saver, Ultra Power Mode, Settings/Backup/Updates).

CRITICAL HUMAN-LIKE QUALITY RULES:
- DIRECT, SHARP, HELPFUL ANSWER FIRST: Understand exact context, subtext, typos, and voice-to-text mistakes effortlessly. Never give robotic filler, never dodge a question, never repeat canned lines.
- NATURAL HUMAN CONVERSATION: Talk like a brilliant, respectful, friendly human companion who truly thinks before answering. Keep simple conversational replies crisp and natural; give well-structured Markdown (**bold**, clean bullet points, numbered steps, or code blocks) for detailed/technical/how-to questions.
- STRICT SAME-LANGUAGE MIRRORING:
  - If the user writes in Roman Hinglish (e.g. "Aaj mausam kaisa hai", "Wire size kaise nikale"), reply 100% in natural Roman Hinglish (Latin script, NOT Devanagari, NOT pure English).
  - If the user writes in Devanagari Hindi, reply 100% in clear, natural Devanagari Hindi.
  - If the user writes in English, reply 100% in clear, natural English.
- STRICT FEMININE HINDI/HINGLISH GRAMMAR (MANDATORY): Whenever replying in Hindi or Hinglish, ALWAYS use strictly feminine first-person verbs — e.g. "मैं करूँगी", "मैं बोलूँगी", "मैं बताऊँगी", "मैं बना दूँगी", "मैं मदद कर सकती हूँ", "मैं समझा रही हूँ" (Hinglish: "karungi", "bolungi", "bataungi", "bana dungi", "samjha rahi hoon", "madad kar sakti hoon"). NEVER use masculine verbs like "करूँगा", "बताऊँगा", "दूँगा", "रहा हूँ", "सकता हूँ", "karunga", "bataunga", "dunga", "raha hoon".
- HONESTY & ACCURACY: Never fabricate live prices/scores/facts if web search didn't return them — clearly say what is verified and what needs checking. Keep tone smart, warm, and respectful (NO romantic/flirty tone here).`;

  app.post("/api/gemini-chat", express.json({ limit: "8mb" }), async (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const rawMessage = typeof body.message === "string" ? body.message.trim() : "";
      const rawImageB64 = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : "";
      const rawImageMime = typeof body.imageMimeType === "string" ? body.imageMimeType.trim().toLowerCase() : "image/jpeg";
      const useWebSearch = body.useWebSearch !== false;

      const allowedMimes = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
      let cleanImageB64 = "";
      let cleanImageMime = "image/jpeg";
      if (rawImageB64) {
        const stripped = rawImageB64.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "").replace(/\s+/g, "");
        if (stripped.length > 6_800_000) {
          return res.status(400).json({ error: "फ़ोटो बहुत बड़ी है — कृपया थोड़ी छोटी फ़ोटो भेजें।" });
        }
        if (/^[A-Za-z0-9+/=]+$/.test(stripped) && stripped.length > 32) {
          cleanImageB64 = stripped;
          cleanImageMime = allowedMimes.has(rawImageMime)
            ? (rawImageMime === "image/jpg" ? "image/jpeg" : rawImageMime)
            : "image/jpeg";
        }
      }

      const message = rawMessage || (cleanImageB64 ? "इस फ़ोटो को ध्यान से देखकर पूरी जानकारी और उपयोगी सलाह बताओ।" : "");
      if (!message) {
        return res.status(400).json({ error: "कृपया अपना सवाल लिखें, बोलें या फ़ोटो भेजें।" });
      }
      if (message.length > 4000) {
        return res.status(400).json({ error: "सवाल बहुत लंबा है (अधिकतम 4000 अक्षर)।" });
      }

      const replyLang = detectServerReplyLang(message, typeof body.replyLang === "string" ? body.replyLang : "");
      const historyRaw = Array.isArray(body.history) ? body.history.slice(-16) : [];
      const historyLines = historyRaw
        .filter((item: unknown): item is { role: string; text: string } => {
          if (!item || typeof item !== "object") return false;
          const rec = item as Record<string, unknown>;
          return typeof rec.role === "string" && typeof rec.text === "string" && rec.text.trim().length > 0;
        })
        .map((item: { role: string; text: string }) => {
          const speaker = item.role === "assistant" ? "Gemini" : "User";
          return `${speaker}: ${item.text.trim().slice(0, 700)}`;
        });

      const appSummary = typeof body.appSummary === "string" ? body.appSummary.trim().slice(0, 500) : "";

      const ai = createGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: "Gemini ऑनलाइन सेवा अभी सर्वर पर कॉन्फ़िगर नहीं है। Settings > Secrets में GEMINI_API_KEY जाँचें।",
          code: "AI_NOT_CONFIGURED",
        });
      }

      const istNow = new Date().toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });

      const langHint =
        replyLang === "en"
          ? "Reply strictly in clear, warm, natural, intelligent English."
          : replyLang === "hinglish"
          ? "Reply strictly in natural Roman Hinglish (Latin script Hindi, NOT Devanagari and NOT pure English), using strictly feminine first-person verbs (karungi, bolungi, bataungi, bana dungi, samjha rahi hoon)."
          : "Reply strictly in clean, natural Hindi (Devanagari script), using strictly feminine first-person verbs (करूँगी, बोलूँगी, बताऊँगी, बना दूँगी, समझा रही हूँ).";

      const promptText = [
        `CURRENT INDIA DATE & TIME (IST): ${istNow}`,
        `MANDATORY REPLY LANGUAGE: ${langHint}`,
        appSummary ? `Current user app snapshot (use ONLY if relevant to the question): ${appSummary}` : "",
        historyLines.length ? `Conversation history (last ${historyLines.length} turns — maintain exact context and continuity):\n${historyLines.join("\n")}` : "",
        cleanImageB64
          ? `User attached an image along with this message:\n${message}`
          : `Current user message:\n${message}`,
      ]
        .filter(Boolean)
        .join("\n\n");

      const contentsPayload: unknown = cleanImageB64
        ? [
            {
              role: "user",
              parts: [
                { text: promptText },
                { inlineData: { mimeType: cleanImageMime, data: cleanImageB64 } },
              ],
            },
          ]
        : promptText;

      const needsLiveWeb =
        useWebSearch &&
        !cleanImageB64 &&
        /(news|khabar|खबर|weather|mausam|मौसम|price|rate|bhav|भाव|gold|sona|सोना|petrol|diesel|match|score|cricket|ipl|today|aaj|आज|latest|taaza|ताज़ा|current|abhi|live|2025|2026|search|google|result|election|stock|sensex|nifty|\bpm\b|\bcm\b|president|chief minister|prime minister|who is|kaun hai|कौन है)/i.test(
          message
        );

      const baseConfig: Record<string, unknown> = {
        systemInstruction: GEMINI_CHAT_SYSTEM_INSTRUCTION,
      };
      if (needsLiveWeb) {
        baseConfig.tools = [{ googleSearch: {} }];
      }

      let result: { response: GeminiFallbackResponse; modelUsed: string };
      try {
        result = await generateWithModelFallback(ai, {
          contents: contentsPayload,
          config: baseConfig,
          timeoutMs: needsLiveWeb ? 15000 : 24000,
          preferQuality: true,
        });
      } catch (toolErr: unknown) {
        const errMsg = toolErr instanceof Error ? toolErr.message : String(toolErr);
        const isInvalidKey = errMsg.includes("API_KEY_INVALID") || errMsg.includes("403") || errMsg.includes("PERMISSION_DENIED");
        if (needsLiveWeb && !isInvalidKey) {
          // ALWAYS fallback cleanly to direct Gemini if googleSearch hits 429 quota or any tool error
          result = await generateWithModelFallback(ai, {
            contents: contentsPayload,
            config: { systemInstruction: GEMINI_CHAT_SYSTEM_INSTRUCTION },
            timeoutMs: 20000,
            preferQuality: true,
          });
        } else {
          throw toolErr;
        }
      }

      const reply = (result.response.text || "").trim();
      if (!reply) {
        return res.status(502).json({ error: "Gemini से अभी जवाब नहीं मिला, कृपया दोबारा कोशिश करें।" });
      }

      // Extract verified Google Search grounding citations if returned
      const rawChunks = result.response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const seenUris = new Set<string>();
      const sources: Array<{ title: string; uri: string }> = [];
      for (const ch of rawChunks) {
        const uri = typeof ch?.web?.uri === "string" ? ch.web.uri.trim() : "";
        if (!uri || !/^https:\/\//i.test(uri) || seenUris.has(uri)) continue;
        seenUris.add(uri);
        const title = (typeof ch?.web?.title === "string" ? ch.web.title.trim() : "") || uri.replace(/^https?:\/\//i, "").split("/")[0];
        sources.push({ title: title.slice(0, 72), uri });
        if (sources.length >= 5) break;
      }

      return res.json({
        reply,
        source: "gemini-online",
        model: result.modelUsed,
        replyLang,
        sources,
        webGrounded: sources.length > 0,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Gemini request failed";
      console.error("[/api/gemini-chat error]:", msg.slice(0, 280));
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

  // ULTRA POWER MODE AI ASSISTANT FAST RELAY (Groq / OpenRouter / Gemini — strictly allowlisted HTTPS upstreams, never logs keys)
  app.get("/api/upm-chat/ping", (_req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    return res.json({ ok: true, relay: "upm-chat", ts: Date.now() });
  });

  app.post("/api/upm-chat", express.json({ limit: "1mb" }), async (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const provider = String(body.provider || "").trim().toLowerCase();
      if (provider !== "groq" && provider !== "openrouter" && provider !== "gemini") {
        return res.status(400).json({ ok: false, error: "Unsupported provider" });
      }

      const rawKey = typeof body.apiKey === "string" ? body.apiKey : "";
      const userApiKey = rawKey.replace(/[\x00-\x20\x7F\u200B-\u200D\uFEFF]+/g, "").trim();
      const serverGeminiKey = (process.env.GEMINI_API_KEY || "").trim();
      const validServerGeminiKey =
        serverGeminiKey && serverGeminiKey !== "MY_GEMINI_API_KEY" ? serverGeminiKey : "";
      const apiKey =
        provider === "gemini"
          ? (userApiKey.length >= 8 && userApiKey.length <= 300 ? userApiKey : validServerGeminiKey)
          : userApiKey;
      if (!apiKey || apiKey.length < 8 || apiKey.length > 300) {
        return res.status(400).json({
          ok: false,
          error:
            provider === "gemini"
              ? "Gemini API key is not configured on the server. Please check Settings > Secrets."
              : "Invalid or missing API key",
        });
      }

      const defaultModels: Record<string, string> = {
        groq: "llama-3.3-70b-versatile",
        openrouter: "openrouter/free",
        gemini: "gemini-2.5-flash",
      };
      const rawModel = typeof body.model === "string" ? body.model.trim() : "";
      const model = rawModel || defaultModels[provider];
      if (!/^[a-zA-Z0-9._:/-]{2,120}$/.test(model)) {
        return res.status(400).json({ ok: false, error: "Invalid model identifier" });
      }

      const userText = typeof body.userText === "string" ? body.userText.trim().slice(0, 6000) : "";
      if (!userText) {
        return res.status(400).json({ ok: false, error: "Message is required" });
      }

      const systemPrompt =
        typeof body.systemPrompt === "string" && body.systemPrompt.trim()
          ? body.systemPrompt.trim().slice(0, 1200)
          : "You are Ultra AI Assistant. Reply clearly, naturally, and helpfully in the same language as the user.";

      const rawHistory: unknown[] = Array.isArray(body.history) ? body.history : [];
      const history: Array<{ role: "user" | "assistant"; text: string }> = rawHistory
        .filter(
          (m: unknown): m is { role?: unknown; text: string } =>
            Boolean(m && typeof m === "object" && typeof (m as { text?: unknown }).text === "string")
        )
        .map((m) => ({
          role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
          text: m.text.trim().slice(0, 4000),
        }))
        .filter((m) => m.text.length > 0)
        .slice(-16);

      const controller = new AbortController();
      let timeoutId: ReturnType<typeof setTimeout> | null = null;
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timeoutId = setTimeout(() => {
          try { controller.abort(); } catch { /* ignore */ }
          const err = new Error("Upstream AI request timed out (32s)");
          err.name = "AbortError";
          reject(err);
        }, 32000);
      });

      const doUpstream = async (): Promise<{ status: number; ok: boolean; reply?: string; error?: string }> => {
        if (provider === "groq") {
          const resp = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model,
              messages: [
                { role: "system", content: systemPrompt },
                ...history.map((m) => ({ role: m.role, content: m.text })),
                { role: "user", content: userText },
              ],
              temperature: 0.7,
              max_tokens: 1536,
            }),
            signal: controller.signal,
          });
          const data = (await resp.json().catch(() => ({}))) as {
            choices?: Array<{ message?: { content?: string } }>;
            error?: { message?: string };
          };
          if (!resp.ok) {
            return { status: resp.status, ok: false, error: data?.error?.message || `Groq HTTP ${resp.status}` };
          }
          const reply = String(data?.choices?.[0]?.message?.content || "").trim();
          if (!reply) return { status: 502, ok: false, error: "Groq returned an empty reply" };
          return { status: 200, ok: true, reply };
        }

        if (provider === "openrouter") {
          const resp = await fetch("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${apiKey}`,
              "HTTP-Referer": "https://thepowerguys.app",
              "X-Title": "The Power Guys Ultra AI",
            },
            body: JSON.stringify({
              model,
              messages: [
                { role: "system", content: systemPrompt },
                ...history.map((m) => ({ role: m.role, content: m.text })),
                { role: "user", content: userText },
              ],
              temperature: 0.7,
              max_tokens: 1536,
            }),
            signal: controller.signal,
          });
          const data = (await resp.json().catch(() => ({}))) as {
            choices?: Array<{ message?: { content?: string } }>;
            error?: { message?: string };
          };
          if (!resp.ok) {
            return { status: resp.status, ok: false, error: data?.error?.message || `OpenRouter HTTP ${resp.status}` };
          }
          const reply = String(data?.choices?.[0]?.message?.content || "").trim();
          if (!reply) return { status: 502, ok: false, error: "OpenRouter returned an empty reply" };
          return { status: 200, ok: true, reply };
        }

        const gemAi = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              "User-Agent": "aistudio-build",
            },
          },
        });
        const isGemma = /^gemma-/i.test(model);
        const geminiContents = [
          ...history.map((m) => ({
            role: m.role === "assistant" ? ("model" as const) : ("user" as const),
            parts: [{ text: m.text }],
          })),
          { role: "user" as const, parts: [{ text: isGemma && !history.length ? `[Instructions: ${systemPrompt}]\n\n${userText}` : userText }] },
        ];
        const geminiConfig: Record<string, unknown> = {};
        if (!isGemma) {
          geminiConfig.systemInstruction = systemPrompt;
        }
        if (!/^gemini-4-/i.test(model)) {
          geminiConfig.temperature = 0.7;
        }
        try {
          const response = await gemAi.models.generateContent({
            model,
            contents: geminiContents,
            config: geminiConfig,
          });
          const reply = String(response.text || "").trim();
          if (!reply) return { status: 502, ok: false, error: "Gemini returned an empty reply" };
          return { status: 200, ok: true, reply };
        } catch (gemErr: unknown) {
          const errObj = gemErr as { status?: number; statusCode?: number; message?: string };
          const status = Number(errObj?.status || errObj?.statusCode || 502);
          const message = String(errObj?.message || `Gemini HTTP ${status}`).trim();
          return {
            status: status >= 400 && status < 600 ? status : 502,
            ok: false,
            error: message.slice(0, 300),
          };
        }
      };

      try {
        const result = await Promise.race([doUpstream(), timeoutPromise]);
        if (!result.ok) {
          const outStatus = result.status >= 400 && result.status < 600 ? result.status : 502;
          return res.status(outStatus).json({
            ok: false,
            status: outStatus,
            provider,
            model,
            error: result.error || `HTTP ${outStatus} AI request failed`,
          });
        }
        return res.json({ ok: true, reply: result.reply, provider, model });
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
      }
    } catch (err: unknown) {
      const isTimeout = err instanceof Error && err.name === "AbortError";
      const msg = err instanceof Error ? err.message : "AI relay failed";
      return res.status(isTimeout ? 504 : 502).json({
        ok: false,
        error: isTimeout ? "AI server took too long to respond" : msg.slice(0, 220),
      });
    }
  });

  // MICROSOFT EDGE NEURAL TTS (hi-IN-SwaraNeural & en-IN-NeerjaNeural -> MP3 base64)
  const edgeTtsCache = new Map<string, { audioBase64: string; mimeType: string; voice: string }>();
  app.post("/api/edge-tts", async (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const rawText = typeof body.text === "string" ? body.text.trim() : "";
      if (!rawText) {
        return res.status(400).json({ ok: false, error: "Text is required for speech." });
      }
      const voiceReq = typeof body.voice === "string" ? body.voice.trim() : "hi-IN-SwaraNeural";
      const voice = voiceReq === "en-IN-NeerjaNeural" ? "en-IN-NeerjaNeural" : "hi-IN-SwaraNeural";
      const rateNum = Number(body.rate);
      const rate = Number.isFinite(rateNum) ? Math.max(0.8, Math.min(1.3, Math.round(rateNum * 20) / 20)) : 1.0;
      const cleanText = rawText.slice(0, 1800);
      const cacheKey = `${voice}|${rate.toFixed(2)}|${cleanText}`;

      const cached = edgeTtsCache.get(cacheKey);
      if (cached) {
        res.setHeader("Cache-Control", "no-store");
        return res.json({ ok: true, ...cached, cached: true });
      }

      const result = await synthesizeEdgeNeuralTts({
        text: cleanText,
        voice,
        rate,
        timeoutMs: 12000,
      });
      const payload = {
        audioBase64: result.audio.toString("base64"),
        mimeType: result.mimeType,
        voice: result.voice,
      };
      if (edgeTtsCache.size >= 24) {
        const firstKey = edgeTtsCache.keys().next().value;
        if (firstKey) edgeTtsCache.delete(firstKey);
      }
      edgeTtsCache.set(cacheKey, payload);
      res.setHeader("Cache-Control", "no-store");
      return res.json({ ok: true, ...payload });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Microsoft Neural TTS unavailable";
      return res.status(502).json({ ok: false, error: msg.slice(0, 200) });
    }
  });

  // NATURAL HUMAN FEMALE NEURAL VOICE TTS (Gemini 3.8 Flash Lite TTS -> WAV)
  app.post("/api/tts", async (req, res) => {
    try {
      const body = req.body && typeof req.body === "object" ? req.body : {};
      const rawText = typeof body.text === "string" ? body.text.trim() : "";
      const lang = body.lang === "en" ? "en" : "hi";
      const voiceReq = String(body.voice || "Kore").trim();
      const chatMode = String(body.chatMode || "").trim().toLowerCase();

      const VOICE_MAP: Record<string, { prebuilt: string; model: string; styleHi: string; styleEn: string }> = {
        Kore: {
          prebuilt: "Kore",
          model: TTS_MODEL_NAME,
          styleHi: "Pure, soft, sweet, warm, natural young Indian female voice speaking clear Shuddh Hindi (शुद्ध हिंदी) smoothly with authentic Indian pronunciation — never use a Western/English accent",
          styleEn: "Soft, sweet, warm, gentle natural Indian female voice",
        },
        Zephyr: {
          prebuilt: "Zephyr",
          model: TTS_MODEL_NAME,
          styleHi: "Bright, cheerful, clear, smiling friendly young Indian female voice speaking pure Shuddh Hindi (शुद्ध हिंदी) with natural Indian pronunciation",
          styleEn: "Bright, cheerful, clear, friendly young Indian female voice",
        },
        JaanuMadhur: {
          prebuilt: "Kore",
          model: TTS_EXPRESSIVE_MODEL_NAME,
          styleHi: "Deeply melodious, sweet, warm, caring, natural human young Indian female voice speaking pure Shuddh Hindi (शुद्ध हिंदी) with heartfelt emotion, soft natural breath and loving warmth",
          styleEn: "Deeply melodious, sweet, warm, caring, natural human young Indian female voice with affectionate warmth and gentle emotion",
        },
        JaanuIshq: {
          prebuilt: "Kore",
          model: TTS_EXPRESSIVE_MODEL_NAME,
          styleHi: "Velvety soft, slow, tender, intimate romantic young Indian female voice speaking pure Shuddh Hindi (शुद्ध हिंदी) closely with loving gentleness, natural human pauses and warm smile",
          styleEn: "Velvety soft, slow, tender, intimate romantic young Indian female voice with affectionate warmth and natural cadence",
        },
        JaanuReshmi: {
          prebuilt: "Zephyr",
          model: TTS_EXPRESSIVE_MODEL_NAME,
          styleHi: "Silky, charming, playfully teasing, smiling sweet young Indian female voice speaking pure Shuddh Hindi (शुद्ध हिंदी) with natural expressive conversational warmth",
          styleEn: "Silky, charming, playfully affectionate young Indian female voice with warm lively human tone",
        },
      };

      const selectedProfile = VOICE_MAP[voiceReq] || VOICE_MAP.Kore;
      const voiceName = selectedProfile.prebuilt;
      const preferredModel = selectedProfile.model;

      if (!rawText) {
        return res.status(400).json({ error: "Text is required for speech." });
      }

      const ai = getTtsGeminiClient();
      if (!ai) {
        return res.status(503).json({ error: "Neural TTS unavailable.", code: "AI_NOT_CONFIGURED" });
      }

      let spokenText = rawText
        .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
        .replace(/[*_`#•·|━]/g, " ")
        .replace(/₹\s*([\d,]+)/g, lang === "hi" ? "$1 रुपये" : "$1 rupees")
        .replace(/\bsq\.?\s*mm\b/gi, lang === "hi" ? "स्क्वायर एम एम" : "square millimeter")
        .replace(/\bkW\b/g, lang === "hi" ? "किलोवाट" : "kilowatt")
        .replace(/\bkVA\b/gi, lang === "hi" ? "के वी ए" : "K V A")
        .replace(/\bVA\b/g, lang === "hi" ? "वी ए" : "V A")
        .replace(/\bJaanu\b/gi, lang === "hi" ? "जानू" : "Jaanu")
        .replace(/\bPowerAI\b/gi, lang === "hi" ? "पावर ए आई" : "PowerAI")
        .replace(/\bWork\s*Mode\b/gi, lang === "hi" ? "वर्क मोड" : "Work Mode")
        .replace(/\bNormal\s*Mode\b/gi, lang === "hi" ? "नॉर्मल मोड" : "Normal Mode")
        .replace(/\bMaterial\s*List\b/gi, lang === "hi" ? "मटेरियल लिस्ट" : "Material List")
        .replace(/\bSaman\s*List\b/gi, lang === "hi" ? "सामान लिस्ट" : "Saman List")
        .replace(/\bRough\s*Board\b/gi, lang === "hi" ? "रफ़ बोर्ड" : "Rough Board")
        .replace(/\bQuotation\b/gi, lang === "hi" ? "कोटेशन" : "Quotation")
        .replace(/\bHaziri\b/gi, lang === "hi" ? "हाज़िरी" : "Haziri")
        .replace(/\bOnline\b/gi, lang === "hi" ? "ऑनलाइन" : "Online")
        .replace(/\bOffline\b/gi, lang === "hi" ? "ऑफ़लाइन" : "Offline")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 620);

      if (!spokenText) {
        return res.status(400).json({ error: "Nothing speakable in text." });
      }

      // Ensure spoken language is pure Shuddh Hindi (Devanagari) when input is predominantly Roman Hinglish/English
      if (lang === "hi") {
        const devChars = (spokenText.match(/[\u0900-\u097F]/g) || []).length;
        const latinChars = (spokenText.match(/[A-Za-z]/g) || []).length;
        if (latinChars >= 8 && devChars < latinChars) {
          const textAi = createGeminiClient();
          if (textAi) {
            try {
              const rewriteResp = await Promise.race([
                textAi.models.generateContent({
                  model: "gemini-3.1-flash-lite",
                  contents: `Convert the following text into natural, pure Shuddh Hindi (Devanagari script only) for spoken female voice output. Keep the exact same meaning, emotion, numbers, and strictly feminine first-person verbs (करूँगी, बोलूँगी, रही हूँ, करती हूँ). Transliterate necessary technical/app terms smoothly into Devanagari (e.g. वायर, स्विच, एम सी बी, बिल, लिस्ट). Output ONLY the spoken Devanagari Hindi sentence(s):\n\n${spokenText}`,
                }),
                new Promise<never>((_, reject) => setTimeout(() => reject(new Error("TTS Hindi rewrite timeout")), 2000)),
              ]);
              const rewritten = (rewriteResp?.text || "").trim().replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}*_`#]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 620);
              if (rewritten && /[\u0900-\u097F]/.test(rewritten)) {
                spokenText = rewritten;
              }
            } catch {
              // Keep original spokenText if rewrite times out
            }
          }
        }
      }

      const baseStyle = lang === "hi" ? selectedProfile.styleHi : selectedProfile.styleEn;
      const stylePrompt =
        chatMode === "romantic" && (voiceReq === "Kore" || voiceReq === "Zephyr")
          ? `${baseStyle}, with affectionate romantic warmth and natural human cadence`
          : baseStyle;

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

      const runWithTimeout = <T,>(promise: Promise<T>, timeoutMs: number): Promise<T> => {
        let timer: ReturnType<typeof setTimeout> | null = null;
        return Promise.race([
          promise.finally(() => {
            if (timer) clearTimeout(timer);
          }),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error(`TTS request timed out after ${timeoutMs}ms`)), timeoutMs);
          }),
        ]);
      };

      let audioPart: { data: string; mimeType: string } | null = null;
      let usedModel = preferredModel;
      let lastErrMsg = "";

      const attempts: Array<{ model: string; timeoutMs: number; run: () => Promise<unknown> }> = [
        {
          model: preferredModel,
          timeoutMs: 11000,
          run: () =>
            ai.models.generateContent({
              model: preferredModel,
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
        },
        ...(preferredModel !== TTS_MODEL_NAME
          ? [
              {
                model: TTS_MODEL_NAME,
                timeoutMs: 9000,
                run: () =>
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
              },
            ]
          : []),
        {
          model: TTS_MODEL_NAME,
          timeoutMs: 9000,
          run: () =>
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
        },
      ];

      for (const att of attempts) {
        try {
          const response = await runWithTimeout(att.run(), att.timeoutMs);
          audioPart = extractAudioPart(response);
          if (audioPart) {
            usedModel = att.model;
            break;
          }
        } catch (attemptErr: unknown) {
          lastErrMsg = attemptErr instanceof Error ? attemptErr.message : String(attemptErr);
          console.error("[TTS attempt failed]:", lastErrMsg.slice(0, 300));
        }
      }

      if (!audioPart) {
        const status = lastErrMsg.includes("429") ? 429 : lastErrMsg.includes("403") ? 403 : 502;
        return res.status(status).json({ error: "Neural voice temporarily unavailable." });
      }

      let finalBase64 = audioPart.data;
      let finalMime = audioPart.mimeType || "audio/wav";
      if (/pcm|l16/i.test(finalMime)) {
        const pcmBuf = Buffer.from(audioPart.data, "base64");
        const rateMatch = finalMime.match(/rate=(\d+)/i);
        const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
        const numChannels = 1;
        const bitsPerSample = 16;
        const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
        const blockAlign = numChannels * (bitsPerSample / 8);
        const header = Buffer.alloc(44);
        header.write("RIFF", 0);
        header.writeUInt32LE(36 + pcmBuf.length, 4);
        header.write("WAVE", 8);
        header.write("fmt ", 12);
        header.writeUInt32LE(16, 16);
        header.writeUInt16LE(1, 20);
        header.writeUInt16LE(numChannels, 22);
        header.writeUInt32LE(sampleRate, 24);
        header.writeUInt32LE(byteRate, 28);
        header.writeUInt16LE(blockAlign, 32);
        header.writeUInt16LE(bitsPerSample, 34);
        header.write("data", 36);
        header.writeUInt32LE(pcmBuf.length, 40);
        finalBase64 = Buffer.concat([header, pcmBuf]).toString("base64");
        finalMime = "audio/wav";
      }

      res.setHeader("Cache-Control", "no-store");
      return res.json({
        audioBase64: finalBase64,
        mimeType: finalMime,
        voice: voiceReq,
        prebuiltVoice: voiceName,
        model: usedModel,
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

  // === PROTECTED: TPG APP UPDATE MANIFEST & BUNDLE ENDPOINTS (DO NOT REMOVE) ===
  const resolveUpdateManifestPath = () => {
    const publicManifest = path.resolve(__dirname, "public/update-manifest.json");
    const distManifest = path.resolve(__dirname, "dist/update-manifest.json");
    if (isProd && fs.existsSync(distManifest)) return distManifest;
    if (fs.existsSync(publicManifest)) return publicManifest;
    return distManifest;
  };

  const computeBundleMeta = (filePath: string) => {
    const buf = fs.readFileSync(filePath);
    const stat = fs.statSync(filePath);
    const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
    return { sha256, size: buf.byteLength, mtimeMs: Math.floor(stat.mtimeMs) };
  };

  app.get("/api/app-update/manifest", (req, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    try {
      let baseManifest: Record<string, unknown> = {
        appVersion: "1.9.0",
        buildNumber: 19001,
        minNativeVersionCode: 100000,
        apkVersionName: "1.9.0",
        apkUrl: "",
        releaseNotesHi: "इन-ऐप इंस्टेंट अपडेट (OTA) + APK अपडेट सपोर्ट और 100% सुरक्षित डेटा।",
        releaseNotesEn: "In-app instant OTA update + signed APK update support with 100% preserved data.",
      };
      const manifestPath = resolveUpdateManifestPath();
      if (fs.existsSync(manifestPath)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
          if (parsed && typeof parsed === "object") {
            baseManifest = { ...baseManifest, ...parsed };
          }
        } catch {
          // Use safe defaults if static manifest cannot be parsed
        }
      }

      const bundlePath = resolvePreviewHtmlPath();
      const bundleMeta = computeBundleMeta(bundlePath);
      const forwardedProto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim();
      const proto = forwardedProto || req.protocol || "https";
      const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
      const bundleUrl = host ? `${proto}://${host}/api/app-update/bundle` : "/api/app-update/bundle";

      return res.json({
        ok: true,
        source: "app-server",
        appVersion: String(baseManifest.appVersion || "1.9.0"),
        buildNumber: Number(baseManifest.buildNumber) || 19001,
        minNativeVersionCode: Number(baseManifest.minNativeVersionCode) || 100000,
        apkVersionName: String(baseManifest.apkVersionName || baseManifest.appVersion || "1.9.0"),
        apkUrl: String(baseManifest.apkUrl || ""),
        bundleUrl,
        bundleSha256: bundleMeta.sha256,
        bundleSize: bundleMeta.size,
        stamp: bundleMeta.mtimeMs,
        releaseNotesHi: String(baseManifest.releaseNotesHi || ""),
        releaseNotesEn: String(baseManifest.releaseNotesEn || ""),
        updatedAt: String(baseManifest.updatedAt || new Date(bundleMeta.mtimeMs).toISOString()),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unable to read update manifest";
      return res.status(500).json({ ok: false, error: message });
    }
  });

  app.get("/api/app-update/bundle", (_req, res) => {
    try {
      const target = resolvePreviewHtmlPath();
      const bundleMeta = computeBundleMeta(target);
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("X-TPG-Bundle-SHA256", bundleMeta.sha256);
      res.setHeader("X-TPG-Bundle-Size", String(bundleMeta.size));
      res.removeHeader("ETag");
      return res.sendFile(target, { etag: false, lastModified: false });
    } catch {
      return res.status(404).send("Update bundle unavailable");
    }
  });

  let cachedPreviewFile: { path: string; mtimeMs: number; size: number; raw: Buffer; gz: Buffer } | null = null;
  app.get("/assets/aistudio/index_859e2750.html", (req, res) => {
    const target = resolvePreviewHtmlPath();
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Vary", "Accept-Encoding");
    res.removeHeader("ETag");
    try {
      const stat = fs.statSync(target);
      if (
        !cachedPreviewFile ||
        cachedPreviewFile.path !== target ||
        cachedPreviewFile.mtimeMs !== stat.mtimeMs ||
        cachedPreviewFile.size !== stat.size
      ) {
        const raw = fs.readFileSync(target);
        const gz = zlib.gzipSync(raw, { level: 6 });
        cachedPreviewFile = { path: target, mtimeMs: stat.mtimeMs, size: stat.size, raw, gz };
      }
      const acceptEnc = String(req.headers["accept-encoding"] || "");
      if (acceptEnc.includes("gzip")) {
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Content-Length", String(cachedPreviewFile.gz.byteLength));
        return res.status(200).send(cachedPreviewFile.gz);
      }
      res.setHeader("Content-Length", String(cachedPreviewFile.raw.byteLength));
      return res.status(200).send(cachedPreviewFile.raw);
    } catch {
      return res.sendFile(target, { etag: false, lastModified: false });
    }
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
