import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { db, session, secret } from '../dist/support.js';
import { RidesController, expireRequests } from '../dist/rides.js';
import { RestrictionsController } from '../dist/restrictions.js';

// Run after build and migrations against a disposable, explicitly selected test database.
if (!process.env.RESTRICTION_TEST_DATABASE_URL || process.env.DATABASE_URL !== process.env.RESTRICTION_TEST_DATABASE_URL) {
  throw new Error('Set DATABASE_URL and RESTRICTION_TEST_DATABASE_URL to the same disposable database.');
}
const rides = new RidesController();
const policy = new RestrictionsController();
async function actor(role) {
  const row = await db.account.create({ data: { email: randomUUID() + '@example.test', role, fullName: 'Fixture', passwordHash: 'unused' } });
  return { ...row, req: { headers: { authorization: 'Bearer ' + session(row.id).token } } };
}
try {
  const passenger = await actor('passenger'), driver = await actor('driver'), admin = await actor('admin');
  const fields = { pickup: { label: 'A', latitude: 8, longitude: 125 }, destination: { label: 'B', latitude: 8.01, longitude: 125 },
    routePoints: [], distanceMeters: 1000, fareCentavos: 5000 };
  const trip = status => db.ride.create({ data: { ...fields, requestKey: randomUUID(), passengerId: passenger.id,
    driverId: status === 'requested' ? null : driver.id, acceptedAt: status === 'requested' ? null : new Date(), paymentMethod: 'Cash', status } });
  const cancel = (who, ride, reason = 'Changed plans') => rides.status(who.req, ride.id, { status: 'cancelled', reason });
  const zero = { strikes: 0, restrictedUntil: null };
  await cancel(passenger, await trip('requested'));
  const timeout = await trip('requested');
  await db.ride.update({ where: { id: timeout.id }, data: { createdAt: new Date(0) } });
  await expireRequests();
  const safety = await trip('accepted');
  await cancel(driver, safety, 'Safety concern');
  assert((await policy.reviews(admin.req)).some(entry => entry.rideId === safety.id && entry.safety));
  await assert.rejects(policy.review(passenger.req, safety.id), e => e.getStatus() === 403);
  await policy.review(admin.req, safety.id);
  assert.deepEqual(await policy.me(driver.req), zero);
  assert.deepEqual(await policy.me(passenger.req), zero);
  for (const who of [passenger, driver]) {
    const old = await trip('accepted');
    await cancel(who, old);
    await db.cancellation.update({ where: { rideId: old.id }, data: { createdAt: new Date(Date.now() - 86400000) } });
    const first = await trip('accepted');
    const retries = await Promise.allSettled([cancel(who, first), cancel(who, first)]);
    assert.equal(retries.filter(result => result.status === 'fulfilled').length, 1);
    await cancel(who, await trip('accepted'));
    assert.equal((await policy.me(who.req)).strikes, 2);
    const third = await trip('arrived');
    await cancel(who, third);
    const { strikes, restrictedUntil } = await policy.me(who.req);
    assert.equal(strikes, 3);
    assert(Math.abs(restrictedUntil.getTime() - Date.now() - 30 * 60000) < 10000);
    const quote = jwt.sign(fields, secret(), { subject: passenger.id, audience: 'sakay-quote' });
    const blocked = e => e.getStatus() === 403 && e.getResponse().code === 'CANCELLATION_RESTRICTION';
    if (who === passenger) {
      await assert.rejects(rides.book(who.req, { quote, requestKey: randomUUID(), paymentMethod: 'Cash' }), blocked);
      assert.equal((await policy.review(admin.req, third.id)).strikes, 2);
      assert.equal((await policy.review(admin.req, third.id)).restrictedUntil, null);
      await cancel(who, await trip('accepted'));
    } else {
      assert.deepEqual(await rides.available(who.req), []);
      const offer = await trip('requested');
      await assert.rejects(rides.status(who.req, offer.id, { status: 'accepted' }), blocked);
      await cancel(passenger, offer);
    }
    assert.equal((await rides.detail(who.req, third.id)).status, 'cancelled');
    // Move each completed group to its own historical expiry to simulate time passing.
    for (const [index, minutes] of [60, 240, 480, 1440, 1440].entries()) {
      const current = await policy.me(who.req);
      if (index === 0) assert(Math.abs(current.restrictedUntil.getTime() - Date.now() - 30 * 60000) < 10000);
      await db.cancellation.updateMany({ where: { actorId: who.id, holdUntil: current.restrictedUntil },
        data: { holdUntil: new Date(Date.UTC(2020, 0, index + 1)) } });
      assert.deepEqual(await policy.me(who.req), zero);
      for (let strike = 0; strike < 3; strike++) await cancel(who, await trip('accepted'));
      const next = await policy.me(who.req);
      assert(Math.abs(next.restrictedUntil.getTime() - Date.now() - minutes * 60000) < 10000);
    }
    const last = await policy.me(who.req);
    await db.cancellation.updateMany({ where: { actorId: who.id, holdUntil: last.restrictedUntil },
      data: { holdUntil: new Date(0) } });
    await cancel(who, await trip('accepted'));
    assert.equal((await policy.me(who.req)).strikes, 1);
  }
  console.log('Cancellation restriction integration checks passed for both roles.');
} finally {
  await db.$disconnect();
}
