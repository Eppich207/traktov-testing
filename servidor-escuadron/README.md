# Squad mode server

Passes encrypted messages between the members of a Traktov squad. It cannot read them (the key comes from the squad code, which is never sent), keeps nothing on disk and logs no IP addresses.

Traktov uses `https://traktov.eppich.nl` unless you choose another server in the Squad window.

## Deploy

You need Docker, ports 80 and 443 forwarded to this machine, and a Cloudflare API token with **Zone:Read** and **DNS:Edit** for the zone only.

```bash
cp .env.example .env
```

Put the token in `.env`, then:

```bash
docker compose up -d --build
```

Caddy gets the certificate through Cloudflare DNS and keeps `traktov.eppich.nl` pointing at your current IP (checked every 5 minutes). To check it:

```bash
curl https://traktov.eppich.nl/salud
```

It answers `ok`.

**Already running Caddy?** Start only the relay (`docker compose up -d --build relay`), put it on your Caddy's Docker network and copy the site block and the `trusted_proxies` lines from `caddy/Caddyfile`. The relay trusts the `X-Real-Ip` header, so do not publish its port 8790 to the internet.

## Limits

10 members per room, 500 connections in total, 15 per IP address, 2 KB per message, 20 messages per member every 10 seconds. They are at the top of `relay.py`.
