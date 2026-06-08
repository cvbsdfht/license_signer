import fs from 'fs'
import crypto from 'crypto'
import express from 'express'

import { issueToken, publicKeyFromPrivate } from './core.js'

const PRIVATE_KEY_PEM =
	process.env.PRIVATE_KEY_PEM ||
	(process.env.PRIVATE_KEY_PATH && fs.readFileSync(process.env.PRIVATE_KEY_PATH, 'utf8'))
const API_KEY = process.env.API_KEY

if (!PRIVATE_KEY_PEM) throw new Error('required PRIVATE_KEY_PEM or PRIVATE_KEY_PATH')
if (!API_KEY) throw new Error('required API_KEY')

const app = express()
app.use(express.json({ limit: '16kb' }))

// API: health check
app.get('/health', (_req, res) => res.status(200).json({ status: 'ok' }))

// middleware
app.use((req, res, next) => {
	const auth = req.get('authorization')
	const key = auth && auth.startsWith('Bearer ')
		? auth.slice(7)
		: req.get('x-api-key')

	if (!key) {
		return res.status(401).json({ error: 'UNAUTHORIZED' })
	}

	const a = Buffer.from(key)
	const b = Buffer.from(API_KEY)
	if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
		return res.status(403).json({ error: 'FORBIDDEN' })
	}

	next()
})

// API: get public key (use for bake on image - not a renewal MA)
app.get('/public-key', (_req, res) => {
	res.type('text/plain').send(publicKeyFromPrivate(PRIVATE_KEY_PEM))
})

// API: get new token (use on check MA - it is renewal MA)
app.post('/token', (req, res) => {
	try {
		const { token, payload } = issueToken(PRIVATE_KEY_PEM, req.body || {})
		res.status(201).json({ token, payload })
	} catch (e) {
		res.status(e.status || 500).json({
			error: e.status ? 'VALIDATION_ERROR' : 'INTERNAL',
			message: e.message,
		})
	}
})

const port = process.env.PORT || 4000
app.listen(port, () => console.log(`license-signer listen port:${port}`))