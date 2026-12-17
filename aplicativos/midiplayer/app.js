// ============================================================
// Configuração
// ============================================================
const GITHUB_OWNER = "albertinosesc";
const GITHUB_REPO = "nbmaplicativos.github.oi";
const GITHUB_BRANCH = "main";
const MIDI_FOLDER = "aplicativos/01/leitor-midi/mid";

const API_URL = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${MIDI_FOLDER}`;
const RAW_BASE = `https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}/${GITHUB_BRANCH}/${MIDI_FOLDER}`;

// Caminho absoluto para a pasta de samples do app antigo (onde os arquivos existem)
const SAMPLES_BASE = "/nbmaplicativos.github.oi/aplicativos/midiplayer/sons";

// ============================================================
// Estado
// ============================================================
let midiFiles = [];
let midiData = null;
let samplers = {};
let volumeNodes = {};
let progressInterval = null;
let transpose = 0;
let playbackRate = 1;
let isPlaying = false;
let loopStartTime = 0;
let loopEndTime = 0;
let midiDuration = 0;
let scheduled = [];

// false = usa samples reais (som bonito, igual ao app antigo)
// true  = usa síntese (osciladores) — sempre funciona, som feio
const USE_SYNTH_FALLBACK = false;

// Mapeamento de bateria (canal 9)
const DRUM_MAPPING = {
    36: ["C1", "kick.wav"],
    38: ["D1", "snare.wav"],
    42: ["F#1", "hihat.wav"],
    46: ["A#1", "openhat.wav"],
    49: ["C#2", "crash.wav"]
};

// ============================================================
// Lista de arquivos MIDI (API GitHub)
// ============================================================
async function loadMidiFileList() {
    const searchStatus = document.getElementById("searchStatus");
    searchStatus.textContent = "Buscando lista de arquivos...";
    searchStatus.className = "status";

    try {
        const response = await fetch(API_URL);
        if (!response.ok) throw new Error(`HTTP ${response.status} — ${response.statusText}`);
        const items = await response.json();

        midiFiles = items
            .filter(item => item.type === "file" && /\.(mid|midi)$/i.test(item.name))
            .map(item => ({
                name: item.name.replace(/\.(mid|midi)$/i, ""),
                fullName: item.name,
                path: item.path,
                download_url: item.download_url || `${RAW_BASE}/${encodeURIComponent(item.name)}`
            }))
            .sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true }));

        searchStatus.textContent = `${midiFiles.length} arquivos encontrados. Digite o nome ou número.`;
        searchStatus.className = "status success";
    } catch (error) {
        console.error("Erro ao carregar lista:", error);
        searchStatus.textContent = `Falha ao obter lista: ${error.message}`;
        searchStatus.className = "status error";
    }
}

// ============================================================
// Busca e sugestões
// ============================================================
function normalize(str) {
    return str.toLowerCase().normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]/g, "");
}

function showSuggestions(query) {
    const box = document.getElementById("searchSuggestions");
    box.innerHTML = "";
    if (!query || query.length < 1) return;

    const q = normalize(query);
    const matches = midiFiles
        .filter(f => normalize(f.name).includes(q))
        .slice(0, 12);

    if (matches.length === 0) return;

    matches.forEach(file => {
        const el = document.createElement("span");
        el.className = "suggestion";
        el.textContent = file.name;
        el.addEventListener("click", () => {
            document.getElementById("searchInput").value = file.name;
            box.innerHTML = "";
            loadMidiFromUrl(file);
        });
        box.appendChild(el);
    });
}

function handleSearch() {
    const input = document.getElementById("searchInput");
    const query = input.value.trim();
    if (!query) return;

    const q = normalize(query);
    let match = midiFiles.find(f => normalize(f.name) === q);
    if (!match) match = midiFiles.find(f => normalize(f.name).startsWith(q));
    if (!match) match = midiFiles.find(f => normalize(f.name).includes(q));

    if (match) {
        loadMidiFromUrl(match);
    } else {
        const searchStatus = document.getElementById("searchStatus");
        searchStatus.textContent = `Nenhum arquivo encontrado para "${query}".`;
        searchStatus.className = "status error";
    }
}

// ============================================================
// Carregamento (URL e arquivo local)
// ============================================================
async function loadMidiFromUrl(file) {
    const statusEl = document.getElementById("status");
    statusEl.textContent = `Carregando "${file.fullName}"...`;
    resetPlayer();

    try {
        const response = await fetch(file.download_url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const arrayBuffer = await response.arrayBuffer();
        await processMidiArrayBuffer(arrayBuffer, file.name);
    } catch (error) {
        console.error("Erro ao carregar MIDI:", error);
        statusEl.textContent = `Erro ao carregar "${file.fullName}": ${error.message}`;
        midiData = null;
    }
}

async function handleLocalUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    const uploadStatus = document.getElementById("uploadStatus");
    uploadStatus.textContent = `Carregando ${file.name}...`;
    uploadStatus.className = "status";

    const statusEl = document.getElementById("status");
    statusEl.textContent = `Carregando ${file.name}...`;
    resetPlayer();

    try {
        const arrayBuffer = await file.arrayBuffer();
        const cleanName = file.name.replace(/\.(mid|midi)$/i, "");
        await processMidiArrayBuffer(arrayBuffer, cleanName);

        uploadStatus.textContent = `"${file.name}" carregado!`;
        uploadStatus.className = "status success";
        document.getElementById("searchStatus").textContent = "";
    } catch (error) {
        console.error("Erro ao carregar arquivo local:", error);
        uploadStatus.textContent = `Erro: ${error.message}`;
        uploadStatus.className = "status error";
        statusEl.textContent = `Erro ao carregar ${file.name}: ${error.message}`;
    }
}

async function processMidiArrayBuffer(arrayBuffer, displayName) {
    midiData = new Midi(arrayBuffer);
    midiDuration = midiData.duration;

    document.getElementById("playerCard").style.display = "block";

    buildTrackUI();
    setupLoopSliders();
    updateLoopMarkers();

    document.getElementById("progress").style.width = "0%";
    document.getElementById("progressIndicator").style.left = "0%";

    // Pré-carrega samplers (para o som sair na hora)
    await prepareSamplers();

    document.getElementById("status").textContent =
        `Pronto: "${displayName}" — clique em Tocar.`;

    document.getElementById("searchStatus").textContent = `"${displayName}" carregado!`;
    document.getElementById("searchStatus").className = "status success";
}

function resetPlayer() {
    Tone.Transport.stop();
    Tone.Transport.cancel();
    clearInterval(progressInterval);
    isPlaying = false;

    Object.values(samplers).forEach(s => {
        try { s.dispose(); } catch (e) {}
    });
    samplers = {};
    volumeNodes = {};
    scheduled = [];
}

// ============================================================
// UI de faixas
// ============================================================
function buildTrackUI() {
    const trackList = document.getElementById("trackList");
    trackList.innerHTML = "<h2>🎚️ Faixas</h2>";

    midiData.tracks.forEach((track, i) => {
        if (track.notes.length === 0) return;

        const name = track.name || `Faixa ${i + 1}`;
        const instrumentName = track.instrument?.name || "Desconhecido";

        const trackDiv = document.createElement("div");
        trackDiv.className = "track-control";
        trackDiv.innerHTML = `
            <div class="track-name-section">
                <label>
                    <input type="checkbox" data-track="${i}" checked>
                    <strong>${name}</strong> (${instrumentName})
                </label>
            </div>
            <div class="track-volume-section">
                <span>Volume:</span>
                <input type="range" data-volume-track="${i}" min="-60" max="6" value="0">
                <span id="volLabel${i}">0</span> dB
            </div>
        `;
        trackList.appendChild(trackDiv);
    });

    trackList.querySelectorAll('input[type="checkbox"]').forEach(cb => {
        cb.addEventListener("change", async () => {
            if (isPlaying) await restartPlayback();
        });
    });

    trackList.querySelectorAll('input[type="range"]').forEach(slider => {
        slider.addEventListener("input", e => {
            const index = parseInt(e.target.dataset.volumeTrack);
            const db = parseInt(e.target.value);
            if (volumeNodes[index]) volumeNodes[index].volume.value = db;
            document.getElementById(`volLabel${index}`).textContent = db;
        });
    });
}

// ============================================================
// Samplers — samples reais (pasta do app antigo)
// ============================================================
function getDrumNoteName(midiNote) {
    return DRUM_MAPPING[midiNote]?.[0] || "C1";
}

function createDrumSynth(index) {
    const synth = new Tone.MembraneSynth({
        pitchDecay: 0.05, octaves: 4,
        oscillator: { type: "sine" },
        envelope: { attack: 0.001, decay: 0.3, sustain: 0, release: 0.1 }
    }).toDestination();
    const vol = new Tone.Volume(0).toDestination();
    synth.connect(vol);
    samplers[index] = synth;
    volumeNodes[index] = vol;
    return synth;
}

function createInstrumentSynth(index) {
    const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "triangle" },
        envelope: { attack: 0.02, decay: 0.15, sustain: 0.3, release: 1.5 }
    }).toDestination();
    const vol = new Tone.Volume(0).toDestination();
    synth.connect(vol);
    samplers[index] = synth;
    volumeNodes[index] = vol;
    return synth;
}

function loadDrumSampler(index) {
    if (samplers[index]) return samplers[index];

    if (USE_SYNTH_FALLBACK) return createDrumSynth(index);

    const urls = {};
    for (const [, [noteName, file]] of Object.entries(DRUM_MAPPING)) {
        urls[noteName] = file;
    }

    const sampler = new Tone.Sampler({
        urls,
        baseUrl: `${SAMPLES_BASE}/bateria/`,
        release: 0.2,
        onload: () => console.log(`🥁 Bateria [${index}] carregada`),
        onerror: (err) => {
            console.error(`🥁 Bateria [${index}] falhou:`, err);
            try { sampler.dispose(); } catch (e) {}
            createDrumSynth(index);
        }
    });
    const vol = new Tone.Volume(0).toDestination();
    sampler.connect(vol);

    samplers[index] = sampler;
    volumeNodes[index] = vol;
    return sampler;
}

function loadSampler(track, index) {
    if (samplers[index]) return samplers[index];

    if (USE_SYNTH_FALLBACK) return createInstrumentSynth(index);

    const urls = {};
    const uniqueNotes = new Set(track.notes.map(n => n.name));
    uniqueNotes.forEach(noteName => {
        // Chave = nome da nota no padrão Tone.js (com #)
        // Valor = nome do arquivo (com s no lugar de #)
        const fileNameNote = noteName.replace("#", "s");
        urls[noteName] = `${fileNameNote}.mp3`;
    });

    const lower = (track.name || "").toLowerCase();
    const baseFolder = lower.includes("guitar") ? "guitarra"
                     : (lower.includes("bass") || lower.includes("baixo")) ? "baixo"
                     : "piano";

    console.log(`🎹 [${index}] Carregando Sampler (${baseFolder}) com ${uniqueNotes.size} notas`);

    const sampler = new Tone.Sampler({
        urls,
        baseUrl: `${SAMPLES_BASE}/${baseFolder}/`,
        release: 1,
        onload: () => console.log(`🎹 [${index}] (${baseFolder}) carregado`),
        onerror: (err) => {
            console.error(`🎹 [${index}] (${baseFolder}) falhou:`, err);
            try { sampler.dispose(); } catch (e) {}
            createInstrumentSynth(index);
        }
    });
    const vol = new Tone.Volume(0).toDestination();
    sampler.connect(vol);

    samplers[index] = sampler;
    volumeNodes[index] = vol;
    return sampler;
}

// ============================================================
// Pré-carregamento dos samplers
// ============================================================
async function prepareSamplers() {
    if (!midiData) return;

    const selectedTracks = Array.from(
        document.querySelectorAll('#trackList input[type="checkbox"]:checked')
    ).map(el => parseInt(el.dataset.track));

    console.log(`🎹 Preparando samplers para ${selectedTracks.length} faixa(s)`);

    selectedTracks.forEach(i => {
        const track = midiData.tracks[i];
        if (!track || track.notes.length === 0) {
            console.log(`🎹 Faixa ${i} vazia, ignorada`);
            return;
        }
        if (track.channel === 9) {
            console.log(`🥁 Faixa ${i} é bateria (canal 9)`);
            loadDrumSampler(i);
        } else {
            console.log(`🎹 Faixa ${i} é instrumento (${track.instrument?.name || "desconhecido"})`);
            loadSampler(track, i);
        }
    });

    try {
        await Tone.loaded();
        console.log("✅ Todos os samples carregados com sucesso");
    } catch (err) {
        console.warn("⚠️ Alguns samples falharam ao carregar:", err);
    }
}

// ============================================================
// Transposição
// ============================================================
function getTransposedNote(note, semitones) {
    if (semitones === 0) return note;
    const noteNames = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
    let [name, octaveStr] = note.split(/(\d+)/);
    let octave = parseInt(octaveStr);
    let index = noteNames.indexOf(name);
    if (index === -1) return note;

    index += semitones;
    while (index < 0) { index += 12; octave--; }
    while (index >= 12) { index -= 12; octave++; }
    return noteNames[index] + octave;
}

// ============================================================
// Agendamento
// ============================================================
async function scheduleTracks() {
    Tone.Transport.cancel();
    scheduled = [];

    const selectedTracks = Array.from(
        document.querySelectorAll('#trackList input[type="checkbox"]:checked')
    ).map(el => parseInt(el.dataset.track));

    const trackSamplers = {};
    selectedTracks.forEach(i => {
        const track = midiData.tracks[i];
        if (!track || track.notes.length === 0) return;
        trackSamplers[i] = track.channel === 9
            ? loadDrumSampler(i)
            : loadSampler(track, i);
    });

    try { await Tone.loaded(); } catch (err) { console.warn("Tone.loaded:", err); }

    selectedTracks.forEach(i => {
        const track = midiData.tracks[i];
        const sampler = trackSamplers[i];
        if (!sampler) return;

        track.notes.forEach(note => {
            const scheduledTime = note.time / playbackRate;
            const id = Tone.Transport.schedule(time => {
                try {
                    let noteName;
                    if (track.channel === 9) {
                        noteName = getDrumNoteName(note.midi);
                    } else {
                        noteName = transpose !== 0
                            ? getTransposedNote(note.name, transpose)
                            : note.name;
                    }
                    sampler.triggerAttackRelease(
                        noteName,
                        note.duration / playbackRate,
                        time,
                        note.velocity
                    );
                } catch (err) {
                    console.warn("Erro ao tocar nota:", err);
                }
            }, scheduledTime);
            scheduled.push(id);
        });
    });

    const loopToggle = document.getElementById("loopToggle");
    Tone.Transport.loop = loopToggle.checked;
    if (loopToggle.checked) {
        Tone.Transport.loopStart = loopStartTime;
        Tone.Transport.loopEnd = loopEndTime;
    } else {
        Tone.Transport.loopStart = 0;
        Tone.Transport.loopEnd = midiDuration / playbackRate;
    }
    Tone.Transport.playbackRate = playbackRate;
}

async function restartPlayback() {
    if (!midiData) return;
    const wasPlaying = Tone.Transport.state === "started";
    const position = Tone.Transport.seconds;

    Tone.Transport.stop();
    Tone.Transport.cancel();
    clearInterval(progressInterval);
    scheduled = [];

    await scheduleTracks();
    Tone.Transport.seconds = position;

    if (wasPlaying) {
        Tone.Transport.start();
        progressInterval = setInterval(updateProgressBar, 50);
    }
}

// ============================================================
// Barra de progresso
// ============================================================
function updateProgressBar() {
    if (!midiData) return;

    const total = Tone.Transport.loop ? Tone.Transport.loopEnd : midiDuration / playbackRate;
    const current = Tone.Transport.seconds;
    const percent = Math.min((current / total) * 100, 100);

    document.getElementById("progress").style.width = `${percent}%`;
    document.getElementById("progressIndicator").style.left = `${percent}%`;

    if (current >= total && !Tone.Transport.loop && Tone.Transport.state !== "stopped") {
        clearInterval(progressInterval);
        document.getElementById("status").textContent = "Reprodução concluída.";
        isPlaying = false;
        Tone.Transport.stop();
        Tone.Transport.cancel();
        Tone.Transport.seconds = 0;
        document.getElementById("progress").style.width = "0%";
        document.getElementById("progressIndicator").style.left = "0%";
    }
}

// ============================================================
// Loop
// ============================================================
function setupLoopSliders() {
    const startSlider = document.getElementById("loopStartSlider");
    const endSlider = document.getElementById("loopEndSlider");
    const durationEffective = midiDuration / playbackRate;

    startSlider.max = durationEffective;
    endSlider.max = durationEffective;
    startSlider.value = 0;
    endSlider.value = durationEffective;

    loopStartTime = 0;
    loopEndTime = durationEffective;

    document.getElementById("loopStartValue").textContent = "0.00";
    document.getElementById("loopEndValue").textContent = durationEffective.toFixed(2);
}

function updateLoopMarkers() {
    const range = document.getElementById("loopRange");
    const loopToggle = document.getElementById("loopToggle");

    if (!midiData || !loopToggle.checked) {
        if (range) range.style.display = "none";
        return;
    }

    const durationEffective = midiDuration / playbackRate;
    if (durationEffective === 0) return;

    if (range) {
        range.style.display = "block";
        const startPercent = (loopStartTime / durationEffective) * 100;
        const endPercent = (loopEndTime / durationEffective) * 100;
        range.style.left = `${startPercent}%`;
        range.style.width = `${endPercent - startPercent}%`;
    }
}

// ============================================================
// Event listeners
// ============================================================
document.addEventListener("DOMContentLoaded", () => {
    loadMidiFileList();

    document.getElementById("btnSearch").addEventListener("click", handleSearch);
    document.getElementById("searchInput").addEventListener("keypress", e => {
        if (e.key === "Enter") handleSearch();
    });
    document.getElementById("searchInput").addEventListener("input", e => {
        showSuggestions(e.target.value);
    });

    document.getElementById("midiFile").addEventListener("change", handleLocalUpload);

    document.getElementById("btnPlay").addEventListener("click", async () => {
        if (!midiData) {
            document.getElementById("status").textContent = "Nenhum MIDI carregado.";
            return;
        }
        try {
            await Tone.start();
            if (Tone.Transport.state === "stopped" || Tone.Transport.seconds === 0) {
                Tone.Transport.seconds = 0;
                await scheduleTracks();
            }
            Tone.Transport.start();
            isPlaying = true;
            document.getElementById("status").textContent = "Tocando...";
            clearInterval(progressInterval);
            progressInterval = setInterval(updateProgressBar, 50);
        } catch (err) {
            console.error("Erro ao iniciar:", err);
            document.getElementById("status").textContent = "Erro ao iniciar reprodução.";
        }
    });

    document.getElementById("btnPause").addEventListener("click", () => {
        if (Tone.Transport.state === "started") {
            Tone.Transport.pause();
            clearInterval(progressInterval);
            document.getElementById("status").textContent = "Pausado";
        } else if (Tone.Transport.state === "paused") {
            Tone.Transport.start();
            progressInterval = setInterval(updateProgressBar, 50);
            document.getElementById("status").textContent = "Tocando...";
        }
    });

    document.getElementById("btnStop").addEventListener("click", () => {
        Tone.Transport.stop();
        Tone.Transport.cancel();
        clearInterval(progressInterval);
        document.getElementById("progress").style.width = "0%";
        document.getElementById("progressIndicator").style.left = "0%";
        document.getElementById("status").textContent = "Parado";
        isPlaying = false;
        updateLoopMarkers();
    });

    document.getElementById("sliderSpeed").addEventListener("input", async e => {
        playbackRate = parseInt(e.target.value) / 100;
        document.getElementById("speedValue").textContent = Math.round(playbackRate * 100);
        if (midiData) {
            const newDuration = midiDuration / playbackRate;
            document.getElementById("loopStartSlider").max = newDuration;
            document.getElementById("loopEndSlider").max = newDuration;
            if (loopEndTime > newDuration) {
                loopEndTime = newDuration;
                document.getElementById("loopEndSlider").value = loopEndTime;
                document.getElementById("loopEndValue").textContent = loopEndTime.toFixed(2);
            }
            if (loopStartTime > loopEndTime) {
                loopStartTime = loopEndTime;
                document.getElementById("loopStartSlider").value = loopStartTime;
                document.getElementById("loopStartValue").textContent = loopStartTime.toFixed(2);
            }
        }
        if (isPlaying) await restartPlayback();
        updateLoopMarkers();
    });

    document.getElementById("sliderTranspose").addEventListener("input", async e => {
        transpose = parseInt(e.target.value);
        document.getElementById("transposeValue").textContent = transpose;
        if (isPlaying) await restartPlayback();
    });

    document.getElementById("loopStartSlider").addEventListener("input", async e => {
        loopStartTime = parseFloat(e.target.value);
        document.getElementById("loopStartValue").textContent = loopStartTime.toFixed(2);
        if (loopEndTime < loopStartTime) {
            loopEndTime = loopStartTime;
            document.getElementById("loopEndSlider").value = loopEndTime;
            document.getElementById("loopEndValue").textContent = loopEndTime.toFixed(2);
        }
        if (isPlaying) await restartPlayback();
        updateLoopMarkers();
    });

    document.getElementById("loopEndSlider").addEventListener("input", async e => {
        loopEndTime = parseFloat(e.target.value);
        document.getElementById("loopEndValue").textContent = loopEndTime.toFixed(2);
        if (loopStartTime > loopEndTime) {
            loopStartTime = loopEndTime;
            document.getElementById("loopStartSlider").value = loopStartTime;
            document.getElementById("loopStartValue").textContent = loopStartTime.toFixed(2);
        }
        if (isPlaying) await restartPlayback();
        updateLoopMarkers();
    });

    document.getElementById("loopToggle").addEventListener("change", async e => {
        document.getElementById("loopControls").style.display = e.target.checked ? "block" : "none";
        updateLoopMarkers();
        if (isPlaying) await restartPlayback();
    });

    document.getElementById("progressBar").addEventListener("click", e => {
        if (!midiData) return;
        const bar = e.currentTarget;
        const clickX = e.clientX - bar.getBoundingClientRect().left;
        const percent = clickX / bar.offsetWidth;
        const newPos = (midiDuration / playbackRate) * percent;

        Tone.Transport.seconds = newPos;
        document.getElementById("progress").style.width = `${percent * 100}%`;
        document.getElementById("progressIndicator").style.left = `${percent * 100}%`;

        if (!isPlaying && Tone.Transport.state !== "started") {
            document.getElementById("status").textContent =
                `Posição ajustada para ${newPos.toFixed(2)}s. Pressione Tocar.`;
        }
    });
});
