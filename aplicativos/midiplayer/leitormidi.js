// leitormidi.js - Modo exclusivo por pasta carregada + síntese sem dependência de MP3s externos

Tone.context.latencyHint = 'playback';

let midiData = null;
let synths = {};
let volumeNodes = {};
let progressInterval = null;
let transpose = 0;
let playbackRate = 1;
let isPlaying = false;
let loopStartTime = 0;
let loopEndTime = 0;
let midiDuration = 0;

let playlist = []; // { name, file }
let currentPlaylistIndex = -1;
let autoPlayEnabled = true;
let repeatFolderEnabled = true;
let isAdvancingTrack = false;
let autoAdvanceTimeout = null;
let currentLoadToken = 0;

function disposeAudioNodes() {
    Object.values(synths).forEach(node => {
        try { node.dispose(); } catch (_) {}
    });
    Object.values(volumeNodes).forEach(node => {
        try { node.dispose(); } catch (_) {}
    });
    synths = {};
    volumeNodes = {};
}

function getOrCreateSynth(track, index) {
    if (synths[index]) return synths[index];

    const vol = new Tone.Volume(0).toDestination();
    let synth;

    if (track.channel === 9) {
        // Percussão sintética simples para canal 9
        synth = new Tone.MembraneSynth({
            pitchDecay: 0.04,
            octaves: 4,
            envelope: { attack: 0.001, decay: 0.15, sustain: 0, release: 0.1 }
        });
    } else {
        synth = new Tone.PolySynth(Tone.Synth, {
            maxPolyphony: 16,
            oscillator: { type: "triangle" },
            envelope: { attack: 0.01, decay: 0.2, sustain: 0.35, release: 0.8 }
        });
    }

    synth.connect(vol);
    synths[index] = synth;
    volumeNodes[index] = vol;
    return synth;
}

function getTransposedNote(note, semitones) {
    if (!semitones) return note;
    const midi = Tone.Frequency(note).toMidi() + semitones;
    return Tone.Frequency(midi, "midi").toNote();
}

function stopPlaybackState(statusText = "Parado", clearTimer = true) {
    if (clearTimer && autoAdvanceTimeout) {
        clearTimeout(autoAdvanceTimeout);
        autoAdvanceTimeout = null;
    }
    Tone.Transport.stop();
    Tone.Transport.cancel();
    clearInterval(progressInterval);
    isPlaying = false;
    isAdvancingTrack = false;

    const bar = document.getElementById("progress");
    const ind = document.getElementById("progressIndicator");
    if (bar) bar.style.width = "0%";
    if (ind) ind.style.left = "0%";
    if (statusText) {
        document.getElementById("status").textContent = statusText;
    }
}

function scheduleTracks() {
    Tone.Transport.cancel();

    const selectedTracks = Array.from(
        document.querySelectorAll('#trackList input[type="checkbox"]:checked')
    ).map(el => parseInt(el.dataset.track, 10));

    for (const i of selectedTracks) {
        const track = midiData.tracks[i];
        if (!track) continue;

        const synth = getOrCreateSynth(track, i);

        track.notes.forEach(note => {
            const scheduledTime = note.time / playbackRate;
            const duration = Math.max(0.03, note.duration / playbackRate);
            const velocity = Math.min(1, Math.max(0.05, note.velocity || 0.7));

            Tone.Transport.schedule(time => {
                try {
                    if (track.channel === 9) {
                        const drumFreq = note.midi === 36 ? "C2" : note.midi === 38 ? "G2" : "D3";
                        synth.triggerAttackRelease(drumFreq, Math.min(duration, 0.15), time, velocity);
                    } else {
                        const noteName = transpose !== 0
                            ? getTransposedNote(note.name, transpose)
                            : note.name;
                        synth.triggerAttackRelease(noteName, duration, time, velocity);
                    }
                } catch (_) {}
            }, scheduledTime);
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

function restartPlayback() {
    if (!midiData) return;
    const wasPlaying = Tone.Transport.state === "started";
    const pos = Tone.Transport.seconds;

    Tone.Transport.stop();
    Tone.Transport.cancel();
    clearInterval(progressInterval);

    scheduleTracks();
    Tone.Transport.seconds = Math.min(pos, midiDuration / playbackRate);

    if (wasPlaying) {
        Tone.Transport.start();
        isPlaying = true;
        progressInterval = setInterval(updateProgressBar, 50);
    }
}

async function startPlayback(fromBeginning = true) {
    if (!midiData) {
        document.getElementById("status").textContent = "Carregue uma pasta ou arquivo MIDI.";
        return;
    }

    await Tone.start();
    scheduleTracks();

    if (fromBeginning) {
        Tone.Transport.seconds = 0;
    }
    Tone.Transport.start();
    isPlaying = true;
    isAdvancingTrack = false;

    const currentName = playlist[currentPlaylistIndex]?.name;
    document.getElementById("status").textContent = currentName
        ? `Tocando: ${currentName}`
        : "Tocando...";

    clearInterval(progressInterval);
    progressInterval = setInterval(updateProgressBar, 50);
}

function updateProgressBar() {
    if (!midiData || isAdvancingTrack) return;

    const totalDuration = Tone.Transport.loop
        ? Tone.Transport.loopEnd
        : midiDuration / playbackRate;
    if (!totalDuration || totalDuration <= 0) return;

    const currentSeconds = Tone.Transport.seconds;
    const percent = Math.min((currentSeconds / totalDuration) * 100, 100);

    document.getElementById("progress").style.width = `${percent}%`;
    document.getElementById("progressIndicator").style.left = `${percent}%`;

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
            document.getElementById("status").textContent = "Concluído. Avançando para o próximo...";
            autoAdvanceTimeout = setTimeout(() => {
                playPlaylistIndex(currentPlaylistIndex + 1, true);
            }, 500);
        } else {
            document.getElementById("status").textContent = "Reprodução concluída.";
            document.getElementById("progress").style.width = "0%";
            document.getElementById("progressIndicator").style.left = "0%";
        }
    }
}

function updateLoopMarkers() {
    const startEl = document.getElementById("loopStartMarker");
    const endEl = document.getElementById("loopEndMarker");
    const rangeEl = document.getElementById("loopRange");
    const loopToggle = document.getElementById("loopToggle");
    const durationEffective = midiDuration / playbackRate;

    if (!startEl || !endEl || !rangeEl) return;
    if (!midiData || durationEffective === 0 || !loopToggle?.checked) {
        startEl.style.display = "none";
        endEl.style.display = "none";
        rangeEl.style.display = "none";
        return;
    }

    startEl.style.display = "block";
    endEl.style.display = "block";
    rangeEl.style.display = "block";

    const s = (loopStartTime / durationEffective) * 100;
    const e = (loopEndTime / durationEffective) * 100;
    startEl.style.left = `${s}%`;
    endEl.style.left = `${e}%`;
    rangeEl.style.left = `${s}%`;
    rangeEl.style.width = `${Math.max(0, e - s)}%`;
}

function updatePlaylistUI() {
    const counter = document.getElementById("playlistCounter");
    if (!counter) return;
    const pos = playlist.length && currentPlaylistIndex >= 0 ? currentPlaylistIndex + 1 : 0;
    counter.textContent = `Fila: ${pos}/${playlist.length}`;
}

function highlightPlaylistIndex(index) {
    const items = document.querySelectorAll('#midiListContainer .midi-list-item');
    items.forEach(el => el.classList.remove('active'));
    if (items[index]) {
        items[index].classList.add('active');
        items[index].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
}

async function playPlaylistIndex(index, autoStart = true) {
    if (!playlist.length) return;

    if (index < 0) index = repeatFolderEnabled ? playlist.length - 1 : 0;
    if (index >= playlist.length) {
        if (!repeatFolderEnabled) {
            stopPlaybackState("Fim da pasta.");
            return;
        }
        index = 0;
    }

    currentPlaylistIndex = index;
    updatePlaylistUI();
    highlightPlaylistIndex(index);

    const item = playlist[index];
    const token = ++currentLoadToken;
    stopPlaybackState(`Carregando ${item.name}...`, false);
    disposeAudioNodes();

    try {
        const arrayBuffer = await item.file.arrayBuffer();
        if (token !== currentLoadToken) return;

        midiData = new Midi(arrayBuffer);
        midiDuration = midiData.duration;
        renderTracksUI();

        if (autoStart && token === currentLoadToken) {
            await startPlayback(true);
        }
    } catch (err) {
        console.error("Erro ao carregar MIDI:", err);
        document.getElementById("status").textContent = `Erro em ${item.name}. Pulando...`;
        if (autoStart && autoPlayEnabled && playlist.length > 1) {
            autoAdvanceTimeout = setTimeout(() => playPlaylistIndex(index + 1, true), 700);
        }
    }
}

function renderTracksUI() {
    const trackList = document.getElementById("trackList");
    trackList.innerHTML = "<h3>🎚️ Faixas:</h3>";

    midiData.tracks.forEach((track, i) => {
        const name = track.name || `Faixa ${i + 1}`;
        const inst = track.instrument?.name || "Synth";
        const div = document.createElement('div');
        div.className = 'track-control';
        div.innerHTML = `
            <label>
                <input type="checkbox" data-track="${i}" checked>
                <strong>${name}</strong> (${inst})
            </label>
            <label>
                Volume: <span id="volLabel${i}">0</span> dB
                <input type="range" data-volume-track="${i}" min="-60" max="6" value="0">
            </label>
        `;
        trackList.appendChild(div);
    });

    trackList.querySelectorAll('input[type="checkbox"]').forEach(cb => {
        cb.addEventListener("change", restartPlayback);
    });

    const durationEffective = midiDuration / playbackRate;
    const startSlider = document.getElementById("loopStartSlider");
    const endSlider = document.getElementById("loopEndSlider");
    startSlider.max = durationEffective;
    endSlider.max = durationEffective;
    endSlider.value = durationEffective;
    loopStartTime = 0;
    loopEndTime = durationEffective;
    document.getElementById("loopStartValue").textContent = "0.00";
    document.getElementById("loopEndValue").textContent = durationEffective.toFixed(2);
    updateLoopMarkers();
}

function renderPlaylistList() {
    const container = document.getElementById("midiListContainer");
    container.innerHTML = "";
    playlist.forEach((item, idx) => {
        const el = document.createElement("div");
        el.className = "midi-list-item";
        el.textContent = item.name;
        el.addEventListener("click", () => playPlaylistIndex(idx, true));
        container.appendChild(el);
    });
}

document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("midiFolder")?.addEventListener("change", async e => {
        const files = Array.from(e.target.files || [])
            .filter(f => /\.(mid|midi)$/i.test(f.name))
            .sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name));

        if (!files.length) {
            document.getElementById("status").textContent = "Nenhum .mid/.midi encontrado na pasta.";
            return;
        }

        playlist = files.map(file => ({ name: file.webkitRelativePath || file.name, file }));
        renderPlaylistList();
        updatePlaylistUI();
        await playPlaylistIndex(0, autoPlayEnabled);
    });

    document.getElementById("midiFile")?.addEventListener("change", async e => {
        const file = e.target.files?.[0];
        if (!file) return;
        playlist = [{ name: file.name, file }];
        renderPlaylistList();
        updatePlaylistUI();
        await playPlaylistIndex(0, autoPlayEnabled);
    });

    document.getElementById("midiSearch")?.addEventListener("input", e => {
        const term = e.target.value.toLowerCase().trim();
        document.querySelectorAll("#midiListContainer .midi-list-item").forEach(el => {
            el.style.display = el.textContent.toLowerCase().includes(term) ? "" : "none";
        });
    });

    document.getElementById("btnPrev")?.addEventListener("click", () => playPlaylistIndex(currentPlaylistIndex - 1, true));
    document.getElementById("btnNext")?.addEventListener("click", () => playPlaylistIndex(currentPlaylistIndex + 1, true));
    document.getElementById("btnPlay")?.addEventListener("click", () => startPlayback(Tone.Transport.state !== "paused"));
    document.getElementById("btnPause")?.addEventListener("click", () => {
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
    document.getElementById("btnStop")?.addEventListener("click", () => stopPlaybackState("Parado", true));

    document.getElementById("autoPlayToggle")?.addEventListener("change", e => { autoPlayEnabled = e.target.checked; });
    document.getElementById("repeatFolderToggle")?.addEventListener("change", e => { repeatFolderEnabled = e.target.checked; });

    document.getElementById("sliderSpeed")?.addEventListener("input", e => {
        playbackRate = parseInt(e.target.value, 10) / 100;
        document.getElementById("speedValue").textContent = Math.round(playbackRate * 100);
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
            const idx = parseInt(e.target.dataset.volumeTrack, 10);
            const db = parseInt(e.target.value, 10);
            if (volumeNodes[idx]) volumeNodes[idx].volume.value = db;
            document.getElementById(`volLabel${idx}`).textContent = db;
        }
    });

    document.getElementById("loopToggle")?.addEventListener("change", e => {
        document.getElementById("loopControls").style.display = e.target.checked ? "block" : "none";
        updateLoopMarkers();
        if (isPlaying) restartPlayback();
    });

    document.getElementById("loopStartSlider")?.addEventListener("input", e => {
        loopStartTime = parseFloat(e.target.value);
        document.getElementById("loopStartValue").textContent = loopStartTime.toFixed(2);
        if (isPlaying) restartPlayback();
        updateLoopMarkers();
    });

    document.getElementById("loopEndSlider")?.addEventListener("input", e => {
        loopEndTime = parseFloat(e.target.value);
        document.getElementById("loopEndValue").textContent = loopEndTime.toFixed(2);
        if (isPlaying) restartPlayback();
        updateLoopMarkers();
    });

    document.getElementById("progressBar")?.addEventListener("click", e => {
        if (!midiData) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        Tone.Transport.seconds = (midiDuration / playbackRate) * pct;
        document.getElementById("progress").style.width = `${pct * 100}%`;
        document.getElementById("progressIndicator").style.left = `${pct * 100}%`;
    });
});
