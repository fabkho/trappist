# Einmalige Tipps in Friends · Papier

[Kontaktbogen](kontaktbogen-papier.png) · Vier Ansichten in 390 × 844 px. Die HTML-Entwürfe laufen ohne App, Server oder Netz. Neu laden setzt den Entwurf zurück.

| Entwurf | So funktioniert er | Einzelansichten |
| --- | --- | --- |
| [A · Schritt für Schritt](idee-a.html) | Eine Markierung zeigt erst auf den ersten Chat, dann auf den Globus. „Weiter“ wechselt den Tipp; „Überspringen“ beendet beide. Die Ziele sind sichtbar, aber erst nach dem Schließen bedienbar. | [Chat](a1-chat-papier.png) · [Globus](a2-globus-papier.png) |
| [B · Zwei Tipps im Sheet](idee-b.html) | Beide Tipps stehen untereinander: zwei Bilder, einmal „Verstanden“. Friends bleibt im Hintergrund sichtbar. Auch ×, Escape oder Tippen außerhalb des Sheets schließen es. | [Sheet](b-tipps-sheet-papier.png) |
| [C · Hinweise in der Liste](idee-c.html) | Ein Hinweis hängt am Globus, der andere steht unter dem ersten Chat. Suche und Chatliste bleiben bedienbar. × schließt nur den Community-Tipp, „Verstanden“ schließt beide. | [Inline](c-inline-tipps-papier.png) |

**Empfehlung: C.** Beide Hinweise stehen dort, wo die Aktion stattfindet, ohne den Weg zu einer Nachricht zu blockieren. Dafür braucht die Liste vorübergehend mehr Platz. B kostet nur eine Bestätigung, zeigt aber weniger direkt, wo man tippt. A zeigt die Ziele am deutlichsten, unterbricht dafür am längsten.

**Einmalig in der App:** Den Chat-Tipp erst anbieten, wenn ein auswählbarer Chat da ist; den Globus-Tipp bei Bedarf unabhängig davon zeigen. Die Tipps nach Bestätigung oder Schließen nicht erneut zeigen. Der Punkt am Globus hat einen eigenen Zustand: Er verschwindet erst beim ersten Besuch von Communities, nicht beim Wegklicken eines Tipps. Die vorhandene Zeilenaktion „Auswählen“ bleibt als Alternative zum Gedrückthalten verfügbar.

A öffnet mit `?schritt=2` direkt beim Globus. In allen Entwürfen lässt sich die Auswahl nach dem Schließen ausprobieren: einen Chat gedrückt halten oder per Tastatur die Zeilenaktion „Auswählen“ aufrufen. Globus und Chat öffnen nur eine Vorschau; die Entwürfe schreiben nichts in die App.
