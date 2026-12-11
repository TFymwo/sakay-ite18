"""Exercise real Sakay browser flows. Uses synthetic accounts and a fixed Butuan location."""
from io import BytesIO
from pathlib import Path
import os
import re
import secrets
import string
import time

from playwright.sync_api import expect, sync_playwright
from reportlab.pdfgen import canvas

BASE = os.environ["SAKAY_PUBLIC_URL"].rstrip("/")
private = Path(os.environ["LOCALAPPDATA"]) / "SakayPreview" / "demo.env"
config = dict(line.split("=", 1) for line in private.read_text().splitlines() if "=" in line)
admin_email = os.environ.get("ADMIN_EMAIL", config["ADMIN_EMAIL"])
admin_password = os.environ.get("ADMIN_PASSWORD", config["ADMIN_PASSWORD"])
suffix = "".join(secrets.choice(string.digits) for _ in range(7))
password = "Sakay!" + secrets.token_hex(8)
plate = "UI" + suffix
point = {"latitude": 8.9478, "longitude": 125.5426}

def goto(page, path):
    response = page.goto(BASE + path, wait_until="domcontentloaded")
    assert response.ok, f"{path}: HTTP {response.status}"

def call(client, path, payload=None, token=None, method=None):
    headers = {"Authorization": "Bearer " + token} if token else {}
    response = client.fetch(BASE + "/api" + path, method=method or ("POST" if payload is not None else "GET"),
                            data=payload, headers=headers)
    assert response.ok, f"{path}: HTTP {response.status}"
    return response.json()

def book(browser):
    form = browser.locator(".book-card")
    for field, location in (("pickup", "Guingona Park"), ("destination", "SM City Butuan")):
        form.locator("#ride-" + field).fill(location)
        form.locator(".search-location-button").nth(0 if field == "pickup" else 1).click()
        option = form.locator(".location-suggestions button").first
        expect(option).to_be_visible(timeout=20000)
        option.click()
    form.locator("button[type=submit]").click()
    browser.wait_for_url("**/passenger/booking", timeout=25000)
    browser.get_by_role("button", name="Proceed").click()
    browser.wait_for_url("**/passenger/booking/summary")

def register(browser, role, index):
    goto(browser, "/auth/signup?role=" + role)
    browser.locator(f"#{role}-fullname").fill(f"Demo {role.title()} {suffix}")
    browser.locator(f"#{role}-email").fill(f"ui.{role}.{suffix}@example.test")
    browser.locator(f"#{role}-phone").fill(f"09{index}0{suffix}")
    browser.locator(f"#{role}-password").fill(password)
    browser.locator(f"#{role}-confirm-password").fill(password)
    if role == "passenger":
        browser.locator("#passenger-terms").check()
    browser.locator("form button[type=submit]").click()

def evidence_upload(browser):
    browser.locator("#motorcycle-model").fill("Honda Click 125")
    browser.locator("#plate-number").fill(plate)
    browser.locator("#motorcycle-color").fill("Black")
    for label, filename in zip(("one","two","three"), ("license","registration","clearance")):
        payload = BytesIO()
        pdf = canvas.Canvas(payload)
        pdf.drawString(54,720,"Sakay class demonstration: synthetic " + filename)
        pdf.drawString(54,698,"This file is not an identity or registration record.")
        pdf.save()
        browser.locator("#doc-" + label).set_input_files({"name": filename + ".pdf", "mimeType": "application/pdf", "buffer": payload.getvalue()})
    browser.locator("#driver-terms").check()
    browser.locator("form button[type=submit]").click()
    browser.wait_for_url("**/driver-verification/status", timeout=20000)

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel="chrome",headless=True)
    passenger_context = browser.new_context(permissions=["geolocation"], geolocation=point, viewport={"width": 1200,"height": 900})
    driver_context = browser.new_context(permissions=["geolocation"], geolocation=point, viewport={"width": 1200,"height": 900})
    admin_context = browser.new_context()
    passenger = passenger_context.new_page()
    driver = driver_context.new_page()
    swagger = admin_context.new_page()
    try:
        goto(swagger, "/api/docs/")
        expect(swagger.locator(".swagger-ui .info .title")).to_contain_text("Sakay Backend", timeout=20000)
        reviewer = call(admin_context.request,"/auth/login", {"identifier":admin_email,"password":admin_password,"role":"admin"})["token"]
        register(driver, "driver", 7)
        evidence_upload(driver)
        expect(driver.get_by_role("heading", name="Verification Pending")).to_be_visible()
        queue = call(admin_context.request,"/admin/applications",token=reviewer)
        application = next(item for item in queue if item["motorcycle"]["plate"] == plate)
        attachment_path = "/api/verification/documents/" + application["documents"][0]["id"]
        attachment = admin_context.request.get(BASE + attachment_path,headers={"Authorization":"Bearer " + reviewer})
        assert attachment.ok and attachment.body().startswith(b"%PDF")
        call(admin_context.request,"/admin/applications/" + application["id"] + "/review",
             {"decision":"rejected","reasonCode":"PLATE_MISMATCH","details":"Synthetic rejection during public validation"},reviewer)
        expect(driver.get_by_text("PLATE_MISMATCH", exact=False)).to_be_visible(timeout=12000)
        driver.get_by_role("link", name="Submit driver documents").click()
        evidence_upload(driver)
        queue = call(admin_context.request,"/admin/applications",token=reviewer)
        second = next(item for item in queue if item["motorcycle"]["plate"] == plate)
        assert second["id"] != application["id"]
        call(admin_context.request,"/admin/applications/" + second["id"] + "/review",{"decision":"approved"},reviewer)
        driver.get_by_role("link", name="Go to Driver Dashboard").click(timeout=15000)
        driver.wait_for_url("**/driver/dashboard")
        print("PASS live Swagger, admin document review, rejection, resubmission and driver approval", flush=True)

        register(passenger, "passenger", 8)
        passenger.wait_for_url("**/passenger",timeout=20000)
        book(passenger)
        passenger.get_by_role("button",name="Confirm Booking").click()
        passenger.wait_for_url("**/passenger/ride",timeout=20000)
        driver.get_by_role("button",name="Go Online",exact=True).click()
        expect(driver.get_by_role("switch",name="Go offline")).to_have_attribute("aria-checked","true",timeout=20000)
        goto(driver,"/driver/requests")
        offer = driver.locator("article").filter(has_text=f"Demo Passenger {suffix}")
        offer.get_by_role("button",name="Accept",exact=True).click(timeout=20000)
        driver.wait_for_url("**/driver/my-ride")
        for label in ["Arrived","Start Ride","End Trip"]:
            driver.get_by_role("button",name=label,exact=isinstance(label,str)).first.click(timeout=15000)
        passenger.get_by_role("link",name="View payment details").click(timeout=15000)
        expect(passenger.get_by_text("PENDING", exact=True)).to_be_visible()
        driver.get_by_role("button",name="Confirm cash received").click()
        passenger.get_by_role("link",name="Rate ride").click(timeout=15000)
        passenger.get_by_role("button",name=re.compile("5 star",re.I)).click()
        passenger.locator("textarea").fill("Synthetic live browser test")
        passenger.get_by_role("button",name=re.compile("submit",re.I)).click()
        passenger.wait_for_url("**/passenger/ride/thank-you")
        print("PASS live browser booking, dispatch, ride progression, cash payment and feedback",flush=True)
    except Exception:
        for name, page in (("passenger",passenger),("driver",driver),("admin",swagger)):
            print(name, page.url, flush=True)
            if name != "admin":
                errors = page.locator('[role=alert], .action-feedback').evaluate_all("(elements) => elements.map(element => element.textContent)")
                if errors:
                    print(name, "alerts:",errors,flush=True)
        raise
    finally:
        browser.close()

