import 'package:material_ui/material_ui.dart';
import 'kakao_survey_map.dart';
import 'report_extent.dart';

/// Captures only the visible A4 map, preserving VWorld attribution and scale.
class LocationReportScreen extends StatefulWidget {
  const LocationReportScreen({
    super.key,
    required this.points,
    required this.layers,
  });
  final List<dynamic> points, layers;
  @override
  State<LocationReportScreen> createState() => _LocationReportState();
}

class _LocationReportState extends State<LocationReportScreen> {
  final mapKey = GlobalKey<KakaoSurveyMapState>();
  String basemap = 'Satellite';
  bool ready = false, busy = false;
  final enabled = <String>{};
  @override
  void initState() {
    super.initState();
    enabled.addAll(
      widget.layers
          .where((l) => layerNearSurvey(l, widget.points))
          .map((l) => l['id'] as String),
    );
  }

  Future<void> capture() async {
    setState(() => busy = true);
    try {
      final bytes = await mapKey.currentState!.capture();
      if (mounted) Navigator.pop(context, bytes);
    } catch (e) {
      if (mounted) {
        setState(() => busy = false);
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('위치도 저장 실패: $e')));
      }
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('점검위치도 · A4 가로')),
    body: SafeArea(
      child: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              for (final e in {'Base': '일반지도', 'Satellite': '위성지도'}.entries)
                Padding(
                  padding: const EdgeInsets.all(4),
                  child: ChoiceChip(
                    label: Text(e.value),
                    selected: basemap == e.key,
                    onSelected: busy
                        ? null
                        : (_) => setState(() {
                            basemap = e.key;
                            ready = false;
                          }),
                  ),
                ),
            ],
          ),
          Expanded(
            child: Center(
              child: AspectRatio(
                aspectRatio: 297 / 210,
                child: SizedBox(
                  child: KakaoSurveyMap(
                    key: mapKey,
                    points: widget.points,
                    layers: widget.layers,
                    enabled: enabled,
                    position: null,
                    follow: false,
                    selectedId: null,
                    onSelect: (_) {},
                    onPan: () {},
                    reportMode: true,
                    basemap: basemap,
                    onTiles: (v) {
                      if (mounted) setState(() => ready = v);
                    },
                  ),
                ),
              ),
            ),
          ),
          if (widget.layers.isNotEmpty)
            SizedBox(
              height: 100,
              child: ListView(
                children: [
                  ...widget.layers.map(
                    (l) => CheckboxListTile(
                      dense: true,
                      title: Text(l['name']),
                      subtitle: layerNearSurvey(l, widget.points)
                          ? null
                          : const Text('조사지점에서 멀거나 범위가 큰 경계 · 기본 제외'),
                      value: enabled.contains(l['id']),
                      onChanged: busy
                          ? null
                          : (value) => setState(() {
                              if (value == true) {
                                enabled.add(l['id']);
                              } else {
                                enabled.remove(l['id']);
                              }
                            }),
                    ),
                  ),
                ],
              ),
            ),
          Padding(
            padding: const EdgeInsets.all(12),
            child: Text(
              '${widget.points.length}개 조사 위치 · ${enabled.length}개 경계 선택\n보고서에 넣을 구역계와 지점 범위를 확인하세요.',
              textAlign: TextAlign.center,
            ),
          ),
          FilledButton.icon(
            onPressed: ready && !busy ? capture : null,
            icon: const Icon(Icons.map),
            label: Text(busy ? '위치도 저장 중' : '이 위치도로 보고서 만들기'),
          ),
          const SizedBox(height: 16),
        ],
      ),
    ),
  );
}
