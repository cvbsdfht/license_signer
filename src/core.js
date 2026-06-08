import crypto from 'crypto'

function b64url(buf) {
	return Buffer.from(buf).toString('base64url')
}

function badRequest(message) {
	const e = new Error(message)
	e.status = 400

	return e
}

/**
	create key pair with algo ed25519

	once for the lifetime of the system
*/
export function generateKeyPair() {
	const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519')

	return {
		privateKeyPem: privateKey.export({
			type: 'pkcs8',
			format: 'pem',
		}),
		publicKeyPem: publicKey.export({
			type: 'spki',
			format: 'pem',
		}),
	}
}

/**
	get public key froom private key

	for bake it to image
*/
export function publicKeyFromPrivate(privateKeyPem) {
	const pub = crypto.createPublicKey(crypto.createPrivateKey(privateKeyPem))

	return pub.export({
		type: 'spki',
		format: 'pem',
	})
}

/**
	create new token (use for renewal MA)

	sign with same private key
*/
export function issueToken(privateKeyPem, input) {
	const deployment_id = input.deployment_id
	if (!/^[a-z0-9][a-z0-9-_]{1,62}[a-z0-9]$/i.test(deployment_id || '')) {
		throw badRequest('incorrect deployment_id (a-z, 0-9, -, _ length 3-64)')
	}

	const expires_at = normalizeDate(input.expires_at)
	if (!expires_at) {
		throw badRequest('incorrect expires_at (wrong format date YYYY-MM-DD)')
	}

	if (new Date(expires_at).getTime() <= Date.now()) {
		throw badRequest('incorrect expires_at (date must be a future time)')
	}

	let not_before = new Date().toISOString()
	if (input.not_before) {
		const nb = normalizeDate(input.not_before)
		if (!nb) {
			throw badRequest('incorrect not_before (wrong format date YYYY-MM-DD)')
		}

		not_before = nb
	}

	let grace_days = input.grace_days === undefined
		? 30
		: parseInt(input.grace_days, 10)

	if (!Number.isInteger(grace_days) || grace_days < 0 || grace_days > 365) {
		throw badRequest('grace_days must be a integer range 0-365')
	}

	let token_version = input.token_version === undefined
		? 1
		: parseInt(input.token_version, 10)

	if (!Number.isInteger(token_version) || token_version < 1) {
		throw badRequest('token_version must be unsign integer')
	}

	const payload = {
		deployment_id,
		issued_at: new Date().toISOString(),
		not_before,
		expires_at,
		grace_days,
		token_version,
	}
	const payloadB64 = b64url(JSON.stringify(payload))
	const sig = crypto.sign(null, Buffer.from(payloadB64), crypto.createPrivateKey(privateKeyPem))

	return {
		token: `${payloadB64}.${b64url(sig)}`, 
		payload,
	}
}

function normalizeDate(input) {
	if (!input || typeof input !== 'string') {
		return null
	}

	const iso = /^\d{4}-\d{2}-\d{2}$/.test(input)
		? `${input}T00:00:00Z`
		: input
	const d = new Date(iso)

	return isNaN(d.getTime())
		? null
		: d.toISOString()
}
