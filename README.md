# Pickleball court availability

Choose a date and court to see one-hour slots. Selecting an available slot previews the court, date, and start time. The React app reads schedules through Express and the Supabase Data API.

## Connect and run

1. Run [`supabase/setup.sql`](supabase/setup.sql) in the project's SQL Editor. If you ran the one-court setup earlier, run the updated script to add Courts 02–04 and any missing sample slots. The seed keeps existing court and slot records.
2. If `.env` is missing, use PowerShell to copy the template.

   ```powershell
   Copy-Item .env.example .env
   ```

   Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in `.env` using the project's Connect dialog. The server uses the key to call the read-only `pickleball_availability` function. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys)

3. With Node.js 22.12 or later, install the dependencies and start Vite and Express.

   ```powershell
   npm ci
   npm run dev
   ```

   Open `http://localhost:5173`. For the built app, run `npm run build` followed by `npm start` and open `http://localhost:3001`.

## Try the sample schedule

The page opens on November 10, 2026. **All courts** shows Courts 01–04, and the court filter narrows the schedule to one court. Each court has eight one-hour slots, starting at 8 AM through 3 PM. Slots outside the available times below show as **Booked**.

| Court | Available on Tue, Nov 10, 2026 | Available on Wed, Nov 11, 2026 |
| --- | --- | --- |
| Court 01 | 8 AM, 11 AM, noon, 2 PM, 3 PM | 9 AM, 10 AM, 1 PM, 3 PM |
| Court 02 | 9 AM, 10 AM, 11 AM, 2 PM, 3 PM | 8 AM, 10 AM, noon, 1 PM |
| Court 03 | 8 AM, 10 AM, noon, 1 PM, 3 PM | 9 AM, 11 AM, 2 PM |
| Court 04 | 10 AM, 11 AM, 1 PM, 2 PM | 8 AM, 9 AM, noon, 3 PM |

Choose **Court 04** and select **10 AM** on November 10. Switch to November 11 and select **8 AM**. Each selection displays a preview with **Court 04**, the selected date, and the start time. Booked slots are disabled. November 12 shows the empty schedule state.

## Background image

[`src/assets/pickleball-court.webp`](src/assets/pickleball-court.webp) was generated with the built-in ImageGen tool using this prompt:

> Generate only a photographic background plate for a pickleball court website, with the attached user screenshot as a reference for photo composition only. No interface, text, numbers, overlays, marks, or logos. Landscape about 7:5. Low ground-level outdoor pickleball court photograph at dusk. One realistic matte black carbon-fiber pickleball paddle with a narrow warm grey edge and black wrapped grip leans against the net or dark post, its face centered at x=60%, y=65%, its handle rising diagonally into upper center-right. One deep mustard-yellow perforated pickleball just to the left of the paddle at x=40%, y=80%. A white painted court stripe runs across near the lower fifth. Black pickleball net and top tape recede from high upper right into center-left, against a charcoal green dusk sky. Dim natural cinematic lighting, quiet subtles textures, deep charcoal and forest tones, small hints of warm sunset at far left. Leave negative space, especially top-left quadrant, and make it read clearly underneath an additional dark web overlay. Crop with the paddle and ball fully in the central lower half. Photorealistic sports editorial photography.
