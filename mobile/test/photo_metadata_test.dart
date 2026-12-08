import 'package:flutter_test/flutter_test.dart';
import 'package:exif/exif.dart';
import 'package:field_survey/photo_metadata.dart';

IfdTag text(String value) =>
    IfdTag(tag: 0, tagType: 'ASCII', printable: value, values: IfdNone());
void main() {
  test(
    'Missing EXIF never uses current date or GPS, and file modification is not capture time',
    () {
      final p = parsePhotoTags({'Image DateTime': text('2026:12:07 09:00:00')});
      expect(p['captured_at'], isNull);
      expect(p['latitude'], isNull);
      expect(p['gps_at'], isNull);
      expect(p['time_source'], 'unknown');
      expect(photoTime(p), '촬영일시 정보 없음');
    },
  );
  test(
    'Historical capture time and EXIF timezone are independent from selected survey quarter',
    () {
      final p = parsePhotoTags({
        'EXIF DateTimeOriginal': text('2024:08:15 13:24:56'),
        'EXIF OffsetTimeOriginal': text('+09:00'),
      });
      expect(p['captured_at'], '2024-08-15T04:24:56.000Z');
      expect(p['timezone_assumed'], false);
      expect(photoTime(p), '2024-08-15 13:24:56 (KST)');
      expect(p['time_source'], 'exif');
    },
  );
  test(
    'Unspecified EXIF timezone is explicitly labeled, invalid dates remain unknown',
    () {
      final p = parsePhotoTags({
        'EXIF DateTimeOriginal': text('2024:08:15 13:24:56'),
      });
      expect(p['timezone_assumed'], true);
      expect(photoTime(p), contains('한국시간 가정'));
      expect(
        parsePhotoTags({
          'EXIF DateTimeOriginal': text('2024:02:31 13:24:56'),
        })['captured_at'],
        isNull,
      );
    },
  );
}
