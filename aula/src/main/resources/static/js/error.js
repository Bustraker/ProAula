document.addEventListener('DOMContentLoaded', function() {
    function safeRelativeUrl(candidate) {
        if (typeof candidate !== 'string') return null;
        const trimmed = candidate.trim();
        return /^\/(?!\/)/.test(trimmed) ? trimmed : null;
    }

    const redirectUrl = safeRelativeUrl(document.body.dataset.redirectUrl);
    const timeout = parseInt(document.body.dataset.redirectTimeout, 10);
    let redirectTimer = null;

    if (redirectUrl && !Number.isNaN(timeout)) {
        redirectTimer = setTimeout(function() {
            window.location.href = redirectUrl;
        }, timeout);
    }

    document.querySelectorAll('.js-go-back').forEach(function(button) {
        button.addEventListener('click', function(event) {
            event.preventDefault();
            if (redirectTimer) clearTimeout(redirectTimer);
            if (window.history.length > 1) {
                window.history.back();
            } else {
                window.location.href = redirectUrl || '/';
            }
        });
    });

    document.querySelectorAll('.js-reload').forEach(function(button) {
        button.addEventListener('click', function(event) {
            event.preventDefault();
            if (redirectTimer) clearTimeout(redirectTimer);
            window.location.reload();
        });
    });
});
