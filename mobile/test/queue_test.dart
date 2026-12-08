import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:field_survey/store.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'Offline jobs survive database reopen and stay isolated per account',
    () async {
      sqfliteFfiInit();
      databaseFactory = databaseFactoryFfi;
      final dir = await Directory.systemTemp.createTemp('field-queue-');
      await databaseFactory.setDatabasesPath(dir.path);
      final first = LocalStore();
      await first.open();
      await first.cache('staff-a', 'projects', [
        {'id': 'p1'},
      ]);
      await first.enqueue('staff-a', 'point', {
        'id': 'point-1',
        'project_id': 'p1',
      });
      await first.enqueue('staff-a', 'photo', {
        'id': 'photo-1',
        'point_id': 'point-1',
        'project_id': 'p1',
      }, file: 'original.jpg');
      await first.db.close();
      final reopened = LocalStore();
      await reopened.open();
      expect((await reopened.pending('staff-a')).map((j) => j['id']), [
        'point-1',
        'photo-1',
      ]);
      expect(await reopened.pending('staff-b'), isEmpty);
      expect(await reopened.read('staff-b', 'projects'), isNull);
      expect((await reopened.read('staff-a', 'projects'))[0]['id'], 'p1');
      await reopened.db.close();
      await dir.delete(recursive: true);
    },
  );
}
