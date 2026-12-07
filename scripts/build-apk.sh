#!/usr/bin/env bash
# Gera o APK oficial (Trusted Web Activity) que abre o site do Garage Rock. Sem lojas.
# Uso: DOMINIO=garage-rock.vercel.app npm run apk
#   DOMINIO        domínio HTTPS onde o app está publicado (sem https://)          [obrigatório]
#   ANDROID_PACKAGE identificador do app (padrão: domínio invertido + .twa)
#   APK_VERSAO     número inteiro da versão; aumente a cada nova distribuição (padrão: 1)
# A senha da chave fica em android/chave/senha (gerada na primeira vez). Guarde a pasta android/chave:
# sem ela não é possível publicar atualizações do mesmo app.
set -euo pipefail
raiz="$(cd "$(dirname "$0")/.." && pwd)"
: "${DOMINIO:?Defina DOMINIO, por exemplo: DOMINIO=garage-rock.vercel.app npm run apk}"
DOMINIO="${DOMINIO#https://}"; DOMINIO="${DOMINIO%%/*}"
padrao="$(echo "$DOMINIO" | awk -F. '{for(i=NF;i>0;i--) printf "%s%s", $i, (i>1?".":"")}' | tr -c 'a-zA-Z0-9.\n' '_')"
PACOTE="${ANDROID_PACKAGE:-$padrao.twa}"
VERSAO="${APK_VERSAO:-1}"

mkdir -p "$raiz/android/chave"
if [[ ! -f "$raiz/android/chave/senha" ]]; then
  (umask 077; head -c 24 /dev/urandom | base64 | tr -d '/+=' > "$raiz/android/chave/senha")
fi
SENHA="$(cat "$raiz/android/chave/senha")"

docker build -t garage-rock-apk "$raiz/android"
docker run --rm \
  -v "$raiz":/projeto -v garage-rock-apk-gradle:/root/.gradle \
  -e DOMINIO="$DOMINIO" -e PACOTE="$PACOTE" -e VERSAO="$VERSAO" -e DONO="$(id -u):$(id -g)" \
  -e BUBBLEWRAP_KEYSTORE_PASSWORD="$SENHA" -e BUBBLEWRAP_KEY_PASSWORD="$SENHA" \
  garage-rock-apk bash /projeto/android/dentro-do-container.sh
echo "Defina no servidor ANDROID_PACKAGE e ANDROID_CERT_SHA256 (acima) para o app abrir sem barra de endereço."
