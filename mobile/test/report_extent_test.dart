import 'package:flutter_test/flutter_test.dart';
import 'package:field_survey/report_extent.dart';

void main() {
  test(
    'report excludes remote and countrywide boundaries from default selection',
    () {
      final points = [
        {'longitude': 127.12, 'latitude': 37.48},
        {'longitude': 127.13, 'latitude': 37.49},
      ];
      Map<String, dynamic> layer(List<List<num>> coords) => {
        'geojson': {
          'features': [
            {
              'geometry': {'coordinates': coords},
            },
          ],
        },
      };
      expect(
        layerNearSurvey(
          layer([
            [127.11, 37.47],
            [127.14, 37.50],
          ]),
          points,
        ),
        true,
      );
      expect(
        layerNearSurvey(
          layer([
            [127.74, 34.93],
            [127.78, 34.96],
          ]),
          points,
        ),
        false,
      );
      expect(
        layerNearSurvey(
          layer([
            [124, 32],
            [131, 39],
          ]),
          points,
        ),
        false,
      );
    },
  );
}
