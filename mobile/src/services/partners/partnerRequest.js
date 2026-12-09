export const PARTNER_TIMEOUT_MS = 10000;

export class PartnerError extends Error {
  constructor({ partner, code, status = 0 }) {
    super(partnerMessage(partner, code));
    this.name = "PartnerError";
    this.partner = partner;
    this.code = code;
    this.status = status;
  }
}

export function partnerMessage(partner, code) {
  if (code === "TIMEOUT") return `Data ${partner} tidak tersedia: server mereka terlalu lama merespons.`;
  if (code === "RATE_LIMITED") return `Data ${partner} tidak tersedia sementara: terlalu banyak permintaan. Coba lagi sebentar lagi.`;
  if (code === "NETWORK_ERROR") return `Data ${partner} tidak tersedia: server mereka tidak dapat dihubungi.`;
  if (code === "UNAVAILABLE") return `Data ${partner} tidak tersedia: server mereka sedang tidak aktif.`;
  if (code === "DEPENDENCY_ERROR") return `Data ${partner} tidak tersedia: layanan pendukung di server mereka sedang bermasalah. Coba lagi nanti.`;
  if (code === "INVALID_REQUEST") return `${partner} menolak permintaan ini. Periksa kembali isian lalu coba lagi.`;
  return `Data ${partner} tidak tersedia: respons server mereka tidak dikenali.`;
}

function codeFromStatus(status) {
  if (status === 429) return "RATE_LIMITED";
  if (status === 400 || status === 422) return "INVALID_REQUEST";
  if (status >= 500) return "UNAVAILABLE";
  return "BAD_RESPONSE";
}

export async function partnerRequest(partner, url, { method = "GET", body, headers = {}, timeoutMs = PARTNER_TIMEOUT_MS, fetchImpl = fetch } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res;
  try {
    res = await fetchImpl(url, {
      method,
      headers: {
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new PartnerError({ partner, code: controller.signal.aborted ? "TIMEOUT" : "NETWORK_ERROR" });
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text().catch(() => "");
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = undefined;
  }

  if (!res.ok) throw new PartnerError({ partner, code: codeFromStatus(res.status), status: res.status });
  if (data === undefined || data === null || typeof data !== "object") {
    throw new PartnerError({ partner, code: "BAD_RESPONSE", status: res.status });
  }
  return data;
}
