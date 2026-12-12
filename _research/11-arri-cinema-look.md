# ARRI cinema look in real time (ChatGPT Deep Research; full text 11a-chatgpt-arri-look.md)
Key rule: the photo already carries its grade, grain and haze, so add SUBTLE effects and never double-correct. Highlights roll off smoothly with no hard clamp.

## Parameters (1080p reference)
| Technique | Settings |
|---|---|
| Camera spring | critically damped ζ≈1, stiffness k 50–100 s⁻² (settles in 0.1–0.2 s) |
| Head filter | One-Euro f_min 1–2 Hz, β 0.005–0.01 |
| Max parallax | 1–2 % of width horizontal (20–40 px at 2K), 0.5–1 % vertical, under ~2° |
| Tone curve | filmic toe/shoulder (Hable-style), white ≈0.9, toe 0–0.02, linear working space |
| Bloom | threshold 0.75–0.85, σ 1–2 % of frame, 10–20 % |
| Halation | threshold 0.9–0.95, radius 0.5–1 % of width, tint hue 340–20°, 10–30 % |
| Grain | 2–4 px, 0.2–0.5 % of linear, animated at 24 Hz |
| Vignette | radius 70–80 % of the short side, 3–5 % at the corners |
| DOF | from depth, f/2.8–4 on the main subject, ≤20 px max |
| Chromatic aberration | optional, under 0.5 px at 1080p |
| Haze | scatter 0.02–0.05 m⁻¹, 20–50 beam steps |

## Pass order
scene (depth mesh + 3D) → bloom + halation → tone map / LUT → grain → vignette → sRGB.
