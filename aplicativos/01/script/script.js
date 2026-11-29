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
