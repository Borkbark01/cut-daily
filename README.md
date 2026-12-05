# Cut / Daily · Phase 1

Start a local server with `python3 -m http.server 8000` from this directory and open <http://localhost:8000/>. Run model tests with `node --test`. No build step or package installation is required.

Open **Profile** to edit every goal. **Import personal settings** accepts a separate JSON profile and keeps existing logs. On the Today and Nutrition tabs, log meals with their known nutrition values. Use Training to enter step totals and sleep, and Progress for weigh-ins and recent history.

The app stores data in the current browser and origin. Moving from a local server to GitHub Pages, switching devices or browsers, or adopting a different URL requires a backup transfer. Export in Profile and keep the JSON in a private location. Restoring a validated backup replaces current records after confirmation. Clearing browser data or losing the device may erase local entries.

The consistency calendar uses current profile targets for historical entries. Planned rest completes the daily training habit and leaves the weekly workout count unchanged. The calorie habit uses a band of ±5% around the target. Phase 1 is a static browser app. Offline installation and GitHub Pages hosting are Phase 3 work.
