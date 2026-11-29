// ============================================================
// MÓDULO DE ÁUDIO COM CONTROLE DE ANDAMENTO (cifra-audio.js)
// ============================================================
(function () {
    const PASSO = 0.05;
    const MIN_VEL = 0.5;
    const MAX_VEL = 2.0;

    function extrairAudioDeTexto(textoBruto) {
        const raw = String(textoBruto || '');
        const match = raw.match(/\[AUDIO\]([\s\S]*?)\[\/AUDIO\]/i);
        if (!match) {
            return { conteudoAudio: '', textoLimpo: raw };
        }

        const conteudoAudio = String(match[1] || '').trim();
        const textoLimpo = raw
            .replace(/\[AUDIO\][\s\S]*?\[\/AUDIO\]/gi, '')
            .replace(/\n{3,}/g, '\n\n')
            .trim();

        return { conteudoAudio, textoLimpo };
    }

    function extrairSrcDeIframe(htmlStr) {
        const m = String(htmlStr || '').match(/<iframe[^>]*\ssrc=["']([^"']+)["'][^>]*>/i);
        return m ? m[1].trim() : '';
    }

    function montarPlayerMp3(srcUrl) {
        const box = document.createElement('div');
        box.className = 'cifra-audio-player-box';
        box.style.cssText = [
            'font-family: Arial, sans-serif',
            'max-width: 520px',
            'width: 100%',
            'box-sizing: border-box',
            'margin: 10px 0',
            'padding: 12px',
            'border: 1px solid #cbd5e1',
            'border-radius: 8px',
            'background: #ffffff',
            'color: #0f172a'
        ].join('; ');

        const audio = document.createElement('audio');
        audio.controls = true;
        audio.preload = 'metadata';
        audio.style.width = '100%';

        const source = document.createElement('source');
        source.src = srcUrl;
        source.type = 'audio/mpeg';
        audio.appendChild(source);

        const controles = document.createElement('div');
        controles.className = 'controles-velocidade';
        controles.style.cssText = 'margin-top: 10px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap;';

        const estiloBtn = 'padding: 6px 12px; cursor: pointer; border-radius: 6px; border: 1px solid #cbd5e1; background: #f8fafc; color: #0f172a; font-size: 12px;';

        const btnLento = document.createElement('button');
        btnLento.type = 'button';
        btnLento.textContent = '- Velocidade';
        btnLento.style.cssText = estiloBtn;

        const btnNormal = document.createElement('button');
        btnNormal.type = 'button';
        btnNormal.textContent = '1.0x (Normal)';
        btnNormal.style.cssText = estiloBtn;

        const btnRapido = document.createElement('button');
        btnRapido.type = 'button';
        btnRapido.textContent = '+ Velocidade';
        btnRapido.style.cssText = estiloBtn;

        const labelVel = document.createElement('span');
        labelVel.style.fontSize = '13px';
        labelVel.innerHTML = 'Andamento: <strong>1.00x</strong>';
        const indicador = labelVel.querySelector('strong');

        const atualizarVelocidade = (novaTaxa) => {
            const taxaLimitada = Math.min(MAX_VEL, Math.max(MIN_VEL, Number(Number(novaTaxa).toFixed(2))));
            audio.playbackRate = taxaLimitada;
            indicador.textContent = `${taxaLimitada.toFixed(2)}x`;
        };

        btnLento.addEventListener('click', (e) => {
            e.stopPropagation();
            atualizarVelocidade(audio.playbackRate - PASSO);
        });

        btnRapido.addEventListener('click', (e) => {
            e.stopPropagation();
            atualizarVelocidade(audio.playbackRate + PASSO);
        });

        btnNormal.addEventListener('click', (e) => {
            e.stopPropagation();
            atualizarVelocidade(1.0);
        });

        controles.append(btnLento, btnNormal, btnRapido, labelVel);
        box.append(audio, controles);
        return box;
    }

    function montarPlayerIframe(iframeHtmlOrSrc) {
        const box = document.createElement('div');
        box.className = 'cifra-audio-iframe-box';
        box.style.cssText = [
            'font-family: Arial, sans-serif',
            'max-width: 520px',
            'width: 100%',
            'box-sizing: border-box',
            'margin: 10px 0',
            'padding: 10px',
            'border: 1px solid #cbd5e1',
            'border-radius: 8px',
            'background: #f8fafc',
            'color: #334155'
        ].join('; ');

        const src = iframeHtmlOrSrc.trim().startsWith('<iframe')
            ? extrairSrcDeIframe(iframeHtmlOrSrc)
            : iframeHtmlOrSrc.trim();

        if (!src) return null;

        const iframe = document.createElement('iframe');
        iframe.src = src;
        iframe.width = '100%';
        iframe.height = '34';
        iframe.frameBorder = '0';
        iframe.allowFullscreen = true;
        iframe.style.cssText = 'display: block; border: 0; border-radius: 4px;';

        const nota = document.createElement('div');
        nota.style.cssText = 'margin-top: 6px; font-size: 11px; color: #64748b;';
        nota.textContent = 'Player externo (iframe): para ajustar o andamento em %, use o link direto do arquivo .mp3 na tag [AUDIO].';

        box.append(iframe, nota);
        return box;
    }

    function criarElementoAudio(conteudoAudio) {
        const limpo = String(conteudoAudio || '').trim();
        if (!limpo) return null;

        if (/<iframe/i.test(limpo)) {
            return montarPlayerIframe(limpo);
        }

        return montarPlayerMp3(limpo);
    }

    function processarBox(box) {
        if (!box) return;
        const textarea = box.querySelector('.cifra-inline-textarea');
        const rawAtual = textarea ? textarea.value : box.textContent;
        const { conteudoAudio, textoLimpo } = extrairAudioDeTexto(rawAtual);

        const playerAntigo = box.querySelector(':scope > .cifra-audio-mount');
        if (playerAntigo) playerAntigo.remove();

        if (!conteudoAudio) return;

        const mount = document.createElement('div');
        mount.className = 'cifra-audio-mount';

        const playerEl = criarElementoAudio(conteudoAudio);
        if (!playerEl) return;
        mount.appendChild(playerEl);

        const transposeBar = box.querySelector('.cifra-transpose-bar');
        if (transposeBar && transposeBar.parentNode === box) {
            box.insertBefore(mount, transposeBar);
        } else {
            box.appendChild(mount);
        }

        // Se o textarea tinha [AUDIO]...[/AUDIO], atualiza para o texto limpo sem duplicar
        if (textarea && textarea.value !== textoLimpo && /\[AUDIO\]/i.test(textarea.value)) {
            textarea.value = textoLimpo;
            const btnApply = box.querySelector('.btn-apply-cifra');
            if (btnApply) btnApply.click();
        }
    }

    function escanearTudo() {
        document.querySelectorAll('.cifra-block').forEach(processarBox);
    }

    const observer = new MutationObserver(() => {
        escanearTudo();
    });

    document.addEventListener('DOMContentLoaded', () => {
        escanearTudo();
        observer.observe(document.body, { childList: true, subtree: true });
    });

    if (document.body) {
        escanearTudo();
        observer.observe(document.body, { childList: true, subtree: true });
    }

    window.CifraAudio = {
        extrairAudioDeTexto,
        criarElementoAudio,
        processarBox,
        escanearTudo
    };
})();
