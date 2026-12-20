# PartPing demo video script (about 3 minutes)

Two parts: the setup to do before you press record, then the script scene by scene.

- **SCREEN** is what to do on screen.
- **SAY** is the narration. Read it at a calm pace; each scene's timing assumes about 150 words a minute.

---

## Before you record (10 minutes)

1. **Start from a fresh network**, so the lists are clean and the demo time is Monday 10:35:
   - Locally: stop the server, run `npm run reset`, then `npm run dev` (or `npm run build` then `npm start`).
   - On Railway: delete `/data/partping.db` and restart the service.
2. **Two browser windows side by side**, each about 1280 px wide:
   - **Window A (requester):** normal window, at `/request`.
   - **Window B (holder):** a private/incognito window, so it has its own settings. Open `/holder` there.
3. **Clock at 10x** (top bar). That is the default after a reset.
4. **Map:** if the map shows in 2D on your machine and you want the 3D look, press the **3D** button on the map once; it remembers.
5. **Opening sequence:** it plays once per browser session. To capture it, open a **new** window just before recording. To skip it, press Esc.
6. Hide bookmarks, set browser zoom to 100%, turn off notifications, and record at 1080p.
7. **Do one dry run, then reset again.** In the dry run, note which holder comes out on top for `6205 2rs`; you will pick it in Window B. In our runs it was **Dhruv Press Tools**.

---

## Scene 1: The problem (0:00–0:20)

**SCREEN:** The opening sequence plays: the camera falls to a conveyor, it stops under hazard stripes, a bearing glows, a ring spreads, three holders light up. Let it run (about 7 s). If you are not using it, show `/request`.

**SAY:**
> A factory line in MIDC Hingna stops at ten past eight. The cause is one small bearing: a 6205, worth about 160 rupees. Every hour the line waits costs eighteen thousand. Usually the part is somewhere nearby, in another factory's store, a dealer's counter or a repair shop, but nobody knows where. PartPing finds it.

## Scene 2: Report the line down (0:20–0:40)

**SCREEN:** On `/request`, keep the factory as *Vainganga Fab Works, Hingna*. Type `6205 2rs` slowly so the autocomplete shows the match. Set "Line stopped at" to `08:10`. Point at the red "lost so far" line. Click **Find the part**.

**SAY:**
> Maintenance types the part the way it's written on the old bearing. PartPing recognises it, along with the exact equivalents from other brands and the ones that fit with a caveat. The downtime meter is already counting.

## Scene 3: Ranked options and the map (0:40–1:20)

**SCREEN:**
1. The search page opens: hazard band, the red meter, the map with travel-time rings spreading along roads and holders lighting up.
2. Scroll slightly to the first manila tag. Point at "expected to restart", "P(in time)" and the EXACT stamp.
3. Click **Most certain**, then back to **Fastest restart**, to show the reorder.
4. Click **Explain** on the top tag; show the factors for two seconds, then close it.
5. Expand **Filtered out** briefly.

**SAY:**
> PartPing searches outward ring by ring in travel time, not distance, so the rings follow the roads at this hour. Every option is ranked by when the line will actually run again. That combines how likely the part is really on the shelf, how fast this holder usually replies, travel time and fitting time. Each tag shows the chance of restarting before the shift ends, and how much money it saves compared with the usual six and a half hour wait. Change the priority and the order changes. Explain shows exactly why. Nothing is hidden: every holder that was skipped is listed with its reason.

## Scene 4: Ping, and the holder answers (1:20–1:55)

**SCREEN:**
1. In **Window B**, under "You are answering as", pick the top holder from your dry run.
2. In **Window A**, click **Ping best 3 holders**. The ping appears in Window B within a second; point at it.
3. In Window B, type `YES 1 180` in the one-line box and show the "Reads as YES quantity 1 at Rs 180" preview. Then clear it and tap **Have it** (or press Send).
4. Window A shows **CONFIRMED**.

**SAY:**
> One tap pings the best three holders at once. If nobody confirms in time, the next wave goes out on its own. On the other side, the dealer gets the request on their phone. They answer with one tap, or a short text like "yes one one-eighty", which PartPing reads for them. The requester sees the confirmation instantly, and the stock is held for two hours.

## Scene 5: To the gate, and the meter stops (1:55–2:30)

**SCREEN:**
1. In Window A, choose **Own runner (bike)**. The track page opens with the route and the moving marker.
2. Click **Fast-forward to arrival**.
3. Type the handover code shown under "Pilot demo" and click **Check code**.
4. Click **Line is running again**. Scroll to the summary: downtime, time saved, loss avoided, "What the network learned".

**SAY:**
> A runner goes out, and the part is tracked to the factory gate. Let's skip ahead to arrival. A four-digit handover code confirms it's the right part from the right holder. The line runs again, and the meter stops. Compared with the usual wait, that's hours and tens of thousands of rupees saved. Every outcome teaches the network: this holder's reply speed, reliability and stock accuracy are updated for the next request.

## Scene 6: Messy stock lists (2:30–2:45)

**SCREEN:** Go to `/stock`. Click **Load the sample messy list (40 rows)**. Point at the four counts (clean, fixed automatically, needs a look, rejected) and one fixed row, such as "approx 12" read as about 12. Click **Import**.

**SAY:**
> Small shops keep stock in paper registers and rough spreadsheets. PartPing takes the list as it is, cleans it, shows every change it made, and asks only about the rows it can't be sure of. Imported parts are searchable straight away.

## Scene 7: The network grows (2:45–3:05)

**SCREEN:** Go to `/grow` and hover along the curve. Then briefly show `/insights`, or end on `/how-it-works` and press **Run with my last request**.

**SAY:**
> This is why it works as a network. With one factory, a request is filled within four hours about a quarter of the time. With the five anchor factories it's about two thirds. With seventy holders, it's almost every time. Every shop that joins makes the next breakdown shorter for everyone.

## Closing (3:05–3:15)

**SCREEN:** Back on the search or track page, with the footer visible.

**SAY:**
> PartPing: find the missing part nearby, fast, and get the line running again. This pilot uses an illustrative network; the businesses and stock are simulated.

---

## Tips

- If a holder in Window B gets no ping, you picked a holder that was not in the first wave. Pick the holder shown as **#1** on the requester's page.
- The simulation answers for every holder without a live window. If you wait too long before tapping, a simulated holder may confirm first. Tap within about 30 seconds of pinging, or set the clock to **1x** just before pinging.
- Keep the mouse still while you narrate. Move it only to point at what the narration names.
- If a scene goes wrong, run `npm run reset` and re-record that scene. The demo always starts again at Monday 10:35.
- To make a shorter, 60-second cut, keep scenes 2, 3, 4 and 5, and say the closing line over the track summary.
