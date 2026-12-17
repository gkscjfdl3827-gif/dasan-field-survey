part of 'main.dart';

String preferredAddress(List rows) {
  for (final kind in ['road', 'parcel']) {
    for (final r in rows) {
      if (r['type'] == kind && (r['text'] ?? '').toString().trim().isNotEmpty) {
        return r['text'].toString().trim();
      }
    }
  }
  return '';
}

Future<String> lookupAddress(FacilitySite site) async {
  final client = HttpClient()..connectionTimeout = const Duration(seconds: 4);
  try {
    final url = Uri.https('api.vworld.kr', '/req/address', {
      'service': 'address',
      'request': 'getAddress',
      'version': '2.0',
      'key': const String.fromEnvironment('VWORLD_KEY'),
      'point': '${site.lng},${site.lat}',
      'type': 'BOTH',
      'crs': 'EPSG:4326',
      'format': 'json',
    });
    final response = await (await client.getUrl(
      url,
    )).close().timeout(const Duration(seconds: 5));
    final body = jsonDecode(
      await utf8.decoder
          .bind(response)
          .join()
          .timeout(const Duration(seconds: 3)),
    );
    return preferredAddress(body['response']['result'] ?? []);
  } catch (_) {
    return '';
  } finally {
    client.close(force: true);
  }
}

Future<(String, String)?> facilityDetails(
  BuildContext context,
  int seq,
  String address,
) async {
  String name = '', value = address;
  return showDialog<(String, String)>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text('R-$seq 정온시설 등록'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              autofocus: true,
              maxLength: 65,
              decoration: const InputDecoration(labelText: '시설명 · 특이사항'),
              onChanged: (v) => name = v.trim(),
            ),
            TextFormField(
              initialValue: address,
              onChanged: (v) => value = v.trim(),
              maxLines: 2,
              decoration: InputDecoration(
                labelText: '주소',
                helperText: address.isEmpty
                    ? '주소 미확인 · 직접 입력 가능'
                    : '선택 위치 기준 · 수정 가능',
              ),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(ctx),
          child: const Text('취소'),
        ),
        FilledButton(
          onPressed: () {
            if (name.isNotEmpty) Navigator.pop(ctx, (name, value));
          },
          child: const Text('등록'),
        ),
      ],
    ),
  );
}
