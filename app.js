'use strict';
const player = document.getElementById('player');
const list = document.getElementById('song-list');
const lyricsBox = document.getElementById('lyrics');
const lyricsPanel = document.getElementById('lyrics-panel');
const layout = document.getElementById('layout');
const message = document.getElementById('player-message');
const search = document.getElementById('search');
let songs = [], current, lines = [], wordElements = [], lineElements = [];
let lastLine = -1, selectionVersion = 0, manualScrollUntil = 0;
const lyricCache = new Map();
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

function durationLabel(seconds) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}
function renderList() {
  list.replaceChildren();
  const query = search.value.toLocaleLowerCase().trim();
  let visible = 0;
  for (const song of songs) {
    // Keep our song easy to return to, including while searching Christmas songs.
    if (!song.featured && !`${song.title} ${song.artist}`.toLocaleLowerCase().includes(query)) continue;
    visible++;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `track${song.featured ? ' featured' : ''}${song.id === current?.id ? ' selected' : ''}`;
    button.dataset.id = song.id;
    button.setAttribute('aria-pressed', String(song.id === current?.id));
    const icon = document.createElement('span');
    icon.className = 'track-icon'; icon.setAttribute('aria-hidden', 'true');
    icon.textContent = song.id === current?.id && !player.paused ? '♫' : '▷';
    const info = document.createElement('span'); info.className = 'track-info';
    const title = document.createElement('span'); title.className = 'track-title'; title.textContent = song.title;
    const artist = document.createElement('span'); artist.className = 'track-artist'; artist.textContent = song.artist;
    info.append(title, artist);
    const meta = document.createElement('span'); meta.className = 'track-meta';
    if (song.lyrics) {
      const badge = document.createElement('span'); badge.className = 'lyrics-badge'; badge.textContent = 'Lyrics'; meta.append(badge);
    }
    const duration = document.createElement('span'); duration.className = 'duration'; duration.textContent = durationLabel(song.duration);
    meta.append(duration); button.append(icon, info, meta);
    button.addEventListener('click', () => selectSong(song, true));
    list.append(button);
  }
  document.getElementById('no-results').hidden = visible > (songs.some(s => s.featured) ? 1 : 0) || !query;
}

function renderLyrics(data) {
  lines = data.lines;
  wordElements = []; lineElements = []; lastLine = -1;
  lyricsBox.replaceChildren();
  for (const line of lines) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'lyric-line';
    button.setAttribute('aria-label', `Play from ${line.text}`);
    button.addEventListener('click', () => {
      player.currentTime = Math.max(0, line.start - .15);
      startPlayback();
    });
    const elements = [];
    for (const word of line.words) {
      const span = document.createElement('span'); span.className = 'lyric-word'; span.textContent = word.text;
      button.append(span, document.createTextNode(' ')); elements.push(span);
    }
    wordElements.push(elements); lineElements.push(button); lyricsBox.append(button);
  }
  lyricsBox.scrollTop = 0;
  syncLyrics();
}

async function loadLyrics(song, version) {
  if (!song.lyrics) return;
  try {
    let data = lyricCache.get(song.lyrics);
    if (!data) {
      const response = await fetch(song.lyrics);
      if (!response.ok) throw new Error('Lyrics unavailable');
      data = await response.json(); lyricCache.set(song.lyrics, data);
    }
    if (version === selectionVersion) renderLyrics(data);
  } catch (error) {
    if (version === selectionVersion) lyricsBox.textContent = 'The lyrics could not load. Please refresh to try again.';
  }
}

async function startPlayback() {
  try { await player.play(); }
  catch (error) { message.textContent = 'Press play on the player to start this song.'; }
}

function selectSong(song, playNow) {
  const version = ++selectionVersion;
  current = song;
  player.pause();
  player.src = song.src;
  player.load();
  document.getElementById('song-title').textContent = song.title;
  document.getElementById('artist').textContent = song.artist;
  document.title = `${song.title} · ${song.artist}`;
  player.setAttribute('aria-label', `Play ${song.title} by ${song.artist}`);
  message.textContent = song.featured ? 'Press play. This one is for you.' : 'A little more Christmas magic.';
  lines = []; wordElements = []; lineElements = []; lastLine = -1; manualScrollUntil = 0;
  lyricsBox.replaceChildren();
  lyricsPanel.hidden = !song.lyrics;
  document.getElementById('lyric-note').textContent = song.lyricsSource === 'transcribed'
    ? 'Automatically transcribed from this recording. Tap a line to sing it again.'
    : 'Follow the green light. Tap a line to sing it again.';
  layout.classList.toggle('without-lyrics', !song.lyrics);
  renderList();
  // Start directly from the click so phones allow playback without another tap.
  if (playNow) startPlayback();
  if (song.lyrics) loadLyrics(song, version);
}

function syncLyrics() {
  if (!current?.lyrics || !lines.length) return;
  const time = player.currentTime;
  let activeLine = -1;
  // Identify the next word too, so the dot waits above it during instrumental gaps.
  let pointerLine = -1, pointerWord = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (time >= line.start && time <= line.end) activeLine = i;
    for (let j = 0; j < line.words.length; j++) {
      const word = line.words[j];
      if (pointerLine < 0 && word.end > time) { pointerLine = i; pointerWord = j; }
    }
  }
  if (activeLine < 0 && pointerLine >= 0) activeLine = pointerLine;
  for (let i = 0; i < lines.length; i++) {
    lineElements[i].classList.toggle('current', i === activeLine);
    for (let j = 0; j < lines[i].words.length; j++) {
      const word = lines[i].words[j], element = wordElements[i][j];
      element.classList.toggle('past', time >= word.end);
      // Future words stay cream until their actual start time.
      element.classList.toggle('active', i === pointerLine && j === pointerWord && time >= word.start);
      element.classList.toggle('waiting', i === pointerLine && j === pointerWord && time < word.start);
    }
  }
  if (activeLine >= 0 && activeLine !== lastLine && performance.now() > manualScrollUntil) {
    const element = lineElements[activeLine];
    const top = element.getBoundingClientRect().top - lyricsBox.getBoundingClientRect().top + lyricsBox.scrollTop;
    lyricsBox.scrollTo({top: Math.max(0, top - lyricsBox.clientHeight * .35), behavior: reduceMotion ? 'instant' : 'smooth'});
  }
  lastLine = activeLine;
}

for (const event of ['timeupdate', 'seeking', 'seeked', 'loadedmetadata', 'ended']) player.addEventListener(event, syncLyrics);
player.addEventListener('play', () => {message.textContent = 'Enjoy the music. ♡'; renderList();});
player.addEventListener('pause', renderList);
player.addEventListener('error', () => {message.textContent = 'This song could not load. Try another song or refresh the page.';});
search.addEventListener('input', renderList);
for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
  lyricsBox.addEventListener(event, () => {manualScrollUntil = performance.now() + 6000;}, {passive: true});
}
fetch('songs.json', {cache: 'no-store'}).then(response => {
  if (!response.ok) throw new Error('Playlist unavailable');
  return response.json();
}).then(data => {
  songs = data;
  document.getElementById('song-count').textContent = `${songs.length} SONGS`;
  selectSong(songs[0], false);
}).catch(() => {message.textContent = 'The playlist could not load. Refresh the page to try again.';});
