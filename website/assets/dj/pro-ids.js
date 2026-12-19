// Controls that the MIX TOOLS panel (pro-panel.js) drives. They are not on the RX3 touchscreen, so bind-core.test.mjs lists
// this file as the third place a control may be reachable from.
export const PRO_PANEL_IDS = ['d1', 'd2'].flatMap((d) => [...['drums', 'bass', 'melody', 'fx'].map((k) => `${d}.stem_${k}`), `${d}.pm_stems`]);
