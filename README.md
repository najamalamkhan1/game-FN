# FIRELINE (working title)

Browser multiplayer FPS: 5v5 team deathmatch or free for all, one map (Industrial District), bots, private rooms, grenades and smoke.

## Chalane ka tareeqa

1. Node.js 20 ya naya install karein (https://nodejs.org).
2. Is folder mein terminal kholein aur chalayein:

```
npm install
npm start
```

3. Browser mein http://localhost:3000 kholein.

**Naya map (map v2) ab default hai.** Purana map dekhna ho to link ke aakhir mein `?map=v1` lagayein:
http://localhost:3000/?map=v1 . Tafseel: `docs/map-v2/README.md` aur `CLAUDE.md`.

## Dosto ke saath khelna (public link)

Cloudflare ka free tunnel (koi account nahi chahiye):

```
winget install --id Cloudflare.cloudflared -e
cloudflared tunnel --url http://localhost:3000
```

Jo `https://....trycloudflare.com` link aaye, woh dosto ko bhej dein. Game aur tunnel dono chalte rehne chahiye.

## Folder

- `server/` game server (rooms, bots, hits, accounts)
- `shared/` map, weapons, physics (server aur browser dono use karte hain)
- `public/` browser game: `js/main.js` (game), `js/fpsArms.js` (first-person haath aur guns), `js/world.js` (map ka look), `models/` (3D models)
- `data/` accounts yahan bante hain (khud ban jata hai)

3D models ke credits: `public/credits.html`.
