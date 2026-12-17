part of 'main.dart';

const native = MethodChannel('field/native');
bool checking = false;
Future<void> upgrade(BuildContext context, {bool manual = false}) async {
  if (checking) return;
  checking = true;
  final bar = ScaffoldMessenger.of(context);
  void status(String s) {
    if (bar.mounted) {
      bar.hideCurrentSnackBar();
      bar.showSnackBar(SnackBar(content: Text(s)));
    }
  }

  try {
    final store = sb.storage.from('survey-updates');
    final code = await native.invokeMethod<int>('version');
    final m = jsonDecode(
      utf8.decode(
        await store
            .download('latest.json')
            .timeout(const Duration(seconds: 15)),
      ),
    );
    if (m['code'] <= code!) {
      if (manual) status('최신 버전입니다.');
      return;
    }
    if (!context.mounted || ModalRoute.of(context)?.isCurrent != true) return;
    final yes = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text('새 버전 ${m['version']}'),
        content: Text('약 ${(m['size'] / 1048576).ceil()} MB · Wi-Fi 권장'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(c),
            child: const Text('나중에'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(c, true),
            child: const Text('업데이트'),
          ),
        ],
      ),
    );
    if (yes != true) return;
    manual = true;
    final dir = await Directory(
      '${(await getTemporaryDirectory()).path}/updates',
    ).create(recursive: true);
    final file = File('${dir.path}/field.apk');
    if (!await file.exists() ||
        (await sha256.bind(file.openRead()).first).toString() != m['hash']) {
      final sink = file.openWrite();
      try {
        for (int i = 0; i < m['parts']; i++) {
          status('업데이트 다운로드 ${i + 1}/${m['parts']}');
          sink.add(await store.download("${m['hash']}/$i.bin"));
          await sink.flush();
        }
      } finally {
        await sink.close();
      }
    }
    if ((await sha256.bind(file.openRead()).first).toString() != m['hash']) {
      throw Exception();
    }
    await native.invokeMethod('install');
  } catch (_) {
    if (manual) status('배포 파일, 연결 또는 설치 권한을 확인하세요.');
  } finally {
    checking = false;
  }
}
