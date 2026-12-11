# Sakay motorcycle ride service

ITE 18 · Application Development and Emerging Technologies · Backend Track

Final implementation revision to ITE18_Dagdag_Exaure_Backend_MIDTERM. The original PDF remains the midterm baseline. This document describes the runnable course project.

## Scope and actors

Passengers register, choose pickup and destination, review a fare, request a ride, see progress, pay, and leave feedback. Drivers apply with a motorcycle, go online after approval, accept a nearby request, advance the trip, and confirm cash receipt. An administrator reviews driver evidence through Swagger or any authenticated API client. The system validates inputs, computes fares, records transitions and expires unanswered requests.

Online payments simulate success or failure. No money is collected through the wallet simulation. The design has no AI or government registry integration. Document authenticity is assessed through the course project's human review checklist. The scope here does not establish legal eligibility outside the course project.

## Driver application checklist

| Required field or evidence | What the reviewer checks |
| --- | --- |
| Account full name, email and Philippine mobile number | Confirm the submitted name agrees with the driver's license and clearance. |
| Driver's license | The name and photo identify the applicant, the license is current, and it covers motorcycle operation. |
| Motorcycle official receipt and certificate of registration (OR/CR) | Check the owner name, visible registration details, and agreement with the submitted plate and motorcycle. The course project requires the driver to be the registered owner. |
| NBI clearance | Check applicant name and that the clearance is current and readable. |
| Motorcycle make/model, color and plate | Match the submission against supporting evidence. The server normalizes the plate and requires it to be unique. |

Submit exactly one file for each category. If the OR and CR are separate pages, combine them into one PDF. JPG, PNG and PDF are accepted, up to 5 MB per file. The server checks required files, size, declared media type and file signature. The reviewer opens the attachments to check readability and content.

## Review lifecycle and decision history

1. The driver signs in and submits one application for one motorcycle. The API validates the submission and stores a pending attempt.
2. A privately provisioned administrator signs in through the API. The administrator lists pending attempts and retrieves evidence through an authenticated download.
3. The administrator records approval or rejection. A database transaction saves the decision, actor, timestamp and explanation. Repeating a decision on the same attempt yields a conflict.
4. A rejection requires a category and explanation. The accepted categories are EXPIRED_LICENSE, WRONG_LICENSE_CLASS, IDENTITY_MISMATCH, PLATE_MISMATCH, REGISTRATION_MISMATCH, INVALID_CLEARANCE, UNREADABLE_DOCUMENT and OTHER.
5. The existing driver status screen reads the decision from the API. The driver can submit corrected evidence as a new attempt. Old decisions and retained evidence remain linked to their attempts. Every attempt snapshots the submitted model, plate, and color. A pending attempt can be withdrawn, which deletes its evidence. A typo in a rejected plate can be corrected by submitting the corrected plate as a new motorcycle record.
6. Only drivers with a motorcycle whose latest attempt was approved can go online. The backend also checks the driver's approval, location and assigned motorcycle at acceptance. A decision applies only to its application and motorcycle.

## Architecture

The project exposes a JSON REST API with multipart uploads for driver evidence. NestJS controllers bind HTTP routes and invoke validation, authentication, and transactional operations. Shared backend functions implement authorization, validation, read responses, and transaction retries. Prisma maps records to PostgreSQL. Nuxt renders the UI and forwards same-origin requests through a server proxy to one backend. The passenger and driver devices poll authorized ride data; switching devices or refreshing the browser retrieves persisted state. The application uses road distance from the configured routing service and signed quotes from the API. No NestJS view layer is used.

The request path is browser → Nuxt server proxy → NestJS route → Prisma → PostgreSQL. Swagger talks to the backend directly and is the administrator interface. The routing service receives the coordinates needed to compute a fare. Display maps and place search use the existing frontend integrations.

## Revised ERD

```mermaid
erDiagram
    ACCOUNT ||--o{ MOTORCYCLE : "owns (driver)"
    MOTORCYCLE_MODEL ||--o{ MOTORCYCLE : classifies
    MOTORCYCLE ||--o{ DRIVER_APPLICATION : "has attempts"
    DRIVER_APPLICATION ||--|{ DRIVER_DOCUMENT : contains
    DRIVER_APPLICATION ||--o| APPLICATION_REVIEW : "receives decision"
    ACCOUNT ||--o{ APPLICATION_REVIEW : "decides (admin)"
    ACCOUNT ||--o{ RIDE : "books (passenger)"
    ACCOUNT o|--o{ RIDE : "accepts (driver)"
    MOTORCYCLE o|--o{ RIDE : serves
    RIDE ||--|{ RIDE_EVENT : records
    RIDE ||--o| RIDE_PAYMENT : has
    RIDE ||--o| RIDE_FEEDBACK : receives
```

| Entity | Key design |
| --- | --- |
| ACCOUNT | UUID, unique email and phone, bcrypt password hash, and a role of passenger, driver or admin. Administrator and driver are roles of ACCOUNT. Shared identities make login uniqueness consistent. |
| MOTORCYCLE_MODEL | Unique normalized make/model label. MOTORCYCLE references its UUID rather than repeating the model label. |
| MOTORCYCLE | Required driver and model foreign keys and unique normalized plate. A driver may own zero or many motorcycles. Every motorcycle has exactly one driver. |
| DRIVER_APPLICATION and DRIVER_DOCUMENT | A motorcycle can have many attempts. Each submitted attempt has one private document per required category. |
| APPLICATION_REVIEW | Unique application foreign key, administrator foreign key, decision, explanation and timestamp. |
| RIDE and RIDE_EVENT | Passenger, optional assigned driver and motorcycle, route, fare in centavos, ride status, timestamps, and recorded transitions. The migration prevents more than one active ride per passenger or driver. |
| RIDE_PAYMENT and RIDE_FEEDBACK | At most one payment state and one passenger feedback record per ride. Earnings derive from paid rides. |

## Ride, fare and payment rules

The lifecycle is requested → accepted → arrived → ongoing → completed. A participant can cancel before a trip starts, and a scheduled job cancels unanswered requests after five minutes by default. A conditional update and serializable transaction prevent two drivers from claiming the same booking. Driver availability uses recent browser coordinates and a 10 km dispatch radius.

The fare is ₱50 for the first 2 km, ₱10/km for the next 7 km, and ₱15/km beyond that, rounded to centavos. The signed quote expires after five minutes and is bound to the passenger. The booking request uses a client idempotency key. A completed cash ride is pending until the assigned driver confirms it. An online payment can simulate failure and a later retry. A paid receipt and feedback are available after payment is confirmed. The backend stores a single payment state per ride, so repeating a confirmation cannot duplicate earnings.

## Security implementation

| Control | Implementation and demonstration |
| --- | --- |
| Identity and account roles | BCrypt cost 12, signed one-hour JWT, fixed algorithm/issuer/audience, account active check, and account-role checks at protected handlers. The public registration schema accepts the passenger and driver roles only. Demonstrate 401 without a token and 403 when a driver attempts an admin decision. |
| Record ownership | Ride detail and history filter by the signed-in passenger or assigned driver. Document access filters by the owning driver or requires administrator role. Demonstrate 404 when another driver requests a document. |
| Input and uploads | Zod schemas validate inputs and restrict enumerated values. Multer caps files at 5 MB each and restricts accepted field names. Signature/type checks precede storage. An oversized file returns 413. |
| Document handling | Evidence is stored in PostgreSQL and served only through authorized attachment downloads, with no-store headers. The API error handler omits stack traces and record contents. On driver deactivation, evidence is deleted. A production retention schedule for old attempts requires an explicit project policy. |
| Data integrity and access | PostgreSQL foreign keys, uniqueness and CHECK constraints, conditional state updates, Helmet headers, rate limiting, and a frontend origin allowlist. Use HTTPS when deploying. Keep JWT and admin credentials in the server environment. |

## Endpoint groups

The complete, current 40-operation contract is in [OpenAPI JSON](openapi.json). The [Final PDF report](ITE18_Dagdag_Exaure_Backend_FINAL.pdf) includes the field-level data dictionary, route and access matrix, project findings and test evidence.

| Purpose | Routes beneath /api |
| --- | --- |
| Account | POST /auth/register, POST /auth/login, GET/PATCH/DELETE /me |
| Verification | GET/POST /driver/applications, GET /verification/documents/{id}, GET /admin/applications, POST /admin/applications/{id}/review |
| Motorcycle catalog | GET/POST /motorcycle-models, GET/PATCH/DELETE /motorcycle-models/:id |
| Motorcycles | GET/POST /motorcycles, GET/PATCH/DELETE /motorcycles/:id |
| Driver availability | PATCH /driver/availability |
| Booking and trip | POST /rides/fare-estimate, GET/POST /rides, GET /rides/available, GET /rides/{id}, GET /rides/{id}/status-history, PATCH /rides/{id}/status |
| Payment and feedback | POST /rides/{id}/payment, POST /rides/{id}/feedback |

Swagger is served at /api/docs. Use the runnable contract above in place of the midterm's planned endpoint list. This implementation consolidates several resources into the current profile, ride and application endpoints. Motorcycles can be retired, and substantive edits invalidate eligibility until fresh evidence is approved. Pending applications can be withdrawn and their evidence deleted. The ride delete action cancels before trip start. Review decisions, confirmed payment state and ride status logs remain protected records. History returns the latest 100 rides. OAuth and password recovery are outside the course build.

## Instructor POI traceability

- Driver eligibility → **Driver application checklist** and three required upload fields.
- Approval and rejection → **Review lifecycle**, admin-only review endpoint, stored actor and decision, and driver status.
- Concrete security → **Security implementation** and the downloadable evidence and ownership steps in the demo.
- ERD → **Revised ERD**, the admin review relation, explicit driver-to-motorcycle cardinality, and the model lookup table.
- Architecture and AI → **Architecture** and the manual reviewer workflow.

## Acceptance demonstration

Run node docs/smoke.mjs after applying migrations and starting the API. The smoke flow covers passenger/driver account creation, admin rejection and resubmission, protected documents, approved availability, server quote, repeated booking, concurrent rider acceptance, trip completion, idempotent cash confirmation and feedback. In the frontend, repeat the flow with a passenger and driver in separate browser sessions and an admin signed into Swagger. Use synthetic documents and do not share the local credentials in the submission.

