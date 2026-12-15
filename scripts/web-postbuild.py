#!/usr/bin/env python3
"""After `expo export --platform web`: make the page installable on an iPhone home screen and
make deep links work on static hosting (GitHub Pages). Usage: web-postbuild.py <export dir>"""
import pathlib, re, shutil, sys

out = pathlib.Path(sys.argv[1])
index = out / "index.html"
html = index.read_text()
html = html.replace(
    '<meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover" />',
)
m = re.search(r'src="([^"]*)/_expo/', html)
base = m.group(1) if m else ""
tags = """
    <meta name="theme-color" content="#020A26" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="Family Feature" />
    <link rel="manifest" href="%(base)s/manifest.json" />
    <link rel="apple-touch-icon" href="%(base)s/apple-touch-icon.png" />
    <style>html,body{background-color:#020A26}</style>
""" % {"base": base}
if "apple-touch-icon" not in html:
    html = html.replace("</head>", tags + "  </head>", 1)
index.write_text(html)
# Static hosts answer unknown paths with 404.html: serve the app there so refreshing a deep link works.
shutil.copyfile(index, out / "404.html")
print("web-postbuild: ok")
