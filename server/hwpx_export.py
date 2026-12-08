"""Photo report exporter. Requires python-hwpx==7.1.0 and Pillow."""
import json
import sys
from datetime import datetime, timezone, timedelta
from pathlib import Path
from hwpx import HwpxDocument
from PIL import Image, ImageOps

def main(source, output):
    d = json.loads(Path(source).read_text(encoding='utf-8'))
    doc = HwpxDocument.new()
    title = doc.styles.ensure_run(size=18, font='맑은 고딕')
    body = doc.styles.ensure_run(size=10, font='맑은 고딕')
    def para(text, heading=False):
        doc.add_paragraph(str(text), char_pr_id_ref=title if heading else body)
    para(f"{d['year']}년 {d['quarter']}분기 현장조사 결과보고", True)
    para(f"사업명: {d['project']['name']}")
    para(f"등록 지점: {len(d['points'])}개 / 사진: {len(d['photos'])}장")
    para('현장사진 기록 보고서 / 촬영일시: 대한민국 표준시(KST)')
    for p in d['photos']:
        para(p.get('point', {}).get('name', '지점'), True)
        when = datetime.fromisoformat(p['captured_at'].replace('Z', '+00:00')).astimezone(timezone(timedelta(hours=9))) if p.get('captured_at') else None
        time_label = when.strftime('%Y-%m-%d %H:%M:%S') if when else '정보 없음'
        para(f"촬영일시: {time_label}{' (EXIF·한국시간 가정)' if p.get('timezone_assumed') else ''} / 촬영자: {p['created_by']}")
        para('구분: ' + ('과거 사진 업로드' if p.get('source') == 'import' else '앱 카메라 촬영') + (' / 촬영일시 직접 입력' if p.get('time_source') == 'manual' else ''))
        para(f"주소: {p.get('point', {}).get('address', '')}")
        accuracy = f"{p['accuracy_m']:.1f}m" if p.get('accuracy_m') is not None else '정보 없음'
        distance = f"{p['distance_m']:.1f}m" if p.get('distance_m') is not None else '정보 없음'
        para(f"GPS: {p.get('latitude') if p.get('latitude') is not None else '정보 없음'}, {p.get('longitude') if p.get('longitude') is not None else '정보 없음'} / 정확도: {accuracy} / 지점 이격: {distance}")
        with Image.open(p['image']) as original:
            image = ImageOps.exif_transpose(original)
            w, h = image.size
            from io import BytesIO
            normalized = BytesIO()
            image.convert('RGB').save(normalized, format='JPEG', quality=92)
        width = min(160, 105*w/h)
        doc.add_picture(normalized.getvalue(), 'jpg', width_mm=width, height_mm=width*h/w, alignment='CENTER')
        para(f"특이사항: {p.get('note') or '없음'}")
        para(f"SHA-256: {p['sha256']}")
    doc.save(output)

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
