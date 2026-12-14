# Quiet-facility candidate extraction

The administrator web now queries VWorld `LT_C_BLDGINFO` (GIS integrated buildings), using polygon geometry and the `usability` building-use code. The road-address building classification field is not used as a substitute for building use.

## Workflow

1. Select the project and its actual boundary layer.
2. Set the analysis radius (default 500 m, supported 10–2,000 m).
3. Run automatic extraction. All pages are fetched, up to a limit of 20,000 source records. An incomplete result is explicitly marked.
4. Inspect the buffer and colored building footprints. Unknown/non-candidate uses can be included or hidden.
5. Review a candidate on the map and in the linked roadview; confirm or exclude it.
6. Register a reviewed facility as an additional point with a chosen point name and optional address. This uses the existing Supabase points table and existing assignment/RLS rules. The existing mobile app can then use that point.
7. Download the result as an Excel workbook. Unknown and excluded facilities follow the corresponding export options.

## Classification

- Building-use code groups 01/02: residential.
- 06: religious; 09: medical; 10: educational; 11: elderly/child welfare.
- 21: animal/plant-related, requiring further identification. This group is not automatically claimed to be a livestock facility.
- Explicit building-name keywords identify additional possible livestock or aquaculture candidates, with a review-required label.
- Unclassified uses remain available as grey buildings. Candidate status does not establish actual use, receptor sensitivity, or a legal determination.

## Geometry and storage

The buffer is built from the selected boundary, not its center. Closed CAD lines are treated as areas; open alignments remain lines with a warning. Separation uses polygon/line geometry transformed to a Korean metric projection, rather than building centroids. Buildings overlapping or contained in the project area have zero separation. The representative point used for registration/roadview lies on the building feature; it is not a surveyed access point.

Results and review states are stored privately in the local server's `data/facilities-*.json`. Registered points are stored centrally in Supabase. Reanalysis retains review states for matching source feature IDs. Removing or changing the boundary invalidates the stored analysis. Existing business records and photos are not overwritten. Candidate files and real source responses must never be committed.

Analysis is limited to boundary extents under 30 km. Large projects should be split into verified sections. Dataset currency, missing/unregistered buildings, geometry quality and use-code accuracy require field/roadview review.

## Verification

- Live VWorld building geometry/use response and full pagination were verified against an existing project.
- Live browser extraction, buffer display, category legend, candidate selection, roadview, Excel download and registration dialog were checked.
- Automated tests cover classification, geometric distance, overlap, open/closed boundaries, pagination, provider errors, review/exclusion, serialized duplicate registration, Excel export and boundary deletion invalidation.
- No real point was added or deleted during verification; registration mutations were tested with synthetic records.

Set `VWORLD_DOMAIN` when the VWorld key's registered service URL differs from `http://127.0.0.1:8788`. Actual keys remain in local environment/settings files.
