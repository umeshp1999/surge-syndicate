# Run Blender headless from the project (Blender is not on PATH).
# python website/_render/blender.py [blender args...]   e.g.  python website/_render/blender.py -b -P sew_tank.py -- out 130
import subprocess, sys, os
EXE = r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
if not os.path.exists(EXE):
    sys.exit("Blender not found at " + EXE)
sys.exit(subprocess.call([EXE, *sys.argv[1:]], cwd=os.path.dirname(os.path.abspath(__file__))))
