const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { verifySignature } = require('../dist/nodes/VardicTrigger/signature.js');

const secret = 'whsec_test_secret';
const body = JSON.stringify({ id: 'evt_1', type: 'vehicle.mot_due', data: { registration: 'AB12CDE' } });
const now = 1_800_000_000;
const sign = (b, s = secret, t = now) =>
	`t=${t},v1=${crypto.createHmac('sha256', s).update(`${t}.${b}`).digest('hex')}`;

test('accepts a good signature on a Buffer or a string body', () => {
	assert.equal(verifySignature(Buffer.from(body), sign(body), secret, now).ok, true);
	assert.equal(verifySignature(body, sign(body), secret, now).ok, true);
});
test('rejects a tampered body', () => {
	assert.equal(verifySignature(Buffer.from(body + ' '), sign(body), secret, now).ok, false);
});
test('rejects the wrong secret', () => {
	assert.equal(verifySignature(body, sign(body, 'whsec_other'), secret, now).ok, false);
});
test('rejects a missing, empty or malformed header', () => {
	for (const h of [undefined, '', 'nonsense', 't=abc,v1=00', `t=${now}`, `v1=${'0'.repeat(64)}`, `t=${now},v1=zz`]) {
		assert.equal(verifySignature(body, h, secret, now).ok, false, String(h));
	}
	assert.equal(verifySignature(body, [sign(body)], secret, now).ok, false);
});
test('rejects a replayed old or future event (300 s tolerance)', () => {
	assert.equal(verifySignature(body, sign(body, secret, now - 301), secret, now).ok, false);
	assert.equal(verifySignature(body, sign(body, secret, now + 301), secret, now).ok, false);
	assert.equal(verifySignature(body, sign(body, secret, now - 299), secret, now).ok, true);
});
test('rejects when no secret or no body is known', () => {
	assert.equal(verifySignature(body, sign(body), '', now).ok, false);
	assert.equal(verifySignature(body, sign(body), undefined, now).ok, false);
	assert.equal(verifySignature(undefined, sign(body), secret, now).ok, false);
});
test('a changed timestamp invalidates the signature', () => {
	const h = sign(body).replace(`t=${now}`, `t=${now + 1}`);
	assert.equal(verifySignature(body, h, secret, now).ok, false);
});
test('matches the API signer', async () => {
	const { createHmac } = crypto;
	const t = now;
	const header = `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;
	assert.equal(verifySignature(body, header, secret, now).ok, true);
});
