const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

let width, height;
const STATE = { UNLIT: 0, LIT: 1, SMOKING: 2 };
let currentState = STATE.UNLIT;
let mouseX = window.innerWidth / 2;
let mouseY = window.innerHeight / 2 + 100;
let particles = [];
let emberIntensity = 0;
let ashLength = 0;
let audioStarted = false;

// Audio Context
const AudioContext = window.AudioContext || window.webkitAudioContext;
let audioCtx;
let bgmGain, sfxGain;
let rainNode, hissNode, chordsGain;

// UI
const sfxSlide = document.getElementById('sfxVolume');
const bgmSlide = document.getElementById('bgmVolume');
if (sfxSlide) sfxSlide.addEventListener('input', (e) => { if (sfxGain) sfxGain.gain.value = e.target.value; });
if (bgmSlide) bgmSlide.addEventListener('input', (e) => { if (bgmGain) bgmGain.gain.value = e.target.value; });

function initAudio() {
    if (audioCtx) return;
    audioCtx = new AudioContext();

    // MIXER CHANNELS
    bgmGain = audioCtx.createGain();
    bgmGain.gain.value = bgmSlide ? bgmSlide.value : 0.1; // Default 10%
    bgmGain.connect(audioCtx.destination);

    sfxGain = audioCtx.createGain();
    sfxGain.gain.value = sfxSlide ? sfxSlide.value : 0.4; // Default 40%
    sfxGain.connect(audioCtx.destination);

    // 1. AMBIENT RAIN
    const bufSize = audioCtx.sampleRate * 4;
    const rBuf = audioCtx.createBuffer(1, bufSize, audioCtx.sampleRate);
    const rDat = rBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufSize; i++) {
        let white = Math.random() * 2 - 1;
        rDat[i] = (lastOut + (0.02 * white)) / 1.02;
        lastOut = rDat[i];
        rDat[i] *= 4.0;
    }
    rainNode = audioCtx.createBufferSource();
    rainNode.buffer = rBuf;
    rainNode.loop = true;
    let rFilt = audioCtx.createBiquadFilter();
    rFilt.type = 'lowpass'; rFilt.frequency.value = 400;
    rainNode.connect(rFilt);
    rFilt.connect(bgmGain);
    rainNode.start();

    // 2. PROCEDURAL SYNTH (Restored)
    chordsGain = audioCtx.createGain();
    chordsGain.gain.value = 0.6;
    chordsGain.connect(bgmGain);

    // Chord: Cm9
    const freqs = [130.8, 155.6, 196.0, 233.1];
    freqs.forEach((f, i) => {
        let osc = audioCtx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = f;
        let lfo = audioCtx.createOscillator();
        lfo.frequency.value = 0.1 + Math.random() * 0.1;
        let lfoG = audioCtx.createGain();
        lfoG.gain.value = 2;
        lfo.connect(lfoG);
        lfoG.connect(osc.detune);
        lfo.start();

        let oscG = audioCtx.createGain();
        oscG.gain.value = 0.1;
        osc.connect(oscG);
        oscG.connect(chordsGain);
        osc.start();
    });

    // 3. BURNING HISS
    const hBuf = audioCtx.createBuffer(1, audioCtx.sampleRate, audioCtx.sampleRate);
    const hDat = hBuf.getChannelData(0);
    for (let i = 0; i < hDat.length; i++) hDat[i] = Math.random() * 2 - 1;
    let hNode = audioCtx.createBufferSource();
    hNode.buffer = hBuf; hNode.loop = true;
    let hFilt = audioCtx.createBiquadFilter();
    hFilt.type = 'highpass'; hFilt.frequency.value = 5000;

    hissNode = audioCtx.createGain();
    hissNode.gain.value = 0;
    hNode.connect(hFilt); hFilt.connect(hissNode); hissNode.connect(sfxGain);
    hNode.start();
}

function playIgnition() {
    if (!audioCtx || !sfxGain) return;
    let t = audioCtx.currentTime;
    let osc = audioCtx.createOscillator();
    let g = audioCtx.createGain();
    osc.frequency.setValueAtTime(2200, t);
    g.gain.setValueAtTime(0.8, t);
    g.gain.exponentialRampToValueAtTime(0.01, t + 0.05);
    osc.connect(g); g.connect(sfxGain);
    osc.start(); osc.stop(t + 0.05);
    let n = audioCtx.createBufferSource();
    n.buffer = rainNode.buffer;
    let ng = audioCtx.createGain();
    ng.gain.setValueAtTime(0, t);
    ng.gain.linearRampToValueAtTime(0.6, t + 0.05);
    ng.gain.exponentialRampToValueAtTime(0.01, t + 0.3);
    n.connect(ng); ng.connect(sfxGain);
    n.start(); n.stop(t + 0.3);
}

function playAshSound() {
    if (!audioCtx || !sfxGain) return;
    let t = audioCtx.currentTime;
    let osc = audioCtx.createOscillator();
    let g = audioCtx.createGain();
    osc.frequency.setValueAtTime(1000, t);
    osc.frequency.linearRampToValueAtTime(100, t + 0.1);
    g.gain.setValueAtTime(0.1, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc.connect(g); g.connect(sfxGain);
    osc.start(); osc.stop(t + 0.1);
}

// VISUALS
function resize() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
    mouseX = width / 2; mouseY = height / 2 + 60;
}
window.addEventListener('resize', resize);
resize();

class Particle {
    constructor(x, y, isAsh = false) {
        this.isAsh = isAsh;
        if (isAsh) {
            this.x = mouseX + Math.random() * ashLength;
            this.y = mouseY + (Math.random() - 0.5) * 2;
        } else {
            this.x = mouseX + ashLength; this.y = mouseY;
        }
        this.vx = (Math.random() - 0.5) * 0.5; this.vy = isAsh ? 2 : -0.5;
        this.life = 1.0; this.size = 2;
    }
    update() {
        this.x += this.vx; this.y += this.vy;
        this.life -= 0.01;
        if (!this.isAsh) this.vx += (Math.random() - 0.5) * 0.05;
    }
    draw(ctx) {
        ctx.fillStyle = this.isAsh ? `rgba(80,80,80,${this.life})` : `rgba(200,200,200,${this.life * 0.5})`;
        ctx.fillRect(this.x, this.y, this.size, this.size);
    }
}

// INTERACTION
function startInteract(e) {
    if (e.target.type === 'range') return;
    e.preventDefault();

    if (!audioStarted) {
        initAudio();
        if (audioCtx) audioCtx.resume();
        audioStarted = true;
    }

    if (currentState === STATE.UNLIT) {
        currentState = STATE.LIT;
        emberIntensity = 1;
        playIgnition();
    } else if (currentState === STATE.LIT) {
        currentState = STATE.SMOKING;
    }
}
function stopInteract() {
    if (currentState === STATE.SMOKING) currentState = STATE.LIT;
}

window.addEventListener('mousedown', startInteract);
window.addEventListener('mouseup', stopInteract);
window.addEventListener('touchstart', (e) => { e.preventDefault(); startInteract(e); }, { passive: false });
window.addEventListener('touchend', (e) => { e.preventDefault(); stopInteract(e); });

// LOOP
function animate() {
    ctx.clearRect(0, 0, width, height);

    // Physics Logic
    if (currentState === STATE.UNLIT) {
        if (hissNode) hissNode.gain.setTargetAtTime(0, audioCtx.currentTime, 0.1);
    } else if (currentState === STATE.SMOKING) {
        emberIntensity = Math.min(emberIntensity + 0.1, 3);
        ashLength += 0.08;
        if (Math.random() < 0.8) particles.push(new Particle());
        if (hissNode) hissNode.gain.setTargetAtTime(0.5, audioCtx.currentTime, 0.1);
    } else {
        emberIntensity *= 0.95;
        if (Math.random() < 0.1) particles.push(new Particle());
        if (hissNode) hissNode.gain.setTargetAtTime(0, audioCtx.currentTime, 0.1);
    }

    if (ashLength > 55 && Math.random() < 0.03) {
        for (let k = 0; k < 10; k++) particles.push(new Particle(0, 0, true));
        ashLength = 0;
        playAshSound();
    }

    // Render Particles
    for (let i = particles.length - 1; i >= 0; i--) {
        particles[i].update(); particles[i].draw(ctx);
        if (particles[i].life <= 0) particles.splice(i, 1);
    }

    // Render Cig
    ctx.save();
    ctx.translate(mouseX, mouseY);
    ctx.fillStyle = '#d49b55'; ctx.fillRect(-140, -8, 40, 16);
    ctx.fillStyle = '#eee'; ctx.fillRect(-100, -8, 100, 16);

    if (currentState === STATE.UNLIT) {
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill();
    } else {
        if (ashLength > 0) {
            ctx.fillStyle = '#444'; ctx.fillRect(0, -7, ashLength, 14);
            ctx.fillStyle = '#666'; for (let x = 0; x < ashLength; x += 3) ctx.fillRect(x, -5, 1, 10);
        }
        if (emberIntensity > 0.2) {
            ctx.shadowBlur = 10 + emberIntensity * 5; ctx.shadowColor = 'orange';
            ctx.fillStyle = `rgba(255,100,50,${emberIntensity / 3})`;
            ctx.beginPath(); ctx.ellipse(ashLength, 0, 3, 7, 0, 0, Math.PI * 2); ctx.fill();
            ctx.shadowBlur = 0;
        }
    }
    ctx.restore();
    requestAnimationFrame(animate);
}
animate();
