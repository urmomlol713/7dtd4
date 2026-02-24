import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.171.0/build/three.module.js';
import { PointerLockControls } from 'https://cdn.jsdelivr.net/npm/three@0.171.0/examples/jsm/controls/PointerLockControls.js';

// Scene setup
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x88aaff, 0.00014);

const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 2000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

const controls = new PointerLockControls(camera, document.body);

// Blocker for mouse lock
const blocker = document.getElementById('blocker');
const instructions = document.getElementById('instructions');

instructions.addEventListener('click', function () {
  controls.lock();
});

controls.addEventListener('lock', function () {
  instructions.style.display = 'none';
  blocker.style.display = 'none';
});

controls.addEventListener('unlock', function () {
  blocker.style.display = 'block';
  instructions.style.display = '';
});

// Lights
const ambient = new THREE.AmbientLight(0xffffff, 0.4);
scene.add(ambient);
const sun = new THREE.DirectionalLight(0xffeebb, 1.2);
sun.castShadow = true;
sun.shadow.mapSize.width = 2048;
sun.shadow.mapSize.height = 2048;
scene.add(sun);

// Constants
const CHUNK_SIZE = 16;
const WORLD_HEIGHT = 96;
const VIEW_DISTANCE = 6;
const chunks = new Map(); // "x,z" → group

const BLOCK_TYPES = [
  { name: "Air",   color: 0x000000, solid: false },
  1: { name: "Dirt",  color: 0xa0522d, solid: true },
  2: { name: "Grass", color: 0x4caf50, solid: true },
  3: { name: "Stone", color: 0x777777, solid: true },
  4: { name: "Wood",  color: 0x8b5a2b, solid: true },
  5: { name: "Leaves",color: 0x2e8b57, solid: true }
];

let selectedType = 3; // Stone default
let health = 100;
let hunger = 100;
let dayTime = 0;
let day = 1;

// Noise
function improvedNoise(x, z) {
  let total = 0, freq = 0.008, amp = 1;
  for (let i = 0; i < 5; i++) {
    total += Math.sin(x * freq + z * freq * 1.3) * amp +
             Math.sin(z * freq * 0.7 + x * freq * 0.4) * amp * 0.6;
    amp *= 0.55;
    freq *= 2.3;
  }
  return (total / 1.5) * 0.5 + 0.5; // Normalized
}

// Generate chunk with individual cubes (simplified for reliability)
function generateChunk(cx, cz) {
  const key = `${cx},${cz}`;
  if (chunks.has(key)) return;
  const group = new THREE.Group();
  group.position.set(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE);
  scene.add(group);
  chunks.set(key, group);

  for (let lx = 0; lx < CHUNK_SIZE; lx++) {
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      const wx = cx * CHUNK_SIZE + lx;
      const wz = cz * CHUNK_SIZE + lz;
      const height = Math.floor(improvedNoise(wx, wz) * 30 + 20);

      for (let ly = 0; ly < height; ly++) {
        let type = ly < height - 5 ? 3 : ly < height - 1 ? 1 : 2;
        const geo = new THREE.BoxGeometry(1,1,1);
        const mat = new THREE.MeshStandardMaterial({color: BLOCK_TYPES[type].color});
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(lx, ly, lz);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.userData = {type, wx, wy: ly, wz};
        group.add(mesh);
      }

      // Trees
      if (Math.random() < 0.01) {
        const treeH = 4 + Math.floor(Math.random() * 3);
        for (let th = 0; th < treeH; th++) {
          const geo = new THREE.BoxGeometry(1,1,1);
          const mat = new THREE.MeshStandardMaterial({color: BLOCK_TYPES[4].color});
          const mesh = new THREE.Mesh(geo, mat);
          mesh.position.set(lx, height + th, lz);
          mesh.castShadow = mesh.receiveShadow = true;
          mesh.userData = {type:4, wx, wy: height + th, wz};
          group.add(mesh);
        }
        for (let lx2 = -1; lx2 <= 1; lx2++) for (let lz2 = -1; lz2 <= 1; lz2++) for (let ly2 = treeH-2; ly2 <= treeH; ly2++) {
          if (Math.random() < 0.7) {
            const geo = new THREE.BoxGeometry(1,1,1);
            const mat = new THREE.MeshStandardMaterial({color: BLOCK_TYPES[5].color});
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.set(lx + lx2, height + ly2, lz + lz2);
            mesh.castShadow = mesh.receiveShadow = true;
            mesh.userData = {type:5, wx: lx + lx2, wy: height + ly2, wz: lz + lz2};
            group.add(mesh);
          }
        }
      }
    }
  }
}

// Player
let velocity = new THREE.Vector3();
let canJump = false;
const moveDir = new THREE.Vector3();
const keys = {};

document.addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'KeyE') document.exitPointerLock();
});
document.addEventListener('keyup', e => keys[e.code] = false);

// Interaction
const raycaster = new THREE.Raycaster();
function handleClick(e) {
  if (!controls.isLocked) return;
  raycaster.setFromCamera(new THREE.Vector2(0,0), camera);
  const intersects = raycaster.intersectObjects(scene.children, true);
  if (!intersects.length) return;
  const hit = intersects[0];
  const obj = hit.object;
  if (e.button === 0) { // break
    obj.parent.remove(obj);
  } else if (e.button === 2) { // place
    e.preventDefault();
    const pos = hit.point.clone().add(hit.face.normal.multiplyScalar(0.5)).floor();
    const cx = Math.floor(pos.x / CHUNK_SIZE);
    const cz = Math.floor(pos.z / CHUNK_SIZE);
    generateChunk(cx, cz);
    const group = chunks.get(`${cx},${cz}`);
    const geo = new THREE.BoxGeometry(1,1,1);
    const mat = new THREE.MeshStandardMaterial({color: BLOCK_TYPES[selectedType].color});
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x - group.position.x, pos.y, pos.z - group.position.z);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData = {type: selectedType};
    group.add(mesh);
  }
}
window.addEventListener('mousedown', handleClick);
window.addEventListener('contextmenu', e => e.preventDefault());

window.addEventListener('wheel', e => {
  selectedType += e.deltaY > 0 ? 1 : -1;
  selectedType = ((selectedType - 1 + 5) % 5) + 1;
  document.querySelectorAll('.slot').forEach(s => s.classList.remove('selected'));
  document.querySelector(`.slot[data-type="${selectedType}"]`).classList.add('selected');
});

// Zombies
const zombies = [];
function spawnZombie(count = 1) {
  for (let i = 0; i < count; i++) {
    const z = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.9, 0.8), new THREE.MeshStandardMaterial({color: 0xaa0000}));
    z.position.set((Math.random() - 0.5) * 120, 20, (Math.random() - 0.5) * 120);
    z.userData = { speed: 0.03 + Math.random() * 0.015 };
    scene.add(z);
    zombies.push(z);
  }
}
spawnZombie(6);

// Animate
function animate() {
  requestAnimationFrame(animate);

  if (controls.isLocked) {
    moveDir.set(
      (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0),
      0,
      (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0)
    ).normalize();
    const speed = keys.ShiftLeft ? 0.22 : 0.12;
    controls.moveRight(moveDir.x * speed);
    controls.moveForward(moveDir.z * speed);

    velocity.y -= 0.012;
    camera.position.y += velocity.y;
    if (camera.position.y < 1.8) {
      camera.position.y = 1.8;
      velocity.y = 0;
      canJump = true;
    }
    if (keys.Space && canJump) {
      velocity.y = 0.28;
      canJump = false;
    }

    const px = Math.floor(camera.position.x / CHUNK_SIZE);
    const pz = Math.floor(camera.position.z / CHUNK_SIZE);
    for (let dx = -VIEW_DISTANCE; dx <= VIEW_DISTANCE; dx++) {
      for (let dz = -VIEW_DISTANCE; dz <= VIEW_DISTANCE; dz++) {
        generateChunk(px + dx, pz + dz);
      }
    }

    for (const [key, grp] of chunks) {
      const [cx, cz] = key.split(',').map(Number);
      if (Math.abs(cx - px) > VIEW_DISTANCE + 1 || Math.abs(cz - pz) > VIEW_DISTANCE + 1) {
        scene.remove(grp);
        chunks.delete(key);
      }
    }
  }

  zombies.forEach(z => {
    const toPlayer = camera.position.clone().sub(z.position);
    toPlayer.y = 0;
    if (toPlayer.lengthSq() > 1) toPlayer.normalize().multiplyScalar(z.userData.speed);
    z.position.add(toPlayer);
    if (toPlayer.lengthSq() < 4) {
      health = Math.max(0, health - 0.08);
      document.getElementById('health').textContent = Math.floor(health);
    }
  });

  hunger = Math.max(0, hunger - 0.005);
  document.getElementById('hunger').textContent = Math.floor(hunger);

  dayTime += 0.0003;
  const angle = dayTime * Math.PI * 2;
  sun.position.set(Math.cos(angle) * 180, Math.sin(angle) * 140, Math.sin(angle) * 80);
  const brightness = Math.max(0.1, Math.sin(angle) * 0.5 + 0.5);
  ambient.intensity = brightness * 0.8 + 0.2;
  sun.intensity = brightness * 1.6;
  scene.background = new THREE.Color().lerpColors(new THREE.Color(0x0a0a33), new THREE.Color(0xaad4ff), brightness);
  scene.fog.color.copy(scene.background);

  if (Math.floor(dayTime) > day - 1) {
    day++;
    document.getElementById('day').textContent = day;
    if (brightness < 0.3) spawnZombie(3);
  }

  renderer.render(scene, camera);
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

camera.position.set(0, 40, 0);
