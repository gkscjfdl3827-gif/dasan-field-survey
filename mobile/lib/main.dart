import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:material_ui/material_ui.dart';
import 'package:camera/camera.dart';
import 'package:crypto/crypto.dart';
import 'package:geolocator/geolocator.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:uuid/uuid.dart';
import 'store.dart';
import 'survey_point_filter.dart';
import 'dart:typed_data';
import 'package:image_picker/image_picker.dart' as gallery;
import 'package:share_plus/share_plus.dart';
import 'package:path_provider/path_provider.dart';
import 'package:path/path.dart' as path;
import 'photo_metadata.dart';
import 'kakao_survey_map.dart';
import 'field_report.dart';
import 'location_report.dart';
import 'client_report.dart';
import 'facility_view.dart';
import 'package:flutter/services.dart' show MethodChannel;
part 'address.dart';
part 'upgrade.dart';
part 'bearing.dart';
part 'survey.dart';

final local = LocalStore();
SupabaseClient get sb => Supabase.instance.client;
Future<List<Map<String, dynamic>>> allRows(
  String table, {
  String? projectId,
}) async {
  final result = <Map<String, dynamic>>[];
  for (var offset = 0; ; offset += 500) {
    var query = sb
        .from(
          ['points', 'photos', 'layers'].contains(table)
              ? 'active_$table'
              : table,
        )
        .select();
    if (projectId != null) query = query.eq('project_id', projectId);
    final page = await query.order('id').range(offset, offset + 499);
    result.addAll(page);
    if (page.length < 500) return result;
  }
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await local.open();
  final p = await SharedPreferences.getInstance();
  const u = String.fromEnvironment('SUPABASE_URL'),
      k = String.fromEnvironment('SUPABASE_KEY');
  final url = u.isEmpty ? p.getString('url') ?? '' : u,
      key = k.isEmpty ? p.getString('key') ?? '' : k;
  bool configured = false;
  String? error;
  if (url.isNotEmpty && key.isNotEmpty) {
    try {
      await Supabase.initialize(url: url, publishableKey: key);
      configured = true;
    } catch (e) {
      error = e.toString();
    }
  }
  runApp(
    MaterialApp(
      title: '환경 현장조사',
      theme: ThemeData(
        colorSchemeSeed: const Color(0xff16736b),
        useMaterial3: true,
      ),
      home: configured ? const AuthGate() : Setup(initialError: error),
    ),
  );
}

class Setup extends StatefulWidget {
  const Setup({super.key, this.initialError});
  final String? initialError;
  @override
  State<Setup> createState() => _SetupState();
}

class _SetupState extends State<Setup> {
  final url = TextEditingController(), key = TextEditingController();
  String? error;
  bool busy = false;
  @override
  void dispose() {
    url.dispose();
    key.dispose();
    super.dispose();
  }

  Future<void> connect() async {
    setState(() => busy = true);
    try {
      final u = Uri.parse(url.text.trim()), k = key.text.trim();
      if (u.scheme != 'https' || !u.host.endsWith('.supabase.co')) {
        throw Exception('https://프로젝트.supabase.co 주소를 입력하세요.');
      }
      if (k.isEmpty || k.startsWith('sb_secret_')) {
        throw Exception('Publishable 공개 키만 입력하세요.');
      }
      if (k.split('.').length == 3) {
        final claims = jsonDecode(
          utf8.decode(base64Url.decode(base64Url.normalize(k.split('.')[1]))),
        );
        if (claims['role'] != 'anon') throw Exception('anon 공개 키만 허용됩니다.');
      }
      await Supabase.initialize(url: u.toString(), publishableKey: k);
      final p = await SharedPreferences.getInstance();
      await p.setString('url', u.toString());
      await p.setString('key', k);
      if (mounted) {
        Navigator.pushReplacement(
          context,
          MaterialPageRoute(builder: (_) => const AuthGate()),
        );
      }
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('환경 현장조사 · 최초 연결')),
    body: ListView(
      padding: const EdgeInsets.all(24),
      children: [
        const Text('관리자가 준비한 Supabase 프로젝트에 연결합니다. 비밀 키는 입력하지 마세요.'),
        TextField(
          controller: url,
          decoration: const InputDecoration(labelText: 'Project URL'),
        ),
        TextField(
          controller: key,
          decoration: const InputDecoration(
            labelText: 'Publishable key (공개 키)',
          ),
        ),
        const SizedBox(height: 24),
        FilledButton(onPressed: busy ? null : connect, child: const Text('연결')),
        if (error != null || widget.initialError != null)
          Text(error ?? widget.initialError!),
      ],
    ),
  );
}

class AuthGate extends StatelessWidget {
  const AuthGate({super.key});
  @override
  Widget build(BuildContext context) => StreamBuilder<AuthState>(
    stream: sb.auth.onAuthStateChange,
    builder: (c, s) =>
        sb.auth.currentSession == null ? const Login() : const Projects(),
  );
}

class Login extends StatefulWidget {
  const Login({super.key});
  @override
  State<Login> createState() => _LoginState();
}

class _LoginState extends State<Login> {
  final email = TextEditingController(), password = TextEditingController();
  String? error;
  bool busy = false;
  @override
  void dispose() {
    email.dispose();
    password.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('환경 현장조사')),
    body: ListView(
      padding: const EdgeInsets.all(24),
      children: [
        const Text('지점을 찾아가고 사진을 기록하세요.', style: TextStyle(fontSize: 25)),
        TextField(
          controller: email,
          decoration: const InputDecoration(labelText: '이메일'),
        ),
        TextField(
          controller: password,
          obscureText: true,
          decoration: const InputDecoration(labelText: '비밀번호'),
        ),
        FilledButton(
          onPressed: busy
              ? null
              : () async {
                  setState(() => busy = true);
                  try {
                    await sb.auth.signInWithPassword(
                      email: email.text.trim(),
                      password: password.text,
                    );
                    password.clear();
                  } catch (e) {
                    if (mounted) setState(() => error = '$e');
                  } finally {
                    if (mounted) setState(() => busy = false);
                  }
                },
          child: const Text('로그인'),
        ),
        if (error != null) Text(error!),
      ],
    ),
  );
}

class Projects extends StatefulWidget {
  const Projects({super.key});
  @override
  State<Projects> createState() => _ProjectsState();
}

class _ProjectsState extends State<Projects> {
  List<dynamic> projects = [];
  String status = '불러오는 중';
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) upgrade(context);
    });
    load();
  }

  Future<void> load() async {
    final uid = sb.auth.currentUser!.id;
    try {
      final data = await allRows('projects');
      await local.cache(uid, 'projects', data);
      if (mounted) {
        setState(() {
          projects = data;
          status = '배정된 사업';
        });
      }
    } catch (e) {
      final data = await local.read(uid, 'projects');
      if (mounted) {
        setState(() {
          projects = data ?? [];
          status = '오프라인 · 마지막 동기화 자료';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('내 사업'),
      actions: [
        IconButton(
          tooltip: '업데이트 확인',
          onPressed: () => upgrade(context, manual: true),
          icon: const Icon(Icons.system_update),
        ),
        IconButton(onPressed: load, icon: const Icon(Icons.refresh)),
        IconButton(
          onPressed: () async {
            final count = (await local.pending(sb.auth.currentUser!.id)).length;
            if (!context.mounted) return;
            if (count > 0) {
              final yes = await showDialog<bool>(
                context: context,
                builder: (c) => AlertDialog(
                  title: Text('업로드 대기 $count건'),
                  content: const Text(
                    '대기 자료는 기기에 남습니다. 같은 계정으로 다시 로그인하면 전송할 수 있습니다.',
                  ),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.pop(c, false),
                      child: const Text('취소'),
                    ),
                    TextButton(
                      onPressed: () => Navigator.pop(c, true),
                      child: const Text('로그아웃'),
                    ),
                  ],
                ),
              );
              if (yes != true) return;
            }
            await sb.auth.signOut();
          },
          icon: const Icon(Icons.logout),
        ),
      ],
    ),
    body: RefreshIndicator(
      onRefresh: load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(status),
          ...projects.map(
            (p) => Card(
              child: ListTile(
                title: Text(p['name']),
                subtitle: const Text('지도 · 지점 · 분기별 사진'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) =>
                        Survey(project: Map<String, dynamic>.from(p)),
                  ),
                ),
              ),
            ),
          ),
          if (projects.isEmpty) const Text('사업이 없습니다. 관리자에게 배정을 요청하세요.'),
        ],
      ),
    ),
  );
}

Future<Position> gps() async {
  if (!await Geolocator.isLocationServiceEnabled()) {
    throw Exception('위치 서비스를 켜세요.');
  }
  var p = await Geolocator.checkPermission();
  if (p == LocationPermission.denied) p = await Geolocator.requestPermission();
  if (p == LocationPermission.denied || p == LocationPermission.deniedForever) {
    throw Exception('위치 권한이 필요합니다. 앱 설정에서 허용하세요.');
  }
  return Geolocator.getCurrentPosition(
    locationSettings: const LocationSettings(
      accuracy: LocationAccuracy.high,
      timeLimit: Duration(seconds: 25),
    ),
  );
}

Future<String?> ask(BuildContext context, String title) async {
  final c = TextEditingController();
  final result = await showDialog<String>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title),
      content: TextField(controller: c, autofocus: true),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(ctx),
          child: const Text('취소'),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(ctx, c.text),
          child: const Text('등록'),
        ),
      ],
    ),
  );
  return result;
}

class CaptureResult {
  CaptureResult(this.path, this.at, this.position, this.note, this.bearing);
  final int? bearing;
  final String path, note;
  final DateTime at;
  final Position position;
}

class CaptureScreen extends StatefulWidget {
  const CaptureScreen({
    super.key,
    required this.surveyYear,
    required this.surveyQuarter,
    this.onShot,
    this.previous,
    this.initialFix,
  });
  final Position? initialFix;
  final Map? previous;
  final int surveyYear, surveyQuarter;
  final Future<void> Function(CaptureResult)? onShot;
  @override
  State<CaptureScreen> createState() => _CaptureScreenState();
}

class _CaptureScreenState extends State<CaptureScreen> {
  CameraController? controller;
  String? error;
  bool busy = false;
  int? bearing;
  Timer? compass;
  Position? fix;
  StreamSubscription<Position>? stream;
  Uint8List? reference;
  bool overlay = false;
  Future<void> compare() async {
    if (reference != null) {
      setState(() => overlay = !overlay);
      return;
    }
    try {
      final photo = widget.previous!;
      final bytes = photo['local_file'] != null
          ? await File(photo['local_file']).readAsBytes()
          : await sb.storage.from('originals').download(photo['storage_path']);
      if (mounted) {
        setState(() {
          reference = bytes;
          overlay = true;
        });
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('전 분기 사진을 불러올 수 없습니다.')));
      }
    }
  }

  final note = TextEditingController();
  @override
  void initState() {
    super.initState();
    fix = widget.initialFix;
    native.invokeMethod<void>('start').catchError((_) {});
    stream = Geolocator.getPositionStream().listen(
      (v) => fix = v,
      onError: (_) {},
    );
    compass = Timer.periodic(const Duration(milliseconds: 350), (_) async {
      if (fix == null || busy) return;
      final b = await sample(fix!);
      if (mounted) setState(() => bearing = b);
    });
    init();
  }

  Future<void> init() async {
    try {
      final cameras = await availableCameras(),
          camera = cameras.firstWhere(
            (c) => c.lensDirection == CameraLensDirection.back,
            orElse: () => cameras.first,
          );
      final c = CameraController(
        camera,
        ResolutionPreset.max,
        enableAudio: false,
        imageFormatGroup: ImageFormatGroup.jpeg,
      );
      controller = c;
      await c.initialize();
      if (mounted) setState(() {});
    } catch (e) {
      if (mounted) setState(() => error = '$e');
    }
  }

  @override
  void dispose() {
    stream?.cancel();
    compass?.cancel();
    native.invokeMethod<void>("stop").catchError((_) {});
    controller?.dispose();
    note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      actions: [
        if (MediaQuery.orientationOf(context) == Orientation.landscape)
          IconButton(
            icon: const Icon(Icons.edit_note),
            tooltip: '특이사항',
            onPressed: () async {
              await showDialog<void>(
                context: context,
                builder: (c) => AlertDialog(
                  content: TextField(
                    controller: note,
                    maxLength: 500,
                    decoration: const InputDecoration(labelText: '특이사항'),
                  ),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.pop(c),
                      child: const Text('확인'),
                    ),
                  ],
                ),
              );
            },
          ),
      ],
      title: Text(
        widget.onShot == null
            ? '${widget.surveyYear}년 ${widget.surveyQuarter}분기 촬영'
            : '동·식물상 연속 촬영',
      ),
    ),
    body: Flex(
      direction: MediaQuery.orientationOf(context) == Orientation.landscape
          ? Axis.horizontal
          : Axis.vertical,
      children: [
        Expanded(
          child: error != null
              ? Center(child: Text(error!))
              : controller?.value.isInitialized == true
              ? Stack(
                  alignment: Alignment.center,
                  children: [
                    CameraPreview(controller!),
                    if (overlay && reference != null)
                      Positioned.fill(
                        child: IgnorePointer(
                          child: Opacity(
                            opacity: 0.36,
                            child: Image.memory(
                              reference!,
                              fit: BoxFit.contain,
                              cacheWidth: 1280,
                            ),
                          ),
                        ),
                      ),
                    Positioned(
                      top: 2,
                      child: ColoredBox(
                        color: Colors.black54,
                        child: Text(
                          guide(),
                          style: const TextStyle(color: Colors.white),
                        ),
                      ),
                    ),
                    if (widget.previous != null)
                      Positioned(
                        bottom: 0,
                        child: FilledButton(
                          onPressed: compare,
                          child: Text(overlay ? '겹치기 해제' : '전 분기 사진 겹치기'),
                        ),
                      ),
                  ],
                )
              : const Center(child: CircularProgressIndicator()),
        ),
        if (MediaQuery.orientationOf(context) == Orientation.portrait)
          Padding(
            padding: const EdgeInsets.all(16),
            child: TextField(
              controller: note,
              maxLength: 500,
              decoration: const InputDecoration(labelText: '특이사항 (선택)'),
            ),
          ),
        SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: FilledButton.icon(
              onPressed: busy || controller?.value.isInitialized != true
                  ? null
                  : () async {
                      setState(() => busy = true);
                      try {
                        final pos = await gps(),
                            direction = await sample(pos),
                            at = DateTime.now(),
                            file = await controller!.takePicture();
                        if (widget.onShot != null) {
                          await widget.onShot!(
                            CaptureResult(
                              file.path,
                              at,
                              pos,
                              note.text,
                              direction,
                            ),
                          );
                          if (context.mounted) {
                            note.clear();
                            setState(() => busy = false);
                            ScaffoldMessenger.of(context).showSnackBar(
                              const SnackBar(
                                content: Text('사진·촬영 위치 저장 완료 · 계속 촬영하세요.'),
                              ),
                            );
                          }
                        } else if (context.mounted) {
                          Navigator.pop(
                            context,
                            CaptureResult(
                              file.path,
                              at,
                              pos,
                              note.text,
                              direction,
                            ),
                          );
                        }
                      } catch (e) {
                        if (mounted) {
                          setState(() {
                            error = '$e';
                            busy = false;
                          });
                        }
                      }
                    },
              icon: const Icon(Icons.camera),
              label: Text(busy ? 'GPS 확인·촬영 중' : '촬영 및 저장'),
            ),
          ),
        ),
      ],
    ),
  );
}
