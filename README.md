# Arbeitszeit

Eine kleine Stempeluhr fürs iPhone: Start, Pause und Stopp, Tätigkeiten (z. B. Gremienarbeit), die zusätzlich zur Gesamtzeit mitlaufen, Urlaub und andere Abwesenheiten, Monatsübersicht und Export in die Excel-Vorlage zur Arbeitszeiterfassung.

**Datenschutz:** Die App hat keinen Server, kein Tracking und lädt nichts von fremden Seiten. Alle Zeiten liegen nur im Speicher des Browsers auf dem Gerät, auf dem du sie erfasst. Auf GitHub liegt nur das Programm.

## Einrichten (einmalig, am Rechner)

1. Bei GitHub anmelden, oben rechts auf **+** → **New repository**.
   - Name z. B. `arbeitszeit`.
   - Mit einem kostenlosen Konto **Public** wählen (GitHub Pages geht dort nur mit öffentlichen Repositories). Mit GitHub Pro geht auch **Private** – die Seite selbst ist trotzdem öffentlich erreichbar, nur der Code ist dann versteckt.
   - **Create repository**.
2. Auf der leeren Repository-Seite auf **uploading an existing file** klicken (oder **Add file → Upload files**).
3. Alle Dateien aus diesem Ordner hineinziehen (nicht den Ordner selbst und nicht die ZIP-Datei) und unten **Commit changes** klicken.
4. **Settings → Pages**: bei *Source* „Deploy from a branch“, Branch `main`, Ordner `/ (root)`, **Save**.
5. Nach 1–2 Minuten steht oben auf der Pages-Seite die Adresse, z. B. `https://DEINNAME.github.io/arbeitszeit/`.

Deine Excel-Vorlage gehört **nicht** ins Repository – sonst wäre sie öffentlich. Sie wird in der App auf dem iPhone ausgewählt (siehe unten).

## Aufs iPhone

1. Die Adresse in **Safari** öffnen.
2. Teilen-Symbol → **Zum Home-Bildschirm** → Hinzufügen.
3. Ab jetzt die App **nur über das Symbol** öffnen. Safari und das Home-Bildschirm-Symbol haben auf dem iPhone getrennte Speicher; was du in Safari erfasst, siehst du in der App nicht.
4. In der App unter **Einstellungen**: Name, Personal-Nr., Kostenstelle, Urlaubsanspruch, Übertrag und Sollzeiten prüfen.
5. **Vorlage wählen** (Einstellungen oder Monat) und die Datei `Arbeitszeit_Erfassungstabelle_2027.xlsx` aus der Dateien-App nehmen. Die App merkt sie sich auf dem Gerät.

Nach dem ersten Öffnen funktioniert die App auch ohne Internet.

## Einmal im Monat

Im Reiter **Monat**:

- **Excel-Tabelle** → **Teilen** → **In Dateien sichern** → z. B. ein Ordner deiner Uni-Cloud (dazu muss die App deiner Uni-Cloud installiert sein, dann erscheint sie in der Dateien-App). Die Datei enthält alle erfassten Tage des Jahres, weil die Tabelle Saldo und Resturlaub von Monat zu Monat weiterrechnet. Bitte in Excel öffnen (deutsche Spracheinstellung) – die Vorschau der Dateien-App zeigt die Formelergebnisse nicht neu berechnet an.
- **Tätigkeiten (CSV)** – Stunden pro Tag und Tätigkeit, zum Auswerten.
- **Sicherung** – ebenfalls in die Uni-Cloud legen. Mit dieser Datei stellst du unter *Einstellungen → Sicherung einspielen* alles auf einem neuen Gerät wieder her. Die App erinnert dich, wenn die letzte Sicherung länger als 14 Tage her ist.

## Wichtig zu wissen

- **Daten nur auf dem Gerät.** Wird die App vom Home-Bildschirm gelöscht oder werden die Website-Daten in den iPhone-Einstellungen gelöscht, sind die Zeiten weg – außer in deiner Sicherung. Es gibt keinen Abgleich zwischen iPhone und Rechner.
- **Höchstens 3 Anwesenheiten pro Tag** passen in die Tabelle. Ab der dritten fasst die App zusammen und zählt die Lücken als Pause; die Netto-Zeit bleibt gleich.
- **Kürzel (U, FZ, F, …) und Zeiten am selben Tag:** Die Tabelle ignoriert dann die Zeiten. Die App schreibt sie deshalb nur als Hinweis in die Bemerkung.
- **Feiertage** wie im Blatt „Feiertage“ der Vorlage (Schleswig-Holstein, dazu Heiligabend und Silvester). Für andere Jahre als 2027 trägt die App beim Export die passenden Daten für Ostern, Himmelfahrt und Pfingsten ein.

## Updates

Neue Dateien einfach wieder über **Add file → Upload files** hochladen und die alten überschreiben. Die App holt sich die neue Version beim nächsten Öffnen mit Internet (eventuell erst beim zweiten Öffnen).

## Dateien

| Datei | Zweck |
|---|---|
| `index.html` | Die Seite |
| `app.js` | Bedienung und Speicherung |
| `core.js` | Rechenlogik und Excel-Export |
| `jszip.min.js` | Bibliothek zum Lesen/Schreiben von .xlsx (JSZip 3.10.1, MIT-Lizenz) |
| `sw.js` | Offline-Betrieb |
| `manifest.webmanifest`, `icon-*.png` | App-Symbol und Name für den Home-Bildschirm |
