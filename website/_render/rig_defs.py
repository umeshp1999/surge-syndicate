# Shared SURGE studio light layout. Used by make_hdri.py (emissive cards seen by the camera inside the HDRI)
# and by render_product.py (matching area lights, so lit surfaces agree with the chrome reflections).
# Angles: az 0 = +Y (front of product), +az turns toward +X (viewer's right when the camera sits at -Y looking +Y... see note);
# el = elevation above horizon, degrees. size = (w, h) metres at DIST metres from the origin.
# Colours are linear RGB. 'feather' = soft edged (gradient) card, otherwise a crisp strip.
import math

DIST = 5.0

LIGHTS = [
    dict(name='key_blue',  az=-55, el=12, size=(0.55, 4.2), color=(0.30, 0.52, 1.00), power=70.0, feather=False),
    dict(name='kick_red',  az=140, el=8,  size=(0.40, 3.2), color=(1.00, 0.04, 0.03), power=90.0, feather=False),
    dict(name='top_soft',  az=0,   el=82, size=(5.0, 5.0),  color=(0.90, 0.94, 1.00), power=7.0,  feather=True),
    dict(name='rim_strip', az=205, el=38, size=(4.2, 0.16), color=(0.85, 0.92, 1.00), power=45.0, feather=False),
]
FLOOR_GLOW = 0.012   # very faint floor bounce so chrome never goes dead-flat black (still a black room)


def direction(az_deg, el_deg):
    """Unit vector from the origin toward the light. az 0 = +Y, az 90 = +X, el up = +Z."""
    az, el = math.radians(az_deg), math.radians(el_deg)
    return (math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el))
