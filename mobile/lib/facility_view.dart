import 'package:material_ui/material_ui.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:url_launcher/url_launcher.dart';

class FacilitySite {
  final double lat, lng;
  const FacilitySite(this.lat, this.lng);
  bool get valid => lat.abs() <= 90 && lng.abs() <= 180;
  Uri get link => Uri.parse('https://map.kakao.com/link/roadview/$lat,$lng');
  bool matches(Map p) =>
      p['latitude'] is num &&
      p['longitude'] is num &&
      (p['latitude'] - lat).abs() < 0.000001 &&
      (p['longitude'] - lng).abs() < 0.000001;
  Map<String, dynamic> point(String name) => {
    'name': '정온시설 · ${name.trim()}',
    'address': '',
    'latitude': lat,
    'longitude': lng,
    'is_extra': true,
    'category': '기타',
  };
}

class FacilityView extends StatefulWidget {
  final FacilitySite site;
  final String? registered;
  const FacilityView(this.site, this.registered, {super.key});
  @override
  State<FacilityView> createState() => _FacilityViewState();
}

class _FacilityViewState extends State<FacilityView> {
  late final WebViewController controller;
  @override
  void initState() {
    super.initState();
    final s = widget.site;
    final key = Uri.encodeComponent(
      const String.fromEnvironment('KAKAO_JAVASCRIPT_KEY'),
    );
    controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..loadHtmlString('''
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>body{margin:0;background:#edf3f4;font:16px sans-serif}#view{height:100%}#msg{position:absolute;inset:35% 8% auto;text-align:center;background:white;padding:20px;border-radius:12px}</style>
<div id="view"></div><div id="msg">주변 로드뷰 검색 중…</div>
<script>
const msg=document.getElementById('msg');
function fail(){msg.textContent='로드뷰를 불러오지 못했습니다. 아래 카카오맵 열기를 이용하세요.'}
const timer=setTimeout(fail,12000);
</script>
<script src="https://dapi.kakao.com/v2/maps/sdk.js?autoload=false&appkey=$key" onerror="fail()"></script>
<script>
try{kakao.maps.load(()=>{
const k=kakao.maps, at=new k.LatLng(${s.lat},${s.lng});
new k.RoadviewClient().getNearestPanoId(at,100,id=>{
if(!id){clearTimeout(timer);msg.textContent='100m 이내에 로드뷰 영상이 없습니다.';return}
const rv=new k.Roadview(document.getElementById('view'));
k.event.addListener(rv,'init',()=>{
clearTimeout(timer);msg.hidden=true;
new k.Marker({map:rv,position:at});
});
rv.setPanoId(id,at);
});
})}catch(e){fail()}
</script>''', baseUrl: 'https://localhost/');
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.site;
    return Scaffold(
      appBar: AppBar(title: Text(widget.registered ?? '정온시설 로드뷰')),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(child: WebViewWidget(controller: controller)),
            Text(
              '선택 위치  ${s.lat.toStringAsFixed(6)}, ${s.lng.toStringAsFixed(6)}',
            ),
            const Text('지도에서 누른 위치에 등록됩니다.'),
            Wrap(
              alignment: WrapAlignment.center,
              children: [
                TextButton(
                  onPressed: () async {
                    try {
                      if (await launchUrl(
                        s.link,
                        mode: LaunchMode.externalApplication,
                      )) {
                        return;
                      }
                    } catch (_) {}
                    if (context.mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(content: Text('카카오맵을 열 수 없습니다.')),
                      );
                    }
                  },
                  child: const Text('카카오맵 열기'),
                ),
                FilledButton(
                  onPressed: widget.registered == null
                      ? () => Navigator.pop(context, true)
                      : null,
                  child: Text(
                    widget.registered == null ? '정온시설 추가' : '이미 등록된 지점',
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
