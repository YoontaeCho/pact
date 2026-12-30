'use strict';

const panorama = document.querySelector('#panorama');
const playback = document.querySelector('#playback');
const film = document.querySelector('#film');
const trialDialog = document.querySelector('.window-trials dialog');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const saveData = navigator.connection?.saveData === true;
const clips = [panorama, ...document.querySelectorAll('[data-preview]')];
// The portrait edit stacks the trials. Match its poster before playback starts.
const portraitLadders = document.querySelector('#ladder-climbing source[media]');
if (portraitLadders && window.matchMedia(portraitLadders.media).matches) {
  portraitLadders.parentElement.poster = portraitLadders.dataset.poster;
}
const visible = new Set();
const manual = new Map();
const autoplayAllowed = () => !reducedMotion.matches && !saveData;
let filmInView = true;

function pauseOffscreenFilm() {
  if (!filmInView && document.pictureInPictureElement !== film
      && film.webkitPresentationMode !== 'picture-in-picture' && !film.webkitDisplayingFullscreen) {
    film.pause();
  }
}

function showPlayback() {
  const playing = !panorama.paused;
  playback.classList.toggle('playing', playing);
  playback.setAttribute('aria-label', playing ? 'Pause panorama' : 'Play panorama');
}

function canPreview(clip) {
  return !document.hidden && film.paused && !trialDialog.open && visible.has(clip);
}

function startPreview(clip) {
  // A browser may require an explicit tap. The poster and play controls remain available.
  clip.play().catch(error => {
    if (error.name === 'NotAllowedError') manual.set(clip, false);
    if (clip === panorama) showPlayback();
  });
}

function updatePreviews() {
  for (const clip of clips) {
    const enabled = manual.get(clip) ?? autoplayAllowed();
    if (!canPreview(clip) || !enabled) {
      if (!clip.paused) clip.pause();
    } else if (clip.paused) {
      startPreview(clip);
    }
  }
}

for (const clip of clips) {
  clip.addEventListener('pause', () => {
    if (clip === panorama) showPlayback();
    // A pause from the native controls should stick when the reader scrolls back.
    if (canPreview(clip) && clip.paused && (autoplayAllowed() || manual.get(clip))) {
      manual.set(clip, false);
    }
  });
  clip.addEventListener('play', () => {
    if (clip === panorama) showPlayback();
    if (clip.paused) return;
    if (!film.paused) film.pause();
    // A tap on native controls overrides the autoplay preference for this visit.
    if (manual.has(clip) || !autoplayAllowed() || !visible.has(clip)) {
      manual.set(clip, true);
      visible.add(clip);
    }
  });
}

playback.hidden = false;
playback.addEventListener('click', () => {
  manual.set(panorama, panorama.paused);
  if (panorama.paused) startPreview(panorama);
  else panorama.pause();
});

if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const clip = entry.target;
      if (clip === film) {
        filmInView = entry.intersectionRatio > 0;
        pauseOffscreenFilm();
        continue;
      }
      // Keep a manually started trial playing until it leaves the viewport.
      if (clip !== panorama && manual.get(clip)) {
        if (entry.intersectionRatio > 0) continue;
        manual.delete(clip);
      }
      // Let both ladders come into view before the rung-width comparison starts.
      const setup = clip.hasAttribute('data-setup');
      const entryThreshold = clip.getAttribute('data-setup') === 'rails' ? 0.85 : 0.6;
      const threshold = setup && !visible.has(clip) ? entryThreshold : 0.25;
      if (entry.intersectionRatio >= threshold) visible.add(clip);
      else visible.delete(clip);
      if (setup && entry.intersectionRatio === 0 && !manual.has(clip) && clip.currentTime > 0) {
        clip.currentTime = 0;
      }
    }
    updatePreviews();
  }, {threshold: [0, 0.25, 0.6, 0.85]});
  clips.forEach(clip => observer.observe(clip));
  observer.observe(film);
} else {
  // Without visibility information, leave the inline players under native control.
  for (const clip of clips) {
    visible.add(clip);
    if (clip !== panorama) manual.set(clip, false);
  }
  updatePreviews();
}

document.addEventListener('visibilitychange', updatePreviews);
reducedMotion.addEventListener('change', updatePreviews);
film.addEventListener('play', updatePreviews);
film.addEventListener('pause', updatePreviews);
film.addEventListener('leavepictureinpicture', pauseOffscreenFilm);
film.addEventListener('webkitpresentationmodechanged', pauseOffscreenFilm);

if (typeof trialDialog.showModal === 'function') {
  const group = document.querySelector('.window-trials > video');
  const detail = trialDialog.querySelector('video');
  const title = trialDialog.querySelector('h3');
  for (const button of document.querySelectorAll('[data-trial]')) {
    button.disabled = false;
    button.addEventListener('click', () => {
      const playing = !group.paused;
      title.textContent = button.textContent;
      trialDialog.showModal();
      updatePreviews();
      // All three full-resolution crops use the same timeline as the group.
      detail.src = 'assets/mobile/' + button.dataset.trial + '.mp4';
      detail.currentTime = group.currentTime;
      if (playing) detail.play().catch(() => detail.focus());
    });
  }
  trialDialog.addEventListener('close', () => {
    detail.pause();
    detail.removeAttribute('src');
    detail.load();
    updatePreviews();
  });
}

const chapters = document.querySelector('#video nav');
chapters.hidden = false;
chapters.querySelectorAll('button').forEach(chapter => {
  chapter.addEventListener('click', () => {
    film.currentTime = Number(chapter.dataset.time);
    film.play().catch(() => film.focus());
  });
});

// Highlight the method step that the video is showing. A step also seeks to its part.
const stages = document.querySelector('#stages');
const steps = [...document.querySelectorAll('.steps li')];
function showStep() {
  const current = steps.findLast(step => stages.currentTime >= Number(step.dataset.from) - .05) ?? steps[0];
  steps.forEach(step => step.classList.toggle('on', step === current));
}
['timeupdate', 'seeked'].forEach(type => stages.addEventListener(type, showStep));
showStep();
for (const button of document.querySelectorAll('[data-step]')) {
  button.addEventListener('click', () => {
    stages.currentTime = Number(button.dataset.step);
    stages.play().catch(() => {});
  });
}

const copyBibtex = document.querySelector('#copy-bibtex');
const citation = document.querySelector('#bibtex code');
const copyHelp = document.querySelector('#copy-help');
let copyReset;
copyBibtex.hidden = false;
copyBibtex.addEventListener('click', async () => {
  const label = copyBibtex.querySelector('span');
  clearTimeout(copyReset);
  copyHelp.textContent = '';
  try {
    await navigator.clipboard.writeText(citation.textContent);
    copyBibtex.classList.add('copied');
    label.textContent = 'Copied ✓';
  } catch {
    // Plain HTTP previews and restricted browsers can block clipboard access.
    window.getSelection().selectAllChildren(citation);
    copyHelp.textContent = 'Citation selected. Use your device’s Copy command.';
  }
  copyReset = setTimeout(() => {
    label.textContent = 'Copy';
    copyBibtex.classList.remove('copied');
    copyHelp.textContent = '';
  }, copyHelp.textContent ? 5000 : 2000);
});

// Mark the current section in the menu.
const menuLinks = [...document.querySelectorAll('.menu a:not(.home)')];
function markSection() {
  let current;
  for (const link of menuLinks) {
    if (document.querySelector(link.hash).getBoundingClientRect().top < innerHeight * .35) current = link;
  }
  for (const link of menuLinks) {
    if (link === current) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }
}
addEventListener('scroll', markSection, {passive: true});
markSection();

// Ladder cells are rounded three-seed means from the manuscript figure.
// Figure 9, hurdle_sequence_v2. Each point is [mean, minimum, maximum]
// over three training seeds, in percent. Gaps run from 40 to 110 cm by 5 cm,
// and progress counts the first 1 to 6 hurdles cleared on a six-hurdle course.
const RESULTS = {
  ladder: {
    demo: [
      [59, 54, 39, 8, 0, 0, 0, 0, 0],
      [35, 53, 3, 4, 0, 0, 0, 0, 0],
      [58, 50, 9, 0, 0, 0, 0, 0, 0],
      [38, 39, 1, 0, 0, 0, 0, 0, 0],
      [25, 45, 19, 3, 0, 0, 0, 0, 0],
      [16, 13, 2, 0, 0, 0, 0, 0, 0],
      [1, 1, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
    ],
    mgmt: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [7, 2, 1, 0, 1, 0, 0, 0, 0],
      [4, 4, 1, 1, 5, 1, 1, 0, 0],
      [11, 1, 0, 0, 0, 1, 0, 0, 0],
      [5, 2, 2, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
    ],
    omni: [
      [29, 51, 70, 77, 60, 33, 2, 0, 0],
      [17, 22, 55, 58, 34, 20, 5, 1, 6],
      [21, 19, 29, 25, 24, 9, 13, 9, 9],
      [52, 73, 57, 14, 21, 35, 40, 48, 38],
      [65, 92, 95, 91, 95, 91, 85, 72, 66],
      [72, 97, 99, 94, 92, 92, 77, 73, 57],
      [42, 69, 64, 45, 59, 68, 67, 52, 55],
      [7, 16, 8, 2, 6, 23, 15, 15, 6],
    ],
    pact: [
      [67, 59, 82, 75, 66, 79, 68, 48, 18],
      [80, 83, 93, 85, 86, 93, 86, 77, 67],
      [72, 82, 92, 86, 85, 90, 91, 79, 63],
      [79, 91, 88, 89, 90, 97, 94, 92, 89],
      [75, 94, 96, 88, 91, 93, 96, 92, 89],
      [86, 97, 98, 96, 96, 95, 94, 95, 67],
      [70, 87, 89, 85, 90, 88, 86, 75, 65],
      [1, 2, 2, 3, 4, 2, 5, 4, 1],
    ],
  },
  gap: {
    pact: [
      [98.867, 98.2, 99.6], [98.933, 97.8, 99.8], [99.2, 98.6, 100.0],
      [99.533, 99.4, 99.8], [99.4, 98.8, 100.0], [99.333, 98.4, 100.0],
      [98.667, 98.6, 98.8], [99.133, 98.8, 99.6], [99.2, 98.6, 100.0],
      [98.867, 98.2, 99.6], [99.2, 98.0, 100.0], [99.733, 99.6, 99.8],
      [99.0, 98.6, 99.6], [98.8, 97.4, 99.8], [98.867, 98.4, 99.2],
    ],
    omni: [
      [95.867, 94.8, 96.6], [95.133, 90.6, 97.6], [92.133, 84.0, 97.6],
      [87.667, 77.4, 97.8], [81.667, 69.0, 97.4], [73.667, 56.4, 92.0],
      [63.667, 43.8, 80.0], [45.667, 33.6, 58.2], [30.267, 26.0, 36.2],
      [19.6, 14.6, 26.8], [17.533, 7.0, 24.4], [33.267, 27.6, 38.2],
      [46.333, 39.6, 58.4], [63.267, 46.0, 77.0], [68.0, 44.2, 81.6],
    ],
    demo: [
      [16.733, 12.8, 23.8], [11.133, 7.8, 14.8], [4.867, 2.8, 6.0],
      [2.067, 0.8, 4.2], [2.667, 0, 7.0], [5.6, 0.8, 9.6],
      [5.667, 2.8, 11.0], [8.133, 1.2, 17.6], [9.733, 1.2, 18.8],
      [10.133, 2.2, 18.6], [8.533, 2.0, 15.4], [6.467, 1.2, 12.0],
      [5.933, 1.0, 10.0], [4.067, 0.8, 7.8], [4.0, 2.8, 5.2],
    ],
    mgmt: [
      [1.133, 0.4, 1.8], [0.267, 0.2, 0.4], [0.2, 0, 0.4],
      [0, 0, 0], [0, 0, 0], [0, 0, 0],
      [0, 0, 0], [0, 0, 0], [0, 0, 0],
      [0, 0, 0], [0.133, 0, 0.4], [1.2, 0, 3.6],
      [1.8, 0, 5.4], [4.667, 0, 14.0], [4.667, 0, 14.0],
    ],
  },
  progress: {
    pact: [
      [99.633, 99.5, 99.8], [99.433, 99.3, 99.5], [99.233, 99.0, 99.4],
      [99.167, 98.8, 99.4], [98.967, 98.6, 99.3], [98.633, 98.1, 99.3],
    ],
    omni: [
      [99.067, 98.4, 99.5], [63.2, 52.6, 69.0], [21.3, 4.7, 39.9],
      [15.167, 2.3, 30.5], [10.867, 1.3, 21.1], [8.867, 0.7, 17.7],
    ],
    demo: [
      [51.2, 40.8, 66.6], [7.567, 4.9, 11.7], [1.633, 0.5, 3.0],
      [0.267, 0, 0.6], [0.1, 0, 0.3], [0.1, 0, 0.3],
    ],
    mgmt: [
      [98.333, 96.8, 99.4], [0.033, 0, 0.1], [0, 0, 0],
      [0, 0, 0], [0, 0, 0], [0, 0, 0],
    ],
  },
};
const METHODS = {
  pact: ['PACT', '#136f67', 'M0-4.5 4.5 0 0 4.5-4.5 0z'],
  omni: ['OmniRetarget', '#315995', 'M-3.5-3.5h7v7h-7z'],
  demo: ['Demo-only', '#a24f27', 'M-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0'],
  mgmt: ['MGMT', '#716778', 'M-3.3-3.3l6.6 6.6m0-6.6-6.6 6.6'],
};
function marker(method, x, y) {
  const [, color, mark] = METHODS[method];
  return `<path d="${mark}" transform="translate(${x} ${y})" fill="${method === 'pact' ? color : 'white'}" stroke="${color}" stroke-width="1.8"/>`;
}
document.querySelector('#curve-legend').innerHTML = Object.entries(METHODS).map(([m, [name, color]]) =>
  `<span><svg viewBox="-11 -6 22 12" aria-hidden="true"><path d="M-11 0h22" stroke="${color}" stroke-width="2"/>${marker(m, 0, 0)}</svg>${name}</span>`).join('');

function drawCurve(id, {title, axis, labels, domain, shade, data, tickEvery = 1}) {
  const box = document.querySelector(id);
  const W = 270, H = 236, L = 34, R = 10, T = 30, B = 40;
  const x = v => L + (v - domain[0]) / (domain[1] - domain[0]) * (W - L - R);
  const y = v => T + (100 - v) / 100 * (H - T - B);
  const positions = labels.map(x);
  const rate = v => v > 0 && v < 0.05 ? v.toFixed(2) : v.toFixed(1);
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}. ${axis}: ${labels.join(', ')}. Mean percentages across three seeds. ${Object.keys(METHODS).map(m =>
    METHODS[m][0] + ' ' + data[m].map(([mean]) => rate(mean)).join(', ')).join('. ')}.">`;
  svg += `<text class="title" x="${L}" y="13">${title}</text>`;
  svg += `<rect x="${x(shade[0])}" y="${T - 6}" width="${x(shade[1]) - x(shade[0])}" height="${H - T - B + 12}" fill="#edf0f2"/>`;
  for (const v of [0, 25, 50, 75, 100]) {
    svg += `<path d="M${L} ${y(v)}H${W - R}" stroke="#e3e7eb"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  }
  labels.forEach((label, i) => {
    if (i % tickEvery === 0) svg += `<text x="${positions[i]}" y="${H - B + 19}" text-anchor="middle">${label}</text>`;
  });
  svg += `<text x="${(L + W - R) / 2}" y="${H - 5}" text-anchor="middle">${axis}</text><path class="cross" stroke="#9aa4ae" visibility="hidden"/>`;
  // Fill each seed range behind all the mean curves, including where they cross.
  for (const [m, points] of Object.entries(data)) {
    const lower = points.map(([, low], i) => `${positions[i]},${y(low)}`);
    const upper = points.map(([, , high], i) => `${positions[i]},${y(high)}`);
    svg += `<polygon points="${lower.concat(upper.reverse()).join(' ')}" fill="${METHODS[m][1]}" opacity=".15"/>`;
  }
  for (const m of ['omni', 'demo', 'mgmt', 'pact']) {
    const path = data[m].map(([mean], i) => `${positions[i]},${y(mean)}`).join(' ');
    svg += `<polyline points="${path}" fill="none" stroke="${METHODS[m][1]}" stroke-width="2.4"/>`;
    data[m].forEach(([mean], i) => { svg += marker(m, positions[i], y(mean)); });
  }
  box.innerHTML = svg + '</svg><div class="tip" hidden></div>';
  const tip = box.querySelector('.tip'), cross = box.querySelector('.cross');
  box.addEventListener('pointermove', event => {
    const r = box.getBoundingClientRect(), at = (event.clientX - r.left) / r.width * W;
    const i = positions.reduce((best, p, j) => Math.abs(p - at) < Math.abs(positions[best] - at) ? j : best, 0);
    cross.setAttribute('d', `M${positions[i]} ${T}V${H - B}`);
    cross.setAttribute('visibility', 'visible');
    tip.innerHTML = `<b>${axis}: ${labels[i]}</b><br>` + Object.keys(METHODS).map(m => `${METHODS[m][0]} ${rate(data[m][i][0])}%`).join('<br>');
    tip.hidden = false;
    const left = positions[i] / W * r.width;
    tip.style.top = '3.2rem';
    const preferred = left > r.width / 2 ? left - tip.offsetWidth - 8 : left + 8;
    tip.style.left = Math.max(0, Math.min(preferred, r.width - tip.offsetWidth)) + 'px';
  });
  box.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); });
}
drawCurve('#progress', {
  title: 'Six-hurdle course (% of trials)', axis: 'Hurdles cleared (at least)', labels: [1, 2, 3, 4, 5, 6],
  domain: [.55, 6.45], shade: [.55, 2.5], data: RESULTS.progress,
});
drawCurve('#gap', {
  title: 'Two hurdles (% completed)', axis: 'Gap between hurdles (cm)',
  labels: Array.from({length: 15}, (_, i) => 40 + i * 5), tickEvery: 2,
  domain: [36, 114], shade: [37.5, 42.5], data: RESULTS.gap,
});

const slopes = [90, 85, 80, 75, 70, 65, 60, 55], spacings = [20, 22, 24, 26, 28, 30, 32, 34, 36];
// Use the overall rates from the table, before rounding individual cells.
const ladderMeans = {demo: '8.0', mgmt: '0.7', omni: '44.4', pact: '73.0'};
document.querySelector('#heat').innerHTML = ['demo', 'mgmt', 'omni', 'pact'].map(m => {
  const cells = RESULTS.ladder[m].map((row, i) => `<span class="axis">${slopes[i]}°</span>` + row.map((v, j) => {
    const mix = (from, to) => Math.round(from + (to - from) * v / 100);
    return `<span title="${METHODS[m][0]}: ${v}% mean success at ${slopes[i]}°, ${spacings[j]} cm"
      style="background:rgb(${mix(238, 0)},${mix(243, 92)},${mix(245, 83)});color:${v >= 68 ? '#fff' : '#101317'}">${v}</span>`;
  }).join('')).join('');
  return `<div class="heat"><h4>${METHODS[m][0]}<small>${ladderMeans[m]}% mean success</small></h4>
    <div class="cells">${cells}<span class="axis"></span>${spacings.map(s => `<span class="axis">${s}</span>`).join('')}</div><p>Rung spacing (cm), by slope</p></div>`;
}).join('');
