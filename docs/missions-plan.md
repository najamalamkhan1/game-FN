# Missions ka plan (plan, 2026-12-31; Iron Commander asli shakl mein ban gaya, players ke liye abhi band; baqi abhi sirf plan)

## Khulasa

- **Kya:** 1 se 3 dost mil kar bots ke khilaf mission khelte hain. Har mission 8 se 12 minute ka.
- **Map:** ek naya bara jung ka maidan, **Dead Front**, sirf missions ke liye (user ki khwahish, 2026-12-31). Open world nahi: ek maidan, jis ke alag hisse
  alag missions istemal karte hain.
- **Pakke missions (user ki pasand):** Demolition aur Iron Commander.
- **Sab se pehle: Iron Commander**, akele player ka mission (user ka faisla): `docs/iron-commander-plan.md`. Baqi missions us ke baad.

## Map: Dead Front

Chhora hua jung ka maidan: 200 x 200 m (Factory 92 x 92 m hai, yani raqba taqreeban paanch guna). Chhe hisse:

1. **Morcha:** ret ki boriyon ki deewarein, lakdi ke takhte, kaantedar taar. Players yahan se shuru karte hain.
2. **Khaali maidan:** gharhe, jale hue tank aur trucks, dhuaan. Chhupne ki jagah kam.
3. **Toota gaon:** aadhe gire hue ghar, tang galiyan.
4. **Topkhana:** teen bari topein, goliyon ke dher.
5. **Toota pul aur sookha nala.**
6. **Command bunker:** dushman ka aakhri thikana, saath helipad.

**Hadein:**

- Zameen hamwar hogi. Game ka physics dabbon par chalta hai: dhalwan pahar nahi, magar seerhiyan, malbe ke dher aur boriyon ki deewarein ban sakti hain. Morche
  zameen ke andar nahi, boriyon se upar bane honge, kyunke bots neeche nahi utarte. "Sookha nala" bhi do ooncha kinaron ke beech hoga.
- Gaariyan chalayi nahi ja sakengi.
- FPS ka hadaf Factory se kam nahi. Dhuaan aur dhund door ki cheezein chhupati hai, gaon maidan ko do hisson mein kaat-ta hai, saman bar bar wahi istemal hota
  hai. Yeh saade dabbon ke marhale mein napa jayega; na chale to map chhota hoga.
- Bots 85 m se door nahi dekhte. Khule maidan mein sniper un ko be-khabar maar sakta hai, is liye yeh faasla ya raasta theek karna hoga.
- Ek waqt mein 10 fighters hi napay gaye hain. Bari jung ka ehsaas door ki topon ki awaz, dhamakon ki roshni, dhuaan aur lehron se aayega. 16 fighters bhi
  napenge; chale to dushman barhenge.

## Ek mission kaise chalta hai

1. **Pohancho:** screen par nishan aur faasla, thori si larai.
2. **Kaam karo:** E daba kar rakho (crate dhoondo, generator chalao, charge lagao).
3. **Jawabi hamla:** dushman lehron mein aate hain, jagah bachao. Har lehar ke baad 15 se 20 second saans.
4. **Niklo:** waqt ke andar bahar jane wali jagah tak pohancho.

**Haarna mumkin hona chahiye.** Aaj player 4 second mein wapas aata hai aur sehat khud bharti hai, yani mission kabhi haara nahi ja sakta. Is liye:

- Team ki mushtarka zindagiyan: akele 3, do log 4, teen log 5.
- Khatam hon to mission aakhri marhale (checkpoint) se dobara, stars kam.
- Normal aur Hard. Hard mein dushman jaldi dekhte hain, behtar nishana lagate hain, zindagiyan kam.

**3 stars:** (1) mission poora, (2) muqarrar waqt ke andar, (3) koi zindagi khoye baghair.

## Missions

| # | Naam | Kaam | Bana sakna |
|---|---|---|---|
| 1 | **Demolition** (pasand) | Gaon mein aslahe ke 2 zakhire dhoondo, charge lagao, dhamake tak bachao, bhaago | Aasan |
| 2 | **Iron Commander** (**pehle yahi**, akela player) | Bunker tak pohancho, commander aur guards ko giraao; woh zakhmi ho kar doosri jagah bhaagta hai | Darmiyana |
| 3 | **Frontline** | Morche se bunker tak 4 hisse ek ek kar ke qabza karo. Har hisse ke baad jawabi hamla | Aasan |
| 4 | **Silence the Guns** | 3 topein uraao. Jab tak chalti hain, maidan par gole girte hain (zameen par nishan pehle dikhta hai) | Darmiyana |
| 5 | **Hold the Line** | Morcha 5 lehron se bachao. Pehli line gire to peechhe doosri line par jao | Aasan |
| 6 | **Last Helicopter** | Crash hui jagah se black box lo, helipad par signal do, helicopter aane tak bacho | Darmiyana |
| 7 | **No Man's Land** | Snipers ke saamne khula maidan paar karo: smoke, gharhe, tank ki aar | Darmiyana |
| 8 | **Broken Bridge** | Dushman ki madad aane se pehle pul uraao, waqt kam | Aasan |
| 9 | **Tank Hunter** | Ghoomta hua tank, us ke paas ja kar 3 charge lagao | Mushkil: tank bilkul nayi cheez hai |

Meri raaye: pehle 1 se 6, baqi baad mein. Purane khayal (Dead Cargo, Last Signal, Cold Power, Last Train) Port aur Factory ke liye rakhe hain: chahein to
baad mein aa sakte hain, unhein naya map nahi chahiye.

**Baad ke liye:** chhup kar jana, kisi ko bacha kar le jana, qaidi churana. In ke liye bots ko naya dimagh chahiye.

## Game ki hadein, jin ke mutabiq plan bana hai

- **Ek waqt mein kul 10 fighters.** Is se zyada kabhi napa nahi gaya. Yani 3 players hon to 7 dushman zinda; mission ke kul 25 se 35 dushman lehron mein.
- **Bots sirf zameen par chalte hain.** Container, jahaz ke deck ya chhajje par nahi charhte. Is liye har kaam ki jagah zameen par hogi. Player upar charh kar mehfooz na
  baitha rahe, is liye kaam ki jagah par khara hona zaroori hai.
- **Dushman player ke saamne paida nahi honge:** hamesha nazar se bahar aur door.
- **Party 3 logon ki hai**, missions bhi 3 tak.
- Factory aur Port ki shakl nahi badlegi.

## Code mein kya banega

- `shared/missions.js`: har mission sirf data (marhale, jagahein, lehrein, waqt). Naya mission likhna asaan rahe.
- `server/mission.js`: marhale, zindagiyan, lehrein, stars. Sab faisle server par, taake cheating na ho.
- `server/room.js`: teesra mode `mission`. Teams barabar karna (`balanceBots`) aur jeet ka hisaab (`checkWin`) is mein alag hoga.
- **Bots:** "is jagah ki hifazat karo" aur "is jagah par hamla karo", reaction aur nishana mushkil ke hisaab se.
- **Screen:** mission chunne ka safha, nishan aur faasla, kaam ki list, "Hold E", mission ka result.
- **Progress:** account walon ke stars server par (`accounts.js` aaj sirf kills, deaths, matches rakhta hai), guest ke sirf usi browser mein.
- **Inaam:** stars se nayi camo skins. Jo skins aaj muft hain woh muft rahengi.
- **Checks:** naya `tools/check_mission.mjs` (shuru, har marhala, haar, jeet, ek dost ka nikal jana) aur `check_bad.mjs` mein naye messages.

## Marhale

1. **Iron Commander**, apne plan ke mutabiq, Dead Front ke 200 x 120 m hisse par: pehle saade dabbon ka.
2. **Asli shakl:** Blender mein gaon, bunker, topein, tank; mitti, dhuaan, roshni, awazein. Sab se bara kaam yahi hai.
3. **Demolition aur Frontline**, stars, Normal/Hard, progress, mission chunne ka safha.
4. **Silence the Guns, Hold the Line, Last Helicopter.**
5. **Baad mein:** baqi missions, haftawar challenge.

Har marhale ke baad: tests, FPS, docs, commit.

## Faisle jo aap ke hain (meri raaye pehle)

1. **Dost aur bots:** aap ka rule hai ke doston ki team bots se nahi milti. Missions is se alag honge, warna co-op mission ban hi nahi sakta. Aam match ka rule wahi rahega.
2. **Menu kaun banaye:** nayi lobby doosre developer ka taza kaam hai aur "Missions" us mein pehle se likha hai. Raaye: server aur bots yahan banein; safha shuru karne se
   pehle us se baat ho, taake dono ek hi file na badlein.
3. **Inaam:** nayi skins (raaye), ya sirf stars.
