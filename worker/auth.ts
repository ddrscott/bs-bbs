/**
 * Auth module — shared auth.ljs.app integration (ported from surge)
 */

interface SessionPayload {
  email: string;
  userId: string;
  scopes: string[];
  gravatarHash: string;
  exp: number;
  iat: number;
  iss: string;
}

export async function verifySessionToken(
  token: string,
  secret: string,
): Promise<SessionPayload | null> {
  try {
    const decoded: { data: string; sig: string } = JSON.parse(atob(token));
    const { data, sig } = decoded;
    const payload: SessionPayload = JSON.parse(data);

    if (payload.exp < Date.now()) return null;
    if (payload.iss !== "auth.ljs.app") return null;

    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );

    const sigBytes = new Uint8Array(
      sig.match(/.{2}/g)!.map((byte: string) => parseInt(byte, 16)),
    );
    const valid = await crypto.subtle.verify("HMAC", key, sigBytes, encoder.encode(data));

    return valid ? payload : null;
  } catch {
    return null;
  }
}

export function getCookie(request: Request, name: string): string | null {
  const header = request.headers.get("Cookie");
  if (!header) return null;
  const match = header.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]!) : null;
}

export function getOrigin(request: Request, devOrigin?: string): string {
  if (devOrigin) return devOrigin;
  const host = request.headers.get("host") || "bbs.ljs.app";
  const protocol = host.startsWith("localhost") ? "http" : "https";
  return `${protocol}://${host}`;
}
