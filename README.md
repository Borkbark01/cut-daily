# Cut / Daily · Phase 2 · Meal prep preview

Start a local server with `python3 -m http.server 8000` from this directory and open <http://localhost:8000/>. Run model tests with `node --test`. No build step or package installation is required.

Open **Profile** to edit every goal. **Import personal settings** accepts a separate JSON profile and keeps existing logs. On the Today and Nutrition tabs, log meals with their known nutrition values. Use Training to enter step totals and sleep, and Progress for weigh-ins and recent history.

The app stores data in the current browser and origin. Moving from a local server to GitHub Pages, switching devices or browsers, or adopting a different URL requires a backup transfer. Export in Profile and keep the JSON in a private location. Restoring a validated backup replaces current records after confirmation. Clearing browser data or losing the device may erase local entries.

The consistency calendar uses current profile targets for historical entries. Planned rest completes the daily training habit and leaves the weekly workout count unchanged. The calorie habit uses a band of ±5% around the target. Phase 1 is a static browser app. Offline installation and GitHub Pages hosting are Phase 3 work.

## Meal prep

In **Nutrition → Meal prep**, enter ingredients in grams with nutrition per 100 g, then enter the final cooked weight and container count. You can preview a custom weight, save the recipe with its first batch, and log a container or custom portion on the selected date. Logging deducts from the oldest batch with sufficient weight. Deleting that diary entry returns its weight to that batch. Prepare another batch from the saved recipe to add more inventory. Existing Phase 1 data and backups migrate when opened.
