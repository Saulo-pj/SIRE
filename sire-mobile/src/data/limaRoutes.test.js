import test from 'node:test';
import assert from 'node:assert/strict';
import { recommendLimaRoute, searchLimaStations } from './limaRoutes.js';

const farePolicy = {
  laboratory: true,
  profiles: [
    { name: 'regular', discount_bps: 0 },
    { name: 'universitario', discount_bps: 5000 },
  ],
};

test('San Carlos a Cabitos recomienda la Línea 1 directa', () => {
  const route = recommendLimaRoute('sanCarlos', 'cabitos', { farePolicy });
  assert.equal(route.segments.length, 1);
  assert.equal(route.segments[0].lineName, 'Línea 1 · Metro de Lima');
  assert.ok(route.minutes > 0);
});

test('SJL a Abancay prioriza el Corredor Morado directo', () => {
  const route = recommendLimaRoute('sjl', 'abancay', { farePolicy });
  assert.equal(route.segments[0].lineName, 'Corredor Morado');
  assert.equal(route.fareCents, 250);
});

test('aplica el descuento del perfil aprobado y busca por nombre', () => {
  const regular = recommendLimaRoute('sanCarlos', 'cabitos', { farePolicy, profile: 'regular' });
  const student = recommendLimaRoute('sanCarlos', 'cabitos', { farePolicy, profile: 'universitario' });
  assert.equal(student.fareCents, regular.fareCents / 2);
  assert.equal(searchLimaStations('cabitos')[0].id, 'cabitos');
});

test('rechaza origen igual al destino y lugares sin conexión', () => {
  assert.equal(recommendLimaRoute('cabitos', 'cabitos'), null);
  assert.equal(recommendLimaRoute('unknown', 'profam'), null);
});
