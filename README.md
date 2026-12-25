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

### Startseite

- Landschaften: Alpenflug, Bergsee, Viadukt und Winterpass werden live gerechnet. Ein
  Worker zeichnet die Ebenen als flache Masken (`alps-paint.js`), ein einziger
  WebGL-Durchgang setzt daraus Tiefe, Licht, Wasser, Nebel und Wetter zusammen
  (`alps.js`). Pfeile, Pfeiltasten und Wischen wechseln die Landschaft hinter
  Nebelbänken, die von beiden Seiten zuziehen; auf dem Handy nehmen Kopfzeile und
  Statusleiste deren Farbe an. Die letzte Landschaft bleibt für den Besuch gemerkt.
  Weitere Motive laden erst bei Auswahl. Die Bewegung klingt nach rund drei Sekunden aus,
  lebt beim Scrollen oder Zeigen kurz auf und pausiert ausserhalb des sichtbaren
  Bereichs.
- Sonne und Mond: Die Tageszeit ist stufenlos. Die Sonne lässt sich hinter den Grat
  ziehen, darunter wird es Nacht, und das Farbschema folgt. Ein Klick auf Sonne oder
  Mond schaltet ebenfalls um.
- Die ersten Sekunden: Die Startseite zeigt vom ersten Bild an das, was danach lebendig
  wird. Den Himmel hinter Kopfzeile und Worten malt CSS (`.zenith` in `home.css`) mit
  Farben, Sonne und Nebel aus `alps.js`; wer sie dort im Alpenflug ändert, passt auch
  `.zenith` an. Das Live-Bild blendet in 600 ms darüber ein, nachts wandert das Nordlicht
  hinter den Namen. Wer auf eine gescrollte Startseite zurückkommt, fliegt erst los, wenn
  das Live-Bild ganz da ist. Beim Wechsel zwischen Deutsch und Englisch entfällt die
  Wartezeit vor dem Aufbau.
- Der Ballon im Vordergrund des Alpenflugs ist ein eigenes WebGL-Modell (`flight.js`). Bis
  es gezeichnet ist, steht sein gedrucktes Bild da, und das Modell übernimmt in derselben
  Haltung. Erst danach zündet der Brenner, der Ballon steigt, und eine Böe dreht ihn.
  Nach dem Ziehen dreht sich die Hülle je nach Schwung weiter, der Korb pendelt nach.
  Antippen lässt den Brenner durch den Stoff leuchten. Ein Wisch neben dem Ballon
  wechselt die Landschaft.
- Das erste Scrollen ist ein Kameraflug: Das Bild (`.deck`) bleibt für 64 % der
  Fensterhöhe stehen (ab 1101 px Breite mindestens 576 px), der Text scrollt normal weg
  und nimmt den Nebel mit, die Kamera fliegt ins Tal, die Sonne sinkt. Danach rollt der
  Papierwald über das Bild. `theme.js` setzt dafür vor dem ersten Zeichnen
  `html.voyage`; ohne Live-Bild nimmt `panorama.js` die Klasse zurück und die Seite
  scrollt wie gewohnt. Der erste Bildschirm endet auf jedem Gerät am unteren
  Fensterrand (`--fill`). Handys und hochkant gehaltene Tablets zeigen ihn als Plakat
  mit dem Text im Himmel.
- Die Panoramaansicht (Knopf oder Klick ins Live-Bild) zeigt die Landschaft im ganzen
  Browserfenster, auf dem iPhone bis unter die Statusleiste. Ziehen verschiebt den
  Bildausschnitt und gleitet nach, Umschalt + Pfeiltaste geht ebenfalls. Pfeiltasten
  wechseln das Motiv, Escape schliesst die Ansicht. Der Hinweis zur Sonne geht mit der
  ersten Handlung. Bei reduzierter Bewegung startet sie pausiert.
- Der Fokusmodus unter `#focus` bietet 5, 25 und 50 Minuten oder eine eigene Dauer bis
  180 Minuten und verlängert um 5 Minuten. Das Licht im Bild geht dabei der Dämmerung
  entgegen. Schliessen lässt die Uhr weiterlaufen. Solange der Dialog offen ist, bleibt
  der Bildschirm wach, sofern der Browser es erlaubt. Der Seitentitel zeigt die Restzeit,
  im Hintergrund die Endzeit. Ohne Speicherzugriff funktioniert die Uhr bis zum
  Seitenwechsel. Es gibt keine Hintergrundbenachrichtigungen. Das Feld für die eigene
  Dauer steigt über die Bildschirmtastatur (`--lift`, gemessen am `visualViewport`).
- Die Karten der beiden Rechner (01, 02) sind Billette aus zwei Teilen. Bild und
  Abschnitt hängen an einer Perforation, das Bild liegt in vier Tiefenebenen. Der
  Abschnitt lässt sich mit Maus oder Finger abreissen (`tickets.js`): Elf Löcher reissen
  der Reihe nach. Auf Touch-Geräten gibt der erste Abschnitt, der zur Ruhe kommt, einmal
  kurz nach und zeigt so, dass das geht. Nach einem Drittel der Kartenbreite (höchstens
  150 px) ist er ab, und Loslassen öffnet den Rechner; vorher federt er zurück. Klick,
  Tippen und Tastatur öffnen den Link direkt, der Abschnitt reisst dabei von selbst ab.
  Bei reduzierter Bewegung und beim Öffnen in einem anderen Tab bleibt das Billett ganz.
  Die Bilder laden erst nach der Seite und in der Nähe des sichtbaren Bereichs.
- Auf Touch-Geräten entscheidet überall der erste Fingerzug. Geht er zur Seite, gehört
  die Geste dem Abschnitt, dem Glasobjekt, dem Ballon, der Landschaft oder dem Nachtbogen
  im Schlafrechner, auch wenn der Finger danach abdriftet; sonst scrollt die Seite. iOS
  fragt nur beim ersten `touchmove`, darum fällt die Entscheidung dort.
- Labor «Was wäre, wenn?»: Ein selbst geschriebenes Glasobjekt (`hero-gl.js`, kein
  Framework) zeigt Notenskala, 24-Stunden-Ring oder Datenwürfel. Es bricht das Resultat,
  das gross auf dem Papier dahinter steht, und wirft Schatten und gesammeltes Licht auf
  die Seite. Eine fiktive nächste Note verändert Schnitt und Skala, eine Schlafdauer
  Bettzeit und Ring; statt am Regler lässt sich mit der Maus auch an der Perle im Glas
  ziehen. Ziehen daneben dreht das Objekt: Ein Wurf gibt ganze Runden, eine langsame
  Bewegung federt zurück. Auf Touch-Geräten wechselt ein schneller waagrechter Wisch das
  Instrument, senkrecht scrollt immer die Seite. Beim Wechsel fällt die Form in einen
  Tropfen, aus dem die nächste wächst. «Look anpassen» öffnet Material-, Farb- und
  Lichtregler. Nichts davon wird gespeichert, eigene Rechnerdaten bleiben unberührt.
- Bis das Labor rechnet, steht dort ein Foto des Notenglases in seiner Endpose, solange
  Auswahl und Note unberührt sind (`data-pictured`), sonst die SVG-Zeichnung. Ist das
  Labor schon im Bild, löst sich das Foto in 180 ms ins Live-Bild auf, und das Glas dreht
  sich einmal kurz ins Licht; die Zahl bleibt stehen. Wer später kommt, sieht den ganzen
  Auftritt: Die Zahl zählt beim Öffnen von 5.25 auf 5.40.
- Das Labor kennt drei Darstellungsstufen: `live` (Animation mit Grafikkarte), `still`
  (ein einzelnes gerechnetes Standbild bei Software-Rendering, `saveData`, höchstens zwei
  CPU-Kernen oder reduzierter Bewegung) und `fallback` (gezeichnete SVG-Instrumente mit
  denselben Werten, wenn WebGL fehlt oder ausfällt, bei erzwungenen Farben oder wenn das
  Skript nicht startet; nach 4 s greift ein reiner CSS-Failsafe). Die Engine startet
  800 px vor dem sichtbaren Bereich. In Bewegung rechnet sie mit höchstens 1,5×
  Pixeldichte (Touch 2×) und einem Faktor für die Bildrate, in Ruhe mittelt sie bis zu 9
  versetzte Bilder (Touch 3). Danach stoppt das Rendern ganz.
- SpasstoCSV (03): Unter dem Schlüsselbrett zeigt ein Formular Exportfelder, Zuordnung
  und Zielfelder gleichzeitig, mit CSV- oder JSON-Ausgabe aus zwei erfundenen
  Datensätzen. «Beispiel durchspielen» führt den Weg einmal vor, die Schlüssel am Brett
  ziehen mit um. Dazu der Verweis auf das
  [lokale Python-Projekt](https://github.com/misterpfister8/spasstocsv) mit den
  Zielformaten Raw-, Chrome- und Proton-CSV sowie Bitwarden JSON. Die Website nimmt keine
  Passwortdateien an.
- Apps: Wisperpfister (04), Spielchischte (05) und Baseline (06) sind wie das
  Schlüsselbrett Bühnen über das ganze Fenster. Ab 901 px liegen sie wie ein Stapel
  Drucke aufeinander: Das vordere Blatt hebt sich ab, das nächste steht schon an seinem
  Platz. Hochkant bis 900 px ist jede ein Plakat, das unter der Kopfzeile hält, bis das
  nächste darüber rollt. In diesem Halt ist der Scroll der Finger: Er drückt die Taste
  von Wisperpfister und spricht in die Seide, und die Kamera geht um den Spieltisch.
  Reines CSS (`animation-timeline: view()`) hält die Bühnen; ohne Unterstützung, bei
  reduzierter Bewegung und in niedrigen Fenstern scrollen sie normal.
- Die Taste lässt sich auch mit dem Zeiger drücken. Die Seide hinter ihr hängt zuerst als
  Foto da; die lebenden Fäden lösen es in 200 ms ab, danach läuft die Welle. Ab 901 px
  sind sie hinter dem Ende des Namens gedämpft, damit er lesbar bleibt.
- Der Kasten der Spielchischte ist ein live gerechneter Spieltisch. Auf breiten Fenstern
  füllt er das ganze Blatt (`--bleed` in `home.css`, gelesen von `tables.js`), und beim
  Hereinrollen wandert seine Lampe mit dem Scroll von hinten links an ihren Platz.
- Der erste Ball von Baseline fällt einmal pro Besuch von
  oben ins Bild; ein Tippen darauf spielt einen kurzen Ballwechsel, links Tennis, rechts
  Tischtennis. Die Links führen zum Browserspiel unter `/baseline-tennis/`, das nicht in
  diesem Repository liegt.
- «Über mich» steht im Abendhimmel der letzten Landschaft, auf jedem Gerät. Der Himmel
  ist dafür höher (`--sky` in `home.css`), die Wolken weichen den Wörtern aus, und die
  Landschaft bleibt greifbar.

### Rechner

- Notenrechner (`/sechserrechner/`): gewichteter Schnitt, Fächer mit Übersicht und
  Gesamtschnitt, Prüfungsnamen, Eingabe per Enter, lokale Entwürfe, 20 Schritte Undo,
  JSON-Export/Import und ein Ausdruck auf einer A4-Seite. Kurze Eingaben ergänzt das Feld
  beim Verlassen (45 → 4.5, 475 → 4.75), ein leeres Gewicht zählt als 1. Eine eingefügte
  Liste füllt die Zeilen, auch aus einer Tabelle mit Name, Note und Gewicht.
- Das Ergebnis ist ein 270°-Instrument auf einem gemalten Berg: Zeiger und Kletterer
  (aktuell), Ring (Simulation), Dreieck (Ziel) und eine Marke bei 4.0. Bei einer 6 steigt
  die Fahne. Darunter steht ein Balkendiagramm (Breite = Gewicht, Höhe = Note), dessen
  gestrichelter Balken für die nächste Note sich ziehen lässt. Ein leerer Rechner bietet
  das Beispiel direkt im Ergebnis an.
- Planung der nächsten Note mit ihrem Gewicht (Schnellwahl 0.5 / 1 / 2): Vergleich von
  sechs möglichen Noten, Simulation per Regler oder Feld mit Differenz-Chip (▲/▼/=) und
  Zielnote für den ungerundeten oder den gerundeten Schnitt. Trägt eine Prüfung das Ziel
  nicht, verteilt der Planer es auf zwei bis fünf. Dazu die lineare Punkteumrechnung
  inklusive nötiger Punkte für eine Wunschnote; «Als Note übernehmen» trägt das Resultat
  ins offene Fach ein.
- Schlafrechner (`/sleepcalculator/`): rechnet von der Aufstehzeit auf die Bettzeit oder
  umgekehrt, inklusive Einschlafzeit (Standard 10 min). Uhrzeiten nimmt er als 07:00,
  7.00, 700, 7, 19 Uhr, 7:30 pm oder 24:00, die Dauer als 8, 7.5 oder 7:30. Schnellwahl
  7 bis 9 h, beim Zubettgehen zusätzlich 20 min und 1 h 30, jeweils mit der
  resultierenden Zeit. Bis zu zehn eigene Presets mit Undo. «Jetzt ins Bett» folgt der
  Uhr, bis die Zeit geändert wird, und wird nicht gespeichert.
- Sonne, Mond und der Bogen dazwischen lassen sich auf der 24-Stunden-Uhr mit Maus, Stift
  oder Finger ziehen: Der volle Griff setzt die Zeit, der hohle die Dauer, der Bogen
  verschiebt die ganze Nacht. Das Zifferblatt rastet alle 5 Minuten ein, mit Umschalt
  geht es minutengenau, Escape bringt die Nacht zurück, Geräte mit Vibration ticken mit.
  Was der Finger verdeckt, steht in der Mitte und in der oberen Hälfte zusätzlich über
  dem Daumen. Tastatur: Pfeile ±5 min, mit Umschalt ±1 min, Bild auf/ab ±60 min,
  Home/End. Die Eingabefelder bleiben die einzige Quelle; gespeichert wird einmal pro
  Zug. Beim Öffnen vergeht die Nacht einmal, ausser bei reduzierter Bewegung oder nach
  einem Seitenübergang. Hinter dem Ring liegt der Bergsee: Sein Himmel zeigt die Uhrzeit
  in der Mitte des Rings und folgt dem gezogenen Griff.
- Beide Rechner halten das Ergebnis ab 901 px beim Scrollen sichtbar, sofern es in die
  Fensterhöhe passt. Sonst erscheint es als kompakte Leiste, beim Schlafrechner auf
  Handys in der Kopfzeile. Fehlt ein Skript, meldet die Seite das, statt Beispielwerte
  zu zeigen.

### Seiten zu den Apps

- Wisperpfister (`/wisperpfister/`): Vorstellung der Diktier-App für Mac und iPhone
  («Bald im App Store», Mac als Download). Das Beispiel lässt sich wirklich bedienen.
  Mac: die rechte ⌘-Taste halten, solange die gezeichnete Taste sichtbar ist, oder diese
  mit Maus, Finger, Leertaste oder Enter gedrückt halten. iPhone: Mikrofon tippen, dann
  «Fertig» tippen; Halten mit dem Daumen geht auch. Währenddessen erscheinen die Wörter.
  Danach streicht ein Stift Zögerlaute und Selbstkorrektur, und der bereinigte Satz steht
  im Feld («ähm der Termin ist am Dienstag, äh, nein, am Mittwoch» → «Der Termin ist am
  Mittwoch.», ein Beispiel aus den Tests der App). «Beispiel abspielen» zeigt denselben
  Ablauf ohne Geste. Kein Mikrofon, kein Ton, nichts wird gespeichert. Geräte mit
  Touch-Bedienung starten in der iPhone-Variante.
- Das Seidenband (`silk.js`) steht auf der App-Seite und in der Bühne 04 der Startseite.
  `wisper.js` steuert die Geste und zeichnet die Tasten, den geharkten Grund der
  Gerätekarten und das Tuch, das am Schluss über dem App-Zeichen und dem ganzen Fenster
  liegt (gedruckt in `seide-*.webp`).
- Spielchischte (`/spielchischte/`): Seite zur iOS-App mit 21 Spielen in fünf Abteilungen,
  Status «Bald im App Store». Das 3 × 3-Schiebepuzzle startet einen Zug vor der Lösung.
  Steine sind Buttons: antippen, ziehen, wischen oder mit Pfeiltasten schieben, auch
  ganze Reihen. «Mischen» spielt je 24 echte Züge, bis die kürzeste Lösung mindestens 12
  Züge braucht. Die Looks Klassisch, Acryl und Minimal gelten für Puzzle und Spieltische
  und wechseln ohne Neustart.
- Fünf Spieltische (Mühle, Schach, Würfel, Billard, Solitär) rechnet `tables.js` live.
  Jeder beginnt als Foto aus derselben Engine und spielt einmal von selbst, sobald er gut
  sichtbar ist. Ein Knopf wie «Würfel werfen» spielt weiter oder stellt das Brett zurück.
  Die Würfel sind gerechnete Körper: Das Resultat steht nicht fest, ein Wisch wirft sie
  auch. Die Seite endet auf dem Tablett der Startseite, daneben die fünf Zusagen der App.
  Dieser Tisch liegt mit seiner Vorderkante (`--nose`) über der letzten Landschaft, die
  dafür um `--fold` hochgezogen ist (`kiste.css`). Die Kante ist aus dem Material des
  Looks; ab 1101 px hebt sich der Tisch beim Scrollen von der stehenden Landschaft ab.
- Beide Seiten dienen als Support-URL für den App Store (`wisperpfister@misterpfister.net`,
  `pfisterkiste@misterpfister.net`). Die Datenschutzerklärungen der Apps liegen unter
  `/wisperpfister/datenschutz/` und `/spielchischte/datenschutz/`.

### Alle Seiten

- Der Strich unter der Kopfzeile zeigt den Lesefortschritt, und darauf fährt der kleine
  rote Zug, der am Seitenende über das Viadukt fährt. Beides ist reines CSS
  (`animation-timeline: scroll()`); ohne Unterstützung oder bei reduzierter Bewegung
  fehlt es.
- Jede Seite endet in einer Landschaft (`vista.js`): Startseite und 404 im Tal,
  Notenrechner am Pass, Schlafrechner am See, Wisperpfister im Alpenflug, Spielchischte
  und Datenschutz am Viadukt. Landschaft und Fusszeile füllen zusammen das Fenster
  (`--ending` in `core.css`). Am Tag geht beim Scrollen die Sonne unter, in der Nacht der
  Mond auf. Was unter dem Seitenende noch sichtbar wird (Gummiband, Boden hinter der
  Safari-Leiste), bleibt dunkel wie der Fuss (`html.at-end`). Der Wechsel geschieht in
  einer Lesepause, weil der Browser dabei die ganze Seite zeichnet, auf dem iPhone erst,
  wenn die letzte Landschaft im Bild ist.
- Safari auf dem iPhone färbt die Statusleiste nach der obersten deckenden Ebene am
  Fensterrand und schaut nur neu hin, wenn eine solche Ebene kommt oder geht. Dafür gibt
  es unsichtbare Streifen (`.bar` in `core.css`): `theme.js` setzt einen nach Farbwechsel
  und Seitenübergang, `panorama.js` in Betrachter und Fokusmodus, `finder.js` in der
  Suche. Am unteren Rand gibt `motion.js` der Safari-Leiste die Farbe des Plakats, das
  gerade obenauf liegt. Andere Browser bekommen keine.
- Native Cross-Document View Transitions verbinden die Seiten (`transitions.js`): Das Bild
  eines Billetts wächst zum Instrument des Rechners, die Taste samt Seide fliegt zum
  Beispiel von Wisperpfister, das Zahlenbrett aus dem Kasten zum Puzzle der
  Spielchischte, jeweils auch zurück. Beim Flug von Taste und Brett öffnet sich die neue
  Seite als Kreis um sie und schliesst sich beim Zurück um ihren Platz; beide Seiten
  bleiben dabei deckend. Beim Sprachwechsel blenden nur die
  Wörter. Ohne Unterstützung oder bei reduzierter Bewegung bleiben es normale Links. Das
  Skript merkt sich die Scrollposition jeder Seite samt Zustand der Kopfzeile und stellt
  beides beim Zurückgehen selbst wieder her, weil Safari eine Seite zeigt, bevor es sie
  gescrollt hat.
- Die Kopfzeile gehört zu dem Raum, der gerade unter ihr liegt. Dunkle Abschnitte nennen
  dafür Wand, Schrift und Akzent (`--room-wall`, `--room-ink`, `--room-mark`), `vista.js`
  reicht sie weiter. Bis 1100 px nimmt die Kopfzeile die Wand an, und deren Kante läuft
  beim Scrollen durch sie hindurch; auf dem iPhone folgt die Statusleiste. Ab 1101 px hat
  sie über Startbild, Bühnen und letztem Himmel keinen eigenen Grund (Klassen `aloft`,
  `staged`, `pale`, `dusk` und `evening` auf `html`).
- Das Farbschema folgt dem System, bis jemand umschaltet; die Wahl gilt in allen offenen
  Tabs. Die Farben öffnen sich als Kreis vom Knopf aus, über der Live-Landschaft aus der
  Sonne, kurz bevor sie stillsteht; bei reduzierter Bewegung wechseln sie sofort.
- Links in Kopf- und Fusszeile messen ab 320 px Breite mindestens 44 × 44 px.
- Die Lupe, ⌘ K / Ctrl K oder `/` öffnet die lokale Suche über Werkzeuge, Apps und Seiten.
  Pfeiltasten wechseln zwischen Treffern, Enter öffnet den Treffer, Escape schliesst den
  Dialog. Umlaute gehen in jeder Schreibweise. Es werden keine Suchanfragen übertragen
  oder gespeichert.
- `404.html` ersetzt die GitHub-Pages-Fehlerseite und verwendet root-absolute Pfade, weil
  sie für jeden unbekannten Pfad ausgeliefert wird. `lost.js` wählt die Sprache nach Pfad
  oder Browser und schreibt die verlangte Adresse auf eine Fallblattanzeige mit sechs
  Zielen. Passt ein Ziel zur Adresse, ist es als Anschluss markiert.
- Eine Content Security Policy verbietet Verbindungen zu anderen Servern. `finder.js`
  setzt sie beim Laden, weil sie im HTML das Vorladen bremst; `unsafe-eval` ist nur für
  die Browserprüfungen offen.
- Englisch (`/en/`): Startseite, Spielchischte und Wisperpfister samt
  Datenschutzerklärungen (`/en/…/privacy/`) gibt es auch auf Englisch. Deutsch bleibt
  Hauptsprache und `x-default`; die Rechner gibt es nur auf Deutsch. Jedes Paar verweist
  per `hreflang` aufeinander und über «EN»/«DE» in der Navigation. Die Skripte wählen
  ihre Texte über `<html lang>`. Bei der Datenschutzerklärung ist die deutsche Fassung
  massgebend; inhaltliche Änderungen immer in beiden Sprachen nachziehen.
- Auffindbarkeit: Jede Seite der Sitemap trägt ein 1200 × 630-Vorschaubild
  (`og-*.jpg`, `og:image` und `twitter:card`). `robots.txt` nennt `sitemap.xml`. Die
  Seiten unter `pfisterkiste/` und `en/pfisterkiste/` leiten vom früheren App-Namen zur
  Spielchischte um.

### Grafik und Rückfälle

Keine Szene braucht WebGL: Zu jeder gibt es einen Rückfall als Bild, SVG, CSS oder
2D-Zeichnung. Er gilt immer, wenn WebGL fehlt oder `?gl=off` in der Adresse steht. Die
Engines zeichnen nur, solange sich in ihrer sichtbaren Szene etwas bewegt. Was im ersten
Bildschirm steht (Landschaft, Ballon, Tasten), startet sofort. Alle anderen starten
nacheinander und nur, während die Seite ruht (`Motion.engine` in `motion.js`), zuerst die,
deren Bild dem Fenster am nächsten ist: Shader bauen dauert, und zwei zugleich oder eine
während des Scrollens gäben Ruckler. Auch das Glas in Bewegung, eine Welle der Seide und
der Flug der Taste halten die nächste zurück. Bis dahin stehen die gedruckten Bilder. Darum
lädt `motion.js` vor allen Skripten, die `Motion`
brauchen.

| Engine | Technik | Rückfall | Fällt auch zurück bei |
|---|---|---|---|
| Landschaften (`alps.js`) | WebGL, Worker mit `OffscreenCanvas` | gedruckte Standbilder, auf der Startseite mit 2D-Wetter | Software-Rendering, `saveData`, reduzierter Bewegung, erzwungenen Farben, dauerhaft zu tiefer Bildrate |
| Ballon (`flight.js`) | WebGL | `balloon-day`, `balloon-night` (Bild des Modells) | `saveData`, erzwungenen Farben |
| Labor (`hero-gl.js`) | WebGL 2 oder 1 | Foto, solange es wartet; SVG-Instrumente | siehe Darstellungsstufen oben |
| Spieltische, Kasten, Schlüsselbrett (`tables.js`) | WebGL 2 mit Float-Puffern | Fotos ohne Knöpfe | Software-Rendering; `saveData` und reduzierte Bewegung: rechnet erst auf Knopfdruck |
| Puzzle und Look-Bretter (`kiste-gl.js`) | WebGL 2 | Bretter aus CSS | Software-Rendering, `saveData`, erzwungenen Farben |
| Seide und Tasten (`silk.js`, `wisper.js`) | WebGL 2 | Startseite: Foto; Wisperpfister: 2D-Zeichnung; Tasten aus CSS | Software-Rendering, erzwungenen Farben |

Reduzierte Bewegung heisst überall: Nichts spielt von selbst, Resultate erscheinen sofort.
Ohne JavaScript bleiben alle Texte lesbar; die Rechner zeigen dann einen Hinweis.

## Rechenregeln und Datensicherung

Noten liegen zwischen 1 und 6, Gewichte zwischen 0.01 und 100; maximal zwei
Dezimalstellen, mit Punkt oder Komma. Höchstens 30 Fächer mit je 100 Zeilen.
Die Anzeige wird kaufmännisch auf 0.01, 0.1, 0.5 oder 1 gerundet. Der zusätzlich
angezeigte Rechenwert ist auf vier Dezimalstellen angenähert. Die Zielplanung
vergleicht intern ganzzahlige Kreuzprodukte; sie sucht die kleinste erreichbare
Note in Schritten von 0.01, 0.1, 0.25, 0.5 oder 1. Eingetragene Noten bleiben
unverändert. Die Markierung bei 4 ist keine allgemeine Bestehensgarantie. Der
Gesamtschnitt der Fächerübersicht ist das Mittel der gerundeten Fachschnitte
(jeweils mit der Rundung des Fachs), angezeigt auf 0.01. Ältere Sicherungen mit
separatem Simulationsgewicht bleiben importierbar; es wird ignoriert.

Schlafdauer: 10 Minuten bis 16 Stunden; Einschlafdauer: 0–180 ganze Minuten. Uhrzeiten
ohne Datum, Alarm oder medizinisches Zyklusmodell. Zeitumstellungen werden nicht
berücksichtigt. Die Punkteformel ist linear, keine universelle Schulregel;
Maximum grösser null und höchstens 1 000 000, Notenskala innerhalb von 1–6. Nötige
Punkte für eine Wunschnote sind ein Mindestwert ohne Aufrundung.

Die Speicherung ist für beide Tools einzeln abschaltbar. Abschalten entfernt
nur deren gespeicherte Daten, die Sitzung bleibt benutzbar. Notenentwürfe werden
auch mit unvollständigen Eingaben bewahrt; beim Schlafrechner bleiben die letzten
gültigen Zeiten erhalten. Zwei offene Tabs überschreiben sich nicht: Eine Änderung in
einem Tab gilt auch im anderen. Unlesbare Sicherungen werden nicht automatisch
überschrieben. Speicherfehler werden angezeigt. Browserdaten sind kein dauerhaftes
Backup: wichtige Noten als JSON exportieren. Importdateien werden auf Grösse
(maximal 2 MiB), Schema, Typen und Werte geprüft. Ersetzen erfordert Bestätigung
und lässt sich rückgängig machen. Auch verzögertes Undo überschreibt spätere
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
.venv/bin/python tests/browser_review.py
.venv/bin/python tests/browser_review.py --browser webkit --output output/playwright/webkit
for suite in tests/*_review.py; do .venv/bin/python "$suite" || echo "Rot: $suite"; done
```

`math.test.js` prüft den Rechenkern in Node. Alle anderen Suiten brauchen den laufenden
HTTP-Server, laden die echten Dateien und verwenden nativen Browser-Speicher. In der
Tabelle steht C für Chromium (Standard), W für WebKit und F für Firefox; ausser bei
reinen C-Suiten wählt `--browser` den Browser. `PATIENCE=3` verlängert die Zeitlimiten auf
langsamen Maschinen, in GitHub Actions gilt das von selbst.

| Suite `tests/…_review.py` | Prüft | Browser | Eigene Optionen |
|---|---|---|---|
| `browser` | Beide Rechner von der Eingabe bis zum Import, blockierter Speicher, Seiten ohne JavaScript, Überlauf bei 19 Breiten von 320 bis 1920 px, Touch-Ziele, Cache-Parameter, keine fremden Anfragen; in Chromium auch Tab-Reihenfolge und Gültigkeit der Stylesheets | C W | `--chromium PFAD` |
| `persistence` | Echte Browser-Neustarts, Abschalten der Speicherung, in Chromium nativ gesperrter Speicher | C W | – |
| `grades` | Notenrechner: Bestandsdaten, Eingabe, Listen, Undo, Planung, Instrument, Übersicht, Punkte, zwei Tabs, Handys, Druck | C W | `--only REGEX` |
| `sleep` | Schlafrechner: Eingaben, Presets, Zifferblatt mit Maus, Stift, Finger und Tasten, Himmel, Kontrast auf der Nachtkarte, Ruhe | C W | – |
| `kiste` | Spielchischte: Puzzle, kürzeste Lösung, Looks, Rückfälle, Schlussbild, Druck, Texte | C W F | `--only REGEX` |
| `wisper` | Wisperpfister: Gesten auf Mac und iPhone, Satz, Seide, Karten, Schlusstuch, Teaser, Ruhe | C W F | `--only NAME,NAME` |
| `tables` | Spieltische, Kasten und Schlüsselbrett: Fotos gegen Live-Bild, Würfe, Gesten, Looks, Kontextverlust; ohne GPU nur die Fotos | C W F | `--only REGEX` |
| `showcase` | Labordemos, Look-Regler mit tatsächlicher Bildänderung, Formatbeispiel, unveränderte Rechnerdaten | C W | – |
| `lab` | Startseite unter dem Panorama: Billette, Labor, Formular, Bühnenstapel, Plakate, Kopfzeile, Kontrastmodus, Fotos von Glas und Seide gegen das Live-Bild, Reihenfolge der Engines | C W | – |
| `cinema` | Die ersten Sekunden der Startseite, gedruckter Ballon gegen das Modell; Panoramaansicht: Bewegung, Ruhe, Verschieben, Tastatur | C | – |
| `summit` | Landschaftswechsel samt Ladefehler, Fokus-Timer, gesperrter Speicher, Deutsch und Englisch | C | – |
| `alpine` | Suche, Kopf- und Fusszeile bei 16 Breiten, Vergleiche beider Rechner, Entwurfsschutz | C | – |
| `alps` | Live-Landschaften mit `?gl=alps`: Übernahme, Kameraflug, Dialoge, Seitenenden, Standbilder, Himmel hinter dem Schlafring, Statusleiste des iPhones, Drehen, Tastatur im Fokusmodus, Farbkreis | C | `--part NAME` |
| `contrast` | Textkontrast ab 4.5:1 auf den deutschen Seiten, gegen jede Verlaufsfarbe und gemalte Pixel, beide Farbschemas, alle Looks | C | – |
| `interaction` | Touch, Vorrang des ersten Fingerzugs, Stufen des Labors, gestoppte Frames in Ruhe und im Hintergrund, Pixelgrenzen, CLS ≤ 0.02, View Transitions | C W | `--headed`, `--axe PFAD` |
| `compatibility` | Alle Seiten der Sitemap, 404 und zentrale Abläufe von 320 bis 1440 px | C W F | `--browser chrome` |
| `meta` | Suche, Kopfzeile, 404, Übergänge samt Flügen und Scrollposition, Metadaten, Content Security Policy | C W F | `--only TEXT` |

Jede Suite akzeptiert `--base-url`, falls der Server nicht auf Port 8000 läuft (zum
Beispiel `--base-url http://127.0.0.1:8810/`, mit Schrägstrich am Schluss), und ausser
`persistence` auch `--output`. `--axe` nimmt eine lokale `axe.min.js` für einen Scan nach
WCAG 2.2 AA und Best Practices, `--browser chrome` die installierte Google-Chrome-Version.
Touch-Profile simulieren Mobilgeräte; Firefox kombiniert nur Fensterbreite und
Touch-Eingabe. Testausgaben unter `output/playwright/` bleiben ausserhalb von Git. Das
[Prüfprotokoll](docs/REDESIGN_QA.md) trennt beobachtete Ergebnisse und offene
Geräteprüfungen.

### Darstellung per URL erzwingen

| Parameter | Wirkung |
|---|---|
| `?gl=off` | Alle Engines aus: Standbilder, SVG, Fotos, CSS |
| `?gl=still` | Labor als ein Standbild, Spieltische gerechnet, aber ohne Selbstlauf |
| `?gl=force` | Labor, Puzzle, Seide und Tasten auch bei Software-Rendering, das Labor auch mit `saveData` |
| `?gl=alps` | Landschaften auch bei Software-Rendering, `saveData` und reduzierter Bewegung (für Tests) |

Bei reduzierter Bewegung bleibt das Labor auch mit `?gl=force` ein Standbild. Sein Zustand
steht in `.hero-visual[data-glass-state]` (`boot`, `waiting`, `compiling`, `live`, `idle`,
`still`, `fallback`) und `[data-glass-tier]`. In der Browserkonsole zeigt `HeroGL.stats`
Renderer, Frames und Backbuffer-Grösse, `HeroGL.render()` erzwingt ein Bild, und
`Tables.stats` meldet den Zustand der Spieltische.

## Dateien und Veröffentlichung

| Datei in `assets/` | Inhalt |
|---|---|
| `core.css` | Farb- und Masstokens, gemeinsame Komponenten, Kopfzeile, Seitenende, View Transitions, Druck und Kontrast |
| `theme.js`, `transitions.js`, `motion.js` | Farbschema und Kreisblende; Seitenübergänge und Scrollposition; Einblendungen, magnetische Buttons, Billette beim Klick, Halt der Bühnen, Warteschlange der Engines |
| `finder.js`, `lost.js` | Suche und Content Security Policy; 404-Anzeige |
| `alps.js`, `alps-paint.js`, `vista.js` | Live-Landschaften und ihr Worker; Seitenenden und Bergsee hinter dem Schlafring |
| `home.css`, `panorama.js` | Startseite; Startszene, Panoramaansicht und Fokus-Timer |
| `weather.js`, `flight.js` | Wetter auf dem Standbild und Fahrzeuge in der Panoramaansicht; Ballon |
| `tickets.js` | Billette von Hand abreissen |
| `workbench.js`, `hero-demo.js`, `hero-demo.css`, `hero-gl.js` | Labor: Auswahl (`benchselect`), Regler und Resultat, Glasobjekt |
| `conversion.js`, `conversion.css` | Formatbeispiel von SpasstoCSV |
| `baseline.js`, `baseline.css`, `baseline-*.svg` | Bühne 06 mit Ballwechsel |
| `tool-math.js`, `tool-storage.js` | Reine Rechenfunktionen; Browser-Speicher |
| `grades.js`, `grades.css`, `sleep.js`, `sleep.css` | Die beiden Rechner |
| `wisper.js`, `wisper.css`, `silk.js` | Wisperpfister; Seide und WebGL-Hilfen der Tasten |
| `kiste.js`, `kiste.css`, `kiste-gl.js` | Spielchischte: Puzzle und Looks; Bretter in WebGL. `kiste.css` gestaltet auch die Datenschutzseiten |
| `tables.js` | Spieltische, Kasten und Schlüsselbrett |
| `day*`, `night*`, `flight-*`, `lake-*`, `pass-*`, `valley-*` | Standbilder der Landschaften (ohne Präfix: Viadukt). `*-m`: Ausschnitt für Handys, `*-open`: ohne Papiernebel |
| `summit-*`, `twilight.*`, `ticket-*`, `tisch-*` | Berg im Notenrechner, Bergsee hinter dem Schlafring, Billette, Fotos der Spieltische (`-hoch`: Plakat, `-breit`: Bühne) |
| `glas-*`, `balloon-day.*`, `balloon-night.*` | Fotos des Notenglases im Labor (`-m`: Fenster bis 680 px); der Ballon, gedruckt aus dem 3D-Modell |
| `seide-hoch.*`, `seide-breit.*`; übrige `seide-*` | Seide der Bühne 04, Licht auf Schwarz; Tuch am Schluss von Wisperpfister |
| `kilian.svg`, `balloon.svg`, `sail.svg`, `train.svg`, `cabin.svg` | Schriftzug und Fahrzeuge der vier Landschaften |
| `headland.svg`, `pines.svg`, `ridge.svg`, `treeline.svg` | Papierwald um das Panorama |
| `og-*.jpg`, `icon-*.png`, `apple-touch-icon.png`, `favicon.svg`, `spielchischte-icon.webp` | Vorschaubilder und Icons; die Manifeste liegen bei den Rechnern |

Es sind klassische Skripte ohne Module. Sie teilen sich Objekte (`Motion`, `Alps`,
`SilkGL`, `KisteGL`, `WorkshopMath`, `WorkshopStorage`) und melden sich über Ereignisse:
`themechange` (Farbschema), `skylight` und `daylight` (Tageszeit auf der Startseite und am
Schlafring), `benchselect` (Auswahl im Labor), `conversionstage` (Formatbeispiel, bewegt das
Schlüsselbrett), `lookchange` (Look der Spielchischte).

Zwei Eigenheiten von Safari: Es führt `defer`-Skripte aus, ohne auf die Stylesheets zu
warten. Darum endet jede Seite mit einem Inline-Skript, das darauf wartet; eine neue Seite
braucht es auch. Und von einer Ebene mit scrollgesteuerter Animation malt es nur die eigene
Fläche: Was sich so bewegt, darf keine Pseudo-Elemente ausserhalb seiner Box haben.

Bilder gibt es als AVIF (per `image-set` oder `<picture>`) und WebP: beide Formate zusammen
erneuern (nur WebP: `tisch-wuerfel`, `spielchischte-icon`). Die Fotos der Spieltische
zeichnet die Engine selbst: `Tables.still(name, {w, h, dress})` in der Browserkonsole
liefert ein Canvas. Wer eine Szene ändert, erneuert alle ihre Fotos; `tables_review.py`
vergleicht sie. Die Ecken des Zahlenbretts auf den Fotos des Kastens (Plakat und Bühne)
stehen in `transitions.js` (`PRINTS`) und sind nach einem Fototausch nachzumessen.

Auch Glas, Seide und Ballon stehen als Foto ihrer selbst da, bis die Engine übernimmt. Wer
eine dieser Szenen ändert, nimmt die Bilder neu auf; `lab_review.py` und `cinema_review.py`
vergleichen sie mit dem Live-Bild:

- `glas-*`: das ruhende `.glass-canvas` bei `?gl=force`, Labor in der Fenstermitte,
  transparent. Der Ausschnitt misst 1.46 × 1.49 Schriftgrössen der grossen Zahl; seine
  Ecke oben links liegt 0.70 links und 0.67 über dem Punkt 50 % / 47 % der Bühne.
- `seide-hoch` (900 × 1422) und `seide-breit` (1600 × 916): das ruhende Canvas der Bühne
  04, auf Schwarz gerechnet.
- `balloon-day`, `balloon-night` (540 × 729, mit Transparenz): `canvas.envelope` in
  Ruhelage bei reduzierter Bewegung, direkt nach dem Zeichnen ausgelesen.

Browser-Speicher (alles läuft auch ohne Zugriff darauf):

| Schlüssel | Speicher | Inhalt |
|---|---|---|
| `misterpfister-theme` | `localStorage` | Gewähltes Farbschema |
| `misterpfister-grades-v2`, `misterpfister-sleep-v2` | `localStorage` | Daten der beiden Rechner |
| `misterpfister-grades-saving`, `misterpfister-sleep-saving` | `localStorage` | Schalter für die Speicherung |
| `mp.view.v1`, `mp.focus.v1` | `sessionStorage` | Landschaft der Startseite; Dauer, Restzeit und Endzeit des Fokusmodus |
| `mp.places.v1` | `sessionStorage` | Scrollposition und Zustand der Kopfzeile jeder besuchten Seite |
| `mp-glq` | `sessionStorage` | Qualitätsfaktor des Labors |

Schlüssel und Formate der Rechner nicht ändern: Sonst finden Besucher ihre Daten nicht.

Skripte und Stylesheets tragen einen Cache-Parameter `?v=flug-N`. Wer eine Datei ändert,
zählt ihn auf allen Seiten und in `ASSET_VERSIONS` in `tests/browser_review.py` hoch.
Sonst laden Browser die alte Datei zum geänderten HTML. Engines, die erst bei Bedarf
laden, stehen samt Parameter in `data-engine`; `alps-paint.js` übernimmt den von
`alps.js`. Von den Bildern tragen nur die gedruckten Tische, Billette, Seiden, Gläser und
Ballone einen Parameter; alle anderen holt der Browser nach zehn Minuten neu.

Der Workflow `Workshop regression tests` prüft bei jedem Push nach `main`, `claude/**` und
`codex/**` und bei Pull Requests nach `main` den Rechenkern und alle Suiten in Chromium ohne
GPU, verteilt auf sechs Jobs. Eine Suite läuft dort erst, wenn sie in der Matrix steht. Vor
dem Push Remote-Änderungen abgleichen, den geprüften Stand ohne Force-Push nach `main`
übernehmen und anschliessend den separaten Workflow `pages build and deployment` sowie die
Live-Seiten prüfen.
