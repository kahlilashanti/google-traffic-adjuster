#!/bin/bash

# Package Time Scrubber for Chrome Web Store
# Creates a clean ZIP with only necessary files

VERSION="1.1.0"
OUTPUT="time-scrubber-v${VERSION}.zip"

echo "📦 Packaging Time Scrubber v${VERSION}..."

# Remove old package if exists
if [ -f "$OUTPUT" ]; then
    rm "$OUTPUT"
    echo "Removed old package"
fi

# Create zip with only necessary files
zip -r "$OUTPUT" \
    manifest.json \
    background.js \
    content-fixed.js \
    styles.css \
    options.html \
    options.js \
    popup.html \
    popup.js \
    icons/ \
    -x "*.DS_Store" \
    -x "__MACOSX/*"

echo "✅ Package created: $OUTPUT"
echo ""
echo "📋 Files included:"
unzip -l "$OUTPUT"
echo ""
echo "Next steps:"
echo "1. Go to https://chrome.google.com/webstore/devconsole"
echo "2. Select your extension"
echo "3. Click 'Package' tab"
echo "4. Click 'Upload new package'"
echo "5. Select: $OUTPUT"
echo "6. Click 'Submit for review'"
