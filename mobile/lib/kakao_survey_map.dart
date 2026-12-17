import 'dart:convert';
import 'dart:async';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:geolocator/geolocator.dart';
import 'package:webview_flutter/webview_flutter.dart';

class KakaoSurveyMap extends StatefulWidget {
  const KakaoSurveyMap({
    super.key,
    required this.points,
    required this.layers,
    required this.enabled,
    required this.position,
    required this.follow,
    required this.selectedId,
    required this.onSelect,
    required this.onPan,
    this.reportMode = false,
    this.basemap,
    this.onTiles,
    this.arrows = const [],
    this.candidates = const [],
    this.projectScope = '',
    this.onReview,
    this.picking = false,
  });
  final String projectScope;
  final List arrows, candidates;
  final List<dynamic> points, layers;
  final Set<String> enabled;
  final Position? position;
  final bool follow, picking;
  final void Function(double, double)? onReview;
  final String? selectedId;
  final void Function(String) onSelect;
  final VoidCallback onPan;
  final bool reportMode;
  final String? basemap;
  final void Function(bool)? onTiles;
  @override
  State<KakaoSurveyMap> createState() => KakaoSurveyMapState();
}

class KakaoSurveyMapState extends State<KakaoSurveyMap> {
  Completer<Uint8List>? pendingCapture;
  Future<Uint8List> capture() async {
    if (pendingCapture != null) throw StateError('지도 저장 중입니다.');
    final completer = Completer<Uint8List>();
    pendingCapture = completer;
    try {
      await controller.runJavaScript('window.captureMap()');
      return await completer.future.timeout(const Duration(seconds: 90));
    } finally {
      pendingCapture = null;
    }
  }

  late WebViewController controller;
  bool ready = false;
  String? error;
  @override
  void initState() {
    super.initState();
    controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..addJavaScriptChannel(
        'MapBridge',
        onMessageReceived: (m) {
          try {
            final d = jsonDecode(m.message);
            if (d['type'] == 'capture') {
              pendingCapture?.complete(
                base64Decode((d['data'] as String).split(',').last),
              );
              return;
            }
            if (d['type'] == 'capture-error') {
              pendingCapture?.completeError(Exception(d['message']));
              return;
            }
            if (d['type'] == 'ready') {
              ready = true;
              send();
            } else if (d['type'] == 'select') {
              widget.onSelect(d['id']);
            } else if (d['type'] == 'roadview' ||
                (widget.picking && d['type'] == 'pick')) {
              widget.onReview?.call(
                (d['latitude'] as num).toDouble(),
                (d['longitude'] as num).toDouble(),
              );
            } else if (d['type'] == 'pan') {
              widget.onPan();
            } else if (d['type'] == 'tiles') {
              widget.onTiles?.call(d['loaded'] == true);
            } else if (d['type'] == 'error' && mounted) {
              setState(() => error = d['message'] == '' ? null : d['message']);
            }
          } catch (_) {
            /* Ignore messages that are not map events. */
          }
        },
      )
      ..setNavigationDelegate(
        NavigationDelegate(
          onNavigationRequest: (r) =>
              r.url.startsWith('https://localhost') || r.url == 'about:blank'
              ? NavigationDecision.navigate
              : NavigationDecision.prevent,
        ),
      );
    load();
  }

  Future<void> load() async {
    ready = false;
    final html = (await rootBundle.loadString('assets/vworld-map.html'))
        .replaceFirst(
          '/*LEAFLET_CSS*/',
          await rootBundle.loadString('assets/vendor/leaflet.css'),
        )
        .replaceFirst(
          '/*LEAFLET_JS*/',
          await rootBundle.loadString('assets/vendor/leaflet.js'),
        )
        .replaceFirst(
          '/*CAPTURE_JS*/',
          await rootBundle.loadString('assets/vendor/html2canvas.min.js'),
        );
    await controller.loadHtmlString(html, baseUrl: 'https://localhost');
  }

  @override
  void didUpdateWidget(covariant KakaoSurveyMap oldWidget) {
    super.didUpdateWidget(oldWidget);
    send();
  }

  Future<void> send() async {
    if (!ready) return;
    final p = widget.position;
    final data = {
      'points': widget.points,
      'arrows': widget.arrows,
      'analysis': {
        'scope': widget.projectScope,
        'buildings': widget.candidates,
      },
      'key': const String.fromEnvironment('VWORLD_KEY'),
      'report': widget.reportMode,
      if (widget.onReview != null)
        'interaction': widget.picking ? 'roadview' : 'browse',
      'fit': widget.reportMode,
      'basemap': widget.basemap,
      'layers': widget.layers
          .where((l) => widget.enabled.contains(l['id']))
          .toList(),
      'selected': widget.selectedId,
      'follow': widget.follow,
      'position': p == null
          ? null
          : {
              'latitude': p.latitude,
              'longitude': p.longitude,
              'accuracy': p.accuracy,
              'heading': p.heading.isFinite && p.speed > 0.5 ? p.heading : null,
            },
    };
    try {
      await controller.runJavaScript(
        'window.renderSurvey(${jsonEncode(data)});',
      );
    } catch (_) {
      /* A following widget update retries after page navigation. */
    }
  }

  @override
  Widget build(BuildContext context) => Stack(
    children: [
      WebViewWidget(controller: controller),
      if (error != null)
        Positioned(
          left: 8,
          right: 8,
          top: 8,
          child: Card(
            child: Padding(
              padding: const EdgeInsets.all(10),
              child: Text('브이월드 지도 연결 확인: $error'),
            ),
          ),
        ),
    ],
  );
}
