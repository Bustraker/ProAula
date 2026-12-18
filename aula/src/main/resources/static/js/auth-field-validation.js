(() => {
  const forms = ["loginForm", "registroForm"]
    .map(id => document.getElementById(id))
    .filter(Boolean);

  forms.forEach(form => {
    const fields = Array.from(form.querySelectorAll(
      'input:not([type="hidden"]):not([type="submit"]):not([type="button"]), textarea, select'
    ));
    const password = form.querySelector("#password");
    const confirmation = form.querySelector("#passwordConfirm");

    const isValid = field =>
      field.validity.valid && (field !== confirmation || field.value === password.value);

    const update = field => {
      if (field.dataset.validationTouched !== "true") return;
      const valid = isValid(field);
      field.dataset.validationState = valid ? "valid" : "invalid";
      field.setAttribute("aria-invalid", String(!valid));
    };

    const touch = field => {
      field.dataset.validationTouched = "true";
      update(field);
    };

    fields.forEach(field => {
      field.addEventListener("blur", () => {
        touch(field);
        if (field === password && confirmation) update(confirmation);
      });

      const refresh = () => {
        update(field);
        if (field === password && confirmation) update(confirmation);
      };

      field.addEventListener("input", refresh);
      field.addEventListener("change", refresh);
    });

    form.addEventListener("invalid", event => touch(event.target), true);
    form.addEventListener("submit", () => fields.forEach(touch));
  });
})();
