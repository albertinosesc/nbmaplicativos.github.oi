// leitormidi.js

// --- Configuração inicial do Tone.js ---
Tone.context.latencyHint = 'playback';

// --- Variáveis de Estado Globais ---
let midiData = null; // Armazena o objeto MIDI carregado
let samplers = {}; // Armazena os samplers de áudio do Tone.js para cada faixa
let volumeNodes = {}; // Armazena os nós de volume para controle individual de faixas
let progressInterval = null; // Intervalo para atualização da barra de progresso
let transpose = 0; // Valor da transposição em semitons
let playbackRate = 1; // Velocidade de reprodução (1 = 100%)
let isPlaying = false; // Flag para indicar se a reprodução está ativa
let loopStartTime = 0; // Início do loop em segundos
let loopEndTime = 0; // Fim do loop em segundos
let midiDuration = 0; // Duração total do MIDI em segundos
let scheduled = []; // Array para armazenar IDs de eventos agendados

// --- Variáveis de Fila / Modo Automático ---
let playlist = []; // Lista de itens: { name, path?, file? }
let currentPlaylistIndex = -1;
let autoPlayEnabled = true; // Modo automático ligado por padrão
let repeatFolderEnabled = true; // Repetir pasta ao terminar
let isAdvancingTrack = false; // Evita disparo duplo no fim da faixa
let autoAdvanceTimeout = null;
let currentLoadToken = 0; // Cancela carregamentos antigos se o usuário trocar rápido

// --- Variáveis de Estado de Navegação e UI ---
let currentPath = ""; // Caminho atual na estrutura de categorias
let selectedMidiItem = null; // Referência ao item MIDI selecionado na lista

// --- Mapeamento de Bateria (MIDI Channel 9) ---
const DRUM_MAPPING = {
    36: ["C1", "kick.wav"],
    38: ["D1", "snare.wav"],
    42: ["F#1", "hihat.wav"],
    46: ["A#1", "openhat.wav"],
    49: ["C#2", "crash.wav"]
};

function getDrumNoteName(midiNote) {
    return DRUM_MAPPING[midiNote]?.[0] || "C1";
}

function loadDrumSampler(index) {
    if (samplers[index]) return samplers[index];

    const urls = {};
    for (const [, [noteName, file]] of Object.entries(DRUM_MAPPING)) {
        urls[noteName] = file;
    }

    const sampler = new Tone.Sampler({
        urls,
        baseUrl: "sons/bateria/",
        release: 0.2,
    });

    const vol = new Tone.Volume(0).toDestination();
    sampler.connect(vol);

    samplers[index] = sampler;
    volumeNodes[index] = vol;

    return sampler;
}

function loadSampler(track, index) {
    if (samplers[index]) return samplers[index];

    const urls = {};
    const uniqueNotes = new Set(track.notes.map(note => note.name));
    uniqueNotes.forEach(noteName => {
        const fileNameNote = noteName.replace("#", "s");
        urls[noteName] = `${fileNameNote}.mp3`;
    });

    const trackName = track.name?.toLowerCase() || "";
    const baseFolder = trackName.includes("guitar") ? "guitarra"
        : (trackName.includes("bass") || trackName.includes("baixo")) ? "baixo"
        : "piano";

    const sampler = new Tone.Sampler({
        urls,
        baseUrl: `sons/${baseFolder}/`,
        release: 1,
    });

    const vol = new Tone.Volume(0).toDestination();
    sampler.connect(vol);

    samplers[index] = sampler;
    volumeNodes[index] = vol;

    return sampler;
}

function getTransposedNote(note, semitones) {
    if (semitones === 0) return note;

    const noteNames = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
    const match = note.match(/^([A-G]#?)(\d+)$/);
    if (!match) return note;

    const name = match[1];
    let octave = parseInt(match[2], 10);
    let index = noteNames.indexOf(name);
    if (index === -1) return note;

    index += semitones;
    while (index < 0) {
        index += 12;
        octave--;
    }
    while (index >= 12) {
        index -= 12;
        octave++;
    }

    return noteNames[index] + octave;
}

function disposeAudioNodes() {
    Object.values(samplers).forEach(s => {
        try { s.dispose(); } catch (_) {}
    });
    Object.values(volumeNodes).forEach(v => {
        try { v.dispose(); } catch (_) {}
    });
    samplers = {};
    volumeNodes = {};
}

function stopPlaybackState(statusText = "Parado", clearQueueTimer = true) {
    if (clearQueueTimer && autoAdvanceTimeout) {
        clearTimeout(autoAdvanceTimeout);
        autoAdvanceTimeout = null;
    }
    Tone.Transport.stop();
    Tone.Transport.cancel();
    clearInterval(progressInterval);
    scheduled = [];
    isPlaying = false;
    isAdvancingTrack = false;

    const progressBar = document.getElementById("progress");
    const progressIndicator = document.getElementById("progressIndicator");
    if (progressBar) progressBar.style.width = "0%";
    if (progressIndicator) progressIndicator.style.left = "0%";
    if (statusText) {
        document.getElementById("status").textContent = statusText;
    }
}

function restartPlayback() {
    if (!midiData) return;

    const wasPlaying = Tone.Transport.state === "started";
    const position = Tone.Transport.seconds;

    Tone.Transport.stop();
    Tone.Transport.cancel();
    clearInterval(progressInterval);
    scheduled = [];

    scheduleTracks();
    Tone.Transport.seconds = Math.min(position, midiDuration / playbackRate);

    if (wasPlaying) {
        Tone.Transport.start();
        isPlaying = true;
        progressInterval = setInterval(updateProgressBar, 50);
    }
}

function scheduleTracks() {
    Tone.Transport.cancel();
    scheduled = [];

    const selectedTracks = Array.from(
        document.querySelectorAll('#trackList input[type="checkbox"]:checked')
    ).map(el => parseInt(el.dataset.track, 10));

    for (const i of selectedTracks) {
        const track = midiData.tracks[i];
        if (!track) continue;

        const sampler = track.channel === 9 ? loadDrumSampler(i) : loadSampler(track, i);

        track.notes.forEach(note => {
            const scheduledTime = note.time / playbackRate;
            const id = Tone.Transport.schedule(time => {
                try {
                    const noteName = track.channel === 9
                        ? getDrumNoteName(note.midi)
                        : (transpose !== 0 ? getTransposedNote(note.name, transpose) : note.name);

                    sampler.triggerAttackRelease(noteName, note.duration / playbackRate, time, note.velocity);
                } catch (err) {
                    console.warn("Erro ao tocar nota:", err, "Nota:", note, "Faixa:", track.name);
                }
            }, scheduledTime);
            scheduled.push(id);
        });
    }

    const loopToggle = document.getElementById("loopToggle");
    Tone.Transport.loop = Boolean(loopToggle?.checked);
    if (Tone.Transport.loop) {
        Tone.Transport.loopStart = loopStartTime;
        Tone.Transport.loopEnd = loopEndTime;
    } else {
        Tone.Transport.loopStart = 0;
        Tone.Transport.loopEnd = midiDuration / playbackRate;
    }
    Tone.Transport.playbackRate = playbackRate;
}

async function waitForSamplersLoaded(timeoutMs = 2500) {
    const loadPromise = Tone.loaded();
    const timeoutPromise = new Promise(resolve => setTimeout(resolve, timeoutMs));
    await Promise.race([loadPromise, timeoutPromise]);
}

async function startPlayback(fromBeginning = true) {
    if (!midiData) {
        document.getElementById("status").textContent = "Nenhum MIDI carregado.";
        return false;
    }

    try {
        await Tone.start();
        scheduleTracks();
        await waitForSamplersLoaded(2000);

        if (fromBeginning) {
            Tone.Transport.seconds = 0;
        }
        Tone.Transport.start();
        isPlaying = true;
        isAdvancingTrack = false;

        const itemName = playlist[currentPlaylistIndex]?.name;
        document.getElementById("status").textContent = itemName
            ? `Tocando: ${itemName}`
            : "Tocando...";

        clearInterval(progressInterval);
        progressInterval = setInterval(updateProgressBar, 50);
        return true;
    } catch (err) {
        console.error("Erro ao iniciar reprodução:", err);
        document.getElementById("status").textContent = "Erro ao iniciar reprodução.";
        return false;
    }
}

function updateProgressBar() {
    if (!midiData || isAdvancingTrack) return;

    const totalDuration = Tone.Transport.loop
        ? Tone.Transport.loopEnd
        : midiDuration / playbackRate;

    if (!totalDuration || totalDuration <= 0) return;

    const currentSeconds = Tone.Transport.seconds;
    const percent = Math.min((currentSeconds / totalDuration) * 100, 100);

    const progressBar = document.getElementById("progress");
    const progressIndicator = document.getElementById("progressIndicator");
    progressBar.style.width = `${percent}%`;
    progressIndicator.style.left = `${percent}%`;

    // Fim da faixa (apenas quando Loop de trecho está desligado)
    if (!Tone.Transport.loop && currentSeconds >= totalDuration) {
        clearInterval(progressInterval);
        Tone.Transport.stop();
        Tone.Transport.cancel();
        isPlaying = false;

        const hasNext = playlist.length > 0 && (
            currentPlaylistIndex + 1 < playlist.length || repeatFolderEnabled
        );

        if (autoPlayEnabled && hasNext) {
            isAdvancingTrack = true;
            document.getElementById("status").textContent = "Concluído. Carregando próxima faixa...";
            autoAdvanceTimeout = setTimeout(() => {
                playNextInPlaylist(true);
            }, 600);
        } else {
            document.getElementById("status").textContent =
                "Reprodução concluída. Clique em Tocar para reiniciar.";
            progressBar.style.width = "0%";
            progressIndicator.style.left = "0%";
        }
    }
}

function updateLoopMarkers() {
    const loopStartMarker = document.getElementById("loopStartMarker");
    const loopEndMarker = document.getElementById("loopEndMarker");
    const loopRange = document.getElementById("loopRange");
    if (!loopStartMarker || !loopEndMarker || !loopRange) return;

    const loopToggle = document.getElementById("loopToggle");
    const durationEffective = midiDuration / playbackRate;

    if (!midiData || durationEffective === 0 || !loopToggle?.checked) {
        loopStartMarker.style.display = "none";
        loopEndMarker.style.display = "none";
        loopRange.style.display = "none";
        return;
    }

    loopStartMarker.style.display = "block";
    loopEndMarker.style.display = "block";
    loopRange.style.display = "block";

    const startPercent = (loopStartTime / durationEffective) * 100;
    const endPercent = (loopEndTime / durationEffective) * 100;

    loopStartMarker.style.left = `${startPercent}%`;
    loopEndMarker.style.left = `${endPercent}%`;
    loopRange.style.left = `${startPercent}%`;
    loopRange.style.width = `${Math.max(0, endPercent - startPercent)}%`;
}

// --- Fila e Modo Automático ---
function collectCategoryMidisRecursive(categoryKey, visited = new Set()) {
    const cat = midiDatabase?.[categoryKey];
    if (!cat || visited.has(categoryKey)) return [];
    visited.add(categoryKey);

    const items = [];
    if (Array.isArray(cat.midis)) {
        cat.midis.forEach(m => {
            if (m?.path) items.push({ name: m.name || m.path.split('/').pop(), path: m.path });
        });
    }
    if (Array.isArray(cat.categories)) {
        cat.categories.forEach(subKey => {
            items.push(...collectCategoryMidisRecursive(subKey, visited));
        });
    }
    return items;
}

function highlightPlaylistIndex(index) {
    const items = document.querySelectorAll('#midiListContainer .midi-list-item');
    items.forEach(el => el.classList.remove('active'));
    if (items[index]) {
        items[index].classList.add('active');
        selectedMidiItem = items[index];
        items[index].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
}

function updatePlaylistUI() {
    const counter = document.getElementById("playlistCounter");
    if (!counter) return;
    if (!playlist.length) {
        counter.textContent = "Fila: 0/0";
        return;
    }
    const pos = currentPlaylistIndex >= 0 ? currentPlaylistIndex + 1 : 0;
    counter.textContent = `Fila: ${pos}/${playlist.length}`;
}

async function playPlaylistIndex(index, autoStart = false) {
    if (!playlist.length) return;

    if (index < 0) {
        index = repeatFolderEnabled ? playlist.length - 1 : 0;
    }
    if (index >= playlist.length) {
        if (!repeatFolderEnabled) {
            stopPlaybackState("Fim da pasta/fila.");
            return;
        }
        index = 0;
    }

    currentPlaylistIndex = index;
    updatePlaylistUI();
    highlightPlaylistIndex(index);

    const item = playlist[index];
    if (item.file) {
        await loadMidiFromFileObject(item.file, autoStart);
    } else if (item.path) {
        await loadMidiFile(item.path, item.name, autoStart);
    }
}

function playNextInPlaylist(autoStart = true) {
    if (!playlist.length) return;
    playPlaylistIndex(currentPlaylistIndex + 1, autoStart);
}

function playPrevInPlaylist(autoStart = true) {
    if (!playlist.length) return;
    playPlaylistIndex(currentPlaylistIndex - 1, autoStart);
}

// --- Carregamento de MIDI (URL e Arquivo Local) ---
async function loadMidiFile(path, name = null, autoStart = false) {
    const token = ++currentLoadToken;
    const displayName = name || path.split('/').pop() || "Arquivo MIDI";

    stopPlaybackState(`Carregando ${displayName}...`, false);
    disposeAudioNodes();

    try {
        const fullPath = new URL(path, window.location.href).href;
        const response = await fetch(fullPath);
        if (!response.ok) {
            throw new Error(`HTTP ${response.status} - ${response.statusText}`);
        }

        const arrayBuffer = await response.arrayBuffer();
        if (token !== currentLoadToken) return;

        await processMidiFile(arrayBuffer, displayName);
        if (autoStart && token === currentLoadToken) {
            await startPlayback(true);
        }
    } catch (error) {
        console.error("Falha ao carregar MIDI:", error);
        document.getElementById("status").textContent = `Erro ao carregar ${displayName}.`;
        if (autoStart && autoPlayEnabled && playlist.length > 1) {
            autoAdvanceTimeout = setTimeout(() => playNextInPlaylist(true), 1000);
        }
    }
}

async function loadMidiFromFileObject(file, autoStart = false) {
    const token = ++currentLoadToken;
    stopPlaybackState(`Carregando ${file.name}...`, false);
    disposeAudioNodes();

    try {
        const arrayBuffer = await file.arrayBuffer();
        if (token !== currentLoadToken) return;

        await processMidiFile(arrayBuffer, file.name);
        if (autoStart && token === currentLoadToken) {
            await startPlayback(true);
        }
    } catch (error) {
        console.error("Erro ao processar arquivo local:", error);
        document.getElementById("status").textContent = `Erro ao carregar ${file.name}.`;
    }
}

async function handleFolderUpload(event) {
    const files = Array.from(event.target.files || []);
    const midiFiles = files
        .filter(f => /\.(mid|midi)$/i.test(f.name))
        .sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name));

    if (!midiFiles.length) {
        document.getElementById("status").textContent = "Nenhum arquivo .mid/.midi encontrado na pasta.";
        return;
    }

    playlist = midiFiles.map(file => ({
        name: file.webkitRelativePath || file.name,
        file
    }));
    currentPlaylistIndex = 0;

    const midiListContainer = document.getElementById('midiListContainer');
    const categoryContainer = document.getElementById('categoryContainer');
    categoryContainer.innerHTML = '';
    midiListContainer.innerHTML = '';

    playlist.forEach((item, idx) => {
        const el = document.createElement('div');
        el.className = 'midi-list-item';
        el.textContent = item.name;
        el.addEventListener('click', () => {
            playPlaylistIndex(idx, true);
        });
        midiListContainer.appendChild(el);
    });

    updatePlaylistUI();
    await playPlaylistIndex(0, autoPlayEnabled);
}

async function processMidiFile(arrayBuffer, fileName = "Arquivo MIDI") {
    midiData = new Midi(arrayBuffer);
    midiDuration = midiData.duration;

    const trackList = document.getElementById("trackList");
    trackList.innerHTML = "<h3>🎚️ Faixas:</h3>";

    midiData.tracks.forEach((track, i) => {
        const name = track.name || `Faixa ${i + 1}`;
        const instrumentName = track.instrument?.name || "Desconhecido";
        const trackDiv = document.createElement('div');
        trackDiv.className = 'track-control';
        trackDiv.innerHTML = `
            <div class="track-name-section">
                <label>
                    <input type="checkbox" data-track="${i}" checked>
                    <strong>${name}</strong> (${instrumentName})
                </label>
            </div>
            <div class="track-volume-section">
                <label>
                    Volume: <span id="volLabel${i}">0</span> dB
                    <input type="range" data-volume-track="${i}" min="-60" max="6" value="0">
                </label>
            </div>
        `;
        trackList.appendChild(trackDiv);
    });

    trackList.querySelectorAll('input[type="checkbox"]').forEach(cb => {
        cb.addEventListener("change", restartPlayback);
    });

    const loopStartSlider = document.getElementById("loopStartSlider");
    const loopEndSlider = document.getElementById("loopEndSlider");
    const durationEffective = midiDuration / playbackRate;

    loopStartSlider.max = durationEffective;
    loopEndSlider.max = durationEffective;
    loopEndSlider.value = durationEffective;

    loopStartTime = 0;
    loopEndTime = durationEffective;
    document.getElementById("loopStartValue").textContent = loopStartTime.toFixed(2);
    document.getElementById("loopEndValue").textContent = loopEndTime.toFixed(2);

    updateLoopMarkers();
    document.getElementById("status").textContent = `${fileName} carregado com sucesso!`;
}

// --- Navegação e Compositores ---
function getCurrentCategory(path) {
    if (!path) return midiDatabase[""];
    const parts = path.split('/').filter(Boolean);
    let current = midiDatabase[""];

    for (const part of parts) {
        if (current?.categories?.includes(part) && midiDatabase[part]) {
            current = midiDatabase[part];
        } else {
            return midiDatabase[""];
        }
    }
    return current;
}

function renderMidiListItems(items) {
    const midiListContainer = document.getElementById('midiListContainer');
    midiListContainer.innerHTML = '';

    playlist = items.map(m => ({ name: m.name, path: m.path }));
    currentPlaylistIndex = -1;
    updatePlaylistUI();

    playlist.forEach((midi, idx) => {
        const midiElement = document.createElement('div');
        midiElement.className = 'midi-list-item';
        midiElement.textContent = midi.name;
        midiElement.addEventListener('click', () => {
            currentPlaylistIndex = idx;
            updatePlaylistUI();
            highlightPlaylistIndex(idx);
            loadMidiFile(midi.path, midi.name, true);
        });
        midiListContainer.appendChild(midiElement);
    });
}

async function showComposerSummary(composerKey) {
    const composerData = midiDatabase[composerKey];
    const summaryBox = document.getElementById('composerSummaryBox');
    const nameElement = document.getElementById('summaryComposerName');
    const textElement = document.getElementById('summaryComposerText');
    const closeButton = document.getElementById('closeSummaryBox');
    const midiListContainer = document.getElementById('midiListContainer');

    if (!composerData) {
        summaryBox.style.display = 'none';
        return;
    }

    nameElement.textContent = composerData.name || composerKey;

    if (composerData.resumePath) {
        textElement.textContent = "Carregando resumo...";
        try {
            const response = await fetch(composerData.resumePath);
            textElement.textContent = response.ok ? await response.text() : "Resumo não disponível.";
        } catch (_) {
            textElement.textContent = "Erro ao carregar o resumo.";
        }
    } else {
        textElement.textContent = "Resumo não disponível.";
    }

    if (composerData.midis?.length) {
        renderMidiListItems(composerData.midis);
    } else {
        playlist = [];
        currentPlaylistIndex = -1;
        updatePlaylistUI();
        midiListContainer.innerHTML = '<div class="empty-state">Nenhuma música disponível para este compositor.</div>';
    }

    summaryBox.style.display = 'block';
    closeButton.onclick = () => {
        summaryBox.style.display = 'none';
    };
}

function loadMidiList(path = "") {
    currentPath = path;
    const categoryContainer = document.getElementById('categoryContainer');
    const midiListContainer = document.getElementById('midiListContainer');
    const summaryBox = document.getElementById('composerSummaryBox');

    categoryContainer.innerHTML = '';
    midiListContainer.innerHTML = '';
    summaryBox.style.display = 'none';

    const currentCategory = getCurrentCategory(path);

    if (currentCategory?.categories) {
        currentCategory.categories.forEach(categoryName => {
            const categoryElement = document.createElement('div');
            categoryElement.className = 'category-item';
            categoryElement.textContent = midiDatabase[categoryName]?.name || categoryName;

            if (path === "Compositores" && midiDatabase[categoryName]?.resumePath) {
                categoryElement.addEventListener('click', () => showComposerSummary(categoryName));
            } else {
                categoryElement.addEventListener('click', () => {
                    loadMidiList(path ? `${path}/${categoryName}` : categoryName);
                });
            }
            categoryContainer.appendChild(categoryElement);
        });
    }

    if (currentCategory?.midis && !(path.startsWith("Compositores") && path !== "Compositores")) {
        renderMidiListItems(currentCategory.midis);
    } else {
        // Permite tocar toda a pasta atual (incluindo subcategorias) com o botão Tocar Pasta
        const parts = path.split('/').filter(Boolean);
        const lastKey = parts[parts.length - 1] || "";
        const recursiveItems = collectCategoryMidisRecursive(lastKey);
        playlist = recursiveItems;
        currentPlaylistIndex = -1;
        updatePlaylistUI();
    }

    updateBreadcrumb();
}

function updateBreadcrumb() {
    const breadcrumb = document.getElementById('breadcrumb');
    breadcrumb.innerHTML = '';

    const rootItem = document.createElement('span');
    rootItem.className = 'breadcrumb-item root';
    rootItem.textContent = 'Todos os MIDIs';
    rootItem.addEventListener('click', () => loadMidiList(""));
    breadcrumb.appendChild(rootItem);

    if (!currentPath) return;

    const parts = currentPath.split('/').filter(Boolean);
    let accumulatedPath = "";

    parts.forEach(part => {
        accumulatedPath = accumulatedPath ? `${accumulatedPath}/${part}` : part;

        const sep = document.createElement('span');
        sep.className = 'breadcrumb-separator';
        sep.textContent = '›';
        breadcrumb.appendChild(sep);

        const item = document.createElement('span');
        item.className = 'breadcrumb-item';
        item.textContent = midiDatabase[part]?.name || part;
        item.addEventListener('click', () => loadMidiList(accumulatedPath));
        breadcrumb.appendChild(item);
    });
}

function filterMidiList() {
    const searchTerm = document.getElementById("midiSearch").value.toLowerCase().trim();
    const items = document.querySelectorAll('#midiListContainer .midi-list-item');
    items.forEach(item => {
        item.style.display = item.textContent.toLowerCase().includes(searchTerm) ? '' : 'none';
    });
}

function handleSearch() {
    const query = document.getElementById('midiSearch').value.toLowerCase().trim();
    if (!query) {
        loadMidiList(currentPath);
        return;
    }

    const results = [];
    const visited = new Set();

    function searchCat(catObj) {
        if (!catObj) return;
        catObj.midis?.forEach(midi => {
            if (midi.name.toLowerCase().includes(query) && !visited.has(midi.path)) {
                results.push(midi);
                visited.add(midi.path);
            }
        });
        catObj.categories?.forEach(catName => {
            if (midiDatabase[catName]) searchCat(midiDatabase[catName]);
        });
    }

    searchCat(midiDatabase[""]);
    document.getElementById('categoryContainer').innerHTML = '';
    renderMidiListItems(results);
    document.getElementById('status').textContent = `Encontrados ${results.length} resultados para "${query}".`;
}

// --- Inicialização e Event Listeners ---
document.addEventListener('DOMContentLoaded', () => {
    loadMidiList();

    document.getElementById('btnSearch')?.addEventListener('click', handleSearch);
    document.getElementById('midiSearch')?.addEventListener('input', filterMidiList);
    document.getElementById('midiSearch')?.addEventListener('keypress', e => {
        if (e.key === "Enter") handleSearch();
    });

    document.getElementById('midiFile')?.addEventListener('change', async e => {
        const file = e.target.files?.[0];
        if (!file) return;
        playlist = [{ name: file.name, file }];
        currentPlaylistIndex = 0;
        updatePlaylistUI();
        await loadMidiFromFileObject(file, autoPlayEnabled);
    });

    document.getElementById('midiFolder')?.addEventListener('change', handleFolderUpload);

    document.getElementById('btnPlayFolder')?.addEventListener('click', async () => {
        const parts = currentPath.split('/').filter(Boolean);
        const lastKey = parts[parts.length - 1] || "";
        const items = collectCategoryMidisRecursive(lastKey);
        if (!items.length) {
            document.getElementById("status").textContent = "Nenhum MIDI nesta pasta para tocar.";
            return;
        }
        renderMidiListItems(items);
        await playPlaylistIndex(0, true);
    });

    document.getElementById('btnPrev')?.addEventListener('click', () => playPrevInPlaylist(true));
    document.getElementById('btnNext')?.addEventListener('click', () => playNextInPlaylist(true));

    document.getElementById('autoPlayToggle')?.addEventListener('change', e => {
        autoPlayEnabled = e.target.checked;
    });

    document.getElementById('repeatFolderToggle')?.addEventListener('change', e => {
        repeatFolderEnabled = e.target.checked;
    });

    document.getElementById('btnPlay')?.addEventListener('click', async () => {
        if (!midiData && playlist.length > 0) {
            await playPlaylistIndex(Math.max(0, currentPlaylistIndex), true);
            return;
        }
        const resuming = Tone.Transport.state === "paused";
        await startPlayback(!resuming);
    });

    document.getElementById('btnPause')?.addEventListener('click', () => {
        if (Tone.Transport.state === "started") {
            Tone.Transport.pause();
            clearInterval(progressInterval);
            isPlaying = false;
            document.getElementById("status").textContent = "Pausado";
        } else if (Tone.Transport.state === "paused") {
            Tone.Transport.start();
            isPlaying = true;
            progressInterval = setInterval(updateProgressBar, 50);
            document.getElementById("status").textContent = "Tocando...";
        }
    });

    document.getElementById('btnStop')?.addEventListener('click', () => {
        stopPlaybackState("Parado", true);
        updateLoopMarkers();
    });

    document.getElementById("sliderSpeed")?.addEventListener("input", e => {
        playbackRate = parseInt(e.target.value, 10) / 100;
        document.getElementById("speedValue").textContent = Math.round(playbackRate * 100);
        if (midiData) {
            const newDurationEffective = midiDuration / playbackRate;
            document.getElementById("loopStartSlider").max = newDurationEffective;
            document.getElementById("loopEndSlider").max = newDurationEffective;
            if (loopEndTime > newDurationEffective) loopEndTime = newDurationEffective;
            if (loopStartTime > loopEndTime) loopStartTime = loopEndTime;
        }
        if (isPlaying) restartPlayback();
        updateLoopMarkers();
    });

    document.getElementById("sliderTranspose")?.addEventListener("input", e => {
        transpose = parseInt(e.target.value, 10);
        document.getElementById("transposeValue").textContent = transpose;
        if (isPlaying) restartPlayback();
    });

    document.addEventListener("input", e => {
        if (e.target.matches('input[data-volume-track]')) {
            const index = parseInt(e.target.dataset.volumeTrack, 10);
            const db = parseInt(e.target.value, 10);
            if (volumeNodes[index]) volumeNodes[index].volume.value = db;
            document.getElementById(`volLabel${index}`).textContent = db;
        } else if (e.target.id === "loopStartSlider") {
            loopStartTime = parseFloat(e.target.value);
            document.getElementById("loopStartValue").textContent = loopStartTime.toFixed(2);
            if (loopEndTime < loopStartTime) loopEndTime = loopStartTime;
            if (isPlaying) restartPlayback();
            updateLoopMarkers();
        } else if (e.target.id === "loopEndSlider") {
            loopEndTime = parseFloat(e.target.value);
            document.getElementById("loopEndValue").textContent = loopEndTime.toFixed(2);
            if (loopStartTime > loopEndTime) loopStartTime = loopEndTime;
            if (isPlaying) restartPlayback();
            updateLoopMarkers();
        }
    });

    document.getElementById("loopToggle")?.addEventListener("change", e => {
        const loopControls = document.getElementById("loopControls");
        if (loopControls) loopControls.style.display = e.target.checked ? "block" : "none";
        updateLoopMarkers();
        if (isPlaying) restartPlayback();
    });

    document.getElementById("progressBar")?.addEventListener("click", e => {
        if (!midiData) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const clickPercent = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const newPosition = (midiDuration / playbackRate) * clickPercent;
        Tone.Transport.seconds = newPosition;
        document.getElementById("progress").style.width = `${clickPercent * 100}%`;
        document.getElementById("progressIndicator").style.left = `${clickPercent * 100}%`;
    });
});