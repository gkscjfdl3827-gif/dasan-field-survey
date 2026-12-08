import 'dart:io';
import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:archive/archive.dart';
import 'package:xml/xml.dart';
import 'package:image/image.dart' as im;
import 'package:field_survey/client_report.dart';
import 'package:field_survey/field_report.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'Client report groups four uploaded photos with empty cells and a final A4 map',
    () async {
      final original = await File(
        '../tests/fixtures/test-photo.jpg',
      ).readAsBytes();
      final items = List.generate(
        5,
        (i) => ReportPhoto({
          'id': '$i',
          'kind': i == 4 ? 'ecology' : 'measurement',
          'point': {'name': 'A-${i + 1}'},
          'uploaded_at': '2026-12-07T01:0$i:00Z',
          'captured_at': '2020-01-01T00:00:00Z',
        }, original),
      );
      final map = im.encodePng(im.Image(width: 1200, height: 849));
      final options = ClientReportOptions(
        title: '테스트 사업 사후환경영향조사',
        specialNote: '금회 A-1 지점 변경',
        period: '2026.12.01~2026.12.07',
        categories: ['대기질'],
        locationMap: map,
      );
      final hwpx = await clientReportHwpx(
            2026,
            4,
            items.reversed.toList(),
            options,
          ),
          zip = ZipDecoder().decodeBytes(hwpx);
      final section = XmlDocument.parse(
        utf8.decode(zip.findFile('Contents/section0.xml')!.content),
      );
      final tables = section.descendants
          .whereType<XmlElement>()
          .where((e) => e.name.local == 'tbl')
          .toList();
      expect(
        tables.length,
        3,
      ); // title + ecology + air; exactly four photo slots per field.
      expect(
        tables
            .skip(1)
            .map(
              (t) => t.descendants
                  .whereType<XmlElement>()
                  .where((e) => e.name.local == 'tc')
                  .length,
            ),
        everyElement(4),
      );
      final text = section.descendants
          .whereType<XmlElement>()
          .where((e) => e.name.local == 't')
          .map((e) => e.innerText)
          .join();
      expect(text, contains('2026.12.01~2026.12.07'));
      expect(text, contains('- 동·식물상'));
      expect(text, contains('- 대기질'));
      expect(text, contains('금회 A-1 지점 변경'));
      for (final unwanted in ['SHA-256', 'GPS', '촬영자', '촬영일시']) {
        expect(text, isNot(contains(unwanted)));
      }
      final location = XmlDocument.parse(
        utf8.decode(zip.findFile('Contents/section1.xml')!.content),
      );
      expect(location.toXmlString(), contains('점검위치도'));
      expect(location.toXmlString(), contains('브이월드'));
      final page = location.descendants.whereType<XmlElement>().firstWhere(
        (e) => e.name.local == 'pagePr',
      );
      expect(
        int.parse(page.getAttribute('width')!),
        greaterThan(int.parse(page.getAttribute('height')!)),
      );
      final pdf = await clientReportPdf(2026, 4, items, options);
      expect(ascii.decode(pdf.take(4).toList()), '%PDF');
      expect(
        uploadOrder(
          items.reversed.toList(),
        ).map((p) => p.metadata['id']).toList(),
        ['0', '1', '2', '3', '4'],
      );
      if (Platform.environment['SAVE_REPORT_SAMPLES'] == '1') {
        await File('../samples/브이월드_고정표_최종검증.hwpx').writeAsBytes(hwpx);
        await File('../samples/브이월드_고정표_최종검증.pdf').writeAsBytes(pdf);
      }
    },
  );
}
