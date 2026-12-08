import https from "node:https";
import crypto from "node:crypto";

const BASE_HOST = "speech.platform.bing.com";
const BASE_PATH = "/consumer/speech/synthesize/readaloud/edge/v1";
const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const CHROMIUM_FULL_VERSION = "143.0.3650.75";
const CHROMIUM_MAJOR_VERSION = "143";
const SEC_MS_GEC_VERSION = `2-${CHROMIUM_FULL_VERSION}`;
const WIN_EPOCH_SEC = 11644473600n;

const SHA256_INITIAL = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
];

const SHA256_STATE = [
  0xfd9fbea2, 0x91243ce7, 0xbe499094, 0xcd2e1e0a,
  0x6c006f49, 0x04bd35ab, 0xfeb0a7e4, 0x03effbd2,
];

const SHA256_SCHEDULE = [
  0xeb24bf9e, 0x1558691f, 0xa0c09ee2, 0x0cfa32ba,
  0xa622ee8c, 0xd1dd9491, 0xc0dd25a0, 0xf9e70ab6,
  0xf0c31573, 0x7058ce4e, 0x7188e606, 0x00e5ab33,
  0xd258b060, 0x72766564,
];

const SHA256_ROUND_CONSTANTS = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

const SHA256_ADJUSTMENT = 0xc9dc06a7;
const SHA256_BLOCK_CONSTANTS = [
  ...SHA256_ROUND_CONSTANTS.slice(0, 14),
  SHA256_ADJUSTMENT,
  ...SHA256_ROUND_CONSTANTS.slice(15),
];
const SHA256_SIGMA0_ADJUSTMENT = 0x059c0b80;
const SHA256_SIGMA1_ADJUSTMENT = 0x000b92c0;

const CS64_COEFFICIENTS: ReadonlyArray<[number, number]> = [
  [0xe82e91b1, 0xb32700d0],
  [0x44de24c6, 0x88dff51d],
  [0x3beb65bc, 0x29514038],
  [0xc89c5933, 0xb328cbdf],
  [0x8d1ec211, 0xd405b4d5],
  [0x314ef5d5, 0x26e55f3c],
  [0xe92491b1, 0x607801c6],
  [0xf0a5b9d5, 0x82b2c1fb],
  [0x06064cf3, 0xfa51a3da],
  [0xda79fa60, 0x207cc464],
  [0xbed20560, 0x3c3c74f3],
  [0x89f9c9f8, 0xd2d14b61],
  [0x35fa38c6, 0xbb04a2c1],
  [0xcb49e3c6, 0xc5626167],
];

const CS64_FACTOR = 0x82893933;
const CS64_ADJUSTMENT0 = 0xf2f90b1a;
const CS64_ADJUSTMENT1 = 0x0b1a0000;

let clockSkewSeconds = 0;

function rotr32(v: number, n: number): number {
  return ((v >>> n) | (v << (32 - n))) >>> 0;
}

function rol16(v: number): number {
  return (((v << 16) | (v >>> 16)) >>> 0);
}

function sigma0(v: number): number {
  return (rotr32(v, 7) ^ rotr32(v, 18) ^ (v >>> 3)) >>> 0;
}

function sigma1(v: number): number {
  return (rotr32(v, 17) ^ rotr32(v, 19) ^ (v >>> 10)) >>> 0;
}

function expandSha256Schedule(words: number[], firstWord = 16): void {
  for (let i = firstWord; i < 64; i++) {
    const val = (sigma1(words[i - 2]) + words[i - 7] + sigma0(words[i - 15]) + words[i - 16]) >>> 0;
    words.push(val);
  }
}

function sha256Rounds(state: number[], words: number[], firstRound = 0): number[] {
  let [a, b, c, d, e, f, g, h] = state;
  const constants = firstRound === 14 ? SHA256_BLOCK_CONSTANTS : SHA256_ROUND_CONSTANTS;
  for (let i = firstRound; i < 64; i++) {
    const s1 = (rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25)) >>> 0;
    const ch = (g ^ (e & (f ^ g))) >>> 0;
    const t1 = (h + s1 + ch + constants[i] + words[i]) >>> 0;
    const s0 = (rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22)) >>> 0;
    const maj = ((a & b) | (c & (a | b))) >>> 0;
    const t2 = (s0 + maj) >>> 0;
    h = g;
    g = f;
    f = e;
    e = (d + t1) >>> 0;
    d = c;
    c = b;
    b = a;
    a = (t1 + t2) >>> 0;
  }
  return [a, b, c, d, e, f, g, h];
}

function sha256Init(salt: Buffer): number[] {
  const words = new Array<number>(14).fill(0);
  words.push(((salt[0] << 16) | (salt[1] << 8) | salt[2]) >>> 0);
  words.push(salt.readUInt32BE(3));
  for (let i = 16; i < 30; i++) {
    let value = SHA256_SCHEDULE[i - 16];
    if (i - 2 >= 14) {
      const s1 = sigma1(words[i - 2]);
      value = (value + (i === 16 ? ((s1 ^ SHA256_SIGMA1_ADJUSTMENT) >>> 0) : s1)) >>> 0;
    }
    if (i - 7 >= 14) {
      value = (value + words[i - 7]) >>> 0;
    }
    if (i - 15 >= 14) {
      const s0 = sigma0(words[i - 15]);
      value = (value + (i === 29 ? ((s0 ^ SHA256_SIGMA0_ADJUSTMENT) >>> 0) : s0)) >>> 0;
    }
    words.push(value >>> 0);
  }
  const w30 = (
    sigma1(words[28]) +
    words[23] +
    sigma0(words[15]) +
    words[14] +
    SHA256_ADJUSTMENT -
    SHA256_ROUND_CONSTANTS[14]
  ) >>> 0;
  words.push(w30);
  expandSha256Schedule(words, 31);
  const working = sha256Rounds(SHA256_STATE, words, 14);
  return SHA256_INITIAL.map((x, idx) => (x + working[idx]) >>> 0);
}

function customSha256Digest(data: Buffer): Buffer {
  const totalLength = 57 + data.length;
  const tail = data.subarray(7);
  const zeroPadLen = (((55 - totalLength) % 64) + 64) % 64;
  const lenBuf = Buffer.alloc(8);
  lenBuf.writeBigUInt64BE(BigInt(totalLength) * 8n, 0);
  const padded = Buffer.concat([tail, Buffer.from([0x80]), Buffer.alloc(zeroPadLen), lenBuf]);

  let state = sha256Init(data.subarray(0, 7));
  for (let offset = 0; offset < padded.length; offset += 64) {
    const words: number[] = [];
    for (let j = 0; j < 16; j++) {
      words.push(padded.readUInt32BE(offset + j * 4));
    }
    expandSha256Schedule(words, 16);
    const working = sha256Rounds(state, words, 0);
    state = state.map((x, idx) => (x + working[idx]) >>> 0);
  }
  const out = Buffer.alloc(32);
  for (let i = 0; i < 8; i++) out.writeUInt32BE(state[i] >>> 0, i * 4);
  return out;
}

function wordsLe4Even(data: Buffer): number[] {
  const padLen = (4 - (data.length % 4)) % 4;
  const padded = padLen ? Buffer.concat([data, Buffer.alloc(padLen)]) : data;
  const words: number[] = [];
  for (let i = 0; i < padded.length; i += 4) {
    words.push(padded.readUInt32LE(i));
  }
  if (words.length % 2 === 1) words.push(0);
  return words;
}

function cs64Digest(data: Buffer, digest: Buffer): [number, number] {
  const keyA = (digest.readUInt32LE(0) | 1) >>> 0;
  const keyB = (digest.readUInt32LE(4) | 1) >>> 0;
  const factorA = Math.imul(keyA, CS64_FACTOR) >>> 0;
  const factorB = Math.imul(keyB, CS64_FACTOR) >>> 0;

  const terms: number[] = CS64_COEFFICIENTS.map(
    ([coeff], idx) => Math.imul(coeff, idx % 2 === 0 ? factorA : factorB) >>> 0
  );
  const offsets: number[] = CS64_COEFFICIENTS.map(([, off]) => off >>> 0);

  const prefixed = Buffer.concat([Buffer.from([0]), data]);
  const leWords = wordsLe4Even(prefixed);
  for (let idx = 0; idx < leWords.length; idx++) {
    const word = leWords[idx];
    let term = Math.imul(word, idx % 2 === 0 ? keyA : keyB) >>> 0;
    let offset = Math.imul(rol16(word), idx % 2 === 0 ? 0xef0569fb : 0xc31713db) >>> 0;
    if (idx === 0) {
      term = (term + (Math.imul(CS64_ADJUSTMENT0, factorA) >>> 0)) >>> 0;
      offset = (offset + CS64_ADJUSTMENT1) >>> 0;
    }
    terms.push(term >>> 0);
    offsets.push(offset >>> 0);
  }

  let swapAcc = 0;
  let swapLast = 0;
  let state = 0;
  let acc = 0;
  for (let i = 0; i < terms.length; i += 2) {
    const x = terms[i];
    const y = terms[i + 1];

    let t = rol16((offsets[i] + x) >>> 0);
    let q = Math.imul(t, 0x76f50f34) >>> 0;
    swapAcc = (swapAcc + ((Math.imul(rol16(q), 0xc3efea97) + q) >>> 0)) >>> 0;

    t = rol16((offsets[i + 1] + y) >>> 0);
    q = Math.imul(t, 0x1881ce3c) >>> 0;
    swapLast = (Math.imul(rol16(q), 0x35bd1ec9) + q) >>> 0;
    swapAcc = (swapAcc + swapLast) >>> 0;

    state = (Math.imul(state, keyA) + x) >>> 0;
    state = Math.imul(rol16(state), 0xcf98b111) >>> 0;
    state = Math.imul(rol16(state), 0x87085b9f) >>> 0;
    state = Math.imul(rol16(state), 0x12ceb96d) >>> 0;
    state = Math.imul(rol16(state), 0x257e1d83) >>> 0;
    acc = (acc + state) >>> 0;

    t = (Math.imul(state, keyB) + y) >>> 0;
    t = Math.imul(rol16(t), 0xa27416f5) >>> 0;
    t = Math.imul(rol16(t), 0xd38396ff) >>> 0;
    state = Math.imul(rol16(Math.imul(rol16(t), 0x7c932b89) >>> 0), 0xbfa49f69) >>> 0;
    acc = (acc + state) >>> 0;
  }
  return [(swapLast ^ state) >>> 0, (swapAcc ^ acc) >>> 0];
}

function generateSecMsGecV2(): string {
  const unixSec = BigInt(Math.floor(Date.now() / 1000 + clockSkewSeconds));
  let ticks = unixSec + WIN_EPOCH_SEC;
  ticks -= ticks % 300n;
  ticks *= 10000000n;
  const data = Buffer.from(`${ticks.toString()}${TRUSTED_CLIENT_TOKEN}`, "ascii");
  const digest = customSha256Digest(data);
  const [csA, csB] = cs64Digest(data, digest);
  const csBuf = Buffer.alloc(8);
  csBuf.writeUInt32LE(csA >>> 0, 0);
  csBuf.writeUInt32LE(csB >>> 0, 4);
  return `${csBuf.toString("hex").toUpperCase()}-${digest.toString("hex").toUpperCase()}`;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function buildMaskedWsTextFrame(text: string): Buffer {
  const payload = Buffer.from(text, "utf8");
  const len = payload.length;
  const mask = crypto.randomBytes(4);
  let header: Buffer;
  if (len < 126) {
    header = Buffer.alloc(6);
    header[0] = 0x81;
    header[1] = 0x80 | len;
    mask.copy(header, 2);
  } else if (len < 65536) {
    header = Buffer.alloc(8);
    header[0] = 0x81;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
    mask.copy(header, 4);
  } else {
    header = Buffer.alloc(14);
    header[0] = 0x81;
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
    mask.copy(header, 10);
  }
  const masked = Buffer.alloc(len);
  for (let i = 0; i < len; i++) {
    masked[i] = payload[i] ^ mask[i & 3];
  }
  return Buffer.concat([header, masked]);
}

function buildMaskedWsPongFrame(payload: Buffer): Buffer {
  const mask = crypto.randomBytes(4);
  const len = Math.min(125, payload.length);
  const header = Buffer.alloc(6);
  header[0] = 0x8a;
  header[1] = 0x80 | len;
  mask.copy(header, 2);
  const masked = Buffer.alloc(len);
  for (let i = 0; i < len; i++) masked[i] = payload[i] ^ mask[i & 3];
  return Buffer.concat([header, masked]);
}

const ALLOWED_VOICES: ReadonlySet<string> = new Set([
  "hi-IN-SwaraNeural",
  "en-IN-NeerjaNeural",
]);

function synthesizeOnce(
  text: string,
  voice: string,
  ratePct: number,
  timeoutMs: number
): Promise<{ ok: true; audio: Buffer } | { ok: false; status: number; serverDate?: string; error: string }> {
  return new Promise((resolve) => {
    const connId = crypto.randomUUID().replace(/-/g, "");
    const secMsGec = generateSecMsGecV2();
    const muid = crypto.randomBytes(16).toString("hex").toUpperCase();
    const wsKey = crypto.randomBytes(16).toString("base64");
    const path = `${BASE_PATH}?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&ConnectionId=${connId}&Sec-MS-GEC=${secMsGec}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}`;

    let settled = false;
    const finish = (
      val: { ok: true; audio: Buffer } | { ok: false; status: number; serverDate?: string; error: string }
    ) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };

    const req = https.request({
      hostname: BASE_HOST,
      port: 443,
      path,
      method: "GET",
      headers: {
        Upgrade: "websocket",
        Connection: "Upgrade",
        "Sec-WebSocket-Key": wsKey,
        "Sec-WebSocket-Version": "13",
        Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
        "User-Agent": `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROMIUM_MAJOR_VERSION}.0.0.0 Safari/537.36 Edg/${CHROMIUM_MAJOR_VERSION}.0.0.0`,
        "Accept-Encoding": "gzip, deflate, br",
        "Accept-Language": "en-US,en;q=0.9",
        Pragma: "no-cache",
        "Cache-Control": "no-cache",
        Cookie: `muid=${muid};`,
      },
    });

    const timer = setTimeout(() => {
      try { req.destroy(); } catch { /* ignore */ }
      finish({ ok: false, status: 504, error: "Microsoft Neural TTS timed out" });
    }, timeoutMs);

    req.on("response", (res) => {
      const status = res.statusCode || 502;
      const serverDate = typeof res.headers.date === "string" ? res.headers.date : undefined;
      res.resume();
      finish({ ok: false, status, serverDate, error: `Edge TTS handshake HTTP ${status}` });
    });

    req.on("error", (err) => {
      finish({ ok: false, status: 502, error: err.message || "Edge TTS network error" });
    });

    req.on("upgrade", (_res, socket, head) => {
      const audioChunks: Buffer[] = [];
      let pending: Buffer = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
      let fragOpcode = 0;
      let fragBuffers: Buffer[] = [];

      const safeClose = () => {
        try { socket.end(); socket.destroy(); } catch { /* ignore */ }
      };

      const handleMessage = (opcode: number, data: Buffer) => {
        if (opcode === 0x01) {
          const txt = data.toString("utf8");
          if (txt.includes("Path:turn.end")) {
            safeClose();
            if (audioChunks.length > 0) {
              finish({ ok: true, audio: Buffer.concat(audioChunks) });
            } else {
              finish({ ok: false, status: 502, error: "Edge TTS returned empty audio" });
            }
          }
        } else if (opcode === 0x02) {
          if (data.length >= 2) {
            const headerLen = data.readUInt16BE(0);
            const audioStart = 2 + headerLen;
            if (audioStart < data.length) {
              const headerTxt = data.subarray(2, audioStart).toString("utf8");
              if (headerTxt.includes("Path:audio")) {
                audioChunks.push(data.subarray(audioStart));
              }
            }
          }
        } else if (opcode === 0x08) {
          safeClose();
          if (audioChunks.length > 0) {
            finish({ ok: true, audio: Buffer.concat(audioChunks) });
          } else {
            finish({ ok: false, status: 502, error: "Edge TTS closed before audio completed" });
          }
        } else if (opcode === 0x09) {
          try { socket.write(buildMaskedWsPongFrame(data)); } catch { /* ignore */ }
        }
      };

      const drainFrames = () => {
        while (pending.length >= 2) {
          const b0 = pending[0];
          const b1 = pending[1];
          const fin = (b0 & 0x80) !== 0;
          const opcode = b0 & 0x0f;
          const masked = (b1 & 0x80) !== 0;
          let payloadLen = b1 & 0x7f;
          let offset = 2;

          if (payloadLen === 126) {
            if (pending.length < 4) return;
            payloadLen = pending.readUInt16BE(2);
            offset = 4;
          } else if (payloadLen === 127) {
            if (pending.length < 10) return;
            const bigLen = pending.readBigUInt64BE(2);
            if (bigLen > 10_000_000n) {
              safeClose();
              finish({ ok: false, status: 502, error: "Oversized WS frame" });
              return;
            }
            payloadLen = Number(bigLen);
            offset = 10;
          }

          const maskLen = masked ? 4 : 0;
          if (pending.length < offset + maskLen + payloadLen) return;

          let payload = pending.subarray(offset + maskLen, offset + maskLen + payloadLen);
          if (masked) {
            const maskKey = pending.subarray(offset, offset + 4);
            const unmasked = Buffer.alloc(payloadLen);
            for (let i = 0; i < payloadLen; i++) unmasked[i] = payload[i] ^ maskKey[i & 3];
            payload = unmasked;
          }
          pending = pending.subarray(offset + maskLen + payloadLen);

          if (opcode >= 0x08) {
            handleMessage(opcode, payload);
          } else if (opcode !== 0x00) {
            if (fin) {
              handleMessage(opcode, payload);
            } else {
              fragOpcode = opcode;
              fragBuffers = [Buffer.from(payload)];
            }
          } else if (fragOpcode !== 0) {
            fragBuffers.push(Buffer.from(payload));
            if (fin) {
              const combined = Buffer.concat(fragBuffers);
              const op = fragOpcode;
              fragOpcode = 0;
              fragBuffers = [];
              handleMessage(op, combined);
            }
          }
        }
      };

      socket.on("data", (chunk: Buffer) => {
        pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
        drainFrames();
      });
      socket.on("error", (err) => {
        safeClose();
        finish({ ok: false, status: 502, error: err.message || "Edge TTS socket error" });
      });
      socket.on("close", () => {
        if (!settled) {
          if (audioChunks.length > 0) {
            finish({ ok: true, audio: Buffer.concat(audioChunks) });
          } else {
            finish({ ok: false, status: 502, error: "Edge TTS socket closed early" });
          }
        }
      });

      const ts = new Date().toUTCString();
      const configMsg =
        `X-Timestamp:${ts}\r\n` +
        `Content-Type:application/json; charset=utf-8\r\n` +
        `Path:speech.config\r\n\r\n` +
        `{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"false"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n`;

      const safeRateStr = `${ratePct >= 0 ? "+" : ""}${Math.round(ratePct)}%`;
      const langTag = voice.startsWith("en-IN") ? "en-IN" : "hi-IN";
      const reqId = crypto.randomUUID().replace(/-/g, "");
      const ssml =
        `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${langTag}'>` +
        `<voice name='${voice}'>` +
        `<prosody pitch='+0Hz' rate='${safeRateStr}' volume='+0%'>${escapeXml(text)}</prosody>` +
        `</voice></speak>`;
      const ssmlMsg =
        `X-RequestId:${reqId}\r\n` +
        `Content-Type:application/ssml+xml\r\n` +
        `X-Timestamp:${ts}Z\r\n` +
        `Path:ssml\r\n\r\n` +
        ssml;

      try {
        socket.write(buildMaskedWsTextFrame(configMsg));
        socket.write(buildMaskedWsTextFrame(ssmlMsg));
      } catch (err) {
        safeClose();
        finish({ ok: false, status: 502, error: (err as Error).message || "Edge TTS write error" });
      }
      if (pending.length) drainFrames();
    });

    req.end();
  });
}

export async function synthesizeEdgeNeuralTts(params: {
  text: string;
  voice: string;
  rate?: number;
  timeoutMs?: number;
}): Promise<{ audio: Buffer; mimeType: string; voice: string }> {
  const cleanText = String(params.text || "").trim().slice(0, 1800);
  if (!cleanText) {
    throw new Error("Text is required for Microsoft Neural TTS");
  }
  const voice = ALLOWED_VOICES.has(params.voice) ? params.voice : "hi-IN-SwaraNeural";
  const rateNum = typeof params.rate === "number" && Number.isFinite(params.rate)
    ? Math.max(0.8, Math.min(1.3, params.rate))
    : 1.0;
  const ratePct = Math.round((rateNum - 1.0) * 100);
  const timeoutMs = params.timeoutMs || 14000;

  let res = await synthesizeOnce(cleanText, voice, ratePct, timeoutMs);
  if (!res.ok && res.status === 403 && res.serverDate) {
    const parsedMs = Date.parse(res.serverDate);
    if (Number.isFinite(parsedMs)) {
      const serverSec = Math.floor(parsedMs / 1000);
      const localSec = Math.floor(Date.now() / 1000);
      clockSkewSeconds = serverSec - localSec;
      res = await synthesizeOnce(cleanText, voice, ratePct, timeoutMs);
    }
  }
  if (!res.ok) {
    throw new Error(res.error);
  }
  return {
    audio: res.audio,
    mimeType: "audio/mpeg",
    voice,
  };
}
