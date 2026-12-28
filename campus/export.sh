#!/bin/bash
set -eu
cd "$(dirname "$0")"
export EXPO_NO_TELEMETRY=1 CI=1 NODE_OPTIONS='--max-old-space-size=3080'
unset EXPO_PUBLIC_API_BASE_URL
node node_modules/expo/bin/cli export --platform web --max-workers 3 --output-dir dist-web
node <<'JS'
const fs=require('fs');
const file='dist-web/index.html'
let shell=fs.readFileSync(file,'utf8').replace(/<title>.*?<\/title>/,'<title>CogniTara · School portal</title>')
shell=shell.replace('</head>',`<style>
body{background:#f3f3f4}#root{max-width:1060px;margin:auto;box-shadow:0 0 0 1px #8882}
@media(prefers-color-scheme:dark){body{background:#0b0b0b}}
:focus-visible{outline:2px solid currentColor;outline-offset:2px}
</style></head>`)
fs.writeFileSync(file,shell)
JS
rm -rf ../web/public/campus
mkdir -p ../web/public/campus
cp -r dist-web/{index.html,assets,_expo,favicon.ico} ../web/public/campus/
