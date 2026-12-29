# The Podium concert portraits

The [home page](https://thepodium.fun/) opens with the original [golden concert hall](public/art/joy.webp) on a fresh browser. The five new composer-conductors and their halls are fictional. Their portraits accompany all four beginner studies. Choosing a portrait leaves the selected ensemble, score and performance settings intact.

| Opening portrait | Second portrait | Third portrait |
| --- | --- | --- |
| ![Conductor in a golden concert hall](public/art/joy.webp) | ![Conductor in a green tailcoat, Art Deco hall](public/art/joy-nocturne.webp) | ![Conductor in ivory with silver sails overhead](public/art/joy-crescent.webp) |
| Golden concert hall | Art Deco hall | Moonlit auditorium |
| ![Conductor in burgundy under a copper canopy](public/art/joy-canopy.webp) | ![Conductor beneath stained glass](public/art/joy-solstice.webp) | ![Conductor with a silver bob in an opera house](public/art/joy-velvet.webp) |
| Copper canopy | Stained glass hall | Velvet opera house |

## Playback

Use the six dots to choose a painting. Each time the home page opens, it starts one portrait after the last one displayed. The pause button and the next portrait are remembered on this browser when storage is available. Automatic rotation waits 12 seconds between images. The new painting fades over the previous one for 1.6 seconds after it decodes. Hidden tabs, an offscreen banner and open dialogs suspend the timer. A reduced-motion preference or a browser reporting Data Saver disables automatic rotation.

Run `node tools/hero.mjs http://localhost:3000/` against a production build to test the sequence. Set `PODIUM_SHOTS=1` with a local `.tmp` directory to capture desktop and phone crops. The shared framing keeps the title and actions legible during a transition.

The same timer advances the featured beginner piece. Playing a preview or keeping focus on the featured controls holds that piece in place. The chevrons choose the piece independently of the painting.

## Artwork

Each new portrait was generated with the built-in image generation tool using the unchanged `public/art/joy.webp` as the edit reference. The full 1942 × 809 outputs were encoded using `cwebp -q 86 -m 6`. Each prompt combined the shared direction below with the individual passage under its filename.

<details>
<summary>Shared direction and five portrait prompts</summary>

Use case: style-transfer. Edit the supplied original joy.webp painting to produce ONE new production-ready panoramic game hero for The Podium, matching the original composition with a NEW conductor AND a completely different concert hall. Match the original 2.4:1 extra wide landscape ratio and cinematic oil painting, precise expressive brushwork on skin and fabric, dramatic golden rim light, shafts of light with tiny motes, inky brown-black shadows. Preserve the scale, position, gesture and silhouette of the single featured adult conductor seen FROM DIRECTLY BEHIND, head centered at 71% across and 26% down, cropped at the hips, arms outstretched. A single thin white baton extends from the raised RIGHT hand on the right up to just inside the top right corner. Expressive open left hand around x=44%. Natural arm lengths, hands and fingers. The hair and clothing should silhouette clearly against the light. A diverse symphony orchestra facing the conductor fills the lower third of the painting, lifelike bowed strings, music stands, open scores, rich chiaroscuro. Keep the leftmost 30% in exceptionally deep quiet impenetrable shadow like the reference for overlay copy. No visible text, lettering, overlay, UI, borders, watermarks, titles or logos. Make this a unified uninterrupted edge-to-edge painting. Fictional people only.

### [Art Deco hall](public/art/joy-nocturne.webp)

The composer-conductor is an African American woman in her forties, rich dark brown skin, beautiful natural black hair in a rounded crown of tight, individually rim-lit curls, small luminous gold earrings, a fitted midnight emerald velvet conductor's tailcoat with black satin lapels and fine gold cufflinks. A majestic Art Deco concert hall with layered deep teal receding arches, stepped glowing brass sunburst grille over the orchestra and slender amber vertical sconces. Jewel-like teal and old gold, brilliant honeyed stage glow through deep blue-green haze. Make the geometry and exquisite detailing of this hall distinctive.

### [Moonlit auditorium](public/art/joy-crescent.webp)

The composer-conductor is a Japanese American man in his late thirties with warm complexion, short neatly sculpted and swept-back black hair with tapered sides. He wears an immaculate ivory dinner jacket with black collar and trousers, elegantly painted in warm highlights and painterly lavender shadow. An extraordinary contemporary concert hall with sweeping, asymmetrical sail-shaped acoustic shells, curving pale balconies and a midnight indigo ceiling illuminated by hundreds of tiny star-like lights. Silver blue and deep midnight blue play against amber stage light, with a golden glow on the orchestra. The jacket is luminous but retains rich detail.

### [Copper canopy](public/art/joy-canopy.webp)

The composer-conductor is an Indian woman in her forties with warm medium brown skin and gleaming, deep brown-black hair gathered into an elegant low braided chignon secured with a slender gold hair pin, delicate drop earrings. She wears a tailored high-collar dark wine red silk concert jacket with subtle gold woven detail along the cuffs and collar. A breathtaking modern terraced symphony auditorium of honey teak, sculpted overlapping wood balconies and a levitating origami-like geometric canopy of burnished copper acoustic panels interspersed with broad shafts of glowing amber light. A rich burnished copper and amber palette.

### [Stained glass hall](public/art/joy-solstice.webp)

The composer-conductor is an African American man in his late fifties with deep brown skin and close-cropped salt-and-pepper hair, his head turned a fraction to his left showing a glimpse of a neat gray beard in profile. A sharply tailored navy blue-black tailcoat, crisp starched white shirt cuffs and fine silver cufflinks. Exquisite Art Nouveau concert hall, sweeping gold organ pipes flanking a magnificent luminous stained-glass rose window in honey amber and lapis lazuli with elegant botanical tracery, curling wrought-metal balcony rails. Soft dappled light through the stained glass gives the orchestra a magical autumnal golden glow. Keep the hall unmistakably a concert venue.

### [Velvet opera house](public/art/joy-velvet.webp)

The composer-conductor is a poised woman in her early sixties with a sleek straight silver chin-length bob tucked behind one ear, light skin, tiny pearl earrings, and a striking slim tailored black satin tuxedo jacket with sculpted shoulders, narrow silk cuffs and a cinched waist. The venue is a lavish old European horseshoe opera house with vivid dark red velvet drapes, tiers of gilded, ornately carved private boxes with glowing lamps, a hint of an opulent crystal chandelier above, rich ruby-crimson shadows and candle-gold highlights. Capture the thrill of the opening night.

</details>

## Beginner covers

| [Twinkle, Twinkle](public/art/twinkle.webp) | [Minuet in G](public/art/minuet.webp) | [Largo](public/art/largo.webp) |
| --- | --- | --- |
| ![Alpine village under a star](public/art/twinkle-card.webp) | ![Garden pavilion](public/art/minuet-card.webp) | ![River at sunset](public/art/largo-card.webp) |

The built-in image generation tool used the Night and Spring repertoire paintings as style references. Each 1672 × 941 painting has an 800 × 450 WebP companion for the card grid.

<details>
<summary>Cover prompts</summary>

Landscape widescreen 16:9 digital oil-on-canvas painting for an orchestral game's repertoire card, matching the painterly finish of the reference paintings. Produce a new scene in that style, a single full-bleed cinematic landscape. Give it a distinctive, beautiful, atmospheric, jewel-like palette, lyrical lighting and lively tactile impasto brushwork, expressive palette-knife highlights, luminous depth of field. Compose for a central square crop too. Concentrate the subject and brightest points near the upper-middle central third, with naturally deep, very dark and softly brushed foreground at the bottom quarter for overlay. No lettering, graphic elements, musical notes, titles, labels, borders or watermarks. No people.

**twinkle.webp**

Mozart's Twinkle, Twinkle. A single bright golden eight-rayed evening star radiating over a dreamy small alpine village. Many tiny luminous pinprick stars and a swirling milky way of sapphire, turquoise and amethyst with fine golden stardust against a midnight indigo sky at dusk. Tiny amber windows and a slender bell tower nestled in a snowbound valley, dark pine trees, lavender snowy mountain silhouettes. Magical, celestial and tender. No planets or moon. The sky is two-thirds of the picture.

**minuet.webp**

Petzold's Minuet in G. A romantic Baroque garden with a delicate luminous ivory and pale gold circular classical pavilion and its copper dome centered beyond a sparkling fountain. Clipped sculpted hedges, peach roses, deep emerald trees and a sweeping arch of leafy branches lit with dappled light. Misty blue-green hills behind. Pale celadon sky, pearls of light and an elegant, courtly summer afternoon. The pavilion and fountain are framed together in the center.

**largo.webp**

Dvořák's Largo from the New World Symphony. An unforgettable wide slow river glowing like a winding ribbon of molten gold as it meanders through distant layered blue hills and a vast North American prairie valley. Majestic glowing apricot sunset with streaks of sculpted russet and purple clouds mirrored in the water. Warm autumnal russet tree canopy frames one side, fine dark wild grasses in foreground. Quiet, nostalgic and expansive, with a sense of homecoming. No structures.

</details>
