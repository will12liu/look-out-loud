// Finds a face and its two eyes, so that a shirt or a button can't pass for an eye.
// Used on a computer, where the camera sees most of the face. Up close on a phone there is only one eye.
// The face finder is MediaPipe Face Landmarker by Google (Apache 2.0). It runs in the browser, like everything else.

const FACE_EVERY = 0.7;      // look for the face this often, in seconds, while the eye is being followed
const FACE_GONE = 2.5;       // after this long without a face, what is being followed can't be trusted

class FaceFinder {
  static async load() {
    const at = file => new URL(`engine/${file}`, location.href).href;
    const { FaceLandmarker } = await import(at("mediapipe.mjs"));
    const files = { wasmLoaderPath: at("vision_wasm_internal.js"), wasmBinaryPath: at("vision_wasm_internal.wasm") };
    return new FaceFinder(await FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: at("face_landmarker.task"), delegate: "CPU" }, runningMode: "IMAGE", numFaces: 1 }));
  }
  constructor(finder) {
    this.finder = finder;
    this.canvas = document.createElement("canvas");
    this.pen = this.canvas.getContext("2d");
  }

  // Gives back both eyes as [x, y, radius of the iris], or null if there is no face. The area is the part of the video in use.
  find(video, { left, top, w, h }) {
    const { canvas, pen } = this;
    canvas.width = 640; canvas.height = Math.round(640 * h / w);
    pen.drawImage(video, left, top, w, h, 0, 0, canvas.width, canvas.height);
    const face = this.finder.detect(canvas).faceLandmarks[0];
    if (!face) return null;
    // Points 468 and 473 are the middles of the irises, and the next four points are on the edge.
    return [468, 473].map(i => {
      const x = face[i].x * w, y = face[i].y * h;
      const edge = [1, 2, 3, 4].map(k => Math.hypot(face[i + k].x * w - x, face[i + k].y * h - y)).sort((a, b) => a - b);
      return [x, y, (edge[2] + edge[3]) / 2];      // the wider way: a half closed lid hides the top and bottom
    }).filter(([x, y]) => x > 0 && y > 0 && x < w && y < h);
  }
}

// The eye to follow: the one already followed, or else the one closer to the camera.
function chooseEye(eyes, now) {
  if (!eyes.length) return null;
  const same = now && eyes.find(e => Math.hypot(e[0] - now[0], e[1] - now[1]) < 3 * e[2]);
  return same || eyes.reduce((a, b) => b[2] > 1.05 * a[2] ? b : a);
}

// Whether what the tracker follows is really that eye of the face.
const isThatEye = (tracked, eye) => Math.hypot(tracked[0] - eye[0], tracked[1] - eye[1]) < 0.9 * eye[2] && tracked[2] / eye[2] > 0.6 && tracked[2] / eye[2] < 1.6;
