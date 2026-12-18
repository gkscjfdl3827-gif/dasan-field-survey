import 'dart:convert';
import 'package:flutter/services.dart';
import 'package:archive/archive.dart';
import 'package:xml/xml.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'field_report.dart' show ReportPhoto, reportImage;

const categoryOrder = ['동·식물상', '대기질', '지표수질', '지하수질', '소음·진동', '토양', '조망점', '기타'];
String pointCategory(Map<String, dynamic>? point) {
  if (point?['category'] case final String s when s.isNotEmpty) return s;
  final n = (point?['name'] ?? '').toString().toUpperCase();
  if (RegExp(r'^A[-0-9 ]').hasMatch(n)) return '대기질';
  if (RegExp(r'^(GW|G)[-0-9 ]').hasMatch(n)) return '지하수질';
  if (RegExp(r'^(SW|W)[-0-9 ]').hasMatch(n)) return '지표수질';
  if (RegExp(r'^(NV|N|V)[-0-9 ]').hasMatch(n)) return '소음·진동';
  if (RegExp(r'^S[-0-9 ]').hasMatch(n)) return '토양';
  return '기타';
}

String photoCategory(ReportPhoto p) => p.metadata['kind'] == 'ecology'
    ? '동·식물상'
    : p.metadata['category'] ?? pointCategory(p.metadata['point']);
List<ReportPhoto> uploadOrder(List<ReportPhoto> input) =>
    [...input]..sort((a, b) {
      final aa = (a.metadata['uploaded_at'] ?? a.metadata['captured_at'] ?? '')
              .toString(),
          bb = (b.metadata['uploaded_at'] ?? b.metadata['captured_at'] ?? '')
              .toString();
      final c = aa.compareTo(bb);
      return c == 0
          ? (a.metadata['id'] ?? '').toString().compareTo(
              (b.metadata['id'] ?? '').toString(),
            )
          : c;
    });

class ClientReportOptions {
  const ClientReportOptions({
    required this.title,
    required this.period,
    required this.categories,
    this.locationMap,
    this.specialNote = '',
  });
  final String title, period;
  final String specialNote;
  final List<String> categories;
  final Uint8List? locationMap;
}

List<String> reportCategories(ClientReportOptions o, List<ReportPhoto> photos) {
  final set = {...o.categories, ...photos.map(photoCategory)};
  return [
    ...categoryOrder.where(set.contains),
    ...set.where((s) => !categoryOrder.contains(s)),
  ];
}

Future<Uint8List> clientReportPdf(
  int year,
  int quarter,
  List<ReportPhoto> input,
  ClientReportOptions options,
) async {
  final doc = pw.Document(),
      font = pw.Font.ttf(
        await rootBundle.load('assets/NanumGothic-Regular.ttf'),
      );
  final theme = pw.ThemeData.withFont(base: font, bold: font),
      photos = uploadOrder(input),
      cats = reportCategories(options, photos);
  doc.addPage(
    pw.MultiPage(
      pageFormat: PdfPageFormat.a4,
      theme: theme,
      margin: const pw.EdgeInsets.all(40),
      build: (_) => [
        pw.Container(
          width: double.infinity,
          padding: const pw.EdgeInsets.all(12),
          decoration: const pw.BoxDecoration(
            color: PdfColors.blue50,
            border: pw.Border(
              top: pw.BorderSide(width: 3),
              bottom: pw.BorderSide(width: 3),
            ),
          ),
          child: pw.Text(
            options.title,
            textAlign: pw.TextAlign.center,
            style: pw.TextStyle(fontSize: 18, fontWeight: pw.FontWeight.bold),
          ),
        ),
        pw.Padding(
          padding: const pw.EdgeInsets.all(12),
          child: pw.Center(
            child: pw.Text(
              '($year년 $quarter분기)',
              style: const pw.TextStyle(fontSize: 13),
            ),
          ),
        ),
        pw.Text('▶ 점검항목 : ${cats.join(', ')}'),
        pw.SizedBox(height: 8),
        pw.Text('▶ 점검일시 : ${options.period}'),
        pw.SizedBox(height: 8),
        pw.Text('▶ 점검결과 : ${options.specialNote}'),
        for (final category in cats) ...[
          pw.SizedBox(height: 12),
          pw.Text('- $category'),
          pw.SizedBox(height: 6),
          ..._pdfGrids(
            photos.where((p) => photoCategory(p) == category).toList(),
          ),
        ],
      ],
    ),
  );
  if (options.locationMap != null) {
    doc.addPage(
      pw.Page(
        pageFormat: PdfPageFormat.a4.landscape,
        theme: theme,
        margin: const pw.EdgeInsets.all(24),
        build: (_) => pw.Column(
          children: [
            pw.Text(
              '점검위치도',
              style: pw.TextStyle(fontSize: 16, fontWeight: pw.FontWeight.bold),
            ),
            pw.SizedBox(height: 8),
            pw.Expanded(
              child: pw.Image(
                pw.MemoryImage(options.locationMap!),
                fit: pw.BoxFit.contain,
              ),
            ),
            pw.Text(
              '출처 : 브이월드 (https://www.vworld.kr)',
              style: const pw.TextStyle(fontSize: 8),
            ),
          ],
        ),
      ),
    );
  }
  return doc.save();
}

List<pw.Widget> _pdfGrids(List<ReportPhoto> photos) {
  final out = <pw.Widget>[];
  for (
    var page = 0;
    page < (photos.isEmpty ? 1 : (photos.length + 3) ~/ 4);
    page++
  ) {
    out.add(
      pw.Table(
        border: pw.TableBorder.all(width: .5),
        children: List.generate(
          2,
          (r) => pw.TableRow(
            children: List.generate(2, (c) {
              final i = page * 4 + r * 2 + c;
              return pw.Container(
                height: 199.15,
                padding: const pw.EdgeInsets.all(4),
                child: i < photos.length
                    ? pw.Image(
                        pw.MemoryImage(reportImage(photos[i].bytes)),
                        fit: pw.BoxFit.contain,
                      )
                    : pw.SizedBox(),
              );
            }),
          ),
        ),
      ),
    );
  }
  return out;
}

Future<Uint8List> clientReportHwpx(
  int year,
  int quarter,
  List<ReportPhoto> input,
  ClientReportOptions options,
) async {
  final template = ZipDecoder().decodeBytes(
    (await rootBundle.load(
      'assets/client-report-template.hwpx',
    )).buffer.asUint8List(),
  );
  String read(String n) => utf8.decode(template.findFile(n)!.content);
  final section = XmlDocument.parse(read('Contents/section0.xml')),
      manifest = XmlDocument.parse(read('Contents/content.hpf')),
      header = XmlDocument.parse(read('Contents/header.xml'));
  Iterable<XmlElement> nodes(XmlNode n, String name) =>
      n.descendants.whereType<XmlElement>().where((e) => e.name.local == name);
  final original = section.rootElement.children
          .whereType<XmlElement>()
          .toList(),
      photos = uploadOrder(input),
      cats = reportCategories(options, photos);
  final photoSkeleton = XmlDocument.parse(
    await rootBundle.loadString('assets/photo-picture.xml'),
  ).rootElement;
  final mapSkeleton = XmlDocument.parse(
    await rootBundle.loadString('assets/map-picture.xml'),
  ).rootElement;
  int uid = 100000;
  void unique(XmlElement e) {
    for (final x in [e, ...e.descendants.whereType<XmlElement>()]) {
      if (x.getAttribute('id') != null &&
          ['p', 'pic', 'tbl', 'subList'].contains(x.name.local)) {
        x.setAttribute('id', '${uid++}');
      }
      if (x.getAttribute('instid') != null) {
        x.setAttribute('instid', '${uid++}');
      }
    }
    for (final x in nodes(e, 'linesegarray').toList()) {
      x.parent?.children.remove(x);
    }
  }

  void text(XmlElement e, String value) {
    final ts = nodes(e, 't').toList();
    if (ts.isEmpty) return;
    for (var i = 0; i < ts.length; i++) {
      ts[i].children
        ..clear()
        ..add(XmlText(i == 0 ? value : ''));
    }
  }

  final content = original.take(7).map((e) => e.copy()).toList();
  final titleCells = nodes(content.first, 'tc').toList();
  final titlePs = nodes(titleCells.first, 'p').toList();
  final split = options.title.indexOf('사후환경');
  if (titlePs.isNotEmpty) {
    text(
      titlePs.first,
      split > 0 ? options.title.substring(0, split).trim() : options.title,
    );
  }
  if (titlePs.length > 1) {
    text(titlePs[1], split > 0 ? options.title.substring(split) : '');
  }
  text(content[2], '($year년 $quarter분기)');
  text(content[4], '▶ 점검항목 : ${cats.join(', ')}');
  text(content[5], '▶ 점검일시 : ${options.period}');
  text(content[6], '▶ 점검결과 : ${options.specialNote}');
  final entries = nodes(manifest, 'manifest').first;
  entries.children.removeWhere(
    (e) =>
        e is XmlElement &&
        e.getAttribute('href')?.startsWith('BinData/') == true,
  );
  final images = <String, Uint8List>{};
  XmlElement picture(XmlElement skeleton, Uint8List bytes) {
    final id = 'IMAGE${images.length + 1}', p = skeleton.copy();
    unique(p);
    nodes(p, 'img').first.setAttribute('binaryItemIDRef', id);
    images['BinData/$id.jpg'] = reportImage(bytes);
    entries.children.add(
      XmlElement(XmlName('item', 'opf'), [
        XmlAttribute(XmlName('id'), id),
        XmlAttribute(XmlName('href'), 'BinData/$id.jpg'),
        XmlAttribute(XmlName('media-type'), 'image/jpeg'),
        XmlAttribute(XmlName('isEmbeded'), '1'),
      ]),
    );
    return p;
  }

  for (final category in cats) {
    final heading = original[7].copy();
    text(heading, '- $category');
    unique(heading);
    content.add(heading);
    final list = photos.where((p) => photoCategory(p) == category).toList();
    for (
      var page = 0;
      page < (list.isEmpty ? 1 : (list.length + 3) ~/ 4);
      page++
    ) {
      final table = original[8].copy();
      final fixedTable = nodes(table, 'tbl').first;
      fixedTable.setAttribute('noAdjust', '1');
      fixedTable.setAttribute('pageBreak', 'NONE');
      nodes(fixedTable, 'sz').first.setAttribute('protect', '1');
      unique(table);
      final cells = nodes(table, 'tc').toList();
      for (var slot = 0; slot < 4; slot++) {
        final sub = nodes(cells[slot], 'subList').first;
        sub.children.clear();
        final i = page * 4 + slot;
        if (i < list.length) {
          sub.children.add(picture(photoSkeleton, list[i].bytes));
        } else {
          final blank = original[1].copy();
          unique(blank);
          text(blank, '');
          sub.children.add(blank);
        }
      }
      content.add(table);
    }
  }
  section.rootElement.children
    ..clear()
    ..addAll(content);
  for (final p in content) {
    unique(p);
  }
  XmlDocument? mapSection;
  if (options.locationMap != null) {
    final first = original.first.copy();
    // Section properties sit in the first paragraph's run; preserve them, remove the title table.
    for (final t in nodes(first, 'tbl').toList()) {
      t.parent?.children.remove(t);
    }
    for (final t in nodes(first, 't').toList()) {
      t.children.clear();
    }
    final sec = nodes(first, 'secPr').first;
    final page = nodes(sec, 'pagePr').first;
    page.setAttribute('width', '84190');
    page.setAttribute('height', '59530');
    page.setAttribute('landscape', 'NARROWLY');
    final margin = nodes(page, 'margin').first;
    for (final n in ['left', 'right', 'top', 'bottom']) {
      margin.setAttribute(n, '2835');
    }
    final heading = original[7].copy();
    text(heading, '점검위치도');
    unique(heading);
    final mapPic = picture(mapSkeleton, options.locationMap!);
    // Map aspect is A4 landscape. Keep its actual capture ratio, rather than the photo letterbox.
    final mapId = 'IMAGE${images.length}';
    images.remove('BinData/$mapId.jpg');
    images['BinData/$mapId.png'] = options.locationMap!;
    final mapEntry = entries.children.whereType<XmlElement>().last;
    mapEntry.setAttribute('media-type', 'image/png');
    mapEntry.setAttribute('href', 'BinData/$mapId.png');
    final source = original[7].copy();
    text(source, '출처 : 브이월드 (https://www.vworld.kr)');
    unique(source);
    mapSection = XmlDocument([
      XmlDeclaration([
        XmlAttribute(XmlName('version'), '1.0'),
        XmlAttribute(XmlName('encoding'), 'UTF-8'),
      ]),
      XmlElement(
        XmlName(
          section.rootElement.name.local,
          section.rootElement.name.prefix,
        ),
        section.rootElement.attributes.map((a) => a.copy()).toList(),
        [first, heading, mapPic, source],
      ),
    ]);
    entries.children.add(
      XmlElement(XmlName('item', 'opf'), [
        XmlAttribute(XmlName('id'), 'section1'),
        XmlAttribute(XmlName('href'), 'Contents/section1.xml'),
        XmlAttribute(XmlName('media-type'), 'application/xml'),
      ]),
    );
    nodes(manifest, 'spine').first.children.add(
      XmlElement(XmlName('itemref', 'opf'), [
        XmlAttribute(XmlName('idref'), 'section1'),
        XmlAttribute(XmlName('linear'), 'yes'),
      ]),
    );
    header.rootElement.setAttribute('secCnt', '2');
  }
  final zip = Archive();
  zip.addFile(
    ArchiveFile.bytes('mimetype', utf8.encode('application/hwp+zip'))
      ..compression = CompressionType.none,
  );
  for (final f in template.files) {
    if (f.name == 'mimetype' ||
        f.name.startsWith('BinData/') ||
        f.name.startsWith('Contents/section') ||
        [
          'Contents/header.xml',
          'Contents/content.hpf',
          'Preview/PrvText.txt',
          'Preview/PrvImage.png',
        ].contains(f.name)) {
      continue;
    }
    zip.addFile(ArchiveFile.bytes(f.name, f.content));
  }
  for (final e in {
    'Contents/section0.xml': section.toXmlString(),
    'Contents/header.xml': header.toXmlString(),
    'Contents/content.hpf': manifest.toXmlString(),
    'Preview/PrvText.txt':
        '${options.title}\n▶ 점검일시 : ${options.period}\n${cats.join(', ')}',
    if (mapSection != null) 'Contents/section1.xml': mapSection.toXmlString(),
  }.entries) {
    zip.addFile(ArchiveFile.bytes(e.key, utf8.encode(e.value)));
  }
  for (final e in images.entries) {
    zip.addFile(ArchiveFile.bytes(e.key, e.value));
  }
  return Uint8List.fromList(ZipEncoder().encode(zip));
}
