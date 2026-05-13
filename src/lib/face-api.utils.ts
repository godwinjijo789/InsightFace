import * as faceapi from 'face-api.js';

const MODEL_URL = 'https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights';

let modelsLoaded = false;

export async function loadModels() {
  if (modelsLoaded) return;
  
  await Promise.all([
    faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
    faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
    faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
    faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL)
  ]);
  
  modelsLoaded = true;
}

export async function getFaceDescriptor(imageElement: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement) {
  const detection = await faceapi
    .detectSingleFace(imageElement)
    .withFaceLandmarks()
    .withFaceDescriptor();
    
  return detection ? detection.descriptor : null;
}

export async function validateFace(imageElement: HTMLImageElement) {
  const detection = await faceapi
    .detectSingleFace(imageElement)
    .withFaceLandmarks()
    .withFaceDescriptor();

  if (!detection) {
    return { status: 'error', message: 'No face detected' };
  }

  const score = detection.detection.score;
  const { width, height } = detection.detection.box;

  if (score < 0.7) {
    return { status: 'warning', message: 'Lighting might be poor or face obscured.', descriptor: detection.descriptor };
  }

  if (width < 100 || height < 100) {
    return { status: 'warning', message: 'Low resolution. Move closer or use better photo.', descriptor: detection.descriptor };
  }

  return { status: 'good', message: 'Perfect! Clear face detected.', descriptor: detection.descriptor };
}
