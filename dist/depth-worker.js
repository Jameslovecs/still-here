// Pinned, public inference runtime. Only model/runtime GET requests leave the device.
// Photo bytes are received locally through postMessage and are never uploaded.
import { pipeline, env, RawImage } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;
let estimator;
self.onmessage = async ({ data: { src } }) => {
  try {
    if (!estimator) estimator = await pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small', {
      device: 'wasm', dtype: 'q8',
      progress_callback: info => {
        if (info.status === 'progress' && info.file?.includes('onnx')) self.postMessage({ type: 'status', message: `Downloading the free depth model… ${Math.round(info.progress)}%. Your photo stays on your device.` });
      }
    });
    self.postMessage({ type: 'status', message: 'Finding the depth in your photo… This runs on your device.' });
    const image = await RawImage.read(src);
    // Lower input resolution is intentional for CPU inference on ordinary laptops.
    const { depth } = await estimator(image, { size: { width: 252, height: 252 } });
    const small = await depth.resize(256, 256);
    const values = new Uint8Array(256 * 256);
    for (let i = 0; i < values.length; i++) values[i] = small.data[i * small.channels];
    self.postMessage({ type: 'depth', data: values, width: 256, height: 256 }, [values.buffer]);
  } catch (error) { estimator = null; self.postMessage({ type: 'error', message: `Depth processing failed: ${String(error.message).slice(0, 180)}. Regular photo motion is still available.` }); }
};
