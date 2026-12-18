bool isSurveyFacility(Map p) =>
    p['category'] != '조망점' &&
    (p['category'] == '정온시설' ||
        p['name'].toString().startsWith('정온시설 ·') ||
        (p['is_extra'] == true &&
            RegExp(r'^R-\d+\b').hasMatch(p['name'].toString())));

bool visibleSurveyPoint(Map p, int tab, bool viewpointsOnly) {
  if (tab == 0 || tab == 4) return true;
  if (tab == 3) return false;
  if (tab == 2) return isSurveyFacility(p);
  return !isSurveyFacility(p) && (!viewpointsOnly || p['category'] == '조망점');
}
