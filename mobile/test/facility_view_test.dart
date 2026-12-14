import 'package:flutter_test/flutter_test.dart';
import 'package:field_survey/facility_view.dart';

void main() {
  test('selected building is also the roadview target and upload point', () {
    const target = FacilitySite(37.123, 127.456);
    expect(target.link.path, '/link/roadview/37.123,127.456');
    final p = target.point(' Q-1 ');
    expect(p['name'], '정온시설 · Q-1');
    expect(p['is_extra'], true);
    expect(target.matches(p), true);
    expect(const FacilitySite(37.124, 127.456).matches(p), false);
    expect(const FacilitySite(double.nan, 127.456).valid, false);
    expect(const FacilitySite(37, 181).valid, false);
  });
}
