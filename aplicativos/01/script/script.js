// ============================================================
// CONFIGURAÇÃO
// ============================================================
const CONFIG = {
    baseUrl: 'tutorials/',
    indexFile: 'index.json',
    github: {
        owner: 'albertinosesc',
        repo: 'nbmaplicativos.github.oi',
        branch: 'main',
        tutorialsFolder: 'aplicativos/01/script/tutorials'
    }
};

// ============================================================
// ESTADO GLOBAL
// ============================================================
let lessons = [];
let currentFile = null;
let openCategories = new Set(); // Guarda quais pastas "Pai" estão abertas
let searchTerm = '';
let isAdminOpen = false;

window.currentLessonRawText = '';
window.currentLessonTitle = 'Licao';

// ============================================================
// INICIALIZAÇÃO
// ============================================================
document.addEventListener('DOMContentLoaded', async () => {
    setupSidebarControls();
    setupLessonActionButtons();
    renderAdminPanel();
    await loadLessonIndex();
});

function setupSidebarControls() {
    const toggleBtn = document.getElementById('btn-toggle-sidebar');
    const sidebar = document.getElementById('sidebar');
    const adminBtn = document.getElementById('btn-admin-tab');
    const searchInput = document.getElementById('lesson-search');
    const expandAllBtn = document.getElementById('btn-expand-all');
    const collapseAllBtn = document.getElementById('btn-collapse-all');

    if (toggleBtn && sidebar) {
        toggleBtn.onclick = () => sidebar.classList.toggle('collapsed');
    }

    if (adminBtn) {
        adminBtn.onclick = () => toggleAdmin(!isAdminOpen);
    }

    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            searchTerm = e.target.value.trim().toLowerCase();
            renderNavigation();
        });
    }

    if (expandAllBtn) {
        expandAllBtn.onclick = () => {
            getAllCategories().forEach(cat => openCategories.add(cat));
            renderNavigation();
        };
    }

    if (collapseAllBtn) {
        collapseAllBtn.onclick = () => {
            openCategories.clear();
            renderNavigation();
        };
    }
}

function setupLessonActionButtons() {
    const copyBtn = document.getElementById('btn-copy-txt');
    const pdfBtn = document.getElementById('btn-export-pdf');

    if (copyBtn) {
        copyBtn.onclick = () => copiarLicaoTxtOriginal(copyBtn);
    }

    if (pdfBtn) {
        pdfBtn.onclick = () => exportarLicaoAtualPdf();
    }
}

async function copiarLicaoTxtOriginal(btnEl) {
    const rawText = window.currentLessonRawText;
    if (typeof rawText !== 'string' || rawText.length === 0) {
        alert('Nenhum conteúdo .txt carregado para copiar.');
        return;
    }

    let copiou = false;
    try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(rawText);
            copiou = true;
        }
    } catch {
        copiou = false;
    }

    if (!copiou) {
        const tempArea = document.createElement('textarea');
        tempArea.value = rawText;
        tempArea.setAttribute('readonly', '');
        tempArea.style.position = 'fixed';
        tempArea.style.top = '-9999px';
        tempArea.style.left = '-9999px';
        document.body.appendChild(tempArea);
        tempArea.select();
        document.execCommand('copy');
        document.body.removeChild(tempArea);
    }

    if (btnEl) {
        const textoOriginal = btnEl.dataset.originalLabel || btnEl.textContent;
        btnEl.dataset.originalLabel = textoOriginal;
        btnEl.textContent = '✅ .TXT Copiado!';
        setTimeout(() => {
            btnEl.textContent = btnEl.dataset.originalLabel || textoOriginal;
        }, 1600);
    }
}

function exportarLicaoAtualPdf() {
    const article = document.getElementById('lesson-content');
    if (!article || !article.innerHTML.trim()) {
        alert('Nenhuma lição carregada para exportar em PDF.');
        return;
    }

    const titulo = window.currentLessonTitle || currentFile || 'Licao';
    const janelaPdf = window.open('', '_blank', 'width=980,height=740');
    if (!janelaPdf) {
        alert('Permita pop-ups no navegador para gerar o PDF da lição.');
        return;
    }

    const estilosAtuais = [...document.querySelectorAll('link[rel="stylesheet"], style')]
        .map(el => el.outerHTML)
        .join('\n');

    janelaPdf.document.open();
    janelaPdf.document.write(`
        <!DOCTYPE html>
        <html lang="pt-BR">
        <head>
            <meta charset="UTF-8">
            <title>${escapeHtml(titulo)}</title>
            ${estilosAtuais}
            <style>
                body {
                    background: #ffffff !important;
                    color: #000000 !important;
                    margin: 0 !important;
                    padding: 20px !important;
                    -webkit-print-color-adjust: exact !important;
                    print-color-adjust: exact !important;
                }
                .lesson-actions,
                #lesson-actions-bar,
                .sidebar,
                header,
                footer,
                #admin-panel {
                    display: none !important;
                }
                #lesson-content {
                    display: block !important;
                    width: 100% !important;
                    max-width: 100% !important;
                }
                .violao-grid {
                    display: flex !important;
                    flex-wrap: wrap !important;
                    gap: 12px !important;
                }
                .violao-card {
                    break-inside: avoid !important;
                    page-break-inside: avoid !important;
                }
                canvas.violao-canvas {
                    display: block !important;
                    visibility: visible !important;
                }
                @media print {
                    body {
                        padding: 0 !important;
                    }
                }
            </style>
        </head>
        <body></body>
        </html>
    `);
    janelaPdf.document.close();

    // Clona o nó diretamente no contexto da janela de impressão para preservar os <canvas>
    const cloneArticle = janelaPdf.document.importNode(article, true);
    janelaPdf.document.body.appendChild(cloneArticle);

    const origCanvases = [...article.querySelectorAll('canvas')];
    const clonedCanvases = [...cloneArticle.querySelectorAll('canvas')];

    origCanvases.forEach((origCanvas, idx) => {
        const destCanvas = clonedCanvases[idx];
        if (!destCanvas || origCanvas.width === 0 || origCanvas.height === 0) return;

        destCanvas.width = origCanvas.width;
        destCanvas.height = origCanvas.height;

        const rect = origCanvas.getBoundingClientRect();
        if (rect.width > 0) destCanvas.style.width = `${Math.round(rect.width)}px`;
        if (rect.height > 0) destCanvas.style.height = `${Math.round(rect.height)}px`;

        const ctx = destCanvas.getContext('2d');
        if (ctx) {
            ctx.clearRect(0, 0, destCanvas.width, destCanvas.height);
            ctx.drawImage(origCanvas, 0, 0);
        }
    });

    const dispararImpressao = async () => {
        try {
            if (janelaPdf.document.fonts && janelaPdf.document.fonts.ready) {
                await janelaPdf.document.fonts.ready;
            }
        } catch (_) {}

        setTimeout(() => {
            janelaPdf.focus();
            janelaPdf.print();
        }, 500);
    };

    if (janelaPdf.document.readyState === 'complete') {
        dispararImpressao();
    } else {
        janelaPdf.addEventListener('load', dispararImpressao, { once: true });
    }
}

function getLessonCategory(lesson) {
    return (lesson.category || lesson.parent || 'Geral').trim();
}

function getAllCategories() {
    const cats = new Set();
    lessons.forEach(l => cats.add(getLessonCategory(l)));
    return Array.from(cats);
}

async function loadLessonIndex() {
    try {
        const response = await fetch(`${CONFIG.baseUrl}${CONFIG.indexFile}?t=${Date.now()}`);
        if (!response.ok) throw new Error('Não foi possível carregar o índice');
        lessons = await response.json();

        if (lessons.length > 0 && openCategories.size === 0) {
            openCategories.add(getLessonCategory(lessons[0]));
        }

        updateCategoryDatalist();
        renderNavigation();

        if (lessons.length > 0 && !isAdminOpen && !currentFile) {
            loadLesson(lessons[0].file);
        }
    } catch (error) {
        document.getElementById('lesson-content').innerHTML =
            `<div class="error">Erro ao carregar índice: ${error.message}<br>
            Verifique se o arquivo <code>${CONFIG.indexFile}</code> existe em <code>${CONFIG.baseUrl}</code></div>`;
    }
}

function renderNavigation() {
    const nav = document.getElementById('lesson-nav');
    nav.innerHTML = '';

    const groupsMap = new Map();

    lessons.forEach((lesson) => {
        const category = getLessonCategory(lesson);
        const matchesSearch = !searchTerm ||
            lesson.title.toLowerCase().includes(searchTerm) ||
            category.toLowerCase().includes(searchTerm) ||
            lesson.file.toLowerCase().includes(searchTerm);

        if (!matchesSearch) return;

        if (!groupsMap.has(category)) {
            groupsMap.set(category, []);
        }
        groupsMap.get(category).push(lesson);
    });

    if (groupsMap.size === 0) {
        nav.innerHTML = `<p style="padding: 0.8rem; color: #777; font-size: 0.9rem;">Nenhum tópico encontrado.</p>`;
        return;
    }

    const fragment = document.createDocumentFragment();

    groupsMap.forEach((items, categoryName) => {
        const isOpen = Boolean(searchTerm) || openCategories.has(categoryName);

        const groupDiv = document.createElement('div');
        groupDiv.className = `tree-group${isOpen ? ' open' : ''}`;

        const parentBtn = document.createElement('button');
        parentBtn.type = 'button';
        parentBtn.className = 'tree-parent';
        parentBtn.innerHTML = `
            <span class="parent-label">
                <span class="arrow">${isOpen ? '▾' : '▸'}</span>
                <span>${escapeHtml(categoryName)}</span>
            </span>
            <span class="badge-count">${items.length}</span>
        `;

        parentBtn.onclick = () => {
            if (openCategories.has(categoryName)) {
                openCategories.delete(categoryName);
            } else {
                openCategories.add(categoryName);
            }
            renderNavigation();
        };

        const childrenUl = document.createElement('ul');
        childrenUl.className = 'tree-children';

        items.forEach((lesson) => {
            const li = document.createElement('li');
            const childBtn = document.createElement('button');
            childBtn.type = 'button';
            childBtn.className = `tree-child-btn${lesson.file === currentFile ? ' active' : ''}`;
            childBtn.dataset.file = lesson.file;
            childBtn.title = `${lesson.title} (${lesson.file})`;
            childBtn.innerHTML = `
                <span class="tree-child-title">${escapeHtml(lesson.title)}</span>
                <span class="tree-child-file">${escapeHtml(lesson.file)}</span>
            `;
            childBtn.onclick = () => {
                toggleAdmin(false);
                loadLesson(lesson.file);
            };
            li.appendChild(childBtn);
            childrenUl.appendChild(li);
        });

        groupDiv.appendChild(parentBtn);
        groupDiv.appendChild(childrenUl);
        fragment.appendChild(groupDiv);
    });

    nav.appendChild(fragment);
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function toggleAdmin(show) {
    isAdminOpen = show;
    const panel = document.getElementById('admin-panel');
    const content = document.getElementById('lesson-content');
    const actionsBar = document.getElementById('lesson-actions-bar');
    const adminBtn = document.getElementById('btn-admin-tab');

    panel.style.display = show ? 'block' : 'none';
    content.style.display = show ? 'none' : 'block';
    if (actionsBar) actionsBar.style.display = show ? 'none' : 'flex';
    if (adminBtn) adminBtn.classList.toggle('active', show);

    if (show) {
        sincronizarBarraTagsAdmin();
    }
}

async function loadLesson(fileName) {
    currentFile = fileName;
    const content = document.getElementById('lesson-content');
    content.innerHTML = '<p class="loading">Carregando lição...</p>';

    const lessonMeta = lessons.find(l => l.file === fileName);
    window.currentLessonTitle = lessonMeta?.title || fileName.replace(/\.txt$/i, '');

    if (lessonMeta) {
        openCategories.add(getLessonCategory(lessonMeta));
    }
    renderNavigation();

    try {
        const response = await fetch(`${CONFIG.baseUrl}${fileName}?t=${Date.now()}`);
        if (!response.ok) throw new Error('Lição não encontrada');
        const text = await response.text();
        window.currentLessonRawText = text;
        renderLesson(text);
    } catch (error) {
        window.currentLessonRawText = '';
        content.innerHTML = `<div class="error">Erro: ${error.message}</div>`;
    }
}

// ============================================================
// MÓDULO DE ÁUDIO: ANDAMENTO E TONALIDADE SEPARADOS
// ============================================================
function converterUrlGoogleDrive(url) {
    const str = String(url || '').trim();
    const match =
        str.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i) ||
        str.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/i) ||
        str.match(/docs\.google\.com\/uc\?.*id=([a-zA-Z0-9_-]+)/i);

    if (!match) return null;

    const fileId = match[1];
    return {
        fileId,
        directUrl: `https://docs.google.com/uc?export=open&id=${fileId}`,
        previewUrl: `https://drive.google.com/file/d/${fileId}/preview`
    };
}

function obterSoundTouch() {
    const candidatos = [
        window.soundtouch,
        window.SoundTouchJS,
        window.soundtouchjs,
        window
    ].filter(Boolean);

    return candidatos.find((obj) => obj && (obj.SoundTouch || obj.PitchShifter)) || null;
}

function criarMotorTonalidade(audioEl, avisoEl) {
    let ctx = null;
    let sourceNode = null;
    let scriptNode = null;
    let pitchShifter = null;
    let soundTouchEngine = null;
    let semitonsAtual = 0;
    let tempoAtual = 1.0;
    let bloqueado = false;
    let inicializado = false;
    let inicializando = false;

    const desconectarNos = () => {
        try {
            if (scriptNode) {
                scriptNode.disconnect();
                scriptNode.onaudioprocess = null;
            }
        } catch (_) {}
        try {
            if (pitchShifter && typeof pitchShifter.disconnect === 'function') {
                pitchShifter.disconnect();
            }
            if (pitchShifter && typeof pitchShifter.off === 'function') {
                pitchShifter.off();
            }
        } catch (_) {}
        try {
            if (sourceNode) {
                sourceNode.disconnect();
            }
        } catch (_) {}
        scriptNode = null;
        pitchShifter = null;
        sourceNode = null;
        soundTouchEngine = null;
        inicializado = false;
    };

    const configurarPitch = (semitons) => {
        const fator = Math.pow(2, semitons / 12);
        if (pitchShifter) {
            try {
                if ('pitchSemitones' in pitchShifter) pitchShifter.pitchSemitones = semitons;
                if ('pitch' in pitchShifter) pitchShifter.pitch = fator;
                if ('tempo' in pitchShifter) pitchShifter.tempo = 1.0;
            } catch (_) {}
        }
        if (soundTouchEngine) {
            try {
                if ('pitchSemitones' in soundTouchEngine) soundTouchEngine.pitchSemitones = semitons;
                if ('pitch' in soundTouchEngine) soundTouchEngine.pitch = fator;
                if ('tempo' in soundTouchEngine) soundTouchEngine.tempo = 1.0;
            } catch (_) {}
        }
    };

    const prepararGrafoAudio = async (st) => {
        if (inicializado) return true;
        if (bloqueado || inicializando) return false;
        if (!st || (!st.SoundTouch && !st.PitchShifter)) return false;

        inicializando = true;
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) {
                bloqueado = true;
                return false;
            }

            if (!ctx) {
                ctx = new AudioCtx();
            }
            if (ctx.state === 'suspended') {
                await ctx.resume();
            }

            if (!sourceNode) {
                sourceNode = ctx.createMediaElementSource(audioEl);
            }

            const bufferSize = 2048;

            if (typeof st.PitchShifter === 'function') {
                try {
                    pitchShifter = new st.PitchShifter(ctx, sourceNode, bufferSize);
                    if (typeof pitchShifter.connect === 'function') {
                        pitchShifter.connect(ctx.destination);
                        configurarPitch(semitonsAtual);
                        inicializado = true;
                        return true;
                    }
                } catch (_) {
                    pitchShifter = null;
                }
            }

            if (typeof st.SoundTouch === 'function') {
                soundTouchEngine = new st.SoundTouch(ctx.sampleRate);
                configurarPitch(semitonsAtual);

                scriptNode = ctx.createScriptProcessor(bufferSize, 2, 2);
                const interleavedIn = new Float32Array(bufferSize * 2);
                const interleavedOut = new Float32Array(bufferSize * 2);

                scriptNode.onaudioprocess = (event) => {
                    const inL = event.inputBuffer.getChannelData(0);
                    const inR = event.inputBuffer.numberOfChannels > 1
                        ? event.inputBuffer.getChannelData(1)
                        : inL;
                    const outL = event.outputBuffer.getChannelData(0);
                    const outR = event.outputBuffer.numberOfChannels > 1
                        ? event.outputBuffer.getChannelData(1)
                        : outL;

                    if (audioEl.paused || audioEl.ended || semitonsAtual === 0 || !soundTouchEngine) {
                        outL.set(inL);
                        outR.set(inR);
                        return;
                    }

                    try {
                        configurarPitch(semitonsAtual);

                        for (let i = 0; i < bufferSize; i++) {
                            interleavedIn[i * 2] = inL[i];
                            interleavedIn[i * 2 + 1] = inR[i];
                        }

                        soundTouchEngine.inputBuffer.putSamples(interleavedIn, 0, bufferSize);
                        soundTouchEngine.process();
                        const received = soundTouchEngine.outputBuffer.receiveSamples(interleavedOut, bufferSize);

                        for (let i = 0; i < bufferSize; i++) {
                            if (i < received) {
                                outL[i] = interleavedOut[i * 2];
                                outR[i] = interleavedOut[i * 2 + 1];
                            } else {
                                outL[i] = inL[i];
                                outR[i] = inR[i];
                            }
                        }
                    } catch (_) {
                        outL.set(inL);
                        outR.set(inR);
                    }
                };

                sourceNode.connect(scriptNode);
                scriptNode.connect(ctx.destination);
                inicializado = true;
                return true;
            }

            return false;
        } catch (_) {
            bloqueado = true;
            desconectarNos();
            try {
                if (sourceNode && ctx) sourceNode.connect(ctx.destination);
            } catch (__) {}
            return false;
        } finally {
            inicializando = false;
        }
    };

    return {
        async aplicar(semitons, tempoTaxa) {
            semitonsAtual = semitons;
            tempoAtual = tempoTaxa;
            audioEl.playbackRate = tempoTaxa;
            configurarPitch(semitonsAtual);

            if (semitons === 0 && !inicializado) {
                if (avisoEl) avisoEl.textContent = '';
                return;
            }

            const st = obterSoundTouch();
            if (!st || (!st.SoundTouch && !st.PitchShifter)) {
                if (avisoEl && semitons !== 0) {
                    avisoEl.textContent = 'Ajuste de tonalidade indisponível nesta sessão; o controle de andamento segue ativo.';
                }
                return;
            }

            const ok = await prepararGrafoAudio(st);
            if (!ok && semitons !== 0 && avisoEl) {
                avisoEl.textContent = 'Não foi possível alterar a tonalidade em tempo real neste áudio (verifique CORS). O andamento continua funcionando.';
            } else if (avisoEl) {
                avisoEl.textContent = '';
            }
        },
        limpar() {
            desconectarNos();
            try {
                if (ctx && typeof ctx.close === 'function') {
                    ctx.close().catch(() => {});
                }
            } catch (_) {}
            ctx = null;
            bloqueado = false;
        }
    };
}

function renderAudioBlock(innerContent) {
    const limpo = String(innerContent || '').trim();
    if (!limpo) return document.createElement('div');

    const iframeMatch = limpo.match(/<iframe[^>]*\ssrc=["']([^"']+)["'][^>]*>/i);
    const srcIframe = iframeMatch ? iframeMatch[1].trim() : '';
    const driveInfo = !srcIframe ? converterUrlGoogleDrive(limpo) : null;

    const box = document.createElement('div');
    box.className = 'lesson-audio-box player-box';
    box.style.cssText = [
        'font-family: Arial, sans-serif',
        'max-width: 560px',
        'width: 100%',
        'box-sizing: border-box',
        'margin: 12px 0',
        'padding: 12px',
        'border: 1px solid #cbd5e1',
        'border-radius: 8px',
        'background: #ffffff',
        'color: #0f172a'
    ].join('; ');

    const montarIframeFallback = (urlEmbed, mensagem) => {
        box.replaceChildren();
        const iframe = document.createElement('iframe');
        iframe.src = urlEmbed;
        iframe.width = '100%';
        iframe.height = '60';
        iframe.frameBorder = '0';
        iframe.allow = 'autoplay';
        iframe.allowFullscreen = true;
        iframe.style.cssText = 'display: block; border: 0; border-radius: 4px;';

        const aviso = document.createElement('div');
        aviso.style.cssText = 'margin-top: 6px; font-size: 11px; color: #64748b;';
        aviso.textContent = mensagem;

        box.append(iframe, aviso);
    };

    if (srcIframe) {
        montarIframeFallback(
            srcIframe,
            'Player externo (iframe): para controlar andamento e tonalidade, use a URL direta do áudio entre [AUDIO] e [/AUDIO].'
        );
        return box;
    }

    const urlFinal = driveInfo ? driveInfo.directUrl : limpo;
    const isMesmaOrigem = (() => {
        try {
            return new URL(urlFinal, window.location.href).origin === window.location.origin;
        } catch (_) {
            return false;
        }
    })();

    const audio = document.createElement('audio');
    audio.controls = true;
    audio.preload = 'metadata';
    audio.style.width = '100%';
    if (isMesmaOrigem || /archive\.org/i.test(urlFinal)) {
        audio.crossOrigin = 'anonymous';
    }
    audio.src = urlFinal;

    const estiloGrupo = 'margin-top: 10px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap;';
    const estiloBtn = 'padding: 6px 10px; cursor: pointer; border-radius: 6px; border: 1px solid #cbd5e1; background: #f8fafc; color: #0f172a; font-size: 12px;';

    const linhaAndamento = document.createElement('div');
    linhaAndamento.className = 'controles-velocidade';
    linhaAndamento.style.cssText = estiloGrupo;

    const btnLento = document.createElement('button');
    btnLento.type = 'button';
    btnLento.textContent = '- Velocidade';
    btnLento.style.cssText = estiloBtn;

    const btnNormalVel = document.createElement('button');
    btnNormalVel.type = 'button';
    btnNormalVel.textContent = '1.0x (Normal)';
    btnNormalVel.style.cssText = estiloBtn;

    const btnRapido = document.createElement('button');
    btnRapido.type = 'button';
    btnRapido.textContent = '+ Velocidade';
    btnRapido.style.cssText = estiloBtn;

    const spanVel = document.createElement('span');
    spanVel.style.fontSize = '13px';
    spanVel.appendChild(document.createTextNode('Andamento: '));
    const indicadorVel = document.createElement('strong');
    indicadorVel.textContent = '1.00x';
    spanVel.appendChild(indicadorVel);

    linhaAndamento.append(btnLento, btnNormalVel, btnRapido, spanVel);

    const linhaTom = document.createElement('div');
    linhaTom.className = 'controles-tonalidade';
    linhaTom.style.cssText = estiloGrupo;

    const btnTomMenos = document.createElement('button');
    btnTomMenos.type = 'button';
    btnTomMenos.textContent = '-1 Tom';
    btnTomMenos.style.cssText = estiloBtn;

    const btnTomZero = document.createElement('button');
    btnTomZero.type = 'button';
    btnTomZero.textContent = 'Original (0)';
    btnTomZero.style.cssText = estiloBtn;

    const btnTomMais = document.createElement('button');
    btnTomMais.type = 'button';
    btnTomMais.textContent = '+1 Tom';
    btnTomMais.style.cssText = estiloBtn;

    const spanTom = document.createElement('span');
    spanTom.style.fontSize = '13px';
    spanTom.appendChild(document.createTextNode('Tonalidade: '));
    const indicadorTom = document.createElement('strong');
    indicadorTom.textContent = '0 st';
    spanTom.appendChild(indicadorTom);

    linhaTom.append(btnTomMenos, btnTomZero, btnTomMais, spanTom);

    const avisoStatus = document.createElement('div');
    avisoStatus.style.cssText = 'margin-top: 6px; font-size: 11px; color: #64748b;';

    const motorTom = criarMotorTonalidade(audio, avisoStatus);

    let taxaAtual = 1.0;
    let semitonsAtual = 0;
    const passoVel = 0.05;
    const minVel = 0.5;
    const maxVel = 2.0;
    const minTom = -12;
    const maxTom = 12;

    const formatarSemitons = (st) => (st > 0 ? `+${st} st` : `${st} st`);

    const aplicarParametros = () => {
        taxaAtual = Math.min(maxVel, Math.max(minVel, Number(Number(taxaAtual).toFixed(2))));
        semitonsAtual = Math.min(maxTom, Math.max(minTom, Math.round(semitonsAtual)));

        indicadorVel.textContent = `${taxaAtual.toFixed(2)}x`;
        indicadorTom.textContent = formatarSemitons(semitonsAtual);

        motorTom.aplicar(semitonsAtual, taxaAtual);
    };

    btnLento.addEventListener('click', () => {
        taxaAtual -= passoVel;
        aplicarParametros();
    });

    btnRapido.addEventListener('click', () => {
        taxaAtual += passoVel;
        aplicarParametros();
    });

    btnNormalVel.addEventListener('click', () => {
        taxaAtual = 1.0;
        aplicarParametros();
    });

    btnTomMenos.addEventListener('click', () => {
        semitonsAtual -= 1;
        aplicarParametros();
    });

    btnTomMais.addEventListener('click', () => {
        semitonsAtual += 1;
        aplicarParametros();
    });

    btnTomZero.addEventListener('click', () => {
        semitonsAtual = 0;
        aplicarParametros();
    });

    audio.addEventListener('play', () => {
        aplicarParametros();
    });

    if (driveInfo) {
        audio.addEventListener('error', () => {
            motorTom.limpar();
            montarIframeFallback(
                driveInfo.previewUrl,
                'Reproduzindo via player do Google Drive (o Drive não permite stream direto nem ajuste de velocidade/tom por aqui).'
            );
        }, { once: true });
    }

    box.append(audio, linhaAndamento, linhaTom, avisoStatus);
    return box;
}

function renderAudioBlock(innerContent) {
    const limpo = String(innerContent || '').trim();
    if (!limpo) return document.createElement('div');

    const iframeMatch = limpo.match(/<iframe[^>]*\ssrc=["']([^"']+)["'][^>]*>/i);
    const srcIframe = iframeMatch ? iframeMatch[1].trim() : '';
    const driveInfo = !srcIframe ? converterUrlGoogleDrive(limpo) : null;

    const box = document.createElement('div');
    box.className = 'lesson-audio-box player-box';
    box.style.cssText = [
        'font-family: Arial, sans-serif',
        'max-width: 560px',
        'width: 100%',
        'box-sizing: border-box',
        'margin: 12px 0',
        'padding: 12px',
        'border: 1px solid #cbd5e1',
        'border-radius: 8px',
        'background: #ffffff',
        'color: #0f172a'
    ].join('; ');

    const montarIframeFallback = (urlEmbed, mensagem) => {
        box.replaceChildren();
        const iframe = document.createElement('iframe');
        iframe.src = urlEmbed;
        iframe.width = '100%';
        iframe.height = '60';
        iframe.frameBorder = '0';
        iframe.allow = 'autoplay';
        iframe.allowFullscreen = true;
        iframe.style.cssText = 'display: block; border: 0; border-radius: 4px;';

        const aviso = document.createElement('div');
        aviso.style.cssText = 'margin-top: 6px; font-size: 11px; color: #64748b;';
        aviso.textContent = mensagem;

        box.append(iframe, aviso);
    };

    if (srcIframe) {
        montarIframeFallback(
            srcIframe,
            'Player externo (iframe): para controlar andamento e tonalidade, use a URL direta do áudio entre [AUDIO] e [/AUDIO].'
        );
        return box;
    }

    const urlFinal = driveInfo ? driveInfo.directUrl : limpo;
    const isMesmaOrigem = (() => {
        try {
            return new URL(urlFinal, window.location.href).origin === window.location.origin;
        } catch (_) {
            return false;
        }
    })();

    const audio = document.createElement('audio');
    audio.controls = true;
    audio.preload = 'metadata';
    audio.style.width = '100%';
    if (isMesmaOrigem || /archive\.org/i.test(urlFinal)) {
        audio.crossOrigin = 'anonymous';
    }
    audio.src = urlFinal;

    const estiloGrupo = 'margin-top: 10px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap;';
    const estiloBtn = 'padding: 6px 10px; cursor: pointer; border-radius: 6px; border: 1px solid #cbd5e1; background: #f8fafc; color: #0f172a; font-size: 12px;';

    // --- Controle 1: Andamento (velocidade) ---
    const linhaAndamento = document.createElement('div');
    linhaAndamento.className = 'controles-velocidade';
    linhaAndamento.style.cssText = estiloGrupo;

    const btnLento = document.createElement('button');
    btnLento.type = 'button';
    btnLento.textContent = '- Velocidade';
    btnLento.style.cssText = estiloBtn;

    const btnNormalVel = document.createElement('button');
    btnNormalVel.type = 'button';
    btnNormalVel.textContent = '1.0x (Normal)';
    btnNormalVel.style.cssText = estiloBtn;

    const btnRapido = document.createElement('button');
    btnRapido.type = 'button';
    btnRapido.textContent = '+ Velocidade';
    btnRapido.style.cssText = estiloBtn;

    const spanVel = document.createElement('span');
    spanVel.style.fontSize = '13px';
    spanVel.appendChild(document.createTextNode('Andamento: '));
    const indicadorVel = document.createElement('strong');
    indicadorVel.textContent = '1.00x';
    spanVel.appendChild(indicadorVel);

    linhaAndamento.append(btnLento, btnNormalVel, btnRapido, spanVel);

    // --- Controle 2: Tonalidade (semitons) ---
    const linhaTom = document.createElement('div');
    linhaTom.className = 'controles-tonalidade';
    linhaTom.style.cssText = estiloGrupo;

    const btnTomMenos = document.createElement('button');
    btnTomMenos.type = 'button';
    btnTomMenos.textContent = '-1 Tom';
    btnTomMenos.style.cssText = estiloBtn;

    const btnTomZero = document.createElement('button');
    btnTomZero.type = 'button';
    btnTomZero.textContent = 'Original (0)';
    btnTomZero.style.cssText = estiloBtn;

    const btnTomMais = document.createElement('button');
    btnTomMais.type = 'button';
    btnTomMais.textContent = '+1 Tom';
    btnTomMais.style.cssText = estiloBtn;

    const spanTom = document.createElement('span');
    spanTom.style.fontSize = '13px';
    spanTom.appendChild(document.createTextNode('Tonalidade: '));
    const indicadorTom = document.createElement('strong');
    indicadorTom.textContent = '0 st';
    spanTom.appendChild(indicadorTom);

    linhaTom.append(btnTomMenos, btnTomZero, btnTomMais, spanTom);

    const avisoStatus = document.createElement('div');
    avisoStatus.style.cssText = 'margin-top: 6px; font-size: 11px; color: #64748b;';

    const motorTom = criarMotorTonalidade(audio, avisoStatus);

    let taxaAtual = 1.0;
    let semitonsAtual = 0;
    const passoVel = 0.05;
    const minVel = 0.5;
    const maxVel = 2.0;
    const minTom = -12;
    const maxTom = 12;

    const formatarSemitons = (st) => (st > 0 ? `+${st} st` : `${st} st`);

    const aplicarParametros = () => {
        taxaAtual = Math.min(maxVel, Math.max(minVel, Number(Number(taxaAtual).toFixed(2))));
        semitonsAtual = Math.min(maxTom, Math.max(minTom, Math.round(semitonsAtual)));

        indicadorVel.textContent = `${taxaAtual.toFixed(2)}x`;
        indicadorTom.textContent = formatarSemitons(semitonsAtual);

        motorTom.aplicar(semitonsAtual, taxaAtual);
    };

    btnLento.addEventListener('click', () => {
        taxaAtual -= passoVel;
        aplicarParametros();
    });

    btnRapido.addEventListener('click', () => {
        taxaAtual += passoVel;
        aplicarParametros();
    });

    btnNormalVel.addEventListener('click', () => {
        taxaAtual = 1.0;
        aplicarParametros();
    });

    btnTomMenos.addEventListener('click', () => {
        semitonsAtual -= 1;
        aplicarParametros();
    });

    btnTomMais.addEventListener('click', () => {
        semitonsAtual += 1;
        aplicarParametros();
    });

    btnTomZero.addEventListener('click', () => {
        semitonsAtual = 0;
        aplicarParametros();
    });

    audio.addEventListener('play', () => {
        aplicarParametros();
    });

    if (driveInfo) {
        audio.addEventListener('error', () => {
            motorTom.limpar();
            montarIframeFallback(
                driveInfo.previewUrl,
                'Reproduzindo via player do Google Drive (o Drive não permite stream direto nem ajuste de velocidade/tom por aqui).'
            );
        }, { once: true });
    }

    box.append(audio, linhaAndamento, linhaTom, avisoStatus);
    return box;
}

// ============================================================
// ORQUESTRADOR DE RENDERIZAÇÃO DE BLOCOS
// ============================================================
function renderLesson(text) {
    if (typeof text === 'string') {
        window.currentLessonRawText = text;
    }

    if (window.AbcModule && typeof window.AbcModule.resetPlayback === 'function') {
        window.AbcModule.resetPlayback();
    }

    const content = document.getElementById('lesson-content');
    renderLessonIntoContainer(text, content, 'lesson-abc');
}

function renderLessonIntoContainer(text, container, idPrefix = 'abc') {
    if (!container) return;
    container.innerHTML = '';

    const codeBlocks = [];
    // 1. Protege qualquer trecho dentro de <code>...</code> ou <pre>...</pre>
    const protectedText = String(text || '').replace(
        /<(code|pre)(\b[^>]*)>([\s\S]*?)<\/\1>/gi,
        (fullMatch) => {
            const token = `@@CODEBLOCK_${codeBlocks.length}@@`;
            codeBlocks.push(fullMatch);
            return token;
        }
    );

    const restoreCodeBlocks = (str) =>
        String(str || '').replace(/@@CODEBLOCK_(\d+)@@/g, (_, idx) => codeBlocks[Number(idx)] ?? '');

    const tokenRegex = /\[(ABC|CIFRA(?:\s+[^\]]*)?|MD|LINK|VIDEO|VIOLAO|AUDIO|IMAGEM(?:\s+[^\]]*)?|PDF(?:\s+[^\]]*)?)\]([\s\S]*?)\[\/(ABC|CIFRA|MD|LINK|VIDEO|VIOLAO|AUDIO|IMAGEM|PDF)\]/gi;
    let lastIndex = 0;
    let match;
    let abcCounter = 0;

    while ((match = tokenRegex.exec(protectedText)) !== null) {
        const textBefore = restoreCodeBlocks(protectedText.substring(lastIndex, match.index));
        if (textBefore.trim()) {
            container.appendChild(parseText(textBefore));
        }

        const rawTag = match[1].trim();
        const tagType = rawTag.split(/\s+/)[0].toUpperCase();
        const innerContent = restoreCodeBlocks(match[2]);

        if (tagType === 'ABC' && window.AbcModule) {
            container.appendChild(window.AbcModule.render(innerContent, `${idPrefix}-${abcCounter++}`));
        } else if (tagType === 'CIFRA' && window.CifraModule) {
            container.appendChild(window.CifraModule.render(innerContent, match[0]));
        } else if (tagType === 'MD' && window.MarkdownModule) {
            container.appendChild(window.MarkdownModule.render(innerContent));
        } else if (tagType === 'LINK' && window.LinksModule) {
            container.appendChild(window.LinksModule.render(innerContent));
        } else if (tagType === 'AUDIO') {
            container.appendChild(renderAudioBlock(innerContent));
        } else if (tagType === 'IMAGEM' && window.ImagemModule) {
            container.appendChild(window.ImagemModule.render(innerContent, match[0]));
        } else if (tagType === 'PDF' && window.PdfModule) {
            container.appendChild(window.PdfModule.render(innerContent, match[0]));
        } else if (tagType === 'VIDEO' && window.VideoModule) {
            container.appendChild(window.VideoModule.render(innerContent));
        } else if (tagType === 'VIOLAO' && window.ViolaoModule) {
            container.appendChild(window.ViolaoModule.render(innerContent));
        } else {
            container.appendChild(parseText(innerContent));
        }

        lastIndex = match.index + match[0].length;
    }

    const textAfter = restoreCodeBlocks(protectedText.substring(lastIndex));
    if (textAfter.trim()) {
        container.appendChild(parseText(textAfter));
    }
}

function parseText(text) {
    const container = document.createElement('div');
    container.className = 'text-content';
    container.innerHTML = text;
    return container;
}

// ============================================================
// ABA ADMIN — SALVAR .TXT E ATUALIZAR index.json NO GITHUB
// ============================================================
const TOKEN_STORAGE_KEY = 'abc_github_pat';

function normalizeTxtFilename(rawInput) {
    const cleaned = String(rawInput || '')
        .trim()
        .replace(/^\/+|\/+$/g, '')
        .replace(/\.txt$/i, '');
    return cleaned ? `${cleaned}.txt` : '';
}

function formatIndexJson(entries) {
    if (!Array.isArray(entries) || entries.length === 0) {
        return '[\n]\n';
    }
    const lines = entries.map((item) => {
        const obj = {
            category: String(item.category || item.parent || 'Geral'),
            title: String(item.title || ''),
            file: String(item.file || '')
        };
        return `    ${JSON.stringify(obj)}`;
    });
    return `[\n${lines.join(',\n')}\n]\n`;
}

function updateCategoryDatalist() {
    const datalist = document.getElementById('category-suggestions');
    if (!datalist) return;
    datalist.innerHTML = '';
    getAllCategories().forEach(cat => {
        const opt = document.createElement('option');
        opt.value = cat;
        datalist.appendChild(opt);
    });
}

let adminPreviewTimer = null;

function renderAdminPanel() {
    const panel = document.getElementById('admin-panel');
    const savedToken = sessionStorage.getItem(TOKEN_STORAGE_KEY) || '';

    panel.innerHTML = `
        <h2>🛠️ Painel Admin — Lições no GitHub</h2>
        <p>Salva arquivos <code>.txt</code> diretamente em <code>${CONFIG.github.tutorialsFolder}/</code> e atualiza o <code>index.json</code>.</p>

        <div class="admin-grid">
            <div class="admin-field">
                <label for="gh-owner">Usuário / Organização GitHub</label>
                <input id="gh-owner" type="text" value="${CONFIG.github.owner}" />
            </div>
            <div class="admin-field">
                <label for="gh-repo">Nome do Repositório</label>
                <input id="gh-repo" type="text" value="${CONFIG.github.repo}" />
            </div>
            <div class="admin-field">
                <label for="gh-branch">Branch</label>
                <input id="gh-branch" type="text" value="${CONFIG.github.branch}" />
            </div>
        </div>

        <div class="admin-field">
            <label for="gh-token">GitHub Personal Access Token (permissão Contents: Read & Write)</label>
            <input id="gh-token" type="password" placeholder="ghp_... ou github_pat_..." value="${savedToken}" />
        </div>

        <div class="admin-grid">
            <div class="admin-field">
                <label for="lesson-category">Categoria</label>
                <input id="lesson-category" list="category-suggestions" type="text" placeholder="Ex: Dinâmica ou Propriedades do Som" />
                <datalist id="category-suggestions"></datalist>
            </div>
            <div class="admin-field">
                <label for="lesson-title">Título do Tópico </label>
                <input id="lesson-title" type="text" placeholder="Ex: Intensidade (p, mf, f)" />
            </div>
            <div class="admin-field">
                <label for="lesson-filename">Nome do arquivo </label>
                <div class="filename-input-wrap">
                    <input id="lesson-filename" type="text" placeholder="Ex: 04-dinamica" />
                    <span class="filename-ext-badge">.txt</span>
                </div>
            </div>
        </div>

        <div class="admin-workspace">
            <div class="admin-editor-col">
                <div class="admin-field">
                    <label for="lesson-body">Conteúdo da Lição (.txt)</label>
                    <div id="admin-tag-toolbar" class="admin-tag-toolbar"></div>
                    <textarea id="lesson-body" placeholder="<h2>Nova Lição</h2>\n<p>Texto explicativo...</p>\n\n[ABC]\nX:1\nT:Exemplo\nM:4/4\nL:1/4\nK:C\nCDEF|GABC|\n%%play\n[/ABC]\n\n[CIFRA]\n[C]Exemplo de [G]cifra\n[/CIFRA]"></textarea>
                </div>
            </div>

            <div class="admin-preview-col">
                <div class="admin-preview-header">
                    <span>👁️ Pré-visualização em Tempo Real</span>
                    <button type="button" id="btn-refresh-preview" class="btn-mini-preview">↻ Atualizar agora</button>
                </div>
                <div id="admin-live-preview" class="admin-live-preview">
                    <p class="admin-preview-empty">Digite no editor ao lado para visualizar todas as tags antes de salvar.</p>
                </div>
            </div>
        </div>

        <label class="admin-checkbox">
            <input id="update-index-json" type="checkbox" checked />
            Atualizar também o arquivo <code>tutorials/index.json</code>
        </label>

        <div class="admin-actions">
            <button type="button" id="btn-save-lesson">💾 Salvar no GitHub</button>
            <button type="button" id="btn-load-existing">📂 Carregar lição existente para editar</button>
        </div>

        <div id="admin-status"></div>
    `;

    const bodyTextarea = document.getElementById('lesson-body');
    const toolbarEl = document.getElementById('admin-tag-toolbar');
    const refreshBtn = document.getElementById('btn-refresh-preview');

    if (bodyTextarea && toolbarEl) {
        montarBarraTagsAdmin(bodyTextarea, toolbarEl);
    }

    bodyTextarea.addEventListener('input', () => {
        window.currentLessonRawText = bodyTextarea.value;
        scheduleAdminPreview();
    });

    if (refreshBtn) {
        refreshBtn.onclick = () => renderAdminLivePreview();
    }

    document.getElementById('btn-save-lesson').onclick = handleSaveToGithub;
    document.getElementById('btn-load-existing').onclick = handleLoadExistingLesson;

    renderAdminLivePreview();
}

function scheduleAdminPreview() {
    if (adminPreviewTimer) {
        clearTimeout(adminPreviewTimer);
    }
    adminPreviewTimer = setTimeout(() => {
        renderAdminLivePreview();
    }, 150);
}

function renderAdminLivePreview() {
    const textarea = document.getElementById('lesson-body');
    const previewEl = document.getElementById('admin-live-preview');
    if (!textarea || !previewEl) return;

    const text = textarea.value || '';
    if (!text.trim()) {
        previewEl.innerHTML = '<p class="admin-preview-empty">Digite no editor ao lado para visualizar todas as tags antes de salvar.</p>';
        return;
    }

    renderLessonIntoContainer(text, previewEl, 'admin-abc');
}

function setAdminStatus(message, isError = false) {
    const statusEl = document.getElementById('admin-status');
    statusEl.className = `admin-status ${isError ? 'err' : 'ok'}`;
    statusEl.textContent = message;
}

function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

function base64ToUtf8(base64) {
    const clean = base64.replace(/\n/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
}

async function ghRequest(endpoint, token, method = 'GET', body = null) {
    const url = `https://api.github.com${endpoint}`;
    const options = {
        method,
        headers: {
            'Authorization': `Bearer ${token}`,
            'Accept': 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28'
        }
    };

    if (body) {
        options.headers['Content-Type'] = 'application/json';
        options.body = JSON.stringify(body);
    }

    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
        throw new Error(data.message || `Erro HTTP ${res.status} na API do GitHub`);
    }

    return data;
}

async function getFileIfExists(owner, repo, path, branch, token) {
    try {
        return await ghRequest(
            `/repos/${owner}/${repo}/contents/${path}?ref=${encodeURIComponent(branch)}`,
            token,
            'GET'
        );
    } catch (err) {
        if (err.message.includes('404') || err.message.toLowerCase().includes('not found')) {
            return null;
        }
        throw err;
    }
}

async function upsertFile(owner, repo, path, contentStr, commitMessage, branch, token) {
    const existing = await getFileIfExists(owner, repo, path, branch, token);
    const payload = {
        message: commitMessage,
        content: utf8ToBase64(contentStr),
        branch
    };

    if (existing && existing.sha) {
        payload.sha = existing.sha;
    }

    return await ghRequest(
        `/repos/${owner}/${repo}/contents/${path}`,
        token,
        'PUT',
        payload
    );
}

async function handleLoadExistingLesson() {
    const rawFile = document.getElementById('lesson-filename').value;
    const fileName = normalizeTxtFilename(rawFile);
    if (!fileName) {
        setAdminStatus('Digite o nome do arquivo (ex: 01-introducao) para carregar.', true);
        return;
    }

    const foundMeta = lessons.find(item => item.file === fileName);

    try {
        const res = await fetch(`${CONFIG.baseUrl}${fileName}?t=${Date.now()}`);
        if (!res.ok) throw new Error('Arquivo não encontrado em tutorials/');
        const text = await res.text();

        window.currentLessonRawText = text;
        if (foundMeta) {
            window.currentLessonTitle = foundMeta.title;
        }

        document.getElementById('lesson-filename').value = fileName.replace(/\.txt$/i, '');
        if (foundMeta) {
            document.getElementById('lesson-category').value = getLessonCategory(foundMeta);
            document.getElementById('lesson-title').value = foundMeta.title;
        }
        document.getElementById('lesson-body').value = text;
        renderAdminLivePreview();
        setAdminStatus(`Lição "${fileName}" carregada no editor.`);
    } catch (err) {
        setAdminStatus(`Erro ao carregar lição: ${err.message}`, true);
    }
}

async function handleSaveToGithub() {
    const owner = document.getElementById('gh-owner').value.trim();
    const repo = document.getElementById('gh-repo').value.trim();
    const branch = document.getElementById('gh-branch').value.trim() || 'main';
    const token = document.getElementById('gh-token').value.trim();
    const category = document.getElementById('lesson-category').value.trim() || 'Geral';
    const title = document.getElementById('lesson-title').value.trim();
    const rawFileName = document.getElementById('lesson-filename').value;
    const fileName = normalizeTxtFilename(rawFileName);
    const bodyText = document.getElementById('lesson-body').value;
    const shouldUpdateIndex = document.getElementById('update-index-json').checked;

    if (!owner || !repo) {
        setAdminStatus('Preencha corretamente o usuário e o nome do repositório do GitHub.', true);
        return;
    }
    if (!token) {
        setAdminStatus('Informe um Personal Access Token do GitHub para salvar.', true);
        return;
    }
    if (!fileName) {
        setAdminStatus('Informe o nome do arquivo (ex: 04-dinamica).', true);
        return;
    }
    if (shouldUpdateIndex && !title) {
        setAdminStatus('Informe o título do tópico para atualizar o index.json.', true);
        return;
    }

    sessionStorage.setItem(TOKEN_STORAGE_KEY, token);

    const folder = CONFIG.github.tutorialsFolder.replace(/^\/|\/$/g, '');
    const txtPath = `${folder}/${fileName}`;
    const indexPath = `${folder}/${CONFIG.indexFile}`;

    try {
        setAdminStatus('Enviando arquivo .txt para o GitHub...');

        await upsertFile(
            owner,
            repo,
            txtPath,
            bodyText,
            `feat(tutorials): salva lição ${fileName}`,
            branch,
            token
        );

        if (shouldUpdateIndex) {
            setAdminStatus(`Arquivo ${fileName} salvo! Atualizando ${CONFIG.indexFile}...`);

            const existingIndexFile = await getFileIfExists(owner, repo, indexPath, branch, token);
            let currentIndex = [];

            if (existingIndexFile && existingIndexFile.content) {
                currentIndex = JSON.parse(base64ToUtf8(existingIndexFile.content));
            } else if (Array.isArray(lessons)) {
                currentIndex = [...lessons];
            }

            const existingIdx = currentIndex.findIndex(item => item.file === fileName);
            const newEntry = { category, title, file: fileName };

            if (existingIdx >= 0) {
                currentIndex[existingIdx] = newEntry;
            } else {
                currentIndex.push(newEntry);
            }

            const formattedJson = formatIndexJson(currentIndex);

            await upsertFile(
                owner,
                repo,
                indexPath,
                formattedJson,
                `chore(tutorials): atualiza index.json com ${fileName}`,
                branch,
                token
            );
        }

        window.currentLessonRawText = bodyText;
        if (title) {
            window.currentLessonTitle = title;
        }

        openCategories.add(category);
        await loadLessonIndex();
        setAdminStatus(
            `Sucesso! "${txtPath}" salvo na categoria "${category}"` +
            (shouldUpdateIndex ? ` e "${indexPath}" atualizado.` : '.')
        );
    } catch (err) {
        console.error(err);
        setAdminStatus(`Falha ao salvar no GitHub: ${err.message}`, true);
    }
}

// ============================================================
// BARRA DE ATALHOS DE TAGS NO EDITOR DO ADMIN
// ============================================================
const TAGS_EDITOR_ADMIN = [
    {
        label: '📝 MD',
        title: 'Inserir bloco Markdown',
        insert: '[MD]\n### Título da seção\n\nTexto em **negrito** ou *itálico*.\n[/MD]\n',
        wrapSelection: true
    },
    {
        label: '🎬 Vídeo',
        title: 'Inserir bloco de vídeo',
        insert: '[VIDEO]\nhttps://www.youtube.com/watch?v=\n[/VIDEO]\n',
        wrapSelection: false
    },
    {
        label: '🔊 Áudio',
        title: 'Inserir bloco de áudio com controle de andamento e tonalidade',
        insert: '[AUDIO]\nhttps://archive.org/download/24105_202611/24105.mp3\n[/AUDIO]\n',
        wrapSelection: false
    },
    {
        label: '🎼 ABC',
        title: 'Inserir partitura ABC',
        insert: '[ABC]\nX:1\nT:Título\nM:4/4\nL:1/4\nK:C\nC D E F |\n[/ABC]\n',
        wrapSelection: true
    },
    {
        label: '🎸 Cifra',
        title: 'Inserir cifra com acordes entre colchetes',
        insert: '[CIFRA]\n[TITULO]Nome da Música[/TITULO]\n[C]Exemplo de letra com [G]acorde\n[/CIFRA]\n',
        wrapSelection: true
    },
    {
        label: '🪕 Violão',
        title: 'Inserir diagramas de violão',
        insert: '[VIOLAO]\nC, Am, F, G7\n[/VIOLAO]\n',
        wrapSelection: true
    },
    {
        label: '🖼️ Imagem',
        title: 'Inserir bloco de imagem',
        insert: '[IMAGEM]\nminha-foto.jpg\nLegenda da imagem\n[/IMAGEM]\n',
        wrapSelection: true
    },
    {
        label: '📄 PDF',
        title: 'Inserir bloco de PDF',
        insert: '[PDF]\n1.pdf\nMaterial em PDF\n[/PDF]\n',
        wrapSelection: true
    },
    {
        label: '📑 Índice',
        title: 'Inserir índice com âncoras',
        insert: '<div class="info-box" id="indice-licao">\n    <strong>Índice:</strong>\n    <ul>\n        <li><a href="#secao-1">Seção 1</a></li>\n        <li><a href="#secao-2">Seção 2</a></li>\n    </ul>\n</div>\n\n<h3 id="secao-1">Seção 1</h3>\n',
        wrapSelection: false
    }
];

function inserirTagNoTextarea(textarea, tagConfig) {
    if (!textarea) return;

    const start = typeof textarea.selectionStart === 'number' ? textarea.selectionStart : textarea.value.length;
    const end = typeof textarea.selectionEnd === 'number' ? textarea.selectionEnd : textarea.value.length;
    const textoAtual = textarea.value;
    const selecionado = textoAtual.slice(start, end);

    let textoInserido = tagConfig.insert;

    if (tagConfig.wrapSelection && selecionado.trim()) {
        const matchTags = tagConfig.insert.match(/^(\[[A-Z0-9_]+[^\]]*\])([\s\S]*?)(\[\/[A-Z0-9_]+\])(\n?)$/i);
        if (matchTags) {
            const abre = matchTags[1];
            const fecha = matchTags[3];
            const quebraFinal = matchTags[4] || '';
            textoInserido = `${abre}\n${selecionado}\n${fecha}${quebraFinal}`;
        }
    }

    textarea.value = textoAtual.slice(0, start) + textoInserido + textoAtual.slice(end);

    const novaPosicao = start + textoInserido.length;
    textarea.focus();
    textarea.setSelectionRange(novaPosicao, novaPosicao);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

function montarBarraTagsAdmin(textarea, toolbarContainer) {
    if (!textarea || !toolbarContainer) return;
    if (toolbarContainer.dataset.initialized === 'true') return;

    toolbarContainer.innerHTML = '';

    TAGS_EDITOR_ADMIN.forEach((cfg) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'admin-tag-btn';
        btn.title = cfg.title;
        btn.textContent = cfg.label;
        btn.onclick = () => inserirTagNoTextarea(textarea, cfg);
        toolbarContainer.appendChild(btn);
    });

    toolbarContainer.dataset.initialized = 'true';
}

function encontrarTextareaEditorAdmin() {
    const candidatos = [
        '#lesson-body',
        '#adminLessonContent',
        '#lessonContent',
        '#editorTextarea',
        '#admin-editor-textarea'
    ];

    for (const seletor of candidatos) {
        const el = document.querySelector(seletor);
        if (el && el.tagName === 'TEXTAREA') {
            return el;
        }
    }
    return null;
}

function obterOuCriarContainerBarraAdmin(textarea) {
    if (!textarea) return null;

    let toolbar = document.getElementById('admin-tag-toolbar');
    if (!toolbar && textarea.parentElement) {
        toolbar = document.createElement('div');
        toolbar.id = 'admin-tag-toolbar';
        toolbar.className = 'admin-tag-toolbar';
        textarea.parentElement.insertBefore(toolbar, textarea);
    }
    return toolbar;
}

function sincronizarBarraTagsAdmin() {
    const textarea = encontrarTextareaEditorAdmin();
    if (!textarea) return;

    const toolbar = obterOuCriarContainerBarraAdmin(textarea);
    if (!toolbar) return;

    montarBarraTagsAdmin(textarea, toolbar);
}

// ============================================================
// RENDERIZADOR DE CONTEÚDO COM [IMAGEM] E [PDF]
// ============================================================
function renderizarConteudoComMidia(rawText, container, renderTextoFallbackFn) {
    if (!container) return;
    container.innerHTML = '';

    const texto = String(rawText || '');
    const regexBlocos = /\[(IMAGEM|PDF)([^\]]*)\]([\s\S]*?)\[\/\1\]/gi;

    let ultimoIndice = 0;
    let match;

    const flushTexto = (trecho) => {
        if (!trecho || !trecho.trim()) return;

        if (typeof renderTextoFallbackFn === 'function') {
            const resultado = renderTextoFallbackFn(trecho);
            if (resultado instanceof Node) {
                container.appendChild(resultado);
            } else if (typeof resultado === 'string') {
                const wrapper = document.createElement('div');
                wrapper.className = 'lesson-text-block';
                wrapper.innerHTML = resultado;
                container.appendChild(wrapper);
            }
            return;
        }

        if (window.MarkdownModule && typeof window.MarkdownModule.render === 'function') {
            const mdNode = window.MarkdownModule.render(trecho);
            if (mdNode instanceof Node) {
                container.appendChild(mdNode);
                return;
            }
        }

        const p = document.createElement('div');
        p.className = 'lesson-text-block';
        p.style.whiteSpace = 'pre-wrap';
        p.textContent = trecho;
        container.appendChild(p);
    };

    while ((match = regexBlocos.exec(texto)) !== null) {
        if (match.index > ultimoIndice) {
            flushTexto(texto.slice(ultimoIndice, match.index));
        }

        const tagNome = String(match[1] || '').toUpperCase();
        const fullTag = match[0];
        const innerContent = match[3] || '';

        if (tagNome === 'IMAGEM' && window.ImagemModule && typeof window.ImagemModule.render === 'function') {
            container.appendChild(window.ImagemModule.render(innerContent, fullTag));
        } else if (tagNome === 'PDF' && window.PdfModule && typeof window.PdfModule.render === 'function') {
            container.appendChild(window.PdfModule.render(innerContent, fullTag));
        } else {
            flushTexto(fullTag);
        }

        ultimoIndice = match.index + fullTag.length;
    }

    if (ultimoIndice < texto.length) {
        flushTexto(texto.slice(ultimoIndice));
    }
}

document.addEventListener('click', (e) => {
    const link = e.target.closest('a[href^="#"]');
    if (!link) return;

    const rawHash = link.getAttribute('href') || '';
    const targetId = rawHash.slice(1).trim();
    if (!targetId) return;

    const escopo = link.closest('#admin-live-preview, #lesson-content') || document;
    const alvo =
        escopo.querySelector(`[id="${CSS.escape(targetId)}"]`) ||
        document.getElementById(targetId);

    if (alvo) {
        e.preventDefault();
        alvo.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
});
