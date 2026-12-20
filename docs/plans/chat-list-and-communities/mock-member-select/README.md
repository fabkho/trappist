# Mitgliederauswahl · Papier

[Kontaktbogen](kontaktbogen-papier.png): Community oben mit offener Auswahl, Gruppe unten im Ausgangszustand mit zwei gewählten Personen. Die Screenshots zeigen 390 × 844 CSS-Pixel.

| Entwurf | Mitgliederauswahl | Community | Gruppe |
| --- | --- | --- | --- |
| [A · Flach wie bisher](idea-a.html) | Die Überschrift klappt Suche und Vorschläge auf. Die gewählten Personen bleiben als Chips sichtbar – ohne Rahmen um die Auswahl und ohne getönte Ablage. | [PNG](idea-a-community-papier.png) | [PNG](idea-a-group-papier.png) |
| [B · Suche zuerst](idea-b.html) | Das Suchfeld ist immer sichtbar. Treffer erscheinen erst beim Tippen; die Auswahl steht darunter als Zeile mit Namen und Avataren statt als Chips. | [PNG](idea-b-community-papier.png) | [PNG](idea-b-group-papier.png) |
| [C · Mitglieder zuerst](idea-c.html) | Die gewählten Personen stehen als Avatarreihe vor der Suche. Über `+` am Ende der Reihe öffnet sich die Suche direkt darunter. | [PNG](idea-c-community-papier.png) | [PNG](idea-c-group-papier.png) |

HTML-Dateien lokal im Browser öffnen. Jede zeigt beide Sheets und lädt keine externen Ressourcen. `?sheet=community` oder `?sheet=group` zeigt nur ein Sheet; `&state=demo` zeigt die Suche mit Vorschlägen (A) oder Treffern (B/C). `&state=empty` startet ohne Beispieldaten.

`+` fügt ihrer Auswahl direkt eine Person hinzu, ohne Einladung. In Gruppen ist sie selbst dabei und wählt mindestens zwei weitere Personen (maximal 30 insgesamt). In Communities sind weitere Mitglieder optional; „Leer starten“ beginnt mit ihr allein. Titel bzw. Name: maximal 60 Zeichen. Community-Beschreibung: 1–200 Zeichen. Das Bild ist in beiden Sheets optional. Die HTML-Mocks simulieren diese Abläufe lokal, ohne App-Anbindung.
