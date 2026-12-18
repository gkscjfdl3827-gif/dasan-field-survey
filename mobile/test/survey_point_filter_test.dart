import 'package:flutter_test/flutter_test.dart';
import 'package:field_survey/survey_point_filter.dart';

void main() {
  const vp = {'category':'조망점','name':'R-1','is_extra':true};
  const facility = {'category':'정온시설','name':'Q-1'};
  const air = {'category':'대기질','name':'A-1'};
  test('web viewpoints retain their category and filter independently', () {
    expect(isSurveyFacility(vp), isFalse);
    expect(visibleSurveyPoint(vp,1,true), isTrue);
    expect(visibleSurveyPoint(air,1,true), isFalse);
    expect(visibleSurveyPoint(air,1,false), isTrue);
    expect(visibleSurveyPoint(facility,1,false), isFalse);
    expect(visibleSurveyPoint(facility,2,true), isTrue);
    expect(isSurveyFacility({'name':'R-7','is_extra':true}), isTrue);
  });
  test('overview and progress include all three groups, ecology stays separate', () {
    for (final p in [vp,facility,air]) {
      expect(visibleSurveyPoint(p,0,true),isTrue);
      expect(visibleSurveyPoint(p,4,true),isTrue);
      expect(visibleSurveyPoint(p,3,false),isFalse);
    }
  });
}
