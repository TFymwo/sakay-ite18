import { OpenAPIObject } from '@nestjs/swagger';
import { ReferenceObject, SchemaObject } from '@nestjs/swagger/dist/interfaces/open-api-spec.interface';
import { reasons } from './applications';

type Schema = SchemaObject | ReferenceObject;
const str = (example?: string): SchemaObject => ({ type: 'string', ...(example ? { example } : {}) });
const enumeration = (...values: string[]): SchemaObject => ({ type: 'string', enum: values, example: values[0] });
const object = (properties: Record<string, Schema>, required = Object.keys(properties)): SchemaObject => ({ type: 'object', properties, ...(required.length ? { required } : {}) });
const list = (items: Schema): SchemaObject => ({ type: 'array', items });
const ref = (name: string): ReferenceObject => ({ $ref: '#/components/schemas/' + name });
const nil = (schema: SchemaObject): SchemaObject => ({ ...schema, nullable: true, ...(schema.enum ? { enum: [...schema.enum, null] } : {}) });
const id: SchemaObject = { type: 'string', format: 'uuid', example: '9d55babc-bd99-43cd-8ae6-154642b1d320' };
const stamp: SchemaObject = { type: 'string', format: 'date-time', example: '2026-12-12T00:00:00Z' };
const yes: SchemaObject = { type: 'boolean', example: true };
const amount: SchemaObject = { type: 'number', minimum: 0, example: 75.5, description: 'Philippine pesos' };
const distance: SchemaObject = { type: 'integer', minimum: 1, example: 4550, description: 'Meters' };
const rating: SchemaObject = { type: 'integer', minimum: 1, maximum: 5, example: 5 };
const latitude: SchemaObject = { type: 'number', minimum: -90, maximum: 90, example: 8.9478 };
const longitude: SchemaObject = { type: 'number', minimum: -180, maximum: 180, example: 125.5426 };
const route = list({ type: 'array', minItems: 2, maxItems: 2, items: { type: 'number' }, example: [8.9478, 125.5426] });
const kind = enumeration('license','registration','clearance');
const state = enumeration('pending','approved','rejected');
const rideState = enumeration('requested','accepted','arrived','ongoing','completed','cancelled');
const method = enumeration('Cash','Online');
const paymentState = enumeration('UNPAID','PENDING','PAID','FAILED');
const role = enumeration('passenger','driver','admin');
const model = str('Honda Click 125');
const color = str('Black');
const plate = str('ABC1234');
const fullName = str('Demo Rider');
const phone = str('+639123456789');
const email: SchemaObject = { ...str('rider@example.test'), format: 'email' };
const password: SchemaObject = { ...str('example-password'), format: 'password', minLength: 8, maxLength: 72 };
const binary: SchemaObject = { type: 'string', format: 'binary', description: 'PDF, JPEG or PNG, up to 5 MB per file.' };
const feedback = { rating, text: str('Safe and prompt trip') };
const booking = { quote: str('signed-quote-from-fare-estimate'), requestKey: id, paymentMethod: method };
const vehicle = { model, color, plate };
const me = { fullName, phone, email, defaultPaymentMethod: method };
const file = object({ id, kind, mime: enumeration('application/pdf','image/jpeg','image/png') });
const fields = { pickup: ref('Place'), destination: ref('Place') };

const schemas: Record<string, SchemaObject> = {
  Error: object({ statusCode: { type: 'integer', example: 400 }, message: { oneOf: [str(), list(str())], example: 'The request could not be processed' }, error: str('Bad Request') }, ['message']),
  Place: object({ label: str('Butuan City'), latitude, longitude }),
  Coordinates: object({ latitude, longitude }),
  Profile: object({ id, role, ...me, firstName: str('Demo'), lastName: str('Rider'), memberSince: stamp, online: yes,
    driverId: id, motorcycleModel: model, motorcycleColor: color, plateNumber: plate, verificationStatus: state,
    rejectionReason: nil(str()), submittedDocuments: { ...list(str()), description: 'Driver profile only. Document labels from the selected vehicle application.', example: ["Driver's license", 'Motorcycle OR/CR', 'NBI clearance'] },
    motorcycles: list(object({ id, ...vehicle, status: enumeration('pending','approved','rejected','retired'), reason: nil(str()) }, ['id','model','color','plate','status'])) },
    ['id','role','fullName','phone','email','defaultPaymentMethod','firstName','lastName','memberSince','online','verificationStatus','motorcycles']),
  Session: object({ token: str('signed-access-token'), user: ref('Profile') }),
  CatalogModel: object({ id, label: model }),
  Motorcycle: object({ id, driverId: id, modelId: id, model: ref('CatalogModel'), color, plate,
    retiredAt: nil(stamp), needsReview: yes, applications: list(ref('ApplicationSummary')) }),
  ApplicationSummary: object({ id, status: state, motorcycleId: id, withdrawnAt: nil(stamp), createdAt: stamp, vehicleSnapshot: object(vehicle),
    review: { type: 'object', nullable: true, properties: { id, adminId: id, applicationId: id, decision: enumeration('approved','rejected'), reason: nil(str()), createdAt: stamp } } }),
  Application: { allOf: [ref('ApplicationSummary'), object({
    documents: list(ref('Document')),
    motorcycle: object({ id, driverId: id, modelId: id, model: ref('CatalogModel'), color, plate, retiredAt: nil(stamp), needsReview: yes,
      driver: object({ fullName, email, phone: nil(phone) }) })
  })] },
  Document: file,
  Fare: object({ ...fields, distanceMeters: distance, fareCentavos: { type: 'integer', example: 7550 }, estimatedFare: amount,
    routePoints: route, quote: booking.quote }),
  Offer: object({ id, passenger: fullName, passengerPhone: nil(phone), initials: str('DR'), avatarTone: str('#E8ECEB'),
    pickupName: str('Pickup'), destinationName: str('Destination'), pickup: (route.items as SchemaObject), destination: (route.items as SchemaObject),
    distanceKm: { type: 'number', example: 4.55 }, estimatedFare: amount, receivedAt: stamp, paymentMethod: method, passengerRideId: id,
    paymentStatus: paymentState, status: rideState, acceptedAt: nil(stamp), arrivedAt: nil(stamp) }),
  Ride: object({ id, ...fields, routePoints: route, createdAt: stamp, acceptedAt: nil(stamp), arrivedAt: nil(stamp),
    distanceMeters: distance, estimatedFare: amount, status: rideState, paymentMethod: method, paymentStatus: paymentState,
    cancelledBy: nil(enumeration('passenger','driver','system')), cancellationReason: nil(str()), rating: nil(rating), feedback: str(),
    remainingDistanceMeters: nil(distance), driver: { ...object({ name: fullName, vehicle: model, plate,
      rating: nil({ type: 'number', minimum: 1, maximum: 5 }), etaMinutes: nil({ type: 'integer', minimum: 0 }) }), nullable: true }, request: ref('Offer') }),
  Payment: object({ rideId: id, method, status: paymentState, amount }),
  Feedback: object({ rideId: id, ...feedback }),
  Event: object({ status: rideState, createdAt: stamp })
};

type Contract = { summary: string; access: string; response: Schema; body?: Schema; multipart?: boolean; download?: boolean; errors?: number[] };
const contract: Record<string, Contract> = {};
function operation(key: string, summary: string, access: string, response: Schema, extras: Pick<Contract,'body'|'multipart'|'download'|'errors'> = {}) {
  contract[key] = { summary, access, response, ...extras };
}
const ride = ref('Ride');
const application = ref('Application');
const motorcycle = ref('Motorcycle');
const catalog = ref('CatalogModel');
const profile = ref('Profile');
const passenger = 'Passenger who owns the ride';
const participants = 'Passenger owner or assigned driver';
const driver = 'Driver owner';
const admin = 'Administrator';
const readProtected = [401,403,404];
const writeProtected = [400,401,403,404,409];
const restriction = object({ strikes: { type: 'integer' }, restrictedUntil: nil(stamp) });
operation('get /cancellations/me','Read current strikes and restriction expiry',participants,restriction,{ errors: [401,403] });
operation('get /cancellations/reviews','List up to 100 unreviewed safety reports or current strikes',admin,list(object({ rideId: id, actorId: id, createdAt: stamp, safety: yes, reviewedBy: nil(id), holdUntil: nil(stamp) })),{ errors: [401,403] });
operation('patch /cancellations/{id}/review','Acknowledge a safety report or waive a strike by ride ID',admin,restriction,{ errors: writeProtected });
operation('get /health','Check the API and database','Public',object({ status: str('ok') }));
operation('post /auth/register','Register a passenger or driver','Public',ref('Session'),{ body: object({ fullName, phone, email, password, role: enumeration('passenger','driver') }), errors: [400,409] });
operation('post /auth/login','Sign in and receive a one-hour bearer token','Public',ref('Session'),{ body: object({ identifier: email, password, role }), errors: [400,401] });
operation('get /me','Read the authenticated profile','Any authenticated role',profile,{ errors: [401] });
operation('patch /me','Update contact information or the default payment method','Passenger or driver',profile,{ body: object(me,[]), errors: [400,401,403,409] });
operation('delete /me','Deactivate the account and purge driver evidence','Passenger or driver',object({ deactivated: yes }),{ errors: [401,403,409] });
operation('patch /driver/availability','Go online with a location or go offline','Driver with an eligible motorcycle when going online',profile,{ body: object({ online: yes, location: ref('Coordinates') },['online']), errors: [400,401,403] });
operation('post /driver/applications','Submit a motorcycle and its three required documents',driver,application,{ body: object({ ...vehicle, license: binary, registration: binary, clearance: binary }), multipart: true, errors: [400,401,403,409,413,415] });
operation('get /driver/applications','List your application history',driver,list(application),{ errors: [401,403] });
operation('get /driver/applications/{id}','Read a verification attempt','Driver owner or administrator',application,{ errors: readProtected });
operation('put /driver/applications/{id}/documents/{kind}','Replace evidence on a pending application',driver,ref('Document'),{ body: object({ file: binary }), multipart: true, errors: [...writeProtected,413,415] });
operation('delete /driver/applications/{id}','Withdraw a pending application and remove its evidence',driver,object({ withdrawn: yes }),{ errors: [401,403,404,409] });
operation('get /admin/applications','List up to 100 attempts awaiting review',admin,list(application),{ errors: [401,403] });
operation('post /admin/applications/{id}/review','Record an approval or rejection. Rejection requires a category and explanation.',admin,application,{ body: object({ decision: enumeration('approved','rejected'), reasonCode: enumeration(...reasons), details: str('The registered plate differs from the application.') },['decision']), errors: writeProtected });
operation('get /verification/documents/{id}','Download a private verification attachment','Driver owner or administrator',binary,{ download: true, errors: readProtected });
operation('get /motorcycle-models','List the model catalog','Any authenticated role',list(catalog),{ errors: [401] });
operation('get /motorcycle-models/{id}','Read a catalog entry','Any authenticated role',catalog,{ errors: [401,404] });
operation('post /motorcycle-models','Add a model to the catalog',admin,catalog,{ body: object({ model }), errors: [400,401,403,409] });
operation('patch /motorcycle-models/{id}','Rename an unused model catalog entry',admin,catalog,{ body: object({ model }), errors: writeProtected });
operation('delete /motorcycle-models/{id}','Remove an unused catalog entry',admin,object({ deleted: yes }),{ errors: [401,403,404,409] });
operation('get /motorcycles','List registered motorcycles, including retired entries',driver,list(motorcycle),{ errors: [401,403] });
operation('get /motorcycles/{id}','Read a registered motorcycle',driver,motorcycle,{ errors: readProtected });
operation('post /motorcycles','Register a motorcycle that needs verification',driver,motorcycle,{ body: object(vehicle), errors: [400,401,403,409] });
operation('patch /motorcycles/{id}','Edit vehicle information and require new review',driver,motorcycle,{ body: object(vehicle,[]), errors: writeProtected });
operation('delete /motorcycles/{id}','Retire a motorcycle and preserve its trip history',driver,object({ retired: yes }),{ errors: [401,403,404,409] });
operation('post /rides/fare-estimate','Get a route and a signed quote valid for five minutes','Passenger',ref('Fare'),{ body: object(fields), errors: [400,401,403,503] });
operation('post /rides','Create a ride with a signed quote and idempotency key','Passenger',ride,{ body: object(booking), errors: [400,401,403,409] });
operation('get /rides','List the latest 100 bookings or assigned trips','Passenger or driver',list(ride),{ errors: [401,403] });
operation('get /rides/available','List available ride requests within 10 km','Online driver with a fresh location',list(ref('Offer')),{ errors: [401,403] });
operation('get /rides/{id}','Read a ride',participants,ride,{ errors: readProtected });
operation('patch /rides/{id}','Change the payment method before a ride is accepted',passenger,ride,{ body: object({ paymentMethod: method }), errors: writeProtected });
operation('delete /rides/{id}','Cancel the ride before it starts and preserve its history',passenger,ride,{ errors: [401,403,404,409] });
operation('get /rides/{id}/status-history','Read the append-only status timeline',participants,list(ref('Event')),{ errors: readProtected });
operation('patch /rides/{id}/status','Accept, arrive, start, complete, or cancel the ride','Eligible driver to accept. Assigned driver to progress. Participants to cancel before start.',ride,{ body: object({ status: enumeration('accepted','arrived','ongoing','completed','cancelled'), reason: { ...str('Schedule changed'), description: 'Use Safety concern for a human-reviewed safety cancellation.' }, motorcycleId: id },['status']), errors: writeProtected });
operation('get /rides/{id}/payment','Read payment state and fare',participants,ref('Payment'),{ errors: readProtected });
operation('post /rides/{id}/payment','Confirm cash or simulate an online outcome','Assigned driver confirms cash. Passenger simulates their own online payment.',ride,{ body: object({ action: enumeration('confirm-cash','simulate-success','simulate-failure') }), errors: writeProtected });
operation('get /rides/{id}/feedback','Read existing trip feedback',participants,ref('Feedback'),{ errors: readProtected });
operation('post /rides/{id}/feedback','Save or replace feedback for a paid ride',passenger,ride,{ body: object(feedback), errors: writeProtected });
operation('patch /rides/{id}/feedback','Edit existing feedback',passenger,ride,{ body: object(feedback,[]), errors: writeProtected });
operation('delete /rides/{id}/feedback','Delete your feedback',passenger,object({ deleted: yes }),{ errors: readProtected });

const errorMessages: Record<number,string> = { 400: 'Request validation failed', 401: 'Sign in to continue', 403: 'This role or state cannot perform that action',
  404: 'Record not found', 409: 'The record conflicts with this request', 413: 'File too large', 415: 'Unsupported media type',
  429: 'Too many requests', 500: 'An unexpected error occurred', 503: 'A dependency is temporarily unavailable' };

export function completeOpenApi(document: OpenAPIObject) {
  document.components = { ...document.components, schemas: { ...document.components?.schemas, ...schemas } };
  const pending = new Set(Object.keys(contract));
  for (const [path,item] of Object.entries(document.paths)) {
    for (const verb of ['get','post','patch','put','delete'] as const) {
      const action = item[verb];
      if (!action) continue;
      const key = verb + ' ' + path.replace(/^\/api/, '');
      const entry = contract[key];
      if (!entry) throw new Error('Missing API contract: ' + key);
      pending.delete(key);
      action.summary = entry.summary;
      action.description = 'Access: ' + entry.access + '.';
      action.security = entry.access === 'Public' ? [] : [{ bearer: [] }];
      action.parameters = [...path.matchAll(/\{([^}]+)\}/g)].map(([,name]) => ({ in: 'path', name, required: true, schema: name === 'kind' ? kind : id }));
      if (entry.body) action.requestBody = { required: true, content: { [entry.multipart ? 'multipart/form-data' : 'application/json']: { schema: entry.body } } };
      const content = entry.download
        ? Object.fromEntries(['application/pdf','image/jpeg','image/png'].map(mime => [mime, { schema: binary }]))
        : { 'application/json': { schema: entry.response } };
      action.responses = { [verb === 'post' ? 201 : 200]: { description: 'Success', content } };
      for (const code of new Set([...(entry.errors || []),429,500,503])) {
        action.responses[String(code)] = { description: errorMessages[code], content: {
          'application/json': { schema: ref('Error'), example: { statusCode: code, message: errorMessages[code] } }
        } };
      }
      if (key === 'post /rides' || key === 'patch /rides/{id}/status') {
        action.responses['403'] = { description: 'Forbidden or temporarily restricted from new rides', content: { 'application/json': { schema: { anyOf: [
          object({ statusCode: { type: 'integer' }, message: str(), code: enumeration('CANCELLATION_RESTRICTION'), restrictedUntil: stamp }),
          object({ message: str() })
        ] } } } };
      }
    }
  }
  if (pending.size) throw new Error('Unregistered API contracts: ' + [...pending].join(', '));
  return document;
}

