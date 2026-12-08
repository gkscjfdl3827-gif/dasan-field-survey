import 'dart:io';
import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:archive/archive.dart';
import 'package:xml/xml.dart';
import 'package:field_survey/field_report.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'PDF and HWPX include selected quarter, original time, imported provenance, photos and missing-data labels',
    () async {
      final bytes = await File(
        '../tests/fixtures/test-photo.jpg',
      ).readAsBytes();
      final items = [
        ReportPhoto({
          'point': {'name': 'A-1', 'address': '가상시 예시구 예제로11길 7'},
          'captured_at': '2024-08-15T04:24:56Z',
          'source': 'import',
          'time_source': 'exif',
          'latitude': null,
          'longitude': null,
        }, bytes),
        ReportPhoto({
          'point': {'name': 'A-2', 'address': '주소 미상'},
          'captured_at': null,
          'source': 'import',
          'time_source': 'unknown',
        }, bytes),
      ];
      final pdf = await createFieldPdf('테스트 사업', 2026, 3, items);
      expect(ascii.decode(pdf.take(4).toList()), '%PDF');
      final hwpx = await createFieldHwpx('테스트 사업', 2026, 3, items),
          zip = ZipDecoder().decodeBytes(hwpx);
      expect(zip.files.first.name, 'mimetype');
      expect(zip.files.first.compression, CompressionType.none);
      final section = utf8.decode(
        zip.findFile('Contents/section0.xml')!.content,
      );
      expect(section, contains('2026년 3분기'));
      expect(section, contains('2024-08-15 13:24:56'));
      expect(section, contains('촬영일시 정보 없음'));
      expect(section, contains('과거 사진 업로드'));
      expect(section, contains('정보 없음'));
      final xml = XmlDocument.parse(section);
      final ids = xml.descendants
          .whereType<XmlElement>()
          .where((e) => e.name.local == 'img')
          .map((e) => e.getAttribute('binaryItemIDRef'))
          .toList();
      expect(ids.toSet().length, 2);
      for (final id in ids) {
        expect(zip.findFile('BinData/$id.jpg'), isNotNull);
      }
      XmlDocument.parse(
        utf8.decode(zip.findFile('Contents/content.hpf')!.content),
      );
      if (Platform.environment['SAVE_REPORT_SAMPLES'] == '1') {
        await File('../samples/업데이트_모바일_사진보고서.pdf').writeAsBytes(pdf);
        await File('../samples/업데이트_모바일_사진보고서.hwpx').writeAsBytes(hwpx);
      }
    },
  );
}
