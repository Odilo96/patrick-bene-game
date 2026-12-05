# Schieflage · Patrick / Bene Game

Ein 3D-Kugelspiel mit Wii Balance Board für Raspberry Pi. Drei Parcours,
Holzbrett mit echten Löchern, Wandkollisionen, goldene Sammelringe, grünes Ziel,
Partikeleffekte, Animationen und synthetische Roll-, Aufprall-, Sammel-, Erfolgs-
und Lach-/Verlusttöne. Beim Verlieren erscheint ein lachender Cartoon-Penis.

## Am Computer starten

Node.js 22.12+ oder 24+, npm und ein WebGL-2-Browser werden benötigt.

```bash
npm ci
npm run dev
```

Die angezeigte Adresse öffnen (normalerweise http://localhost:5173).
Pfeiltasten/WASD bewegen die Kugel, Leertaste pausiert, R startet neu.
Auf Touch-Geräten gibt es ein Steuerkreuz. Nach dem Bedienen von Buttons ggf.
ins Spielfeld klicken, damit die Spieltasten wieder den Fokus haben.
Unter „Deine Balance“ lässt sich ausdrücklich zwischen **Tastatur** (auch für
das Touch-Steuerkreuz) und **Balance Board** wechseln. Standard ist Tastatur.
Eine Board-Verbindung ändert diese Auswahl nicht. Beim Wechsel während eines
Laufs pausiert das Spiel, Zeit und gesammelte Ringe bleiben erhalten. Mit
„Weiter geht’s“ fortsetzen. Ohne verfügbares Board lässt sich der Board-Modus
nicht starten; dann verbinden oder wieder Tastatur wählen.
Sammle alle drei Ringe und rolle ins grüne Ziel. Bestzeiten werden je Parcours
lokal gespeichert. Ton startet nach Benutzeraktion und ist abschaltbar.

## Raspberry Pi und echtes Board

Empfohlen: Pi 4/5 mit aktuellem 64-Bit Raspberry Pi OS Desktop, Bluetooth und
Chromium mit Grafikbeschleunigung. Ältere Pi-Modelle sind nicht geprüft.
Die Hardwareanbindung ist vorbereitet, aber mangels Pi/Board hier nicht getestet.

### Einrichtung

```bash
git clone https://github.com/Odilo96/patrick-bene-game.git
cd patrick-bene-game
node --version
npm ci
sudo apt update
sudo apt install python3-venv python3-dev build-essential bluetooth bluez
python3 -m venv .venv
.venv/bin/pip install -r bridge/requirements.txt
sudo modprobe hid_wiimote
```

Das private Repository benötigt einen GitHub-Nutzer mit Zugriff.
Rote SYNC-Taste im Batteriefach des Boards drücken. Dann `bluetoothctl` öffnen:

```text
power on
scan on
```

Die Adresse des Geräts `Nintendo RVL-WBC-01` merken. SYNC ggf. erneut drücken
und die tatsächliche Adresse statt des Platzhalters einsetzen:

```text
connect XX:XX:XX:XX:XX:XX
trust XX:XX:XX:XX:XX:XX
scan off
quit
```

Wii-Pairing unterscheidet sich von normalen PIN-Geräten. Zuerst direkte
Verbindung bei blinkender LED versuchen; keine beliebige PIN eingeben.
Die Bluetooth-Einrichtung kann je nach BlueZ-Version und Board abweichen.
Die Brücke übernimmt keine Bluetooth-Kopplung. Der Kernel muss danach ein
Balance-Board-Eingabegerät bereitstellen:

```bash
grep -A 10 -i 'balance board' /proc/bus/input/devices
```

Ohne dieses Gerät zunächst Bluetooth/Treiber prüfen. Bei „Permission denied“:
`sudo usermod -aG input "$USER"`, danach ab- und anmelden.

### Spielen

Terminal 1: `.venv/bin/python bridge/board_bridge.py`

Terminal 2: `npm run dev`

Chromium auf dem Pi öffnen: http://localhost:5173. Im Spiel bei
`ws://localhost:8765` auf ↗ klicken und als Steuerung **Balance Board** auswählen. Mittig und ruhig auf dem Board stehen,
„Mittelpunkt kalibrieren“ drücken und auf die Bestätigung warten. Dann starten.
Die Kalibrierung mittelt 60 Messungen. Empfindlichkeit und Achsenumkehr lassen
sich im Spiel einstellen. Beim Absteigen oder Signalverlust pausiert das Spiel.
Bei Bluetooth-Abbruch versucht die Brücke alle drei Sekunden erneut zu verbinden.
Das Board auf ebenen, rutschfesten Boden stellen; kleine Gewichtsverlagerungen
reichen, Abspringen ist nicht nötig.

Für die Anzeige auf einem anderen Computer im vertrauenswürdigen Heimnetz:
Brücke explizit mit `--host 0.0.0.0` starten, Spiel unter `http://PI-IP:5173`
öffnen und `ws://PI-IP:8765` eingeben. Standardmäßig bindet die Brücke nur an
localhost. Beide Dienste sind für lokalen Gebrauch ohne Anmeldung gedacht,
nicht zur Internetfreigabe. HTTPS kann unverschlüsseltes ws:// blockieren;
für diesen Aufbau die lokale HTTP-Seite nutzen.

### Simulation ohne Hardware

```bash
.venv/bin/python bridge/board_bridge.py --demo
```

Auf Windows `python` statt `.venv/bin/python` verwenden. Das simulierte Signal
mit 75 kg ist im Spiel als SIMULATION markiert. `--device /dev/input/event7`
wählt ein bestimmtes Eingabegerät, `--port` einen anderen WebSocket-Port.

## Prüfen und bauen

```bash
npm test
python3 -m unittest discover -s bridge -p 'test_*.py'
npm run build
npm run preview
```

`dist/` enthält das gebaute Spiel. Ein HTTP-Server wird benötigt;
direktes Öffnen über file:// ist nicht vorgesehen. Nach Installation werden
keine externen Bilder, Fonts, Audio-Dateien oder Laufzeit-CDNs benötigt.

Browserprüfung bei laufendem Entwicklungsserver:

```bash
npx playwright install chromium
npm run test:ui
```

Screenshots stehen unter `test-results/`. Die Physiktests prüfen Kollisionen,
Löcher und die Erreichbarkeit aller Ringe/Ziele. Browserprüfungen decken
Desktop/Mobilansicht, Bedienung und simulierte Board-Signale ab.

## Aufbau und Referenzen

- `src/main.js`: Three.js-Szene, GSAP-Animationen, Audio, Spielzustände, Eingabe.
- `src/physics.js`: Drei Parcours und Physik mit 120 Hz.
- `src/style.css`: Responsive Oberfläche mit reduzierten Effekten bei „Bewegung reduzieren“.
- `bridge/board_bridge.py`: Python-WebSocket-Brücke zu Linux evdev.
- `bridge/balance.py`: Gewicht und Schwerpunkt aus den vier Sensoren.

Die Brücke verwendet bereits kalibrierte Achsen des
[Linux-Treibers hid-wiimote](https://github.com/torvalds/linux/blob/master/drivers/hid/hid-wiimote-modules.c):
ABS_HAT0X/0Y/1X/1Y entsprechen vorn rechts, hinten rechts, vorn links, hinten links
mit 0,01 kg pro Einheit. Dokumentation:
[Three.js](https://threejs.org/docs/pages/WebGLRenderer.html),
[GSAP](https://gsap.com/docs/v3/GSAP/Timeline/). Versionen sind in package-lock.json fixiert.
