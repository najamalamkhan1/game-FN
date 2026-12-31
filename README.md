# FIRELINE

Browser mein chalne wala multiplayer FPS: Team 5v5 ya Free for all, 10 players tak. Akele khelein to baqi jagah bots hote hain; doston ki team ke sath sirf asli players milte hain, bots nahi. Private rooms, party, grenades
aur smoke. Match 6 minute ka hota hai, agla tab shuru hota hai jab players Play again dabayein.

Do maps hain, lobby mein chune jate hain:

- **Abandoned Factory** (`/`)
- **Abandoned Port** (`/?map=port`)

## Mission: Iron Commander

Menu mein **Missions** kholein, **Play mission** dabayein, Normal ya Hard chunein, phir **Accept and start**. Yeh akele player ka mission hai: Dead Front par commander ko dhoondo, maaro, aur zinda niklo. Wahan sab dushman hain. Jhuk kar
chalne (C) se woh kam dekhte aur sunte hain. Radio room ka naqsha dekhne aur alarm kaatne ke liye E dabaye rakhein.

- **Chhupna:** jhariyon aur oonchi ghaas mein jhuk kar (C) baithein. Screen par **Hidden** likha aaye to dushman aap ko nahi dekhte. Goli chalane par 3 second ke liye jagah khul jati hai, aur jo 3-4 metre tak aa jaye woh dekh leta hai. Jhari goli nahi rokti.
- **Normal** mein 3 zindagiyan, **Hard** mein 1.
- **Stars:** commander khatam aur aap bahar, 10 minute ke andar, koi zindagi khoye baghair. Har star ek dafa mil jaye to rehta hai, chahe alag alag koshishon mein mile.
- **Inaam:** pehli jeet par **Iron** skin, jo har fighter pehen sakta hai (Fighters mein sab se aakhri rang).
- Baghair account ke stars isi browser mein rehte hain. "Save your name" karne par account mein chale jate hain, phir har computer par milte hain.

## Chalane ka tareeqa

1. Node.js 20 ya naya install karein (https://nodejs.org).
2. Is folder mein terminal kholein aur chalayein (`npm install` sirf pehli dafa, us waqt internet chahiye):

```
npm install
npm start
```

3. Browser mein http://localhost:3000 kholein.

Agar port 3000 par koi aur program chal raha ho, to doosra port dein (PowerShell):

```
$env:PORT=3177; npm start
```

Phir http://localhost:3177 kholein. Pehli dafa load hone mein der lagti hai.

## Controls

| Key | Kaam | Key | Kaam |
|---|---|---|---|
| WASD | Chalna | Mouse left | Goli chalana |
| Space | Jump | Mouse right | Aim |
| Shift | Slide | C | Crouch |
| R | Reload | Q | Pistol / bari gun |
| G | Grenade | T | Smoke |
| B | Gun badalna (goliyan utni hi rehti hain) | Tab | Scoreboard |
| Enter | Chat | Esc | Menu |

Free for all mein sab se zyada kills wala jeetta hai (barabar hon to points). Match ke beech team badalna aik death gina jata hai: 4 second baad
nayi team mein wapsi.

Slide ke dauran Space dabane se slide se seedha jump lagta hai.

Guns: assault rifle, SMG, machine gun, shotgun, sniper rifle, aur pistol hamesha saath.

## Graphics

Settings mein (ya match ke dauran Esc dabakar) Low, Medium, High ya Ultra. Shuru mein Medium hota hai. Level foran badalta hai, page refresh nahi
karna parta. Ultra par bhi ab cheezon ke kinare paas jane par kaale nahi hote. Laptop ke andar wale graphics (jaise Intel UHD) ke liye Low ya Medium behtar hai; High aur Ultra achhe card ke liye hain.
Low aur Medium par bhi ab kinare hamwar hain (seerhi jaise daant nahi).

## Dosto ke saath khelna (public link)

Cloudflare ka free tunnel (koi account nahi chahiye):

```
winget install --id Cloudflare.cloudflared -e
cloudflared tunnel --url http://localhost:3000
```

Jo `https://....trycloudflare.com` link aaye, woh dosto ko bhej dein. Port wahi likhein jis par game chal raha hai. Game aur tunnel dono chalte
rehne chahiye; band karte hi link khatam ho jata hai.

Pehli dafa Factory taqreeban 39 MB aur Port 18 MB download karta hai (8 Mbit internet par koi ek minute); agli dafa bohat kam. Match ke beech internet
toot jaye to player khud usi match aur team mein wapas aata hai, magar us ke kills aur deaths zero se shuru hote hain.

## Folder

- `server/` game server (rooms, bots, hits, parties, accounts)
- `shared/` maps, weapons, physics (server aur browser dono use karte hain); maps ki list `maps.js` mein
- `public/` browser game: `js/main.js` (game), `js/factoryWorld.js` aur `js/portWorld.js` (dono maps ka look), `models/` (3D models)
- `tools/` jaanch aur 3D models banane ke scripts (khelne ke liye zaroori nahi)
- `docs/` tafseel, FPS ke numbers aur tasveerein
- `data/` accounts yahan bante hain (khud ban jata hai). Is mein players ka data hota hai: kisi ko na bhejein

## Developers ke liye

- `CLAUDE.md`: kaunsi cheez kis file mein hai, aur kis tabdeeli ke baad kaunsi jaanch chalani hai.
- `docs/map-v2/README.md`: dono maps ki poori tafseel, naya map kaise banta hai ("Adding a map"), kya abhi baqi hai.
- `docs/iron-commander-plan.md`: pehle mission ka plan (ban chuka hai). Baqi missions ka plan: `docs/missions-plan.md`.
- `docs/naya-map-idea.md`: agle, chote map ka idea (abhi bana nahi).

3D models ke credits: `public/credits.html` (game mein `/credits.html`). Yeh file game ke saath rehni chahiye.
