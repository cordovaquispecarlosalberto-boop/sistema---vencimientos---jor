/* ==================================================================
   CAPA DE DATOS
   Simula, en el navegador (localStorage), las tablas definidas en
   sql/script_sql_server.sql: Usuarios, Productos, Lotes, Alertas,
   ConfiguracionAlertas. Esta capa es intencionalmente el único lugar
   que toca localStorage: si más adelante se conecta un backend real
   a SQL Server, basta con reemplazar las funciones DB.* por llamadas
   fetch() al API, sin tocar app.js.
================================================================== */

const DB = (() => {
  const KEYS = {
    usuarios: 'jor_usuarios',
    productos: 'jor_productos',
    lotes: 'jor_lotes',
    alertas: 'jor_alertas',
    config: 'jor_config',
    session: 'jor_session'
  };

  function read(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      console.error('Error leyendo storage', key, e);
      return null;
    }
  }
  function write(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }
  function nextId(list) {
    return list.length ? Math.max(...list.map(i => i.id)) + 1 : 1;
  }
  function todayISO() {
    return new Date().toISOString().slice(0, 10);
  }

  /* -------------------- SEED -------------------- */
  function seed() {
    if (!read(KEYS.usuarios)) {
      write(KEYS.usuarios, [
        { id: 1, nombre: 'Administrador General', usuario: 'admin', password: 'admin123', rol: 'Administrador', estado: 'Activo' },
        { id: 2, nombre: 'Encargado de Almacén', usuario: 'almacenero', password: 'alm123', rol: 'Almacenero', estado: 'Activo' }
      ]);
    }
    if (!read(KEYS.productos)) {
      write(KEYS.productos, [
        { id: 1, nombre: 'Paracetamol 500mg', descripcion: 'Analgésico y antipirético', categoria: 'Farmacéutico', fabricante: 'Laboratorios Portugal', presentacion: 'Caja x 100 tab.', estado: 'Activo' },
        { id: 2, nombre: 'Amoxicilina 500mg', descripcion: 'Antibiótico de amplio espectro', categoria: 'Farmacéutico', fabricante: 'Laboratorios AC Farma', presentacion: 'Caja x 100 cáps.', estado: 'Activo' },
        { id: 3, nombre: 'Guantes de nitrilo', descripcion: 'Guantes de examinación sin polvo', categoria: 'Insumo médico', fabricante: 'Medisum S.A.', presentacion: 'Caja x 100 un.', estado: 'Activo' },
        { id: 4, nombre: 'Jeringas descartables 5ml', descripcion: 'Jeringa estéril de un solo uso', categoria: 'Insumo médico', fabricante: 'BD Perú', presentacion: 'Bolsa x 50 un.', estado: 'Activo' },
        { id: 5, nombre: 'Termómetro digital', descripcion: 'Termómetro clínico digital', categoria: 'Dispositivo médico', fabricante: 'Omron', presentacion: 'Unidad', estado: 'Activo' }
      ]);
    }
    if (!read(KEYS.lotes)) {
      write(KEYS.lotes, [
        { id: 1, codigo: 'LT-2026-001', productoId: 1, cantidad: 500, ingreso: '2026-01-10', vencimiento: '2026-08-15' },
        { id: 2, codigo: 'LT-2026-002', productoId: 2, cantidad: 300, ingreso: '2026-02-05', vencimiento: '2026-07-30' },
        { id: 3, codigo: 'LT-2026-003', productoId: 3, cantidad: 1000, ingreso: '2026-03-01', vencimiento: '2027-03-01' },
        { id: 4, codigo: 'LT-2026-004', productoId: 4, cantidad: 800, ingreso: '2026-04-12', vencimiento: '2026-07-20' },
        { id: 5, codigo: 'LT-2026-005', productoId: 1, cantidad: 200, ingreso: '2026-05-01', vencimiento: '2026-06-05' }
      ]);
    }
    if (!read(KEYS.alertas)) write(KEYS.alertas, []);
    if (!read(KEYS.config)) write(KEYS.config, { diasAnticipacion: 90 });
  }

  /* -------------------- USUARIOS (EP-08) -------------------- */
  const Usuarios = {
    all: () => read(KEYS.usuarios) || [],
    get: id => Usuarios.all().find(u => u.id === id),
    findByLogin: (usuario, password) => Usuarios.all().find(u => u.usuario === usuario && u.password === password && u.estado === 'Activo'),
    save: (data) => {
      const list = Usuarios.all();
      if (data.id) {
        const i = list.findIndex(u => u.id === data.id);
        list[i] = { ...list[i], ...data };
      } else {
        data.id = nextId(list);
        list.push(data);
      }
      write(KEYS.usuarios, list);
      return data;
    },
    remove: id => write(KEYS.usuarios, Usuarios.all().filter(u => u.id !== id))
  };

  /* -------------------- PRODUCTOS (EP-01) -------------------- */
  const Productos = {
    all: () => read(KEYS.productos) || [],
    get: id => Productos.all().find(p => p.id === id),
    save: (data) => {
      const list = Productos.all();
      if (data.id) {
        const i = list.findIndex(p => p.id === data.id);
        list[i] = { ...list[i], ...data };
      } else {
        data.id = nextId(list);
        list.push(data);
      }
      write(KEYS.productos, list);
      return data;
    },
    remove: id => write(KEYS.productos, Productos.all().filter(p => p.id !== id))
  };

  /* -------------------- LOTES (EP-02 / EP-03) -------------------- */
  const Lotes = {
    all: () => read(KEYS.lotes) || [],
    get: id => Lotes.all().find(l => l.id === id),
    save: (data) => {
      const list = Lotes.all();
      if (data.id) {
        const i = list.findIndex(l => l.id === data.id);
        list[i] = { ...list[i], ...data };
      } else {
        data.id = nextId(list);
        list.push(data);
      }
      write(KEYS.lotes, list);
      return data;
    },
    remove: id => write(KEYS.lotes, Lotes.all().filter(l => l.id !== id))
  };

  /* -------------------- CONFIG / VIGENCIA (EP-04) -------------------- */
  const Config = {
    get: () => read(KEYS.config) || { diasAnticipacion: 90 },
    setDiasAnticipacion: (dias) => write(KEYS.config, { diasAnticipacion: Number(dias) })
  };

  function diasRestantes(fechaVencimiento) {
    const hoy = new Date(todayISO());
    const venc = new Date(fechaVencimiento);
    return Math.round((venc - hoy) / (1000 * 60 * 60 * 24));
  }

  // Replica dbo.fn_EstadoVigencia — clave: 'ok' | 'warn' | 'bad'
  function estadoVigencia(fechaVencimiento) {
    const dias = diasRestantes(fechaVencimiento);
    const umbral = Config.get().diasAnticipacion;
    if (dias < 0) return { key: 'bad', label: 'Vencido', dias };
    if (dias <= umbral) return { key: 'warn', label: 'Por vencer', dias };
    return { key: 'ok', label: 'Vigente', dias };
  }

  // Replica dbo.vw_LotesVigencia
  function lotesConVigencia() {
    const productos = Productos.all();
    return Lotes.all().map(l => {
      const producto = productos.find(p => p.id === l.productoId) || {};
      const estado = estadoVigencia(l.vencimiento);
      return { ...l, producto, estado };
    });
  }

  /* -------------------- ALERTAS (EP-05) -------------------- */
  const Alertas = {
    all: () => read(KEYS.alertas) || [],
    save: (data) => {
      const list = Alertas.all();
      data.id = nextId(list);
      list.push(data);
      write(KEYS.alertas, list);
      return data;
    },
    marcarAtendida: (id) => {
      const list = Alertas.all();
      const i = list.findIndex(a => a.id === id);
      if (i > -1) { list[i].atendida = true; list[i].fechaAtencion = new Date().toISOString(); }
      write(KEYS.alertas, list);
    },
    remove: id => write(KEYS.alertas, Alertas.all().filter(a => a.id !== id)),
    // Replica dbo.sp_GenerarAlertas
    generar: () => {
      const vigencias = lotesConVigencia();
      const existentes = Alertas.all();
      let creadas = 0;
      vigencias.forEach(l => {
        if (l.estado.key === 'ok') return;
        const yaExiste = existentes.some(a => a.loteId === l.id && !a.atendida);
        if (yaExiste) return;
        Alertas.save({
          loteId: l.id,
          fecha: new Date().toISOString(),
          mensaje: `El lote ${l.codigo} de "${l.producto.nombre || 'producto eliminado'}" está ${l.estado.label.toLowerCase()} (${l.estado.dias} días restantes).`,
          atendida: false
        });
        creadas++;
      });
      return creadas;
    }
  };

  /* -------------------- SESIÓN -------------------- */
  const Session = {
    get: () => read(KEYS.session),
    set: (user) => write(KEYS.session, { id: user.id, nombre: user.nombre, usuario: user.usuario, rol: user.rol }),
    clear: () => localStorage.removeItem(KEYS.session)
  };

  return { seed, Usuarios, Productos, Lotes, Alertas, Config, Session, diasRestantes, estadoVigencia, lotesConVigencia, todayISO };
})();

DB.seed();
