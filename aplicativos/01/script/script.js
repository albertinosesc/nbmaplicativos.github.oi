        // Lógica de Seek corrigida: separa o arrasto visual da ação de pular o áudio
        let isDragging = false;

        seek.addEventListener('mousedown', () => { isDragging = true; });
        seek.addEventListener('touchstart', () => { isDragging = true; });

        seek.addEventListener('input', () => {
            // Enquanto arrasta, apenas atualiza o texto do tempo visualmente, sem processar áudio
            const pos = parseFloat(seek.value) || 0;
            const dur = motor.getDuracao();
            
            // Função auxiliar local para formatar o tempo na UI
            const fmt = (s) => {
                if (!Number.isFinite(s) || s < 0) s = 0;
                const m = Math.floor(s / 60), r = Math.floor(s % 60);
                return `${m}:${String(r).padStart(2, '0')}`;
            };
            
            if (ui.tempoLabel) {
                ui.tempoLabel.textContent = `${fmt(pos)} / ${fmt(dur)}`;
            }
        });

        seek.addEventListener('change', () => {
            // Quando solta o mouse/dedo, efetua o seek real
            isDragging = false;
            const pos = parseFloat(seek.value) || 0;
            motor.seekTo(pos);
        });
