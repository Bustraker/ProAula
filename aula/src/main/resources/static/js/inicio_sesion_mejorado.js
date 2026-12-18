document.getElementById('loginForm')?.addEventListener('submit', function(e) {
    const username = document.getElementById('username')?.value;
    const password = document.getElementById('password')?.value;
    if (!username || username.trim() === '') {
        e.preventDefault();
        alert('❌ Por favor, ingresa tu nombre de usuario.');
        document.getElementById('username')?.focus();
        return false;
    }
    if (!password || password.trim() === '') {
        e.preventDefault();
        alert('❌ Por favor, ingresa tu contraseña.');
        document.getElementById('password')?.focus();
        return false;
    }
    const submitBtn = this.querySelector('button[type="submit"]');
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Iniciando sesión...';
    }
});

document.addEventListener('DOMContentLoaded', function() {
    const card = document.querySelector('.card_animate-slideUp') || document.querySelector('.card');
    if (card) {
        card.style.opacity = '0';
        card.style.transform = 'translateY(16px)';
        setTimeout(() => {
            card.style.transition = 'opacity 0.55s ease, transform 0.55s cubic-bezier(0.16, 1, 0.3, 1)';
            card.style.opacity = '1';
            card.style.transform = 'translateY(0)';
        }, 60);
    }
});

window.addEventListener('load', function() {
    const usernameField = document.getElementById('username');
    if (usernameField && !usernameField.value) {
        usernameField.focus();
    }
});

const inputs = document.querySelectorAll('#loginForm input');
inputs.forEach(input => {
    input.addEventListener('input', () => {
        const label = document.querySelector(`label[for="${input.id}"]`);
        const isFilledValid = input.value.trim().length > 0 && input.checkValidity();
        input.classList.toggle('is-valid', isFilledValid);
        if (label) {
            label.classList.toggle('is-valid', isFilledValid);
        }
    });
});
