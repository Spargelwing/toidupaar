# Toidupaar – seadistusjuhend

Toidupaar on veebiäpp (PWA), mille saab iPhone'is avakuvale lisada nagu tavalise äpi. Kõik on tasuta:

| Mis | Kus | Hind |
|---|---|---|
| Äpi failid (veebileht) | GitHub Pages | tasuta |
| Ühised andmed kahe telefoni vahel | Supabase (Free plan) | tasuta |
| AI retseptiideed (valikuline) | Anthropic API | ~2–5 senti soovituse kohta |

---

## 1. Pane äpp veebi (GitHub Pages)

1. Logi sisse aadressil github.com ja loo uus repo, näiteks `toidupaar` (võib olla **Public**; andmeid seal pole, ainult kood).
2. Lae kõik selle kausta failid repo juurkausta (`index.html`, `css/`, `js/`, `icons/`, `manifest.webmanifest`, `sw.js` jne).
   - Lihtsaim viis: repo lehel **Add file → Upload files** ja lohista failid sinna.
3. Repo **Settings → Pages → Build and deployment**: Source = *Deploy from a branch*, Branch = `main`, kaust `/ (root)` → **Save**.
4. Paari minuti pärast on äpp aadressil `https://<sinu-kasutajanimi>.github.io/toidupaar/`.

## 2. Ühised andmed (Supabase)

Ilma selleta töötab äpp, aga kumbki telefon näeb ainult oma andmeid.

1. Mine supabase.com → **Start your project** ja logi sisse GitHubiga.
2. **New project**: nimi `toidupaar`, regioon **Frankfurt (eu-central-1)**. Andmebaasi parooli pane ükskõik milline tugev parool (äpp seda ei vaja).
3. Kui projekt on valmis: vasakult **SQL Editor → New query**, kleebi sinna faili `supabase.sql` sisu ja vajuta **Run**. Peab tulema „Success".
4. **Project Settings → API** (või **Connect**): kopeeri
   - **Project URL** (`https://xxxx.supabase.co`)
   - **Publishable key** (`sb_publishable_…`) või vanemates projektides **anon public** key (`eyJ…`)
5. Ava äpp oma telefonis → ⚙️ **Seaded → Sünkimine** → kleebi URL ja võti → **Loo ühendus**.
6. Vajuta **📤 Saada liitumislink partnerile** ja saada link elukaaslasele (nt WhatsAppis). Kui ta lingi avab, liitub tema telefon automaatselt ja äpp küsib, kumb ta on.

> Supabase'i tasuta projekt pannakse pausile, kui seda 7 päeva ei kasutata. Igapäevase kasutusega seda ei juhtu. Kui juhtub, vajuta Supabase'i lehel **Restore**.

## 3. Lisa iPhone'i avakuvale

1. Ava äpi aadress **Safaris** (mitte Chrome'is).
2. Jaga-nupp (ruut noolega) → **Lisa avakuvale** → **Lisa**.
3. Nüüd avaneb Toidupaar täisekraanil nagu tavaline äpp.

## 4. Esimesed sammud

1. **Mina** → loo PIN (vähemalt 6 numbrit) → täida profiil. Selle järgi arvutatakse sinu kalorid, valk ja portsjonid.
2. **Mina → Söögikorrad**: sea kellaajad ja vajuta **📅 Lisa meeldetuletused kalendrisse**, siis tuleb iPhone'i kalendrist teavitus iga söögikorra ajal.
3. **Swipe**: hinnake mõlemad retsepte ja toiduaineid (🚫 = ei söö üldse või allergia). Kui mõlemale meeldib, tekib 💞 match.
4. **Plaan** → **See nädal**: äpp valib matchide hulgast retseptid ja jagab nädala prep-sessioonideks (vaikimisi 4 + 3 päeva).
5. **Ostud**: ostunimekiri koos Maxima, Rimi ja Prisma hinnavõrdlusega.
6. Prepi päeval: **Plaan → 📋 Valmistamise juhend** näitab koguseid ja järjekorda. Kui kaalud valmis toidu ära, ütleb äpp, mitu grammi kummagi karpi panna.

## Privaatsus

- Kaal, vööümbermõõt, süstid ja profiil krüpteeritakse sinu PIN-iga (AES-256) **enne**, kui need telefonist lahkuvad. Partner ega Supabase ei näe neid.
- Partnerile on nähtavad ainult sinu päevased kalori- ja valgueesmärgid, sest neid on vaja ühise toidu portsjonite jaoks.
- Progressipildid jäävad ainult sinu telefoni (krüpteeritult) ega sünki.
- Äpp lukustub ise, kui see on üle 2 minuti taustal.
- **Kui PIN ununeb, ei saa progressi andmeid taastada.**

## Hinnad ja toitained

- Toitainete väärtused on keskmised (Fineli/USDA põhjal) ja on hinnangulised.
- Poehinnad on ligikaudsed (detsember 2026). Ostunimekirjas puuduta hinda, et seda muuta. Muudetud hind on ühine mõlemale.
- Kalorivajadus arvutatakse Mifflin-St Jeori valemiga, valk kohandatud kehakaalu järgi. Wegovy kasutamise ajal pea eesmärgid nõu oma arsti või toitumisnõustajaga.

## AI retseptiideed (valikuline)

1. Loo konto aadressil console.anthropic.com → **API Keys → Create Key**.
2. Pane **Billing** all kindlasti kuulimiit (nt 5 €).
3. Äpis ⚙️ **Seaded → AI** → kleebi võti. Võti jääb ainult sellesse telefoni.
4. **Retseptid → ✨ AI idee**: AI koostab teie maitse järgi uue retsepti äpi toiduainetest, nii et toitained arvutatakse automaatselt.

## Nutikad teavitused (valikuline)

Telefon annab märku **ainult siis, kui söögikord on märkimata** (ja 45 min hiljem uuesti), lisaks swipe'i päev, süstipäev ja partneri plaksud. Töötab iPhone'is iOS 16.4+, kui äpp on avaekraanilt avatud.

1. **SQL:** Supabase → SQL Editor → New query → kleebi faili `supabase/push.sql` sisu → Run.
2. **Funktsioon:** Supabase → Edge Functions → Deploy a new function → Via Editor. Nimi: `push`. Kleebi faili `supabase/functions/push/index.ts` sisu → Deploy. Seejärel funktsiooni seadetes lülita **Verify JWT** välja.
3. **Saladus:** Edge Functions → Secrets → Add new secret: nimi `VAPID_PRIVATE_KEY`, väärtus on sulle eraldi antud failis (rida `VAPID_PRIVATE_KEY=...`, ainult osa pärast `=`). Seda võtit ära jaga kellegagi ega pane GitHubi.
4. **Telefonis:** ava Toidupaar avaekraanilt → Mina → 🔔 Teavitused telefoni → Lülita sisse → Luba. Vajuta „Saada proovi-teavitus". Sama teeb ka partner oma telefonis.
