#!/usr/bin/env python3
"""Captures the v1.6.0 personalization surfaces (dashboard, editor, settings).

Builds on scripts/visual/capture.py: same fixtures, same seeding, but it walks
the UI with real clicks instead of capturing one frame per scenario, so the
dashboard editor and the settings search are captured as a person would see
them.

Usage:
  python3 scripts/visual/capture_personalization.py --base-url http://localhost:8081 --out docs/v1.6.0/personalization

Requires the same setup as capture.py (playwright + a Chromium binary, or
CHROMIUM_PATH pointing at one).
"""
import argparse
import json
import os
import sys
from pathlib import Path
from urllib.parse import urlparse

sys.path.insert(0, str(Path(__file__).parent / 'visual'))
import fixtures  # noqa: E402

from playwright.sync_api import sync_playwright  # noqa: E402

LOCATION_KEY = '@mu_weather/last_location_v1'
SETTINGS_KEY = '@mu_weather/settings_v1'
ONBOARDED_KEY = '@mu_weather/onboarded_v1'


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('--base-url', default='http://localhost:8081')
    parser.add_argument('--out', default='visual-out/personalization')
    parser.add_argument('--width', type=int, default=390)
    parser.add_argument('--height', type=int, default=844)
    args = parser.parse_args()

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    executable = os.environ.get('CHROMIUM_PATH')
    launch_args = ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader',
                   '--use-angle=swiftshader', '--enable-unsafe-swiftshader']

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=executable or None, args=launch_args, headless=True)

        # ── 1. first launch: the setup flow, at its first step ──
        context = browser.new_context(viewport={'width': args.width, 'height': args.height})
        seed_first_launch = (
            "try { localStorage.setItem(%r, %r); } catch (e) {}"
            % (LOCATION_KEY, json.dumps(fixtures.location()))
        )
        context.add_init_script(seed_first_launch)
        _route_fixtures(context, args.base_url)
        page = context.new_page()
        page.goto(args.base_url, wait_until='networkidle')
        page.wait_for_timeout(2500)
        page.screenshot(path=str(out / '01-setup-language.png'))

        # Walk to the location step and the dashboard step for the record.
        for index, name in ((1, '02-setup-welcome'), (2, '03-setup-location'),
                            (4, '05-setup-dashboard')):
            for _ in range(index):
                page.get_by_text('Continue', exact=True).click()
                page.wait_for_timeout(400)
            page.screenshot(path=str(out / f'{name}.png'))
            # Back to the start for the next hop.
            for _ in range(index):
                page.get_by_text('Back', exact=True).click()
                page.wait_for_timeout(300)
        context.close()

        # ── 2. configured install: home + dashboard editor ──
        context = browser.new_context(viewport={'width': args.width, 'height': args.height})
        # Default section order on purpose: it is chapter-contiguous, which is
        # what most people see and what the editor should be shown rendering.
        settings = {'skyMotion': True, 'themeMode': 'dark', 'colorTheme': 'default',
                    'language': 'en'}
        seed_configured = (
            "try { localStorage.setItem(%r, %r); localStorage.setItem(%r, %r); "
            "localStorage.setItem(%r, '1'); } catch (e) {}"
            % (LOCATION_KEY, json.dumps(fixtures.location()),
               SETTINGS_KEY, json.dumps(settings), ONBOARDED_KEY)
        )
        context.add_init_script(seed_configured)
        _route_fixtures(context, args.base_url)
        page = context.new_page()
        page.goto(args.base_url, wait_until='networkidle')
        page.wait_for_timeout(2500)
        page.screenshot(path=str(out / '06-home-arranged.png'))

        page.get_by_text('Edit dashboard', exact=True).click()
        page.wait_for_timeout(1200)
        page.screenshot(path=str(out / '07-editor-top.png'))
        page.mouse.wheel(0, 700)
        page.wait_for_timeout(600)
        page.screenshot(path=str(out / '08-editor-sections.png'))
        page.mouse.wheel(0, 900)
        page.wait_for_timeout(600)
        page.screenshot(path=str(out / '09-editor-detail-cards.png'))

        page.get_by_text('Done', exact=True).click()
        page.wait_for_timeout(900)

        # ── 3. settings: the search box and a live query ──
        page.get_by_label('Open settings').click()
        page.wait_for_timeout(1000)
        page.screenshot(path=str(out / '10-settings.png'))
        search = page.get_by_label('Search settings')
        search.fill('notifi')
        page.wait_for_timeout(700)
        page.screenshot(path=str(out / '11-settings-search.png'))
        search.fill('zzzz')
        page.wait_for_timeout(700)
        page.screenshot(path=str(out / '12-settings-search-empty.png'))

        context.close()
        browser.close()

    print(f'wrote captures to {out}')
    return 0


def _route_fixtures(context, base_url):
    forecast = json.dumps(fixtures.forecast('clear', True))
    aqi = json.dumps(fixtures.air_quality())
    base_host = urlparse(base_url).hostname

    def route(r):
        # Compare parsed hostnames, not substrings: a URL like
        # https://evil.test/?x=api.open-meteo.com must not be served fixtures.
        parsed = urlparse(r.request.url)
        host = parsed.hostname or ''
        if host == 'api.open-meteo.com' and parsed.path.startswith('/v1/forecast'):
            r.fulfill(status=200, content_type='application/json', body=forecast)
        elif host == 'air-quality-api.open-meteo.com':
            r.fulfill(status=200, content_type='application/json', body=aqi)
        elif host == base_host:
            r.continue_()
        else:
            r.abort()

    context.route('**/*', route)


if __name__ == '__main__':
    raise SystemExit(main())
