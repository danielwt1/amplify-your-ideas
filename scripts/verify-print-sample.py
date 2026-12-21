#!/usr/bin/env python3
"""Compare a real workshop download to the reproducible CLI STL."""
import argparse, hashlib, json, os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

parser=argparse.ArgumentParser()
parser.add_argument("fixture", type=Path)
args=parser.parse_args()
fixture=args.fixture
report=json.loads((fixture/"shadowverse-print-report.json").read_text())
with sync_playwright() as p:
    options={"args":["--no-sandbox","--no-proxy-server","--enable-unsafe-swiftshader","--use-gl=angle","--use-angle=swiftshader"]}
    if os.getenv("SCULPT_BROWSER"):options["executable_path"]=os.environ["SCULPT_BROWSER"]
    browser=p.chromium.launch(**options)
    page=browser.new_page(viewport={"width":1440,"height":980},accept_downloads=True)
    page.goto(os.getenv("SCULPT_URL","http://127.0.0.1:4196/") + "#taller/pintura")
    for author in ["A","B"]:
        page.evaluate("([k,v])=>localStorage.setItem(k,v)",[f"shadowverse-sculptor-{author}-v1",(fixture/f"sculptor-{author.lower()}.json").read_text()])
    page.reload()
    page.evaluate("location.hash='#taller/escultura'");page.locator("#viewer canvas").wait_for()
    page.locator("#combine").click()
    page.locator("#sculpt-fusion-mode").select_option("organic")
    page.locator("#assembly-height").fill(str(report["heightMm"]))
    page.locator("#check-print").click()
    expect(page.locator("#print-report")).to_be_visible()
    with page.expect_download() as download:
        page.locator("#assembly-stl").click()
    stl=download.value.path().read_bytes()
    assert hashlib.sha256(stl).hexdigest()==report["sha256"],"STL CLI vs workshop differs"
    print("OK: workshop STL matches CLI SHA-256",report["sha256"])
    browser.close()
