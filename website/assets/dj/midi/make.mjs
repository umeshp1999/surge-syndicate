// node website/assets/dj/midi/make.mjs  -> rewrites the chart and Mixxx files next to this script.
import fs from 'node:fs';
import { buildChart } from '../midi-chart.js';
import { files } from '../midi-docs.js';

const rig = JSON.parse(fs.readFileSync(new URL('../../3d/controls.json', import.meta.url))).controls;
for (const [name, text] of Object.entries(files(buildChart(), rig))) {
  fs.writeFileSync(new URL(name, import.meta.url), text);
  console.log(name, text.length);
}
