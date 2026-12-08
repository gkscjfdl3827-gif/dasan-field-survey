import 'dart:math' as math;

bool layerNearSurvey(dynamic layer, List<dynamic> points) {
  final valid = points
      .where((p) => p['latitude'] is num && p['longitude'] is num)
      .toList();
  if (valid.isEmpty) return true;
  final b = [
    double.infinity,
    double.infinity,
    double.negativeInfinity,
    double.negativeInfinity,
  ];
  var count = 0;
  void walk(dynamic c) {
    if (c is! List || c.isEmpty) return;
    if (c.first is List) {
      for (final child in c) {
        walk(child);
      }
      return;
    }
    if (c.length < 2 || c[0] is! num || c[1] is! num) return;
    final x = (c[0] as num).toDouble(), y = (c[1] as num).toDouble();
    if (!x.isFinite || !y.isFinite) return;
    count++;
    b[0] = math.min(b[0], x);
    b[1] = math.min(b[1], y);
    b[2] = math.max(b[2], x);
    b[3] = math.max(b[3], y);
  }

  for (final f in layer['geojson']?['features'] ?? []) {
    walk(f['geometry']?['coordinates']);
  }
  if (count == 0) return false;
  double km(num x1, num y1, num x2, num y2) {
    final dx = (x2 - x1) * 111.32 * math.cos((y1 + y2) * math.pi / 360),
        dy = (y2 - y1) * 111.32;
    return math.sqrt(dx * dx + dy * dy);
  }

  final pb = [
    double.infinity,
    double.infinity,
    double.negativeInfinity,
    double.negativeInfinity,
  ];
  for (final p in valid) {
    final x = (p['longitude'] as num).toDouble(),
        y = (p['latitude'] as num).toDouble();
    pb[0] = math.min(pb[0], x);
    pb[1] = math.min(pb[1], y);
    pb[2] = math.max(pb[2], x);
    pb[3] = math.max(pb[3], y);
  }
  final span = km(pb[0], pb[1], pb[2], pb[3]),
      size = km(b[0], b[1], b[2], b[3]);
  return size <= math.max(100, span * 5) &&
      valid.any(
        (p) =>
            km(
              p['longitude'],
              p['latitude'],
              (p['longitude'] as num).clamp(b[0], b[2]),
              (p['latitude'] as num).clamp(b[1], b[3]),
            ) <=
            25,
      );
}
