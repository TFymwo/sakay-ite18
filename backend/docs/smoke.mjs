import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import 'dotenv/config';

const direct = process.env.SMOKE_DIRECT_URL || 'http://127.0.0.1:4000/api';
const endpoint = process.env.SMOKE_API_URL || direct;
const suffix = Date.now().toString().slice(-7);
const password = 'Demo-' + randomUUID();
async function call(path, { method = 'GET', token, body, expected } = {}) {
  const multipart = body instanceof FormData;
  const response = await fetch((path.startsWith('/admin/') ? direct : endpoint) + path, {
    method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body && !multipart ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? multipart ? body : JSON.stringify(body) : undefined
  });
  const raw = await response.text();
  if (expected) assert.equal(response.status, expected, path + ' ' + raw);
  else assert.ok(response.ok, path + ' ' + response.status + ' ' + raw);
  return response.headers.get('content-type')?.includes('json') ? JSON.parse(raw) : raw;
}
async function register(role, index) {
  return (await call('/auth/register', { method: 'POST', body: {
    role, fullName: 'Demo ' + role, email: role + index + suffix + '@example.test', phone: '+639' + index + '0' + suffix, password
  } })).token;
}
function documents(index) {
  const data = new FormData();
  data.set('model', 'Honda Click 125');
  data.set('color', 'Black');
  data.set('plate', 'D' + index + suffix);
  for (const kind of ['license','registration','clearance']) {
    data.set(kind, new Blob(['%PDF-1.4\nSynthetic smoke fixture, not a real credential.\n%%EOF'], { type: 'application/pdf' }), kind + '.pdf');
  }
  return data;
}
const passenger = await register('passenger', 1);
const driver = await register('driver', 2);
const challenger = await register('driver', 3);
const admin = (await call('/auth/login', { method: 'POST', body: { role: 'admin', identifier: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD } })).token;
const location = { latitude: 8.9478, longitude: 125.5426 };
await call('/me', { expected: 401 });
await call('/driver/availability', { method: 'PATCH', token: driver, body: { online: true, location }, expected: 403 });
async function submit(token, index) { return call('/driver/applications', { method: 'POST', token, body: documents(index) }); }
async function review(token, id, decision, expected) {
  return call('/admin/applications/' + id + '/review', { method: 'POST', token, expected,
    body: { decision, reasonCode: 'PLATE_MISMATCH', details: 'Synthetic review scenario' } });
}
const first = await submit(driver, 2);
await review(driver, first.id, 'approved', 403);
await call('/verification/documents/' + first.documents[0].id, { token: challenger, expected: 404 });
await call('/verification/documents/' + first.documents[0].id, { token: admin });
await review(admin, first.id, 'rejected');
assert.equal((await call('/me', { token: driver })).verificationStatus, 'rejected');
await review(admin, (await submit(driver, 2)).id, 'approved');
await review(admin, (await submit(challenger, 3)).id, 'approved');
for (const token of [driver, challenger]) await call('/driver/availability', { method: 'PATCH', token, body: { online: true, location } });
console.log('PASS registration, private uploads, role and ownership checks, rejection, resubmission and approval');
const quote = await call('/rides/fare-estimate', { method: 'POST', token: passenger, body: {
  pickup: { ...location, label: 'Pickup' }, destination: { latitude: 8.9454876, longitude: 125.533729, label: 'Destination' }
} });
const body = { quote: quote.quote, requestKey: randomUUID(), paymentMethod: 'Cash' };
const ride = await call('/rides', { method: 'POST', token: passenger, body });
assert.equal((await call('/rides', { method: 'POST', token: passenger, body })).id, ride.id);
const available = await call('/rides/available', { token: driver });
assert.ok(available.some(item => item.id === ride.id));
const status = (token, next) => call('/rides/' + ride.id + '/status', { method: 'PATCH', token, body: { status: next } });
const contest = await Promise.allSettled([status(driver,'accepted'),status(challenger,'accepted')]);
assert.equal(contest.filter(item => item.status === 'fulfilled').length, 1);
assert.match(String(contest.find(item => item.status === 'rejected').reason), /409/);
const winner = contest[0].status === 'fulfilled' ? driver : challenger;
for (const next of ['arrived','ongoing','completed']) await status(winner,next);
assert.equal((await call('/rides/' + ride.id, { token: passenger })).paymentStatus, 'PENDING');
for (let repeat = 0; repeat < 2; repeat++) {
  assert.equal((await call('/rides/' + ride.id + '/payment', { method: 'POST', token: winner, body: { action: 'confirm-cash' } })).paymentStatus, 'PAID');
}
await call('/rides/' + ride.id + '/feedback', { method: 'POST', token: passenger, body: { rating: 5, text: 'Synthetic test' } });
assert.deepEqual((await call('/rides/' + ride.id + '/status-history', { token: passenger })).map(item => item.status),
  ['requested','accepted','arrived','ongoing','completed']);
console.log('PASS server quote, idempotent booking, competing acceptance, ride lifecycle, cash payment and feedback');

const second = await call('/rides', { method: 'POST', token: passenger, body: { ...body, requestKey: randomUUID(), paymentMethod: 'Online' } });
const trip = '/rides/' + second.id;
for (const next of ['accepted','arrived','ongoing','completed']) {
  await call(trip + '/status', { method: 'PATCH', token: winner, body: { status: next } });
}
const wallet = action => call(trip + '/payment', { method: 'POST', token: passenger, body: { action } });
assert.equal((await wallet('simulate-failure')).paymentStatus, 'FAILED');
assert.equal((await wallet('simulate-success')).paymentStatus, 'PAID');
console.log('PASS simulated online payment failure and retry');
const adminPath = '/motorcycle-models';
const modelBody = { model: 'Catalog fixture ' + suffix };
const createModel = options => call(adminPath, { method: 'POST', body: modelBody, ...options });
await createModel({ token: driver, expected: 403 });
const entry = await createModel({ token: admin });
const modelPath = adminPath + '/' + entry.id;
assert.equal((await call(modelPath, { token: driver })).id, entry.id);
assert.ok((await call(adminPath, { token: driver })).some(item => item.id === entry.id));
const label = 'Catalog changed ' + suffix;
await call(modelPath, { method: 'PATCH', token: admin, body: { model: label } });
assert.equal((await call(modelPath, { token: driver })).label, label.toUpperCase());
await call(modelPath, { method: 'DELETE', token: admin });
await call(modelPath, { token: driver, expected: 404 });
console.log('PASS catalog create, list, read, update, delete and administrator permission');

const plate = 'T' + suffix;
const bikeInput = { model: 'Honda Beat', color: 'Blue', plate };
const bike = await call('/motorcycles', { method: 'POST', token: driver, body: bikeInput });
const bikePath = '/motorcycles/' + bike.id;
await call(bikePath, { token: challenger, expected: 404 });
assert.ok((await call('/motorcycles', { token: driver })).some(item => item.id === bike.id));
await call(bikePath, { method: 'PATCH', token: driver, body: { color: 'Black' } });
assert.equal((await call(bikePath, { token: driver })).color, 'Black');
const files = documents(4);
files.set('plate', plate);
const oversized = documents(4);
oversized.set('license', new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: 'application/pdf' }), 'oversized.pdf');
await call('/driver/applications', { method: 'POST', token: driver, body: oversized, expected: 413 });
const invalid = documents(4);
invalid.set('license', new Blob(['Invalid'], { type: 'application/pdf' }), 'invalid.pdf');
await call('/driver/applications', { method: 'POST', token: driver, body: invalid, expected: 415 });
const pending = await call('/driver/applications', { method: 'POST', token: driver, body: files });
const applicationPath = '/driver/applications/' + pending.id;
await call(applicationPath, { token: challenger, expected: 404 });
await call(applicationPath, { token: driver });
const replacement = new FormData();
replacement.set('file', new Blob(['%PDF-1.4\nReplacement fixture\n%%EOF'], { type: 'application/pdf' }), 'replacement.pdf');
const replaced = await call(applicationPath + '/documents/license', { method: 'PUT', token: driver, body: replacement });
assert.match(await call('/verification/documents/' + replaced.id, { token: driver }), /Replacement fixture/);
await call(applicationPath, { method: 'DELETE', token: driver });
await call('/verification/documents/' + replaced.id, { token: driver, expected: 404 });
await review(admin, pending.id, 'approved', 409);
const replacementAttempt = await call('/driver/applications', { method: 'POST', token: driver, body: files });
await review(admin, replacementAttempt.id, 'approved');
const revised = await call(bikePath, { method: 'PATCH', token: driver, body: { color: 'Red' } });
assert.equal(revised.needsReview, true);
assert.equal((await call(applicationPath, { token: driver })).vehicleSnapshot.color, 'Black');
await call(bikePath, { method: 'DELETE', token: driver });
assert.ok((await call(bikePath, { token: driver })).retiredAt);
await call(bikePath, { method: 'PATCH', token: driver, body: { color: 'White' }, expected: 409 });
console.log('PASS vehicle CRUD, private uploads, 413/415, evidence replacement, withdrawal, re-review and retirement');

const comment = '/rides/' + ride.id + '/feedback';
assert.equal((await call(comment, { token: passenger })).rating, 5);
await call(comment, { method: 'PATCH', token: passenger, body: { rating: 4 } });
assert.equal((await call(comment, { token: passenger })).rating, 4);
await call(comment, { method: 'DELETE', token: passenger });
await call(comment, { token: passenger, expected: 404 });
assert.equal((await call('/rides/' + ride.id + '/payment', { token: passenger })).status, 'PAID');
const editedTrip = await call('/rides', { method: 'POST', token: passenger, body: { ...body, requestKey: randomUUID() } });
const editRidePath = '/rides/' + editedTrip.id;
await call(editRidePath, { method: 'PATCH', token: passenger, body: { paymentMethod: 'Online' } });
assert.equal((await call(editRidePath, { token: passenger })).paymentMethod, 'Online');
assert.equal((await call(editRidePath, { method: 'DELETE', token: passenger })).status, 'cancelled');
await call(editRidePath, { method: 'PATCH', token: passenger, body: { paymentMethod: 'Cash' }, expected: 409 });

if (process.env.SMOKE_DATABASE_EXPIRY === '1') {
  const { PrismaClient } = await import('@prisma/client');
  if (!new URL(process.env.DATABASE_URL).pathname.endsWith('_test')) throw new Error('Expiry test requires a database name ending in _test.');
  const expiryTrip = await call('/rides', { method: 'POST', token: passenger, body: { ...body, requestKey: randomUUID() } });
  const expiryPath = '/rides/' + expiryTrip.id;
  const db = new PrismaClient();
  try { await db.ride.update({ where: { id: expiryTrip.id }, data: { createdAt: new Date('2000-01-01T00:00:00Z') } }); }
  finally { await db.$disconnect(); }
  let expired;
  for (let poll = 0; poll < 25; poll++) {
    expired = await call(expiryPath, { token: passenger });
    if (expired.status === 'cancelled') break;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.equal(expired.status, 'cancelled');
  assert.equal(expired.cancelledBy, 'system');
  assert.equal((await call(expiryPath + '/status-history', { token: passenger })).at(-1).status, 'cancelled');
  console.log('PASS scheduled request expiry and audit event');
}
await call('/me', { method: 'PATCH', token: passenger, body: { fullName: 'Updated Demo Passenger' } });
assert.equal((await call('/me', { token: passenger })).fullName, 'Updated Demo Passenger');
await call('/me', { method: 'DELETE', token: passenger });
await call('/me', { token: passenger, expected: 401 });
console.log('PASS ride amend/cancel, feedback CRUD, payment read and profile deactivation');

const specification = await call('/docs-json');
let operations = 0;
for (const [path, methods] of Object.entries(specification.paths)) {
  for (const [method, operation] of Object.entries(methods)) {
    operations++;
    assert.ok(operation.summary && operation.description, 'Missing explanation: ' + path);
    assert.ok(operation.responses[method === 'post' ? '201' : '200']?.content, 'Missing response schema: ' + path);
    if (['post','patch','put'].includes(method)) assert.ok(operation.requestBody?.content, 'Missing body schema: ' + path);
    assert.ok(operation.responses['429'], 'Missing error contract: ' + path);
  }
}
assert.equal(operations, 40);
console.log('PASS OpenAPI contract for all ' + operations + ' operations');
