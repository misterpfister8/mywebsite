# misterpfister.net

Digitaler Werkplatz von Kilian Pfister: [Startseite](https://misterpfister.net/),
[Notenrechner](https://misterpfister.net/sechserrechner/),
[Schlafrechner](https://misterpfister.net/sleepcalculator/) und die Seiten zu den Apps
[Wisperpfister](https://misterpfister.net/wisperpfister/) und
[Spielchischte](https://misterpfister.net/spielchischte/).

Statisches HTML, CSS und JavaScript. Keine Laufzeitpakete, externen Schriftdateien,
Konten oder Tracking-Skripte. GitHub Pages veröffentlicht `main` aus dem Repository-
Root. `CNAME` und die bestehenden URLs bleiben erhalten.

## Funktionen

- Die Startseite zeigt Alpenflug, Bergsee, Viadukt und Winterpass in einer
  Tag- und Nachtversion. Pfeile, Pfeiltasten und Wischen wechseln das Panorama.
  Ein Klick auf die Sonne oder den Mond schaltet das Farbschema um.
  Der vordere Ballon ist ein WebGL-Modell. Nach dem Ziehen dreht sich die
  Hülle je nach Schwung noch weiter, der Korb pendelt nach.
  Antippen lässt den Brenner durch den Stoff leuchten. Ein Wisch neben dem Ballon
  wechselt weiterhin das Panorama. Bei fehlendem WebGL, Datensparmodus
  oder `?gl=off` bleibt die SVG-Illustration sichtbar.
  Weitere Motive laden erst bei Auswahl. Die Wetteranimation endet nach
  4,8 Sekunden und pausiert ausserhalb des sichtbaren Bereichs.
- Der Notenrechner markiert den Schnitt am Berg, der Schlafrechner
  verändert das Licht über dem See mit der Aufstehzeit. Die Wellenform
  der Wisperpfister-Demo ist eine Illustration ohne Mikrofonzugriff.
  Das Viadukt im Seitenabschluss lädt erst in der Nähe des Bildschirms.
- Die Panoramaansicht öffnet die Illustration im ganzen Browserfenster.
  Ziehen oder Umschalt + Pfeiltaste verschiebt den Bildausschnitt.
  Pfeiltasten wechseln das Motiv,
  Escape schliesst die Ansicht. Tag und Nacht folgen dem Farbschema der
  Website. Bei reduzierter Bewegung startet die Ansicht pausiert.
- Der Fokusmodus unter `#focus` bietet 5, 25 und 50 Minuten. Schliessen
  lässt die Uhr weiterlaufen. Nur Dauer, Restzeit und Endzeit liegen im
  `sessionStorage` des Tabs. Ohne Speicherzugriff funktioniert die Uhr
  bis zum Seitenwechsel. Es gibt keine Hintergrundbenachrichtigungen.
- Die Lupe oder ⌘ K / Ctrl K öffnet den lokalen Projektindex. Pfeiltasten
  wechseln zwischen Treffern, Enter öffnet den Treffer und Escape schliesst
  den Dialog. Es werden keine Suchanfragen übertragen oder gespeichert.
- Im Labor unterhalb der Rechnerkarten startet WebGL erst in der Nähe des
  sichtbaren Bereichs (360 px Vorlauf, ausser bei erzwungener Stufe).
  Ein selbst geschriebenes
  WebGL-Glasobjekt (Raymarching, kein Framework) morpht zwischen Notenskala,
  24-Stunden-Ring und Datenwürfel. Beim Wechsel zieht sich das Glas um einen
  flüssigen Kern zusammen. Es reagiert auf Zeiger, Scrollen, Auswahl und
  Klick und hört danach ganz auf zu rendern. Im hellen Farbschema wird es zu
  glasierter Keramik mit farbigen Reflexionen. Auf Handys dreht sich die
  Form beim Wischen mit dem Finger. Vertikales Scrollen durchläuft die
  drei Formen, bis eine per Wisch oder Knopf ausgewählt wurde.
  Die bewegte Ansicht nutzt maximal 1,25× Auflösung, das ruhende Objekt
  auf Handys mit Hardwarebeschleunigung bis zu 2×.
- Kleine Demos im Labor: Eine fiktive nächste Note verändert Schnitt und
  Glas-Skala, eine Schlafdauer verändert Bettzeit und Ring. «Look anpassen»
  öffnet Material-, Farb- und Lichtregler direkt in der Vorschau. Diese Werte
  bleiben in der Sitzung und berühren keine gespeicherten Rechnerdaten.
- Drei Darstellungsstufen: `live` (Animation mit Grafikkarte), `still` (ein
  einzelnes gerendertes Standbild bei Software-Rendering, `saveData`, wenigen
  CPU-Kernen oder Reduced Motion) und `fallback` (statisches SVG, wenn WebGL
  fehlt, bei Forced Colors oder wenn das Skript nicht startet; nach 4 s greift
  ein reiner CSS-Failsafe). Ohne JavaScript bleiben alle Texte lesbar; die
  Rechner zeigen dann einen Hinweis.
- Räumliche Werkzeugkarten als «Museumsschilder» ab Tablet-Breite: Das vordere
  Schild öffnet sein Tool, die anderen kommen zuerst nach vorne. Bedienbar ist die
  Auswahl über das Dock (Pfeiltasten, Home/End) und per Touch; das HUD nennt Kanal
  und Beispielwerte. Auf Handys bleibt die Auswahl neben dem kompakten Glasband.
  Die direkten Toollinks funktionieren unabhängig von der Szene.
- Native Cross-Document View Transitions verbinden Karte oder Schild mit dem
  Ergebnis des Rechners und das Glasobjekt mit dem Tool-Symbol. Das Farbschema
  wechselt mit einer Kreisblende. Bei fehlender Unterstützung oder Reduced Motion
  bleiben es normale Links und ein sofortiger Wechsel.
- Der Notenvergleich zeigt den gerundeten Schnitt für bis zu sechs mögliche
  nächste Noten. Die Auswahl setzt die Simulation. Der Schlafrechner zeigt
  für jede Schnellauswahl die Bett- oder Aufstehzeit inklusive Einschlafdauer.
- Noten: gewichteter Schnitt, Anzeige-Rundung, Simulation und Zielplanung mit dem
  Gewicht der nächsten Note (Schnellwahl 0.5 / 1 / 2), Fächer mit Übersicht und
  Gesamtschnitt, Prüfungsnamen, Eingabe per Enter, lokale Entwürfe, Undo,
  JSON-Export/Import und lineare Punkteumrechnung inklusive nötiger Punkte für
  eine Wunschnote. Das Ergebnis ist ein 270°-Instrument mit Punkt (aktuell),
  Ring (Simulation), Dreieck (Ziel) und gestrichelter Marke bei 4.0, dazu ein
  Balkendiagramm (Breite = Gewicht, Höhe = Note), ein Differenz-Chip (▲/▼/=) und
  Antwortkarten mit Symbolen. Ein leerer Rechner bietet das vorhandene Beispiel
  direkt im Ergebnis an. Ab 901 px bleibt das Ergebnis beim Scrollen
  sichtbar, sofern es in die Fensterhöhe passt; auf schmaleren Bildschirmen
  erscheint eine kompakte Ergebnisleiste.
- Schlaf: 24-Stunden-Uhr, frei wählbare Bett-/Aufstehzeit (07:00, 7.00, 700 oder
  7), minutengenaue Dauer mit Schnellwahl 7–9 h, Einschlafzeit (Standard 10 min),
  «Jetzt ins Bett», eigene Presets mit Undo und lokale Speicherung. Die beiden
  Griffe am Zifferblatt lassen sich ziehen, antippen oder per Tastatur bewegen
  (Pfeile ±5 min, mit Shift ±1 min, Bild auf/ab ±60 min, Home/End). Der
  Anker-Griff setzt die Zeit, der End-Griff die Dauer (1–16 h). Die Eingabefelder
  bleiben die einzige Quelle; gespeichert wird einmal pro Zug. Ab 901 px (und
  mindestens 720 px Fensterhöhe) bleibt das Zifferblatt beim Scrollen sichtbar;
  bis 900 px erscheint stattdessen eine kompakte Ergebnisleiste.
- SpasstoCSV: animierter Weg vom Export über drei Feldzuordnungen zur CSV-/JSON-
  Vorschau mit erfundenen Daten und Verweis auf das
  [lokale Python-Projekt](https://github.com/misterpfister8/spasstocsv).
  Unterstützte Formate laut dessen öffentlicher README: Raw-, Chrome- und
  Proton-CSV sowie Bitwarden JSON. Die Website nimmt keine Passwortdateien an.

- Spielchischte (`/spielchischte/`): Seite zur iOS-App (21 Spiele in fünf
  Abteilungen), verlinkt über einen Teaser auf der Startseite, dessen Icon per View
  Transition ins Seiten-Icon übergeht. Ein spielbares 3 × 3-Schiebepuzzle startet
  in der Stellung des App-Icons (ein Zug bis zur Lösung); Steine sind Buttons,
  Pfeiltasten schieben den Nachbarn der Lücke. Die Designs Klassisch, Acryl und Minimal lassen sich ohne Neustart wechseln. Status «Bald im App Store» (ohne Beta-Aufruf), dazu Looks, Support-Kontakt
  (`pfisterkiste@misterpfister.net`) und unter `/spielchischte/datenschutz/` die
  Datenschutzerklärung der App (Support- und Datenschutz-URL für den App Store).

- Wisperpfister (`/wisperpfister/`): Kurzvorstellung der Diktier-App für Mac
  und iPhone («Bald im App Store»), verlinkt über einen Teaser auf der Startseite. Ein
  endliches Beispiel zeigt Halten, Sprechen und Loslassen und die Bereinigung
  («ähm der Termin ist am Dienstag, äh, nein, am Mittwoch» → «Der Termin ist am
  Mittwoch.», ein Regressionsfall der App). Die Mac/iPhone-Auswahl funktioniert
  ohne JavaScript; Reduced Motion zeigt sofort das Ergebnis. Am Schluss steht,
  wann es kommt: iPhone im App Store, Mac als Download. Die Datenschutzerklärung ist unter
  `/wisperpfister/datenschutz/` und `/en/wisperpfister/privacy/` verfügbar.

- Auffindbarkeit: Jede Seite trägt ein 1200 × 630-Vorschaubild (`assets/og-*.jpg`,
  `og:image` und `twitter:card`). `404.html` ersetzt die GitHub-Pages-Fehlerseite
  und verwendet root-absolute Pfade, weil sie für jeden unbekannten Pfad
  ausgeliefert wird. `sitemap.xml` und `robots.txt` liegen im Root. Die
  Startseiten-Navigation führt zu Werkzeugen, Apps und «Über mich».

- Englisch (`/en/`): Startseite, Spielchischte und Wisperpfister samt
  Datenschutzerklärungen (`/en/…/privacy/`) gibt es auch auf Englisch. Deutsch
  bleibt Hauptsprache und `x-default`; die Rechner bleiben deutsch. Jedes Paar
  verweist per `hreflang` aufeinander und über «EN»/«DE» in der Navigation.
  Die Skripte wählen ihre Texte über `<html lang>`. Bei der Datenschutzerklärung
  ist die deutsche Fassung massgebend; inhaltliche Änderungen immer in beiden
  Sprachen nachziehen.

## Rechenregeln und Datensicherung

Noten liegen zwischen 1 und 6, Gewichte zwischen 0.01 und 100; maximal zwei
Dezimalstellen, mit Punkt oder Komma. Höchstens 30 Fächer mit je 100 Zeilen.
Die Anzeige wird kaufmännisch auf 0.01, 0.1, 0.5 oder 1 gerundet. Der zusätzlich
angezeigte Rechenwert ist auf vier Dezimalstellen angenähert. Die Zielplanung
vergleicht intern ganzzahlige Kreuzprodukte; sie sucht die kleinste erreichbare
Note in Schritten von 0.01, 0.1, 0.25, 0.5 oder 1. Historische Noten bleiben
unverändert. Die Markierung bei 4 ist keine allgemeine Bestehensgarantie. Der
Gesamtschnitt der Fächerübersicht ist das Mittel der gerundeten Fachschnitte
(jeweils mit der Rundung des Fachs), angezeigt auf 0.01. Ältere Sicherungen mit
separatem Simulationsgewicht bleiben importierbar; es wird ignoriert.

Schlafdauer: 1–16 Stunden; Einschlafdauer: 0–180 ganze Minuten. Uhrzeiten ohne
Datum, Alarm oder medizinisches Zyklusmodell. Zeitumstellungen werden nicht
berücksichtigt. Die Punkteformel ist linear, keine universelle Schulregel;
Maximum grösser null und höchstens 1 000 000, Notenskala innerhalb von 1–6. Nötige
Punkte für eine Wunschnote sind ein Mindestwert ohne Aufrundung.

Die Speicherung ist für beide Tools einzeln abschaltbar. Abschalten entfernt
nur deren gespeicherte Daten, die Sitzung bleibt benutzbar. Notenentwürfe werden
auch mit unvollständigen Eingaben bewahrt; beim Schlafrechner bleiben die letzten
gültigen Zeiten erhalten. Unlesbare Sicherungen werden nicht automatisch
überschrieben. Speicherfehler werden angezeigt. Browserdaten sind kein dauerhaftes
Backup: wichtige Noten als JSON exportieren. Importdateien werden auf Grösse
(maximal 512 KiB), Schema, Typen und Werte geprüft. Ersetzen erfordert Bestätigung
und lässt sich rückgängig machen. Auch verzögertes Undo überschreibt neuere
Noteneingaben nur nach ausdrücklicher Bestätigung.

## Lokal starten und testen

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Danach [localhost:8000](http://127.0.0.1:8000/) öffnen. Kein Build nötig.

```bash
python3 -m venv .venv
.venv/bin/pip install -r tests/requirements.txt
.venv/bin/playwright install chromium webkit firefox
node tests/math.test.js
.venv/bin/python tests/compatibility_review.py --browser chromium
.venv/bin/python tests/compatibility_review.py --browser webkit
.venv/bin/python tests/compatibility_review.py --browser firefox
.venv/bin/python tests/browser_review.py
.venv/bin/python tests/browser_review.py --browser webkit --output output/playwright/webkit
.venv/bin/python tests/persistence_review.py
.venv/bin/python tests/persistence_review.py --browser webkit
.venv/bin/python tests/interaction_review.py --headed
.venv/bin/python tests/interaction_review.py --axe /pfad/zu/axe.min.js
.venv/bin/python tests/contrast_review.py
.venv/bin/python tests/showcase_review.py
.venv/bin/python tests/alpine_review.py
.venv/bin/python tests/summit_review.py
.venv/bin/python tests/cinema_review.py
```

Alle Browserprüfungen akzeptieren `--base-url`, falls der Server nicht auf Port
8000 läuft (zum Beispiel `--base-url http://127.0.0.1:8810/`).

`compatibility_review.py` prüft die Seiten der Sitemap, die 404-Seite und
zentrale Abläufe bei Breiten von 320 bis 1440 Pixeln. Mit `--browser chrome`
verwendet der Test eine vorhandene Google-Chrome-Installation. Die Touch-Profile
simulieren Mobilgeräte. Bei Firefox wird nur die Fensterbreite mit Touch-Eingabe kombiniert.

Die Browserprüfungen benötigen den laufenden HTTP-Server. Sie laden die echten
externen Dateien und verwenden nativen Browser-Speicher. `browser_review.py`
prüft zusätzlich, dass keine Anfrage die eigene Origin verlässt, lokale Skripte und Stylesheets
den Cache-Parameter `?v=flug-N` aus `ASSET_VERSIONS` tragen (sonst `?v=flug-2`), Chromium jede Deklaration, jeden
Selektor und jede Media-Bedingung der Stylesheets annimmt (ausgenommen bewusst
browserübergreifende Regeln), jeder Tab-Stopp sichtbar ist und die
Einblendung der Startseite keinen Text anschneidet. Speicherfehler-Injektion
ist ein separater Testfall. `persistence_review.py` prüft echte Browser-Neustarts
und in Chromium zusätzlich nativ deaktivierten Speicher. `interaction_review.py`
prüft Touch (inklusive Ziehen am Zifferblatt), das Einschwingen der Szene, die
Stufen des Glasobjekts, gestoppte Frames im Leerlauf, ausserhalb des Sichtbereichs
und im Hintergrund, die Obergrenzen für Pixeldichte und Backbuffer (auf einem
simulierten 3×-Bildschirm), Layout-Verschiebungen beim Laden (CLS ≤ 0.02, bei
den Rechnern auch mit gespeicherten Daten) sowie die View Transitions samt
Richtung (`forward`/`back`); optional `--axe /pfad/zu/axe.min.js` für einen
lokal bereitgestellten axe-core-Scan (WCAG 2.2 AA und Best Practices).
`contrast_review.py` misst Textkontraste auf den getesteten Seiten in beiden
Farbschemas gegen jede Verlaufsfarbe. `showcase_review.py` prüft die Labordemos,
Look-Regler mit tatsächlicher Bildänderung, Touch-Auswahl, Formatablauf und
unveränderte gespeicherte Rechnerdaten. Testausgaben unter `output/playwright/`
bleiben ausserhalb von Git. Das [Prüfprotokoll](docs/REDESIGN_QA.md) trennt
beobachtete Ergebnisse und offene Geräteprüfungen.

### Darstellungsstufe des Glasobjekts erzwingen

Für QA und Fehlersuche lässt sich die Stufe per URL-Parameter festlegen:

| Parameter | Wirkung |
|---|---|
| `/?gl=off` | Statischer SVG-Fallback, kein WebGL-Kontext |
| `/?gl=still` | Ein Standbild, auch auf schneller Hardware |
| `/?gl=force` | Live-Stufe auch bei Software-Rendering oder `saveData` |

Reduced Motion gewinnt immer: Auch mit `?gl=force` gibt es dann nur ein Standbild.
Der aktuelle Zustand steht in `.hero-visual[data-glass-state]` (`boot`, `waiting`,
`compiling`, `live`, `idle`, `still`, `fallback`) und `[data-glass-tier]`;
`HeroGL.stats` in der Browserkonsole zeigt Renderer, Frames und
Backbuffer-Grösse, `HeroGL.render()` erzwingt ein Bild.

## Dateien und Veröffentlichung

| Datei | Inhalt |
|---|---|
| `assets/core.css` | Farb- und Masstokens, gemeinsame Komponenten, Bewegung, View Transitions (ersetzt `site.css`) |
| `assets/home.css` | Startseite: Panorama, Labor, Schilder, Dock, Toolkarten, Projekt, Über mich |
| `assets/hero-demo.js`, `assets/hero-demo.css` | Fiktive Labordemos, Material-/Lichtregler und Bedienhinweise |
| `assets/conversion.js`, `assets/conversion.css` | Endlicher Export-/Zuordnungs-/Formatablauf mit Beispieldaten |
| `assets/grades.css` | Notenrechner: Instrument, Diagramm, Zeilen, Planung, Übersicht, Punkte |
| `assets/sleep.css` | Schlafrechner: Zifferblatt, Griffe, Nachtbalken, Feintuning |
| `assets/hero-gl.js` | WebGL-Glasobjekt mit Stufen, Leerlauf-Stopp und Handy-Band |
| `assets/motion.js` | Scroll-Reveals (mit Fallback), magnetische Buttons, Spotlight, dekorative Zähler |
| `assets/workbench.js` | Auswahl der Startseiten-Vorschau, HUD, `benchselect`-Ereignis |
| `assets/flight.js`, `assets/kilian.svg` | 3D-Ballon und Schriftzug |
| `assets/panorama.js`, `assets/weather.js` | Panorama, Wetteranimation und Fokus-Timer |
| `assets/*.avif`, `assets/*.webp` | Landschaften: AVIF per `image-set`, WebP als Rückfall. Beide Formate zusammen erneuern |
| `assets/ridge.svg`, `assets/apple-touch-icon.png` | Tannenkante unter dem Panorama, Icon für den iPhone-Homescreen |
| `assets/finder.js` | Zweisprachige lokale Schnellsuche |
| `assets/theme.js` | Farbschema (gespeichert unter `misterpfister-theme`), Kreisblende |
| `assets/transitions.js` | Erweitert die native Navigation um benannte View Transitions |
| `assets/tool-math.js` | Reine Rechenfunktionen, inklusive Zifferblatt-Mathematik |
| `assets/tool-storage.js` | Kapselt den Browser-Speicher |
| `assets/grades.js`, `assets/sleep.js` | Steuern die beiden Rechner |
| `assets/kiste.css`, `assets/kiste.js`, `assets/spielchischte-icon.webp` | Spielchischte-Seiten: Schiebepuzzle, Spiele, Looks, Support, Datenschutz |
| `assets/wisper.css`, `assets/wisper.js` | Wisperpfister-Seite: Beispielablauf, Plattformen, Datenschutz, Verfügbarkeit |

Die Speicherschlüssel und -formate bleiben unverändert
(`misterpfister-grades-v2`, `misterpfister-sleep-v2` und die zugehörigen
`-saving`-Schalter). Alte Sicherungen und Browserdaten laden weiter.

Wer eine Datei unter `assets/` ändert, zählt den Cache-Parameter `?v=` auf allen
Seiten und in `tests/browser_review.py` hoch. Sonst laden Browser bis zu vier
Stunden die alte CSS-Datei zu neuem HTML.

Der bestehende Workflow `Workshop regression tests` prüft Rechenlogik, HTTP-
Bedienung, Browser-Neustarts und Showcase-Demos. Vor dem Push Remote-Änderungen
abgleichen, den
geprüften Stand ohne Force-Push nach `main` übernehmen und anschliessend den
separaten Workflow `pages build and deployment` sowie die Live-Seiten prüfen.
