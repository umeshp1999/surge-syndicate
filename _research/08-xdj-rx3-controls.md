# XDJ-RX3 control inventory (for a browser DJ console rebuild)

Primary source (OFFICIAL, read in full): AlphaTheta/Pioneer DJ "XDJ-RX3 Instruction Manual" DRI1702-C (127 pp).
Fetched as PDF: https://docs.pioneerdj.com/manuals/XDJ_RX3_DRI1702C_manual.pdf
(HTML copy: https://downloads.support.alphatheta.com/manuals/all-in-one-dj-systems/XDJ-RX3/XDJ-RX3_DRI1702C_manual ; manual index https://support.pioneerdj.com/hc/en-us/articles/11949532807193-Manuals ; product page https://www.pioneerdj.com/en/product/all-in-one-system/xdj-rx3/black/ ; specs https://www.pioneerdj.com/en/product/all-in-one-system/xdj-rx3/black/specifications/ ; support https://support.alphatheta.com/en-US/products/4416587179673).
Secondary (unofficial, hints only): VirtualDJ layout pages https://virtualdj.com/manuals/hardware/pioneer/xdjrx3/layout/deck.html, .../mixer.html. Retailer listings for "10.1 inch WXGA".
Tags: [M] = stated in the official manual. [U] = NOT verifiable from the official manual (inferred / secondary / typical hardware behaviour). Page numbers = manual pages.

KEY SCOPING FACT: in standalone mode the RX3 has NO sampler, NO keyboard/key-shift pads, NO pad FX bank, NO 8-beat loop button. Pad modes are only HOT CUE/GATE CUE, BEAT LOOP/BEAT LOOP 2, SLIP LOOP/RELEASE FX, BEAT JUMP/BEAT JUMP 2 [M p76]. Only 2 decks natively (4-deck only as a software-control view, see 3.5). The brief's SAMPLER/KEYBOARD/KEY SHIFT/PAD FX are not on this unit.

---
## 1. Dimensions, screen, layout

- Max external size W x H x D: 728.1 x 118.4 x 469.5 mm (28.7 x 4.7 x 18.5 in) [M p122]. Weight 9.3 kg. Ratio footprint ~ 1.55:1 (W:D).
- Touch screen: 10.1 inch [official overview/news pages, not in manual]; resolution not in the manual - retailer says WXGA, i.e. 1280 x 800 [U]. Jog display: round colour LCD in each jog centre (artwork up to 800x800 px JPEG) [M p115].
- Audio: 44.1 kHz, 24-bit converters; USB 2 ports (A), 1 USB-B [M p122-123].
- Zones: top panel (items 1-12 in the manual), front panel (PHONES), rear panel.

Top-panel numbering [M p19]: 1 MIC section, 2 Browse section + touch screen, 3 USB section, 4 Deck section (x2), 5 Performance Pad section (x2), 6 Jog wheel section (x2), 7 AUX section, 8 Headphones section, 9 Sound Color FX section, 10 Channel/Master section, 11 Beat FX section, 12 Booth section.

ASCII map (approximate; exact pixel positions are NOT in the text of the manual - derived from the diagram's numbering and the product photos [U]):

```
+--------------------------------------------------------------------------------+
| [MIC: sel,EQ HI/LO,LVL1/2]  [   10.1" TOUCH SCREEN (waveforms)   ] [USB1 USB2  ]|
| [AUX: sel, trim, signal ]   [  + SOURCE BROWSE TAGLIST PLAYLIST  ] [MASTER REC ]|
|                             [  SEARCH MENU BACK TAG TRACK FILTER ] [TRACK MARK ]|
|                             [  SHORTCUT  ROTARY  LOAD1 LOAD2     ] [USB STOPs  ]|
+------------------+-------------------------------+-----------------------------+
| DECK 1           |  MIXER                        | DECK 2                      |
| deck buttons     |  CH1 | CH2   (TRIM, EQ x3,    | deck buttons (mirrored)     |
| (LOOP/CUE/PLAY)  |  COLOR, CUE, level meter)     |                             |
| TEMPO slider     |  SOUND COLOR FX x6 + PARAM    | TEMPO slider                |
| JOG WHEEL+LCD    |  BEAT FX (sel,ch,TIME,DEPTH)  | JOG WHEEL+LCD               |
| JOG ADJ/VINYL    |  PHONES MIX/LEVEL, BOOTH      | JOG ADJ/VINYL               |
| 8 PADS + 4 MODES |  MASTER LEVEL + meter         | 8 PADS + 4 MODES            |
|                  |  CH FADERS, CROSSFADER, CURVE |                             |
+------------------+-------------------------------+-----------------------------+
 front panel: 2x PHONES jacks (1/4" + 3.5 mm).  rear: see 2.12
```
Deck-1 is left, Deck-2 right (crossfader [<A] = DECK 1, [B>] = DECK 2) [M p87]. Sound Color FX and Beat FX sit in the mixer column between the decks (the manual's cover shows FX names printed around the Beat FX knob).

---
## 2. Control table (names as printed in the manual)

Types: B=button, K=knob, F=fader/slider, E=encoder, S=switch, T=touch, I=indicator, J=jack.
Colours: the manual states LED colours only where listed; others are [U] (use a single LED colour in the rebuild and say so).

### 2.1 MIC section (top left)
| # | Control | Type | Function / states |
|---|---|---|---|
|1|MIC OFF / ON / TALK OVER selector|S 3-pos|OFF mutes; ON on; TALK OVER: when mic input >= -10 dB, all non-mic audio ducked by -24 dB [M p92]|
|2|MIC indicator|I|off = mic off; lit = on; BLINKS = talkover on [M p92]|
|3|MIC EQ HI|K|-12 to +12 dB, shelf @10 kHz [M p92,123]; applies to both MIC1/MIC2 inputs|
|4|MIC EQ LOW|K|-12 to +12 dB @100 Hz [M]|
|5|LEVEL MIC 1|K|mic 1 volume [M]|
|6|LEVEL MIC 2|K|mic 2 volume [M]|
Utility: MIC OUT TO BOOTH on/off (default ON), MIC OUT TO MASTER REC on/off (ON) [M p115-116].

### 2.2 Browse section + touch screen (top centre)
| # | Control | Type | Function |
|---|---|---|---|
|7|Touch screen|T|see section 3 [M p22-29]|
|8|SOURCE|B|opens SOURCE screen (list of USB1/USB2, PC/rekordbox LINK, SOFTWARE CONTROL) [M p22,35]|
|9|BROWSE|B|opens browse screen (categories/folders, track list with preview waveforms) [M p23]|
|10|TAG LIST|B|opens Tag List (max 100 tracks per USB; no duplicates) [M p45]|
|11|PLAYLIST|B|opens playlist screen [M p35]|
|12|SEARCH|B|opens Search screen with on-screen keyboard; multiple keywords split by space; AND / NARROW DOWN [M p38]|
|13|MENU/UTILITY|B|short press: context menu (sort menu on track list, delete menu in History, TAGLIST MENU etc.); PRESS AND HOLD: UTILITY screen [M p37,44,112]|
|14|BACK|B|up one level; press and hold: highlight top level [M p30]|
|15|TAG TRACK/REMOVE|B|adds/removes highlighted or loaded track to Tag List; hold on Tag List screen removes the track [M p46-47]|
|16|Rotary selector|E + press|turn = move cursor; press = confirm / open track menu (CANCEL, LOAD TO DECK 1, LOAD TO DECK 2, CUE/LOOP LIST); PRESS-AND-HOLD: Alphabet Jump (alphabetical lists) or Page Jump (other lists) on track lists; on waveform screen press-and-hold toggles ZOOM / GRID ADJUST; turn in Zoom = zoom both waveforms, in Grid Adjust = move beatgrid; used to edit star rating on INFO screen [M p26,30,39,41,43,75]|
|17|TRACK FILTER/EDIT|B|press: apply the current filter (BPM, key, rating, colour, rekordbox tags); hold: filter edit screen (incl. MASTER DECK to read BPM/key of sync master) [M p40]|
|18|SHORTCUT|B|toggles SHORTCUT screen (section 3.6) [M p118]|
|19|LOAD 1|B|loads highlighted track to Deck 1; pressing twice on a playing track = Instant Doubles; in SOFTWARE CONTROL screen: puts the deck into control mode [M p42,74,110]|
|20|LOAD 2|B|same for Deck 2 [M]|
Note: with [LOAD LOCK]=LOCK you cannot load onto a playing deck [M p113]. Loading when Auto Cue is on stops at the cue; track menu LOAD TO DECK starts playback [M p43].

### 2.3 USB section (top right)
| # | Control | Type | Function |
|---|---|---|---|
|21|USB 1 port|J|[M p33]|
|22|USB 2 port|J|recording target for MASTER REC [M p57]|
|23|USB 1 indicator|I|blinks while communicating [M]|
|24|USB 2 indicator|I|same [M]|
|25|USB 1 STOP|B|HOLD until indicator stops blinking, then safe to remove [M p34]|
|26|USB 2 STOP|B|same [M]|
|27|MASTER REC (WAKE UP)|B|starts/stops recording of the master out to REC***.WAV on USB 2; blinks while recording; also wakes unit from POWER MANAGEMENT off mode (20 min default) [M p57,117]|
|28|TRACK MARK|B|splits the recording into a new file during recording [M p57]|

### 2.4 Deck section (PER DECK; 2 decks, mirrored) - labels exactly as in manual [M p52]
| # | Control | Type | Function / states / SHIFT |
|---|---|---|---|
|D1|LOOP IN/4 BEAT (IN ADJUST)|B|playing: sets cue point (and loop-in if pressed as the first loop press); press-and-hold during play: 4-beat auto loop (BPM 120 if undetected); during loop: enters in-point fine adjust (SEARCH buttons / jog, +-30 frames; exits on 2nd press or 10 s idle); SHIFT+press during loop: Retrigger (return to loop-in and loop) [M p62,65-67]|
|D2|LOOP OUT (OUT ADJUST)|B|sets loop-out, loop starts; during loop: out-point fine adjust [M p65-66]|
|D3|RELOOP/EXIT|B|during loop: cancel; press again: reloop from loop-in; also cancels Beat Loop pads [M p67,81]|
|D4a|CUE/LOOP CALL ◄ (LOOP 1/2X)|B|recalls previous saved cue/loop; during loop: halves loop length [M p63,66]|
|D4b|CUE/LOOP CALL ► (LOOP 2X)|B|recalls next saved cue/loop; during loop: doubles loop [M p63,67]|
|D5|DELETE|B|after calling up a saved cue/loop: deletes it (saved Active Loop also removed) [M p64,69]|
|D6|MEMORY|B|saves the current cue point or loop to the track [M p63,68]|
|D7|QUANTIZE|B|toggles quantize; Quantize beat value 1/8, 1/4, 1/2, 1 (default 1, in Utility/Shortcut); not usable on unanalysed tracks; screen shows QUANTIZE in red (active) or grey [M p27,70,113]|
|D8|SLIP|B|toggles Slip mode; lit when on, BLINKS while slip is in use; SLIP FLASHING utility makes usable buttons blink; waveform: yellow line = audible position, white line (overall wave) = background position [M p71-72,114]|
|D9|DIRECTION (REV)|B|reverse play; lit during reverse / Slip Reverse; slip reverse auto-ends after 8 beats [M p54,71]|
|D10a|TRACK SEARCH ◄◄|B|press: jump to start of track playing; press twice: previous track; with jog turn: fast track cycling [M p55,59]|
|D10b|TRACK SEARCH ►►|B|start of next track [M p55]|
|D11a|SEARCH ◄|B|hold = fast reverse; during pause nudges pause position (0.5 frame fine adjust); with jog = extra-fast [M p55,59,62]|
|D11b|SEARCH ►|B|hold = fast forward; same pause nudge [M]|
|D12|SHIFT|B|modifier (see SHIFT list in 2.9)|
|D13|CUE|B|paused: sets cue point at position; playing: returns to cue and pauses; hold = Cue Point Sampler (plays while held; press PLAY while holding to keep playing) [M p62-63]. Auto Cue (see 4) [M p64]|
|D14|PLAY/PAUSE ▶/❚❚|B|play/pause; in Vinyl mode pause = brake-to-mute, Normal mode = intermittent sound [M p53]|
|D15|BEAT SYNC/INST.DOUBLES|B|tap: beat sync on/off; HOLD: Instant Doubles (copy other deck's track and position) [M p73-74]; screen SYNC indicator on jog display|
|D16|MASTER|B|sets this deck as sync master; jog display MASTER indicator and screen MASTER indicator [M p73,27,29]|
|D17|TEMPO ±6/±10/±16/WIDE|B|cycles range ±6 (0.02% step) > ±10 (0.05%) > ±16 (0.05%) > WIDE ±100% (0.5% step; -100% stops the track) [M p55]|
|D18|MASTER TEMPO|B|lit = key lock on [M p56]|
|D19|TEMPO slider|F|+ side faster, - side slower (direction per manual: [+] increases speed) [M p55]; screen shows range and playback speed % [M p27-28]|
Per deck: 21 controls (20 buttons + 1 slider; the CUE/LOOP CALL pair counted as 2, SEARCH and TRACK SEARCH as 2 each).

### 2.5 Jog wheel section (PER DECK) [M p58]
| # | Control | Type | Function |
|---|---|---|---|
|J1|Jog display|I (round LCD)|see 3.4|
|J2|Jog wheel (-REV / +FWD) with touch-sensitive metal top|E + touch sensor|Vinyl mode: touching the top stops/scratches; outer ring = pitch bend (clockwise faster). Normal mode: top-touch behaves like outer ring (bend). Paused: turning moves pause position, 1 revolution = 1.8 s. With SEARCH held: super-fast search; with TRACK SEARCH held: fast track cycling [M p59]|
|J3|JOG ADJUST|K|weight/torque of the wheel; CW heavier, CCW lighter [M p60]|
|J4|VINYL SPEED ADJ. ON/OFF|B|toggles the vinyl speed adjust (start/stop ramp) set in SHORTCUT screen / Utility VINYL SPEED ADJUST = TOUCH&RELEASE, TOUCH, RELEASE [M p60-61]|
|J5|JOG MODE (VINYL)|B|toggles Vinyl mode (lit) / Normal mode [M p59]|

### 2.6 Performance Pad section (PER DECK) [M p76-84]
Mode buttons (labels as printed; the parenthesis name = SHIFT/second function):
| # | Control | Behaviour |
|---|---|---|
|P1|HOT CUE/CALL (GATE CUE)|HOT CUE mode; press again in Hot Cue mode = GATE CUE mode; press-and-hold in Hot Cue mode = manual call-up (pads with saved Hot Cues blink; press blinking pad to load that Hot Cue)|
|P2|BEAT LOOP (BEAT LOOP 2)|BEAT LOOP mode; press in Beat Loop mode toggles to BEAT LOOP 2|
|P3|SLIP LOOP (RELEASE FX)|SLIP LOOP mode; press again = RELEASE FX mode|
|P4|BEAT JUMP (BEAT JUMP 2)|BEAT JUMP mode; manual says "press BEAT LOOP (BEAT LOOP 2) in Beat Jump mode to switch to Beat Jump 2" - likely a typo for BEAT JUMP (BEAT JUMP 2) [U: confirm on hardware]|
|P5|SHIFT (pad-section copy of the deck SHIFT)|used with pads (delete hot cue; hold Release FX)|
|P6-P13|8 Performance Pads|2 rows x 4; function by mode below|

Pad assignment (row1 left-to-right / row2) [M]:
- HOT CUE: A B C D / E F G H (up to 8 per track). Press empty pad (play or pause) = set Hot Cue (during a loop it sets a loop instead). Press set pad = play from it (loop starts if it holds a loop). SHIFT+pad = delete. Pad colour: HOT CUE COLOR=OFF: cue = green, loop = orange; HOT CUE COLOR=ON: fixed rekordbox button colour; unset = unlit. Slip Hot Cue: with Slip on, hold ends after 4 beats and returns to ghost position. HOT CUE AUTO LOAD (OFF / rekordbox SETTING / ON) [M p77-80,113].
- GATE CUE: while paused, hold pad = play from Hot Cue until release; PLAY during hold latches playback.
- BEAT LOOP: 1/4, 1/2, 1, 2 / 4, 8, 16, 32 beats. Pad blinks during the loop; pressing the blinking pad or RELOOP/EXIT cancels. BPM 120 if undetected [M p81].
- BEAT LOOP 2: 3/4, 1, 3/2, 3 / 5, 6, 7, 9 beats [M p81].
- SLIP LOOP: 1/16, 1/8, 1/4, 1/2 / 1, 2, 1/3 (as printed, probably a mis-OCR of 1) ... manual text reads "1 beat, 2 beats, 1/3 beat, 3/4 beat" for the lower row [M p82; the 1/3 value is odd - [U] verify]. Loop lasts while pad held; normal playback continues underneath (works even if SLIP is off).
- RELEASE FX: V.BRAKE SHORT, B.SPIN SHORT, ECHO OUT, MUTE / V.BRAKE LONG, B.SPIN LONG, BUILD UP, DUCKING. Effect while held; SHIFT+pad latches after release. V.BRAKE = gradual slow-down to stop; B.SPIN = fast reverse then stop; ECHO OUT = 1-beat loop fading out; BUILD UP = loop length progressively shortened; MUTE; DUCKING = beat-synced volume duck with fade [M p83].
- BEAT JUMP: 1 beat REV, 1 beat FWD, 2 beats REV, 2 beats FWD / 4 REV, 4 FWD, 8 REV, 8 FWD. BEAT JUMP 2: 1/2 REV, 1/2 FWD, 2 REV, 2 FWD / 4 REV, 4 FWD, 16 REV, 16 FWD [M p84 - 2nd-mode values read from garbled diagram text; row 1 looks like 1/2 beat REV, 1/2 FWD, 2 beats REV, 2 FWD [U partly]]. During a loop, Beat Jump moves the loop (Loop Move). Jog display shows direction and beats on jump [M p29].
- Pad LED colours per mode other than Hot Cue: not stated [U].

### 2.7 Channel section (PER CHANNEL, CH1 and CH2) [M p85-88]
| # | Control | Type | Function |
|---|---|---|---|
|C1|Input selector switch|S 3-pos|DECK (1 or 2) / LINE / PHONO per channel [M]|
|C2|TRIM|K|input gain [M]|
|C3|EQ/ISO HI|K|EQUALIZER (default): -26 dB to +6 dB; ISOLATOR: kill-to -inf to +6 dB; shelves 20 kHz (hi), 1 kHz (mid), 20 Hz (low) per spec [M p85,122]|
|C4|EQ/ISO MID|K|same, see above [M]|
|C5|EQ/ISO LOW|K|same [M]|
|C6|COLOR|K|Sound Color FX amount for that channel (see 2.9/4); with no FX selected: [U] none (manual states COLOR adjusts the effect)|
|C7|CUE (headphone cue) |B|sends channel pre-fader to headphones; lit = on [M p90]|
|C8|Channel level indicator|I (meter)|level BEFORE the channel fader [M p86]|
|C9|Channel fader|F|channel volume; curve = CHANNEL FADER CURVE 1/2/3 (default CURVE2) in Utility/Shortcut [M p86,115]|
Per channel: 9 controls (x2 = 18). Meter segment count/colours: not stated [U].

### 2.8 Master / crossfader (centre bottom) [M p86-87]
| # | Control | Type | Function |
|---|---|---|---|
|M1|Crossfader|F|[<A] = Deck 1 ... [B>] = Deck 2; per curve switch|
|M2|CROSSFADER CURVE|S 3-pos|THRU (crossfader bypassed) / two curves: gradual (smooth) and steep (sharp/cut) [M - icons lost in text extraction; THRU, gradual, steep]|
|M3|MASTER LEVEL|K|master out volume (MASTER1/2); MASTER ATTENUATOR 0/-6/-12 dB in Utility [M p115]|
|M4|Master level indicator|I (meter)|master level to MASTER 1/2 [M]|
|M5|CLIP indicator|I|blinks when master output clips [M]|

### 2.9 Sound Color FX section [M p96-99]
| # | Control | Type | Function |
|---|---|---|---|
|S1-S6|SOUND COLOR FX buttons: SPACE, DUB ECHO, SWEEP, NOISE, CRUSH, FILTER|B (one-of)|select effect; selected button BLINKS; effect applies to CH1 and CH2; press same button again = off|
|S7|PARAMETER|K|quantitative parameter (see section 4)|
|S8|COLOR (per channel, = C6)|K|effect amount/direction per channel|
Manual's printed order is SPACE, DUB ECHO, SWEEP, NOISE, CRUSH, FILTER (6 effects).

### 2.10 Beat FX section [M p100-109]
| # | Control | Type | Function |
|---|---|---|---|
|B1|BEAT ◄ (left)|B|beat fraction smaller|
|B2|BEAT ► (right)|B|beat fraction larger (1/16 ... 16 or 64 beats depending on effect, see 4)|
|B3|TAP (AUTO)|B|tap 2+ times = manual BPM (beat fraction then reset to 1/1); hold TAP + turn TIME = BPM +-1; hold TAP + BEAT buttons = BPM +-0.1; SHIFT+TAP = back to AUTO (default after power-on). On screen BPM shown green + [TAP] in manual mode [M p102,26]|
|B4|Beat FX selector switch|S rotary, 14 positions|printed names: DELAY, ECHO, PING PONG, SPIRAL, REVERB, TRANS, FILTER, FLANGER, PHASER, PITCH, SLIP ROLL, ROLL, VINYL BRAKE, HELIX [M cover/p100]. If Beat FX Bank slots are registered, touching a slot selects the effect|
|B5|Beat FX channel selector switch|S|selects channel to apply to: [1], [2] and a third position (MASTER) [M states [1],[2]; the MASTER position is [U]]|
|B6|TIME|K|effect time (ms)|
|B7|LEVEL/DEPTH|K|fully CCW = original sound only; wet/dry or depth per effect|
|B8|ON/OFF|B|turns FX on; button BLINKS while on|
Touch controls on the waveform screen: [BEAT FX] tab shows Beat FX Bank (4 slots; register by selecting an FX with the selector then touching an empty slot; saved over power-off) and X-PAD (touch = FX on while touched, drag adjusts time + quantitative parameter) [M p101-102,109]. QUANTIZE (EFFECT) toggle on SHORTCUT screen snaps FX on/off to the beat grid [M p103].
Notes: with channel selector on 1 or 2 you cannot monitor the effected sound via the CUE button [M p108]. The effect tail stays if the channel fader is 0 [M p108].

### 2.11 Headphones / Booth / AUX
| # | Control | Type | Function |
|---|---|---|---|
|H1|CUE (LINK)|B|monitor master; also on the browse screen engages touch preview [M p42,90] (headphone cue button)|
|H2|MIXING|K|balance CUE (channel) <-> MASTER in headphones [M p90]|
|H3|LEVEL|K|headphone volume [M]|
|H4|PHONES jack x2 (front)|J|1/4" TRS and 3.5 mm; using both at once may reduce quality/volume [M p20]. HEADPHONES MONO SPLIT/STEREO option [M p116]|
|K1|BOOTH MONITOR|K|booth output volume; BOOTH MONITOR ATTENUATOR 0/-6/-12 dB [M p91,115]|
|A1|AUX OFF/LINE/PORTABLE|S 3-pos|selects AUX LINE (RCA) or AUX PORTABLE (3.5 mm) [M p94]|
|A2|SIGNAL indicator|I|lit when signal present [M]|
|A3|AUX TRIM|K|AUX input volume [M]|
|(CUE cluster)|The cover art shows three "CUE" labels: CH1 CUE, headphone CUE (LINK), CH2 CUE|—|[M cover]|

### 2.12 Rear and front panel (non-interactive in a web console; list for completeness) [M p20-21]
Power button, MASTER 1 (balanced XLR), MASTER 2 (RCA), BOOTH (6.35 mm TRS), Kensington slot, USB-B (to PC/Mac), PHONO (RCA x2), LINE (RCA x2), AUX LINE (RCA), AUX PORTABLE (3.5 mm), Signal GND, MIC 1 / MIC 2 (XLR or 6.35 TRS combo), AC IN. Front: PHONES x2. Per spec the unit has 2 PHONO, 2 LINE input pairs [M p123].

### SHIFT functions found in the manual (complete list I could verify)
SHIFT+LOOP IN/4 BEAT = Retrigger loop [M p67]; SHIFT+pad (Hot Cue mode) = delete Hot Cue [M p79]; SHIFT+pad (Release FX) = latch effect [M p83]; SHIFT+TAP (AUTO) = auto BPM [M p102]. Other SHIFT-labelled alternates are printed in parentheses on the buttons: (IN ADJUST), (OUT ADJUST), CUE/LOOP CALL (LOOP 1/2X)/(LOOP 2X), (GATE CUE), (BEAT LOOP 2), (RELEASE FX), (BEAT JUMP 2), (REV) etc. The manual describes the parenthesised functions without always stating "SHIFT" explicitly (e.g. Gate Cue and Beat Loop 2 are reached by repeated press), so which function truly needs SHIFT versus repeat-press is [U] for: HOT CUE/GATE CUE, BEAT LOOP 2, SLIP LOOP/RELEASE FX, BEAT JUMP 2, LOOP 1/2X and 2X, DIRECTION. Verify on hardware or a video before final mapping.

---
## 3. Touch screen UI

### 3.1 SOURCE screen [M p22]
Device icons (with user BACKGROUND COLOR), device name, device information; for a USB: MY SETTINGS MENU > LOAD (call up saved settings), BACKGROUND COLOR, WAVEFORM COLOR. Entries: USB 1, USB 2, rekordbox LINK (PC/Mac), SOFTWARE CONTROL.

### 3.2 Browse / Playlist / Tag List / Search screens [M p23-24,45-51]
- Category column (user selects which categories in rekordbox: e.g. artist, BPM, key, history, playlist, colour...), device icon, breadcrumb "next level up", track list with per-row PREVIEW waveform + artwork + track columns; if no rekordbox library on the USB, shows plain folder/file hierarchy (8 levels max).
- Header: countdown timer (white, red under 5 min), Master Rec timer, INFO toggle (detail panel), user setting categories panel.
- Bottom: playback status display of both loaded decks.
- Touch the preview waveform = Touch Preview in headphones (CUE(LINK) button on). Touch a track = shows [LOAD] to load. History: tracks played ~1 min recorded, max 999, shown green.
- Sort menu (MENU/UTILITY): items set in rekordbox, always includes [BPM (UNSORTED)]. Key column icons of tracks related to the master deck's key shown green.

### 3.3 Playback (waveform) screen [M p25-28] - item numbers from the manual
1 Countdown timer (touch for timer settings); 2 Deck information: device, KEY, beat countdown (bars/beats to nearest saved cue), loop icon + beats; touch DECK 1/DECK 2 to switch active deck; 3 Pad-mode status OR Beat FX controls (touch STATUS/BEAT FX); 4 Enlarged (detail) waveform with cue/loop/hot cue marks; 5 Master Rec timer; 6 INFO; 7 Beat FX name; 8 channel; 9 BPM for Beat FX (green + TAP when manual); 10 time/beat parameter; 11 QUANTIZE indicator (Beat FX; white active, grey inactive); 12 ZOOM/GRID mode indicator; 13 STATUS/BEAT FX tab; 14 track number (01-999); 15 play-mode indicator (CONTINUE/SINGLE/REPEAT/ALL REPEAT); 16 QUANTIZE indicator (deck; red active/grey) + beat value; 17 On Air display (red "waves" when deck is audible on master); 18 deck number; 19 AUTO CUE indicator; 20 A. HOT CUE indicator (red when ON, white when "rekordbox SETTING"); 21 track name; 22 time display (elapsed/remaining; touch = toggle TIME/REMAIN; touch-and-hold = Auto Cue on/off); 23 playback-speed adjust range; 24 MASTER indicator; 25 BPM (deck); 26 playback speed %; 27 Overall waveform.
- Two decks' waveforms are shown stacked (Deck 1 top, Deck 2 below) - layout inferred from item numbering [U exact pixels].
- Overall waveform: bar graph with white playhead; elapsed part lit (TIME) or remaining lit (REMAIN); blinks under 30 s remaining, faster under 15 s; scale marks every 30 s OR phrase meter (WAVEFORM DIVISIONS = TIME SCALE / PHRASE, default PHRASE); saved cue/loop/hot cue marks above, set ones below; Slip: yellow = audible, white = background; touch/slide on it = needle search (NEEDLE LOCK can restrict to paused/touching jog top).
- Enlarged waveform: playhead position CENTER or LEFT (default LEFT), zoom via rotary selector, analyzed beatgrid, cues/loops/hot cues, colours from rekordbox hot cue colours; WAVEFORM COLOR selectable on SHORTCUT screen.
- Beatgrid adjust (press-and-hold rotary or touch-hold ZOOM/GRID): turn rotary to shift grid; touch [SNAP GRID(CUE)] (first beat to cue), [SHIFT GRID] (apply synchronisation bend offsets), [<1/2] / [1/2>] (half-beat), [RESET] [M p75].
- Touch gestures actually in the manual: tap item, tap track -> [LOAD], tap preview waveform (monitor), tap/slide on overall waveform (seek), tap time display (TIME/REMAIN), long-press time display (Auto Cue), long-press ZOOM/GRID, tap DECK 1/2 label, tap STATUS/BEAT FX, tap Beat FX Bank slot, touch/drag X-PAD, tap INFO. Pinch / swipe-to-scroll gestures are NOT described in the manual [U].

### 3.4 Jog display (round LCD, per deck) [M p29]
1 SLIP indicator; 2 artwork / loop beats / Beat Jump direction + number of beats; 3 SYNC indicator; 4 playback-point indicator (rotating, stops when paused); 5 VINYL indicator; 6 cue/loop/Hot Cue point indicator on the ring; 7 MASTER indicator.

### 3.5 INFO screen, SOFTWARE CONTROL, timer
INFO: deck switch; detailed track info (genre, BPM, key, rating, comments, etc); select an item to run Information Jump (search same genre/BPM). Rating editable with rotary. SOFTWARE CONTROL: LOAD 1/LOAD 2 puts a deck in MIDI control mode; touching the deck number on the waveform screen toggles control between decks 1/3 and 2/4 (4-deck only in controlled software) [M p110-111]. MIXER MODE = XDJ-RX3 (standalone mixer) or MIDI CONTROL [M p116].

### 3.6 SHORTCUT screen [M p118-121] and UTILITY menu [M p112-117]
SHORTCUT: DECK SETTING (TIME/REMAIN, AUTO CUE, LOAD LOCK, QUANTIZE BEAT VALUE, HOT CUE AUTO LOAD), LCD BRIGHTNESS + JOG LCD BRIGHTNESS, VINYL SPEED ADJUST per deck ([<]/[>] + ON), device settings (WAVEFORM COLOR, MY SETTINGS LOAD), MIXER SETTING (EQUALIZER CURVE, QUANTIZE (EFFECT), HEADPHONES MONO SPLIT/STEREO, MIXER MODE, CHANNEL FADER CURVE).
UTILITY (hold MENU/UTILITY), categories DECK / MIXER / GENERAL. DECK: LOAD LOCK (UNLOCK*/LOCK), NEEDLE LOCK (UNLOCK/LOCK*), QUANTIZE BEAT VALUE (1/8,1/4,1/2,1*), HOT CUE AUTO LOAD (OFF, rekordbox SETTING, ON*), HOT CUE COLOR (OFF*/ON), AUTO CUE LEVEL (-78..-36 dB, MEMORY*), SLIP FLASHING (OFF/ON*), ON AIR DISPLAY (OFF/ON*), VINYL SPEED ADJUST, PLAY MODE (CONTINUE, SINGLE*, REPEAT, ALL REPEAT), WAVEFORM CURRENT POSITION (CENTER, LEFT*), WAVEFORM DIVISIONS (TIME SCALE, PHRASE*), IMAGE ON JOG DISPLAY (ARTWORK*, CUSTOM IMAGE). MIXER: EQUALIZER CURVE (EQUALIZER*/ISOLATOR), CHANNEL FADER CURVE (CURVE1/2*/3), MASTER ATTENUATOR, BOOTH MONITOR ATTENUATOR (-12/-6/0*), MIC OUT TO BOOTH, MIC OUT TO MASTER REC, HEADPHONES MONO SPLIT/STEREO (STEREO*), MIXER MODE (XDJ-RX3*, MIDI CONTROL). GENERAL: LANGUAGE, LCD BRIGHTNESS (1-5, 3*), JOG LCD BRIGHTNESS, SCREEN SAVER (ON*: starts after 5 min no track / 100 min paused), TOUCH DISPLAY CALIBRATION, POWER MANAGEMENT (NEVER / 20min*), VERSION No. (* = factory default).

---
## 4. Audio-behaviour notes for emulation

- Tempo: ranges ±6% (0.02% step), ±10% (0.05%), ±16% (0.05%), WIDE ±100% (0.5%). Tempo slider [+] = faster. At WIDE -100% the track stops. Playback speed % and range shown on screen [M p55]. Fader travel length / physical mm: not stated [U].
- Master Tempo (key lock): ON keeps pitch while tempo changes; OFF = varispeed (pitch moves with tempo). Algorithm not documented [U].
- Beat Sync: needs rekordbox-analysed tracks. First deck that plays an analysed track becomes sync master (or press MASTER). Pressing BEAT SYNC on the other deck matches BPM AND beat phase. If the TEMPO slider position differs from playing BPM after sync, the sync tempo is kept until the slider is moved so BPM matches or the track is reloaded. Hold BEAT SYNC = Instant Doubles; double-press LOAD does the same [M p73-74]. In the rebuild: pre-analyse tracks (BPM + first-beat offset) to emulate.
- Quantize (deck): cue, loop in/out, Hot Cue snap to nearest beat; also Hot Cue, loop, reverse and Slip stay in rhythm. Beat value 1/8,1/4,1/2,1 beat [M p70,113]. Not on unanalysed tracks.
- Loops: manual loop in/out; auto 4-beat loop (hold LOOP IN); halve / double with CUE/LOOP CALL buttons; fine-adjust +-30 frames; retrigger; reloop; Active Loop (saved, auto-starts when playback passes it); Emergency Loop (unit auto-loops a beat loop if the next track cannot start at track end). Beat Loop pads 1/4 to 32 beats, Beat Loop 2: 3/4, 1, 3/2, 3, 5, 6, 7, 9 beats; Slip Loops 1/16 to 1/2 beat plus 1, 2 (and the odd values above). Default BPM 120 when no BPM.
- Slip: ghost playback continues during Slip Pause, Scratch, Loop, Reverse (auto-ends after 8 beats), Hot Cue (auto-ends after 4 beats); on exit, audio resumes at the ghost position.
- Vinyl vs Normal jog: see J2; 1.8 s per revolution when paused [M p59]; pause position fine step 0.5 frame; VINYL SPEED ADJUST changes the stop/start ramp (exact ms not stated [U]).
- Auto Cue: on load or Track Search, cue is set just before first sound; threshold -78 to -36 dB or MEMORY (nearest saved cue) [M p64,113].
- Play mode: CONTINUE loads/plays next track at end (turns Auto Cue off), SINGLE stops, REPEAT repeats track, ALL REPEAT repeats category/folder.
- EQ: 3-band; EQUALIZER = -26 dB (not full kill) to +6 dB; ISOLATOR = full-kill (-inf) to +6 dB; centre/shelf freqs 20 kHz / 1 kHz / 20 Hz in the spec sheet [M p122]; crossover frequencies/slopes not published [U]. MIC EQ ±12 dB @10 kHz / 100 Hz.
- Faders: CHANNEL FADER CURVE 1/2/3 (curve shapes not published [U], CURVE2 default); crossfader: THRU / two curves [U shapes]. Crossfader assignment is fixed to Deck 1 = A side, Deck 2 = B side [M].
- TALK OVER: mic >= -10 dB ducks everything except mic by 24 dB.
- Master: MASTER LEVEL, master attenuator 0/-6/-12 dB, clip indicator; booth attenuator; headphone MIXING knob (CUE = channel only, MASTER = master only), STEREO or MONO SPLIT cue.
- Sound Color FX (one at a time, applies to CH1 and CH2, per-channel COLOR knob amount; PARAMETER knob shared) [M p97-99]:
  - SPACE: reverb. COLOR CCW: reverb on mids + highs; CW: reverb on mids + lows. PARAMETER = feedback.
  - DUB ECHO: decaying echo. COLOR CCW: echo on mids; CW: echo on highs. PARAMETER = feedback.
  - SWEEP: gate effect (CCW, tighter/quieter) or bandpass filter (CW, bandwidth narrows). PARAMETER = effect level.
  - NOISE: filtered white noise mixed in. COLOR CCW: lower noise cutoff; CW: higher cutoff. PARAMETER = noise volume.
  - CRUSH: bit-crush style distortion. COLOR CCW: more distortion; CW: crushed sound through a high-pass filter. PARAMETER = effect level.
  - FILTER: COLOR CCW = low-pass cut-off lowers; CW = high-pass cut-off rises; PARAMETER = resonance.
  - Centre detent of COLOR = bypass (implied, standard; not stated) [U].
- Beat FX (BPM from track or TAP; effect time = beat fraction x beat length, or TIME knob in ms; LEVEL/DEPTH CCW-all-the-way = dry) [M p104-108]:

| Effect | BEAT fraction | TIME | LEVEL/DEPTH | X-PAD |
|---|---|---|---|---|
|DELAY|1/16-16 beats|1-4000 ms|dry/wet|delay time|
|ECHO|1/16-16|1-4000 ms|dry/wet|delay time|
|PING PONG|1/16-16|10-4000 ms|dry/wet|delay time|
|SPIRAL|1/16-16|10-4000 ms|dry/wet + feedback|delay time|
|REVERB|[U table garbled: reverb level 1-100%]|reverb level 1-100%|dry/wet|filter cutoff|
|TRANS|cut cycle 1/16-16 beats|10-16000 ms|dry/wet + duty|cut cycle|
|FILTER|1/16-64 beats|10-32000 ms|effect level (cyclic cutoff sweep)|effect level|
|FLANGER|1/16-64|10-32000 ms|effect level|effect level (cycle)|
|PHASER|1/16-64|10-32000 ms|effect level|effect level|
|PITCH|-|-|pitch of effect sound -50 to +100|pitch|
|SLIP ROLL|1/16-16|10-4000 ms|dry/wet|effect time (records input when on, loops it; slip playback continues)|
|ROLL|1/16-16|10-4000 ms|dry/wet|effect time (records input on, repeats it)|
|VINYL BRAKE|1/16-16|10-4000 ms|playback speed|effect time|
|HELIX|1/16-16|10-4000 ms|ratio of sound overlay (CCW then CW changes attenuation; full CW holds)|effect time|
Column assignment for PITCH/SLIP ROLL/FILTER-family rows is partly garbled in the PDF text extraction; the ranges above are best-effort [U for exact knob-to-parameter mapping on PITCH, SLIP ROLL, REVERB]. SLIP ROLL description is "records and loops while the underlying audio continues" per name; the manual text for it is merged with PITCH [U].
- Beat FX Bank: up to 4 saved effects, persists across power cycles. QUANTIZE (EFFECT) snaps on/off to grid.
- Sampler: NONE in standalone mode [M]. The manual lists no sampler, no pad FX bank. (The Serato/rekordbox software modes via USB can map more pad modes - out of scope; "hardware diagram for rekordbox" PDF at https://www.pioneerdj.com/-/media/pioneerdj/software-info/system/xdj-rx3/xdj-rx3_hardwarediagram_rekordbox_e1.pdf lists rekordbox function mapping, not read [U].)
- Recording: master out to USB 2 as REC***.WAV, ~90 min per 1 GB; no clock stamps; TRACK MARK splits files [M p57].
- Supported files: MP3 (32-320 kbps), AAC (16-320), WAV/AIFF (16/24-bit), FLAC; 32/44.1/48 kHz [M p10].

---
## 5. Summary, counts per zone (counting every distinct button/knob/fader/switch/indicator/jack)

- MIC: 6 (selector, indicator, EQ HI, EQ LOW, LEVEL x2).
- Browse/screen: 14 (touch screen + 13 buttons/encoder) ; USB: 8.
- Each deck: 21 deck controls + 5 jog-section + 4 pad-mode + 8 pads (+1 pad SHIFT duplicate) = 38 (x2 = 76).
- Mixer: 18 (2 channels x 9) + 5 master/crossfader + Sound Color FX 7 + Beat FX 8 (selector = 14 positions) + Headphones 3 + Booth 1 + AUX 3 = 45 (+ the PHONES jacks).
- Front 2 jacks; rear ~14 connectors (non-interactive).
- GAPS / not verified from an official source: exact screen resolution (1280x800 only from retailers); exact positions/sizes of every control (manual diagrams reduce to numbers); LED colours for pad modes, meters, buttons other than Hot Cue colours; which parenthesised functions need SHIFT vs repeat-press; Beat FX parameter mapping for PITCH, SLIP ROLL, REVERB (PDF table garbled); Beat FX channel selector's third (MASTER) position; BEAT JUMP 2 and Slip Loop lower-row values; crossfader/channel-fader curve shapes; EQ crossover points; Master Tempo and jog-scratch algorithms; touch gestures beyond tap/hold/slide.
- Recommended next step before building: watch one official XDJ-RX3 tutorial video or inspect a pro photo to confirm button layout positions, then freeze the pad/SHIFT mapping table.
