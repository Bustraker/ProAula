document.addEventListener('DOMContentLoaded', function () {
    const passStage = document.getElementById('profilePassStage');
    const togglePassViewBtn = document.getElementById('togglePassViewBtn');
    const togglePassPrivacyBtn = document.getElementById('togglePassPrivacyBtn');
    const passHudLabel = document.getElementById('profilePassHudLabel');
    const emailDisplay = document.getElementById('profileEmailDisplay');
    const usernameDisplay = document.getElementById('profileUsernameDisplay');
    const svgHandleText = document.getElementById('profileSvgHandleText');

    if (passStage && togglePassViewBtn) {
        togglePassViewBtn.addEventListener('click', () => {
            const isBack = passStage.getAttribute('data-pass-side') === 'back';
            const nextSide = isBack ? 'front' : 'back';
            passStage.setAttribute('data-pass-side', nextSide);
            togglePassViewBtn.classList.toggle('is-active', nextSide === 'back');
            togglePassViewBtn.setAttribute('aria-pressed', String(nextSide === 'back'));
            const span = togglePassViewBtn.querySelector('span');
            if (span) {
                span.textContent = nextSide === 'back' ? 'Ver frente' : 'Ver actividad';
            }
            if (passHudLabel) {
                passHudLabel.textContent = nextSide === 'back'
                    ? 'Resumen de movilidad en credencial'
                    : 'Credencial inteligente activa';
            }
        });
    }

    if (togglePassPrivacyBtn) {
        let masked = false;
        const rawEmail = emailDisplay?.textContent || '';
        const rawUser = usernameDisplay?.textContent || '';
        const rawHandle = svgHandleText?.textContent || '';

        togglePassPrivacyBtn.addEventListener('click', () => {
            masked = !masked;
            togglePassPrivacyBtn.classList.toggle('is-active', masked);
            togglePassPrivacyBtn.setAttribute('aria-pressed', String(masked));
            const span = togglePassPrivacyBtn.querySelector('span');
            if (span) {
                span.textContent = masked ? 'Mostrar datos' : 'Modo privado';
            }
            if (emailDisplay) {
                emailDisplay.textContent = masked ? '••••••••@••••.••' : rawEmail;
            }
            if (usernameDisplay) {
                usernameDisplay.textContent = masked ? '••••••••' : rawUser;
            }
            if (svgHandleText) {
                svgHandleText.textContent = masked ? 'Cuenta protegida' : rawHandle;
            }
        });
    }

    const passwordForm = document.querySelector('.profile-password-form');
    const newPassword = document.getElementById('passwordNuevo');
    const confirmation = document.getElementById('passwordConfirmar');
    const matchMessage = document.getElementById('passwordMatch');

    if (!passwordForm || !newPassword || !confirmation || !matchMessage) {
        return;
    }

    const validateConfirmation = function () {
        if (!confirmation.value) {
            confirmation.setCustomValidity('');
            matchMessage.textContent = '';
            matchMessage.classList.remove('is-match', 'is-mismatch');
            return true;
        }

        const matches = newPassword.value === confirmation.value;
        confirmation.setCustomValidity(matches ? '' : 'Las contraseñas no coinciden.');
        matchMessage.textContent = matches ? 'Las contraseñas coinciden.' : 'Las contraseñas no coinciden.';
        matchMessage.classList.toggle('is-match', matches);
        matchMessage.classList.toggle('is-mismatch', !matches);
        return matches;
    };

    newPassword.addEventListener('input', validateConfirmation);
    confirmation.addEventListener('input', validateConfirmation);
    passwordForm.addEventListener('submit', function (event) {
        if (!validateConfirmation()) {
            event.preventDefault();
            confirmation.reportValidity();
        }
    });
});
