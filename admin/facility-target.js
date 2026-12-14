export function resolveFacilityTarget(point,{analysis,project,current}={}){
 if(!point||!Number.isFinite(point.latitude)||!Number.isFinite(point.longitude))return {kind:'invalid'};
 if(point.facilityId){
  if(!analysis||point.analysisId&&point.analysisId!==analysis.id||point.projectId&&point.projectId!==project)return {kind:'stale'};
  const feature=analysis.features.find(f=>f.id===point.facilityId);if(!feature)return {kind:'stale'};
  if(feature.properties.point_id)return {kind:'registered',feature};
  if(feature.properties.review==='제외')return {kind:'excluded',feature};
  return {kind:'candidate',feature};
 }
 if(point.id&&current?.points?.some(p=>p.id===point.id))return {kind:'registered'};
 return {kind:'manual'};
}
