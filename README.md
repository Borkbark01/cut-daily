# Cut / Daily · Combined preview

Start a local server with `python3 -m http.server 8000` from this directory and open <http://localhost:8000/>. Run model tests with `node --test`. No build step or package installation is required.

Open **Profile** to edit every goal. **Import personal settings** accepts a separate JSON profile and keeps existing logs. On the Today and Nutrition tabs, log meals with their known nutrition values. Use Training to enter step totals and sleep, and Progress for weigh-ins and recent history.

The app stores data in the current browser and origin. Moving from a local server to GitHub Pages, switching devices or browsers, or adopting a different URL requires a backup transfer. Export in Profile and keep the JSON in a private location. Restoring a validated backup replaces current records after confirmation. Clearing browser data or losing the device may erase local entries.

The consistency calendar uses current profile targets for historical entries. Planned rest completes the daily training habit and leaves the weekly workout count unchanged. The calorie habit uses a band of ±5% around the target. The app runs as a static site. On HTTPS or localhost, the service worker prepares offline tracking after the first visit.

## Meal prep

In **Nutrition → Meal prep**, enter ingredients in grams with nutrition per 100 g, then enter the final cooked weight and container count. You can preview a custom weight, save the recipe with its first batch, and log a container or custom portion on the selected date. Logging deducts from the oldest batch with sufficient weight. Deleting that diary entry returns its weight to that batch. Prepare another batch from the saved recipe to add more inventory. Existing Phase 1 data and backups migrate when opened.

## Combined preview

- **Nutrition:** Start with **Log a food** and the diary. Open a section below the diary when you want more tools. Save a food or whole meal, reuse recent foods, copy a previous meal, or plan meals by date. A barcode can be stored manually or scanned from a photo when the browser supports barcode detection. Tap **Look up barcode** to open the product on Open Food Facts and check its nutrition. Open **Advanced: food database search** to search USDA FoodData Central with a personal API key from its API guide. A selected result fills 100 g values for review. Open Food Facts opens in a separate tab.
- **Today:** Log food or water from the top of the screen. Open **Daily goals**, **Calendar**, or **Weekly check-in** as needed. Open the weekly check-in to enter morning weight, four ratings, and optional notes. The report summarizes the seven days before the scheduled check-in date. Targets only change when you edit or import them.
- **Training:** Log sets and cardio, save sets as a reusable template, start a rest timer, and inspect your heaviest sets across dates.
- **Progress:** Tap a point to inspect a logged weight or training result. Weight averages require at least two measurements in a week. Save measurements and up to 12 compressed photos on this device.
- **iPhone:** Once hosted on GitHub Pages, open the app in Safari. Use **Share → Add to Home Screen**, then open it online once so the offline assets can cache. Reopen in airplane mode to verify on your iPhone.
- **Steps:** In Shortcuts, build a shortcut that gets today's cumulative step total and copies it to the clipboard. Use a single source with the correct total and compare it against Health before relying on it, since overlapping sources can count the same steps. Format the output as a number or as `YYYY-MM-DD,steps`. Paste it into **Training → Import step total**. Each import replaces the date's previous total. Background sync requires separate device testing.
- **Check-in reminder:** In Apple Reminders, create a weekly reminder for the day and time you want. Change the in-app check-in day in Profile to match.

## Private partner comparison

Partner sync needs a Supabase project and two provisioned accounts. It is optional and separate from the local app:

1. Create the two users under the project's Authentication settings. Use each person's own email and password and keep signups closed for a private installation.
2. Run [partner.sql](supabase/partner.sql) in the SQL editor. Then run [invitations.sql](supabase/invitations.sql). Use two verified accounts. Under Profile, one person generates a code for the other person’s email. The recipient enters the sender’s email and code within ten minutes. Each account opts into sharing separately. Only weekly summaries are shared.
3. Each person opens **Profile → Partner sync** and enters the project URL, the project's **publishable** key, and their own sign-in. Use a self-owned project. Keep service role keys private.
4. Each person presses **Start sharing**. The current weekly summary refreshes while the app is open, including after reconnecting. Sharing pauses when you sign out or reload and can be re-enabled from Profile. Use **Delete my shared summaries** to remove earlier published totals.

The dashboard publishes numerical goal completion and whether a check-in happened. Raw food, steps, water, weigh-ins, photos, and notes stay local. The project owner can administer the shared data.

The weight panel uses a rough Mifflin–St Jeor resting estimate scaled by assumed activity. See [the original equation](https://pubmed.ncbi.nlm.nih.gov/2305711/) and the [USDA API guide](https://fdc.nal.usda.gov/api-guide/).


## Optional 60-day challenge

Open **Challenge** and choose a start date and two participant names. Each person has separate starting/latest body stats, daily steps, water, fiber, workout/rest status, optional nutrition habits, hobbies, notes, weekly workout progress and a 60-day calendar. The default challenge goals are 10,000 steps daily and five workouts per seven-day challenge week (the final four-day week is prorated). Water and fiber goals are optional and can be configured separately for each participant. Arm/leg fields are interpreted as segment muscle mass in pounds. These are optional readings, not medical assessments.

Challenge data is private, local and included in the normal JSON backup; it is not sent through partner summary sharing. Copy regular log copies the current device's step, water and workout totals into the selected participant's draft, which must be reviewed and saved. It doesn't write back to the regular diary. Delete challenge removes both participants' challenge records and hides the tab, without deleting the regular diary. Add challenge tab under Profile to start another challenge. Export a backup before deletion if you want to retain the old records.
