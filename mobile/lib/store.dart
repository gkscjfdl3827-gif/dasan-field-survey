import 'dart:convert';
import 'dart:io';
import 'package:crypto/crypto.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:sqflite/sqflite.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class LocalStore {
  late Database db;
  bool syncing = false;
  Future<void> open() async {
    db = await openDatabase(
      p.join(await getDatabasesPath(), 'field.db'),
      version: 1,
      onCreate: (d, v) async {
        await d.execute(
          'CREATE TABLE cache(owner TEXT, key TEXT, payload TEXT, PRIMARY KEY(owner,key))',
        );
        await d.execute(
          'CREATE TABLE queue(id TEXT PRIMARY KEY, owner TEXT, kind TEXT, payload TEXT, file TEXT, error TEXT, created TEXT)',
        );
      },
    );
  }

  Future<void> cache(String owner, String key, Object data) async {
    await db.insert('cache', {
      'owner': owner,
      'key': key,
      'payload': jsonEncode(data),
    }, conflictAlgorithm: ConflictAlgorithm.replace);
  }

  Future<dynamic> read(String owner, String key) async {
    final r = await db.query(
      'cache',
      where: 'owner=? AND key=?',
      whereArgs: [owner, key],
    );
    return r.isEmpty ? null : jsonDecode(r.first['payload'] as String);
  }

  Future<List<Map<String, Object?>>> pending(String owner) => db.query(
    'queue',
    where: 'owner=?',
    whereArgs: [owner],
    orderBy: 'created',
  );
  Future<void> enqueue(
    String owner,
    String kind,
    Map<String, dynamic> data, {
    String? file,
  }) async {
    await db.insert('queue', {
      'id': data['id'],
      'owner': owner,
      'kind': kind,
      'payload': jsonEncode(data),
      'file': file,
      'created': DateTime.now().toUtc().toIso8601String(),
    });
  }

  Future<void> trashPending(
    String owner,
    String project,
    Map<String, Object?> item,
  ) async {
    if (syncing) throw StateError('전송 중입니다.');
    final key = 'trash-pending-$project';
    await db.transaction((tx) async {
      final cached = await tx.query(
        'cache',
        where: 'owner=? AND key=?',
        whereArgs: [owner, key],
      );
      final list = cached.isEmpty
          ? <dynamic>[]
          : jsonDecode(cached.first['payload'] as String) as List;
      list.removeWhere((r) => r['id'] == item['id']);
      list.add(item);
      await tx.insert('cache', {
        'owner': owner,
        'key': key,
        'payload': jsonEncode(list),
      }, conflictAlgorithm: ConflictAlgorithm.replace);
      await tx.delete(
        'queue',
        where: 'id=? AND owner=?',
        whereArgs: [item['id'], owner],
      );
    });
  }

  Future<void> restorePending(
    String owner,
    String project,
    Map<String, dynamic> item,
  ) async {
    if (syncing) throw StateError('전송 중입니다.');
    final key = 'trash-pending-$project';
    await db.transaction((tx) async {
      await tx.insert(
        'queue',
        Map<String, Object?>.from(item),
        conflictAlgorithm: ConflictAlgorithm.ignore,
      );
      final cached = await tx.query(
        'cache',
        where: 'owner=? AND key=?',
        whereArgs: [owner, key],
      );
      final list = cached.isEmpty
          ? <dynamic>[]
          : jsonDecode(cached.first['payload'] as String) as List;
      list.removeWhere((r) => r['id'] == item['id']);
      await tx.insert('cache', {
        'owner': owner,
        'key': key,
        'payload': jsonEncode(list),
      }, conflictAlgorithm: ConflictAlgorithm.replace);
    });
  }

  Future<void> cancelPending(String owner, String id) async {
    if (syncing) throw StateError('전송 중입니다. 잠시 후 다시 시도하세요.');
    await db.delete('queue', where: 'id=? AND owner=?', whereArgs: [id, owner]);
  }

  Future<String> keepPhoto(
    String source,
    String id, {
    String extension = 'jpg',
  }) async {
    final dir = Directory(
      p.join((await getApplicationSupportDirectory()).path, 'originals'),
    );
    await dir.create(recursive: true);
    final dest = p.join(dir.path, '$id.$extension');
    await File(source).copy(dest);
    return dest;
  }

  Future<String?> sync(SupabaseClient sb) async {
    if (syncing || sb.auth.currentUser == null) return null;
    syncing = true;
    String? error;
    try {
      final owner = sb.auth.currentUser!.id;
      for (final item in await pending(owner)) {
        if (sb.auth.currentUser?.id != owner) break;
        final data = Map<String, dynamic>.from(
          jsonDecode(item['payload'] as String),
        );
        try {
          if (item['kind'] == 'point') {
            final old = await sb
                .from('points')
                .select('id')
                .eq('id', data['id'])
                .maybeSingle();
            if (old == null) await sb.from('points').insert(data);
          } else {
            final bytes = await File(item['file'] as String).readAsBytes();
            if (sha256.convert(bytes).toString() != data['sha256']) {
              throw StateError('로컬 원본 해시 불일치');
            }
            final old = await sb
                .from('photos')
                .select('sha256')
                .eq('id', data['id'])
                .maybeSingle();
            if (old != null) {
              if (old['sha256'] != data['sha256']) {
                throw StateError('서버 원본 해시 불일치');
              }
            } else {
              try {
                await sb.storage
                    .from('originals')
                    .uploadBinary(
                      data['storage_path'],
                      bytes,
                      fileOptions: FileOptions(
                        contentType: data['content_type'] ?? 'image/jpeg',
                        upsert: false,
                      ),
                    );
              } on StorageException {
                final remote = await sb.storage
                    .from('originals')
                    .download(data['storage_path']);
                if (sha256.convert(remote).toString() != data['sha256']) {
                  rethrow;
                }
              }
              await sb.from('photos').insert(data);
            }
          }
          await db.delete(
            'queue',
            where: 'id=? AND owner=?',
            whereArgs: [item['id'], owner],
          );
          if (item['file'] != null) await File(item['file'] as String).delete();
        } catch (e) {
          error = e.toString();
          await db.update(
            'queue',
            {'error': error},
            where: 'id=?',
            whereArgs: [item['id']],
          );
          break;
        }
      }
    } finally {
      syncing = false;
    }
    return error;
  }
}
