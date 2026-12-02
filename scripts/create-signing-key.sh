#!/usr/bin/env bash
# Creates the permanent signing key for Haasewald Movies APKs and prints the four values to
# paste into GitHub → Settings → Secrets and variables → Actions.
# Requires a JDK (keytool). Keep the .jks file and passwords somewhere safe (password manager):
# if you lose them, future APKs cannot update the installed app.
set -euo pipefail
OUT="${1:-haasewald-release.jks}"
ALIAS="haasewald"
PASS="$(head -c 64 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | cut -c1-32)"
keytool -genkeypair -v -keystore "$OUT" -storetype PKCS12 -alias "$ALIAS" -keyalg RSA -keysize 4096 \
  -validity 36500 -storepass "$PASS" -keypass "$PASS" -dname "CN=Haasewald Movies, O=Personal" >/dev/null 2>&1
echo "Created $OUT"
echo
echo "ANDROID_KEY_ALIAS=$ALIAS"
echo "ANDROID_KEYSTORE_PASSWORD=$PASS"
echo "ANDROID_KEY_PASSWORD=$PASS"
echo "ANDROID_KEYSTORE_BASE64="
base64 -w0 "$OUT" 2>/dev/null || base64 "$OUT"
echo
