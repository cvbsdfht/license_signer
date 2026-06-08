import crypto from 'crypto'
import { issueToken, publicKeyFromPrivate } from './core.js'

const PRIVATE_KEY_PEM = process.env.PRIVATE_KEY_PEM
const API_KEY = process.env.API_KEY

function reply(statusCode, payload, isText) {
	return {
		statusCode,
		headers: { 'content-type': isText ? 'text/plain' : 'application/json' },
		body: isText ? payload : JSON.stringify(payload),
	}
}

function header(headers, name) {
	if (!headers) return undefined
	return headers[name] || headers[name.toLowerCase()] || headers[name.toUpperCase()]
}

function authOk(headers) {
	const auth = header(headers, 'authorization')
	const key = auth && auth.startsWith('Bearer ')
		? auth.slice(7)
		: header(headers, 'x-api-key')

	if (!key || !API_KEY) return false

	const a = Buffer.from(key)
	const b = Buffer.from(API_KEY)
	return a.length === b.length && crypto.timingSafeEqual(a, b)
}

export const handler = async (event) => {
	if (!PRIVATE_KEY_PEM || !API_KEY) {
		return reply(500, { error: 'MISCONFIGURED' })
	}

	const method = event.requestContext?.http?.method || event.httpMethod
	const path = event.rawPath || event.path || '/'
	const headers = event.headers || {}

	if (method === 'GET' && path.endsWith('/health')) {
		return reply(200, { status: 'ok' })
	}

	if (!authOk(headers)) {
		const hasKey = header(headers, 'authorization') || header(headers, 'x-api-key')
		return reply(hasKey ? 403 : 401, { error: hasKey ? 'FORBIDDEN' : 'UNAUTHORIZED' })
	}

	if (method === 'GET' && path.endsWith('/public-key')) {
		return reply(200, publicKeyFromPrivate(PRIVATE_KEY_PEM), true)
	}

	if (method === 'POST' && path.endsWith('/token')) {
		let body
		try {
			const raw = event.isBase64Encoded
				? Buffer.from(event.body || '', 'base64').toString()
				: event.body || '{}'
			body = JSON.parse(raw || '{}')
		} catch {
			return reply(400, { error: 'BAD_JSON' })
		}

		try {
			const { token, payload } = issueToken(PRIVATE_KEY_PEM, body)
			return reply(201, { token, payload })
		} catch (e) {
			return reply(e.status || 500, {
				error: e.status ? 'VALIDATION_ERROR' : 'INTERNAL',
				message: e.message,
			})
		}
	}

	return reply(404, { error: 'NOT_FOUND' })
}