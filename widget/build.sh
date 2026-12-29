#!/usr/bin/env bash
# Compila o APK só com as ferramentas do SDK (sem Gradle).
# Precisa de: ANDROID_JAR, BT (pasta build-tools), CHAVE (keystore PKCS12) e SENHA. A chave nunca vai para o repositório.
set -euo pipefail; cd "$(dirname "$0")"; O=$(mktemp -d)
"$BT/aapt2" compile --dir res -o "$O/res.zip"
"$BT/aapt2" link -I "$ANDROID_JAR" --manifest AndroidManifest.xml -A assets --min-sdk-version 26 --target-sdk-version 34 --version-code "${VERSAO:-1}" --version-name "1.${VERSAO:-1}" --java "$O/gen" -o "$O/a.apk" "$O/res.zip"
mkdir "$O/cls"; javac -encoding UTF-8 -nowarn --release 11 -cp "$ANDROID_JAR" -d "$O/cls" $(find java "$O/gen" -name '*.java')
"$BT/d8" --release --min-api 26 --lib "$ANDROID_JAR" --output "$O" $(find "$O/cls" -name '*.class')
(cd "$O" && zip -qj a.apk classes.dex); "$BT/zipalign" -f 4 "$O/a.apk" "$O/b.apk"
"$BT/apksigner" sign --ks "$CHAVE" --ks-pass "env:SENHA" --out "${SAIDA:-../widget-tempo.apk}" "$O/b.apk"; "$BT/apksigner" verify --verbose "${SAIDA:-../widget-tempo.apk}" | head -4
