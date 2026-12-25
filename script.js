(() => {
  'use strict';

  /* =========================================================================
     1. GAME MODE, ORDER, PRODUCT ASSIGNMENT & PERSISTENCE
     ========================================================================= */
  // Switch between "DEMO" (unlimited replays for judges) and "CUSTOMER" (one attempt per order)
  const GAME_MODE = "DEMO";

  const DEMO_ORDER_ID = 'XMAS-ORDER-2026-001';
  const urlParams = new URLSearchParams(window.location.search);
  const ORDER_ID = urlParams.get('order') || DEMO_ORDER_ID;
  const ORDER_STORAGE_KEY = `santas_skybound_reward_${ORDER_ID}`;
  let demoAttemptCount = 0;

  const MISSION_DURATION = 90;
  const TARGET_GIFTS = 30;
  const TARGET_STARS = 8;

  const PRODUCTS = {
    chocolate: {
      key: 'chocolate',
      name: 'CHOCOLATE',
      label: 'Chocolate',
      discount: 20,
      title: 'CHOCOLATE SPECIAL OFFER',
      icon: '🍫',
      svg: `<svg viewBox="0 0 80 64" width="66" height="52" aria-hidden="true">
        <rect x="10" y="14" width="60" height="40" rx="7" fill="#5c2c16" stroke="#ffd369" stroke-width="2.5"/>
        <rect x="16" y="20" width="14" height="12" rx="2" fill="#7a3e20"/>
        <rect x="33" y="20" width="14" height="12" rx="2" fill="#7a3e20"/>
        <rect x="50" y="20" width="14" height="12" rx="2" fill="#7a3e20"/>
        <path d="M8 32 L72 32 L72 54 Q72 56 68 56 L12 56 Q8 56 8 54 Z" fill="#c1121f"/>
        <path d="M8 32 Q40 25 72 32" fill="none" stroke="#ffd369" stroke-width="2.5"/>
      </svg>`,
    },
    wafers: {
      key: 'wafers',
      name: 'WAFERS',
      label: 'Wafers',
      discount: 15,
      title: 'WAFERS SPECIAL OFFER',
      icon: '🧇',
      svg: `<svg viewBox="0 0 80 64" width="66" height="52" aria-hidden="true">
        <rect x="8" y="20" width="64" height="26" rx="6" fill="#f4a261" stroke="#ffd369" stroke-width="2.5"/>
        <line x1="10" y1="29" x2="70" y2="29" stroke="#7f4f24" stroke-width="2"/>
        <line x1="10" y1="37" x2="70" y2="37" stroke="#7f4f24" stroke-width="2"/>
        <rect x="22" y="15" width="36" height="36" rx="5" fill="#2a9d8f" opacity="0.92"/>
        <text x="40" y="37" text-anchor="middle" fill="#fff" font-size="10" font-weight="bold">WAFERS</text>
      </svg>`,
    },
    biscuits: {
      key: 'biscuits',
      name: 'BISCUITS',
      label: 'Biscuits',
      discount: 10,
      title: 'BISCUITS SPECIAL OFFER',
      icon: '🍪',
      svg: `<svg viewBox="0 0 80 64" width="66" height="52" aria-hidden="true">
        <circle cx="40" cy="34" r="21" fill="#e09f3e" stroke="#ffd369" stroke-width="2.5"/>
        <circle cx="32" cy="27" r="3" fill="#5c2c16"/>
        <circle cx="47" cy="29" r="3.2" fill="#5c2c16"/>
        <circle cx="37" cy="42" r="3" fill="#5c2c16"/>
        <circle cx="49" cy="41" r="2.6" fill="#5c2c16"/>
        <circle cx="29" cy="38" r="2.4" fill="#5c2c16"/>
      </svg>`,
    },
  };

  function hashString(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
      h = (h * 31 + str.charCodeAt(i)) >>> 0;
    }
    return h;
  }

  const ORDER_DISCOUNT = 10 + (hashString(ORDER_ID + '_disc') % 11); // ₹10 to ₹20

  function loadOrderState() {
    try {
      const raw = localStorage.getItem(ORDER_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {
      // Ignore storage errors
    }
    return null;
  }

  function saveOrderState(data) {
    try {
      localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(data));
    } catch (_) {
      // Ignore storage errors
    }
  }

  /* =========================================================================
     2. AUDIO ENGINE: SINGLE MUSIC TRACK + RELIABLE QUEUED "HURRAY!" VOICE
     ========================================================================= */
  class AudioEngine {
    constructor(onStatusChange) {
      this.ctx = null;
      this.musicGain = null;
      this.sfxGain = null;
      this.musicEnabled = true;
      this.sfxEnabled = true;
      this.unlocked = false;
      this.musicTimer = null;
      this.noteIndex = 0;
      this.onStatusChange = onStatusChange;

      // Queued HURRAY voice state
      this.hurrayQueue = 0;
      this.isSpeakingHurray = false;
      this.preferredVoice = null;

      // Exactly ONE cheerful Christmas instrumental track
      this.melody = [
        659.25, 659.25, 659.25, 0,
        659.25, 659.25, 659.25, 0,
        659.25, 783.99, 523.25, 587.33, 659.25, 0, 0, 0,
        698.46, 698.46, 698.46, 698.46,
        698.46, 659.25, 659.25, 659.25,
        659.25, 587.33, 587.33, 659.25, 587.33, 0, 783.99, 0,
      ];
      this.bass = [
        261.63, 0, 196.00, 0,
        261.63, 0, 196.00, 0,
        261.63, 0, 196.00, 0, 261.63, 0, 196.00, 0,
        174.61, 0, 220.00, 0,
        261.63, 0, 196.00, 0,
        196.00, 0, 246.94, 0, 196.00, 0, 196.00, 0,
      ];
    }

    setStatus(text) {
      if (this.onStatusChange) this.onStatusChange(text);
    }

    unlock() {
      if (!this.unlocked) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
          this.musicGain = this.ctx.createGain();
          this.sfxGain = this.ctx.createGain();
          this.musicGain.gain.value = 0.45;
          this.sfxGain.gain.value = 0.85;
          this.musicGain.connect(this.ctx.destination);
          this.sfxGain.connect(this.ctx.destination);
          this.unlocked = true;
          this.startSingleMusicLoop();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      this.initVoices();
      this.setStatus(this.sfxEnabled ? 'Audio: Ready' : 'SFX: Muted');
    }

    initVoices() {
      if (!('speechSynthesis' in window)) return;
      const pickVoice = () => {
        const voices = window.speechSynthesis.getVoices();
        if (voices && voices.length > 0) {
          this.preferredVoice =
            voices.find((v) => /en/i.test(v.lang) && /samantha|karen|victoria|google us|zira/i.test(v.name)) ||
            voices.find((v) => /^en/i.test(v.lang)) ||
            voices[0];
        }
      };
      pickVoice();
      if (window.speechSynthesis.onvoiceschanged !== undefined) {
        window.speechSynthesis.onvoiceschanged = pickVoice;
      }
    }

    toggleMusic() {
      this.musicEnabled = !this.musicEnabled;
      return this.musicEnabled;
    }

    toggleSfx() {
      this.sfxEnabled = !this.sfxEnabled;
      this.setStatus(this.sfxEnabled ? 'Audio: Ready' : 'SFX: Muted');
      return this.sfxEnabled;
    }

    startSingleMusicLoop() {
      if (this.musicTimer) return;
      this.musicTimer = setInterval(() => {
        if (!this.unlocked || !this.musicEnabled || !this.ctx || this.ctx.state !== 'running') return;
        const idx = this.noteIndex % this.melody.length;
        const freq = this.melody[idx];
        const bassFreq = this.bass[idx];
        const now = this.ctx.currentTime;
        if (freq > 0) this._tone(freq, 'triangle', now, 0.23, 0.08, this.musicGain);
        if (bassFreq > 0) this._tone(bassFreq, 'sine', now, 0.34, 0.06, this.musicGain);
        this.noteIndex++;
      }, 240);
    }

    _tone(freq, type, startTime, duration, peak, targetGain) {
      if (!this.ctx || !targetGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startTime);
      g.gain.setValueAtTime(0.0001, startTime);
      g.gain.exponentialRampToValueAtTime(peak, startTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
      osc.connect(g);
      g.connect(targetGain);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.02);
    }

    playDrop() {
      if (!this.unlocked || !this.sfxEnabled) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(220, t + 0.2);
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.24);
    }

    playStar() {
      if (!this.unlocked || !this.sfxEnabled) return;
      const t = this.ctx.currentTime;
      this._tone(987.77, 'sine', t, 0.12, 0.15, this.sfxGain);
      this._tone(1318.51, 'sine', t + 0.06, 0.2, 0.15, this.sfxGain);
    }

    playSelectProduct() {
      if (!this.unlocked || !this.sfxEnabled) return;
      const t = this.ctx.currentTime;
      [659.25, 880, 1174.66].forEach((f, i) => {
        this._tone(f, 'triangle', t + i * 0.05, 0.18, 0.16, this.sfxGain);
      });
    }

    playImpact() {
      if (!this.unlocked || !this.sfxEnabled) return;
      const t = this.ctx.currentTime;
      this._tone(150, 'sawtooth', t, 0.16, 0.15, this.sfxGain);
      this._tone(95, 'sawtooth', t + 0.05, 0.18, 0.13, this.sfxGain);
    }

    playFirework() {
      if (!this.unlocked || !this.sfxEnabled || !this.ctx) return;
      const t = this.ctx.currentTime;
      const len = Math.floor(this.ctx.sampleRate * 0.28);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.07));
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 950;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      src.start(t);
    }

    queueHurray() {
      if (!this.sfxEnabled) {
        this.setStatus('SFX: Muted');
        return;
      }
      // Cap queue at 2 so rapid deliveries play cleanly without piling up forever
      if (this.hurrayQueue < 2) {
        this.hurrayQueue++;
      }
      this._processHurrayQueue();
    }

    _processHurrayQueue() {
      if (this.isSpeakingHurray || this.hurrayQueue <= 0) return;
      this.hurrayQueue--;
      this.isSpeakingHurray = true;

      const finish = () => {
        setTimeout(() => {
          this.isSpeakingHurray = false;
          this._processHurrayQueue();
        }, 120);
      };

      // Always play a light celebratory sparkle chime
      if (this.unlocked) {
        const t = this.ctx.currentTime;
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          this._tone(f, 'triangle', t + i * 0.045, 0.18, 0.11, this.sfxGain);
        });
      }

      if ('speechSynthesis' in window) {
        try {
          if (window.speechSynthesis.paused) window.speechSynthesis.resume();
          const utter = new SpeechSynthesisUtterance('Hurray!');
          if (this.preferredVoice) utter.voice = this.preferredVoice;
          utter.lang = 'en-US';
          utter.pitch = 1.4;
          utter.rate = 1.1;
          utter.volume = 1.0;

          let started = false;
          const fallbackTimer = setTimeout(() => {
            if (!started) {
              this._playFormantHurrayFallback();
              finish();
            }
          }, 220);

          utter.onstart = () => {
            started = true;
            clearTimeout(fallbackTimer);
            this.setStatus('Voice: HURRAY! (Speech)');
          };
          utter.onend = () => {
            clearTimeout(fallbackTimer);
            this.setStatus('Audio: Ready');
            finish();
          };
          utter.onerror = () => {
            clearTimeout(fallbackTimer);
            this._playFormantHurrayFallback();
            finish();
          };

          window.speechSynthesis.speak(utter);
          return;
        } catch (_) {
          // Fall through to Web Audio formant vocal fallback
        }
      }

      this._playFormantHurrayFallback();
      finish();
    }

    // Audible human-like formant-filtered "Hu-RRAAAY!" fallback via Web Audio
    _playFormantHurrayFallback() {
      if (!this.unlocked || !this.ctx) {
        this.setStatus('Audio: Blocked');
        return;
      }
      this.setStatus('Voice: HURRAY! (WebAudio)');
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const formant1 = this.ctx.createBiquadFilter();
      const formant2 = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(290, t);
      osc.frequency.exponentialRampToValueAtTime(520, t + 0.14);
      osc.frequency.exponentialRampToValueAtTime(640, t + 0.28);
      osc.frequency.exponentialRampToValueAtTime(480, t + 0.45);

      formant1.type = 'bandpass';
      formant1.frequency.setValueAtTime(720, t);
      formant1.Q.value = 4.5;

      formant2.type = 'bandpass';
      formant2.frequency.setValueAtTime(1250, t);
      formant2.Q.value = 5.0;

      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.24, t + 0.05);
      g.gain.setValueAtTime(0.22, t + 0.3);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.48);

      osc.connect(formant1);
      formant1.connect(formant2);
      formant2.connect(g);
      g.connect(this.sfxGain);

      osc.start(t);
      osc.stop(t + 0.5);
    }

    playVictory() {
      if (!this.unlocked || !this.sfxEnabled) return;
      const t = this.ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => {
        this._tone(f, 'triangle', t + i * 0.1, 0.34, 0.16, this.sfxGain);
      });
    }
  }

  const els = {
    startScreen: document.getElementById('startScreen'),
    startBtn: document.getElementById('startBtn'),
    startModeBanner: document.getElementById('startModeBanner'),
    startOrderRule: document.getElementById('startOrderRule'),
    hud: document.getElementById('hud'),
    hudModeBadge: document.getElementById('hudModeBadge'),
    hudGiftCard: document.getElementById('hudGiftCard'),
    hudStarCard: document.getElementById('hudStarCard'),
    hudProductBar: document.getElementById('hudProductBar'),
    hudProductStatus: document.getElementById('hudProductStatus'),
    hudDelivered: document.getElementById('hudDelivered'),
    hudStars: document.getElementById('hudStars'),
    hudTimer: document.getElementById('hudTimer'),
    musicToggleBtn: document.getElementById('musicToggleBtn'),
    sfxToggleBtn: document.getElementById('sfxToggleBtn'),
    audioStatus: document.getElementById('audioStatus'),
    eventBanner: document.getElementById('eventBanner'),
    eventBannerTitle: document.getElementById('eventBannerTitle'),
    eventBannerSub: document.getElementById('eventBannerSub'),
    resultScreen: document.getElementById('resultScreen'),
    winGiftAnim: document.getElementById('winGiftAnim'),
    resultBadge: document.getElementById('resultBadge'),
    resultHeadline: document.getElementById('resultHeadline'),
    freeDeliveryBanner: document.getElementById('freeDeliveryBanner'),
    congratsTitle: document.getElementById('congratsTitle'),
    resultSubtext: document.getElementById('resultSubtext'),
    rewardRevealBox: document.getElementById('rewardRevealBox'),
    rewardProductSvg: document.getElementById('rewardProductSvg'),
    rewardDiscountText: document.getElementById('rewardDiscountText'),
    rewardOrderMsg: document.getElementById('rewardOrderMsg'),
    rewardSummaryMeta: document.getElementById('rewardSummaryMeta'),
    finalGifts: document.getElementById('finalGifts'),
    finalStars: document.getElementById('finalStars'),
    finalProduct: document.getElementById('finalProduct'),
    finalTime: document.getElementById('finalTime'),
    resultActions: document.getElementById('resultActions'),
    playAgainBtn: document.getElementById('playAgainBtn'),
    viewRewardBtn: document.getElementById('viewRewardBtn'),
    continueShopBtn: document.getElementById('continueShopBtn'),
    shoppingNotice: document.getElementById('shoppingNotice'),
    orderLockNote: document.getElementById('orderLockNote'),
    dealZone: document.getElementById('dealZone'),
    dealContent: document.getElementById('dealContent'),
    touchControls: document.getElementById('touchControls'),
    joystickZone: document.getElementById('joystickZone'),
    joystickKnob: document.getElementById('joystickKnob'),
    touchDropBtn: document.getElementById('touchDropBtn'),
  };

  const audio = new AudioEngine((status) => {
    if (els.audioStatus) els.audioStatus.textContent = status;
  });

  // Setup Mode UI
  const isDemoMode = GAME_MODE === 'DEMO';
  if (isDemoMode) {
    els.startModeBanner.textContent = 'JUDGE DEMO MODE — UNLIMITED REPLAYS';
    els.startModeBanner.classList.remove('customer-mode');
    els.startOrderRule.innerHTML = '🎬 <strong>Judge Demo Mode:</strong> Unlimited replays enabled for presentation!';
    els.hudModeBadge.classList.remove('hidden');
  } else {
    els.startModeBanner.textContent = `CUSTOMER MODE — ORDER ${ORDER_ID}`;
    els.startModeBanner.classList.add('customer-mode');
    els.startOrderRule.innerHTML = '🎟️ You can play this game only once per order. Complete your Christmas mission to unlock your special reward!';
    els.hudModeBadge.classList.add('hidden');
  }

  function triggerHudPop(el) {
    if (!el) return;
    el.classList.remove('pop-anim');
    void el.offsetWidth;
    el.classList.add('pop-anim');
  }

  let bannerTimer = null;
  function showBanner(title, sub, duration = 2200) {
    els.eventBannerTitle.textContent = title;
    els.eventBannerSub.textContent = sub || '';
    els.eventBanner.classList.remove('hidden');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => {
      els.eventBanner.classList.add('hidden');
    }, duration);
  }

  /* =========================================================================
     3. CANVAS & RESPONSIVE SCALING
     ========================================================================= */
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  let W = window.innerWidth;
  let H = window.innerHeight;
  let DPR = Math.min(window.devicePixelRatio || 1, 2);

  function resizeCanvas() {
    W = window.innerWidth;
    H = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(W * DPR);
    canvas.height = Math.floor(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  function groundY() {
    return H - Math.max(92, H * 0.14);
  }

  /* =========================================================================
     4. GAME STATE & ENTITIES
     ========================================================================= */
  const STATE = { START: 'start', PLAYING: 'playing', FINISHED: 'finished' };

  let gameState = STATE.START;
  let globalTime = 0;
  let missionStartMs = 0;
  let elapsedSec = 0;
  let timeLeftSec = MISSION_DURATION;

  let deliveredCount = 0;
  let starsCollected = 0;
  let selectedProductKey = null;
  let promptedProductSelection = false;
  let wonMission = false;

  const BASE_SPEED = 165;
  const MAX_SPEED_CAP = BASE_SPEED * 3.1;
  let currentWorldSpeed = BASE_SPEED;
  let cameraX = 0;

  let shakeTime = 0;
  let shakeIntensity = 0;

  const santa = {
    x: 180,
    y: 200,
    vy: 0,
    tilt: 0,
    slowTimer: 0,
    invulnTimer: 0,
    dropCooldown: 0,
    reindeerPhase: 0,
    trailTimer: 0,
  };

  const CHEER_MESSAGES = ['HURRAY!', 'THANK YOU, SANTA!', 'MERRY CHRISTMAS!'];
  const GIFT_PALETTES = [
    { box: '#e63946', ribbon: '#ffd369' },
    { box: '#2a9d8f', ribbon: '#ffffff' },
    { box: '#3a86ff', ribbon: '#ffbe0b' },
    { box: '#9b5de5', ribbon: '#f15bb5' },
  ];

  const MAX_PARTICLES = 420;
  const MAX_SNOW = 260;

  const bgStars = [];
  const snow = [];
  const bgTrees = [];
  const houses = [];
  const gifts = [];
  const magicStars = [];
  const skyObstacles = [];
  const houseObstacles = [];
  const particles = [];
  const confetti = [];
  const floatingTexts = [];

  let starSpawnTimer = 2.4;
  let skyObstacleTimer = 1.5;
  let houseObstacleTimer = 2.2;

  function initBackdrop() {
    bgStars.length = 0;
    for (let i = 0; i < 110; i++) {
      bgStars.push({
        x: Math.random() * W,
        y: Math.random() * H * 0.62,
        r: 0.8 + Math.random() * 1.8,
        phase: Math.random() * Math.PI * 2,
        speed: 1.2 + Math.random() * 2.2,
      });
    }
    snow.length = 0;
    for (let i = 0; i < MAX_SNOW; i++) {
      const layer = Math.random();
      snow.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 1 + layer * 2.6,
        vy: 26 + layer * 52,
        vx: -10 - layer * 20,
        sway: Math.random() * Math.PI * 2,
        alpha: 0.35 + layer * 0.55,
      });
    }
    bgTrees.length = 0;
    for (let i = 0; i < 18; i++) {
      bgTrees.push({
        x: (W / 16) * i + Math.random() * 40,
        scale: 0.7 + Math.random() * 0.75,
        hasLights: Math.random() < 0.5,
      });
    }
  }
  initBackdrop();

  const HOUSE_STYLES = ['manor', 'cottage', 'chalet', 'toyshop'];

  function spawnHouse(xPos) {
    const gY = groundY();
    const style = HOUSE_STYLES[Math.floor(Math.random() * HOUSE_STYLES.length)];
    const w = 165 + Math.random() * 55;
    const h = 118 + Math.random() * 42;
    const childCount = Math.random() < 0.55 ? 2 : 1;
    const children = [];
    for (let i = 0; i < childCount; i++) {
      children.push({
        offsetX: (i === 0 ? -36 : 38) + (Math.random() * 10 - 5),
        coatColor: ['#e63946', '#2a9d8f', '#f77f00', '#7209b7', '#3a86ff'][Math.floor(Math.random() * 5)],
        hatColor: ['#ffd369', '#ffffff', '#ff4d6d', '#4cc9f0'][Math.floor(Math.random() * 4)],
        phase: Math.random() * Math.PI * 2,
        celebrating: 0,
        speech: '',
        speechTimer: 0,
      });
    }
    houses.push({
      x: xPos,
      y: gY,
      w,
      h,
      style,
      roofColor: ['#7f1d1d', '#1e3a5f', '#4a2545', '#1b4332'][Math.floor(Math.random() * 4)],
      wallColor: ['#f5e6cc', '#e9d8a6', '#e0ecff', '#f4d8cd'][Math.floor(Math.random() * 4)],
      delivered: false,
      lit: Math.random() < 0.55,
      hasYardTree: Math.random() < 0.7,
      children,
      smokeTimer: 0,
    });
  }

  function seedHouses() {
    houses.length = 0;
    const count = Math.max(4, Math.ceil(W / 290) + 1);
    for (let i = 0; i < count; i++) {
      spawnHouse(180 + i * 290);
    }
  }
  seedHouses();

  function addParticle(p) {
    if (particles.length >= MAX_PARTICLES) particles.shift();
    particles.push(p);
  }

  function spawnExplosion(x, y, color, count = 24, speed = 180) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.9) * speed;
      addParticle({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 35,
        r: 2.2 + Math.random() * 3.5,
        color,
        life: 0.55 + Math.random() * 0.55,
        maxLife: 1.1,
        gravity: 130,
      });
    }
  }

  function spawnFirework(x, y) {
    const palette = ['#ffd369', '#ff4d6d', '#4cc9f0', '#38ef7d', '#c77dff'];
    const c = palette[Math.floor(Math.random() * palette.length)];
    spawnExplosion(x, y, c, 36, 220);
    audio.playFirework();
  }

  function addFloatingText(x, y, text, color = '#ffd369') {
    floatingTexts.push({ x, y, text, color, life: 1.3, vy: -45 });
  }

  /* =========================================================================
     5. INPUT HANDLING (FORWARD-ONLY + VERTICAL STEERING)
     ========================================================================= */
  const keys = {};
  let touchMoveY = 0;
  let touchForward = 0;

  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowRight'].includes(e.code)) {
      if (gameState === STATE.PLAYING) e.preventDefault();
    }
    if (e.code === 'Space' && gameState === STATE.PLAYING) {
      dropGift();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });

  const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  function updateTouchVisibility() {
    if (isTouchDevice && gameState === STATE.PLAYING) {
      els.touchControls.classList.remove('hidden');
    } else {
      els.touchControls.classList.add('hidden');
    }
  }

  let joyActive = false;
  let joyCenterX = 0;
  let joyCenterY = 0;

  els.joystickZone.addEventListener('touchstart', (e) => {
    e.preventDefault();
    audio.unlock();
    const rect = els.joystickZone.getBoundingClientRect();
    joyCenterX = rect.left + rect.width / 2;
    joyCenterY = rect.top + rect.height / 2;
    joyActive = true;
    handleJoystick(e.touches[0]);
  }, { passive: false });

  els.joystickZone.addEventListener('touchmove', (e) => {
    e.preventDefault();
    if (joyActive) handleJoystick(e.touches[0]);
  }, { passive: false });

  const resetJoystick = () => {
    joyActive = false;
    touchMoveY = 0;
    touchForward = 0;
    els.joystickKnob.style.transform = 'translate(0px, 0px)';
  };
  els.joystickZone.addEventListener('touchend', resetJoystick);
  els.joystickZone.addEventListener('touchcancel', resetJoystick);

  function handleJoystick(touch) {
    const maxR = 42;
    let dx = Math.max(0, touch.clientX - joyCenterX);
    let dy = touch.clientY - joyCenterY;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    touchForward = dx / maxR;
    touchMoveY = dy / maxR;
    els.joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  els.touchDropBtn.addEventListener('touchstart', (e) => {
    e.preventDefault();
    audio.unlock();
    if (gameState === STATE.PLAYING) dropGift();
  }, { passive: false });

  /* =========================================================================
     6. 3-PRODUCT SELECTION & MISSION FLOW
     ========================================================================= */
  const productButtons = Array.from(document.querySelectorAll('.product-opt-btn'));

  function updateProductSelectorUI() {
    const prod = selectedProductKey ? PRODUCTS[selectedProductKey] : null;
    els.hudProductStatus.textContent = prod
      ? `SELECTED: ${prod.icon} ${prod.name}`
      : 'SELECT YOUR PRODUCT';

    for (let i = 0; i < productButtons.length; i++) {
      const btn = productButtons[i];
      const isSelected = btn.dataset.product === selectedProductKey;
      btn.classList.toggle('selected', isSelected);
      const check = btn.querySelector('.opt-check');
      if (check) check.classList.toggle('hidden', !isSelected);
    }
  }

  for (let i = 0; i < productButtons.length; i++) {
    const btn = productButtons[i];
    const handleSelect = (e) => {
      if (e) e.preventDefault();
      if (gameState !== STATE.PLAYING) return;
      audio.unlock();
      const key = btn.dataset.product;
      if (!PRODUCTS[key]) return;
      selectedProductKey = key;
      updateProductSelectorUI();
      triggerHudPop(els.hudProductBar);
      audio.playSelectProduct();
      const prod = PRODUCTS[key];
      showBanner(`${prod.icon} ${prod.name} SELECTED!`, `₹${prod.discount} OFF ready when you complete the mission!`, 1900);
    };
    btn.addEventListener('click', handleSelect);
    btn.addEventListener('touchstart', handleSelect, { passive: false });
  }

  function startMission() {
    if (!isDemoMode && loadOrderState()?.completed) return;
    audio.unlock();
    if (isDemoMode) demoAttemptCount++;

    deliveredCount = 0;
    starsCollected = 0;
    selectedProductKey = null;
    promptedProductSelection = false;
    wonMission = false;
    elapsedSec = 0;
    timeLeftSec = MISSION_DURATION;
    currentWorldSpeed = BASE_SPEED;
    cameraX = 0;

    santa.x = Math.min(200, W * 0.2);
    santa.y = Math.max(120, H * 0.26);
    santa.vy = 0;
    santa.tilt = 0;
    santa.slowTimer = 0;
    santa.invulnTimer = 0;
    santa.dropCooldown = 0;

    gifts.length = 0;
    magicStars.length = 0;
    skyObstacles.length = 0;
    houseObstacles.length = 0;
    particles.length = 0;
    confetti.length = 0;
    floatingTexts.length = 0;

    starSpawnTimer = 2.2;
    skyObstacleTimer = 1.5;
    houseObstacleTimer = 2.0;

    seedHouses();
    updateProductSelectorUI();
    els.shoppingNotice.classList.add('hidden');

    els.startScreen.classList.add('hidden');
    els.resultScreen.classList.add('hidden');
    els.hud.classList.remove('hidden');

    missionStartMs = performance.now();
    gameState = STATE.PLAYING;
    updateHUD();
    updateTouchVisibility();
    showBanner('🎅 MISSION STARTED!', 'Deliver 30 gifts, collect 8 stars & choose 1 product at the top!', 2600);
  }

  function dropGift() {
    if (santa.dropCooldown > 0 || gameState !== STATE.PLAYING) return;
    santa.dropCooldown = 0.22;
    const pal = GIFT_PALETTES[Math.floor(Math.random() * GIFT_PALETTES.length)];
    gifts.push({
      x: santa.x - 8,
      y: santa.y + 18,
      vx: 35,
      vy: 70,
      rot: 0,
      rotSpeed: (Math.random() - 0.5) * 6,
      size: 24,
      boxColor: pal.box,
      ribbonColor: pal.ribbon,
    });
    audio.playDrop();
  }

  function endMission(won) {
    if (gameState === STATE.FINISHED) return;
    gameState = STATE.FINISHED;
    wonMission = won;

    const completedSeconds = Math.min(MISSION_DURATION, Math.round(elapsedSec));
    const prod = selectedProductKey ? PRODUCTS[selectedProductKey] : null;
    const rewardUnlocked = Boolean(won && prod);
    const rewardId = rewardUnlocked
      ? (isDemoMode ? `DEMO-REW-${demoAttemptCount}` : `REW-${ORDER_ID}`)
      : null;
    const discountAmount = rewardUnlocked ? prod.discount : 0;

    const orderRecord = {
      orderId: isDemoMode ? `DEMO-ORDER-${demoAttemptCount}` : ORDER_ID,
      completed: true,
      won: rewardUnlocked,
      delivered: deliveredCount,
      stars: starsCollected,
      productKey: selectedProductKey,
      productSelected: Boolean(prod),
      discountAmount,
      rewardId,
      redeemed: false,
      timeCompleted: completedSeconds,
      finishedAt: new Date().toISOString(),
    };
    if (!isDemoMode) {
      saveOrderState(orderRecord);
    }
    renderResultAndDealZone(orderRecord, true);
  }

  function renderResultAndDealZone(record, animateCelebration) {
    els.startScreen.classList.add('hidden');
    els.hud.classList.add('hidden');
    els.shoppingNotice.classList.add('hidden');
    updateTouchVisibility();

    const prod = record.productKey ? PRODUCTS[record.productKey] : null;
    const isFullWin = Boolean(record.won && record.productSelected && prod && record.discountAmount > 0);

    if (isFullWin) {
      els.winGiftAnim.classList.remove('hidden');
      els.resultBadge.textContent = isDemoMode ? '🎬 DEMO REWARD UNLOCKED' : '🎉 ORDER REWARD UNLOCKED';
      els.resultHeadline.textContent = 'YOU WON! 🎉';
      els.freeDeliveryBanner.classList.remove('hidden');
      els.congratsTitle.classList.remove('hidden');
      els.resultSubtext.textContent = 'You completed the Christmas mission!';

      els.rewardProductSvg.innerHTML = prod.svg;
      els.rewardDiscountText.textContent = `${prod.icon} GET ₹${record.discountAmount} OFF ON ${prod.name}!`;
      els.rewardOrderMsg.textContent = `Enjoy this special offer when you purchase ${prod.label} with this order.`;
      els.rewardSummaryMeta.innerHTML = `
        <span class="meta-chip">${isDemoMode ? 'Demo Order ID' : 'Order ID'}: <strong>${record.orderId}</strong></span>
        <span class="meta-chip">Reward ID: <strong>${record.rewardId}</strong></span>
        <span class="meta-chip" id="metaRedeemStatus">Status: <strong>${record.redeemed ? 'Redeemed' : 'Available'}</strong></span>
      `;
      els.rewardRevealBox.classList.remove('hidden');

      els.viewRewardBtn.classList.remove('hidden');
      els.continueShopBtn.classList.remove('hidden');

      if (animateCelebration) {
        audio.playVictory();
        houses.forEach((h) => {
          h.lit = true;
          h.children.forEach((c) => {
            c.celebrating = 8.0;
            c.speech = CHEER_MESSAGES[Math.floor(Math.random() * CHEER_MESSAGES.length)];
            c.speechTimer = 8.0;
          });
        });
        spawnFirework(W * 0.25, H * 0.22);
        spawnFirework(W * 0.5, H * 0.18);
        spawnFirework(W * 0.75, H * 0.24);
        for (let i = 0; i < 85; i++) {
          confetti.push({
            x: Math.random() * W,
            y: -20 - Math.random() * 200,
            vx: (Math.random() - 0.5) * 90,
            vy: 70 + Math.random() * 110,
            color: ['#ffd369', '#e63946', '#2ec4b6', '#ffffff', '#c77dff'][Math.floor(Math.random() * 5)],
            size: 5 + Math.random() * 5,
            rot: Math.random() * Math.PI * 2,
          });
        }
      }
    } else {
      els.winGiftAnim.classList.add('hidden');
      els.resultBadge.textContent = '⏰ MISSION ENDED';
      els.resultHeadline.textContent = 'CHRISTMAS MISSION INCOMPLETE';
      els.freeDeliveryBanner.classList.add('hidden');
      els.congratsTitle.classList.add('hidden');
      els.rewardRevealBox.classList.add('hidden');
      els.viewRewardBtn.classList.add('hidden');
      els.continueShopBtn.classList.add('hidden');
      els.resultSubtext.textContent = !record.productSelected
        ? 'No product was selected during the mission—no reward unlocked.'
        : 'Deliver 30 gifts, collect 8 stars & select 1 product within 90 seconds to win!';
    }

    els.finalGifts.textContent = `${record.delivered} / ${TARGET_GIFTS}`;
    els.finalStars.textContent = `${record.stars} / ${TARGET_STARS}`;
    els.finalProduct.textContent = (record.productSelected && prod) ? `${prod.icon} ${prod.name}` : 'Not selected';
    els.finalTime.textContent = `${record.timeCompleted || MISSION_DURATION}s`;

    if (isDemoMode) {
      els.playAgainBtn.classList.remove('hidden');
      els.orderLockNote.innerHTML = '🎬 <strong>JUDGE DEMO MODE:</strong> Rewards shown are simulated for presentation. Click <strong>PLAY AGAIN</strong> for a fresh attempt!';
    } else {
      els.playAgainBtn.classList.add('hidden');
      els.orderLockNote.innerHTML = `Order <strong>${record.orderId}</strong> • One attempt per order (backend validation required for live checkout).`;
    }

    if (isFullWin) {
      const demoTag = isDemoMode ? '<div class="deal-reward-id" style="color:#5eead4;">Simulated Demo Reward (Not an actual shopping coupon)</div>' : '';
      els.dealContent.innerHTML = `
        <div class="deal-single-card">
          ${prod.svg}
          <h3>${prod.name}</h3>
          <div class="deal-discount-big">GET ₹${record.discountAmount} OFF!</div>
          <div class="deal-free-pill">FREE DELIVERY! 🎁</div>
          <div class="deal-reward-id">Order: <strong>${record.orderId}</strong> • Reward ID: <strong>${record.rewardId}</strong></div>
          ${demoTag}
          <button id="redeemOfferBtn" class="btn-redeem" type="button" ${record.redeemed ? 'disabled' : ''}>
            ${record.redeemed ? '✓ OFFER REDEEMED' : 'REDEEM MY OFFER'}
          </button>
        </div>
      `;
      const redeemBtn = document.getElementById('redeemOfferBtn');
      if (redeemBtn && !record.redeemed) {
        redeemBtn.addEventListener('click', () => {
          record.redeemed = true;
          if (!isDemoMode) saveOrderState(record);
          redeemBtn.disabled = true;
          redeemBtn.textContent = isDemoMode ? '✓ DEMO OFFER REDEEMED' : '✓ OFFER REDEEMED';
          const statusChip = document.getElementById('metaRedeemStatus');
          if (statusChip) statusChip.innerHTML = 'Status: <strong>Redeemed</strong>';
          audio.playSelectProduct();
        });
      }
    } else {
      els.dealContent.innerHTML = `
        <div class="deal-single-card">
          ${prod ? prod.svg : '<div style="font-size:2.4rem;">🍫 🍪 🧇</div>'}
          <h3>${prod ? prod.name : 'NO PRODUCT SELECTED'}</h3>
          <p class="result-subtext" style="margin: 10px 0 0;">COMPLETE YOUR CHRISTMAS MISSION &amp; SELECT ONE PRODUCT TO UNLOCK YOUR DEAL!</p>
        </div>
      `;
    }

    els.resultScreen.classList.remove('hidden');
  }

  function updateHUD() {
    els.hudDelivered.textContent = `${deliveredCount} / ${TARGET_GIFTS}`;
    els.hudStars.textContent = `${starsCollected} / ${TARGET_STARS}`;
    const displaySec = Math.max(0, Math.ceil(timeLeftSec));
    els.hudTimer.textContent = `${displaySec}s`;
  }

  /* =========================================================================
     7. UPDATE LOOP
     ========================================================================= */
  const SKY_OBSTACLE_TYPES = [
    'storm_cloud', 'ice_crystal', 'snowball', 'bird',
    'ice_barrier', 'wind_gust', 'frozen_branch', 'snow_cloud', 'twisting_ice',
  ];
  const HOUSE_OBSTACLE_TYPES = [
    'tall_chimney', 'big_tree', 'snow_roof', 'deco_tower',
    'hanging_lights', 'festive_deco', 'snow_balcony',
  ];

  function update(dt) {
    globalTime += dt;
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);

    const windDrift = gameState === STATE.PLAYING ? currentWorldSpeed * 0.25 : 18;
    for (let i = 0; i < snow.length; i++) {
      const s = snow[i];
      s.sway += dt * 1.4;
      s.x += (s.vx - windDrift + Math.sin(s.sway) * 14) * dt;
      s.y += s.vy * dt;
      if (s.y > H + 10) { s.y = -8; s.x = Math.random() * W; }
      if (s.x < -10) s.x = W + 8;
      if (s.x > W + 10) s.x = -8;
    }

    if (gameState === STATE.START) {
      santa.reindeerPhase += dt * 8.5;
      santa.x += 115 * dt;
      santa.y = H * 0.22 + Math.sin(globalTime * 1.4) * 22;
      santa.tilt = Math.cos(globalTime * 1.4) * 0.05;
      if (santa.x > W + 240) santa.x = -240;
      spawnSleighTrail(dt);
      updateParticles(dt);
      updateHouses(dt, 45);
      return;
    }

    if (gameState === STATE.FINISHED) {
      if (wonMission) {
        santa.reindeerPhase += dt * 10;
        santa.x += 130 * dt;
        if (santa.x > W + 240) santa.x = -240;
        santa.y = H * 0.22 + Math.sin(globalTime * 2) * 18;
        spawnSleighTrail(dt);
        if (Math.random() < dt * 1.5) {
          spawnFirework(W * (0.2 + Math.random() * 0.6), H * (0.15 + Math.random() * 0.25));
        }
        for (const c of confetti) {
          c.y += c.vy * dt;
          c.x += c.vx * dt;
          c.rot += dt * 4;
          if (c.y > H + 20) { c.y = -10; c.x = Math.random() * W; }
        }
      }
      updateParticles(dt);
      updateFloatingTexts(dt);
      updateHouses(dt, wonMission ? 70 : 0);
      return;
    }

    // Accurate 90-second countdown
    elapsedSec = (performance.now() - missionStartMs) / 1000;
    timeLeftSec = Math.max(0, MISSION_DURATION - elapsedSec);
    if (timeLeftSec <= 0) {
      updateHUD();
      endMission(
        deliveredCount >= TARGET_GIFTS &&
        starsCollected >= TARGET_STARS &&
        Boolean(selectedProductKey && PRODUCTS[selectedProductKey])
      );
      return;
    }

    const rawTargetSpeed = Math.min(MAX_SPEED_CAP, BASE_SPEED * (1 + elapsedSec * 0.10));
    const speedFactor = santa.slowTimer > 0 ? 0.58 : 1.0;
    const desiredSpeed = rawTargetSpeed * speedFactor;
    currentWorldSpeed += (desiredSpeed - currentWorldSpeed) * Math.min(1, 2.5 * dt);
    cameraX += currentWorldSpeed * dt;

    if (santa.slowTimer > 0) santa.slowTimer = Math.max(0, santa.slowTimer - dt);
    if (santa.invulnTimer > 0) santa.invulnTimer = Math.max(0, santa.invulnTimer - dt);
    if (santa.dropCooldown > 0) santa.dropCooldown = Math.max(0, santa.dropCooldown - dt);

    // Forward-only movement + smooth vertical control
    let moveY = 0;
    let forwardSurge = 0;
    if (keys.ArrowUp || keys.KeyW) moveY -= 1;
    if (keys.ArrowDown || keys.KeyS) moveY += 1;
    if (keys.ArrowRight || keys.KeyD) forwardSurge = 1;
    if (Math.abs(touchMoveY) > 0.06) moveY = touchMoveY;
    if (touchForward > 0.06) forwardSurge = Math.max(forwardSurge, touchForward);

    const baseAnchorX = Math.min(230, W * 0.22);
    const targetX = baseAnchorX + forwardSurge * Math.min(140, W * 0.14);
    const targetVy = moveY * 290;
    santa.vy += (targetVy - santa.vy) * Math.min(1, 8.5 * dt);
    santa.y += santa.vy * dt + Math.sin(globalTime * 2.8) * 14 * dt;

    const nextX = santa.x + (targetX - santa.x) * Math.min(1, 4.5 * dt);
    santa.x = Math.max(baseAnchorX, Math.min(W - 150, nextX));

    santa.y = Math.max(82, Math.min(groundY() - 165, santa.y));
    santa.tilt = (santa.vy / 340) * 0.22;
    santa.reindeerPhase += dt * (9 + (currentWorldSpeed / BASE_SPEED) * 3.5);
    spawnSleighTrail(dt);

    for (let i = 0; i < bgTrees.length; i++) {
      bgTrees[i].x -= currentWorldSpeed * 0.42 * dt;
      if (bgTrees[i].x < -60) bgTrees[i].x = W + 60;
    }
    updateHouses(dt, currentWorldSpeed);

    // Spawn Magical Stars
    starSpawnTimer -= dt;
    if (starSpawnTimer <= 0) {
      starSpawnTimer = Math.max(1.8, 3.5 - elapsedSec * 0.015) + Math.random() * 1.4;
      magicStars.push({
        x: W + 50,
        y: 95 + Math.random() * Math.max(80, groundY() - 290),
        r: 17,
        phase: Math.random() * Math.PI * 2,
      });
    }

    // Obstacles begin after 10 seconds
    if (elapsedSec >= 10) {
      const difficultyRatio = Math.min(1, (elapsedSec - 10) / 80);

      skyObstacleTimer -= dt;
      if (skyObstacleTimer <= 0) {
        skyObstacleTimer = Math.max(1.05, 2.7 - difficultyRatio * 1.5) + Math.random() * 0.8;
        const type = SKY_OBSTACLE_TYPES[Math.floor(Math.random() * SKY_OBSTACLE_TYPES.length)];
        const spawnY = 95 + Math.random() * Math.max(90, groundY() - 300);
        if (Math.abs(W + 90 - santa.x) > 180) {
          skyObstacles.push({
            type,
            x: W + 90,
            y: spawnY,
            r: type === 'ice_barrier' ? 32 : 26,
            vy: type === 'bird' || type === 'twisting_ice' ? (Math.random() - 0.5) * 55 : 0,
            rot: 0,
          });
        }
      }

      houseObstacleTimer -= dt;
      if (houseObstacleTimer <= 0) {
        houseObstacleTimer = Math.max(1.7, 3.6 - difficultyRatio * 1.6) + Math.random() * 1.1;
        const type = HOUSE_OBSTACLE_TYPES[Math.floor(Math.random() * HOUSE_OBSTACLE_TYPES.length)];
        houseObstacles.push({
          type,
          x: W + 100,
          y: groundY() - 125 - Math.random() * 45,
          r: 24,
        });
      }
    }

    // Update Gifts & Check Deliveries
    for (let i = gifts.length - 1; i >= 0; i--) {
      const g = gifts[i];
      g.vy += 450 * dt;
      g.x += (g.vx - currentWorldSpeed * 0.38) * dt;
      g.y += g.vy * dt;
      g.rot += g.rotSpeed * dt;

      if (Math.random() < 0.6) {
        addParticle({
          x: g.x, y: g.y,
          vx: (Math.random() - 0.5) * 28,
          vy: -18,
          r: 2.3,
          color: '#ffd369',
          life: 0.38,
          maxLife: 0.38,
          gravity: 0,
        });
      }

      let delivered = false;
      for (const h of houses) {
        if (h.delivered) continue;
        if (
          g.x >= h.x - h.w * 0.58 &&
          g.x <= h.x + h.w * 0.58 &&
          g.y >= h.y - h.h - 45 &&
          g.y <= h.y + 12
        ) {
          h.delivered = true;
          h.lit = true;
          deliveredCount++;
          triggerHudPop(els.hudGiftCard);

          h.children.forEach((c) => {
            c.celebrating = 3.8;
            c.speech = CHEER_MESSAGES[Math.floor(Math.random() * CHEER_MESSAGES.length)];
            c.speechTimer = 3.5;
          });
          spawnExplosion(g.x, g.y, '#ffd369', 28, 195);
          addFloatingText(g.x, g.y - 26, 'HURRAY! 🎁', '#ffd369');
          audio.queueHurray();
          delivered = true;
          break;
        }
      }

      if (delivered) {
        gifts.splice(i, 1);
      } else if (g.y >= groundY() + 6) {
        spawnExplosion(g.x, groundY(), '#ffffff', 10, 75);
        gifts.splice(i, 1);
      }
    }

    // Update Magical Stars (squared-distance collision optimization)
    for (let i = magicStars.length - 1; i >= 0; i--) {
      const st = magicStars[i];
      st.x -= currentWorldSpeed * dt;
      st.phase += dt * 4.5;
      const dx = santa.x - st.x;
      const dy = santa.y - st.y;
      const hitR = st.r + 36;
      if (dx * dx + dy * dy < hitR * hitR) {
        starsCollected++;
        triggerHudPop(els.hudStarCard);
        audio.playStar();
        spawnExplosion(st.x, st.y, '#ffe066', 18, 150);
        addFloatingText(st.x, st.y - 16, 'MAGICAL STAR! ⭐', '#ffe066');
        magicStars.splice(i, 1);
        continue;
      }
      if (st.x < -60) magicStars.splice(i, 1);
    }

    // Obstacles Collision (squared-distance check)
    const checkObstacles = (list, speedMult) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const ob = list[i];
        ob.x -= currentWorldSpeed * speedMult * dt;
        if (ob.vy) ob.y += ob.vy * dt;
        if (ob.rot !== undefined) ob.rot += dt * 2.4;

        if (santa.invulnTimer <= 0) {
          const dx = santa.x - ob.x;
          const dy = santa.y - ob.y;
          const hitR = ob.r + 24;
          if (dx * dx + dy * dy < hitR * hitR) {
            santa.invulnTimer = 1.25;
            santa.slowTimer = 1.1;
            shakeTime = 0.28;
            shakeIntensity = 8;
            audio.playImpact();
            spawnExplosion(santa.x, santa.y, '#72efdd', 16, 140);
            addFloatingText(santa.x, santa.y - 24, 'ICY GUST!', '#ff4d6d');
          }
        }
        if (ob.x < -100) list.splice(i, 1);
      }
    };
    checkObstacles(skyObstacles, 1.08);
    checkObstacles(houseObstacles, 1.0);

    updateParticles(dt);
    updateFloatingTexts(dt);
    updateHUD();

    if (deliveredCount >= TARGET_GIFTS && starsCollected >= TARGET_STARS) {
      if (selectedProductKey && PRODUCTS[selectedProductKey]) {
        endMission(true);
      } else if (!promptedProductSelection) {
        promptedProductSelection = true;
        showBanner('⚠️ SELECT YOUR PRODUCT!', 'Choose Chocolate, Biscuits, or Wafers at the top to win!', 2800);
      }
    }
  }

  function updateHouses(dt, speed) {
    for (let i = houses.length - 1; i >= 0; i--) {
      const h = houses[i];
      h.x -= speed * dt;
      h.smokeTimer -= dt;
      if (h.smokeTimer <= 0) {
        h.smokeTimer = 0.28;
        addParticle({
          x: h.x + h.w * 0.26,
          y: h.y - h.h - 38,
          vx: -16 - Math.random() * 14,
          vy: -26 - Math.random() * 14,
          r: 5 + Math.random() * 5,
          color: 'rgba(226, 232, 240, 0.45)',
          life: 1.5,
          maxLife: 1.5,
          gravity: -6,
        });
      }
      for (const c of h.children) {
        c.phase += dt * (c.celebrating > 0 ? 11 : 5);
        if (c.celebrating > 0) c.celebrating = Math.max(0, c.celebrating - dt);
        if (c.speechTimer > 0) c.speechTimer = Math.max(0, c.speechTimer - dt);
      }
      if (h.x < -260) houses.splice(i, 1);
    }

    const rightmost = houses.reduce((max, h) => Math.max(max, h.x), 0);
    if (rightmost < W + 120) {
      spawnHouse(Math.max(W + 160, rightmost + 275 + Math.random() * 90));
    }
  }

  function spawnSleighTrail(dt) {
    santa.trailTimer -= dt;
    if (santa.trailTimer > 0) return;
    santa.trailTimer = 0.04;
    addParticle({
      x: santa.x - 44,
      y: santa.y + 10 + (Math.random() - 0.5) * 12,
      vx: -65 - Math.random() * 35,
      vy: (Math.random() - 0.5) * 24,
      r: 2.6,
      color: Math.random() < 0.5 ? '#ffd369' : '#ffeaa7',
      life: 0.55,
      maxLife: 0.55,
      gravity: 10,
    });
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
  }

  function updateFloatingTexts(dt) {
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y += ft.vy * dt;
      ft.life -= dt;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }
  }

  /* =========================================================================
     8. PROCEDURAL RENDERER
     ========================================================================= */
  function render() {
    ctx.save();
    if (shakeTime > 0) {
      ctx.translate((Math.random() - 0.5) * shakeIntensity * 2, (Math.random() - 0.5) * shakeIntensity * 2);
    }

    const gY = groundY();
    const skyGrad = ctx.createLinearGradient(0, 0, 0, gY);
    skyGrad.addColorStop(0, '#040b24');
    skyGrad.addColorStop(0.55, '#0b1e48');
    skyGrad.addColorStop(1, '#18376b');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, W, H);

    for (const s of bgStars) {
      const alpha = 0.35 + 0.65 * Math.abs(Math.sin(globalTime * s.speed + s.phase));
      ctx.fillStyle = `rgba(255, 250, 225, ${alpha})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    drawAurora();
    drawMoon();
    drawMountains(gY);
    drawBackgroundTrees(gY);

    const groundGrad = ctx.createLinearGradient(0, gY, 0, H);
    groundGrad.addColorStop(0, '#eaf4ff');
    groundGrad.addColorStop(1, '#b6cde8');
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, gY, W, H - gY);

    for (const h of houses) drawLargeHouse(h);
    for (const st of magicStars) drawMagicStar(st);
    for (const ob of houseObstacles) drawHouseObstacle(ob);
    for (const ob of skyObstacles) drawSkyObstacle(ob);
    for (const g of gifts) drawGift(g);
    drawSantaAndReindeer();

    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (const c of confetti) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
      ctx.restore();
    }

    ctx.font = '800 17px Outfit, sans-serif';
    ctx.textAlign = 'center';
    for (const ft of floatingTexts) {
      ctx.globalAlpha = Math.max(0, ft.life);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    for (const s of snow) {
      ctx.fillStyle = `rgba(255, 255, 255, ${s.alpha})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawAurora() {
    const colors = ['rgba(46, 196, 182, 0.32)', 'rgba(131, 56, 236, 0.25)'];
    for (let layer = 0; layer < 2; layer++) {
      ctx.save();
      const grad = ctx.createLinearGradient(0, H * 0.04, 0, H * 0.4);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.5, colors[layer]);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, H * 0.24);
      for (let x = 0; x <= W; x += 40) {
        const y = H * (0.14 + layer * 0.06) + Math.sin(x * 0.004 + globalTime * (0.5 + layer * 0.2)) * 30;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W, H * 0.42);
      ctx.lineTo(0, H * 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function drawMoon() {
    const mx = W * 0.84;
    const my = H * 0.17;
    const mr = Math.min(W, H) * 0.068;
    const halo = ctx.createRadialGradient(mx, my, mr * 0.4, mx, my, mr * 2.6);
    halo.addColorStop(0, 'rgba(255, 248, 214, 0.5)');
    halo.addColorStop(1, 'rgba(255, 232, 170, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(mx, my, mr * 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff9db';
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawMountains(gY) {
    const shift = (cameraX * 0.12) % W;
    ctx.fillStyle = '#0f2347';
    ctx.beginPath();
    ctx.moveTo(0, gY);
    const step = W / 6;
    for (let i = 0; i <= 7; i++) {
      const px = i * step - (shift % step);
      const py = gY - (i % 2 === 0 ? 85 : 165);
      ctx.lineTo(px, py);
    }
    ctx.lineTo(W, gY);
    ctx.closePath();
    ctx.fill();
  }

  function drawBackgroundTrees(gY) {
    for (const t of bgTrees) {
      const s = t.scale;
      ctx.fillStyle = '#14453d';
      for (let tier = 0; tier < 3; tier++) {
        const tw = (32 - tier * 7) * s;
        const th = 28 * s;
        const ty = gY - tier * 17 * s;
        ctx.beginPath();
        ctx.moveTo(t.x, ty - th);
        ctx.lineTo(t.x - tw, ty);
        ctx.lineTo(t.x + tw, ty);
        ctx.closePath();
        ctx.fill();
      }
      if (t.hasLights) {
        const colors = ['#ff4d6d', '#ffd369', '#4cc9f0', '#38ef7d'];
        for (let l = 0; l < 4; l++) {
          if (Math.sin(globalTime * 4 + l + t.x) <= 0) continue;
          ctx.fillStyle = colors[l];
          ctx.beginPath();
          ctx.arc(t.x + (l - 1.5) * 7 * s, gY - (10 + l * 10) * s, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  function drawLargeHouse(h) {
    const x = h.x;
    const y = h.y;
    const w = h.w;
    const hgt = h.h;
    const isLit = h.lit || wonMission;

    if (isLit) {
      const gGlow = ctx.createRadialGradient(x, y - 10, 10, x, y - 10, w * 0.78);
      gGlow.addColorStop(0, 'rgba(255, 211, 105, 0.28)');
      gGlow.addColorStop(1, 'rgba(255, 211, 105, 0)');
      ctx.fillStyle = gGlow;
      ctx.beginPath();
      ctx.ellipse(x, y, w * 0.78, 28, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#7f3c3c';
    ctx.fillRect(x + w * 0.22, y - hgt - 46, 22, 48);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + w * 0.22 - 3, y - hgt - 49, 28, 5);

    ctx.fillStyle = h.wallColor;
    ctx.fillRect(x - w / 2, y - hgt, w, hgt);

    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fillRect(x - w / 2, y - hgt * 0.52, w, 5);

    const roofPeak = h.style === 'chalet' ? 68 : 52;
    ctx.fillStyle = h.roofColor;
    ctx.beginPath();
    ctx.moveTo(x - w / 2 - 16, y - hgt);
    ctx.lineTo(x, y - hgt - roofPeak);
    ctx.lineTo(x + w / 2 + 16, y - hgt);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - w / 2 - 14, y - hgt);
    ctx.lineTo(x, y - hgt - roofPeak);
    ctx.lineTo(x + w / 2 + 14, y - hgt);
    ctx.stroke();

    const bulbs = ['#ff4d6d', '#ffd369', '#4cc9f0', '#38ef7d'];
    for (let b = 0; b < 9; b++) {
      const bx = x - w / 2 + (b / 8) * w;
      ctx.fillStyle = bulbs[(b + Math.floor(globalTime * 3.5)) % bulbs.length];
      ctx.beginPath();
      ctx.arc(bx, y - hgt + 5, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#5c341f';
    ctx.beginPath();
    ctx.roundRect(x - 16, y - 46, 32, 46, [8, 8, 0, 0]);
    ctx.fill();
    ctx.strokeStyle = '#2d6a4f';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(x, y - 28, 7, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = isLit ? '#ffd166' : '#334155';
    if (isLit) {
      ctx.shadowColor = '#ffb703';
      ctx.shadowBlur = 18;
    }
    ctx.fillRect(x - w * 0.36, y - hgt * 0.84, 28, 28);
    ctx.fillRect(x + w * 0.16, y - hgt * 0.84, 28, 28);
    ctx.fillRect(x - w * 0.38, y - hgt * 0.4, 28, 26);
    ctx.fillRect(x + w * 0.18, y - hgt * 0.4, 28, 26);
    ctx.shadowBlur = 0;

    if (h.hasYardTree) {
      const tx = x + w * 0.56;
      ctx.fillStyle = '#1b4332';
      for (let t = 0; t < 3; t++) {
        ctx.beginPath();
        ctx.moveTo(tx, y - 54 - t * 14);
        ctx.lineTo(tx - 20 + t * 4, y - t * 16);
        ctx.lineTo(tx + 20 - t * 4, y - t * 16);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#ffd369';
      ctx.beginPath();
      ctx.arc(tx, y - 82, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    if (!h.delivered && gameState === STATE.PLAYING) {
      const pulse = 0.5 + 0.45 * Math.sin(globalTime * 5);
      ctx.strokeStyle = `rgba(255, 211, 105, ${pulse})`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 5]);
      ctx.strokeRect(x - w * 0.56, y - hgt - roofPeak - 8, w * 1.12, hgt + roofPeak + 8);
      ctx.setLineDash([]);
    }

    for (const c of h.children) {
      const cx = x + c.offsetX;
      const jump = c.celebrating > 0 ? Math.abs(Math.sin(c.phase)) * 16 : Math.abs(Math.sin(c.phase)) * 4;
      const cy = y - jump;

      ctx.fillStyle = c.coatColor;
      ctx.beginPath();
      ctx.roundRect(cx - 8, cy - 26, 16, 20, 5);
      ctx.fill();

      ctx.fillStyle = '#fde2c4';
      ctx.beginPath();
      ctx.arc(cx, cy - 33, 7.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = c.hatColor;
      ctx.beginPath();
      ctx.arc(cx, cy - 36, 7.5, Math.PI, 0);
      ctx.fill();

      const wave = Math.sin(c.phase * 1.6) * 9;
      ctx.strokeStyle = c.coatColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - 7, cy - 22);
      ctx.lineTo(cx - 15, cy - 30 + wave);
      ctx.moveTo(cx + 7, cy - 22);
      ctx.lineTo(cx + 15, cy - 30 - wave);
      ctx.stroke();

      if (c.speech && c.speechTimer > 0) {
        drawSpeechBubble(cx, cy - 52, c.speech);
      }
    }
  }

  function drawSpeechBubble(x, y, text) {
    ctx.save();
    ctx.font = '800 12px Outfit, sans-serif';
    const tw = ctx.measureText(text).width;
    const bw = tw + 20;
    const bh = 24;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.strokeStyle = '#ffd369';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x - bw / 2, y - bh, bw, bh, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y - bh / 2);
    ctx.restore();
  }

  function drawMagicStar(st) {
    ctx.save();
    ctx.translate(st.x, st.y + Math.sin(st.phase) * 7);
    ctx.shadowColor = '#ffe066';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#ffe066';
    let rot = (Math.PI / 2) * 3;
    const step = Math.PI / 5;
    ctx.beginPath();
    ctx.moveTo(0, -st.r);
    for (let i = 0; i < 5; i++) {
      ctx.lineTo(Math.cos(rot) * st.r, Math.sin(rot) * st.r);
      rot += step;
      ctx.lineTo(Math.cos(rot) * st.r * 0.45, Math.sin(rot) * st.r * 0.45);
      rot += step;
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawSkyObstacle(ob) {
    ctx.save();
    ctx.translate(ob.x, ob.y);
    if (ob.type === 'storm_cloud' || ob.type === 'snow_cloud') {
      ctx.fillStyle = ob.type === 'storm_cloud' ? '#334155' : '#94a3b8';
      ctx.beginPath();
      ctx.arc(-14, 2, 18, 0, Math.PI * 2);
      ctx.arc(8, -6, 22, 0, Math.PI * 2);
      ctx.arc(24, 4, 16, 0, Math.PI * 2);
      ctx.fill();
      if (ob.type === 'storm_cloud' && Math.sin(globalTime * 14 + ob.x) > 0.5) {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(4, 10);
        ctx.lineTo(-4, 26);
        ctx.lineTo(6, 26);
        ctx.lineTo(-2, 40);
        ctx.stroke();
      }
    } else if (ob.type === 'bird') {
      const flap = Math.sin(globalTime * 14 + ob.x) * 8;
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-16, flap);
      ctx.quadraticCurveTo(-6, -8, 0, 0);
      ctx.quadraticCurveTo(6, -8, 16, flap);
      ctx.stroke();
    } else if (ob.type === 'wind_gust') {
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)';
      ctx.lineWidth = 3;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(-22, i * 10);
        ctx.quadraticCurveTo(0, i * 10 - 8, 22, i * 10);
        ctx.stroke();
      }
    } else if (ob.type === 'frozen_branch') {
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-24, 8);
      ctx.lineTo(24, -8);
      ctx.moveTo(-6, 2);
      ctx.lineTo(-14, -14);
      ctx.moveTo(8, -2);
      ctx.lineTo(16, 12);
      ctx.stroke();
    } else if (ob.type === 'snowball') {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.arc(-12, 8, 11, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.rotate(ob.rot || 0);
      ctx.fillStyle = '#72efdd';
      ctx.shadowColor = '#48cae4';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(0, -ob.r);
      ctx.lineTo(ob.r * 0.6, 0);
      ctx.lineTo(0, ob.r);
      ctx.lineTo(-ob.r * 0.6, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawHouseObstacle(ob) {
    ctx.save();
    ctx.translate(ob.x, ob.y);
    if (ob.type === 'tall_chimney' || ob.type === 'deco_tower') {
      ctx.fillStyle = ob.type === 'tall_chimney' ? '#7f3c3c' : '#475569';
      ctx.fillRect(-12, -28, 24, 56);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-15, -32, 30, 6);
    } else if (ob.type === 'big_tree') {
      ctx.fillStyle = '#1b4332';
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.lineTo(-24, 24);
      ctx.lineTo(24, 24);
      ctx.closePath();
      ctx.fill();
    } else if (ob.type === 'hanging_lights' || ob.type === 'festive_deco') {
      ctx.strokeStyle = '#ffd369';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#e63946';
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.roundRect(-24, -12, 48, 24, 8);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawGift(g) {
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.rot);
    ctx.shadowColor = 'rgba(255, 211, 105, 0.65)';
    ctx.shadowBlur = 10;
    const s = g.size;
    ctx.fillStyle = g.boxColor;
    ctx.fillRect(-s / 2, -s / 2, s, s);
    ctx.fillStyle = g.ribbonColor;
    ctx.fillRect(-3, -s / 2, 6, s);
    ctx.fillRect(-s / 2, -3, s, 6);
    ctx.beginPath();
    ctx.arc(-4, -s / 2 - 2, 4, 0, Math.PI * 2);
    ctx.arc(4, -s / 2 - 2, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawSantaAndReindeer() {
    ctx.save();
    const bounce = Math.sin(globalTime * 5) * 4;
    ctx.translate(santa.x, santa.y + bounce);
    ctx.rotate(santa.tilt);

    if (santa.invulnTimer > 0 && Math.floor(globalTime * 16) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }

    const aura = ctx.createRadialGradient(10, 0, 10, 10, 0, 115);
    aura.addColorStop(0, 'rgba(255, 224, 150, 0.22)');
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(10, 0, 115, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 211, 105, 0.78)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(14, -6);
    ctx.lineTo(132, -8);
    ctx.moveTo(14, -2);
    ctx.lineTo(86, 2);
    ctx.stroke();

    ctx.fillStyle = '#8b4513';
    ctx.beginPath();
    ctx.ellipse(-26, -8, 16, 14, -0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#d90429';
    ctx.beginPath();
    ctx.roundRect(-14, -22, 20, 20, 6);
    ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.fillRect(-14, -10, 20, 4);
    ctx.fillStyle = '#ffd369';
    ctx.fillRect(-6, -11, 5, 6);
    ctx.fillStyle = '#fde2c4';
    ctx.beginPath();
    ctx.arc(-4, -28, 8, 0, Math.PI * 2);
    ctx.fill();

    const beardWave = Math.sin(globalTime * 12) * 2.5;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-10, -26);
    ctx.quadraticCurveTo(-16, -16 + beardWave, -4, -14);
    ctx.quadraticCurveTo(4, -18, 2, -26);
    ctx.closePath();
    ctx.fill();

    const hatWave = Math.sin(globalTime * 10) * 3;
    ctx.fillStyle = '#d90429';
    ctx.beginPath();
    ctx.moveTo(-11, -32);
    ctx.lineTo(-22, -36 + hatWave);
    ctx.lineTo(2, -34);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-22, -36 + hatWave, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#c1121f';
    ctx.beginPath();
    ctx.moveTo(-42, -6);
    ctx.lineTo(24, -6);
    ctx.quadraticCurveTo(36, -6, 30, 12);
    ctx.lineTo(-38, 12);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffd369';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.strokeStyle = '#ffd369';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-44, 18);
    ctx.lineTo(28, 18);
    ctx.quadraticCurveTo(42, 18, 44, 8);
    ctx.stroke();

    const team = [
      { ox: 72, oy: 4, isLead: false, phaseOff: 0 },
      { ox: 102, oy: -6, isLead: false, phaseOff: 1.4 },
      { ox: 134, oy: 0, isLead: true, phaseOff: 2.6 },
    ];
    for (const r of team) {
      drawReindeer(r.ox, r.oy, santa.reindeerPhase + r.phaseOff, r.isLead);
    }

    ctx.restore();
  }

  function drawReindeer(rx, ry, phase, isLead) {
    ctx.save();
    ctx.translate(rx, ry + Math.sin(phase) * 3.5);
    const frontLeg = Math.sin(phase) * 9;
    const backLeg = Math.sin(phase + Math.PI) * 9;
    ctx.strokeStyle = '#7f4f24';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-8, 4);
    ctx.lineTo(-10 + backLeg, 16);
    ctx.moveTo(8, 4);
    ctx.lineTo(10 + frontLeg, 16);
    ctx.stroke();

    ctx.fillStyle = '#9c6644';
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(8, -2);
    ctx.lineTo(14, -12);
    ctx.lineTo(19, -9);
    ctx.lineTo(12, 2);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(17, -11, 6, 4, 0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#d4a373';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(15, -14);
    ctx.lineTo(12, -23);
    ctx.moveTo(13, -19);
    ctx.lineTo(17, -22);
    ctx.stroke();

    ctx.fillStyle = '#ffd369';
    ctx.beginPath();
    ctx.arc(11, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();

    if (isLead) {
      ctx.shadowColor = '#ff2a54';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#ff2a54';
      ctx.beginPath();
      ctx.arc(23, -10, 3.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  /* =========================================================================
     9. EVENT BINDINGS & INIT
     ========================================================================= */
  els.startBtn.addEventListener('click', startMission);
  els.playAgainBtn.addEventListener('click', () => {
    if (isDemoMode) startMission();
  });
  els.viewRewardBtn.addEventListener('click', () => {
    audio.playSelectProduct();
    els.dealZone.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  els.continueShopBtn.addEventListener('click', () => {
    audio.playSelectProduct();
    els.shoppingNotice.textContent =
      '🛍️ Demonstration Placeholder: No live e-commerce store is connected. In production, this redirects to checkout with your FREE DELIVERY and product discount applied.';
    els.shoppingNotice.classList.remove('hidden');
  });

  els.musicToggleBtn.addEventListener('click', () => {
    audio.unlock();
    const on = audio.toggleMusic();
    els.musicToggleBtn.textContent = on ? '🎵 Music: ON' : '🔇 Music: OFF';
  });

  els.sfxToggleBtn.addEventListener('click', () => {
    audio.unlock();
    const on = audio.toggleSfx();
    els.sfxToggleBtn.textContent = on ? '🔊 SFX: ON' : '🔇 SFX: OFF';
  });

  if (!isDemoMode) {
    const existingOrder = loadOrderState();
    if (existingOrder && existingOrder.completed) {
      gameState = STATE.FINISHED;
      wonMission = Boolean(existingOrder.won);
      renderResultAndDealZone(existingOrder, false);
    }
  }

  let lastTime = performance.now();
  function gameLoop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(gameLoop);
  }
  requestAnimationFrame(gameLoop);
})();
