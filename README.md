# license-signer

Service ออก license token (Ed25519) รันได้ทั้ง **Express** (local/container) และ **AWS Lambda**
runtime dependency เดียวคือ `express` (เฉพาะตอนรันเป็น server) — Lambda ใช้ handler native ไม่มี dep เพิ่ม

## โครงสร้าง

```
license-signer/
├── package.json
├── scripts/keygen.js     # สร้างคู่กุญแจครั้งเดียว
└── src/
    ├── core.js           # logic ล้วน zero-dep (keygen, public key, ออก token)
    ├── server.js         # express (local/container)
    └── lambda.js         # AWS Lambda handler (native, zero extra dep)
```

## แนวคิดสำคัญ

- คู่กุญแจ **สร้างครั้งเดียวตลอดอายุระบบ** public key คงที่ตลอด
- **ต่อ MA = ออก token ใบใหม่** (`POST /tokens`) เซ็นด้วย private key เดิม วันหมดอายุใหม่ — ไม่ใช่ออก public key ใหม่
- `GET /public-key` มีไว้ดึง public key ไป bake ตอน build image เท่านั้น

## env ที่ต้องตั้ง

| env | ความหมาย |
|---|---|
| `PRIVATE_KEY_PEM` | private key (PEM) — บน Lambda ฉีดจาก Secrets Manager/SSM |
| `PRIVATE_KEY_PATH` | (local เท่านั้น) ชี้ไฟล์ PEM แทน inline |
| `API_KEY` | กุญแจผู้เรียก (ตรวจแบบ timing-safe) |
| `PORT` | (express) default 4000 |

## endpoint

ทุก endpoint (ยกเว้น `/health`) ต้องแนบ `Authorization: Bearer <API_KEY>` หรือ `x-api-key`

- `GET /health` — health check
- `GET /public-key` — คืน public key PEM (เอาไป bake)
- `POST /token` — ออก token (ต่อ MA) body: `{ deployment_id, expires_at, grace_days?, not_before?, token_version? }`

### body ของ `POST /tokens`

| field | จำเป็น | default | หมายเหตุ |
|---|---|---|---|
| `deployment_id` | ✅ | — | a-z, 0-9, `-`, `_` ยาว 3-64 ตัว |
| `expires_at` | ✅ | — | วันที่ (`YYYY-MM-DD`) หรือ ISO ต้องเป็นอนาคต |
| `not_before` | — | เวลาปัจจุบัน | วันที่/ISO |
| `grace_days` | — | `30` | จำนวนเต็ม 0-365 |
| `token_version` | — | `1` | จำนวนเต็มบวก |

### response และรูปแบบ token

คืน `201` พร้อม `{ token, payload }` — `payload` คือ object claim ที่ถูกเซ็น

> หมายเหตุ: `token` **ไม่ใช่ JWT** เป็น custom format 2 ส่วน `base64url(payload).base64url(signature)`
> (เซ็นด้วย Ed25519) เอาไปวางใน decoder JWT ทั่วไปจะอ่านตำแหน่งสลับกัน — ให้ decode ส่วนแรก
> เป็น base64url แล้ว parse JSON เองตรง ๆ ฝั่ง verifier ต้องตรวจ signature ของทั้ง string ส่วนแรก

## รัน local

```bash
npm install
npm run keygen                  # เก็บ private ไว้, ได้ public ไป bake
export PRIVATE_KEY_PATH=./private.pem
export API_KEY=$(node -e "console.log(require('crypto').randomBytes(24).toString('hex'))")
npm start

curl -X POST localhost:4000/token -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"deployment_id":"customer-acme-prod","expires_at":"2027-06-01"}'

curl -X GET localhost:4000/public-key -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json"
```

> ต้องใช้ Node.js `>=24.16.0` (ดู `engines` ใน package.json)

## deploy ขึ้น Lambda

- handler: `src/lambda.js` → `handler` (รองรับ API Gateway HTTP API v2 และ REST v1)
- ตั้ง env `PRIVATE_KEY_PEM` (ดึงจาก Secrets Manager/SSM) และ `API_KEY`
- ไม่ต้องลง dependency ใด ๆ สำหรับ Lambda (zip เฉพาะ `src/` ก็พอ — `express` ไม่ถูกใช้ใน path นี้)
- แนะนำหน้าด้วย API Gateway + ใส่ IAM/authorizer อีกชั้นนอกเหนือจาก API_KEY

> หมายเหตุ: ถ้าต้องการให้ private key ไม่ออกมาเป็น env เลย (เซ็นใน KMS โดยตรง) AWS KMS
> รองรับ asymmetric signing เฉพาะ RSA/ECDSA ไม่รองรับ Ed25519 — ต้องเปลี่ยนไปใช้ ECDSA P-256
> ซึ่งกระทบทั้ง signer และ verifier บอกได้ถ้าต้องการแนวทางนั้น