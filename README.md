# Luna — minorportfolio Circulaire Economie

Een portfolio voor de minor Circulaire Economie aan de HAN in Arnhem, van september tot januari. De website bevat een tijdlijn met projecten en een bewerkmodus voor teksten, volgorde en afbeeldingen.

## Portfolio bekijken

[Open het openbare portfolio](https://luna-uyt.github.io/minor-portfolio/).

## Lokaal openen

Open `index.html` in je browser. Er zijn geen installatie- of bouwstappen nodig.

## Portfolio bewerken

Klik bovenaan op **Portfolio bewerken** en koppel je GitHub-account.

Bij de eerste keer maak je zelf een persoonlijke toegangssleutel (fine-grained token) op GitHub. Kies alleen de repository **minor-portfolio**, met **Contents: Read and write**. In het koppelvenster staat een link en een stappenplan. Er wordt geen wachtwoord gevraagd. De sleutel blijft alleen in het geheugen van het tabblad en wordt niet naar de repository, reservekopieën of browseropslag geschreven. Na sluiten, herladen of uitloggen moet je opnieuw koppelen. Alleen het account **luna-uyt** wordt als eigenaar geaccepteerd; GitHub controleert de daadwerkelijke schrijfrechten.

- Versleep projecten met de sleepgreep of gebruik de pijltjes.
- Gebruik **Bewerken** om nummer, titel, ondertitel, link en afbeeldingen te wijzigen.
- Voeg tekstblokken en foto's toe en pas de volgorde aan.
- Gebruik **Nieuw project** voor een extra project.
- Klik in het project op **Opslaan** om het concept te bewaren.
- Klik bovenaan op **Opslaan en publiceren** om de wijzigingen en foto's op GitHub op te slaan. GitHub Pages werkt vervolgens de openbare website bij. De status geeft aan wanneer die versie zichtbaar is.
- Met **Klaar met bewerken** sluit je de bewerkmodus; met **Uitloggen** verwijder je de koppeling uit het tabblad.

Een leeg projectnummer wordt automatisch bepaald door de volgorde op de tijdlijn.

## Wijzigingen bewaren

**Opslaan en publiceren** bewaart wijzigingen duurzaam op GitHub en maakt ze zichtbaar voor andere bezoekers. Projecten en foto's worden in één commit gepubliceerd. Nieuwe foto's komen in `assets/uploads/`; identieke foto's worden niet opnieuw toegevoegd. Eerdere versies blijven in de Git-geschiedenis bewaard.

De gewone knop **Opslaan** in een project bewaart alleen het concept in je browser. Eerder gemaakte lokale concepten blijven via **Lokaal concept openen** beschikbaar. **Reservekopie opslaan** en **Reservekopie openen** blijven bruikbaar. Met **Voorlopig alleen een lokaal concept bewerken** kun je zonder koppeling werken; publiceren vereist de GitHub-koppeling.

Bezoekers zien altijd de gepubliceerde inhoud uit `data/portfolio.json`. Een lokaal concept wordt pas na een bewuste keuze geopend. Als de online versie ondertussen is gewijzigd, wordt publicatie geblokkeerd in plaats van die versie stilzwijgend te overschrijven. Maak zo nodig een reservekopie, haal de **Online versie** op en verwerk je wijzigingen daarin.

## Bestanden

- `index.html`: de pagina en bewerkformulieren.
- `data/portfolio.json`: de gepubliceerde projecten.
- `projects.js`: oorspronkelijke projecten als reserve voor lokaal openen.
- `app.js`: projectvensters, bewerken, verplaatsen en browseropslag.
- `github-sync.js`: koppeling, foto-upload en veilige publicatie naar GitHub.
- `online-editor.js`: koppelvenster, concepten en publicatiestatus.
- `style.css`: vormgeving en weergave op kleinere schermen.
- `assets/`: afbeeldingen die bij de website horen.
- `LEESMIJ.txt`: aanvullende instructies.

De lettertypen DM Sans en Caveat worden via Google Fonts geladen. Zonder internet gebruikt de browser reservelettertypen.

De repository en de website zijn openbaar. Publiceer alleen foto's en informatie die bezoekers mogen zien. Je toegangssleutel wordt uitsluitend naar de officiële GitHub API gestuurd; er is geen aanvullende server of abonnement nodig.

## Controle

De belangrijkste publicatiescenario's zijn te testen met `node --test --test-isolation=none tests/github-sync.test.cjs` (recente Node-versie). De tests controleren onder andere rechten, foto-upload, dubbele afbeeldingen, foutafhandeling en gelijktijdige wijzigingen.
