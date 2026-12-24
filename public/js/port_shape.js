// The Abandoned Port: what both its look (port_build.js) and its light map (tools/bake_port_light.mjs) must know beyond the boxes.
// Sheets of the warehouse roof that have fallen in. The roof stays closed for shots and grenades; nobody gets up there.
export const ROOF = { x0: -47, z0: -23, x1: -22, z1: 23, nx: 10, nz: 20, y: 8 };
const GONE = new Set(['2,3', '3,3', '3,4', '7,6', '8,2', '1,9', '5,10', '5,11', '6,11', '8,14', '2,15', '3,16', '6,17', '7,17', '1,18']);
export const roofHoles = () => { const w = (ROOF.x1 - ROOF.x0) / ROOF.nx, d = (ROOF.z1 - ROOF.z0) / ROOF.nz; return [...GONE].map((k) => { const [i, j] = k.split(',').map(Number); return [ROOF.x0 + i * w, ROOF.z0 + j * d, ROOF.x0 + (i + 1) * w, ROOF.z0 + (j + 1) * d]; }); };
export const roofSheets = () => { const r = [], w = (ROOF.x1 - ROOF.x0) / ROOF.nx, d = (ROOF.z1 - ROOF.z0) / ROOF.nz;
  for (let i = 0; i < ROOF.nx; i++) for (let j = 0; j < ROOF.nz; j++) if (!GONE.has(`${i},${j}`)) r.push([ROOF.x0 + i * w, ROOF.y, ROOF.z0 + j * d, ROOF.x0 + (i + 1) * w, ROOF.y + 0.06, ROOF.z0 + (j + 1) * d]);
  return r; };
