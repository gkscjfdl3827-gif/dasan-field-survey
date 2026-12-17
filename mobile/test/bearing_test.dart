import 'package:flutter_test/flutter_test.dart';
import 'package:field_survey/main.dart';

void main() {
  test('north wrap and unknown', () {
    expect(turn(1, 359), 2);
    expect(turn(359, 1), -2);
    expect(bearingText(null), '방향 미확인');
    expect(bearingText(359), '북 359°');
  });
  test('previous quarter across years', () {
    expect(
      prior({'point_id': 'a', 'year': 2025, 'quarter': 4}, 'a', 2026, 1),
      true,
    );
    expect(
      prior({'point_id': 'b', 'year': 2025, 'quarter': 4}, 'a', 2026, 1),
      false,
    );
  });
}
