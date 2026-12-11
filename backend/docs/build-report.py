"""Build the submission PDF from the shipped schema, OpenAPI and test transcript."""
from pathlib import Path
import os
import json
import re
from xml.sax.saxutils import escape

from reportlab.graphics.shapes import Drawing, Line, Rect, String
from reportlab.lib import colors
from reportlab.lib.enums import TA_JUSTIFY
from reportlab.lib.pagesizes import letter
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    HRFlowable, KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle,
)

root = Path(__file__).resolve().parent
source = root.parent
output = root / "ITE18_Dagdag_Exaure_Backend_FINAL.pdf"
spec = json.loads((root / "openapi.json").read_text(encoding="utf-8"))
schema = (source / "prisma/schema.prisma").read_text(encoding="utf-8")
transcript = (root / "test-results.txt").read_text(encoding="utf-8")

font_dir = Path(os.environ.get("SAKAY_REPORT_FONT_DIR", Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"))
for name, filename in {
    "Arial": "arial.ttf", "Arial-Bold": "arialbd.ttf",
    "Times-New-Roman": "times.ttf", "Times-New-Roman-Bold": "timesbd.ttf",
    "Courier-New": "cour.ttf",
}.items():
    pdfmetrics.registerFont(TTFont(name, str(font_dir / filename)))

navy = colors.HexColor("#14283B")
ink = colors.HexColor("#000000")
muted = colors.HexColor("#333333")
teal = colors.HexColor("#223B55")
pale = colors.HexColor("#F0F4F8")
border = colors.HexColor("#D7E3E8")
styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name="CourseKicker", fontName="Arial-Bold", fontSize=10, leading=13, textColor=teal, spaceAfter=12))
styles.add(ParagraphStyle(name="CoverTitle", fontName="Arial-Bold", fontSize=36, leading=39, textColor=navy, spaceAfter=18))
styles.add(ParagraphStyle(name="CoverSub", fontName="Arial", fontSize=16, leading=22, textColor=muted, spaceAfter=15))
styles.add(ParagraphStyle(name="SectionTitle", fontName="Arial-Bold", fontSize=14, leading=18, textColor=navy, spaceAfter=14))
styles.add(ParagraphStyle(name="Sub", fontName="Arial-Bold", fontSize=11.5, leading=14, textColor=teal, spaceBefore=9, spaceAfter=5))
styles.add(ParagraphStyle(name="Copy", fontName="Times-New-Roman", fontSize=10, leading=12, alignment=TA_JUSTIFY, textColor=ink, spaceAfter=9))
styles.add(ParagraphStyle(name="Cell", fontName="Arial", fontSize=8.5, leading=11.5, textColor=ink, splitLongWords=True))
styles.add(ParagraphStyle(name="CellHeader", fontName="Arial-Bold", fontSize=8.5, leading=11.5, textColor=colors.white))
styles.add(ParagraphStyle(name="CodeCell", fontName="Courier-New", fontSize=7.8, leading=11, textColor=navy, splitLongWords=True))
styles.add(ParagraphStyle(name="CaptionCustom", fontName="Arial", fontSize=8.5, leading=12, textColor=muted, spaceBefore=7, spaceAfter=8))
story = []
width = 468

def paragraph(content, style="Copy"):
    return Paragraph(escape(content).replace("\n", "<br/>"), styles[style])

def p(content, style="Copy"):
    story.append(paragraph(content, style))

def sub(content):
    p(content, "Sub")

def section(label, title):
    story.append(PageBreak())
    p(label, "CourseKicker")
    p(title, "SectionTitle")

def table(headers, rows, fractions):
    cells = [[paragraph(value, "CellHeader") for value in headers]]
    cells += [[paragraph(str(value), "Cell") for value in row] for row in rows]
    grid = Table(cells, colWidths=[width * amount for amount in fractions], repeatRows=1, hAlign="LEFT")
    grid.setStyle(TableStyle([
        ("BACKGROUND", (0,0), (-1,0), navy),
        ("ROWBACKGROUNDS", (0,1), (-1,-1), [colors.white,pale]),
        ("LINEBELOW", (0,0), (-1,-1), .35, border),
        ("VALIGN", (0,0), (-1,-1), "TOP"),
        ("TOPPADDING", (0,0), (-1,-1), 3),
        ("BOTTOMPADDING", (0,0), (-1,-1), 3),
    ]))
    story.extend([grid, Spacer(1, 8)])

def box_diagram(labels):
    diagram = Drawing(width, 65)
    gap = 12
    size = (width - (len(labels)-1)*gap)/len(labels)
    for index, (title, description) in enumerate(labels):
        x = index*(size+gap)
        diagram.add(Rect(x, 12, size, 42, rx=5, ry=5, fillColor=pale, strokeColor=teal))
        diagram.add(String(x+size/2, 37, title, fontName="Arial-Bold", fontSize=8.5, textAnchor="middle", fillColor=navy))
        diagram.add(String(x+size/2, 24, description, fontName="Arial", fontSize=7.3, textAnchor="middle", fillColor=muted))
        if index != len(labels)-1:
            diagram.add(Line(x+size,33,x+size+gap,33,strokeColor=teal))
            diagram.add(Line(x+size+gap-4,35,x+size+gap,33,strokeColor=teal))
            diagram.add(Line(x+size+gap-4,31,x+size+gap,33,strokeColor=teal))
    story.append(diagram)

def full_erd():
    drawing = Drawing(width, 211)
    positions = {
        "Account": (0, 156), "MotorcycleModel": (0, 56),
        "Motorcycle": (129, 56), "Ride": (129, 156),
        "DriverApplication": (256, 56), "RideEvent": (256, 174),
        "RidePayment": (256, 139), "RideFeedback": (256, 104),
        "ApplicationReview": (370, 56), "DriverDocument": (370, 15),
    }
    box_width, box_height = 96, 25
    def connect(points):
        for first, second in zip(points, points[1:]):
            drawing.add(Line(*first, *second, strokeColor=teal, strokeWidth=1))
    def horizontal(first, second):
        x, y = positions[first]
        to_x, to_y = positions[second]
        bend = (x + box_width + to_x) / 2
        connect([(x+box_width,y+12), (bend,y+12), (bend,to_y+12), (to_x,to_y+12)])
    for a, b in [("Account","Ride"), ("MotorcycleModel","Motorcycle"), ("Motorcycle","DriverApplication"),
                 ("Ride","RideEvent"), ("Ride","RidePayment"), ("Ride","RideFeedback"), ("DriverApplication","ApplicationReview"),
                 ("DriverApplication","DriverDocument")]:
        horizontal(a, b)
    connect([(40,156), (40,106), (145,106), (145,81)])
    connect([(199,81), (199,156)])
    connect([(40,181), (40,205), (465,205), (465,81)])
    for label, (x,y) in positions.items():
        drawing.add(Rect(x,y,box_width,box_height,rx=4,ry=4,fillColor=pale,strokeColor=teal))
        drawing.add(String(x+box_width/2,y+9,label,fontName="Arial-Bold",fontSize=8,textAnchor="middle",fillColor=navy))
    story.append(drawing)

def banner(canvas, document):
    page = document.page
    canvas.drawImage(str(root / "report-letterhead.png"), 73.5, 792 - 121.65, width=451.5, height=84.75)
    if page == 1:
        cover_lines = [
            (204, "Times-New-Roman-Bold", 15, "ITE 18 – Application Development and Emerging Technologies"),
            (238, "Arial-Bold", 22, "FINAL PROJECT DOCUMENTATION"),
            (263, "Arial-Bold", 15, "BACKEND TRACK"),
            (284, "Times-New-Roman", 12, "Sakay Motorcycle Ride Service"),
            (318, "Times-New-Roman", 13, "Joseph Rei A. Exaure"),
            (336, "Times-New-Roman", 13, "Zedric A. Dagdag"),
            (376, "Times-New-Roman", 12, "Specialization: Backend"),
            (411, "Times-New-Roman", 12, "Course & Section: ITE 18 - AQGW1"),
            (429, "Times-New-Roman", 12, "Instructor: Glaicel Araneta"),
            (447, "Times-New-Roman", 12, "Revision Date: 12/12/2026"),
            (482, "Times-New-Roman", 12, "1st Semester, A.Y. 2026–2027"),
        ]
        for top, font, size, label in cover_lines:
            canvas.setFont(font, size)
            canvas.drawCentredString(306, 792 - top, label)
        return
    canvas.setStrokeColor(border)
    canvas.line(72, 43, 540, 43)
    canvas.setFont("Arial", 8)
    canvas.setFillColor(muted)
    canvas.drawString(72, 31, f"ITE 18 – Final Project Documentation / Page {page-1}")

section("I. PROJECT OVERVIEW", "Scope, objectives, and actors")
p("Sakay gives passengers a fare before booking and creates a trip record that both participants can retrieve. It also gives drivers a clear route from submitting motorcycle evidence to going online.")
table(["Objective", "Implemented behavior"], [
    ("Reliable booking", "Compute a road-distance quote on the server. Persist ride state, assignment, cancellation and status history."),
    ("Driver eligibility", "Collect a license, motorcycle OR/CR and NBI clearance. Record the administrator's decision and expose corrections to the applicant."),
    ("Protected data", "Use signed bearer tokens, role and ownership checks, upload limits and private attachment retrieval."),
    ("Recoverable payment flow", "Separate ride completion from payment. Support cash confirmation, simulated wallet failure and retry, and passenger feedback.")
], [.28,.72])
table(["Actor","Responsibilities"], [
    ("Passenger","Registers, requests a fare, books, updates an open request, cancels before the trip starts, and manages feedback after payment."),
    ("Driver","Submits evidence for each motorcycle, tracks verification, manages vehicles, reports location, accepts rides, and confirms cash receipt."),
    ("Administrator","Signs in through Swagger, reviews driver evidence and maintains unused catalog entries."),
    ("System","Validates requests, expires unanswered rides, records lifecycle events and provides authoritative payment state.")
], [.22,.78])
p("The course build uses simulated wallet payments and human document review. It has no AI or government database integration. Both Nuxt clients use the same API. Browser location and an available routing service are required for the live dispatch demonstration.")

section("II. SYSTEM DESIGN & DEVELOPMENT  /  A", "Architecture and driver verification")
box_diagram([("Nuxt clients","Web and mobile layouts"),("NestJS API","Controllers and policies"),("Prisma","Queries and transactions"),("PostgreSQL","Records and evidence")])
p("Nuxt proxies requests to the shared API. NestJS binds routes, applies request protections, validates payloads and executes account, verification, catalog and ride operations. Prisma interacts with PostgreSQL. A configured road routing service provides route distance. Swagger is the review interface for administrators.")
table(["Driver submits", "Reviewer checks"], [
    ("Account name, email and Philippine mobile number", "The account name agrees with the license and clearance."),
    ("Current motorcycle driver's license", "Name, photo, expiration and permission to operate a motorcycle."),
    ("Motorcycle OR/CR", "Applicant owns the motorcycle in this course scope. Match the registered owner, plate and motorcycle."),
    ("Current NBI clearance", "Check that the applicant name matches and the clearance is readable and current."),
    ("Make/model, color and plate", "Cross-check the submitted vehicle against its evidence. The plate is normalized and unique.")
], [.43,.57])
p("The API requires one PDF, JPEG or PNG per evidence category, limits files to 5 MB each and checks declared type and file signature. The administrator checks readability and content, then approves or rejects the specific vehicle. A rejection needs a reason category and explanation. The driver submits corrected evidence in a new attempt. A pending attempt allows replacement or withdrawal. Withdrawal removes its files.")
p("Rejection categories: expired license, wrong license class, identity mismatch, plate mismatch, registration mismatch, invalid clearance, unreadable document, or other with explanation.")
p("NestJS keeps the API and tooling in TypeScript with the clients. PostgreSQL supports the required foreign keys, unique constraints and concurrent ride updates. Prisma keeps the model and migrations reviewable. NestJS serves JSON and file attachments. Nuxt supplies the views.")

section("II. SYSTEM DESIGN & DEVELOPMENT  /  B", "Entity relationships and normalization")
full_erd()
p("Lines represent foreign-key relationships. The table specifies optionality, cardinality, and account roles.", "CaptionCustom")
table(["Parent", "Related record", "Cardinality and reference"], [
    ("Account (driver)","Motorcycle","One driver to zero or many motorcycles. Each motorcycle has one driverId."),
    ("MotorcycleModel","Motorcycle","One model to zero or many motorcycles. Each motorcycle has one modelId."),
    ("Motorcycle","DriverApplication","One motorcycle to zero or many attempts. Each attempt has one motorcycleId."),
    ("DriverApplication","DriverDocument","One submitted attempt to three evidence files. Withdrawn or deactivated attempts may have none."),
    ("DriverApplication","ApplicationReview","One attempt to zero or one decision, enforced by the unique applicationId."),
    ("Account (admin)","ApplicationReview","One administrator to zero or many decisions. Each decision has one adminId."),
    ("Account (passenger)","Ride","One passenger to zero or many rides. Required passengerId."),
    ("Account (driver) / Motorcycle","Ride","Each ride has zero or one driver and motorcycle. Both are assigned on acceptance."),
    ("Ride","RideEvent","A ride has a creation event and one event per change in lifecycle state."),
    ("Ride","RidePayment / RideFeedback","A ride has up to one payment and up to one passenger feedback record.")
], [.23,.24,.53])
section("II. SYSTEM DESIGN & DEVELOPMENT  /  B", "Data dictionary")
p("Accounts share identity and role. Motorcycle model labels live in a lookup table. Evidence, review, payment and feedback are separate entities with their own constraints. Route geometry, coordinates, and the application vehicle snapshot are JSON values. The snapshot duplicates values intentionally so a later vehicle edit cannot change what the reviewer saw.")
p("Two partial unique indexes restrict active bookings per passenger and driver. Application and ride writes use serializable transactions where simultaneous writes can change the result.")
p("Primary implementation references: prisma/schema.prisma and both SQL migrations. The following dictionary is generated from the shipped Prisma model. Types with a question mark are nullable.")

relationships = {
    "Account":"Identity, role, contact details, password hash and driver availability.",
    "MotorcycleModel":"Shared catalog of normalized make/model labels.",
    "Motorcycle":"Equipment owned by one driver. Updates can require evidence review again.",
    "DriverApplication":"A verification attempt, status and frozen vehicle details.",
    "DriverDocument":"Private uploaded evidence, kept behind an authenticated attachment route.",
    "ApplicationReview":"Final decision, administrator, optional rejection explanation and decision time.",
    "Ride":"Booking, participants, route, quoted fare, payment method and trip status.",
    "RideEvent":"Append-only status log. The actor is absent for scheduled expiry.",
    "RidePayment":"Payment state and confirmation time.",
    "RideFeedback":"Passenger rating and written feedback for a paid ride.",
}
model_matches = list(re.finditer(r"^model (\w+) \{\n(.*?)^\}", schema, flags=re.M | re.S))
def constraints(options):
    if not options:
        return "—"
    return options.replace("@id","PK").replace("@unique","unique").replace("@default","default").replace("@relation","FK")

for match in model_matches:
    name, block = match.groups()
    if name in ("Motorcycle", "DriverDocument", "Ride", "RideEvent"):
        section("II. SYSTEM DESIGN & DEVELOPMENT  /  B", "Data dictionary (continued)")
    start = len(story)
    sub(name)
    p(relationships[name], "CaptionCustom")
    rows = []
    for field in block.strip().splitlines():
        words = field.strip().split(maxsplit=2)
        if len(words) < 2 or words[0].startswith("@@") or words[1].endswith("[]"):
            continue
        key, kind, *rule = words
        if kind.rstrip("?") in relationships and not (rule and "fields:" in rule[0]):
            continue
        rows.append((key, kind, constraints(rule[0] if rule else "")))
    table(["Field", "Type or relation", "Schema constraints"], rows, [.29,.21,.5])
    block_items = story[start:]
    story[start:] = [KeepTogether(block_items)]
p("SQL checks add rating 1–5 and nonnegative fares with positive route distance. The lookup and attachment pairs use uniqueness. The SQL migrations remain the authoritative definitions of indexes and database constraints.")

section("II. SYSTEM DESIGN & DEVELOPMENT  /  C", "REST API and lifecycle operations")
p("Requests and JSON responses are documented in docs/openapi.json. Locally, the same specification is served through Swagger at /api/docs, with request schemas, authorization guidance, tagged operations and representative errors.")
table(["Resource", "Create / Read / Update / Delete semantics"], [
    ("Account","Register / retrieve own profile / edit contact and payment preference / deactivate, anonymize identity and remove evidence."),
    ("Motorcycle model","Create / list or read / rename unused entries / remove unused entries. Linked records preserve history."),
    ("Motorcycle","Register / list or read / edit and require new review / retire without removing past rides."),
    ("Application and evidence","Submit all files / read or download with permission / replace a pending file / withdraw pending attempt and purge its evidence."),
    ("Ride","Book / list, read and check timeline / amend open payment method or advance the state / cancel before the trip starts."),
    ("Feedback","Create / read / edit / delete by the passenger who owns the ride."),
    ("Payments, review, ride events","Payment transitions record confirmation or simulated failure. Review decisions and ride events are audit records created through workflow actions. API clients cannot arbitrarily overwrite or erase them.")
], [.25,.75])
sub("Request and response examples")
p('POST /api/auth/login  {"identifier":"rider@example.test","password":"example-password","role":"passenger"}', "CodeCell")
p('201 Created (abridged)  {"token":"<signed-access-token>","user":{"id":"<uuid>","role":"passenger","fullName":"Demo Rider"}}', "CodeCell")
story.append(Spacer(1,5))
p('GET /api/me without a bearer token', "CodeCell")
p('401 Unauthorized  {"message":"Sign in to continue","error":"Unauthorized","statusCode":401}', "CodeCell")
sub("Expected execution paths")
p("Passenger: estimate, book, assigned driver accepts and arrives, starts and completes the trip, then payment and feedback. A nonaccepted request expires after five minutes by default. A driver may record a no-show after waiting five minutes at pickup.")
p("Fare: PHP 50 for 2 km, PHP 10 per km for the next 7 km, and PHP 15 per km thereafter. Store centavos as integers. A five-minute signed quote binds the amount to the passenger. Booking retries with the same key return the same ride.")

section("II. SYSTEM DESIGN & DEVELOPMENT  /  C", "Endpoint catalog")
endpoints = []
for path, methods in spec["paths"].items():
    for verb, operation in methods.items():
        endpoints.append((verb.upper(),path,operation["summary"],operation["description"].removeprefix("Access: ")))
table(["Method","Route","Behavior","Access"], endpoints, [.10,.31,.34,.25])

section("II. SYSTEM DESIGN & DEVELOPMENT  /  D–E", "Security, hosting, and testing")
table(["Control", "Implementation or operating requirement"], [
    ("Credential protection","bcrypt cost 12. HS256 JWTs expire after one hour and require the expected issuer and audience. Each authenticated call checks whether the account is still active."),
    ("Authorization","Handlers enforce role, ownership and allowed workflow state. Upload authorization runs before the file interceptor. Admin creation uses server environment settings."),
    ("Input and error handling","Zod validates parsed inputs. Multer restricts files and allowed fields. The API maps common failures to 400, 401, 403, 404, 409, 413, 415 and 429, and suppresses raw internal errors."),
    ("Sensitive documents","Private PostgreSQL bytes. Only the owner or an administrator may download. Attachments are sent with no-store headers. Use synthetic evidence in a demonstration."),
    ("Network and storage","Local backend binds to loopback. For public hosting, terminate HTTPS at an ingress, require encrypted database connections and enable storage and backup encryption. Keep JWT and administrator secrets in the hosting environment."),
    ("Deployment and backup","The Dockerfile builds the API. Compose provides PostgreSQL locally. DEPLOYMENT.md describes migration, seed, backup and restore procedures. A live public host has not been verified."),
    ("Version control","Keep migrations, API changes and reports under source control. Use one branch per change, keep .env out of Git and tag the submission release. Confirm the final code is pushed to the class repository.")
], [.28,.72])
sub("Test method")
p("The automated smoke script uses real PostgreSQL, synthetic accounts and bearer tokens. It exercises the running API through HTTP. The suite covers successful writes, forbidden actions, file validation, scheduled expiry, idempotency, concurrent acceptance and the published OpenAPI contract. Store only the status transcript in the submission.")

section("III. ETHICAL AND PROFESSIONAL CONSIDERATIONS", "Evidence handling and safeguards")
p("Driver identity files contain personal information. Collect only the evidence required by the checklist. Limit downloads to the owner and privileged reviewers. Keep passwords, tokens and document bytes out of published logs and artifacts.")
p("Applicant deactivation removes evidence and anonymizes the identity record while retaining trip and review references. Withdrawal purges pending evidence. A real deployment needs a defined retention period for files associated with completed or rejected reviews, access review, user notice, and encrypted storage and backups.")
p("Show paid status only after confirmed cash or a successful wallet simulation. Tell the passenger the online workflow is simulated. Clearly distinguish a human review of submitted evidence from official government verification.")
p("The quote reproduces the project's selected fare rules. It should be described as the course fare schedule. Review the licenses and usage terms for routing, location search and third-party software before operating a public service.")

section("IV. FINAL RESULTS AND FINDINGS", "Verification evidence")
for line in transcript.splitlines():
    if line.strip():
        p(line, "CodeCell")
        story.append(Spacer(1, 3))
sub("Findings")
p("The suite demonstrates that an applicant cannot approve themselves or retrieve another driver's evidence. It also shows that ride acceptance is mutually exclusive, that payment confirmation can be retried without duplicating records, and that cancellation or retirement preserves the trip history.")
p("The packaged OpenAPI file is exported from the running server. The test suite validates that every registered operation declares access and response content, and every request with a body documents that body. Test evidence describes API behavior and does not claim browser coverage for each new management operation.")

section("V. CONCLUSIONS AND RECOMMENDATIONS", "Submission and follow-through")
p("The final backend supports passenger and driver accounts, human verification, motorcycle and catalog management, ride state, payment and feedback. Application decisions and ride status events remain auditable. The five instructor points are addressed by the driver checklist, recorded administrator decisions, concrete security controls, revised ERD and layered architecture.")
table(["Item", "Status or next action"], [
    ("API, schema, CRUD, Swagger", "Built and exercised locally. Administrative and audit records use guarded workflows and domain-appropriate deletion."),
    ("Deployment", "Assign a course host, configure HTTPS, database and backup encryption, and capture evidence from the live deployment."),
    ("Team contributions and defense", "Confirm the contribution record with both students. Prepare a reviewer, driver and passenger demonstration using synthetic data."),
    ("Repository and submission", "Confirm the final release is in the course GitHub repository. Submit this PDF with the backend ZIP according to the separate Final brief.")
], [.34,.66])
sub("Submission references")
p("Sakay backend README, DEPLOYMENT.md, docs/openapi.json, docs/test-results.txt, docs/smoke.mjs, prisma/schema.prisma and SQL migrations.")
p("Midterm baseline: ITE18_Dagdag_Exaure_Backend_MIDTERM.pdf. Course brief: ITE 18 - Backend-2026.pdf. The Final document format is subject to the separate Final brief.")

doc = SimpleDocTemplate(str(output), pagesize=letter, rightMargin=66, leftMargin=66,
                        topMargin=120, bottomMargin=55, title="Sakay — Final Backend Project Report",
                        author="Joseph Rei A. Exaure and Zedric A. Dagdag")
doc.build(story, onFirstPage=banner, onLaterPages=banner)
print(output)


