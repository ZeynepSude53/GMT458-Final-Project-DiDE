# DiDe uygulama imajı (Claude ile birlikte yazıldı)
# Bu dosya yalnızca Node.js uygulamasını paketler; PostGIS ayrı bir konteynerde çalışır.

# Temel katman: Node.js 24 (LTS) kurulu, küçültülmüş bir Debian Linux
FROM node:24-bookworm-slim
WORKDIR /app

# Önce yalnızca bağımlılık listesi kopyalanır. Kod değişip bu iki dosya değişmediğinde
# Docker, npm ci katmanını önbellekten alır ve paketleri yeniden indirmez.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Uygulama kodu. Nelerin DIŞARIDA kalacağını .dockerignore belirler (.env dahil).
COPY . .

# Uygulama çalışırken bu iki klasöre yazar: yüklenen fotoğraflar ve önbellek.
RUN mkdir -p public/uploads .dide_cache && chown -R node:node public/uploads .dide_cache

# root yerine yetkisiz "node" kullanıcısıyla çalış.
USER node

# Gizli olmayan varsayılanlar. Şifreler ve anahtarlar imaja yazılmaz,
# konteyner başlatılırken dışarıdan verilir.
# OSRM_AUTOSTART: konteynerin içinde Docker olmadığı için uygulama OSRM'yi başlatamaz.
ENV PORT=3000 OSRM_AUTOSTART=false
EXPOSE 3000

# Uygulamanın /health adresi veritabanına da sorgu atar; ikisi de çalışıyorsa "healthy" olur.
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "index.js"]
