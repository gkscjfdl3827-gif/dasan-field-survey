part of 'main.dart';

class Survey extends StatefulWidget {
  const Survey({super.key, required this.project});
  final Map<String, dynamic> project;
  @override
  State<Survey> createState() => _SurveyState();
}

class _SurveyState extends State<Survey> with WidgetsBindingObserver {
  List<Map<String, dynamic>> points = [], photos = [], layers = [];
  List<Map<String, Object?>> queue = [];
  final enabled = <String>{};
  Map<String, dynamic>? selected;
  Position? position;
  String status = '불러오는 중';
  int year = DateTime.now().year, quarter = (DateTime.now().month + 2) ~/ 3;
  bool busy = false, follow = true, tracking = false, foreground = true;
  bool ecology = false, isAdmin = false;
  Timer? timer;
  StreamSubscription<Position>? positions;
  String get uid => sb.auth.currentUser!.id;
  String get pid => widget.project['id'];
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    load();
    timer = Timer.periodic(const Duration(seconds: 30), (_) => sync());
    WidgetsBinding.instance.addPostFrameCallback((_) => startTracking());
  }

  @override
  void dispose() {
    foreground = false;
    timer?.cancel();
    positions?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    if (s == AppLifecycleState.resumed) {
      foreground = true;
      startTracking();
      sync();
    } else if (s == AppLifecycleState.paused) {
      foreground = false;
      positions?.cancel();
      positions = null;
    }
  }

  void message(Object s) {
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$s')));
    }
  }

  Future<void> startTracking() async {
    if (!foreground || tracking || positions != null) return;
    tracking = true;
    try {
      final first = await gps();
      if (!mounted || !foreground) return;
      setState(() => position = first);
      positions =
          Geolocator.getPositionStream(
            locationSettings: AndroidSettings(
              accuracy: LocationAccuracy.high,
              distanceFilter: 3,
              intervalDuration: const Duration(seconds: 2),
            ),
          ).listen(
            (p) {
              if (mounted) setState(() => position = p);
            },
            onError: (Object e) {
              if (mounted) setState(() => status = '위치 추적 확인 필요: $e');
            },
          );
    } catch (e) {
      if (mounted) setState(() => status = '실시간 위치 꺼짐 · 위치 권한/GPS를 확인하세요.');
    } finally {
      tracking = false;
    }
  }

  Future<void> refreshQueue() async {
    final rows = await local.pending(uid);
    if (mounted) {
      setState(
        () => queue = rows
            .where(
              (q) => jsonDecode(q['payload'] as String)['project_id'] == pid,
            )
            .toList(),
      );
    }
  }

  Future<void> load({bool requireOnline = false}) async {
    try {
      final profile = await sb
          .from('profiles')
          .select('role')
          .eq('id', uid)
          .single();
      isAdmin = profile['role'] == 'admin';
      final pp = await allRows('points', projectId: pid),
          ph = await allRows('photos', projectId: pid),
          ll = await allRows('layers', projectId: pid);
      pp.sort((a, b) => (a['name'] as String).compareTo(b['name'] as String));
      await local.cache(uid, pid, {'points': pp, 'photos': ph, 'layers': ll});
      if (mounted) {
        setState(() {
          points = pp;
          photos = ph;
          layers = ll;
          status = '최신 자료';
        });
      }
    } catch (e) {
      if (requireOnline) rethrow;
      final data = await local.read(uid, pid);
      if (mounted) {
        setState(() {
          points = (data?['points'] as List? ?? [])
              .map((x) => Map<String, dynamic>.from(x))
              .toList();
          photos = (data?['photos'] as List? ?? [])
              .map((x) => Map<String, dynamic>.from(x))
              .toList();
          layers = (data?['layers'] as List? ?? [])
              .map((x) => Map<String, dynamic>.from(x))
              .toList();
          status = '오프라인 · 마지막 저장 자료';
        });
      }
    }
    await refreshQueue();
    if (!mounted) return;
    setState(() {
      for (final q in queue.where((q) => q['kind'] == 'point')) {
        final p = Map<String, dynamic>.from(jsonDecode(q['payload'] as String));
        if (!points.any((x) => x['id'] == p['id'])) points.add(p);
      }
      if (selected != null) {
        selected = points.where((p) => p['id'] == selected!['id']).firstOrNull;
      }
    });
    await recoverPicker();
  }

  Future<void> sync() async {
    if (busy || local.syncing) return;
    final error = await local.sync(sb);
    if (!mounted) return;
    await refreshQueue();
    if (error != null) {
      setState(() => status = '전송 대기 유지: $error');
    } else {
      await load();
    }
  }

  Future<bool> confirmTrash(String label, {bool point = false}) async =>
      await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
          title: const Text('휴지통으로 이동'),
          content: Text(
            '$label을(를) 삭제할까요? 지도·위치도·보고서에서 제외됩니다.${point ? ' 연결된 사진도 함께 이동합니다.' : ''}',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(c, false),
              child: const Text('취소'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(c, true),
              child: const Text('삭제'),
            ),
          ],
        ),
      ) ??
      false;

  Future<void> deleteResource(String type, Map<String, dynamic> item) async {
    if (busy || local.syncing) {
      message('전송 중입니다. 잠시 후 다시 시도하세요.');
      return;
    }
    if (!await confirmTrash(item['name'] ?? '사진', point: type == 'points')) {
      return;
    }
    if (busy || local.syncing) {
      message('전송 중입니다. 잠시 후 다시 시도하세요.');
      return;
    }
    setState(() => busy = true);
    try {
      if (item['pending'] == true) {
        final old = await sb
            .from('photos')
            .select('id')
            .eq('id', item['id'])
            .maybeSingle();
        if (old != null) {
          await sb.rpc(
            'set_resource_deleted',
            params: {'p_type': type, 'p_id': item['id'], 'p_deleted': true},
          );
        }
        final row = queue.where((q) => q['id'] == item['id']).firstOrNull;
        if (row != null) {
          if (old != null) {
            await local.cancelPending(uid, item['id']);
          } else {
            await local.trashPending(uid, pid, row);
          }
        }
      } else {
        await sb.rpc(
          'set_resource_deleted',
          params: {'p_type': type, 'p_id': item['id'], 'p_deleted': true},
        );
      }
      if (mounted) {
        setState(() {
          if (type == 'photos') {
            photos.removeWhere((p) => p['id'] == item['id']);
          }
          if (type == 'points') {
            points.removeWhere((p) => p['id'] == item['id']);
            photos.removeWhere((p) => p['point_id'] == item['id']);
            if (selected?['id'] == item['id']) selected = null;
          }
          if (type == 'layers') {
            layers.removeWhere((p) => p['id'] == item['id']);
            enabled.remove(item['id']);
          }
        });
      }
      await local.cache(uid, pid, {
        'points': points,
        'photos': photos,
        'layers': layers,
      });
      await load();
      message('휴지통으로 이동했습니다. 지도와 보고서에서 제외됩니다.');
    } catch (e) {
      message('삭제 실패 · 인터넷 연결과 권한을 확인하세요: $e');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> manageResources() async {
    try {
      var trash = await allRows('trash_items', projectId: pid);
      var pendingTrash = List<Map<String, dynamic>>.from(
        (await local.read(uid, 'trash-pending-$pid') as List? ?? []).map(
          (x) => Map<String, dynamic>.from(x),
        ),
      );
      if (!mounted) return;
      await showDialog<void>(
        context: context,
        builder: (c) => StatefulBuilder(
          builder: (c, update) => AlertDialog(
            title: const Text('자료 관리 · 휴지통'),
            content: SizedBox(
              width: double.maxFinite,
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (isAdmin) ...[
                      const Text('측정지점'),
                      ...points.map(
                        (p) => ListTile(
                          title: Text(p['name']),
                          trailing: IconButton(
                            tooltip: '지점 삭제',
                            icon: const Icon(Icons.delete_outline),
                            onPressed: () async {
                              Navigator.pop(c);
                              await deleteResource('points', p);
                            },
                          ),
                        ),
                      ),
                      const Text('구역계'),
                      ...layers.map(
                        (p) => ListTile(
                          title: Text(p['name']),
                          trailing: IconButton(
                            tooltip: '구역계 삭제',
                            icon: const Icon(Icons.delete_outline),
                            onPressed: () async {
                              Navigator.pop(c);
                              await deleteResource('layers', p);
                            },
                          ),
                        ),
                      ),
                    ],
                    const Divider(),
                    const Text('휴지통 · 삭제한 자료는 지도와 보고서에서 제외됩니다.'),
                    if (trash.isEmpty && pendingTrash.isEmpty)
                      const Text('휴지통이 비어 있습니다.'),
                    ...trash
                        .where((r) => isAdmin || r['created_by'] == uid)
                        .map(
                          (r) => ListTile(
                            title: Text(r['label']),
                            trailing: TextButton(
                              onPressed: () async {
                                try {
                                  await sb.rpc(
                                    'set_resource_deleted',
                                    params: {
                                      'p_type': r['resource_type'],
                                      'p_id': r['id'],
                                      'p_deleted': false,
                                    },
                                  );
                                  await load();
                                  trash = await allRows(
                                    'trash_items',
                                    projectId: pid,
                                  );
                                  if (c.mounted) update(() {});
                                } catch (e) {
                                  message('복원 실패: $e');
                                }
                              },
                              child: const Text('복원'),
                            ),
                          ),
                        ),
                    ...pendingTrash.map(
                      (r) => ListTile(
                        title: const Text('전송 대기 사진'),
                        trailing: TextButton(
                          onPressed: () async {
                            try {
                              await local.restorePending(uid, pid, r);
                              await refreshQueue();
                              pendingTrash.removeWhere(
                                (p) => p['id'] == r['id'],
                              );
                              if (c.mounted) update(() {});
                            } catch (e) {
                              message(e);
                            }
                          },
                          child: const Text('복원'),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(c),
                child: const Text('닫기'),
              ),
            ],
          ),
        ),
      );
    } catch (e) {
      message('자료 관리에는 인터넷 연결이 필요합니다: $e');
    }
  }

  int tab = 1;
  bool showPins = true, showBuildings = true;
  bool viewpointsOnly = false;
  bool isFacility(Map p) => isSurveyFacility(p);
  void openSurveyPoint(Map<String, dynamic> point) {
    selected = point;
    tab = isFacility(point) ? 2 : 1;
    if (point['category'] != '조망점') viewpointsOnly = false;
    ecology = false;
    picking = false;
    follow = false;
    showPins = true;
  }
  List<Map<String, dynamic>> candidates = [];
  String facilityInfo = '후보 조회 중';
  Future<void> fetchCandidates() async {
    try {
      final data = await sb
          .from('survey_candidates')
          .select()
          .eq('project_id', pid)
          .maybeSingle();
      final items = List<Map<String, dynamic>>.from(data?['items'] ?? []);
      final reviews = await sb
          .from('survey_reviews')
          .select()
          .eq('project_id', pid);
      final statuses = {for (final v in reviews) v['fid']: v['status']};
      for (final f in items) {
        final p = f['properties'];
        p['review'] = statuses[f['id']] ?? p['review'];
        if (points.any(
          FacilitySite(
            p['latitude'].toDouble(),
            p['longitude'].toDouble(),
          ).matches,
        )) {
          p['review'] = '확인';
        }
        p['color'] =
            const {
              '확인': '#00815a',
              '제외': '#bd3434',
              '검토필요': '#e77908',
            }[p['review']] ??
            '#536478';
      }
      if (mounted) {
        setState(() {
          candidates = items;
          facilityInfo = '정온시설 후보 ${items.length}개 · 초록 확인 / 주황 검토 / 빨강 제외';
        });
      }
    } catch (_) {
      if (mounted) setState(() => facilityInfo = '후보 동기화 실패 · 연결 확인');
    }
  }

  Future<void> mark(Map f, String status) async {
    try {
      await sb.from('survey_reviews').upsert({
        'project_id': pid,
        'fid': f['id'],
        'status': status,
      });
      await fetchCandidates();
    } catch (_) {
      message('검토 상태 저장 실패');
    }
  }

  Widget facilityRow(Map f) {
    final p = f['properties'];
    return ListTile(
      title: Text("${p['name']} · ${p['category']}"),
      subtitle: Text("${p['distance_m']}m · ${p['review']} · 로드뷰 보기"),
      onTap: () => review(p['latitude'].toDouble(), p['longitude'].toDouble()),
      trailing: PopupMenuButton<String>(
        onSelected: (v) => mark(f, v),
        itemBuilder: (_) => [
          for (final v in ['확인', '검토필요', '제외', '미확인'])
            PopupMenuItem(value: v, child: Text(v)),
        ],
      ),
    );
  }

  bool picking = false, reviewing = false;
  Future<void> review(double lat, double lng) async {
    final site = FacilitySite(lat, lng);
    if (!mounted || busy || reviewing || !site.valid) return;
    final user = uid;
    reviewing = true;
    setState(() {
      picking = false;
      follow = false;
    });
    try {
      final existing = points.where(site.matches).firstOrNull;
      final add = await Navigator.push<bool>(
        context,
        MaterialPageRoute(
          builder: (_) => FacilityView(site, existing?['name']),
        ),
      );
      if (!mounted || add != true || existing != null) return;
      final hit = candidates
          .where((f) => site.matches(f['properties']))
          .firstOrNull?['properties'];
      if (hit?['review'] == '제외') {
        message('먼저 제외 상태를 해제하세요.');
        return;
      }
      final addressRequest = lookupAddress(site);
      final category = await showDialog<String>(
        context: context,
        builder: (ctx) => SimpleDialog(
          title: const Text('시설 종류'),
          children: [
            for (final v in <String>{
              if (hit != null) hit['category'],
              '주거시설',
              '교육시설',
              '의료시설',
              '종교시설',
              '축사',
              '양어장',
              '기타',
            })
              SimpleDialogOption(
                onPressed: () => Navigator.pop(ctx, v),
                child: Text(v),
              ),
          ],
        ),
      );
      if (!mounted || category == null) return;
      int seq = 1;
      while (points.any((p) => p['name'].toString().contains('R-$seq ·'))) {
        seq++;
      }
      final address = await addressRequest;
      if (!mounted) return;
      final details = await facilityDetails(context, seq, address);
      final name = details?.$1;
      if (!mounted ||
          name == null ||
          name.trim().isEmpty ||
          sb.auth.currentUser?.id != user) {
        return;
      }
      final point = {
        ...site.point('R-$seq · $category · $name'),
        'category': '정온시설',
        'address': details!.$2,
        'id': const Uuid().v4(),
        'project_id': pid,
        'created_by': user,
      };
      if (points.any((p) => site.matches(p) || p['name'] == point['name'])) {
        message('이미 등록된 위치 또는 이름입니다.');
        return;
      }
      await local.enqueue(user, 'point', point);
      if (!mounted) return;
      setState(() {
        if (!points.any((p) => p['id'] == point['id'])) points.add(point);
        selected = point;
        tab = 2;
        showPins = true;
        ecology = false;
      });
      message('정온시설을 기기에 저장했습니다. 전송 상태를 확인하세요.');
      await refreshQueue();
      await sync();
    } catch (e) {
      if (mounted) message(e);
    } finally {
      reviewing = false;
    }
  }

  Future<void> addPoint() async {
    try {
      final p = await gps();
      if (!mounted) return;
      final name = await ask(context, '추가지점 이름');
      if (name == null || name.trim().isEmpty) return;
      final point = {
        'id': const Uuid().v4(),
        'project_id': pid,
        'created_by': uid,
        'name': name.trim(),
        'address': '',
        'latitude': p.latitude,
        'longitude': p.longitude,
        'is_extra': true,
      };
      await local.enqueue(uid, 'point', point);
      if (mounted) {
        setState(() {
          points.add(point);
          openSurveyPoint(point);
          position = p;
        });
      }
      await refreshQueue();
      await sync();
    } catch (e) {
      message(e);
    }
  }

  Future<void> capture() async {
    final point = selected;
    if (point == null) return;
    final surveyYear = year, surveyQuarter = quarter;
    setState(() => busy = true);
    try {
      final startFix = await gps();
      final history = periodPhotos(
        previous: true,
      ).where((p) => prior(p, point['id'], surveyYear, surveyQuarter)).toList();
      if (!mounted) return;
      final shot = await Navigator.push<CaptureResult>(
        context,
        MaterialPageRoute(
          builder: (_) => CaptureScreen(
            initialFix: startFix,
            previous: history.lastOrNull,
            surveyYear: surveyYear,
            surveyQuarter: surveyQuarter,
          ),
        ),
      );
      if (shot == null) return;
      final id = const Uuid().v4(),
          file = await local.keepPhoto(shot.path, id),
          bytes = await File(file).readAsBytes(),
          p = shot.position;
      final data = {
        'id': id,
        'project_id': pid,
        'point_id': point['id'],
        'created_by': uid,
        'captured_at': shot.at.toUtc().toIso8601String(),
        'year': surveyYear,
        'quarter': surveyQuarter,
        'latitude': p.latitude,
        'longitude': p.longitude,
        'accuracy_m': p.accuracy,
        'gps_at': p.timestamp.toUtc().toIso8601String(),
        'is_mocked': p.isMocked,
        'distance_m': Geolocator.distanceBetween(
          p.latitude,
          p.longitude,
          (point['latitude'] as num).toDouble(),
          (point['longitude'] as num).toDouble(),
        ),
        'sha256': sha256.convert(bytes).toString(),
        'storage_path': '$pid/$uid/$id.jpg',
        if (shot.bearing != null) 'bearing_deg': shot.bearing,
        'note': shot.note,
        'source': 'camera',
        'time_source': 'device',
        'timezone_assumed': false,
        'content_type': 'image/jpeg',
        'original_name': '$id.jpg',
      };
      await local.enqueue(uid, 'photo', data, file: file);
      await File(shot.path).delete();
      await refreshQueue();
      message('$surveyYear년 $surveyQuarter분기에 촬영 사진을 저장했습니다.');
    } catch (e) {
      message(e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
    await sync();
  }

  bool recoveringPicker = false;
  Future<void> captureEcology() async {
    final y = year, q = quarter;
    setState(() => busy = true);
    try {
      final firstFix = await gps();
      if (!mounted) return;
      await Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => CaptureScreen(
            initialFix: firstFix,
            surveyYear: y,
            surveyQuarter: q,
            onShot: (shot) async {
              final id = const Uuid().v4(),
                  file = await local.keepPhoto(shot.path, id),
                  bytes = await File(file).readAsBytes(),
                  p = shot.position;
              await local.enqueue(uid, 'photo', {
                'id': id,
                'project_id': pid,
                'point_id': null,
                'kind': 'ecology',
                'category': '동·식물상',
                'created_by': uid,
                'captured_at': shot.at.toUtc().toIso8601String(),
                'year': y,
                'quarter': q,
                'latitude': p.latitude,
                'longitude': p.longitude,
                'accuracy_m': p.accuracy,
                'gps_at': p.timestamp.toUtc().toIso8601String(),
                'is_mocked': p.isMocked,
                'distance_m': null,
                'sha256': sha256.convert(bytes).toString(),
                'storage_path': '$pid/$uid/$id.jpg',
                if (shot.bearing != null) 'bearing_deg': shot.bearing,
                'note': shot.note,
                'source': 'camera',
                'time_source': 'device',
                'timezone_assumed': false,
                'content_type': 'image/jpeg',
                'original_name': '$id.jpg',
              }, file: file);
              await File(shot.path).delete();
              await refreshQueue();
            },
          ),
        ),
      );
    } catch (e) {
      message(e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
    await sync();
  }

  Future<void> recoverPicker() async {
    if (recoveringPicker || busy) return;
    recoveringPicker = true;
    try {
      final prefs = await SharedPreferences.getInstance(),
          raw = prefs.getString('picker-context-$uid');
      if (raw == null) return;
      final contextData = jsonDecode(raw);
      if (contextData['project_id'] != pid) return;
      final recovered = await gallery.ImagePicker().retrieveLostData();
      if (recovered.files?.isNotEmpty == true) {
        await prefs.remove('picker-context-$uid');
        final point = contextData['ecology'] == true
            ? <String, dynamic>{'id': null, 'name': '동·식물상'}
            : points
                  .where((p) => p['id'] == contextData['point_id'])
                  .firstOrNull;
        if (point != null && mounted) {
          setState(() => busy = true);
          try {
            await reviewImports(
              recovered.files!,
              point,
              contextData['year'],
              contextData['quarter'],
            );
          } finally {
            if (mounted) setState(() => busy = false);
          }
          await sync();
        }
      }
    } catch (e) {
      message('사진 선택 복구 확인: $e');
    } finally {
      recoveringPicker = false;
    }
  }

  Future<void> importPhotos() async {
    final point = ecology
        ? <String, dynamic>{'id': null, 'name': '동·식물상'}
        : selected;
    if (point == null) return;
    final y = year, q = quarter;
    setState(() => busy = true);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      'picker-context-$uid',
      jsonEncode({
        'project_id': pid,
        'point_id': point['id'],
        'ecology': ecology,
        'year': y,
        'quarter': q,
      }),
    );
    try {
      final files = await gallery.ImagePicker().pickMultiImage(
        requestFullMetadata: true,
      );
      await prefs.remove('picker-context-$uid');
      if (files.isNotEmpty) await reviewImports(files, point, y, q);
    } catch (e) {
      message(e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
    await sync();
  }

  Future<void> reviewImports(
    List<gallery.XFile> files,
    Map<String, dynamic> point,
    int y,
    int q,
  ) async {
    if (files.length > 50) throw Exception('사진은 한 번에 50장 이하로 선택하세요.');
    final items = <Map<String, dynamic>>[];
    final errors = <String>[];
    for (final f in files) {
      try {
        final bytes = await f.readAsBytes();
        if (bytes.length > 25 * 1024 * 1024) throw Exception('원본 25MB 초과');
        final mime = photoMime(bytes), meta = await readPhotoMetadata(bytes);
        items.add({
          ...meta,
          'path': f.path,
          'name': f.name,
          'content_type': mime,
          'sha256': sha256.convert(bytes).toString(),
        });
      } catch (e) {
        errors.add('${f.name}: $e');
      }
    }
    if (items.isEmpty) throw Exception(errors.join('\n'));
    if (!mounted) return;
    final accepted = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialog) => AlertDialog(
          title: Text('$y년 $q분기 · ${point['name']}'),
          content: SizedBox(
            width: 400,
            height: 380,
            child: ListView(
              children: [
                const Text(
                  '사진의 원래 촬영일시를 표시합니다. 정보가 없으면 직접 입력하거나 미확인으로 보관할 수 있습니다. 현재 GPS는 과거 사진에 붙이지 않습니다.',
                ),
                ...items.map(
                  (p) => ListTile(
                    leading: Image.file(
                      File(p['path']),
                      width: 48,
                      height: 48,
                      cacheWidth: 100,
                      fit: BoxFit.cover,
                    ),
                    title: Text(
                      p['name'],
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    subtitle: Text(photoTime(p)),
                    trailing: const Icon(Icons.edit_calendar),
                    onTap: () async {
                      final original =
                          DateTime.tryParse(
                            p['captured_at'] ?? '',
                          )?.toLocal() ??
                          DateTime.now();
                      final day = await showDatePicker(
                        context: ctx,
                        initialDate: original,
                        firstDate: DateTime(1990),
                        lastDate: DateTime.now(),
                      );
                      if (day == null || !ctx.mounted) return;
                      final time = await showTimePicker(
                        context: ctx,
                        initialTime: TimeOfDay.fromDateTime(original),
                      );
                      if (time == null) return;
                      setDialog(() {
                        p['captured_at'] = DateTime(
                          day.year,
                          day.month,
                          day.day,
                          time.hour,
                          time.minute,
                        ).toUtc().toIso8601String();
                        p['time_source'] = 'manual';
                        p['timezone_assumed'] = false;
                      });
                    },
                  ),
                ),
                if (errors.isNotEmpty) Text('제외된 파일:\n${errors.join('\n')}'),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('취소'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, true),
              child: Text('${items.length}장 업로드 대기열에 저장'),
            ),
          ],
        ),
      ),
    );
    if (accepted != true) return;
    var count = 0, duplicates = 0;
    for (final item in items) {
      final allQueued = await local.pending(uid);
      final exists =
          photos.any(
            (p) =>
                p['point_id'] == point['id'] &&
                p['year'] == y &&
                p['quarter'] == q &&
                p['sha256'] == item['sha256'],
          ) ||
          allQueued.any((row) {
            if (row['kind'] != 'photo') return false;
            final p = jsonDecode(row['payload'] as String);
            return p['project_id'] == pid &&
                p['point_id'] == point['id'] &&
                p['year'] == y &&
                p['quarter'] == q &&
                p['sha256'] == item['sha256'];
          });
      if (exists) {
        duplicates++;
        continue;
      }
      final id = const Uuid().v4(),
          ext = item['content_type'] == 'image/png' ? 'png' : 'jpg',
          file = await local.keepPhoto(item['path'], id, extension: ext);
      final lat = item['latitude'], lon = item['longitude'];
      final data = {
        'id': id,
        'project_id': pid,
        'point_id': point['id'],
        'kind': point['id'] == null ? 'ecology' : 'measurement',
        if (point['id'] == null) 'category': '동·식물상',
        'created_by': uid,
        'year': y,
        'quarter': q,
        'captured_at': item['captured_at'],
        'latitude': lat,
        'longitude': lon,
        'accuracy_m': null,
        'distance_m': point['id'] == null || lat == null || lon == null
            ? null
            : Geolocator.distanceBetween(
                lat,
                lon,
                (point['latitude'] as num).toDouble(),
                (point['longitude'] as num).toDouble(),
              ),
        'gps_at': null,
        'is_mocked': null,
        'sha256': item['sha256'],
        'storage_path': '$pid/$uid/$id.$ext',
        'note': '',
        'source': 'import',
        'time_source': item['time_source'],
        'timezone_assumed': item['timezone_assumed'],
        'content_type': item['content_type'],
        'original_name': item['name'],
      };
      await local.enqueue(uid, 'photo', data, file: file);
      count++;
    }
    await refreshQueue();
    message(
      '$y년 $q분기에 $count장 저장${duplicates > 0 ? ' · 중복 $duplicates장 제외' : ''}',
    );
  }

  List<Map<String, dynamic>> periodPhotos({
    bool selectedOnly = false,
    bool previous = false,
  }) {
    final y = previous && quarter == 1 ? year - 1 : year,
        q = previous ? (quarter == 1 ? 4 : quarter - 1) : quarter;
    final result = <String, Map<String, dynamic>>{};
    for (final p in photos) {
      if (p['year'] == y && p['quarter'] == q) result[p['id']] = p;
    }
    for (final row in queue.where((r) => r['kind'] == 'photo')) {
      final p = Map<String, dynamic>.from(jsonDecode(row['payload'] as String));
      if (p['year'] == y && p['quarter'] == q) {
        result.putIfAbsent(
          p['id'],
          () => {
            ...p,
            'local_file': row['file'],
            'pending': true,
            'queue_error': row['error'],
            'uploaded_at': row['created'],
          },
        );
      }
    }
    final list = result.values
        .where(
          (p) =>
              p['kind'] == 'ecology' ||
              points.any((pt) => pt['id'] == p['point_id']),
        )
        .where(
          (p) =>
              !selectedOnly ||
              (ecology
                  ? p['kind'] == 'ecology'
                  : p['kind'] != 'ecology' &&
                        (selected == null || p['point_id'] == selected!['id'])),
        )
        .toList();
    list.sort(
      (a, b) =>
          (a['uploaded_at']?.toString() ?? a['captured_at']?.toString() ?? '')
              .compareTo(
                b['uploaded_at']?.toString() ??
                    b['captured_at']?.toString() ??
                    '',
              ),
    );
    return list;
  }

  Future<void> report(String format) async {
    try {
      await load(requireOnline: true);
    } catch (e) {
      message('보고서 작성 전에 최신 삭제 상태를 확인할 수 없습니다. 인터넷 연결을 확인하세요.');
      return;
    }
    if (busy) return;
    final list = periodPhotos();
    if (list.isEmpty) {
      message('선택한 분기에 사진이 없습니다.');
      return;
    }
    final prefs = await SharedPreferences.getInstance();
    if (!mounted) return;
    final titleInput = TextEditingController(
      text: prefs.getString('report-title-$pid') ?? widget.project['name'],
    );
    final periodInput = TextEditingController(
      text:
          prefs.getString('report-period-$pid-$year-$quarter') ??
          '$year년 $quarter분기(00.00~00.00)',
    );
    final specialInput = TextEditingController(
      text: prefs.getString('report-note-$pid-$year-$quarter') ?? '',
    );
    final accepted = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('발주처 보고서'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: titleInput,
              decoration: const InputDecoration(labelText: '사업명'),
            ),
            TextField(
              controller: periodInput,
              decoration: const InputDecoration(
                labelText: '점검일시',
                hintText: '2026.12.00~2026.12.00',
              ),
            ),
            TextField(
              controller: specialInput,
              maxLines: 1,
              maxLength: 40,
              decoration: const InputDecoration(
                labelText: '점검결과 · 특이사항 (한 줄)',
                hintText: '금회 A-1 지점 변경',
              ),
            ),
            const SizedBox(height: 12),
            const Text('분야별 업로드 순서로 4장씩 채웁니다. 다음 화면에서 점검위치도를 확인하세요.'),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('취소'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('점검위치도 확인'),
          ),
        ],
      ),
    );
    if (accepted != true) return;
    final title = titleInput.text.trim(), period = periodInput.text.trim();
    if (title.isEmpty || period.isEmpty) {
      message('사업명과 점검일시를 입력하세요.');
      return;
    }
    await prefs.setString(
      'report-note-$pid-$year-$quarter',
      specialInput.text.trim(),
    );
    await prefs.setString('report-title-$pid', title);
    await prefs.setString('report-period-$pid-$year-$quarter', period);
    if (!mounted) return;
    final ecologyMapPoints = list
        .where(
          (p) =>
              p['kind'] == 'ecology' &&
              p['latitude'] != null &&
              p['longitude'] != null,
        )
        .indexed
        .map(
          (e) => <String, dynamic>{
            'id': e.$2['id'],
            'name': 'E-${e.$1 + 1}',
            'latitude': e.$2['latitude'],
            'longitude': e.$2['longitude'],
            'ecology': true,
          },
        )
        .toList();
    final locationMap = await Navigator.push<Uint8List>(
      context,
      MaterialPageRoute(
        builder: (_) => LocationReportScreen(
          points: [...points, ...ecologyMapPoints],
          layers: layers,
        ),
      ),
    );
    if (locationMap == null) return;
    if (!mounted) return;
    setState(() => busy = true);
    final y = year, q = quarter;
    try {
      final data = <ReportPhoto>[];
      for (final p in list) {
        final bytes = p['local_file'] != null
            ? await File(p['local_file']).readAsBytes()
            : await sb.storage.from('originals').download(p['storage_path']);
        data.add(
          ReportPhoto({
            ...p,
            'point': points.where((x) => x['id'] == p['point_id']).firstOrNull,
          }, bytes),
        );
      }
      final options = ClientReportOptions(
        title: title,
        period: period,
        categories: points.map(pointCategory).toSet().toList(),
        specialNote: specialInput.text.trim(),
        locationMap: locationMap,
      );
      final bytes = format == 'hwpx'
          ? await clientReportHwpx(y, q, data, options)
          : await clientReportPdf(y, q, data, options);
      final dir = await getTemporaryDirectory(),
          name =
              '현장조사_${y}_$q분기_${DateTime.now().millisecondsSinceEpoch}.$format',
          file = File(path.join(dir.path, name));
      await file.writeAsBytes(bytes);
      await SharePlus.instance.share(
        ShareParams(
          files: [
            XFile(
              file.path,
              mimeType: format == 'hwpx'
                  ? 'application/hwp+zip'
                  : 'application/pdf',
            ),
          ],
          title: '$y년 $q분기 현장조사 결과보고',
        ),
      );
    } catch (e) {
      message('보고서 생성 실패: $e');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final visible = points.where((p) => visibleSurveyPoint(p, tab, viewpointsOnly)).toList();
    final selectedPointId = selected?['id'];
    final ids = visible.map((p) => p['id']).toSet();
    final shots = periodPhotos()
        .where(
          (p) =>
              tab == 3 ? p['kind'] == 'ecology' : ids.contains(p['point_id']),
        )
        .toList();
    final done = shots.map((p) => p['point_id']).toSet();
    final missing = visible.where((p) => !done.contains(p['id'])).toList();
    final filtered = periodPhotos(
      selectedOnly: true,
    ).where((p) => tab == 3 || ids.contains(p['point_id'])).toList();
    final ecologyPoints = periodPhotos()
        .where(
          (p) =>
              p['kind'] == 'ecology' &&
              p['latitude'] != null &&
              p['longitude'] != null,
        )
        .indexed
        .map(
          (e) => <String, dynamic>{
            'id': 'ecology-${e.$2['id']}',
            'name': 'E-${e.$1 + 1}',
            'address': photoTime(e.$2),
            'latitude': e.$2['latitude'],
            'longitude': e.$2['longitude'],
            'ecology': true,
            'pending': e.$2['pending'] == true,
          },
        )
        .toList();
    return Scaffold(
      appBar: AppBar(
        title: Text(
          widget.project['name'],
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
        actions: [
          IconButton(
            onPressed: busy ? null : load,
            icon: const Icon(Icons.refresh),
          ),
          PopupMenuButton<String>(
            enabled: !busy,
            onSelected: report,
            itemBuilder: (_) => [
              PopupMenuItem(
                value: 'hwpx',
                child: Text('$year년 $quarter분기 전체 HWPX 보고서'),
              ),
              PopupMenuItem(
                value: 'pdf',
                child: Text('$year년 $quarter분기 전체 PDF 보고서'),
              ),
            ],
            icon: const Icon(Icons.description_outlined),
          ),
        ],
      ),
      bottomNavigationBar: BottomNavigationBar(
        type: BottomNavigationBarType.fixed,
        currentIndex: tab,
        selectedItemColor: const Color(0xff16736b),
        unselectedItemColor: Colors.blueGrey,
        onTap: (v) {
          if (!busy) {
            setState(() {
              tab = v;
              ecology = v == 3;
              if (selected != null && !visibleSurveyPoint(selected!, v, viewpointsOnly)) {
                selected = null;
              }
              picking = false;
              if (v == 2) {
                follow = false;
                unawaited(fetchCandidates());
              }
            });
          }
        },
        items: const [
          BottomNavigationBarItem(icon: Icon(Icons.map), label: '지도'),
          BottomNavigationBarItem(icon: Icon(Icons.place), label: '측정지점'),
          BottomNavigationBarItem(icon: Icon(Icons.home), label: '정온시설'),
          BottomNavigationBarItem(icon: Icon(Icons.eco), label: '동식물상'),
          BottomNavigationBarItem(icon: Icon(Icons.checklist), label: '조사현황'),
        ],
      ),
      body: SafeArea(
        top: false,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      position == null
                          ? status
                          : '${follow ? '내 위치 따라가는 중' : '위치 추적 중'} · 정확도 ${position!.accuracy.toStringAsFixed(1)}m',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  TextButton(
                    onPressed: busy ? null : sync,
                    child: Text('대기 ${queue.length}건 ↻'),
                  ),
                ],
              ),
            ),
            Expanded(
              flex: tab == 0 ? 10 : 3,
              child: KakaoSurveyMap(
                projectScope: pid,
                candidates: tab == 2 && showBuildings ? candidates : const [],
                arrows: !showPins
                    ? const []
                    : [
                        for (final p in shots)
                          if (p['bearing_deg'] != null)
                            {
                              'lat': p['latitude'],
                              'lng': p['longitude'],
                              'b': p['bearing_deg'],
                            },
                      ],
                points: !showPins
                    ? const []
                    : tab == 3
                    ? ecologyPoints
                    : visible,
                layers: layers,
                enabled: enabled,
                position: position,
                follow: follow,
                picking: picking,
                onReview: review,
                selectedId: selected?['id'],
                onSelect: (id) {
                  if (busy) return;
                  setState(() {
                    if (id.startsWith('ecology-')) {
                      tab = 3;
                      ecology = true;
                    } else {
                      ecology = false;
                      selected = visible
                          .where((p) => p['id'] == id)
                          .firstOrNull;
                      if (selected != null) openSurveyPoint(selected!);
                    }
                  });
                },
                onPan: () => setState(() => follow = false),
              ),
            ),
            Expanded(
              flex: tab == 0 ? 2 : 4,
              child: ListView(
                key: ValueKey(tab),
                padding: const EdgeInsets.fromLTRB(12, 4, 12, 16),
                children: [
                  if (tab == 1 && (viewpointsOnly || points.any((p) => p['category'] == '조망점')))
                    Align(
                      alignment: Alignment.centerLeft,
                      child: FilterChip(
                        label: Text("조망점만 보기 (${points.where((p) => p['category'] == '조망점').length})"),
                        selected: viewpointsOnly,
                        onSelected: busy ? null : (v) => setState(() {
                          viewpointsOnly = v;
                          if (v && selected?['category'] != '조망점') selected = null;
                          showPins = true;
                          picking = false;
                        }),
                      ),
                    ),
                  if (picking) const Text('지도에서 정온시설로 등록할 건물을 누르세요.'),
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: [
                        TextButton.icon(
                          onPressed: () async {
                            setState(() {
                              follow = true;
                              picking = false;
                            });
                            await startTracking();
                          },
                          icon: Icon(
                            follow ? Icons.gps_fixed : Icons.my_location,
                          ),
                          label: const Text('내 위치'),
                        ),
                        FilterChip(
                          label: Text(
                            tab == 2
                                ? '등록시설 표시'
                                : tab == 3
                                ? '촬영지 표시'
                                : tab == 1 && viewpointsOnly ? '조망점 표시' : '지점 표시',
                          ),
                          selected: showPins,
                          onSelected: (v) => setState(() => showPins = v),
                        ),
                        if (tab == 2)
                          FilterChip(
                            label: const Text('후보 건물'),
                            selected: showBuildings,
                            onSelected: (v) =>
                                setState(() => showBuildings = v),
                          ),
                        if (tab != 2 && tab != 3 && !(tab == 1 && viewpointsOnly))
                          TextButton.icon(
                            onPressed: busy ? null : addPoint,
                            icon: const Icon(Icons.add_location),
                            label: const Text('추가지점'),
                          ),
                        FilledButton(
                          onPressed: busy
                              ? null
                              : () => setState(() {
                                  picking = !picking;
                                  follow = false;
                                }),
                          child: Text(picking ? '선택 취소' : '로드뷰'),
                        ),
                        ...layers.map(
                          (l) => FilterChip(
                            label: Text(l['name']),
                            selected: enabled.contains(l['id']),
                            onSelected: (v) => setState(
                              () => v
                                  ? enabled.add(l['id'])
                                  : enabled.remove(l['id']),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (tab == 2) ...[
                    ExpansionTile(
                      title: Text(facilityInfo),
                      children: [
                        SizedBox(
                          height: 240,
                          child: ListView.builder(
                            itemCount: candidates.length,
                            itemBuilder: (_, i) => facilityRow(candidates[i]),
                          ),
                        ),
                      ],
                    ),
                  ],
                  if (tab == 4) ...[
                    Text(
                      '$year년 $quarter분기 · 사진 등록 ${visible.length - missing.length}/${visible.length} · 미촬영 ${missing.length}',
                    ),
                    for (final p in missing)
                      ListTile(
                        title: Text(p['name']),
                        trailing: const Icon(Icons.camera_alt),
                        onTap: () => setState(() {
                          openSurveyPoint(p);
                        }),
                      ),
                  ] else if (tab != 0) ...[
                    if (!ecology)
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                        child: DropdownButton<String>(
                          isExpanded: true,
                          value: ids.contains(selectedPointId) ? selectedPointId : null,
                          hint: const Text('지도에서 지점을 누르거나 여기서 선택'),
                          items: visible
                              .map(
                                (p) => DropdownMenuItem<String>(
                                  value: p['id'],
                                  child: Text(
                                    '${p['category'] == '조망점' ? '조망점 · ' : ''}${p['name']} · ${p['address']}',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                              )
                              .toList(),
                          onChanged: busy
                              ? null
                              : (id) => setState(
                                  () => selected = points.firstWhere(
                                    (p) => p['id'] == id,
                                  ),
                                ),
                        ),
                      ),
                    if (!ecology && selected != null)
                      Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 12,
                          vertical: 4,
                        ),
                        child: Row(
                          children: [
                            Expanded(
                              child: Text(
                                selected!['category'] == '조망점' && (selected!['address'] ?? '').toString().isEmpty
                                    ? '조망점 · ${selected!['latitude']}, ${selected!['longitude']}'
                                    : selected!['address'] ?? '',
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                            TextButton.icon(
                              onPressed: () => launchUrl(
                                Uri.parse(
                                  'https://map.kakao.com/link/to/${Uri.encodeComponent(selected!['name'])},${selected!['latitude']},${selected!['longitude']}',
                                ),
                                mode: LaunchMode.externalApplication,
                              ),
                              icon: const Icon(Icons.directions),
                              label: const Text('길찾기'),
                            ),
                          ],
                        ),
                      ),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        IconButton(
                          onPressed: busy || year <= 2020
                              ? null
                              : () => setState(() => year--),
                          icon: const Icon(Icons.chevron_left),
                        ),
                        Text('$year년'),
                        IconButton(
                          onPressed: busy || year >= 2200
                              ? null
                              : () => setState(() => year++),
                          icon: const Icon(Icons.chevron_right),
                        ),
                        DropdownButton<int>(
                          value: quarter,
                          items: List.generate(
                            4,
                            (i) => DropdownMenuItem(
                              value: i + 1,
                              child: Text('${i + 1}분기'),
                            ),
                          ),
                          onChanged: busy
                              ? null
                              : (q) => setState(() => quarter = q!),
                        ),
                        Text(' · ${filtered.length}장'),
                      ],
                    ),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      child: Row(
                        children: [
                          Expanded(
                            child: FilledButton.icon(
                              style: FilledButton.styleFrom(
                                minimumSize: const Size(0, 52),
                              ),
                              onPressed: (!ecology && selected == null) || busy
                                  ? null
                                  : ecology
                                  ? captureEcology
                                  : capture,
                              icon: const Icon(Icons.camera_alt),
                              label: const Text('사진 촬영', maxLines: 1),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: OutlinedButton.icon(
                              style: OutlinedButton.styleFrom(
                                minimumSize: const Size(0, 52),
                              ),
                              onPressed: (!ecology && selected == null) || busy
                                  ? null
                                  : importPhotos,
                              icon: const Icon(Icons.photo_library_outlined),
                              label: const Text('사진 추가', maxLines: 1),
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (busy) const LinearProgressIndicator(),
                    if (ecology)
                      const Padding(
                        padding: EdgeInsets.all(12),
                        child: Text('지점 등록 없이 연속 촬영 · 사진마다 촬영 위치 저장'),
                      ),
                    if (!ecology && selected == null)
                      const Padding(
                        padding: EdgeInsets.all(12),
                        child: Text('촬영할 지점을 먼저 선택하세요.'),
                      ),
                    filtered.isEmpty
                        ? Padding(
                            padding: const EdgeInsets.all(20),
                            child: Center(
                              child: Text('$year년 $quarter분기 사진이 없습니다.'),
                            ),
                          )
                        : ListView.builder(
                            shrinkWrap: true,
                            physics: const NeverScrollableScrollPhysics(),
                            itemCount: filtered.length,
                            itemBuilder: (ctx, i) {
                              final p = filtered[i],
                                  point = points
                                      .where((x) => x['id'] == p['point_id'])
                                      .firstOrNull;
                              return SurveyPhotoTile(
                                key: ValueKey('${p['id']}-${p['pending']}'),
                                photo: p,
                                onDelete:
                                    isAdmin ||
                                        p['created_by'] == uid ||
                                        p['pending'] == true
                                    ? () => deleteResource('photos', p)
                                    : null,
                                pointName: p['kind'] == 'ecology'
                                    ? '동·식물상'
                                    : point?['name'] ?? '지점',
                              );
                            },
                          ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class SurveyPhotoTile extends StatefulWidget {
  const SurveyPhotoTile({
    super.key,
    required this.photo,
    required this.pointName,
    this.onDelete,
  });
  final Map<String, dynamic> photo;
  final String pointName;
  final VoidCallback? onDelete;
  @override
  State<SurveyPhotoTile> createState() => _SurveyPhotoTileState();
}

class _SurveyPhotoTileState extends State<SurveyPhotoTile> {
  late Future<Uint8List> bytes;
  @override
  void initState() {
    super.initState();
    bytes = widget.photo['local_file'] != null
        ? File(widget.photo['local_file']).readAsBytes()
        : sb.storage.from('originals').download(widget.photo['storage_path']);
  }

  @override
  Widget build(BuildContext context) {
    final p = widget.photo;
    return ListTile(
      isThreeLine: true,
      trailing: widget.onDelete == null
          ? null
          : IconButton(
              tooltip: '사진 삭제',
              icon: const Icon(Icons.delete_outline),
              onPressed: widget.onDelete,
            ),
      leading: SizedBox(
        width: 64,
        height: 64,
        child: FutureBuilder<Uint8List>(
          future: bytes,
          builder: (c, s) => s.hasData
              ? Image.memory(s.data!, cacheWidth: 160, fit: BoxFit.cover)
              : Icon(
                  s.hasError
                      ? Icons.broken_image_outlined
                      : Icons.photo_outlined,
                ),
        ),
      ),
      title: Text(
        '${widget.pointName} · ${photoSource(p)} · ${bearingText(p['bearing_deg'])}',
      ),
      subtitle: Text(
        '${photoTime(p)}\n지점 이격 ${meters(p['distance_m'])}${p['pending'] == true ? ' · 전송 대기' : ''}${p['queue_error'] != null ? ' · 전송 오류' : ''}',
      ),
      onTap: () async {
        try {
          final data = await bytes;
          if (context.mounted) {
            showDialog(
              context: context,
              builder: (c) => Dialog(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Padding(
                      padding: const EdgeInsets.all(12),
                      child: Text('${widget.pointName}\n${photoTime(p)}'),
                    ),
                    Flexible(
                      child: InteractiveViewer(child: Image.memory(data)),
                    ),
                  ],
                ),
              ),
            );
          }
        } catch (e) {
          if (context.mounted) {
            ScaffoldMessenger.of(
              context,
            ).showSnackBar(SnackBar(content: Text('사진 조회 실패: $e')));
          }
        }
      },
    );
  }
}
