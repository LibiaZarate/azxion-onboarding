/* ===== AZXION ONBOARDING ===== */

// ---- Config ----
// Links de Loom en formato EMBED: https://www.loom.com/embed/<id>
// (si un link queda vacío, se muestra un placeholder de "video en preparación")
const VIDEO_BIENVENIDA_URL = 'https://www.loom.com/embed/dabef44bcc014669992e9aa1d503c256';
const VIDEO_PROXIMOS_PASOS_URL = 'https://www.loom.com/embed/bf6578094e3d4f13a33168f26b393b5a';

// URL del Apps Script (Implementar > Aplicación web) que recibe las respuestas
// y las manda a tu Gmail. Ver apps-script/README.md
const FORM_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbwB-dkD72Ha1OR2MxkguPsM3oIsNTcQdYnG6-L5n6qawchN_QnbK-cRAwWp6vIRTYk/exec';

// Supabase (proyecto Proceso Comercial): solo puede INSERTAR, nunca leer.
const SUPABASE_URL = 'https://zzigctajijhaedovznhe.supabase.co';
const SUPABASE_KEY = 'sb_publishable_RzWF6nBKQQcI6mhHGvrTUA_Sps1ct08';

function nuevaSesion() {
  const id = (crypto.randomUUID && crypto.randomUUID()) || 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16));
  try { localStorage.setItem('azxion_sesion', id); } catch (e) {}
  return id;
}
let SESION_ID;
try { SESION_ID = localStorage.getItem('azxion_sesion') || nuevaSesion(); } catch (e) { SESION_ID = nuevaSesion(); }

async function sbInsert(tabla, fila) {
  const res = await fetch(SUPABASE_URL + '/rest/v1/' + tabla, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(fila)
  });
  if (!res.ok) throw new Error('Supabase ' + res.status);
}

// Registra en qué paso va cada cliente. Nunca bloquea la página si falla.
function track(evento, paso, datos) {
  sbInsert('onboarding_eventos', { sesion_id: SESION_ID, evento, paso: (paso || currentStep) + (CUENTAS ? 10 : 0), datos: datos || {} })
    .catch(err => console.warn('track', evento, err));
}

let currentStep = 1;
const totalSteps = 4;
// cuentas.html usa este mismo archivo: es la llamada final, cuando el sistema ya está aprobado.
// Sus pasos se registran como 11 a 14 para no confundirlos con los del formulario.
const CUENTAS = document.body.dataset.pagina === 'cuentas';
let formCompleted = localStorage.getItem('azxion_form_completed') === 'true';

// ---- Videos ----
function loadVideos() {
  document.querySelectorAll('.video-wrapper[data-video]').forEach(wrapper => {
    const url = wrapper.dataset.video === 'bienvenida' ? VIDEO_BIENVENIDA_URL : VIDEO_PROXIMOS_PASOS_URL;
    if (url) {
      const iframe = document.createElement('iframe');
      iframe.src = url;
      iframe.setAttribute('frameborder', '0');
      iframe.setAttribute('allowfullscreen', '');
      iframe.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;';
      wrapper.appendChild(iframe);
    } else {
      wrapper.innerHTML = '<div class="video-pending">[ VIDEO EN PREPARACIÓN ]</div>';
    }
  });
}

// ---- Step Navigation ----
function goToStep(step) {
  if (step < 1 || step > totalSteps) return;

  // Lo que sigue al formulario solo se desbloquea al enviarlo
  if (!CUENTAS && step >= 3 && !formCompleted) {
    const error = document.getElementById('formError');
    error.textContent = 'Tienes que completar y enviar el form para continuar.';
    error.hidden = false;
    if (currentStep !== 2) showStep(2);
    return;
  }

  showStep(step);
}

function showStep(step) {
  document.querySelectorAll('.step-panel').forEach(p => {
    p.classList.remove('active');
    p.style.display = 'none';
  });

  const target = document.getElementById('step' + step);
  if (target) {
    target.style.display = 'block';
    void target.offsetWidth;
    target.classList.add('active');
  }

  document.querySelectorAll('.progress-step').forEach(s => {
    const sNum = parseInt(s.dataset.step);
    s.classList.remove('active', 'completed');
    if (sNum === step) s.classList.add('active');
    else if (sNum < step) s.classList.add('completed');
  });

  document.getElementById('progressFill').style.width = ((step / totalSteps) * 100) + '%';
  currentStep = step;
  track('paso_visto', step);

  if (!CUENTAS && step === 4 && formCompleted) {
    document.getElementById('sentConfirm').hidden = false;
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}


// Lee el formulario completo: las casillas de opción múltiple se guardan como lista
// (Object.fromEntries se quedaba solo con la última) y un grupo sin marcar se guarda vacío.
function leerForm(form) {
  const data = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') {
      if (!(el.name in data)) data[el.name] = [];
      if (el.checked) data[el.name].push(el.value);
    } else if (el.type === 'radio') {
      if (el.checked) data[el.name] = el.value;
      else if (!(el.name in data)) data[el.name] = '';
    } else if (el.type !== 'submit' && el.type !== 'button') {
      data[el.name] = el.value;
    }
  }
  return data;
}

// ---- Form draft (autoguardado en el navegador) ----
const FORM_DRAFT_KEY = 'azxion_form_draft';

function saveDraft() {
  const form = document.getElementById('onboardingForm');
  const data = leerForm(form);
  localStorage.setItem(FORM_DRAFT_KEY, JSON.stringify(data));
}

function restoreDraft() {
  let draft;
  try {
    draft = JSON.parse(localStorage.getItem(FORM_DRAFT_KEY) || 'null');
  } catch (e) {
    return;
  }
  if (!draft) return;
  const form = document.getElementById('onboardingForm');
  Object.entries(draft).forEach(([name, value]) => {
    const field = form.elements[name];
    if (!field) return;
    const items = field instanceof RadioNodeList ? [...field] : [field];
    if (items[0].type === 'checkbox') {
      const marcadas = Array.isArray(value) ? value : [value];
      items.forEach(i => { i.checked = marcadas.includes(i.value); });
    } else if (items[0].type === 'radio') {
      if (value) items.forEach(i => { i.checked = i.value === value; });
    } else {
      field.value = value;
    }
  });
}

// ---- Form ----
function setSubmitButton(state) {
  const btn = document.getElementById('submitFormBtn');
  if (state === 'sending') {
    btn.disabled = true;
    btn.innerHTML = '<span class="btn-bracket">[</span> ENVIANDO... <span class="btn-bracket">]</span>';
  } else if (state === 'sent') {
    btn.disabled = true;
    btn.innerHTML = '<span class="sent-check">✓</span> ENVIADO';
  } else if (state === 'retry') {
    btn.disabled = false;
    btn.innerHTML = '<span class="btn-bracket">[</span> REINTENTAR <span class="btn-bracket">]</span> <span class="btn-arrow">→</span>';
  } else {
    btn.disabled = false;
    btn.innerHTML = '<span class="btn-bracket">[</span> ENVIAR <span class="btn-bracket">]</span> <span class="btn-arrow">→</span>';
  }
}

function clearFieldError(field) {
  field.classList.remove('input-invalid');
  const group = field.closest('.form-group');
  if (group) {
    const msg = group.querySelector('.field-error');
    if (msg) msg.remove();
  }
}

function markFieldInvalid(field) {
  field.classList.add('input-invalid');
  const group = field.closest('.form-group');
  if (group && !group.querySelector('.field-error')) {
    const msg = document.createElement('p');
    msg.className = 'field-error';
    msg.textContent = '✗ Esta respuesta es obligatoria — es parte de lo que se nos envía. Llénala bien.';
    group.appendChild(msg);
  }
}

async function handleFormSubmit(event) {
  event.preventDefault();
  const form = document.getElementById('onboardingForm');
  const error = document.getElementById('formError');
  const sent = document.getElementById('formSent');

  form.querySelectorAll('.form-input').forEach(clearFieldError);

  if (!form.checkValidity()) {
    let firstInvalid = null;
    form.querySelectorAll(':invalid').forEach(field => {
      markFieldInvalid(field);
      if (!firstInvalid) firstInvalid = field;
    });
    error.innerHTML = '<span class="list-prefix">!</span> Faltan respuestas obligatorias — están marcadas en rojo. Solo el link de Loom del final es opcional.';
    error.hidden = false;
    if (firstInvalid) firstInvalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  error.hidden = true;

  const data = leerForm(form);
  data.fecha_envio = new Date().toISOString();
  localStorage.setItem('azxion_form_data', JSON.stringify(data));

  setSubmitButton('sending');
  try {
    // 1) Guardar en Supabase (lo que queda); 2) avisar a Gmail como antes
    await sbInsert('onboarding_respuestas', { sesion_id: SESION_ID, nombre: data.nombre, email: data.email, telefono: data.telefono, negocio: data.negocio, respuestas: data });
    track('form_enviado', 2);
    if (!FORM_WEBHOOK_URL) throw new Error('FORM_WEBHOOK_URL sin configurar');
    // text/plain evita el preflight CORS, que Apps Script no responde
    const res = await fetch(FORM_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const result = await res.json();
    if (!result.ok) throw new Error('Apps Script: ' + result.error);
  } catch (err) {
    console.error('Error enviando form:', err);
    setSubmitButton('retry');
    error.innerHTML = '<span class="list-prefix">!</span> No pudimos enviar tus respuestas (error de conexión). No te preocupes: están guardadas en este navegador. Intenta de nuevo en unos segundos.';
    error.hidden = false;
    error.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  // Envío confirmado
  setSubmitButton('sent');
  sent.hidden = false;
  sent.scrollIntoView({ behavior: 'smooth', block: 'center' });

  formCompleted = true;
  localStorage.setItem('azxion_form_completed', 'true');
  localStorage.removeItem(FORM_DRAFT_KEY);

  setTimeout(() => showStep(3), 1600);
}

// ---- Tu sistema (index) y cuentas al final (cuentas.html) ----
function leerLocal(clave, def) {
  try { return JSON.parse(localStorage.getItem(clave) || 'null') || def; } catch (e) { return def; }
}
function guardarLocal(clave, valor) {
  try { localStorage.setItem(clave, JSON.stringify(valor)); } catch (e) {}
}

function guardarHerramientas() {
  const prefs = leerLocal('azxion_prefs', {});
  prefs.ia = document.getElementById('fIaElegida').value;
  guardarLocal('azxion_prefs', prefs);
  track('herramientas_guardadas', 1, { ia: prefs.ia });
  goToStep(2);
}

// Manda el usuario al que se transfiere el sistema. Sin él no hay entrega.
function mandarUsuario() {
  const negocio = document.getElementById('fNegocioCuentas').value.trim();
  const usuario = document.getElementById('fGithubUser').value.trim().replace(/^@/, '').replace(/^https?:\/\/github\.com\//i, '').replace(/\/$/, '');
  const error = document.getElementById('cuentasError');
  const mal = !negocio ? 'Escribe el nombre de tu negocio.'
    : !/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(usuario) ? 'Escribe tu usuario de GitHub, no tu correo. Lo ves arriba a la derecha en github.com.' : '';
  error.textContent = mal; error.hidden = !mal;
  if (mal) return false;
  const prefs = leerLocal('azxion_prefs', {});
  prefs.github_usuario = usuario; prefs.repo = 'mi-sistema';
  guardarLocal('azxion_prefs', prefs);
  track('usuario_github', 2, { negocio, github_usuario: usuario, repo: prefs.repo });
  document.getElementById('usuarioMandado').hidden = false;
  return true;
}

function guardarAcceso() {
  if (document.getElementById('usuarioMandado').hidden && !mandarUsuario()) return;
  if (!document.querySelector('.acceso-check[data-acceso="transferencia"]').checked) {
    const error = document.getElementById('cuentasError');
    error.textContent = 'Primero acepta tu sistema desde el correo de GitHub y marca el paso 01.';
    error.hidden = false; error.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  const prefs = leerLocal('azxion_prefs', {});
  const dados = [...document.querySelectorAll('.acceso-check:checked')].map(el => el.dataset.acceso);
  track('acceso_confirmado', 2, { github_usuario: prefs.github_usuario, repo: prefs.repo, plataformas: dados });
  goToStep(3);
}

function terminarCuentas() {
  track('cuentas_terminadas', 4);
  document.getElementById('cuentasListas').hidden = false;
}

function elegirWhatsapp(opcion) {
  track(opcion, 4);
  const p = document.getElementById('whatsappElegido');
  p.textContent = opcion === 'whatsapp_en_llamada'
    ? '✓ Anotado: conectamos tu WhatsApp juntos en la llamada.'
    : '✓ Perfecto: tu WhatsApp ya está conectado.';
  p.hidden = false;
}

function leerNivel() {
  const v = (n) => document.querySelector(`input[name="${n}"]:checked`)?.value || null;
  const vs = (n) => [...document.querySelectorAll(`input[name="${n}"]:checked`)].map(e => e.value);
  const nivel = Number(v('nivel') || 2);
  const r = { nivel };
  if (nivel === 3) r.automatico = { que: vs('n3_que'), cuando: v('n3_cuando'), canales: vs('n3_canal'), arranque_pct: Number(v('arranque')) };
  if (nivel === 4) r.automatico = { todo: true, pasa_a_persona: vs('n4_pasa'), arranque_pct: Number(v('arranque')) };
  return r;
}

function mostrarNivel() {
  const n = Number(document.querySelector('input[name="nivel"]:checked')?.value || 2);
  document.getElementById('nivel3').hidden = n !== 3;
  document.getElementById('nivel4').hidden = n !== 4;
  document.getElementById('nivelArranque').hidden = n < 3;
}

function pedirConstruccion() {
  const prefs = leerLocal('azxion_prefs', {});
  prefs.vista = document.getElementById('fVista').value;
  prefs.bi = document.getElementById('fBi').value;
  prefs.deseo = document.getElementById('fDeseo').value.trim();
  Object.assign(prefs, leerNivel());
  guardarLocal('azxion_prefs', prefs);
  const { github_usuario, repo, ...eleccion } = prefs; // eso es de la llamada de cuentas
  track('listo_para_construir', 3, eleccion);
  document.getElementById('construccionPedida').hidden = false;
  goToStep(4);
}

async function copiarTexto(id) {
  const t = document.getElementById(id).textContent;
  try { await navigator.clipboard.writeText(t); } catch (e) {}
}

// Videos paso a paso (mp4 propios)
function cargarVideosMp4() {
  document.querySelectorAll('.video-wrapper[data-video-mp4]').forEach(w => {
    const v = document.createElement('video');
    v.src = w.dataset.videoMp4;
    v.controls = true; v.preload = 'metadata'; v.playsInline = true;
    v.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;background:#000;';
    v.addEventListener('play', () => track('video_play', currentStep, { video: w.dataset.videoMp4 }), { once: true });
    v.addEventListener('error', () => { w.innerHTML = '<div class="video-pending">[ VIDEO EN PREPARACIÓN ]</div>'; });
    w.appendChild(v);
  });
}

// ---- Init ----
loadVideos();
if (!CUENTAS) {
  restoreDraft();
  const onboardingForm = document.getElementById('onboardingForm');
  onboardingForm.addEventListener('submit', handleFormSubmit);
  onboardingForm.addEventListener('input', (e) => {
    saveDraft();
    if (e.target.classList && e.target.classList.contains('form-input')) clearFieldError(e.target);
  });
}
document.querySelectorAll('[data-track]').forEach(el => el.addEventListener('click', () => track(el.dataset.track)));
document.querySelectorAll('.tool-check').forEach(el => el.addEventListener('change', () => { if (el.checked) track('cuenta_creada', 1, { herramienta: el.dataset.tool }); }));
document.querySelectorAll('.acceso-check').forEach(el => el.addEventListener('change', () => { if (el.checked) track('acceso_dado', 2, { plataforma: el.dataset.acceso }); }));
document.querySelectorAll('.copiable').forEach(el => el.addEventListener('click', async (e) => {
  e.preventDefault();
  try { await navigator.clipboard.writeText(el.dataset.copiar); el.classList.add('copiado'); setTimeout(() => el.classList.remove('copiado'), 1200); } catch (err) {}
}));
cargarVideosMp4();
document.querySelectorAll('input[name="nivel"]').forEach(el => el.addEventListener('change', () => { mostrarNivel(); track('nivel_elegido', 3, { nivel: Number(el.value) }); }));
if (!CUENTAS) mostrarNivel();
showStep(!CUENTAS && formCompleted ? 3 : 1);
