# Nasazení na školní server

Aplikace je statický web (HTML, JS, CSS), takže ji lze provozovat třemi způsoby. Nevíš-li, který zvolit, začni **variantou A**.

## A) Jen statické soubory (nejjednodušší)
Funguje na jakémkoli hostingu (Apache, nginx, IIS, školní webhosting, PHP hosting).

1. Spusť `tools/balicek.sh` (nebo zkopíruj ručně: `index.html manifest.webmanifest sw.js css js data img icons fonts projekty`).
2. Nahraj obsah do kořene webu nebo podsložky (např. `https://skola.cz/osy/`).
3. Apache: přidej `nasazeni/.htaccess`; nginx: viz `nasazeni/nginx.conf`; IIS: `nasazeni/web.config`.

Co v tomto režimu platí:
- projekty žáků a učitele se ukládají v prohlížeči (IndexedDB), sdílejí se **souborem nebo odkazem**,
- společné projekty pro celou školu vlož jako soubory do složky `projekty/` (viz `projekty/README.md`),
- heslo učitele je ochrana v prohlížeči (není to zabezpečení serveru); volitelně `data/ucitel.json`,
- odevzdání práce žákem = stažený soubor, který žák pošle učiteli.

## B) Node server (sdílené projekty, skutečné přihlášení učitele)
Vyžaduje Node.js 18+ a žádné další balíčky.

```
node server/server.js --heslo "silne-heslo-ucitele"   # jednorázově nastaví heslo (min. 8 znaků)
PORT=8080 DATA_DIR=/var/lib/osy node server/server.js
```
- Učitel se přihlásí heslem, projekty se ukládají na server a vidí je všichni žáci (jen ke čtení).
- Žák odevzdá práci a výsledek kvízu přímo na server; učitel je uvidí v „Více ▾ → Odevzdané práce / Výsledky kvízu“.
- Data jsou v `DATA_DIR` (složky `projekty`, `odevzdani`, soubor `ucitel.json`, `vysledky.jsonl`). **Zálohuj tuto složku.**
- Trvalý běh: `nasazeni/osy.service` (systemd).

## C) Docker
```
docker compose up -d --build        # heslo nastav v docker-compose.yml (UCITEL_HESLO)
```
Data jsou v dockerovém svazku `osy-data`.

## HTTPS
Service worker (offline režim, instalace) a schránka vyžadují **HTTPS** nebo `localhost`. Pro školu dej před server nginx/Apache s certifikátem (příklad v `nasazeni/nginx.conf`). Bez HTTPS aplikace funguje, jen bez offline instalace; heslo učitele funguje i na http.

## Aktualizace
Přepiš soubory novou verzí; prohlížeče si nové soubory samy načtou (service worker používá nejdřív síť). Serverová data se nemažou.

## Soukromí
Aplikace nepoužívá externí služby ani písma z internetu; data žáků zůstávají na vašem serveru nebo v jejich prohlížeči.
