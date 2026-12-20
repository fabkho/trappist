# Mitgliederauswahl · Papier

[Kontaktbogen B](kontaktbogen-b-papier.png): drei Community-Zustände und die Gruppe mit zwei gewählten Personen. [Ursprünglicher Vergleich A/B/C](kontaktbogen-papier.png). Die Einzelansichten zeigen 390 × 844 CSS-Pixel.

| Entwurf | Mitgliederauswahl | Community | Gruppe |
| --- | --- | --- | --- |
| [A · Flach wie bisher](idea-a.html) | Die Überschrift klappt Suche und Vorschläge auf. Die gewählten Personen bleiben als Chips sichtbar – ohne Rahmen um die Auswahl und ohne getönte Ablage. | [PNG](idea-a-community-papier.png) | [PNG](idea-a-group-papier.png) |
| [B · Suche zuerst](idea-b.html) | Der Chevron klappt Suche und Treffer ein oder aus. Die Community startet eingeklappt, die Gruppe aufgeklappt. Unter der leeren Suchpille stehen drei Vorschläge aus den letzten Einzelchats mit `+`; beim Tippen erscheinen Treffer. „Ausgewählt“ und die Chips erscheinen erst ab einer Person und bleiben beim Einklappen sichtbar. | [Eingeklappt](idea-b-community-papier.png) · [Aufgeklappt](idea-b-community-expanded-papier.png) · [Eingeklappt mit Auswahl](idea-b-community-selected-papier.png) | [Aufgeklappt mit Auswahl](idea-b-group-papier.png) |
| [C · Mitglieder zuerst](idea-c.html) | Die gewählten Personen stehen als Avatarreihe vor der Suche. Über `+` am Ende der Reihe öffnet sich die Suche direkt darunter. | [PNG](idea-c-community-papier.png) | [PNG](idea-c-group-papier.png) |

HTML-Dateien lokal im Browser öffnen. Jede zeigt beide Sheets und lädt keine externen Ressourcen. `?sheet=community` oder `?sheet=group` zeigt nur ein Sheet; `&state=demo` zeigt die Suche mit Vorschlägen (A/B) oder Treffern (C). `&state=empty` startet ohne Beispieldaten. In B sind zu Beginn keine Personen ausgewählt. Für die gezeigte Gruppe Mira und Leonie über die Suche hinzufügen und das Suchfeld wieder leeren.

`+` fügt ihrer Auswahl direkt eine Person hinzu, ohne Einladung. In Gruppen ist sie selbst dabei und wählt mindestens zwei weitere Personen (maximal 30 insgesamt). In Communities sind weitere Mitglieder optional; „Leer starten“ beginnt mit ihr allein. Titel bzw. Name: maximal 60 Zeichen. Community-Beschreibung: 1–200 Zeichen. Das Bild ist in beiden Sheets optional. Die HTML-Mocks simulieren diese Abläufe lokal, ohne App-Anbindung.
