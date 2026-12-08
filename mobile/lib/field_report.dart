import 'dart:convert';
import 'package:flutter/services.dart';
import 'package:archive/archive.dart';
import 'package:xml/xml.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:image/image.dart' as im;
import 'photo_metadata.dart';

class ReportPhoto {
  ReportPhoto(this.metadata, this.bytes);
  final Map<String, dynamic> metadata;
  final Uint8List bytes;
}

List<String> reportLines(Map<String, dynamic> p) => [
  '촬영일시: ${photoTime(p)}',
  '구분: ${photoSource(p)}${p['time_source'] == 'manual' ? ' · 촬영일시 직접 입력' : ''}${p['pending'] == true ? ' · 업로드 대기' : ''}',
  '주소: ${p['point']?['address'] ?? ''}',
  '촬영 GPS: ${p['latitude'] ?? '정보 없음'}, ${p['longitude'] ?? '정보 없음'} / 정확도: ${meters(p['accuracy_m'])}',
  '측정지점 이격거리: ${meters(p['distance_m'])}',
  '특이사항: ${p['note'] ?? ''}',
];
Uint8List reportImage(Uint8List bytes) {
  final decoded = im.decodeImage(bytes);
  if (decoded == null) throw Exception('보고서에 넣을 수 없는 사진입니다.');
  final image = im.bakeOrientation(decoded);
  const w = 1200, h = 788;
  final scale = (w / image.width < h / image.height
      ? w / image.width
      : h / image.height);
  final fitted = im.copyResize(
    image,
    width: (image.width * scale).round(),
    height: (image.height * scale).round(),
  );
  final canvas = im.Image(width: w, height: h);
  im.fill(canvas, color: im.ColorRgb8(255, 255, 255));
  im.compositeImage(
    canvas,
    fitted,
    dstX: (w - fitted.width) ~/ 2,
    dstY: (h - fitted.height) ~/ 2,
  );
  return Uint8List.fromList(im.encodeJpg(canvas, quality: 90));
}

Future<Uint8List> createFieldPdf(
  String project,
  int year,
  int quarter,
  List<ReportPhoto> photos,
) async {
  final doc = pw.Document(),
      font = pw.Font.ttf(
        await rootBundle.load('assets/NanumGothic-Regular.ttf'),
      );
  final theme = pw.ThemeData.withFont(base: font, bold: font);
  doc.addPage(
    pw.MultiPage(
      pageFormat: PdfPageFormat.a4,
      theme: theme,
      build: (c) => [
        pw.Text(
          '$year년 $quarter분기 현장조사 결과보고',
          style: pw.TextStyle(fontSize: 20),
        ),
        pw.SizedBox(height: 20),
        pw.Text('사업명: $project'),
        pw.Text('조사 분류: $year년 $quarter분기 / 사진 ${photos.length}장'),
        pw.Text('사진별 실제 촬영일시를 별도로 표시합니다. 정보가 없는 사진은 미확인으로 표시합니다.'),
        pw.SizedBox(height: 20),
        ...photos.map(
          (p) => pw.Text(
            '${p.metadata['point']?['name'] ?? '지점'} · ${photoTime(p.metadata)}',
          ),
        ),
      ],
    ),
  );
  for (final item in photos) {
    final p = item.metadata;
    doc.addPage(
      pw.MultiPage(
        pageFormat: PdfPageFormat.a4,
        theme: theme,
        build: (c) => [
          pw.Text(
            p['point']?['name'] ?? '현장사진',
            style: pw.TextStyle(fontSize: 17),
          ),
          pw.SizedBox(height: 12),
          ...reportLines(p)
              .take(5)
              .map((s) => pw.Text(s, style: const pw.TextStyle(fontSize: 10))),
          pw.SizedBox(height: 15),
          pw.Image(
            pw.MemoryImage(reportImage(item.bytes)),
            height: 300,
            fit: pw.BoxFit.contain,
          ),
          pw.SizedBox(height: 12),
          pw.Text(reportLines(p).last),
          pw.SizedBox(height: 8),
          pw.Text(
            '원본 SHA-256: ${p['sha256'] ?? ''}',
            style: const pw.TextStyle(fontSize: 8),
          ),
        ],
      ),
    );
  }
  return doc.save();
}

Future<Uint8List> createFieldHwpx(
  String project,
  int year,
  int quarter,
  List<ReportPhoto> photos,
) async {
  final template = ZipDecoder().decodeBytes(
    (await rootBundle.load('assets/report-template.hwpx')).buffer.asUint8List(),
  );
  String read(String name) => utf8.decode(template.findFile(name)!.content);
  final section = XmlDocument.parse(read('Contents/section0.xml')),
      manifest = XmlDocument.parse(read('Contents/content.hpf'));
  final paragraphs = section.rootElement.children
      .whereType<XmlElement>()
      .toList();
  final textTemplate = paragraphs.firstWhere(
    (p) => p.descendants.whereType<XmlElement>().any(
      (e) => e.name.local == 't' && e.innerText == 'REPORT_TEXT',
    ),
  );
  final pictureTemplate = paragraphs.firstWhere(
    (p) =>
        p.descendants.whereType<XmlElement>().any((e) => e.name.local == 'pic'),
  );
  section.rootElement.children
    ..clear()
    ..add(paragraphs.first.copy());
  int id = 1000;
  void line(String text, {bool page = false}) {
    final p = textTemplate.copy();
    p.setAttribute('id', '${id++}');
    p.setAttribute('pageBreak', page ? '1' : '0');
    final t = p.descendants.whereType<XmlElement>().firstWhere(
      (e) => e.name.local == 't',
    );
    t.children
      ..clear()
      ..add(XmlText(text));
    section.rootElement.children.add(p);
  }

  line('$year년 $quarter분기 현장조사 결과보고');
  line('사업명: $project');
  line('조사 분류: $year년 $quarter분기 / 사진 ${photos.length}장');
  line('실제 촬영일시는 사진별로 표시합니다.');
  final entries = manifest.descendants.whereType<XmlElement>().firstWhere(
    (e) => e.name.local == 'manifest',
  );
  entries.children.removeWhere(
    (e) =>
        e is XmlElement &&
        e.getAttribute('href')?.startsWith('BinData/') == true,
  );
  final images = <String, Uint8List>{};
  int n = 0;
  for (final item in photos) {
    n++;
    final p = item.metadata;
    line(p['point']?['name'] ?? '현장사진', page: true);
    for (final s in reportLines(p).take(5)) {
      line(s);
    }
    final pic = pictureTemplate.copy();
    pic.setAttribute('id', '${id++}');
    final shape = pic.descendants.whereType<XmlElement>().firstWhere(
      (e) => e.name.local == 'pic',
    );
    shape.setAttribute('id', '${id++}');
    shape.setAttribute('instid', '${id++}');
    shape.setAttribute('zOrder', '$n');
    final imageId = 'PHOTO$n', path = 'BinData/$imageId.jpg';
    pic.descendants
        .whereType<XmlElement>()
        .firstWhere((e) => e.name.local == 'img')
        .setAttribute('binaryItemIDRef', imageId);
    section.rootElement.children.add(pic);
    entries.children.add(
      XmlElement(XmlName('item', 'opf'), [
        XmlAttribute(XmlName('id'), imageId),
        XmlAttribute(XmlName('href'), path),
        XmlAttribute(XmlName('media-type'), 'image/jpeg'),
        XmlAttribute(XmlName('isEmbeded'), '1'),
      ]),
    );
    images[path] = reportImage(item.bytes);
    line(reportLines(p).last);
    line('원본 SHA-256: ${p['sha256'] ?? ''}');
  }
  final zip = Archive();
  zip.addFile(
    ArchiveFile.bytes('mimetype', utf8.encode('application/hwp+zip'))
      ..compression = CompressionType.none,
  );
  for (final f in template.files) {
    if (f.name == 'mimetype' ||
        f.name.startsWith('BinData/') ||
        f.name == 'Contents/section0.xml' ||
        f.name == 'Contents/content.hpf' ||
        f.name == 'Preview/PrvText.txt' ||
        f.name == 'Preview/PrvImage.png') {
      continue;
    }
    zip.addFile(ArchiveFile.bytes(f.name, f.content));
  }
  zip.addFile(
    ArchiveFile.bytes(
      'Contents/section0.xml',
      utf8.encode(section.toXmlString()),
    ),
  );
  zip.addFile(
    ArchiveFile.bytes(
      'Contents/content.hpf',
      utf8.encode(manifest.toXmlString()),
    ),
  );
  zip.addFile(
    ArchiveFile.bytes(
      'Preview/PrvText.txt',
      utf8.encode(
        '$year년 $quarter분기 현장조사 결과보고\n$project\n사진 ${photos.length}장',
      ),
    ),
  );
  for (final e in images.entries) {
    zip.addFile(ArchiveFile.bytes(e.key, e.value));
  }
  return Uint8List.fromList(ZipEncoder().encode(zip));
}
