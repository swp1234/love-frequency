
function preserveLanguageLinks() {
    var currentLang = (typeof i18n !== 'undefined' && typeof i18n.getCurrentLanguage === 'function' ? i18n.getCurrentLanguage() : null) || (new URLSearchParams(window.location.search).get('lang')) || 'ko';
    var links = document.querySelectorAll('a[href^="/"], .related-card');
    var base = (window.location.origin && window.location.origin !== 'null') ? window.location.origin : 'https://dopabrain.com';
    links.forEach(function(link) {
        var href = link.getAttribute('href');
        if (!href || href.startsWith('http') || href.startsWith('#')) return;
        try {
            var url = new URL(href, base);
            url.searchParams.set('lang', currentLang);
            link.setAttribute('href', url.pathname + url.search);
        } catch(e) {}
    });
}
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', preserveLanguageLinks);
} else {
    preserveLanguageLinks();
}

// Love Frequency Test - Main Application
let currentQ = 0;
let allScores = []; // array of score arrays per question
let resultData = null;
let resultIndex = -1;
let audioCtx = null;
let oscillator = null;
let gainNode = null;
let oscillator2 = null;
let gainNode2 = null;
let isPlaying = false;
let loadingInterval = null;
let loadingTimeout = null;
let freqDisplayInterval = null;
let adCountdownTimer = null;

const introScreen = document.getElementById('intro-screen');
const questionScreen = document.getElementById('question-screen');
const loadingScreen = document.getElementById('loading-screen');
const resultScreen = document.getElementById('result-screen');
const adOverlay = document.getElementById('ad-overlay');

// Initialize i18n
(async function initI18n() {
    try {
        await i18n.loadTranslations(i18n.getCurrentLanguage());
        document.documentElement.lang = i18n.getCurrentLanguage();
        i18n.updateUI();
        preserveLanguageLinks();
        initRelatedFunnels();
        const langToggle = document.getElementById('lang-toggle');
        const langMenu = document.getElementById('lang-menu');
        const langOptions = document.querySelectorAll('.lang-option');
        document.querySelector(`[data-lang="${i18n.getCurrentLanguage()}"]`)?.classList.add('active');
        langToggle?.addEventListener('click', () => langMenu.classList.toggle('hidden'));
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.language-selector')) langMenu?.classList.add('hidden');
        });
        langOptions.forEach(opt => {
            opt.addEventListener('click', async () => {
                await i18n.setLanguage(opt.getAttribute('data-lang'));
                preserveLanguageLinks();
                initRelatedFunnels();
                langOptions.forEach(o => o.classList.remove('active'));
                opt.classList.add('active');
                langMenu.classList.add('hidden');
                // Text already on screen came from the old language.
                if (questionScreen.classList.contains('active')) showQuestion();
                if (resultData && resultScreen.classList.contains('active')) showResult(true);
            });
        });
    } catch (e) {
        console.warn('i18n init failed:', e);
    } finally {
        const loader = document.getElementById('app-loader');
        if (loader) {
            loader.classList.add('hidden');
            preserveLanguageLinks();
            setTimeout(() => loader.remove(), 300);
        }
    }
})();

function show(screen) {
    // Cleanup timers and audio on screen transition
    if (loadingInterval) { clearInterval(loadingInterval); loadingInterval = null; }
    if (loadingTimeout) { clearTimeout(loadingTimeout); loadingTimeout = null; }
    if (freqDisplayInterval) { clearInterval(freqDisplayInterval); freqDisplayInterval = null; }
    if (isPlaying) stopFrequency();
    stopWaveVisualization();
    [introScreen, questionScreen, loadingScreen, resultScreen].forEach(s => s.classList.remove('active'));
    screen.classList.add('active');
}

// Social proof counters removed for E-E-A-T compliance

// Start
document.getElementById('btn-start').addEventListener('click', () => {
    currentQ = 0;
    allScores = [];
    show(questionScreen);
    showQuestion();
    if (typeof gtag === 'function') gtag('event', 'test_start', { event_category: 'love_frequency', app_name: 'love-frequency' });
});

// Visitor-facing text comes from the locale files; data.js is the fallback if they fail to load.
// loveText.q = [question, option 1..4], loveText.r = [name, title, subtitle, description, trait 1..4, love style, tip].
function loveText() {
    const text = typeof i18n !== 'undefined' ? i18n.t('loveText') : null;
    return text && text.q && text.r ? text : null;
}
function localQuestion(index) {
    const q = QUESTIONS[index];
    const text = loveText()?.q[index];
    return text ? { text: text[0], options: q.options.map((opt, i) => ({ ...opt, text: text[i + 1] })) } : q;
}
function localResult(index) {
    const r = RESULTS[index];
    const all = loveText()?.r;
    if (!all) return r;
    const text = all[index];
    const best = RESULTS.findIndex(item => r.bestMatch.startsWith(item.freq + 'Hz'));
    return { ...r, name: text[0], title: text[1], subtitle: text[2], desc: text[3], traits: text.slice(4, 8), loveStyle: text[8], tip: text[9], bestMatch: all[best][0] };
}

function showQuestion() {
    const q = localQuestion(currentQ);
    const progress = ((currentQ + 1) / QUESTIONS.length) * 100;
    document.getElementById('progress-fill').style.width = progress + '%';
    document.getElementById('progress-text').textContent = `${currentQ + 1} / ${QUESTIONS.length}`;
    document.getElementById('q-text').textContent = q.text;

    const optionsEl = document.getElementById('q-options');
    optionsEl.innerHTML = '';

    q.options.forEach((opt, i) => {
        const btn = document.createElement('button');
        btn.className = 'option-btn';
        btn.innerHTML = `<span class="opt-emoji">${opt.emoji}</span><span class="opt-text">${opt.text}</span>`;
        btn.dataset.index = i;
        btn.addEventListener('click', () => selectOption(btn, opt.scores));
        btn.addEventListener('pointerdown', (e) => {
            const rect = btn.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            const ripple = document.createElement('span');
            ripple.style.position = 'absolute';
            ripple.style.left = x + 'px';
            ripple.style.top = y + 'px';
            ripple.style.width = '0';
            ripple.style.height = '0';
            ripple.style.borderRadius = '50%';
            ripple.style.background = 'rgba(233,30,99,0.3)';
            ripple.style.pointerEvents = 'none';
            btn.appendChild(ripple);
            setTimeout(() => ripple.remove(), 600);
        });
        optionsEl.appendChild(btn);
    });

    const card = document.querySelector('.question-card');
    card.style.animation = 'none';
    card.offsetHeight;
    card.style.animation = 'slideIn 0.4s ease';
}

function selectOption(btn, scores) {
    document.querySelectorAll('.option-btn').forEach(b => b.disabled = true);
    btn.classList.add('selected');
    allScores.push(scores);

    setTimeout(() => {
        currentQ++;
        if (currentQ < QUESTIONS.length) {
            showQuestion();
        } else {
            showLoading();
        }
    }, 400);
}

function showLoading() {
    show(loadingScreen);
    const bar = document.getElementById('loading-fill');
    const text = document.getElementById('loading-text');
    let progress = 0;

    const messages = [
        i18n?.t('premium.loadingMessages.msg1') || 'Detecting love frequency...',
        i18n?.t('premium.loadingMessages.msg2') || 'Analyzing emotional frequency...',
        i18n?.t('premium.loadingMessages.msg3') || 'Interpreting soul resonance pattern...',
        i18n?.t('premium.loadingMessages.msg4') || 'Tuning your unique love frequency...',
        i18n?.t('premium.loadingMessages.msg5') || 'Finalizing frequency...'
    ];

    loadingInterval = setInterval(() => {
        progress += Math.random() * 15 + 5;
        if (progress >= 100) {
            progress = 100;
            if (bar) bar.style.width = '100%';
            clearInterval(loadingInterval);
            loadingInterval = null;
            loadingTimeout = setTimeout(() => {
                showResult();
                loadingTimeout = null;
            }, 500);
        } else {
            if (bar) bar.style.width = progress + '%';
        }
        const msgIdx = Math.min(Math.floor(progress / 20), messages.length - 1);
        if (text) text.textContent = messages[msgIdx];
    }, 400);
}

function showResult(redraw) {
    // Calculate total scores for each frequency
    const totals = [0, 0, 0, 0, 0, 0, 0];
    allScores.forEach(s => {
        s.forEach((val, i) => { totals[i] += val; });
    });

    // Find dominant frequency
    let maxScore = 0;
    resultIndex = 0;
    totals.forEach((s, i) => {
        if (s > maxScore) { maxScore = s; resultIndex = i; }
    });

    resultData = localResult(resultIndex);
    show(resultScreen);

    // Wave animation color
    document.documentElement.style.setProperty('--result-color', resultData.color);

    // Clear previous premium content
    const premiumContent = document.getElementById('premium-content');
    if (premiumContent) { premiumContent.style.display = 'none'; premiumContent.innerHTML = ''; }

    // Frequency display animation
    if (freqDisplayInterval) { clearInterval(freqDisplayInterval); freqDisplayInterval = null; }
    const freqValue = document.getElementById('freq-value');
    let animFreq = 0;
    const targetFreq = resultData.freq;
    freqDisplayInterval = setInterval(() => {
        animFreq += Math.ceil(targetFreq / 30);
        if (animFreq >= targetFreq) {
            animFreq = targetFreq;
            clearInterval(freqDisplayInterval);
            freqDisplayInterval = null;
        }
        if (freqValue) freqValue.textContent = animFreq;
    }, 50);

    // Fill result content
    document.getElementById('result-emoji').textContent = resultData.emoji;
    document.getElementById('result-name').textContent = resultData.name;
    document.getElementById('result-title').textContent = resultData.title;
    document.getElementById('result-subtitle').textContent = resultData.subtitle;
    document.getElementById('result-desc').textContent = resultData.desc;

    const traitsEl = document.getElementById('result-traits');
    traitsEl.innerHTML = resultData.traits.map(t => `<li>${t}</li>`).join('');

    document.getElementById('result-love-style').textContent = resultData.loveStyle;
    document.getElementById('result-best-match').textContent = resultData.bestMatch;
    document.getElementById('result-tip').textContent = resultData.tip;

    // Frequency spectrum bars
    renderSpectrumBars(totals);

    // Auto-start wave visualization (visual only, no audio)
    startWaveVisualization();

    
    if (!redraw && typeof gtag === 'function') gtag('event', 'test_complete', { event_category: 'love_frequency', app_name: 'love-frequency', result_type: `${resultData.freq}hz` });
}

function renderSpectrumBars(totals) {
    const container = document.getElementById('spectrum-bars');
    container.innerHTML = '';
    const maxTotal = Math.max(...totals);

    FREQ_LABELS.forEach((label, i) => {
        const pct = maxTotal > 0 ? Math.round((totals[i] / maxTotal) * 100) : 0;
        const isActive = i === resultIndex;
        const bar = document.createElement('div');
        bar.className = 'spectrum-bar' + (isActive ? ' active' : '');
        bar.innerHTML = `
            <div class="bar-label">${label}</div>
            <div class="bar-track">
                <div class="bar-fill" style="height:${pct}%;background:${RESULTS[i].color};transition-delay:${i * 0.1}s"></div>
            </div>
            <div class="bar-pct">${pct}%</div>
        `;
        container.appendChild(bar);
    });

    // Trigger animation
    setTimeout(() => {
        container.querySelectorAll('.bar-fill').forEach(f => f.classList.add('animated'));
    }, 100);
}

// Audio: Play frequency tone using Web Audio API
document.getElementById('btn-play-freq').addEventListener('click', toggleFrequency);

function toggleFrequency() {
    const btn = document.getElementById('btn-play-freq');
    if (isPlaying) {
        stopFrequency();
        btn.textContent = `🎧 ${resultData.freq}Hz ${i18n?.t('premium.frequencyButtons.play') || 'Play Frequency'}`;
        btn.classList.remove('playing');
    } else {
        playFrequency(resultData.freq);
        btn.textContent = `⏹️ ${i18n?.t('premium.frequencyButtons.stop') || 'Stop Frequency'}`;
        btn.classList.add('playing');
    }
}

function playFrequency(freq) {
    try {
        if (!audioCtx) {
            audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        }
        if (audioCtx.state === 'suspended') audioCtx.resume();
    } catch(e) {
        console.error('Audio not supported:', e);
        return;
    }

    // Main tone
    oscillator = audioCtx.createOscillator();
    gainNode = audioCtx.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
    gainNode.gain.linearRampToValueAtTime(0.15, audioCtx.currentTime + 0.5);

    // Soft overtone
    const osc2 = audioCtx.createOscillator();
    const gain2 = audioCtx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, audioCtx.currentTime);
    gain2.gain.setValueAtTime(0, audioCtx.currentTime);
    gain2.gain.linearRampToValueAtTime(0.03, audioCtx.currentTime + 0.5);

    oscillator.connect(gainNode).connect(audioCtx.destination);
    osc2.connect(gain2).connect(audioCtx.destination);
    oscillator.start();
    osc2.start();

    oscillator2 = osc2;
    gainNode2 = gain2;
    isPlaying = true;

    // Start wave visualization
    startWaveVisualization();

    if (typeof gtag === 'function') gtag('event', 'play_frequency', { event_category: 'love_frequency', value: freq });
}

function stopFrequency() {
    if (oscillator && gainNode && audioCtx) {
        gainNode.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.3);
        if (gainNode2) gainNode2.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.3);
        const oldOsc = oscillator;
        const oldOsc2 = oscillator2;
        setTimeout(() => {
            try { oldOsc.stop(); } catch(e) {}
            try { if (oldOsc2) oldOsc2.stop(); } catch(e) {}
        }, 400);
        oscillator = null;
        gainNode = null;
        oscillator2 = null;
        gainNode2 = null;
    }
    isPlaying = false;
    stopWaveVisualization();
}

// Wave visualization
let waveAnimId = null;
function startWaveVisualization() {
    if (waveAnimId) { cancelAnimationFrame(waveAnimId); waveAnimId = null; }
    const canvas = document.getElementById('wave-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.width = canvas.offsetWidth * dpr;
    const h = canvas.height = canvas.offsetHeight * dpr;

    let phase = 0;
    function drawWave() {
        ctx.clearRect(0, 0, w, h);
        const freq = resultData.freq;
        const waveFreq = freq / 100;

        for (let layer = 0; layer < 3; layer++) {
            ctx.beginPath();
            ctx.strokeStyle = resultData.color;
            ctx.globalAlpha = 0.3 - layer * 0.08;
            ctx.lineWidth = 3 - layer;

            for (let x = 0; x < w; x++) {
                const y = h / 2 + Math.sin((x / w) * waveFreq * Math.PI + phase + layer * 0.5) * (h * 0.3) * (1 - layer * 0.2);
                if (x === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.stroke();
        }
        ctx.globalAlpha = 1;

        phase += 0.05;
        waveAnimId = requestAnimationFrame(drawWave);
    }
    drawWave();
}

function stopWaveVisualization() {
    if (waveAnimId) { cancelAnimationFrame(waveAnimId); waveAnimId = null; }
    const canvas = document.getElementById('wave-canvas');
    if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
}

// Premium (광고 강제 잠금 해제 금지 - 즉시 심층 분석 표시)
document.getElementById('btn-premium').addEventListener('click', () => {
    if (typeof gtag === 'function') gtag('event', 'premium_click', { event_category: 'love_frequency' });
    displayPremiumContent();
});

function displayPremiumContent() {
    const premiumCard = document.getElementById('premium-content');
    premiumCard.style.display = 'block';

    const advice = PREMIUM_ADVICE[resultIndex];

    // Compatibility chart
    let compatHTML = `<div class="detail-section"><h3>${i18n?.t('premium.compatibilityChart') || '💞 Frequency Compatibility Chart'}</h3><div class="compat-grid">`;
    const myCompat = COMPATIBILITY[resultIndex];
    const sortedCompat = FREQ_LABELS.map((label, i) => ({ label, score: myCompat[i], result: RESULTS[i] }))
        .sort((a, b) => b.score - a.score);

    sortedCompat.forEach(c => {
        const level = c.score >= 90 ? (i18n?.t('premium.perfectMatch') || 'Perfect') :
                      c.score >= 75 ? (i18n?.t('premium.good') || 'Good') :
                      c.score >= 60 ? (i18n?.t('premium.normal') || 'Normal') :
                      (i18n?.t('premium.needsEffort') || 'Needs Effort');
        const levelClass = c.score >= 90 ? 'perfect' : c.score >= 75 ? 'good' : c.score >= 60 ? 'normal' : 'low';
        compatHTML += `<div class="compat-item ${levelClass}">
            <span class="compat-emoji">${c.result.emoji}</span>
            <span class="compat-label">${c.label}</span>
            <div class="compat-bar-bg"><div class="compat-bar" style="width:${c.score}%;background:${c.result.color}"></div></div>
            <span class="compat-score">${c.score}%</span>
            <span class="compat-level">${level}</span>
        </div>`;
    });
    compatHTML += '</div></div>';

    // Weekly routine
    let routineHTML = `<div class="detail-section"><h3>${i18n?.t('premium.weeklyRoutine') || '📅 Couple Weekly Routine'}</h3><ul>`;
    advice.weeklyRoutine.forEach(r => { routineHTML += `<li>${r}</li>`; });
    routineHTML += '</ul></div>';

    // Date ideas
    let dateHTML = `<div class="detail-section"><h3>${i18n?.t('premium.dateIdeas') || '💑 Recommended Dates'}</h3><ul>`;
    advice.dateIdeas.forEach(d => { dateHTML += `<li>${d}</li>`; });
    dateHTML += '</ul></div>';

    // Music recommendation
    let musicHTML = `<div class="detail-section"><h3>${i18n?.t('premium.musicRec') || '🎵 Recommended Music'}</h3><p class="music-rec">${advice.musicRec}</p></div>`;

    // The routine, date and music lists exist in Korean only.
    premiumCard.innerHTML = compatHTML + (i18n?.getCurrentLanguage() === 'ko' ? routineHTML + dateHTML + musicHTML : '');
    premiumCard.scrollIntoView({ behavior: 'smooth' });

    if (typeof gtag === 'function') gtag('event', 'premium_view', { event_category: 'love_frequency' });
}

// Share
function getLoveFreqShareUrl() {
    const lang = (window.i18n && window.i18n.currentLang) || (new URLSearchParams(window.location.search).get('lang')) || 'ko';
    return `https://dopabrain.com/love-frequency/?lang=${encodeURIComponent(lang)}&utm_source=share`;
}

document.getElementById('btn-share').addEventListener('click', shareResult);
function shareResult() {
    const shareUrl = getLoveFreqShareUrl();
    const text = (i18n?.t('premium.shareText') || `💕 My Love Frequency: {freq}Hz\n{emoji} {title}\n"{subtitle}"\n\nWhat's your love frequency?\n👉 ${shareUrl}\n\n#LoveFrequency #DatingTest #LoveFrequencyTest`)
        .replace('{freq}', resultData.freq)
        .replace('{emoji}', resultData.emoji)
        .replace('{title}', resultData.title)
        .replace('{subtitle}', resultData.subtitle)
        .replace(/https:\/\/dopabrain\.com\/love-frequency\/(?:\?[^\s]*)?/g, shareUrl);
    if (navigator.share) {
        navigator.share({ title: i18n?.t('premium.shareTitle') || 'Love Frequency Test', text, url: shareUrl }).catch(() => {});
    } else {
        copyFallbackShare(shareUrl);
    }
    if (typeof gtag === 'function') gtag('event', 'share', { event_category: 'love_frequency', method: navigator.share ? 'native' : 'copy', content_type: 'quiz_result' });
}

function copyFallbackShare(text) {
    const done = () => showShareToast(i18n?.t('result.resultSharedMessage') || 'Copied!');
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(() => execCopyShare(text, done));
    } else {
        execCopyShare(text, done);
    }
}

function execCopyShare(text, onDone) {
    try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok && onDone) onDone();
    } catch (e) {}
}

function showShareToast(msg) {
    let toast = document.getElementById('lf-share-toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'lf-share-toast';
        toast.setAttribute('role', 'status');
        toast.setAttribute('aria-live', 'polite');
        toast.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#1f1638;color:#fff;padding:10px 18px;border-radius:999px;border:1px solid rgba(255,255,255,0.2);box-shadow:0 8px 24px rgba(0,0,0,0.4);z-index:9999;font-size:14px;opacity:0;transition:opacity 0.2s;pointer-events:none;';
        document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.style.opacity = '1';
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => { toast.style.opacity = '0'; }, 2400);
}

// Save Story Card (1080x1920)
document.getElementById('btn-save-image').addEventListener('click', generateShareImage);
function generateShareImage() {
    if (!resultData) return;
    const canvas = document.getElementById('share-canvas');
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext('2d');
    const w = 1080, h = 1920;

    // Background gradient
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, resultData.colorEnd || '#1a0b2e');
    grad.addColorStop(0.55, '#2d1239');
    grad.addColorStop(1, resultData.color || '#e91e63');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Deterministic harmonic resonance rings
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 3;
    [240, 360, 480].forEach(r => {
        ctx.beginPath();
        ctx.arc(w / 2, 620, r, 0, Math.PI * 2);
        ctx.stroke();
    });

    // Wave pattern near bottom
    ctx.globalAlpha = 0.12;
    ctx.beginPath();
    for (let x = 0; x < w; x++) {
        const y = h - 220 + Math.sin(x * 0.02) * 34;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.globalAlpha = 1;

    // Top label
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DOPABRAIN · LOVE FREQUENCY', w / 2, 220);

    // Frequency number
    ctx.fillStyle = '#fff';
    ctx.font = '900 168px sans-serif';
    ctx.fillText(resultData.freq + 'Hz', w / 2, 590);

    // Emoji
    ctx.font = '130px sans-serif';
    ctx.fillText(resultData.emoji, w / 2, 780);

    // Title
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 58px sans-serif';
    ctx.fillText(resultData.title, w / 2, 920);

    // Subtitle
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '34px sans-serif';
    ctx.fillText(resultData.subtitle, w / 2, 1000);

    // Love style & best match
    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.font = '30px sans-serif';
    ctx.fillText(resultData.loveStyle, w / 2, 1140);
    ctx.fillText((window.i18n?.t('canvas.bestMatch') || 'Best Match:') + ' ' + resultData.bestMatch, w / 2, 1210);

    // CTA & Domain
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText('dopabrain.com/love-frequency/', w / 2, 1760);

    // Download
    try {
        const link = document.createElement('a');
        link.download = `LoveFreq_${resultData.freq}Hz.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
    } catch (e) {}

    if (typeof gtag === 'function') {
        gtag('event', 'save_image', {
            event_category: 'love_frequency',
            app_name: 'love-frequency',
            result_type: `${resultData.freq}hz`,
            save_surface: 'result_story_1080x1920'
        });
    }
}

// Retry
document.getElementById('btn-retry').addEventListener('click', () => {
    stopFrequency();
    const btn = document.getElementById('btn-play-freq');
    if (btn) { btn.classList.remove('playing'); }
    const premiumContent = document.getElementById('premium-content');
    premiumContent.style.display = 'none';
    premiumContent.innerHTML = '';
    show(introScreen);
    updateTestCount();
});

// Theme toggle
const themeToggle = document.getElementById('theme-toggle');
if (themeToggle) {
    const savedTheme = localStorage.getItem('theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);
    themeToggle.textContent = savedTheme === 'light' ? '🌙' : '☀️';
    themeToggle.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme');
        const next = current === 'light' ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', next);
        localStorage.setItem('theme', next);
        themeToggle.textContent = next === 'light' ? '🌙' : '☀️';
    });
}

// Service Worker
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
}

// Funnel bridge, curated books & language preservation
function initRelatedFunnels() {
    const urlParams = new URLSearchParams(window.location.search);
    const lang = (window.i18n ? window.i18n.currentLang : null) || urlParams.get('lang') || 'ko';
    const base = (window.location.origin && window.location.origin !== 'null') ? window.location.origin : 'https://dopabrain.com';
    document.querySelectorAll('.related-grid a').forEach(link => {
        const rawHref = link.getAttribute('data-base-href') || link.getAttribute('href');
        if (!rawHref || rawHref.startsWith('http') || rawHref.startsWith('#')) return;
        try {
            const url = new URL(rawHref, base);
            url.searchParams.set('lang', lang);
            url.searchParams.set('source', 'love_frequency_result');
            link.setAttribute('href', url.pathname + url.search);
        } catch(e) {}
        if (!link.dataset.trackedCta) {
            link.dataset.trackedCta = 'true';
            link.addEventListener('click', () => {
                const activeLang = (window.i18n && window.i18n.currentLang) || lang;
                if (typeof gtag === 'function') {
                    gtag('event', 'content_cta_click', {
                        cta_surface: 'love_frequency_related',
                        destination: link.getAttribute('href'),
                        source: 'love_frequency',
                        lang: activeLang
                    });
                }
            });
        }
    });

    const stores = { de: 'www.amazon.de', fr: 'www.amazon.fr', es: 'www.amazon.es', ja: 'www.amazon.co.jp', ko: 'www.amazon.com' };
    const host = stores[lang] || 'www.amazon.com';
    const curatedMap = {
        fiveLoveLanguages: `https://${host}/dp/080241270X?tag=dopabrain-20`,
        gettingLoveYouWant: `https://${host}/dp/1250310539?tag=dopabrain-20`
    };
    document.querySelectorAll('#curated-resources-card .curated-item').forEach(link => {
        const key = link.getAttribute('data-curated-key');
        if (curatedMap[key]) link.setAttribute('href', curatedMap[key]);
        if (!link.dataset.trackedCurated) {
            link.dataset.trackedCurated = 'true';
            link.addEventListener('click', () => {
                const activeLang = (window.i18n && window.i18n.currentLang) || lang;
                if (typeof gtag === 'function') {
                    gtag('event', 'curated_resource_click', {
                        app_name: 'love-frequency',
                        resource_key: key,
                        content_locale: activeLang,
                        cta_surface: 'curated_resources'
                    });
                    gtag('event', 'content_cta_click', {
                        cta_type: 'curated_book',
                        destination: link.getAttribute('href'),
                        source: 'love_frequency'
                    });
                }
            });
        }
    });
}
initRelatedFunnels();
