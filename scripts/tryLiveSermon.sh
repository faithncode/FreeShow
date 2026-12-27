#!/bin/bash
# Opens this version of FreeShow with its own test data, next to the normal FreeShow. Build first: npm run build
cd "$(dirname "$0")/.." || exit 1
TEST="$HOME/FreeShow Live Sermon Test"
mkdir -p "$TEST/store" "$TEST/data" "$TEST/app"

if [ ! -f "$TEST/store/settings.json" ]; then
    echo "{\"loaded\":true,\"dataPath\":\"$TEST/data\"}" > "$TEST/store/config.json"
    echo '{"initialized":true,"alertUpdates":false,"language":"en","ports":{"remote":5610,"stage":5611,"companion":5605},"serverData":{"companion":{"enabled":true}},"outputs":{"stream":{"enabled":true,"active":true,"name":"Stream","color":"#F0008C","bounds":{"x":60,"y":80,"width":1280,"height":720},"screen":null,"alwaysOnTop":false,"style":"","show":{},"sermonMode":"camera"}}}' > "$TEST/store/settings.json"
    echo '{}' > "$TEST/store/settings_synced.json"
fi

# the camera page
node -e '
const fs = require("fs"), file = process.argv[1], a = JSON.parse(fs.readFileSync(file, "utf8"))
a.ports = { ...a.ports, controller: 5612 }
a.disabledServers = { ...a.disabledServers, controller: false }
fs.writeFileSync(file, JSON.stringify(a))' "$TEST/store/settings.json"
echo "Camera page: http://localhost:5612/camera"

FS_MOCK_STORE_PATH="$TEST/store" NODE_ENV=production exec node_modules/.bin/electron . --user-data-dir="$TEST/app"
