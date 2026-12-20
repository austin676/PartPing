# PartPing demo video: a client's journey (about 4 minutes)

The video follows the order a real client meets PartPing, not a tour of pages. It tells one story: **a line breaks down at a factory in MIDC Hingna and PartPing gets it running again**, seen by each person involved.

| # | Who is using it | What they do | Page | Time |
|---|---|---|---|---|
| 1 | Nobody yet: the problem | Opening scene | (opening) | 0:00 |
| 2 | **A dealer joining the network** | Puts their messy stock list in, once | `/stock` | 0:20 |
| 3 | **Maintenance head, line down** | Reports the breakdown and the part | `/request` | 0:50 |
| 4 | Maintenance head | Compares options and decides | `/request/:id` | 1:15 |
| 5 | Maintenance head | Pings the best holders | `/request/:id` | 2:00 |
| 6 | **The holder, on a phone** | Gets the ping, answers in one tap | `/holder` | 2:10 |
| 7 | Maintenance head | Sends a runner, tracks the part, checks it at the gate | `/track/:id` | 2:35 |
| 8 | Maintenance head | Line running: what it saved | `/track/:id` | 3:05 |
| 9 | **The factory owner or network desk** | Sees the impact and why the network grows | `/insights`, `/grow` | 3:25 |
| 10 | Close | | | 3:50 |

**How to read each scene:**
- **WHO / WHY** sets the scene for you; it is not said aloud.
- **DO** is the exact clicks.
- **POINT AT** is where the mouse should rest while you talk.
- **SAY** is the narration.

---

## Setup before recording

1. **Fresh network:** stop the server, run `npm run reset`, start it again (`npm run dev`, or `npm start` after a build). On Railway, delete `/data/partping.db` and restart. The demo clock starts at **Monday 10:35** and runs at **10x**.
2. **Two windows side by side:**
   - **Window A, the factory (laptop):** a normal browser window, about 1280 px wide, open at `/request`. Top-bar role: **Requester**.
   - **Window B, the holder's phone:** a private/incognito window. Open DevTools → device toolbar → a phone such as **iPhone 12 Pro (390 px)**, or just make the window about 400 px wide. Open `/holder`. The page switches the role to **Holder** on its own.
3. **Map:** if Window A shows the 2D map and you want 3D, press **3D** on the map once; it is remembered.
4. **Dry run first.** Do the whole flow once, from scene 2 to scene 8, and note:
   - which holder is **#1** for `6205 2rs` (in our runs, *Dhruv Press Tools*, the stores of another factory nearby);
   - the handover code is shown on the track page, so you don't need to note it.

   Then **reset again** before the real recording.
5. Browser zoom at 100%, bookmarks bar hidden, notifications off, record at 1080p. To capture the opening scene, open Window A as a **new** window right before recording (it plays once per browser session).

---

## Scene 1: The problem (0:00–0:20)

**WHO / WHY:** Sets the stakes before anyone touches the app.

**DO:** Let the opening scene play in Window A: the camera falls to a conveyor, it stops under hazard stripes, a bearing glows, a ring spreads, three holders light up. It ends by itself after about 7 seconds.

**SAY:**
> Ten past eight in MIDC Hingna. A fabrication line stops because one bearing has failed. It's a part that costs about a hundred and sixty rupees. Every hour the line waits costs eighteen thousand. The part is almost always somewhere nearby, in another factory's store, a dealer's counter or a repair shop, but nobody knows where. That's what PartPing solves.

---

## Scene 2: A dealer joins the network (0:20–0:50)

**WHO / WHY:** Before anyone can find a part, shops have to share what they hold. This is the one-time step for a new member, and it is why the data is honest about being messy.

**DO (Window B, or temporarily widen it):**
1. In "You are answering as", pick **Wadi Tools & Bearings**.
2. Go to **Stock** (menu, or `/stock`).
3. Click **Load the sample messy list (40 rows)**.
4. Click the **Fixed automatically** count to filter, then click it again to show all.
5. Click **Import N rows**.

**POINT AT:**
- the four counts: clean / fixed automatically / needs a look / rejected;
- one fixed row, e.g. `approx 12` read as *about 12*, or `b-48 fenni belt` matched to *FENNI B48*;
- a rejected row: `TOTAL`, a blank line or `Cotton waste`;
- after import: *"Imported … lines. They are searchable now."*

**SAY:**
> First, the network. A dealer joins by sharing the stock list they already have: here, a rough spreadsheet with typos, "approx" quantities and junk rows. PartPing cleans it, shows every change it made, and only asks about the rows it can't be sure of. One click, and the stock is searchable by every factory nearby.

---

## Scene 3: The breakdown is reported (0:50–1:15)

**WHO / WHY:** The maintenance head at *Vainganga Fab Works*. The line has stopped and they need the part now.

**DO (Window A, `/request`):**
1. Factory: leave **Vainganga Fab Works · Hingna**. Cost per hour shows **18000**.
2. Optional: click the machine **Overhead conveyor C-1** to show its usual parts.
3. In **Part number**, type `6205 2rs` slowly and let the suggestion list show; press Enter on the best match.
4. **Line stopped at:** `08:10`. **Deadline:** End of shift.
5. Click **Find the part**.

**POINT AT:** the line under the part field (*Identified as 6205-2RS … exact equivalents …*), then the red **Rs … lost so far** line next to the button.

**SAY:**
> Now the breakdown. The maintenance head types the part number the way it's printed on the old bearing. PartPing recognises it, and knows which other brands are exact replacements and which fit with a caveat. They enter when the line stopped and when it has to run again. The meter is already counting the loss.

---

## Scene 4: Seeing the options and deciding (1:15–2:00)

**WHO / WHY:** The same person, choosing where to get the part. This is the core of the product, so take your time here.

**DO (Window A, search page):**
1. Pause on the top: hazard band, the big red meter, the map with rings spreading along the roads and holders lighting up.
2. Scroll to the first tag (**#1**).
3. Click **Most certain** and watch the order change, then click **Fastest restart** again.
4. Click **Explain** on tag #1, scroll the drawer once, then close it with Esc.
5. Tick **Compare** on tags #1 and #2 to show the side-by-side table, then click **Clear**.
6. Click **Filtered out** to expand it for two seconds.
7. Scroll the right column to **If nobody has it** for two seconds.

**POINT AT:** on tag #1, *expected to restart*, *P(in time)*, *Saves vs usual*, *Last confirmed*, and the **EXACT** stamp; on an equivalent, the **FITS WITH CAVEAT** stamp and its one-line caveat.

**SAY:**
> PartPing searches outward ring by ring in travel time, not distance, using traffic at this hour. Holders light up as the ring reaches them. Every option is a tag that answers one question: when will my line run again? That combines how likely the part is really on the shelf, how quickly this holder usually replies, the ride over, and fitting time. It also shows the chance of making the deadline, and how much it saves compared with the usual six and a half hour wait.
>
> If certainty matters more than speed, one click reorders the list. Explain shows exactly why an option scores as it does. Two options can be compared side by side. Nothing is hidden: every holder that was skipped is listed with its reason. And if nobody has it, there's a plan B: equivalents, a repair shop, or a safe way to keep running.

---

## Scene 5: Pinging the best holders (2:00–2:10)

**WHO / WHY:** The maintenance head acts.

**DO:**
1. **First, in Window B:** under "You are answering as", pick the **#1 holder** from your dry run, and go back to `/holder` (the inbox).
2. **Then in Window A:** click **Ping best 3 holders**.

**POINT AT:** the **Outreach** panel showing *Wave 1* with three holders marked *Sent*.

**SAY:**
> One tap pings the three best holders at the same time. If nobody confirms quickly, the next wave goes out automatically.

---

## Scene 6: The holder answers from a phone (2:10–2:35)

**WHO / WHY:** The person at the other end: a stores in-charge or a dealer's counter. They are busy, so answering has to take seconds.

**DO (Window B, phone view):**
1. The ping card appears within a second. Let it sit for a beat.
2. Type `YES 1 180` in **Or reply in one line**, and point at *Reads as YES quantity 1 at Rs 180*.
3. Open **Message preview** for a second.
4. Clear the text and tap **Have it** (or tap **Send**).
5. Cut to **Window A**: the **CONFIRMED** box appears.

**POINT AT:** in Window B, *how much the factory has lost so far* on the ping card. In Window A, the CONFIRMED box: holder, price, *Reserved until …*.

**SAY:**
> On the other side, the holder sees the request on their phone: which part, for whom, how far away, and what the breakdown is costing. They answer with one tap, or a short text like "yes one one-eighty", which PartPing reads for them. The factory sees the yes instantly, and the part is held for them for two hours.

> Keep the gap between scenes 5 and 6 under about 30 seconds. The simulation answers for every holder without a live window, so if you wait, another holder may say yes first. Setting the clock to **1x** just before pinging gives you more time.

---

## Scene 7: Getting the part to the gate (2:35–3:05)

**WHO / WHY:** The maintenance head arranges pickup and watches it come in.

**DO (Window A):**
1. In the confirmed box, click **Own runner (bike)**. The track page opens.
2. Point at the map: the route and the yellow marker, *At the gate 13:xx*, *spare before the deadline*.
3. Click **Fast-forward to arrival**.
4. In **Gate check**, type the 4-digit code shown after "Pilot demo", then click **Check code**.

**POINT AT:** the **Delivery** timeline steps filling in: confirmed, at the holder, handed over, at your gate.

**SAY:**
> They choose how the part travels: their own runner on a bike, the holder delivering, or a local tempo. Each option shows its time and cost. The part is tracked all the way to the gate. Let's skip ahead to arrival. At the gate, a four-digit handover code proves it's the right part from the right holder.

---

## Scene 8: The line runs again (3:05–3:25)

**WHO / WHY:** The pay-off for the maintenance head, and for whoever signs the cheques.

**DO (Window A):**
1. Click **Line is running again**.
2. The meter stops and turns from red to ink. Scroll to the summary box.

**POINT AT:** *Downtime*, *Time saved* (yellow), *Loss avoided*, then **What the network learned**.

**SAY:**
> The bearing goes in, the line runs, and the meter stops. Compared with the usual wait in Hingna, that's hours and tens of thousands of rupees saved, for a part that cost a hundred and eighty. And the network learns from every outcome. This holder answered fast and really had the part, so their scores go up, and they'll rank higher next time.

---

## Scene 9: The owner's view: impact and growth (3:25–3:50)

**WHO / WHY:** A factory owner, or the team running the network, looking at the whole picture.

**DO (Window A):**
1. Top bar: switch role to **Network desk**, then open **Insights**.
2. Point at the stats row (*Filled*, *Median to confirm*, *Loss avoided*) and the **Where the network is thin** table.
3. Open **Grow** and slowly hover along the curve, from the left to the yellow dot.

**SAY:**
> For the owner, Insights shows the impact: how many breakdowns were covered, how fast a yes comes back, how much downtime was avoided, and where the network is still thin. And this is why it gets better with every member. With one factory, a request is filled within four hours about a quarter of the time. With five anchor factories it's about two thirds. With seventy holders, it's almost every time. Every shop that joins shortens the next breakdown for everyone.

---

## Scene 10: Close (3:50–4:00)

**DO:** Go back to the track page summary, or to `/request`, with the footer visible.

**SAY:**
> PartPing: find the missing part nearby, fast, and get the line running again. This pilot runs on an illustrative network; the businesses and stock are simulated.

---

## Optional extra scenes (if you have time, or for a longer cut)

- **When nobody says yes (30 s):**
  - Report a second breakdown, then ping.
  - In Window B, pick a wave-1 holder and tap **Don't have it**. Do this for each wave-1 holder (or wait for the timeout).
  - The Outreach panel shows **Wave 2** going out on its own.
  - Say: *"If the first holders say no or don't answer, the next wave goes out automatically. Nobody has to chase anyone on the phone."*
- **The holder keeps their shelf honest (15 s):** in Window B's inbox, the **Your shelf** panel → **Still here** on a doubtful line, or **I counted the shelf today**. Say: *"Confirming stock takes one tap, and it keeps the holder near the top of the list."*
- **How it works (20 s):** open `/how-it-works` and press **Run with my last request**. Each layer lights up with what it really produced for this breakdown. Good for a technical audience or judges.

## A 60-second cut

Scenes 3 → 4 (only the tag and one reorder) → 5 → 6 → 7 (skip the gate) → 8. Then say the closing line over the summary.

## If something goes wrong while recording

- **No ping in Window B:** the holder you picked is not in wave 1. Pick the **#1** holder from the requester's page.
- **Someone else confirmed first:** the simulation answered. Reset and re-record from scene 3, tapping faster or setting the clock to 1x.
- **"Server not reachable" banner:** the server is not running, or on the deployed site `VITE_API_BASE` or `CORS_ORIGIN` is wrong (see `docs/DEPLOY.md`).
- To start any take again from a clean state: `npm run reset`, restart the server, and refresh both windows.
