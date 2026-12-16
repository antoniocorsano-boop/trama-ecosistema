import {requireDisciplinaryVisualDimensions,type VisualSlot} from './disciplinary-media-delivery';
import {sceneImageBytes,PROJECT_IMAGE_MAX_BYTES} from './scene-media';
import {DISPLAY_TOTAL_PIXELS} from './activity-media-limits';

/** Validate both budgets before applying an association; the producer still seals the delivery. */
export function requireDisciplinaryVisualBudget(visuals:readonly VisualSlot[]):void {
 let bytes=0,pixels=0;
 for(const visual of visuals){
  requireDisciplinaryVisualDimensions(visual);
  bytes+=sceneImageBytes(visual).length;
  pixels+=visual.pixelWidth*visual.pixelHeight;
  if(bytes>PROJECT_IMAGE_MAX_BYTES||pixels>DISPLAY_TOTAL_PIXELS)throw Error('Budget visuale della consegna superato.');
 }
}

/** Select an already validated asset without importing its source draft or approval.
 * The original producer remains the final authority for the full delivery budget and integrity.
 */
export function reuseDisciplinaryVisual(
 current:readonly VisualSlot[], resource:VisualSlot, target:number, sceneCount:number,
 replace=false,
):VisualSlot[]{
 if(!Number.isInteger(sceneCount)||sceneCount<1||sceneCount>30||!Number.isInteger(target)||target<0||target>sceneCount)throw Error('Destinazione visuale non valida');
 if(resource.role!=='narrative'&&resource.role!=='technical')throw Error('Ruolo visuale non valido');
 if(target===sceneCount&&resource.role!=='narrative')throw Error('La copertina deve essere narrativa.');
 const index=current.findIndex(v=>v.stage===target);
 if(index!==-1&&!replace)throw Error('La destinazione contiene già una risorsa: conferma la sostituzione.');
 // Deliberately retain exact bytes, hash, dimensions, role, description and provenance.
 // Do not copy donor stage, draft, permissions, or review state.
 const slot:VisualSlot={...resource,stage:target};
 return index===-1?[...current,slot]:current.map((v,i)=>i===index?slot:v);
}
