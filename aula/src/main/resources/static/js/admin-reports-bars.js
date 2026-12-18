document.addEventListener('DOMContentLoaded', () => {
    const bars = Array.from(document.querySelectorAll('.reports-chart__bar'));
    const values = bars.map((bar) => Number(bar.dataset.value));
    const maximum = Math.max(0, ...values);

    bars.forEach((bar, index) => {
        const scale = maximum === 0 ? 0 : (values[index] / maximum) * 100;
        bar.style.setProperty('--report-scale', `${scale}%`);
    });

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        return;
    }

    const counters = Array.from(document.querySelectorAll('.reports-chart__meta strong'));
    counters.forEach((counter) => {
        const target = Number(counter.textContent.replace(/[^\d.-]/g, ''));
        if (!Number.isFinite(target) || target <= 0) {
            return;
        }

        const startedAt = performance.now();
        const duration = 1050;
        const finalText = counter.textContent;
        const animateCount = (now) => {
            const progress = Math.min((now - startedAt) / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 3);
            counter.textContent = progress === 1 ? finalText : String(Math.floor(target * eased));
            if (progress < 1) {
                requestAnimationFrame(animateCount);
            }
        };

        counter.textContent = '0';
        requestAnimationFrame(animateCount);
    });
});
