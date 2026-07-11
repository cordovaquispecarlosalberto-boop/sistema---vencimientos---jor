/* ==================================================================
   APP.JS — navegación, render de cada sección y manejadores CRUD.
   Toda la persistencia pasa por DB.* (js/db.js).
================================================================== */

let currentUser = null;

/* -------------------- HELPERS UI -------------------- */
function $(sel) { return document.querySelector(sel); }
function $all(sel) { return document.querySelectorAll(sel); }

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}

function openModal(id) { $('#' + id).classList.add('active'); }
function closeModal(id) { $('#' + id).classList.remove('active'); }

function stampHtml(estado) {
  return `<span class="stamp ${estado.key}"><span class="dot"></span>${estado.label}</span>`;
}

function fmtDate(iso) {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function confirmar(msg) { return window.confirm(msg); }

function showLoader(text = 'Cargando...') {
  const loader = $('#pageLoader');
  if (!loader) return;
  $('#loaderText').textContent = text;
  loader.classList.add('active');
  loader.setAttribute('aria-hidden', 'false');
}
function hideLoader() {
  const loader = $('#pageLoader');
  if (!loader) return;
  loader.classList.remove('active');
  loader.setAttribute('aria-hidden', 'true');
}
function withLoader(text, action, delay = 520) {
  showLoader(text);
  window.setTimeout(() => {
    try { action(); } finally { hideLoader(); }
  }, delay);
}


/* ==================================================================
   LOGIN / SESIÓN
================================================================== */
function initAuth() {
  const form = $('#loginForm');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const usuario = $('#loginUser').value.trim();
    const password = $('#loginPass').value;
    const user = DB.Usuarios.findByLogin(usuario, password);
    if (!user) {
      $('#loginError').style.display = 'block';
      return;
    }
    $('#loginError').style.display = 'none';
    DB.Session.set(user);
    withLoader('Iniciando sesión...', () => startApp(user), 850);
  });

  $('#logoutBtn').addEventListener('click', () => {
    withLoader('Cerrando sesión...', () => {
      DB.Session.clear();
      currentUser = null;
      $('#appShell').classList.remove('active');
      $('#loginScreen').style.display = 'grid';
      form.reset();
    }, 600);
  });

  const existing = DB.Session.get();
  if (existing) {
    const user = DB.Usuarios.get(existing.id);
    if (user && user.estado === 'Activo') startApp(user);
  }
}

function startApp(user) {
  currentUser = user;
  $('#loginScreen').style.display = 'none';
  $('#appShell').classList.add('active');

  $('#userName').textContent = user.nombre;
  $('#userRole').textContent = user.rol;
  $('#userAvatar').textContent = user.nombre.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();

  // Rol: solo Administrador ve Usuarios
  $('#navUsuariosGroup').style.display = user.rol === 'Administrador' ? '' : 'none';

  goToSection('dashboard');
  renderAll();
}

/* ==================================================================
   NAVEGACIÓN
================================================================== */
function goToSection(name) {
  $all('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.section === name));
  $all('.section').forEach(s => s.classList.toggle('active', s.id === 'section-' + name));
  renderSection(name);
}

function renderSection(name) {
  const map = {
    dashboard: renderDashboard,
    productos: renderProductos,
    lotes: renderLotes,
    vencimientos: renderVencimientos,
    alertas: renderAlertas,
    consultas: renderConsultas,
    reportes: () => {},
    usuarios: renderUsuarios
  };
  if (map[name]) map[name]();
}

function renderAll() {
  updateNavAlertCount();
  renderSection(getActiveSectionName());
}

function getActiveSectionName() {
  const active = $('.nav-item.active');
  return active ? active.dataset.section : 'dashboard';
}

function updateNavAlertCount() {
  const pendientes = DB.Alertas.all().filter(a => !a.atendida).length;
  const badge = $('#navAlertCount');
  badge.textContent = pendientes;
  badge.classList.toggle('hidden', pendientes === 0);
}

/* ==================================================================
   DASHBOARD
================================================================== */
function renderDashboard() {
  const vig = DB.lotesConVigencia();
  $('#kpiVigentes').textContent = vig.filter(l => l.estado.key === 'ok').length;
  $('#kpiPorVencer').textContent = vig.filter(l => l.estado.key === 'warn').length;
  $('#kpiVencidos').textContent = vig.filter(l => l.estado.key === 'bad').length;
  $('#kpiAlertas').textContent = DB.Alertas.all().filter(a => !a.atendida).length;

  const proximos = vig
    .filter(l => l.estado.key !== 'ok')
    .sort((a, b) => a.estado.dias - b.estado.dias)
    .slice(0, 8);

  const body = $('#dashboardTableBody');
  body.innerHTML = proximos.length ? proximos.map(l => `
    <tr>
      <td class="mono">${l.codigo}</td>
      <td>${l.producto.nombre || '—'}</td>
      <td>${fmtDate(l.vencimiento)}</td>
      <td class="mono">${l.estado.dias}</td>
      <td>${stampHtml(l.estado)}</td>
    </tr>`).join('') : `<tr class="empty-row"><td colspan="5">No hay lotes próximos a vencer. Todo en orden.</td></tr>`;
}

/* ==================================================================
   PRODUCTOS (EP-01)
================================================================== */
function renderProductos() {
  const texto = ($('#filtroProducto').value || '').toLowerCase();
  const categoria = $('#filtroCategoriaProducto').value;
  let list = DB.Productos.all();
  if (texto) list = list.filter(p => (p.nombre + ' ' + (p.fabricante || '')).toLowerCase().includes(texto));
  if (categoria) list = list.filter(p => p.categoria === categoria);

  const body = $('#productosTableBody');
  body.innerHTML = list.length ? list.map(p => `
    <tr>
      <td><strong>${p.nombre}</strong>${p.descripcion ? `<div class="text-muted" style="font-size:12px;margin-top:2px">${p.descripcion}</div>` : ''}</td>
      <td><span class="tag-cat">${p.categoria}</span></td>
      <td>${p.fabricante || '—'}</td>
      <td>${p.presentacion || '—'}</td>
      <td>${p.estado === 'Activo' ? stampHtml({key:'ok', label:'Activo'}) : stampHtml({key:'bad', label:'Inactivo'})}</td>
      <td class="cell-actions">
        <button class="icon-btn" onclick="editarProducto(${p.id})">Editar</button>
        <button class="icon-btn" onclick="eliminarProducto(${p.id})">Eliminar</button>
      </td>
    </tr>`).join('') : `<tr class="empty-row"><td colspan="6">No se encontraron productos.</td></tr>`;
}

function abrirModalProducto(p = null) {
  $('#formProducto').reset();
  $('#pId').value = p ? p.id : '';
  $('#modalProductoTitle').textContent = p ? 'Editar producto' : 'Nuevo producto';
  $('#pNombre').value = p ? p.nombre : '';
  $('#pDescripcion').value = p ? p.descripcion || '' : '';
  $('#pCategoria').value = p ? p.categoria : 'Farmacéutico';
  $('#pEstado').value = p ? p.estado : 'Activo';
  $('#pFabricante').value = p ? p.fabricante || '' : '';
  $('#pPresentacion').value = p ? p.presentacion || '' : '';
  openModal('modalProducto');
}
function editarProducto(id) { abrirModalProducto(DB.Productos.get(id)); }
function eliminarProducto(id) {
  const enUso = DB.Lotes.all().some(l => l.productoId === id);
  if (enUso) { toast('No se puede eliminar: tiene lotes registrados.'); return; }
  if (!confirmar('¿Eliminar este producto?')) return;
  DB.Productos.remove(id);
  renderProductos();
  toast('Producto eliminado.');
}

/* ==================================================================
   LOTES (EP-02 / EP-03)
================================================================== */
function pobladorSelectProductos() {
  const sel = $('#lProducto');
  sel.innerHTML = DB.Productos.all().filter(p => p.estado === 'Activo')
    .map(p => `<option value="${p.id}">${p.nombre}</option>`).join('');
}

function renderLotes() {
  const texto = ($('#filtroLote').value || '').toLowerCase();
  let list = DB.lotesConVigencia();
  if (texto) list = list.filter(l => (l.codigo + ' ' + (l.producto.nombre || '')).toLowerCase().includes(texto));
  list.sort((a, b) => a.vencimiento.localeCompare(b.vencimiento));

  const body = $('#lotesTableBody');
  body.innerHTML = list.length ? list.map(l => `
    <tr>
      <td class="mono">${l.codigo}</td>
      <td>${l.producto.nombre || '<span class="text-muted">Producto eliminado</span>'}</td>
      <td>${l.cantidad}</td>
      <td>${fmtDate(l.ingreso)}</td>
      <td>${fmtDate(l.vencimiento)}</td>
      <td>${stampHtml(l.estado)}</td>
      <td class="cell-actions">
        <button class="icon-btn" onclick="editarLote(${l.id})">Editar</button>
        <button class="icon-btn" onclick="eliminarLote(${l.id})">Eliminar</button>
      </td>
    </tr>`).join('') : `<tr class="empty-row"><td colspan="7">No se encontraron lotes.</td></tr>`;
}

function abrirModalLote(l = null) {
  pobladorSelectProductos();
  $('#formLote').reset();
  $('#lId').value = l ? l.id : '';
  $('#modalLoteTitle').textContent = l ? 'Editar lote' : 'Nuevo lote';
  $('#lProducto').value = l ? l.productoId : ($('#lProducto').options[0] ? $('#lProducto').options[0].value : '');
  $('#lCodigo').value = l ? l.codigo : '';
  $('#lCantidad').value = l ? l.cantidad : '';
  $('#lIngreso').value = l ? l.ingreso : DB.todayISO();
  $('#lVencimiento').value = l ? l.vencimiento : '';
  openModal('modalLote');
}
function editarLote(id) { abrirModalLote(DB.Lotes.get(id)); }
function eliminarLote(id) {
  if (!confirmar('¿Eliminar este lote? Esta acción no se puede deshacer.')) return;
  DB.Lotes.remove(id);
  renderLotes();
  renderAll();
  toast('Lote eliminado.');
}

/* ==================================================================
   VENCIMIENTOS / ESTADO DE VIGENCIA (EP-04)
================================================================== */
function renderVencimientos() {
  $('#umbralDias').value = DB.Config.get().diasAnticipacion;
  const filtro = $('#filtroEstadoVigencia').value;
  let list = DB.lotesConVigencia();
  if (filtro) list = list.filter(l => l.estado.key === filtro);
  list.sort((a, b) => a.estado.dias - b.estado.dias);

  const body = $('#vencimientosTableBody');
  body.innerHTML = list.length ? list.map(l => {
    const umbral = DB.Config.get().diasAnticipacion;
    const pct = Math.max(0, Math.min(100, 100 - (l.estado.dias / umbral) * 100));
    const color = l.estado.key === 'bad' ? 'var(--stamp-bad)' : l.estado.key === 'warn' ? 'var(--stamp-warn)' : 'var(--stamp-ok)';
    return `
    <tr>
      <td class="mono">${l.codigo}</td>
      <td>${l.producto.nombre || '—'}</td>
      <td>${fmtDate(l.vencimiento)}</td>
      <td>
        <div class="days-cell">
          <div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:${color}"></div></div>
          <span class="days-num">${l.estado.dias} días</span>
        </div>
      </td>
      <td>${stampHtml(l.estado)}</td>
    </tr>`;
  }).join('') : `<tr class="empty-row"><td colspan="5">No hay lotes con este estado.</td></tr>`;
}

/* ==================================================================
   ALERTAS (EP-05)
================================================================== */
function renderAlertas() {
  const list = [...DB.Alertas.all()].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
  const lotes = DB.Lotes.all();
  const body = $('#alertasTableBody');
  body.innerHTML = list.length ? list.map(a => {
    const lote = lotes.find(l => l.id === a.loteId);
    return `
    <tr>
      <td>${new Date(a.fecha).toLocaleString('es-PE')}</td>
      <td class="mono">${lote ? lote.codigo : '—'}</td>
      <td>${a.mensaje}</td>
      <td>${a.atendida ? stampHtml({key:'ok', label:'Atendida'}) : stampHtml({key:'warn', label:'Pendiente'})}</td>
      <td class="cell-actions">
        ${!a.atendida ? `<button class="icon-btn" onclick="marcarAlertaAtendida(${a.id})">Marcar atendida</button>` : ''}
        <button class="icon-btn" onclick="eliminarAlerta(${a.id})">Eliminar</button>
      </td>
    </tr>`;
  }).join('') : `<tr class="empty-row"><td colspan="5">No hay alertas generadas todavía.</td></tr>`;
}
function marcarAlertaAtendida(id) { DB.Alertas.marcarAtendida(id); renderAlertas(); updateNavAlertCount(); toast('Alerta marcada como atendida.'); }
function eliminarAlerta(id) { DB.Alertas.remove(id); renderAlertas(); updateNavAlertCount(); }

/* ==================================================================
   CONSULTAS (EP-06)
================================================================== */
function renderConsultas() {
  $('#consultasTableBody').innerHTML = `<tr class="empty-row"><td colspan="6">Define tus filtros y presiona "Buscar".</td></tr>`;
  $('#cqResultCount').textContent = '0 resultados';
}
function ejecutarConsulta() {
  const texto = ($('#cqTexto').value || '').toLowerCase();
  const estado = $('#cqEstado').value;
  const desde = $('#cqDesde').value;
  const hasta = $('#cqHasta').value;

  let list = DB.lotesConVigencia();
  if (texto) list = list.filter(l => (l.codigo + ' ' + (l.producto.nombre || '')).toLowerCase().includes(texto));
  if (estado) list = list.filter(l => l.estado.key === estado);
  if (desde) list = list.filter(l => l.vencimiento >= desde);
  if (hasta) list = list.filter(l => l.vencimiento <= hasta);
  list.sort((a, b) => a.vencimiento.localeCompare(b.vencimiento));

  $('#cqResultCount').textContent = `${list.length} resultado${list.length === 1 ? '' : 's'}`;
  $('#consultasTableBody').innerHTML = list.length ? list.map(l => `
    <tr>
      <td class="mono">${l.codigo}</td>
      <td>${l.producto.nombre || '—'}</td>
      <td><span class="tag-cat">${l.producto.categoria || '—'}</span></td>
      <td>${fmtDate(l.vencimiento)}</td>
      <td class="mono">${l.estado.dias}</td>
      <td>${stampHtml(l.estado)}</td>
    </tr>`).join('') : `<tr class="empty-row"><td colspan="6">Sin resultados para estos filtros.</td></tr>`;
}

/* ==================================================================
   REPORTES (EP-07)
================================================================== */
let ultimoReporte = [];
function generarReporte() {
  const estado = $('#repEstado').value;
  const desde = $('#repDesde').value;
  const hasta = $('#repHasta').value;

  let list = DB.lotesConVigencia();
  if (estado) list = list.filter(l => l.estado.key === estado);
  if (desde) list = list.filter(l => l.vencimiento >= desde);
  if (hasta) list = list.filter(l => l.vencimiento <= hasta);
  list.sort((a, b) => a.vencimiento.localeCompare(b.vencimiento));
  ultimoReporte = list;

  $('#repFecha').textContent = new Date().toLocaleString('es-PE', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const ok = list.filter(l => l.estado.key === 'ok').length;
  const warn = list.filter(l => l.estado.key === 'warn').length;
  const bad = list.filter(l => l.estado.key === 'bad').length;
  $('#repUsuario').textContent = currentUser ? `${currentUser.nombre} (${currentUser.rol})` : '—';
  $('#repTotal').textContent = list.length;
  $('#repOk').textContent = ok;
  $('#repWarn').textContent = warn;
  $('#repBad').textContent = bad;
  $('#repResumen').textContent = `${list.length} lotes — ${ok} vigentes · ${warn} por vencer · ${bad} vencidos`;

  $('#reportesTableBody').innerHTML = list.length ? list.map(l => `
    <tr>
      <td class="mono">${l.codigo}</td>
      <td>${l.producto.nombre || '—'}</td>
      <td><span class="tag-cat">${l.producto.categoria || '—'}</span></td>
      <td>${l.cantidad}</td>
      <td>${fmtDate(l.vencimiento)}</td>
      <td class="mono">${l.estado.dias}</td>
      <td>${stampHtml(l.estado)}</td>
    </tr>`).join('') : `<tr class="empty-row"><td colspan="7">Sin datos para los filtros seleccionados.</td></tr>`;
}

function exportarCsv() {
  if (!ultimoReporte.length) generarReporte();
  const rows = [['Lote', 'Producto', 'Categoría', 'Cantidad', 'Vencimiento', 'Días restantes', 'Estado']];
  ultimoReporte.forEach(l => rows.push([l.codigo, l.producto.nombre || '', l.producto.categoria || '', l.cantidad, l.vencimiento, l.estado.dias, l.estado.label]));
  const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `reporte_vencimientos_${DB.todayISO()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/* ==================================================================
   USUARIOS (EP-08)
================================================================== */
function renderUsuarios() {
  const body = $('#usuariosTableBody');
  const list = DB.Usuarios.all();
  body.innerHTML = list.map(u => `
    <tr>
      <td>${u.nombre}</td>
      <td class="mono">${u.usuario}</td>
      <td><span class="tag-cat">${u.rol}</span></td>
      <td>${u.estado === 'Activo' ? stampHtml({key:'ok', label:'Activo'}) : stampHtml({key:'bad', label:'Inactivo'})}</td>
      <td class="cell-actions">
        <button class="icon-btn" onclick="editarUsuario(${u.id})">Editar</button>
        <button class="icon-btn" onclick="eliminarUsuario(${u.id})" ${u.id === currentUser.id ? 'disabled title="No puedes eliminar tu propio usuario"' : ''}>Eliminar</button>
      </td>
    </tr>`).join('');
}
function abrirModalUsuario(u = null) {
  $('#formUsuario').reset();
  $('#uId').value = u ? u.id : '';
  $('#modalUsuarioTitle').textContent = u ? 'Editar usuario' : 'Nuevo usuario';
  $('#uNombre').value = u ? u.nombre : '';
  $('#uUsuario').value = u ? u.usuario : '';
  $('#uPassword').value = '';
  $('#uPassHint').textContent = u ? '(dejar en blanco para no cambiar)' : '';
  $('#uPassword').required = !u;
  $('#uRol').value = u ? u.rol : 'Almacenero';
  $('#uEstado').value = u ? u.estado : 'Activo';
  openModal('modalUsuario');
}
function editarUsuario(id) { abrirModalUsuario(DB.Usuarios.get(id)); }
function eliminarUsuario(id) {
  if (id === currentUser.id) { toast('No puedes eliminar tu propio usuario.'); return; }
  if (!confirmar('¿Eliminar este usuario?')) return;
  DB.Usuarios.remove(id);
  renderUsuarios();
  toast('Usuario eliminado.');
}

/* ==================================================================
   FORM SUBMITS
================================================================== */
function initForms() {
  $('#formProducto').addEventListener('submit', (e) => {
    e.preventDefault();
    DB.Productos.save({
      id: $('#pId').value ? Number($('#pId').value) : null,
      nombre: $('#pNombre').value.trim(),
      descripcion: $('#pDescripcion').value.trim(),
      categoria: $('#pCategoria').value,
      estado: $('#pEstado').value,
      fabricante: $('#pFabricante').value.trim(),
      presentacion: $('#pPresentacion').value.trim()
    });
    closeModal('modalProducto');
    renderProductos();
    toast('Producto guardado.');
  });

  $('#formLote').addEventListener('submit', (e) => {
    e.preventDefault();
    const ingreso = $('#lIngreso').value;
    const vencimiento = $('#lVencimiento').value;
    if (vencimiento <= ingreso) { toast('La fecha de vencimiento debe ser posterior al ingreso.'); return; }
    DB.Lotes.save({
      id: $('#lId').value ? Number($('#lId').value) : null,
      codigo: $('#lCodigo').value.trim(),
      productoId: Number($('#lProducto').value),
      cantidad: Number($('#lCantidad').value),
      ingreso, vencimiento
    });
    closeModal('modalLote');
    renderAll();
    toast('Lote guardado.');
  });

  $('#formUsuario').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = $('#uId').value ? Number($('#uId').value) : null;
    const password = $('#uPassword').value;
    const payload = {
      id,
      nombre: $('#uNombre').value.trim(),
      usuario: $('#uUsuario').value.trim(),
      rol: $('#uRol').value,
      estado: $('#uEstado').value
    };
    if (password) payload.password = password;
    else if (!id) { toast('La contraseña es obligatoria para un usuario nuevo.'); return; }
    DB.Usuarios.save(payload);
    closeModal('modalUsuario');
    renderUsuarios();
    toast('Usuario guardado.');
  });

  $('#umbralDias').addEventListener('change', (e) => {
    DB.Config.setDiasAnticipacion(e.target.value || 90);
    renderAll();
    toast('Umbral actualizado.');
  });
}

/* ==================================================================
   BOOT
================================================================== */
function initUiEvents() {
  $all('.nav-item').forEach(btn => btn.addEventListener('click', () => {
    if (btn.classList.contains('active')) return;
    const label = btn.textContent.replace(/\s+/g, ' ').trim().replace(/^[^A-Za-zÁÉÍÓÚÑ]+/, '');
    withLoader(`Abriendo ${label}...`, () => goToSection(btn.dataset.section), 420);
  }));
  $('#btnNuevoProducto').addEventListener('click', () => abrirModalProducto());
  $('#btnNuevoLote').addEventListener('click', () => abrirModalLote());
  $('#btnNuevoUsuario').addEventListener('click', () => abrirModalUsuario());

  $all('[data-close]').forEach(btn => btn.addEventListener('click', () => closeModal(btn.dataset.close)));
  $all('.modal-overlay').forEach(ov => ov.addEventListener('click', (e) => { if (e.target === ov) ov.classList.remove('active'); }));

  $('#filtroProducto').addEventListener('input', renderProductos);
  $('#filtroCategoriaProducto').addEventListener('change', renderProductos);
  $('#filtroLote').addEventListener('input', renderLotes);
  $('#filtroEstadoVigencia').addEventListener('change', renderVencimientos);

  $('#btnGenerarAlertas').addEventListener('click', () => {
    const n = DB.Alertas.generar();
    renderAlertas();
    updateNavAlertCount();
    toast(n > 0 ? `${n} alerta(s) nueva(s) generada(s).` : 'No hay nuevas alertas: todo está bajo control.');
  });

  $('#btnConsultar').addEventListener('click', ejecutarConsulta);
  $('#btnGenerarReporte').addEventListener('click', generarReporte);
  $('#btnExportCsv').addEventListener('click', exportarCsv);
  $('#btnImprimir').addEventListener('click', () => { generarReporte(); setTimeout(() => window.print(), 150); });
}

document.addEventListener('DOMContentLoaded', () => {
  initAuth();
  initForms();
  initUiEvents();
});
