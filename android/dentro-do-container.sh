#!/usr/bin/env bash
# Executado dentro da imagem garage-rock-apk (ver scripts/build-apk.sh). Gera e assina o APK TWA.
set -euo pipefail
cd /trabalho

CHAVE=/projeto/android/chave/garage-rock.keystore
if [[ ! -f "$CHAVE" ]]; then
  keytool -genkeypair -keystore "$CHAVE" -alias garage-rock -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$BUBBLEWRAP_KEYSTORE_PASSWORD" -keypass "$BUBBLEWRAP_KEY_PASSWORD" -dname "CN=Garage Rock, O=Piloto" > /dev/null 2>&1
  echo "Chave de assinatura criada em android/chave/garage-rock.keystore (guarde-a: atualizações exigem a mesma chave)."
fi

# Os ícones são servidos localmente para o Bubblewrap; o domínio real não precisa estar no ar.
node -e "
const http=require('http'),fs=require('fs'),path=require('path');
http.createServer((q,r)=>{const f=path.join('/projeto/web/public/icones',path.basename(q.url));
fs.readFile(f,(e,d)=>{if(e){r.writeHead(404);return r.end();}r.writeHead(200,{'Content-Type':'image/png'});r.end(d);});}).listen(8099,'127.0.0.1');
" &
SERVIDOR=$!
trap 'kill $SERVIDOR 2>/dev/null || true' EXIT
sleep 1

sed -e "s|{{DOMINIO}}|$DOMINIO|g" -e "s|{{PACOTE}}|$PACOTE|g" -e "s|{{VERSAO}}|$VERSAO|g" -e "s|{{ICONES}}|http://127.0.0.1:8099|g" \
  /projeto/android/twa-manifest.modelo.json > twa-manifest.json

bubblewrap update --skipVersionUpgrade --manifest=./twa-manifest.json
bubblewrap build --skipPwaValidation --manifest=./twa-manifest.json

mkdir -p /projeto/web/public/downloads
cp app-release-signed.apk /projeto/web/public/downloads/garage-rock.apk
keytool -list -v -keystore "$CHAVE" -alias garage-rock -storepass "$BUBBLEWRAP_KEYSTORE_PASSWORD" | sed -n 's/.*SHA256: //p' > /projeto/android/chave/sha256.txt
chown -R "$DONO" /projeto/web/public/downloads /projeto/android/chave
echo
echo "APK: web/public/downloads/garage-rock.apk"
echo "ANDROID_PACKAGE=$PACOTE"
echo "ANDROID_CERT_SHA256=$(cat /projeto/android/chave/sha256.txt)"
