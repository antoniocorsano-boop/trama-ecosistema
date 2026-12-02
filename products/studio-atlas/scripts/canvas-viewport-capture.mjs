import assert from 'node:assert/strict';

// Coordinates are CSS pixels relative to the visual viewport, not page coordinates.
// A device-scale viewport screenshot is cropped strictly inside the visible canvas.
export function viewportCrop(g, width, height) {
  assert.ok([g.x,g.y,g.width,g.height,g.vw,g.vh,g.scale,g.dpr,width,height].every(Number.isFinite), 'Non-finite capture geometry');
  assert.ok(g.hit && g.scale === 1 && g.dpr > 0 && g.width > 0 && g.height > 0 && g.vw > 0 && g.vh > 0, 'Canvas not unobstructed at unit page scale');
  assert.ok(Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0, 'Invalid viewport screenshot dimensions');
  const sx=width/g.vw, sy=height/g.vh;
  assert.ok(Math.abs(sx-g.dpr)<=1/g.vw && Math.abs(sy-g.dpr)<=1/g.vh, 'Screenshot is not in visual viewport device coordinates');
  assert.ok(g.x>=0 && g.y>=0 && g.x+g.width<=g.vw && g.y+g.height<=g.vh, 'Canvas not fully visible');
  const left=Math.ceil(g.x*sx),top=Math.ceil(g.y*sy),right=Math.floor((g.x+g.width)*sx),bottom=Math.floor((g.y+g.height)*sy);
  assert.ok(left>=0 && top>=0 && right<=width && bottom<=height && right>left && bottom>top, 'Empty or invalid crop');
  return {left,top,width:right-left,height:bottom-top};
}
