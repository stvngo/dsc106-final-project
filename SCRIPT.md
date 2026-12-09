# Fire After Dark: showcase talk plan

Steven Ngo · Aditya Mittal · Leo Wong · 9 minutes · **no script allowed**

These are cues to rehearse from, not lines to read. Learn the beats and say them in your own words. Bring
nothing to read from.

| Time | Who | Beat |
|---|---|---|
| 0:00–1:15 | Steven | **Pitch** |
| 1:15–3:15 | Aditya | **First-plot walkthrough** |
| 3:15–4:45 | Leo | **Quick tour to the takeaway** |
| 4:45–9:00 | All | **Audience drives, Q&A** (at least 4 minutes) |

**Before the session:** open the live GitHub Pages URL and scroll the whole page once so all the data and
images load. Keep the laptop plugged in, and have a second laptop or a phone with the page open as a backup.

---

### Pitch (Steven): what, why this dataset, why care
- Open with a question to the audience: *"What time of day do you think a wildfire is most dangerous?"* Let them answer.
- The usual answer is afternoon, and that's right: fire follows the sun, and crews plan around it.
- But the Palisades Fire peaked at **11 p.m.**, at **24 GW**. That's 24 nuclear reactors' worth of heat, in the
  middle of the night.
- **Why this dataset:** GOES satellites scan every 5 minutes. That's the only public data with enough time
  resolution to see the daily clock. We already used it in Project 3 for summer fires.
- **Why care:** evacuations and firefighting assume the night gives you a break. Over 16,000 buildings were lost.

### First-plot walkthrough (Aditya): the opening map
Stay at the very top of the page. Say the opening line first, then press **Read the map** (bottom right): the text
fades out and the fire labels and colour key fade in. Point at each part as you name it.
- **What it shows:** the Los Angeles coast from 11 p.m. to midnight on January 7, 2025. Every satellite pixel that
  saw fire, with its average power over that hour.
- **Marks:** squares, one per GOES-18 pixel, drawn at their true ground size of 2.3 × 2.8 km. That's why they look
  blocky. It's exactly what the satellite sees.
- **Channels:**
  - *Position* is location, on a shaded-relief map with freeways for orientation.
  - *Colour and brightness* show fire power per pixel, on a **square-root scale**. Point at the key: dark orange is
    low, pale yellow is about 2 GW in a single pixel.
  - *Labels* give each fire's total for the hour: **Palisades 24 GW, Eaton 9 GW**.
- **Why these choices:** position is the most accurate channel, so it's used for location. Brighter reads as
  hotter without any explanation, which suits a dark night map. Square-root, because a few pixels are much hotter
  than the rest, and a linear scale would make the edges disappear. Drawing pixels at their real size is honest
  about how coarse the data is.
- **Takeaway:** that's 24 nuclear reactors' worth of heat, six hours after sunset. Fire isn't supposed to do that.
- **Tie to the story:** this map is the question. The rest of the page shows the normal rule (fire peaks at 3 p.m.)
  and then how the wind broke it that night.

### Quick tour (Leo)
- Draw your guess: get someone to draw it. The rule is that fire follows the sun, with the peak at **3 p.m.** and
  only about 22% of the power at night.
- Heatmap of all of 2025: the same afternoon band every day of the year, but January 7–8 is bright at night.
- Scatter: wind-driven fires break the rule. They peak at any hour and come out in one burst. Caldor is the
  summer fire that behaves like a wind fire.
- Scroll-driven night: scrolling is the clock. Peak at 11 p.m. 52% of all its energy in the first 24 hours.
- End: **"The night is not a safe assumption."** Then hand the laptop to the audience.

### Audience time: invite them in
- "Press *Draw again* and try a different guess."
- "Hover a fire in the scatter to see its four days."
- "Scroll the night section slowly and watch the colours change at sunset."

### Questions to expect (anyone can take these)
- **Why did the power drop at 5:30 a.m.?** The data can't tell if the fire eased or thick smoke hid it. A second
  satellite (GOES-16) saw the same drop. The two satellites' totals correlate at 0.96.
- **How accurate is fire radiative power?** Within about a factor of two for energy totals. It's only what
  reaches the sensor.
- **Why local solar time on the national charts?** So a 3 p.m. peak means the same thing in Florida and in California.
- **Why is the guess chart summer 2026 when the LA fires were in 2025?** It's the "typical day" baseline from
  our Project 3 data. The 2025 heatmap right after it shows the same afternoon peak across the whole country.
- **What counts as "night"?** The sun's position at the fire itself, not the clock.
- **Where do the building counts come from?** CAL FIRE incident pages. The satellite can't see buildings.
- **Hardest part?** Processing about 27,000 GOES files from AWS, and keeping the map, the power chart and the page
  colours in sync with one scroll position.

---

### Rubric check
| Rubric line | How the plan covers it |
|---|---|
| Pitch (excellent) | what it's about, why this dataset (5-minute scans), why care (nights, 16,000 buildings) |
| First-plot walkthrough (excellent) | opening map: what it shows, marks and channels (pointing at the key and labels), 24 GW at 11 p.m. as the question the page answers |
| Delivery | cues only, all three speak |
| Time management | talk ends by 4:45, leaving more than 4 minutes for the audience |
| Audience interaction | page preloaded with a backup device, answers to likely questions |
