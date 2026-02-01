// ============================================================
// CYBER SNAKE - Complete Game Implementation
// ============================================================

// ============ CONSTANTS ============

const GRID_SIZE = 20;
const CELL_SIZE = 24; // 480 / 20
const BASE_TICK_INTERVAL = 150; // ms
const MIN_TICK_INTERVAL = 75; // 2x speed cap
const SPEED_INCREASE_INTERVAL = 5; // food eaten per speed increase
const SPEED_INCREASE_FACTOR = 0.1; // 10% faster each step

const POWERUP_SPAWN_CHANCE = 0.15; // 15% chance
const POWERUP_DESPAWN_TIME = 8000; // 8 seconds
const SLOWTIME_DURATION = 5000; // 5 seconds
const SLOWTIME_FACTOR = 0.5; // 50% speed
const MAGNET_DURATION = 6000; // 6 seconds
const MAGNET_STRENGTH = 0.3; // movement per frame toward head

const COLORS = {
    cyan: '#00ffff',
    magenta: '#ff00ff',
    yellow: '#ffe600',
    green: '#00ff66',
    grid: 'rgba(0, 255, 255, 0.08)',
    snakeHead: '#00ffff',
    snakeBody: '#00cccc',
    snakeTail: '#009999',
    food: '#ff00ff',
    death: 'rgba(255, 0, 0, 0.3)'
};

const DIRECTIONS = {
    UP: { x: 0, y: -1 },
    DOWN: { x: 0, y: 1 },
    LEFT: { x: -1, y: 0 },
    RIGHT: { x: 1, y: 0 }
};

// ============ DOM ELEMENTS ============

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const scoreEl = document.getElementById('score');
const bestEl = document.getElementById('best');
const speedEl = document.getElementById('speed');
const statusEl = document.getElementById('status');
const startBtn = document.getElementById('start');
const pauseBtn = document.getElementById('pause');
const muteBtn = document.getElementById('mute');
const modeBtn = document.getElementById('mode');

// ============ GAME STATE ============

const game = {
    state: 'idle', // idle, playing, paused, gameOver
    mode: 'classic', // classic, powerUp
    score: 0,
    bestScore: parseInt(localStorage.getItem('cyberSnakeBest')) || 0,
    foodEaten: 0,
    tickInterval: BASE_TICK_INTERVAL,
    lastTick: 0,
    deathFlashUntil: 0
};

const snake = {
    segments: [],
    direction: DIRECTIONS.RIGHT,
    nextDirection: DIRECTIONS.RIGHT,
    inputQueue: [],
    growing: 0
};

const food = {
    x: 0,
    y: 0,
    pulsePhase: 0
};

const powerUp = {
    type: null, // 'slowTime', 'magnet', or null
    x: 0,
    y: 0,
    spawnTime: 0,
    active: null, // currently active power-up type
    effectEndTime: 0
};

// Magnet effect - food position can be fractional during magnet
const foodFloat = {
    x: 0,
    y: 0
};

// ============ AUDIO ENGINE ============

let audioContext = null;
let isMuted = localStorage.getItem('cyberSnakeMuted') === 'true';

function getAudioContext() {
    if (!audioContext) {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioContext.state === 'suspended') {
        audioContext.resume();
    }
    return audioContext;
}

function playEat() {
    if (isMuted) return;
    const ctx = getAudioContext();

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.type = 'sine';
    osc.frequency.setValueAtTime(600, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(800, ctx.currentTime + 0.05);

    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.1);

    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.1);
}

function playDeath() {
    if (isMuted) return;
    const ctx = getAudioContext();

    // Noise burst
    const bufferSize = ctx.sampleRate * 0.3;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1000, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(100, ctx.currentTime + 0.3);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.4, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    noise.start(ctx.currentTime);
    noise.stop(ctx.currentTime + 0.3);

    // Low thud
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);

    osc.type = 'sine';
    osc.frequency.setValueAtTime(80, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.2);

    oscGain.gain.setValueAtTime(0.3, ctx.currentTime);
    oscGain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);

    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.2);
}

function playPowerUp() {
    if (isMuted) return;
    const ctx = getAudioContext();

    const notes = [523, 659, 784, 1047]; // C5, E5, G5, C6

    notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, ctx.currentTime);

        const startTime = ctx.currentTime + i * 0.08;
        gain.gain.setValueAtTime(0, startTime);
        gain.gain.linearRampToValueAtTime(0.15, startTime + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.15);

        osc.start(startTime);
        osc.stop(startTime + 0.15);
    });
}

function playPowerUpExpire() {
    if (isMuted) return;
    const ctx = getAudioContext();

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.type = 'sine';
    osc.frequency.setValueAtTime(400, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(200, ctx.currentTime + 0.3);

    gain.gain.setValueAtTime(0.1, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);

    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.3);
}

// ============ INPUT HANDLING ============

function queueDirection(dir) {
    if (game.state !== 'playing') return;

    // Get the effective current direction (last queued or current)
    const lastDir = snake.inputQueue.length > 0
        ? snake.inputQueue[snake.inputQueue.length - 1]
        : snake.direction;

    // Prevent 180° turns
    if (dir.x + lastDir.x === 0 && dir.y + lastDir.y === 0) return;

    // Prevent same direction
    if (dir.x === lastDir.x && dir.y === lastDir.y) return;

    // Limit queue size
    if (snake.inputQueue.length < 2) {
        snake.inputQueue.push(dir);
    }
}

function handleKeydown(e) {
    // Start game on any arrow/WASD if idle
    if (game.state === 'idle' && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd'].includes(e.key.toLowerCase())) {
        startGame();
    }

    switch (e.key.toLowerCase()) {
        case 'arrowup':
        case 'w':
            e.preventDefault();
            queueDirection(DIRECTIONS.UP);
            break;
        case 'arrowdown':
        case 's':
            e.preventDefault();
            queueDirection(DIRECTIONS.DOWN);
            break;
        case 'arrowleft':
        case 'a':
            e.preventDefault();
            queueDirection(DIRECTIONS.LEFT);
            break;
        case 'arrowright':
        case 'd':
            e.preventDefault();
            queueDirection(DIRECTIONS.RIGHT);
            break;
        case ' ':
            e.preventDefault();
            togglePause();
            break;
    }
}

// Touch/swipe handling
let touchStartX = 0;
let touchStartY = 0;
const SWIPE_THRESHOLD = 30;

function handleTouchStart(e) {
    if (e.touches.length === 1) {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
    }
}

function handleTouchMove(e) {
    if (game.state === 'playing') {
        e.preventDefault(); // Prevent scrolling during gameplay
    }
}

function handleTouchEnd(e) {
    if (e.changedTouches.length === 1) {
        const deltaX = e.changedTouches[0].clientX - touchStartX;
        const deltaY = e.changedTouches[0].clientY - touchStartY;

        const absX = Math.abs(deltaX);
        const absY = Math.abs(deltaY);

        if (Math.max(absX, absY) < SWIPE_THRESHOLD) return;

        // Start game on swipe if idle
        if (game.state === 'idle') {
            startGame();
        }

        if (absX > absY) {
            // Horizontal swipe
            queueDirection(deltaX > 0 ? DIRECTIONS.RIGHT : DIRECTIONS.LEFT);
        } else {
            // Vertical swipe
            queueDirection(deltaY > 0 ? DIRECTIONS.DOWN : DIRECTIONS.UP);
        }
    }
}

// ============ GAME LOGIC ============

function initSnake() {
    const startX = Math.floor(GRID_SIZE / 2);
    const startY = Math.floor(GRID_SIZE / 2);

    snake.segments = [
        { x: startX, y: startY },
        { x: startX - 1, y: startY },
        { x: startX - 2, y: startY }
    ];
    snake.direction = DIRECTIONS.RIGHT;
    snake.nextDirection = DIRECTIONS.RIGHT;
    snake.inputQueue = [];
    snake.growing = 0;
}

function spawnFood() {
    const emptyCells = [];

    for (let x = 0; x < GRID_SIZE; x++) {
        for (let y = 0; y < GRID_SIZE; y++) {
            const occupied = snake.segments.some(s => s.x === x && s.y === y);
            const hasPowerUp = powerUp.type && powerUp.x === x && powerUp.y === y;
            if (!occupied && !hasPowerUp) {
                emptyCells.push({ x, y });
            }
        }
    }

    if (emptyCells.length > 0) {
        const cell = emptyCells[Math.floor(Math.random() * emptyCells.length)];
        food.x = cell.x;
        food.y = cell.y;
        foodFloat.x = cell.x;
        foodFloat.y = cell.y;
    }
}

function spawnPowerUp() {
    if (game.mode !== 'powerUp') return;
    if (powerUp.type) return; // Already have one

    if (Math.random() > POWERUP_SPAWN_CHANCE) return;

    const emptyCells = [];

    for (let x = 0; x < GRID_SIZE; x++) {
        for (let y = 0; y < GRID_SIZE; y++) {
            const occupied = snake.segments.some(s => s.x === x && s.y === y);
            const hasFood = food.x === x && food.y === y;
            if (!occupied && !hasFood) {
                emptyCells.push({ x, y });
            }
        }
    }

    if (emptyCells.length > 0) {
        const cell = emptyCells[Math.floor(Math.random() * emptyCells.length)];
        powerUp.x = cell.x;
        powerUp.y = cell.y;
        powerUp.type = Math.random() < 0.5 ? 'slowTime' : 'magnet';
        powerUp.spawnTime = performance.now();
    }
}

function collectPowerUp() {
    if (!powerUp.type) return;

    playPowerUp();

    powerUp.active = powerUp.type;
    powerUp.effectEndTime = performance.now() +
        (powerUp.type === 'slowTime' ? SLOWTIME_DURATION : MAGNET_DURATION);

    // Clear the spawned power-up
    powerUp.type = null;

    updateStatus();
}

function updatePowerUpEffect() {
    if (!powerUp.active) return;

    if (performance.now() >= powerUp.effectEndTime) {
        playPowerUpExpire();
        powerUp.active = null;
        updateStatus();
    }
}

function calculateTickInterval() {
    let interval = BASE_TICK_INTERVAL;

    // Speed increase based on food eaten
    const speedLevel = Math.floor(game.foodEaten / SPEED_INCREASE_INTERVAL);
    const speedMultiplier = 1 + speedLevel * SPEED_INCREASE_FACTOR;
    interval = BASE_TICK_INTERVAL / Math.min(speedMultiplier, 2); // Cap at 2x

    // Slow time power-up
    if (powerUp.active === 'slowTime') {
        interval /= SLOWTIME_FACTOR;
    }

    return Math.max(interval, MIN_TICK_INTERVAL);
}

function tick() {
    // Process input queue
    if (snake.inputQueue.length > 0) {
        snake.nextDirection = snake.inputQueue.shift();
    }
    snake.direction = snake.nextDirection;

    // Calculate new head position
    const head = snake.segments[0];
    const newHead = {
        x: head.x + snake.direction.x,
        y: head.y + snake.direction.y
    };

    // Check wall collision
    if (newHead.x < 0 || newHead.x >= GRID_SIZE ||
        newHead.y < 0 || newHead.y >= GRID_SIZE) {
        gameOver();
        return;
    }

    // Check self collision (excluding tail if not growing)
    const checkSegments = snake.growing > 0 ? snake.segments : snake.segments.slice(0, -1);
    if (checkSegments.some(s => s.x === newHead.x && s.y === newHead.y)) {
        gameOver();
        return;
    }

    // Move snake
    snake.segments.unshift(newHead);

    if (snake.growing > 0) {
        snake.growing--;
    } else {
        snake.segments.pop();
    }

    // Check food collision (use rounded float position for magnet)
    const foodGridX = Math.round(foodFloat.x);
    const foodGridY = Math.round(foodFloat.y);

    if (newHead.x === foodGridX && newHead.y === foodGridY) {
        playEat();
        game.score += powerUp.active === 'doubleScore' ? 20 : 10;
        game.foodEaten++;
        snake.growing += 1;

        updateHUD();
        spawnFood();
        spawnPowerUp(); // Chance to spawn power-up
    }

    // Check power-up collision
    if (powerUp.type && newHead.x === powerUp.x && newHead.y === powerUp.y) {
        collectPowerUp();
    }

    // Check power-up despawn
    if (powerUp.type && performance.now() - powerUp.spawnTime > POWERUP_DESPAWN_TIME) {
        powerUp.type = null;
    }

    // Update power-up effects
    updatePowerUpEffect();

    // Update tick interval (speed)
    game.tickInterval = calculateTickInterval();
}

function gameOver() {
    game.state = 'gameOver';
    game.deathFlashUntil = performance.now() + 300;

    playDeath();

    if (game.score > game.bestScore) {
        game.bestScore = game.score;
        localStorage.setItem('cyberSnakeBest', game.bestScore);
        bestEl.textContent = game.bestScore;
    }

    statusEl.textContent = `Game Over! Score: ${game.score}`;
    startBtn.textContent = 'Retry';
}

function startGame() {
    game.state = 'playing';
    game.score = 0;
    game.foodEaten = 0;
    game.tickInterval = BASE_TICK_INTERVAL;
    game.lastTick = performance.now();

    powerUp.type = null;
    powerUp.active = null;

    initSnake();
    spawnFood();
    updateHUD();
    updateStatus();

    startBtn.textContent = 'Restart';
    pauseBtn.textContent = '⏸';
}

function togglePause() {
    if (game.state === 'playing') {
        game.state = 'paused';
        pauseBtn.textContent = '▶';
        statusEl.textContent = 'Paused';
    } else if (game.state === 'paused') {
        game.state = 'playing';
        game.lastTick = performance.now(); // Reset tick timer
        pauseBtn.textContent = '⏸';
        updateStatus();
    }
}

function toggleMode() {
    game.mode = game.mode === 'classic' ? 'powerUp' : 'classic';
    modeBtn.textContent = `Mode: ${game.mode === 'classic' ? 'Classic' : 'Power-Up'}`;

    // Clear any active power-ups when switching modes
    if (game.mode === 'classic') {
        powerUp.type = null;
        powerUp.active = null;
    }
}

function toggleMute() {
    isMuted = !isMuted;
    localStorage.setItem('cyberSnakeMuted', isMuted);
    muteBtn.textContent = isMuted ? '🔇' : '🔊';

    if (!isMuted) {
        playEat(); // Confirmation sound
    }
}

function updateHUD() {
    scoreEl.textContent = game.score;
    bestEl.textContent = game.bestScore;

    const speedMultiplier = Math.min(1 + Math.floor(game.foodEaten / SPEED_INCREASE_INTERVAL) * SPEED_INCREASE_FACTOR, 2);
    speedEl.textContent = `${speedMultiplier.toFixed(1)}×`;
}

function updateStatus() {
    if (game.state === 'playing') {
        if (powerUp.active) {
            const remaining = Math.ceil((powerUp.effectEndTime - performance.now()) / 1000);
            const name = powerUp.active === 'slowTime' ? '⏱ Slow Time' : '🧲 Magnet';
            statusEl.textContent = `${name} (${remaining}s)`;
        } else {
            statusEl.textContent = game.mode === 'powerUp' ? 'Power-Up Mode' : 'Playing';
        }
    }
}

// ============ RENDERING ============

function drawGrid() {
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;

    for (let i = 0; i <= GRID_SIZE; i++) {
        // Vertical lines
        ctx.beginPath();
        ctx.moveTo(i * CELL_SIZE, 0);
        ctx.lineTo(i * CELL_SIZE, GRID_SIZE * CELL_SIZE);
        ctx.stroke();

        // Horizontal lines
        ctx.beginPath();
        ctx.moveTo(0, i * CELL_SIZE);
        ctx.lineTo(GRID_SIZE * CELL_SIZE, i * CELL_SIZE);
        ctx.stroke();
    }
}

function drawSnake() {
    const segmentCount = snake.segments.length;

    snake.segments.forEach((segment, index) => {
        const x = segment.x * CELL_SIZE;
        const y = segment.y * CELL_SIZE;
        const padding = 2;
        const size = CELL_SIZE - padding * 2;

        // Calculate color gradient from head to tail
        const t = index / Math.max(segmentCount - 1, 1);
        const r = Math.round(0 + t * 0);
        const g = Math.round(255 - t * 102); // 255 -> 153
        const b = Math.round(255 - t * 102);
        const color = `rgb(${r}, ${g}, ${b})`;

        // Glow effect
        ctx.shadowColor = COLORS.cyan;
        ctx.shadowBlur = index === 0 ? 15 : 8;

        // Draw segment
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x + padding, y + padding, size, size, 4);
        ctx.fill();

        // Draw head indicator (eyes/direction)
        if (index === 0) {
            ctx.shadowBlur = 0;
            ctx.fillStyle = '#ffffff';

            const eyeSize = 4;
            const eyeOffset = 6;

            let eye1X, eye1Y, eye2X, eye2Y;

            if (snake.direction === DIRECTIONS.RIGHT) {
                eye1X = x + CELL_SIZE - eyeOffset - eyeSize;
                eye1Y = y + eyeOffset;
                eye2X = eye1X;
                eye2Y = y + CELL_SIZE - eyeOffset - eyeSize;
            } else if (snake.direction === DIRECTIONS.LEFT) {
                eye1X = x + eyeOffset;
                eye1Y = y + eyeOffset;
                eye2X = eye1X;
                eye2Y = y + CELL_SIZE - eyeOffset - eyeSize;
            } else if (snake.direction === DIRECTIONS.UP) {
                eye1X = x + eyeOffset;
                eye1Y = y + eyeOffset;
                eye2X = x + CELL_SIZE - eyeOffset - eyeSize;
                eye2Y = eye1Y;
            } else {
                eye1X = x + eyeOffset;
                eye1Y = y + CELL_SIZE - eyeOffset - eyeSize;
                eye2X = x + CELL_SIZE - eyeOffset - eyeSize;
                eye2Y = eye1Y;
            }

            ctx.beginPath();
            ctx.arc(eye1X + eyeSize/2, eye1Y + eyeSize/2, eyeSize/2, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(eye2X + eyeSize/2, eye2Y + eyeSize/2, eyeSize/2, 0, Math.PI * 2);
            ctx.fill();
        }
    });

    ctx.shadowBlur = 0;
}

function drawFood(time) {
    // Magnet effect: move food toward snake head
    if (powerUp.active === 'magnet' && game.state === 'playing') {
        const head = snake.segments[0];
        const dx = head.x - foodFloat.x;
        const dy = head.y - foodFloat.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist > 0.1) {
            foodFloat.x += (dx / dist) * MAGNET_STRENGTH;
            foodFloat.y += (dy / dist) * MAGNET_STRENGTH;
        }
    } else {
        // Snap to grid position when magnet not active
        foodFloat.x = food.x;
        foodFloat.y = food.y;
    }

    const x = foodFloat.x * CELL_SIZE + CELL_SIZE / 2;
    const y = foodFloat.y * CELL_SIZE + CELL_SIZE / 2;

    // Pulsing effect
    food.pulsePhase += 0.1;
    const pulse = 1 + Math.sin(food.pulsePhase) * 0.15;
    const radius = (CELL_SIZE / 2 - 4) * pulse;

    // Glow
    ctx.shadowColor = COLORS.magenta;
    ctx.shadowBlur = 15 + Math.sin(food.pulsePhase) * 5;

    // Draw food
    ctx.fillStyle = COLORS.magenta;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();

    // Inner highlight
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.beginPath();
    ctx.arc(x - 2, y - 2, radius * 0.4, 0, Math.PI * 2);
    ctx.fill();
}

function drawPowerUp(time) {
    if (!powerUp.type) return;

    const x = powerUp.x * CELL_SIZE + CELL_SIZE / 2;
    const y = powerUp.y * CELL_SIZE + CELL_SIZE / 2;

    // Determine color based on type
    const color = powerUp.type === 'slowTime' ? COLORS.yellow : COLORS.green;

    // Pulsing glow
    const pulse = 1 + Math.sin(time / 200) * 0.2;

    // Outer ring
    ctx.shadowColor = color;
    ctx.shadowBlur = 12 * pulse;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, CELL_SIZE / 2 - 2, 0, Math.PI * 2);
    ctx.stroke();

    // Icon
    ctx.shadowBlur = 0;
    ctx.fillStyle = color;
    ctx.font = '14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(powerUp.type === 'slowTime' ? '⏱' : '🧲', x, y);
}

function drawDeathFlash(time) {
    if (time < game.deathFlashUntil) {
        const alpha = 0.3 * (1 - (time - (game.deathFlashUntil - 300)) / 300);
        ctx.fillStyle = `rgba(255, 0, 0, ${Math.max(0, alpha)})`;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
}

function drawPowerUpIndicator(time) {
    if (!powerUp.active) return;

    const color = powerUp.active === 'slowTime' ? COLORS.yellow : COLORS.green;
    const alpha = 0.1 + Math.sin(time / 150) * 0.05;

    // Subtle screen tint
    ctx.fillStyle = powerUp.active === 'slowTime'
        ? `rgba(255, 230, 0, ${alpha})`
        : `rgba(0, 255, 102, ${alpha})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function render(time) {
    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw layers
    drawGrid();

    if (game.state !== 'idle') {
        drawPowerUpIndicator(time);
        drawFood(time);
        drawPowerUp(time);
        drawSnake();
        drawDeathFlash(time);
    } else {
        // Draw "Press Start" hint
        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.font = '20px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Press Start or any key', canvas.width / 2, canvas.height / 2);
    }
}

// ============ GAME LOOP ============

function gameLoop(time) {
    // Update status for power-up timer
    if (game.state === 'playing' && powerUp.active) {
        updateStatus();
    }

    // Fixed timestep game logic
    if (game.state === 'playing') {
        if (time - game.lastTick >= game.tickInterval) {
            tick();
            game.lastTick = time;
        }
    }

    // Render every frame
    render(time);

    requestAnimationFrame(gameLoop);
}

// ============ UI BINDINGS ============

function initEventListeners() {
    // Keyboard
    document.addEventListener('keydown', handleKeydown);

    // Touch
    canvas.addEventListener('touchstart', handleTouchStart, { passive: true });
    canvas.addEventListener('touchmove', handleTouchMove, { passive: false });
    canvas.addEventListener('touchend', handleTouchEnd, { passive: true });

    // Buttons
    startBtn.addEventListener('click', () => {
        // Initialize audio context on user interaction
        getAudioContext();
        startGame();
    });

    pauseBtn.addEventListener('click', togglePause);
    muteBtn.addEventListener('click', toggleMute);
    modeBtn.addEventListener('click', toggleMode);
}

// ============ INITIALIZATION ============

function init() {
    // Set initial UI state
    bestEl.textContent = game.bestScore;
    muteBtn.textContent = isMuted ? '🔇' : '🔊';
    modeBtn.textContent = 'Mode: Classic';
    statusEl.textContent = 'Ready.';

    // Initialize event listeners
    initEventListeners();

    // Start game loop
    requestAnimationFrame(gameLoop);
}

// Start the game
init();
