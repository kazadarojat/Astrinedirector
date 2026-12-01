function canvasFor(ratio) {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = {portrait: [720, 1280], landscape: [1280, 720], square: [720, 720]}[ratio];
  return canvas;
}

async function threeModel(url, ratio) {
  const THREE = await import("three");
  const canvas = canvasFor(ratio);
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, preserveDrawingBuffer: true});
  renderer.setSize(canvas.width, canvas.height, false);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#263b39");
  scene.add(new THREE.HemisphereLight(0xfff6dc, 0x515069, 2.5));
  const key = new THREE.DirectionalLight(0xffffff, 3);
  key.position.set(2, 3, 4);
  scene.add(key);
  const camera = new THREE.PerspectiveCamera(32, canvas.width / canvas.height, 0.01, 100);
  const manager = new THREE.LoadingManager();
  const folder = new URL(url, location.href).pathname.split("/files/")[0] + "/files/";
  manager.setURLModifier((value) => {
    const target = new URL(value, location.href);
    if (["blob:", "data:"].includes(target.protocol)) return value;
    if (target.origin === location.origin && target.pathname.startsWith(folder)) return target.href;
    throw new Error("Simpan semua tekstur dan file pendukung dalam profil karakter.");
  });
  let model, vrm, clips;
  try {
    if (url.toLowerCase().endsWith(".fbx")) {
      const {FBXLoader} = await import("three/addons/loaders/FBXLoader.js");
      model = await new FBXLoader(manager).loadAsync(url);
      clips = model.animations;
    } else {
      const {GLTFLoader} = await import("three/addons/loaders/GLTFLoader.js");
      const {VRMLoaderPlugin, VRMUtils} = await import("@pixiv/three-vrm");
      const loader = new GLTFLoader(manager).register((parser) => new VRMLoaderPlugin(parser));
      const data = await loader.loadAsync(url);
      vrm = data.userData.vrm;
      if (url.toLowerCase().endsWith(".vrm") && !vrm) throw new Error("File tersebut tidak memuat avatar VRM.");
      if (vrm) VRMUtils.rotateVRM0(vrm);
      model = vrm?.scene || data.scene;
      clips = data.animations;
    }
  } catch (error) {
    renderer.dispose();
    renderer.forceContextLoss();
    throw error;
  }
  const bounds = new THREE.Box3().setFromObject(model);
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const group = new THREE.Group();
  model.position.sub(center);
  group.add(model);
  scene.add(group);
  const fit = Math.max(size.y, size.x / camera.aspect, size.z, 0.1);
  const scale = 1.65 / fit;
  group.scale.setScalar(scale);
  camera.position.set(0, 0, 3.9);
  camera.lookAt(0, 0, 0);
  const mixer = clips?.length ? new THREE.AnimationMixer(model) : null;
  if (mixer) mixer.clipAction(clips[0]).play();
  const bones = {};
  const morphs = [];
  model.traverse((node) => {
    const name = node.name.toLowerCase().replace(/[^a-z]/g, "");
    if (node.isBone && name.endsWith("head")) bones.head ||= node;
    if (node.isBone && name.endsWith("jaw")) bones.jaw ||= node;
    if (node.isBone && /(?:rightarm|rightupperarm|upperarmr)$/.test(name)) bones.arm ||= node;
    for (const [name, index] of Object.entries(node.morphTargetDictionary || {})) {
      if (/^(?:jawopen|mouthopen|viseme_aa|aa)$/i.test(name)) morphs.push([node, index]);
    }
  });
  bones.head = vrm?.humanoid?.getNormalizedBoneNode("head") || bones.head;
  bones.arm = vrm?.humanoid?.getNormalizedBoneNode("rightUpperArm") || bones.arm;
  const headRest = bones.head?.rotation.x || 0;
  const armRest = bones.arm?.rotation.z || 0;
  const jawRest = bones.jaw?.rotation.x || 0;
  let previous = 0;
  return {
    canvas,
    setCamera({azimuth, elevation, distance}) {
      const heading = THREE.MathUtils.degToRad(azimuth);
      const tilt = THREE.MathUtils.degToRad(elevation);
      const horizontal = Math.cos(tilt) * distance;
      camera.position.set(Math.sin(heading) * horizontal, Math.sin(tilt) * distance, Math.cos(heading) * horizontal);
      camera.lookAt(0, 0, 0);
    },
    draw(time, energy, move) {
      if (mixer) mixer.setTime(time);
      group.rotation.y = Math.sin(time * 1.8) * (move === "explain" ? 0.22 : 0.07);
      group.rotation.x = move === "nod" && !bones.head ? Math.sin(time * 5) * 0.12 : 0;
      group.position.y = Math.sin(time * 2.2) * (move === "happy" ? 0.06 : 0.015);
      if (bones.head && move === "nod") bones.head.rotation.x = headRest + Math.sin(time * 5) * 0.19;
      else if (bones.head && !mixer) bones.head.rotation.x = headRest;
      if (bones.arm && move === "wave") bones.arm.rotation.z = armRest + Math.sin(time * 6) * 0.45 + 0.4;
      else if (bones.arm && !mixer) bones.arm.rotation.z = armRest;
      if (bones.jaw && !vrm) bones.jaw.rotation.x = jawRest + energy * 0.3;
      if (vrm) {
        vrm.expressionManager?.setValue("aa", energy);
        vrm.expressionManager?.setValue("happy", move === "happy" ? 0.45 : 0);
        vrm.update(Math.max(0, Math.min(0.05, time - previous)));
      } else for (const [node, index] of morphs) node.morphTargetInfluences[index] = energy;
      previous = time;
      renderer.render(scene, camera);
    },
    dispose() {
      model.traverse((node) => {
        node.geometry?.dispose();
        for (const material of [].concat(node.material || [])) {
          for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
          material.dispose();
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

async function live2d(url, ratio) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Berkas .model3.json gagal dibaca.");
  const {FileReferences: references} = await response.json();
  if (!references?.Moc || !references.Textures?.length) throw new Error("Paket Live2D memerlukan model3.json, moc3, dan tekstur.");
  const validate = (value) => {
    if (typeof value === "string" && (/[:%?#\\]/.test(value) || value.startsWith("/") || value.split("/").includes(".."))) {
      throw new Error("Gunakan jalur relatif di dalam folder model Live2D.");
    }
    if (value && typeof value === "object") Object.values(value).forEach(validate);
  };
  validate(references);
  if (!window.Live2DCubismCore) await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/api/character-runtime/live2dcubismcore.min.js";
    script.onload = resolve;
    script.onerror = () => reject(new Error("Pasang Cubism Core untuk membuka Live2D. Lihat panduan Studio."));
    document.head.append(script);
  });
  const PIXI = await import("pixi.js");
  window.PIXI = PIXI;
  const {Live2DModel} = await import("pixi-live2d-display/cubism4");
  const canvas = canvasFor(ratio);
  const app = new PIXI.Application({view: canvas, width: canvas.width, height: canvas.height, autoStart: false,
    backgroundColor: 0x263b39, antialias: true, preserveDrawingBuffer: true, sharedTicker: false});
  let model;
  try {
    model = await Live2DModel.from(url, {autoInteract: false, autoUpdate: false, idleMotionGroup: ""});
  } catch (error) {
    app.destroy(false);
    throw error;
  }
  model.scale.set(Math.min(canvas.width * 0.93 / model.width, canvas.height * 0.91 / model.height));
  model.anchor.set(0.5);
  model.position.set(canvas.width / 2, canvas.height / 2);
  app.stage.addChild(model);
  let energy = 0, previous = 0, gesture = "idle", frameTime = 0;
  model.internalModel.on("beforeModelUpdate", () => {
    const core = model.internalModel.coreModel;
    core.setParameterValueById("ParamMouthOpenY", energy);
    core.addParameterValueById("ParamAngleX", Math.sin(frameTime * 2) * (gesture === "explain" ? 10 : 3));
    core.addParameterValueById("ParamAngleY", gesture === "nod" ? Math.sin(frameTime * 6) * 11 : 0);
    core.addParameterValueById("ParamBodyAngleZ", gesture === "wave" ? Math.sin(frameTime * 4) * 5 : 0);
    core.addParameterValueById("ParamMouthForm", gesture === "happy" ? 0.65 : 0);
  });
  return {
    canvas,
    draw(time, volume, move) {
      energy = volume;
      gesture = move;
      frameTime = time;
      model.rotation = Math.sin(time * 2) * (move === "nod" ? 0.035 : 0.01);
      model.update(Math.max(0, Math.min(50, (time - previous) * 1000)));
      previous = time;
      app.render();
    },
    dispose() { app.destroy(false, {children: true, texture: true, baseTexture: true}); },
  };
}

async function portrait(url, ratio) {
  const {FaceLandmarker, FilesetResolver} = await import("@mediapipe/tasks-vision");
  const image = new Image();
  image.src = url;
  await image.decode();
  const files = await FilesetResolver.forVisionTasks("/character-wasm");
  const detector = await FaceLandmarker.createFromOptions(files, {
    baseOptions: {modelAssetPath: "/api/character-runtime/face_landmarker.task"},
    runningMode: "IMAGE", numFaces: 1,
  });
  let face;
  try { face = detector.detect(image).faceLandmarks[0]; }
  finally { detector.close(); }
  if (!face) throw new Error("Wajah tidak terdeteksi. Coba foto dengan wajah menghadap kamera dan lebih jelas.");
  const canvas = canvasFor(ratio);
  const ctx = canvas.getContext("2d");
  const scale = Math.min(canvas.width / image.width, canvas.height / image.height);
  const width = image.width * scale, height = image.height * scale;
  const mouthX = (face[61].x + face[291].x) * width / 2;
  const mouthY = (face[13].y + face[14].y) * height / 2;
  const mouthWidth = Math.max(3, Math.abs(face[291].x - face[61].x) * width);
  return {
    canvas,
    draw(time, energy, move) {
      ctx.fillStyle = "#263b39";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      const bounce = move === "nod" ? 0.013 : 0.005;
      ctx.rotate(Math.sin(time * 2) * bounce);
      ctx.scale(1.017, 1.017);
      ctx.translate(-width / 2, -height / 2 + Math.sin(time * 2.2) * height * bounce * 0.3);
      ctx.drawImage(image, 0, 0, width, height);
      if (energy > 0.02) {
        const x = mouthX - mouthWidth / 2;
        const y = mouthY - mouthWidth * 0.19;
        const sampleHeight = mouthWidth * 0.38;
        const stretch = sampleHeight * (1 + energy * 0.45);
        ctx.beginPath();
        ctx.ellipse(mouthX, mouthY, mouthWidth * 0.52, stretch * 0.51, 0, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(image, x / scale, y / scale, mouthWidth / scale, sampleHeight / scale,
          x, mouthY - stretch / 2, mouthWidth, stretch);
        ctx.fillStyle = `rgba(41,13,18,${energy * 0.75})`;
        ctx.beginPath();
        ctx.ellipse(mouthX, mouthY, mouthWidth * 0.32, mouthWidth * (0.015 + energy * 0.115), 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    },
    dispose() {},
  };
}

export function createEngine(kind, url, ratio) {
  if (kind === "photo") return portrait(url, ratio);
  return kind === "live2d" ? live2d(url, ratio) : threeModel(url, ratio);
}
