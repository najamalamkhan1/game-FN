const sharp = require('sharp');
const [kit, out] = process.argv.slice(2);
const apt = kit + '/modular_urban_apartments_facade/textures/modular_urban_apartments_facade_plaster_diff_1k.jpg';
const fac = kit + '/modular_factory_facade/textures/modular_factory_facade_brick_diff_1k.jpg';
(async () => {
  const jobs = [
    [apt, 'plaster_cream', (s) => s.modulate({ saturation: 0 }).tint({ r: 236, g: 224, b: 196 }).modulate({ brightness: 1.55 })],
    [apt, 'plaster_grey', (s) => s.modulate({ saturation: 0 }).tint({ r: 200, g: 200, b: 194 }).modulate({ brightness: 1.45 })],
    [apt, 'plaster_blue', (s) => s.modulate({ saturation: 0 }).tint({ r: 168, g: 190, b: 202 }).modulate({ brightness: 1.4 })],
    [apt, 'plaster_ochre', (s) => s.modulate({ hue: 18, brightness: 1.25, saturation: 0.9 })],
    [fac, 'brick_dark', (s) => s.modulate({ brightness: 0.78, saturation: 0.85 })],
    [fac, 'brick_washed', (s) => s.modulate({ brightness: 1.12, saturation: 0.45 })],
  ];
  for (const [src, name, fn] of jobs) await fn(sharp(src)).jpeg({ quality: 88 }).toFile(`${out}/${name}.jpg`);
  console.log('variants ok');
})();
