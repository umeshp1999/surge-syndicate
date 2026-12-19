# SURGE DJ — MIDI implementation chart

Generated from `midi-chart.js`. Channel 1 = deck 1, channel 2 = deck 2, channel 3 = mixer, FX, browser.
Channels are shown 1-16, hex status bytes are what goes over the wire.

## Feedback the console understands (software -> console)

- Any button or pad note above, sent back with velocity > 0, lights that control; velocity 0 clears it. `d1.play` / `d2.play` also set the deck's playing state.
- VU meters, CC on channel 16: #1 ch1, #2 ch2, #3 masterL, #4 masterR (0..127).
- Indicators, notes on channel 16: #1 master_clip, #2 mic_indicator, #3 aux_signal, #4 usb_ind_1, #5 usb_ind_2.

## Chart

| console part | control id | label | direction | MIDI message | Mixxx target |
|---|---|---|---|---|---|
| mic_select | mic.mode | MIC OFF/ON/TALK OVER | out | CC ch3 #35 (0xB2 0x23), 0=OFF, 64=ON, 127=TALK OVER | [Microphone] talkover |
| mic_indicator | ind.mic_indicator | mic_indicator | in (LED) | Note On ch16 #2 (0x9F 0x02), 127 / 0 | - |
| mic_eq_low | mic.eq_low | MIC EQ LOW | out | CC ch3 #37 (0xB2 0x25), 0..127 | - |
| mic_eq_hi | mic.eq_hi | MIC EQ HI | out | CC ch3 #36 (0xB2 0x24), 0..127 | - |
| mic_level_1 | mic.level1 | MIC LEVEL 1 | out | CC ch3 #39 (0xB2 0x27), 0..127 | [Microphone] pregain |
| mic_level_2 | mic.level2 | MIC LEVEL 2 | out | CC ch3 #40 (0xB2 0x28), 0..127 | - |
| aux_select | aux.select | AUX OFF/LINE/PORTABLE | out | CC ch3 #33 (0xB2 0x21), 0=OFF, 64=LINE, 127=PORTABLE | - |
| aux_signal | ind.aux_signal | SIGNAL | in (LED) | Note On ch16 #3 (0x9F 0x03), 127 / 0 | - |
| aux_trim | aux.trim | AUX TRIM | out | CC ch3 #34 (0xB2 0x22), 0..127 | [Auxiliary1] pregain |
| screen | - | screen | - | display: the DJ software shows its own, nothing is sent over MIDI | - |
| br_source | br.source | SOURCE | out + in (LED) | Note On ch3 #21 (0x92 0x15), 127 / 0 | - |
| br_browse | br.browse | BROWSE | out + in (LED) | Note On ch3 #22 (0x92 0x16), 127 / 0 | [Skin] show_maximized_library |
| br_tag_list | br.tag_list | TAG LIST | out + in (LED) | Note On ch3 #23 (0x92 0x17), 127 / 0 | - |
| br_playlist | br.playlist | PLAYLIST | out + in (LED) | Note On ch3 #24 (0x92 0x18), 127 / 0 | - |
| br_search | br.search | SEARCH | out + in (LED) | Note On ch3 #25 (0x92 0x19), 127 / 0 | - |
| br_menu_utility | br.menu | MENU/UTILITY | out + in (LED) | Note On ch3 #26 (0x92 0x1A), 127 / 0 | - |
| br_back | br.back | BACK | out + in (LED) | Note On ch3 #27 (0x92 0x1B), 127 / 0 | [Library] MoveFocusBackward |
| br_tag_track | br.tag_track | TAG TRACK/REMOVE | out + in (LED) | Note On ch3 #28 (0x92 0x1C), 127 / 0 | - |
| br_rotary | br.rotary | ROTARY SELECTOR (turn) | out | CC ch3 #41 (0xB2 0x29), relative: 1..63 forward, 127..65 back | [Library] MoveVertical |
| br_rotary | br.rotary_press | ROTARY SELECTOR (press) | out + in (LED) | Note On ch3 #29 (0x92 0x1D), 127 / 0 | [Library] GoToItem |
| br_track_filter | br.track_filter | TRACK FILTER/EDIT | out + in (LED) | Note On ch3 #30 (0x92 0x1E), 127 / 0 | - |
| br_shortcut | br.shortcut | SHORTCUT | out + in (LED) | Note On ch3 #31 (0x92 0x1F), 127 / 0 | - |
| load_1 | br.load1 | LOAD 1 | out + in (LED) | Note On ch3 #32 (0x92 0x20), 127 / 0 | [Channel1] LoadSelectedTrack |
| load_2 | br.load2 | LOAD 2 | out + in (LED) | Note On ch3 #33 (0x92 0x21), 127 / 0 | [Channel2] LoadSelectedTrack |
| usb_port_1 | - | USB 1 | - | physical connector: no MIDI | - |
| usb_ind_1 | ind.usb_ind_1 | usb_ind_1 | in (LED) | Note On ch16 #4 (0x9F 0x04), 127 / 0 | - |
| usb_stop_1 | usb.stop1 | USB 1 STOP | out + in (LED) | Note On ch3 #37 (0x92 0x25), 127 / 0 | - |
| usb_port_2 | - | USB 2 | - | physical connector: no MIDI | - |
| usb_ind_2 | ind.usb_ind_2 | usb_ind_2 | in (LED) | Note On ch16 #5 (0x9F 0x05), 127 / 0 | - |
| usb_stop_2 | usb.stop2 | USB 2 STOP | out + in (LED) | Note On ch3 #38 (0x92 0x26), 127 / 0 | - |
| master_rec | usb.rec | MASTER REC | out + in (LED) | Note On ch3 #35 (0x92 0x23), 127 / 0 | [Recording] toggle_recording |
| track_mark | usb.track_mark | TRACK MARK | out + in (LED) | Note On ch3 #36 (0x92 0x24), 127 / 0 | - |
| d1_loop_in | d1.loop_in | LOOP IN/4 BEAT (IN ADJUST) | out + in (LED) | Note On ch1 #0 (0x90 0x00), 127 / 0 | [Channel1] loop_in |
| d1_loop_out | d1.loop_out | LOOP OUT (OUT ADJUST) | out + in (LED) | Note On ch1 #1 (0x90 0x01), 127 / 0 | [Channel1] loop_out |
| d1_reloop | d1.reloop | RELOOP/EXIT | out + in (LED) | Note On ch1 #2 (0x90 0x02), 127 / 0 | [Channel1] reloop_toggle |
| d1_call_prev | d1.call_prev | CUE/LOOP CALL < (LOOP 1/2X) | out + in (LED) | Note On ch1 #3 (0x90 0x03), 127 / 0 | [Channel1] loop_halve |
| d1_call_next | d1.call_next | CUE/LOOP CALL > (LOOP 2X) | out + in (LED) | Note On ch1 #4 (0x90 0x04), 127 / 0 | [Channel1] loop_double |
| d1_delete | d1.delete | DELETE | out + in (LED) | Note On ch1 #5 (0x90 0x05), 127 / 0 | - |
| d1_memory | d1.memory | MEMORY | out + in (LED) | Note On ch1 #6 (0x90 0x06), 127 / 0 | - |
| d1_slip | d1.slip | SLIP | out + in (LED) | Note On ch1 #8 (0x90 0x08), 127 / 0 | [Channel1] slip_enabled |
| d1_quantize | d1.quantize | QUANTIZE | out + in (LED) | Note On ch1 #7 (0x90 0x07), 127 / 0 | [Channel1] quantize |
| d1_direction | d1.reverse | DIRECTION (REV) | out + in (LED) | Note On ch1 #9 (0x90 0x09), 127 / 0 | [Channel1] reverse |
| d1_track_prev | d1.track_prev | TRACK SEARCH << | out + in (LED) | Note On ch1 #10 (0x90 0x0A), 127 / 0 | [Channel1] start |
| d1_track_next | d1.track_next | TRACK SEARCH >> | out + in (LED) | Note On ch1 #11 (0x90 0x0B), 127 / 0 | - |
| d1_search_rev | d1.search_back | SEARCH < | out + in (LED) | Note On ch1 #12 (0x90 0x0C), 127 / 0 | [Channel1] back |
| d1_search_fwd | d1.search_fwd | SEARCH > | out + in (LED) | Note On ch1 #13 (0x90 0x0D), 127 / 0 | [Channel1] fwd |
| d1_shift | d1.shift | SHIFT | out + in (LED) | Note On ch1 #14 (0x90 0x0E), 127 / 0 | [Channel1] |
| d1_cue | d1.cue | CUE | out + in (LED) | Note On ch1 #15 (0x90 0x0F), 127 / 0 | [Channel1] cue_default |
| d1_play | d1.play | PLAY/PAUSE | out + in (LED) | Note On ch1 #16 (0x90 0x10), 127 / 0 | [Channel1] play |
| d1_sync | d1.sync | BEAT SYNC/INST.DOUBLES | out + in (LED) | Note On ch1 #17 (0x90 0x11), 127 / 0 | [Channel1] sync_enabled |
| d1_master | d1.master | MASTER | out + in (LED) | Note On ch1 #18 (0x90 0x12), 127 / 0 | [Channel1] sync_leader |
| d1_tempo_range | d1.tempo_range | TEMPO +-6/+-10/+-16/WIDE | out + in (LED) | Note On ch1 #19 (0x90 0x13), 127 / 0 | [Channel1] rateRange |
| d1_master_tempo | d1.master_tempo | MASTER TEMPO | out + in (LED) | Note On ch1 #20 (0x90 0x14), 127 / 0 | [Channel1] keylock |
| d1_tempo | d1.tempo | TEMPO slider | out | CC ch1 #16 (MSB) + #48 (LSB), 14-bit, centre 8192 | [Channel1] rate |
| d1_jog_wheel | d1.jog_touch | JOG top touch sensor | out + in (LED) | Note On ch1 #21 (0x90 0x15), 127 / 0 | [Channel1] |
| d1_jog_wheel | d1.jog_turn | JOG wheel top (scratch / search) | out | CC ch1 #1 (0xB0 0x01), relative: 1..63 forward, 127..65 back | [Channel1] jog |
| d1_jog_wheel | d1.jog_ring | JOG wheel outer ring (pitch bend) | out | CC ch1 #2 (0xB0 0x02), relative: 1..63 forward, 127..65 back | [Channel1] jog |
| d1_jog_display | - | d1_jog_display | - | display: the DJ software shows its own, nothing is sent over MIDI | - |
| d1_jog_adjust | d1.jog_adjust | JOG ADJUST | out | CC ch1 #3 (0xB0 0x03), 0..127 | - |
| d1_vinyl_speed_adj | d1.vinyl_speed_adj | VINYL SPEED ADJ. ON/OFF | out + in (LED) | Note On ch1 #22 (0x90 0x16), 127 / 0 | - |
| d1_jog_mode | d1.jog_mode | JOG MODE (VINYL) | out + in (LED) | Note On ch1 #23 (0x90 0x17), 127 / 0 | [Channel1] |
| d1_mode_hotcue | d1.pm_hotcue | HOT CUE/CALL (GATE CUE) | out + in (LED) | Note On ch1 #24 (0x90 0x18), 127 / 0 | [Channel1] hotcue |
| d1_mode_beatloop | d1.pm_beatloop | BEAT LOOP (BEAT LOOP 2) | out + in (LED) | Note On ch1 #25 (0x90 0x19), 127 / 0 | [Channel1] beatloop |
| d1_mode_sliploop | d1.pm_sliploop | SLIP LOOP (RELEASE FX) | out + in (LED) | Note On ch1 #26 (0x90 0x1A), 127 / 0 | [Channel1] sliploop |
| d1_mode_beatjump | d1.pm_beatjump | BEAT JUMP (BEAT JUMP 2) | out + in (LED) | Note On ch1 #27 (0x90 0x1B), 127 / 0 | [Channel1] beatjump |
| d1_pad_1 | d1.pad1 | PERFORMANCE PAD 1 | out + in (LED) | Note On ch1 #28 (0x90 0x1C), 127 / 0 | [Channel1] 1 |
| d1_pad_2 | d1.pad2 | PERFORMANCE PAD 2 | out + in (LED) | Note On ch1 #29 (0x90 0x1D), 127 / 0 | [Channel1] 2 |
| d1_pad_3 | d1.pad3 | PERFORMANCE PAD 3 | out + in (LED) | Note On ch1 #30 (0x90 0x1E), 127 / 0 | [Channel1] 3 |
| d1_pad_4 | d1.pad4 | PERFORMANCE PAD 4 | out + in (LED) | Note On ch1 #31 (0x90 0x1F), 127 / 0 | [Channel1] 4 |
| d1_pad_5 | d1.pad5 | PERFORMANCE PAD 5 | out + in (LED) | Note On ch1 #32 (0x90 0x20), 127 / 0 | [Channel1] 5 |
| d1_pad_6 | d1.pad6 | PERFORMANCE PAD 6 | out + in (LED) | Note On ch1 #33 (0x90 0x21), 127 / 0 | [Channel1] 6 |
| d1_pad_7 | d1.pad7 | PERFORMANCE PAD 7 | out + in (LED) | Note On ch1 #34 (0x90 0x22), 127 / 0 | [Channel1] 7 |
| d1_pad_8 | d1.pad8 | PERFORMANCE PAD 8 | out + in (LED) | Note On ch1 #35 (0x90 0x23), 127 / 0 | [Channel1] 8 |
| d2_loop_in | d2.loop_in | LOOP IN/4 BEAT (IN ADJUST) | out + in (LED) | Note On ch2 #0 (0x91 0x00), 127 / 0 | [Channel2] loop_in |
| d2_loop_out | d2.loop_out | LOOP OUT (OUT ADJUST) | out + in (LED) | Note On ch2 #1 (0x91 0x01), 127 / 0 | [Channel2] loop_out |
| d2_reloop | d2.reloop | RELOOP/EXIT | out + in (LED) | Note On ch2 #2 (0x91 0x02), 127 / 0 | [Channel2] reloop_toggle |
| d2_call_prev | d2.call_prev | CUE/LOOP CALL < (LOOP 1/2X) | out + in (LED) | Note On ch2 #3 (0x91 0x03), 127 / 0 | [Channel2] loop_halve |
| d2_call_next | d2.call_next | CUE/LOOP CALL > (LOOP 2X) | out + in (LED) | Note On ch2 #4 (0x91 0x04), 127 / 0 | [Channel2] loop_double |
| d2_delete | d2.delete | DELETE | out + in (LED) | Note On ch2 #5 (0x91 0x05), 127 / 0 | - |
| d2_memory | d2.memory | MEMORY | out + in (LED) | Note On ch2 #6 (0x91 0x06), 127 / 0 | - |
| d2_slip | d2.slip | SLIP | out + in (LED) | Note On ch2 #8 (0x91 0x08), 127 / 0 | [Channel2] slip_enabled |
| d2_quantize | d2.quantize | QUANTIZE | out + in (LED) | Note On ch2 #7 (0x91 0x07), 127 / 0 | [Channel2] quantize |
| d2_direction | d2.reverse | DIRECTION (REV) | out + in (LED) | Note On ch2 #9 (0x91 0x09), 127 / 0 | [Channel2] reverse |
| d2_track_prev | d2.track_prev | TRACK SEARCH << | out + in (LED) | Note On ch2 #10 (0x91 0x0A), 127 / 0 | [Channel2] start |
| d2_track_next | d2.track_next | TRACK SEARCH >> | out + in (LED) | Note On ch2 #11 (0x91 0x0B), 127 / 0 | - |
| d2_search_rev | d2.search_back | SEARCH < | out + in (LED) | Note On ch2 #12 (0x91 0x0C), 127 / 0 | [Channel2] back |
| d2_search_fwd | d2.search_fwd | SEARCH > | out + in (LED) | Note On ch2 #13 (0x91 0x0D), 127 / 0 | [Channel2] fwd |
| d2_shift | d2.shift | SHIFT | out + in (LED) | Note On ch2 #14 (0x91 0x0E), 127 / 0 | [Channel2] |
| d2_cue | d2.cue | CUE | out + in (LED) | Note On ch2 #15 (0x91 0x0F), 127 / 0 | [Channel2] cue_default |
| d2_play | d2.play | PLAY/PAUSE | out + in (LED) | Note On ch2 #16 (0x91 0x10), 127 / 0 | [Channel2] play |
| d2_sync | d2.sync | BEAT SYNC/INST.DOUBLES | out + in (LED) | Note On ch2 #17 (0x91 0x11), 127 / 0 | [Channel2] sync_enabled |
| d2_master | d2.master | MASTER | out + in (LED) | Note On ch2 #18 (0x91 0x12), 127 / 0 | [Channel2] sync_leader |
| d2_tempo_range | d2.tempo_range | TEMPO +-6/+-10/+-16/WIDE | out + in (LED) | Note On ch2 #19 (0x91 0x13), 127 / 0 | [Channel2] rateRange |
| d2_master_tempo | d2.master_tempo | MASTER TEMPO | out + in (LED) | Note On ch2 #20 (0x91 0x14), 127 / 0 | [Channel2] keylock |
| d2_tempo | d2.tempo | TEMPO slider | out | CC ch2 #16 (MSB) + #48 (LSB), 14-bit, centre 8192 | [Channel2] rate |
| d2_jog_wheel | d2.jog_touch | JOG top touch sensor | out + in (LED) | Note On ch2 #21 (0x91 0x15), 127 / 0 | [Channel2] |
| d2_jog_wheel | d2.jog_turn | JOG wheel top (scratch / search) | out | CC ch2 #1 (0xB1 0x01), relative: 1..63 forward, 127..65 back | [Channel2] jog |
| d2_jog_wheel | d2.jog_ring | JOG wheel outer ring (pitch bend) | out | CC ch2 #2 (0xB1 0x02), relative: 1..63 forward, 127..65 back | [Channel2] jog |
| d2_jog_display | - | d2_jog_display | - | display: the DJ software shows its own, nothing is sent over MIDI | - |
| d2_jog_adjust | d2.jog_adjust | JOG ADJUST | out | CC ch2 #3 (0xB1 0x03), 0..127 | - |
| d2_vinyl_speed_adj | d2.vinyl_speed_adj | VINYL SPEED ADJ. ON/OFF | out + in (LED) | Note On ch2 #22 (0x91 0x16), 127 / 0 | - |
| d2_jog_mode | d2.jog_mode | JOG MODE (VINYL) | out + in (LED) | Note On ch2 #23 (0x91 0x17), 127 / 0 | [Channel2] |
| d2_mode_hotcue | d2.pm_hotcue | HOT CUE/CALL (GATE CUE) | out + in (LED) | Note On ch2 #24 (0x91 0x18), 127 / 0 | [Channel2] hotcue |
| d2_mode_beatloop | d2.pm_beatloop | BEAT LOOP (BEAT LOOP 2) | out + in (LED) | Note On ch2 #25 (0x91 0x19), 127 / 0 | [Channel2] beatloop |
| d2_mode_sliploop | d2.pm_sliploop | SLIP LOOP (RELEASE FX) | out + in (LED) | Note On ch2 #26 (0x91 0x1A), 127 / 0 | [Channel2] sliploop |
| d2_mode_beatjump | d2.pm_beatjump | BEAT JUMP (BEAT JUMP 2) | out + in (LED) | Note On ch2 #27 (0x91 0x1B), 127 / 0 | [Channel2] beatjump |
| d2_pad_1 | d2.pad1 | PERFORMANCE PAD 1 | out + in (LED) | Note On ch2 #28 (0x91 0x1C), 127 / 0 | [Channel2] 1 |
| d2_pad_2 | d2.pad2 | PERFORMANCE PAD 2 | out + in (LED) | Note On ch2 #29 (0x91 0x1D), 127 / 0 | [Channel2] 2 |
| d2_pad_3 | d2.pad3 | PERFORMANCE PAD 3 | out + in (LED) | Note On ch2 #30 (0x91 0x1E), 127 / 0 | [Channel2] 3 |
| d2_pad_4 | d2.pad4 | PERFORMANCE PAD 4 | out + in (LED) | Note On ch2 #31 (0x91 0x1F), 127 / 0 | [Channel2] 4 |
| d2_pad_5 | d2.pad5 | PERFORMANCE PAD 5 | out + in (LED) | Note On ch2 #32 (0x91 0x20), 127 / 0 | [Channel2] 5 |
| d2_pad_6 | d2.pad6 | PERFORMANCE PAD 6 | out + in (LED) | Note On ch2 #33 (0x91 0x21), 127 / 0 | [Channel2] 6 |
| d2_pad_7 | d2.pad7 | PERFORMANCE PAD 7 | out + in (LED) | Note On ch2 #34 (0x91 0x22), 127 / 0 | [Channel2] 7 |
| d2_pad_8 | d2.pad8 | PERFORMANCE PAD 8 | out + in (LED) | Note On ch2 #35 (0x91 0x23), 127 / 0 | [Channel2] 8 |
| ch1_input | mix.ch1.input | INPUT SELECTOR DECK/LINE/PHONO | out | CC ch3 #1 (0xB2 0x01), 0=DECK, 64=LINE, 127=PHONO | - |
| ch1_trim | mix.ch1.trim | TRIM | out | CC ch3 #2 (0xB2 0x02), 0..127 | [Channel1] pregain |
| ch1_eq_hi | mix.ch1.eq_hi | EQ/ISO HI | out | CC ch3 #3 (0xB2 0x03), 0..127 | [EqualizerRack1_[Channel1]_Effect1] parameter3 |
| ch1_eq_mid | mix.ch1.eq_mid | EQ/ISO MID | out | CC ch3 #4 (0xB2 0x04), 0..127 | [EqualizerRack1_[Channel1]_Effect1] parameter2 |
| ch1_eq_low | mix.ch1.eq_low | EQ/ISO LOW | out | CC ch3 #5 (0xB2 0x05), 0..127 | [EqualizerRack1_[Channel1]_Effect1] parameter1 |
| ch1_color | mix.ch1.color | COLOR | out | CC ch3 #7 (0xB2 0x07), 0..127 | [QuickEffectRack1_[Channel1]] super1 |
| ch1_cue | mix.ch1.cue | CUE (headphone) | out + in (LED) | Note On ch3 #0 (0x92 0x00), 127 / 0 | [Channel1] pfl |
| ch1_meter | vu.ch1 | ch1_meter | in (meter) | CC ch16 #1 (0xBF 0x01), 0..127 | - |
| ch1_fader | mix.ch1.fader | CHANNEL FADER | out | CC ch3 #8 (0xB2 0x08), 0..127 | [Channel1] volume |
| ch2_input | mix.ch2.input | INPUT SELECTOR DECK/LINE/PHONO | out | CC ch3 #9 (0xB2 0x09), 0=DECK, 64=LINE, 127=PHONO | - |
| ch2_trim | mix.ch2.trim | TRIM | out | CC ch3 #10 (0xB2 0x0A), 0..127 | [Channel2] pregain |
| ch2_eq_hi | mix.ch2.eq_hi | EQ/ISO HI | out | CC ch3 #11 (0xB2 0x0B), 0..127 | [EqualizerRack1_[Channel2]_Effect1] parameter3 |
| ch2_eq_mid | mix.ch2.eq_mid | EQ/ISO MID | out | CC ch3 #12 (0xB2 0x0C), 0..127 | [EqualizerRack1_[Channel2]_Effect1] parameter2 |
| ch2_eq_low | mix.ch2.eq_low | EQ/ISO LOW | out | CC ch3 #13 (0xB2 0x0D), 0..127 | [EqualizerRack1_[Channel2]_Effect1] parameter1 |
| ch2_color | mix.ch2.color | COLOR | out | CC ch3 #14 (0xB2 0x0E), 0..127 | [QuickEffectRack1_[Channel2]] super1 |
| ch2_cue | mix.ch2.cue | CUE (headphone) | out + in (LED) | Note On ch3 #4 (0x92 0x04), 127 / 0 | [Channel2] pfl |
| ch2_meter | vu.ch2 | ch2_meter | in (meter) | CC ch16 #2 (0xBF 0x02), 0..127 | - |
| ch2_fader | mix.ch2.fader | CHANNEL FADER | out | CC ch3 #15 (0xB2 0x0F), 0..127 | [Channel2] volume |
| master_level | mix.master_level | MASTER LEVEL | out | CC ch3 #19 (0xB2 0x13), 0..127 | [Master] gain |
| master_meter | vu.masterL | MASTER | in (meter) | CC ch16 #3 (0xBF 0x03), 0..127 | - |
| master_meter | vu.masterR | MASTER | in (meter) | CC ch16 #4 (0xBF 0x04), 0..127 | - |
| master_clip | ind.master_clip | CLIP | in (LED) | Note On ch16 #1 (0x9F 0x01), 127 / 0 | - |
| master_cue | hp.cue | CUE (LINK) headphones | out + in (LED) | Note On ch3 #20 (0x92 0x14), 127 / 0 | - |
| xf_curve | mix.xf_curve | CROSSFADER CURVE THRU/SMOOTH/SHARP | out | CC ch3 #18 (0xB2 0x12), 0=THRU, 64=SMOOTH, 127=SHARP | - |
| crossfader | mix.crossfader | CROSSFADER | out | CC ch3 #17 (0xB2 0x11), 0..127 | [Master] crossfader |
| scfx_space | scfx.space | SOUND COLOR FX SPACE | out + in (LED) | Note On ch3 #9 (0x92 0x09), 127 / 0 | - |
| scfx_dub_echo | scfx.dub_echo | SOUND COLOR FX DUB ECHO | out + in (LED) | Note On ch3 #10 (0x92 0x0A), 127 / 0 | - |
| scfx_sweep | scfx.sweep | SOUND COLOR FX SWEEP | out + in (LED) | Note On ch3 #11 (0x92 0x0B), 127 / 0 | - |
| scfx_noise | scfx.noise | SOUND COLOR FX NOISE | out + in (LED) | Note On ch3 #12 (0x92 0x0C), 127 / 0 | - |
| scfx_crush | scfx.crush | SOUND COLOR FX CRUSH | out + in (LED) | Note On ch3 #13 (0x92 0x0D), 127 / 0 | - |
| scfx_filter | scfx.filter | SOUND COLOR FX FILTER | out + in (LED) | Note On ch3 #14 (0x92 0x0E), 127 / 0 | - |
| scfx_param | scfx.param | SOUND COLOR FX PARAMETER | out | CC ch3 #24 (0xB2 0x18), 0..127 | - |
| beatfx_left | bfx.beat_left | BEAT < | out + in (LED) | Note On ch3 #15 (0x92 0x0F), 127 / 0 | - |
| beatfx_right | bfx.beat_right | BEAT > | out + in (LED) | Note On ch3 #16 (0x92 0x10), 127 / 0 | - |
| beatfx_tap | bfx.tap | TAP (AUTO) | out + in (LED) | Note On ch3 #17 (0x92 0x11), 127 / 0 | - |
| beatfx_select | bfx.select | BEAT FX selector (14) | out | CC ch3 #25 (0xB2 0x19), 0=delay, 10=echo, 20=ping_pong, 29=spiral, 39=reverb, 49=trans, 59=filter, 68=flanger, 78=phaser, 88=pitch, 98=slip_roll, 107=roll, 117=vinyl_brake, 127=helix | - |
| beatfx_channel | bfx.channel | BEAT FX CH SELECT 1/2/MASTER | out | CC ch3 #26 (0xB2 0x1A), 0=A, 21=B, 42=MIC, 64=AUX, 85=1, 106=2, 127=MASTER | [EffectRack1_EffectUnit1] |
| beatfx_time | bfx.time | TIME | out | CC ch3 #27 (0xB2 0x1B), 0..127 | [EffectRack1_EffectUnit1] super1 |
| beatfx_depth | bfx.level | LEVEL/DEPTH | out | CC ch3 #28 (0xB2 0x1C), 0..127 | [EffectRack1_EffectUnit1] mix |
| beatfx_onoff | bfx.onoff | BEAT FX ON/OFF | out + in (LED) | Note On ch3 #18 (0x92 0x12), 127 / 0 | [EffectRack1_EffectUnit1] group_[Master]_enable |
| phones_cue | hp.cue | CUE (LINK) headphones | out + in (LED) | Note On ch3 #20 (0x92 0x14), 127 / 0 | - |
| phones_mixing | hp.mixing | HEADPHONES MIXING | out | CC ch3 #29 (0xB2 0x1D), 0..127 | [Master] headMix |
| phones_level | hp.level | HEADPHONES LEVEL | out | CC ch3 #30 (0xB2 0x1E), 0..127 | [Master] headGain |
| booth_monitor | booth.level | BOOTH MONITOR | out | CC ch3 #31 (0xB2 0x1F), 0..127 | [Master] booth_gain |
| front_phones_635 | - | PHONES | - | physical connector: no MIDI | - |
| front_phones_35 | - | PHONES | - | physical connector: no MIDI | - |
| rear_power | - | POWER | - | power switch: no MIDI | - |
| rear_master1_l | - | MASTER1 L | - | physical connector: no MIDI | - |
| rear_master1_r | - | MASTER1 R | - | physical connector: no MIDI | - |
| rear_master2_l | - | MASTER2 L | - | physical connector: no MIDI | - |
| rear_master2_r | - | MASTER2 R | - | physical connector: no MIDI | - |
| rear_booth | - | BOOTH | - | physical connector: no MIDI | - |
| rear_kensington | - | KENSINGTON | - | physical connector: no MIDI | - |
| rear_usb_b | - | USB B | - | physical connector: no MIDI | - |
| rear_phono_l | - | PHONO L | - | physical connector: no MIDI | - |
| rear_phono_r | - | PHONO R | - | physical connector: no MIDI | - |
| rear_line_l | - | LINE L | - | physical connector: no MIDI | - |
| rear_line_r | - | LINE R | - | physical connector: no MIDI | - |
| rear_aux_line_l | - | AUX LINE L | - | physical connector: no MIDI | - |
| rear_aux_line_r | - | AUX LINE R | - | physical connector: no MIDI | - |
| rear_aux_portable | - | AUX PORTABLE | - | physical connector: no MIDI | - |
| rear_signal_gnd | - | SIGNAL GND | - | physical connector: no MIDI | - |
| rear_mic1 | - | MIC1 | - | physical connector: no MIDI | - |
| rear_mic2 | - | MIC2 | - | physical connector: no MIDI | - |
| rear_ac_in | - | AC IN | - | physical connector: no MIDI | - |
| (touchscreen) | d1.quantize_beat | QUANTIZE BEAT VALUE (utility) | out | CC ch1 #4 (0xB0 0x04), 0=1/8 beat, 42=1/4 beat, 85=1/2 beat, 127=1 beat | - |
| (touchscreen) | d1.auto_cue | AUTO CUE (touch-hold time) | out + in (LED) | Note On ch1 #36 (0x90 0x24), 127 / 0 | - |
| (touchscreen) | d1.time_mode | TIME/REMAIN (touch) | out + in (LED) | Note On ch1 #37 (0x90 0x25), 127 / 0 | - |
| (touchscreen) | d1.play_mode | PLAY MODE (utility) | out | CC ch1 #5 (0xB0 0x05), 0=SINGLE, 42=CONTINUE, 85=REPEAT, 127=ALL REPEAT | - |
| (touchscreen) | d1.load_lock | LOAD LOCK (utility) | out + in (LED) | Note On ch1 #38 (0x90 0x26), 127 / 0 | - |
| (touchscreen) | d1.needle | overall waveform needle search | out | CC ch1 #7 (0xB0 0x07), 0..127 | [Channel1] playposition |
| (touchscreen) | d1.grid_shift | GRID ADJUST (rotary) | out | CC ch1 #8 (0xB0 0x08), relative: 1..63 forward, 127..65 back | [Channel1] beats_translate |
| (touchscreen) | d1.grid_snap | SNAP GRID(CUE) | out + in (LED) | Note On ch1 #39 (0x90 0x27), 127 / 0 | [Channel1] beats_translate_curpos |
| (touchscreen) | d1.grid_reset | GRID RESET | out + in (LED) | Note On ch1 #40 (0x90 0x28), 127 / 0 | - |
| (touchscreen) | d2.quantize_beat | QUANTIZE BEAT VALUE (utility) | out | CC ch2 #4 (0xB1 0x04), 0=1/8 beat, 42=1/4 beat, 85=1/2 beat, 127=1 beat | - |
| (touchscreen) | d2.auto_cue | AUTO CUE (touch-hold time) | out + in (LED) | Note On ch2 #36 (0x91 0x24), 127 / 0 | - |
| (touchscreen) | d2.time_mode | TIME/REMAIN (touch) | out + in (LED) | Note On ch2 #37 (0x91 0x25), 127 / 0 | - |
| (touchscreen) | d2.play_mode | PLAY MODE (utility) | out | CC ch2 #5 (0xB1 0x05), 0=SINGLE, 42=CONTINUE, 85=REPEAT, 127=ALL REPEAT | - |
| (touchscreen) | d2.load_lock | LOAD LOCK (utility) | out + in (LED) | Note On ch2 #38 (0x91 0x26), 127 / 0 | - |
| (touchscreen) | d2.needle | overall waveform needle search | out | CC ch2 #7 (0xB1 0x07), 0..127 | [Channel2] playposition |
| (touchscreen) | d2.grid_shift | GRID ADJUST (rotary) | out | CC ch2 #8 (0xB1 0x08), relative: 1..63 forward, 127..65 back | [Channel2] beats_translate |
| (touchscreen) | d2.grid_snap | SNAP GRID(CUE) | out + in (LED) | Note On ch2 #39 (0x91 0x27), 127 / 0 | [Channel2] beats_translate_curpos |
| (touchscreen) | d2.grid_reset | GRID RESET | out + in (LED) | Note On ch2 #40 (0x91 0x28), 127 / 0 | - |
| (touchscreen) | mix.ch1.kill_hi | HI kill | out + in (LED) | Note On ch3 #1 (0x92 0x01), 127 / 0 | [EqualizerRack1_[Channel1]_Effect1] button_parameter3 |
| (touchscreen) | mix.ch1.kill_mid | MID kill | out + in (LED) | Note On ch3 #2 (0x92 0x02), 127 / 0 | [EqualizerRack1_[Channel1]_Effect1] button_parameter2 |
| (touchscreen) | mix.ch1.kill_low | LOW kill | out + in (LED) | Note On ch3 #3 (0x92 0x03), 127 / 0 | [EqualizerRack1_[Channel1]_Effect1] button_parameter1 |
| (touchscreen) | mix.ch2.kill_hi | HI kill | out + in (LED) | Note On ch3 #5 (0x92 0x05), 127 / 0 | [EqualizerRack1_[Channel2]_Effect1] button_parameter3 |
| (touchscreen) | mix.ch2.kill_mid | MID kill | out + in (LED) | Note On ch3 #6 (0x92 0x06), 127 / 0 | [EqualizerRack1_[Channel2]_Effect1] button_parameter2 |
| (touchscreen) | mix.ch2.kill_low | LOW kill | out + in (LED) | Note On ch3 #7 (0x92 0x07), 127 / 0 | [EqualizerRack1_[Channel2]_Effect1] button_parameter1 |
| (touchscreen) | mix.ch_fader_curve | CHANNEL FADER CURVE 1/2/3 | out | CC ch3 #20 (0xB2 0x14), 0=1, 64=2, 127=3 | - |
| (touchscreen) | mix.eq_mode | EQUALIZER CURVE EQ/ISOLATOR | out | CC ch3 #21 (0xB2 0x15), 0=EQ, 127=ISOLATOR | - |
| (touchscreen) | mix.master_attenuator | MASTER ATTENUATOR 0/-6/-12 | out | CC ch3 #22 (0xB2 0x16), 0=0 dB, 64=-6 dB, 127=-12 dB | - |
| (touchscreen) | mix.booth_attenuator | BOOTH ATTENUATOR 0/-6/-12 | out | CC ch3 #23 (0xB2 0x17), 0=0 dB, 64=-6 dB, 127=-12 dB | - |
| (touchscreen) | mix.hp_mono | HEADPHONES MONO SPLIT | out + in (LED) | Note On ch3 #8 (0x92 0x08), 127 / 0 | [Master] headSplit |
| (touchscreen) | bfx.quantize | QUANTIZE (EFFECT) | out + in (LED) | Note On ch3 #19 (0x92 0x13), 127 / 0 | - |
| (touchscreen) | br.preview | touch preview (waveform tap) | out + in (LED) | Note On ch3 #34 (0x92 0x22), 127 / 0 | [PreviewDeck1] LoadSelectedTrackAndPlay |
| (touchscreen) | d1.grid_apply | SHIFT GRID | out + in (LED) | Note On ch1 #41 (0x90 0x29), 127 / 0 | - |
| (touchscreen) | d1.hotcue_autoload | HOT CUE AUTO LOAD | out + in (LED) | Note On ch1 #42 (0x90 0x2A), 127 / 0 | - |
| (touchscreen) | d1.needle_lock | NEEDLE LOCK | out + in (LED) | Note On ch1 #43 (0x90 0x2B), 127 / 0 | - |
| (touchscreen) | d1.cue_level | AUTO CUE LEVEL | out | CC ch1 #9 (0xB0 0x09), 0=MEMORY, 16=-36 dB, 32=-42 dB, 48=-48 dB, 64=-54 dB, 79=-60 dB, 95=-66 dB, 111=-72 dB, 127=-78 dB | - |
| (touchscreen) | d1.vsa_mode | VINYL SPEED ADJUST TOUCH/RELEASE | out | CC ch1 #10 (0xB0 0x0A), 0=TOUCH & RELEASE, 64=TOUCH, 127=RELEASE | - |
| (touchscreen) | d2.grid_apply | SHIFT GRID | out + in (LED) | Note On ch2 #41 (0x91 0x29), 127 / 0 | - |
| (touchscreen) | d2.hotcue_autoload | HOT CUE AUTO LOAD | out + in (LED) | Note On ch2 #42 (0x91 0x2A), 127 / 0 | - |
| (touchscreen) | d2.needle_lock | NEEDLE LOCK | out + in (LED) | Note On ch2 #43 (0x91 0x2B), 127 / 0 | - |
| (touchscreen) | d2.cue_level | AUTO CUE LEVEL | out | CC ch2 #9 (0xB1 0x09), 0=MEMORY, 16=-36 dB, 32=-42 dB, 48=-48 dB, 64=-54 dB, 79=-60 dB, 95=-66 dB, 111=-72 dB, 127=-78 dB | - |
| (touchscreen) | d2.vsa_mode | VINYL SPEED ADJUST TOUCH/RELEASE | out | CC ch2 #10 (0xB1 0x0A), 0=TOUCH & RELEASE, 64=TOUCH, 127=RELEASE | - |
| (touchscreen) | d1.stem_drums | STEM DRUMS mute (SHIFT solo) | out + in (LED) | Note On ch1 #44 (0x90 0x2C), 127 / 0 | - |
| (touchscreen) | d1.stem_bass | STEM BASS mute (SHIFT solo) | out + in (LED) | Note On ch1 #45 (0x90 0x2D), 127 / 0 | - |
| (touchscreen) | d1.stem_melody | STEM MELODY mute (SHIFT solo) | out + in (LED) | Note On ch1 #46 (0x90 0x2E), 127 / 0 | - |
| (touchscreen) | d1.stem_fx | STEM FX mute (SHIFT solo) | out + in (LED) | Note On ch1 #47 (0x90 0x2F), 127 / 0 | - |
| (touchscreen) | d1.pm_stems | PAD MODE STEMS (pads 1-4 mute, 5-8 solo) | out + in (LED) | Note On ch1 #48 (0x90 0x30), 127 / 0 | [Channel1] stems |
| (touchscreen) | d2.stem_drums | STEM DRUMS mute (SHIFT solo) | out + in (LED) | Note On ch2 #44 (0x91 0x2C), 127 / 0 | - |
| (touchscreen) | d2.stem_bass | STEM BASS mute (SHIFT solo) | out + in (LED) | Note On ch2 #45 (0x91 0x2D), 127 / 0 | - |
| (touchscreen) | d2.stem_melody | STEM MELODY mute (SHIFT solo) | out + in (LED) | Note On ch2 #46 (0x91 0x2E), 127 / 0 | - |
| (touchscreen) | d2.stem_fx | STEM FX mute (SHIFT solo) | out + in (LED) | Note On ch2 #47 (0x91 0x2F), 127 / 0 | - |
| (touchscreen) | d2.pm_stems | PAD MODE STEMS (pads 1-4 mute, 5-8 solo) | out + in (LED) | Note On ch2 #48 (0x91 0x30), 127 / 0 | [Channel2] stems |
| (touchscreen) | br.rating | track rating (INFO) | out | CC ch3 #42 (0xB2 0x2A), 0=0, 25=1, 51=2, 76=3, 102=4, 127=5 | - |
| (touchscreen) | br.filter_bpm | TRACK FILTER: BPM | out + in (LED) | Note On ch3 #39 (0x92 0x27), 127 / 0 | - |
| (touchscreen) | br.filter_key | TRACK FILTER: KEY | out + in (LED) | Note On ch3 #40 (0x92 0x28), 127 / 0 | - |
| (touchscreen) | br.filter_rating | TRACK FILTER: RATING | out | CC ch3 #43 (0xB2 0x2B), 0=0, 25=1, 51=2, 76=3, 102=4, 127=5 | - |
