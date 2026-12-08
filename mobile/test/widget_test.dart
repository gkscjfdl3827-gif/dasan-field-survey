import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:field_survey/main.dart';

void main() {
  testWidgets('Unconfigured APK asks for public project settings', (
    tester,
  ) async {
    await tester.pumpWidget(const MaterialApp(home: Setup()));
    expect(find.text('환경 현장조사 · 최초 연결'), findsOneWidget);
    expect(find.text('Publishable key (공개 키)'), findsOneWidget);
  });
}
