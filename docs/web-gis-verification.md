# Web GIS verification — 2026-12-14

The local Supabase-connected administrator web was inspected in a logged-in browser. No real business records were created, deleted, or changed during this review.

| Feature | Evidence |
| --- | --- |
| VWorld Base / Satellite | Both displayed in the live browser |
| Small numbered category markers and legend | Live map verified |
| Point selection / map focus | Live browser verified |
| DXF/KML overlays and visibility | Existing DXF overlays toggled off/on in live browser; KML parsing covered by tests |
| Address Excel preview and registration | Existing workflow retained; address parsing, suffix retry and registration validation covered by tests |
| CRS detection / conversion | 23 definitions; ambiguous candidates require confirmation; automated tests |
| Ecology capture locations | Existing locations visible; survey extent and all-location extent verified |
| Recoverable deletion / report exclusion | Controls observed; synthetic API and PostgreSQL RLS tests cover deletion and isolation; no real records deleted for testing |
| Report location map | Live PDF download generated with 3508×2480 map, north arrow and metric scale; rendered and inspected |

Corrections from this review:

- Default web extent uses survey points and selected boundaries; remote ecology evidence remains available through the all-locations view.
- Report preview explicitly offers inclusion/exclusion of remote ecology locations (25 km from every survey point); originals remain unchanged. Inclusion is the default.
- Reversible multipart filename encoding errors are repaired for display and new uploads.
- Report title, period and note use an HTML form instead of unsupported native prompts.
- Obsolete asynchronous project loads cannot overwrite a newer selection.
- PDF location-map source text stays on the landscape map page.
- Hidden sections now remain hidden even when general form styles specify display.

This review does not certify native Hancom HWPX pagination or Android device behavior. No APK was rebuilt in this web review. The web remains a local service; this is not an Internet deployment.
