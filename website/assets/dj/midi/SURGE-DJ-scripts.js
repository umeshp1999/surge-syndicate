// SURGE DJ console -> Mixxx. GENERATED from website/assets/dj/midi-chart.js - edit that, not this.
var SurgeDJ = {};
SurgeDJ.IN = {"144:0":["tap","[Channel1]","loop_in"],"144:1":["tap","[Channel1]","loop_out"],"144:2":["tap","[Channel1]","reloop_toggle"],"144:3":["tap","[Channel1]","loop_halve"],"144:4":["tap","[Channel1]","loop_double"],"144:7":["toggle","[Channel1]","quantize"],"144:8":["toggle","[Channel1]","slip_enabled"],"144:9":["toggle","[Channel1]","reverse"],"144:10":["tap","[Channel1]","start"],"144:12":["tap","[Channel1]","back"],"144:13":["tap","[Channel1]","fwd"],"144:14":["shift","[Channel1]",""],"144:15":["tap","[Channel1]","cue_default"],"144:16":["toggle","[Channel1]","play"],"144:17":["toggle","[Channel1]","sync_enabled"],"144:18":["toggle","[Channel1]","sync_leader"],"144:19":["range","[Channel1]","rateRange"],"144:20":["toggle","[Channel1]","keylock"],"176:16":["rate","[Channel1]","rate"],"176:48":["ratefine","[Channel1]","rate"],"144:21":["jogtouch","[Channel1]",""],"176:1":["jogturn","[Channel1]","jog"],"176:2":["jogbend","[Channel1]","jog"],"144:23":["jogmode","[Channel1]",""],"144:24":["mode","[Channel1]","hotcue"],"144:25":["mode","[Channel1]","beatloop"],"144:26":["mode","[Channel1]","sliploop"],"144:27":["mode","[Channel1]","beatjump"],"144:28":["pad","[Channel1]",1],"144:29":["pad","[Channel1]",2],"144:30":["pad","[Channel1]",3],"144:31":["pad","[Channel1]",4],"144:32":["pad","[Channel1]",5],"144:33":["pad","[Channel1]",6],"144:34":["pad","[Channel1]",7],"144:35":["pad","[Channel1]",8],"176:7":["pot","[Channel1]","playposition"],"176:8":["shiftgrid","[Channel1]","beats_translate"],"144:39":["tap","[Channel1]","beats_translate_curpos"],"145:0":["tap","[Channel2]","loop_in"],"145:1":["tap","[Channel2]","loop_out"],"145:2":["tap","[Channel2]","reloop_toggle"],"145:3":["tap","[Channel2]","loop_halve"],"145:4":["tap","[Channel2]","loop_double"],"145:7":["toggle","[Channel2]","quantize"],"145:8":["toggle","[Channel2]","slip_enabled"],"145:9":["toggle","[Channel2]","reverse"],"145:10":["tap","[Channel2]","start"],"145:12":["tap","[Channel2]","back"],"145:13":["tap","[Channel2]","fwd"],"145:14":["shift","[Channel2]",""],"145:15":["tap","[Channel2]","cue_default"],"145:16":["toggle","[Channel2]","play"],"145:17":["toggle","[Channel2]","sync_enabled"],"145:18":["toggle","[Channel2]","sync_leader"],"145:19":["range","[Channel2]","rateRange"],"145:20":["toggle","[Channel2]","keylock"],"177:16":["rate","[Channel2]","rate"],"177:48":["ratefine","[Channel2]","rate"],"145:21":["jogtouch","[Channel2]",""],"177:1":["jogturn","[Channel2]","jog"],"177:2":["jogbend","[Channel2]","jog"],"145:23":["jogmode","[Channel2]",""],"145:24":["mode","[Channel2]","hotcue"],"145:25":["mode","[Channel2]","beatloop"],"145:26":["mode","[Channel2]","sliploop"],"145:27":["mode","[Channel2]","beatjump"],"145:28":["pad","[Channel2]",1],"145:29":["pad","[Channel2]",2],"145:30":["pad","[Channel2]",3],"145:31":["pad","[Channel2]",4],"145:32":["pad","[Channel2]",5],"145:33":["pad","[Channel2]",6],"145:34":["pad","[Channel2]",7],"145:35":["pad","[Channel2]",8],"177:7":["pot","[Channel2]","playposition"],"177:8":["shiftgrid","[Channel2]","beats_translate"],"145:39":["tap","[Channel2]","beats_translate_curpos"],"178:2":["pot","[Channel1]","pregain"],"178:3":["pot","[EqualizerRack1_[Channel1]_Effect1]","parameter3"],"178:4":["pot","[EqualizerRack1_[Channel1]_Effect1]","parameter2"],"178:5":["pot","[EqualizerRack1_[Channel1]_Effect1]","parameter1"],"178:7":["pot","[QuickEffectRack1_[Channel1]]","super1"],"146:0":["toggle","[Channel1]","pfl"],"178:8":["pot","[Channel1]","volume"],"146:1":["toggle","[EqualizerRack1_[Channel1]_Effect1]","button_parameter3"],"146:2":["toggle","[EqualizerRack1_[Channel1]_Effect1]","button_parameter2"],"146:3":["toggle","[EqualizerRack1_[Channel1]_Effect1]","button_parameter1"],"178:10":["pot","[Channel2]","pregain"],"178:11":["pot","[EqualizerRack1_[Channel2]_Effect1]","parameter3"],"178:12":["pot","[EqualizerRack1_[Channel2]_Effect1]","parameter2"],"178:13":["pot","[EqualizerRack1_[Channel2]_Effect1]","parameter1"],"178:14":["pot","[QuickEffectRack1_[Channel2]]","super1"],"146:4":["toggle","[Channel2]","pfl"],"178:15":["pot","[Channel2]","volume"],"146:5":["toggle","[EqualizerRack1_[Channel2]_Effect1]","button_parameter3"],"146:6":["toggle","[EqualizerRack1_[Channel2]_Effect1]","button_parameter2"],"146:7":["toggle","[EqualizerRack1_[Channel2]_Effect1]","button_parameter1"],"178:17":["pot","[Master]","crossfader"],"178:19":["pot","[Master]","gain"],"146:8":["toggle","[Master]","headSplit"],"178:26":["assign","[EffectRack1_EffectUnit1]",""],"178:27":["pot","[EffectRack1_EffectUnit1]","super1"],"178:28":["pot","[EffectRack1_EffectUnit1]","mix"],"146:18":["toggle","[EffectRack1_EffectUnit1]","group_[Master]_enable"],"178:29":["pot","[Master]","headMix"],"178:30":["pot","[Master]","headGain"],"178:31":["pot","[Master]","booth_gain"],"178:34":["pot","[Auxiliary1]","pregain"],"178:35":["switch","[Microphone]","talkover"],"178:39":["pot","[Microphone]","pregain"],"146:22":["toggle","[Skin]","show_maximized_library"],"146:27":["tap","[Library]","MoveFocusBackward"],"178:41":["rotary","[Library]","MoveVertical"],"146:29":["tap","[Library]","GoToItem"],"146:32":["tap","[Channel1]","LoadSelectedTrack"],"146:33":["tap","[Channel2]","LoadSelectedTrack"],"146:34":["tap","[PreviewDeck1]","LoadSelectedTrackAndPlay"],"146:35":["tap","[Recording]","toggle_recording"],"144:48":["mode","[Channel1]","stems"],"145:48":["mode","[Channel2]","stems"]};
SurgeDJ.LEDS = [["[Channel1]","play_indicator",144,16],["[Channel1]","cue_indicator",144,15],["[Channel1]","sync_enabled",144,17],["[Channel1]","sync_leader",144,18],["[Channel1]","quantize",144,7],["[Channel1]","slip_enabled",144,8],["[Channel1]","reverse",144,9],["[Channel1]","keylock",144,20],["[Channel1]","loop_enabled",144,0],["[Channel1]","loop_enabled",144,1],["[Channel1]","loop_enabled",144,2],["[Channel1]","pfl",146,0],["[EqualizerRack1_[Channel1]_Effect1]","button_parameter1",146,3],["[EqualizerRack1_[Channel1]_Effect1]","button_parameter2",146,2],["[EqualizerRack1_[Channel1]_Effect1]","button_parameter3",146,1],["[Channel2]","play_indicator",145,16],["[Channel2]","cue_indicator",145,15],["[Channel2]","sync_enabled",145,17],["[Channel2]","sync_leader",145,18],["[Channel2]","quantize",145,7],["[Channel2]","slip_enabled",145,8],["[Channel2]","reverse",145,9],["[Channel2]","keylock",145,20],["[Channel2]","loop_enabled",145,0],["[Channel2]","loop_enabled",145,1],["[Channel2]","loop_enabled",145,2],["[Channel2]","pfl",146,4],["[EqualizerRack1_[Channel2]_Effect1]","button_parameter1",146,7],["[EqualizerRack1_[Channel2]_Effect1]","button_parameter2",146,6],["[EqualizerRack1_[Channel2]_Effect1]","button_parameter3",146,5],["[EffectRack1_EffectUnit1]","group_[Master]_enable",146,18],["[Master]","headSplit",146,8],["[Main]","peak_indicator",159,1]];
SurgeDJ.VU = [["[Channel1]","vu_meter",1],["[Channel2]","vu_meter",2],["[Main]","vu_meter_left",3],["[Main]","vu_meter_right",4]];
SurgeDJ.DECKS = [{"pads":[[144,28],[144,29],[144,30],[144,31],[144,32],[144,33],[144,34],[144,35]],"modes":{"hotcue":[144,24],"beatloop":[144,25],"sliploop":[144,26],"beatjump":[144,27]}},{"pads":[[145,28],[145,29],[145,30],[145,31],[145,32],[145,33],[145,34],[145,35]],"modes":{"hotcue":[145,24],"beatloop":[145,25],"sliploop":[145,26],"beatjump":[145,27]}}];
SurgeDJ.TICKS = 512;
SurgeDJ.LOOPS = [0.25, 0.5, 1, 2, 4, 8, 16, 32];
SurgeDJ.ROLLS = [0.0625, 0.125, 0.25, 0.5, 1, 2, 4, 8];
SurgeDJ.JUMPS = [[1, 'backward'], [1, 'forward'], [2, 'backward'], [2, 'forward'], [4, 'backward'], [4, 'forward'], [8, 'backward'], [8, 'forward']];

SurgeDJ.init = function () {
  SurgeDJ.state = { '[Channel1]': { mode: 'hotcue', shift: false, vinyl: true, msb: 64, held: {} }, '[Channel2]': { mode: 'hotcue', shift: false, vinyl: true, msb: 64, held: {} } };
  SurgeDJ.conns = [];
  var watch = function (group, key, fn) {
    var c = engine.makeConnection(group, key, fn);
    if (c) { SurgeDJ.conns.push(c); c.trigger(); }
  };
  SurgeDJ.LEDS.forEach(function (l) {
    watch(l[0], l[1], function (v) { midi.sendShortMsg(l[2], l[3], v > 0 ? 127 : 0); });
  });
  SurgeDJ.VU.forEach(function (m) {
    watch(m[0], m[1], function (v) { midi.sendShortMsg(0xBF, m[2], Math.round(Math.min(1, v) * 127)); });
  });
  SurgeDJ.DECKS.forEach(function (deck, d) {
    var group = '[Channel' + (d + 1) + ']';
    deck.pads.forEach(function (p, i) {
      watch(group, 'hotcue_' + (i + 1) + '_status', function (v) {
        if (SurgeDJ.state[group].mode === 'hotcue') { midi.sendShortMsg(p[0], p[1], v > 0 ? 127 : 0); }
      });
    });
    SurgeDJ.paintMode(group);
  });
};

SurgeDJ.shutdown = function () {
  SurgeDJ.conns.forEach(function (c) { c.disconnect(); });
  SurgeDJ.LEDS.forEach(function (l) { midi.sendShortMsg(l[2], l[3], 0); });
  SurgeDJ.VU.forEach(function (m) { midi.sendShortMsg(0xBF, m[2], 0); });
  SurgeDJ.DECKS.forEach(function (deck) {
    deck.pads.forEach(function (p) { midi.sendShortMsg(p[0], p[1], 0); });
    Object.keys(deck.modes).forEach(function (m) { midi.sendShortMsg(deck.modes[m][0], deck.modes[m][1], 0); });
  });
};

SurgeDJ.paintMode = function (group) {
  var d = script.deckFromGroup(group), deck = SurgeDJ.DECKS[d - 1], mode = SurgeDJ.state[group].mode;
  Object.keys(deck.modes).forEach(function (m) { midi.sendShortMsg(deck.modes[m][0], deck.modes[m][1], m === mode ? 127 : 0); });
  deck.pads.forEach(function (p, i) {
    var on = mode === 'hotcue' && engine.getValue(group, 'hotcue_' + (i + 1) + '_status') > 0;
    midi.sendShortMsg(p[0], p[1], on ? 127 : 0);
  });
};

SurgeDJ.padKey = function (group, n) {
  var st = SurgeDJ.state[group];
  if (st.mode === 'beatloop') { return 'beatloop_' + SurgeDJ.LOOPS[n - 1] + '_toggle'; }
  if (st.mode === 'sliploop') { return 'beatlooproll_' + SurgeDJ.ROLLS[n - 1] + '_activate'; }
  if (st.mode === 'beatjump') { return 'beatjump_' + SurgeDJ.JUMPS[n - 1][0] + '_' + SurgeDJ.JUMPS[n - 1][1]; }
  return 'hotcue_' + n + (st.shift ? '_clear' : '_activate');
};

// Every message from the console lands here.
SurgeDJ.input = function (channel, control, value, status) {
  var x = SurgeDJ.IN[status + ':' + control];
  if (!x) { return; }
  var action = x[0], group = x[1], key = x[2], on = value > 0, st = SurgeDJ.state[group];
  var rel = value < 64 ? value : value - 128;
  var deck = st ? script.deckFromGroup(group) : 0;
  if (action === 'tap') {
    engine.setValue(group, key, on ? 1 : 0);
  } else if (action === 'toggle') {
    if (on) { engine.setValue(group, key, engine.getValue(group, key) > 0 ? 0 : 1); }
  } else if (action === 'switch') {
    engine.setValue(group, key, value > 0 ? 1 : 0);
  } else if (action === 'pot') {
    engine.setParameter(group, key, value / 127);
  } else if (action === 'rate') {
    st.msb = value;
  } else if (action === 'ratefine') {
    var raw = st.msb * 128 + value;
    engine.setValue(group, key, Math.max(-1, Math.min(1, (raw - 8192) / 8191)));
  } else if (action === 'range') {
    if (on) {
      var ranges = [0.06, 0.1, 0.16, 1], now = engine.getValue(group, key);
      var next = ranges.filter(function (r) { return r > now + 0.001; })[0];
      engine.setValue(group, key, next === undefined ? ranges[0] : next);
    }
  } else if (action === 'shift') {
    st.shift = on;
  } else if (action === 'mode') {
    if (on) { st.mode = key; SurgeDJ.paintMode(group); }
  } else if (action === 'pad') {
    // release the same key that was pressed, even if mode or shift changed in between
    if (on) { st.held[key] = SurgeDJ.padKey(group, key); }
    if (st.held[key]) { engine.setValue(group, st.held[key], on ? 1 : 0); }
    if (!on) { delete st.held[key]; }
  } else if (action === 'jogmode') {
    if (on) { st.vinyl = !st.vinyl; }
  } else if (action === 'jogtouch') {
    if (on && st.vinyl) { engine.scratchEnable(deck, SurgeDJ.TICKS, 33 + 1 / 3, 1 / 8, 1 / 8 / 32); } else { engine.scratchDisable(deck); }
  } else if (action === 'jogturn') {
    if (engine.isScratching(deck)) { engine.scratchTick(deck, rel); } else { engine.setValue(group, key, rel / 8); }
  } else if (action === 'jogbend') {
    engine.setValue(group, key, rel / 8);
  } else if (action === 'shiftgrid') {
    engine.setValue(group, key + (rel < 0 ? '_earlier' : '_later'), 1);
  } else if (action === 'rotary') {
    engine.setValue(group, key, rel);
  } else if (action === 'assign') {
    // BEAT FX channel selector, printed order A, B, MIC, AUX, 1, 2, MASTER
    var targets = [null, null, '[Microphone]', '[Auxiliary1]', '[Channel1]', '[Channel2]', '[Master]'];
    var pick = Math.round(value / 127 * 6);
    targets.forEach(function (t, i) { if (t) { engine.setValue(group, 'group_' + t + '_enable', i === pick ? 1 : 0); } });
  }
};
