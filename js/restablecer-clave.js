import {
  actualizarClave,
  getCurrentUser,
  logout,
  traducirErrorAuth,
} from "./services/auth.service.js";

const form = document.getElementById("resetForm");
const passwordInput = document.getElementById("password");
const confirmInput = document.getElementById("passwordConfirm");
const errorBox = document.getElementById("resetError");
const btn = document.getElementById("btnSavePassword");

if (!(await getCurrentUser().catch(() => null))) {
  errorBox.textContent = "Este enlace venció o ya fue utilizado. Solicitá uno nuevo desde el login.";
  btn.disabled = true;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  errorBox.textContent = "";
  if (passwordInput.value.length < 6) {
    errorBox.textContent = "La contraseña debe tener al menos 6 caracteres.";
    return;
  }
  if (passwordInput.value !== confirmInput.value) {
    errorBox.textContent = "Las contraseñas no coinciden.";
    return;
  }

  btn.disabled = true;
  btn.textContent = "Guardando...";
  try {
    await actualizarClave(passwordInput.value);
    await logout();
    sessionStorage.setItem("loginSuccess", "Contraseña actualizada. Ya podés ingresar.");
    window.location.replace("../index.html");
  } catch (err) {
    errorBox.textContent = traducirErrorAuth(err);
    btn.disabled = false;
    btn.textContent = "Guardar contraseña";
  }
});
