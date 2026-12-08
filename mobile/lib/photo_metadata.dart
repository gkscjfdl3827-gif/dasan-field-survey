import 'dart:typed_data';
import 'package:exif/exif.dart';

String photoTime(Map<String, dynamic> p) {
  final value = p['captured_at'];
  if (value == null) return '촬영일시 정보 없음';
  final d = DateTime.tryParse(value.toString());
  if (d == null) return '촬영일시 정보 없음';
  final k = d.toUtc().add(const Duration(hours: 9));
  String n(int v) => v.toString().padLeft(2, '0');
  return '${k.year}-${n(k.month)}-${n(k.day)} ${n(k.hour)}:${n(k.minute)}:${n(k.second)}${p['timezone_assumed'] == true ? ' (EXIF·한국시간 가정)' : ' (KST)'}';
}

String photoSource(Map<String, dynamic> p) =>
    p['source'] == 'import' ? '과거 사진 업로드' : '앱 카메라 촬영';
String meters(dynamic value) =>
    value is num ? '${value.toStringAsFixed(1)}m' : '정보 없음';
Map<String, dynamic> parsePhotoTags(Map<String, IfdTag> tags) {
  String? text(String k) => tags[k]?.printable.trim();
  String? captured;
  bool assumed = false;
  final raw = text('EXIF DateTimeOriginal');
  if (raw != null) {
    final m = RegExp(
      r'^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)',
    ).firstMatch(raw);
    if (m != null) {
      final y = int.parse(m[1]!),
          month = int.parse(m[2]!),
          day = int.parse(m[3]!),
          hour = int.parse(m[4]!),
          minute = int.parse(m[5]!),
          second = int.parse(m[6]!);
      final calendar = DateTime.utc(y, month, day);
      if (calendar.year != y ||
          calendar.month != month ||
          calendar.day != day ||
          hour > 23 ||
          minute > 59 ||
          second > 59) {
        return {...parsePhotoTags({}), 'latitude': null, 'longitude': null};
      }
      final offset = text('EXIF OffsetTimeOriginal');
      final zone = offset != null && RegExp(r'^[+-]\d\d:\d\d$').hasMatch(offset)
          ? offset
          : '+09:00';
      assumed = offset == null || !RegExp(r'^[+-]\d\d:\d\d$').hasMatch(offset);
      final iso = '${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}$zone';
      captured = DateTime.tryParse(iso)?.toUtc().toIso8601String();
    }
  }
  double? coord(String k, String ref) {
    final a = tags[k]?.values.toList();
    if (a == null || a.length < 3) return null;
    double numValue(dynamic v) =>
        v is Ratio ? v.toDouble() : (v as num).toDouble();
    try {
      var value = numValue(a[0]) + numValue(a[1]) / 60 + numValue(a[2]) / 3600;
      if (['S', 'W'].contains(text(ref))) value = -value;
      return value.isFinite ? value : null;
    } catch (_) {
      return null;
    }
  }

  var lat = coord('GPS GPSLatitude', 'GPS GPSLatitudeRef'),
      lon = coord('GPS GPSLongitude', 'GPS GPSLongitudeRef');
  if (lat == null || lon == null || lat.abs() > 90 || lon.abs() > 180) {
    lat = null;
    lon = null;
  }
  return {
    'captured_at': captured,
    'time_source': captured == null ? 'unknown' : 'exif',
    'timezone_assumed': captured != null && assumed,
    'latitude': lat,
    'longitude': lon,
    'accuracy_m': null,
    'distance_m': null,
    'gps_at': null,
    'is_mocked': null,
  };
}

Future<Map<String, dynamic>> readPhotoMetadata(Uint8List bytes) async {
  try {
    return parsePhotoTags(await readExifFromBytes(bytes));
  } catch (_) {
    return parsePhotoTags({});
  }
}

String photoMime(Uint8List bytes) {
  if (bytes.length > 3 && bytes[0] == 255 && bytes[1] == 216) {
    return 'image/jpeg';
  }
  if (bytes.length > 8 &&
      bytes[0] == 137 &&
      bytes[1] == 80 &&
      bytes[2] == 78 &&
      bytes[3] == 71) {
    return 'image/png';
  }
  throw Exception('원본 JPEG·PNG만 지원합니다. HEIC 등은 JPEG로 내보낸 파일을 선택하세요.');
}
