# Caddy con el DNS de Cloudflare (certificados) y DNS dinámico (tu IP de casa cambia).
FROM caddy:2-builder-alpine AS build
RUN xcaddy build --with github.com/caddy-dns/cloudflare --with github.com/mholt/caddy-dynamicdns

FROM caddy:2-alpine
COPY --from=build /usr/bin/caddy /usr/bin/caddy
