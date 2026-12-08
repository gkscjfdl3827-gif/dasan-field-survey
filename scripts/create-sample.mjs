import fs from 'node:fs/promises';
import XLSX from 'xlsx';
const wb=XLSX.utils.book_new();
const sheet=XLSX.utils.json_to_sheet([
 {'지점명':'A-1','분야':'대기질','주소':'서울특별시 중구 세종대로 110','위도':'','경도':''},
 {'지점명':'W-1','분야':'지표수질','주소':'서울특별시 종로구 사직로 161','위도':'','경도':''},
]);
sheet['!cols']=[{wch:14},{wch:16},{wch:52},{wch:15},{wch:15}];
XLSX.utils.book_append_sheet(wb,sheet,'측정지점');
await fs.mkdir('admin/templates',{recursive:true});
XLSX.writeFile(wb,'admin/templates/measurement-points-sample.xlsx');
