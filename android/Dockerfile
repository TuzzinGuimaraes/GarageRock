# Ambiente reproduzível para gerar o APK (Trusted Web Activity) com Bubblewrap.
FROM eclipse-temurin:17-jdk-jammy

RUN apt-get update && apt-get install -y --no-install-recommends curl unzip ca-certificates gnupg \
 && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
 && apt-get install -y --no-install-recommends nodejs \
 && rm -rf /var/lib/apt/lists/*

ENV ANDROID_HOME=/opt/android-sdk
RUN mkdir -p $ANDROID_HOME/cmdline-tools && cd /tmp \
 && curl -fsSLo ferramentas.zip https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip \
 && unzip -q ferramentas.zip -d $ANDROID_HOME/cmdline-tools \
 && mv $ANDROID_HOME/cmdline-tools/cmdline-tools $ANDROID_HOME/cmdline-tools/latest && rm ferramentas.zip \
 && yes | $ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager --licenses > /dev/null \
 && $ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager "platform-tools" "platforms;android-35" "build-tools;35.0.0" > /dev/null \
 # O Bubblewrap espera bin/ na raiz do SDK.
 && ln -s $ANDROID_HOME/cmdline-tools/latest/bin $ANDROID_HOME/bin && ln -s $ANDROID_HOME/cmdline-tools/latest/lib $ANDROID_HOME/lib

RUN npm install -g @bubblewrap/cli@1.28.1 \
 && mkdir -p /root/.bubblewrap \
 && echo '{"jdkPath":"/opt/java/openjdk","androidSdkPath":"/opt/android-sdk"}' > /root/.bubblewrap/config.json

WORKDIR /trabalho
