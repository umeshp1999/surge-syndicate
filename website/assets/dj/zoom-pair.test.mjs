import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyPair } from './zoom-core.js';

const P = (x, y) => ({ x, y });

test('classifyPair: spreading or closing along the line between the fingers is a pinch', () => {
  assert.equal(classifyPair(P(100, 100), P(200, 100), P(70, 100), P(230, 100)), 'pinch');
  assert.equal(classifyPair(P(100, 100), P(300, 100), P(140, 102), P(260, 98)), 'pinch');
});
test('classifyPair: one finger moving away from a still one is a pinch', () => {
  assert.equal(classifyPair(P(100, 100), P(160, 100), P(100, 100), P(220, 104)), 'pinch');
});
test('classifyPair: both fingers sliding the same way (two faders, two jogs) is play, not a pinch', () => {
  assert.equal(classifyPair(P(100, 100), P(200, 100), P(100, 60), P(200, 60)), 'play');
  assert.equal(classifyPair(P(100, 100), P(200, 100), P(130, 100), P(230, 100)), 'play');
});
test('classifyPair: a jog circled with one finger while the other rests is play', () => {
  assert.equal(classifyPair(P(100, 100), P(200, 100), P(100, 100), P(205, 160)), 'play');
});
test('classifyPair: tiny movement waits for more evidence', () => {
  assert.equal(classifyPair(P(100, 100), P(200, 100), P(102, 101), P(199, 100)), 'wait');
});
test('classifyPair: fingers on the same spot that move apart are a pinch', () => {
  assert.equal(classifyPair(P(100, 100), P(101, 100), P(80, 100), P(121, 100)), 'pinch');
});
