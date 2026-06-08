import { generateKeyPair } from '../src/core.js';

const { privateKeyPem, publicKeyPem } = generateKeyPair();

console.log('=== PRIVATE KEY ===');
console.log('store it in our secrets manager/ssm and set it as the PRIVATE_KEY_PEM env var. DO NOT COMMIT IT.');
console.log(privateKeyPem);

console.log('=== PUBLIC KEY ===');
console.log('bake it into the service image (this value is fixed and doesn’t change when renewal MA).');
console.log(publicKeyPem);