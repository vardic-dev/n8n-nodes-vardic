import { createHmac, timingSafeEqual } from 'crypto';

export const TOLERANCE_SECONDS = 300;

export type SignatureResult = { ok: true } | { ok: false; reason: string };

// Header format: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">, key = the account webhook secret.
export function verifySignature(
	rawBody: Buffer | string | undefined,
	header: string | string[] | undefined,
	secret: string | undefined,
	nowSeconds: number = Math.floor(Date.now() / 1000),
): SignatureResult {
	if (!secret) return { ok: false, reason: 'no webhook secret' };
	if (rawBody === undefined || rawBody === null) return { ok: false, reason: 'no raw body' };
	if (typeof header !== 'string' || header === '') return { ok: false, reason: 'missing signature' };

	let t: string | undefined;
	const candidates: string[] = [];
	for (const part of header.split(',')) {
		const i = part.indexOf('=');
		if (i < 1) continue;
		const k = part.slice(0, i).trim();
		const v = part.slice(i + 1).trim();
		if (k === 't') t = v;
		else if (k === 'v1') candidates.push(v);
	}
	if (!t || !/^\d{1,12}$/.test(t) || candidates.length === 0) {
		return { ok: false, reason: 'malformed signature' };
	}
	if (Math.abs(nowSeconds - Number(t)) > TOLERANCE_SECONDS) {
		return { ok: false, reason: 'timestamp outside tolerance' };
	}

	const body = typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : rawBody;
	const expected = createHmac('sha256', secret)
		.update(Buffer.concat([Buffer.from(`${t}.`, 'utf8'), body]))
		.digest();

	for (const c of candidates) {
		if (!/^[0-9a-fA-F]{64}$/.test(c)) continue;
		if (timingSafeEqual(expected, Buffer.from(c, 'hex'))) return { ok: true };
	}
	return { ok: false, reason: 'signature mismatch' };
}
