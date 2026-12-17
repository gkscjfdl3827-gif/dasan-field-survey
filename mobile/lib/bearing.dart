part of 'main.dart';

String bearingText(int? b) => b == null
    ? '방향 미확인'
    : '${['북', '북동', '동', '남동', '남', '남서', '서', '북서'][((b + 22.5) / 45).floor() % 8]} $b°';
int turn(int target, int now) => (target - now + 540) % 360 - 180;
bool prior(Map p, String id, int y, int q) =>
    p['point_id'] == id &&
    p['year'] == (q == 1 ? y - 1 : y) &&
    p['quarter'] == (q == 1 ? 4 : q - 1);

extension _CameraGuide on _CaptureScreenState {
  Future<int?> sample(Position p) async {
    if (controller?.description.lensDirection != CameraLensDirection.back) {
      return null;
    }
    try {
      return await native.invokeMethod<int>('bearing', [
        p.latitude,
        p.longitude,
      ]);
    } catch (_) {
      return null;
    }
  }

  String guide() {
    final prev = widget.previous;
    final b = prev?['bearing_deg'];
    final d = b == null || bearing == null ? null : turn(b, bearing!);
    final dist =
        fix == null || prev?['latitude'] == null || prev?['longitude'] == null
        ? ''
        : ' · 전 위치 ${Geolocator.distanceBetween(fix!.latitude, fix!.longitude, prev!['latitude'], prev['longitude']).toStringAsFixed(1)}m';
    return '${bearingText(bearing)}$dist${d == null
        ? ''
        : d.abs() < 4
        ? ' · 방향 일치'
        : ' · ${d > 0 ? '우' : '좌'} ${d.abs()}°'}';
  }
}
