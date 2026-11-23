"""Lunaria layered home, live links, and alternate text navigation."""
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("BASE", "http://localhost:3112")
PREVIEW_DIR = os.environ.get("STORY_PREVIEW_DIR")
CHAPTERS = {
    "Calendar": "/calendar",
    "Journal": "/journal",
    "My Journey": "/future",
    "My Story": "/story",
}
DOCK = {
    "ホーム": "/",
    "旅路": "/journey",
    "行動": "/actions",
    "トピック": "/topics",
    "マイページ": "/account",
}

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("PW_CHROME"))
    for width in (320, 390, 768, 1440):
        page = browser.new_page(viewport={"width": width, "height": 900}, reduced_motion="reduce")
        page.route("http://x.test/**", lambda route: route.abort())
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(BASE)
        expect(page).to_have_url(BASE + "/")
        expect(page.get_by_role("heading", name="LUNARIA")).to_be_visible()
        heading = page.get_by_role("heading", name="今日、どこから旅をはじめますか？")
        expect(heading).to_be_visible()
        opening = [
            page.get_by_text(line, exact=True).bounding_box()
            for line in (
                "わたしの人生という、ひとつの映画",
                "今日も、またひとつ。",
                "わたしの物語が、",
                "静かに続いていく。",
            )
        ]
        assert all(box is not None for box in opening)
        assert all(before["y"] + before["height"] <= after["y"] for before, after in zip(opening, opening[1:]))
        page.wait_for_function("document.querySelector('main img')?.naturalWidth > 0")
        photo = page.locator("main img").first
        frame = photo.bounding_box()
        assert frame and frame["height"] >= 740
        title = heading.bounding_box()
        assert title and title["x"] >= frame["x"] + frame["width"] * .30
        assert title["x"] + title["width"] <= frame["x"] + frame["width"] * .77 + 1
        assert heading.evaluate("element => element.scrollWidth <= element.clientWidth")
        assert page.evaluate("document.documentElement.scrollWidth") == width

        book = page.get_by_role("navigation", name="本の章")
        dock = page.get_by_role("navigation", name="メインナビゲーション")
        assert all(book.get_by_role("link").evaluate_all(
            "links => links.map(link => new DOMMatrix(getComputedStyle(link, '::after').transform).b < 0)"
        ))
        for menu, destinations in ((book, CHAPTERS), (dock, DOCK)):
            expect(menu.get_by_role("link")).to_have_count(len(destinations))
            for label, path in destinations.items():
                link = menu.get_by_role("link", name=label, exact=False)
                expect(link).to_have_attribute("href", path)
                bounds = link.bounding_box()
                assert bounds and bounds["height"] >= 44 and bounds["width"] >= 44
                assert frame["x"] <= bounds["x"] <= frame["x"] + frame["width"]
                assert frame["y"] <= bounds["y"] <= frame["y"] + frame["height"]

        if PREVIEW_DIR and width in (390, 1440):
            folder = Path(PREVIEW_DIR)
            folder.mkdir(parents=True, exist_ok=True)
            page.evaluate("Promise.all([...document.images].map(img => img.decode()))")
            page.screenshot(path=folder / f"layered-home-{width}.png", full_page=True)

        if width == 390:
            book.get_by_role("link", name="My Story", exact=False).focus()
            page.keyboard.press("Enter")
            expect(page).to_have_url(BASE + "/story")
            expect(page.get_by_role("heading", name="あなたのストーリー")).to_be_visible()
            expect(page.get_by_role("link", name="日々の記録を見る")).to_have_attribute("href", "/history")
            page.get_by_role("link", name="本に戻る").click()

            for label, path in list(CHAPTERS.items())[:3]:
                book.get_by_role("link", name=label, exact=False).click()
                expect(page).to_have_url(BASE + path)
                page.go_back()
                expect(page).to_have_url(BASE + "/")

            page.get_by_role("link", name="今週のテーマ", exact=False).click()
            expect(page).to_have_url(BASE + "/topics#weekly-theme")
            expect(page.get_by_role("link", name="探索を開く")).to_have_attribute("href", "/explore")
            page.go_back()

            for label, path in list(DOCK.items())[1:]:
                dock.get_by_role("link", name=label).click()
                expect(page).to_have_url(BASE + path)
                expect(dock.get_by_role("link", name=label)).to_have_attribute("aria-current", "page")
                expect(dock.get_by_role("link", name="記録")).to_have_attribute("href", "/history")
                page.go_back()

            page.get_by_text("文字で表示・プロローグ", exact=True).click()
            page.get_by_role("checkbox", name="演出を減らす").check()
            page.reload()
            page.get_by_text("文字で表示・プロローグ", exact=True).click()
            expect(page.get_by_role("checkbox", name="演出を減らす")).to_be_checked()
            page.get_by_role("link", name="プロローグを読む").click()
            expect(page).to_have_url(BASE + "/intro")
            page.get_by_role("button", name="次へ").click()
            expect(page.get_by_text("人生は一度きり。", exact=False)).to_be_visible()
            page.get_by_role("link", name="本に戻る").click()
            expect(page).to_have_url(BASE + "/")

        if width == 1440:
            book.get_by_role("link", name="My Journey", exact=False).click()
            expect(page).to_have_url(BASE + "/future")
            page.emulate_media(forced_colors="active")
            page.go_back()
            expect(book.get_by_role("link", name="Journal", exact=False)).to_be_visible()

        assert not errors, errors
        page.close()
    browser.close()
print("Layered home passed at 320, 390, 768 and 1440px")
