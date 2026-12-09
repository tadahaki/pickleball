# Pickleball court availability

Choose a date and court to see one-hour slots. Select an available slot to review its court, date, time, and price. Players with a Supabase Auth account can confirm a 10-minute hold. The React app reads schedules and requests holds through Express.

## Connect and run

1. For a new project, run [`supabase/setup.sql`](supabase/setup.sql) in the project's SQL Editor. If your availability page already works, start at step 2.
2. In the same project's SQL Editor, run the full contents of [the slot holds migration](supabase/migrations/20261207000000_court_slot_holds.sql) once. It adds the hold table and updates the availability RPC in a single transaction.
3. If `.env` is missing, use PowerShell to copy the template.

   ```powershell
   Copy-Item .env.example .env
   ```

   Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `.env` using the project's Connect dialog. The server shares the publishable key with the browser for sign-in and verifies the player's access token before requesting a hold. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)

4. With Node.js 22.12 or later, install the dependencies and start Vite and Express.

   ```powershell
   npm ci
   npm run dev
   ```

   Open `http://localhost:5173`. For the built app, run `npm run build` followed by `npm start` and open `http://localhost:3001`.

## Try the sample schedule

The homepage follows the supplied landing-page design, with live availability for the sample date, November 10, 2026, at 10 AM. Its date label identifies the sample date rather than calling it today. Court counts and starting prices come from the availability API. The featured card offers a court session; gear packages are not configured in the booking system.

Select **Courts**, **Book**, **View all slots**, or **Book a court** to open the schedule. **Home** returns to the landing page. **All courts** shows Courts 01–04, and the court filter narrows the schedule to one court. Each court has eight one-hour slots, starting at 8 AM through 3 PM. Slots outside the available times below show as **Booked**.

| Court | Available on Tue, Nov 10, 2026 | Available on Wed, Nov 11, 2026 |
| --- | --- | --- |
| Court 01 | 8 AM, 11 AM, noon, 2 PM, 3 PM | 9 AM, 10 AM, 1 PM, 3 PM |
| Court 02 | 9 AM, 10 AM, 11 AM, 2 PM, 3 PM | 8 AM, 10 AM, noon, 1 PM |
| Court 03 | 8 AM, 10 AM, noon, 1 PM, 3 PM | 9 AM, 11 AM, 2 PM |
| Court 04 | 10 AM, 11 AM, 1 PM, 2 PM | 8 AM, 9 AM, noon, 3 PM |

Select **10 AM** for **Court 02** on November 10 to see the selected slot highlighted and the reservation card below the schedule. The card shows the court, surface, date, one-hour time range, and price. The availability summary counts courts open at 10 AM. Booked and held slots are disabled. November 12 shows the empty schedule state.

Select **Reserve this court** to open checkout. The details and receipt picker are available as a preview. The sample GCash QR has no payment destination, and payment proof submission is disabled. Use **Back** or **Change** to return to the selected slot on the schedule.

To try a hold, use an existing Supabase Auth email/password account. In checkout, select **Place a 10-minute hold**, sign in if prompted, then select **Confirm 10-minute hold**. The confirmation shows the expiry in Philippine time. The schedule refreshes automatically, and the slot becomes available when the hold expires.

## Background image

[`src/assets/pickleball-court.webp`](src/assets/pickleball-court.webp) was generated with the built-in ImageGen tool using this prompt:

> Generate only a photographic background plate for a pickleball court website, with the attached user screenshot as a reference for photo composition only. No interface, text, numbers, overlays, marks, or logos. Landscape about 7:5. Low ground-level outdoor pickleball court photograph at dusk. One realistic matte black carbon-fiber pickleball paddle with a narrow warm grey edge and black wrapped grip leans against the net or dark post, its face centered at x=60%, y=65%, its handle rising diagonally into upper center-right. One deep mustard-yellow perforated pickleball just to the left of the paddle at x=40%, y=80%. A white painted court stripe runs across near the lower fifth. Black pickleball net and top tape recede from high upper right into center-left, against a charcoal green dusk sky. Dim natural cinematic lighting, quiet subtles textures, deep charcoal and forest tones, small hints of warm sunset at far left. Leave negative space, especially top-left quadrant, and make it read clearly underneath an additional dark web overlay. Crop with the paddle and ball fully in the central lower half. Photorealistic sports editorial photography.
