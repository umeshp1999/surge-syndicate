# Tests for the shared SURGE render rig (task 15). Run: python website/_render/test_rig.py
# Needs: numpy, opencv-python. The Blender outputs must exist first (see make_hdri.py / render_product.py).
import os, sys, glob, struct, unittest
os.environ['OPENCV_IO_ENABLE_OPENEXR'] = '1'
import cv2, numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
EXR = os.path.join(HERE, 'hdri', 'surge_studio.exr')
HDR = os.path.join(HERE, '..', 'assets', '3d', 'surge_studio.hdr')
TEST = os.path.join(HERE, 'out_rig', 'test_chrome')   # render_product.py output for the test scene


def lum(rgb):
    return 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]


class HdriTests(unittest.TestCase):
    def test_files_exist(self):
        self.assertTrue(os.path.exists(EXR), 'missing ' + EXR)
        self.assertTrue(os.path.exists(HDR), 'missing ' + HDR)

    def test_exr_is_valid_openexr(self):
        with open(EXR, 'rb') as f:
            self.assertEqual(f.read(4), bytes([0x76, 0x2f, 0x31, 0x01]))
        self.assertGreater(os.path.getsize(EXR), 100_000)

    def test_web_hdr_is_2k_equirect(self):
        im = cv2.imread(HDR, cv2.IMREAD_UNCHANGED)
        self.assertEqual(im.shape[:2], (1024, 2048))

    def test_black_room_with_hot_strips(self):
        im = cv2.imread(HDR, cv2.IMREAD_UNCHANGED)[..., ::-1].astype(np.float32)  # BGR->RGB (OpenCV 5 here can't read EXR; HDR is the same render)
        L = lum(im)
        self.assertLess(float(np.median(L)), 0.05, 'room must be near black')
        self.assertGreater(float(L.max()), 20.0, 'softboxes must be HDR-hot')
        hot = im[L > 5.0]
        self.assertGreater(len(hot), 500)
        # blue key strip: some hot pixels clearly blue-dominant; red kick: clearly red-dominant
        self.assertGreater(int(((hot[:, 2] > 1.5 * hot[:, 0]) & (hot[:, 2] > 1.2 * hot[:, 1])).sum()), 100, 'no blue key')
        self.assertGreater(int(((hot[:, 0] > 2.0 * hot[:, 2]) & (hot[:, 0] > 2.0 * hot[:, 1])).sum()), 100, 'no red kick')
        # top softbox: bright area in the upper quarter of the sphere
        self.assertGreater(float(L[: L.shape[0] // 4].max()), 2.0, 'no top softbox')


class RenderTests(unittest.TestCase):
    def test_24_frames_transparent(self):
        fs = sorted(glob.glob(os.path.join(TEST, 'frames', '*.png')))
        self.assertEqual(len(fs), 24)
        im = cv2.imread(fs[0], cv2.IMREAD_UNCHANGED)
        self.assertEqual(im.shape, (1125, 900, 4))
        a = im[..., 3]
        self.assertTrue(a[0, 0] == 0 and a.max() == 255, 'background must be transparent, object opaque')

    def test_fit_to_bbox_margins(self):
        im = cv2.imread(sorted(glob.glob(os.path.join(TEST, 'frames', '*.png')))[0], cv2.IMREAD_UNCHANGED)
        ys, xs = np.where(im[..., 3] > 8)
        h, w = im.shape[:2]
        self.assertGreater(xs.min(), 0.03 * w); self.assertLess(xs.max(), 0.97 * w)
        self.assertGreater(ys.min(), 0.03 * h); self.assertLess(ys.max(), 0.97 * h)
        self.assertGreater((xs.max() - xs.min()) / w, 0.5, 'object should fill the card')

    def test_chrome_reads_real(self):
        im = cv2.imread(os.path.join(TEST, 'hero.png'), cv2.IMREAD_UNCHANGED)
        a = im[..., 3] > 250
        L = lum(im[..., 2::-1][a].astype(np.float32) / 255.0)
        self.assertGreater(float((L > 0.85).mean()), 0.01, 'need crisp bright strip highlights')
        self.assertGreater(float((L < 0.06).mean()), 0.10, 'need deep blacks in the gaps')
        mid = ((L > 0.35) & (L < 0.65)).mean()
        self.assertLess(float(mid), 0.35, 'flat grey mids dominate: chrome is not reading')

    def test_glb_exported(self):
        p = os.path.join(TEST, 'model.glb')
        self.assertTrue(os.path.exists(p))
        with open(p, 'rb') as f:
            magic, ver, ln = struct.unpack('<4sII', f.read(12))
        self.assertEqual(magic, b'glTF'); self.assertEqual(ver, 2)
        self.assertEqual(ln, os.path.getsize(p))

    def test_report_written(self):
        self.assertTrue(os.path.exists(os.path.join(TEST, 'rig_report.json')))


if __name__ == '__main__':
    unittest.main(verbosity=2)
