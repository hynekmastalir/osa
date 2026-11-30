# Časové osy: školní aplikace

Aplikace pro tvorbu a prohlížení časových os ve škole. Obsahuje ukázkový projekt **Atlas náboženství** (osa, mapa, kvíz, porovnání, osobnosti, svátky) a umožňuje učiteli vytvářet vlastní projekty v kategoriích. Statická stránka bez build kroku a bez serveru, instalovatelná jako aplikace (PWA).

## Jak to funguje

- **Úvodní obrazovka:** projekty podle kategorií (Náboženství, Dějepis, Ostatní, další si učitel přidá). Šipka ← v záhlaví vrací na výběr.
- **Učitel** se přihlásí zámkem v nabídce ⚙ (heslo) a může: zakládat projekty (prázdná osa nebo kopie existujícího), pojmenovat je, nastavit kategorii, náhledový obrázek, dráhy a druhy událostí, přidávat události s obrázkem, zdrojem a popisem a mazat je. **Žáci** projekty jen prohlížejí, kvízují a sdílejí.
- **Vzhled:** Pergamen nebo Moderní (neutrální), každý světlý i tmavý (⚙ a ☾).
- **Sdílení se žáky (bez serveru):**
  1. soubor projektu (⋮ → Sdílet) pošle učitel žákům, ti ho „Importují“,
  2. odkaz s textem projektu (bez obrázků),
  3. zveřejnění pro třídu: soubor do složky `projekty/` a jeho jméno do `projekty/index.json` (viz `projekty/README.md`).
- **Kde jsou data:** projekty učitele jsou v IndexedDB jeho prohlížeče. Export je záloha. Smazání dat stránky je smaže.
- **Heslo:** výchozí heslo je jen v prohlížeči učitele. Aby platilo na všech zařízeních (a žák si nemohl nastavit vlastní), vytvoř v aplikaci „Změnit nebo sdílet heslo → Připravit soubor pro třídu“ a vlož výsledek do `data/ucitel.json`. Bez serveru jde o ochranu před omylem, ne před zkušeným žákem.

## Atlas náboženství

Adresa po nasazení: `https://hynekmastalir.github.io/atlas-nabozenstvi/`

## Části aplikace

- **Osa:** zoomovací osa se svitkem popisu událostí, filtry, vlastními událostmi.
- **Mapa:** posuvník doby (22 kroků od 3000 př. n. l. po současnost, tlačítky ◀ ▶ po jednom období), vybarvené země podle rozšíření náboženství, svatá místa, odhad podílu na populaci (`data/sireni.json`, `data/svet.json`).
- **Kvíz:** otázky generované z událostí na ose (kdy, které náboženství, co se stalo, co bylo dříve), skóre, série a rekord.
- **Porovnání:** dvě náboženství vedle sebe (`data/porovnani.json`).
- **Osobnosti:** 90 karet propojených s událostmi na ose, řazených podle doby, s filtrem „Podle doby“ na posuvníku roku (`data/osobnosti.json`).
- **Svátky:** kalendář na zvolený rok. Velikonoce, židovské a islámské svátky se počítají, ostatní jsou pevné nebo přibližné (`data/svatky.json`).
- **Sdílení a export:** odkaz na událost (`#e=ID`) nebo pohled, uložení osy jako PNG, tisk do PDF.

## Další možnosti

- **Tutoriály** (žák a učitel) se spouští z nabídky ⋯, při prvním otevření se nabídnou; lze je kdykoli zavřít (✕ nebo Esc).
- **Šablony** pro dějepis, zeměpis, literaturu, vynálezy a životopis.
- **Úkoly:** učitel zapne u projektu „Úkol pro žáky“, žák si vytvoří vlastní osu a odevzdá ji (soubor nebo server).
- **Pracovní list** k tisku (roky, události, dráha, vzor; s klíčem pro učitele) v nabídce Akce.
- **Výsledky kvízu** pro učitele (kód nebo server, export CSV).
- **Serverový režim** (volitelný) a nasazení: viz [`nasazeni/README.md`](nasazeni/README.md).

## Soubory

- `index.html`, `css/osa.css`, `js/osa.js`: aplikace
- `data/udalosti.json`: náboženství, druhy událostí, období a všechny události
- `manifest.webmanifest`, `sw.js`, `js/pwa.js`, `icons/`: instalace a offline provoz
- `.github/workflows/deploy.yml`: nasazení na GitHub Pages (Settings, Pages, Source = GitHub Actions)

## Kam se ukládají vlastní události

Tlačítkem „＋ Událost“ přidaná událost nebo náboženství se uloží **jen do prohlížeče**, ve kterém ji vytvoříš:

- úložiště `localStorage`, klíč `osa:custom` (vlastní události a náboženství), klíč `osa:filters` (poslední filtry),
- nejde na server ani do repozitáře a nikdo jiný ji neuvidí,
- přežije zavření stránky i restart, ale zmizí při smazání dat stránek, odinstalování aplikace nebo v anonymním okně,
- limit je zhruba 5 MB a v aplikaci je nejvýše 500 vlastních událostí.

Zálohu a přenos mezi zařízeními zajišťuje část „Moje materiály“ (Export a Import do souboru JSON). Aby se událost zobrazila všem návštěvníkům, vlož její záznam z exportu do `data/udalosti.json` (pole `events`, případně `religions`) a nahraj do větve `main`. Stránka se sama znovu nasadí.

Záznam události: `{ "id": "…", "r": "krestanstvi", "y": 1415, "c": "zaklad", "t": "Název", "x": "Popis", "s": "https://zdroj", "i": "https://obrázek" }`. Volitelně `e` (konec, rok) a `ap: 1` (přibližný rok). Roky před naším letopočtem jsou záporné.

Lokálně: `python3 -m http.server` a otevři `http://localhost:8000`.
