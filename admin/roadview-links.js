export function validPosition(latitude,longitude){return Number.isFinite(latitude)&&Number.isFinite(longitude)&&latitude>=-90&&latitude<=90&&longitude>=-180&&longitude<=180;}
export function roadviewUrl(latitude,longitude){if(!validPosition(latitude,longitude))throw Error('좌표를 확인하세요.');return `https://map.kakao.com/link/roadview/${latitude},${longitude}`;}
