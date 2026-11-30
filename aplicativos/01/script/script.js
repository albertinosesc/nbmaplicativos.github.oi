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
let openCategories = new Set();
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

    if (copyBtn) copyBtn.onclick = () => copiarLicaoTxtOriginal(copyBtn);
    if (pdfBtn) pdfBtn.onclick = () => exportarLicaoAtualPdf();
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
                body { background: #ffffff !important; color: #000000 !important; margin: 0 !important; padding: 20px !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
                .lesson-actions, #lesson-actions-bar, .sidebar, header, footer, #admin-panel { display: none !important; }
                #lesson-content { display: block !important; width: 100% !important; max-width: 100% !important; }
                .violao-grid { display: flex !important; flex-wrap: wrap !important; gap: 12px !important; }
                .violao-card { break-inside: avoid !important; page-break-inside: avoid !important; }
                canvas.violao-canvas { display: block !important; visibility: visible !important; }
                @media print { body { padding: 0 !important; } }
            </style>
        </head>
        <body></body>
        </html>
    `);
    janelaPdf.document.close();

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

        if (!groupsMap.has(category)) groupsMap.set(category, []);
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
            if (openCategories.has(categoryName)) openCategories.delete(categoryName);
            else openCategories.add(categoryName);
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
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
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

    if (show) sincronizarBarraTagsAdmin();
}

async function loadLesson(fileName) {
    currentFile = fileName;
    const content = document.getElementById('lesson-content');
    content.innerHTML = '<p class="loading">Carregando lição...</p>';

    const lessonMeta = lessons.find(l => l.file === fileName);
    window.currentLessonTitle = lessonMeta?.title || fileName.replace(/\.txt$/i, '');

    if (lessonMeta) openCategories.add(getLessonCategory(lessonMeta));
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
// MÓDULO DE ÁUDIO — SOUNDTOUCHJS 0.1.30 (SEEK E LOOP ESTÁVEIS)
// ============================================================

function criarMotorTonalidade(audioEl, avisoEl, ui = {}) {
    const AC = window.AudioContext || window.webkitAudioContext;
    let ctx = null;
    let buffer = null;
    let shifter = null;
    let carregado = false;
    let carregando = false;
    let tocando = false;
    let semitons = 0;
    let taxa = 1.0;
    let offsetBase = 0;
    let ctxTempoInicial = 0;
    let rafId = null;
    let seekEmAndamento = false;
    let geracaoReproducao = 0;

    // Variáveis de Loop
    let loopInicio = null;
    let loopFim = null;
    let loopAtivo = false;

    const setAviso = (m) => { if (avisoEl) avisoEl.textContent = m || ''; };

    const getCtx = () => {
        if (!ctx) ctx = new AC();
        return ctx;
    };

    const getDuracao = () => (buffer ? buffer.duration : (Number.isFinite(audioEl.duration) ? audioEl.duration : 0));

    const clampTempo = (s) => {
        const dur = getDuracao();
        if (!Number.isFinite(s) || s < 0) return 0;
        if (dur > 0) return Math.min(s, dur);
        return s;
    };

    const posicaoAtual = () => {
        const dur = getDuracao();
        if (!tocando || !ctx) return clampTempo(offsetBase);
        const decorridoCtx = Math.max(0, ctx.currentTime - ctxTempoInicial);
        const pos = offsetBase + decorridoCtx * taxa;
        return dur > 0 ? Math.min(pos, dur) : Math.max(0, pos);
    };

    const fmtTempo = (s) => {
        if (!Number.isFinite(s) || s < 0) s = 0;
        const m = Math.floor(s / 60);
        const r = Math.floor(s % 60);
        return `${m}:${String(r).padStart(2, '0')}`;
    };

    const atualizarUIProgresso = (pos) => {
        const dur = getDuracao();
        const p = clampTempo(pos);
        if (ui.seek && dur > 0) {
            ui.seek.max = String(dur);
            if (!seekEmAndamento) {
                ui.seek.value = String(p);
            }
        }
        if (ui.tempoLabel) {
            ui.tempoLabel.textContent = `${fmtTempo(p)} / ${fmtTempo(dur)}`;
        }
    };

    const atualizarBotaoPlay = () => {
        if (ui.btnPlay) {
            ui.btnPlay.textContent = tocando ? '⏸ Pausar' : '▶ Tocar';
        }
    };

    const destruirShifter = () => {
        try {
            if (shifter) {
                shifter.disconnect();
                if (typeof shifter.off === 'function') shifter.off();
            }
        } catch (_) {}
        shifter = null;
    };

    const pararLoopAnimacao = () => {
        if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
    };

    const pausarInterno = () => {
        geracaoReproducao++;
        if (tocando) {
            offsetBase = posicaoAtual();
        }
        pararLoopAnimacao();
        destruirShifter();
        tocando = false;
        atualizarBotaoPlay();
        atualizarUIProgresso(offsetBase);
    };

    const carregar = async () => {
        if (carregado && buffer) return true;
        if (carregando) {
            while (carregando) {
                await new Promise((r) => setTimeout(r, 30));
            }
            return Boolean(carregado && buffer);
        }

        carregando = true;
        setAviso('Carregando áudio...');
        try {
            const c = getCtx();
            if (c.state === 'suspended') {
                await c.resume();
            }
            const url = audioEl.currentSrc || audioEl.src;
            const resp = await fetch(url, { mode: 'cors', credentials: 'omit' });
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            const ab = await resp.arrayBuffer();
            buffer = await c.decodeAudioData(ab);
            carregado = true;
            setAviso('');
            atualizarUIProgresso(offsetBase);
            return true;
        } catch (err) {
            setAviso(`Erro ao carregar áudio: ${err.message}`);
            return false;
        } finally {
            carregando = false;
        }
    };

    const aplicarParametrosShifter = () => {
        if (!shifter) return;
        try {
            shifter.pitchSemitones = semitons;
            shifter.tempo = taxa;
            shifter.rate = 1.0;
        } catch (_) {}
    };

    const criarSubBuffer = (c, origemBuffer, inicioSegundos) => {
        if (!origemBuffer) return null;
        const sr = origemBuffer.sampleRate;
        const frameInicial = Math.max(0, Math.min(Math.floor(inicioSegundos * sr), origemBuffer.length - 1));
        const totalFrames = origemBuffer.length - frameInicial;
        if (totalFrames <= 0) return null;

        const sub = c.createBuffer(origemBuffer.numberOfChannels, totalFrames, sr);
        for (let ch = 0; ch < origemBuffer.numberOfChannels; ch++) {
            const dadosOrig = origemBuffer.getChannelData(ch);
            sub.getChannelData(ch).set(dadosOrig.subarray(frameInicial));
        }
        return sub;
    };

    const iniciarReproducaoEm = async (segundos) => {
        const ok = await carregar();
        if (!ok || !buffer) return;

        const minhaGeracao = ++geracaoReproducao;
        const c = getCtx();
        if (c.state === 'suspended') {
            await c.resume();
        }
        if (minhaGeracao !== geracaoReproducao) return;

        pararLoopAnimacao();
        destruirShifter();

        const dur = getDuracao();
        let alvo = clampTempo(segundos);
        if (dur > 0 && alvo >= dur - 0.05) {
            alvo = 0;
        }

        const ST = window.soundtouch;
        if (!ST || typeof ST.PitchShifter !== 'function') {
            setAviso('soundtouchjs não carregou.');
            tocando = false;
            atualizarBotaoPlay();
            return;
        }

        const bufferTrecho = alvo > 0 ? criarSubBuffer(c, buffer, alvo) : buffer;
        if (!bufferTrecho) return;

        shifter = new ST.PitchShifter(c, bufferTrecho, 4096, () => {
            if (minhaGeracao !== geracaoReproducao || !tocando) return;
            const posFim = posicaoAtual();
            if (loopAtivo && loopInicio !== null && loopFim !== null && loopFim > loopInicio && posFim >= loopFim - 0.1) {
                iniciarReproducaoEm(loopInicio);
                return;
            }
            pausarInterno();
            offsetBase = 0;
            atualizarUIProgresso(0);
        });

        aplicarParametrosShifter();
        shifter.connect(c.destination);

        offsetBase = alvo;
        ctxTempoInicial = c.currentTime;
        tocando = true;
        atualizarBotaoPlay();
        atualizarUIProgresso(offsetBase);

        const tick = () => {
            if (minhaGeracao !== geracaoReproducao || !tocando) return;
            const pos = posicaoAtual();
            const d = getDuracao();

            if (
                loopAtivo &&
                loopInicio !== null &&
                loopFim !== null &&
                loopFim > loopInicio &&
                pos >= loopFim
            ) {
                iniciarReproducaoEm(loopInicio);
                return;
            }

            atualizarUIProgresso(pos);

            if (d > 0 && pos >= d - 0.02) {
                pausarInterno();
                offsetBase = 0;
                atualizarUIProgresso(0);
                return;
            }

            rafId = requestAnimationFrame(tick);
        };

        rafId = requestAnimationFrame(tick);
    };

    return {
        async play() {
            if (tocando) return;
            let inicio = offsetBase;
            if (loopAtivo && loopInicio !== null && loopFim !== null && loopFim > loopInicio) {
                if (inicio < loopInicio || inicio >= loopFim) {
                    inicio = loopInicio;
                }
            }
            await iniciarReproducaoEm(inicio);
        },

        pause() {
            pausarInterno();
        },

        stop() {
            geracaoReproducao++;
            pararLoopAnimacao();
            destruirShifter();
            tocando = false;
            offsetBase = 0;
            atualizarBotaoPlay();
            atualizarUIProgresso(0);
        },

        async seekTo(pos) {
            const ok = await carregar();
            if (!ok) return;

            const alvo = clampTempo(pos);
            const estavaTocando = tocando;

            geracaoReproducao++;
            pararLoopAnimacao();
            destruirShifter();
            tocando = false;
            offsetBase = alvo;
            atualizarBotaoPlay();
            atualizarUIProgresso(alvo);

            if (estavaTocando) {
                await new Promise((r) => setTimeout(r, 15));
                await iniciarReproducaoEm(alvo);
            }
        },

        setArrastando(ativo) {
            seekEmAndamento = Boolean(ativo);
        },

        setTempo(t) {
            if (tocando) {
                offsetBase = posicaoAtual();
                ctxTempoInicial = getCtx().currentTime;
            }
            taxa = t;
            aplicarParametrosShifter();
        },

        setTom(s) {
            semitons = s;
            aplicarParametrosShifter();
        },

        configurarLoop(inicio, fim, ativo) {
            loopInicio = (typeof inicio === 'number' && Number.isFinite(inicio)) ? inicio : null;
            loopFim = (typeof fim === 'number' && Number.isFinite(fim)) ? fim : null;
            loopAtivo = Boolean(ativo && loopInicio !== null && loopFim !== null && loopFim > loopInicio);

            if (loopAtivo && tocando) {
                const pos = posicaoAtual();
                if (pos < loopInicio || pos >= loopFim) {
                    iniciarReproducaoEm(loopInicio);
                }
            }
        },

        async preload() {
            await carregar();
        },

        getDuracao,
        getPosicao: () => posicaoAtual(),
        estaTocando: () => tocando,

        limpar() {
            geracaoReproducao++;
            pararLoopAnimacao();
            destruirShifter();
            tocando = false;
            try { if (ctx && typeof ctx.close === 'function') ctx.close(); } catch (_) {}
            ctx = null;
            buffer = null;
            carregado = false;
        }
    };
}

function gerarHtmlPlayerAudio(url) {
    const idUnico = 'player-' + Math.random().toString(36).substring(2, 9);
    const urlLimpa = String(url || '').trim();

    return `
    <div class="lesson-audio-box" data-id="${idUnico}" data-url="${urlLimpa}" style="font-family:Arial,sans-serif;max-width:600px;width:100%;box-sizing:border-box;margin:12px 0;padding:14px;border:1px solid #cbd5e1;border-radius:12px;background:#ffffff;color:#0f172a;box-shadow:0 2px 8px rgba(15,23,42,0.04);">
        <div class="audio-ui" style="display:flex;flex-direction:column;gap:10px;">
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                <button type="button" class="btn-play" style="padding:8px 14px;cursor:pointer;border-radius:8px;border:1px solid #2563eb;background:#2563eb;color:#ffffff;font-size:13px;font-weight:600;transition:background 0.15s ease;">▶ Tocar</button>
                <button type="button" class="btn-stop" style="padding:8px 14px;cursor:pointer;border-radius:8px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:13px;font-weight:500;transition:background 0.15s ease;">⏹ Parar</button>
                <input type="range" class="seek-bar" min="0" max="100" value="0" step="0.05" style="flex:1;min-width:150px;accent-color:#2563eb;cursor:pointer;">
                <span class="tempo-label" style="font-size:12px;color:#475569;min-width:92px;text-align:right;font-variant-numeric:tabular-nums;">0:00 / 0:00</span>
            </div>

            <div style="display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding-top:2px;">
                <button type="button" class="btn-toggle-avancado" aria-expanded="false" style="display:inline-flex;align-items:center;gap:6px;padding:6px 12px;cursor:pointer;border-radius:999px;border:1px solid #cbd5e1;background:#f8fafc;color:#334155;font-size:12px;font-weight:500;transition:all 0.2s ease;">
                    <span>🎛️ Ajustes (Tom, Andamento, Loop)</span>
                    <span class="seta-avancado" style="font-size:10px;transition:transform 0.2s ease;">▾</span>
                </button>
                <div class="resumo-ajustes" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:11px;"></div>
            </div>

            <div class="painel-avancado" style="max-height:0;opacity:0;overflow:hidden;transition:max-height 0.3s ease,opacity 0.22s ease;display:flex;flex-direction:column;gap:10px;">
                <div style="padding-top:10px;border-top:1px solid #e2e8f0;display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                    <button type="button" class="btn-lento" title="Diminuir velocidade" style="padding:6px 10px;cursor:pointer;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:13px;">−</button>
                    <strong class="indicador-vel" style="font-size:14px;min-width:60px;text-align:center;font-variant-numeric:tabular-nums;">1.00x</strong>
                    <button type="button" class="btn-rapido" title="Aumentar velocidade" style="padding:6px 10px;cursor:pointer;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:13px;">+</button>
                    <button type="button" class="btn-normal-vel" style="padding:6px 10px;cursor:pointer;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:12px;">Reset</button>
                    <span style="font-size:13px;color:#475569;margin-left:auto;">Andamento: <strong class="indicador-vel-texto">1.00x</strong></span>
                </div>

                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                    <button type="button" class="btn-tom-menos" title="Baixar 1 semitom" style="padding:6px 10px;cursor:pointer;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:12px;">− Tom</button>
                    <strong class="indicador-tom" style="font-size:14px;min-width:60px;text-align:center;font-variant-numeric:tabular-nums;">0 st</strong>
                    <button type="button" class="btn-tom-mais" title="Subir 1 semitom" style="padding:6px 10px;cursor:pointer;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:12px;">+ Tom</button>
                    <button type="button" class="btn-tom-zero" style="padding:6px 10px;cursor:pointer;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:12px;">Reset</button>
                    <span style="font-size:13px;color:#475569;margin-left:auto;">Tonalidade: <strong class="indicador-tom-texto">0 st</strong></span>
                </div>

                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding-top:8px;border-top:1px solid #e2e8f0;">
                    <span style="font-size:12px;font-weight:bold;color:#475569;">Loop:</span>
                    <input type="number" class="loop-input-a" placeholder="Início (s)" step="0.1" min="0" style="width:76px;padding:5px 6px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;color:#0f172a;">
                    <button type="button" class="btn-loop-set-a" style="padding:5px 8px;cursor:pointer;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:11px;">Marcar A</button>
                    <span style="font-size:12px;color:#64748b;">até</span>
                    <input type="number" class="loop-input-b" placeholder="Fim (s)" step="0.1" min="0" style="width:76px;padding:5px 6px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px;color:#0f172a;">
                    <button type="button" class="btn-loop-set-b" style="padding:5px 8px;cursor:pointer;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:11px;">Marcar B</button>
                    <button type="button" class="btn-loop-toggle" style="padding:5px 10px;cursor:pointer;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:12px;font-weight:500;">🔁 Off</button>
                    <button type="button" class="btn-repetir-faixa" title="Repetir música do início ao fim" style="padding:6px 10px;cursor:pointer;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:12px;font-weight:500;transition:all 0.15s ease;">🔂 Off</button>
                </div>

                <div style="display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding-top:8px;border-top:1px solid #e2e8f0;">
                    <button type="button" class="btn-download-audio" title="Baixar arquivo de áudio" style="display:inline-flex;align-items:center;gap:6px;padding:6px 12px;cursor:pointer;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:12px;font-weight:500;transition:background 0.15s ease;">⬇ Baixar áudio</button>
                    <button type="button" class="btn-reset-tudo" title="Zerar andamento, tonalidade e loop" style="padding:5px 9px;cursor:pointer;border-radius:6px;border:1px solid #e2e8f0;background:#ffffff;color:#64748b;font-size:11px;margin-left:auto;">↺ Padrão</button>
                </div>
            </div>

            <div class="aviso-status" style="font-size:11px;color:#dc2626;min-height:14px;"></div>
        </div>
    </div>`;
}

function ativarPlayersDeAudio(container) {
    const boxes = container.querySelectorAll('.lesson-audio-box[data-id]');

    boxes.forEach((box) => {
        const url = box.getAttribute('data-url');
        const btnPlay = box.querySelector('.btn-play');
        const btnStop = box.querySelector('.btn-stop');
        const seek = box.querySelector('.seek-bar');
        const tempoLabel = box.querySelector('.tempo-label');

        const btnToggleAvancado = box.querySelector('.btn-toggle-avancado');
        const painelAvancado = box.querySelector('.painel-avancado');
        const setaAvancado = box.querySelector('.seta-avancado');
        const resumoAjustes = box.querySelector('.resumo-ajustes');

        const btnLento = box.querySelector('.btn-lento');
        const btnRapido = box.querySelector('.btn-rapido');
        const btnNormalVel = box.querySelector('.btn-normal-vel');
        const indicadorVel = box.querySelector('.indicador-vel');
        const indicadorVelTexto = box.querySelector('.indicador-vel-texto');

        const btnTomMenos = box.querySelector('.btn-tom-menos');
        const btnTomMais = box.querySelector('.btn-tom-mais');
        const btnTomZero = box.querySelector('.btn-tom-zero');
        const indicadorTom = box.querySelector('.indicador-tom');
        const indicadorTomTexto = box.querySelector('.indicador-tom-texto');

        const loopInputA = box.querySelector('.loop-input-a');
        const loopInputB = box.querySelector('.loop-input-b');
        const btnLoopSetA = box.querySelector('.btn-loop-set-a');
        const btnLoopSetB = box.querySelector('.btn-loop-set-b');
        const btnLoopToggle = box.querySelector('.btn-loop-toggle');
        const btnRepetirFaixa = box.querySelector('.btn-repetir-faixa');
        const btnDownloadAudio = box.querySelector('.btn-download-audio');
        const btnResetTudo = box.querySelector('.btn-reset-tudo');
        const avisoStatus = box.querySelector('.aviso-status');

        const audio = document.createElement('audio');
        audio.preload = 'auto';
        audio.src = url;
        if (/archive\.org/i.test(url)) audio.crossOrigin = 'anonymous';
        box.appendChild(audio);

        const ui = { btnPlay, btnStop, seek, tempoLabel };
        const motor = criarMotorTonalidade(audio, avisoStatus, ui);

        let taxa = 1.0;
        let semitons = 0;
        let loopA = null;
        let loopB = null;
        let isLooping = false;
        let repetirFaixa = false;
        let painelAberto = false;
        let blobCache = null;

        const fmtSemitons = (s) => (s > 0 ? `+${s} st` : `${s} st`);
        const fmtTempo = (s) => {
            if (!Number.isFinite(s) || s < 0) s = 0;
            const m = Math.floor(s / 60);
            const r = Math.floor(s % 60);
            return `${m}:${String(r).padStart(2, '0')}`;
        };
        const passoVel = 0.05;
        const minVel = 0.5;
        const maxVel = 2.0;
        const minTom = -12;
        const maxTom = 12;

        const obterNomeArquivoAudio = (urlOrigem) => {
            try {
                const parsed = new URL(urlOrigem, window.location.href);
                const ultimoSegmento = parsed.pathname.split('/').filter(Boolean).pop() || 'audio.mp3';
                const limpo = decodeURIComponent(ultimoSegmento).replace(/[\\/:*?"<>|]/g, '_');
                return /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(limpo) ? limpo : `${limpo}.mp3`;
            } catch (_) {
                return 'audio.mp3';
            }
        };

        const mostrarAvisoCurto = (msg) => {
            if (!avisoStatus) return;
            avisoStatus.textContent = msg;
            clearTimeout(mostrarAvisoCurto._t);
            mostrarAvisoCurto._t = setTimeout(() => {
                if (avisoStatus.textContent === msg) avisoStatus.textContent = '';
            }, 2500);
        };

        const atualizarResumoChips = () => {
            if (!resumoAjustes) return;
            resumoAjustes.innerHTML = '';

            const criarChip = (texto, bg, cor) => {
                const chip = document.createElement('span');
                chip.textContent = texto;
                chip.style.cssText = `padding:2px 8px;border-radius:999px;background:${bg};color:${cor};font-weight:600;`;
                resumoAjustes.appendChild(chip);
            };

            if (Math.abs(taxa - 1.0) >= 0.01) {
                criarChip(`${taxa.toFixed(2)}x`, '#eff6ff', '#1d4ed8');
            }
            if (semitons !== 0) {
                criarChip(fmtSemitons(semitons), '#faf5ff', '#7e22ce');
            }
            if (isLooping && loopA !== null && loopB !== null) {
                criarChip(`Loop ${loopA.toFixed(1)}s–${loopB.toFixed(1)}s`, '#dcfce7', '#15803d');
            }
            if (repetirFaixa) {
                criarChip('Repetir', '#e0f2fe', '#0369a1');
            }
        };

        const atualizarBotoes = () => {
            indicadorVel.textContent = `${taxa.toFixed(2)}x`;
            indicadorVelTexto.textContent = `${taxa.toFixed(2)}x`;
            indicadorTom.textContent = fmtSemitons(semitons);
            indicadorTomTexto.textContent = fmtSemitons(semitons);
            btnPlay.textContent = motor.estaTocando() ? '⏸ Pausar' : '▶ Tocar';
            atualizarResumoChips();
        };

        const atualizarUILoop = () => {
            loopInputA.value = loopA !== null ? loopA.toFixed(1) : '';
            loopInputB.value = loopB !== null ? loopB.toFixed(1) : '';
            btnLoopToggle.textContent = isLooping ? '🔁 On' : '🔁 Off';
            btnLoopToggle.style.background = isLooping ? '#dcfce7' : '#f8fafc';
            btnLoopToggle.style.borderColor = isLooping ? '#059669' : '#cbd5e1';
            btnLoopToggle.style.color = isLooping ? '#059669' : '#0f172a';
            motor.configurarLoop(loopA, loopB, isLooping);
            atualizarResumoChips();
        };

        const atualizarUIRepetir = () => {
            if (!btnRepetirFaixa) return;
            btnRepetirFaixa.textContent = repetirFaixa ? '🔂 On' : '🔂 Off';
            btnRepetirFaixa.style.background = repetirFaixa ? '#eff6ff' : '#f8fafc';
            btnRepetirFaixa.style.borderColor = repetirFaixa ? '#2563eb' : '#cbd5e1';
            btnRepetirFaixa.style.color = repetirFaixa ? '#1d4ed8' : '#0f172a';
            if (typeof motor.configurarRepetirTudo === 'function') {
                motor.configurarRepetirTudo(repetirFaixa);
            }
            atualizarResumoChips();
        };

        if (btnToggleAvancado && painelAvancado) {
            btnToggleAvancado.onclick = () => {
                painelAberto = !painelAberto;
                btnToggleAvancado.setAttribute('aria-expanded', String(painelAberto));
                painelAvancado.style.maxHeight = painelAberto ? '360px' : '0px';
                painelAvancado.style.opacity = painelAberto ? '1' : '0';
                if (setaAvancado) {
                    setaAvancado.style.transform = painelAberto ? 'rotate(180deg)' : 'rotate(0deg)';
                }
                btnToggleAvancado.style.background = painelAberto ? '#eff6ff' : '#f8fafc';
                btnToggleAvancado.style.borderColor = painelAberto ? '#93c5fd' : '#cbd5e1';
                btnToggleAvancado.style.color = painelAberto ? '#1d4ed8' : '#334155';
            };
        }

        btnPlay.onclick = async () => {
            if (motor.estaTocando()) {
                motor.pause();
                atualizarBotoes();
                return;
            }
            btnPlay.textContent = '⏳...';
            await motor.play();
            atualizarBotoes();
        };

        btnStop.onclick = () => {
            motor.stop();
            atualizarBotoes();
        };

        seek.addEventListener('pointerdown', () => {
            motor.setArrastando(true);
        });
        seek.addEventListener('pointerup', () => {
            motor.setArrastando(false);
        });
        seek.addEventListener('input', () => {
            const pos = parseFloat(seek.value) || 0;
            const dur = motor.getDuracao();
            if (tempoLabel) tempoLabel.textContent = `${fmtTempo(pos)} / ${fmtTempo(dur)}`;
        });
        seek.addEventListener('change', async () => {
            motor.setArrastando(false);
            const pos = parseFloat(seek.value) || 0;
            await motor.seekTo(pos);
            atualizarBotoes();
        });

        btnLento.onclick = () => { taxa = Math.max(minVel, Number((taxa - passoVel).toFixed(2))); motor.setTempo(taxa); atualizarBotoes(); };
        btnRapido.onclick = () => { taxa = Math.min(maxVel, Number((taxa + passoVel).toFixed(2))); motor.setTempo(taxa); atualizarBotoes(); };
        btnNormalVel.onclick = () => { taxa = 1.0; motor.setTempo(taxa); atualizarBotoes(); };

        btnTomMenos.onclick = () => { semitons = Math.max(minTom, semitons - 1); motor.setTom(semitons); atualizarBotoes(); };
        btnTomMais.onclick = () => { semitons = Math.min(maxTom, semitons + 1); motor.setTom(semitons); atualizarBotoes(); };
        btnTomZero.onclick = () => { semitons = 0; motor.setTom(0); atualizarBotoes(); };

        loopInputA.addEventListener('change', () => {
            const raw = loopInputA.value.trim();
            if (raw === '') {
                loopA = null;
                isLooping = false;
                atualizarUILoop();
                return;
            }
            let val = parseFloat(raw);
            const dur = motor.getDuracao();
            if (!Number.isFinite(val) || val < 0) {
                atualizarUILoop();
                return;
            }
            if (dur > 0 && val > dur) val = Number(dur.toFixed(1));
            if (loopB !== null && val >= loopB) {
                mostrarAvisoCurto('Ponto A deve ser menor que o ponto B.');
                atualizarUILoop();
                return;
            }
            loopA = val;
            atualizarUILoop();
        });

        loopInputB.addEventListener('change', () => {
            const raw = loopInputB.value.trim();
            if (raw === '') {
                loopB = null;
                isLooping = false;
                atualizarUILoop();
                return;
            }
            let val = parseFloat(raw);
            const dur = motor.getDuracao();
            if (!Number.isFinite(val) || val < 0) {
                atualizarUILoop();
                return;
            }
            if (dur > 0 && val > dur) val = Number(dur.toFixed(1));
            if (loopA !== null && val <= loopA) {
                mostrarAvisoCurto('Ponto B deve ser maior que o ponto A.');
                atualizarUILoop();
                return;
            }
            loopB = val;
            atualizarUILoop();
        });

        btnLoopSetA.onclick = () => {
            const pos = Number(motor.getPosicao().toFixed(1));
            if (loopB !== null && pos >= loopB) {
                mostrarAvisoCurto('Ponto A deve ser menor que o ponto B.');
                return;
            }
            loopA = pos;
            atualizarUILoop();
        };

        btnLoopSetB.onclick = () => {
            const pos = Number(motor.getPosicao().toFixed(1));
            if (loopA !== null && pos <= loopA) {
                mostrarAvisoCurto('Ponto B deve ser maior que o ponto A.');
                return;
            }
            loopB = pos;
            atualizarUILoop();
        };

        btnLoopToggle.onclick = async () => {
            if (loopA === null || loopB === null) {
                mostrarAvisoCurto('Defina os pontos A e B antes de ativar.');
                return;
            }
            if (loopA >= loopB) {
                mostrarAvisoCurto('Ponto A deve ser menor que o ponto B.');
                return;
            }
            isLooping = !isLooping;
            atualizarUILoop();
            if (isLooping && motor.estaTocando()) {
                const pos = motor.getPosicao();
                if (pos < loopA || pos >= loopB) {
                    await motor.seekTo(loopA);
                    atualizarBotoes();
                }
            }
        };

        if (btnRepetirFaixa) {
            btnRepetirFaixa.onclick = () => {
                repetirFaixa = !repetirFaixa;
                atualizarUIRepetir();
                mostrarAvisoCurto(repetirFaixa ? 'Repetição contínua da faixa ativada.' : 'Repetição contínua desativada.');
            };
        }

        if (btnDownloadAudio) {
            btnDownloadAudio.onclick = async () => {
                if (!url) {
                    mostrarAvisoCurto('URL de áudio inválida para download.');
                    return;
                }

                const nomeArquivo = obterNomeArquivoAudio(url);
                const rotuloOriginal = btnDownloadAudio.textContent;
                btnDownloadAudio.textContent = '⏳ Baixando...';
                btnDownloadAudio.disabled = true;

                try {
                    if (!blobCache) {
                        const resp = await fetch(url, { mode: 'cors', credentials: 'omit' });
                        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                        blobCache = await resp.blob();
                    }

                    const blobUrl = URL.createObjectURL(blobCache);
                    const link = document.createElement('a');
                    link.href = blobUrl;
                    link.download = nomeArquivo;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);

                    setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
                    mostrarAvisoCurto(`Download iniciado: ${nomeArquivo}`);
                } catch (_) {
                    const linkFallback = document.createElement('a');
                    linkFallback.href = url;
                    linkFallback.download = nomeArquivo;
                    linkFallback.target = '_blank';
                    linkFallback.rel = 'noopener noreferrer';
                    document.body.appendChild(linkFallback);
                    linkFallback.click();
                    document.body.removeChild(linkFallback);
                } finally {
                    btnDownloadAudio.textContent = rotuloOriginal;
                    btnDownloadAudio.disabled = false;
                }
            };
        }

        if (btnResetTudo) {
            btnResetTudo.onclick = () => {
                taxa = 1.0;
                semitons = 0;
                isLooping = false;
                repetirFaixa = false;
                motor.setTempo(taxa);
                motor.setTom(semitons);
                atualizarBotoes();
                atualizarUILoop();
                atualizarUIRepetir();
            };
        }

        atualizarUILoop();
        atualizarUIRepetir();
        setTimeout(() => { motor.preload(); }, 300);
    });
}

function ativarPlayersDeAudio(container) {
    const boxes = container.querySelectorAll('.lesson-audio-box[data-id]');

    boxes.forEach((box) => {
        const url = box.getAttribute('data-url');
        const btnPlay = box.querySelector('.btn-play');
        const btnStop = box.querySelector('.btn-stop');
        const seek = box.querySelector('.seek-bar');
        const tempoLabel = box.querySelector('.tempo-label');

        const btnToggleAvancado = box.querySelector('.btn-toggle-avancado');
        const painelAvancado = box.querySelector('.painel-avancado');
        const setaAvancado = box.querySelector('.seta-avancado');
        const resumoAjustes = box.querySelector('.resumo-ajustes');

        const btnLento = box.querySelector('.btn-lento');
        const btnRapido = box.querySelector('.btn-rapido');
        const btnNormalVel = box.querySelector('.btn-normal-vel');
        const indicadorVel = box.querySelector('.indicador-vel');
        const indicadorVelTexto = box.querySelector('.indicador-vel-texto');

        const btnTomMenos = box.querySelector('.btn-tom-menos');
        const btnTomMais = box.querySelector('.btn-tom-mais');
        const btnTomZero = box.querySelector('.btn-tom-zero');
        const indicadorTom = box.querySelector('.indicador-tom');
        const indicadorTomTexto = box.querySelector('.indicador-tom-texto');

        const loopInputA = box.querySelector('.loop-input-a');
        const loopInputB = box.querySelector('.loop-input-b');
        const btnLoopSetA = box.querySelector('.btn-loop-set-a');
        const btnLoopSetB = box.querySelector('.btn-loop-set-b');
        const btnLoopToggle = box.querySelector('.btn-loop-toggle');
        const btnRepetirFaixa = box.querySelector('.btn-repetir-faixa');
        const btnDownloadAudio = box.querySelector('.btn-download-audio');
        const btnResetTudo = box.querySelector('.btn-reset-tudo');
        const avisoStatus = box.querySelector('.aviso-status');

        const audio = document.createElement('audio');
        audio.preload = 'auto';
        audio.src = url;
        if (/archive\.org/i.test(url)) audio.crossOrigin = 'anonymous';
        box.appendChild(audio);

        const ui = { btnPlay, btnStop, seek, tempoLabel };
        const motor = criarMotorTonalidade(audio, avisoStatus, ui);

        let taxa = 1.0;
        let semitons = 0;
        let loopA = null;
        let loopB = null;
        let isLooping = false;
        let repetirFaixa = false;
        let painelAberto = false;
        let blobCache = null;

        const fmtSemitons = (s) => (s > 0 ? `+${s} st` : `${s} st`);
        const fmtTempo = (s) => {
            if (!Number.isFinite(s) || s < 0) s = 0;
            const m = Math.floor(s / 60);
            const r = Math.floor(s % 60);
            return `${m}:${String(r).padStart(2, '0')}`;
        };
        const passoVel = 0.05;
        const minVel = 0.5;
        const maxVel = 2.0;
        const minTom = -12;
        const maxTom = 12;

        const obterNomeArquivoAudio = (urlOrigem) => {
            try {
                const parsed = new URL(urlOrigem, window.location.href);
                const ultimoSegmento = parsed.pathname.split('/').filter(Boolean).pop() || 'audio.mp3';
                const limpo = decodeURIComponent(ultimoSegmento).replace(/[\\/:*?"<>|]/g, '_');
                return /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(limpo) ? limpo : `${limpo}.mp3`;
            } catch (_) {
                return 'audio.mp3';
            }
        };

        const mostrarAvisoCurto = (msg) => {
            if (!avisoStatus) return;
            avisoStatus.textContent = msg;
            clearTimeout(mostrarAvisoCurto._t);
            mostrarAvisoCurto._t = setTimeout(() => {
                if (avisoStatus.textContent === msg) avisoStatus.textContent = '';
            }, 2500);
        };

        const atualizarResumoChips = () => {
            if (!resumoAjustes) return;
            resumoAjustes.innerHTML = '';

            const criarChip = (texto, bg, cor) => {
                const chip = document.createElement('span');
                chip.textContent = texto;
                chip.style.cssText = `padding:2px 8px;border-radius:999px;background:${bg};color:${cor};font-weight:600;`;
                resumoAjustes.appendChild(chip);
            };

            if (Math.abs(taxa - 1.0) >= 0.01) {
                criarChip(`${taxa.toFixed(2)}x`, '#eff6ff', '#1d4ed8');
            }
            if (semitons !== 0) {
                criarChip(fmtSemitons(semitons), '#faf5ff', '#7e22ce');
            }
            if (isLooping && loopA !== null && loopB !== null) {
                criarChip(`Loop ${loopA.toFixed(1)}s–${loopB.toFixed(1)}s`, '#dcfce7', '#15803d');
            }
            if (repetirFaixa) {
                criarChip('Repetir', '#e0f2fe', '#0369a1');
            }
        };

        const atualizarBotoes = () => {
            indicadorVel.textContent = `${taxa.toFixed(2)}x`;
            indicadorVelTexto.textContent = `${taxa.toFixed(2)}x`;
            indicadorTom.textContent = fmtSemitons(semitons);
            indicadorTomTexto.textContent = fmtSemitons(semitons);
            btnPlay.textContent = motor.estaTocando() ? '⏸ Pausar' : '▶ Tocar';
            atualizarResumoChips();
        };

        const atualizarUILoop = () => {
            loopInputA.value = loopA !== null ? loopA.toFixed(1) : '';
            loopInputB.value = loopB !== null ? loopB.toFixed(1) : '';
            btnLoopToggle.textContent = isLooping ? '🔁 On' : '🔁 Off';
            btnLoopToggle.style.background = isLooping ? '#dcfce7' : '#f8fafc';
            btnLoopToggle.style.borderColor = isLooping ? '#059669' : '#cbd5e1';
            btnLoopToggle.style.color = isLooping ? '#059669' : '#0f172a';
            motor.configurarLoop(loopA, loopB, isLooping);
            atualizarResumoChips();
        };

        const atualizarUIRepetir = () => {
            if (!btnRepetirFaixa) return;
            btnRepetirFaixa.textContent = repetirFaixa ? '🔂 On' : '🔂 Off';
            btnRepetirFaixa.style.background = repetirFaixa ? '#eff6ff' : '#f8fafc';
            btnRepetirFaixa.style.borderColor = repetirFaixa ? '#2563eb' : '#cbd5e1';
            btnRepetirFaixa.style.color = repetirFaixa ? '#1d4ed8' : '#0f172a';
            if (typeof motor.configurarRepetirTudo === 'function') {
                motor.configurarRepetirTudo(repetirFaixa);
            }
            atualizarResumoChips();
        };

        if (btnToggleAvancado && painelAvancado) {
            btnToggleAvancado.onclick = () => {
                painelAberto = !painelAberto;
                btnToggleAvancado.setAttribute('aria-expanded', String(painelAberto));
                painelAvancado.style.maxHeight = painelAberto ? '360px' : '0px';
                painelAvancado.style.opacity = painelAberto ? '1' : '0';
                if (setaAvancado) {
                    setaAvancado.style.transform = painelAberto ? 'rotate(180deg)' : 'rotate(0deg)';
                }
                btnToggleAvancado.style.background = painelAberto ? '#eff6ff' : '#f8fafc';
                btnToggleAvancado.style.borderColor = painelAberto ? '#93c5fd' : '#cbd5e1';
                btnToggleAvancado.style.color = painelAberto ? '#1d4ed8' : '#334155';
            };
        }

        btnPlay.onclick = async () => {
            if (motor.estaTocando()) {
                motor.pause();
                atualizarBotoes();
                return;
            }
            btnPlay.textContent = '⏳...';
            await motor.play();
            atualizarBotoes();
        };

        btnStop.onclick = () => {
            motor.stop();
            atualizarBotoes();
        };

        seek.addEventListener('pointerdown', () => {
            motor.setArrastando(true);
        });
        seek.addEventListener('pointerup', () => {
            motor.setArrastando(false);
        });
        seek.addEventListener('input', () => {
            const pos = parseFloat(seek.value) || 0;
            const dur = motor.getDuracao();
            if (tempoLabel) tempoLabel.textContent = `${fmtTempo(pos)} / ${fmtTempo(dur)}`;
        });
        seek.addEventListener('change', async () => {
            motor.setArrastando(false);
            const pos = parseFloat(seek.value) || 0;
            await motor.seekTo(pos);
            atualizarBotoes();
        });

        btnLento.onclick = () => { taxa = Math.max(minVel, Number((taxa - passoVel).toFixed(2))); motor.setTempo(taxa); atualizarBotoes(); };
        btnRapido.onclick = () => { taxa = Math.min(maxVel, Number((taxa + passoVel).toFixed(2))); motor.setTempo(taxa); atualizarBotoes(); };
        btnNormalVel.onclick = () => { taxa = 1.0; motor.setTempo(taxa); atualizarBotoes(); };

        btnTomMenos.onclick = () => { semitons = Math.max(minTom, semitons - 1); motor.setTom(semitons); atualizarBotoes(); };
        btnTomMais.onclick = () => { semitons = Math.min(maxTom, semitons + 1); motor.setTom(semitons); atualizarBotoes(); };
        btnTomZero.onclick = () => { semitons = 0; motor.setTom(0); atualizarBotoes(); };

        loopInputA.addEventListener('change', () => {
            const raw = loopInputA.value.trim();
            if (raw === '') {
                loopA = null;
                isLooping = false;
                atualizarUILoop();
                return;
            }
            let val = parseFloat(raw);
            const dur = motor.getDuracao();
            if (!Number.isFinite(val) || val < 0) {
                atualizarUILoop();
                return;
            }
            if (dur > 0 && val > dur) val = Number(dur.toFixed(1));
            if (loopB !== null && val >= loopB) {
                mostrarAvisoCurto('Ponto A deve ser menor que o ponto B.');
                atualizarUILoop();
                return;
            }
            loopA = val;
            atualizarUILoop();
        });

        loopInputB.addEventListener('change', () => {
            const raw = loopInputB.value.trim();
            if (raw === '') {
                loopB = null;
                isLooping = false;
                atualizarUILoop();
                return;
            }
            let val = parseFloat(raw);
            const dur = motor.getDuracao();
            if (!Number.isFinite(val) || val < 0) {
                atualizarUILoop();
                return;
            }
            if (dur > 0 && val > dur) val = Number(dur.toFixed(1));
            if (loopA !== null && val <= loopA) {
                mostrarAvisoCurto('Ponto B deve ser maior que o ponto A.');
                atualizarUILoop();
                return;
            }
            loopB = val;
            atualizarUILoop();
        });

        btnLoopSetA.onclick = () => {
            const pos = Number(motor.getPosicao().toFixed(1));
            if (loopB !== null && pos >= loopB) {
                mostrarAvisoCurto('Ponto A deve ser menor que o ponto B.');
                return;
            }
            loopA = pos;
            atualizarUILoop();
        };

        btnLoopSetB.onclick = () => {
            const pos = Number(motor.getPosicao().toFixed(1));
            if (loopA !== null && pos <= loopA) {
                mostrarAvisoCurto('Ponto B deve ser maior que o ponto A.');
                return;
            }
            loopB = pos;
            atualizarUILoop();
        };

        btnLoopToggle.onclick = async () => {
            if (loopA === null || loopB === null) {
                mostrarAvisoCurto('Defina os pontos A e B antes de ativar.');
                return;
            }
            if (loopA >= loopB) {
                mostrarAvisoCurto('Ponto A deve ser menor que o ponto B.');
                return;
            }
            isLooping = !isLooping;
            atualizarUILoop();
            if (isLooping && motor.estaTocando()) {
                const pos = motor.getPosicao();
                if (pos < loopA || pos >= loopB) {
                    await motor.seekTo(loopA);
                    atualizarBotoes();
                }
            }
        };

        if (btnRepetirFaixa) {
            btnRepetirFaixa.onclick = () => {
                repetirFaixa = !repetirFaixa;
                atualizarUIRepetir();
                mostrarAvisoCurto(repetirFaixa ? 'Repetição contínua da faixa ativada.' : 'Repetição contínua desativada.');
            };
        }

        if (btnDownloadAudio) {
            btnDownloadAudio.onclick = async () => {
                if (!url) {
                    mostrarAvisoCurto('URL de áudio inválida para download.');
                    return;
                }

                const nomeArquivo = obterNomeArquivoAudio(url);
                const rotuloOriginal = btnDownloadAudio.textContent;
                btnDownloadAudio.textContent = '⏳ Baixando...';
                btnDownloadAudio.disabled = true;

                try {
                    if (!blobCache) {
                        const resp = await fetch(url, { mode: 'cors', credentials: 'omit' });
                        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                        blobCache = await resp.blob();
                    }

                    const blobUrl = URL.createObjectURL(blobCache);
                    const link = document.createElement('a');
                    link.href = blobUrl;
                    link.download = nomeArquivo;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);

                    setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
                    mostrarAvisoCurto(`Download iniciado: ${nomeArquivo}`);
                } catch (_) {
                    const linkFallback = document.createElement('a');
                    linkFallback.href = url;
                    linkFallback.download = nomeArquivo;
                    linkFallback.target = '_blank';
                    linkFallback.rel = 'noopener noreferrer';
                    document.body.appendChild(linkFallback);
                    linkFallback.click();
                    document.body.removeChild(linkFallback);
                } finally {
                    btnDownloadAudio.textContent = rotuloOriginal;
                    btnDownloadAudio.disabled = false;
                }
            };
        }

        if (btnResetTudo) {
            btnResetTudo.onclick = () => {
                taxa = 1.0;
                semitons = 0;
                isLooping = false;
                repetirFaixa = false;
                motor.setTempo(taxa);
                motor.setTom(semitons);
                atualizarBotoes();
                atualizarUILoop();
                atualizarUIRepetir();
            };
        }

        atualizarUILoop();
        atualizarUIRepetir();
        setTimeout(() => { motor.preload(); }, 300);
    });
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
    ativarPlayersDeAudio(content);
}

function renderLessonIntoContainer(text, container, idPrefix = 'abc') {
    if (!container) return;
    container.innerHTML = '';

    const codeBlocks = [];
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
            container.appendChild(parseText(gerarHtmlPlayerAudio(innerContent)));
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
    const cleaned = String(rawInput || '').trim().replace(/^\/+|\/+$/g, '').replace(/\.txt$/i, '');
    return cleaned ? `${cleaned}.txt` : '';
}

function formatIndexJson(entries) {
    if (!Array.isArray(entries) || entries.length === 0) return '[\n]\n';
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
            <div class="admin-field"><label for="gh-owner">Usuário / Organização GitHub</label><input id="gh-owner" type="text" value="${CONFIG.github.owner}" /></div>
            <div class="admin-field"><label for="gh-repo">Nome do Repositório</label><input id="gh-repo" type="text" value="${CONFIG.github.repo}" /></div>
            <div class="admin-field"><label for="gh-branch">Branch</label><input id="gh-branch" type="text" value="${CONFIG.github.branch}" /></div>
        </div>
        <div class="admin-field"><label for="gh-token">GitHub Personal Access Token</label><input id="gh-token" type="password" placeholder="ghp_... ou github_pat_..." value="${savedToken}" /></div>
        <div class="admin-grid">
            <div class="admin-field"><label for="lesson-category">Categoria</label><input id="lesson-category" list="category-suggestions" type="text" placeholder="Ex: Dinâmica" /><datalist id="category-suggestions"></datalist></div>
            <div class="admin-field"><label for="lesson-title">Título do Tópico</label><input id="lesson-title" type="text" placeholder="Ex: Intensidade" /></div>
            <div class="admin-field"><label for="lesson-filename">Nome do arquivo</label><div class="filename-input-wrap"><input id="lesson-filename" type="text" placeholder="Ex: 04-dinamica" /><span class="filename-ext-badge">.txt</span></div></div>
        </div>
        <div class="admin-workspace">
            <div class="admin-editor-col">
                <div class="admin-field">
                    <label for="lesson-body">Conteúdo da Lição (.txt)</label>
                    <div id="admin-tag-toolbar" class="admin-tag-toolbar"></div>
                    <textarea id="lesson-body" placeholder="<h2>Nova Lição</h2>\n\n[AUDIO]\nhttps://archive.org/download/24105_202611/24105.mp3\n[/AUDIO]"></textarea>
                </div>
            </div>
            <div class="admin-preview-col">
                <div class="admin-preview-header">
                    <span>👁️ Pré-visualização</span>
                    <button type="button" id="btn-refresh-preview" class="btn-mini-preview">↻ Atualizar</button>
                </div>
                <div id="admin-live-preview" class="admin-live-preview">
                    <p class="admin-preview-empty">Digite no editor ao lado para visualizar.</p>
                </div>
            </div>
        </div>
        <label class="admin-checkbox"><input id="update-index-json" type="checkbox" checked /> Atualizar também o arquivo <code>tutorials/index.json</code></label>
        <div class="admin-actions">
            <button type="button" id="btn-save-lesson">💾 Salvar no GitHub</button>
            <button type="button" id="btn-load-existing">📂 Carregar lição existente</button>
        </div>
        <div id="admin-status"></div>
    `;

    const bodyTextarea = document.getElementById('lesson-body');
    const toolbarEl = document.getElementById('admin-tag-toolbar');
    const refreshBtn = document.getElementById('btn-refresh-preview');

    if (bodyTextarea && toolbarEl) montarBarraTagsAdmin(bodyTextarea, toolbarEl);

    bodyTextarea.addEventListener('input', () => {
        window.currentLessonRawText = bodyTextarea.value;
        scheduleAdminPreview();
    });

    if (refreshBtn) refreshBtn.onclick = () => renderAdminLivePreview();
    document.getElementById('btn-save-lesson').onclick = handleSaveToGithub;
    document.getElementById('btn-load-existing').onclick = handleLoadExistingLesson;

    renderAdminLivePreview();
}

function scheduleAdminPreview() {
    if (adminPreviewTimer) clearTimeout(adminPreviewTimer);
    adminPreviewTimer = setTimeout(() => renderAdminLivePreview(), 150);
}

function renderAdminLivePreview() {
    const textarea = document.getElementById('lesson-body');
    const previewEl = document.getElementById('admin-live-preview');
    if (!textarea || !previewEl) return;

    const text = textarea.value || '';
    if (!text.trim()) {
        previewEl.innerHTML = '<p class="admin-preview-empty">Digite no editor ao lado para visualizar.</p>';
        return;
    }

    renderLessonIntoContainer(text, previewEl, 'admin-abc');
    ativarPlayersDeAudio(previewEl);
}

function setAdminStatus(message, isError = false) {
    const statusEl = document.getElementById('admin-status');
    statusEl.className = `admin-status ${isError ? 'err' : 'ok'}`;
    statusEl.textContent = message;
}

function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
}

function base64ToUtf8(base64) {
    const clean = base64.replace(/\n/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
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
    if (!res.ok) throw new Error(data.message || `Erro HTTP ${res.status} na API do GitHub`);
    return data;
}

async function getFileIfExists(owner, repo, path, branch, token) {
    try {
        return await ghRequest(`/repos/${owner}/${repo}/contents/${path}?ref=${encodeURIComponent(branch)}`, token, 'GET');
    } catch (err) {
        if (err.message.includes('404') || err.message.toLowerCase().includes('not found')) return null;
        throw err;
    }
}

async function upsertFile(owner, repo, path, contentStr, commitMessage, branch, token) {
    const existing = await getFileIfExists(owner, repo, path, branch, token);
    const payload = { message: commitMessage, content: utf8ToBase64(contentStr), branch };
    if (existing && existing.sha) payload.sha = existing.sha;
    return await ghRequest(`/repos/${owner}/${repo}/contents/${path}`, token, 'PUT', payload);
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
        if (foundMeta) window.currentLessonTitle = foundMeta.title;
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

    if (!owner || !repo) { setAdminStatus('Preencha usuário e repositório do GitHub.', true); return; }
    if (!token) { setAdminStatus('Informe o Personal Access Token do GitHub.', true); return; }
    if (!fileName) { setAdminStatus('Informe o nome do arquivo.', true); return; }
    if (shouldUpdateIndex && !title) { setAdminStatus('Informe o título para atualizar o index.json.', true); return; }

    sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    const folder = CONFIG.github.tutorialsFolder.replace(/^\/|\/$/g, '');
    const txtPath = `${folder}/${fileName}`;
    const indexPath = `${folder}/${CONFIG.indexFile}`;

    try {
        setAdminStatus('Enviando arquivo .txt para o GitHub...');
        await upsertFile(owner, repo, txtPath, bodyText, `feat(tutorials): salva lição ${fileName}`, branch, token);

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
            if (existingIdx >= 0) currentIndex[existingIdx] = newEntry;
            else currentIndex.push(newEntry);

            await upsertFile(owner, repo, indexPath, formatIndexJson(currentIndex), `chore(tutorials): atualiza index.json com ${fileName}`, branch, token);
        }

        window.currentLessonRawText = bodyText;
        if (title) window.currentLessonTitle = title;
        openCategories.add(category);
        await loadLessonIndex();
        setAdminStatus(`Sucesso! "${txtPath}" salvo.` + (shouldUpdateIndex ? ` e "${CONFIG.indexFile}" atualizado.` : '.'));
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
        label: '🔗 Link',
        title: 'Inserir bloco de link',
        insert: '[LINK]\nhttps://exemplo.com | Texto do link\n[/LINK]\n',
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
        insert: '[AUDIO]\naudio/24107.mp3\n[/AUDIO]\n',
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
            textoInserido = `${matchTags[1]}\n${selecionado}\n${matchTags[3]}${matchTags[4] || ''}`;
        }
    }

    textarea.value = textoAtual.slice(0, start) + textoInserido + textoAtual.slice(end);
    const novaPosicao = start + textoInserido.length;
    textarea.focus();
    textarea.setSelectionRange(novaPosicao, novaPosicao);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
}

function montarBarraTagsAdmin(textarea, toolbarContainer) {
    if (!textarea || !toolbarContainer || toolbarContainer.dataset.initialized === 'true') return;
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
    const candidatos = ['#lesson-body', '#adminLessonContent', '#lessonContent', '#editorTextarea', '#admin-editor-textarea'];
    for (const seletor of candidatos) {
        const el = document.querySelector(seletor);
        if (el && el.tagName === 'TEXTAREA') return el;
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
// SCROLL SUAVE PARA ÂNCORAS
// ============================================================
document.addEventListener('click', (e) => {
    const link = e.target.closest('a[href^="#"]');
    if (!link) return;
    const rawHash = link.getAttribute('href') || '';
    const targetId = rawHash.slice(1).trim();
    if (!targetId) return;
    const escopo = link.closest('#admin-live-preview, #lesson-content') || document;
    const alvo = escopo.querySelector(`[id="${CSS.escape(targetId)}"]`) || document.getElementById(targetId);
    if (alvo) {
        e.preventDefault();
        alvo.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
});
