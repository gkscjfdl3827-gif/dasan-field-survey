# Linked roadview

The administrator web supports:

- A roadview button for each registered point.
- Selecting a position directly on the VWorld map after pressing `로드뷰 위치 선택`.
- An embedded Kakao Roadview panel, updated when another position is selected.
- An official Kakao Maps roadview link opening in a new tab.
- A clear no-imagery message when no panorama exists within 100 m. An old panorama is hidden in that case.

Set `KAKAO_JAVASCRIPT_KEY` in the local server environment, or retain an existing local `data/map-settings.json` containing `javascriptKey`. Use a Kakao JavaScript key with the web origin registered and Kakao Maps enabled. Do not use the REST API key for the JavaScript SDK. Actual keys and local settings are excluded from the public repository.

API references:

- https://apis.map.kakao.com/web/sample/basicRoadview/
- https://apis.map.kakao.com/web/guide/#roadviewurl

Verified on 2026-12-14: live imagery, switching between registered points, a clicked map position, and the no-imagery case. The existing local key worked; no account settings were changed.

## Remaining original GIS scope

This roadview implementation does not complete the previously requested quiet-facility analysis. Boundary buffers, building-use-based candidate extraction, boundary-to-building distance calculations, facility review/registration and analysis exports remain outstanding. The available VWorld WFS layer catalogue and building schema were checked: the road-address building layer is available, but its building classification code must not be presented as a verified building-use classification. The integrated building/use dataset still needs to be connected and verified. Water-network analysis also remains outstanding.
