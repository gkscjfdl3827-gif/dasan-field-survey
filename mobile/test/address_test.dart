import 'package:field_survey/main.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('road before parcel, missing address remains editable', () {
    final parcel = {'type': 'parcel', 'text': '지번'};
    expect(preferredAddress([parcel, {'type': 'road', 'text': '도로명'}]), '도로명');
    expect(preferredAddress([parcel]), '지번');
    expect(preferredAddress([]), '');
  });
}
