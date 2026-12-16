import { createHmac, timingSafeEqual } from 'node:crypto';
import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
} from 'n8n-workflow';

export const DEFAULT_BASE_URL = 'https://api.spanne.dev';
export const SIGNATURE_TOLERANCE_SECONDS = 300;
export const MAX_SEEN_DELIVERIES = 500;

export function normalizeBaseUrl(raw: unknown): string {
	const value = typeof raw === 'string' ? raw.trim() : '';
	return (value || DEFAULT_BASE_URL).replace(/\/+$/, '');
}

/**
 * Verifies a Spanne webhook request against its raw body bytes:
 * header `Spanne-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">`,
 * within a 5-minute timestamp window, using constant-time comparison.
 */
export function verifySpanneSignature(
	rawBody: Buffer | string,
	header: string | undefined,
	secret: string,
	nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
	if (!header || !secret) return false;
	let timestamp: number | null = null;
	const signatures: string[] = [];

	for (const part of header.split(',')) {
		const eq = part.indexOf('=');
		if (eq === -1) continue;
		const key = part.slice(0, eq).trim();
		const value = part.slice(eq + 1).trim();
		if (key === 't' && /^\d+$/.test(value)) {
			timestamp = Number(value);
		} else if (key === 'v1' && value.length > 0) {
			signatures.push(value);
		}
	}

	if (timestamp === null || signatures.length === 0) return false;
	if (Math.abs(nowSeconds - timestamp) > SIGNATURE_TOLERANCE_SECONDS) return false;

	const bodyBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, 'utf8');
	const expected = Buffer.from(
		createHmac('sha256', secret).update(`${timestamp}.`).update(bodyBuffer).digest('hex'),
		'utf8',
	);

	return signatures.some((sig) => {
		const actual = Buffer.from(sig, 'utf8');
		return actual.length === expected.length && timingSafeEqual(actual, expected);
	});
}

export function parseList(raw: string | undefined): string[] {
	if (!raw) return [];
	return raw
		.split(/[\n,]+/)
		.map((s) => s.trim())
		.filter((s) => s.length > 0);
}

export function headerValue(
	headers: IDataObject,
	name: string,
): string | undefined {
	const target = name.toLowerCase();
	for (const [key, value] of Object.entries(headers)) {
		if (key.toLowerCase() !== target) continue;
		if (Array.isArray(value)) return typeof value[0] === 'string' ? value[0] : undefined;
		return typeof value === 'string' ? value : undefined;
	}
	return undefined;
}

export async function spanneApiRequest(
	ctx: IExecuteFunctions | IHookFunctions,
	method: IHttpRequestMethods,
	endpoint: string,
	body?: IDataObject,
	qs?: IDataObject,
	extraHeaders?: IDataObject,
): Promise<IDataObject> {
	const credentials = await ctx.getCredentials('spanneApi');
	const baseURL = normalizeBaseUrl(credentials.baseUrl);

	const options: IHttpRequestOptions = {
		method,
		url: `${baseURL}${endpoint}`,
		headers: {
			Accept: 'application/json',
			'User-Agent': 'n8n-nodes-spanne/0.1.0',
			...(extraHeaders ?? {}),
		},
		json: true,
	};

	if (qs && Object.keys(qs).length > 0) {
		options.qs = qs;
	}
	if (body !== undefined) {
		options.body = body;
	}

	const response = await ctx.helpers.httpRequestWithAuthentication.call(
		ctx,
		'spanneApi',
		options,
	);
	return (response ?? {}) as IDataObject;
}
